import { Order, OrderItem } from '../types/catalog';
import { DEFAULT_THERMAL_CONFIG, ThermalPrintConfig } from '../types/thermal';
import { buildOrderItemBreakdown } from './orderItemSummary';

export type { ThermalPrintConfig };

const STORAGE_KEY = 'kh_thermal_print_config';

const LEGACY_PLACEHOLDERS = {
  businessName: ['GASTRO RESTAURANTE', 'GASTROERP'],
  slogan: ['El verdadero sabor al horno de piedra'],
  ruc: ['RUC 20608945123', '20608945123'],
  address: ['Av. Primavera 1024, Santiago de Surco - Lima'],
  phone: ['Central: (01) 748-9000 · WhatsApp: 998-289-752'],
  wifiInfo: ['WiFi Clientes: Gastro_Guest (Clave: pizza2026)'],
};

function isLegacyPlaceholder(val: string | undefined, list: string[]): boolean {
  const clean = String(val || '').trim();
  if (!clean) return true;
  return list.some((p) => p.toLowerCase() === clean.toLowerCase());
}

export interface LiveBusinessTicketProfile {
  brandName: string;
  legalName: string;
  logoUrl: string;
  ruc: string;
  branchName: string;
  address: string;
  phone: string;
  website: string;
  wallet?: {
    provider: string;
    phone: string;
    holderName: string;
    qrImageUrl?: string;
  };
}

export interface LiveBusinessProfileSource {
  companyInfo?: Record<string, any>;
  customization?: Record<string, any>;
  tenants?: Array<Record<string, any>>;
  activeTenantId?: string;
  orderTenantId?: string;
}

export function buildLiveBusinessProfile(
  source: LiveBusinessProfileSource
): LiveBusinessTicketProfile {
  const company = source.companyInfo || {};
  const cust = source.customization || {};
  const tenants: Array<Record<string, any>> = Array.isArray(source.tenants) ? source.tenants : [];
  const targetTenantId = source.orderTenantId || source.activeTenantId || tenants[0]?.id;
  const tenant = tenants.find((t) => t?.id === targetTenantId) || tenants[0] || {};
  const ops = tenant?.operations || {};

  const wallets: Array<Record<string, any>> = Array.isArray(company.wallets) ? company.wallets : [];
  const matchedWallet =
    wallets.find((w) => w && (!w.branchId || w.branchId === targetTenantId)) || wallets[0];

  const brandName = String(
    company.commercialName || cust.appName || company.legalName || ''
  ).trim();
  const legalName = String(company.legalName || '').trim();
  const logoUrl = String(
    cust.logoLight || cust.storeHeaderLogo || cust.logoDark || cust.favicon || ''
  ).trim();
  const rawRuc = String(company.taxId || company.ruc || '').trim();
  const ruc = rawRuc ? (rawRuc.toUpperCase().startsWith('RUC') ? rawRuc : `RUC ${rawRuc}`) : '';
  const branchName = String(tenant.name || '').trim();
  const address = String(ops.address || company.address || company.fiscalAddress || '').trim();
  const phoneParts = [
    ops.phone ? `Tel: ${String(ops.phone).trim()}` : '',
    company.phone && String(company.phone).trim() !== String(ops.phone || '').trim()
      ? `Central: ${String(company.phone).trim()}`
      : '',
  ].filter(Boolean);
  const phone = phoneParts.join(' · ');
  const rawCanonical = String(cust.seo?.canonicalUrl || '').trim();
  const website = String(
    company.website || (rawCanonical && !/gastroerp\.com/i.test(rawCanonical) ? rawCanonical : '')
  ).trim();

  return {
    brandName,
    legalName,
    logoUrl,
    ruc,
    branchName,
    address,
    phone,
    website,
    wallet: matchedWallet
      ? {
          provider: String(matchedWallet.provider || 'Yape / Plin'),
          phone: String(matchedWallet.phone || ''),
          holderName: String(matchedWallet.holderName || ''),
          qrImageUrl: matchedWallet.qrImageUrl ? String(matchedWallet.qrImageUrl) : undefined,
        }
      : undefined,
  };
}

