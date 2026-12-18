import { ensureGoogleMapsSettings, getGoogleMapsSettings, isGoogleMapsKeyValid } from './googleMapsConfig';
import { getMapboxSettings, isMapboxTokenValid } from './mapboxConfig';

export type AddressProvider = 'google' | 'mapbox' | 'photon' | 'nominatim';

export interface AddressSuggestion {
  id: string;
  placeId?: string;
  title: string;
  subtitle: string;
  fullAddress: string;
  lat?: number;
  lng?: number;
  distanceKm?: number;
  provider: AddressProvider;
  isPoi?: boolean;
  sessionToken?: string;
}

export interface ResolvedAddress {
  lat: number;
  lng: number;
  fullAddress: string;
  title: string;
  district?: string;
  referenceHint?: string;
  provider: AddressProvider;
}

export interface ReverseGeocodeResult {
  address: string;
  district?: string;
  referenceHint?: string;
  provider: AddressProvider;
}

export interface SearchAddressOptions {
  nearLat?: number;
  nearLng?: number;
  countryCode?: string;
  limit?: number;
  signal?: AbortSignal;
  sessionToken?: string;
}

export interface GoogleMapsTestResult {
  ok: boolean;
  placesOk: boolean;
  geocodingOk: boolean;
  message: string;
}

const DEFAULT_LAT = -11.93605;
const DEFAULT_LNG = -77.05432;
const CACHE_TTL_MS = 5 * 60 * 1000;
const MAX_CACHE_ENTRIES = 80;

interface CacheEntry<T> {
  value: T;
  expiresAt: number;
}

const searchCache = new Map<string, CacheEntry<AddressSuggestion[]>>();
const reverseCache = new Map<string, CacheEntry<ReverseGeocodeResult>>();
const detailsCache = new Map<string, CacheEntry<ResolvedAddress>>();

let googleBlockedUntil = 0;

if (typeof window !== 'undefined') {
  window.addEventListener('gastro_google_maps_updated', () => {
    googleBlockedUntil = 0;
    searchCache.clear();
    reverseCache.clear();
    detailsCache.clear();
  });
}

function getCached<T>(map: Map<string, CacheEntry<T>>, key: string): T | null {
  const hit = map.get(key);
  if (!hit) return null;
  if (Date.now() > hit.expiresAt) {
    map.delete(key);
    return null;
  }
  return hit.value;
}

function setCached<T>(map: Map<string, CacheEntry<T>>, key: string, value: T): void {
  if (map.size >= MAX_CACHE_ENTRIES) {
    const firstKey = map.keys().next().value;
    if (firstKey !== undefined) map.delete(firstKey);
  }
  map.set(key, { value, expiresAt: Date.now() + CACHE_TTL_MS });
}

