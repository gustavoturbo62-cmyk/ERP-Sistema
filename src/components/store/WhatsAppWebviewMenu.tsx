import React, { useMemo, useState, useEffect, useRef, useDeferredValue, useCallback } from 'react';
import { OrderItemBreakdown } from '../common/OrderItemBreakdown';
import { formatOrderItemBreakdownInline } from '../../utils/orderItemSummary';
import {
  X,
  Search,
  ShoppingBag,
  Plus,
  Minus,
  Trash2,
  MapPin,
  SlidersHorizontal,
  Check,
  Send,
  Sparkles,
  Store,
  Truck,
  CreditCard,
  Wallet,
  Building2,
  Banknote,
  CheckCircle2,
  Loader2,
  ShieldCheck,
  AlertCircle,
  UserCheck,
  Navigation,
  Copy,
  ArrowLeft,
  ArrowRight,
  Tag,
  Clock,
  MessageCircle,
  LayoutGrid,
  Smartphone,
  Crown,
  Gift,
  Trophy,
} from 'lucide-react';
import { LoyaltyCardView } from '../benefits/LoyaltyCardView';
import { useOrderCatalog } from '../../context/OrderCatalogContext';
import { useSettings } from '../../context/SettingsContext';
import { useStoreCustomer } from '../../context/StoreCustomerContext';
import { useBenefits } from '../../context/BenefitsContext';
import { Order, OrderItem, PaymentMethod, Product, ProductCategoryItem } from '../../types/catalog';
import { CartaStyleId } from '../../types/settings';
import {
  hasCustomCategoryIconDesign,
  loadStoredProductCategories,
  resolveCartaConfig,
  sortCategoriesByCartaOrder,
} from '../../utils/cartaStyles';
import { CategoryIconBadge } from '../common/CategoryIconBadge';
import { ProductCustomizerModal } from '../common/ProductCustomizerModal';
import {
  resolveProductAvailability,
  resolveProductBasePrice,
  resolveProductCompareAtPrice,
  resolveSizePrice,
} from '../../utils/productPricing';
import { buildWhatsAppEndpoint, loadWhatsAppConfig } from '../../utils/whatsappService';
import {
  calculateDynamicDeliveryFee,
  CulqiPreferredFlow,
  isRealCulqiPublicKey,
  openOfficialCulqiCheckout,
  resolveCulqiPublicKey,
} from '../../utils/culqiCheckout';
import {
  chargeMercadoPagoYape,
  clearMercadoPagoReturnParams,
  createMercadoPagoPreference,
  ensureMercadoPagoSdkLoaded,
  readMercadoPagoReturnParams,
  verifyMercadoPagoPayment,
} from '../../utils/mercadoPagoCheckout';
import {
  clearFlowReturnParams,
  createFlowPayment,
  readFlowReturnParams,
  verifyFlowPayment,
} from '../../utils/flowCheckout';
import {
  calculateHaversineKm,
  evaluateBranchCoverage,
  findBestBranchForPoint,
} from '../../utils/geofence';
import {
  AddressSuggestion,
  createSearchSessionToken,
  resolveAddressSuggestion,
  reverseGeocodeCoords,
  searchAddressSuggestions,
} from '../../utils/addressSearchService';
import { trackWebviewEvent } from '../../utils/webviewMetrics';
import {
  BehaviorCaptureController,
  startWebviewBehaviorCapture,
} from '../../utils/webviewBehavior';
import {
  buildWhatsAppOrderSummary,
  buildWhatsAppSendUrl,
  resolveBranchWhatsAppDigits,
} from '../../utils/whatsappOrderSummary';
import { isKeyHydratedFromServer } from '../../utils/diskPersistence';
import { SmartImage, optimizeImageUrl } from '../common/SmartImage';

const LazyAddressPinMap = React.lazy(() =>
  import('./AddressPinMap').then((m) => ({ default: m.AddressPinMap }))
);

const CartaProductCardSkeleton: React.FC = () => (
  <div
    aria-hidden="true"
    className="flex flex-col min-w-0 overflow-hidden rounded-[24px] bg-white dark:bg-[#16181E] border border-zinc-200/70 dark:border-zinc-800/80 shadow-[0_1px_3px_rgba(0,0,0,0.03)]"
  >
    <div className="p-2 pb-0">
      <div className="carta-skeleton w-full aspect-square rounded-[18px]" />
    </div>
    <div className="p-2.5 min-[360px]:p-3 flex-1 flex flex-col justify-between gap-2.5">
      <div className="space-y-1.5">
        <div className="carta-skeleton h-3.5 w-[86%] rounded-full" />
        <div className="carta-skeleton h-3 w-[60%] rounded-full" />
      </div>
      <div className="flex items-center justify-between gap-2 pt-1">
        <div className="carta-skeleton h-5 w-16 rounded-full" />
        <div className="carta-skeleton w-10 h-10 rounded-full shrink-0" />
      </div>
    </div>
  </div>
);

interface WhatsAppWebviewMenuProps {
  initialBranchId?: string | null;
  initialTableId?: string | null;
  initialPhone?: string | null;
  initialName?: string | null;
  initialChatId?: string | null;
  initialAddress?: string | null;
  initialMode?: string | null;
}

type ActivePaymentOptionId = 'flow' | 'mercadopago' | 'culqi' | 'yape_plin' | 'transferencia' | 'efectivo';
type CashOnDeliverySubMethod = 'efectivo' | 'yape' | 'tarjeta';

const formatSoles = (amount: number) => `S/ ${Number(amount || 0).toFixed(2)}`;

const formatDisplayPhone = (raw?: string | null): string => {
  const clean = String(raw || '').trim();
  if (!clean) return '';
  if (/^[A-Z]{2}\./i.test(clean) || /^\d{16,}$/.test(clean.replace(/\D/g, ''))) return '';
  const digits = clean.replace(/\D/g, '');
  if (digits.length === 11 && digits.startsWith('519')) return digits.slice(2);
  return digits || clean;
};

const WV_DRAFT_STORAGE_KEY = 'kh_wv_draft_v1';
const WV_DRAFT_TTL_MS = 2 * 60 * 60 * 1000;

interface WebviewCheckoutDraft {
  ts: number;
  draftIdentity?: string;
  cart: OrderItem[];
  deliveryType: 'delivery' | 'recojo';
  address: string;
  reference: string;
  customerName: string;
  customerPhoneInput: string;
  selectedPayment?: ActivePaymentOptionId;
  cashOnDeliveryMethod?: CashOnDeliverySubMethod;
  operationCode: string;
  cashTendered: string;
  userCoords?: { lat: number; lng: number } | null;
  geoAccuracy?: number | null;
  onboardingCompleted?: boolean;
}

function loadWebviewDraft(expectedIdentity?: string): Partial<WebviewCheckoutDraft> {
  if (typeof window === 'undefined') return {};
  try {
    const raw = sessionStorage.getItem(WV_DRAFT_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as Partial<WebviewCheckoutDraft>;
    if (!parsed || typeof parsed !== 'object') return {};
    if (parsed.ts && Date.now() - parsed.ts > WV_DRAFT_TTL_MS) {
      sessionStorage.removeItem(WV_DRAFT_STORAGE_KEY);
      return {};
    }
    if (expectedIdentity && parsed.draftIdentity && parsed.draftIdentity !== expectedIdentity) {
      // Otro cliente abrió la carta desde otro chat: no mezclar datos de contacto anteriores
      return { cart: Array.isArray(parsed.cart) ? parsed.cart : [] };
    }
    return parsed;
  } catch {
    return {};
  }
}

function clearWebviewDraft(): void {
  try {
    sessionStorage.removeItem(WV_DRAFT_STORAGE_KEY);
  } catch {
    // noop
  }
}

interface CartaProductCardProps {
  product: Product;
  index: number;
  isAvailable: boolean;
  price: number;
  isFrom: boolean;
  compareAt?: number;
  customizable: boolean;
  qtyInCart: number;
  primaryColor: string;
  cardStyle: CartaStyleId;
  onOpenDetail: (product: Product) => void;
  onQuickAction: (product: Product) => void;
}

const CartaProductCard = React.memo<CartaProductCardProps>(
  ({
    product,
    index,
    isAvailable,
    price,
    isFrom,
    compareAt,
    customizable,
    qtyInCart,
    primaryColor,
    cardStyle,
    onOpenDetail,
    onQuickAction,
  }) => {
    const isAboveFold = index < 4;
    const isEditorial = cardStyle === 'editorial';
    const isVivid = cardStyle === 'vivid';
    const discountPct =
      compareAt && compareAt > price
        ? Math.round(((compareAt - price) / compareAt) * 100)
        : 0;

    return (
      <div
        data-track-label={`Producto: ${product.name}`}
        onClick={() => onOpenDetail(product)}
        role="button"
        tabIndex={0}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            onOpenDetail(product);
          }
        }}
        style={{
          touchAction: 'manipulation',
          ...(index < 6 ? { animationDelay: `${index * 28}ms` } : {}),
          ...(qtyInCart > 0 ? { borderColor: `${primaryColor}88` } : {}),
        }}
        className={`group relative flex flex-col min-w-0 overflow-hidden bg-white dark:bg-[#16181E] border carta-m3-press cursor-pointer ${
          isEditorial
            ? 'rounded-xl'
            : isVivid
            ? 'rounded-[20px]'
            : 'rounded-[24px]'
        } ${
          index < 6 ? 'carta-m3-card-in' : ''
        } ${
          !isAboveFold ? 'carta-card-deferred' : ''
        } ${
          isAvailable
            ? qtyInCart > 0
              ? 'shadow-[0_6px_18px_-10px_rgba(0,0,0,0.18)]'
              : isVivid
              ? 'border-zinc-200/80 dark:border-zinc-800 shadow-[0_6px_16px_-10px_rgba(0,0,0,0.16)]'
              : isEditorial
              ? 'border-zinc-300/85 dark:border-zinc-700/85 shadow-none'
              : 'border-zinc-200/75 dark:border-zinc-800/80 shadow-[0_1px_3px_rgba(0,0,0,0.04)]'
            : 'border-zinc-200/60 dark:border-zinc-800/60 opacity-55'
        }`}
      >
        {/* Full Uncropped Product Image */}
        <div className={isEditorial ? 'p-0' : 'p-2 pb-0'}>
          <div
            className={`relative w-full aspect-square bg-[#F4F5F8] dark:bg-zinc-800/60 overflow-hidden flex items-center justify-center ${
              isEditorial
                ? 'rounded-none p-2 border-b border-zinc-200/80 dark:border-zinc-800'
                : isVivid
                ? 'rounded-[14px] p-1.5'
                : 'rounded-[18px] p-1.5'
            }`}
          >
            <SmartImage
              src={product.imageUrl}
              alt={product.name}
              width={320}
              height={320}
              targetWidth={420}
              sizes="(max-width: 512px) 46vw, 240px"
              loading={isAboveFold ? 'eager' : 'lazy'}
              fetchPriority={index < 2 ? 'high' : isAboveFold ? 'auto' : 'low'}
              wrapperClassName="relative w-full h-full overflow-hidden"
              imgClassName="w-full h-full object-contain"
              skeletonClassName="rounded-[18px]"
            />
            {discountPct >= 5 ? (
              <span className="absolute top-2 left-2 px-2 py-0.5 rounded-full bg-emerald-600 text-white text-[10px] font-black tabular-nums shadow-xs">
                -{discountPct}%
              </span>
            ) : product.badge?.trim() ? (
              <span
                style={{ backgroundColor: primaryColor }}
                className="absolute top-2 left-2 px-2 py-0.5 rounded-full text-white text-[10px] font-black max-w-[75%] truncate shadow-xs"
              >
                {product.badge.trim()}
              </span>
            ) : null}
            {!isAvailable && (
              <span className="absolute bottom-2 left-2 px-2 py-0.5 rounded-full bg-rose-600 text-white text-[10px] font-extrabold">
                Agotado
              </span>
            )}
            {qtyInCart > 0 && (
              <span
                key={qtyInCart}
                style={{ backgroundColor: primaryColor }}
                className="carta-m3-badge-pop absolute top-2 right-2 min-w-[24px] h-[24px] px-1.5 rounded-full text-[11px] font-black tabular-nums text-white ring-2 ring-white dark:ring-[#16181E] flex items-center justify-center shadow-sm"
              >
                {qtyInCart}
              </span>
            )}
          </div>
        </div>

        {/* Card Body */}
        <div className="p-2.5 min-[360px]:p-3 flex-1 flex flex-col justify-between gap-2.5 min-w-0">
          <div className="space-y-1 min-w-0">
            <h2 className="text-[13px] min-[360px]:text-[13.5px] font-extrabold tracking-[-0.015em] text-zinc-950 dark:text-white leading-snug line-clamp-2 break-words">
              {product.name}
            </h2>
            {product.description?.trim() && (
              <p className="text-[11px] text-zinc-500 dark:text-zinc-400 leading-snug line-clamp-2 break-words">
                {product.description.trim()}
              </p>
            )}
            {(customizable || product.productType === 'half_and_half' || product.dineInOnly) && (
              <div className="flex flex-wrap items-center gap-1 pt-0.5">
                {product.productType === 'half_and_half' ? (
                  <span className="px-2 py-0.5 rounded-full bg-amber-500/12 text-amber-800 dark:text-amber-300 text-[9.5px] font-bold inline-flex items-center gap-0.5">
                    <Sparkles className="w-2.5 h-2.5 shrink-0" /> Mitad y Mitad
                  </span>
                ) : customizable ? (
                  <span className="px-2 py-0.5 rounded-full bg-[#EEF0F5] dark:bg-zinc-800 text-zinc-600 dark:text-zinc-300 text-[9.5px] font-semibold inline-flex items-center gap-0.5">
                    <SlidersHorizontal className="w-2.5 h-2.5 text-zinc-400 shrink-0" /> Personalizable
                  </span>
                ) : null}
                {product.dineInOnly && (
                  <span className="px-2 py-0.5 rounded-full bg-blue-500/10 text-blue-600 dark:text-blue-400 text-[9.5px] font-bold">
                    Solo salón
                  </span>
                )}
              </div>
            )}
          </div>

          <div className="space-y-2.5 pt-0.5">
            <div className="flex items-baseline gap-1.5 flex-wrap">
              {!product.hideBasePriceCard && (
                <span
                  className={`text-[14px] min-[360px]:text-[15px] font-black tracking-tight tabular-nums whitespace-nowrap ${
                    isVivid
                      ? 'px-2 py-0.5 rounded-lg text-white text-[13px]'
                      : 'text-zinc-950 dark:text-white'
                  }`}
                  style={isVivid ? { backgroundColor: primaryColor } : undefined}
                >
                  {isFrom ? 'Desde ' : ''}
                  {formatSoles(price)}
                </span>
              )}
              {compareAt && compareAt > price && (
                <span className="text-[11px] font-semibold text-zinc-400 line-through tabular-nums whitespace-nowrap">
                  {formatSoles(compareAt)}
                </span>
              )}
            </div>

            <button
              type="button"
              data-track-label={`CTA: ${product.name}`}
              disabled={!isAvailable}
              onClick={(e) => {
                e.stopPropagation();
                onQuickAction(product);
              }}
              style={
                isEditorial
                  ? { touchAction: 'manipulation' }
                  : { backgroundColor: primaryColor, touchAction: 'manipulation' }
              }
              className={`w-full h-10 px-3 text-xs font-extrabold inline-flex items-center justify-center gap-1.5 carta-m3-press disabled:opacity-40 whitespace-nowrap select-none ${
                isEditorial
                  ? 'rounded-lg bg-zinc-950 dark:bg-white text-white dark:text-zinc-950'
                  : isVivid
                  ? 'rounded-xl text-white shadow-[0_6px_14px_-4px_rgba(0,0,0,0.28)]'
                  : 'rounded-full text-white shadow-[0_3px_10px_-3px_rgba(0,0,0,0.22)]'
              }`}
            >
              <Plus className="w-3.5 h-3.5 stroke-[2.6] shrink-0" />
              <span>{customizable ? 'Elegir' : 'Agregar'}</span>
            </button>
          </div>
        </div>
      </div>
    );
  }
);
CartaProductCard.displayName = 'CartaProductCard';

