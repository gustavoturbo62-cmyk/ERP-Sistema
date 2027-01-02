import { Order, OrderStatus, Product } from '../types/catalog';
import { CompanyInfo, GeminiAiConfig, Tenant, TenantCustomization } from '../types/settings';
import { getAuthHeaders } from './diskPersistence';
import {
  InboxNoteItem,
  InboxQuickReply,
  InboxTagItem,
  OctuviaAccountSummary,
  OctuviaTemplateItem,
  OctuviaWhatsAppProfile,
  WhatsAppMessageLocation,
  OmnichannelType,
  WhatsAppAiAgentConfig,
  WhatsAppAiCoachMessage,
  WhatsAppAiCoachProposal,
  WhatsAppAiInteractiveReply,
  WhatsAppAiToolTrace,
  WhatsAppInboxKeywordInsight,
  WhatsAppInboxPhraseInsight,
  WhatsAppInboxTrainingInsights,
  WhatsAppAutoReplySchedule,
  WhatsAppCompanyProfile,
  WhatsAppConversation,
  WhatsAppDeliveryLog,
  WhatsAppFlowNode,
  WhatsAppInteractiveButton,
  WhatsAppInteractionType,
  WhatsAppMetaCredentials,
  WhatsAppModuleConfig,
  WhatsAppOrderNotificationRule,
  WhatsAppOtpConfig,
  WhatsAppScheduleMode,
} from '../types/whatsapp';

export const WHATSAPP_CONFIG_KEY = 'kh_whatsapp_config_v1';
export const WHATSAPP_CONVERSATIONS_KEY = 'kh_whatsapp_conversations_v1';
export const WHATSAPP_LOGS_KEY = 'kh_whatsapp_logs_v1';
export const INBOX_TAGS_KEY = 'kh_inbox_tags_v1';
export const INBOX_QUICK_REPLIES_KEY = 'kh_inbox_quick_replies_v1';
export const INBOX_NOTES_KEY = 'kh_inbox_notes_v1';

export const DEFAULT_INBOX_TAGS: InboxTagItem[] = [
  { id: 'tag-pedido', name: 'Pedido Activo', color: '#10b981' },
  { id: 'tag-vip', name: 'Cliente VIP', color: '#f59e0b' },
  { id: 'tag-delivery', name: 'Delivery', color: '#0ea5e9' },
  { id: 'tag-pago', name: 'Pendiente Pago', color: '#8b5cf6' },
  { id: 'tag-reclamo', name: 'Reclamo', color: '#ef4444' },
  { id: 'tag-consulta', name: 'Consulta', color: '#64748b' },
];

export const DEFAULT_INBOX_QUICK_REPLIES: InboxQuickReply[] = [
  {
    id: 'qr-menu',
    shortcut: '/menu',
    title: 'Carta y Promociones',
    body: '¡Hola! Puedes revisar nuestra carta completa con precios actualizados y promociones aquí: {{link_tienda}}',
  },
  {
    id: 'qr-yape',
    shortcut: '/yape',
    title: 'Datos de Pago Yape / Plin',
    body: 'Puedes pagar por Yape o Plin al número oficial de la sede. Por favor envíanos la captura del comprobante por este mismo chat para confirmar tu pedido.',
  },
  {
    id: 'qr-horario',
    shortcut: '/horario',
    title: 'Horario de Atención',
    body: 'Atendemos de Lunes a Domingo de 12:00 p.m. a 11:00 p.m. en salón, recojo en tienda y delivery.',
  },
  {
    id: 'qr-demora',
    shortcut: '/demora',
    title: 'Tiempo Estimado de Entrega',
    body: 'Tu pedido se encuentra en preparación. El tiempo estimado de entrega es de 25 a 35 minutos. Te avisaremos apenas salga con el repartidor.',
  },
];

export function createEmptyMetaCredentials(webhookBase?: string): WhatsAppMetaCredentials {
  const origin =
    webhookBase ||
    (typeof window !== 'undefined' ? window.location.origin : 'https://tu-dominio.com');
  return {
    enabled: false,
    provider: 'meta_cloud',
    d360ApiKey: '',
    octuviaApiKey: '',
    octuviaAccountId: '',
    octuviaWebhookSecret: '',
    octuviaWebhookEndpointId: '',
    phoneNumberId: '',
    wabaId: '',
    accessToken: '',
    verifyToken: `kh_wa_${Math.random().toString(36).slice(2, 10)}`,
    appSecret: '',
    displayPhoneNumber: '',
    apiVersion: 'v25.0',
    webhookUrl: `${origin.replace(/\/+$/, '')}/api/whatsapp/webhook`,
  };
}

export function hasActiveWhatsAppCredentials(creds: WhatsAppMetaCredentials | null | undefined): boolean {
  if (!creds || !creds.enabled) return false;
  if (creds.provider === '360dialog') {
    return Boolean(creds.d360ApiKey && creds.d360ApiKey.trim());
  }
  if (creds.provider === 'octuvia') {
    return Boolean(
      creds.octuviaApiKey &&
        creds.octuviaApiKey.trim() &&
        creds.octuviaAccountId &&
        creds.octuviaAccountId.trim()
    );
  }
  return Boolean(creds.phoneNumberId && creds.accessToken);
}

export const DEFAULT_ORDER_NOTIFICATION_RULES: WhatsAppOrderNotificationRule[] = [
  {
    status: 'recibido',
    label: 'Pedido Recibido / Confirmado',
    enabled: true,
    useMetaTemplate: true,
    templateName: 'pedido_confirmado',
    templateLanguage: 'es',
    bodyText:
      '¡Hola {{cliente}}! Recibimos tu pedido *#{{pedido}}* en *{{sucursal}}* por *S/ {{total}}*. Te avisaremos por aquí cada avance.',
  },
  {
    status: 'en_cocina',
    label: 'En Preparación (Cocina)',
    enabled: true,
    useMetaTemplate: true,
    templateName: 'pedido_en_cocina',
    templateLanguage: 'es',
    bodyText:
      '¡Buenas noticias {{cliente}}! Tu pedido *#{{pedido}}* ya está siendo preparado por nuestros maestros pizzeros en *{{sucursal}}*.',
  },
  {
    status: 'en_horno',
    label: 'En Horno',
    enabled: true,
    useMetaTemplate: true,
    templateName: 'pedido_en_horno',
    templateLanguage: 'es',
    bodyText:
      '¡Tu pedido *#{{pedido}}* acaba de entrar al horno! En pocos minutos saldrá bien calientito.',
  },
  {
    status: 'listo',
    label: 'Listo para Recoger / Empacado',
    enabled: true,
    useMetaTemplate: true,
    templateName: 'pedido_listo',
    templateLanguage: 'es',
    bodyText:
      '¡{{cliente}}, tu pedido *#{{pedido}}* ya está listo y empacado en *{{sucursal}}*!',
  },
  {
    status: 'en_ruta',
    label: 'En Camino (Delivery)',
    enabled: true,
    useMetaTemplate: true,
    templateName: 'pedido_en_camino',
    templateLanguage: 'es',
    bodyText:
      '¡Tu pedido *#{{pedido}}* ya salió en camino! Repartidor asignado: *{{repartidor}}*. Prepárate para disfrutar.',
  },
  {
    status: 'entregado',
    label: 'Entregado (Cierre + Encuesta)',
    enabled: true,
    useMetaTemplate: true,
    templateName: 'pedido_entregado',
    templateLanguage: 'es',
    bodyText:
      '¡Gracias por tu preferencia, {{cliente}}! Tu pedido *#{{pedido}}* fue entregado. Si deseas pedir nuevamente, visita {{link_tienda}}.',
  },
  {
    status: 'cancelado',
    label: 'Pedido Cancelado / Anulado',
    enabled: false,
    useMetaTemplate: true,
    templateName: 'pedido_cancelado',
    templateLanguage: 'es',
    bodyText:
      'Hola {{cliente}}, te informamos que el pedido *#{{pedido}}* fue cancelado. Si necesitas ayuda responde a este mensaje.',
  },
];

export const DEFAULT_CHATBOT_FLOW_NODES: WhatsAppFlowNode[] = [
  {
    id: 'welcome',
    title: 'Bienvenida',
    type: 'welcome',
    enabled: true,
    detectActivePaidOrder: true,
    requestContactPhoneForBsuid: false,
    triggerKeywords: ['hola', 'buenas', 'inicio', 'menu', 'menú', 'hi'],
    messageBody:
      '¡Hola! Bienvenido a *{{marca}}* 🍕🔥\n¿Qué deseas hacer hoy?',
    interactionType: 'buttons',
    position: { x: 360, y: 140 },
    options: [
      { id: 'opt_store', label: 'Ver Tienda', nextNodeId: 'store_link' },
      { id: 'opt_track', label: 'Seguir mi pedido', nextNodeId: 'order_status' },
      { id: 'opt_agent', label: 'Hablar con asesor', nextNodeId: 'handoff' },
    ],
  },
  {
    id: 'store_link',
    title: 'Mi Tienda Online',
    type: 'cta_url',
    enabled: true,
    triggerKeywords: ['tienda', 'pedir', 'carta', 'web', 'link', 'comprar'],
    messageBody: 'MI TIENDA — Explora nuestra carta con fotos, arma tu pedido y paga al instante 🍕🔥',
    interactionType: 'cta_url',
    ctaLabel: 'Ver tienda',
    ctaUrl: '{{link_tienda}}',
    position: { x: 760, y: 20 },
    options: [],
  },
  {
    id: 'order_status',
    title: 'Seguimiento de Pedido',
    type: 'order_status',
    enabled: true,
    triggerKeywords: ['pedido', 'seguimiento', 'estado', 'demora'],
    messageBody:
      '📦 Con gusto reviso tu pedido en tiempo real. Indícame tu *número de pedido* (ejemplo: 1024).',
    interactionType: 'text',
    position: { x: 760, y: 200 },
    options: [],
  },
  {
    id: 'handoff',
    title: 'Hablar con Asesor',
    type: 'handoff',
    enabled: true,
    triggerKeywords: ['asesor', 'humano', 'persona', 'ayuda', 'reclamo'],
    messageBody:
      '👨‍💻 Perfecto, un asesor humano te responderá en breve por este mismo chat.',
    interactionType: 'text',
    position: { x: 760, y: 370 },
    options: [],
  },
];

export function createDefaultAutoReplySchedule(): WhatsAppAutoReplySchedule {
  const detectedTz =
    typeof Intl !== 'undefined' ? Intl.DateTimeFormat().resolvedOptions().timeZone || 'America/Lima' : 'America/Lima';
  return {
    mode: '24_7',
    activeDays: [0, 1, 2, 3, 4, 5, 6],
    restrictHours: false,
    startTime: '09:00',
    endTime: '23:00',
    timezone: detectedTz,
    offHoursBehavior: 'away_once_per_day',
    offHoursMessage:
      '¡Hola {{cliente}}! Hoy es nuestro día de descanso / fuera de horario en *{{marca}}*. Tu mensaje quedó guardado y te responderemos en cuanto reanudemos atención. También puedes revisar la carta en {{link_tienda}}.',
  };
}

export function createDefaultAiAgentConfig(): WhatsAppAiAgentConfig {
  return {
    enabled: true,
    fallbackWhenNoFlowMatch: true,
    botPersonaName: 'Asistente Virtual',
    tone: 'cercano',
    customInstructions:
      'Responde siempre en español de forma clara y amable. Nunca inventes productos, sabores ni precios que no estén en el catálogo del sistema. Antes de confirmar un pedido, muestra el resumen completo con el total y pide confirmación explícita.',
    allowOrderCreation: true,
    allowOrderTracking: true,
    allowUpselling: true,
    enableVoiceNotes: true,
    enablePaymentVoucherVision: true,
    autoHandoffOnComplaint: true,
    maxHistoryTurns: 12,
    knowledgeBase: [
      {
        id: 'kb_horarios_delivery',
        category: 'politicas',
        title: 'Horarios y Tiempos de Entrega',
        content:
          'Atendemos de Lunes a Domingo de 12:00 p.m. a 11:00 p.m. El tiempo estimado de delivery es de 30 a 45 minutos según la zona y demanda en cocina.',
        enabled: true,
      },
      {
        id: 'kb_medios_pago',
        category: 'faq',
        title: 'Medios de Pago (Yape, Plin, Tarjeta y Efectivo)',
        content:
          'Aceptamos Yape, Plin, transferencia bancaria, tarjeta de crédito/débito y efectivo contra entrega. Si pagas con Yape o Plin, envía la captura por este chat para agilizar la confirmación.',
        enabled: true,
      },
      {
        id: 'kb_eventos_especiales',
        category: 'promociones',
        title: 'Pedidos Grandes y Eventos',
        content:
          'Para pedidos corporativos o cumpleaños de más de 10 pizzas, derivamos con un asesor para coordinar horario prioritario y descuento especial.',
        enabled: true,
      },
    ],
  };
}

export function createDefaultOtpConfig(): WhatsAppOtpConfig {
  return {
    enabled: true,
    expiryMinutes: 5,
    resendCooldownSeconds: 60,
    useMetaTemplate: false,
    templateName: 'codigo_verificacion_otp',
    templateLanguage: 'es',
    messageTemplate:
      '🔐 Tu código de verificación para *{{marca}}* es: *{{codigo}}*\n\nVálido por {{minutos}} minutos. No compartas este código con nadie.',
  };
}

export function createDefaultWhatsAppConfig(): WhatsAppModuleConfig {
  const origin = typeof window !== 'undefined' ? window.location.origin : 'https://tu-dominio.com';
  const realtimeBase = `${origin.replace(/\/+$/, '')}/realtime`;
  return {
    numberMode: 'centralized',
    salesMode: 'in_chat_order',
    orderMode: 'conversational',
    cartaOnlyMessage: '¡Hola! Arma tu pedido rápido con fotos, precios y delivery en nuestra carta interactiva 👇',
    cartaOnlyButtonLabel: '🍕 Ver Carta y Pedir',
    cartaOnlyRejectAudioOrLongText: true,
    cartaOnlyLongTextThreshold: 80,
    autoReplyEnabled: true,
    autoReplySchedule: createDefaultAutoReplySchedule(),
    humanHandoffMinutes: 30,
    humanAutoReactivateOnClose: true,
    storefrontBaseUrl: origin,
    realtimeServerUrl: realtimeBase,
    centralizedCredentials: createEmptyMetaCredentials(realtimeBase),
    branchCredentials: {},
    metaSocialChannels: {
      facebookEnabled: false,
      facebookProvider: 'octuvia',
      facebookOctuviaAccountId: '',
      facebookPageId: '',
      facebookPageName: '',
      facebookAccessToken: '',
      instagramEnabled: false,
      instagramProvider: 'octuvia',
      instagramOctuviaAccountId: '',
      instagramAccountId: '',
      instagramUsername: '',
      instagramAccessToken: '',
      octuviaApiKeyOverride: '',
    },
    orderNotifications: DEFAULT_ORDER_NOTIFICATION_RULES,
    flowNodes: DEFAULT_CHATBOT_FLOW_NODES,
    aiAgent: createDefaultAiAgentConfig(),
    otpConfig: createDefaultOtpConfig(),
    updatedAt: new Date().toISOString(),
  };
}