export function createSearchSessionToken(): string {
  try {
    if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
      return crypto.randomUUID();
    }
  } catch {
    // fallback below
  }
  return `sess_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
}

export function getActiveAddressProviderLabel(): string {
  const gm = getGoogleMapsSettings();
  if (gm.enabled && isGoogleMapsKeyValid(gm.apiKey) && Date.now() >= googleBlockedUntil) {
    return 'Google Maps';
  }
  const mb = getMapboxSettings();
  if (mb.enabled && isMapboxTokenValid(mb.accessToken)) {
    return 'Mapbox';
  }
  return 'OpenStreetMap';
}

function isAbortError(err: unknown): boolean {
  return (
    (err instanceof DOMException && err.name === 'AbortError') ||
    (typeof err === 'object' && err !== null && (err as { name?: string }).name === 'AbortError')
  );
}

const POI_TYPES = new Set([
  'point_of_interest',
  'establishment',
  'store',
  'restaurant',
  'cafe',
  'supermarket',
  'shopping_mall',
  'park',
  'hospital',
  'school',
  'university',
  'bank',
  'pharmacy',
  'gas_station',
  'transit_station',
  'church',
]);

function isGooglePoiTypes(types?: string[]): boolean {
  if (!Array.isArray(types)) return false;
  return types.some(t => POI_TYPES.has(t));
}

async function searchWithGoogleJsPlaces(
  query: string,
  lat: number,
  lng: number,
  countryCode: string,
  radiusMeters: number
): Promise<AddressSuggestion[] | null> {
  try {
    const gmapsModule = await import('./googleMapsLoader');
    const gmaps = await gmapsModule.loadGoogleMapsJs();
    const placesNs = (gmaps as unknown as {
      places?: {
        AutocompleteService?: new () => {
          getPlacePredictions: (
            req: Record<string, unknown>,
            cb: (preds: Array<Record<string, unknown>> | null, status: string) => void
          ) => void;
        };
      };
    })?.places;
    if (!placesNs?.AutocompleteService) return null;

    const svc = new placesNs.AutocompleteService();
    return await new Promise<AddressSuggestion[] | null>(resolve => {
      svc.getPlacePredictions(
        {
          input: query,
          componentRestrictions: { country: countryCode.toLowerCase() },
          locationBias: {
            south: lat - 0.3,
            west: lng - 0.3,
            north: lat + 0.3,
            east: lng + 0.3,
          },
        },
        (preds, status) => {
          if (status !== 'OK' || !Array.isArray(preds)) {
            resolve(status === 'ZERO_RESULTS' ? [] : null);
            return;
          }
          const out: AddressSuggestion[] = [];
          for (const p of preds) {
            const placeId = String(p.place_id || '').trim();
            if (!placeId) continue;
            const sf = (p.structured_formatting || {}) as Record<string, unknown>;
            const mainText = String(sf.main_text || p.description || '').trim();
            const secondaryText = String(sf.secondary_text || '').trim();
            const fullText = String(p.description || [mainText, secondaryText].filter(Boolean).join(', ')).trim();
            out.push({
              id: `google_${placeId}`,
              placeId,
              title: mainText || fullText,
              subtitle: secondaryText,
              fullAddress: fullText || mainText,
              provider: 'google',
              isPoi: isGooglePoiTypes(Array.isArray(p.types) ? (p.types as string[]) : undefined),
            });
          }
          resolve(out);
        }
      );
    });
  } catch {
    return null;
  }
}

async function searchWithGooglePlaces(
  query: string,
  lat: number,
  lng: number,
  countryCode: string,
  radiusMeters: number,
  apiKey: string,
  sessionToken?: string,
  signal?: AbortSignal
): Promise<AddressSuggestion[] | null> {
  const body: Record<string, unknown> = {
    input: query,
    languageCode: 'es',
    includedRegionCodes: [countryCode.toLowerCase()],
    origin: { latitude: lat, longitude: lng },
    locationBias: {
      circle: {
        center: { latitude: lat, longitude: lng },
        radius: Math.max(1000, Math.min(50000, radiusMeters)),
      },
    },
  };
  if (sessionToken) {
    body.sessionToken = sessionToken;
  }

  const res = await fetch('https://places.googleapis.com/v1/places:autocomplete', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'X-Goog-Api-Key': apiKey,
      'X-Goog-FieldMask':
        'suggestions.placePrediction.placeId,suggestions.placePrediction.text,suggestions.placePrediction.structuredFormat,suggestions.placePrediction.types,suggestions.placePrediction.distanceMeters',
    },
    body: JSON.stringify(body),
    signal,
  });

  if (res.status === 401 || res.status === 403 || res.status === 429) {
    const jsFallback = await searchWithGoogleJsPlaces(query, lat, lng, countryCode, radiusMeters);
    if (jsFallback) return jsFallback;
    googleBlockedUntil = Date.now() + 10 * 60 * 1000;
    return null;
  }
  if (!res.ok) {
    return await searchWithGoogleJsPlaces(query, lat, lng, countryCode, radiusMeters);
  }

  const data = await res.json();
  const suggestions = Array.isArray(data?.suggestions) ? data.suggestions : [];
  const parsed: AddressSuggestion[] = [];

  for (const item of suggestions) {
    const pred = item?.placePrediction;
    if (!pred?.placeId) continue;
    const mainText = String(
      pred.structuredFormat?.mainText?.text || pred.text?.text || ''
    ).trim();
    const secondaryText = String(
      pred.structuredFormat?.secondaryText?.text || ''
    ).trim();
    const fullText = String(pred.text?.text || [mainText, secondaryText].filter(Boolean).join(', ')).trim();
    if (!mainText && !fullText) continue;

    const distMeters = typeof pred.distanceMeters === 'number' && Number.isFinite(pred.distanceMeters)
      ? pred.distanceMeters
      : undefined;

    parsed.push({
      id: `google_${pred.placeId}`,
      placeId: String(pred.placeId),
      title: mainText || fullText,
      subtitle: secondaryText,
      fullAddress: fullText || mainText,
      distanceKm: distMeters !== undefined ? Number((distMeters / 1000).toFixed(2)) : undefined,
      provider: 'google',
      isPoi: isGooglePoiTypes(pred.types),
      sessionToken,
    });
  }

  return parsed;
}

async function searchWithMapbox(
  query: string,
  lat: number,
  lng: number,
  countryCode: string,
  limit: number,
  token: string,
  signal?: AbortSignal
): Promise<AddressSuggestion[]> {
  const url = `https://api.mapbox.com/geocoding/v5/mapbox.places/${encodeURIComponent(
    query
  )}.json?access_token=${encodeURIComponent(
    token
  )}&country=${encodeURIComponent(
    countryCode.toLowerCase()
  )}&language=es&proximity=${lng},${lat}&autocomplete=true&limit=${limit}&types=address,poi,neighborhood,locality,place`;

  const res = await fetch(url, { signal });
  if (!res.ok) return [];
  const data = await res.json();
  const features = Array.isArray(data?.features) ? data.features : [];
  const parsed: AddressSuggestion[] = [];

  for (const f of features) {
    const center = Array.isArray(f?.center) ? f.center : null;
    if (!center || center.length < 2) continue;
    const fLng = Number(center[0]);
    const fLat = Number(center[1]);
    if (!Number.isFinite(fLat) || !Number.isFinite(fLng)) continue;

    const placeName = String(f.place_name || '').trim();
    const text = String(f.text || '').trim();
    const addressNum = String(f.address || '').trim();
    const title = [text, addressNum].filter(Boolean).join(' ').trim() || placeName;
    const subtitle = placeName
      .replace(new RegExp(`^${title.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')},?\\s*`, 'i'), '')
      .replace(/,\s*Per[uú]$/i, '')
      .trim();
    const placeTypes: string[] = Array.isArray(f.place_type) ? f.place_type : [];

    parsed.push({
      id: `mb_${f.id || `${fLat}_${fLng}`}`,
      title,
      subtitle,
      fullAddress: placeName.replace(/,\s*Per[uú]$/i, '').trim() || title,
      lat: fLat,
      lng: fLng,
      provider: 'mapbox',
      isPoi: placeTypes.includes('poi'),
    });
  }

  return parsed;
}

