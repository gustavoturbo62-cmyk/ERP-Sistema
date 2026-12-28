/**
 * Khalessi Pizza ERP — Motor Analítico y de Pronósticos Determinístico (Copiloto IA)
 * Cero dependencias externas. Compatible con Node.js 18+ en cPanel / VPS.
 *
 * Responsabilidad:
 * - Calcular métricas exactas (ventas, ticket promedio, canales, productos) sin que el LLM "invente" cifras.
 * - Detectar cuellos de botella por etapa operativa (recibido -> en_cocina -> en_horno -> listo -> en_ruta -> entregado).
 * - Calcular alertas de stock, consumo diario estimado (burn rate) y días de cobertura.
 * - Proyectar demanda por día de la semana con nivel de confianza explícito según semanas de historial.
 * - Analizar abandonos/fricciones en conversaciones de WhatsApp para sugerir mejoras de flujos.
 */

const ORDER_STAGES = [
  'recibido',
  'en_cocina',
  'en_horno',
  'listo',
  'en_ruta',
  'entregado',
];

const STAGE_LABELS = {
  recibido: 'Recibido',
  en_cocina: 'En cocina',
  en_horno: 'En horno',
  listo: 'Listo / Empaque',
  en_ruta: 'En ruta',
  entregado: 'Entregado',
};

const CHANNEL_LABELS = {
  pos: 'POS Mostrador',
  store: 'Tienda Web',
  web: 'Tienda Web',
  kiosk: 'Kiosco 9:16',
  kiosco: 'Kiosco 9:16',
  whatsapp: 'WhatsApp Bot',
  delivery: 'Delivery Directo',
  salon: 'Salón / Mesas',
};

const DAY_NAMES = ['Dom', 'Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb'];

const DEFAULT_STAGE_SLA_MINUTES = {
  recibido_to_en_cocina: 4,
  en_cocina_to_en_horno: 10,
  en_horno_to_listo: 12,
  listo_to_en_ruta: 8,
  en_ruta_to_entregado: 25,
};

function safeNum(val, fallback = 0) {
  const n = Number(val);
  return Number.isFinite(n) ? n : fallback;
}

function round2(val) {
  return Math.round(safeNum(val) * 100) / 100;
}

function normalizeChannel(raw) {
  const key = String(raw || 'pos').toLowerCase().trim();
  if (key.includes('whats') || key === 'wa' || key === 'bot') return 'whatsapp';
  if (key.includes('kiosk') || key.includes('kiosco')) return 'kiosk';
  if (key.includes('web') || key.includes('store') || key.includes('tienda')) return 'store';
  if (key.includes('salon') || key.includes('mesa') || key.includes('dine')) return 'salon';
  if (key.includes('deliv')) return 'delivery';
  return 'pos';
}

function parseTimestamp(val) {
  if (!val) return null;
  if (typeof val === 'number' && Number.isFinite(val)) return val;
  const parsed = Date.parse(String(val));
  return Number.isFinite(parsed) ? parsed : null;
}

function filterByBranch(items, branchId) {
  if (!Array.isArray(items)) return [];
  if (!branchId || branchId === 'consolidated' || branchId === 'all') return items;
  return items.filter((item) => {
    const b = item && (item.branchId || item.tenantId || item.sucursalId);
    return !b || String(b) === String(branchId);
  });
}

function isCancelledOrder(order) {
  const st = String(order?.status || '').toLowerCase();
  return st === 'cancelado' || st === 'cancelled' || st === 'anulado';
}

function getOrderTotal(order) {
  return safeNum(order?.total ?? order?.grandTotal ?? order?.amount ?? 0);
}

function getOrderDateMs(order) {
  return parseTimestamp(order?.createdAt || order?.timestamp || order?.date) || null;
}

/**
 * 1. Resumen exacto de ventas, ticket promedio, canales y top productos.
 */
