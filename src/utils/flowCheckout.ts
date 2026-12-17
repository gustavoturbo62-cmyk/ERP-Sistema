import { FlowGatewayConfig } from '../types/settings';

export function resolveFlowApiKey(config?: FlowGatewayConfig): string {
  if (!config) return '';
  if (config.environment === 'live') {
    return (config.liveApiKey || config.apiKey || '').trim();
  }
  return (config.testApiKey || config.apiKey || '').trim();
}

export function resolveFlowSecretKey(config?: FlowGatewayConfig): string {
  if (!config) return '';
  if (config.environment === 'live') {
    return (config.liveSecretKey || config.secretKey || '').trim();
  }
  return (config.testSecretKey || config.secretKey || '').trim();
}

export interface CreateFlowPaymentParams {
  config?: FlowGatewayConfig;
  orderId: string;
  orderNumber: string;
  total: number;
  customerEmail?: string;
  backUrlBase?: string;
}

export interface CreateFlowPaymentResult {
  ok: boolean;
  token?: string;
  flowOrder?: string;
  checkoutUrl?: string;
  environment?: 'test' | 'live';
  errorMessage?: string;
}

export interface VerifyFlowPaymentResult {
  ok: boolean;
  status?: 'paid' | 'pending' | 'rejected';
  flowOrder?: string;
  reference?: string;
  media?: string;
  orderId?: string;
  order?: any;
  errorMessage?: string;
}

export interface FlowReturnParams {
  isReturn: boolean;
  status: string;
  token: string;
  orderId: string;
  reference: string;
}

async function postFlowJsonWithFallback(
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
    if (!ct.includes('application/json')) return null;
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
    data: { error: 'No se pudo conectar con el servidor de pagos de Flow.' },
  };
}

/**
 * Crea una orden de pago en Flow Perú (soporta Yape One Shot sin código OTP, Plin QR y Tarjetas).
 */
export async function createFlowPayment(
  params: CreateFlowPaymentParams
): Promise<CreateFlowPaymentResult> {
  const backUrlBase =
    params.backUrlBase ||
    (typeof window !== 'undefined'
      ? `${window.location.origin}${window.location.pathname}`
      : '');

  const res = await postFlowJsonWithFallback(
    '/api/flow-pay.php?action=create_payment',
    '/api/flow/create-payment',
    {
      orderId: params.orderId,
      orderNumber: params.orderNumber,
      total: Number(params.total.toFixed(2)),
      customerEmail: params.customerEmail || '',
      backUrlBase,
      environment: params.config?.environment || 'test',
      currency: params.config?.currency || 'PEN',
      paymentMethodId: params.config?.paymentMethodId || 9,
      webhookUrl: params.config?.webhookUrl || '',
      // Solo se usa en entorno local Node si no está en process.env; en PHP se lee directo de MySQL
      apiKey: resolveFlowApiKey(params.config),
      secretKey: resolveFlowSecretKey(params.config),
    }
  );

  if (!res.ok || !res.data?.ok || !res.data?.checkoutUrl) {
    return {
      ok: false,
      errorMessage:
        res.data?.error ||
        'No se pudo abrir la pasarela Flow. Verifica tu API Key y Secret Key.',
    };
  }

  return {
    ok: true,
    token: res.data.token,
    flowOrder: res.data.flowOrder,
    checkoutUrl: res.data.checkoutUrl,
    environment: res.data.environment,
  };
}

/**
 * Verifica el estado real de un pago de Flow por token (/payment/getStatus).
 */
export async function verifyFlowPayment(params: {
  config?: FlowGatewayConfig;
  token: string;
  orderId?: string;
}): Promise<VerifyFlowPaymentResult> {
  const res = await postFlowJsonWithFallback(
    '/api/flow-pay.php?action=verify_payment',
    '/api/flow/verify-payment',
    {
      token: params.token,
      orderId: params.orderId || '',
      environment: params.config?.environment || 'test',
      apiKey: resolveFlowApiKey(params.config),
      secretKey: resolveFlowSecretKey(params.config),
    }
  );

  if (!res.data || (res.status === 0 && !res.ok)) {
    return {
      ok: false,
      errorMessage: res.data?.error || 'Error al verificar el pago con Flow.',
    };
  }

  return {
    ok: Boolean(res.data.ok),
    status: res.data.status,
    flowOrder: res.data.flowOrder,
    reference: res.data.reference,
    media: res.data.media,
    orderId: res.data.orderId,
    order: res.data.order,
    errorMessage: res.data.ok ? undefined : res.data.error || 'El pago en Flow no fue aprobado.',
  };
}

/**
 * Prueba la conexión con Flow (valida API Key + firma HMAC-SHA256).
 */
export async function testFlowConnection(params: {
  apiKey: string;
  secretKey: string;
  environment: 'test' | 'live';
  authToken?: string;
}): Promise<{ ok: boolean; message?: string; errorMessage?: string }> {
  const headers: Record<string, string> = {};
  if (params.authToken) {
    headers.Authorization = `Bearer ${params.authToken}`;
  }
  const res = await postFlowJsonWithFallback(
    '/api/flow-pay.php?action=test_connection',
    '/api/flow/test-connection',
    {
      apiKey: params.apiKey,
      secretKey: params.secretKey,
      environment: params.environment,
    },
    headers
  );

  if (!res.ok || !res.data?.ok) {
    return {
      ok: false,
      errorMessage: res.data?.error || 'No se pudo autenticar con Flow. Revisa tus llaves.',
    };
  }

  return {
    ok: true,
    message: res.data.message || 'Conexión exitosa con Flow.',
  };
}

/**
 * Lee los parámetros de retorno enviados por el puente /api/flow-pay.php?return=1.
 */
export function readFlowReturnParams(): FlowReturnParams {
  if (typeof window === 'undefined') {
    return { isReturn: false, status: '', token: '', orderId: '', reference: '' };
  }
  const sp = new URLSearchParams(window.location.search);
  const isReturn = sp.get('flow_return') === '1';
  const status = (sp.get('flow_status') || '').toLowerCase();
  const token = (sp.get('flow_token') || '').trim();
  const orderId = (sp.get('flow_order') || '').trim();
  const reference = (sp.get('flow_ref') || '').trim();
  return { isReturn, status, token, orderId, reference };
}

/**
 * Limpia los parámetros de retorno de Flow de la URL sin recargar la página.
 */
export function clearFlowReturnParams(): void {
  if (typeof window === 'undefined') return;
  try {
    const url = new URL(window.location.href);
    ['flow_return', 'flow_status', 'flow_token', 'flow_order', 'flow_ref'].forEach((k) =>
      url.searchParams.delete(k)
    );
    window.history.replaceState({}, document.title, url.pathname + url.search + url.hash);
  } catch {
    // noop
  }
}