async function searchWithPhoton(
  query: string,
  lat: number,
  lng: number,
  limit: number,
  signal?: AbortSignal
): Promise<AddressSuggestion[]> {
  const url = `https://photon.komoot.io/api/?q=${encodeURIComponent(
    query
  )}&lat=${lat}&lon=${lng}&limit=${limit}&lang=es`;
  const res = await fetch(url, { signal });
  if (!res.ok) return [];
  const data = await res.json();
  const features = Array.isArray(data?.features) ? data.features : [];
  const parsed: AddressSuggestion[] = [];

  for (const f of features) {
    const coords = f?.geometry?.coordinates;
    const props = f?.properties || {};
    if (!Array.isArray(coords) || coords.length < 2) continue;
    const fLng = Number(coords[0]);
    const fLat = Number(coords[1]);
    if (!Number.isFinite(fLat) || !Number.isFinite(fLng)) continue;

    const primary = String(props.name || props.street || '').trim();
    const num = props.housenumber ? ` ${props.housenumber}` : '';
    const streetLine = props.street
      ? `${props.street}${num}`
      : `${primary}${num}`;
    const title = (primary && props.street && primary !== props.street
      ? `${primary} (${streetLine})`
      : streetLine || primary
    ).trim();
    if (!title) continue;

    const subtitle = [props.district || props.suburb, props.city || props.county, props.state]
      .filter((v, idx, arr) => Boolean(v) && arr.indexOf(v) === idx)
      .join(', ');

    const isPoi = Boolean(
      props.osm_key &&
        ['amenity', 'shop', 'leisure', 'tourism', 'healthcare', 'office'].includes(
          String(props.osm_key)
        )
    );

    parsed.push({
      id: `ph_${props.osm_id || `${fLat}_${fLng}`}_${parsed.length}`,
      title,
      subtitle,
      fullAddress: subtitle ? `${title}, ${subtitle}` : title,
      lat: fLat,
      lng: fLng,
      provider: 'photon',
      isPoi,
    });
  }

  return parsed;
}