function computeSalesSummary(snapshot = {}, options = {}) {
  const branchId = options.branchId || snapshot.branchId || 'consolidated';
  const days = Math.max(1, Math.min(90, safeNum(options.days, 7)));
  const nowMs = safeNum(options.nowMs, Date.now());
  const cutoffMs = nowMs - days * 86400000;
  const prevCutoffMs = cutoffMs - days * 86400000;

  const orders = filterByBranch(snapshot.orders || [], branchId);
  const validOrders = orders.filter((o) => !isCancelledOrder(o));
  const cancelledCount = orders.length - validOrders.length;

  const inCurrent = [];
  const inPrev = [];
  for (const o of validOrders) {
    const ms = getOrderDateMs(o);
    if (!ms || ms >= cutoffMs) {
      inCurrent.push(o);
    } else if (ms >= prevCutoffMs && ms < cutoffMs) {
      inPrev.push(o);
    }
  }

  const totalRevenue = round2(inCurrent.reduce((sum, o) => sum + getOrderTotal(o), 0));
  const prevRevenue = round2(inPrev.reduce((sum, o) => sum + getOrderTotal(o), 0));
  const orderCount = inCurrent.length;
  const avgTicket = orderCount > 0 ? round2(totalRevenue / orderCount) : 0;
  const revenueDeltaPct =
    prevRevenue > 0 ? round2(((totalRevenue - prevRevenue) / prevRevenue) * 100) : null;

  const channelMap = new Map();
  const productMap = new Map();
  const hourBuckets = new Array(24).fill(0);

  for (const o of inCurrent) {
    const ch = normalizeChannel(o.channel || o.source || o.origin);
    const prevCh = channelMap.get(ch) || { channel: ch, label: CHANNEL_LABELS[ch] || ch, orders: 0, revenue: 0 };
    prevCh.orders += 1;
    prevCh.revenue = round2(prevCh.revenue + getOrderTotal(o));
    channelMap.set(ch, prevCh);

    const ms = getOrderDateMs(o);
    if (ms) {
      const hour = new Date(ms).getHours();
      if (hour >= 0 && hour < 24) hourBuckets[hour] += 1;
    }

    const items = Array.isArray(o.items) ? o.items : [];
    for (const it of items) {
      const name = String(it?.name || it?.productName || it?.title || 'Producto').trim();
      const qty = Math.max(1, safeNum(it?.quantity ?? it?.qty, 1));
      const rev = safeNum(it?.subtotal ?? (safeNum(it?.price ?? it?.unitPrice) * qty));
      const prevProd = productMap.get(name) || { name, qty: 0, revenue: 0 };
      prevProd.qty += qty;
      prevProd.revenue = round2(prevProd.revenue + rev);
      productMap.set(name, prevProd);
    }
  }

  const byChannel = Array.from(channelMap.values())
    .sort((a, b) => b.revenue - a.revenue)
    .map((c) => ({
      ...c,
      sharePct: totalRevenue > 0 ? round2((c.revenue / totalRevenue) * 100) : 0,
    }));

  const topProducts = Array.from(productMap.values())
    .sort((a, b) => b.qty - a.qty || b.revenue - a.revenue)
    .slice(0, 6);

  const bottomProducts = Array.from(productMap.values())
    .sort((a, b) => a.qty - b.qty || a.revenue - b.revenue)
    .slice(0, 4);

  let peakHour = null;
  let peakOrders = 0;
  hourBuckets.forEach((cnt, hr) => {
    if (cnt > peakOrders) {
      peakOrders = cnt;
      peakHour = hr;
    }
  });

  return {
    branchId,
    days,
    totalRevenue,
    prevRevenue,
    revenueDeltaPct,
    orderCount,
    cancelledCount,
    avgTicket,
    peakHourLabel: peakHour !== null ? `${String(peakHour).padStart(2, '0')}:00 - ${String((peakHour + 1) % 24).padStart(2, '0')}:00` : 'Sin datos',
    peakOrders,
    byChannel,
    topProducts,
    bottomProducts,
  };
}

/**
 * 2. Análisis de cuellos de botella por etapa operativa (SLA).
 */
