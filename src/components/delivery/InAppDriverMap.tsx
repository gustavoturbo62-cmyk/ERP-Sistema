import React, { useEffect, useRef, useState } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { Order } from '../../types/catalog';
import { ActiveNavigationRoute, DriverLiveState, DriverTrailPoint } from '../../types/delivery';
import { resolveMediaUrl } from '../../utils/serverUrl';
import {
  GoogleMapsMap,
  GoogleMapsMVCObject,
  GoogleMapsNamespace,
  loadGoogleMapsJs,
} from '../../utils/googleMapsLoader';
import { Crosshair } from 'lucide-react';

const GOOGLE_NIGHT_MAP_STYLES = [
  { elementType: 'geometry', stylers: [{ color: '#1b1f27' }] },
  { elementType: 'labels.text.stroke', stylers: [{ color: '#1b1f27' }] },
  { elementType: 'labels.text.fill', stylers: [{ color: '#8a94a6' }] },
  { featureType: 'administrative.locality', elementType: 'labels.text.fill', stylers: [{ color: '#cbd5e1' }] },
  { featureType: 'road', elementType: 'geometry', stylers: [{ color: '#2b313d' }] },
  { featureType: 'road', elementType: 'geometry.stroke', stylers: [{ color: '#1b1f27' }] },
  { featureType: 'road.highway', elementType: 'geometry', stylers: [{ color: '#3b4454' }] },
  { featureType: 'water', elementType: 'geometry', stylers: [{ color: '#0f172a' }] },
  { featureType: 'poi.park', elementType: 'geometry', stylers: [{ color: '#1c2b24' }] },
];

function createGoogleHtmlOverlay(
  gmaps: GoogleMapsNamespace,
  map: GoogleMapsMap,
  position: [number, number],
  html: string,
  zIndex: number,
  anchorCenter = false,
  onClick?: () => void
): GoogleMapsMVCObject | null {
  if (!gmaps.OverlayView) return null;
  const OverlayBase = gmaps.OverlayView;
  class HtmlOverlay extends OverlayBase {
    private div: HTMLDivElement | null = null;
    onAdd() {
      const div = document.createElement('div');
      div.style.position = 'absolute';
      div.style.zIndex = String(zIndex);
      div.style.pointerEvents = onClick ? 'auto' : 'none';
      if (onClick) {
        div.style.cursor = 'pointer';
        div.addEventListener('click', (e) => {
          e.stopPropagation();
          onClick();
        });
      }
      div.innerHTML = html;
      this.div = div;
      const panes = this.getPanes();
      (panes?.overlayMouseTarget || panes?.floatPane)?.appendChild(div);
    }
    draw() {
      if (!this.div) return;
      const projection = this.getProjection();
      if (!projection) return;
      const pt = projection.fromLatLngToDivPixel({ lat: position[0], lng: position[1] });
      if (!pt) return;
      this.div.style.left = `${pt.x}px`;
      this.div.style.top = `${pt.y}px`;
      this.div.style.transform = anchorCenter ? 'translate(-50%, -50%)' : 'none';
    }
    onRemove() {
      if (this.div && this.div.parentNode) {
        this.div.parentNode.removeChild(this.div);
      }
      this.div = null;
    }
  }
  const overlay = new HtmlOverlay();
  overlay.setMap(map);
  return overlay;
}

interface InAppDriverMapProps {
  center: [number, number];
  driverLocation?: [number, number] | null;
  driverHeading?: number;
  storeLocation?: [number, number] | null;
  storeLabel?: string;
  storeLogoUrl?: string;
  activeOrder?: Order | null;
  availableOrders?: Order[];
  route?: ActiveNavigationRoute | null;
  fleetDrivers?: DriverLiveState[];
  trailPoints?: DriverTrailPoint[];
  onSelectOrder?: (order: Order) => void;
  onSelectDriver?: (driver: DriverLiveState) => void;
  className?: string;
  bottomOffsetPx?: number;
  mapTheme?: 'day' | 'night';
}

const STATUS_COLOR: Record<string, string> = {
  disponible: '#10b981',
  en_ruta: '#3b82f6',
  descanso: '#f59e0b',
  offline: '#71717a',
};

/**
 * Extrae las coordenadas GPS EXACTAS del pedido (nunca inventa ni desplaza coordenadas).
 * 1) `deliveryLat` / `deliveryLng` numéricos válidos.
 * 2) Enlaces de Google Maps / Waze o pares `lat, lng` presentes en `deliveryReference` o `deliveryAddress`.
 */