async function searchWithNominatim(
  query: string,
  lat: number,
  lng: number,
  countryCode: string,
  limit: number,
  signal?: AbortSignal
): Promise<AddressSuggestion[]> {
  const viewbox = `${(lng - 0.18).toFixed(4)},${(lat + 0.18).toFixed(4)},${(
    lng + 0.18
  ).toFixed(4)},${(lat - 0.18).toFixed(4)}`;
  const url = `https://nominatim.openstreetmap.org/search?format=jsonv2&q=${encodeURIComponent(
    query
  )}&countrycodes=${encodeURIComponent(
    countryCode.toLowerCase()
  )}&limit=${limit}&viewbox=${viewbox}&addressdetails=1&accept-language=es`;

  const res = await fetch(url, { signal });
  if (!res.ok) return [];
  const data = await res.json();
  if (!Array.isArray(data)) return [];

  const parsed: AddressSuggestion[] = [];
  for (const item of data) {
    const fLat = parseFloat(item.lat);
    const fLng = parseFloat(item.lon);
    if (!Number.isFinite(fLat) || !Number.isFinite(fLng)) continue;

    const parts = String(item.display_name || '')
      .split(',')
      .map(s => s.trim())
      .filter(Boolean);
    const title = parts.slice(0, 2).join(', ') || String(item.display_name || '');
    const subtitle = parts.slice(2, 4).join(', ');
    const isPoi = Boolean(
      item.category &&
        ['amenity', 'shop', 'leisure', 'tourism', 'office'].includes(String(item.category))
    );

    parsed.push({
      id: `nom_${item.place_id || `${fLat}_${fLng}`}`,
      title,
      subtitle,
      fullAddress: parts.slice(0, 4).join(', ') || title,
      lat: fLat,
      lng: fLng,
      provider: 'nominatim',
      isPoi,
    });
  }

  return parsed;
}

/**
 * Busca direcciones y referencias con cascada automática:
 * Google Places API (New) -> Mapbox Geocoding v5 -> Photon -> Nominatim.
 */
export async function searchAddressSuggestions(
  rawQuery: string,
  options: SearchAddressOptions = {}
): Promise<AddressSuggestion[]> {
  const query = rawQuery.trim();
  if (query.length < 2) return [];

  const gm = await ensureGoogleMapsSettings();
  const mb = getMapboxSettings();
  const lat = Number.isFinite(options.nearLat) ? (options.nearLat as number) : mb.defaultLat || DEFAULT_LAT;
  const lng = Number.isFinite(options.nearLng) ? (options.nearLng as number) : mb.defaultLng || DEFAULT_LNG;
  const countryCode = (options.countryCode || gm.countryCode || 'pe').toLowerCase();
  const limit = options.limit ?? 6;

  const cacheKey = `${query.toLowerCase()}|${lat.toFixed(2)}|${lng.toFixed(2)}|${countryCode}|${gm.enabled && isGoogleMapsKeyValid(gm.apiKey) ? 'g' : 'f'}`;
  const cached = getCached(searchCache, cacheKey);
  if (cached) return cached;

  let results: AddressSuggestion[] = [];

  // 1. Google Maps Places API (New)
  if (gm.enabled && isGoogleMapsKeyValid(gm.apiKey) && Date.now() >= googleBlockedUntil) {
    try {
      const gRes = await searchWithGooglePlaces(
        query,
        lat,
        lng,
        countryCode,
        gm.biasRadiusMeters,
        gm.apiKey.trim(),
        options.sessionToken,
        options.signal
      );
      if (gRes && gRes.length > 0) {
        results = gRes.slice(0, limit);
      }
    } catch (err) {
      if (isAbortError(err)) return [];
    }
  }

  // 2. Mapbox Geocoding v5
  if (results.length === 0 && mb.enabled && isMapboxTokenValid(mb.accessToken)) {
    try {
      results = await searchWithMapbox(
        query,
        lat,
        lng,
        countryCode,
        limit,
        mb.accessToken.trim(),
        options.signal
      );
    } catch (err) {
      if (isAbortError(err)) return [];
    }
  }

  // 3. Photon (Komoot OSM)
  if (results.length === 0) {
    try {
      results = await searchWithPhoton(query, lat, lng, limit, options.signal);
    } catch (err) {
      if (isAbortError(err)) return [];
    }
  }

  // 4. Nominatim (OSM)
  if (results.length === 0) {
    try {
      results = await searchWithNominatim(
        query,
        lat,
        lng,
        countryCode,
        limit,
        options.signal
      );
    } catch (err) {
      if (isAbortError(err)) return [];
    }
  }

  if (results.length > 0) {
    setCached(searchCache, cacheKey, results);
  }
  return results;
}

