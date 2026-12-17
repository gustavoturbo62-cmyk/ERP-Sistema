import { Order } from '../types/catalog';
import { buildOrderItemBreakdown } from './orderItemSummary';
import { cleanDeliveryReference, getThermalConfig, resolveLiveBusinessProfile, stripEmojis } from './thermalPrinter';

function wrapTextLines(ctx: CanvasRenderingContext2D, text: string, maxWidth: number): string[] {
  const words = String(text || '').split(/\s+/).filter(Boolean);
  if (words.length === 0) return [];
  const lines: string[] = [];
  let current = '';
  for (const word of words) {
    const candidate = current ? `${current} ${word}` : word;
    if (ctx.measureText(candidate).width <= maxWidth) {
      current = candidate;
    } else {
      if (current) lines.push(current);
      if (ctx.measureText(word).width > maxWidth) {
        let chunk = '';
        for (const ch of word) {
          if (ctx.measureText(chunk + ch).width <= maxWidth) {
            chunk += ch;
          } else {
            if (chunk) lines.push(chunk);
            chunk = ch;
          }
        }
        current = chunk;
      } else {
        current = word;
      }
    }
  }
  if (current) lines.push(current);
  return lines;
}

function loadCorsImage(url: string, timeoutMs = 1500): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    if (!url || typeof Image === 'undefined') {
      resolve(null);
      return;
    }
    let settled = false;
    const timer = window.setTimeout(() => {
      if (!settled) {
        settled = true;
        resolve(null);
      }
    }, timeoutMs);
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      if (settled) return;
      settled = true;
      window.clearTimeout(timer);
      resolve(img);
    };
    img.onerror = () => {
      if (settled) return;
      settled = true;
      window.clearTimeout(timer);
      resolve(null);
    };
    img.src = url;
  });
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
}

/**
 * Genera una imagen JPEG del ticket de pedido con el diseño del sistema
 * para enviarla por WhatsApp al finalizar una compra en /carta.
 */
