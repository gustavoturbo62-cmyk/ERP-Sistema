/**
 * Gestión centralizada de la ruta de acceso al panel ERP (configurable desde Configuración),
 * aislamiento por subdominio dedicado y verificación segura sin exponer rutas ocultas.
 */

export interface AdminAccessRouteConfig {
  adminPath: string;
  blockDefaultAdminPath: boolean;
  adminSubdomain: string;
  restrictAdminToSubdomain: boolean;
  requireAdminTotp: boolean;
  loginMaxAttempts: number;
  loginLockoutMinutes: number;
  cloudflareAccessEnabled: boolean;
  cloudflareAccessTeamDomain: string;
}

export const DEFAULT_SECURITY_CONFIG: AdminAccessRouteConfig = {
  adminPath: '/admin',
  blockDefaultAdminPath: false,
  adminSubdomain: '',
  restrictAdminToSubdomain: false,
  requireAdminTotp: false,
  loginMaxAttempts: 5,
  loginLockoutMinutes: 15,
  cloudflareAccessEnabled: false,
  cloudflareAccessTeamDomain: '',
};

const ROUTE_CACHE_KEY = 'kh_admin_route_cache_v1';

const RESERVED_PREFIXES = [
  '/api',
  '/assets',
  '/producto',
  '/p',
  '/trabaja',
  '/reservas',
  '/pagar',
  '/kiosk',
  '/inbox',
  '/install',
  '/webview',
  '/realtime',
  '/uploads',
];

