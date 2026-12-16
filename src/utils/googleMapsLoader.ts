import { getGoogleMapsSettings, isGoogleMapsKeyValid } from './googleMapsConfig';

export interface GoogleMapsLatLng {
  lat(): number;
  lng(): number;
}

export interface GoogleMapsMap {
  getCenter(): GoogleMapsLatLng | undefined;
  setCenter(latLng: { lat: number; lng: number }): void;
  panTo(latLng: { lat: number; lng: number }): void;
  getZoom(): number | undefined;
  setZoom(zoom: number): void;
  addListener(eventName: string, handler: (e?: { latLng?: GoogleMapsLatLng }) => void): { remove(): void };
}

export interface GoogleMapsMarker {
  setPosition(latLng: { lat: number; lng: number }): void;
  getPosition(): GoogleMapsLatLng | undefined;
  setMap(map: GoogleMapsMap | null): void;
  addListener(eventName: string, handler: () => void): { remove(): void };
}

export interface GoogleMapsNamespace {
  Map: new (
    el: HTMLElement,
    opts: Record<string, unknown>
  ) => GoogleMapsMap;
  Marker: new (opts: Record<string, unknown>) => GoogleMapsMarker;
  SymbolPath?: { CIRCLE: number };
  event?: { clearInstanceListeners(instance: unknown): void };
  importLibrary?: (name: string) => Promise<{ Map?: GoogleMapsNamespace['Map'] }>;
}

declare global {
  interface Window {
    google?: {
      maps?: GoogleMapsNamespace;
    };
    gm_authFailure?: () => void;
  }
}

let loadPromise: Promise<GoogleMapsNamespace | null> | null = null;
let loadedApiKey: string | null = null;
let authFailed = false;

if (typeof window !== 'undefined') {
  window.addEventListener('gastro_google_maps_updated', () => {
    authFailed = false;
    const gm = getGoogleMapsSettings();
    if (gm.apiKey.trim() !== loadedApiKey) {
      loadPromise = null;
    }
  });
}

export function loadGoogleMapsJs(): Promise<GoogleMapsNamespace | null> {
  if (typeof window === 'undefined') return Promise.resolve(null);

  const gm = getGoogleMapsSettings();
  const apiKey = gm.apiKey.trim();
  if (!gm.enabled || !isGoogleMapsKeyValid(apiKey) || authFailed) {
    return Promise.resolve(null);
  }

  if (window.google?.maps?.Map && loadedApiKey === apiKey) {
    return Promise.resolve(window.google.maps);
  }

  if (loadPromise && loadedApiKey === apiKey) {
    return loadPromise;
  }

  loadedApiKey = apiKey;
  loadPromise = new Promise<GoogleMapsNamespace | null>(resolve => {
    const prevAuthFailure = window.gm_authFailure;
    window.gm_authFailure = () => {
      authFailed = true;
      loadPromise = null;
      if (typeof prevAuthFailure === 'function') prevAuthFailure();
      resolve(null);
    };

    const existing = document.querySelector<HTMLScriptElement>('script[data-google-maps-loader="1"]');
    const finishCheck = async () => {
      try {
        if (window.google?.maps?.importLibrary && !window.google.maps.Map) {
          await window.google.maps.importLibrary('maps');
        }
        if (window.google?.maps?.Map && !authFailed) {
          resolve(window.google.maps);
          return;
        }
      } catch {
        // fallback to Leaflet
      }
      resolve(null);
    };

    if (existing) {
      if (window.google?.maps) {
        void finishCheck();
        return;
      }
      existing.addEventListener('load', () => void finishCheck(), { once: true });
      existing.addEventListener('error', () => resolve(null), { once: true });
      return;
    }

    const script = document.createElement('script');
    script.dataset.googleMapsLoader = '1';
    script.async = true;
    script.defer = true;
    script.src = `https://maps.googleapis.com/maps/api/js?key=${encodeURIComponent(
      apiKey
    )}&language=es&v=weekly&loading=async`;

    const timeout = window.setTimeout(() => {
      if (!window.google?.maps?.Map) {
        loadPromise = null;
        resolve(null);
      }
    }, 8000);

    script.onload = () => {
      window.clearTimeout(timeout);
      void finishCheck();
    };
    script.onerror = () => {
      window.clearTimeout(timeout);
      loadPromise = null;
      resolve(null);
    };

    document.head.appendChild(script);
  });

  return loadPromise;
}
