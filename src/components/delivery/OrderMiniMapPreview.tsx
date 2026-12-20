import React, { memo, useEffect, useMemo, useState } from 'react';
import { Copy, ExternalLink, MapPin, Navigation } from 'lucide-react';
import { formatExactCoords } from './InAppDriverMap';
import {
  ensureGoogleMapsSettings,
  getGoogleMapsSettings,
  isGoogleMapsKeyValid,
} from '../../utils/googleMapsConfig';

interface OrderMiniMapPreviewProps {
  coords: [number, number] | null;
  stopNumber?: number | null;
  distanceBadge?: string | null;
  statusLabel?: string;
  statusPillClass?: string;
  onCopyCoords?: (coordsText: string) => void;
  onOpenGoogleMaps: () => void;
  onOpenWaze: () => void;
  darkMap?: boolean;
  variant?: 'card' | 'detail';
}

const TILE_SIZE = 256;
const ZOOM = 16;

const GOOGLE_DARK_MAP_STYLES = [
  'element:geometry|color:0x212121',
  'element:labels.text.fill|color:0x8a8a8a',
  'element:labels.text.stroke|color:0x212121',
  'feature:road|element:geometry.fill|color:0x2c2c2c',
  'feature:road.arterial|element:geometry|color:0x373737',
  'feature:road.highway|element:geometry|color:0x3c3c3c',
  'feature:water|element:geometry|color:0x0f172a',
];

function buildGoogleStaticMapUrl(
  lat: number,
  lng: number,
  apiKey: string,
  darkMap: boolean,
  isDetail: boolean
): string {
  const params = new URLSearchParams({
    center: `${lat.toFixed(6)},${lng.toFixed(6)}`,
    zoom: String(ZOOM),
    size: isDetail ? '640x240' : '640x320',
    scale: '2',
    maptype: 'roadmap',
    language: 'es',
    key: apiKey.trim(),
  });
  if (darkMap) {
    for (const style of GOOGLE_DARK_MAP_STYLES) {
      params.append('style', style);
    }
  }
  return `https://maps.googleapis.com/maps/api/staticmap?${params.toString()}`;
}

function computeSlippyTiles(lat: number, lng: number) {
  const n = Math.pow(2, ZOOM);
  const clampedLat = Math.max(-85.0511, Math.min(85.0511, lat));
  const latRad = (clampedLat * Math.PI) / 180;
  const xFloat = ((lng + 180) / 360) * n;
  const yFloat = ((1 - Math.log(Math.tan(latRad) + 1 / Math.cos(latRad)) / Math.PI) / 2) * n;

  const tileX = Math.floor(xFloat);
  const tileY = Math.floor(yFloat);
  const fracX = (xFloat - tileX) * TILE_SIZE;
  const fracY = (yFloat - tileY) * TILE_SIZE;

  // 3 columnas (tileX-1..tileX+1) x 2 filas cubriendo fracY sin bordes vacíos
  const startY = fracY < TILE_SIZE / 2 ? tileY - 1 : tileY;
  const yRowOffset = tileY - startY; // 1 si startY = tileY - 1, 0 si startY = tileY

  const tiles: Array<{ key: string; url: string; col: number; row: number }> = [];
  for (let row = 0; row < 2; row++) {
    const ty = startY + row;
    if (ty < 0 || ty >= n) continue;
    for (let col = 0; col < 3; col++) {
      const tx = ((tileX - 1 + col) % n + n) % n;
      tiles.push({
        key: `${ZOOM}_${tx}_${ty}`,
        url: `https://tile.openstreetmap.org/${ZOOM}/${tx}/${ty}.png`,
        col,
        row,
      });
    }
  }

  const offsetX = -(TILE_SIZE + fracX);
  const offsetY = -(yRowOffset * TILE_SIZE + fracY);

  return { tiles, offsetX, offsetY };
}

