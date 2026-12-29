export type ThemePreference = 'light' | 'dark' | 'system';
export type TypographyScale = 'compact' | 'standard' | 'comfortable';
export type SystemScaleSize = 'xs' | 'sm' | 'md' | 'lg' | 'xl';
export type ContrastLevel = 'standard' | 'high' | 'ultra';
export type ToastVariant = 'island' | 'card' | 'pill' | 'bordered' | 'minimal';
export type ToastPosition = 'top-center' | 'top-right' | 'bottom-right' | 'bottom-center';
export type StoreToastVariant =
  | 'micro-pill'
  | 'frosted-glass'
  | 'notch-island'
  | 'soft-tint'
  | 'accent-bar'
  | 'outline-mono'
  | 'brand-chip'
  | 'progress-slim';
export type StoreToastPosition =
  | 'top-left'
  | 'top-center'
  | 'top-right'
  | 'bottom-left'
  | 'bottom-center'
  | 'bottom-right';
export type ToastAudioTheme = 'modern' | 'chime' | 'soft' | 'silent';
export type BorderRadiusSize = 'sm' | 'md' | 'lg' | 'full';
export type ModalStyle = 'halo' | 'frost' | 'executive' | 'minimalist';
export type ChatStyle = 'whatsapp' | 'ios' | 'modern' | 'telegram' | 'messenger' | 'slack';
export type CartaStyleId = 'expressive' | 'editorial' | 'vivid';
export type CartaCategoryStyle = 'chips-photo' | 'underline' | 'cards-mini' | 'pills-solid';
export type CartaNoticePopupStyle =
  | 'modern'
  | 'editorial'
  | 'vibrant'
  | 'glass'
  | 'banner-bottom'
  | 'minimal';
export type CartaNoticePopupContentType = 'text' | 'image' | 'both';

export interface CartaNoticePopupConfig {
  /** Activar o desactivar el popup de avisos en /carta */
  enabled: boolean;
  /** Uno de los 6 estilos visuales del popup */
  style: CartaNoticePopupStyle;
  /** Mostrar solo texto, solo imagen o ambos */
  contentType: CartaNoticePopupContentType;
  /** Título principal del aviso */
  title: string;
  /** Texto descriptivo del aviso */
  message: string;
  /** URL o DataURL de la imagen del aviso */
  imageUrl: string;
  /** Texto del botón de acción/cierre */
  ctaLabel: string;
  /** Enlace opcional al pulsar el botón principal */
  ctaUrl?: string;
  /** Si está activo, el cliente lo ve una sola vez por sesión */
  showOncePerSession: boolean;
}

export interface CartaBuilderConfig {
  /** Estilo maestro (preset) seleccionado en el Constructor de Carta */
  preset: CartaStyleId;
  /** Estilo de pantalla inicial (onboarding + cabecera/buscador) */
  welcomeStyle: CartaStyleId;
  /** Estilo de las tarjetas de producto */
  productCardStyle: CartaStyleId;
  /** Estilo del detalle/información del producto (sheet) */
  productDetailStyle: CartaStyleId;
  /** Estilo del checkout (comanda + entrega y pago) */
  checkoutStyle: CartaStyleId;
  /** Estilo visual de las pestañas de categorías */
  categoryStyle: CartaCategoryStyle;
  /** Orden personalizado de los IDs de categorías en /carta */
  categoryOrder: string[];
  /** Mostrar la pestaña "Todos" al inicio de la barra de categorías */
  showAllCategoryTab: boolean;
  /** Popup de avisos configurable en el Constructor de Carta */
  noticePopup?: CartaNoticePopupConfig;
}
export type BranchViewScope = 'branch' | 'consolidated';

export interface WelcomeSlide {
  id: string;
  title: string;
  subtitle: string;
  imageUrl: string;
}

export type SeasonalThemeId =
  | 'christmas'
  | 'new_year'
  | 'valentine'
  | 'mothers_fathers_day'
  | 'kids_family'
  | 'pizza_day'
  | 'football'
  | 'criolla'
  | 'oktoberfest'
  | 'spring'
  | 'summer'
  | 'halloween'
  | 'patriotic';

export type SeasonalIntensity = 'subtle' | 'medium' | 'festive';

export type SeasonalScope = 'storefront' | 'storefront_kiosk' | 'all';

export type SeasonalStyleMode = 'doodle' | 'minimal' | 'classic';

