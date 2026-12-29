import { OrderStatus } from './catalog';

export type WhatsAppNumberMode = 'centralized' | 'per_branch';
export type WhatsAppSalesMode = 'in_chat_order' | 'storefront_link';
export type WhatsAppOrderMode = 'conversational' | 'carta_only';

export type WhatsAppInteractionType =
  | 'text'
  | 'buttons'
  | 'list'
  | 'cta_url'
  | 'flow'
  | 'location'
  | 'contacts'
  | 'call'
  | 'product'
  | 'catalog'
  | 'carousel'
  | 'request_contact_info';

export type WhatsAppScheduleMode = '24_7' | '24_6' | 'custom';
export type WhatsAppOffHoursBehavior = 'away_once_per_day' | 'away_always' | 'silent';

export interface WhatsAppAutoReplySchedule {
  mode: WhatsAppScheduleMode;
  /** Días de la semana activos (0 = Domingo, 1 = Lunes ... 6 = Sábado) */
  activeDays: number[];
  /** Si es true, restringe además la franja horaria diaria (startTime - endTime) */
  restrictHours: boolean;
  startTime: string;
  endTime: string;
  timezone: string;
  offHoursBehavior: WhatsAppOffHoursBehavior;
  offHoursMessage: string;
}

export type OmnichannelType = 'whatsapp' | 'facebook' | 'instagram';

export type WhatsAppFlowNodeType =
  | 'welcome'
  | 'branch_select'
  | 'menu'
  | 'order_catalog'
  | 'order_status'
  | 'store_link'
  | 'faq'
  | 'handoff'
  | 'ai_agent'
  | 'send_location'
  | 'request_location'
  | 'send_media'
  | 'cta_url'
  | 'custom';

export type WhatsAppKnowledgeCategory =
  | 'politicas'
  | 'faq'
  | 'promociones'
  | 'alergenos'
  | 'otro';

export interface WhatsAppKnowledgeEntry {
  id: string;
  category: WhatsAppKnowledgeCategory;
  title: string;
  content: string;
  enabled: boolean;
}

export type WhatsAppAiTone = 'cercano' | 'profesional' | 'juvenil';

export type WhatsAppAiGoalType =
  | 'share_store_link'
  | 'take_order'
  | 'capture_lead'
  | 'track_order'
  | 'handoff_vip';

export interface WhatsAppAiGoal {
  id: string;
  type: WhatsAppAiGoalType;
  label: string;
  instruction: string;
  enabled: boolean;
}

export interface WhatsAppAiTrainingExample {
  id: string;
  userMessage: string;
  idealReply: string;
}

export type WhatsAppAiUnknownPolicy = 'ask_clarify' | 'handoff_human' | 'share_store_link';

export type WhatsAppAiCoachProposalType =
  | 'add_guardrail'
  | 'add_knowledge'
  | 'add_example'
  | 'update_custom_instructions'
  | 'update_tone';

export interface WhatsAppAiCoachProposal {
  id: string;
  type: WhatsAppAiCoachProposalType;
  summary: string;
  /** Para add_guardrail */
  guardrailText?: string;
  /** Para add_knowledge */
  knowledgeCategory?: WhatsAppKnowledgeCategory;
  knowledgeTitle?: string;
  knowledgeContent?: string;
  /** Para add_example */
  userMessage?: string;
  idealReply?: string;
  /** Para update_custom_instructions */
  instructionsAppend?: string;
  /** Para update_tone */
  tone?: WhatsAppAiTone;
}

export interface WhatsAppAiCoachMessage {
  id: string;
  role: 'trainer' | 'coach';
  text: string;
  timestamp: string;
  proposals?: WhatsAppAiCoachProposal[];
  appliedProposalIds?: string[];
  isError?: boolean;
  retryPrompt?: string;
}

export interface WhatsAppInboxKeywordInsight {
  word: string;
  count: number;
  sampleMessages: string[];
}

export interface WhatsAppInboxPhraseInsight {
  text: string;
  count: number;
  needsReply: boolean;
  lastSeenAt: string;
}

