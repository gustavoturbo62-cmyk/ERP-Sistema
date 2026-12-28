/**
 * Pruebas unitarias del motor determinístico del Copiloto IA.
 * Ejecutar con: node server/copilotEngine.test.js
 */
const assert = require('assert');
const {
  computeSalesSummary,
  computeWorkflowBottlenecks,
  computeInventoryAlerts,
  computeDemandForecast,
  detectCopilotIntent,
  buildDeterministicAnalysis,
} = require('./copilotEngine');

const now = Date.parse('2026-12-27T20:00:00.000Z');
const dayMs = 86400000;

const sampleSnapshot = {
  branchId: 'consolidated',
  currency: 'S/',
  orders: [
    {
      id: '1',
      branchId: 'b1',
      channel: 'whatsapp',
      status: 'entregado',
      total: 80,
      createdAt: new Date(now - 1 * dayMs).toISOString(),
      items: [{ name: 'Pizza Pepperoni', quantity: 2, price: 40 }],
      statusHistory: {
        recibido: new Date(now - 1 * dayMs).toISOString(),
        en_cocina: new Date(now - 1 * dayMs + 5 * 60000).toISOString(),
        en_horno: new Date(now - 1 * dayMs + 20 * 60000).toISOString(),
        listo: new Date(now - 1 * dayMs + 32 * 60000).toISOString(),
        en_ruta: new Date(now - 1 * dayMs + 36 * 60000).toISOString(),
        entregado: new Date(now - 1 * dayMs + 58 * 60000).toISOString(),
      },
    },
    {
      id: '2',
      branchId: 'b1',
      channel: 'pos',
      status: 'entregado',
      total: 120,
      createdAt: new Date(now - 2 * dayMs).toISOString(),
      items: [{ name: 'Pizza Americana', quantity: 3, price: 40 }],
    },
    {
      id: '3',
      branchId: 'b2',
      channel: 'store',
      status: 'cancelado',
      total: 50,
      createdAt: new Date(now - 1 * dayMs).toISOString(),
      items: [{ name: 'Pizza Hawaiana', quantity: 1, price: 50 }],
    },
  ],
  inventory: [
    { id: 'i1', branchId: 'b1', name: 'Harina 00', unit: 'kg', stock: 4, minStock: 15, dailyUsage: 8, cost: 5.5 },
    { id: 'i2', branchId: 'b1', name: 'Queso Mozzarella', unit: 'kg', stock: 40, minStock: 10, dailyUsage: 5, cost: 28 },
  ],
  conversationsSummary: { total: 40, unresolved: 4, abandonedCarts: 6, handoffCount: 3 },
};

// 1. Ventas y ticket promedio
const sales = computeSalesSummary(sampleSnapshot, { branchId: 'consolidated', days: 7, nowMs: now });
assert.strictEqual(sales.orderCount, 2, 'Debe ignorar pedidos cancelados');
assert.strictEqual(sales.cancelledCount, 1, 'Debe contar 1 pedido cancelado');
assert.strictEqual(sales.totalRevenue, 200, 'Ventas totales deben ser 200');
assert.strictEqual(sales.avgTicket, 100, 'Ticket promedio debe ser 100');
assert.strictEqual(sales.byChannel.length, 2, 'Debe agrupar 2 canales');

// 2. Cuellos de botella
const bottlenecks = computeWorkflowBottlenecks(sampleSnapshot, { branchId: 'b1', nowMs: now });
assert.ok(bottlenecks.transitions.length >= 4, 'Debe calcular transiciones entre etapas');
assert.strictEqual(bottlenecks.topBottleneck.key, 'en_cocina_to_en_horno', 'Debe detectar cocina->horno (15m vs SLA 10m)');

// 3. Alertas de inventario
const inv = computeInventoryAlerts(sampleSnapshot, { branchId: 'b1' });
assert.strictEqual(inv.criticalCount, 1, 'Harina 00 con 0.5 días debe ser crítica');
assert.strictEqual(inv.alerts[0].name, 'Harina 00');
assert.ok(inv.alerts[0].suggestedOrderQty > 0, 'Debe sugerir reposición positiva');

// 4. Pronóstico
const forecast = computeDemandForecast(sampleSnapshot, { branchId: 'consolidated' });
assert.strictEqual(forecast.next7Days.length, 7, 'Debe proyectar exactamente 7 días');
assert.strictEqual(forecast.confidence, 'low', 'Con pocos pedidos debe marcar confianza baja');

// 5. Detección de intención y bloques
assert.strictEqual(detectCopilotIntent('/stock insumos críticos'), 'stock');
assert.strictEqual(detectCopilotIntent('¿Cuál es el pronóstico de la próxima semana?'), 'pronostico');
assert.strictEqual(detectCopilotIntent('¿Dónde está el cuello de botella en cocina?'), 'flujo');
const report = buildDeterministicAnalysis(sampleSnapshot, 'reporte');
assert.ok(report.blocks.some((b) => b.type === 'kpi_grid'), 'Debe incluir kpi_grid');
assert.ok(report.canvas && report.canvas.content.length > 20, 'Debe generar Canvas');

console.log('copilotEngine.test.js: ALL TESTS PASSED');