export function resolveLiveBusinessProfile(orderTenantId?: string): LiveBusinessTicketProfile {
  const fallback: LiveBusinessTicketProfile = {
    brandName: '',
    legalName: '',
    logoUrl: '',
    ruc: '',
    branchName: '',
    address: '',
    phone: '',
    website: '',
  };
  if (typeof window === 'undefined') return fallback;
  try {
    const raw = localStorage.getItem('gastro_erp_settings_v3');
    if (!raw) return fallback;
    const parsed = JSON.parse(raw) as Record<string, any>;
    return buildLiveBusinessProfile({
      companyInfo: parsed?.companyInfo,
      customization: parsed?.customization,
      tenants: parsed?.tenants,
      activeTenantId: parsed?.activeTenantId,
      orderTenantId,
    });
  } catch {
    return fallback;
  }
}

function escapeHtml(str: string): string {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export function getThermalConfig(): ThermalPrintConfig {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      const merged: ThermalPrintConfig = {
        ...DEFAULT_THERMAL_CONFIG,
        ...parsed,
        receipt: { ...DEFAULT_THERMAL_CONFIG.receipt, ...(parsed.receipt || {}) },
        comanda: { ...DEFAULT_THERMAL_CONFIG.comanda, ...(parsed.comanda || {}) },
      };

      // Auto-migrate legacy v1 configs (monospace + hardcoded GASTROERP placeholders) to modern v2 design
      if (!parsed.schemaVersion || Number(parsed.schemaVersion) < 2) {
        merged.schemaVersion = 2;
        merged.fontFamily = 'sans-serif';
        if (isLegacyPlaceholder(merged.receipt.businessName, LEGACY_PLACEHOLDERS.businessName)) {
          merged.receipt.businessName = '';
        }
        if (isLegacyPlaceholder(merged.receipt.slogan, LEGACY_PLACEHOLDERS.slogan)) {
          merged.receipt.slogan = '';
        }
        if (isLegacyPlaceholder(merged.receipt.ruc, LEGACY_PLACEHOLDERS.ruc)) {
          merged.receipt.ruc = '';
        }
        if (isLegacyPlaceholder(merged.receipt.address, LEGACY_PLACEHOLDERS.address)) {
          merged.receipt.address = '';
        }
        if (isLegacyPlaceholder(merged.receipt.phone, LEGACY_PLACEHOLDERS.phone)) {
          merged.receipt.phone = '';
        }
        if (isLegacyPlaceholder(merged.receipt.wifiInfo, LEGACY_PLACEHOLDERS.wifiInfo)) {
          merged.receipt.wifiInfo = '';
        }
        saveThermalConfig(merged);
      }

      return merged;
    }
  } catch (e) {
    console.error('Error reading thermal print config', e);
  }
  return DEFAULT_THERMAL_CONFIG;
}

export function saveThermalConfig(config: ThermalPrintConfig): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(config));
  } catch (e) {
    console.error('Error saving thermal print config', e);
  }
}

export function stripEmojis(str: string): string {
  return (str || '')
    .replace(
      /[\u{1F300}-\u{1F9FF}\u{2600}-\u{26FF}\u{2700}-\u{27BF}\u{1F100}-\u{1F1FF}\u{1F200}-\u{1F2FF}\u{1F600}-\u{1F64F}\u{1F680}-\u{1F6FF}\u{1FA00}-\u{1FA6F}\u{1FA70}-\u{1FAFF}\u{2300}-\u{23FF}\u{2B50}\u{203C}\u{2049}\u{2194}-\u{2199}\u{21A9}-\u{21AA}\u{2934}-\u{2935}\u{25AA}-\u{25AB}\u{25B6}\u{25C0}\u{25FB}-\u{25FE}]/gu,
      ''
    )
    .trim();
}

