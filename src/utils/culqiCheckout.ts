import { BranchShippingScope, CulqiGatewayConfig, DeliveryTariffConfig } from '../types/settings';

declare global {
  interface Window {
    Culqi?: {
      publicKey: string;
      settings: (cfg: {
        title: string;
        currency: 'PEN';
        amount: number;
        order?: string;
      }) => void;
      options: (opts: {
        lang?: 'auto' | 'es' | 'en';
        installments?: boolean;
        paymentMethods?: {
          tarjeta?: boolean;
          yape?: boolean;
          billetera?: boolean;
          bancaMovil?: boolean;
          agente?: boolean;
          cuotealo?: boolean;
        };
        style?: {
          logo?: string;
          bannerColor?: string;
          buttonBackground?: string;
          menuColor?: string;
          linksColor?: string;
          buttonText?: string;
          buttonTextColor?: string;
          priceColor?: string;
        };
      }) => void;
      open: () => void;
      close: () => void;
      token?: { id: string; email?: string; type?: string };
      order?: { id: string; payment_code?: string; qr?: string };
      error?: { user_message?: string; merchant_message?: string };
    };
    culqi?: () => void;
  }
}

const CULQI_SCRIPT_SRC = 'https://checkout.culqi.com/js/v4';

export function ensureCulqiScriptLoaded(): Promise<boolean> {
  if (typeof window === 'undefined') return Promise.resolve(false);
  if (window.Culqi) return Promise.resolve(true);

  return new Promise(resolve => {
    const existing = document.querySelector(`script[src="${CULQI_SCRIPT_SRC}"]`);
    if (existing) {
      existing.addEventListener('load', () => resolve(Boolean(window.Culqi)), { once: true });
      existing.addEventListener('error', () => resolve(false), { once: true });
      return;
    }

    const script = document.createElement('script');
    script.src = CULQI_SCRIPT_SRC;
    script.async = true;
    script.onload = () => resolve(Boolean(window.Culqi));
    script.onerror = () => resolve(false);
    document.head.appendChild(script);
  });
}

export function resolveCulqiPublicKey(config?: CulqiGatewayConfig): string {
  if (!config) return '';
  if (config.environment === 'live') {
    return (config.livePublicKey || config.publicKey || '').trim();
  }
  return (config.testPublicKey || config.publicKey || '').trim();
}

export function isRealCulqiPublicKey(publicKey?: string): boolean {
  if (!publicKey) return false;
  const clean = publicKey.trim();
  return (
    /^pk_(test|live)_[A-Za-z0-9]{12,}$/.test(clean) &&
    !clean.includes('demo_gastro')
  );
}

const CULQI_OVERLAY_ID = 'kh-culqi-processing-overlay';
const CULQI_OVERLAY_STYLE_ID = 'kh-culqi-processing-style';

function showCulqiProcessingOverlay(opts: {
  title: string;
  subtitle: string;
  accentColor?: string;
}): void {
  if (typeof document === 'undefined') return;

  if (!document.getElementById(CULQI_OVERLAY_STYLE_ID)) {
    const style = document.createElement('style');
    style.id = CULQI_OVERLAY_STYLE_ID;
    style.textContent = `
      @keyframes khCulqiSpin { to { transform: rotate(360deg); } }
      @keyframes khCulqiPop { from { opacity: 0; transform: scale(0.95) translateY(6px); } to { opacity: 1; transform: scale(1) translateY(0); } }
    `;
    document.head.appendChild(style);
  }

  let overlay = document.getElementById(CULQI_OVERLAY_ID);
  const isDark = document.documentElement.classList.contains('dark');
  const accent = opts.accentColor || '#e11d48';

  if (!overlay) {
    overlay = document.createElement('div');
    overlay.id = CULQI_OVERLAY_ID;
    overlay.setAttribute('role', 'alertdialog');
    overlay.setAttribute('aria-modal', 'true');
    overlay.setAttribute('aria-live', 'assertive');
    Object.assign(overlay.style, {
      position: 'fixed',
      inset: '0',
      zIndex: '2147483647',
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'center',
      padding: '20px',
      background: 'rgba(9, 9, 11, 0.72)',
      backdropFilter: 'blur(6px)',
      WebkitBackdropFilter: 'blur(6px)',
      fontFamily: 'system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif',
    });
    document.body.appendChild(overlay);
  }

  overlay.innerHTML = '';
  const card = document.createElement('div');
  Object.assign(card.style, {
    width: '100%',
    maxWidth: '360px',
    borderRadius: '22px',
    padding: '28px 24px',
    textAlign: 'center',
    background: isDark ? '#18181b' : '#ffffff',
    color: isDark ? '#f4f4f5' : '#18181b',
    border: isDark ? '1px solid rgba(255,255,255,0.1)' : '1px solid rgba(24,24,27,0.08)',
    boxShadow: '0 24px 60px -12px rgba(0,0,0,0.45)',
    animation: 'khCulqiPop 180ms ease-out forwards',
  });

  const spinnerWrap = document.createElement('div');
  Object.assign(spinnerWrap.style, {
    width: '56px',
    height: '56px',
    margin: '0 auto 18px',
    position: 'relative',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
  });

  const ring = document.createElement('div');
  Object.assign(ring.style, {
    position: 'absolute',
    inset: '0',
    borderRadius: '9999px',
    border: `3.5px solid ${isDark ? 'rgba(255,255,255,0.12)' : 'rgba(24,24,27,0.1)'}`,
    borderTopColor: accent,
    animation: 'khCulqiSpin 750ms linear infinite',
  });

  const safeAccent = /^#[0-9a-fA-F]{3,8}$/.test(accent) ? accent : '#f97316';
  const lock = document.createElement('span');
  lock.innerHTML = `<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="${safeAccent}" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="11" width="18" height="11" rx="2" ry="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/></svg>`;
  spinnerWrap.appendChild(ring);
  spinnerWrap.appendChild(lock);

  const titleEl = document.createElement('div');
  titleEl.textContent = opts.title;
  Object.assign(titleEl.style, {
    fontSize: '16px',
    fontWeight: '800',
    letterSpacing: '-0.01em',
    marginBottom: '6px',
  });

  const subtitleEl = document.createElement('div');
  subtitleEl.textContent = opts.subtitle;
  Object.assign(subtitleEl.style, {
    fontSize: '13px',
    lineHeight: '1.45',
    color: isDark ? '#a1a1aa' : '#52525b',
  });

  const badge = document.createElement('div');
  badge.textContent = 'No cierres ni recargues esta ventana';
  Object.assign(badge.style, {
    marginTop: '16px',
    display: 'inline-block',
    padding: '5px 12px',
    borderRadius: '9999px',
    fontSize: '11px',
    fontWeight: '700',
    background: isDark ? 'rgba(255,255,255,0.06)' : 'rgba(24,24,27,0.05)',
    color: isDark ? '#d4d4d8' : '#3f3f46',
  });

  card.appendChild(spinnerWrap);
  card.appendChild(titleEl);
  card.appendChild(subtitleEl);
  card.appendChild(badge);
  overlay.appendChild(card);
}

