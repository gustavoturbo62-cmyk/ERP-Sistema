import React, { useEffect, useMemo, useRef, useState, useCallback } from 'react';
import {
  X,
  Route,
  Sparkles,
  ArrowUp,
  ArrowDown,
  Navigation,
  Loader2,
  Check,
  MapPin,
  Clock,
  AlertCircle,
} from 'lucide-react';
import { Order } from '../../types/catalog';
import { ActiveNavigationRoute } from '../../types/delivery';
import { InAppDriverMap, extractExactOrderCoords } from './InAppDriverMap';
import {
  buildGoogleMapsMultiStopUrl,
  computeOptimizedMultiStopRoute,
  OptimizedMultiStopRoute,
  RouteStopInput,
} from '../../utils/googleRoutesOptimizer';

interface DriverRouteBuilderModalProps {
  isOpen: boolean;
  onClose: () => void;
  candidateOrders: Order[];
  preselectedOrderIds: string[];
  driverLocation: [number, number] | null;
  fallbackCenter: [number, number];
  storeLocation?: [number, number] | null;
  storeLabel?: string;
  storeLogoUrl?: string;
  mapTheme?: 'day' | 'night';
  onApplyRouteOrder?: (orderedOrderIds: string[]) => void;
}

function formatDistance(meters: number): string {
  if (!Number.isFinite(meters) || meters <= 0) return '0 m';
  if (meters < 1000) return `${Math.round(meters)} m`;
  return `${(meters / 1000).toFixed(1)} km`;
}

function formatEta(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds <= 0) return '~1 min';
  const mins = Math.max(1, Math.round(seconds / 60));
  if (mins < 60) return `~${mins} min`;
  const h = Math.floor(mins / 60);
  const rem = mins % 60;
  return rem > 0 ? `~${h}h ${rem}m` : `~${h}h`;
}

