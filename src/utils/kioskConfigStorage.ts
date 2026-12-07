import {
  DEFAULT_KIOSK_BUILDER_CONFIG,
  KioskBuilderConfig,
  KioskConfigStore,
  KioskMediaSlide,
} from '../types/kioskBuilder';

export const KIOSK_BUILDER_STORAGE_KEY = 'kh_kiosk_builder_v1';
export const KIOSK_CONFIG_UPDATED_EVENT = 'kh:kiosk-config-updated';

function sanitizeSlides(raw: unknown): KioskMediaSlide[] {
  if (!Array.isArray(raw)) return DEFAULT_KIOSK_BUILDER_CONFIG.slides;
  const cleaned: KioskMediaSlide[] = [];
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const obj = item as Partial<KioskMediaSlide>;
    const url = typeof obj.url === 'string' ? obj.url.trim() : '';
    if (!url) continue;
    cleaned.push({
      id:
        typeof obj.id === 'string' && obj.id.trim()
          ? obj.id
          : `slide-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      type: obj.type === 'video' ? 'video' : 'image',
      url,
      posterUrl: typeof obj.posterUrl === 'string' ? obj.posterUrl.trim() : undefined,
      badge: typeof obj.badge === 'string' ? obj.badge : '',
      title: typeof obj.title === 'string' ? obj.title : '',
      subtitle: typeof obj.subtitle === 'string' ? obj.subtitle : '',
      enabled: obj.enabled !== false,
    });
  }
  return cleaned;
}

export function normalizeKioskConfig(
  raw?: Partial<KioskBuilderConfig> | null
): KioskBuilderConfig {
  if (!raw || typeof raw !== 'object') {
    return {
      ...DEFAULT_KIOSK_BUILDER_CONFIG,
      slides: DEFAULT_KIOSK_BUILDER_CONFIG.slides.map((s) => ({ ...s })),
    };
  }
  return {
    ...DEFAULT_KIOSK_BUILDER_CONFIG,
    ...raw,
    slides:
      Array.isArray(raw.slides) ? sanitizeSlides(raw.slides) : DEFAULT_KIOSK_BUILDER_CONFIG.slides.map((s) => ({ ...s })),
    sliderIntervalSec: Math.min(20, Math.max(3, Number(raw.sliderIntervalSec) || DEFAULT_KIOSK_BUILDER_CONFIG.sliderIntervalSec)),
    overlayOpacity: Math.min(85, Math.max(0, Number.isFinite(Number(raw.overlayOpacity)) ? Number(raw.overlayOpacity) : DEFAULT_KIOSK_BUILDER_CONFIG.overlayOpacity)),
    inactivityLimitSec: Math.min(600, Math.max(30, Number(raw.inactivityLimitSec) || DEFAULT_KIOSK_BUILDER_CONFIG.inactivityLimitSec)),
    ticketResetSec: Math.min(90, Math.max(5, Number(raw.ticketResetSec) || DEFAULT_KIOSK_BUILDER_CONFIG.ticketResetSec)),
    totemColumns: raw.totemColumns === 1 ? 1 : 2,
  };
}

export function loadKioskConfigStore(): KioskConfigStore {
  try {
    const raw = localStorage.getItem(KIOSK_BUILDER_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<KioskConfigStore>;
      const globalCfg = normalizeKioskConfig(parsed.global);
      const byTenant: Record<string, KioskBuilderConfig> = {};
      if (parsed.byTenant && typeof parsed.byTenant === 'object') {
        for (const [tid, cfg] of Object.entries(parsed.byTenant)) {
          byTenant[tid] = normalizeKioskConfig(cfg);
        }
      }
      return {
        version: 1,
        global: globalCfg,
        byTenant,
        updatedAt: typeof parsed.updatedAt === 'string' ? parsed.updatedAt : new Date().toISOString(),
      };
    }
  } catch {
    // fallback to default
  }
  return {
    version: 1,
    global: normalizeKioskConfig(null),
    byTenant: {},
    updatedAt: new Date().toISOString(),
  };
}

export function saveKioskConfigStore(store: KioskConfigStore): void {
  const payload: KioskConfigStore = {
    version: 1,
    global: normalizeKioskConfig(store.global),
    byTenant: Object.fromEntries(
      Object.entries(store.byTenant || {}).map(([tid, cfg]) => [tid, normalizeKioskConfig(cfg)])
    ),
    updatedAt: new Date().toISOString(),
  };
  try {
    localStorage.setItem(KIOSK_BUILDER_STORAGE_KEY, JSON.stringify(payload));
    window.dispatchEvent(new CustomEvent(KIOSK_CONFIG_UPDATED_EVENT, { detail: payload }));
  } catch (err) {
    console.warn('KioskBuilder: Error saving config to localStorage:', err);
  }
}

export function resolveTenantKioskConfig(
  store: KioskConfigStore,
  tenantId: string
): { config: KioskBuilderConfig; isBranchOverride: boolean } {
  if (tenantId && store.byTenant[tenantId]) {
    return {
      config: normalizeKioskConfig(store.byTenant[tenantId]),
      isBranchOverride: true,
    };
  }
  return {
    config: normalizeKioskConfig(store.global),
    isBranchOverride: false,
  };
}