function hideCulqiProcessingOverlay(): void {
  if (typeof document === 'undefined') return;
  const overlay = document.getElementById(CULQI_OVERLAY_ID);
  if (overlay && overlay.parentNode) {
    overlay.parentNode.removeChild(overlay);
  }
}

export type CulqiPreferredFlow = 'auto' | 'yape_express' | 'billetera_qr' | 'tarjeta';

export interface CulqiCheckoutResult {
  ok: boolean;
  referenceId?: string;
  methodUsed?: 'tarjeta' | 'yape' | 'billetera';
  errorMessage?: string;
  alreadyCharged?: boolean;
}

export interface CulqiCheckoutParams {
  config: CulqiGatewayConfig;
  storeTitle: string;
  amountSoles: number;
  accentColor: string;
  logoUrl?: string;
  skipBackendCharge?: boolean;
  customerEmail?: string;
  customerName?: string;
  customerPhone?: string;
  preferredFlow?: CulqiPreferredFlow;
  initialTab?: 'tarjeta' | 'yape';
  yapeOnly?: boolean;
}

/**
 * Espera y verifica en tiempo real que una orden Culqi (QR / Billetera / Plin / PagoEfectivo)
 * pase a estado `paid` consultando `mode: 'check_order'` en `/api/culqi-pay.php`.
 * Evita marcar un pedido como pagado antes de que el cliente escanee y confirme el abono.
 */
