import React, { useState, useEffect, useRef, useId, useMemo, useCallback, Suspense } from 'react';
import { lazyWithRetry } from '../../utils/lazyWithRetry';
import { M3TimePicker } from '../common/M3TimePicker';
import { flushSync } from 'react-dom';
import { Product, PaymentMethod, InvoiceDocumentType, OrderItem } from '../../types/catalog';
import {
  BuilderViewport,
  StoreBlock,
  isBlockVisibleOnViewport,
  getOptimalContrastHex,
  toProductSlug,
} from '../../types/storeBuilder';
import { useOrderCatalog } from '../../context/OrderCatalogContext';
import { useSettings } from '../../context/SettingsContext';
import {
  resolveProductAvailability,
  resolveProductBasePrice,
  resolveProductDisplayPrice,
  resolveSizePrice,
} from '../../utils/productPricing';
import { useStoreBuilder } from '../../context/StoreBuilderContext';
import { OrderItemBreakdown } from '../common/OrderItemBreakdown';
import { useStoreCustomer } from '../../context/StoreCustomerContext';
import { useBenefits } from '../../context/BenefitsContext';
import { reverseGeocodeCoords } from '../../utils/addressSearchService';
import {
  SeasonalOverlay,
  SeasonalLogoBadge,
  SeasonalCelebration,
  dispatchSeasonalBurst,
} from '../common/SeasonalOverlay';
import {
  calculateDynamicDeliveryFee,
  chargeSavedCulqiCard,
  isRealCulqiPublicKey,
  openOfficialCulqiCheckout,
  resolveCulqiPublicKey,
} from '../../utils/culqiCheckout';
import {
  clearMercadoPagoReturnParams,
  readMercadoPagoReturnParams,
  verifyMercadoPagoPayment,
} from '../../utils/mercadoPagoCheckout';
import {
  clearFlowReturnParams,
  readFlowReturnParams,
  verifyFlowPayment,
} from '../../utils/flowCheckout';
import {
  buildWhatsAppOrderSummary,
  buildWhatsAppSendUrl,
  resolveBranchWhatsAppDigits,
} from '../../utils/whatsappOrderSummary';
import {
  getNotificationPermissionState,
  requestOrderNotifications,
  showOrderStatusNotification,
  applyStoreSeoAndOpenGraph,
} from '../../utils/pwaManager';
import { useBottomSheetSwipe } from '../../utils/useBottomSheetSwipe';
import { triggerHaptic } from '../../utils/haptics';
import { StoreToastContainer } from './StoreToastContainer';
import { SystemNoticeModal } from '../common/SystemNoticeModal';
import { StorefrontSkeleton } from '../common/AppSurfaceSkeleton';
import { StoreBlockRenderer, getStoreCategories } from './StorefrontWidgets';
import { StoreCategoryView } from './StoreCategoryView';
import { StorefrontThemeHeader } from './StorefrontThemeHeader';
import { DynamicStorefrontHeader } from './DynamicStorefrontHeader';
import { DynamicStorefrontFooter } from './DynamicStorefrontFooter';
import { StoreAccountMenu } from './StoreAccountMenu';
import { QRTableOrderingView } from './QRTableOrderingView';

const loadStoreProductDetailPage = () =>
  import('./StoreProductDetailPage').then(m => ({ default: m.StoreProductDetailPage }));
const loadStoreCheckoutPage = () =>
  import('./StoreCheckoutPage').then(m => ({ default: m.StoreCheckoutPage }));
const loadStoreLocationModal = () =>
  import('./StoreLocationModal').then(m => ({ default: m.StoreLocationModal }));
const loadStoreCustomerProfileDrawer = () =>
  import('./StoreCustomerProfileDrawer').then(m => ({ default: m.StoreCustomerProfileDrawer }));
const loadStoreCustomerOrdersDrawer = () =>
  import('./StoreCustomerOrdersDrawer').then(m => ({ default: m.StoreCustomerOrdersDrawer }));
const loadStoreSearchDrawer = () =>
  import('./StoreSearchDrawer').then(m => ({ default: m.StoreSearchDrawer }));
const loadStoreBenefitsDrawer = () =>
  import('./StoreBenefitsDrawer').then(m => ({ default: m.StoreBenefitsDrawer }));
const loadStoreCulqiSandboxDialog = () =>
  import('./StoreCulqiSandboxDialog').then(m => ({ default: m.StoreCulqiSandboxDialog }));
const loadElementorBuilderSidebar = () =>
  import('./ElementorBuilderSidebar').then(m => ({ default: m.ElementorBuilderSidebar }));
const loadStorefrontFooter = () =>
  import('./StorefrontFooter').then(m => ({ default: m.StorefrontFooter }));
const loadStoreOrderBotDrawer = () =>
  import('./StoreOrderBotDrawer').then(m => ({ default: m.StoreOrderBotDrawer }));

const StoreProductDetailPage = lazyWithRetry(loadStoreProductDetailPage);
const StoreCheckoutPage = lazyWithRetry(loadStoreCheckoutPage);
const StoreLocationModal = lazyWithRetry(loadStoreLocationModal);
const StoreCustomerProfileDrawer = lazyWithRetry(loadStoreCustomerProfileDrawer);
const StoreCustomerOrdersDrawer = lazyWithRetry(loadStoreCustomerOrdersDrawer);
const StoreSearchDrawer = lazyWithRetry(loadStoreSearchDrawer);
const StoreBenefitsDrawer = lazyWithRetry(loadStoreBenefitsDrawer);
const StoreCulqiSandboxDialog = lazyWithRetry(loadStoreCulqiSandboxDialog);
const ElementorBuilderSidebar = lazyWithRetry(loadElementorBuilderSidebar);
const StorefrontFooter = lazyWithRetry(loadStorefrontFooter);
const StoreOrderBotDrawer = lazyWithRetry(loadStoreOrderBotDrawer);

function useHasOpened(isOpen: boolean): boolean {
  const [opened, setOpened] = useState(isOpen);
  useEffect(() => {
    if (isOpen) setOpened(true);
  }, [isOpen]);
  return opened || isOpen;
}
import {
  ShoppingBag,
  Search,
  MapPin,
  QrCode,
  UtensilsCrossed,
  Sparkles,
  Flame,
  Trash2,
  Shield,
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  Phone,
  User,
  CreditCard,
  Banknote,
  Smartphone,
  Tablet,
  Monitor,
  X,
  Paintbrush,
  EyeOff,
  ArrowUp,
  ArrowDown,
  Copy,
  Check,
  Edit3,
  Store,
  ChevronDown,
  ChevronRight,
  Bike,
  LocateFixed,
  Receipt,
  Star,
  Ticket,
  Gift,
  Plus,
  Clock,
  AlertTriangle,
  FileText,
  Bell,
} from 'lucide-react';

interface StorefrontViewProps {
  onNavigateToAdmin: () => void;
}

interface PersistedOrderPrefs {
  deliveryType: 'delivery' | 'pickup';
  deliveryAddress: string;
  lat?: number;
  lng?: number;
}

const ORDER_PREFS_KEY = 'kh_store_order_prefs_v1';

function loadOrderPrefs(): PersistedOrderPrefs {
  if (typeof window === 'undefined') {
    return { deliveryType: 'delivery', deliveryAddress: '' };
  }
  try {
    const raw = localStorage.getItem(ORDER_PREFS_KEY);
    if (!raw) return { deliveryType: 'delivery', deliveryAddress: '' };
    const parsed = JSON.parse(raw);
    return {
      deliveryType: parsed.deliveryType === 'pickup' ? 'pickup' : 'delivery',
      deliveryAddress: typeof parsed.deliveryAddress === 'string' ? parsed.deliveryAddress : '',
      lat: typeof parsed.lat === 'number' ? parsed.lat : undefined,
      lng: typeof parsed.lng === 'number' ? parsed.lng : undefined,
    };
  } catch {
    return { deliveryType: 'delivery', deliveryAddress: '' };
  }
}

function detectWindowViewport(): BuilderViewport {
  if (typeof window === 'undefined') return 'desktop';
  if (window.innerWidth < 640) return 'mobile';
  if (window.innerWidth < 1024) return 'tablet';
  return 'desktop';
}

function calculateHaversineKm(
  lat1: number,
  lon1: number,
  lat2: number,
  lon2: number
): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const R = 6371;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) *
      Math.cos(toRad(lat2)) *
      Math.sin(dLon / 2) *
      Math.sin(dLon / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return R * c;
}

