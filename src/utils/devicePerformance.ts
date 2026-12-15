/**
 * Detector unificado de hardware limitado, pantallas antiguas y preferencias de rendimiento.
 * Controla `data-perf="light|full"` y `data-density="compact|comfortable"` sobre <html>.
 */

export type PerformanceModePreference = 'auto' | 'light' | 'full';
export type DensityModePreference = 'auto' | 'compact' | 'comfortable';

export const PERF_MODE_STORAGE_KEY = 'kh_perf_mode_v1';
export const DENSITY_MODE_STORAGE_KEY = 'kh_density_mode_v1';

export interface DeviceHardwareProfile {
  deviceMemoryGb: number | null;
  cpuCores: number | null;
  saveData: boolean;
  effectiveConnection: string | null;
  prefersReducedMotion: boolean;
  isLowEndHardware: boolean;
  isCompactViewport: boolean;
  resolvedPerf: 'light' | 'full';
  resolvedDensity: 'compact' | 'comfortable';
  perfPreference: PerformanceModePreference;
  densityPreference: DensityModePreference;
}

function safeGetLocal(key: string): string | null {
  try {
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
}

function safeSetLocal(key: string, value: string): void {
  try {
    window.localStorage.setItem(key, value);
  } catch {
    // ignore
  }
}

export function getPerformancePreference(): PerformanceModePreference {
  if (typeof window === 'undefined') return 'auto';
  const raw = safeGetLocal(PERF_MODE_STORAGE_KEY);
  if (raw === 'light' || raw === 'full' || raw === 'auto') return raw;
  return 'auto';
}

export function getDensityPreference(): DensityModePreference {
  if (typeof window === 'undefined') return 'auto';
  const raw = safeGetLocal(DENSITY_MODE_STORAGE_KEY);
  if (raw === 'compact' || raw === 'comfortable' || raw === 'auto') return raw;
  return 'auto';
}

export function detectHardwareProfile(): DeviceHardwareProfile {
  const perfPreference = getPerformancePreference();
  const densityPreference = getDensityPreference();

  if (typeof window === 'undefined' || typeof navigator === 'undefined') {
    return {
      deviceMemoryGb: null,
      cpuCores: null,
      saveData: false,
      effectiveConnection: null,
      prefersReducedMotion: false,
      isLowEndHardware: false,
      isCompactViewport: false,
      resolvedPerf: perfPreference === 'light' ? 'light' : 'full',
      resolvedDensity: densityPreference === 'compact' ? 'compact' : 'comfortable',
      perfPreference,
      densityPreference,
    };
  }

  const nav = navigator as Navigator & {
    deviceMemory?: number;
    connection?: { saveData?: boolean; effectiveType?: string };
  };

  const deviceMemoryGb =
    typeof nav.deviceMemory === 'number' && Number.isFinite(nav.deviceMemory)
      ? nav.deviceMemory
      : null;
  const cpuCores =
    typeof nav.hardwareConcurrency === 'number' && Number.isFinite(nav.hardwareConcurrency)
      ? nav.hardwareConcurrency
      : null;
  const saveData = Boolean(nav.connection?.saveData);
  const effectiveConnection =
    typeof nav.connection?.effectiveType === 'string' ? nav.connection.effectiveType : null;
  const prefersReducedMotion = Boolean(
    window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches
  );

  const slowNet = Boolean(
    effectiveConnection && ['slow-2g', '2g', '3g'].includes(effectiveConnection)
  );
  const isLowEndHardware = Boolean(
    saveData ||
      slowNet ||
      prefersReducedMotion ||
      (deviceMemoryGb !== null && deviceMemoryGb <= 4) ||
      (cpuCores !== null && cpuCores <= 4)
  );

  // Monitores antiguos 4:3 (1024x768), laptops 1280x720 / 1366x768 o tablets medianas
  const isCompactViewport = window.innerWidth <= 1280 || window.innerHeight <= 760;

  const resolvedPerf: 'light' | 'full' =
    perfPreference === 'light'
      ? 'light'
      : perfPreference === 'full'
      ? 'full'
      : isLowEndHardware
      ? 'light'
      : 'full';

  const resolvedDensity: 'compact' | 'comfortable' =
    densityPreference === 'compact'
      ? 'compact'
      : densityPreference === 'comfortable'
      ? 'comfortable'
      : isCompactViewport
      ? 'compact'
      : 'comfortable';

  return {
    deviceMemoryGb,
    cpuCores,
    saveData,
    effectiveConnection,
    prefersReducedMotion,
    isLowEndHardware,
    isCompactViewport,
    resolvedPerf,
    resolvedDensity,
    perfPreference,
    densityPreference,
  };
}

export function isLightPerformanceMode(): boolean {
  if (typeof document !== 'undefined') {
    const attr = document.documentElement.dataset.perf;
    if (attr === 'light') return true;
    if (attr === 'full') return false;
  }
  return detectHardwareProfile().resolvedPerf === 'light';
}

export function applyDevicePerformanceAttributes(): DeviceHardwareProfile {
  const profile = detectHardwareProfile();
  if (typeof document !== 'undefined') {
    document.documentElement.dataset.perf = profile.resolvedPerf;
    document.documentElement.dataset.density = profile.resolvedDensity;
  }
  return profile;
}

export function setPerformancePreference(pref: PerformanceModePreference): DeviceHardwareProfile {
  safeSetLocal(PERF_MODE_STORAGE_KEY, pref);
  const profile = applyDevicePerformanceAttributes();
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('kh:device-performance-changed', { detail: profile }));
  }
  return profile;
}

export function setDensityPreference(pref: DensityModePreference): DeviceHardwareProfile {
  safeSetLocal(DENSITY_MODE_STORAGE_KEY, pref);
  const profile = applyDevicePerformanceAttributes();
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('kh:device-performance-changed', { detail: profile }));
  }
  return profile;
}

let listenersInstalled = false;

export function initDevicePerformanceMode(): DeviceHardwareProfile {
  const profile = applyDevicePerformanceAttributes();
  if (typeof window === 'undefined' || listenersInstalled) return profile;
  listenersInstalled = true;

  let resizeTimer: number | null = null;
  window.addEventListener(
    'resize',
    () => {
      if (resizeTimer !== null) window.clearTimeout(resizeTimer);
      resizeTimer = window.setTimeout(() => {
        applyDevicePerformanceAttributes();
      }, 200);
    },
    { passive: true }
  );

  try {
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    if (typeof mq.addEventListener === 'function') {
      mq.addEventListener('change', () => applyDevicePerformanceAttributes());
    }
  } catch {
    // ignore
  }

  return profile;
}
