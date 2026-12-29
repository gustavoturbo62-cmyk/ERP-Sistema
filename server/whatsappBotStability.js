/**
 * Khalessi Pizza ERP — Capa de Estabilidad, Concurrencia y Anti-Parafraseo para Bot IA de WhatsApp
 * Cero dependencias externas. Compatible con Node.js 18+ en cPanel / VPS.
 */

const NO_REPLY_TOKEN_REGEX = /\[NO_REPLY\]/i;

const SPANISH_STOPWORDS = new Set([
  'a', 'al', 'algo', 'ante', 'asi', 'aun', 'bajo', 'bien', 'buenas', 'bueno', 'buenos',
  'cada', 'casi', 'claro', 'como', 'con', 'contra', 'cual', 'cuando', 'de', 'del', 'desde',
  'donde', 'el', 'ella', 'ellas', 'ellos', 'en', 'entre', 'era', 'eres', 'es', 'esa', 'esas',
  'ese', 'eso', 'esos', 'esta', 'estaba', 'estan', 'estas', 'este', 'esto', 'estos', 'estoy',
  'fue', 'ha', 'hace', 'hacia', 'hasta', 'hay', 'hola', 'la', 'las', 'le', 'les', 'lo', 'los',
  'mas', 'me', 'mi', 'mis', 'mucho', 'muy', 'nada', 'ni', 'no', 'nos', 'nosotros', 'nuestra',
  'nuestro', 'o', 'otra', 'otro', 'para', 'pero', 'poco', 'por', 'porque', 'puede', 'puedo',
  'que', 'quien', 'se', 'sea', 'ser', 'si', 'sin', 'sobre', 'solo', 'somos', 'son', 'soy',
  'su', 'sus', 'tambien', 'te', 'tenemos', 'tengo', 'ti', 'tiene', 'tienen', 'todo', 'todos',
  'tu', 'tus', 'un', 'una', 'unas', 'uno', 'unos', 'usted', 'ustedes', 'va', 'vamos', 'van',
  'voy', 'y', 'ya', 'yo',
]);

const INTERNAL_TOOL_NAMES = [
  'buscar_productos',
  'obtener_detalle_producto',
  'consultar_info_empresa',
  'consultar_estado_pedido',
  'verificar_cobertura_delivery',
  'gestionar_carrito',
  'actualizar_comanda_virtual',
  'consultar_cuenta_cliente',
  'registrar_cuenta_cliente',
  'crear_pedido_erp',
  'derivar_a_asesor',
  'consultar_ruc_dni',
  'emitir_comprobante_sunat',
  'consultar_tipo_cambio_sunat',
  'enviar_interaccion_whatsapp',
];

const SHORT_ACK_PATTERNS = [
  /^(ok|oki|okis|oks|okay|okey|vale|listo|ya|ya esta|va|dale|genial|perfecto|chevere|bacan|super|excelente|entendido|claro|gracias|muchas gracias|mil gracias|te agradezco|graciass+|grx|de acuerdo|bien|muy bien|esta bien|ta bien|esta bien gracias|bueno|bueno gracias|aja|sip|si gracias|ok gracias|ya gracias|listo gracias|dale gracias|va gracias|perfecto gracias|chevere gracias|excelente gracias|todo bien|nada mas|eso es todo|por ahora no|no gracias|hasta luego|chao|chau|nos vemos|bendiciones)$/i,
  /^[\p{Emoji}\p{Emoji_Presentation}\p{Extended_Pictographic}\s!?.,]+$/u,
];

const COURTESY_CLOSING_QUESTION_REGEX =
  /¿?[^?¿.\n]*(?:algo\s+m[aá]s|en\s+qu[eé]\s+m[aá]s\s+te\s+(?:puedo\s+)?ayud|te\s+puedo\s+ayudar\s+en\s+algo|deseas\s+algo\s+m[aá]s|necesitas\s+algo\s+m[aá]s|alguna\s+otra\s+(?:duda|consulta))[^?¿.\n]*\??/gi;

const EXPLICIT_LINK_REQUEST_REGEX =
  /\b(carta|menu|link|enlace|catalogo|tienda|web|volver\s+a\s+enviar|reenvia|pasame\s+la\s+carta|enviame\s+la\s+carta)\b/i;