export async function generateOrderTicketImageDataUrl(
  order: Order,
  tenant?: { id?: string } | null
): Promise<string | null> {
  if (typeof document === 'undefined') return null;

  try {
    const config = getThermalConfig();
    const r = config.receipt;
    const live = resolveLiveBusinessProfile(order.tenantId || tenant?.id);

    const resolvedBrand = stripEmojis(r.businessName?.trim() || live.brandName || 'PIZZA KHALESSI').toUpperCase();
    const resolvedRuc = stripEmojis(r.ruc?.trim() || live.ruc || '');
    const resolvedBranch = stripEmojis(live.branchName || '');
    const resolvedAddress = stripEmojis(r.address?.trim() || live.address || '');
    const resolvedPhone = stripEmojis(r.phone?.trim() || live.phone || '');

    const logoImg = r.showLogo && live.logoUrl ? await loadCorsImage(live.logoUrl) : null;

    const W = 560;
    const PAD = 32;
    const CONTENT_W = W - PAD * 2;
    const BOX_PAD = 16;
    const BOX_W = CONTENT_W;
    const BOX_INNER_W = BOX_W - BOX_PAD * 2;
    const FONT = '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif';

    const measureCanvas = document.createElement('canvas');
    measureCanvas.width = W;
    measureCanvas.height = 100;
    const mctx = measureCanvas.getContext('2d');
    if (!mctx) return null;

    const channelLabels: Record<string, string> = {
      pos: 'POS SALÓN',
      online: 'TIENDA WEB',
      whatsapp: 'WHATSAPP',
      kiosko: 'KIOSKO',
      delivery: 'DELIVERY',
    };
    const channelLabel = channelLabels[order.channel] || String(order.channel || 'TIENDA WEB').toUpperCase();
    const orderNum = String(order.orderNumber || '').startsWith('#')
      ? String(order.orderNumber)
      : `#${order.orderNumber}`;
    const dateStr = new Date(order.createdAt || Date.now()).toLocaleString('es-PE', {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });

    const paymentLabels: Record<string, string> = {
      yape: 'Yape',
      yape_plin: 'Yape / Plin',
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
    const payMethod = order.paymentMethod ? paymentLabels[order.paymentMethod] || order.paymentMethod : '';
    const payStatus =
      order.paymentStatus === 'pagado' ? 'Pagado' : order.paymentStatus === 'pendiente' ? 'Pendiente' : '';
    const paymentStr = [payMethod, payStatus].filter(Boolean).join(' · ');

    const subtotal = order.subtotal ?? Math.max(0, order.total - (order.deliveryFee || 0));
    const opGravada = order.total / 1.18;
    const igvAmount = order.total - opGravada;

    const runLayout = (ctx: CanvasRenderingContext2D, draw: boolean): number => {
      let y = 28;

      // 1. Header
      if (logoImg) {
        const maxH = 64;
        const maxW = 160;
        const ratio = Math.min(maxW / logoImg.width, maxH / logoImg.height, 1);
        const lw = Math.round(logoImg.width * ratio);
        const lh = Math.round(logoImg.height * ratio);
        if (draw) {
          ctx.save();
          ctx.filter = 'grayscale(100%) contrast(1.25)';
          ctx.drawImage(logoImg, (W - lw) / 2, y, lw, lh);
          ctx.restore();
        }
        y += lh + 12;
      }

      ctx.font = `900 26px ${FONT}`;
      if (draw) {
        ctx.fillStyle = '#111111';
        ctx.textAlign = 'center';
        ctx.fillText(resolvedBrand, W / 2, y + 22);
      }
      y += 30;

      if (resolvedRuc) {
        ctx.font = `700 15px ${FONT}`;
        if (draw) {
          ctx.fillStyle = '#111111';
          ctx.textAlign = 'center';
          ctx.fillText(resolvedRuc, W / 2, y + 15);
        }
        y += 22;
      }
      if (resolvedBranch) {
        ctx.font = `700 14px ${FONT}`;
        if (draw) {
          ctx.fillStyle = '#111111';
          ctx.textAlign = 'center';
          ctx.fillText(`Sede: ${resolvedBranch}`, W / 2, y + 14);
        }
        y += 20;
      }
      if (resolvedAddress) {
        ctx.font = `400 13px ${FONT}`;
        for (const line of wrapTextLines(ctx, resolvedAddress, CONTENT_W)) {
          if (draw) {
            ctx.fillStyle = '#333333';
            ctx.textAlign = 'center';
            ctx.fillText(line, W / 2, y + 13);
          }
          y += 18;
        }
      }
      if (resolvedPhone) {
        ctx.font = `400 13px ${FONT}`;
        for (const line of wrapTextLines(ctx, resolvedPhone, CONTENT_W)) {
          if (draw) {
            ctx.fillStyle = '#333333';
            ctx.textAlign = 'center';
            ctx.fillText(line, W / 2, y + 13);
          }
          y += 18;
        }
      }

      y += 14;

      // 2. Meta box (measure inner height first)
      const boxStartY = y;
      let by = y + BOX_PAD;
      by += 28; // Order number + channel pill row
      by += 10; // dashed divider spacing

      const kvRows: Array<[string, string]> = [];
      if (r.showDateTime) kvRows.push(['Fecha', dateStr]);
      if (r.showCustomer && order.customerName) {
        kvRows.push(['Cliente', `${order.customerName}${order.customerDni ? ` · ${order.customerDni}` : ''}`]);
      }
      if (r.showCustomer && order.customerPhone) kvRows.push(['Teléfono', order.customerPhone]);
      if (paymentStr) kvRows.push(['Pago', paymentStr]);
      by += kvRows.length * 22;

      const extraBlockLines: Array<{ prefix: string; lines: string[]; boldPrefix: boolean }> = [];
      const pushWrappedInfo = (prefix: string, value: string, boldPrefix = false) => {
        ctx.font = `400 13px ${FONT}`;
        const lines = wrapTextLines(ctx, `${prefix}${value}`, BOX_INNER_W);
        extraBlockLines.push({ prefix, lines, boldPrefix });
        by += lines.length * 18 + 3;
      };
      const paymentRefValue = order.flowReference || order.mercadoPagoReference || order.culqiReference;
      if (paymentRefValue) pushWrappedInfo('Ref. pago: ', paymentRefValue);
      if (order.deliveryAddress) pushWrappedInfo('Dirección: ', order.deliveryAddress, true);
      if (order.deliveryReference) pushWrappedInfo('Ref.: ', cleanDeliveryReference(order.deliveryReference));

      const boxH = by - boxStartY + BOX_PAD - 4;
      if (draw) {
        drawRoundedRect(ctx, PAD, boxStartY, BOX_W, boxH, 12);
        ctx.strokeStyle = '#111111';
        ctx.lineWidth = 2;
        ctx.stroke();

        let dy = boxStartY + BOX_PAD;
        ctx.font = `900 20px ${FONT}`;
        ctx.fillStyle = '#111111';
        ctx.textAlign = 'left';
        ctx.fillText(orderNum, PAD + BOX_PAD, dy + 18);

        ctx.font = `800 12px ${FONT}`;
        const pillW = Math.max(96, ctx.measureText(channelLabel).width + 24);
        const pillX = PAD + BOX_W - BOX_PAD - pillW;
        drawRoundedRect(ctx, pillX, dy, pillW, 24, 12);
        ctx.fillStyle = '#111111';
        ctx.fill();
        ctx.fillStyle = '#ffffff';
        ctx.textAlign = 'center';
        ctx.fillText(channelLabel, pillX + pillW / 2, dy + 16);

        dy += 30;
        ctx.save();
        ctx.setLineDash([4, 4]);
        ctx.strokeStyle = '#aaaaaa';
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.moveTo(PAD + BOX_PAD, dy);
        ctx.lineTo(PAD + BOX_W - BOX_PAD, dy);
        ctx.stroke();
        ctx.restore();
        dy += 16;

        for (const [label, val] of kvRows) {
          ctx.font = `600 14px ${FONT}`;
          ctx.fillStyle = '#555555';
          ctx.textAlign = 'left';
          ctx.fillText(label, PAD + BOX_PAD, dy + 12);
          ctx.font = `700 14px ${FONT}`;
          ctx.fillStyle = '#111111';
          ctx.textAlign = 'right';
          ctx.fillText(val, PAD + BOX_W - BOX_PAD, dy + 12);
          dy += 22;
        }

        for (const blk of extraBlockLines) {
          ctx.font = `400 13px ${FONT}`;
          ctx.fillStyle = '#222222';
          ctx.textAlign = 'left';
          for (const line of blk.lines) {
            ctx.fillText(line, PAD + BOX_PAD, dy + 12);
            dy += 18;
          }
          dy += 3;
        }
      }

      y = boxStartY + boxH + 18;

      // 3. Table Header
      ctx.font = `800 13px ${FONT}`;
      if (draw) {
        ctx.fillStyle = '#111111';
        ctx.textAlign = 'left';
        ctx.fillText('DETALLE', PAD, y + 12);
        ctx.textAlign = 'right';
        ctx.fillText('IMPORTE', W - PAD, y + 12);
        ctx.strokeStyle = '#111111';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(PAD, y + 20);
        ctx.lineTo(W - PAD, y + 20);
        ctx.stroke();
      }
      y += 28;

      // 4. Items
      const ITEM_NAME_W = CONTENT_W - 105;
      for (const item of order.items || []) {
        const itemStartY = y;
        const qty = Math.max(1, Number(item.quantity) || 1);
        const lineTotal = Number(item.totalPrice || item.unitPrice * qty);
        const bd = r.showItemModifiers ? buildOrderItemBreakdown(item) : null;
        const additionalsTotal = bd
          ? bd.additionalItems.reduce((acc, a) => acc + Number(a.price || 0) * qty, 0)
          : 0;
        const showSplit = additionalsTotal > 0 && lineTotal >= additionalsTotal;
        const baseLineTotal = showSplit ? Number((lineTotal - additionalsTotal).toFixed(2)) : lineTotal;

        const sizeLabel = r.showItemSizes && item.size ? ` (${item.size.name})` : '';
        const titleStr = `${qty}x ${item.productName}${sizeLabel}`;
        ctx.font = `800 15px ${FONT}`;
        const titleLines = wrapTextLines(ctx, titleStr, ITEM_NAME_W);

        if (draw) {
          ctx.fillStyle = '#111111';
          ctx.textAlign = 'right';
          ctx.fillText(`S/ ${baseLineTotal.toFixed(2)}`, W - PAD, y + 15);
          ctx.textAlign = 'left';
          for (const tl of titleLines) {
            ctx.fillText(tl, PAD, y + 15);
            y += 20;
          }
        } else {
          y += titleLines.length * 20;
        }

        if (item.halfAndHalf) {
          ctx.font = `400 13px ${FONT}`;
          const halfStr = `1/2 ${item.halfAndHalf.firstHalfName} + 1/2 ${item.halfAndHalf.secondHalfName}`;
          for (const hl of wrapTextLines(ctx, halfStr, ITEM_NAME_W - 10)) {
            if (draw) {
              ctx.fillStyle = '#333333';
              ctx.fillText(hl, PAD + 10, y + 12);
            }
            y += 17;
          }
        }

        if (bd) {
          ctx.font = `400 13px ${FONT}`;
          for (const g of bd.groupedSelections) {
            const vals = g.items
              .map((x) => `${stripEmojis(x.label)}${!showSplit && x.priceDelta > 0 ? ` (+S/ ${x.priceDelta.toFixed(2)})` : ''}`)
              .join(' · ');
            const gText = `${stripEmojis(g.groupName)}: ${vals}`;
            for (const gl of wrapTextLines(ctx, gText, ITEM_NAME_W - 10)) {
              if (draw) {
                ctx.fillStyle = '#222222';
                ctx.fillText(gl, PAD + 10, y + 12);
              }
              y += 17;
            }
          }
          if (bd.includedItems.length > 0) {
            const incText = `Incluye: ${bd.includedItems.map((x) => stripEmojis(x.label)).join(' + ')}`;
            for (const il of wrapTextLines(ctx, incText, ITEM_NAME_W - 10)) {
              if (draw) {
                ctx.fillStyle = '#222222';
                ctx.fillText(il, PAD + 10, y + 12);
              }
              y += 17;
            }
          }
          if (bd.additionalItems.length > 0) {
            ctx.font = `700 12px ${FONT}`;
            if (draw) {
              ctx.fillStyle = '#111111';
              ctx.fillText('+ Adicionales:', PAD + 10, y + 12);
            }
            y += 16;
            ctx.font = `400 13px ${FONT}`;
            for (const a of bd.additionalItems) {
              const qtyPfx = a.quantity > 1 ? `${a.quantity}x ` : '';
              const addAmount = Number(a.price || 0) * qty;
              if (draw && showSplit && addAmount > 0) {
                ctx.font = `700 13px ${FONT}`;
                ctx.fillStyle = '#111111';
                ctx.textAlign = 'right';
                ctx.fillText(`S/ ${addAmount.toFixed(2)}`, W - PAD, y + 12);
                ctx.textAlign = 'left';
                ctx.font = `400 13px ${FONT}`;
              }
              const priceSuffix = !showSplit && addAmount > 0 ? ` (+S/ ${addAmount.toFixed(2)})` : '';
              for (const al of wrapTextLines(ctx, `· ${qtyPfx}${stripEmojis(a.label)}${priceSuffix}`, ITEM_NAME_W - 16)) {
                if (draw) {
                  ctx.fillStyle = '#222222';
                  ctx.fillText(al, PAD + 14, y + 12);
                }
                y += 17;
              }
            }
          }
        }

        if (r.showItemNotes && item.notes) {
          ctx.font = `italic 13px ${FONT}`;
          for (const nl of wrapTextLines(ctx, `Nota: ${item.notes}`, ITEM_NAME_W - 10)) {
            if (draw) {
              ctx.fillStyle = '#444444';
              ctx.fillText(nl, PAD + 10, y + 12);
            }
            y += 17;
          }
        }

        if (y === itemStartY) y += 20;
        y += 8;
        if (draw) {
          ctx.save();
          ctx.setLineDash([3, 3]);
          ctx.strokeStyle = '#cccccc';
          ctx.lineWidth = 1;
          ctx.beginPath();
          ctx.moveTo(PAD, y);
          ctx.lineTo(W - PAD, y);
          ctx.stroke();
          ctx.restore();
        }
        y += 10;
      }

      y += 4;

      // 5. Totals (orden claro: Subtotal -> Delivery -> Descuento -> Op. Gravada -> IGV -> TOTAL A PAGAR)
      const drawTotalRow = (label: string, val: string, bold = false, small = false) => {
        ctx.font = `${bold ? '700' : '400'} ${small ? 13 : 15}px ${FONT}`;
        if (draw) {
          ctx.fillStyle = small ? '#555555' : '#222222';
          ctx.textAlign = 'left';
          ctx.fillText(label, PAD, y + 14);
          ctx.fillStyle = small ? '#555555' : '#111111';
          ctx.textAlign = 'right';
          ctx.fillText(val, W - PAD, y + 14);
        }
        y += small ? 20 : 23;
      };

      if (r.showSubtotal) drawTotalRow('Subtotal', `S/ ${subtotal.toFixed(2)}`, true);
      if (r.showDeliveryFee && order.deliveryFee && order.deliveryFee > 0) {
        drawTotalRow('Delivery', `S/ ${order.deliveryFee.toFixed(2)}`, true);
      }
      if (r.showDiscount && order.discount && order.discount > 0) {
        drawTotalRow('Descuento', `- S/ ${order.discount.toFixed(2)}`, true);
      }
      if (r.showIgvBreakdown) {
        drawTotalRow('Op. Gravada', `S/ ${opGravada.toFixed(2)}`, false, true);
        drawTotalRow('IGV (18%)', `S/ ${igvAmount.toFixed(2)}`, false, true);
      }

      y += 6;
      const totalBarH = 44;
      if (draw) {
        drawRoundedRect(ctx, PAD, y, CONTENT_W, totalBarH, 10);
        ctx.fillStyle = '#111111';
        ctx.fill();
        ctx.font = `900 19px ${FONT}`;
        ctx.fillStyle = '#ffffff';
        ctx.textAlign = 'left';
        ctx.fillText('TOTAL A PAGAR', PAD + 14, y + 28);
        ctx.textAlign = 'right';
        ctx.fillText(`S/ ${order.total.toFixed(2)}`, W - PAD - 14, y + 28);
      }
      y += totalBarH + 14;

      if (r.footerMessage) {
        ctx.font = `700 13px ${FONT}`;
        for (const fl of wrapTextLines(ctx, stripEmojis(r.footerMessage), CONTENT_W)) {
          if (draw) {
            ctx.fillStyle = '#111111';
            ctx.textAlign = 'center';
            ctx.fillText(fl, W / 2, y + 13);
          }
          y += 18;
        }
      }

      return y + 16;
    };

    const totalHeight = runLayout(mctx, false);
    const scale = 2;
    const canvas = document.createElement('canvas');
    canvas.width = W * scale;
    canvas.height = totalHeight * scale;
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;

    ctx.scale(scale, scale);
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, W, totalHeight);
    runLayout(ctx, true);

    return canvas.toDataURL('image/jpeg', 0.92);
  } catch {
    return null;
  }
}