export const DriverRouteBuilderModal: React.FC<DriverRouteBuilderModalProps> = ({
  isOpen,
  onClose,
  candidateOrders,
  preselectedOrderIds,
  driverLocation,
  fallbackCenter,
  storeLocation,
  storeLabel,
  storeLogoUrl,
  mapTheme = 'day',
  onApplyRouteOrder,
}) => {
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [computedRoute, setComputedRoute] = useState<OptimizedMultiStopRoute | null>(null);
  const [isCalculating, setIsCalculating] = useState(false);
  const wasOpenRef = useRef(false);
  const autoCalculatedRef = useRef(false);

  const origin = driverLocation || storeLocation || fallbackCenter;

  // Filtrar pedidos con coordenadas GPS exactas para armar la ruta
  const validStops = useMemo<RouteStopInput[]>(() => {
    const seen = new Set<string>();
    const out: RouteStopInput[] = [];
    for (const o of candidateOrders) {
      if (seen.has(o.id)) continue;
      const coords = extractExactOrderCoords(o);
      if (!coords) continue;
      seen.add(o.id);
      out.push({
        orderId: o.id,
        orderNumber: String(o.orderNumber || '').replace(/^#+/, ''),
        customerName: o.customerName || 'Cliente',
        address: o.deliveryAddress || 'Sin dirección',
        coords,
      });
    }
    return out;
  }, [candidateOrders]);

  // Inicializar selección SOLO cuando el modal pasa de cerrado a abierto (no en re-renders del reloj 1s)
  useEffect(() => {
    if (!isOpen) {
      wasOpenRef.current = false;
      autoCalculatedRef.current = false;
      return;
    }
    if (wasOpenRef.current) return;
    wasOpenRef.current = true;
    const validSet = new Set(validStops.map((s) => s.orderId));
    const initial = preselectedOrderIds.filter((id) => validSet.has(id));
    setSelectedIds(initial.length > 0 ? initial : validStops.slice(0, 4).map((s) => s.orderId));
    setComputedRoute(null);
  }, [isOpen, preselectedOrderIds, validStops]);

  // Soporte botón/gesto Atrás de Android
  useEffect(() => {
    if (!isOpen) return;
    const onAndroidBack = (ev: Event) => {
      ev.preventDefault();
      onClose();
    };
    window.addEventListener('kh-android-back', onAndroidBack);
    return () => window.removeEventListener('kh-android-back', onAndroidBack);
  }, [isOpen, onClose]);

  const stopMap = useMemo(() => new Map(validStops.map((s) => [s.orderId, s])), [validStops]);

  const selectedStops = useMemo(
    () => selectedIds.map((id) => stopMap.get(id)).filter((s): s is RouteStopInput => Boolean(s)),
    [selectedIds, stopMap]
  );

  const runRouteCalculation = useCallback(
    async (stopsToRoute: RouteStopInput[], optimizeOrder: boolean) => {
      if (stopsToRoute.length === 0) {
        setComputedRoute(null);
        return;
      }
      setIsCalculating(true);
      try {
        const result = await computeOptimizedMultiStopRoute({
          origin,
          stops: stopsToRoute,
          optimizeOrder,
        });
        setComputedRoute(result);
        if (optimizeOrder && result.orderedStops.length > 0) {
          setSelectedIds(result.orderedStops.map((s) => s.orderId));
        }
      } finally {
        setIsCalculating(false);
      }
    },
    [origin]
  );

  // Calcular ruta automáticamente al abrir (una sola vez) cuando hay paradas seleccionadas
  useEffect(() => {
    if (!isOpen || selectedStops.length === 0 || computedRoute) return;
    if (!autoCalculatedRef.current) {
      autoCalculatedRef.current = true;
      void runRouteCalculation(selectedStops, true);
    }
  }, [isOpen, selectedStops, computedRoute, runRouteCalculation]);

  const toggleStop = (orderId: string) => {
    const nextIds = selectedIds.includes(orderId)
      ? selectedIds.filter((id) => id !== orderId)
      : [...selectedIds, orderId];
    setSelectedIds(nextIds);
    const nextStops = nextIds
      .map((id) => stopMap.get(id))
      .filter((s): s is RouteStopInput => Boolean(s));
    void runRouteCalculation(nextStops, false);
  };

  const moveStop = (index: number, delta: -1 | 1) => {
    const target = index + delta;
    if (target < 0 || target >= selectedIds.length) return;
    const next = [...selectedIds];
    const [moved] = next.splice(index, 1);
    next.splice(target, 0, moved);
    setSelectedIds(next);
    const orderedStops = next
      .map((id) => stopMap.get(id))
      .filter((s): s is RouteStopInput => Boolean(s));
    void runRouteCalculation(orderedStops, false);
  };

  const handleOpenInGoogleMaps = () => {
    const stopsForUrl =
      computedRoute && computedRoute.orderedStops.length > 0
        ? computedRoute.orderedStops
        : selectedStops;
    if (stopsForUrl.length === 0) return;
    const url = buildGoogleMapsMultiStopUrl(origin, stopsForUrl);
    if (onApplyRouteOrder) {
      onApplyRouteOrder(stopsForUrl.map((s) => s.orderId));
    }
    window.open(url, '_blank', 'noopener,noreferrer');
  };

  const previewRoute = useMemo<ActiveNavigationRoute | null>(() => {
    if (!computedRoute || computedRoute.polyline.length < 2) return null;
    const first = computedRoute.polyline[0];
    const last = computedRoute.polyline[computedRoute.polyline.length - 1];
    return {
      orderId: 'multi-stop-beta',
      origin: first,
      destination: last,
      coordinates: computedRoute.polyline,
      distanceMeters: computedRoute.totalDistanceMeters,
      durationSeconds: computedRoute.totalDurationSec,
      steps: [],
      provider: computedRoute.source === 'google_routes' ? 'mapbox' : 'direct',
    };
  }, [computedRoute]);

  const availableOrderObjects = useMemo(() => {
    const byId = new Map(candidateOrders.map((o) => [o.id, o]));
    return selectedIds
      .map((id) => byId.get(id))
      .filter((o): o is Order => Boolean(o));
  }, [candidateOrders, selectedIds]);

  const orderedStopMeta = useMemo(() => {
    const map = new Map<string, { stopNumber: number; legDistanceMeters: number; legDurationSec: number }>();
    if (computedRoute) {
      for (const s of computedRoute.orderedStops) {
        map.set(s.orderId, {
          stopNumber: s.stopNumber,
          legDistanceMeters: s.legDistanceMeters,
          legDurationSec: s.legDurationSec,
        });
      }
    }
    return map;
  }, [computedRoute]);

  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-[1200] bg-black/50 backdrop-blur-xs flex items-end sm:items-center justify-center sm:p-4"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Armar ruta de pedidos BETA"
        onClick={(e) => e.stopPropagation()}
        className="w-full sm:max-w-2xl max-h-[92dvh] rounded-t-[28px] sm:rounded-[28px] bg-[#F4F6FA] dark:bg-[#111318] border border-black/10 dark:border-white/10 shadow-2xl flex flex-col overflow-hidden"
      >
        {/* Header */}
        <header className="shrink-0 flex items-center justify-between gap-2 px-4 py-3 bg-white dark:bg-[#181B22] border-b border-black/5 dark:border-white/8">
          <div className="flex items-center gap-2 min-w-0">
            <div className="w-9 h-9 rounded-2xl bg-blue-600/12 text-blue-600 dark:text-blue-400 flex items-center justify-center shrink-0">
              <Route className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <h2 className="text-sm sm:text-base font-black text-zinc-950 dark:text-white truncate">
                  Armar Ruta
                </h2>
                <span className="px-2 py-0.5 rounded-full bg-amber-500/15 border border-amber-500/35 text-amber-700 dark:text-amber-300 text-[10px] font-black tracking-wider uppercase shrink-0">
                  BETA
                </span>
              </div>
              <p className="text-[11px] font-medium text-zinc-500 dark:text-zinc-400 truncate">
                Optimización multi-parada con Google Routes API
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar"
            className="w-9 h-9 rounded-full bg-zinc-100 dark:bg-zinc-800 text-zinc-600 dark:text-zinc-300 flex items-center justify-center hover:bg-zinc-200 dark:hover:bg-zinc-700 cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </header>

        {/* Mapa Google */}
        <div className="relative h-[220px] sm:h-[250px] shrink-0 bg-zinc-200 dark:bg-zinc-900">
          <InAppDriverMap
            center={origin}
            driverLocation={driverLocation}
            storeLocation={storeLocation}
            storeLabel={storeLabel}
            storeLogoUrl={storeLogoUrl}
            availableOrders={availableOrderObjects}
            route={previewRoute}
            mapTheme={mapTheme}
            className="w-full h-full"
          />

          {/* Resumen flotante de distancia/ETA */}
          {computedRoute && selectedStops.length > 0 && (
            <div className="absolute top-3 left-3 z-[460] px-3 py-1.5 rounded-full bg-white/95 dark:bg-zinc-900/95 border border-zinc-200 dark:border-zinc-700 shadow-md flex items-center gap-2 text-xs font-extrabold text-zinc-900 dark:text-white">
              <span>{selectedStops.length} {selectedStops.length === 1 ? 'parada' : 'paradas'}</span>
              <span className="text-zinc-300 dark:text-zinc-600">·</span>
              <span className="tabular-nums">{formatDistance(computedRoute.totalDistanceMeters)}</span>
              <span className="text-zinc-300 dark:text-zinc-600">·</span>
              <span className="text-blue-600 dark:text-blue-400 inline-flex items-center gap-1 tabular-nums">
                <Clock className="w-3 h-3" />
                {formatEta(computedRoute.totalDurationSec)}
              </span>
            </div>
          )}

          {isCalculating && (
            <div className="absolute inset-0 z-[470] bg-black/20 flex items-center justify-center">
              <div className="px-4 py-2 rounded-full bg-white dark:bg-zinc-900 text-zinc-900 dark:text-white text-xs font-bold shadow-lg flex items-center gap-2">
                <Loader2 className="w-4 h-4 animate-spin text-blue-600" />
                Optimizando ruta…
              </div>
            </div>
          )}
        </div>

        {/* Lista de paradas */}
        <div className="flex-1 overflow-y-auto px-4 py-3 space-y-2.5">
          {computedRoute?.source === 'fallback_haversine' && (
            <div className="px-3 py-2 rounded-2xl bg-amber-500/12 border border-amber-500/25 text-amber-800 dark:text-amber-200 text-[11px] font-semibold flex items-start gap-2">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>
                Usando estimación local por cercanía (Google Routes API no respondió).
                {computedRoute.error ? ` ${computedRoute.error}` : ''}
              </span>
            </div>
          )}

          <div className="flex items-center justify-between gap-2">
            <p className="text-[11px] font-extrabold uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
              Paradas disponibles ({validStops.length})
            </p>
            <button
              type="button"
              disabled={selectedStops.length < 2 || isCalculating}
              onClick={() => void runRouteCalculation(selectedStops, true)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-blue-600/12 hover:bg-blue-600/20 disabled:opacity-45 text-blue-700 dark:text-blue-300 text-xs font-bold cursor-pointer whitespace-nowrap shrink-0"
            >
              <Sparkles className="w-3.5 h-3.5" />
              Optimizar orden
            </button>
          </div>

          {validStops.length === 0 ? (
            <div className="py-8 px-4 rounded-2xl bg-white dark:bg-[#181B22] border border-zinc-200/80 dark:border-zinc-800 text-center space-y-1">
              <MapPin className="w-6 h-6 mx-auto text-zinc-400" />
              <p className="text-xs font-bold text-zinc-700 dark:text-zinc-300">
                No hay pedidos con GPS exacto para armar la ruta
              </p>
            </div>
          ) : (
            <div className="space-y-2">
              {/* Primero mostrar los seleccionados en su orden actual */}
              {selectedIds
                .map((id) => stopMap.get(id))
                .filter((s): s is RouteStopInput => Boolean(s))
                .map((stop, idx) => {
                  const meta = orderedStopMeta.get(stop.orderId);
                  return (
                    <div
                      key={stop.orderId}
                      className="rounded-2xl bg-white dark:bg-[#181B22] border border-blue-500/35 shadow-2xs p-2.5 flex items-center gap-2.5"
                    >
                      <button
                        type="button"
                        onClick={() => toggleStop(stop.orderId)}
                        className="w-7 h-7 rounded-full bg-blue-600 text-white text-xs font-black flex items-center justify-center shrink-0 cursor-pointer tabular-nums"
                        title="Quitar de la ruta"
                      >
                        {meta?.stopNumber ?? idx + 1}
                      </button>

                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-1.5 min-w-0">
                          <span className="text-xs font-black text-zinc-950 dark:text-white tabular-nums shrink-0">
                            #{stop.orderNumber}
                          </span>
                          <span className="text-xs font-semibold text-zinc-600 dark:text-zinc-300 truncate">
                            {stop.customerName}
                          </span>
                        </div>
                        <p className="text-[11px] text-zinc-500 dark:text-zinc-400 truncate">
                          {stop.address}
                        </p>
                        {meta && meta.legDistanceMeters > 0 && (
                          <p className="text-[10px] font-bold text-blue-600 dark:text-blue-400 tabular-nums mt-0.5">
                            Tramo: {formatDistance(meta.legDistanceMeters)} · {formatEta(meta.legDurationSec)}
                          </p>
                        )}
                      </div>

                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          disabled={idx === 0 || isCalculating}
                          onClick={() => moveStop(idx, -1)}
                          aria-label="Subir parada"
                          className="w-7 h-7 rounded-lg bg-zinc-100 dark:bg-zinc-800 text-zinc-600 dark:text-zinc-300 disabled:opacity-30 flex items-center justify-center cursor-pointer"
                        >
                          <ArrowUp className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          disabled={idx === selectedIds.length - 1 || isCalculating}
                          onClick={() => moveStop(idx, 1)}
                          aria-label="Bajar parada"
                          className="w-7 h-7 rounded-lg bg-zinc-100 dark:bg-zinc-800 text-zinc-600 dark:text-zinc-300 disabled:opacity-30 flex items-center justify-center cursor-pointer"
                        >
                          <ArrowDown className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  );
                })}

              {/* Luego los no seleccionados */}
              {validStops
                .filter((s) => !selectedIds.includes(s.orderId))
                .map((stop) => (
                  <button
                    key={stop.orderId}
                    type="button"
                    onClick={() => toggleStop(stop.orderId)}
                    className="w-full text-left rounded-2xl bg-white/70 dark:bg-[#181B22]/70 border border-zinc-200/80 dark:border-zinc-800 p-2.5 flex items-center gap-2.5 hover:border-blue-500/40 cursor-pointer"
                  >
                    <span className="w-7 h-7 rounded-full border-2 border-zinc-300 dark:border-zinc-600 flex items-center justify-center shrink-0">
                      <Check className="w-3.5 h-3.5 text-transparent" />
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1.5 min-w-0">
                        <span className="text-xs font-black text-zinc-800 dark:text-zinc-200 tabular-nums shrink-0">
                          #{stop.orderNumber}
                        </span>
                        <span className="text-xs font-semibold text-zinc-500 dark:text-zinc-400 truncate">
                          {stop.customerName}
                        </span>
                      </div>
                      <p className="text-[11px] text-zinc-400 dark:text-zinc-500 truncate">
                        {stop.address}
                      </p>
                    </div>
                  </button>
                ))}
            </div>
          )}
        </div>

        {/* Footer actions (single-line) */}
        <footer className="shrink-0 px-4 py-3 bg-white dark:bg-[#181B22] border-t border-black/5 dark:border-white/8 flex items-center justify-end gap-2.5">
          <button
            type="button"
            onClick={onClose}
            className="min-h-[42px] px-4 rounded-full bg-zinc-100 dark:bg-zinc-800 text-zinc-700 dark:text-zinc-200 text-xs font-bold whitespace-nowrap shrink-0 cursor-pointer"
          >
            Cerrar
          </button>
          <button
            type="button"
            disabled={selectedStops.length === 0}
            onClick={handleOpenInGoogleMaps}
            className="min-h-[42px] px-5 rounded-full bg-[#1A73E8] hover:bg-blue-600 disabled:opacity-45 text-white text-xs sm:text-sm font-bold inline-flex items-center gap-2 whitespace-nowrap shrink-0 shadow-sm cursor-pointer"
          >
            <Navigation className="w-4 h-4 shrink-0" />
            <span>Abrir en Google Maps</span>
          </button>
        </footer>
      </div>
    </div>
  );
};