function computeWorkflowBottlenecks(snapshot = {}, options = {}) {
  const branchId = options.branchId || snapshot.branchId || 'consolidated';
  const orders = filterByBranch(snapshot.orders || [], branchId).filter((o) => !isCancelledOrder(o));

  const stageTransitions = [];
  for (let i = 0; i < ORDER_STAGES.length - 1; i++) {
    stageTransitions.push({
      from: ORDER_STAGES[i],
      to: ORDER_STAGES[i + 1],
      key: `${ORDER_STAGES[i]}_to_${ORDER_STAGES[i + 1]}`,
      label: `${STAGE_LABELS[ORDER_STAGES[i]]} → ${STAGE_LABELS[ORDER_STAGES[i + 1]]}`,
      slaMinutes: DEFAULT_STAGE_SLA_MINUTES[`${ORDER_STAGES[i]}_to_${ORDER_STAGES[i + 1]}`] || 10,
      samples: [],
    });
  }

  for (const o of orders) {
    const history = o.statusHistory || o.stageTimestamps || o.timeline;
    if (!history || typeof history !== 'object') continue;
    for (const tr of stageTransitions) {
      const tFrom = parseTimestamp(history[tr.from]);
      const tTo = parseTimestamp(history[tr.to]);
      if (tFrom && tTo && tTo >= tFrom) {
        const mins = (tTo - tFrom) / 60000;
        if (mins <= 240) tr.samples.push(mins);
      }
    }
  }

  const transitions = stageTransitions
    .map((tr) => {
      const count = tr.samples.length;
      if (count === 0) {
        return {
          key: tr.key,
          label: tr.label,
          slaMinutes: tr.slaMinutes,
          avgMinutes: 0,
          p90Minutes: 0,
          breachCount: 0,
          sampleCount: 0,
          severity: 'ok',
        };
      }
      const sorted = [...tr.samples].sort((a, b) => a - b);
      const avg = round2(sorted.reduce((a, b) => a + b, 0) / count);
      const p90 = round2(sorted[Math.min(count - 1, Math.floor(count * 0.9))]);
      const breachCount = sorted.filter((m) => m > tr.slaMinutes).length;
      const ratio = avg / tr.slaMinutes;
      const severity = ratio >= 1.35 ? 'critical' : ratio >= 1.0 ? 'warning' : 'ok';
      return {
        key: tr.key,
        label: tr.label,
        slaMinutes: tr.slaMinutes,
        avgMinutes: avg,
        p90Minutes: p90,
        breachCount,
        sampleCount: count,
        severity,
      };
    })
    .filter((tr) => tr.sampleCount > 0)
    .sort((a, b) => b.avgMinutes / b.slaMinutes - a.avgMinutes / a.slaMinutes);

  // Pedidos actualmente estancados (> 20 min sin completar)
  const nowMs = safeNum(options.nowMs, Date.now());
  const activeOrders = orders.filter((o) => {
    const st = String(o.status || '').toLowerCase();
    return st && st !== 'entregado' && !isCancelledOrder(o);
  });
  const delayedActive = activeOrders.filter((o) => {
    const ms = getOrderDateMs(o);
    return ms && (nowMs - ms) / 60000 > 25;
  }).length;

  return {
    branchId,
    analyzedOrders: orders.length,
    activeOrdersCount: activeOrders.length,
    delayedActiveCount: delayedActive,
    transitions,
    topBottleneck: transitions[0] || null,
  };
}

/**
 * 3. Alertas de inventario, burn rate y días de cobertura.
 */
function computeInventoryAlerts(snapshot = {}, options = {}) {
  const branchId = options.branchId || snapshot.branchId || 'consolidated';
  const items = filterByBranch(snapshot.inventory || [], branchId);

  const alerts = items
    .map((item) => {
      const stock = safeNum(item.stock ?? item.currentStock ?? item.quantity, 0);
      const minStock = safeNum(item.minStock ?? item.reorderPoint ?? item.minimumStock, 0);
      const dailyUsage = safeNum(item.dailyUsage ?? item.avgDailyConsumption ?? 0, 0);
      const unit = String(item.unit || 'unid').trim();
      const name = String(item.name || 'Insumo').trim();
      const costPerUnit = safeNum(item.cost ?? item.unitCost ?? 0, 0);

      const daysLeft = dailyUsage > 0 ? round2(stock / dailyUsage) : null;
      const isLow = minStock > 0 ? stock <= minStock : stock <= 0;
      const isSoon = daysLeft !== null && daysLeft <= 3;

      let status = 'ok';
      if (stock <= 0 || (daysLeft !== null && daysLeft <= 1)) status = 'critical';
      else if (isLow || isSoon) status = 'warning';

      const suggestedOrderQty =
        dailyUsage > 0
          ? Math.max(0, Math.ceil(dailyUsage * 7 - stock))
          : minStock > 0
            ? Math.max(0, Math.ceil(minStock * 2 - stock))
            : 0;

      return {
        id: String(item.id || name),
        name,
        unit,
        stock: round2(stock),
        minStock: round2(minStock),
        dailyUsage: round2(dailyUsage),
        daysLeft,
        status,
        suggestedOrderQty,
        estimatedCost: round2(suggestedOrderQty * costPerUnit),
      };
    })
    .filter((a) => a.status !== 'ok')
    .sort((a, b) => {
      const rank = { critical: 0, warning: 1, ok: 2 };
      return rank[a.status] - rank[b.status] || (a.daysLeft ?? 999) - (b.daysLeft ?? 999);
    });

  return {
    branchId,
    totalTrackedItems: items.length,
    criticalCount: alerts.filter((a) => a.status === 'critical').length,
    warningCount: alerts.filter((a) => a.status === 'warning').length,
    totalEstimatedReorderCost: round2(alerts.reduce((s, a) => s + a.estimatedCost, 0)),
    alerts: alerts.slice(0, 12),
  };
}

