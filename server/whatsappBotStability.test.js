const test = require('node:test');
const assert = require('node:assert/strict');
const {
  isParaphrasedDuplicateReply,
  isDuplicateCtaUrlReply,
  isPhoneExcluded,
  isModelNoReply,
  isNonActionableAck,
  extractAndStripLeakedCtaCall,
  sanitizeWhatsAppReply,
  matchesKeywordWholeWord,
  buildHandoffSummary,
  isComplexNaturalInquiry,
  resolveSmartFlowNode,
  detectOrderIntentZeroCost,
  buildSmartPauseUntil,
  shouldAutoReactivateBot,
  collectEffectiveWallets,
  enforcePaymentNumbersFirewall,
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

test('matchesKeywordWholeWord evita falsos positivos por subcadena (hi en hijito/chicha)', () => {
  assert.equal(matchesKeywordWholeWord('cumpleaños de mi hijito', 'hi'), false);
  assert.equal(matchesKeywordWholeWord('tienen chicha morada?', 'hi'), false);
  assert.equal(matchesKeywordWholeWord('hi', 'hi'), true);
  assert.equal(matchesKeywordWholeWord('VER TIENDA', 'tienda'), true);
  assert.equal(matchesKeywordWholeWord('Hola, buenas tardes', 'hola'), true);
});

test('resolveSmartFlowNode no secuestra consultas largas que empiezan con Hola (caso cumpleaños colegio)', () => {
  const nodes = [
    { id: 'welcome', type: 'welcome', triggerKeywords: ['hola', 'buenas', 'inicio', 'menu', 'hi'] },
    { id: 'store_link', type: 'cta_url', triggerKeywords: ['tienda', 'pedir', 'carta', 'ver tienda'] },
    { id: 'order_status', type: 'order_status', triggerKeywords: ['pedido', 'seguimiento', 'estado'] },
    { id: 'handoff', type: 'handoff', triggerKeywords: ['asesor', 'humano', 'reclamo'] },
  ];
  const welcomeNode = nodes[0];
  const gigiMsg =
    'Hola, tengo un cumpleaños de mi hijito el día de mañana pero haremos en el colegio tengo un compartir pero quieren temprano para las 11:30 am es posible que nos puedan separar 3 pizzas de 12 piezas';

  assert.equal(isComplexNaturalInquiry(gigiMsg), true);

  // Con IA activa: va directo al Agente IA, nunca a Bienvenida
  const withAi = resolveSmartFlowNode({
    rawText: gigiMsg,
    nodes,
    welcomeNode,
    welcomeTriggerMode: 'keywords',
    hasRecentBotReply: true,
    hasVeryRecentBotReply: true,
    aiEnabled: true,
  });
  assert.equal(withAi.useAiAgent, true);
  assert.equal(withAi.targetNode, null);

  // Sin IA activa pero con interacción previa del bot: deriva a asesor humano en vez de repetir Bienvenida
  const withoutAi = resolveSmartFlowNode({
    rawText: gigiMsg,
    nodes,
    welcomeNode,
    welcomeTriggerMode: 'keywords',
    hasRecentBotReply: true,
    hasVeryRecentBotReply: true,
    aiEnabled: false,
  });
  assert.equal(withoutAi.autoHandoffForComplexInquiry, true);
  assert.equal(withoutAi.targetNode, null);

  // Comandos cortos siguen funcionando normalmente
  const verTienda = resolveSmartFlowNode({
    rawText: 'VER TIENDA',
    nodes,
    welcomeNode,
    welcomeTriggerMode: 'keywords',
    hasRecentBotReply: false,
    hasVeryRecentBotReply: false,
    aiEnabled: true,
  });
  assert.equal(verTienda.targetNode?.id, 'store_link');
  assert.equal(verTienda.useAiAgent, false);

  // Saludo puro inicial activa bienvenida
  const bareHola = resolveSmartFlowNode({
    rawText: 'Hola',
    nodes,
    welcomeNode,
    welcomeTriggerMode: 'keywords',
    hasRecentBotReply: false,
    hasVeryRecentBotReply: false,
    aiEnabled: true,
  });
  assert.equal(bareHola.targetNode?.id, 'welcome');

  // Saludo puro cuando el bot ya respondió hace pocos minutos en modo IA -> responde natural con IA
  const repeatHola = resolveSmartFlowNode({
    rawText: 'Hola',
    nodes,
    welcomeNode,
    welcomeTriggerMode: 'keywords',
    hasRecentBotReply: true,
    hasVeryRecentBotReply: true,
    aiEnabled: true,
  });
  assert.equal(repeatHola.useAiAgent, true);
});

test('detectOrderIntentZeroCost intercepta intención de pedido, catálogo, audio y texto largo sin IA', () => {
  const catalog = [
    { name: 'Pizza Khalessi Especial', category: 'Pizzas Artesanales' },
    { name: 'Calzone Napolitano', category: 'Entradas' },
  ];

  // Frases de compra comunes
  for (const phrase of ['quiero pedir', 'una pepperoni', 'precio por favor', 'tienen delivery?', 'pasame la carta']) {
    const res = detectOrderIntentZeroCost({ userText: phrase, catalog });
    assert.equal(res.matched, true, `Debe interceptar "${phrase}"`);
    assert.equal(res.reason, 'order_keyword');
  }

  // Coincidencia directa con producto del catálogo ERP
  const prodMatch = detectOrderIntentZeroCost({ userText: 'tienen calzone napolitano hoy?', catalog });
  assert.equal(prodMatch.matched, true);
  assert.equal(prodMatch.reason, 'catalog_product_match');

  // Nota de voz -> rechazo amable directo a /carta
  const audioRes = detectOrderIntentZeroCost({ userText: '', mediaType: 'audio', catalog });
  assert.equal(audioRes.matched, true);
  assert.equal(audioRes.reason, 'audio_order_reject');

  // Texto largo dictando pedido -> rechazo amable directo a /carta
  const longOrder =
    'Hola buenas noches, quisiera una familiar mitad hawaiana mitad pepperoni sin cebolla, un pan al ajo y una inca kola de 1.5L para Av. Larco 450, pago con Yape';
  const longRes = detectOrderIntentZeroCost({ userText: longOrder, catalog });
  assert.equal(longRes.matched, true);
  assert.equal(longRes.reason, 'long_text_order_reject');

  // Consultas de soporte/seguimiento/facturación NO deben ser secuestradas por /carta
  for (const supportMsg of [
    'donde esta mi pedido',
    'necesito factura con mi ruc 20123456789',
    'tengo un reclamo, llego fria',
    'quiero hablar con un asesor humano',
  ]) {
    const res = detectOrderIntentZeroCost({ userText: supportMsg, catalog });
    assert.equal(res.matched, false, `No debe secuestrar soporte: "${supportMsg}"`);
  }
});

test('buildSmartPauseUntil y shouldAutoReactivateBot gestionan pausa configurable y cierre de chat', () => {
  const baseNow = Date.UTC(2026, 11, 11, 20, 0, 0);
  const until30 = buildSmartPauseUntil(30, baseNow);
  assert.equal(Date.parse(until30), baseNow + 30 * 60_000);
  assert.equal(buildSmartPauseUntil(0, baseNow), undefined);

  // Dentro de la ventana de pausa -> sigue en modo humano
  const activeHumanConv = { controlMode: 'human', pausedUntil: until30, isArchived: false };
  assert.equal(shouldAutoReactivateBot(activeHumanConv, { nowMs: baseNow + 15 * 60_000 }).shouldReactivate, false);

  // Expirada la pausa -> reactiva bot automáticamente
  const expiredCheck = shouldAutoReactivateBot(activeHumanConv, { nowMs: baseNow + 31 * 60_000 });
  assert.equal(expiredCheck.shouldReactivate, true);
  assert.equal(expiredCheck.reason, 'pause_expired');

  // Chat archivado/cerrado -> reactiva bot automáticamente si reactivateOnClose es true
  const archivedConv = { controlMode: 'human', pausedUntil: until30, isArchived: true };
  const closedCheck = shouldAutoReactivateBot(archivedConv, { nowMs: baseNow + 5 * 60_000, reactivateOnClose: true });
  assert.equal(closedCheck.shouldReactivate, true);
  assert.equal(closedCheck.reason, 'chat_closed');

  // Si reactivateOnClose es false, respeta la pausa
  assert.equal(
    shouldAutoReactivateBot(archivedConv, { nowMs: baseNow + 5 * 60_000, reactivateOnClose: false }).shouldReactivate,
    false
  );
});

test('extractAndStripLeakedCtaCall y sanitizeWhatsAppReply rescatan y limpian llamadas cta_url filtradas', () => {
  const leakedReply =
    '¡Hola! 👋 Bienvenido a Pizza Khalessi.\n\n' +
    'Para ver nuestra carta completa, arma tu pedido aquí:\n\n' +
    '(Usa enviar_interaccion_whatsapp con tipo="cta_url", cta_texto="🍕 Ver Carta y Pedir", cta_url="https://pizzakhalessi.com/carta?wa=1&phone=51906736252&branch=tenant-belaunde")';

  const extracted = extractAndStripLeakedCtaCall(leakedReply);
  assert.equal(extracted.found, true);
  assert.equal(extracted.ctaLabel, '🍕 Ver Carta y Pedir');
  assert.equal(
    extracted.ctaUrl,
    'https://pizzakhalessi.com/carta?wa=1&phone=51906736252&branch=tenant-belaunde'
  );
  assert.equal(extracted.cleanText.includes('cta_url'), false);
  assert.equal(extracted.cleanText.includes('https://'), false);

  const sanitized = sanitizeWhatsAppReply(leakedReply);
  assert.equal(sanitized.includes('el sistema'), false);
  assert.equal(sanitized.includes('cta_url'), false);
  assert.equal(sanitized.includes('https://'), false);
  assert.ok(sanitized.includes('Bienvenido a Pizza Khalessi'));
});

test('collectEffectiveWallets y enforcePaymentNumbersFirewall bloquean alucinaciones Yape (912/Gastro) y generan número copiable', () => {
  const wallets = collectEffectiveWallets(
    { commercialName: 'Pizza Khalessi', wallets: [] },
    [{ id: 'tenant-belaunde', name: 'Local Belaunde', yapeNumber: '51935292793', yapeHolderName: 'Cesar Mendoza' }],
    'Pizza Khalessi'
  );
  assert.equal(wallets.length, 1);
  assert.equal(wallets[0].phone, '935292793');
  assert.equal(wallets[0].holderName, 'Cesar Mendoza');

  // Caso 1: La IA alucina 912 345 678 a nombre de Gastro -> firewall lo corrige al real y devuelve número copiable
  const hallucinated = 'Puedes yapear al 912 345 678 a nombre de Gastro.';
  const fixed = enforcePaymentNumbersFirewall(hallucinated, {
    allowedWallets: wallets,
    allowedPhones: ['51935292793'],
    brandName: 'Pizza Khalessi',
  });
  assert.equal(fixed.firewallTriggered, true);
  assert.equal(fixed.text.includes('912'), false);
  assert.equal(fixed.text.includes('Gastro'), false);
  assert.ok(fixed.text.includes('935292793'));
  assert.ok(fixed.text.includes('Pizza Khalessi'));
  assert.equal(fixed.copyableWalletPhone, '935292793');

  // Caso 2: Sin billetera configurada -> bloquea el número alucinado y recomienda handoff a asesor
  const blocked = enforcePaymentNumbersFirewall('Yapea al 912345678', {
    allowedWallets: [],
    allowedPhones: [],
    brandName: 'Pizza Khalessi',
  });
  assert.equal(blocked.firewallTriggered, true);
  assert.equal(blocked.handoffRecommended, true);
  assert.equal(blocked.text.includes('912345678'), false);
  assert.equal(blocked.copyableWalletPhone, '');

  // Caso 3: La IA responde bien con el número real -> no dispara firewall pero igual entrega copyableWalletPhone
  const cleanRes = enforcePaymentNumbersFirewall('Nuestro Yape oficial es 935 292 793 a nombre de Pizza Khalessi.', {
    allowedWallets: wallets,
    allowedPhones: ['51935292793'],
    brandName: 'Pizza Khalessi',
  });
  assert.equal(cleanRes.firewallTriggered, false);
  assert.equal(cleanRes.copyableWalletPhone, '935292793');
});

test('isPhoneExcluded detecta números internos en formatos 9 dígitos, 51... y +51 con espacios', () => {
  const excluded = [
    { id: '1', phone: '987654321', label: 'Cocina' },
    { id: '2', phone: '+51 912 345 678', label: 'Repartidor 1' },
  ];

  const m1 = isPhoneExcluded('51987654321', excluded);
  assert.ok(m1);
  assert.equal(m1.label, 'Cocina');

  const m2 = isPhoneExcluded('912345678', excluded);
  assert.ok(m2);
  assert.equal(m2.label, 'Repartidor 1');

  assert.equal(isPhoneExcluded('51999888777', excluded), null);
  assert.equal(isPhoneExcluded('51987654321', []), null);
});

test('isDuplicateCtaUrlReply bloquea reenvío duplicado del botón /carta dentro del cooldown y permite solicitud explícita tras 30s', () => {
  const now = Date.now();
  const conv = {
    messages: [
      {
        sender: 'bot',
        text: '¡Haz tu pedido fácil! Explora nuestra carta.',
        interactiveType: 'cta_url',
        ctaUrl: 'https://pizzakhalessi.com/carta?branch=1',
        timestamp: new Date(now - 60_000).toISOString(),
        status: 'sent',
      },
    ],
  };

  // Mismo destino /carta con texto distinto y mensaje genérico -> bloqueado
  const blocked = isDuplicateCtaUrlReply(
    {
      text: '¡Claro que sí! Aquí tienes nuestra carta.',
      interactiveType: 'cta_url',
      ctaUrl: 'https://pizzakhalessi.com/carta?utm=test',
    },
    conv,
    { cooldownMs: 180_000, lastUserText: 'buenas tardes', nowMs: now }
  );
  assert.equal(blocked.blocked, true);
  assert.equal(blocked.reason, 'duplicate_cta_cooldown');

  // Si el cliente pide explícitamente la carta después de 30s -> permitido
  const allowedExplicit = isDuplicateCtaUrlReply(
    {
      text: 'Aquí tienes nuevamente el enlace.',
      interactiveType: 'cta_url',
      ctaUrl: 'https://pizzakhalessi.com/carta',
    },
    conv,
    { cooldownMs: 180_000, lastUserText: 'pásame la carta porfa', nowMs: now }
  );
  assert.equal(allowedExplicit.blocked, false);
  assert.equal(allowedExplicit.reason, 'explicit_link_request');
});

test('isNonActionableAck silencia cierres cortos tras preguntas de cortesía pero no tras preguntas operativas', () => {
  const now = Date.now();
  const convCourtesy = {
    messages: [
      {
        sender: 'bot',
        text: 'Tu pedido #1081 ya está en camino 🛵 ¿Te puedo ayudar en algo más?',
        timestamp: new Date(now - 8 * 60 * 1000).toISOString(), // 8 min (<15 min)
      },
    ],
  };
  assert.equal(isNonActionableAck({ userText: 'ok', conv: convCourtesy, nowMs: now }), true);
  assert.equal(isNonActionableAck({ userText: '👍', conv: convCourtesy, nowMs: now }), true);

  const convOperational = {
    messages: [
      {
        sender: 'bot',
        text: '¿Deseas delivery o recojo en tienda?',
        timestamp: new Date(now - 60 * 1000).toISOString(),
      },
    ],
  };
  assert.equal(isNonActionableAck({ userText: 'ok', conv: convOperational, nowMs: now }), false);
  assert.equal(isNonActionableAck({ userText: 'muchas gracias', conv: convOperational, nowMs: now }), true);
});

test('buildHandoffSummary genera resumen operativo con cliente, carrito, comanda y etiquetas', () => {
  const summary = buildHandoffSummary({
    conv: {
      channel: 'whatsapp',
      customerName: 'Ana Pérez',
      customerPhone: '51987654321',
      linkedOrderNumber: 'WA-204',
      tags: ['VIP', 'Delivery'],
      cart: [
        { quantity: 2, productName: 'Pizza Pepperoni', unitPrice: 35 },
        { quantity: 1, productName: 'Inca Kola 1.5L', unitPrice: 12 },
      ],
      comandaVirtual: {
        deliveryType: 'delivery',
        paymentMethod: 'yape_plin',
        address: 'Av. Larco 123',
      },
    },
    reason: 'Pedido corporativo',
    shortSummary: 'Solicita 20 cajas para viernes',
  });
  assert.match(summary, /Derivación a asesor \(WhatsApp\)/);
  assert.match(summary, /Pedido corporativo/);
  assert.match(summary, /Ana Pérez/);
  assert.match(summary, /#WA-204/);
  assert.match(summary, /2x Pizza Pepperoni/);
  assert.match(summary, /S\/ 82\.00/);
  assert.match(summary, /Av\. Larco 123/);
  assert.match(summary, /VIP, Delivery/);
});

test('selectSpecialistProfile enruta correctamente por intención y acota tools en modo carta_only', () => {
  const { selectSpecialistProfile } = require('./whatsappAiAgent');

  const sales = selectSpecialistProfile({ userText: 'Hola quiero pedir una pizza familiar con delivery' });
  assert.equal(sales.profile.id, 'sales');
  assert.ok(sales.profile.tools.includes('gestionar_carrito'));
  assert.ok(!sales.profile.tools.includes('emitir_comprobante_sunat'));

  const billing = selectSpecialistProfile({ userText: 'Necesito factura con RUC 20123456789' });
  assert.equal(billing.profile.id, 'billing');
  assert.ok(billing.profile.tools.includes('emitir_comprobante_sunat'));
  assert.ok(!billing.profile.tools.includes('gestionar_carrito'));

  const tracking = selectSpecialistProfile({ userText: '¿Dónde está mi pedido? ¿Ya salió el motorizado?' });
  assert.equal(tracking.profile.id, 'tracking');
  assert.ok(tracking.profile.tools.includes('consultar_estado_pedido'));

  const support = selectSpecialistProfile({ userText: 'Tengo un reclamo, mi pizza llegó fría y quiero hablar con un asesor' });
  assert.equal(support.profile.id, 'support');
  assert.ok(support.profile.tools.includes('derivar_a_asesor'));

  const account = selectSpecialistProfile({ userText: 'Quiero crear cuenta para acumular mis puntos' });
  assert.equal(account.profile.id, 'account');
  assert.ok(account.profile.tools.includes('registrar_cuenta_cliente'));

  const cartaSales = selectSpecialistProfile({ userText: 'Quiero pedir pizza pepperoni', isCartaOnly: true });
  assert.equal(cartaSales.profile.id, 'sales');
  assert.ok(!cartaSales.profile.tools.includes('gestionar_carrito'));
  assert.ok(cartaSales.profile.tools.includes('enviar_interaccion_whatsapp'));
});

test('matchesKeywordWholeWord evita falsos positivos con subcadenas cortas', () => {
  assert.equal(matchesKeywordWholeWord('quiero ir a la panadería', 'pan'), false);
  assert.equal(matchesKeywordWholeWord('una silla por favor', 'si'), false);
  assert.equal(matchesKeywordWholeWord('tienen menú de pizzas?', 'menu'), true);
  assert.equal(matchesKeywordWholeWord('sí, quiero pedir', 'si'), true);
});