function waitForCulqiOrderPayment(opts: {
  orderId: string;
  paymentCode?: string;
  qrString?: string;
  amountSoles: number;
  accentColor?: string;
  checkEndpoint: string;
}): Promise<CulqiCheckoutResult> {
  if (typeof document === 'undefined') {
    return Promise.resolve({
      ok: false,
      errorMessage: 'Entorno de navegador no disponible para verificar el pago.',
    });
  }

  return new Promise(resolve => {
    let settled = false;
    let pollTimer: number | null = null;
    let isChecking = false;

    const cleanup = () => {
      if (pollTimer !== null) {
        window.clearInterval(pollTimer);
        pollTimer = null;
      }
      hideCulqiProcessingOverlay();
    };

    const finish = (result: CulqiCheckoutResult) => {
      if (settled) return;
      settled = true;
      cleanup();
      resolve(result);
    };

    const isDark = document.documentElement.classList.contains('dark');
    const accent = /^#[0-9a-fA-F]{3,8}$/.test(opts.accentColor || '') ? opts.accentColor! : '#742384';

    if (!document.getElementById(CULQI_OVERLAY_STYLE_ID)) {
      const style = document.createElement('style');
      style.id = CULQI_OVERLAY_STYLE_ID;
      style.textContent = `
        @keyframes khCulqiSpin { to { transform: rotate(360deg); } }
        @keyframes khCulqiPop { from { opacity: 0; transform: scale(0.95) translateY(6px); } to { opacity: 1; transform: scale(1) translateY(0); } }
      `;
      document.head.appendChild(style);
    }

    let overlay = document.getElementById(CULQI_OVERLAY_ID);
    if (!overlay) {
      overlay = document.createElement('div');
      overlay.id = CULQI_OVERLAY_ID;
      overlay.setAttribute('role', 'alertdialog');
      overlay.setAttribute('aria-modal', 'true');
      Object.assign(overlay.style, {
        position: 'fixed',
        inset: '0',
        zIndex: '2147483647',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: '20px',
        background: 'rgba(9, 9, 11, 0.78)',
        backdropFilter: 'blur(6px)',
        WebkitBackdropFilter: 'blur(6px)',
        fontFamily: 'system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif',
      });
      document.body.appendChild(overlay);
    }

    overlay.innerHTML = '';
    const card = document.createElement('div');
    Object.assign(card.style, {
      width: '100%',
      maxWidth: '420px',
      borderRadius: '24px',
      padding: '28px 24px',
      textAlign: 'center',
      background: isDark ? '#18181b' : '#ffffff',
      color: isDark ? '#f4f4f5' : '#18181b',
      border: isDark ? '1px solid rgba(255,255,255,0.1)' : '1px solid rgba(24,24,27,0.08)',
      boxShadow: '0 24px 60px -12px rgba(0,0,0,0.45)',
      animation: 'khCulqiPop 180ms ease-out forwards',
    });

    const spinnerWrap = document.createElement('div');
    Object.assign(spinnerWrap.style, {
      width: '54px',
      height: '54px',
      margin: '0 auto 16px',
      position: 'relative',
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'center',
    });
    const ring = document.createElement('div');
    Object.assign(ring.style, {
      position: 'absolute',
      inset: '0',
      borderRadius: '9999px',
      border: `3.5px solid ${isDark ? 'rgba(255,255,255,0.12)' : 'rgba(24,24,27,0.1)'}`,
      borderTopColor: accent,
      animation: 'khCulqiSpin 850ms linear infinite',
    });
    spinnerWrap.appendChild(ring);

    const titleEl = document.createElement('div');
    titleEl.textContent = `Esperando pago de S/ ${opts.amountSoles.toFixed(2)}`;
    Object.assign(titleEl.style, {
      fontSize: '16px',
      fontWeight: '800',
      marginBottom: '6px',
    });

    const statusEl = document.createElement('div');
    statusEl.textContent = 'Completa el pago en tu billetera (Plin, Yape o banco). Verificamos automáticamente cada 3 segundos.';
    Object.assign(statusEl.style, {
      fontSize: '12.5px',
      lineHeight: '1.45',
      color: isDark ? '#a1a1aa' : '#52525b',
    });

    card.appendChild(spinnerWrap);
    card.appendChild(titleEl);
    card.appendChild(statusEl);

    // Si la orden trae cadena QR interoperable, renderizarla como imagen QR escaneable
    if (opts.qrString) {
      const qrBox = document.createElement('div');
      Object.assign(qrBox.style, {
        marginTop: '14px',
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        gap: '6px',
      });
      const qrImg = document.createElement('img');
      qrImg.alt = 'Código QR de pago Culqi';
      Object.assign(qrImg.style, {
        width: '188px',
        height: '188px',
        borderRadius: '14px',
        background: '#ffffff',
        padding: '8px',
        border: '1px solid #e4e4e7',
      });
      qrBox.appendChild(qrImg);
      card.appendChild(qrBox);

      import('qrcode')
        .then(QRCode => QRCode.toDataURL(opts.qrString!, { width: 220, margin: 1 }))
        .then(dataUrl => {
          qrImg.src = dataUrl;
        })
        .catch(() => {
          qrBox.remove();
        });
    }

    if (opts.paymentCode) {
      const codeBox = document.createElement('div');
      Object.assign(codeBox.style, {
        marginTop: '14px',
        padding: '10px 14px',
        borderRadius: '14px',
        background: isDark ? 'rgba(255,255,255,0.06)' : '#f4f4f5',
        border: isDark ? '1px solid rgba(255,255,255,0.08)' : '1px solid #e4e4e7',
      });
      const codeLabel = document.createElement('div');
      codeLabel.textContent = 'Código de pago CIP / Billetera';
      Object.assign(codeLabel.style, {
        fontSize: '10.5px',
        fontWeight: '700',
        textTransform: 'uppercase',
        color: isDark ? '#a1a1aa' : '#71717a',
      });
      const codeVal = document.createElement('div');
      codeVal.textContent = opts.paymentCode;
      Object.assign(codeVal.style, {
        fontSize: '18px',
        fontWeight: '900',
        fontFamily: 'monospace',
        letterSpacing: '0.08em',
        marginTop: '2px',
      });
      codeBox.appendChild(codeLabel);
      codeBox.appendChild(codeVal);
      card.appendChild(codeBox);
    }

    const actions = document.createElement('div');
    Object.assign(actions.style, {
      marginTop: '18px',
      display: 'flex',
      gap: '10px',
      justifyContent: 'center',
    });

    const verifyBtn = document.createElement('button');
    verifyBtn.type = 'button';
    verifyBtn.textContent = 'Ya pagué, verificar';
    Object.assign(verifyBtn.style, {
      padding: '10px 16px',
      borderRadius: '12px',
      border: 'none',
      background: accent,
      color: '#ffffff',
      fontSize: '12.5px',
      fontWeight: '800',
      cursor: 'pointer',
      whiteSpace: 'nowrap',
      flexShrink: '0',
    });

    const cancelBtn = document.createElement('button');
    cancelBtn.type = 'button';
    cancelBtn.textContent = 'Cancelar';
    Object.assign(cancelBtn.style, {
      padding: '10px 16px',
      borderRadius: '12px',
      border: isDark ? '1px solid rgba(255,255,255,0.16)' : '1px solid #d4d4d8',
      background: 'transparent',
      color: isDark ? '#e4e4e7' : '#3f3f46',
      fontSize: '12.5px',
      fontWeight: '700',
      cursor: 'pointer',
      whiteSpace: 'nowrap',
      flexShrink: '0',
    });

    const checkNow = async (manual = false) => {
      if (settled || isChecking) return;
      isChecking = true;
      if (manual) {
        verifyBtn.textContent = 'Verificando...';
        verifyBtn.disabled = true;
      }
      try {
        const resp = await fetch(opts.checkEndpoint, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ mode: 'check_order', orderId: opts.orderId }),
        });
        const ct = resp.headers.get('content-type') || '';
        const data = ct.includes('application/json') ? await resp.json() : null;
        if (data?.ok) {
          if (data.paid || data.state === 'paid') {
            finish({
              ok: true,
              referenceId: opts.orderId,
              methodUsed: 'billetera',
              alreadyCharged: true,
            });
            return;
          }
          if (data.state === 'expired' || data.state === 'deleted') {
            finish({
              ok: false,
              errorMessage: 'El código QR / orden de billetera expiró antes de confirmarse. Intenta nuevamente.',
            });
            return;
          }
          if (manual) {
            statusEl.textContent = 'Aún no recibimos la confirmación de tu banco o billetera. Seguimos verificando automáticamente...';
          }
        }
      } catch {
        if (manual) {
          statusEl.textContent = 'Error temporal de conexión al verificar. Reintentaremos automáticamente...';
        }
      } finally {
        isChecking = false;
        if (!settled && manual) {
          verifyBtn.textContent = 'Ya pagué, verificar';
          verifyBtn.disabled = false;
        }
      }
    };

    verifyBtn.addEventListener('click', () => {
      void checkNow(true);
    });
    cancelBtn.addEventListener('click', () => {
      finish({
        ok: false,
        errorMessage: 'Pago con billetera QR cancelado antes de confirmarse.',
      });
    });

    actions.appendChild(cancelBtn);
    actions.appendChild(verifyBtn);
    card.appendChild(actions);
    overlay.appendChild(card);

    // Primera verificación inmediata + polling cada 3s (máximo 10 minutos)
    const startedAt = Date.now();
    void checkNow(false);
    pollTimer = window.setInterval(() => {
      if (Date.now() - startedAt > 10 * 60 * 1000) {
        finish({
          ok: false,
          errorMessage: 'Tiempo de espera agotado para confirmar el pago con billetera QR.',
        });
        return;
      }
      void checkNow(false);
    }, 3000);
  });
}

