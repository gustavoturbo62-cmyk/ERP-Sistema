import React, { useEffect, useRef, useState } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import type { Tenant } from '../../types/settings';
import {
  GoogleMapsMVCObject,
  GoogleMapsMap,
  GoogleMapsMarker,
  GoogleMapsNamespace,
  loadGoogleMapsJs,
} from '../../utils/googleMapsLoader';

interface LeafletStoreMapProps {
  tenants: Tenant[];
  selectedTenantId: string;
  onSelectTenant: (tenantId: string) => void;
  customerCoords: [number, number]; // [lng, lat]
  onCustomerMove: (coords: [number, number]) => void;
  routeGeometry: [number, number][] | null; // [lng, lat][]
  accentColor?: string;
  activeMobileTab?: 'list' | 'map';
}

const DEFAULT_LAT = -11.93605;
const DEFAULT_LNG = -77.05432;

const tenantLatLng = (t: Tenant): L.LatLngTuple => [
  t.operations?.latitude || DEFAULT_LAT,
  t.operations?.longitude || DEFAULT_LNG,
];

const tenantObj = (t: Tenant): { lat: number; lng: number } => ({
  lat: t.operations?.latitude || DEFAULT_LAT,
  lng: t.operations?.longitude || DEFAULT_LNG,
});

const escapeHtml = (s: string) =>
  s.replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c] || c);

