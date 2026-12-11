import React, { useMemo, useState, useEffect, useRef } from 'react';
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
} from 'lucide-react';
import { useOrderCatalog } from '../../context/OrderCatalogContext';
import { useSettings } from '../../context/SettingsContext';
import { useStoreCustomer } from '../../context/StoreCustomerContext';
import { useBenefits } from '../../context/BenefitsContext';
import { Order, OrderItem, PaymentMethod, Product } from '../../types/catalog';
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
  calculateHaversineKm,
  evaluateBranchCoverage,
  findBestBranchForPoint,
} from '../../utils/geofence';
import { trackWebviewEvent } from '../../utils/webviewMetrics';
import {
  BehaviorCaptureController,
  startWebviewBehaviorCapture,
} from '../../utils/webviewBehavior';
import {
  buildWhatsAppOrderSummary,
  resolveBranchWhatsAppDigits,
} from '../../utils/whatsappOrderSummary';

interface WhatsAppWebviewMenuProps {
  initialBranchId?: string | null;
  initialPhone?: string | null;
  initialName?: string | null;
  initialChatId?: string | null;
  initialAddress?: string | null;
  initialMode?: string | null;
}

type ActivePaymentOptionId = 'culqi' | 'yape_plin' | 'transferencia' | 'efectivo';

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
  operationCode: string;
  cashTendered: string;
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