/**
 * Resuelve coordenadas exactas y dirección completa de una sugerencia seleccionada.
 * Para Google Places llama a Place Details (New) cerrando la sesión de facturación.
 */
export async function resolveAddressSuggestion(
  suggestion: AddressSuggestion,
  options: { signal?: AbortSignal } = {}
): Promise<ResolvedAddress | null> {
  if (
    typeof suggestion.lat === 'number' &&
    typeof suggestion.lng === 'number' &&
    Number.isFinite(suggestion.lat) &&
    Number.isFinite(suggestion.lng)
  ) {
    return {
      lat: suggestion.lat,
      lng: suggestion.lng,
      fullAddress: suggestion.fullAddress || suggestion.title,
      title: suggestion.title,
      district: suggestion.subtitle || undefined,
      referenceHint: suggestion.isPoi ? `Ref: ${suggestion.title}` : undefined,
      provider: suggestion.provider,
    };
  }

  if (suggestion.provider === 'google' && suggestion.placeId) {
    const cached = getCached(detailsCache, suggestion.placeId);
    if (cached) return cached;

    const gm = await ensureGoogleMapsSettings();
    if (!gm.enabled || !isGoogleMapsKeyValid(gm.apiKey)) return null;

    try {
      const qs = new URLSearchParams({ languageCode: 'es' });
      if (suggestion.sessionToken) {
        qs.set('sessionToken', suggestion.sessionToken);
      }
      const res = await fetch(
        `https://places.googleapis.com/v1/places/${encodeURIComponent(
          suggestion.placeId
        )}?${qs.toString()}`,
        {
          method: 'GET',
          headers: {
            'X-Goog-Api-Key': gm.apiKey.trim(),
            'X-Goog-FieldMask':
              'id,displayName,formattedAddress,location,addressComponents,primaryType',
          },
          signal: options.signal,
        }
      );

      if (res.status === 401 || res.status === 403 || res.status === 429 || !res.ok) {
        // Fallback: intentar resolver placeId con Google Maps JS Geocoder si está cargado
        try {
          const gmapsModule = await import('./googleMapsLoader');
          const gmaps = await gmapsModule.loadGoogleMapsJs();
          const GeocoderCtor = (gmaps as unknown as {
            Geocoder?: new () => {
              geocode: (
                req: Record<string, unknown>,
                cb: (results: Array<Record<string, unknown>> | null, status: string) => void
              ) => void;
            };
          })?.Geocoder;
          if (GeocoderCtor) {
            const geocoder = new GeocoderCtor();
            const geoResolved = await new Promise<ResolvedAddress | null>(resolve => {
              geocoder.geocode({ placeId: suggestion.placeId }, (results, status) => {
                if (status !== 'OK' || !Array.isArray(results) || results.length === 0) {
                  resolve(null);
                  return;
                }
                const first = results[0];
                const geom = first.geometry as { location?: { lat(): number; lng(): number } } | undefined;
                const gLat = geom?.location?.lat();
                const gLng = geom?.location?.lng();
                if (typeof gLat !== 'number' || typeof gLng !== 'number') {
                  resolve(null);
                  return;
                }
                const addr = String(first.formatted_address || suggestion.fullAddress || suggestion.title)
                  .replace(/,\s*Per[uú]$/i, '')
                  .trim();
                resolve({
                  lat: gLat,
                  lng: gLng,
                  fullAddress: addr || suggestion.title,
                  title: suggestion.title || addr,
                  district: suggestion.subtitle || undefined,
                  referenceHint: suggestion.isPoi && suggestion.title ? `Cerca de ${suggestion.title}` : undefined,
                  provider: 'google',
                });
              });
            });
            if (geoResolved) {
              setCached(detailsCache, suggestion.placeId, geoResolved);
              return geoResolved;
            }
          }
        } catch {
          // ignore
        }
        if (res.status === 401 || res.status === 403 || res.status === 429) {
          googleBlockedUntil = Date.now() + 10 * 60 * 1000;
        }
        return null;
      }

      const data = await res.json();
      const lat = Number(data?.location?.latitude);
      const lng = Number(data?.location?.longitude);
      if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;

      const displayName = String(data?.displayName?.text || suggestion.title || '').trim();
      const formattedAddress = String(data?.formattedAddress || suggestion.fullAddress || displayName)
        .replace(/,\s*Per[uú]$/i, '')
        .trim();

      const components = Array.isArray(data?.addressComponents) ? data.addressComponents : [];
      const districtComp = components.find((c: { types?: string[] }) =>
        Array.isArray(c?.types) &&
        (c.types.includes('locality') ||
          c.types.includes('sublocality') ||
          c.types.includes('administrative_area_level_3'))
      );
      const district = districtComp?.longText ? String(districtComp.longText) : suggestion.subtitle || undefined;

      const isPoi = Boolean(
        suggestion.isPoi || (data?.primaryType && POI_TYPES.has(String(data.primaryType)))
      );

      const resolved: ResolvedAddress = {
        lat,
        lng,
        fullAddress: formattedAddress || displayName,
        title: displayName || formattedAddress,
        district,
        referenceHint: isPoi && displayName ? `Cerca de ${displayName}` : undefined,
        provider: 'google',
      };
      setCached(detailsCache, suggestion.placeId, resolved);
      return resolved;
    } catch (err) {
      if (isAbortError(err)) return null;
      return null;
    }
  }

  return null;
}

