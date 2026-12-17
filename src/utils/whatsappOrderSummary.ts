import { Order } from '../types/catalog';
import { CompanyInfo, Tenant } from '../types/settings';
import { formatOrderItemBreakdownLines } from './orderItemSummary';

const formatSoles = (amount: number) => `S/ ${Number(amount || 0).toFixed(2)}`;

const normalizePeruvianMobile = (raw?: string | null): string => {
  const digits = String(raw || '').replace(/\D/g, '');
  if (digits.length === 9 && digits.startsWith('9')) return `51${digits}`;
  if (digits.length === 11 && digits.startsWith('519')) return digits;
  return '';
};

/**
 * Resuelve el número WhatsApp destino priorizando estrictamente el campo
 * "WhatsApp de la Sede" (operations.whatsappNumber) de la sucursal asignada.
 */
export function resolveBranchWhatsAppDigits(
  branch?: Tenant | null,
  companyInfo?: Partial<CompanyInfo> | null
): string {
  const branchCandidates = [
    branch?.operations?.whatsappNumber,
    branch?.operations?.phone,
  ];
  const companyCandidates = [
    companyInfo?.phone,
    companyInfo?.socialLinks?.whatsapp,
  ];

  // 1) Prioridad absoluta: WhatsApp móvil de la sucursal asignada
  for (const c of branchCandidates) {
    const mobile = normalizePeruvianMobile(c);
    if (mobile) return mobile;
  }

  // 2) Fallback: WhatsApp móvil de la empresa
  for (const c of companyCandidates) {
    const mobile = normalizePeruvianMobile(c);
    if (mobile) return mobile;
  }

  // 3) Último recurso: cualquier número internacional de 10+ dígitos
  for (const c of [...branchCandidates, ...companyCandidates]) {
    const digits = String(c || '').replace(/\D/g, '');
    if (digits.length >= 10) return digits;
  }

  return '';
}

export interface WhatsAppOrderSummaryParams {
  order: Order;
  branchName?: string | null;
  deliveryType: 'delivery' | 'recojo' | 'mesa';
  address?: string;
  reference?: string;
  gpsCoords?: { lat: number; lng: number } | null;
  needsManualCoverageCheck?: boolean;
  paymentRef?: string;
  cashTendered?: string;
  couponCode?: string;
}

/**
 * Construye un resumen estructurado y limpio para WhatsApp usando símbolos
 * Unicode BMP (✓, ━, ▪, •, —) que jamás se corrompen como «?» en Android/iOS/Desktop.
 * Funciona igual para todos los métodos de pago (Culqi, Yape/Plin, Transferencia, Efectivo).
 */
