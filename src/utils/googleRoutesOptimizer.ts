import { ensureGoogleMapsSettings, isGoogleMapsKeyValid } from './googleMapsConfig';
import { haversineDistanceMeters } from './driverTracking';

export interface RouteStopInput {
  orderId: string;
  orderNumber: string;
  customerName: string;
  address: string;
  coords: [number, number];
}

export interface OptimizedStop {
  orderId: string;
  orderNumber: string;
  customerName: string;
  address: string;
  coords: [number, number];
  stopNumber: number;
  legDistanceMeters: number;
  legDurationSec: number;
}

export interface OptimizedMultiStopRoute {
  orderedStops: OptimizedStop[];
  polyline: [number, number][];
  totalDistanceMeters: number;
  totalDurationSec: number;
  source: 'google_routes' | 'fallback_haversine';
  error?: string;
}

const routeCache = new Map<string, { at: number; value: OptimizedMultiStopRoute }>();
const CACHE_TTL_MS = 3 * 60 * 1000;

function parseDurationSec(raw?: string | null): number {
  if (!raw) return 0;
  const m = String(raw).match(/^([\d.]+)s$/);
  if (!m) return 0;
  return Math.max(0, Math.round(Number(m[1])));
}

/** Decodifica una polilínea codificada de Google Routes / Directions API a [lat, lng][]. */
export function decodeGooglePolyline(encoded: string): [number, number][] {
  const coords: [number, number][] = [];
  let index = 0;
  let lat = 0;
  let lng = 0;

  while (index < encoded.length) {
    let shift = 0;
    let result = 0;
    let byte = 0;
    do {
      byte = encoded.charCodeAt(index++) - 63;
      result |= (byte & 0x1f) << shift;
      shift += 5;
    } while (byte >= 0x20 && index < encoded.length);
    const dLat = (result & 1) !== 0 ? ~(result >> 1) : result >> 1;
    lat += dLat;

    shift = 0;
    result = 0;
    do {
      byte = encoded.charCodeAt(index++) - 63;
      result |= (byte & 0x1f) << shift;
      shift += 5;
    } while (byte >= 0x20 && index < encoded.length);
    const dLng = (result & 1) !== 0 ? ~(result >> 1) : result >> 1;
    lng += dLng;

    coords.push([lat / 1e5, lng / 1e5]);
  }

  return coords;
}

function toLatLng(coords: [number, number]) {
  return {
    location: {
      latLng: {
        latitude: coords[0],
        longitude: coords[1],
      },
    },
  };
}

function buildCacheKey(origin: [number, number], stops: RouteStopInput[], optimize: boolean): string {
  const round = (n: number) => n.toFixed(4);
  const stopKey = stops
    .map((s) => `${s.orderId}:${round(s.coords[0])},${round(s.coords[1])}`)
    .join('|');
  return `${optimize ? 'opt' : 'seq'}|${round(origin[0])},${round(origin[1])}|${stopKey}`;
}

function buildHaversineFallback(
  origin: [number, number],
  stops: RouteStopInput[],
  optimize: boolean,
  error?: string
): OptimizedMultiStopRoute {
  const orderedInput: RouteStopInput[] = [];
  if (optimize) {
    const remaining = [...stops];
    let current = origin;
    while (remaining.length > 0) {
      let bestIdx = 0;
      let bestDist = Infinity;
      for (let i = 0; i < remaining.length; i++) {
        const d = haversineDistanceMeters(
          current[0],
          current[1],
          remaining[i].coords[0],
          remaining[i].coords[1]
        );
        if (d < bestDist) {
          bestDist = d;
          bestIdx = i;
        }
      }
      const picked = remaining.splice(bestIdx, 1)[0];
      orderedInput.push(picked);
      current = picked.coords;
    }
  } else {
    orderedInput.push(...stops);
  }

  const orderedStops: OptimizedStop[] = [];
  const polyline: [number, number][] = [origin];
  let prev = origin;
  let totalDistanceMeters = 0;
  let totalDurationSec = 0;

  orderedInput.forEach((s, idx) => {
    const dist = Math.round(
      haversineDistanceMeters(prev[0], prev[1], s.coords[0], s.coords[1])
    );
    // Estimación conservadora urbana (~22 km/h ≈ 6.1 m/s)
    const dur = Math.max(60, Math.round(dist / 6.1));
    totalDistanceMeters += dist;
    totalDurationSec += dur;
    polyline.push(s.coords);
    orderedStops.push({
      ...s,
      stopNumber: idx + 1,
      legDistanceMeters: dist,
      legDurationSec: dur,
    });
    prev = s.coords;
  });

  return {
    orderedStops,
    polyline,
    totalDistanceMeters,
    totalDurationSec,
    source: 'fallback_haversine',
    error,
  };
}

/**
 * Calcula y (opcionalmente) optimiza una ruta multi-parada usando Google Routes API v2.
 * Incluye caché en memoria de 3 minutos y fallback seguro a Haversine si la API falla.
 */