function normalizeForComparison(text) {
  return String(text || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[\p{Emoji_Presentation}\p{Extended_Pictographic}]/gu, ' ')
    .replace(/[*_~`#>]+/g, ' ')
    .replace(/https?:\/\/\S+/g, ' URL ')
    .replace(/[^a-z0-9/\s.,-]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function extractSignificantTokens(text) {
  const norm = normalizeForComparison(text);
  if (!norm) return [];
  return norm
    .split(' ')
    .map((t) => t.replace(/^[.,-]+|[.,-]+$/g, ''))
    .filter((t) => t.length >= 2 && !SPANISH_STOPWORDS.has(t));
}

function buildBigrams(tokens) {
  const out = [];
  for (let i = 0; i < tokens.length - 1; i++) {
    out.push(`${tokens[i]}_${tokens[i + 1]}`);
  }
  return out;
}

function jaccardSimilarity(listA, listB) {
  const setA = new Set(listA);
  const setB = new Set(listB);
  if (setA.size === 0 && setB.size === 0) return 1;
  if (setA.size === 0 || setB.size === 0) return 0;
  let intersection = 0;
  for (const item of setA) {
    if (setB.has(item)) intersection += 1;
  }
  const union = setA.size + setB.size - intersection;
  return union > 0 ? intersection / union : 0;
}

function extractKeyEntities(text) {
  const raw = String(text || '');
  const entities = new Set();
  // Precios (S/ 45.00, S/45)
  const priceMatches = raw.match(/s\/\s*\d+(?:[.,]\d{1,2})?/gi) || [];
  for (const m of priceMatches) {
    entities.add(m.toLowerCase().replace(/\s+/g, '').replace(',', '.'));
  }
  // Códigos de pedido (#1042, WA-1042, PED-1042)
  const orderMatches = raw.match(/(?:#|wa-|ped-)\d{2,}/gi) || [];
  for (const m of orderMatches) {
    entities.add(m.toLowerCase());
  }
  // URLs
  const urlMatches = raw.match(/https?:\/\/[^\s)]+/gi) || [];
  for (const m of urlMatches) {
    entities.add(m.toLowerCase().replace(/[.,;!?]+$/, ''));
  }
  // Teléfonos / Yape (9 dígitos empezando en 9)
  const phoneMatches = raw.match(/\b9\d{8}\b/g) || [];
  for (const m of phoneMatches) {
    entities.add(m);
  }
  return Array.from(entities);
}

/**
 * Calcula qué tan similar es una respuesta candidata respecto a un mensaje reciente del bot.
 * Combina similitud de tokens significativos, bigramas y coincidencia de entidades (precios, códigos, URLs).
 */
function computeReplySimilarity(candidateText, previousText) {
  const normA = normalizeForComparison(candidateText);
  const normB = normalizeForComparison(previousText);
  if (!normA || !normB) return { score: 0, tokenScore: 0, bigramScore: 0, entityScore: 0, exact: false };
  if (normA === normB) {
    return { score: 1, tokenScore: 1, bigramScore: 1, entityScore: 1, exact: true };
  }

  const tokensA = extractSignificantTokens(candidateText);
  const tokensB = extractSignificantTokens(previousText);
  const tokenScore = jaccardSimilarity(tokensA, tokensB);

  const bigramsA = buildBigrams(tokensA);
  const bigramsB = buildBigrams(tokensB);
  const bigramScore = bigramsA.length > 0 && bigramsB.length > 0 ? jaccardSimilarity(bigramsA, bigramsB) : tokenScore;

  const entA = extractKeyEntities(candidateText);
  const entB = extractKeyEntities(previousText);
  const hasEntities = entA.length > 0 && entB.length > 0;
  const entityScore = hasEntities ? jaccardSimilarity(entA, entB) : 0;

  // Ponderación: si ambos mensajes comparten entidades clave (mismos precios/códigos/URLs), reforzar señal de parafraseo
  const score = hasEntities
    ? tokenScore * 0.5 + bigramScore * 0.2 + entityScore * 0.3
    : tokenScore * 0.72 + bigramScore * 0.28;

  return {
    score: Number(score.toFixed(3)),
    tokenScore: Number(tokenScore.toFixed(3)),
    bigramScore: Number(bigramScore.toFixed(3)),
    entityScore: Number(entityScore.toFixed(3)),
    exact: false,
  };
}

/**
 * Evalúa si una respuesta candidata del bot es un duplicado o parafraseo innecesario
 * de alguno de los últimos 2 mensajes del bot enviados en la ventana de tiempo.
 */
function isParaphrasedDuplicateReply(candidateText, conv, options = {}) {
  const {
    windowMs = 90_000,
    threshold = 0.72,
    entityThreshold = 0.65,
    stateMutated = false,
    nowMs = Date.now(),
  } = options;

  // Si en este turno el carrito cambió, se creó un pedido o se emitió comprobante, siempre permitir envío
  if (stateMutated) {
    return { blocked: false, score: 0, reason: 'state_mutated' };
  }

  const trimmed = String(candidateText || '').trim();
  if (!trimmed) {
    return { blocked: true, score: 1, reason: 'empty_reply' };
  }

  const messages = Array.isArray(conv?.messages) ? conv.messages : [];
  const recentBotMessages = [];
  for (let i = messages.length - 1; i >= 0 && recentBotMessages.length < 2; i--) {
    const m = messages[i];
    if (!m || m.sender !== 'bot' || !m.text) continue;
    if (m.status === 'failed') continue;
    const ts = Date.parse(m.timestamp || '');
    if (Number.isFinite(ts) && nowMs - ts <= windowMs) {
      recentBotMessages.push(m);
    }
  }

  if (recentBotMessages.length === 0) {
    return { blocked: false, score: 0, reason: 'no_recent_bot_message' };
  }

  let highest = { score: 0, entityScore: 0, exact: false };
  for (const prev of recentBotMessages) {
    const sim = computeReplySimilarity(trimmed, prev.text);
    if (sim.score > highest.score) {
      highest = sim;
    }
    const effectiveThreshold = sim.entityScore >= 0.8 ? entityThreshold : threshold;
    if (sim.exact || sim.score >= effectiveThreshold) {
      return {
        blocked: true,
        score: sim.score,
        reason: sim.exact ? 'exact_duplicate' : 'paraphrased_duplicate',
      };
    }
  }

  return { blocked: false, score: highest.score, reason: 'distinct_reply' };
}

/**
 * Detecta si la respuesta del modelo indica explícitamente que no debe enviarse nada ([NO_REPLY]).
 */
function isModelNoReply(replyText) {
  const raw = String(replyText || '').trim();
  if (!raw) return true;
  if (NO_REPLY_TOKEN_REGEX.test(raw)) {
    const withoutToken = raw.replace(NO_REPLY_TOKEN_REGEX, '').trim();
    return withoutToken.length === 0 || withoutToken.length <= 12;
  }
  return false;
}

/**
 * Detecta mensajes cortos de cierre/acuse de recibo ("ok", "gracias", "👍", sticker solo)
 * cuando el bot acaba de responder y no dejó una pregunta abierta.
 */
function isNonActionableAck({ userText, buttonId, mediaType, isSticker, location, conv, nowMs = Date.now() }) {
  if (buttonId || location) return false;
  if (mediaType && !isSticker) return false; // imagen, audio, documento o video siempre se atienden

  const trimmed = String(userText || '').trim();

  // Sticker sin texto
  if (isSticker && !trimmed) {
    return true;
  }

  if (!trimmed) return false;

  const normalized = trimmed
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[!¡.,]+$/g, '')
    .trim();

  const matchesAck = SHORT_ACK_PATTERNS.some((re) => re.test(normalized));
  if (!matchesAck) return false;

  // Verificar si el último mensaje del bot fue reciente (<15 min) y NO contiene una pregunta operativa abierta
  const messages = Array.isArray(conv?.messages) ? conv.messages : [];
  let lastBot = null;
  for (let i = messages.length - 1; i >= 0; i--) {
    const m = messages[i];
    if (m && (m.sender === 'bot' || m.sender === 'agent') && m.text) {
      lastBot = m;
      break;
    }
  }
  if (!lastBot) return false;

  const lastBotTs = Date.parse(lastBot.timestamp || '');
  if (!Number.isFinite(lastBotTs) || nowMs - lastBotTs > 15 * 60 * 1000) {
    return false;
  }

  // Si el bot hizo una pregunta directa (ej. "¿Delivery o recojo?"), "ok" o "dale" puede ser una respuesta válida,
  // SALVO que la única pregunta sea una fórmula de cortesía al cierre ("¿Te puedo ayudar en algo más?")
  const lastBotText = String(lastBot.text || '');
  const botAskedQuestion = /[?¿]/.test(lastBotText);
  if (botAskedQuestion) {
    const nonCourtesyRemainder = lastBotText.replace(COURTESY_CLOSING_QUESTION_REGEX, '');
    const hasOperationalQuestion = /[?¿]/.test(nonCourtesyRemainder);
    if (!hasOperationalQuestion) {
      return true;
    }
    // Si hay pregunta operativa real, solo silenciar agradecimientos/despedidas explícitas
    return /^(gracias|muchas gracias|mil gracias|te agradezco|graciass+|grx|nada mas|eso es todo|no gracias|ok gracias|ya gracias|listo gracias|perfecto gracias|bueno gracias|esta bien gracias|todo bien|hasta luego|chao|chau|nos vemos|bendiciones)$/i.test(
      normalized
    );
  }

  return true;
}

/**
 * Determina si un número de teléfono entrante pertenece a la lista de números excluidos del bot
 * (ej. números internos del equipo, repartidores o coordinación).
 * Soporta formatos "+51 987 654 321", "51987654321" o "987654321".
 */
function isPhoneExcluded(incomingPhone, excludedPhones) {
  if (!Array.isArray(excludedPhones) || excludedPhones.length === 0) return null;
  const rawDigits = String(incomingPhone || '').replace(/\D+/g, '');
  if (!rawDigits) return null;
  const incomingPe9 = rawDigits.length >= 9 ? rawDigits.slice(-9) : '';

  for (const entry of excludedPhones) {
    const phoneStr = typeof entry === 'string' ? entry : entry && entry.phone;
    const entryDigits = String(phoneStr || '').replace(/\D+/g, '');
    if (!entryDigits || entryDigits.length < 6) continue;

    const exactMatch = entryDigits === rawDigits;
    const entryPe9 = entryDigits.length >= 9 ? entryDigits.slice(-9) : '';
    const pe9Match =
      Boolean(incomingPe9 && entryPe9) &&
      incomingPe9.startsWith('9') &&
      entryPe9.startsWith('9') &&
      incomingPe9 === entryPe9;

    if (exactMatch || pe9Match) {
      return typeof entry === 'string'
        ? { phone: entry, label: '' }
        : { phone: String(entry.phone || ''), label: String(entry.label || '').trim() };
    }
  }
  return null;
}

function normalizeUrlForCooldown(url) {
  const raw = String(url || '').trim().toLowerCase();
  if (!raw) return '';
  try {
    const u = new URL(raw);
    return `${u.origin}${u.pathname.replace(/\/+$/, '')}`;
  } catch {
    return raw.split('?')[0].replace(/\/+$/, '');
  }
}

/**
 * Evita reenviar el mismo botón cta_url (ej. /carta) repetidamente dentro del cooldown configurado,
 * incluso cuando cambia el texto acompañante (ej. router carta_only vs IA).
 */
function isDuplicateCtaUrlReply(candidateReply, conv, options = {}) {
  const {
    cooldownMs = 180_000,
    minRepeatMs = 30_000,
    stateMutated = false,
    lastUserText = '',
    nowMs = Date.now(),
  } = options;

  if (stateMutated || !candidateReply || candidateReply.interactiveType !== 'cta_url') {
    return { blocked: false, reason: 'not_cta_url' };
  }
  if (!Number.isFinite(cooldownMs) || cooldownMs <= 0) {
    return { blocked: false, reason: 'cooldown_disabled' };
  }

  const candidateUrl = normalizeUrlForCooldown(candidateReply.ctaUrl);
  if (!candidateUrl) {
    return { blocked: false, reason: 'missing_cta_url' };
  }

  const messages = Array.isArray(conv?.messages) ? conv.messages : [];
  let lastMatchingTs = null;
  for (let i = messages.length - 1; i >= 0; i--) {
    const m = messages[i];
    if (!m || m.sender !== 'bot' || m.status === 'failed') continue;
    if (m.interactiveType !== 'cta_url' || !m.ctaUrl) continue;
    if (normalizeUrlForCooldown(m.ctaUrl) === candidateUrl) {
      const ts = Date.parse(m.timestamp || '');
      if (Number.isFinite(ts)) {
        lastMatchingTs = ts;
        break;
      }
    }
  }

  if (lastMatchingTs === null) {
    return { blocked: false, reason: 'no_recent_cta' };
  }

  const elapsedMs = nowMs - lastMatchingTs;
  if (elapsedMs < 0 || elapsedMs > cooldownMs) {
    return { blocked: false, reason: 'cooldown_expired' };
  }

  // Si el cliente pidió explícitamente el link/carta y ya pasaron al menos 30s, permitir reenvío
  const normUser = normalizeKeywordText(lastUserText);
  if (elapsedMs >= minRepeatMs && normUser && EXPLICIT_LINK_REQUEST_REGEX.test(normUser)) {
    return { blocked: false, reason: 'explicit_link_request' };
  }

  return {
    blocked: true,
    reason: 'duplicate_cta_cooldown',
    elapsedSeconds: Math.round(elapsedMs / 1000),
  };
}

/**
 * Detecta y extrae llamadas técnicas filtradas en texto plano (ej. cuando el LLM
 * escribe `(Usa enviar_interaccion_whatsapp con tipo="cta_url", cta_texto="...", cta_url="...")`
 * en lugar de invocar la herramienta).
 */
function extractAndStripLeakedCtaCall(text) {
  const raw = String(text || '');
  if (!raw) {
    return { found: false, ctaLabel: null, ctaUrl: null, cleanText: '' };
  }

  let found = false;
  let ctaLabel = null;
  let ctaUrl = null;

  const labelMatch = raw.match(/cta_texto\s*=\s*["']([^"']+)["']/i);
  if (labelMatch && labelMatch[1]) {
    ctaLabel = labelMatch[1].trim().slice(0, 20);
  }

  const urlMatch = raw.match(/cta_url\s*=\s*["'](https?:\/\/[^"'\s)]+)["']/i);
  if (urlMatch && urlMatch[1]) {
    ctaUrl = urlMatch[1].trim();
  }

  // Patrones comunes de filtración en paréntesis o línea suelta
  const leakedPatterns = [
    /\(\s*(?:usa|usar|llama\s+a|invoca|ejecuta)?[^()]*?(?:enviar_interaccion_whatsapp|el\s+sistema)[^()]*?tipo\s*=\s*["']?cta_url["']?[^()]*\)/gi,
    /\(\s*[^()]*?tipo\s*=\s*["']cta_url["'][^()]*?cta_url\s*=\s*["']https?:\/\/[^()]*\)/gi,
    /(?:^|\n)[^\n]*?(?:enviar_interaccion_whatsapp|tipo\s*=\s*["']cta_url["'])[^\n]*?cta_url\s*=\s*["']https?:\/\/[^\n]*/gi,
  ];

  let cleanText = raw;
  for (const re of leakedPatterns) {
    if (re.test(cleanText)) {
      found = true;
      cleanText = cleanText.replace(re, '');
    }
  }

  if (/tipo\s*=\s*["']cta_url["']/i.test(raw) && /cta_url\s*=\s*["']https?:\/\//i.test(raw)) {
    found = true;
  }

  cleanText = cleanText.replace(/\n{3,}/g, '\n\n').trim();
  return { found, ctaLabel, ctaUrl, cleanText };
}

/**
 * Sanitiza la respuesta de texto para formato nativo de WhatsApp y evita filtraciones técnicas.
 */
function sanitizeWhatsAppReply(text) {
  let out = String(text || '').trim();
  if (!out) return '';

  // Remover token [NO_REPLY] si vino acompañado de texto real
  out = out.replace(NO_REPLY_TOKEN_REGEX, '').trim();

  // Remover llamadas técnicas cta_url filtradas antes de reemplazar nombres de herramientas
  out = extractAndStripLeakedCtaCall(out).cleanText;

  // Convertir negrita Markdown (**texto**) a negrita WhatsApp (*texto*)
  out = out.replace(/\*\*([^*\n]+)\*\*/g, '*$1*');

  // Convertir encabezados Markdown (### Título) a negrita WhatsApp (*Título*)
  out = out.replace(/^#{1,6}\s+(.+)$/gm, '*$1*');

  // Limpiar backticks que envuelven nombres internos de herramientas o texto técnico
  for (const toolName of INTERNAL_TOOL_NAMES) {
    const toolRe = new RegExp(`\`?\\b${toolName}\\b\`?`, 'gi');
    out = out.replace(toolRe, 'el sistema');
  }

  // Normalizar saltos de línea excesivos (máximo 2 consecutivos)
  out = out.replace(/\n{3,}/g, '\n\n').trim();

  return out;
}