/**
 * Punto de entrada unificado (Flujo Híbrido Inteligente):
 * - `yape_express`: Abre el modal directo de Yape en 1 paso (celular pre-llenado + 6 dígitos con auto-envío)
 *   con respaldo instantáneo a QR interoperable o Culqi Checkout v4.
 * - `billetera_qr`: Abre Culqi Checkout v4 enfocado directamente en QR / Billeteras (Plin, Yape, BBVA, Interbank)
 *   con confirmación real vía polling de orden.
 * - `tarjeta`: Abre Culqi Checkout v4 enfocado en Tarjetas.
 * - `auto`: Abre Culqi Checkout v4 oficial con todos los métodos habilitados (incluido `billetera` si aplica).
 */
export async function openOfficialCulqiCheckout(
  params: CulqiCheckoutParams
): Promise<CulqiCheckoutResult> {
  if (params.preferredFlow === 'yape_express' && params.config.yapeEnabled !== false) {
    return openCustomCulqiCheckout({
      ...params,
      initialTab: 'yape',
      yapeOnly: true,
    });
  }
  return openClassicCulqiCheckout(params);
}

/**
 * Modal propio de marca (Tarjeta + Yape) vía Culqi Custom Tokens API.
 * Disponible para activar cuando Culqi Soporte habilite `POST /v2/tokens` y `/v2/tokens/yape` en el comercio.
 */
export async function openCustomCulqiCheckout(
  params: CulqiCheckoutParams
): Promise<CulqiCheckoutResult> {
  if (typeof document === 'undefined') {
    return { ok: false, errorMessage: 'Entorno de navegador no disponible.' };
  }

  const activePublicKey = resolveCulqiPublicKey(params.config);
  if (!isRealCulqiPublicKey(activePublicKey)) {
    return {
      ok: false,
      errorMessage: 'Falta configurar una llave pública válida de Culqi.',
    };
  }

  const [{ createElement }, { createRoot }, { CulqiCustomCheckoutModal }] = await Promise.all([
    import('react'),
    import('react-dom/client'),
    import('../components/store/CulqiCustomCheckoutModal'),
  ]);

  return new Promise(resolve => {
    const container = document.createElement('div');
    container.id = `kh-culqi-custom-modal-${Date.now()}`;
    document.body.appendChild(container);
    const root = createRoot(container);
    let settled = false;

    const cleanup = () => {
      try {
        root.unmount();
      } catch {
        /* noop */
      }
      if (container.parentNode) {
        container.parentNode.removeChild(container);
      }
    };

    const finish = (result: CulqiCheckoutResult) => {
      if (settled) return;
      settled = true;
      cleanup();
      resolve(result);
    };

    const handleFallbackClassic = (flow?: 'auto' | 'billetera_qr' | 'yape_classic') => {
      if (settled) return;
      settled = true;
      cleanup();
      const nextPreferred: CulqiPreferredFlow =
        flow === 'billetera_qr' ? 'billetera_qr' : 'auto';
      openClassicCulqiCheckout({ ...params, preferredFlow: nextPreferred }).then(resolve);
    };

    root.render(
      createElement(CulqiCustomCheckoutModal, {
        config: params.config,
        publicKey: activePublicKey,
        storeTitle: params.storeTitle,
        amountSoles: params.amountSoles,
        accentColor: params.accentColor,
        logoUrl: params.logoUrl,
        skipBackendCharge: params.skipBackendCharge,
        customerEmail: params.customerEmail,
        customerName: params.customerName,
        customerPhone: params.customerPhone,
        initialTab: params.initialTab,
        yapeOnly: params.yapeOnly,
        onResolve: finish,
        onFallbackClassic: handleFallbackClassic,
      })
    );
  });
}

