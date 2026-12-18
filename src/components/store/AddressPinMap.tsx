import React, { useEffect, useRef, useState } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import {
  GoogleMapsMap,
  GoogleMapsMarker,
  loadGoogleMapsJs,
} from '../../utils/googleMapsLoader';

interface AddressPinMapProps {
  lat: number;
  lng: number;
  accentColor?: string;
  onPinChange: (lat: number, lng: number) => void;
  heightClassName?: string;
  /** Modo estilo Uber/Rappi: el pin queda fijo en el centro y el usuario mueve el mapa */
  centerPinMode?: boolean;
  hideHint?: boolean;
  roundedClassName?: string;
  showZoomControls?: boolean;
}

export const AddressPinMap: React.FC<AddressPinMapProps> = ({
  lat,
  lng,
  accentColor = '#e11d48',
  onPinChange,
  heightClassName = 'h-36 sm:h-40',
  centerPinMode = false,
  hideHint = false,
  roundedClassName = 'rounded-2xl border border-zinc-200 dark:border-neutral-800 shadow-inner',
  showZoomControls = true,
}) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const leafletMapRef = useRef<L.Map | null>(null);
  const leafletMarkerRef = useRef<L.Marker | null>(null);
  const googleMapRef = useRef<GoogleMapsMap | null>(null);
  const googleMarkerRef = useRef<GoogleMapsMarker | null>(null);

  const onPinChangeRef = useRef(onPinChange);
  const initialCoordsRef = useRef({ lat, lng });
  const suppressMoveEmitRef = useRef(false);
  const lastEmittedRef = useRef<{ lat: number; lng: number }>({ lat, lng });

  const [isDraggingMap, setIsDraggingMap] = useState(false);
  const [googleMapsRevision, setGoogleMapsRevision] = useState(0);

  useEffect(() => {
    const onMapsUpdated = () => setGoogleMapsRevision(r => r + 1);
    window.addEventListener('gastro_google_maps_updated', onMapsUpdated);
    return () => window.removeEventListener('gastro_google_maps_updated', onMapsUpdated);
  }, []);

  useEffect(() => {
    onPinChangeRef.current = onPinChange;
  }, [onPinChange]);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    let cancelled = false;
    let resizeObserver: ResizeObserver | null = null;
    const googleListeners: Array<{ remove(): void }> = [];

    const initLeaflet = () => {
      if (cancelled || !containerRef.current || leafletMapRef.current) return;
      const start = initialCoordsRef.current;
      const map = L.map(containerRef.current, {
        center: [start.lat, start.lng],
        zoom: 16,
        zoomControl: false,
        attributionControl: false,
      });

      L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
        maxZoom: 19,
      }).addTo(map);

      if (showZoomControls) {
        L.control.zoom({ position: 'bottomright' }).addTo(map);
      }

      if (centerPinMode) {
        map.on('movestart', () => {
          if (!suppressMoveEmitRef.current) {
            setIsDraggingMap(true);
          }
        });
        map.on('moveend', () => {
          setIsDraggingMap(false);
          if (suppressMoveEmitRef.current) {
            suppressMoveEmitRef.current = false;
            return;
          }
          const c = map.getCenter();
          if (
            Math.abs(c.lat - lastEmittedRef.current.lat) > 0.00001 ||
            Math.abs(c.lng - lastEmittedRef.current.lng) > 0.00001
          ) {
            lastEmittedRef.current = { lat: c.lat, lng: c.lng };
            onPinChangeRef.current(c.lat, c.lng);
          }
        });
        map.on('click', (e: L.LeafletMouseEvent) => {
          map.panTo(e.latlng, { animate: true });
        });
      } else {
        const pinIcon = L.divIcon({
          className: '',
          html: `<div style="width:28px;height:28px;border-radius:9999px;background:${accentColor};border:3px solid #fff;box-shadow:0 4px 12px rgba(0,0,0,.35);display:flex;align-items:center;justify-content:center"><div style="width:8px;height:8px;border-radius:9999px;background:#fff"></div></div>`,
          iconSize: [28, 28],
          iconAnchor: [14, 14],
        });

        const marker = L.marker([start.lat, start.lng], {
          icon: pinIcon,
          draggable: true,
          title: 'Arrastra el pin para ajustar tu ubicación exacta',
        }).addTo(map);

        marker.on('dragend', () => {
          const pos = marker.getLatLng();
          lastEmittedRef.current = { lat: pos.lat, lng: pos.lng };
          onPinChangeRef.current(pos.lat, pos.lng);
        });

        map.on('click', (e: L.LeafletMouseEvent) => {
          marker.setLatLng(e.latlng);
          lastEmittedRef.current = { lat: e.latlng.lat, lng: e.latlng.lng };
          onPinChangeRef.current(e.latlng.lat, e.latlng.lng);
        });
        leafletMarkerRef.current = marker;
      }

      leafletMapRef.current = map;
      resizeObserver = new ResizeObserver(() => map.invalidateSize());
      resizeObserver.observe(containerRef.current);
    };

    const initGoogleOrLeaflet = async () => {
      const gmaps = await loadGoogleMapsJs();
      if (cancelled || !containerRef.current) return;

      if (!gmaps) {
        initLeaflet();
        return;
      }

      try {
        const start = initialCoordsRef.current;
        const map = new gmaps.Map(containerRef.current, {
          center: { lat: start.lat, lng: start.lng },
          zoom: 17,
          disableDefaultUI: true,
          zoomControl: showZoomControls,
          gestureHandling: 'greedy',
          clickableIcons: false,
        });

        googleMapRef.current = map;

        if (centerPinMode) {
          googleListeners.push(
            map.addListener('dragstart', () => {
              setIsDraggingMap(true);
            })
          );
          googleListeners.push(
            map.addListener('idle', () => {
              setIsDraggingMap(false);
              if (suppressMoveEmitRef.current) {
                suppressMoveEmitRef.current = false;
                return;
              }
              const center = map.getCenter();
              if (!center) return;
              const cLat = center.lat();
              const cLng = center.lng();
              if (
                Math.abs(cLat - lastEmittedRef.current.lat) > 0.00001 ||
                Math.abs(cLng - lastEmittedRef.current.lng) > 0.00001
              ) {
                lastEmittedRef.current = { lat: cLat, lng: cLng };
                onPinChangeRef.current(cLat, cLng);
              }
            })
          );
          googleListeners.push(
            map.addListener('click', (e) => {
              const pt = e?.latLng;
              if (!pt) return;
              map.panTo({ lat: pt.lat(), lng: pt.lng() });
            })
          );
        } else {
          const marker = new gmaps.Marker({
            position: { lat: start.lat, lng: start.lng },
            map,
            draggable: true,
            title: 'Arrastra el pin para ajustar tu ubicación exacta',
          });
          googleMarkerRef.current = marker;

          googleListeners.push(
            marker.addListener('dragend', () => {
              const pos = marker.getPosition();
              if (!pos) return;
              const pLat = pos.lat();
              const pLng = pos.lng();
              lastEmittedRef.current = { lat: pLat, lng: pLng };
              onPinChangeRef.current(pLat, pLng);
            })
          );
          googleListeners.push(
            map.addListener('click', (e) => {
              const pt = e?.latLng;
              if (!pt) return;
              const pLat = pt.lat();
              const pLng = pt.lng();
              marker.setPosition({ lat: pLat, lng: pLng });
              lastEmittedRef.current = { lat: pLat, lng: pLng };
              onPinChangeRef.current(pLat, pLng);
            })
          );
        }
      } catch {
        googleMapRef.current = null;
        googleMarkerRef.current = null;
        initLeaflet();
      }
    };

    void initGoogleOrLeaflet();

    return () => {
      cancelled = true;
      resizeObserver?.disconnect();
      for (const l of googleListeners) {
        try {
          l.remove();
        } catch {
          // ignore
        }
      }
      if (googleMarkerRef.current) {
        googleMarkerRef.current.setMap(null);
        googleMarkerRef.current = null;
      }
      googleMapRef.current = null;
      if (leafletMapRef.current) {
        leafletMapRef.current.remove();
        leafletMapRef.current = null;
        leafletMarkerRef.current = null;
      }
    };
  }, [accentColor, centerPinMode, showZoomControls, googleMapsRevision]);

  // Sincronizar cambios externos de coordenadas (GPS o búsqueda) sin disparar bucle
  useEffect(() => {
    if (
      Math.abs(lat - lastEmittedRef.current.lat) <= 0.00001 &&
      Math.abs(lng - lastEmittedRef.current.lng) <= 0.00001
    ) {
      return;
    }

    lastEmittedRef.current = { lat, lng };
    initialCoordsRef.current = { lat, lng };

    if (googleMapRef.current) {
      suppressMoveEmitRef.current = true;
      googleMapRef.current.panTo({ lat, lng });
      if (googleMarkerRef.current) {
        googleMarkerRef.current.setPosition({ lat, lng });
      }
      return;
    }

    if (leafletMapRef.current) {
      suppressMoveEmitRef.current = true;
      leafletMapRef.current.panTo([lat, lng], { animate: true });
      if (leafletMarkerRef.current) {
        leafletMarkerRef.current.setLatLng([lat, lng]);
      }
    }
  }, [lat, lng]);

  return (
    <div className={`relative w-full ${heightClassName} overflow-hidden ${roundedClassName}`}>
      <div ref={containerRef} className="w-full h-full z-0" />

      {centerPinMode && (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 z-[400] flex items-center justify-center"
        >
          <div className="relative flex flex-col items-center -mt-9">
            <div
              className={`transition-transform duration-150 ease-out flex flex-col items-center ${
                isDraggingMap ? '-translate-y-2.5 scale-105' : 'translate-y-0 scale-100'
              }`}
            >
              <div
                style={{ backgroundColor: accentColor }}
                className="w-10 h-10 rounded-full border-[3.5px] border-white shadow-[0_8px_20px_rgba(0,0,0,0.35)] flex items-center justify-center"
              >
                <div className="w-3 h-3 rounded-full bg-white" />
              </div>
              <div
                style={{ backgroundColor: accentColor }}
                className="w-1.5 h-3.5 -mt-1 rounded-b-full shadow-sm"
              />
            </div>
            <div
              className={`rounded-full bg-black/35 blur-[1.5px] transition-all duration-150 ${
                isDraggingMap ? 'w-3.5 h-1.5 opacity-45 mt-1.5' : 'w-5 h-1.5 opacity-70 mt-0.5'
              }`}
            />
          </div>
        </div>
      )}

      {!hideHint && !centerPinMode && (
        <div className="pointer-events-none absolute top-2 left-2 z-[400] px-2.5 py-1 rounded-full bg-black/75 text-white text-[10px] font-bold backdrop-blur-xs">
          Toca o arrastra el pin para mayor precisión
        </div>
      )}
    </div>
  );
};