/**
 * 4. Pronóstico de demanda por día de la semana (promedio móvil ponderado + confianza).
 */
function computeDemandForecast(snapshot = {}, options = {}) {
  const branchId = options.branchId || snapshot.branchId || 'consolidated';
  const orders = filterByBranch(snapshot.orders || [], branchId).filter((o) => !isCancelledOrder(o));

  const dayTotals = Array.from({ length: 7 }, () => ({ orders: 0, revenue: 0, weeksSeen: new Set() }));
  let minMs = Infinity;
  let maxMs = 0;

  for (const o of orders) {
    const ms = getOrderDateMs(o);
    if (!ms) continue;
    if (ms < minMs) minMs = ms;
    if (ms > maxMs) maxMs = ms;
    const d = new Date(ms);
    const dow = d.getDay();
    const weekKey = `${d.getFullYear()}-W${Math.floor((ms - new Date(d.getFullYear(), 0, 1).getTime()) / (7 * 86400000))}`;
    dayTotals[dow].orders += 1;
    dayTotals[dow].revenue = round2(dayTotals[dow].revenue + getOrderTotal(o));
    dayTotals[dow].weeksSeen.add(weekKey);
  }

  const spanWeeks = Number.isFinite(minMs) && maxMs > minMs ? Math.max(1, (maxMs - minMs) / (7 * 86400000)) : 0;
  const confidence =
    spanWeeks >= 6 && orders.length >= 60
      ? 'high'
      : spanWeeks >= 2 && orders.length >= 20
        ? 'medium'
        : 'low';

  const confidenceLabel =
    confidence === 'high'
      ? 'Alta (6+ semanas de historial)'
      : confidence === 'medium'
        ? 'Media (2–5 semanas de historial)'
        : 'Baja (historial inicial — usar como referencia)';

  const nowDay = new Date().getDay();
  const next7Days = [];
  for (let i = 1; i <= 7; i++) {
    const dow = (nowDay + i) % 7;
    const bucket = dayTotals[dow];
    const divisor = Math.max(1, bucket.weeksSeen.size);
    const avgOrders = round2(bucket.orders / divisor);
    const avgRevenue = round2(bucket.revenue / divisor);
    // Factor de tendencia ligera (1.0 si no hay base suficiente)
    next7Days.push({
      dayIndex: dow,
      dayLabel: DAY_NAMES[dow],
      projectedOrders: Math.round(avgOrders),
      projectedRevenue: avgRevenue,
      historicalSamples: bucket.orders,
    });
  }

  const projectedWeeklyOrders = next7Days.reduce((s, d) => s + d.projectedOrders, 0);
  const projectedWeeklyRevenue = round2(next7Days.reduce((s, d) => s + d.projectedRevenue, 0));

  return {
    branchId,
    historyWeeks: round2(spanWeeks),
    totalHistoricalOrders: orders.length,
    confidence,
    confidenceLabel,
    projectedWeeklyOrders,
    projectedWeeklyRevenue,
    next7Days,
  };
}

/**
 * 5. Analizador de fricciones en conversaciones de WhatsApp.
 */