export interface WhatsAppInboxTrainingInsights {
  totalConversations: number;
  totalCustomerMessages: number;
  topWords: WhatsAppInboxKeywordInsight[];
  commonPhrases: WhatsAppInboxPhraseInsight[];
  generatedAt: string;
}

export interface WhatsAppCompanyProfile {
  brandName: string;
  slogan?: string;
  businessVertical?: string;
  legalName?: string;
  taxId?: string;
  address?: string;
  phone?: string;
  email?: string;
  currency?: string;
  socialLinks?: {
    facebook?: string;
    instagram?: string;
    tiktok?: string;
    whatsapp?: string;
    youtube?: string;
  };
  paymentMethods?: {
    culqiEnabled?: boolean;
    walletsEnabled?: boolean;
    bankTransferEnabled?: boolean;
    cashEnabled?: boolean;
  };
  wallets?: Array<{
    provider: string;
    holderName: string;
    phone: string;
    branchId?: string;
  }>;
  bankAccounts?: Array<{
    bankName: string;
    accountType: string;
    accountNumber: string;
    cci?: string;
    currency: string;
    holderName?: string;
  }>;
  deliveryTariff?: {
    enabled: boolean;
    baseFallbackFeeSoles: number;
    extraPerKmSoles: number;
    maxFeeSoles?: number;
    freeDeliveryMinSubtotal?: number;
    brackets?: Array<{ minKm: number; maxKm: number; feeSoles: number }>;
  };
  orderWorkflowLabels?: {
    stage1Label?: string;
    stage2Label?: string;
    readyLabel?: string;
    warningMinutes?: number;
    lateMinutes?: number;
  };
}

export interface WhatsAppAiAgentConfig {
  enabled: boolean;
  /** Si es true, la IA responde automáticamente cuando el cliente escribe algo que no coincide con un botón o palabra clave de flujo */
  fallbackWhenNoFlowMatch: boolean;
  botPersonaName: string;
  tone: WhatsAppAiTone;
  customInstructions: string;
  /** Modo estricto anti-alucinación (temperatura baja 0.18 + verificación obligatoria de catálogo/KB) */
  strictAntiHallucination?: boolean;
  /** Política cuando la IA no encuentra un dato en la Base de Conocimiento ni en el catálogo */
  unknownFallbackPolicy?: WhatsAppAiUnknownPolicy;
  /** Guardrails / Reglas de lo que la IA NUNCA debe hacer (modelo ManyChat) */
  guardrails?: string[];
  /** Metas priorizadas de la IA (modelo ManyChat AI Goals) */
  aiGoals?: WhatsAppAiGoal[];
  /** Ejemplos reales de conversación (Few-Shot) para tono natural humano */
  trainingExamples?: WhatsAppAiTrainingExample[];
  /** Historial persistente del Chat Entrenador (Modo Coach) */
  coachHistory?: WhatsAppAiCoachMessage[];
  allowOrderCreation: boolean;
  allowOrderTracking: boolean;
  allowUpselling: boolean;
  enableVoiceNotes: boolean;
  enablePaymentVoucherVision: boolean;
  autoHandoffOnComplaint: boolean;
  maxHistoryTurns: number;
  /** Ventana de agrupación de ráfagas en ms (por defecto 4500ms) */
  debounceMs?: number;
  /** Activa el filtro anti-parafraseo en salida (por defecto true) */
  antiParaphraseEnabled?: boolean;
  /** Cooldown en segundos para evitar reenvíos repetidos del mismo botón cta_url (por defecto 180s) */
  ctaCooldownSeconds?: number;
  /** Horas tras las cuales un carrito inactivo se considera antiguo (por defecto 6h) */
  staleCartHours?: number;
  /** Activa el enrutamiento multi-agente especialista por intención (por defecto true) */
  multiAgentRoutingEnabled?: boolean;
  knowledgeBase: WhatsAppKnowledgeEntry[];
}

export type WhatsAppAiSpecialistId =
  | 'sales'
  | 'tracking'
  | 'billing'
  | 'account'
  | 'support'
  | 'general';

export interface WhatsAppAiMeta {
  specialist: WhatsAppAiSpecialistId;
  specialistLabel: string;
  detectedIntent: string;
  confidence: number;
  toolsCount?: number;
  lastToolTraces?: WhatsAppAiToolTrace[];
  updatedAt: string;
}