const makeStorePinSvgDataUrl = (label: string, bg: string): string => {
  const safe = escapeHtml(label).slice(0, 18);
  const width = Math.max(84, safe.length * 7.2 + 34);
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="38" viewBox="0 0 ${width} 38">
    <rect x="2" y="2" width="${width - 4}" height="26" rx="13" fill="${bg}" stroke="#ffffff" stroke-width="2"/>
    <text x="${width / 2}" y="19" text-anchor="middle" font-family="system-ui,-apple-system,sans-serif" font-size="11" font-weight="700" fill="#ffffff">${safe}</text>
    <circle cx="${width / 2}" cy="33" r="4" fill="${bg}" stroke="#ffffff" stroke-width="1.5"/>
  </svg>`;
  return `data:image/svg+xml;charset=UTF-8,${encodeURIComponent(svg)}`;
};

/**
 * Mapa interactivo de Tiendas y Cobertura:
 * Usa Google Maps JS API cuando está habilitado y validado, con respaldo automático a Leaflet.
 */
export const LeafletStoreMap: React.FC<LeafletStoreMapProps> = ({
  tenants,
  selectedTenantId,
  onSelectTenant,
  customerCoords,
  onCustomerMove,
  routeGeometry,
  accentColor = '#e11d48',
  activeMobileTab,
}) => {
  const containerRef = useRef<HTMLDivElement>(null);

  // Leaflet refs (fallback only)
  const mapRef = useRef<L.Map | null>(null);
  const storeLayerRef = useRef<L.LayerGroup | null>(null);
  const coverageLayerRef = useRef<L.LayerGroup | null>(null);
  const userMarkerRef = useRef<L.Marker | null>(null);
  const routeRef = useRef<L.Polyline | null>(null);

  // Google Maps refs
  const gmapsNsRef = useRef<GoogleMapsNamespace | null>(null);
  const googleMapRef = useRef<GoogleMapsMap | null>(null);
  const googleUserMarkerRef = useRef<GoogleMapsMarker | null>(null);
  const googleStoreMarkersRef = useRef<GoogleMapsMarker[]>([]);
  const googleCoverageShapesRef = useRef<GoogleMapsMVCObject[]>([]);
  const googleRouteRef = useRef<GoogleMapsMVCObject | null>(null);

  const [googleReadyTick, setGoogleReadyTick] = useState(0);
  const [googleMapsRevision, setGoogleMapsRevision] = useState(0);

  const onSelectRef = useRef(onSelectTenant);
  const onMoveRef = useRef(onCustomerMove);
  onSelectRef.current = onSelectTenant;
  onMoveRef.current = onCustomerMove;

  const latestPropsRef = useRef({ tenants, selectedTenantId, customerCoords });
  latestPropsRef.current = { tenants, selectedTenantId, customerCoords };

  useEffect(() => {
    const onUpdated = () => setGoogleMapsRevision(r => r + 1);
    window.addEventListener('gastro_google_maps_updated', onUpdated);
    return () => window.removeEventListener('gastro_google_maps_updated', onUpdated);
  }, []);

  // Inicializar Google Maps (o Leaflet si no hay clave configurada)
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    let cancelled = false;
    let resizeObserver: ResizeObserver | null = null;
    let t1: number | null = null;
    let t2: number | null = null;
    const googleListeners: Array<{ remove(): void }> = [];

    const initLeaflet = () => {
      if (cancelled || !containerRef.current || mapRef.current) return;
      const { customerCoords: curCoords, tenants: curTenants, selectedTenantId: curTenantId } = latestPropsRef.current;

      const map = L.map(containerRef.current, {
        center: [DEFAULT_LAT, DEFAULT_LNG],
        zoom: 13,
        zoomControl: false,
        scrollWheelZoom: true,
        dragging: true,
        touchZoom: true,
        tap: true,
      } as L.MapOptions);

      L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
        maxZoom: 19,
        attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
      }).addTo(map);
      L.control.zoom({ position: 'topright' }).addTo(map);

      coverageLayerRef.current = L.layerGroup().addTo(map);
      storeLayerRef.current = L.layerGroup().addTo(map);

      const userIcon = L.divIcon({
        className: '',
        html: '<div style="width:26px;height:26px;border-radius:9999px;background:#2563eb;border:3px solid #fff;box-shadow:0 2px 8px rgba(0,0,0,.4);display:flex;align-items:center;justify-content:center"><div style="width:8px;height:8px;border-radius:9999px;background:#fff"></div></div>',
        iconSize: [26, 26],
        iconAnchor: [13, 13],
      });
      const userMarker = L.marker([curCoords[1], curCoords[0]], {
        icon: userIcon,
        draggable: true,
        title: 'Tu ubicación (arrástrame)',
        zIndexOffset: 1000,
      }).addTo(map);
      userMarker.on('dragend', () => {
        const ll = userMarker.getLatLng();
        onMoveRef.current([ll.lng, ll.lat]);
      });
      userMarkerRef.current = userMarker;

      map.on('click', (e: L.LeafletMouseEvent) => {
        onMoveRef.current([e.latlng.lng, e.latlng.lat]);
      });

      mapRef.current = map;

      resizeObserver = new ResizeObserver(() => map.invalidateSize());
      resizeObserver.observe(containerRef.current);

      const fitInitial = () => {
        map.invalidateSize();
        const tenant = curTenants.find(t => t.id === curTenantId) || curTenants[0];
        if (tenant) {
          map.fitBounds(L.latLngBounds([tenantLatLng(tenant), [curCoords[1], curCoords[0]]]).pad(0.35), { maxZoom: 15 });
        }
      };
      t1 = window.setTimeout(fitInitial, 200);
      t2 = window.setTimeout(fitInitial, 600);
    };

    const initGoogleOrLeaflet = async () => {
      const gmaps = await loadGoogleMapsJs();
      if (cancelled || !containerRef.current) return;

      if (!gmaps) {
        initLeaflet();
        return;
      }

      try {
        const { customerCoords: curCoords, tenants: curTenants, selectedTenantId: curTenantId } = latestPropsRef.current;
        const map = new gmaps.Map(containerRef.current, {
          center: { lat: curCoords[1], lng: curCoords[0] },
          zoom: 14,
          disableDefaultUI: true,
          zoomControl: true,
          gestureHandling: 'greedy',
          clickableIcons: false,
        });

        gmapsNsRef.current = gmaps;
        googleMapRef.current = map;

        const userMarker = new gmaps.Marker({
          position: { lat: curCoords[1], lng: curCoords[0] },
          map,
          draggable: true,
          title: 'Tu ubicación (arrástrame)',
          zIndex: 1000,
          icon: gmaps.SymbolPath
            ? {
                path: gmaps.SymbolPath.CIRCLE,
                scale: 10,
                fillColor: '#2563eb',
                fillOpacity: 1,
                strokeColor: '#ffffff',
                strokeWeight: 3,
              }
            : undefined,
        });
        googleUserMarkerRef.current = userMarker;

        googleListeners.push(
          userMarker.addListener('dragend', () => {
            const pos = userMarker.getPosition();
            if (!pos) return;
            onMoveRef.current([pos.lng(), pos.lat()]);
          })
        );
        googleListeners.push(
          map.addListener('click', e => {
            const pt = e?.latLng;
            if (!pt) return;
            onMoveRef.current([pt.lng(), pt.lat()]);
          })
        );

        resizeObserver = new ResizeObserver(() => {
          gmaps.event?.trigger?.(map, 'resize');
        });
        resizeObserver.observe(containerRef.current);

        const tenant = curTenants.find(t => t.id === curTenantId) || curTenants[0];
        if (tenant && gmaps.LatLngBounds && map.fitBounds) {
          const bounds = new gmaps.LatLngBounds();
          bounds.extend(tenantObj(tenant));
          bounds.extend({ lat: curCoords[1], lng: curCoords[0] });
          map.fitBounds(bounds, 64);
        }

        setGoogleReadyTick(t => t + 1);
      } catch {
        googleMapRef.current = null;
        googleUserMarkerRef.current = null;
        gmapsNsRef.current = null;
        initLeaflet();
      }
    };

    void initGoogleOrLeaflet();

    return () => {
      cancelled = true;
      resizeObserver?.disconnect();
      if (t1 !== null) window.clearTimeout(t1);
      if (t2 !== null) window.clearTimeout(t2);

      for (const l of googleListeners) {
        try {
          l.remove();
        } catch {
          // ignore
        }
      }
      googleStoreMarkersRef.current.forEach(m => m.setMap(null));
      googleStoreMarkersRef.current = [];
      googleCoverageShapesRef.current.forEach(s => s.setMap(null));
      googleCoverageShapesRef.current = [];
      if (googleRouteRef.current) {
        googleRouteRef.current.setMap(null);
        googleRouteRef.current = null;
      }
      if (googleUserMarkerRef.current) {
        googleUserMarkerRef.current.setMap(null);
        googleUserMarkerRef.current = null;
      }
      googleMapRef.current = null;
      gmapsNsRef.current = null;

      if (mapRef.current) {
        mapRef.current.remove();
        mapRef.current = null;
        coverageLayerRef.current = null;
        storeLayerRef.current = null;
        userMarkerRef.current = null;
        routeRef.current = null;
      }
    };
  }, [googleMapsRevision]);

  // Zonas de cobertura y marcadores de tiendas
  useEffect(() => {
    // Google Maps path
    const gMap = googleMapRef.current;
    const gmaps = gmapsNsRef.current;
    if (gMap && gmaps) {
      googleCoverageShapesRef.current.forEach(s => s.setMap(null));
      googleCoverageShapesRef.current = [];
      googleStoreMarkersRef.current.forEach(m => m.setMap(null));
      googleStoreMarkersRef.current = [];

      tenants.forEach(t => {
        const selected = t.id === selectedTenantId;
        const poly = t.operations?.coveragePolygon;
        const strokeColor = selected ? accentColor : '#64748b';
        const fillColor = selected ? accentColor : '#94a3b8';

        if (Array.isArray(poly) && poly.length >= 3 && gmaps.Polygon) {
          const shape = new gmaps.Polygon({
            paths: poly.map(([lng, lat]) => ({ lat, lng })),
            strokeColor,
            strokeOpacity: selected ? 0.85 : 0.45,
            strokeWeight: selected ? 2.5 : 1.5,
            fillColor,
            fillOpacity: selected ? 0.14 : 0.05,
            clickable: false,
            map: gMap,
          });
          googleCoverageShapesRef.current.push(shape);
        } else if (gmaps.Circle) {
          const radiusMeters = Math.max(0.5, t.operations?.deliveryRadiusKm || 5) * 1000;
          const circle = new gmaps.Circle({
            center: tenantObj(t),
            radius: radiusMeters,
            strokeColor,
            strokeOpacity: selected ? 0.85 : 0.45,
            strokeWeight: selected ? 2.5 : 1.5,
            fillColor,
            fillOpacity: selected ? 0.14 : 0.05,
            clickable: false,
            map: gMap,
          });
          googleCoverageShapesRef.current.push(circle);
        }

        const short = t.name.replace('Gastro - ', '');
        const bg = selected ? accentColor : '#334155';
        const marker = new gmaps.Marker({
          position: tenantObj(t),
          map: gMap,
          title: short,
          zIndex: selected ? 900 : 100,
          icon: gmaps.Point
            ? {
                url: makeStorePinSvgDataUrl(short, bg),
                anchor: new gmaps.Point(48, 34),
              }
            : makeStorePinSvgDataUrl(short, bg),
        });
        marker.addListener('click', () => onSelectRef.current(t.id));
        googleStoreMarkersRef.current.push(marker);
      });
      return;
    }

    // Leaflet fallback path
    const covLayer = coverageLayerRef.current;
    if (covLayer) {
      covLayer.clearLayers();
      tenants.forEach(t => {
        const selected = t.id === selectedTenantId;
        const poly = t.operations?.coveragePolygon;
        const style: L.PathOptions = {
          color: selected ? accentColor : '#64748b',
          weight: selected ? 2.5 : 1.5,
          opacity: selected ? 0.85 : 0.45,
          dashArray: selected ? undefined : '6 6',
          fillColor: selected ? accentColor : '#94a3b8',
          fillOpacity: selected ? 0.14 : 0.05,
          interactive: false,
        };
        if (Array.isArray(poly) && poly.length >= 3) {
          const latLngs: L.LatLngTuple[] = poly.map(([lng, lat]) => [lat, lng]);
          L.polygon(latLngs, style).addTo(covLayer);
        } else {
          const radiusMeters = Math.max(0.5, t.operations?.deliveryRadiusKm || 5) * 1000;
          L.circle(tenantLatLng(t), { ...style, radius: radiusMeters }).addTo(covLayer);
        }
      });
    }

    const layer = storeLayerRef.current;
    if (!layer) return;
    layer.clearLayers();
    tenants.forEach(t => {
      const selected = t.id === selectedTenantId;
      const short = escapeHtml(t.name.replace('Gastro - ', ''));
      const bg = selected ? accentColor : '#334155';
      const storeSvg = `<svg xmlns="http://www.w3.org/2000/svg" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" style="flex-shrink:0"><path d="m2 7 4.41-4.41A2 2 0 0 1 7.83 2h8.34a2 2 0 0 1 1.42.59L22 7"/><path d="M4 12v8a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-8"/><path d="M15 22v-4a2 2 0 0 0-2-2h-2a2 2 0 0 0-2 2v4"/><path d="M2 7h20"/><path d="M22 7v3a2 2 0 0 1-2 2a2.7 2.7 0 0 1-1.59-.63.7.7 0 0 0-.82 0A2.7 2.7 0 0 1 16 12a2.7 2.7 0 0 1-1.59-.63.7.7 0 0 0-.82 0A2.7 2.7 0 0 1 12 12a2.7 2.7 0 0 1-1.59-.63.7.7 0 0 0-.82 0A2.7 2.7 0 0 1 8 12a2.7 2.7 0 0 1-1.59-.63.7.7 0 0 0-.82 0A2.7 2.7 0 0 1 4 12a2 2 0 0 1-2-2V7"/></svg>`;
      const icon = L.divIcon({
        className: '',
        html: `<div style="display:flex;flex-direction:column;align-items:center;transform:translate(-50%,-100%)">
          <div style="background:${bg};color:#fff;font:700 11px system-ui;padding:4px 10px;border-radius:9999px;border:2px solid #fff;box-shadow:0 3px 10px rgba(0,0,0,.35);white-space:nowrap;display:flex;align-items:center;gap:5px">${storeSvg}<span>${short}</span></div>
          <div style="width:10px;height:10px;background:${bg};border:2px solid #fff;border-radius:9999px;margin-top:2px;box-shadow:0 2px 4px rgba(0,0,0,.25)"></div>
        </div>`,
        iconSize: [0, 0],
      });
      L.marker(tenantLatLng(t), { icon, zIndexOffset: selected ? 900 : 0, title: short })
        .on('click', () => onSelectRef.current(t.id))
        .addTo(layer);
    });
  }, [tenants, selectedTenantId, accentColor, googleReadyTick]);

  // Marcador del cliente
  useEffect(() => {
    if (googleUserMarkerRef.current) {
      googleUserMarkerRef.current.setPosition({ lat: customerCoords[1], lng: customerCoords[0] });
    }
    userMarkerRef.current?.setLatLng([customerCoords[1], customerCoords[0]]);
  }, [customerCoords, googleReadyTick]);

  // Ruta y encuadre
  useEffect(() => {
    const tenant = tenants.find(t => t.id === selectedTenantId) || tenants[0];
    if (!tenant) return;

    const gMap = googleMapRef.current;
    const gmaps = gmapsNsRef.current;
    if (gMap && gmaps) {
      const store = tenantObj(tenant);
      const user = { lat: customerCoords[1], lng: customerCoords[0] };
      const path =
        routeGeometry && routeGeometry.length > 1
          ? routeGeometry.map(([lng, lat]) => ({ lat, lng }))
          : [store, user];

      if (googleRouteRef.current) {
        googleRouteRef.current.setMap(null);
        googleRouteRef.current = null;
      }
      if (gmaps.Polyline) {
        googleRouteRef.current = new gmaps.Polyline({
          path,
          geodesic: true,
          strokeColor: accentColor,
          strokeOpacity: 0.9,
          strokeWeight: 5,
          map: gMap,
        });
      }
      if (gmaps.LatLngBounds && gMap.fitBounds) {
        const bounds = new gmaps.LatLngBounds();
        bounds.extend(store);
        bounds.extend(user);
        gMap.fitBounds(bounds, 64);
      }
      return;
    }

    const map = mapRef.current;
    if (!map) return;
    const store = tenantLatLng(tenant);
    const user: L.LatLngTuple = [customerCoords[1], customerCoords[0]];
    const pts: L.LatLngTuple[] =
      routeGeometry && routeGeometry.length > 1
        ? routeGeometry.map(([lng, lat]) => [lat, lng] as L.LatLngTuple)
        : [store, user];

    routeRef.current?.remove();
    routeRef.current = L.polyline(pts, {
      color: accentColor,
      weight: 5,
      opacity: 0.9,
      dashArray: routeGeometry && routeGeometry.length > 1 ? undefined : '8 8',
    }).addTo(map);

    map.invalidateSize();
    map.fitBounds(L.latLngBounds([store, user]).pad(0.35), { animate: true, maxZoom: 15 });
  }, [tenants, selectedTenantId, customerCoords, routeGeometry, accentColor, activeMobileTab, googleReadyTick]);

  // Si cambia la pestaña móvil a 'map', recalcular tamaño y centrar
  useEffect(() => {
    if (activeMobileTab !== 'map') return;
    const tenant = tenants.find(t => t.id === selectedTenantId) || tenants[0];

    const gMap = googleMapRef.current;
    const gmaps = gmapsNsRef.current;
    if (gMap && gmaps) {
      const timer = window.setTimeout(() => {
        gmaps.event?.trigger?.(gMap, 'resize');
        if (tenant && gmaps.LatLngBounds && gMap.fitBounds) {
          const bounds = new gmaps.LatLngBounds();
          bounds.extend(tenantObj(tenant));
          bounds.extend({ lat: customerCoords[1], lng: customerCoords[0] });
          gMap.fitBounds(bounds, 64);
        }
      }, 100);
      return () => window.clearTimeout(timer);
    }

    if (mapRef.current) {
      const map = mapRef.current;
      const timer = window.setTimeout(() => {
        map.invalidateSize();
        if (tenant) {
          const store = tenantLatLng(tenant);
          const user: L.LatLngTuple = [customerCoords[1], customerCoords[0]];
          map.fitBounds(L.latLngBounds([store, user]).pad(0.35), { animate: true, maxZoom: 15 });
        }
      }, 100);
      return () => window.clearTimeout(timer);
    }
  }, [activeMobileTab, tenants, selectedTenantId, customerCoords]);

  return <div ref={containerRef} className="absolute inset-0 w-full h-full z-0" style={{ touchAction: 'none' }} />;
};

export default LeafletStoreMap;