export const OrderMiniMapPreview: React.FC<OrderMiniMapPreviewProps> = memo(
  ({
    coords,
    stopNumber,
    distanceBadge,
    statusLabel,
    statusPillClass,
    onCopyCoords,
    onOpenGoogleMaps,
    onOpenWaze,
    darkMap = false,
    variant = 'card',
  }) => {
    const [googleMapsSettings, setGoogleMapsSettings] = useState(() => getGoogleMapsSettings());
    const [googleStaticFailedKey, setGoogleStaticFailedKey] = useState<string | null>(null);

    useEffect(() => {
      let active = true;
      void ensureGoogleMapsSettings().then((cfg) => {
        if (active) setGoogleMapsSettings(cfg);
      });
      const onMapsUpdated = () => {
        setGoogleStaticFailedKey(null);
        setGoogleMapsSettings(getGoogleMapsSettings());
      };
      window.addEventListener('gastro_google_maps_updated', onMapsUpdated);
      return () => {
        active = false;
        window.removeEventListener('gastro_google_maps_updated', onMapsUpdated);
      };
    }, []);

    const coordsText = coords ? formatExactCoords(coords) : null;
    const isDetail = variant === 'detail';

    const googleStaticUrl = useMemo(() => {
      if (!coords) return null;
      if (!googleMapsSettings.enabled || !isGoogleMapsKeyValid(googleMapsSettings.apiKey)) {
        return null;
      }
      return buildGoogleStaticMapUrl(
        coords[0],
        coords[1],
        googleMapsSettings.apiKey,
        darkMap,
        isDetail
      );
    }, [coords, googleMapsSettings.enabled, googleMapsSettings.apiKey, darkMap, isDetail]);

    const useGoogleStatic = Boolean(googleStaticUrl && googleStaticFailedKey !== googleStaticUrl);

    const slippy = useMemo(() => {
      if (!coords || useGoogleStatic) return null;
      return computeSlippyTiles(coords[0], coords[1]);
    }, [coords, useGoogleStatic]);

    return (
      <div
        className={`relative w-full overflow-hidden bg-[#EEF2F8] dark:bg-zinc-900 select-none ${
          isDetail ? 'h-[176px]' : 'h-[210px] sm:h-[224px]'
        }`}
      >
        {coords && (useGoogleStatic || slippy) ? (
          <>
            {useGoogleStatic && googleStaticUrl ? (
              <img
                src={googleStaticUrl}
                alt=""
                loading="lazy"
                decoding="async"
                draggable={false}
                onError={() => setGoogleStaticFailedKey(googleStaticUrl)}
                className="pointer-events-none absolute inset-0 w-full h-full object-cover"
              />
            ) : slippy ? (
              /* Rejilla de respaldo OSM si Google Static Maps no está habilitado o falla */
              <div
                aria-hidden="true"
                className="pointer-events-none absolute left-1/2 top-1/2 w-[768px] h-[512px]"
                style={{
                  transform: `translate3d(${slippy.offsetX.toFixed(1)}px, ${slippy.offsetY.toFixed(1)}px, 0)`,
                  filter: darkMap
                    ? 'invert(100%) hue-rotate(180deg) brightness(90%) contrast(94%)'
                    : 'contrast(104%) saturate(106%)',
                }}
              >
                {slippy.tiles.map((t) => (
                  <img
                    key={t.key}
                    src={t.url}
                    alt=""
                    width={TILE_SIZE}
                    height={TILE_SIZE}
                    loading="lazy"
                    decoding="async"
                    draggable={false}
                    style={{
                      position: 'absolute',
                      left: `${t.col * TILE_SIZE}px`,
                      top: `${t.row * TILE_SIZE}px`,
                      width: `${TILE_SIZE}px`,
                      height: `${TILE_SIZE}px`,
                    }}
                  />
                ))}
              </div>
            ) : null}

            {/* Gradiente sutil superior e inferior para contraste de badges sin blur pesado */}
            <div className="pointer-events-none absolute inset-x-0 top-0 h-12 bg-gradient-to-b from-black/45 to-transparent" />
            <div className="pointer-events-none absolute inset-x-0 bottom-0 h-14 bg-gradient-to-t from-black/65 via-black/30 to-transparent" />

            {/* Pin exacto con su punto inferior centrado al píxel (50%, 50%) */}
            <div className="pointer-events-none absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-[calc(100%-5px)] flex flex-col items-center">
              <div className="w-7 h-7 sm:w-8 sm:h-8 rounded-full bg-rose-600 text-white border-2 border-white shadow-lg flex items-center justify-center">
                <MapPin className="w-3.5 h-3.5 sm:w-4 sm:h-4 fill-white/25" />
              </div>
              <div className="w-2 h-2 sm:w-2.5 sm:h-2.5 -mt-1 rounded-full bg-rose-600/35 ring-2 ring-rose-600/60" />
            </div>
          </>
        ) : (
          <div
            className={`w-full h-full flex flex-col items-center justify-center gap-1 px-3 text-center bg-gradient-to-br from-[#F1F5FB] to-[#E6ECF7] dark:from-[#1E222B] dark:to-[#161920] ${
              isDetail ? 'pb-6' : 'pt-4'
            }`}
          >
            <div className="w-7 h-7 sm:w-8 sm:h-8 rounded-2xl bg-amber-500/14 text-amber-600 dark:text-amber-400 flex items-center justify-center">
              <MapPin className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
            </div>
            <p className="text-[11px] sm:text-xs font-bold text-zinc-700 dark:text-zinc-200 leading-tight">
              Sin GPS exacto
            </p>
            {isDetail && (
              <p className="text-[11px] text-zinc-500 dark:text-zinc-400">
                Se abrirá navegación por dirección escrita
              </p>
            )}
          </div>
        )}

        {/* Overlay superior: Parada + Distancia entre pedidos (izquierda) y Estado cocina/delivery (derecha) */}
        <div
          className={`absolute flex items-center justify-between gap-1 sm:gap-2 pointer-events-none ${
            isDetail ? 'top-2.5 left-2.5 right-2.5' : 'top-2 left-2 right-2 sm:top-2.5 sm:left-2.5 sm:right-2.5'
          }`}
        >
          <div className="flex items-center gap-1 sm:gap-1.5 min-w-0">
            {typeof stopNumber === 'number' && (
              <span className="h-5 sm:h-6 min-w-[20px] sm:min-w-[24px] px-1.5 sm:px-2 rounded-full bg-zinc-950 text-white text-[10px] sm:text-[11px] font-black tabular-nums inline-flex items-center justify-center shadow-sm shrink-0">
                #{stopNumber}
              </span>
            )}
            {distanceBadge && (
              <span className="h-5 sm:h-6 px-1.5 sm:px-2.5 rounded-full bg-white dark:bg-zinc-900 text-zinc-900 dark:text-zinc-100 text-[9px] sm:text-[11px] font-bold tabular-nums inline-flex items-center gap-0.5 sm:gap-1 shadow-sm truncate min-w-0">
                <Navigation className="w-2.5 h-2.5 sm:w-3 sm:h-3 text-blue-600 dark:text-blue-400 shrink-0" />
                <span className="truncate">{distanceBadge}</span>
              </span>
            )}
          </div>

          {statusLabel && (
            <span
              className={`h-5 sm:h-6 px-2 sm:px-2.5 rounded-full text-[9px] sm:text-[10px] font-extrabold inline-flex items-center shrink-0 shadow-sm bg-white dark:bg-zinc-900 ${
                statusPillClass || 'text-zinc-800 dark:text-zinc-100'
              }`}
            >
              {statusLabel}
            </span>
          )}
        </div>

        {/* Overlay inferior: en modo detalle (o desktop sm+) muestra Coordenadas + Maps/Waze; en card móvil 2-col queda limpio sin tapar el mapa */}
        {isDetail ? (
          <div className="absolute bottom-2.5 left-2.5 right-2.5 flex items-center justify-between gap-2">
            {coordsText ? (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onCopyCoords?.(coordsText);
                }}
                title={`Copiar coordenadas: ${coordsText}`}
                className="carta-m3-press h-7 max-w-[60%] px-2.5 rounded-full bg-zinc-950 text-white text-[11px] font-mono font-semibold tabular-nums inline-flex items-center gap-1.5 cursor-pointer"
              >
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 shrink-0" />
                <span className="truncate">{coordsText}</span>
                <Copy className="w-3 h-3 text-zinc-300 shrink-0" />
              </button>
            ) : (
              <span className="h-7 px-2.5 rounded-full bg-amber-500 text-zinc-950 text-[10px] font-extrabold inline-flex items-center shrink-0">
                Sin pin GPS
              </span>
            )}

            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onOpenGoogleMaps();
                }}
                className="carta-m3-press h-7 px-2.5 rounded-full bg-white text-zinc-950 text-[11px] font-extrabold inline-flex items-center gap-1 shadow-sm cursor-pointer whitespace-nowrap"
              >
                <span>Maps</span>
                <ExternalLink className="w-3 h-3 text-blue-600" />
              </button>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onOpenWaze();
                }}
                className="carta-m3-press h-7 px-2.5 rounded-full bg-sky-500 text-white text-[11px] font-extrabold inline-flex items-center gap-1 shadow-sm cursor-pointer whitespace-nowrap"
              >
                <span>Waze</span>
              </button>
            </div>
          </div>
        ) : (
          <div className="hidden sm:flex absolute bottom-2.5 left-2.5 right-2.5 items-center justify-between gap-2">
            {coordsText ? (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onCopyCoords?.(coordsText);
                }}
                title={`Copiar coordenadas: ${coordsText}`}
                className="carta-m3-press h-7 max-w-[60%] px-2.5 rounded-full bg-zinc-950 text-white text-[11px] font-mono font-semibold tabular-nums inline-flex items-center gap-1.5 cursor-pointer"
              >
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 shrink-0" />
                <span className="truncate">{coordsText}</span>
                <Copy className="w-3 h-3 text-zinc-300 shrink-0" />
              </button>
            ) : (
              <span className="h-7 px-2.5 rounded-full bg-amber-500 text-zinc-950 text-[10px] font-extrabold inline-flex items-center shrink-0">
                Sin pin GPS
              </span>
            )}

            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onOpenGoogleMaps();
                }}
                className="carta-m3-press h-7 px-2.5 rounded-full bg-white text-zinc-950 text-[11px] font-extrabold inline-flex items-center gap-1 shadow-sm cursor-pointer whitespace-nowrap"
              >
                <span>Maps</span>
                <ExternalLink className="w-3 h-3 text-blue-600" />
              </button>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onOpenWaze();
                }}
                className="carta-m3-press h-7 px-2.5 rounded-full bg-sky-500 text-white text-[11px] font-extrabold inline-flex items-center gap-1 shadow-sm cursor-pointer whitespace-nowrap"
              >
                <span>Waze</span>
              </button>
            </div>
          </div>
        )}
      </div>
    );
  }
);

OrderMiniMapPreview.displayName = 'OrderMiniMapPreview';