export interface WhatsAppFlowSession {
  flowId: string;
  flowName?: string;
  stepId: string;
  stepTitle?: string;
  waitingFor?: 'button' | 'input' | 'location' | 'delay';
  expectedType?: 'text' | 'phone' | 'email' | 'dni' | 'ruc' | 'location';
  variables?: Record<string, string>;
  startedAt: string;
  expiresAt: string;
}

export interface AgentFlowMetrics {
  flowId: string;
  launches: number;
  activeSessions: number;
  completions: number;
  conversions: number;
  handoffs: number;
  lastTriggeredAt?: string;
}

export interface WhatsAppAiToolTrace {
  tool: string;
  args: Record<string, unknown>;
  resultSummary: string;
}

export interface WhatsAppAiInteractiveReply {
  interactiveType: 'buttons' | 'list' | 'cta_url';
  options: Array<{ id: string; label: string; description?: string }>;
  headerText?: string;
  footerText?: string;
  listButtonText?: string;
  ctaLabel?: string;
  ctaUrl?: string;
}

export type WhatsAppApiProvider = 'meta_cloud' | '360dialog' | 'octuvia';

export type OctuviaConnectLinkStatus =
  | 'pending'
  | 'completed'
  | 'cancelled'
  | 'failed'
  | 'expired';

export interface OctuviaConnectLinkRecord {
  id: string;
  url: string;
  status: OctuviaConnectLinkStatus;
  onboarding: 'cloud_api' | 'business_app';
  reference?: string;
  accountId?: string | null;
  errorCode?: string | null;
  expiresAt?: string;
  completedAt?: string | null;
}

export interface OctuviaAccountSummary {
  id: string;
  name: string;
  platform: string;
  status: string;
  phoneNumber?: string;
  wabaId?: string;
  phoneNumberId?: string;
  qualityRating?: string;
}

export interface OctuviaTemplateItem {
  id: string;
  name: string;
  language: string;
  category: 'UTILITY' | 'MARKETING' | 'AUTHENTICATION' | string;
  status: 'APPROVED' | 'PENDING' | 'REJECTED' | string;
  qualityScore?: string;
  rejectionReason?: string;
  bodyText?: string;
  updatedAt?: string;
}

export interface WhatsAppMetaCredentials {
  enabled: boolean;
  provider?: WhatsAppApiProvider;
  d360ApiKey?: string;
  octuviaApiKey?: string;
  octuviaAccountId?: string;
  octuviaWebhookSecret?: string;
  octuviaWebhookEndpointId?: string;
  phoneNumberId: string;
  wabaId: string;
  accessToken: string;
  verifyToken: string;
  appSecret: string;
  displayPhoneNumber: string;
  apiVersion: string;
  webhookUrl: string;
}

export type SocialChannelProvider = 'octuvia' | 'meta_direct';

export interface OctuviaSocialAccountSummary {
  id: string;
  name: string;
  platform: string;
  channel: OmnichannelType;
  status: string;
  username?: string;
  pageId?: string;
  phoneNumber?: string;
}

export interface MetaSocialChannelsConfig {
  facebookEnabled: boolean;
  facebookProvider?: SocialChannelProvider;
  facebookOctuviaAccountId?: string;
  facebookPageId: string;
  facebookPageName: string;
  facebookAccessToken: string;
  instagramEnabled: boolean;
  instagramProvider?: SocialChannelProvider;
  instagramOctuviaAccountId?: string;
  instagramAccountId: string;
  instagramUsername: string;
  instagramAccessToken: string;
  octuviaApiKeyOverride?: string;
}

export interface WhatsAppOrderNotificationRule {
  status: OrderStatus;
  label: string;
  enabled: boolean;
  useMetaTemplate: boolean;
  templateName: string;
  templateLanguage: string;
  bodyText: string;
}

export interface WhatsAppFlowOption {
  id: string;
  label: string;
  description?: string;
  nextNodeId: string;
}

export interface OctuviaWhatsAppProfile {
  about?: string;
  address?: string;
  description?: string;
  email?: string;
  profilePictureUrl?: string;
  vertical?: string;
  websites?: string[];
  timezone?: string;
}

