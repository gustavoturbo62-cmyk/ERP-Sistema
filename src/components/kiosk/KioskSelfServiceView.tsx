import React, { useState, useEffect, useMemo, Suspense } from 'react';
import { lazyWithRetry } from '../../utils/lazyWithRetry';
import { OrderItemBreakdown } from '../common/OrderItemBreakdown';
import {
  Product,
  OrderItem,
  CartExtra,
  CartSubOptionSelection,
  HalfAndHalfSelection,
  InvoiceDocumentType,
  Order,
} from '../../types/catalog';
import {
  DEFAULT_KIOSK_BUILDER_CONFIG,
  KioskBuilderConfig,
  KioskConfigStore,
  KioskMediaSlide,
  KIOSK_PRESET_VIDEOS,
} from '../../types/kioskBuilder';
import {
  KIOSK_BUILDER_STORAGE_KEY,
  KIOSK_CONFIG_UPDATED_EVENT,
  loadKioskConfigStore,
  normalizeKioskConfig,
  resolveTenantKioskConfig,
  saveKioskConfigStore,
} from '../../utils/kioskConfigStorage';
import { useOrderCatalog } from '../../context/OrderCatalogContext';
import { OfflineStatusBadge } from '../common/OfflineStatusBadge';
import { useSettings } from '../../context/SettingsContext';
import {
  resolveExtraPrice,
  resolveProductAvailability,
  resolveProductBasePrice,
  resolveSizePrice,
  resolveSubOptionPriceDelta,
} from '../../utils/productPricing';
import { getAccessibleForeground } from '../../utils/themeTokens';
import {
  CulqiPreferredFlow,
  isRealCulqiPublicKey,
  openOfficialCulqiCheckout,
  resolveCulqiPublicKey,
} from '../../utils/culqiCheckout';
import { StoreCulqiSandboxDialog } from '../store/StoreCulqiSandboxDialog';
import { getStoreCategories } from '../store/StorefrontWidgets';
import { ToastContainer } from '../common/ToastContainer';
import { SystemNoticeModal } from '../common/SystemNoticeModal';
import { SeasonalOverlay } from '../common/SeasonalOverlay';
import { StatusBadge } from '../common/DesignPrimitives';
import { KioskProductCustomizerModal } from './KioskProductCustomizerModal';
import { KioskBuilderSidebar } from './KioskBuilderSidebar';

const StoreOrderBotDrawer = lazyWithRetry(() =>
  import('../store/StoreOrderBotDrawer').then((m) => ({ default: m.StoreOrderBotDrawer }))
);

import {
  UtensilsCrossed,
  ShoppingBag,
  Flame,
  Plus,
  Minus,
  Trash2,
  CreditCard,
  ShieldCheck,
  CheckCircle2,
  ChevronRight,
  ChevronLeft,
  ArrowLeft,
  Pizza,
  RotateCcw,
  Printer,
  Smartphone,
  Maximize2,
  Minimize2,
  Store,
  Clock,
  Lock,
  Receipt,
  ExternalLink,
  Search,
  X,
  PanelLeftClose,
  PanelLeftOpen,
  Sparkles,
} from 'lucide-react';

export interface KioskSelfServiceViewProps {
  /** True when rendered inside the Admin ERP Builder; false when opened at /kiosco */
  embeddedInAdmin?: boolean;
  onExitToAdmin?: () => void;
  onOpenStandaloneKiosk?: () => void;
}

type KioskStep = 'attract' | 'catalog' | 'checkout' | 'ticket';
type DiningMode = 'salon' | 'takeaway';

const buildKioskCategories = (): { id: string; label: string; emoji: string; subtitle: string }[] => {
  const storeCats = getStoreCategories().filter((c) => c.id !== 'todos');
  return [
    { id: 'all', label: 'Todo', emoji: '✨', subtitle: 'Favoritos del día' },
    { id: 'half_and_half', label: 'Mitad y Mitad', emoji: '🌓', subtitle: '2 sabores' },
    ...storeCats.map((c) => ({
      id: c.id,
      label: c.label,
      emoji: c.icon || '🏷️',
      subtitle: 'Categoría',
    })),
  ];
};

