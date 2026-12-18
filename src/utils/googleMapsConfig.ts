export interface GoogleMapsSettings {
  enabled: boolean;
  apiKey: string;
  countryCode: string;
  biasRadiusMeters: number;
}

export const GOOGLE_MAPS_STORAGE_KEY = 'gastro_google_maps_settings_v1';

export function isGoogleMapsKeyValid(apiKey?: string | null): boolean {
  if (!apiKey) return false;
  const k = apiKey.trim();
  return (
    k.length >= 25 &&
    !k.includes(' ') &&
    !k.includes('CAMBIAR') &&
    !k.includes('EXAMPLE') &&
    !k.includes('YOUR_API_KEY')
  );
}

export const DEFAULT_GOOGLE_MAPS_SETTINGS: GoogleMapsSettings = {
  enabled: false,
  apiKey: '',
  countryCode: 'pe',
  biasRadiusMeters: 25000,
};

let remoteGoogleMapsSettings: GoogleMapsSettings | null = null;
let remoteFetchPromise: Promise<GoogleMapsSettings | null> | null = null;

function normalizeGoogleMapsSettings(parsed: Partial<GoogleMapsSettings> | null | undefined): GoogleMapsSettings {
  return {
    ...DEFAULT_GOOGLE_MAPS_SETTINGS,
    ...(parsed || {}),
    countryCode:
      typeof parsed?.countryCode === 'string' && parsed.countryCode.trim()
        ? parsed.countryCode.trim().toLowerCase()
        : DEFAULT_GOOGLE_MAPS_SETTINGS.countryCode,
    biasRadiusMeters:
      typeof parsed?.biasRadiusMeters === 'number' && parsed.biasRadiusMeters >= 1000
        ? Math.min(50000, parsed.biasRadiusMeters)
        : DEFAULT_GOOGLE_MAPS_SETTINGS.biasRadiusMeters,
  } as GoogleMapsSettings;
}

export function getGoogleMapsSettings(): GoogleMapsSettings {
  let local: GoogleMapsSettings = DEFAULT_GOOGLE_MAPS_SETTINGS;
  try {
    const raw = localStorage.getItem(GOOGLE_MAPS_STORAGE_KEY);
    if (raw) local = normalizeGoogleMapsSettings(JSON.parse(raw));
  } catch {
    local = DEFAULT_GOOGLE_MAPS_SETTINGS;
  }
  if (local.enabled && isGoogleMapsKeyValid(local.apiKey)) return local;
  // Visitantes públicos (Carta/Tienda): usar la configuración leída del servidor si el navegador no la tiene
  if (remoteGoogleMapsSettings && remoteGoogleMapsSettings.enabled && isGoogleMapsKeyValid(remoteGoogleMapsSettings.apiKey)) {
    return remoteGoogleMapsSettings;
  }
  return local;
}

/**
 * Garantiza que la clave de Google Maps esté disponible en navegadores públicos.
 * Si no está en localStorage, la consulta una sola vez a /api/storage (lectura pública) y la guarda en memoria.
 */
export async function ensureGoogleMapsSettings(): Promise<GoogleMapsSettings> {
  const current = getGoogleMapsSettings();
  if (current.enabled && isGoogleMapsKeyValid(current.apiKey)) return current;
  if (typeof window === 'undefined' || typeof fetch === 'undefined') return current;

  if (!remoteFetchPromise) {
    remoteFetchPromise = (async () => {
      try {
        const ctrl = new AbortController();
        const timer = window.setTimeout(() => ctrl.abort(), 5000);
        const res = await fetch(`/api/storage?key=${encodeURIComponent(GOOGLE_MAPS_STORAGE_KEY)}`, {
          signal: ctrl.signal,
          credentials: 'same-origin',
        });
        window.clearTimeout(timer);
        if (!res.ok) return null;
        const body = await res.json();
        const rawData = typeof body?.data === 'string' ? body.data : null;
        if (!rawData) return null;
        const parsed = normalizeGoogleMapsSettings(JSON.parse(rawData));
        if (parsed.enabled && isGoogleMapsKeyValid(parsed.apiKey)) {
          remoteGoogleMapsSettings = parsed;
          window.dispatchEvent(new CustomEvent('gastro_google_maps_updated', { detail: parsed }));
          return parsed;
        }
        return null;
      } catch {
        return null;
      }
    })();
  }

  const fetched = await remoteFetchPromise;
  if (!fetched) {
    // Permitir reintentar en la siguiente interacción si falló la red
    remoteFetchPromise = null;
  }
  return getGoogleMapsSettings();
}

export function saveGoogleMapsSettings(
  settings: Partial<GoogleMapsSettings>
): GoogleMapsSettings {
  const current = getGoogleMapsSettings();
  const updated: GoogleMapsSettings = {
    ...current,
    ...settings,
    apiKey: (settings.apiKey ?? current.apiKey).trim(),
    countryCode: ((settings.countryCode ?? current.countryCode) || 'pe').trim().toLowerCase(),
    biasRadiusMeters: Math.max(
      1000,
      Math.min(50000, Number(settings.biasRadiusMeters ?? current.biasRadiusMeters) || 25000)
    ),
  };
  try {
    localStorage.setItem(GOOGLE_MAPS_STORAGE_KEY, JSON.stringify(updated));
    window.dispatchEvent(new CustomEvent('gastro_google_maps_updated', { detail: updated }));
  } catch (err) {
    console.error('Failed to save Google Maps settings:', err);
  }
  return updated;
}