export async function openClassicCulqiCheckout(
  params: CulqiCheckoutParams
): Promise<CulqiCheckoutResult> {
  const loaded = await ensureCulqiScriptLoaded();
  if (!loaded || !window.Culqi) {
    return {
      ok: false,
      errorMessage: 'No se pudo cargar el script oficial de Culqi Checkout v4. Verifica tu conexión.',
    };
  }

  const amountCents = Math.max(100, Math.round(params.amountSoles * 100));
  const preferredFlow: CulqiPreferredFlow = params.preferredFlow || 'auto';

  // En Culqi Checkout v4, pasar `order` (ord_live_... / ord_test_...) en Culqi.settings habilita Billeteras QR (Plin/Yape QR) y Multipagos (mínimo S/ 6.00)
  let culqiOrderId: string | undefined;
  let culqiOrderPaymentCode: string | undefined;
  let culqiOrderErrorMsg: string | undefined;
  const wantsOrderMethods =
    preferredFlow !== 'tarjeta' &&
    params.amountSoles >= 6 &&
    (preferredFlow === 'billetera_qr' ||
      Boolean(params.config.yapeEnabled) ||
      Boolean(params.config.billeteraEnabled) ||
      Boolean(params.config.multipayEnabled));

  if (wantsOrderMethods) {
    showCulqiProcessingOverlay({
      title:
        preferredFlow === 'billetera_qr'
          ? 'Generando código QR interoperable...'
          : 'Abriendo pasarela segura...',
      subtitle:
        preferredFlow === 'billetera_qr'
          ? 'Preparando pago con Plin, Yape y billeteras digitales en Culqi.'
          : 'Habilitando Tarjeta, Yape y Billeteras en Culqi Checkout.',
      accentColor: params.accentColor,
    });
    try {
      const orderEndpoint = params.config.backendOrderEndpoint?.trim() || '/api/culqi-pay.php';
      const orderRes = await fetch(orderEndpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          mode: 'create_order',
          amountCents,
          amount: amountCents,
          currency_code: 'PEN',
          email: params.customerEmail || 'cliente@pizzakhalessi.com',
          description: params.storeTitle,
          customerName: params.customerName || '',
          customerPhone: params.customerPhone || '',
        }),
      });
      const ct = orderRes.headers.get('content-type') || '';
      if (ct.includes('application/json')) {
        const orderData = await orderRes.json();
        if (orderData?.ok && typeof orderData.orderId === 'string' && orderData.orderId.startsWith('ord_')) {
          culqiOrderId = orderData.orderId;
          if (typeof orderData.paymentCode === 'string' && orderData.paymentCode.trim()) {
            culqiOrderPaymentCode = orderData.paymentCode.trim();
          }
        } else if (orderData?.error || orderData?.merchantMessage) {
          culqiOrderErrorMsg = String(orderData.error || orderData.merchantMessage);
        }
      } else {
        culqiOrderErrorMsg =
          'El servidor de pagos (/api/culqi-pay.php) no devolvió JSON (verifica que el backend PHP esté activo).';
      }
    } catch {
      culqiOrderErrorMsg = 'Error de conexión al comunicarse con el servidor de pagos Culqi.';
    } finally {
      hideCulqiProcessingOverlay();
    }
  }

  if (preferredFlow === 'billetera_qr' && params.amountSoles < 6) {
    return {
      ok: false,
      errorMessage: 'El pago con QR interoperable (Plin / Billeteras) en Culqi requiere un monto mínimo de S/ 6.00. Puedes pagar con Yape al instante o Tarjeta.',
    };
  }

  if (preferredFlow === 'billetera_qr' && !culqiOrderId) {
    return {
      ok: false,
      errorMessage:
        culqiOrderErrorMsg
          ? `No se pudo generar el QR en Culqi: ${culqiOrderErrorMsg}`
          : 'No se pudo generar la orden QR en Culqi. Verifica que tu cuenta Culqi tenga habilitado Multipagos / Billeteras o paga con Yape al instante.',
    };
  }

  return new Promise(resolve => {
    let settled = false;
    let frameSeen = false;
    let closeWatcher: number | null = null;
    let bgOrderPollTimer: number | null = null;
    let activeOrderWaiting: { orderId: string; paymentCode?: string; qrString?: string } | null = null;

    const finish = (result: CulqiCheckoutResult) => {
      if (settled) return;
      settled = true;
      if (closeWatcher !== null) {
        window.clearInterval(closeWatcher);
        closeWatcher = null;
      }
      if (bgOrderPollTimer !== null) {
        window.clearInterval(bgOrderPollTimer);
        bgOrderPollTimer = null;
      }
      resolve(result);
    };

    window.culqi = async () => {
      const culqi = window.Culqi;
      if (!culqi) {
        finish({ ok: false, errorMessage: 'Instancia de Culqi no disponible.' });
        return;
      }

      if (culqi.token) {
        // Detener el watcher ANTES de cerrar el iframe y llamar al backend PHP para que no aborte la promesa mientras se procesa el cargo
        if (closeWatcher !== null) {
          window.clearInterval(closeWatcher);
          closeWatcher = null;
        }
        const tokenId = culqi.token.id;
        const tokenEmail = culqi.token.email || params.customerEmail || 'cliente@pizzakhalessi.com';
        const detectedMethod: 'tarjeta' | 'yape' =
          culqi.token.type?.toLowerCase() === 'yape' ? 'yape' : 'tarjeta';
        culqi.close();

        // Ejecutar el cargo real en el servidor PHP (/api/culqi-pay.php) salvo cuando el caller lo hace manualmente (p. ej. /pagar/:orderId)
        if (!params.skipBackendCharge) {
          showCulqiProcessingOverlay({
            title: detectedMethod === 'yape' ? 'Confirmando pago con Yape...' : 'Procesando tu pago...',
            subtitle: 'Estamos validando tu operación de forma segura con Culqi.',
            accentColor: params.accentColor,
          });
          const chargeEndpoint = params.config.backendChargeEndpoint?.trim() || '/api/culqi-pay.php';
          try {
            const resp = await fetch(chargeEndpoint, {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                mode: 'direct',
                tokenId,
                token: tokenId,
                amountCents,
                amount: amountCents,
                currency_code: 'PEN',
                email: tokenEmail,
                description: params.storeTitle,
                customerName: params.customerName || '',
                customerPhone: params.customerPhone || '',
              }),
            });
            const ct = resp.headers.get('content-type') || '';
            const data = ct.includes('application/json') ? await resp.json() : null;
            if (!resp.ok || !data?.ok) {
              finish({
                ok: false,
                errorMessage:
                  data?.error ||
                  'El servidor no pudo confirmar el cargo en Culqi. Verifica tus llaves secretas y vuelve a intentarlo.',
              });
              return;
            }
            finish({
              ok: true,
              referenceId: data.chargeId || data.reference || tokenId,
              methodUsed: detectedMethod,
              alreadyCharged: true,
            });
            return;
          } catch {
            finish({
              ok: false,
              errorMessage: 'Error de red al confirmar el cargo con el servidor de pagos.',
            });
            return;
          } finally {
            hideCulqiProcessingOverlay();
          }
        }

        finish({
          ok: true,
          referenceId: tokenId,
          methodUsed: detectedMethod,
          alreadyCharged: false,
        });
        return;
      }

      if (culqi.order) {
        // IMPORTANTE: NO llamar a culqi.close() aquí.
        // Culqi Checkout v4 muestra el código QR interoperable (Plin, Yape, BBVA, etc.)
        // DENTRO de su propio iframe justo cuando dispara `culqi.order`.
        // Dejamos el QR visible y verificamos el pago en segundo plano cada 3 segundos.
        const orderId = culqi.order.id;
        const paymentCode = culqi.order.payment_code || culqiOrderPaymentCode;
        const qrString = culqi.order.qr || undefined;
        activeOrderWaiting = { orderId, paymentCode, qrString };

        const checkEndpoint = params.config.backendOrderEndpoint?.trim() || '/api/culqi-pay.php';
        let checkingBg = false;

        const pollOrderInBackground = async () => {
          if (settled || checkingBg) return;
          checkingBg = true;
          try {
            const resp = await fetch(checkEndpoint, {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ mode: 'check_order', orderId }),
            });
            const ct = resp.headers.get('content-type') || '';
            const data = ct.includes('application/json') ? await resp.json() : null;
            if (data?.ok) {
              if (data.qr && activeOrderWaiting && !activeOrderWaiting.qrString) {
                activeOrderWaiting.qrString = String(data.qr);
              }
              if (data.paymentCode && activeOrderWaiting && !activeOrderWaiting.paymentCode) {
                activeOrderWaiting.paymentCode = String(data.paymentCode);
              }
              if (data.paid || data.state === 'paid') {
                try {
                  culqi.close();
                } catch {
                  /* noop */
                }
                finish({
                  ok: true,
                  referenceId: orderId,
                  methodUsed: 'billetera',
                  alreadyCharged: true,
                });
                return;
              }
              if (data.state === 'expired' || data.state === 'deleted') {
                try {
                  culqi.close();
                } catch {
                  /* noop */
                }
                finish({
                  ok: false,
                  errorMessage: 'El código QR expiró antes de confirmarse. Intenta nuevamente.',
                });
              }
            }
          } catch {
            // Reintentar en el siguiente tick
          } finally {
            checkingBg = false;
          }
        };

        if (bgOrderPollTimer !== null) {
          window.clearInterval(bgOrderPollTimer);
        }
        bgOrderPollTimer = window.setInterval(() => {
          void pollOrderInBackground();
        }, 3000);
        return;
      }

      if (culqi.error) {
        finish({
          ok: false,
          errorMessage:
            culqi.error.user_message ||
            culqi.error.merchant_message ||
            'La operación en Culqi no pudo completarse.',
        });
      }
    };

    const activePublicKey = resolveCulqiPublicKey(params.config);
    window.Culqi!.publicKey = activePublicKey;
    window.Culqi!.settings({
      title: params.storeTitle,
      currency: 'PEN',
      amount: amountCents,
      ...(culqiOrderId ? { order: culqiOrderId } : {}),
    });
    const resolvePublicLogoUrl = (raw?: string): string | undefined => {
      const origin =
        typeof window !== 'undefined' && window.location?.origin
          ? window.location.origin.replace(/\/+$/, '')
          : '';
      const trimmed = (raw || '').trim();
      if (/^https:\/\//i.test(trimmed)) return trimmed;
      if (trimmed.startsWith('/') && origin.startsWith('https://')) {
        return `${origin}${trimmed}`;
      }
      // Culqi Checkout v4 no renderiza data:image base64; usar favicon público HTTPS de la marca como respaldo
      if (origin.startsWith('https://')) {
        return `${origin}/api/favicon.php`;
      }
      return undefined;
    };

    const publicLogoUrl = resolvePublicLogoUrl(params.logoUrl);
    const brandAccent = params.accentColor || '#dc2626';

    const canEnableWalletQr =
      Boolean(culqiOrderId) &&
      params.amountSoles >= 6 &&
      (preferredFlow === 'billetera_qr' || Boolean(params.config.billeteraEnabled));

    const paymentMethods =
      preferredFlow === 'billetera_qr'
        ? {
            tarjeta: false,
            yape: false,
            billetera: true,
            bancaMovil: false,
            agente: false,
            cuotealo: false,
          }
        : preferredFlow === 'tarjeta'
        ? {
            tarjeta: true,
            yape: false,
            billetera: false,
            bancaMovil: false,
            agente: false,
            cuotealo: false,
          }
        : {
            tarjeta: true,
            yape: Boolean(params.config.yapeEnabled),
            billetera: canEnableWalletQr,
            bancaMovil: false,
            agente: false,
            cuotealo: false,
          };

    window.Culqi!.options({
      lang: 'es',
      installments: false,
      paymentMethods,
      style: {
        logo: publicLogoUrl,
        bannerColor: '#18181b',
        buttonBackground: brandAccent,
        buttonText: `Pagar S/ ${params.amountSoles.toFixed(2)}`,
        buttonTextColor: '#ffffff',
        menuColor: brandAccent,
        linksColor: brandAccent,
        priceColor: brandAccent,
      },
    });
    window.Culqi!.open();

    // Detect when the user dismisses Culqi modal without completing payment so caller UI doesn't hang
    const openedAt = Date.now();
    closeWatcher = window.setInterval(() => {
      if (settled) return;
      const frame = document.querySelector<HTMLElement>(
        '#culqi_checkout_frame, iframe[src*="culqi.com"], iframe[id*="culqi"]'
      );
      const isVisible = Boolean(
        frame && frame.offsetParent !== null && window.getComputedStyle(frame).display !== 'none'
      );
      if (isVisible) {
        frameSeen = true;
      } else if (frameSeen && Date.now() - openedAt > 1200) {
        if (activeOrderWaiting) {
          // El cliente cerró la ventana de Culqi después de generar el QR (p. ej. tras escanear o copiar el CIP).
          // Mostrar nuestro modal con el QR + CIP y verificación en vivo hasta confirmar o cancelar.
          const pending = activeOrderWaiting;
          activeOrderWaiting = null;
          if (closeWatcher !== null) {
            window.clearInterval(closeWatcher);
            closeWatcher = null;
          }
          if (bgOrderPollTimer !== null) {
            window.clearInterval(bgOrderPollTimer);
            bgOrderPollTimer = null;
          }
          const checkEndpoint = params.config.backendOrderEndpoint?.trim() || '/api/culqi-pay.php';
          waitForCulqiOrderPayment({
            orderId: pending.orderId,
            paymentCode: pending.paymentCode,
            qrString: pending.qrString,
            amountSoles: params.amountSoles,
            accentColor: params.accentColor,
            checkEndpoint,
          }).then(finish);
          return;
        }
        finish({ ok: false, errorMessage: 'Ventana de pago cerrada por el usuario.' });
      }
    }, 600);
  });
}