export function loadWhatsAppConfig(): WhatsAppModuleConfig {
  try {
    const raw = localStorage.getItem(WHATSAPP_CONFIG_KEY);
    if (!raw) return createDefaultWhatsAppConfig();
    const parsed = JSON.parse(raw) as Partial<WhatsAppModuleConfig>;
    const defaults = createDefaultWhatsAppConfig();
    const defaultAi = createDefaultAiAgentConfig();
    return {
      ...defaults,
      ...parsed,
      aiAgent: {
        ...defaultAi,
        ...(parsed.aiAgent || {}),
        knowledgeBase: Array.isArray(parsed.aiAgent?.knowledgeBase)
          ? parsed.aiAgent.knowledgeBase
          : defaultAi.knowledgeBase,
      },
      autoReplySchedule: {
        ...createDefaultAutoReplySchedule(),
        ...(parsed.autoReplySchedule || {}),
        activeDays:
          Array.isArray(parsed.autoReplySchedule?.activeDays) && parsed.autoReplySchedule.activeDays.length > 0
            ? parsed.autoReplySchedule.activeDays
            : createDefaultAutoReplySchedule().activeDays,
      },
      centralizedCredentials: {
        ...defaults.centralizedCredentials,
        ...(parsed.centralizedCredentials || {}),
      },
      branchCredentials: parsed.branchCredentials || {},
      metaSocialChannels: {
        ...defaults.metaSocialChannels,
        ...(parsed.metaSocialChannels || {}),
        facebookProvider:
          parsed.metaSocialChannels?.facebookProvider ||
          (parsed.metaSocialChannels?.facebookPageId && parsed.metaSocialChannels?.facebookAccessToken
            ? 'meta_direct'
            : 'octuvia'),
        instagramProvider:
          parsed.metaSocialChannels?.instagramProvider ||
          (parsed.metaSocialChannels?.instagramAccountId && parsed.metaSocialChannels?.instagramAccessToken
            ? 'meta_direct'
            : 'octuvia'),
      },
      orderNotifications:
        Array.isArray(parsed.orderNotifications) && parsed.orderNotifications.length > 0
          ? parsed.orderNotifications
          : defaults.orderNotifications,
      flowNodes:
        Array.isArray(parsed.flowNodes) && parsed.flowNodes.length > 0
          ? parsed.flowNodes
          : defaults.flowNodes,
      otpConfig: {
        ...createDefaultOtpConfig(),
        ...(parsed.otpConfig || {}),
      },
    };
  } catch {
    return createDefaultWhatsAppConfig();
  }
}

export function saveWhatsAppConfig(config: WhatsAppModuleConfig): WhatsAppModuleConfig {
  const next: WhatsAppModuleConfig = {
    ...config,
    updatedAt: new Date().toISOString(),
  };
  try {
    localStorage.setItem(WHATSAPP_CONFIG_KEY, JSON.stringify(next));
  } catch {
    // ignore storage quota errors
  }
  return next;
}

export function loadWhatsAppConversations(): WhatsAppConversation[] {
  try {
    const raw = localStorage.getItem(WHATSAPP_CONVERSATIONS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.map((c) => ({
      ...c,
      channel: c?.channel || 'whatsapp',
      tags: Array.isArray(c?.tags) ? c.tags : [],
      cart: Array.isArray(c?.cart) ? c.cart : [],
      messages: Array.isArray(c?.messages) ? c.messages : [],
    }));
  } catch {
    return [];
  }
}

export function loadInboxTags(): InboxTagItem[] {
  try {
    const raw = localStorage.getItem(INBOX_TAGS_KEY);
    if (!raw) return DEFAULT_INBOX_TAGS;
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) && parsed.length > 0 ? parsed : DEFAULT_INBOX_TAGS;
  } catch {
    return DEFAULT_INBOX_TAGS;
  }
}

export function saveInboxTags(tags: InboxTagItem[]): void {
  try {
    localStorage.setItem(INBOX_TAGS_KEY, JSON.stringify(tags));
  } catch {
    // ignore
  }
}

export function loadInboxQuickReplies(): InboxQuickReply[] {
  try {
    const raw = localStorage.getItem(INBOX_QUICK_REPLIES_KEY);
    if (!raw) return DEFAULT_INBOX_QUICK_REPLIES;
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) && parsed.length > 0 ? parsed : DEFAULT_INBOX_QUICK_REPLIES;
  } catch {
    return DEFAULT_INBOX_QUICK_REPLIES;
  }
}

export function saveInboxQuickReplies(items: InboxQuickReply[]): void {
  try {
    localStorage.setItem(INBOX_QUICK_REPLIES_KEY, JSON.stringify(items));
  } catch {
    // ignore
  }
}