/**
 * Geocodificación inversa (lat, lng -> dirección legible) con cascada:
 * Google Geocoding API -> Mapbox Reverse -> Nominatim Reverse.
 */
export async function reverseGeocodeCoords(
  lat: number,
  lng: number,
  options: { signal?: AbortSignal } = {}
): Promise<ReverseGeocodeResult | null> {
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;

  const cacheKey = `${lat.toFixed(5)},${lng.toFixed(5)}`;
  const cached = getCached(reverseCache, cacheKey);
  if (cached) return cached;

  const gm = await ensureGoogleMapsSettings();
  const mb = getMapboxSettings();

  // 1. Google Geocoding API
  if (gm.enabled && isGoogleMapsKeyValid(gm.apiKey) && Date.now() >= googleBlockedUntil) {
    try {
      const res = await fetch(
        `https://maps.googleapis.com/maps/api/geocode/json?latlng=${lat},${lng}&language=es&key=${encodeURIComponent(
          gm.apiKey.trim()
        )}`,
        { signal: options.signal }
      );
      if (res.ok) {
        const data = await res.json();
        if (data?.status === 'REQUEST_DENIED' || data?.status === 'OVER_DAILY_LIMIT') {
          googleBlockedUntil = Date.now() + 10 * 60 * 1000;
        } else if (Array.isArray(data?.results) && data.results.length > 0) {
          const best = data.results[0];
          const formatted = String(best.formatted_address || '')
            .replace(/,\s*Per[uú]$/i, '')
            .trim();
          const comps = Array.isArray(best.address_components) ? best.address_components : [];
          const districtComp = comps.find((c: { types?: string[] }) =>
            Array.isArray(c?.types) &&
            (c.types.includes('locality') ||
              c.types.includes('sublocality') ||
              c.types.includes('administrative_area_level_3'))
          );
          if (formatted) {
            const result: ReverseGeocodeResult = {
              address: formatted,
              district: districtComp?.long_name ? String(districtComp.long_name) : undefined,
              provider: 'google',
            };
            setCached(reverseCache, cacheKey, result);
            return result;
          }
        }
      }
    } catch (err) {
      if (isAbortError(err)) return null;
    }
  }

  // 2. Mapbox Reverse Geocoding
  if (mb.enabled && isMapboxTokenValid(mb.accessToken)) {
    try {
      const res = await fetch(
        `https://api.mapbox.com/geocoding/v5/mapbox.places/${lng},${lat}.json?access_token=${encodeURIComponent(
          mb.accessToken.trim()
        )}&language=es&limit=1&types=address,poi,neighborhood,locality`,
        { signal: options.signal }
      );
      if (res.ok) {
        const data = await res.json();
        const feat = data?.features?.[0];
        if (feat?.place_name) {
          const clean = String(feat.place_name)
            .replace(/,\s*Per[uú]$/i, '')
            .trim();
          const result: ReverseGeocodeResult = {
            address: clean,
            provider: 'mapbox',
          };
          setCached(reverseCache, cacheKey, result);
          return result;
        }
      }
    } catch (err) {
      if (isAbortError(err)) return null;
    }
  }

  // 3. Nominatim Reverse Geocoding (siempre gratis)
  try {
    const res = await fetch(
      `https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${lat}&lon=${lng}&zoom=18&addressdetails=1&accept-language=es`,
      { signal: options.signal }
    );
    if (res.ok) {
      const data = await res.json();
      const addr = data?.address || {};
      const road = [
        addr.road || addr.pedestrian || addr.footway || addr.neighbourhood || addr.suburb,
        addr.house_number,
      ]
        .filter(Boolean)
        .join(' ');
      const district = addr.city_district || addr.suburb || addr.town || addr.city || '';
      const formatted = [road, district].filter(Boolean).join(', ');
      const fallback = String(data?.display_name || '')
        .split(',')
        .slice(0, 3)
        .map(s => s.trim())
        .filter(Boolean)
        .join(', ');

      const finalAddr = formatted || fallback;
      if (finalAddr) {
        const result: ReverseGeocodeResult = {
          address: finalAddr,
          district: district || undefined,
          provider: 'nominatim',
        };
        setCached(reverseCache, cacheKey, result);
        return result;
      }
    }
  } catch (err) {
    if (isAbortError(err)) return null;
  }

  return null;
}