export interface SeasonalThemeConfig {
  enabled: boolean;
  theme: SeasonalThemeId;
  intensity: SeasonalIntensity;
  scope: SeasonalScope;
  showBanner: boolean;
  bannerText?: string;
  styleMode?: SeasonalStyleMode;
  buttonAccent?: boolean;
  // Programación automática por fechas
  scheduleEnabled?: boolean;
  startDate?: string; // YYYY-MM-DDTHH:mm
  endDate?: string;   // YYYY-MM-DDTHH:mm
  // Personalización de colores y badge del cintillo
  bannerBgColor?: string;
  bannerTextColor?: string;
  showBadge?: boolean;
  badgeText?: string;
  badgeBgColor?: string;
  badgeTextColor?: string;
  // Cronómetro / cuenta regresiva
  showCountdown?: boolean;
  countdownEndAt?: string; // YYYY-MM-DDTHH:mm (si vacío usa endDate)
  countdownLabel?: string;
}

export interface StoreSeoConfig {
  // 1. SEO Clásico (Google / Bing)
  metaTitle: string;
  metaDescription: string;
  keywords: string;
  canonicalUrl: string;
  robotsIndex: boolean;
  locale: string;
  googleSiteVerification?: string;
  bingSiteVerification?: string;
  // 2. Buscadores de IA (GEO / ChatGPT / Perplexity / Google AI)
  enableJsonLdSchema: boolean;
  businessTypeSchema: 'Restaurant' | 'FastFoodRestaurant' | 'LocalBusiness';
  cuisineType: string;
  priceRange: string;
  aiBrandSummary: string;
  aiKeyTopics: string;
  allowAiCrawlers: boolean;
  // 3. Open Graph & Redes Sociales (WhatsApp, Facebook, X, Instagram)
  ogTitle: string;
  ogDescription: string;
  ogImage: string;
  ogSiteName: string;
  ogType: 'website' | 'restaurant.restaurant';
  twitterCard: 'summary_large_image' | 'summary';
  twitterHandle?: string;
}

export type BusinessVerticalId =
  | 'pizzeria'
  | 'burgers'
  | 'restaurant'
  | 'cafe'
  | 'retail'
  | 'pharmacy'
  | 'custom';

export interface WorkflowStageConfig {
  enabled: boolean;
  statusLabel: string;
  shortLabel: string;
  actionLabel: string;
  fromStage1ActionLabel?: string;
  emoji: string;
}

export type KdsOrderTypeFilter = 'mesa' | 'llevar' | 'delivery';

export type KdsOrderStatusFilter = 'recibido' | 'en_cocina' | 'en_horno' | 'listo' | 'en_ruta';

export type KdsColumnColor =
  | 'zinc'
  | 'amber'
  | 'orange'
  | 'emerald'
  | 'blue'
  | 'purple'
  | 'rose'
  | 'teal';

export interface KdsColumnConfig {
  id: string;
  title: string;
  emptyText?: string;
  color: KdsColumnColor;
  /** Estados de pedido que aparecen en esta columna */
  statuses: KdsOrderStatusFilter[];
  /** Modalidades de pedido (mesa, llevar, delivery) que aparecen en esta columna */
  orderTypes: KdsOrderTypeFilter[];
}

export interface OperationsWorkflowConfig {
  vertical: BusinessVerticalId;
  moduleLabel: string;
  stationLabel: string;
  mobileTabQueue: string;
  mobileTabProgress: string;
  mobileTabReady: string;
  column1Title: string;
  column2Title: string;
  column3Title: string;
  emptyColumn1Text: string;
  emptyColumn2Text: string;
  emptyColumn3Text: string;
  stage1: WorkflowStageConfig;
  stage2: WorkflowStageConfig;
  readyActionLabel: string;
  readyShortLabel: string;
  deliveryDispatchLabel: string;
  pickupDispatchLabel: string;
  warningMinutes: number;
  lateMinutes: number;
  /** Columnas configurables del tablero KDS (1 a 5 columnas con filtro por estado y modalidad) */
  kdsColumns?: KdsColumnConfig[];
}