/**
 * Cache TTL en memoria para deduplicación estricta de IDs de mensajes entrantes (Meta / Octuvia).
 */
class InboundDeduplicator {
  constructor({ maxEntries = 5000, ttlMs = 24 * 60 * 60 * 1000 } = {}) {
    this.maxEntries = maxEntries;
    this.ttlMs = ttlMs;
    this.seen = new Map(); // id -> timestampMs
  }

  hasOrMark(id, nowMs = Date.now()) {
    const key = String(id || '').trim();
    if (!key) return false;

    const existing = this.seen.get(key);
    if (existing !== undefined && nowMs - existing < this.ttlMs) {
      return true;
    }

    this.seen.set(key, nowMs);
    if (this.seen.size > this.maxEntries) {
      this.prune(nowMs);
    }
    return false;
  }

  prune(nowMs = Date.now()) {
    for (const [k, ts] of this.seen.entries()) {
      if (nowMs - ts >= this.ttlMs) {
        this.seen.delete(k);
      }
    }
    while (this.seen.size > this.maxEntries) {
      const oldestKey = this.seen.keys().next().value;
      if (oldestKey === undefined) break;
      this.seen.delete(oldestKey);
    }
  }
}

/**
 * Coordinador de turnos por conversación:
 * - Agrupa ráfagas de mensajes consecutivos (debounce) en un solo turno.
 * - Mantiene `turnVersion` para descartar respuestas obsoletas si entra un nuevo mensaje mientras Gemini procesa.
 * - Permite cancelación instantánea cuando un asesor humano toma el control.
 * - Aplica anti-flood ante ráfagas extremas (>8 mensajes en 10s).
 */