export function loadInboxNotes(): InboxNoteItem[] {
  try {
    const raw = localStorage.getItem(INBOX_NOTES_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function saveInboxNotes(notes: InboxNoteItem[]): void {
  try {
    localStorage.setItem(INBOX_NOTES_KEY, JSON.stringify(notes.slice(0, 200)));
  } catch {
    // ignore
  }
}

const MAX_STORED_CONVERSATIONS = 100;
const MAX_STORED_MESSAGES_PER_CONV = 80;
const MAX_INLINE_DATA_URI_CHARS = 4096;

function sanitizeConversationsForStorage(conversations: WhatsAppConversation[]): WhatsAppConversation[] {
  return conversations.slice(0, MAX_STORED_CONVERSATIONS).map((conv) => {
    const msgs = Array.isArray(conv.messages) ? conv.messages : [];
    const trimmedMsgs =
      msgs.length > MAX_STORED_MESSAGES_PER_CONV
        ? msgs.slice(msgs.length - MAX_STORED_MESSAGES_PER_CONV)
        : msgs;
    let mutated = trimmedMsgs !== msgs;
    const cleanMsgs = trimmedMsgs.map((m) => {
      if (
        typeof m.mediaUrl === 'string' &&
        m.mediaUrl.startsWith('data:') &&
        m.mediaUrl.length > MAX_INLINE_DATA_URI_CHARS
      ) {
        mutated = true;
        return { ...m, mediaUrl: undefined };
      }
      return m;
    });
    return mutated ? { ...conv, messages: cleanMsgs } : conv;
  });
}

export function saveWhatsAppConversations(conversations: WhatsAppConversation[]): void {
  try {
    // Limitar a 100 chats recientes y 80 mensajes por chat para evitar inflar /api/storage o superar post_max_size en cPanel
    const bounded = (Array.isArray(conversations) ? conversations : [])
      .slice(0, 100)
      .map((conv) =>
        Array.isArray(conv.messages) && conv.messages.length > 80
          ? { ...conv, messages: conv.messages.slice(-80) }
          : conv
      );
    const sanitized = sanitizeConversationsForStorage(bounded);
    localStorage.setItem(WHATSAPP_CONVERSATIONS_KEY, JSON.stringify(sanitized));
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('kh-whatsapp-conversations-updated'));
    }
  } catch {
    // ignore
  }
}

export function loadWhatsAppLogs(): WhatsAppDeliveryLog[] {
  try {
    const raw = localStorage.getItem(WHATSAPP_LOGS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function appendWhatsAppLog(entry: Omit<WhatsAppDeliveryLog, 'id' | 'timestamp'>): WhatsAppDeliveryLog {
  const full: WhatsAppDeliveryLog = {
    id: `wa_log_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    timestamp: new Date().toISOString(),
    ...entry,
  };
  const current = loadWhatsAppLogs();
  const next = [full, ...current].slice(0, 150);
  try {
    localStorage.setItem(WHATSAPP_LOGS_KEY, JSON.stringify(next));
  } catch {
    // ignore
  }
  return full;
}

export function resolveActiveCredentials(
  config: WhatsAppModuleConfig,
  branchId?: string
): WhatsAppMetaCredentials {
  if (config.numberMode === 'per_branch' && branchId) {
    return config.branchCredentials[branchId] || createEmptyMetaCredentials(config.realtimeServerUrl);
  }
  return config.centralizedCredentials;
}

export function isWhatsAppUserId(raw?: string): boolean {
  const cleaned = String(raw || '').trim().replace(/^\+/, '');
  return /^[A-Z]{2}\.[A-Za-z0-9._-]{6,}$/i.test(cleaned);
}

export function normalizeWhatsAppPhone(raw?: string): string {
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

export function interpolateTemplateText(
  template: string,
  vars: Record<string, string>
): string {
  return template.replace(/\{\{(\w+)\}\}/g, (_, key: string) => vars[key] ?? '');
}

export function buildWhatsAppEndpoint(serverBaseUrl: string | undefined, routePath: string): string {
  const cleaned = (serverBaseUrl || '')
    .trim()
    .replace(/\/api\/whatsapp\/.*$/i, '')
    .replace(/\/+$/, '');
  const isBrowser = typeof window !== 'undefined';
  const isLocalBrowser = isBrowser && /^(localhost|127\.0\.0\.1)$/i.test(window.location.hostname);

  if (!cleaned) {
    return isBrowser && !isLocalBrowser ? `/realtime${routePath}` : routePath;
  }

  // En producción (dominio real), nunca usar un realtimeServerUrl que apunte a localhost/127.0.0.1
  if (isBrowser && !isLocalBrowser) {
    try {
      const parsed = new URL(cleaned);
      if (/^(localhost|127\.0\.0\.1)$/i.test(parsed.hostname)) {
        return `/realtime${routePath}`;
      }
    } catch {
      // fallback a cleaned normal
    }
  }

  // En desarrollo local (localhost / 127.0.0.1), si la URL configurada apunta a otro puerto localhost
  // con /realtime (ej. http://localhost:5173/realtime cuando Vite corre en 5175), usar el proxy local
  if (isLocalBrowser) {
    try {
      const parsed = new URL(cleaned);
      if (
        /^(localhost|127\.0\.0\.1)$/i.test(parsed.hostname) &&
        parsed.port &&
        parsed.port !== window.location.port &&
        parsed.port !== '3000'
      ) {
        return routePath;
      }
    } catch {
      // fallback a cleaned normal
    }
  }
  return `${cleaned}${routePath}`;
}

export function buildWhatsAppCompanyProfile(
  company: CompanyInfo | null | undefined,
  customization: TenantCustomization | null | undefined
): WhatsAppCompanyProfile {
  const wf = customization?.operationsWorkflow;
  return {
    brandName: customization?.appName || company?.commercialName || 'Nuestro Restaurante',
    slogan: customization?.slogan || '',
    businessVertical: customization?.businessVertical || 'pizzeria',
    legalName: company?.legalName || '',
    taxId: company?.taxId || '',
    address: company?.address || '',
    phone: company?.phone || '',
    email: company?.email || '',
    currency: company?.currency || 'PEN',
    socialLinks: company?.socialLinks
      ? {
          facebook: company.socialLinks.facebook || '',
          instagram: company.socialLinks.instagram || '',
          tiktok: company.socialLinks.tiktok || '',
          whatsapp: company.socialLinks.whatsapp || '',
          youtube: company.socialLinks.youtube || '',
        }
      : undefined,
    paymentMethods: company?.checkoutPaymentMethods
      ? {
          culqiEnabled: company.checkoutPaymentMethods.culqiEnabled,
          walletsEnabled: company.checkoutPaymentMethods.walletsEnabled,
          bankTransferEnabled: company.checkoutPaymentMethods.bankTransferEnabled,
          cashEnabled: company.checkoutPaymentMethods.cashEnabled,
        }
      : undefined,
    wallets: Array.isArray(company?.wallets)
      ? company.wallets.map((w) => ({
          provider: w.provider,
          holderName: w.holderName,
          phone: w.phone,
          branchId: w.branchId,
        }))
      : [],
    bankAccounts: Array.isArray(company?.bankAccounts)
      ? company.bankAccounts.map((b) => ({
          bankName: b.bankName,
          accountType: b.accountType,
          accountNumber: b.accountNumber,
          cci: b.cci,
          currency: b.currency,
          holderName: b.holderName,
        }))
      : [],
    deliveryTariff: company?.deliveryTariff
      ? {
          enabled: Boolean(company.deliveryTariff.enabled),
          baseFallbackFeeSoles: Number(company.deliveryTariff.baseFallbackFeeSoles ?? 0),
          extraPerKmSoles: Number(company.deliveryTariff.extraPerKmSoles ?? 0),
          maxFeeSoles:
            typeof company.deliveryTariff.maxFeeSoles === 'number' && company.deliveryTariff.maxFeeSoles > 0
              ? Number(company.deliveryTariff.maxFeeSoles)
              : undefined,
          freeDeliveryMinSubtotal: company.deliveryTariff.freeDeliveryMinSubtotal,
          brackets: Array.isArray(company.deliveryTariff.brackets)
            ? company.deliveryTariff.brackets.map((b) => ({
                minKm: Number(b.minKm) || 0,
                maxKm: Number(b.maxKm) || 0,
                feeSoles: Number(b.feeSoles) || 0,
              }))
            : [],
        }
      : undefined,
    orderWorkflowLabels: wf
      ? {
          stage1Label: wf.stage1?.statusLabel || 'En preparación',
          stage2Label: wf.stage2?.enabled ? wf.stage2.statusLabel : undefined,
          readyLabel: wf.readyShortLabel || 'Listo y empacado',
          warningMinutes: wf.warningMinutes,
          lateMinutes: wf.lateMinutes,
        }
      : undefined,
  };
}

export function serializeBranchesForWhatsAppAi(tenants: Tenant[]) {
  return tenants.map((t) => ({
    id: t.id,
    name: t.name,
    address: t.operations?.address || '',
    phone: t.operations?.phone || '',
    yapeNumber: t.operations?.yapeNumber || '',
    yapeHolderName: t.operations?.yapeHolderName || '',
    schedule: t.operations?.schedule || '',
    branchFormat: t.operations?.branchFormat || '',
    hasDelivery: t.operations?.hasDelivery !== false,
    lat: t.operations?.latitude,
    lng: t.operations?.longitude,
    deliveryRadiusKm: t.operations?.deliveryRadiusKm,
    deliveryFee: t.operations?.deliveryTariff?.baseFallbackFeeSoles ?? 0,
    freeDeliveryMinSubtotal: t.operations?.deliveryTariff?.freeDeliveryMinSubtotal,
    polygon: Array.isArray(t.operations?.coveragePolygon)
      ? t.operations.coveragePolygon.map(([lng, lat]) => ({ lat, lng }))
      : undefined,
  }));
}

export function serializeProductsForWhatsAppAi(products: Product[]) {
  return products
    .filter((p) => !p.hideInStorefront)
    .slice(0, 200)
    .map((p) => ({
      id: p.id,
      name: p.name,
      description: p.description || '',
      category: p.category,
      productType: p.productType || 'standard',
      badge: p.badge || '',
      dineInOnly: Boolean(p.dineInOnly),
      isAvailable: p.isAvailable !== false,
      price: p.hasSizes && p.sizes.length > 0 ? p.sizes[0].price : p.basePrice,
      basePrice: p.basePrice,
      hasSizes: Boolean(p.hasSizes),
      branchPrices: p.branchPrices || undefined,
      sizes: Array.isArray(p.sizes)
        ? p.sizes
            .filter((s) => s.enabled !== false)
            .map((s) => ({
              id: s.id,
              name: s.name,
              label: s.label || s.name,
              slices: Number(s.slices || 0),
              price: Number(s.price || 0),
              isDefault: Boolean(s.isDefault),
            }))
        : [],
      subOptions: Array.isArray(p.subOptions)
        ? p.subOptions
            .filter((g) => g.enabled !== false && Array.isArray(g.choices) && g.choices.length > 0)
            .map((g) => ({
              id: g.id,
              name: g.name,
              required: Boolean(g.required),
              maxSelection: Number(g.maxSelection || 1),
              conditionOptionId: g.conditionOptionId || '',
              choices: g.choices.filter((c) => !c.hidden).map((c) => ({
                id: c.id,
                name: c.name,
                description: c.description || '',
                priceDelta: Number(c.priceDelta || 0),
                isDefault: Boolean(c.isDefault),
                isRecommended: Boolean(c.isRecommended),
                isMultiple: Boolean(c.isMultiple),
                isIncluded: Boolean(c.isIncluded),
                freeQuantity: typeof c.freeQuantity === 'number' ? c.freeQuantity : undefined,
                maxQuantity: typeof c.maxQuantity === 'number' ? c.maxQuantity : undefined,
                subExtrasLimit: typeof c.subExtrasLimit === 'number' ? c.subExtrasLimit : undefined,
                branchPriceDeltas: c.branchPriceDeltas || undefined,
                nestedChoices: Array.isArray(c.nestedChoices)
                  ? c.nestedChoices.map((nc) => ({
                      id: nc.id,
                      name: nc.name,
                      priceDelta: Number(nc.priceDelta || 0),
                      isMultiple: Boolean(nc.isMultiple),
                      maxQty: typeof nc.maxQty === 'number' ? nc.maxQty : undefined,
                    }))
                  : [],
              })),
            }))
        : [],
      extras: Array.isArray(p.allowedExtras)
        ? p.allowedExtras
            .filter((e) => e.enabled !== false)
            .map((e) => ({
              id: e.id,
              name: e.name,
              price: Number(e.price || 0),
              category: e.category || 'toppings',
              isIncluded: Boolean(e.isIncluded),
              conditionalRule: e.conditionalRule
                ? {
                    minQty: Number(e.conditionalRule.minQty || 0),
                    discountedPrice: Number(e.conditionalRule.discountedPrice || 0),
                  }
                : undefined,
            }))
        : [],
      apparelConfig: p.apparelConfig
        ? {
            sizes: (p.apparelConfig.sizes || []).filter((s) => s.enabled !== false).map((s) => ({ id: s.id, name: s.name, priceDelta: Number(s.priceDelta || 0) })),
            colors: (p.apparelConfig.colors || []).filter((c) => c.enabled !== false).map((c) => ({ id: c.id, name: c.name, priceDelta: Number(c.priceDelta || 0) })),
            models: (p.apparelConfig.models || []).filter((m) => m.enabled !== false).map((m) => ({ id: m.id, name: m.name, priceDelta: Number(m.priceDelta || 0) })),
            material: p.apparelConfig.material || '',
            brand: p.apparelConfig.brand || '',
            sizeGuideText: p.apparelConfig.sizeGuideText || '',
            allowGiftWrap: Boolean(p.apparelConfig.allowGiftWrap),
            giftWrapPrice: Number(p.apparelConfig.giftWrapPrice || 0),
            allowCustomPrint: Boolean(p.apparelConfig.allowCustomPrint),
            customPrintLabel: p.apparelConfig.customPrintLabel || '',
            customPrintPrice: Number(p.apparelConfig.customPrintPrice || 0),
          }
        : undefined,
    }));
}

export function serializeOrdersForWhatsAppAi(orders: Order[]) {
  return orders.slice(0, 80).map((o) => ({
    id: o.id,
    orderNumber: o.orderNumber,
    status: o.status,
    total: o.total,
    customerName: o.customerName,
    customerPhone: o.customerPhone,
    tenantId: o.tenantId,
    channel: o.channel,
    paymentMethod: o.paymentMethod,
    paymentStatus: o.paymentStatus,
    deliveryAddress: o.deliveryAddress || '',
    estimatedMinutes: o.estimatedMinutes || 35,
    createdAt: o.createdAt,
    driverName: o.assignedDriverName || '',
    items: (o.items || []).map((i) => `${i.quantity}x ${i.productName}`),
  }));
}

export function loadStoredAgentFlows(): unknown[] {
  try {
    const raw = localStorage.getItem('kh_agent_flows_v1');
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export async function syncWhatsAppConfigToServer(params: {
  config: WhatsAppModuleConfig;
  products: Product[];
  branches: Array<{
    id: string;
    name: string;
    address?: string;
    phone?: string;
    schedule?: string;
    branchFormat?: string;
    hasDelivery?: boolean;
    lat?: number;
    lng?: number;
    deliveryRadiusKm?: number;
    deliveryFee?: number;
    freeDeliveryMinSubtotal?: number;
    polygon?: Array<{ lat: number; lng: number }>;
  }>;
  orders: Order[];
  geminiConfig?: Pick<GeminiAiConfig, 'apiKey' | 'defaultModel' | 'temperature'>;
  brandName?: string;
  companyProfile?: WhatsAppCompanyProfile;
}): Promise<{ ok: boolean; error?: string }> {
  const endpoint = buildWhatsAppEndpoint(params.config.realtimeServerUrl, '/api/whatsapp/config');
  let localCustomerAccounts: Array<Record<string, unknown>> = [];
  try {
    const rawAccs = localStorage.getItem('kh_store_customer_accounts_v1');
    const parsedAccs = rawAccs ? JSON.parse(rawAccs) : [];
    if (Array.isArray(parsedAccs)) {
      localCustomerAccounts = parsedAccs.slice(0, 1000).map((a: any) => ({
        id: a.id,
        fullName: a.fullName || '',
        dni: a.dni || '',
        phone: a.phone || '',
        email: a.email || '',
        points: Number(a.points || 0),
        addresses: Array.isArray(a.addresses) ? a.addresses.slice(0, 5) : [],
        createdAt: a.createdAt,
        updatedAt: a.updatedAt,
      }));
    }
  } catch {
    localCustomerAccounts = [];
  }
  let localFacturaloConfig: Record<string, unknown> | undefined;
  try {
    const rawFact = localStorage.getItem('kh_facturalo_api_config_v1');
    if (rawFact) {
      localFacturaloConfig = JSON.parse(rawFact);
    }
  } catch {
    localFacturaloConfig = undefined;
  }
  const storedAgentFlows = loadStoredAgentFlows();
  const configWithFlows =
    storedAgentFlows.length > 0
      ? { ...params.config, agentFlows: storedAgentFlows }
      : params.config;
  try {
    const resp = await fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...getAuthHeaders() },
      signal: AbortSignal.timeout(15000),
      body: JSON.stringify({
        config: configWithFlows,
        brandName: params.brandName || '',
        companyProfile: params.companyProfile,
        facturaloConfig: localFacturaloConfig,
        geminiConfig: params.geminiConfig
          ? {
              apiKey: params.geminiConfig.apiKey || '',
              defaultModel: params.geminiConfig.defaultModel || 'gemini-3.5-flash-lite',
              temperature:
                typeof params.geminiConfig.temperature === 'number'
                  ? params.geminiConfig.temperature
                  : 0.4,
            }
          : undefined,
        branches: params.branches,
        catalog: serializeProductsForWhatsAppAi(params.products),
        orders: serializeOrdersForWhatsAppAi(params.orders),
        customerAccounts: localCustomerAccounts,
      }),
    });
    const data = await resp.json().catch(() => ({}));
    if (!resp.ok || !data?.ok) {
      return { ok: false, error: data?.error || `HTTP ${resp.status}` };
    }
    // Importar cuentas creadas por el bot mientras el panel admin estaba cerrado
    if (Array.isArray(data.customerAccounts) && typeof window !== 'undefined') {
      const localIds = new Set(localCustomerAccounts.map((a) => String(a.id || '')));
      for (const acc of data.customerAccounts) {
        if (acc && acc.id && !localIds.has(String(acc.id)) && String(acc.id).startsWith('cust_wa_')) {
          window.dispatchEvent(new CustomEvent('kh-sse-whatsapp-customer-created', { detail: acc }));
        }
      }
    }
    return { ok: true };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'No se pudo contactar al servidor Node.js',
    };
  }
}

export async function simulateWhatsAppAiTurn(params: {
  config: WhatsAppModuleConfig;
  agentFlows?: unknown[];
  geminiConfig?: Pick<GeminiAiConfig, 'apiKey' | 'defaultModel' | 'temperature'>;
  brandName: string;
  companyProfile?: WhatsAppCompanyProfile;
  sessionId: string;
  customerPhone: string;
  customerName: string;
  userText: string;
  buttonId?: string;
  location?: { lat: number; lng: number };
  products: Product[];
  branches: Array<{
    id: string;
    name: string;
    address?: string;
    phone?: string;
    schedule?: string;
    branchFormat?: string;
    hasDelivery?: boolean;
    lat?: number;
    lng?: number;
    deliveryRadiusKm?: number;
    deliveryFee?: number;
    freeDeliveryMinSubtotal?: number;
    polygon?: Array<{ lat: number; lng: number }>;
  }>;
  orders: Order[];
  reset?: boolean;
}): Promise<{
  ok: boolean;
  replyText: string;
  extraReplies?: Array<{ text: string; interactiveReply?: WhatsAppAiInteractiveReply }>;
  sourceType?: 'flow' | 'flow_ai' | 'carta_only' | 'ai_agent' | 'legacy_bot';
  sourceLabel?: string;
  toolTrace: WhatsAppAiToolTrace[];
  cart: Array<{ productId: string; productName: string; unitPrice: number; quantity: number; sizeName?: string }>;
  createdOrder?: { orderNumber: string; total: number; branchId: string; deliveryAddress: string; paymentMethod: string };
  handoffTriggered?: boolean;
  interactiveReply?: WhatsAppAiInteractiveReply;
  source: 'gemini_server' | 'local_fallback';
  error?: string;
}> {
  const endpoint = buildWhatsAppEndpoint(params.config.realtimeServerUrl, '/api/whatsapp/ai-simulate');
  const resolvedFlows = Array.isArray(params.agentFlows) ? params.agentFlows : loadStoredAgentFlows();
  try {
    const resp = await fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...getAuthHeaders() },
      signal: AbortSignal.timeout(60000),
      body: JSON.stringify({
        sessionId: params.sessionId,
        customerPhone: params.customerPhone,
        customerName: params.customerName,
        userText: params.userText,
        buttonId: params.buttonId,
        location: params.location,
        reset: params.reset,
        brandName: params.brandName,
        companyProfile: params.companyProfile,
        config: params.config,
        agentFlows: resolvedFlows,
        geminiConfig: params.geminiConfig,
        branches: params.branches,
        catalog: serializeProductsForWhatsAppAi(params.products),
        orders: serializeOrdersForWhatsAppAi(params.orders),
      }),
    });
    const data = await resp.json().catch(() => ({}));
    if (resp.ok && data?.ok) {
      return {
        ok: true,
        replyText: String(data.replyText || ''),
        extraReplies: Array.isArray(data.extraReplies) ? data.extraReplies : undefined,
        sourceType: data.sourceType || undefined,
        sourceLabel: typeof data.sourceLabel === 'string' ? data.sourceLabel : undefined,
        toolTrace: Array.isArray(data.toolTrace) ? data.toolTrace : [],
        cart: Array.isArray(data.cart) ? data.cart : [],
        createdOrder: data.createdOrder,
        handoffTriggered: Boolean(data.handoffTriggered),
        interactiveReply: data.interactiveReply || undefined,
        source: 'gemini_server',
      };
    }
    return {
      ok: false,
      replyText: data?.error || `Error del servidor IA (HTTP ${resp.status})`,
      toolTrace: [],
      cart: [],
      source: 'local_fallback',
      error: data?.error || `HTTP ${resp.status}`,
    };
  } catch (err) {
    const isTimeout =
      err instanceof Error &&
      (err.name === 'TimeoutError' || err.name === 'AbortError' || /timed out|aborted/i.test(err.message));
    return {
      ok: false,
      replyText: isTimeout
        ? 'Google Gemini tardó demasiado en responder (timeout). Si el modelo actual está saturado, prueba cambiar a Gemini 3.5 Flash Lite en Configuración → Google Gemini AI.'
        : 'No se pudo conectar con el servidor Node.js para ejecutar Gemini en vivo. Verifica que el servidor esté activo en Configuración → Conexiones API.',
      toolTrace: [],
      cart: [],
      source: 'local_fallback',
      error: err instanceof Error ? err.message : 'Servidor no disponible',
    };
  }
}

const LOCAL_INBOX_STOPWORDS = new Set([
  'hola', 'buenas', 'buenos', 'buen', 'dias', 'tardes', 'noches', 'gracias', 'muchas', 'favor',
  'para', 'como', 'esta', 'este', 'esto', 'pero', 'porque', 'cuando', 'donde', 'quien', 'cual',
  'unas', 'unos', 'todo', 'toda', 'todos', 'todas', 'aqui', 'alla', 'algo', 'nada', 'muy', 'mas',
  'menos', 'tambien', 'solo', 'puede', 'puedo', 'pueden', 'quiero', 'queria', 'deseo', 'tengo',
  'tiene', 'tienen', 'estan', 'estoy', 'somos', 'eres', 'seria', 'hace', 'hacer', 'okey', 'okay',
  'listo', 'bien', 'claro', 'dale', 'vale', 'bueno', 'si', 'no', 'por', 'con', 'sin', 'del',
  'las', 'los', 'una', 'uno', 'que', 'ese', 'esa', 'esos', 'esas', 'mis', 'tus', 'sus', 'nos', 'les',
  'hay', 'hoy', 'ayer', 'manana', 'ahora', 'despues', 'antes', 'entre', 'sobre', 'hasta', 'desde',
  'imagen', 'audio', 'video', 'archivo', 'documento', 'sticker', 'contacto', 'ubicacion', 'adjunto',
]);

export function extractLocalInboxTrainingInsights(
  conversations: WhatsAppConversation[],
  branchId?: string
): WhatsAppInboxTrainingInsights {
  const cleanBranch = branchId ? String(branchId).trim() : '';
  const filtered = (Array.isArray(conversations) ? conversations : []).filter((c) => {
    if (!c) return false;
    if (cleanBranch && cleanBranch !== 'consolidated' && c.branchId && String(c.branchId) !== cleanBranch) {
      return false;
    }
    return true;
  });

  const wordMap = new Map<string, WhatsAppInboxKeywordInsight>();
  const phraseMap = new Map<string, WhatsAppInboxPhraseInsight>();
  let totalCustomerMessages = 0;

  for (const conv of filtered) {
    const msgs = Array.isArray(conv.messages) ? conv.messages : [];
    for (let i = 0; i < msgs.length; i++) {
      const m = msgs[i];
      if (!m || m.sender !== 'customer') continue;
      const rawText = String(m.text || '').trim();
      if (!rawText || rawText.length < 2) continue;
      if (/^\[[^\]]+\]$/.test(rawText) || /^https?:\/\/\S+$/i.test(rawText)) continue;

      totalCustomerMessages += 1;
      const nextMsg = msgs[i + 1];
      const hadReply = Boolean(nextMsg && (nextMsg.sender === 'bot' || nextMsg.sender === 'agent'));
      const needsReply = !hadReply || conv.controlMode === 'human';

      if (rawText.length >= 4 && rawText.length <= 160) {
        const phraseKey = rawText
          .toLowerCase()
          .normalize('NFD')
          .replace(/[\u0300-\u036f]/g, '')
          .replace(/[^a-z0-9ñ\s?]/g, ' ')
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

      const tokens = rawText
        .toLowerCase()
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .replace(/https?:\/\/\S+/g, ' ')
        .replace(/[^a-z0-9ñ\s]/g, ' ')
        .split(/\s+/)
        .filter((w) => w.length >= 3 && !/^\d+$/.test(w) && !LOCAL_INBOX_STOPWORDS.has(w));

      for (const token of new Set(tokens)) {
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
    totalConversations: filtered.length,
    totalCustomerMessages,
    topWords,
    commonPhrases,
    generatedAt: new Date().toISOString(),
  };
}

export async function fetchWhatsAppInboxTrainingInsights(params: {
  serverBaseUrl?: string;
  branchId?: string;
}): Promise<{ ok: boolean; insights: WhatsAppInboxTrainingInsights; source: 'server' | 'local' }> {
  const query = params.branchId ? `?branchId=${encodeURIComponent(params.branchId)}` : '';
  const endpoint = buildWhatsAppEndpoint(params.serverBaseUrl, `/api/whatsapp/ai-coach/inbox-insights${query}`);
  try {
    const resp = await fetch(endpoint, {
      method: 'GET',
      headers: { ...getAuthHeaders() },
      signal: AbortSignal.timeout(10000),
    });
    const data = await resp.json().catch(() => ({}));
    if (resp.ok && data?.ok && data?.insights) {
      const serverInsights = data.insights as WhatsAppInboxTrainingInsights;
      if (serverInsights.totalCustomerMessages > 0) {
        return { ok: true, insights: serverInsights, source: 'server' };
      }
    }
  } catch {
    // Fallback a conversaciones locales en navegador
  }
  const localInsights = extractLocalInboxTrainingInsights(loadWhatsAppConversations(), params.branchId);
  return { ok: true, insights: localInsights, source: 'local' };
}

export async function runWhatsAppAiCoachTurn(params: {
  config: WhatsAppModuleConfig;
  geminiConfig?: Pick<GeminiAiConfig, 'apiKey' | 'defaultModel' | 'temperature'>;
  companyProfile?: WhatsAppCompanyProfile;
  products: Product[];
  branches: ReturnType<typeof serializeBranchesForWhatsAppAi>;
  coachHistory: WhatsAppAiCoachMessage[];
  trainerMessage: string;
  branchId?: string;
  inboxInsights?: WhatsAppInboxTrainingInsights | null;
}): Promise<{
  ok: boolean;
  replyText: string;
  proposals: WhatsAppAiCoachProposal[];
  error?: string;
}> {
  const endpoint = buildWhatsAppEndpoint(params.config.realtimeServerUrl, '/api/whatsapp/ai-coach');
  try {
    const resp = await fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...getAuthHeaders() },
      signal: AbortSignal.timeout(60000),
      body: JSON.stringify({
        trainerMessage: params.trainerMessage,
        coachHistory: params.coachHistory.slice(-12).map((m) => ({
          role: m.role,
          text: m.text,
        })),
        aiConfig: params.config.aiAgent,
        companyProfile: params.companyProfile,
        geminiConfig: params.geminiConfig,
        branches: params.branches,
        catalog: serializeProductsForWhatsAppAi(params.products),
        branchId: params.branchId,
        inboxInsights: params.inboxInsights || undefined,
      }),
    });
    const data = await resp.json().catch(() => ({}));
    if (resp.ok && data?.ok) {
      return {
        ok: true,
        replyText: String(data.replyText || ''),
        proposals: Array.isArray(data.proposals) ? data.proposals : [],
      };
    }
    return {
      ok: false,
      replyText: data?.error || `Error del Coach IA (HTTP ${resp.status})`,
      proposals: [],
      error: data?.error || `HTTP ${resp.status}`,
    };
  } catch (err) {
    const isTimeout =
      err instanceof Error && (err.name === 'TimeoutError' || err.name === 'AbortError' || /timed out|aborted/i.test(err.message));
    return {
      ok: false,
      replyText: isTimeout
        ? 'Google Gemini tardó demasiado en responder (timeout). Intenta nuevamente con una instrucción más breve.'
        : 'No se pudo conectar con el servidor Node.js para ejecutar el Coach IA. Verifica que el servidor esté activo en Configuración → Conexiones API.',
      proposals: [],
      error: err instanceof Error ? err.message : 'Servidor no disponible',
    };
  }
}

export function applyCoachProposalsToAiConfig(
  currentAi: WhatsAppAiAgentConfig,
  proposals: WhatsAppAiCoachProposal[]
): WhatsAppAiAgentConfig {
  let next: WhatsAppAiAgentConfig = {
    ...currentAi,
    guardrails: [...(currentAi.guardrails ?? [])],
    knowledgeBase: [...(currentAi.knowledgeBase ?? [])],
    trainingExamples: [...(currentAi.trainingExamples ?? [])],
  };

  for (const prop of proposals) {
    if (prop.type === 'add_guardrail' && prop.guardrailText?.trim()) {
      const clean = prop.guardrailText.trim();
      if (!next.guardrails!.includes(clean)) {
        next = { ...next, guardrails: [...next.guardrails!, clean] };
      }
    } else if (prop.type === 'add_knowledge' && (prop.knowledgeTitle?.trim() || prop.knowledgeContent?.trim())) {
      const newEntry = {
        id: `kb_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
        category: prop.knowledgeCategory || 'faq',
        title: (prop.knowledgeTitle || prop.summary || 'Regla entrenada').trim(),
        content: (prop.knowledgeContent || prop.summary || '').trim(),
        enabled: true,
      };
      next = { ...next, knowledgeBase: [newEntry, ...next.knowledgeBase] };
    } else if (prop.type === 'add_example' && prop.userMessage?.trim() && prop.idealReply?.trim()) {
      const newEx = {
        id: `ex_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
        userMessage: prop.userMessage.trim(),
        idealReply: prop.idealReply.trim(),
      };
      next = { ...next, trainingExamples: [newEx, ...next.trainingExamples!] };
    } else if (prop.type === 'update_custom_instructions' && prop.instructionsAppend?.trim()) {
      const prevTxt = (next.customInstructions || '').trim();
      const addition = prop.instructionsAppend.trim();
      next = {
        ...next,
        customInstructions: prevTxt ? `${prevTxt}\n- ${addition}` : `- ${addition}`,
      };
    } else if (prop.type === 'update_tone' && prop.tone) {
      next = { ...next, tone: prop.tone };
    }
  }

  return next;
}

const inFlightWhatsAppStateRequests = new Map<
  string,
  Promise<{
    ok: boolean;
    unchanged?: boolean;
    version?: string;
    conversations: WhatsAppConversation[];
    logs: WhatsAppDeliveryLog[];
    error?: string;
  }>
>();

export async function fetchWhatsAppServerState(
  serverBaseUrl?: string,
  lastVersion?: string
): Promise<{
  ok: boolean;
  unchanged?: boolean;
  version?: string;
  conversations: WhatsAppConversation[];
  logs: WhatsAppDeliveryLog[];
  error?: string;
}> {
  const baseEndpoint = buildWhatsAppEndpoint(serverBaseUrl, '/api/whatsapp/state');
  const endpoint = lastVersion
    ? `${baseEndpoint}${baseEndpoint.includes('?') ? '&' : '?'}v=${encodeURIComponent(lastVersion)}`
    : baseEndpoint;

  // Deduplicar peticiones simultáneas al mismo endpoint para evitar ráfagas y ERR_ABORTED en hora pico
  const existing = inFlightWhatsAppStateRequests.get(endpoint);
  if (existing) {
    return existing;
  }

  const reqPromise = (async () => {
    try {
      const resp = await fetch(endpoint, {
        method: 'GET',
        headers: { ...getAuthHeaders() },
        signal: AbortSignal.timeout(10000),
      });
      const data = await resp.json().catch(() => ({}));
      if (!resp.ok || !data?.ok) {
        return { ok: false, conversations: [], logs: [], error: data?.error || `HTTP ${resp.status}` };
      }
      const version = data.version !== undefined ? String(data.version) : lastVersion;
      if (data.unchanged === true) {
        return { ok: true, unchanged: true, version, conversations: [], logs: [] };
      }
      const conversations: WhatsAppConversation[] = Array.isArray(data.conversations)
        ? data.conversations.map((c: Partial<WhatsAppConversation>) => ({
            ...(c as WhatsAppConversation),
            channel: c.channel || 'whatsapp',
            tags: Array.isArray(c.tags) ? c.tags : [],
            cart: Array.isArray(c.cart) ? c.cart : [],
            messages: Array.isArray(c.messages) ? c.messages : [],
          }))
        : [];
      const logs: WhatsAppDeliveryLog[] = Array.isArray(data.logs) ? data.logs : [];
      return { ok: true, unchanged: false, version, conversations, logs };
    } catch (err) {
      return {
        ok: false,
        conversations: [],
        logs: [],
        error: err instanceof Error ? err.message : 'No se pudo consultar el estado del servidor',
      };
    } finally {
      inFlightWhatsAppStateRequests.delete(endpoint);
    }
  })();

  inFlightWhatsAppStateRequests.set(endpoint, reqPromise);
  return reqPromise;
}

export async function deleteServerWhatsAppConversation(params: {
  conversationId: string;
  customerPhone?: string;
  serverBaseUrl?: string;
}): Promise<{ ok: boolean; removed?: number; error?: string }> {
  const endpoint = buildWhatsAppEndpoint(params.serverBaseUrl, '/api/whatsapp/delete-conversation');
  try {
    const resp = await fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...getAuthHeaders() },
      signal: AbortSignal.timeout(10000),
      body: JSON.stringify({
        conversationId: params.conversationId,
        customerPhone: params.customerPhone || '',
      }),
    });
    const data = await resp.json().catch(() => ({}));
    if (!resp.ok || !data?.ok) {
      return { ok: false, error: data?.error || `HTTP ${resp.status}` };
    }
    return { ok: true, removed: Number(data.removed || 0) };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Error eliminando conversación en servidor',
    };
  }
}

export async function setWhatsAppControlMode(params: {
  conversationId: string;
  customerPhone?: string;
  mode: 'bot' | 'human';
  serverBaseUrl?: string;
}): Promise<{ ok: boolean; error?: string }> {
  const endpoint = buildWhatsAppEndpoint(params.serverBaseUrl, '/api/whatsapp/control-mode');
  try {
    const resp = await fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...getAuthHeaders() },
      signal: AbortSignal.timeout(8000),
      body: JSON.stringify({
        conversationId: params.conversationId,
        customerPhone: params.customerPhone || '',
        mode: params.mode,
      }),
    });
    const data = await resp.json().catch(() => ({}));
    return { ok: Boolean(resp.ok && data?.ok), error: data?.error };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : 'Error de red' };
  }
}

export async function syncAgentFlowsToServer(params: {
  flows: unknown[];
  serverBaseUrl?: string;
}): Promise<{ ok: boolean; error?: string }> {
  const endpoint = buildWhatsAppEndpoint(params.serverBaseUrl, '/api/whatsapp/agent-flows');
  try {
    const resp = await fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...getAuthHeaders() },
      signal: AbortSignal.timeout(30000),
      body: JSON.stringify({ flows: params.flows }),
    });
    const data = await resp.json().catch(() => ({}));
    return { ok: Boolean(resp.ok && data?.ok), error: data?.error };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : 'Error de red' };
  }
}

export async function testMetaConnection(
  creds: WhatsAppMetaCredentials,
  serverBaseUrl?: string
): Promise<{
  ok: boolean;
  verifiedName?: string;
  displayPhoneNumber?: string;
  qualityRating?: string;
  webhookUrl?: string;
  accounts?: OctuviaAccountSummary[];
  error?: string;
}> {
  const endpoint = buildWhatsAppEndpoint(serverBaseUrl, '/api/whatsapp/test-connection');
  const payload = JSON.stringify({
    provider: creds.provider || 'meta_cloud',
    d360ApiKey: creds.d360ApiKey || '',
    octuviaApiKey: creds.octuviaApiKey || '',
    octuviaAccountId: creds.octuviaAccountId || '',
    phoneNumberId: creds.phoneNumberId,
    accessToken: creds.accessToken,
    apiVersion: creds.apiVersion || 'v25.0',
  });

  const parseJsonResponse = async (resp: Response) => {
    const ct = (resp.headers.get('content-type') || '').toLowerCase();
    const text = await resp.text();
    if (!ct.includes('application/json')) {
      return { isJson: false, data: null as Record<string, unknown> | null };
    }
    try {
      return { isJson: true, data: JSON.parse(text) as Record<string, unknown> };
    } catch {
      return { isJson: false, data: null as Record<string, unknown> | null };
    }
  };

  try {
    let resp = await fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...getAuthHeaders() },
      signal: AbortSignal.timeout(15000),
      body: payload,
    });
    let parsed = await parseJsonResponse(resp);

    // En cPanel sin servidor Node.js /realtime montado, /api/whatsapp/test-connection puede devolver
    // index.html (HTTP 200 text/html) o 404/502/503; usar respaldo directo PHP.
    if (!parsed.isJson || [404, 405, 502, 503, 504].includes(resp.status)) {
      const phpFallbackUrl = '/api/octuvia-proxy.php?action=test-connection';
      if (endpoint !== phpFallbackUrl) {
        resp = await fetch(phpFallbackUrl, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', ...getAuthHeaders() },
          signal: AbortSignal.timeout(15000),
          body: payload,
        });
        parsed = await parseJsonResponse(resp);
      }
    }

    if (!parsed.isJson || !parsed.data) {
      return {
        ok: false,
        error: `El servidor respondió sin JSON válido (HTTP ${resp.status}). Verifica que el servidor Node.js o PHP esté activo.`,
      };
    }

    const data = parsed.data;
    if (!resp.ok || !data?.ok) {
      return { ok: false, error: (data?.error as string) || `Error HTTP ${resp.status}` };
    }
    return {
      ok: true,
      verifiedName: data.verifiedName as string | undefined,
      displayPhoneNumber: data.displayPhoneNumber as string | undefined,
      qualityRating: data.qualityRating as string | undefined,
      webhookUrl: data.webhookUrl as string | undefined,
      accounts: Array.isArray(data.accounts) ? (data.accounts as OctuviaAccountSummary[]) : undefined,
    };
  } catch (err) {
    // Último intento vía PHP si el endpoint Node.js falló por red/CORS
    try {
      const phpResp = await fetch('/api/octuvia-proxy.php?action=test-connection', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...getAuthHeaders() },
        signal: AbortSignal.timeout(15000),
        body: payload,
      });
      const parsed = await parseJsonResponse(phpResp);
      if (parsed.isJson && parsed.data) {
        const data = parsed.data;
        if (phpResp.ok && data.ok) {
          return {
            ok: true,
            verifiedName: data.verifiedName as string | undefined,
            displayPhoneNumber: data.displayPhoneNumber as string | undefined,
            qualityRating: data.qualityRating as string | undefined,
            webhookUrl: data.webhookUrl as string | undefined,
            accounts: Array.isArray(data.accounts) ? (data.accounts as OctuviaAccountSummary[]) : undefined,
          };
        }
        return { ok: false, error: (data.error as string) || `Error HTTP ${phpResp.status}` };
      }
    } catch {
      // ignorar y devolver error original
    }
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Error de red al probar conexión con WhatsApp API',
    };
  }
}

export async function testMetaSocialConnection(params: {
  channel: 'facebook' | 'instagram';
  provider?: 'octuvia' | 'meta_direct';
  octuviaApiKey?: string;
  octuviaAccountId?: string;
  pageId?: string;
  accountId?: string;
  accessToken?: string;
  apiVersion?: string;
  serverBaseUrl?: string;
}): Promise<{ ok: boolean; id?: string; name?: string; username?: string; category?: string; error?: string }> {
  const endpoint = buildWhatsAppEndpoint(params.serverBaseUrl, '/api/whatsapp/test-social-connection');
  try {
    const resp = await fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...getAuthHeaders() },
      signal: AbortSignal.timeout(15000),
      body: JSON.stringify({
        channel: params.channel,
        provider: params.provider || 'meta_direct',
        octuviaApiKey: params.octuviaApiKey || '',
        octuviaAccountId: params.octuviaAccountId || '',
        pageId: params.pageId || '',
        accountId: params.accountId || '',
        accessToken: params.accessToken || '',
        apiVersion: params.apiVersion || 'v21.0',
      }),
    });
    const data = await resp.json().catch(() => ({}));
    if (!resp.ok || !data?.ok) {
      return { ok: false, error: data?.error || `Error HTTP ${resp.status}` };
    }
    return {
      ok: true,
      id: data.id,
      name: data.name,
      username: data.username,
      category: data.category,
    };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Error de red al probar conexión de redes sociales',
    };
  }
}

export async function listOctuviaSocialAccounts(params: {
  octuviaApiKey?: string;
  serverBaseUrl?: string;
}): Promise<{
  ok: boolean;
  accounts?: Array<{
    id: string;
    name: string;
    platform: string;
    channel: OmnichannelType;
    status: string;
    username?: string;
    pageId?: string;
    phoneNumber?: string;
  }>;
  facebookAccounts?: Array<{
    id: string;
    name: string;
    platform: string;
    channel: OmnichannelType;
    status: string;
    username?: string;
    pageId?: string;
  }>;
  instagramAccounts?: Array<{
    id: string;
    name: string;
    platform: string;
    channel: OmnichannelType;
    status: string;
    username?: string;
    pageId?: string;
  }>;
  error?: string;
}> {
  const endpoint = buildWhatsAppEndpoint(params.serverBaseUrl, '/api/whatsapp/octuvia/social-accounts');
  try {
    const resp = await fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...getAuthHeaders() },
      signal: AbortSignal.timeout(15000),
      body: JSON.stringify({
        octuviaApiKey: params.octuviaApiKey || '',
      }),
    });
    const data = await resp.json().catch(() => ({}));
    if (!resp.ok || !data?.ok) {
      return { ok: false, error: data?.error || `Error HTTP ${resp.status}` };
    }
    return {
      ok: true,
      accounts: Array.isArray(data.accounts) ? data.accounts : [],
      facebookAccounts: Array.isArray(data.facebookAccounts) ? data.facebookAccounts : [],
      instagramAccounts: Array.isArray(data.instagramAccounts) ? data.instagramAccounts : [],
    };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Error de red al consultar cuentas de Octuvia',
    };
  }
}

export async function register360DialogWebhook(
  creds: WhatsAppMetaCredentials,
  serverBaseUrl?: string
): Promise<{ ok: boolean; webhookUrl?: string; error?: string }> {
  const endpoint = buildWhatsAppEndpoint(serverBaseUrl, '/api/whatsapp/register-360dialog-webhook');
  try {
    const resp = await fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...getAuthHeaders() },
      signal: AbortSignal.timeout(15000),
      body: JSON.stringify({
        d360ApiKey: creds.d360ApiKey || '',
        webhookUrl: creds.webhookUrl,
      }),
    });
    const data = await resp.json().catch(() => ({}));
    if (!resp.ok || !data?.ok) {
      return { ok: false, error: data?.error || `Error HTTP ${resp.status}` };
    }
    return { ok: true, webhookUrl: data.webhookUrl || creds.webhookUrl };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Error de red al registrar webhook en 360dialog',
    };
  }
}

export async function registerOctuviaWebhook(
  creds: WhatsAppMetaCredentials,
  serverBaseUrl?: string,
  branchId?: string
): Promise<{
  ok: boolean;
  endpointId?: string;
  webhookUrl?: string;
  signingSecret?: string;
  updated?: boolean;
  error?: string;
}> {
  const endpoint = buildWhatsAppEndpoint(serverBaseUrl, '/api/whatsapp/octuvia/register-webhook');
  try {
    const resp = await fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...getAuthHeaders() },
      signal: AbortSignal.timeout(15000),
      body: JSON.stringify({
        octuviaApiKey: creds.octuviaApiKey || '',
        webhookUrl: creds.webhookUrl,
        endpointId: creds.octuviaWebhookEndpointId || '',
        branchId: branchId || '',
        description: 'Khalessi Pizza ERP — WhatsApp Omnicanal',
      }),
    });
    const data = await resp.json().catch(() => ({}));
    if (!resp.ok || !data?.ok) {
      return { ok: false, error: data?.error || `Error HTTP ${resp.status}` };
    }
    return {
      ok: true,
      endpointId: data.endpointId,
      webhookUrl: data.webhookUrl || creds.webhookUrl,
      signingSecret: data.signingSecret,
      updated: Boolean(data.updated),
    };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Error de red al registrar webhook en Octuvia',
    };
  }
}

export async function testOctuviaWebhook(params: {
  octuviaApiKey: string;
  endpointId: string;
  serverBaseUrl?: string;
}): Promise<{ ok: boolean; error?: string }> {
  const endpoint = buildWhatsAppEndpoint(params.serverBaseUrl, '/api/whatsapp/octuvia/test-webhook');
  try {
    const resp = await fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...getAuthHeaders() },
      signal: AbortSignal.timeout(15000),
      body: JSON.stringify({
        octuviaApiKey: params.octuviaApiKey,
        endpointId: params.endpointId,
      }),
    });
    const data = await resp.json().catch(() => ({}));
    if (!resp.ok || !data?.ok) {
      return { ok: false, error: data?.error || `Error HTTP ${resp.status}` };
    }
    return { ok: true };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Error de red al probar webhook en Octuvia',
    };
  }
}

export async function reconnectOctuviaAccount(params: {
  octuviaApiKey: string;
  accountId: string;
  serverBaseUrl?: string;
}): Promise<{ ok: boolean; error?: string }> {
  const endpoint = buildWhatsAppEndpoint(params.serverBaseUrl, '/api/whatsapp/octuvia/reconnect');
  try {
    const resp = await fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...getAuthHeaders() },
      signal: AbortSignal.timeout(15000),
      body: JSON.stringify({
        octuviaApiKey: params.octuviaApiKey,
        accountId: params.accountId,
      }),
    });
    const data = await resp.json().catch(() => ({}));
    if (!resp.ok || !data?.ok) {
      return { ok: false, error: data?.error || `Error HTTP ${resp.status}` };
    }
    return { ok: true };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Error de red al reconectar número en Octuvia',
    };
  }
}

export async function reconcileOctuviaEvents(params: {
  octuviaApiKey: string;
  accountId?: string;
  limit?: number;
  serverBaseUrl?: string;
}): Promise<{ ok: boolean; fetched?: number; processed?: number; skipped?: number; error?: string }> {
  const endpoint = buildWhatsAppEndpoint(params.serverBaseUrl, '/api/whatsapp/octuvia/reconcile-events');
  try {
    const resp = await fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...getAuthHeaders() },
      signal: AbortSignal.timeout(20000),
      body: JSON.stringify({
        octuviaApiKey: params.octuviaApiKey,
        accountId: params.accountId || '',
        limit: params.limit || 50,
      }),
    });
    const data = await resp.json().catch(() => ({}));
    if (!resp.ok || !data?.ok) {
      return { ok: false, error: data?.error || `Error HTTP ${resp.status}` };
    }
    return {
      ok: true,
      fetched: Number(data.fetched || 0),
      processed: Number(data.processed || 0),
      skipped: Number(data.skipped || 0),
    };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Error de red al reconciliar eventos en Octuvia',
    };
  }
}

export async function createOctuviaConnectLink(params: {
  octuviaApiKey: string;
  returnUrl?: string;
  onboarding?: 'cloud_api' | 'business_app';
  reference?: string;
  accountId?: string;
  expiresInSeconds?: number;
  locale?: 'es' | 'en' | 'pt';
  brandName?: string;
  logoUrl?: string;
  primaryColor?: string;
  serverBaseUrl?: string;
}): Promise<{
  ok: boolean;
  id?: string;
  url?: string;
  status?: 'pending' | 'completed' | 'cancelled' | 'failed' | 'expired';
  onboarding?: 'cloud_api' | 'business_app';
  reference?: string;
  accountId?: string | null;
  expiresAt?: string;
  code?: string;
  error?: string;
}> {
  const endpoint = buildWhatsAppEndpoint(params.serverBaseUrl, '/api/whatsapp/octuvia/connect-link');
  try {
    const resp = await fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...getAuthHeaders() },
      signal: AbortSignal.timeout(15000),
      body: JSON.stringify({
        octuviaApiKey: params.octuviaApiKey,
        ...(params.returnUrl ? { returnUrl: params.returnUrl } : {}),
        onboarding: params.onboarding || 'cloud_api',
        reference: params.reference || '',
        accountId: params.accountId || '',
        ...(typeof params.expiresInSeconds === 'number'
          ? { expiresInSeconds: params.expiresInSeconds }
          : {}),
        locale: params.locale || 'es',
        brandName: params.brandName || '',
        ...(params.logoUrl ? { logoUrl: params.logoUrl } : {}),
        primaryColor: params.primaryColor || '',
      }),
    });
    const data = await resp.json().catch(() => ({}));
    if (!resp.ok || !data?.ok) {
      return {
        ok: false,
        code: data?.code || '',
        error: data?.error || `Error HTTP ${resp.status}`,
      };
    }
    return {
      ok: true,
      id: data.id,
      url: data.url,
      status: data.status || 'pending',
      onboarding: data.onboarding || params.onboarding || 'cloud_api',
      reference: data.reference || params.reference || '',
      accountId: data.accountId ?? null,
      expiresAt: data.expiresAt,
    };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Error de red al crear Connect Link en Octuvia',
    };
  }
}

export async function getOctuviaConnectLinkStatus(params: {
  octuviaApiKey: string;
  connectLinkId: string;
  serverBaseUrl?: string;
}): Promise<{
  ok: boolean;
  id?: string;
  status?: 'pending' | 'completed' | 'cancelled' | 'failed' | 'expired';
  accountId?: string | null;
  url?: string;
  onboarding?: 'cloud_api' | 'business_app';
  reference?: string;
  errorCode?: string | null;
  expiresAt?: string;
  completedAt?: string | null;
  code?: string;
  error?: string;
}> {
  const endpoint = buildWhatsAppEndpoint(
    params.serverBaseUrl,
    '/api/whatsapp/octuvia/connect-link/status'
  );
  try {
    const resp = await fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...getAuthHeaders() },
      signal: AbortSignal.timeout(15000),
      body: JSON.stringify({
        octuviaApiKey: params.octuviaApiKey,
        connectLinkId: params.connectLinkId,
      }),
    });
    const data = await resp.json().catch(() => ({}));
    if (!resp.ok || !data?.ok) {
      return {
        ok: false,
        code: data?.code || '',
        error: data?.error || `Error HTTP ${resp.status}`,
      };
    }
    return {
      ok: true,
      id: data.id || params.connectLinkId,
      status: data.status || 'pending',
      accountId: data.accountId ?? null,
      url: data.url || '',
      onboarding: data.onboarding || 'cloud_api',
      reference: data.reference || '',
      errorCode: data.errorCode ?? null,
      expiresAt: data.expiresAt || '',
      completedAt: data.completedAt ?? null,
    };
  } catch (err) {
    return {
      ok: false,
      error:
        err instanceof Error
          ? err.message
          : 'Error de red al consultar estado del Connect Link en Octuvia',
    };
  }
}

export async function fetchOctuviaWhatsAppProfile(params: {
  octuviaApiKey: string;
  accountId: string;
  serverBaseUrl?: string;
}): Promise<{ ok: boolean; profile?: OctuviaWhatsAppProfile; error?: string }> {
  const endpoint = buildWhatsAppEndpoint(params.serverBaseUrl, '/api/whatsapp/octuvia/profile/get');
  try {
    const resp = await fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...getAuthHeaders() },
      signal: AbortSignal.timeout(15000),
      body: JSON.stringify({
        octuviaApiKey: params.octuviaApiKey,
        accountId: params.accountId,
      }),
    });
    const data = await resp.json().catch(() => ({}));
    if (!resp.ok || !data?.ok) {
      return { ok: false, error: data?.error || `Error HTTP ${resp.status}` };
    }
    return { ok: true, profile: data.profile as OctuviaWhatsAppProfile };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Error consultando perfil de WhatsApp en Octuvia',
    };
  }
}

export async function updateOctuviaWhatsAppProfile(params: {
  octuviaApiKey: string;
  accountId: string;
  profile: OctuviaWhatsAppProfile;
  serverBaseUrl?: string;
}): Promise<{ ok: boolean; error?: string }> {
  const endpoint = buildWhatsAppEndpoint(params.serverBaseUrl, '/api/whatsapp/octuvia/profile/update');
  try {
    const resp = await fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...getAuthHeaders() },
      signal: AbortSignal.timeout(15000),
      body: JSON.stringify({
        octuviaApiKey: params.octuviaApiKey,
        accountId: params.accountId,
        ...params.profile,
      }),
    });
    const data = await resp.json().catch(() => ({}));
    if (!resp.ok || !data?.ok) {
      return { ok: false, error: data?.error || `Error HTTP ${resp.status}` };
    }
    return { ok: true };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Error actualizando perfil de WhatsApp en Octuvia',
    };
  }
}

export async function syncOctuviaConversations(params: {
  octuviaApiKey: string;
  accountId?: string;
  limit?: number;
  serverBaseUrl?: string;
}): Promise<{ ok: boolean; imported?: number; conversations?: WhatsAppConversation[]; error?: string }> {
  const endpoint = buildWhatsAppEndpoint(
    params.serverBaseUrl,
    '/api/whatsapp/octuvia/conversations/sync'
  );
  try {
    const resp = await fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...getAuthHeaders() },
      signal: AbortSignal.timeout(25000),
      body: JSON.stringify({
        octuviaApiKey: params.octuviaApiKey,
        accountId: params.accountId || '',
        limit: params.limit || 20,
      }),
    });
    const data = await resp.json().catch(() => ({}));
    if (!resp.ok || !data?.ok) {
      return { ok: false, error: data?.error || `Error HTTP ${resp.status}` };
    }
    return {
      ok: true,
      imported: Number(data.imported || 0),
      conversations: Array.isArray(data.conversations) ? data.conversations : [],
    };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Error importando conversaciones desde Octuvia',
    };
  }
}

export async function fetchOctuviaTemplates(params: {
  octuviaApiKey: string;
  accountId: string;
  serverBaseUrl?: string;
}): Promise<{ ok: boolean; templates: OctuviaTemplateItem[]; error?: string }> {
  const endpoint = buildWhatsAppEndpoint(params.serverBaseUrl, '/api/whatsapp/octuvia/templates/list');
  try {
    const resp = await fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...getAuthHeaders() },
      signal: AbortSignal.timeout(15000),
      body: JSON.stringify({
        octuviaApiKey: params.octuviaApiKey,
        accountId: params.accountId,
      }),
    });
    const data = await resp.json().catch(() => ({}));
    if (!resp.ok || !data?.ok) {
      return { ok: false, templates: [], error: data?.error || `Error HTTP ${resp.status}` };
    }
    return { ok: true, templates: Array.isArray(data.templates) ? data.templates : [] };
  } catch (err) {
    return {
      ok: false,
      templates: [],
      error: err instanceof Error ? err.message : 'Error de red al listar plantillas en Octuvia',
    };
  }
}

export async function createOctuviaTemplate(params: {
  octuviaApiKey?: string;
  accountId?: string;
  name: string;
  language?: string;
  category?: 'UTILITY' | 'MARKETING' | 'AUTHENTICATION';
  bodyText?: string;
  exampleValues?: string[];
  codeExpirationMinutes?: number;
  serverBaseUrl?: string;
}): Promise<{ ok: boolean; template?: OctuviaTemplateItem; error?: string }> {
  const endpoint = buildWhatsAppEndpoint(params.serverBaseUrl, '/api/whatsapp/octuvia/templates/create');
  try {
    const resp = await fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...getAuthHeaders() },
      signal: AbortSignal.timeout(15000),
      body: JSON.stringify({
        octuviaApiKey: params.octuviaApiKey || '',
        accountId: params.accountId || '',
        name: params.name,
        language: params.language || 'es',
        category: params.category || 'UTILITY',
        bodyText: params.bodyText || '',
        exampleValues: params.exampleValues || [],
        codeExpirationMinutes: params.codeExpirationMinutes || 5,
      }),
    });
    const data = await resp.json().catch(() => ({}));
    if (!resp.ok || !data?.ok) {
      return { ok: false, error: data?.error || `Error HTTP ${resp.status}` };
    }
    return { ok: true, template: data.template };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Error de red al crear plantilla en Octuvia',
    };
  }
}

export async function sendOctuviaMessageReaction(params: {
  config: WhatsAppModuleConfig;
  branchId: string;
  messageId: string;
  emoji?: string;
  remove?: boolean;
}): Promise<{ ok: boolean; simulated?: boolean; error?: string }> {
  const creds = resolveActiveCredentials(params.config, params.branchId);
  const effectiveKey = String(
    (creds.provider === 'octuvia' ? creds.octuviaApiKey : '') ||
      params.config.metaSocialChannels?.octuviaApiKeyOverride ||
      params.config.centralizedCredentials?.octuviaApiKey ||
      ''
  ).trim();
  if (!effectiveKey) {
    return { ok: false, simulated: true };
  }
  const endpoint = buildWhatsAppEndpoint(params.config.realtimeServerUrl, '/api/whatsapp/octuvia/reaction');
  try {
    const resp = await fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...getAuthHeaders() },
      signal: AbortSignal.timeout(10000),
      body: JSON.stringify({
        branchId: params.branchId,
        messageId: params.messageId,
        emoji: params.emoji || '',
        remove: Boolean(params.remove),
        credentialsOverride: creds,
      }),
    });
    const data = await resp.json().catch(() => ({}));
    return { ok: Boolean(resp.ok && data?.ok), simulated: Boolean(data?.simulated), error: data?.error };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Error de red al enviar reacción en Octuvia',
    };
  }
}

export async function sendOctuviaMessagePin(params: {
  config: WhatsAppModuleConfig;
  branchId: string;
  messageId: string;
  pinned: boolean;
}): Promise<{ ok: boolean; simulated?: boolean; error?: string }> {
  const creds = resolveActiveCredentials(params.config, params.branchId);
  const effectiveKey = String(
    (creds.provider === 'octuvia' ? creds.octuviaApiKey : '') ||
      params.config.metaSocialChannels?.octuviaApiKeyOverride ||
      params.config.centralizedCredentials?.octuviaApiKey ||
      ''
  ).trim();
  if (!effectiveKey) {
    return { ok: false, simulated: true };
  }
  const endpoint = buildWhatsAppEndpoint(params.config.realtimeServerUrl, '/api/whatsapp/octuvia/pin');
  try {
    const resp = await fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...getAuthHeaders() },
      signal: AbortSignal.timeout(10000),
      body: JSON.stringify({
        branchId: params.branchId,
        messageId: params.messageId,
        pinned: Boolean(params.pinned),
        credentialsOverride: creds,
      }),
    });
    const data = await resp.json().catch(() => ({}));
    return { ok: Boolean(resp.ok && data?.ok), simulated: Boolean(data?.simulated), error: data?.error };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Error de red al fijar mensaje en Octuvia',
    };
  }
}

export async function resolveOctuviaStoredMedia(params: {
  config: WhatsAppModuleConfig;
  branchId: string;
  convId: string;
  msgId: string;
  mediaType?: 'image' | 'video' | 'audio' | 'document';
  mediaFilename?: string;
}): Promise<{ ok: boolean; mediaUrl?: string; error?: string }> {
  const endpoint = buildWhatsAppEndpoint(
    params.config.realtimeServerUrl,
    '/api/whatsapp/resolve-media'
  );
  try {
    const resp = await fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...getAuthHeaders() },
      signal: AbortSignal.timeout(20000),
      body: JSON.stringify({
        branchId: params.branchId,
        convId: params.convId,
        msgId: params.msgId,
        mediaType: params.mediaType,
        mediaFilename: params.mediaFilename,
      }),
    });
    const data = await resp.json().catch(() => ({}));
    return {
      ok: Boolean(resp.ok && data?.ok && data?.mediaUrl),
      mediaUrl: typeof data?.mediaUrl === 'string' ? data.mediaUrl : undefined,
      error: data?.error,
    };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Error al resolver archivo en Octuvia Storage',
    };
  }
}

export async function sendOctuviaTypingIndicator(params: {
  config: WhatsAppModuleConfig;
  branchId: string;
  conversationId?: string;
  octuviaConversationId?: string;
  toPhone?: string;
  channel?: OmnichannelType;
}): Promise<{ ok: boolean; skipped?: boolean; error?: string }> {
  const creds = resolveActiveCredentials(params.config, params.branchId);
  const effectiveKey = String(
    (creds.provider === 'octuvia' ? creds.octuviaApiKey : '') ||
      params.config.metaSocialChannels?.octuviaApiKeyOverride ||
      params.config.centralizedCredentials?.octuviaApiKey ||
      ''
  ).trim();
  if (!effectiveKey) {
    return { ok: false, skipped: true };
  }
  const endpoint = buildWhatsAppEndpoint(params.config.realtimeServerUrl, '/api/whatsapp/octuvia/typing');
  try {
    const resp = await fetch(endpoint, {
      method: 'POST',
      keepalive: true,
      headers: { 'Content-Type': 'application/json', ...getAuthHeaders() },
      signal: AbortSignal.timeout(8000),
      body: JSON.stringify({
        branchId: params.branchId,
        conversationId: params.conversationId || '',
        octuviaConversationId: params.octuviaConversationId || '',
        toPhone: params.toPhone || '',
        channel: params.channel || 'whatsapp',
        credentialsOverride: creds,
      }),
    });
    const data = await resp.json().catch(() => ({}));
    return { ok: Boolean(resp.ok && data?.ok), skipped: Boolean(data?.skipped), error: data?.error };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Error de red al enviar escribiendo a Octuvia',
    };
  }
}

export async function markOctuviaConversationRead(params: {
  config: WhatsAppModuleConfig;
  branchId: string;
  conversationId?: string;
  octuviaConversationId?: string;
  toPhone?: string;
  channel?: OmnichannelType;
}): Promise<{ ok: boolean; skippedOctuvia?: boolean; error?: string }> {
  const creds = resolveActiveCredentials(params.config, params.branchId);
  const endpoint = buildWhatsAppEndpoint(params.config.realtimeServerUrl, '/api/whatsapp/octuvia/mark-read');
  try {
    const resp = await fetch(endpoint, {
      method: 'POST',
      keepalive: true,
      headers: { 'Content-Type': 'application/json', ...getAuthHeaders() },
      signal: AbortSignal.timeout(8000),
      body: JSON.stringify({
        branchId: params.branchId,
        conversationId: params.conversationId || '',
        octuviaConversationId: params.octuviaConversationId || '',
        toPhone: params.toPhone || '',
        channel: params.channel || 'whatsapp',
        credentialsOverride: creds,
      }),
    });
    const data = await resp.json().catch(() => ({}));
    return { ok: Boolean(resp.ok && data?.ok), skippedOctuvia: Boolean(data?.skippedOctuvia), error: data?.error };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Error de red al marcar leído en Octuvia',
    };
  }
}

export async function sendMetaTemplateReply(params: {
  config: WhatsAppModuleConfig;
  branchId: string;
  toPhone: string;
  templateName: string;
  templateLanguage?: string;
  bodyText: string;
  variables?: string[];
}): Promise<{ ok: boolean; simulated?: boolean; messageId?: string; mediaUrl?: string; error?: string }> {
  const creds = resolveActiveCredentials(params.config, params.branchId);
  const cleanPhone = normalizeWhatsAppPhone(params.toPhone);
  const endpoint = buildWhatsAppEndpoint(params.config.realtimeServerUrl, '/api/whatsapp/send-template');

  if (!hasActiveWhatsAppCredentials(creds)) {
    appendWhatsAppLog({
      direction: 'outbound',
      channelType: 'order_status',
      branchId: params.branchId,
      toPhone: cleanPhone || params.toPhone,
      summary: `[Plantilla ${params.templateName}] ${params.bodyText}`.slice(0, 120),
      templateName: params.templateName,
      status: 'simulated',
      errorMessage: 'Modo simulación (credenciales WhatsApp API inactivas)',
    });
    return { ok: true, simulated: true };
  }

  try {
    const resp = await fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...getAuthHeaders() },
      body: JSON.stringify({
        branchId: params.branchId,
        toPhone: cleanPhone,
        useMetaTemplate: true,
        templateName: params.templateName,
        templateLanguage: params.templateLanguage || 'es',
        bodyText: params.bodyText,
        variables: params.variables || [],
        credentialsOverride: creds,
      }),
    });
    const data = await resp.json().catch(() => ({}));
    appendWhatsAppLog({
      direction: 'outbound',
      channelType: 'order_status',
      branchId: params.branchId,
      toPhone: cleanPhone,
      summary: `[Plantilla ${params.templateName}] ${params.bodyText}`.slice(0, 120),
      templateName: params.templateName,
      status: data?.ok ? 'sent' : data?.simulated ? 'simulated' : 'failed',
      errorMessage: data?.ok ? undefined : data?.error,
    });
    return {
      ok: Boolean(data?.ok),
      simulated: Boolean(data?.simulated),
      messageId: typeof data?.messageId === 'string' && data.messageId.trim() ? data.messageId.trim() : undefined,
      mediaUrl: typeof data?.mediaUrl === 'string' && data.mediaUrl.trim() ? data.mediaUrl.trim() : undefined,
      error: data?.error,
    };
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Error al enviar plantilla Meta';
    return { ok: false, error: msg };
  }
}

export async function sendAgentWhatsAppReply(params: {
  config: WhatsAppModuleConfig;
  channel?: OmnichannelType;
  branchId: string;
  toPhone: string;
  text: string;
  mediaType?: 'image' | 'video' | 'audio' | 'document';
  mediaUrl?: string;
  mediaFilename?: string;
  location?: WhatsAppMessageLocation;
  ctaLabel?: string;
  ctaUrl?: string;
  replyToMessageId?: string;
}): Promise<{ ok: boolean; simulated?: boolean; messageId?: string; mediaUrl?: string; error?: string }> {
  const channel: OmnichannelType = params.channel || 'whatsapp';
  const isSocial = channel === 'facebook' || channel === 'instagram';
  const creds = resolveActiveCredentials(params.config, params.branchId);
  const social = params.config.metaSocialChannels;
  const cleanRecipient = isSocial ? String(params.toPhone || '').trim() : normalizeWhatsAppPhone(params.toPhone);
  const serverBase = String(params.config.realtimeServerUrl || '').trim() || '/realtime';
  const endpoint = buildWhatsAppEndpoint(serverBase, '/api/whatsapp/send-message');
  const hasLocalWaCreds = hasActiveWhatsAppCredentials(creds);

  const effectiveOctuviaKey = String(
    social?.octuviaApiKeyOverride ||
      creds?.octuviaApiKey ||
      params.config.centralizedCredentials?.octuviaApiKey ||
      ''
  ).trim();
  const fbUsesOctuvia =
    social?.facebookProvider === 'octuvia' ||
    Boolean(social?.facebookOctuviaAccountId && !(social?.facebookPageId && social?.facebookAccessToken));
  const igUsesOctuvia =
    social?.instagramProvider === 'octuvia' ||
    Boolean(social?.instagramOctuviaAccountId && !(social?.instagramAccountId && social?.instagramAccessToken));

  const hasSocialCreds =
    channel === 'facebook'
      ? Boolean(
          social?.facebookEnabled &&
            (fbUsesOctuvia
              ? social?.facebookOctuviaAccountId && effectiveOctuviaKey
              : social?.facebookPageId && social?.facebookAccessToken)
        )
      : channel === 'instagram'
        ? Boolean(
            social?.instagramEnabled &&
              (igUsesOctuvia
                ? social?.instagramOctuviaAccountId && effectiveOctuviaKey
                : social?.instagramAccountId && social?.instagramAccessToken)
          )
        : false;

  // Para redes sociales sin credenciales locales, mantener fallback simulado;
  // para WhatsApp, SIEMPRE delegar al servidor realtime porque el servidor guarda
  // las credenciales activas incluso si el dispositivo del motorizado/cajero no las tiene en localStorage.
  if (isSocial && !hasSocialCreds) {
    appendWhatsAppLog({
      direction: 'outbound',
      channelType: 'agent_reply',
      branchId: params.branchId,
      toPhone: cleanRecipient || params.toPhone,
      summary: `[${channel === 'instagram' ? 'Instagram' : 'Messenger'}] ${params.text || params.mediaFilename || params.mediaType || ''}`.slice(0, 120),
      status: 'simulated',
      errorMessage: `Modo simulación (credenciales de ${channel === 'instagram' ? 'Instagram DM' : 'Facebook Messenger'} inactivas)`,
    });
    return { ok: true, simulated: true };
  }

  try {
    const resp = await fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...getAuthHeaders() },
      body: JSON.stringify({
        channel,
        branchId: params.branchId,
        toPhone: cleanRecipient,
        text: params.text,
        mediaType: params.mediaType,
        mediaUrl: params.mediaUrl,
        mediaFilename: params.mediaFilename,
        ...(params.location ? { location: params.location } : {}),
        ...(params.ctaLabel ? { ctaLabel: params.ctaLabel } : {}),
        ...(params.ctaUrl ? { ctaUrl: params.ctaUrl } : {}),
        ...(params.replyToMessageId ? { replyToMessageId: params.replyToMessageId } : {}),
        ...(isSocial
          ? { socialCredentialsOverride: social, ...(hasLocalWaCreds ? { credentialsOverride: creds } : {}) }
          : hasLocalWaCreds
            ? { credentialsOverride: creds }
            : {}),
      }),
    });
    const data = await resp.json().catch(() => ({}));
    appendWhatsAppLog({
      direction: 'outbound',
      channelType: 'agent_reply',
      branchId: params.branchId,
      toPhone: cleanRecipient,
      summary: `${isSocial ? `[${channel === 'instagram' ? 'Instagram' : 'Messenger'}] ` : ''}${params.text || params.mediaFilename || params.mediaType || ''}`.slice(0, 120),
      status: data?.ok && !data?.simulated ? 'sent' : data?.simulated ? 'simulated' : 'failed',
      errorMessage: data?.ok && !data?.simulated ? undefined : data?.error || (data?.simulated ? 'Servidor sin credenciales WhatsApp activas' : undefined),
    });
    return {
      ok: Boolean(data?.ok),
      simulated: Boolean(data?.simulated),
      messageId: typeof data?.messageId === 'string' && data.messageId.trim() ? data.messageId.trim() : undefined,
      mediaUrl: typeof data?.mediaUrl === 'string' && data.mediaUrl.trim() ? data.mediaUrl.trim() : undefined,
      error: data?.error || (!resp.ok ? `Error HTTP ${resp.status}` : undefined),
    };
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Error al enviar mensaje';
    appendWhatsAppLog({
      direction: 'outbound',
      channelType: 'agent_reply',
      branchId: params.branchId,
      toPhone: cleanRecipient,
      summary: params.text.slice(0, 120),
      status: 'failed',
      errorMessage: msg,
    });
    return { ok: false, error: msg };
  }
}

const WA_STATUS_SENT_STORAGE_KEY = 'kh_wa_status_sent_v1';
const inFlightOrderStatusNotifications = new Set<string>();

function wasOrderStatusAlreadyNotified(dedupKey: string): boolean {
  if (inFlightOrderStatusNotifications.has(dedupKey)) return true;
  if (typeof window === 'undefined') return false;
  try {
    const raw = sessionStorage.getItem(WA_STATUS_SENT_STORAGE_KEY);
    if (!raw) return false;
    const map = JSON.parse(raw) as Record<string, number>;
    const ts = map?.[dedupKey];
    if (typeof ts === 'number' && Date.now() - ts < 12 * 60 * 60 * 1000) {
      return true;
    }
  } catch {
    // noop
  }
  return false;
}

function markOrderStatusNotified(dedupKey: string): void {
  if (typeof window === 'undefined') return;
  try {
    const raw = sessionStorage.getItem(WA_STATUS_SENT_STORAGE_KEY);
    const map = (raw ? JSON.parse(raw) : {}) as Record<string, number>;
    const now = Date.now();
    // Limpiar entradas antiguas (> 12h)
    for (const k of Object.keys(map)) {
      if (now - map[k] > 12 * 60 * 60 * 1000) delete map[k];
    }
    map[dedupKey] = now;
    sessionStorage.setItem(WA_STATUS_SENT_STORAGE_KEY, JSON.stringify(map));
  } catch {
    // noop
  }
}

export async function notifyOrderStatusViaWhatsApp(params: {
  order: Order;
  status: OrderStatus;
  branchName: string;
  brandName?: string;
}): Promise<{ ok: boolean; skipped?: boolean; simulated?: boolean; messageId?: string; error?: string }> {
  const config = loadWhatsAppConfig();
  const rule = config.orderNotifications.find((r) => r.status === params.status);
  if (!rule || !rule.enabled) {
    return { ok: true, skipped: true };
  }

  const dedupKey = `${params.order.id || params.order.orderNumber}:${params.status}`;
  if (wasOrderStatusAlreadyNotified(dedupKey)) {
    return { ok: true, skipped: true };
  }
  inFlightOrderStatusNotifications.add(dedupKey);

  const rawChatId = String(params.order.waChatId || '').trim().replace(/^\+/, '');
  const cleanPhone = normalizeWhatsAppPhone(params.order.customerPhone);
  const primaryTo = rawChatId && isWhatsAppUserId(rawChatId) ? rawChatId : cleanPhone;
  const fallbackTo = primaryTo !== cleanPhone ? cleanPhone : '';
  if (!primaryTo || (!isWhatsAppUserId(primaryTo) && primaryTo.length < 9)) {
    inFlightOrderStatusNotifications.delete(dedupKey);
    return { ok: true, skipped: true };
  }

  const creds = resolveActiveCredentials(config, params.order.tenantId);
  const vars: Record<string, string> = {
    cliente: params.order.customerName || 'Cliente',
    pedido: String(params.order.orderNumber || '').replace(/^#+/, ''),
    sucursal: params.branchName || params.order.tenantId,
    total: Number(params.order.total || 0).toFixed(2),
    repartidor: params.order.assignedDriverName || 'Repartidor asignado',
    link_tienda: config.storefrontBaseUrl || (typeof window !== 'undefined' ? window.location.origin : ''),
    marca: params.brandName || 'Khalessi Pizza',
  };
  const renderedBody = interpolateTemplateText(rule.bodyText, vars);

  const hasLocalCreds = hasActiveWhatsAppCredentials(creds);
  const endpoint = buildWhatsAppEndpoint(config.realtimeServerUrl, '/api/whatsapp/send-template');

  // En Vite dev local (puerto 5173) sin servidor remoto configurado, /api/whatsapp/* no existe: omitir sin 404 en consola
  if (
    typeof window !== 'undefined' &&
    window.location.port === '5173' &&
    endpoint.startsWith('/api/')
  ) {
    inFlightOrderStatusNotifications.delete(dedupKey);
    return { ok: true, skipped: true };
  }

  const tryPhpFallback = async (): Promise<boolean> => {
    try {
      const phpResp = await fetch('/api/carta-wa.php?action=status_notify', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...getAuthHeaders() },
        body: JSON.stringify({
          orderId: params.order.id,
          status: params.status,
          branchId: params.order.tenantId,
          toPhone: cleanPhone || undefined,
          chatId: rawChatId || undefined,
          bodyText: renderedBody,
          orderNumber: params.order.orderNumber,
        }),
      });
      const phpData = await phpResp.json().catch(() => ({}));
      return Boolean(phpResp.ok && phpData?.sent);
    } catch {
      return false;
    }
  };

  try {
    const resp = await fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...getAuthHeaders() },
      body: JSON.stringify({
        branchId: params.order.tenantId,
        orderId: params.order.id,
        status: params.status,
        toPhone: primaryTo,
        chatId: rawChatId || undefined,
        fallbackPhone: fallbackTo || undefined,
        useMetaTemplate: rule.useMetaTemplate,
        templateName: rule.templateName,
        templateLanguage: rule.templateLanguage || 'es',
        bodyText: renderedBody,
        variables: [vars.cliente, vars.pedido, vars.sucursal, vars.total],
        orderNumber: params.order.orderNumber,
        ...(hasLocalCreds ? { credentialsOverride: creds } : {}),
      }),
    });
    const data = await resp.json().catch(() => ({}));
    let okSent = Boolean(resp.ok && data?.ok);
    if (!okSent) {
      okSent = await tryPhpFallback();
    }
    if (okSent) {
      markOrderStatusNotified(dedupKey);
    }
    appendWhatsAppLog({
      direction: 'outbound',
      channelType: 'order_status',
      branchId: params.order.tenantId,
      toPhone: primaryTo,
      summary: renderedBody.slice(0, 120),
      templateName: rule.useMetaTemplate ? rule.templateName : undefined,
      orderNumber: params.order.orderNumber,
      status: okSent ? 'sent' : data?.simulated ? 'simulated' : 'failed',
      errorMessage: okSent ? undefined : data?.error,
    });
    return {
      ok: okSent,
      simulated: Boolean(!okSent && data?.simulated),
      messageId: typeof data?.messageId === 'string' && data.messageId.trim() ? data.messageId.trim() : undefined,
      error: okSent ? undefined : data?.error,
    };
  } catch (err) {
    const phpOk = await tryPhpFallback();
    if (phpOk) {
      markOrderStatusNotified(dedupKey);
      appendWhatsAppLog({
        direction: 'outbound',
        channelType: 'order_status',
        branchId: params.order.tenantId,
        toPhone: primaryTo,
        summary: renderedBody.slice(0, 120),
        templateName: rule.useMetaTemplate ? rule.templateName : undefined,
        orderNumber: params.order.orderNumber,
        status: 'sent',
      });
      return { ok: true };
    }
    const msg = err instanceof Error ? err.message : 'Error de red enviando WhatsApp';
    appendWhatsAppLog({
      direction: 'outbound',
      channelType: 'order_status',
      branchId: params.order.tenantId,
      toPhone: primaryTo,
      summary: renderedBody.slice(0, 120),
      templateName: rule.useMetaTemplate ? rule.templateName : undefined,
      orderNumber: params.order.orderNumber,
      status: 'failed',
      errorMessage: msg,
    });
    return { ok: false, error: msg };
  } finally {
    inFlightOrderStatusNotifications.delete(dedupKey);
  }
}

export async function deleteWhatsAppMessageForEveryone(params: {
  branchId?: string;
  conversationId: string;
  customerPhone: string;
  messageId: string;
  forEveryone?: boolean;
}): Promise<{ ok: boolean; remoteRevoked?: boolean; persisted?: boolean; remoteNote?: string; error?: string }> {
  const config = loadWhatsAppConfig();
  const creds = resolveActiveCredentials(config, params.branchId);
  const endpoint = buildWhatsAppEndpoint(config.realtimeServerUrl, '/api/whatsapp/delete-message');
  try {
    const resp = await fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...getAuthHeaders() },
      body: JSON.stringify({
        branchId: params.branchId || '',
        conversationId: params.conversationId,
        customerPhone: params.customerPhone,
        messageId: params.messageId,
        forEveryone: params.forEveryone !== false,
        ...(hasActiveWhatsAppCredentials(creds) ? { credentialsOverride: creds } : {}),
      }),
    });
    const data = await resp.json().catch(() => ({}));
    if (!resp.ok) {
      return { ok: false, error: data?.error || `HTTP ${resp.status}` };
    }
    return {
      ok: Boolean(data?.ok),
      remoteRevoked: Boolean(data?.remoteRevoked),
      persisted: Boolean(data?.persisted),
      remoteNote: typeof data?.remoteNote === 'string' ? data.remoteNote : undefined,
    };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : 'Error de red' };
  }
}

export interface ScheduleStatusSummary {
  isBotEnabled: boolean;
  isWithinSchedule: boolean;
  mode: WhatsAppScheduleMode;
  badgeLabel: string;
  shortBadge: string;
  detailLabel: string;
  dateKey: string;
}

const WEEKDAY_NAMES_SHORT = ['Dom', 'Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb'];

function getZonedDateParts(now: Date, timezone?: string): {
  dayIndex: number;
  minutesOfDay: number;
  dateKey: string;
} {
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
    const get = (t: string) => parts.find((p) => p.type === t)?.value || '';
    const weekdayMap: Record<string, number> = {
      Sun: 0,
      Mon: 1,
      Tue: 2,
      Wed: 3,
      Thu: 4,
      Fri: 5,
      Sat: 6,
    };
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

function parseTimeMinutes(hhmm: string | undefined, fallbackMinutes: number): number {
  const [hStr, mStr] = String(hhmm || '').split(':');
  const h = parseInt(hStr, 10);
  const m = parseInt(mStr, 10);
  if (!Number.isFinite(h) || !Number.isFinite(m)) return fallbackMinutes;
  return Math.max(0, Math.min(23, h)) * 60 + Math.max(0, Math.min(59, m));
}

export function getScheduleStatus(
  config: WhatsAppModuleConfig,
  now: Date = new Date()
): ScheduleStatusSummary {
  const schedule = {
    ...createDefaultAutoReplySchedule(),
    ...(config.autoReplySchedule || {}),
  };
  const { dayIndex, minutesOfDay, dateKey } = getZonedDateParts(now, schedule.timezone);

  if (!config.autoReplyEnabled) {
    return {
      isBotEnabled: false,
      isWithinSchedule: false,
      mode: schedule.mode,
      badgeLabel: 'Bot Pausado',
      shortBadge: 'Bot Off',
      detailLabel: 'Las respuestas automáticas están desactivadas.',
      dateKey,
    };
  }

  if (schedule.mode === '24_7') {
    return {
      isBotEnabled: true,
      isWithinSchedule: true,
      mode: '24_7',
      badgeLabel: 'Bot 24/7 activo',
      shortBadge: 'Bot 24/7',
      detailLabel: 'Atención automática continua los 7 días de la semana.',
      dateKey,
    };
  }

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

  const isWithinSchedule = dayActive && hourActive;
  const modeLabel = schedule.mode === '24_6' ? 'Bot 24/6' : 'Bot Programado';
  const restDays = [0, 1, 2, 3, 4, 5, 6]
    .filter((d) => !activeDays.includes(d))
    .map((d) => WEEKDAY_NAMES_SHORT[d])
    .join(', ');

  if (!isWithinSchedule) {
    return {
      isBotEnabled: true,
      isWithinSchedule: false,
      mode: schedule.mode,
      badgeLabel: `${modeLabel} · En descanso`,
      shortBadge: 'En descanso',
      detailLabel: !dayActive
        ? `Hoy (${WEEKDAY_NAMES_SHORT[dayIndex]}) es día de descanso configurado.`
        : `Fuera del horario configurado (${schedule.startTime} - ${schedule.endTime}).`,
      dateKey,
    };
  }

  return {
    isBotEnabled: true,
    isWithinSchedule: true,
    mode: schedule.mode,
    badgeLabel: `${modeLabel} activo`,
    shortBadge: modeLabel,
    detailLabel: restDays
      ? `Activo hoy · Descanso: ${restDays}${schedule.restrictHours ? ` (${schedule.startTime}-${schedule.endTime})` : ''}`
      : `Activo según horario (${schedule.startTime}-${schedule.endTime})`,
    dateKey,
  };
}

export type AutoReplyTurnDecision =
  | { action: 'bot_flow' }
  | { action: 'away_reply'; replyText: string; stampIso: string }
  | { action: 'skip'; reason: string };

export function evaluateAutoReplyTurn(params: {
  config: WhatsAppModuleConfig;
  conversation: WhatsAppConversation;
  brandName: string;
  now?: Date;
}): AutoReplyTurnDecision {
  const { config, conversation, brandName, now = new Date() } = params;
  const status = getScheduleStatus(config, now);
  if (!status.isBotEnabled) {
    return { action: 'skip', reason: 'auto_reply_disabled' };
  }
  if (status.isWithinSchedule) {
    return { action: 'bot_flow' };
  }

  const schedule = {
    ...createDefaultAutoReplySchedule(),
    ...(config.autoReplySchedule || {}),
  };

  if (schedule.offHoursBehavior === 'silent') {
    return { action: 'skip', reason: 'off_hours_silent' };
  }

  if (schedule.offHoursBehavior === 'away_once_per_day' && conversation.lastOffHoursReplyAt) {
    const prevDate = new Date(conversation.lastOffHoursReplyAt);
    if (!Number.isNaN(prevDate.getTime())) {
      const prevParts = getZonedDateParts(prevDate, schedule.timezone);
      if (prevParts.dateKey === status.dateKey) {
        return { action: 'skip', reason: 'away_already_sent_today' };
      }
    }
  }

  const storeUrl =
    config.storefrontBaseUrl || (typeof window !== 'undefined' ? window.location.origin : 'https://tu-tienda.com');
  const replyText = interpolateTemplateText(
    schedule.offHoursMessage || createDefaultAutoReplySchedule().offHoursMessage,
    {
      marca: brandName,
      link_tienda: storeUrl,
      cliente: conversation.customerName || 'cliente',
    }
  );

  return {
    action: 'away_reply',
    replyText,
    stampIso: now.toISOString(),
  };
}

export interface LocalBotTurnResult {
  replyText: string;
  interactiveType: WhatsAppInteractionType;
  buttons: WhatsAppInteractiveButton[];
  headerText?: string;
  footerText?: string;
  listButtonText?: string;
  ctaLabel?: string;
  ctaUrl?: string;
  carouselCards?: WhatsAppFlowNode['carouselCards'];
  flowMeta?: WhatsAppFlowNode['flowMeta'];
  callMeta?: WhatsAppFlowNode['callMeta'];
  productMeta?: WhatsAppFlowNode['productMeta'];
  catalogMeta?: WhatsAppFlowNode['catalogMeta'];
  location?: WhatsAppMessageLocation;
  contactCard?: WhatsAppFlowNode['contactCard'];
  updatedConversation: WhatsAppConversation;
  createdOrderPayload?: {
    branchId: string;
    customerName: string;
    customerPhone: string;
    deliveryAddress: string;
    cart: WhatsAppConversation['cart'];
  };
}

/**
 * Simulador fiel al motor de servidor para probar flujos en vivo dentro del ERP
 * (tanto Modo Pedido Completo en WhatsApp como Modo Link a Tienda Online).
 */
export function runLocalChatbotTurn(params: {
  config: WhatsAppModuleConfig;
  conversation: WhatsAppConversation;
  userText: string;
  buttonId?: string;
  brandName: string;
  branches: Array<{ id: string; name: string; address?: string }>;
  products: Product[];
  orders: Order[];
}): LocalBotTurnResult {
  const { config, userText, buttonId, brandName, branches, products, orders } = params;
  const conv: WhatsAppConversation = {
    ...params.conversation,
    cart: [...(params.conversation.cart || [])],
    messages: [...(params.conversation.messages || [])],
  };

  const lower = userText.trim().toLowerCase();
  const storeUrl = config.storefrontBaseUrl || (typeof window !== 'undefined' ? window.location.origin : 'https://tu-tienda.com');
  const activeNodes = config.flowNodes.filter((n) => n.enabled);
  const renderText = (raw: string) =>
    interpolateTemplateText(raw, {
      marca: brandName,
      link_tienda: storeUrl,
      cliente: conv.customerName,
    });

  // 1. Selección de sucursal en modo centralizado
  if (buttonId?.startsWith('branch:')) {
    const selectedId = buttonId.slice('branch:'.length);
    const branch = branches.find((b) => b.id === selectedId);
    conv.branchId = selectedId;
    return {
      replyText: `Perfecto, te atenderemos desde *${branch?.name || selectedId}*. ¿Cómo deseas continuar?`,
      interactiveType: 'buttons',
      buttons: [
        {
          id: config.salesMode === 'in_chat_order' ? 'node:order_catalog' : 'node:store_link',
          label: config.salesMode === 'in_chat_order' ? 'Pedir por WhatsApp' : 'Ir a Tienda Online',
        },
        { id: 'node:order_status', label: 'Seguir mi pedido' },
        { id: 'node:handoff', label: 'Hablar con asesor' },
      ],
      updatedConversation: conv,
    };
  }

  // 2. Carrito en chat (Modo Pedido Completo en WhatsApp)
  if (buttonId?.startsWith('add_prod:')) {
    const prodId = buttonId.slice('add_prod:'.length);
    const prod = products.find((p) => p.id === prodId);
    if (prod) {
      const unitPrice = prod.hasSizes && prod.sizes.length > 0 ? prod.sizes[0].price : prod.basePrice;
      const existing = conv.cart.find((c) => c.productId === prod.id);
      if (existing) existing.quantity += 1;
      else conv.cart.push({ productId: prod.id, productName: prod.name, unitPrice, quantity: 1 });

      const total = conv.cart.reduce((sum, i) => sum + i.unitPrice * i.quantity, 0);
      const summary = conv.cart
        .map((i) => `• ${i.quantity}x ${i.productName} (S/ ${(i.unitPrice * i.quantity).toFixed(2)})`)
        .join('\n');

      return {
        replyText: `Agregado *${prod.name}*.\n\n*Tu pedido actual:*\n${summary}\n\n*Subtotal:* S/ ${total.toFixed(2)}`,
        interactiveType: 'buttons',
        buttons: [
          { id: 'action:confirm_cart', label: 'Confirmar pedido' },
          { id: 'node:order_catalog', label: 'Agregar otro' },
          { id: 'action:clear_cart', label: 'Vaciar carrito' },
        ],
        updatedConversation: conv,
      };
    }
  }

  if (buttonId === 'action:clear_cart') {
    conv.cart = [];
    conv.pendingStep = null;
    return {
      replyText: 'Listo, tu carrito fue vaciado. ¿Qué deseas hacer ahora?',
      interactiveType: 'buttons',
      buttons: [
        { id: 'node:order_catalog', label: 'Ver catálogo' },
        { id: 'node:welcome', label: 'Menú principal' },
      ],
      updatedConversation: conv,
    };
  }

  if (buttonId === 'action:confirm_cart') {
    conv.pendingStep = 'awaiting_address';
    return {
      replyText:
        '¡Genial! Escríbeme tu *dirección exacta y referencia* para el delivery (o escribe *"Recojo en tienda"*).',
      interactiveType: 'text',
      buttons: [],
      updatedConversation: conv,
    };
  }

  if (conv.pendingStep === 'awaiting_address' && userText.trim()) {
    const cartCopy = [...conv.cart];
    const total = cartCopy.reduce((sum, i) => sum + i.unitPrice * i.quantity, 0);
    const summary = cartCopy.map((i) => `• ${i.quantity}x ${i.productName}`).join('\n');
    conv.pendingStep = null;
    conv.cart = [];
    return {
      replyText: `¡Pedido confirmado!\n\n${summary}\n*Entrega:* ${userText.trim()}\n*Total:* S/ ${total.toFixed(2)}\n\nYa enviamos tu comanda al ERP. Te avisaremos automáticamente cuando entre a cocina, horno y delivery.`,
      interactiveType: 'buttons',
      buttons: [
        { id: 'node:order_status', label: 'Ver estado' },
        { id: 'node:welcome', label: 'Menú principal' },
      ],
      updatedConversation: conv,
      createdOrderPayload: {
        branchId: conv.branchId || branches[0]?.id || 'branch-1',
        customerName: conv.customerName,
        customerPhone: conv.customerPhone,
        deliveryAddress: userText.trim(),
        cart: cartCopy,
      },
    };
  }

  // 3. Seguimiento de pedido por número
  if (conv.pendingStep === 'awaiting_order_lookup' || /^#?\d{3,6}$/.test(lower)) {
    conv.pendingStep = null;
    const digits = lower.replace(/\D/g, '');
    const match = orders.find((o) => {
      const oDigits = o.orderNumber.replace(/\D/g, '');
      return (digits && oDigits.endsWith(digits)) || normalizeWhatsAppPhone(o.customerPhone) === normalizeWhatsAppPhone(conv.customerPhone);
    });
    if (match) {
      return {
        replyText: `Pedido *${match.orderNumber}* encontrado.\nEstado actual: *${match.status.replace(/_/g, ' ').toUpperCase()}*\nTotal: S/ ${match.total.toFixed(2)}`,
        interactiveType: 'buttons',
        buttons: [
          { id: 'node:welcome', label: 'Menú principal' },
          { id: 'node:handoff', label: 'Hablar con asesor' },
        ],
        updatedConversation: conv,
      };
    }
    return {
      replyText:
        'No encontré un pedido con ese código. Verifica el número (ej. 1021) o selecciona *Hablar con asesor*.',
      interactiveType: 'buttons',
      buttons: [
        { id: 'node:handoff', label: 'Hablar con asesor' },
        { id: 'node:welcome', label: 'Menú principal' },
      ],
      updatedConversation: conv,
    };
  }

  // 4. Búsqueda de nodo destino
  const welcomeNode = activeNodes.find((n) => n.type === 'welcome') || activeNodes[0];
  const welcomeTriggerMode = welcomeNode?.triggerMode || 'keywords';
  const hasRecentBotReply = conv.messages.some(
    (m) => m.sender === 'bot' && Date.now() - Date.parse(m.timestamp) < 24 * 60 * 60 * 1000
  );

  const normalizeKwText = (s: string) =>
    String(s || '')
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-z0-9\s]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();

  const matchesWholeWord = (text: string, kw: string) => {
    const nt = normalizeKwText(text);
    const nk = normalizeKwText(kw);
    if (!nt || !nk) return false;
    const escaped = nk.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    return new RegExp(`(?:^|\\s)${escaped}(?:$|\\s)`, 'i').test(nt);
  };

  const rawText = String(userText || '').trim();
  const normIncoming = normalizeKwText(rawText);
  const incomingWords = normIncoming ? normIncoming.split(' ').filter(Boolean) : [];
  const isComplexInquiry =
    incomingWords.length >= 6 ||
    (/[?¿]/.test(rawText) && incomingWords.length >= 3) ||
    (/\d/.test(rawText) && incomingWords.length >= 3);

  let targetNode: WhatsAppFlowNode | undefined;
  const forceWelcome = buttonId === 'action:force_welcome';
  if (forceWelcome) {
    targetNode = welcomeNode;
  } else if (buttonId?.startsWith('node:')) {
    const id = buttonId.slice('node:'.length);
    targetNode = activeNodes.find((n) => n.id === id || n.type === id);
  }
  if (!targetNode && !buttonId && isComplexInquiry && hasRecentBotReply) {
    const handoffNode = activeNodes.find((n) => n.type === 'handoff');
    conv.controlMode = 'human';
    conv.pausedUntil = new Date(Date.now() + (config.humanHandoffMinutes || 30) * 60_000).toISOString();
    return {
      replyText:
        handoffNode?.messageBody ||
        '¡Gracias por escribirnos! Un asesor revisará tu consulta y te responderá en breve por este mismo chat. 🙌',
      interactiveType: 'text',
      buttons: [],
      updatedConversation: conv,
    };
  }
  if (!targetNode && lower && !isComplexInquiry) {
    const nonWelcomeNodes = activeNodes.filter((n) => !welcomeNode || n.id !== welcomeNode.id);
    targetNode =
      nonWelcomeNodes.find((n) => n.triggerKeywords.some((kw) => kw && matchesWholeWord(rawText, kw))) ||
      (welcomeNode && welcomeNode.triggerKeywords.some((kw) => kw && matchesWholeWord(rawText, kw))
        ? welcomeNode
        : undefined);
  }
  if (!targetNode && !buttonId && welcomeNode) {
    if (welcomeTriggerMode === 'first_message' && !hasRecentBotReply) {
      targetNode = welcomeNode;
    } else if (welcomeTriggerMode === 'any_message' && !isComplexInquiry) {
      targetNode = welcomeNode;
    }
  }
  if (!targetNode) {
    if (config.numberMode === 'centralized' && branches.length > 1 && !conv.branchId) {
      return {
        replyText: `¡Hola! Bienvenido a *${brandName}*. Elige la *sucursal* desde donde deseas pedir:`,
        interactiveType: 'list',
        buttons: branches.slice(0, 10).map((b) => ({
          id: `branch:${b.id}`,
          label: b.name,
          description: b.address || 'Sucursal activa',
        })),
        updatedConversation: conv,
      };
    }
    targetNode = welcomeNode;
  }

  // Condicional inteligente en simulador: si el cliente tiene pedido pagado activo, mostrar estado en lugar de reiniciar flujo
  const shouldDetectActivePaidOrder = welcomeNode?.detectActivePaidOrder !== false;
  if (
    shouldDetectActivePaidOrder &&
    !forceWelcome &&
    !buttonId &&
    targetNode &&
    welcomeNode &&
    targetNode.id === welcomeNode.id
  ) {
    const cleanPhone = conv.customerPhone.replace(/\D/g, '').slice(-9);
    const linked = String(conv.linkedOrderNumber || '').replace(/^#+/, '');
    const activePaidOrders = orders.filter((o) => {
      const st = String(o.status || '').toLowerCase();
      if (['entregado', 'cancelado'].includes(st)) return false;
      const ps = String(o.paymentStatus || '').toLowerCase();
      const isPaid =
        ['pagado', 'paid', 'confirmado', 'approved'].includes(ps) ||
        (['recibido', 'en_cocina', 'en_horno', 'listo', 'en_ruta'].includes(st) && ps !== 'pendiente');
      if (!isPaid) return false;
      const oPhone = String(o.customerPhone || '').replace(/\D/g, '').slice(-9);
      const oNum = String(o.orderNumber || '').replace(/^#+/, '');
      if (linked && oNum && oNum === linked) return true;
      if (cleanPhone.length >= 7 && oPhone === cleanPhone) return true;
      return false;
    });
    if (activePaidOrders.length > 0) {
      conv.currentNodeId = 'order_status';
      conv.pendingStep = null;
      const statusText = activePaidOrders
        .slice(0, 2)
        .map((o) => `• *#${o.orderNumber}* — ${String(o.status || 'recibido').replace(/_/g, ' ').toUpperCase()}\n  💰 Total: S/ ${Number(o.total || 0).toFixed(2)}`)
        .join('\n\n');
      return {
        replyText: `👋 ¡Hola *${conv.customerName}*! Detectamos que ya tienes un *pedido activo* en curso:\n\n${statusText}\n\nTe avisaremos por aquí en cada avance. ¿Qué deseas hacer?`,
        interactiveType: 'buttons',
        buttons: [
          { id: 'node:order_status', label: '🔄 Actualizar estado' },
          { id: 'action:force_welcome', label: '🍕 Hacer otro pedido' },
          { id: 'node:handoff', label: 'Hablar con asesor' },
        ],
        updatedConversation: conv,
      };
    }
  }

  if (!targetNode) {
    return {
      replyText: `¡Hola! Gracias por escribir a *${brandName}*. Haz tu pedido en ${storeUrl}`,
      interactiveType: 'text',
      buttons: [],
      updatedConversation: conv,
    };
  }

  conv.currentNodeId = targetNode.id;

  if (targetNode.type === 'handoff') {
    conv.controlMode = 'human';
    conv.pausedUntil = new Date(Date.now() + (config.humanHandoffMinutes || 30) * 60_000).toISOString();
    return {
      replyText: renderText(targetNode.messageBody),
      interactiveType: 'text',
      buttons: [],
      updatedConversation: conv,
    };
  }

  if (targetNode.type === 'order_status') {
    conv.pendingStep = 'awaiting_order_lookup';
    return {
      replyText: renderText(targetNode.messageBody),
      interactiveType: 'text',
      buttons: [],
      updatedConversation: conv,
    };
  }

  if (targetNode.type === 'order_catalog') {
    if (config.salesMode === 'storefront_link') {
      return {
        replyText: `Puedes ver nuestra carta completa con fotos y pagar al instante en nuestra tienda online:\n${storeUrl}`,
        interactiveType: 'buttons',
        buttons: [
          { id: 'node:order_status', label: 'Seguir mi pedido' },
          { id: 'node:faq', label: 'Horarios y sedes' },
          { id: 'node:handoff', label: 'Hablar con asesor' },
        ],
        updatedConversation: conv,
      };
    }
    const available = products.filter((p) => p.isAvailable).slice(0, 8);
    return {
      replyText: renderText(targetNode.messageBody),
      interactiveType: 'list',
      buttons: available.map((p) => {
        const price = p.hasSizes && p.sizes.length > 0 ? p.sizes[0].price : p.basePrice;
        return {
          id: `add_prod:${p.id}`,
          label: p.name,
          description: `S/ ${price.toFixed(2)}`,
        };
      }),
      updatedConversation: conv,
    };
  }

  const effectiveInteractionType: WhatsAppInteractionType =
    targetNode.type === 'cta_url' ||
    (targetNode.interactionType === 'text' && Boolean(targetNode.ctaUrl && targetNode.ctaUrl.trim()))
      ? 'cta_url'
      : targetNode.interactionType;

  return {
    replyText: renderText(targetNode.messageBody),
    interactiveType: effectiveInteractionType,
    headerText: targetNode.headerText,
    footerText: targetNode.footerText,
    listButtonText: targetNode.listButtonText,
    ctaLabel: targetNode.ctaLabel,
    ctaUrl: targetNode.ctaUrl ? renderText(targetNode.ctaUrl) : undefined,
    carouselCards: targetNode.carouselCards?.map((c) => ({ ...c, url: renderText(c.url) })),
    flowMeta: targetNode.flowMeta,
    callMeta: targetNode.callMeta,
    productMeta: targetNode.productMeta,
    catalogMeta: targetNode.catalogMeta,
    location:
      effectiveInteractionType === 'location' &&
      targetNode.locationMode !== 'request' &&
      Number.isFinite(Number(targetNode.locationLat)) &&
      Number.isFinite(Number(targetNode.locationLng))
        ? {
            lat: Number(targetNode.locationLat),
            lng: Number(targetNode.locationLng),
            name: targetNode.locationName,
            address: targetNode.locationAddress,
          }
        : undefined,
    contactCard: targetNode.contactCard,
    buttons:
      effectiveInteractionType === 'buttons' || effectiveInteractionType === 'list'
        ? targetNode.options.map((o) => ({
            id: `node:${o.nextNodeId}`,
            label: o.label,
            description: o.description,
          }))
        : [],
    updatedConversation: conv,
  };
}

// ============================================================================
// VERIFICACIÓN OTP POR WHATSAPP (REGISTRO DE CLIENTES)
// ============================================================================

function resolvePublicOtpBaseUrl(): string {
  try {
    const raw = localStorage.getItem(WHATSAPP_CONFIG_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<WhatsAppModuleConfig>;
      if (parsed.realtimeServerUrl && parsed.realtimeServerUrl.trim()) {
        return parsed.realtimeServerUrl.trim();
      }
    }
  } catch {
    // ignore
  }
  return '/realtime';
}

export interface WhatsAppOtpStatusResponse {
  ok: boolean;
  enabled: boolean;
  configured: boolean;
  provider?: string;
  expiryMinutes: number;
  resendCooldownSeconds: number;
}

export async function fetchWhatsAppOtpStatus(
  branchId?: string
): Promise<WhatsAppOtpStatusResponse> {
  const qs = branchId ? `?branchId=${encodeURIComponent(branchId)}` : '';
  const endpoint = buildWhatsAppEndpoint(resolvePublicOtpBaseUrl(), `/api/whatsapp/otp/status${qs}`);
  try {
    const resp = await fetch(endpoint, {
      method: 'GET',
      cache: 'no-store',
      signal: AbortSignal.timeout(8000),
    });
    if (!(resp.headers.get('content-type') || '').includes('json')) {
      return { ok: false, enabled: false, configured: false, expiryMinutes: 5, resendCooldownSeconds: 60 };
    }
    const data = await resp.json().catch(() => null);
    if (!resp.ok || !data?.ok) {
      return { ok: false, enabled: false, configured: false, expiryMinutes: 5, resendCooldownSeconds: 60 };
    }
    return {
      ok: true,
      enabled: Boolean(data.enabled),
      configured: Boolean(data.configured),
      provider: typeof data.provider === 'string' ? data.provider : undefined,
      expiryMinutes: Number(data.expiryMinutes) || 5,
      resendCooldownSeconds: Number(data.resendCooldownSeconds) || 60,
    };
  } catch {
    return { ok: false, enabled: false, configured: false, expiryMinutes: 5, resendCooldownSeconds: 60 };
  }
}

export interface WhatsAppOtpRequestResult {
  ok: boolean;
  expiresInSeconds?: number;
  resendAfterSeconds?: number;
  maskedPhone?: string;
  retryAfterSeconds?: number;
  error?: string;
}

export async function requestWhatsAppOtp(params: {
  phone: string;
  branchId?: string;
  brandName?: string;
}): Promise<WhatsAppOtpRequestResult> {
  const endpoint = buildWhatsAppEndpoint(resolvePublicOtpBaseUrl(), '/api/whatsapp/otp/request');
  try {
    const resp = await fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      signal: AbortSignal.timeout(15000),
      body: JSON.stringify({
        phone: params.phone,
        branchId: params.branchId,
        brandName: params.brandName,
      }),
    });
    const data = await resp.json().catch(() => ({}));
    if (!resp.ok || !data?.ok) {
      return {
        ok: false,
        retryAfterSeconds: typeof data?.retryAfterSeconds === 'number' ? data.retryAfterSeconds : undefined,
        error: data?.error || `No se pudo enviar el código OTP (HTTP ${resp.status}).`,
      };
    }
    return {
      ok: true,
      expiresInSeconds: Number(data.expiresInSeconds) || 300,
      resendAfterSeconds: Number(data.resendAfterSeconds) || 60,
      maskedPhone: typeof data.maskedPhone === 'string' ? data.maskedPhone : undefined,
    };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'No se pudo conectar con el servidor de WhatsApp.',
    };
  }
}

export interface WhatsAppOtpVerifyResult {
  ok: boolean;
  verificationToken?: string;
  phone?: string;
  remainingAttempts?: number;
  error?: string;
}

export async function verifyWhatsAppOtp(params: {
  phone: string;
  code: string;
}): Promise<WhatsAppOtpVerifyResult> {
  const endpoint = buildWhatsAppEndpoint(resolvePublicOtpBaseUrl(), '/api/whatsapp/otp/verify');
  try {
    const resp = await fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      signal: AbortSignal.timeout(12000),
      body: JSON.stringify({
        phone: params.phone,
        code: params.code.replace(/\D/g, ''),
      }),
    });
    const data = await resp.json().catch(() => ({}));
    if (!resp.ok || !data?.ok) {
      return {
        ok: false,
        remainingAttempts: typeof data?.remainingAttempts === 'number' ? data.remainingAttempts : undefined,
        error: data?.error || 'Código incorrecto o expirado.',
      };
    }
    return {
      ok: true,
      verificationToken: typeof data.verificationToken === 'string' ? data.verificationToken : undefined,
      phone: typeof data.phone === 'string' ? data.phone : undefined,
    };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'No se pudo verificar el código OTP.',
    };
  }
}