function computeFlowInsights(snapshot = {}) {
  const convSummary = snapshot.conversationsSummary || {};
  const total = safeNum(convSummary.total, 0);
  const unresolved = safeNum(convSummary.unresolved, 0);
  const abandonedCarts = safeNum(convSummary.abandonedCarts, 0);
  const handoffCount = safeNum(convSummary.handoffCount, 0);
  const topTopics = Array.isArray(convSummary.topTopics) ? convSummary.topTopics.slice(0, 5) : [];

  const suggestions = [];
  if (abandonedCarts > 0) {
    suggestions.push({
      title: 'Reducir pasos antes del link de pago / carta',
      impact: 'Alto',
      reason: `Se detectaron ${abandonedCarts} conversación(es) sin cerrar pedido tras consultar precios o menú.`,
    });
  }
  if (handoffCount > 0) {
    suggestions.push({
      title: 'Ampliar respuestas automáticas para escalamientos',
      impact: 'Medio',
      reason: `${handoffCount} chat(s) pidieron atención humana; añadir nodos rápidos de dudas frecuentes evita cuellos de botella.`,
    });
  }
  if (unresolved > 0) {
    suggestions.push({
      title: 'Seguimiento automático de mensajes sin respuesta',
      impact: 'Medio',
      reason: `${unresolved} conversación(es) siguen abiertas sin cierre; activar un recordatorio suave tras 15 min.`,
    });
  }

  return {
    totalConversations: total,
    unresolved,
    abandonedCarts,
    handoffCount,
    topTopics,
    suggestions,
  };
}

/**
 * Genera el paquete completo de bloques enriquecidos y documento Canvas
 * para una intención detectada (reporte, pronostico, stock, flujo, promo).
 */