class ConversationTurnCoordinator {
  constructor({ debounceMs = 2800, floodWindowMs = 10_000, floodMaxMessages = 8, floodExtraDelayMs = 2000 } = {}) {
    this.defaultDebounceMs = debounceMs;
    this.floodWindowMs = floodWindowMs;
    this.floodMaxMessages = floodMaxMessages;
    this.floodExtraDelayMs = floodExtraDelayMs;
    this.entries = new Map(); // convKey -> state
  }

  _getOrCreate(convKey) {
    let entry = this.entries.get(convKey);
    if (!entry) {
      entry = {
        version: 0,
        timer: null,
        inFlight: false,
        pendingItems: [],
        pendingRunner: null,
        recentTimestamps: [],
      };
      this.entries.set(convKey, entry);
    }
    return entry;
  }

  getVersion(convKey) {
    const entry = this.entries.get(convKey);
    return entry ? entry.version : 0;
  }

  isTurnCurrent(convKey, snapshotVersion) {
    const entry = this.entries.get(convKey);
    return Boolean(entry && entry.version === snapshotVersion);
  }

  /**
   * Cancela cualquier timer pendiente e invalida cualquier turno en vuelo (ej. cuando responde un asesor humano).
   */
  cancelConversation(convKey) {
    const entry = this.entries.get(convKey);
    if (!entry) return;
    entry.version += 1;
    if (entry.timer) {
      clearTimeout(entry.timer);
      entry.timer = null;
    }
    entry.pendingItems = [];
    entry.pendingRunner = null;
  }

  /**
   * Encola un mensaje entrante para el `convKey`.
   * @param {string} convKey
   * @param {object} item Datos del mensaje (ej. { userText, buttonId, mediaType, ... })
   * @param {function} runner Async fn({ items, version, isCurrent }) que ejecuta el bot
   * @param {object} [opts] { debounceMs, immediate }
   */
  enqueue(convKey, item, runner, opts = {}) {
    const entry = this._getOrCreate(convKey);
    const now = Date.now();

    entry.version += 1;
    entry.pendingItems.push(item);
    entry.pendingRunner = runner;

    // Anti-flood tracking
    entry.recentTimestamps = entry.recentTimestamps.filter((ts) => now - ts <= this.floodWindowMs);
    entry.recentTimestamps.push(now);
    const isFlooding = entry.recentTimestamps.length > this.floodMaxMessages;

    const baseDelay = opts.immediate ? 0 : typeof opts.debounceMs === 'number' ? opts.debounceMs : this.defaultDebounceMs;
    const delayMs = isFlooding ? Math.max(baseDelay, this.defaultDebounceMs) + this.floodExtraDelayMs : baseDelay;

    if (entry.timer) {
      clearTimeout(entry.timer);
      entry.timer = null;
    }

    const scheduleFlush = () => {
      entry.timer = setTimeout(() => {
        entry.timer = null;
        void this._flush(convKey);
      }, delayMs);
    };

    if (delayMs === 0 && !entry.inFlight) {
      void this._flush(convKey);
    } else {
      scheduleFlush();
    }

    return entry.version;
  }

  async _flush(convKey) {
    const entry = this.entries.get(convKey);
    if (!entry || entry.pendingItems.length === 0 || !entry.pendingRunner) return;

    // Si ya hay un turno en vuelo, esperar a que termine (el turno en vuelo verá que cambió `version` y descartará su salida)
    if (entry.inFlight) {
      return;
    }

    const items = entry.pendingItems.splice(0, entry.pendingItems.length);
    const runner = entry.pendingRunner;
    const snapshotVersion = entry.version;
    entry.inFlight = true;

    try {
      await runner({
        items,
        version: snapshotVersion,
        isCurrent: () => this.isTurnCurrent(convKey, snapshotVersion),
      });
    } catch (err) {
      console.warn(`[ConversationTurnCoordinator] Error en turno ${convKey}:`, err?.message || err);
    } finally {
      entry.inFlight = false;
      // Si llegaron nuevos mensajes mientras estábamos en vuelo y no hay timer corriendo, disparar inmediatamente
      if (entry.pendingItems.length > 0 && !entry.timer) {
        void this._flush(convKey);
      }
    }
  }
}