export interface WhatsAppMessageLocation {
  lat: number;
  lng: number;
  name?: string;
  address?: string;
}

export interface WhatsAppContactCard {
  name: string;
  phone?: string;
  organization?: string;
}

export interface WhatsAppCarouselCard {
  id: string;
  imageUrl: string;
  bodyText?: string;
  buttonText: string;
  url: string;
}

export interface WhatsAppFlowMeta {
  flowId: string;
  flowCta: string;
  flowToken?: string;
  flowAction?: 'navigate' | 'data_exchange';
  screen?: string;
  mode?: 'published' | 'draft';
}

export interface WhatsAppCallMeta {
  displayText: string;
  phoneNumber?: string;
}

export interface WhatsAppProductMeta {
  catalogId: string;
  productRetailerId: string;
  productName?: string;
  productPrice?: number;
  productImageUrl?: string;
}

export interface WhatsAppCatalogMeta {
  thumbnailProductRetailerId?: string;
  catalogTitle?: string;
}

export interface OctuviaAttributionMeta {
  sourceType?: string;
  sourceId?: string;
  sourceUrl?: string;
  headline?: string;
  body?: string;
  ctwaClid?: string;
  [key: string]: unknown;
}

export type WhatsAppTriggerMode = 'keywords' | 'first_message' | 'any_message';

export interface WhatsAppFlowNode {
  id: string;
  title: string;
  type: WhatsAppFlowNodeType;
  enabled: boolean;
  triggerMode?: WhatsAppTriggerMode;
  /** Si es true (por defecto), cuando el cliente ya tiene un pedido pagado activo, muestra el estado del pedido en lugar de reiniciar el flujo */
  detectActivePaidOrder?: boolean;
  /** Si es true (por defecto), cuando un cliente escribe con @usuario (BSUID sin número), solicita su celular con el botón nativo de WhatsApp antes de iniciar el flujo */
  requestContactPhoneForBsuid?: boolean;
  /** Texto personalizado para solicitar el número celular a usuarios con @usuario (BSUID) */
  requestContactMessage?: string;
  triggerKeywords: string[];
  messageBody: string;
  interactionType: WhatsAppInteractionType;
  options: WhatsAppFlowOption[];
  position?: { x: number; y: number };
  /** Campos enriquecidos para Flujos 2.0 (Octuvia / WhatsApp nativo) */
  headerText?: string;
  footerText?: string;
  listButtonText?: string;
  listSectionTitle?: string;
  mediaUrl?: string;
  mediaType?: 'image' | 'video' | 'document' | 'audio';
  mediaFilename?: string;
  ctaLabel?: string;
  ctaUrl?: string;
  locationMode?: 'send' | 'request';
  locationLat?: number;
  locationLng?: number;
  locationName?: string;
  locationAddress?: string;
  contactCard?: WhatsAppContactCard;
  flowMeta?: WhatsAppFlowMeta;
  callMeta?: WhatsAppCallMeta;
  productMeta?: WhatsAppProductMeta;
  catalogMeta?: WhatsAppCatalogMeta;
  carouselCards?: WhatsAppCarouselCard[];
  autoTag?: string;
  pauseBotMinutes?: number;
  /** Si es true, este paso usa Google Gemini IA para responder de forma inteligente y natural */
  aiAssistEnabled?: boolean;
  /** Tareas secuenciales para pasos con IA activa */
  aiTasks?: string[];
}

export interface WhatsAppOtpConfig {
  enabled: boolean;
  expiryMinutes: number;
  resendCooldownSeconds: number;
  useMetaTemplate: boolean;
  templateName: string;
  templateLanguage: string;
  messageTemplate: string;
}

export interface WhatsAppExcludedPhone {
  id: string;
  phone: string;
  label?: string;
  createdAt?: string;
}