export function extractExactOrderCoords(order: Order | null | undefined): [number, number] | null {
  if (!order) return null;

  const isValidLatLng = (lat: number, lng: number): boolean =>
    Number.isFinite(lat) &&
    Number.isFinite(lng) &&
    Math.abs(lat) <= 90 &&
    Math.abs(lng) <= 180 &&
    (Math.abs(lat) > 0.0001 || Math.abs(lng) > 0.0001);

  const rawLat = order.deliveryLat ?? (order as unknown as { delivery_lat?: unknown }).delivery_lat;
  const rawLng = order.deliveryLng ?? (order as unknown as { delivery_lng?: unknown }).delivery_lng;
  if (
    rawLat !== null &&
    rawLat !== undefined &&
    rawLat !== '' &&
    rawLng !== null &&
    rawLng !== undefined &&
    rawLng !== ''
  ) {
    const parsedLat = Number(rawLat);
    const parsedLng = Number(rawLng);
    if (isValidLatLng(parsedLat, parsedLng)) {
      return [parsedLat, parsedLng];
    }
  }

  const haystacks = [order.deliveryReference, order.deliveryAddress].filter(
    (s): s is string => typeof s === 'string' && s.trim().length > 0
  );

  const patterns = [
    /[?&](?:q|ll|destination|center|query)=(-?\d{1,2}\.\d{3,}),\s*(-?\d{1,3}\.\d{3,})/i,
    /@(-?\d{1,2}\.\d{3,}),\s*(-?\d{1,3}\.\d{3,})/,
    /(?:^|[\s:(])(-?\d{1,2}\.\d{4,})\s*,\s*(-?\d{1,3}\.\d{4,})(?:$|[\s),])/,
  ];

  for (const text of haystacks) {
    for (const re of patterns) {
      const m = text.match(re);
      if (m) {
        const lat = Number(m[1]);
        const lng = Number(m[2]);
        if (isValidLatLng(lat, lng)) {
          return [lat, lng];
        }
      }
    }
  }

  return null;
}

export function formatExactCoords(coords: [number, number]): string {
  return `${coords[0].toFixed(6)}, ${coords[1].toFixed(6)}`;
}

export function getOrderApproxCoords(
  order: Order,
  fallbackCenter: [number, number]
): [number, number] {
  const exact = extractExactOrderCoords(order);
  if (exact) return exact;
  // Deterministic offset around branch center ONLY for legacy overview fallback
  let hash = 0;
  const seed = order.id || order.orderNumber || 'order';
  for (let i = 0; i < seed.length; i++) {
    hash = (hash * 31 + seed.charCodeAt(i)) | 0;
  }
  const latOff = ((hash % 180) - 90) * 0.00018;
  const lngOff = (((hash >> 8) % 180) - 90) * 0.00018;
  return [fallbackCenter[0] + latOff, fallbackCenter[1] + lngOff];
}

