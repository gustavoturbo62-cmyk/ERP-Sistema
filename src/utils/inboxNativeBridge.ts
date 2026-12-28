import { registerPlugin } from '@capacitor/core';
import { getConfiguredServerUrl, isNativeCapacitor } from './serverUrl';
import { getServerToken } from './diskPersistence';

export type NativeRealtimeRoleScope = 'superadmin' | 'inbox' | 'pos' | 'kds' | 'delivery' | 'all';

interface InboxNativePluginInterface {
  startRealtimeService(options: {
    serverUrl: string;
    authToken: string;
    clientId: string;
    roleScope?: NativeRealtimeRoleScope;
    userId?: string;
    branchId?: string;
    brandName?: string;
    faviconUrl?: string;
    faviconBase64?: string;
  }): Promise<{ started: boolean }>;
  stopRealtimeService(): Promise<{ stopped: boolean }>;
  getPendingConversationId(): Promise<{ conversationId: string | null }>;
  getPendingTarget(): Promise<{ target: string | null }>;
  setSystemBarsTheme(options: { isDark: boolean }): Promise<{ updated: boolean }>;
  startDriverLocationService(options: {
    serverUrl: string;
    authToken: string;
    driverId: string;
    driverName: string;
    tenantId: string;
    status: string;
    activeOrderId?: string;
    brandName?: string;
    faviconBase64?: string;
    silentUpdate?: boolean;
  }): Promise<{ started: boolean; hasLocationPermission?: boolean }>;
  stopDriverLocationService(): Promise<{ stopped: boolean }>;
}

const InboxNative = registerPlugin<InboxNativePluginInterface>('InboxNative');

function getClientId(): string {
  try {
    const existing = window.localStorage.getItem('kh_realtime_client_id');
    if (existing) return existing;
    const generated = `android_${Math.random().toString(36).slice(2, 10)}`;
    window.localStorage.setItem('kh_realtime_client_id', generated);
    return generated;
  } catch {
    return 'android_inbox';
  }
}

/**
 * Convierte cualquier favicon (incluso SVG o data URL) en un PNG 128x128 base64
 * para que Android BitmapFactory lo muestre nítido en el LargeIcon de cada notificación.
 */
async function rasterizeFaviconToPngBase64(srcUrl: string): Promise<string> {
  if (!srcUrl || typeof document === 'undefined') return '';
  return new Promise<string>((resolve) => {
    let settled = false;
    const finish = (val: string) => {
      if (settled) return;
      settled = true;
      resolve(val);
    };
    const timer = window.setTimeout(() => finish(''), 3500);
    try {
      const img = new Image();
      img.crossOrigin = 'anonymous';
      img.onload = () => {
        window.clearTimeout(timer);
        try {
          const canvas = document.createElement('canvas');
          canvas.width = 128;
          canvas.height = 128;
          const ctx = canvas.getContext('2d');
          if (!ctx) {
            finish('');
            return;
          }
          ctx.drawImage(img, 0, 0, 128, 128);
          finish(canvas.toDataURL('image/png'));
        } catch {
          finish('');
        }
      };
      img.onerror = () => {
        window.clearTimeout(timer);
        finish('');
      };
      img.src = srcUrl;
    } catch {
      window.clearTimeout(timer);
      finish('');
    }
  });
}

export async function startNativeInboxRealtime(options?: {
  roleScope?: NativeRealtimeRoleScope;
  userId?: string;
  branchId?: string;
  brandName?: string;
  faviconUrl?: string;
}): Promise<void> {
  if (!isNativeCapacitor()) return;
  const serverUrl = getConfiguredServerUrl();
  const authToken = getServerToken();
  if (!serverUrl || !authToken) return;

  const cleanBase = serverUrl.replace(/\/+$/, '');
  const resolvedFaviconUrl =
    (options?.faviconUrl && options.faviconUrl.trim()) || `${cleanBase}/api/favicon.php`;

  let faviconBase64 = '';
  try {
    faviconBase64 = await rasterizeFaviconToPngBase64(resolvedFaviconUrl);
  } catch {
    faviconBase64 = '';
  }

  try {
    await InboxNative.startRealtimeService({
      serverUrl,
      authToken,
      clientId: getClientId(),
      roleScope: options?.roleScope || 'all',
      userId: options?.userId || '',
      branchId: options?.branchId || 'all',
      brandName: options?.brandName || 'QuipuERP',
      faviconUrl: resolvedFaviconUrl,
      faviconBase64,
    });
  } catch {
    // ignore on web or unsupported environment
  }
}

export async function stopNativeInboxRealtime(): Promise<void> {
  if (!isNativeCapacitor()) return;
  try {
    await InboxNative.stopRealtimeService();
  } catch {
    // ignore
  }
}

export async function consumePendingNativeConversation(): Promise<void> {
  if (!isNativeCapacitor()) return;
  try {
    const res = await InboxNative.getPendingConversationId();
    if (res?.conversationId) {
      window.setTimeout(() => {
        window.dispatchEvent(
          new CustomEvent('kh-open-conversation', { detail: res.conversationId })
        );
      }, 250);
    }
    const targetRes = await InboxNative.getPendingTarget();
    if (targetRes?.target) {
      window.setTimeout(() => {
        window.dispatchEvent(
          new CustomEvent('kh-open-notification-target', { detail: targetRes.target })
        );
      }, 250);
    }
  } catch {
    // ignore
  }
}

export async function syncNativeSystemBars(isDark: boolean): Promise<void> {
  if (!isNativeCapacitor()) return;
  try {
    await InboxNative.setSystemBarsTheme({ isDark });
  } catch {
    // ignore on web or unsupported environment
  }
}

export async function startNativeDriverLocation(params: {
  driverId: string;
  driverName: string;
  tenantId: string;
  status: string;
  activeOrderId?: string;
  brandName?: string;
  faviconUrl?: string;
  silentUpdate?: boolean;
}): Promise<void> {
  if (!isNativeCapacitor()) return;
  const serverUrl = getConfiguredServerUrl();
  const authToken = getServerToken() || '';
  const cleanBase = (serverUrl || '').replace(/\/+$/, '');
  const resolvedFaviconUrl =
    (params.faviconUrl && params.faviconUrl.trim()) ||
    (cleanBase ? `${cleanBase}/api/favicon.php` : '');

  let faviconBase64 = '';
  if (resolvedFaviconUrl) {
    try {
      faviconBase64 = await rasterizeFaviconToPngBase64(resolvedFaviconUrl);
    } catch {
      faviconBase64 = '';
    }
  }

  try {
    await InboxNative.startDriverLocationService({
      serverUrl: serverUrl || '',
      authToken,
      driverId: params.driverId,
      driverName: params.driverName,
      tenantId: params.tenantId,
      status: params.status,
      activeOrderId: params.activeOrderId || '',
      brandName: params.brandName || 'QuipuERP',
      faviconBase64,
      silentUpdate: Boolean(params.silentUpdate),
    });
  } catch {
    // ignore on web or unsupported environment
  }
}

export async function stopNativeDriverLocation(): Promise<void> {
  if (!isNativeCapacitor()) return;
  try {
    await InboxNative.stopDriverLocationService();
  } catch {
    // ignore
  }
}
