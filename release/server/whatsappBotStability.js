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
  /^(ok|oki|okis|okay|okey|vale|listo|ya|va|dale|genial|perfecto|chevere|bacan|super|excelente|entendido|claro|gracias|muchas gracias|mil gracias|te agradezco|graciass+|de acuerdo|bien|esta bien|ta bien|bueno|aja|sip|si gracias|ok gracias|ya gracias|listo gracias|dale gracias|perfecto gracias|chevere gracias|todo bien|nada mas|eso es todo|por ahora no|no gracias)$/i,
  /^[\p{Emoji}\p{Emoji_Presentation}\p{Extended_Pictographic}\s!?.,]+$/u,
];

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

  // Verificar si el último mensaje del bot fue reciente (<5 min) y NO contiene una pregunta abierta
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
  if (!Number.isFinite(lastBotTs) || nowMs - lastBotTs > 5 * 60 * 1000) {
    return false;
  }

  // Si el bot hizo una pregunta directa (ej. "¿Delivery o recojo?"), "ok" o "dale" puede ser una respuesta válida
  const botAskedQuestion = /[?¿]/.test(String(lastBot.text || ''));
  if (botAskedQuestion) {
    // Solo silenciar agradecimientos explícitos de despedida ("gracias", "muchas gracias", "eso es todo", "nada mas")
    return /^(gracias|muchas gracias|mil gracias|te agradezco|graciass+|nada mas|eso es todo|no gracias|ok gracias|listo gracias|perfecto gracias|todo bien)$/i.test(
      normalized
    );
  }

  return true;
}

/**
 * Sanitiza la respuesta de texto para formato nativo de WhatsApp y evita filtraciones técnicas.
 */
function sanitizeWhatsAppReply(text) {
  let out = String(text || '').trim();
  if (!out) return '';

  // Remover token [NO_REPLY] si vino acompañado de texto real
  out = out.replace(NO_REPLY_TOKEN_REGEX, '').trim();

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

module.exports = {
  NO_REPLY_TOKEN_REGEX,
  normalizeForComparison,
  computeReplySimilarity,
  isParaphrasedDuplicateReply,
  isModelNoReply,
  isNonActionableAck,
  sanitizeWhatsAppReply,
  InboundDeduplicator,
  ConversationTurnCoordinator,
};