export interface WhatsAppModuleConfig {
  numberMode: WhatsAppNumberMode;
  salesMode: WhatsAppSalesMode;
  /** Modo "Cero Charla / Solo Botón /carta": intercepta intención de pedido sin IA y envía siempre el botón /carta */
  orderMode?: WhatsAppOrderMode;
  /** Mensaje breve fijo enviado junto al botón /carta cuando orderMode === 'carta_only' */
  cartaOnlyMessage?: string;
  /** Etiqueta del botón nativo cta_url hacia /carta (máx. 20 caracteres en Meta API) */
  cartaOnlyButtonLabel?: string;
  /** Si es true (por defecto en carta_only), responde con rechazo amable + botón /carta ante audios o textos largos dictando pedido */
  cartaOnlyRejectAudioOrLongText?: boolean;
  /** Umbral de caracteres para considerar un texto largo de pedido (por defecto 80) */
  cartaOnlyLongTextThreshold?: number;
  /** Lista de números excluidos del bot (equipo interno / repartidores / coordinación) */
  excludedPhones?: WhatsAppExcludedPhone[];
  autoReplyEnabled: boolean;
  autoReplySchedule?: WhatsAppAutoReplySchedule;
  humanHandoffMinutes: number;
  /** Si es true (por defecto), reactiva automáticamente el bot al archivar o cerrar el chat */
  humanAutoReactivateOnClose?: boolean;
  storefrontBaseUrl: string;
  realtimeServerUrl: string;
  centralizedCredentials: WhatsAppMetaCredentials;
  branchCredentials: Record<string, WhatsAppMetaCredentials>;
  metaSocialChannels: MetaSocialChannelsConfig;
  orderNotifications: WhatsAppOrderNotificationRule[];
  flowNodes: WhatsAppFlowNode[];
  aiAgent?: WhatsAppAiAgentConfig;
  otpConfig?: WhatsAppOtpConfig;
  updatedAt: string;
}

export interface WhatsAppInteractiveButton {
  id: string;
  label: string;
  description?: string;
}

export interface WhatsAppMessageReplyRef {
  id: string;
  sender: string;
  text: string;
}

export interface WhatsAppChatMessage {
  id: string;
  sender: 'customer' | 'bot' | 'agent';
  senderName?: string;
  text: string;
  timestamp: string;
  status?: 'sent' | 'delivered' | 'read' | 'failed';
  errorMessage?: string;
  interactiveType?: WhatsAppInteractionType;
  headerText?: string;
  footerText?: string;
  listButtonText?: string;
  buttons?: WhatsAppInteractiveButton[];
  carouselCards?: WhatsAppCarouselCard[];
  flowMeta?: WhatsAppFlowMeta;
  callMeta?: WhatsAppCallMeta;
  productMeta?: WhatsAppProductMeta;
  catalogMeta?: WhatsAppCatalogMeta;
  templateName?: string;
  replyTo?: WhatsAppMessageReplyRef;
  mediaType?: 'image' | 'video' | 'audio' | 'document';
  mediaUrl?: string;
  mediaFilename?: string;
  mediaUnavailable?: boolean;
  isSticker?: boolean;
  location?: WhatsAppMessageLocation;
  contactCard?: WhatsAppContactCard;
  ctaLabel?: string;
  ctaUrl?: string;
  isEdited?: boolean;
  isDeleted?: boolean;
  isForwarded?: boolean;
  isPinned?: boolean;
  reactions?: string[];
}

export interface WhatsAppBotCartSubExtra {
  name: string;
  quantity: number;
  priceDelta: number;
}

export interface WhatsAppBotCartSubOption {
  groupName: string;
  choiceName: string;
  quantity: number;
  priceDelta: number;
  subExtras?: WhatsAppBotCartSubExtra[];
}

export interface WhatsAppBotCartExtra {
  name: string;
  quantity: number;
  unitPrice: number;
}

export interface WhatsAppBotCartItem {
  id?: string;
  productId: string;
  baseProductName?: string;
  productName: string;
  sizeName?: string;
  halfAndHalf?: { first: string; second: string } | null;
  subOptions?: WhatsAppBotCartSubOption[];
  extras?: WhatsAppBotCartExtra[];
  notes?: string;
  unitPrice: number;
  quantity: number;
}

