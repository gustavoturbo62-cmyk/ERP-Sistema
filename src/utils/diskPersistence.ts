import {
  deleteOfflineSnapshot,
  enqueueOfflineOperation,
  flushOfflineQueue,
  getAllOfflineSnapshots,
  initOfflineQueueListeners,
  saveOfflineSnapshot,
} from './offlineQueue';
import { isInboxAppMode, isNativeCapacitor } from './serverUrl';
import { matchesConfiguredAdminLocation } from './adminRoute';

export type RealtimeConnectionMode = 'sse' | 'polling' | 'connecting' | 'offline';
export interface RealtimeStatusSnapshot {
  mode: RealtimeConnectionMode;
  lastSyncAt: number;
  lastOk: boolean;
}

const realtimeStatus: RealtimeStatusSnapshot = {
  mode: 'connecting',
  lastSyncAt: 0,
  lastOk: false,
};

function publishRealtimeStatus(patch: Partial<RealtimeStatusSnapshot>): void {
  let changed = false;
  if (patch.mode !== undefined && patch.mode !== realtimeStatus.mode) {
    realtimeStatus.mode = patch.mode;
    changed = true;
  }
  if (patch.lastSyncAt !== undefined && patch.lastSyncAt !== realtimeStatus.lastSyncAt) {
    realtimeStatus.lastSyncAt = patch.lastSyncAt;
    changed = true;
  }
  if (patch.lastOk !== undefined && patch.lastOk !== realtimeStatus.lastOk) {
    realtimeStatus.lastOk = patch.lastOk;
    changed = true;
  }
  if (changed && typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('kh:realtime-status', { detail: { ...realtimeStatus } }));
  }
}

export function getRealtimeStatusSnapshot(): RealtimeStatusSnapshot {
  return { ...realtimeStatus };
}

let reconcileNowHandler: ((forceFull?: boolean) => Promise<boolean>) | null = null;
let reconnectStreamHandler: (() => void) | null = null;