export function normalizeAdminPath(raw?: string): string {
  const cleaned = String(raw || '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9/_-]/g, '');
  const withSlash = '/' + cleaned.replace(/^\/+|\/+$/g, '');
  if (withSlash === '/' || withSlash.length < 2) {
    return '/admin';
  }
  for (const prefix of RESERVED_PREFIXES) {
    if (withSlash === prefix || withSlash.startsWith(`${prefix}/`)) {
      return '/admin';
    }
  }
  return withSlash;
}

export function normalizeSubdomainHost(raw?: string): string {
  return String(raw || '')
    .trim()
    .toLowerCase()
    .replace(/^https?:\/\//, '')
    .replace(/\/.*$/, '')
    .replace(/:\d+$/, '');
}

export function readCachedAdminRouteConfig(): Partial<AdminAccessRouteConfig> {
  if (typeof window === 'undefined') return {};
  try {
    const rawCache = localStorage.getItem(ROUTE_CACHE_KEY);
    if (rawCache) {
      const parsed = JSON.parse(rawCache);
      if (parsed && typeof parsed === 'object') {
        return parsed as Partial<AdminAccessRouteConfig>;
      }
    }
    // Fallback: leer directamente de gastro_erp_settings_v3 si ya está hidratado
    const rawSettings = localStorage.getItem('gastro_erp_settings_v3');
    if (rawSettings) {
      const parsed = JSON.parse(rawSettings);
      const sec = parsed?.customization?.securityConfig;
      if (sec && typeof sec === 'object') {
        return sec as Partial<AdminAccessRouteConfig>;
      }
    }
  } catch {
    // ignore storage errors
  }
  return {};
}

export function cacheAdminRouteConfig(cfg: Partial<AdminAccessRouteConfig>): void {
  if (typeof window === 'undefined') return;
  try {
    const merged: Partial<AdminAccessRouteConfig> = {
      adminPath: normalizeAdminPath(cfg.adminPath),
      blockDefaultAdminPath: Boolean(cfg.blockDefaultAdminPath),
      adminSubdomain: normalizeSubdomainHost(cfg.adminSubdomain),
      restrictAdminToSubdomain: Boolean(cfg.restrictAdminToSubdomain),
      requireAdminTotp: Boolean(cfg.requireAdminTotp),
      cloudflareAccessEnabled: Boolean(cfg.cloudflareAccessEnabled),
    };
    localStorage.setItem(ROUTE_CACHE_KEY, JSON.stringify(merged));
  } catch {
    // ignore storage errors
  }
}

export function getConfiguredAdminPath(): string {
  const cached = readCachedAdminRouteConfig();
  return normalizeAdminPath(cached.adminPath || '/admin');
}

export function getConfiguredAdminSubdomain(): string {
  const cached = readCachedAdminRouteConfig();
  return normalizeSubdomainHost(cached.adminSubdomain || '');
}

export function getAdminEntryUrl(): string {
  const subdomain = getConfiguredAdminSubdomain();
  const path = getConfiguredAdminPath();
  if (typeof window !== 'undefined' && subdomain) {
    const currentHost = normalizeSubdomainHost(window.location.hostname);
    if (currentHost === subdomain) {
      return '/';
    }
    return `${window.location.protocol}//${subdomain}/`;
  }
  return path;
}

export function matchesConfiguredAdminLocation(
  pathname?: string,
  hash?: string,
  hostname?: string
): boolean {
  if (typeof window === 'undefined') return false;
  const rawPath = (pathname ?? window.location.pathname ?? '/').toLowerCase();
  const normalizedPath = rawPath.replace(/\/+$/, '') || '/';
  const rawHash = (hash ?? window.location.hash ?? '').toLowerCase();
  const host = normalizeSubdomainHost(hostname ?? window.location.hostname ?? '');

  const cached = readCachedAdminRouteConfig();
  const configuredPath = normalizeAdminPath(cached.adminPath || '/admin');
  const configuredSubdomain = normalizeSubdomainHost(cached.adminSubdomain || '');
  const blockDefaultAdmin = Boolean(cached.blockDefaultAdminPath) && configuredPath !== '/admin';
  const restrictToSubdomain = Boolean(cached.restrictAdminToSubdomain) && configuredSubdomain !== '';

  if (configuredSubdomain && host === configuredSubdomain) {
    return true;
  }

  if (restrictToSubdomain) {
    return false;
  }

  if (normalizedPath === configuredPath || normalizedPath.startsWith(`${configuredPath}/`)) {
    return true;
  }

  if (!blockDefaultAdmin) {
    if (
      normalizedPath === '/admin' ||
      normalizedPath.startsWith('/admin/') ||
      rawHash.startsWith('#admin')
    ) {
      return true;
    }
  }

  return false;
}

export interface ServerRouteCheckResult {
  checked: boolean;
  isAdminRoute: boolean;
  isAdminSubdomain: boolean;
  restrictAdminToSubdomain: boolean;
  requireAdminTotp: boolean;
  cloudflareAccessEnabled: boolean;
}

/**
 * Consulta al servidor si la ruta/host actual corresponde al panel ERP configurado,
 * sin revelar jamás cuál es la ruta secreta.
 */
export async function checkAdminRouteWithServer(
  pathname: string,
  hostname: string
): Promise<ServerRouteCheckResult> {
  try {
    const qs = new URLSearchParams({
      action: 'check-route',
      path: pathname || '/',
      host: hostname || '',
    });
    const res = await fetch(`/api/auth.php?${qs.toString()}`, {
      method: 'GET',
      cache: 'no-store',
      credentials: 'include',
    });
    if (!res.ok || !(res.headers.get('content-type') || '').includes('json')) {
      return {
        checked: false,
        isAdminRoute: false,
        isAdminSubdomain: false,
        restrictAdminToSubdomain: false,
        requireAdminTotp: false,
        cloudflareAccessEnabled: false,
      };
    }
    const body = await res.json();
    if (!body || body.success !== true) {
      return {
        checked: false,
        isAdminRoute: false,
        isAdminSubdomain: false,
        restrictAdminToSubdomain: false,
        requireAdminTotp: false,
        cloudflareAccessEnabled: false,
      };
    }
    return {
      checked: true,
      isAdminRoute: Boolean(body.isAdminRoute),
      isAdminSubdomain: Boolean(body.isAdminSubdomain),
      restrictAdminToSubdomain: Boolean(body.restrictAdminToSubdomain),
      requireAdminTotp: Boolean(body.requireAdminTotp),
      cloudflareAccessEnabled: Boolean(body.cloudflareAccessEnabled),
    };
  } catch {
    return {
      checked: false,
      isAdminRoute: false,
      isAdminSubdomain: false,
      restrictAdminToSubdomain: false,
      requireAdminTotp: false,
      cloudflareAccessEnabled: false,
    };
  }
}