export interface WhatsAppVirtualComanda {
  status: 'building' | 'ready_to_confirm' | 'confirmed';
  deliveryType?: 'delivery' | 'recojo';
  address?: string;
  reference?: string;
  paymentMethod?: 'yape_plin' | 'efectivo' | 'tarjeta' | 'transferencia';
  deliveryFee?: number;
  subtotal?: number;
  total?: number;
  generalNotes?: string;
  updatedAt?: string;
  confirmedOrderNumber?: string;
}

export interface WhatsAppCustomerAccountSummary {
  id: string;
  fullName: string;
  phone: string;
  dni?: string;
  email?: string;
  points?: number;
  registeredViaBot?: boolean;
  createdAt?: string;
}

export interface WhatsAppConversationReminder {
  id: string;
  text: string;
  dueAt: string;
  done?: boolean;
}

export interface WhatsAppAuditEvent {
  id: string;
  timestamp: string;
  actor: string;
  action: string;
}

export interface WhatsAppConversation {
  id: string;
  channel: OmnichannelType;
  customerPhone: string;
  customerName: string;
  branchId: string;
  controlMode: 'bot' | 'human';
  pausedUntil?: string;
  currentNodeId: string;
  pendingStep?: 'awaiting_address' | 'awaiting_payment_method' | 'awaiting_order_lookup' | null;
  cart: WhatsAppBotCartItem[];
  comandaVirtual?: WhatsAppVirtualComanda | null;
  customerAccountId?: string;
  customerAccount?: WhatsAppCustomerAccountSummary | null;
  /** Número celular real compartido por un cliente que inició el chat con @usuario (BSUID) */
  sharedPhone?: string;
  linkedOrderNumber?: string;
  tags: string[];
  assignedUserId?: string;
  isPinned?: boolean;
  isArchived?: boolean;
  isResolved?: boolean;
  isBlocked?: boolean;
  snoozedUntil?: string;
  sentiment?: 'positive' | 'neutral' | 'angry';
  detectedIntent?: string;
  aiMeta?: WhatsAppAiMeta | null;
  flowSession?: WhatsAppFlowSession | null;
  lastHandoffSummary?: string;
  activeViewerName?: string;
  firstResponseMs?: number;
  resolvedAt?: string;
  lastCustomerMessageAt?: string;
  lastOffHoursReplyAt?: string;
  octuviaConversationId?: string;
  windowExpiresAt?: string;
  attribution?: OctuviaAttributionMeta | null;
  savedAddresses?: Array<{ label: string; address: string; reference?: string }>;
  linkedHandles?: { whatsapp?: string; facebook?: string; instagram?: string };
  reminders?: WhatsAppConversationReminder[];
  auditTrail?: WhatsAppAuditEvent[];
  storyReplyPreview?: { imageUrl: string; caption: string };
  publicCommentContext?: { postTitle: string; commentText: string };
  unreadCount: number;
  lastMessageAt: string;
  messages: WhatsAppChatMessage[];
}

export interface InboxOperationsConfig {
  agentStatus: 'available' | 'paused' | 'readonly';
  roundRobinEnabled: boolean;
  signMessagesWithAgentName: boolean;
  chatBackground: 'minimal' | 'whatsapp_pattern';
  nightModeEnabled: boolean;
  nightShiftStart: string;
  nightShiftEnd: string;
  slaAlertThresholdMinutes: number;
  slaAlertMaxWaiting: number;
  autoReactivateBotMinutes: number;
  blockedPhones: string[];
}

export interface InboxTagItem {
  id: string;
  name: string;
  color: string;
}

export interface InboxQuickReply {
  id: string;
  shortcut: string;
  title: string;
  body: string;
  mediaUrl?: string;
}

export interface InboxNoteItem {
  id: string;
  conversationId: string;
  authorName: string;
  content: string;
  color: string;
  createdAt: string;
}

export interface WhatsAppDeliveryLog {
  id: string;
  timestamp: string;
  direction: 'outbound' | 'inbound';
  channelType: 'order_status' | 'chatbot_flow' | 'agent_reply' | 'webhook';
  branchId: string;
  toPhone: string;
  summary: string;
  templateName?: string;
  orderNumber?: string;
  status: 'sent' | 'simulated' | 'failed' | 'received';
  errorMessage?: string;
}