export interface TenantCustomization {
  appName: string;
  slogan?: string;
  businessVertical?: BusinessVerticalId;
  operationsWorkflow?: OperationsWorkflowConfig;
  logoLight?: string;
  logoDark?: string;
  storeHeaderLogo?: string;
  favicon?: string;
  collapsedLogo?: string;
  // Active resolved accent color (auto-synced with light/dark accent)
  primaryColor: string;
  // Separate contrast/accent colors for Light & Dark modes
  accentColorLight: string;
  accentColorDark: string;
  // Separate background colors for Light & Dark modes
  lightBgColor: string;
  lightSurfaceColor: string;
  darkBgColor: string;
  darkSurfaceColor: string;
  contrastLevel: ContrastLevel;
  surfaceTheme: 'neutral' | 'cool' | 'warm';
  borderRadius: BorderRadiusSize;
  themePreference: ThemePreference;
  typographyScale: TypographyScale;
  systemScale: SystemScaleSize;
  fontFamily: string;
  toastVariant: ToastVariant;
  toastStacking: boolean;
  toastPosition: ToastPosition;
  storeToastVariant?: StoreToastVariant;
  storeToastPosition?: StoreToastPosition;
  toastAudioTheme: ToastAudioTheme;
  modalStyle: ModalStyle;
  chatStyle?: ChatStyle;
  cartaConfig?: CartaBuilderConfig;
  enforceNoNativeDialogs: boolean;
  loginConfig: {
    layout: 'split' | 'centered';
    glassmorphism: boolean;
    blurIntensity: number;
    buttonColor: string;
    slides: WelcomeSlide[];
  };
  seasonalTheme: SeasonalThemeConfig;
  seoConfig?: StoreSeoConfig;
  securityConfig?: SecurityAccessConfig;
  enableOrderBot?: boolean;
}

export interface SecurityAccessConfig {
  adminPath: string;
  blockDefaultAdminPath: boolean;
  adminSubdomain: string;
  restrictAdminToSubdomain: boolean;
  requireAdminTotp: boolean;
  loginMaxAttempts: number;
  loginLockoutMinutes: number;
  cloudflareAccessEnabled: boolean;
  cloudflareAccessTeamDomain: string;
}

export interface BankAccount {
  id: string;
  bankName: string;
  accountType: 'corriente' | 'ahorros' | 'maestra';
  accountNumber: string;
  cci?: string;
  currency: string;
  holderName?: string;
}

export interface DigitalWallet {
  id: string;
  provider: 'yape' | 'plin' | 'other';
  holderName: string;
  phone: string;
  qrImageUrl?: string;
  branchId?: string;
}

export interface SocialLinks {
  facebook?: string;
  instagram?: string;
  tiktok?: string;
  whatsapp?: string;
  youtube?: string;
}

export type ComplaintType = 'reclamo' | 'queja';
export type ComplaintGoodType = 'producto' | 'servicio';
export type ComplaintStatus = 'pendiente' | 'en_proceso' | 'atendido';

export interface ComplaintRecord {
  id: string;
  ticketCode: string;
  createdAt: string;
  branchId: string;
  branchName: string;
  consumerName: string;
  documentType: 'DNI' | 'CE' | 'RUC' | 'Pasaporte';
  documentNumber: string;
  phone: string;
  email: string;
  address: string;
  isMinor: boolean;
  guardianName?: string;
  goodType: ComplaintGoodType;
  orderReference?: string;
  claimedAmount: number;
  goodDescription: string;
  claimType: ComplaintType;
  detail: string;
  consumerRequest: string;
  status: ComplaintStatus;
  adminResponse?: string;
  respondedAt?: string;
}

export interface CulqiGatewayConfig {
  enabled: boolean;
  environment: 'test' | 'live';
  publicKey: string;
  secretKey?: string;
  testPublicKey?: string;
  testSecretKey?: string;
  livePublicKey?: string;
  liveSecretKey?: string;
  multipayEnabled?: boolean;
  webhookUrl?: string;
  webhookSecret?: string;
  yapeEnabled: boolean;
  billeteraEnabled: boolean;
  allowCashFallback: boolean;
  backendOrderEndpoint?: string;
  backendChargeEndpoint?: string;
}

export interface MercadoPagoGatewayConfig {
  enabled: boolean;
  environment: 'test' | 'live';
  publicKey: string;
  accessToken?: string;
  testPublicKey?: string;
  testAccessToken?: string;
  livePublicKey?: string;
  liveAccessToken?: string;
  yapeEnabled: boolean;
  binaryMode?: boolean;
  autoReturn?: boolean;
  statementDescriptor?: string;
  webhookUrl?: string;
  webhookSecret?: string;
  backendPreferenceEndpoint?: string;
  backendVerifyEndpoint?: string;
}