export const WhatsAppWebviewMenu: React.FC<WhatsAppWebviewMenuProps> = ({
  initialBranchId,
  initialTableId,
  initialPhone,
  initialName,
  initialChatId,
  initialAddress,
  initialMode,
}) => {
  const { products, createOrder, markOrderPaid, upsertCustomer, adjustCustomerPoints, customers, tables } = useOrderCatalog();
  const { activeTenant, tenants, customization, companyInfo, dispatchToast, openNoticeModal } = useSettings();
  const cartaConfig = useMemo(
    () => resolveCartaConfig(customization.cartaConfig),
    [customization.cartaConfig]
  );

  const [storedCategories, setStoredCategories] = useState<ProductCategoryItem[]>(
    loadStoredProductCategories
  );

  useEffect(() => {
    const sync = () => setStoredCategories(loadStoredProductCategories());
    window.addEventListener('storage', sync);
    window.addEventListener('kh:categories-updated', sync);
    window.addEventListener('kh:disk-hydrated', sync);
    return () => {
      window.removeEventListener('storage', sync);
      window.removeEventListener('kh:categories-updated', sync);
      window.removeEventListener('kh:disk-hydrated', sync);
    };
  }, []);
  const { allCustomerAccounts, currentCustomer, adjustAccountPointsById, awardCustomerPoints, redeemCustomerPoints } = useStoreCustomer();
  const { validateCoupon, registerCouponUsage, pointsConfig, rewards, calculateRewardDiscount, redeemReward } = useBenefits();

  const availableTenants = useMemo(() => tenants || [], [tenants]);

  const [selectedTenantId, setSelectedTenantId] = useState<string>(() => {
    if (initialBranchId && availableTenants.some((t) => t.id === initialBranchId)) {
      return initialBranchId;
    }
    return activeTenant?.id || availableTenants[0]?.id || 'tenant-1';
  });

  const appliedInitialBranchRef = useRef<string | null>(null);
  const hasManualBranchSelectionRef = useRef(Boolean(initialTableId));

  useEffect(() => {
    if (
      initialBranchId &&
      appliedInitialBranchRef.current !== initialBranchId &&
      availableTenants.some((t) => t.id === initialBranchId)
    ) {
      appliedInitialBranchRef.current = initialBranchId;
      setSelectedTenantId(initialBranchId);
    } else if (!availableTenants.some((t) => t.id === selectedTenantId) && availableTenants[0]?.id) {
      setSelectedTenantId(availableTenants[0].id);
    }
  }, [initialBranchId, availableTenants, selectedTenantId]);

  const currentBranch = useMemo(
    () => availableTenants.find((t) => t.id === selectedTenantId) || activeTenant,
    [availableTenants, selectedTenantId, activeTenant]
  );

  // Modo QR de Mesa (Salón): /carta?sucursal=...&mesa=...
  const matchedQrTable = useMemo(() => {
    const raw = String(initialTableId || '').trim();
    if (!raw) return null;
    const lower = raw.toLowerCase();
    return (
      tables.find(
        (t) =>
          (t.tenantId === selectedTenantId || !selectedTenantId) &&
          (t.id.toLowerCase() === lower || t.name.toLowerCase() === lower)
      ) ||
      tables.find((t) => t.id.toLowerCase() === lower || t.name.toLowerCase() === lower) ||
      null
    );
  }, [tables, initialTableId, selectedTenantId]);

  const qrTableLabel = useMemo(() => {
    if (matchedQrTable) return matchedQrTable.name;
    const raw = String(initialTableId || '').trim();
    if (!raw) return '';
    return /^mesa/i.test(raw) ? raw : `Mesa ${raw}`;
  }, [matchedQrTable, initialTableId]);

  const isTableQrMode = Boolean(initialTableId && qrTableLabel);

  const [selectedCategory, setSelectedCategory] = useState<string>('all');
  const [searchTerm, setSearchTerm] = useState('');
  const deferredSearchTerm = useDeferredValue(searchTerm);
  const categoryBtnRefs = useRef<Record<string, HTMLButtonElement | null>>({});

  // Cupón de descuento y Tarjeta de Fidelización en comanda
  const [couponInput, setCouponInput] = useState('');
  const [appliedCouponCode, setAppliedCouponCode] = useState<string | null>(null);
  const [couponError, setCouponError] = useState<string | null>(null);
  const [loyaltyModalOpen, setLoyaltyModalOpen] = useState(false);
  const [loyaltyPhoneLookup, setLoyaltyPhoneLookup] = useState('');
  const [appliedRewardId, setAppliedRewardId] = useState<string | null>(null);
  const [serverLoyaltyPoints, setServerLoyaltyPoints] = useState<number | null>(null);

  const handleSelectCategory = useCallback(
    (catId: string) => {
      if (catId === selectedCategory) return;
      setSelectedCategory(catId);
      categoryBtnRefs.current[catId]?.scrollIntoView({
        behavior: 'smooth',
        inline: 'center',
        block: 'nearest',
      });
      if (window.scrollY > 40) {
        window.scrollTo({ top: 0, behavior: 'smooth' });
      }
    },
    [selectedCategory]
  );

  const resolvedWaChatId = useMemo(() => {
    const fromChat = String(initialChatId || '').trim();
    if (fromChat) return fromChat.replace(/^\+/, '');
    const fromPhone = String(initialPhone || '').trim();
    if (/^\+?[A-Z]{2}\.[A-Za-z0-9._-]{6,}$/i.test(fromPhone)) {
      return fromPhone.replace(/^\+/, '');
    }
    return '';
  }, [initialChatId, initialPhone]);

  const currentCustomerIdentity = String(resolvedWaChatId || initialPhone || '').trim();
  const initialDraft = useMemo(
    () => loadWebviewDraft(currentCustomerIdentity || undefined),
    [currentCustomerIdentity]
  );

  // Producto actualmente abierto en el personalizador (con todas sus lógicas, extras y sub-extras)
  const [customizingProduct, setCustomizingProduct] = useState<Product | null>(null);

  // Carrito / Comanda Virtual del Webview (persistido en sessionStorage para no perderse al cambiar a Yape/Plin)
  const [cart, setCart] = useState<OrderItem[]>(() =>
    Array.isArray(initialDraft.cart) ? initialDraft.cart : []
  );
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [checkoutStep, setCheckoutStep] = useState<'comanda' | 'entrega_pago'>('comanda');
  const [onboardingCompleted, setOnboardingCompleted] = useState<boolean>(() =>
    Boolean(initialTableId || initialDraft.onboardingCompleted)
  );
  const [onboardingOpen, setOnboardingOpen] = useState<boolean>(
    () => !initialTableId && !initialDraft.onboardingCompleted
  );
  const [onboardingStep, setOnboardingStep] = useState<
    'mode' | 'delivery_location' | 'pickup_branch'
  >('mode');
  const [mapSearchQuery, setMapSearchQuery] = useState('');
  const [mapSearchResults, setMapSearchResults] = useState<
    Array<{
      title: string;
      subtitle: string;
      label: string;
      lat?: number;
      lng?: number;
      distanceKm?: number;
      suggestion: AddressSuggestion;
    }>
  >([]);
  const [isSearchingAddress, setIsSearchingAddress] = useState(false);
  const [showManualMap, setShowManualMap] = useState(true);
  const mapSearchAbortRef = useRef<AbortController | null>(null);
  const mapSearchSessionRef = useRef<string>(createSearchSessionToken());
  const suppressAutoSearchRef = useRef(false);
  const [pickupBranchChosen, setPickupBranchChosen] = useState<boolean>(false);
  const [invalidField, setInvalidField] = useState<'address' | 'operationCode' | null>(null);
  const addressInputRef = useRef<HTMLInputElement>(null);
  const operationCodeInputRef = useRef<HTMLInputElement>(null);
  const paymentStepTrackedRef = useRef(false);
  const gpsBlockedTrackedRef = useRef(false);

  // Registro ligero de visitas y embudo de la Carta WebView (sin bloquear render)
  const pageViewTrackedRef = useRef(false);
  useEffect(() => {
    if (pageViewTrackedRef.current) return;
    pageViewTrackedRef.current = true;
    trackWebviewEvent({
      eventType: 'page_view',
      branchId: selectedTenantId,
      hasPhone: Boolean(initialPhone),
    });
  }, [selectedTenantId, initialPhone]);

  // Mapa de calor (clics + scroll) y grabación de sesión (rrweb) silenciosa
  const behaviorCaptureRef = useRef<BehaviorCaptureController | null>(null);
  useEffect(() => {
    const controller = startWebviewBehaviorCapture({
      branchId: selectedTenantId,
      hasPhone: Boolean(initialPhone),
    });
    behaviorCaptureRef.current = controller;
    return () => {
      controller.stop();
      behaviorCaptureRef.current = null;
    };
    // Solo se inicia una vez al montar la Carta WebView
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Verificar retorno desde Flow Perú (Yape One Shot / Plin QR / Tarjeta) en Carta Webview
  useEffect(() => {
    const flowRet = readFlowReturnParams();
    if (!flowRet.isReturn) return;
    clearFlowReturnParams();

    let savedPending: Order | null = null;
    try {
      const raw = sessionStorage.getItem('kh_wv_flow_pending_order');
      if (raw) savedPending = JSON.parse(raw);
    } catch {
      savedPending = null;
    }

    if (flowRet.status === 'rejected') {
      setDrawerOpen(true);
      setCheckoutStep('entrega_pago');
      setPaymentError('El pago en Flow fue cancelado o rechazado. Puedes intentarlo nuevamente.');
      dispatchToast('Pago no completado', 'El pago en Flow fue cancelado o rechazado. Tu carrito sigue guardado.', 'warning');
      return;
    }

    const handleFlowSuccess = (ref: string, targetId: string, serverOrd?: Order | null) => {
      if (targetId) {
        markOrderPaid(targetId, {
          paymentMethod: 'flow',
          flowReference: ref,
          silent: true,
        });
      }
      const confirmed: Order | null = serverOrd
        ? { ...serverOrd, paymentStatus: 'pagado', paymentMethod: 'flow', flowReference: ref }
        : savedPending
          ? { ...savedPending, paymentStatus: 'pagado', paymentMethod: 'flow', flowReference: ref }
          : null;
      try {
        sessionStorage.removeItem('kh_wv_flow_pending_order');
      } catch {
        // noop
      }
      if (confirmed) {
        setConfirmedOrder(confirmed);
        setPaymentRefUsed(ref);
        setDrawerOpen(true);
      }
      setCart([]);
      setAppliedCouponCode(null);
      setAppliedRewardId(null);
      setCouponInput('');
      setCouponError(null);
      clearWebviewDraft();
      dispatchToast(
        '¡Pago confirmado con Flow!',
        `Tu pago (${ref}) fue aprobado y tu pedido pasó automáticamente a cocina.`,
        'success'
      );
    };

    if (flowRet.status === 'paid') {
      const ref = flowRet.reference || `FLOW-${flowRet.token.slice(0, 10)}`;
      handleFlowSuccess(ref, flowRet.orderId || savedPending?.id || '');
      return;
    }

    if (flowRet.token) {
      void (async () => {
        const vRes = await verifyFlowPayment({
          config: flowConfig,
          token: flowRet.token,
          orderId: flowRet.orderId || savedPending?.id || '',
        });
        if (vRes.ok) {
          handleFlowSuccess(
            vRes.reference || flowRet.reference || `FLOW-${vRes.flowOrder || flowRet.token}`,
            vRes.orderId || flowRet.orderId || savedPending?.id || '',
            vRes.order
          );
        } else if (vRes.status === 'pending') {
          dispatchToast(
            'Pago en proceso',
            'Flow está validando tu pago. Te confirmaremos automáticamente apenas se acredite.',
            'info'
          );
        } else {
          setDrawerOpen(true);
          setCheckoutStep('entrega_pago');
          setPaymentError(vRes.errorMessage || 'El pago en Flow no fue aprobado.');
        }
      })();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    behaviorCaptureRef.current?.setBranchId(selectedTenantId);
  }, [selectedTenantId]);

  const checkoutTrackedRef = useRef(false);
  useEffect(() => {
    if (drawerOpen && cart.length > 0 && !checkoutTrackedRef.current) {
      checkoutTrackedRef.current = true;
      trackWebviewEvent({
        eventType: 'checkout_start',
        branchId: selectedTenantId,
        hasPhone: Boolean(initialPhone),
      });
    }
  }, [drawerOpen, cart.length, selectedTenantId, initialPhone]);
  const [deliveryType, setDeliveryType] = useState<'delivery' | 'recojo'>(() => {
    if (initialTableId) return 'recojo';
    const normMode = String(initialMode || '').toLowerCase();
    if (normMode === 'pickup' || normMode === 'recojo') return 'recojo';
    if (normMode === 'delivery') return 'delivery';
    return initialDraft.deliveryType === 'recojo' ? 'recojo' : 'delivery';
  });
  const [address, setAddress] = useState(() =>
    String(initialAddress || initialDraft.address || '').trim()
  );
  const [reference, setReference] = useState(() => String(initialDraft.reference || ''));
  const [customerName, setCustomerName] = useState(() => {
    const fromWa = String(initialName || '').trim();
    if (fromWa && !fromWa.startsWith('+')) return fromWa;
    return String(initialDraft.customerName || '');
  });
  const [customerPhoneInput, setCustomerPhoneInput] = useState(() => {
    const fromWa = formatDisplayPhone(initialPhone);
    if (fromWa) return fromWa;
    return formatDisplayPhone(initialDraft.customerPhoneInput);
  });
  const [customerDni, setCustomerDni] = useState('');
  const [customerEmail, setCustomerEmail] = useState('');
  const [matchedAccountName, setMatchedAccountName] = useState<string | null>(() => {
    const fromWa = String(initialName || '').trim();
    return fromWa && !fromWa.startsWith('+') ? fromWa : null;
  });

  // Estado de pago y confirmación
  const [operationCode, setOperationCode] = useState(() => String(initialDraft.operationCode || ''));
  const [cashTendered, setCashTendered] = useState(() => String(initialDraft.cashTendered || ''));
  const [isPaying, setIsPaying] = useState(false);
  const [paymentError, setPaymentError] = useState<string | null>(null);
  const [confirmedOrder, setConfirmedOrder] = useState<Order | null>(null);
  const [paymentRefUsed, setPaymentRefUsed] = useState<string>('');
  const [lastOrderWhatsAppSent, setLastOrderWhatsAppSent] = useState<boolean>(true);

  // Geolocalización GPS precisa del cliente (multi-muestra con watchPosition + maximumAge: 0)
  const [userCoords, setUserCoords] = useState<{ lat: number; lng: number } | null>(() =>
    initialDraft.userCoords &&
    typeof initialDraft.userCoords.lat === 'number' &&
    typeof initialDraft.userCoords.lng === 'number'
      ? initialDraft.userCoords
      : null
  );
  const [geoAccuracy, setGeoAccuracy] = useState<number | null>(() =>
    typeof initialDraft.geoAccuracy === 'number' ? initialDraft.geoAccuracy : null
  );
  const [isLocating, setIsLocating] = useState(false);
  const [geoError, setGeoError] = useState<string | null>(null);
  const geoWatchIdRef = useRef<number | null>(null);
  const geoRefineTimerRef = useRef<number | null>(null);
  const geoFallbackTimerRef = useRef<number | null>(null);
  const geoCardRef = useRef<HTMLDivElement>(null);
  const userEditedAddressRef = useRef(false);
  const initialLocateTriggeredRef = useRef(false);
  const step2AutoLocateDoneRef = useRef(false);

  const stopGeoWatch = useCallback(() => {
    if (geoWatchIdRef.current !== null && typeof navigator !== 'undefined' && navigator.geolocation) {
      navigator.geolocation.clearWatch(geoWatchIdRef.current);
      geoWatchIdRef.current = null;
    }
    if (geoRefineTimerRef.current !== null) {
      window.clearTimeout(geoRefineTimerRef.current);
      geoRefineTimerRef.current = null;
    }
    if (geoFallbackTimerRef.current !== null) {
      window.clearTimeout(geoFallbackTimerRef.current);
      geoFallbackTimerRef.current = null;
    }
  }, []);

  useEffect(() => {
    return () => stopGeoWatch();
  }, [stopGeoWatch]);

  const reverseGeocodeAddress = useCallback(async (lat: number, lng: number) => {
    try {
      const rev = await reverseGeocodeCoords(lat, lng);
      if (rev?.address) {
        setAddress((prev) => (userEditedAddressRef.current && prev.trim() ? prev : rev.address.trim()));
      }
    } catch {
      // silencioso si los proveedores de geocodificación no responden
    }
  }, []);

  const requestUserLocation = useCallback(
    (silent = false) => {
      if (typeof navigator === 'undefined' || !navigator.geolocation) {
        setGeoError('Tu navegador no soporta geolocalización GPS. Abre la carta desde Chrome o Safari.');
        return;
      }
      if (typeof window !== 'undefined' && window.isSecureContext === false) {
        setGeoError(
          'El navegador bloquea el GPS en conexiones sin HTTPS. Abre la carta desde tu dominio seguro (https://).'
        );
        return;
      }
      if (!silent) {
        hasManualBranchSelectionRef.current = false;
      }
      stopGeoWatch();
      setIsLocating(true);
      setGeoError(null);

      let bestFix: { lat: number; lng: number; accuracy: number } | null = null;
      let finished = false;
      const TARGET_ACCURACY_M = 25;
      const FALLBACK_DELAY_MS = 3500;
      const MAX_REFINE_MS = 9500;

      const acceptFix = (pos: GeolocationPosition) => {
        if (finished) return;
        const lat = Number(pos.coords.latitude.toFixed(6));
        const lng = Number(pos.coords.longitude.toFixed(6));
        const acc = Number.isFinite(pos.coords.accuracy) ? pos.coords.accuracy : 999;

        if (!bestFix || acc < bestFix.accuracy) {
          bestFix = { lat, lng, accuracy: acc };
          setUserCoords({ lat, lng });
          setGeoAccuracy(Math.round(acc));
          if (acc <= 150) setGeoError(null);
        }

        // En cuanto logramos señal satelital precisa (<= 25m), cerramos de inmediato
        if (acc <= TARGET_ACCURACY_M) {
          finalizeBestFix();
        }
      };

      const finalizeBestFix = () => {
        if (finished) return;
        finished = true;
        stopGeoWatch();
        setIsLocating(false);
        if (bestFix) {
          setUserCoords({ lat: bestFix.lat, lng: bestFix.lng });
          setGeoAccuracy(Math.round(bestFix.accuracy));
          if (bestFix.accuracy > 150) {
            setGeoError(
              `Ubicación aproximada (±${Math.round(bestFix.accuracy)} m). Activa "Ubicación precisa" en tu celular y pulsa Actualizar.`
            );
          }
          void reverseGeocodeAddress(bestFix.lat, bestFix.lng);
        }
      };

      const handleTerminalError = (err: GeolocationPositionError) => {
        if (bestFix) {
          finalizeBestFix();
          return;
        }
        if (finished) return;
        finished = true;
        stopGeoWatch();
        setIsLocating(false);
        setGeoError(
          err.code === 1
            ? 'Permiso de ubicación denegado. Activa el GPS y permite "Ubicación precisa" en tu navegador para continuar con delivery.'
            : err.code === 2
              ? 'No se detecta señal GPS. Enciende la ubicación de tu celular e inténtalo de nuevo.'
              : 'No pudimos fijar tu ubicación GPS. Verifica que el GPS esté encendido e intenta nuevamente.'
        );
      };

      // Respaldo rápido Wi-Fi/red a los 3.5s si el GPS satelital tarda en interiores o escritorio
      geoFallbackTimerRef.current = window.setTimeout(() => {
        if (finished || bestFix) return;
        navigator.geolocation.getCurrentPosition(
          (pos) => {
            acceptFix(pos);
          },
          () => {
            // Si falla el respaldo, el watcher principal o el timeout final cerrarán limpiamente
          },
          {
            enableHighAccuracy: false,
            timeout: 5500,
            maximumAge: 30000,
          }
        );
      }, FALLBACK_DELAY_MS);

      // Límite máximo garantizado: nunca queda atascado en "Ubicando..."
      geoRefineTimerRef.current = window.setTimeout(() => {
        if (bestFix) {
          finalizeBestFix();
        } else if (!finished) {
          finished = true;
          stopGeoWatch();
          setIsLocating(false);
          setGeoError(
            'Tiempo de espera agotado buscando tu ubicación. Enciende el GPS, permite el acceso y pulsa Detectar GPS.'
          );
        }
      }, MAX_REFINE_MS);

      geoWatchIdRef.current = navigator.geolocation.watchPosition(
        (pos) => {
          acceptFix(pos);
        },
        (err) => {
          // Si el usuario denegó permiso (code 1), fallar de inmediato; si fue error temporal de alta precisión,
          // intentar lectura estándar antes de rendirse
          if (err.code === 1 || bestFix) {
            handleTerminalError(err);
            return;
          }
          navigator.geolocation.getCurrentPosition(
            (pos) => {
              acceptFix(pos);
              finalizeBestFix();
            },
            (fallbackErr) => {
              handleTerminalError(fallbackErr);
            },
            {
              enableHighAccuracy: false,
              timeout: 5000,
              maximumAge: 30000,
            }
          );
        },
        {
          enableHighAccuracy: true,
          timeout: 9000,
          maximumAge: 0,
        }
      );
    },
    [stopGeoWatch, reverseGeocodeAddress]
  );

  // Solo auto-geolocalizar en silencio al abrir /carta si el permiso YA estaba concedido antes (evita popup en frío)
  useEffect(() => {
    if (initialLocateTriggeredRef.current || userCoords) return;
    initialLocateTriggeredRef.current = true;
    if (typeof navigator !== 'undefined' && navigator.permissions?.query) {
      navigator.permissions
        .query({ name: 'geolocation' as PermissionName })
        .then((status) => {
          if (status.state === 'granted') {
            requestUserLocation(true);
          }
        })
        .catch(() => {
          // Permissions API no soporta geolocation en este navegador: se pedirá al pulsar el botón
        });
    }
  }, [userCoords, requestUserLocation]);

  // Si ocurre un error de GPS durante el modal inicial, abrir automáticamente el buscador + mapa manual
  useEffect(() => {
    if (geoError && onboardingOpen && onboardingStep === 'delivery_location') {
      setShowManualMap(true);
    }
  }, [geoError, onboardingOpen, onboardingStep]);

  // Reiniciar el intento automático de Paso 2 cada vez que se cierra el drawer
  useEffect(() => {
    if (!drawerOpen) {
      step2AutoLocateDoneRef.current = false;
    }
  }, [drawerOpen]);

  // Al entrar a Entrega y Pago en modo Delivery, intentar UNA sola vez solo si no pasó por el onboarding
  useEffect(() => {
    if (
      drawerOpen &&
      checkoutStep === 'entrega_pago' &&
      deliveryType === 'delivery' &&
      !userCoords &&
      !onboardingCompleted &&
      !step2AutoLocateDoneRef.current
    ) {
      step2AutoLocateDoneRef.current = true;
      requestUserLocation(false);
    }
  }, [drawerOpen, checkoutStep, deliveryType, userCoords, onboardingCompleted, requestUserLocation]);

  // Auto-detectar datos registrados del cliente (desde cuentas locales, CRM o servidor Node.js)
  useEffect(() => {
    const rawPhone = String(initialPhone || '').trim();
    if (!rawPhone && !initialChatId) return;
    const last9 = rawPhone.replace(/\D/g, '').slice(-9);
    const hasRegularPhone = last9.length === 9 && !/^\d{16,}$/.test(rawPhone.replace(/\D/g, ''));

    // 1) Buscar en cuentas de tienda / CRM locales
    if (hasRegularPhone) {
      const acc = allCustomerAccounts.find(
        (a) => String(a.phone || '').replace(/\D/g, '').slice(-9) === last9
      );
      if (acc) {
        setMatchedAccountName(acc.fullName);
        if (!customerName) setCustomerName(acc.fullName);
        if (!customerPhoneInput) setCustomerPhoneInput(acc.phone);
        if (!customerDni && acc.dni) setCustomerDni(acc.dni);
        if (!customerEmail && acc.email) setCustomerEmail(acc.email);
        const defAddr = (acc.addresses || []).find((a) => a.isDefault) || (acc.addresses || [])[0];
        if (!address && defAddr?.streetAddress) setAddress(defAddr.streetAddress);
        if (!reference && defAddr?.reference) setReference(defAddr.reference);
        return;
      }
      const crm = customers.find(
        (c) => String(c.whatsapp || '').replace(/\D/g, '').slice(-9) === last9
      );
      if (crm) {
        setMatchedAccountName(crm.fullName);
        if (!customerName) setCustomerName(crm.fullName);
        if (!customerPhoneInput) setCustomerPhoneInput(crm.whatsapp);
        if (!customerDni && crm.dni) setCustomerDni(crm.dni);
        if (!customerEmail && crm.email) setCustomerEmail(crm.email);
        if (!address && crm.address) setAddress(crm.address);
        if (!reference && crm.reference) setReference(crm.reference);
      }
    }

    // 2) Consultar al servidor Node.js por si el cliente se registró por el Bot (incluye soporte BSUID iPhone)
    let cancelled = false;
    const applyRemoteCustomer = (c: {
      fullName?: string;
      phone?: string;
      dni?: string;
      email?: string;
      address?: string;
      reference?: string;
    }) => {
      if (cancelled || !c) return;
      if (c.fullName) {
        setMatchedAccountName((prev) => prev || c.fullName || null);
        setCustomerName((prev) => prev || c.fullName || '');
      }
      const formattedPhone = formatDisplayPhone(c.phone);
      if (formattedPhone) setCustomerPhoneInput((prev) => prev || formattedPhone);
      if (c.dni) setCustomerDni((prev) => prev || c.dni || '');
      if (c.email) setCustomerEmail((prev) => prev || c.email || '');
      if (c.address) setAddress((prev) => prev || c.address || '');
      if (c.reference) setReference((prev) => prev || c.reference || '');
    };

    // 2A) Respaldo PHP (siempre disponible en el hosting, no depende del servidor Node)
    const phpQs = new URLSearchParams({ action: 'customer' });
    if (rawPhone) phpQs.set('phone', rawPhone);
    if (initialChatId) phpQs.set('chat', String(initialChatId).trim());
    fetch(`/api/carta-wa.php?${phpQs.toString()}`, { cache: 'no-store' })
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (data?.ok && data.customer) applyRemoteCustomer(data.customer);
      })
      .catch(() => {
        // silencioso
      });

    const waCfg = loadWhatsAppConfig();
    const qs = new URLSearchParams();
    if (rawPhone) qs.set('phone', rawPhone);
    if (initialChatId) qs.set('chatId', String(initialChatId).trim());
    const endpoint = buildWhatsAppEndpoint(
      waCfg.realtimeServerUrl,
      `/api/whatsapp/webview-customer?${qs.toString()}`
    );
    fetch(endpoint, { cache: 'no-store' })
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (cancelled || !data?.ok || !data.customer) return;
        const c = data.customer;
        if (typeof c.points === 'number') {
          setServerLoyaltyPoints(Math.max(0, Number(c.points)));
        }
        if (c.fullName) {
          setMatchedAccountName(c.fullName);
          setCustomerName((prev) => prev || c.fullName);
        }
        const formattedPhone = formatDisplayPhone(c.phone);
        if (formattedPhone) setCustomerPhoneInput((prev) => prev || formattedPhone);
        if (c.dni) setCustomerDni((prev) => prev || c.dni);
        if (c.email) setCustomerEmail((prev) => prev || c.email);
        if (c.address) setAddress((prev) => prev || c.address);
        if (c.reference) setReference((prev) => prev || c.reference);
      })
      .catch(() => {
        // silencioso si el servidor Node no responde
      });

    return () => {
      cancelled = true;
    };
  }, [initialPhone, initialChatId, allCustomerAccounts, customers]);

  // Métodos de pago REALMENTE configurados y activados en Configuración → Datos Fiscales y QR
  const culqiConfig = companyInfo.culqiConfig;
  const activeCulqiKey = resolveCulqiPublicKey(culqiConfig);
  const hasRealCulqi = Boolean(culqiConfig?.enabled && isRealCulqiPublicKey(activeCulqiKey));
  const mercadoPagoConfig = companyInfo.mercadoPagoConfig;
  const hasMercadoPago = Boolean(
    mercadoPagoConfig?.enabled &&
      (companyInfo.checkoutPaymentMethods?.mercadoPagoEnabled ?? mercadoPagoConfig.enabled)
  );
  const flowConfig = companyInfo.flowConfig;
  const hasFlow = Boolean(
    flowConfig?.enabled &&
      (companyInfo.checkoutPaymentMethods?.flowEnabled ?? flowConfig.enabled)
  );

  const activeWallets = useMemo(() => {
    const list = companyInfo.wallets || [];
    const byBranch = list.filter((w) => !w.branchId || w.branchId === selectedTenantId);
    return byBranch.length > 0 ? byBranch : list;
  }, [companyInfo.wallets, selectedTenantId]);

  const activeBankAccounts = useMemo(() => companyInfo.bankAccounts || [], [companyInfo.bankAccounts]);

  const enabledPaymentMethods = useMemo(() => {
    const cfg = companyInfo.checkoutPaymentMethods || {};
    const methods: Array<{ id: ActivePaymentOptionId; label: string; subtitle: string }> = [];

    if (hasFlow && flowConfig) {
      methods.push({
        id: 'flow',
        label: 'Yape / Plin / Tarjeta (Flow)',
        subtitle: 'Aprobación en 1 toque sin código OTP',
      });
    }
    if (hasMercadoPago && mercadoPagoConfig) {
      methods.push({
        id: 'mercadopago',
        label: 'Mercado Pago (Yape / Tarjetas)',
        subtitle:
          mercadoPagoConfig.yapeEnabled !== false
            ? 'Paga con Yape o Tarjeta al instante'
            : 'Pago inmediato seguro (Checkout Pro)',
      });
    }
    if (cfg.culqiEnabled !== false && culqiConfig?.enabled) {
      methods.push({
        id: 'culqi',
        label: 'Tarjeta / Yape Online',
        subtitle: hasRealCulqi ? 'Pago inmediato seguro (Culqi)' : 'Pasarela Culqi (Prueba)',
      });
    }
    if (cfg.walletsEnabled !== false && activeWallets.length > 0) {
      methods.push({
        id: 'yape_plin',
        label: activeWallets.map((w) => w.provider).slice(0, 2).join(' / '),
        subtitle: 'QR y número oficial',
      });
    }
    if (cfg.bankTransferEnabled !== false && activeBankAccounts.length > 0) {
      methods.push({
        id: 'transferencia',
        label: 'Transferencia',
        subtitle: 'Cuenta bancaria / CCI',
      });
    }
    if (cfg.cashEnabled === true) {
      methods.push({
        id: 'efectivo',
        label: 'Pago contra entrega',
        subtitle: 'Efectivo, Yape o Tarjeta (POS) al recibir',
      });
    }

    // Fallback seguro si no hay ningún método habilitado explícitamente
    if (methods.length === 0) {
      if (flowConfig?.enabled) {
        methods.push({
          id: 'flow',
          label: 'Yape / Plin / Tarjeta (Flow)',
          subtitle: 'Aprobación en 1 toque sin código OTP',
        });
      } else if (mercadoPagoConfig?.enabled) {
        methods.push({
          id: 'mercadopago',
          label: 'Mercado Pago (Yape / Tarjetas)',
          subtitle: 'Paga con Yape o Tarjeta al instante',
        });
      } else if (culqiConfig?.enabled) {
        methods.push({ id: 'culqi', label: 'Tarjeta / Yape Online', subtitle: 'Culqi' });
      } else if (activeWallets.length > 0) {
        methods.push({ id: 'yape_plin', label: 'Yape / Plin', subtitle: 'Billetera digital' });
      } else {
        methods.push({
          id: 'efectivo',
          label: 'Pago contra entrega',
          subtitle: 'Efectivo, Yape o Tarjeta (POS) al recibir',
        });
      }
    }
    return methods;
  }, [
    companyInfo.checkoutPaymentMethods,
    hasFlow,
    flowConfig,
    hasMercadoPago,
    mercadoPagoConfig,
    culqiConfig?.enabled,
    hasRealCulqi,
    activeWallets,
    activeBankAccounts,
  ]);

  const [selectedPayment, setSelectedPayment] = useState<ActivePaymentOptionId>(
    () => initialDraft.selectedPayment || enabledPaymentMethods[0]?.id || 'mercadopago'
  );

  // Asegurar que el método seleccionado siempre pertenezca a los métodos realmente habilitados
  useEffect(() => {
    if (enabledPaymentMethods.length === 0) return;
    const stillEnabled = enabledPaymentMethods.some((m) => m.id === selectedPayment);
    if (!stillEnabled) {
      setSelectedPayment(enabledPaymentMethods[0].id);
    }
  }, [enabledPaymentMethods, selectedPayment]);

  // Verificar retorno desde Mercado Pago Checkout Pro en la Carta Express / Webview
  useEffect(() => {
    const mpRet = readMercadoPagoReturnParams();
    if (!mpRet.isReturn) return;
    clearMercadoPagoReturnParams();

    let savedPending: Order | null = null;
    try {
      const raw = sessionStorage.getItem('kh_wv_mp_pending_order');
      if (raw) savedPending = JSON.parse(raw);
    } catch {
      savedPending = null;
    }

    if (mpRet.status === 'failure' || mpRet.status === 'rejected') {
      setDrawerOpen(true);
      setCheckoutStep('entrega_pago');
      setPaymentError('El pago en Mercado Pago fue cancelado o rechazado. Puedes intentarlo nuevamente.');
      dispatchToast(
        'Pago no completado',
        'El pago en Mercado Pago fue cancelado o rechazado. Tu carrito sigue intacto.',
        'warning'
      );
      return;
    }

    if (mpRet.paymentId) {
      void (async () => {
        const verifyRes = await verifyMercadoPagoPayment({
          config: mercadoPagoConfig,
          paymentId: mpRet.paymentId,
          orderId: mpRet.orderId || savedPending?.id || '',
          orderNumber: savedPending?.orderNumber || '',
        });
        if (verifyRes.ok) {
          const ref = verifyRes.reference || `MP-${mpRet.paymentId}`;
          const targetId = verifyRes.orderId || mpRet.orderId || savedPending?.id || '';
          if (targetId) {
            markOrderPaid(targetId, {
              paymentMethod: 'mercadopago',
              mercadoPagoReference: ref,
              silent: true,
            });
          }
          const confirmed: Order | null = verifyRes.order
            ? { ...verifyRes.order, paymentStatus: 'pagado', paymentMethod: 'mercadopago', mercadoPagoReference: ref }
            : savedPending
              ? { ...savedPending, paymentStatus: 'pagado', paymentMethod: 'mercadopago', mercadoPagoReference: ref }
              : null;

          try {
            sessionStorage.removeItem('kh_wv_mp_pending_order');
          } catch {
            // noop
          }
          if (confirmed) {
            setConfirmedOrder(confirmed);
            setPaymentRefUsed(ref);
            setDrawerOpen(true);
          }
          setCart([]);
          setAppliedCouponCode(null);
          setCouponInput('');
          setCouponError(null);
          clearWebviewDraft();
          dispatchToast(
            '¡Pago confirmado con Mercado Pago!',
            `Tu pago (${ref}) fue aprobado y tu pedido pasó automáticamente a cocina.`,
            'success'
          );
        } else if (verifyRes.status === 'pending' || verifyRes.status === 'in_process' || mpRet.status === 'pending') {
          dispatchToast(
            'Pago en proceso',
            'Mercado Pago está validando tu pago. Te avisaremos apenas se confirme.',
            'info'
          );
        } else {
          setDrawerOpen(true);
          setCheckoutStep('entrega_pago');
          setPaymentError(verifyRes.errorMessage || 'No se pudo confirmar el pago en Mercado Pago.');
        }
      })();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Verificar retorno desde Flow Perú (Yape One Shot / Plin QR / Tarjeta) en Carta Webview
  useEffect(() => {
    const flowRet = readFlowReturnParams();
    if (!flowRet.isReturn) return;
    clearFlowReturnParams();

    let savedPending: Order | null = null;
    try {
      const raw = sessionStorage.getItem('kh_wv_flow_pending_order');
      if (raw) savedPending = JSON.parse(raw);
    } catch {
      savedPending = null;
    }

    if (flowRet.status === 'rejected') {
      setDrawerOpen(true);
      setCheckoutStep('entrega_pago');
      setPaymentError('El pago en Flow fue cancelado o rechazado. Puedes intentarlo nuevamente.');
      dispatchToast('Pago no completado', 'El pago en Flow fue cancelado o rechazado. Tu carrito sigue guardado.', 'warning');
      return;
    }

    const handleFlowSuccess = (ref: string, targetId: string, serverOrd?: Order | null) => {
      if (targetId) {
        markOrderPaid(targetId, {
          paymentMethod: 'flow',
          flowReference: ref,
          silent: true,
        });
      }
      const confirmed: Order | null = serverOrd
        ? { ...serverOrd, paymentStatus: 'pagado', paymentMethod: 'flow', flowReference: ref }
        : savedPending
          ? { ...savedPending, paymentStatus: 'pagado', paymentMethod: 'flow', flowReference: ref }
          : null;
      try {
        sessionStorage.removeItem('kh_wv_flow_pending_order');
      } catch {
        // noop
      }
      if (confirmed) {
        setConfirmedOrder(confirmed);
        setPaymentRefUsed(ref);
        setDrawerOpen(true);
      }
      setCart([]);
      setAppliedCouponCode(null);
      setAppliedRewardId(null);
      setCouponInput('');
      setCouponError(null);
      clearWebviewDraft();
      dispatchToast(
        '¡Pago confirmado con Flow!',
        `Tu pago (${ref}) fue aprobado y tu pedido pasó automáticamente a cocina.`,
        'success'
      );
    };

    if (flowRet.status === 'paid') {
      const ref = flowRet.reference || `FLOW-${flowRet.token.slice(0, 10)}`;
      handleFlowSuccess(ref, flowRet.orderId || savedPending?.id || '');
      return;
    }

    if (flowRet.token) {
      void (async () => {
        const vRes = await verifyFlowPayment({
          config: flowConfig,
          token: flowRet.token,
          orderId: flowRet.orderId || savedPending?.id || '',
        });
        if (vRes.ok) {
          handleFlowSuccess(
            vRes.reference || flowRet.reference || `FLOW-${vRes.flowOrder || flowRet.token}`,
            vRes.orderId || flowRet.orderId || savedPending?.id || '',
            vRes.order
          );
        } else if (vRes.status === 'pending') {
          dispatchToast(
            'Pago en proceso',
            'Flow está validando tu pago. Te confirmaremos automáticamente apenas se acredite.',
            'info'
          );
        } else {
          setDrawerOpen(true);
          setCheckoutStep('entrega_pago');
          setPaymentError(vRes.errorMessage || 'El pago en Flow no fue aprobado.');
        }
      })();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const [cashOnDeliveryMethod, setCashOnDeliveryMethod] = useState<CashOnDeliverySubMethod>(
    () => initialDraft.cashOnDeliveryMethod || 'efectivo'
  );
  const [culqiFlow, setCulqiFlow] = useState<CulqiPreferredFlow>(() =>
    culqiConfig?.yapeEnabled !== false ? 'yape_express' : 'tarjeta'
  );
  const [mpSubFlow, setMpSubFlow] = useState<'yape' | 'card'>(() =>
    mercadoPagoConfig?.yapeEnabled !== false ? 'yape' : 'card'
  );
  const [mpYapePhone, setMpYapePhone] = useState<string>(() =>
    String(initialDraft.customerPhoneInput || initialPhone || '')
      .replace(/\D/g, '')
      .replace(/^51(?=\d{9}$)/, '')
      .slice(0, 9)
  );
  const [mpYapeOtp, setMpYapeOtp] = useState<string>('');

  // Sincronizar celular Yape con el teléfono del cliente si aún está vacío
  useEffect(() => {
    if (mpYapePhone.trim()) return;
    const cleaned = String(customerPhoneInput || initialPhone || '')
      .replace(/\D/g, '')
      .replace(/^51(?=\d{9}$)/, '')
      .slice(0, 9);
    if (cleaned.length === 9 && cleaned.startsWith('9')) {
      setMpYapePhone(cleaned);
    }
  }, [customerPhoneInput, initialPhone, mpYapePhone]);

  // Precargar SDK MercadoPago.js v2 en segundo plano cuando el usuario selecciona Mercado Pago Yape
  useEffect(() => {
    if (selectedPayment === 'mercadopago' && mpSubFlow === 'yape' && hasMercadoPago) {
      void ensureMercadoPagoSdkLoaded();
    }
  }, [selectedPayment, mpSubFlow, hasMercadoPago]);

  // Persistir borrador del carrito y datos de checkout en sessionStorage (sobrevive al salto a Yape/Plin)
  useEffect(() => {
    if (confirmedOrder) return;
    try {
      const draft: WebviewCheckoutDraft = {
        ts: Date.now(),
        draftIdentity: currentCustomerIdentity || undefined,
        cart,
        deliveryType,
        address,
        reference,
        customerName,
        customerPhoneInput,
        selectedPayment,
        cashOnDeliveryMethod,
        operationCode,
        cashTendered,
        userCoords,
        geoAccuracy,
        onboardingCompleted,
      };
      sessionStorage.setItem(WV_DRAFT_STORAGE_KEY, JSON.stringify(draft));
    } catch {
      // noop
    }
  }, [
    confirmedOrder,
    cart,
    deliveryType,
    address,
    reference,
    customerName,
    customerPhoneInput,
    selectedPayment,
    cashOnDeliveryMethod,
    operationCode,
    cashTendered,
    userCoords,
    geoAccuracy,
    onboardingCompleted,
  ]);

  // Volver al Paso 1 si el carrito se vacía
  useEffect(() => {
    if (cart.length === 0 && checkoutStep !== 'comanda') {
      setCheckoutStep('comanda');
    }
  }, [cart.length, checkoutStep]);

  // Registrar avance al Paso 2 (Entrega y Pago)
  useEffect(() => {
    if (drawerOpen && checkoutStep === 'entrega_pago' && cart.length > 0 && !paymentStepTrackedRef.current) {
      paymentStepTrackedRef.current = true;
      trackWebviewEvent({
        eventType: 'checkout_step_payment',
        branchId: selectedTenantId,
        hasPhone: Boolean(initialPhone),
      });
    }
  }, [drawerOpen, checkoutStep, cart.length, selectedTenantId, initialPhone]);

  const handleCopyText = async (text: string, label: string) => {
    const clean = String(text || '').trim();
    if (!clean) return;
    try {
      if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
        await navigator.clipboard.writeText(clean);
      } else {
        const ta = document.createElement('textarea');
        ta.value = clean;
        ta.style.position = 'fixed';
        ta.style.opacity = '0';
        document.body.appendChild(ta);
        ta.select();
        document.execCommand('copy');
        document.body.removeChild(ta);
      }
      dispatchToast('Copiado', `${label}: ${clean}`, 'success');
    } catch {
      dispatchToast('No se pudo copiar', `Copia manualmente: ${clean}`, 'warning');
    }
  };

  useEffect(() => {
    if (!enabledPaymentMethods.some((m) => m.id === selectedPayment) && enabledPaymentMethods[0]) {
      setSelectedPayment(enabledPaymentMethods[0].id);
    }
  }, [enabledPaymentMethods, selectedPayment]);

  const visibleProducts = useMemo(() => {
    return (products || []).filter((p) => !p.hideInStorefront);
  }, [products]);

  const activeCategories = useMemo(() => {
    const usedSet = new Set(visibleProducts.map((p) => p.category).filter(Boolean));
    const defaultLabels: Record<string, string> = {
      pizzas: 'Pizzas',
      combos: 'Combos',
      entradas: 'Entradas',
      bebidas: 'Bebidas',
      postres: 'Postres',
    };
    const storedById = new Map<string, ProductCategoryItem>();
    for (const sc of storedCategories) {
      storedById.set(sc.id, sc);
    }

    // Respetar el orden base de las categorías definidas en Productos y luego agregar las que solo existan en productos
    const orderedIds: string[] = [];
    for (const sc of storedCategories) {
      if (sc.enabled !== false && usedSet.has(sc.id)) {
        orderedIds.push(sc.id);
      }
    }
    for (const catId of usedSet) {
      if (!orderedIds.includes(catId)) {
        const def = storedById.get(catId);
        if (!def || def.enabled !== false) {
          orderedIds.push(catId);
        }
      }
    }

    const mapped = orderedIds.map((catId) => {
      const def = storedById.get(catId);
      return {
        id: catId,
        name:
          def?.name?.trim() ||
          defaultLabels[catId] ||
          catId.charAt(0).toUpperCase() + catId.slice(1).replace(/[-_]/g, ' '),
        imageUrl: def?.imageUrl,
        icon: def?.icon,
        iconType: def?.iconType,
        iconSvg: def?.iconSvg,
        iconImageUrl: def?.iconImageUrl,
        iconColor: def?.iconColor,
        iconBgColor: def?.iconBgColor,
      };
    });
    return sortCategoriesByCartaOrder(mapped, cartaConfig.categoryOrder);
  }, [visibleProducts, storedCategories, cartaConfig.categoryOrder]);

  const categorySliderItems = useMemo(() => {
    const firstImageByCat = new Map<string, string>();
    for (const p of visibleProducts) {
      if (p.category && p.imageUrl && !firstImageByCat.has(p.category)) {
        firstImageByCat.set(p.category, p.imageUrl);
      }
    }
    const items = activeCategories.map((c) => ({
      id: c.id,
      name: c.name,
      image: c.imageUrl || firstImageByCat.get(c.id) || '',
      icon: c.icon,
      iconType: c.iconType,
      iconSvg: c.iconSvg,
      iconImageUrl: c.iconImageUrl,
      iconColor: c.iconColor,
      iconBgColor: c.iconBgColor,
    }));
    if (cartaConfig.showAllCategoryTab) {
      return [
        {
          id: 'all',
          name: 'Todos',
          image: '',
          icon: undefined,
          iconType: undefined,
          iconSvg: undefined,
          iconImageUrl: undefined,
          iconColor: undefined,
          iconBgColor: undefined,
        },
        ...items,
      ];
    }
    return items;
  }, [activeCategories, visibleProducts, cartaConfig.showAllCategoryTab]);

  useEffect(() => {
    if (!cartaConfig.showAllCategoryTab && selectedCategory === 'all' && activeCategories.length > 0) {
      setSelectedCategory(activeCategories[0].id);
    }
  }, [cartaConfig.showAllCategoryTab, selectedCategory, activeCategories]);

  const cartQtyByProductId = useMemo(() => {
    const map: Record<string, number> = {};
    for (const item of cart) {
      map[item.productId] = (map[item.productId] || 0) + item.quantity;
    }
    return map;
  }, [cart]);

  const filteredProducts = useMemo(() => {
    const q = deferredSearchTerm.trim().toLowerCase();
    const matches = visibleProducts.filter((p) => {
      if (selectedCategory !== 'all' && p.category !== selectedCategory) return false;
      if (q && !`${p.name || ''} ${p.description || ''}`.toLowerCase().includes(q)) return false;
      return true;
    });
    // Priorizar productos con badge destacado arriba del pliegue cuando se muestra "Todos"
    if (selectedCategory === 'all') {
      return [...matches].sort((a, b) => {
        const aBadge = a.badge?.trim() ? 1 : 0;
        const bBadge = b.badge?.trim() ? 1 : 0;
        return bBadge - aBadge;
      });
    }
    return matches;
  }, [visibleProducts, selectedCategory, deferredSearchTerm]);

  const [catalogHydrated, setCatalogHydrated] = useState<boolean>(
    () => products.length > 0 || isKeyHydratedFromServer('kh_catalog_products')
  );

  useEffect(() => {
    if (catalogHydrated) return;
    if (products.length > 0 || isKeyHydratedFromServer('kh_catalog_products')) {
      setCatalogHydrated(true);
      return;
    }
    const onHydrated = () => {
      if (isKeyHydratedFromServer('kh_catalog_products')) {
        setCatalogHydrated(true);
      }
    };
    window.addEventListener('kh:keys-hydrated', onHydrated);
    window.addEventListener('kh:initial-reconcile-complete', onHydrated);
    const fallbackTimer = window.setTimeout(() => setCatalogHydrated(true), 1800);
    return () => {
      window.removeEventListener('kh:keys-hydrated', onHydrated);
      window.removeEventListener('kh:initial-reconcile-complete', onHydrated);
      window.clearTimeout(fallbackTimer);
    };
  }, [catalogHydrated, products.length]);

  const isCatalogLoading = !catalogHydrated && products.length === 0;
  const isSearchPending = searchTerm.trim() !== deferredSearchTerm.trim();

  // Precargar en paralelo las 2 primeras imágenes LCP (incluso mientras el modal inicial está abierto)
  useEffect(() => {
    if (typeof document === 'undefined' || filteredProducts.length === 0) return;
    const topUrls = filteredProducts
      .slice(0, 2)
      .map((p) => optimizeImageUrl(p.imageUrl, 420))
      .filter((u): u is string => Boolean(u && !u.startsWith('data:')));
    const createdLinks: HTMLLinkElement[] = [];
    topUrls.forEach((href) => {
      if (document.querySelector(`link[rel="preload"][href="${href.replace(/"/g, '\\"')}"]`)) return;
      const link = document.createElement('link');
      link.rel = 'preload';
      link.as = 'image';
      link.href = href;
      document.head.appendChild(link);
      createdLinks.push(link);
    });
    return () => {
      createdLinks.forEach((l) => l.remove());
    };
  }, [filteredProducts]);

  const getProductDisplayPrice = (product: Product): { price: number; isFrom: boolean; compareAt?: number } => {
    const enabledSizes = (product.sizes || []).filter((s) => s.enabled !== false);
    if (product.hasSizes && enabledSizes.length > 0) {
      const prices = enabledSizes.map((s) => resolveSizePrice(product, s, selectedTenantId));
      const minP = Math.min(...prices);
      const maxP = Math.max(...prices);
      return {
        price: minP,
        isFrom: maxP > minP,
        compareAt: resolveProductCompareAtPrice(product, selectedTenantId),
      };
    }
    return {
      price: resolveProductBasePrice(product, selectedTenantId),
      isFrom: false,
      compareAt: resolveProductCompareAtPrice(product, selectedTenantId),
    };
  };

  const productNeedsCustomizer = (product: Product): boolean => {
    if (product.productType === 'half_and_half' || product.productType === 'apparel') return true;
    const enabledSizes = (product.sizes || []).filter((s) => s.enabled !== false);
    if (product.hasSizes && enabledSizes.length > 0) return true;
    const enabledGroups = (product.subOptions || []).filter(
      (g) => g && g.enabled !== false && Array.isArray(g.choices) && g.choices.length > 0
    );
    if (enabledGroups.length > 0) return true;
    const enabledExtras = (product.allowedExtras || []).filter((e) => e && e.enabled !== false);
    if (enabledExtras.length > 0) return true;
    return false;
  };

  const handleQuickAddOrCustomize = (product: Product, forceOpenModal = false) => {
    if (!resolveProductAvailability(product, selectedTenantId)) {
      dispatchToast('Producto agotado', `${product.name} no está disponible en ${currentBranch?.name || 'esta sede'}.`, 'warning');
      return;
    }
    if (forceOpenModal || productNeedsCustomizer(product)) {
      trackWebviewEvent({
        eventType: 'product_view',
        branchId: selectedTenantId,
        hasPhone: Boolean(initialPhone),
        productId: product.id,
        productName: product.name,
      });
      setCustomizingProduct(product);
      return;
    }
    const unitPrice = resolveProductBasePrice(product, selectedTenantId);
    const newItem: OrderItem = {
      itemId: `wv_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      productId: product.id,
      productName: product.name,
      productImage: product.imageUrl || '',
      subOptions: [],
      extras: [],
      unitPrice,
      quantity: 1,
      totalPrice: unitPrice,
    };
    handleAddToCart(newItem);
  };

  const handleAddToCart = (item: OrderItem) => {
    trackWebviewEvent({
      eventType: 'add_to_cart',
      branchId: selectedTenantId,
      hasPhone: Boolean(initialPhone),
      productId: item.productId,
      productName: item.productName,
    });
    behaviorCaptureRef.current?.markAddedToCart();
    setConfirmedOrder(null);
    setPaymentError(null);
    setCart((prev) => {
      const sig = JSON.stringify({
        productId: item.productId,
        sizeId: item.size?.id || '',
        half: item.halfAndHalf ? `${item.halfAndHalf.firstHalfId}|${item.halfAndHalf.secondHalfId}` : '',
        sub: (item.subOptions || []).map((s) => `${s.groupId}:${s.choiceId}:${s.quantity || 1}`).sort(),
        ext: (item.extras || []).map((e) => `${e.id}:${e.quantity}`).sort(),
        notes: item.notes || '',
      });
      const idx = prev.findIndex((existing) => {
        const exSig = JSON.stringify({
          productId: existing.productId,
          sizeId: existing.size?.id || '',
          half: existing.halfAndHalf ? `${existing.halfAndHalf.firstHalfId}|${existing.halfAndHalf.secondHalfId}` : '',
          sub: (existing.subOptions || []).map((s) => `${s.groupId}:${s.choiceId}:${s.quantity || 1}`).sort(),
          ext: (existing.extras || []).map((e) => `${e.id}:${e.quantity}`).sort(),
          notes: existing.notes || '',
        });
        return exSig === sig;
      });
      if (idx !== -1) {
        const next = [...prev];
        const mergedQty = next[idx].quantity + item.quantity;
        next[idx] = {
          ...next[idx],
          quantity: mergedQty,
          totalPrice: Number((next[idx].unitPrice * mergedQty).toFixed(2)),
        };
        return next;
      }
      return [...prev, item];
    });
    dispatchToast('Agregado a tu comanda', `${item.quantity}x ${item.productName}`, 'success');
  };

  const updateCartItemQty = (itemId: string, delta: number) => {
    if (confirmedOrder) return;
    setCart((prev) =>
      prev
        .map((it) => {
          if (it.itemId !== itemId) return it;
          const nextQty = it.quantity + delta;
          if (nextQty <= 0) return null;
          return {
            ...it,
            quantity: nextQty,
            totalPrice: Number((it.unitPrice * nextQty).toFixed(2)),
          };
        })
        .filter((x): x is OrderItem => x !== null)
    );
  };

  const totalItemsCount = useMemo(() => cart.reduce((acc, it) => acc + it.quantity, 0), [cart]);
  const subtotal = useMemo(
    () => Number(cart.reduce((acc, it) => acc + Number(it.totalPrice || it.unitPrice * it.quantity), 0).toFixed(2)),
    [cart]
  );

  // Ranking de sucursales por cercanía GPS y evaluación de cobertura delivery
  const branchesByDistance = useMemo(() => {
    return availableTenants
      .map((tenant) => {
        const branchLat = tenant.operations?.latitude ?? -11.93605;
        const branchLng = tenant.operations?.longitude ?? -77.05432;
        const distanceKm = userCoords
          ? calculateHaversineKm(userCoords.lat, userCoords.lng, branchLat, branchLng)
          : null;
        const coverage = userCoords
          ? evaluateBranchCoverage([userCoords.lng, userCoords.lat], tenant)
          : null;
        return { tenant, distanceKm, coverage };
      })
      .sort((a, b) => {
        if (a.distanceKm !== null && b.distanceKm !== null) {
          return a.distanceKm - b.distanceKm;
        }
        return 0;
      });
  }, [availableTenants, userCoords]);

  const nearestBranchInfo = branchesByDistance[0] || null;
  const activeBranchDistanceInfo = useMemo(
    () => branchesByDistance.find((b) => b.tenant.id === selectedTenantId) || null,
    [branchesByDistance, selectedTenantId]
  );

  // Seleccionar automáticamente el local más cercano (o el de mejor cobertura en delivery) al detectar GPS
  useEffect(() => {
    if (isTableQrMode || !userCoords || hasManualBranchSelectionRef.current || branchesByDistance.length === 0) {
      return;
    }

    let targetTenantId: string | null = null;
    if (deliveryType === 'delivery') {
      const best = findBestBranchForPoint([userCoords.lng, userCoords.lat], availableTenants);
      targetTenantId =
        best.anyCovered && best.matchedTenant
          ? best.matchedTenant.id
          : (branchesByDistance[0]?.tenant.id ?? null);
    } else {
      targetTenantId = branchesByDistance[0]?.tenant.id ?? null;
    }

    if (targetTenantId && targetTenantId !== selectedTenantId) {
      setSelectedTenantId(targetTenantId);
    }
  }, [isTableQrMode, userCoords, branchesByDistance, deliveryType, availableTenants, selectedTenantId]);

  const deliveryComputation = useMemo(() => {
    const comp = calculateDynamicDeliveryFee({
      orderMode: deliveryType === 'recojo' ? 'pickup' : 'delivery',
      distanceKm: activeBranchDistanceInfo?.distanceKm ?? null,
      branchMaxRadiusKm: currentBranch?.operations?.deliveryRadiusKm || 6,
      cartSubtotal: subtotal,
      tariff: currentBranch?.operations?.deliveryTariff || companyInfo.deliveryTariff,
      hasDelivery: currentBranch?.operations?.hasDelivery,
      shippingScope: currentBranch?.operations?.shippingScope,
    });
    // Respetar estrictamente tanto el radio máximo como el polígono de cobertura (geofence.ts)
    if (deliveryType === 'delivery' && activeBranchDistanceInfo?.coverage) {
      if (!activeBranchDistanceInfo.coverage.covered) {
        return {
          ...comp,
          isOutOfRange: true,
          matchedBracketLabel:
            activeBranchDistanceInfo.coverage.matchType === 'disabled'
              ? 'Esta sede no ofrece delivery (solo recojo)'
              : `Fuera de zona de cobertura (${activeBranchDistanceInfo.coverage.distanceKm.toFixed(1)} km > ${activeBranchDistanceInfo.coverage.maxRadiusKm} km máx.)`,
        };
      }
      return comp;
    }
    return comp;
  }, [
    deliveryType,
    activeBranchDistanceInfo,
    currentBranch,
    subtotal,
    companyInfo.deliveryTariff,
  ]);

  const effectiveDeliveryFee =
    deliveryType === 'recojo' || deliveryComputation.isOutOfRange
      ? 0
      : Number(deliveryComputation.feeSoles || 0);

  const couponEvaluation = useMemo(() => {
    if (!appliedCouponCode || subtotal <= 0) return null;
    return validateCoupon(appliedCouponCode, subtotal);
  }, [appliedCouponCode, subtotal, validateCoupon]);

  // Tarjeta de Fidelización 100% configurable desde el módulo Beneficios
  const isLoyaltyActive = Boolean(
    pointsConfig?.enabled && pointsConfig?.status !== 'paused' && pointsConfig?.showInCarta !== false
  );
  const cartaLoyaltyDisplayMode = pointsConfig?.cartaDisplayMode || 'floating_banner';
  const loyaltyGoal = Math.max(1, Number(pointsConfig?.stampsPerCardGoal || 8));
  const activeLoyaltyRewards = useMemo(
    () => (rewards || []).filter((r) => r.isActive !== false).sort((a, b) => a.pointsCost - b.pointsCost),
    [rewards]
  );

  const normalizedLoyaltyPhone9 = useMemo(() => {
    const raw =
      customerPhoneInput ||
      loyaltyPhoneLookup ||
      currentCustomer?.phone ||
      String(initialPhone || '');
    const digits = String(raw || '').replace(/\D+/g, '');
    return digits.length >= 9 ? digits.slice(-9) : '';
  }, [customerPhoneInput, loyaltyPhoneLookup, currentCustomer?.phone, initialPhone]);

  const matchedLoyaltyProfile = useMemo(() => {
    if (!normalizedLoyaltyPhone9) {
      if (currentCustomer) {
        return {
          account: currentCustomer,
          crmCustomer: null as (typeof customers)[number] | null,
          points: Math.max(0, Number(currentCustomer.points || 0)),
          identified: true,
        };
      }
      return {
        account: null as (typeof allCustomerAccounts)[number] | null,
        crmCustomer: null as (typeof customers)[number] | null,
        points: 0,
        identified: false,
      };
    }
    const matchedAcc =
      (currentCustomer &&
      String(currentCustomer.phone || '').replace(/\D+/g, '').slice(-9) === normalizedLoyaltyPhone9
        ? currentCustomer
        : (allCustomerAccounts || []).find(
            (a) => String(a.phone || '').replace(/\D+/g, '').slice(-9) === normalizedLoyaltyPhone9
          )) || null;
    const matchedCrm =
      (customers || []).find(
        (c) => String(c.whatsapp || '').replace(/\D+/g, '').slice(-9) === normalizedLoyaltyPhone9
      ) || null;
    const accPts = typeof matchedAcc?.points === 'number' ? matchedAcc.points : 0;
    const crmPts = typeof matchedCrm?.loyaltyPoints === 'number' ? matchedCrm.loyaltyPoints : 0;
    const accTime = matchedAcc?.updatedAt ? new Date(matchedAcc.updatedAt).getTime() : 0;
    const crmTime = matchedCrm?.updatedAt ? new Date(matchedCrm.updatedAt).getTime() : 0;
    const resolvedPoints =
      matchedAcc && matchedCrm
        ? crmTime > accTime
          ? crmPts
          : accPts
        : matchedAcc
        ? accPts
        : crmPts;
    return {
      account: matchedAcc,
      crmCustomer: matchedCrm,
      points: Math.max(0, Number(resolvedPoints || 0)),
      identified: true,
    };
  }, [normalizedLoyaltyPhone9, currentCustomer, allCustomerAccounts, customers]);

  // Consultar saldo real centralizado en el servidor (unifica WhatsApp, Instagram, Facebook y Web)
  useEffect(() => {
    if (!isLoyaltyActive || !normalizedLoyaltyPhone9) {
      setServerLoyaltyPoints(null);
      return;
    }
    let cancelled = false;
    const fetchServerPoints = async () => {
      try {
        const waCfg = loadWhatsAppConfig();
        const url = buildWhatsAppEndpoint(
          waCfg.realtimeServerUrl,
          `/api/whatsapp/webview-customer?phone=${encodeURIComponent(normalizedLoyaltyPhone9)}`
        );
        const resp = await fetch(url, { cache: 'no-store' });
        if (!resp.ok || cancelled) return;
        const data = await resp.json().catch(() => null);
        if (cancelled || !data?.ok) return;
        setServerLoyaltyPoints(Math.max(0, Number(data.customer?.points ?? 0)));
      } catch {
        // fallback al saldo local si el servidor no responde
      }
    };
    void fetchServerPoints();
    return () => {
      cancelled = true;
    };
  }, [isLoyaltyActive, normalizedLoyaltyPhone9, loyaltyModalOpen, confirmedOrder]);

  const customerLoyaltyPoints =
    serverLoyaltyPoints !== null ? serverLoyaltyPoints : matchedLoyaltyProfile.points;
  const isLoyaltyCardFull = customerLoyaltyPoints >= loyaltyGoal;
  const redeemableLoyaltyRewards = useMemo(
    () => activeLoyaltyRewards.filter((r) => customerLoyaltyPoints >= r.pointsCost),
    [activeLoyaltyRewards, customerLoyaltyPoints]
  );

  const appliedLoyaltyReward = useMemo(() => {
    if (!appliedRewardId || !isLoyaltyActive) return null;
    const found = activeLoyaltyRewards.find((r) => r.id === appliedRewardId) || null;
    if (!found || customerLoyaltyPoints < found.pointsCost) return null;
    return found;
  }, [appliedRewardId, isLoyaltyActive, activeLoyaltyRewards, customerLoyaltyPoints]);

  const rewardDiscount = useMemo(() => {
    if (!appliedLoyaltyReward || subtotal <= 0) return 0;
    return Number(calculateRewardDiscount(appliedLoyaltyReward, subtotal) || 0);
  }, [appliedLoyaltyReward, subtotal, calculateRewardDiscount]);

  const willEarnLoyaltyPoints = useMemo(() => {
    if (!isLoyaltyActive || pointsConfig.awardPointPerOrder === false) return 0;
    if (subtotal < Number(pointsConfig.minPurchaseAmountForPoint || 0)) return 0;
    return Math.max(1, Number(pointsConfig.pointsPerPurchase || 1));
  }, [isLoyaltyActive, pointsConfig.awardPointPerOrder, pointsConfig.minPurchaseAmountForPoint, pointsConfig.pointsPerPurchase, subtotal]);

  const couponDiscount = couponEvaluation?.valid ? Number(couponEvaluation.discountAmount || 0) : 0;
  const totalDiscount = Number(Math.min(subtotal, couponDiscount + rewardDiscount).toFixed(2));
  const discountedSubtotal = Number(Math.max(0, subtotal - totalDiscount).toFixed(2));
  const grandTotal = Number(Math.max(0, discountedSubtotal + effectiveDeliveryFee).toFixed(2));

  const handleApplyCoupon = () => {
    const code = couponInput.trim().toUpperCase();
    if (!code) {
      setCouponError('Ingresa un código de cupón.');
      return;
    }
    const res = validateCoupon(code, subtotal);
    if (!res.valid) {
      setCouponError(res.error || 'Cupón no válido o vencido.');
      setAppliedCouponCode(null);
      return;
    }
    setCouponError(null);
    setAppliedCouponCode(res.coupon?.code || code);
    setCouponInput(res.coupon?.code || code);
    dispatchToast('Cupón aplicado', `Descuento de ${formatSoles(res.discountAmount)} aplicado.`, 'success');
  };

  const handleRemoveCoupon = () => {
    setAppliedCouponCode(null);
    setCouponInput('');
    setCouponError(null);
  };

  const handleClearCart = () => {
    if (cart.length === 0) return;
    openNoticeModal({
      title: '¿Vaciar tu pedido?',
      message: 'Se eliminarán todos los productos agregados en tu comanda actual.',
      tone: 'warning',
      confirmLabel: 'Vaciar pedido',
      cancelLabel: 'Cancelar',
      onConfirm: () => {
        setCart([]);
        setAppliedCouponCode(null);
        setCouponInput('');
        setCouponError(null);
        clearWebviewDraft();
      },
    });
  };

  // Scroll containment is handled via CSS (`overflow-hidden overscroll-contain`) on modal overlays
  // rather than mutating `document.body.style.overflow`, preventing layout shifts and sticky glitches.
  const defaultBranchCoords = useMemo(() => {
    const first = currentBranch || availableTenants[0];
    return {
      lat: first?.operations?.latitude ?? -11.93605,
      lng: first?.operations?.longitude ?? -77.05432,
    };
  }, [currentBranch, availableTenants]);

  const handleSearchManualAddress = useCallback(
    async (queryOverride?: string, isExplicitSubmit = false) => {
      const q = (queryOverride ?? mapSearchQuery).trim();
      if (q.length < 3) {
        setMapSearchResults([]);
        setIsSearchingAddress(false);
        return;
      }

      if (mapSearchAbortRef.current) {
        mapSearchAbortRef.current.abort();
      }
      const controller = new AbortController();
      mapSearchAbortRef.current = controller;

      setIsSearchingAddress(true);
      try {
        const { lat, lng } = defaultBranchCoords;
        const suggestions = await searchAddressSuggestions(q, {
          nearLat: lat,
          nearLng: lng,
          limit: 6,
          signal: controller.signal,
          sessionToken: mapSearchSessionRef.current,
        });

        if (controller.signal.aborted) return;

        const mapped = suggestions.map((s) => {
          const hasCoords =
            typeof s.lat === 'number' &&
            typeof s.lng === 'number' &&
            Number.isFinite(s.lat) &&
            Number.isFinite(s.lng);
          return {
            title: s.title,
            subtitle: s.subtitle,
            label: s.fullAddress || s.title,
            lat: s.lat,
            lng: s.lng,
            distanceKm: hasCoords
              ? calculateHaversineKm(s.lat as number, s.lng as number, lat, lng)
              : undefined,
            suggestion: s,
          };
        });

        // Deduplicar y ordenar por distancia si las sugerencias traen coordenadas (Google ya viene rankeado por relevancia/sesgo)
        const seen = new Set<string>();
        const unique = mapped
          .filter((item) => {
            const key = item.label.toLowerCase();
            if (seen.has(key)) return false;
            seen.add(key);
            return true;
          })
          .sort((a, b) => {
            if (typeof a.distanceKm === 'number' && typeof b.distanceKm === 'number') {
              return a.distanceKm - b.distanceKm;
            }
            return 0;
          })
          .slice(0, 5);

        setMapSearchResults(unique);
        if (isExplicitSubmit && unique.length === 0) {
          setGeoError('No encontramos esa dirección. Intenta incluir el distrito o marca tu cuadra en el mapa.');
        } else if (unique.length > 0) {
          setGeoError(null);
        }
      } catch (err) {
        if ((err as Error)?.name === 'AbortError') return;
        if (isExplicitSubmit) {
          setGeoError('No se pudo buscar la dirección. Marca tu ubicación directamente en el mapa.');
        }
      } finally {
        if (!controller.signal.aborted) {
          setIsSearchingAddress(false);
        }
      }
    },
    [mapSearchQuery, defaultBranchCoords]
  );

  // Autocompletado en vivo mientras el cliente escribe (estilo inDrive, debounce 280ms)
  useEffect(() => {
    if (suppressAutoSearchRef.current) {
      suppressAutoSearchRef.current = false;
      return;
    }
    const q = mapSearchQuery.trim();
    if (q.length < 3) {
      if (mapSearchAbortRef.current) mapSearchAbortRef.current.abort();
      setMapSearchResults([]);
      setIsSearchingAddress(false);
      return;
    }
    const timer = window.setTimeout(() => {
      void handleSearchManualAddress(q, false);
    }, 280);
    return () => window.clearTimeout(timer);
  }, [mapSearchQuery, handleSearchManualAddress]);

  const handleSelectManualPin = useCallback(
    (lat: number, lng: number, explicitLabel?: string) => {
      const fixedLat = Number(lat.toFixed(6));
      const fixedLng = Number(lng.toFixed(6));
      stopGeoWatch();
      setIsLocating(false);
      hasManualBranchSelectionRef.current = false;
      setUserCoords({ lat: fixedLat, lng: fixedLng });
      setGeoAccuracy(null);
      setGeoError(null);
      setMapSearchResults([]);
      if (explicitLabel) {
        suppressAutoSearchRef.current = true;
        setMapSearchQuery(explicitLabel);
        userEditedAddressRef.current = true;
        setAddress(explicitLabel);
      } else {
        userEditedAddressRef.current = false;
        void reverseGeocodeAddress(fixedLat, fixedLng);
      }
    },
    [reverseGeocodeAddress, stopGeoWatch]
  );

  const openOnboardingModal = useCallback(
    (step: 'mode' | 'delivery_location' | 'pickup_branch' = 'mode') => {
      setOnboardingStep(step);
      setOnboardingOpen(true);
    },
    []
  );

  const completeOnboarding = useCallback(() => {
    stopGeoWatch();
    setIsLocating(false);
    setOnboardingCompleted(true);
    setOnboardingOpen(false);
  }, [stopGeoWatch]);

  const isDeliveryBlockedByCoverage =
    deliveryType === 'delivery' && Boolean(userCoords) && deliveryComputation.isOutOfRange;

  useEffect(() => {
    if (drawerOpen && isDeliveryBlockedByCoverage && !gpsBlockedTrackedRef.current) {
      gpsBlockedTrackedRef.current = true;
      trackWebviewEvent({
        eventType: 'checkout_gps_blocked',
        branchId: selectedTenantId,
        hasPhone: Boolean(initialPhone),
        productName: deliveryComputation.matchedBracketLabel || 'out_of_range',
      });
    }
  }, [drawerOpen, isDeliveryBlockedByCoverage, selectedTenantId, initialPhone, deliveryComputation.matchedBracketLabel]);

  const brandName = customization.appName || companyInfo.commercialName || 'Carta Express';

  useEffect(() => {
    if (typeof document !== 'undefined' && brandName) {
      document.title = `${brandName} · Carta Digital`;
    }
  }, [brandName]);
  const brandLogoUrl = customization.logoLight || customization.logoDark || '';
  const cartaHeaderLogoUrl =
    customization.favicon?.trim() ||
    customization.collapsedLogo?.trim() ||
    customization.storeHeaderLogo?.trim() ||
    brandLogoUrl;
  const primaryColor = customization.primaryColor || '#e11d48';

  const buildConfirmedWhatsAppText = (order: Order, refCode: string) =>
    buildWhatsAppOrderSummary({
      order,
      branchName: currentBranch?.name || brandName,
      deliveryType,
      address: deliveryType === 'delivery' ? address.trim() : undefined,
      reference: deliveryType === 'delivery' ? reference.trim() : undefined,
      gpsCoords: deliveryType === 'delivery' ? userCoords : null,
      needsManualCoverageCheck: deliveryType === 'delivery' && isDeliveryBlockedByCoverage,
      paymentRef: refCode,
      cashTendered,
      couponCode: appliedCouponCode || undefined,
    });

  const closeCartaAndReturnToChat = (manualClick = false) => {
    // El negocio ya envió el mensaje detallado vía API de WhatsApp — el cliente NO debe enviar nada.
    // Solo cerramos el Webview de la carta (o regresamos al chat sin texto prellenado si el navegador bloquea window.close).
    try {
      window.close();
    } catch {
      // noop
    }

    if (manualClick) {
      const waDigits = resolveBranchWhatsAppDigits(currentBranch, companyInfo);
      if (waDigits) {
        window.location.href = `https://wa.me/${waDigits}`;
        return;
      }
      if (window.history.length > 1) {
        window.history.back();
        return;
      }
      setDrawerOpen(false);
    }
  };

  const parsedCashTendered = useMemo(() => {
    const cleaned = String(cashTendered || '').replace(',', '.').replace(/[^0-9.]/g, '');
    const n = parseFloat(cleaned);
    return Number.isFinite(n) ? n : 0;
  }, [cashTendered]);

  const checkoutValidation = useMemo(() => {
    if (cart.length === 0) return { valid: false, reason: 'Agrega al menos un producto.' };
    if (customerName.trim().length < 2) {
      return { valid: false, reason: 'Ingresa tu nombre completo para confirmar.' };
    }
    const phoneDigits = customerPhoneInput.replace(/\D/g, '');
    if (phoneDigits.length < 9) {
      return { valid: false, reason: 'Ingresa tu número de WhatsApp (9 dígitos) para enviarte el detalle.' };
    }
    if (deliveryType === 'delivery' && !userCoords) {
      return {
        valid: false,
        reason: isLocating
          ? 'Detectando tu ubicación GPS precisa...'
          : 'Activa y detecta tu ubicación GPS precisa para delivery.',
      };
    }
    if (deliveryType === 'delivery' && !address.trim()) {
      return { valid: false, reason: 'Ingresa tu dirección exacta de entrega.' };
    }
    if (selectedPayment === 'efectivo' && cashOnDeliveryMethod === 'efectivo') {
      if (!cashTendered.trim() || parsedCashTendered <= 0) {
        return { valid: false, reason: 'Indica con cuánto pagas en efectivo (contra entrega) para confirmar.' };
      }
      if (parsedCashTendered < grandTotal) {
        return {
          valid: false,
          reason: `El monto en efectivo debe ser al menos ${formatSoles(grandTotal)}.`,
        };
      }
    }
    return { valid: true, reason: '' };
  }, [
    cart.length,
    customerName,
    customerPhoneInput,
    deliveryType,
    userCoords,
    isLocating,
    address,
    selectedPayment,
    cashOnDeliveryMethod,
    cashTendered,
    parsedCashTendered,
    grandTotal,
  ]);

  const handlePayAndConfirm = async () => {
    if (cart.length === 0 || isPaying) return;
    setPaymentError(null);
    setInvalidField(null);

    if (!checkoutValidation.valid) {
      setPaymentError(checkoutValidation.reason);
      if (deliveryType === 'delivery' && !userCoords) {
        geoCardRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
        if (!isLocating) requestUserLocation(false);
        return;
      }
      if (deliveryType === 'delivery' && !address.trim()) {
        setInvalidField('address');
        addressInputRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
        window.setTimeout(() => addressInputRef.current?.focus(), 180);
      }
      return;
    }

    trackWebviewEvent({
      eventType: 'checkout_pay_clicked',
      branchId: selectedTenantId,
      hasPhone: Boolean(initialPhone),
      productName: `${deliveryType}:${selectedPayment}`,
    });

    if (deliveryType === 'delivery' && !address.trim()) {
      setPaymentError('Ingresa tu dirección de entrega para continuar.');
      setInvalidField('address');
      trackWebviewEvent({
        eventType: 'checkout_validation_error',
        branchId: selectedTenantId,
        hasPhone: Boolean(initialPhone),
        productName: 'missing_address',
      });
      addressInputRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      window.setTimeout(() => addressInputRef.current?.focus(), 180);
      return;
    }

    setIsPaying(true);
    try {
      let paymentRef = operationCode.trim();
      let finalPaymentMethod: PaymentMethod = selectedPayment;
      let isPaidNow = false;
      let mpDirectPaid = false;

      if (selectedPayment === 'flow') {
        paymentRef = 'Flow Perú (Yape / Plin / Tarjeta)';
        finalPaymentMethod = 'flow';
        isPaidNow = true;
      } else if (selectedPayment === 'mercadopago') {
        if (mpSubFlow === 'yape') {
          const yapePhoneToUse = (mpYapePhone || customerPhoneInput || String(initialPhone || '')).trim();
          const yapeRes = await chargeMercadoPagoYape({
            config: mercadoPagoConfig,
            phoneNumber: yapePhoneToUse,
            otp: mpYapeOtp,
            amount: grandTotal,
            description: `${brandName} · Carta Express`,
            email: customerEmail.trim() || 'cliente@pizzakhalessi.com',
          });
          if (!yapeRes.ok || !yapeRes.reference) {
            setPaymentError(
              yapeRes.errorMessage ||
                'No se pudo aprobar el pago con Yape. Verifica el celular y genera un nuevo código de 6 dígitos.'
            );
            setIsPaying(false);
            return;
          }
          paymentRef = yapeRes.reference;
          finalPaymentMethod = 'mercadopago';
          isPaidNow = true;
          mpDirectPaid = true;
          setMpYapeOtp('');
        } else {
          paymentRef = 'Mercado Pago (Checkout Pro)';
          finalPaymentMethod = 'mercadopago';
          isPaidNow = true;
        }
      } else if (selectedPayment === 'culqi') {
        if (!hasRealCulqi || !culqiConfig) {
          setPaymentError('La pasarela Culqi no está configurada con llaves reales. Elige Yape/Plin o Efectivo.');
          trackWebviewEvent({
            eventType: 'checkout_validation_error',
            branchId: selectedTenantId,
            hasPhone: Boolean(initialPhone),
            productName: 'culqi_not_configured',
          });
          setIsPaying(false);
          return;
        }
        // Cobrar PRIMERO en la pasarela Culqi (sin skipBackendCharge) ANTES de emitir cualquier pedido en el ERP
        const res = await openOfficialCulqiCheckout({
          config: culqiConfig,
          storeTitle: `${brandName} · Carta Express`,
          amountSoles: grandTotal,
          accentColor: primaryColor,
          logoUrl: brandLogoUrl || undefined,
          customerEmail: customerEmail.trim() || 'cliente@pizzakhalessi.com',
          customerName: customerName.trim() || matchedAccountName || 'Cliente WhatsApp',
          customerPhone: customerPhoneInput.trim() || String(initialPhone || '').trim(),
          preferredFlow: culqiFlow,
        });
        if (!res.ok || !res.referenceId) {
          setPaymentError(res.errorMessage || 'El pago no se completó. Puedes intentar nuevamente o elegir Yape/Efectivo.');
          trackWebviewEvent({
            eventType: 'checkout_validation_error',
            branchId: selectedTenantId,
            hasPhone: Boolean(initialPhone),
            productName: 'culqi_cancelled_or_failed',
          });
          setIsPaying(false);
          return;
        }
        paymentRef = res.referenceId;
        finalPaymentMethod =
          res.methodUsed === 'yape' || res.methodUsed === 'billetera' ? 'yape_plin' : 'culqi';
        isPaidNow = true;
      } else if (selectedPayment === 'yape_plin') {
        paymentRef = operationCode.trim()
          ? `Op: ${operationCode.trim()}`
          : 'Yape/Plin (constancia por WhatsApp)';
        isPaidNow = true;
      } else if (selectedPayment === 'transferencia') {
        paymentRef = operationCode.trim()
          ? `Op: ${operationCode.trim()}`
          : 'Transferencia (constancia por WhatsApp)';
        isPaidNow = true;
      } else if (selectedPayment === 'efectivo') {
        if (cashOnDeliveryMethod === 'yape') {
          paymentRef = 'Contra entrega · Yape/Plin al motorizado';
        } else if (cashOnDeliveryMethod === 'tarjeta') {
          paymentRef = 'Contra entrega · Tarjeta (llevar POS)';
        } else {
          paymentRef = cashTendered.trim()
            ? parsedCashTendered === grandTotal
              ? `Contra entrega · Efectivo exacto (${formatSoles(grandTotal)})`
              : `Contra entrega · Efectivo (paga con S/ ${cashTendered.trim()})`
            : 'Contra entrega · Efectivo';
        }
        isPaidNow = true;
      }

      if (!isPaidNow) {
        setPaymentError('El pago debe completarse antes de emitir el pedido.');
        setIsPaying(false);
        return;
      }

      const resolvedPhone = (customerPhoneInput.trim() || formatDisplayPhone(initialPhone) || '').replace(/\s+/g, '');
      const resolvedName =
        customerName.trim() ||
        matchedAccountName ||
        (isTableQrMode ? `Cliente ${qrTableLabel}` : 'Cliente WhatsApp');
      const branchLabel = currentBranch?.name || brandName;
      const resolvedAddress = isTableQrMode
        ? `Consumo en Mesa — ${qrTableLabel} (${branchLabel})`
        : deliveryType === 'recojo'
          ? `Para Llevar — Recojo en ${branchLabel}`
          : address.trim();
      const cleanManualRef = reference
        .replace(/(?:^|\s*·\s*)GPS:\s*https?:\/\/[^\s·]+/gi, '')
        .trim();
      const resolvedRef = [
        cleanManualRef,
        isDeliveryBlockedByCoverage ? 'Validar cobertura manual' : '',
        userCoords ? `GPS: https://maps.google.com/?q=${userCoords.lat},${userCoords.lng}` : '',
      ]
        .filter(Boolean)
        .join(' · ');

      // Detectar canal de origen (Facebook, Instagram, WhatsApp o Web) para mostrarlo en Central de Pedidos y responder al mismo canal
      const urlSearchParams =
        typeof window !== 'undefined' ? new URLSearchParams(window.location.search) : null;
      const urlChannelRaw = (urlSearchParams?.get('channel') || '').toLowerCase();
      const detectedOriginChannel: 'whatsapp' | 'facebook' | 'instagram' | 'web' =
        urlChannelRaw === 'facebook' || urlChannelRaw === 'instagram'
          ? urlChannelRaw
          : urlSearchParams?.get('wa') === '1' || initialPhone || initialChatId
            ? 'whatsapp'
            : 'web';

      // 1) Crear el pedido (canal 'online' siempre: es el único que el servidor acepta desde la carta pública)
      const created = createOrder(
        {
          tenantId: selectedTenantId,
          channel: 'online',
          sourceChannel: detectedOriginChannel,
          ...(resolvedWaChatId ? { waChatId: resolvedWaChatId } : {}),
          customerName: resolvedName,
          customerPhone: resolvedPhone,
          ...(customerDni.trim() ? { customerDni: customerDni.trim() } : {}),
          ...(customerEmail.trim() ? { customerEmail: customerEmail.trim() } : {}),
          deliveryAddress: resolvedAddress,
          ...(isTableQrMode
            ? {
                tableId: matchedQrTable?.id || initialTableId || undefined,
                tableNumber: qrTableLabel,
              }
            : {}),
          deliveryReference: resolvedRef || undefined,
          ...(deliveryType === 'delivery' && userCoords
            ? { deliveryLat: userCoords.lat, deliveryLng: userCoords.lng }
            : {}),
          paymentMethod: finalPaymentMethod,
          paymentStatus: finalPaymentMethod === 'culqi' || mpDirectPaid ? 'pagado' : 'pendiente',
          culqiReference: finalPaymentMethod !== 'mercadopago' ? paymentRef || undefined : undefined,
          mercadoPagoReference: finalPaymentMethod === 'mercadopago' && mpDirectPaid ? paymentRef : undefined,
          couponCode: appliedCouponCode || undefined,
          subtotal,
          deliveryFee: effectiveDeliveryFee,
          discount: totalDiscount,
          total: grandTotal,
          estimatedMinutes: deliveryType === 'delivery' ? 35 : 20,
          items: cart,
        },
        { skipServerPost: true, skipWhatsAppNotify: true }
      );

      // 2) Registrar el pedido en el servidor ESPERANDO la respuesta (así llega sí o sí a Central de Pedidos)
      let serverOrderNumber = created.orderNumber;
      let registeredOnServer = false;
      for (let attempt = 0; attempt < 3 && !registeredOnServer; attempt++) {
        try {
          const resp = await fetch('/api/orders.php', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              id: created.id,
              tenant_id: created.tenantId,
              order_number: created.orderNumber,
              channel: 'online',
              status: 'recibido',
              customer_name: created.customerName,
              customer_phone: created.customerPhone,
              delivery_address: created.deliveryAddress,
              delivery_reference: created.deliveryReference || '',
              delivery_lat: typeof created.deliveryLat === 'number' ? created.deliveryLat : null,
              delivery_lng: typeof created.deliveryLng === 'number' ? created.deliveryLng : null,
              payment_method: created.paymentMethod,
              payment_status: created.paymentStatus,
              culqi_reference: paymentRef || '',
              total: created.total,
              items: created.items,
              order: { ...created, waChatId: resolvedWaChatId || undefined },
            }),
          });
          const data = await resp.json().catch(() => null);
          if (resp.ok && data?.success) {
            registeredOnServer = true;
            if (data.order_number) serverOrderNumber = String(data.order_number);
          } else if (resp.status === 401 && /existente/i.test(String(data?.error || ''))) {
            registeredOnServer = true;
          }
        } catch {
          // reintentar
        }
        if (!registeredOnServer) await new Promise((r) => window.setTimeout(r, 700 * (attempt + 1)));
      }

      if (!registeredOnServer) {
        setPaymentError(
          'No pudimos registrar tu pedido en el restaurante por un problema de conexión. Revisa tu internet e inténtalo nuevamente.'
        );
        setIsPaying(false);
        return;
      }

      const finalOrder: Order = { ...created, orderNumber: serverOrderNumber };

      // Guardar / actualizar siempre al cliente en el CRM del ERP (aplica a WhatsApp, Facebook e Instagram)
      if (resolvedName && resolvedPhone) {
        try {
          upsertCustomer(
            {
              dni: customerDni.trim() || '',
              fullName: resolvedName,
              email: customerEmail.trim() || '',
              whatsapp: resolvedPhone,
              address: resolvedAddress,
              reference: resolvedRef || '',
              ...(deliveryType === 'delivery' && userCoords
                ? { latitude: userCoords.lat, longitude: userCoords.lng }
                : {}),
              tenantId: selectedTenantId,
            },
            true
          );
        } catch {
          // noop
        }
      }

      // Si eligió Flow Perú (Yape One Shot sin OTP, Plin QR o Tarjeta), crear orden en Flow y redirigir
      if (selectedPayment === 'flow') {
        const cleanCurrentUrl = (() => {
          try {
            const u = new URL(window.location.href);
            ['flow_return', 'flow_status', 'flow_token', 'flow_order', 'flow_ref'].forEach((k) =>
              u.searchParams.delete(k)
            );
            return u.toString();
          } catch {
            return `${window.location.origin}${window.location.pathname}`;
          }
        })();

        const flowRes = await createFlowPayment({
          config: flowConfig,
          orderId: finalOrder.id,
          orderNumber: finalOrder.orderNumber,
          total: grandTotal,
          customerEmail: customerEmail.trim() || undefined,
          backUrlBase: cleanCurrentUrl,
        });

        if (!flowRes.ok || !flowRes.checkoutUrl) {
          setPaymentError(
            flowRes.errorMessage ||
              'No pudimos abrir la pasarela Flow. Verifica tus llaves en Configuración → Empresa → Pagos.'
          );
          setIsPaying(false);
          return;
        }

        try {
          sessionStorage.setItem('kh_wv_flow_pending_order', JSON.stringify(finalOrder));
        } catch {
          // noop
        }

        window.location.href = flowRes.checkoutUrl;
        return;
      }

      // Si eligió Mercado Pago Tarjeta (Checkout Pro), crear preferencia oficial y redirigir ahora
      if (selectedPayment === 'mercadopago' && !mpDirectPaid) {
        const cleanCurrentUrl = (() => {
          try {
            const u = new URL(window.location.href);
            [
              'mp_return',
              'mp_status',
              'mp_order',
              'collection_id',
              'collection_status',
              'payment_id',
              'status',
              'external_reference',
              'payment_type',
              'merchant_order_id',
              'preference_id',
            ].forEach((k) => u.searchParams.delete(k));
            return u.toString();
          } catch {
            return `${window.location.origin}${window.location.pathname}`;
          }
        })();

        const prefRes = await createMercadoPagoPreference({
          config: mercadoPagoConfig,
          orderId: finalOrder.id,
          orderNumber: finalOrder.orderNumber,
          tenantId: selectedTenantId,
          total: grandTotal,
          items: cart.map((it) => ({
            title: it.productName,
            quantity: it.quantity,
            unitPrice: it.unitPrice,
          })),
          customerName: resolvedName,
          customerEmail: customerEmail.trim() || undefined,
          customerPhone: resolvedPhone,
          backUrlBase: cleanCurrentUrl,
        });

        if (!prefRes.ok || !prefRes.checkoutUrl) {
          setPaymentError(
            prefRes.errorMessage ||
              'No pudimos abrir Mercado Pago Checkout Pro. Verifica el Access Token en Configuración → Empresa → Pagos.'
          );
          setIsPaying(false);
          return;
        }

        try {
          sessionStorage.setItem('kh_wv_mp_pending_order', JSON.stringify(finalOrder));
        } catch {
          // noop
        }

        window.location.href = prefRes.checkoutUrl;
        return;
      }

      if (appliedCouponCode && couponDiscount > 0) {
        registerCouponUsage(appliedCouponCode);
      }

      // Fidelización: descontar puntos si canjeó premio y acreditar sellos/puntos si cumple compra mínima
      if (isLoyaltyActive && resolvedPhone) {
        try {
          let targetCrmId = matchedLoyaltyProfile.crmCustomer?.id || '';
          if (!targetCrmId && resolvedName && resolvedPhone) {
            const crmRecord = upsertCustomer(
              {
                dni: customerDni.trim() || '',
                fullName: resolvedName,
                email: customerEmail.trim() || '',
                whatsapp: resolvedPhone,
                address: resolvedAddress,
                reference: resolvedRef || '',
                tenantId: selectedTenantId,
              },
              true
            );
            targetCrmId = crmRecord?.id || '';
          }

          if (appliedLoyaltyReward && customerLoyaltyPoints >= appliedLoyaltyReward.pointsCost) {
            if (currentCustomer && matchedLoyaltyProfile.account?.id === currentCustomer.id) {
              redeemCustomerPoints(
                appliedLoyaltyReward.pointsCost,
                appliedLoyaltyReward.title,
                finalOrder.orderNumber
              );
            } else if (matchedLoyaltyProfile.account?.id) {
              adjustAccountPointsById(
                matchedLoyaltyProfile.account.id,
                -appliedLoyaltyReward.pointsCost,
                `Canje Carta: ${appliedLoyaltyReward.title} (${finalOrder.orderNumber})`
              );
            }
            if (targetCrmId) {
              adjustCustomerPoints(targetCrmId, -appliedLoyaltyReward.pointsCost);
            }
            redeemReward(
              appliedLoyaltyReward.id,
              resolvedName,
              resolvedPhone,
              finalOrder.orderNumber
            );
          }

          if (willEarnLoyaltyPoints > 0) {
            if (currentCustomer && matchedLoyaltyProfile.account?.id === currentCustomer.id) {
              awardCustomerPoints(
                willEarnLoyaltyPoints,
                `Pedido Carta ${finalOrder.orderNumber}`,
                finalOrder.orderNumber
              );
            } else if (matchedLoyaltyProfile.account?.id) {
              adjustAccountPointsById(
                matchedLoyaltyProfile.account.id,
                willEarnLoyaltyPoints,
                `Pedido Carta ${finalOrder.orderNumber}`
              );
            }
            if (targetCrmId) {
              adjustCustomerPoints(targetCrmId, willEarnLoyaltyPoints);
            }
          }
        } catch {
          // noop
        }
      }
      trackWebviewEvent({
        eventType: 'order_completed',
        branchId: selectedTenantId,
        hasPhone: Boolean(initialPhone),
        orderTotal: grandTotal,
      });
      behaviorCaptureRef.current?.markCompletedOrder();

      // 3) El NEGOCIO envía el detalle del pedido al chat del cliente por su API de WhatsApp.
      //    Primero vía servidor Node (registra en Bandeja); si no confirma envío, respaldo PHP directo.
      let whatsappSent = false;
      const summaryTextForBusinessApi = buildConfirmedWhatsAppText(finalOrder, paymentRef);
      const targetPhoneForBot = String(resolvedWaChatId || initialPhone || resolvedPhone || '').trim();
      if (targetPhoneForBot) {
        try {
          const botNotifyChannel =
            detectedOriginChannel === 'facebook' || detectedOriginChannel === 'instagram'
              ? detectedOriginChannel
              : 'whatsapp';
          const waCfg = loadWhatsAppConfig();
          const cleanOrderCode = String(finalOrder.orderNumber || '').replace(/^#/, '');
          const phoneDigitsOnly = String(resolvedPhone || '').replace(/\D+/g, '');
          const kToken = phoneDigitsOnly.length >= 4 ? phoneDigitsOnly.slice(-4) : '';
          const baseOrigin = String(
            waCfg.storefrontBaseUrl || (typeof window !== 'undefined' ? window.location.origin : '')
          ).replace(/\/+$/, '');
          const publicOrderUrl = `${baseOrigin}/pedido/${encodeURIComponent(cleanOrderCode)}${kToken ? `?k=${kToken}` : ''}`;
          const endpoint = buildWhatsAppEndpoint(waCfg.realtimeServerUrl, '/api/whatsapp/webview-comanda');
          const ctrl = new AbortController();
          const timer = window.setTimeout(() => ctrl.abort(), 15000);
          const nodeResp = await fetch(endpoint, {
            method: 'POST',
            signal: ctrl.signal,
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              channel: botNotifyChannel,
              phone: targetPhoneForBot,
              chatId: resolvedWaChatId || undefined,
              branchId: selectedTenantId,
              customerName: resolvedName,
              customerPhone: resolvedPhone,
              customerDni: customerDni.trim() || undefined,
              customerEmail: customerEmail.trim() || undefined,
              deliveryType,
              address: resolvedAddress,
              reference: resolvedRef,
              paymentMethod: finalPaymentMethod,
              paymentStatus: finalOrder.paymentStatus,
              paymentReference: paymentRef,
              summaryText: summaryTextForBusinessApi,
              publicOrderUrl,
              confirmedOrder: finalOrder,
              loyaltyPointsEarned: willEarnLoyaltyPoints,
              loyaltyPointsSpent: appliedLoyaltyReward ? appliedLoyaltyReward.pointsCost : 0,
              items: cart.map((it) => ({
                id: it.itemId,
                productId: it.productId,
                baseProductName: it.productName,
                productName: [
                  it.productName,
                  it.size?.name ? `(${it.size.name})` : '',
                  formatOrderItemBreakdownInline(it, { showPrices: false })
                    ? `[${formatOrderItemBreakdownInline(it, { showPrices: false })}]`
                    : '',
                  it.notes ? `(Nota: ${it.notes})` : '',
                ]
                  .filter(Boolean)
                  .join(' '),
                sizeName: it.size?.name,
                halfAndHalf: it.halfAndHalf
                  ? { first: it.halfAndHalf.firstHalfName, second: it.halfAndHalf.secondHalfName }
                  : null,
                subOptions: (it.subOptions || []).map((s) => ({
                  groupName: s.groupName,
                  choiceName: s.choiceName,
                  ...(s.baseChoiceName ? { baseChoiceName: s.baseChoiceName } : {}),
                  quantity: s.quantity || 1,
                  priceDelta: Number(s.priceDelta || 0),
                  ...(s.isIncluded ? { isIncluded: true, includedQuantity: s.includedQuantity || 1 } : {}),
                  ...(s.isRequiredGroup ? { isRequiredGroup: true } : {}),
                })),
                extras: (it.extras || []).map((e) => ({
                  name: e.name,
                  quantity: e.quantity,
                  unitPrice: Number(e.price || 0),
                  ...(e.isIncluded ? { isIncluded: true, includedQuantity: e.includedQuantity || 1 } : {}),
                })),
                notes: it.notes || undefined,
                unitPrice: Number(it.unitPrice),
                quantity: it.quantity,
              })),
            }),
          });
          window.clearTimeout(timer);
          const nodeData = await nodeResp.json().catch(() => null);
          whatsappSent = Boolean(nodeResp.ok && nodeData?.ok && nodeData?.whatsappSent);
          if (typeof nodeData?.loyaltyPoints === 'number') {
            setServerLoyaltyPoints(Math.max(0, Number(nodeData.loyaltyPoints)));
          }
        } catch {
          // Node no disponible: se usa el respaldo PHP
        }
      }

      if (!whatsappSent) {
        try {
          const phpResp = await fetch('/api/carta-wa.php?action=notify', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              orderId: finalOrder.id,
              chatId: resolvedWaChatId || undefined,
              phone: resolvedPhone || undefined,
            }),
          });
          const phpData = await phpResp.json().catch(() => null);
          whatsappSent = Boolean(phpData?.sent);
        } catch {
          // noop
        }
      }

      setConfirmedOrder(finalOrder);
      setPaymentRefUsed(paymentRef);
      setLastOrderWhatsAppSent(whatsappSent);
      setCart([]);
      setAppliedCouponCode(null);
      setAppliedRewardId(null);
      setCouponInput('');
      setCouponError(null);
      clearWebviewDraft();
      dispatchToast(
        '¡Pedido confirmado!',
        whatsappSent
          ? `Te enviamos el detalle del pedido ${finalOrder.orderNumber} a tu WhatsApp.`
          : `Tu pedido ${finalOrder.orderNumber} fue registrado. Toca el botón verde para abrir WhatsApp y recibir tu seguimiento.`,
        'success'
      );

      // 4) Solo cerrar automáticamente si el negocio SÍ pudo enviar el mensaje por API WhatsApp
      if (whatsappSent) {
        window.setTimeout(() => {
          closeCartaAndReturnToChat(false);
        }, 2500);
      }
    } catch (err) {
      setPaymentError(err instanceof Error ? err.message : 'No se pudo completar el pago.');
    } finally {
      setIsPaying(false);
    }
  };

  const handleOpenProductDetail = useCallback(
    (product: Product) => {
      if (!resolveProductAvailability(product, selectedTenantId)) {
        dispatchToast('Producto agotado', `${product.name} no está disponible en ${currentBranch?.name || 'esta sede'}.`, 'warning');
        return;
      }
      trackWebviewEvent({
        eventType: 'product_view',
        branchId: selectedTenantId,
        hasPhone: Boolean(initialPhone),
        productId: product.id,
        productName: product.name,
      });
      if (typeof window !== 'undefined' && window.history.state?.__cartaStep !== 'product') {
        window.history.pushState({ __cartaStep: 'product', productId: product.id }, '', window.location.href);
      }
      setCustomizingProduct(product);
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [selectedTenantId, currentBranch?.name, initialPhone]
  );

  const handleQuickProductAction = useCallback(
    (product: Product) => {
      if (!resolveProductAvailability(product, selectedTenantId)) {
        dispatchToast('Producto agotado', `${product.name} no está disponible en ${currentBranch?.name || 'esta sede'}.`, 'warning');
        return;
      }
      if (productNeedsCustomizer(product)) {
        handleOpenProductDetail(product);
        return;
      }
      handleQuickAddOrCustomize(product, false);
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [selectedTenantId, currentBranch?.name, initialPhone, handleOpenProductDetail]
  );

  const closeProductDetailView = useCallback(() => {
    if (typeof window !== 'undefined' && window.history.state?.__cartaStep === 'product') {
      window.history.back();
      return;
    }
    setCustomizingProduct(null);
  }, []);

  const openComandaDrawer = useCallback(() => {
    setCheckoutStep('comanda');
    setDrawerOpen(true);
    if (typeof window !== 'undefined' && window.history.state?.__cartaStep !== 'comanda') {
      window.history.pushState({ __cartaStep: 'comanda' }, '', window.location.href);
    }
  }, []);

  const advanceToEntregaPago = useCallback(() => {
    setCheckoutStep('entrega_pago');
    setPaymentError(null);
    if (typeof window !== 'undefined' && window.history.state?.__cartaStep !== 'entrega_pago') {
      window.history.pushState({ __cartaStep: 'entrega_pago' }, '', window.location.href);
    }
  }, []);

  const stepBackInCheckout = useCallback(() => {
    if (
      typeof window !== 'undefined' &&
      (window.history.state?.__cartaStep === 'entrega_pago' ||
        window.history.state?.__cartaStep === 'comanda')
    ) {
      window.history.back();
      return;
    }
    if (!confirmedOrder && checkoutStep === 'entrega_pago' && cart.length > 0) {
      setCheckoutStep('comanda');
      setPaymentError(null);
    } else {
      setDrawerOpen(false);
    }
  }, [confirmedOrder, checkoutStep, cart.length]);

  const closeCheckoutDrawerCompletely = useCallback(() => {
    const curStep = typeof window !== 'undefined' ? window.history.state?.__cartaStep : null;
    setDrawerOpen(false);
    setCheckoutStep('comanda');
    if (typeof window !== 'undefined') {
      if (curStep === 'entrega_pago') {
        window.history.go(-2);
      } else if (curStep === 'comanda') {
        window.history.back();
      }
    }
  }, []);

  // Sincronización con gesto de retroceso móvil / botón Atrás de Android (paso a paso sin salir a la tienda principal)
  const navStateRef = useRef({
    hasProduct: false,
    drawerOpen: false,
    checkoutStep: 'comanda' as 'comanda' | 'entrega_pago',
    hasConfirmedOrder: false,
  });
  navStateRef.current = {
    hasProduct: Boolean(customizingProduct),
    drawerOpen,
    checkoutStep,
    hasConfirmedOrder: Boolean(confirmedOrder),
  };

  useEffect(() => {
    if (typeof window === 'undefined') return;
    // Centinela base para evitar que el gesto atrás en el catálogo saque al usuario hacia '/'
    if (!window.history.state?.__cartaGuard) {
      window.history.replaceState(
        { ...(window.history.state || {}), __cartaStep: 'catalog', __cartaGuard: 'base' },
        '',
        window.location.href
      );
      window.history.pushState(
        { __cartaStep: 'catalog', __cartaGuard: 'active' },
        '',
        window.location.href
      );
    }

    const onPopState = (ev: PopStateEvent) => {
      const { hasProduct, drawerOpen: isOpen, checkoutStep: step, hasConfirmedOrder } = navStateRef.current;

      if (hasProduct) {
        setCustomizingProduct(null);
        return;
      }

      if (isOpen && step === 'entrega_pago' && !hasConfirmedOrder) {
        setCheckoutStep('comanda');
        setPaymentError(null);
        return;
      }

      if (isOpen) {
        setDrawerOpen(false);
        setCheckoutStep('comanda');
        return;
      }

      // Si el usuario ya está en el catálogo de /carta y desliza atrás hacia el centinela base,
      // re-fijamos la entrada activa para permanecer dentro de /carta
      if (ev.state?.__cartaGuard === 'base') {
        window.history.pushState(
          { __cartaStep: 'catalog', __cartaGuard: 'active' },
          '',
          window.location.href
        );
      }
    };

    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  return (
    <div
      className={`min-h-[100dvh] w-full max-w-full overflow-x-clip text-zinc-900 dark:text-zinc-100 pb-[calc(9.5rem+env(safe-area-inset-bottom,0px))] antialiased ${
        cartaConfig.welcomeStyle === 'editorial'
          ? 'bg-[#FAFAF7] dark:bg-[#101012]'
          : cartaConfig.welcomeStyle === 'vivid'
          ? 'bg-[#F6F7FB] dark:bg-[#0D0E14]'
          : 'bg-[#F3F5F9] dark:bg-[#0D0E12]'
      } ${
        totalItemsCount > 0 ? 'carta-has-cart-bar' : ''
      }`}
    >
      {/* Top App Bar + SearchBar (adaptado al estilo de Pantalla Inicial del Constructor de Carta) */}
      <header
        className={
          cartaConfig.welcomeStyle === 'vivid'
            ? 'text-white rounded-b-[24px] shadow-md'
            : cartaConfig.welcomeStyle === 'editorial'
            ? 'bg-white dark:bg-[#161618] border-b-2 border-zinc-900/10 dark:border-zinc-800'
            : 'bg-[#F9FAFC] dark:bg-[#121318]'
        }
        style={
          cartaConfig.welcomeStyle === 'vivid'
            ? { backgroundColor: primaryColor }
            : undefined
        }
      >
        <div className="max-w-lg md:max-w-3xl lg:max-w-5xl mx-auto pt-[max(0.75rem,env(safe-area-inset-top))] pl-[env(safe-area-inset-left,0px)] pr-[env(safe-area-inset-right,0px)] pb-2 space-y-2.5">
          {/* M3 Leading Top App Bar: Brand Avatar + Nombre + Sede + Estado GPS */}
          <div className="flex items-center justify-between gap-2.5 px-3.5 sm:px-4">
            <div className="flex items-center gap-2.5 min-w-0 flex-1">
              {cartaHeaderLogoUrl ? (
                <div className="w-11 h-11 rounded-2xl bg-white dark:bg-zinc-900 border border-zinc-200/80 dark:border-zinc-800 p-1 shadow-xs overflow-hidden shrink-0 flex items-center justify-center">
                  <SmartImage
                    src={cartaHeaderLogoUrl}
                    alt={brandName}
                    width={44}
                    height={44}
                    targetWidth={128}
                    loading="eager"
                    fetchPriority="high"
                    wrapperClassName="relative w-full h-full overflow-hidden rounded-xl"
                    imgClassName="w-full h-full object-contain rounded-xl"
                    skeletonClassName="rounded-xl"
                  />
                </div>
              ) : (
                <div
                  style={{ backgroundColor: primaryColor }}
                  className="w-11 h-11 rounded-2xl text-white font-black text-base flex items-center justify-center shrink-0 shadow-xs"
                >
                  {brandName.charAt(0).toUpperCase()}
                </div>
              )}
              <div className="min-w-0 flex-1 leading-tight">
                <h1
                  className={`text-[15px] sm:text-base font-black tracking-[-0.02em] truncate ${
                    cartaConfig.welcomeStyle === 'vivid'
                      ? 'text-white'
                      : 'text-zinc-950 dark:text-white'
                  }`}
                >
                  {brandName}
                </h1>
                <div
                  className={`flex items-center gap-1.5 text-[11px] font-semibold mt-0.5 ${
                    cartaConfig.welcomeStyle === 'vivid'
                      ? 'text-white/85'
                      : 'text-zinc-500 dark:text-zinc-400'
                  }`}
                >
                  <span className="w-2 h-2 rounded-full bg-emerald-500 shrink-0" aria-hidden="true" />
                  <span className="truncate">{currentBranch?.name || 'Carta Digital'} · Abierto</span>
                </div>
              </div>
            </div>

            {isTableQrMode ? (
              <div
                className={`h-9 max-w-[190px] px-3 text-[11px] font-extrabold inline-flex items-center gap-1.5 shrink-0 border ${
                  cartaConfig.welcomeStyle === 'editorial'
                    ? 'rounded-lg bg-zinc-950/5 dark:bg-white/10 border-zinc-300 dark:border-zinc-700 text-zinc-900 dark:text-white'
                    : cartaConfig.welcomeStyle === 'vivid'
                    ? 'rounded-full bg-white/20 border-white/30 text-white'
                    : 'rounded-full bg-emerald-500/12 border-emerald-500/25 text-emerald-700 dark:text-emerald-300'
                }`}
              >
                <Store className="w-3.5 h-3.5 shrink-0" />
                <span className="truncate">{qrTableLabel} · Salón</span>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => openOnboardingModal('mode')}
                aria-label="Cambiar modo de entrega o ubicación"
                className={`h-9 max-w-[175px] px-3 text-[11px] font-extrabold inline-flex items-center gap-1.5 shrink-0 carta-m3-press border transition-colors ${
                  cartaConfig.welcomeStyle === 'editorial' ? 'rounded-lg' : 'rounded-full'
                } ${
                  cartaConfig.welcomeStyle === 'vivid'
                    ? 'bg-white/20 border-white/30 text-white'
                    : deliveryType === 'recojo' || (userCoords && !isDeliveryBlockedByCoverage)
                    ? 'bg-emerald-500/12 border-emerald-500/25 text-emerald-700 dark:text-emerald-300'
                    : 'bg-white dark:bg-zinc-900 border-zinc-200/90 dark:border-zinc-700 text-zinc-700 dark:text-zinc-200 shadow-2xs'
                }`}
              >
                {deliveryType === 'recojo' ? (
                  <Store className="w-3.5 h-3.5 shrink-0" />
                ) : (
                  <Truck className="w-3.5 h-3.5 shrink-0" />
                )}
                <span className="truncate">
                  {deliveryType === 'recojo'
                    ? `Recojo · ${currentBranch?.name || 'Local'}`
                    : address.trim()
                      ? `Delivery · ${address.trim()}`
                      : userCoords
                        ? `Delivery · ${currentBranch?.name || 'OK'}`
                        : 'Elegir entrega'}
                </span>
              </button>
            )}
          </div>

          {/* M3 Search Bar (Surface Container High Pill) */}
          <div className="px-3.5 sm:px-4">
            <div className="relative">
              <Search className="absolute left-4 top-1/2 -translate-y-1/2 w-[18px] h-[18px] text-zinc-500 dark:text-zinc-400 pointer-events-none" />
              <input
                type="search"
                inputMode="search"
                enterKeyHint="search"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                placeholder="Buscar en la carta..."
                aria-label="Buscar en la carta"
                className={`w-full h-[50px] pl-11 pr-11 text-[16px] sm:text-sm font-medium text-zinc-900 dark:text-zinc-100 placeholder:text-zinc-500 dark:placeholder:text-zinc-400 focus:outline-none focus:ring-2 focus:ring-offset-0 transition-colors ${
                  cartaConfig.welcomeStyle === 'editorial'
                    ? 'rounded-lg bg-zinc-100 dark:bg-zinc-900 border border-zinc-300 dark:border-zinc-700 focus:bg-white dark:focus:bg-zinc-800'
                    : cartaConfig.welcomeStyle === 'vivid'
                    ? 'rounded-2xl bg-white dark:bg-zinc-900 border border-white/40 shadow-sm'
                    : 'rounded-full bg-[#E9EDF4] dark:bg-zinc-900 border-[1.5px] border-transparent focus:border-zinc-300 dark:focus:border-zinc-700 focus:bg-white dark:focus:bg-zinc-800/90'
                }`}
                style={{ ['--tw-ring-color' as string]: `${primaryColor}35` }}
              />
              {searchTerm && (
                <button
                  type="button"
                  onClick={() => setSearchTerm('')}
                  aria-label="Limpiar búsqueda"
                  className="absolute right-2 top-1/2 -translate-y-1/2 w-9 h-9 rounded-full bg-zinc-200/90 dark:bg-zinc-800 text-zinc-600 dark:text-zinc-300 flex items-center justify-center carta-m3-press"
                >
                  <X className="w-4 h-4" />
                </button>
              )}
            </div>
          </div>
        </div>
      </header>

      {/* Solo la barra de categorías queda fija arriba al hacer scroll (fondo 100% sólido opaco, sin transparencias) */}
      <nav
        aria-label="Navegación de categorías"
        className="sticky top-0 z-30 bg-[#F9FAFC] dark:bg-[#121318] border-b border-zinc-200/80 dark:border-zinc-800/80 shadow-[0_2px_10px_-4px_rgba(0,0,0,0.08)]"
      >
        <div className="max-w-lg md:max-w-3xl lg:max-w-5xl mx-auto pt-[max(0.5rem,env(safe-area-inset-top))] pb-2.5 pl-[env(safe-area-inset-left,0px)] pr-[env(safe-area-inset-right,0px)]">
          {/* M3 Expressive Filter Chips (Categorías en cápsulas táctiles con miniatura) */}
          <div
            role="tablist"
            aria-label="Categorías de la carta"
            className="flex items-center gap-2 overflow-x-auto no-scrollbar snap-x px-3.5 sm:px-4 py-0.5"
          >
            {isCatalogLoading
              ? Array.from({ length: 5 }).map((_, sIdx) => (
                  <div
                    key={`cat-skel-${sIdx}`}
                    aria-hidden="true"
                    className="shrink-0 h-11 rounded-full bg-white dark:bg-zinc-900 border border-zinc-200/80 dark:border-zinc-800 pl-1.5 pr-4 inline-flex items-center gap-2"
                  >
                    <div className="carta-skeleton w-7 h-7 rounded-full shrink-0" />
                    <div
                      className="carta-skeleton h-3 rounded-full"
                      style={{ width: sIdx === 0 ? 44 : sIdx % 2 === 0 ? 64 : 52 }}
                    />
                  </div>
                ))
              : categorySliderItems.map((cat) => {
              const isActive = selectedCategory === cat.id;

              if (cartaConfig.categoryStyle === 'underline') {
                const useCustomIcon = hasCustomCategoryIconDesign(cat);
                return (
                  <button
                    key={cat.id}
                    ref={(el) => {
                      categoryBtnRefs.current[cat.id] = el;
                    }}
                    type="button"
                    role="tab"
                    aria-selected={isActive}
                    onClick={() => handleSelectCategory(cat.id)}
                    style={{
                      touchAction: 'manipulation',
                      ...(isActive ? { borderColor: primaryColor, color: primaryColor } : {}),
                    }}
                    className={`snap-start shrink-0 px-3 py-2 border-b-[2.5px] text-xs leading-none whitespace-nowrap inline-flex items-center gap-1.5 transition-colors select-none ${
                      isActive
                        ? 'font-black'
                        : 'border-transparent text-zinc-500 dark:text-zinc-400 font-bold hover:text-zinc-900 dark:hover:text-white'
                    }`}
                  >
                    {useCustomIcon && (
                      <CategoryIconBadge category={cat} alt="" size="xs" className="shrink-0" />
                    )}
                    <span>{cat.name}</span>
                  </button>
                );
              }

              if (cartaConfig.categoryStyle === 'cards-mini') {
                const useCustomIcon = hasCustomCategoryIconDesign(cat);
                return (
                  <button
                    key={cat.id}
                    ref={(el) => {
                      categoryBtnRefs.current[cat.id] = el;
                    }}
                    type="button"
                    role="tab"
                    aria-selected={isActive}
                    onClick={() => handleSelectCategory(cat.id)}
                    style={{
                      touchAction: 'manipulation',
                      ...(isActive
                        ? { backgroundColor: primaryColor, borderColor: primaryColor, color: '#ffffff' }
                        : {}),
                    }}
                    className={`snap-start shrink-0 min-w-[74px] px-2.5 py-2 rounded-2xl border-[1.5px] flex flex-col items-center gap-1.5 carta-m3-press transition-colors select-none ${
                      isActive
                        ? 'shadow-[0_4px_12px_-4px_rgba(0,0,0,0.3)] font-extrabold'
                        : 'bg-white dark:bg-zinc-900 border-zinc-200/85 dark:border-zinc-800 text-zinc-700 dark:text-zinc-200 font-bold'
                    }`}
                  >
                    {useCustomIcon ? (
                      <CategoryIconBadge
                        category={cat}
                        alt=""
                        size="md"
                        className="w-10 h-10 rounded-xl shrink-0"
                      />
                    ) : (
                      <span
                        className={`relative w-10 h-10 rounded-xl overflow-hidden flex items-center justify-center shrink-0 ${
                          isActive
                            ? 'bg-white/20 text-white'
                            : 'bg-[#EEF1F6] dark:bg-zinc-800 text-zinc-600 dark:text-zinc-300'
                        }`}
                      >
                        {cat.image ? (
                          <SmartImage
                            src={cat.image}
                            alt=""
                            width={40}
                            height={40}
                            targetWidth={96}
                            sizes="40px"
                            loading="eager"
                            fetchPriority="auto"
                            wrapperClassName="relative w-full h-full overflow-hidden rounded-xl"
                            imgClassName="w-full h-full object-cover"
                            skeletonClassName="rounded-xl"
                            fallback={
                              <span className="text-xs font-black">{cat.name.charAt(0).toUpperCase()}</span>
                            }
                          />
                        ) : cat.id === 'all' ? (
                          <LayoutGrid className="w-4 h-4" />
                        ) : (
                          <span className="text-xs font-black">{cat.name.charAt(0).toUpperCase()}</span>
                        )}
                      </span>
                    )}
                    <span className="text-[11px] leading-none whitespace-nowrap max-w-[76px] truncate">
                      {cat.name}
                    </span>
                  </button>
                );
              }

              if (cartaConfig.categoryStyle === 'pills-solid') {
                const useCustomIcon = hasCustomCategoryIconDesign(cat);
                return (
                  <button
                    key={cat.id}
                    ref={(el) => {
                      categoryBtnRefs.current[cat.id] = el;
                    }}
                    type="button"
                    role="tab"
                    aria-selected={isActive}
                    onClick={() => handleSelectCategory(cat.id)}
                    style={{
                      touchAction: 'manipulation',
                      ...(isActive
                        ? { backgroundColor: primaryColor, borderColor: primaryColor, color: '#ffffff' }
                        : {}),
                    }}
                    className={`snap-start shrink-0 h-9 px-3 rounded-full border text-xs leading-none whitespace-nowrap inline-flex items-center gap-1.5 carta-m3-press transition-colors select-none ${
                      isActive
                        ? 'font-extrabold shadow-xs'
                        : 'bg-zinc-100/90 dark:bg-zinc-800/90 border-transparent text-zinc-700 dark:text-zinc-200 font-bold'
                    }`}
                  >
                    {useCustomIcon && (
                      <CategoryIconBadge category={cat} alt="" size="xs" className="shrink-0" />
                    )}
                    <span>{cat.name}</span>
                  </button>
                );
              }

              const useCustomIcon = hasCustomCategoryIconDesign(cat);
              return (
                <button
                  key={cat.id}
                  ref={(el) => {
                    categoryBtnRefs.current[cat.id] = el;
                  }}
                  type="button"
                  role="tab"
                  aria-selected={isActive}
                  onClick={() => handleSelectCategory(cat.id)}
                  style={{
                    touchAction: 'manipulation',
                    ...(isActive
                      ? { backgroundColor: primaryColor, borderColor: primaryColor, color: '#ffffff' }
                      : {}),
                  }}
                  className={`snap-start shrink-0 h-11 pl-1.5 pr-4 rounded-full border-[1.5px] inline-flex items-center gap-2 carta-m3-press transition-colors select-none ${
                    isActive
                      ? 'shadow-[0_4px_12px_-4px_rgba(0,0,0,0.3)] font-extrabold'
                      : 'bg-white dark:bg-zinc-900 border-zinc-200/85 dark:border-zinc-800 text-zinc-700 dark:text-zinc-200 font-bold'
                  }`}
                >
                  {useCustomIcon ? (
                    <CategoryIconBadge
                      category={cat}
                      alt=""
                      size="sm"
                      className="w-7 h-7 rounded-full shrink-0"
                    />
                  ) : (
                    <span
                      className={`relative w-7 h-7 rounded-full overflow-hidden flex items-center justify-center shrink-0 ${
                        isActive
                          ? 'bg-white/20 text-white'
                          : 'bg-[#EEF1F6] dark:bg-zinc-800 text-zinc-600 dark:text-zinc-300'
                      }`}
                    >
                      {cat.image ? (
                        <SmartImage
                          src={cat.image}
                          alt=""
                          width={28}
                          height={28}
                          targetWidth={96}
                          sizes="28px"
                          loading="eager"
                          fetchPriority="auto"
                          wrapperClassName="relative w-full h-full overflow-hidden rounded-full"
                          imgClassName="w-full h-full object-cover"
                          skeletonClassName="rounded-full"
                          fallback={
                            <span className="text-xs font-black">{cat.name.charAt(0).toUpperCase()}</span>
                          }
                        />
                      ) : cat.id === 'all' ? (
                        <LayoutGrid className="w-3.5 h-3.5" />
                      ) : (
                        <span className="text-xs font-black">{cat.name.charAt(0).toUpperCase()}</span>
                      )}
                    </span>
                  )}
                  <span className="text-xs leading-none whitespace-nowrap">{cat.name}</span>
                </button>
              );
            })}
          </div>
        </div>
      </nav>

      {/* Main Product Feed */}
      <main className="max-w-lg md:max-w-3xl lg:max-w-5xl mx-auto px-3 sm:px-4 pl-[max(0.75rem,env(safe-area-inset-left,0px))] pr-[max(0.75rem,env(safe-area-inset-right,0px))] pt-3.5 space-y-3">
        {/* Tarjeta de Fidelización en la Carta (100% configurable desde Beneficios) */}
        {isLoyaltyActive && cartaLoyaltyDisplayMode === 'floating_banner' && (
          <button
            type="button"
            onClick={() => setLoyaltyModalOpen(true)}
            className="w-full text-left rounded-2xl border border-amber-500/30 bg-gradient-to-r from-zinc-900 via-zinc-900 to-zinc-800 dark:from-zinc-900 dark:to-zinc-800 text-white px-3.5 py-2.5 shadow-sm flex items-center justify-between gap-3 active:scale-[0.99] transition-transform"
          >
            <div className="flex items-center gap-2.5 min-w-0 flex-1">
              <div
                style={{ backgroundColor: pointsConfig.cardAccentColor || '#f59e0b' }}
                className="w-9 h-9 rounded-xl text-zinc-950 flex items-center justify-center shrink-0 shadow-xs"
              >
                {isLoyaltyCardFull || redeemableLoyaltyRewards.length > 0 ? (
                  <Gift className="w-4 h-4" />
                ) : (
                  <Crown className="w-4 h-4" />
                )}
              </div>
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-1.5">
                  <span className="text-xs font-black truncate">
                    {pointsConfig.cardTitle || 'Tarjeta de Fidelización'}
                  </span>
                  {appliedLoyaltyReward && (
                    <span className="px-1.5 py-0.5 rounded-full bg-emerald-500/20 text-emerald-300 text-[9px] font-black uppercase shrink-0">
                      Premio aplicado
                    </span>
                  )}
                </div>
                <div className="text-[11px] text-white/75 truncate mt-0.5">
                  {isLoyaltyCardFull || redeemableLoyaltyRewards.length > 0
                    ? `¡Tienes ${customerLoyaltyPoints} sellos! Toca para canjear tu premio`
                    : matchedLoyaltyProfile.identified
                    ? `Llevas ${customerLoyaltyPoints} de ${loyaltyGoal} sellos · Toca para ver premios`
                    : `Acumula ${loyaltyGoal} sellos y gana premios · Ver mi tarjeta`}
                </div>
              </div>
            </div>
            <div className="flex items-center gap-1.5 shrink-0">
              <span
                style={{ backgroundColor: pointsConfig.cardAccentColor || '#f59e0b' }}
                className="px-2.5 py-1 rounded-full text-[11px] font-black text-zinc-950 tabular-nums whitespace-nowrap"
              >
                {matchedLoyaltyProfile.identified ? `${customerLoyaltyPoints}/${loyaltyGoal}` : 'Ver'}
              </span>
            </div>
          </button>
        )}

        {isLoyaltyActive && cartaLoyaltyDisplayMode === 'top_section' && (
          <section className="space-y-2">
            <div className="max-w-md mx-auto">
              <LoyaltyCardView
                config={pointsConfig}
                points={customerLoyaltyPoints}
                rewardsCount={redeemableLoyaltyRewards.length}
              />
            </div>
            <div className="max-w-md mx-auto flex items-center justify-between gap-2 px-1">
              <span className="text-[11px] font-semibold text-zinc-600 dark:text-zinc-400 truncate">
                {matchedLoyaltyProfile.identified
                  ? isLoyaltyCardFull || redeemableLoyaltyRewards.length > 0
                    ? `¡${redeemableLoyaltyRewards.length || 1} premio(s) listo(s) para canjear!`
                    : `Te faltan ${Math.max(0, loyaltyGoal - customerLoyaltyPoints)} sello(s) para completar tu tarjeta`
                  : 'Ingresa tu WhatsApp para ver tus sellos acumulados'}
              </span>
              <button
                type="button"
                onClick={() => setLoyaltyModalOpen(true)}
                style={{ backgroundColor: primaryColor }}
                className="h-8 px-3 rounded-full text-white text-[11px] font-extrabold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 active:scale-95 transition-transform"
              >
                <Gift className="w-3.5 h-3.5 shrink-0" />
                <span>
                  {matchedLoyaltyProfile.identified
                    ? redeemableLoyaltyRewards.length > 0
                      ? 'Canjear premio'
                      : 'Ver premios'
                    : 'Ver mis sellos'}
                </span>
              </button>
            </div>
          </section>
        )}
        {matchedAccountName && (
          <div className="px-3.5 py-2.5 rounded-2xl bg-emerald-500/10 border border-emerald-500/25 flex items-center gap-2.5 text-xs text-emerald-800 dark:text-emerald-300">
            <UserCheck className="w-4 h-4 shrink-0" />
            <span className="truncate">
              Hola <strong>{matchedAccountName}</strong>, tus datos se cargarán automáticamente.
            </span>
          </div>
        )}

        {isCatalogLoading ? (
          <div
            aria-label="Cargando carta"
            aria-busy="true"
            className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-2 min-[360px]:gap-2.5 sm:gap-3.5"
          >
            {Array.from({ length: 6 }).map((_, idx) => (
              <CartaProductCardSkeleton key={`prod-skel-${idx}`} />
            ))}
          </div>
        ) : filteredProducts.length === 0 ? (
          <div className="py-16 text-center space-y-2.5">
            <div className="w-12 h-12 rounded-2xl bg-zinc-200/70 dark:bg-zinc-800 mx-auto flex items-center justify-center text-zinc-400">
              <ShoppingBag className="w-5 h-5" />
            </div>
            <p className="text-sm font-extrabold text-zinc-800 dark:text-zinc-200">
              No hay productos en esta categoría
            </p>
            <p className="text-xs text-zinc-500">
              Selecciona otra categoría en el slider superior.
            </p>
            {selectedCategory !== 'all' && (
              <button
                type="button"
                onClick={() => handleSelectCategory('all')}
                style={{ backgroundColor: primaryColor, touchAction: 'manipulation' }}
                className="mt-2 px-4 py-2.5 rounded-full text-xs font-extrabold text-white active:scale-[0.96] transition-transform select-none"
              >
                Ver toda la carta
              </button>
            )}
          </div>
        ) : (
          <div
            className={`grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-2 min-[360px]:gap-2.5 sm:gap-3.5 transition-opacity duration-150 ${
              isSearchPending ? 'opacity-65' : 'opacity-100'
            }`}
          >
            {filteredProducts.map((product, idx) => {
              const isAvailable = resolveProductAvailability(product, selectedTenantId);
              const { price, isFrom, compareAt } = getProductDisplayPrice(product);
              const customizable = productNeedsCustomizer(product);
              const qtyInCart = cartQtyByProductId[product.id] || 0;

              return (
                <CartaProductCard
                  key={product.id}
                  product={product}
                  index={idx}
                  isAvailable={isAvailable}
                  price={price}
                  isFrom={isFrom}
                  compareAt={compareAt}
                  customizable={customizable}
                  qtyInCart={qtyInCart}
                  primaryColor={primaryColor}
                  cardStyle={cartaConfig.productCardStyle}
                  onOpenDetail={handleOpenProductDetail}
                  onQuickAction={handleQuickProductAction}
                />
              );
            })}
          </div>
        )}
      </main>

      {/* Sticky Bottom M3 Extended FAB Cart Bar (Protegida contra safe-area y botones táctiles de navegación móvil) */}
      {totalItemsCount > 0 && (
        <div className="fixed inset-x-0 bottom-0 z-40 pl-[max(0.75rem,env(safe-area-inset-left,0px))] pr-[max(0.75rem,env(safe-area-inset-right,0px))] pt-4 pb-[calc(1.5rem+env(safe-area-inset-bottom,0px))] bg-gradient-to-t from-[#F3F5F9] via-[#F3F5F9]/95 to-transparent dark:from-[#0D0E12] dark:via-[#0D0E12]/95 pointer-events-none">
          <div className="max-w-lg md:max-w-xl mx-auto pointer-events-auto carta-m3-fab-in">
            <button
              type="button"
              data-track-label="Abrir Checkout"
              onClick={openComandaDrawer}
              style={
                cartaConfig.checkoutStyle === 'editorial'
                  ? { touchAction: 'manipulation' }
                  : { backgroundColor: primaryColor, touchAction: 'manipulation' }
              }
              className={`w-full min-h-[58px] px-4 py-3 shadow-[0_12px_28px_-6px_rgba(0,0,0,0.36)] flex items-center justify-between gap-2.5 sm:gap-3 carta-m3-press select-none ${
                cartaConfig.checkoutStyle === 'editorial'
                  ? 'rounded-xl bg-zinc-950 dark:bg-white text-white dark:text-zinc-950'
                  : cartaConfig.checkoutStyle === 'vivid'
                  ? 'rounded-2xl text-white'
                  : 'rounded-[24px] text-white'
              }`}
            >
              <div className="flex items-center gap-3 min-w-0 flex-1">
                <span
                  key={totalItemsCount}
                  className="carta-m3-badge-pop min-w-[30px] h-8 px-2.5 rounded-full bg-white/22 flex items-center justify-center text-xs font-black tabular-nums shrink-0"
                >
                  {totalItemsCount}
                </span>
                <div className="text-left leading-tight min-w-0 flex-1">
                  <div className="text-[13.5px] sm:text-sm font-black truncate">
                    {confirmedOrder ? `Pedido #${confirmedOrder.orderNumber} confirmado` : 'Ver mi pedido'}
                  </div>
                  <div className="text-[11px] text-white/85 truncate">
                    {confirmedOrder ? 'Toca para volver al chat de WhatsApp' : 'Confirmar entrega y forma de pago'}
                  </div>
                </div>
              </div>
              <div className="flex items-center gap-1.5 font-black text-sm sm:text-base shrink-0 tabular-nums">
                <span>{formatSoles(discountedSubtotal)}</span>
                <ShoppingBag className="w-[18px] h-[18px] shrink-0" />
              </div>
            </button>
          </div>
        </div>
      )}

      {/* Product Detail Full-Screen View (100% de lógicas, tamaños, múltiples, incluidos, extras y sub-extras del ERP) */}
      <ProductCustomizerModal
        product={customizingProduct}
        isOpen={Boolean(customizingProduct)}
        onClose={closeProductDetailView}
        onAddToCart={handleAddToCart}
        mode="storefront"
        previewTenantId={selectedTenantId}
        layoutVariant="carta_sheet"
        cartaStyle={cartaConfig.productDetailStyle}
      />

      {/* Full-Screen App Comanda, Entrega y Pago, y Confirmación (adaptado al estilo Checkout del Constructor de Carta) */}
      {drawerOpen && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 bg-black/50 md:backdrop-blur-xs overflow-hidden overscroll-contain flex items-stretch md:items-center md:justify-center"
          onClick={closeCheckoutDrawerCompletely}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className={`carta-product-view-enter w-full md:max-w-[540px] h-full md:h-[92dvh] flex flex-col overflow-hidden md:shadow-2xl text-zinc-950 dark:text-white ${
              cartaConfig.checkoutStyle === 'editorial'
                ? 'md:rounded-xl bg-[#FAFAF7] dark:bg-[#101012] md:border md:border-zinc-300 dark:md:border-zinc-700'
                : cartaConfig.checkoutStyle === 'vivid'
                ? 'md:rounded-[26px] bg-[#F5F6FA] dark:bg-[#0D0E14]'
                : 'md:rounded-[30px] bg-[#F3F5F9] dark:bg-[#0D0E12]'
            }`}
          >
            {/* Top App Bar del Checkout */}
            <div
              className={`pl-[max(1rem,env(safe-area-inset-left,0px))] pr-[max(1rem,env(safe-area-inset-right,0px))] pt-[max(0.95rem,env(safe-area-inset-top))] pb-3.5 border-b flex items-center justify-between gap-3 shrink-0 ${
                cartaConfig.checkoutStyle === 'vivid'
                  ? 'border-transparent text-white'
                  : cartaConfig.checkoutStyle === 'editorial'
                  ? 'bg-white dark:bg-[#161618] border-zinc-300 dark:border-zinc-700'
                  : 'bg-[#F9FAFC] dark:bg-[#121318] border-zinc-200/80 dark:border-zinc-800'
              }`}
              style={
                cartaConfig.checkoutStyle === 'vivid'
                  ? { backgroundColor: primaryColor }
                  : undefined
              }
            >
              <div className="flex items-center gap-3 min-w-0">
                <button
                  type="button"
                  data-track-label={
                    !confirmedOrder && checkoutStep === 'entrega_pago'
                      ? 'Checkout Volver a Comanda'
                      : 'Cerrar Checkout'
                  }
                  onClick={stepBackInCheckout}
                  aria-label={
                    !confirmedOrder && checkoutStep === 'entrega_pago'
                      ? 'Volver a tu pedido'
                      : 'Volver a la carta'
                  }
                  className="w-11 h-11 rounded-full bg-white dark:bg-zinc-900 border border-zinc-200/80 dark:border-zinc-800 flex items-center justify-center text-zinc-800 dark:text-zinc-100 shrink-0 carta-m3-press shadow-2xs"
                >
                  <ArrowLeft className="w-5 h-5" />
                </button>
                <div className="min-w-0">
                  <h3
                    className={`text-[17px] font-black tracking-tight truncate leading-tight ${
                      cartaConfig.checkoutStyle === 'vivid'
                        ? 'text-white'
                        : 'text-zinc-950 dark:text-white'
                    }`}
                  >
                    {confirmedOrder
                      ? 'Pedido Confirmado'
                      : checkoutStep === 'comanda'
                        ? 'Tu Pedido'
                        : 'Entrega y Pago'}
                  </h3>
                  <p
                    className={`text-xs font-medium truncate mt-0.5 ${
                      cartaConfig.checkoutStyle === 'vivid'
                        ? 'text-white/85'
                        : 'text-zinc-500 dark:text-zinc-400'
                    }`}
                  >
                    {confirmedOrder
                      ? `Orden #${String(confirmedOrder.orderNumber || '').replace(/^#+/, '')}`
                      : checkoutStep === 'comanda'
                        ? `${totalItemsCount} ${totalItemsCount === 1 ? 'producto' : 'productos'} · ${currentBranch?.name || brandName}`
                        : currentBranch?.name || brandName}
                  </p>
                </div>
              </div>

              {!confirmedOrder && checkoutStep === 'comanda' && cart.length > 0 ? (
                <button
                  type="button"
                  data-track-label="Vaciar Comanda"
                  onClick={handleClearCart}
                  aria-label="Vaciar pedido"
                  className="w-11 h-11 rounded-full bg-white dark:bg-zinc-900 border border-zinc-200/80 dark:border-zinc-800 flex items-center justify-center text-zinc-600 dark:text-zinc-300 hover:text-rose-600 dark:hover:text-rose-400 shrink-0 carta-m3-press shadow-2xs"
                >
                  <Trash2 className="w-[18px] h-[18px]" />
                </button>
              ) : (
                <button
                  type="button"
                  data-track-label="Cerrar Checkout"
                  onClick={closeCheckoutDrawerCompletely}
                  aria-label="Cerrar"
                  className="w-11 h-11 rounded-full bg-white dark:bg-zinc-900 border border-zinc-200/80 dark:border-zinc-800 flex items-center justify-center text-zinc-500 shrink-0 carta-m3-press shadow-2xs"
                >
                  <X className="w-5 h-5" />
                </button>
              )}
            </div>

            {/* Scrollable Body (espacioso M3) */}
            <div className="flex-1 min-h-0 overflow-y-auto overscroll-y-contain pl-[max(1rem,env(safe-area-inset-left,0px))] pr-[max(1rem,env(safe-area-inset-right,0px))] sm:px-5 py-5 space-y-5">
              {/* VISTA FINAL: GRACIAS POR TU PEDIDO */}
              {confirmedOrder ? (
                <div className="space-y-4 py-2">
                  <div className="bg-white dark:bg-zinc-900 rounded-3xl border border-zinc-200/80 dark:border-zinc-800 p-6 text-center space-y-3 shadow-[0_4px_20px_rgba(0,0,0,0.04)]">
                    <div className="w-16 h-16 rounded-full bg-emerald-500/12 text-emerald-600 dark:text-emerald-400 mx-auto flex items-center justify-center">
                      <CheckCircle2 className="w-9 h-9 stroke-[2.2]" />
                    </div>
                    <div className="space-y-1">
                      <h4 className="text-xl font-black tracking-tight text-zinc-950 dark:text-white">
                        ¡Gracias por tu pedido!
                      </h4>
                      <p className="text-xs font-bold text-emerald-600 dark:text-emerald-400">
                        Orden #{String(confirmedOrder.orderNumber || '').replace(/^#+/, '')} confirmada
                      </p>
                      <p className="text-xs text-zinc-500 dark:text-zinc-400 max-w-xs mx-auto leading-relaxed pt-1">
                        {lastOrderWhatsAppSent
                          ? 'Ya te enviamos el detalle completo de tu pedido y método de pago directo a tu chat de WhatsApp. Puedes cerrar esta ventana.'
                          : 'Tu pedido ya está registrado en cocina. Toca el botón verde abajo para recibir tu detalle y avisos de estado en tu WhatsApp.'}
                      </p>
                    </div>
                    <div className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-zinc-100 dark:bg-zinc-800 text-[11px] font-bold text-zinc-600 dark:text-zinc-300">
                      <Clock className="w-3.5 h-3.5 text-emerald-500" />
                      <span>Tiempo estimado: ~{confirmedOrder.estimatedMinutes || 35} min</span>
                    </div>
                  </div>

                  {/* Resumen detallado en pantalla de gracias */}
                  <div className="bg-white dark:bg-zinc-900 rounded-2xl border border-zinc-200/80 dark:border-zinc-800 p-4 space-y-3 shadow-[0_2px_10px_rgba(0,0,0,0.03)]">
                    <div className="text-xs font-extrabold uppercase tracking-wider text-zinc-400">
                      Resumen del pedido
                    </div>
                    <div className="space-y-2.5 divide-y divide-zinc-100 dark:divide-zinc-800">
                      {confirmedOrder.items.map((it) => (
                        <div key={it.itemId} className="pt-2.5 first:pt-0 flex items-start justify-between gap-3">
                          <div className="min-w-0 flex-1 space-y-0.5">
                            <div className="text-xs font-extrabold text-zinc-950 dark:text-white leading-snug">
                              {it.quantity}x {it.productName}
                              {it.size?.name ? ` (${it.size.name})` : ''}
                            </div>
                            <OrderItemBreakdown
                              subOptions={it.subOptions}
                              extras={it.extras}
                              variant="compact"
                              showPrices={false}
                              className="mt-1"
                            />
                          </div>
                          <span className="text-xs font-black text-zinc-900 dark:text-white tabular-nums shrink-0">
                            {formatSoles(it.totalPrice)}
                          </span>
                        </div>
                      ))}
                    </div>

                    <div className="pt-3 border-t border-zinc-100 dark:border-zinc-800 space-y-1.5 text-xs">
                      <div className="flex items-center justify-between text-zinc-500">
                        <span>Entrega</span>
                        <span className="font-bold text-zinc-800 dark:text-zinc-200">
                          {isTableQrMode ? `Consumo en ${qrTableLabel}` : deliveryType === 'recojo' ? 'Recojo en local' : 'Delivery'}
                        </span>
                      </div>
                      <div className="flex items-center justify-between text-zinc-500">
                        <span>Método de pago</span>
                        <span className="font-bold text-zinc-800 dark:text-zinc-200">
                          {confirmedOrder.paymentMethod === 'flow'
                            ? 'Flow (Yape / Plin / Tarjeta)'
                            : confirmedOrder.paymentMethod === 'mercadopago'
                              ? 'Mercado Pago (Yape / Tarjeta)'
                            : confirmedOrder.paymentMethod === 'culqi' || confirmedOrder.paymentMethod === 'tarjeta'
                              ? 'Tarjeta / Pago Online'
                            : confirmedOrder.paymentMethod === 'yape_plin'
                              ? 'Yape / Plin'
                              : confirmedOrder.paymentMethod === 'transferencia'
                                ? 'Transferencia'
                                : 'Efectivo'}
                        </span>
                      </div>
                      {confirmedOrder.discount > 0 && (
                        <div className="flex items-center justify-between text-emerald-600 dark:text-emerald-400 font-semibold">
                          <span>Descuento {appliedCouponCode ? `(${appliedCouponCode})` : ''}</span>
                          <span>-{formatSoles(confirmedOrder.discount)}</span>
                        </div>
                      )}
                      <div className="flex items-center justify-between text-sm font-black text-zinc-950 dark:text-white pt-1.5 border-t border-zinc-100 dark:border-zinc-800">
                        <span>{confirmedOrder.paymentStatus === 'pagado' ? 'Total pagado' : 'Total a pagar'}</span>
                        <span className="tabular-nums">{formatSoles(confirmedOrder.total)}</span>
                      </div>
                    </div>
                  </div>
                </div>
              ) : cart.length === 0 ? (
                <div className="py-16 text-center space-y-3">
                  <div className="w-14 h-14 rounded-2xl bg-zinc-200/70 dark:bg-zinc-800 mx-auto flex items-center justify-center text-zinc-400">
                    <ShoppingBag className="w-6 h-6" />
                  </div>
                  <p className="text-sm font-extrabold text-zinc-800 dark:text-zinc-200">
                    Tu pedido está vacío
                  </p>
                  <p className="text-xs text-zinc-500">
                    Agrega productos desde la carta para comenzar.
                  </p>
                  <button
                    type="button"
                    onClick={() => setDrawerOpen(false)}
                    style={{ backgroundColor: primaryColor }}
                    className="px-5 py-2.5 rounded-full text-xs font-extrabold text-white active:scale-95 transition-transform"
                  >
                    Explorar la carta
                  </button>
                </div>
              ) : checkoutStep === 'comanda' ? (
                /* PASO 1: COMANDA COMPLETA M3 ESPACIOSA */
                <div className="space-y-4">
                  {cart.map((it) => (
                    <div
                      key={it.itemId}
                      className="bg-white dark:bg-[#16181E] rounded-[24px] border border-zinc-200/80 dark:border-zinc-800 p-4 sm:p-5 shadow-[0_2px_12px_rgba(0,0,0,0.03)] space-y-4"
                    >
                      {/* Info del producto a ancho completo */}
                      <div className="flex items-start gap-3.5">
                        {it.productImage ? (
                          <SmartImage
                            src={it.productImage}
                            alt={it.productName}
                            width={72}
                            height={72}
                            targetWidth={180}
                            sizes="72px"
                            loading="lazy"
                            wrapperClassName="relative w-[72px] h-[72px] rounded-2xl overflow-hidden bg-[#F4F5F8] dark:bg-zinc-800 border border-zinc-200/60 dark:border-zinc-700 shrink-0"
                            imgClassName="w-full h-full object-cover"
                            skeletonClassName="rounded-2xl"
                          />
                        ) : (
                          <div className="w-[72px] h-[72px] rounded-2xl bg-[#F4F5F8] dark:bg-zinc-800 border border-zinc-200/60 dark:border-zinc-700 flex items-center justify-center text-zinc-400 shrink-0">
                            <ShoppingBag className="w-6 h-6" />
                          </div>
                        )}

                        <div className="min-w-0 flex-1 space-y-1.5">
                          <div className="flex items-start justify-between gap-2">
                            <h4 className="text-[15px] font-black text-zinc-950 dark:text-white leading-snug break-words">
                              {it.productName}
                            </h4>
                            {it.size?.name && (
                              <span className="px-2.5 py-0.5 rounded-full bg-[#EEF0F5] dark:bg-zinc-800 text-[11px] font-extrabold text-zinc-700 dark:text-zinc-300 shrink-0">
                                {it.size.name}
                              </span>
                            )}
                          </div>

                          {it.halfAndHalf && (
                            <div className="text-xs text-zinc-600 dark:text-zinc-400">
                              <span className="font-bold text-zinc-700 dark:text-zinc-300">Mitades:</span>{' '}
                              {it.halfAndHalf.firstHalfName} / {it.halfAndHalf.secondHalfName}
                            </div>
                          )}

                          <OrderItemBreakdown
                            subOptions={it.subOptions}
                            extras={it.extras}
                            variant="compact"
                            className="pt-1"
                          />

                          {it.notes?.trim() && (
                            <div className="text-xs italic text-zinc-600 dark:text-zinc-400 bg-[#F4F5F8] dark:bg-zinc-800/60 px-3 py-1.5 rounded-xl mt-1.5">
                              Nota: {it.notes.trim()}
                            </div>
                          )}
                        </div>
                      </div>

                      {/* Fila inferior: Precio + Selector de cantidad M3 ergonómico en cápsula */}
                      <div className="pt-3.5 border-t border-zinc-100 dark:border-zinc-800/90 flex items-center justify-between gap-3">
                        <div className="min-w-0">
                          <span className="text-base font-black text-zinc-950 dark:text-white tabular-nums block leading-tight">
                            {formatSoles(it.totalPrice)}
                          </span>
                          {it.quantity > 1 && (
                            <span className="text-[11px] font-medium text-zinc-500 dark:text-zinc-400 tabular-nums">
                              {formatSoles(it.unitPrice)} c/u
                            </span>
                          )}
                        </div>

                        <div className="inline-flex items-center h-10 p-1 gap-1 rounded-full bg-[#F1F3F7] dark:bg-zinc-800/90 border border-zinc-200/75 dark:border-zinc-700/80 shrink-0">
                          <button
                            type="button"
                            onClick={() => updateCartItemQty(it.itemId, -1)}
                            aria-label={it.quantity === 1 ? `Quitar ${it.productName}` : `Disminuir ${it.productName}`}
                            className="w-8 h-8 rounded-full bg-white dark:bg-zinc-900 shadow-2xs flex items-center justify-center text-zinc-700 dark:text-zinc-200 carta-m3-press"
                          >
                            {it.quantity === 1 ? (
                              <Trash2 className="w-4 h-4 text-rose-500" />
                            ) : (
                              <Minus className="w-4 h-4 stroke-[2.2]" />
                            )}
                          </button>
                          <span className="min-w-[28px] text-center font-black text-sm text-zinc-900 dark:text-white tabular-nums select-none">
                            {it.quantity}
                          </span>
                          <button
                            type="button"
                            onClick={() => updateCartItemQty(it.itemId, 1)}
                            aria-label={`Aumentar ${it.productName}`}
                            style={{ backgroundColor: primaryColor }}
                            className="w-8 h-8 rounded-full text-white shadow-xs flex items-center justify-center carta-m3-press"
                          >
                            <Plus className="w-4 h-4 stroke-[2.4]" />
                          </button>
                        </div>
                      </div>
                    </div>
                  ))}

                  {/* Campo de Cupón M3 */}
                  <div className="bg-white dark:bg-[#16181E] rounded-[24px] border border-zinc-200/80 dark:border-zinc-800 p-3 shadow-[0_2px_12px_rgba(0,0,0,0.03)] space-y-2">
                    {appliedCouponCode && couponDiscount > 0 ? (
                      <div className="flex items-center justify-between gap-2 px-2 py-1">
                        <div className="flex items-center gap-2 min-w-0">
                          <div className="w-8 h-8 rounded-xl bg-emerald-500/12 text-emerald-600 dark:text-emerald-400 flex items-center justify-center shrink-0">
                            <Tag className="w-4 h-4" />
                          </div>
                          <div className="min-w-0">
                            <div className="text-xs font-black text-emerald-700 dark:text-emerald-300 truncate">
                              Cupón {appliedCouponCode} aplicado
                            </div>
                            <div className="text-[11px] font-semibold text-zinc-500">
                              Ahorras {formatSoles(couponDiscount)}
                            </div>
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={handleRemoveCoupon}
                          aria-label="Quitar cupón"
                          className="h-8 px-2.5 rounded-xl bg-zinc-100 dark:bg-zinc-800 text-xs font-bold text-zinc-600 dark:text-zinc-300 hover:text-rose-600 shrink-0"
                        >
                          Quitar
                        </button>
                      </div>
                    ) : (
                      <div className="flex items-center gap-2.5 p-1">
                        <Tag className="w-[18px] h-[18px] text-zinc-400 ml-2.5 shrink-0" />
                        <input
                          type="text"
                          value={couponInput}
                          onChange={(e) => {
                            setCouponInput(e.target.value.toUpperCase());
                            if (couponError) setCouponError(null);
                          }}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') {
                              e.preventDefault();
                              handleApplyCoupon();
                            }
                          }}
                          placeholder="Código de cupón"
                          className="flex-1 min-w-0 h-12 bg-transparent text-sm font-semibold text-zinc-900 dark:text-white placeholder:text-zinc-400 placeholder:font-normal outline-none uppercase"
                        />
                        <button
                          type="button"
                          onClick={handleApplyCoupon}
                          style={{ backgroundColor: primaryColor }}
                          className="h-11 px-5 rounded-full text-white text-xs font-extrabold whitespace-nowrap shrink-0 active:scale-95 transition-transform"
                        >
                          Aplicar
                        </button>
                      </div>
                    )}
                    {couponError && (
                      <p className="text-[11px] font-semibold text-rose-600 dark:text-rose-400 px-2 pb-0.5">
                        {couponError}
                      </p>
                    )}
                  </div>

                  {/* Tarjeta de Fidelización y Canje de Premios en Comanda */}
                  {isLoyaltyActive && (
                    <div className="bg-white dark:bg-[#16181E] rounded-[24px] border border-amber-500/25 p-3 shadow-[0_2px_12px_rgba(0,0,0,0.03)] space-y-2">
                      {appliedLoyaltyReward ? (
                        <div className="flex items-center justify-between gap-2 px-1">
                          <div className="flex items-center gap-2 min-w-0">
                            <div className="w-8 h-8 rounded-xl bg-amber-500/15 text-amber-600 dark:text-amber-400 flex items-center justify-center shrink-0">
                              <Trophy className="w-4 h-4" />
                            </div>
                            <div className="min-w-0">
                              <div className="text-xs font-black text-amber-700 dark:text-amber-300 truncate">
                                Premio: {appliedLoyaltyReward.title}
                              </div>
                              <div className="text-[11px] font-semibold text-zinc-500">
                                Canjeas {appliedLoyaltyReward.pointsCost} sellos · Ahorras {formatSoles(rewardDiscount)}
                              </div>
                            </div>
                          </div>
                          <button
                            type="button"
                            onClick={() => setAppliedRewardId(null)}
                            className="h-8 px-2.5 rounded-xl bg-zinc-100 dark:bg-zinc-800 text-xs font-bold text-zinc-600 dark:text-zinc-300 hover:text-rose-600 whitespace-nowrap shrink-0"
                          >
                            Quitar
                          </button>
                        </div>
                      ) : (
                        <div className="flex items-center justify-between gap-2 px-1">
                          <div className="flex items-center gap-2 min-w-0">
                            <div className="w-8 h-8 rounded-xl bg-amber-500/15 text-amber-600 dark:text-amber-400 flex items-center justify-center shrink-0">
                              <Crown className="w-4 h-4" />
                            </div>
                            <div className="min-w-0">
                              <div className="text-xs font-black text-zinc-900 dark:text-white truncate">
                                {willEarnLoyaltyPoints > 0
                                  ? `Sumas +${willEarnLoyaltyPoints} ${willEarnLoyaltyPoints === 1 ? 'sello' : 'sellos'} con este pedido`
                                  : pointsConfig.cardTitle || 'Tarjeta de Fidelización'}
                              </div>
                              <div className="text-[11px] font-semibold text-zinc-500 truncate">
                                {redeemableLoyaltyRewards.length > 0
                                  ? `Tienes ${customerLoyaltyPoints} sellos · ¡${redeemableLoyaltyRewards.length} premio(s) disponible(s)!`
                                  : matchedLoyaltyProfile.identified
                                  ? `Llevas ${customerLoyaltyPoints}/${loyaltyGoal} sellos acumulados`
                                  : `Compra mínima ${formatSoles(Number(pointsConfig.minPurchaseAmountForPoint || 0))} para sumar sello`}
                              </div>
                            </div>
                          </div>
                          <button
                            type="button"
                            onClick={() => setLoyaltyModalOpen(true)}
                            className="h-8 px-3 rounded-full bg-amber-500/15 text-amber-700 dark:text-amber-300 text-[11px] font-black whitespace-nowrap shrink-0 hover:bg-amber-500/25 transition-colors"
                          >
                            {redeemableLoyaltyRewards.length > 0 ? 'Canjear' : 'Mi tarjeta'}
                          </button>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              ) : (
                /* PASO 2: ENTREGA Y PAGO (Material Design 3 espacioso y ergonómico) */
                <div className="space-y-4">
                  {/* Botones Delivery / Recojo o Banner de Mesa QR (Salón) */}
                  {isTableQrMode ? (
                    <div className="bg-emerald-500/10 border border-emerald-500/25 rounded-2xl p-3.5 flex items-center gap-3">
                      <div className="w-10 h-10 rounded-xl bg-emerald-600 text-white flex items-center justify-center shrink-0">
                        <Store className="w-5 h-5" />
                      </div>
                      <div className="min-w-0">
                        <p className="text-xs font-extrabold text-emerald-800 dark:text-emerald-200">
                          Pedido en Salón · {qrTableLabel}
                        </p>
                        <p className="text-[11px] text-emerald-700/80 dark:text-emerald-300/80 truncate">
                          {currentBranch?.name || brandName} · Sin costo de envío, llega directo a tu mesa
                        </p>
                      </div>
                    </div>
                  ) : (
                    <div className="bg-white dark:bg-zinc-900 rounded-full border border-zinc-200/80 dark:border-zinc-800 p-1.5 grid grid-cols-2 gap-1.5 shadow-[0_2px_10px_rgba(0,0,0,0.03)]">
                      <button
                        type="button"
                        data-track-label="Entrega: Delivery"
                        onClick={() => {
                          setDeliveryType('delivery');
                          setPaymentError(null);
                        }}
                        className={`h-12 px-3 rounded-full text-xs sm:text-[13px] font-extrabold inline-flex items-center justify-center gap-2 transition-colors whitespace-nowrap min-w-0 ${
                          deliveryType === 'delivery'
                            ? 'text-white shadow-sm'
                            : 'text-zinc-600 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800'
                        }`}
                        style={deliveryType === 'delivery' ? { backgroundColor: primaryColor } : undefined}
                      >
                        <Truck className="w-4 h-4 shrink-0" />
                        <span className="truncate">Delivery</span>
                      </button>
                      <button
                        type="button"
                        data-track-label="Entrega: Recojo"
                        onClick={() => {
                          setDeliveryType('recojo');
                          setPaymentError(null);
                          setInvalidField(null);
                        }}
                        className={`h-12 px-3 rounded-full text-xs sm:text-[13px] font-extrabold inline-flex items-center justify-center gap-2 transition-colors whitespace-nowrap min-w-0 ${
                          deliveryType === 'recojo'
                            ? 'text-white shadow-sm'
                            : 'text-zinc-600 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800'
                        }`}
                        style={deliveryType === 'recojo' ? { backgroundColor: primaryColor } : undefined}
                      >
                        <Store className="w-4 h-4 shrink-0" />
                        <span className="truncate">Recojo en local</span>
                      </button>
                    </div>
                  )}

                  {/* Datos del cliente (Material Design 3 campos amplios) */}
                  <div className="bg-white dark:bg-zinc-900 rounded-[24px] border border-zinc-200/80 dark:border-zinc-800 p-4 sm:p-5 space-y-3.5 shadow-[0_2px_12px_rgba(0,0,0,0.03)]">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[13px] font-extrabold tracking-tight text-zinc-900 dark:text-white">
                        Tus datos de contacto
                      </span>
                      {(initialPhone || matchedAccountName) && (
                        <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-emerald-500/12 text-emerald-700 dark:text-emerald-300 text-[11px] font-bold">
                          <MessageCircle className="w-3.5 h-3.5" />
                          WhatsApp
                        </span>
                      )}
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                      <div className="space-y-1.5">
                        <label className="text-xs font-semibold text-zinc-600 dark:text-zinc-300 block pl-1">
                          Nombre completo <span className="text-rose-500">*</span>
                        </label>
                        <input
                          type="text"
                          value={customerName}
                          onChange={(e) => {
                            setCustomerName(e.target.value);
                            if (paymentError) setPaymentError(null);
                          }}
                          placeholder="Ej. María Pérez"
                          className={`w-full h-[52px] px-4 rounded-2xl bg-zinc-50/90 dark:bg-zinc-800/70 border-[1.5px] text-sm font-medium text-zinc-900 dark:text-white placeholder:text-zinc-400 outline-none transition-colors ${
                            customerName.trim().length < 2
                              ? 'border-amber-400/90 dark:border-amber-500/60 focus:border-amber-500'
                              : 'border-zinc-200/90 dark:border-zinc-700 focus:border-zinc-500 dark:focus:border-zinc-400 focus:bg-white dark:focus:bg-zinc-900'
                          }`}
                        />
                      </div>
                      <div className="space-y-1.5">
                        <label className="text-xs font-semibold text-zinc-600 dark:text-zinc-300 block pl-1">
                          Número de WhatsApp <span className="text-rose-500">*</span>
                        </label>
                        <input
                          type="tel"
                          inputMode="tel"
                          value={customerPhoneInput}
                          onChange={(e) => {
                            setCustomerPhoneInput(e.target.value);
                            if (paymentError) setPaymentError(null);
                          }}
                          placeholder="Celular (9 dígitos)"
                          className={`w-full h-[52px] px-4 rounded-2xl bg-zinc-50/90 dark:bg-zinc-800/70 border-[1.5px] text-sm font-medium text-zinc-900 dark:text-white placeholder:text-zinc-400 outline-none transition-colors ${
                            customerPhoneInput.replace(/\D/g, '').length < 9
                              ? 'border-amber-400/90 dark:border-amber-500/60 focus:border-amber-500'
                              : 'border-zinc-200/90 dark:border-zinc-700 focus:border-zinc-500 dark:focus:border-zinc-400 focus:bg-white dark:focus:bg-zinc-900'
                          }`}
                        />
                      </div>
                    </div>
                  </div>

                  {/* Dirección (Delivery) o Local (Recojo) */}
                  {deliveryType === 'delivery' ? (
                    <div className="bg-white dark:bg-zinc-900 rounded-[24px] border border-zinc-200/80 dark:border-zinc-800 p-4 sm:p-5 space-y-3.5 shadow-[0_2px_12px_rgba(0,0,0,0.03)]">
                      <span className="text-[13px] font-extrabold tracking-tight text-zinc-900 dark:text-white block">
                        Dirección de entrega
                      </span>

                      <div
                        ref={geoCardRef}
                        className={`p-2.5 rounded-xl border space-y-2 ${
                          isDeliveryBlockedByCoverage
                            ? 'bg-amber-500/10 border-amber-500/35'
                            : userCoords
                              ? 'bg-emerald-500/10 border-emerald-500/25'
                              : 'bg-rose-500/5 border-rose-500/35'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-1.5 min-w-0 text-xs font-bold">
                            <Navigation
                              className={`w-3.5 h-3.5 shrink-0 ${
                                isDeliveryBlockedByCoverage
                                  ? 'text-amber-600 dark:text-amber-400'
                                  : userCoords
                                    ? 'text-emerald-600 dark:text-emerald-400'
                                    : 'text-rose-500'
                              }`}
                            />
                            <span className="truncate">
                              {isLocating
                                ? userCoords
                                  ? 'Afinando precisión GPS...'
                                  : 'Detectando GPS preciso...'
                                : isDeliveryBlockedByCoverage
                                  ? 'GPS fuera de zona habitual'
                                  : userCoords
                                    ? `GPS preciso (${activeBranchDistanceInfo?.distanceKm?.toFixed(1) ?? '0.0'} km)`
                                    : 'Ubicación GPS precisa (obligatoria)'}
                            </span>
                          </div>
                          <button
                            type="button"
                            data-track-label="Actualizar GPS"
                            disabled={isLocating}
                            onClick={() => requestUserLocation(false)}
                            style={!userCoords ? { backgroundColor: primaryColor, color: '#ffffff' } : undefined}
                            className={`px-2.5 py-1.5 rounded-lg text-[11px] font-bold whitespace-nowrap shrink-0 active:scale-95 transition-transform disabled:opacity-60 ${
                              userCoords
                                ? 'bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-700 text-zinc-700 dark:text-zinc-200'
                                : 'shadow-xs'
                            }`}
                          >
                            {isLocating ? 'Ubicando...' : userCoords ? 'Actualizar' : 'Detectar GPS'}
                          </button>
                        </div>

                        {/* Coordenadas GPS exactas capturadas + Mapa interactivo para ajustar pin */}
                        {userCoords ? (
                          <div className="space-y-2">
                            <div className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg bg-white/90 dark:bg-zinc-900/90 border border-emerald-500/25 text-[11px]">
                              <div className="flex items-center gap-1.5 min-w-0">
                                <MapPin className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                                <span className="font-mono font-bold text-zinc-800 dark:text-zinc-100 truncate tabular-nums">
                                  {userCoords.lat.toFixed(6)}, {userCoords.lng.toFixed(6)}
                                </span>
                                {geoAccuracy !== null && (
                                  <span
                                    className={`px-1.5 py-0.5 rounded-md text-[10px] font-extrabold shrink-0 tabular-nums ${
                                      geoAccuracy <= 35
                                        ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                                        : geoAccuracy <= 150
                                          ? 'bg-amber-500/15 text-amber-700 dark:text-amber-300'
                                          : 'bg-rose-500/15 text-rose-700 dark:text-rose-300'
                                    }`}
                                  >
                                    ±{geoAccuracy} m
                                  </span>
                                )}
                              </div>
                              <button
                                type="button"
                                onClick={() =>
                                  void handleCopyText(
                                    `${userCoords.lat.toFixed(6)}, ${userCoords.lng.toFixed(6)}`,
                                    'Coordenadas GPS'
                                  )
                                }
                                aria-label="Copiar coordenadas GPS"
                                className="p-1 rounded-md text-zinc-500 hover:text-zinc-800 dark:hover:text-white shrink-0"
                              >
                                <Copy className="w-3.5 h-3.5" />
                              </button>
                            </div>
                            <React.Suspense
                              fallback={
                                <div className="h-36 rounded-2xl bg-zinc-200/60 dark:bg-zinc-800/60 flex items-center justify-center text-xs text-zinc-500">
                                  Cargando mapa...
                                </div>
                              }
                            >
                              <LazyAddressPinMap
                                lat={userCoords.lat}
                                lng={userCoords.lng}
                                accentColor={primaryColor}
                                onPinChange={(lat, lng) => handleSelectManualPin(lat, lng)}
                              />
                            </React.Suspense>
                          </div>
                        ) : (
                          <div className="space-y-2">
                            <p className="text-[11px] text-rose-700 dark:text-rose-300 font-medium leading-snug">
                              Pulsa <strong>Detectar GPS</strong> o marca tu ubicación exacta en el mapa para que el motorizado llegue sin desvíos.
                            </p>
                            <React.Suspense
                              fallback={
                                <div className="h-36 rounded-2xl bg-zinc-200/60 dark:bg-zinc-800/60 flex items-center justify-center text-xs text-zinc-500">
                                  Cargando mapa...
                                </div>
                              }
                            >
                              <LazyAddressPinMap
                                lat={defaultBranchCoords.lat}
                                lng={defaultBranchCoords.lng}
                                accentColor={primaryColor}
                                onPinChange={(lat, lng) => handleSelectManualPin(lat, lng)}
                              />
                            </React.Suspense>
                          </div>
                        )}

                        {geoError && (
                          <p className="text-[11px] text-amber-700 dark:text-amber-300 font-medium leading-snug">
                            {geoError}
                          </p>
                        )}

                        {userCoords && !isDeliveryBlockedByCoverage && (
                          <div className="flex items-center justify-between gap-2 text-[11px] text-emerald-700 dark:text-emerald-300">
                            <span className="truncate">
                              Sede: <strong>{currentBranch?.name}</strong> · {deliveryComputation.matchedBracketLabel}
                            </span>
                            <span className="font-black shrink-0">
                              {effectiveDeliveryFee > 0 ? formatSoles(effectiveDeliveryFee) : 'GRATIS'}
                            </span>
                          </div>
                        )}

                        {isDeliveryBlockedByCoverage && (
                          <div className="space-y-1.5">
                            <p className="text-[11px] text-amber-800 dark:text-amber-200">
                              Tu GPS marca lejos de la sede ({deliveryComputation.matchedBracketLabel}). Escribe tu dirección y validamos cobertura por WhatsApp, o elige Recojo.
                            </p>
                            <button
                              type="button"
                              data-track-label="Cambiar a Recojo desde GPS"
                              onClick={() => {
                                setDeliveryType('recojo');
                                setPaymentError(null);
                                setInvalidField(null);
                              }}
                              className="h-8 px-3 rounded-xl bg-amber-600 text-white text-[11px] font-bold inline-flex items-center gap-1.5 whitespace-nowrap"
                            >
                              <Store className="w-3.5 h-3.5" />
                              Cambiar a Recojo en local
                            </button>
                          </div>
                        )}
                      </div>

                      <div className="space-y-3">
                        <div className="space-y-1.5">
                          <label className="text-xs font-semibold text-zinc-600 dark:text-zinc-300 block pl-1">
                            Dirección exacta <span className="text-rose-500">*</span>
                          </label>
                          <input
                            ref={addressInputRef}
                            type="text"
                            value={address}
                            onChange={(e) => {
                              userEditedAddressRef.current = true;
                              setAddress(e.target.value);
                              if (invalidField === 'address') setInvalidField(null);
                              if (paymentError) setPaymentError(null);
                            }}
                            placeholder="Ej. Av. Universitaria 1240, Urb. ..."
                            className={`w-full h-[52px] px-4 rounded-2xl bg-zinc-50/90 dark:bg-zinc-800/70 border-[1.5px] text-sm font-medium text-zinc-900 dark:text-white placeholder:text-zinc-400 outline-none transition-colors ${
                              invalidField === 'address'
                                ? 'border-rose-500 ring-2 ring-rose-500/20 bg-rose-50/70 dark:bg-rose-950/30'
                                : 'border-zinc-200/90 dark:border-zinc-700 focus:border-zinc-500 dark:focus:border-zinc-400 focus:bg-white dark:focus:bg-zinc-900'
                            }`}
                          />
                        </div>
                        <div className="space-y-1.5">
                          <label className="text-xs font-semibold text-zinc-600 dark:text-zinc-300 block pl-1">
                            Referencia / Piso / Dpto (opcional)
                          </label>
                          <input
                            type="text"
                            value={reference}
                            onChange={(e) => setReference(e.target.value)}
                            placeholder="Ej. Frente al parque, casa blanca piso 2"
                            className="w-full h-[52px] px-4 rounded-2xl bg-zinc-50/90 dark:bg-zinc-800/70 border-[1.5px] border-zinc-200/90 dark:border-zinc-700 text-sm font-medium text-zinc-900 dark:text-white placeholder:text-zinc-400 outline-none focus:border-zinc-500 dark:focus:border-zinc-400 focus:bg-white dark:focus:bg-zinc-900 transition-colors"
                          />
                        </div>
                      </div>
                    </div>
                  ) : !isTableQrMode ? (
                    <div className="bg-white dark:bg-zinc-900 rounded-[24px] border border-zinc-200/80 dark:border-zinc-800 p-4 sm:p-5 space-y-3 shadow-[0_2px_12px_rgba(0,0,0,0.03)]">
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-1.5 min-w-0 text-xs font-extrabold text-zinc-900 dark:text-white">
                          <MapPin className="w-4 h-4 shrink-0" style={{ color: primaryColor }} />
                          <span className="truncate">
                            {userCoords && nearestBranchInfo
                              ? `Más cercano: ${nearestBranchInfo.tenant.name} (${nearestBranchInfo.distanceKm?.toFixed(1)} km)`
                              : 'Elige el local para recoger'}
                          </span>
                        </div>
                        <button
                          type="button"
                          disabled={isLocating}
                          onClick={() => requestUserLocation(false)}
                          className="px-2.5 py-1 rounded-lg bg-zinc-100 dark:bg-zinc-800 text-[11px] font-bold text-zinc-700 dark:text-zinc-200 whitespace-nowrap shrink-0 active:scale-95 transition"
                        >
                          {isLocating ? 'Ubicando...' : userCoords ? 'Actualizar' : 'Ver más cercano'}
                        </button>
                      </div>

                      {geoError && (
                        <p className="text-[11px] text-amber-700 dark:text-amber-300 font-medium">
                          {geoError}
                        </p>
                      )}

                      <div className="space-y-1.5">
                        {branchesByDistance.map(({ tenant, distanceKm }, bIdx) => {
                          const isSelected = tenant.id === selectedTenantId;
                          const isRecommended = Boolean(userCoords) && bIdx === 0;
                          return (
                            <button
                              key={tenant.id}
                              type="button"
                              onClick={() => {
                                hasManualBranchSelectionRef.current = true;
                                setSelectedTenantId(tenant.id);
                              }}
                              className={`w-full p-3 rounded-xl border text-left transition flex items-center justify-between gap-2 ${
                                isSelected
                                  ? 'border-emerald-500 bg-emerald-500/8'
                                  : 'border-zinc-200 dark:border-zinc-700 bg-zinc-50/70 dark:bg-zinc-800/60'
                              }`}
                            >
                              <div className="min-w-0">
                                <div className="flex items-center gap-1.5 flex-wrap">
                                  <span className="text-xs font-extrabold text-zinc-900 dark:text-white truncate">
                                    {tenant.name}
                                  </span>
                                  {isRecommended && (
                                    <span className="px-1.5 py-0.5 rounded-full bg-emerald-500 text-white text-[9px] font-black uppercase">
                                      Más cercano
                                    </span>
                                  )}
                                </div>
                                {tenant.operations?.address && (
                                  <div className="text-[11px] text-zinc-500 truncate mt-0.5">
                                    {tenant.operations.address}
                                  </div>
                                )}
                              </div>
                              <div className="text-right shrink-0">
                                {distanceKm !== null && (
                                  <div className="text-[11px] font-black text-zinc-700 dark:text-zinc-200">
                                    {distanceKm.toFixed(1)} km
                                  </div>
                                )}
                                <div className="text-[10px] font-bold text-emerald-600 dark:text-emerald-400">
                                  {isSelected ? 'Seleccionado' : 'Elegir'}
                                </div>
                              </div>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  ) : null}

                  {/* Método de Pago Fácil y Entendible (Material Design 3) */}
                  <div className="bg-white dark:bg-zinc-900 rounded-[24px] border border-zinc-200/80 dark:border-zinc-800 p-4 sm:p-5 space-y-3.5 shadow-[0_2px_12px_rgba(0,0,0,0.03)]">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[13px] font-extrabold tracking-tight text-zinc-900 dark:text-white">
                        ¿Cómo deseas pagar?
                      </span>
                      <span className="inline-flex items-center gap-1 text-[11px] font-bold text-emerald-600 dark:text-emerald-400">
                        <ShieldCheck className="w-3.5 h-3.5" />
                        Pago seguro
                      </span>
                    </div>

                    <div className="space-y-2.5">
                      {enabledPaymentMethods.map((pm) => {
                        const Icon =
                          pm.id === 'flow'
                            ? Smartphone
                            : pm.id === 'mercadopago' || pm.id === 'culqi'
                              ? CreditCard
                              : pm.id === 'yape_plin'
                                ? Wallet
                                : pm.id === 'transferencia'
                                  ? Building2
                                  : Banknote;
                        const isSelected = selectedPayment === pm.id;
                        return (
                          <button
                            key={pm.id}
                            type="button"
                            data-track-label={`Método: ${pm.label}`}
                            onClick={() => {
                              setSelectedPayment(pm.id);
                              setPaymentError(null);
                              setInvalidField(null);
                            }}
                            style={isSelected ? { borderColor: primaryColor } : undefined}
                            className={`w-full min-h-[64px] p-3.5 rounded-2xl border-[1.5px] text-left transition-colors flex items-center justify-between gap-3 ${
                              isSelected
                                ? 'bg-zinc-50/90 dark:bg-zinc-800/80 shadow-xs'
                                : 'border-zinc-200/90 dark:border-zinc-800 bg-white dark:bg-zinc-900 hover:bg-zinc-50 dark:hover:bg-zinc-800/40'
                            }`}
                          >
                            <div className="flex items-center gap-3 min-w-0">
                              <div
                                className="w-10 h-10 rounded-2xl bg-zinc-100 dark:bg-zinc-800 flex items-center justify-center shrink-0"
                                style={
                                  isSelected
                                    ? { backgroundColor: primaryColor, color: '#ffffff' }
                                    : undefined
                                }
                              >
                                <Icon className={`w-[18px] h-[18px] ${isSelected ? '' : 'text-zinc-600 dark:text-zinc-300'}`} />
                              </div>
                              <div className="min-w-0 leading-tight">
                                <div className="text-[13px] font-extrabold text-zinc-950 dark:text-white truncate">
                                  {pm.label}
                                </div>
                                <div className="text-xs text-zinc-500 dark:text-zinc-400 truncate mt-0.5">
                                  {pm.subtitle}
                                </div>
                              </div>
                            </div>
                            <div
                              className={`w-5 h-5 rounded-full border-2 flex items-center justify-center shrink-0 transition-colors ${
                                isSelected ? 'border-transparent' : 'border-zinc-300 dark:border-zinc-600'
                              }`}
                              style={isSelected ? { backgroundColor: primaryColor } : undefined}
                            >
                              {isSelected && <Check className="w-3 h-3 text-white stroke-[3]" />}
                            </div>
                          </button>
                        );
                      })}
                    </div>

                    {/* Detalles claros del método seleccionado */}
                    {selectedPayment === 'flow' && (
                      <div className="p-3.5 rounded-2xl bg-indigo-50/80 dark:bg-indigo-950/30 border border-indigo-200 dark:border-indigo-800/70 space-y-2">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-extrabold text-indigo-950 dark:text-indigo-100">
                            Flow Perú · Sin código de 6 dígitos
                          </span>
                          <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-500/15 text-emerald-700 dark:text-emerald-300">
                            1 toque en tu app
                          </span>
                        </div>
                        <p className="text-[11px] text-indigo-900/85 dark:text-indigo-200/85 leading-relaxed">
                          Paga con <strong>Yape</strong> (te llega una notificación push a tu app para aprobar en 1 toque, sin buscar códigos), <strong>Plin QR</strong> o tarjeta de crédito/débito.
                        </p>
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <span className="px-2 py-0.5 rounded-md text-[10px] font-black bg-[#742384] text-white">
                            Yape One Shot
                          </span>
                          <span className="px-2 py-0.5 rounded-md text-[10px] font-black bg-cyan-600 text-white">
                            Plin QR
                          </span>
                          <span className="px-2 py-0.5 rounded-md text-[10px] font-bold bg-indigo-600/15 text-indigo-800 dark:text-indigo-200">
                            Visa / Mastercard
                          </span>
                        </div>
                      </div>
                    )}

                    {selectedPayment === 'mercadopago' && (
                      <div className="p-3.5 rounded-2xl bg-zinc-50 dark:bg-zinc-800/70 border border-zinc-200/90 dark:border-zinc-700 space-y-3">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-[11px] font-extrabold text-zinc-800 dark:text-zinc-100">
                            ¿Cómo pagas con Mercado Pago?
                          </span>
                          <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-500/15 text-emerald-700 dark:text-emerald-300">
                            Al instante
                          </span>
                        </div>

                        <div className="grid grid-cols-2 gap-2">
                          {mercadoPagoConfig?.yapeEnabled !== false && (
                            <button
                              type="button"
                              onClick={() => {
                                setMpSubFlow('yape');
                                setPaymentError(null);
                              }}
                              className={`py-2.5 px-3 rounded-xl border text-xs font-extrabold transition flex items-center justify-center gap-1.5 whitespace-nowrap ${
                                mpSubFlow === 'yape'
                                  ? 'border-[#742384] bg-[#742384] text-white shadow-sm'
                                  : 'border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-zinc-700 dark:text-zinc-300'
                              }`}
                            >
                              <Smartphone className="w-3.5 h-3.5 shrink-0" />
                              <span>Yape Directo</span>
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => {
                              setMpSubFlow('card');
                              setPaymentError(null);
                            }}
                            className={`py-2.5 px-3 rounded-xl border text-xs font-extrabold transition flex items-center justify-center gap-1.5 whitespace-nowrap ${
                              mpSubFlow === 'card'
                                ? 'border-sky-600 bg-sky-600 text-white shadow-sm'
                                : 'border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-zinc-700 dark:text-zinc-300'
                            }`}
                          >
                            <CreditCard className="w-3.5 h-3.5 shrink-0" />
                            <span>Tarjeta / Otros</span>
                          </button>
                        </div>

                        {mpSubFlow === 'yape' ? (
                          <div className="space-y-2.5 pt-0.5">
                            <div className="grid grid-cols-1 min-[360px]:grid-cols-2 gap-2">
                              <div>
                                <label className="block text-[11px] font-bold text-zinc-600 dark:text-zinc-300 mb-1">
                                  Celular Yape *
                                </label>
                                <input
                                  type="tel"
                                  inputMode="numeric"
                                  maxLength={9}
                                  placeholder="987654321"
                                  value={mpYapePhone}
                                  onChange={(e) => {
                                    setMpYapePhone(e.target.value.replace(/\D/g, '').slice(0, 9));
                                    setPaymentError(null);
                                  }}
                                  className="w-full px-3 py-2.5 rounded-xl border border-purple-200 dark:border-purple-800/70 bg-white dark:bg-zinc-900 text-sm font-mono font-bold tracking-wider text-zinc-950 dark:text-white focus:outline-none focus:ring-2 focus:ring-[#742384]/40"
                                />
                              </div>
                              <div>
                                <label className="block text-[11px] font-bold text-zinc-600 dark:text-zinc-300 mb-1">
                                  Código Yape (6 dígitos) *
                                </label>
                                <input
                                  type="text"
                                  inputMode="numeric"
                                  autoComplete="one-time-code"
                                  maxLength={6}
                                  placeholder="123456"
                                  value={mpYapeOtp}
                                  onChange={(e) => {
                                    setMpYapeOtp(e.target.value.replace(/\D/g, '').slice(0, 6));
                                    setPaymentError(null);
                                  }}
                                  className="w-full px-3 py-2.5 rounded-xl border border-purple-200 dark:border-purple-800/70 bg-white dark:bg-zinc-900 text-sm font-mono font-black tracking-[0.22em] text-center text-[#742384] dark:text-purple-300 focus:outline-none focus:ring-2 focus:ring-[#742384]/40"
                                />
                              </div>
                            </div>
                            <p className="text-[11px] text-zinc-600 dark:text-zinc-400 leading-snug">
                              En tu app <strong>Yape</strong> toca el menú <strong>☰ → Aprobar compras</strong>, copia el código de 6 dígitos y toca confirmar. <strong>Sin salir de la carta.</strong>
                            </p>
                          </div>
                        ) : (
                          <p className="text-[11px] text-sky-900/85 dark:text-sky-200/85 leading-relaxed">
                            Te redirigiremos a <strong>Mercado Pago Checkout Pro</strong> para pagar con Visa, Mastercard, Amex o PagoEfectivo y volver automáticamente.
                          </p>
                        )}
                      </div>
                    )}

                    {selectedPayment === 'culqi' && (
                      <div className="p-3 rounded-xl bg-zinc-50 dark:bg-zinc-800/70 border border-zinc-200/80 dark:border-zinc-700 space-y-2">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-[11px] font-extrabold text-zinc-700 dark:text-zinc-200">
                            Elige tu opción en pasarela
                          </span>
                          <span className="text-[10px] font-bold text-emerald-600 dark:text-emerald-400">
                            Confirmación al instante
                          </span>
                        </div>
                        <div className="grid grid-cols-2 min-[360px]:grid-cols-3 gap-1.5">
                          {culqiConfig?.yapeEnabled !== false && (
                            <button
                              type="button"
                              onClick={() => setCulqiFlow('yape_express')}
                              className={`py-2 px-2 rounded-xl border text-[11px] font-extrabold transition whitespace-nowrap ${
                                culqiFlow === 'yape_express'
                                  ? 'border-[#742384] bg-[#742384] text-white'
                                  : 'border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-zinc-700 dark:text-zinc-300'
                              }`}
                            >
                              Yape Rápido
                            </button>
                          )}
                          {Boolean(culqiConfig?.billeteraEnabled) && (
                            <button
                              type="button"
                              disabled={grandTotal < 6}
                              onClick={() => setCulqiFlow('billetera_qr')}
                              className={`py-2 px-2 rounded-xl border text-[11px] font-extrabold transition whitespace-nowrap disabled:opacity-45 ${
                                culqiFlow === 'billetera_qr'
                                  ? 'border-cyan-600 bg-cyan-600 text-white'
                                  : 'border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-zinc-700 dark:text-zinc-300'
                              }`}
                            >
                              Plin / QR
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => setCulqiFlow('tarjeta')}
                            className={`py-2 px-2 rounded-xl border text-[11px] font-extrabold transition whitespace-nowrap ${
                              culqiFlow === 'tarjeta'
                                ? 'border-zinc-900 dark:border-white bg-zinc-900 dark:bg-white text-white dark:text-zinc-900'
                                : 'border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-zinc-700 dark:text-zinc-300'
                            }`}
                          >
                            Tarjeta
                          </button>
                        </div>
                      </div>
                    )}

                    {selectedPayment === 'yape_plin' && activeWallets.length > 0 && (
                      <div className="p-3 rounded-xl bg-purple-500/5 border border-purple-500/20 space-y-2.5">
                        {activeWallets.map((w) => (
                          <div key={w.id} className="flex items-center justify-between gap-2.5">
                            <div className="flex items-center gap-2.5 min-w-0">
                              {w.qrImageUrl && (
                                <SmartImage
                                  src={w.qrImageUrl}
                                  alt={`QR ${w.provider}`}
                                  width={56}
                                  height={56}
                                  targetWidth={160}
                                  loading="lazy"
                                  wrapperClassName="relative w-14 h-14 rounded-xl overflow-hidden bg-white p-1 border border-zinc-200 shrink-0"
                                  imgClassName="w-full h-full object-contain"
                                  skeletonClassName="rounded-xl"
                                />
                              )}
                              <div className="min-w-0 text-xs space-y-0.5">
                                <div className="font-black text-zinc-900 dark:text-white truncate">
                                  {w.provider}: {w.phone}
                                </div>
                                <div className="text-[11px] text-zinc-500 truncate">
                                  Titular: {w.holderName}
                                </div>
                              </div>
                            </div>
                            <button
                              type="button"
                              data-track-label={`Copiar ${w.provider}`}
                              onClick={() => void handleCopyText(w.phone, w.provider)}
                              className="h-8 px-2.5 rounded-xl bg-purple-600 text-white text-[11px] font-bold inline-flex items-center gap-1 whitespace-nowrap shrink-0 active:scale-95 transition"
                            >
                              <Copy className="w-3 h-3" />
                              Copiar
                            </button>
                          </div>
                        ))}
                        <p className="text-[11px] text-purple-800 dark:text-purple-200 leading-snug">
                          1. Copia el número y yapea <strong>{formatSoles(grandTotal)}</strong> · 2. Confirma abajo y envía tu captura en WhatsApp.
                        </p>
                        <input
                          ref={operationCodeInputRef}
                          type="text"
                          value={operationCode}
                          onChange={(e) => setOperationCode(e.target.value)}
                          placeholder="N° de operación (opcional — o envía captura en WhatsApp)"
                          className="w-full h-[50px] px-4 rounded-2xl bg-white dark:bg-zinc-900 border-[1.5px] border-purple-500/35 text-sm font-medium text-zinc-900 dark:text-white placeholder:text-zinc-400 outline-none focus:border-purple-500 transition-colors"
                        />
                      </div>
                    )}

                    {selectedPayment === 'transferencia' && activeBankAccounts.length > 0 && (
                      <div className="p-3 rounded-xl bg-blue-500/5 border border-blue-500/20 space-y-2.5">
                        {activeBankAccounts.map((b) => (
                          <div key={b.id} className="flex items-start justify-between gap-2 text-xs">
                            <div className="min-w-0 space-y-0.5">
                              <div className="font-black text-zinc-900 dark:text-white">
                                {b.bankName} ({b.accountType})
                              </div>
                              <div className="font-mono text-[11px] text-zinc-600 dark:text-zinc-300 truncate">
                                N°: {b.accountNumber}
                              </div>
                              {b.cci && (
                                <div className="font-mono text-[10px] text-zinc-500 truncate">
                                  CCI: {b.cci}
                                </div>
                              )}
                            </div>
                            <button
                              type="button"
                              data-track-label={`Copiar ${b.bankName}`}
                              onClick={() => void handleCopyText(b.accountNumber, b.bankName)}
                              className="h-8 px-2.5 rounded-xl bg-blue-600 text-white text-[11px] font-bold inline-flex items-center gap-1 whitespace-nowrap shrink-0 active:scale-95 transition"
                            >
                              <Copy className="w-3 h-3" />
                              Copiar
                            </button>
                          </div>
                        ))}
                        <input
                          type="text"
                          value={operationCode}
                          onChange={(e) => setOperationCode(e.target.value)}
                          placeholder="N° de operación (opcional — o envía captura en WhatsApp)"
                          className="w-full h-[50px] px-4 rounded-2xl bg-white dark:bg-zinc-900 border-[1.5px] border-blue-500/35 text-sm font-medium text-zinc-900 dark:text-white placeholder:text-zinc-400 outline-none focus:border-blue-500 transition-colors"
                        />
                      </div>
                    )}

                    {selectedPayment === 'efectivo' && (
                      <div className="p-4 rounded-2xl bg-zinc-50/90 dark:bg-zinc-800/60 border border-zinc-200/80 dark:border-zinc-700 space-y-3.5">
                        <div className="space-y-0.5">
                          <span className="text-xs font-extrabold text-zinc-900 dark:text-white block">
                            ¿Cómo pagarás al motorizado?
                          </span>
                          <span className="text-[11px] text-zinc-500 dark:text-zinc-400 block">
                            Avísanos para que vaya preparado con vuelto, QR o POS.
                          </span>
                        </div>

                        {/* 3 opciones de Pago Contra Entrega: Efectivo, Yape, Tarjeta (POS) */}
                        <div className="grid grid-cols-3 gap-2">
                          {(
                            [
                              { id: 'efectivo', label: 'Efectivo', icon: Banknote },
                              { id: 'yape', label: 'Yape / Plin', icon: Wallet },
                              { id: 'tarjeta', label: 'Tarjeta POS', icon: CreditCard },
                            ] as const
                          ).map((opt) => {
                            const OptIcon = opt.icon;
                            const isSubSelected = cashOnDeliveryMethod === opt.id;
                            return (
                              <button
                                key={opt.id}
                                type="button"
                                data-track-label={`Contra entrega: ${opt.label}`}
                                onClick={() => {
                                  setCashOnDeliveryMethod(opt.id);
                                  if (paymentError) setPaymentError(null);
                                }}
                                style={
                                  isSubSelected
                                    ? { backgroundColor: primaryColor, borderColor: primaryColor, color: '#ffffff' }
                                    : undefined
                                }
                                className={`min-h-[64px] px-2 py-2.5 rounded-2xl border-[1.5px] flex flex-col items-center justify-center gap-1.5 text-center transition-colors active:scale-95 ${
                                  isSubSelected
                                    ? 'shadow-sm font-extrabold'
                                    : 'border-zinc-200/90 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-zinc-700 dark:text-zinc-200 font-bold hover:border-zinc-300 dark:hover:border-zinc-600'
                                }`}
                              >
                                <OptIcon className="w-[18px] h-[18px] shrink-0" />
                                <span className="text-[11px] leading-tight">{opt.label}</span>
                              </button>
                            );
                          })}
                        </div>

                        {cashOnDeliveryMethod === 'efectivo' && (
                          <div className="space-y-3 pt-1">
                            <div className="flex items-center justify-between gap-2">
                              <label className="text-xs font-bold text-zinc-800 dark:text-zinc-200">
                                ¿Con cuánto pagas? <span className="text-rose-500">*</span>
                              </label>
                              {parsedCashTendered >= grandTotal && parsedCashTendered > 0 && (
                                <span className="text-xs font-extrabold text-emerald-600 dark:text-emerald-400 tabular-nums">
                                  {parsedCashTendered === grandTotal
                                    ? 'Monto exacto'
                                    : `Vuelto: ${formatSoles(parsedCashTendered - grandTotal)}`}
                                </span>
                              )}
                            </div>
                            <div className="flex flex-wrap gap-2">
                              <button
                                type="button"
                                onClick={() => {
                                  setCashTendered(grandTotal.toFixed(2));
                                  if (paymentError) setPaymentError(null);
                                }}
                                className={`h-10 px-3.5 rounded-full text-xs font-extrabold border-[1.5px] transition-colors active:scale-95 ${
                                  parsedCashTendered === grandTotal
                                    ? 'border-transparent text-white shadow-xs'
                                    : 'border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-zinc-700 dark:text-zinc-200'
                                }`}
                                style={parsedCashTendered === grandTotal ? { backgroundColor: primaryColor } : undefined}
                              >
                                Exacto ({formatSoles(grandTotal)})
                              </button>
                              {[20, 50, 100, 200]
                                .filter((bill) => bill > grandTotal)
                                .slice(0, 3)
                                .map((bill) => (
                                  <button
                                    key={bill}
                                    type="button"
                                    onClick={() => {
                                      setCashTendered(String(bill));
                                      if (paymentError) setPaymentError(null);
                                    }}
                                    className={`h-10 px-3.5 rounded-full text-xs font-extrabold border-[1.5px] transition-colors active:scale-95 tabular-nums ${
                                      parsedCashTendered === bill
                                        ? 'border-transparent text-white shadow-xs'
                                        : 'border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-zinc-700 dark:text-zinc-200'
                                    }`}
                                    style={parsedCashTendered === bill ? { backgroundColor: primaryColor } : undefined}
                                  >
                                    S/ {bill}
                                  </button>
                                ))}
                            </div>
                            <input
                              type="text"
                              inputMode="decimal"
                              value={cashTendered}
                              onChange={(e) => {
                                setCashTendered(e.target.value);
                                if (paymentError) setPaymentError(null);
                              }}
                              placeholder={`Ingresa el monto (mínimo ${formatSoles(grandTotal)}) *`}
                              className={`w-full h-[52px] px-4 rounded-2xl bg-white dark:bg-zinc-900 border-[1.5px] text-sm font-bold text-zinc-900 dark:text-white placeholder:text-zinc-400 placeholder:font-normal outline-none transition-colors ${
                                !cashTendered.trim() || parsedCashTendered < grandTotal
                                  ? 'border-amber-400/90 dark:border-amber-500/60'
                                  : 'border-emerald-500/70'
                              }`}
                            />
                          </div>
                        )}

                        {cashOnDeliveryMethod === 'yape' && (
                          <div className="p-3 rounded-2xl bg-purple-500/10 border border-purple-500/25 flex items-start gap-2.5 text-xs text-purple-900 dark:text-purple-200">
                            <Wallet className="w-4 h-4 text-purple-600 dark:text-purple-400 shrink-0 mt-0.5" />
                            <span>
                              Avisaremos al motorizado para que lleve el <strong>QR oficial de Yape / Plin</strong> y puedas pagar al recibir tu pedido.
                            </span>
                          </div>
                        )}

                        {cashOnDeliveryMethod === 'tarjeta' && (
                          <div className="p-3 rounded-2xl bg-blue-500/10 border border-blue-500/25 flex items-start gap-2.5 text-xs text-blue-900 dark:text-blue-200">
                            <CreditCard className="w-4 h-4 text-blue-600 dark:text-blue-400 shrink-0 mt-0.5" />
                            <span>
                              Avisaremos al motorizado para que lleve el <strong>POS inalámbrico</strong> y puedas pagar con tarjeta de débito o crédito en puerta.
                            </span>
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                </div>
              )}
            </div>

            {/* Footer fijo M3: Error + Resumen de totales + CTA Pill */}
            {(cart.length > 0 || Boolean(confirmedOrder)) && (
              <div className="pl-[max(1rem,env(safe-area-inset-left,0px))] pr-[max(1rem,env(safe-area-inset-right,0px))] sm:px-5 pt-4 pb-[calc(1.45rem+env(safe-area-inset-bottom,0px))] border-t border-zinc-200/80 dark:border-zinc-800 bg-[#F9FAFC] dark:bg-[#121318] space-y-3.5 shrink-0">
                {(paymentError || (checkoutStep === 'entrega_pago' && !checkoutValidation.valid)) && !confirmedOrder && (
                  <div className="p-2.5 rounded-xl bg-rose-500/10 border border-rose-500/35 flex items-start gap-2 text-xs font-bold text-rose-700 dark:text-rose-300">
                    <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                    <span>{paymentError || checkoutValidation.reason}</span>
                  </div>
                )}

                {!confirmedOrder && (
                  <div className="space-y-1 text-xs">
                    <div className="flex items-center justify-between text-zinc-500">
                      <span>Subtotal</span>
                      <span className="font-semibold text-zinc-700 dark:text-zinc-300 tabular-nums">
                        {formatSoles(subtotal)}
                      </span>
                    </div>
                    {couponDiscount > 0 && (
                      <div className="flex items-center justify-between text-emerald-600 dark:text-emerald-400 font-semibold">
                        <span>Descuento {appliedCouponCode ? `(${appliedCouponCode})` : ''}</span>
                        <span className="tabular-nums">-{formatSoles(couponDiscount)}</span>
                      </div>
                    )}
                    {rewardDiscount > 0 && appliedLoyaltyReward && (
                      <div className="flex items-center justify-between text-amber-600 dark:text-amber-400 font-semibold">
                        <span>Premio ({appliedLoyaltyReward.title})</span>
                        <span className="tabular-nums">-{formatSoles(rewardDiscount)}</span>
                      </div>
                    )}
                    {checkoutStep === 'entrega_pago' && (
                      <div className="flex items-center justify-between text-zinc-500">
                        <span>{isTableQrMode ? `Consumo en ${qrTableLabel}` : deliveryType === 'recojo' ? 'Recojo en local' : 'Delivery'}</span>
                        <span
                          className={
                            effectiveDeliveryFee === 0
                              ? 'text-emerald-600 dark:text-emerald-400 font-bold'
                              : 'font-semibold text-zinc-700 dark:text-zinc-300 tabular-nums'
                          }
                        >
                          {isDeliveryBlockedByCoverage
                            ? 'A confirmar por WhatsApp'
                            : effectiveDeliveryFee > 0
                              ? formatSoles(effectiveDeliveryFee)
                              : 'Gratis'}
                        </span>
                      </div>
                    )}
                    <div className="flex items-center justify-between text-[15px] font-black text-zinc-950 dark:text-white pt-1.5 border-t border-zinc-100 dark:border-zinc-800">
                      <span>Total</span>
                      <span className="tabular-nums" style={{ color: primaryColor }}>
                        {formatSoles(checkoutStep === 'comanda' ? discountedSubtotal : grandTotal)}
                      </span>
                    </div>
                  </div>
                )}

                {!confirmedOrder ? (
                  checkoutStep === 'comanda' ? (
                    <button
                      type="button"
                      data-track-label="Checkout Paso 2: Entrega y Pago"
                      onClick={advanceToEntregaPago}
                      className={`w-full h-[54px] px-4 text-xs min-[360px]:text-sm font-black inline-flex items-center justify-center gap-2 shadow-[0_10px_24px_-6px_rgba(0,0,0,0.34)] carta-m3-press whitespace-nowrap ${
                        cartaConfig.checkoutStyle === 'editorial'
                          ? 'rounded-lg bg-zinc-950 dark:bg-white text-white dark:text-zinc-950'
                          : cartaConfig.checkoutStyle === 'vivid'
                          ? 'rounded-2xl text-white'
                          : 'rounded-full text-white'
                      }`}
                      style={
                        cartaConfig.checkoutStyle !== 'editorial'
                          ? { backgroundColor: primaryColor }
                          : undefined
                      }
                    >
                      <span className="truncate">Continuar a entrega y pago</span>
                      <span className="opacity-85 shrink-0">·</span>
                      <span className="tabular-nums shrink-0">{formatSoles(discountedSubtotal)}</span>
                      <ArrowRight className="w-4 h-4 shrink-0" />
                    </button>
                  ) : (
                    <button
                      type="button"
                      data-track-label="Confirmar y Enviar Pedido"
                      disabled={isPaying || !checkoutValidation.valid}
                      onClick={handlePayAndConfirm}
                      className={`w-full h-[54px] px-4 text-xs min-[360px]:text-sm font-black inline-flex items-center justify-center gap-2 shadow-[0_10px_24px_-6px_rgba(0,0,0,0.34)] carta-m3-press whitespace-nowrap disabled:opacity-45 disabled:cursor-not-allowed ${
                        cartaConfig.checkoutStyle === 'editorial'
                          ? 'rounded-lg bg-zinc-950 dark:bg-white text-white dark:text-zinc-950'
                          : cartaConfig.checkoutStyle === 'vivid'
                          ? 'rounded-2xl text-white'
                          : 'rounded-full text-white'
                      }`}
                      style={
                        cartaConfig.checkoutStyle !== 'editorial'
                          ? { backgroundColor: primaryColor }
                          : undefined
                      }
                    >
                      {isPaying ? (
                        <>
                          <Loader2 className="w-4 h-4 animate-spin shrink-0" />
                          <span className="truncate">Confirmando pedido...</span>
                        </>
                      ) : (
                        <>
                          {selectedPayment === 'culqi' ? <CreditCard className="w-4 h-4 shrink-0" /> : <Send className="w-4 h-4 shrink-0" />}
                          <span className="truncate">
                            {selectedPayment === 'culqi'
                              ? `Pagar ${formatSoles(grandTotal)} ahora`
                              : `Confirmar pedido · ${formatSoles(grandTotal)}`}
                          </span>
                        </>
                      )}
                    </button>
                  )
                ) : (
                  <button
                    type="button"
                    data-track-label={
                      lastOrderWhatsAppSent
                        ? 'Cerrar Carta y Volver al Chat'
                        : 'Enviar Pedido por WhatsApp (Respaldo)'
                    }
                    onClick={() => {
                      if (!lastOrderWhatsAppSent && confirmedOrder) {
                        const waDigits = resolveBranchWhatsAppDigits(currentBranch, companyInfo);
                        const summaryText = buildConfirmedWhatsAppText(confirmedOrder, paymentRefUsed);
                        const sendUrl = buildWhatsAppSendUrl(waDigits, summaryText);
                        if (sendUrl) {
                          window.location.href = sendUrl;
                          return;
                        }
                      }
                      closeCartaAndReturnToChat(true);
                    }}
                    className="w-full h-[54px] px-4 rounded-full text-white text-xs min-[360px]:text-sm font-black inline-flex items-center justify-center gap-2 shadow-[0_10px_24px_-6px_rgba(0,0,0,0.34)] carta-m3-press whitespace-nowrap"
                    style={{ backgroundColor: '#25D366' }}
                  >
                    <MessageCircle className="w-4 h-4 shrink-0" />
                    <span className="truncate">
                      {lastOrderWhatsAppSent
                        ? 'Cerrar carta y volver al chat'
                        : 'Recibir mi pedido en WhatsApp'}
                    </span>
                  </button>
                )}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Modal Inicial Obligatorio: Elegir Delivery o Recojo + Activar Ubicación / Validar Cobertura antes de entrar a la Carta */}
      {onboardingOpen && !confirmedOrder && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Configurar entrega antes de ver la carta"
          className={`fixed inset-0 z-[70] bg-zinc-950/75 backdrop-blur-sm overflow-hidden overscroll-contain flex justify-center p-0 sm:p-4 ${
            onboardingStep !== 'mode' ? 'items-stretch sm:items-center' : 'items-end sm:items-center'
          }`}
        >
          <div
            className={`w-full max-w-md sm:max-w-lg md:max-w-xl bg-white dark:bg-zinc-900 shadow-2xl flex flex-col overflow-hidden overscroll-contain ${
              onboardingStep !== 'mode'
                ? `h-[100dvh] max-h-[100dvh] sm:h-[calc(100dvh-2rem)] sm:max-h-[calc(100dvh-2rem)] rounded-none border-0 sm:border ${
                    cartaConfig.welcomeStyle === 'editorial'
                      ? 'sm:rounded-xl sm:border-zinc-300 dark:sm:border-zinc-700'
                      : cartaConfig.welcomeStyle === 'vivid'
                      ? 'sm:rounded-[26px] sm:border-zinc-200/80 dark:sm:border-zinc-800'
                      : 'sm:rounded-[28px] sm:border-zinc-200/80 dark:sm:border-zinc-800'
                  }`
                : `border max-h-[92dvh] ${
                    cartaConfig.welcomeStyle === 'editorial'
                      ? 'rounded-t-xl sm:rounded-xl border-zinc-300 dark:border-zinc-700'
                      : cartaConfig.welcomeStyle === 'vivid'
                      ? 'rounded-t-[26px] sm:rounded-[26px] border-zinc-200/80 dark:border-zinc-800'
                      : 'rounded-t-[28px] sm:rounded-[28px] border-zinc-200/80 dark:border-zinc-800'
                  }`
            }`}
          >
            {/* Header del Modal (oculto en delivery_location porque usa mapa a pantalla completa con barra flotante) */}
            {onboardingStep !== 'delivery_location' && (
            <div
              className={`px-5 pb-3.5 border-b flex items-center justify-between gap-3 shrink-0 ${
                onboardingStep !== 'mode'
                  ? 'pt-[max(1.25rem,env(safe-area-inset-top,0px))] sm:pt-5'
                  : 'pt-5'
              } ${
                cartaConfig.welcomeStyle === 'vivid'
                  ? 'border-transparent text-white'
                  : cartaConfig.welcomeStyle === 'editorial'
                  ? 'border-zinc-300 dark:border-zinc-700'
                  : 'border-zinc-100 dark:border-zinc-800/80'
              }`}
              style={
                cartaConfig.welcomeStyle === 'vivid'
                  ? { backgroundColor: primaryColor }
                  : undefined
              }
            >
              <div className="flex items-center gap-2.5 min-w-0">
                {onboardingStep !== 'mode' ? (
                  <button
                    type="button"
                    onClick={() => setOnboardingStep('mode')}
                    aria-label="Volver a elegir tipo de entrega"
                    className="w-9 h-9 rounded-full bg-zinc-100 dark:bg-zinc-800 text-zinc-700 dark:text-zinc-200 flex items-center justify-center shrink-0 carta-m3-press"
                  >
                    <ArrowLeft className="w-4 h-4" />
                  </button>
                ) : cartaHeaderLogoUrl ? (
                  <div className="w-10 h-10 rounded-2xl bg-zinc-50 dark:bg-zinc-800 border border-zinc-200/80 dark:border-zinc-700 p-1 shrink-0 overflow-hidden">
                    <SmartImage
                      src={cartaHeaderLogoUrl}
                      alt={brandName}
                      width={40}
                      height={40}
                      targetWidth={128}
                      loading="eager"
                      fetchPriority="high"
                      wrapperClassName="relative w-full h-full overflow-hidden rounded-xl"
                      imgClassName="w-full h-full object-contain rounded-xl"
                      skeletonClassName="rounded-xl"
                    />
                  </div>
                ) : (
                  <div
                    style={{ backgroundColor: primaryColor }}
                    className="w-10 h-10 rounded-2xl text-white font-black text-sm flex items-center justify-center shrink-0"
                  >
                    {brandName.charAt(0).toUpperCase()}
                  </div>
                )}
                <div className="min-w-0">
                  <h2
                    className={`text-[15px] font-black tracking-tight truncate ${
                      cartaConfig.welcomeStyle === 'vivid'
                        ? 'text-white'
                        : 'text-zinc-950 dark:text-white'
                    }`}
                  >
                    {onboardingStep === 'mode'
                      ? `¡Bienvenido a ${brandName}!`
                      : 'Elige tu local de recojo'}
                  </h2>
                  <p
                    className={`text-[11px] font-medium truncate ${
                      cartaConfig.welcomeStyle === 'vivid'
                        ? 'text-white/85'
                        : 'text-zinc-500 dark:text-zinc-400'
                    }`}
                  >
                    {onboardingStep === 'mode'
                      ? 'Elige cómo deseas recibir tu pedido para empezar'
                      : 'Sin costo de envío · Selecciona la sede más cómoda'}
                  </p>
                </div>
              </div>
              {onboardingCompleted && (
                <button
                  type="button"
                  onClick={() => setOnboardingOpen(false)}
                  aria-label="Cerrar"
                  className="w-8 h-8 rounded-full bg-zinc-100 dark:bg-zinc-800 text-zinc-500 hover:text-zinc-900 dark:hover:text-white flex items-center justify-center shrink-0"
                >
                  <X className="w-4 h-4" />
                </button>
              )}
            </div>
            )}

            {/* Body */}
            <div
              className={
                onboardingStep === 'delivery_location'
                  ? 'flex-1 min-h-0 flex flex-col overflow-hidden relative'
                  : 'flex-1 overflow-y-auto px-5 py-4 space-y-3.5'
              }
            >
              {onboardingStep === 'mode' && (
                <div className="space-y-3">
                  <button
                    type="button"
                    onClick={() => {
                      setDeliveryType('delivery');
                      hasManualBranchSelectionRef.current = false;
                      setOnboardingStep('delivery_location');
                    }}
                    className="w-full p-4 rounded-2xl border-[1.5px] border-zinc-200/90 dark:border-zinc-800 hover:border-zinc-400 dark:hover:border-zinc-600 bg-zinc-50/70 dark:bg-zinc-950/60 text-left flex items-center gap-3.5 transition-all carta-m3-press group"
                  >
                    <div
                      className="w-12 h-12 rounded-2xl text-white flex items-center justify-center shrink-0 shadow-sm"
                      style={{ backgroundColor: primaryColor }}
                    >
                      <Truck className="w-6 h-6" />
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="text-sm font-black text-zinc-950 dark:text-white flex items-center gap-1.5">
                        <span>Delivery a domicilio</span>
                      </div>
                      <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5 leading-snug">
                        Te lo llevamos calientito. Ubicamos tu local más cercano y tarifa de envío.
                      </p>
                    </div>
                    <ArrowRight className="w-4 h-4 text-zinc-400 group-hover:text-zinc-800 dark:group-hover:text-white shrink-0" />
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setDeliveryType('recojo');
                      setPickupBranchChosen(false);
                      setOnboardingStep('pickup_branch');
                    }}
                    className="w-full p-4 rounded-2xl border-[1.5px] border-zinc-200/90 dark:border-zinc-800 hover:border-zinc-400 dark:hover:border-zinc-600 bg-zinc-50/70 dark:bg-zinc-950/60 text-left flex items-center gap-3.5 transition-all carta-m3-press group"
                  >
                    <div className="w-12 h-12 rounded-2xl bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 flex items-center justify-center shrink-0">
                      <Store className="w-6 h-6" />
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="text-sm font-black text-zinc-950 dark:text-white flex items-center gap-1.5">
                        <span>Recojo en tienda</span>
                        <span className="px-1.5 py-0.5 rounded-full bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 text-[9px] font-black uppercase">
                          S/ 0 envío
                        </span>
                      </div>
                      <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5 leading-snug">
                        Pide sin hacer cola y recoge directo en el local que prefieras.
                      </p>
                    </div>
                    <ArrowRight className="w-4 h-4 text-zinc-400 group-hover:text-zinc-800 dark:group-hover:text-white shrink-0" />
                  </button>
                </div>
              )}

              {onboardingStep === 'delivery_location' && (
                <div className="flex-1 min-h-0 flex flex-col relative overflow-hidden">
                  {/* Área del Mapa a pantalla completa (Google Maps con respaldo automático Leaflet) */}
                  <div className="relative flex-1 min-h-0 w-full bg-zinc-100 dark:bg-zinc-950">
                    <React.Suspense
                      fallback={
                        <div className="w-full h-full bg-zinc-200/70 dark:bg-zinc-800/70 flex items-center justify-center text-xs font-semibold text-zinc-500">
                          Cargando mapa...
                        </div>
                      }
                    >
                      <LazyAddressPinMap
                        lat={userCoords?.lat ?? defaultBranchCoords.lat}
                        lng={userCoords?.lng ?? defaultBranchCoords.lng}
                        accentColor={primaryColor}
                        centerPinMode
                        hideHint
                        showZoomControls={false}
                        heightClassName="h-full"
                        roundedClassName="rounded-none border-0"
                        onPinChange={(lat, lng) => handleSelectManualPin(lat, lng)}
                      />
                    </React.Suspense>

                    {/* Barra Flotante Superior: Volver + Buscador (z-[520] siempre sobre controles del mapa) */}
                    <div className="pointer-events-none absolute top-0 inset-x-0 z-[520] px-3 pt-[max(0.75rem,env(safe-area-inset-top,0px))] space-y-2">
                      {/* Buscador flotante */}
                      <div className="pointer-events-auto flex items-center gap-1.5 p-1.5 rounded-2xl bg-white/95 dark:bg-zinc-900/95 border border-zinc-200/90 dark:border-zinc-700/90 shadow-lg backdrop-blur-md">
                        <button
                          type="button"
                          onClick={() => setOnboardingStep('mode')}
                          aria-label="Volver a elegir tipo de entrega"
                          className="w-10 h-10 sm:w-9 sm:h-9 rounded-xl bg-zinc-100 dark:bg-zinc-800 text-zinc-700 dark:text-zinc-200 flex items-center justify-center shrink-0 carta-m3-press"
                        >
                          <ArrowLeft className="w-4 h-4" />
                        </button>
                        <div className="relative flex-1 flex items-center min-w-0">
                          <Search className="w-4 h-4 text-zinc-400 absolute left-2 pointer-events-none" />
                          <input
                            type="text"
                            enterKeyHint="search"
                            value={mapSearchQuery}
                            onChange={(e) => {
                              setShowManualMap(true);
                              setMapSearchQuery(e.target.value);
                            }}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter') {
                                e.preventDefault();
                                void handleSearchManualAddress(mapSearchQuery, true);
                              }
                            }}
                            placeholder="Buscar calle, urbanización o referencia..."
                            autoComplete="off"
                            className="w-full h-10 sm:h-9 pl-8 pr-8 bg-transparent text-[16px] sm:text-xs font-semibold text-zinc-900 dark:text-white placeholder:text-zinc-400 outline-none"
                          />
                          {isSearchingAddress ? (
                            <Loader2 className="w-4 h-4 text-zinc-400 animate-spin absolute right-1.5" />
                          ) : mapSearchQuery ? (
                            <button
                              type="button"
                              onClick={() => {
                                setMapSearchQuery('');
                                setMapSearchResults([]);
                              }}
                              aria-label="Limpiar búsqueda"
                              className="p-1.5 rounded-full text-zinc-400 hover:text-zinc-700 dark:hover:text-zinc-200 absolute right-0.5"
                            >
                              <X className="w-4 h-4 sm:w-3.5 sm:h-3.5" />
                            </button>
                          ) : null}
                        </div>
                        {onboardingCompleted && (
                          <button
                            type="button"
                            onClick={() => setOnboardingOpen(false)}
                            aria-label="Cerrar"
                            className="w-10 h-10 sm:w-9 sm:h-9 rounded-xl bg-zinc-100 dark:bg-zinc-800 text-zinc-500 hover:text-zinc-900 dark:hover:text-white flex items-center justify-center shrink-0"
                          >
                            <X className="w-4 h-4" />
                          </button>
                        )}
                      </div>

                      {/* Dropdown flotante de sugerencias */}
                      {mapSearchResults.length > 0 && (
                        <div className="pointer-events-auto rounded-2xl bg-white/98 dark:bg-zinc-900/98 border border-zinc-200 dark:border-zinc-700 divide-y divide-zinc-100 dark:divide-zinc-800 overflow-hidden shadow-2xl max-h-[min(15rem,40dvh)] overflow-y-auto overscroll-contain backdrop-blur-md">
                          {mapSearchResults.map((res, rIdx) => (
                            <button
                              key={`${res.suggestion.id}_${rIdx}`}
                              type="button"
                              onClick={async () => {
                                setIsSearchingAddress(true);
                                try {
                                  const resolved = await resolveAddressSuggestion(res.suggestion);
                                  mapSearchSessionRef.current = createSearchSessionToken();
                                  if (resolved) {
                                    handleSelectManualPin(resolved.lat, resolved.lng, resolved.fullAddress);
                                    if (resolved.referenceHint && !reference.trim()) {
                                      setReference(resolved.referenceHint);
                                    }
                                  }
                                } finally {
                                  setIsSearchingAddress(false);
                                }
                              }}
                              className="w-full min-h-[44px] px-3 py-2.5 hover:bg-zinc-50 dark:hover:bg-zinc-800/70 text-left flex items-center gap-2.5 transition-colors"
                            >
                              <div className="w-7 h-7 rounded-full bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 flex items-center justify-center shrink-0">
                                <MapPin className="w-3.5 h-3.5" />
                              </div>
                              <div className="min-w-0 flex-1">
                                <p className="text-xs font-bold text-zinc-900 dark:text-white truncate">
                                  {res.title}
                                </p>
                                {res.subtitle && (
                                  <p className="text-[11px] text-zinc-500 dark:text-zinc-400 truncate">
                                    {res.subtitle}
                                  </p>
                                )}
                              </div>
                              {typeof res.distanceKm === 'number' && Number.isFinite(res.distanceKm) && (
                                <span className="text-[10px] font-semibold text-zinc-400 tabular-nums whitespace-nowrap shrink-0">
                                  {res.distanceKm < 1
                                    ? `${Math.round(res.distanceKm * 1000)} m`
                                    : `${res.distanceKm.toFixed(1)} km`}
                                </span>
                              )}
                            </button>
                          ))}
                        </div>
                      )}
                    </div>

                    {/* Etiqueta guía sutil + Botón Flotante GPS (debajo del dropdown z-[520]) */}
                    <div className="pointer-events-none absolute left-3 right-3 bottom-5 z-[490] flex items-end justify-between gap-2">
                      {mapSearchResults.length === 0 ? (
                        <div className="px-2.5 py-1 rounded-full bg-zinc-950/75 text-white text-[10px] font-bold backdrop-blur-xs shadow-sm">
                          Mueve el mapa para ubicar el pin
                        </div>
                      ) : (
                        <span aria-hidden="true" />
                      )}
                      <button
                        type="button"
                        disabled={isLocating}
                        onClick={() => {
                          hasManualBranchSelectionRef.current = false;
                          requestUserLocation(false);
                        }}
                        aria-label="Usar mi ubicación GPS"
                        title="Usar mi ubicación GPS"
                        className="pointer-events-auto w-11 h-11 rounded-full bg-white dark:bg-zinc-900 border border-zinc-200/90 dark:border-zinc-700 text-zinc-800 dark:text-white shadow-lg flex items-center justify-center shrink-0 carta-m3-press disabled:opacity-60"
                      >
                        {isLocating ? (
                          <Loader2 className="w-5 h-5 animate-spin" style={{ color: primaryColor }} />
                        ) : (
                          <Navigation className="w-5 h-5" style={{ color: primaryColor }} />
                        )}
                      </button>
                    </div>
                  </div>

                  {/* Panel Inferior Compacto: Cobertura + Dirección + Referencia + Confirmar */}
                  <div className="relative z-[510] -mt-3 rounded-t-[24px] bg-white dark:bg-zinc-900 border-t border-zinc-200/80 dark:border-zinc-800 shadow-[0_-8px_28px_rgba(0,0,0,0.14)] px-4 pt-2.5 pb-[max(0.9rem,env(safe-area-inset-bottom,0px))] space-y-2.5 shrink-0">
                    <div className="w-9 h-1 rounded-full bg-zinc-300 dark:bg-zinc-700 mx-auto" />

                    {/* Aviso de cobertura anclado aquí para nunca tapar el pin del mapa en pantallas bajas */}
                    {userCoords && !isDeliveryBlockedByCoverage && (
                      <div className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-emerald-500/12 border border-emerald-500/25 text-emerald-800 dark:text-emerald-300 text-[11px] font-bold">
                        <CheckCircle2 className="w-3.5 h-3.5 shrink-0 text-emerald-600 dark:text-emerald-400" />
                        <span className="truncate">
                          {currentBranch?.name}
                          {activeBranchDistanceInfo?.distanceKm !== null &&
                            activeBranchDistanceInfo?.distanceKm !== undefined &&
                            ` (${activeBranchDistanceInfo.distanceKm.toFixed(1)} km)`}{' '}
                          · Envío {effectiveDeliveryFee > 0 ? formatSoles(effectiveDeliveryFee) : 'GRATIS'}
                        </span>
                      </div>
                    )}

                    {isDeliveryBlockedByCoverage && (
                      <div className="flex items-center justify-between gap-2 px-3 py-1.5 rounded-xl bg-rose-600 text-white text-[11px] font-bold shadow-xs">
                        <div className="flex items-center gap-1.5 min-w-0">
                          <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                          <span className="truncate">Fuera de cobertura</span>
                        </div>
                        <button
                          type="button"
                          onClick={() => {
                            setDeliveryType('recojo');
                            setPickupBranchChosen(false);
                            setOnboardingStep('pickup_branch');
                          }}
                          className="min-h-[28px] px-2.5 py-1 rounded-full bg-white text-rose-700 text-[10px] font-black whitespace-nowrap shrink-0 carta-m3-press"
                        >
                          Recojo en tienda
                        </button>
                      </div>
                    )}

                    {geoError && !isDeliveryBlockedByCoverage && (
                      <div className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-amber-500/15 border border-amber-500/30 text-amber-900 dark:text-amber-300 text-[11px] font-bold">
                        <span className="truncate">Mueve el mapa o busca tu dirección arriba</span>
                      </div>
                    )}

                    <div className="space-y-2">
                      <div className="relative flex items-center">
                        <MapPin
                          className="w-4 h-4 absolute left-3 shrink-0 pointer-events-none"
                          style={{ color: primaryColor }}
                        />
                        <input
                          type="text"
                          value={address}
                          onChange={(e) => {
                            userEditedAddressRef.current = true;
                            setAddress(e.target.value);
                          }}
                          placeholder="Dirección exacta (calle, N° o Mz/Lt)"
                          className="w-full h-11 sm:h-10 pl-9 pr-3 rounded-xl bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 text-[16px] sm:text-xs font-bold text-zinc-900 dark:text-white placeholder:text-zinc-400 outline-none focus:border-zinc-400"
                        />
                      </div>

                      <input
                        type="text"
                        value={reference}
                        onChange={(e) => setReference(e.target.value)}
                        placeholder="Referencia (ej. portón negro, piso 2, frente al parque)"
                        className="w-full h-11 sm:h-10 px-3 rounded-xl bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 text-[16px] sm:text-xs font-medium text-zinc-900 dark:text-white placeholder:text-zinc-400 outline-none focus:border-zinc-400"
                      />
                    </div>

                    <button
                      type="button"
                      disabled={
                        isDeliveryBlockedByCoverage ||
                        (!userCoords && address.trim().length < 4)
                      }
                      onClick={completeOnboarding}
                      style={{ backgroundColor: primaryColor }}
                      className="w-full h-12 px-4 rounded-full text-white text-sm font-black inline-flex items-center justify-center gap-2 shadow-md carta-m3-press whitespace-nowrap disabled:opacity-40 disabled:cursor-not-allowed"
                    >
                      <span>
                        {isDeliveryBlockedByCoverage
                          ? 'Ubicación fuera de cobertura'
                          : !userCoords && address.trim().length < 4
                            ? isLocating
                              ? 'Detectando ubicación...'
                              : 'Mueve el mapa o escribe tu dirección'
                            : 'Ir a la carta'}
                      </span>
                      {!isDeliveryBlockedByCoverage &&
                        (Boolean(userCoords) || address.trim().length >= 4) && (
                          <ArrowRight className="w-4 h-4 shrink-0" />
                        )}
                    </button>
                  </div>
                </div>
              )}

              {onboardingStep === 'pickup_branch' && (
                <div className="space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-bold text-zinc-600 dark:text-zinc-300">
                      Locales disponibles ({branchesByDistance.length})
                    </span>
                    <button
                      type="button"
                      disabled={isLocating}
                      onClick={() => {
                        hasManualBranchSelectionRef.current = false;
                        requestUserLocation(false);
                      }}
                      className="h-8 px-2.5 rounded-xl bg-zinc-100 dark:bg-zinc-800 text-[11px] font-bold text-zinc-700 dark:text-zinc-200 inline-flex items-center gap-1 whitespace-nowrap shrink-0 carta-m3-press"
                    >
                      {isLocating ? (
                        <Loader2 className="w-3 h-3 animate-spin" />
                      ) : (
                        <Navigation className="w-3 h-3" />
                      )}
                      <span>{isLocating ? 'Ubicando...' : 'Ver más cercano'}</span>
                    </button>
                  </div>

                  <div className="space-y-2">
                    {branchesByDistance.map(({ tenant, distanceKm }, bIdx) => {
                      const isSelected = pickupBranchChosen && tenant.id === selectedTenantId;
                      const isNearest = Boolean(userCoords) && bIdx === 0;
                      return (
                        <button
                          key={tenant.id}
                          type="button"
                          onClick={() => {
                            hasManualBranchSelectionRef.current = true;
                            setSelectedTenantId(tenant.id);
                            setPickupBranchChosen(true);
                          }}
                          className={`w-full p-3.5 rounded-2xl border-[1.5px] text-left transition-all flex items-center justify-between gap-2.5 ${
                            isSelected
                              ? 'border-emerald-500 bg-emerald-500/8'
                              : 'border-zinc-200 dark:border-zinc-800 bg-zinc-50/70 dark:bg-zinc-950/60'
                          }`}
                        >
                          <div className="min-w-0">
                            <div className="flex items-center gap-1.5 flex-wrap">
                              <span className="text-xs font-black text-zinc-950 dark:text-white">
                                {tenant.name}
                              </span>
                              {isNearest && (
                                <span className="px-1.5 py-0.5 rounded-full bg-emerald-500 text-white text-[9px] font-black uppercase">
                                  Más cercano
                                </span>
                              )}
                            </div>
                            {tenant.operations?.address && (
                              <p className="text-[11px] text-zinc-500 dark:text-zinc-400 truncate mt-0.5">
                                {tenant.operations.address}
                              </p>
                            )}
                          </div>
                          <div className="text-right shrink-0">
                            {distanceKm !== null && (
                              <div className="text-[11px] font-black text-zinc-800 dark:text-zinc-200 tabular-nums">
                                {distanceKm.toFixed(1)} km
                              </div>
                            )}
                            <span
                              className={`text-[10px] font-extrabold ${
                                isSelected ? 'text-emerald-600 dark:text-emerald-400' : 'text-zinc-400'
                              }`}
                            >
                              {isSelected ? '✓ Elegido' : 'Elegir'}
                            </span>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>

            {/* Footer CTA del Modal (solo en pickup_branch; delivery_location lo integra en su sheet inferior) */}
            {onboardingStep === 'pickup_branch' && (
              <div className="px-5 py-3.5 pb-[max(0.9rem,env(safe-area-inset-bottom,0px))] border-t border-zinc-100 dark:border-zinc-800/80 bg-zinc-50/70 dark:bg-zinc-950/60 shrink-0">
                <button
                  type="button"
                  disabled={isLocating || !pickupBranchChosen || !selectedTenantId}
                  onClick={completeOnboarding}
                  style={{ backgroundColor: primaryColor }}
                  className="w-full h-12 px-4 rounded-full text-white text-sm font-black inline-flex items-center justify-center gap-2 shadow-md carta-m3-press whitespace-nowrap disabled:opacity-40 disabled:cursor-not-allowed"
                >
                  <span>
                    {isLocating
                      ? 'Detectando local más cercano...'
                      : !pickupBranchChosen
                        ? 'Elige un local para continuar'
                        : `Ir a la carta · ${currentBranch?.name || 'Local'}`}
                  </span>
                  {!isLocating && pickupBranchChosen && selectedTenantId && (
                    <ArrowRight className="w-4 h-4 shrink-0" />
                  )}
                </button>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Modal de Tarjeta de Fidelización y Premios Canjeables (Carta Digital) */}
      {isLoyaltyActive && loyaltyModalOpen && (
        <div
          className="fixed inset-0 z-[70] bg-black/60 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4"
          onClick={() => setLoyaltyModalOpen(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full sm:max-w-lg bg-white dark:bg-[#14151A] rounded-t-[28px] sm:rounded-[28px] border border-zinc-200 dark:border-zinc-800 shadow-2xl max-h-[90dvh] flex flex-col overflow-hidden"
          >
            <div className="px-5 py-4 border-b border-zinc-100 dark:border-zinc-800 flex items-center justify-between gap-3 shrink-0">
              <div className="flex items-center gap-2.5 min-w-0">
                <div
                  style={{ backgroundColor: pointsConfig.cardAccentColor || '#f59e0b' }}
                  className="w-9 h-9 rounded-xl text-zinc-950 flex items-center justify-center shrink-0"
                >
                  <Crown className="w-4 h-4" />
                </div>
                <div className="min-w-0">
                  <h3 className="text-sm font-black text-zinc-900 dark:text-white truncate">
                    {pointsConfig.cardTitle || 'Tarjeta de Fidelización'}
                  </h3>
                  <p className="text-[11px] font-medium text-zinc-500 truncate">
                    {pointsConfig.cardSubtitle || 'Acumula sellos y canjea premios en tus pedidos'}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setLoyaltyModalOpen(false)}
                aria-label="Cerrar tarjeta de fidelización"
                className="w-9 h-9 rounded-full bg-zinc-100 dark:bg-zinc-800 text-zinc-600 dark:text-zinc-300 flex items-center justify-center shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-4 sm:p-5 overflow-y-auto space-y-4">
              <LoyaltyCardView
                config={pointsConfig}
                points={customerLoyaltyPoints}
                rewardsCount={redeemableLoyaltyRewards.length}
              />

              {/* Identificación rápida por WhatsApp para consultar sellos */}
              <div className="p-3 rounded-2xl bg-zinc-50 dark:bg-zinc-900/70 border border-zinc-200/80 dark:border-zinc-800 space-y-2">
                <label className="block text-[11px] font-bold text-zinc-700 dark:text-zinc-300">
                  {matchedLoyaltyProfile.identified
                    ? `Sellos vinculados a tu WhatsApp (${normalizedLoyaltyPhone9 || currentCustomer?.phone || ''})`
                    : 'Consulta tus sellos ingresando tu número de WhatsApp'}
                </label>
                <div className="flex items-center gap-2">
                  <input
                    type="tel"
                    inputMode="numeric"
                    value={loyaltyPhoneLookup || customerPhoneInput}
                    onChange={(e) => {
                      const val = e.target.value;
                      setLoyaltyPhoneLookup(val);
                      if (val.replace(/\D+/g, '').length >= 9) {
                        setCustomerPhoneInput(val);
                      }
                    }}
                    placeholder="Ej: 987654321"
                    className="flex-1 min-w-0 h-10 px-3 rounded-xl bg-white dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 text-sm font-semibold text-zinc-900 dark:text-white outline-none"
                  />
                  {matchedLoyaltyProfile.identified && (
                    <span className="h-10 px-3 rounded-xl bg-emerald-500/12 text-emerald-700 dark:text-emerald-300 text-xs font-black inline-flex items-center gap-1 whitespace-nowrap shrink-0">
                      <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                      {customerLoyaltyPoints}/{loyaltyGoal}
                    </span>
                  )}
                </div>
                {pointsConfig.awardPointPerOrder !== false && (
                  <p className="text-[11px] text-zinc-500 leading-snug">
                    Ganas <strong>+{pointsConfig.pointsPerPurchase || 1} {(pointsConfig.pointsPerPurchase || 1) === 1 ? 'sello' : 'sellos'}</strong> por cada pedido desde <strong>{formatSoles(Number(pointsConfig.minPurchaseAmountForPoint || 0))}</strong>.
                  </p>
                )}
              </div>

              {/* Lista de premios configurados en Beneficios */}
              <div className="space-y-2.5">
                <div className="flex items-center justify-between">
                  <h4 className="text-xs font-black uppercase tracking-wider text-zinc-500">
                    Premios Canjeables ({activeLoyaltyRewards.length})
                  </h4>
                  {isLoyaltyCardFull && (
                    <span className="px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 text-[10px] font-black">
                      ¡Tarjeta completa!
                    </span>
                  )}
                </div>

                {activeLoyaltyRewards.length === 0 ? (
                  <div className="p-4 rounded-2xl border border-dashed border-zinc-200 dark:border-zinc-800 text-center text-xs text-zinc-500">
                    Pronto habrá premios disponibles para canjear con tus sellos.
                  </div>
                ) : (
                  <div className="space-y-2">
                    {activeLoyaltyRewards.map((rw) => {
                      const canRedeem = customerLoyaltyPoints >= rw.pointsCost;
                      const isApplied = appliedLoyaltyReward?.id === rw.id;
                      const missing = Math.max(0, rw.pointsCost - customerLoyaltyPoints);
                      const pct = Math.min(100, Math.round((customerLoyaltyPoints / Math.max(1, rw.pointsCost)) * 100));
                      return (
                        <div
                          key={rw.id}
                          className={`p-3 rounded-2xl border transition-colors ${
                            isApplied
                              ? 'border-emerald-500 bg-emerald-500/5'
                              : canRedeem
                              ? 'border-amber-500/40 bg-amber-500/5'
                              : 'border-zinc-200 dark:border-zinc-800 bg-zinc-50/70 dark:bg-zinc-900/50'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2.5">
                            <div className="min-w-0 flex-1">
                              <div className="text-xs font-black text-zinc-900 dark:text-white truncate">
                                {rw.title}
                              </div>
                              {rw.description && (
                                <p className="text-[11px] text-zinc-500 line-clamp-2 mt-0.5">
                                  {rw.description}
                                </p>
                              )}
                              <div className="mt-1.5 flex items-center gap-2">
                                <div className="flex-1 h-1.5 rounded-full bg-zinc-200 dark:bg-zinc-800 overflow-hidden">
                                  <div
                                    className={`h-full rounded-full transition-all ${
                                      canRedeem ? 'bg-emerald-500' : 'bg-amber-500'
                                    }`}
                                    style={{ width: `${pct}%` }}
                                  />
                                </div>
                                <span className="text-[10px] font-black text-zinc-600 dark:text-zinc-400 tabular-nums whitespace-nowrap">
                                  {Math.min(customerLoyaltyPoints, rw.pointsCost)}/{rw.pointsCost} sellos
                                </span>
                              </div>
                            </div>
                            <button
                              type="button"
                              disabled={!canRedeem && !isApplied}
                              onClick={() => {
                                if (isApplied) {
                                  setAppliedRewardId(null);
                                  dispatchToast('Premio retirado', 'Se quitó el premio de tu comanda.', 'info');
                                } else {
                                  setAppliedRewardId(rw.id);
                                  setLoyaltyModalOpen(false);
                                  dispatchToast(
                                    '¡Premio aplicado!',
                                    `${rw.title} se descontará al confirmar tu pedido.`,
                                    'success'
                                  );
                                }
                              }}
                              className={`h-9 px-3.5 rounded-full text-xs font-extrabold whitespace-nowrap shrink-0 transition-all ${
                                isApplied
                                  ? 'bg-emerald-600 text-white'
                                  : canRedeem
                                  ? 'bg-amber-500 hover:bg-amber-600 text-zinc-950 active:scale-95'
                                  : 'bg-zinc-200 dark:bg-zinc-800 text-zinc-500 cursor-not-allowed'
                              }`}
                            >
                              {isApplied ? 'Aplicado ✓' : canRedeem ? 'Canjear' : `Faltan ${missing}`}
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>

            <div className="px-5 py-3.5 pb-[max(0.9rem,env(safe-area-inset-bottom,0px))] border-t border-zinc-100 dark:border-zinc-800 bg-zinc-50/70 dark:bg-zinc-950/60 flex items-center justify-end gap-2 shrink-0">
              <button
                type="button"
                onClick={() => setLoyaltyModalOpen(false)}
                className="h-10 px-5 rounded-full bg-zinc-900 dark:bg-white text-white dark:text-zinc-950 text-xs font-black whitespace-nowrap shrink-0"
              >
                Seguir viendo la carta
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

