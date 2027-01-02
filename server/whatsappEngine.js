/**
 * Khalessi Pizza ERP — WhatsApp Cloud API Engine (Meta Official)
 * Cero dependencias externas. Compatible con Node.js 18+ en cPanel / VPS.
 */

const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const { runAiAgentTurn, runAiCoachTurn } = require('./whatsappAiAgent');
const {
  isParaphrasedDuplicateReply,
  isDuplicateCtaUrlReply,
  isPhoneExcluded,
  isNonActionableAck,
  sanitizeWhatsAppReply,
  matchesKeywordWholeWord,
  buildHandoffSummary,
  resolveSmartFlowNode,
  detectOrderIntentZeroCost,
  buildSmartPauseUntil,
  shouldAutoReactivateBot,
  InboundDeduplicator,
  ConversationTurnCoordinator,
} = require('./whatsappBotStability');

const inboundMessageDedup = new InboundDeduplicator({ maxEntries: 5000, ttlMs: 24 * 60 * 60 * 1000 });
const turnCoordinator = new ConversationTurnCoordinator({ debounceMs: 4500 });

function getEffectiveDebounceMs() {
  const raw = state?.config?.aiAgent?.debounceMs;
  if (typeof raw === 'number' && Number.isFinite(raw)) {
    return Math.max(0, Math.min(15000, Math.round(raw)));
  }
  return 4500;
}

function getEffectiveCtaCooldownMs() {
  const raw = state?.config?.aiAgent?.ctaCooldownSeconds;
  if (typeof raw === 'number' && Number.isFinite(raw)) {
    return Math.max(0, Math.min(600, Math.round(raw))) * 1000;
  }
  return 180_000;
}

function isAntiParaphraseEnabled() {
  return state?.config?.aiAgent?.antiParaphraseEnabled !== false;
}

function isRecentActiveConversation(conv) {
  const msgs = Array.isArray(conv?.messages) ? conv.messages : [];
  if (msgs.length < 2) return false;
  const prev = msgs[msgs.length - 2];
  const ts = Date.parse(prev?.timestamp || '');
  return Number.isFinite(ts) && Date.now() - ts <= 30 * 60 * 1000;
}

function buildSmartAiErrorFallback(conv) {
  if (isRecentActiveConversation(conv)) {
    return {
      text: 'Dame un segundito que el sistema se puso un poco lento 🙏 ¿Me confirmas eso último por favor?',
      interactiveType: 'text',
      options: [],
    };
  }
  const fallbackNode =
    (state.config?.flowNodes || []).find((n) => n.type === 'welcome' && n.enabled) ||
    (state.config?.flowNodes || []).find((n) => n.enabled) ||
    null;
  if (!fallbackNode) return null;
  const fbStoreUrl = state.config?.storefrontBaseUrl || '';
  const fbBrand = String(state.brandName || (state.branches[0] && state.branches[0].name) || 'Nuestra Tienda').trim();
  const interp = (s) =>
    String(s || '')
      .replace(/\{\{marca\}\}/gi, fbBrand)
      .replace(/\{\{cliente\}\}/gi, String(conv.customerName || 'Cliente'))
      .replace(/\{\{link_tienda\}\}/gi, fbStoreUrl);
  const fbType = fallbackNode.interactionType || 'buttons';
  const wantsOptions = fbType === 'buttons' || fbType === 'list';
  return {
    text: interp(fallbackNode.messageBody),
    interactiveType: fbType,
    headerText: fallbackNode.headerText,
    footerText: fallbackNode.footerText,
    listButtonText: fallbackNode.listButtonText,
    ctaLabel: fallbackNode.ctaLabel || (fbType === 'cta_url' ? 'Ver tienda' : undefined),
    ctaUrl: fallbackNode.ctaUrl ? interp(fallbackNode.ctaUrl) : fbType === 'cta_url' ? fbStoreUrl : undefined,
    carouselCards: fallbackNode.carouselCards,
    flowMeta: fallbackNode.flowMeta,
    callMeta: fallbackNode.callMeta,
    productMeta: fallbackNode.productMeta,
    catalogMeta: fallbackNode.catalogMeta,
    options: wantsOptions
      ? (fallbackNode.options || []).map((o) => ({
          id: `node:${o.nextNodeId}`,
          label: o.label,
          description: o.description,
        }))
      : [],
  };
}

function mergeBatchedIncomingItems(items) {
  const list = Array.isArray(items) ? items : [];
  const mergedTexts = list
    .map((it) => String(it?.userText || '').trim())
    .filter(Boolean);
  const last = list[list.length - 1] || {};
  const lastWithButton = [...list].reverse().find((it) => it?.buttonId);
  const lastWithLocation = [...list].reverse().find((it) => it?.incomingLocation);
  const lastWithMedia = [...list].reverse().find((it) => it?.mediaType && (it?.incomingMediaId || it?.mediaUrl));
  const lastWithContact = [...list].reverse().find((it) => it?.capturedContact);
  return {
    userText: mergedTexts.join('\n'),
    buttonId: lastWithButton?.buttonId || '',
    incomingLocation: lastWithLocation?.incomingLocation || null,
    mediaType: lastWithMedia?.mediaType || last.mediaType || null,
    mediaUrl: lastWithMedia?.mediaUrl || last.mediaUrl || null,
    incomingMediaId: lastWithMedia?.incomingMediaId || last.incomingMediaId || '',
    content: lastWithMedia?.content || last.content || {},
    capturedContact: lastWithContact?.capturedContact || null,
    isSticker: Boolean(last.isSticker) && mergedTexts.length === 0 && !lastWithMedia,
  };
}

function markMetaMessageAsRead(creds, messageId) {
  if (!creds || !messageId || isOctuvia(creds) || is360Dialog(creds)) return;
  if (!creds.phoneNumberId || !creds.accessToken) return;
  const apiVer = creds.apiVersion || 'v22.0';
  const url = `https://graph.facebook.com/${apiVer}/${creds.phoneNumberId}/messages`;
  void fetch(url, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${creds.accessToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      messaging_product: 'whatsapp',
      status: 'read',
      message_id: messageId,
    }),
    signal: AbortSignal.timeout(5000),
  }).catch(() => {});
}

const STATE_FILE = path.join(__dirname, 'whatsapp_state.json');
const OCTUVIA_MEDIA_DIR = path.join(__dirname, 'whatsapp_media');
const MAX_CACHED_OCTUVIA_MEDIA = 2500;
const octuviaMediaMissingCache = new Map();
const octuviaSyncInFlight = new Map(); // syncKey -> Promise
const octuviaSyncLastDone = new Map(); // syncKey -> timestamp ms
const OCTUVIA_SYNC_COOLDOWN_MS = 10000;
const MAX_LOGS = 200;
const MAX_MESSAGES_PER_CHAT = 100;
const D360_CLOUD_BASE = 'https://waba-v2.360dialog.io';
const OCTUVIA_API_BASE = 'https://api.octuvia.com/v1';
const simulatorSessions = {};

// ============================================================================
// OTP DE REGISTRO DE CLIENTES POR WHATSAPP
// ============================================================================
const otpStore = new Map(); // normalizedPhone -> { codeHash, salt, expiresAt, lastSentAt, attempts, maxAttempts }
const otpIpLimiter = new Map(); // ip -> { count, resetAt }
const OTP_IP_WINDOW_MS = 15 * 60 * 1000; // 15 minutos
const OTP_IP_MAX_REQUESTS = 10;
const OTP_MAX_VERIFY_ATTEMPTS = 5;
const OTP_TOKEN_TTL_SECONDS = 15 * 60; // 15 minutos para completar el registro

function getEffectiveOtpConfig() {
  const raw = (state.config && state.config.otpConfig) || {};
  return {
    enabled: raw.enabled !== false,
    expiryMinutes: Math.max(2, Math.min(15, Number(raw.expiryMinutes) || 5)),
    resendCooldownSeconds: Math.max(20, Math.min(180, Number(raw.resendCooldownSeconds) || 60)),
    useMetaTemplate: Boolean(raw.useMetaTemplate),
    templateName: String(raw.templateName || 'codigo_verificacion_otp').trim(),
    templateLanguage: String(raw.templateLanguage || 'es').trim() || 'es',
    messageTemplate:
      String(raw.messageTemplate || '').trim() ||
      '🔐 Tu código de verificación para *{{marca}}* es: *{{codigo}}*\n\nVálido por {{minutos}} minutos. No compartas este código con nadie.',
  };
}

function pruneExpiredOtps() {
  const now = Date.now();
  for (const [phone, entry] of otpStore.entries()) {
    if (!entry || now > entry.expiresAt + 60_000) {
      otpStore.delete(phone);
    }
  }
  for (const [ip, entry] of otpIpLimiter.entries()) {
    if (!entry || now >= entry.resetAt) {
      otpIpLimiter.delete(ip);
    }
  }
}

function isOtpIpRateLimited(ip) {
  if (!ip || ip === '127.0.0.1' || ip === '::1' || ip === '::ffff:127.0.0.1') return false;
  const now = Date.now();
  const entry = otpIpLimiter.get(ip);
  if (!entry || now >= entry.resetAt) {
    otpIpLimiter.set(ip, { count: 1, resetAt: now + OTP_IP_WINDOW_MS });
    return false;
  }
  entry.count += 1;
  return entry.count > OTP_IP_MAX_REQUESTS;
}

function hashOtpCode(code, salt) {
  return crypto.createHash('sha256').update(`${salt}:${code}`).digest('hex');
}

function maskPhoneForDisplay(cleanPhone) {
  const str = String(cleanPhone || '');
  if (str.length <= 5) return `+${str}`;
  return `+${str.slice(0, 4)}***${str.slice(-3)}`;
}

function signOtpVerificationToken(cleanPhone, secret) {
  if (!secret) return '';
  const nowSec = Math.floor(Date.now() / 1000);
  const payloadJson = JSON.stringify({
    role: 'otp_verified',
    phone: cleanPhone,
    iat: nowSec,
    exp: nowSec + OTP_TOKEN_TTL_SECONDS,
  });
  const payloadB64 = Buffer.from(payloadJson, 'utf8')
    .toString('base64')
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/g, '');
  const sigB64 = crypto
    .createHmac('sha256', secret)
    .update(payloadB64)
    .digest('base64')
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/g, '');
  return `${payloadB64}.${sigB64}`;
}

async function fetchOctuvia(url, options = {}, timeoutMs = 15000) {
  try {
    return await fetch(url, {
      ...options,
      signal: AbortSignal.timeout(timeoutMs),
    });
  } catch (err) {
    if (err && (err.name === 'TimeoutError' || err.name === 'AbortError')) {
      throw new Error(`Tiempo de espera agotado (${Math.round(timeoutMs / 1000)}s) al conectar con Octuvia API`);
    }
    throw err;
  }
}

function is360Dialog(creds) {
  return Boolean(creds && creds.provider === '360dialog');
}

function isOctuvia(creds) {
  return Boolean(creds && creds.provider === 'octuvia');
}

function isWhatsAppUserId(raw) {
  const cleaned = String(raw || '').trim().replace(/^\+/, '');
  return /^[A-Z]{2}\.[A-Za-z0-9._-]{6,}$/i.test(cleaned);
}

function isValidE164Digits(raw) {
  return /^\d{7,15}$/.test(String(raw || '').trim());
}

function isCorruptedBsuidDigits(raw) {
  const s = String(raw || '').trim();
  return /^\d{16,}$/.test(s);
}

function toE164(raw) {
  const normalized = normalizePhone(raw);
  if (!normalized) return '';
  // Preservar user_id / BSUID de WhatsApp (p. ej. PE.13491208655302741918) sin prefijo '+'
  if (isWhatsAppUserId(normalized)) return normalized;
  return `+${normalized}`;
}

function isPhoneLikeCandidate(raw) {
  const s = String(raw || '').trim();
  if (!s) return false;
  // Solo aceptar formatos que realmente parecen teléfono (+51 999 888 777), nunca IDs como cnt_12345678
  return /^\+?[\d\s().-]{7,20}$/.test(s);
}

/**
 * Extrae el mejor identificador de contacto desde un objeto Octuvia (webhook o API):
 * 1) Teléfono E.164 válido (7-15 dígitos) del CLIENTE si existe
 * 2) user_id / BSUID oficial de WhatsApp (p. ej. PE.29633735419581864) si el cliente usa @usuario
 * IMPORTANTE: En mensajes entrantes (preferField='from') NUNCA incluir obj.to (es el número de la empresa),
 * y en mensajes salientes (preferField='to') NUNCA incluir obj.from (es el número de la empresa).
 */
function extractOctuviaContactTarget(obj, preferField = 'from') {
  if (!obj || typeof obj !== 'object') return '';
  const directionCandidates =
    preferField === 'to'
      ? [obj.to, obj.to_user_id, obj.recipient, obj.recipient_id]
      : [obj.from, obj.from_user_id, obj.sender, obj.sender_id];

  const rawCandidates = [
    obj.contact?.whatsapp?.wa_id,
    obj.contact?.whatsapp?.user_id,
    obj.contact?.whatsapp?.bsuid,
    ...directionCandidates,
    obj.contact?.user_id,
    obj.contact?.bsuid,
    obj.contact?.phone,
  ];
  const seen = [];
  for (const cand of rawCandidates) {
    const s = String(cand || '').trim();
    if (!s || seen.includes(s)) continue;
    seen.push(s);
  }
  // 1) Preferir teléfono E.164 real del cliente (solo candidatos con formato telefónico)
  for (const cand of seen) {
    if (!isPhoneLikeCandidate(cand)) continue;
    const norm = normalizePhone(cand);
    if (isValidE164Digits(norm)) return norm;
  }
  // 2) Siguiente prioridad: BSUID / user_id oficial de WhatsApp (clientes con @usuario)
  for (const cand of seen) {
    if (isWhatsAppUserId(cand)) return normalizePhone(cand);
  }
  // 3) Respaldo: cualquier otro candidato normalizable que no sea un ID interno (cnt_, conv_, etc.)
  for (const cand of seen) {
    if (/^(cnt|conv|msg|acc|evt)_/i.test(cand)) continue;
    const norm = normalizePhone(cand);
    if (norm) return norm;
  }
  return '';
}

/**
 * Si existía una conversación vieja guardada con dígitos truncados (>15 dígitos, p. ej. 29633735419581864
 * antes del soporte BSUID) y ahora tenemos el BSUID oficial (PE.29633735419581864) o el wa_id real,
 * migra/fusiona su historial bajo la clave válida y elimina la entrada rota.
 */
function migrateCorruptedBsuidConversation(branchId, validTarget, octuviaConversationId) {
  if (!validTarget || isCorruptedBsuidDigits(validTarget)) return null;
  const targetDigits = String(validTarget).replace(/\D/g, '');
  const validKey = `${branchId}:${validTarget}`;
  let migrated = null;

  for (const [key, conv] of Object.entries(state.conversations)) {
    if (!conv || key === validKey) continue;
    if ((conv.channel || 'whatsapp') !== 'whatsapp') continue;
    const convPhone = normalizePhone(conv.customerPhone);
    if (!isCorruptedBsuidDigits(convPhone)) continue;

    const sameDigits = targetDigits.length >= 10 && convPhone === targetDigits;
    const sameOctConv = Boolean(octuviaConversationId && conv.octuviaConversationId === String(octuviaConversationId));
    if (!sameDigits && !sameOctConv) continue;

    const targetConv = state.conversations[validKey];
    if (targetConv) {
      const existingIds = new Set((targetConv.messages || []).map((m) => m.id));
      const extraMsgs = (conv.messages || []).filter((m) => m && !existingIds.has(m.id));
      if (extraMsgs.length > 0) {
        targetConv.messages = [...(targetConv.messages || []), ...extraMsgs]
          .sort((a, b) => Date.parse(a.timestamp || '') - Date.parse(b.timestamp || ''))
          .slice(-MAX_MESSAGES_PER_CHAT);
      }
      if (!targetConv.octuviaConversationId && conv.octuviaConversationId) {
        targetConv.octuviaConversationId = conv.octuviaConversationId;
      }
      if (!targetConv.octuviaAccountId && conv.octuviaAccountId) {
        targetConv.octuviaAccountId = conv.octuviaAccountId;
      }
      migrated = targetConv;
    } else {
      conv.id = validKey;
      conv.customerPhone = validTarget;
      conv.branchId = branchId;
      if (conv.customerName === `+${convPhone}` || conv.customerName === convPhone) {
        conv.customerName = validTarget;
      }
      state.conversations[validKey] = conv;
      migrated = conv;
    }
    delete state.conversations[key];
    console.log(`[WhatsAppEngine] Conversación BSUID reparada: ${convPhone} -> ${validTarget}`);
  }
  return migrated;
}

/**
 * Intenta recuperar desde Octuvia el wa_id o user_id (BSUID) real cuando el cliente tiene
 * un customerPhone corrupto (>15 dígitos sin prefijo XX., p. ej. 29633735419581864).
 */
async function resolveOctuviaCorruptedRecipient(creds, corruptedDigits, octuviaConversationId) {
  if (!isOctuvia(creds) || !isCorruptedBsuidDigits(corruptedDigits)) return '';
  const apiKey = String(creds.octuviaApiKey || '').trim();
  if (!apiKey) return '';

  const matchFromObject = (obj) => {
    if (!obj || typeof obj !== 'object') return '';
    const extracted = extractOctuviaContactTarget(obj);
    if (!extracted || isCorruptedBsuidDigits(extracted)) return '';
    if (isWhatsAppUserId(extracted)) {
      const d = extracted.replace(/\D/g, '');
      if (d === corruptedDigits || (octuviaConversationId && String(obj.id || obj.conversation_id || '') === String(octuviaConversationId))) {
        return extracted;
      }
    }
    if (isValidE164Digits(extracted) && octuviaConversationId && String(obj.id || obj.conversation_id || '') === String(octuviaConversationId)) {
      return extracted;
    }
    return '';
  };

  // 1) Si conocemos octuviaConversationId, consultar directamente GET /conversations/{id}
  if (octuviaConversationId) {
    try {
      const resp = await fetchOctuvia(
        `${OCTUVIA_API_BASE}/conversations/${encodeURIComponent(String(octuviaConversationId))}`,
        { method: 'GET', headers: { Authorization: `Bearer ${apiKey}` } },
        8000
      );
      if (resp.ok) {
        const data = await resp.json().catch(() => ({}));
        const found = matchFromObject(data?.data || data);
        if (found) return found;
      }
    } catch {
      // continuar con fallback
    }
  }

  // 2) Consultar eventos recientes de Octuvia (GET /events?limit=50) buscando el user_id con esos mismos dígitos
  try {
    const resp = await fetchOctuvia(
      `${OCTUVIA_API_BASE}/events?limit=50`,
      { method: 'GET', headers: { Authorization: `Bearer ${apiKey}` } },
      8000
    );
    if (resp.ok) {
      const data = await resp.json().catch(() => ({}));
      const events = Array.isArray(data?.data) ? data.data : [];
      for (const ev of events) {
        const obj = ev?.data?.object || ev?.object || ev;
        const found = matchFromObject(obj);
        if (found) return found;
      }
    }
  } catch {
    // noop
  }

  return '';
}

function hasValidCredentials(creds) {
  if (!creds || !creds.enabled) return false;
  if (is360Dialog(creds)) {
    return Boolean(creds.d360ApiKey && String(creds.d360ApiKey).trim());
  }
  if (isOctuvia(creds)) {
    return Boolean(
      creds.octuviaApiKey &&
        String(creds.octuviaApiKey).trim() &&
        creds.octuviaAccountId &&
        String(creds.octuviaAccountId).trim()
    );
  }
  return Boolean(creds.phoneNumberId && creds.accessToken);
}

function loadState() {
  try {
    if (fs.existsSync(STATE_FILE)) {
      const parsed = JSON.parse(fs.readFileSync(STATE_FILE, 'utf8'));
      if (parsed && typeof parsed === 'object') {
        return {
          config: parsed.config || null,
          brandName: parsed.brandName || '',
          companyProfile: parsed.companyProfile || null,
          geminiConfig: parsed.geminiConfig || null,
          catalog: Array.isArray(parsed.catalog) ? parsed.catalog : [],
          branches: Array.isArray(parsed.branches) ? parsed.branches : [],
          orders: Array.isArray(parsed.orders) ? parsed.orders : [],
          customerAccounts: Array.isArray(parsed.customerAccounts) ? parsed.customerAccounts : [],
          conversations: parsed.conversations && typeof parsed.conversations === 'object' ? parsed.conversations : {},
          logs: Array.isArray(parsed.logs) ? parsed.logs : [],
          processedOctuviaEventIds: Array.isArray(parsed.processedOctuviaEventIds)
            ? parsed.processedOctuviaEventIds.slice(-500)
            : [],
        };
      }
    }
  } catch (err) {
    console.warn('[WhatsAppEngine] No se pudo leer whatsapp_state.json:', err.message);
  }
  return {
    config: null,
    brandName: '',
    companyProfile: null,
    geminiConfig: null,
    catalog: [],
    branches: [],
    orders: [],
    customerAccounts: [],
    conversations: {},
    logs: [],
    processedOctuviaEventIds: [],
  };
}

const state = loadState();
const processedOctuviaEvents = new Set(state.processedOctuviaEventIds || []);

let stateVersion = 1;
let persistTimer = null;
let persistInFlight = false;
let persistPending = false;
let persistDirty = false;

function writeStateSyncNow() {
  if (!persistDirty) return;
  persistDirty = false;
  try {
    const serialized = JSON.stringify(state);
    const tmpFile = `${STATE_FILE}.tmp`;
    fs.writeFileSync(tmpFile, serialized, 'utf8');
    try {
      fs.renameSync(tmpFile, STATE_FILE);
    } catch {
      fs.writeFileSync(STATE_FILE, serialized, 'utf8');
      try {
        if (fs.existsSync(tmpFile)) fs.unlinkSync(tmpFile);
      } catch {
        // noop
      }
    }
  } catch (err) {
    console.warn('[WhatsAppEngine] Error guardando whatsapp_state.json:', err.message);
  }
}

async function flushPersistAsync() {
  if (persistInFlight) {
    persistPending = true;
    return;
  }
  if (!persistDirty) return;
  persistInFlight = true;
  persistDirty = false;
  const tmpFile = `${STATE_FILE}.tmp`;
  try {
    const serialized = JSON.stringify(state);
    await fs.promises.writeFile(tmpFile, serialized, 'utf8');
    try {
      await fs.promises.rename(tmpFile, STATE_FILE);
    } catch {
      await fs.promises.writeFile(STATE_FILE, serialized, 'utf8');
      try {
        await fs.promises.unlink(tmpFile);
      } catch {
        // noop
      }
    }
  } catch (err) {
    console.warn('[WhatsAppEngine] Error guardando whatsapp_state.json:', err.message);
  } finally {
    persistInFlight = false;
    if (persistPending || persistDirty) {
      persistPending = false;
      persistTimer = setTimeout(() => {
        persistTimer = null;
        void flushPersistAsync();
      }, 250);
    }
  }
}

function persistState() {
  stateVersion += 1;
  persistDirty = true;
  if (persistTimer) return;
  persistTimer = setTimeout(() => {
    persistTimer = null;
    void flushPersistAsync();
  }, 400);
}

process.once('beforeExit', writeStateSyncNow);
process.once('SIGINT', () => {
  writeStateSyncNow();
  process.exit(0);
});
process.once('SIGTERM', () => {
  writeStateSyncNow();
  process.exit(0);
});

function appendLog(entry) {
  state.logs.unshift({
    id: `wa_log_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`,
    timestamp: new Date().toISOString(),
    ...entry,
  });
  if (state.logs.length > MAX_LOGS) {
    state.logs.length = MAX_LOGS;
  }
}

function normalizePhone(raw) {
  const trimmed = String(raw || '').trim();
  if (!trimmed) return '';
  // Preservar user_id / BSUID oficial de WhatsApp (p. ej. PE.13491208655302741918 o +PE.13491208655302741918)
  if (isWhatsAppUserId(trimmed)) {
    return trimmed.replace(/^\+/, '');
  }
  const digits = trimmed.replace(/\D/g, '');
  if (!digits) return '';
  if (digits.length === 9 && digits.startsWith('9')) {
    return `51${digits}`;
  }
  return digits;
}

function withIncomingAccountOverride(creds, incomingPhoneNumberId, incomingOctuviaAccountId) {
  if (!creds) return null;
  const cleanOctuvia = String(incomingOctuviaAccountId || '').trim();
  const cleanPhoneId = String(incomingPhoneNumberId || '').trim();
  if (cleanOctuvia && isOctuvia(creds) && creds.octuviaAccountId !== cleanOctuvia) {
    return { ...creds, octuviaAccountId: cleanOctuvia };
  }
  if (cleanPhoneId && !is360Dialog(creds) && !isOctuvia(creds) && creds.phoneNumberId !== cleanPhoneId) {
    return { ...creds, phoneNumberId: cleanPhoneId };
  }
  return creds;
}

function resolveCredentials(branchId, incomingPhoneNumberId, incomingOctuviaAccountId) {
  const cfg = state.config;
  if (!cfg) return null;

  if (cfg.numberMode === 'per_branch') {
    const map = cfg.branchCredentials || {};
    if (incomingOctuviaAccountId) {
      for (const [bId, creds] of Object.entries(map)) {
        if (creds && creds.octuviaAccountId && creds.octuviaAccountId === incomingOctuviaAccountId) {
          return { creds, branchId: bId };
        }
      }
    }
    if (incomingPhoneNumberId) {
      for (const [bId, creds] of Object.entries(map)) {
        if (creds && creds.phoneNumberId === incomingPhoneNumberId) {
          return { creds, branchId: bId };
        }
      }
    }
    if (branchId && map[branchId]) {
      return { creds: map[branchId], branchId };
    }
    const firstEntry = Object.entries(map).find(([, c]) => hasValidCredentials(c));
    if (firstEntry) {
      return { creds: firstEntry[1], branchId: firstEntry[0] };
    }
    if (incomingOctuviaAccountId) {
      const octuviaFallback = Object.entries(map).find(
        ([, c]) => c && c.enabled && isOctuvia(c) && c.octuviaApiKey && String(c.octuviaApiKey).trim()
      );
      if (octuviaFallback) {
        return { creds: octuviaFallback[1], branchId: octuviaFallback[0] };
      }
    }
  }

  return {
    creds: cfg.centralizedCredentials || null,
    branchId: branchId || (state.branches[0] && state.branches[0].id) || 'tenant-1',
  };
}

function getAllVerifyTokens() {
  const tokens = new Set();
  if (process.env.WHATSAPP_VERIFY_TOKEN) {
    tokens.add(String(process.env.WHATSAPP_VERIFY_TOKEN).trim());
  }
  const cfg = state.config;
  if (cfg) {
    if (cfg.centralizedCredentials && cfg.centralizedCredentials.verifyToken) {
      tokens.add(String(cfg.centralizedCredentials.verifyToken).trim());
    }
    if (cfg.branchCredentials && typeof cfg.branchCredentials === 'object') {
      for (const creds of Object.values(cfg.branchCredentials)) {
        if (creds && creds.verifyToken) {
          tokens.add(String(creds.verifyToken).trim());
        }
      }
    }
  }
  return Array.from(tokens).filter(Boolean);
}

function verifyMetaSignature(rawBodyBuffer, signatureHeader, appSecret) {
  if (!appSecret) return true;
  if (!signatureHeader || !signatureHeader.startsWith('sha256=')) return false;
  const expected = `sha256=${crypto.createHmac('sha256', appSecret).update(rawBodyBuffer).digest('hex')}`;
  const a = Buffer.from(signatureHeader, 'utf8');
  const b = Buffer.from(expected, 'utf8');
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

function getAllOctuviaWebhookSecrets() {
  const secrets = new Set();
  if (process.env.OCTUVIA_WEBHOOK_SECRET) {
    secrets.add(String(process.env.OCTUVIA_WEBHOOK_SECRET).trim());
  }
  const cfg = state.config;
  if (cfg) {
    if (cfg.centralizedCredentials && cfg.centralizedCredentials.octuviaWebhookSecret) {
      secrets.add(String(cfg.centralizedCredentials.octuviaWebhookSecret).trim());
    }
    if (cfg.branchCredentials && typeof cfg.branchCredentials === 'object') {
      for (const creds of Object.values(cfg.branchCredentials)) {
        if (creds && creds.octuviaWebhookSecret) {
          secrets.add(String(creds.octuviaWebhookSecret).trim());
        }
      }
    }
  }
  return Array.from(secrets).filter(Boolean);
}

function verifyOctuviaSignature(rawBodyStr, headers, signingSecret) {
  return checkOctuviaSignature(rawBodyStr, headers, signingSecret).ok;
}

// Tolerancia amplia de timestamp: Octuvia reintenta eventos (p. ej. mientras el servidor Node se reiniciaba)
// con el timestamp original. La firma HMAC sigue siendo obligatoria y los duplicados se descartan por event.id.
const OCTUVIA_SIGNATURE_MAX_AGE_SECONDS = 6 * 60 * 60;

function checkOctuviaSignature(rawBodyStr, headers, signingSecret) {
  if (!signingSecret) return { ok: true };
  const ts = String(headers['x-octuvia-timestamp'] || '').trim();
  const sigHeader = String(headers['x-octuvia-signature'] || '').trim();
  if (!ts || !sigHeader) return { ok: false, reason: 'missing_headers' };
  const rawTsNum = Number(ts);
  const tsSeconds = rawTsNum > 1e12 ? rawTsNum / 1000 : rawTsNum;
  if (!Number.isFinite(tsSeconds) || Math.abs(Date.now() / 1000 - tsSeconds) > OCTUVIA_SIGNATURE_MAX_AGE_SECONDS) {
    return { ok: false, reason: 'expired' };
  }
  const expected =
    'v1=' +
    crypto.createHmac('sha256', signingSecret).update(`${ts}.${rawBodyStr}`).digest('hex');
  const match = sigHeader.split(',').some((part) => {
    try {
      const a = Buffer.from(part.trim(), 'utf8');
      const b = Buffer.from(expected, 'utf8');
      if (a.length !== b.length) return false;
      return crypto.timingSafeEqual(a, b);
    } catch {
      return false;
    }
  });
  return match ? { ok: true } : { ok: false, reason: 'mismatch' };
}

function stripLooseUrlsForCta(rawText, fallbackText = 'Toca el botón de abajo para continuar 👇') {
  const cleaned = String(rawText || '')
    .replace(/https?:\/\/[^\s]+/gi, '')
    .replace(/\bwww\.[^\s]+/gi, '')
    .replace(/\{\{\s*(?:link_tienda|tienda_url|carta_url|link_carta)\s*\}\}/gi, '')
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .replace(/[:\-–—]\s*$/g, '')
    .trim();
  return cleaned || fallbackText;
}

function stripLooseUrlsFromHeader(rawHeader) {
  return String(rawHeader || '')
    .replace(/https?:\/\/[^\s]+/gi, '')
    .replace(/\bwww\.[^\s]+/gi, '')
    .replace(/\{\{\s*(?:link_tienda|tienda_url|carta_url|link_carta)\s*\}\}/gi, '')
    .replace(/\s{2,}/g, ' ')
    .replace(/[:\-–—]\s*$/g, '')
    .trim();
}

/**
 * Garantiza que todo botón cta_url lleve SIEMPRE una URL https válida.
 * Si llega vacía, como placeholder sin resolver o relativa, se usa la Carta Webview
 * (https://pizzakhalessi.com/carta) para que WhatsApp nunca reciba "url": "".
 */
function resolveSafeCtaUrl(rawUrl, conv = null) {
  const storeBase = String(state.config?.storefrontBaseUrl || 'https://pizzakhalessi.com')
    .trim()
    .replace(/\/+$/, '') || 'https://pizzakhalessi.com';
  const defaultCarta = () => {
    try {
      return buildPersonalizedCartaUrl(conv, storeBase);
    } catch {
      return `${storeBase.startsWith('http') ? storeBase : `https://${storeBase}`}/carta`;
    }
  };
  let url = String(rawUrl || '').trim();
  if (!url || /\{\{[^}]*\}\}/.test(url)) return defaultCarta();
  // Dominios de ejemplo que quedaron sin editar en el constructor de flujos → Carta Webview
  if (/^(?:https?:\/\/)?(?:www\.)?(?:tuempresa\.com|example\.com|tu-?dominio\.com)(?:[/?#]|$)/i.test(url)) {
    return defaultCarta();
  }
  if (url.startsWith('/')) url = `${storeBase}${url}`;
  if (!/^https?:\/\//i.test(url) && /^[a-z0-9.-]+\.[a-z]{2,}/i.test(url)) url = `https://${url}`;
  if (/^http:\/\//i.test(url)) url = url.replace(/^http:\/\//i, 'https://');
  try {
    const u = new URL(url);
    if (!u.hostname) return defaultCarta();
    return u.toString();
  } catch {
    return defaultCarta();
  }
}

function normalizeOctuviaInteractive(interactive) {
  if (!interactive || typeof interactive !== 'object') return null;
  const rawType = String(interactive.type || '').toLowerCase();
  const bodyText =
    typeof interactive.body === 'string'
      ? interactive.body
      : typeof interactive.body?.text === 'string'
        ? interactive.body.text
        : '';
  const headerText =
    typeof interactive.header === 'string'
      ? interactive.header
      : typeof interactive.header?.text === 'string'
        ? interactive.header.text
        : '';
  const rawHeaderType =
    interactive.header && typeof interactive.header === 'object'
      ? String(interactive.header.type || '').toLowerCase()
      : '';
  const mediaHeaderObj = (() => {
    if (!['image', 'video', 'document'].includes(rawHeaderType)) return null;
    const src =
      (interactive.header[rawHeaderType] && typeof interactive.header[rawHeaderType] === 'object'
        ? interactive.header[rawHeaderType]
        : interactive.header) || {};
    const mId = String(src.media_id || src.id || '').trim();
    const mUrl = String(src.url || src.link || '').trim();
    if (!mId && !mUrl) return null;
    return {
      type: rawHeaderType,
      ...(mId ? { media_id: mId } : { url: mUrl }),
      ...(rawHeaderType === 'document' && src.filename ? { filename: String(src.filename).slice(0, 240) } : {}),
    };
  })();
  const footerText =
    typeof interactive.footer === 'string'
      ? interactive.footer
      : typeof interactive.footer?.text === 'string'
        ? interactive.footer.text
        : '';

  // Botones de respuesta (Meta usa type="button" + action.buttons; Octuvia usa type="buttons" + buttons[])
  if (rawType === 'button' || rawType === 'buttons') {
    const rawButtons = Array.isArray(interactive.buttons)
      ? interactive.buttons
      : Array.isArray(interactive.action?.buttons)
        ? interactive.action.buttons
        : [];
    const buttons = rawButtons
      .slice(0, 3)
      .map((btn, idx) => {
        const src = btn?.reply && typeof btn.reply === 'object' ? btn.reply : btn;
        const id = String(src?.id || `btn_${idx + 1}`).slice(0, 256);
        const title = String(src?.title || src?.label || id).slice(0, 20);
        return { id, title };
      })
      .filter((b) => b.id && b.title);

    return {
      type: 'buttons',
      ...(mediaHeaderObj
        ? { header: mediaHeaderObj }
        : headerText
          ? { header: headerText.slice(0, 60) }
          : {}),
      body: bodyText.slice(0, 1024),
      ...(footerText ? { footer: footerText.slice(0, 60) } : {}),
      buttons,
    };
  }

  // Lista interactiva (Meta usa action.button + action.sections; Octuvia usa list.button_text + list.sections)
  if (rawType === 'list') {
    const listSrc = interactive.list && typeof interactive.list === 'object' ? interactive.list : interactive.action || {};
    const buttonText = String(listSrc.button_text || listSrc.button || 'Ver opciones').slice(0, 20);
    const rawSections = Array.isArray(listSrc.sections) ? listSrc.sections : [];
    const sections = rawSections.map((sec) => ({
      title: String(sec?.title || 'Opciones').slice(0, 24),
      rows: (Array.isArray(sec?.rows) ? sec.rows : []).slice(0, 10).map((row, idx) => ({
        id: String(row?.id || `row_${idx + 1}`).slice(0, 200),
        title: String(row?.title || `Opción ${idx + 1}`).slice(0, 24),
        ...(row?.description ? { description: String(row.description).slice(0, 72) } : {}),
      })),
    }));

    return {
      type: 'list',
      ...(headerText ? { header: headerText.slice(0, 60) } : {}),
      body: bodyText.slice(0, 1024),
      ...(footerText ? { footer: footerText.slice(0, 60) } : {}),
      list: {
        button_text: buttonText,
        sections,
      },
    };
  }

  // Botón nativo CTA URL (Meta usa action.parameters.{display_text,url}; Octuvia usa cta_url.{display_text,url})
  if (rawType === 'cta_url') {
    const ctaSrc =
      (interactive.cta_url && typeof interactive.cta_url === 'object' ? interactive.cta_url : null) ||
      (interactive.action?.parameters && typeof interactive.action.parameters === 'object'
        ? interactive.action.parameters
        : {});
    const displayText = String(ctaSrc.display_text || ctaSrc.label || 'Abrir Tienda').trim().slice(0, 20) || 'Abrir Tienda';
    const url = resolveSafeCtaUrl(ctaSrc.url);
    const cleanHeader = stripLooseUrlsFromHeader(headerText);
    const cleanBody = stripLooseUrlsForCta(bodyText, 'Toca el botón de abajo para continuar 👇');
    return {
      type: 'cta_url',
      ...(mediaHeaderObj
        ? { header: mediaHeaderObj }
        : cleanHeader
          ? { header: cleanHeader.slice(0, 60) }
          : {}),
      body: cleanBody.slice(0, 1024),
      ...(footerText ? { footer: footerText.slice(0, 60) } : {}),
      cta_url: {
        display_text: displayText,
        url,
      },
    };
  }

  // Carrusel de tarjetas (2-10 tarjetas con imagen, texto y botón CTA URL)
  if (rawType === 'carousel') {
    const rawCards = Array.isArray(interactive.carousel?.cards)
      ? interactive.carousel.cards
      : Array.isArray(interactive.action?.cards)
        ? interactive.action.cards
        : Array.isArray(interactive.cards)
          ? interactive.cards
          : [];
    const cards = rawCards.slice(0, 10).map((card, idx) => {
      const imgUrl = String(card?.header?.url || card?.header?.image?.link || card?.imageUrl || '').trim();
      const cardBody = stripLooseUrlsForCta(card?.body?.text || card?.body || card?.bodyText || '', '').slice(0, 160);
      const btnText = String(
        card?.cta_url?.display_text || card?.action?.parameters?.display_text || card?.buttonText || 'Ver más'
      ).trim().slice(0, 20) || 'Ver más';
      const btnUrl = resolveSafeCtaUrl(
        card?.cta_url?.url || card?.action?.parameters?.url || card?.url || ''
      );
      return {
        card_index: idx,
        header: { type: 'image', url: imgUrl },
        ...(cardBody ? { body: cardBody } : {}),
        cta_url: { display_text: btnText, url: btnUrl },
      };
    });
    return {
      type: 'carousel',
      body: stripLooseUrlsForCta(bodyText, 'Explora nuestras opciones').slice(0, 1024),
      carousel: { cards },
    };
  }

  // WhatsApp Flow nativo
  if (rawType === 'flow') {
    const f = interactive.flow || interactive.action?.parameters || {};
    return {
      type: 'flow',
      ...(headerText ? { header: headerText.slice(0, 60) } : {}),
      body: bodyText.slice(0, 1024),
      ...(footerText ? { footer: footerText.slice(0, 60) } : {}),
      flow: {
        flow_id: String(f.flow_id || f.flowId || '').trim(),
        flow_cta: String(f.flow_cta || f.flowCta || 'Abrir').slice(0, 20),
        ...(f.flow_token || f.flowToken ? { flow_token: String(f.flow_token || f.flowToken) } : {}),
        ...(f.flow_action || f.flowAction ? { flow_action: String(f.flow_action || f.flowAction) } : {}),
        ...(f.screen ? { screen: String(f.screen) } : {}),
        ...(f.mode ? { mode: String(f.mode) } : {}),
      },
    };
  }

  // Producto único del catálogo
  if (rawType === 'product') {
    const p = interactive.product || interactive.action || {};
    return {
      type: 'product',
      body: bodyText.slice(0, 1024),
      ...(footerText ? { footer: footerText.slice(0, 60) } : {}),
      product: {
        catalog_id: String(p.catalog_id || p.catalogId || '').trim(),
        product_retailer_id: String(p.product_retailer_id || p.productRetailerId || '').trim(),
      },
    };
  }

  // Catálogo nativo dentro de WhatsApp
  if (rawType === 'catalog' || rawType === 'catalog_message') {
    const c = interactive.catalog || interactive.action?.parameters || {};
    return {
      type: 'catalog_message',
      body: bodyText.slice(0, 1024),
      ...(footerText ? { footer: footerText.slice(0, 60) } : {}),
      ...(c.thumbnail_product_retailer_id || c.thumbnailProductRetailerId
        ? {
            catalog: {
              thumbnail_product_retailer_id: String(
                c.thumbnail_product_retailer_id || c.thumbnailProductRetailerId
              ).trim(),
            },
          }
        : {}),
    };
  }

  // Solicitud de ubicación GPS
  if (rawType === 'location_request' || rawType === 'location_request_message') {
    return {
      type: 'location_request',
      body: bodyText.slice(0, 1024),
    };
  }

  // Solicitud nativa de información de contacto (celular) para clientes con @usuario / BSUID
  if (rawType === 'request_contact_info' || rawType === 'contact_request') {
    return {
      type: 'request_contact_info',
      body: bodyText.slice(0, 1024),
    };
  }

  // Otros tipos interactivos nativos de Octuvia (call_permission, etc.)
  return {
    ...interactive,
    ...(bodyText ? { body: bodyText.slice(0, 1024) } : {}),
  };
}

async function sendOctuviaPayload(creds, payload) {
  const apiKey = String(creds.octuviaApiKey || '').trim();
  const accountId = String(creds.octuviaAccountId || '').trim();
  const toE164Val = toE164(payload.to);
  if (!toE164Val) {
    return { ok: false, simulated: false, error: 'Número de destino inválido para Octuvia (E.164)' };
  }

  const cleanReplyTo = String(payload.reply_to || '').trim();
  const body = {
    account_id: accountId,
    to: toE164Val,
    type: payload.type || 'text',
    ...(cleanReplyTo.startsWith('msg_') ? { reply_to: cleanReplyTo } : {}),
  };

  if (payload.type === 'text') {
    body.text = payload.text || { body: '' };
  } else if (payload.type === 'interactive' && payload.interactive) {
    body.interactive = normalizeOctuviaInteractive(payload.interactive);
  } else if (payload.type === 'template' && payload.template) {
    const tpl = payload.template;
    const bodyParams = [];
    if (Array.isArray(tpl.body_parameters)) {
      bodyParams.push(...tpl.body_parameters.map((v) => String(v)));
    } else if (Array.isArray(tpl.components)) {
      const bodyComp = tpl.components.find((c) => c && c.type === 'body');
      if (bodyComp && Array.isArray(bodyComp.parameters)) {
        for (const p of bodyComp.parameters) {
          bodyParams.push(String(p?.text ?? p ?? ''));
        }
      }
    }
    const buttonParams = [];
    if (Array.isArray(tpl.button_parameters)) {
      buttonParams.push(...tpl.button_parameters.map((v) => String(v)));
    } else if (Array.isArray(tpl.components)) {
      const btnComp = tpl.components.find((c) => c && c.type === 'button');
      if (btnComp && Array.isArray(btnComp.parameters)) {
        for (const p of btnComp.parameters) {
          buttonParams.push(String(p?.text ?? p?.coupon_code ?? p ?? ''));
        }
      }
    }
    body.template = {
      ...(tpl.id ? { id: tpl.id } : { name: tpl.name, language: typeof tpl.language === 'string' ? tpl.language : tpl.language?.code || 'es' }),
      ...(bodyParams.length > 0 ? { body_parameters: bodyParams } : {}),
      ...(buttonParams.length > 0 ? { button_parameters: buttonParams } : {}),
      ...(tpl.includeRawComponents && Array.isArray(tpl.components) ? { components: tpl.components } : {}),
    };
  } else if (['image', 'video', 'audio', 'document', 'sticker'].includes(payload.type) && payload[payload.type]) {
    const m = payload[payload.type];
    body[payload.type] = {
      ...(m.url ? { url: m.url } : m.link ? { url: m.link } : {}),
      ...(m.media_id ? { media_id: m.media_id } : m.id ? { media_id: m.id } : {}),
      ...(m.caption ? { caption: m.caption } : {}),
      ...(m.filename ? { filename: m.filename } : {}),
      ...(m.voice_note ? { voice_note: true } : {}),
    };
  } else if (payload.type === 'location' && payload.location) {
    body.location = payload.location;
  } else if (payload.type === 'contacts' && payload.contacts) {
    body.contacts = payload.contacts;
  }

  const sendOnce = async (targetAccountId, targetApiKey) => {
    const reqBody = { ...body, account_id: targetAccountId };
    const r = await fetchOctuvia(
      `${OCTUVIA_API_BASE}/messages`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${targetApiKey}`,
          'Idempotency-Key': crypto.randomUUID(),
        },
        body: JSON.stringify(reqBody),
      },
      15000
    );
    const d = await r.json().catch(() => ({}));
    return { resp: r, data: d };
  };

  let { resp, data } = await sendOnce(accountId, apiKey);

  // Auto-curación: si falla el envío (p. ej. tras pulsar "Reconectar" en Octuvia cambió el acc_...),
  // consultar GET /v1/accounts?platform=whatsapp para verificar la API Key y descubrir el account_id activo real.
  let accountsCheckStatus = null;
  if (!resp.ok && apiKey) {
    try {
      const accResp = await fetchOctuvia(
        `${OCTUVIA_API_BASE}/accounts?platform=whatsapp`,
        { method: 'GET', headers: { Authorization: `Bearer ${apiKey}` } },
        8000
      );
      accountsCheckStatus = accResp.status;
      if (accResp.ok) {
        const accData = await accResp.json().catch(() => ({}));
        const list = Array.isArray(accData?.data) ? accData.data : [];
        const activeAcc =
          list.find((a) => a && a.id && a.status === 'active') ||
          list.find((a) => a && a.id) ||
          null;
        if (activeAcc && activeAcc.id && activeAcc.id !== accountId) {
          const freshAccId = String(activeAcc.id).trim();
          // Actualizar credenciales en memoria/disco y conversaciones vinculadas al account_id viejo
          if (state.config?.centralizedCredentials?.provider === 'octuvia') {
            state.config.centralizedCredentials.octuviaAccountId = freshAccId;
          }
          for (const c of Object.values(state.conversations)) {
            if (c && c.octuviaAccountId === accountId) {
              c.octuviaAccountId = freshAccId;
            }
          }
          persistState();
          const retry = await sendOnce(freshAccId, apiKey);
          resp = retry.resp;
          data = retry.data;
        }
      }
    } catch {
      // continuar con reporte de error original
    }
  }

  if (!resp.ok) {
    const rawErr = data?.error?.message || data?.message || `Octuvia HTTP ${resp.status}`;
    const errCode = data?.error?.code ? ` [${data.error.code}]` : '';
    const isServiceKeyBug = /service key/i.test(rawErr);
    const isAuthError =
      accountsCheckStatus === 401 ||
      accountsCheckStatus === 403 ||
      ((resp.status === 401 || resp.status === 403) && !isServiceKeyBug) ||
      /api key|unauthori[sz]ed|forbidden/i.test(rawErr);

    let friendlyError = `${rawErr}${errCode} (HTTP ${resp.status})`;
    if (isServiceKeyBug && accountsCheckStatus === 200) {
      friendlyError = `Fallo interno en el servidor de Octuvia (HTTP ${resp.status}${errCode}: "${rawErr}"). Tu API Key y tu número están activos, pero la API de envíos de Octuvia (api.octuvia.com/v1/messages) está rechazando su propia llave interna. Reporta este mensaje a soporte de Octuvia o responde temporalmente desde app.octuvia.com/inbox.`;
    } else if (isServiceKeyBug) {
      friendlyError = `Octuvia rechazó el envío (HTTP ${resp.status}${errCode}: "${rawErr}"). Prueba crear una nueva API Key en app.octuvia.com → API Keys y guardarla en Conexiones API; si persiste, es una caída interna de api.octuvia.com/v1/messages.`;
    } else if (isAuthError) {
      friendlyError = `API Key de Octuvia inválida o revocada (HTTP ${resp.status}${errCode}: "${rawErr}"). Crea una nueva API Key en app.octuvia.com → API Keys, pégala en Conexiones API y pulsa Guardar y Sincronizar.`;
    }

    return {
      ok: false,
      simulated: false,
      error: friendlyError,
      raw: data,
    };
  }
  return {
    ok: true,
    simulated: false,
    messageId: data?.id || data?.data?.id,
    conversationId: data?.conversation_id || data?.data?.conversation_id,
    raw: data,
  };
}

async function sendMetaGraphPayload(creds, payload) {
  if (!hasValidCredentials(creds)) {
    return { ok: false, simulated: true, error: 'Credenciales de WhatsApp API no configuradas o desactivadas' };
  }
  if (isOctuvia(creds)) {
    return sendOctuviaPayload(creds, payload);
  }
  const use360 = is360Dialog(creds);
  const version = creds.apiVersion || 'v25.0';
  const endpoint = use360
    ? `${D360_CLOUD_BASE}/messages`
    : `https://graph.facebook.com/${version}/${creds.phoneNumberId}/messages`;
  const headers = use360
    ? {
        'Content-Type': 'application/json',
        'D360-API-KEY': String(creds.d360ApiKey).trim(),
      }
    : {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${creds.accessToken}`,
      };
  const graphBody = {
    messaging_product: 'whatsapp',
    recipient_type: 'individual',
    ...payload,
  };
  // Meta Cloud API (v25+) usa el campo "recipient" en lugar de "to" cuando el destino es un BSUID (@usuario)
  if (!use360 && graphBody.to && isWhatsAppUserId(graphBody.to)) {
    graphBody.recipient = normalizePhone(graphBody.to);
    delete graphBody.to;
  }
  const resp = await fetch(endpoint, {
    method: 'POST',
    headers,
    body: JSON.stringify(graphBody),
  });
  const data = await resp.json().catch(() => ({}));
  if (!resp.ok) {
    return {
      ok: false,
      simulated: false,
      error: data?.error?.message || data?.meta?.developer_message || `HTTP ${resp.status}`,
      raw: data,
    };
  }
  return { ok: true, simulated: false, messageId: data?.messages?.[0]?.id, raw: data };
}

function resolvePublicMediaUrl(rawUrl, fallbackOrigin = '') {
  const s = String(rawUrl || '').trim();
  if (!s) return '';
  if (s.startsWith('data:') || /^https?:\/\//i.test(s)) return s;
  if (s.startsWith('/')) {
    let base = String(fallbackOrigin || state.config?.storefrontBaseUrl || '').trim().replace(/\/+$/, '');
    if (!base && state.config?.realtimeServerUrl) {
      try {
        base = new URL(String(state.config.realtimeServerUrl).trim()).origin;
      } catch {
        base = '';
      }
    }
    if (!base) base = 'https://pizzakhalessi.com';
    if (!/^https?:\/\//i.test(base)) base = `https://${base}`;
    return `${base}${s}`;
  }
  return s;
}

function guessMimeFromFilename(filename, fallbackType = 'document') {
  const ext = path.extname(String(filename || '')).toLowerCase();
  const map = {
    '.jpg': 'image/jpeg',
    '.jpeg': 'image/jpeg',
    '.png': 'image/png',
    '.webp': 'image/webp',
    '.gif': 'image/gif',
    '.mp4': 'video/mp4',
    '.mov': 'video/quicktime',
    '.3gp': 'video/3gpp',
    '.mp3': 'audio/mpeg',
    '.ogg': 'audio/ogg',
    '.opus': 'audio/ogg',
    '.m4a': 'audio/mp4',
    '.aac': 'audio/aac',
    '.wav': 'audio/wav',
    '.pdf': 'application/pdf',
    '.doc': 'application/msword',
    '.docx': 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    '.xls': 'application/vnd.ms-excel',
    '.xlsx': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  };
  if (map[ext]) return map[ext];
  if (fallbackType === 'image') return 'image/jpeg';
  if (fallbackType === 'video') return 'video/mp4';
  if (fallbackType === 'audio') return 'audio/ogg';
  return 'application/octet-stream';
}

function loadMediaAsDataUrlIfLocal(rawUrl, fallbackType = 'image') {
  const s = String(rawUrl || '').trim();
  if (!s || s.startsWith('data:')) return s;
  const uploadMatch = s.match(/(?:^|\/)uploads\/([^/?#]+)$/i);
  if (uploadMatch && uploadMatch[1]) {
    const safeName = path.basename(decodeURIComponent(uploadMatch[1]));
    const candidates = [
      path.join(__dirname, '..', 'uploads', safeName),
      path.join(__dirname, '..', 'public', 'uploads', safeName),
    ];
    for (const fullPath of candidates) {
      try {
        if (fs.existsSync(fullPath)) {
          const stat = fs.statSync(fullPath);
          if (stat.isFile() && stat.size > 0 && stat.size <= 16 * 1024 * 1024) {
            const buf = fs.readFileSync(fullPath);
            const mime = guessMimeFromFilename(safeName, fallbackType);
            return `data:${mime};base64,${buf.toString('base64')}`;
          }
        }
      } catch {
        // continuar con siguiente candidato
      }
    }
  }
  return s;
}

async function resolveInteractiveMediaHeader(creds, mediaType, mediaUrl, mediaFilename) {
  const mType = String(mediaType || '').trim().toLowerCase();
  const localOrRaw = loadMediaAsDataUrlIfLocal(mediaUrl, mType);
  const mUrl = resolvePublicMediaUrl(localOrRaw);
  if (!['image', 'video', 'document'].includes(mType) || !mUrl) return null;
  const filename = mediaFilename ? String(mediaFilename).trim().slice(0, 240) : undefined;

  if (isOctuvia(creds)) {
    if (mUrl.startsWith('data:')) {
      const match = mUrl.match(/^data:([^;]+)(?:;[^,]*)?;base64,(.+)$/);
      if (!match) return null;
      const mimeType = (match[1] || 'application/octet-stream').trim().toLowerCase();
      const buffer = Buffer.from(match[2], 'base64');
      const uploaded = await uploadOctuviaMedia(
        creds.octuviaApiKey,
        buffer,
        mimeType,
        filename || `adjunto_${Date.now()}`
      );
      if (!uploaded.ok || (!uploaded.mediaId && !uploaded.url)) return null;
      return {
        type: mType,
        [mType]: {
          ...(uploaded.mediaId ? { media_id: uploaded.mediaId } : { url: uploaded.url }),
          ...(mType === 'document' && filename ? { filename } : {}),
        },
      };
    }
    if (/^https?:\/\//i.test(mUrl)) {
      return {
        type: mType,
        [mType]: {
          url: mUrl,
          ...(mType === 'document' && filename ? { filename } : {}),
        },
      };
    }
    return null;
  }

  // Meta Cloud API / 360dialog
  if (mUrl.startsWith('data:')) {
    try {
      const mediaId = await uploadMediaToMeta(creds, mUrl, filename || `adjunto_${Date.now()}`);
      return {
        type: mType,
        [mType]: {
          id: mediaId,
          ...(mType === 'document' && filename ? { filename } : {}),
        },
      };
    } catch {
      return null;
    }
  }
  if (/^https?:\/\//i.test(mUrl)) {
    return {
      type: mType,
      [mType]: {
        link: mUrl,
        ...(mType === 'document' && filename ? { filename } : {}),
      },
    };
  }
  return null;
}

async function sendInteractiveOrText(creds, toPhone, text, interactiveType, options, replyToMessageId, extra = {}) {
  const cleanTo = normalizePhone(toPhone);
  if (!cleanTo) return { ok: false, error: 'Número de destino inválido' };
  const replyPatch = replyToMessageId
    ? isOctuvia(creds)
      ? { reply_to: String(replyToMessageId).trim() }
      : { context: { message_id: String(replyToMessageId).trim() } }
    : {};

  const attachMediaUrl = String(extra?.mediaUrl || '').trim();
  const attachMediaType = ['image', 'video', 'document', 'audio'].includes(
    String(extra?.mediaType || '').trim().toLowerCase()
  )
    ? String(extra.mediaType).trim().toLowerCase()
    : '';
  const attachMediaFilename = extra?.mediaFilename ? String(extra.mediaFilename).trim() : undefined;
  const hasAttachMedia = Boolean(attachMediaUrl && attachMediaType);

  // Mensaje solo multimedia (p. ej. paso 'media' en Flujos de Agentes)
  if (interactiveType === 'media' && hasAttachMedia) {
    return sendMediaMessage(creds, cleanTo, {
      mediaType: attachMediaType,
      mediaUrl: attachMediaUrl,
      mediaFilename: attachMediaFilename,
      caption: text || '',
      replyToMessageId,
    });
  }

  if (interactiveType === 'cta_url') {
    const cleanUrl = resolveSafeCtaUrl(extra && extra.ctaUrl);
    {
      const cleanLabel = String(extra.ctaLabel || 'Ver tienda').trim().slice(0, 20) || 'Ver tienda';
      const cleanHeader = stripLooseUrlsFromHeader(extra.headerText);
      const cleanBody = stripLooseUrlsForCta(text, 'Toca el botón de abajo para continuar 👇');

      // Audio no es soportado en el header de cta_url por WhatsApp/Octuvia → enviar audio primero y luego el CTA.
      // Imagen, video y documento SÍ van en el header nativo de cta_url en una sola burbuja (tanto en Octuvia como en Meta Cloud API).
      const mustSendMediaSeparately = hasAttachMedia && attachMediaType === 'audio';
      let sentMediaSeparately = false;
      if (mustSendMediaSeparately) {
        const preMediaRes = await sendMediaMessage(creds, cleanTo, {
          mediaType: attachMediaType,
          mediaUrl: attachMediaUrl,
          mediaFilename: attachMediaFilename,
          caption: '',
          replyToMessageId,
        }).catch((err) => ({ ok: false, error: err?.message || 'Error enviando adjunto' }));
        sentMediaSeparately = true;
        if (!preMediaRes?.ok) {
          appendLog({
            direction: 'outbound',
            channelType: 'chatbot_flow',
            branchId: 'central',
            toPhone: cleanTo,
            summary: `Adjunto ${attachMediaType} en CTA falló (${preMediaRes?.error || 'sin detalle'})`,
            status: 'failed',
            errorMessage: preMediaRes?.error || 'media send failed',
          });
        }
      }

      // Octuvia y Meta Cloud API / 360dialog: imagen, video o documento van en header nativo de cta_url (con fallback a 2 mensajes si falla)
      const mediaHeader =
        hasAttachMedia && !sentMediaSeparately && attachMediaType !== 'audio'
          ? await resolveInteractiveMediaHeader(creds, attachMediaType, attachMediaUrl, attachMediaFilename)
          : null;

      if (hasAttachMedia && !sentMediaSeparately && attachMediaType !== 'audio' && !mediaHeader) {
        await sendMediaMessage(creds, cleanTo, {
          mediaType: attachMediaType,
          mediaUrl: attachMediaUrl,
          mediaFilename: attachMediaFilename,
          caption: '',
          replyToMessageId,
        }).catch(() => {});
        sentMediaSeparately = true;
      }

      const resolvedHeader = mediaHeader
        ? mediaHeader
        : cleanHeader
          ? { type: 'text', text: cleanHeader.slice(0, 60) }
          : undefined;

      const ctaRes = await sendMetaGraphPayload(creds, {
        to: cleanTo,
        type: 'interactive',
        ...replyPatch,
        interactive: {
          type: 'cta_url',
          ...(resolvedHeader ? { header: resolvedHeader } : {}),
          body: { text: cleanBody.slice(0, 1024) },
          ...(extra.footerText ? { footer: { text: String(extra.footerText).slice(0, 60) } } : {}),
          action: {
            name: 'cta_url',
            parameters: {
              display_text: cleanLabel,
              url: cleanUrl,
            },
          },
        },
      });
      if (ctaRes && ctaRes.ok) return ctaRes;

      // Si tenía multimedia en header y el proveedor rechazó el header multimedia, enviar primero el archivo y luego el CTA limpio
      if (hasAttachMedia && attachMediaType !== 'audio' && !sentMediaSeparately) {
        await sendMediaMessage(creds, cleanTo, {
          mediaType: attachMediaType,
          mediaUrl: attachMediaUrl,
          mediaFilename: attachMediaFilename,
          caption: '',
          replyToMessageId,
        }).catch(() => {});
      }

      // Reintento mínimo (solo body + botón, formato exacto del proveedor) sin cabecera ni pie.
      // NUNCA se envía el enlace suelto como texto: el CTA siempre va como botón nativo.
      const retryRes = await sendMetaGraphPayload(creds, {
        to: cleanTo,
        type: 'interactive',
        ...replyPatch,
        interactive: {
          type: 'cta_url',
          body: { text: cleanBody.slice(0, 1024) },
          action: {
            name: 'cta_url',
            parameters: { display_text: cleanLabel, url: cleanUrl },
          },
        },
      });
      if (retryRes && retryRes.ok) return retryRes;
      appendLog({
        direction: 'outbound',
        channelType: 'cta_url_failed',
        branchId: 'central',
        toPhone: cleanTo,
        summary: `cta_url rechazado (${retryRes?.error || ctaRes?.error || 'sin detalle'}) — url: ${cleanUrl}`,
        status: 'failed',
        errorMessage: retryRes?.error || ctaRes?.error || 'cta_url rejected',
      });
      return retryRes || ctaRes || { ok: false, error: 'cta_url rechazado por el proveedor' };
    }
  }

  if (interactiveType === 'carousel' && extra && Array.isArray(extra.carouselCards) && extra.carouselCards.length > 0) {
    const cards = extra.carouselCards.slice(0, 10);
    const carRes = await sendMetaGraphPayload(creds, {
      to: cleanTo,
      type: 'interactive',
      ...replyPatch,
      interactive: {
        type: 'carousel',
        body: { text: String(text || 'Explora nuestras opciones').slice(0, 1024) },
        carousel: {
          cards: cards.map((card, idx) => ({
            card_index: idx,
            header: { type: 'image', url: String(card.imageUrl || '').trim() },
            ...(card.bodyText ? { body: String(card.bodyText).slice(0, 160) } : {}),
            cta_url: {
              display_text: String(card.buttonText || 'Ver más').slice(0, 20),
              url: resolveSafeCtaUrl(card.url),
            },
          })),
        },
      },
    });
    if (carRes && carRes.ok) return carRes;
    // Sin enlaces sueltos: si el carrusel es rechazado, enviar un único botón nativo cta_url
    return sendInteractiveOrText(creds, cleanTo, String(text || 'Explora nuestras opciones'), 'cta_url', [], replyToMessageId, {
      ctaUrl: cards[0]?.url,
      ctaLabel: cards[0]?.buttonText || 'Ver carta',
    });
  }

  if (interactiveType === 'flow' && extra && extra.flowMeta && extra.flowMeta.flowId) {
    const fm = extra.flowMeta;
    const flowRes = await sendMetaGraphPayload(creds, {
      to: cleanTo,
      type: 'interactive',
      ...replyPatch,
      interactive: {
        type: 'flow',
        ...(extra.headerText ? { header: { type: 'text', text: String(extra.headerText).slice(0, 60) } } : {}),
        body: { text: String(text || 'Completa este formulario').slice(0, 1024) },
        ...(extra.footerText ? { footer: { text: String(extra.footerText).slice(0, 60) } } : {}),
        action: {
          name: 'flow',
          parameters: {
            flow_message_version: '3',
            flow_id: String(fm.flowId).trim(),
            flow_cta: String(fm.flowCta || 'Abrir').slice(0, 20),
            ...(fm.flowToken ? { flow_token: String(fm.flowToken) } : {}),
            ...(fm.flowAction ? { flow_action: fm.flowAction } : {}),
            ...(fm.mode ? { mode: fm.mode } : {}),
            ...(fm.screen ? { flow_action_payload: { screen: fm.screen } } : {}),
          },
        },
      },
    });
    if (flowRes && flowRes.ok) return flowRes;
  }

  if (interactiveType === 'request_contact_info') {
    const reqText = String(
      text ||
        'Para continuar, necesitamos tu número celular. 📱\n\nSelecciona *"Compartir info. de contacto"* y luego *"Enviar"*.'
    ).slice(0, 1024);
    const reqContactRes = await sendMetaGraphPayload(creds, {
      to: cleanTo,
      type: 'interactive',
      ...replyPatch,
      interactive: {
        type: 'request_contact_info',
        body: { text: reqText },
        action: { name: 'request_contact_info' },
      },
    });
    if (reqContactRes && reqContactRes.ok) return reqContactRes;
    appendLog({
      direction: 'outbound',
      channelType: 'chatbot_flow',
      branchId: 'central',
      toPhone: cleanTo,
      summary: `request_contact_info rechazado (${reqContactRes?.error || 'sin detalle'}), enviando solicitud en texto`,
      status: 'failed',
      errorMessage: reqContactRes?.error || 'request_contact_info rejected',
    });
    return sendMetaGraphPayload(creds, {
      to: cleanTo,
      type: 'text',
      ...replyPatch,
      text: {
        preview_url: false,
        body: `${reqText}\n\n_(También puedes escribir tu número de celular de 9 dígitos para continuar)_`.slice(0, 4096),
      },
    });
  }

  if (interactiveType === 'location' && extra) {
    if (extra.locationMode === 'request') {
      const reqRes = await sendMetaGraphPayload(creds, {
        to: cleanTo,
        type: 'interactive',
        ...replyPatch,
        interactive: {
          type: 'location_request_message',
          body: { text: String(text || 'Compártenos tu ubicación GPS para continuar.').slice(0, 1024) },
          action: { name: 'send_location' },
        },
      });
      if (reqRes && reqRes.ok) return reqRes;
    } else if (
      extra.location &&
      Number.isFinite(Number(extra.location.lat)) &&
      Number.isFinite(Number(extra.location.lng))
    ) {
      const locRes = await sendMetaGraphPayload(creds, {
        to: cleanTo,
        type: 'location',
        ...replyPatch,
        location: {
          latitude: Number(extra.location.lat),
          longitude: Number(extra.location.lng),
          name: String(extra.location.name || 'Nuestra Ubicación').slice(0, 120),
          address: String(extra.location.address || '').slice(0, 240),
        },
      });
      if (locRes && locRes.ok) return locRes;
    }
  }

  if (interactiveType === 'contacts' && extra && extra.contactCard && extra.contactCard.name) {
    const cc = extra.contactCard;
    const contactRes = await sendMetaGraphPayload(creds, {
      to: cleanTo,
      type: 'contacts',
      ...replyPatch,
      contacts: [
        {
          name: { formatted_name: String(cc.name).slice(0, 120), first_name: String(cc.name).slice(0, 60) },
          ...(cc.organization ? { org: { company: String(cc.organization).slice(0, 120) } } : {}),
          ...(cc.phone ? { phones: [{ phone: String(cc.phone).trim(), type: 'WORK' }] } : {}),
        },
      ],
    });
    if (contactRes && contactRes.ok) return contactRes;
  }

  if (interactiveType === 'product' && extra && extra.productMeta && extra.productMeta.productRetailerId) {
    const pm = extra.productMeta;
    const prodRes = await sendMetaGraphPayload(creds, {
      to: cleanTo,
      type: 'interactive',
      ...replyPatch,
      interactive: {
        type: 'product',
        body: { text: String(text || pm.productName || 'Mira este producto').slice(0, 1024) },
        ...(extra.footerText ? { footer: { text: String(extra.footerText).slice(0, 60) } } : {}),
        action: {
          catalog_id: String(pm.catalogId || '').trim(),
          product_retailer_id: String(pm.productRetailerId).trim(),
        },
      },
    });
    if (prodRes && prodRes.ok) return prodRes;
  }

  if (interactiveType === 'catalog') {
    const cm = (extra && extra.catalogMeta) || {};
    const catRes = await sendMetaGraphPayload(creds, {
      to: cleanTo,
      type: 'interactive',
      ...replyPatch,
      interactive: {
        type: 'catalog_message',
        body: { text: String(text || 'Explora nuestro catálogo completo dentro de WhatsApp 🛍️').slice(0, 1024) },
        ...(extra.footerText ? { footer: { text: String(extra.footerText).slice(0, 60) } } : {}),
        action: {
          name: 'catalog_message',
          ...(cm.thumbnailProductRetailerId
            ? { parameters: { thumbnail_product_retailer_id: String(cm.thumbnailProductRetailerId).trim() } }
            : {}),
        },
      },
    });
    if (catRes && catRes.ok) return catRes;
  }

  if (interactiveType === 'call' && extra && extra.callMeta) {
    const cm = extra.callMeta;
    const callRes = await sendMetaGraphPayload(creds, {
      to: cleanTo,
      type: 'interactive',
      ...replyPatch,
      interactive: {
        type: 'call_permission',
        body: { text: String(text || '¿Podemos llamarte por WhatsApp?').slice(0, 1024) },
        ...(cm.phoneNumber ? { phone_number: String(cm.phoneNumber).trim() } : {}),
      },
    });
    if (callRes && callRes.ok) return callRes;
    const telLine = cm.phoneNumber ? `\n\n📞 ${cm.displayText || 'Llamar'}: ${cm.phoneNumber}` : '';
    return sendMetaGraphPayload(creds, {
      to: cleanTo,
      type: 'text',
      ...replyPatch,
      text: { preview_url: false, body: `${String(text)}${telLine}`.slice(0, 4096) },
    });
  }

  if (interactiveType === 'buttons' && Array.isArray(options) && options.length > 0) {
    const cleanButtons = options.slice(0, 3).map((opt) => ({
      type: 'reply',
      reply: {
        id: String(opt.id).slice(0, 256),
        title: String(opt.label).slice(0, 20),
      },
    }));

    // Audio no es soportado en header de botones por WhatsApp/Octuvia → enviar audio primero y luego botones.
    // Imagen, video y documento SÍ van en el header nativo de buttons en una sola burbuja (tanto en Octuvia como en Meta Cloud API).
    const mustSendBtnMediaSeparately = hasAttachMedia && attachMediaType === 'audio';
    let sentMediaSeparately = false;
    if (mustSendBtnMediaSeparately) {
      const preMediaRes = await sendMediaMessage(creds, cleanTo, {
        mediaType: attachMediaType,
        mediaUrl: attachMediaUrl,
        mediaFilename: attachMediaFilename,
        caption: '',
        replyToMessageId,
      }).catch((err) => ({ ok: false, error: err?.message || 'Error enviando adjunto' }));
      sentMediaSeparately = true;
      if (!preMediaRes?.ok) {
        appendLog({
          direction: 'outbound',
          channelType: 'chatbot_flow',
          branchId: 'central',
          toPhone: cleanTo,
          summary: `Adjunto ${attachMediaType} en Botones falló (${preMediaRes?.error || 'sin detalle'})`,
          status: 'failed',
          errorMessage: preMediaRes?.error || 'media send failed',
        });
      }
    }

    const mediaHeader =
      hasAttachMedia && !sentMediaSeparately && attachMediaType !== 'audio'
        ? await resolveInteractiveMediaHeader(creds, attachMediaType, attachMediaUrl, attachMediaFilename)
        : null;

    if (hasAttachMedia && !sentMediaSeparately && attachMediaType !== 'audio' && !mediaHeader) {
      await sendMediaMessage(creds, cleanTo, {
        mediaType: attachMediaType,
        mediaUrl: attachMediaUrl,
        mediaFilename: attachMediaFilename,
        caption: '',
        replyToMessageId,
      }).catch(() => {});
      sentMediaSeparately = true;
    }

    const resolvedHeader = mediaHeader
      ? mediaHeader
      : extra.headerText
        ? { type: 'text', text: String(extra.headerText).slice(0, 60) }
        : undefined;

    const btnRes = await sendMetaGraphPayload(creds, {
      to: cleanTo,
      type: 'interactive',
      ...replyPatch,
      interactive: {
        type: 'button',
        ...(resolvedHeader ? { header: resolvedHeader } : {}),
        body: { text: String(text || 'Selecciona una opción:').slice(0, 1024) },
        ...(extra.footerText ? { footer: { text: String(extra.footerText).slice(0, 60) } } : {}),
        action: { buttons: cleanButtons },
      },
    });
    if (btnRes && btnRes.ok) return btnRes;

    // Fallback seguro si el proveedor rechazó el header multimedia: enviar archivo aparte + botones
    if (hasAttachMedia && attachMediaType !== 'audio' && !sentMediaSeparately) {
      await sendMediaMessage(creds, cleanTo, {
        mediaType: attachMediaType,
        mediaUrl: attachMediaUrl,
        mediaFilename: attachMediaFilename,
        caption: '',
        replyToMessageId,
      }).catch(() => {});
      return sendMetaGraphPayload(creds, {
        to: cleanTo,
        type: 'interactive',
        ...replyPatch,
        interactive: {
          type: 'button',
          ...(extra.headerText ? { header: { type: 'text', text: String(extra.headerText).slice(0, 60) } } : {}),
          body: { text: String(text || 'Selecciona una opción:').slice(0, 1024) },
          ...(extra.footerText ? { footer: { text: String(extra.footerText).slice(0, 60) } } : {}),
          action: { buttons: cleanButtons },
        },
      });
    }
    return btnRes;
  }

  if (interactiveType === 'list' && Array.isArray(options) && options.length > 0) {
    // WhatsApp API solo permite header de texto en listas interactivas → enviar adjunto primero y enseguida la lista
    if (hasAttachMedia) {
      await sendMediaMessage(creds, cleanTo, {
        mediaType: attachMediaType,
        mediaUrl: attachMediaUrl,
        mediaFilename: attachMediaFilename,
        caption: '',
        replyToMessageId,
      }).catch(() => {});
    }

    const listButtonLabel = String(extra.listButtonText || 'Ver opciones').trim().slice(0, 20) || 'Ver opciones';
    return sendMetaGraphPayload(creds, {
      to: cleanTo,
      type: 'interactive',
      ...replyPatch,
      interactive: {
        type: 'list',
        ...(extra.headerText ? { header: { type: 'text', text: String(extra.headerText).slice(0, 60) } } : {}),
        body: { text: String(text || 'Elige una opción:').slice(0, 1024) },
        ...(extra.footerText ? { footer: { text: String(extra.footerText).slice(0, 60) } } : {}),
        action: {
          button: listButtonLabel,
          sections: [
            {
              title: 'Opciones disponibles',
              rows: options.slice(0, 10).map((opt) => ({
                id: String(opt.id).slice(0, 200),
                title: String(opt.label).slice(0, 24),
                description: opt.description ? String(opt.description).slice(0, 72) : undefined,
              })),
            },
          ],
        },
      },
    });
  }

  return sendMetaGraphPayload(creds, {
    to: cleanTo,
    type: 'text',
    ...replyPatch,
    text: { preview_url: true, body: String(text).slice(0, 4096) },
  });
}

async function uploadMediaToMeta(creds, dataUrl, filename) {
  const match = String(dataUrl || '').match(/^data:([^;]+)(?:;[^,]*)?;base64,(.+)$/);
  if (!match) {
    throw new Error('Formato dataUrl inválido para subir multimedia');
  }
  let mimeType = (match[1] || 'application/octet-stream').trim().toLowerCase();
  let buffer = Buffer.from(match[2], 'base64');
  let finalFilename = filename || 'archivo';
  if (mimeType === 'audio/webm' || mimeType === 'video/webm') {
    const converted = transcodeWebmAudioToOgg(buffer);
    if (converted) {
      buffer = converted;
      mimeType = 'audio/ogg';
      finalFilename = finalFilename.replace(/\.webm$/i, '.ogg');
      if (!/\.ogg$/i.test(finalFilename)) finalFilename = `${finalFilename}.ogg`;
    }
  }
  const use360 = is360Dialog(creds);
  const version = creds.apiVersion || 'v25.0';
  const endpoint = use360
    ? `${D360_CLOUD_BASE}/media`
    : `https://graph.facebook.com/${version}/${creds.phoneNumberId}/media`;
  const headers = use360
    ? { 'D360-API-KEY': String(creds.d360ApiKey).trim() }
    : { Authorization: `Bearer ${creds.accessToken}` };
  const form = new FormData();
  form.append('messaging_product', 'whatsapp');
  form.append('type', mimeType);
  form.append('file', new Blob([buffer], { type: mimeType }), finalFilename);

  const resp = await fetch(endpoint, {
    method: 'POST',
    headers,
    body: form,
  });
  const data = await resp.json().catch(() => ({}));
  if (!resp.ok || !data?.id) {
    throw new Error(data?.error?.message || `Error subiendo media (HTTP ${resp.status})`);
  }
  return data.id;
}

const { execFileSync } = require('child_process');
const os = require('os');

function transcodeWebmAudioToOgg(inputBuffer) {
  const tmpId = `wa_aud_${Date.now()}_${crypto.randomBytes(4).toString('hex')}`;
  const inPath = path.join(os.tmpdir(), `${tmpId}.webm`);
  const outPath = path.join(os.tmpdir(), `${tmpId}.ogg`);
  try {
    fs.writeFileSync(inPath, inputBuffer);
    execFileSync('ffmpeg', ['-y', '-i', inPath, '-c:a', 'libopus', '-b:a', '32k', '-vn', outPath], {
      timeout: 15000,
      stdio: 'ignore',
    });
    if (fs.existsSync(outPath)) {
      const outBuf = fs.readFileSync(outPath);
      if (outBuf.length > 0) return outBuf;
    }
    return null;
  } catch {
    return null;
  } finally {
    try { fs.unlinkSync(inPath); } catch {}
    try { fs.unlinkSync(outPath); } catch {}
  }
}

async function uploadOctuviaMedia(apiKey, buffer, mimeType, filename) {
  const cleanKey = String(apiKey || '').trim();
  if (!cleanKey || !buffer || buffer.length === 0) {
    return { ok: false, error: 'Falta API Key de Octuvia o archivo vacío' };
  }
  try {
    const form = new FormData();
    form.append('file', new Blob([buffer], { type: mimeType || 'application/octet-stream' }), filename || `archivo_${Date.now()}`);
    const resp = await fetchOctuvia(
      `${OCTUVIA_API_BASE}/media`,
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${cleanKey}`,
          'Idempotency-Key': crypto.randomUUID(),
        },
        body: form,
      },
      30000
    );
    const data = await resp.json().catch(() => ({}));
    if (!resp.ok) {
      return {
        ok: false,
        error: data?.error?.message || data?.message || `Error subiendo archivo a Octuvia HTTP ${resp.status}`,
        raw: data,
      };
    }
    const obj = data?.data || data || {};
    const mediaId = String(obj.id || obj.media_id || '').trim();
    const url = String(obj.url || '').trim();
    return { ok: Boolean(mediaId || url), mediaId, url, raw: data };
  } catch (err) {
    return { ok: false, error: err?.message || 'Error de red subiendo archivo a Octuvia' };
  }
}

async function sendOctuviaTyping(apiKey, conversationId) {
  const cleanKey = String(apiKey || '').trim();
  const cleanConvId = String(conversationId || '').trim();
  if (!cleanKey || !cleanConvId) {
    return { ok: false, error: 'Falta API Key de Octuvia o conversation_id' };
  }
  try {
    const resp = await fetchOctuvia(
      `${OCTUVIA_API_BASE}/conversations/${encodeURIComponent(cleanConvId)}/typing`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${cleanKey}`,
        },
        body: JSON.stringify({ action: 'typing_on' }),
      },
      8000
    );
    if (resp.status === 204 || resp.ok) {
      return { ok: true };
    }
    const data = await resp.json().catch(() => ({}));
    return {
      ok: false,
      status: resp.status,
      error: data?.error?.message || data?.message || `Octuvia typing HTTP ${resp.status}`,
    };
  } catch (err) {
    return { ok: false, error: err?.message || 'Error enviando indicador escribiendo a Octuvia' };
  }
}

async function sendOctuviaMarkRead(apiKey, conversationId) {
  const cleanKey = String(apiKey || '').trim();
  const cleanConvId = String(conversationId || '').trim();
  if (!cleanKey || !cleanConvId) {
    return { ok: false, error: 'Falta API Key de Octuvia o conversation_id' };
  }
  try {
    const resp = await fetchOctuvia(
      `${OCTUVIA_API_BASE}/conversations/${encodeURIComponent(cleanConvId)}/read`,
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${cleanKey}`,
        },
      },
      8000
    );
    if (resp.status === 204 || resp.ok) {
      return { ok: true };
    }
    const data = await resp.json().catch(() => ({}));
    return {
      ok: false,
      status: resp.status,
      error: data?.error?.message || data?.message || `Octuvia read HTTP ${resp.status}`,
    };
  } catch (err) {
    return { ok: false, error: err?.message || 'Error marcando como leído en Octuvia' };
  }
}

async function sendMediaMessage(creds, toPhone, { mediaType, mediaUrl, mediaFilename, caption, replyToMessageId }) {
  const cleanTo = normalizePhone(toPhone);
  if (!cleanTo) return { ok: false, error: 'Número de destino inválido' };
  if (!hasValidCredentials(creds)) {
    return { ok: false, simulated: true, error: 'Credenciales de WhatsApp API no configuradas o desactivadas' };
  }

  const normalizedType = ['image', 'video', 'audio', 'document'].includes(mediaType) ? mediaType : 'document';
  const localOrRawUrl = loadMediaAsDataUrlIfLocal(mediaUrl, normalizedType);
  const resolvedMediaUrl = resolvePublicMediaUrl(localOrRawUrl);
  mediaUrl = resolvedMediaUrl;

  if (isOctuvia(creds)) {
    if (String(mediaUrl || '').startsWith('data:')) {
      const match = String(mediaUrl || '').match(/^data:([^;]+)(?:;[^,]*)?;base64,(.+)$/);
      if (!match) {
        return { ok: false, error: 'Formato dataUrl inválido para subir multimedia a Octuvia' };
      }
      let mimeType = (match[1] || 'application/octet-stream').trim().toLowerCase();
      let buffer = Buffer.from(match[2], 'base64');
      let finalFilename = mediaFilename || `adjunto_${Date.now()}`;
      if (normalizedType === 'audio' && (mimeType === 'audio/webm' || mimeType === 'video/webm')) {
        const converted = transcodeWebmAudioToOgg(buffer);
        if (converted) {
          buffer = converted;
          mimeType = 'audio/ogg';
          finalFilename = finalFilename.replace(/\.webm$/i, '.ogg');
          if (!/\.ogg$/i.test(finalFilename)) finalFilename = `${finalFilename}.ogg`;
        }
      }
      const form = new FormData();
      form.append('account_id', String(creds.octuviaAccountId).trim());
      form.append('to', toE164(cleanTo));
      form.append('type', normalizedType);
      form.append('file', new Blob([buffer], { type: mimeType }), finalFilename);
      const isOggVoiceNote = normalizedType === 'audio' && mimeType.includes('ogg');
      if (isOggVoiceNote) {
        form.append('voice_note', 'true');
      }
      if (caption && normalizedType !== 'audio') {
        form.append('caption', String(caption).slice(0, 1024));
      }
      if (normalizedType === 'document' && finalFilename) {
        form.append('filename', String(finalFilename).slice(0, 240));
      }
      const cleanReplyId = String(replyToMessageId || '').trim();
      if (cleanReplyId.startsWith('msg_')) {
        form.append('reply_to', cleanReplyId);
      }
      const resp = await fetchOctuvia(
        `${OCTUVIA_API_BASE}/messages`,
        {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${String(creds.octuviaApiKey).trim()}`,
            'Idempotency-Key': crypto.randomUUID(),
          },
          body: form,
        },
        30000
      );
      const data = await resp.json().catch(() => ({}));
      if (!resp.ok) {
        // Fallback oficial Octuvia: subir primero a POST /v1/media para obtener med_... y luego enviar vía POST /v1/messages
        if (resp.status === 400 || resp.status === 415 || resp.status === 422) {
          const uploaded = await uploadOctuviaMedia(creds.octuviaApiKey, buffer, mimeType, finalFilename);
          if (uploaded.ok && (uploaded.mediaId || uploaded.url)) {
            const mediaPayload = {
              ...(uploaded.mediaId ? { media_id: uploaded.mediaId } : { url: uploaded.url }),
              ...(isOggVoiceNote ? { voice_note: true } : {}),
              ...(caption && normalizedType !== 'audio' ? { caption: String(caption).slice(0, 1024) } : {}),
              ...(normalizedType === 'document' && finalFilename
                ? { filename: String(finalFilename).slice(0, 240) }
                : {}),
            };
            return sendOctuviaPayload(creds, {
              to: cleanTo,
              type: normalizedType,
              ...(cleanReplyId.startsWith('msg_') ? { reply_to: cleanReplyId } : {}),
              [normalizedType]: mediaPayload,
            });
          }
        }
        return {
          ok: false,
          simulated: false,
          error: data?.error?.message || data?.message || `Octuvia HTTP ${resp.status}`,
          raw: data,
        };
      }
      return {
        ok: true,
        simulated: false,
        messageId: data?.id || data?.data?.id,
        raw: data,
      };
    }

    if (/^https?:\/\//i.test(String(mediaUrl || ''))) {
      const mediaPayload = { url: String(mediaUrl) };
      if (caption && normalizedType !== 'audio') {
        mediaPayload.caption = String(caption).slice(0, 1024);
      }
      if (normalizedType === 'document' && mediaFilename) {
        mediaPayload.filename = String(mediaFilename).slice(0, 240);
      }
      return sendOctuviaPayload(creds, {
        to: cleanTo,
        type: normalizedType,
        ...(replyToMessageId ? { reply_to: String(replyToMessageId).trim() } : {}),
        [normalizedType]: mediaPayload,
      });
    }

    return { ok: false, error: 'URL de multimedia no soportada por Octuvia' };
  }

  let mediaPayload;
  if (String(mediaUrl || '').startsWith('data:')) {
    const mediaId = await uploadMediaToMeta(creds, mediaUrl, mediaFilename || `adjunto_${Date.now()}`);
    mediaPayload = { id: mediaId };
  } else if (/^https?:\/\//i.test(String(mediaUrl || ''))) {
    mediaPayload = { link: String(mediaUrl) };
  } else {
    return { ok: false, error: 'URL de multimedia no soportada por Meta Cloud API' };
  }

  if (caption && normalizedType !== 'audio') {
    mediaPayload.caption = String(caption).slice(0, 1024);
  }
  if (normalizedType === 'document' && mediaFilename) {
    mediaPayload.filename = String(mediaFilename).slice(0, 240);
  }

  return sendMetaGraphPayload(creds, {
    to: cleanTo,
    type: normalizedType,
    [normalizedType]: mediaPayload,
  });
}

function buildMediaProxyUrl(mediaId, branchId) {
  const base = String(state.config?.realtimeServerUrl || '')
    .trim()
    .replace(/\/api\/whatsapp\/.*$/i, '')
    .replace(/\/(stream|broadcast)\/?$/i, '')
    .replace(/\/+$/, '');
  const prefix = base || '/realtime';
  const query = branchId ? `?branchId=${encodeURIComponent(branchId)}` : '';
  return `${prefix}/api/whatsapp/media/${encodeURIComponent(mediaId)}${query}`;
}

function getMetaSocialConfig(override) {
  const base = (state.config && state.config.metaSocialChannels) || {};
  return override && typeof override === 'object' ? { ...base, ...override } : base;
}

function normalizeOctuviaPlatformToChannel(rawPlatform) {
  const p = String(rawPlatform || '').trim().toLowerCase();
  if (!p) return '';
  if (p === 'instagram' || p === 'ig' || p === 'instagram_dm' || p === 'instagram_direct') return 'instagram';
  if (p === 'facebook' || p === 'messenger' || p === 'facebook_messenger' || p === 'fb' || p === 'page') return 'facebook';
  if (p === 'whatsapp' || p === 'wa') return 'whatsapp';
  return '';
}

function detectOctuviaChannel(event, obj, accountId) {
  const candidates = [
    event?.platform,
    event?.channel,
    event?.data?.platform,
    event?.data?.channel,
    obj?.platform,
    obj?.channel,
    obj?.account?.platform,
    obj?.conversation?.platform,
  ];
  for (const cand of candidates) {
    const mapped = normalizeOctuviaPlatformToChannel(cand);
    if (mapped) return mapped;
  }
  const cleanAcc = String(accountId || event?.account_id || obj?.account_id || '').trim();
  if (cleanAcc) {
    const social = getMetaSocialConfig();
    if (social.instagramOctuviaAccountId && String(social.instagramOctuviaAccountId).trim() === cleanAcc) {
      return 'instagram';
    }
    if (social.facebookOctuviaAccountId && String(social.facebookOctuviaAccountId).trim() === cleanAcc) {
      return 'facebook';
    }
  }
  if (obj && typeof obj === 'object') {
    if (obj.contact?.instagram || obj.instagram) return 'instagram';
    if (obj.contact?.facebook || obj.contact?.messenger || obj.facebook || obj.messenger) return 'facebook';
  }
  return 'whatsapp';
}

function extractOctuviaSocialContactTarget(obj, channel, preferField = 'from') {
  if (!obj || typeof obj !== 'object') return '';
  const directionCandidates =
    preferField === 'to'
      ? [obj.to, obj.to_user_id, obj.recipient_id, obj.recipient?.id, obj.recipient]
      : [obj.from, obj.from_user_id, obj.sender_id, obj.sender?.id, obj.sender];

  const platformContact =
    channel === 'instagram'
      ? [obj.contact?.instagram?.id, obj.contact?.instagram?.igsid, obj.contact?.instagram?.user_id, obj.contact?.igsid]
      : [obj.contact?.facebook?.id, obj.contact?.messenger?.id, obj.contact?.facebook?.psid, obj.contact?.psid];

  const rawCandidates = [
    ...directionCandidates,
    ...platformContact,
    obj.contact?.platform_id,
    obj.contact?.external_id,
    obj.contact?.user_id,
    obj.contact?.id,
  ];
  for (const cand of rawCandidates) {
    if (cand && typeof cand === 'object') continue;
    const s = String(cand || '').trim();
    if (!s) continue;
    if (/^(conv|msg|acc|evt)_/i.test(s)) continue;
    return s;
  }
  return '';
}

function isGenericSocialName(name) {
  const clean = String(name || '').trim();
  if (!clean) return true;
  return /^(Messenger|Instagram|Facebook)\s+\d{3,6}$/i.test(clean);
}

function extractOctuviaSocialProfileName(obj, channel, fallbackId) {
  const fallback =
    channel === 'instagram'
      ? `Instagram ${String(fallbackId || '').slice(-4)}`
      : `Messenger ${String(fallbackId || '').slice(-4)}`;
  if (!obj || typeof obj !== 'object') return fallback;
  const contact = obj.contact || {};
  const firstLast = [
    contact.first_name || contact[channel]?.first_name || contact.messenger?.first_name || contact.facebook?.first_name || '',
    contact.last_name || contact[channel]?.last_name || contact.messenger?.last_name || contact.facebook?.last_name || '',
  ]
    .map((s) => String(s || '').trim())
    .filter(Boolean)
    .join(' ');
  const rawName = String(
    contact.name ||
      contact.full_name ||
      contact.profile_name ||
      contact.display_name ||
      firstLast ||
      contact[channel]?.name ||
      contact.facebook?.name ||
      contact.messenger?.name ||
      obj.sender?.name ||
      obj.from_name ||
      obj.profile?.name ||
      ''
  ).trim();
  const rawUser = String(
    contact.username ||
      contact[channel]?.username ||
      contact.instagram?.username ||
      obj.sender?.username ||
      ''
  )
    .trim()
    .replace(/^@/, '');
  if (channel === 'instagram') {
    if (rawName && rawUser && !rawName.toLowerCase().includes(rawUser.toLowerCase())) {
      return `${rawName} (@${rawUser})`;
    }
    return rawName || (rawUser ? `@${rawUser}` : fallback);
  }
  return rawName || (rawUser ? `@${rawUser}` : fallback);
}

function resolveOctuviaApiKeyForSocial(socialOverride = null, credentialsOverride = null) {
  const social = getMetaSocialConfig(socialOverride);
  const directOverride = String(social.octuviaApiKeyOverride || '').trim();
  if (directOverride) return directOverride;
  const credsOverrideKey = String(credentialsOverride?.octuviaApiKey || '').trim();
  if (credsOverrideKey) return credsOverrideKey;
  const centralKey = String(state.config?.centralizedCredentials?.octuviaApiKey || '').trim();
  if (centralKey) return centralKey;
  const branchCreds = Object.values(state.config?.branchCredentials || {});
  for (const bc of branchCreds) {
    if (bc && bc.octuviaApiKey && String(bc.octuviaApiKey).trim()) {
      return String(bc.octuviaApiKey).trim();
    }
  }
  return String(process.env.OCTUVIA_API_KEY || '').trim();
}

function getMetaGraphApiVersion() {
  return String(state.config?.centralizedCredentials?.apiVersion || 'v21.0').trim() || 'v21.0';
}

async function fetchMetaSocialUserProfile(channel, senderId, accessToken, apiVersion) {
  const fallback =
    channel === 'instagram'
      ? `Instagram ${String(senderId).slice(-4)}`
      : `Messenger ${String(senderId).slice(-4)}`;
  if (!senderId || !accessToken) return { name: fallback };
  const version = apiVersion || getMetaGraphApiVersion();
  const fields = channel === 'instagram' ? 'name,username' : 'name,first_name,last_name';
  try {
    const resp = await fetch(
      `https://graph.facebook.com/${version}/${encodeURIComponent(senderId)}?fields=${fields}`,
      {
        headers: { Authorization: `Bearer ${accessToken}` },
        signal: AbortSignal.timeout(5000),
      }
    );
    if (!resp.ok) return { name: fallback };
    const data = await resp.json().catch(() => ({}));
    if (channel === 'instagram') {
      const uname = data.username ? `@${String(data.username).replace(/^@/, '')}` : '';
      const fullName = String(data.name || '').trim();
      const display = fullName && uname ? `${fullName} (${uname})` : fullName || uname || fallback;
      return { name: display, username: uname };
    }
    const fbName =
      String(data.name || '').trim() ||
      [data.first_name, data.last_name].filter(Boolean).join(' ').trim() ||
      fallback;
    return { name: fbName };
  } catch {
    return { name: fallback };
  }
}

async function sendOctuviaSocialMessage(channel, recipientId, payload = {}, social = {}, octuviaOverrides = null) {
  const cleanRecipient = String(recipientId || '').trim();
  const isInstagram = channel === 'instagram';
  const octuviaApiKey =
    String(octuviaOverrides?.octuviaApiKey || '').trim() ||
    resolveOctuviaApiKeyForSocial(social, octuviaOverrides);
  const octuviaAccountId =
    String(octuviaOverrides?.octuviaAccountId || '').trim() ||
    String(isInstagram ? social.instagramOctuviaAccountId : social.facebookOctuviaAccountId || '').trim();

  if (!octuviaApiKey || !octuviaAccountId) {
    return {
      ok: false,
      simulated: true,
      error: isInstagram
        ? 'Falta API Key de Octuvia o Account ID de Instagram en Octuvia (acc_...)'
        : 'Falta API Key de Octuvia o Account ID de Facebook en Octuvia (acc_...)',
    };
  }

  const text = String(payload.text || '').trim();
  const mediaType = String(payload.mediaType || '').trim().toLowerCase();
  const mediaUrl = resolvePublicMediaUrl(payload.mediaUrl);
  const hasPublicMediaUrl = /^https?:\/\//i.test(mediaUrl);

  const postToOctuvia = async (bodyObj) => {
    const resp = await fetchOctuvia(
      `${OCTUVIA_API_BASE}/messages`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${octuviaApiKey}`,
          'Idempotency-Key': crypto.randomUUID(),
        },
        body: JSON.stringify(bodyObj),
      },
      15000
    );
    const data = await resp.json().catch(() => ({}));
    if (!resp.ok) {
      return {
        ok: false,
        error: data?.error?.message || data?.message || `Error Octuvia HTTP ${resp.status}`,
        raw: data,
      };
    }
    const msgId =
      data?.id ||
      data?.data?.id ||
      data?.message_id ||
      data?.data?.message_id ||
      `oct_${channel}_${Date.now()}`;
    return { ok: true, messageId: String(msgId), raw: data };
  };

  try {
    const rawInteractiveTypeCheck = String(payload.interactiveType || '').trim().toLowerCase();
    const hasInteractiveFollowup =
      Boolean(String(payload.ctaUrl || '').trim()) ||
      ['cta_url', 'buttons', 'list', 'carousel'].includes(rawInteractiveTypeCheck);

    if (mediaUrl && mediaType) {
      const octType = ['image', 'video', 'audio', 'document'].includes(mediaType) ? mediaType : 'image';
      if (mediaUrl.startsWith('data:')) {
        const match = mediaUrl.match(/^data:([^;]+)(?:;[^,]*)?;base64,(.+)$/);
        if (!match) {
          return { ok: false, error: 'Formato dataUrl inválido para subir multimedia a Octuvia' };
        }
        let mimeType = (match[1] || 'application/octet-stream').trim().toLowerCase();
        let buffer = Buffer.from(match[2], 'base64');
        let finalFilename = payload.mediaFilename || `adjunto_${Date.now()}`;
        if (octType === 'audio' && (mimeType === 'audio/webm' || mimeType === 'video/webm')) {
          const converted = transcodeWebmAudioToOgg(buffer);
          if (converted) {
            buffer = converted;
            mimeType = 'audio/ogg';
            finalFilename = finalFilename.replace(/\.webm$/i, '.ogg');
            if (!/\.ogg$/i.test(finalFilename)) finalFilename = `${finalFilename}.ogg`;
          }
        }
        const uploaded = await uploadOctuviaMedia(octuviaApiKey, buffer, mimeType, finalFilename);
        if (!uploaded.ok || (!uploaded.mediaId && !uploaded.url)) {
          if (!hasInteractiveFollowup) {
            return {
              ok: false,
              error: uploaded.error || 'No se pudo subir el archivo a Octuvia para Messenger/Instagram.',
            };
          }
        } else {
          const isOggSocialVoice = octType === 'audio' && mimeType.includes('ogg');
          const mediaPayload = {
            ...(uploaded.mediaId ? { media_id: uploaded.mediaId } : { url: uploaded.url }),
            ...(isOggSocialVoice ? { voice_note: true } : {}),
            ...(!hasInteractiveFollowup && text && !text.startsWith('Adjunto:') && octType !== 'audio'
              ? { caption: text.slice(0, 1024) }
              : {}),
            ...(octType === 'document' && finalFilename ? { filename: String(finalFilename).slice(0, 240) } : {}),
          };
          const mediaRes = await postToOctuvia({
            account_id: octuviaAccountId,
            to: cleanRecipient,
            type: octType,
            [octType]: mediaPayload,
          });
          if (!hasInteractiveFollowup) return mediaRes;
        }
      } else if (!hasPublicMediaUrl) {
        if (!text && !hasInteractiveFollowup) {
          return {
            ok: false,
            error:
              'Para enviar archivos a Messenger/Instagram vía Octuvia se requiere un archivo válido o URL pública HTTPS.',
          };
        }
      } else {
        const mediaPayload = {
          url: mediaUrl,
          ...(!hasInteractiveFollowup && text && !text.startsWith('Adjunto:') && octType !== 'audio'
            ? { caption: text.slice(0, 1024) }
            : {}),
          ...(payload.mediaFilename ? { filename: String(payload.mediaFilename) } : {}),
        };
        const mediaRes = await postToOctuvia({
          account_id: octuviaAccountId,
          to: cleanRecipient,
          type: octType,
          [octType]: mediaPayload,
        });
        if (!hasInteractiveFollowup) return mediaRes;
      }
    }

    // Soporte completo de mensajes interactivos de Octuvia para Facebook Messenger e Instagram:
    // cta_url (Botón URL), buttons (hasta 3 botones), list (adaptado a botones/quick replies), carousel (tarjetas)
    const rawInteractiveType = String(payload.interactiveType || '').trim().toLowerCase();
    const rawOptions = Array.isArray(payload.options)
      ? payload.options
      : Array.isArray(payload.buttons)
        ? payload.buttons
        : [];
    const rawCtaUrl = String(payload.ctaUrl || '').trim();
    const rawCtaLabel = String(payload.ctaLabel || 'Abrir Carta').trim().slice(0, 20) || 'Abrir Carta';
    const rawCarouselCards = Array.isArray(payload.carouselCards) ? payload.carouselCards : [];
    const headerText = String(payload.headerText || '').trim();
    const footerText = String(payload.footerText || '').trim();

    // 1) Botón CTA URL (ej. "Abrir Carta" / Tienda Virtual en Messenger e Instagram)
    if ((rawInteractiveType === 'cta_url' || rawCtaUrl) && rawCtaUrl) {
      const safeUrl = resolveSafeCtaUrl(rawCtaUrl);
      const interactiveObj = normalizeOctuviaInteractive({
        type: 'cta_url',
        ...(headerText ? { header: { type: 'text', text: headerText } } : {}),
        body: { text: text || 'Toca el botón de abajo para continuar 👇' },
        ...(footerText ? { footer: { text: footerText } } : {}),
        cta_url: { display_text: rawCtaLabel, url: safeUrl },
      });
      const ctaRes = await postToOctuvia({
        account_id: octuviaAccountId,
        to: cleanRecipient,
        type: 'interactive',
        interactive: interactiveObj,
      });
      if (ctaRes.ok) return ctaRes;
      // Fallback seguro si el canal FB/IG rechaza cta_url: texto limpio con enlace directo clicable
      const fallbackBody = `${stripLooseUrlsForCta(text, 'Toca el enlace para continuar 👇')}\n\n👉 ${rawCtaLabel}: ${safeUrl}`;
      return await postToOctuvia({
        account_id: octuviaAccountId,
        to: cleanRecipient,
        type: 'text',
        text: { body: fallbackBody.slice(0, 2000) },
      });
    }

    // 2) Carrusel de tarjetas con imagen + botón URL (Generic Template en Messenger e Instagram)
    if (rawInteractiveType === 'carousel' && rawCarouselCards.length > 0) {
      const interactiveObj = normalizeOctuviaInteractive({
        type: 'carousel',
        body: { text: text || 'Explora nuestras opciones' },
        carousel: { cards: rawCarouselCards },
      });
      const carRes = await postToOctuvia({
        account_id: octuviaAccountId,
        to: cleanRecipient,
        type: 'interactive',
        interactive: interactiveObj,
      });
      if (carRes.ok) return carRes;
      // Fallback: intentar enviar la primera tarjeta como cta_url o texto
      const firstCard = rawCarouselCards[0] || {};
      const firstUrl = String(firstCard.url || firstCard.cta_url?.url || '').trim();
      if (firstUrl) {
        const firstLabel = String(firstCard.buttonText || firstCard.cta_url?.display_text || 'Ver más').slice(0, 20);
        const ctaFallback = await postToOctuvia({
          account_id: octuviaAccountId,
          to: cleanRecipient,
          type: 'interactive',
          interactive: normalizeOctuviaInteractive({
            type: 'cta_url',
            body: { text: text || String(firstCard.bodyText || firstCard.body || 'Ver opción') },
            cta_url: { display_text: firstLabel, url: resolveSafeCtaUrl(firstUrl) },
          }),
        });
        if (ctaFallback.ok) return ctaFallback;
      }
    }

    // 3) Botones interactivos o Lista (Messenger/Instagram admiten hasta 3 botones en template o quick replies)
    if ((rawInteractiveType === 'buttons' || rawInteractiveType === 'list' || rawInteractiveType === 'quick_replies') && rawOptions.length > 0) {
      const normalizedButtons = rawOptions
        .map((opt, idx) => ({
          id: String(opt?.id || `opt_${idx + 1}`).slice(0, 256),
          title: String(opt?.title || opt?.label || `Opción ${idx + 1}`).trim().slice(0, 20),
        }))
        .filter((b) => b.id && b.title);

      if (normalizedButtons.length > 0) {
        const btnPayload = normalizeOctuviaInteractive({
          type: 'buttons',
          ...(headerText ? { header: { type: 'text', text: headerText } } : {}),
          body: { text: text || 'Elige una opción:' },
          ...(footerText ? { footer: { text: footerText } } : {}),
          buttons: normalizedButtons.slice(0, 3),
        });
        const btnRes = await postToOctuvia({
          account_id: octuviaAccountId,
          to: cleanRecipient,
          type: 'interactive',
          interactive: btnPayload,
        });
        if (btnRes.ok) return btnRes;

        // Fallback texto numerado si Octuvia rechaza botones en la cuenta social
        const numbered = normalizedButtons.map((b, i) => `${i + 1}. ${b.title}`).join('\n');
        return await postToOctuvia({
          account_id: octuviaAccountId,
          to: cleanRecipient,
          type: 'text',
          text: { body: `${text || 'Elige una opción:'}\n\n${numbered}`.slice(0, 2000) },
        });
      }
    }

    if (!text) {
      return { ok: false, error: 'El mensaje está vacío' };
    }
    return await postToOctuvia({
      account_id: octuviaAccountId,
      to: cleanRecipient,
      type: 'text',
      text: { body: text.slice(0, 2000) },
    });
  } catch (err) {
    return { ok: false, error: err?.message || 'Error enviando mensaje social vía Octuvia' };
  }
}

async function sendMetaSocialMessage(
  channel,
  recipientId,
  payload = {},
  socialOverride = null,
  octuviaOverrides = null
) {
  const cleanRecipient = String(recipientId || '').trim();
  if (!cleanRecipient) {
    return { ok: false, error: 'Destinatario de Messenger/Instagram inválido' };
  }

  const social = getMetaSocialConfig(socialOverride);
  const version = getMetaGraphApiVersion();
  const isInstagram = channel === 'instagram';
  const enabled = isInstagram ? Boolean(social.instagramEnabled) : Boolean(social.facebookEnabled);
  const provider = isInstagram ? social.instagramProvider : social.facebookProvider;
  const octuviaAccId =
    String(octuviaOverrides?.octuviaAccountId || '').trim() ||
    String(isInstagram ? social.instagramOctuviaAccountId : social.facebookOctuviaAccountId || '').trim();
  const accountId = String(isInstagram ? social.instagramAccountId : social.facebookPageId || '').trim();
  const accessToken = String(isInstagram ? social.instagramAccessToken : social.facebookAccessToken || '').trim();

  const usesOctuvia =
    provider === 'octuvia' ||
    Boolean(octuviaAccId && !(accountId && accessToken));

  if (usesOctuvia) {
    if (!enabled && !octuviaOverrides?.octuviaAccountId) {
      return {
        ok: false,
        simulated: true,
        error: isInstagram
          ? 'Instagram DM vía Octuvia está desactivado'
          : 'Facebook Messenger vía Octuvia está desactivado',
      };
    }
    return await sendOctuviaSocialMessage(channel, cleanRecipient, payload, social, octuviaOverrides);
  }

  if (!enabled || !accountId || !accessToken) {
    return {
      ok: false,
      simulated: true,
      error: isInstagram
        ? 'Instagram DM no está activado o faltan credenciales (Instagram Business Account ID / Access Token)'
        : 'Facebook Messenger no está activado o faltan credenciales (Page ID / Page Access Token)',
    };
  }

  const endpoint = `https://graph.facebook.com/${version}/${encodeURIComponent(accountId)}/messages`;
  const text = String(payload.text || '').trim();
  const mediaType = payload.mediaType || '';
  const mediaUrl = String(payload.mediaUrl || '').trim();
  const hasPublicMediaUrl = /^https?:\/\//i.test(mediaUrl);

  const postToGraph = async (messageObj) => {
    const body = isInstagram
      ? {
          recipient: { id: cleanRecipient },
          message: messageObj,
        }
      : {
          messaging_type: 'RESPONSE',
          recipient: { id: cleanRecipient },
          message: messageObj,
        };

    const resp = await fetch(endpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${accessToken}`,
      },
      body: JSON.stringify(body),
    });
    const data = await resp.json().catch(() => ({}));
    if (!resp.ok) {
      return {
        ok: false,
        error: data?.error?.message || `Error Meta Graph API HTTP ${resp.status}`,
        raw: data,
      };
    }
    return {
      ok: true,
      messageId: data?.message_id || `meta_${Date.now()}`,
      raw: data,
    };
  };

  try {
    if (mediaUrl && mediaType) {
      if (!hasPublicMediaUrl) {
        if (!text) {
          return {
            ok: false,
            error:
              'Para enviar archivos a Messenger/Instagram se requiere una URL pública HTTPS (los adjuntos locales en base64 no son aceptados directamente por Meta).',
          };
        }
      } else {
        const attachmentType =
          mediaType === 'document' ? (isInstagram ? 'image' : 'file') : mediaType;
        const mediaRes = await postToGraph({
          attachment: {
            type: attachmentType,
            payload: isInstagram
              ? { url: mediaUrl }
              : { url: mediaUrl, is_reusable: true },
          },
        });
        if (!mediaRes.ok) return mediaRes;
        if (text && !text.startsWith('Adjunto:')) {
          await postToGraph({ text: text.slice(0, 2000) });
        }
        return mediaRes;
      }
    }

    // Soporte nativo de botones URL, Quick Replies y Carrusel en Meta Graph API (Messenger / Instagram)
    const rawInteractiveType = String(payload.interactiveType || '').trim().toLowerCase();
    const rawOptions = Array.isArray(payload.options)
      ? payload.options
      : Array.isArray(payload.buttons)
        ? payload.buttons
        : [];
    const rawCtaUrl = String(payload.ctaUrl || '').trim();
    const rawCtaLabel = String(payload.ctaLabel || 'Abrir Carta').trim().slice(0, 20) || 'Abrir Carta';
    const rawCarouselCards = Array.isArray(payload.carouselCards) ? payload.carouselCards : [];

    if ((rawInteractiveType === 'cta_url' || rawCtaUrl) && rawCtaUrl) {
      const safeUrl = resolveSafeCtaUrl(rawCtaUrl);
      const cleanBody = stripLooseUrlsForCta(text, 'Toca el botón de abajo para continuar 👇').slice(0, 640);
      const tplRes = await postToGraph({
        attachment: {
          type: 'template',
          payload: isInstagram
            ? {
                template_type: 'generic',
                elements: [
                  {
                    title: String(payload.headerText || rawCtaLabel).slice(0, 80),
                    subtitle: cleanBody.slice(0, 80),
                    buttons: [{ type: 'web_url', url: safeUrl, title: rawCtaLabel }],
                  },
                ],
              }
            : {
                template_type: 'button',
                text: cleanBody,
                buttons: [{ type: 'web_url', url: safeUrl, title: rawCtaLabel }],
              },
        },
      });
      if (tplRes.ok) return tplRes;
      return await postToGraph({ text: `${cleanBody}\n\n👉 ${rawCtaLabel}: ${safeUrl}`.slice(0, 2000) });
    }

    if (rawInteractiveType === 'carousel' && rawCarouselCards.length > 0) {
      const elements = rawCarouselCards.slice(0, 10).map((card, idx) => {
        const imgUrl = String(card?.header?.url || card?.imageUrl || '').trim();
        const cardTitle = String(card?.title || card?.bodyText || card?.body || `Opción ${idx + 1}`).slice(0, 80);
        const cardUrl = resolveSafeCtaUrl(card?.url || card?.cta_url?.url || '');
        const cardBtn = String(card?.buttonText || card?.cta_url?.display_text || 'Ver más').slice(0, 20);
        return {
          title: cardTitle,
          ...(imgUrl ? { image_url: imgUrl } : {}),
          buttons: [{ type: 'web_url', url: cardUrl, title: cardBtn }],
        };
      });
      const carRes = await postToGraph({
        attachment: {
          type: 'template',
          payload: { template_type: 'generic', elements },
        },
      });
      if (carRes.ok) return carRes;
    }

    if ((rawInteractiveType === 'buttons' || rawInteractiveType === 'list' || rawInteractiveType === 'quick_replies') && rawOptions.length > 0) {
      const quickReplies = rawOptions
        .slice(0, 13)
        .map((opt, idx) => ({
          content_type: 'text',
          title: String(opt?.title || opt?.label || `Opción ${idx + 1}`).trim().slice(0, 20),
          payload: String(opt?.id || `opt_${idx + 1}`).slice(0, 256),
        }))
        .filter((qr) => qr.title && qr.payload);
      if (quickReplies.length > 0) {
        const qrRes = await postToGraph({
          text: (text || 'Elige una opción:').slice(0, 2000),
          quick_replies: quickReplies,
        });
        if (qrRes.ok) return qrRes;
      }
    }

    if (!text) {
      return { ok: false, error: 'El mensaje está vacío' };
    }
    return await postToGraph({ text: text.slice(0, 2000) });
  } catch (err) {
    return { ok: false, error: err.message };
  }
}

function getZonedDateParts(now, timezone) {
  try {
    const tz = timezone || 'America/Lima';
    const dtf = new Intl.DateTimeFormat('en-US', {
      timeZone: tz,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      weekday: 'short',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    });
    const parts = dtf.formatToParts(now);
    const get = (t) => (parts.find((p) => p.type === t) || {}).value || '';
    const weekdayMap = { Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 };
    const dayIndex = weekdayMap[get('weekday')] ?? now.getDay();
    const hour = parseInt(get('hour'), 10) % 24;
    const minute = parseInt(get('minute'), 10) || 0;
    const dateKey = `${get('year')}-${get('month')}-${get('day')}`;
    return { dayIndex, minutesOfDay: hour * 60 + minute, dateKey };
  } catch {
    return {
      dayIndex: now.getDay(),
      minutesOfDay: now.getHours() * 60 + now.getMinutes(),
      dateKey: now.toISOString().slice(0, 10),
    };
  }
}

function parseTimeMinutes(hhmm, fallbackMinutes) {
  const [hStr, mStr] = String(hhmm || '').split(':');
  const h = parseInt(hStr, 10);
  const m = parseInt(mStr, 10);
  if (!Number.isFinite(h) || !Number.isFinite(m)) return fallbackMinutes;
  return Math.max(0, Math.min(23, h)) * 60 + Math.max(0, Math.min(59, m));
}

function evaluateAutoReplySchedule(cfg, conv, now = new Date()) {
  if (!cfg || cfg.autoReplyEnabled === false) {
    return { action: 'skip', reason: 'auto_reply_disabled' };
  }
  const schedule = cfg.autoReplySchedule;
  if (!schedule || schedule.mode === '24_7') {
    return { action: 'bot_flow' };
  }

  const { dayIndex, minutesOfDay, dateKey } = getZonedDateParts(now, schedule.timezone);
  const activeDays = Array.isArray(schedule.activeDays) ? schedule.activeDays : [1, 2, 3, 4, 5, 6];
  const dayActive = activeDays.includes(dayIndex);

  let hourActive = true;
  if (schedule.restrictHours) {
    const startMins = parseTimeMinutes(schedule.startTime, 9 * 60);
    const endMins = parseTimeMinutes(schedule.endTime, 23 * 60);
    hourActive =
      startMins <= endMins
        ? minutesOfDay >= startMins && minutesOfDay <= endMins
        : minutesOfDay >= startMins || minutesOfDay <= endMins;
  }

  if (dayActive && hourActive) {
    return { action: 'bot_flow' };
  }

  const behavior = schedule.offHoursBehavior || 'away_once_per_day';
  if (behavior === 'silent') {
    return { action: 'skip', reason: 'off_hours_silent' };
  }

  if (behavior === 'away_once_per_day' && conv.lastOffHoursReplyAt) {
    const prevDate = new Date(conv.lastOffHoursReplyAt);
    if (!Number.isNaN(prevDate.getTime())) {
      const prevParts = getZonedDateParts(prevDate, schedule.timezone);
      if (prevParts.dateKey === dateKey) {
        return { action: 'skip', reason: 'away_already_sent_today' };
      }
    }
  }

  const storeUrl = cfg.storefrontBaseUrl || 'https://tu-tienda.com';
  const brandName = (state.branches[0] && state.branches[0].name) || 'nuestra tienda';
  const template =
    schedule.offHoursMessage ||
    '¡Hola {{cliente}}! Hoy es nuestro día de descanso / fuera de horario en *{{marca}}*. Tu mensaje quedó registrado y te responderemos en cuanto reanudemos atención.';
  const replyText = String(template)
    .replace(/\{\{cliente\}\}/g, conv.customerName || 'cliente')
    .replace(/\{\{marca\}\}/g, brandName)
    .replace(/\{\{link_tienda\}\}/g, storeUrl);

  return {
    action: 'away_reply',
    replyText,
    stampIso: now.toISOString(),
  };
}

function buildPersonalizedStoreUrl(conv, baseStoreUrl) {
  const cleanBase = String(baseStoreUrl || state.config?.storefrontBaseUrl || 'https://pizzakhalessi.com')
    .trim()
    .replace(/\/+$/, '');
  try {
    const u = new URL(cleanBase.startsWith('http') ? cleanBase : `https://${cleanBase}`);
    u.searchParams.set('wa', '1');
    const effectivePhone = conv?.sharedPhone || conv?.customerAccount?.phone || conv?.customerPhone || '';
    if (effectivePhone) u.searchParams.set('wa_phone', String(effectivePhone));
    if (conv?.customerPhone) u.searchParams.set('wa_chat_id', String(conv.customerPhone));
    const effectiveName = conv?.customerAccount?.fullName || conv?.customerName || '';
    if (effectiveName && !String(effectiveName).startsWith('+') && !isWhatsAppUserId(String(effectiveName))) {
      u.searchParams.set('wa_name', String(effectiveName).slice(0, 60));
    }
    if (conv?.branchId) u.searchParams.set('branch', String(conv.branchId));
    if (conv?.deliveryMode) u.searchParams.set('mode', conv.deliveryMode === 'pickup' ? 'pickup' : 'delivery');
    if (conv?.deliveryAddress) u.searchParams.set('address', String(conv.deliveryAddress).slice(0, 160));
    if (conv?.lastGps && Number.isFinite(conv.lastGps.lat) && Number.isFinite(conv.lastGps.lng)) {
      u.searchParams.set('lat', Number(conv.lastGps.lat).toFixed(6));
      u.searchParams.set('lng', Number(conv.lastGps.lng).toFixed(6));
    }
    return u.toString();
  } catch {
    return cleanBase;
  }
}

/**
 * Construye el enlace directo a /carta con phone, chat y branch prellenados
 * para el modo "Cero Charla / Solo Botón /carta".
 */
function buildPersonalizedCartaUrl(conv, baseStoreUrl, extraParams = {}) {
  const cleanBase = String(baseStoreUrl || state.config?.storefrontBaseUrl || 'https://pizzakhalessi.com')
    .trim()
    .replace(/\/+$/, '');
  try {
    const u = new URL(cleanBase.startsWith('http') ? cleanBase : `https://${cleanBase}`);
    if (!u.pathname || u.pathname === '/' || !/^\/(carta|wa-menu)\b/i.test(u.pathname)) {
      u.pathname = '/carta';
    }
    u.searchParams.set('wa', '1');
    const convChannel = conv?.channel === 'facebook' || conv?.channel === 'instagram' ? conv.channel : 'whatsapp';
    const isSocialConv = convChannel === 'facebook' || convChannel === 'instagram';
    if (isSocialConv) {
      u.searchParams.set('channel', convChannel);
    }
    const effectivePhone = isSocialConv
      ? conv?.sharedPhone || conv?.customerAccount?.phone || ''
      : conv?.sharedPhone || conv?.customerAccount?.phone || conv?.customerPhone || '';
    if (effectivePhone) {
      u.searchParams.set('phone', String(effectivePhone));
      u.searchParams.set('wa_phone', String(effectivePhone));
    }
    if (conv?.customerPhone) {
      u.searchParams.set('chat', String(conv.customerPhone));
      u.searchParams.set('wa_chat_id', String(conv.customerPhone));
    }
    const effectiveBranch = conv?.branchId || (Array.isArray(state.branches) && state.branches[0]?.id) || '';
    if (effectiveBranch) {
      u.searchParams.set('branch', String(effectiveBranch));
    }
    const effectiveName = conv?.customerAccount?.fullName || conv?.customerName || '';
    if (
      effectiveName &&
      !String(effectiveName).startsWith('+') &&
      !isWhatsAppUserId(String(effectiveName)) &&
      !isGenericSocialName(effectiveName)
    ) {
      u.searchParams.set('wa_name', String(effectiveName).slice(0, 60));
    }
    if (conv?.deliveryMode) u.searchParams.set('mode', conv.deliveryMode === 'pickup' ? 'pickup' : 'delivery');
    if (conv?.deliveryAddress) u.searchParams.set('address', String(conv.deliveryAddress).slice(0, 160));
    if (conv?.lastGps && Number.isFinite(conv.lastGps.lat) && Number.isFinite(conv.lastGps.lng)) {
      u.searchParams.set('lat', Number(conv.lastGps.lat).toFixed(6));
      u.searchParams.set('lng', Number(conv.lastGps.lng).toFixed(6));
    }
    if (extraParams && typeof extraParams === 'object') {
      for (const [k, v] of Object.entries(extraParams)) {
        if (v !== undefined && v !== null && String(v).trim() !== '') {
          u.searchParams.set(k, String(v));
        }
      }
    }
    return u.toString();
  } catch {
    return `${cleanBase}/carta`;
  }
}

function buildCartaOnlyReply(conv, reason = 'order_keyword', customConfig = null) {
  const cfg = customConfig || state.config || {};
  const isAudioOrLongReject = reason === 'audio_order_reject' || reason === 'long_text_order_reject';
  const defaultMsg =
    String(cfg.cartaOnlyMessage || '').trim() ||
    '¡Hola! Arma tu pedido rápido con fotos, precios y delivery en nuestra carta interactiva 👇';
  const bodyText = isAudioOrLongReject
    ? 'Para evitar errores en tu pedido, ármalo rápido aquí 👇'
    : defaultMsg;
  const ctaLabel = String(cfg.cartaOnlyButtonLabel || '🍕 Ver Carta y Pedir')
    .trim()
    .slice(0, 20);
  const cartaUrl = buildPersonalizedCartaUrl(conv, cfg.storefrontBaseUrl);
  return {
    text: bodyText,
    interactiveType: 'cta_url',
    ctaLabel: ctaLabel || 'Ver Carta y Pedir',
    ctaUrl: cartaUrl,
    footerText: 'Pedido rápido y sin errores',
    options: [],
    cartaOnlyMatched: true,
    cartaOnlyReason: reason,
  };
}

/**
 * Enrutador de costo $0 antes de invocar a Gemini: si orderMode === 'carta_only'
 * y el mensaje muestra intención de pedido, nota de voz o texto largo dictando pedido,
 * responde al instante (< 200 ms) con el botón cta_url a /carta.
 */
function tryZeroCostCartaOnlyRoute({ conv, userText, mediaType, isSticker, config, catalog }) {
  const cfg = config || state.config || {};
  if (cfg.orderMode !== 'carta_only') return null;
  const detection = detectOrderIntentZeroCost({
    userText,
    mediaType,
    isSticker,
    catalog: Array.isArray(catalog) ? catalog : state.catalog,
    rejectAudioOrLongText: cfg.cartaOnlyRejectAudioOrLongText !== false,
    longTextThreshold: cfg.cartaOnlyLongTextThreshold,
  });
  if (!detection.matched) return null;
  return {
    reply: buildCartaOnlyReply(conv, detection.reason, cfg),
    detection,
  };
}

/**
 * Motor unificado de evaluación de flujos publicados (Agente -> Flujos).
 * Usado de forma idéntica por WhatsApp real, Messenger/IG y el Simulador Unificado.
 */
function recordFlowMetric(flowId, event) {
  if (!flowId || !state || typeof state !== 'object') return;
  if (!state.flowMetrics || typeof state.flowMetrics !== 'object') {
    state.flowMetrics = {};
  }
  const key = String(flowId);
  const existing = state.flowMetrics[key] || {
    flowId: key,
    launches: 0,
    completions: 0,
    conversions: 0,
    handoffs: 0,
    lastTriggeredAt: undefined,
  };
  if (event === 'launch') existing.launches += 1;
  if (event === 'completion') existing.completions += 1;
  if (event === 'conversion') existing.conversions += 1;
  if (event === 'handoff') existing.handoffs += 1;
  existing.lastTriggeredAt = new Date().toISOString();
  state.flowMetrics[key] = existing;
}

function getFlowMetricsSnapshot() {
  const rawMetrics = state?.flowMetrics && typeof state.flowMetrics === 'object' ? state.flowMetrics : {};
  const activeCounts = {};
  const nowMs = Date.now();
  for (const conv of Object.values(state?.conversations || {})) {
    const sess = conv?.flowSession;
    if (!sess || !sess.flowId) continue;
    const exp = Date.parse(sess.expiresAt || '');
    if (Number.isFinite(exp) && exp > nowMs) {
      activeCounts[sess.flowId] = (activeCounts[sess.flowId] || 0) + 1;
    }
  }
  const allIds = new Set([...Object.keys(rawMetrics), ...Object.keys(activeCounts)]);
  const out = {};
  for (const id of allIds) {
    const base = rawMetrics[id] || {
      flowId: id,
      launches: 0,
      completions: 0,
      conversions: 0,
      handoffs: 0,
    };
    out[id] = {
      ...base,
      activeSessions: activeCounts[id] || 0,
    };
  }
  return out;
}

function evaluatePublishedAgentFlows({
  agentFlows,
  conv,
  userText,
  buttonId,
  config,
  mutateConv = true,
}) {
  const cfg = config || state.config || {};
  const flows = Array.isArray(agentFlows)
    ? agentFlows
    : Array.isArray(cfg.agentFlows)
      ? cfg.agentFlows
      : [];
  if (flows.length === 0) return null;

  const ch = (conv && conv.channel) || 'whatsapp';
  const textLower = String(userText || '').trim().toLowerCase();
  const btnId = String(buttonId || '').trim();
  const publishedFlows = flows.filter(
    (f) => f && !f.isDraft && (f.channel === 'all' || f.channel === ch)
  );
  if (publishedFlows.length === 0) return null;

  const parseKeywords = (f) =>
    String(f.keywords || '')
      .split(',')
      .map((k) => k.trim().toLowerCase())
      .filter(Boolean);

  const isNewSession = () => {
    const customerMsgs = Array.isArray(conv?.messages)
      ? conv.messages.filter((m) => m && m.sender === 'customer')
      : [];
    if (customerMsgs.length <= 1) return true;
    const prevMsg = customerMsgs[customerMsgs.length - 2];
    const prevTs = prevMsg?.timestamp ? Date.parse(prevMsg.timestamp) : 0;
    if (!Number.isFinite(prevTs) || prevTs <= 0) return false;
    const SIX_HOURS_MS = 6 * 60 * 60 * 1000;
    return Date.now() - prevTs > SIX_HOURS_MS;
  };

  let matchedFlow = null;
  let entryStep = null;

  // 1. Si el cliente tocó un botón o lista de un flujo publicado, ir directo al paso destino
  if (btnId.startsWith('flowbtn_') || btnId.startsWith('flowlist_')) {
    const isList = btnId.startsWith('flowlist_');
    const parts = btnId.split('_');
    const idxStr = parts.pop();
    const srcId = parts.slice(1).join('_');
    for (const f of publishedFlows) {
      if (!Array.isArray(f.steps)) continue;
      const stepMap = new Map(f.steps.map((s) => [s.id, s]));
      const srcStep = stepMap.get(srcId);
      if (srcStep) {
        matchedFlow = f;
        const btnUrlRaw = isList
          ? String(srcStep?.listUrls?.[idxStr] || '').trim()
          : String(srcStep?.buttonUrls?.[idxStr] || '').trim();
        if (btnUrlRaw) {
          const storeBase = String(cfg.storefrontBaseUrl || state.config?.storefrontBaseUrl || 'https://pizzakhalessi.com')
            .trim()
            .replace(/\/+$/, '');
          let resolvedUrl = btnUrlRaw;
          if (/^\{\{\s*(?:carta_url|link_carta)\s*\}\}$/i.test(btnUrlRaw)) {
            resolvedUrl = buildPersonalizedCartaUrl(conv, storeBase);
          } else if (/^\{\{\s*(?:link_tienda|tienda_url)\s*\}\}$/i.test(btnUrlRaw)) {
            resolvedUrl = buildPersonalizedStoreUrl(conv, storeBase);
          } else if (btnUrlRaw.startsWith('/')) {
            resolvedUrl = buildPersonalizedStoreUrl(conv, `${storeBase}${btnUrlRaw}`);
          } else if (!/^https?:\/\//i.test(btnUrlRaw) && /^[a-z0-9.-]+\.[a-z]{2,}/i.test(btnUrlRaw)) {
            resolvedUrl = `https://${btnUrlRaw}`;
          }
          resolvedUrl = resolveSafeCtaUrl(resolvedUrl, conv);
          const rawBtnLabel = isList
            ? srcStep?.listItems?.[Number(idxStr)]
            : srcStep?.buttons?.[Number(idxStr)];
          const btnLabel = String(rawBtnLabel || 'Abrir enlace').trim().slice(0, 20) || 'Abrir enlace';
          if (mutateConv) recordFlowMetric(f.id, 'completion');
          return {
            text: `Toca el botón de abajo para abrir *${btnLabel}* 👇`,
            interactiveType: 'cta_url',
            ctaLabel: btnLabel,
            ctaUrl: resolvedUrl,
            options: [],
            _matchedFlowId: f.id,
            _matchedFlowName: f.name,
          };
        }
        const targetId = isList ? srcStep?.listTargets?.[idxStr] : srcStep?.buttonTargets?.[idxStr];
        if (targetId && stepMap.has(targetId)) {
          entryStep = stepMap.get(targetId);
        }
        break;
      }
    }
  }

  // 1B. Si existe una sesión activa de flujo esperando respuesta de texto libre (wait_reply)
  if (!matchedFlow && conv && conv.flowSession && conv.flowSession.waitingFor === 'input') {
    const sess = conv.flowSession;
    const expMs = Date.parse(sess.expiresAt || '');
    if (Number.isFinite(expMs) && expMs > Date.now()) {
      const f = publishedFlows.find((pf) => pf.id === sess.flowId);
      if (f && Array.isArray(f.steps)) {
        const stepMap = new Map(f.steps.map((s) => [s.id, s]));
        const waitStep = stepMap.get(sess.stepId);
        if (waitStep && (waitStep.type === 'wait_reply' || waitStep.type === 'wait_input')) {
          if (mutateConv && waitStep.waitVariableName && userText) {
            sess.variables = {
              ...(sess.variables || {}),
              [waitStep.waitVariableName]: String(userText).trim(),
            };
          }
          const nextId = waitStep.onReplyNextStepId;
          if (nextId && stepMap.has(nextId)) {
            matchedFlow = f;
            entryStep = stepMap.get(nextId);
          } else if (mutateConv) {
            conv.flowSession = null;
          }
        }
      }
    } else if (mutateConv) {
      conv.flowSession = null;
    }
  }

  // 2. Coincidencia específica por palabras clave (sin tildes, límite de palabra y especificidad) o primer mensaje de sesión
  if (!matchedFlow) {
    const keywordMatches = [];
    for (const f of publishedFlows) {
      const kws = parseKeywords(f);
      if (f.trigger === 'keywords' && kws.length > 0) {
        const matchedKw = kws
          .filter((k) => matchesKeywordWholeWord(userText, k))
          .sort((a, b) => b.length - a.length)[0];
        if (matchedKw) {
          keywordMatches.push({ flow: f, specificity: matchedKw.length });
        }
      }
    }
    if (keywordMatches.length > 0) {
      keywordMatches.sort((a, b) => b.specificity - a.specificity);
      matchedFlow = keywordMatches[0].flow;
    } else {
      matchedFlow =
        publishedFlows.find((f) => {
          if (f.trigger === 'first_message') {
            if (isNewSession()) return true;
            const kws = parseKeywords(f);
            return kws.length > 0 && kws.some((k) => matchesKeywordWholeWord(userText, k));
          }
          return false;
        }) || null;
    }
  }

  // 3. Coincidencia general (any / fallback / keywords vacío)
  if (!matchedFlow) {
    matchedFlow =
      publishedFlows.find((f) => {
        if (f.trigger === 'any' || f.trigger === 'fallback') return true;
        if (f.trigger === 'keywords') {
          return parseKeywords(f).length === 0;
        }
        return false;
      }) || null;
  }

  if (!matchedFlow || !Array.isArray(matchedFlow.steps) || matchedFlow.steps.length === 0) {
    return null;
  }

  const stepById = new Map(matchedFlow.steps.map((s) => [s.id, s]));
  const storeBase = String(cfg.storefrontBaseUrl || state.config?.storefrontBaseUrl || 'https://pizzakhalessi.com')
    .trim()
    .replace(/\/+$/, '');

  const toBotReply = (st) => {
    if (st.type === 'typing') {
      return {
        _isTypingOnly: true,
        typingSeconds: Math.min(15, Math.max(1, Number(st.typingSeconds) || 3)),
      };
    }
    if (st.type === 'wait_reply' || st.type === 'wait_input') {
      const waitPrompt = String(st.body || '').trim();
      return {
        _isWaitReply: true,
        ...(waitPrompt ? { text: waitPrompt, interactiveType: 'text', options: [] } : { _isSilentAction: true }),
      };
    }
    if (st.type === 'condition') {
      const field = st.conditionField || 'has_tag';
      const val = String(st.conditionValue || '').trim().toLowerCase();
      let passed = false;
      if (conv && typeof conv === 'object') {
        if (field === 'has_tag') {
          passed = Array.isArray(conv.tags) && conv.tags.some((t) => String(t).trim().toLowerCase() === val);
        } else if (field === 'channel') {
          passed = String(conv.channel || 'whatsapp').toLowerCase() === val;
        } else if (field === 'has_active_order') {
          passed = Boolean(conv.linkedOrderNumber);
        } else if (field === 'is_registered') {
          passed = Boolean(conv.customerAccountId || conv.customerAccount);
        } else if (field === 'cart_not_empty') {
          passed = Array.isArray(conv.cart) && conv.cart.length > 0;
        }
      }
      return { _isSilentAction: true, _conditionPassed: passed };
    }
    if (st.type === 'assign_agent') {
      if (mutateConv && conv && typeof conv === 'object') {
        const mode = st.assignMode || 'round_robin';
        const agentName = String(st.assignAgentName || '').trim();
        if (!Array.isArray(conv.auditTrail)) conv.auditTrail = [];
        conv.auditTrail.push({
          id: `aud_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
          timestamp: new Date().toISOString(),
          actor: `Flujo: ${matchedFlow.name || matchedFlow.id}`,
          action: mode === 'specific' && agentName ? `Asignado a asesor: ${agentName}` : 'Asignado por Round Robin',
        });
        if (mode === 'specific' && agentName) {
          conv.assignedUserId = agentName;
        }
      }
      return { _isSilentAction: true, _assignedAgent: true };
    }
    if (st.type === 'crm_tag') {
      const tagValue = String(st.crmTag || '').trim();
      if (tagValue && mutateConv && conv && typeof conv === 'object') {
        if (!Array.isArray(conv.tags)) conv.tags = [];
        const exists = conv.tags.some((t) => String(t).trim().toLowerCase() === tagValue.toLowerCase());
        if (!exists) {
          conv.tags.push(tagValue);
          if (!Array.isArray(conv.auditTrail)) conv.auditTrail = [];
          conv.auditTrail.push({
            id: `aud_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
            timestamp: new Date().toISOString(),
            actor: `Flujo: ${matchedFlow.name || matchedFlow.id}`,
            action: `Etiqueta aplicada: ${tagValue}`,
          });
        }
      }
      return { _isSilentAction: true, crmTag: tagValue };
    }
    if (st.type === 'ai_agent') {
      return {
        useAiAgent: true,
        nodeInstruction: String(st.aiPrompt || st.body || '').trim(),
      };
    }
    if (st.type === 'handoff') {
      const handoffSummary = buildHandoffSummary({
        conv,
        reason: `Paso de flujo "${st.title || 'Derivación'}" (${matchedFlow.name || matchedFlow.id})`,
      });
      if (mutateConv) {
        applySmartHumanPause(conv);
        if (conv && typeof conv === 'object') {
          conv.lastHandoffSummary = handoffSummary;
          if (!Array.isArray(conv.auditTrail)) conv.auditTrail = [];
          conv.auditTrail.push({
            id: `aud_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
            timestamp: new Date().toISOString(),
            actor: `Flujo: ${matchedFlow.name || matchedFlow.id}`,
            action: 'Conversación derivada a asesor humano',
          });
        }
      }
      return {
        text: String(st.body || '').trim() || 'Te estamos transfiriendo con un asesor humano en este momento.',
        interactiveType: 'text',
        options: [],
        _handoffTriggered: true,
        _handoffSummary: handoffSummary,
      };
    }
    const baseText = String(st.body || st.title || '').trim();
    const validMediaTypes = new Set(['image', 'video', 'audio', 'document']);
    const stepMediaPatch =
      st.mediaUrl && String(st.mediaUrl).trim()
        ? {
            mediaType: validMediaTypes.has(st.mediaType) ? st.mediaType : 'image',
            mediaUrl: String(st.mediaUrl).trim(),
            ...(st.mediaFilename ? { mediaFilename: String(st.mediaFilename).trim() } : {}),
          }
        : {};

    if (st.type === 'media' && st.mediaUrl) {
      return {
        text: baseText,
        interactiveType: 'media',
        ...stepMediaPatch,
        options: [],
      };
    }
    if (st.type === 'cta_url' && st.ctaUrl) {
      const rawCtaUrl = String(st.ctaUrl).trim();
      let resolvedCtaUrl = rawCtaUrl;
      if (/^\{\{\s*(?:carta_url|link_carta)\s*\}\}$/i.test(rawCtaUrl)) {
        resolvedCtaUrl = buildPersonalizedCartaUrl(conv, storeBase);
      } else if (/^\{\{\s*(?:link_tienda|tienda_url)\s*\}\}$/i.test(rawCtaUrl)) {
        resolvedCtaUrl = buildPersonalizedStoreUrl(conv, storeBase);
      } else if (rawCtaUrl.startsWith('/')) {
        resolvedCtaUrl = buildPersonalizedStoreUrl(conv, `${storeBase}${rawCtaUrl}`);
      } else if (!/^https?:\/\//i.test(resolvedCtaUrl) && /^[a-z0-9.-]+\.[a-z]{2,}/i.test(resolvedCtaUrl)) {
        resolvedCtaUrl = `https://${resolvedCtaUrl}`;
      }
      resolvedCtaUrl = resolveSafeCtaUrl(resolvedCtaUrl, conv);
      return {
        text: stripLooseUrlsForCta(baseText, 'Toca el botón de abajo para continuar 👇'),
        interactiveType: 'cta_url',
        ctaLabel: String(st.ctaLabel || 'Abrir enlace').trim().slice(0, 20) || 'Abrir enlace',
        ctaUrl: resolvedCtaUrl,
        ...stepMediaPatch,
        options: [],
      };
    }
    if (st.type === 'buttons' && Array.isArray(st.buttons) && st.buttons.length > 0) {
      const cleanBtns = st.buttons.map((b) => String(b || '').trim()).filter(Boolean).slice(0, 3);
      if (cleanBtns.length > 0) {
        return {
          text: baseText || 'Selecciona una opción:',
          interactiveType: 'buttons',
          ...stepMediaPatch,
          options: cleanBtns.map((label, i) => ({
            id: `flowbtn_${st.id}_${i}`,
            label: label.slice(0, 20),
          })),
        };
      }
    }
    if (st.type === 'list' && Array.isArray(st.listItems) && st.listItems.length > 0) {
      const cleanItems = st.listItems.map((b) => String(b || '').trim()).filter(Boolean).slice(0, 10);
      if (cleanItems.length > 0) {
        return {
          text: baseText || 'Elige una opción:',
          interactiveType: 'list',
          listButtonText: String(st.listButtonText || 'Ver opciones').slice(0, 20),
          ...stepMediaPatch,
          options: cleanItems.map((label, i) => ({
            id: `flowlist_${st.id}_${i}`,
            label: label.slice(0, 24),
          })),
        };
      }
    }
    if (st.type === 'location') {
      const locText = [st.locationName, st.locationAddress].filter(Boolean).join(' — ');
      return { text: locText || baseText || '📍 Ubicación de nuestra tienda', interactiveType: 'text', options: [] };
    }
    return { text: baseText || '¡Hola!', interactiveType: 'text', options: [] };
  };

  if (!entryStep) {
    entryStep =
      (matchedFlow.startNextStepId && stepById.get(matchedFlow.startNextStepId)) ||
      matchedFlow.steps[0];
  }

  const queue = [];
  const visited = new Set();
  let cursor = entryStep;
  let pendingTypingSec = 0;
  while (cursor && !visited.has(cursor.id) && queue.length < 10) {
    visited.add(cursor.id);
    const built = toBotReply(cursor);
    if (built._isTypingOnly) {
      pendingTypingSec += built.typingSeconds;
    } else if (!built._isSilentAction) {
      if (pendingTypingSec > 0) {
        built._typingSeconds = pendingTypingSec;
        pendingTypingSec = 0;
      }
      built._matchedFlowId = matchedFlow.id;
      built._matchedFlowName = matchedFlow.name;
      queue.push(built);
    }
    if (
      cursor.type === 'buttons' ||
      cursor.type === 'list' ||
      cursor.type === 'wait_reply' ||
      cursor.type === 'wait_input' ||
      cursor.type === 'ai_agent' ||
      cursor.type === 'handoff'
    ) {
      break;
    }
    if (cursor.type === 'condition') {
      const branchTarget = built._conditionPassed ? cursor.conditionTrueStepId : cursor.conditionFalseStepId;
      cursor = branchTarget && stepById.has(branchTarget) ? stepById.get(branchTarget) : null;
    } else if (cursor.type === 'cta_url') {
      cursor = cursor.ctaNextStepId ? stepById.get(cursor.ctaNextStepId) : null;
    } else if (cursor.nextStepId && stepById.has(cursor.nextStepId)) {
      cursor = stepById.get(cursor.nextStepId);
    } else {
      const curIdx = matchedFlow.steps.findIndex((s) => s.id === cursor.id);
      cursor =
        curIdx >= 0 && curIdx + 1 < matchedFlow.steps.length && cursor.nextStepId === undefined
          ? matchedFlow.steps[curIdx + 1]
          : null;
    }
  }

  if (queue.length === 0) return null;
  const first = queue[0];
  if (queue.length > 1) {
    first._extraFlowReplies = queue.slice(1);
  }
  first._matchedFlowId = matchedFlow.id;
  first._matchedFlowName = matchedFlow.name;

  if (mutateConv && conv && typeof conv === 'object') {
    const nowIso = new Date().toISOString();
    const lastCursor = cursor || entryStep;
    const isHandoff = Boolean(queue.some((q) => q && q._handoffTriggered));
    const waitsForButton = lastCursor && (lastCursor.type === 'buttons' || lastCursor.type === 'list');
    const waitsForInput = lastCursor && (lastCursor.type === 'wait_reply' || lastCursor.type === 'wait_input');
    const isNewLaunch = !conv.flowSession || conv.flowSession.flowId !== matchedFlow.id;

    if (isNewLaunch) {
      recordFlowMetric(matchedFlow.id, 'launch');
    }
    if (isHandoff) {
      recordFlowMetric(matchedFlow.id, 'handoff');
      conv.flowSession = null;
    } else if (waitsForInput) {
      const timeoutMins = Math.max(1, Math.min(1440, Number(lastCursor.waitTimeoutMinutes ?? 15)));
      conv.flowSession = {
        flowId: matchedFlow.id,
        flowName: matchedFlow.name,
        stepId: lastCursor.id,
        stepTitle: lastCursor.title || 'Esperar Respuesta',
        waitingFor: 'input',
        expectedType: lastCursor.waitExpectedType || 'text',
        variables: conv.flowSession?.variables || {},
        startedAt: isNewLaunch ? nowIso : (conv.flowSession?.startedAt || nowIso),
        expiresAt: new Date(Date.now() + timeoutMins * 60_000).toISOString(),
      };
    } else if (waitsForButton) {
      conv.flowSession = {
        flowId: matchedFlow.id,
        flowName: matchedFlow.name,
        stepId: lastCursor.id,
        stepTitle: lastCursor.title || matchedFlow.name,
        waitingFor: 'button',
        startedAt: isNewLaunch ? nowIso : (conv.flowSession?.startedAt || nowIso),
        expiresAt: new Date(Date.now() + 30 * 60_000).toISOString(),
      };
    } else {
      recordFlowMetric(matchedFlow.id, 'completion');
      conv.flowSession = null;
    }
  }
  return first;
}

function applySmartHumanPause(conv, customMinutes = null) {
  if (!conv) return;
  conv.controlMode = 'human';
  const mins =
    customMinutes !== null && customMinutes !== undefined
      ? Number(customMinutes)
      : Number(state.config?.humanHandoffMinutes ?? 30);
  const nextUntil = buildSmartPauseUntil(mins);
  if (nextUntil) {
    conv.pausedUntil = nextUntil;
  } else {
    conv.pausedUntil = undefined;
  }
}

function checkAndAutoReactivateConversation(conv) {
  if (!conv) return false;
  const reactivateOnClose = state.config?.humanAutoReactivateOnClose !== false;
  const check = shouldAutoReactivateBot(conv, { reactivateOnClose });
  if (check.shouldReactivate) {
    conv.controlMode = 'bot';
    conv.pausedUntil = undefined;
    if (check.reason === 'chat_closed') {
      conv.isArchived = false;
      conv.isResolved = false;
    }
    return true;
  }
  return false;
}

function sweepExpiredHumanPauses() {
  let changed = false;
  const reactivateOnClose = state.config?.humanAutoReactivateOnClose !== false;
  for (const conv of Object.values(state.conversations || {})) {
    const check = shouldAutoReactivateBot(conv, { reactivateOnClose });
    if (check.shouldReactivate && check.reason === 'pause_expired') {
      conv.controlMode = 'bot';
      conv.pausedUntil = undefined;
      changed = true;
    }
  }
  if (changed) {
    persistState();
  }
}

function applySharedContactToConversation(conv, contactCard, rawText) {
  if (!conv) return null;
  let candidatePhone = '';
  if (contactCard && contactCard.phone) {
    candidatePhone = normalizePhone(contactCard.phone);
  } else if (conv.pendingStep === 'awaiting_contact_phone' && rawText) {
    const digits = String(rawText).replace(/\D/g, '');
    if (digits.length >= 7 && digits.length <= 15) {
      candidatePhone = normalizePhone(digits);
    }
  }
  if (!candidatePhone || !isValidE164Digits(candidatePhone)) return null;

  conv.sharedPhone = candidatePhone;
  if (
    contactCard &&
    contactCard.name &&
    contactCard.name !== 'Contacto compartido' &&
    (!conv.customerName || isWhatsAppUserId(conv.customerName) || conv.customerName.startsWith('+'))
  ) {
    conv.customerName = String(contactCard.name).trim();
  }
  // Auto-vincular con cuenta de cliente existente en el ERP si coincide el celular
  const last9 = candidatePhone.slice(-9);
  if (last9.length >= 9 && Array.isArray(state.customerAccounts)) {
    const matchedAcc = state.customerAccounts.find((a) => {
      const ad = String(a?.phone || '').replace(/\D/g, '');
      return ad.length >= 9 && ad.slice(-9) === last9;
    });
    if (matchedAcc) {
      conv.customerAccountId = matchedAcc.id;
      conv.customerAccount = {
        id: matchedAcc.id,
        fullName: matchedAcc.fullName,
        phone: matchedAcc.phone,
        dni: matchedAcc.dni,
        email: matchedAcc.email,
        points: matchedAcc.points,
      };
      if (matchedAcc.fullName) conv.customerName = matchedAcc.fullName;
    }
  }
  const wasWaiting = conv.pendingStep === 'awaiting_contact_phone';
  if (wasWaiting) {
    conv.pendingStep = null;
  }
  return { sharedPhone: candidatePhone, wasWaiting };
}

/**
 * Envoltura segura del flujo: si alguna rama del flujo lanza una excepción (dato corrupto en el
 * catálogo, nodo mal configurado, etc.) el cliente NUNCA se queda sin respuesta: se deriva a la IA
 * (si está activa) o se reenvía la bienvenida.
 */
function safeBuildBotReply(conv, userInput, buttonId) {
  try {
    const reply = buildBotReply(conv, userInput, buttonId);
    if (reply) return reply;
  } catch (err) {
    console.warn('[WhatsAppEngine] Error en flujo del bot, usando respaldo:', err && err.message);
    appendLog({
      direction: 'inbound',
      channelType: 'chatbot_flow',
      branchId: conv?.branchId || 'central',
      toPhone: conv?.customerPhone || '',
      summary: `Error interno del flujo (${(err && err.message) || 'desconocido'}). Se respondió con respaldo.`,
      status: 'failed',
      errorMessage: (err && err.message) || 'flow_error',
    });
  }
  conv.pendingStep = null;
  const aiCfg = (state.config && state.config.aiAgent) || {};
  if (aiCfg.enabled) {
    return { useAiAgent: true, nodeInstruction: '' };
  }
  try {
    return buildBotReply(conv, '', 'action:force_welcome');
  } catch {
    return {
      text: '¡Hola! Gracias por escribirnos 🍕 ¿En qué te podemos ayudar? Escribe *menú* para ver las opciones.',
      interactiveType: 'text',
      options: [],
    };
  }
}

function buildBotReply(conv, userInput, buttonId) {
  const cfg = state.config || {};
  const nodes = Array.isArray(cfg.flowNodes) ? cfg.flowNodes.filter((n) => n.enabled) : [];
  const rawText = String(userInput || '').trim();
  const lower = rawText.toLowerCase();
  const salesMode = cfg.salesMode || 'in_chat_order';
  const storeUrl = cfg.storefrontBaseUrl || 'https://tu-tienda.com';

  // 1. Selección de sucursal
  if (buttonId && buttonId.startsWith('branch:')) {
    const selectedBranchId = buttonId.slice('branch:'.length);
    const branch = state.branches.find((b) => b.id === selectedBranchId);
    conv.branchId = selectedBranchId;
    const modeLabel = conv.deliveryMode === 'pickup' ? 'Recojo en local' : 'Delivery';
    const personalizedUrl = buildPersonalizedStoreUrl(conv, storeUrl);
    return {
      text: `✅ Perfecto, te atenderemos desde *${branch ? branch.name : selectedBranchId}* (${modeLabel}).\n\nToca el botón de abajo para abrir nuestra *Tienda Online* con tu sucursal ya seleccionada, armar tu pedido con fotos y extras, y pagar con *Tarjeta o Yape/Plin* 🍕🔥.`,
      interactiveType: 'cta_url',
      ctaUrl: personalizedUrl,
      ctaLabel: '🍕 Abrir Tienda',
      options: [],
    };
  }

  // Helper: avanzar asistente de personalización de producto (tamaños → sub-opciones con lógica condicional y anidadas → extras)
  const formatCartItemLine = (i) => {
    const sz = i.size?.name ? ` (${i.size.name})` : '';
    const header = `• *${i.quantity}x ${i.productName}*${sz} — *S/ ${(Number(i.unitPrice || 0) * Number(i.quantity || 1)).toFixed(2)}*`;
    const groupedMap = new Map();
    const includedList = [];
    const additionalList = [];
    if (Array.isArray(i.subOptions)) {
      for (const so of i.subOptions) {
        const qty = Math.max(1, Number(so.quantity) || 1);
        const priceDelta = Number(so.priceDelta || 0);
        const baseName = String(so.baseChoiceName || so.choiceName || '')
          .replace(/\s*\(x\d+\)\s*/gi, ' ')
          .replace(/\s+/g, ' ')
          .trim();
        if (so.isIncluded) {
          const incQty = Math.max(1, Number(so.includedQuantity) || (priceDelta === 0 ? qty : 1));
          includedList.push(incQty > 1 ? `${incQty}x ${baseName}` : baseName);
          const extraQty = Math.max(0, qty - incQty);
          if (extraQty > 0) additionalList.push({ label: baseName, quantity: extraQty, price: priceDelta });
          else if (priceDelta > 0) additionalList.push({ label: baseName, quantity: 1, price: priceDelta });
          continue;
        }
        if (!so.isRequiredGroup && priceDelta > 0) {
          additionalList.push({ label: baseName, quantity: qty, price: priceDelta });
          continue;
        }
        const groupName = String(so.groupName || 'Opción').replace(/:+\s*$/, '').trim() || 'Opción';
        const gKey = groupName.toLowerCase();
        if (!groupedMap.has(gKey)) groupedMap.set(gKey, { groupName, items: [] });
        groupedMap.get(gKey).items.push({ label: String(so.choiceName || '').trim(), priceDelta });
      }
    }
    if (Array.isArray(i.extras)) {
      for (const ex of i.extras) {
        const qty = Math.max(1, Number(ex.quantity) || 1);
        const unitPrice = Number(ex.price ?? ex.unitPrice ?? 0);
        if (ex.isIncluded) {
          const incQty = Math.max(1, Number(ex.includedQuantity) || 1);
          includedList.push(incQty > 1 ? `${incQty}x ${ex.name}` : ex.name);
          const extraQty = Math.max(0, qty - incQty);
          if (extraQty > 0) additionalList.push({ label: ex.name, quantity: extraQty, price: unitPrice * extraQty });
          continue;
        }
        additionalList.push({ label: ex.name, quantity: qty, price: unitPrice * qty });
      }
    }
    const detailLines = [];
    for (const g of groupedMap.values()) {
      const vals = g.items
        .map((x) => (x.priceDelta > 0 ? `${x.label} (+S/ ${x.priceDelta.toFixed(2)})` : x.label))
        .join(' · ');
      detailLines.push(`   ${g.groupName}: ${vals}`);
    }
    if (includedList.length > 0) detailLines.push(`   Incluye: ${includedList.join(' + ')}`);
    if (additionalList.length > 0) {
      detailLines.push('   Adicionales:');
      for (const add of additionalList) {
        const qPref = add.quantity > 1 ? `${add.quantity}x ` : '';
        const pSuf = add.price > 0 ? ` (+S/ ${add.price.toFixed(2)})` : '';
        detailLines.push(`   + ${qPref}${add.label}${pSuf}`);
      }
    }
    return detailLines.length > 0 ? `${header}\n${detailLines.join('\n')}` : header;
  };

  const advanceProductCustomization = (prod) => {
    const cust = conv.pendingCustomization;
    if (!cust || !prod) return null;

    // 1. Tamaños (si el producto tiene >1 tamaño habilitado)
    const sizes = Array.isArray(prod.sizes) ? prod.sizes : [];
    if (prod.hasSizes && sizes.length > 1 && !cust.size) {
      return {
        text: `🍕 *${prod.name}*\nPaso 1: Elige el *tamaño* que prefieres:`,
        interactiveType: 'list',
        options: sizes.slice(0, 9).map((s) => ({
          id: `pick_size:${s.id}`,
          label: String(s.name || s.label || 'Tamaño').slice(0, 24),
          description: `S/ ${Number(s.price || 0).toFixed(2)}${s.slices > 0 ? ` · ${s.slices} porciones` : ''}`,
        })),
      };
    }
    if (!cust.size && prod.hasSizes && sizes.length === 1) {
      cust.size = sizes[0];
    }

    // 2. Sub-opción anidada pendiente (nestedChoices)
    if (cust.pendingNested && Array.isArray(cust.pendingNested.choices) && cust.pendingNested.choices.length > 0) {
      return {
        text: `✨ *${prod.name}* — Detalle de *${cust.pendingNested.parentChoiceName}*:\nElige una opción:`,
        interactiveType: 'list',
        options: cust.pendingNested.choices.slice(0, 9).map((nc) => ({
          id: `pick_nested:${nc.id}`,
          label: String(nc.name || 'Opción').slice(0, 24),
          description: Number(nc.priceDelta || 0) > 0 ? `+ S/ ${Number(nc.priceDelta).toFixed(2)}` : 'Incluido',
        })),
      };
    }

    // 3. Grupos de sub-opciones (respetando conditionOptionId y required)
    const groups = Array.isArray(prod.subOptions) ? prod.subOptions : [];
    const selectedChoiceIds = new Set(
      (cust.subOptions || []).map((s) => s.choiceId).filter(Boolean)
    );
    while (cust.subGroupIndex < groups.length) {
      const grp = groups[cust.subGroupIndex];
      const condId = String(grp?.conditionOptionId || '').trim();
      if (condId && !selectedChoiceIds.has(condId)) {
        // Condición no cumplida → saltar este grupo automáticamente
        cust.subGroupIndex += 1;
        continue;
      }
      const choices = Array.isArray(grp?.choices) ? grp.choices : [];
      if (choices.length === 0) {
        cust.subGroupIndex += 1;
        continue;
      }
      const opts = choices.slice(0, grp.required ? 9 : 8).map((ch) => ({
        id: `pick_sub:${cust.subGroupIndex}:${ch.id}`,
        label: String(ch.name || 'Opción').slice(0, 24),
        description:
          Number(ch.priceDelta || 0) > 0
            ? `+ S/ ${Number(ch.priceDelta).toFixed(2)}${ch.description ? ` · ${ch.description}` : ''}`.slice(0, 72)
            : (ch.description || 'Incluido').slice(0, 72),
      }));
      if (!grp.required) {
        opts.push({
          id: `skip_sub:${cust.subGroupIndex}`,
          label: 'Omitir / Ninguno',
          description: 'Continuar sin elegir en este grupo',
        });
      }
      return {
        text: `🛠️ *${prod.name}*\nElige *${grp.name}*${grp.required ? ' *(Obligatorio)*' : ' *(Opcional)*'}:`,
        interactiveType: 'list',
        options: opts,
      };
    }

    // 4. Extras / Complementos
    const extras = Array.isArray(prod.extras) ? prod.extras : [];
    const chosenExtraIds = new Set((cust.extras || []).map((e) => e.id));
    const remainingExtras = extras.filter((e) => !chosenExtraIds.has(e.id));
    if (!cust.extrasAsked && remainingExtras.length > 0) {
      const chosenNote =
        cust.extras.length > 0
          ? `\n*Extras agregados:* ${cust.extras.map((e) => e.name).join(', ')}`
          : '';
      return {
        text: `➕ *${prod.name}*${chosenNote}\n¿Deseas agregar algún *extra o complemento*?`,
        interactiveType: 'list',
        options: [
          {
            id: 'action:finish_extras',
            label: cust.extras.length > 0 ? '✅ Listo, agregar al carrito' : '✅ Sin extras, agregar',
            description: 'Finalizar personalización y sumar al carrito',
          },
          ...remainingExtras.slice(0, 8).map((ex) => ({
            id: `pick_extra:${ex.id}`,
            label: String(ex.name || 'Extra').slice(0, 24),
            description: `+ S/ ${Number(ex.price || 0).toFixed(2)}`,
          })),
        ],
      };
    }

    // 5. Finalizar y agregar al carrito con precio exacto + opciones + extras
    const basePrice = Number(cust.size?.price ?? prod.basePrice ?? prod.price ?? 0);
    const subDelta = (cust.subOptions || []).reduce((sum, s) => sum + Number(s.priceDelta || 0), 0);
    const extraDelta = (cust.extras || []).reduce((sum, e) => sum + Number(e.price || 0), 0);
    const unitPrice = Math.max(0, Math.round((basePrice + subDelta + extraDelta) * 100) / 100);

    if (!Array.isArray(conv.cart)) conv.cart = [];
    conv.cart.push({
      productId: prod.id,
      productName: prod.name,
      unitPrice,
      quantity: 1,
      ...(cust.size ? { size: cust.size } : {}),
      subOptions: cust.subOptions || [],
      extras: cust.extras || [],
    });
    conv.pendingCustomization = null;

    const total = conv.cart.reduce((sum, i) => sum + i.unitPrice * i.quantity, 0);
    const summary = conv.cart.map(formatCartItemLine).join('\n');
    return {
      text: `✅ Agregado *${prod.name}*.\n\n*Tu carrito actual:*\n${summary}\n\n*Total estimado:* S/ ${total.toFixed(2)}`,
      interactiveType: 'buttons',
      options: [
        { id: 'action:confirm_cart', label: 'Confirmar pedido' },
        { id: 'node:order_catalog', label: 'Agregar más' },
        { id: 'action:clear_cart', label: 'Vaciar carrito' },
      ],
    };
  };

  // 2. Agregar producto al carrito (inicia wizard de tamaños, sub-opciones y extras si el producto los tiene)
  if (buttonId && buttonId.startsWith('add_prod:')) {
    const prodId = buttonId.slice('add_prod:'.length);
    const prod = state.catalog.find((p) => p.id === prodId);
    if (prod) {
      conv.pendingCustomization = {
        productId: prod.id,
        size: null,
        subOptions: [],
        extras: [],
        subGroupIndex: 0,
        pendingNested: null,
        extrasAsked: false,
      };
      return advanceProductCustomization(prod);
    }
  }

  if (buttonId && buttonId.startsWith('pick_size:') && conv.pendingCustomization) {
    const sizeId = buttonId.slice('pick_size:'.length);
    const prod = state.catalog.find((p) => p.id === conv.pendingCustomization.productId);
    if (prod) {
      const sz = (prod.sizes || []).find((s) => s.id === sizeId);
      if (sz) conv.pendingCustomization.size = sz;
      return advanceProductCustomization(prod);
    }
  }

  if (buttonId && buttonId.startsWith('pick_sub:') && conv.pendingCustomization) {
    const parts = buttonId.split(':');
    const grpIdx = Number(parts[1]);
    const choiceId = parts.slice(2).join(':');
    const prod = state.catalog.find((p) => p.id === conv.pendingCustomization.productId);
    if (prod && Array.isArray(prod.subOptions) && prod.subOptions[grpIdx]) {
      const grp = prod.subOptions[grpIdx];
      const ch = (grp.choices || []).find((c) => c.id === choiceId);
      if (ch) {
        conv.pendingCustomization.subOptions.push({
          groupId: grp.id,
          groupName: grp.name,
          choiceId: ch.id,
          choiceName: ch.name,
          priceDelta: Number(ch.priceDelta || 0),
        });
        if (Array.isArray(ch.nestedChoices) && ch.nestedChoices.length > 0) {
          conv.pendingCustomization.pendingNested = {
            groupId: grp.id,
            groupName: grp.name,
            parentChoiceName: ch.name,
            choices: ch.nestedChoices,
          };
        }
      }
      conv.pendingCustomization.subGroupIndex = grpIdx + 1;
      return advanceProductCustomization(prod);
    }
  }

  if (buttonId && buttonId.startsWith('pick_nested:') && conv.pendingCustomization?.pendingNested) {
    const nestedId = buttonId.slice('pick_nested:'.length);
    const prod = state.catalog.find((p) => p.id === conv.pendingCustomization.productId);
    const pn = conv.pendingCustomization.pendingNested;
    const nc = (pn.choices || []).find((c) => c.id === nestedId);
    if (nc) {
      conv.pendingCustomization.subOptions.push({
        groupId: pn.groupId,
        groupName: `${pn.groupName} (${pn.parentChoiceName})`,
        choiceId: nc.id,
        choiceName: nc.name,
        priceDelta: Number(nc.priceDelta || 0),
      });
    }
    conv.pendingCustomization.pendingNested = null;
    if (prod) return advanceProductCustomization(prod);
  }

  if (buttonId && buttonId.startsWith('skip_sub:') && conv.pendingCustomization) {
    const grpIdx = Number(buttonId.slice('skip_sub:'.length));
    const prod = state.catalog.find((p) => p.id === conv.pendingCustomization.productId);
    conv.pendingCustomization.subGroupIndex = grpIdx + 1;
    if (prod) return advanceProductCustomization(prod);
  }

  if (buttonId && buttonId.startsWith('pick_extra:') && conv.pendingCustomization) {
    const extraId = buttonId.slice('pick_extra:'.length);
    const prod = state.catalog.find((p) => p.id === conv.pendingCustomization.productId);
    if (prod) {
      const ex = (prod.extras || []).find((e) => e.id === extraId);
      if (ex && !conv.pendingCustomization.extras.some((e) => e.id === ex.id)) {
        conv.pendingCustomization.extras.push({
          id: ex.id,
          name: ex.name,
          price: Number(ex.price || 0),
          category: ex.category || 'toppings',
        });
      }
      return advanceProductCustomization(prod);
    }
  }

  if (buttonId === 'action:finish_extras' && conv.pendingCustomization) {
    const prod = state.catalog.find((p) => p.id === conv.pendingCustomization.productId);
    conv.pendingCustomization.extrasAsked = true;
    if (prod) return advanceProductCustomization(prod);
  }

  if (buttonId === 'action:clear_cart') {
    conv.cart = [];
    conv.pendingCustomization = null;
    conv.pendingStep = null;
    return {
      text: 'Listo, hemos vaciado tu carrito. ¿Deseas volver al menú principal?',
      interactiveType: 'buttons',
      options: [
        { id: 'node:welcome', label: 'Menú principal' },
        { id: 'node:order_catalog', label: 'Ver catálogo' },
      ],
    };
  }

  if (buttonId === 'action:confirm_cart') {
    const cartSnapshot = Array.isArray(conv.cart) ? conv.cart : [];
    const subTotal = cartSnapshot.reduce((sum, i) => sum + i.unitPrice * i.quantity, 0);
    const assignedBranch = state.branches.find((b) => b.id === conv.branchId) || state.branches[0];
    const isPickupMode = conv.deliveryMode === 'pickup';
    const knownAddress = isPickupMode
      ? `Recojo en tienda — ${assignedBranch ? assignedBranch.name : 'Local principal'}`
      : conv.deliveryAddress || '';

    if (knownAddress) {
      const fee = isPickupMode ? 0 : Number(conv.deliveryFee || 0);
      const grandTotal = subTotal + fee;
      const summary = cartSnapshot.map(formatCartItemLine).join('\n');
      return {
        text: `📋 *Resumen de tu pedido:*\n${summary}\n\n🏪 *Sucursal:* ${assignedBranch ? assignedBranch.name : 'Principal'}\n📍 *Entrega:* ${knownAddress}${fee > 0 ? `\n🛵 *Delivery:* S/ ${fee.toFixed(2)}` : ''}\n💰 *Total:* S/ ${grandTotal.toFixed(2)}\n\n¿Confirmamos tu pedido ahora?`,
        interactiveType: 'buttons',
        options: [
          { id: 'action:finalize_order', label: '✅ Confirmar pedido' },
          { id: 'action:change_address', label: '✏️ Cambiar dirección' },
          { id: 'node:order_catalog', label: 'Agregar más' },
        ],
      };
    }

    conv.pendingStep = 'awaiting_address';
    return {
      text: 'Excelente. Por favor envíame tu *dirección de entrega y referencia* o comparte tu *ubicación GPS* (o escribe *"Recojo en tienda"*).',
      interactiveType: 'text',
      options: [],
    };
  }

  if (buttonId === 'action:change_address') {
    conv.deliveryMode = 'delivery';
    conv.deliveryAddress = '';
    conv.pendingStep = 'awaiting_address';
    return {
      text: '📍 Envíame tu nueva *ubicación GPS* (clip 📎 → Ubicación) o escribe tu *dirección exacta y referencia* (o *"Recojo en tienda"*):',
      interactiveType: 'text',
      options: [],
    };
  }

  if (
    (buttonId === 'action:finalize_order' ||
      (conv.pendingStep === 'awaiting_address' &&
        userInput &&
        // No tomar preguntas o saludos como si fueran la dirección de entrega
        !/\?|^(hola|buenas|buenos|menu|menú|cancelar|salir|inicio)\b/i.test(lower))) &&
    Array.isArray(conv.cart) &&
    conv.cart.length > 0
  ) {
    conv.pendingStep = null;
    const cartSnapshot = [...conv.cart];
    const assignedBranch = state.branches.find((b) => b.id === conv.branchId) || state.branches[0];
    const isPickup =
      buttonId === 'action:finalize_order'
        ? conv.deliveryMode === 'pickup'
        : lower.includes('recojo');
    const finalAddress =
      buttonId === 'action:finalize_order'
        ? isPickup
          ? `Recojo en tienda — ${assignedBranch ? assignedBranch.name : 'Local principal'}`
          : conv.deliveryAddress || 'Dirección GPS registrada'
        : userInput;
    const subtotal = cartSnapshot.reduce((sum, i) => sum + i.unitPrice * i.quantity, 0);
    const deliveryFee = isPickup ? 0 : Number(conv.deliveryFee || 0);
    const total = subtotal + deliveryFee;
    const orderCode = `WA-${String(Date.now()).slice(-4)}`;
    conv.linkedOrderNumber = orderCode;
    const summary = cartSnapshot.map(formatCartItemLine).join('\n');
    const orderId = `ord_wa_${Date.now()}`;
    const cleanStoreOrigin = String(storeUrl || '').replace(/\/+$/, '');
    const paymentUrl = cleanStoreOrigin ? `${cleanStoreOrigin}/pagar/${encodeURIComponent(orderId)}` : '';
    const nowOrderIso = new Date().toISOString();
    const currentTags = Array.isArray(conv.tags) ? conv.tags : [];
    if (!currentTags.includes('Pendiente Pago')) {
      conv.tags = [...currentTags, 'Pendiente Pago'];
    }
    const createdOrder = {
      id: orderId,
      orderNumber: orderCode,
      tenantId: conv.branchId || (assignedBranch && assignedBranch.id) || 'tenant-1',
      channel: isPickup ? 'pos-takeaway' : 'online',
      status: 'pendiente',
      paymentStatus: 'pendiente',
      paymentMethod: 'culqi',
      paymentLink: paymentUrl,
      customerName: conv.customerName || `+${conv.customerPhone}`,
      customerPhone: conv.customerPhone || '',
      deliveryAddress: finalAddress,
      deliveryReference: 'Pedido tomado por Bot WhatsApp (Octuvia)',
      subtotal,
      deliveryFee,
      total,
      estimatedMinutes: 30,
      createdAt: nowOrderIso,
      updatedAt: nowOrderIso,
      items: cartSnapshot.map((i, idx) => ({
        itemId: `wa_item_${Date.now()}_${idx}`,
        productId: i.productId,
        productName: i.productName,
        ...(i.size ? { size: i.size } : {}),
        subOptions: Array.isArray(i.subOptions) ? i.subOptions : [],
        extras: Array.isArray(i.extras) ? i.extras : [],
        unitPrice: Number(i.unitPrice || 0),
        quantity: Number(i.quantity || 1),
        totalPrice: Number(i.unitPrice || 0) * Number(i.quantity || 1),
      })),
    };
    conv.cart = [];
    const paymentBlock = paymentUrl
      ? `\n\n💳 *Paga aquí de forma segura (Tarjeta o Yape/Plin con Culqi):*\n${paymentUrl}\n\nApenas recibamos tu pago, te confirmaremos automáticamente por este chat y tu pedido pasará a cocina 🍕🔥.`
      : '\n\nTe avisaremos por este mismo chat cada cambio de estado de tu pedido.';
    return {
      text: `🧾 *¡Pedido generado #${orderCode}!*\n\n${summary}\n🏪 *Sucursal:* ${assignedBranch ? assignedBranch.name : 'Principal'}\n📍 *Entrega:* ${finalAddress}${deliveryFee > 0 ? `\n🛵 *Delivery:* S/ ${deliveryFee.toFixed(2)}` : ''}\n💰 *Total a pagar:* S/ ${total.toFixed(2)}${paymentBlock}`,
      interactiveType: 'buttons',
      createdOrder,
      options: [
        { id: 'node:order_status', label: 'Ver estado' },
        { id: 'node:handoff', label: 'Hablar con asesor' },
        { id: 'node:welcome', label: 'Menú principal' },
      ],
    };
  }

  // Helper: formatear estado real de un pedido (respetando pendiente de pago)
  const formatOrderStatusLine = (o) => {
    const cleanNum = String(o.orderNumber || o.id || '').replace(/^#+/, '');
    const isUnpaid =
      o.paymentStatus === 'pendiente' &&
      (o.status === 'pendiente' || o.paymentMethod === 'culqi' || String(o.id || '').startsWith('ord_wa_'));
    const statusLabels = {
      pendiente: '⏳ Pendiente de pago',
      recibido: '📥 Recibido (en cola de cocina)',
      en_cocina: '👨‍🍳 En preparación (Cocina)',
      en_horno: '🔥 En el horno',
      listo: '✅ Listo para despacho / recojo',
      en_ruta: '🛵 En camino hacia tu dirección',
      entregado: '🎉 Entregado',
      cancelado: '❌ Cancelado',
    };
    const label = isUnpaid
      ? '⏳ Pendiente de pago'
      : statusLabels[String(o.status || 'recibido')] || String(o.status || 'recibido').replace(/_/g, ' ').toUpperCase();
    const cleanOrigin = String(storeUrl || '').replace(/\/+$/, '');
    const payUrl = isUnpaid
      ? o.paymentLink || (cleanOrigin && o.id ? `${cleanOrigin}/pagar/${encodeURIComponent(o.id)}` : '')
      : '';
    return `• *#${cleanNum}* — ${label}\n  💰 Total: S/ ${Number(o.total || 0).toFixed(2)}${payUrl ? `\n  💳 *Link de pago:* ${payUrl}` : ''}`;
  };

  const findCustomerOrders = () => {
    const myPhone = normalizePhone(conv.customerPhone);
    const myIsBsuid = isWhatsAppUserId(myPhone);
    const myLast9 = !myIsBsuid && myPhone.length >= 7 ? myPhone.slice(-9) : '';
    const sharedPhoneNorm = normalizePhone(conv.sharedPhone || '');
    const sharedLast9 = !isWhatsAppUserId(sharedPhoneNorm) && sharedPhoneNorm.length >= 7 ? sharedPhoneNorm.slice(-9) : '';
    const accPhone = normalizePhone(conv.customerAccount?.phone || '');
    const accLast9 = !isWhatsAppUserId(accPhone) && accPhone.length >= 7 ? accPhone.slice(-9) : '';
    const linked = String(conv.linkedOrderNumber || '').replace(/^#+/, '');
    const allMatches = (Array.isArray(state.orders) ? state.orders : []).filter((o) => {
      if (!o) return false;
      const oPhone = normalizePhone(o.customerPhone);
      const oNum = String(o.orderNumber || '').replace(/^#+/, '');
      if (linked && oNum && oNum === linked) return true;
      if (myPhone && oPhone && oPhone === myPhone) return true;
      if (myLast9 && oPhone && !isWhatsAppUserId(oPhone) && oPhone.slice(-9) === myLast9) return true;
      if (sharedLast9 && oPhone && !isWhatsAppUserId(oPhone) && oPhone.slice(-9) === sharedLast9) return true;
      if (accLast9 && oPhone && !isWhatsAppUserId(oPhone) && oPhone.slice(-9) === accLast9) return true;
      return false;
    });
    const active = allMatches.filter((o) => !['entregado', 'cancelado'].includes(String(o.status || '').toLowerCase()));
    return active.length > 0 ? active.slice(0, 3) : allMatches.slice(0, 2);
  };

  const findActivePaidOrders = () => {
    const matches = findCustomerOrders();
    return matches.filter((o) => {
      const st = String(o.status || '').toLowerCase();
      if (['entregado', 'cancelado'].includes(st)) return false;
      const ps = String(o.paymentStatus || '').toLowerCase();
      const isPaid = ['pagado', 'paid', 'confirmado', 'approved'].includes(ps);
      const isInProgressPaid =
        ['recibido', 'en_cocina', 'en_horno', 'listo', 'en_ruta'].includes(st) && ps !== 'pendiente';
      return isPaid || isInProgressPaid;
    });
  };

  // 2d. Resumen de pedido confirmado enviado desde la Carta WebView (/carta) o Tienda Virtual
  const isIncomingConfirmedOrderSummary =
    (lower.includes('pedido confirmado') && (lower.includes('detalle del pedido') || lower.includes('total a pagar') || lower.includes('total:'))) ||
    (lower.includes('detalle del pedido') && lower.includes('total a pagar'));

  if (isIncomingConfirmedOrderSummary) {
    conv.pendingStep = null;
    const numMatch = rawText.match(/#([A-Z0-9-]{2,20})/i);
    const extractedOrderNum = numMatch ? numMatch[1].trim() : '';
    if (extractedOrderNum) {
      conv.linkedOrderNumber = extractedOrderNum;
    }
    const expectsPaymentProof =
      lower.includes('envio de captura') ||
      lower.includes('envío de captura') ||
      lower.includes('adjunta aqui tu captura') ||
      lower.includes('adjunta aquí tu captura');

    const orderLabel = extractedOrderNum ? ` *#${extractedOrderNum}*` : '';
    const replyText = expectsPaymentProof
      ? `✅ *¡Recibimos tu pedido${orderLabel}!*\n\nQuedamos atentos a tu captura de pago por este mismo chat para validar y empezar a prepararlo de inmediato. 🙌`
      : `✅ *¡Recibimos tu pedido${orderLabel}!*\n\nTu comanda ya fue registrada en nuestra sede. Te avisaremos por este mismo chat cada avance de tu pedido. 🙌`;

    return {
      text: replyText,
      interactiveType: 'buttons',
      options: [
        { id: 'node:welcome', label: 'Menú principal' },
        { id: 'node:handoff', label: 'Hablar con asesor' },
      ],
    };
  }

  // 3. Consulta de estado de pedido (solo cuando el cliente pide consulta o escribe un código corto de pedido, nunca en mensajes largos con #)
  const isShortOrderCodeLookup =
    /^#?[a-z]{0,4}[- ]?\d{2,8}$/i.test(lower.trim()) ||
    /^ped[- ]?\d+/i.test(lower.trim()) ||
    (lower.length <= 40 && /#[a-z]{0,4}[- ]?\d{2,8}/i.test(lower));

  if (conv.pendingStep === 'awaiting_order_lookup' || isShortOrderCodeLookup) {
    conv.pendingStep = null;
    const digits = lower.replace(/\D/g, '');
    const myPhone = normalizePhone(conv.customerPhone);
    const myLast9 = myPhone.slice(-9);
    const matched = (Array.isArray(state.orders) ? state.orders : []).find((o) => {
      const oNum = String(o.orderNumber || '').replace(/\D/g, '');
      const oPhone = normalizePhone(o.customerPhone);
      return (digits && oNum && oNum.endsWith(digits)) || (myLast9.length >= 7 && oPhone && oPhone.slice(-9) === myLast9);
    });
    if (matched) {
      return {
        text: `📦 *Estado de tu pedido:*\n\n${formatOrderStatusLine(matched)}`,
        interactiveType: 'buttons',
        options: [
          { id: 'node:welcome', label: 'Menú principal' },
          { id: 'node:handoff', label: 'Hablar con asesor' },
        ],
      };
    }
    return {
      text: 'No encontré un pedido activo con ese número. Escribe el número de pedido (ej. 1024) o solicita hablar con un asesor.',
      interactiveType: 'buttons',
      options: [
        { id: 'node:handoff', label: 'Hablar con asesor' },
        { id: 'node:welcome', label: 'Menú principal' },
      ],
    };
  }

  const brandName =
    String(state.brandName || (state.branches[0] && state.branches[0].name) || 'Nuestra Tienda').trim();
  const customerFirstName = String(conv.customerName || 'Cliente').trim();
  const interpolateNodeText = (raw) =>
    String(raw || '')
      .replace(/\{\{marca\}\}/gi, brandName)
      .replace(/\{\{cliente\}\}/gi, customerFirstName)
      .replace(/\{\{link_tienda\}\}/gi, storeUrl);

  // 3b. Si el cliente estaba en el paso de enviar ubicación GPS pero escribió su dirección en texto
  if (conv.pendingStep === 'awaiting_gps_for_branch' && !buttonId && rawText) {
    const isMenuReset = /^(hola|buenas|inicio|menu|menú|salir|cancelar)$/i.test(lower);
    if (!isMenuReset && rawText.length >= 4) {
      conv.deliveryAddress = rawText;
      conv.pendingStep = null;
      return {
        text: `📍 *Dirección registrada:* ${rawText}\n\nAhora elige la *sucursal más cercana* o pasa directo a nuestra carta:`,
        interactiveType: 'buttons',
        options: [
          { id: 'node:branch_select', label: '🏪 Elegir sucursal' },
          { id: 'node:order_catalog', label: '🍕 Ver Carta y Pedir' },
          { id: 'node:handoff', label: 'Hablar con asesor' },
        ],
      };
    }
  }

  // 4. Navegación por nodo explícito, inicio de conversación, cualquier mensaje o palabras clave
  const welcomeNode = nodes.find((n) => n.type === 'welcome') || nodes[0] || null;
  const welcomeTriggerMode = welcomeNode?.triggerMode || 'keywords';

  // Condicional BSUID (@usuario): si el cliente escribe con nombre de usuario (sin número telefónico)
  // y aún no ha compartido su celular, solicitarlo primero con el botón nativo "Compartir info. de contacto".
  const hasRealPhone = Boolean(
    !isWhatsAppUserId(conv.customerPhone) ||
      isValidE164Digits(normalizePhone(conv.sharedPhone || '')) ||
      isValidE164Digits(normalizePhone(conv.customerAccount?.phone || ''))
  );
  const shouldRequestContactPhone = welcomeNode?.requestContactPhoneForBsuid === true;
  if (shouldRequestContactPhone && !hasRealPhone) {
    conv.pendingStep = 'awaiting_contact_phone';
    const defaultReqMsg =
      'Para continuar, necesitamos tu número celular. 📱\n\nSelecciona *"Compartir info. de contacto"* y luego *"Enviar"* para poder atender tu pedido y avisarte su estado.';
    return {
      text: interpolateNodeText(welcomeNode?.requestContactMessage || defaultReqMsg),
      interactiveType: 'request_contact_info',
      options: [],
    };
  }
  const hasRecentBotReply = (() => {
    const cutoff = Date.now() - 24 * 60 * 60 * 1000;
    if (conv.lastBotWelcomeAt && Date.parse(conv.lastBotWelcomeAt) >= cutoff) return true;
    const msgs = Array.isArray(conv.messages) ? conv.messages : [];
    return msgs.some((m) => m && m.sender === 'bot' && m.timestamp && Date.parse(m.timestamp) >= cutoff);
  })();

  const hasVeryRecentBotReply = (() => {
    const cutoff = Date.now() - 30 * 60 * 1000;
    if (conv.lastBotWelcomeAt && Date.parse(conv.lastBotWelcomeAt) >= cutoff) return true;
    const msgs = Array.isArray(conv.messages) ? conv.messages : [];
    return msgs.some((m) => m && m.sender === 'bot' && m.timestamp && Date.parse(m.timestamp) >= cutoff);
  })();

  const aiCfg = cfg.aiAgent || {};
  const aiRoutingActive = Boolean(aiCfg.enabled && aiCfg.fallbackWhenNoFlowMatch);

  let targetNode = null;
  const forceWelcome = buttonId === 'action:force_welcome';
  if (forceWelcome) {
    targetNode = welcomeNode;
  } else if (buttonId && buttonId.startsWith('node:')) {
    const nodeId = buttonId.slice('node:'.length);
    targetNode = nodes.find((n) => n.id === nodeId || n.type === nodeId);
  }

  if (!targetNode && !buttonId) {
    const smartRoute = resolveSmartFlowNode({
      rawText,
      nodes,
      welcomeNode,
      welcomeTriggerMode,
      hasRecentBotReply,
      hasVeryRecentBotReply,
      aiEnabled: aiRoutingActive,
    });

    if (smartRoute.useAiAgent) {
      return { useAiAgent: true, nodeInstruction: '' };
    }

    if (smartRoute.autoHandoffForComplexInquiry) {
      conv.controlMode = 'human';
      const mins = Number(cfg.humanHandoffMinutes || 30);
      conv.pausedUntil = new Date(Date.now() + mins * 60_000).toISOString();
      const handoffNode = nodes.find((n) => n.type === 'handoff');
      return {
        text: interpolateNodeText(
          handoffNode?.messageBody ||
            '¡Gracias por escribirnos! Un asesor revisará tu consulta y te responderá en breve por este mismo chat. 🙌'
        ),
        interactiveType: 'text',
        options: [],
      };
    }

    targetNode = smartRoute.targetNode;
  }

  if (!targetNode) {
    if (aiRoutingActive && !buttonId) {
      return { useAiAgent: true, nodeInstruction: '' };
    }
    if (cfg.numberMode === 'centralized' && state.branches.length > 1 && !conv.branchId) {
      return {
        text: '¡Hola! Bienvenido. Selecciona la *sucursal* más cercana para atenderte:',
        interactiveType: 'list',
        options: state.branches.slice(0, 10).map((b) => ({
          id: `branch:${b.id}`,
          label: b.name,
          description: b.address || 'Sucursal disponible',
        })),
      };
    }
    targetNode = welcomeNode;
  }

  // Condicional inteligente: si el cliente vuelve a escribir y ya tiene un pedido PAGADO activo,
  // no reiniciar el flujo de bienvenida; mostrar directamente el estado de su pedido activo.
  const shouldDetectActivePaidOrder = welcomeNode?.detectActivePaidOrder !== false;
  if (
    shouldDetectActivePaidOrder &&
    !forceWelcome &&
    !buttonId &&
    targetNode &&
    welcomeNode &&
    targetNode.id === welcomeNode.id
  ) {
    const activePaidOrders = findActivePaidOrders();
    if (activePaidOrders.length > 0) {
      conv.currentNodeId = 'order_status';
      conv.pendingStep = null;
      const lines = activePaidOrders.map((o) => {
        const br = state.branches.find((b) => b.id === o.tenantId);
        const branchLine = br?.name ? `\n  🏪 Sucursal: ${br.name}` : '';
        return `${formatOrderStatusLine(o)}${branchLine}`;
      }).join('\n\n');
      return {
        text: `👋 ¡Hola *${customerFirstName}*! Detectamos que ya tienes un *pedido activo* en curso:\n\n${lines}\n\nTe avisaremos por aquí en cada avance. ¿Qué deseas hacer?`,
        interactiveType: 'buttons',
        options: [
          { id: 'node:order_status', label: '🔄 Actualizar estado' },
          { id: 'action:force_welcome', label: '🍕 Hacer otro pedido' },
          { id: 'node:handoff', label: 'Hablar con asesor' },
        ],
      };
    }
  }

  if (targetNode && welcomeNode && targetNode.id === welcomeNode.id) {
    conv.lastBotWelcomeAt = new Date().toISOString();
  }

  if (!targetNode) {
    return {
      text: `¡Hola! Gracias por escribirnos. Puedes hacer tu pedido aquí: ${storeUrl}`,
      interactiveType: 'text',
      options: [],
    };
  }

  conv.currentNodeId = targetNode.id;

  if (targetNode.type === 'ai_agent' || targetNode.aiAssistEnabled) {
    const tasksText = Array.isArray(targetNode.aiTasks) && targetNode.aiTasks.length > 0
      ? `\n\nTAREAS SECUENCIALES DE ESTE PASO:\n${targetNode.aiTasks
          .map((t, i) => `Tarea ${i + 1}: ${t}`)
          .join('\n')}`
      : '';
    const ctaHint = targetNode.ctaUrl
      ? `\n\nENLACE RECOMENDADO DE ESTE PASO: ${interpolateNodeText(targetNode.ctaUrl)} (${targetNode.ctaLabel || 'Ver tienda'})`
      : '';
    return {
      useAiAgent: true,
      nodeInstruction: `Paso "${targetNode.title}": ${interpolateNodeText(targetNode.messageBody || '')}${ctaHint}${tasksText}`.trim(),
    };
  }

  if (targetNode.type === 'handoff') {
    conv.controlMode = 'human';
    const mins = Number(cfg.humanHandoffMinutes || 30);
    conv.pausedUntil = new Date(Date.now() + mins * 60_000).toISOString();
    return {
      text: interpolateNodeText(
        targetNode.messageBody || 'Te estoy comunicando con un asesor humano. En breve te responderán por este chat.'
      ),
      interactiveType: 'text',
      options: [],
    };
  }

  if (targetNode.type === 'order_status') {
    const customerOrders = findCustomerOrders();
    if (customerOrders.length > 0) {
      conv.pendingStep = null;
      const lines = customerOrders.map(formatOrderStatusLine).join('\n\n');
      return {
        text: `📦 *Tus pedidos recientes detectados automáticamente:*\n\n${lines}\n\nSi buscas otro pedido distinto, también puedes escribir su número.`,
        interactiveType: 'buttons',
        options: [
          { id: 'node:order_status', label: '🔄 Actualizar estado' },
          { id: 'node:handoff', label: 'Hablar con asesor' },
          { id: 'node:welcome', label: 'Menú principal' },
        ],
      };
    }
    conv.pendingStep = 'awaiting_order_lookup';
    return {
      text: interpolateNodeText(
        targetNode.messageBody || 'No encontré pedidos activos asociados a tu número. Indícame tu *número de pedido* para consultarlo:'
      ),
      interactiveType: 'text',
      options: [],
    };
  }

  if (targetNode.type === 'request_location') {
    conv.deliveryMode = 'delivery';
    conv.pendingStep = 'awaiting_gps_for_branch';
    if (targetNode.autoTag) {
      const currentTags = Array.isArray(conv.tags) ? conv.tags : [];
      if (!currentTags.includes(targetNode.autoTag)) conv.tags = [...currentTags, targetNode.autoTag];
    }
    return {
      text: interpolateNodeText(
        targetNode.messageBody ||
        '🛵 Compártenos tu *ubicación GPS* (clip 📎 → Ubicación) para asignarte el local más cercano y calcular tu delivery.'
      ),
      interactiveType: targetNode.options?.length > 0 ? 'buttons' : 'text',
      options: (targetNode.options || []).slice(0, 3).map((o) => ({
        id: `node:${o.nextNodeId}`,
        label: o.label,
      })),
    };
  }

  if (targetNode.type === 'branch_select') {
    if (!conv.deliveryMode) conv.deliveryMode = 'pickup';
    if (conv.deliveryMode === 'pickup') conv.deliveryFee = 0;
    if (state.branches.length > 0) {
      return {
        text: interpolateNodeText(
          targetNode.messageBody ||
          '🏪 Selecciona tu *sucursal más cercana* (o compárteme tu ubicación GPS 📎 para sugerirte la mejor):'
        ),
        interactiveType: 'list',
        options: state.branches.slice(0, 10).map((b) => ({
          id: `branch:${b.id}`,
          label: String(b.name || 'Sucursal').slice(0, 24),
          description: String(b.address || 'Sucursal disponible').slice(0, 72),
        })),
      };
    }
  }

  if (targetNode.type === 'order_catalog') {
    if (cfg.orderMode === 'carta_only') {
      return buildCartaOnlyReply(conv, 'order_keyword', cfg);
    }
    if (salesMode === 'storefront_link') {
      return {
        text: `Puedes ver nuestra carta completa con fotos y pagar en línea desde aquí:\n${storeUrl}`,
        interactiveType: 'buttons',
        options: [
          { id: 'node:order_status', label: 'Seguir pedido' },
          { id: 'node:handoff', label: 'Hablar con asesor' },
        ],
      };
    }
    const items = state.catalog.slice(0, 8);
    if (items.length > 0) {
      return {
        text: interpolateNodeText(targetNode.messageBody || 'Elige los productos que deseas agregar a tu pedido:'),
        interactiveType: 'list',
        options: items.map((p) => ({
          id: `add_prod:${p.id}`,
          label: p.name,
          description: `S/ ${Number(p.price || 0).toFixed(2)}`,
        })),
      };
    }
  }

  if (targetNode.type === 'store_link') {
    const personalizedUrl = buildPersonalizedStoreUrl(conv, targetNode.ctaUrl || storeUrl);
    const rawBody = interpolateNodeText(
      targetNode.messageBody ||
        'Haz tu pedido online con fotos, combos y extras, y paga al instante con Tarjeta o Yape/Plin 🍕🔥'
    );
    const cleanBody = rawBody
      .replace(/https?:\/\/[^\s]+/gi, '')
      .replace(/[ \t]+\n/g, '\n')
      .replace(/\n{3,}/g, '\n\n')
      .replace(/[:\-–—]\s*$/g, '')
      .trim();
    return {
      text: cleanBody || 'Toca el botón de abajo para abrir nuestra carta y pedir al instante 🍕🔥',
      interactiveType: targetNode.interactionType === 'catalog' ? 'catalog' : 'cta_url',
      headerText: targetNode.headerText,
      footerText: targetNode.footerText,
      ctaUrl: personalizedUrl,
      ctaLabel: targetNode.ctaLabel || 'Ver tienda',
      catalogMeta: targetNode.catalogMeta,
      options: [],
    };
  }

  // Nodos enriquecidos por tipo de interacción (CTA URL, Carrusel, Flow, Ubicación, Contacto, Llamada, Producto, Catálogo)
  const resolvedType = targetNode.interactionType || 'buttons';
  if (
    resolvedType === 'cta_url' ||
    targetNode.type === 'cta_url' ||
    (resolvedType === 'text' && targetNode.ctaUrl && String(targetNode.ctaUrl).trim())
  ) {
    const rawCtaUrl = buildPersonalizedStoreUrl(conv, interpolateNodeText(targetNode.ctaUrl || storeUrl));
    const cleanBody = interpolateNodeText(targetNode.messageBody || 'Toca el botón de abajo para continuar 👇')
      .replace(/https?:\/\/[^\s]+/gi, '')
      .replace(/[ \t]+\n/g, '\n')
      .replace(/\n{3,}/g, '\n\n')
      .replace(/[:\-–—]\s*$/g, '')
      .trim();
    return {
      text: cleanBody || 'Toca el botón de abajo para continuar 👇',
      interactiveType: 'cta_url',
      headerText: targetNode.headerText,
      footerText: targetNode.footerText,
      ctaUrl: rawCtaUrl,
      ctaLabel: targetNode.ctaLabel || 'Ver tienda',
      ...(targetNode.mediaUrl
        ? {
            mediaType: targetNode.mediaType || 'image',
            mediaUrl: targetNode.mediaUrl,
            ...(targetNode.mediaFilename ? { mediaFilename: targetNode.mediaFilename } : {}),
          }
        : {}),
      options: [],
    };
  }

  if (resolvedType === 'carousel' && Array.isArray(targetNode.carouselCards) && targetNode.carouselCards.length > 0) {
    return {
      text: interpolateNodeText(targetNode.messageBody || 'Explora nuestras opciones:'),
      interactiveType: 'carousel',
      carouselCards: targetNode.carouselCards.map((c) => ({
        ...c,
        url: interpolateNodeText(c.url || storeUrl),
      })),
      options: [],
    };
  }

  if (resolvedType === 'flow' && targetNode.flowMeta?.flowId) {
    return {
      text: interpolateNodeText(targetNode.messageBody || ''),
      interactiveType: 'flow',
      headerText: targetNode.headerText,
      footerText: targetNode.footerText,
      flowMeta: targetNode.flowMeta,
      options: [],
    };
  }

  if (resolvedType === 'location' || targetNode.type === 'send_location') {
    const mode = targetNode.locationMode || (targetNode.type === 'request_location' ? 'request' : 'send');
    return {
      text: interpolateNodeText(targetNode.messageBody || ''),
      interactiveType: 'location',
      locationMode: mode,
      location:
        mode === 'send' && Number.isFinite(Number(targetNode.locationLat)) && Number.isFinite(Number(targetNode.locationLng))
          ? {
              lat: Number(targetNode.locationLat),
              lng: Number(targetNode.locationLng),
              name: targetNode.locationName || brandName,
              address: targetNode.locationAddress || '',
            }
          : undefined,
      options: [],
    };
  }

  if (resolvedType === 'contacts' && targetNode.contactCard?.name) {
    return {
      text: interpolateNodeText(targetNode.messageBody || `Contacto: ${targetNode.contactCard.name}`),
      interactiveType: 'contacts',
      contactCard: targetNode.contactCard,
      options: [],
    };
  }

  if (resolvedType === 'call') {
    return {
      text: interpolateNodeText(targetNode.messageBody || '¿Deseas que te llamemos?'),
      interactiveType: 'call',
      callMeta: targetNode.callMeta || { displayText: 'Llamar ahora' },
      options: [],
    };
  }

  if (resolvedType === 'product' && targetNode.productMeta) {
    return {
      text: interpolateNodeText(targetNode.messageBody || ''),
      interactiveType: 'product',
      footerText: targetNode.footerText,
      productMeta: targetNode.productMeta,
      options: [],
    };
  }

  if (resolvedType === 'catalog') {
    return {
      text: interpolateNodeText(targetNode.messageBody || 'Explora nuestro catálogo dentro de WhatsApp 🛍️'),
      interactiveType: 'catalog',
      footerText: targetNode.footerText,
      catalogMeta: targetNode.catalogMeta || {},
      options: [],
    };
  }

  return {
    text: interpolateNodeText(targetNode.messageBody || ''),
    interactiveType: resolvedType,
    headerText: targetNode.headerText,
    footerText: targetNode.footerText,
    listButtonText: targetNode.listButtonText,
    ...(targetNode.mediaUrl
      ? {
          mediaType: targetNode.mediaType || 'image',
          mediaUrl: targetNode.mediaUrl,
          ...(targetNode.mediaFilename ? { mediaFilename: targetNode.mediaFilename } : {}),
        }
      : {}),
    options: (targetNode.options || []).map((o) => ({
      id: `node:${o.nextNodeId}`,
      label: o.label,
      description: o.description,
    })),
  };
}

async function downloadMediaAsBase64(creds, mediaId) {
  if (!mediaId || !creds) return null;
  const use360 = is360Dialog(creds);
  if (use360 ? !creds.d360ApiKey : !creds.accessToken) return null;
  try {
    const authHeaders = use360
      ? { 'D360-API-KEY': String(creds.d360ApiKey).trim() }
      : { Authorization: `Bearer ${creds.accessToken}` };
    const version = creds.apiVersion || 'v25.0';
    const metaUrl = use360
      ? `${D360_CLOUD_BASE}/${mediaId}`
      : `https://graph.facebook.com/${version}/${mediaId}`;
    const metaResp = await fetch(metaUrl, { headers: authHeaders });
    const metaInfo = await metaResp.json().catch(() => ({}));
    if (!metaResp.ok || !metaInfo?.url) return null;

    const downloadUrl = use360
      ? String(metaInfo.url).replace(/^https:\/\/lookaside\.fbsbx\.com/i, D360_CLOUD_BASE)
      : metaInfo.url;
    const fileResp = await fetch(downloadUrl, { headers: authHeaders });
    if (!fileResp.ok) return null;
    const arrayBuf = await fileResp.arrayBuffer();
    if (arrayBuf.byteLength > 8 * 1024 * 1024) return null; // Máx 8 MB para inlineData
    return {
      base64: Buffer.from(arrayBuf).toString('base64'),
      mimeType: metaInfo.mime_type || fileResp.headers.get('content-type') || 'application/octet-stream',
    };
  } catch {
    return null;
  }
}

function readBodyBuffer(req, maxBytes) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let total = 0;
    req.on('data', (chunk) => {
      total += chunk.length;
      if (total > maxBytes) {
        reject(new Error('PAYLOAD_TOO_LARGE'));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => resolve(Buffer.concat(chunks)));
    req.on('error', reject);
  });
}

async function processWebhookEntries(entries, broadcastSseEvent) {
  for (const entry of entries) {
    const changes = Array.isArray(entry.changes) ? entry.changes : [];
    for (const change of changes) {
      const val = change.value || {};
      const incomingPhoneNumberId = val?.metadata?.phone_number_id || '';
      const resolved = resolveCredentials(null, incomingPhoneNumberId);
      const creds = withIncomingAccountOverride(resolved ? resolved.creds : null, incomingPhoneNumberId, null);

      const contacts = Array.isArray(val.contacts) ? val.contacts : [];
      const messages = Array.isArray(val.messages) ? val.messages : [];
      const statuses = Array.isArray(val.statuses) ? val.statuses : [];

      for (const st of statuses) {
        const statusVal = ['sent', 'delivered', 'read', 'failed'].includes(st.status) ? st.status : null;
        if (!statusVal || !st.id) continue;
        const recipientPhone = normalizePhone(st.recipient_id);
        let updatedConv = null;
        const candidates = recipientPhone
          ? Object.values(state.conversations).filter((c) => c && normalizePhone(c.customerPhone) === recipientPhone)
          : Object.values(state.conversations);

        for (const conv of candidates) {
          if (!conv || !Array.isArray(conv.messages)) continue;
          const targetMsg = conv.messages.find((m) => m.id === st.id);
          if (targetMsg) {
            targetMsg.status = statusVal;
            if (statusVal === 'failed' && Array.isArray(st.errors) && st.errors[0]) {
              targetMsg.errorMessage = st.errors[0].title || st.errors[0].message || 'Error de entrega Meta';
            }
            updatedConv = conv;
            break;
          }
        }

        if (statusVal === 'failed') {
          appendLog({
            direction: 'outbound',
            channelType: 'webhook',
            branchId: updatedConv?.branchId || resolved?.branchId || 'central',
            toPhone: recipientPhone || st.id,
            summary: `Entrega fallida (${st.id})`,
            status: 'failed',
            errorMessage: st.errors?.[0]?.title || st.errors?.[0]?.message || 'Meta delivery failed',
          });
        }

        if (updatedConv) {
          persistState();
          if (typeof broadcastSseEvent === 'function') {
            broadcastSseEvent({
              action: 'whatsapp_status',
              branchId: updatedConv.branchId || 'all',
              conversation: updatedConv,
            });
          }
        }
      }

      for (const msg of messages) {
        if (msg.id && inboundMessageDedup.hasOrMark(`meta:${msg.id}`)) {
          continue;
        }
        const matchedContact = contacts.find((c) => {
          const cWa = normalizePhone(c.wa_id);
          const cUid = normalizePhone(c.user_id);
          const mFrom = normalizePhone(msg.from);
          const mUid = normalizePhone(msg.from_user_id);
          return (mFrom && (cWa === mFrom || cUid === mFrom)) || (mUid && (cUid === mUid || cWa === mUid));
        }) || (messages.length === 1 && contacts.length === 1 ? contacts[0] : null);
        const fromPhone = normalizePhone(
          msg.from || msg.from_user_id || matchedContact?.wa_id || matchedContact?.user_id || ''
        );
        if (!fromPhone) continue;
        const profileName =
          matchedContact?.profile?.name ||
          (isWhatsAppUserId(fromPhone) ? fromPhone : `Cliente ${fromPhone.slice(-4)}`);

        let userText = '';
        let buttonId = '';
        let mediaType;
        let mediaUrl;
        let mediaFilename;
        let incomingMediaId = '';
        let incomingLocation = null;
        let contactCard = null;
        if (msg.type === 'text') {
          userText = msg.text?.body || '';
        } else if (msg.type === 'interactive') {
          if (msg.interactive?.type === 'button_reply') {
            buttonId = msg.interactive.button_reply.id || '';
            userText = msg.interactive.button_reply.title || buttonId;
          } else if (msg.interactive?.type === 'list_reply') {
            buttonId = msg.interactive.list_reply.id || '';
            userText = msg.interactive.list_reply.title || buttonId;
          }
        } else if (msg.type === 'location' && msg.location) {
          const lat = Number(msg.location.latitude);
          const lng = Number(msg.location.longitude);
          if (!Number.isNaN(lat) && !Number.isNaN(lng)) {
            incomingLocation = {
              lat,
              lng,
              ...(msg.location.name ? { name: String(msg.location.name) } : {}),
              ...(msg.location.address ? { address: String(msg.location.address) } : {}),
            };
          }
          userText = msg.location.address || msg.location.name || `[Ubicación GPS: ${lat.toFixed(5)}, ${lng.toFixed(5)}]`;
        } else if (msg.type === 'image' && msg.image?.id) {
          mediaType = 'image';
          incomingMediaId = msg.image.id;
          mediaUrl = buildMediaProxyUrl(msg.image.id, resolved?.branchId);
          userText = msg.image.caption || '';
        } else if (msg.type === 'sticker' && msg.sticker?.id) {
          mediaType = 'image';
          mediaUrl = buildMediaProxyUrl(msg.sticker.id, resolved?.branchId);
          mediaFilename = 'sticker.webp';
          userText = '';
        } else if (msg.type === 'video' && msg.video?.id) {
          mediaType = 'video';
          mediaUrl = buildMediaProxyUrl(msg.video.id, resolved?.branchId);
          userText = msg.video.caption || '';
        } else if (msg.type === 'audio' && msg.audio?.id) {
          mediaType = 'audio';
          incomingMediaId = msg.audio.id;
          mediaUrl = buildMediaProxyUrl(msg.audio.id, resolved?.branchId);
          userText = '';
        } else if (msg.type === 'document' && msg.document?.id) {
          mediaType = 'document';
          mediaUrl = buildMediaProxyUrl(msg.document.id, resolved?.branchId);
          mediaFilename = msg.document.filename || 'documento';
          userText = msg.document.caption || '';
        } else if (msg.type === 'contacts' && Array.isArray(msg.contacts) && msg.contacts.length > 0) {
          const c0 = msg.contacts[0];
          const cName = c0?.name?.formatted_name || c0?.name?.first_name || 'Contacto compartido';
          const cPhone = Array.isArray(c0?.phones) ? c0.phones[0]?.wa_id || c0.phones[0]?.phone || '' : '';
          const cOrg = c0?.org?.company || '';
          contactCard = {
            name: String(cName),
            ...(cPhone ? { phone: String(cPhone) } : {}),
            ...(cOrg ? { organization: String(cOrg) } : {}),
          };
          userText = `Contacto compartido: ${contactCard.name}${contactCard.phone ? ` (${contactCard.phone})` : ''}`;
        } else {
          userText = `[${msg.type || 'mensaje'}]`;
        }

        const nowIso = new Date().toISOString();
        const convKey = `${resolved?.branchId || 'central'}:${fromPhone}`;
        let conv = state.conversations[convKey];
        if (!conv) {
          conv = {
            id: convKey,
            customerPhone: fromPhone,
            customerName: profileName,
            branchId: resolved?.branchId || '',
            controlMode: 'bot',
            currentNodeId: 'welcome',
            pendingStep: null,
            cart: [],
            unreadCount: 0,
            lastMessageAt: nowIso,
            lastCustomerMessageAt: nowIso,
            ...(incomingPhoneNumberId ? { phoneNumberId: incomingPhoneNumberId } : {}),
            messages: [],
          };
          state.conversations[convKey] = conv;
        } else if (incomingPhoneNumberId && conv.phoneNumberId && conv.phoneNumberId !== incomingPhoneNumberId) {
          // El cliente escribió a un nuevo número de WhatsApp: reiniciar estado del flujo para este número
          conv.phoneNumberId = incomingPhoneNumberId;
          conv.controlMode = 'bot';
          conv.pausedUntil = undefined;
          conv.currentNodeId = 'welcome';
          conv.pendingStep = null;
        } else if (incomingPhoneNumberId && !conv.phoneNumberId) {
          conv.phoneNumberId = incomingPhoneNumberId;
        }

        if (msg.id && conv.messages.some((m) => m.id === msg.id)) {
          continue;
        }

        conv.customerName = profileName;
        conv.lastMessageAt = nowIso;
        conv.lastCustomerMessageAt = nowIso;
        if (obj.id && conv.messages.some((m) => m.id === obj.id)) {
      return;
    }
    conv.unreadCount = (conv.unreadCount || 0) + 1;
        conv.messages.push({
          id: msg.id || `in_${Date.now()}`,
          sender: 'customer',
          text: userText,
          timestamp: nowIso,
          ...(mediaType ? { mediaType } : {}),
          ...(mediaUrl ? { mediaUrl } : {}),
          ...(mediaFilename ? { mediaFilename } : {}),
          ...(incomingLocation ? { location: incomingLocation } : {}),
          ...(contactCard ? { contactCard } : {}),
        });
        const capturedContact = applySharedContactToConversation(conv, contactCard, userText);
        if (conv.messages.length > MAX_MESSAGES_PER_CHAT) {
          conv.messages = conv.messages.slice(-MAX_MESSAGES_PER_CHAT);
        }

        // Persistir, emitir al Inbox SSE y marcar leído de inmediato antes de esperar la ventana de agrupación
        persistState();
        if (typeof broadcastSseEvent === 'function') {
          broadcastSseEvent({
            action: 'whatsapp_message',
            branchId: conv.branchId || 'all',
            conversation: conv,
          });
        }
        if (msg.id) {
          markMetaMessageAsRead(creds, msg.id);
        }

        // Verificar si la pausa humana expiró o el chat fue cerrado/archivado
        if (checkAndAutoReactivateConversation(conv)) {
          appendLog({
            direction: 'inbound',
            channelType: 'chatbot_flow',
            branchId: conv.branchId || 'central',
            toPhone: fromPhone,
            summary: 'Bot reactivado automáticamente tras finalizar pausa humana / inactividad',
            status: 'received',
          });
        }

        // Auto-respuesta del chatbot (respeta esquema 24/7, 24/6 o horario personalizado)
        if (conv.controlMode === 'bot') {
          const excludedMatch = isPhoneExcluded(fromPhone, state.config?.excludedPhones);
          if (excludedMatch) {
            appendLog({
              direction: 'outbound',
              channelType: 'bot_guard',
              branchId: conv.branchId || 'central',
              toPhone: fromPhone,
              summary: `Silenciado (número excluido del bot${excludedMatch.label ? `: ${excludedMatch.label}` : ''})`,
              status: 'received',
            });
            persistState();
            continue;
          }

          const isStickerMsg = msg.type === 'sticker';
          if (
            isNonActionableAck({
              userText,
              buttonId,
              mediaType,
              isSticker: isStickerMsg,
              location: incomingLocation,
              conv,
            })
          ) {
            appendLog({
              direction: 'outbound',
              channelType: 'bot_guard',
              branchId: conv.branchId || 'central',
              toPhone: fromPhone,
              summary: `Silenciado (acuse corto / sticker): "${String(userText || '[sticker]').slice(0, 60)}"`,
              status: 'received',
            });
            persistState();
            continue;
          }

          // Mostrar «escribiendo...» solo si la respuesta automática está activa (evita dejar '...' colgado cuando está desactivada)
      const preDecision = evaluateAutoReplySchedule(state.config, conv);
      if (conv.octuviaConversationId && preDecision.action !== 'skip') {
        const botTypingKey = String(creds?.octuviaApiKey || resolveOctuviaApiKeyForSocial() || '').trim();
        if (botTypingKey) {
          void sendOctuviaTyping(botTypingKey, conv.octuviaConversationId);
        }
      }

      turnCoordinator.enqueue(
            convKey,
            {
              userText,
              buttonId,
              mediaType,
              mediaUrl,
              incomingMediaId,
              incomingLocation,
              capturedContact,
              isSticker: isStickerMsg,
            },
            async ({ items, isCurrent }) => {
              if (!isCurrent() || conv.controlMode !== 'bot') return;
              const batch = mergeBatchedIncomingItems(items);
              const decision = evaluateAutoReplySchedule(state.config, conv);
              let reply = null;
              let stateMutated = false;

              if (decision.action === 'bot_flow') {
                const zeroCostCarta = tryZeroCostCartaOnlyRoute({
                  conv,
                  userText: batch.userText,
                  mediaType: batch.mediaType,
                  isSticker: batch.isSticker,
                });
                if (zeroCostCarta) {
                  reply = zeroCostCarta.reply;
                  appendLog({
                    direction: 'outbound',
                    channelType: 'chatbot_flow',
                    branchId: conv.branchId || 'central',
                    toPhone: fromPhone,
                    summary: `[Carta-Only $0 · ${zeroCostCarta.detection.reason}] Enviado botón /carta sin invocar IA`,
                    status: 'sent',
                  });
                }

                const aiCfg = (state.config && state.config.aiAgent) || {};
                const wantsMultimodalAi =
                  !reply &&
                  aiCfg.enabled &&
                  (batch.incomingLocation ||
                    (batch.mediaType === 'audio' && aiCfg.enableVoiceNotes && batch.incomingMediaId) ||
                    (batch.mediaType === 'image' && aiCfg.enablePaymentVoucherVision && batch.incomingMediaId));

                const flowReply = reply
                  ? null
                  : wantsMultimodalAi
                    ? { useAiAgent: true, nodeInstruction: '' }
                    : safeBuildBotReply(conv, batch.capturedContact ? 'hola' : batch.userText, batch.buttonId);
                if (batch.capturedContact && flowReply && flowReply.text && !flowReply.useAiAgent) {
                  flowReply.text = `✅ ¡Gracias! Guardamos tu celular (+${batch.capturedContact.sharedPhone}).\n\n${flowReply.text}`;
                }

                if (flowReply && flowReply.useAiAgent) {
                  let mediaData = null;
                  if (batch.incomingMediaId && (batch.mediaType === 'audio' || batch.mediaType === 'image')) {
                    mediaData = await downloadMediaAsBase64(creds, batch.incomingMediaId);
                  }
                  const invokeAi = () =>
                    runAiAgentTurn({
                      conv,
                      userText: batch.userText,
                      mediaData,
                      location: batch.incomingLocation,
                      state,
                      nodeInstruction: flowReply.nodeInstruction || '',
                      onOrderCreated: (newOrder) => {
                        if (typeof broadcastSseEvent === 'function') {
                          broadcastSseEvent({
                            action: 'whatsapp_order_created',
                            branchId: newOrder.tenantId || 'all',
                            order: newOrder,
                          });
                        }
                      },
                      onInvoiceEmitted: (invoiceRecord) => {
                        if (typeof broadcastSseEvent === 'function') {
                          broadcastSseEvent({
                            action: 'facturalo_invoice_emitted',
                            branchId: invoiceRecord.tenantId || 'all',
                            invoice: invoiceRecord,
                          });
                        }
                        const pdfLink = invoiceRecord.ticketPdfUrl || invoiceRecord.pdfUrl;
                        if (pdfLink && /^https?:\/\//i.test(pdfLink) && !pdfLink.includes('docs.facturalo.pe/demo-')) {
                          void sendMediaMessage(creds, conv.customerPhone, {
                            mediaType: 'document',
                            mediaUrl: pdfLink,
                            mediaFilename: `${invoiceRecord.serieNumero || 'comprobante'}.pdf`,
                            caption: `📄 Comprobante electrónico ${invoiceRecord.serieNumero} — Total: S/ ${Number(invoiceRecord.total || 0).toFixed(2)}`,
                          }).catch(() => {});
                        }
                      },
                      onCustomerAccountCreated: (account) => {
                        persistState();
                        if (typeof broadcastSseEvent === 'function') {
                          broadcastSseEvent({
                            action: 'whatsapp_customer_created',
                            branchId: conv.branchId || 'all',
                            account,
                          });
                        }
                      },
                    });

                  let aiRes = null;
                  try {
                    aiRes = await invokeAi();
                  } catch (aiErr) {
                    console.warn('[WhatsAppAiAgent] Reintentando tras error Gemini:', aiErr.message);
                    if (isCurrent() && conv.controlMode === 'bot') {
                      await new Promise((r) => setTimeout(r, 600));
                      try {
                        aiRes = await invokeAi();
                      } catch (retryErr) {
                        console.warn('[WhatsAppAiAgent] Fallback por error Gemini:', retryErr.message);
                      }
                    }
                  }

                  if (!isCurrent() || conv.controlMode !== 'bot') {
                    appendLog({
                      direction: 'outbound',
                      channelType: 'bot_guard',
                      branchId: conv.branchId || 'central',
                      toPhone: fromPhone,
                      summary: 'Respuesta descartada: llegó un nuevo mensaje o intervino un asesor',
                      status: 'received',
                    });
                    persistState();
                    return;
                  }

                  if (aiRes && aiRes.ok && aiRes.noReply) {
                    appendLog({
                      direction: 'outbound',
                      channelType: 'bot_guard',
                      branchId: conv.branchId || 'central',
                      toPhone: fromPhone,
                      summary: 'Silenciado por IA ([NO_REPLY] en cierre conversacional)',
                      status: 'received',
                    });
                    persistState();
                    return;
                  }

                  if (aiRes && aiRes.ok && aiRes.replyText) {
                    stateMutated = Boolean(aiRes.stateMutated);
                    const ir = aiRes.interactiveReply || null;
                    reply = {
                      text: aiRes.replyText,
                      interactiveType: (ir && ir.interactiveType) || 'text',
                      options: ir && Array.isArray(ir.options) ? ir.options : [],
                      ...(ir && ir.headerText ? { headerText: ir.headerText } : {}),
                      ...(ir && ir.footerText ? { footerText: ir.footerText } : {}),
                      ...(ir && ir.listButtonText ? { listButtonText: ir.listButtonText } : {}),
                      ...(ir && ir.ctaLabel ? { ctaLabel: ir.ctaLabel } : {}),
                      ...(ir && ir.ctaUrl ? { ctaUrl: ir.ctaUrl } : {}),
                    };
                  }
                  if (!reply) {
                    reply = buildSmartAiErrorFallback(conv);
                  }
                } else {
                  reply = flowReply;
                }
              } else if (decision.action === 'away_reply') {
                conv.lastOffHoursReplyAt = decision.stampIso;
                reply = {
                  text: decision.replyText,
                  interactiveType: 'text',
                  options: [],
                };
              }

              if (!reply || !isCurrent() || conv.controlMode !== 'bot') return;

              reply.text = sanitizeWhatsAppReply(reply.text);
              if (isAntiParaphraseEnabled() && !reply._matchedFlowId && !reply.mediaUrl) {
                const dupCheck = isParaphrasedDuplicateReply(reply.text, conv, { stateMutated });
                if (dupCheck.blocked) {
                  appendLog({
                    direction: 'outbound',
                    channelType: 'bot_guard',
                    branchId: conv.branchId || 'central',
                    toPhone: fromPhone,
                    summary: `Bloqueado por anti-parafraseo (${dupCheck.reason}, similitud ${Math.round(dupCheck.score * 100)}%)`,
                    status: 'received',
                  });
                  persistState();
                  return;
                }
              }

              const ctaDupCheck = reply._matchedFlowId
                ? { blocked: false, elapsedSeconds: 0 }
                : isDuplicateCtaUrlReply(reply, conv, {
                    cooldownMs: getEffectiveCtaCooldownMs(),
                    stateMutated,
                    lastUserText: batch.userText,
                  });
              if (ctaDupCheck.blocked) {
                appendLog({
                  direction: 'outbound',
                  channelType: 'bot_guard',
                  branchId: conv.branchId || 'central',
                  toPhone: fromPhone,
                  summary: `Bloqueado por cooldown CTA /carta (ya enviado hace ${ctaDupCheck.elapsedSeconds}s)`,
                  status: 'received',
                });
                persistState();
                return;
              }

              if (reply._typingSeconds && reply._typingSeconds > 0 && conv.octuviaConversationId) {
            const typKey = String(creds?.octuviaApiKey || resolveOctuviaApiKeyForSocial() || '').trim();
            if (typKey) void sendOctuviaTyping(typKey, conv.octuviaConversationId);
            await new Promise((r) => setTimeout(r, Math.min(15000, reply._typingSeconds * 1000)));
            if (!isCurrent() || conv.controlMode !== 'bot') return;
          }

          let sendRes;
              try {
                sendRes = await sendInteractiveOrText(
                  creds,
                  fromPhone,
                  reply.text,
                  reply.interactiveType,
                  reply.options,
                  null,
                  {
                    ctaUrl: reply.ctaUrl,
                    ctaLabel: reply.ctaLabel,
                    headerText: reply.headerText,
                    footerText: reply.footerText,
                    listButtonText: reply.listButtonText,
                    mediaType: reply.mediaType,
                    mediaUrl: reply.mediaUrl,
                    mediaFilename: reply.mediaFilename,
                    carouselCards: reply.carouselCards,
                    flowMeta: reply.flowMeta,
                    locationMode: reply.locationMode,
                    location: reply.location,
                    contactCard: reply.contactCard,
                    callMeta: reply.callMeta,
                    productMeta: reply.productMeta,
                    catalogMeta: reply.catalogMeta,
                  }
                );
              } catch (sendErr) {
                sendRes = { ok: false, simulated: false, error: sendErr?.message || 'Error enviando respuesta del flujo' };
              }

              const metaBotMsgId = sendRes.messageId || `bot_${Date.now()}`;
              const persistedMetaBotMediaUrl =
                reply.mediaUrl && reply.mediaType && String(reply.mediaUrl).startsWith('data:')
                  ? saveDataUrlMediaToDisk(reply.mediaUrl, reply.mediaType, reply.mediaFilename, metaBotMsgId) || reply.mediaUrl
                  : reply.mediaUrl;
              conv.messages.push({
                id: metaBotMsgId,
                sender: 'bot',
                text: reply.text,
                timestamp: new Date().toISOString(),
                status: sendRes.ok ? 'sent' : 'failed',
                ...(sendRes.ok ? {} : { errorMessage: sendRes.error || 'Error al entregar por WhatsApp API' }),
                interactiveType: reply.interactiveType,
                headerText: reply.headerText,
                footerText: reply.footerText,
                listButtonText: reply.listButtonText,
                buttons: reply.interactiveType === 'buttons' || reply.interactiveType === 'list' ? reply.options : [],
                ctaUrl: reply.ctaUrl,
                ctaLabel: reply.ctaLabel,
                ...(reply.mediaType ? { mediaType: reply.mediaType } : {}),
                ...(persistedMetaBotMediaUrl ? { mediaUrl: persistedMetaBotMediaUrl } : {}),
                ...(reply.mediaFilename ? { mediaFilename: reply.mediaFilename } : {}),
                carouselCards: reply.carouselCards,
                flowMeta: reply.flowMeta,
                location: reply.location,
                contactCard: reply.contactCard,
                callMeta: reply.callMeta,
                productMeta: reply.productMeta,
                catalogMeta: reply.catalogMeta,
              });

              appendLog({
                direction: 'outbound',
                channelType: 'chatbot_flow',
                branchId: conv.branchId || 'central',
                toPhone: fromPhone,
                summary: reply.text.slice(0, 120),
                status: sendRes.ok ? 'sent' : sendRes.simulated ? 'simulated' : 'failed',
                errorMessage: sendRes.ok ? undefined : sendRes.error,
              });

              persistState();
              if (typeof broadcastSseEvent === 'function') {
                broadcastSseEvent({
                  action: 'whatsapp_message',
                  branchId: conv.branchId || 'all',
                  conversation: conv,
                });
              }
            },
            {
              immediate: Boolean(buttonId || incomingLocation),
              debounceMs: getEffectiveDebounceMs(),
            }
          );
        }
      }
    }
  }
}

async function processMetaSocialWebhookEntries(objectType, entries, broadcastSseEvent) {
  const channel = objectType === 'instagram' ? 'instagram' : 'facebook';
  const social = getMetaSocialConfig();
  const accessToken = channel === 'instagram' ? social.instagramAccessToken : social.facebookAccessToken;
  const apiVersion = getMetaGraphApiVersion();
  const defaultBranchId = (state.branches[0] && state.branches[0].id) || 'branch-1';

  for (const entry of entries) {
    const messagingEvents = Array.isArray(entry.messaging) ? entry.messaging : [];
    for (const ev of messagingEvents) {
      const senderId = String(ev?.sender?.id || '').trim();
      const recipientId = String(ev?.recipient?.id || '').trim();
      if (!senderId) continue;

      // Ignorar ecos enviados por nuestra propia página/cuenta
      if (ev.message && ev.message.is_echo) continue;

      const convKey = `${channel}_${defaultBranchId}_${senderId}`;

      // Recibos de entrega o lectura
      if (ev.delivery || ev.read) {
        const existingConv = state.conversations[convKey];
        if (existingConv && Array.isArray(existingConv.messages)) {
          const watermark = Number(ev.read?.watermark || ev.delivery?.watermark || 0);
          const newStatus = ev.read ? 'read' : 'delivered';
          let changed = false;
          for (const m of existingConv.messages) {
            if (m.sender !== 'customer') {
              const msgTs = Date.parse(m.timestamp || '');
              if (!watermark || (Number.isFinite(msgTs) && msgTs <= watermark)) {
                if (m.status !== 'read' && m.status !== newStatus) {
                  m.status = newStatus;
                  changed = true;
                }
              }
            }
          }
          if (changed) {
            persistState();
            if (typeof broadcastSseEvent === 'function') {
              broadcastSseEvent({
                action: 'whatsapp_status',
                branchId: existingConv.branchId || 'all',
                conversation: existingConv,
              });
            }
          }
        }
        continue;
      }

      if (!ev.message && !ev.postback) continue;

      let userText = String(ev.message?.text || ev.postback?.title || '').trim();
      const buttonId = String(ev.postback?.payload || ev.message?.quick_reply?.payload || '').trim();
      let mediaType;
      let mediaUrl;
      let mediaFilename;

      const firstAttachment = Array.isArray(ev.message?.attachments) ? ev.message.attachments[0] : null;
      if (firstAttachment) {
        const attType = String(firstAttachment.type || '').toLowerCase();
        const attUrl = String(firstAttachment.payload?.url || '').trim();
        if (['image', 'video', 'audio', 'file'].includes(attType)) {
          mediaType = attType === 'file' ? 'document' : attType;
          mediaUrl = attUrl || undefined;
          mediaFilename = `${channel}_${attType}_${Date.now()}`;
          if (!userText) {
            userText =
              attType === 'image'
                ? '[Imagen]'
                : attType === 'video'
                  ? '[Video]'
                  : attType === 'audio'
                    ? '[Audio]'
                    : '[Archivo adjunto]';
          }
        } else if (attType === 'story_mention' || attType === 'share') {
          if (!userText) userText = '[Mención / Publicación compartida]';
          if (attUrl) mediaUrl = attUrl;
        }
      }

      if (!userText && !buttonId && !mediaUrl) continue;

      const nowIso = ev.timestamp ? new Date(Number(ev.timestamp)).toISOString() : new Date().toISOString();
      let conv = state.conversations[convKey];
      if (!conv) {
        const profile = await fetchMetaSocialUserProfile(channel, senderId, accessToken, apiVersion);
        conv = {
          id: convKey,
          channel,
          customerPhone: senderId,
          customerName: profile.name,
          branchId: defaultBranchId,
          controlMode: 'bot',
          tags: [],
          cart: [],
          unreadCount: 0,
          lastMessageAt: nowIso,
          lastCustomerMessageAt: nowIso,
          messages: [],
        };
        state.conversations[convKey] = conv;
      } else if (!conv.channel) {
        conv.channel = channel;
      }

      const incomingId = ev.message?.mid || `meta_in_${Date.now()}_${crypto.randomBytes(2).toString('hex')}`;
      if (conv.messages.some((m) => m.id === incomingId)) continue;

      conv.lastMessageAt = nowIso;
      conv.lastCustomerMessageAt = nowIso;
      if (obj.id && conv.messages.some((m) => m.id === obj.id)) {
      return;
    }
    conv.unreadCount = (conv.unreadCount || 0) + 1;
      conv.messages.push({
        id: incomingId,
        sender: 'customer',
        senderName: conv.customerName,
        text: userText || buttonId,
        timestamp: nowIso,
        ...(mediaType ? { mediaType } : {}),
        ...(mediaUrl ? { mediaUrl } : {}),
        ...(mediaFilename ? { mediaFilename } : {}),
      });
      if (conv.messages.length > MAX_MESSAGES_PER_CHAT) {
        conv.messages = conv.messages.slice(-MAX_MESSAGES_PER_CHAT);
      }

      appendLog({
        direction: 'inbound',
        channelType: 'webhook',
        branchId: conv.branchId || defaultBranchId,
        toPhone: senderId,
        summary: `[${channel === 'instagram' ? 'Instagram' : 'Messenger'}] ${(userText || buttonId).slice(0, 100)}`,
        status: 'delivered',
      });

      checkAndAutoReactivateConversation(conv);

      if (conv.controlMode === 'bot') {
        if (
          isNonActionableAck({
            userText,
            buttonId,
            mediaType,
            isSticker: false,
            location: null,
            conv,
          })
        ) {
          appendLog({
            direction: 'outbound',
            channelType: 'bot_guard',
            branchId: conv.branchId || defaultBranchId,
            toPhone: senderId,
            summary: `[${channel === 'instagram' ? 'Instagram' : 'Messenger'}] Silenciado (acuse corto): "${String(userText || '').slice(0, 60)}"`,
            status: 'received',
          });
          persistState();
          if (typeof broadcastSseEvent === 'function') {
            broadcastSseEvent({ action: 'whatsapp_message', branchId: 'all', conversation: conv });
          }
          continue;
        }
        const decision = evaluateAutoReplySchedule(state.config, conv);
        let reply = null;
        let stateMutated = false;
        if (decision.action === 'bot_flow') {
          let flowReply = evaluatePublishedAgentFlows({
            conv,
            userText,
            buttonId,
            config: state.config,
          });
          if (!flowReply) {
            const zeroCostCarta = tryZeroCostCartaOnlyRoute({
              conv,
              userText,
              mediaType,
              isSticker: false,
            });
            if (zeroCostCarta) {
              reply = zeroCostCarta.reply;
            }
          }
          if (!reply && !flowReply) {
            const aiCfgLocal = state.config?.aiAgent || {};
            if (aiCfgLocal.enabled) {
              flowReply = { useAiAgent: true, nodeInstruction: '' };
            } else {
              flowReply = safeBuildBotReply(conv, userText, buttonId);
            }
          }
          if (flowReply && flowReply.useAiAgent) {
            try {
              const aiRes = await runAiAgentTurn({
                conv,
                userText,
                mediaData: null,
                location: null,
                state,
                nodeInstruction: flowReply.nodeInstruction || '',
                onOrderCreated: (newOrder) => {
                  if (typeof broadcastSseEvent === 'function') {
                    broadcastSseEvent({
                      action: 'whatsapp_order_created',
                      branchId: newOrder.tenantId || 'all',
                      order: newOrder,
                    });
                  }
                },
                onCustomerAccountCreated: (account) => {
                  persistState();
                  if (typeof broadcastSseEvent === 'function') {
                    broadcastSseEvent({
                      action: 'whatsapp_customer_created',
                      branchId: conv.branchId || 'all',
                      account,
                    });
                  }
                },
              });
              if (aiRes.ok && aiRes.noReply) {
                appendLog({
                  direction: 'outbound',
                  channelType: 'bot_guard',
                  branchId: conv.branchId || defaultBranchId,
                  toPhone: senderId,
                  summary: `[${channel === 'instagram' ? 'Instagram' : 'Messenger'}] Silenciado por IA ([NO_REPLY])`,
                  status: 'received',
                });
              } else if (aiRes.ok && aiRes.replyText) {
                stateMutated = Boolean(aiRes.stateMutated);
                reply = { text: aiRes.replyText, interactiveType: 'text', options: [] };
              }
            } catch (aiErr) {
              console.warn(`[MetaSocial:${channel}] Fallback por error Gemini:`, aiErr.message);
            }
          } else {
            reply = flowReply;
          }
        } else if (decision.action === 'away_reply') {
          conv.lastOffHoursReplyAt = decision.stampIso;
          reply = { text: decision.replyText, interactiveType: 'text', options: [] };
        }

        if (reply && reply.text) {
          reply.text = sanitizeWhatsAppReply(reply.text);
          const dupCheck = isAntiParaphraseEnabled()
            ? isParaphrasedDuplicateReply(reply.text, conv, { stateMutated })
            : { blocked: false, score: 0 };
          if (dupCheck.blocked) {
            appendLog({
              direction: 'outbound',
              channelType: 'bot_guard',
              branchId: conv.branchId || defaultBranchId,
              toPhone: senderId,
              summary: `[${channel === 'instagram' ? 'Instagram' : 'Messenger'}] Bloqueado por anti-parafraseo (${Math.round(dupCheck.score * 100)}%)`,
              status: 'received',
            });
          } else {
            const sendRes = await sendMetaSocialMessage(channel, senderId, {
              text: reply.text,
              interactiveType: reply.interactiveType,
              options: reply.options,
              ctaUrl: reply.ctaUrl,
              ctaLabel: reply.ctaLabel,
              headerText: reply.headerText,
              footerText: reply.footerText,
              listButtonText: reply.listButtonText,
              carouselCards: reply.carouselCards,
            });
            conv.messages.push({
              id: sendRes.messageId || `bot_${channel}_${Date.now()}`,
              sender: 'bot',
              text: reply.text,
              timestamp: new Date().toISOString(),
              status: sendRes.ok ? 'sent' : 'failed',
              errorMessage: sendRes.ok ? undefined : sendRes.error,
              ...(reply.interactiveType ? { interactiveType: reply.interactiveType } : {}),
              ...(reply.headerText ? { headerText: reply.headerText } : {}),
              ...(reply.footerText ? { footerText: reply.footerText } : {}),
              ...(reply.ctaUrl ? { ctaUrl: reply.ctaUrl } : {}),
              ...(reply.ctaLabel ? { ctaLabel: reply.ctaLabel } : {}),
              ...(reply.interactiveType === 'buttons' || reply.interactiveType === 'list'
                ? { buttons: reply.options }
                : {}),
              ...(Array.isArray(reply.carouselCards) && reply.carouselCards.length > 0
                ? { carouselCards: reply.carouselCards }
                : {}),
            });
            appendLog({
              direction: 'outbound',
              channelType: 'chatbot_flow',
              branchId: conv.branchId || defaultBranchId,
              toPhone: senderId,
              summary: `[${channel === 'instagram' ? 'Instagram' : 'Messenger'}] ${reply.text.slice(0, 100)}`,
              status: sendRes.ok ? 'sent' : sendRes.simulated ? 'simulated' : 'failed',
              errorMessage: sendRes.ok ? undefined : sendRes.error,
            });
          }
        }
      }

      persistState();
      if (typeof broadcastSseEvent === 'function') {
        broadcastSseEvent({
          action: 'whatsapp_message',
          branchId: 'all',
          conversation: conv,
        });
      }
    }
  }
}

async function persistWhatsAppOrderToPhp(order) {
  if (!order || !order.id) return false;
  const base = String(state.config?.storefrontBaseUrl || '').trim().replace(/\/+$/, '');
  if (!base || !/^https?:\/\//i.test(base)) return false;
  try {
    const headers = { 'Content-Type': 'application/json' };
    if (process.env.ERP_REALTIME_SECRET) {
      headers['X-ERP-Token'] = process.env.ERP_REALTIME_SECRET;
    }
    const resp = await fetch(`${base}/api/culqi-pay.php?action=register_wa_order`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ order }),
    });
    return resp.ok;
  } catch (err) {
    console.warn('[WhatsAppEngine] No se pudo registrar pedido WA en PHP:', err.message);
    return false;
  }
}

function findCoordinatesDeep(node, depth = 0) {
  if (!node || typeof node !== 'object' || depth > 4) return null;
  if (Array.isArray(node)) {
    for (const item of node) {
      const found = findCoordinatesDeep(item, depth + 1);
      if (found) return found;
    }
    return null;
  }
  const latRaw = node.latitude ?? node.lat;
  const lngRaw = node.longitude ?? node.lng ?? node.lon;
  if (latRaw !== undefined && lngRaw !== undefined && latRaw !== null && lngRaw !== null && latRaw !== '' && lngRaw !== '') {
    const lat = Number(latRaw);
    const lng = Number(lngRaw);
    if (Number.isFinite(lat) && Number.isFinite(lng) && Math.abs(lat) <= 90 && Math.abs(lng) <= 180) {
      return {
        lat,
        lng,
        name: String(node.name || node.label || node.title || '').trim(),
        address: String(node.address || node.formatted_address || '').trim(),
      };
    }
  }
  for (const key of Object.keys(node)) {
    const val = node[key];
    if (val && typeof val === 'object') {
      const found = findCoordinatesDeep(val, depth + 1);
      if (found) return found;
    }
  }
  return null;
}

async function reverseGeocodeLocation(lat, lng) {
  try {
    const resp = await fetch(
      `https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${encodeURIComponent(lat)}&lon=${encodeURIComponent(lng)}&accept-language=es`,
      {
        headers: { 'User-Agent': 'GastroERP-WhatsApp-Bot/1.0' },
        signal: AbortSignal.timeout(5000),
      }
    );
    if (!resp.ok) return null;
    const data = await resp.json().catch(() => null);
    if (!data) return null;
    const addr = data.address || {};
    const road = addr.road || addr.pedestrian || addr.residential || '';
    const house = addr.house_number ? ` ${addr.house_number}` : '';
    const district = addr.suburb || addr.neighbourhood || addr.city_district || addr.town || addr.city || '';
    const shortAddr = [road ? `${road}${house}` : '', district].filter(Boolean).join(', ');
    return shortAddr || data.display_name || null;
  } catch {
    return null;
  }
}

function calcHaversineKm(lat1, lng1, lat2, lng2) {
  const toRad = (deg) => (deg * Math.PI) / 180;
  const R = 6371;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) * Math.sin(dLng / 2);
  return R * (2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a)));
}

function computeTariffFeeForKm(km, baseFallback, tariff) {
  const safeBase = Number.isFinite(Number(baseFallback)) && Number(baseFallback) >= 0 ? Number(baseFallback) : 5;
  const maxCap =
    tariff && Number.isFinite(Number(tariff.maxFeeSoles)) && Number(tariff.maxFeeSoles) > 0
      ? Number(tariff.maxFeeSoles)
      : null;
  const cap = (v) => {
    const clean = Math.max(0, Number.isFinite(v) ? v : safeBase);
    return Number((maxCap !== null && clean > maxCap ? maxCap : clean).toFixed(2));
  };
  if (!tariff || !tariff.enabled) {
    return cap(tariff?.baseFallbackFeeSoles ?? safeBase);
  }
  const brackets = Array.isArray(tariff.brackets)
    ? [...tariff.brackets].sort((a, b) => Number(a.minKm || 0) - Number(b.minKm || 0))
    : [];
  const matched = brackets.find((br) => km >= Number(br.minKm || 0) && km <= Number(br.maxKm || 0));
  if (matched) return cap(Number(matched.feeSoles || 0));
  const highest = brackets[brackets.length - 1];
  if (highest && km > Number(highest.maxKm || 0)) {
    const extraKm = Math.ceil(km - Number(highest.maxKm || 0));
    const extraRate = Number.isFinite(Number(tariff.extraPerKmSoles)) ? Math.max(0, Number(tariff.extraPerKmSoles)) : 0;
    return cap(Number(highest.feeSoles || 0) + extraKm * extraRate);
  }
  return cap(tariff.baseFallbackFeeSoles ?? safeBase);
}

function evaluateGpsAgainstBranches(lat, lng) {
  const branches = Array.isArray(state.branches) ? state.branches : [];
  const companyTariff = state.companyProfile?.deliveryTariff || null;
  const ranked = [];
  for (const b of branches) {
    const bLat = Number(b?.lat);
    const bLng = Number(b?.lng);
    if (!Number.isFinite(bLat) || !Number.isFinite(bLng)) continue;
    const km = calcHaversineKm(bLat, bLng, lat, lng);
    const maxKm = Number(b.deliveryRadiusKm) > 0 ? Number(b.deliveryRadiusKm) : 8;
    const baseFee = Number(b.deliveryFee) > 0 ? Number(b.deliveryFee) : Number(companyTariff?.baseFallbackFeeSoles ?? 5);
    const estimatedFee = computeTariffFeeForKm(km, baseFee, companyTariff);
    ranked.push({
      branchId: b.id,
      branchName: b.name || 'Sucursal',
      branchAddress: b.address || '',
      km: Math.round(km * 10) / 10,
      maxKm,
      withinCoverage: km <= maxKm,
      estimatedFee,
    });
  }
  ranked.sort((a, b) => a.km - b.km);
  if (ranked.length === 0) return null;
  return {
    ...ranked[0],
    alternatives: ranked.slice(1, 3),
  };
}

async function downloadOctuviaMediaAsBase64(creds, mediaUrl, fallbackMimeType) {
  const cleanUrl = String(mediaUrl || '').trim();
  if (!cleanUrl || !/^https?:\/\//i.test(cleanUrl)) return null;
  if (isDirectOctuviaCdnUrl(cleanUrl)) {
    return cleanUrl;
  }
  const apiKey = String(creds?.octuviaApiKey || '').trim();
  try {
    const isOctuviaOrigin = /^https:\/\/api\.octuvia\.com\//i.test(cleanUrl);
    const headers = isOctuviaOrigin && apiKey ? { Authorization: `Bearer ${apiKey}` } : {};
    let fileResp = await fetch(cleanUrl, { headers, signal: AbortSignal.timeout(15000) });
    if ((fileResp.status === 401 || fileResp.status === 403) && !isOctuviaOrigin && apiKey) {
      fileResp = await fetch(cleanUrl, {
        headers: { Authorization: `Bearer ${apiKey}` },
        signal: AbortSignal.timeout(15000),
      });
    }
    if (!fileResp.ok) return null;
    const arrayBuf = await fileResp.arrayBuffer();
    if (arrayBuf.byteLength > 8 * 1024 * 1024) return null; // Máx 8 MB para inlineData
    return {
      base64: Buffer.from(arrayBuf).toString('base64'),
      mimeType: fileResp.headers.get('content-type') || fallbackMimeType || 'application/octet-stream',
    };
  } catch {
    return null;
  }
}

function buildOctuviaMediaProxyUrl(filename) {
  const base = String(state.config?.realtimeServerUrl || '')
    .trim()
    .replace(/\/api\/whatsapp\/.*$/i, '')
    .replace(/\/(stream|broadcast)\/?$/i, '')
    .replace(/\/+$/, '');
  const prefix = base || '/realtime';
  return `${prefix}/api/whatsapp/octuvia-media/${encodeURIComponent(filename)}`;
}

function guessMediaExtension(mimeType, mediaFilename, mediaType) {
  const fromName = String(mediaFilename || '').match(/\.([a-z0-9]{2,5})$/i);
  if (fromName) return fromName[1].toLowerCase();
  const mime = String(mimeType || '').split(';')[0].trim().toLowerCase();
  const map = {
    'image/jpeg': 'jpg',
    'image/jpg': 'jpg',
    'image/png': 'png',
    'image/webp': 'webp',
    'image/gif': 'gif',
    'audio/ogg': 'ogg',
    'audio/opus': 'ogg',
    'audio/mpeg': 'mp3',
    'audio/mp3': 'mp3',
    'audio/mp4': 'm4a',
    'audio/aac': 'aac',
    'audio/amr': 'amr',
    'audio/wav': 'wav',
    'audio/webm': 'webm',
    'video/mp4': 'mp4',
    'video/3gpp': '3gp',
    'video/quicktime': 'mov',
    'video/webm': 'webm',
    'application/pdf': 'pdf',
    'application/msword': 'doc',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document': 'docx',
    'application/vnd.ms-excel': 'xls',
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet': 'xlsx',
    'text/csv': 'csv',
    'text/plain': 'txt',
    'application/zip': 'zip',
  };
  if (map[mime]) return map[mime];
  if (mediaType === 'image') return 'jpg';
  if (mediaType === 'audio') return 'ogg';
  if (mediaType === 'video') return 'mp4';
  return 'bin';
}

function guessMimeFromExt(filename) {
  const ext = String(filename || '').split('.').pop()?.toLowerCase() || '';
  const map = {
    jpg: 'image/jpeg',
    jpeg: 'image/jpeg',
    png: 'image/png',
    webp: 'image/webp',
    gif: 'image/gif',
    ogg: 'audio/ogg',
    oga: 'audio/ogg',
    opus: 'audio/ogg',
    mp3: 'audio/mpeg',
    m4a: 'audio/mp4',
    aac: 'audio/aac',
    amr: 'audio/amr',
    wav: 'audio/wav',
    webm: 'audio/webm',
    mp4: 'video/mp4',
    mov: 'video/quicktime',
    '3gp': 'video/3gpp',
    pdf: 'application/pdf',
    doc: 'application/msword',
    docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    xls: 'application/vnd.ms-excel',
    xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    csv: 'text/csv',
    txt: 'text/plain',
    zip: 'application/zip',
  };
  return map[ext] || 'application/octet-stream';
}

function saveDataUrlMediaToDisk(dataUrl, mediaType, mediaFilename, msgId) {
  const match = String(dataUrl || '').match(/^data:([^;]+)(?:;[^,]*)?;base64,(.+)$/);
  if (!match) return null;
  try {
    const mimeType = (match[1] || 'application/octet-stream').trim().toLowerCase();
    const buf = Buffer.from(match[2], 'base64');
    if (buf.length === 0 || buf.length > 20 * 1024 * 1024) return null;
    if (!fs.existsSync(OCTUVIA_MEDIA_DIR)) {
      fs.mkdirSync(OCTUVIA_MEDIA_DIR, { recursive: true });
    }
    const ext = guessMediaExtension(mimeType, mediaFilename, mediaType);
    const safeBase = String(msgId || `out_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`).replace(/[^a-zA-Z0-9_-]/g, '');
    const storedName = `${safeBase}.${ext}`;
    fs.writeFileSync(path.join(OCTUVIA_MEDIA_DIR, storedName), buf);
    return buildOctuviaMediaProxyUrl(storedName);
  } catch {
    return null;
  }
}

function normalizeOctuviaCandidateUrl(raw) {
  const s = String(raw || '').trim();
  if (!s) return null;
  if (/^https?:\/\//i.test(s)) return s;
  if (/^data:[^;]+;base64,/i.test(s)) return s;
  if (s.startsWith('/v1/') || s.startsWith('/media/') || s.startsWith('/files/') || s.startsWith('/uploads/')) {
    return `https://api.octuvia.com${s}`;
  }
  return null;
}

function findFirstHttpUrlDeep(node, depth = 0) {
  if (!node || depth > 5) return null;
  if (typeof node === 'string') {
    return normalizeOctuviaCandidateUrl(node);
  }
  if (Array.isArray(node)) {
    for (const item of node) {
      const found = findFirstHttpUrlDeep(item, depth + 1);
      if (found) return found;
    }
    return null;
  }
  if (typeof node === 'object') {
    const priorityKeys = ['url', 'media_url', 'download_url', 'file_url', 'link', 'src', 'href', 'signed_url', 'mediaUrl', 'downloadUrl', 'fileUrl'];
    for (const k of priorityKeys) {
      if (typeof node[k] === 'string') {
        const norm = normalizeOctuviaCandidateUrl(node[k]);
        if (norm) return norm;
      }
    }
    for (const [k, v] of Object.entries(node)) {
      if (k === 'contact' || k === 'from' || k === 'to' || k === 'metadata') continue;
      const found = findFirstHttpUrlDeep(v, depth + 1);
      if (found) return found;
    }
  }
  return null;
}

function extractOctuviaMessageMedia(obj) {
  const content = (obj && obj.content && typeof obj.content === 'object') ? obj.content : {};
  const rawType = String(obj?.type || obj?.message_type || content.type || '').toLowerCase();
  const att0 = Array.isArray(obj?.attachments) && obj.attachments[0] ? obj.attachments[0] : null;
  const pickUrl = (...candidates) => {
    for (const c of candidates) {
      const norm = normalizeOctuviaCandidateUrl(c);
      if (norm) return norm;
    }
    return findFirstHttpUrlDeep(content) || findFirstHttpUrlDeep(att0) || findFirstHttpUrlDeep(obj?.media) || null;
  };
  const pickId = (...candidates) => {
    for (const c of candidates) {
      const s = String(c || '').trim();
      if (s && !/^https?:\/\//i.test(s) && !s.startsWith('data:')) return s;
    }
    return null;
  };

  if (rawType === 'image') {
    return {
      mediaType: 'image',
      mediaUrl: pickUrl(content.image?.url, content.image?.link, content.image?.media_url, content.image?.download_url, content.media?.url, content.media_url, content.file_url, content.download_url, content.url, obj?.media_url, obj?.url, att0?.url, att0?.media_url),
      mediaId: pickId(content.image?.id, content.image?.media_id, content.image?.file_id, content.media?.id, content.media_id, content.file_id, obj?.media_id, obj?.file_id, att0?.id, att0?.media_id, att0?.file_id),
      mediaFilename: content.image?.filename || content.filename || att0?.filename || null,
      caption: String(content.image?.caption || content.caption || ''),
      isSticker: false,
    };
  }
  if (rawType === 'sticker') {
    return {
      mediaType: 'image',
      mediaUrl: pickUrl(content.sticker?.url, content.sticker?.link, content.sticker?.media_url, content.media?.url, content.media_url, content.url, obj?.media_url, att0?.url),
      mediaId: pickId(content.sticker?.id, content.sticker?.media_id, content.media?.id, content.media_id, obj?.media_id, att0?.id),
      mediaFilename: 'sticker.webp',
      caption: '',
      isSticker: true,
    };
  }
  if (rawType === 'video') {
    return {
      mediaType: 'video',
      mediaUrl: pickUrl(content.video?.url, content.video?.link, content.video?.media_url, content.video?.download_url, content.media?.url, content.media_url, content.file_url, content.download_url, content.url, obj?.media_url, obj?.url, att0?.url, att0?.media_url),
      mediaId: pickId(content.video?.id, content.video?.media_id, content.video?.file_id, content.media?.id, content.media_id, content.file_id, obj?.media_id, obj?.file_id, att0?.id, att0?.media_id),
      mediaFilename: content.video?.filename || content.filename || att0?.filename || 'video.mp4',
      caption: String(content.video?.caption || content.caption || ''),
      isSticker: false,
    };
  }
  if (rawType === 'audio' || rawType === 'voice' || rawType === 'ptt') {
    return {
      mediaType: 'audio',
      mediaUrl: pickUrl(content.audio?.url, content.audio?.link, content.audio?.media_url, content.audio?.download_url, content.voice?.url, content.voice?.link, content.ptt?.url, content.media?.url, content.media_url, content.file_url, content.download_url, content.url, obj?.media_url, obj?.url, att0?.url, att0?.media_url),
      mediaId: pickId(content.audio?.id, content.audio?.media_id, content.audio?.file_id, content.voice?.id, content.voice?.media_id, content.ptt?.id, content.media?.id, content.media_id, content.file_id, obj?.media_id, obj?.file_id, att0?.id, att0?.media_id),
      mediaFilename: content.audio?.filename || content.voice?.filename || content.filename || att0?.filename || 'audio.ogg',
      caption: '',
      isSticker: false,
    };
  }
  if (rawType === 'document' || rawType === 'file') {
    return {
      mediaType: 'document',
      mediaUrl: pickUrl(content.document?.url, content.document?.link, content.document?.media_url, content.document?.download_url, content.file?.url, content.media?.url, content.media_url, content.file_url, content.download_url, content.url, obj?.media_url, obj?.url, att0?.url, att0?.media_url),
      mediaId: pickId(content.document?.id, content.document?.media_id, content.document?.file_id, content.file?.id, content.media?.id, content.media_id, content.file_id, obj?.media_id, obj?.file_id, att0?.id, att0?.media_id),
      mediaFilename: content.document?.filename || content.file?.filename || content.filename || att0?.filename || 'documento',
      caption: String(content.document?.caption || content.caption || ''),
      isSticker: false,
    };
  }
  return null;
}

function isDirectOctuviaCdnUrl(url) {
  return /^https:\/\/media\.octuvia\.com\//i.test(String(url || '').trim());
}

async function cacheOctuviaMediaToDisk(creds, mediaUrl, mediaType, mediaFilename, msgId, mediaId = null, accountId = null, probeOut = null) {
  let cleanUrl = normalizeOctuviaCandidateUrl(mediaUrl) || '';
  if (cleanUrl.startsWith('data:')) {
    return saveDataUrlMediaToDisk(cleanUrl, mediaType, mediaFilename, msgId) || cleanUrl;
  }
  // Usar directamente el almacenamiento CDN de Octuvia (media.octuvia.com) sin duplicar en disco local
  if (isDirectOctuviaCdnUrl(cleanUrl)) {
    return cleanUrl;
  }

  const apiKey = String(creds?.octuviaApiKey || '').trim();
  const cleanMediaId = String(mediaId || '').trim();
  const cleanMsgId = String(msgId || '').trim();
  const cleanAccId = String(accountId || '').trim();

  const trySaveBinaryResponse = async (resp) => {
    if (!resp || !resp.ok) return null;
    const ct = String(resp.headers.get('content-type') || '').toLowerCase();
    if (ct.includes('application/json') || ct.includes('text/html')) {
      return null;
    }
    const directBuf = await resp.arrayBuffer();
    if (directBuf.byteLength === 0 || directBuf.byteLength > 16 * 1024 * 1024) return null;
    if (!fs.existsSync(OCTUVIA_MEDIA_DIR)) fs.mkdirSync(OCTUVIA_MEDIA_DIR, { recursive: true });
    const ext = guessMediaExtension(ct, mediaFilename, mediaType);
    const safeBase = String(cleanMsgId || `media_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`).replace(/[^a-zA-Z0-9_-]/g, '');
    const storedName = `${safeBase}.${ext}`;
    fs.writeFileSync(path.join(OCTUVIA_MEDIA_DIR, storedName), Buffer.from(directBuf));
    return buildOctuviaMediaProxyUrl(storedName);
  };

  // Si Octuvia no entregó URL directa en el webhook, consultar GET /v1/media/{media_id}
  // Nota oficial Octuvia: status="processing" significa que se está descargando de WhatsApp (reintentar unos segundos)
  let octuviaMediaKnownStatus = '';
  if (!cleanUrl && apiKey && cleanMediaId) {
    const retryDelaysMs = [0, 1200, 2000, 3000, 4000];
    for (let attempt = 0; attempt < retryDelaysMs.length; attempt += 1) {
      if (retryDelaysMs[attempt] > 0) {
        await new Promise((resolve) => setTimeout(resolve, retryDelaysMs[attempt]));
      }
      try {
        const resp = await fetchOctuvia(
          `${OCTUVIA_API_BASE}/media/${encodeURIComponent(cleanMediaId)}`,
          { headers: { Authorization: `Bearer ${apiKey}` } },
          10000
        );
        if (Array.isArray(probeOut)) probeOut.push(`media#${attempt}:${resp.status}`);
        if (!resp.ok) {
          if (resp.status === 410 || resp.status === 404) break;
          continue;
        }
        const ct = String(resp.headers.get('content-type') || '').toLowerCase();
        if (ct.includes('application/json')) {
          const j = await resp.json().catch(() => ({}));
          const payloadObj = j?.data || j || {};
          const mediaStatus = String(payloadObj.status || '').toLowerCase();
          if (mediaStatus) octuviaMediaKnownStatus = mediaStatus;
          const candidate = findFirstHttpUrlDeep(payloadObj);
          if (candidate) {
            cleanUrl = candidate;
            break;
          }
          if (mediaStatus === 'failed' || mediaStatus === 'expired') {
            if (Array.isArray(probeOut)) probeOut.push(`media:${mediaStatus}`);
            break;
          }
          if (mediaStatus === 'processing') {
            if (Array.isArray(probeOut)) probeOut.push(`media:processing#${attempt}`);
            continue;
          }
          break;
        } else {
          const saved = await trySaveBinaryResponse(resp);
          if (saved) return saved;
        }
      } catch {
        if (Array.isArray(probeOut)) probeOut.push(`media#${attempt}:err`);
      }
    }
  }

  // Fallback a rutas alternativas solo si GET /v1/media/{id} no devolvió un estado oficial conocido
  if (!cleanUrl && apiKey && !['processing', 'failed', 'expired'].includes(octuviaMediaKnownStatus)) {
    const probeEndpoints = [];
    if (cleanMediaId) {
      probeEndpoints.push({ tag: 'media_dl', url: `${OCTUVIA_API_BASE}/media/${encodeURIComponent(cleanMediaId)}/download` });
      probeEndpoints.push({ tag: 'media_ct', url: `${OCTUVIA_API_BASE}/media/${encodeURIComponent(cleanMediaId)}/content` });
      if (cleanAccId) {
        probeEndpoints.push({
          tag: 'acc_media',
          url: `${OCTUVIA_API_BASE}/accounts/${encodeURIComponent(cleanAccId)}/media/${encodeURIComponent(cleanMediaId)}`,
        });
      }
    }
    if (cleanMsgId && !cleanMsgId.startsWith('oct_')) {
      probeEndpoints.push({ tag: 'msg_media', url: `${OCTUVIA_API_BASE}/messages/${encodeURIComponent(cleanMsgId)}/media` });
      probeEndpoints.push({ tag: 'msg', url: `${OCTUVIA_API_BASE}/messages/${encodeURIComponent(cleanMsgId)}` });
    }

    for (const ep of probeEndpoints) {
      try {
        const resp = await fetchOctuvia(
          ep.url,
          { headers: { Authorization: `Bearer ${apiKey}` } },
          10000
        );
        if (Array.isArray(probeOut)) probeOut.push(`${ep.tag}:${resp.status}`);
        if (!resp.ok) continue;
        const ct = String(resp.headers.get('content-type') || '').toLowerCase();
        if (ct.includes('application/json')) {
          const j = await resp.json().catch(() => ({}));
          const candidate = findFirstHttpUrlDeep(j?.data || j);
          if (candidate) {
            cleanUrl = candidate;
            break;
          }
        } else {
          const saved = await trySaveBinaryResponse(resp);
          if (saved) return saved;
        }
      } catch {
        if (Array.isArray(probeOut)) probeOut.push(`${ep.tag}:err`);
      }
    }
  }

  if (!cleanUrl || !/^https?:\/\//i.test(cleanUrl)) return null;
  if (isDirectOctuviaCdnUrl(cleanUrl)) {
    return cleanUrl;
  }
  try {
    const isOctuviaOrigin = /^https:\/\/api\.octuvia\.com\//i.test(cleanUrl);
    const headers = isOctuviaOrigin && apiKey ? { Authorization: `Bearer ${apiKey}` } : {};
    let fileResp = await fetchOctuvia(cleanUrl, { headers }, 15000);
    if ((fileResp.status === 401 || fileResp.status === 403) && !isOctuviaOrigin && apiKey) {
      fileResp = await fetchOctuvia(cleanUrl, { headers: { Authorization: `Bearer ${apiKey}` } }, 15000);
    }
    if (!fileResp.ok) return null;
    const arrayBuf = await fileResp.arrayBuffer();
    if (arrayBuf.byteLength === 0 || arrayBuf.byteLength > 16 * 1024 * 1024) return null;

    if (!fs.existsSync(OCTUVIA_MEDIA_DIR)) {
      fs.mkdirSync(OCTUVIA_MEDIA_DIR, { recursive: true });
    }
    const ext = guessMediaExtension(fileResp.headers.get('content-type'), mediaFilename, mediaType);
    const safeBase = String(msgId || `media_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`).replace(/[^a-zA-Z0-9_-]/g, '');
    const storedName = `${safeBase}.${ext}`;
    fs.writeFileSync(path.join(OCTUVIA_MEDIA_DIR, storedName), Buffer.from(arrayBuf));

    // Limpieza ligera si excede el tope de archivos cacheados
    try {
      const files = fs.readdirSync(OCTUVIA_MEDIA_DIR);
      if (files.length > MAX_CACHED_OCTUVIA_MEDIA) {
        const sorted = files
          .map((f) => ({ f, mtime: fs.statSync(path.join(OCTUVIA_MEDIA_DIR, f)).mtimeMs }))
          .sort((a, b) => a.mtime - b.mtime);
        const toDelete = sorted.slice(0, files.length - MAX_CACHED_OCTUVIA_MEDIA);
        for (const item of toDelete) {
          fs.unlinkSync(path.join(OCTUVIA_MEDIA_DIR, item.f));
        }
      }
    } catch {
      // noop
    }

    return buildOctuviaMediaProxyUrl(storedName);
  } catch {
    return null;
  }
}

function rememberOctuviaEventId(eventId) {
  if (!eventId) return false;
  if (processedOctuviaEvents.has(eventId)) return true;
  processedOctuviaEvents.add(eventId);
  if (!Array.isArray(state.processedOctuviaEventIds)) {
    state.processedOctuviaEventIds = [];
  }
  state.processedOctuviaEventIds.push(eventId);
  if (processedOctuviaEvents.size > 500) {
    const first = processedOctuviaEvents.values().next().value;
    if (first) processedOctuviaEvents.delete(first);
  }
  if (state.processedOctuviaEventIds.length > 500) {
    state.processedOctuviaEventIds = state.processedOctuviaEventIds.slice(-500);
  }
  return false;
}

async function processOctuviaWebhookEvent(event, broadcastSseEvent, options = {}) {
  if (!event || typeof event !== 'object') return;
  const eventType = String(event.type || '').trim();
  const eventId = String(event.id || '').trim();
  if (eventId && rememberOctuviaEventId(eventId)) {
    return;
  }

  const accountId = String(event.account_id || event.data?.object?.account_id || '').trim();
  const detectedChannel = detectOctuviaChannel(event, event.data?.object, accountId);
  const isSocialEvent = detectedChannel === 'facebook' || detectedChannel === 'instagram';
  const resolved = resolveCredentials(null, null, accountId);
  const creds = withIncomingAccountOverride(resolved ? resolved.creds : null, null, accountId);
  const branchId = resolved?.branchId || (state.branches[0] && state.branches[0].id) || 'tenant-1';
  const sseBranchId =
    state.config && state.config.numberMode === 'per_branch' && !isSocialEvent ? branchId : 'all';

  if (eventType === 'webhook.test') {
    appendLog({
      direction: 'inbound',
      channelType: 'webhook',
      branchId,
      toPhone: accountId || 'octuvia',
      summary: 'Webhook de prueba recibido correctamente desde Octuvia',
      status: 'received',
    });
    persistState();
    if (typeof broadcastSseEvent === 'function') {
      broadcastSseEvent({
        action: 'whatsapp_octuvia_event',
        branchId: sseBranchId,
        eventType,
        accountId,
        summary: 'Webhook de prueba recibido correctamente desde Octuvia',
      });
    }
    return;
  }

  // Eventos de conversación: conversation.created y conversation.attribution_added
  if (eventType === 'conversation.created' || eventType === 'conversation.attribution_added') {
    const obj = event.data?.object || {};
    const contactPhone = isSocialEvent
      ? extractOctuviaSocialContactTarget(obj, detectedChannel, 'from')
      : extractOctuviaContactTarget(obj, 'from');
    if (contactPhone) {
      if (!isSocialEvent) {
        migrateCorruptedBsuidConversation(branchId, contactPhone, obj.id || null);
      }
      const nowIso = obj.last_message_at || obj.created_at || new Date().toISOString();
      const convKey = isSocialEvent
        ? `${detectedChannel}_${branchId}_${contactPhone}`
        : `${branchId}:${contactPhone}`;
      let conv = state.conversations[convKey];
      if (!conv) {
        conv = {
          id: convKey,
          channel: detectedChannel,
          customerPhone: contactPhone,
          customerName: isSocialEvent
            ? extractOctuviaSocialProfileName(obj, detectedChannel, contactPhone)
            : String(obj.contact?.name || (isWhatsAppUserId(contactPhone) ? contactPhone : `+${contactPhone}`)).trim(),
          branchId,
          controlMode: 'bot',
          currentNodeId: 'welcome',
          pendingStep: null,
          cart: [],
          tags: [],
          unreadCount: Number(obj.unread_count || 0),
          lastMessageAt: nowIso,
          lastCustomerMessageAt: obj.last_inbound_at || nowIso,
          ...(accountId ? { octuviaAccountId: accountId } : {}),
          messages: [],
        };
        state.conversations[convKey] = conv;
      } else if (!conv.channel) {
        conv.channel = detectedChannel;
      }
      if (obj.id) conv.octuviaConversationId = String(obj.id);
      if (obj.window_expires_at) conv.windowExpiresAt = String(obj.window_expires_at);
      if (eventType === 'conversation.attribution_added') {
        const currentTags = Array.isArray(conv.tags) ? conv.tags : [];
        if (!currentTags.includes('Anuncio Meta')) {
          conv.tags = [...currentTags, 'Anuncio Meta'];
        }
        conv.attribution = obj.last_attribution || obj.first_attribution || null;
      }
      persistState();
      if (typeof broadcastSseEvent === 'function') {
        broadcastSseEvent({
          action: 'whatsapp_message',
          branchId: sseBranchId,
          conversation: conv,
        });
      }
    }
    appendLog({
      direction: 'inbound',
      channelType: 'webhook',
      branchId,
      toPhone: contactPhone || accountId || 'octuvia',
      summary:
        eventType === 'conversation.created'
          ? `Nueva conversación en Octuvia (${obj.contact?.name || contactPhone || obj.id || ''})`
          : `Atribución de anuncio agregada a conversación (${contactPhone || obj.id || ''})`,
      status: 'received',
    });
    persistState();
    return;
  }

  // Eventos de conversiones Meta CAPI: conversion.sent / conversion.failed
  if (eventType === 'conversion.sent' || eventType === 'conversion.failed') {
    const obj = event.data?.object || {};
    const summary =
      eventType === 'conversion.sent'
        ? `Conversión Meta enviada (${obj.event_name || obj.id || 'OK'})`
        : `Conversión Meta fallida: ${obj.error?.message || obj.id || 'error'}`;
    appendLog({
      direction: 'inbound',
      channelType: 'webhook',
      branchId,
      toPhone: accountId || 'octuvia',
      summary,
      status: eventType === 'conversion.failed' ? 'failed' : 'received',
      errorMessage: eventType === 'conversion.failed' ? obj.error?.message || 'conversion.failed' : undefined,
    });
    persistState();
    if (typeof broadcastSseEvent === 'function') {
      broadcastSseEvent({
        action: 'whatsapp_octuvia_event',
        branchId: sseBranchId,
        eventType,
        accountId,
        summary,
      });
    }
    return;
  }

  // Estados de entrega / lectura / fallo
  if (['message.delivered', 'message.read', 'message.failed'].includes(eventType)) {
    const obj = event.data?.object || {};
    const targetMsgId = String(obj.id || obj.platform_message_id || '').trim();
    const mappedStatus =
      eventType === 'message.read' ? 'read' : eventType === 'message.delivered' ? 'delivered' : 'failed';
    const platformCode = obj.error?.platform_error?.code;
    const baseErrMsg =
      obj.error?.platform_error?.message ||
      obj.error?.message ||
      obj.error?.title ||
      (mappedStatus === 'failed' ? 'Error de entrega en Octuvia' : undefined);
    const errMsg =
      mappedStatus === 'failed'
        ? platformCode === 131047
          ? 'Ventana de 24 h cerrada (código 131047). Envía una plantilla aprobada para reactivar el hilo.'
          : platformCode
            ? `[${platformCode}] ${baseErrMsg}`
            : baseErrMsg
        : undefined;
    let updatedConv = null;

    if (targetMsgId) {
      for (const conv of Object.values(state.conversations)) {
        if (!conv || !Array.isArray(conv.messages)) continue;
        const found = conv.messages.find(
          (m) => m.id === targetMsgId || (obj.platform_message_id && m.id === obj.platform_message_id)
        );
        if (found) {
          if (found.status !== 'read' || mappedStatus === 'read') {
            found.status = mappedStatus;
            if (errMsg) found.errorMessage = errMsg;
            updatedConv = conv;
          }
          break;
        }
      }
    }

    if (updatedConv) {
      if (mappedStatus === 'failed') {
        appendLog({
          direction: 'outbound',
          channelType: 'octuvia_delivery_failed',
          branchId: updatedConv.branchId || 'central',
          toPhone: updatedConv.customerPhone || '',
          summary: `Mensaje ${targetMsgId} no entregado: ${errMsg || 'Error desconocido'}`,
          status: 'failed',
          errorMessage: errMsg || 'Error de entrega en Octuvia',
        });
      }
      persistState();
      if (typeof broadcastSseEvent === 'function') {
        broadcastSseEvent({
          action: 'whatsapp_status',
          branchId: sseBranchId,
          conversationId: updatedConv.id,
          messageId: targetMsgId,
          status: mappedStatus,
          ...(errMsg ? { errorMessage: errMsg } : {}),
        });
      }
    }
    return;
  }

  // Mensaje enviado desde la app móvil (coexistencia) o desde el panel web de Octuvia
  if (eventType === 'message.sent') {
    const obj = event.data?.object || {};
    const src = String(obj.source || '').toLowerCase();
    if (src !== 'api') {
      const toPhone = isSocialEvent
        ? extractOctuviaSocialContactTarget(obj, detectedChannel, 'to')
        : extractOctuviaContactTarget(obj, 'to');
      if (!toPhone) return;
      if (!isSocialEvent) {
        migrateCorruptedBsuidConversation(branchId, toPhone, obj.conversation_id || null);
      }
      const nowIso = obj.created_at || new Date().toISOString();
      const convKey = isSocialEvent
        ? `${detectedChannel}_${branchId}_${toPhone}`
        : `${branchId}:${toPhone}`;
      let conv = state.conversations[convKey];
      if (!conv) {
        conv = {
          id: convKey,
          channel: detectedChannel,
          customerPhone: toPhone,
          customerName: isSocialEvent
            ? extractOctuviaSocialProfileName(obj, detectedChannel, toPhone)
            : obj.contact?.name || (isWhatsAppUserId(toPhone) ? toPhone : `+${toPhone}`),
          branchId,
          controlMode: 'human',
          currentNodeId: 'welcome',
          pendingStep: null,
          cart: [],
          unreadCount: 0,
          lastMessageAt: nowIso,
          lastCustomerMessageAt: nowIso,
          messages: [],
        };
        state.conversations[convKey] = conv;
      }
      const msgId = obj.id || `oct_out_${Date.now()}`;
      if (conv.messages.some((m) => m.id === msgId)) {
        return;
      }
      const extractedMedia = extractOctuviaMessageMedia(obj);
      let finalMediaUrl = null;
      if (extractedMedia) {
        finalMediaUrl =
          (await cacheOctuviaMediaToDisk(
            creds,
            extractedMedia.mediaUrl,
            extractedMedia.mediaType,
            extractedMedia.mediaFilename,
            msgId,
            extractedMedia.mediaId
          )) || extractedMedia.mediaUrl;
        if (!finalMediaUrl) {
          appendLog({
            direction: 'outbound',
            channelType: 'octuvia_media_debug',
            branchId,
            toPhone,
            summary: `Octuvia message.sent sin URL (${extractedMedia.mediaType}): ${JSON.stringify(obj?.content || obj).slice(0, 320)}`,
            status: 'failed',
          });
        }
      }
      const sentContent = (obj && obj.content && typeof obj.content === 'object') ? obj.content : {};
      const sentCoords =
        findCoordinatesDeep(sentContent.location || obj.location || sentContent) ||
        (String(obj.type || '').toLowerCase() === 'location' ? findCoordinatesDeep(obj) : null);
      const outgoingLocation =
        sentCoords && Number.isFinite(sentCoords.lat) && Number.isFinite(sentCoords.lng)
          ? {
              lat: sentCoords.lat,
              lng: sentCoords.lng,
              name: sentCoords.name || 'Ubicación enviada',
              address: sentCoords.address || String(sentContent.location?.address || sentContent.address || '').trim(),
            }
          : null;
      const bodyText =
        obj.content?.text?.body ||
        extractedMedia?.caption ||
        obj.content?.caption ||
        (outgoingLocation
          ? `Ubicación compartida: ${outgoingLocation.address || outgoingLocation.name}`
          : extractedMedia
            ? ''
            : `[${obj.type || 'mensaje'}]`);
      applySmartHumanPause(conv);
      turnCoordinator.cancelConversation(convKey);
      if (accountId) conv.octuviaAccountId = accountId;
      conv.lastMessageAt = nowIso;
      conv.messages.push({
        id: msgId,
        sender: 'agent',
        senderName: src === 'native_app' ? 'WhatsApp Móvil' : 'Octuvia Inbox',
        text: String(bodyText),
        timestamp: nowIso,
        status: 'sent',
        ...(extractedMedia ? { mediaType: extractedMedia.mediaType } : {}),
        ...(finalMediaUrl ? { mediaUrl: finalMediaUrl } : {}),
        ...(extractedMedia?.mediaId ? { mediaId: extractedMedia.mediaId } : {}),
        ...(extractedMedia?.mediaFilename ? { mediaFilename: extractedMedia.mediaFilename } : {}),
        ...(extractedMedia?.isSticker ? { isSticker: true } : {}),
        ...(outgoingLocation ? { location: outgoingLocation } : {}),
      });
      if (conv.messages.length > MAX_MESSAGES_PER_CHAT) {
        conv.messages = conv.messages.slice(-MAX_MESSAGES_PER_CHAT);
      }
      persistState();
      if (typeof broadcastSseEvent === 'function') {
        broadcastSseEvent({
          action: 'whatsapp_message',
          branchId: sseBranchId,
          conversation: conv,
        });
      }
    }
    return;
  }

  // Mensaje entrante de cliente
  if (eventType === 'message.received') {
    const obj = event.data?.object || {};
    if (obj.id && inboundMessageDedup.hasOrMark(`oct:${obj.id}`)) {
      return;
    }
    const fromPhone = isSocialEvent
      ? extractOctuviaSocialContactTarget(obj, detectedChannel, 'from')
      : extractOctuviaContactTarget(obj, 'from');
    if (!fromPhone) return;
    if (!isSocialEvent) {
      migrateCorruptedBsuidConversation(branchId, fromPhone, obj.conversation_id || null);
    }

    const profileName = isSocialEvent
      ? extractOctuviaSocialProfileName(obj, detectedChannel, fromPhone)
      : String(obj.contact?.name || (isWhatsAppUserId(fromPhone) ? fromPhone : `+${fromPhone}`)).trim();
    const content = obj.content || {};
    const msgType = String(obj.type || obj.message_type || content.type || 'text').toLowerCase();

    let userText = '';
    let buttonId = '';
    let mediaType = null;
    let mediaUrl = null;
    let mediaId = null;
    let mediaFilename = null;
    let incomingLocation = null;

    // Detectar ubicación GPS de forma incondicional antes de evaluar texto (cualquier estructura de Octuvia)
    const detectedCoords =
      findCoordinatesDeep(content.location || obj.location || content) ||
      (msgType === 'location' ? findCoordinatesDeep(obj) : null);

    if (detectedCoords || msgType === 'location') {
      const locLat = detectedCoords ? detectedCoords.lat : NaN;
      const locLng = detectedCoords ? detectedCoords.lng : NaN;
      let resolvedAddress = detectedCoords?.address || String(content.location?.address || content.address || '').trim();
      if (!resolvedAddress && Number.isFinite(locLat) && Number.isFinite(locLng)) {
        resolvedAddress = (await reverseGeocodeLocation(locLat, locLng)) || '';
      }
      if (Number.isFinite(locLat) && Number.isFinite(locLng)) {
        incomingLocation = {
          lat: locLat,
          lng: locLng,
          name: detectedCoords?.name || (resolvedAddress ? 'Ubicación detectada' : 'Ubicación compartida'),
          address: resolvedAddress,
        };
        userText = `Ubicación compartida: ${incomingLocation.address || incomingLocation.name || `${locLat}, ${locLng}`}`;
      } else {
        userText = String(resolvedAddress || 'Ubicación compartida');
      }
    } else if (msgType === 'text') {
      userText = String(content.text?.body || content.body || '');
    } else if (msgType === 'interactive' || msgType === 'interactive_reply' || msgType === 'flow_reply') {
      const inter =
        content.interactive_reply ||
        content.flow_reply ||
        content.interactive ||
        content;
      if (inter.button_reply) {
        buttonId = String(inter.button_reply.id || '');
        userText = String(inter.button_reply.title || buttonId);
      } else if (inter.list_reply) {
        buttonId = String(inter.list_reply.id || '');
        userText = String(inter.list_reply.title || buttonId);
      } else if (inter.id || inter.button_id || inter.row_id) {
        buttonId = String(inter.id || inter.button_id || inter.row_id || '');
        userText = String(inter.title || inter.text || inter.label || buttonId);
      } else if (inter.response_json || inter.body) {
        userText = String(
          inter.body ||
            (typeof inter.response_json === 'string'
              ? inter.response_json
              : JSON.stringify(inter.response_json))
        );
      } else {
        userText = String(inter.text || '[interactivo]');
      }
    } else if (msgType === 'button' || msgType === 'postback' || msgType === 'quick_reply') {
      const btnObj = content.button || content.postback || content.quick_reply || content;
      buttonId = String(btnObj?.payload || btnObj?.id || '');
      userText = String(btnObj?.text || btnObj?.title || buttonId);
    } else if (content.postback || content.quick_reply) {
      const btnObj = content.postback || content.quick_reply;
      buttonId = String(btnObj?.payload || btnObj?.id || '');
      userText = String(btnObj?.title || btnObj?.text || content.text?.body || content.body || buttonId);
    } else if (['image', 'sticker', 'video', 'audio', 'voice', 'ptt', 'document', 'file'].includes(msgType)) {
      const extracted = extractOctuviaMessageMedia(obj);
      if (extracted) {
        mediaType = extracted.mediaType;
        mediaUrl = extracted.mediaUrl;
        mediaId = extracted.mediaId || null;
        mediaFilename = extracted.mediaFilename;
        userText = extracted.caption || '';
      } else {
        userText = `[${msgType}]`;
      }
    } else if (msgType === 'unsupported') {
      const errDetail =
        content?.errors?.[0]?.title ||
        content?.errors?.[0]?.message ||
        obj?.errors?.[0]?.title ||
        '';
      userText = errDetail
        ? `⚠️ Tipo de mensaje no soportado por WhatsApp API (${errDetail})`
        : '⚠️ Mensaje no soportado por WhatsApp API (ej. ubicación en tiempo real o archivo de ver una sola vez)';
    } else {
      userText = `[${msgType}]`;
    }

    let isSticker = false;
    let contactCard = null;
    if (msgType === 'sticker') {
      isSticker = true;
    } else if (msgType === 'contacts' || msgType === 'contact') {
      const c0 = Array.isArray(content.contacts) ? content.contacts[0] : content.contact || content;
      const cName = c0?.name?.formatted_name || c0?.name?.first_name || c0?.name || 'Contacto compartido';
      const cPhone = Array.isArray(c0?.phones) ? c0.phones[0]?.phone || c0.phones[0]?.wa_id : c0?.phone || '';
      const cOrg = c0?.org?.company || '';
      contactCard = {
        name: String(cName),
        ...(cPhone ? { phone: String(cPhone) } : {}),
        ...(cOrg ? { organization: String(cOrg) } : {}),
      };
      userText = `Contacto compartido: ${contactCard.name}${contactCard.phone ? ` (${contactCard.phone})` : ''}`;
    }

    const cachedLocalMediaUrl =
      mediaType
        ? await cacheOctuviaMediaToDisk(creds, mediaUrl, mediaType, mediaFilename, obj.id, mediaId)
        : null;
    const finalMediaUrl = cachedLocalMediaUrl || mediaUrl;
    if (mediaType && !finalMediaUrl) {
      appendLog({
        direction: 'inbound',
        channelType: 'octuvia_media_debug',
        branchId,
        toPhone: fromPhone,
        summary: `Octuvia message.received sin URL (${mediaType}): ${JSON.stringify(obj?.content || obj).slice(0, 320)}`,
        status: 'failed',
      });
    }

    const nowIso = obj.created_at || new Date().toISOString();
    const nextWindowExpiresIso = new Date(Date.parse(nowIso) + 24 * 60 * 60 * 1000).toISOString();
    const convKey = isSocialEvent
      ? `${detectedChannel}_${branchId}_${fromPhone}`
      : `${branchId}:${fromPhone}`;
    let conv = state.conversations[convKey];
    if (!conv) {
      conv = {
        id: convKey,
        channel: detectedChannel,
        customerPhone: fromPhone,
        customerName: profileName,
        branchId,
        controlMode: 'bot',
        currentNodeId: 'welcome',
        pendingStep: null,
        cart: [],
        tags: [],
        unreadCount: 0,
        lastMessageAt: nowIso,
        lastCustomerMessageAt: nowIso,
        windowExpiresAt: nextWindowExpiresIso,
        ...(accountId ? { octuviaAccountId: accountId } : {}),
        ...(obj.conversation_id ? { octuviaConversationId: String(obj.conversation_id) } : {}),
        messages: [],
      };
      state.conversations[convKey] = conv;
    } else if (accountId && conv.octuviaAccountId && conv.octuviaAccountId !== accountId) {
      // El cliente escribió a un nuevo número/página conectado en Octuvia: reiniciar flujo y reactivar bot
      conv.octuviaAccountId = accountId;
      conv.controlMode = 'bot';
      conv.pausedUntil = undefined;
      conv.currentNodeId = 'welcome';
      conv.pendingStep = null;
    } else if (accountId && !conv.octuviaAccountId) {
      conv.octuviaAccountId = accountId;
    }
    if (!conv.channel) conv.channel = detectedChannel;

    conv.customerName = profileName;
    conv.lastMessageAt = nowIso;
    conv.lastCustomerMessageAt = nowIso;
    conv.windowExpiresAt = nextWindowExpiresIso;
    if (obj.conversation_id) conv.octuviaConversationId = String(obj.conversation_id);
    if (incomingLocation && Number.isFinite(incomingLocation.lat) && Number.isFinite(incomingLocation.lng)) {
      const gpsCov = evaluateGpsAgainstBranches(incomingLocation.lat, incomingLocation.lng);
      const addrStr =
        incomingLocation.address ||
        incomingLocation.name ||
        `${incomingLocation.lat.toFixed(5)}, ${incomingLocation.lng.toFixed(5)}`;
      const mapsRef = `https://maps.google.com/?q=${incomingLocation.lat},${incomingLocation.lng}`;
      const prevAddrs = Array.isArray(conv.savedAddresses) ? conv.savedAddresses : [];
      if (!prevAddrs.some((a) => a.reference === mapsRef || a.address === addrStr)) {
        conv.savedAddresses = [
          {
            label: gpsCov ? `GPS (${gpsCov.km} km)` : 'Ubicación WhatsApp',
            address: addrStr,
            reference: mapsRef,
          },
          ...prevAddrs,
        ].slice(0, 6);
      }
      if (gpsCov && gpsCov.branchId) {
        conv.nearestBranchInfo = gpsCov;
      }
    }
    if (obj.id && conv.messages.some((m) => m.id === obj.id)) {
      return;
    }
    const incomingMsgId = obj.id || `oct_in_${Date.now()}`;
    conv.unreadCount = (conv.unreadCount || 0) + 1;
    conv.messages.push({
      id: incomingMsgId,
      sender: 'customer',
      text: userText,
      timestamp: nowIso,
      ...(mediaType ? { mediaType } : {}),
      ...(finalMediaUrl ? { mediaUrl: finalMediaUrl } : {}),
      ...(mediaId ? { mediaId } : {}),
      ...(mediaFilename ? { mediaFilename } : {}),
      ...(isSticker ? { isSticker: true } : {}),
      ...(incomingLocation ? { location: incomingLocation } : {}),
      ...(contactCard ? { contactCard } : {}),
    });

    // Si el archivo aún estaba en status="processing" en Octuvia, reintentar en segundo plano 5s después
    if (mediaType && !finalMediaUrl && mediaId) {
      const retryApiKey = String(creds?.octuviaApiKey || resolveOctuviaApiKeyForSocial() || '').trim();
      if (retryApiKey) {
        setTimeout(() => {
          void cacheOctuviaMediaToDisk(
            { octuviaApiKey: retryApiKey },
            null,
            mediaType,
            mediaFilename,
            incomingMsgId,
            mediaId,
            accountId
          ).then((lateUrl) => {
            if (!lateUrl) return;
            const liveConv = state.conversations[convKey];
            if (!liveConv || !Array.isArray(liveConv.messages)) return;
            const msgTarget = liveConv.messages.find((m) => m.id === incomingMsgId);
            if (msgTarget && !msgTarget.mediaUrl) {
              msgTarget.mediaUrl = lateUrl;
              persistState();
              if (typeof broadcastSseEvent === 'function') {
                broadcastSseEvent({
                  action: 'whatsapp_message',
                  branchId: sseBranchId,
                  conversation: liveConv,
                });
              }
            }
          });
        }, 5000);
      }
    }
    const capturedContact = applySharedContactToConversation(conv, contactCard, userText);
    if (conv.messages.length > MAX_MESSAGES_PER_CHAT) {
      conv.messages = conv.messages.slice(-MAX_MESSAGES_PER_CHAT);
    }

    // Persistir y emitir al socket SSE de inmediato (sin esperar respuesta del bot/IA)
    persistState();
    if (typeof broadcastSseEvent === 'function') {
      broadcastSseEvent({
        action: 'whatsapp_message',
        branchId: sseBranchId,
        conversation: conv,
      });
    }

    if (checkAndAutoReactivateConversation(conv)) {
      appendLog({
        direction: 'inbound',
        channelType: 'chatbot_flow',
        branchId: conv.branchId || branchId,
        toPhone: fromPhone,
        summary: 'Bot reactivado automáticamente tras finalizar pausa humana / inactividad',
        status: 'received',
      });
    }

    if (conv.controlMode === 'human' && !options.skipBotReply) {
      const resumeLabel = conv.pausedUntil
        ? new Date(conv.pausedUntil).toLocaleTimeString('es-PE', { timeZone: 'America/Lima', hour: '2-digit', minute: '2-digit' })
        : '';
      appendLog({
        direction: 'inbound',
        channelType: 'chatbot_flow',
        branchId: conv.branchId || branchId,
        toPhone: fromPhone,
        summary: resumeLabel
          ? `Bot en pausa: un asesor tomó el chat (se reactiva a las ${resumeLabel})`
          : 'Bot en pausa: chat en modo asesor humano (devuélvelo al bot desde la Bandeja)',
        status: 'received',
      });
    }

    if (conv.controlMode === 'bot' && !options.skipBotReply) {
      const excludedMatch = isPhoneExcluded(fromPhone, state.config?.excludedPhones);
      if (excludedMatch) {
        appendLog({
          direction: 'outbound',
          channelType: 'bot_guard',
          branchId: conv.branchId || branchId,
          toPhone: fromPhone,
          summary: `Silenciado (número excluido del bot${excludedMatch.label ? `: ${excludedMatch.label}` : ''})`,
          status: 'received',
        });
        persistState();
        return;
      }

      if (
        isNonActionableAck({
          userText,
          buttonId,
          mediaType,
          isSticker,
          location: incomingLocation,
          conv,
        })
      ) {
        appendLog({
          direction: 'outbound',
          channelType: 'bot_guard',
          branchId: conv.branchId || branchId,
          toPhone: fromPhone,
          summary: `Silenciado (acuse corto / sticker): "${String(userText || '[sticker]').slice(0, 60)}"`,
          status: 'received',
        });
        persistState();
        return;
      }

      // Mostrar «escribiendo...» solo si la respuesta automática está activa (evita dejar '...' colgado cuando está desactivada)
      const preDecision = evaluateAutoReplySchedule(state.config, conv);
      if (conv.octuviaConversationId && preDecision.action !== 'skip') {
        const botTypingKey = String(creds?.octuviaApiKey || resolveOctuviaApiKeyForSocial() || '').trim();
        if (botTypingKey) {
          void sendOctuviaTyping(botTypingKey, conv.octuviaConversationId);
        }
      }

      turnCoordinator.enqueue(
        convKey,
        {
          userText,
          buttonId,
          mediaType,
          mediaUrl,
          incomingLocation,
          content,
          capturedContact,
          isSticker,
        },
        async ({ items, isCurrent }) => {
          if (!isCurrent() || conv.controlMode !== 'bot') return;
          const batch = mergeBatchedIncomingItems(items);
          const decision = evaluateAutoReplySchedule(state.config, conv);
          let reply = null;
          let stateMutated = false;

          if (decision.action === 'bot_flow') {
            const aiCfg = (state.config && state.config.aiAgent) || {};
            const wantsMultimodalAi =
              aiCfg.enabled &&
              ((batch.mediaType === 'audio' && Boolean(aiCfg.enableVoiceNotes) && Boolean(batch.mediaUrl)) ||
                (batch.mediaType === 'image' && Boolean(aiCfg.enablePaymentVoucherVision) && Boolean(batch.mediaUrl)));

            if (batch.incomingLocation) {
              const gpsCov = evaluateGpsAgainstBranches(batch.incomingLocation.lat, batch.incomingLocation.lng);
              const readableAddr =
                batch.incomingLocation.address ||
                batch.incomingLocation.name ||
                `${batch.incomingLocation.lat.toFixed(5)}, ${batch.incomingLocation.lng.toFixed(5)}`;
              const isPickupMode = conv.deliveryMode === 'pickup';
              conv.deliveryAddress = readableAddr;
              conv.lastGps = { lat: batch.incomingLocation.lat, lng: batch.incomingLocation.lng };
              conv.pendingStep = null;
              stateMutated = true;
              if (gpsCov) {
                conv.branchId = gpsCov.branchId;
                conv.deliveryFee = isPickupMode ? 0 : gpsCov.estimatedFee;
              }
              const altLines =
                gpsCov && Array.isArray(gpsCov.alternatives) && gpsCov.alternatives.length > 0
                  ? `\n📍 *Otras sedes:* ${gpsCov.alternatives.map((a) => `${a.branchName} (${a.km} km)`).join(' · ')}`
                  : '';
              const covText = gpsCov
                ? isPickupMode
                  ? `\n🏪 *Local más cercano para recojo:* *${gpsCov.branchName}* (${gpsCov.km} km)${gpsCov.branchAddress ? `\n📌 ${gpsCov.branchAddress}` : ''}${altLines}`
                  : gpsCov.withinCoverage
                    ? `\n✅ *Sucursal sugerida:* *${gpsCov.branchName}* (${gpsCov.km} km)\n🛵 *Delivery estimado:* S/ ${gpsCov.estimatedFee.toFixed(2)}${altLines}`
                    : `\n⚠️ Tu ubicación está a *${gpsCov.km} km* de *${gpsCov.branchName}* (fuera del radio habitual de ${gpsCov.maxKm} km). Un asesor puede confirmar cobertura.${altLines}`
                : '';

              if (Array.isArray(conv.cart) && conv.cart.length > 0) {
                const subtotal = conv.cart.reduce((s, i) => s + Number(i.unitPrice || 0) * Number(i.quantity || 1), 0);
                const fee = isPickupMode ? 0 : Number(conv.deliveryFee || 0);
                const total = subtotal + fee;
                reply = {
                  text: `📍 *¡Ubicación detectada y guardada!*\n*Dirección:* ${readableAddr}${covText}\n\n🧾 *Resumen de tu pedido:*\nSubtotal: S/ ${subtotal.toFixed(2)}${fee > 0 ? `\nDelivery: S/ ${fee.toFixed(2)}` : ''}\n💰 *Total: S/ ${total.toFixed(2)}*\n\nToca *Confirmar y Pagar* para generar tu link de pago.`,
                  interactiveType: 'buttons',
                  options: [
                    { id: 'action:finalize_order', label: '✅ Confirmar y Pagar' },
                    { id: 'node:branch_select', label: '🔄 Cambiar sucursal' },
                    { id: 'node:order_catalog', label: 'Agregar más' },
                  ],
                };
              } else {
                const personalizedUrl = buildPersonalizedStoreUrl(conv, state.config?.storefrontBaseUrl);
                reply = {
                  text: `📍 *¡Ubicación detectada y guardada!*\n*Dirección:* ${readableAddr}${covText}\n\nToca el botón para abrir nuestra *Tienda Online* con tu sucursal y dirección ya cargadas, elegir tus pizzas y pagar con *Tarjeta o Yape/Plin* 🍕🔥.`,
                  interactiveType: 'cta_url',
                  ctaUrl: personalizedUrl,
                  ctaLabel: '🍕 Abrir Tienda',
                  options: [],
                };
              }
            }

            let flowReply = null;
            if (!reply) {
              if (wantsMultimodalAi) {
                flowReply = { useAiAgent: true, nodeInstruction: '' };
              } else {
                // 1. Motor unificado: evaluar primero los Flujos publicados (Agente -> Flujos)
                const matchedFlowReply = evaluatePublishedAgentFlows({
                  conv,
                  userText: batch.capturedContact ? 'hola' : batch.userText,
                  buttonId: batch.buttonId,
                  config: state.config,
                });
                if (matchedFlowReply) {
                  flowReply = matchedFlowReply;
                } else {
                  // 2. Si ningún flujo publicado coincidió, evaluar Enrutador Carta-Only ($0)
                  const zeroCostCarta = tryZeroCostCartaOnlyRoute({
                    conv,
                    userText: batch.userText,
                    mediaType: batch.mediaType,
                    isSticker: batch.isSticker,
                  });
                  if (zeroCostCarta) {
                    reply = zeroCostCarta.reply;
                    appendLog({
                      direction: 'outbound',
                      channelType: 'chatbot_flow',
                      branchId: conv.branchId || branchId,
                      toPhone: fromPhone,
                      summary: `[Carta-Only $0 · ${zeroCostCarta.detection.reason}] Enviado botón /carta sin invocar IA`,
                      status: 'sent',
                    });
                  } else if (aiCfg.enabled) {
                    // 3. Si Agente IA está activo, responder con el Agente IA entrenado
                    flowReply = { useAiAgent: true, nodeInstruction: '' };
                  } else {
                    const hasAgentFlows =
                      Array.isArray(state.config?.agentFlows) && state.config.agentFlows.length > 0;
                    flowReply = hasAgentFlows
                      ? null
                      : safeBuildBotReply(conv, batch.capturedContact ? 'hola' : batch.userText, batch.buttonId);
                  }
                }
              }
            }
            if (batch.capturedContact && flowReply && flowReply.text && !flowReply.useAiAgent) {
              flowReply.text = `✅ ¡Gracias! Guardamos tu celular (+${batch.capturedContact.sharedPhone}).\n\n${flowReply.text}`;
            }

            if (flowReply && flowReply.useAiAgent) {
              let mediaData = null;
              if (batch.mediaUrl && (batch.mediaType === 'audio' || batch.mediaType === 'image')) {
                const fallbackMime =
                  batch.content?.[batch.mediaType]?.mime_type ||
                  (batch.mediaType === 'audio' ? 'audio/ogg' : 'image/jpeg');
                mediaData = await downloadOctuviaMediaAsBase64(creds, batch.mediaUrl, fallbackMime);
              }
              const invokeAi = () =>
                runAiAgentTurn({
                  conv,
                  userText: batch.userText,
                  mediaData,
                  location: batch.incomingLocation,
                  state,
                  nodeInstruction: flowReply.nodeInstruction || '',
                  onOrderCreated: (newOrder) => {
                    void persistWhatsAppOrderToPhp(newOrder);
                    if (typeof broadcastSseEvent === 'function') {
                      broadcastSseEvent({
                        action: 'whatsapp_order_created',
                        branchId: newOrder.tenantId || 'all',
                        order: newOrder,
                      });
                    }
                  },
                  onInvoiceEmitted: (invoiceRecord) => {
                    if (typeof broadcastSseEvent === 'function') {
                      broadcastSseEvent({
                        action: 'facturalo_invoice_emitted',
                        branchId: invoiceRecord.tenantId || 'all',
                        invoice: invoiceRecord,
                      });
                    }
                    const pdfLink = invoiceRecord.ticketPdfUrl || invoiceRecord.pdfUrl;
                    if (pdfLink && /^https?:\/\//i.test(pdfLink) && !pdfLink.includes('docs.facturalo.pe/demo-')) {
                      void sendMediaMessage(creds, conv.customerPhone, {
                        mediaType: 'document',
                        mediaUrl: pdfLink,
                        mediaFilename: `${invoiceRecord.serieNumero || 'comprobante'}.pdf`,
                        caption: `📄 Comprobante electrónico ${invoiceRecord.serieNumero} — Total: S/ ${Number(invoiceRecord.total || 0).toFixed(2)}`,
                      }).catch(() => {});
                    }
                  },
                  onCustomerAccountCreated: (account) => {
                    persistState();
                    appendLog({
                      direction: 'inbound',
                      channelType: 'webhook',
                      branchId: conv.branchId || branchId,
                      toPhone: account.phone || conv.customerPhone,
                      summary: `Cuenta cliente registrada por bot: ${account.fullName}${account.dni ? ` (DNI ${account.dni})` : ''}`,
                      status: 'received',
                    });
                    if (typeof broadcastSseEvent === 'function') {
                      broadcastSseEvent({
                        action: 'whatsapp_customer_created',
                        branchId: conv.branchId || 'all',
                        account,
                      });
                    }
                  },
                });

              let aiRes = null;
              try {
                aiRes = await invokeAi();
              } catch (aiErr) {
                console.warn('[OctuviaAiAgent] Reintentando tras error Gemini:', aiErr.message);
                if (isCurrent() && conv.controlMode === 'bot') {
                  await new Promise((r) => setTimeout(r, 600));
                  try {
                    aiRes = await invokeAi();
                  } catch (retryErr) {
                    console.warn('[OctuviaAiAgent] Fallback por error Gemini:', retryErr.message);
                  }
                }
              }

              if (!isCurrent() || conv.controlMode !== 'bot') {
                appendLog({
                  direction: 'outbound',
                  channelType: 'bot_guard',
                  branchId: conv.branchId || branchId,
                  toPhone: fromPhone,
                  summary: 'Respuesta descartada: llegó un nuevo mensaje o intervino un asesor',
                  status: 'received',
                });
                persistState();
                return;
              }

              if (aiRes && aiRes.ok && aiRes.noReply) {
                appendLog({
                  direction: 'outbound',
                  channelType: 'bot_guard',
                  branchId: conv.branchId || branchId,
                  toPhone: fromPhone,
                  summary: 'Silenciado por IA ([NO_REPLY] en cierre conversacional)',
                  status: 'received',
                });
                persistState();
                return;
              }

              if (aiRes && aiRes.ok && aiRes.replyText) {
                stateMutated = stateMutated || Boolean(aiRes.stateMutated);
                const ir = aiRes.interactiveReply || null;
                reply = {
                  text: aiRes.replyText,
                  interactiveType: (ir && ir.interactiveType) || 'text',
                  options: ir && Array.isArray(ir.options) ? ir.options : [],
                  ...(ir && ir.headerText ? { headerText: ir.headerText } : {}),
                  ...(ir && ir.footerText ? { footerText: ir.footerText } : {}),
                  ...(ir && ir.listButtonText ? { listButtonText: ir.listButtonText } : {}),
                  ...(ir && ir.ctaLabel ? { ctaLabel: ir.ctaLabel } : {}),
                  ...(ir && ir.ctaUrl ? { ctaUrl: ir.ctaUrl } : {}),
                  ...(Array.isArray(aiRes.extraReplies) && aiRes.extraReplies.length > 0
                    ? { _extraFlowReplies: aiRes.extraReplies }
                    : {}),
                };
              }
              if (!reply) {
                reply = buildSmartAiErrorFallback(conv);
              }
            } else if (!reply && flowReply) {
              reply = flowReply;
            }
          } else if (decision.action === 'away_reply') {
            conv.lastOffHoursReplyAt = decision.stampIso;
            reply = { text: decision.replyText, interactiveType: 'text', options: [] };
          } else if (decision.action === 'skip') {
            appendLog({
              direction: 'inbound',
              channelType: 'chatbot_flow',
              branchId: conv.branchId || branchId,
              toPhone: fromPhone,
              summary: `Flujo omitido (${decision.reason || 'auto_reply_disabled'}) — revisa Bot 24/7 y Sincronizar con servidor`,
              status: 'received',
            });
          }

          if (!reply || !isCurrent() || conv.controlMode !== 'bot') {
            persistState();
            return;
          }

          reply.text = sanitizeWhatsAppReply(reply.text);
          if (isAntiParaphraseEnabled() && !reply._matchedFlowId && !reply.mediaUrl) {
            const dupCheck = isParaphrasedDuplicateReply(reply.text, conv, { stateMutated });
            if (dupCheck.blocked) {
              appendLog({
                direction: 'outbound',
                channelType: 'bot_guard',
                branchId: conv.branchId || branchId,
                toPhone: fromPhone,
                summary: `Bloqueado por anti-parafraseo (${dupCheck.reason}, similitud ${Math.round(dupCheck.score * 100)}%)`,
                status: 'received',
              });
              persistState();
              return;
            }
          }

          const ctaDupCheck = reply._matchedFlowId
            ? { blocked: false, elapsedSeconds: 0 }
            : isDuplicateCtaUrlReply(reply, conv, {
                cooldownMs: getEffectiveCtaCooldownMs(),
                stateMutated,
                lastUserText: batch.userText,
              });
          if (ctaDupCheck.blocked) {
            appendLog({
              direction: 'outbound',
              channelType: 'bot_guard',
              branchId: conv.branchId || branchId,
              toPhone: fromPhone,
              summary: `Bloqueado por cooldown CTA /carta (ya enviado hace ${ctaDupCheck.elapsedSeconds}s)`,
              status: 'received',
            });
            persistState();
            return;
          }

          if (reply._typingSeconds && reply._typingSeconds > 0 && conv.octuviaConversationId) {
            const typKey = String(creds?.octuviaApiKey || resolveOctuviaApiKeyForSocial() || '').trim();
            if (typKey) void sendOctuviaTyping(typKey, conv.octuviaConversationId);
            await new Promise((r) => setTimeout(r, Math.min(15000, reply._typingSeconds * 1000)));
            if (!isCurrent() || conv.controlMode !== 'bot') return;
          }

          let sendRes;
          try {
            if (isSocialEvent) {
              sendRes = await sendMetaSocialMessage(
                detectedChannel,
                fromPhone,
                {
                  text: reply.text,
                  interactiveType: reply.interactiveType,
                  options: reply.options,
                  ctaUrl: reply.ctaUrl,
                  ctaLabel: reply.ctaLabel,
                  headerText: reply.headerText,
                  footerText: reply.footerText,
                  listButtonText: reply.listButtonText,
                  mediaType: reply.mediaType,
                  mediaUrl: reply.mediaUrl,
                  mediaFilename: reply.mediaFilename,
                  carouselCards: reply.carouselCards,
                },
                null,
                { octuviaAccountId: accountId, octuviaApiKey: creds?.octuviaApiKey || '' }
              );
            } else {
              sendRes = await sendInteractiveOrText(
                creds,
                fromPhone,
                reply.text,
                reply.interactiveType,
                reply.options,
                null,
                {
                  ctaUrl: reply.ctaUrl,
                  ctaLabel: reply.ctaLabel,
                  headerText: reply.headerText,
                  footerText: reply.footerText,
                  listButtonText: reply.listButtonText,
                  mediaType: reply.mediaType,
                  mediaUrl: reply.mediaUrl,
                  mediaFilename: reply.mediaFilename,
                  carouselCards: reply.carouselCards,
                  flowMeta: reply.flowMeta,
                  locationMode: reply.locationMode,
                  location: reply.location,
                  contactCard: reply.contactCard,
                  callMeta: reply.callMeta,
                  productMeta: reply.productMeta,
                  catalogMeta: reply.catalogMeta,
                }
              );
            }
          } catch (sendErr) {
            sendRes = { ok: false, simulated: false, error: sendErr?.message || 'Error enviando respuesta por Octuvia' };
          }
          const octBotMsgId = sendRes.messageId || `bot_${Date.now()}`;
          const persistedOctBotMediaUrl =
            reply.mediaUrl && reply.mediaType && String(reply.mediaUrl).startsWith('data:')
              ? saveDataUrlMediaToDisk(reply.mediaUrl, reply.mediaType, reply.mediaFilename, octBotMsgId) || reply.mediaUrl
              : reply.mediaUrl;
          conv.messages.push({
            id: octBotMsgId,
            sender: 'bot',
            text: reply.text,
            timestamp: new Date().toISOString(),
            status: sendRes.ok ? 'sent' : 'failed',
            ...(sendRes.ok ? {} : { errorMessage: sendRes.error || 'Error al entregar por WhatsApp API' }),
            interactiveType: reply.interactiveType,
            headerText: reply.headerText,
            footerText: reply.footerText,
            listButtonText: reply.listButtonText,
            buttons: reply.interactiveType === 'buttons' || reply.interactiveType === 'list' ? reply.options : [],
            ctaUrl: reply.ctaUrl,
            ctaLabel: reply.ctaLabel,
            ...(reply.mediaType ? { mediaType: reply.mediaType } : {}),
            ...(persistedOctBotMediaUrl ? { mediaUrl: persistedOctBotMediaUrl } : {}),
            ...(reply.mediaFilename ? { mediaFilename: reply.mediaFilename } : {}),
            carouselCards: reply.carouselCards,
            flowMeta: reply.flowMeta,
            location: reply.location,
            contactCard: reply.contactCard,
            callMeta: reply.callMeta,
            productMeta: reply.productMeta,
            catalogMeta: reply.catalogMeta,
          });
          if (reply.createdOrder) {
            state.orders = [reply.createdOrder, ...(Array.isArray(state.orders) ? state.orders : [])].slice(0, 120);
            void persistWhatsAppOrderToPhp(reply.createdOrder);
            if (typeof broadcastSseEvent === 'function') {
              broadcastSseEvent({
                action: 'whatsapp_order_created',
                branchId: sseBranchId,
                order: reply.createdOrder,
              });
            }
          }
          appendLog({
            direction: 'outbound',
            channelType: 'chatbot_flow',
            branchId: conv.branchId || branchId,
            toPhone: fromPhone,
            summary: reply.text.slice(0, 120),
            status: sendRes.ok ? 'sent' : sendRes.simulated ? 'simulated' : 'failed',
            errorMessage: sendRes.ok ? undefined : sendRes.error,
          });
          persistState();
          if (typeof broadcastSseEvent === 'function') {
            broadcastSseEvent({
              action: 'whatsapp_message',
              branchId: sseBranchId,
              conversation: conv,
            });
          }

          if (Array.isArray(reply._extraFlowReplies) && reply._extraFlowReplies.length > 0) {
            for (const extra of reply._extraFlowReplies) {
              if (!isCurrent() || conv.controlMode !== 'bot') break;
              if (extra._typingSeconds && extra._typingSeconds > 0 && conv.octuviaConversationId) {
                const typKey = String(creds?.octuviaApiKey || resolveOctuviaApiKeyForSocial() || '').trim();
                if (typKey) void sendOctuviaTyping(typKey, conv.octuviaConversationId);
                await new Promise((r) => setTimeout(r, Math.min(15000, extra._typingSeconds * 1000)));
              }
              if (!isCurrent() || conv.controlMode !== 'bot') break;
              try {
                const extraRes = isSocialEvent
                  ? await sendMetaSocialMessage(
                      detectedChannel,
                      fromPhone,
                      {
                        text: extra.text,
                        interactiveType: extra.interactiveType,
                        options: extra.options,
                        ctaUrl: extra.ctaUrl,
                        ctaLabel: extra.ctaLabel,
                        listButtonText: extra.listButtonText,
                        mediaType: extra.mediaType,
                        mediaUrl: extra.mediaUrl,
                        mediaFilename: extra.mediaFilename,
                        carouselCards: extra.carouselCards,
                      },
                      null,
                      { octuviaAccountId: accountId, octuviaApiKey: creds?.octuviaApiKey || '' }
                    )
                  : await sendInteractiveOrText(
                      creds,
                      fromPhone,
                      extra.text,
                      extra.interactiveType,
                      extra.options,
                      null,
                      {
                        ctaUrl: extra.ctaUrl,
                        ctaLabel: extra.ctaLabel,
                        listButtonText: extra.listButtonText,
                        mediaType: extra.mediaType,
                        mediaUrl: extra.mediaUrl,
                        mediaFilename: extra.mediaFilename,
                      }
                    );
                const extraMsgId = extraRes?.messageId || `bot_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
                const persistedExtraMediaUrl =
                  extra.mediaUrl && extra.mediaType && String(extra.mediaUrl).startsWith('data:')
                    ? saveDataUrlMediaToDisk(extra.mediaUrl, extra.mediaType, extra.mediaFilename, extraMsgId) || extra.mediaUrl
                    : extra.mediaUrl;
                conv.messages.push({
                  id: extraMsgId,
                  sender: 'bot',
                  text: extra.text,
                  timestamp: new Date().toISOString(),
                  status: extraRes?.ok ? 'sent' : 'failed',
                  ...(extra.interactiveType ? { interactiveType: extra.interactiveType } : {}),
                  ...(extra.ctaLabel ? { ctaLabel: extra.ctaLabel } : {}),
                  ...(extra.ctaUrl ? { ctaUrl: extra.ctaUrl } : {}),
                  ...(extra.listButtonText ? { listButtonText: extra.listButtonText } : {}),
                  ...(extra.mediaType ? { mediaType: extra.mediaType } : {}),
                  ...(persistedExtraMediaUrl ? { mediaUrl: persistedExtraMediaUrl } : {}),
                  ...(extra.mediaFilename ? { mediaFilename: extra.mediaFilename } : {}),
                  ...(Array.isArray(extra.options) && extra.options.length > 0 ? { buttons: extra.options } : {}),
                });
                persistState();
                if (typeof broadcastSseEvent === 'function') {
                  broadcastSseEvent({
                    action: 'whatsapp_message',
                    branchId: sseBranchId,
                    conversation: conv,
                  });
                }
              } catch {
                // continuar con siguiente paso
              }
            }
          }
        },
        {
          immediate: Boolean(buttonId || incomingLocation),
          debounceMs: getEffectiveDebounceMs(),
        }
      );
    } else if (!options.skipBotReply && conv.controlMode !== 'bot') {
      appendLog({
        direction: 'inbound',
        channelType: 'chatbot_flow',
        branchId: conv.branchId || branchId,
        toPhone: fromPhone,
        summary: `Flujo en pausa: chat en modo asesor humano (${conv.pausedUntil ? `hasta ${conv.pausedUntil}` : 'manual — pulsa Reactivar Bot'})`,
        status: 'received',
      });
    }

    persistState();
    if (typeof broadcastSseEvent === 'function') {
      broadcastSseEvent({
        action: 'whatsapp_message',
        branchId: conv.branchId || 'all',
        conversation: conv,
      });
    }
    return;
  }

  // Reacciones, ediciones y borrados (coexistencia / WhatsApp)
  if (['message.reaction', 'message.revoked', 'message.edited'].includes(eventType)) {
    const obj = event.data?.object || {};
    const targetMsgId = String(
      obj.message_id || obj.id || obj.platform_message_id || ''
    ).trim();
    let updatedConv = null;

    if (targetMsgId) {
      for (const conv of Object.values(state.conversations)) {
        if (!conv || !Array.isArray(conv.messages)) continue;
        const found = conv.messages.find(
          (m) => m.id === targetMsgId || (obj.platform_message_id && m.id === obj.platform_message_id)
        );
        if (!found) continue;

        if (eventType === 'message.revoked') {
          found.isDeleted = true;
          found.text = 'Este mensaje fue eliminado';
          updatedConv = conv;
        } else if (eventType === 'message.edited') {
          const nextText = obj.content?.text?.body || obj.text?.body || '';
          if (nextText) {
            found.text = String(nextText);
            updatedConv = conv;
          }
        } else if (eventType === 'message.reaction') {
          const emoji = String(obj.emoji || obj.reaction?.emoji || '').trim();
          const action = String(obj.action || (emoji ? 'added' : 'removed')).toLowerCase();
          const current = Array.isArray(found.reactions) ? [...found.reactions] : [];
          if (action === 'removed') {
            found.reactions = emoji ? current.filter((r) => r !== emoji) : [];
          } else if (emoji && !current.includes(emoji)) {
            found.reactions = [...current, emoji];
          }
          updatedConv = conv;
        }
        break;
      }
    }

    if (updatedConv) {
      persistState();
      if (typeof broadcastSseEvent === 'function') {
        broadcastSseEvent({
          action: 'whatsapp_message',
          branchId: sseBranchId,
          conversation: updatedConv,
        });
      }
    }
    return;
  }

  // Otros eventos relevantes de cuenta, plantillas o alertas WhatsApp (account.*, whatsapp.*, template.*)
  if (eventType.startsWith('account.') || eventType.startsWith('whatsapp.') || eventType.startsWith('template.')) {
    const obj = event.data?.object || {};
    const detail =
      obj.name && obj.status
        ? ` (${obj.name}: ${obj.status})`
        : obj.whatsapp?.quality_rating
          ? ` (calidad: ${obj.whatsapp.quality_rating})`
          : obj.status
            ? ` (${obj.status})`
            : '';
    const isCriticalAlert =
      eventType === 'account.reauthorization_required' ||
      eventType === 'account.disconnected' ||
      eventType === 'whatsapp.number.suspended' ||
      eventType === 'whatsapp.number.declined' ||
      eventType === 'whatsapp.number.action_required';

    // Si llega account.connected en modo centralizado, actualizar al nuevo número conectado automáticamente
    if (
      eventType === 'account.connected' &&
      obj.id &&
      state.config?.centralizedCredentials &&
      state.config.numberMode !== 'per_branch'
    ) {
      state.config.centralizedCredentials.octuviaAccountId = String(obj.id);
      if (obj.whatsapp?.phone_number) {
        state.config.centralizedCredentials.displayPhoneNumber = String(obj.whatsapp.phone_number);
      }
    }

    const summary = `Evento Octuvia: ${eventType}${detail}`;
    appendLog({
      direction: 'inbound',
      channelType: 'webhook',
      branchId,
      toPhone: accountId || 'octuvia',
      summary,
      status: isCriticalAlert ? 'failed' : 'received',
    });
    persistState();
    if (typeof broadcastSseEvent === 'function') {
      if (isCriticalAlert) {
        broadcastSseEvent({
          action: 'whatsapp_account_alert',
          branchId: sseBranchId,
          accountId,
          eventType,
          reason: event.data?.reason || detail || '',
        });
      }
      broadcastSseEvent({
        action: 'whatsapp_octuvia_event',
        branchId: sseBranchId,
        eventType,
        accountId,
        summary,
        isCritical: isCriticalAlert,
      });
    }
  }
}

async function handleWhatsAppRoute(req, res, parsedUrl, pathname, maxBodyBytes, broadcastSseEvent, routeContext = {}) {
  // 1. Verificación oficial de Webhook Meta (GET)
  if (pathname === '/api/whatsapp/webhook' && req.method === 'GET') {
    const mode = String(parsedUrl.query['hub.mode'] || '');
    const token = String(parsedUrl.query['hub.verify_token'] || '');
    const challenge = String(parsedUrl.query['hub.challenge'] || '');
    const validTokens = getAllVerifyTokens();

    if (mode === 'subscribe' && challenge && (validTokens.length === 0 || validTokens.includes(token))) {
      res.writeHead(200, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end(challenge);
      return true;
    }
    res.writeHead(403, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ ok: false, error: 'Invalid Meta verify token' }));
    return true;
  }

  // 2. Recepción de mensajes y estados desde Meta (POST — WhatsApp, Messenger e Instagram)
  if (pathname === '/api/whatsapp/webhook' && req.method === 'POST') {
    try {
      const rawBuf = await readBodyBuffer(req, maxBodyBytes);
      const body = JSON.parse(rawBuf.toString('utf8') || '{}');
      const objectType = String(body.object || '').toLowerCase();
      const entries = Array.isArray(body.entry) ? body.entry : [];
      const isSocialMeta = objectType === 'page' || objectType === 'instagram';

      if (isSocialMeta) {
        const centralSecret = state.config?.centralizedCredentials?.appSecret || '';
        if (centralSecret) {
          const sig = String(req.headers['x-hub-signature-256'] || '');
          if (!verifyMetaSignature(rawBuf, sig, centralSecret)) {
            appendLog({
              direction: 'inbound',
              channelType: 'webhook',
              branchId: 'central',
              toPhone: objectType,
              summary: `Firma X-Hub-Signature-256 inválida en webhook ${objectType}`,
              status: 'failed',
              errorMessage: 'Invalid X-Hub-Signature-256',
            });
            persistState();
            res.writeHead(401, { 'Content-Type': 'application/json' });
            res.end(JSON.stringify({ ok: false, error: 'Invalid X-Hub-Signature-256' }));
            return true;
          }
        }
      } else {
        for (const entry of entries) {
          const changes = Array.isArray(entry.changes) ? entry.changes : [];
          for (const change of changes) {
            const val = change.value || {};
            const incomingPhoneNumberId = val?.metadata?.phone_number_id || '';
            const resolved = resolveCredentials(null, incomingPhoneNumberId);
            const creds = resolved ? resolved.creds : null;

            if (creds && !is360Dialog(creds) && creds.appSecret) {
              const sig = String(req.headers['x-hub-signature-256'] || '');
              if (!verifyMetaSignature(rawBuf, sig, creds.appSecret)) {
                appendLog({
                  direction: 'inbound',
                  channelType: 'webhook',
                  branchId: resolved?.branchId || 'central',
                  toPhone: incomingPhoneNumberId || 'webhook',
                  summary: 'Firma X-Hub-Signature-256 inválida (revisa App Secret)',
                  status: 'failed',
                  errorMessage: 'Invalid X-Hub-Signature-256',
                });
                persistState();
                res.writeHead(401, { 'Content-Type': 'application/json' });
                res.end(JSON.stringify({ ok: false, error: 'Invalid X-Hub-Signature-256' }));
                return true;
              }
            }
          }
        }
      }

      // Responder 200 OK de inmediato a Meta y procesar en segundo plano
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ ok: true }));

      if (isSocialMeta) {
        void processMetaSocialWebhookEntries(objectType, entries, broadcastSseEvent).catch((err) => {
          console.warn(`[WhatsAppEngine] Error procesando webhook ${objectType} en segundo plano:`, err.message);
        });
      } else {
        void processWebhookEntries(entries, broadcastSseEvent).catch((err) => {
          console.warn('[WhatsAppEngine] Error procesando webhook en segundo plano:', err.message);
        });
      }
    } catch (err) {
      res.writeHead(400, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ ok: false, error: err.message }));
    }
    return true;
  }

  // 2B. Recepción de webhooks firmados desde Octuvia API (POST)
  if (pathname === '/api/whatsapp/octuvia-webhook' && req.method === 'POST') {
    try {
      const rawBuf = await readBodyBuffer(req, maxBodyBytes);
      const rawStr = rawBuf.toString('utf8');
      const secrets = getAllOctuviaWebhookSecrets();

      if (secrets.length > 0) {
        const checks = secrets.map((sec) => checkOctuviaSignature(rawStr, req.headers, sec));
        const valid = checks.some((c) => c.ok);
        if (!valid) {
          const expired = checks.some((c) => c.reason === 'expired');
          appendLog({
            direction: 'inbound',
            channelType: 'webhook',
            branchId: 'central',
            toPhone: 'octuvia',
            summary: expired
              ? 'Evento Octuvia reintentado con timestamp de más de 6 h (descartado)'
              : 'Firma X-Octuvia-Signature no coincide: el Webhook Secret guardado no corresponde al endpoint de Octuvia',
            status: 'failed',
            errorMessage: expired ? 'Expired X-Octuvia-Timestamp' : 'Invalid X-Octuvia-Signature (secret mismatch)',
          });
          persistState();
          res.writeHead(401, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ ok: false, error: 'Invalid X-Octuvia-Signature' }));
          return true;
        }
      }

      const event = JSON.parse(rawStr || '{}');
      const headerEventId = String(req.headers['x-octuvia-event-id'] || '').trim();
      if (headerEventId && !event.id) {
        event.id = headerEventId;
      }

      // Responder 200 OK de inmediato a Octuvia y procesar en segundo plano
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ ok: true }));

      void processOctuviaWebhookEvent(event, broadcastSseEvent).catch((err) => {
        console.warn('[OctuviaWebhook] Error procesando evento en segundo plano:', err.message);
      });
    } catch (err) {
      res.writeHead(400, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ ok: false, error: err.message }));
    }
    return true;
  }

  // 2C. Servir archivos multimedia cacheados localmente desde webhooks de Octuvia (GET) con auto-recuperación si falta en disco
  if (pathname.startsWith('/api/whatsapp/octuvia-media/') && req.method === 'GET') {
    const rawName = decodeURIComponent(pathname.slice('/api/whatsapp/octuvia-media/'.length) || '');
    const safeName = path.basename(rawName);
    if (!safeName || safeName !== rawName || !/^[a-zA-Z0-9._-]+$/.test(safeName)) {
      res.writeHead(400, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ ok: false, error: 'Nombre de archivo inválido' }));
      return true;
    }
    let resolvedFilePath = path.join(OCTUVIA_MEDIA_DIR, safeName);
    let resolvedFileName = safeName;

    // 1) Si no existe exacto, buscar mismo baseId con otra extensión en disco (ej. .m4a vs .ogg o .jpeg vs .jpg)
    if (!fs.existsSync(resolvedFilePath)) {
      const baseId = safeName.replace(/\.[^.]+$/, '');
      if (baseId && fs.existsSync(OCTUVIA_MEDIA_DIR)) {
        try {
          const alt = fs.readdirSync(OCTUVIA_MEDIA_DIR).find((f) => f.startsWith(`${baseId}.`));
          if (alt) {
            resolvedFileName = alt;
            resolvedFilePath = path.join(OCTUVIA_MEDIA_DIR, alt);
          }
        } catch {
          // noop
        }
      }

      // 2) Auto-recuperación en vivo desde Octuvia API si el archivo no está en disco
      const forceRetry = /(?:^|[?&])retry=1(?:&|$)/.test(String(req.url || ''));
      const cachedMissUntil = forceRetry ? 0 : octuviaMediaMissingCache.get(safeName) || 0;
      const isNegativeCached = cachedMissUntil > Date.now();
      let debugProbe = [];
      let debugFoundConv = false;
      let debugFoundMsg = false;
      if (!fs.existsSync(resolvedFilePath) && !isNegativeCached && baseId) {
        try {
          let foundConv = null;
          let foundMsg = null;
          for (const conv of Object.values(state.conversations || {})) {
            if (!conv || !Array.isArray(conv.messages)) continue;
            const m = conv.messages.find(
              (item) =>
                item &&
                (item.id === baseId ||
                  (typeof item.mediaUrl === 'string' && item.mediaUrl.includes(safeName)))
            );
            if (m) {
              foundConv = conv;
              foundMsg = m;
              break;
            }
          }
          debugFoundConv = Boolean(foundConv);
          debugFoundMsg = Boolean(foundMsg);
          if (foundMsg?.mediaUnavailable && !forceRetry) {
            octuviaMediaMissingCache.set(safeName, Date.now() + 24 * 60 * 60 * 1000);
            debugProbe.push('cached_unavailable');
          } else {
            const resolvedCreds = resolveCredentials(
              foundConv?.branchId || null,
              foundConv?.phoneNumberId || null,
              foundConv?.octuviaAccountId || null
            );
            const apiKey = String(
              resolvedCreds?.creds?.octuviaApiKey || resolveOctuviaApiKeyForSocial() || ''
            ).trim();
            if (!apiKey) {
              debugProbe.push('no_api_key');
            } else {
              let mediaIdToFetch = String(foundMsg?.mediaId || '').trim();
              let directUrlToFetch = '';
              if (!mediaIdToFetch && foundConv?.octuviaConversationId) {
                const cmResp = await fetchOctuvia(
                  `${OCTUVIA_API_BASE}/conversations/${encodeURIComponent(String(foundConv.octuviaConversationId))}/messages?limit=50`,
                  { headers: { Authorization: `Bearer ${apiKey}` } },
                  10000
                ).catch(() => null);
                debugProbe.push(`conv_msgs:${cmResp ? cmResp.status : 'err'}`);
                if (cmResp && cmResp.ok) {
                  const cmJson = await cmResp.json().catch(() => ({}));
                  const list = Array.isArray(cmJson?.data) ? cmJson.data : [];
                  const matchedRm = list.find((rm) => String(rm?.id || '') === baseId);
                  if (matchedRm) {
                    const ext = extractOctuviaMessageMedia(matchedRm);
                    if (ext?.mediaId) mediaIdToFetch = ext.mediaId;
                    if (ext?.mediaUrl) directUrlToFetch = ext.mediaUrl;
                  }
                }
              }
              if (!mediaIdToFetch && !directUrlToFetch && baseId.startsWith('msg_')) {
                const msgResp = await fetchOctuvia(
                  `${OCTUVIA_API_BASE}/messages/${encodeURIComponent(baseId)}`,
                  { headers: { Authorization: `Bearer ${apiKey}` } },
                  10000
                ).catch(() => null);
                debugProbe.push(`msg_get:${msgResp ? msgResp.status : 'err'}`);
                if (msgResp && msgResp.ok) {
                  const msgJson = await msgResp.json().catch(() => ({}));
                  const rm = msgJson?.data || msgJson;
                  if (rm) {
                    const ext = extractOctuviaMessageMedia(rm);
                    if (ext?.mediaId) mediaIdToFetch = ext.mediaId;
                    if (ext?.mediaUrl) directUrlToFetch = ext.mediaUrl;
                  }
                }
              }
              const probeOut = [];
              if (mediaIdToFetch || directUrlToFetch) {
                const recoveredUrl = await cacheOctuviaMediaToDisk(
                  { octuviaApiKey: apiKey },
                  directUrlToFetch,
                  foundMsg?.mediaType || 'document',
                  foundMsg?.mediaFilename || safeName,
                  baseId,
                  mediaIdToFetch || null,
                  foundConv?.octuviaAccountId || null,
                  probeOut
                );
                debugProbe.push(...probeOut);
                if (recoveredUrl) {
                  if (isDirectOctuviaCdnUrl(recoveredUrl)) {
                    octuviaMediaMissingCache.delete(safeName);
                    if (foundMsg && (foundMsg.mediaUrl !== recoveredUrl || foundMsg.mediaUnavailable)) {
                      foundMsg.mediaUrl = recoveredUrl;
                      foundMsg.mediaUnavailable = false;
                      persistState();
                    }
                    res.writeHead(302, { Location: recoveredUrl, 'Cache-Control': 'public, max-age=3600' });
                    res.end();
                    return true;
                  }
                  const recBase = path.basename(decodeURIComponent(recoveredUrl.split('?')[0]));
                  const recPath = path.join(OCTUVIA_MEDIA_DIR, recBase);
                  if (fs.existsSync(recPath)) {
                    resolvedFileName = recBase;
                    resolvedFilePath = recPath;
                    octuviaMediaMissingCache.delete(safeName);
                    if (foundMsg && (foundMsg.mediaUrl !== recoveredUrl || foundMsg.mediaUnavailable)) {
                      foundMsg.mediaUrl = recoveredUrl;
                      foundMsg.mediaUnavailable = false;
                      persistState();
                    }
                  }
                }
              } else {
                debugProbe.push('no_media_id_or_url');
              }
              if (!fs.existsSync(resolvedFilePath)) {
                const permanentlyUnavailable = probeOut.some(
                  (p) => p === 'media:failed' || p === 'media:expired' || p.endsWith(':410')
                );
                octuviaMediaMissingCache.set(
                  safeName,
                  Date.now() + (permanentlyUnavailable ? 24 * 60 * 60 * 1000 : 30 * 1000)
                );
                if (permanentlyUnavailable && foundMsg && !foundMsg.mediaUnavailable) {
                  foundMsg.mediaUnavailable = true;
                  persistState();
                }
              }
            }
          }
        } catch (err) {
          debugProbe.push(`err:${err?.message || 'unknown'}`);
        }
      }
    }

    if (!fs.existsSync(resolvedFilePath)) {
      res.writeHead(404, { 'Content-Type': 'application/json' });
      res.end(
        JSON.stringify({
          ok: false,
          error: 'Archivo multimedia no encontrado',
          debug: {
            file: safeName,
            foundConv: debugFoundConv,
            foundMsg: debugFoundMsg,
            probe: debugProbe,
          },
        })
      );
      return true;
    }
    try {
      const stat = fs.statSync(resolvedFilePath);
      const totalSize = stat.size;
      const mimeType = guessMimeFromExt(resolvedFileName);
      const rangeHeader = String(req.headers.range || '').trim();
      if (rangeHeader && rangeHeader.startsWith('bytes=')) {
        const [startStr, endStr] = rangeHeader.replace(/^bytes=/, '').split('-');
        const start = startStr ? Math.max(0, parseInt(startStr, 10) || 0) : 0;
        const end = endStr ? Math.min(totalSize - 1, parseInt(endStr, 10) || totalSize - 1) : totalSize - 1;
        if (start <= end && start < totalSize) {
          const chunkSize = end - start + 1;
          res.writeHead(206, {
            'Content-Type': mimeType,
            'Content-Range': `bytes ${start}-${end}/${totalSize}`,
            'Accept-Ranges': 'bytes',
            'Content-Length': chunkSize,
            'Cache-Control': 'public, max-age=604800',
          });
          fs.createReadStream(resolvedFilePath, { start, end }).pipe(res);
          return true;
        }
      }
      res.writeHead(200, {
        'Content-Type': mimeType,
        'Accept-Ranges': 'bytes',
        'Content-Length': totalSize,
        'Cache-Control': 'public, max-age=604800',
      });
      fs.createReadStream(resolvedFilePath).pipe(res);
    } catch (err) {
      res.writeHead(500, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ ok: false, error: err.message }));
    }
    return true;
  }

  // 2C-bis. Resolver y cachear on-demand un archivo multimedia de Octuvia por msgId
  if (pathname === '/api/whatsapp/resolve-media' && req.method === 'POST') {
    try {
      const rawBuf = await readBodyBuffer(req, maxBodyBytes);
      const body = JSON.parse(rawBuf.toString('utf8') || '{}');
      const convId = String(body.convId || '').trim();
      const msgId = String(body.msgId || '').trim();
      const branchId = String(body.branchId || '').trim();
      const conv = convId && state.conversations ? state.conversations[convId] : null;
      const targetMsg = conv && Array.isArray(conv.messages) ? conv.messages.find((m) => m.id === msgId) : null;
      const resolvedCreds = resolveCredentials(branchId || conv?.branchId || null, null);
      const creds = resolvedCreds ? resolvedCreds.creds : null;

      if (!creds || !creds.octuviaApiKey) {
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ ok: false, error: 'Sin credenciales de Octuvia activas en el servidor' }));
        return true;
      }

      const apiKey = String(creds.octuviaApiKey).trim();
      let candidateUrl = targetMsg?.mediaUrl || '';
      let candidateMediaId = null;
      let rawOctuviaSample = null;
      const probeStatuses = [];

      // 1) Si conocemos octuviaConversationId, consultar GET /v1/conversations/{id}/messages?limit=50
      if (!candidateUrl && conv?.octuviaConversationId) {
        try {
          const cmResp = await fetchOctuvia(
            `${OCTUVIA_API_BASE}/conversations/${encodeURIComponent(String(conv.octuviaConversationId))}/messages?limit=50`,
            { headers: { Authorization: `Bearer ${apiKey}` } },
            10000
          );
          probeStatuses.push(`conv_msgs:${cmResp.status}`);
          if (cmResp.ok) {
            const cmJson = await cmResp.json().catch(() => ({}));
            const list = Array.isArray(cmJson?.data) ? cmJson.data : [];
            const matchedRm = list.find((rm) => String(rm?.id || '') === msgId);
            if (matchedRm) {
              rawOctuviaSample = matchedRm;
              const ext = extractOctuviaMessageMedia(matchedRm);
              if (ext?.mediaUrl) candidateUrl = ext.mediaUrl;
              if (ext?.mediaId) candidateMediaId = ext.mediaId;
            }
          }
        } catch {
          probeStatuses.push('conv_msgs:err');
        }
      }

      // 2) Si aún no hay URL, buscar el evento original en GET /v1/events?limit=50
      if (!candidateUrl) {
        try {
          const evResp = await fetchOctuvia(
            `${OCTUVIA_API_BASE}/events?limit=50`,
            { headers: { Authorization: `Bearer ${apiKey}` } },
            10000
          );
          probeStatuses.push(`events:${evResp.status}`);
          if (evResp.ok) {
            const evJson = await evResp.json().catch(() => ({}));
            const evList = Array.isArray(evJson?.data) ? evJson.data : [];
            const matchedEv = evList.find((ev) => String(ev?.data?.object?.id || ev?.object?.id || '') === msgId);
            if (matchedEv) {
              const evObj = matchedEv?.data?.object || matchedEv?.object || matchedEv;
              rawOctuviaSample = rawOctuviaSample || evObj;
              const ext = extractOctuviaMessageMedia(evObj);
              if (ext?.mediaUrl) candidateUrl = ext.mediaUrl;
              if (ext?.mediaId) candidateMediaId = ext.mediaId;
            }
          }
        } catch {
          probeStatuses.push('events:err');
        }
      }

      const resolvedUrl = await cacheOctuviaMediaToDisk(
        creds,
        candidateUrl,
        targetMsg?.mediaType || body.mediaType || 'document',
        targetMsg?.mediaFilename || body.mediaFilename || null,
        msgId,
        candidateMediaId || targetMsg?.mediaId || null,
        conv?.octuviaAccountId || creds?.octuviaAccountId || null,
        probeStatuses
      );

      if (resolvedUrl) {
        if (targetMsg) {
          targetMsg.mediaUrl = resolvedUrl;
          persistState();
          if (typeof broadcastSseEvent === 'function') {
            broadcastSseEvent({
              action: 'whatsapp_message',
              branchId: conv?.branchId || branchId || 'all',
              conversation: conv,
            });
          }
        }
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ ok: true, mediaUrl: resolvedUrl }));
        return true;
      }

      const debugSnippet = rawOctuviaSample
        ? JSON.stringify({
            id: rawOctuviaSample.id,
            type: rawOctuviaSample.type,
            content: rawOctuviaSample.content,
            attachments: rawOctuviaSample.attachments,
            media: rawOctuviaSample.media,
            probes: probeStatuses,
          }).slice(0, 600)
        : `msgId=${msgId} convOctId=${conv?.octuviaConversationId || 'none'} probes=${probeStatuses.join(',')}`;

      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(
        JSON.stringify({
          ok: false,
          error: `Octuvia no devolvió enlace descargable (${debugSnippet})`,
          debug: debugSnippet,
        })
      );
    } catch (err) {
      res.writeHead(500, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ ok: false, error: err?.message || 'Error resolviendo media' }));
    }
    return true;
  }

  // 3. Sincronizar configuración, flujos, catálogo, Gemini y pedidos desde el ERP
  if (pathname === '/api/whatsapp/config' && req.method === 'POST') {
    try {
      const rawBuf = await readBodyBuffer(req, maxBodyBytes);
      const payload = JSON.parse(rawBuf.toString('utf8') || '{}');
      if (payload.config) {
        const prevFlows = Array.isArray(state.config?.agentFlows) ? state.config.agentFlows : undefined;
        state.config = {
          ...payload.config,
          agentFlows: Array.isArray(payload.config.agentFlows) ? payload.config.agentFlows : prevFlows,
        };
      }
      if (typeof payload.brandName === 'string') state.brandName = payload.brandName;
      if (payload.companyProfile && typeof payload.companyProfile === 'object') {
        state.companyProfile = payload.companyProfile;
      }
      if (payload.geminiConfig && typeof payload.geminiConfig === 'object') {
        state.geminiConfig = payload.geminiConfig;
      }
      if (payload.facturaloConfig && typeof payload.facturaloConfig === 'object') {
        state.facturaloConfig = payload.facturaloConfig;
      }
      if (Array.isArray(payload.catalog)) state.catalog = payload.catalog;
      if (Array.isArray(payload.branches)) state.branches = payload.branches;
      if (Array.isArray(payload.orders)) state.orders = payload.orders;
      if (Array.isArray(payload.customerAccounts)) {
        if (!Array.isArray(state.customerAccounts)) state.customerAccounts = [];
        const mergedById = new Map();
        for (const a of state.customerAccounts) {
          if (a && a.id) mergedById.set(a.id, a);
        }
        for (const a of payload.customerAccounts) {
          if (!a || !a.id) continue;
          const prev = mergedById.get(a.id);
          if (prev) {
            const prevTime = Date.parse(prev.updatedAt || prev.createdAt || 0) || 0;
            const nextTime = Date.parse(a.updatedAt || a.createdAt || 0) || 0;
            const prevPts = Math.max(0, Number(prev.points || 0));
            const nextPts = Math.max(0, Number(a.points || 0));
            const keepServerPoints = prevTime > nextTime || (prevTime === nextTime && prevPts > nextPts);
            mergedById.set(a.id, {
              ...prev,
              ...a,
              points: keepServerPoints ? prevPts : nextPts,
              updatedAt: keepServerPoints ? prev.updatedAt || a.updatedAt : a.updatedAt || prev.updatedAt,
            });
          } else {
            mergedById.set(a.id, a);
          }
        }
        state.customerAccounts = Array.from(mergedById.values()).slice(0, 2000);
      }
      persistState();
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(
        JSON.stringify({
          ok: true,
          syncedAt: new Date().toISOString(),
          customerAccounts: Array.isArray(state.customerAccounts) ? state.customerAccounts : [],
        })
      );
    } catch (err) {
      res.writeHead(400, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ ok: false, error: err.message }));
    }
    return true;
  }

  // 3B. Pausar o reactivar el bot manualmente en una conversación específica
  if (pathname === '/api/whatsapp/control-mode' && req.method === 'POST') {
    try {
      const rawBuf = await readBodyBuffer(req, maxBodyBytes);
      const { conversationId = '', customerPhone = '', mode = 'human' } = JSON.parse(rawBuf.toString('utf8') || '{}');
      const nextMode = mode === 'bot' ? 'bot' : 'human';
      const cleanId = String(conversationId || '').trim();
      const cleanPhone = normalizePhone(customerPhone);
      let updatedConv = null;

      for (const conv of Object.values(state.conversations)) {
        const matchId = cleanId && (conv.id === cleanId || conv.octuviaConversationId === cleanId);
        const matchPhone = cleanPhone && normalizePhone(conv.customerPhone) === cleanPhone;
        if (matchId || matchPhone) {
          conv.controlMode = nextMode;
          if (nextMode === 'human') {
            conv.pausedUntil = null;
          }
          updatedConv = conv;
        }
      }

      if (updatedConv) {
        persistState();
        if (typeof broadcastSseEvent === 'function') {
          broadcastSseEvent({
            action: 'whatsapp_message',
            branchId: updatedConv.branchId || 'all',
            conversation: updatedConv,
          });
        }
      }
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ ok: true, mode: nextMode, updated: Boolean(updatedConv) }));
    } catch (err) {
      res.writeHead(400, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ ok: false, error: err.message }));
    }
    return true;
  }

  // 3C-bis. Obtener métricas reales por flujo (Estilo Kommo)
  if (pathname === '/api/whatsapp/agent-flows/metrics' && req.method === 'GET') {
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ ok: true, metrics: getFlowMetricsSnapshot() }));
    return true;
  }

  // 3C. Guardar flujos del módulo Agente -> Flujos
  if (pathname === '/api/whatsapp/agent-flows' && req.method === 'POST') {
    try {
      const rawBuf = await readBodyBuffer(req, Math.max(maxBodyBytes, 24 * 1024 * 1024));
      const { flows } = JSON.parse(rawBuf.toString('utf8') || '{}');
      if (!state.config || typeof state.config !== 'object') state.config = {};
      if (Array.isArray(flows)) {
        const reqOrigin = String(req.headers?.origin || '').trim().replace(/\/+$/, '');
        const normalizedFlows = flows.map((f) => {
          if (!f || !Array.isArray(f.steps)) return f;
          return {
            ...f,
            steps: f.steps.map((st) => {
              if (!st || !st.mediaUrl || typeof st.mediaUrl !== 'string') return st;
              const trimmed = st.mediaUrl.trim();
              if (trimmed.startsWith('/')) {
                return { ...st, mediaUrl: resolvePublicMediaUrl(trimmed, reqOrigin) };
              }
              return st;
            }),
          };
        });
        state.config.agentFlows = normalizedFlows;
        if (flows.some((f) => f && !f.isDraft) && state.config.autoReplyEnabled === undefined) {
          state.config.autoReplyEnabled = true;
        }
        persistState();
      }
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ ok: true, count: Array.isArray(flows) ? flows.length : 0 }));
    } catch (err) {
      res.writeHead(400, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ ok: false, error: err.message }));
    }
    return true;
  }

  // 3A-bis. Listar cuentas de clientes registradas por el bot WhatsApp
  if (pathname === '/api/whatsapp/customer-accounts' && req.method === 'GET') {
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(
      JSON.stringify({
        ok: true,
        accounts: Array.isArray(state.customerAccounts) ? state.customerAccounts : [],
      })
    );
    return true;
  }

  // 3A-bis2. Consultar datos registrados del cliente para auto-rellenar el Webview (/carta)
  if (pathname === '/api/whatsapp/webview-customer' && req.method === 'GET') {
    const rawPhone = String((parsedUrl && parsedUrl.query && parsedUrl.query.phone) || (parsedUrl && parsedUrl.searchParams && parsedUrl.searchParams.get('phone')) || '').trim();
    const rawChatId = String((parsedUrl && parsedUrl.query && parsedUrl.query.chatId) || (parsedUrl && parsedUrl.searchParams && parsedUrl.searchParams.get('chatId')) || '').trim();
    const cleanPhone = normalizePhone(rawPhone);
    const cleanChatId = normalizePhone(rawChatId);
    let customer = null;
    if (cleanPhone || cleanChatId) {
      const matchedConv = Object.values(state.conversations).find((c) => {
        if (!c || (c.channel || 'whatsapp') !== 'whatsapp') return false;
        const cp = normalizePhone(c.customerPhone);
        const sp = normalizePhone(c.sharedPhone || '');
        const ap = normalizePhone(c.customerAccount?.phone || '');
        if (cleanChatId && (cp === cleanChatId || sp === cleanChatId)) return true;
        if (!cleanPhone) return false;
        if (isWhatsAppUserId(cleanPhone)) return cp === cleanPhone;
        const last9 = cleanPhone.slice(-9);
        return (
          (cp && !isWhatsAppUserId(cp) && cp.slice(-9) === last9) ||
          (sp && sp.slice(-9) === last9) ||
          (ap && ap.slice(-9) === last9)
        );
      });
      const accounts = Array.isArray(state.customerAccounts) ? state.customerAccounts : [];
      const targetDigits =
        cleanPhone && !isWhatsAppUserId(cleanPhone)
          ? cleanPhone.replace(/\D/g, '')
          : String(matchedConv?.sharedPhone || matchedConv?.customerAccount?.phone || '').replace(/\D/g, '');
      const targetLast9 = targetDigits.length >= 9 ? targetDigits.slice(-9) : '';
      const phoneMatches = accounts.filter((a) => {
        if (!a) return false;
        if (matchedConv?.customerAccountId && a.id === matchedConv.customerAccountId) return true;
        const ad = String(a.phone || '').replace(/\D/g, '');
        return targetLast9.length >= 9 && ad.length >= 9 && ad.slice(-9) === targetLast9;
      });
      phoneMatches.sort((a, b) => {
        const ta = Date.parse(a.updatedAt || a.createdAt || 0) || 0;
        const tb = Date.parse(b.updatedAt || b.createdAt || 0) || 0;
        if (tb !== ta) return tb - ta;
        return Number(b.points || 0) - Number(a.points || 0);
      });
      const matchedAcc = phoneMatches[0] || null;
      const bestAccountPoints = phoneMatches.reduce((maxP, a) => {
        const t = Date.parse(a.updatedAt || a.createdAt || 0) || 0;
        const bestT = Date.parse(matchedAcc?.updatedAt || matchedAcc?.createdAt || 0) || 0;
        if (t >= bestT) return Math.max(maxP, Number(a.points || 0));
        return maxP;
      }, Number(matchedAcc?.points || 0));
      if (matchedAcc) {
        const defAddr = Array.isArray(matchedAcc.addresses)
          ? matchedAcc.addresses.find((a) => a.isDefault) || matchedAcc.addresses[0]
          : null;
        customer = {
          id: matchedAcc.id,
          fullName: matchedAcc.fullName || matchedConv?.customerName || '',
          phone: matchedAcc.phone || matchedConv?.sharedPhone || '',
          dni: matchedAcc.dni || '',
          email: matchedAcc.email || '',
          points: Math.max(0, Number(bestAccountPoints || 0)),
          address: defAddr?.streetAddress || matchedConv?.savedAddresses?.[0]?.address || '',
          reference: defAddr?.reference || matchedConv?.savedAddresses?.[0]?.reference || '',
        };
      } else if (matchedConv) {
        const bestConvPhone =
          matchedConv.customerAccount?.phone ||
          matchedConv.sharedPhone ||
          (isWhatsAppUserId(matchedConv.customerPhone) ? '' : matchedConv.customerPhone) ||
          (cleanPhone && !isWhatsAppUserId(cleanPhone) ? cleanPhone : '');
        const rawConvName = matchedConv.customerAccount?.fullName || matchedConv.customerName || '';
        const cleanConvName =
          rawConvName && !String(rawConvName).startsWith('+') && !isWhatsAppUserId(String(rawConvName))
            ? rawConvName
            : '';
        customer = {
          fullName: cleanConvName,
          phone: bestConvPhone,
          dni: matchedConv.customerAccount?.dni || '',
          email: matchedConv.customerAccount?.email || '',
          points: Math.max(0, Number(matchedConv.customerAccount?.points || 0)),
          address: matchedConv.comandaVirtual?.address || matchedConv.deliveryAddress || matchedConv.savedAddresses?.[0]?.address || '',
          reference: matchedConv.comandaVirtual?.reference || matchedConv.savedAddresses?.[0]?.reference || '',
        };
      }
    }
    res.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
    res.end(JSON.stringify({ ok: true, customer }));
    return true;
  }

  // 3A-bis3. Ajustar saldo centralizado de sellos/puntos de fidelización desde el Panel CRM (ERP staff)
  if (pathname === '/api/whatsapp/loyalty/adjust' && req.method === 'POST') {
    try {
      const rawBuf = await readBodyBuffer(req, maxBodyBytes);
      const body = JSON.parse(rawBuf.toString('utf8') || '{}');
      const rawPhone = String(body.phone || '').trim();
      const phoneDigits = rawPhone.replace(/\D/g, '');
      const last9 = phoneDigits.length >= 9 ? phoneDigits.slice(-9) : '';
      const delta = Math.max(-500, Math.min(500, Math.round(Number(body.delta || 0))));
      if (!last9 || delta === 0) {
        res.writeHead(400, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ ok: false, error: 'Teléfono válido (9 dígitos) y delta distinto de 0 son requeridos.' }));
        return true;
      }
      const nowIso = new Date().toISOString();
      if (!Array.isArray(state.customerAccounts)) state.customerAccounts = [];
      const matchingAccounts = state.customerAccounts.filter((a) => {
        if (!a) return false;
        const ad = String(a.phone || '').replace(/\D/g, '');
        return ad.length >= 9 && ad.slice(-9) === last9;
      });
      matchingAccounts.sort((a, b) => (Date.parse(b.updatedAt || b.createdAt || 0) || 0) - (Date.parse(a.updatedAt || a.createdAt || 0) || 0));
      let acc = matchingAccounts[0] || null;
      if (!acc) {
        acc = {
          id: `acc_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
          fullName: String(body.customerName || 'Cliente').trim() || 'Cliente',
          phone: rawPhone,
          points: 0,
          createdAt: nowIso,
        };
        state.customerAccounts.push(acc);
      }
      const nextPoints = Math.max(0, Number(acc.points || 0) + delta);
      acc.points = nextPoints;
      acc.updatedAt = nowIso;
      for (const extraAcc of matchingAccounts) {
        extraAcc.points = nextPoints;
        extraAcc.updatedAt = nowIso;
      }

      for (const c of Object.values(state.conversations)) {
        if (!c) continue;
        const cDigits = String(c.sharedPhone || c.customerAccount?.phone || c.customerPhone || '').replace(/\D/g, '');
        if (c.customerAccountId === acc.id || (cDigits.length >= 9 && cDigits.slice(-9) === last9)) {
          c.customerAccountId = acc.id;
          c.customerAccount = {
            ...(c.customerAccount || {}),
            id: acc.id,
            fullName: acc.fullName || c.customerName || 'Cliente',
            phone: acc.phone || rawPhone,
            points: acc.points,
          };
        }
      }
      persistState();
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ ok: true, points: acc.points, accountId: acc.id }));
    } catch (err) {
      res.writeHead(400, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ ok: false, error: err?.message || 'Error ajustando sellos' }));
    }
    return true;
  }

  // 3A-ter. Sincronizar Comanda Virtual y Pedido Confirmado desde el Webview móvil (/carta)
  if (pathname === '/api/whatsapp/webview-comanda' && req.method === 'POST') {
    try {
      const rawBuf = await readBodyBuffer(req, maxBodyBytes);
      const body = JSON.parse(rawBuf.toString('utf8') || '{}');
      const incomingChannel =
        body.channel === 'facebook' || body.channel === 'instagram' ? body.channel : 'whatsapp';
      const isSocialChannel = incomingChannel === 'facebook' || incomingChannel === 'instagram';
      const rawChatId = String(body.chatId || '').trim();
      const cleanChatId = isSocialChannel ? rawChatId : normalizePhone(rawChatId);
      const cleanPhone = normalizePhone(body.customerPhone || body.phone || '') || (isSocialChannel ? '' : cleanChatId);
      const targetBranch = String(body.branchId || (state.branches[0] && state.branches[0].id) || 'tenant-1');
      const incomingItems = Array.isArray(body.items) ? body.items : [];
      if ((!cleanPhone && !cleanChatId) || incomingItems.length === 0) {
        res.writeHead(400, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ ok: false, error: 'Falta teléfono o productos en la comanda.' }));
        return true;
      }

      const primaryTarget = cleanChatId || cleanPhone;
      const convKey = isSocialChannel
        ? `${incomingChannel}_${targetBranch}_${primaryTarget}`
        : `${targetBranch}:${primaryTarget}`;
      let conv = state.conversations[convKey];
      if (!conv && isSocialChannel) {
        conv = Object.values(state.conversations).find((c) => {
          if (!c || c.channel !== incomingChannel) return false;
          const cp = String(c.customerPhone || '').trim();
          return Boolean(cleanChatId && cp === cleanChatId);
        });
      }
      if (!conv && !isSocialChannel && rawChatId) {
        conv = Object.values(state.conversations).find(
          (c) =>
            c &&
            (c.channel === 'facebook' || c.channel === 'instagram') &&
            String(c.customerPhone || '').trim() === rawChatId
        );
      }
      if (!conv && !isSocialChannel) {
        conv = Object.values(state.conversations).find((c) => {
          if (!c || (c.channel || 'whatsapp') !== 'whatsapp') return false;
          const cp = normalizePhone(c.customerPhone);
          const sp = normalizePhone(c.sharedPhone || '');
          const ap = normalizePhone(c.customerAccount?.phone || '');
          if (cleanChatId && (cp === cleanChatId || sp === cleanChatId)) return true;
          if (!cleanPhone) return false;
          if (isWhatsAppUserId(cleanPhone)) return cp === cleanPhone;
          const last9 = cleanPhone.slice(-9);
          return (
            (cp && !isWhatsAppUserId(cp) && cp.slice(-9) === last9) ||
            (sp && sp.slice(-9) === last9) ||
            (ap && ap.slice(-9) === last9)
          );
        });
      }
      const nowIso = new Date().toISOString();
      if (!conv) {
        conv = {
          id: convKey,
          channel: incomingChannel,
          customerPhone: isSocialChannel ? primaryTarget : cleanPhone,
          ...(isSocialChannel && cleanPhone ? { sharedPhone: cleanPhone } : {}),
          customerName: String(
            body.customerName ||
              (isSocialChannel
                ? `${incomingChannel === 'instagram' ? 'Instagram' : 'Messenger'} ${String(primaryTarget).slice(-4)}`
                : isWhatsAppUserId(cleanPhone)
                  ? cleanPhone
                  : `+${cleanPhone}`)
          ).trim(),
          branchId: targetBranch,
          controlMode: 'bot',
          currentNodeId: 'welcome',
          pendingStep: null,
          cart: [],
          tags: ['Webview Carta'],
          unreadCount: 1,
          lastMessageAt: nowIso,
          messages: [],
        };
        state.conversations[convKey] = conv;
      }
      const convIsSocial = conv.channel === 'facebook' || conv.channel === 'instagram';

      // Completar con datos registrados del cliente si existen en state.customerAccounts
      const accounts = Array.isArray(state.customerAccounts) ? state.customerAccounts : [];
      const registeredAcc = accounts.find((a) => {
        if (!a) return false;
        if (conv.customerAccountId && a.id === conv.customerAccountId) return true;
        const ad = String(a.phone || '').replace(/\D/g, '');
        const reqDigits = String(body.customerPhone || cleanPhone || '').replace(/\D/g, '');
        return ad.length >= 9 && reqDigits.length >= 9 && ad.slice(-9) === reqDigits.slice(-9);
      });

      const resolvedName = String(
        body.customerName ||
          registeredAcc?.fullName ||
          conv.customerAccount?.fullName ||
          (!isGenericSocialName(conv.customerName) ? conv.customerName : '') ||
          (convIsSocial ? 'Cliente Redes' : 'Cliente WhatsApp')
      ).trim();
      const resolvedPhone = String(
        body.customerPhone || registeredAcc?.phone || conv.sharedPhone || conv.customerAccount?.phone || cleanPhone
      ).trim();
      const resolvedDni = String(body.customerDni || registeredAcc?.dni || conv.customerAccount?.dni || '').trim();
      const resolvedEmail = String(body.customerEmail || registeredAcc?.email || conv.customerAccount?.email || '').trim();

      if (resolvedName && !isGenericSocialName(resolvedName)) {
        conv.customerName = resolvedName;
      }
      if (convIsSocial && resolvedPhone) {
        conv.sharedPhone = resolvedPhone;
      }
      if (body.address && String(body.address).trim()) {
        conv.deliveryAddress = String(body.address).trim();
      }
      if (registeredAcc && !conv.customerAccountId) {
        conv.customerAccountId = registeredAcc.id;
        conv.customerAccount = {
          id: registeredAcc.id,
          fullName: resolvedName || registeredAcc.fullName,
          phone: resolvedPhone || registeredAcc.phone,
          dni: resolvedDni || registeredAcc.dni || undefined,
          email: resolvedEmail || registeredAcc.email || undefined,
          points: Number(registeredAcc.points || 0),
          createdAt: registeredAcc.createdAt,
        };
      } else if (!registeredAcc && resolvedName && resolvedPhone) {
        const newAcc = {
          id: `acc_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
          fullName: resolvedName,
          phone: resolvedPhone,
          ...(resolvedDni ? { dni: resolvedDni } : {}),
          ...(resolvedEmail ? { email: resolvedEmail } : {}),
          points: 0,
          createdAt: nowIso,
        };
        if (!Array.isArray(state.customerAccounts)) state.customerAccounts = [];
        state.customerAccounts.push(newAcc);
        conv.customerAccountId = newAcc.id;
        conv.customerAccount = newAcc;
      }

      const normalizedItems = incomingItems.slice(0, 40).map((it, idx) => ({
        id: String(it.id || `wv_${Date.now()}_${idx}`),
        productId: String(it.productId || ''),
        baseProductName: String(it.baseProductName || it.productName || 'Producto'),
        productName: String(it.productName || it.baseProductName || 'Producto'),
        sizeName: it.sizeName ? String(it.sizeName) : undefined,
        halfAndHalf: it.halfAndHalf || null,
        subOptions: Array.isArray(it.subOptions) ? it.subOptions : undefined,
        extras: Array.isArray(it.extras) ? it.extras : undefined,
        notes: it.notes ? String(it.notes) : undefined,
        unitPrice: Number(it.unitPrice || 0),
        quantity: Math.max(1, Math.min(50, Math.round(Number(it.quantity || 1)))),
      }));

      const subtotal = Number(
        normalizedItems.reduce((s, i) => s + Number(i.unitPrice || 0) * Number(i.quantity || 1), 0).toFixed(2)
      );
      const deliveryType = body.deliveryType === 'recojo' ? 'recojo' : 'delivery';
      const deliveryFee = deliveryType === 'recojo' ? 0 : Number(conv.deliveryFee || 0);
      const isConfirmed = Boolean(body.confirmedOrder && body.confirmedOrder.orderNumber);

      conv.cart = isConfirmed ? [] : normalizedItems;
      conv.comandaVirtual = {
        status: isConfirmed ? 'confirmed' : 'ready_to_confirm',
        deliveryType,
        address: body.address ? String(body.address).trim() : conv.comandaVirtual?.address,
        reference: body.reference ? String(body.reference).trim() : conv.comandaVirtual?.reference,
        paymentMethod: ['culqi', 'mercadopago', 'flow', 'yape_plin', 'efectivo', 'tarjeta', 'transferencia'].includes(
          body.paymentMethod
        )
          ? body.paymentMethod
          : conv.comandaVirtual?.paymentMethod || 'yape_plin',
        deliveryFee,
        subtotal,
        total: Number((subtotal + deliveryFee).toFixed(2)),
        ...(isConfirmed ? { confirmedOrderNumber: String(body.confirmedOrder.orderNumber) } : {}),
        updatedAt: nowIso,
      };
      conv.lastMessageAt = nowIso;

      let updatedLoyaltyPoints = null;
      if (isConfirmed) {
        // Actualizar saldo centralizado de sellos/puntos en el servidor (única fuente de verdad para WhatsApp, IG, FB y Web)
        const loyaltyEarned = Math.max(0, Math.min(100, Math.round(Number(body.loyaltyPointsEarned || 0))));
        const loyaltySpent = Math.max(0, Math.min(1000, Math.round(Number(body.loyaltyPointsSpent || 0))));
        const targetPhoneLast9 = String(resolvedPhone || cleanPhone || '').replace(/\D/g, '').slice(-9);
        if ((loyaltyEarned > 0 || loyaltySpent > 0) && targetPhoneLast9.length >= 9) {
          if (!Array.isArray(state.customerAccounts)) state.customerAccounts = [];
          const matchingLoyaltyAccs = state.customerAccounts.filter((a) => {
            if (!a) return false;
            if (conv.customerAccountId && a.id === conv.customerAccountId) return true;
            const ad = String(a.phone || '').replace(/\D/g, '');
            return ad.length >= 9 && ad.slice(-9) === targetPhoneLast9;
          });
          matchingLoyaltyAccs.sort(
            (a, b) => (Date.parse(b.updatedAt || b.createdAt || 0) || 0) - (Date.parse(a.updatedAt || a.createdAt || 0) || 0)
          );
          let loyaltyAcc = matchingLoyaltyAccs[0] || null;
          if (!loyaltyAcc) {
            loyaltyAcc = {
              id: `acc_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
              fullName: resolvedName || 'Cliente',
              phone: resolvedPhone || cleanPhone,
              points: 0,
              createdAt: nowIso,
            };
            state.customerAccounts.push(loyaltyAcc);
          }
          const currentPts = Math.max(0, Number(loyaltyAcc.points || 0));
          const safeSpent = currentPts >= loyaltySpent ? loyaltySpent : 0;
          const nextPts = Math.max(0, currentPts - safeSpent + loyaltyEarned);
          loyaltyAcc.points = nextPts;
          loyaltyAcc.updatedAt = nowIso;
          for (const extraAcc of matchingLoyaltyAccs) {
            extraAcc.points = nextPts;
            extraAcc.updatedAt = nowIso;
          }
          updatedLoyaltyPoints = nextPts;
          conv.customerAccountId = loyaltyAcc.id;
          conv.customerAccount = {
            ...(conv.customerAccount || {}),
            id: loyaltyAcc.id,
            fullName: loyaltyAcc.fullName || resolvedName,
            phone: loyaltyAcc.phone || resolvedPhone,
            points: nextPts,
          };
          for (const c of Object.values(state.conversations)) {
            if (!c || c.id === conv.id) continue;
            const cDigits = String(c.sharedPhone || c.customerAccount?.phone || c.customerPhone || '').replace(/\D/g, '');
            if (c.customerAccountId === loyaltyAcc.id || (cDigits.length >= 9 && cDigits.slice(-9) === targetPhoneLast9)) {
              c.customerAccountId = loyaltyAcc.id;
              c.customerAccount = {
                ...(c.customerAccount || {}),
                id: loyaltyAcc.id,
                fullName: loyaltyAcc.fullName || c.customerName || 'Cliente',
                phone: loyaltyAcc.phone || resolvedPhone,
                points: nextPts,
              };
            }
          }
        }

        const finalOrder = {
          ...body.confirmedOrder,
          customerName: resolvedName,
          customerPhone: resolvedPhone,
          ...(resolvedDni ? { customerDni: resolvedDni } : {}),
          paymentStatus: body.paymentStatus || body.confirmedOrder.paymentStatus || 'pagado',
        };
        conv.linkedOrderNumber = String(finalOrder.orderNumber);
        if (!state.orders.some((o) => o.orderNumber === finalOrder.orderNumber)) {
          state.orders.unshift({
            id: finalOrder.id,
            orderNumber: finalOrder.orderNumber,
            status: finalOrder.status || 'recibido',
            paymentStatus: finalOrder.paymentStatus || 'pagado',
            paymentMethod: finalOrder.paymentMethod || body.paymentMethod || '',
            total: Number(finalOrder.total || subtotal),
            customerName: finalOrder.customerName,
            customerPhone: finalOrder.customerPhone,
            tenantId: finalOrder.tenantId || targetBranch,
            driverName: '',
            items: normalizedItems.map((i) => `${i.quantity}x ${i.productName}`),
            createdAt: finalOrder.createdAt || nowIso,
          });
        }
        void persistWhatsAppOrderToPhp(finalOrder);

        // Enviar confirmación automática DESDE EL NEGOCIO (API WhatsApp) al chat del cliente con el detalle completo
        const incomingSummaryText = typeof body.summaryText === 'string' ? body.summaryText.trim() : '';
        const fallbackItemLines = normalizedItems.map((it, idx) => {
          const lineTotal = Number(it.unitPrice || 0) * Number(it.quantity || 1);
          return `${idx + 1}. *${it.quantity}x ${it.productName}* — *S/ ${lineTotal.toFixed(2)}*`;
        });
        const confirmText =
          incomingSummaryText ||
          [
            `Listo *${resolvedName}*, tu pedido *#${String(finalOrder.orderNumber || '').replace(/^#+/, '')}* quedó confirmado ✓`,
            '━━━━━━━━━━━━━━━━━━━━',
            ...fallbackItemLines,
            '━━━━━━━━━━━━━━━━━━━━',
            deliveryType === 'recojo'
              ? `▪ *Entrega:* Recojo en sucursal`
              : `▪ *Entrega:* Delivery — ${body.address || 'Por confirmar'}`,
            `▪ *Pago:* ${String(finalOrder.paymentMethod || body.paymentMethod || 'Confirmado')}${body.paymentReference ? ` · ${body.paymentReference}` : ''}`,
            `*TOTAL A PAGAR: S/ ${Number(finalOrder.total || subtotal).toFixed(2)}*`,
            '',
            'Ya enviamos tu pedido a cocina. Te avisaremos cada etapa por aquí.',
          ].join('\n');

        let whatsappSent = false;
        let whatsappError = '';

        // Si el pedido viene de Facebook Messenger o Instagram, enviar el detalle completo del pedido + botón "Ver mi pedido" al mismo canal
        if (convIsSocial) {
          const cleanOrderCode = String(finalOrder.orderNumber || '').replace(/^#+/, '');
          const storeBaseUrl = String(state.config?.storefrontBaseUrl || 'https://pizzakhalessi.com')
            .trim()
            .replace(/\/+$/, '');
          const phoneDigitsOnly = String(resolvedPhone || '').replace(/\D+/g, '');
          const fallbackK = phoneDigitsOnly.length >= 4 ? `?k=${phoneDigitsOnly.slice(-4)}` : '';
          const publicOrderUrl = resolveSafeCtaUrl(
            typeof body.publicOrderUrl === 'string' && body.publicOrderUrl.trim()
              ? body.publicOrderUrl.trim()
              : `${storeBaseUrl}/pedido/${encodeURIComponent(cleanOrderCode)}${fallbackK}`,
            conv
          );

          // Preferir el account_id actualmente configurado en Meta/Octuvia (evita usar un acc_... viejo tras cambiar de API)
          const activeSocialCfg = state.config?.metaSocialChannels || {};
          const preferredSocialAccId =
            conv.channel === 'instagram'
              ? String(activeSocialCfg.instagramOctuviaAccountId || '').trim() || conv.octuviaAccountId || ''
              : String(activeSocialCfg.facebookOctuviaAccountId || '').trim() || conv.octuviaAccountId || '';
          if (preferredSocialAccId && conv.octuviaAccountId !== preferredSocialAccId) {
            conv.octuviaAccountId = preferredSocialAccId;
          }

          // 1) Enviar detalle completo del pedido (productos, entrega, pago y total)
          const detailSendRes = await sendMetaSocialMessage(
            conv.channel,
            conv.customerPhone,
            { text: confirmText },
            null,
            { octuviaAccountId: preferredSocialAccId }
          );
          if (detailSendRes?.ok) {
            conv.messages.push({
              id: detailSendRes?.messageId || `wv_social_det_${Date.now()}`,
              sender: 'bot',
              senderName: 'Bot Carta Express',
              text: confirmText,
              timestamp: nowIso,
              status: 'sent',
            });
          }

          // 2) Enviar botón interactivo "Ver mi pedido" con acceso al ticket digital en vivo
          const orderTotalFormatted = Number(finalOrder.total || subtotal).toFixed(2);
          const orderCtaText = [
            `✅ *Pedido #${cleanOrderCode} confirmado* (*S/ ${orderTotalFormatted}*)`,
            'Toca el botón de abajo para ver tu ticket digital y seguir la preparación en vivo 👇',
          ].join('\n');

          const socialSendRes = await sendMetaSocialMessage(
            conv.channel,
            conv.customerPhone,
            {
              text: orderCtaText,
              interactiveType: 'cta_url',
              ctaLabel: 'Ver mi pedido',
              ctaUrl: publicOrderUrl,
            },
            null,
            { octuviaAccountId: preferredSocialAccId }
          );
          whatsappSent = Boolean(socialSendRes?.ok || detailSendRes?.ok);
          whatsappError = socialSendRes?.ok ? '' : socialSendRes?.error || detailSendRes?.error || '';
          conv.messages.push({
            id: socialSendRes?.messageId || `wv_social_conf_${Date.now() + 1}`,
            sender: 'bot',
            senderName: 'Bot Carta Express',
            text: orderCtaText,
            interactiveType: 'cta_url',
            ctaLabel: 'Ver mi pedido',
            ctaUrl: publicOrderUrl,
            timestamp: nowIso,
            status: socialSendRes?.ok ? 'sent' : 'failed',
          });

          // 3) Copia automática al WhatsApp del cliente (llave maestra omnicanal) si registró su número en el pedido
          const waMirrorTarget = normalizePhone(resolvedPhone || '');
          if (waMirrorTarget && !isWhatsAppUserId(waMirrorTarget) && waMirrorTarget.replace(/\D/g, '').length >= 9) {
            try {
              const waCredsRes = resolveCredentials(conv.branchId || targetBranch, null, null);
              const waCreds = waCredsRes ? waCredsRes.creds : null;
              if (waCreds && hasValidCredentials(waCreds)) {
                const waMirrorCtaText = [
                  `✅ *Pedido #${cleanOrderCode} confirmado*`,
                  `Hola *${resolvedName}*, recibimos tu pedido desde *${conv.channel === 'instagram' ? 'Instagram' : 'Facebook'}* (*Total: S/ ${orderTotalFormatted}*).`,
                  '',
                  'Toca el botón de abajo para ver tu ticket digital y seguir la preparación en vivo 👇',
                ].join('\n');
                let waMirrorSent = false;
                let waMirrorAsCta = false;
                let waMirrorRes = await sendInteractiveOrText(
                  waCreds,
                  waMirrorTarget,
                  waMirrorCtaText,
                  'cta_url',
                  [],
                  null,
                  { ctaLabel: 'Ver mi pedido', ctaUrl: publicOrderUrl }
                );
                if (waMirrorRes?.ok) {
                  waMirrorSent = true;
                  waMirrorAsCta = true;
                } else {
                  // Si está fuera de ventana de 24h en WhatsApp (ej. contacto nuevo desde FB/IG), usar plantilla aprobada 'recibido' si está configurada
                  const rules = Array.isArray(state.config?.orderNotifications) ? state.config.orderNotifications : [];
                  const receivedRule = rules.find((r) => r && r.status === 'recibido' && r.useMetaTemplate && r.templateName);
                  if (receivedRule) {
                    const branchObj = (state.branches || []).find((b) => b && b.id === (conv.branchId || targetBranch));
                    const tplVars = [
                      resolvedName,
                      cleanOrderCode,
                      branchObj?.name || conv.branchId || targetBranch,
                      orderTotalFormatted,
                    ];
                    const tplRes = await sendMetaGraphPayload(waCreds, {
                      to: waMirrorTarget,
                      type: 'template',
                      template: {
                        name: receivedRule.templateName,
                        language: { code: receivedRule.templateLanguage || 'es' },
                        components: [
                          {
                            type: 'body',
                            parameters: tplVars.map((v) => ({ type: 'text', text: String(v) })),
                          },
                        ],
                      },
                    });
                    if (tplRes?.ok) {
                      waMirrorRes = tplRes;
                      waMirrorSent = true;
                    }
                  }
                }

                if (waMirrorSent) {
                  const waConvKey = `${conv.branchId || targetBranch}:${waMirrorTarget}`;
                  let waConv = state.conversations[waConvKey];
                  if (!waConv) {
                    waConv = {
                      id: waConvKey,
                      channel: 'whatsapp',
                      customerPhone: waMirrorTarget,
                      customerName: resolvedName || `+${waMirrorTarget}`,
                      branchId: conv.branchId || targetBranch,
                      controlMode: 'bot',
                      currentNodeId: 'welcome',
                      pendingStep: null,
                      cart: [],
                      tags: ['Pedido Omnicanal'],
                      unreadCount: 0,
                      lastMessageAt: nowIso,
                      messages: [],
                    };
                    state.conversations[waConvKey] = waConv;
                  }
                  waConv.linkedOrderNumber = String(finalOrder.orderNumber);
                  waConv.lastMessageAt = nowIso;
                  waConv.messages.push({
                    id: waMirrorRes?.messageId || `wv_wa_mirror_${Date.now()}`,
                    sender: 'bot',
                    senderName: 'Bot Carta Express',
                    text: waMirrorAsCta ? waMirrorCtaText : confirmText,
                    ...(waMirrorAsCta
                      ? { interactiveType: 'cta_url', ctaLabel: 'Ver mi pedido', ctaUrl: publicOrderUrl }
                      : {}),
                    timestamp: nowIso,
                    status: 'sent',
                  });
                  if (typeof broadcastSseEvent === 'function') {
                    broadcastSseEvent({
                      action: 'whatsapp_message',
                      branchId: waConv.branchId || 'all',
                      conversation: waConv,
                    });
                  }
                }
                appendLog({
                  direction: 'outbound',
                  channelType: 'webview_order_wa_mirror',
                  branchId: conv.branchId || targetBranch,
                  toPhone: waMirrorTarget,
                  summary: waMirrorSent
                    ? `Copia de pedido #${cleanOrderCode} (${conv.channel}) enviada al WhatsApp del cliente`
                    : `Copia a WhatsApp de pedido #${cleanOrderCode} (${conv.channel}) no entregada (ventana 24h / sin plantilla aprobada)`,
                  status: waMirrorSent ? 'sent' : 'failed',
                  ...(!waMirrorSent && waMirrorRes?.error ? { errorMessage: waMirrorRes.error } : {}),
                });
              }
            } catch {
              // noop: no bloquear la confirmación principal del canal social
            }
          }
        } else {
        const resolvedCreds = resolveCredentials(
          conv.branchId || targetBranch,
          conv.phoneNumberId || null,
          null
        );
        const creds = resolvedCreds ? resolvedCreds.creds : null;
        if (creds && isOctuvia(creds) && creds.octuviaAccountId && conv.octuviaAccountId !== creds.octuviaAccountId) {
          conv.octuviaAccountId = creds.octuviaAccountId;
        }
        if (creds && hasValidCredentials(creds)) {
          const sendTargets = [];
          if (cleanChatId) sendTargets.push(cleanChatId);
          const convPhoneNorm = normalizePhone(conv.customerPhone || '');
          if (convPhoneNorm && !sendTargets.includes(convPhoneNorm)) sendTargets.push(convPhoneNorm);
          if (cleanPhone && !sendTargets.includes(cleanPhone)) sendTargets.push(cleanPhone);

          const cleanOrderCode = String(finalOrder.orderNumber || '').replace(/^#+/, '');
          const storeBaseUrl = String(state.config?.storefrontBaseUrl || 'https://pizzakhalessi.com')
            .trim()
            .replace(/\/+$/, '');
          const phoneDigitsOnly = String(resolvedPhone || '').replace(/\D+/g, '');
          const fallbackK = phoneDigitsOnly.length >= 4 ? `?k=${phoneDigitsOnly.slice(-4)}` : '';
          const publicOrderUrl = resolveSafeCtaUrl(
            typeof body.publicOrderUrl === 'string' && body.publicOrderUrl.trim()
              ? body.publicOrderUrl.trim()
              : `${storeBaseUrl}/pedido/${encodeURIComponent(cleanOrderCode)}${fallbackK}`,
            conv
          );
          const orderTotalFormatted = Number(finalOrder.total || subtotal).toFixed(2);
          const orderCtaText = [
            `✅ *Pedido #${cleanOrderCode} confirmado*`,
            `Hola *${resolvedName}*, ya enviamos tu pedido a cocina (*Total: S/ ${orderTotalFormatted}*).`,
            '',
            'Toca el botón de abajo para ver tu ticket digital y seguir la preparación en vivo 👇',
          ].join('\n');
          const ticketMsgId = `wv_conf_${Date.now()}`;

          let lastSendRes = null;
          let sentAsCta = false;
          for (const dest of sendTargets) {
            lastSendRes = await sendInteractiveOrText(creds, dest, orderCtaText, 'cta_url', [], null, {
              ctaLabel: 'Ver mi pedido',
              ctaUrl: publicOrderUrl,
            });
            if (lastSendRes?.ok) {
              whatsappSent = true;
              sentAsCta = true;
              break;
            }
            whatsappError = lastSendRes?.error || whatsappError;
          }

          if (!whatsappSent) {
            for (const dest of sendTargets) {
              lastSendRes = await sendInteractiveOrText(creds, dest, confirmText, 'text', []);
              if (lastSendRes?.ok) {
                whatsappSent = true;
                break;
              }
              whatsappError = lastSendRes?.error || whatsappError;
            }
          }

          // Si el texto libre falló (p. ej. cliente fuera de ventana de 24h en WhatsApp Cloud API),
          // intentar automáticamente con plantilla aprobada 'recibido' si está configurada
          if (!whatsappSent) {
            const rules = Array.isArray(state.config?.orderNotifications) ? state.config.orderNotifications : [];
            const receivedRule = rules.find((r) => r && r.status === 'recibido' && r.useMetaTemplate && r.templateName);
            if (receivedRule) {
              const branchObj = (state.branches || []).find((b) => b && b.id === (conv.branchId || targetBranch));
              const tplVars = [
                resolvedName,
                String(finalOrder.orderNumber || '').replace(/^#+/, ''),
                branchObj?.name || conv.branchId || targetBranch,
                Number(finalOrder.total || subtotal).toFixed(2),
              ];
              for (const dest of sendTargets) {
                const tplRes = await sendMetaGraphPayload(creds, {
                  to: dest,
                  type: 'template',
                  template: {
                    name: receivedRule.templateName,
                    language: { code: receivedRule.templateLanguage || 'es' },
                    components: [
                      {
                        type: 'body',
                        parameters: tplVars.map((v) => ({ type: 'text', text: String(v) })),
                      },
                    ],
                  },
                });
                if (tplRes?.ok) {
                  lastSendRes = tplRes;
                  whatsappSent = true;
                  whatsappError = '';
                  break;
                }
              }
            }
          }

          const finalTicketMsgId = lastSendRes?.messageId || ticketMsgId;
          conv.messages.push({
            id: finalTicketMsgId,
            sender: 'bot',
            senderName: 'Bot Carta Express',
            text: sentAsCta ? orderCtaText : confirmText,
            ...(sentAsCta
              ? {
                  interactiveType: 'cta_url',
                  ctaLabel: 'Ver mi pedido',
                  ctaUrl: publicOrderUrl,
                }
              : {}),
            timestamp: nowIso,
            status: whatsappSent ? 'sent' : 'failed',
          });
        }
        }

        if (typeof broadcastSseEvent === 'function') {
          broadcastSseEvent({
            action: 'whatsapp_order_created',
            branchId: finalOrder.tenantId || 'all',
            order: finalOrder,
          });
        }
        conv.comandaVirtual.whatsappSent = whatsappSent;
        if (!whatsappSent && whatsappError) {
          conv.comandaVirtual.whatsappError = whatsappError;
        }
        appendLog({
          direction: 'outbound',
          channelType: 'webview_order_confirm',
          branchId: conv.branchId || targetBranch,
          toPhone: String(conv.customerPhone || cleanPhone || ''),
          summary: whatsappSent
            ? `Confirmación de pedido #${String(finalOrder.orderNumber || '').replace(/^#+/, '')} enviada (${conv.channel || 'whatsapp'})`
            : `Fallo al enviar confirmación de pedido #${String(finalOrder.orderNumber || '').replace(/^#+/, '')} (${conv.channel || 'whatsapp'})`,
          status: whatsappSent ? 'sent' : 'failed',
          ...(whatsappError ? { errorMessage: whatsappError } : {}),
        });
      }

      persistState();

      if (typeof broadcastSseEvent === 'function') {
        broadcastSseEvent({
          action: 'whatsapp_message',
          branchId: conv.branchId || 'all',
          conversation: conv,
        });
      }

      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(
        JSON.stringify({
          ok: true,
          whatsappSent: Boolean(conv.comandaVirtual?.whatsappSent),
          comandaVirtual: conv.comandaVirtual,
          ...(typeof updatedLoyaltyPoints === 'number' ? { loyaltyPoints: updatedLoyaltyPoints } : {}),
        })
      );
    } catch (err) {
      res.writeHead(400, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ ok: false, error: err.message }));
    }
    return true;
  }

  // 3B. Simulador en vivo del Agente IA (sin enviar mensajes reales a Meta)
  if (pathname === '/api/whatsapp/ai-simulate' && req.method === 'POST') {
    try {
      const rawBuf = await readBodyBuffer(req, maxBodyBytes);
      const payload = JSON.parse(rawBuf.toString('utf8') || '{}');
      const sessionId = String(payload.sessionId || 'sim_default');

      if (payload.reset || !simulatorSessions[sessionId]) {
        simulatorSessions[sessionId] = {
          id: sessionId,
          customerPhone: String(payload.customerPhone || '51999888777'),
          customerName: String(payload.customerName || 'Cliente Simulador'),
          branchId: (Array.isArray(payload.branches) && payload.branches[0]?.id) || 'tenant-1',
          controlMode: 'bot',
          cart: [],
          messages: [],
        };
      }

      const simConv = simulatorSessions[sessionId];
      const userText = String(payload.userText || '').trim();
      if (payload.reset && !userText) {
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ ok: true, replyText: '', toolTrace: [], cart: [] }));
        return true;
      }

      simConv.messages.push({
        id: `sim_in_${Date.now()}`,
        sender: 'customer',
        text: userText,
        timestamp: new Date().toISOString(),
      });

      const mergedConfig = {
        ...(state.config || {}),
        ...(payload.config || {}),
        agentFlows: Array.isArray(payload.agentFlows)
          ? payload.agentFlows
          : Array.isArray(payload.config?.agentFlows)
            ? payload.config.agentFlows
            : Array.isArray(state.config?.agentFlows)
              ? state.config.agentFlows
              : [],
      };
      const simState = {
        config: mergedConfig,
        brandName: payload.brandName || state.brandName || 'GastroERP',
        companyProfile: payload.companyProfile || state.companyProfile || null,
        geminiConfig: payload.geminiConfig || state.geminiConfig,
        catalog: Array.isArray(payload.catalog) ? payload.catalog : state.catalog,
        branches: Array.isArray(payload.branches) ? payload.branches : state.branches,
        orders: Array.isArray(payload.orders) ? [...payload.orders] : [...state.orders],
      };

      const toInteractivePayload = (r) => {
        if (!r || !r.interactiveType || r.interactiveType === 'text') return undefined;
        return {
          interactiveType: r.interactiveType,
          ctaLabel: r.ctaLabel,
          ctaUrl: r.ctaUrl,
          listButtonText: r.listButtonText,
          headerText: r.headerText,
          footerText: r.footerText,
          options: Array.isArray(r.options) ? r.options : [],
        };
      };

      // 1. Motor unificado: evaluar primero los Flujos publicados (exactamente igual que WhatsApp real)
      const simButtonId = String(payload.buttonId || '').trim();
      const simFlowReply = evaluatePublishedAgentFlows({
        agentFlows: mergedConfig.agentFlows,
        conv: simConv,
        userText,
        buttonId: simButtonId,
        config: mergedConfig,
        mutateConv: false,
      });

      if (simFlowReply && !simFlowReply.useAiAgent) {
        const extraReplies = Array.isArray(simFlowReply._extraFlowReplies)
          ? simFlowReply._extraFlowReplies.map((r) => ({
              text: String(r.text || ''),
              interactiveReply: toInteractivePayload(r),
            }))
          : [];
        simConv.messages.push({
          id: `sim_bot_${Date.now()}`,
          sender: 'bot',
          text: String(simFlowReply.text || ''),
          timestamp: new Date().toISOString(),
        });
        for (const extra of extraReplies) {
          if (extra.text) {
            simConv.messages.push({
              id: `sim_bot_ext_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
              sender: 'bot',
              text: extra.text,
              timestamp: new Date().toISOString(),
            });
          }
        }
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(
          JSON.stringify({
            ok: true,
            replyText: String(simFlowReply.text || ''),
            extraReplies,
            sourceType: 'flow',
            sourceLabel: `Flujo: ${simFlowReply._matchedFlowName || 'Publicado'}`,
            toolTrace: [
              {
                tool: 'motor_flujos_unificado',
                args: { flowId: simFlowReply._matchedFlowId || '', buttonId: simButtonId || undefined },
                resultSummary: `Ejecutado flujo publicado "${simFlowReply._matchedFlowName || 'Flujo'}" (idéntico a WhatsApp real)`,
              },
            ],
            cart: simConv.cart || [],
            handoffTriggered: Boolean(simFlowReply._handoffTriggered),
            interactiveReply: toInteractivePayload(simFlowReply),
          })
        );
        return true;
      }

      // 2. Si el flujo derivó a IA (ai_agent) o ningún flujo coincidió, evaluar Carta-Only ($0)
      const simZeroCost = tryZeroCostCartaOnlyRoute({
        conv: simConv,
        userText,
        mediaType: payload.mediaType || null,
        isSticker: false,
        config: simState.config,
        catalog: simState.catalog,
      });
      if (simZeroCost) {
        const simReply = simZeroCost.reply;
        simConv.messages.push({
          id: `sim_bot_${Date.now()}`,
          sender: 'bot',
          text: simReply.text,
          timestamp: new Date().toISOString(),
        });
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(
          JSON.stringify({
            ok: true,
            replyText: simReply.text,
            sourceType: 'carta_only',
            sourceLabel: 'Carta-Only ($0)',
            toolTrace: [
              {
                tool: 'enrutador_carta_cero_costo',
                args: { reason: simZeroCost.detection.reason, matchedTerm: simZeroCost.detection.matchedTerm || '' },
                resultSummary: `Interceptado en <1ms (costo $0, sin invocar Gemini) → Botón /carta (${simReply.ctaUrl})`,
              },
            ],
            cart: simConv.cart || [],
            handoffTriggered: false,
            interactiveReply: {
              interactiveType: 'cta_url',
              ctaLabel: simReply.ctaLabel,
              ctaUrl: simReply.ctaUrl,
              footerText: simReply.footerText,
              options: [],
            },
          })
        );
        return true;
      }

      // 3. Ejecutar Agente IA entrenado (con instrucción del nodo si vino desde un flujo)
      const aiRes = await runAiAgentTurn({
        conv: simConv,
        userText,
        location: payload.location || null,
        state: simState,
        nodeInstruction: simFlowReply?.nodeInstruction || '',
      });

      if (!aiRes.ok) {
        res.writeHead(400, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ ok: false, error: aiRes.error || 'Error ejecutando Agente IA' }));
        return true;
      }

      simConv.messages.push({
        id: `sim_bot_${Date.now()}`,
        sender: 'bot',
        text: aiRes.replyText,
        timestamp: new Date().toISOString(),
      });

      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(
        JSON.stringify({
          ok: true,
          replyText: aiRes.replyText,
          sourceType: simFlowReply?.useAiAgent ? 'flow_ai' : 'ai_agent',
          sourceLabel: simFlowReply?.useAiAgent
            ? `Flujo (${simFlowReply._matchedFlowName || 'Publicado'}) → Agente IA`
            : 'Agente IA (Entrenador)',
          toolTrace: aiRes.toolTrace || [],
          cart: simConv.cart || [],
          createdOrder: aiRes.createdOrder || undefined,
          handoffTriggered: Boolean(aiRes.handoffTriggered),
          interactiveReply: aiRes.interactiveReply || undefined,
        })
      );
    } catch (err) {
      res.writeHead(500, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ ok: false, error: err.message }));
    }
    return true;
  }

  // 3B-bis. Análisis de palabras y mensajes frecuentes de la Bandeja para entrenar al Coach IA
  const INBOX_STOPWORDS = new Set([
    'hola', 'buenas', 'buenos', 'buen', 'dias', 'tardes', 'noches', 'gracias', 'muchas', 'favor',
    'para', 'como', 'esta', 'este', 'esto', 'pero', 'porque', 'cuando', 'donde', 'quien', 'cual',
    'unas', 'unos', 'todo', 'toda', 'todos', 'todas', 'aqui', 'alla', 'algo', 'nada', 'muy', 'mas',
    'menos', 'tambien', 'solo', 'puede', 'puedo', 'pueden', 'quiero', 'queria', 'deseo', 'tengo',
    'tiene', 'tienen', 'estan', 'estoy', 'somos', 'eres', 'seria', 'hace', 'hacer', 'hola!', 'okey',
    'okay', 'listo', 'bien', 'claro', 'dale', 'vale', 'bueno', 'si', 'no', 'por', 'con', 'sin', 'del',
    'las', 'los', 'una', 'uno', 'que', 'ese', 'esa', 'esos', 'esas', 'mis', 'tus', 'sus', 'nos', 'les',
    'hay', 'hoy', 'ayer', 'manana', 'ahora', 'despues', 'antes', 'entre', 'sobre', 'hasta', 'desde',
    'imagen', 'audio', 'video', 'archivo', 'documento', 'sticker', 'contacto', 'ubicacion', 'adjunto',
  ]);

  const extractInboxTrainingInsights = (conversationsObj, branchId) => {
    const cleanBranch = branchId ? String(branchId).trim() : '';
    const allConvs = Object.values(conversationsObj || {}).filter((c) => {
      if (!c || typeof c !== 'object') return false;
      if (cleanBranch && cleanBranch !== 'consolidated' && c.branchId && String(c.branchId) !== cleanBranch) {
        return false;
      }
      return true;
    });

    const wordMap = new Map();
    const phraseMap = new Map();
    let totalCustomerMessages = 0;

    for (const conv of allConvs) {
      const msgs = Array.isArray(conv.messages) ? conv.messages : [];
      for (let i = 0; i < msgs.length; i++) {
        const m = msgs[i];
        if (!m || m.sender !== 'customer') continue;
        const rawText = String(m.text || '').trim();
        if (!rawText || rawText.length < 2) continue;
        if (/^\[[^\]]+\]$/.test(rawText)) continue; // [Imagen], [Audio], etc.
        if (/^https?:\/\/\S+$/i.test(rawText)) continue;

        totalCustomerMessages += 1;
        const nextMsg = msgs[i + 1];
        const hadBotReply = Boolean(nextMsg && (nextMsg.sender === 'bot' || nextMsg.sender === 'agent'));
        const needsReply = !hadBotReply || conv.controlMode === 'human';

        // Registrar frase real normalizada (entre 4 y 140 caracteres)
        if (rawText.length >= 4 && rawText.length <= 160) {
          const phraseKey = rawText
            .toLowerCase()
            .normalize('NFD')
            .replace(/[\u0300-\u036f]/g, '')
            .replace(/[^\p{L}\p{N}\s?]/gu, ' ')
            .replace(/\s+/g, ' ')
            .trim();
          if (phraseKey.length >= 4 && !/^(hola|buenas|ok|si|no|gracias|listo)$/.test(phraseKey)) {
            const existing = phraseMap.get(phraseKey);
            if (existing) {
              existing.count += 1;
              if (needsReply) existing.needsReply = true;
              if (m.timestamp && String(m.timestamp) > existing.lastSeenAt) {
                existing.lastSeenAt = String(m.timestamp);
              }
            } else {
              phraseMap.set(phraseKey, {
                text: rawText.slice(0, 140),
                count: 1,
                needsReply,
                lastSeenAt: String(m.timestamp || conv.lastMessageAt || ''),
              });
            }
          }
        }

        // Extraer palabras significativas
        const tokens = rawText
          .toLowerCase()
          .normalize('NFD')
          .replace(/[\u0300-\u036f]/g, '')
          .replace(/https?:\/\/\S+/g, ' ')
          .replace(/[^a-z0-9ñ\s]/g, ' ')
          .split(/\s+/)
          .filter((w) => w.length >= 3 && !/^\d+$/.test(w) && !INBOX_STOPWORDS.has(w));

        const uniqueInMsg = new Set(tokens);
        for (const token of uniqueInMsg) {
          const entry = wordMap.get(token);
          if (entry) {
            entry.count += 1;
            if (entry.sampleMessages.length < 3 && !entry.sampleMessages.includes(rawText.slice(0, 110))) {
              entry.sampleMessages.push(rawText.slice(0, 110));
            }
          } else {
            wordMap.set(token, {
              word: token,
              count: 1,
              sampleMessages: [rawText.slice(0, 110)],
            });
          }
        }
      }
    }

    const topWords = Array.from(wordMap.values())
      .sort((a, b) => b.count - a.count || a.word.localeCompare(b.word))
      .slice(0, 20);

    const commonPhrases = Array.from(phraseMap.values())
      .sort((a, b) => {
        if (b.count !== a.count) return b.count - a.count;
        if (a.needsReply !== b.needsReply) return a.needsReply ? -1 : 1;
        return String(b.lastSeenAt || '').localeCompare(String(a.lastSeenAt || ''));
      })
      .slice(0, 12);

    return {
      totalConversations: allConvs.length,
      totalCustomerMessages,
      topWords,
      commonPhrases,
      generatedAt: new Date().toISOString(),
    };
  };

  if (pathname === '/api/whatsapp/ai-coach/inbox-insights' && req.method === 'GET') {
    try {
      const branchId = parsedUrl.query.branchId ? String(parsedUrl.query.branchId) : '';
      const insights = extractInboxTrainingInsights(state.conversations, branchId);
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ ok: true, insights }));
    } catch (err) {
      res.writeHead(500, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ ok: false, error: err.message }));
    }
    return true;
  }

  // 3C. Chat Entrenador Conversacional (Modo Coach IA)
  if (pathname === '/api/whatsapp/ai-coach' && req.method === 'POST') {
    try {
      const rawBuf = await readBodyBuffer(req, maxBodyBytes);
      const payload = JSON.parse(rawBuf.toString('utf8') || '{}');
      const serverInsights = extractInboxTrainingInsights(state.conversations, payload.branchId || '');
      const effectiveInsights =
        serverInsights.totalCustomerMessages > 0
          ? serverInsights
          : payload.inboxInsights && typeof payload.inboxInsights === 'object'
          ? payload.inboxInsights
          : serverInsights;

      const coachRes = await runAiCoachTurn({
        trainerMessage: String(payload.trainerMessage || '').trim(),
        coachHistory: Array.isArray(payload.coachHistory) ? payload.coachHistory : [],
        aiConfig: payload.aiConfig || (state.config && state.config.aiAgent) || {},
        companyProfile: payload.companyProfile || state.companyProfile || null,
        catalog: Array.isArray(payload.catalog) ? payload.catalog : state.catalog,
        branches: Array.isArray(payload.branches) ? payload.branches : state.branches,
        geminiConfig: payload.geminiConfig || state.geminiConfig,
        inboxInsights: effectiveInsights,
      });

      if (!coachRes.ok) {
        res.writeHead(400, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ ok: false, error: coachRes.error || 'Error ejecutando Coach IA' }));
        return true;
      }

      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(
        JSON.stringify({
          ok: true,
          replyText: coachRes.replyText,
          proposals: coachRes.proposals || [],
        })
      );
    } catch (err) {
      const rawMsg = err && err.message ? String(err.message) : 'Error ejecutando Coach IA';
      const isTransient = /timeout|aborted|high demand|overloaded|503|429|unavailable|quota|rate limit/i.test(rawMsg);
      res.writeHead(isTransient ? 200 : 500, { 'Content-Type': 'application/json' });
      res.end(
        JSON.stringify({
          ok: false,
          retryable: isTransient,
          error: isTransient
            ? `Google Gemini está con alta demanda temporalmente (${rawMsg}). Pulsa "Reintentar ahora" en unos segundos.`
            : rawMsg,
        })
      );
    }
    return true;
  }

  // 4. Enviar notificación de seguimiento de pedido (Plantilla Meta o texto)
  if (pathname === '/api/whatsapp/send-template' && req.method === 'POST') {
    try {
      const rawBuf = await readBodyBuffer(req, maxBodyBytes);
      const payload = JSON.parse(rawBuf.toString('utf8') || '{}');
      const { branchId, orderId, status, toPhone, chatId, fallbackPhone, useMetaTemplate, templateName, templateLanguage, bodyText, variables, orderNumber, credentialsOverride } = payload;

      // Deduplicación en memoria por (pedido, estado) para evitar envíos duplicados entre pestañas o reintentos
      const statusDedupKey =
        (orderId || orderNumber) && status
          ? `${String(orderId || orderNumber).replace(/^#+/, '')}:${String(status)}`
          : '';
      if (statusDedupKey) {
        if (!globalThis.__khWaStatusDedup) globalThis.__khWaStatusDedup = new Map();
        const prevTs = globalThis.__khWaStatusDedup.get(statusDedupKey);
        if (typeof prevTs === 'number' && Date.now() - prevTs < 30 * 60 * 1000) {
          res.writeHead(200, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ ok: true, already: true }));
          return true;
        }
      }

      const resolved = resolveCredentials(branchId, null);
      let creds = credentialsOverride || (resolved ? resolved.creds : null);
      const rawTo = normalizePhone(toPhone);
      const rawChat = normalizePhone(chatId || '');
      const rawFallback = normalizePhone(fallbackPhone || '');
      const cleanOrderNum = String(orderNumber || '').replace(/^#+/, '');

      // Buscar conversación activa (por chatId/BSUID, teléfono, sharedPhone o pedido vinculado) para responder a la línea y chat exactos
      const matchedConv =
        Object.values(state.conversations).find((c) => {
          if (!c || (c.channel || 'whatsapp') !== 'whatsapp') return false;
          const cp = normalizePhone(c.customerPhone);
          const sp = normalizePhone(c.sharedPhone || '');
          const ap = normalizePhone(c.customerAccount?.phone || '');
          if (rawChat && (cp === rawChat || sp === rawChat)) return true;
          if (cleanOrderNum && String(c.linkedOrderNumber || '').replace(/^#+/, '') === cleanOrderNum) return true;
          for (const cand of [rawTo, rawFallback]) {
            if (!cand) continue;
            if (isWhatsAppUserId(cand) && cp === cand) return true;
            if (!isWhatsAppUserId(cand)) {
              const l9 = cand.slice(-9);
              if (
                (cp && !isWhatsAppUserId(cp) && cp.slice(-9) === l9) ||
                (sp && sp.slice(-9) === l9) ||
                (ap && ap.slice(-9) === l9)
              ) {
                return true;
              }
            }
          }
          return false;
        }) || null;

      if (matchedConv && creds) {
        creds = withIncomingAccountOverride(creds, matchedConv.phoneNumberId || null, matchedConv.octuviaAccountId || null);
      }

      const sendTargets = [];
      if (rawChat) sendTargets.push(rawChat);
      if (matchedConv?.customerPhone) {
        const mcp = normalizePhone(matchedConv.customerPhone);
        if (mcp && !sendTargets.includes(mcp)) sendTargets.push(mcp);
      }
      if (rawTo && !sendTargets.includes(rawTo)) sendTargets.push(rawTo);
      if (rawFallback && !sendTargets.includes(rawFallback)) sendTargets.push(rawFallback);

      let cleanTo = sendTargets[0] || rawTo;
      let result = { ok: false, error: 'Destinatario inválido' };

      for (const dest of sendTargets) {
        cleanTo = dest;
        if (useMetaTemplate && templateName) {
          const components =
            Array.isArray(variables) && variables.length > 0
              ? [
                  {
                    type: 'body',
                    parameters: variables.map((v) => ({ type: 'text', text: String(v) })),
                  },
                ]
              : undefined;
          result = await sendMetaGraphPayload(creds, {
            to: dest,
            type: 'template',
            template: {
              name: templateName,
              language: { code: templateLanguage || 'es' },
              ...(components ? { components } : {}),
            },
          });
          if (!result.ok && bodyText && String(bodyText).trim()) {
            const fallbackRes = await sendInteractiveOrText(creds, dest, String(bodyText), 'text', []);
            if (fallbackRes.ok) {
              result = fallbackRes;
            }
          }
        } else {
          result = await sendInteractiveOrText(creds, dest, bodyText || '', 'text', []);
        }
        if (result.ok) break;
      }

      // Registrar también el mensaje de seguimiento dentro del hilo de conversación y emitir SSE al chat
      if (result.ok && statusDedupKey && globalThis.__khWaStatusDedup) {
        globalThis.__khWaStatusDedup.set(statusDedupKey, Date.now());
      }
      if (result.ok && cleanTo) {
        const defaultB = branchId || (state.branches[0] && state.branches[0].id) || 'tenant-1';
        let targetConv =
          matchedConv ||
          Object.values(state.conversations).find(
            (c) => c && normalizePhone(c.customerPhone) === cleanTo
          ) || null;
        if (!targetConv) {
          const key = `${defaultB}:${cleanTo}`;
          targetConv = {
            id: key,
            channel: 'whatsapp',
            customerPhone: cleanTo,
            customerName: `+${cleanTo}`,
            branchId: defaultB,
            controlMode: 'bot',
            currentNodeId: 'welcome',
            pendingStep: null,
            cart: [],
            tags: ['Pedido Activo'],
            unreadCount: 0,
            lastMessageAt: new Date().toISOString(),
            messages: [],
          };
          state.conversations[key] = targetConv;
        }
        const trackNow = new Date().toISOString();
        targetConv.lastMessageAt = trackNow;
        if (orderNumber) targetConv.linkedOrderNumber = orderNumber;
        targetConv.messages.push({
          id: result.messageId || `trk_${Date.now()}`,
          sender: 'bot',
          senderName: 'Seguimiento Automático',
          text: String(bodyText || `Actualización de pedido ${orderNumber || ''}`),
          timestamp: trackNow,
          status: 'sent',
          ...(useMetaTemplate && templateName ? { templateName } : {}),
        });
        if (typeof broadcastSseEvent === 'function') {
          broadcastSseEvent({
            action: 'whatsapp_message',
            branchId: state.config?.numberMode === 'per_branch' ? targetConv.branchId || 'all' : 'all',
            conversation: targetConv,
          });
        }
      }

      appendLog({
        direction: 'outbound',
        channelType: 'order_status',
        branchId: branchId || 'central',
        toPhone: cleanTo,
        summary: String(bodyText || templateName || '').slice(0, 120),
        templateName: useMetaTemplate ? templateName : undefined,
        orderNumber,
        status: result.ok ? 'sent' : result.simulated ? 'simulated' : 'failed',
        errorMessage: result.ok ? undefined : result.error,
      });
      persistState();

      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify(result));
    } catch (err) {
      res.writeHead(500, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ ok: false, error: err.message }));
    }
    return true;
  }

  // 5. Enviar respuesta manual de un asesor humano (texto o multimedia — WhatsApp, Messenger o Instagram)
  if (pathname === '/api/whatsapp/send-message' && req.method === 'POST') {
    try {
      const rawBuf = await readBodyBuffer(req, Math.max(maxBodyBytes, 24 * 1024 * 1024));
      const {
        channel = 'whatsapp',
        branchId,
        toPhone,
        text,
        mediaType,
        mediaUrl,
        mediaFilename,
        location,
        ctaLabel,
        ctaUrl,
        interactiveType,
        buttons,
        headerText,
        footerText,
        carouselCards,
        replyToMessageId,
        credentialsOverride,
        socialCredentialsOverride,
      } = JSON.parse(rawBuf.toString('utf8') || '{}');

      const targetChannel = ['whatsapp', 'facebook', 'instagram'].includes(channel) ? channel : 'whatsapp';
      const isSocial = targetChannel === 'facebook' || targetChannel === 'instagram';
      const cleanTo = isSocial ? String(toPhone || '').trim() : normalizePhone(toPhone);
      const cleanCaption =
        mediaUrl && text && String(text).startsWith('Adjunto:') ? '' : text || '';

      // Localizar conversación destino primero para responder desde el mismo número que recibió al cliente
      const targetBranch = branchId || 'central';
      let matchedConv = null;
      for (const conv of Object.values(state.conversations)) {
        if (!conv) continue;
        const convChannel = conv.channel || 'whatsapp';
        if (convChannel !== targetChannel) continue;
        if (isSocial) {
          if (String(conv.customerPhone || '').trim() === cleanTo) {
            matchedConv = conv;
            break;
          }
        } else {
          const convPhone = normalizePhone(conv.customerPhone);
          const cleanDigits = String(cleanTo || '').replace(/\D/g, '');
          const convDigits = String(convPhone || '').replace(/\D/g, '');
          const sameTarget = isWhatsAppUserId(cleanTo)
            ? convPhone === cleanTo || (isCorruptedBsuidDigits(convPhone) && convDigits === cleanDigits)
            : isCorruptedBsuidDigits(cleanTo)
              ? convPhone === cleanTo || (isWhatsAppUserId(convPhone) && convDigits === cleanDigits)
              : Boolean(convPhone && cleanTo && convPhone.slice(-9) === cleanTo.slice(-9));
          if (sameTarget) {
            if (!branchId || conv.branchId === branchId || targetBranch === 'central') {
              matchedConv = conv;
              break;
            }
          }
        }
      }

      let effectiveTo = cleanTo;
      let result;
      if (isSocial) {
        result = await sendMetaSocialMessage(
          targetChannel,
          cleanTo,
          {
            text: text || '',
            mediaType,
            mediaUrl,
            mediaFilename,
            ctaUrl,
            ctaLabel,
            interactiveType:
              interactiveType ||
              (ctaUrl ? 'cta_url' : Array.isArray(buttons) && buttons.length > 0 ? 'buttons' : undefined),
            options: Array.isArray(buttons) ? buttons : undefined,
            headerText,
            footerText,
            carouselCards,
          },
          socialCredentialsOverride,
          {
            octuviaAccountId: matchedConv?.octuviaAccountId || '',
            octuviaApiKey: credentialsOverride?.octuviaApiKey || '',
          }
        );
      } else {
        const resolved = resolveCredentials(
          branchId,
          matchedConv?.phoneNumberId || null,
          matchedConv?.octuviaAccountId || null
        );
        const serverCreds = resolved ? resolved.creds : null;
        // Preferir las credenciales sincronizadas en el servidor si están activas (evita usar una API Key / Account ID vieja cacheada en otra pestaña)
        const preferredBase =
          serverCreds && hasValidCredentials(serverCreds)
            ? serverCreds
            : credentialsOverride || serverCreds;
        // En modo centralizado con Octuvia, usar el octuviaAccountId vigente de la configuración antes que uno antiguo guardado en la conversación
        const effectiveOctuviaAcc =
          state.config?.numberMode !== 'per_branch' && preferredBase?.octuviaAccountId
            ? preferredBase.octuviaAccountId
            : matchedConv?.octuviaAccountId || preferredBase?.octuviaAccountId || null;
        const creds = withIncomingAccountOverride(
          preferredBase,
          matchedConv?.phoneNumberId || null,
          effectiveOctuviaAcc
        );

        // Auto-reparar destinatarios corruptos (>15 dígitos, típico de BSUID truncado sin prefijo XX. como 29633735419581864)
        if (isCorruptedBsuidDigits(effectiveTo)) {
          if (matchedConv && isWhatsAppUserId(matchedConv.customerPhone)) {
            effectiveTo = normalizePhone(matchedConv.customerPhone);
          } else {
            const repaired = await resolveOctuviaCorruptedRecipient(
              creds,
              effectiveTo,
              matchedConv?.octuviaConversationId || null
            );
            if (repaired) {
              const repairedBranch = matchedConv?.branchId || targetBranch;
              const migrated = migrateCorruptedBsuidConversation(
                repairedBranch,
                repaired,
                matchedConv?.octuviaConversationId || null
              );
              if (migrated) {
                matchedConv = migrated;
              } else if (matchedConv) {
                matchedConv.customerPhone = repaired;
              }
              effectiveTo = repaired;
            }
          }
        }

        if (
          location &&
          typeof location === 'object' &&
          Number.isFinite(Number(location.lat ?? location.latitude)) &&
          Number.isFinite(Number(location.lng ?? location.longitude))
        ) {
          const latNum = Number(location.lat ?? location.latitude);
          const lngNum = Number(location.lng ?? location.longitude);
          result = await sendMetaGraphPayload(creds, {
            to: effectiveTo,
            type: 'location',
            location: {
              latitude: latNum,
              longitude: lngNum,
              name: String(location.name || state.brandName || 'Nuestra Ubicación').slice(0, 120),
              address: String(location.address || '').slice(0, 240),
            },
            ...(replyToMessageId ? { context: { message_id: replyToMessageId } } : {}),
          });
        } else if (ctaUrl && /^https?:\/\//i.test(String(ctaUrl).trim())) {
          result = await sendInteractiveOrText(
            creds,
            effectiveTo,
            stripLooseUrlsForCta(text, 'Toca el botón de abajo para continuar 👇'),
            'cta_url',
            [],
            replyToMessageId,
            {
              ctaUrl: String(ctaUrl).trim(),
              ctaLabel: String(ctaLabel || 'Abrir enlace').trim().slice(0, 20) || 'Abrir enlace',
              headerText,
              footerText,
              mediaType,
              mediaUrl,
              mediaFilename,
            }
          );
        } else if (
          (interactiveType === 'buttons' || interactiveType === 'list') &&
          Array.isArray(buttons) &&
          buttons.length > 0
        ) {
          result = await sendInteractiveOrText(
            creds,
            effectiveTo,
            text || '',
            interactiveType,
            buttons,
            replyToMessageId,
            {
              headerText,
              footerText,
              mediaType,
              mediaUrl,
              mediaFilename,
            }
          );
        } else {
          result =
            mediaUrl && mediaType
              ? await sendMediaMessage(creds, effectiveTo, {
                  mediaType,
                  mediaUrl,
                  mediaFilename,
                  caption: cleanCaption,
                  replyToMessageId,
                })
              : await sendInteractiveOrText(creds, effectiveTo, text || '', 'text', [], replyToMessageId);
        }
      }

      // Sincronizar respuesta del asesor en state.conversations y pausar bot (controlMode = 'human')
      const nowIso = new Date().toISOString();
      const outgoingMsgId = result.messageId || `wa_agent_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
      const persistedMediaUrl =
        mediaUrl && mediaType && String(mediaUrl).startsWith('data:')
          ? saveDataUrlMediaToDisk(mediaUrl, mediaType, mediaFilename, outgoingMsgId) || mediaUrl
          : mediaUrl;
      if (matchedConv) {
        applySmartHumanPause(matchedConv);
        turnCoordinator.cancelConversation(matchedConv.id);
        matchedConv.lastMessageAt = nowIso;
        if (!Array.isArray(matchedConv.messages)) matchedConv.messages = [];
        matchedConv.messages.push({
          id: outgoingMsgId,
          sender: 'agent',
          senderName: 'Asesor',
          text: ctaUrl
            ? stripLooseUrlsForCta(text, 'Toca el botón de abajo para continuar 👇')
            : String(cleanCaption || (persistedMediaUrl ? '' : text || mediaFilename || mediaType || '')),
          timestamp: nowIso,
          status: result.ok ? 'sent' : 'failed',
          ...(result.ok ? {} : { errorMessage: result.error || 'Error al enviar mensaje por WhatsApp API' }),
          ...(mediaType ? { mediaType } : {}),
          ...(persistedMediaUrl ? { mediaUrl: persistedMediaUrl } : {}),
          ...(mediaFilename ? { mediaFilename } : {}),
          ...(location ? { location } : {}),
          ...(ctaUrl ? { interactiveType: 'cta_url', ctaUrl, ctaLabel: ctaLabel || 'Visitar' } : {}),
        });
        if (matchedConv.messages.length > 200) {
          matchedConv.messages = matchedConv.messages.slice(-200);
        }
        if (typeof broadcastSseEvent === 'function') {
          broadcastSseEvent({
            action: 'whatsapp_message',
            type: 'whatsapp_message',
            branchId: matchedConv.branchId || targetBranch,
            conversationId: matchedConv.id,
            conversation: matchedConv,
            phone: effectiveTo,
            timestamp: nowIso,
          });
        }
      }

      appendLog({
        direction: 'outbound',
        channelType: 'agent_reply',
        branchId: targetBranch,
        toPhone: effectiveTo,
        summary: String(text || mediaFilename || mediaType || '').slice(0, 120),
        status: result.ok ? 'sent' : result.simulated ? 'simulated' : 'failed',
        errorMessage: result.ok ? undefined : result.error,
      });
      persistState();

      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify(result));
    } catch (err) {
      res.writeHead(500, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ ok: false, error: err.message }));
    }
    return true;
  }

  // 5B. Proxy seguro para descargar imágenes, stickers, videos, audios y documentos de Meta
  if (pathname.startsWith('/api/whatsapp/media/') && req.method === 'GET') {
    try {
      const mediaId = pathname.slice('/api/whatsapp/media/'.length).replace(/[^A-Za-z0-9_-]/g, '');
      const branchId = parsedUrl.query?.branchId ? String(parsedUrl.query.branchId) : null;
      const resolved = resolveCredentials(branchId, null);
      const creds = resolved ? resolved.creds : null;

      const use360 = is360Dialog(creds);
      if (!mediaId || !creds || (use360 ? !creds.d360ApiKey : !creds.accessToken)) {
        res.writeHead(404, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ ok: false, error: 'Media o credenciales no disponibles' }));
        return true;
      }

      const authHeaders = use360
        ? { 'D360-API-KEY': String(creds.d360ApiKey).trim() }
        : { Authorization: `Bearer ${creds.accessToken}` };
      const version = creds.apiVersion || 'v25.0';
      const metaUrl = use360
        ? `${D360_CLOUD_BASE}/${mediaId}`
        : `https://graph.facebook.com/${version}/${mediaId}`;
      const metaResp = await fetch(metaUrl, { headers: authHeaders });
      const metaInfo = await metaResp.json().catch(() => ({}));
      if (!metaResp.ok || !metaInfo?.url) {
        res.writeHead(metaResp.status || 502, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ ok: false, error: metaInfo?.error?.message || 'No se pudo obtener URL de media' }));
        return true;
      }

      const downloadUrl = use360
        ? String(metaInfo.url).replace(/^https:\/\/lookaside\.fbsbx\.com/i, D360_CLOUD_BASE)
        : metaInfo.url;
      const fileResp = await fetch(downloadUrl, { headers: authHeaders });
      if (!fileResp.ok) {
        res.writeHead(fileResp.status, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ ok: false, error: `Error descargando media (${fileResp.status})` }));
        return true;
      }

      const arrayBuf = await fileResp.arrayBuffer();
      const buf = Buffer.from(arrayBuf);
      res.writeHead(200, {
        'Content-Type': metaInfo.mime_type || fileResp.headers.get('content-type') || 'application/octet-stream',
        'Content-Length': String(buf.length),
        'Cache-Control': 'private, max-age=3600',
        'Cross-Origin-Resource-Policy': 'cross-origin',
      });
      res.end(buf);
    } catch (err) {
      res.writeHead(500, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ ok: false, error: err.message }));
    }
    return true;
  }

  // 6. Probar credenciales oficiales (Meta Cloud API, 360dialog Cloud API u Octuvia API)
  if (pathname === '/api/whatsapp/test-connection' && req.method === 'POST') {
    try {
      const rawBuf = await readBodyBuffer(req, maxBodyBytes);
      const {
        provider = 'meta_cloud',
        d360ApiKey = '',
        octuviaApiKey = '',
        octuviaAccountId = '',
        phoneNumberId,
        accessToken,
        apiVersion = 'v25.0',
      } = JSON.parse(rawBuf.toString('utf8') || '{}');

      if (provider === 'octuvia') {
        const cleanKey = String(octuviaApiKey || '').trim();
        if (!cleanKey) {
          res.writeHead(400, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ ok: false, error: 'La API Key de Octuvia (octuvia_live_…) es obligatoria' }));
          return true;
        }
        const resp = await fetchOctuvia(
          `${OCTUVIA_API_BASE}/accounts?platform=whatsapp`,
          {
            method: 'GET',
            headers: { Authorization: `Bearer ${cleanKey}` },
          },
          15000
        );
        const data = await resp.json().catch(() => ({}));
        if (!resp.ok) {
          res.writeHead(400, { 'Content-Type': 'application/json' });
          res.end(
            JSON.stringify({
              ok: false,
              error: data?.error?.message || data?.message || `Octuvia HTTP ${resp.status}`,
            })
          );
          return true;
        }
        const rawList = Array.isArray(data?.data) ? data.data : [];
        const accounts = rawList.map((acc) => ({
          id: acc.id,
          name: acc.name || acc.whatsapp?.phone_number || acc.id,
          platform: acc.platform || 'whatsapp',
          status: acc.status || 'active',
          phoneNumber: acc.whatsapp?.phone_number || '',
          wabaId: acc.whatsapp?.waba_id || '',
          phoneNumberId: acc.whatsapp?.phone_number_id || '',
          qualityRating: acc.whatsapp?.quality_rating || '',
        }));
        const selected =
          accounts.find((a) => a.id === String(octuviaAccountId || '').trim()) || accounts[0] || null;
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(
          JSON.stringify({
            ok: true,
            verifiedName: selected ? selected.name : 'Workspace Octuvia conectado',
            displayPhoneNumber: selected?.phoneNumber || `${accounts.length} número(s) en workspace`,
            qualityRating: selected?.qualityRating || '',
            accounts,
          })
        );
        return true;
      }

      if (provider === '360dialog') {
        if (!d360ApiKey || !String(d360ApiKey).trim()) {
          res.writeHead(400, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ ok: false, error: 'D360-API-KEY es obligatoria para 360dialog' }));
          return true;
        }
        const resp = await fetch(`${D360_CLOUD_BASE}/v1/configs/webhook`, {
          method: 'GET',
          headers: { 'D360-API-KEY': String(d360ApiKey).trim() },
        });
        const data = await resp.json().catch(() => ({}));
        if (!resp.ok) {
          res.writeHead(400, { 'Content-Type': 'application/json' });
          res.end(
            JSON.stringify({
              ok: false,
              error: data?.meta?.developer_message || data?.error?.message || `Error HTTP ${resp.status}`,
            })
          );
          return true;
        }
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(
          JSON.stringify({
            ok: true,
            verifiedName: '360dialog Cloud API',
            displayPhoneNumber: phoneNumberId || 'Canal 360dialog activo',
            webhookUrl: data?.url || '',
          })
        );
        return true;
      }

      if (!phoneNumberId || !accessToken) {
        res.writeHead(400, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ ok: false, error: 'Phone Number ID y Access Token son obligatorios' }));
        return true;
      }
      const resp = await fetch(`https://graph.facebook.com/${apiVersion}/${phoneNumberId}?fields=display_phone_number,verified_name,quality_rating`, {
        headers: { Authorization: `Bearer ${accessToken}` },
      });
      const data = await resp.json().catch(() => ({}));
      if (!resp.ok) {
        res.writeHead(400, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ ok: false, error: data?.error?.message || `Error HTTP ${resp.status}` }));
        return true;
      }
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(
        JSON.stringify({
          ok: true,
          verifiedName: data.verified_name,
          displayPhoneNumber: data.display_phone_number,
          qualityRating: data.quality_rating,
        })
      );
    } catch (err) {
      res.writeHead(500, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ ok: false, error: err.message }));
    }
    return true;
  }

  // 6B. Registrar URL del Webhook automáticamente en 360dialog Cloud API
  if (pathname === '/api/whatsapp/register-360dialog-webhook' && req.method === 'POST') {
    try {
      const rawBuf = await readBodyBuffer(req, maxBodyBytes);
      const { d360ApiKey = '', webhookUrl = '' } = JSON.parse(rawBuf.toString('utf8') || '{}');
      if (!d360ApiKey.trim() || !webhookUrl.trim()) {
        res.writeHead(400, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ ok: false, error: 'D360-API-KEY y URL del Webhook son obligatorias' }));
        return true;
      }
      const resp = await fetch(`${D360_CLOUD_BASE}/v1/configs/webhook`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'D360-API-KEY': String(d360ApiKey).trim(),
        },
        body: JSON.stringify({ url: String(webhookUrl).trim() }),
      });
      const data = await resp.json().catch(() => ({}));
      if (!resp.ok) {
        res.writeHead(400, { 'Content-Type': 'application/json' });
        res.end(
          JSON.stringify({
            ok: false,
            error: data?.meta?.developer_message || data?.error?.message || `Error HTTP ${resp.status}`,
          })
        );
        return true;
      }
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ ok: true, webhookUrl: data?.url || webhookUrl }));
    } catch (err) {
      res.writeHead(500, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ ok: false, error: err.message }));
    }
    return true;
  }

  // 6B-2. Registrar o actualizar Webhook automáticamente en Octuvia API
  if (pathname === '/api/whatsapp/octuvia/register-webhook' && req.method === 'POST') {
    try {
      const rawBuf = await readBodyBuffer(req, maxBodyBytes);
      const {
        octuviaApiKey = '',
        webhookUrl = '',
        endpointId = '',
        branchId = '',
        description = 'Khalessi Pizza ERP — WhatsApp Omnicanal',
      } = JSON.parse(rawBuf.toString('utf8') || '{}');

      const cleanKey = String(octuviaApiKey).trim();
      const cleanUrl = String(webhookUrl).trim();
      if (!cleanKey || !cleanUrl) {
        res.writeHead(400, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ ok: false, error: 'API Key de Octuvia y URL del Webhook HTTPS son obligatorias' }));
        return true;
      }

      const events = ['message.*', 'conversation.*', 'conversion.*', 'account.*', 'whatsapp.*'];
      const cleanEndpointId = String(endpointId || '').trim();
      let isPatch = Boolean(cleanEndpointId);
      let targetEndpointId = cleanEndpointId;

      const callPatch = (id) =>
        fetchOctuvia(
          `${OCTUVIA_API_BASE}/webhook-endpoints/${encodeURIComponent(id)}`,
          {
            method: 'PATCH',
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${cleanKey}`,
            },
            body: JSON.stringify({
              url: cleanUrl,
              description,
              events,
              status: 'enabled',
            }),
          },
          15000
        );

      const callPost = () =>
        fetchOctuvia(
          `${OCTUVIA_API_BASE}/webhook-endpoints`,
          {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${cleanKey}`,
              'Idempotency-Key': crypto.randomUUID(),
            },
            body: JSON.stringify({
              url: cleanUrl,
              description,
              events,
            }),
          },
          15000
        );

      let resp = isPatch ? await callPatch(targetEndpointId) : null;

      // Si no había endpointId o el PATCH devolvió 404/405, buscar si la URL ya existe en Octuvia antes de crear
      if (!resp || resp.status === 404 || resp.status === 405) {
        let matchedExisting = null;
        try {
          const listResp = await fetchOctuvia(
            `${OCTUVIA_API_BASE}/webhook-endpoints`,
            {
              method: 'GET',
              headers: { Authorization: `Bearer ${cleanKey}` },
            },
            12000
          );
          if (listResp.ok) {
            const listJson = await listResp.json().catch(() => ({}));
            const listItems = Array.isArray(listJson?.data)
              ? listJson.data
              : Array.isArray(listJson)
                ? listJson
                : [];
            matchedExisting =
              listItems.find(
                (item) =>
                  item &&
                  typeof item.url === 'string' &&
                  item.url.trim().replace(/\/+$/, '') === cleanUrl.replace(/\/+$/, '')
              ) || null;
          }
        } catch {
          // Si listar falla, continuamos con POST
        }

        if (matchedExisting && matchedExisting.id) {
          targetEndpointId = String(matchedExisting.id);
          isPatch = true;
          resp = await callPatch(targetEndpointId);
          // Si Octuvia tampoco permite PATCH en ese endpoint, considerarlo ya vinculado correctamente
          if (!resp.ok && (resp.status === 404 || resp.status === 405)) {
            const savedEndpointId = targetEndpointId;
            if (state.config && typeof state.config === 'object') {
              const targetCreds =
                state.config.numberMode === 'per_branch' &&
                branchId &&
                state.config.branchCredentials &&
                state.config.branchCredentials[branchId]
                  ? state.config.branchCredentials[branchId]
                  : state.config.centralizedCredentials;
              if (targetCreds && typeof targetCreds === 'object') {
                targetCreds.octuviaWebhookEndpointId = savedEndpointId;
                targetCreds.webhookUrl = cleanUrl;
                persistState();
              }
            }
            res.writeHead(200, { 'Content-Type': 'application/json' });
            res.end(
              JSON.stringify({
                ok: true,
                endpointId: savedEndpointId,
                signingSecret: '',
                url: cleanUrl,
                events: matchedExisting.events || events,
                updated: true,
              })
            );
            return true;
          }
        } else {
          isPatch = false;
          resp = await callPost();
        }
      }

      const data = await resp.json().catch(() => ({}));
      if (!resp.ok) {
        res.writeHead(400, { 'Content-Type': 'application/json' });
        res.end(
          JSON.stringify({
            ok: false,
            error: data?.error?.message || data?.message || `Octuvia HTTP ${resp.status}`,
          })
        );
        return true;
      }

      // Auto-persistir endpointId y signing_secret en state.config para validar firmas de inmediato
      const savedEndpointId = data?.id || targetEndpointId;
      const savedSecret = data?.signing_secret || '';
      if (state.config && typeof state.config === 'object') {
        const targetCreds =
          state.config.numberMode === 'per_branch' &&
          branchId &&
          state.config.branchCredentials &&
          state.config.branchCredentials[branchId]
            ? state.config.branchCredentials[branchId]
            : state.config.centralizedCredentials;
        if (targetCreds && typeof targetCreds === 'object') {
          if (savedEndpointId) targetCreds.octuviaWebhookEndpointId = savedEndpointId;
          if (savedSecret) targetCreds.octuviaWebhookSecret = savedSecret;
          targetCreds.webhookUrl = data?.url || cleanUrl;
          persistState();
        }
      }

      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(
        JSON.stringify({
          ok: true,
          endpointId: savedEndpointId,
          webhookUrl: data?.url || cleanUrl,
          signingSecret: savedSecret,
          updated: isPatch,
        })
      );
    } catch (err) {
      res.writeHead(500, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ ok: false, error: err.message }));
    }
    return true;
  }

  // 6B-3. Crear Connect Link de Octuvia para vincular número WhatsApp (Cloud API o Coexistencia)
  if (pathname === '/api/whatsapp/octuvia/connect-link' && req.method === 'POST') {
    try {
      const rawBuf = await readBodyBuffer(req, maxBodyBytes);
      const {
        octuviaApiKey = '',
        returnUrl = '',
        onboarding = 'cloud_api',
        reference = '',
        accountId = '',
        expiresInSeconds = 86400,
        locale = 'es',
        brandName = '',
        logoUrl = '',
        primaryColor = '',
      } = JSON.parse(rawBuf.toString('utf8') || '{}');

      const cleanKey = String(octuviaApiKey).trim();
      const cleanReturn = String(returnUrl || '').trim();
      const cleanLogo = String(logoUrl || '').trim();
      const cleanBrand = String(brandName || '').trim();
      const cleanColor = String(primaryColor || '').trim();
      const safeLocale = ['es', 'en', 'pt'].includes(String(locale)) ? String(locale) : 'es';
      const parsedTtl = Number(expiresInSeconds);
      const safeTtl = Number.isFinite(parsedTtl)
        ? Math.min(604800, Math.max(300, Math.round(parsedTtl)))
        : 86400;

      if (!cleanKey) {
        res.writeHead(400, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ ok: false, error: 'API Key de Octuvia es obligatoria' }));
        return true;
      }

      const branding = {
        ...(cleanBrand ? { brand_name: cleanBrand.slice(0, 60) } : {}),
        ...(/^https:\/\//i.test(cleanLogo) ? { logo_url: cleanLogo } : {}),
        ...(/^#[0-9a-fA-F]{6}$/.test(cleanColor) ? { primary_color: cleanColor } : {}),
      };

      const payload = {
        ...(/^https:\/\//i.test(cleanReturn) ? { return_url: cleanReturn } : {}),
        onboarding: onboarding === 'business_app' ? 'business_app' : 'cloud_api',
        locale: safeLocale,
        expires_in_seconds: safeTtl,
        ...(reference ? { reference: String(reference).slice(0, 200) } : {}),
        ...(accountId ? { account_id: String(accountId).trim() } : {}),
        ...(Object.keys(branding).length > 0 ? { branding } : {}),
      };

      const resp = await fetchOctuvia(
        `${OCTUVIA_API_BASE}/whatsapp/connect-link`,
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${cleanKey}`,
            'Idempotency-Key': crypto.randomUUID(),
          },
          body: JSON.stringify(payload),
        },
        15000
      );
      const data = await resp.json().catch(() => ({}));
      if (!resp.ok) {
        res.writeHead(resp.status >= 400 && resp.status < 500 ? resp.status : 400, {
          'Content-Type': 'application/json',
        });
        res.end(
          JSON.stringify({
            ok: false,
            code: data?.error?.code || data?.code || '',
            error: data?.error?.message || data?.message || `Octuvia HTTP ${resp.status}`,
          })
        );
        return true;
      }
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(
        JSON.stringify({
          ok: true,
          id: data?.id || '',
          url: data?.url || '',
          status: data?.status || 'pending',
          onboarding: data?.onboarding || payload.onboarding,
          reference: data?.reference || payload.reference || '',
          accountId: data?.account_id || null,
          expiresAt: data?.expires_at || '',
        })
      );
    } catch (err) {
      res.writeHead(500, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ ok: false, error: err.message }));
    }
    return true;
  }

  // 6B-3b. Consultar estado real del Connect Link en Octuvia (GET /v1/whatsapp/connect-links/{id})
  if (pathname === '/api/whatsapp/octuvia/connect-link/status' && req.method === 'POST') {
    try {
      const rawBuf = await readBodyBuffer(req, maxBodyBytes);
      const { octuviaApiKey = '', connectLinkId = '' } = JSON.parse(rawBuf.toString('utf8') || '{}');
      const cleanKey = String(octuviaApiKey).trim();
      const cleanId = String(connectLinkId).trim();
      if (!cleanKey || !cleanId) {
        res.writeHead(400, { 'Content-Type': 'application/json' });
        res.end(
          JSON.stringify({
            ok: false,
            error: 'API Key de Octuvia y connectLinkId (cl_…) son obligatorios',
          })
        );
        return true;
      }

      const resp = await fetchOctuvia(
        `${OCTUVIA_API_BASE}/whatsapp/connect-links/${encodeURIComponent(cleanId)}`,
        {
          method: 'GET',
          headers: {
            Authorization: `Bearer ${cleanKey}`,
          },
        },
        15000
      );
      const data = await resp.json().catch(() => ({}));
      if (!resp.ok) {
        res.writeHead(resp.status >= 400 && resp.status < 500 ? resp.status : 400, {
          'Content-Type': 'application/json',
        });
        res.end(
          JSON.stringify({
            ok: false,
            code: data?.error?.code || data?.code || '',
            error: data?.error?.message || data?.message || `Octuvia HTTP ${resp.status}`,
          })
        );
        return true;
      }

      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(
        JSON.stringify({
          ok: true,
          id: data?.id || cleanId,
          status: data?.status || 'pending',
          accountId: data?.account_id || null,
          url: data?.url || '',
          onboarding: data?.onboarding || 'cloud_api',
          reference: data?.reference || '',
          errorCode: data?.error_code || null,
          expiresAt: data?.expires_at || '',
          completedAt: data?.completed_at || null,
        })
      );
    } catch (err) {
      res.writeHead(500, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ ok: false, error: err.message }));
    }
    return true;
  }

  // 6B-4. Listar plantillas WABA de una cuenta Octuvia
  if (pathname === '/api/whatsapp/octuvia/templates/list' && req.method === 'POST') {
    try {
      const rawBuf = await readBodyBuffer(req, maxBodyBytes);
      const { octuviaApiKey = '', accountId = '' } = JSON.parse(rawBuf.toString('utf8') || '{}');
      const cleanKey = String(octuviaApiKey).trim();
      const cleanAcc = String(accountId).trim();
      if (!cleanKey || !cleanAcc) {
        res.writeHead(400, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ ok: false, error: 'API Key de Octuvia y Account ID (acc_…) son obligatorios' }));
        return true;
      }
      const resp = await fetchOctuvia(
        `${OCTUVIA_API_BASE}/accounts/${encodeURIComponent(cleanAcc)}/templates`,
        {
          method: 'GET',
          headers: { Authorization: `Bearer ${cleanKey}` },
        },
        15000
      );
      const data = await resp.json().catch(() => ({}));
      if (!resp.ok) {
        res.writeHead(400, { 'Content-Type': 'application/json' });
        res.end(
          JSON.stringify({
            ok: false,
            error: data?.error?.message || data?.message || `Octuvia HTTP ${resp.status}`,
          })
        );
        return true;
      }
      const rawList = Array.isArray(data?.data) ? data.data : [];
      const templates = rawList.map((tpl) => {
        const bodyComp = Array.isArray(tpl.components)
          ? tpl.components.find((c) => String(c?.type || '').toUpperCase() === 'BODY')
          : null;
        return {
          id: tpl.id,
          name: tpl.name,
          language: tpl.language || 'es',
          category: tpl.category || 'UTILITY',
          status: tpl.status || 'PENDING',
          qualityScore: tpl.quality_score || '',
          rejectionReason: tpl.rejection_reason || '',
          bodyText: bodyComp?.text || '',
          updatedAt: tpl.updated_at || tpl.created_at || '',
        };
      });
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ ok: true, templates }));
    } catch (err) {
      res.writeHead(500, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ ok: false, error: err.message }));
    }
    return true;
  }

  // 6B-5. Crear plantilla WABA en Octuvia (se envía a revisión de Meta)
  if (pathname === '/api/whatsapp/octuvia/templates/create' && req.method === 'POST') {
    try {
      const rawBuf = await readBodyBuffer(req, maxBodyBytes);
      const {
        octuviaApiKey = '',
        accountId = '',
        name = '',
        language = 'es',
        category = 'UTILITY',
        bodyText = '',
        exampleValues = [],
        codeExpirationMinutes = 5,
      } = JSON.parse(rawBuf.toString('utf8') || '{}');

      const resolvedFallback = resolveCredentials('central', null);
      const fallbackCreds = resolvedFallback ? resolvedFallback.creds : null;
      const cleanKey = String(octuviaApiKey || (fallbackCreds && fallbackCreds.octuviaApiKey) || '').trim();
      const cleanAcc = String(accountId || (fallbackCreds && fallbackCreds.octuviaAccountId) || '').trim();
      const cleanName = String(name)
        .trim()
        .toLowerCase()
        .replace(/[^a-z0-9_]+/g, '_')
        .replace(/^_+|_+$/g, '');
      const normalizedCategory = ['UTILITY', 'MARKETING', 'AUTHENTICATION'].includes(String(category).toUpperCase())
        ? String(category).toUpperCase()
        : 'UTILITY';
      const cleanBody = String(bodyText).trim();
      if (!cleanKey || !cleanAcc || !cleanName || (normalizedCategory !== 'AUTHENTICATION' && !cleanBody)) {
        res.writeHead(400, { 'Content-Type': 'application/json' });
        res.end(
          JSON.stringify({
            ok: false,
            error:
              normalizedCategory === 'AUTHENTICATION'
                ? 'API Key de Octuvia, Account ID y nombre de plantilla (snake_case) son obligatorios'
                : 'API Key, Account ID, nombre (snake_case) y texto del cuerpo son obligatorios',
          })
        );
        return true;
      }

      let components;
      if (normalizedCategory === 'AUTHENTICATION') {
        const expMin = Math.max(1, Math.min(90, Number(codeExpirationMinutes) || 5));
        components = [
          {
            type: 'BODY',
            add_security_recommendation: true,
          },
          {
            type: 'FOOTER',
            code_expiration_minutes: expMin,
          },
          {
            type: 'BUTTONS',
            buttons: [
              {
                type: 'OTP',
                otp_type: 'COPY_CODE',
              },
            ],
          },
        ];
      } else {
        const bodyComponent = {
          type: 'BODY',
          text: cleanBody,
        };
        const matches = cleanBody.match(/\{\{\d+\}\}/g) || [];
        if (matches.length > 0) {
          const samples = matches.map((_, idx) =>
            String((Array.isArray(exampleValues) && exampleValues[idx]) || `ejemplo_${idx + 1}`)
          );
          bodyComponent.example = { body_text: [samples] };
        }
        components = [bodyComponent];
      }

      const templatePayload = {
        name: cleanName,
        language: String(language || 'es').trim(),
        category: normalizedCategory,
        components,
      };

      const callCreateTemplate = async (targetAccountId) => {
        const r = await fetchOctuvia(
          `${OCTUVIA_API_BASE}/accounts/${encodeURIComponent(targetAccountId)}/templates`,
          {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${cleanKey}`,
              'Idempotency-Key': crypto.randomUUID(),
            },
            body: JSON.stringify(templatePayload),
          },
          15000
        );
        const rawText = await r.text().catch(() => '');
        let parsed = {};
        try {
          parsed = rawText ? JSON.parse(rawText) : {};
        } catch {
          parsed = {};
        }
        return { resp: r, data: parsed, rawText };
      };

      let usedAcc = cleanAcc;
      let result = await callCreateTemplate(usedAcc);

      // Si Octuvia devuelve 404 (p.ej. account_id desactualizado en caché), descubrir el account_id activo y reintentar
      if (!result.resp.ok && result.resp.status === 404) {
        try {
          const accResp = await fetchOctuvia(
            `${OCTUVIA_API_BASE}/accounts?platform=whatsapp`,
            {
              method: 'GET',
              headers: { Authorization: `Bearer ${cleanKey}` },
            },
            10000
          );
          if (accResp.ok) {
            const accData = await accResp.json().catch(() => ({}));
            const list = Array.isArray(accData?.data) ? accData.data : Array.isArray(accData) ? accData : [];
            const activeAcc = list.find((a) => a && a.id && a.status === 'connected') || list.find((a) => a && a.id);
            if (activeAcc && String(activeAcc.id) !== usedAcc) {
              usedAcc = String(activeAcc.id);
              result = await callCreateTemplate(usedAcc);
            }
          }
        } catch {
          // continuar con el error original
        }
      }

      const { resp, data, rawText } = result;
      if (!resp.ok) {
        const errMsg =
          (typeof data?.error === 'string' && data.error) ||
          data?.error?.message ||
          data?.message ||
          (rawText && rawText.trim().slice(0, 260)) ||
          `Octuvia HTTP ${resp.status}`;
        res.writeHead(400, { 'Content-Type': 'application/json' });
        res.end(
          JSON.stringify({
            ok: false,
            error: `${errMsg} (HTTP ${resp.status}, cuenta: ${usedAcc.slice(0, 10)}…)`,
          })
        );
        return true;
      }
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(
        JSON.stringify({
          ok: true,
          template: {
            id: data?.id || '',
            name: data?.name || cleanName,
            language: data?.language || language,
            category: data?.category || category,
            status: data?.status || 'PENDING',
            bodyText: cleanBody,
          },
        })
      );
    } catch (err) {
      res.writeHead(500, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ ok: false, error: err.message }));
    }
    return true;
  }

  // 6B-6. Enviar o quitar reacción emoji en un mensaje vía Octuvia API (WA, FB e IG)
  if (pathname === '/api/whatsapp/octuvia/reaction' && req.method === 'POST') {
    try {
      const rawBuf = await readBodyBuffer(req, maxBodyBytes);
      const { branchId = '', messageId = '', emoji = '', remove = false, credentialsOverride = null } = JSON.parse(
        rawBuf.toString('utf8') || '{}'
      );
      const resolved = resolveCredentials(branchId, null);
      const creds = credentialsOverride || (resolved ? resolved.creds : null);
      const effectiveOctuviaKey = String(
        (isOctuvia(creds) ? creds.octuviaApiKey : '') || resolveOctuviaApiKeyForSocial() || ''
      ).trim();
      const cleanMsgId = String(messageId || '').trim();
      if (!effectiveOctuviaKey) {
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ ok: false, simulated: true, error: 'Falta API Key de Octuvia' }));
        return true;
      }
      if (!cleanMsgId || !cleanMsgId.startsWith('msg_')) {
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ ok: false, simulated: true, error: 'El mensaje aún no tiene ID de Octuvia (msg_…)' }));
        return true;
      }

      const isDelete = Boolean(remove) || !String(emoji || '').trim();
      const resp = await fetchOctuvia(
        `${OCTUVIA_API_BASE}/messages/${encodeURIComponent(cleanMsgId)}/reactions`,
        {
          method: isDelete ? 'DELETE' : 'POST',
          headers: {
            ...(isDelete ? {} : { 'Content-Type': 'application/json' }),
            Authorization: `Bearer ${effectiveOctuviaKey}`,
          },
          ...(isDelete ? {} : { body: JSON.stringify({ emoji: String(emoji).trim() }) }),
        },
        10000
      );
      const data = await resp.json().catch(() => ({}));
      if (!resp.ok) {
        res.writeHead(400, { 'Content-Type': 'application/json' });
        res.end(
          JSON.stringify({
            ok: false,
            error: data?.error?.message || data?.message || `Octuvia HTTP ${resp.status}`,
          })
        );
        return true;
      }

      // Sincronizar reacción en memoria/disco para que persista tras recargar
      const cleanEmoji = String(emoji || '').trim();
      for (const conv of Object.values(state.conversations)) {
        if (!conv || !Array.isArray(conv.messages)) continue;
        const found = conv.messages.find((m) => m.id === cleanMsgId);
        if (found) {
          const cur = Array.isArray(found.reactions) ? [...found.reactions] : [];
          found.reactions = isDelete
            ? cleanEmoji
              ? cur.filter((r) => r !== cleanEmoji)
              : []
            : cleanEmoji && !cur.includes(cleanEmoji)
              ? [...cur, cleanEmoji]
              : cur;
          persistState();
          break;
        }
      }

      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ ok: true, reactions: data?.reactions || [] }));
    } catch (err) {
      res.writeHead(500, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ ok: false, error: err.message }));
    }
    return true;
  }

  // 6B-6c. Fijar o desfijar un mensaje en Octuvia API
  if (pathname === '/api/whatsapp/octuvia/pin' && req.method === 'POST') {
    try {
      const rawBuf = await readBodyBuffer(req, maxBodyBytes);
      const { branchId = '', messageId = '', pinned = true, credentialsOverride = null } = JSON.parse(
        rawBuf.toString('utf8') || '{}'
      );
      const resolved = resolveCredentials(branchId, null);
      const creds = credentialsOverride || (resolved ? resolved.creds : null);
      const effectiveOctuviaKey = String(
        (isOctuvia(creds) ? creds.octuviaApiKey : '') || resolveOctuviaApiKeyForSocial() || ''
      ).trim();
      const cleanMsgId = String(messageId || '').trim();
      if (!effectiveOctuviaKey) {
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ ok: false, simulated: true, error: 'Falta API Key de Octuvia' }));
        return true;
      }
      if (!cleanMsgId || !cleanMsgId.startsWith('msg_')) {
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ ok: false, simulated: true, error: 'El mensaje aún no tiene ID de Octuvia (msg_…)' }));
        return true;
      }

      const shouldPin = Boolean(pinned);
      const resp = await fetchOctuvia(
        `${OCTUVIA_API_BASE}/messages/${encodeURIComponent(cleanMsgId)}/pin`,
        {
          method: shouldPin ? 'POST' : 'DELETE',
          headers: {
            ...(shouldPin ? { 'Content-Type': 'application/json' } : {}),
            Authorization: `Bearer ${effectiveOctuviaKey}`,
          },
          ...(shouldPin ? { body: JSON.stringify({ pinned: true }) } : {}),
        },
        10000
      );
      const data = await resp.json().catch(() => ({}));
      if (!resp.ok) {
        res.writeHead(400, { 'Content-Type': 'application/json' });
        res.end(
          JSON.stringify({
            ok: false,
            error: data?.error?.message || data?.message || `Octuvia HTTP ${resp.status}`,
          })
        );
        return true;
      }

      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ ok: true, pinned: shouldPin }));
    } catch (err) {
      res.writeHead(500, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ ok: false, error: err.message }));
    }
    return true;
  }

  // 6B-7. Eliminar mensaje para todos (intenta revocar en Octuvia/WhatsApp y persiste borrado en bandeja + SSE)
  if (pathname === '/api/whatsapp/delete-message' && req.method === 'POST') {
    try {
      const rawBuf = await readBodyBuffer(req, maxBodyBytes);
      const {
        branchId = '',
        conversationId = '',
        customerPhone = '',
        messageId = '',
        forEveryone = true,
        credentialsOverride = null,
      } = JSON.parse(rawBuf.toString('utf8') || '{}');

      const cleanMsgId = String(messageId || '').trim();
      if (!cleanMsgId) {
        res.writeHead(400, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ ok: false, error: 'Falta messageId' }));
        return true;
      }

      const resolved = resolveCredentials(branchId, null);
      const creds = credentialsOverride || (resolved ? resolved.creds : null);
      const effectiveOctuviaKey = String(
        (isOctuvia(creds) ? creds.octuviaApiKey : '') || resolveOctuviaApiKeyForSocial() || ''
      ).trim();

      let remoteRevoked = false;
      let remoteError = '';

      if (forEveryone && effectiveOctuviaKey && cleanMsgId.startsWith('msg_')) {
        const endpoints = [
          { method: 'DELETE', url: `${OCTUVIA_API_BASE}/messages/${encodeURIComponent(cleanMsgId)}` },
          { method: 'POST', url: `${OCTUVIA_API_BASE}/messages/${encodeURIComponent(cleanMsgId)}/revoke` },
        ];
        for (const ep of endpoints) {
          try {
            const resp = await fetchOctuvia(
              ep.url,
              {
                method: ep.method,
                headers: {
                  Authorization: `Bearer ${effectiveOctuviaKey}`,
                  ...(ep.method === 'POST' ? { 'Content-Type': 'application/json' } : {}),
                },
                ...(ep.method === 'POST' ? { body: JSON.stringify({ for_everyone: true }) } : {}),
              },
              10000
            );
            if (resp.ok) {
              remoteRevoked = true;
              remoteError = '';
              break;
            }
            const errData = await resp.json().catch(() => ({}));
            remoteError = errData?.error?.message || errData?.message || `HTTP ${resp.status}`;
            if (resp.status !== 404 && resp.status !== 405) {
              break;
            }
          } catch (e) {
            remoteError = e instanceof Error ? e.message : 'Error de conexión con Octuvia';
          }
        }
      }

      const cleanConvId = String(conversationId || '').trim();
      const cleanPhone = normalizePhone(customerPhone);
      let updatedConv = null;

      for (const conv of Object.values(state.conversations)) {
        if (!conv || !Array.isArray(conv.messages)) continue;
        if (
          cleanConvId &&
          conv.id !== cleanConvId &&
          (!cleanPhone || normalizePhone(conv.customerPhone) !== cleanPhone)
        ) {
          continue;
        }
        const found = conv.messages.find((m) => m && m.id === cleanMsgId);
        if (found) {
          found.isDeleted = true;
          found.text = 'Este mensaje fue eliminado';
          delete found.mediaUrl;
          delete found.mediaType;
          delete found.mediaFilename;
          updatedConv = conv;
          break;
        }
      }

      // Fallback: buscar por messageId en todas las conversaciones si no coincidió conversationId
      if (!updatedConv) {
        for (const conv of Object.values(state.conversations)) {
          if (!conv || !Array.isArray(conv.messages)) continue;
          const found = conv.messages.find((m) => m && m.id === cleanMsgId);
          if (found) {
            found.isDeleted = true;
            found.text = 'Este mensaje fue eliminado';
            delete found.mediaUrl;
            delete found.mediaType;
            delete found.mediaFilename;
            updatedConv = conv;
            break;
          }
        }
      }

      if (updatedConv) {
        persistState();
        if (typeof broadcastSseEvent === 'function') {
          broadcastSseEvent({
            action: 'whatsapp_message',
            branchId: state.config?.numberMode === 'per_branch' ? updatedConv.branchId || 'all' : 'all',
            conversation: updatedConv,
          });
        }
      }

      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(
        JSON.stringify({
          ok: true,
          remoteRevoked,
          persisted: Boolean(updatedConv),
          ...(remoteError && !remoteRevoked ? { remoteNote: remoteError } : {}),
        })
      );
    } catch (err) {
      res.writeHead(500, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ ok: false, error: err.message }));
    }
    return true;
  }

  // 6B-6b. Mostrar «escribiendo...» (typing_on) en Octuvia API
  if (pathname === '/api/whatsapp/octuvia/typing' && req.method === 'POST') {
    try {
      const rawBuf = await readBodyBuffer(req, maxBodyBytes);
      const {
        branchId = '',
        conversationId = '',
        octuviaConversationId = '',
        toPhone = '',
        channel = 'whatsapp',
        credentialsOverride = null,
      } = JSON.parse(rawBuf.toString('utf8') || '{}');
      const resolved = resolveCredentials(branchId, null);
      const creds = credentialsOverride || (resolved ? resolved.creds : null);
      const apiKey = String(
        (isOctuvia(creds) ? creds.octuviaApiKey : '') || resolveOctuviaApiKeyForSocial() || ''
      ).trim();

      let targetOctConvId = String(octuviaConversationId || '').trim();
      if (!targetOctConvId) {
        const directConv = conversationId ? state.conversations[conversationId] : null;
        if (directConv?.octuviaConversationId) {
          targetOctConvId = String(directConv.octuviaConversationId).trim();
        } else if (toPhone) {
          const targetCh = ['whatsapp', 'facebook', 'instagram'].includes(channel) ? channel : 'whatsapp';
          const isSoc = targetCh === 'facebook' || targetCh === 'instagram';
          const normTarget = isSoc ? String(toPhone).trim() : normalizePhone(toPhone);
          const matched = Object.values(state.conversations).find((c) => {
            if (!c || (c.channel || 'whatsapp') !== targetCh || !c.octuviaConversationId) return false;
            return isSoc
              ? String(c.customerPhone || '').trim() === normTarget
              : normalizePhone(c.customerPhone).slice(-9) === normTarget.slice(-9);
          });
          if (matched?.octuviaConversationId) {
            targetOctConvId = String(matched.octuviaConversationId).trim();
          }
        }
      }

      if (!apiKey || !targetOctConvId) {
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ ok: false, skipped: true }));
        return true;
      }

      const typingRes = await sendOctuviaTyping(apiKey, targetOctConvId);
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify(typingRes));
    } catch (err) {
      res.writeHead(500, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ ok: false, error: err.message }));
    }
    return true;
  }

  // 6B-6c. Marcar conversación como leída (visto / doble check azul) en Octuvia API
  if (pathname === '/api/whatsapp/octuvia/mark-read' && req.method === 'POST') {
    try {
      const rawBuf = await readBodyBuffer(req, maxBodyBytes);
      const {
        branchId = '',
        conversationId = '',
        octuviaConversationId = '',
        toPhone = '',
        channel = 'whatsapp',
        credentialsOverride = null,
      } = JSON.parse(rawBuf.toString('utf8') || '{}');
      const resolved = resolveCredentials(branchId, null);
      const creds = credentialsOverride || (resolved ? resolved.creds : null);
      const apiKey = String(
        (isOctuvia(creds) ? creds.octuviaApiKey : '') || resolveOctuviaApiKeyForSocial() || ''
      ).trim();

      let matchedConv = conversationId ? state.conversations[conversationId] : null;
      if (!matchedConv && toPhone) {
        const targetCh = ['whatsapp', 'facebook', 'instagram'].includes(channel) ? channel : 'whatsapp';
        const isSoc = targetCh === 'facebook' || targetCh === 'instagram';
        const normTarget = isSoc ? String(toPhone).trim() : normalizePhone(toPhone);
        matchedConv =
          Object.values(state.conversations).find((c) => {
            if (!c || (c.channel || 'whatsapp') !== targetCh) return false;
            return isSoc
              ? String(c.customerPhone || '').trim() === normTarget
              : normalizePhone(c.customerPhone).slice(-9) === normTarget.slice(-9);
          }) || null;
      }

      if (matchedConv && (matchedConv.unreadCount || 0) > 0) {
        matchedConv.unreadCount = 0;
        persistState();
      }

      const targetOctConvId = String(
        octuviaConversationId || matchedConv?.octuviaConversationId || ''
      ).trim();

      if (!apiKey || !targetOctConvId) {
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ ok: true, skippedOctuvia: true }));
        return true;
      }

      const readRes = await sendOctuviaMarkRead(apiKey, targetOctConvId);
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify(readRes));
    } catch (err) {
      res.writeHead(500, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ ok: false, error: err.message }));
    }
    return true;
  }

  // 6B-7. Enviar evento de prueba (webhook.test) al endpoint registrado en Octuvia
  if (pathname === '/api/whatsapp/octuvia/test-webhook' && req.method === 'POST') {
    try {
      const rawBuf = await readBodyBuffer(req, maxBodyBytes);
      const { octuviaApiKey = '', endpointId = '' } = JSON.parse(rawBuf.toString('utf8') || '{}');
      const cleanKey = String(octuviaApiKey).trim();
      const cleanId = String(endpointId).trim();
      if (!cleanKey || !cleanId) {
        res.writeHead(400, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ ok: false, error: 'API Key de Octuvia y Webhook Endpoint ID (we_…) son obligatorios' }));
        return true;
      }
      const resp = await fetchOctuvia(
        `${OCTUVIA_API_BASE}/webhook-endpoints/${encodeURIComponent(cleanId)}/test`,
        {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${cleanKey}`,
          },
        },
        15000
      );
      const data = await resp.json().catch(() => ({}));
      if (!resp.ok) {
        res.writeHead(400, { 'Content-Type': 'application/json' });
        res.end(
          JSON.stringify({
            ok: false,
            error: data?.error?.message || data?.message || `Octuvia HTTP ${resp.status}`,
          })
        );
        return true;
      }
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ ok: true, delivery: data }));
    } catch (err) {
      res.writeHead(500, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ ok: false, error: err.message }));
    }
    return true;
  }

  // 6B-8. Reconectar un número WhatsApp existente en Octuvia sin perder el account_id
  if (pathname === '/api/whatsapp/octuvia/reconnect' && req.method === 'POST') {
    try {
      const rawBuf = await readBodyBuffer(req, maxBodyBytes);
      const { octuviaApiKey = '', accountId = '' } = JSON.parse(rawBuf.toString('utf8') || '{}');
      const cleanKey = String(octuviaApiKey).trim();
      const cleanAcc = String(accountId).trim();
      if (!cleanKey || !cleanAcc) {
        res.writeHead(400, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ ok: false, error: 'API Key de Octuvia y Account ID (acc_…) son obligatorios' }));
        return true;
      }
      const resp = await fetchOctuvia(
        `${OCTUVIA_API_BASE}/accounts/${encodeURIComponent(cleanAcc)}/reconnect`,
        {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${cleanKey}`,
            'Idempotency-Key': crypto.randomUUID(),
          },
        },
        15000
      );
      const data = await resp.json().catch(() => ({}));
      if (!resp.ok) {
        res.writeHead(400, { 'Content-Type': 'application/json' });
        res.end(
          JSON.stringify({
            ok: false,
            error: data?.error?.message || data?.message || `Octuvia HTTP ${resp.status}`,
          })
        );
        return true;
      }
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ ok: true, account: data }));
    } catch (err) {
      res.writeHead(500, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ ok: false, error: err.message }));
    }
    return true;
  }

  // 6B-9. Reconciliar eventos perdidos desde Octuvia (GET /events) tras reinicios o caídas
  if (pathname === '/api/whatsapp/octuvia/reconcile-events' && req.method === 'POST') {
    try {
      const rawBuf = await readBodyBuffer(req, maxBodyBytes);
      const { octuviaApiKey = '', accountId = '', limit = 50 } = JSON.parse(rawBuf.toString('utf8') || '{}');
      const cleanKey = String(octuviaApiKey).trim();
      if (!cleanKey) {
        res.writeHead(400, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ ok: false, error: 'API Key de Octuvia es obligatoria' }));
        return true;
      }
      const clampedLimit = Math.max(1, Math.min(100, Number(limit) || 50));
      const query = new URLSearchParams({ limit: String(clampedLimit) });
      if (String(accountId || '').trim()) {
        query.set('account_id', String(accountId).trim());
      }
      const resp = await fetchOctuvia(
        `${OCTUVIA_API_BASE}/events?${query.toString()}`,
        {
          method: 'GET',
          headers: { Authorization: `Bearer ${cleanKey}` },
        },
        15000
      );
      const data = await resp.json().catch(() => ({}));
      if (!resp.ok) {
        res.writeHead(400, { 'Content-Type': 'application/json' });
        res.end(
          JSON.stringify({
            ok: false,
            error: data?.error?.message || data?.message || `Octuvia HTTP ${resp.status}`,
          })
        );
        return true;
      }
      const eventsList = Array.isArray(data?.data) ? [...data.data].reverse() : [];
      let processed = 0;
      let skipped = 0;
      for (const evt of eventsList) {
        const evtId = String(evt?.id || '').trim();
        if (evtId && processedOctuviaEvents.has(evtId)) {
          skipped += 1;
          continue;
        }
        await processOctuviaWebhookEvent(evt, broadcastSseEvent, { skipBotReply: true });
        processed += 1;
      }
      if (processed > 0) {
        persistState();
      }
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(
        JSON.stringify({
          ok: true,
          fetched: eventsList.length,
          processed,
          skipped,
        })
      );
    } catch (err) {
      res.writeHead(500, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ ok: false, error: err.message }));
    }
    return true;
  }

  // 6C. Probar conexión de Facebook Messenger o Instagram Direct (Octuvia o Meta Graph API directa)
  if (pathname === '/api/whatsapp/test-social-connection' && req.method === 'POST') {
    try {
      const rawBuf = await readBodyBuffer(req, maxBodyBytes);
      const {
        channel = 'facebook',
        provider = 'meta_direct',
        octuviaApiKey = '',
        octuviaAccountId = '',
        pageId = '',
        accountId = '',
        accessToken = '',
        apiVersion = getMetaGraphApiVersion(),
      } = JSON.parse(rawBuf.toString('utf8') || '{}');

      const isInstagram = channel === 'instagram';

      if (provider === 'octuvia') {
        const cleanKey =
          String(octuviaApiKey || '').trim() || resolveOctuviaApiKeyForSocial();
        const cleanAccId = String(octuviaAccountId || '').trim();
        if (!cleanKey) {
          res.writeHead(400, { 'Content-Type': 'application/json' });
          res.end(
            JSON.stringify({
              ok: false,
              error: 'Falta la API Key de Octuvia. Configúrala primero en la sección de WhatsApp (Octuvia) o pégala arriba.',
            })
          );
          return true;
        }
        const accResp = await fetchOctuvia(
          `${OCTUVIA_API_BASE}/accounts`,
          { method: 'GET', headers: { Authorization: `Bearer ${cleanKey}` } },
          15000
        );
        const accData = await accResp.json().catch(() => ({}));
        if (!accResp.ok) {
          res.writeHead(400, { 'Content-Type': 'application/json' });
          res.end(
            JSON.stringify({
              ok: false,
              error: accData?.error?.message || accData?.message || `Error Octuvia HTTP ${accResp.status}`,
            })
          );
          return true;
        }
        const rawList = Array.isArray(accData?.data) ? accData.data : Array.isArray(accData) ? accData : [];
        const matched = cleanAccId
          ? rawList.find((a) => a && String(a.id || '').trim() === cleanAccId)
          : rawList.find((a) => a && normalizeOctuviaPlatformToChannel(a.platform) === (isInstagram ? 'instagram' : 'facebook'));

        if (!matched) {
          res.writeHead(404, { 'Content-Type': 'application/json' });
          res.end(
            JSON.stringify({
              ok: false,
              error: cleanAccId
                ? `No se encontró la cuenta ${cleanAccId} en tu workspace de Octuvia.`
                : isInstagram
                  ? 'No se encontró ninguna cuenta de Instagram conectada en Octuvia.'
                  : 'No se encontró ninguna página de Facebook conectada en Octuvia.',
            })
          );
          return true;
        }

        const igUser = String(matched.instagram?.username || matched.username || '').trim().replace(/^@/, '');
        const displayName = String(
          matched.name ||
            matched.facebook?.page_name ||
            matched.messenger?.page_name ||
            matched.instagram?.name ||
            igUser ||
            matched.id
        ).trim();

        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(
          JSON.stringify({
            ok: true,
            channel: isInstagram ? 'instagram' : 'facebook',
            id: String(matched.id),
            name: displayName,
            username: igUser,
            category: matched.platform || '',
          })
        );
        return true;
      }

      const targetId = String(isInstagram ? accountId : pageId).trim();
      const token = String(accessToken || '').trim();
      if (!targetId || !token) {
        res.writeHead(400, { 'Content-Type': 'application/json' });
        res.end(
          JSON.stringify({
            ok: false,
            error: isInstagram
              ? 'Instagram Business Account ID y Access Token son obligatorios'
              : 'Facebook Page ID y Page Access Token son obligatorios',
          })
        );
        return true;
      }

      const fields = isInstagram ? 'id,username,name' : 'id,name,category';
      const resp = await fetch(
        `https://graph.facebook.com/${apiVersion}/${encodeURIComponent(targetId)}?fields=${fields}`,
        {
          headers: { Authorization: `Bearer ${token}` },
        }
      );
      const data = await resp.json().catch(() => ({}));
      if (!resp.ok) {
        res.writeHead(400, { 'Content-Type': 'application/json' });
        res.end(
          JSON.stringify({
            ok: false,
            error: data?.error?.message || `Error HTTP ${resp.status}`,
          })
        );
        return true;
      }

      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(
        JSON.stringify({
          ok: true,
          channel: isInstagram ? 'instagram' : 'facebook',
          id: data.id || targetId,
          name: data.name || '',
          username: data.username || '',
          category: data.category || '',
        })
      );
    } catch (err) {
      res.writeHead(500, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ ok: false, error: err.message }));
    }
    return true;
  }

  // 6D. Descubrir cuentas de Facebook Messenger e Instagram conectadas en Octuvia (GET /v1/accounts)
  if (pathname === '/api/whatsapp/octuvia/social-accounts' && req.method === 'POST') {
    try {
      const rawBuf = await readBodyBuffer(req, maxBodyBytes);
      const { octuviaApiKey = '' } = JSON.parse(rawBuf.toString('utf8') || '{}');
      const cleanKey = String(octuviaApiKey || '').trim() || resolveOctuviaApiKeyForSocial();
      if (!cleanKey) {
        res.writeHead(400, { 'Content-Type': 'application/json' });
        res.end(
          JSON.stringify({
            ok: false,
            error: 'Falta la API Key de Octuvia (octuvia_live_…). Configúrala en WhatsApp o pégala para detectar tus páginas.',
          })
        );
        return true;
      }

      const resp = await fetchOctuvia(
        `${OCTUVIA_API_BASE}/accounts`,
        {
          method: 'GET',
          headers: { Authorization: `Bearer ${cleanKey}` },
        },
        15000
      );
      const data = await resp.json().catch(() => ({}));
      if (!resp.ok) {
        res.writeHead(400, { 'Content-Type': 'application/json' });
        res.end(
          JSON.stringify({
            ok: false,
            error: data?.error?.message || data?.message || `Error Octuvia HTTP ${resp.status}`,
          })
        );
        return true;
      }

      const rawList = Array.isArray(data?.data) ? data.data : Array.isArray(data) ? data : [];
      const accounts = rawList.map((acc) => {
        const ch = normalizeOctuviaPlatformToChannel(acc?.platform) || 'whatsapp';
        const username = String(acc?.instagram?.username || acc?.username || '').trim().replace(/^@/, '');
        const pageId = String(
          acc?.facebook?.page_id ||
            acc?.messenger?.page_id ||
            acc?.instagram?.account_id ||
            acc?.instagram?.ig_user_id ||
            acc?.page_id ||
            ''
        ).trim();
        const name = String(
          acc?.name ||
            acc?.facebook?.page_name ||
            acc?.messenger?.page_name ||
            acc?.instagram?.name ||
            (username ? `@${username}` : '') ||
            acc?.whatsapp?.phone_number ||
            acc?.id ||
            ''
        ).trim();
        return {
          id: String(acc?.id || ''),
          name,
          platform: String(acc?.platform || ch),
          channel: ch,
          status: String(acc?.status || 'active'),
          username,
          pageId,
          phoneNumber: String(acc?.whatsapp?.phone_number || ''),
        };
      });

      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(
        JSON.stringify({
          ok: true,
          accounts,
          facebookAccounts: accounts.filter((a) => a.channel === 'facebook'),
          instagramAccounts: accounts.filter((a) => a.channel === 'instagram'),
        })
      );
    } catch (err) {
      res.writeHead(500, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ ok: false, error: err.message }));
    }
    return true;
  }

  // 7C. Consultar perfil y configuración de WhatsApp Business en Octuvia (GET /accounts/{id}/whatsapp/settings)
  if (pathname === '/api/whatsapp/octuvia/profile/get' && req.method === 'POST') {
    try {
      const rawBuf = await readBodyBuffer(req, maxBodyBytes);
      const { octuviaApiKey = '', accountId = '' } = JSON.parse(rawBuf.toString('utf8') || '{}');
      const cleanKey = String(octuviaApiKey).trim();
      const cleanAcc = String(accountId).trim();
      if (!cleanKey || !cleanAcc) {
        res.writeHead(400, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ ok: false, error: 'API Key de Octuvia y Account ID son obligatorios' }));
        return true;
      }
      const resp = await fetchOctuvia(
        `${OCTUVIA_API_BASE}/accounts/${encodeURIComponent(cleanAcc)}/whatsapp/settings`,
        {
          method: 'GET',
          headers: { Authorization: `Bearer ${cleanKey}` },
        },
        15000
      );
      const data = await resp.json().catch(() => ({}));
      if (!resp.ok) {
        res.writeHead(400, { 'Content-Type': 'application/json' });
        res.end(
          JSON.stringify({
            ok: false,
            error: data?.error?.message || data?.message || `Octuvia HTTP ${resp.status}`,
          })
        );
        return true;
      }
      const prof = data?.profile || data?.data || data || {};
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(
        JSON.stringify({
          ok: true,
          profile: {
            about: prof.about || '',
            address: prof.address || '',
            description: prof.description || '',
            email: prof.email || '',
            profilePictureUrl: prof.profile_picture_url || prof.profilePictureUrl || '',
            vertical: prof.vertical || '',
            websites: Array.isArray(prof.websites) ? prof.websites : [],
            timezone: data?.timezone || prof.timezone || 'America/Lima',
          },
        })
      );
    } catch (err) {
      res.writeHead(500, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ ok: false, error: err.message }));
    }
    return true;
  }

  // 7D. Actualizar perfil y/o zona horaria de WhatsApp Business en Octuvia
  if (pathname === '/api/whatsapp/octuvia/profile/update' && req.method === 'POST') {
    try {
      const rawBuf = await readBodyBuffer(req, maxBodyBytes);
      const {
        octuviaApiKey = '',
        accountId = '',
        about,
        address,
        description,
        email,
        vertical,
        websites,
        timezone,
      } = JSON.parse(rawBuf.toString('utf8') || '{}');
      const cleanKey = String(octuviaApiKey).trim();
      const cleanAcc = String(accountId).trim();
      if (!cleanKey || !cleanAcc) {
        res.writeHead(400, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ ok: false, error: 'API Key de Octuvia y Account ID son obligatorios' }));
        return true;
      }

      const profileBody = {
        ...(about !== undefined ? { about: String(about).slice(0, 139) } : {}),
        ...(address !== undefined ? { address: String(address).slice(0, 256) } : {}),
        ...(description !== undefined ? { description: String(description).slice(0, 512) } : {}),
        ...(email !== undefined && String(email).trim() ? { email: String(email).trim() } : {}),
        ...(vertical !== undefined && String(vertical).trim() ? { vertical: String(vertical).trim() } : {}),
        ...(Array.isArray(websites)
          ? { websites: websites.map((w) => String(w || '').trim()).filter((w) => /^https?:\/\//i.test(w)).slice(0, 2) }
          : {}),
      };

      const resp = await fetchOctuvia(
        `${OCTUVIA_API_BASE}/accounts/${encodeURIComponent(cleanAcc)}/whatsapp/profile`,
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${cleanKey}`,
          },
          body: JSON.stringify(profileBody),
        },
        15000
      );
      const data = await resp.json().catch(() => ({}));
      if (!resp.ok) {
        res.writeHead(400, { 'Content-Type': 'application/json' });
        res.end(
          JSON.stringify({
            ok: false,
            error: data?.error?.message || data?.message || `Octuvia HTTP ${resp.status}`,
          })
        );
        return true;
      }

      if (timezone && String(timezone).trim()) {
        await fetchOctuvia(
          `${OCTUVIA_API_BASE}/accounts/${encodeURIComponent(cleanAcc)}/whatsapp/timezone`,
          {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${cleanKey}`,
            },
            body: JSON.stringify({ timezone: String(timezone).trim() }),
          },
          10000
        ).catch(() => {});
      }

      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ ok: true, result: data }));
    } catch (err) {
      res.writeHead(500, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ ok: false, error: err.message }));
    }
    return true;
  }

  // 7E. Importar conversaciones y mensajes recientes desde Octuvia (GET /conversations + /messages)
  if (pathname === '/api/whatsapp/octuvia/conversations/sync' && req.method === 'POST') {
    try {
      const rawBuf = await readBodyBuffer(req, maxBodyBytes);
      const { octuviaApiKey = '', accountId = '', limit = 20 } = JSON.parse(rawBuf.toString('utf8') || '{}');
      const cleanKey = String(octuviaApiKey).trim();
      const cleanAcc = String(accountId).trim();
      if (!cleanKey) {
        res.writeHead(400, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ ok: false, error: 'API Key de Octuvia es obligatoria' }));
        return true;
      }

      const buildScopedConversations = () => {
        const allConvs = Object.values(state.conversations);
        const social = getMetaSocialConfig();
        const allowedSocialAccs = new Set(
          [social.facebookOctuviaAccountId, social.instagramOctuviaAccountId]
            .map((v) => String(v || '').trim())
            .filter(Boolean)
        );
        const scoped = cleanAcc
          ? allConvs.filter(
              (c) =>
                !c.octuviaAccountId ||
                c.octuviaAccountId === cleanAcc ||
                c.channel === 'facebook' ||
                c.channel === 'instagram' ||
                allowedSocialAccs.has(String(c.octuviaAccountId))
            )
          : allConvs;
        scoped.sort((a, b) => Date.parse(b.lastMessageAt || 0) - Date.parse(a.lastMessageAt || 0));
        return scoped;
      };

      const syncCacheKey = `${cleanKey.slice(-8)}:${cleanAcc || 'all'}`;
      const lastDoneAt = octuviaSyncLastDone.get(syncCacheKey) || 0;
      if (octuviaSyncInFlight.has(syncCacheKey) || Date.now() - lastDoneAt < OCTUVIA_SYNC_COOLDOWN_MS) {
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(
          JSON.stringify({
            ok: true,
            imported: 0,
            cached: true,
            conversations: buildScopedConversations(),
          })
        );
        return true;
      }

      let releaseSyncLock;
      const syncLockPromise = new Promise((resolve) => {
        releaseSyncLock = resolve;
      });
      octuviaSyncInFlight.set(syncCacheKey, syncLockPromise);
      try {
      const safeLimit = String(Math.min(50, Math.max(1, Number(limit) || 20)));
      const fetchOctuviaJson = async (url) => {
        const resp = await fetchOctuvia(
          url,
          {
            method: 'GET',
            headers: { Authorization: `Bearer ${cleanKey}` },
          },
          15000
        );
        const data = await resp.json().catch(() => ({}));
        return { resp, data };
      };

      const fetchConvList = async (accFilter) => {
        const query = new URLSearchParams({
          limit: safeLimit,
          ...(accFilter ? { account_id: accFilter } : {}),
        });
        return fetchOctuviaJson(`${OCTUVIA_API_BASE}/conversations?${query.toString()}`);
      };

      let { resp: listResp, data: listData } = await fetchConvList(cleanAcc);
      // Si Octuvia devuelve 404/400/422, intentar variante por cuenta (/accounts/:id/conversations) y sin filtro
      if (!listResp.ok && cleanAcc && (listResp.status === 400 || listResp.status === 404 || listResp.status === 422)) {
        const accScoped = await fetchOctuviaJson(
          `${OCTUVIA_API_BASE}/accounts/${encodeURIComponent(cleanAcc)}/conversations?limit=${safeLimit}`
        );
        if (accScoped.resp.ok) {
          listResp = accScoped.resp;
          listData = accScoped.data;
        } else {
          const fallbackRes = await fetchConvList('');
          listResp = fallbackRes.resp;
          listData = fallbackRes.data;
        }
      }

      // Si /conversations no existe en esta versión de Octuvia API (HTTP 404), reconciliar vía GET /events
      if (!listResp.ok && listResp.status === 404) {
        const evtQuery = new URLSearchParams({
          limit: '100',
          ...(cleanAcc ? { account_id: cleanAcc } : {}),
        });
        let evtRes = await fetchOctuviaJson(`${OCTUVIA_API_BASE}/events?${evtQuery.toString()}`);
        if (!evtRes.resp.ok && cleanAcc) {
          evtRes = await fetchOctuviaJson(`${OCTUVIA_API_BASE}/events?limit=100`);
        }
        if (evtRes.resp.ok) {
          const eventsList = Array.isArray(evtRes.data?.data) ? [...evtRes.data.data].reverse() : [];
          let replayed = 0;
          for (const evt of eventsList) {
            const evtId = String(evt?.id || '').trim();
            if (evtId && processedOctuviaEvents.has(evtId)) continue;
            await processOctuviaWebhookEvent(evt, broadcastSseEvent, { skipBotReply: true });
            replayed += 1;
          }
          if (replayed > 0) {
            persistState();
          }
          const scopedConvs = buildScopedConversations();
          res.writeHead(200, { 'Content-Type': 'application/json' });
          res.end(
            JSON.stringify({
              ok: true,
              imported: replayed,
              source: 'events',
              conversations: scopedConvs,
            })
          );
          return true;
        }
      }

      if (!listResp.ok) {
        res.writeHead(400, { 'Content-Type': 'application/json' });
        res.end(
          JSON.stringify({
            ok: false,
            error: listData?.error?.message || listData?.message || `Octuvia HTTP ${listResp.status}`,
          })
        );
        return true;
      }
      const rawConvs = Array.isArray(listData?.data) ? listData.data : [];
      const defaultBranch = (state.branches[0] && state.branches[0].id) || 'tenant-1';
      let importedCount = 0;

      for (const rc of rawConvs) {
        const convAccId = String(rc?.account_id || cleanAcc || '').trim();
        const convChannel = detectOctuviaChannel(null, rc, convAccId);
        const isSocialConv = convChannel === 'facebook' || convChannel === 'instagram';
        const phone = isSocialConv
          ? extractOctuviaSocialContactTarget(rc, convChannel, 'from')
          : extractOctuviaContactTarget(rc, 'from');
        if (!phone) continue;
        if (!isSocialConv) {
          migrateCorruptedBsuidConversation(defaultBranch, phone, rc?.id || null);
        }
        const convKey = isSocialConv
          ? `${convChannel}_${defaultBranch}_${phone}`
          : `${defaultBranch}:${phone}`;
        const existing = state.conversations[convKey];
        const conv = existing || {
          id: convKey,
          channel: convChannel,
          customerPhone: phone,
          customerName: isSocialConv
            ? extractOctuviaSocialProfileName(rc, convChannel, phone)
            : String(rc?.contact?.name || (isWhatsAppUserId(phone) ? phone : `+${phone}`)).trim(),
          branchId: defaultBranch,
          controlMode: 'human',
          currentNodeId: 'welcome',
          pendingStep: null,
          cart: [],
          tags: [],
          unreadCount: Number(rc?.unread_count || 0),
          lastMessageAt: rc?.last_message_at || rc?.created_at || new Date().toISOString(),
          lastCustomerMessageAt: rc?.last_inbound_at || rc?.last_message_at || new Date().toISOString(),
          messages: [],
        };
        if (!conv.channel) conv.channel = convChannel;
        if (isSocialConv) {
          const detectedSocialName = extractOctuviaSocialProfileName(rc, convChannel, phone);
          if (!isGenericSocialName(detectedSocialName) && isGenericSocialName(conv.customerName)) {
            conv.customerName = detectedSocialName;
          }
          // Si sigue como "Messenger 5741" y hay Facebook Access Token configurado, intentar resolver el nombre real vía Meta Graph API
          if (isGenericSocialName(conv.customerName)) {
            const socialCfg = getMetaSocialConfig();
            const tokenForLookup =
              convChannel === 'instagram' ? socialCfg.instagramAccessToken : socialCfg.facebookAccessToken;
            if (tokenForLookup) {
              const prof = await fetchMetaSocialProfile(convChannel, phone, tokenForLookup);
              if (prof?.name && !isGenericSocialName(prof.name)) {
                conv.customerName = prof.name;
              }
            }
          }
        }
        if (rc?.id) conv.octuviaConversationId = String(rc.id);
        if (convAccId) conv.octuviaAccountId = convAccId;
        if (rc?.window_expires_at) conv.windowExpiresAt = String(rc.window_expires_at);
        if (rc?.last_attribution || rc?.first_attribution) {
          conv.attribution = rc.last_attribution || rc.first_attribution;
          if (!conv.tags.includes('Anuncio Meta')) conv.tags.push('Anuncio Meta');
        }

        // Traer los últimos 25 mensajes del hilo
        if (rc?.id) {
          const msgResp = await fetchOctuvia(
            `${OCTUVIA_API_BASE}/conversations/${encodeURIComponent(String(rc.id))}/messages?limit=25`,
            {
              method: 'GET',
              headers: { Authorization: `Bearer ${cleanKey}` },
            },
            12000
          ).catch(() => null);
          if (msgResp && msgResp.ok) {
            const msgData = await msgResp.json().catch(() => ({}));
            const rawMsgs = Array.isArray(msgData?.data) ? msgData.data : [];
            const byId = new Map(conv.messages.map((m) => [m.id, m]));
            for (const rm of rawMsgs) {
              const mid = String(rm?.id || '').trim();
              if (!mid) continue;
              const existingMsg = byId.get(mid);
              const existingNeedsMediaRepair = Boolean(
                existingMsg &&
                  (existingMsg.text === '[interactive]' ||
                    (existingMsg.mediaType &&
                      (!existingMsg.mediaUrl || /\/octuvia-media\//i.test(String(existingMsg.mediaUrl)))) ||
                    /^\s*(\[(image|video|audio|document|sticker|file|voice|ptt)\]|imagen|video|audio|documento)\s*$/i.test(
                      String(existingMsg.text || '')
                    ))
              );
              if (existingMsg && !existingNeedsMediaRepair) {
                continue;
              }
              const content = rm?.content || {};
              const mType = String(rm?.type || 'text').toLowerCase();
              const isIn = String(rm?.direction || '').toLowerCase() === 'inbound';
              const syncMedia = extractOctuviaMessageMedia(rm);
              let syncMediaUrl = null;
              if (syncMedia && (syncMedia.mediaUrl || syncMedia.mediaId)) {
                syncMediaUrl =
                  (await cacheOctuviaMediaToDisk(
                    { octuviaApiKey: cleanKey },
                    syncMedia.mediaUrl,
                    syncMedia.mediaType,
                    syncMedia.mediaFilename,
                    mid,
                    syncMedia.mediaId || null,
                    convAccId || null
                  )) ||
                  syncMedia.mediaUrl ||
                  buildOctuviaMediaProxyUrl(
                    `${mid}.${guessMediaExtension('', syncMedia.mediaFilename, syncMedia.mediaType)}`
                  );
              }
              let txt = content?.text?.body || syncMedia?.caption || content?.caption || '';
              let loc = null;
              let interactiveExtra = {};
              const rawInteractive =
                content?.interactive ||
                rm?.interactive ||
                (mType === 'interactive' && content && typeof content === 'object' ? content : null);
              if ((mType === 'interactive' || rawInteractive) && rawInteractive) {
                const normInt = normalizeOctuviaInteractive(rawInteractive);
                if (normInt) {
                  if (!txt && normInt.body) txt = normInt.body;
                  interactiveExtra = {
                    interactiveType: normInt.type,
                    ...(normInt.header ? { headerText: normInt.header } : {}),
                    ...(normInt.footer ? { footerText: normInt.footer } : {}),
                    ...(normInt.type === 'buttons' && Array.isArray(normInt.buttons)
                      ? { buttons: normInt.buttons.map((b) => ({ id: b.id, label: b.title })) }
                      : {}),
                    ...(normInt.type === 'list' && normInt.list
                      ? {
                          listButtonText: normInt.list.button_text,
                          buttons: (normInt.list.sections || []).flatMap((sec) =>
                            (sec.rows || []).map((r) => ({
                              id: r.id,
                              label: r.title,
                              ...(r.description ? { description: r.description } : {}),
                              ...(sec.title ? { sectionTitle: sec.title } : {}),
                            }))
                          ),
                        }
                      : {}),
                    ...(normInt.type === 'cta_url' && normInt.cta_url
                      ? {
                          ctaLabel: normInt.cta_url.display_text,
                          ctaUrl: normInt.cta_url.url,
                        }
                      : {}),
                  };
                }
              }
              if (mType === 'location' && content.location) {
                loc = {
                  lat: Number(content.location.latitude),
                  lng: Number(content.location.longitude),
                  name: content.location.name || '',
                  address: content.location.address || '',
                };
                txt = `Ubicación compartida: ${loc.name || loc.address || `${loc.lat}, ${loc.lng}`}`;
              }
              if (!txt && !syncMediaUrl) txt = `[${mType}]`;
              const builtMsg = {
                id: mid,
                sender: isIn ? 'customer' : 'agent',
                senderName: isIn ? conv.customerName : 'Octuvia',
                text: String(txt),
                timestamp: rm?.created_at || new Date().toISOString(),
                status: rm?.status || (isIn ? undefined : 'sent'),
                ...interactiveExtra,
                ...(syncMedia ? { mediaType: syncMedia.mediaType } : {}),
                ...(syncMediaUrl ? { mediaUrl: syncMediaUrl } : {}),
                ...(syncMedia?.mediaId ? { mediaId: syncMedia.mediaId } : {}),
                ...(syncMedia?.mediaFilename ? { mediaFilename: syncMedia.mediaFilename } : {}),
                ...(syncMedia?.isSticker ? { isSticker: true } : {}),
                ...(loc ? { location: loc } : {}),
              };
              if (existingMsg) {
                Object.assign(existingMsg, builtMsg);
              } else {
                conv.messages.push(builtMsg);
                byId.set(mid, builtMsg);
              }
            }
            conv.messages.sort((a, b) => Date.parse(a.timestamp) - Date.parse(b.timestamp));
            if (conv.messages.length > MAX_MESSAGES_PER_CHAT) {
              conv.messages = conv.messages.slice(-MAX_MESSAGES_PER_CHAT);
            }
          }
        }

        state.conversations[convKey] = conv;
        importedCount += 1;
      }

      if (importedCount > 0) {
        persistState();
      }
      octuviaSyncLastDone.set(syncCacheKey, Date.now());
      const scopedConvs = buildScopedConversations();
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(
        JSON.stringify({
          ok: true,
          imported: importedCount,
          conversations: scopedConvs,
        })
      );
      } finally {
        octuviaSyncInFlight.delete(syncCacheKey);
        if (typeof releaseSyncLock === 'function') releaseSyncLock();
      }
    } catch (err) {
      res.writeHead(500, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ ok: false, error: err.message }));
    }
    return true;
  }

  // 7B. Eliminar conversación persistentemente del servidor (evita que reaparezca en el polling del Inbox)
  if (pathname === '/api/whatsapp/delete-conversation' && req.method === 'POST') {
    try {
      const rawBuf = await readBodyBuffer(req, maxBodyBytes);
      const { conversationId = '', customerPhone = '' } = JSON.parse(rawBuf.toString('utf8') || '{}');
      const cleanId = String(conversationId || '').trim();
      const cleanPhone = normalizePhone(customerPhone);
      let removed = 0;

      for (const [key, conv] of Object.entries(state.conversations)) {
        if (!conv) continue;
        const convPhone = normalizePhone(conv.customerPhone);
        if (
          (cleanId && (key === cleanId || conv.id === cleanId)) ||
          (cleanPhone && convPhone && convPhone === cleanPhone)
        ) {
          delete state.conversations[key];
          removed += 1;
        }
      }

      if (removed > 0) {
        persistState();
      }
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ ok: true, removed }));
    } catch (err) {
      res.writeHead(400, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ ok: false, error: err.message }));
    }
    return true;
  }

  // 7. Obtener conversaciones y logs almacenados en el servidor (con caché incremental por versión)
  if (pathname === '/api/whatsapp/state' && req.method === 'GET') {
    sweepExpiredHumanPauses();
    const reqVersion = String((parsedUrl && parsedUrl.query && parsedUrl.query.v) || '').trim();
    const currentVersion = String(stateVersion);
    if (reqVersion && reqVersion === currentVersion) {
      res.writeHead(200, {
        'Content-Type': 'application/json',
        'Cache-Control': 'no-store',
        ETag: `"v${currentVersion}"`,
      });
      res.end(JSON.stringify({ ok: true, unchanged: true, version: currentVersion }));
      return true;
    }
    res.writeHead(200, {
      'Content-Type': 'application/json',
      'Cache-Control': 'no-store',
      ETag: `"v${currentVersion}"`,
    });
    res.end(
      JSON.stringify({
        ok: true,
        version: currentVersion,
        conversations: Object.values(state.conversations),
        logs: state.logs,
      })
    );
    return true;
  }

  // 8A. Estado público de verificación OTP por WhatsApp (sin exponer credenciales)
  if (pathname === '/api/whatsapp/otp/status' && req.method === 'GET') {
    const branchId = String((parsedUrl && parsedUrl.query && parsedUrl.query.branchId) || '').trim() || undefined;
    const resolved = resolveCredentials(branchId, null);
    const creds = resolved ? resolved.creds : null;
    const configured = hasValidCredentials(creds);
    const otpCfg = getEffectiveOtpConfig();
    res.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
    res.end(
      JSON.stringify({
        ok: true,
        enabled: Boolean(otpCfg.enabled && configured),
        configured,
        provider: configured ? (isOctuvia(creds) ? 'octuvia' : is360Dialog(creds) ? '360dialog' : 'meta_cloud') : 'none',
        expiryMinutes: otpCfg.expiryMinutes,
        resendCooldownSeconds: otpCfg.resendCooldownSeconds,
      })
    );
    return true;
  }

  // 8B. Solicitar envío de código OTP por WhatsApp para registro de cliente
  if (pathname === '/api/whatsapp/otp/request' && req.method === 'POST') {
    try {
      pruneExpiredOtps();
      const clientIp = routeContext.clientIp || String(req.socket?.remoteAddress || 'unknown');
      if (isOtpIpRateLimited(clientIp)) {
        res.writeHead(429, { 'Content-Type': 'application/json', 'Retry-After': '900' });
        res.end(
          JSON.stringify({
            ok: false,
            error: 'Demasiadas solicitudes de código. Espera unos minutos antes de volver a intentarlo.',
          })
        );
        return true;
      }

      const rawBuf = await readBodyBuffer(req, maxBodyBytes);
      const body = JSON.parse(rawBuf.toString('utf8') || '{}');
      const cleanPhone = normalizePhone(body.phone || '');
      const branchId = String(body.branchId || '').trim() || undefined;
      const brandName = String(body.brandName || state.brandName || 'Gastro').trim() || 'Gastro';

      if (!cleanPhone || cleanPhone.length < 9 || cleanPhone.length > 15) {
        res.writeHead(400, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ ok: false, error: 'Ingresa un número de WhatsApp válido (9 dígitos).' }));
        return true;
      }

      const otpCfg = getEffectiveOtpConfig();
      const resolved = resolveCredentials(branchId, null);
      const creds = resolved ? resolved.creds : null;
      if (!otpCfg.enabled || !hasValidCredentials(creds)) {
        res.writeHead(503, { 'Content-Type': 'application/json' });
        res.end(
          JSON.stringify({
            ok: false,
            error: 'La verificación OTP por WhatsApp no está activa en este momento.',
          })
        );
        return true;
      }

      const now = Date.now();
      const existing = otpStore.get(cleanPhone);
      if (existing && now - existing.lastSentAt < otpCfg.resendCooldownSeconds * 1000) {
        const retryAfterSeconds = Math.max(
          1,
          Math.ceil((otpCfg.resendCooldownSeconds * 1000 - (now - existing.lastSentAt)) / 1000)
        );
        res.writeHead(429, { 'Content-Type': 'application/json', 'Retry-After': String(retryAfterSeconds) });
        res.end(
          JSON.stringify({
            ok: false,
            retryAfterSeconds,
            error: `Espera ${retryAfterSeconds} segundos antes de solicitar otro código.`,
          })
        );
        return true;
      }

      const code = String(crypto.randomInt(100000, 1000000));
      const salt = crypto.randomBytes(12).toString('hex');
      const codeHash = hashOtpCode(code, salt);
      const expiresAt = now + otpCfg.expiryMinutes * 60_000;

      const renderedMessage = otpCfg.messageTemplate
        .replace(/\{\{codigo\}\}/g, code)
        .replace(/\{\{marca\}\}/g, brandName)
        .replace(/\{\{minutos\}\}/g, String(otpCfg.expiryMinutes));

      let sendRes;
      if (otpCfg.useMetaTemplate && otpCfg.templateName) {
        sendRes = await sendMetaGraphPayload(creds, {
          to: cleanPhone,
          type: 'template',
          template: {
            name: otpCfg.templateName,
            language: { code: otpCfg.templateLanguage },
            components: [
              {
                type: 'body',
                parameters: [{ type: 'text', text: code }],
              },
              {
                type: 'button',
                sub_type: 'url',
                index: '0',
                parameters: [{ type: 'text', text: code }],
              },
            ],
          },
        });
        // Si la plantilla no tiene botón COPY_CODE/URL (o Octuvia rechaza button_parameters), reintentar solo con body
        if (!sendRes.ok && /button|parameter|132000|132012|unexpected/i.test(String(sendRes.error || ''))) {
          const bodyOnlyRes = await sendMetaGraphPayload(creds, {
            to: cleanPhone,
            type: 'template',
            template: {
              name: otpCfg.templateName,
              language: { code: otpCfg.templateLanguage },
              components: [
                {
                  type: 'body',
                  parameters: [{ type: 'text', text: code }],
                },
              ],
            },
          });
          if (bodyOnlyRes.ok) {
            sendRes = bodyOnlyRes;
          }
        }
        if (!sendRes.ok && renderedMessage) {
          const fallbackRes = await sendInteractiveOrText(creds, cleanPhone, renderedMessage, 'text', []);
          if (fallbackRes.ok) {
            sendRes = fallbackRes;
          }
        }
      } else {
        sendRes = await sendInteractiveOrText(creds, cleanPhone, renderedMessage, 'text', []);
      }

      appendLog({
        direction: 'outbound',
        channelType: 'otp_verification',
        branchId: branchId || 'central',
        toPhone: cleanPhone,
        summary: `Código OTP enviado a ${maskPhoneForDisplay(cleanPhone)} (******)`,
        status: sendRes.ok ? 'sent' : sendRes.simulated ? 'simulated' : 'failed',
        errorMessage: sendRes.ok ? undefined : sendRes.error,
      });
      persistState();

      if (!sendRes.ok) {
        res.writeHead(502, { 'Content-Type': 'application/json' });
        res.end(
          JSON.stringify({
            ok: false,
            error:
              sendRes.error ||
              'No se pudo enviar el mensaje de WhatsApp. Verifica que el número tenga WhatsApp activo.',
          })
        );
        return true;
      }

      otpStore.set(cleanPhone, {
        codeHash,
        salt,
        expiresAt,
        lastSentAt: now,
        attempts: 0,
        maxAttempts: OTP_MAX_VERIFY_ATTEMPTS,
      });

      res.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
      res.end(
        JSON.stringify({
          ok: true,
          expiresInSeconds: otpCfg.expiryMinutes * 60,
          resendAfterSeconds: otpCfg.resendCooldownSeconds,
          maskedPhone: maskPhoneForDisplay(cleanPhone),
        })
      );
    } catch (err) {
      res.writeHead(500, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ ok: false, error: err?.message || 'Error enviando código OTP.' }));
    }
    return true;
  }

  // 8C. Verificar código OTP y emitir token firmado de verificación de teléfono
  if (pathname === '/api/whatsapp/otp/verify' && req.method === 'POST') {
    try {
      pruneExpiredOtps();
      const rawBuf = await readBodyBuffer(req, maxBodyBytes);
      const body = JSON.parse(rawBuf.toString('utf8') || '{}');
      const cleanPhone = normalizePhone(body.phone || '');
      const rawCode = String(body.code || '').replace(/\D/g, '');

      if (!cleanPhone || rawCode.length !== 6) {
        res.writeHead(400, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ ok: false, error: 'Ingresa el código de 6 dígitos enviado a tu WhatsApp.' }));
        return true;
      }

      const entry = otpStore.get(cleanPhone);
      if (!entry) {
        res.writeHead(400, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ ok: false, error: 'No hay un código activo para este número. Solicita uno nuevo.' }));
        return true;
      }

      if (Date.now() > entry.expiresAt) {
        otpStore.delete(cleanPhone);
        res.writeHead(400, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ ok: false, error: 'El código ha expirado. Solicita un código nuevo.' }));
        return true;
      }

      if (entry.attempts >= entry.maxAttempts) {
        otpStore.delete(cleanPhone);
        res.writeHead(429, { 'Content-Type': 'application/json' });
        res.end(
          JSON.stringify({
            ok: false,
            error: 'Superaste el máximo de intentos. Solicita un nuevo código por WhatsApp.',
          })
        );
        return true;
      }

      const candidateHash = hashOtpCode(rawCode, entry.salt);
      const a = Buffer.from(candidateHash, 'utf8');
      const b = Buffer.from(entry.codeHash, 'utf8');
      const isMatch = a.length === b.length && crypto.timingSafeEqual(a, b);

      if (!isMatch) {
        entry.attempts += 1;
        const remainingAttempts = Math.max(0, entry.maxAttempts - entry.attempts);
        if (remainingAttempts === 0) {
          otpStore.delete(cleanPhone);
        }
        res.writeHead(400, { 'Content-Type': 'application/json' });
        res.end(
          JSON.stringify({
            ok: false,
            remainingAttempts,
            error:
              remainingAttempts > 0
                ? `Código incorrecto. Te quedan ${remainingAttempts} intento(s).`
                : 'Código incorrecto. Solicita un nuevo código por WhatsApp.',
          })
        );
        return true;
      }

      otpStore.delete(cleanPhone);
      const secret =
        typeof routeContext.resolveTokenSecret === 'function'
          ? routeContext.resolveTokenSecret()
          : String(process.env.TOKEN_SECRET || '').trim();
      const verificationToken = signOtpVerificationToken(cleanPhone, secret);

      res.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
      res.end(
        JSON.stringify({
          ok: true,
          phone: cleanPhone,
          verificationToken,
        })
      );
    } catch (err) {
      res.writeHead(500, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ ok: false, error: err?.message || 'Error verificando código OTP.' }));
    }
    return true;
  }

  // 14. Enviar Comprobante Electrónico SUNAT (Facturalo.pe) por WhatsApp
  if (pathname === '/api/whatsapp/send-invoice' && req.method === 'POST') {
    try {
      const rawBuf = await readBodyBuffer(req, maxBodyBytes);
      const payload = JSON.parse(rawBuf.toString('utf8') || '{}');
      const cleanPhone = normalizePhone(payload.phone);
      const invoice = payload.invoice || {};
      const branchId = payload.branchId || 'central';
      const brandName = payload.brandName || state.brandName || 'Nuestro Restaurante';

      if (!cleanPhone) {
        res.writeHead(400, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ ok: false, error: 'Número de WhatsApp inválido.' }));
        return true;
      }

      const resolved = resolveCredentials(branchId, null);
      const creds = resolved ? resolved.creds : null;
      if (!creds || !hasValidCredentials(creds)) {
        res.writeHead(400, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ ok: false, error: 'No hay credenciales de WhatsApp activas configuradas.' }));
        return true;
      }

      const docLabel =
        invoice.documentType === '01'
          ? 'Factura Electrónica'
          : invoice.documentType === '07'
            ? 'Nota de Crédito Electrónica'
            : 'Boleta de Venta Electrónica';
      const serieNumero = String(invoice.serieNumero || 'COMPROBANTE');
      const totalNum = Number(invoice.total || 0);
      const igvNum = Number(invoice.igv || 0);
      const pdfUrl = String(invoice.ticketPdfUrl || invoice.pdfUrl || '').trim();
      const isLivePdf = /^https?:\/\//i.test(pdfUrl) && !pdfUrl.includes('docs.facturalo.pe/demo-');
      const publicBase = String(state.config?.storefrontBaseUrl || 'https://pizzakhalessi.com')
        .trim()
        .replace(/\/+$/, '');
      const publicViewUrl = `${publicBase}/comprobante/${encodeURIComponent(serieNumero)}`;

      const summaryLines = [
        `🧾 *${docLabel} — ${brandName}*`,
        `• Comprobante: *${serieNumero}*`,
        invoice.orderNumber ? `• Pedido: *#${invoice.orderNumber}*` : null,
        invoice.customerName ? `• Cliente: ${invoice.customerName}` : null,
        invoice.customerDocument ? `• Documento: ${invoice.customerDocument}` : null,
        `• IGV (18%): S/ ${igvNum.toFixed(2)}`,
        `• *Total: S/ ${totalNum.toFixed(2)}*`,
        isLivePdf ? `\n🔗 Descargar PDF: ${pdfUrl}` : null,
        `\n📄 Ver comprobante online: ${publicViewUrl}`,
        `\n¡Gracias por tu preferencia!`,
      ].filter(Boolean);
      const summaryText = summaryLines.join('\n');

      let mode = 'text_only';
      let sendRes = { ok: false, error: '' };
      if (isLivePdf) {
        sendRes = await sendMediaMessage(creds, cleanPhone, {
          mediaType: 'document',
          mediaUrl: pdfUrl,
          mediaFilename: `${serieNumero}.pdf`,
          caption: summaryText,
        });
        if (sendRes.ok) {
          mode = 'pdf_and_text';
        }
      }
      if (!sendRes.ok) {
        sendRes = await sendInteractiveOrText(creds, cleanPhone, summaryText, 'text', []);
        mode = 'text_only';
      }

      if (!sendRes.ok) {
        res.writeHead(502, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ ok: false, error: sendRes.error || 'Error enviando comprobante por WhatsApp.' }));
        return true;
      }

      appendLog({
        direction: 'outbound',
        channelType: 'invoice_pdf',
        branchId: resolved?.branchId || branchId,
        toPhone: cleanPhone,
        status: 'sent',
        summary: `Comprobante ${serieNumero} enviado por WhatsApp (${mode})`,
      });
      persistState();

      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ ok: true, mode, serieNumero }));
    } catch (err) {
      res.writeHead(500, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ ok: false, error: err?.message || 'Error enviando comprobante por WhatsApp.' }));
    }
    return true;
  }

  return false;
}

async function handleFacturaloWebhookEvent(rawBody, payload, signatureHeader, broadcastSseEvent) {
  const secret = String(state.facturaloConfig?.webhookSecret || '').trim();
  if (secret && signatureHeader) {
    const expected = crypto.createHmac('sha256', secret).update(rawBody).digest('hex');
    const provided = signatureHeader.replace(/^sha256=/i, '').trim();
    if (expected.length === provided.length) {
      const ok = crypto.timingSafeEqual(Buffer.from(expected), Buffer.from(provided));
      if (!ok) {
        return { status: 401, body: { ok: false, error: 'Invalid X-Facturalo-Firma signature' } };
      }
    } else {
      return { status: 401, body: { ok: false, error: 'Invalid X-Facturalo-Firma signature' } };
    }
  }

  const eventType = String(payload?.evento || payload?.event || 'documento.sunat.respuesta');
  const doc = payload?.data || payload?.documento || payload || {};
  const serieNumero = doc.numeroCompleto || (doc.serie && doc.correlativo ? `${doc.serie}-${doc.correlativo}` : '');
  const estado = String(doc.estado || doc.sunat?.estado || '').toUpperCase();

  appendLog({
    direction: 'inbound',
    branchId: 'all',
    phone: 'SUNAT',
    status: 'received',
    summary: `Webhook Facturalo.pe [${eventType}] ${serieNumero || ''} ${estado}`.trim(),
  });
  persistState();

  if (typeof broadcastSseEvent === 'function') {
    broadcastSseEvent({
      action: 'facturalo_webhook_event',
      branchId: 'all',
      eventType,
      serieNumero,
      estado,
      payload: doc,
      receivedAt: new Date().toISOString(),
    });
  }

  return { status: 200, body: { ok: true, received: eventType, serieNumero } };
}

module.exports = { handleWhatsAppRoute, handleFacturaloWebhookEvent };