export async function computeOptimizedMultiStopRoute(params: {
  origin: [number, number];
  stops: RouteStopInput[];
  optimizeOrder?: boolean;
}): Promise<OptimizedMultiStopRoute> {
  const { origin, stops, optimizeOrder = true } = params;
  if (stops.length === 0) {
    return {
      orderedStops: [],
      polyline: [],
      totalDistanceMeters: 0,
      totalDurationSec: 0,
      source: 'fallback_haversine',
    };
  }

  const cacheKey = buildCacheKey(origin, stops, optimizeOrder);
  const cached = routeCache.get(cacheKey);
  if (cached && Date.now() - cached.at < CACHE_TTL_MS) {
    return cached.value;
  }

  const gm = await ensureGoogleMapsSettings();
  if (!gm.enabled || !isGoogleMapsKeyValid(gm.apiKey)) {
    return buildHaversineFallback(origin, stops, optimizeOrder, 'Google Maps API no configurada');
  }

  // Para rutas abiertas (sin volver al local), fijar la parada más lejana como destino final
  // cuando se optimiza y dejar las demás como intermediates para optimizeWaypointOrder.
  let destinationStop: RouteStopInput;
  let intermediateStops: RouteStopInput[];

  if (optimizeOrder && stops.length > 1) {
    let farthestIdx = 0;
    let maxDist = -1;
    for (let i = 0; i < stops.length; i++) {
      const d = haversineDistanceMeters(
        origin[0],
        origin[1],
        stops[i].coords[0],
        stops[i].coords[1]
      );
      if (d > maxDist) {
        maxDist = d;
        farthestIdx = i;
      }
    }
    destinationStop = stops[farthestIdx];
    intermediateStops = stops.filter((_, i) => i !== farthestIdx);
  } else {
    destinationStop = stops[stops.length - 1];
    intermediateStops = stops.slice(0, -1);
  }

  try {
    const body: Record<string, unknown> = {
      origin: toLatLng(origin),
      destination: toLatLng(destinationStop.coords),
      travelMode: 'DRIVE',
      routingPreference: 'TRAFFIC_AWARE',
      languageCode: 'es-419',
      units: 'METRIC',
    };

    if (intermediateStops.length > 0) {
      body.intermediates = intermediateStops.map((s) => toLatLng(s.coords));
      body.optimizeWaypointOrder = optimizeOrder && intermediateStops.length > 1;
    }

    const res = await fetch('https://routes.googleapis.com/directions/v2:computeRoutes', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Goog-Api-Key': gm.apiKey.trim(),
        'X-Goog-FieldMask':
          'routes.duration,routes.distanceMeters,routes.polyline.encodedPolyline,routes.optimizedIntermediateWaypointIndex,routes.legs.distanceMeters,routes.legs.duration',
      },
      body: JSON.stringify(body),
    });

    if (!res.ok) {
      const errText = await res.text().catch(() => '');
      throw new Error(`Routes API HTTP ${res.status}${errText ? `: ${errText.slice(0, 120)}` : ''}`);
    }

    const data = (await res.json()) as {
      routes?: Array<{
        distanceMeters?: number;
        duration?: string;
        polyline?: { encodedPolyline?: string };
        optimizedIntermediateWaypointIndex?: number[];
        legs?: Array<{ distanceMeters?: number; duration?: string }>;
      }>;
    };

    const route = data.routes?.[0];
    if (!route) {
      throw new Error('Routes API no devolvió rutas disponibles');
    }

    let orderedIntermediates = intermediateStops;
    if (
      optimizeOrder &&
      Array.isArray(route.optimizedIntermediateWaypointIndex) &&
      route.optimizedIntermediateWaypointIndex.length === intermediateStops.length
    ) {
      orderedIntermediates = route.optimizedIntermediateWaypointIndex.map(
        (idx) => intermediateStops[idx]
      );
    }

    const finalOrder = [...orderedIntermediates, destinationStop];
    const legs = Array.isArray(route.legs) ? route.legs : [];

    const orderedStops: OptimizedStop[] = finalOrder.map((stop, idx) => ({
      ...stop,
      stopNumber: idx + 1,
      legDistanceMeters: Math.round(Number(legs[idx]?.distanceMeters || 0)),
      legDurationSec: parseDurationSec(legs[idx]?.duration),
    }));

    const encoded = route.polyline?.encodedPolyline || '';
    const polyline = encoded
      ? decodeGooglePolyline(encoded)
      : [origin, ...finalOrder.map((s) => s.coords)];

    const result: OptimizedMultiStopRoute = {
      orderedStops,
      polyline,
      totalDistanceMeters: Math.round(
        Number(route.distanceMeters) ||
          orderedStops.reduce((sum, s) => sum + s.legDistanceMeters, 0)
      ),
      totalDurationSec:
        parseDurationSec(route.duration) ||
        orderedStops.reduce((sum, s) => sum + s.legDurationSec, 0),
      source: 'google_routes',
    };

    routeCache.set(cacheKey, { at: Date.now(), value: result });
    return result;
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Error consultando Google Routes API';
    return buildHaversineFallback(origin, stops, optimizeOrder, message);
  }
}

/** Construye un enlace oficial de Google Maps con todas las paradas en orden para navegación por voz. */
export function buildGoogleMapsMultiStopUrl(
  origin: [number, number] | null,
  orderedStops: Array<{ coords: [number, number] }>
): string {
  if (orderedStops.length === 0) return 'https://www.google.com/maps';
  const destination = orderedStops[orderedStops.length - 1].coords;
  const waypoints = orderedStops.slice(0, -1).map((s) => `${s.coords[0].toFixed(6)},${s.coords[1].toFixed(6)}`);
  const params = new URLSearchParams({
    api: '1',
    destination: `${destination[0].toFixed(6)},${destination[1].toFixed(6)}`,
    travelmode: 'driving',
  });
  if (origin) {
    params.set('origin', `${origin[0].toFixed(6)},${origin[1].toFixed(6)}`);
  }
  if (waypoints.length > 0) {
    params.set('waypoints', waypoints.join('|'));
  }
  return `https://www.google.com/maps/dir/?${params.toString()}`;
}