export function buildWhatsAppOrderSummary(params: WhatsAppOrderSummaryParams): string {
  const {
    order,
    branchName,
    deliveryType,
    address,
    reference,
    gpsCoords,
    needsManualCoverageCheck,
    paymentRef,
    cashTendered,
    couponCode,
  } = params;

  const cleanOrderNum = String(order.orderNumber || '').replace(/^#+/, '');
  const cleanRef = String(paymentRef || order.flowReference || order.mercadoPagoReference || order.culqiReference || '').trim();
  const cleanCustomer = String(order.customerName || '').trim();
  const lines: string[] = [];

  if (cleanCustomer) {
    lines.push(`Listo *${cleanCustomer}*, tu pedido *#${cleanOrderNum}* quedó confirmado ✓`);
  } else {
    lines.push(`*✓ PEDIDO CONFIRMADO #${cleanOrderNum}*`);
  }
  lines.push('━━━━━━━━━━━━━━━━━━━━');
  if (branchName) lines.push(`▪ *Sede:* ${branchName}`);
  if (cleanCustomer) {
    lines.push(
      `▪ *Cliente:* ${cleanCustomer}${order.customerDni ? ` (DNI ${order.customerDni})` : ''}`
    );
  }
  if (order.customerPhone?.trim()) {
    lines.push(`▪ *Celular:* ${order.customerPhone.trim()}`);
  }

  lines.push('');
  lines.push('*DETALLE DEL PEDIDO*');
  (order.items || []).forEach((it, idx) => {
    const sizeStr = it.size?.name ? ` (${it.size.name})` : '';
    lines.push(
      `${idx + 1}. *${it.quantity}x ${it.productName}*${sizeStr} — *${formatSoles(it.totalPrice)}*`
    );
    if (it.halfAndHalf?.firstHalfName && it.halfAndHalf?.secondHalfName) {
      lines.push(
        `   • Mitades: ${it.halfAndHalf.firstHalfName} / ${it.halfAndHalf.secondHalfName}`
      );
    }
    const breakdownLines = formatOrderItemBreakdownLines(it, {
      currencySymbol: 'S/',
      showPrices: true,
      indent: '   ',
      includeAdditionalsHeader: true,
    });
    breakdownLines.forEach((line) => lines.push(line));
    if (it.notes?.trim()) {
      lines.push(`   • Nota: ${it.notes.trim()}`);
    }
  });

  lines.push('');
  lines.push('━━━━━━━━━━━━━━━━━━━━');

  const deliveryLabel =
    deliveryType === 'recojo'
      ? 'Recojo en sucursal'
      : deliveryType === 'mesa'
        ? `Consumo en mesa${order.tableNumber ? ` (${order.tableNumber})` : ''}`
        : 'Delivery';
  lines.push(`▪ *Entrega:* ${deliveryLabel}`);

  if (deliveryType === 'delivery') {
    const resolvedAddr = String(address ?? order.deliveryAddress ?? '').trim();
    if (resolvedAddr) {
      lines.push(`▪ *Dirección:* ${resolvedAddr}`);
    }
    const cleanReference = String(reference ?? '').trim();
    if (cleanReference) {
      lines.push(`▪ *Referencia:* ${cleanReference}`);
    }
    if (needsManualCoverageCheck) {
      lines.push('▪ *Cobertura:* Validar zona de envío');
    }
    if (gpsCoords) {
      lines.push(`▪ *GPS:* https://maps.google.com/?q=${gpsCoords.lat},${gpsCoords.lng}`);
    }
  }

  lines.push('');

  // Formato limpio del método de pago sin duplicaciones
  let paymentLine = '';
  let needsProofReminder = false;

  if (order.paymentMethod === 'flow') {
    const refPart = cleanRef && !/^efectivo/i.test(cleanRef) ? ` · Ref: ${cleanRef}` : '';
    const statusLabel = order.paymentStatus === 'pagado' ? 'Pagado' : 'Pendiente';
    paymentLine = `Flow Perú (${statusLabel})${refPart}`;
  } else if (order.paymentMethod === 'mercadopago') {
    const refPart = cleanRef && !/^efectivo/i.test(cleanRef) ? ` · Ref: ${cleanRef}` : '';
    const statusLabel = order.paymentStatus === 'pagado' ? 'Pagado' : 'Pendiente';
    paymentLine = `Mercado Pago (${statusLabel})${refPart}`;
  } else if (order.paymentMethod === 'culqi' || order.paymentMethod === 'tarjeta') {
    const refPart = cleanRef && !/^efectivo/i.test(cleanRef) ? ` · Ref: ${cleanRef}` : '';
    paymentLine = `Tarjeta / Pago Online (Pagado)${refPart}`;
  } else if (order.paymentMethod === 'yape_plin') {
    const isScreenshotFlow = !cleanRef || cleanRef.toLowerCase().includes('constancia por whatsapp');
    if (isScreenshotFlow) {
      paymentLine = 'Yape / Plin (Envío de captura)';
      needsProofReminder = true;
    } else {
      const opClean = cleanRef.replace(/^Op:\s*/i, '');
      paymentLine = `Yape / Plin (Pagado · Op: ${opClean})`;
    }
  } else if (order.paymentMethod === 'transferencia') {
    const isScreenshotFlow = !cleanRef || cleanRef.toLowerCase().includes('constancia por whatsapp');
    if (isScreenshotFlow) {
      paymentLine = 'Transferencia Bancaria (Envío de captura)';
      needsProofReminder = true;
    } else {
      const opClean = cleanRef.replace(/^Op:\s*/i, '');
      paymentLine = `Transferencia Bancaria (Pagado · Op: ${opClean})`;
    }
  } else {
    const tenderedClean = String(cashTendered || '').trim();
    paymentLine = tenderedClean
      ? `Efectivo (Contra entrega · Paga con S/ ${tenderedClean})`
      : 'Efectivo (Contra entrega)';
  }

  lines.push(`▪ *Pago:* ${paymentLine}`);
  if (needsProofReminder) {
    lines.push('_Adjunta aquí tu captura de pago para acelerar la preparación._');
  }

  lines.push('');
  lines.push(`▪ *Subtotal:* ${formatSoles(order.subtotal ?? order.total)}`);
  if (deliveryType === 'delivery') {
    lines.push(
      `▪ *Delivery:* ${
        needsManualCoverageCheck
          ? 'Por confirmar'
          : order.deliveryFee > 0
            ? formatSoles(order.deliveryFee)
            : 'Gratis'
      }`
    );
  }
  if (order.discount > 0) {
    const couponLabel = couponCode?.trim() ? ` (${couponCode.trim().toUpperCase()})` : '';
    lines.push(`▪ *Descuento${couponLabel}:* -${formatSoles(order.discount)}`);
  }
  lines.push(`*TOTAL A PAGAR: ${formatSoles(order.total)}*`);

  return lines.join('\n');
}

export function buildWhatsAppSendUrl(phoneDigits: string, messageText: string): string {
  const digits = String(phoneDigits || '').replace(/\D/g, '');
  if (!digits) return '';
  return `https://api.whatsapp.com/send?phone=${digits}&text=${encodeURIComponent(messageText)}`;
}
