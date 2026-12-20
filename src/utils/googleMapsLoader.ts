import { ensureGoogleMapsSettings, getGoogleMapsSettings, isGoogleMapsKeyValid } from './googleMapsConfig';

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
  setOptions?(opts: Record<string, unknown>): void;
  fitBounds?(bounds: GoogleMapsLatLngBounds, padding?: number | Record<string, number>): void;
  addListener(eventName: string, handler: (e?: { latLng?: GoogleMapsLatLng }) => void): { remove(): void };
}

export interface GoogleMapsMarker {
  setPosition(latLng: { lat: number; lng: number }): void;
  getPosition(): GoogleMapsLatLng | undefined;
  setMap(map: GoogleMapsMap | null): void;
  setZIndex?(zIndex: number): void;
  setIcon?(icon: unknown): void;
  setLabel?(label: unknown): void;
  addListener(eventName: string, handler: () => void): { remove(): void };
}

export interface GoogleMapsMVCObject {
  setMap(map: GoogleMapsMap | null): void;
}

export interface GoogleMapsLatLngBounds {
  extend(latLng: { lat: number; lng: number }): GoogleMapsLatLngBounds;
}

export interface GoogleMapsNamespace {
  Map: new (
    el: HTMLElement,
    opts: Record<string, unknown>
  ) => GoogleMapsMap;
  Marker: new (opts: Record<string, unknown>) => GoogleMapsMarker;
  Polygon?: new (opts: Record<string, unknown>) => GoogleMapsMVCObject;
  Circle?: new (opts: Record<string, unknown>) => GoogleMapsMVCObject & {
    setRadius?(r: number): void;
    setCenter?(c: { lat: number; lng: number }): void;
  };
  Polyline?: new (opts: Record<string, unknown>) => GoogleMapsMVCObject;
  OverlayView?: new () => {
    setMap(map: GoogleMapsMap | null): void;
    getProjection(): {
      fromLatLngToDivPixel(latLng: { lat: number; lng: number }): { x: number; y: number } | null;
    } | null;
    getPanes(): {
      overlayMouseTarget?: HTMLElement;
      floatPane?: HTMLElement;
    } | null;
    onAdd?(): void;
    draw?(): void;
    onRemove?(): void;
  };
  LatLngBounds?: new () => GoogleMapsLatLngBounds;
  Size?: new (width: number, height: number) => unknown;
  Point?: new (x: number, y: number) => unknown;
  SymbolPath?: { CIRCLE: number };
  event?: {
    clearInstanceListeners(instance: unknown): void;
    trigger?(instance: unknown, eventName: string): void;
  };
  importLibrary?: (name: string) => Promise<Record<string, unknown>>;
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

export async function loadGoogleMapsJs(): Promise<GoogleMapsNamespace | null> {
  if (typeof window === 'undefined') return null;

  const gm = await ensureGoogleMapsSettings();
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
        if (window.google?.maps?.importLibrary && (!window.google.maps.Map || !window.google.maps.Marker)) {
          await Promise.all([
            window.google.maps.importLibrary('maps'),
            window.google.maps.importLibrary('marker'),
          ]);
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
    )}&libraries=places&language=es&v=weekly`;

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