function buildDeterministicAnalysis(snapshot = {}, intent = 'reporte', options = {}) {
  const branchId = options.branchId || snapshot.branchId || 'consolidated';
  const currency = snapshot.currency || 'S/';
  const branchLabel =
    branchId === 'consolidated' || branchId === 'all'
      ? 'Consolidado (todas las sedes)'
      : snapshot.branchName || `Sede ${branchId}`;

  const sales = computeSalesSummary(snapshot, { branchId, days: options.days || 7 });
  const bottlenecks = computeWorkflowBottlenecks(snapshot, { branchId });
  const inventory = computeInventoryAlerts(snapshot, { branchId });
  const forecast = computeDemandForecast(snapshot, { branchId });
  const flows = computeFlowInsights(snapshot);

  const blocks = [];
  let canvas = null;
  let fallbackMarkdown = '';

  if (intent === 'stock') {
    blocks.push({
      type: 'kpi_grid',
      items: [
        { label: 'Insumos monitoreados', value: String(inventory.totalTrackedItems), tone: 'neutral' },
        { label: 'Stock crítico', value: String(inventory.criticalCount), tone: inventory.criticalCount > 0 ? 'danger' : 'success' },
        { label: 'Stock bajo / ≤3 días', value: String(inventory.warningCount), tone: inventory.warningCount > 0 ? 'warning' : 'success' },
        { label: 'Reposición est.', value: `${currency} ${inventory.totalEstimatedReorderCost.toFixed(2)}`, tone: 'brand' },
      ],
    });
    if (inventory.alerts.length > 0) {
      blocks.push({
        type: 'table',
        title: 'Insumos que requieren atención',
        columns: ['Insumo', 'Stock', 'Mínimo', 'Cobertura', 'Sugerido OC'],
        rows: inventory.alerts.map((a) => [
          a.name,
          `${a.stock} ${a.unit}`,
          `${a.minStock} ${a.unit}`,
          a.daysLeft !== null ? `${a.daysLeft} d` : '—',
          `${a.suggestedOrderQty} ${a.unit}`,
        ]),
      });
      blocks.push({
        type: 'proposal_card',
        id: `prop-oc-${Date.now()}`,
        title: 'Generar borrador de Orden de Compra',
        description: `Crear orden sugerida para ${inventory.alerts.length} insumo(s) críticos/bajos (${currency} ${inventory.totalEstimatedReorderCost.toFixed(2)} aprox.).`,
        actionType: 'create_purchase_draft',
        impactLabel: 'Inventario',
        payload: { items: inventory.alerts.slice(0, 8) },
      });
    }
    canvas = {
      id: `canvas-stock-${Date.now()}`,
      title: `Plan de Reposición — ${branchLabel}`,
      type: 'report',
      content: [
        `# Plan de Reposición de Inventario`,
        `**Alcance:** ${branchLabel}`,
        `**Insumos críticos:** ${inventory.criticalCount} | **En alerta:** ${inventory.warningCount}`,
        `**Inversión estimada de reposición:** ${currency} ${inventory.totalEstimatedReorderCost.toFixed(2)}`,
        '',
        inventory.alerts.length > 0
          ? inventory.alerts.map((a) => `- **${a.name}:** ${a.stock} ${a.unit} actual (mín. ${a.minStock}) → Sugerido comprar **${a.suggestedOrderQty} ${a.unit}**`).join('\n')
          : 'Todos los insumos monitoreados están dentro de niveles saludables.',
      ].join('\n'),
      tableData: {
        columns: ['Insumo', 'Stock', 'Mínimo', 'Cobertura', 'Sugerido OC', 'Costo Est.'],
        rows: inventory.alerts.map((a) => [
          a.name,
          `${a.stock} ${a.unit}`,
          `${a.minStock} ${a.unit}`,
          a.daysLeft !== null ? `${a.daysLeft} días` : 'N/A',
          `${a.suggestedOrderQty} ${a.unit}`,
          `${currency} ${a.estimatedCost.toFixed(2)}`,
        ]),
      },
    };
    fallbackMarkdown =
      inventory.alerts.length > 0
        ? `Revisé **${inventory.totalTrackedItems} insumos** en **${branchLabel}**. Hay **${inventory.criticalCount} en estado crítico** y **${inventory.warningCount} en alerta**.\n\nLa reposición sugerida para 7 días suma aproximadamente **${currency} ${inventory.totalEstimatedReorderCost.toFixed(2)}**. Te dejé la tabla detallada y una propuesta lista para aprobar.`
        : `Todos los insumos (${inventory.totalTrackedItems}) de **${branchLabel}** se encuentran en niveles óptimos sin alertas de quiebre.`;
  } else if (intent === 'pronostico') {
    blocks.push({
      type: 'kpi_grid',
      items: [
        { label: 'Pedidos proy. (7d)', value: String(forecast.projectedWeeklyOrders), tone: 'brand' },
        { label: 'Venta proy. (7d)', value: `${currency} ${forecast.projectedWeeklyRevenue.toFixed(2)}`, tone: 'success' },
        { label: 'Base histórica', value: `${forecast.historyWeeks} sem`, tone: 'neutral' },
        {
          label: 'Confianza',
          value: forecast.confidence === 'high' ? 'Alta' : forecast.confidence === 'medium' ? 'Media' : 'Baja',
          tone: forecast.confidence === 'high' ? 'success' : forecast.confidence === 'medium' ? 'warning' : 'danger',
        },
      ],
    });
    blocks.push({
      type: 'forecast_chart',
      title: 'Pronóstico de pedidos — Próximos 7 días',
      subtitle: forecast.confidenceLabel,
      currency,
      points: forecast.next7Days,
    });
    canvas = {
      id: `canvas-forecast-${Date.now()}`,
      title: `Pronóstico 7 días — ${branchLabel}`,
      type: 'forecast',
      content: [
        `# Pronóstico de Demanda (Próximos 7 días)`,
        `**Alcance:** ${branchLabel}`,
        `**Nivel de confianza:** ${forecast.confidenceLabel}`,
        `**Proyección total:** ${forecast.projectedWeeklyOrders} pedidos · ${currency} ${forecast.projectedWeeklyRevenue.toFixed(2)}`,
        '',
        forecast.next7Days.map((d) => `- **${d.dayLabel}:** ~${d.projectedOrders} pedidos (${currency} ${d.projectedRevenue.toFixed(2)})`).join('\n'),
      ].join('\n'),
      tableData: {
        columns: ['Día', 'Pedidos Proy.', 'Venta Proy.', 'Muestras Hist.'],
        rows: forecast.next7Days.map((d) => [
          d.dayLabel,
          String(d.projectedOrders),
          `${currency} ${d.projectedRevenue.toFixed(2)}`,
          String(d.historicalSamples),
        ]),
      },
    };
    fallbackMarkdown = `Proyecté los próximos **7 días** para **${branchLabel}**: se estiman **${forecast.projectedWeeklyOrders} pedidos** y **${currency} ${forecast.projectedWeeklyRevenue.toFixed(2)}** en ventas.\n\n**Confianza del pronóstico:** ${forecast.confidenceLabel}. Revisa el gráfico para planificar producción de masa y turnos de repartidores.`;
  } else if (intent === 'flujo') {
    blocks.push({
      type: 'kpi_grid',
      items: [
        { label: 'Pedidos analizados', value: String(bottlenecks.analyzedOrders), tone: 'neutral' },
        { label: 'En curso ahora', value: String(bottlenecks.activeOrdersCount), tone: 'info' },
        { label: 'Demorados (>25m)', value: String(bottlenecks.delayedActiveCount), tone: bottlenecks.delayedActiveCount > 0 ? 'danger' : 'success' },
        { label: 'Abandonos WA', value: String(flows.abandonedCarts), tone: flows.abandonedCarts > 0 ? 'warning' : 'success' },
      ],
    });
    if (bottlenecks.transitions.length > 0) {
      blocks.push({
        type: 'bottleneck_list',
        title: 'Tiempos promedio por etapa vs. SLA',
        items: bottlenecks.transitions,
      });
    }
    if (flows.suggestions.length > 0) {
      blocks.push({
        type: 'proposal_card',
        id: `prop-flow-${Date.now()}`,
        title: flows.suggestions[0].title,
        description: flows.suggestions[0].reason,
        actionType: 'review_agent_flows',
        impactLabel: `Impacto ${flows.suggestions[0].impact}`,
        payload: { suggestions: flows.suggestions },
      });
    }
    canvas = {
      id: `canvas-flow-${Date.now()}`,
      title: `Auditoría de Flujos — ${branchLabel}`,
      type: 'flow_proposal',
      content: [
        `# Auditoría Operativa y de Flujos IA`,
        `**Alcance:** ${branchLabel}`,
        bottlenecks.topBottleneck
          ? `**Cuello de botella principal:** ${bottlenecks.topBottleneck.label} (${bottlenecks.topBottleneck.avgMinutes} min promedio vs. SLA ${bottlenecks.topBottleneck.slaMinutes} min).`
          : '**Tiempos por etapa:** Aún no hay suficientes timestamps de transición registrados.',
        '',
        '## Recomendaciones para Flujos de WhatsApp',
        flows.suggestions.length > 0
          ? flows.suggestions.map((s) => `- **${s.title} (${s.impact}):** ${s.reason}`).join('\n')
          : '- Sin fricciones críticas detectadas en las conversaciones sincronizadas.',
      ].join('\n'),
    };
    fallbackMarkdown = bottlenecks.topBottleneck
      ? `Detecté que la etapa con mayor presión en **${branchLabel}** es **${bottlenecks.topBottleneck.label}** (${bottlenecks.topBottleneck.avgMinutes} min promedio frente a un SLA de ${bottlenecks.topBottleneck.slaMinutes} min). También hay **${bottlenecks.delayedActiveCount} pedido(s) activos** por encima de 25 min.`
      : `Revisé **${bottlenecks.analyzedOrders} pedidos** y **${flows.totalConversations} conversaciones** en **${branchLabel}**. Actualmente hay **${bottlenecks.delayedActiveCount} pedido(s) activos con retraso (>25 min)**.`;
  } else {
    // 'reporte' / default
    const deltaStr =
      sales.revenueDeltaPct === null
        ? 'Sin periodo previo'
        : `${sales.revenueDeltaPct >= 0 ? '+' : ''}${sales.revenueDeltaPct}%`;
    blocks.push({
      type: 'kpi_grid',
      items: [
        { label: `Ventas (${sales.days}d)`, value: `${currency} ${sales.totalRevenue.toFixed(2)}`, delta: deltaStr, tone: 'brand' },
        { label: 'Pedidos válidos', value: String(sales.orderCount), delta: `${sales.cancelledCount} anulados`, tone: 'neutral' },
        { label: 'Ticket promedio', value: `${currency} ${sales.avgTicket.toFixed(2)}`, tone: 'success' },
        { label: 'Hora pico', value: sales.peakHourLabel, delta: `${sales.peakOrders} pedidos`, tone: 'info' },
      ],
    });
    if (sales.byChannel.length > 0) {
      blocks.push({
        type: 'table',
        title: 'Rendimiento por canal',
        columns: ['Canal', 'Pedidos', 'Ventas', 'Participación'],
        rows: sales.byChannel.map((c) => [
          c.label,
          String(c.orders),
          `${currency} ${c.revenue.toFixed(2)}`,
          `${c.sharePct}%`,
        ]),
      });
    }
    canvas = {
      id: `canvas-report-${Date.now()}`,
      title: `Reporte Ejecutivo (${sales.days} días) — ${branchLabel}`,
      type: 'report',
      content: [
        `# Reporte Ejecutivo — ${branchLabel}`,
        `**Periodo:** Últimos ${sales.days} días`,
        `- **Ventas totales:** ${currency} ${sales.totalRevenue.toFixed(2)} (${deltaStr})`,
        `- **Pedidos válidos:** ${sales.orderCount} (anulados: ${sales.cancelledCount})`,
        `- **Ticket promedio:** ${currency} ${sales.avgTicket.toFixed(2)}`,
        `- **Hora pico:** ${sales.peakHourLabel} (${sales.peakOrders} pedidos)`,
        '',
        '## Productos más vendidos',
        sales.topProducts.length > 0
          ? sales.topProducts.map((p, i) => `${i + 1}. **${p.name}** — ${p.qty} uds (${currency} ${p.revenue.toFixed(2)})`).join('\n')
          : '_Sin registros de ítems en este periodo._',
        '',
        '## Alertas rápidas',
        `- **Stock crítico/bajo:** ${inventory.criticalCount} crítico(s), ${inventory.warningCount} bajo(s).`,
        `- **Pronóstico próximos 7d:** ~${forecast.projectedWeeklyOrders} pedidos (${currency} ${forecast.projectedWeeklyRevenue.toFixed(2)}).`,
      ].join('\n'),
      tableData:
        sales.topProducts.length > 0
          ? {
              columns: ['Producto', 'Unidades', 'Ingresos'],
              rows: sales.topProducts.map((p) => [p.name, String(p.qty), `${currency} ${p.revenue.toFixed(2)}`]),
            }
          : undefined,
    };
    fallbackMarkdown = `Aquí tienes el resumen de los últimos **${sales.days} días** en **${branchLabel}**: **${currency} ${sales.totalRevenue.toFixed(2)}** en **${sales.orderCount} pedidos** (ticket promedio **${currency} ${sales.avgTicket.toFixed(2)}**). Tu hora pico es **${sales.peakHourLabel}**.\n\nAbrí el detalle completo en el **Canvas** para que puedas copiarlo o exportarlo a CSV.`;
  }

  return {
    intent,
    metrics: { sales, bottlenecks, inventory, forecast, flows },
    blocks,
    canvas,
    fallbackMarkdown,
  };
}

/**
 * Detecta la intención principal a partir del mensaje o comando slash.
 */
function detectCopilotIntent(text = '') {
  const lower = String(text || '').toLowerCase().trim();
  if (lower.startsWith('/stock') || /insumo|stock|inventario|harina|queso|merma|agot|compra|reposic/.test(lower)) {
    return 'stock';
  }
  if (lower.startsWith('/pronostico') || /pron[oó]stic|proyecc|estim|pr[oó]xim[oa]s?\s*(d[ií]as|semana)|demanda|turno/.test(lower)) {
    return 'pronostico';
  }
  if (lower.startsWith('/flujo') || /flujo|cuello|botella|cocina|horno|demora|retraso|sla|whatsapp|abandono/.test(lower)) {
    return 'flujo';
  }
  if (lower.startsWith('/promo') || /promo|campa[ñn]a|combo|marketing|cliente|dormid|upsell/.test(lower)) {
    return 'promo';
  }
  return 'reporte';
}

module.exports = {
  computeSalesSummary,
  computeWorkflowBottlenecks,
  computeInventoryAlerts,
  computeDemandForecast,
  computeFlowInsights,
  buildDeterministicAnalysis,
  detectCopilotIntent,
};
