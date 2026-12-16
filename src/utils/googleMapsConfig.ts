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

export function getGoogleMapsSettings(): GoogleMapsSettings {
  try {
    const raw = localStorage.getItem(GOOGLE_MAPS_STORAGE_KEY);
    if (!raw) return DEFAULT_GOOGLE_MAPS_SETTINGS;
    const parsed = JSON.parse(raw);
    return {
      ...DEFAULT_GOOGLE_MAPS_SETTINGS,
      ...parsed,
      countryCode:
        typeof parsed?.countryCode === 'string' && parsed.countryCode.trim()
          ? parsed.countryCode.trim().toLowerCase()
          : DEFAULT_GOOGLE_MAPS_SETTINGS.countryCode,
      biasRadiusMeters:
        typeof parsed?.biasRadiusMeters === 'number' && parsed.biasRadiusMeters >= 1000
          ? Math.min(50000, parsed.biasRadiusMeters)
          : DEFAULT_GOOGLE_MAPS_SETTINGS.biasRadiusMeters,
    };
  } catch {
    return DEFAULT_GOOGLE_MAPS_SETTINGS;
  }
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