export interface DynamicDeliveryComputation {
  feeSoles: number;
  matchedBracketLabel: string;
  isFreeBySubtotal: boolean;
  isOutOfRange: boolean;
}

export function calculateDynamicDeliveryFee(params: {
  orderMode: 'delivery' | 'pickup';
  distanceKm: number | null;
  branchMaxRadiusKm: number;
  cartSubtotal: number;
  tariff?: DeliveryTariffConfig;
  hasDelivery?: boolean;
  shippingScope?: BranchShippingScope;
}): DynamicDeliveryComputation {
  if (params.orderMode === 'pickup') {
    return {
      feeSoles: 0,
      matchedBracketLabel: 'Recojo en tienda (Gratis)',
      isFreeBySubtotal: false,
      isOutOfRange: false,
    };
  }

  if (params.hasDelivery === false) {
    return {
      feeSoles: 0,
      matchedBracketLabel: 'Local sin servicio de delivery (solo recojo)',
      isFreeBySubtotal: false,
      isOutOfRange: true,
    };
  }

  const tariff = params.tariff;
  const maxRadius = params.branchMaxRadiusKm > 0 ? params.branchMaxRadiusKm : 8;
  const isNational = params.shippingScope === 'national';
  const maxCap =
    typeof tariff?.maxFeeSoles === 'number' && Number.isFinite(tariff.maxFeeSoles) && tariff.maxFeeSoles > 0
      ? tariff.maxFeeSoles
      : null;
  const applyMaxCap = (rawFee: number): { fee: number; capped: boolean } => {
    const safe = Math.max(0, Number.isFinite(rawFee) ? rawFee : 0);
    if (maxCap !== null && safe > maxCap) {
      return { fee: Number(maxCap.toFixed(2)), capped: true };
    }
    return { fee: Number(safe.toFixed(2)), capped: false };
  };

  if (!isNational && params.distanceKm !== null && params.distanceKm > maxRadius) {
    const fallback = applyMaxCap(tariff?.baseFallbackFeeSoles ?? 5);
    return {
      feeSoles: fallback.fee,
      matchedBracketLabel: `Fuera de cobertura (${params.distanceKm.toFixed(1)} km > ${maxRadius} km máx.)`,
      isFreeBySubtotal: false,
      isOutOfRange: true,
    };
  }

  if (
    tariff?.freeDeliveryMinSubtotal &&
    tariff.freeDeliveryMinSubtotal > 0 &&
    params.cartSubtotal >= tariff.freeDeliveryMinSubtotal
  ) {
    return {
      feeSoles: 0,
      matchedBracketLabel: `Envío Gratis por compra ≥ S/ ${tariff.freeDeliveryMinSubtotal.toFixed(0)}`,
      isFreeBySubtotal: true,
      isOutOfRange: false,
    };
  }

  if (isNational && (!tariff || !tariff.enabled || params.distanceKm === null || params.distanceKm > maxRadius)) {
    const fallback = applyMaxCap(tariff?.baseFallbackFeeSoles ?? 15.0);
    return {
      feeSoles: fallback.fee,
      matchedBracketLabel: 'Envío a Nivel Nacional',
      isFreeBySubtotal: false,
      isOutOfRange: false,
    };
  }

  if (!tariff || !tariff.enabled || params.distanceKm === null) {
    const fallback = applyMaxCap(tariff?.baseFallbackFeeSoles ?? 5.0);
    return {
      feeSoles: fallback.fee,
      matchedBracketLabel:
        params.distanceKm === null ? 'Tarifa base referencial (activa tu GPS)' : 'Tarifa plana de envío',
      isFreeBySubtotal: false,
      isOutOfRange: false,
    };
  }

  const dist = params.distanceKm;
  const sorted = [...(tariff.brackets || [])].sort((a, b) => a.minKm - b.minKm);
  const matched = sorted.find(b => dist >= b.minKm && dist <= b.maxKm);

  if (matched) {
    const resolved = applyMaxCap(matched.feeSoles);
    return {
      feeSoles: resolved.fee,
      matchedBracketLabel: resolved.capped
        ? `Tope máx. S/ ${resolved.fee.toFixed(2)} (${dist.toFixed(1)} km)`
        : `Tramo ${matched.minKm}–${matched.maxKm} km (${dist.toFixed(1)} km)`,
      isFreeBySubtotal: false,
      isOutOfRange: false,
    };
  }

  const highest = sorted[sorted.length - 1];
  if (highest && dist > highest.maxKm) {
    const extraKm = Math.ceil(dist - highest.maxKm);
    const extraRate =
      typeof tariff.extraPerKmSoles === 'number' && Number.isFinite(tariff.extraPerKmSoles)
        ? Math.max(0, tariff.extraPerKmSoles)
        : 0;
    const rawComputed = highest.feeSoles + extraKm * extraRate;
    const resolved = applyMaxCap(rawComputed);
    const label = resolved.capped
      ? `${dist.toFixed(1)} km (Tope máx. S/ ${resolved.fee.toFixed(2)})`
      : extraRate > 0
      ? `${dist.toFixed(1)} km (Base + ${extraKm} km extra)`
      : `${dist.toFixed(1)} km (Tarifa fija S/ ${resolved.fee.toFixed(2)})`;
    return {
      feeSoles: resolved.fee,
      matchedBracketLabel: label,
      isFreeBySubtotal: false,
      isOutOfRange: false,
    };
  }

  const fallback = applyMaxCap(tariff.baseFallbackFeeSoles ?? 5);
  return {
    feeSoles: fallback.fee,
    matchedBracketLabel: `${dist.toFixed(1)} km`,
    isFreeBySubtotal: false,
    isOutOfRange: false,
  };
}