/**
 * Prueba real de conectividad para el botón "Probar Conexión" en Conexiones.
 * Verifica tanto Places API (New) como Geocoding API.
 */
export async function testGoogleMapsConnection(
  apiKey: string,
  countryCode = 'pe'
): Promise<GoogleMapsTestResult> {
  const cleanKey = apiKey.trim();
  if (!cleanKey) {
    return {
      ok: false,
      placesOk: false,
      geocodingOk: false,
      message: 'Ingresa tu API Key de Google Maps antes de probar la conexión.',
    };
  }

  let placesOk = false;
  let placesErr = '';
  let geocodingOk = false;
  let geocodingErr = '';

  try {
    const pRes = await fetch('https://places.googleapis.com/v1/places:autocomplete', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Goog-Api-Key': cleanKey,
        'X-Goog-FieldMask': 'suggestions.placePrediction.placeId',
      },
      body: JSON.stringify({
        input: 'Lima',
        languageCode: 'es',
        includedRegionCodes: [countryCode.toLowerCase()],
      }),
    });
    if (pRes.ok) {
      placesOk = true;
    } else {
      const errBody = await pRes.json().catch(() => ({}));
      placesErr = errBody?.error?.message || `HTTP ${pRes.status}`;
    }
  } catch {
    placesErr = 'Error de red al contactar Places API';
  }

  try {
    const gRes = await fetch(
      `https://maps.googleapis.com/maps/api/geocode/json?latlng=${DEFAULT_LAT},${DEFAULT_LNG}&language=es&key=${encodeURIComponent(
        cleanKey
      )}`
    );
    if (gRes.ok) {
      const gData = await gRes.json();
      if (gData?.status === 'OK' || gData?.status === 'ZERO_RESULTS') {
        geocodingOk = true;
      } else {
        geocodingErr = gData?.error_message || gData?.status || 'Error en Geocoding API';
      }
    } else {
      geocodingErr = `HTTP ${gRes.status}`;
    }
  } catch {
    geocodingErr = 'Error de red al contactar Geocoding API';
  }

  if (placesOk && geocodingOk) {
    googleBlockedUntil = 0;
    return {
      ok: true,
      placesOk: true,
      geocodingOk: true,
      message: 'Places API (New) y Geocoding API verificadas correctamente.',
    };
  }

  if (placesOk && !geocodingOk) {
    return {
      ok: true,
      placesOk: true,
      geocodingOk: false,
      message: `Places API (New) funciona, pero Geocoding API falló (${geocodingErr}). Al mover el pin se usará el respaldo gratuito.`,
    };
  }

  if (!placesOk && geocodingOk) {
    return {
      ok: false,
      placesOk: false,
      geocodingOk: true,
      message: `Geocoding API funciona, pero falta habilitar Places API (New) (${placesErr}).`,
    };
  }

  return {
    ok: false,
    placesOk: false,
    geocodingOk: false,
    message: `No se pudo validar la clave. Places: ${placesErr || 'error'}. Geocoding: ${geocodingErr || 'error'}.`,
  };
}