export const KioskSelfServiceView: React.FC<KioskSelfServiceViewProps> = ({
  embeddedInAdmin = false,
  onExitToAdmin,
  onOpenStandaloneKiosk,
}) => {
  const { products, orders, createOrder } = useOrderCatalog();
  const {
    customization,
    companyInfo,
    activeTenant,
    tenants,
    switchTenant,
    dispatchToast,
    openNoticeModal,
  } = useSettings();

  // =========================================================================
  // KIOSK BUILDER STORE & LIVE SYNC
  // =========================================================================
  const [configStore, setConfigStore] = useState<KioskConfigStore>(() => loadKioskConfigStore());
  const [editorScope, setEditorScope] = useState<'global' | 'branch'>('global');
  const [showBuilderPanel, setShowBuilderPanel] = useState<boolean>(true);
  const [frameMode, setFrameMode] = useState<'totem' | 'expanded'>('totem');

  // Sync across tabs / SSE hydration
  useEffect(() => {
    const onStorage = (e: StorageEvent) => {
      if (e.key === KIOSK_BUILDER_STORAGE_KEY) {
        setConfigStore(loadKioskConfigStore());
      }
    };
    const onCustom = () => {
      setConfigStore(loadKioskConfigStore());
    };
    window.addEventListener('storage', onStorage);
    window.addEventListener(KIOSK_CONFIG_UPDATED_EVENT, onCustom);
    return () => {
      window.removeEventListener('storage', onStorage);
      window.removeEventListener(KIOSK_CONFIG_UPDATED_EVENT, onCustom);
    };
  }, []);

  const tenantResolution = useMemo(
    () => resolveTenantKioskConfig(configStore, activeTenant.id),
    [configStore, activeTenant.id]
  );

  // Active live config used for rendering the kiosk
  const kioskConfig: KioskBuilderConfig = useMemo(() => {
    if (embeddedInAdmin) {
      if (editorScope === 'global') return normalizeKioskConfig(configStore.global);
      return normalizeKioskConfig(configStore.byTenant[activeTenant.id] || configStore.global);
    }
    return tenantResolution.config;
  }, [embeddedInAdmin, editorScope, configStore, activeTenant.id, tenantResolution.config]);

  const handleUpdateKioskConfig = (nextCfg: KioskBuilderConfig) => {
    setConfigStore((prev) => {
      const updated: KioskConfigStore =
        editorScope === 'global'
          ? { ...prev, global: nextCfg, updatedAt: new Date().toISOString() }
          : {
              ...prev,
              byTenant: { ...prev.byTenant, [activeTenant.id]: nextCfg },
              updatedAt: new Date().toISOString(),
            };
      saveKioskConfigStore(updated);
      return updated;
    });
  };

  const handleClearBranchOverride = () => {
    setConfigStore((prev) => {
      const nextByTenant = { ...prev.byTenant };
      delete nextByTenant[activeTenant.id];
      const updated: KioskConfigStore = {
        ...prev,
        byTenant: nextByTenant,
        updatedAt: new Date().toISOString(),
      };
      saveKioskConfigStore(updated);
      return updated;
    });
    dispatchToast(
      'Diseño heredado',
      `${activeTenant.name.replace('Gastro - ', '')} ahora usa la configuración global.`,
      'info'
    );
  };

  const handleResetBuilderDefaults = () => {
    openNoticeModal({
      title: '¿Restablecer diseño del Kiosco?',
      message:
        editorScope === 'global'
          ? 'Se restaurarán el slider, textos, colores y opciones globales del kiosco a sus valores iniciales.'
          : `Se restaurará la configuración personalizada de ${activeTenant.name.replace('Gastro - ', '')}.`,
      tone: 'warning',
      confirmLabel: 'Sí, Restablecer',
      cancelLabel: 'Cancelar',
      onConfirm: () => {
        handleUpdateKioskConfig(normalizeKioskConfig(DEFAULT_KIOSK_BUILDER_CONFIG));
        dispatchToast('Kiosco restablecido', 'Se aplicó la configuración predeterminada.', 'success');
      },
    });
  };

  // =========================================================================
  // RESOLVED VISUAL THEME & SYSTEM TOKENS
  // =========================================================================
  const isSystemDark = useMemo(() => {
    if (customization.themePreference === 'dark') return true;
    if (customization.themePreference === 'light') return false;
    if (typeof document !== 'undefined') {
      return document.documentElement.classList.contains('dark');
    }
    return false;
  }, [customization.themePreference]);

  const isLight =
    kioskConfig.themeMode === 'light'
      ? true
      : kioskConfig.themeMode === 'dark'
      ? false
      : !isSystemDark;

  const accentColor = kioskConfig.useSystemBrandColor
    ? customization.primaryColor || '#ea580c'
    : kioskConfig.customAccentColor || '#ea580c';
  const accentFg = useMemo(() => getAccessibleForeground(accentColor), [accentColor]);

  const resolvedModalStyle =
    kioskConfig.modalStyleOverride === 'system'
      ? customization.modalStyle || 'halo'
      : kioskConfig.modalStyleOverride;

  const radiusCard =
    kioskConfig.roundedStyle === 'sharp'
      ? 'rounded-xl'
      : kioskConfig.roundedStyle === 'pill'
      ? 'rounded-3xl'
      : 'rounded-2xl';
  const radiusBtn =
    kioskConfig.roundedStyle === 'sharp'
      ? 'rounded-lg'
      : kioskConfig.roundedStyle === 'pill'
      ? 'rounded-full'
      : 'rounded-xl';

  // Semantic kiosk surface classes (zero hardcoded amber/zinc brand overrides)
  const kBgCanvas = isLight ? 'bg-[#f6f6f8] text-neutral-950' : 'bg-[#0c0c0f] text-white';
  const kBgHeader = isLight
    ? 'bg-white border-neutral-200 text-neutral-950'
    : 'bg-[#141418] border-white/10 text-white';
  const kBgCard = isLight
    ? 'bg-white border-neutral-200/90 text-neutral-950'
    : 'bg-[#16161b] border-white/10 text-white';
  const kBgSubcard = isLight
    ? 'bg-neutral-100 border-neutral-200 text-neutral-900'
    : 'bg-[#1f1f26] border-white/10 text-neutral-100';
  const kTextMuted = isLight ? 'text-neutral-500' : 'text-neutral-400';

  // =========================================================================
  // CATEGORIES & CATALOG DATA
  // =========================================================================
  const [kioskCategories, setKioskCategories] = useState(buildKioskCategories);
  const [searchQuery, setSearchQuery] = useState('');

  useEffect(() => {
    const syncCats = (e?: Event) => {
      if (e && 'key' in e && (e as StorageEvent).key && (e as StorageEvent).key !== 'kh_product_categories_v1') {
        return;
      }
      setKioskCategories(buildKioskCategories());
    };
    window.addEventListener('storage', syncCats);
    window.addEventListener('kh:categories-updated', syncCats);
    return () => {
      window.removeEventListener('storage', syncCats);
      window.removeEventListener('kh:categories-updated', syncCats);
    };
  }, []);

  // Kiosk workflow state
  const [step, setStep] = useState<KioskStep>('attract');
  const [diningMode, setDiningMode] = useState<DiningMode>('salon');
  const [selectedCategory, setSelectedCategory] = useState<string>('all');
  const [kioskCart, setKioskCart] = useState<OrderItem[]>([]);

  // Attract Loop carousel index
  const [attractSlideIdx, setAttractSlideIdx] = useState(0);

  // Inactivity countdown
  const [idleSecondsLeft, setIdleSecondsLeft] = useState(kioskConfig.inactivityLimitSec);

  // Product Customization Modal state
  const [customizingProduct, setCustomizingProduct] = useState<Product | null>(null);
  const [selectedSizeId, setSelectedSizeId] = useState<string>('');
  const [selectedSubChoices, setSelectedSubChoices] = useState<Record<string, string>>({});
  const [selectedExtras, setSelectedExtras] = useState<Record<string, number>>({});
  const [firstHalfId, setFirstHalfId] = useState<string>('');
  const [secondHalfId, setSecondHalfId] = useState<string>('');
  const [customQty, setCustomQty] = useState<number>(1);
  const [customNotes, setCustomNotes] = useState<string>('');

  // Checkout & Culqi state
  const [customerAlias, setCustomerAlias] = useState<string>('');
  const [customerPhone, setCustomerPhone] = useState<string>('');
  const [invoiceType, setInvoiceType] = useState<InvoiceDocumentType>('boleta_simple');
  const [invoiceDoc, setInvoiceDoc] = useState<string>('');
  const [invoiceBusinessName, setInvoiceBusinessName] = useState<string>('');
  const [isCulqiSandboxOpen, setIsCulqiSandboxOpen] = useState<boolean>(false);
  const [isProcessingCulqi, setIsProcessingCulqi] = useState<boolean>(false);
  const [kioskCulqiFlow, setKioskCulqiFlow] = useState<CulqiPreferredFlow>(() => {
    if (companyInfo.culqiConfig?.billeteraEnabled) return 'billetera_qr';
    if (companyInfo.culqiConfig?.yapeEnabled !== false) return 'yape_express';
    return 'tarjeta';
  });

  // Confirmed Order Ticket state
  const [confirmedOrder, setConfirmedOrder] = useState<{
    order: Order;
    turnCode: string;
    culqiReference: string;
    methodUsed: 'tarjeta' | 'yape' | 'billetera';
  } | null>(null);
  const [ticketResetCountdown, setTicketResetCountdown] = useState<number>(kioskConfig.ticketResetSec);

  // Available products for active branch
  const availableProducts = useMemo(
    () => products.filter((p) => resolveProductAvailability(p, activeTenant.id)),
    [products, activeTenant.id]
  );

  const standardPizzas = useMemo(
    () =>
      availableProducts.filter(
        (p) => p.category === 'pizzas' && p.productType !== 'half_and_half'
      ),
    [availableProducts]
  );

  const filteredProducts = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return availableProducts.filter((p) => {
      const catMatch =
        selectedCategory === 'all'
          ? true
          : selectedCategory === 'half_and_half'
          ? p.productType === 'half_and_half'
          : p.category === selectedCategory;
      if (!catMatch) return false;
      if (!q) return true;
      return (
        p.name.toLowerCase().includes(q) ||
        (p.description || '').toLowerCase().includes(q)
      );
    });
  }, [availableProducts, selectedCategory, searchQuery]);

  // =========================================================================
  // ATTRACT SLIDES / VIDEOS COMPUTATION FROM BUILDER CONFIG
  // =========================================================================
  const activeSlides: KioskMediaSlide[] = useMemo(() => {
    if (kioskConfig.mediaMode === 'catalog') {
      const featured = availableProducts.slice(0, 5);
      if (featured.length > 0) {
        return featured.map((p) => ({
          id: `cat-${p.id}`,
          type: 'image',
          url: p.imageUrl,
          badge: p.badge || 'DESTACADO',
          title: p.name,
          subtitle: p.description,
          enabled: true,
        }));
      }
    }

    const enabledCustom = kioskConfig.slides.filter((s) => s.enabled && s.url.trim());
    if (kioskConfig.mediaMode === 'video') {
      const onlyVideos = enabledCustom.filter((s) => s.type === 'video');
      if (onlyVideos.length > 0) return onlyVideos;
      return [
        {
          id: 'fallback-video',
          type: 'video',
          url: KIOSK_PRESET_VIDEOS[0].url,
          posterUrl: KIOSK_PRESET_VIDEOS[0].posterUrl,
          enabled: true,
        },
      ];
    }

    if (enabledCustom.length > 0) return enabledCustom;

    return [
      {
        id: 'fallback-img',
        type: 'image',
        url: 'https://images.unsplash.com/photo-1628840042765-356cda07504e?auto=format&fit=crop&w=1080&q=85',
        badge: 'AUTOSERVICIO',
        title: companyInfo.commercialName || customization.appName,
        enabled: true,
      },
    ];
  }, [
    kioskConfig.mediaMode,
    kioskConfig.slides,
    availableProducts,
    companyInfo.commercialName,
    customization.appName,
  ]);

  // Clamp slide index if slides list shrinks while editing
  useEffect(() => {
    if (attractSlideIdx >= activeSlides.length) {
      setAttractSlideIdx(0);
    }
  }, [activeSlides.length, attractSlideIdx]);

  // Auto-advance Attract Slider
  useEffect(() => {
    if (step !== 'attract' || activeSlides.length <= 1) return;
    const ms = Math.max(3, kioskConfig.sliderIntervalSec) * 1000;
    const timer = window.setInterval(() => {
      setAttractSlideIdx((prev) => (prev + 1) % activeSlides.length);
    }, ms);
    return () => window.clearInterval(timer);
  }, [step, activeSlides.length, kioskConfig.sliderIntervalSec]);

  const touchActivity = () => {
    setIdleSecondsLeft(kioskConfig.inactivityLimitSec);
  };

  useEffect(() => {
    setIdleSecondsLeft(kioskConfig.inactivityLimitSec);
  }, [kioskConfig.inactivityLimitSec]);

  // Inactivity auto-reset (disabled while actively editing in Admin Builder so it doesn't yank you away)
  useEffect(() => {
    if (
      embeddedInAdmin ||
      step === 'attract' ||
      step === 'ticket' ||
      isCulqiSandboxOpen ||
      isProcessingCulqi
    ) {
      return;
    }
    const timer = window.setInterval(() => {
      setIdleSecondsLeft((prev) => {
        if (prev <= 1) {
          resetKioskSession();
          return kioskConfig.inactivityLimitSec;
        }
        return prev - 1;
      });
    }, 1000);
    return () => window.clearInterval(timer);
  }, [embeddedInAdmin, step, isCulqiSandboxOpen, isProcessingCulqi, kioskConfig.inactivityLimitSec]);

  // Ticket screen auto-reset countdown (only auto-resets in standalone mode)
  useEffect(() => {
    if (step !== 'ticket') return;
    setTicketResetCountdown(kioskConfig.ticketResetSec);
    if (embeddedInAdmin) return;
    const timer = window.setInterval(() => {
      setTicketResetCountdown((prev) => {
        if (prev <= 1) {
          resetKioskSession();
          return kioskConfig.ticketResetSec;
        }
        return prev - 1;
      });
    }, 1000);
    return () => window.clearInterval(timer);
  }, [step, embeddedInAdmin, kioskConfig.ticketResetSec]);

  const resetKioskSession = () => {
    setCustomizingProduct(null);
    setIsCulqiSandboxOpen(false);
    setIsProcessingCulqi(false);
    setKioskCart([]);
    setSelectedCategory('all');
    setSearchQuery('');
    setCustomerAlias('');
    setCustomerPhone('');
    setInvoiceType('boleta_simple');
    setInvoiceDoc('');
    setInvoiceBusinessName('');
    setConfirmedOrder(null);
    setStep('attract');
    setIdleSecondsLeft(kioskConfig.inactivityLimitSec);
  };

  const handleStartOrder = (mode: DiningMode) => {
    setDiningMode(mode);
    setSelectedCategory('all');
    setStep('catalog');
    touchActivity();
  };

  const openProductCustomizer = (product: Product) => {
    touchActivity();
    const enabledSizes = product.sizes.filter((s) => s.enabled);
    const defaultSize =
      enabledSizes.find((s) => s.isDefault) || enabledSizes[0] || undefined;

    const initialChoices: Record<string, string> = {};
    product.subOptions
      .filter((g) => g.enabled)
      .forEach((group) => {
        const visibleChoices = (group.choices || []).filter((c) => !c.hidden);
        const defChoice = visibleChoices.find((c) => c.isDefault || c.isIncluded);
        if (defChoice) initialChoices[group.id] = defChoice.id;
      });

    setSelectedSizeId(defaultSize ? defaultSize.id : '');
    setSelectedSubChoices(initialChoices);
    setSelectedExtras({});
    setFirstHalfId(standardPizzas[0]?.id || '');
    setSecondHalfId(standardPizzas[1]?.id || standardPizzas[0]?.id || '');
    setCustomQty(1);
    setCustomNotes('');
    setCustomizingProduct(product);
  };

  // Compute live price inside Product Customizer
  const customizerPricing = useMemo(() => {
    if (!customizingProduct) return { unitPrice: 0, totalPrice: 0 };

    const sizeObj = customizingProduct.hasSizes
      ? customizingProduct.sizes.find((s) => s.id === selectedSizeId)
      : undefined;

    let base = sizeObj
      ? resolveSizePrice(customizingProduct, sizeObj, activeTenant.id)
      : resolveProductBasePrice(customizingProduct, activeTenant.id);

    if (customizingProduct.productType === 'half_and_half' && firstHalfId && secondHalfId) {
      const p1 = standardPizzas.find((p) => p.id === firstHalfId);
      const p2 = standardPizzas.find((p) => p.id === secondHalfId);
      const p1Size = p1?.hasSizes ? p1.sizes.find((s) => s.id === selectedSizeId) : undefined;
      const p2Size = p2?.hasSizes ? p2.sizes.find((s) => s.id === selectedSizeId) : undefined;
      const p1Price = p1
        ? p1Size
          ? resolveSizePrice(p1, p1Size, activeTenant.id)
          : resolveProductBasePrice(p1, activeTenant.id)
        : base;
      const p2Price = p2
        ? p2Size
          ? resolveSizePrice(p2, p2Size, activeTenant.id)
          : resolveProductBasePrice(p2, activeTenant.id)
        : base;
      base = Math.max(base, p1Price, p2Price);
    }

    let subOptionsDelta = 0;
    customizingProduct.subOptions
      .filter((g) => g.enabled)
      .forEach((group) => {
        const chosenId = selectedSubChoices[group.id];
        const found = group.choices.find((c) => c.id === chosenId);
        if (found && !found.isIncluded) {
          subOptionsDelta += resolveSubOptionPriceDelta(found, activeTenant.id);
        }
      });

    let extrasTotal = 0;
    customizingProduct.allowedExtras
      .filter((e) => e.enabled)
      .forEach((ext) => {
        const qty = selectedExtras[ext.id] || 0;
        if (qty > 0 && !ext.isIncluded) {
          extrasTotal += resolveExtraPrice(customizingProduct, ext, qty, activeTenant.id) * qty;
        }
      });

    const unitPrice = Number((base + subOptionsDelta + extrasTotal).toFixed(2));
    const totalPrice = Number((unitPrice * customQty).toFixed(2));
    return { unitPrice, totalPrice };
  }, [
    customizingProduct,
    selectedSizeId,
    selectedSubChoices,
    selectedExtras,
    firstHalfId,
    secondHalfId,
    customQty,
    standardPizzas,
    activeTenant.id,
  ]);

  const handleConfirmAddProduct = () => {
    if (!customizingProduct) return;
    touchActivity();

    const sizeObj = customizingProduct.hasSizes
      ? customizingProduct.sizes.find((s) => s.id === selectedSizeId)
      : undefined;

    const subOptionSelections: CartSubOptionSelection[] = [];
    customizingProduct.subOptions
      .filter((g) => g.enabled)
      .forEach((group) => {
        const chosenId = selectedSubChoices[group.id];
        const found = group.choices.find((c) => c.id === chosenId);
        if (found) {
          subOptionSelections.push({
            groupId: group.id,
            groupName: group.name,
            choiceId: found.id,
            choiceName: found.name,
            baseChoiceName: found.name,
            priceDelta: found.isIncluded ? 0 : resolveSubOptionPriceDelta(found, activeTenant.id),
            ...(found.isIncluded ? { isIncluded: true, includedQuantity: 1 } : {}),
            ...(group.required ? { isRequiredGroup: true } : {}),
          });
        }
      });

    const cartExtras: CartExtra[] = [];
    customizingProduct.allowedExtras
      .filter((e) => e.enabled)
      .forEach((ext) => {
        const qty = Math.max(ext.isIncluded ? 1 : 0, selectedExtras[ext.id] || 0);
        if (qty > 0) {
          cartExtras.push({
            id: ext.id,
            name: ext.name,
            price: ext.isIncluded ? 0 : resolveExtraPrice(customizingProduct, ext, qty, activeTenant.id),
            quantity: qty,
            ...(ext.isIncluded ? { isIncluded: true, includedQuantity: 1 } : {}),
          });
        }
      });

    let halfAndHalf: HalfAndHalfSelection | undefined;
    if (customizingProduct.productType === 'half_and_half') {
      const p1 = standardPizzas.find((p) => p.id === firstHalfId);
      const p2 = standardPizzas.find((p) => p.id === secondHalfId);
      if (p1 && p2) {
        halfAndHalf = {
          firstHalfId: p1.id,
          firstHalfName: p1.name,
          firstHalfImage: p1.imageUrl,
          secondHalfId: p2.id,
          secondHalfName: p2.name,
          secondHalfImage: p2.imageUrl,
        };
      }
    }

    const newItem: OrderItem = {
      itemId: `kiosk-item-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      productId: customizingProduct.id,
      productName: customizingProduct.name,
      productImage: customizingProduct.imageUrl,
      halfAndHalf,
      size: sizeObj
        ? {
            id: sizeObj.id,
            name: sizeObj.name,
            slices: sizeObj.slices,
            price: sizeObj.price,
          }
        : undefined,
      subOptions: subOptionSelections,
      extras: cartExtras,
      notes: customNotes.trim() || undefined,
      unitPrice: customizerPricing.unitPrice,
      quantity: customQty,
      totalPrice: customizerPricing.totalPrice,
    };

    setKioskCart((prev) => [...prev, newItem]);
    setCustomizingProduct(null);
    dispatchToast(
      'Agregado a tu bandeja',
      `${customQty}x ${customizingProduct.name} listo en tu pedido.`,
      'success'
    );
  };

  const updateCartItemQuantity = (itemId: string, delta: number) => {
    touchActivity();
    setKioskCart((prev) =>
      prev
        .map((item) => {
          if (item.itemId !== itemId) return item;
          const nextQty = item.quantity + delta;
          if (nextQty <= 0) return null;
          return {
            ...item,
            quantity: nextQty,
            totalPrice: Number((item.unitPrice * nextQty).toFixed(2)),
          };
        })
        .filter((i): i is OrderItem => i !== null)
    );
  };

  const upsellItems = useMemo(() => {
    const inCartIds = new Set(kioskCart.map((i) => i.productId));
    return availableProducts
      .filter(
        (p) =>
          !inCartIds.has(p.id) &&
          (p.category === 'bebidas' || p.category === 'entradas' || p.category === 'postres')
      )
      .slice(0, 4);
  }, [availableProducts, kioskCart]);

  const handleQuickUpsellAdd = (product: Product) => {
    touchActivity();
    const defSize = product.hasSizes
      ? product.sizes.find((s) => s.isDefault && s.enabled) || product.sizes.find((s) => s.enabled)
      : undefined;
    const unitPrice = defSize
      ? resolveSizePrice(product, defSize, activeTenant.id)
      : resolveProductBasePrice(product, activeTenant.id);
    const quickItem: OrderItem = {
      itemId: `kiosk-upsell-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      productId: product.id,
      productName: product.name,
      productImage: product.imageUrl,
      size: defSize
        ? {
            id: defSize.id,
            name: defSize.name,
            slices: defSize.slices,
            price: unitPrice,
          }
        : undefined,
      subOptions: [],
      extras: [],
      unitPrice,
      quantity: 1,
      totalPrice: unitPrice,
    };
    setKioskCart((prev) => [...prev, quickItem]);
    dispatchToast('Acompañamiento sumado', `Se agregó ${product.name}.`, 'success');
  };

  const kioskTotalUnits = useMemo(
    () => kioskCart.reduce((acc, item) => acc + item.quantity, 0),
    [kioskCart]
  );

  const kioskSubtotal = useMemo(
    () => Number(kioskCart.reduce((acc, item) => acc + item.totalPrice, 0).toFixed(2)),
    [kioskCart]
  );

  // STRICT CULQI SYNCHRONIZATION
  const finalizeKioskOrderAfterCulqi = (culqiResult: {
    referenceId: string;
    methodUsed: 'tarjeta' | 'yape' | 'billetera';
  }) => {
    const cleanAlias = customerAlias.trim() || 'Cliente Kiosco';
    const turnNumber = `K-${String((orders.length % 900) + 101).padStart(3, '0')}`;

    const created = createOrder({
      channel: diningMode === 'salon' ? 'kiosco-salon' : 'kiosco-takeaway',
      tenantId: activeTenant.id,
      customerDni:
        invoiceType === 'boleta_dni' && invoiceDoc.trim() ? invoiceDoc.trim() : undefined,
      customerName: `${cleanAlias} (${turnNumber})`,
      customerPhone: customerPhone.trim() || 'Kiosco Autoservicio',
      tableNumber:
        diningMode === 'salon' ? `Turno ${turnNumber} (Salón)` : `Turno ${turnNumber} (Llevar)`,
      paymentMethod: 'culqi',
      paymentStatus: 'pagado',
      culqiReference: culqiResult.referenceId,
      invoiceType,
      invoiceDocument:
        invoiceType !== 'boleta_simple' && invoiceDoc.trim() ? invoiceDoc.trim() : undefined,
      invoiceBusinessName:
        invoiceType === 'factura_ruc' && invoiceBusinessName.trim()
          ? invoiceBusinessName.trim()
          : undefined,
      items: kioskCart,
      subtotal: kioskSubtotal,
      deliveryFee: 0,
      discount: 0,
      total: kioskSubtotal,
      estimatedMinutes: 15,
    });

    setConfirmedOrder({
      order: created,
      turnCode: turnNumber,
      culqiReference: culqiResult.referenceId,
      methodUsed: culqiResult.methodUsed,
    });
    setIsCulqiSandboxOpen(false);
    setIsProcessingCulqi(false);
    setKioskCart([]);
    setStep('ticket');

    dispatchToast(
      'Pago aprobado y enviado a cocina',
      `Orden ${created.orderNumber} (${turnNumber}) en preparación.`,
      'success'
    );
  };

  const handleInitiateCulqiPayment = async (e: React.FormEvent) => {
    e.preventDefault();
    touchActivity();

    if (kioskCart.length === 0) return;

    if (!customerAlias.trim()) {
      dispatchToast(
        'Ingresa tu nombre o alias',
        'Lo usaremos para llamarte por pantalla cuando tu pedido esté listo.',
        'warning'
      );
      return;
    }

    if (invoiceType === 'boleta_dni' && invoiceDoc.replace(/\D/g, '').length !== 8) {
      dispatchToast('DNI inválido', 'Para Boleta con DNI ingresa los 8 dígitos válidos.', 'warning');
      return;
    }

    if (
      invoiceType === 'factura_ruc' &&
      (invoiceDoc.replace(/\D/g, '').length !== 11 || !invoiceBusinessName.trim())
    ) {
      dispatchToast(
        'Datos de factura incompletos',
        'Ingresa un RUC válido de 11 dígitos y la Razón Social.',
        'warning'
      );
      return;
    }

    const culqiCfg = companyInfo.culqiConfig;
    const hasRealKey = culqiCfg && isRealCulqiPublicKey(resolveCulqiPublicKey(culqiCfg));

    if (hasRealKey && culqiCfg) {
      setIsProcessingCulqi(true);
      const effectiveFlow: CulqiPreferredFlow =
        kioskCulqiFlow === 'billetera_qr' && kioskSubtotal < 6
          ? culqiCfg.yapeEnabled !== false
            ? 'yape_express'
            : 'tarjeta'
          : kioskCulqiFlow;
      const res = await openOfficialCulqiCheckout({
        config: culqiCfg,
        storeTitle: `${companyInfo.commercialName || customization.appName} — Kiosco`,
        amountSoles: kioskSubtotal,
        accentColor,
        logoUrl: customization.storeHeaderLogo || customization.logoDark,
        customerName: customerAlias.trim() || undefined,
        customerPhone: customerPhone.trim() || undefined,
        preferredFlow: effectiveFlow,
      });
      setIsProcessingCulqi(false);

      if (!res.ok || !res.referenceId) {
        openNoticeModal({
          title: 'Pago con Culqi no completado',
          message:
            res.errorMessage ||
            'El pedido no se envió a cocina porque la transacción fue cancelada o rechazada. Puedes intentar nuevamente.',
          tone: 'warning',
          confirmLabel: 'Reintentar Pago',
          cancelLabel: 'Volver al Pedido',
          onConfirm: () => {},
        });
        return;
      }

      finalizeKioskOrderAfterCulqi({
        referenceId: res.referenceId,
        methodUsed: res.methodUsed || 'tarjeta',
      });
      return;
    }

    setIsCulqiSandboxOpen(true);
  };

  const handleAskCancelOrder = () => {
    touchActivity();
    if (kioskCart.length === 0) {
      resetKioskSession();
      return;
    }
    openNoticeModal({
      title: '¿Cancelar tu pedido actual?',
      message: 'Se vaciará tu bandeja de productos y el tótem volverá a la pantalla de inicio.',
      tone: 'danger',
      confirmLabel: 'Sí, Cancelar',
      cancelLabel: 'Seguir Pidiendo',
      onConfirm: () => resetKioskSession(),
    });
  };

  // Preview helper in Admin Builder to inspect Ticket screen even without paying
  const effectiveTicketData: {
    order: Pick<Order, 'orderNumber' | 'items' | 'total'>;
    turnCode: string;
    culqiReference: string;
    methodUsed: 'tarjeta' | 'yape' | 'billetera';
  } | null = useMemo(() => {
    if (confirmedOrder) return confirmedOrder;
    if (embeddedInAdmin && step === 'ticket') {
      const sampleProd = availableProducts[0];
      const samplePrice = sampleProd ? resolveProductBasePrice(sampleProd, activeTenant.id) : 34.9;
      return {
        turnCode: 'K-104',
        culqiReference: 'chr_live_preview_001',
        methodUsed: 'yape',
        order: {
          orderNumber: '#1042',
          items: [
            {
              itemId: 'sample-1',
              productId: sampleProd?.id || 'p1',
              productName: sampleProd?.name || 'Pizza Americana Familiar',
              productImage: sampleProd?.imageUrl || '',
              subOptions: [],
              extras: [],
              unitPrice: samplePrice,
              quantity: 1,
              totalPrice: samplePrice,
            },
          ],
          total: samplePrice,
        },
      };
    }
    return null;
  }, [confirmedOrder, embeddedInAdmin, step, availableProducts, activeTenant.id]);

  const kioskOrdersTodayCount = useMemo(
    () =>
      orders.filter(
        (o) =>
          (o.channel === 'kiosco-salon' || o.channel === 'kiosco-takeaway') &&
          o.tenantId === activeTenant.id
      ).length,
    [orders, activeTenant.id]
  );

  const culqiCfg = companyInfo.culqiConfig;
  const isLiveKeyConfigured = Boolean(culqiCfg && isRealCulqiPublicKey(culqiCfg.publicKey));
  const currentSlide = activeSlides[attractSlideIdx] || activeSlides[0];
  const branchShortName = activeTenant.name.replace('Gastro - ', '');

  const bothModesEnabled = kioskConfig.enableSalonMode && kioskConfig.enableTakeawayMode;

  // =========================================================================
  // KIOSK DEVICE SCREEN CONTENT (SHARED BETWEEN LIVE PREVIEW & /kiosco)
  // =========================================================================
  const kioskScreenContent = (
    <div
      className={`relative flex flex-col overflow-hidden transition-all duration-300 ${kBgCanvas} ${
        embeddedInAdmin
          ? frameMode === 'totem'
            ? 'w-full max-w-[440px] h-[min(780px,calc(100dvh-13.5rem))] min-h-[540px] rounded-[36px] border-[10px] border-neutral-900 dark:border-neutral-800 shadow-2xl ring-1 ring-black/10 dark:ring-white/10'
            : 'w-full h-[min(780px,calc(100dvh-13.5rem))] min-h-[540px] rounded-2xl border border-erp-border-strong shadow-lg'
          : 'w-full h-dvh max-w-[1600px] mx-auto'
      }`}
    >
      {/* =========================================================
          STEP 1: ATTRACT SCREEN (VIDEO / SLIDER / CATALOG)
         ========================================================= */}
      {step === 'attract' && (
        <div className="relative w-full h-full flex flex-col justify-between overflow-hidden bg-neutral-950 text-white">
          {/* Background Video or Image Slider */}
          <div className="absolute inset-0 overflow-hidden">
            {currentSlide?.type === 'video' ? (
              <video
                key={currentSlide.id + currentSlide.url}
                autoPlay
                loop
                muted={kioskConfig.muteVideos}
                playsInline
                poster={currentSlide.posterUrl}
                className="w-full h-full object-cover transition-opacity duration-500 pointer-events-none"
              >
                <source src={currentSlide.url} />
              </video>
            ) : (
              <img
                key={currentSlide?.id + currentSlide?.url}
                src={currentSlide?.url}
                alt={currentSlide?.title || companyInfo.commercialName || customization.appName}
                className="w-full h-full object-cover transition-all duration-500 pointer-events-none"
              />
            )}

            {/* Dynamic Scrim for WCAG Readability */}
            <div
              className="absolute inset-0 transition-opacity duration-300"
              style={{
                background: `linear-gradient(to top, rgba(9,9,11,${Math.min(
                  0.95,
                  kioskConfig.overlayOpacity / 100 + 0.32
                )}) 0%, rgba(9,9,11,${kioskConfig.overlayOpacity / 100}) 48%, rgba(9,9,11,${
                  Math.max(0.15, (kioskConfig.overlayOpacity / 100) * 0.55)
                }) 100%)`,
              }}
            />
          </div>

          {/* Optional Slider Arrows */}
          {kioskConfig.showSliderArrows && activeSlides.length > 1 && (
            <>
              <button
                type="button"
                aria-label="Slide anterior"
                onClick={() =>
                  setAttractSlideIdx((prev) => (prev - 1 + activeSlides.length) % activeSlides.length)
                }
                className="absolute left-3 top-1/2 -translate-y-1/2 z-20 w-10 h-10 rounded-full bg-black/50 hover:bg-black/75 border border-white/20 text-white flex items-center justify-center backdrop-blur-md transition-colors"
              >
                <ChevronLeft className="w-5 h-5" />
              </button>
              <button
                type="button"
                aria-label="Siguiente slide"
                onClick={() => setAttractSlideIdx((prev) => (prev + 1) % activeSlides.length)}
                className="absolute right-3 top-1/2 -translate-y-1/2 z-20 w-10 h-10 rounded-full bg-black/50 hover:bg-black/75 border border-white/20 text-white flex items-center justify-center backdrop-blur-md transition-colors"
              >
                <ChevronRight className="w-5 h-5" />
              </button>
            </>
          )}

          {/* Top Brand Bar */}
          <header className="relative z-10 p-4 sm:p-5 flex flex-wrap items-center justify-between gap-2.5">
            <div className="flex items-center gap-3 min-w-0">
              {customization.logoDark ? (
                <img
                  src={customization.logoDark}
                  alt={customization.appName}
                  className="block w-11 h-11 rounded-2xl object-cover ring-1 ring-white/25 shrink-0"
                />
              ) : (
                <div
                  className="w-11 h-11 rounded-2xl flex items-center justify-center text-xl font-bold shrink-0"
                  style={{ backgroundColor: accentColor, color: accentFg }}
                >
                  🍕
                </div>
              )}
              <div className="min-w-0">
                {kioskConfig.eyebrowText && (
                  <span
                    className="text-[11px] font-bold uppercase tracking-wider block truncate"
                    style={{ color: accentColor }}
                  >
                    {kioskConfig.eyebrowText}
                  </span>
                )}
                <h1 className="text-base sm:text-lg font-bold text-white tracking-tight leading-tight truncate">
                  {companyInfo.commercialName || customization.appName}
                </h1>
              </div>
            </div>

            <div className="flex items-center gap-2">
              <span className="px-3 py-1.5 rounded-full bg-black/55 backdrop-blur-md border border-white/15 text-xs font-semibold text-white/95 flex items-center gap-1.5 whitespace-nowrap shrink-0">
                <Store className="w-3.5 h-3.5" style={{ color: accentColor }} />
                {branchShortName}
              </span>
              {!embeddedInAdmin && onExitToAdmin && (
                <button
                  type="button"
                  onClick={onExitToAdmin}
                  className="px-2.5 py-1.5 rounded-full bg-black/45 hover:bg-black/75 border border-white/15 text-[11px] font-semibold text-white/80 whitespace-nowrap shrink-0"
                >
                  ERP Admin
                </button>
              )}
            </div>
          </header>

          {/* Bottom Content: Optional Slide Promo + Indicators + Giant Touch CTA Cards */}
          <div className="relative z-10 p-5 sm:p-6 space-y-4 mt-auto">
            {/* Slide Promo Overlay Copy */}
            {(currentSlide?.badge || currentSlide?.title || currentSlide?.subtitle) && (
              <div className="space-y-1.5 text-left">
                {currentSlide.badge && (
                  <span
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-bold tracking-wide"
                    style={{ backgroundColor: accentColor, color: accentFg }}
                  >
                    <Sparkles className="w-3 h-3" />
                    {currentSlide.badge}
                  </span>
                )}
                {currentSlide.title && (
                  <h2 className="text-2xl sm:text-3xl font-bold text-white tracking-tight leading-tight drop-shadow-sm">
                    {currentSlide.title}
                  </h2>
                )}
                {currentSlide.subtitle && (
                  <p className="text-xs sm:text-sm text-white/85 leading-snug max-w-md">
                    {currentSlide.subtitle}
                  </p>
                )}
              </div>
            )}

            {/* Slider Pill Indicators */}
            {kioskConfig.showSliderIndicators && activeSlides.length > 1 && (
              <div className="flex items-center justify-center gap-1.5">
                {activeSlides.map((sl, idx) => {
                  const active = idx === attractSlideIdx;
                  return (
                    <button
                      key={sl.id}
                      type="button"
                      aria-label={`Ver slide ${idx + 1}`}
                      onClick={() => setAttractSlideIdx(idx)}
                      style={active ? { backgroundColor: accentColor } : undefined}
                      className={`h-1.5 rounded-full transition-all ${
                        active ? 'w-7' : 'w-2 bg-white/40 hover:bg-white/70'
                      }`}
                    />
                  );
                })}
              </div>
            )}

            {/* Prompt & Dining Mode Selector */}
            <div className="space-y-3 pt-1">
              {kioskConfig.promptText && (
                <p className="text-xs font-semibold tracking-wide text-center text-white/90">
                  {kioskConfig.promptText}
                </p>
              )}

              <div className={`grid gap-3 ${bothModesEnabled ? 'grid-cols-2' : 'grid-cols-1'}`}>
                {kioskConfig.enableSalonMode && (
                  <button
                    type="button"
                    onClick={() => handleStartOrder('salon')}
                    className={`group p-4 sm:p-5 ${radiusCard} bg-white text-neutral-950 hover:bg-neutral-50 active:scale-[0.98] transition-all shadow-xl flex flex-col items-center text-center gap-2.5 border border-white/80 min-h-[126px] justify-center`}
                  >
                    <div
                      className="w-12 h-12 sm:w-14 sm:h-14 rounded-2xl flex items-center justify-center transition-transform group-hover:scale-105"
                      style={{ backgroundColor: accentColor, color: accentFg }}
                    >
                      <UtensilsCrossed className="w-6 h-6 sm:w-7 sm:h-7" />
                    </div>
                    <div>
                      <span className="text-sm sm:text-base font-bold block leading-tight">
                        {kioskConfig.salonLabel || 'COMER AQUÍ'}
                      </span>
                      {kioskConfig.salonSubtitle && (
                        <span className="text-[11px] font-medium text-neutral-500 block mt-0.5">
                          {kioskConfig.salonSubtitle}
                        </span>
                      )}
                    </div>
                  </button>
                )}

                {kioskConfig.enableTakeawayMode && (
                  <button
                    type="button"
                    onClick={() => handleStartOrder('takeaway')}
                    className={`group p-4 sm:p-5 ${radiusCard} bg-neutral-900/90 text-white hover:bg-neutral-800 active:scale-[0.98] transition-all shadow-xl flex flex-col items-center text-center gap-2.5 border border-white/20 backdrop-blur-md min-h-[126px] justify-center`}
                  >
                    <div
                      className="w-12 h-12 sm:w-14 sm:h-14 rounded-2xl flex items-center justify-center border border-white/15 bg-white/10 transition-transform group-hover:scale-105"
                      style={{ color: accentColor }}
                    >
                      <ShoppingBag className="w-6 h-6 sm:w-7 sm:h-7" />
                    </div>
                    <div>
                      <span className="text-sm sm:text-base font-bold block leading-tight">
                        {kioskConfig.takeawayLabel || 'PARA LLEVAR'}
                      </span>
                      {kioskConfig.takeawaySubtitle && (
                        <span className="text-[11px] font-medium text-neutral-300 block mt-0.5">
                          {kioskConfig.takeawaySubtitle}
                        </span>
                      )}
                    </div>
                  </button>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* =========================================================
          STEP 2: CLEAN TOUCH CATALOG
         ========================================================= */}
      {step === 'catalog' && (
        <div className={`w-full h-full flex flex-col overflow-hidden ${kBgCanvas}`}>
          {/* Top Kiosk Header */}
          <header className={`px-3.5 py-3 border-b flex items-center justify-between gap-2 shrink-0 ${kBgHeader}`}>
            <div className="flex items-center gap-2.5 min-w-0">
              <button
                type="button"
                onClick={handleAskCancelOrder}
                className={`w-10 h-10 ${radiusBtn} border flex items-center justify-center shrink-0 transition-colors ${kBgSubcard}`}
                aria-label="Volver al inicio"
              >
                <ArrowLeft className="w-5 h-5" />
              </button>
              <div className="min-w-0">
                <span className={`text-[11px] font-semibold block truncate ${kTextMuted}`}>
                  {branchShortName}
                </span>
                <h2 className="text-sm sm:text-base font-bold tracking-tight leading-tight truncate">
                  {kioskConfig.catalogTitle || 'Arma tu pedido'}
                </h2>
              </div>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              {bothModesEnabled && (
                <div className={`flex items-center p-0.5 ${radiusBtn} border ${kBgSubcard}`}>
                  <button
                    type="button"
                    onClick={() => setDiningMode('salon')}
                    style={
                      diningMode === 'salon'
                        ? { backgroundColor: accentColor, color: accentFg }
                        : undefined
                    }
                    className={`px-2.5 py-1.5 rounded-lg text-[11px] font-bold flex items-center gap-1 transition-colors whitespace-nowrap shrink-0 ${
                      diningMode === 'salon' ? '' : kTextMuted
                    }`}
                  >
                    <UtensilsCrossed className="w-3 h-3" />
                    <span>Aquí</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setDiningMode('takeaway')}
                    style={
                      diningMode === 'takeaway'
                        ? { backgroundColor: accentColor, color: accentFg }
                        : undefined
                    }
                    className={`px-2.5 py-1.5 rounded-lg text-[11px] font-bold flex items-center gap-1 transition-colors whitespace-nowrap shrink-0 ${
                      diningMode === 'takeaway' ? '' : kTextMuted
                    }`}
                  >
                    <ShoppingBag className="w-3 h-3" />
                    <span>Llevar</span>
                  </button>
                </div>
              )}

              <span
                className={`hidden sm:inline-flex items-center gap-1 px-2 py-1 rounded-lg border text-[11px] font-semibold tabular-nums ${kBgSubcard} ${kTextMuted}`}
                title="Tiempo restante de sesión activa"
              >
                <Clock className="w-3 h-3" style={{ color: accentColor }} />
                {idleSecondsLeft}s
              </span>
            </div>
          </header>

          {/* Body: Left Category Rail + Product Grid */}
          <div className="flex-1 flex min-h-0 overflow-hidden">
            {/* Left Vertical Category Rail */}
            <nav
              aria-label="Categorías del menú"
              className={`w-[84px] sm:w-[112px] border-r p-2 flex flex-col gap-1.5 overflow-y-auto shrink-0 ${kBgHeader}`}
              style={{ overscrollBehavior: 'contain' }}
            >
              {kioskCategories.map((cat) => {
                const isActive = selectedCategory === cat.id;
                return (
                  <button
                    key={cat.id}
                    type="button"
                    onClick={() => {
                      touchActivity();
                      setSelectedCategory(cat.id);
                    }}
                    style={
                      isActive
                        ? { backgroundColor: accentColor, color: accentFg, borderColor: accentColor }
                        : undefined
                    }
                    className={`w-full py-2.5 px-1.5 ${radiusBtn} flex flex-col items-center text-center gap-1 transition-all border ${
                      isActive ? 'font-bold shadow-sm' : `${kBgSubcard} font-medium hover:opacity-90`
                    }`}
                  >
                    <span className="text-xl leading-none">{cat.emoji}</span>
                    <span className="text-[11px] leading-tight line-clamp-2">{cat.label}</span>
                  </button>
                );
              })}
            </nav>

            {/* Right Product Grid Area */}
            <div
              className="flex-1 p-3 sm:p-4 overflow-y-auto space-y-3"
              style={{ overscrollBehavior: 'contain' }}
            >
              {/* Search & Category Count Bar */}
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="text-sm sm:text-base font-bold tracking-tight">
                    {kioskCategories.find((c) => c.id === selectedCategory)?.label || 'Menú'}
                  </h3>
                  <span className={`text-[11px] font-medium tabular-nums ${kTextMuted}`}>
                    {filteredProducts.length} {filteredProducts.length === 1 ? 'opción' : 'opciones'}
                  </span>
                </div>

                {kioskConfig.showSearchBar && (
                  <div className="relative flex-1 min-w-[140px] max-w-[240px]">
                    <Search className={`w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 ${kTextMuted}`} />
                    <input
                      type="text"
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      placeholder="Buscar..."
                      className={`w-full pl-8 pr-7 py-1.5 text-xs border ${radiusBtn} focus:outline-none ${kBgCard}`}
                    />
                    {searchQuery && (
                      <button
                        type="button"
                        onClick={() => setSearchQuery('')}
                        aria-label="Limpiar búsqueda"
                        className={`absolute right-2 top-1/2 -translate-y-1/2 ${kTextMuted}`}
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                )}
              </div>

              {/* Products Grid */}
              <div
                className={`grid gap-3 pb-4 ${
                  embeddedInAdmin && frameMode === 'totem'
                    ? kioskConfig.totemColumns === 1
                      ? 'grid-cols-1'
                      : 'grid-cols-2'
                    : 'grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4'
                }`}
              >
                {filteredProducts.map((product) => {
                  const minPrice =
                    product.productType !== 'apparel' && product.hasSizes
                      ? Math.min(
                          ...product.sizes
                            .filter((s) => s.enabled)
                            .map((s) => resolveSizePrice(product, s, activeTenant?.id))
                        )
                      : resolveProductBasePrice(product, activeTenant?.id);
                  const displayPrice = Number.isFinite(minPrice)
                    ? minPrice
                    : resolveProductBasePrice(product, activeTenant?.id);

                  return (
                    <div
                      key={product.id}
                      onClick={() => openProductCustomizer(product)}
                      role="button"
                      tabIndex={0}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          openProductCustomizer(product);
                        }
                      }}
                      className={`group ${radiusCard} border overflow-hidden flex flex-col justify-between transition-all active:scale-[0.98] cursor-pointer ${kBgCard}`}
                    >
                      <div>
                        <div
                          className="relative w-full bg-neutral-200 dark:bg-neutral-800 overflow-hidden"
                          style={{ aspectRatio: '16 / 10' }}
                        >
                          <img
                            src={product.imageUrl}
                            alt={product.name}
                            loading="lazy"
                            className="block w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                          />
                          {kioskConfig.showProductBadges && product.badge && (
                            <span
                              className="absolute top-2 left-2 px-2 py-0.5 rounded-full text-[10px] font-bold"
                              style={{ backgroundColor: accentColor, color: accentFg }}
                            >
                              {product.badge}
                            </span>
                          )}
                          {product.productType === 'half_and_half' && (
                            <span className="absolute bottom-2 right-2 px-2 py-0.5 rounded-md bg-black/75 text-white text-[10px] font-bold">
                              2 Sabores
                            </span>
                          )}
                        </div>

                        <div className="p-2.5 sm:p-3 space-y-1">
                          <h4 className="text-xs sm:text-sm font-bold leading-snug line-clamp-1">
                            {product.name}
                          </h4>
                          {kioskConfig.showProductDescriptions && product.description && (
                            <p className={`text-[11px] line-clamp-2 leading-snug ${kTextMuted}`}>
                              {product.description}
                            </p>
                          )}
                        </div>
                      </div>

                      <div className="px-2.5 sm:px-3 pb-2.5 sm:pb-3 pt-1 flex items-center justify-between gap-2">
                        <div>
                          <span className={`text-[10px] font-medium block ${kTextMuted}`}>
                            {product.hasSizes ? 'Desde' : 'Precio'}
                          </span>
                          <span className="text-sm sm:text-base font-bold tabular-nums">
                            S/ {displayPrice.toFixed(2)}
                          </span>
                        </div>

                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            openProductCustomizer(product);
                          }}
                          style={{ backgroundColor: accentColor, color: accentFg }}
                          className={`px-3 py-2 ${radiusBtn} text-xs font-bold flex items-center gap-1 whitespace-nowrap shrink-0`}
                        >
                          <Plus className="w-3.5 h-3.5" />
                          <span>Elegir</span>
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>

          {/* Bottom Tray Bar */}
          <footer className={`border-t p-3 space-y-2.5 shrink-0 ${kBgHeader}`}>
            {kioskCart.length > 0 ? (
              <>
                <div className="flex items-center gap-2 overflow-x-auto pb-0.5 no-scrollbar">
                  {kioskCart.map((item) => (
                    <div
                      key={item.itemId}
                      className={`flex items-center gap-2 pl-2 pr-2 py-1.5 ${radiusBtn} border shrink-0 ${kBgSubcard}`}
                    >
                      <img
                        src={item.productImage}
                        alt={item.productName}
                        className="block w-8 h-8 rounded-lg object-cover shrink-0"
                      />
                      <div className="text-left">
                        <span className="text-[11px] font-bold block max-w-[110px] truncate">
                          {item.quantity}x {item.productName}
                        </span>
                        <span className={`text-[10px] font-semibold tabular-nums block ${kTextMuted}`}>
                          S/ {item.totalPrice.toFixed(2)}
                        </span>
                      </div>
                      <div className="flex items-center gap-1 pl-1">
                        <button
                          type="button"
                          onClick={() => updateCartItemQuantity(item.itemId, -1)}
                          aria-label="Disminuir cantidad"
                          className={`w-6 h-6 rounded-md border flex items-center justify-center ${kBgCard}`}
                        >
                          <Minus className="w-3 h-3" />
                        </button>
                        <button
                          type="button"
                          onClick={() => updateCartItemQuantity(item.itemId, 1)}
                          aria-label="Aumentar cantidad"
                          className={`w-6 h-6 rounded-md border flex items-center justify-center ${kBgCard}`}
                        >
                          <Plus className="w-3 h-3" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>

                <div className="flex items-center justify-between gap-2">
                  <div>
                    <span className={`text-[11px] font-medium block ${kTextMuted}`}>
                      Bandeja ({kioskTotalUnits})
                    </span>
                    <span className="text-xl font-bold tabular-nums">
                      S/ {kioskSubtotal.toFixed(2)}
                    </span>
                  </div>

                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={handleAskCancelOrder}
                      className={`px-3 py-3 ${radiusBtn} border text-xs font-semibold whitespace-nowrap shrink-0 ${kBgSubcard}`}
                    >
                      Cancelar
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        touchActivity();
                        setStep('checkout');
                      }}
                      style={{ backgroundColor: accentColor, color: accentFg }}
                      className={`px-4 py-3 ${radiusBtn} text-xs sm:text-sm font-bold flex items-center gap-1.5 whitespace-nowrap shrink-0 active:scale-[0.98] transition-transform`}
                    >
                      <span>Revisar y Pagar</span>
                      <ChevronRight className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              </>
            ) : (
              <div className="flex items-center justify-between gap-3 py-0.5">
                <div className={`flex items-center gap-2 text-xs font-medium ${kTextMuted}`}>
                  <Pizza className="w-4 h-4 shrink-0" style={{ color: accentColor }} />
                  <span>Toca cualquier producto para personalizarlo.</span>
                </div>
                <button
                  type="button"
                  onClick={() => setStep('attract')}
                  className={`px-3 py-1.5 ${radiusBtn} border text-xs font-semibold whitespace-nowrap shrink-0 ${kBgSubcard}`}
                >
                  Inicio
                </button>
              </div>
            )}
          </footer>
        </div>
      )}

      {/* =========================================================
          STEP 3: CHECKOUT & CULQI PAYMENT
         ========================================================= */}
      {step === 'checkout' && (
        <div className={`w-full h-full flex flex-col overflow-hidden ${kBgCanvas}`}>
          <header className={`px-4 py-3 border-b flex items-center justify-between gap-2 shrink-0 ${kBgHeader}`}>
            <button
              type="button"
              onClick={() => setStep('catalog')}
              className={`px-3 py-2 ${radiusBtn} border text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap shrink-0 ${kBgSubcard}`}
            >
              <ArrowLeft className="w-4 h-4" />
              <span>Seguir pidiendo</span>
            </button>

            <div className="text-right min-w-0">
              <span className={`text-[10px] font-semibold uppercase tracking-wider block ${kTextMuted}`}>
                Paso final • Culqi
              </span>
              <h2 className="text-sm font-bold truncate">Confirma y paga</h2>
            </div>
          </header>

          <form
            id="kiosk-culqi-checkout-form"
            onSubmit={handleInitiateCulqiPayment}
            className="flex-1 overflow-y-auto p-4 space-y-4"
            style={{ overscrollBehavior: 'contain' }}
          >
            {/* 1. Order Summary */}
            <section className={`${radiusCard} border p-3.5 space-y-3 ${kBgCard}`}>
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-xs font-bold uppercase tracking-wider flex items-center gap-1.5">
                  <Receipt className="w-4 h-4" style={{ color: accentColor }} />
                  <span>Tu bandeja ({kioskTotalUnits})</span>
                </h3>
                <span className={`px-2.5 py-0.5 rounded-full text-[11px] font-semibold border ${kBgSubcard}`}>
                  {diningMode === 'salon' ? 'Comer aquí' : 'Para llevar'}
                </span>
              </div>

              {kioskCart.length === 0 ? (
                <p className={`text-xs py-2 ${kTextMuted}`}>
                  Aún no agregas productos. Vuelve al catálogo para seleccionar tu pedido.
                </p>
              ) : (
                <div className="divide-y divide-black/10 dark:divide-white/10">
                  {kioskCart.map((item) => (
                    <div key={item.itemId} className="py-2.5 flex items-start justify-between gap-3">
                      <div className="flex items-start gap-2.5 min-w-0">
                        <img
                          src={item.productImage}
                          alt={item.productName}
                          className="block w-11 h-11 rounded-xl object-cover shrink-0"
                        />
                        <div className="min-w-0">
                          <h4 className="text-xs sm:text-sm font-bold truncate">{item.productName}</h4>
                          {item.size && (
                            <span className={`text-[11px] font-semibold block ${kTextMuted}`}>
                              {item.size.name}
                            </span>
                          )}
                          {item.halfAndHalf && (
                            <span className={`text-[11px] block ${kTextMuted}`}>
                              1/2 {item.halfAndHalf.firstHalfName} + 1/2 {item.halfAndHalf.secondHalfName}
                            </span>
                          )}
                          <OrderItemBreakdown
                            subOptions={item.subOptions}
                            extras={item.extras}
                            variant="compact"
                            className="mt-1"
                          />
                        </div>
                      </div>

                      <div className="flex flex-col items-end gap-1.5 shrink-0">
                        <span className="text-sm font-bold tabular-nums">
                          S/ {item.totalPrice.toFixed(2)}
                        </span>
                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => updateCartItemQuantity(item.itemId, -1)}
                            aria-label="Restar unidad"
                            className={`w-7 h-7 rounded-lg border flex items-center justify-center ${kBgSubcard}`}
                          >
                            {item.quantity === 1 ? (
                              <Trash2 className="w-3.5 h-3.5 text-rose-500" />
                            ) : (
                              <Minus className="w-3.5 h-3.5" />
                            )}
                          </button>
                          <span className="w-5 text-center text-xs font-bold tabular-nums">
                            {item.quantity}
                          </span>
                          <button
                            type="button"
                            onClick={() => updateCartItemQuantity(item.itemId, 1)}
                            aria-label="Sumar unidad"
                            className={`w-7 h-7 rounded-lg border flex items-center justify-center ${kBgSubcard}`}
                          >
                            <Plus className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </section>

            {/* 2. Optional 1-Tap Upsell */}
            {kioskConfig.showUpsellInCheckout && upsellItems.length > 0 && (
              <section className={`${radiusCard} border p-3.5 space-y-2.5 ${kBgCard}`}>
                <span className="text-xs font-bold flex items-center gap-1.5">
                  <Flame className="w-4 h-4" style={{ color: accentColor }} />
                  <span>¿Agregas un acompañamiento en 1 toque?</span>
                </span>
                <div className="grid grid-cols-2 gap-2">
                  {upsellItems.map((up) => {
                    const price = up.hasSizes
                      ? up.sizes.find((s) => s.enabled)?.price ?? up.basePrice
                      : up.basePrice;
                    return (
                      <button
                        key={up.id}
                        type="button"
                        onClick={() => handleQuickUpsellAdd(up)}
                        className={`p-2 ${radiusBtn} border flex items-center gap-2 text-left transition-transform active:scale-95 ${kBgSubcard}`}
                      >
                        <img
                          src={up.imageUrl}
                          alt={up.name}
                          className="block w-10 h-10 rounded-lg object-cover shrink-0"
                        />
                        <div className="min-w-0 flex-1">
                          <span className="text-xs font-bold truncate block">{up.name}</span>
                          <span
                            className="text-[11px] font-bold tabular-nums block"
                            style={{ color: accentColor }}
                          >
                            + S/ {price.toFixed(2)}
                          </span>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </section>
            )}

            {/* 3. Customer Name & Invoice */}
            <section className={`${radiusCard} border p-4 space-y-3 ${kBgCard}`}>
              <div>
                <label htmlFor="kiosk-customer-alias" className="block text-xs font-bold mb-1.5">
                  ¿Con qué nombre te llamamos? *
                </label>
                <input
                  id="kiosk-customer-alias"
                  type="text"
                  required
                  placeholder="Ej. César, Familia Pérez..."
                  value={customerAlias}
                  onChange={(e) => setCustomerAlias(e.target.value)}
                  className={`w-full px-3.5 py-2.5 ${radiusBtn} border text-base sm:text-sm font-medium focus:outline-none ${kBgSubcard}`}
                />
              </div>

              <div>
                <label
                  htmlFor="kiosk-customer-phone"
                  className={`block text-xs font-semibold mb-1 ${kTextMuted}`}
                >
                  WhatsApp / Celular (Opcional)
                </label>
                <input
                  id="kiosk-customer-phone"
                  type="tel"
                  inputMode="numeric"
                  placeholder="999 888 777"
                  value={customerPhone}
                  onChange={(e) => setCustomerPhone(e.target.value)}
                  className={`w-full px-3.5 py-2.5 ${radiusBtn} border text-base sm:text-sm font-medium focus:outline-none ${kBgSubcard}`}
                />
              </div>

              {kioskConfig.allowInvoiceSelection && (
                <div className="space-y-2 pt-1">
                  <span className="block text-xs font-bold">Comprobante electrónico</span>
                  <div className="grid grid-cols-3 gap-1.5">
                    {(
                      [
                        { id: 'boleta_simple', label: 'Boleta' },
                        { id: 'boleta_dni', label: 'Boleta DNI' },
                        { id: 'factura_ruc', label: 'Factura RUC' },
                      ] as { id: InvoiceDocumentType; label: string }[]
                    ).map((docOpt) => {
                      const active = invoiceType === docOpt.id;
                      return (
                        <button
                          key={docOpt.id}
                          type="button"
                          onClick={() => setInvoiceType(docOpt.id)}
                          style={
                            active
                              ? { backgroundColor: accentColor, color: accentFg, borderColor: accentColor }
                              : undefined
                          }
                          className={`py-2 px-2 ${radiusBtn} text-xs font-bold border transition-colors whitespace-nowrap shrink-0 ${
                            active ? '' : kBgSubcard
                          }`}
                        >
                          {docOpt.label}
                        </button>
                      );
                    })}
                  </div>

                  {invoiceType === 'boleta_dni' && (
                    <input
                      type="text"
                      inputMode="numeric"
                      maxLength={8}
                      placeholder="Número de DNI (8 dígitos)"
                      value={invoiceDoc}
                      onChange={(e) => setInvoiceDoc(e.target.value.replace(/\D/g, '').slice(0, 8))}
                      className={`w-full px-3.5 py-2.5 ${radiusBtn} border text-base sm:text-sm font-medium focus:outline-none ${kBgSubcard}`}
                    />
                  )}

                  {invoiceType === 'factura_ruc' && (
                    <div className="space-y-2">
                      <input
                        type="text"
                        inputMode="numeric"
                        maxLength={11}
                        placeholder="Número de RUC (11 dígitos)"
                        value={invoiceDoc}
                        onChange={(e) =>
                          setInvoiceDoc(e.target.value.replace(/\D/g, '').slice(0, 11))
                        }
                        className={`w-full px-3.5 py-2.5 ${radiusBtn} border text-base sm:text-sm font-medium focus:outline-none ${kBgSubcard}`}
                      />
                      <input
                        type="text"
                        placeholder="Razón Social"
                        value={invoiceBusinessName}
                        onChange={(e) => setInvoiceBusinessName(e.target.value)}
                        className={`w-full px-3.5 py-2.5 ${radiusBtn} border text-base sm:text-sm font-medium focus:outline-none ${kBgSubcard}`}
                      />
                    </div>
                  )}
                </div>
              )}
            </section>

            {/* 4. Selector rápido de método Culqi en Kiosco */}
            <section className={`${radiusCard} border p-3.5 space-y-2.5 ${kBgSubcard}`}>
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Lock className="w-4 h-4 text-emerald-500 shrink-0" />
                  <span className="text-xs font-bold">Elige cómo pagar en Culqi</span>
                </div>
                <span className="text-[10px] font-bold text-emerald-600 dark:text-emerald-400">
                  Confirmación al instante
                </span>
              </div>
              <div className="grid grid-cols-3 gap-1.5">
                {Boolean(companyInfo.culqiConfig?.billeteraEnabled) && (
                  <button
                    type="button"
                    disabled={kioskSubtotal < 6}
                    onClick={() => setKioskCulqiFlow('billetera_qr')}
                    className={`py-2.5 px-2 ${radiusBtn} text-xs font-extrabold border transition-all whitespace-nowrap disabled:opacity-45 ${
                      kioskCulqiFlow === 'billetera_qr' && kioskSubtotal >= 6
                        ? 'bg-cyan-600 text-white border-cyan-600 shadow-sm'
                        : kBgSubcard
                    }`}
                  >
                    Plin / QR
                  </button>
                )}
                {companyInfo.culqiConfig?.yapeEnabled !== false && (
                  <button
                    type="button"
                    onClick={() => setKioskCulqiFlow('yape_express')}
                    className={`py-2.5 px-2 ${radiusBtn} text-xs font-extrabold border transition-all whitespace-nowrap ${
                      kioskCulqiFlow === 'yape_express'
                        ? 'bg-[#742384] text-white border-[#742384] shadow-sm'
                        : kBgSubcard
                    }`}
                  >
                    Yape Rápido
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setKioskCulqiFlow('tarjeta')}
                  className={`py-2.5 px-2 ${radiusBtn} text-xs font-extrabold border transition-all whitespace-nowrap ${
                    kioskCulqiFlow === 'tarjeta'
                      ? 'bg-zinc-900 dark:bg-white text-white dark:text-zinc-900 border-zinc-900 dark:border-white shadow-sm'
                      : kBgSubcard
                  }`}
                >
                  Tarjeta
                </button>
              </div>
              <p className={`text-[11px] leading-relaxed ${kTextMuted}`}>
                Tu pedido ingresa a cocina automáticamente apenas se confirma el pago.
              </p>
            </section>
          </form>

          {/* Bottom Pay Bar */}
          <footer className={`border-t p-4 space-y-2.5 shrink-0 ${kBgHeader}`}>
            <div className="flex items-center justify-between">
              <span className={`text-xs font-semibold ${kTextMuted}`}>Total a pagar</span>
              <span className="text-2xl font-bold tabular-nums">
                S/ {kioskSubtotal.toFixed(2)}
              </span>
            </div>

            <button
              type="submit"
              form="kiosk-culqi-checkout-form"
              disabled={isProcessingCulqi || kioskCart.length === 0}
              style={{ backgroundColor: accentColor, color: accentFg }}
              className={`w-full py-3.5 px-5 ${radiusBtn} text-sm sm:text-base font-bold flex items-center justify-center gap-2 whitespace-nowrap shrink-0 active:scale-[0.99] disabled:opacity-45 transition-all`}
            >
              <CreditCard className="w-5 h-5" />
              <span>
                {isProcessingCulqi
                  ? 'Conectando con Culqi...'
                  : `Pagar S/ ${kioskSubtotal.toFixed(2)} con Culqi`}
              </span>
            </button>
          </footer>
        </div>
      )}

      {/* =========================================================
          STEP 4: TURN TICKET SCREEN
         ========================================================= */}
      {step === 'ticket' && effectiveTicketData && (
        <div className={`w-full h-full flex flex-col justify-between p-5 text-center overflow-y-auto ${kBgCanvas}`}>
          <div className="my-auto space-y-4 max-w-sm mx-auto w-full">
            <div className="w-14 h-14 rounded-2xl bg-emerald-500/15 border border-emerald-500/30 text-emerald-500 flex items-center justify-center mx-auto">
              <CheckCircle2 className="w-8 h-8" />
            </div>

            <div className="space-y-1">
              <span className="inline-block px-3 py-0.5 rounded-full bg-emerald-500/15 text-emerald-600 dark:text-emerald-300 border border-emerald-500/25 text-[11px] font-bold">
                Pago aprobado • Enviado a cocina
              </span>
              <h2 className="text-xl font-bold pt-1">
                ¡Gracias, {customerAlias || 'Cliente'}!
              </h2>
              <p className={`text-xs ${kTextMuted}`}>
                Tu pedido está en preparación en {branchShortName}.
              </p>
            </div>

            {/* Ticket Card */}
            <div
              className={`${radiusCard} bg-white text-neutral-950 p-5 shadow-lg space-y-3.5 border-2`}
              style={{ borderColor: accentColor }}
            >
              <div className="border-b border-dashed border-neutral-300 pb-3">
                <span className="text-[11px] font-bold uppercase tracking-wider text-neutral-500 block">
                  Número de turno
                </span>
                <div className="text-5xl font-bold tracking-tight tabular-nums mt-1">
                  {effectiveTicketData.turnCode}
                </div>
                <span className="inline-block mt-1 px-2.5 py-0.5 rounded-md bg-neutral-100 text-[11px] font-semibold text-neutral-700">
                  Orden {effectiveTicketData.order.orderNumber} •{' '}
                  {diningMode === 'salon' ? 'Comer aquí' : 'Para llevar'}
                </span>
              </div>

              <div className="text-left space-y-1.5 text-xs">
                {effectiveTicketData.order.items.map((it) => (
                  <div key={it.itemId} className="flex items-center justify-between font-semibold">
                    <span className="truncate pr-2">
                      {it.quantity}x {it.productName}
                    </span>
                    <span className="shrink-0 tabular-nums">S/ {it.totalPrice.toFixed(2)}</span>
                  </div>
                ))}
              </div>

              <div className="border-t border-dashed border-neutral-300 pt-2.5 flex items-center justify-between text-sm font-bold">
                <span>Total pagado</span>
                <span className="text-base text-emerald-700 tabular-nums">
                  S/ {effectiveTicketData.order.total.toFixed(2)}
                </span>
              </div>

              <div className="text-[10px] font-mono text-neutral-500 bg-neutral-100 rounded-lg p-2 truncate">
                Ref. Culqi ({effectiveTicketData.methodUsed.toUpperCase()}):{' '}
                {effectiveTicketData.culqiReference}
              </div>
            </div>

            <div className="flex flex-col sm:flex-row items-center justify-center gap-2.5 pt-1">
              <button
                type="button"
                onClick={() => window.print()}
                className={`w-full sm:w-auto px-4 py-3 ${radiusBtn} border text-xs font-bold flex items-center justify-center gap-1.5 whitespace-nowrap shrink-0 ${kBgCard}`}
              >
                <Printer className="w-4 h-4" style={{ color: accentColor }} />
                <span>Imprimir ticket</span>
              </button>

              <button
                type="button"
                onClick={resetKioskSession}
                style={{ backgroundColor: accentColor, color: accentFg }}
                className={`w-full sm:w-auto px-5 py-3 ${radiusBtn} text-xs font-bold flex items-center justify-center gap-1.5 whitespace-nowrap shrink-0 tabular-nums`}
              >
                <RotateCcw className="w-4 h-4" />
                <span>Nuevo pedido ({ticketResetCountdown}s)</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );

  // =========================================================================
  // MAIN RENDER: ADMIN BUILDER WORKSPACE vs STANDALONE /kiosco
  // =========================================================================
  return (
    <div
      onClick={touchActivity}
      className={`w-full select-none ${
        embeddedInAdmin
          ? 'min-h-[calc(100dvh-4.5rem)] flex flex-col gap-4'
          : 'h-dvh bg-[#0c0c0f] flex items-center justify-center overflow-hidden'
      }`}
      style={{ fontFamily: customization.fontFamily }}
    >
      {!embeddedInAdmin && <ToastContainer />}
      {!embeddedInAdmin && <SystemNoticeModal />}
      <SeasonalOverlay surface="kiosk" />

      {embeddedInAdmin ? (
        <>
          {/* ERP Builder Top Header (Linear/Stripe System Style) */}
          <div className="saas-card p-3.5 sm:p-4 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-10 h-10 rounded-xl bg-brand-500/10 text-brand-600 dark:text-brand-400 border border-brand-500/20 flex items-center justify-center shrink-0">
                <Smartphone className="w-5 h-5" />
              </div>
              <div className="min-w-0">
                <div className="flex items-center gap-2 flex-wrap">
                  <h1 className="text-base sm:text-lg font-bold tracking-tight text-erp-text truncate">
                    Constructor de Kiosco
                  </h1>
                  <StatusBadge
                    tone="success"
                    withDot
                    label={`Culqi ${isLiveKeyConfigured ? 'Live' : 'Terminal v4'}`}
                  />
                  <StatusBadge
                    tone="neutral"
                    label={
                      <span className="tabular-nums">Órdenes hoy: {kioskOrdersTodayCount}</span>
                    }
                  />
                </div>
                <p className="text-xs text-erp-muted truncate">
                  Personaliza videos, slider, tema y modales con previsualización en tiempo real.
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <OfflineStatusBadge />

              {/* Branch Selector */}
              <div className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-erp-subcard border border-erp-border text-xs font-semibold">
                <Store className="w-3.5 h-3.5 text-brand-500 shrink-0" />
                <select
                  aria-label="Sucursal del Kiosco"
                  value={activeTenant.id}
                  onChange={(e) => switchTenant(e.target.value)}
                  className="bg-transparent text-erp-text font-semibold focus:outline-none cursor-pointer"
                >
                  {tenants.map((t) => (
                    <option
                      key={t.id}
                      value={t.id}
                      className="bg-erp-card text-erp-text"
                    >
                      {t.name.replace('Gastro - ', '')}
                    </option>
                  ))}
                </select>
              </div>

              <button
                type="button"
                onClick={() => setShowBuilderPanel((v) => !v)}
                className="saas-btn-secondary px-3 py-1.5 text-xs flex items-center gap-1.5 whitespace-nowrap shrink-0"
              >
                {showBuilderPanel ? (
                  <>
                    <PanelLeftClose className="w-3.5 h-3.5" />
                    <span>Ocultar editor</span>
                  </>
                ) : (
                  <>
                    <PanelLeftOpen className="w-3.5 h-3.5" />
                    <span>Mostrar editor</span>
                  </>
                )}
              </button>

              <button
                type="button"
                onClick={() => setFrameMode((m) => (m === 'totem' ? 'expanded' : 'totem'))}
                className="saas-btn-secondary px-3 py-1.5 text-xs flex items-center gap-1.5 whitespace-nowrap shrink-0"
              >
                {frameMode === 'totem' ? (
                  <>
                    <Maximize2 className="w-3.5 h-3.5" />
                    <span>Expandir</span>
                  </>
                ) : (
                  <>
                    <Minimize2 className="w-3.5 h-3.5" />
                    <span>Tótem 9:16</span>
                  </>
                )}
              </button>

              {onOpenStandaloneKiosk && (
                <button
                  type="button"
                  onClick={onOpenStandaloneKiosk}
                  className="saas-btn-primary px-3.5 py-1.5 text-xs flex items-center gap-1.5 whitespace-nowrap shrink-0"
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                  <span>Abrir /kiosco</span>
                </button>
              )}
            </div>
          </div>

          {/* Split Workspace: Left Builder Controls + Right Live Preview */}
          <div className="flex-1 flex flex-col lg:flex-row gap-4 min-h-0">
            {showBuilderPanel && (
              <div className="w-full lg:w-[390px] xl:w-[420px] shrink-0 lg:h-[min(860px,calc(100dvh-10rem))]">
                <KioskBuilderSidebar
                  config={kioskConfig}
                  onChange={handleUpdateKioskConfig}
                  scope={editorScope}
                  hasBranchOverride={tenantResolution.isBranchOverride}
                  branchName={branchShortName}
                  onChangeScope={setEditorScope}
                  onClearBranchOverride={handleClearBranchOverride}
                  onResetDefaults={handleResetBuilderDefaults}
                  onJumpToStep={(targetStep) => setStep(targetStep)}
                  onPreviewModal={() => {
                    const sample = availableProducts[0];
                    if (sample) {
                      setStep('catalog');
                      openProductCustomizer(sample);
                    }
                  }}
                  systemPrimaryColor={customization.primaryColor || '#ea580c'}
                  systemModalStyle={customization.modalStyle || 'halo'}
                />
              </div>
            )}

            {/* Right Live Preview Stage */}
            <div className="flex-1 saas-card p-3 sm:p-4 flex flex-col items-center gap-3 min-w-0 bg-erp-subcard/40">
              {/* Live Screen Switcher Pills */}
              <div className="w-full flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-erp-border">
                <div className="flex items-center gap-1.5 flex-wrap">
                  <span className="text-[11px] font-semibold text-erp-muted mr-1">
                    Vista en vivo:
                  </span>
                  {(
                    [
                      { id: 'attract', label: 'Inicio' },
                      { id: 'catalog', label: 'Catálogo' },
                      { id: 'checkout', label: 'Pago' },
                      { id: 'ticket', label: 'Ticket' },
                    ] as { id: KioskStep; label: string }[]
                  ).map((s) => (
                    <button
                      key={s.id}
                      type="button"
                      onClick={() => setStep(s.id)}
                      className={`px-2.5 py-1 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap ${
                        step === s.id
                          ? 'bg-brand-500 text-brand-foreground'
                          : 'bg-erp-card border border-erp-border text-erp-muted hover:text-erp-text'
                      }`}
                    >
                      {s.label}
                    </button>
                  ))}
                  {availableProducts[0] && (
                    <button
                      type="button"
                      onClick={() => {
                        setStep('catalog');
                        openProductCustomizer(availableProducts[0]);
                      }}
                      className="px-2.5 py-1 rounded-lg text-xs font-semibold bg-erp-card border border-erp-border text-erp-text hover:border-brand-500 transition-colors whitespace-nowrap"
                    >
                      Probar modal
                    </button>
                  )}
                </div>

                <StatusBadge
                  tone="brand"
                  withDot
                  label={frameMode === 'totem' ? 'Tótem 9:16' : 'Pantalla completa'}
                />
              </div>

              {/* Actual Live Kiosk Frame */}
              <div className="flex-1 w-full flex items-center justify-center py-1">
                {kioskScreenContent}
              </div>
            </div>
          </div>
        </>
      ) : (
        kioskScreenContent
      )}

      {/* =========================================================
          REDESIGNED PRODUCT CUSTOMIZER MODAL
         ========================================================= */}
      <KioskProductCustomizerModal
        product={customizingProduct}
        tenantId={activeTenant.id}
        standardPizzas={standardPizzas}
        selectedSizeId={selectedSizeId}
        onSelectSizeId={setSelectedSizeId}
        selectedSubChoices={selectedSubChoices}
        onSelectSubChoice={(groupId, choiceId) =>
          setSelectedSubChoices((prev) => ({ ...prev, [groupId]: choiceId }))
        }
        selectedExtras={selectedExtras}
        onChangeExtraQty={(extraId, delta) =>
          setSelectedExtras((prev) => ({
            ...prev,
            [extraId]: Math.max(0, (prev[extraId] || 0) + delta),
          }))
        }
        firstHalfId={firstHalfId}
        onSelectFirstHalfId={setFirstHalfId}
        secondHalfId={secondHalfId}
        onSelectSecondHalfId={setSecondHalfId}
        customQty={customQty}
        onChangeQty={(delta) => setCustomQty((q) => Math.max(1, q + delta))}
        customNotes={customNotes}
        onChangeNotes={setCustomNotes}
        unitPrice={customizerPricing.unitPrice}
        totalPrice={customizerPricing.totalPrice}
        accentColor={accentColor}
        isLight={isLight}
        modalStyle={resolvedModalStyle}
        onClose={() => setCustomizingProduct(null)}
        onConfirmAdd={handleConfirmAddProduct}
      />

      {/* =========================================================
          CULQI CHECKOUT V4 INTERACTIVE TERMINAL
         ========================================================= */}
      <StoreCulqiSandboxDialog
        isOpen={isCulqiSandboxOpen}
        storeTitle={`${companyInfo.commercialName || customization.appName} — Kiosco`}
        amountSoles={kioskSubtotal}
        customerEmail="kiosco@gastroerp.com"
        yapeEnabled={culqiCfg?.yapeEnabled ?? true}
        accentColor={accentColor}
        autoButtonContrast={true}
        onCancel={() => {
          setIsCulqiSandboxOpen(false);
          dispatchToast(
            'Pago en Culqi cancelado',
            'Tu pedido aún no se ha enviado a cocina. Completa el pago para confirmar.',
            'warning'
          );
        }}
        onApproved={(result) => {
          finalizeKioskOrderAfterCulqi(result);
        }}
      />

      {/* Optional OrderBot */}
      {kioskConfig.enableOrderBot && (customization.enableOrderBot ?? true) && step === 'catalog' && (
        <Suspense fallback={null}>
          <StoreOrderBotDrawer
            products={availableProducts}
            categories={kioskCategories.map((c) => ({ id: c.id, name: c.label }))}
            storeName={companyInfo.commercialName || customization.appName}
            branchName={activeTenant.name}
            branchAddress={activeTenant.operations?.address}
            accentColor={accentColor}
            isLightTheme={isLight}
            cartItems={kioskCart}
            cartSubtotal={kioskSubtotal}
            bottomOffsetClass={kioskCart.length > 0 ? 'bottom-24' : 'bottom-6'}
            mode="kiosk"
            isRegistered={true}
            requireRegistration={false}
            userKey={`kiosk-${activeTenant.id}`}
            defaultCustomerName={customerAlias}
            defaultCustomerPhone={customerPhone}
            onSubmitOrder={(payload) => {
              touchActivity();
              setDiningMode(payload.orderMode === 'takeaway' ? 'takeaway' : 'salon');
              setCustomerAlias(payload.customerName);
              setCustomerPhone(payload.customerPhone);
              setStep('checkout');
              setIsCulqiSandboxOpen(true);
              return null;
            }}
            onAddToCart={(item) => {
              touchActivity();
              setKioskCart((prev) => [...prev, item]);
              dispatchToast(
                'Agregado al Kiosco',
                `${item.quantity}× ${item.productName} sumado a tu pedido.`,
                'success'
              );
            }}
            onCustomizeProduct={(prod) => openProductCustomizer(prod)}
            onOpenCart={() => {
              touchActivity();
              setStep('checkout');
            }}
          />
        </Suspense>
      )}
    </div>
  );
};