const CLIENT_ID = `cli-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;

// Keys that belong strictly to the current browser/device session and must never overwrite other devices
const DEVICE_LOCAL_KEYS = new Set<string>([
  'kh_store_cart',
  'kh_store_device_order_ids_v1',
  'kh_store_device_orders_v1',
  'kh_store_active_customer_id_v1',
  'kh_store_customer_token_v1',
  'kh_store_order_prefs_v1',
  'kh_active_main_module',
  'gastro_erp_auth_v1',
  'kh_game_spins_today',
  'gastro_erp_checkpoint_v3',
  'kh_brand_favicon_v1',
  'kh_brand_primary_v1',
  'kh_brand_theme_v1',
]);

// Claves que el servidor de producción (cPanel) sincroniza; el resto permanece en cada navegador
const SERVER_SYNC_KEYS = [
  'gastro_erp_settings_v3',
  'gastro_erp_rbac_v3',
  'gastro_erp_hr_v1',
  'gastro_erp_audit_v1',
  'gastro_erp_complaints_v1',
  'kh_store_builder_v2',
  'kh_kiosk_builder_v1',
  'kh_catalog_products',
  'kh_product_categories_v1',
  'kh_product_option_templates_v1',
  'kh_erp_benefits_v1',
  'kh_floor_tables_v1',
  'kh_floor_plan_fixtures_v1',
  'kh_floor_zones_v1',
  'kh_orders_list',
  'kh_pos_held_orders_v1',
  'kh_public_reservations_v1',
  'kh_reservation_settings_v1',
  'kh_sunat_invoices_v1',
  'kh_customers_crm_v1',
  'kh_store_customer_accounts_v1',
  'gastro_delivery_fuel_v1',
  'kh_driver_fleet_v1',
  'gastro_erp_finance_expenses_v1',
  'gastro_erp_cash_closings_v1',
  'kh_inv_audits_v1',
  'kh_inv_items_v1',
  'kh_inv_lots_v1',
  'kh_inv_movements_v1',
  'kh_inv_purchases_v1',
  'kh_inv_recipes_v1',
  'kh_inv_settings_v1',
  'kh_inv_stock_v1',
  'kh_inv_suppliers_v1',
  'kh_inv_transfers_v1',
  'kh_media_gallery_v1',
  'kh_label_config_v1',
  'kh_marketing_automations_v1',
  'kh_whatsapp_config_v1',
  'kh_agent_flows_v1',
  'kh_whatsapp_conversations_v1',
  'kh_whatsapp_logs_v1',
  'kh_inbox_tags_v1',
  'kh_inbox_quick_replies_v1',
  'kh_inbox_notes_v1',
  'kh_inbox_ops_config_v1',
  'gastro_loyalty_v1',
  'kh_facturalo_api_config_v1',
  'kh_reniec_api_config',
  'gastro_mapbox_settings_v1',
  'gastro_google_maps_settings_v1',
];

const SERVER_SYNC_SET = new Set<string>(SERVER_SYNC_KEYS);

// Claves operativas de escritura libre (pedidos, clientes CRM en checkout, reservas públicas, postulaciones y libro de reclamaciones)
// Nota: el plano de mesas (kh_floor_tables_v1, kh_floor_plan_fixtures_v1, kh_floor_zones_v1) requiere sesión ERP
// para evitar que un navegador sin autenticar o recién recargado sobrescriba el plano con datos semilla.
const PUBLIC_WRITABLE_KEYS = new Set<string>([
  'kh_orders_list',
  'kh_customers_crm_v1',
  'kh_public_reservations_v1',
  'gastro_erp_complaints_v1',
  'gastro_erp_hr_v1',
  'gastro_mapbox_settings_v1',
  'gastro_google_maps_settings_v1',
]);

// Claves legibles sin sesión ERP (espejo de KH_PUBLIC_READ_KEYS en storage-lib.php)
const PUBLIC_READ_KEYS = new Set<string>([
  'gastro_erp_settings_v3',
  'kh_store_builder_v2',
  'kh_kiosk_builder_v1',
  'kh_catalog_products',
  'kh_product_categories_v1',
  'kh_product_option_templates_v1',
  'kh_erp_benefits_v1',
  'kh_orders_list',
  'kh_floor_tables_v1',
  'kh_floor_plan_fixtures_v1',
  'kh_floor_zones_v1',
  'kh_public_reservations_v1',
  'kh_reservation_settings_v1',
  'gastro_erp_complaints_v1',
  'gastro_erp_hr_v1',
  'gastro_mapbox_settings_v1',
  'gastro_google_maps_settings_v1',
]);

const SETTINGS_KEY = 'gastro_erp_settings_v3';
const RBAC_KEY = 'gastro_erp_rbac_v3';
const TOKEN_KEY = 'erp_api_token';

// Claves críticas que deben hidratarse primero; el resto se aplica en lotes sin bloquear el hilo principal (PCs Celeron / gama baja)
const PRIORITY_HYDRATE_KEYS = new Set<string>([
  'gastro_erp_settings_v3',
  'gastro_erp_rbac_v3',
  'gastro_erp_hr_v1',
  'kh_orders_list',
  'kh_catalog_products',
  'kh_product_categories_v1',
  'kh_store_builder_v2',
  'kh_floor_tables_v1',
  'kh_floor_plan_fixtures_v1',
  'kh_floor_zones_v1',
]);

function yieldToMainThread(): Promise<void> {
  return new Promise(resolve => setTimeout(resolve, 0));
}

const rejectedPins = new Set<string>();
let authInFlight: Promise<boolean> | null = null;
let authBackoffUntil = 0;

export function getServerToken(): string {
  try {
    const raw = localStorage.getItem(TOKEN_KEY);
    if (!raw) return '';
    const parsed = JSON.parse(raw) as { token: string; expires: number };
    if (parsed.expires * 1000 < Date.now()) return '';
    return parsed.token;
  } catch {
    return '';
  }
}

export function getAuthHeaders(): Record<string, string> {
  const token = getServerToken();
  return token ? { 'x-erp-token': token } : {};
}

export function clearServerToken(): void {
  try {
    localStorage.removeItem(TOKEN_KEY);
  } catch {
    // ignore storage errors
  }
}

export function hasUnhydratedSettingsUsers(): boolean {
  return settingsHasUnhydratedSensitiveFields;
}

let onServerAuthenticated: (() => void) | null = null;

function isErpAdminSurface(): boolean {
  if (typeof window === 'undefined') return false;
  if (isInboxAppMode() || isNativeCapacitor()) return true;
  if (matchesConfiguredAdminLocation()) return true;
  try {
    const mod = localStorage.getItem('kh_active_main_module');
    return Boolean(mod && mod !== 'storefront');
  } catch {
    return false;
  }
}

function isWebviewCartaSurface(): boolean {
  if (typeof window === 'undefined') return false;
  const p = window.location.pathname || '/';
  return (
    p === '/carta' ||
    p.startsWith('/carta/') ||
    p === '/wa-menu' ||
    p.startsWith('/wa-menu/') ||
    p.startsWith('/comprobante/')
  );
}

function isOperationalRealtimeSurface(): boolean {
  if (typeof window === 'undefined') return false;
  // /carta y /wa-menu son siempre livianos, incluso si el administrador tiene sesión abierta en el mismo navegador
  if (isWebviewCartaSurface()) return false;
  if (isErpAdminSurface() || Boolean(getServerToken())) return true;
  const p = window.location.pathname || '/';
  const h = window.location.hash || '';
  return (
    p.startsWith('/kiosco') ||
    h.startsWith('#kiosco') ||
    p.startsWith('/driver') ||
    p.startsWith('/pagar/')
  );
}

function hasActiveDeviceOrders(): boolean {
  try {
    const raw = originalGetItemFn?.('kh_store_device_order_ids_v1');
    if (!raw || raw === '[]') return false;
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) && parsed.length > 0;
  } catch {
    return false;
  }
}

// Claves mínimas por perfil operativo (espejo de storage.php) para terminales Celeron / gama baja
const KDS_SCOPE_KEYS = new Set<string>([
  'gastro_erp_settings_v3',
  'gastro_erp_rbac_v3',
  'gastro_erp_hr_v1',
  'kh_orders_list',
  'kh_catalog_products',
  'kh_product_categories_v1',
]);

const POS_SCOPE_KEYS = new Set<string>([
  'gastro_erp_settings_v3',
  'gastro_erp_rbac_v3',
  'gastro_erp_hr_v1',
  'kh_orders_list',
  'kh_pos_held_orders_v1',
  'kh_catalog_products',
  'kh_product_categories_v1',
  'kh_product_option_templates_v1',
  'kh_erp_benefits_v1',
  'kh_floor_tables_v1',
  'kh_floor_plan_fixtures_v1',
  'kh_floor_zones_v1',
  'kh_customers_crm_v1',
  'kh_store_customer_accounts_v1',
  'kh_sunat_invoices_v1',
  'kh_facturalo_api_config_v1',
  'kh_reniec_api_config',
  'gastro_erp_cash_closings_v1',
  'gastro_loyalty_v1',
  'kh_label_config_v1',
  'gastro_mapbox_settings_v1',
  'gastro_google_maps_settings_v1',
]);

const DELIVERY_SCOPE_KEYS = new Set<string>([
  'gastro_erp_settings_v3',
  'gastro_erp_rbac_v3',
  'gastro_erp_hr_v1',
  'kh_orders_list',
  'kh_catalog_products',
  'kh_driver_fleet_v1',
  'gastro_delivery_fuel_v1',
  'gastro_mapbox_settings_v1',
  'gastro_google_maps_settings_v1',
]);

const INBOX_SCOPE_KEYS = new Set<string>([
  'gastro_erp_settings_v3',
  'gastro_erp_rbac_v3',
  'gastro_erp_hr_v1',
  'kh_orders_list',
  'kh_catalog_products',
  'kh_whatsapp_config_v1',
  'kh_agent_flows_v1',
  'kh_whatsapp_conversations_v1',
  'kh_whatsapp_logs_v1',
  'kh_inbox_tags_v1',
  'kh_inbox_quick_replies_v1',
  'kh_inbox_notes_v1',
  'kh_inbox_ops_config_v1',
]);

const INVENTORY_SCOPE_KEYS = new Set<string>([
  'gastro_erp_settings_v3',
  'gastro_erp_rbac_v3',
  'gastro_erp_hr_v1',
  'kh_catalog_products',
  'kh_product_categories_v1',
  'kh_inv_audits_v1',
  'kh_inv_items_v1',
  'kh_inv_lots_v1',
  'kh_inv_movements_v1',
  'kh_inv_purchases_v1',
  'kh_inv_recipes_v1',
  'kh_inv_settings_v1',
  'kh_inv_stock_v1',
  'kh_inv_suppliers_v1',
  'kh_inv_transfers_v1',
  'kh_label_config_v1',
]);

type StorageSyncScope =
  | 'carta'
  | 'catalog'
  | 'login'
  | 'kds'
  | 'pos'
  | 'delivery'
  | 'inbox'
  | 'inventory'
  | null;

const LOGIN_SCOPE_KEYS: readonly string[] = ['gastro_erp_settings_v3'];
const CARTA_SCOPE_KEYS: readonly string[] = [
  'gastro_erp_settings_v3',
  'kh_catalog_products',
  'kh_product_categories_v1',
  'kh_product_option_templates_v1',
  'kh_erp_benefits_v1',
  'gastro_mapbox_settings_v1',
  'gastro_google_maps_settings_v1',
];
const CATALOG_SCOPE_KEYS: readonly string[] = [
  'gastro_erp_settings_v3',
  'gastro_erp_hr_v1',
  'kh_store_builder_v2',
  'kh_catalog_products',
  'kh_product_categories_v1',
  'kh_product_option_templates_v1',
  'kh_erp_benefits_v1',
  'kh_reservation_settings_v1',
  'gastro_mapbox_settings_v1',
  'gastro_google_maps_settings_v1',
];

function getScopeKeys(scope: StorageSyncScope): readonly string[] {
  if (scope === 'login') return LOGIN_SCOPE_KEYS;
  if (scope === 'carta') return CARTA_SCOPE_KEYS;
  if (scope === 'catalog') return CATALOG_SCOPE_KEYS;
  if (scope === 'kds') return Array.from(KDS_SCOPE_KEYS);
  if (scope === 'pos') return Array.from(POS_SCOPE_KEYS);
  if (scope === 'delivery') return Array.from(DELIVERY_SCOPE_KEYS);
  if (scope === 'inbox') return Array.from(INBOX_SCOPE_KEYS);
  if (scope === 'inventory') return Array.from(INVENTORY_SCOPE_KEYS);
  return SERVER_SYNC_KEYS;
}

let lastAppliedStorageScope: StorageSyncScope = null;

function mapModuleToLightweightScope(mod?: string | null): 'kds' | 'pos' | 'delivery' | 'inbox' | 'inventory' | null {
  const m = String(mod || '').toLowerCase();
  if (m === 'kitchen' || m === 'kds') return 'kds';
  if (m === 'pos') return 'pos';
  if (m === 'delivery') return 'delivery';
  if (m === 'inbox' || m === 'whatsapp') return 'inbox';
  if (m === 'inventory') return 'inventory';
  return null;
}

function resolveStorageScope(): StorageSyncScope {
  if (isWebviewCartaSurface()) return 'carta';
  if (isErpAdminSurface()) {
    const isAuth =
      Boolean(getServerToken()) ||
      originalGetItemFn?.('gastro_erp_auth_v1') === 'authenticated';
    if (!isAuth) return 'login';
    try {
      const mod = originalGetItemFn?.('kh_active_main_module') || localStorage.getItem('kh_active_main_module');
      const mapped = mapModuleToLightweightScope(mod);
      if (mapped) return mapped;
    } catch {
      // ignore
    }
    return null;
  }
  if (isOperationalRealtimeSurface()) return null;
  return hasActiveDeviceOrders() ? null : 'catalog';
}

function resolveLoginHydrationScope(
  roleId?: string,
  defaultModule?: string
): 'kds' | 'pos' | 'delivery' | 'inbox' | 'inventory' | null {
  const fromDefault = mapModuleToLightweightScope(defaultModule);
  if (fromDefault) return fromDefault;

  const lower = String(roleId || '').toLowerCase();
  if (lower === 'role-kitchen' || lower === 'kitchen' || lower === 'cocina' || lower.includes('cocin')) return 'kds';
  if (lower === 'role-cashier' || lower === 'cashier' || lower === 'pos' || lower === 'cajero' || lower.includes('caj')) return 'pos';
  if (lower === 'role-delivery' || lower === 'delivery' || lower === 'driver' || lower.includes('motoriz') || lower.includes('repart')) return 'delivery';
  if (lower === 'role-inbox' || lower === 'inbox' || lower.includes('bandeja') || lower.includes('whatsapp')) return 'inbox';
  if (lower === 'role-inventory' || lower === 'inventory' || lower.includes('almacen') || lower.includes('invent')) return 'inventory';

  try {
    const mod = originalGetItemFn?.('kh_active_main_module') || localStorage.getItem('kh_active_main_module');
    const mapped = mapModuleToLightweightScope(mod);
    if (mapped) return mapped;
  } catch {
    // ignore
  }
  return null;
}

/** Si el usuario cambia de un módulo liviano (KDS/POS) a otro módulo del ERP, hidrata el resto de claves bajo demanda. */
export function syncStorageScopeIfNeeded(): void {
  const nextScope = resolveStorageScope();
  if (nextScope !== lastAppliedStorageScope) {
    lastAppliedStorageScope = nextScope;
    if (reconcileNowHandler) {
      void reconcileNowHandler(true);
    }
  }
}

export interface ServerSessionCheckResult {
  reachable: boolean;
  authenticated: boolean;
  viaCookie: boolean;
  expires: number | null;
  cloudflareAccessEmail: string | null;
  user: { id: string; name: string; roleId: string } | null;
}

/** Verifica con el backend si la cookie HttpOnly (o token) sigue vigente. */
export async function checkServerSession(): Promise<ServerSessionCheckResult> {
  try {
    const res = await fetch('/api/auth.php', {
      method: 'GET',
      cache: 'no-store',
      credentials: 'include',
      headers: getAuthHeaders(),
    });
    if (!res.ok || !(res.headers.get('content-type') || '').includes('json')) {
      return {
        reachable: false,
        authenticated: false,
        viaCookie: false,
        expires: null,
        cloudflareAccessEmail: null,
        user: null,
      };
    }
    const body = await res.json();
    return {
      reachable: true,
      authenticated: Boolean(body?.authenticated),
      viaCookie: Boolean(body?.viaCookie),
      expires: typeof body?.expires === 'number' ? body.expires : null,
      cloudflareAccessEmail:
        typeof body?.cloudflareAccessEmail === 'string' ? body.cloudflareAccessEmail : null,
      user: body?.user && typeof body.user === 'object' ? body.user : null,
    };
  } catch {
    return {
      reachable: false,
      authenticated: false,
      viaCookie: false,
      expires: null,
      cloudflareAccessEmail: null,
      user: null,
    };
  }
}

/** Revoca la cookie HttpOnly en servidor y limpia el token local. */
export async function logoutServerSession(): Promise<void> {
  clearServerToken();
  try {
    await fetch('/api/auth.php', {
      method: 'DELETE',
      credentials: 'include',
    });
  } catch {
    // ignore network error on logout
  }
}

/** Se llama tras un inicio de sesión correcto para habilitar la escritura protegida en el servidor. */
export async function authenticateServer(
  pin: string,
  force = false,
  totpCode?: string
): Promise<boolean> {
  const cleanPin = (pin || '').replace(/\D/g, '');
  if (![4, 6, 8].includes(cleanPin.length)) return false;
  if (Date.now() < authBackoffUntil) return false;
  if (!force && rejectedPins.has(cleanPin)) return false;
  if (!force && getServerToken()) return true;

  if (authInFlight) return authInFlight;

  authInFlight = (async () => {
    try {
      const payload: Record<string, string> = { pin: cleanPin };
      if (totpCode && totpCode.replace(/\D/g, '').length === 6) {
        payload.totpCode = totpCode.replace(/\D/g, '');
      }
      const res = await fetch('/api/auth.php', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      if (res.status === 429) {
        const retryAfter = parseInt(res.headers.get('Retry-After') || '60', 10);
        const waitSec = Number.isFinite(retryAfter) && retryAfter > 0 ? retryAfter : 60;
        authBackoffUntil = Date.now() + waitSec * 1000;
        return false;
      }
      if (!(res.headers.get('content-type') || '').includes('json')) {
        return false;
      }
      if (!res.ok) {
        if (res.status === 401) {
          rejectedPins.add(cleanPin);
        }
        return false;
      }
      const body = await res.json();
      if (!body.success || !body.token) {
        if (!body.requiresTotp) {
          rejectedPins.add(cleanPin);
        }
        return false;
      }
      authBackoffUntil = 0;
      rejectedPins.delete(cleanPin);
      localStorage.setItem(TOKEN_KEY, JSON.stringify({ token: body.token, expires: body.expires }));
      onServerAuthenticated?.();
      return true;
    } catch {
      return false;
    } finally {
      authInFlight = null;
    }
  })();

  return authInFlight;
}

export interface ServerAuthHydrationResult {
  ok: boolean;
  reachable?: boolean;
  requiresTotp?: boolean;
  lockedOut?: boolean;
  retryAfterSeconds?: number;
  remainingAttempts?: number;
  error?: string;
  viaCookie?: boolean;
  user?: { id: string; name: string; roleId: string };
}

/**
 * Autentica contra /api/auth.php (con validación 2FA TOTP en servidor si aplica y emisión de cookie HttpOnly)
 * e hidrata sincrónicamente las claves protegidas del servidor (`users`, `rbac`, `hr`).
 */
export async function authenticateAndHydrateServer(
  pin: string,
  totpCode?: string
): Promise<ServerAuthHydrationResult> {
  const cleanPin = (pin || '').replace(/\D/g, '');
  if (![4, 6, 8].includes(cleanPin.length)) return { ok: false, reachable: false };
  if (Date.now() < authBackoffUntil) {
    const remainingSec = Math.max(1, Math.ceil((authBackoffUntil - Date.now()) / 1000));
    return {
      ok: false,
      reachable: true,
      lockedOut: true,
      retryAfterSeconds: remainingSec,
      error: `Acceso bloqueado temporalmente. Intenta en ${Math.ceil(remainingSec / 60)} min.`,
    };
  }

  try {
    const payload: Record<string, string> = { pin: cleanPin };
    if (totpCode && totpCode.replace(/\D/g, '').length === 6) {
      payload.totpCode = totpCode.replace(/\D/g, '');
    }
    const res = await fetch('/api/auth.php', {
      method: 'POST',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    const isJson = (res.headers.get('content-type') || '').includes('json');
    if (res.status === 429) {
      const body429 = isJson ? await res.json().catch(() => ({})) : {};
      const retryAfter = parseInt(
        String(body429?.retryAfterSeconds || res.headers.get('Retry-After') || '60'),
        10
      );
      const waitSec = Number.isFinite(retryAfter) && retryAfter > 0 ? retryAfter : 60;
      authBackoffUntil = Date.now() + waitSec * 1000;
      return {
        ok: false,
        reachable: true,
        lockedOut: true,
        retryAfterSeconds: waitSec,
        remainingAttempts: 0,
        error:
          typeof body429?.error === 'string'
            ? body429.error
            : `Demasiados intentos fallidos. Intenta en ${Math.ceil(waitSec / 60)} min.`,
      };
    }
    if (!isJson) {
      return { ok: false, reachable: false };
    }
    const body = await res.json();
    if (body?.requiresTotp) {
      return {
        ok: false,
        reachable: true,
        requiresTotp: true,
        remainingAttempts:
          typeof body.remainingAttempts === 'number' ? body.remainingAttempts : undefined,
        error: typeof body.error === 'string' ? body.error : undefined,
        user: body.user,
      };
    }
    if (!res.ok || !body?.success || !body?.token) {
      if (res.status === 401) rejectedPins.add(cleanPin);
      return {
        ok: false,
        reachable: true,
        remainingAttempts:
          typeof body?.remainingAttempts === 'number' ? body.remainingAttempts : undefined,
        error: typeof body?.error === 'string' ? body.error : 'Credencial no autorizada.',
      };
    }
    authBackoffUntil = 0;
    rejectedPins.delete(cleanPin);
    localStorage.setItem(TOKEN_KEY, JSON.stringify({ token: body.token, expires: body.expires }));

    // Hidratar inmediatamente claves protegidas desde /api/storage con scope mínimo por rol/apartado
    const loginScope = resolveLoginHydrationScope(body.user?.roleId, body.user?.defaultModule);
    lastAppliedStorageScope = loginScope;
    // Disparar precarga paralela del chunk JS de MainLayout + módulo destino mientras hidrata /api/storage
    if (typeof window !== 'undefined') {
      window.dispatchEvent(
        new CustomEvent('kh:auth-user-resolved', {
          detail: {
            roleId: body.user?.roleId || '',
            defaultModule: body.user?.defaultModule || '',
            scope: loginScope,
          },
        })
      );
    }
    const storageUrl = loginScope ? `/api/storage?scope=${loginScope}` : '/api/storage';
    const storageRes = await fetch(storageUrl, {
      cache: 'no-store',
      credentials: 'include',
      headers: { 'x-erp-token': body.token },
    });
    if (storageRes.ok && (storageRes.headers.get('content-type') || '').includes('json')) {
      const records: Record<string, unknown> = await storageRes.json();
      recordServerRevs(records.__revs);
      settingsHasUnhydratedSensitiveFields = false;
      const entries = Object.entries(records).filter(
        (entry): entry is [string, string] => typeof entry[1] === 'string' && isSharedKey(entry[0])
      );
      // Aplicar primero claves críticas de autenticación/RRHH/salón de forma síncrona antes de retornar
      const deferredEntries: [string, string][] = [];
      const deferredKeySet = new Set<string>();
      for (const [key, rawValue] of entries) {
        if (PRIORITY_HYDRATE_KEYS.has(key)) {
          applyRemoteUpdate(key, rawValue, true);
        } else {
          deferredEntries.push([key, rawValue]);
          deferredKeySet.add(key);
        }
      }
      const immediateKeys = getScopeKeys(loginScope).filter((k) => !deferredKeySet.has(k));
      markKeysHydrated(immediateKeys);
      initialReconcileCompleted = true;
      if (typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent('kh:initial-reconcile-complete'));
      }
      // Aplicar el resto de claves en pequeños lotes cediendo el hilo principal para no congelar PCs Celeron
      if (deferredEntries.length > 0) {
        void (async () => {
          const batchDone: string[] = [];
          for (let i = 0; i < deferredEntries.length; i += 1) {
            const [key, rawValue] = deferredEntries[i];
            applyRemoteUpdate(key, rawValue, true);
            batchDone.push(key);
            if ((i + 1) % 5 === 0) {
              markKeysHydrated(batchDone.splice(0));
              await yieldToMainThread();
            }
          }
          if (batchDone.length > 0) {
            markKeysHydrated(batchDone);
          }
        })();
      }
    }

    return { ok: true, reachable: true, viaCookie: Boolean(body.viaCookie), user: body.user };
  } catch {
    return { ok: false, reachable: false };
  }
}

function isSharedKey(key: string): boolean {
  return SERVER_SYNC_SET.has(key) && !DEVICE_LOCAL_KEYS.has(key);
}

interface StorageSsePayload {
  action: 'set' | 'remove' | 'connected';
  key?: string;
  value?: string;
  large?: boolean;
  eventHint?: string;
  senderId?: string;
  ts?: number;
}

let interceptorInstalled = false;
let persistenceStarted = false;
let initialReconcileCompleted = false;
let settingsHasUnhydratedSensitiveFields = false;

let originalGetItemFn: ((key: string) => string | null) | null = null;
let originalSetItemFn: ((key: string, value: string) => void) | null = null;
let originalRemoveItemFn: ((key: string) => void) | null = null;

const memoryMirror = new Map<string, string>();
const serverRevisions = new Map<string, number>();
const hydratedScopeKeys = new Set<string>();
const inFlightWrites = new Map<string, number>();
const lastLocalWriteAt = new Map<string, number>();
const failedSyncValues = new Map<string, { action: 'set'; value: string } | { action: 'remove' }>();
const writeChains = new Map<string, Promise<void>>();
const pendingDebounceTimers = new Map<string, ReturnType<typeof setTimeout>>();

export function isInitialReconcileCompleted(): boolean {
  return initialReconcileCompleted;
}

export function isKeyHydratedFromServer(key: string): boolean {
  return hydratedScopeKeys.has(key);
}

function markKeysHydrated(keys: readonly string[]): void {
  let added = false;
  for (const k of keys) {
    if (!hydratedScopeKeys.has(k)) {
      hydratedScopeKeys.add(k);
      added = true;
    }
  }
  if (added && typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('kh:keys-hydrated', { detail: { keys } }));
  }
}

function recordServerRevs(rawRevs: unknown): void {
  if (!rawRevs || typeof rawRevs !== 'object') return;
  for (const [k, v] of Object.entries(rawRevs as Record<string, unknown>)) {
    if (typeof v === 'number' && Number.isFinite(v) && v >= 0) {
      serverRevisions.set(k, v);
    }
  }
}

function mergePublicSettingsValue(remoteJson: string): string {
  try {
    const remote = JSON.parse(remoteJson);
    if (!remote || typeof remote !== 'object') return remoteJson;
    const isPublic = Boolean(remote.__public);
    if (!isPublic) {
      settingsHasUnhydratedSensitiveFields = false;
    } else {
      delete remote.__public;
    }
    const localRaw = memoryMirror.get(SETTINGS_KEY) ?? originalGetItemFn?.(SETTINGS_KEY);
    if (!localRaw) {
      if (isPublic) {
        // Sin caché local y respuesta pública (sin `users`): marcar como no hidratado
        // para que jamás se suban MOCK_USERS al servidor antes de autenticarse.
        settingsHasUnhydratedSensitiveFields = true;
      }
      return isPublic ? JSON.stringify(remote) : remoteJson;
    }
    const local = JSON.parse(localRaw);
    if (isPublic) {
      const localHasUsers = Array.isArray(local?.users) && local.users.length > 0 && !settingsHasUnhydratedSensitiveFields;
      if (!localHasUsers) {
        settingsHasUnhydratedSensitiveFields = true;
      }
    }
    const merged = isPublic ? { ...local, ...remote } : { ...remote };
    // Preservar siempre el estado de vista local de cada dispositivo para evitar rebotes entre pestañas/equipos
    for (const k of ['activeTenantId', 'branchScope', 'activeTab']) {
      if (local?.[k] !== undefined) merged[k] = local[k];
    }
    return JSON.stringify(merged);
  } catch {
    return remoteJson;
  }
}

function mergeRemoteRbacValue(remoteJson: string): string {
  try {
    const remote = JSON.parse(remoteJson);
    if (!remote || typeof remote !== 'object') return remoteJson;
    const localRaw = memoryMirror.get(RBAC_KEY) ?? originalGetItemFn?.(RBAC_KEY);
    if (!localRaw) return remoteJson;
    const local = JSON.parse(localRaw);
    if (local?.currentUser) {
      return JSON.stringify({ ...remote, currentUser: local.currentUser });
    }
    return remoteJson;
  } catch {
    return remoteJson;
  }
}

function normalizeIncomingRemoteValue(key: string, remoteJson: string): string {
  if (key === SETTINGS_KEY) return mergePublicSettingsValue(remoteJson);
  if (key === RBAC_KEY) return mergeRemoteRbacValue(remoteJson);
  return remoteJson;
}

const offlineFlushOptions = {
  getServerRev: (key: string) => serverRevisions.get(key),
  onSynced: (key: string, newRev?: number) => {
    if (typeof newRev === 'number' && Number.isFinite(newRev)) {
      serverRevisions.set(key, newRev);
    }
  },
  onConflict: (key: string, serverData: string, serverRev: number) => {
    if (Number.isFinite(serverRev) && serverRev > 0) {
      serverRevisions.set(key, serverRev);
    }
    failedSyncValues.delete(key);
    const nextVal = key === SETTINGS_KEY ? mergePublicSettingsValue(serverData) : serverData;
    applyRemoteUpdate(key, nextVal, true);
  },
};

function cacheBrandSplashAssets(settingsJson: string): void {
  if (!originalSetItemFn) return;
  try {
    const parsed = JSON.parse(settingsJson);
    const cust = parsed?.customization;
    if (!cust || typeof cust !== 'object') return;
    const icon =
      cust.favicon?.trim() ||
      cust.storeHeaderLogo?.trim() ||
      cust.logoDark?.trim() ||
      cust.logoLight?.trim() ||
      '';
    if (icon) {
      try {
        originalSetItemFn('kh_brand_favicon_v1', icon);
      } catch {
        // ignore quota
      }
    }
    if (typeof cust.primaryColor === 'string' && cust.primaryColor.trim()) {
      try {
        originalSetItemFn('kh_brand_primary_v1', cust.primaryColor.trim());
      } catch {
        // ignore
      }
    }
    if (typeof cust.themePreference === 'string' && cust.themePreference.trim()) {
      try {
        originalSetItemFn('kh_brand_theme_v1', cust.themePreference.trim());
      } catch {
        // ignore
      }
    }
  } catch {
    // ignore malformed json
  }
}

const ORDERS_KEY = 'kh_orders_list';
const IDB_PREFERRED_KEYS = new Set<string>([
  'kh_media_gallery_v1',
  'gastro_erp_checkpoint_v3',
  'kh_whatsapp_logs_v1',
  'kh_whatsapp_conversations_v1',
  'kh_driver_fleet_v1',
]);
const quotaWarnedKeys = new Set<string>();

function writeLocalWithQuotaFallback(key: string, value: string, warnOnFallback: boolean): void {
  if (IDB_PREFERRED_KEYS.has(key)) {
    void saveOfflineSnapshot(key, value);
    try {
      originalRemoveItemFn?.(key);
    } catch {
      // ignore
    }
    return;
  }

  try {
    originalSetItemFn?.(key, value);
    void deleteOfflineSnapshot(key);
  } catch (err) {
    // Free up localStorage space from heavy/redundant keys (migrating them to IndexedDB first) and retry once
    let freed = false;
    for (const heavyKey of IDB_PREFERRED_KEYS) {
      const existing = memoryMirror.get(heavyKey) ?? originalGetItemFn?.(heavyKey);
      if (existing !== null && existing !== undefined) {
        void saveOfflineSnapshot(heavyKey, existing);
      }
      try {
        if (originalGetItemFn?.(heavyKey) !== null) {
          originalRemoveItemFn?.(heavyKey);
          freed = true;
        }
      } catch {
        // ignore
      }
    }

    if (freed) {
      try {
        originalSetItemFn?.(key, value);
        void deleteOfflineSnapshot(key);
        return;
      } catch {
        // Still over quota; fall through to IndexedDB + pruned fallback
      }
    }

    void saveOfflineSnapshot(key, value);

    if (key === ORDERS_KEY) {
      try {
        const parsed = JSON.parse(value);
        if (Array.isArray(parsed)) {
          const pruned = parsed.slice(0, 100).map((o: any) => ({
            ...o,
            pickupProofPhoto:
              typeof o?.pickupProofPhoto === 'string' && o.pickupProofPhoto.startsWith('data:')
                ? ''
                : o.pickupProofPhoto,
            deliveryProofPhoto:
              typeof o?.deliveryProofPhoto === 'string' && o.deliveryProofPhoto.startsWith('data:')
                ? ''
                : o.deliveryProofPhoto,
            items: Array.isArray(o.items)
              ? o.items.map((i: any) => ({
                  ...i,
                  productImage:
                    typeof i?.productImage === 'string' && i.productImage.startsWith('data:')
                      ? ''
                      : i.productImage,
                }))
              : o.items,
          }));
          originalSetItemFn?.(key, JSON.stringify(pruned));
        }
      } catch {
        // memoryMirror, IndexedDB y MySQL conservan todos los pedidos
      }
    } else if (warnOnFallback && !quotaWarnedKeys.has(key)) {
      quotaWarnedKeys.add(key);
      console.info(
        `[Storage] "${key}" guardado en IndexedDB (cuota de localStorage alcanzada).`
      );
    }
  }
}

/**
 * Elimina imágenes base64 pesadas (data:...) de cualquier campo del JSON de pedidos
 * (productImage, halfAndHalf.firstHalfImage/secondHalfImage, etc.) para que el bus compartido sea liviano.
 */
function stripHeavyDataUris(json: string): string {
  if (!json.includes('data:')) return json;
  try {
    const walk = (v: unknown): unknown => {
      if (typeof v === 'string') return v.startsWith('data:') && v.length > 300 ? '' : v;
      if (Array.isArray(v)) return v.map(walk);
      if (v && typeof v === 'object') {
        const out: Record<string, unknown> = {};
        for (const [k, val] of Object.entries(v as Record<string, unknown>)) out[k] = walk(val);
        return out;
      }
      return v;
    };
    return JSON.stringify(walk(JSON.parse(json)));
  } catch {
    return json;
  }
}

function applyRemoteUpdate(key: string, nextValue: string | null, emitEvent: boolean): void {
  if (!isSharedKey(key) || !originalGetItemFn || !originalSetItemFn || !originalRemoveItemFn) return;
  if (key === ORDERS_KEY && nextValue !== null) nextValue = stripHeavyDataUris(nextValue);

  if (nextValue === null) {
    if (!memoryMirror.has(key) && originalGetItemFn(key) === null) return;
    memoryMirror.delete(key);
    try {
      originalRemoveItemFn(key);
    } catch {
      // ignore
    }
    if (emitEvent) {
      window.dispatchEvent(new StorageEvent('storage', { key, newValue: null }));
    }
    return;
  }

  const prevValue = memoryMirror.get(key) ?? originalGetItemFn(key);
  if (prevValue === nextValue) return;

  memoryMirror.set(key, nextValue);
  if (key === SETTINGS_KEY) {
    cacheBrandSplashAssets(nextValue);
  }

  writeLocalWithQuotaFallback(key, nextValue, false);

  if (emitEvent) {
    window.dispatchEvent(
      new StorageEvent('storage', {
        key,
        oldValue: prevValue,
        newValue: nextValue,
      })
    );
  }
}

function resolveAuthenticatedUserPin(): string {
  if (!originalGetItemFn) return '';
  try {
    let activeUserId = '';
    let candidatePin = '';
    const rbacRaw = memoryMirror.get(RBAC_KEY) ?? originalGetItemFn(RBAC_KEY);
    if (rbacRaw) {
      const rbac = JSON.parse(rbacRaw);
      if (rbac?.currentUser?.id) activeUserId = String(rbac.currentUser.id);
      if (rbac?.currentUser?.pin) candidatePin = String(rbac.currentUser.pin);
    }

    const settingsRaw = memoryMirror.get(SETTINGS_KEY) ?? originalGetItemFn(SETTINGS_KEY);
    if (settingsRaw) {
      const settings = JSON.parse(settingsRaw);
      const users = Array.isArray(settings?.users) ? settings.users : [];
      if (activeUserId) {
        const exactUser = users.find((u: any) => u?.id === activeUserId && u?.pin);
        if (exactUser?.pin) return String(exactUser.pin);
      }
      if (candidatePin && users.some((u: any) => u?.pin === candidatePin)) {
        return candidatePin;
      }
      const adminUser = users.find(
        (u: any) => (u?.roleId === 'role-admin' || u?.roleName?.toLowerCase()?.includes('admin')) && u?.pin
      );
      if (adminUser?.pin) return String(adminUser.pin);
    }
    return candidatePin;
  } catch {
    return '';
  }
}

function enqueueServerSync(
  key: string,
  op: { action: 'set'; value: string } | { action: 'remove' },
  skipDebounce = false
): void {
  if (!originalGetItemFn) return;
  lastLocalWriteAt.set(key, Date.now());

  // Coalescer escrituras rápidas en todas las claves compartidas para no disparar 1 POST por tecla o arrastre
  if (!skipDebounce && op.action === 'set') {
    const existingTimer = pendingDebounceTimers.get(key);
    if (existingTimer) {
      clearTimeout(existingTimer);
    }
    const delayMs = key === ORDERS_KEY ? 80 : 380;
    const timer = setTimeout(() => {
      pendingDebounceTimers.delete(key);
      const latest = memoryMirror.get(key);
      if (typeof latest === 'string') {
        enqueueServerSync(key, { action: 'set', value: latest }, true);
      }
    }, delayMs);
    pendingDebounceTimers.set(key, timer);
    return;
  }

  // Cancelar cualquier debounce pendiente de esta clave antes de persistir explícitamente
  const pendingTimer = pendingDebounceTimers.get(key);
  if (pendingTimer) {
    clearTimeout(pendingTimer);
    pendingDebounceTimers.delete(key);
  }
  inFlightWrites.set(key, (inFlightWrites.get(key) || 0) + 1);

  const prevChain = writeChains.get(key) || Promise.resolve();
  const nextChain = prevChain
    .catch(() => {})
    .then(async () => {
      try {
        // Si una escritura local más reciente ya reemplazó este valor, omitir el envío obsoleto
        if (op.action === 'set' && memoryMirror.get(key) !== op.value) {
          return;
        }

        const isPublicWritable = PUBLIC_WRITABLE_KEYS.has(key);

        // Solo intentar autenticación automática para claves administrativas cuando el operador está dentro del ERP
        if (
          !isPublicWritable &&
          !getServerToken() &&
          originalGetItemFn?.('gastro_erp_auth_v1') === 'authenticated' &&
          isErpAdminSurface()
        ) {
          const activePin = resolveAuthenticatedUserPin();
          if (activePin) {
            await authenticateServer(activePin);
          }
        }

        if (op.action === 'set') {
          const buildPost = (includeAuth: boolean, revOverride?: number) => {
            const baseRev = revOverride !== undefined ? revOverride : serverRevisions.get(key);
            const payloadObj: Record<string, unknown> = { data: op.value };
            // kh_driver_fleet_v1 se fusiona en el servidor (también escrito por delivery-location.php);
            // gastro_erp_settings_v3 editado por un admin autenticado siempre prevalece en el reintento,
            // por lo que omitir baseRev evita 409 Conflict espurios en consola (p. ej. con 2 pestañas abiertas).
            const skipBaseRev =
              key === 'kh_driver_fleet_v1' ||
              (key === 'gastro_erp_settings_v3' && isErpAdminSurface() && Boolean(getServerToken()));
            if (typeof baseRev === 'number' && !skipBaseRev) {
              payloadObj.baseRev = baseRev;
            }
            return fetch(`/api/storage/${encodeURIComponent(key)}`, {
              method: 'POST',
              credentials: 'include',
              headers: {
                'Content-Type': 'application/json',
                'x-client-id': CLIENT_ID,
                ...(includeAuth ? getAuthHeaders() : {}),
              },
              body: JSON.stringify(payloadObj),
            });
          };

          let res = await buildPost(true);

          if (res.status === 401) {
            originalRemoveItemFn?.(TOKEN_KEY);
            memoryMirror.delete(TOKEN_KEY);
            if (isPublicWritable) {
              // Reintentar inmediatamente sin token vencido para que el pedido jamás se pierda
              res = await buildPost(false);
            } else if (
              originalGetItemFn?.('gastro_erp_auth_v1') === 'authenticated' &&
              isErpAdminSurface()
            ) {
              const activePin = resolveAuthenticatedUserPin();
              if (activePin && (await authenticateServer(activePin, true))) {
                res = await buildPost(true);
              } else {
                return;
              }
            } else {
              return;
            }
          }

          if (res.status === 409) {
            const conflictJson = await res.json().catch(() => null);
            const freshRev =
              conflictJson && typeof conflictJson.rev === 'number' && Number.isFinite(conflictJson.rev)
                ? conflictJson.rev
                : undefined;
            if (freshRev !== undefined) {
              serverRevisions.set(key, freshRev);
            }

            // Si el operador autenticado del ERP acaba de editar cualquier clave y solo tenía un baseRev desfasado,
            // reintentar UNA vez con el rev vigente para no perder su edición ni generar errores 409 en consola.
            // Si el servidor marcó `protected: true` (ej. protegiendo el plano de mesas contra un payload semilla),
            // jamás reintentar: restaurar de inmediato la versión vigente del servidor.
            if (
              !conflictJson?.protected &&
              freshRev !== undefined &&
              (isErpAdminSurface() || isPublicWritable) &&
              (Boolean(getServerToken()) || isPublicWritable) &&
              memoryMirror.get(key) === op.value
            ) {
              const retryRes = await buildPost(true, freshRev);
              if (retryRes.ok) {
                const retryJson = await retryRes.json().catch(() => null);
                if (typeof retryJson?.rev === 'number' && Number.isFinite(retryJson.rev)) {
                  serverRevisions.set(key, retryJson.rev);
                }
                if (
                  retryJson &&
                  typeof retryJson.data === 'string' &&
                  memoryMirror.get(key) === op.value
                ) {
                  applyRemoteUpdate(key, normalizeIncomingRemoteValue(key, retryJson.data), true);
                }
                failedSyncValues.delete(key);
                return;
              }
            }

            // En cualquier otro conflicto real: conservar servidor y actualizar vista local
            failedSyncValues.delete(key);
            if (conflictJson && typeof conflictJson.data === 'string') {
              const nextVal = normalizeIncomingRemoteValue(key, conflictJson.data);
              applyRemoteUpdate(key, nextVal, true);
            }
            console.warn(`[Storage] Conflict (409) on "${key}": preserved newer server data.`);
            return;
          }

          if (!res.ok) throw new Error(`HTTP ${res.status}`);

          const resJson = await res.json().catch(() => null);
          if (typeof resJson?.rev === 'number' && Number.isFinite(resJson.rev)) {
            serverRevisions.set(key, resJson.rev);
          }
          if (memoryMirror.get(key) === op.value) {
            failedSyncValues.delete(key);
          }
          if (resJson?.ignored) {
            // El servidor descartó la escritura (sin token válido). Reautenticar y reintentar una vez;
            // si sigue sin aceptarla, conservarla como pendiente para que se reenvíe después.
            const onAdminSurface =
              originalGetItemFn?.('gastro_erp_auth_v1') === 'authenticated' && isErpAdminSurface();
            if (!isPublicWritable && onAdminSurface) {
              const activePin = resolveAuthenticatedUserPin();
              if (activePin && (await authenticateServer(activePin, true))) {
                const retry = await buildPost(true);
                const retryJson = retry.ok ? await retry.json().catch(() => null) : null;
                if (retry.ok && !retryJson?.ignored) {
                  if (typeof retryJson?.rev === 'number' && Number.isFinite(retryJson.rev)) {
                    serverRevisions.set(key, retryJson.rev);
                  }
                  if (memoryMirror.get(key) === op.value) failedSyncValues.delete(key);
                  return;
                }
              }
              failedSyncValues.set(key, op);
              void saveOfflineSnapshot(key, op.value);
            }
            console.warn(`[Storage] Server ignored write for key "${key}" (check auth or server allowlist). Motivo: ${resJson?.reason || 'desconocido'}`);
            return;
          }

          // Si el servidor fusionó datos concurrentes (pedidos, cuentas, CRM, conversaciones), actualizar espejo local al instante
          if (
            resJson &&
            typeof resJson.data === 'string' &&
            memoryMirror.get(key) === op.value
          ) {
            applyRemoteUpdate(key, resJson.data, true);
          }
          // La difusión SSE ocurre desde storage.php tras confirmar escritura en MySQL
        } else {
          const res = await fetch(`/api/storage/${encodeURIComponent(key)}`, {
            method: 'DELETE',
            credentials: 'include',
            headers: {
              'x-client-id': CLIENT_ID,
              ...getAuthHeaders(),
            },
            keepalive: true,
          });
          if (!res.ok) throw new Error(`HTTP ${res.status}`);
          serverRevisions.delete(key);
          if (!memoryMirror.has(key)) {
            failedSyncValues.delete(key);
          }
        }
      } catch {
        failedSyncValues.set(key, op);
        if (op.action === 'set') {
          void saveOfflineSnapshot(key, op.value);
          void enqueueOfflineOperation({
            id: `kv:${key}`,
            type: 'storage_put',
            key,
            payload: op.value,
            baseRev: serverRevisions.get(key),
          });
        }
      } finally {
        const remaining = (inFlightWrites.get(key) || 1) - 1;
        if (remaining <= 0) {
          inFlightWrites.delete(key);
        } else {
          inFlightWrites.set(key, remaining);
        }
      }
    });

  writeChains.set(key, nextChain);
}

/**
 * Instala sincrónicamente el espejo en memoria e interceptor de `localStorage`
 * ANTES de montar React para que todas las lecturas/escrituras estén conectadas desde 0ms.
 */
export function installStorageInterceptor(): void {
  if (typeof window === 'undefined' || interceptorInstalled) return;
  interceptorInstalled = true;

  originalGetItemFn = localStorage.getItem.bind(localStorage);
  originalSetItemFn = localStorage.setItem.bind(localStorage);
  originalRemoveItemFn = localStorage.removeItem.bind(localStorage);

  try {
    for (let i = 0; i < localStorage.length; i += 1) {
      const k = localStorage.key(i);
      if (k) {
        const v = originalGetItemFn(k);
        if (v !== null) memoryMirror.set(k, v);
      }
    }
    const existingSettings = memoryMirror.get(SETTINGS_KEY);
    if (existingSettings) {
      cacheBrandSplashAssets(existingSettings);
    }
  } catch {
    // Ignore restricted storage iteration
  }

  localStorage.getItem = (key: string): string | null => {
    if (memoryMirror.has(key)) {
      return memoryMirror.get(key) ?? null;
    }
    return originalGetItemFn ? originalGetItemFn(key) : null;
  };

  localStorage.setItem = (key: string, value: string) => {
    if (key === ORDERS_KEY) value = stripHeavyDataUris(value);
    const prev = memoryMirror.get(key);
    if (prev === value) return;

    memoryMirror.set(key, value);
    if (key === SETTINGS_KEY) {
      cacheBrandSplashAssets(value);
    }

    writeLocalWithQuotaFallback(key, value, true);

    if (isSharedKey(key)) {
      // NUNCA sobreescribir el servidor antes de completar la hidratación inicial desde MySQL,
      // salvo claves públicas fusionables en servidor (pedidos, cuentas de cliente, CRM) para no perder registros rápidos.
      if (!initialReconcileCompleted && !PUBLIC_WRITABLE_KEYS.has(key)) {
        return;
      }
      // Si el servidor respondió con un scope parcial (login, carta, catalog, kds) que aún no incluyó esta clave,
      // jamás subir cachés locales o valores semilla hasta que la clave haya sido hidratada desde MySQL.
      if (
        !PUBLIC_WRITABLE_KEYS.has(key) &&
        realtimeStatus.lastOk &&
        !hydratedScopeKeys.has(key)
      ) {
        return;
      }
      // Jamás sobrescribir gastro_erp_settings_v3 en el servidor mientras falten los campos sensibles (users) por hidratar
      if (key === SETTINGS_KEY && settingsHasUnhydratedSensitiveFields) {
        return;
      }
      enqueueServerSync(key, { action: 'set', value });
    }
  };

  localStorage.removeItem = (key: string) => {
    memoryMirror.delete(key);
    void deleteOfflineSnapshot(key);
    try {
      originalRemoveItemFn?.(key);
    } catch {
      // ignore
    }

    if (isSharedKey(key)) {
      if (!initialReconcileCompleted) {
        return;
      }
      enqueueServerSync(key, { action: 'remove' });
    }
  };
}

export function syncPendingOfflineQueue(): Promise<number> {
  return flushOfflineQueue(getAuthHeaders, CLIENT_ID, offlineFlushOptions);
}

/** Limpia únicamente la caché local del navegador sin enviar DELETE al servidor. */
export function clearLocalCacheKey(key: string): void {
  memoryMirror.delete(key);
  void deleteOfflineSnapshot(key);
  try {
    if (originalRemoveItemFn) {
      originalRemoveItemFn(key);
    } else if (typeof window !== 'undefined') {
      window.localStorage.removeItem(key);
    }
  } catch {
    // ignore
  }
}

/**
 * Fuerza y espera la persistencia real de una clave compartida hacia el servidor MySQL.
 * Útil para botones explícitos "Guardar Cambios" (evita que F5 aborte el guardado o vuelva a datos de prueba).
 */
export async function forcePersistKeyToServer(
  key: string,
  value: string,
  pin?: string
): Promise<{ ok: boolean; syncedToServer: boolean; reason?: string }> {
  if (typeof window === 'undefined') {
    return { ok: false, syncedToServer: false, reason: 'no_window' };
  }

  installStorageInterceptor();

  if (key === ORDERS_KEY) value = stripHeavyDataUris(value);
  memoryMirror.set(key, value);
  if (key === SETTINGS_KEY) {
    // Si aún no hemos hidratado usuarios reales del servidor, marcar el payload para que
    // storage.php conserve intactos los usuarios de producción en MySQL.
    if (settingsHasUnhydratedSensitiveFields) {
      try {
        const parsed = JSON.parse(value);
        if (parsed && typeof parsed === 'object' && !parsed.__explicitUsersWrite) {
          parsed.__preserveServerUsers = true;
          value = JSON.stringify(parsed);
        } else if (parsed && typeof parsed === 'object' && parsed.__explicitUsersWrite) {
          settingsHasUnhydratedSensitiveFields = false;
        }
      } catch {
        // ignore parse error
      }
    }
    cacheBrandSplashAssets(value);
  }
  writeLocalWithQuotaFallback(key, value, true);

  if (!isSharedKey(key)) {
    return { ok: true, syncedToServer: true };
  }

  const isPublicWritable = PUBLIC_WRITABLE_KEYS.has(key);
  lastLocalWriteAt.set(key, Date.now());
  // Cancelar cualquier debounce pendiente de esta clave antes de persistir explícitamente
  const pendingTimer = pendingDebounceTimers.get(key);
  if (pendingTimer) {
    clearTimeout(pendingTimer);
    pendingDebounceTimers.delete(key);
  }
  inFlightWrites.set(key, (inFlightWrites.get(key) || 0) + 1);

  let result: { ok: boolean; syncedToServer: boolean; reason?: string } = {
    ok: true,
    syncedToServer: false,
    reason: 'network_error',
  };

  const prevChain = writeChains.get(key) || Promise.resolve();
  const nextChain = prevChain
    .catch(() => {})
    .then(async () => {
      try {
        const cleanPin = (pin || resolveAuthenticatedUserPin() || '').trim();
        if ((!isPublicWritable || Boolean(pin)) && !getServerToken() && cleanPin) {
          await authenticateServer(cleanPin);
        }

        const baseRev = serverRevisions.get(key);
        const payloadObj: Record<string, unknown> = { data: value, force: true };
        if (typeof baseRev === 'number') {
          payloadObj.baseRev = baseRev;
        }
        const payloadBody = JSON.stringify(payloadObj);
        const doPost = (includeAuth: boolean) =>
          fetch(`/api/storage/${encodeURIComponent(key)}`, {
            method: 'POST',
            credentials: 'include',
            headers: {
              'Content-Type': 'application/json',
              'x-client-id': CLIENT_ID,
              ...(includeAuth ? getAuthHeaders() : {}),
            },
            body: payloadBody,
          });

        let res = await doPost(true);

        if (res.status === 401) {
          originalRemoveItemFn?.(TOKEN_KEY);
          memoryMirror.delete(TOKEN_KEY);
          if (isPublicWritable) {
            res = await doPost(false);
          } else if (cleanPin && (await authenticateServer(cleanPin, true))) {
            res = await doPost(true);
          } else {
            failedSyncValues.set(key, { action: 'set', value });
            void saveOfflineSnapshot(key, value);
            result = { ok: true, syncedToServer: false, reason: 'unauthorized' };
            return;
          }
        }

        if (!res.ok) {
          throw new Error(`HTTP ${res.status}`);
        }

        let resJson = await res.json().catch(() => null);
        if (resJson?.ignored && !isPublicWritable && cleanPin) {
          if (await authenticateServer(cleanPin, true)) {
            const retry = await doPost(true);
            const retryJson = retry.ok ? await retry.json().catch(() => null) : null;
            if (retry.ok && !retryJson?.ignored) {
              resJson = retryJson;
            }
          }
        }

        if (resJson?.ignored) {
          failedSyncValues.set(key, { action: 'set', value });
          void saveOfflineSnapshot(key, value);
          result = {
            ok: true,
            syncedToServer: false,
            reason: String(resJson?.reason || 'server_ignored'),
          };
          return;
        }

        if (typeof resJson?.rev === 'number' && Number.isFinite(resJson.rev)) {
          serverRevisions.set(key, resJson.rev);
        }
        if (memoryMirror.get(key) === value) {
          failedSyncValues.delete(key);
        }
        lastLocalWriteAt.set(key, Date.now());
        result = { ok: true, syncedToServer: true };
      } catch (err) {
        failedSyncValues.set(key, { action: 'set', value });
        void saveOfflineSnapshot(key, value);
        void enqueueOfflineOperation({
          id: `kv:${key}`,
          type: 'storage_put',
          key,
          payload: value,
          baseRev: serverRevisions.get(key),
        });
        result = {
          ok: true,
          syncedToServer: false,
          reason: err instanceof Error ? err.message : 'network_error',
        };
      } finally {
        const remaining = (inFlightWrites.get(key) || 1) - 1;
        if (remaining <= 0) {
          inFlightWrites.delete(key);
        } else {
          inFlightWrites.set(key, remaining);
        }
      }
    });

  writeChains.set(key, nextChain);
  await nextChain;
  return result;
}

export async function syncStorageNow(forceFull = false): Promise<boolean> {
  if (typeof window === 'undefined') return false;
  if (!persistenceStarted) {
    await initDiskPersistence();
  }
  if (reconcileNowHandler) {
    return reconcileNowHandler(forceFull);
  }
  return realtimeStatus.lastOk;
}

/**
 * Reconecta la persistencia y el stream SSE tras configurar o cambiar la URL del servidor ERP
 * (especialmente en la APK nativa Capacitor). Fuerza una hidratación completa inmediata.
 */
export async function reconnectServerPersistence(): Promise<{ ok: boolean }> {
  if (typeof window === 'undefined') return { ok: false };
  authBackoffUntil = 0;
  rejectedPins.clear();
  if (!persistenceStarted) {
    await initDiskPersistence();
  }
  reconnectStreamHandler?.();
  const ok = reconcileNowHandler ? await reconcileNowHandler(true) : false;
  return { ok };
}

export async function initDiskPersistence(): Promise<void> {
  if (typeof window === 'undefined' || persistenceStarted) return;
  persistenceStarted = true;
  installStorageInterceptor();
  initOfflineQueueListeners(getAuthHeaders, CLIENT_ID, offlineFlushOptions);

  // Hydrate any overflow/IDB-preferred keys persisted in IndexedDB (solo lectura local, sin subir al servidor)
  try {
    const snapshots = await getAllOfflineSnapshots();
    for (const snap of snapshots) {
      if (!snap.key || typeof snap.value !== 'string') continue;
      if (!IDB_PREFERRED_KEYS.has(snap.key) && memoryMirror.has(snap.key)) continue;
      const prev = memoryMirror.get(snap.key) ?? null;
      if (prev !== snap.value) {
        memoryMirror.set(snap.key, snap.value);
        if (snap.key === SETTINGS_KEY) {
          cacheBrandSplashAssets(snap.value);
        }
        window.dispatchEvent(
          new StorageEvent('storage', {
            key: snap.key,
            oldValue: prev,
            newValue: snap.value,
          })
        );
      }
    }
  } catch {
    // ignore IndexedDB hydration errors
  }

  let lastHash = '';
  let lastUsedScope: StorageSyncScope | undefined = undefined;
  let lastReconcileAt = 0;
  let reconcileInFlight: Promise<boolean> | null = null;

  const reconcileFromServer = async (
    emitEvents: boolean,
    forceKeys?: Set<string>,
    resetHash = false
  ): Promise<boolean> => {
    if (reconcileInFlight && !forceKeys && !resetHash) {
      return reconcileInFlight;
    }

    const run = async (): Promise<boolean> => {
      const activeScope = forceKeys ? null : resolveStorageScope();
      lastAppliedStorageScope = activeScope;
      if (resetHash || (lastUsedScope !== undefined && lastUsedScope !== activeScope)) {
        lastHash = '';
      }
      lastUsedScope = activeScope;

      if (initialReconcileCompleted && failedSyncValues.size > 0) {
        for (const [key, pendingOp] of Array.from(failedSyncValues.entries())) {
          if (key === SETTINGS_KEY && settingsHasUnhydratedSensitiveFields) continue;
          if ((inFlightWrites.get(key) || 0) === 0) {
            enqueueServerSync(key, pendingOp);
          }
        }
      }

      const fetchStartedAt = Date.now();
      lastReconcileAt = fetchStartedAt;
      try {
        const params = new URLSearchParams();
        if (activeScope) params.set('scope', activeScope);
        if (lastHash) params.set('h', lastHash);
        const qs = params.toString();
        const url = qs ? `/api/storage?${qs}` : '/api/storage';
        const res = await fetch(url, {
          cache: 'no-store',
          credentials: 'include',
          headers: getAuthHeaders(),
        });
        if (!res.ok) {
          publishRealtimeStatus({ lastOk: false, mode: realtimeStatus.mode === 'sse' ? 'sse' : 'offline' });
          return false;
        }
        if (!(res.headers.get('content-type') || '').includes('json')) {
          publishRealtimeStatus({ lastOk: false, mode: realtimeStatus.mode === 'sse' ? 'sse' : 'offline' });
          return false;
        }
        const records: Record<string, unknown> = await res.json();
        publishRealtimeStatus({
          lastOk: true,
          lastSyncAt: Date.now(),
          mode: realtimeStatus.mode === 'sse' ? 'sse' : 'polling',
        });
        if (records.unchanged === true) return true;
        lastHash = res.headers.get('x-content-hash') || '';
        recordServerRevs(records.__revs);

        const incomingEntries = Object.entries(records)
          .filter((entry): entry is [string, string] => typeof entry[1] === 'string' && isSharedKey(entry[0]))
          .sort((a, b) => Number(PRIORITY_HYDRATE_KEYS.has(b[0])) - Number(PRIORITY_HYDRATE_KEYS.has(a[0])));

        let appliedCount = 0;
        for (const [key, rawValue] of incomingEntries) {
          const value = normalizeIncomingRemoteValue(key, rawValue);

          if ((inFlightWrites.get(key) || 0) > 0 || pendingDebounceTimers.has(key)) continue;
          if (failedSyncValues.has(key)) continue;
          const isForced = forceKeys?.has(key) ?? false;
          const lastWriteTs = lastLocalWriteAt.get(key) || 0;
          if (
            initialReconcileCompleted &&
            !isForced &&
            !resetHash &&
            (key === 'kh_orders_list'
              ? lastWriteTs >= fetchStartedAt
              : lastWriteTs >= fetchStartedAt - 2500)
          ) {
            continue;
          }

          applyRemoteUpdate(key, value, emitEvents);
          appliedCount += 1;
          // Ceder el hilo principal cada 5 claves al emitir eventos para evitar bloqueos en CPUs de 2 núcleos (Celeron)
          if (emitEvents && appliedCount % 5 === 0) {
            await yieldToMainThread();
          }
        }

        const requestedKeys = getScopeKeys(activeScope);
        markKeysHydrated(requestedKeys);

        // Si ya había token al iniciar y una clave solicitada en este scope aún no existe en el servidor, subirla automáticamente.
        // IMPORTANTE: solo evaluar claves incluidas en `requestedKeys` (jamás subir claves excluidas por un scope parcial como kds/login).
        if (!initialReconcileCompleted && getServerToken() && isErpAdminSurface()) {
          for (const key of requestedKeys) {
            if (key === 'kh_orders_list') continue;
            if (key === SETTINGS_KEY && settingsHasUnhydratedSensitiveFields) continue;
            if (records[key] === undefined) {
              const local = memoryMirror.get(key) ?? originalGetItemFn?.(key);
              if (local !== null && local !== undefined) {
                enqueueServerSync(key, { action: 'set', value: local });
              }
            }
          }
        }
        return true;
      } catch {
        publishRealtimeStatus({ lastOk: false, mode: realtimeStatus.mode === 'sse' ? 'sse' : 'offline' });
        return false;
      } finally {
        const wasCompleted = initialReconcileCompleted;
        initialReconcileCompleted = true;
        if (!wasCompleted && typeof window !== 'undefined') {
          window.dispatchEvent(new CustomEvent('kh:initial-reconcile-complete'));
        }
      }
    };

    const p = run().finally(() => {
      if (reconcileInFlight === p) {
        reconcileInFlight = null;
      }
    });
    reconcileInFlight = p;
    return p;
  };

  reconcileNowHandler = (forceFull = false) => reconcileFromServer(true, undefined, forceFull);

  const singleKeyInFlight = new Set<string>();
  const singleKeyPendingRerun = new Set<string>();
  const singleKeyTimers = new Map<string, number>();
  const singleKeyLastFetchedAt = new Map<string, number>();

  const getSingleKeyCooldownMs = (key: string): number => {
    if (key === 'kh_orders_list') return 800;
    if (key === 'kh_whatsapp_conversations_v1') return 2500;
    return 1500;
  };

  const executeSingleKeyFetch = async (key: string) => {
    if (!getServerToken() && !PUBLIC_READ_KEYS.has(key)) return;
    if ((inFlightWrites.get(key) || 0) > 0 || pendingDebounceTimers.has(key) || failedSyncValues.has(key)) return;
    if (key !== 'kh_orders_list' && (lastLocalWriteAt.get(key) || 0) >= Date.now() - 2500) return;

    singleKeyInFlight.add(key);
    singleKeyLastFetchedAt.set(key, Date.now());
    try {
      const res = await fetch(`/api/storage/${encodeURIComponent(key)}?t=${Date.now()}`, {
        cache: 'no-store',
        credentials: 'include',
        headers: getAuthHeaders(),
      });
      if (!res.ok) {
        await reconcileFromServer(true);
        return;
      }
      const body = await res.json();
      if (typeof body?.rev === 'number' && Number.isFinite(body.rev)) {
        serverRevisions.set(key, body.rev);
      }
      if (body && typeof body.data === 'string') {
        const nextVal = normalizeIncomingRemoteValue(key, body.data);
        applyRemoteUpdate(key, nextVal, true);
      }
    } catch {
      await reconcileFromServer(true);
    } finally {
      singleKeyInFlight.delete(key);
      if (singleKeyPendingRerun.has(key)) {
        singleKeyPendingRerun.delete(key);
        fetchSingleKeyFromServer(key);
      }
    }
  };

  const fetchSingleKeyFromServer = (key: string) => {
    if (!getServerToken() && !PUBLIC_READ_KEYS.has(key)) return;
    if (document.visibilityState !== 'visible') return;
    if ((inFlightWrites.get(key) || 0) > 0 || pendingDebounceTimers.has(key) || failedSyncValues.has(key)) return;

    // Deduplicación: si ya hay una descarga en curso para esta clave, encolar 1 sola re-lectura al terminar
    if (singleKeyInFlight.has(key)) {
      singleKeyPendingRerun.add(key);
      return;
    }

    const cooldownMs = getSingleKeyCooldownMs(key);
    const elapsed = Date.now() - (singleKeyLastFetchedAt.get(key) || 0);
    if (elapsed >= cooldownMs) {
      const existingTimer = singleKeyTimers.get(key);
      if (existingTimer !== undefined) {
        window.clearTimeout(existingTimer);
        singleKeyTimers.delete(key);
      }
      void executeSingleKeyFetch(key);
      return;
    }

    if (!singleKeyTimers.has(key)) {
      const waitMs = Math.max(150, cooldownMs - elapsed);
      const timer = window.setTimeout(() => {
        singleKeyTimers.delete(key);
        void executeSingleKeyFetch(key);
      }, waitMs);
      singleKeyTimers.set(key, timer);
    }
  };

  onServerAuthenticated = () => {
    lastHash = '';
    const now = Date.now();
    const forceKeys = new Set<string>();
    for (const k of [SETTINGS_KEY, RBAC_KEY, 'gastro_erp_hr_v1', 'gastro_erp_audit_v1']) {
      // Jamás sobrescribir claves que tienen escrituras locales recientes o pendientes por sincronizar
      const hasPendingLocal =
        (inFlightWrites.get(k) || 0) > 0 ||
        pendingDebounceTimers.has(k) ||
        failedSyncValues.has(k) ||
        now - (lastLocalWriteAt.get(k) || 0) < 10_000;
      if (!hasPendingLocal) {
        forceKeys.add(k);
      }
    }
    void (async () => {
      try {
        // Primero reintentar subir cualquier escritura local que falló por falta de token
        if (failedSyncValues.size > 0) {
          for (const [key, pendingOp] of Array.from(failedSyncValues.entries())) {
            if ((inFlightWrites.get(key) || 0) === 0) {
              enqueueServerSync(key, pendingOp);
            }
          }
        }
        const res = await fetch('/api/storage', {
          cache: 'no-store',
          credentials: 'include',
          headers: getAuthHeaders(),
        });
        const onServer: Record<string, string> =
          res.ok && (res.headers.get('content-type') || '').includes('json') ? await res.json() : {};
        if (onServer[SETTINGS_KEY] === undefined) {
          settingsHasUnhydratedSensitiveFields = false;
        }
        if (forceKeys.size > 0) {
          await reconcileFromServer(true, forceKeys);
        }
        for (const key of SERVER_SYNC_KEYS) {
          // Nunca sobreescribir pedidos con una caché local vieja al autenticar: el servidor los fusiona
          if (key === 'kh_orders_list') continue;
          const local = memoryMirror.get(key) ?? originalGetItemFn?.(key);
          if (local !== null && local !== undefined && onServer[key] === undefined) {
            enqueueServerSync(key, { action: 'set', value: local });
          }
        }
      } catch {
        // modo local
      }
    })();
  };

  // 1. Reconciliar inmediatamente con emitEvents = true para hidratar todos los módulos montados
  await reconcileFromServer(true);

  // 1b. Vaciar cola offline solo DESPUÉS de tener las revisiones vigentes del servidor (descarta mutaciones obsoletas)
  if (typeof navigator === 'undefined' || navigator.onLine) {
    void flushOfflineQueue(getAuthHeaders, CLIENT_ID, offlineFlushOptions);
  }

  // 2. Autenticar silenciosamente SOLO si estamos dentro del panel ERP y aún no hay token
  if (
    originalGetItemFn?.('gastro_erp_auth_v1') === 'authenticated' &&
    !getServerToken() &&
    isErpAdminSurface()
  ) {
    const pin = resolveAuthenticatedUserPin();
    if (pin) {
      void authenticateServer(pin);
    }
  }

  // 3. Suscripción SSE en tiempo real (/realtime/stream) para PC, Tablet, Cocina KDS, Delivery y Celulares
  let eventSource: EventSource | null = null;
  let hasOpenedOnce = false;
  let sseRetryTimer: number | null = null;
  let sseRetryDelayMs = 5000;
  let ssePhpFallbackDetected = false;
  let sseInitialFailCount = 0;

  const closeCurrentStream = () => {
    if (sseRetryTimer !== null) {
      window.clearTimeout(sseRetryTimer);
      sseRetryTimer = null;
    }
    if (eventSource) {
      try {
        eventSource.close();
      } catch {
        // ignore
      }
      eventSource = null;
    }
  };

  const scheduleSseReconnect = () => {
    if (ssePhpFallbackDetected || sseRetryTimer !== null) return;
    const delay = sseRetryDelayMs;
    sseRetryDelayMs = Math.min(30000, Math.round(sseRetryDelayMs * 1.6));
    sseRetryTimer = window.setTimeout(() => {
      sseRetryTimer = null;
      if (document.visibilityState === 'visible') {
        connectRealtimeStream();
      }
    }, delay);
  };

  const connectRealtimeStream = () => {
    if (typeof EventSource === 'undefined') return;
    closeCurrentStream();
    try {
      const streamUrl = `/realtime/stream?clientId=${encodeURIComponent(CLIENT_ID)}`;
      const es = new EventSource(streamUrl);
      eventSource = es;

      es.onerror = () => {
        if (es !== eventSource) return;
        if (es.readyState === EventSource.CLOSED || !hasOpenedOnce) {
          es.close();
          eventSource = null;
          if (!hasOpenedOnce) {
            sseInitialFailCount += 1;
            if (sseInitialFailCount >= 2) {
              // /realtime/stream no está montado en este servidor (404/Passenger): operar en modo polling sin spamear 404
              ssePhpFallbackDetected = true;
              publishRealtimeStatus({ mode: realtimeStatus.lastOk ? 'polling' : 'connecting' });
              return;
            }
          }
          publishRealtimeStatus({ mode: realtimeStatus.lastOk ? 'polling' : 'offline' });
          scheduleSseReconnect();
        }
      };

      es.onopen = () => {
        if (es !== eventSource) return;
        sseRetryDelayMs = 5000;
        if (!ssePhpFallbackDetected) {
          publishRealtimeStatus({ mode: 'sse', lastOk: true, lastSyncAt: Date.now() });
        }
        if (hasOpenedOnce) {
          lastHash = '';
          void reconcileFromServer(true);
        }
        hasOpenedOnce = true;
      };

      es.onmessage = ev => {
        if (!ev.data) return;
        try {
          const rawParsed = JSON.parse(ev.data);
          if (rawParsed?.action === 'connected') {
            if (rawParsed?.mode === 'php_fallback') {
              // Apache sirvió stream.php (sin Node SSE): cerrar SSE limpiamente y operar con latido ETag
              ssePhpFallbackDetected = true;
              closeCurrentStream();
              publishRealtimeStatus({ mode: realtimeStatus.lastOk ? 'polling' : 'connecting' });
            } else {
              ssePhpFallbackDetected = false;
              publishRealtimeStatus({ mode: 'sse', lastOk: true, lastSyncAt: Date.now() });
            }
            return;
          }
          const activeSseScope = resolveStorageScope();
          if (rawParsed?.type === 'driver_location_update' && rawParsed?.ping?.driverId) {
            if (activeSseScope === 'kds') return;
            window.dispatchEvent(
              new CustomEvent('kh-sse-driver-location', { detail: rawParsed.ping })
            );
            return;
          }
          if (rawParsed?.action === 'whatsapp_order_created' && rawParsed?.order) {
            window.dispatchEvent(
              new CustomEvent('kh-sse-whatsapp-order-created', { detail: rawParsed.order })
            );
            return;
          }
          if (rawParsed?.action === 'whatsapp_customer_created' && rawParsed?.account) {
            if (activeSseScope === 'kds') return;
            window.dispatchEvent(
              new CustomEvent('kh-sse-whatsapp-customer-created', { detail: rawParsed.account })
            );
            return;
          }
          if (rawParsed?.action === 'whatsapp_message' && rawParsed?.conversation) {
            if (activeSseScope === 'kds' || activeSseScope === 'pos') return;
            window.dispatchEvent(
              new CustomEvent('kh-sse-whatsapp-message', { detail: rawParsed.conversation })
            );
            return;
          }
          if (rawParsed?.action === 'whatsapp_status' && rawParsed?.messageId) {
            if (activeSseScope === 'kds' || activeSseScope === 'pos') return;
            window.dispatchEvent(
              new CustomEvent('kh-sse-whatsapp-status', { detail: rawParsed })
            );
            return;
          }
          if (rawParsed?.action === 'whatsapp_account_alert') {
            if (activeSseScope === 'kds' || activeSseScope === 'pos') return;
            window.dispatchEvent(
              new CustomEvent('kh-sse-whatsapp-alert', { detail: rawParsed })
            );
            return;
          }
          if (rawParsed?.action === 'whatsapp_octuvia_event') {
            if (activeSseScope === 'kds' || activeSseScope === 'pos') return;
            window.dispatchEvent(
              new CustomEvent('kh-sse-whatsapp-octuvia-event', { detail: rawParsed })
            );
            return;
          }
          const msg: StorageSsePayload = rawParsed;
          if (!msg.key || !isSharedKey(msg.key) || msg.senderId === CLIENT_ID) return;
          // Ignorar claves fuera del alcance de terminales KDS/POS para evitar descargas y re-renders innecesarios en Celeron
          if (activeSseScope === 'kds' && !KDS_SCOPE_KEYS.has(msg.key)) return;
          if (activeSseScope === 'pos' && !POS_SCOPE_KEYS.has(msg.key)) return;

          if (msg.action === 'remove') {
            lastHash = '';
            applyRemoteUpdate(msg.key, null, true);
            return;
          }

          if (msg.action === 'set') {
            if (typeof msg.value === 'string') {
              lastHash = '';
              applyRemoteUpdate(msg.key, msg.value, true);
            } else {
              // Tanto si `large: true` viene explícito como si solo se envió `{ action: 'set', key }`
              void fetchSingleKeyFromServer(msg.key);
            }
          }
        } catch {
          // Ignorar tramas no JSON
        }
      };
    } catch {
      // El latido ligero ETag cubre cualquier entorno sin EventSource
      publishRealtimeStatus({ mode: realtimeStatus.lastOk ? 'polling' : 'offline' });
    }
  };

  reconnectStreamHandler = () => {
    if (!isOperationalRealtimeSurface()) return;
    ssePhpFallbackDetected = false;
    sseRetryDelayMs = 5000;
    hasOpenedOnce = false;
    lastHash = '';
    connectRealtimeStream();
  };

  // Solo las pantallas operativas (ERP, POS, KDS, Kiosco, Delivery) abren canal SSE persistente.
  // Los clientes en /carta y tienda pública no consumen conexiones SSE ni sufren tormentas por cada pedido.
  if (isOperationalRealtimeSurface()) {
    connectRealtimeStream();
  }

  const getDesiredPollIntervalMs = (): number => {
    if (isOperationalRealtimeSurface()) {
      // Con SSE activo, un latido de respaldo cada 20s es suficiente; sin SSE, 5s.
      return realtimeStatus.mode === 'sse' ? 20_000 : 5_000;
    }
    // En Tienda pública y /carta: revalidación ligera vía ETag cada 45s (solo si la pestaña está visible)
    // para que cambios de radio de delivery, tarifas o precios lleguen solos sin que el cliente limpie caché.
    if (isWebviewCartaSurface()) {
      return hasActiveDeviceOrders() ? 20_000 : 45_000;
    }
    return hasActiveDeviceOrders() ? 15_000 : 45_000;
  };

  const maybeReconcileOnForeground = () => {
    const minGapMs = isOperationalRealtimeSurface()
      ? 2_500
      : hasActiveDeviceOrders()
      ? 12_000
      : 15_000; // Tienda/Carta sin pedido activo: revalidar rápido (15s) al volver a la pestaña/app
    if (Date.now() - lastReconcileAt < minGapMs) return;
    void reconcileFromServer(true);
  };

  // 4. Reconciliación inteligente solo cuando la pestaña está visible y respetando el intervalo por tipo de vista
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') {
      maybeReconcileOnForeground();
      if (
        isOperationalRealtimeSurface() &&
        !ssePhpFallbackDetected &&
        (!eventSource || eventSource.readyState === EventSource.CLOSED)
      ) {
        connectRealtimeStream();
      }
    }
  });

  window.addEventListener('focus', () => {
    if (document.visibilityState === 'visible') {
      maybeReconcileOnForeground();
    }
  });

  window.setInterval(() => {
    if (document.visibilityState !== 'visible') return;
    if (Date.now() - lastReconcileAt < getDesiredPollIntervalMs()) return;
    void reconcileFromServer(true);
  }, 5000);
}

export interface ArchiveOrdersResult {
  success: boolean;
  archivedCount: number;
  remainingCount: number;
  error?: string;
}

/**
 * Archiva pedidos cerrados/cancelados con más de `retentionDays` días desde `kh_orders_list`
 * hacia las tablas relacionales `orders` + `order_items` en MySQL para mantener ligero `kv_storage`.
 */
export async function archiveOldOrdersOnServer(
  retentionDays = 45,
  maxClosedKeep = 500
): Promise<ArchiveOrdersResult> {
  try {
    const res = await fetch('/api/storage?action=archive_orders', {
      method: 'POST',
      credentials: 'include',
      headers: {
        'Content-Type': 'application/json',
        ...getAuthHeaders(),
      },
      body: JSON.stringify({ retentionDays, maxClosedKeep }),
    });
    const body = await res.json().catch(() => ({}));
    if (!res.ok || !body?.success) {
      return {
        success: false,
        archivedCount: 0,
        remainingCount: 0,
        error: typeof body?.error === 'string' ? body.error : `HTTP ${res.status}`,
      };
    }
    if (body.archivedCount > 0 && reconcileNowHandler) {
      void reconcileNowHandler(true);
    }
    return {
      success: true,
      archivedCount: Number(body.archivedCount || 0),
      remainingCount: Number(body.remainingCount || 0),
    };
  } catch (err) {
    return {
      success: false,
      archivedCount: 0,
      remainingCount: 0,
      error: err instanceof Error ? err.message : 'Error de red',
    };
  }
}