/** Limpia referencias de entrega manteniendo como máximo un único enlace GPS. */
export function cleanDeliveryReference(raw?: string): string {
  const parts = String(raw || '')
    .split(/\s*·\s*/)
    .map((p) => p.trim())
    .filter(Boolean);
  const textParts: string[] = [];
  let lastGps = '';
  for (const p of parts) {
    if (/^GPS:\s*https?:\/\//i.test(p)) {
      lastGps = p;
    } else if (!textParts.includes(p)) {
      textParts.push(p);
    }
  }
  if (lastGps) textParts.push(lastGps);
  return textParts.join(' · ');
}

export function printThermalTicket(
  type: 'receipt' | 'comanda',
  order: Partial<Order> & { items: OrderItem[]; total: number },
  customConfig?: ThermalPrintConfig,
  liveProfileOverride?: LiveBusinessTicketProfile
): void {
  const config = customConfig || getThermalConfig();
  const live = liveProfileOverride || resolveLiveBusinessProfile(order.tenantId);
  const widthMm = config.paperWidth === '58mm' ? '54mm' : '76mm';
  const fontSize =
    config.density === 'compact' ? '11px' : config.density === 'expanded' ? '13.5px' : '12px';
  const fontFamily =
    config.fontFamily === 'monospace'
      ? "'JetBrains Mono', 'Cascadia Mono', 'Consolas', 'Courier New', monospace"
      : "'Inter', 'Segoe UI', system-ui, -apple-system, BlinkMacSystemFont, sans-serif";

  const orderNum = order.orderNumber || '#000';
  const dateStr = order.createdAt
    ? new Date(order.createdAt).toLocaleString('es-PE', {
        day: '2-digit',
        month: '2-digit',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
      })
    : new Date().toLocaleString('es-PE', {
        day: '2-digit',
        month: '2-digit',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
      });
  const channelLabel =
    order.channel === 'pos-salon'
      ? `SALÓN${order.tableNumber ? ` · MESA ${order.tableNumber}` : ''}`
      : order.channel === 'pos-takeaway'
      ? 'PARA LLEVAR'
      : order.channel === 'pos-delivery'
      ? 'DELIVERY POS'
      : order.channel === 'online'
      ? 'TIENDA WEB'
      : 'VENTA DIRECTA';

  let htmlContent = '';

  if (type === 'receipt') {
    const r = config.receipt;
    const resolvedBrand =
      (!isLegacyPlaceholder(r.businessName, LEGACY_PLACEHOLDERS.businessName) && r.businessName.trim()) ||
      live.brandName ||
      'MI RESTAURANTE';
    const resolvedSlogan = !isLegacyPlaceholder(r.slogan, LEGACY_PLACEHOLDERS.slogan)
      ? r.slogan.trim()
      : '';
    const resolvedRuc =
      (!isLegacyPlaceholder(r.ruc, LEGACY_PLACEHOLDERS.ruc) && r.ruc.trim()) || live.ruc;
    const resolvedAddress =
      (!isLegacyPlaceholder(r.address, LEGACY_PLACEHOLDERS.address) && r.address.trim()) ||
      live.address;
    const resolvedPhone =
      (!isLegacyPlaceholder(r.phone, LEGACY_PLACEHOLDERS.phone) && r.phone.trim()) || live.phone;
    const resolvedWifi = !isLegacyPlaceholder(r.wifiInfo, LEGACY_PLACEHOLDERS.wifiInfo)
      ? r.wifiInfo.trim()
      : '';

    const paymentMethodLabels: Record<string, string> = {
      yape: 'Yape',
      plin: 'Plin',
      tarjeta: 'Tarjeta',
      culqi: 'Tarjeta / Culqi',
      mercadopago: 'Mercado Pago',
      flow: 'Flow Perú',
      culqi_card: 'Tarjeta Culqi',
      culqi_yape: 'Yape Culqi',
      efectivo: 'Efectivo',
      transferencia: 'Transferencia',
      mixto: 'Mixto',
    };
    const paymentMethodText = order.paymentMethod
      ? paymentMethodLabels[order.paymentMethod] || String(order.paymentMethod).replace(/_/g, ' ')
      : '';
    const paymentStatusText =
      order.paymentStatus === 'pagado'
        ? 'Pagado'
        : order.paymentStatus === 'pendiente'
        ? 'Pendiente'
        : order.paymentStatus === 'reembolsado'
        ? 'Reembolsado'
        : '';

    const subtotal = order.subtotal ?? Math.max(0, order.total - (order.deliveryFee || 0));
    const opGravada = order.total / 1.18;
    const igvAmount = order.total - opGravada;
    const tipAmount = order.total * ((r.tipPercentage || 10) / 100);

    htmlContent = `
      <div style="text-align: center; margin-bottom: 10px;">
        ${
          r.showLogo && live.logoUrl
            ? `<div style="margin-bottom: 5px;"><img src="${escapeHtml(live.logoUrl)}" alt="${escapeHtml(resolvedBrand)}" style="max-height: 44px; max-width: 140px; object-fit: contain; filter: grayscale(100%) contrast(1.25); display: inline-block;" /></div>`
            : ''
        }
        <div style="font-size: 17px; font-weight: 900; letter-spacing: -0.02em; text-transform: uppercase; line-height: 1.15;">
          ${escapeHtml(stripEmojis(resolvedBrand))}
        </div>
        ${
          live.legalName && live.legalName.toLowerCase() !== resolvedBrand.toLowerCase()
            ? `<div style="font-size: 9.5px; font-weight: 600; color: #333; margin-top: 1px;">${escapeHtml(stripEmojis(live.legalName))}</div>`
            : ''
        }
        ${
          resolvedSlogan
            ? `<div style="font-size: 10px; font-style: italic; color: #444; margin-top: 2px;">${escapeHtml(stripEmojis(resolvedSlogan))}</div>`
            : ''
        }
        ${
          resolvedRuc
            ? `<div style="font-size: 10.5px; font-weight: 700; margin-top: 3px; font-variant-numeric: tabular-nums;">${escapeHtml(stripEmojis(resolvedRuc))}</div>`
            : ''
        }
        ${
          live.branchName
            ? `<div style="font-size: 10px; font-weight: 700; margin-top: 2px;">Sede: ${escapeHtml(stripEmojis(live.branchName))}</div>`
            : ''
        }
        ${
          resolvedAddress
            ? `<div style="font-size: 9.5px; color: #222; margin-top: 1px;">${escapeHtml(stripEmojis(resolvedAddress))}</div>`
            : ''
        }
        ${
          resolvedPhone
            ? `<div style="font-size: 9.5px; color: #222; margin-top: 1px; font-variant-numeric: tabular-nums;">${escapeHtml(stripEmojis(resolvedPhone))}</div>`
            : ''
        }
      </div>

      <div style="border: 1.5px solid #111; border-radius: 8px; padding: 7px 9px; margin-bottom: 10px; font-size: 10.5px;">
        <div style="display: flex; justify-content: space-between; align-items: center; gap: 6px; margin-bottom: 4px; padding-bottom: 4px; border-bottom: 1px dashed #999;">
          ${r.showOrderNumber ? `<span style="font-size: 13px; font-weight: 900; letter-spacing: -0.02em; font-variant-numeric: tabular-nums;">${escapeHtml(orderNum)}</span>` : '<span></span>'}
          ${r.showChannel ? `<span style="background: #111; color: #fff; font-size: 9px; font-weight: 800; padding: 2px 6px; border-radius: 999px; letter-spacing: 0.04em;">${escapeHtml(channelLabel)}</span>` : ''}
        </div>
        ${r.showDateTime ? `<div style="display: flex; justify-content: space-between; gap: 6px; margin-top: 2px;"><span style="color: #444; font-weight: 600;">Fecha</span><span style="font-weight: 700; font-variant-numeric: tabular-nums;">${escapeHtml(dateStr)}</span></div>` : ''}
        ${r.showCustomer && order.customerName ? `<div style="display: flex; justify-content: space-between; gap: 6px; margin-top: 2px;"><span style="color: #444; font-weight: 600;">Cliente</span><span style="font-weight: 700; text-align: right;">${escapeHtml(order.customerName)}${order.customerDni ? ` · ${escapeHtml(order.customerDni)}` : ''}</span></div>` : ''}
        ${r.showCustomer && order.customerPhone ? `<div style="display: flex; justify-content: space-between; gap: 6px; margin-top: 2px;"><span style="color: #444; font-weight: 600;">Teléfono</span><span style="font-weight: 700; font-variant-numeric: tabular-nums;">${escapeHtml(order.customerPhone)}</span></div>` : ''}
        ${paymentMethodText ? `<div style="display: flex; justify-content: space-between; gap: 6px; margin-top: 2px;"><span style="color: #444; font-weight: 600;">Pago</span><span style="font-weight: 700; text-align: right;">${escapeHtml(paymentMethodText)}${paymentStatusText ? ` · ${escapeHtml(paymentStatusText)}` : ''}</span></div>` : ''}
        ${(order.flowReference || order.mercadoPagoReference || order.culqiReference) ? `<div style="margin-top: 2px; font-size: 9.5px; color: #333;"><span style="color: #444; font-weight: 600;">Ref. pago:</span> ${escapeHtml(order.flowReference || order.mercadoPagoReference || order.culqiReference || '')}</div>` : ''}
        ${order.deliveryAddress ? `<div style="margin-top: 3px; font-size: 10px;"><span style="color: #444; font-weight: 600;">Dirección:</span> <span style="font-weight: 600;">${escapeHtml(order.deliveryAddress)}</span></div>` : ''}
        ${order.deliveryReference ? `<div style="margin-top: 1px; font-size: 9.5px; color: #333;"><span style="color: #444; font-weight: 600;">Ref.:</span> ${escapeHtml(cleanDeliveryReference(order.deliveryReference))}</div>` : ''}
      </div>

      <table style="width: 100%; border-collapse: collapse; margin-bottom: 8px; font-size: 11px;">
        <thead>
          <tr style="border-bottom: 1.5px solid #111; text-align: left;">
            <th style="padding-bottom: 4px; font-size: 9.5px; font-weight: 800; letter-spacing: 0.05em; text-transform: uppercase;">Detalle</th>
            <th style="text-align: right; padding-bottom: 4px; font-size: 9.5px; font-weight: 800; letter-spacing: 0.05em; text-transform: uppercase;">Importe</th>
          </tr>
        </thead>
        <tbody>
          ${(order.items || [])
            .map((item) => {
              const qty = Math.max(1, Number(item.quantity) || 1);
              const lineTotal = Number(item.totalPrice || item.unitPrice * qty);
              const bd = r.showItemModifiers ? buildOrderItemBreakdown(item) : null;
              const additionalsTotal = bd
                ? bd.additionalItems.reduce((acc, a) => acc + Number(a.price || 0) * qty, 0)
                : 0;
              const showSplit = additionalsTotal > 0 && lineTotal >= additionalsTotal;
              const baseLineTotal = showSplit ? Number((lineTotal - additionalsTotal).toFixed(2)) : lineTotal;
              const modHtml = bd && bd.hasDetails
                ? (() => {
                    const parts: string[] = [];
                    bd.groupedSelections.forEach((g) => {
                      const vals = g.items
                        .map((x) => `${escapeHtml(stripEmojis(x.label))}${!showSplit && x.priceDelta > 0 ? ` (+S/ ${x.priceDelta.toFixed(2)})` : ''}`)
                        .join(' · ');
                      parts.push(`<div style="font-size: 9.5px; color: #222; padding-left: 8px; margin-top: 1px;"><strong>${escapeHtml(stripEmojis(g.groupName))}:</strong> ${vals}</div>`);
                    });
                    if (bd.includedItems.length > 0) {
                      parts.push(`<div style="font-size: 9.5px; color: #222; padding-left: 8px; margin-top: 1px;"><strong>Incluye:</strong> ${bd.includedItems.map((x) => escapeHtml(stripEmojis(x.label))).join(' + ')}</div>`);
                    }
                    if (bd.additionalItems.length > 0) {
                      parts.push(`<div style="font-size: 9px; font-weight: 800; color: #111; padding-left: 8px; margin-top: 2px;">+ Adicionales:</div>`);
                      bd.additionalItems.forEach((a) => {
                        const qtyPrefix = a.quantity > 1 ? `${a.quantity}x ` : '';
                        const addAmount = Number(a.price || 0) * qty;
                        if (showSplit && addAmount > 0) {
                          parts.push(`<div style="display: flex; justify-content: space-between; gap: 6px; font-size: 9.5px; color: #222; padding-left: 12px;"><span>· ${qtyPrefix}${escapeHtml(stripEmojis(a.label))}</span><span style="font-weight: 700; white-space: nowrap;">S/ ${addAmount.toFixed(2)}</span></div>`);
                        } else {
                          const priceStr = addAmount > 0 ? ` (+S/ ${addAmount.toFixed(2)})` : '';
                          parts.push(`<div style="font-size: 9.5px; color: #222; padding-left: 12px;">· ${qtyPrefix}${escapeHtml(stripEmojis(a.label))}${priceStr}</div>`);
                        }
                      });
                    }
                    return parts.join('');
                  })()
                : '';
              return `
            <tr style="border-bottom: 1px dashed #ccc;">
              <td colspan="2" style="padding: 5px 0; vertical-align: top;">
                <div style="display: flex; justify-content: space-between; gap: 6px; align-items: flex-start;">
                  <div style="font-weight: 700; line-height: 1.25;">
                    <span style="display: inline-block; font-weight: 900; margin-right: 3px; font-variant-numeric: tabular-nums;">${qty}x</span>${escapeHtml(item.productName)}
                    ${r.showItemSizes && item.size ? `<span style="font-size: 10px; font-weight: 600; color: #333;"> (${escapeHtml(item.size.name)})</span>` : ''}
                  </div>
                  <span style="white-space: nowrap; font-weight: 800; font-variant-numeric: tabular-nums;">S/ ${baseLineTotal.toFixed(2)}</span>
                </div>
                ${
                  item.halfAndHalf
                    ? `<div style="font-size: 9.5px; color: #333; padding-left: 8px; margin-top: 1px;">½ ${escapeHtml(item.halfAndHalf.firstHalfName)} + ½ ${escapeHtml(item.halfAndHalf.secondHalfName)}</div>`
                    : ''
                }
                ${modHtml}
                ${
                  r.showItemNotes && item.notes
                    ? `<div style="font-size: 9.5px; font-style: italic; color: #333; padding-left: 8px; margin-top: 2px;">Nota: ${escapeHtml(item.notes)}</div>`
                    : ''
                }
              </td>
            </tr>
          `;
            })
            .join('')}
        </tbody>
      </table>

      <div style="padding-top: 2px; margin-bottom: 10px; font-size: 10.5px; font-variant-numeric: tabular-nums;">
        ${r.showSubtotal ? `<div style="display: flex; justify-content: space-between; margin-bottom: 2px;"><span style="color: #444;">Subtotal</span><span style="font-weight: 700;">S/ ${subtotal.toFixed(2)}</span></div>` : ''}
        ${r.showDeliveryFee && order.deliveryFee && order.deliveryFee > 0 ? `<div style="display: flex; justify-content: space-between; margin-bottom: 2px;"><span style="color: #444;">Delivery</span><span style="font-weight: 700;">S/ ${order.deliveryFee.toFixed(2)}</span></div>` : ''}
        ${r.showDiscount && order.discount && order.discount > 0 ? `<div style="display: flex; justify-content: space-between; margin-bottom: 2px;"><span style="color: #444;">Descuento</span><span style="font-weight: 700;">- S/ ${order.discount.toFixed(2)}</span></div>` : ''}
        ${r.showIgvBreakdown ? `<div style="display: flex; justify-content: space-between; margin-bottom: 2px; font-size: 9.5px; color: #444;"><span>Op. Gravada</span><span>S/ ${opGravada.toFixed(2)}</span></div><div style="display: flex; justify-content: space-between; margin-bottom: 2px; font-size: 9.5px; color: #444;"><span>IGV (18%)</span><span>S/ ${igvAmount.toFixed(2)}</span></div>` : ''}
        <div style="display: flex; justify-content: space-between; align-items: center; background: #111; color: #fff; border-radius: 6px; padding: 6px 9px; margin-top: 5px; font-size: 13.5px; font-weight: 900;">
          <span>TOTAL A PAGAR</span>
          <span>S/ ${order.total.toFixed(2)}</span>
        </div>
        ${r.showTipSuggestion ? `<div style="display: flex; justify-content: space-between; font-size: 9.5px; font-style: italic; color: #444; margin-top: 4px;"><span>Propina sugerida (${r.tipPercentage}%)</span><span>S/ ${tipAmount.toFixed(2)}</span></div>` : ''}
      </div>

      <div style="text-align: center; border-top: 1px dashed #888; padding-top: 7px; font-size: 9.5px;">
        ${resolvedWifi ? `<div style="margin-bottom: 3px; color: #333;">${escapeHtml(resolvedWifi)}</div>` : ''}
        ${r.footerMessage ? `<div style="font-weight: 700; margin-bottom: 5px; color: #111;">${escapeHtml(r.footerMessage)}</div>` : ''}
        ${
          r.showQrCode && live.wallet
            ? `<div style="margin-top: 4px; display: inline-block; padding: 6px 10px; border: 1.5px solid #111; border-radius: 8px;">
                ${
                  live.wallet.qrImageUrl
                    ? `<img src="${escapeHtml(live.wallet.qrImageUrl)}" alt="QR ${escapeHtml(live.wallet.provider)}" style="width: 82px; height: 82px; object-fit: contain; display: block; margin: 0 auto 4px;" />`
                    : ''
                }
                <div style="font-size: 9px; font-weight: 900; text-transform: uppercase;">${escapeHtml(live.wallet.provider)}: ${escapeHtml(live.wallet.phone)}</div>
                ${live.wallet.holderName ? `<div style="font-size: 8.5px; color: #333;">${escapeHtml(live.wallet.holderName)}</div>` : ''}
               </div>`
            : ''
        }
        ${live.website ? `<div style="margin-top: 5px; font-size: 8.5px; color: #555;">${escapeHtml(live.website)}</div>` : ''}
      </div>
    `;
  } else {
    // Comanda Cocina / Horno
    const c = config.comanda;
    htmlContent = `
      <div style="text-align: center; border-bottom: 2px solid #000; padding-bottom: 4px; margin-bottom: 6px;">
        <div style="font-size: 16px; font-weight: 900; letter-spacing: 1px;">*** COMANDA DE ${c.headerStation} ***</div>
        ${c.showBigOrderNumber ? `<div style="font-size: 24px; font-weight: 900; margin: 2px 0;">${orderNum}</div>` : ''}
        ${
          c.showTableHighlight && order.tableNumber
            ? `<div style="display: inline-block; font-size: 18px; font-weight: 900; padding: 2px 8px; border: 2px solid #000; margin-top: 2px;">MESA: ${order.tableNumber}</div>`
            : ''
        }
      </div>

      <div style="border-bottom: 1px dashed #000; padding-bottom: 4px; margin-bottom: 6px; font-size: 11px;">
        ${c.showOrderTime ? `<div><strong>HORA:</strong> ${dateStr}</div>` : ''}
        ${c.showChannelBadge ? `<div><strong>CANAL:</strong> ${channelLabel}</div>` : ''}
        ${order.customerName ? `<div><strong>CLIENTE:</strong> ${order.customerName}</div>` : ''}
      </div>

      <div style="margin-bottom: 8px;">
        ${(order.items || [])
          .map(
            (item) => `
          <div style="border-bottom: 1px dashed #666; padding: 4px 0;">
            <div style="font-size: 14px; font-weight: 900;">
              ${item.quantity} x ${item.productName}
              ${item.size ? `<span style="font-size: 12px; font-weight: bold;"> (${item.size.name})</span>` : ''}
            </div>
            ${
              item.halfAndHalf
                ? `<div style="font-size: 12px; font-weight: bold; padding-left: 8px;">[1/2] ${stripEmojis(item.halfAndHalf.firstHalfName)} + [1/2] ${stripEmojis(item.halfAndHalf.secondHalfName)}</div>`
                : ''
            }
            ${
              c.showItemModifiers
                ? (() => {
                    const bd = buildOrderItemBreakdown(item);
                    if (!bd.hasDetails) return '';
                    const parts: string[] = [];
                    bd.groupedSelections.forEach((g) => {
                      const vals = g.items.map((x) => stripEmojis(x.label)).join(' · ');
                      parts.push(`<div style="font-size: 11px; padding-left: 8px;">${stripEmojis(g.groupName)}: <strong>${vals}</strong></div>`);
                    });
                    if (bd.includedItems.length > 0) {
                      parts.push(`<div style="font-size: 10px; padding-left: 8px;">[INCLUYE]: ${bd.includedItems.map((x) => stripEmojis(x.label)).join(' + ')}</div>`);
                    }
                    if (bd.additionalItems.length > 0) {
                      parts.push(`<div style="font-size: 11px; font-weight: 900; padding-left: 8px; margin-top: 2px; border-top: 1px dotted #000; padding-top: 2px;">+ ADICIONALES:</div>`);
                      bd.additionalItems.forEach((a) => {
                        const qtyPrefix = a.quantity > 1 ? `${a.quantity}x ` : '';
                        parts.push(`<div style="font-size: 11px; font-weight: bold; padding-left: 12px;">+ ${qtyPrefix}${stripEmojis(a.label)}</div>`);
                      });
                    }
                    return parts.join('');
                  })()
                : ''
            }
            ${
              c.highlightItemNotes && item.notes
                ? `<div style="font-size: 12px; font-weight: 900; background: #eee; border-left: 3px solid #000; padding: 2px 4px; margin-top: 2px;">
                    [NOTA]: ${stripEmojis(item.notes).toUpperCase()}
                   </div>`
                : ''
            }
          </div>
        `
          )
          .join('')}
      </div>

      <div style="text-align: center; border-top: 1px dashed #000; padding-top: 4px; font-size: 10px; font-style: italic;">
        ${c.footerNote}
      </div>
    `;
  }

  // Create isolated print frame to avoid altering the main DOM
  const iframe = document.createElement('iframe');
  iframe.style.position = 'fixed';
  iframe.style.right = '0';
  iframe.style.bottom = '0';
  iframe.style.width = '0';
  iframe.style.height = '0';
  iframe.style.border = '0';
  document.body.appendChild(iframe);

  const doc = iframe.contentWindow?.document;
  if (!doc) return;

  doc.open();
  doc.write(`
    <!DOCTYPE html>
    <html>
      <head>
        <title>Impresión Térmica ${orderNum}</title>
        <style>
          @page {
            size: ${widthMm} auto;
            margin: 0;
          }
          body {
            margin: 0;
            padding: 4mm;
            width: ${widthMm};
            font-family: ${fontFamily};
            font-size: ${fontSize};
            line-height: 1.25;
            color: #000;
            background: #fff;
            -webkit-print-color-adjust: exact;
            print-color-adjust: exact;
          }
          * {
            box-sizing: border-box;
          }
        </style>
      </head>
      <body>
        ${htmlContent}
        <script>
          window.onload = function() {
            window.focus();
            window.print();
            setTimeout(function() {
              window.frameElement && window.frameElement.remove();
            }, 1000);
          };
        </script>
      </body>
    </html>
  `);
  doc.close();
}
