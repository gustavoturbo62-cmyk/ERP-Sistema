const test = require('node:test');
const assert = require('node:assert/strict');
const {
  isParaphrasedDuplicateReply,
  isModelNoReply,
  isNonActionableAck,
  sanitizeWhatsAppReply,
  InboundDeduplicator,
  ConversationTurnCoordinator,
} = require('./whatsappBotStability');

test('InboundDeduplicator bloquea IDs repetidos dentro del TTL', () => {
  const dedup = new InboundDeduplicator({ maxEntries: 10, ttlMs: 10_000 });
  assert.equal(dedup.hasOrMark('wamid.123', 1000), false);
  assert.equal(dedup.hasOrMark('wamid.123', 2000), true);
  assert.equal(dedup.hasOrMark('wamid.456', 2500), false);
  // Expirado tras TTL
  assert.equal(dedup.hasOrMark('wamid.123', 12_000), false);
});

test('ConversationTurnCoordinator agrupa ráfagas de 3 mensajes en 1 solo turno', async () => {
  const coord = new ConversationTurnCoordinator({ debounceMs: 80 });
  const runs = [];

  const runner = async ({ items, isCurrent }) => {
    runs.push({ texts: items.map((i) => i.userText), current: isCurrent() });
  };

  coord.enqueue('b1:51999999999', { userText: 'Hola' }, runner);
  await new Promise((r) => setTimeout(r, 20));
  coord.enqueue('b1:51999999999', { userText: 'quiero una pizza familiar' }, runner);
  await new Promise((r) => setTimeout(r, 20));
  coord.enqueue('b1:51999999999', { userText: 'de pepperoni' }, runner);

  await new Promise((r) => setTimeout(r, 150));

  assert.equal(runs.length, 1);
  assert.deepEqual(runs[0].texts, ['Hola', 'quiero una pizza familiar', 'de pepperoni']);
  assert.equal(runs[0].current, true);
});

test('ConversationTurnCoordinator invalida turno obsoleto si llega otro mensaje en vuelo', async () => {
  const coord = new ConversationTurnCoordinator({ debounceMs: 25 });
  const results = [];

  const runner = async ({ items, isCurrent }) => {
    const label = items.map((i) => i.userText).join('|');
    await new Promise((r) => setTimeout(r, 70));
    results.push({ label, currentAfterWork: isCurrent() });
  };

  coord.enqueue('b1:51911111111', { userText: 'mensaje 1' }, runner, { immediate: true });
  await new Promise((r) => setTimeout(r, 20));
  coord.enqueue('b1:51911111111', { userText: 'mensaje 2' }, runner);

  await new Promise((r) => setTimeout(r, 200));

  assert.equal(results.length, 2);
  assert.equal(results[0].label, 'mensaje 1');
  assert.equal(results[0].currentAfterWork, false); // descartado por obsoleto
  assert.equal(results[1].label, 'mensaje 2');
  assert.equal(results[1].currentAfterWork, true); // único válido para enviar
});

test('ConversationTurnCoordinator cancela respuesta pendiente cuando responde un asesor humano', async () => {
  const coord = new ConversationTurnCoordinator({ debounceMs: 80 });
  let executed = 0;

  coord.enqueue('b1:51922222222', { userText: 'hola' }, async () => {
    executed += 1;
  });

  await new Promise((r) => setTimeout(r, 25));
  coord.cancelConversation('b1:51922222222');
  await new Promise((r) => setTimeout(r, 120));

  assert.equal(executed, 0);
});

test('isParaphrasedDuplicateReply bloquea respuestas parafraseadas con los mismos precios/datos', () => {
  const now = Date.now();
  const conv = {
    messages: [
      {
        sender: 'bot',
        text: '🍕 La *Pizza Pepperoni Familiar* cuesta *S/ 45.00*. El delivery a tu zona sale *S/ 5.00* (Total *S/ 50.00*).',
        timestamp: new Date(now - 15_000).toISOString(),
        status: 'sent',
      },
    ],
  };

  // Mismo mensaje parafraseado 15s después sin cambios de estado
  const paraphrased =
    'La Pizza Pepperoni Familiar tiene un precio de S/ 45.00 y el envío delivery es S/ 5.00, dando un total de S/ 50.00.';
  const resBlocked = isParaphrasedDuplicateReply(paraphrased, conv, { nowMs: now, stateMutated: false });
  assert.equal(resBlocked.blocked, true);

  // Si hubo mutación real en el carrito/pedido, siempre se permite
  const resMutated = isParaphrasedDuplicateReply(paraphrased, conv, { nowMs: now, stateMutated: true });
  assert.equal(resMutated.blocked, false);

  // Respuesta realmente distinta sí se permite
  const distinct = '¿Deseas pagar con Yape, Plin, tarjeta o efectivo contra entrega?';
  const resDistinct = isParaphrasedDuplicateReply(distinct, conv, { nowMs: now, stateMutated: false });
  assert.equal(resDistinct.blocked, false);
});

test('isNonActionableAck silencia cierres cortos cuando el bot no dejó pregunta abierta', () => {
  const now = Date.now();
  const closedConv = {
    messages: [
      {
        sender: 'bot',
        text: '¡Perfecto! Tu pedido #WA-1042 ya está en cocina y llega en 30 minutos.',
        timestamp: new Date(now - 20_000).toISOString(),
      },
    ],
  };
  assert.equal(isNonActionableAck({ userText: 'ok gracias', conv: closedConv, nowMs: now }), true);
  assert.equal(isNonActionableAck({ userText: '👍', conv: closedConv, nowMs: now }), true);
  assert.equal(isNonActionableAck({ userText: '', isSticker: true, conv: closedConv, nowMs: now }), true);

  // Si el bot hizo una pregunta abierta, "ok" o "dale" NO se silencia
  const questionConv = {
    messages: [
      {
        sender: 'bot',
        text: '¿Confirmamos tu pedido por S/ 50.00?',
        timestamp: new Date(now - 20_000).toISOString(),
      },
    ],
  };
  assert.equal(isNonActionableAck({ userText: 'dale', conv: questionConv, nowMs: now }), false);
  assert.equal(isNonActionableAck({ userText: 'muchas gracias', conv: questionConv, nowMs: now }), true);
});

test('isModelNoReply y sanitizeWhatsAppReply limpian formato y detectan [NO_REPLY]', () => {
  assert.equal(isModelNoReply('[NO_REPLY]'), true);
  assert.equal(isModelNoReply('  [NO_REPLY]  '), true);
  assert.equal(isModelNoReply('Claro, ya agregué tu pizza.'), false);

  const raw = '### Resumen\n**Pizza Familiar** lista usando `buscar_productos`.\n\n\n¡Gracias!';
  const clean = sanitizeWhatsAppReply(raw);
  assert.equal(clean, '*Resumen*\n*Pizza Familiar* lista usando el sistema.\n\n¡Gracias!');
});