function normalizeKeywordText(text) {
  return String(text || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function escapeRegex(str) {
  return String(str || '').replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * Coincidencia por palabra/frase completa (evita falsos positivos por subcadena,
 * p. ej. que la palabra clave "hi" coincida dentro de "hijito" o "chicha").
 */
function matchesKeywordWholeWord(rawText, keyword) {
  const normText = normalizeKeywordText(rawText);
  const normKw = normalizeKeywordText(keyword);
  if (!normText || !normKw) return false;
  const re = new RegExp(`(?:^|\\s)${escapeRegex(normKw)}(?:$|\\s)`, 'i');
  return re.test(normText);
}

const BARE_GREETING_TOKENS = new Set([
  'hola', 'holi', 'holis', 'buenas', 'buenos', 'buen', 'dia', 'dias', 'tarde', 'tardes',
  'noche', 'noches', 'hi', 'hello', 'hey', 'saludos', 'que', 'tal', 'menu', 'inicio',
  'empezar', 'comenzar', 'volver', 'principal', 'aloh', 'alo',
]);

const EXPLICIT_MENU_RESET_REGEX = /^(menu|inicio|ver menu|menu principal|volver al menu|volver al inicio|empezar)$/i;

const COMPLEX_INQUIRY_SIGNAL_REGEX =
  /\b(manana|pasado|hoy|lunes|martes|miercoles|jueves|viernes|sabado|domingo|cumpleanos|cumple|colegio|escuela|evento|fiesta|compartir|reunion|empresa|corporativo|separar|reservar|reserva|apartar|programar|temprano|horario|hora|horas|am|pm|cuanto|cuantos|cuantas|precio|precios|cuesta|tienen|tienes|hay|pueden|puede|podrian|podria|posible|disponible|delivery|envio|direccion|distrito|cobertura|factura|boleta|ruc|yape|plin|reclamo|queja|problema|demora|tarda|piezas|porciones|mitad|sabor|sabores|promocion|promo|descuento|sin|extra|extras)\b/i;

/**
 * Determina si el mensaje es únicamente un saludo corto o comando de menú sin consulta adicional.
 */
function isBareGreetingOrMenuCommand(rawText) {
  const raw = String(rawText || '').trim();
  if (!raw) return false;
  if (/[?¿]/.test(raw)) return false;
  const norm = normalizeKeywordText(raw);
  if (!norm) return false;
  if (EXPLICIT_MENU_RESET_REGEX.test(norm)) return true;
  const words = norm.split(' ').filter(Boolean);
  if (words.length === 0 || words.length > 3) return false;
  return words.every((w) => BARE_GREETING_TOKENS.has(w));
}

/**
 * Detecta si el cliente escribió una consulta o solicitud específica en lenguaje natural
 * (p. ej. "Hola, tengo un cumpleaños mañana a las 11:30 am, ¿pueden separar 3 pizzas?")
 * que NO debe ser secuestrada por un nodo estático de Bienvenida o palabra clave genérica.
 */
function isComplexNaturalInquiry(rawText) {
  const raw = String(rawText || '').trim();
  if (!raw) return false;
  const norm = normalizeKeywordText(raw);
  if (!norm) return false;
  const words = norm.split(' ').filter(Boolean);

  if (words.length >= 6) return true;
  if (/[?¿]/.test(raw) && words.length >= 3) return true;
  if (/\d/.test(raw) && words.length >= 3) return true;
  if (words.length >= 4 && COMPLEX_INQUIRY_SIGNAL_REGEX.test(norm)) return true;
  return false;
}

/**
 * Enrutador inteligente de nodos de flujo vs Agente IA / Asesor Humano.
 * Evita que palabras clave como "hola" o "hi" en mensajes largos secuestren la conversación
 * y evita reenviar la tarjeta de bienvenida repetidamente en chats activos.
 */
function resolveSmartFlowNode({
  rawText,
  nodes = [],
  welcomeNode = null,
  welcomeTriggerMode = 'keywords',
  hasRecentBotReply = false,
  hasVeryRecentBotReply = false,
  aiEnabled = false,
}) {
  const safeNodes = Array.isArray(nodes) ? nodes : [];
  const normText = normalizeKeywordText(rawText);
  const words = normText ? normText.split(' ').filter(Boolean) : [];
  const isComplex = isComplexNaturalInquiry(rawText);
  const isBareGreeting = isBareGreetingOrMenuCommand(rawText);
  const isExplicitMenuReset = EXPLICIT_MENU_RESET_REGEX.test(normText);

  const nonWelcomeNodes = safeNodes.filter((n) => !welcomeNode || n.id !== welcomeNode.id);
  const handoffNodes = nonWelcomeNodes.filter((n) => n.type === 'handoff');

  // 1. Solicitud explícita de asesor humano (siempre prioridad en mensajes directos o sin IA)
  if (normText && handoffNodes.length > 0) {
    const matchedHandoff = handoffNodes.find(
      (n) =>
        Array.isArray(n.triggerKeywords) &&
        n.triggerKeywords.some((kw) => matchesKeywordWholeWord(rawText, kw))
    );
    if (matchedHandoff && (!aiEnabled || words.length <= 7)) {
      return {
        targetNode: matchedHandoff,
        useAiAgent: false,
        autoHandoffForComplexInquiry: false,
        reason: 'handoff_keyword',
      };
    }
  }

  // 2. Modo con Agente IA activo (fallbackWhenNoFlowMatch = true)
  if (aiEnabled) {
    // Toda consulta natural/específica va directo a la IA (nunca secuestrada por Bienvenida ni keywords genéricas)
    if (isComplex) {
      return {
        targetNode: null,
        useAiAgent: true,
        autoHandoffForComplexInquiry: false,
        reason: 'complex_inquiry_to_ai',
      };
    }

    // Comandos cortos de nodos específicos (ej. "ver tienda", "mi pedido", "estado")
    if (normText) {
      const matchedSpecific = nonWelcomeNodes.find(
        (n) =>
          Array.isArray(n.triggerKeywords) &&
          n.triggerKeywords.some((kw) => matchesKeywordWholeWord(rawText, kw))
      );
      if (matchedSpecific) {
        return {
          targetNode: matchedSpecific,
          useAiAgent: false,
          autoHandoffForComplexInquiry: false,
          reason: 'specific_node_keyword',
        };
      }
    }

    // Nodo de bienvenida solo si es un comando explícito de menú o un saludo puro sin respuesta muy reciente
    if (welcomeNode) {
      const welcomeKwMatched =
        normText &&
        Array.isArray(welcomeNode.triggerKeywords) &&
        welcomeNode.triggerKeywords.some((kw) => matchesKeywordWholeWord(rawText, kw));

      if (isExplicitMenuReset) {
        return {
          targetNode: welcomeNode,
          useAiAgent: false,
          autoHandoffForComplexInquiry: false,
          reason: 'explicit_menu_reset',
        };
      }
      if ((welcomeKwMatched || (welcomeTriggerMode === 'first_message' && !hasRecentBotReply)) && isBareGreeting) {
        if (!hasVeryRecentBotReply) {
          return {
            targetNode: welcomeNode,
            useAiAgent: false,
            autoHandoffForComplexInquiry: false,
            reason: 'bare_greeting_welcome',
          };
        }
        // Si ya hubo respuesta reciente del bot y el cliente vuelve a decir "hola", dejar que la IA responda natural
        return {
          targetNode: null,
          useAiAgent: true,
          autoHandoffForComplexInquiry: false,
          reason: 'recent_chat_greeting_to_ai',
        };
      }
    }

    return {
      targetNode: null,
      useAiAgent: true,
      autoHandoffForComplexInquiry: false,
      reason: 'ai_default_fallback',
    };
  }

  // 3. Modo solo flujos (sin Agente IA)
  if (isComplex && hasRecentBotReply) {
    // El cliente ya interactuó con el bot y ahora hace una consulta específica:
    // NO repetir la tarjeta de bienvenida; derivar limpiamente a un asesor humano.
    return {
      targetNode: null,
      useAiAgent: false,
      autoHandoffForComplexInquiry: true,
      reason: 'complex_inquiry_no_ai_handoff',
    };
  }

  // Evaluar nodos específicos primero (por palabra completa), luego bienvenida
  if (normText) {
    const matchedSpecific = nonWelcomeNodes.find(
      (n) =>
        Array.isArray(n.triggerKeywords) &&
        n.triggerKeywords.some((kw) => matchesKeywordWholeWord(rawText, kw))
    );
    if (matchedSpecific && !isComplex) {
      return {
        targetNode: matchedSpecific,
        useAiAgent: false,
        autoHandoffForComplexInquiry: false,
        reason: 'specific_node_keyword',
      };
    }

    if (
      welcomeNode &&
      !isComplex &&
      Array.isArray(welcomeNode.triggerKeywords) &&
      welcomeNode.triggerKeywords.some((kw) => matchesKeywordWholeWord(rawText, kw))
    ) {
      return {
        targetNode: welcomeNode,
        useAiAgent: false,
        autoHandoffForComplexInquiry: false,
        reason: 'welcome_keyword',
      };
    }
  }

  if (welcomeNode) {
    if (welcomeTriggerMode === 'first_message' && !hasRecentBotReply) {
      return {
        targetNode: welcomeNode,
        useAiAgent: false,
        autoHandoffForComplexInquiry: false,
        reason: 'first_message_welcome',
      };
    }
    if (welcomeTriggerMode === 'any_message' && !isComplex) {
      return {
        targetNode: welcomeNode,
        useAiAgent: false,
        autoHandoffForComplexInquiry: false,
        reason: 'any_message_welcome',
      };
    }
  }

  return {
    targetNode: null,
    useAiAgent: false,
    autoHandoffForComplexInquiry: isComplex,
    reason: isComplex ? 'complex_inquiry_no_ai_handoff' : 'no_flow_match',
  };
}

const NON_ORDER_SUPPORT_PATTERNS = [
  /\b(donde esta mi pedido|estado de mi pedido|como va mi pedido|ya salio mi pedido|cuanto falta|mi pedido no llega|demora|retraso|tardando)\b/i,
  /\b(reclamo|queja|mal estado|llego fria|llego frio|equivocado|faltaron|falto|me cobraron|devolucion|reembolso)\b/i,
  /\b(boleta|factura|comprobante|ruc|dni|sunat)\b/i,
  /\b(cancelar pedido|anular pedido|hablar con asesor|asesor humano|un humano|operador)\b/i,
];

const ZERO_COST_ORDER_INTENT_PATTERNS = [
  /\b(quiero pedir|quisiera pedir|deseo pedir|necesito pedir|voy a pedir|puedo pedir|hacer un pedido|hacer pedido|tomar pedido|pasar pedido|pedir ahora|pedir pizza|pedir delivery)\b/i,
  /\b(pedir|ordenar|comprar|encargar)\b/i,
  /\b(la carta|tu carta|su carta|ver carta|pasame la carta|enviame la carta|mandame la carta|carta|el menu|tu menu|ver menu|menu|catalogo|lista de precios|precios|precio|cuanto cuesta|cuanto sale|cuanto esta|que tienen|que venden|que pizzas|sabores|combos|promos|promociones|ofertas)\b/i,
  /\b(delivery|envio|reparto|a domicilio|para llevar|recojo|recoger en tienda)\b/i,
  /\b(una|un|dos|tres|cuatro|cinco|seis|\d+)\s+(pizza|pizzas|familiar|familiares|grande|grandes|mediana|medianas|personal|personales|combo|combos|gaseosa|gaseosas|bebida|bebidas|pan|lasana|pasta|alitas|tequenos|empanada|calzone|hawaiana|pepperoni|americana|suprema|carnivora|margarita|vegetariana|cuatro quesos|4 quesos|mitad)\b/i,
  /\b(pepperoni|hawaiana|americana|suprema|carnivora|cuatro quesos|4 quesos|pan al ajo|mitad y mitad)\b/i,
];

const LONG_ORDER_DICTATION_HINTS = [
  /\b(pizza|pizzas|familiar|grande|mediana|personal|combo|gaseosa|inca kola|coca cola|agua|pan al ajo|extra|sin cebolla|sin pina|mitad|salsa|borde|delivery|direccion|av\.?|jr\.?|calle|mz\.?|lt\.?|urb\.?|yape|plin|efectivo|vuelto|para llevar|recojo)\b/i,
];

/**
 * Enrutador determinista de costo $0 para el modo "Cero Charla / Solo Botón /carta".
 * Intercepta audios, textos largos dictando pedidos, palabras clave de compra y nombres
 * reales del catálogo ANTES de invocar a Gemini.
 */
function detectOrderIntentZeroCost({
  userText = '',
  mediaType = null,
  isSticker = false,
  catalog = [],
  rejectAudioOrLongText = true,
  longTextThreshold = 80,
} = {}) {
  // 1. Nota de voz / audio -> rechazo amable directo a /carta (evita transcripción y errores)
  if (rejectAudioOrLongText !== false && mediaType === 'audio' && !isSticker) {
    return { matched: true, reason: 'audio_order_reject', matchedTerm: 'audio' };
  }

  const raw = String(userText || '').trim();
  if (!raw) {
    return { matched: false, reason: null };
  }

  const normalized = normalizeKeywordText(raw);
  if (!normalized) {
    return { matched: false, reason: null };
  }

  const threshold = Math.max(40, Math.min(400, Number(longTextThreshold) || 80));
  const isLongText = raw.length >= threshold || (raw.includes('\n') && raw.length >= 45);

  // 2. Respetar consultas explícitas de soporte/seguimiento/facturación si NO están pidiendo algo nuevo
  const isSupportOnly = NON_ORDER_SUPPORT_PATTERNS.some((re) => re.test(normalized));
  const hasExplicitNewOrder =
    /\b(quiero pedir|quisiera pedir|deseo pedir|hacer un pedido|hacer pedido|ver carta|la carta|el menu|precios|precio|cuanto cuesta|cuanto sale)\b/i.test(
      normalized
    ) ||
    /\b(una|un|dos|tres|cuatro|\d+)\s+(pizza|pizzas|familiar|grande|mediana|personal|combo|gaseosa|bebida|pepperoni|hawaiana|americana|suprema)\b/i.test(
      normalized
    );

  if (isSupportOnly && !hasExplicitNewOrder) {
    return { matched: false, reason: null };
  }

  // 3. Coincidencia directa por palabras clave / patrones de compra
  for (const re of ZERO_COST_ORDER_INTENT_PATTERNS) {
    const m = normalized.match(re);
    if (m) {
      if (rejectAudioOrLongText !== false && isLongText) {
        return { matched: true, reason: 'long_text_order_reject', matchedTerm: m[0] };
      }
      return { matched: true, reason: 'order_keyword', matchedTerm: m[0] };
    }
  }

  // 4. Coincidencia con nombres reales de productos o categorías del catálogo ERP
  if (Array.isArray(catalog) && catalog.length > 0) {
    for (const item of catalog) {
      if (!item) continue;
      const candidates = [item.name, item.category].filter(Boolean);
      for (const cand of candidates) {
        const cleanCand = normalizeKeywordText(cand);
        if (cleanCand.length < 4) continue;
        if (matchesKeywordWholeWord(raw, cleanCand)) {
          if (rejectAudioOrLongText !== false && isLongText) {
            return { matched: true, reason: 'long_text_order_reject', matchedTerm: String(cand) };
          }
          return { matched: true, reason: 'catalog_product_match', matchedTerm: String(cand) };
        }
      }
    }
  }

  // 5. Texto largo que dicta un pedido (múltiples líneas, comas o pistas de comida/dirección)
  if (rejectAudioOrLongText !== false && isLongText) {
    const hasDictationHint = LONG_ORDER_DICTATION_HINTS.some((re) => re.test(normalized));
    const hasMultiLineOrList = raw.split('\n').filter((l) => l.trim()).length >= 2 || (raw.match(/,/g) || []).length >= 2;
    if (hasDictationHint || hasMultiLineOrList) {
      return { matched: true, reason: 'long_text_order_reject', matchedTerm: 'long_text' };
    }
  }

  return { matched: false, reason: null };
}

/**
 * Calcula el timestamp ISO de expiración de pausa humana según los minutos configurados.
 * Si minutes <= 0, devuelve undefined (pausa manual sin reactivación automática por tiempo).
 */
function buildSmartPauseUntil(minutes, nowMs = Date.now()) {
  const mins = Number(minutes);
  if (!Number.isFinite(mins) || mins <= 0) return undefined;
  const clamped = Math.max(1, Math.min(1440, Math.round(mins)));
  return new Date(nowMs + clamped * 60_000).toISOString();
}

/**
 * Evalúa si una conversación en modo humano debe reactivar automáticamente el bot
 * por expiración de inactividad (`pausedUntil`) o por haber sido archivada/cerrada.
 */
function shouldAutoReactivateBot(conv, options = {}) {
  if (!conv || conv.controlMode !== 'human') {
    return { shouldReactivate: false, reason: null };
  }
  const { nowMs = Date.now(), reactivateOnClose = true } = options;

  if (reactivateOnClose !== false && (conv.isArchived === true || conv.isResolved === true)) {
    return { shouldReactivate: true, reason: 'chat_closed' };
  }

  if (conv.pausedUntil) {
    const untilMs = Date.parse(conv.pausedUntil);
    if (Number.isFinite(untilMs) && nowMs >= untilMs) {
      return { shouldReactivate: true, reason: 'pause_expired' };
    }
  }

  return { shouldReactivate: false, reason: null };
}

/**
 * Extrae los 9 dígitos locales de un celular peruano (ej. "+51 935 292 793" -> "935292793").
 */
function normalizePeMobile9(raw) {
  const digits = String(raw || '').replace(/\D/g, '');
  if (digits.length === 9 && digits.startsWith('9')) return digits;
  if (digits.length === 11 && digits.startsWith('519')) return digits.slice(2);
  return '';
}

/**
 * Construye la lista unificada de billeteras Yape/Plin reales desde companyProfile.wallets
 * y como respaldo automático desde branches[].yapeNumber (sin números ficticios).
 */
function collectEffectiveWallets(companyProfile, branches = [], fallbackBrandName = '') {
  const cp = companyProfile && typeof companyProfile === 'object' ? companyProfile : {};
  const holderFallback =
    String(cp.commercialName || cp.brandName || cp.legalName || fallbackBrandName || '').trim() ||
    'Nuestro Restaurante';
  const result = [];
  const seen = new Set();

  const pushWallet = (provider, rawPhone, holderName) => {
    const phone9 = normalizePeMobile9(rawPhone);
    if (!phone9) return;
    const prov = String(provider || 'Yape').trim() || 'Yape';
    const key = `${prov.toLowerCase()}:${phone9}`;
    if (seen.has(key)) return;
    seen.add(key);
    result.push({
      provider: prov,
      phone: phone9,
      holderName: String(holderName || '').trim() || holderFallback,
    });
  };

  if (Array.isArray(cp.wallets)) {
    for (const w of cp.wallets) {
      if (!w) continue;
      pushWallet(w.provider || 'Yape', w.phone, w.holderName);
    }
  }

  if (result.length === 0 && Array.isArray(branches)) {
    for (const b of branches) {
      if (!b) continue;
      const yape = b.yapeNumber || (b.operations && b.operations.yapeNumber) || '';
      const yapeHolder = b.yapeHolderName || (b.operations && b.operations.yapeHolderName) || holderFallback;
      if (yape) {
        pushWallet('Yape', yape, yapeHolder);
      }
    }
  }

  return result;
}

/**
 * Firewall determinístico anti-alucinación para números de pago (Yape/Plin/celulares):
 * - Si el texto generado por la IA contiene un celular peruano que NO está en la lista blanca real del ERP,
 *   lo reemplaza por la billetera real configurada (o bloquea la respuesta si no hay billetera configurada).
 * - Si el bot menciona Yape/Plin con una billetera real, devuelve `copyableWalletPhone` (9 dígitos limpios)
 *   para enviarlo como mensaje separado fácil de copiar con un toque en WhatsApp.
 */
function enforcePaymentNumbersFirewall(text, options = {}) {
  const raw = String(text || '');
  const {
    allowedWallets = [],
    allowedPhones = [],
    brandName = '',
  } = options;

  const allowedSet = new Set();
  for (const p of allowedPhones) {
    const n = normalizePeMobile9(p);
    if (n) allowedSet.add(n);
  }
  for (const w of allowedWallets) {
    const n = normalizePeMobile9(w && w.phone);
    if (n) allowedSet.add(n);
  }

  const primaryWallet = Array.isArray(allowedWallets) && allowedWallets.length > 0 ? allowedWallets[0] : null;
  const primaryPhone9 = primaryWallet ? normalizePeMobile9(primaryWallet.phone) : '';
  const safeBrand = String(brandName || (primaryWallet && primaryWallet.holderName) || '').trim();

  const phoneRegex = /(?<!\d)(?:\+?51[\s-]*)?9\d{2}[\s-]?\d{3}[\s-]?\d{3}(?!\d)/g;
  const unauthorizedFound = [];
  let matchedAllowedWalletPhone = '';

  const checkMatches = raw.match(phoneRegex) || [];
  for (const m of checkMatches) {
    const n = normalizePeMobile9(m);
    if (!n) continue;
    if (!allowedSet.has(n)) {
      unauthorizedFound.push(n);
    } else if (allowedWallets.some((w) => normalizePeMobile9(w && w.phone) === n)) {
      if (!matchedAllowedWalletPhone) matchedAllowedWalletPhone = n;
    }
  }

  let outText = raw;
  let firewallTriggered = false;
  let handoffRecommended = false;

  if (unauthorizedFound.length > 0) {
    firewallTriggered = true;
    if (primaryPhone9) {
      outText = outText.replace(phoneRegex, (match) => {
        const n = normalizePeMobile9(match);
        if (n && !allowedSet.has(n)) {
          return primaryPhone9;
        }
        return match;
      });
      // Reemplazar titular genérico alucinado "Gastro" si la marca real no es Gastro
      if (safeBrand && !/gastro/i.test(safeBrand)) {
        outText = outText.replace(/\bGastro(?:\s+ERP|\s+Pizza)?\b/gi, safeBrand);
      }
      matchedAllowedWalletPhone = primaryPhone9;
    } else {
      outText =
        'Por seguridad, un asesor humano te confirmará el número oficial de Yape/Plin en un momento. 🙏';
      handoffRecommended = true;
      matchedAllowedWalletPhone = '';
    }
  }

  const mentionsWallet = /\b(yape|plin|yapear|billetera)\b/i.test(outText);
  const copyableWalletPhone =
    mentionsWallet && (matchedAllowedWalletPhone || primaryPhone9)
      ? matchedAllowedWalletPhone || primaryPhone9
      : '';

  return {
    text: outText,
    firewallTriggered,
    unauthorizedNumbers: unauthorizedFound,
    handoffRecommended,
    copyableWalletPhone,
  };
}

/**
 * Genera un resumen operativo compacto para entregar contexto real al asesor humano
 * cuando un flujo o el Agente IA deriva la conversación (patrón Handoff estilo Kommo).
 */
function buildHandoffSummary({ conv, reason = '', shortSummary = '' } = {}) {
  const safeConv = conv && typeof conv === 'object' ? conv : {};
  const lines = [];
  const channelLabel =
    safeConv.channel === 'instagram'
      ? 'Instagram'
      : safeConv.channel === 'facebook'
        ? 'Messenger'
        : 'WhatsApp';

  lines.push(`🔄 Derivación a asesor (${channelLabel})`);
  if (reason) lines.push(`• Motivo: ${String(reason).trim()}`);
  if (shortSummary) lines.push(`• Resumen: ${String(shortSummary).trim()}`);

  const contactParts = [safeConv.customerName, safeConv.customerPhone].filter(Boolean).map(String);
  if (contactParts.length > 0) {
    lines.push(`• Cliente: ${contactParts.join(' · ')}`);
  }

  if (safeConv.linkedOrderNumber) {
    lines.push(`• Pedido vinculado: #${String(safeConv.linkedOrderNumber).replace(/^#/, '')}`);
  }

  const cart = Array.isArray(safeConv.cart) ? safeConv.cart : [];
  if (cart.length > 0) {
    const cartSummary = cart
      .slice(0, 5)
      .map((item) => `${item.quantity || 1}x ${item.productName || 'Producto'}`)
      .join(', ');
    const cartTotal = cart.reduce(
      (sum, item) => sum + Number(item.unitPrice || 0) * Number(item.quantity || 1),
      0
    );
    lines.push(`• Carrito: ${cartSummary}${cart.length > 5 ? ` (+${cart.length - 5} más)` : ''} · S/ ${cartTotal.toFixed(2)}`);
  }

  const cmd = safeConv.comandaVirtual;
  if (cmd && (cmd.deliveryType || cmd.address || cmd.paymentMethod)) {
    const parts = [];
    if (cmd.deliveryType) parts.push(cmd.deliveryType);
    if (cmd.paymentMethod) parts.push(cmd.paymentMethod);
    if (cmd.address) parts.push(cmd.address);
    lines.push(`• Comanda: ${parts.join(' · ')}`);
  }

  if (Array.isArray(safeConv.tags) && safeConv.tags.length > 0) {
    lines.push(`• Etiquetas: ${safeConv.tags.join(', ')}`);
  }

  const lastCustomerMsg = Array.isArray(safeConv.messages)
    ? [...safeConv.messages].reverse().find((m) => m && m.sender === 'customer' && m.text)
    : null;
  if (lastCustomerMsg && !shortSummary) {
    const snippet = String(lastCustomerMsg.text).trim().replace(/\s+/g, ' ').slice(0, 140);
    lines.push(`• Último mensaje: "${snippet}${lastCustomerMsg.text.length > 140 ? '…' : ''}"`);
  }

  return lines.join('\n');
}

module.exports = {
  NO_REPLY_TOKEN_REGEX,
  normalizeForComparison,
  normalizeKeywordText,
  matchesKeywordWholeWord,
  buildHandoffSummary,
  isBareGreetingOrMenuCommand,
  isComplexNaturalInquiry,
  resolveSmartFlowNode,
  detectOrderIntentZeroCost,
  buildSmartPauseUntil,
  shouldAutoReactivateBot,
  normalizePeMobile9,
  collectEffectiveWallets,
  enforcePaymentNumbersFirewall,
  computeReplySimilarity,
  isParaphrasedDuplicateReply,
  isDuplicateCtaUrlReply,
  isPhoneExcluded,
  isModelNoReply,
  isNonActionableAck,
  extractAndStripLeakedCtaCall,
  sanitizeWhatsAppReply,
  InboundDeduplicator,
  ConversationTurnCoordinator,
};