export interface FlowGatewayConfig {
  enabled: boolean;
  environment: 'test' | 'live';
  apiKey: string;
  secretKey?: string;
  testApiKey?: string;
  testSecretKey?: string;
  liveApiKey?: string;
  liveSecretKey?: string;
  currency?: string;
  /** ID de medio de pago Flow: 9 = Todos los medios habilitados (Yape One Shot, Plin QR, Tarjetas) */
  paymentMethodId?: number;
  yapeOneShotEnabled?: boolean;
  webhookUrl?: string;
  webhookSecret?: string;
}

export interface FacturaloConfig {
  enabled: boolean;
  apiUrl: string;
  apiToken?: string;
  testSecretKey?: string; // sk_test_... (Demo / Sandbox)
  liveSecretKey?: string; // sk_live_... (Producción SUNAT)
  multiCompanyToken?: string; // user_sk_... (Token de cuenta multiempresa)
  webhookSecret?: string; // Secreto HMAC-SHA256 (X-Facturalo-Firma)
  companyName?: string; // e.g. "THE ROMA AGENCY CORPORACION S.A.C."
  environment: 'demo' | 'production';
  defaultSeriesBoleta?: string;
  defaultSeriesFactura?: string;
  defaultSeriesNotaCreditoFactura?: string;
  defaultSeriesNotaCreditoBoleta?: string;
  autoEmitOnPaid?: boolean;
  autoSendWhatsApp?: boolean;
}

export interface DeliveryDistanceBracket {
  id: string;
  minKm: number;
  maxKm: number;
  feeSoles: number;
}

export interface DeliveryTariffConfig {
  enabled: boolean;
  baseFallbackFeeSoles: number;
  extraPerKmSoles: number;
  /** Tope máximo de cobro de delivery en Soles (0 o undefined = sin tope). */
  maxFeeSoles?: number;
  freeDeliveryMinSubtotal?: number;
  brackets: DeliveryDistanceBracket[];
}

export interface CheckoutPaymentMethodsConfig {
  culqiEnabled?: boolean;
  mercadoPagoEnabled?: boolean;
  flowEnabled?: boolean;
  walletsEnabled?: boolean;
  bankTransferEnabled?: boolean;
  cashEnabled?: boolean;
}

export interface CompanyInfo {
  legalName: string;
  taxId: string;
  commercialName: string;
  address: string;
  phone: string;
  email: string;
  currency: string;
  bankAccounts: BankAccount[];
  wallets: DigitalWallet[];
  socialLinks?: SocialLinks;
  culqiConfig?: CulqiGatewayConfig;
  mercadoPagoConfig?: MercadoPagoGatewayConfig;
  flowConfig?: FlowGatewayConfig;
  checkoutPaymentMethods?: CheckoutPaymentMethodsConfig;
  facturaloConfig?: FacturaloConfig;
  deliveryTariff?: DeliveryTariffConfig;
}

export interface User {
  id: string;
  name: string;
  email: string;
  phone: string;
  avatarUrl: string;
  roleId: string;
  roleName: string;
  status: 'active' | 'suspended';
  pin: string; // 8 digits (DNI / CE primary), 6 digits, or 4 digits
  passwordHash?: string;
  documentType?: 'DNI (8d)' | 'CE (8d)' | 'Código (6d)' | 'PIN (4d)';
  branchIds?: string[]; // ['all'] or specific tenant IDs
  defaultModule?: ErpModuleKey;
  createdAt: string;
  lastLogin?: string;
}

export type PermissionActionType = 'view' | 'create' | 'edit' | 'delete' | 'special';

export type ErpModuleKey =
  | 'dashboard'
  | 'copilot'
  | 'orders'
  | 'pos'
  | 'kiosk'
  | 'kds'
  | 'delivery'
  | 'tables'
  | 'services'
  | 'inventory'
  | 'purchases'
  | 'finances'
  | 'billing'
  | 'clients'
  | 'benefits'
  | 'marketing'
  | 'inbox'
  | 'messages'
  | 'agent'
  | 'whatsapp'
  | 'media'
  | 'pages'
  | 'quotes'
  | 'hr'
  | 'workspace'
  | 'settings';

export interface Permission {
  id: string;
  code: string;
  name: string;
  description: string;
  module: ErpModuleKey;
  action: PermissionActionType;
}

export interface Role {
  id: string;
  name: string;
  description: string;
  isSystem: boolean;
  defaultModule?: ErpModuleKey;
  permissions: string[];
}

export interface BranchLiveOrder {
  id: string;
  customer: string;
  branchName: string;
  items: string;
  totalSoles: number;
  timeAgo: string;
  status: 'En horno' | 'Preparación' | 'Empaque' | 'En ruta' | 'Entregado';
}

