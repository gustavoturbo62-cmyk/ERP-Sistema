import { MercadoPagoGatewayConfig } from '../types/settings';

export function resolveMercadoPagoPublicKey(config?: MercadoPagoGatewayConfig): string {
  if (!config) return '';
  if (config.environment === 'live') {
    return (config.livePublicKey || config.publicKey || '').trim();
  }
  return (config.testPublicKey || config.publicKey || '').trim();
}

export function resolveMercadoPagoAccessToken(config?: MercadoPagoGatewayConfig): string {
  if (!config) return '';
  if (config.environment === 'live') {
    return (config.liveAccessToken || config.accessToken || '').trim();
  }
  return (config.testAccessToken || config.accessToken || '').trim();
}

export function isMercadoPagoConfigured(config?: MercadoPagoGatewayConfig): boolean {
  if (!config?.enabled) return false;
  return Boolean(resolveMercadoPagoAccessToken(config) || resolveMercadoPagoPublicKey(config));
}

export interface MercadoPagoPreferenceItem {
  title: string;
  quantity: number;
  unitPrice: number;
}

export interface CreateMercadoPagoPreferenceParams {
  config?: MercadoPagoGatewayConfig;
  orderId: string;
  orderNumber: string;
  tenantId?: string;
  total: number;
  items: MercadoPagoPreferenceItem[];
  customerName?: string;
  customerEmail?: string;
  customerPhone?: string;
  backUrlBase?: string;
}

export interface CreateMercadoPagoPreferenceResult {
  ok: boolean;
  preferenceId?: string;
  checkoutUrl?: string;
  initPoint?: string;
  sandboxInitPoint?: string;
  environment?: 'test' | 'live';
  errorMessage?: string;
}

export interface VerifyMercadoPagoPaymentResult {
  ok: boolean;
  status?: string;
  statusDetail?: string;
  paymentId?: string;
  reference?: string;
  paymentMethodId?: string;
  orderId?: string;
  order?: any;
  errorMessage?: string;
}

export interface MercadoPagoReturnParams {
  isReturn: boolean;
  status: string;
  paymentId: string;
  orderId: string;
  preferenceId: string;
}

async function postJsonWithFallback(
  primaryUrl: string,
  fallbackUrl: string,
  body: Record<string, any>,
  extraHeaders?: Record<string, string>
): Promise<{ ok: boolean; status: number; data: any }> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...(extraHeaders || {}),
  };
  const tryFetch = async (url: string) => {
    const res = await fetch(url, {
      method: 'POST',
      headers,
      body: JSON.stringify(body),
    });
    const ct = res.headers.get('content-type') || '';
    if (!ct.includes('application/json')) {
      return null;
    }
    const data = await res.json();
    return { ok: res.ok, status: res.status, data };
  };

  try {
    const first = await tryFetch(primaryUrl);
    if (first) return first;
  } catch {
    // fallback to Node endpoint
  }

  try {
    const second = await tryFetch(fallbackUrl);
    if (second) return second;
  } catch {
    // both failed
  }

  return {
    ok: false,
    status: 0,
    data: { error: 'No se pudo conectar con el servidor de pagos de Mercado Pago.' },
  };
}

/**
 * Crea una preferencia oficial de Mercado Pago Checkout Pro (soporta Yape + Tarjetas en Perú)
 * y devuelve la URL de redirección (init_point / sandbox_init_point).
 */
export async function createMercadoPagoPreference(
  params: CreateMercadoPagoPreferenceParams
): Promise<CreateMercadoPagoPreferenceResult> {
  const primaryEndpoint =
    params.config?.backendPreferenceEndpoint?.trim() ||
    '/api/mercadopago-pay.php?action=create_preference';
  const fallbackEndpoint = '/api/mercadopago/create-preference';

  const backUrlBase =
    params.backUrlBase ||
    (typeof window !== 'undefined'
      ? `${window.location.origin}${window.location.pathname}`
      : '');

  const payload = {
    orderId: params.orderId,
    orderNumber: params.orderNumber,
    tenantId: params.tenantId || '',
    total: Number(params.total.toFixed(2)),
    items: params.items,
    customerName: params.customerName || '',
    customerEmail: params.customerEmail || '',
    customerPhone: params.customerPhone || '',
    backUrlBase,
    environment: params.config?.environment || 'test',
    binaryMode: params.config?.binaryMode !== false,
    autoReturn: params.config?.autoReturn !== false,
    webhookUrl: params.config?.webhookUrl || '',
    // Solo se usa en entorno local Node si no está en process.env; en PHP se lee directo de MySQL
    accessToken: resolveMercadoPagoAccessToken(params.config),
  };

  const res = await postJsonWithFallback(primaryEndpoint, fallbackEndpoint, payload);
  if (!res.ok || !res.data?.ok || !res.data?.checkoutUrl) {
    return {
      ok: false,
      errorMessage:
        res.data?.error ||
        'No se pudo iniciar Mercado Pago Checkout Pro. Verifica tu Access Token.',
    };
  }

  return {
    ok: true,
    preferenceId: res.data.preferenceId,
    checkoutUrl: res.data.checkoutUrl,
    initPoint: res.data.initPoint,
    sandboxInitPoint: res.data.sandboxInitPoint,
    environment: res.data.environment,
  };
}