export const WhatsAppWebviewMenu: React.FC<WhatsAppWebviewMenuProps> = ({
  initialBranchId,
  initialPhone,
  initialName,
  initialChatId,
  initialAddress,
  initialMode,
}) => {
  const { products, createOrder, customers } = useOrderCatalog();
  const { activeTenant, tenants, customization, companyInfo, dispatchToast, openNoticeModal } = useSettings();
  const { allCustomerAccounts } = useStoreCustomer();
  const { validateCoupon, registerCouponUsage } = useBenefits();

  const availableTenants = useMemo(() => tenants || [], [tenants]);

  const [selectedTenantId, setSelectedTenantId] = useState<string>(() => {
    if (initialBranchId && availableTenants.some((t) => t.id === initialBranchId)) {
      return initialBranchId;
    }
    return activeTenant?.id || availableTenants[0]?.id || 'tenant-1';
  });

  const appliedInitialBranchRef = useRef<string | null>(null);
  const hasManualBranchSelectionRef = useRef(false);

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

  const [selectedCategory, setSelectedCategory] = useState<string>('all');
  const [isCategoryLoading, setIsCategoryLoading] = useState(false);
  const [searchTerm, setSearchTerm] = useState('');
  const categoryTimerRef = useRef<number | null>(null);
  const categoryBtnRefs = useRef<Record<string, HTMLButtonElement | null>>({});

  // Cupón de descuento en comanda
  const [couponInput, setCouponInput] = useState('');
  const [appliedCouponCode, setAppliedCouponCode] = useState<string | null>(null);
  const [couponError, setCouponError] = useState<string | null>(null);

  const handleSelectCategory = (catId: string) => {
    if (catId === selectedCategory) return;
    setSelectedCategory(catId);
    setIsCategoryLoading(true);
    categoryBtnRefs.current[catId]?.scrollIntoView({
      behavior: 'smooth',
      inline: 'center',
      block: 'nearest',
    });
    if (window.scrollY > 40) {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
    if (categoryTimerRef.current) window.clearTimeout(categoryTimerRef.current);
    categoryTimerRef.current = window.setTimeout(() => {
      setIsCategoryLoading(false);
    }, 140);
  };

  useEffect(() => {
    return () => {
      if (categoryTimerRef.current) window.clearTimeout(categoryTimerRef.current);
    };
  }, []);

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

  // Geolocalización GPS del cliente (para cobertura delivery, tarifa por zona y recomendación de local cercano)
  const [userCoords, setUserCoords] = useState<{ lat: number; lng: number } | null>(null);
  const [isLocating, setIsLocating] = useState(false);
  const [geoError, setGeoError] = useState<string | null>(null);
  const [autoLocateAttempted, setAutoLocateAttempted] = useState(false);

  const requestUserLocation = (silent = false) => {
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      if (!silent) setGeoError('Tu navegador no soporta geolocalización GPS.');
      return;
    }
    if (!silent) {
      hasManualBranchSelectionRef.current = false;
    }
    setIsLocating(true);
    setGeoError(null);
    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        const lat = Number(pos.coords.latitude.toFixed(6));
        const lng = Number(pos.coords.longitude.toFixed(6));
        setUserCoords({ lat, lng });
        setIsLocating(false);

        // Reverse geocoding suave para sugerir dirección si el campo está vacío
        try {
          const resp = await fetch(
            `https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${lat}&lon=${lng}&accept-language=es`
          );
          if (resp.ok) {
            const data = await resp.json();
            const road = data?.address?.road || data?.address?.pedestrian || '';
            const houseNum = data?.address?.house_number || '';
            const suburb = data?.address?.suburb || data?.address?.city_district || data?.address?.town || '';
            const formatted = [road && houseNum ? `${road} ${houseNum}` : road, suburb]
              .filter(Boolean)
              .join(', ') || data?.display_name?.split(',').slice(0, 3).join(',') || '';
            if (formatted) {
              setAddress((prev) => prev || formatted.trim());
            }
          }
        } catch {
          // silencioso si Nominatim no responde
        }
      },
      (err) => {
        setIsLocating(false);
        if (!silent) {
          setGeoError(
            err.code === 1
              ? 'Permiso de ubicación denegado. Actívalo en tu celular para calcular tu zona.'
              : 'No pudimos obtener tu ubicación GPS. Intenta nuevamente.'
          );
        }
      },
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 60000 }
    );
  };

  // Solicitar geolocalización automáticamente al abrir el cajón de comanda por primera vez
  useEffect(() => {
    if (drawerOpen && !userCoords && !autoLocateAttempted) {
      setAutoLocateAttempted(true);
      requestUserLocation(true);
    }
  }, [drawerOpen, userCoords, autoLocateAttempted]);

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
    fetch(endpoint)
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (cancelled || !data?.ok || !data.customer) return;
        const c = data.customer;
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

  const activeWallets = useMemo(() => {
    const list = companyInfo.wallets || [];
    const byBranch = list.filter((w) => !w.branchId || w.branchId === selectedTenantId);
    return byBranch.length > 0 ? byBranch : list;
  }, [companyInfo.wallets, selectedTenantId]);

  const activeBankAccounts = useMemo(() => companyInfo.bankAccounts || [], [companyInfo.bankAccounts]);

  const enabledPaymentMethods = useMemo(() => {
    const cfg = companyInfo.checkoutPaymentMethods || {};
    const methods: Array<{ id: ActivePaymentOptionId; label: string; subtitle: string }> = [];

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
        label: 'Efectivo',
        subtitle: 'Pago contra entrega',
      });
    }

    // Fallback seguro si no hay ningún método habilitado explícitamente
    if (methods.length === 0) {
      if (culqiConfig?.enabled) {
        methods.push({ id: 'culqi', label: 'Tarjeta / Yape Online', subtitle: 'Culqi' });
      } else if (activeWallets.length > 0) {
        methods.push({ id: 'yape_plin', label: 'Yape / Plin', subtitle: 'Billetera digital' });
      } else {
        methods.push({ id: 'efectivo', label: 'Efectivo', subtitle: 'Contra entrega' });
      }
    }
    return methods;
  }, [companyInfo.checkoutPaymentMethods, culqiConfig?.enabled, hasRealCulqi, activeWallets, activeBankAccounts]);

  const [selectedPayment, setSelectedPayment] = useState<ActivePaymentOptionId>(
    () => initialDraft.selectedPayment || enabledPaymentMethods[0]?.id || 'culqi'
  );
  const [culqiFlow, setCulqiFlow] = useState<CulqiPreferredFlow>(() =>
    culqiConfig?.yapeEnabled !== false ? 'yape_express' : 'tarjeta'
  );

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
        operationCode,
        cashTendered,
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
    operationCode,
    cashTendered,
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
    const usedIds = Array.from(new Set(visibleProducts.map((p) => p.category).filter(Boolean)));
    const defaultLabels: Record<string, string> = {
      pizzas: 'Pizzas',
      combos: 'Combos',
      entradas: 'Entradas',
      bebidas: 'Bebidas',
      postres: 'Postres',
    };
    return usedIds.map((catId) => ({
      id: catId,
      name: defaultLabels[catId] || catId.charAt(0).toUpperCase() + catId.slice(1).replace(/[-_]/g, ' '),
    }));
  }, [visibleProducts]);

  const filteredProducts = useMemo(() => {
    const matches = visibleProducts.filter((p) => {
      if (selectedCategory !== 'all' && p.category !== selectedCategory) return false;
      const q = searchTerm.trim().toLowerCase();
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
  }, [visibleProducts, selectedCategory, searchTerm]);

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
    if (!userCoords || hasManualBranchSelectionRef.current || branchesByDistance.length === 0) {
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
  }, [userCoords, branchesByDistance, deliveryType, availableTenants, selectedTenantId]);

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
    // Si hay evaluación por polígono en geofence.ts, respetarla estrictamente
    if (deliveryType === 'delivery' && activeBranchDistanceInfo?.coverage) {
      if (!activeBranchDistanceInfo.coverage.covered) {
        return {
          ...comp,
          isOutOfRange: true,
          matchedBracketLabel:
            activeBranchDistanceInfo.coverage.matchType === 'disabled'
              ? 'Esta sede no ofrece delivery (solo recojo)'
              : `Fuera de zona de cobertura (${activeBranchDistanceInfo.coverage.distanceKm.toFixed(1)} km)`,
        };
      }
      return { ...comp, isOutOfRange: false };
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

  const couponDiscount = couponEvaluation?.valid ? Number(couponEvaluation.discountAmount || 0) : 0;
  const discountedSubtotal = Number(Math.max(0, subtotal - couponDiscount).toFixed(2));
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

  useEffect(() => {
    if (!drawerOpen) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prevOverflow;
    };
  }, [drawerOpen]);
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
  const brandLogoUrl = customization.logoLight || customization.logoDark || '';
  const cartaHeaderLogoUrl = customization.storeHeaderLogo?.trim() || brandLogoUrl;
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
    if (deliveryType === 'delivery' && !address.trim()) {
      return { valid: false, reason: 'Ingresa tu dirección exacta de entrega.' };
    }
    if (selectedPayment === 'efectivo') {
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
  }, [cart.length, customerName, customerPhoneInput, deliveryType, address, selectedPayment, cashTendered, parsedCashTendered, grandTotal]);

  const handlePayAndConfirm = async () => {
    if (cart.length === 0 || isPaying) return;
    setPaymentError(null);
    setInvalidField(null);

    if (!checkoutValidation.valid) {
      setPaymentError(checkoutValidation.reason);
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

      if (selectedPayment === 'culqi') {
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
        paymentRef = cashTendered.trim() ? `Efectivo (paga con S/ ${cashTendered.trim()})` : 'Efectivo';
        isPaidNow = true;
      }

      if (!isPaidNow) {
        setPaymentError('El pago debe completarse antes de emitir el pedido.');
        setIsPaying(false);
        return;
      }

      const resolvedPhone = (customerPhoneInput.trim() || formatDisplayPhone(initialPhone) || '').replace(/\s+/g, '');
      const resolvedName = customerName.trim() || matchedAccountName || 'Cliente WhatsApp';
      const branchLabel = currentBranch?.name || brandName;
      const resolvedAddress =
        deliveryType === 'recojo' ? `Para Llevar — Recojo en ${branchLabel}` : address.trim();
      const resolvedRef = [
        reference.trim(),
        isDeliveryBlockedByCoverage ? 'Validar cobertura manual' : '',
        userCoords ? `GPS: https://maps.google.com/?q=${userCoords.lat},${userCoords.lng}` : '',
      ]
        .filter(Boolean)
        .join(' · ');

      // 1) Crear el pedido (canal 'online' siempre: es el único que el servidor acepta desde la carta pública)
      const created = createOrder(
        {
          tenantId: selectedTenantId,
          channel: 'online',
          customerName: resolvedName,
          customerPhone: resolvedPhone,
          ...(customerDni.trim() ? { customerDni: customerDni.trim() } : {}),
          ...(customerEmail.trim() ? { customerEmail: customerEmail.trim() } : {}),
          deliveryAddress: resolvedAddress,
          deliveryReference: resolvedRef || undefined,
          paymentMethod: finalPaymentMethod,
          paymentStatus: finalPaymentMethod === 'culqi' ? 'pagado' : 'pendiente',
          culqiReference: paymentRef || undefined,
          couponCode: appliedCouponCode || undefined,
          subtotal,
          deliveryFee: effectiveDeliveryFee,
          discount: couponDiscount,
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

      if (appliedCouponCode && couponDiscount > 0) {
        registerCouponUsage(appliedCouponCode);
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
          const waCfg = loadWhatsAppConfig();
          const endpoint = buildWhatsAppEndpoint(waCfg.realtimeServerUrl, '/api/whatsapp/webview-comanda');
          const ctrl = new AbortController();
          const timer = window.setTimeout(() => ctrl.abort(), 7000);
          const nodeResp = await fetch(endpoint, {
            method: 'POST',
            signal: ctrl.signal,
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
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
              confirmedOrder: finalOrder,
              items: cart.map((it) => ({
                id: it.itemId,
                productId: it.productId,
                baseProductName: it.productName,
                productName: [
                  it.productName,
                  it.size?.name ? `(${it.size.name})` : '',
                  (it.subOptions || []).length > 0
                    ? `[${(it.subOptions || []).map((s) => `${s.groupName}: ${s.choiceName}${s.quantity && s.quantity > 1 ? ` x${s.quantity}` : ''}`).join(' · ')}]`
                    : '',
                  (it.extras || []).length > 0 ? `+ ${(it.extras || []).map((e) => `${e.name}${e.quantity > 1 ? ` x${e.quantity}` : ''}`).join(', ')}` : '',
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
                  quantity: s.quantity || 1,
                  priceDelta: Number(s.priceDelta || 0),
                })),
                extras: (it.extras || []).map((e) => ({
                  name: e.name,
                  quantity: e.quantity,
                  unitPrice: Number(e.price || 0),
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
      setCart([]);
      setAppliedCouponCode(null);
      setCouponInput('');
      setCouponError(null);
      clearWebviewDraft();
      dispatchToast(
        '¡Pedido confirmado!',
        whatsappSent
          ? `Te enviamos el detalle del pedido ${finalOrder.orderNumber} a tu WhatsApp.`
          : `Tu pedido ${finalOrder.orderNumber} fue registrado. El restaurante te escribirá por WhatsApp.`,
        'success'
      );

      // 4) Cerrar la carta automáticamente (el negocio ya envió el mensaje de confirmación por API)
      window.setTimeout(() => {
        closeCartaAndReturnToChat(false);
      }, 2500);
    } catch (err) {
      setPaymentError(err instanceof Error ? err.message : 'No se pudo completar el pago.');
    } finally {
      setIsPaying(false);
    }
  };

  return (
    <div className="min-h-screen min-h-[100dvh] w-full max-w-full overflow-x-hidden bg-[#F6F6F8] dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100 pb-[calc(8rem+env(safe-area-inset-bottom,0px))] antialiased">
      {/* Cabecera moderna: logo + buscador instantáneo (AJAX) + slider de categorías circulares */}
      <header className="sticky top-0 z-30 bg-white/95 dark:bg-zinc-950/95 backdrop-blur-xl border-b border-zinc-200/75 dark:border-zinc-800/80 shadow-[0_2px_14px_rgba(0,0,0,0.03)]">
        <div className="max-w-lg mx-auto pt-[max(0.65rem,env(safe-area-inset-top))] pb-3">
          <div className="flex justify-center px-4 pb-2.5">
            {cartaHeaderLogoUrl ? (
              <img
                src={cartaHeaderLogoUrl}
                alt={companyInfo?.commercialName || customization.appName || 'Logo'}
                className="h-10 max-w-[180px] object-contain"
              />
            ) : (
              <span className="text-base font-black tracking-tight" style={{ color: primaryColor }}>
                {companyInfo?.commercialName || customization.appName || 'Carta'}
              </span>
            )}
          </div>

          <div className="px-3.5 pb-3">
            <div className="relative">
              <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-zinc-400 pointer-events-none" />
              <input
                type="search"
                inputMode="search"
                enterKeyHint="search"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                placeholder="Buscar pizzas, bebidas, combos..."
                aria-label="Buscar en la carta"
                className="w-full h-11 pl-10 pr-10 rounded-2xl bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 shadow-[0_4px_14px_-8px_rgba(0,0,0,0.18)] text-sm font-medium text-zinc-900 dark:text-zinc-100 placeholder:text-zinc-400 focus:outline-none focus:ring-2 focus:ring-offset-0"
                style={{ ['--tw-ring-color' as string]: `${primaryColor}55` }}
              />
              {searchTerm && (
                <button
                  type="button"
                  onClick={() => setSearchTerm('')}
                  aria-label="Limpiar búsqueda"
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 w-7 h-7 rounded-full bg-zinc-100 dark:bg-zinc-800 text-zinc-500 flex items-center justify-center active:scale-90 transition-transform"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          </div>

          <div
            role="tablist"
            aria-label="Categorías de la carta"
            style={{ touchAction: 'pan-x' }}
            className="flex items-start gap-3.5 overflow-x-auto no-scrollbar snap-x scroll-smooth px-3.5 py-0.5"
          >
            {[
              { id: 'all', name: 'Todos', image: '' },
              ...activeCategories.map((c) => ({
                id: c.id,
                name: c.name,
                image: visibleProducts.find((p) => p.category === c.id && p.imageUrl)?.imageUrl || '',
              })),
            ].map((cat) => {
              const isActive = selectedCategory === cat.id;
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
                  style={{ touchAction: 'manipulation' }}
                  className="snap-start shrink-0 w-[66px] flex flex-col items-center gap-1.5 active:scale-95 transition-transform select-none"
                >
                  <span
                    className="w-14 h-14 rounded-full overflow-hidden bg-white dark:bg-zinc-900 flex items-center justify-center shadow-[0_4px_12px_-4px_rgba(0,0,0,0.25)] border-2 transition-all duration-200"
                    style={{
                      borderColor: isActive ? primaryColor : 'transparent',
                      boxShadow: isActive ? `0 0 0 3px ${primaryColor}22` : undefined,
                    }}
                  >
                    {cat.image ? (
                      <img src={cat.image} alt="" loading="lazy" className="w-full h-full object-cover" />
                    ) : (
                      <span className="text-lg font-black" style={{ color: primaryColor }}>
                        {cat.id === 'all' ? '🍽️' : cat.name.charAt(0)}
                      </span>
                    )}
                  </span>
                  <span
                    className={`text-[11px] leading-tight text-center w-full truncate ${
                      isActive ? 'font-black' : 'font-semibold text-zinc-600 dark:text-zinc-400'
                    }`}
                    style={isActive ? { color: primaryColor } : undefined}
                  >
                    {cat.name}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      </header>

      {/* Main Product Feed (AJAX-style smooth category swap) */}
      <main className="max-w-lg mx-auto px-3 sm:px-4 pt-3.5 space-y-3">
        {matchedAccountName && (
          <div className="px-3.5 py-2.5 rounded-2xl bg-emerald-500/10 border border-emerald-500/25 flex items-center gap-2.5 text-xs text-emerald-800 dark:text-emerald-300">
            <UserCheck className="w-4 h-4 shrink-0" />
            <span className="truncate">
              Hola <strong>{matchedAccountName}</strong>, tus datos se cargarán automáticamente.
            </span>
          </div>
        )}

        {isCategoryLoading ? (
          <div className="grid grid-cols-2 gap-3" aria-busy="true">
            {[0, 1, 2, 3].map((sk) => (
              <div
                key={sk}
                className="rounded-[20px] bg-white dark:bg-zinc-900 border border-zinc-200/70 dark:border-zinc-800 overflow-hidden animate-pulse"
              >
                <div className="w-full aspect-square bg-zinc-100 dark:bg-zinc-800/80" />
                <div className="p-2.5 space-y-2">
                  <div className="h-3.5 w-4/5 rounded-md bg-zinc-200/80 dark:bg-zinc-800" />
                  <div className="h-3 w-3/5 rounded-md bg-zinc-100 dark:bg-zinc-800/70" />
                  <div className="h-9 w-full rounded-xl bg-zinc-200/70 dark:bg-zinc-800 mt-1" />
                </div>
              </div>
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
          <div key={selectedCategory} className="carta-category-swap grid grid-cols-2 gap-2.5 sm:gap-3">
            {filteredProducts.map((product) => {
              const isAvailable = resolveProductAvailability(product, selectedTenantId);
              const { price, isFrom, compareAt } = getProductDisplayPrice(product);
              const customizable = productNeedsCustomizer(product);
              const qtyInCart = cart
                .filter((c) => c.productId === product.id)
                .reduce((sum, c) => sum + c.quantity, 0);
              const discountPct =
                compareAt && compareAt > price
                  ? Math.round(((compareAt - price) / compareAt) * 100)
                  : 0;

              return (
                <div
                  key={product.id}
                  data-track-label={`Producto: ${product.name}`}
                  onClick={() => handleQuickAddOrCustomize(product, true)}
                  role="button"
                  tabIndex={0}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      handleQuickAddOrCustomize(product, true);
                    }
                  }}
                  style={{
                    touchAction: 'manipulation',
                    ...(qtyInCart > 0 ? { borderColor: `${primaryColor}77` } : {}),
                  }}
                  className={`group relative flex flex-col overflow-hidden rounded-[20px] bg-white dark:bg-zinc-900 border transition-transform duration-150 active:scale-[0.98] cursor-pointer ${
                    isAvailable
                      ? qtyInCart > 0
                        ? 'shadow-[0_6px_20px_-10px_rgba(0,0,0,0.16)]'
                        : 'border-zinc-200/80 dark:border-zinc-800 shadow-[0_2px_8px_rgba(0,0,0,0.03)]'
                      : 'border-zinc-200/60 dark:border-zinc-800/60 opacity-55'
                  }`}
                >
                  {/* Full Uncropped Product Image */}
                  <div className="relative w-full aspect-square bg-zinc-50 dark:bg-zinc-800/60 border-b border-zinc-100 dark:border-zinc-800 overflow-hidden flex items-center justify-center p-1.5">
                    {product.imageUrl ? (
                      <img
                        src={product.imageUrl}
                        alt={product.name}
                        loading="lazy"
                        decoding="async"
                        className="w-full h-full object-contain"
                      />
                    ) : (
                      <div className="w-full h-full flex items-center justify-center text-zinc-400 text-lg">
                        🍽️
                      </div>
                    )}
                    {discountPct >= 5 ? (
                      <span className="absolute top-2 left-2 px-2 py-0.5 rounded-full bg-emerald-600 text-white text-[10px] font-black tabular-nums shadow-xs">
                        -{discountPct}%
                      </span>
                    ) : product.badge?.trim() ? (
                      <span
                        style={{ backgroundColor: primaryColor }}
                        className="absolute top-2 left-2 px-2 py-0.5 rounded-full text-white text-[10px] font-black shadow-xs max-w-[75%] truncate"
                      >
                        {product.badge.trim()}
                      </span>
                    ) : null}
                    {!isAvailable && (
                      <span className="absolute bottom-2 left-2 px-2 py-0.5 rounded-full bg-rose-600 text-white text-[10px] font-extrabold shadow-xs">
                        Agotado
                      </span>
                    )}
                    {qtyInCart > 0 && (
                      <span
                        style={{ backgroundColor: primaryColor }}
                        className="absolute top-2 right-2 min-w-[22px] h-[22px] px-1.5 rounded-full text-[11px] font-black tabular-nums text-white shadow-md ring-2 ring-white dark:ring-zinc-900 flex items-center justify-center"
                      >
                        {qtyInCart}
                      </span>
                    )}
                  </div>

                  {/* Card Body */}
                  <div className="p-2.5 flex-1 flex flex-col justify-between gap-2">
                    <div className="space-y-1">
                      <h2 className="text-[13px] font-extrabold tracking-[-0.015em] text-zinc-950 dark:text-white leading-snug line-clamp-2">
                        {product.name}
                      </h2>
                      {product.description?.trim() && (
                        <p className="text-[11px] text-zinc-500 dark:text-zinc-400 leading-snug line-clamp-2">
                          {product.description.trim()}
                        </p>
                      )}
                      {(customizable || product.productType === 'half_and_half' || product.dineInOnly) && (
                        <div className="flex flex-wrap items-center gap-1">
                          {product.productType === 'half_and_half' ? (
                            <span className="px-1.5 py-0.5 rounded-full bg-amber-500/15 text-amber-800 dark:text-amber-300 text-[9px] font-bold inline-flex items-center gap-0.5">
                              <Sparkles className="w-2.5 h-2.5" /> Mitad y Mitad
                            </span>
                          ) : customizable ? (
                            <span className="px-1.5 py-0.5 rounded-full bg-zinc-100 dark:bg-zinc-800 text-zinc-600 dark:text-zinc-300 text-[9px] font-semibold inline-flex items-center gap-0.5">
                              <SlidersHorizontal className="w-2.5 h-2.5 text-zinc-400" /> Personalizable
                            </span>
                          ) : null}
                          {product.dineInOnly && (
                            <span className="px-1.5 py-0.5 rounded-full bg-blue-500/10 text-blue-600 dark:text-blue-400 text-[9px] font-bold">
                              Solo salón
                            </span>
                          )}
                        </div>
                      )}
                    </div>

                    <div className="space-y-2 pt-0.5">
                      <div className="flex items-baseline gap-1.5 flex-wrap">
                        {!product.hideBasePriceCard && (
                          <span className="text-[14px] font-black tracking-tight tabular-nums text-zinc-950 dark:text-white whitespace-nowrap">
                            {isFrom ? 'Desde ' : ''}
                            {formatSoles(price)}
                          </span>
                        )}
                        {compareAt && compareAt > price && (
                          <span className="text-[10px] font-semibold text-zinc-400 line-through tabular-nums">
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
                          handleQuickAddOrCustomize(product, false);
                        }}
                        style={{ backgroundColor: primaryColor, touchAction: 'manipulation' }}
                        className="w-full h-9 px-3 rounded-xl text-xs font-extrabold text-white inline-flex items-center justify-center gap-1 shadow-xs active:scale-[0.96] transition-transform duration-150 disabled:opacity-40 whitespace-nowrap select-none"
                      >
                        <Plus className="w-3.5 h-3.5 stroke-[2.5]" />
                        <span>{customizable ? 'Elegir' : 'Agregar'}</span>
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </main>

      {/* Sticky Bottom Thumb-Zone Cart Bar (Protegida contra safe-area y barras de navegación móvil) */}
      {totalItemsCount > 0 && (
        <div className="fixed inset-x-0 bottom-0 z-40 px-3 sm:px-4 pt-4 pb-[calc(1.25rem+env(safe-area-inset-bottom,0px))] bg-gradient-to-t from-[#F6F6F8] via-[#F6F6F8]/95 to-transparent dark:from-zinc-950 dark:via-zinc-950/95 pointer-events-none">
          <div className="max-w-lg mx-auto pointer-events-auto">
            <button
              type="button"
              data-track-label="Abrir Checkout"
              onClick={() => {
                setCheckoutStep('comanda');
                setDrawerOpen(true);
              }}
              style={{ backgroundColor: primaryColor, touchAction: 'manipulation' }}
              className="w-full min-h-[54px] px-3.5 sm:px-4 py-2.5 rounded-2xl text-white shadow-[0_12px_30px_-8px_rgba(0,0,0,0.38)] flex items-center justify-between gap-2.5 sm:gap-3 active:scale-[0.98] transition-transform duration-150 select-none"
            >
              <div className="flex items-center gap-2.5 min-w-0 flex-1">
                <span className="min-w-[28px] h-7 px-2 rounded-xl bg-white/20 flex items-center justify-center text-xs font-black tabular-nums shrink-0">
                  {totalItemsCount}
                </span>
                <div className="text-left leading-tight min-w-0 flex-1">
                  <div className="text-[13px] sm:text-sm font-black truncate">
                    {confirmedOrder ? `Pedido #${confirmedOrder.orderNumber} confirmado` : 'Ver mi pedido'}
                  </div>
                  <div className="text-[10px] text-white/85 truncate">
                    {confirmedOrder ? 'Toca para volver al chat de WhatsApp' : 'Confirmar entrega y forma de pago'}
                  </div>
                </div>
              </div>
              <div className="flex items-center gap-1.5 font-black text-sm sm:text-base shrink-0 tabular-nums">
                <span>{formatSoles(discountedSubtotal)}</span>
                <ShoppingBag className="w-4 h-4 shrink-0" />
              </div>
            </button>
          </div>
        </div>
      )}

      {/* Product Detail Full-Screen View (100% de lógicas, tamaños, múltiples, incluidos, extras y sub-extras del ERP) */}
      <ProductCustomizerModal
        product={customizingProduct}
        isOpen={Boolean(customizingProduct)}
        onClose={() => setCustomizingProduct(null)}
        onAddToCart={handleAddToCart}
        mode="storefront"
        previewTenantId={selectedTenantId}
        layoutVariant="carta_sheet"
      />

      {/* Full-Screen App Comanda, Entrega y Pago, y Confirmación (NO modal de abajo hacia arriba) */}
      {drawerOpen && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 bg-black/50 md:backdrop-blur-xs flex items-stretch md:items-center md:justify-center"
          onClick={() => setDrawerOpen(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="carta-product-view-enter w-full md:max-w-[520px] h-screen h-[100dvh] md:h-[92dvh] md:rounded-[30px] bg-[#F7F8FA] dark:bg-zinc-950 flex flex-col overflow-hidden md:shadow-2xl text-zinc-950 dark:text-white"
          >
            {/* Clean App Header (Sin emoticones) */}
            <div className="px-4 pt-[max(0.85rem,env(safe-area-inset-top))] pb-3 bg-white dark:bg-zinc-950 border-b border-zinc-200/80 dark:border-zinc-800 flex items-center justify-between gap-3 shrink-0">
              <div className="flex items-center gap-3 min-w-0">
                <button
                  type="button"
                  data-track-label={
                    !confirmedOrder && checkoutStep === 'entrega_pago'
                      ? 'Checkout Volver a Comanda'
                      : 'Cerrar Checkout'
                  }
                  onClick={() => {
                    if (!confirmedOrder && checkoutStep === 'entrega_pago' && cart.length > 0) {
                      setCheckoutStep('comanda');
                      setPaymentError(null);
                    } else {
                      setDrawerOpen(false);
                    }
                  }}
                  aria-label={
                    !confirmedOrder && checkoutStep === 'entrega_pago'
                      ? 'Volver a tu pedido'
                      : 'Volver a la carta'
                  }
                  className="w-10 h-10 rounded-full bg-zinc-100 dark:bg-zinc-900 border border-zinc-200/70 dark:border-zinc-800 flex items-center justify-center text-zinc-800 dark:text-zinc-100 shrink-0 active:scale-90 transition-transform"
                >
                  <ArrowLeft className="w-5 h-5" />
                </button>
                <div className="min-w-0">
                  <h3 className="text-base font-black tracking-tight text-zinc-950 dark:text-white truncate leading-tight">
                    {confirmedOrder
                      ? 'Pedido Confirmado'
                      : checkoutStep === 'comanda'
                        ? 'Tu Pedido'
                        : 'Entrega y Pago'}
                  </h3>
                  <p className="text-[11px] font-medium text-zinc-500 dark:text-zinc-400 truncate">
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
                  className="w-10 h-10 rounded-full bg-zinc-100 dark:bg-zinc-900 border border-zinc-200/70 dark:border-zinc-800 flex items-center justify-center text-zinc-600 dark:text-zinc-300 hover:text-rose-600 dark:hover:text-rose-400 shrink-0 active:scale-90 transition-all"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              ) : (
                <button
                  type="button"
                  data-track-label="Cerrar Checkout"
                  onClick={() => setDrawerOpen(false)}
                  aria-label="Cerrar"
                  className="w-10 h-10 rounded-full bg-zinc-100 dark:bg-zinc-900 border border-zinc-200/70 dark:border-zinc-800 flex items-center justify-center text-zinc-500 shrink-0 active:scale-90 transition-transform"
                >
                  <X className="w-4 h-4" />
                </button>
              )}
            </div>

            {/* Scrollable Body */}
            <div className="flex-1 min-h-0 overflow-y-auto px-4 py-4 space-y-3.5">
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
                        Ya te enviamos el detalle completo de tu pedido y método de pago directo a tu chat de WhatsApp. Puedes cerrar esta ventana.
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
                            {Array.isArray(it.subOptions) && it.subOptions.length > 0 && (
                              <div className="text-[11px] text-zinc-500 dark:text-zinc-400 space-y-0.5">
                                {it.subOptions.map((so, idx) => (
                                  <div key={idx}>
                                    • {so.groupName.replace(/:+$/, '')}: {so.choiceName}
                                    {so.quantity && so.quantity > 1 && !so.choiceName.includes(`x${so.quantity}`)
                                      ? ` x${so.quantity}`
                                      : ''}
                                  </div>
                                ))}
                              </div>
                            )}
                            {Array.isArray(it.extras) && it.extras.length > 0 && (
                              <div className="text-[11px] text-zinc-500 dark:text-zinc-400">
                                + {it.extras.map((e) => `${e.name}${e.quantity > 1 ? ` x${e.quantity}` : ''}`).join(', ')}
                              </div>
                            )}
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
                          {deliveryType === 'recojo' ? 'Recojo en local' : 'Delivery'}
                        </span>
                      </div>
                      <div className="flex items-center justify-between text-zinc-500">
                        <span>Método de pago</span>
                        <span className="font-bold text-zinc-800 dark:text-zinc-200">
                          {confirmedOrder.paymentMethod === 'culqi' || confirmedOrder.paymentMethod === 'tarjeta'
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
                /* PASO 1: COMANDA COMPLETA TIPO APP (Productos ancho completo + detalles claros + abajo cantidad/precio + cupón) */
                <div className="space-y-3">
                  {cart.map((it) => (
                    <div
                      key={it.itemId}
                      className="bg-white dark:bg-zinc-900 rounded-2xl border border-zinc-200/80 dark:border-zinc-800 p-3.5 shadow-[0_2px_10px_rgba(0,0,0,0.03)] space-y-3"
                    >
                      {/* Info del producto a ancho completo */}
                      <div className="flex items-start gap-3">
                        {it.productImage ? (
                          <img
                            src={it.productImage}
                            alt={it.productName}
                            className="w-16 h-16 rounded-xl object-cover bg-zinc-100 dark:bg-zinc-800 border border-zinc-200/60 dark:border-zinc-700 shrink-0"
                          />
                        ) : (
                          <div className="w-16 h-16 rounded-xl bg-zinc-100 dark:bg-zinc-800 border border-zinc-200/60 dark:border-zinc-700 flex items-center justify-center text-zinc-400 shrink-0">
                            <ShoppingBag className="w-5 h-5" />
                          </div>
                        )}

                        <div className="min-w-0 flex-1 space-y-1">
                          <div className="flex items-start justify-between gap-2">
                            <h4 className="text-[14px] font-black text-zinc-950 dark:text-white leading-snug">
                              {it.productName}
                            </h4>
                            {it.size?.name && (
                              <span className="px-2 py-0.5 rounded-full bg-zinc-100 dark:bg-zinc-800 text-[10px] font-extrabold text-zinc-600 dark:text-zinc-300 shrink-0">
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

                          {Array.isArray(it.subOptions) && it.subOptions.length > 0 && (
                            <div className="space-y-0.5 pt-0.5">
                              {it.subOptions.map((so, idx) => (
                                <div
                                  key={idx}
                                  className="text-xs text-zinc-600 dark:text-zinc-400 leading-snug"
                                >
                                  <span className="font-semibold text-zinc-700 dark:text-zinc-300">
                                    {so.groupName.replace(/:+$/, '')}:
                                  </span>{' '}
                                  {so.choiceName}
                                  {so.quantity && so.quantity > 1 ? ` x${so.quantity}` : ''}
                                  {so.priceDelta > 0 ? (
                                    <span className="font-bold text-zinc-700 dark:text-zinc-300 tabular-nums">
                                      {' '}(+{formatSoles(so.priceDelta * (so.quantity || 1))})
                                    </span>
                                  ) : null}
                                </div>
                              ))}
                            </div>
                          )}

                          {Array.isArray(it.extras) && it.extras.length > 0 && (
                            <div className="text-xs text-zinc-600 dark:text-zinc-400 leading-snug">
                              <span className="font-semibold text-zinc-700 dark:text-zinc-300">
                                Adicionales:
                              </span>{' '}
                              {it.extras
                                .map((e) => `${e.name}${e.quantity > 1 ? ` x${e.quantity}` : ''}`)
                                .join(', ')}
                            </div>
                          )}

                          {it.notes?.trim() && (
                            <div className="text-[11px] italic text-zinc-500 dark:text-zinc-400 bg-zinc-50 dark:bg-zinc-800/60 px-2.5 py-1 rounded-lg mt-1">
                              Nota: {it.notes.trim()}
                            </div>
                          )}
                        </div>
                      </div>

                      {/* Fila inferior: Precio + Selector de cantidad estilo cápsula mediano */}
                      <div className="pt-2.5 border-t border-zinc-100 dark:border-zinc-800 flex items-center justify-between gap-3">
                        <div>
                          <span className="text-[15px] font-black text-zinc-950 dark:text-white tabular-nums">
                            {formatSoles(it.totalPrice)}
                          </span>
                          {it.quantity > 1 && (
                            <span className="ml-1.5 text-[11px] font-medium text-zinc-400 tabular-nums">
                              ({formatSoles(it.unitPrice)} c/u)
                            </span>
                          )}
                        </div>

                        <div className="inline-flex items-center h-8 rounded-xl border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-950 overflow-hidden shrink-0">
                          <button
                            type="button"
                            onClick={() => updateCartItemQty(it.itemId, -1)}
                            aria-label={it.quantity === 1 ? `Quitar ${it.productName}` : `Disminuir ${it.productName}`}
                            className="w-8 h-full flex items-center justify-center text-zinc-600 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800 active:scale-90 transition-colors"
                          >
                            {it.quantity === 1 ? (
                              <Trash2 className="w-3.5 h-3.5 text-rose-500" />
                            ) : (
                              <Minus className="w-3.5 h-3.5 stroke-[2]" />
                            )}
                          </button>
                          <span className="min-w-[26px] text-center font-semibold text-[13px] text-zinc-800 dark:text-zinc-200 tabular-nums select-none">
                            {String(it.quantity).padStart(2, '0')}
                          </span>
                          <button
                            type="button"
                            onClick={() => updateCartItemQty(it.itemId, 1)}
                            aria-label={`Aumentar ${it.productName}`}
                            className="w-8 h-full flex items-center justify-center text-zinc-600 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800 active:scale-90 transition-colors"
                          >
                            <Plus className="w-3.5 h-3.5 stroke-[2]" />
                          </button>
                        </div>
                      </div>
                    </div>
                  ))}

                  {/* Campo de Cupón (estilo Imagen 1) */}
                  <div className="bg-white dark:bg-zinc-900 rounded-2xl border border-zinc-200/80 dark:border-zinc-800 p-2.5 shadow-[0_2px_10px_rgba(0,0,0,0.03)] space-y-2">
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
                      <div className="flex items-center gap-2">
                        <Tag className="w-4 h-4 text-zinc-400 ml-2 shrink-0" />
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
                          className="flex-1 min-w-0 h-10 bg-transparent text-xs font-bold text-zinc-900 dark:text-white placeholder:text-zinc-400 placeholder:font-medium outline-none uppercase"
                        />
                        <button
                          type="button"
                          onClick={handleApplyCoupon}
                          style={{ backgroundColor: primaryColor }}
                          className="h-9 px-4 rounded-xl text-white text-xs font-extrabold whitespace-nowrap shrink-0 active:scale-95 transition-transform"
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
                </div>
              ) : (
                /* PASO 2: ENTREGA Y PAGO (Mismo tamaño completo tipo app) */
                <div className="space-y-3.5">
                  {/* Botones Delivery o Recojo en local */}
                  <div className="bg-white dark:bg-zinc-900 rounded-2xl border border-zinc-200/80 dark:border-zinc-800 p-1.5 grid grid-cols-2 gap-1.5 shadow-[0_2px_10px_rgba(0,0,0,0.03)]">
                    <button
                      type="button"
                      data-track-label="Entrega: Delivery"
                      onClick={() => {
                        setDeliveryType('delivery');
                        setPaymentError(null);
                      }}
                      className={`h-11 rounded-xl text-xs font-extrabold inline-flex items-center justify-center gap-2 transition-all whitespace-nowrap ${
                        deliveryType === 'delivery'
                          ? 'text-white shadow-sm'
                          : 'text-zinc-600 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800'
                      }`}
                      style={deliveryType === 'delivery' ? { backgroundColor: primaryColor } : undefined}
                    >
                      <Truck className="w-4 h-4" />
                      <span>Delivery</span>
                    </button>
                    <button
                      type="button"
                      data-track-label="Entrega: Recojo"
                      onClick={() => {
                        setDeliveryType('recojo');
                        setPaymentError(null);
                        setInvalidField(null);
                      }}
                      className={`h-11 rounded-xl text-xs font-extrabold inline-flex items-center justify-center gap-2 transition-all whitespace-nowrap ${
                        deliveryType === 'recojo'
                          ? 'text-white shadow-sm'
                          : 'text-zinc-600 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800'
                      }`}
                      style={deliveryType === 'recojo' ? { backgroundColor: primaryColor } : undefined}
                    >
                      <Store className="w-4 h-4" />
                      <span>Recojo en local</span>
                    </button>
                  </div>

                  {/* Datos del cliente (Autorrelleno con WhatsApp) */}
                  <div className="bg-white dark:bg-zinc-900 rounded-2xl border border-zinc-200/80 dark:border-zinc-800 p-3.5 space-y-2.5 shadow-[0_2px_10px_rgba(0,0,0,0.03)]">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-extrabold text-zinc-900 dark:text-white">
                        Tus datos de contacto
                      </span>
                      {(initialPhone || matchedAccountName) && (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-500/12 text-emerald-700 dark:text-emerald-300 text-[10px] font-bold">
                          <MessageCircle className="w-3 h-3" />
                          WhatsApp
                        </span>
                      )}
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      <div className="space-y-1">
                        <label className="text-[11px] font-semibold text-zinc-500 block">
                          Nombre completo <span className="text-rose-500">*</span>
                        </label>
                        <input
                          type="text"
                          value={customerName}
                          onChange={(e) => {
                            setCustomerName(e.target.value);
                            if (paymentError) setPaymentError(null);
                          }}
                          placeholder="Tu nombre"
                          className={`w-full h-11 px-3.5 rounded-xl bg-zinc-50 dark:bg-zinc-800/80 border text-xs font-semibold text-zinc-900 dark:text-white placeholder:text-zinc-400 outline-none transition ${
                            customerName.trim().length < 2
                              ? 'border-amber-400/80 dark:border-amber-500/60'
                              : 'border-zinc-200 dark:border-zinc-700 focus:border-zinc-400 dark:focus:border-zinc-500'
                          }`}
                        />
                      </div>
                      <div className="space-y-1">
                        <label className="text-[11px] font-semibold text-zinc-500 block">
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
                          className={`w-full h-11 px-3.5 rounded-xl bg-zinc-50 dark:bg-zinc-800/80 border text-xs font-semibold text-zinc-900 dark:text-white placeholder:text-zinc-400 outline-none transition ${
                            customerPhoneInput.replace(/\D/g, '').length < 9
                              ? 'border-amber-400/80 dark:border-amber-500/60'
                              : 'border-zinc-200 dark:border-zinc-700 focus:border-zinc-400 dark:focus:border-zinc-500'
                          }`}
                        />
                      </div>
                    </div>
                  </div>

                  {/* Dirección (Delivery) o Local (Recojo) */}
                  {deliveryType === 'delivery' ? (
                    <div className="bg-white dark:bg-zinc-900 rounded-2xl border border-zinc-200/80 dark:border-zinc-800 p-3.5 space-y-2.5 shadow-[0_2px_10px_rgba(0,0,0,0.03)]">
                      <span className="text-xs font-extrabold text-zinc-900 dark:text-white block">
                        Dirección de entrega
                      </span>

                      <div
                        className={`p-2.5 rounded-xl border space-y-2 ${
                          isDeliveryBlockedByCoverage
                            ? 'bg-amber-500/10 border-amber-500/35'
                            : userCoords
                              ? 'bg-emerald-500/10 border-emerald-500/25'
                              : 'bg-zinc-50 dark:bg-zinc-800/60 border-zinc-200 dark:border-zinc-700'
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
                                    : 'text-zinc-500'
                              }`}
                            />
                            <span className="truncate">
                              {isLocating
                                ? 'Detectando tu ubicación...'
                                : isDeliveryBlockedByCoverage
                                  ? 'GPS fuera de zona habitual'
                                  : userCoords
                                    ? `Cobertura confirmada (${activeBranchDistanceInfo?.distanceKm?.toFixed(1) ?? '0.0'} km)`
                                    : 'Autocompletar con GPS (opcional)'}
                            </span>
                          </div>
                          <button
                            type="button"
                            data-track-label="Actualizar GPS"
                            disabled={isLocating}
                            onClick={() => requestUserLocation(false)}
                            className="px-2.5 py-1.5 rounded-lg bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-700 text-[11px] font-bold text-zinc-700 dark:text-zinc-200 whitespace-nowrap shrink-0 active:scale-95 transition"
                          >
                            {isLocating ? 'Ubicando...' : userCoords ? 'Actualizar' : 'Usar GPS'}
                          </button>
                        </div>

                        {geoError && (
                          <p className="text-[11px] text-amber-700 dark:text-amber-300 font-medium">
                            {geoError} Puedes escribir tu dirección abajo.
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

                      <input
                        ref={addressInputRef}
                        type="text"
                        value={address}
                        onChange={(e) => {
                          setAddress(e.target.value);
                          if (invalidField === 'address') setInvalidField(null);
                          if (paymentError) setPaymentError(null);
                        }}
                        placeholder="Dirección exacta de entrega *"
                        className={`w-full h-11 px-3.5 rounded-xl bg-zinc-50 dark:bg-zinc-800/80 border text-xs font-semibold text-zinc-900 dark:text-white placeholder:text-zinc-400 outline-none transition ${
                          invalidField === 'address'
                            ? 'border-rose-500 ring-2 ring-rose-500/20 bg-rose-50/70 dark:bg-rose-950/30'
                            : 'border-zinc-200 dark:border-zinc-700 focus:border-zinc-400 dark:focus:border-zinc-500'
                        }`}
                      />
                      <input
                        type="text"
                        value={reference}
                        onChange={(e) => setReference(e.target.value)}
                        placeholder="Referencia / Piso / Dpto (opcional)"
                        className="w-full h-11 px-3.5 rounded-xl bg-zinc-50 dark:bg-zinc-800/80 border border-zinc-200 dark:border-zinc-700 text-xs font-semibold text-zinc-900 dark:text-white placeholder:text-zinc-400 outline-none focus:border-zinc-400 dark:focus:border-zinc-500"
                      />
                    </div>
                  ) : (
                    <div className="bg-white dark:bg-zinc-900 rounded-2xl border border-zinc-200/80 dark:border-zinc-800 p-3.5 space-y-2.5 shadow-[0_2px_10px_rgba(0,0,0,0.03)]">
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
                  )}

                  {/* Método de Pago Fácil y Entendible */}
                  <div className="bg-white dark:bg-zinc-900 rounded-2xl border border-zinc-200/80 dark:border-zinc-800 p-3.5 space-y-3 shadow-[0_2px_10px_rgba(0,0,0,0.03)]">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-extrabold text-zinc-900 dark:text-white">
                        ¿Cómo deseas pagar?
                      </span>
                      <span className="inline-flex items-center gap-1 text-[10px] font-bold text-emerald-600 dark:text-emerald-400">
                        <ShieldCheck className="w-3.5 h-3.5" />
                        Pago seguro
                      </span>
                    </div>

                    <div className="space-y-2">
                      {enabledPaymentMethods.map((pm) => {
                        const Icon =
                          pm.id === 'culqi'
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
                            className={`w-full p-3 rounded-xl border text-left transition-all flex items-center justify-between gap-3 ${
                              isSelected
                                ? 'bg-zinc-50 dark:bg-zinc-800/80 shadow-2xs ring-1 ring-black/5'
                                : 'border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 hover:bg-zinc-50 dark:hover:bg-zinc-800/40'
                            }`}
                          >
                            <div className="flex items-center gap-3 min-w-0">
                              <div
                                className="w-9 h-9 rounded-xl flex items-center justify-center shrink-0"
                                style={
                                  isSelected
                                    ? { backgroundColor: primaryColor, color: '#ffffff' }
                                    : undefined
                                }
                              >
                                <Icon className={`w-4 h-4 ${isSelected ? '' : 'text-zinc-500'}`} />
                              </div>
                              <div className="min-w-0 leading-tight">
                                <div className="text-xs font-extrabold text-zinc-950 dark:text-white truncate">
                                  {pm.label}
                                </div>
                                <div className="text-[11px] text-zinc-500 dark:text-zinc-400 truncate mt-0.5">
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
                        <div className="grid grid-cols-3 gap-1.5">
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
                                <img
                                  src={w.qrImageUrl}
                                  alt={`QR ${w.provider}`}
                                  className="w-14 h-14 rounded-xl object-contain bg-white p-1 border border-zinc-200 shrink-0"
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
                          className="w-full h-10 px-3 rounded-xl bg-white dark:bg-zinc-900 border border-purple-500/30 text-xs text-zinc-900 dark:text-white placeholder:text-zinc-400 outline-none"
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
                          className="w-full h-10 px-3 rounded-xl bg-white dark:bg-zinc-900 border border-blue-500/30 text-xs text-zinc-900 dark:text-white placeholder:text-zinc-400 outline-none"
                        />
                      </div>
                    )}

                    {selectedPayment === 'efectivo' && (
                      <div className="p-3 rounded-xl bg-zinc-50 dark:bg-zinc-800/60 border border-zinc-200/80 dark:border-zinc-700 space-y-2.5">
                        <div className="flex items-center justify-between gap-2">
                          <label className="text-[11px] font-extrabold text-zinc-800 dark:text-zinc-200">
                            ¿Con cuánto pagas? <span className="text-rose-500">*</span>
                          </label>
                          {parsedCashTendered >= grandTotal && parsedCashTendered > 0 && (
                            <span className="text-[11px] font-bold text-emerald-600 dark:text-emerald-400 tabular-nums">
                              {parsedCashTendered === grandTotal
                                ? 'Monto exacto'
                                : `Vuelto: ${formatSoles(parsedCashTendered - grandTotal)}`}
                            </span>
                          )}
                        </div>
                        <div className="flex flex-wrap gap-1.5">
                          <button
                            type="button"
                            onClick={() => {
                              setCashTendered(grandTotal.toFixed(2));
                              if (paymentError) setPaymentError(null);
                            }}
                            className={`h-8 px-3 rounded-full text-[11px] font-extrabold border transition active:scale-95 ${
                              parsedCashTendered === grandTotal
                                ? 'border-transparent text-white'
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
                                className={`h-8 px-3 rounded-full text-[11px] font-extrabold border transition active:scale-95 tabular-nums ${
                                  parsedCashTendered === bill
                                    ? 'border-transparent text-white'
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
                          className={`w-full h-11 px-3.5 rounded-xl bg-white dark:bg-zinc-900 border text-xs font-bold text-zinc-900 dark:text-white placeholder:text-zinc-400 outline-none transition ${
                            !cashTendered.trim() || parsedCashTendered < grandTotal
                              ? 'border-amber-400/90 dark:border-amber-500/60'
                              : 'border-emerald-500/60'
                          }`}
                        />
                      </div>
                    )}
                  </div>
                </div>
              )}
            </div>

            {/* Footer fijo: Error + Resumen de totales + CTA */}
            {(cart.length > 0 || Boolean(confirmedOrder)) && (
              <div className="px-3.5 sm:px-4 pt-3.5 pb-[calc(1.15rem+env(safe-area-inset-bottom,0px))] border-t border-zinc-200/80 dark:border-zinc-800 bg-white dark:bg-zinc-950 space-y-3 shrink-0">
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
                    {checkoutStep === 'entrega_pago' && (
                      <div className="flex items-center justify-between text-zinc-500">
                        <span>{deliveryType === 'recojo' ? 'Recojo en local' : 'Delivery'}</span>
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
                      onClick={() => {
                        setCheckoutStep('entrega_pago');
                        setPaymentError(null);
                      }}
                      className="w-full h-12 px-4 rounded-2xl text-white text-sm font-black inline-flex items-center justify-center gap-2 shadow-lg active:scale-[0.98] transition whitespace-nowrap"
                      style={{ backgroundColor: primaryColor }}
                    >
                      <span>Continuar a entrega y pago</span>
                      <span className="opacity-85">·</span>
                      <span className="tabular-nums">{formatSoles(discountedSubtotal)}</span>
                      <ArrowRight className="w-4 h-4" />
                    </button>
                  ) : (
                    <button
                      type="button"
                      data-track-label="Confirmar y Enviar Pedido"
                      disabled={isPaying || !checkoutValidation.valid}
                      onClick={handlePayAndConfirm}
                      className="w-full h-12 px-4 rounded-2xl text-white text-sm font-black inline-flex items-center justify-center gap-2 shadow-lg active:scale-[0.98] transition whitespace-nowrap disabled:opacity-45 disabled:cursor-not-allowed"
                      style={{ backgroundColor: primaryColor }}
                    >
                      {isPaying ? (
                        <>
                          <Loader2 className="w-4 h-4 animate-spin" />
                          <span>Confirmando pedido...</span>
                        </>
                      ) : (
                        <>
                          {selectedPayment === 'culqi' ? <CreditCard className="w-4 h-4" /> : <Send className="w-4 h-4" />}
                          <span>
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
                    data-track-label="Cerrar Carta y Volver al Chat"
                    onClick={() => closeCartaAndReturnToChat(true)}
                    className="w-full h-12 px-4 rounded-2xl text-white text-sm font-black inline-flex items-center justify-center gap-2 shadow-lg active:scale-[0.98] transition whitespace-nowrap"
                    style={{ backgroundColor: '#25D366' }}
                  >
                    <MessageCircle className="w-4 h-4" />
                    <span>Cerrar carta y volver al chat</span>
                  </button>
                )}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};

