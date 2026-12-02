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
      order?: { id: string; payment_code?: string };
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

export interface CulqiCheckoutResult {
  ok: boolean;
  referenceId?: string;
  methodUsed?: 'tarjeta' | 'yape';
  errorMessage?: string;
  alreadyCharged?: boolean;
}

export async function openOfficialCulqiCheckout(params: {
  config: CulqiGatewayConfig;
  storeTitle: string;
  amountSoles: number;
  accentColor: string;
  logoUrl?: string;
  skipBackendCharge?: boolean;
  customerEmail?: string;
  customerName?: string;
  customerPhone?: string;
}): Promise<CulqiCheckoutResult> {
  const loaded = await ensureCulqiScriptLoaded();
  if (!loaded || !window.Culqi) {
    return {
      ok: false,
      errorMessage: 'No se pudo cargar el script oficial de Culqi Checkout v4. Verifica tu conexión.',
    };
  }

  const amountCents = Math.max(100, Math.round(params.amountSoles * 100));

  // En Culqi Checkout v4, pasar `order` (ord_live_... / ord_test_...) en Culqi.settings habilita Yape y Multipagos
  let culqiOrderId: string | undefined;
  const wantsOrderMethods =
    Boolean(params.config.yapeEnabled) ||
    Boolean(params.config.billeteraEnabled) ||
    Boolean(params.config.multipayEnabled);

  if (wantsOrderMethods) {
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
        }
      }
    } catch {
      // Fallback limpio: si la cuenta no tiene Orders API habilitado, continuar con pago de tarjeta / Yape estándar
    }
  }

  return new Promise(resolve => {
    let settled = false;
    let frameSeen = false;
    let closeWatcher: number | null = null;
    const finish = (result: {
      ok: boolean;
      referenceId?: string;
      methodUsed?: 'tarjeta' | 'yape';
      errorMessage?: string;
      alreadyCharged?: boolean;
    }) => {
      if (settled) return;
      settled = true;
      if (closeWatcher !== null) {
        window.clearInterval(closeWatcher);
        closeWatcher = null;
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
        if (closeWatcher !== null) {
          window.clearInterval(closeWatcher);
          closeWatcher = null;
        }
        const orderId = culqi.order.id;
        culqi.close();
        finish({
          ok: true,
          referenceId: orderId,
          methodUsed: 'yape',
        });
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
    window.Culqi!.options({
      lang: 'es',
      installments: false,
      paymentMethods: {
        tarjeta: true,
        yape: Boolean(params.config.yapeEnabled),
        billetera: Boolean(culqiOrderId && params.config.billeteraEnabled),
        bancaMovil: Boolean(culqiOrderId && params.config.multipayEnabled),
        agente: Boolean(culqiOrderId && params.config.multipayEnabled),
        cuotealo: Boolean(culqiOrderId && params.config.multipayEnabled),
      },
      style: {
        logo: params.logoUrl || undefined,
        bannerColor: params.accentColor,
        buttonBackground: params.accentColor,
        menuColor: params.accentColor,
        linksColor: params.accentColor,
        priceColor: params.accentColor,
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

  if (!isNational && params.distanceKm !== null && params.distanceKm > maxRadius) {
    return {
      feeSoles: tariff?.baseFallbackFeeSoles ?? 5,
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
    const fallback = tariff?.baseFallbackFeeSoles ?? 15.0;
    return {
      feeSoles: Number(fallback.toFixed(2)),
      matchedBracketLabel: 'Envío a Nivel Nacional',
      isFreeBySubtotal: false,
      isOutOfRange: false,
    };
  }

  if (!tariff || !tariff.enabled || params.distanceKm === null) {
    const fallback = tariff?.baseFallbackFeeSoles ?? 5.0;
    return {
      feeSoles: Number(fallback.toFixed(2)),
      matchedBracketLabel:
        params.distanceKm === null ? 'Tarifa base referencial (activa tu GPS)' : 'Tarifa plana de envío',
      isFreeBySubtotal: false,
      isOutOfRange: false,
    };
  }

  const dist = params.distanceKm;
  const sorted = [...tariff.brackets].sort((a, b) => a.minKm - b.minKm);
  const matched = sorted.find(b => dist >= b.minKm && dist <= b.maxKm);

  if (matched) {
    return {
      feeSoles: Number(matched.feeSoles.toFixed(2)),
      matchedBracketLabel: `Tramo ${matched.minKm}–${matched.maxKm} km (${dist.toFixed(1)} km)`,
      isFreeBySubtotal: false,
      isOutOfRange: false,
    };
  }

  const highest = sorted[sorted.length - 1];
  if (highest && dist > highest.maxKm) {
    const extraKm = Math.ceil(dist - highest.maxKm);
    const computed = highest.feeSoles + extraKm * (tariff.extraPerKmSoles || 1.5);
    return {
      feeSoles: Number(computed.toFixed(2)),
      matchedBracketLabel: `${dist.toFixed(1)} km (Base + ${extraKm} km extra)`,
      isFreeBySubtotal: false,
      isOutOfRange: false,
    };
  }

  return {
    feeSoles: Number((tariff.baseFallbackFeeSoles || 5).toFixed(2)),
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
    try {
      const chargeEndpoint = params.config?.backendChargeEndpoint?.trim() || '/api/culqi-pay.php';
      const resp = await fetch(chargeEndpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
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
    }
  }

  // Modo Sandbox / Demo: aprobación instantánea sin re-digitar
  const rand = Math.random().toString(36).slice(2, 10).toUpperCase();
  return {
    ok: true,
    chargeId: `chg_sandbox_${rand}`,
  };
}