function parseSlugFromPath(pathname: string): string | null {
  const match = pathname.match(/^\/producto\/([^/?#]+)/i);
  return match ? decodeURIComponent(match[1]) : null;
}

function parseCategoryFromPath(pathname: string): string | null {
  const match = pathname.match(/^\/categoria\/([^/?#]+)/i);
  return match ? decodeURIComponent(match[1]) : null;
}

export const StorefrontView: React.FC<StorefrontViewProps> = ({ onNavigateToAdmin }) => {
  const {
    products,
    orders,
    cartItems,
    addToCart,
    removeFromCart,
    updateCartItemQty,
    clearCart,
    cartSubtotal,
    createOrder,
    markOrderPaid,
    upsertCustomer,
    getTablesForTenant,
  } = useOrderCatalog();

  const {
    tenants,
    activeTenant,
    switchTenant,
    companyInfo,
    customization,
    isAuthenticated,
    dispatchToast,
    openNoticeModal,
  } = useSettings();

  const {
    templates,
    activeTemplate,
    selectTemplate,
    customPages,
    isBuilderOpen,
    setIsBuilderOpen,
    previewViewport,
    setPreviewViewport,
    selectedBlockId,
    setSelectedBlockId,
    moveBlock,
    duplicateBlock,
    removeBlock,
    activeEditingHeader,
    selectedHeaderWidgetId,
    setSelectedHeaderWidgetId,
    selectedHeaderRow,
    setSelectedHeaderRow,
    selectedHeaderZone,
    setSelectedHeaderZone,
    resolveEffectiveHeader,
    activeEditingFooter,
    selectedFooterWidgetId,
    setSelectedFooterWidgetId,
    selectedFooterBand,
    setSelectedFooterBand,
    selectedFooterColumn,
    setSelectedFooterColumn,
    resolveEffectiveFooter,
  } = useStoreBuilder();

  const effectiveDynamicHeader =
    isBuilderOpen && activeEditingHeader
      ? activeEditingHeader
      : resolveEffectiveHeader(activeTemplate.headerSource, activeTemplate.customHeaderId);

  const effectiveDynamicFooter =
    isBuilderOpen && activeEditingFooter
      ? activeEditingFooter
      : resolveEffectiveFooter(activeTemplate.footerSource, activeTemplate.customFooterId);

  const {
    currentCustomer,
    allCustomerAccounts,
    customerOrders,
    activeCustomerOrdersCount,
    recordStoreOrder,
    awardCustomerPoints,
    redeemCustomerPoints,
  } = useStoreCustomer();

  const {
    pointsConfig,
    rewards,
    validateCoupon,
    registerCouponUsage,
    calculateRewardDiscount,
    registerRewardRedemption,
  } = useBenefits();

  const [windowViewport, setWindowViewport] = useState<BuilderViewport>(detectWindowViewport);
  const [pwaBannerDismissed, setPwaBannerDismissed] = useState(false);
  const [notifPermission, setNotifPermission] = useState(() => getNotificationPermissionState());
  const prevOrderStatusRef = useRef<Map<string, string>>(new Map());

  useEffect(() => {
    const prev = prevOrderStatusRef.current;
    const statusLabels: Record<string, string> = {
      recibido: 'Pedido recibido en tienda',
      en_cocina: 'Nuestro maestro pizzero está preparando tu pedido',
      en_horno: 'Tu pizza entró al horno',
      listo: 'Tu pedido está listo para entrega o recojo',
      en_ruta: 'El repartidor va en camino',
      entregado: 'Pedido entregado. Buen provecho',
      cancelado: 'Tu pedido fue cancelado',
    };

    customerOrders.forEach((order) => {
      const lastStatus = prev.get(order.id);
      if (lastStatus && lastStatus !== order.status && statusLabels[order.status]) {
        void showOrderStatusNotification({
          orderNumber: order.orderNumber,
          title: `Pedido #${String(order.orderNumber).replace(/^#/, '')} — ${customization.appName}`,
          body: statusLabels[order.status],
          url: '/?view=orders',
          icon:
            customization.favicon ||
            customization.storeHeaderLogo ||
            customization.logoDark ||
            customization.logoLight ||
            '/api/favicon.php',
        });
      }
      prev.set(order.id, order.status);
    });
  }, [
    customerOrders,
    customization.appName,
    customization.favicon,
    customization.storeHeaderLogo,
    customization.logoDark,
    customization.logoLight,
  ]);

  useEffect(() => {
    const onResize = () => setWindowViewport(detectWindowViewport());
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  // Public storefront catalog (excludes products marked as hideInStorefront / Solo POS)
  const publicProducts = useMemo(
    () => products.filter(p => !p.hideInStorefront),
    [products]
  );

  // Apply configured SEO, AI Search (JSON-LD) & Open Graph tags to Storefront <head>
  useEffect(() => {
    if (!customization.seoConfig) return;
    applyStoreSeoAndOpenGraph({
      seo: customization.seoConfig,
      companyName: companyInfo.commercialName || customization.appName,
      phone: activeTenant.operations?.phone || companyInfo.phone,
      address: activeTenant.operations?.address || companyInfo.address,
      logoUrl: customization.storeHeaderLogo || customization.logoLight || customization.logoDark,
      topProducts: publicProducts
        .filter(p => p.isAvailable)
        .slice(0, 12)
        .map(p => ({
          name: p.name,
          price: p.hasSizes ? (p.sizes.find(s => s.enabled)?.price ?? p.basePrice) : p.basePrice,
        })),
    });
  }, [
    customization.seoConfig,
    customization.appName,
    customization.storeHeaderLogo,
    customization.logoLight,
    customization.logoDark,
    companyInfo.commercialName,
    companyInfo.phone,
    companyInfo.address,
    activeTenant.operations?.phone,
    activeTenant.operations?.address,
    publicProducts,
  ]);

  const effectiveViewport: BuilderViewport = isBuilderOpen ? previewViewport : windowViewport;
  const isLightTheme = activeTemplate.themeMode === 'light';
  const headerVariant = activeTemplate.headerVariant || 'default';
  const footerVariant = activeTemplate.footerVariant || 'default';

  // Si la plantilla activa tiene el color ámbar predeterminado (#f59e0b) o está vacía,
  // hereda dinámicamente el color primario de marca configurado en el ERP
  const brandPrimary =
    (isLightTheme ? customization.accentColorLight : customization.accentColorDark) ||
    customization.primaryColor ||
    '#f59e0b';
  const isDefaultAmber = !activeTemplate.accentColor || activeTemplate.accentColor === '#f59e0b';
  const accentColor = isDefaultAmber && brandPrimary ? brandPrimary : (activeTemplate.accentColor || brandPrimary);

  const isDefaultBtnAmber = !activeTemplate.buttonColor || activeTemplate.buttonColor === '#f59e0b';
  const buttonColor = isDefaultBtnAmber ? accentColor : (activeTemplate.buttonColor || accentColor);
  const buttonTextColor =
    activeTemplate.buttonTextColor || getOptimalContrastHex(buttonColor);
  const autoButtonContrast = Boolean(activeTemplate.autoButtonContrast);

  // Synchronize documentElement 'dark' class with active storefront template theme
  useEffect(() => {
    const root = document.documentElement;
    const wasDark = root.classList.contains('dark');
    if (isLightTheme) {
      root.classList.remove('dark');
    } else {
      root.classList.add('dark');
    }
    return () => {
      root.classList.toggle('dark', wasDark);
    };
  }, [isLightTheme]);

  const customPageBg = activeTemplate.pageBgColor?.trim() || '';
  const storeContrastLevel = activeTemplate.contrastLevel || 'standard';

  const storeThemeVars = useMemo(
    () =>
      ({
        '--store-btn-bg': buttonColor,
        '--store-btn-fg': buttonTextColor,
        ...(customPageBg ? { '--store-page-bg': customPageBg } : {}),
      }) as React.CSSProperties,
    [buttonColor, buttonTextColor, customPageBg]
  );

  // Order Mode, Branch & Real-Time Geolocation State
  const initialPrefs = useMemo(() => loadOrderPrefs(), []);
  const [deliveryType, setDeliveryType] = useState<'delivery' | 'pickup'>(
    initialPrefs.deliveryType
  );
  const [deliveryAddress, setDeliveryAddress] = useState<string>(initialPrefs.deliveryAddress);
  const [userCoords, setUserCoords] = useState<{ lat: number; lng: number } | null>(() =>
    initialPrefs.lat !== undefined && initialPrefs.lng !== undefined
      ? { lat: initialPrefs.lat, lng: initialPrefs.lng }
      : null
  );
  const [isLocating, setIsLocating] = useState(false);
  const [isBranchSheetOpen, setIsBranchSheetOpen] = useState(false);
  const geoWatchIdRef = useRef<number | null>(null);

  // QR Table Direct Ordering Context (?sucursal=...&mesa=...)
  const [qrTableContext, setQrTableContext] = useState<{
    tenantId: string;
    tableId: string;
    tableName: string;
    zone?: string;
  } | null>(() => {
    if (typeof window === 'undefined') return null;
    try {
      const saved = sessionStorage.getItem('kh_qr_table_session_v1');
      return saved ? JSON.parse(saved) : null;
    } catch {
      return null;
    }
  });

  useEffect(() => {
    if (typeof window === 'undefined' || tenants.length === 0) return;
    const params = new URLSearchParams(window.location.search);
    const paramTenant = params.get('sucursal') || params.get('tenant');
    const paramMesa = params.get('mesa') || params.get('table');
    if (!paramTenant || !paramMesa) return;

    const matchedTenant =
      tenants.find((t) => t.id === paramTenant) ||
      tenants.find((t) => t.name.toLowerCase().includes(paramTenant.toLowerCase()));
    if (!matchedTenant) return;

    if (activeTenant.id !== matchedTenant.id) {
      switchTenant(matchedTenant.id);
    }

    const branchTables = getTablesForTenant(matchedTenant.id);
    const matchedTable =
      branchTables.find((tb) => tb.id === paramMesa) ||
      branchTables.find((tb) => tb.name.toLowerCase() === paramMesa.toLowerCase());

    const resolvedContext = {
      tenantId: matchedTenant.id,
      tableId: matchedTable?.id || paramMesa,
      tableName: matchedTable?.name || paramMesa,
      zone: matchedTable?.zone || 'Salón',
    };

    setQrTableContext(resolvedContext);
    setDeliveryType('pickup');
    try {
      sessionStorage.setItem('kh_qr_table_session_v1', JSON.stringify(resolvedContext));
    } catch {
      // Ignore storage quota errors
    }
  }, [tenants, activeTenant.id, switchTenant, getTablesForTenant]);

  // WhatsApp WebView Prefill (?wa=1&wa_phone=...&wa_name=...&branch=...&mode=...&address=...&lat=...&lng=...)
  useEffect(() => {
    if (typeof window === 'undefined' || tenants.length === 0) return;
    const params = new URLSearchParams(window.location.search);
    const isFromWa =
      params.get('wa') === '1' ||
      Boolean(params.get('wa_phone')) ||
      Boolean(params.get('branch'));
    if (!isFromWa) return;

    const paramBranch = params.get('branch') || '';
    const paramMode = params.get('mode') || '';
    const paramAddress = params.get('address') || '';
    const paramPhone = params.get('wa_phone') || '';
    const paramName = params.get('wa_name') || '';
    const paramLat = Number(params.get('lat'));
    const paramLng = Number(params.get('lng'));

    if (paramBranch) {
      const matched =
        tenants.find((t) => t.id === paramBranch) ||
        tenants.find((t) => t.name.toLowerCase().includes(paramBranch.toLowerCase()));
      if (matched && activeTenant.id !== matched.id) {
        switchTenant(matched.id);
      }
    }

    if (paramMode === 'pickup' || paramMode === 'delivery') {
      setDeliveryType(paramMode);
    }
    if (paramAddress.trim()) {
      setDeliveryAddress(paramAddress.trim());
    }
    if (Number.isFinite(paramLat) && Number.isFinite(paramLng) && (paramLat !== 0 || paramLng !== 0)) {
      setUserCoords({ lat: paramLat, lng: paramLng });
    }

    try {
      sessionStorage.setItem(
        'kh_wa_store_prefill_v1',
        JSON.stringify({
          fromWhatsApp: true,
          phone: paramPhone.trim(),
          name: paramName.trim(),
          branch: paramBranch.trim(),
          mode: paramMode === 'pickup' ? 'pickup' : 'delivery',
          address: paramAddress.trim(),
          ...(Number.isFinite(paramLat) && Number.isFinite(paramLng) ? { lat: paramLat, lng: paramLng } : {}),
        })
      );
    } catch {
      // Ignore storage quota errors
    }
  }, [tenants, activeTenant.id, switchTenant]);

  const handleExitQrTableMode = () => {
    setQrTableContext(null);
    try {
      sessionStorage.removeItem('kh_qr_table_session_v1');
    } catch {
      // Ignore
    }
    if (typeof window !== 'undefined' && window.location.search) {
      window.history.replaceState({}, '', window.location.pathname);
    }
  };

  // Cart Drawer Quick Points Account Lookup (for QR Table Mode)
  const [cartPointsLookupQuery, setCartPointsLookupQuery] = useState('');
  const [selectedCartPointsAccountId, setSelectedCartPointsAccountId] = useState<string | null>(null);

  const selectedCartPointsAccount = useMemo(
    () =>
      selectedCartPointsAccountId
        ? allCustomerAccounts.find((a) => a.id === selectedCartPointsAccountId) || null
        : null,
    [allCustomerAccounts, selectedCartPointsAccountId]
  );

  const cartPointsMatches = useMemo(() => {
    const q = cartPointsLookupQuery.trim();
    if (q.length < 3) return [];
    const qLower = q.toLowerCase();
    const qDigits = q.replace(/\D/g, '');
    return allCustomerAccounts
      .filter((acc) => {
        if (acc.dni && qDigits.length >= 4 && acc.dni.includes(qDigits)) return true;
        if (acc.phone && qDigits.length >= 4 && acc.phone.replace(/\D/g, '').includes(qDigits)) return true;
        if (acc.fullName.toLowerCase().includes(qLower)) return true;
        return false;
      })
      .slice(0, 4);
  }, [cartPointsLookupQuery, allCustomerAccounts]);

  const maskCartCustomerLabel = (fullName: string, phone?: string) => {
    const parts = fullName.trim().split(/\s+/);
    const maskedName = parts
      .map((p, idx) => (idx === 0 ? p : `${p.slice(0, 1)}***`))
      .join(' ');
    const phoneSuffix = phone ? `··· ${phone.slice(-4)}` : '';
    return `${maskedName}${phoneSuffix ? ` (${phoneSuffix})` : ''}`;
  };

  useEffect(() => {
    try {
      const toSave: PersistedOrderPrefs = {
        deliveryType,
        deliveryAddress,
        lat: userCoords?.lat,
        lng: userCoords?.lng,
      };
      localStorage.setItem(ORDER_PREFS_KEY, JSON.stringify(toSave));
    } catch {
      // Ignore storage quota errors
    }
  }, [deliveryType, deliveryAddress, userCoords]);

  useEffect(() => {
    return () => {
      if (geoWatchIdRef.current !== null && typeof navigator !== 'undefined' && navigator.geolocation) {
        navigator.geolocation.clearWatch(geoWatchIdRef.current);
      }
    };
  }, []);

  // Compute distances to all branches in Multisucursales
  const branchesWithDistance = useMemo(() => {
    const mapped = tenants.map(t => {
      const bLat = t.operations?.latitude;
      const bLng = t.operations?.longitude;
      const distanceKm =
        userCoords && typeof bLat === 'number' && typeof bLng === 'number'
          ? calculateHaversineKm(userCoords.lat, userCoords.lng, bLat, bLng)
          : null;
      return { tenant: t, distanceKm };
    });

    if (userCoords) {
      mapped.sort((a, b) => {
        if (a.distanceKm === null) return 1;
        if (b.distanceKm === null) return -1;
        return a.distanceKm - b.distanceKm;
      });
    }
    return mapped;
  }, [tenants, userCoords]);

  const nearestBranchId = useMemo(() => {
    if (!userCoords || branchesWithDistance.length === 0) return null;
    const openCandidate = branchesWithDistance.find(b => b.tenant.status !== 'closed');
    return (openCandidate || branchesWithDistance[0])?.tenant.id || null;
  }, [branchesWithDistance, userCoords]);

  const requestRealtimeLocation = useCallback(
    (autoSwitchNearest = true) => {
      if (typeof navigator === 'undefined' || !navigator.geolocation) {
        dispatchToast(
          'Ubicación no disponible',
          'Tu navegador no permite geolocalización en este dispositivo.',
          'warning'
        );
        return;
      }

      setIsLocating(true);

      const handlePosition = async (pos: GeolocationPosition, isInitialFix: boolean) => {
        const lat = pos.coords.latitude;
        const lng = pos.coords.longitude;
        setUserCoords({ lat, lng });

        if (isInitialFix) {
          setIsLocating(false);

          // Find nearest branch from Multisucursales
          let bestTenant = activeTenant;
          let bestDist = Infinity;
          tenants.forEach(t => {
            if (t.status === 'closed') return;
            const bLat = t.operations?.latitude;
            const bLng = t.operations?.longitude;
            if (typeof bLat === 'number' && typeof bLng === 'number') {
              const dist = calculateHaversineKm(lat, lng, bLat, bLng);
              if (dist < bestDist) {
                bestDist = dist;
                bestTenant = t;
              }
            }
          });

          if (autoSwitchNearest && bestTenant.id !== activeTenant.id) {
            switchTenant(bestTenant.id);
          }

          // Reverse-geocode human-readable street address (Google -> Mapbox -> Nominatim)
          try {
            const rev = await reverseGeocodeCoords(lat, lng);
            if (rev?.address) {
              setDeliveryAddress(rev.address);
            } else {
              setDeliveryAddress(prev => prev || `GPS: ${lat.toFixed(5)}, ${lng.toFixed(5)}`);
            }
          } catch {
            setDeliveryAddress(prev => prev || `GPS: ${lat.toFixed(5)}, ${lng.toFixed(5)}`);
          }

          dispatchToast(
            'Ubicación en Tiempo Real Activa',
            Number.isFinite(bestDist)
              ? `Sucursal más cercana asignada: ${bestTenant.name} (${bestDist.toFixed(1)} km).`
              : `Coordenadas sincronizadas correctamente.`,
            'success'
          );
        }
      };

      navigator.geolocation.getCurrentPosition(
        pos => {
          void handlePosition(pos, true);

          if (geoWatchIdRef.current !== null) {
            navigator.geolocation.clearWatch(geoWatchIdRef.current);
          }
          geoWatchIdRef.current = navigator.geolocation.watchPosition(
            livePos => {
              setUserCoords({
                lat: livePos.coords.latitude,
                lng: livePos.coords.longitude,
              });
            },
            () => {
              // Silent watch fallback
            },
            { enableHighAccuracy: true, maximumAge: 15000 }
          );
        },
        () => {
          setIsLocating(false);
          dispatchToast(
            'Permiso de Ubicación Requerido',
            'Activa el acceso al GPS en tu navegador para detectar tu dirección y la tienda más cercana.',
            'warning'
          );
        },
        { enableHighAccuracy: true, timeout: 10000 }
      );
    },
    [activeTenant, dispatchToast, switchTenant, tenants]
  );

  // Slug Routing for Dedicated Product Detail Page (/producto/<slug>)
  const [activeProductSlug, setActiveProductSlug] = useState<string | null>(() =>
    typeof window !== 'undefined' ? parseSlugFromPath(window.location.pathname) : null
  );
  const catalogHeadingRef = useRef<HTMLHeadingElement>(null);

  const activeSlugProduct = useMemo(() => {
    if (!activeProductSlug) return null;
    return (
      products.find(
        p => toProductSlug(p.name, p.id) === activeProductSlug || p.id === activeProductSlug
      ) || null
    );
  }, [activeProductSlug, products]);

  const navigateToProductSlug = useCallback(
    (product: Product, sourceImg?: HTMLImageElement | null) => {
      const slug = toProductSlug(product.name, product.id);
      const nextUrl = `/producto/${encodeURIComponent(slug)}`;

      if (sourceImg) {
        sourceImg.style.viewTransitionName = 'store-product-hero';
      }

      const applyRoute = () => {
        window.history.pushState({}, '', nextUrl);
        flushSync(() => {
          setActiveProductSlug(slug);
        });
      };

      const docWithVT = document as Document & {
        startViewTransition?: (cb: () => void | Promise<void>) => { finished: Promise<void> };
      };

      if (typeof docWithVT.startViewTransition === 'function') {
        const transition = docWithVT.startViewTransition(async () => {
          await loadStoreProductDetailPage();
          applyRoute();
        });
        transition.finished.finally(() => {
          if (sourceImg) sourceImg.style.viewTransitionName = '';
        });
      } else {
        void loadStoreProductDetailPage().then(() => {
          applyRoute();
          if (sourceImg) sourceImg.style.viewTransitionName = '';
        });
      }
    },
    []
  );

  const navigateBackToCatalog = useCallback(() => {
    const applyBack = () => {
      window.history.pushState({}, '', '/');
      flushSync(() => {
        setActiveProductSlug(null);
      });
    };

    const docWithVT = document as Document & {
      startViewTransition?: (cb: () => void) => { finished: Promise<void> };
    };

    if (typeof docWithVT.startViewTransition === 'function') {
      const transition = docWithVT.startViewTransition(applyBack);
      transition.finished.finally(() => {
        catalogHeadingRef.current?.focus({ preventScroll: true });
      });
    } else {
      applyBack();
      catalogHeadingRef.current?.focus({ preventScroll: true });
    }
  }, []);

  const [activeCategory, setActiveCategory] = useState<string>(() =>
    typeof window !== 'undefined' ? parseCategoryFromPath(window.location.pathname) || 'todos' : 'todos'
  );

  const navigateToCategory = useCallback(
    (catId: string) => {
      const target = catId || 'todos';
      if (isBuilderOpen) {
        setActiveCategory(target);
        return;
      }
      const nextUrl = target === 'todos' ? '/' : `/categoria/${encodeURIComponent(target)}`;
      const applyCategory = () => {
        if (window.location.pathname !== nextUrl) {
          window.history.pushState({}, '', nextUrl);
        }
        flushSync(() => {
          setActiveCategory(target);
        });
        window.scrollTo({ top: 0 });
      };

      const docWithVT = document as Document & {
        startViewTransition?: (cb: () => void) => { finished: Promise<void> };
      };
      if (typeof docWithVT.startViewTransition === 'function') {
        docWithVT.startViewTransition(applyCategory);
      } else {
        applyCategory();
      }
    },
    [isBuilderOpen]
  );

  // Catalog, Quick View, Off-Canvas / Bottom-Sheet Drawers State
  useEffect(() => {
    const onPopState = () => {
      setActiveProductSlug(parseSlugFromPath(window.location.pathname));
      setActiveCategory(parseCategoryFromPath(window.location.pathname) || 'todos');
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);
  const [searchQuery, setSearchQuery] = useState('');
  const [quickViewProduct, setQuickViewProduct] = useState<Product | null>(null);
  const [isCartOpen, setIsCartOpen] = useState(false);
  const [isCheckoutModalOpen, setIsCheckoutModalOpen] = useState(false);
  const [isCheckoutPageOpen, setIsCheckoutPageOpen] = useState(false);
  const [isLocationModalOpen, setIsLocationModalOpen] = useState(false);
  const [isProfileOpen, setIsProfileOpen] = useState(false);
  const [isOrdersOpen, setIsOrdersOpen] = useState(false);
  const [isOrderBotOpen, setIsOrderBotOpen] = useState(false);
  const [focusedOrderId, setFocusedOrderId] = useState<string | null>(null);
  const [isSearchOpen, setIsSearchOpen] = useState(false);
  const [isBenefitsOpen, setIsBenefitsOpen] = useState(false);
  const [orderConfirmed, setOrderConfirmed] = useState<{
    orderId: string;
    orderNumber: string;
    total: number;
    pointsEarned?: number;
    culqiReference?: string;
  } | null>(null);

  // Most recent active order for the customer on this device/account (live synced via SSE + BroadcastChannel)
  const latestActiveCustomerOrder = useMemo(
    () =>
      customerOrders.find(
        o =>
          o.status === 'recibido' ||
          o.status === 'en_cocina' ||
          o.status === 'en_horno' ||
          o.status === 'listo' ||
          o.status === 'en_ruta'
      ) || null,
    [customerOrders]
  );

  const liveConfirmedOrder = useMemo(
    () => (orderConfirmed ? orders.find(o => o.id === orderConfirmed.orderId) || null : null),
    [orderConfirmed, orders]
  );
  const [isCulqiSandboxOpen, setIsCulqiSandboxOpen] = useState(false);
  const [culqiPendingCheckout, setCulqiPendingCheckout] = useState<{
    amount?: number;
    customerName?: string;
    customerPhone?: string;
    onSuccess?: (refId: string) => void;
  } | null>(null);

  const activeQrTableOrder = useMemo(() => {
    if (!qrTableContext) return null;
    return (
      orders.find(
        (o) =>
          o.tenantId === qrTableContext.tenantId &&
          (o.tableId === qrTableContext.tableId ||
            (o.tableNumber &&
              o.tableNumber.toLowerCase() === qrTableContext.tableName.toLowerCase())) &&
          o.status !== 'entregado' &&
          o.status !== 'cancelado'
      ) || null
    );
  }, [orders, qrTableContext]);

  const hasOpenedLocationModal = useHasOpened(isLocationModalOpen);
  const hasOpenedProfile = useHasOpened(isProfileOpen);
  const hasOpenedOrders = useHasOpened(isOrdersOpen);
  const hasOpenedBenefits = useHasOpened(isBenefitsOpen);
  const hasOpenedSearch = useHasOpened(isSearchOpen);
  const hasOpenedCulqiSandbox = useHasOpened(isCulqiSandboxOpen);

  // Idle prefetch of Product Detail & Footer after above-the-fold Hero + Catalog paint
  useEffect(() => {
    const timer = window.setTimeout(() => {
      void loadStoreProductDetailPage();
      void loadStorefrontFooter();
    }, 350);
    return () => window.clearTimeout(timer);
  }, []);

  // Retorno desde Mercado Pago Checkout Pro (verificación real contra API v1/payments/{id})
  useEffect(() => {
    const mpRet = readMercadoPagoReturnParams();
    if (!mpRet.isReturn) return;
    clearMercadoPagoReturnParams();

    let pendingMeta: {
      orderId?: string;
      orderNumber?: string;
      total?: number;
      pointsEarned?: number;
    } | null = null;
    try {
      const raw = sessionStorage.getItem('kh_mp_pending_checkout');
      if (raw) pendingMeta = JSON.parse(raw);
    } catch {
      pendingMeta = null;
    }

    const resolvedOrderId = mpRet.orderId || pendingMeta?.orderId || '';
    const resolvedOrderNumber = pendingMeta?.orderNumber || '';

    if (mpRet.status === 'failure' || mpRet.status === 'rejected') {
      dispatchToast(
        'Pago no completado',
        'El pago en Mercado Pago fue cancelado o rechazado. Tu carrito sigue guardado para intentar nuevamente.',
        'warning'
      );
      return;
    }

    if (mpRet.paymentId) {
      void (async () => {
        const verifyRes = await verifyMercadoPagoPayment({
          config: companyInfo.mercadoPagoConfig,
          paymentId: mpRet.paymentId,
          orderId: resolvedOrderId,
          orderNumber: resolvedOrderNumber,
        });
        if (verifyRes.ok) {
          const targetId = verifyRes.orderId || resolvedOrderId;
          if (targetId) {
            markOrderPaid(targetId, {
              paymentMethod: 'mercadopago',
              mercadoPagoReference: verifyRes.reference || `MP-${mpRet.paymentId}`,
              silent: true,
            });
          }
          clearCart();
          try {
            sessionStorage.removeItem('kh_mp_pending_checkout');
          } catch {
            // ignore
          }
          const matchedOrd = verifyRes.order || orders.find((o) => o.id === targetId);
          setOrderConfirmed({
            orderId: targetId || `mp_${mpRet.paymentId}`,
            orderNumber: matchedOrd?.orderNumber || resolvedOrderNumber || targetId,
            total: matchedOrd?.total ?? pendingMeta?.total ?? 0,
            pointsEarned: pendingMeta?.pointsEarned,
            culqiReference: verifyRes.reference || `MP-${mpRet.paymentId}`,
          });
          dispatchToast(
            '¡Pago Confirmado con Mercado Pago!',
            `Tu pago (${verifyRes.reference || `MP-${mpRet.paymentId}`}) fue aprobado y tu pedido pasó a cocina.`,
            'success'
          );
        } else if (verifyRes.status === 'pending' || verifyRes.status === 'in_process' || mpRet.status === 'pending') {
          dispatchToast(
            'Pago en proceso',
            'Mercado Pago está validando tu pago. Te confirmaremos automáticamente apenas sea aprobado.',
            'info'
          );
        } else {
          dispatchToast(
            'Pago no aprobado',
            verifyRes.errorMessage || 'No pudimos confirmar el pago en Mercado Pago. Intenta nuevamente.',
            'warning'
          );
        }
      })();
    } else if (mpRet.status === 'pending') {
      dispatchToast(
        'Pago pendiente',
        'Tu pago en Mercado Pago quedó pendiente de confirmación. Te notificaremos en cuanto se acredite.',
        'info'
      );
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Retorno desde Flow Perú (Yape One Shot / Plin QR / Tarjeta)
  useEffect(() => {
    const flowRet = readFlowReturnParams();
    if (!flowRet.isReturn) return;
    clearFlowReturnParams();

    let pendingMeta: {
      orderId?: string;
      orderNumber?: string;
      total?: number;
      pointsEarned?: number;
    } | null = null;
    try {
      const raw = sessionStorage.getItem('kh_flow_pending_checkout');
      if (raw) pendingMeta = JSON.parse(raw);
    } catch {
      pendingMeta = null;
    }

    const resolvedOrderId = flowRet.orderId || pendingMeta?.orderId || '';
    const resolvedOrderNumber = pendingMeta?.orderNumber || '';

    if (flowRet.status === 'rejected') {
      dispatchToast(
        'Pago no completado',
        'El pago en Flow fue cancelado o rechazado. Tu carrito sigue guardado para intentar nuevamente.',
        'warning'
      );
      return;
    }

    const finalizeFlowSuccess = (ref: string, targetId: string, serverOrd?: any) => {
      if (targetId) {
        markOrderPaid(targetId, {
          paymentMethod: 'flow',
          flowReference: ref,
          silent: true,
        });
      }
      clearCart();
      try {
        sessionStorage.removeItem('kh_flow_pending_checkout');
      } catch {
        // noop
      }
      const matchedOrd = serverOrd || orders.find((o) => o.id === targetId);
      setOrderConfirmed({
        orderId: targetId || `flow_${flowRet.token.slice(0, 8)}`,
        orderNumber: matchedOrd?.orderNumber || resolvedOrderNumber || targetId,
        total: matchedOrd?.total ?? pendingMeta?.total ?? 0,
        pointsEarned: pendingMeta?.pointsEarned,
        culqiReference: ref,
      });
      dispatchToast(
        '¡Pago Confirmado con Flow!',
        `Tu pago (${ref}) fue aprobado y tu pedido pasó automáticamente a cocina.`,
        'success'
      );
    };

    if (flowRet.status === 'paid') {
      finalizeFlowSuccess(flowRet.reference || `FLOW-${flowRet.token.slice(0, 10)}`, resolvedOrderId);
      return;
    }

    if (flowRet.token) {
      void (async () => {
        const vRes = await verifyFlowPayment({
          config: companyInfo.flowConfig,
          token: flowRet.token,
          orderId: resolvedOrderId,
        });
        if (vRes.ok) {
          finalizeFlowSuccess(
            vRes.reference || flowRet.reference || `FLOW-${vRes.flowOrder || flowRet.token}`,
            vRes.orderId || resolvedOrderId,
            vRes.order
          );
        } else if (vRes.status === 'pending') {
          dispatchToast(
            'Pago en proceso',
            'Flow está validando tu pago. Te confirmaremos automáticamente apenas sea aprobado.',
            'info'
          );
        } else {
          dispatchToast(
            'Pago no aprobado',
            vRes.errorMessage || 'No pudimos confirmar el pago en Flow. Intenta nuevamente.',
            'warning'
          );
        }
      })();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Order-confirmed modal keyboard support: Enter → follow order live, Esc → keep shopping
  useEffect(() => {
    if (!orderConfirmed) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.isComposing || e.repeat) return;
      if (e.key === 'Enter') {
        const active = document.activeElement as HTMLElement | null;
        // Let a focused "Seguir Comprando" button act on its own native click
        if (active?.dataset.action === 'dismiss-confirmation') return;
        e.preventDefault();
        e.stopPropagation();
        const targetId = orderConfirmed.orderId;
        setOrderConfirmed(null);
        setFocusedOrderId(targetId);
        setIsOrdersOpen(true);
      } else if (e.key === 'Escape') {
        e.preventDefault();
        setOrderConfirmed(null);
      }
    };
    document.addEventListener('keydown', onKey, true);
    return () => document.removeEventListener('keydown', onKey, true);
  }, [orderConfirmed]);

  // Native <dialog> refs for QuickView, Responsive Cart, Branch/Location, and Checkout
  const quickViewDialogRef = useRef<HTMLDialogElement>(null);
  const cartDialogRef = useRef<HTMLDialogElement>(null);
  const branchDialogRef = useRef<HTMLDialogElement>(null);
  const checkoutDialogRef = useRef<HTMLDialogElement>(null);

  const quickViewTitleId = useId();
  const cartTitleId = useId();
  const branchTitleId = useId();
  const checkoutTitleId = useId();

  useEffect(() => {
    const dialog = quickViewDialogRef.current;
    if (!dialog) return;
    if (quickViewProduct) {
      if (!dialog.open) dialog.showModal();
    } else if (dialog.open) {
      dialog.close();
    }
  }, [quickViewProduct]);

  useEffect(() => {
    const dialog = cartDialogRef.current;
    if (!dialog) return;
    if (isCartOpen) {
      if (!dialog.open) dialog.showModal();
    } else if (dialog.open) {
      dialog.close();
    }
  }, [isCartOpen]);

  useEffect(() => {
    const dialog = branchDialogRef.current;
    if (!dialog) return;
    if (isBranchSheetOpen) {
      if (!dialog.open) dialog.showModal();
    } else if (dialog.open) {
      dialog.close();
    }
  }, [isBranchSheetOpen]);

  useEffect(() => {
    const dialog = checkoutDialogRef.current;
    if (!dialog) return;
    if (isCheckoutModalOpen) {
      if (!dialog.open) dialog.showModal();
    } else if (dialog.open) {
      dialog.close();
    }
  }, [isCheckoutModalOpen]);

  // Checkout customer, invoice, schedule, coupon, reward & Culqi fields
  const hasWallets = (companyInfo.wallets || []).length > 0;
  const hasBankAccounts = (companyInfo.bankAccounts || []).length > 0;
  const culqiEnabled =
    (companyInfo.checkoutPaymentMethods?.culqiEnabled ?? true) &&
    (companyInfo.culqiConfig?.enabled ?? true);
  const walletsEnabled =
    hasWallets && (companyInfo.checkoutPaymentMethods?.walletsEnabled ?? true);
  const bankTransferEnabled =
    hasBankAccounts && (companyInfo.checkoutPaymentMethods?.bankTransferEnabled ?? true);
  const cashEnabled =
    companyInfo.checkoutPaymentMethods?.cashEnabled ??
    companyInfo.culqiConfig?.allowCashFallback ??
    true;
  const [customerName, setCustomerName] = useState('');
  const [customerPhone, setCustomerPhone] = useState('');
  const [deliveryReference, setDeliveryReference] = useState('');
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>(() => {
    if (culqiEnabled) return 'culqi';
    if (walletsEnabled) return 'yape_plin';
    if (bankTransferEnabled) return 'transferencia';
    return 'efectivo';
  });
  const [selectedRecurringId, setSelectedRecurringId] = useState<string | null>(null);

  // SUNAT Invoice state
  const [invoiceType, setInvoiceType] = useState<InvoiceDocumentType>('boleta_simple');
  const [invoiceDocument, setInvoiceDocument] = useState('');
  const [invoiceBusinessName, setInvoiceBusinessName] = useState('');
  const [invoiceFiscalAddress, setInvoiceFiscalAddress] = useState('');

  // Scheduled delivery timing
  const [scheduleMode, setScheduleMode] = useState<'asap' | 'scheduled'>('asap');
  const [scheduledTime, setScheduledTime] = useState('19:30');

  // Coupons & Points Reward Redemption state
  const [couponInput, setCouponInput] = useState('');
  const [appliedCouponCode, setAppliedCouponCode] = useState<string | null>(null);
  const [couponError, setCouponError] = useState<string | null>(null);
  const [selectedRewardId, setSelectedRewardId] = useState<string | null>(null);

  useEffect(() => {
    if (!currentCustomer) {
      setSelectedRecurringId(null);
      setSelectedRewardId(null);
      return;
    }
    setCustomerName(currentCustomer.fullName);
    setCustomerPhone(currentCustomer.phone);
    if (currentCustomer.dni) {
      setInvoiceDocument(prev => prev || currentCustomer.dni);
    }

    const defAddr =
      currentCustomer.addresses.find(a => a.isDefault) || currentCustomer.addresses[0];
    if (defAddr) {
      setDeliveryAddress(prev => prev || defAddr.streetAddress);
      setDeliveryReference(prev => prev || defAddr.reference);
    }

    const defPay =
      currentCustomer.paymentMethods.find(p => p.isDefault) || currentCustomer.paymentMethods[0];
    if (defPay && !culqiEnabled) {
      setSelectedRecurringId(defPay.id);
      setPaymentMethod(defPay.type);
    }
  }, [culqiEnabled, currentCustomer]);

  const totalCartUnits = useMemo(
    () => cartItems.reduce((acc, i) => acc + i.quantity, 0),
    [cartItems]
  );

  // Kinetic cart pop feedback when items are added
  const prevCartUnitsRef = useRef(totalCartUnits);
  const [isCartPopping, setIsCartPopping] = useState(false);
  useEffect(() => {
    if (totalCartUnits > prevCartUnitsRef.current) {
      setIsCartPopping(true);
      const timer = window.setTimeout(() => setIsCartPopping(false), 450);
      prevCartUnitsRef.current = totalCartUnits;
      return () => window.clearTimeout(timer);
    }
    prevCartUnitsRef.current = totalCartUnits;
  }, [totalCartUnits]);

  // Micro-state for 1-tap upsell buttons ("+ Sumar" -> "✓ Agregado")
  const [recentUpsellIds, setRecentUpsellIds] = useState<Record<string, boolean>>({});

  // Avoid showing both the top order card and floating pill at the same time
  const topOrderCardRef = useRef<HTMLButtonElement>(null);
  const [isTopOrderCardVisible, setIsTopOrderCardVisible] = useState(true);
  useEffect(() => {
    const el = topOrderCardRef.current;
    if (!el || activeCategory !== 'todos' || isBuilderOpen) {
      setIsTopOrderCardVisible(false);
      return;
    }
    const observer = new IntersectionObserver(
      entries => {
        setIsTopOrderCardVisible(Boolean(entries[0]?.isIntersecting));
      },
      { threshold: 0.1 }
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, [activeCategory, isBuilderOpen, latestActiveCustomerOrder?.id]);

  // Unified swipe-to-close gestures for mobile Cart & Quick Checkout bottom sheets
  const { sheetStyle: cartSheetStyle, handleProps: cartSwipeProps } = useBottomSheetSwipe({
    onClose: () => setIsCartOpen(false),
  });
  const { sheetStyle: checkoutSheetStyle, handleProps: checkoutSwipeProps } = useBottomSheetSwipe({
    onClose: () => setIsCheckoutModalOpen(false),
  });

  // Compact mobile header state on scroll to maximize vertical catalog space on 6" screens
  const [isMobileHeaderCompact, setIsMobileHeaderCompact] = useState(false);
  useEffect(() => {
    const onScroll = () => {
      const y = window.scrollY;
      setIsMobileHeaderCompact(prev => {
        if (!prev && y > 56) return true;
        if (prev && y < 20) return false;
        return prev;
      });
    };
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  // Active branch real-time distance & dynamic delivery fee by km bracket
  const activeBranchDistanceKm = useMemo(
    () => branchesWithDistance.find(b => b.tenant.id === activeTenant.id)?.distanceKm ?? null,
    [activeTenant.id, branchesWithDistance]
  );

  const dynamicDelivery = useMemo(
    () =>
      calculateDynamicDeliveryFee({
        orderMode: deliveryType,
        distanceKm: activeBranchDistanceKm,
        branchMaxRadiusKm: activeTenant.operations?.deliveryRadiusKm || 6,
        cartSubtotal,
        tariff: activeTenant.operations?.deliveryTariff || companyInfo.deliveryTariff,
        hasDelivery: activeTenant.operations?.hasDelivery,
        shippingScope: activeTenant.operations?.shippingScope,
      }),
    [
      activeBranchDistanceKm,
      activeTenant.operations?.deliveryRadiusKm,
      activeTenant.operations?.deliveryTariff,
      activeTenant.operations?.hasDelivery,
      activeTenant.operations?.shippingScope,
      cartSubtotal,
      companyInfo.deliveryTariff,
      deliveryType,
    ]
  );

  // Validate applied coupon dynamically against current subtotal
  const activeCouponEval = useMemo(() => {
    if (!appliedCouponCode) return null;
    const res = validateCoupon(appliedCouponCode, cartSubtotal);
    return res.valid ? res : null;
  }, [appliedCouponCode, cartSubtotal, validateCoupon]);

  const selectedRewardObj = useMemo(() => {
    if (!selectedRewardId || !currentCustomer) return null;
    const found = rewards.find(r => r.id === selectedRewardId && r.isActive);
    if (!found || (currentCustomer.points || 0) < found.pointsCost) return null;
    return found;
  }, [currentCustomer, rewards, selectedRewardId]);

  const couponDiscountSoles = activeCouponEval ? activeCouponEval.discountAmount : 0;
  const rewardDiscountSoles = selectedRewardObj
    ? calculateRewardDiscount(selectedRewardObj, Math.max(0, cartSubtotal - couponDiscountSoles))
    : 0;
  const totalDiscountSoles = Number(
    Math.min(cartSubtotal, couponDiscountSoles + rewardDiscountSoles).toFixed(2)
  );

  const resolvedDeliveryFee = deliveryType === 'delivery' ? dynamicDelivery.feeSoles : 0;
  const resolvedPayableTotal = Math.max(
    0,
    Number((cartSubtotal - totalDiscountSoles + resolvedDeliveryFee).toFixed(2))
  );

  // 1-Tap Cart Upselling Suggestions (Complementary items not yet in cart)
  const upsellSuggestions = useMemo(() => {
    const inCartProductIds = new Set(cartItems.map(i => i.productId));
    return publicProducts
      .filter(
        p =>
          resolveProductAvailability(p, activeTenant.id) &&
          !inCartProductIds.has(p.id) &&
          (p.category === 'bebidas' || p.category === 'entradas' || p.category === 'postres')
      )
      .slice(0, 4);
  }, [cartItems, publicProducts, activeTenant.id]);

  const handleQuickAddUpsell = (prod: Product) => {
    const defaultSize =
      prod.productType !== 'apparel' && prod.hasSizes
        ? prod.sizes.find(s => s.isDefault && s.enabled) || prod.sizes.find(s => s.enabled)
        : undefined;
    const unitPrice = defaultSize
      ? resolveSizePrice(prod, defaultSize, activeTenant.id)
      : resolveProductBasePrice(prod, activeTenant.id);
    const includedSubOptions = (prod.subOptions || [])
      .filter(g => g.enabled !== false)
      .flatMap(g =>
        (g.choices || [])
          .filter(c => c.isIncluded)
          .map(c => {
            const incQty = c.isMultiple ? Math.max(1, c.freeQuantity || 1) : 1;
            return {
              groupId: g.id,
              groupName: g.name,
              choiceId: c.id,
              choiceName: incQty > 1 ? `${c.name} (x${incQty})` : c.name,
              baseChoiceName: c.name,
              priceDelta: 0,
              quantity: incQty,
              isIncluded: true,
              includedQuantity: incQty,
              ...(g.required ? { isRequiredGroup: true } : {}),
            };
          })
      );
    const includedExtras = (prod.allowedExtras || [])
      .filter(e => e.enabled !== false && e.isIncluded)
      .map(e => ({
        id: e.id,
        name: e.name,
        price: 0,
        quantity: 1,
        isIncluded: true,
        includedQuantity: 1,
      }));
    const quickItem: OrderItem = {
      itemId: `upsell-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      productId: prod.id,
      productName: prod.name,
      productImage: prod.imageUrl,
      size: defaultSize
        ? {
            id: defaultSize.id,
            name: defaultSize.name,
            slices: defaultSize.slices,
            price: unitPrice,
          }
        : undefined,
      subOptions: includedSubOptions,
      extras: includedExtras,
      unitPrice,
      quantity: 1,
      totalPrice: unitPrice,
    };
    addToCart(quickItem);
    triggerHaptic('add');
    dispatchSeasonalBurst();
    setRecentUpsellIds(prev => ({ ...prev, [prod.id]: true }));
    window.setTimeout(() => {
      setRecentUpsellIds(prev => ({ ...prev, [prod.id]: false }));
    }, 900);
    dispatchToast('¡Sumado al pedido!', `Se agregó ${prod.name} a tu bolsa.`, 'success');
  };

  const handleAdjustSimpleCartQty = useCallback(
    (prod: Product, delta: 1 | -1) => {
      const existingItem = cartItems.find(
        item =>
          item.productId === prod.id &&
          item.subOptions.length === 0 &&
          item.extras.length === 0 &&
          !item.notes
      );

      if (delta === -1) {
        if (!existingItem) return;
        if (existingItem.quantity <= 1) {
          removeFromCart(existingItem.itemId);
        } else {
          updateCartItemQty(existingItem.itemId, existingItem.quantity - 1);
        }
        return;
      }

      if (existingItem) {
        updateCartItemQty(existingItem.itemId, existingItem.quantity + 1);
        return;
      }

      const defaultSize =
        prod.productType !== 'apparel' && prod.hasSizes
          ? prod.sizes.find(s => s.isDefault && s.enabled) || prod.sizes.find(s => s.enabled)
          : undefined;
      const unitPrice = defaultSize
        ? resolveSizePrice(prod, defaultSize, activeTenant.id)
        : resolveProductBasePrice(prod, activeTenant.id);

      addToCart({
        itemId: `quick-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        productId: prod.id,
        productName: prod.name,
        productImage: prod.imageUrl,
        size: defaultSize
          ? {
              id: defaultSize.id,
              name: defaultSize.name,
              slices: defaultSize.slices,
              price: unitPrice,
            }
          : undefined,
        subOptions: [],
        extras: [],
        unitPrice,
        quantity: 1,
        totalPrice: unitPrice,
      });
      dispatchSeasonalBurst();
    },
    [cartItems, activeTenant.id, addToCart, removeFromCart, updateCartItemQty]
  );

  const handleApplyCouponCode = () => {
    setCouponError(null);
    const res = validateCoupon(couponInput, cartSubtotal);
    if (!res.valid || !res.coupon) {
      setCouponError(res.error || 'Cupón no válido.');
      return;
    }
    setAppliedCouponCode(res.coupon.code);
    setCouponInput(res.coupon.code);
    dispatchToast(
      '¡Cupón Aplicado!',
      `Ahorras S/ ${res.discountAmount.toFixed(2)} con el código ${res.coupon.code}.`,
      'success'
    );
  };

  const finalizeOrderCreation = (opts?: { culqiReference?: string; forcePaid?: boolean }) => {
    // Solo marcar pagado cuando la pasarela confirmó el cargo explícitamente (forcePaid)
    const isAutoPaid = Boolean(opts?.forcePaid);

    const willEarnPoints =
      Boolean(currentCustomer) &&
      pointsConfig.enabled &&
      pointsConfig.status !== 'paused' &&
      cartSubtotal >= pointsConfig.minPurchaseAmountForPoint
        ? pointsConfig.pointsPerPurchase
        : 0;

    const newOrder = createOrder({
      channel: 'online',
      tenantId: activeTenant.id,
      customerId: currentCustomer?.crmCustomerId,
      customerDni:
        invoiceType === 'boleta_dni' && invoiceDocument.trim()
          ? invoiceDocument.trim()
          : currentCustomer?.dni || undefined,
      customerName: customerName.trim(),
      customerPhone: customerPhone.trim(),
      customerEmail: currentCustomer?.email || undefined,
      deliveryAddress: qrTableContext
        ? `Consumo en Mesa — ${qrTableContext.tableName} (${activeTenant.name})`
        : deliveryType === 'delivery'
        ? deliveryAddress.trim()
        : `Para Llevar — Recojo en ${activeTenant.name}`,
      deliveryReference:
        !qrTableContext && deliveryType === 'delivery' && deliveryReference.trim()
          ? deliveryReference.trim()
          : undefined,
      tableId: qrTableContext?.tableId,
      tableNumber: qrTableContext?.tableName,
      deliveryDistanceKm:
        deliveryType === 'delivery' && activeBranchDistanceKm !== null
          ? Number(activeBranchDistanceKm.toFixed(2))
          : undefined,
      paymentMethod,
      paymentStatus: isAutoPaid ? 'pagado' : 'pendiente',
      culqiReference: opts?.culqiReference,
      invoiceType,
      invoiceDocument:
        invoiceType !== 'boleta_simple' && invoiceDocument.trim()
          ? invoiceDocument.trim()
          : undefined,
      invoiceBusinessName:
        invoiceType === 'factura_ruc' && invoiceBusinessName.trim()
          ? invoiceBusinessName.trim()
          : undefined,
      invoiceFiscalAddress:
        invoiceType === 'factura_ruc' && invoiceFiscalAddress.trim()
          ? invoiceFiscalAddress.trim()
          : undefined,
      couponCode: activeCouponEval?.coupon?.code,
      rewardRedeemedTitle: selectedRewardObj?.title,
      pointsEarned: willEarnPoints > 0 ? willEarnPoints : undefined,
      scheduledFor: scheduleMode === 'scheduled' ? scheduledTime : undefined,
      items: cartItems,
      subtotal: cartSubtotal,
      deliveryFee: resolvedDeliveryFee,
      discount: totalDiscountSoles,
      total: resolvedPayableTotal,
      estimatedMinutes: deliveryType === 'delivery' ? 35 : 20,
    });

    recordStoreOrder(newOrder.id);

    if (activeCouponEval?.coupon) {
      registerCouponUsage(activeCouponEval.coupon.code);
    }

    if (selectedRewardObj && currentCustomer) {
      const redeemedOk = redeemCustomerPoints(
        selectedRewardObj.pointsCost,
        selectedRewardObj.title,
        newOrder.orderNumber
      );
      if (redeemedOk) {
        registerRewardRedemption({
          customerName: currentCustomer.fullName,
          customerPhone: currentCustomer.phone,
          rewardId: selectedRewardObj.id,
          rewardTitle: selectedRewardObj.title,
          pointsSpent: selectedRewardObj.pointsCost,
          orderNumber: newOrder.orderNumber,
        });
      }
    }

    if (willEarnPoints > 0) {
      awardCustomerPoints(
        willEarnPoints,
        `Compra Web ${newOrder.orderNumber}`,
        newOrder.orderNumber
      );
    }

    setAppliedCouponCode(null);
    setCouponInput('');
    setSelectedRewardId(null);

    setOrderConfirmed({
      orderId: newOrder.id,
      orderNumber: newOrder.orderNumber,
      total: newOrder.total,
      pointsEarned: willEarnPoints > 0 ? willEarnPoints : undefined,
      culqiReference: opts?.culqiReference,
    });
    setIsCheckoutModalOpen(false);
    clearCart();
  };

  const handleCheckoutSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentCustomer) {
      dispatchToast(
        'Registro Requerido',
        'Para realizar tu pedido, por favor inicia sesión o crea tu cuenta.',
        'warning'
      );
      setIsCheckoutModalOpen(false);
      setIsProfileOpen(true);
      return;
    }

    if (!customerName.trim() || !customerPhone.trim()) {
      dispatchToast(
        'Datos Incompletos',
        'Por favor ingresa tu nombre y número de teléfono celular.',
        'warning'
      );
      return;
    }

    if (deliveryType === 'delivery' && !deliveryAddress.trim()) {
      dispatchToast(
        'Dirección Requerida',
        'Indica tu dirección de entrega o usa el botón de geolocalización.',
        'warning'
      );
      return;
    }

    if (deliveryType === 'delivery' && activeTenant.operations?.hasDelivery === false) {
      openNoticeModal({
        title: 'Local sin servicio de delivery',
        message: `${activeTenant.name.replace('Gastro - ', '')} solo atiende en salón o para retiro en tienda. Cambia a Para Llevar o elige otra sucursal con delivery.`,
        tone: 'warning',
        confirmLabel: 'Elegir Sede / Recojo',
        cancelLabel: 'Cerrar',
        onConfirm: () => {
          setIsCheckoutModalOpen(false);
          setIsBranchSheetOpen(true);
        },
      });
      return;
    }

    if (deliveryType === 'delivery' && dynamicDelivery.isOutOfRange) {
      openNoticeModal({
        title: 'Dirección fuera del radio de entrega',
        message: `Tu ubicación está a ${activeBranchDistanceKm?.toFixed(1)} km y el límite de ${activeTenant.name.replace('Gastro - ', '')} es ${activeTenant.operations?.deliveryRadiusKm || 6} km. Cambia a la sede más cercana o elige Para Llevar.`,
        tone: 'warning',
        confirmLabel: 'Elegir Sede / Recojo',
        cancelLabel: 'Cerrar',
        onConfirm: () => {
          setIsCheckoutModalOpen(false);
          setIsBranchSheetOpen(true);
        },
      });
      return;
    }

    if (invoiceType === 'boleta_dni' && invoiceDocument.replace(/\D/g, '').length !== 8) {
      dispatchToast('DNI Inválido', 'Ingresa un número de DNI válido de 8 dígitos.', 'warning');
      return;
    }

    if (
      invoiceType === 'factura_ruc' &&
      (invoiceDocument.replace(/\D/g, '').length !== 11 || !invoiceBusinessName.trim())
    ) {
      dispatchToast(
        'Datos de Factura Requeridos',
        'Ingresa un RUC válido de 11 dígitos y la Razón Social.',
        'warning'
      );
      return;
    }

    // One-Click Payment with Saved Card (avoids re-typing card details)
    const chosenSavedCard = currentCustomer?.paymentMethods.find(
      pm => pm.id === selectedRecurringId && pm.type === 'tarjeta'
    );
    if (chosenSavedCard && resolvedPayableTotal > 0) {
      const chargeRes = await chargeSavedCulqiCard({
        config: companyInfo.culqiConfig,
        culqiCardId: chosenSavedCard.culqiCardId,
        amountSoles: resolvedPayableTotal,
        email: currentCustomer?.email || 'cliente@gastroerp.com',
        description: `Pedido ${companyInfo.commercialName || customization.appName}`,
      });
      if (!chargeRes.ok) {
        dispatchToast(
          'Pago no completado',
          chargeRes.errorMessage || 'No se pudo procesar el cobro con tu tarjeta guardada.',
          'warning'
        );
        return;
      }
      finalizeOrderCreation({ culqiReference: chargeRes.chargeId, forcePaid: true });
      return;
    }

    // Culqi Checkout v4 Flow (Official SDK when real pk_ key, Sandbox Dialog when demo key)
    if (paymentMethod === 'culqi' && resolvedPayableTotal > 0) {
      const culqiCfg = companyInfo.culqiConfig;
      if (culqiCfg && isRealCulqiPublicKey(resolveCulqiPublicKey(culqiCfg))) {
        const res = await openOfficialCulqiCheckout({
          config: culqiCfg,
          storeTitle: companyInfo.commercialName || customization.appName,
          amountSoles: resolvedPayableTotal,
          accentColor: buttonColor,
          logoUrl: customization.storeHeaderLogo || customization.logoDark,
          customerEmail: currentCustomer?.email || undefined,
          customerName: customerName.trim(),
          customerPhone: customerPhone.trim(),
        });
        if (!res.ok) {
          dispatchToast(
            'Pago no completado',
            res.errorMessage || 'La operación en Culqi fue cancelada.',
            'warning'
          );
          return;
        }
        finalizeOrderCreation({ culqiReference: res.referenceId, forcePaid: true });
        return;
      }

      // Open solid-UI Culqi Sandbox Dialog
      setIsCulqiSandboxOpen(true);
      return;
    }

    finalizeOrderCreation();
  };

  const renderBlockContent = (block: StoreBlock, idx = 0) => (
    <StoreBlockRenderer
      block={block}
      isBuilderMode={isBuilderOpen}
      index={idx}
      viewport={effectiveViewport}
      themeMode={activeTemplate.themeMode}
      accentColor={accentColor}
      autoButtonContrast={autoButtonContrast}
      products={publicProducts}
      activeCategory={activeCategory}
      searchQuery={searchQuery}
      onSelectCategory={catId => navigateToCategory(catId)}
      onChangeSearch={q => setSearchQuery(q)}
      onSelectProduct={(prod, imgEl) =>
        navigateToProductSlug(prod, (imgEl as HTMLImageElement | null | undefined) ?? null)
      }
      onQuickViewProduct={prod => setQuickViewProduct(prod)}
      onResetCategory={() => navigateToCategory('todos')}
      onOpenLocationModal={() => setIsLocationModalOpen(true)}
      onSubmitLead={lead => {
        upsertCustomer({
          dni: '',
          fullName: lead.fullName,
          email: lead.email || '',
          whatsapp: lead.phone,
          address: '',
          reference: lead.message ? `[Lead Tienda] ${lead.message}` : '[Lead Tienda]',
          tenantId: activeTenant.id,
        });
        dispatchToast('Consulta Enviada', 'Tus datos se registraron correctamente.', 'success');
      }}
    />
  );

  const blockTypeLabel: Record<StoreBlock['type'], string> = {
    slider: 'Slider',
    categories: 'Categorías',
    product_grid: 'Parrilla de Productos',
    search_bar: 'Buscador',
    promo_strip: 'Cinta Promo',
    text: 'Texto / Título',
    paragraph: 'Párrafo',
    video: 'Video',
    image: 'Imagen',
    button: 'Botón',
    columns: 'Columnas',
    spacer: 'Espaciador',
    faq: 'Preguntas Frecuentes',
    countdown: 'Contador Regresivo',
    lead_form: 'Formulario',
    stories: 'Historias / Estados',
  };

  const headerLogoUrl =
    customization.storeHeaderLogo?.trim() ||
    (isLightTheme ? customization.logoLight : customization.logoDark)?.trim() ||
    customization.logoLight?.trim() ||
    customization.logoDark?.trim() ||
    '';

  const storeSurfaceContent =
    isCheckoutPageOpen && !isBuilderOpen ? (
      <Suspense fallback={<StorefrontSkeleton isLight={isLightTheme} accentColor={accentColor} />}>
        <StoreCheckoutPage
          onBackToStore={() => setIsCheckoutPageOpen(false)}
          cartItems={cartItems}
          cartSubtotal={cartSubtotal}
          clearCart={clearCart}
          activeTenant={activeTenant}
          tenants={tenants}
          deliveryType={deliveryType}
          deliveryAddress={deliveryAddress}
          deliveryCoords={userCoords}
          resolvedDeliveryFee={resolvedDeliveryFee}
          onOpenLocationModal={() => setIsLocationModalOpen(true)}
          onOrderConfirmed={orderData => {
            setIsCheckoutPageOpen(false);
            setSelectedRewardId(null);
            setAppliedCouponCode(null);
            setCouponInput('');
            setOrderConfirmed(orderData);
          }}
          initialRewardId={selectedRewardId}
          initialCouponCode={appliedCouponCode}
          onOpenCulqiSandbox={(pendingData) => {
            setCulqiPendingCheckout(pendingData || null);
            setIsCulqiSandboxOpen(true);
          }}
          customization={customization}
          companyInfo={companyInfo}
          isLightTheme={isLightTheme}
          qrTableContext={qrTableContext}
          initialPointsAccountId={selectedCartPointsAccountId}
        />
      </Suspense>
    ) : qrTableContext && !isBuilderOpen ? (
      <QRTableOrderingView
        qrTableContext={qrTableContext}
        activeTenant={activeTenant}
        products={publicProducts}
        cartItems={cartItems}
        cartSubtotal={cartSubtotal}
        totalCartUnits={totalCartUnits}
        activeTableOrder={activeQrTableOrder}
        companyInfo={companyInfo}
        customization={customization}
        isLightTheme={isLightTheme}
        accentColor={accentColor}
        onAddQuickItem={(item) => {
          addToCart(item);
          dispatchToast('Agregado a tu mesa', `${item.productName} añadido al pedido.`, 'success');
        }}
        onUpdateCartQty={(itemId, delta) => updateCartItemQty(itemId, delta)}
        onRemoveCartItem={(itemId) => removeFromCart(itemId)}
        onClearCart={clearCart}
        onProceedToCheckout={() => setIsCheckoutPageOpen(true)}
        onOpenOrderTracker={(orderId) => {
          if (orderId) setFocusedOrderId(orderId);
          setIsOrdersOpen(true);
        }}
        onExitQrTableMode={handleExitQrTableMode}
      />
    ) : activeSlugProduct && !isBuilderOpen ? (
      <Suspense fallback={<StorefrontSkeleton isLight={isLightTheme} accentColor={accentColor} />}>
        <StoreProductDetailPage
          product={activeSlugProduct}
          isLightTheme={isLightTheme}
          accentColor={accentColor}
          buttonColor={buttonColor}
          buttonTextColor={buttonTextColor}
          autoButtonContrast={autoButtonContrast}
          branchName={activeTenant.name}
          orderMode={deliveryType}
          cartCount={totalCartUnits}
          pdpVariant={
            activeTemplate.pdpVariant ||
            (activeTemplate.id === 'tpl-artesanal-dark'
              ? 'brasas_nocturnas'
              : activeTemplate.id === 'tpl-hut-express'
              ? 'hut_express'
              : activeTemplate.id === 'tpl-atelier-botanico'
              ? 'atelier_botanico'
              : activeTemplate.id === 'tpl-costa-azul'
              ? 'costa_azul'
              : activeTemplate.id === 'tpl-colmena-dorada'
              ? 'colmena_dorada'
              : activeTemplate.id === 'tpl-tostaduria-noir'
              ? 'tostaduria_noir'
              : 'default')
          }
          onBackToCatalog={navigateBackToCatalog}
          onOpenCart={() => setIsCartOpen(true)}
          onAddToCart={item => {
            addToCart(item);
            dispatchSeasonalBurst();
            dispatchToast(
              'Agregado a tu Pedido',
              `${item.quantity}× ${item.productName} listo en tu carrito.`,
              'success'
            );
          }}
        />
      </Suspense>
    ) : (
      <div
        style={{
          ...storeThemeVars,
          ...(customPageBg ? { backgroundColor: customPageBg } : {}),
        }}
        data-store-contrast={storeContrastLevel}
        className={`min-h-dvh w-full max-w-full overflow-x-clip flex flex-col font-sans transition-colors ${
          customPageBg
            ? isLightTheme
              ? 'text-zinc-900 selection:bg-amber-500 selection:text-white'
              : 'text-neutral-100 selection:bg-amber-500 selection:text-neutral-950'
            : headerVariant === 'flame_grill'
            ? 'bg-[#F5EBDC] text-[#502314] selection:bg-[#D62300] selection:text-white'
            : isLightTheme
            ? 'bg-zinc-50 text-zinc-900 selection:bg-amber-500 selection:text-white'
            : 'bg-neutral-950 text-neutral-100 selection:bg-amber-500 selection:text-neutral-950'
        } ${!isBuilderOpen ? 'pb-24 lg:pb-0' : ''}`}
      >
        {qrTableContext && (
          <div className="bg-amber-500 text-zinc-950 px-4 py-2 text-xs font-bold flex items-center justify-between gap-3 z-40">
            <div className="max-w-[1600px] mx-auto w-full flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <QrCode className="w-4 h-4 shrink-0" />
                <span className="truncate">
                  <strong>{qrTableContext.tableName}</strong> ({qrTableContext.zone || 'Salón'}) ·{' '}
                  {activeTenant.name.replace('Gastro - ', '')} — Pedido directo a tu mesa (Pago con tarjeta Culqi)
                </span>
              </div>
              <button
                type="button"
                onClick={handleExitQrTableMode}
                className="px-2.5 py-1 rounded-lg bg-zinc-950/10 hover:bg-zinc-950/20 text-zinc-950 text-[11px] font-black whitespace-nowrap shrink-0 transition-colors"
              >
                Salir de mesa
              </button>
            </div>
          </div>
        )}

        {/* 1. Responsive App Header (Dynamic Header Builder, Theme-Specific Preset, or Default) */}
        {effectiveDynamicHeader ? (
          <DynamicStorefrontHeader
            header={effectiveDynamicHeader}
            viewport={effectiveViewport}
            accentColor={accentColor}
            logoUrl={headerLogoUrl}
            collapsedLogo={customization.collapsedLogo}
            brandName={companyInfo.commercialName || customization.appName || 'Gastro Restaurante'}
            phone={activeTenant.operations?.phone || companyInfo.phone}
            whatsapp={activeTenant.operations?.whatsappNumber || activeTenant.operations?.phone || companyInfo.phone}
            branchName={activeTenant.name.replace('Gastro - ', '')}
            deliveryAddress={deliveryAddress || activeTenant.operations?.address}
            etaLabel={deliveryType === 'pickup' ? '15-20 min' : '25-40 min'}
            scheduleLabel={activeTenant.operations?.schedule}
            isStoreOpen={true}
            qrTableName={qrTableContext?.tableName}
            cartTotal={cartSubtotal}
            cartUnits={totalCartUnits}
            customerName={currentCustomer?.fullName}
            showCartButton={activeTemplate.showHeaderCartButton !== false}
            publishedNavPages={customPages}
            canEditBuilder={Boolean(isAuthenticated && onNavigateToAdmin)}
            isBuilderEditing={Boolean(isBuilderOpen && activeEditingHeader)}
            selectedWidgetId={selectedHeaderWidgetId}
            selectedRow={selectedHeaderRow}
            selectedZone={selectedHeaderZone}
            onSelectWidget={id => setSelectedHeaderWidgetId(id)}
            onSelectZone={(row, zone) => {
              setSelectedHeaderRow(row);
              setSelectedHeaderZone(zone);
              setSelectedHeaderWidgetId(null);
            }}
            onGoHome={() => navigateToCategory('todos')}
            onSelectCategory={cat => navigateToCategory(cat)}
            onOpenSearch={() => setIsSearchOpen(true)}
            onOpenLocation={() => setIsLocationModalOpen(true)}
            onOpenAccount={() => setIsProfileOpen(true)}
            onOpenCart={() => setIsCartOpen(true)}
            onOpenOrders={() => setIsOrdersOpen(true)}
            onOpenBenefits={() => setIsBenefitsOpen(true)}
            onToggleBuilder={() => setIsBuilderOpen(!isBuilderOpen)}
          />
        ) : headerVariant !== 'default' ? (
          <StorefrontThemeHeader
            variant={headerVariant}
            config={activeTemplate.headerConfig}
            accentColor={accentColor}
            logoUrl={headerLogoUrl}
            brandName={companyInfo.commercialName || customization.appName || 'Gastro Restaurante'}
            phone={activeTenant.operations?.phone || companyInfo.phone}
            branchName={activeTenant.name.replace('Gastro - ', '')}
            deliveryAddress={deliveryAddress || activeTenant.operations?.address}
            cartTotal={cartSubtotal}
            cartUnits={totalCartUnits}
            customerName={currentCustomer?.fullName}
            showCartButton={activeTemplate.showHeaderCartButton !== false}
            onGoHome={() => navigateToCategory('todos')}
            onSelectCategory={(cat) => navigateToCategory(cat)}
            onOpenSearch={() => setIsSearchOpen(true)}
            onOpenLocation={() => setIsLocationModalOpen(true)}
            onOpenAccount={() => setIsProfileOpen(true)}
            onOpenCart={() => setIsCartOpen(true)}
            onOpenOrders={() => setIsOrdersOpen(true)}
            onOpenBenefits={() => setIsBenefitsOpen(true)}
            onToggleBuilder={() => setIsBuilderOpen(!isBuilderOpen)}
            canEditBuilder={Boolean(isAuthenticated && onNavigateToAdmin)}
          />
        ) : (
        <header
          style={{
            ...(activeTemplate.headerConfig?.bgColor ? { backgroundColor: activeTemplate.headerConfig.bgColor } : {}),
            ...(activeTemplate.headerConfig?.textColor ? { color: activeTemplate.headerConfig.textColor } : {}),
          }}
          className={`sticky top-0 z-30 border-b erp-mobile-safe-top px-3.5 sm:px-6 lg:px-8 transition-[padding,box-shadow,background-color] duration-200 ${
            isMobileHeaderCompact ? 'py-1.5 sm:py-2.5' : 'py-2 sm:py-2.5'
          } ${
            isLightTheme
              ? 'bg-white/95 backdrop-blur-md border-zinc-200 text-zinc-900 shadow-[0_1px_10px_rgba(0,0,0,0.03)]'
              : 'bg-neutral-950/95 backdrop-blur-md border-neutral-800 text-neutral-100'
          }`}
        >
          {/* Screen-reader & ViewTransition focus anchor (no visible title clutter) */}
          <h1 ref={catalogHeadingRef} tabIndex={-1} className="sr-only">
            {companyInfo.commercialName || 'Tienda Virtual'}
          </h1>

          <div className="max-w-[1600px] mx-auto flex items-center justify-between gap-2.5 sm:gap-3.5 lg:gap-5">
            {/* ZONE A (Left): Brand Logo + Spacious Smart Location & ETA Pill */}
            <div className="flex items-center gap-2.5 sm:gap-3.5 min-w-0 flex-1 lg:flex-initial">
              <button
                type="button"
                onClick={() => {
                  navigateToCategory('todos');
                }}
                aria-label="Ir al inicio de la carta"
                style={{ touchAction: 'manipulation' }}
                className="flex items-center shrink-0 active:scale-95 transition-transform focus:outline-none"
              >
                {headerLogoUrl ? (
                  <div className="relative inline-flex items-center">
                    <img
                      src={headerLogoUrl}
                      alt={companyInfo.commercialName || customization.appName || 'Logo'}
                      decoding="async"
                      className="h-8 sm:h-9 lg:h-10 w-auto max-w-[120px] sm:max-w-[160px] lg:max-w-[200px] object-contain"
                    />
                    <SeasonalLogoBadge />
                  </div>
                ) : (
                  <div className="relative flex items-center gap-2">
                    <span
                      data-auto-contrast={autoButtonContrast ? 'true' : 'false'}
                      className="store-btn-solid w-9 h-9 sm:w-10 sm:h-10 rounded-xl flex items-center justify-center shadow-sm text-lg"
                    >
                      {customization.collapsedLogo || '🍕'}
                    </span>
                    <span className="font-black text-sm sm:text-base tracking-tight font-heading hidden xs:inline-block">
                      {companyInfo.commercialName || customization.appName || 'Gastro Restaurante'}
                    </span>
                    <SeasonalLogoBadge />
                  </div>
                )}
              </button>

              <span
                aria-hidden="true"
                className={`hidden sm:block h-7 w-px shrink-0 ${
                  isLightTheme ? 'bg-zinc-200' : 'bg-neutral-800'
                }`}
              />

              {/* Spacious Interactive Location & ETA Pill (locked when QR table is active) */}
              {qrTableContext ? (
                <div
                  className={`min-h-[44px] flex-1 sm:flex-initial min-w-0 sm:max-w-[270px] lg:max-w-[290px] xl:max-w-[340px] flex flex-col justify-center text-left px-3 py-1 rounded-2xl border ${
                    isLightTheme
                      ? 'bg-amber-50 border-amber-200'
                      : 'bg-amber-950/30 border-amber-800/60'
                  }`}
                >
                  <span
                    className={`text-[10px] font-bold leading-none flex items-center gap-1.5 whitespace-nowrap ${
                      isLightTheme ? 'text-amber-700' : 'text-amber-400'
                    }`}
                  >
                    <UtensilsCrossed aria-hidden="true" className="w-3 h-3 shrink-0" />
                    <span className="font-extrabold">Consumo en Mesa</span>
                    <span aria-hidden="true" className="w-1 h-1 rounded-full bg-emerald-500 shrink-0" />
                    <span className="text-emerald-600 dark:text-emerald-400 font-extrabold whitespace-nowrap">
                      {qrTableContext.tableName}
                    </span>
                  </span>
                  <span
                    className={`${
                      isMobileHeaderCompact ? 'mt-0 md:mt-1' : 'mt-1'
                    } flex items-center gap-1 min-w-0`}
                  >
                    <MapPin
                      aria-hidden="true"
                      className="w-3.5 h-3.5 shrink-0"
                      style={{ color: accentColor }}
                    />
                    <span
                      className={`text-xs sm:text-[13px] font-black truncate flex-1 ${
                        isLightTheme ? 'text-zinc-900' : 'text-white'
                      }`}
                    >
                      {activeTenant.name.replace('Gastro - ', '')}
                    </span>
                  </span>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => setIsLocationModalOpen(true)}
                  style={{ touchAction: 'manipulation' }}
                  className={`min-h-[44px] flex-1 sm:flex-initial min-w-0 sm:max-w-[270px] lg:max-w-[290px] xl:max-w-[340px] flex flex-col justify-center text-left px-3 py-1 rounded-2xl border transition-colors ${
                    isLightTheme
                      ? 'bg-zinc-100/90 hover:bg-zinc-200/70 border-zinc-200/80'
                      : 'bg-neutral-900 hover:bg-neutral-800 border-neutral-800'
                  }`}
                >
                  <span
                    className={`text-[10px] font-bold leading-none items-center gap-1.5 whitespace-nowrap ${
                      isMobileHeaderCompact ? 'hidden md:flex' : 'flex'
                    } ${
                      isLightTheme ? 'text-zinc-500' : 'text-neutral-400'
                    }`}
                  >
                    {/* On mobile, show active mode badge inline; on tablet/PC, mode switch is beside it */}
                    <span className="md:hidden inline-flex items-center gap-1 font-extrabold">
                      {deliveryType === 'delivery' ? (
                        <>
                          <Bike aria-hidden="true" className="w-3 h-3 shrink-0" style={{ color: accentColor }} />
                          <span>Delivery</span>
                        </>
                      ) : (
                        <>
                          <Store aria-hidden="true" className="w-3 h-3 shrink-0" style={{ color: accentColor }} />
                          <span>Retiro</span>
                        </>
                      )}
                    </span>
                    <span className="hidden md:inline">
                      {deliveryType === 'delivery' ? 'Enviar a' : 'Recoger en'}
                    </span>
                    <span aria-hidden="true" className="w-1 h-1 rounded-full bg-emerald-500 shrink-0" />
                    <span className="text-emerald-600 dark:text-emerald-400 font-extrabold whitespace-nowrap">
                      {deliveryType === 'delivery' ? '25-35 min' : '15-20 min'}
                    </span>
                  </span>

                  <span
                    className={`${
                      isMobileHeaderCompact ? 'mt-0 md:mt-1' : 'mt-1'
                    } flex items-center gap-1 min-w-0`}
                  >
                    <MapPin
                      aria-hidden="true"
                      className="w-3.5 h-3.5 shrink-0"
                      style={{ color: accentColor }}
                    />
                    <span
                      className={`text-xs sm:text-[13px] font-black truncate flex-1 ${
                        isLightTheme ? 'text-zinc-900' : 'text-white'
                      }`}
                    >
                      {deliveryType === 'delivery' && deliveryAddress.trim()
                        ? deliveryAddress
                        : activeTenant.name.replace('Gastro - ', '')}
                    </span>
                    <ChevronDown
                      aria-hidden="true"
                      className="w-3.5 h-3.5 opacity-60 shrink-0"
                    />
                  </span>
                </button>
              )}
            </div>

            {/* ZONE B (Center — Tablet & Desktop PC): Live Search Trigger + Custom Pages Nav */}
            <div className="hidden md:flex items-center justify-center gap-2.5 lg:gap-3 lg:flex-1 lg:max-w-2xl min-w-0">
              {customPages
                .filter(p => p.status === 'published' && p.showInStoreNav)
                .slice(0, 4)
                .map(p => (
                  <a
                    key={p.id}
                    href={`/p/${p.slug}`}
                    className={`hidden lg:inline-flex items-center px-3 py-1.5 rounded-full text-xs font-bold whitespace-nowrap transition-colors ${
                      isLightTheme
                        ? 'text-zinc-700 hover:bg-zinc-100 hover:text-zinc-900'
                        : 'text-zinc-300 hover:bg-neutral-800 hover:text-white'
                    }`}
                  >
                    {p.navLabel?.trim() || p.title}
                  </a>
                ))}

              {/* Wide Desktop Integrated Search Trigger (xl >= 1280px) */}
              <button
                type="button"
                onClick={() => setIsSearchOpen(true)}
                className={`hidden xl:flex items-center gap-2.5 flex-1 min-w-[190px] max-w-[320px] h-10 px-3.5 rounded-full border text-xs transition-colors text-left ${
                  isLightTheme
                    ? 'bg-zinc-100 hover:bg-zinc-200/70 border-zinc-200 text-zinc-500'
                    : 'bg-neutral-900 hover:bg-neutral-800 border-neutral-800 text-neutral-400'
                }`}
              >
                <Search aria-hidden="true" className="w-4 h-4 shrink-0" style={{ color: accentColor }} />
                <span className="truncate font-semibold">
                  {searchQuery.trim() ? `Buscando: "${searchQuery}"` : 'Buscar pizzas, bebidas...'}
                </span>
              </button>
            </div>

            {/* ZONE C (Right): Adaptive Actions per Form Factor */}
            <div className="flex items-center gap-2 shrink-0">
              {/* Mobile (< 768px): Single Clean Search Circle (>=44px touch target) */}
              <button
                type="button"
                aria-label="Buscar productos en la carta"
                onClick={() => {
                  triggerHaptic('tap');
                  setIsSearchOpen(true);
                }}
                style={{ touchAction: 'manipulation' }}
                className={`md:hidden kh-tactile h-11 w-11 min-w-[44px] rounded-full border flex items-center justify-center transition-colors shrink-0 ${
                  isLightTheme
                    ? 'bg-zinc-100 border-zinc-200 text-zinc-700 active:bg-zinc-200'
                    : 'bg-neutral-900 border-neutral-800 text-neutral-200 active:bg-neutral-800'
                }`}
              >
                <Search aria-hidden="true" className="w-[18px] h-[18px]" />
              </button>

              {/* Tablet (768px - 1023px): Spacious Search Pill (bottom capsule handles nav) */}
              <button
                type="button"
                onClick={() => setIsSearchOpen(true)}
                style={{ touchAction: 'manipulation' }}
                className={`hidden md:inline-flex lg:hidden h-10 px-3.5 rounded-full border text-xs font-bold items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 ${
                  isLightTheme
                    ? 'bg-zinc-100 hover:bg-zinc-200 border-zinc-200 text-zinc-700'
                    : 'bg-neutral-900 hover:bg-neutral-800 border-neutral-800 text-neutral-200'
                }`}
              >
                <Search aria-hidden="true" className="w-4 h-4" />
                <span>Buscar</span>
              </button>

              {/* Laptop & Desktop PC (>= 1024px): Full WebApp Action Bar */}
              <div className="hidden lg:flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  aria-label="Buscar productos"
                  onClick={() => setIsSearchOpen(true)}
                  className={`xl:hidden h-10 w-10 rounded-full border flex items-center justify-center transition-colors shrink-0 ${
                    isLightTheme
                      ? 'border-zinc-200 bg-zinc-100 hover:bg-zinc-200 text-zinc-700'
                      : 'border-neutral-800 bg-neutral-900 hover:bg-neutral-800 text-neutral-200'
                  }`}
                >
                  <Search aria-hidden="true" className="w-4 h-4" />
                </button>

                {!qrTableContext && (
                  <StoreAccountMenu
                    isLightTheme={isLightTheme}
                    accentColor={accentColor}
                    autoButtonContrast={autoButtonContrast}
                    customerFirstName={currentCustomer ? currentCustomer.fullName.split(' ')[0] : null}
                    customerFullName={currentCustomer ? currentCustomer.fullName : null}
                    activeOrdersCount={activeCustomerOrdersCount}
                    onOpenProfile={() => setIsProfileOpen(true)}
                    onOpenOrders={() => {
                      setFocusedOrderId(null);
                      setIsOrdersOpen(true);
                    }}
                    onOpenBenefits={() => setIsBenefitsOpen(true)}
                  />
                )}

                {activeTemplate.showHeaderCartButton !== false && (
                  <button
                    type="button"
                    onClick={() => setIsCartOpen(true)}
                    data-auto-contrast={autoButtonContrast ? 'true' : 'false'}
                    className={`store-btn-solid relative h-10 flex items-center gap-2 px-4 rounded-full font-black text-xs sm:text-sm shadow-sm active:scale-95 transition-transform whitespace-nowrap shrink-0 ${
                      isCartPopping ? 'kh-cart-pop' : ''
                    }`}
                  >
                    <ShoppingBag aria-hidden="true" className="w-4 h-4" />
                    <span className="tabular-nums">
                      {totalCartUnits > 0 && cartSubtotal > 0
                        ? `S/ ${resolvedPayableTotal.toFixed(2)}`
                        : 'Carrito'}
                    </span>
                    {totalCartUnits > 0 && (
                      <span className="bg-black/20 px-1.5 py-0.5 rounded-full text-[11px] font-black min-w-5 text-center tabular-nums">
                        {totalCartUnits}
                      </span>
                    )}
                  </button>
                )}
              </div>
            </div>
          </div>
        </header>
        )}

        {/* 2. Dynamic Elementor Block Canvas + Live Order Tracker */}
        <main className="max-w-[1600px] mx-auto px-4 sm:px-6 lg:px-8 pt-3.5 sm:pt-5 pb-28 lg:pb-14 w-full min-w-0 space-y-4 flex-1">
          {/* Live Rappi-Style Order Status Pill (updates automatically without F5 reload) */}
          {!isBuilderOpen && activeCategory === 'todos' && latestActiveCustomerOrder && (() => {
            const isPickup =
              latestActiveCustomerOrder.channel === 'pos-takeaway' ||
              (latestActiveCustomerOrder.deliveryAddress || '').toLowerCase().includes('llevar') ||
              (latestActiveCustomerOrder.deliveryAddress || '').toLowerCase().includes('recojo');

            const stageMap = {
              recibido: { step: 1, total: isPickup ? 4 : 5, label: 'Pedido recibido en cocina', badge: 'Recibido' },
              en_cocina: { step: 2, total: isPickup ? 4 : 5, label: 'Preparando masa artesanal 👨‍🍳', badge: 'En Cocina' },
              en_horno: { step: 3, total: isPickup ? 4 : 5, label: 'Horneándose a la leña (430 °C) 🔥', badge: 'En Horno 🔥' },
              listo: {
                step: 4,
                total: isPickup ? 4 : 5,
                label: isPickup ? '¡Listo para recoger en tienda! ✅' : 'Listo y empacando para despacho ✅',
                badge: 'Listo ✅',
              },
              en_ruta: {
                step: 5,
                total: 5,
                label: latestActiveCustomerOrder.assignedDriverName
                  ? `En camino con ${latestActiveCustomerOrder.assignedDriverName} 🛵`
                  : 'Motorizado en camino a tu ubicación 🛵',
                badge: 'En Ruta 🛵',
              },
              entregado: { step: 5, total: 5, label: 'Pedido entregado', badge: 'Entregado' },
              cancelado: { step: 0, total: 5, label: 'Pedido cancelado', badge: 'Cancelado' },
            }[latestActiveCustomerOrder.status];

            const pct = Math.min(100, Math.round((stageMap.step / stageMap.total) * 100));

            return (
              <button
                ref={topOrderCardRef}
                type="button"
                onClick={() => {
                  setFocusedOrderId(latestActiveCustomerOrder.id);
                  setIsOrdersOpen(true);
                }}
                style={{ touchAction: 'manipulation' }}
                className={`w-full text-left p-3.5 sm:px-5 rounded-2xl border transition-all flex flex-col gap-2.5 shadow-sm active:scale-[0.99] ${
                  isLightTheme
                    ? 'bg-white border-zinc-200/90 hover:border-zinc-300 text-zinc-900'
                    : 'bg-neutral-900 border-neutral-800 hover:border-neutral-700 text-white'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <span className="relative flex h-2.5 w-2.5 shrink-0">
                      <span
                        className="animate-ping absolute inline-flex h-full w-full rounded-full opacity-75"
                        style={{ backgroundColor: accentColor }}
                      />
                      <span
                        className="relative inline-flex rounded-full h-2.5 w-2.5"
                        style={{ backgroundColor: accentColor }}
                      />
                    </span>
                    <div className="min-w-0">
                      <span className="text-xs sm:text-sm font-black block truncate">
                        {stageMap.label}
                      </span>
                      <span
                        className={`text-[11px] block truncate ${
                          isLightTheme ? 'text-zinc-500' : 'text-neutral-400'
                        }`}
                      >
                        Orden {latestActiveCustomerOrder.orderNumber} · En vivo sin recargar
                      </span>
                    </div>
                  </div>

                  <span
                    data-auto-contrast={autoButtonContrast ? 'true' : 'false'}
                    className="store-btn-solid px-3 py-1.5 rounded-full text-[11px] font-black inline-flex items-center gap-1 whitespace-nowrap shrink-0 shadow-xs"
                  >
                    <span>Ver en vivo</span>
                    <ArrowRight aria-hidden="true" className="w-3 h-3" />
                  </span>
                </div>

                {/* Segmented Live Progress Bar */}
                <div
                  className={`w-full h-1.5 rounded-full overflow-hidden ${
                    isLightTheme ? 'bg-zinc-100' : 'bg-neutral-800'
                  }`}
                >
                  <div
                    className="h-full rounded-full transition-all duration-500 ease-out"
                    style={{ width: `${pct}%`, backgroundColor: accentColor }}
                  />
                </div>
              </button>
            );
          })()}
          {!isBuilderOpen && activeCategory !== 'todos' ? (
            <StoreCategoryView
              activeCategory={activeCategory}
              products={publicProducts}
              cartItems={cartItems}
              isLightTheme={isLightTheme}
              accentColor={accentColor}
              autoButtonContrast={autoButtonContrast}
              branchName={activeTenant.name}
              deliveryEtaLabel={deliveryType === 'delivery' ? '25-35 min' : '15-20 min'}
              onSelectCategory={catId => navigateToCategory(catId)}
              onSelectProduct={(prod, imgEl) => navigateToProductSlug(prod, imgEl ?? null)}
              onQuickViewProduct={prod => setQuickViewProduct(prod)}
              onOpenLocationModal={() => setIsLocationModalOpen(true)}
              onAdjustSimpleCartQty={handleAdjustSimpleCartQty}
            />
          ) : (
            activeTemplate.blocks.map((block, idx) => {
              const visibleOnCurrentDevice = isBlockVisibleOnViewport(block, effectiveViewport);
              const isHidden = Boolean(block.advanced.isHidden);

              if (!isBuilderOpen && (!visibleOnCurrentDevice || isHidden)) {
                return null;
              }

              const isSelected = isBuilderOpen && selectedBlockId === block.id;

              if (!isBuilderOpen) {
                if (idx >= 3) {
                  return (
                    <div key={block.id} className="store-below-fold-section">
                      {renderBlockContent(block, idx)}
                    </div>
                  );
                }
                return <React.Fragment key={block.id}>{renderBlockContent(block, idx)}</React.Fragment>;
              }

            return (
              <div
                key={block.id}
                onClick={e => {
                  e.stopPropagation();
                  setSelectedBlockId(block.id);
                }}
                className={`group/blk relative rounded-2xl transition-all ${
                  isSelected
                    ? 'ring-2 ring-rose-500 ring-offset-2 ring-offset-transparent'
                    : 'hover:ring-2 hover:ring-amber-400/70'
                } ${!visibleOnCurrentDevice || isHidden ? 'opacity-45 grayscale-[30%]' : ''}`}
              >
                <div
                  className={`absolute -top-3 right-3 z-30 flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] font-bold shadow-lg border transition-opacity ${
                    isSelected
                      ? 'opacity-100 bg-rose-600 border-rose-400 text-white'
                      : 'opacity-0 group-hover/blk:opacity-100 bg-[#12141d] border-[#2c3146] text-zinc-100'
                  }`}
                >
                  <button
                    type="button"
                    onClick={e => {
                      e.stopPropagation();
                      setSelectedBlockId(block.id);
                    }}
                    className="flex items-center gap-1 pr-1.5 border-r border-white/20"
                  >
                    <Edit3 className="w-3 h-3" />
                    <span>{blockTypeLabel[block.type]}</span>
                  </button>

                  {isHidden && (
                    <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-black/40 text-[10px] text-rose-300">
                      <EyeOff className="w-3 h-3" /> Oculto
                    </span>
                  )}

                  {!visibleOnCurrentDevice && (
                    <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-black/40 text-[10px] text-amber-300">
                      <EyeOff className="w-3 h-3" /> Oculto en {effectiveViewport}
                    </span>
                  )}

                  <button
                    type="button"
                    disabled={idx === 0}
                    onClick={e => {
                      e.stopPropagation();
                      moveBlock(block.id, -1);
                    }}
                    title="Subir bloque"
                    className="p-0.5 hover:text-amber-300 disabled:opacity-30"
                  >
                    <ArrowUp className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    disabled={idx === activeTemplate.blocks.length - 1}
                    onClick={e => {
                      e.stopPropagation();
                      moveBlock(block.id, 1);
                    }}
                    title="Bajar bloque"
                    className="p-0.5 hover:text-amber-300 disabled:opacity-30"
                  >
                    <ArrowDown className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={e => {
                      e.stopPropagation();
                      duplicateBlock(block.id);
                    }}
                    title="Duplicar widget"
                    className="p-0.5 hover:text-amber-300"
                  >
                    <Copy className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={e => {
                      e.stopPropagation();
                      openNoticeModal({
                        title: '¿Eliminar este bloque?',
                        message: `Se quitará "${blockTypeLabel[block.type]}" de la plantilla actual.`,
                        tone: 'danger',
                        confirmLabel: 'Eliminar',
                        cancelLabel: 'Cancelar',
                        onConfirm: () => removeBlock(block.id),
                      });
                    }}
                    title="Eliminar widget"
                    className="p-0.5 hover:text-rose-200"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>

                {renderBlockContent(block, idx)}
              </div>
            );
          })
          )}
        </main>

        {/* 3. Solid Corporate & Fiscal Footer (deferred below the fold) */}
        <div className="store-below-fold-footer">
          <Suspense fallback={<div className="h-48" />}>
          {effectiveDynamicFooter ? (
            <DynamicStorefrontFooter
              footer={effectiveDynamicFooter}
              viewport={effectiveViewport}
              accentColor={accentColor}
              publishedFooterPages={customPages}
              isBuilderEditing={Boolean(isBuilderOpen && activeEditingFooter)}
              selectedWidgetId={selectedFooterWidgetId}
              selectedBand={selectedFooterBand}
              selectedColumn={selectedFooterColumn}
              onSelectWidget={id => setSelectedFooterWidgetId(id)}
              onSelectSlot={(band, col) => {
                setSelectedFooterBand(band);
                setSelectedFooterColumn(col);
                setSelectedFooterWidgetId(null);
              }}
              onGoHome={() => navigateToCategory('todos')}
              onSelectCategory={cat => navigateToCategory(cat)}
              onOpenOrders={() => setIsOrdersOpen(true)}
              onOpenBenefits={() => setIsBenefitsOpen(true)}
            />
          ) : (
            <StorefrontFooter
              footerTheme={activeTemplate.footerTheme}
              footerVariant={footerVariant}
              footerConfig={activeTemplate.footerConfig}
              accentColor={accentColor}
            />
          )}
          </Suspense>
        </div>
      </div>
    );

  const seasonalDoodleTheme =
    customization.seasonalTheme?.enabled && (customization.seasonalTheme?.buttonAccent ?? true)
      ? customization.seasonalTheme.theme
      : undefined;

  return (
    <div
      style={storeThemeVars}
      data-seasonal-doodle={seasonalDoodleTheme}
      className={`min-h-dvh w-full max-w-full overflow-x-clip flex flex-col bg-[#0b0c10] ${
        isBuilderOpen && !activeSlugProduct && !isCheckoutPageOpen ? 'lg:h-dvh lg:overflow-hidden' : ''
      }`}
    >
      <SeasonalOverlay surface="storefront" />
      <StoreToastContainer
        isLightTheme={isLightTheme}
        accentColor={accentColor}
        hasFloatingCartPill={totalCartUnits > 0 && !isCartOpen}
      />
      <SystemNoticeModal />

      {/* =====================================================================
          COMPACT ADMIN TOP BAR (Visible ONLY when Admin is authenticated)
          ===================================================================== */}
      {isAuthenticated && (
        <div className="builder-m3-scope bm3-topbar sticky top-0 z-50 px-3 sm:px-5 py-2 shadow-lg">
          <div className="max-w-[1600px] mx-auto flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2.5 flex-wrap">
              <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#4E3B16] border border-[#E0B64C]/40 text-[#FFE08C] text-[11px] font-semibold tracking-wide">
                <Sparkles className="w-3 h-3" />
                <span>Modo Admin</span>
              </span>

              <div className="hidden md:flex items-center gap-2 text-xs text-[#CAC4D0]">
                <span>Plantilla:</span>
                <select
                  aria-label="Cambiar plantilla activa"
                  value={activeTemplate.id}
                  onChange={e => selectTemplate(e.target.value)}
                  className="px-3 py-1.5 text-xs font-semibold"
                >
                  {templates.map(t => (
                    <option key={t.id} value={t.id}>
                      {t.name}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {isBuilderOpen && (
              <div className="flex items-center gap-1 p-1 rounded-full bg-[#2B2930] border border-[#49454F]">
                {(
                  [
                    ['desktop', 'PC', Monitor],
                    ['tablet', 'Tablet', Tablet],
                    ['mobile', 'Celular', Smartphone],
                  ] as const
                ).map(([vp, label, Icon]) => {
                  const active = previewViewport === vp;
                  return (
                    <button
                      key={vp}
                      type="button"
                      onClick={() => setPreviewViewport(vp)}
                      className={`px-3 py-1 rounded-full text-[11px] font-semibold flex items-center gap-1.5 transition-all whitespace-nowrap shrink-0 ${
                        active
                          ? 'bg-[#7B2840] text-[#FFD9DF] shadow-sm'
                          : 'text-[#CAC4D0] hover:text-[#E6E0E9] hover:bg-[#36343B]'
                      }`}
                    >
                      <Icon className="w-3.5 h-3.5" />
                      <span>{label}</span>
                    </button>
                  );
                })}
              </div>
            )}

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  const next = !isBuilderOpen;
                  setIsBuilderOpen(next);
                  if (!next) setSelectedBlockId(null);
                }}
                className={`px-4 py-1.5 rounded-full text-xs font-semibold flex items-center gap-1.5 transition-all shadow-sm whitespace-nowrap shrink-0 ${
                  isBuilderOpen
                    ? 'bg-[#A6F2D1] hover:bg-[#C2FBE1] text-[#003824]'
                    : 'bg-[#FFB2BE] hover:bg-[#FFD9DF] text-[#5E1129]'
                }`}
              >
                {isBuilderOpen ? (
                  <>
                    <Check className="w-3.5 h-3.5" />
                    <span>Guardar y Ver Tienda</span>
                  </>
                ) : (
                  <>
                    <Paintbrush className="w-3.5 h-3.5" />
                    <span>Constructor Tienda</span>
                  </>
                )}
              </button>

              <button
                type="button"
                onClick={onNavigateToAdmin}
                className="px-3.5 py-1.5 rounded-full border border-[#49454F] bg-[#2B2930] hover:bg-[#36343B] text-[#E6E0E9] text-xs font-semibold flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0"
              >
                <Shield className="w-3.5 h-3.5 text-[#FFE08C]" />
                <span className="hidden sm:inline">Panel ERP</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* =====================================================================
          BUILDER SPLIT WORKSPACE OR FULL LIVE STOREFRONT
          ===================================================================== */}
      {isBuilderOpen ? (
        <div className="flex-1 min-h-0 flex flex-col lg:flex-row overflow-hidden">
          <Suspense
            fallback={
              <div className="w-full lg:w-[370px] shrink-0 bg-[#11131c] border-r border-[#24283b] p-4 space-y-3 animate-pulse">
                <div className="h-8 w-44 rounded-lg bg-white/10" />
                <div className="h-24 w-full rounded-xl bg-white/5" />
                <div className="h-40 w-full rounded-xl bg-white/5" />
              </div>
            }
          >
            <ElementorBuilderSidebar />
          </Suspense>

          <div
            onClick={() => setSelectedBlockId(null)}
            className="flex-1 overflow-y-auto bg-[#090a0f] p-3 sm:p-6 flex justify-center items-start custom-scrollbar"
          >
            <div
              className={`w-full transition-all duration-300 overflow-hidden shadow-2xl ${
                previewViewport === 'mobile'
                  ? 'max-w-[395px] rounded-[32px] border-[6px] border-[#25293a]'
                  : previewViewport === 'tablet'
                  ? 'max-w-[780px] rounded-[24px] border-[4px] border-[#25293a]'
                  : 'max-w-full rounded-xl border border-[#222534]'
              }`}
            >
              {storeSurfaceContent}
            </div>
          </div>
        </div>
      ) : (
        storeSurfaceContent
      )}

      {/* =====================================================================
          1. MAPBOX GL TIENDAS & COBERTURA ULTRA DETALLE MODAL (LAZY)
          ===================================================================== */}
      {hasOpenedLocationModal && (
        <Suspense fallback={null}>
          <StoreLocationModal
            isOpen={isLocationModalOpen}
            onClose={() => setIsLocationModalOpen(false)}
            tenants={tenants}
            activeTenantId={activeTenant.id}
            onSelectTenant={(tenantId, selectedDeliveryType, address, coords) => {
              if (tenantId !== activeTenant.id) {
                switchTenant(tenantId);
              }
              setDeliveryType(selectedDeliveryType);
              if (address) setDeliveryAddress(address);
              if (coords) {
                setUserCoords({ lat: coords[1], lng: coords[0] });
              }
              dispatchToast(
                'Sede y Cobertura Actualizadas',
                `Sede activa: ${tenants.find(t => t.id === tenantId)?.name.replace('Gastro - ', '') || 'Actualizada'} (${selectedDeliveryType === 'delivery' ? 'Envío a Domicilio' : 'Retiro en Tienda'})`,
                'success'
              );
            }}
            currentDeliveryType={deliveryType}
            accentColor={accentColor}
            isLightTheme={isLightTheme}
            storeFavicon={customization.favicon || customization.storeHeaderLogo}
            cartSubtotal={cartSubtotal}
            companyTariff={companyInfo.deliveryTariff}
            initialCustomerCoords={userCoords ? [userCoords.lng, userCoords.lat] : null}
          />
        </Suspense>
      )}

      {/* =====================================================================
          2. RESPONSIVE CART DRAWER (Off-Canvas on PC, Bottom-Sheet on Mobile)
          ===================================================================== */}
      <dialog
        ref={cartDialogRef}
        aria-labelledby={cartTitleId}
        onClose={e => {
          e.currentTarget.returnValue = '';
          setIsCartOpen(false);
        }}
        onClick={e => {
          if (e.target === e.currentTarget) e.currentTarget.close('backdrop');
        }}
        className="store-responsive-drawer backdrop:bg-black/60 backdrop:backdrop-blur-xs"
      >
        {isCartOpen && (
          <div
            style={cartSheetStyle}
            className={`rounded-t-3xl md:rounded-none border-t md:border-t-0 md:border-l shadow-2xl flex flex-col max-h-[90dvh] md:h-full md:max-h-none overflow-hidden transition-[colors,transform] duration-200 ${
              isLightTheme
                ? 'bg-zinc-50 border-zinc-200 text-zinc-900'
                : 'bg-neutral-900 border-neutral-800 text-neutral-100'
            }`}
          >
            {/* App Drag Handle (Mobile Only — supports swipe-down to close) */}
            <div
              {...cartSwipeProps}
              className="pt-3 pb-1 flex justify-center md:hidden touch-pan-x cursor-grab active:cursor-grabbing"
            >
              <div
                className={`w-11 h-1.5 rounded-full ${
                  isLightTheme ? 'bg-zinc-300' : 'bg-neutral-700'
                }`}
              />
            </div>

            <div
              {...cartSwipeProps}
              className={`px-5 py-3.5 border-b flex items-center justify-between gap-3 shrink-0 ${
                isLightTheme ? 'bg-white border-zinc-200' : 'bg-neutral-900 border-neutral-800'
              }`}
            >
              <div className="flex items-center gap-3 min-w-0">
                <div
                  className={`w-10 h-10 rounded-2xl flex items-center justify-center shrink-0 border ${
                    isLightTheme
                      ? 'bg-zinc-50 border-zinc-200/80'
                      : 'bg-neutral-950 border-neutral-800'
                  }`}
                >
                  <ShoppingBag className="w-5 h-5" style={{ color: accentColor }} />
                </div>
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <h3
                      id={cartTitleId}
                      className={`font-black text-base leading-tight tracking-tight ${
                        isLightTheme ? 'text-zinc-900' : 'text-white'
                      }`}
                    >
                      Tu Pedido
                    </h3>
                    <span
                      className={`px-2 py-0.5 rounded-full text-[11px] font-black tabular-nums ${
                        totalCartUnits > 0
                          ? isLightTheme
                            ? 'bg-zinc-900 text-white'
                            : 'bg-white text-zinc-950'
                          : isLightTheme
                          ? 'bg-zinc-100 text-zinc-500'
                          : 'bg-neutral-800 text-neutral-400'
                      }`}
                    >
                      {totalCartUnits}
                    </span>
                  </div>
                  <p
                    className={`text-[11px] truncate ${
                      isLightTheme ? 'text-zinc-500' : 'text-neutral-400'
                    }`}
                  >
                    {totalCartUnits === 0
                      ? 'Agrega tus pizzas o promos favoritas'
                      : `${totalCartUnits} ${totalCartUnits === 1 ? 'producto' : 'productos'} en tu bolsa`}
                  </p>
                </div>
              </div>
              <button
                type="button"
                aria-label="Cerrar carrito"
                onClick={() => setIsCartOpen(false)}
                className={`p-2 rounded-full transition-colors shrink-0 ${
                  isLightTheme
                    ? 'bg-zinc-100 hover:bg-zinc-200 text-zinc-600'
                    : 'bg-neutral-800 hover:bg-neutral-700 text-neutral-300'
                }`}
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Clean delivery/pickup/table summary banner */}
            <div
              className={`px-4 sm:px-5 py-2.5 border-b shrink-0 flex items-center justify-between gap-2 text-xs ${
                isLightTheme
                  ? 'bg-zinc-50/90 border-zinc-200 text-zinc-700'
                  : 'bg-neutral-950/60 border-neutral-800 text-neutral-300'
              }`}
            >
              <div className="flex items-center gap-2.5 min-w-0">
                <div
                  className={`w-7 h-7 rounded-xl flex items-center justify-center shrink-0 ${
                    qrTableContext
                      ? 'bg-amber-500/15 text-amber-500'
                      : 'bg-rose-500/10 text-rose-500'
                  }`}
                >
                  {qrTableContext ? (
                    <UtensilsCrossed className="w-3.5 h-3.5" />
                  ) : deliveryType === 'delivery' ? (
                    <Bike className="w-3.5 h-3.5" />
                  ) : (
                    <Store className="w-3.5 h-3.5" />
                  )}
                </div>
                <div className="min-w-0 leading-tight">
                  <span className="font-extrabold block truncate">
                    {qrTableContext
                      ? `Consumo en Mesa (${qrTableContext.tableName})`
                      : deliveryType === 'delivery'
                      ? 'Envío a domicilio'
                      : 'Retiro en local'}
                  </span>
                  <span
                    className={`text-[11px] block truncate ${
                      isLightTheme ? 'text-zinc-500' : 'text-neutral-400'
                    }`}
                  >
                    {activeTenant.name.replace('Gastro - ', '')}
                  </span>
                </div>
              </div>
              {!qrTableContext && (
                <button
                  type="button"
                  onClick={() => {
                    setIsCartOpen(false);
                    setIsLocationModalOpen(true);
                  }}
                  className={`px-3 py-1.5 rounded-xl border text-[11px] font-bold transition-colors shrink-0 whitespace-nowrap ${
                    isLightTheme
                      ? 'bg-white border-zinc-200 text-zinc-700 hover:border-zinc-300 hover:text-zinc-950'
                      : 'bg-neutral-900 border-neutral-700 text-neutral-200 hover:border-neutral-600'
                  }`}
                >
                  Cambiar
                </button>
              )}
            </div>

            <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-3.5 custom-scrollbar">
              {cartItems.length === 0 ? (
                <div className="py-8 flex flex-col items-center justify-center text-center space-y-5">
                  <div className="flex flex-col items-center">
                    <div
                      className={`w-20 h-20 rounded-3xl flex items-center justify-center mb-4 border shadow-xs ${
                        isLightTheme
                          ? 'bg-white border-zinc-200/80 text-zinc-400'
                          : 'bg-neutral-950 border-neutral-800 text-neutral-500'
                      }`}
                    >
                      <ShoppingBag className="w-9 h-9" style={{ color: accentColor }} />
                    </div>
                    <p
                      className={`font-black text-lg tracking-tight ${
                        isLightTheme ? 'text-zinc-900' : 'text-white'
                      }`}
                    >
                      Tu bolsa está vacía
                    </p>
                    <p
                      className={`text-xs mt-1.5 max-w-[260px] leading-relaxed ${
                        isLightTheme ? 'text-zinc-500' : 'text-neutral-400'
                      }`}
                    >
                      Elige una pizza artesanal, arma tu mitad y mitad o suma un combo promocional.
                    </p>
                    <button
                      type="button"
                      onClick={() => {
                        setIsCartOpen(false);
                        navigateToCategory('todos');
                      }}
                      data-no-doodle="true"
                      data-auto-contrast={autoButtonContrast ? 'true' : 'false'}
                      className="store-btn-solid mt-4 px-5 py-2.5 rounded-xl text-xs font-black shadow-sm hover:opacity-95 active:scale-[0.98] transition-all inline-flex items-center gap-2 whitespace-nowrap"
                    >
                      <span>Explorar la carta</span>
                      <ArrowRight className="w-3.5 h-3.5" />
                    </button>
                  </div>

                  {upsellSuggestions.length > 0 && (
                    <div
                      className={`w-full pt-5 border-t text-left space-y-2.5 ${
                        isLightTheme ? 'border-zinc-200/80' : 'border-neutral-800'
                      }`}
                    >
                      <span
                        className={`text-[11px] font-black uppercase tracking-wider flex items-center gap-1.5 ${
                          isLightTheme ? 'text-zinc-500' : 'text-neutral-400'
                        }`}
                      >
                        <Sparkles className="w-3.5 h-3.5" style={{ color: accentColor }} />
                        <span>Para empezar en 1 toque</span>
                      </span>
                      <div className="space-y-2">
                        {upsellSuggestions.slice(0, 3).map(sug => {
                          const sugPrice = resolveProductDisplayPrice(sug, activeTenant.id);
                          return (
                            <div
                              key={sug.id}
                              className={`p-2.5 rounded-2xl border flex items-center justify-between gap-2.5 shadow-xs ${
                                isLightTheme
                                  ? 'bg-white border-zinc-200/90 text-zinc-900'
                                  : 'bg-neutral-950 border-neutral-800 text-white'
                              }`}
                            >
                              <div className="flex items-center gap-2.5 min-w-0">
                                <img
                                  src={sug.imageUrl}
                                  alt={sug.name}
                                  className="w-11 h-11 rounded-xl object-cover shrink-0 bg-neutral-900 ring-1 ring-black/5"
                                />
                                <div className="min-w-0">
                                  <span className="text-xs font-bold block truncate">{sug.name}</span>
                                  <span
                                    className="text-[11px] font-black block"
                                    style={{ color: accentColor }}
                                  >
                                    S/ {sugPrice.toFixed(2)}
                                  </span>
                                </div>
                              </div>
                              <button
                                type="button"
                                onClick={() => handleQuickAddUpsell(sug)}
                                data-no-doodle="true"
                                data-auto-contrast={autoButtonContrast ? 'true' : 'false'}
                                className="store-btn-solid px-3 py-1.5 rounded-xl text-[11px] font-black inline-flex items-center gap-1 active:scale-95 transition-all whitespace-nowrap shrink-0"
                              >
                                <Plus className="w-3.5 h-3.5" />
                                <span>Sumar</span>
                              </button>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  )}
                </div>
              ) : (
                cartItems.map(item => (
                  <div
                    key={item.itemId}
                    className={`p-3.5 rounded-3xl border space-y-2.5 shadow-xs ${
                      isLightTheme
                        ? 'bg-white border-zinc-200/90 text-zinc-900'
                        : 'bg-neutral-950 border-neutral-800 text-white'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex items-start gap-3 min-w-0 flex-1">
                        <img
                          src={item.productImage}
                          alt={item.productName}
                          className="w-16 h-16 rounded-2xl object-cover shrink-0 bg-neutral-900 ring-1 ring-black/5"
                        />
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-2 flex-wrap">
                            <h4
                              className={`font-bold text-sm leading-snug ${
                                isLightTheme ? 'text-zinc-900' : 'text-white'
                              }`}
                            >
                              {item.productName}
                            </h4>
                            {item.size && (
                              <span
                                className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${
                                  isLightTheme
                                    ? 'bg-zinc-100 text-zinc-700'
                                    : 'bg-neutral-800 text-neutral-200'
                                }`}
                              >
                                {item.size.name}
                              </span>
                            )}
                          </div>

                          {/* 🍕 Badge Half and Half Breakdown */}
                          {item.halfAndHalf && (
                            <div className="mt-1 text-[11px] font-bold text-amber-500 flex items-center gap-1.5 flex-wrap">
                              <span>
                                🍕 1/2 {item.halfAndHalf.firstHalfName} + 1/2{' '}
                                {item.halfAndHalf.secondHalfName}
                              </span>
                            </div>
                          )}

                          {/* Sub-opciones, incluidos y adicionales compactos */}
                          <OrderItemBreakdown
                            subOptions={item.subOptions}
                            extras={item.extras}
                            variant={isLightTheme ? 'compact' : 'dark'}
                            className="mt-1.5"
                          />

                          {/* Notas o indicaciones especiales */}
                          {item.notes && (
                            <div
                              className={`mt-1.5 text-[11px] leading-snug flex items-start gap-1.5 p-2 rounded-xl border italic ${
                                isLightTheme
                                  ? 'bg-zinc-50 border-zinc-200 text-zinc-600'
                                  : 'bg-neutral-900 border-neutral-800 text-neutral-400'
                              }`}
                            >
                              <span className="not-italic shrink-0">📝</span>
                              <span className="break-words">{item.notes}</span>
                            </div>
                          )}
                        </div>
                      </div>

                      <button
                        type="button"
                        aria-label={`Eliminar ${item.productName} del carrito`}
                        onClick={() => removeFromCart(item.itemId)}
                        className={`p-1.5 rounded-xl transition-colors ${
                          isLightTheme
                            ? 'text-zinc-400 hover:text-rose-600 hover:bg-rose-50'
                            : 'text-neutral-500 hover:text-rose-400'
                        }`}
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>

                    <div
                      className={`flex items-center justify-between pt-2 border-t ${
                        isLightTheme ? 'border-zinc-100' : 'border-neutral-800'
                      }`}
                    >
                      <div
                        className={`inline-flex items-center gap-1 p-0.5 rounded-full border ${
                          isLightTheme
                            ? 'border-zinc-200 bg-zinc-100/90'
                            : 'border-neutral-800 bg-neutral-900'
                        }`}
                      >
                        <button
                          type="button"
                          aria-label="Disminuir cantidad"
                          onClick={() => updateCartItemQty(item.itemId, -1)}
                          className={`w-7 h-7 rounded-full flex items-center justify-center text-xs font-black transition-colors ${
                            isLightTheme
                              ? 'bg-white text-zinc-800 hover:bg-zinc-200 shadow-2xs'
                              : 'bg-neutral-800 text-neutral-200 hover:bg-neutral-700'
                          }`}
                        >
                          -
                        </button>
                        <span
                          className={`text-xs font-black min-w-6 text-center tabular-nums ${
                            isLightTheme ? 'text-zinc-900' : 'text-white'
                          }`}
                        >
                          {item.quantity}
                        </span>
                        <button
                          type="button"
                          aria-label="Aumentar cantidad"
                          onClick={() => updateCartItemQty(item.itemId, 1)}
                          className={`w-7 h-7 rounded-full flex items-center justify-center text-xs font-black transition-colors ${
                            isLightTheme
                              ? 'bg-white text-zinc-800 hover:bg-zinc-200 shadow-2xs'
                              : 'bg-neutral-800 text-neutral-200 hover:bg-neutral-700'
                          }`}
                        >
                          +
                        </button>
                      </div>

                      <div className="text-right">
                        {item.quantity > 1 && (
                          <span className="text-[10px] font-semibold text-zinc-400 block -mb-0.5">
                            S/ {item.unitPrice.toFixed(2)} c/u
                          </span>
                        )}
                        <span className="font-black text-sm" style={{ color: accentColor }}>
                          S/ {item.totalPrice.toFixed(2)}
                        </span>
                      </div>
                    </div>
                  </div>
                ))
              )}

              {/* VENTA SUGERIDA (1-TAP UPSELLING COMPLEMENTOS) */}
              {cartItems.length > 0 && upsellSuggestions.length > 0 && (
                <div className="pt-2 space-y-2">
                  <span
                    className={`text-[11px] font-black uppercase tracking-wider flex items-center gap-1.5 ${
                      isLightTheme ? 'text-zinc-500' : 'text-neutral-400'
                    }`}
                  >
                    <Sparkles className="w-3.5 h-3.5" style={{ color: accentColor }} />
                    <span>Completa tu pedido en 1 toque</span>
                  </span>
                  <div className="grid grid-cols-1 gap-2">
                    {upsellSuggestions.map(sug => {
                      const sugPrice = resolveProductDisplayPrice(sug, activeTenant.id);
                      return (
                        <div
                          key={sug.id}
                          className={`p-2.5 rounded-2xl border flex items-center justify-between gap-2.5 shadow-xs ${
                            isLightTheme
                              ? 'bg-white border-zinc-200/90 text-zinc-900'
                              : 'bg-neutral-950 border-neutral-800 text-white'
                          }`}
                        >
                          <div className="flex items-center gap-2.5 min-w-0">
                            <img
                              src={sug.imageUrl}
                              alt={sug.name}
                              className="w-10 h-10 rounded-xl object-cover shrink-0 bg-neutral-900"
                            />
                            <div className="min-w-0">
                              <span
                                className={`text-xs font-bold block truncate ${
                                  isLightTheme ? 'text-zinc-900' : 'text-white'
                                }`}
                              >
                                {sug.name}
                              </span>
                              <span
                                className="text-[11px] font-black block"
                                style={{ color: accentColor }}
                              >
                                + S/ {sugPrice.toFixed(2)}
                              </span>
                            </div>
                          </div>
                          <button
                            type="button"
                            onClick={() => handleQuickAddUpsell(sug)}
                            data-no-doodle="true"
                            data-auto-contrast={autoButtonContrast ? 'true' : 'false'}
                            className={`px-3 py-1.5 rounded-xl text-[11px] font-black inline-flex items-center gap-1 active:scale-95 transition-all whitespace-nowrap shrink-0 shadow-xs ${
                              recentUpsellIds[sug.id]
                                ? 'bg-emerald-600 text-white'
                                : 'store-btn-solid'
                            }`}
                          >
                            {recentUpsellIds[sug.id] ? (
                              <>
                                <Check className="w-3.5 h-3.5" />
                                <span>Agregado</span>
                              </>
                            ) : (
                              <>
                                <Plus className="w-3.5 h-3.5" />
                                <span>Sumar</span>
                              </>
                            )}
                          </button>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* CUPÓN PROMOCIONAL & CANJE DE TARJETA DE PUNTOS */}
              {cartItems.length > 0 && (
                <div
                  className={`p-4 rounded-3xl border space-y-3 shadow-xs ${
                    isLightTheme
                      ? 'bg-white border-zinc-200/90 text-zinc-900'
                      : 'bg-neutral-950 border-neutral-800 text-white'
                  }`}
                >
                  <div>
                    <span
                      className={`text-[11px] font-black uppercase tracking-wider flex items-center gap-1.5 mb-1.5 ${
                        isLightTheme ? 'text-zinc-600' : 'text-neutral-300'
                      }`}
                    >
                      <Ticket className="w-3.5 h-3.5" style={{ color: accentColor }} />
                      <span>Cupón de Beneficio</span>
                    </span>
                    <div className="flex items-center gap-2">
                      <input
                        type="text"
                        placeholder="Ej: GASTRO15"
                        value={couponInput}
                        onChange={e => {
                          setCouponInput(e.target.value.toUpperCase());
                          setCouponError(null);
                        }}
                        className={`flex-1 px-3 py-2 rounded-xl border text-xs font-mono font-bold uppercase focus:outline-none focus:border-amber-500 ${
                          isLightTheme
                            ? 'bg-zinc-50 border-zinc-200 text-zinc-900 placeholder-zinc-400'
                            : 'bg-neutral-900 border-neutral-800 text-white placeholder-neutral-500'
                        }`}
                      />
                      {appliedCouponCode ? (
                        <button
                          type="button"
                          onClick={() => {
                            setAppliedCouponCode(null);
                            setCouponInput('');
                          }}
                          className="px-3 py-2 rounded-xl bg-rose-500/20 text-rose-600 dark:text-rose-300 text-xs font-black whitespace-nowrap shrink-0"
                        >
                          Quitar
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={handleApplyCouponCode}
                          data-no-doodle="true"
                          data-auto-contrast={autoButtonContrast ? 'true' : 'false'}
                          className="store-btn-solid px-3.5 py-2 rounded-xl text-xs font-black whitespace-nowrap shrink-0 shadow-xs"
                        >
                          Aplicar
                        </button>
                      )}
                    </div>
                    {couponError && (
                      <p className="text-[11px] text-rose-500 font-semibold mt-1">{couponError}</p>
                    )}
                    {activeCouponEval?.coupon && (
                      <p className="text-[11px] text-emerald-600 dark:text-emerald-400 font-bold mt-1">
                        ✓ {activeCouponEval.coupon.code}: -S/{' '}
                        {activeCouponEval.discountAmount.toFixed(2)}
                      </p>
                    )}
                  </div>

                  {/* Buscador Rápido de Cuenta para Sumar Puntos (Modo QR Mesa) */}
                  {qrTableContext && !currentCustomer && (
                    <div
                      className={`pt-2.5 border-t space-y-2 ${
                        isLightTheme ? 'border-zinc-200' : 'border-neutral-800'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span
                          className={`text-[11px] font-black uppercase tracking-wider flex items-center gap-1.5 ${
                            isLightTheme ? 'text-zinc-600' : 'text-neutral-300'
                          }`}
                        >
                          <Sparkles className="w-3.5 h-3.5 text-amber-500" />
                          <span>Acumular Puntos en Cuenta</span>
                        </span>
                        {selectedCartPointsAccount && (
                          <button
                            type="button"
                            onClick={() => {
                              setSelectedCartPointsAccountId(null);
                              setCartPointsLookupQuery('');
                            }}
                            className="text-[11px] font-bold text-rose-600 dark:text-rose-400 hover:underline whitespace-nowrap shrink-0"
                          >
                            Quitar
                          </button>
                        )}
                      </div>

                      {selectedCartPointsAccount ? (
                        <div className="p-2.5 rounded-xl border border-emerald-300 dark:border-emerald-700/60 bg-emerald-50/70 dark:bg-emerald-950/25 flex items-center justify-between gap-2 text-xs">
                          <span className="truncate font-bold text-emerald-800 dark:text-emerald-300">
                            ✓ {maskCartCustomerLabel(selectedCartPointsAccount.fullName, selectedCartPointsAccount.phone)}
                          </span>
                          <span className="font-black text-emerald-700 dark:text-emerald-400 whitespace-nowrap shrink-0">
                            ⭐ {selectedCartPointsAccount.points || 0} pts
                          </span>
                        </div>
                      ) : (
                        <div className="space-y-1.5">
                          <div className="relative">
                            <Search className="w-3.5 h-3.5 absolute left-3 top-2.5 text-zinc-400" />
                            <input
                              type="text"
                              value={cartPointsLookupQuery}
                              onChange={e => setCartPointsLookupQuery(e.target.value)}
                              placeholder="Nombre, DNI o Celular (opcional)"
                              className={`w-full pl-8 pr-3 py-2 rounded-xl border text-xs focus:outline-none focus:border-amber-500 ${
                                isLightTheme
                                  ? 'bg-zinc-50 border-zinc-200 text-zinc-900 placeholder-zinc-400'
                                  : 'bg-neutral-900 border-neutral-800 text-white placeholder-neutral-500'
                              }`}
                            />
                          </div>
                          {cartPointsLookupQuery.trim().length >= 3 && (
                            <div className="space-y-1 max-h-32 overflow-y-auto">
                              {cartPointsMatches.length > 0 ? (
                                cartPointsMatches.map(acc => (
                                  <button
                                    key={acc.id}
                                    type="button"
                                    onClick={() => setSelectedCartPointsAccountId(acc.id)}
                                    className={`w-full p-2 rounded-xl border text-left flex items-center justify-between gap-2 transition-colors ${
                                      isLightTheme
                                        ? 'bg-zinc-50 hover:bg-amber-50 border-zinc-200 hover:border-amber-300'
                                        : 'bg-neutral-900 hover:bg-amber-950/30 border-neutral-800 hover:border-amber-700'
                                    }`}
                                  >
                                    <span className="text-xs font-bold truncate">
                                      {maskCartCustomerLabel(acc.fullName, acc.phone)}
                                    </span>
                                    <span className="text-[11px] font-black text-amber-600 dark:text-amber-400 whitespace-nowrap shrink-0">
                                      ⭐ {acc.points || 0}
                                    </span>
                                  </button>
                                ))
                              ) : (
                                <p className="text-[11px] text-zinc-500 dark:text-zinc-400 px-1">
                                  Sin coincidencias. Puedes continuar sin cuenta.
                                </p>
                              )}
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  )}

                  {/* Canjear Premios de la Tarjeta de Puntos */}
                  {currentCustomer && pointsConfig.enabled && pointsConfig.status !== 'paused' && (
                    <div
                      className={`pt-2.5 border-t space-y-1.5 ${
                        isLightTheme ? 'border-zinc-200' : 'border-neutral-800'
                      }`}
                    >
                      <div className="flex items-center justify-between text-[11px]">
                        <span
                          className={`font-black flex items-center gap-1 ${
                            isLightTheme ? 'text-zinc-700' : 'text-neutral-300'
                          }`}
                        >
                          <Gift className="w-3.5 h-3.5" style={{ color: accentColor }} />
                          <span>Tu Tarjeta: {currentCustomer.points || 0} pts</span>
                        </span>
                        <span
                          className={isLightTheme ? 'text-zinc-500' : 'text-neutral-400'}
                        >
                          +{pointsConfig.pointsPerPurchase} pto con esta compra
                        </span>
                      </div>
                      {rewards.some(
                        r => r.isActive && (currentCustomer.points || 0) >= r.pointsCost
                      ) ? (
                        <select
                          aria-label="Canjear premio con puntos"
                          value={selectedRewardId || ''}
                          onChange={e => setSelectedRewardId(e.target.value || null)}
                          className={`w-full px-3 py-2 rounded-xl border text-xs font-bold ${
                            isLightTheme
                              ? 'bg-zinc-50 border-zinc-200 text-zinc-900'
                              : 'bg-neutral-900 border-neutral-800 text-white'
                          }`}
                        >
                          <option value="">No canjear puntos en esta compra</option>
                          {rewards
                            .filter(
                              r => r.isActive && (currentCustomer.points || 0) >= r.pointsCost
                            )
                            .map(r => (
                              <option key={r.id} value={r.id}>
                                {r.badgeIcon} Canjear {r.title} ({r.pointsCost} pts)
                              </option>
                            ))}
                        </select>
                      ) : (
                        <p
                          className={`text-[11px] ${
                            isLightTheme ? 'text-zinc-400' : 'text-neutral-500'
                          }`}
                        >
                          Sigue sumando puntos para desbloquear tu próximo premio gratis.
                        </p>
                      )}
                    </div>
                  )}
                </div>
              )}
            </div>

            {cartItems.length > 0 && (
              <div
                className={`p-4 sm:p-5 border-t safe-bottom-bar space-y-3 ${
                  isLightTheme ? 'bg-white border-zinc-200' : 'bg-neutral-950 border-neutral-800'
                }`}
              >
                {deliveryType === 'delivery' && dynamicDelivery.isOutOfRange && (
                  <div className="p-2.5 rounded-xl bg-amber-500/15 border border-amber-500/30 text-[11px] text-amber-700 dark:text-amber-200 flex items-center justify-between gap-2">
                    <span className="flex items-center gap-1.5 font-bold">
                      <AlertTriangle className="w-4 h-4 text-amber-500 shrink-0" />
                      <span>{dynamicDelivery.matchedBracketLabel}</span>
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        setIsCartOpen(false);
                        setIsLocationModalOpen(true);
                      }}
                      className="underline font-black text-amber-600 dark:text-amber-300 whitespace-nowrap shrink-0"
                    >
                      Cambiar sede
                    </button>
                  </div>
                )}

                <div className="space-y-1.5 text-xs">
                  <div
                    className={`flex justify-between ${
                      isLightTheme ? 'text-zinc-500' : 'text-neutral-400'
                    }`}
                  >
                    <span>Subtotal</span>
                    <span>S/ {cartSubtotal.toFixed(2)}</span>
                  </div>
                  {totalDiscountSoles > 0 && (
                    <div className="flex justify-between text-emerald-600 dark:text-emerald-400 font-bold">
                      <span>Beneficios / Descuento</span>
                      <span>- S/ {totalDiscountSoles.toFixed(2)}</span>
                    </div>
                  )}
                  {deliveryType === 'delivery' && (
                    <div
                      className={`flex justify-between ${
                        isLightTheme ? 'text-zinc-500' : 'text-neutral-400'
                      }`}
                    >
                      <span className="truncate pr-2">
                        Delivery ({dynamicDelivery.matchedBracketLabel})
                      </span>
                      <span className="whitespace-nowrap shrink-0">
                        {resolvedDeliveryFee === 0
                          ? 'GRATIS'
                          : `S/ ${resolvedDeliveryFee.toFixed(2)}`}
                      </span>
                    </div>
                  )}
                  <div
                    className={`flex justify-between text-base font-black pt-1.5 border-t ${
                      isLightTheme ? 'text-zinc-900 border-zinc-200' : 'text-white border-neutral-800'
                    }`}
                  >
                    <span>Total Estimado</span>
                    <span style={{ color: accentColor }}>
                      S/ {resolvedPayableTotal.toFixed(2)}
                    </span>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => {
                    if (!currentCustomer && !qrTableContext) {
                      dispatchToast(
                        'Registro Requerido',
                        'Para realizar tu pedido, por favor crea tu cuenta o inicia sesión.',
                        'warning'
                      );
                      setIsCartOpen(false);
                      setIsProfileOpen(true);
                      return;
                    }
                    setIsCartOpen(false);
                    setIsCheckoutPageOpen(true);
                    window.scrollTo({ top: 0, behavior: 'smooth' });
                  }}
                  data-no-doodle="true"
                  data-auto-contrast={autoButtonContrast ? 'true' : 'false'}
                  className="store-btn-solid w-full whitespace-nowrap shrink-0 py-3.5 px-5 rounded-2xl font-black text-sm sm:text-base shadow-md active:scale-[0.98] transition-transform flex items-center justify-between"
                >
                  <span>Continuar al Checkout</span>
                  <span className="inline-flex items-center gap-1.5">
                    <span>S/ {resolvedPayableTotal.toFixed(2)}</span>
                    <ArrowRight className="w-4 h-4" />
                  </span>
                </button>
              </div>
            )}
          </div>
        )}
      </dialog>

      {/* =====================================================================
          3. RESPONSIVE CHECKOUT DRAWER (Off-Canvas on PC, Bottom-Sheet on Mobile)
          ===================================================================== */}
      <dialog
        ref={checkoutDialogRef}
        aria-labelledby={checkoutTitleId}
        onClose={e => {
          e.currentTarget.returnValue = '';
          setIsCheckoutModalOpen(false);
        }}
        onClick={e => {
          if (e.target === e.currentTarget) e.currentTarget.close('backdrop');
        }}
        className="store-responsive-drawer backdrop:bg-black/60 backdrop:backdrop-blur-xs"
      >
        {isCheckoutModalOpen && (
          <div
            style={checkoutSheetStyle}
            className={`rounded-t-3xl md:rounded-none border-t md:border-t-0 md:border-l shadow-2xl overflow-hidden flex flex-col max-h-[92dvh] md:h-full md:max-h-none transition-[colors,transform] duration-200 ${
              isLightTheme
                ? 'bg-zinc-50 border-zinc-200 text-zinc-900'
                : 'bg-neutral-900 border-neutral-800 text-neutral-100'
            }`}
          >
            <div
              {...checkoutSwipeProps}
              className="pt-3 pb-1 flex justify-center md:hidden touch-pan-x cursor-grab active:cursor-grabbing"
            >
              <div
                className={`w-11 h-1.5 rounded-full ${
                  isLightTheme ? 'bg-zinc-300' : 'bg-neutral-700'
                }`}
              />
            </div>

            <div
              {...checkoutSwipeProps}
              className={`px-5 py-3.5 border-b flex items-center justify-between shrink-0 ${
                isLightTheme ? 'bg-white border-zinc-200' : 'bg-neutral-900 border-neutral-800'
              }`}
            >
              <div className="flex items-center gap-2">
                <Flame className="w-5 h-5" style={{ color: accentColor }} />
                <h3
                  id={checkoutTitleId}
                  className={`font-black text-base ${isLightTheme ? 'text-zinc-900' : 'text-white'}`}
                >
                  Confirmar Pedido
                </h3>
              </div>
              <button
                type="button"
                aria-label="Cerrar checkout"
                onClick={() => setIsCheckoutModalOpen(false)}
                className={`p-2 rounded-full transition-colors ${
                  isLightTheme
                    ? 'bg-zinc-100 hover:bg-zinc-200 text-zinc-600'
                    : 'bg-neutral-800 hover:bg-neutral-700 text-neutral-300'
                }`}
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form
              onSubmit={handleCheckoutSubmit}
              onKeyDown={e => {
                // Enter confirms the order from anywhere in the checkout (checkboxes, chips, empty areas),
                // except multi-line fields and buttons that handle Enter natively.
                if (e.key !== 'Enter' || e.nativeEvent.isComposing) return;
                const t = e.target as HTMLElement;
                const tag = t.tagName;
                if (tag === 'TEXTAREA' || tag === 'BUTTON' || tag === 'A' || tag === 'SELECT') return;
                if (tag === 'INPUT' && (t as HTMLInputElement).type !== 'checkbox' && (t as HTMLInputElement).type !== 'radio') {
                  return; // native implicit submission already handles text inputs
                }
                e.preventDefault();
                e.currentTarget.requestSubmit();
              }}
              className="flex-1 p-5 space-y-4 overflow-y-auto custom-scrollbar safe-bottom-bar"
            >
              {/* Preselected Branch & Order Type Summary Card */}
              <div
                className={`p-3.5 rounded-2xl border flex items-center justify-between gap-3 ${
                  isLightTheme
                    ? 'bg-zinc-100/90 border-zinc-200'
                    : 'bg-neutral-950 border-neutral-800'
                }`}
              >
                <div className="space-y-0.5 min-w-0">
                  <span
                    className={`block text-[10px] font-black uppercase tracking-wider ${
                      isLightTheme ? 'text-emerald-600' : 'text-emerald-400'
                    }`}
                  >
                    Configuración Preseleccionada
                  </span>
                  <span
                    className={`block text-xs sm:text-sm font-black truncate ${
                      isLightTheme ? 'text-zinc-900' : 'text-white'
                    }`}
                  >
                    {deliveryType === 'delivery'
                      ? '🛵 Delivery a Domicilio'
                      : '🛍️ Para Llevar (Recojo en Tienda)'}{' '}
                    — {activeTenant.name.replace('Gastro - ', '')}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setIsCheckoutModalOpen(false);
                    setIsBranchSheetOpen(true);
                  }}
                  className={`text-xs font-bold px-3 py-1.5 rounded-xl whitespace-nowrap shrink-0 transition-colors ${
                    isLightTheme
                      ? 'bg-zinc-200 hover:bg-zinc-300 text-zinc-800'
                      : 'bg-neutral-800 hover:bg-neutral-700 text-white'
                  }`}
                >
                  Cambiar
                </button>
              </div>

              {/* Quick Switcher if user wants to adjust right here */}
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setDeliveryType('delivery')}
                  data-auto-contrast={
                    deliveryType === 'delivery' && autoButtonContrast ? 'true' : 'false'
                  }
                  className={`p-3 rounded-2xl border text-center text-xs font-black transition-all whitespace-nowrap shrink-0 ${
                    deliveryType === 'delivery'
                      ? 'store-btn-solid border-transparent'
                      : isLightTheme
                      ? 'border-zinc-200 bg-white text-zinc-700 hover:bg-zinc-50'
                      : 'border-neutral-800 bg-neutral-950 text-neutral-400 hover:text-white'
                  }`}
                >
                  🛵 Delivery
                </button>
                <button
                  type="button"
                  onClick={() => setDeliveryType('pickup')}
                  data-auto-contrast={
                    deliveryType === 'pickup' && autoButtonContrast ? 'true' : 'false'
                  }
                  className={`p-3 rounded-2xl border text-center text-xs font-black transition-all whitespace-nowrap shrink-0 ${
                    deliveryType === 'pickup'
                      ? 'store-btn-solid border-transparent'
                      : isLightTheme
                      ? 'border-zinc-200 bg-white text-zinc-700 hover:bg-zinc-50'
                      : 'border-neutral-800 bg-neutral-950 text-neutral-400 hover:text-white'
                  }`}
                >
                  🛍️ Para Llevar
                </button>
              </div>

              <div className="space-y-3">
                <div>
                  <label
                    htmlFor="chk-branch-select"
                    className={`text-xs font-bold block mb-1 ${
                      isLightTheme ? 'text-zinc-700' : 'text-neutral-300'
                    }`}
                  >
                    Sucursal de Despacho
                  </label>
                  <select
                    id="chk-branch-select"
                    value={activeTenant.id}
                    onChange={e => switchTenant(e.target.value)}
                    className={`w-full px-3.5 py-2.5 border rounded-2xl text-xs sm:text-sm font-semibold focus:outline-none focus:border-amber-500 ${
                      isLightTheme
                        ? 'bg-white border-zinc-200 text-zinc-900'
                        : 'bg-neutral-950 border-neutral-800 text-white'
                    }`}
                  >
                    {branchesWithDistance.map(({ tenant, distanceKm }) => (
                      <option
                        key={tenant.id}
                        value={tenant.id}
                        disabled={tenant.status === 'closed'}
                      >
                        {tenant.name}
                        {distanceKm !== null ? ` (${distanceKm.toFixed(1)} km)` : ''}
                        {tenant.status === 'closed' ? ' - Cerrado' : ''}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label
                    htmlFor="chk-name"
                    className={`text-xs font-bold block mb-1 ${
                      isLightTheme ? 'text-zinc-700' : 'text-neutral-300'
                    }`}
                  >
                    Nombre Completo *
                  </label>
                  <div className="relative">
                    <User
                      className={`w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 ${
                        isLightTheme ? 'text-zinc-400' : 'text-neutral-500'
                      }`}
                    />
                    <input
                      id="chk-name"
                      type="text"
                      autoComplete="name"
                      required
                      value={customerName}
                      onChange={e => setCustomerName(e.target.value)}
                      placeholder="Ej: Daniel Ramos"
                      className={`w-full pl-10 pr-3.5 py-2.5 border rounded-2xl text-xs sm:text-sm focus:outline-none focus:border-amber-500 ${
                        isLightTheme
                          ? 'bg-white border-zinc-200 text-zinc-900 placeholder-zinc-400'
                          : 'bg-neutral-950 border-neutral-800 text-white placeholder-neutral-500'
                      }`}
                    />
                  </div>
                </div>

                <div>
                  <label
                    htmlFor="chk-phone"
                    className={`text-xs font-bold block mb-1 ${
                      isLightTheme ? 'text-zinc-700' : 'text-neutral-300'
                    }`}
                  >
                    Teléfono / WhatsApp *
                  </label>
                  <div className="relative">
                    <Phone
                      className={`w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 ${
                        isLightTheme ? 'text-zinc-400' : 'text-neutral-500'
                      }`}
                    />
                    <input
                      id="chk-phone"
                      type="tel"
                      inputMode="tel"
                      autoComplete="tel"
                      required
                      value={customerPhone}
                      onChange={e => setCustomerPhone(e.target.value)}
                      placeholder="+51 999 888 777"
                      className={`w-full pl-10 pr-3.5 py-2.5 border rounded-2xl text-xs sm:text-sm focus:outline-none focus:border-amber-500 ${
                        isLightTheme
                          ? 'bg-white border-zinc-200 text-zinc-900 placeholder-zinc-400'
                          : 'bg-neutral-950 border-neutral-800 text-white placeholder-neutral-500'
                      }`}
                    />
                  </div>
                </div>

                {deliveryType === 'delivery' && (
                  <div className="space-y-2">
                    {/* Quick Saved Addresses if Customer is Logged In */}
                    {currentCustomer && currentCustomer.addresses.length > 0 && (
                      <div className="flex items-center gap-1.5 overflow-x-auto pb-1 no-scrollbar">
                        {currentCustomer.addresses.map(addr => {
                          const isCurrentAddr = deliveryAddress === addr.streetAddress;
                          return (
                            <button
                              key={addr.id}
                              type="button"
                              onClick={() => {
                                setDeliveryAddress(addr.streetAddress);
                                setDeliveryReference(addr.reference || '');
                              }}
                              data-auto-contrast={
                                isCurrentAddr && autoButtonContrast ? 'true' : 'false'
                              }
                              className={`px-3 py-1.5 rounded-xl text-[11px] font-black border whitespace-nowrap shrink-0 transition-colors ${
                                isCurrentAddr
                                  ? 'store-btn-solid border-transparent'
                                  : isLightTheme
                                  ? 'border-zinc-200 bg-white text-zinc-700 hover:bg-zinc-50'
                                  : 'border-neutral-800 bg-neutral-950 text-neutral-300'
                              }`}
                            >
                              📍 {addr.label}
                            </button>
                          );
                        })}
                      </div>
                    )}

                    <div>
                      <div className="flex items-center justify-between mb-1">
                        <label
                          htmlFor="chk-address"
                          className={`text-xs font-bold ${
                            isLightTheme ? 'text-zinc-700' : 'text-neutral-300'
                          }`}
                        >
                          Dirección de Entrega *
                        </label>
                        <button
                          type="button"
                          onClick={() => requestRealtimeLocation(true)}
                          className="text-[11px] font-bold flex items-center gap-1 hover:underline"
                          style={{ color: accentColor }}
                        >
                          <LocateFixed className="w-3 h-3" />
                          <span>Usar GPS actual</span>
                        </button>
                      </div>
                      <div className="relative">
                        <MapPin
                          className={`w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 ${
                            isLightTheme ? 'text-zinc-400' : 'text-neutral-500'
                          }`}
                        />
                        <input
                          id="chk-address"
                          type="text"
                          autoComplete="street-address"
                          required
                          value={deliveryAddress}
                          onChange={e => setDeliveryAddress(e.target.value)}
                          placeholder="Calle, Número, Urbanización"
                          className={`w-full pl-10 pr-3.5 py-2.5 border rounded-2xl text-xs sm:text-sm focus:outline-none focus:border-amber-500 ${
                            isLightTheme
                              ? 'bg-white border-zinc-200 text-zinc-900 placeholder-zinc-400'
                              : 'bg-neutral-950 border-neutral-800 text-white placeholder-neutral-500'
                          }`}
                        />
                      </div>
                    </div>

                    <div>
                      <label
                        htmlFor="chk-ref"
                        className={`text-xs font-bold block mb-1 ${
                          isLightTheme ? 'text-zinc-700' : 'text-neutral-300'
                        }`}
                      >
                        Referencia (Opcional)
                      </label>
                      <input
                        id="chk-ref"
                        type="text"
                        value={deliveryReference}
                        onChange={e => setDeliveryReference(e.target.value)}
                        placeholder="Piso, puerta, edificio o referencia"
                        className={`w-full px-3.5 py-2 border rounded-2xl text-xs sm:text-sm focus:outline-none focus:border-amber-500 ${
                          isLightTheme
                            ? 'bg-white border-zinc-200 text-zinc-900 placeholder-zinc-400'
                            : 'bg-neutral-950 border-neutral-800 text-white placeholder-neutral-500'
                        }`}
                      />
                    </div>
                  </div>
                )}

                {/* Horario de Entrega: Inmediato vs Programado */}
                <div className="pt-1 space-y-2">
                  <span
                    className={`text-xs font-bold flex items-center gap-1.5 ${
                      isLightTheme ? 'text-zinc-700' : 'text-neutral-300'
                    }`}
                  >
                    <Clock className="w-3.5 h-3.5" style={{ color: accentColor }} />
                    <span>Horario de Entrega</span>
                  </span>
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => setScheduleMode('asap')}
                      data-auto-contrast={
                        scheduleMode === 'asap' && autoButtonContrast ? 'true' : 'false'
                      }
                      className={`p-2.5 rounded-2xl border text-center text-xs font-black transition-all whitespace-nowrap shrink-0 ${
                        scheduleMode === 'asap'
                          ? 'store-btn-solid border-transparent'
                          : isLightTheme
                          ? 'border-zinc-200 bg-white text-zinc-700 hover:bg-zinc-50'
                          : 'border-neutral-800 bg-neutral-950 text-neutral-400 hover:text-white'
                      }`}
                    >
                      ⚡ Lo antes posible
                    </button>
                    <button
                      type="button"
                      onClick={() => setScheduleMode('scheduled')}
                      data-auto-contrast={
                        scheduleMode === 'scheduled' && autoButtonContrast ? 'true' : 'false'
                      }
                      className={`p-2.5 rounded-2xl border text-center text-xs font-black transition-all whitespace-nowrap shrink-0 ${
                        scheduleMode === 'scheduled'
                          ? 'store-btn-solid border-transparent'
                          : isLightTheme
                          ? 'border-zinc-200 bg-white text-zinc-700 hover:bg-zinc-50'
                          : 'border-neutral-800 bg-neutral-950 text-neutral-400 hover:text-white'
                      }`}
                    >
                      🕒 Programar hora
                    </button>
                  </div>
                  {scheduleMode === 'scheduled' && (
                    <M3TimePicker
                      value={scheduledTime}
                      onChange={(val) => setScheduledTime(val)}
                      ariaLabel="Hora programada de entrega"
                      className={`w-full inline-flex items-center justify-between gap-2 px-3.5 py-2 border rounded-2xl text-xs sm:text-sm font-bold focus:outline-none focus:border-amber-500 ${
                        isLightTheme
                          ? 'bg-white border-zinc-200 text-zinc-900'
                          : 'bg-neutral-950 border-neutral-800 text-white'
                      }`}
                    />
                  )}
                </div>

                {/* Comprobante Electrónico SUNAT (Boleta Simple / DNI / Factura RUC) */}
                <div className="pt-1 space-y-2">
                  <span
                    className={`text-xs font-bold flex items-center gap-1.5 ${
                      isLightTheme ? 'text-zinc-700' : 'text-neutral-300'
                    }`}
                  >
                    <FileText className="w-3.5 h-3.5" style={{ color: accentColor }} />
                    <span>Comprobante Electrónico</span>
                  </span>
                  <div className="grid grid-cols-3 gap-1.5">
                    {(
                      [
                        { id: 'boleta_simple', label: 'Boleta Simple' },
                        { id: 'boleta_dni', label: 'Boleta DNI' },
                        { id: 'factura_ruc', label: 'Factura RUC' },
                      ] as const
                    ).map(opt => (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => setInvoiceType(opt.id)}
                        data-auto-contrast={
                          invoiceType === opt.id && autoButtonContrast ? 'true' : 'false'
                        }
                        className={`px-2 py-2 rounded-xl border text-[11px] font-black transition-all whitespace-nowrap shrink-0 ${
                          invoiceType === opt.id
                            ? 'store-btn-solid border-transparent'
                            : isLightTheme
                            ? 'border-zinc-200 bg-white text-zinc-700 hover:bg-zinc-50'
                            : 'border-neutral-800 bg-neutral-950 text-neutral-400 hover:text-white'
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>

                  {invoiceType === 'boleta_dni' && (
                    <input
                      type="text"
                      inputMode="numeric"
                      maxLength={8}
                      value={invoiceDocument}
                      onChange={e => setInvoiceDocument(e.target.value.replace(/\D/g, '').slice(0, 8))}
                      placeholder="Número de DNI (8 dígitos) *"
                      className={`w-full px-3.5 py-2 border rounded-2xl text-xs sm:text-sm focus:outline-none focus:border-amber-500 ${
                        isLightTheme
                          ? 'bg-white border-zinc-200 text-zinc-900 placeholder-zinc-400'
                          : 'bg-neutral-950 border-neutral-800 text-white placeholder-neutral-500'
                      }`}
                    />
                  )}

                  {invoiceType === 'factura_ruc' && (
                    <div className="space-y-2">
                      <input
                        type="text"
                        inputMode="numeric"
                        maxLength={11}
                        value={invoiceDocument}
                        onChange={e =>
                          setInvoiceDocument(e.target.value.replace(/\D/g, '').slice(0, 11))
                        }
                        placeholder="Número de RUC (11 dígitos) *"
                        className={`w-full px-3.5 py-2 border rounded-2xl text-xs sm:text-sm focus:outline-none focus:border-amber-500 ${
                          isLightTheme
                            ? 'bg-white border-zinc-200 text-zinc-900 placeholder-zinc-400'
                            : 'bg-neutral-950 border-neutral-800 text-white placeholder-neutral-500'
                        }`}
                      />
                      <input
                        type="text"
                        value={invoiceBusinessName}
                        onChange={e => setInvoiceBusinessName(e.target.value)}
                        placeholder="Razón Social de la Empresa *"
                        className={`w-full px-3.5 py-2 border rounded-2xl text-xs sm:text-sm focus:outline-none focus:border-amber-500 ${
                          isLightTheme
                            ? 'bg-white border-zinc-200 text-zinc-900 placeholder-zinc-400'
                            : 'bg-neutral-950 border-neutral-800 text-white placeholder-neutral-500'
                        }`}
                      />
                      <input
                        type="text"
                        value={invoiceFiscalAddress}
                        onChange={e => setInvoiceFiscalAddress(e.target.value)}
                        placeholder="Dirección Fiscal (Opcional)"
                        className={`w-full px-3.5 py-2 border rounded-2xl text-xs sm:text-sm focus:outline-none focus:border-amber-500 ${
                          isLightTheme
                            ? 'bg-white border-zinc-200 text-zinc-900 placeholder-zinc-400'
                            : 'bg-neutral-950 border-neutral-800 text-white placeholder-neutral-500'
                        }`}
                      />
                    </div>
                  )}
                </div>
              </div>

              <div className="space-y-2.5">
                <span
                  className={`text-xs font-bold block ${
                    isLightTheme ? 'text-zinc-700' : 'text-neutral-300'
                  }`}
                >
                  Método de Pago
                </span>

                {/* Pasarela Oficial Culqi Checkout v4 (Tarjetas + Yape en línea) */}
                {culqiEnabled && (
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedRecurringId(null);
                      setPaymentMethod('culqi');
                    }}
                    style={
                      !selectedRecurringId && paymentMethod === 'culqi'
                        ? { borderColor: buttonColor }
                        : undefined
                    }
                    className={`w-full p-3.5 rounded-2xl border-2 text-left flex items-center justify-between gap-3 transition-all ${
                      !selectedRecurringId && paymentMethod === 'culqi'
                        ? isLightTheme
                          ? 'bg-zinc-100 text-zinc-950 shadow-sm'
                          : 'bg-neutral-800/90 text-white'
                        : isLightTheme
                        ? 'border-zinc-200 bg-white text-zinc-800 hover:border-zinc-300'
                        : 'border-neutral-800 bg-neutral-950 text-neutral-300 hover:border-neutral-700'
                    }`}
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <div
                        data-auto-contrast={autoButtonContrast ? 'true' : 'false'}
                        className="store-btn-solid w-9 h-9 rounded-xl flex items-center justify-center shrink-0 font-black text-xs"
                      >
                        <CreditCard className="w-4 h-4" />
                      </div>
                      <div className="min-w-0">
                        <span
                          className={`text-xs sm:text-sm font-black block truncate ${
                            isLightTheme ? 'text-zinc-900' : 'text-white'
                          }`}
                        >
                          Pasarela Culqi (Tarjeta o Yape)
                        </span>
                        <span
                          className={`text-[11px] block truncate ${
                            isLightTheme ? 'text-zinc-500' : 'text-neutral-400'
                          }`}
                        >
                          Pago seguro inmediato con Visa, Mastercard o Yape OTP
                        </span>
                      </div>
                    </div>
                    <span
                      className={`px-2 py-0.5 rounded-full text-[10px] font-black uppercase whitespace-nowrap shrink-0 ${
                        isLightTheme
                          ? 'bg-emerald-100 text-emerald-700'
                          : 'bg-emerald-500/20 text-emerald-300'
                      }`}
                    >
                      Online
                    </span>
                  </button>
                )}

                {/* Saved Cards (One-Click) for Logged-in Customer */}
                {currentCustomer && currentCustomer.paymentMethods.some(pm => pm.type === 'tarjeta') && (
                  <div className="space-y-1.5">
                    {currentCustomer.paymentMethods
                      .filter(pm => pm.type === 'tarjeta')
                      .map(pm => {
                        const active = selectedRecurringId === pm.id;
                        return (
                          <button
                            key={pm.id}
                            type="button"
                            onClick={() => {
                              setSelectedRecurringId(pm.id);
                              setPaymentMethod('tarjeta');
                            }}
                            style={active ? { borderColor: buttonColor } : undefined}
                            className={`w-full p-3 rounded-2xl border-2 text-left flex items-center justify-between gap-2 transition-all ${
                              active
                                ? isLightTheme
                                  ? 'bg-zinc-100 text-zinc-950'
                                  : 'bg-neutral-800/80 text-white'
                                : isLightTheme
                                ? 'border-zinc-200 bg-white text-zinc-800 hover:border-zinc-300'
                                : 'border-neutral-800 bg-neutral-950 text-neutral-300'
                            }`}
                          >
                            <span className="flex items-center gap-2.5 min-w-0">
                              <CreditCard
                                className="w-4 h-4 shrink-0"
                                style={{ color: accentColor }}
                              />
                              <span className="min-w-0">
                                <span className="text-xs font-black truncate block">{pm.alias}</span>
                                {pm.cardExpiry && (
                                  <span className="text-[10px] opacity-70 block">
                                    Vence {pm.cardExpiry} • Sin volver a digitar
                                  </span>
                                )}
                              </span>
                            </span>
                            <span
                              className={`text-[10px] font-black uppercase px-2 py-0.5 rounded-full shrink-0 ${
                                isLightTheme
                                  ? 'bg-emerald-100 text-emerald-700'
                                  : 'bg-emerald-500/15 text-emerald-400'
                              }`}
                            >
                              1-Clic
                            </span>
                          </button>
                        );
                      })}
                  </div>
                )}

                {(walletsEnabled || bankTransferEnabled || cashEnabled) && (
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                    {walletsEnabled && (
                      <button
                        type="button"
                        onClick={() => {
                          setSelectedRecurringId(null);
                          setPaymentMethod('yape_plin');
                        }}
                        className={`p-2.5 rounded-2xl border text-center text-[11px] font-bold flex flex-col items-center gap-1 transition-all ${
                          !selectedRecurringId && paymentMethod === 'yape_plin'
                            ? isLightTheme
                              ? 'border-purple-500 bg-purple-50 text-purple-800 ring-1 ring-purple-400/30'
                              : 'border-purple-500 bg-purple-500/15 text-purple-200'
                            : isLightTheme
                            ? 'border-zinc-200 bg-white text-zinc-700 hover:bg-zinc-50'
                            : 'border-neutral-800 bg-neutral-950 text-neutral-400'
                        }`}
                      >
                        <Smartphone
                          className={`w-4 h-4 ${isLightTheme ? 'text-purple-600' : 'text-purple-400'}`}
                        />
                        <span>Yape / Plin QR</span>
                      </button>
                    )}
                    {bankTransferEnabled && (
                      <button
                        type="button"
                        onClick={() => {
                          setSelectedRecurringId(null);
                          setPaymentMethod('transferencia');
                        }}
                        className={`p-2.5 rounded-2xl border text-center text-[11px] font-bold flex flex-col items-center gap-1 transition-all ${
                          !selectedRecurringId && paymentMethod === 'transferencia'
                            ? isLightTheme
                              ? 'border-blue-500 bg-blue-50 text-blue-800 ring-1 ring-blue-400/30'
                              : 'border-blue-500 bg-blue-500/15 text-blue-200'
                            : isLightTheme
                            ? 'border-zinc-200 bg-white text-zinc-700 hover:bg-zinc-50'
                            : 'border-neutral-800 bg-neutral-950 text-neutral-400'
                        }`}
                      >
                        <CreditCard
                          className={`w-4 h-4 ${isLightTheme ? 'text-blue-600' : 'text-blue-400'}`}
                        />
                        <span>Transferencia</span>
                      </button>
                    )}
                    {cashEnabled && (
                      <button
                        type="button"
                        onClick={() => {
                          setSelectedRecurringId(null);
                          setPaymentMethod('efectivo');
                        }}
                        className={`p-2.5 rounded-2xl border text-center text-[11px] font-bold flex flex-col items-center gap-1 transition-all ${
                          !selectedRecurringId && paymentMethod === 'efectivo'
                            ? isLightTheme
                              ? 'border-emerald-500 bg-emerald-50 text-emerald-800 ring-1 ring-emerald-400/30'
                              : 'border-emerald-500 bg-emerald-500/15 text-emerald-200'
                            : isLightTheme
                            ? 'border-zinc-200 bg-white text-zinc-700 hover:bg-zinc-50'
                            : 'border-neutral-800 bg-neutral-950 text-neutral-400'
                        }`}
                      >
                        <Banknote
                          className={`w-4 h-4 ${isLightTheme ? 'text-emerald-600' : 'text-emerald-400'}`}
                        />
                        <span>Efectivo</span>
                      </button>
                    )}
                    {cashEnabled && (
                      <button
                        type="button"
                        onClick={() => {
                          setSelectedRecurringId(null);
                          setPaymentMethod('tarjeta');
                        }}
                        className={`p-2.5 rounded-2xl border text-center text-[11px] font-bold flex flex-col items-center gap-1 transition-all ${
                          !selectedRecurringId && paymentMethod === 'tarjeta'
                            ? isLightTheme
                              ? 'border-blue-500 bg-blue-50 text-blue-800 ring-1 ring-blue-400/30'
                              : 'border-blue-500 bg-blue-500/15 text-blue-200'
                            : isLightTheme
                            ? 'border-zinc-200 bg-white text-zinc-700 hover:bg-zinc-50'
                            : 'border-neutral-800 bg-neutral-950 text-neutral-400'
                        }`}
                      >
                        <CreditCard
                          className={`w-4 h-4 ${isLightTheme ? 'text-blue-600' : 'text-blue-400'}`}
                        />
                        <span>POS Entrega</span>
                      </button>
                    )}
                  </div>
                )}

                {!selectedRecurringId && paymentMethod === 'yape_plin' && (companyInfo.wallets || []).length > 0 && (
                  <div className={`p-3 rounded-2xl border space-y-2 ${isLightTheme ? 'bg-purple-50/70 border-purple-200 text-purple-950' : 'bg-purple-950/30 border-purple-800/60 text-purple-100'}`}>
                    {(companyInfo.wallets || []).map(w => (
                      <div key={w.id} className="flex items-center gap-2.5 text-xs">
                        {w.qrImageUrl && (
                          <img src={w.qrImageUrl} alt={`QR ${w.provider}`} className="w-12 h-12 rounded-lg object-cover bg-white border border-purple-200 shrink-0" />
                        )}
                        <div className="min-w-0">
                          <span className="font-black uppercase text-[10px] text-purple-600 dark:text-purple-300">{w.provider}</span>
                          <p className="font-bold truncate">{w.holderName}</p>
                          <p className="font-mono font-bold">{w.phone}</p>
                        </div>
                      </div>
                    ))}
                  </div>
                )}

                {!selectedRecurringId && paymentMethod === 'transferencia' && (companyInfo.bankAccounts || []).length > 0 && (
                  <div className={`p-3 rounded-2xl border space-y-2 ${isLightTheme ? 'bg-blue-50/70 border-blue-200 text-blue-950' : 'bg-blue-950/30 border-blue-800/60 text-blue-100'}`}>
                    {(companyInfo.bankAccounts || []).map(b => (
                      <div key={b.id} className="text-[11px] space-y-0.5">
                        <p className="font-black">{b.bankName} ({b.currency})</p>
                        <p className="font-mono">Cuenta: {b.accountNumber}</p>
                        {b.cci && <p className="font-mono opacity-80">CCI: {b.cci}</p>}
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Resumen de Tarifas, Beneficios y Puntos en Checkout */}
              <div
                className={`p-3 rounded-2xl border space-y-1 text-xs ${
                  isLightTheme
                    ? 'bg-zinc-100/90 border-zinc-200 text-zinc-800'
                    : 'bg-neutral-950 border-neutral-800 text-neutral-300'
                }`}
              >
                <div
                  className={`flex justify-between ${
                    isLightTheme ? 'text-zinc-600' : 'text-neutral-400'
                  }`}
                >
                  <span>Subtotal productos</span>
                  <span className="font-semibold">S/ {cartSubtotal.toFixed(2)}</span>
                </div>
                {totalDiscountSoles > 0 && (
                  <div
                    className={`flex justify-between font-bold ${
                      isLightTheme ? 'text-emerald-600' : 'text-emerald-400'
                    }`}
                  >
                    <span>Descuento aplicado</span>
                    <span>- S/ {totalDiscountSoles.toFixed(2)}</span>
                  </div>
                )}
                {deliveryType === 'delivery' && (
                  <div
                    className={`flex justify-between ${
                      isLightTheme ? 'text-zinc-600' : 'text-neutral-400'
                    }`}
                  >
                    <span className="truncate pr-2">
                      Delivery ({dynamicDelivery.matchedBracketLabel})
                    </span>
                    <span className="whitespace-nowrap shrink-0 font-semibold">
                      {resolvedDeliveryFee === 0
                        ? 'GRATIS'
                        : `S/ ${resolvedDeliveryFee.toFixed(2)}`}
                    </span>
                  </div>
                )}
                {currentCustomer &&
                  pointsConfig.enabled &&
                  pointsConfig.status !== 'paused' &&
                  cartSubtotal >= pointsConfig.minPurchaseAmountForPoint && (
                    <div
                      className={`pt-1 text-[11px] font-bold flex items-center justify-between ${
                        isLightTheme ? 'text-amber-700' : 'text-amber-300'
                      }`}
                    >
                      <span>🎁 Beneficio Tarjeta de Puntos</span>
                      <span>+{pointsConfig.pointsPerPurchase} punto al confirmar</span>
                    </div>
                  )}
              </div>

              <div
                className={`pt-3 border-t flex items-center justify-between gap-3 ${
                  isLightTheme ? 'border-zinc-200' : 'border-neutral-800'
                }`}
              >
                <div>
                  <span
                    className={`text-[10px] uppercase font-bold block ${
                      isLightTheme ? 'text-zinc-500' : 'text-neutral-400'
                    }`}
                  >
                    Total a Pagar
                  </span>
                  <span className="text-lg font-black" style={{ color: accentColor }}>
                    S/ {resolvedPayableTotal.toFixed(2)}
                  </span>
                </div>

                <button
                  type="submit"
                  data-auto-contrast={autoButtonContrast ? 'true' : 'false'}
                  className="store-btn-solid whitespace-nowrap shrink-0 px-6 py-3.5 rounded-2xl font-black text-sm shadow-md active:scale-[0.98] transition-transform"
                >
                  {paymentMethod === 'culqi' && resolvedPayableTotal > 0
                    ? `Pagar con Culqi S/ ${resolvedPayableTotal.toFixed(2)}`
                    : 'Confirmar Pedido Ahora'}
                </button>
              </div>
            </form>
          </div>
        )}
      </dialog>

      {/* =====================================================================
          4. QUICK VIEW MODAL ("Vista Rápida" Ojo — Solid Colors)
          ===================================================================== */}
      <dialog
        ref={quickViewDialogRef}
        aria-labelledby={quickViewTitleId}
        onClose={e => {
          e.currentTarget.returnValue = '';
          setQuickViewProduct(null);
        }}
        onClick={e => {
          if (e.target === e.currentTarget) e.currentTarget.close('backdrop');
        }}
        className="store-bottom-sheet backdrop:bg-black/75 backdrop:backdrop-blur-xs bg-transparent p-0 sm:p-4 w-full max-w-lg"
      >
        {quickViewProduct && (
          <div
            className={`rounded-t-3xl sm:rounded-3xl border overflow-hidden shadow-2xl ${
              isLightTheme
                ? 'bg-white border-zinc-200 text-zinc-900'
                : 'bg-neutral-900 border-neutral-800 text-neutral-100'
            }`}
          >
            <div className={`relative h-56 w-full ${isLightTheme ? 'bg-zinc-100' : 'bg-neutral-950'}`}>
              <img
                src={quickViewProduct.imageUrl}
                alt={quickViewProduct.name}
                className="w-full h-full object-cover"
              />
              {quickViewProduct.badge && (
                <span
                  data-auto-contrast={autoButtonContrast ? 'true' : 'false'}
                  className="store-btn-solid absolute top-4 left-4 px-3 py-1 rounded-full text-xs font-black uppercase shadow"
                >
                  {quickViewProduct.badge}
                </span>
              )}
              <button
                type="button"
                aria-label="Cerrar vista rápida"
                onClick={() => setQuickViewProduct(null)}
                className="absolute top-4 right-4 h-9 w-9 rounded-full bg-black/70 hover:bg-black text-white flex items-center justify-center"
              >
                <X aria-hidden="true" className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 sm:p-6 space-y-4">
              <div>
                <h3
                  id={quickViewTitleId}
                  className={`text-xl font-black ${isLightTheme ? 'text-zinc-900' : 'text-white'}`}
                >
                  {quickViewProduct.name}
                </h3>
                <p
                  className={`text-sm mt-1.5 leading-relaxed ${
                    isLightTheme ? 'text-zinc-600' : 'text-neutral-300'
                  }`}
                >
                  {quickViewProduct.description}
                </p>
              </div>

              <div
                className={`pt-3 border-t flex items-center justify-end gap-3 ${
                  isLightTheme ? 'border-zinc-200' : 'border-neutral-800'
                }`}
              >
                <button
                  type="button"
                  onClick={() => setQuickViewProduct(null)}
                  className={`px-4 py-2.5 rounded-2xl border text-xs sm:text-sm font-bold transition-colors whitespace-nowrap shrink-0 ${
                    isLightTheme
                      ? 'border-zinc-200 bg-zinc-100 hover:bg-zinc-200 text-zinc-700'
                      : 'border-neutral-700 bg-neutral-800 hover:bg-neutral-700 text-neutral-200'
                  }`}
                >
                  Cerrar
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const target = quickViewProduct;
                    setQuickViewProduct(null);
                    navigateToProductSlug(target);
                  }}
                  data-auto-contrast={autoButtonContrast ? 'true' : 'false'}
                  className="store-btn-solid px-5 py-2.5 rounded-2xl text-xs sm:text-sm font-black shadow-md active:scale-95 transition-transform whitespace-nowrap shrink-0"
                >
                  Ver Página del Producto
                </button>
              </div>
            </div>
          </div>
        )}
      </dialog>

      {/* =====================================================================
          5. CUSTOMER PROFILE, REALTIME ORDERS & LIVE SEARCH DRAWERS (LAZY)
          ===================================================================== */}
      {hasOpenedProfile && (
        <Suspense fallback={null}>
          <StoreCustomerProfileDrawer
            isOpen={isProfileOpen}
            onClose={() => setIsProfileOpen(false)}
            accentColor={accentColor}
            autoButtonContrast={autoButtonContrast}
            currentDeliveryAddress={deliveryAddress}
            onApplyAddressToOrder={(street, ref) => {
              setDeliveryType('delivery');
              setDeliveryAddress(street);
              if (ref !== undefined) setDeliveryReference(ref);
            }}
            onRequestGpsAddress={() => requestRealtimeLocation(true)}
            isLocatingGps={isLocating}
            isLightTheme={isLightTheme}
          />
        </Suspense>
      )}

      {hasOpenedOrders && (
        <Suspense fallback={null}>
          <StoreCustomerOrdersDrawer
            isOpen={isOrdersOpen}
            onClose={() => {
              setIsOrdersOpen(false);
              setFocusedOrderId(null);
            }}
            onOpenProfile={() => setIsProfileOpen(true)}
            onOpenCart={() => setIsCartOpen(true)}
            accentColor={accentColor}
            autoButtonContrast={autoButtonContrast}
            isLightTheme={isLightTheme}
            initialOrderId={focusedOrderId}
          />
        </Suspense>
      )}

      {hasOpenedBenefits && (
        <Suspense fallback={null}>
          <StoreBenefitsDrawer
            isOpen={isBenefitsOpen}
            onClose={() => setIsBenefitsOpen(false)}
            accentColor={accentColor}
            autoButtonContrast={autoButtonContrast}
            isLightTheme={isLightTheme}
            onOpenProfile={() => setIsProfileOpen(true)}
            onApplyCouponToCart={code => {
              setCouponInput(code);
              setIsCartOpen(true);
            }}
          />
        </Suspense>
      )}

      {hasOpenedSearch && (
        <Suspense fallback={null}>
          <StoreSearchDrawer
            isOpen={isSearchOpen}
            onClose={() => setIsSearchOpen(false)}
            products={publicProducts}
            searchQuery={searchQuery}
            onChangeSearch={q => setSearchQuery(q)}
            onSelectProduct={prod => navigateToProductSlug(prod)}
            accentColor={accentColor}
            autoButtonContrast={autoButtonContrast}
            isLightTheme={isLightTheme}
            onResetToAllMenu={() => navigateToCategory('todos')}
            onOpenLocationModal={() => setIsLocationModalOpen(true)}
          />
        </Suspense>
      )}

      {hasOpenedCulqiSandbox && (
        <Suspense fallback={null}>
          <StoreCulqiSandboxDialog
            isOpen={isCulqiSandboxOpen}
            storeTitle={companyInfo.commercialName || customization.appName}
            amountSoles={culqiPendingCheckout?.amount ?? resolvedPayableTotal}
            customerEmail={currentCustomer?.email || ''}
            yapeEnabled={companyInfo.culqiConfig?.yapeEnabled ?? true}
            accentColor={buttonColor}
            autoButtonContrast={autoButtonContrast}
            onCancel={() => {
              setIsCulqiSandboxOpen(false);
              setCulqiPendingCheckout(null);
            }}
            onApproved={({ referenceId }) => {
              setIsCulqiSandboxOpen(false);
              if (culqiPendingCheckout?.onSuccess) {
                const cb = culqiPendingCheckout.onSuccess;
                setCulqiPendingCheckout(null);
                cb(referenceId);
              } else {
                finalizeOrderCreation({ culqiReference: referenceId, forcePaid: true });
              }
            }}
          />
        </Suspense>
      )}

      {/* Order Confirmation Modal with Direct Real-Time Order Tracking CTA */}
      {orderConfirmed && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4 bg-black/75 backdrop-blur-xs">
          <div
            className={`kh-order-success-card relative overflow-hidden w-full max-w-lg border rounded-t-3xl sm:rounded-3xl p-6 text-center space-y-4 shadow-2xl safe-bottom-bar ${
              isLightTheme
                ? 'bg-white border-zinc-200 text-zinc-900'
                : 'bg-neutral-900 border-neutral-800 text-neutral-100'
            }`}
          >
            <SeasonalCelebration />
            <div className="relative z-10 w-16 h-16 rounded-full bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border border-emerald-500/35 mx-auto flex items-center justify-center">
              <svg
                aria-hidden="true"
                viewBox="0 0 24 24"
                fill="none"
                className="w-8 h-8"
              >
                <circle
                  cx="12"
                  cy="12"
                  r="9.5"
                  stroke="currentColor"
                  strokeWidth="1.8"
                  strokeOpacity="0.35"
                />
                <path
                  d="M7.5 12.5l3 3 6-6.5"
                  stroke="currentColor"
                  strokeWidth="2.3"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  className="kh-check-draw-path"
                />
              </svg>
            </div>

            <div className="kh-order-success-step-1">
              <span
                className="text-xs font-bold uppercase tracking-wider"
                style={{ color: accentColor }}
              >
                ¡Pedido Recibido en {activeTenant.name.replace('Gastro - ', '')}!
              </span>
              <h3
                className={`text-2xl font-black mt-1 ${
                  isLightTheme ? 'text-zinc-900' : 'text-white'
                }`}
              >
                Orden {orderConfirmed.orderNumber}
              </h3>

              {/* Live Status Chip inside Confirmation Modal */}
              {liveConfirmedOrder && (
                <div
                  className={`kh-order-success-step-2 mt-2 inline-flex items-center gap-1.5 px-3 py-1 rounded-full border text-[11px] font-black ${
                    liveConfirmedOrder.paymentStatus === 'pendiente' &&
                    (liveConfirmedOrder.tableNumber || qrTableContext)
                      ? 'bg-amber-500/15 border-amber-500/30 text-amber-700 dark:text-amber-300'
                      : 'bg-emerald-500/15 border-emerald-500/30 text-emerald-700 dark:text-emerald-300'
                  }`}
                >
                  <span
                    className={`w-2 h-2 rounded-full animate-pulse ${
                      liveConfirmedOrder.paymentStatus === 'pendiente' &&
                      (liveConfirmedOrder.tableNumber || qrTableContext)
                        ? 'bg-amber-500'
                        : 'bg-emerald-500'
                    }`}
                  />
                  <span>
                    {liveConfirmedOrder.paymentStatus === 'pendiente' &&
                    (liveConfirmedOrder.tableNumber || qrTableContext)
                      ? 'Esperando confirmación de pago en caja'
                      : `Estado en vivo: ${
                          liveConfirmedOrder.status === 'recibido'
                            ? 'En cola de cocina'
                            : liveConfirmedOrder.status === 'en_cocina'
                            ? 'Preparando masa 👨‍🍳'
                            : liveConfirmedOrder.status === 'en_horno'
                            ? 'En horno a la leña 🔥'
                            : liveConfirmedOrder.status === 'listo'
                            ? '¡Listo para despacho! ✅'
                            : liveConfirmedOrder.status === 'en_ruta'
                            ? 'Motorizado en ruta 🛵'
                            : liveConfirmedOrder.status === 'entregado'
                            ? 'Entregado 🎉'
                            : 'Cancelado'
                        }`}
                  </span>
                </div>
              )}

              <p
                className={`text-xs mt-2 ${
                  isLightTheme ? 'text-zinc-600' : 'text-neutral-400'
                }`}
              >
                Modalidad:{' '}
                <strong className={isLightTheme ? 'text-zinc-900' : 'text-neutral-200'}>
                  {liveConfirmedOrder?.tableNumber || qrTableContext
                    ? `Consumo en Mesa (${liveConfirmedOrder?.tableNumber || qrTableContext?.tableName})`
                    : deliveryType === 'delivery'
                    ? 'Delivery a Domicilio'
                    : 'Retiro en Tienda'}
                </strong>
                .{' '}
                {liveConfirmedOrder?.tableNumber || qrTableContext
                  ? liveConfirmedOrder?.paymentStatus === 'pendiente'
                    ? 'Una vez confirmado el pago, ingresará a Cocina KDS y tu mesa pasará a atención en el POS.'
                    : 'Sincronizado automáticamente con Cocina KDS y tu mesa ya figura ocupada en el POS.'
                  : 'Sincronizado automáticamente con Cocina KDS y Delivery.'}
              </p>
            </div>

            <div
              className={`p-3.5 rounded-2xl border text-xs space-y-1.5 ${
                isLightTheme
                  ? 'bg-zinc-50 border-zinc-200 text-zinc-700'
                  : 'bg-neutral-950 border-neutral-800 text-neutral-300'
              }`}
            >
              <div className="flex justify-between items-center">
                <span className={isLightTheme ? 'text-zinc-500' : 'text-neutral-400'}>
                  Total Confirmado
                </span>
                <span
                  className={`font-black text-sm ${
                    isLightTheme ? 'text-zinc-900' : 'text-white'
                  }`}
                >
                  S/ {orderConfirmed.total.toFixed(2)}
                </span>
              </div>
              {orderConfirmed.culqiReference && (
                <div
                  className={`flex justify-between items-center text-[11px] text-emerald-600 dark:text-emerald-400 font-bold pt-1 border-t ${
                    isLightTheme ? 'border-zinc-200' : 'border-neutral-800'
                  }`}
                >
                  <span>Pago Culqi Aprobado</span>
                  <span className="font-mono">{orderConfirmed.culqiReference}</span>
                </div>
              )}
              {typeof orderConfirmed.pointsEarned === 'number' &&
                orderConfirmed.pointsEarned > 0 && (
                  <div
                    className={`flex justify-between items-center text-[11px] text-amber-600 dark:text-amber-300 font-bold pt-1 border-t ${
                      isLightTheme ? 'border-zinc-200' : 'border-neutral-800'
                    }`}
                  >
                    <span>🎁 Tarjeta de Puntos</span>
                    <span>
                      +{orderConfirmed.pointsEarned}{' '}
                      {orderConfirmed.pointsEarned === 1 ? 'punto sumado' : 'puntos sumados'}
                    </span>
                  </div>
                )}
            </div>

            {liveConfirmedOrder && (() => {
              const orderBranch =
                tenants.find((t) => t.id === liveConfirmedOrder.tenantId) || activeTenant;
              const waDigits = resolveBranchWhatsAppDigits(orderBranch, companyInfo);
              if (!waDigits) return null;
              const summaryText = buildWhatsAppOrderSummary({
                order: liveConfirmedOrder,
                branchName: orderBranch?.name || companyInfo.commercialName,
                deliveryType:
                  liveConfirmedOrder.tableNumber || qrTableContext
                    ? 'mesa'
                    : liveConfirmedOrder.channel === 'pos-takeaway' || deliveryType === 'pickup'
                      ? 'recojo'
                      : 'delivery',
                address: liveConfirmedOrder.deliveryAddress,
                reference: liveConfirmedOrder.deliveryReference,
                paymentRef: orderConfirmed.culqiReference || liveConfirmedOrder.culqiReference,
              });
              const waUrl = buildWhatsAppSendUrl(waDigits, summaryText);
              return (
                <a
                  href={waUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="w-full whitespace-nowrap shrink-0 py-3.5 px-4 rounded-2xl bg-[#25D366] hover:bg-[#1fb858] text-white font-black text-xs sm:text-sm inline-flex items-center justify-center gap-2 shadow-md active:scale-[0.98] transition"
                >
                  <span>Enviar resumen por WhatsApp ({orderBranch?.name || 'Sede'})</span>
                </a>
              );
            })()}

            <div className="flex flex-col sm:flex-row gap-2.5">
              <button
                type="button"
                data-action="dismiss-confirmation"
                onClick={() => setOrderConfirmed(null)}
                className={`flex-1 whitespace-nowrap shrink-0 py-3.5 px-4 rounded-2xl border font-bold text-xs sm:text-sm transition-colors ${
                  isLightTheme
                    ? 'border-zinc-200 bg-zinc-100 hover:bg-zinc-200 text-zinc-800'
                    : 'border-neutral-700 bg-neutral-800 hover:bg-neutral-700 text-neutral-200'
                }`}
              >
                Seguir Comprando
              </button>
              <button
                type="button"
                onClick={() => {
                  const targetId = orderConfirmed.orderId;
                  setOrderConfirmed(null);
                  setFocusedOrderId(targetId);
                  setIsOrdersOpen(true);
                }}
                data-auto-contrast={autoButtonContrast ? 'true' : 'false'}
                className="store-btn-solid flex-1 whitespace-nowrap shrink-0 py-3.5 px-4 rounded-2xl font-black text-xs sm:text-sm active:scale-[0.98] transition-transform"
              >
                <span>Seguir Pedido en Vivo</span>
                <kbd className="hidden md:inline-block ml-2 px-1.5 py-0.5 rounded-md bg-black/20 text-[10px] font-bold align-middle">
                  ↵ Enter
                </kbd>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* =====================================================================
          6. MODERN FLOATING APP CAPSULE NAVBAR (Mobile & Touch Tablet < 1024px)
             + Live Cart Subtotal Pill when items > 0
          ===================================================================== */}
      {!isBuilderOpen && !activeSlugProduct && !isCheckoutPageOpen && !isCheckoutModalOpen && !qrTableContext && (
        <div className="fixed inset-x-0 bottom-0 z-30 lg:hidden px-3.5 pb-[max(0.75rem,env(safe-area-inset-bottom,0px))] pt-1 pointer-events-none flex flex-col items-center gap-2">
          {/* Compact Floating Cart Summary Pill (shows live subtotal without opening cart) */}
          {totalCartUnits > 0 && !isCartOpen && (
            <button
              type="button"
              onClick={() => {
                triggerHaptic('tap');
                setIsCartOpen(true);
              }}
              data-no-doodle="true"
              data-auto-contrast={autoButtonContrast ? 'true' : 'false'}
              style={{ touchAction: 'manipulation' }}
              className={`store-btn-solid kh-tactile kh-cart-pill-enter pointer-events-auto w-full max-w-[400px] sm:max-w-[430px] min-h-[44px] px-4 py-2 rounded-full shadow-[0_10px_28px_rgba(0,0,0,0.28)] flex items-center justify-between gap-2 text-xs font-black ${
                isCartPopping ? 'kh-cart-pop' : ''
              }`}
            >
              <span className="inline-flex items-center gap-2 min-w-0">
                <span className="min-w-[22px] h-[22px] px-1.5 rounded-full bg-black/20 flex items-center justify-center text-[11px] font-black tabular-nums shrink-0">
                  {totalCartUnits}
                </span>
                <span className="truncate">Ver tu pedido</span>
                {deliveryType === 'delivery' &&
                  !dynamicDelivery.isOutOfRange &&
                  resolvedDeliveryFee === 0 && (
                    <span className="hidden xs:inline-flex px-1.5 py-0.5 rounded-full bg-black/15 text-[10px] font-extrabold shrink-0">
                      Envío gratis
                    </span>
                  )}
              </span>
              <span className="inline-flex items-center gap-1 shrink-0 tabular-nums font-black text-[13px]">
                <span>S/ {cartSubtotal.toFixed(2)}</span>
                <ChevronRight aria-hidden="true" className="w-4 h-4 opacity-85" />
              </span>
            </button>
          )}

          <nav
            aria-label="Navegación principal móvil y tablet"
            className={`pointer-events-auto w-full max-w-[400px] sm:max-w-[430px] rounded-full p-1.5 border grid grid-cols-5 items-center gap-0.5 transition-colors ${
              isLightTheme
                ? 'bg-white border-zinc-200 text-zinc-600 shadow-[0_12px_32px_rgba(24,24,27,0.14),0_2px_8px_rgba(24,24,27,0.06)]'
                : 'bg-neutral-900 border-neutral-700 text-neutral-300 shadow-[0_16px_38px_rgba(0,0,0,0.82)]'
            }`}
          >
            {/* Slot 1: Carta (scroll-to-top when already viewing Carta) */}
            <button
              type="button"
              aria-current={
                !isOrdersOpen && !isProfileOpen && !isBenefitsOpen && !isCartOpen
                  ? 'page'
                  : undefined
              }
              onClick={() => {
                triggerHaptic('tap');
                const alreadyOnCarta =
                  !isOrdersOpen && !isProfileOpen && !isBenefitsOpen && !isCartOpen;
                if (alreadyOnCarta && activeCategory === 'todos') {
                  window.scrollTo({ top: 0, behavior: 'smooth' });
                } else {
                  navigateToCategory('todos');
                  window.scrollTo({ top: 0, behavior: 'smooth' });
                }
              }}
              style={{
                color:
                  !isOrdersOpen && !isProfileOpen && !isBenefitsOpen && !isCartOpen
                    ? accentColor
                    : undefined,
                touchAction: 'manipulation',
              }}
              className={`min-h-[48px] rounded-full flex flex-col items-center justify-center gap-0.5 text-[10px] active:scale-95 transition-all ${
                !isOrdersOpen && !isProfileOpen && !isBenefitsOpen && !isCartOpen
                  ? isLightTheme
                    ? 'bg-zinc-100 font-black'
                    : 'bg-neutral-800 font-black'
                  : 'font-bold'
              }`}
            >
              <Flame aria-hidden="true" className="w-[19px] h-[19px]" />
              <span>Carta</span>
            </button>

            {/* Slot 2: Pedidos (Live Real-Time Count) */}
            <button
              type="button"
              aria-current={isOrdersOpen ? 'page' : undefined}
              onClick={() => {
                triggerHaptic('tap');
                setFocusedOrderId(null);
                setIsOrdersOpen(true);
              }}
              style={{
                color: isOrdersOpen ? accentColor : undefined,
                touchAction: 'manipulation',
              }}
              className={`min-h-[48px] rounded-full relative flex flex-col items-center justify-center gap-0.5 text-[10px] active:scale-95 transition-all ${
                isOrdersOpen
                  ? isLightTheme
                    ? 'bg-zinc-100 font-black'
                    : 'bg-neutral-800 font-black'
                  : 'font-bold'
              }`}
            >
              <span className="relative">
                <Receipt aria-hidden="true" className="w-[19px] h-[19px]" />
                {activeCustomerOrdersCount > 0 && (
                  <span
                    data-no-doodle="true"
                    data-auto-contrast={autoButtonContrast ? 'true' : 'false'}
                    className="store-btn-solid absolute -top-1.5 -right-2.5 min-w-4 h-4 px-1 rounded-full text-[9px] font-black flex items-center justify-center shadow-sm"
                  >
                    {activeCustomerOrdersCount}
                  </span>
                )}
              </span>
              <span>Pedidos</span>
            </button>

            {/* Slot 3 (Center): Concentric Capsule Cart Pill */}
            <div className="flex items-center justify-center">
              <div className={`relative inline-flex ${isCartPopping ? 'kh-cart-pop' : ''}`}>
                <button
                  type="button"
                  aria-label={`Abrir carrito (${totalCartUnits} productos)`}
                  onClick={() => {
                    triggerHaptic('tap');
                    setIsCartOpen(true);
                  }}
                  data-no-doodle="true"
                  data-auto-contrast={autoButtonContrast ? 'true' : 'false'}
                  style={{ touchAction: 'manipulation' }}
                  className="store-btn-solid w-12 h-12 rounded-full shadow-md flex items-center justify-center active:scale-95 transition-transform"
                >
                  <ShoppingBag aria-hidden="true" className="w-5 h-5" />
                </button>
                {totalCartUnits > 0 && (
                  <span
                    aria-hidden="true"
                    className={`pointer-events-none absolute -top-1 -right-1 z-10 min-w-[20px] h-[20px] px-1 rounded-full bg-zinc-950 text-white ring-2 text-[10px] font-black leading-none flex items-center justify-center tabular-nums shadow-sm ${
                      isLightTheme ? 'ring-white' : 'ring-neutral-900'
                    }`}
                  >
                    {totalCartUnits}
                  </span>
                )}
              </div>
            </div>

            {/* Slot 4: Premios */}
            <button
              type="button"
              aria-current={isBenefitsOpen ? 'page' : undefined}
              onClick={() => {
                triggerHaptic('tap');
                setIsBenefitsOpen(true);
              }}
              style={{
                color: isBenefitsOpen ? accentColor : undefined,
                touchAction: 'manipulation',
              }}
              className={`min-h-[48px] rounded-full flex flex-col items-center justify-center gap-0.5 text-[10px] active:scale-95 transition-all ${
                isBenefitsOpen
                  ? isLightTheme
                    ? 'bg-zinc-100 font-black'
                    : 'bg-neutral-800 font-black'
                  : 'font-bold'
              }`}
            >
              <Gift aria-hidden="true" className="w-[19px] h-[19px] text-amber-500" />
              <span>Premios</span>
            </button>

            {/* Slot 5: Perfil */}
            <button
              type="button"
              aria-current={isProfileOpen ? 'page' : undefined}
              onClick={() => {
                triggerHaptic('tap');
                setIsProfileOpen(true);
              }}
              style={{
                color: isProfileOpen || currentCustomer ? accentColor : undefined,
                touchAction: 'manipulation',
              }}
              className={`min-h-[48px] rounded-full flex flex-col items-center justify-center gap-0.5 text-[10px] active:scale-95 transition-all ${
                isProfileOpen
                  ? isLightTheme
                    ? 'bg-zinc-100 font-black'
                    : 'bg-neutral-800 font-black'
                  : 'font-bold'
              }`}
            >
              {currentCustomer ? (
                <span
                  data-auto-contrast={autoButtonContrast ? 'true' : 'false'}
                  className="store-btn-solid w-5 h-5 rounded-full text-[9px] font-black flex items-center justify-center"
                >
                  {currentCustomer.fullName
                    .split(' ')
                    .slice(0, 2)
                    .map(w => w[0])
                    .join('')
                    .toUpperCase()}
                </span>
              ) : (
                <User aria-hidden="true" className="w-[19px] h-[19px]" />
              )}
              <span className="max-w-[54px] truncate">
                {currentCustomer ? currentCustomer.fullName.split(' ')[0] : 'Perfil'}
              </span>
            </button>
          </nav>
        </div>
      )}

      {/* Active Order Push Notifications Prompt (coordinated vertical stack on mobile) */}
      {!pwaBannerDismissed &&
        !isBuilderOpen &&
        activeCustomerOrdersCount > 0 &&
        notifPermission === 'default' && (
          <div
            className={`fixed ${
              totalCartUnits > 0
                ? 'bottom-[196px] lg:bottom-5'
                : 'bottom-[144px] lg:bottom-5'
            } left-3 right-3 sm:right-auto sm:left-4 z-40 sm:max-w-xs rounded-2xl border border-zinc-200 dark:border-neutral-800 bg-white/95 dark:bg-neutral-900/95 backdrop-blur-md shadow-xl p-3 flex items-center gap-2.5 transition-all`}
          >
            <div className="w-9 h-9 rounded-xl bg-rose-600 text-white flex items-center justify-center shrink-0">
              <Bell className="w-4 h-4" />
            </div>
            <div className="min-w-0 flex-1">
              <p className="text-xs font-black text-zinc-900 dark:text-white truncate">
                Avisos de tu pedido
              </p>
              <p className="text-[10px] text-zinc-500 dark:text-neutral-400 truncate">
                Te avisamos cuando salga del horno
              </p>
            </div>
            <button
              type="button"
              onClick={async () => {
                const perm = await requestOrderNotifications();
                setNotifPermission(perm);
                if (perm === 'granted') {
                  dispatchToast('Notificaciones activadas', 'Te avisaremos cada cambio de tu pedido.', 'success');
                }
                setPwaBannerDismissed(true);
              }}
              className="px-2.5 py-1.5 rounded-xl bg-rose-600 text-white text-[11px] font-black hover:bg-rose-700 transition-colors whitespace-nowrap shrink-0"
            >
              Activar
            </button>
            <button
              type="button"
              aria-label="Cerrar aviso"
              onClick={() => setPwaBannerDismissed(true)}
              className="p-1 rounded-lg text-zinc-400 hover:text-zinc-700 dark:hover:text-white"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

        {(customization.enableOrderBot ?? true) && !isBuilderOpen && !qrTableContext && (
          <Suspense fallback={null}>
            <StoreOrderBotDrawer
              products={publicProducts}
              categories={getStoreCategories().map(c => ({ id: c.id, name: c.label }))}
              storeName={companyInfo.commercialName || customization.appName}
              branchName={activeTenant.name}
              branchAddress={activeTenant.operations?.address}
              accentColor={buttonColor}
              isLightTheme={isLightTheme}
              cartItems={cartItems}
              cartSubtotal={cartSubtotal}
              deliveryFee={resolvedDeliveryFee}
              bottomOffsetClass={
                totalCartUnits > 0 ? 'bottom-[140px] lg:bottom-6' : 'bottom-[88px] lg:bottom-6'
              }
              isOpen={isOrderBotOpen}
              onOpenChange={setIsOrderBotOpen}
              mode="store"
              isRegistered={Boolean(currentCustomer)}
              requireRegistration={true}
              userKey={currentCustomer?.id || currentCustomer?.phone || 'guest'}
              defaultCustomerName={currentCustomer?.fullName || ''}
              defaultCustomerPhone={currentCustomer?.phone || ''}
              defaultCustomerDni={currentCustomer?.dni || ''}
              defaultAddress={
                currentCustomer?.addresses?.find(a => a.isDefault)?.streetAddress ||
                currentCustomer?.addresses?.[0]?.streetAddress ||
                ''
              }
              defaultReference={
                currentCustomer?.addresses?.find(a => a.isDefault)?.reference ||
                currentCustomer?.addresses?.[0]?.reference ||
                ''
              }
              activeOrder={latestActiveCustomerOrder}
              activeOrders={customerOrders.filter(
                o =>
                  o.status === 'recibido' ||
                  o.status === 'en_cocina' ||
                  o.status === 'en_horno' ||
                  o.status === 'listo' ||
                  o.status === 'en_ruta'
              )}
              lastOrder={orders.find(o => o.customerPhone === currentCustomer?.phone) || null}
              onOpenAuth={() => setIsProfileOpen(true)}
              onValidateCoupon={(code, sub) => {
                const res = validateCoupon(code, sub);
                return {
                  valid: res.valid,
                  discountSoles: res.discountAmount,
                  error: res.error,
                };
              }}
              onSubmitOrder={payload => {
                const isDelivery = payload.orderMode === 'delivery';
                const couponEval = payload.couponCode
                  ? validateCoupon(payload.couponCode, cartSubtotal)
                  : null;
                const discount = couponEval?.valid ? couponEval.discountAmount || 0 : 0;
                const fee = isDelivery ? resolvedDeliveryFee : 0;
                const total = Math.max(0, cartSubtotal + fee - discount);
                const newOrder = createOrder({
                  channel: 'online',
                  tenantId: activeTenant.id,
                  customerId: currentCustomer?.crmCustomerId,
                  customerDni: payload.customerDni || currentCustomer?.dni || undefined,
                  customerName: payload.customerName,
                  customerPhone: payload.customerPhone,
                  customerEmail: currentCustomer?.email || undefined,
                  deliveryAddress: isDelivery
                    ? payload.deliveryAddress || 'Dirección por confirmar'
                    : `Para Llevar — Recojo en ${activeTenant.name}`,
                  deliveryReference: isDelivery ? payload.deliveryReference : undefined,
                  paymentMethod: payload.paymentMethod,
                  // OrderBot no ejecuta cobro Culqi ni valida comprobante Yape/Plin: siempre inicia pendiente
                  paymentStatus: 'pendiente',
                  invoiceType: payload.customerDni?.length === 8 ? 'boleta_dni' : 'boleta_simple',
                  invoiceDocument: payload.customerDni,
                  couponCode: couponEval?.valid ? couponEval.coupon?.code : undefined,
                  items: cartItems,
                  subtotal: cartSubtotal,
                  deliveryFee: fee,
                  discount,
                  total,
                  estimatedMinutes: isDelivery ? 35 : 20,
                });
                recordStoreOrder(newOrder.id);
                if (couponEval?.valid && couponEval.coupon) {
                  registerCouponUsage(couponEval.coupon.code);
                }
                if (
                  currentCustomer &&
                  pointsConfig.enabled &&
                  pointsConfig.status !== 'paused' &&
                  cartSubtotal >= pointsConfig.minPurchaseAmountForPoint
                ) {
                  awardCustomerPoints(
                    pointsConfig.pointsPerPurchase,
                    `Compra Web ${newOrder.orderNumber}`,
                    newOrder.orderNumber
                  );
                }
                clearCart();
                dispatchSeasonalBurst();
                dispatchToast(
                  '¡Pedido Confirmado!',
                  `Orden ${newOrder.orderNumber} enviada a cocina.`,
                  'success'
                );
                return newOrder;
              }}
              onAddToCart={(item, origin) => {
                addToCart(item);
                dispatchSeasonalBurst(origin ? { x: origin.x, y: origin.y } : undefined);
                dispatchToast(
                  'Agregado a tu Pedido',
                  `${item.quantity}× ${item.productName} listo en tu carrito.`,
                  'success'
                );
              }}
              onCustomizeProduct={prod => navigateToProductSlug(prod)}
              onOpenCart={() => setIsCartOpen(true)}
              onInspectOrder={orderId => {
                setFocusedOrderId(orderId);
                setIsOrdersOpen(true);
              }}
            />
          </Suspense>
        )}
    </div>
  );
};