/**
 * Verifica el estado real de un pago en Mercado Pago al retornar de Checkout Pro.
 */
export async function verifyMercadoPagoPayment(params: {
  config?: MercadoPagoGatewayConfig;
  paymentId: string;
  orderId?: string;
  orderNumber?: string;
}): Promise<VerifyMercadoPagoPaymentResult> {
  const primaryEndpoint =
    params.config?.backendVerifyEndpoint?.trim() ||
    '/api/mercadopago-pay.php?action=verify_payment';
  const fallbackEndpoint = '/api/mercadopago/verify-payment';

  const res = await postJsonWithFallback(primaryEndpoint, fallbackEndpoint, {
    paymentId: params.paymentId,
    orderId: params.orderId || '',
    orderNumber: params.orderNumber || '',
    accessToken: resolveMercadoPagoAccessToken(params.config),
  });

  if (!res.data || (res.status === 0 && !res.ok)) {
    return {
      ok: false,
      errorMessage: res.data?.error || 'Error al verificar el pago con Mercado Pago.',
    };
  }

  return {
    ok: Boolean(res.data.ok),
    status: res.data.status,
    statusDetail: res.data.statusDetail,
    paymentId: res.data.paymentId,
    reference: res.data.reference,
    paymentMethodId: res.data.paymentMethodId,
    orderId: res.data.orderId,
    order: res.data.order,
    errorMessage: res.data.ok ? undefined : res.data.error || `Estado del pago: ${res.data.status || 'pendiente'}`,
  };
}

/**
 * Prueba la conexión con Mercado Pago (/users/me) y verifica si la cuenta es Perú (MPE - Yape).
 */
export async function testMercadoPagoConnection(params: {
  accessToken: string;
  authToken?: string;
}): Promise<{
  ok: boolean;
  nickname?: string;
  email?: string;
  siteId?: string;
  yapeSupported?: boolean;
  errorMessage?: string;
}> {
  const headers: Record<string, string> = {};
  if (params.authToken) {
    headers.Authorization = `Bearer ${params.authToken}`;
  }
  const res = await postJsonWithFallback(
    '/api/mercadopago-pay.php?action=test_connection',
    '/api/mercadopago/test-connection',
    { accessToken: params.accessToken },
    headers
  );

  if (!res.ok || !res.data?.ok) {
    return {
      ok: false,
      errorMessage: res.data?.error || 'No se pudo validar el Access Token con Mercado Pago.',
    };
  }

  return {
    ok: true,
    nickname: res.data.nickname,
    email: res.data.email,
    siteId: res.data.siteId,
    yapeSupported: Boolean(res.data.yapeSupported),
  };
}

/**
 * Lee los parámetros de retorno enviados por Mercado Pago Checkout Pro en la URL.
 */
export function readMercadoPagoReturnParams(): MercadoPagoReturnParams {
  if (typeof window === 'undefined') {
    return { isReturn: false, status: '', paymentId: '', orderId: '', preferenceId: '' };
  }
  const sp = new URLSearchParams(window.location.search);
  const isReturn = sp.get('mp_return') === '1' || sp.has('collection_status') || sp.has('payment_id');
  const status = (sp.get('status') || sp.get('collection_status') || sp.get('mp_status') || '').toLowerCase();
  const paymentId = (sp.get('payment_id') || sp.get('collection_id') || '').trim();
  const orderId = (sp.get('external_reference') || sp.get('mp_order') || '').trim();
  const preferenceId = (sp.get('preference_id') || '').trim();
  return { isReturn, status, paymentId, orderId, preferenceId };
}

/**
 * Limpia los query params de Mercado Pago de la barra de direcciones sin recargar la página.
 */
export function clearMercadoPagoReturnParams(): void {
  if (typeof window === 'undefined') return;
  try {
    const url = new URL(window.location.href);
    [
      'mp_return',
      'mp_status',
      'mp_order',
      'collection_id',
      'collection_status',
      'payment_id',
      'status',
      'external_reference',
      'payment_type',
      'merchant_order_id',
      'preference_id',
      'site_id',
      'processing_mode',
      'merchant_account_id',
    ].forEach((k) => url.searchParams.delete(k));
    window.history.replaceState({}, document.title, url.pathname + url.search + url.hash);
  } catch {
    // ignore
  }
}