export interface SaveCardTokenResult {
  ok: boolean;
  mode: 'live_culqi' | 'sandbox';
  culqiCustomerId?: string;
  culqiCardId: string;
  errorMessage?: string;
}

/**
 * Tokeniza la tarjeta en Culqi (vía secure.culqi.com/v2/tokens + backend /api/culqi/save-card)
 * cuando hay llaves reales, o genera una referencia segura de Sandbox cuando está en modo prueba.
 * Nunca almacena ni devuelve el número completo ni el CVV.
 */
export async function createCulqiCardTokenAndSave(params: {
  config?: CulqiGatewayConfig;
  cardNumber: string;
  cvv: string;
  expMonth: string;
  expYear: string;
  email: string;
  fullName: string;
  phone: string;
  address?: string;
  existingCustomerId?: string;
}): Promise<SaveCardTokenResult> {
  const publicKey = resolveCulqiPublicKey(params.config);
  const rand = Math.random().toString(36).slice(2, 10).toUpperCase();

  if (isRealCulqiPublicKey(publicKey)) {
    try {
      const tokenResp = await fetch('https://secure.culqi.com/v2/tokens', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${publicKey}`,
        },
        body: JSON.stringify({
          card_number: params.cardNumber.replace(/\D/g, ''),
          cvv: params.cvv.replace(/\D/g, ''),
          expiration_month: params.expMonth,
          expiration_year: params.expYear.length === 2 ? `20${params.expYear}` : params.expYear,
          email: params.email.trim(),
        }),
      });
      const tokenData = await tokenResp.json();
      if (!tokenResp.ok || !tokenData?.id) {
        return {
          ok: false,
          mode: 'live_culqi',
          culqiCardId: '',
          errorMessage: tokenData?.user_message || 'No se pudo validar la tarjeta con Culqi.',
        };
      }

      const nameParts = params.fullName.trim().split(/\s+/);
      const saveEndpoint = params.config?.backendChargeEndpoint?.trim() || '/api/culqi-pay.php';
      const saveResp = await fetch(saveEndpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          mode: 'save_card',
          email: params.email.trim(),
          firstName: nameParts[0] || 'Cliente',
          lastName: nameParts.slice(1).join(' ') || 'Khalessi',
          phoneNumber: params.phone,
          address: params.address || 'Lima, Peru',
          tokenId: tokenData.id,
          existingCustomerId: params.existingCustomerId,
        }),
      });

      const ct = saveResp.headers.get('content-type') || '';
      const saveData = ct.includes('application/json') ? await saveResp.json() : null;
      if (saveResp.ok && saveData?.ok && saveData?.cardId) {
        return {
          ok: true,
          mode: 'live_culqi',
          culqiCustomerId: saveData.customerId,
          culqiCardId: saveData.cardId,
        };
      }
      return {
        ok: false,
        mode: 'live_culqi',
        culqiCardId: '',
        errorMessage: saveData?.error || 'No se pudo registrar la tarjeta en Culqi. Verifica los datos e intenta nuevamente.',
      };
    } catch {
      return {
        ok: false,
        mode: 'live_culqi',
        culqiCardId: '',
        errorMessage: 'Error de conexión al guardar la tarjeta con Culqi.',
      };
    }
  }

  return {
    ok: true,
    mode: 'sandbox',
    culqiCustomerId: params.existingCustomerId || `cus_sandbox_${rand}`,
    culqiCardId: `crd_sandbox_${rand}`,
  };
}

export interface ChargeSavedCardResult {
  ok: boolean;
  chargeId?: string;
  errorMessage?: string;
}

/**
 * Ejecuta un cobro One-Click usando el `culqiCardId` (crd_...) guardado,
 * evitando que el usuario vuelva a digitar su tarjeta.
 */
export async function chargeSavedCulqiCard(params: {
  config?: CulqiGatewayConfig;
  culqiCardId?: string;
  amountSoles: number;
  email: string;
  description?: string;
  customerName?: string;
  customerPhone?: string;
}): Promise<ChargeSavedCardResult> {
  const cardId = (params.culqiCardId || '').trim();
  const amountCents = Math.max(100, Math.round(params.amountSoles * 100));
  const hasRealKey = isRealCulqiPublicKey(resolveCulqiPublicKey(params.config));

  if (hasRealKey) {
    if (!cardId || cardId.startsWith('crd_sandbox_')) {
      return {
        ok: false,
        errorMessage:
          'Esta tarjeta fue guardada en modo prueba. Elimínala en tu perfil y vuelve a registrarla para pagar en 1 clic.',
      };
    }
    showCulqiProcessingOverlay({
      title: 'Procesando pago en 1 clic...',
      subtitle: 'Estamos confirmando el cargo en tu tarjeta guardada con Culqi.',
    });
    try {
      const chargeEndpoint = params.config?.backendChargeEndpoint?.trim() || '/api/culqi-pay.php';
      const customerToken =
        typeof window !== 'undefined'
          ? window.localStorage.getItem('kh_store_customer_token_v1') || ''
          : '';
      const headers: Record<string, string> = { 'Content-Type': 'application/json' };
      if (customerToken) {
        headers['X-Customer-Token'] = customerToken;
      }
      const resp = await fetch(chargeEndpoint, {
        method: 'POST',
        headers,
        body: JSON.stringify({
          mode: 'charge_saved',
          amountCents,
          currencyCode: 'PEN',
          email: params.email.trim(),
          sourceId: cardId,
          description: params.description || 'Pedido Pizza Khalessi',
          customerName: params.customerName || '',
          customerPhone: params.customerPhone || '',
        }),
      });
      const ct = resp.headers.get('content-type') || '';
      const data = ct.includes('application/json') ? await resp.json() : null;
      if (resp.ok && data?.ok && data?.chargeId) {
        return { ok: true, chargeId: data.chargeId };
      }
      return {
        ok: false,
        errorMessage: data?.error || 'No se pudo procesar el cobro con tu tarjeta guardada.',
      };
    } catch {
      return {
        ok: false,
        errorMessage: 'Error de conexión al procesar el pago con tarjeta guardada.',
      };
    } finally {
      hideCulqiProcessingOverlay();
    }
  }

  // Modo Sandbox / Demo: aprobación instantánea sin re-digitar
  const rand = Math.random().toString(36).slice(2, 10).toUpperCase();
  return {
    ok: true,
    chargeId: `chg_sandbox_${rand}`,
  };
}