export type BranchFormat =
  | 'Matriz & Salón'
  | 'Salón & Delivery'
  | 'Dark Kitchen'
  | 'Express / Mall'
  | 'Obrador Central';

export type BranchShippingScope = 'local' | 'national';

export interface BranchOperationalProfile {
  branchFormat: BranchFormat;
  branchCode: string;
  billingSeries: string;
  billingSeriesBoleta?: string;
  billingSeriesFactura?: string;
  schedule: string;
  tablesCount: number;
  hasDelivery?: boolean;
  shippingScope?: BranchShippingScope;
  deliveryRadiusKm: number;
  coveragePolygon?: [number, number][]; // [lng, lat][]
  deliveryTariff?: DeliveryTariffConfig;
  dailyGoalSoles: number;
  address: string;
  latitude?: number;
  longitude?: number;
  phone: string;
  whatsappNumber?: string;
  managerUserId?: string;
  managerName: string;
  salesTodaySoles: number;
  salesGrowthPct: string;
  pizzasToday: number;
  avgOvenMinutes: number;
  ovenTempC: number;
  activeOvens: string;
  stockAlertsCount: number;
  stockAlertSummary: string;
  yapeNumber: string;
  yapeHolderName?: string;
  imageUrl?: string;
  liveOrders: BranchLiveOrder[];
}

export interface Tenant {
  id: string;
  name: string;
  slug: string;
  status: 'active' | 'preheating' | 'closed';
  userCount: number;
  createdAt: string;
  operations?: BranchOperationalProfile;
}

export interface GoogleDriveConfig {
  authMethod: 'service_account' | 'oauth2';
  serviceAccountEmail?: string;
  privateKey?: string;
  clientId?: string;
  clientSecret?: string;
  rootFolderId: string;
  rootFolderName: string;
  isConnected: boolean;
  latencyMs: number;
  totalStorageGb: number;
  usedStorageGb: number;
}

export interface GeminiAiConfig {
  apiKey: string;
  defaultModel:
    | 'gemini-3.5-flash-lite'
    | 'gemini-3.5-flash'
    | 'gemini-2.5-flash'
    | 'gemini-3.8-flash'
    | 'gemini-2.5-pro'
    | 'gemini-3.8-pro';
  temperature: number;
  status: 'idle' | 'checking' | 'connected' | 'error';
  quotaRemaining?: string;
  lastTestedAt?: string;
}

export interface SystemMetrics {
  version: string;
  gitCommit: string;
  gitBranch: string;
  environment: string;
  uptime: string;
  cpuUsagePercent: number;
  ramUsedGb: number;
  ramTotalGb: number;
  diskUsedGb: number;
  diskTotalGb: number;
  dbStatus: 'connected' | 'latency_high' | 'disconnected';
  dbLatencyMs: number;
  dbConnectionsActive: number;
  dbSizeMb: number;
  lastBackupAt?: string;
}

export interface NoticeModalOptions {
  title: string;
  message: string;
  tone?: 'info' | 'success' | 'warning' | 'danger';
  confirmLabel?: string;
  cancelLabel?: string;
  hideCancel?: boolean;
  styleOverride?: ModalStyle;
  onConfirm?: () => void | Promise<void>;
  onCancel?: () => void;
}

export type AuditCategory =
  | 'auth'
  | 'rbac'
  | 'fiscal'
  | 'branch'
  | 'users'
  | 'hr'
  | 'appearance'
  | 'system';

export type AuditSeverity = 'info' | 'warning' | 'critical';

export interface AuditLogEntry {
  id: string;
  timestamp: string;
  actorName: string;
  actorRole: string;
  branchName: string;
  category: AuditCategory;
  severity: AuditSeverity;
  action: string;
  details: string;
}

export interface HealthCheckItem {
  id: string;
  label: string;
  status: 'healthy' | 'warning' | 'error';
  detail: string;
  latencyMs?: number;
}

export interface ConsistencyReport {
  lastVerifiedAt: string;
  checksum: string;
  storageBytes: number;
  isOnline: boolean;
  schemaValid: boolean;
  checks: HealthCheckItem[];
}

export type TabId =
  | 'identity'
  | 'appearance'
  | 'store-design'
  | 'carta-builder'
  | 'seasonal-themes'
  | 'seo'
  | 'dialogs'
  | 'chat-style'
  | 'login'
  | 'security'
  | 'company'
  | 'users'
  | 'roles'
  | 'tenants'
  | 'audit'
  | 'api-connections'
  | 'connections'
  | 'system-update';