export const InAppDriverMap: React.FC<InAppDriverMapProps> = ({
  center,
  driverLocation,
  driverHeading = 0,
  storeLocation,
  storeLabel = 'Local',
  storeLogoUrl,
  activeOrder,
  availableOrders = [],
  route,
  fleetDrivers = [],
  trailPoints = [],
  onSelectOrder,
  onSelectDriver,
  className = 'w-full h-full',
  bottomOffsetPx = 0,
  mapTheme = 'day',
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const layerGroupRef = useRef<L.LayerGroup | null>(null);
  const googleMapRef = useRef<GoogleMapsMap | null>(null);
  const googleNamespaceRef = useRef<GoogleMapsNamespace | null>(null);
  const googleOverlaysRef = useRef<GoogleMapsMVCObject[]>([]);
  const lastFittedKeyRef = useRef<string>('');
  const initialCenterRef = useRef<[number, number]>(center);
  const initialThemeRef = useRef<'day' | 'night'>(mapTheme);

  const [mapEngine, setMapEngine] = useState<'loading' | 'google' | 'leaflet'>('loading');
  const [googleMapsRevision, setGoogleMapsRevision] = useState(0);

  useEffect(() => {
    const onMapsUpdated = () => setGoogleMapsRevision((r) => r + 1);
    window.addEventListener('gastro_google_maps_updated', onMapsUpdated);
    return () => window.removeEventListener('gastro_google_maps_updated', onMapsUpdated);
  }, []);

  // Initialize Google Maps JS if configured, otherwise fallback to Leaflet/OSM
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    let cancelled = false;
    lastFittedKeyRef.current = '';

    const clearGoogle = () => {
      for (const obj of googleOverlaysRef.current) {
        try {
          obj.setMap(null);
        } catch {
          // noop
        }
      }
      googleOverlaysRef.current = [];
      googleMapRef.current = null;
      googleNamespaceRef.current = null;
    };

    const clearLeaflet = () => {
      if (mapRef.current) {
        mapRef.current.remove();
        mapRef.current = null;
        layerGroupRef.current = null;
      }
    };

    const initLeaflet = () => {
      if (cancelled || !containerRef.current || mapRef.current) return;
      clearGoogle();
      const map = L.map(containerRef.current, {
        center: initialCenterRef.current,
        zoom: 15,
        zoomControl: false,
        attributionControl: false,
      });

      L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
        maxZoom: 19,
      }).addTo(map);

      const group = L.layerGroup().addTo(map);
      mapRef.current = map;
      layerGroupRef.current = group;
      setMapEngine('leaflet');
    };

    void loadGoogleMapsJs().then((gmaps) => {
      if (cancelled || !containerRef.current) return;
      if (!gmaps) {
        initLeaflet();
        return;
      }
      clearLeaflet();
      containerRef.current.innerHTML = '';
      try {
        const gmap = new gmaps.Map(containerRef.current, {
          center: { lat: initialCenterRef.current[0], lng: initialCenterRef.current[1] },
          zoom: 15,
          disableDefaultUI: true,
          gestureHandling: 'greedy',
          clickableIcons: false,
          styles: initialThemeRef.current === 'night' ? GOOGLE_NIGHT_MAP_STYLES : [],
        });
        googleNamespaceRef.current = gmaps;
        googleMapRef.current = gmap;
        setMapEngine('google');
      } catch {
        initLeaflet();
      }
    });

    return () => {
      cancelled = true;
      clearGoogle();
      clearLeaflet();
    };
  }, [googleMapsRevision]);

  // Apply Day (high-contrast) or Night (anti-glare dark) theme
  useEffect(() => {
    if (mapEngine === 'google' && googleMapRef.current?.setOptions) {
      googleMapRef.current.setOptions({
        styles: mapTheme === 'night' ? GOOGLE_NIGHT_MAP_STYLES : [],
      });
      return;
    }
    const map = mapRef.current;
    if (!map) return;
    const tilePane = map.getPane('tilePane');
    if (!tilePane) return;
    if (mapTheme === 'night') {
      tilePane.style.filter = 'invert(100%) hue-rotate(180deg) brightness(92%) contrast(94%)';
    } else {
      tilePane.style.filter = 'contrast(106%) saturate(108%)';
    }
  }, [mapTheme, mapEngine]);

  // Render overlays on Google Maps when active
  useEffect(() => {
    if (mapEngine !== 'google') return;
    const gmaps = googleNamespaceRef.current;
    const gmap = googleMapRef.current;
    if (!gmaps || !gmap) return;

    for (const obj of googleOverlaysRef.current) {
      try {
        obj.setMap(null);
      } catch {
        // noop
      }
    }
    const nextOverlays: GoogleMapsMVCObject[] = [];
    const pushOverlay = (o: GoogleMapsMVCObject | null) => {
      if (o) nextOverlays.push(o);
    };

    // 1. Store origin marker
    if (storeLocation) {
      const safeLabel = String(storeLabel || 'Local').replace(/[<>"'&]/g, '');
      const initials = safeLabel.slice(0, 2).toUpperCase() || 'LO';
      const resolvedLogo = resolveMediaUrl(String(storeLogoUrl || '').trim());
      const safeLogo = resolvedLogo.replace(/"/g, '&quot;');
      const innerVisual = safeLogo
        ? `<img src="${safeLogo}" alt="${safeLabel}" onerror="this.style.display='none';this.nextElementSibling.style.display='flex';" style="width:100%;height:100%;object-fit:contain;padding:4px;border-radius:12px;" /><span style="display:none;align-items:center;justify-content:center;width:100%;height:100%;font-weight:800;font-size:14px;color:#18181b;">${initials}</span>`
        : `<span style="font-weight:800;font-size:14px;color:#18181b;">${initials}</span>`;
      const html = `<div style="display:flex;flex-direction:column;align-items:center;transform:translate(-50%,-21px);">
        <div style="width:42px;height:42px;border-radius:14px;background:#ffffff;display:flex;align-items:center;justify-content:center;border:2.5px solid #18181b;box-shadow:0 6px 18px rgba(0,0,0,0.28);overflow:hidden;">
          ${innerVisual}
        </div>
        <div style="margin-top:3px;padding:1px 7px;border-radius:9999px;background:rgba(24,24,27,0.88);color:#fff;font-size:10px;font-weight:700;white-space:nowrap;box-shadow:0 2px 6px rgba(0,0,0,0.2);">${safeLabel}</div>
      </div>`;
      pushOverlay(createGoogleHtmlOverlay(gmaps, gmap, storeLocation, html, 500));
    }

    // 2. Historical breadcrumb trail
    if (trailPoints.length > 1 && gmaps.Polyline) {
      const path = trailPoints.map((pt) => ({ lat: pt.lat, lng: pt.lng }));
      pushOverlay(
        new gmaps.Polyline({
          map: gmap,
          path,
          strokeColor: '#6366f1',
          strokeOpacity: 0.75,
          strokeWeight: 4,
        })
      );
    }

    // 3. Active route polyline
    if (route && route.coordinates.length > 1 && gmaps.Polyline) {
      const path = route.coordinates.map(([lat, lng]) => ({ lat, lng }));
      pushOverlay(
        new gmaps.Polyline({
          map: gmap,
          path,
          strokeColor: '#1d4ed8',
          strokeOpacity: 0.28,
          strokeWeight: 9,
          zIndex: 10,
        })
      );
      pushOverlay(
        new gmaps.Polyline({
          map: gmap,
          path,
          strokeColor: '#2563eb',
          strokeOpacity: 0.96,
          strokeWeight: 5,
          zIndex: 11,
        })
      );
    }

    // 4. Available ready orders
    availableOrders.forEach((order) => {
      if (activeOrder && order.id === activeOrder.id) return;
      const coords = extractExactOrderCoords(order);
      if (!coords) return;
      const ordCode = order.orderNumber.startsWith('#') ? order.orderNumber : `#${order.orderNumber}`;
      const html = `<div style="display:inline-flex;padding:4px 8px;border-radius:9999px;background:#10b981;color:#fff;font-weight:800;font-size:11px;border:2px solid #fff;box-shadow:0 4px 12px rgba(16,185,129,0.38);white-space:nowrap;">${ordCode}</div>`;
      pushOverlay(
        createGoogleHtmlOverlay(
          gmaps,
          gmap,
          coords,
          html,
          400,
          true,
          onSelectOrder ? () => onSelectOrder(order) : undefined
        )
      );
    });

    // 5. Active order destination + 70m arrival geofence
    const activeDestCoords = extractExactOrderCoords(activeOrder);
    if (activeOrder && activeDestCoords) {
      if (gmaps.Circle) {
        pushOverlay(
          new gmaps.Circle({
            map: gmap,
            center: { lat: activeDestCoords[0], lng: activeDestCoords[1] },
            radius: 70,
            strokeColor: '#ef4444',
            strokeOpacity: 0.8,
            strokeWeight: 1.5,
            fillColor: '#ef4444',
            fillOpacity: 0.12,
          })
        );
      }
      const activeCode = activeOrder.orderNumber.startsWith('#')
        ? activeOrder.orderNumber
        : `#${activeOrder.orderNumber}`;
      const safeCustomerFirst = String(activeOrder.customerName || 'Cliente')
        .split(' ')[0]
        .replace(/[<>"'&]/g, '');
      const html = `<div style="transform:translate(-50%,calc(-100% + 5px));display:inline-flex;flex-direction:column;align-items:center;">
        <div style="padding:4px 9px;border-radius:9999px;background:#ef4444;color:#fff;font-weight:800;font-size:11px;border:2px solid #fff;box-shadow:0 6px 16px rgba(239,68,68,0.4);white-space:nowrap;">${safeCustomerFirst} · ${activeCode}</div>
        <div style="width:10px;height:10px;border-radius:9999px;background:#ef4444;border:2px solid #fff;margin-top:2px;box-shadow:0 2px 6px rgba(0,0,0,0.35);"></div>
      </div>`;
      pushOverlay(createGoogleHtmlOverlay(gmaps, gmap, activeDestCoords, html, 800));
    }

    // 6. Fleet drivers
    fleetDrivers.forEach((drv) => {
      if (!drv.lastLocation) return;
      const color = STATUS_COLOR[drv.status] || '#71717a';
      const initials = drv.driverName
        .split(' ')
        .slice(0, 2)
        .map((n) => n[0])
        .join('')
        .toUpperCase();
      const html = `<div style="display:flex;align-items:center;gap:4px;padding:3px 8px 3px 4px;border-radius:9999px;background:#18181b;color:#fff;border:2px solid ${color};box-shadow:0 4px 12px rgba(0,0,0,0.3);white-space:nowrap;">
        <span style="width:20px;height:20px;border-radius:9999px;background:${color};display:inline-flex;align-items:center;justify-content:center;font-size:10px;font-weight:800;">${initials}</span>
        <span style="font-size:11px;font-weight:700;">${drv.driverName.split(' ')[0]}</span>
      </div>`;
      pushOverlay(
        createGoogleHtmlOverlay(
          gmaps,
          gmap,
          [drv.lastLocation.lat, drv.lastLocation.lng],
          html,
          700,
          true,
          onSelectDriver ? () => onSelectDriver(drv) : undefined
        )
      );
    });

    // 7. Current driver live marker with heading arrow
    if (driverLocation) {
      const html = `<div style="position:relative;width:36px;height:36px;display:flex;align-items:center;justify-content:center;">
        <div style="position:absolute;inset:0;border-radius:9999px;background:rgba(37,99,235,0.22);"></div>
        <div style="width:22px;height:22px;border-radius:9999px;background:#2563eb;border:3px solid #fff;box-shadow:0 3px 10px rgba(37,99,235,0.55);display:flex;align-items:center;justify-content:center;transform:rotate(${Math.round(
          driverHeading
        )}deg);">
          <div style="width:0;height:0;border-left:4px solid transparent;border-right:4px solid transparent;border-bottom:7px solid #fff;margin-top:-2px;"></div>
        </div>
      </div>`;
      pushOverlay(createGoogleHtmlOverlay(gmaps, gmap, driverLocation, html, 1000, true));
    }

    googleOverlaysRef.current = nextOverlays;

    // Auto-encuadrar
    const hasMatchingRoute =
      Boolean(route && route.coordinates.length > 1) &&
      (!activeOrder || route?.orderId === activeOrder.id);
    const fitKey = activeOrder
      ? `order:${activeOrder.id}:${activeDestCoords ? activeDestCoords.join(',') : 'none'}:${hasMatchingRoute ? 'routed' : 'direct'}`
      : driverLocation
      ? 'driver'
      : 'init';

    if (lastFittedKeyRef.current !== fitKey) {
      lastFittedKeyRef.current = fitKey;
      const padding = {
        top: 80,
        right: 36,
        bottom: Math.max(80, bottomOffsetPx + 32),
        left: 36,
      };
      if (hasMatchingRoute && route && gmaps.LatLngBounds && gmap.fitBounds) {
        const bounds = new gmaps.LatLngBounds();
        route.coordinates.forEach(([lat, lng]) => bounds.extend({ lat, lng }));
        if (activeDestCoords) bounds.extend({ lat: activeDestCoords[0], lng: activeDestCoords[1] });
        if (driverLocation) bounds.extend({ lat: driverLocation[0], lng: driverLocation[1] });
        gmap.fitBounds(bounds, padding);
      } else if (activeDestCoords && driverLocation && gmaps.LatLngBounds && gmap.fitBounds) {
        const bounds = new gmaps.LatLngBounds();
        bounds.extend({ lat: driverLocation[0], lng: driverLocation[1] });
        bounds.extend({ lat: activeDestCoords[0], lng: activeDestCoords[1] });
        gmap.fitBounds(bounds, padding);
      } else if (activeDestCoords) {
        gmap.setCenter({ lat: activeDestCoords[0], lng: activeDestCoords[1] });
        gmap.setZoom(16);
      } else if (driverLocation) {
        gmap.setCenter({ lat: driverLocation[0], lng: driverLocation[1] });
        gmap.setZoom(15);
      }
    }
  }, [
    mapEngine,
    driverLocation,
    driverHeading,
    storeLocation,
    storeLabel,
    storeLogoUrl,
    activeOrder,
    availableOrders,
    route,
    fleetDrivers,
    trailPoints,
    bottomOffsetPx,
    onSelectOrder,
    onSelectDriver,
  ]);

  // Re-render markers, polylines, and geofence rings (Leaflet fallback)
  useEffect(() => {
    if (mapEngine !== 'leaflet') return;
    const map = mapRef.current;
    const group = layerGroupRef.current;
    if (!map || !group) return;

    group.clearLayers();

    // 1. Store origin marker (con logo de sucursal/marca)
    if (storeLocation) {
      const safeLabel = String(storeLabel || 'Local').replace(/[<>"'&]/g, '');
      const initials = safeLabel.slice(0, 2).toUpperCase() || 'LO';
      const resolvedLogo = resolveMediaUrl(String(storeLogoUrl || '').trim());
      const safeLogo = resolvedLogo.replace(/"/g, '&quot;');
      const innerVisual = safeLogo
        ? `<img src="${safeLogo}" alt="${safeLabel}" onerror="this.style.display='none';this.nextElementSibling.style.display='flex';" style="width:100%;height:100%;object-fit:contain;padding:4px;border-radius:12px;" /><span style="display:none;align-items:center;justify-content:center;width:100%;height:100%;font-weight:800;font-size:14px;color:#18181b;">${initials}</span>`
        : `<span style="font-weight:800;font-size:14px;color:#18181b;">${initials}</span>`;
      const storeIcon = L.divIcon({
        className: 'kh-map-store-pin',
        html: `<div style="display:flex;flex-direction:column;align-items:center;pointer-events:auto;">
          <div style="width:42px;height:42px;border-radius:14px;background:#ffffff;display:flex;align-items:center;justify-content:center;border:2.5px solid #18181b;box-shadow:0 6px 18px rgba(0,0,0,0.28);overflow:hidden;">
            ${innerVisual}
          </div>
          <div style="margin-top:3px;padding:1px 7px;border-radius:9999px;background:rgba(24,24,27,0.88);color:#fff;font-size:10px;font-weight:700;white-space:nowrap;box-shadow:0 2px 6px rgba(0,0,0,0.2);">${safeLabel}</div>
        </div>`,
        iconSize: [110, 62],
        iconAnchor: [55, 21],
      });
      L.marker(storeLocation, { icon: storeIcon, zIndexOffset: 500 })
        .bindTooltip(safeLabel, { direction: 'top', offset: [0, -22] })
        .addTo(group);
    }

    // 2. Historical breadcrumb trail (for Control Tower playback)
    if (trailPoints.length > 1) {
      const latlngs = trailPoints.map((pt) => [pt.lat, pt.lng] as [number, number]);
      L.polyline(latlngs, {
        color: '#6366f1',
        weight: 4,
        opacity: 0.75,
        dashArray: '6 6',
      }).addTo(group);

      const startPt = latlngs[0];
      const endPt = latlngs[latlngs.length - 1];
      L.circleMarker(startPt, {
        radius: 6,
        color: '#fff',
        weight: 2,
        fillColor: '#10b981',
        fillOpacity: 1,
      })
        .bindTooltip('Inicio de recorrido')
        .addTo(group);
      L.circleMarker(endPt, {
        radius: 6,
        color: '#fff',
        weight: 2,
        fillColor: '#6366f1',
        fillOpacity: 1,
      })
        .bindTooltip('Último punto')
        .addTo(group);
    }

    // 3. Active route polyline
    if (route && route.coordinates.length > 1) {
      // Soft outer casing
      L.polyline(route.coordinates, {
        color: '#1d4ed8',
        weight: 8,
        opacity: 0.25,
        lineJoin: 'round',
        lineCap: 'round',
      }).addTo(group);

      // Inner crisp route line
      L.polyline(route.coordinates, {
        color: '#2563eb',
        weight: 4.5,
        opacity: 0.95,
        lineJoin: 'round',
        lineCap: 'round',
      }).addTo(group);
    }

    // 4. Available ready orders (solo pins con coordenadas GPS exactas para evitar desvíos)
    availableOrders.forEach((order) => {
      if (activeOrder && order.id === activeOrder.id) return;
      const coords = extractExactOrderCoords(order);
      if (!coords) return;
      const ordCode = order.orderNumber.startsWith('#') ? order.orderNumber : `#${order.orderNumber}`;
      const pinIcon = L.divIcon({
        className: 'kh-map-order-pin',
        html: `<div style="position:relative;transform:translate(-50%,-50%);display:inline-flex;padding:4px 8px;border-radius:9999px;background:#10b981;color:#fff;font-weight:800;font-size:11px;border:2px solid #fff;box-shadow:0 4px 12px rgba(16,185,129,0.38);white-space:nowrap;">${ordCode}</div>`,
        iconSize: [0, 0],
        iconAnchor: [0, 0],
      });
      const marker = L.marker(coords, { icon: pinIcon }).addTo(group);
      if (onSelectOrder) {
        marker.on('click', () => onSelectOrder(order));
      }
    });

    // 5. Active order destination + 70m arrival geofence (solo si tiene GPS exacto)
    const activeDestCoords = extractExactOrderCoords(activeOrder);
    if (activeOrder && activeDestCoords) {
      L.circle(activeDestCoords, {
        radius: 70,
        color: '#ef4444',
        weight: 1.5,
        fillColor: '#ef4444',
        fillOpacity: 0.1,
        dashArray: '4 4',
      }).addTo(group);

      const activeCode = activeOrder.orderNumber.startsWith('#')
        ? activeOrder.orderNumber
        : `#${activeOrder.orderNumber}`;
      const safeCustomerFirst = String(activeOrder.customerName || 'Cliente')
        .split(' ')[0]
        .replace(/[<>"'&]/g, '');
      const destIcon = L.divIcon({
        className: 'kh-map-dest-pin',
        html: `<div style="position:relative;transform:translate(-50%,calc(-100% + 5px));display:inline-flex;flex-direction:column;align-items:center;pointer-events:auto;">
          <div style="padding:4px 9px;border-radius:9999px;background:#ef4444;color:#fff;font-weight:800;font-size:11px;border:2px solid #fff;box-shadow:0 6px 16px rgba(239,68,68,0.4);white-space:nowrap;">${safeCustomerFirst} · ${activeCode}</div>
          <div style="width:10px;height:10px;border-radius:9999px;background:#ef4444;border:2px solid #fff;margin-top:2px;box-shadow:0 2px 6px rgba(0,0,0,0.35);"></div>
        </div>`,
        iconSize: [0, 0],
        iconAnchor: [0, 0],
      });
      L.marker(activeDestCoords, { icon: destIcon, zIndexOffset: 800 }).addTo(group);
    }

    // 6. Fleet drivers (for Control Tower)
    fleetDrivers.forEach((drv) => {
      if (!drv.lastLocation) return;
      const color = STATUS_COLOR[drv.status] || '#71717a';
      const initials = drv.driverName
        .split(' ')
        .slice(0, 2)
        .map((n) => n[0])
        .join('')
        .toUpperCase();
      const drvIcon = L.divIcon({
        className: 'kh-map-fleet-driver',
        html: `<div style="display:flex;align-items:center;gap:4px;padding:3px 8px 3px 4px;border-radius:9999px;background:#18181b;color:#fff;border:2px solid ${color};box-shadow:0 4px 12px rgba(0,0,0,0.3);white-space:nowrap;">
          <span style="width:20px;height:20px;border-radius:9999px;background:${color};display:inline-flex;align-items:center;justify-content:center;font-size:10px;font-weight:800;">${initials}</span>
          <span style="font-size:11px;font-weight:700;">${drv.driverName.split(' ')[0]}</span>
        </div>`,
        iconSize: [96, 28],
        iconAnchor: [48, 14],
      });
      const marker = L.marker([drv.lastLocation.lat, drv.lastLocation.lng], {
        icon: drvIcon,
      }).addTo(group);
      if (onSelectDriver) {
        marker.on('click', () => onSelectDriver(drv));
      }
    });

    // 7. Current driver live marker with heading arrow
    if (driverLocation) {
      const driverIcon = L.divIcon({
        className: 'kh-map-self-driver',
        html: `<div style="position:relative;width:36px;height:36px;display:flex;align-items:center;justify-content:center;">
          <div style="position:absolute;inset:0;border-radius:9999px;background:rgba(37,99,235,0.22);"></div>
          <div style="width:22px;height:22px;border-radius:9999px;background:#2563eb;border:3px solid #fff;box-shadow:0 3px 10px rgba(37,99,235,0.55);display:flex;align-items:center;justify-content:center;transform:rotate(${Math.round(
            driverHeading
          )}deg);">
            <div style="width:0;height:0;border-left:4px solid transparent;border-right:4px solid transparent;border-bottom:7px solid #fff;margin-top:-2px;"></div>
          </div>
        </div>`,
        iconSize: [36, 36],
        iconAnchor: [18, 18],
      });
      L.marker(driverLocation, { icon: driverIcon, zIndexOffset: 1000 }).addTo(group);
    }

    // Auto-encuadrar al cambiar de pedido activo, recibir su ruta o detectar destino exacto
    const hasMatchingRoute =
      Boolean(route && route.coordinates.length > 1) &&
      (!activeOrder || route?.orderId === activeOrder.id);
    const fitKey = activeOrder
      ? `order:${activeOrder.id}:${activeDestCoords ? activeDestCoords.join(',') : 'none'}:${hasMatchingRoute ? 'routed' : 'direct'}`
      : driverLocation
      ? 'driver'
      : 'init';

    if (lastFittedKeyRef.current !== fitKey) {
      lastFittedKeyRef.current = fitKey;
      const fitPadding = {
        paddingTopLeft: [36, 80] as [number, number],
        paddingBottomRight: [36, Math.max(80, bottomOffsetPx + 32)] as [number, number],
        maxZoom: 17,
      };
      if (hasMatchingRoute && route) {
        const pts: [number, number][] = [...route.coordinates];
        if (activeDestCoords) pts.push(activeDestCoords);
        if (driverLocation) pts.push(driverLocation);
        map.fitBounds(L.latLngBounds(pts), fitPadding);
      } else if (activeDestCoords && driverLocation) {
        map.fitBounds(L.latLngBounds([driverLocation, activeDestCoords]), fitPadding);
      } else if (activeDestCoords) {
        map.setView(activeDestCoords, 16.5, { animate: true });
      } else if (driverLocation) {
        map.setView(driverLocation, 15.5, { animate: false });
      }
    }
  }, [
    center,
    driverLocation,
    driverHeading,
    storeLocation,
    storeLabel,
    storeLogoUrl,
    activeOrder,
    availableOrders,
    route,
    fleetDrivers,
    trailPoints,
    bottomOffsetPx,
    onSelectOrder,
    onSelectDriver,
    mapEngine,
  ]);

  const handleRecenter = () => {
    const activeDestCoords = extractExactOrderCoords(activeOrder);

    if (mapEngine === 'google' && googleMapRef.current && googleNamespaceRef.current) {
      const gmap = googleMapRef.current;
      const gmaps = googleNamespaceRef.current;
      const padding = {
        top: 80,
        right: 36,
        bottom: Math.max(80, bottomOffsetPx + 32),
        left: 36,
      };
      if (route && route.coordinates.length > 1 && gmaps.LatLngBounds && gmap.fitBounds) {
        const bounds = new gmaps.LatLngBounds();
        route.coordinates.forEach(([lat, lng]) => bounds.extend({ lat, lng }));
        if (activeDestCoords) bounds.extend({ lat: activeDestCoords[0], lng: activeDestCoords[1] });
        if (driverLocation) bounds.extend({ lat: driverLocation[0], lng: driverLocation[1] });
        gmap.fitBounds(bounds, padding);
      } else if (activeDestCoords && driverLocation && gmaps.LatLngBounds && gmap.fitBounds) {
        const bounds = new gmaps.LatLngBounds();
        bounds.extend({ lat: driverLocation[0], lng: driverLocation[1] });
        bounds.extend({ lat: activeDestCoords[0], lng: activeDestCoords[1] });
        gmap.fitBounds(bounds, padding);
      } else if (activeDestCoords) {
        gmap.panTo({ lat: activeDestCoords[0], lng: activeDestCoords[1] });
        gmap.setZoom(16);
      } else if (driverLocation) {
        gmap.panTo({ lat: driverLocation[0], lng: driverLocation[1] });
        gmap.setZoom(16);
      } else {
        gmap.panTo({ lat: center[0], lng: center[1] });
        gmap.setZoom(15);
      }
      return;
    }

    const map = mapRef.current;
    if (!map) return;
    const fitPadding = {
      paddingTopLeft: [36, 80] as [number, number],
      paddingBottomRight: [36, Math.max(80, bottomOffsetPx + 32)] as [number, number],
      maxZoom: 17,
    };
    if (route && route.coordinates.length > 1) {
      const pts: [number, number][] = [...route.coordinates];
      if (activeDestCoords) pts.push(activeDestCoords);
      if (driverLocation) pts.push(driverLocation);
      map.fitBounds(L.latLngBounds(pts), fitPadding);
    } else if (activeDestCoords && driverLocation) {
      map.fitBounds(L.latLngBounds([driverLocation, activeDestCoords]), fitPadding);
    } else if (activeDestCoords) {
      map.flyTo(activeDestCoords, 16.5, { duration: 0.45 });
    } else if (driverLocation) {
      map.flyTo(driverLocation, 16, { duration: 0.45 });
    } else {
      map.flyTo(center, 15, { duration: 0.45 });
    }
  };

  return (
    <div
      className={`relative overflow-hidden overscroll-none touch-none ${
        mapTheme === 'night' ? 'bg-zinc-950' : 'bg-zinc-200'
      } ${className}`}
    >
      <div ref={containerRef} className="w-full h-full z-0" />
      <button
        type="button"
        onClick={handleRecenter}
        title="Centrar mapa"
        style={{ bottom: `${Math.max(16, bottomOffsetPx + 16)}px` }}
        className={`absolute right-4 z-[450] lg:!bottom-4 h-11 w-11 rounded-2xl backdrop-blur-md border shadow-lg flex items-center justify-center transition-transform duration-150 ease-out active:scale-[0.95] cursor-pointer ${
          mapTheme === 'night'
            ? 'bg-zinc-900/95 border-zinc-700 text-white'
            : 'bg-white/95 border-zinc-300 text-zinc-950'
        }`}
      >
        <Crosshair className="w-5 h-5" />
      </button>
    </div>
  );
};
