import React, { useMemo, useState, useEffect, useRef } from 'react';
import {
  Search,
  X,
  ShoppingBag,
  Plus,
  Minus,
  Trash2,
  MapPin,
  SlidersHorizontal,
  Check,
  Send,
  Share2,
  Sparkles,
  Store,
  Truck,
  ChevronDown,
  CreditCard,
  Wallet,
  Building2,
  Banknote,
  Lock,
  CheckCircle2,
  Loader2,
  ShieldCheck,
  AlertCircle,
  UserCheck,
  Navigation,
} from 'lucide-react';
import { useOrderCatalog } from '../../context/OrderCatalogContext';
import { useSettings } from '../../context/SettingsContext';
import { useStoreCustomer } from '../../context/StoreCustomerContext';
import { Order, OrderItem, PaymentMethod, Product } from '../../types/catalog';
import { ProductCustomizerModal } from '../common/ProductCustomizerModal';
import {
  resolveProductAvailability,
  resolveProductBasePrice,
  resolveProductCompareAtPrice,
  resolveSizePrice,
} from '../../utils/productPricing';
import { buildWhatsAppEndpoint, loadWhatsAppConfig } from '../../utils/whatsappService';
import { forcePersistKeyToServer } from '../../utils/diskPersistence';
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

interface WhatsAppWebviewMenuProps {
  initialBranchId?: string | null;
  initialPhone?: string | null;
}

type ActivePaymentOptionId = 'culqi' | 'yape_plin' | 'transferencia' | 'efectivo';

const normalizeSearch = (value: string) =>
  String(value || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim();

const formatSoles = (amount: number) => `S/ ${Number(amount || 0).toFixed(2)}`;

export const WhatsAppWebviewMenu: React.FC<WhatsAppWebviewMenuProps> = ({
  initialBranchId,
  initialPhone,
}) => {
  const { products, createOrder, customers } = useOrderCatalog();
  const { activeTenant, tenants, customization, companyInfo, dispatchToast } = useSettings();
  const { allCustomerAccounts } = useStoreCustomer();

  const availableTenants = useMemo(() => tenants || [], [tenants]);

  const [selectedTenantId, setSelectedTenantId] = useState<string>(() => {
    if (initialBranchId && availableTenants.some((t) => t.id === initialBranchId)) {
      return initialBranchId;
    }
    return activeTenant?.id || availableTenants[0]?.id || 'tenant-1';
  });

  const appliedInitialBranchRef = useRef<string | null>(null);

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

  const [searchQuery, setSearchQuery] = useState('');
  const [searchModalOpen, setSearchModalOpen] = useState(false);
  const searchInputRef = useRef<HTMLInputElement>(null);
  const [selectedCategory, setSelectedCategory] = useState<string>('all');

  useEffect(() => {
    if (!searchModalOpen) return;
    const t = window.setTimeout(() => searchInputRef.current?.focus(), 60);
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setSearchModalOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.clearTimeout(t);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [searchModalOpen]);

  // Producto actualmente abierto en el personalizador (con todas sus lógicas, extras y sub-extras)
  const [customizingProduct, setCustomizingProduct] = useState<Product | null>(null);

  // Carrito / Comanda Virtual del Webview
  const [cart, setCart] = useState<OrderItem[]>([]);
  const [drawerOpen, setDrawerOpen] = useState(false);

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
  const [deliveryType, setDeliveryType] = useState<'delivery' | 'recojo'>('delivery');
  const [address, setAddress] = useState('');
  const [reference, setReference] = useState('');
  const [customerName, setCustomerName] = useState('');
  const [customerPhoneInput, setCustomerPhoneInput] = useState(() => {
    const clean = String(initialPhone || '').trim();
    return /^[A-Z]{2}\./i.test(clean) || /^\d{16,}$/.test(clean) ? '' : clean;
  });
  const [customerDni, setCustomerDni] = useState('');
  const [customerEmail, setCustomerEmail] = useState('');
  const [matchedAccountName, setMatchedAccountName] = useState<string | null>(null);

  // Estado de pago obligatorio antes de enviar a WhatsApp
  const [operationCode, setOperationCode] = useState('');
  const [cashTendered, setCashTendered] = useState('');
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
    setIsLocating(true);
    setGeoError(null);
    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        const lat = Number(pos.coords.latitude.toFixed(6));
        const lng = Number(pos.coords.longitude.toFixed(6));
        setUserCoords({ lat, lng });
        setIsLocating(false);

        // Evaluar automáticamente si otra sucursal cubre esta zona para delivery
        const best = findBestBranchForPoint([lng, lat], availableTenants);
        if (best.anyCovered && best.matchedTenant && best.matchedTenant.id !== selectedTenantId) {
          const currentEval = best.evaluations.get(selectedTenantId);
          if (!currentEval?.covered) {
            setSelectedTenantId(best.matchedTenant.id);
          }
        }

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
    if (!rawPhone) return;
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
    const waCfg = loadWhatsAppConfig();
    const endpoint = buildWhatsAppEndpoint(
      waCfg.realtimeServerUrl,
      `/api/whatsapp/webview-customer?phone=${encodeURIComponent(rawPhone)}`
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
        if (c.phone) setCustomerPhoneInput((prev) => prev || c.phone);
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
  }, [initialPhone, allCustomerAccounts, customers]);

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
    () => enabledPaymentMethods[0]?.id || 'culqi'
  );
  const [culqiFlow, setCulqiFlow] = useState<CulqiPreferredFlow>(() =>
    culqiConfig?.yapeEnabled !== false ? 'yape_express' : 'tarjeta'
  );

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
    const q = normalizeSearch(searchQuery);
    return visibleProducts.filter((p) => {
      if (selectedCategory !== 'all' && p.category !== selectedCategory) return false;
      if (!q) return true;
      const subOptNames = (p.subOptions || [])
        .filter((g) => g && g.enabled !== false)
        .flatMap((g) => [g.name, ...(g.choices || []).map((c) => c.name)])
        .join(' ');
      const hay = normalizeSearch(`${p.name} ${p.description || ''} ${p.category} ${subOptNames}`);
      return q.split(/\s+/).every((word) => hay.includes(word));
    });
  }, [visibleProducts, selectedCategory, searchQuery]);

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
  const grandTotal = Number((subtotal + effectiveDeliveryFee).toFixed(2));
  const isDeliveryBlockedByCoverage =
    deliveryType === 'delivery' && Boolean(userCoords) && deliveryComputation.isOutOfRange;

  const brandName = customization.appName || companyInfo.commercialName || 'Carta Express';
  const brandLogoUrl = customization.logoLight || customization.logoDark || '';
  const primaryColor = customization.primaryColor || '#e11d48';

  const resolveBranchWhatsAppDigits = () => {
    const candidates = [
      currentBranch?.operations?.phone,
      companyInfo?.socialLinks?.whatsapp,
      companyInfo?.phone,
    ];
    for (const c of candidates) {
      const digits = String(c || '').replace(/\D/g, '');
      if (digits.length === 9 && digits.startsWith('9')) return `51${digits}`;
      if (digits.length >= 10) return digits;
    }
    return '';
  };

  const buildConfirmedWhatsAppText = (order: Order, refCode: string) => {
    const lines: string[] = [];
    lines.push(`✅ *PEDIDO CONFIRMADO #${order.orderNumber}*`);
    if (currentBranch?.name) lines.push(`🏪 Sede: *${currentBranch.name}*`);
    if (order.customerName) lines.push(`👤 Cliente: *${order.customerName}*${order.customerDni ? ` (DNI ${order.customerDni})` : ''}`);
    lines.push('');
    order.items.forEach((it, idx) => {
      const sizeStr = it.size?.name ? ` (${it.size.name})` : '';
      lines.push(`${idx + 1}. *${it.quantity}x ${it.productName}*${sizeStr} — *${formatSoles(it.totalPrice)}*`);
      if (it.halfAndHalf?.firstHalfName && it.halfAndHalf?.secondHalfName) {
        lines.push(`   • Mitades: ${it.halfAndHalf.firstHalfName} / ${it.halfAndHalf.secondHalfName}`);
      }
      if (Array.isArray(it.subOptions) && it.subOptions.length > 0) {
        it.subOptions.forEach((so) => {
          const qtyStr = so.quantity && so.quantity > 1 ? ` x${so.quantity}` : '';
          const deltaStr = so.priceDelta > 0 ? ` (+${formatSoles(so.priceDelta * (so.quantity || 1))})` : '';
          lines.push(`   • ${so.groupName.replace(/:+$/, '')}: ${so.choiceName}${qtyStr}${deltaStr}`);
        });
      }
      if (Array.isArray(it.extras) && it.extras.length > 0) {
        const extStr = it.extras
          .map((e) => `${e.name}${e.quantity > 1 ? ` x${e.quantity}` : ''}`)
          .join(', ');
        lines.push(`   • Extras: ${extStr}`);
      }
      if (it.notes?.trim()) {
        lines.push(`   • Nota: ${it.notes.trim()}`);
      }
    });
    lines.push('');
    lines.push(`🚚 Entrega: *${deliveryType === 'recojo' ? 'Recojo en sucursal' : 'Delivery'}*`);
    if (deliveryType === 'delivery' && order.deliveryAddress) {
      lines.push(`📍 Dirección: ${order.deliveryAddress}${order.deliveryReference ? ` (${order.deliveryReference})` : ''}`);
    }
    const payLabels: Record<string, string> = {
      culqi: 'Tarjeta / Yape Online (Pagado)',
      yape_plin: 'Yape / Plin (Pagado)',
      transferencia: 'Transferencia (Pagado)',
      efectivo: 'Efectivo (Confirmado)',
    };
    lines.push(`💳 Pago: *${payLabels[order.paymentMethod] || order.paymentMethod}*${refCode ? ` · Op: ${refCode}` : ''}`);
    if (order.deliveryFee > 0) {
      lines.push(`🛵 Delivery: ${formatSoles(order.deliveryFee)}`);
    }
    lines.push(`💰 *TOTAL: ${formatSoles(order.total)}*`);
    return lines.join('\n');
  };

  const redirectToWhatsAppChat = (order: Order, refCode: string) => {
    const waDigits = resolveBranchWhatsAppDigits();
    const summaryText = buildConfirmedWhatsAppText(order, refCode);
    if (waDigits) {
      window.location.href = `https://wa.me/${waDigits}?text=${encodeURIComponent(summaryText)}`;
    } else {
      dispatchToast('Pedido confirmado', `Tu pedido #${order.orderNumber} fue registrado.`, 'success');
    }
  };

  const handlePayAndConfirm = async () => {
    if (cart.length === 0 || isPaying) return;
    setPaymentError(null);

    if (deliveryType === 'delivery' && isDeliveryBlockedByCoverage) {
      setPaymentError('Tu ubicación está fuera de nuestra zona de cobertura de delivery. Puedes elegir Recojo en local.');
      return;
    }
    if (deliveryType === 'delivery' && !address.trim()) {
      setPaymentError('Ingresa tu dirección de entrega para continuar con el pago.');
      return;
    }
    if (
      (selectedPayment === 'yape_plin' || selectedPayment === 'transferencia') &&
      operationCode.trim().length < 4
    ) {
      setPaymentError('Ingresa el número de operación del pago para validar y activar el envío.');
      return;
    }

    setIsPaying(true);
    try {
      let paymentRef = operationCode.trim();
      let finalPaymentMethod: PaymentMethod = selectedPayment;
      let isPaidNow = false;

      if (selectedPayment === 'culqi') {
        if (!hasRealCulqi || !culqiConfig) {
          setPaymentError('La pasarela Culqi no está configurada con llaves reales. Contacta al administrador.');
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
          setPaymentError(res.errorMessage || 'El pago no se completó. No se generó ningún pedido.');
          setIsPaying(false);
          return;
        }
        paymentRef = res.referenceId;
        finalPaymentMethod =
          res.methodUsed === 'yape' || res.methodUsed === 'billetera' ? 'yape_plin' : 'culqi';
        isPaidNow = true;
      } else if (selectedPayment === 'yape_plin' || selectedPayment === 'transferencia') {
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

      const resolvedPhone = customerPhoneInput.trim() || String(initialPhone || '').trim();
      const resolvedName = customerName.trim() || matchedAccountName || 'Cliente WhatsApp';
      const resolvedAddress = deliveryType === 'recojo' ? 'Recojo en Sucursal' : address.trim();
      const resolvedRef = [
        reference.trim(),
        userCoords ? `GPS: https://maps.google.com/?q=${userCoords.lat},${userCoords.lng}` : '',
        paymentRef ? `Pago: ${paymentRef}` : '',
      ]
        .filter(Boolean)
        .join(' · ');

      // 1) Recién AHORA (con pago 100% aprobado en Culqi/pasarela) emitir el pedido oficial en el ERP como PAGADO
      const created = createOrder({
        tenantId: selectedTenantId,
        channel: deliveryType === 'recojo' ? 'pos-takeaway' : 'online',
        customerName: resolvedName,
        customerPhone: resolvedPhone,
        ...(customerDni.trim() ? { customerDni: customerDni.trim() } : {}),
        deliveryAddress: resolvedAddress,
        deliveryReference: resolvedRef || 'Pedido pagado y confirmado desde Carta Express Webview',
        paymentMethod: finalPaymentMethod,
        paymentStatus: 'pagado',
        culqiReference: paymentRef || undefined,
        subtotal,
        deliveryFee: effectiveDeliveryFee,
        discount: 0,
        total: grandTotal,
        estimatedMinutes: 35,
        items: cart,
      });
      trackWebviewEvent({
        eventType: 'order_completed',
        branchId: selectedTenantId,
        hasPhone: Boolean(initialPhone),
        orderTotal: grandTotal,
      });
      behaviorCaptureRef.current?.markCompletedOrder();
      try {
        const latestOrdersJson = localStorage.getItem('kh_orders_list');
        if (latestOrdersJson) {
          void forcePersistKeyToServer('kh_orders_list', latestOrdersJson);
        }
      } catch {
        // noop
      }

      // 2) Sincronizar pedido confirmado + datos registrados al servidor Node.js (keepalive: true para que termine incluso si cierran el Webview)
      const targetPhoneForBot = String(initialPhone || resolvedPhone || '').trim();
      if (targetPhoneForBot) {
        try {
          const waCfg = loadWhatsAppConfig();
          const endpoint = buildWhatsAppEndpoint(waCfg.realtimeServerUrl, '/api/whatsapp/webview-comanda');
          await fetch(endpoint, {
            method: 'POST',
            keepalive: true,
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              phone: targetPhoneForBot,
              branchId: selectedTenantId,
              customerName: resolvedName,
              customerPhone: resolvedPhone,
              customerDni: customerDni.trim() || undefined,
              customerEmail: customerEmail.trim() || undefined,
              deliveryType,
              address: resolvedAddress,
              reference: resolvedRef,
              paymentMethod: finalPaymentMethod,
              paymentStatus: 'pagado',
              paymentReference: paymentRef,
              confirmedOrder: created,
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
        } catch {
          // continuar aunque el servidor Node no responda
        }
      }

      setConfirmedOrder(created);
      setPaymentRefUsed(paymentRef);
      dispatchToast('¡Pago confirmado!', `Pedido #${created.orderNumber} listo. Redirigiendo a WhatsApp...`, 'success');

      // 4) Redirigir automáticamente al chat de WhatsApp ya con el pedido confirmado
      window.setTimeout(() => {
        redirectToWhatsAppChat(created, paymentRef);
      }, 1100);
    } catch (err) {
      setPaymentError(err instanceof Error ? err.message : 'No se pudo completar el pago.');
    } finally {
      setIsPaying(false);
    }
  };

  return (
    <div className="min-h-dvh bg-[#F6F6F8] dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100 pb-32 antialiased">
      {/* Sticky Mobile-First Native Header */}
      <header className="sticky top-0 z-30 bg-white/92 dark:bg-zinc-950/92 backdrop-blur-xl border-b border-zinc-200/75 dark:border-zinc-800/80 shadow-[0_1px_12px_rgba(0,0,0,0.03)]">
        <div className="max-w-lg mx-auto px-3.5 pt-2.5 pb-2.5 space-y-2.5">
          {/* Top Row: Brand Logo/Name + Modern Circular Search Button */}
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5 min-w-0 flex-1">
              {brandLogoUrl ? (
                <img
                  src={brandLogoUrl}
                  alt={brandName}
                  className="w-9 h-9 rounded-xl object-cover border border-zinc-200/80 dark:border-zinc-700 shadow-2xs shrink-0"
                />
              ) : (
                <div
                  className="w-9 h-9 rounded-xl flex items-center justify-center text-white font-black text-sm shadow-xs shrink-0"
                  style={{ backgroundColor: primaryColor }}
                >
                  {brandName.slice(0, 1).toUpperCase()}
                </div>
              )}
              <h1 className="text-[15px] font-black tracking-[-0.02em] text-zinc-950 dark:text-white truncate leading-tight">
                {brandName}
              </h1>
            </div>

            <button
              type="button"
              onClick={() => setSearchModalOpen(true)}
              aria-label="Buscar productos"
              style={{ touchAction: 'manipulation' }}
              className="relative w-10 h-10 rounded-full bg-zinc-100/95 dark:bg-zinc-900 border border-zinc-200/85 dark:border-zinc-800 text-zinc-700 dark:text-zinc-200 hover:bg-zinc-200/70 dark:hover:bg-zinc-800 flex items-center justify-center shadow-2xs active:scale-[0.92] transition-transform duration-150 shrink-0 select-none"
            >
              <Search className="w-[18px] h-[18px]" />
              {searchQuery.trim().length > 0 && (
                <span
                  style={{ backgroundColor: primaryColor }}
                  className="absolute top-1.5 right-1.5 w-2.5 h-2.5 rounded-full ring-2 ring-white dark:ring-zinc-950"
                />
              )}
            </button>
          </div>

          {/* Horizontal Category Pills */}
          <div
            style={{ touchAction: 'pan-x' }}
            className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-0.5 -mx-1 px-1"
          >
            <button
              type="button"
              onClick={() => setSelectedCategory('all')}
              style={{
                touchAction: 'manipulation',
                ...(selectedCategory === 'all' ? { backgroundColor: primaryColor } : {}),
              }}
              className={`h-9 px-3.5 rounded-full text-xs font-extrabold whitespace-nowrap shrink-0 inline-flex items-center gap-1.5 active:scale-[0.96] transition-transform duration-150 select-none ${
                selectedCategory === 'all'
                  ? 'text-white shadow-sm'
                  : 'bg-zinc-100 dark:bg-zinc-900 border border-zinc-200/70 dark:border-zinc-800 text-zinc-700 dark:text-zinc-300'
              }`}
            >
              <span>Todos</span>
              <span
                className={`px-1.5 py-0.5 rounded-full text-[10px] font-black tabular-nums leading-none ${
                  selectedCategory === 'all'
                    ? 'bg-white/20 text-white'
                    : 'bg-zinc-200/80 dark:bg-zinc-800 text-zinc-500 dark:text-zinc-400'
                }`}
              >
                {visibleProducts.length}
              </span>
            </button>
            {activeCategories.map((cat) => {
              const count = visibleProducts.filter((p) => p.category === cat.id).length;
              const isActive = selectedCategory === cat.id;
              return (
                <button
                  key={cat.id}
                  type="button"
                  onClick={() => setSelectedCategory(cat.id)}
                  style={{
                    touchAction: 'manipulation',
                    ...(isActive ? { backgroundColor: primaryColor } : {}),
                  }}
                  className={`h-9 px-3.5 rounded-full text-xs font-extrabold whitespace-nowrap shrink-0 inline-flex items-center gap-1.5 active:scale-[0.96] transition-transform duration-150 select-none ${
                    isActive
                      ? 'text-white shadow-sm'
                      : 'bg-zinc-100 dark:bg-zinc-900 border border-zinc-200/70 dark:border-zinc-800 text-zinc-700 dark:text-zinc-300'
                  }`}
                >
                  <span>{cat.name}</span>
                  <span
                    className={`px-1.5 py-0.5 rounded-full text-[10px] font-black tabular-nums leading-none ${
                      isActive
                        ? 'bg-white/20 text-white'
                        : 'bg-zinc-200/80 dark:bg-zinc-800 text-zinc-500 dark:text-zinc-400'
                    }`}
                  >
                    {count}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      </header>

      {/* Main Product Feed */}
      <main className="max-w-lg mx-auto px-4 pt-3.5 space-y-3">
        {matchedAccountName && (
          <div className="px-3.5 py-2.5 rounded-2xl bg-emerald-500/10 border border-emerald-500/25 flex items-center gap-2.5 text-xs text-emerald-800 dark:text-emerald-300">
            <UserCheck className="w-4 h-4 shrink-0" />
            <span className="truncate">
              Hola <strong>{matchedAccountName}</strong>, tus datos se cargarán automáticamente.
            </span>
          </div>
        )}

        {filteredProducts.length === 0 ? (
          <div className="py-16 text-center space-y-2.5">
            <div className="w-12 h-12 rounded-2xl bg-zinc-200/70 dark:bg-zinc-800 mx-auto flex items-center justify-center text-zinc-400">
              <Search className="w-5 h-5" />
            </div>
            <p className="text-sm font-extrabold text-zinc-800 dark:text-zinc-200">
              No encontramos productos
            </p>
            <p className="text-xs text-zinc-500">
              Prueba con otra palabra o selecciona otra categoría.
            </p>
            {(searchQuery || selectedCategory !== 'all') && (
              <button
                type="button"
                onClick={() => {
                  setSearchQuery('');
                  setSelectedCategory('all');
                }}
                style={{ backgroundColor: primaryColor, touchAction: 'manipulation' }}
                className="mt-2 px-4 py-2.5 rounded-full text-xs font-extrabold text-white active:scale-[0.96] transition-transform select-none"
              >
                Ver toda la carta
              </button>
            )}
          </div>
        ) : (
          <div className="grid grid-cols-2 gap-3">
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
                    {discountPct >= 5 && (
                      <span className="absolute top-2 left-2 px-2 py-0.5 rounded-full bg-emerald-600 text-white text-[10px] font-black tabular-nums shadow-xs">
                        -{discountPct}%
                      </span>
                    )}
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

      {/* Animated Modern Search Modal */}
      {searchModalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Buscar productos"
          onClick={() => setSearchModalOpen(false)}
          className="fixed inset-0 z-50 bg-zinc-950/50 backdrop-blur-md flex items-start justify-center p-3 sm:p-5 pt-[max(1rem,env(safe-area-inset-top))]"
          style={{ animation: 'khWebviewFadeIn 180ms cubic-bezier(0.23, 1, 0.32, 1) forwards' }}
        >
          <style>{`
            @keyframes khWebviewFadeIn {
              from { opacity: 0; }
              to { opacity: 1; }
            }
            @keyframes khWebviewSearchPop {
              from { opacity: 0; transform: translateY(-10px) scale(0.96); }
              to { opacity: 1; transform: translateY(0) scale(1); }
            }
          `}</style>
          <div
            onClick={(e) => e.stopPropagation()}
            style={{ animation: 'khWebviewSearchPop 220ms cubic-bezier(0.23, 1, 0.32, 1) forwards' }}
            className="w-full max-w-lg rounded-[26px] bg-white dark:bg-zinc-900 border border-zinc-200/80 dark:border-zinc-800 shadow-[0_24px_60px_-16px_rgba(0,0,0,0.35)] overflow-hidden flex flex-col max-h-[82dvh]"
          >
            {/* Modal Search Input Header */}
            <div className="p-3.5 border-b border-zinc-100 dark:border-zinc-800 flex items-center gap-2.5">
              <div className="relative flex-1 min-w-0">
                <Search
                  className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
                  style={{ color: primaryColor }}
                />
                <input
                  ref={searchInputRef}
                  type="search"
                  enterKeyHint="search"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="¿Qué te provoca hoy?"
                  className="w-full h-11 pl-10 pr-9 rounded-2xl bg-zinc-100/90 dark:bg-zinc-800 border border-transparent focus:border-zinc-300 dark:focus:border-zinc-600 focus:bg-white dark:focus:bg-zinc-950 text-[16px] sm:text-sm font-medium text-zinc-950 dark:text-white placeholder:text-zinc-400 outline-none transition-[background-color,border-color] duration-150"
                />
                {searchQuery && (
                  <button
                    type="button"
                    aria-label="Limpiar búsqueda"
                    onClick={() => {
                      setSearchQuery('');
                      searchInputRef.current?.focus();
                    }}
                    style={{ touchAction: 'manipulation' }}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 w-6 h-6 rounded-full bg-zinc-200/90 dark:bg-zinc-700 flex items-center justify-center text-zinc-600 dark:text-zinc-200 active:scale-90 transition-transform"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>

              <button
                type="button"
                onClick={() => setSearchModalOpen(false)}
                style={{ touchAction: 'manipulation' }}
                className="h-10 px-3.5 rounded-2xl bg-zinc-100 dark:bg-zinc-800 hover:bg-zinc-200/80 dark:hover:bg-zinc-700 text-xs font-extrabold text-zinc-700 dark:text-zinc-200 active:scale-[0.95] transition-transform duration-150 whitespace-nowrap shrink-0 select-none"
              >
                Cerrar
              </button>
            </div>

            {/* Modal Live Body */}
            <div className="flex-1 overflow-y-auto p-3.5 space-y-3">
              {!searchQuery.trim() ? (
                <div className="space-y-3">
                  <p className="text-[11px] font-extrabold uppercase tracking-wider text-zinc-400 px-1">
                    Explorar categorías
                  </p>
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedCategory('all');
                        setSearchModalOpen(false);
                      }}
                      style={{ touchAction: 'manipulation' }}
                      className="px-3.5 py-2 rounded-full bg-zinc-100 dark:bg-zinc-800 text-xs font-bold text-zinc-800 dark:text-zinc-100 active:scale-95 transition-transform whitespace-nowrap shrink-0 select-none"
                    >
                      Toda la carta ({visibleProducts.length})
                    </button>
                    {activeCategories.map((cat) => (
                      <button
                        key={cat.id}
                        type="button"
                        onClick={() => {
                          setSelectedCategory(cat.id);
                          setSearchModalOpen(false);
                        }}
                        style={{ touchAction: 'manipulation' }}
                        className="px-3.5 py-2 rounded-full bg-zinc-100 dark:bg-zinc-800 text-xs font-bold text-zinc-800 dark:text-zinc-100 active:scale-95 transition-transform whitespace-nowrap shrink-0 select-none"
                      >
                        {cat.name}
                      </button>
                    ))}
                  </div>
                </div>
              ) : filteredProducts.length === 0 ? (
                <div className="py-10 text-center space-y-1.5">
                  <p className="text-sm font-extrabold text-zinc-800 dark:text-zinc-100">
                    Sin resultados para "{searchQuery}"
                  </p>
                  <p className="text-xs text-zinc-500">
                    Intenta con otro nombre o ingrediente.
                  </p>
                </div>
              ) : (
                <div className="space-y-2">
                  <p className="text-[11px] font-extrabold uppercase tracking-wider text-zinc-400 px-1">
                    {filteredProducts.length}{' '}
                    {filteredProducts.length === 1 ? 'resultado' : 'resultados'}
                  </p>
                  {filteredProducts.map((product) => {
                    const isAvailable = resolveProductAvailability(product, selectedTenantId);
                    const { price, isFrom } = getProductDisplayPrice(product);
                    const customizable = productNeedsCustomizer(product);
                    return (
                      <button
                        key={product.id}
                        type="button"
                        disabled={!isAvailable}
                        onClick={() => {
                          setSearchModalOpen(false);
                          handleQuickAddOrCustomize(product, true);
                        }}
                        style={{ touchAction: 'manipulation' }}
                        className="w-full flex items-center gap-3 p-2.5 rounded-2xl bg-zinc-50/90 dark:bg-zinc-800/60 hover:bg-zinc-100 dark:hover:bg-zinc-800 border border-zinc-200/60 dark:border-zinc-700/60 text-left active:scale-[0.98] transition-transform duration-150 disabled:opacity-50"
                      >
                        <div className="w-14 h-14 rounded-xl bg-white dark:bg-zinc-900 border border-zinc-200/70 dark:border-zinc-700 overflow-hidden shrink-0 p-1 flex items-center justify-center">
                          {product.imageUrl ? (
                            <img
                              src={product.imageUrl}
                              alt={product.name}
                              className="w-full h-full object-contain"
                            />
                          ) : (
                            <span className="text-sm">🍽️</span>
                          )}
                        </div>
                        <div className="flex-1 min-w-0">
                          <span className="block text-[13px] font-extrabold text-zinc-950 dark:text-white truncate">
                            {product.name}
                          </span>
                          <span className="block text-xs font-black tabular-nums mt-0.5" style={{ color: primaryColor }}>
                            {isFrom ? 'Desde ' : ''}
                            {formatSoles(price)}
                          </span>
                        </div>
                        <span
                          style={{ backgroundColor: primaryColor }}
                          className="h-8 px-3 rounded-full text-[11px] font-extrabold text-white inline-flex items-center gap-1 whitespace-nowrap shrink-0"
                        >
                          <Plus className="w-3 h-3 stroke-[2.5]" />
                          <span>{customizable ? 'Elegir' : 'Agregar'}</span>
                        </span>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Sticky Bottom Thumb-Zone Cart Bar */}
      {totalItemsCount > 0 && (
        <div className="fixed inset-x-0 bottom-0 z-30 p-3.5 pb-[max(0.85rem,env(safe-area-inset-bottom))] bg-gradient-to-t from-[#F6F6F8] via-[#F6F6F8]/95 to-transparent dark:from-zinc-950 dark:via-zinc-950/95 pointer-events-none">
          <div className="max-w-lg mx-auto pointer-events-auto">
            <button
              type="button"
              onClick={() => setDrawerOpen(true)}
              style={{ backgroundColor: primaryColor, touchAction: 'manipulation' }}
              className="w-full h-14 px-4 rounded-2xl text-white shadow-[0_12px_30px_-8px_rgba(0,0,0,0.35)] flex items-center justify-between gap-3 active:scale-[0.98] transition-transform duration-150 select-none"
            >
              <div className="flex items-center gap-2.5">
                <span className="min-w-[28px] h-7 px-2 rounded-xl bg-white/20 flex items-center justify-center text-xs font-black tabular-nums">
                  {totalItemsCount}
                </span>
                <div className="text-left leading-tight">
                  <div className="text-sm font-black">
                    {confirmedOrder ? `Pedido #${confirmedOrder.orderNumber} confirmado` : 'Ver comanda y pagar'}
                  </div>
                  <div className="text-[10px] text-white/85">
                    {confirmedOrder ? 'Toca para volver al chat de WhatsApp' : 'Completa el pago para confirmar tu pedido'}
                  </div>
                </div>
              </div>
              <div className="flex items-center gap-1.5 font-black text-base shrink-0">
                <span>{formatSoles(subtotal)}</span>
                <ShoppingBag className="w-4 h-4" />
              </div>
            </button>
          </div>
        </div>
      )}

      {/* Product Customizer Modal (100% de lógicas, tamaños, múltiples, incluidos, extras y sub-extras del ERP) */}
      <ProductCustomizerModal
        product={customizingProduct}
        isOpen={Boolean(customizingProduct)}
        onClose={() => setCustomizingProduct(null)}
        onAddToCart={handleAddToCart}
        mode="storefront"
        previewTenantId={selectedTenantId}
      />

      {/* Ergonomic Mobile Comanda & Payment Bottom Sheet */}
      {drawerOpen && (
        <div
          className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-end justify-center"
          onClick={() => setDrawerOpen(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-lg max-h-[90vh] rounded-t-3xl bg-white dark:bg-zinc-900 border-t border-zinc-200 dark:border-zinc-800 flex flex-col overflow-hidden shadow-2xl"
          >
            {/* Sheet Handle & Header */}
            <div className="pt-2.5 pb-3 px-4 border-b border-zinc-200 dark:border-zinc-800 flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <span className="text-lg">{confirmedOrder ? '✅' : '🧾'}</span>
                <div>
                  <h3 className="text-sm font-black text-zinc-900 dark:text-white">
                    {confirmedOrder ? `Pedido #${confirmedOrder.orderNumber} Confirmado` : `Tu Comanda (${totalItemsCount})`}
                  </h3>
                  <p className="text-[11px] text-zinc-500">
                    {currentBranch?.name || brandName}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setDrawerOpen(false)}
                className="w-9 h-9 rounded-full bg-zinc-100 dark:bg-zinc-800 flex items-center justify-center text-zinc-500"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Scrollable Body */}
            <div className="flex-1 overflow-y-auto px-4 py-3 space-y-3">
              {confirmedOrder && (
                <div className="p-3.5 rounded-2xl bg-emerald-500/10 border border-emerald-500/30 space-y-1">
                  <div className="flex items-center gap-2 text-xs font-black text-emerald-700 dark:text-emerald-300">
                    <CheckCircle2 className="w-4 h-4 shrink-0" />
                    <span>¡Pago realizado y pedido #{confirmedOrder.orderNumber} confirmado!</span>
                  </div>
                  <p className="text-[11px] text-emerald-700/90 dark:text-emerald-300/90">
                    Tus datos y pedido ya están registrados. Toca el botón de abajo para regresar a tu chat de WhatsApp.
                  </p>
                </div>
              )}

              {paymentError && (
                <div className="p-3 rounded-2xl bg-rose-500/10 border border-rose-500/30 flex items-start gap-2 text-xs font-semibold text-rose-700 dark:text-rose-300">
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{paymentError}</span>
                </div>
              )}

              {cart.length === 0 ? (
                <p className="text-center text-xs text-zinc-500 py-8">
                  Tu comanda está vacía. Agrega productos desde la carta.
                </p>
              ) : (
                <>
                  {/* Items */}
                  <div className="space-y-2">
                    {cart.map((it) => (
                      <div
                        key={it.itemId}
                        className="p-3 rounded-2xl bg-zinc-50 dark:bg-zinc-800/60 border border-zinc-200/80 dark:border-zinc-700/60 space-y-1.5"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <div className="text-xs font-black text-zinc-900 dark:text-white leading-snug">
                              {it.productName}
                              {it.size?.name ? ` (${it.size.name})` : ''}
                            </div>
                            {it.halfAndHalf && (
                              <div className="text-[11px] text-zinc-600 dark:text-zinc-400">
                                • Mitades: {it.halfAndHalf.firstHalfName} / {it.halfAndHalf.secondHalfName}
                              </div>
                            )}
                            {Array.isArray(it.subOptions) && it.subOptions.length > 0 && (
                              <div className="mt-0.5 space-y-0.5">
                                {it.subOptions.map((so, idx) => (
                                  <div key={idx} className="text-[11px] text-zinc-600 dark:text-zinc-400">
                                    • <span className="font-semibold">{so.groupName.replace(/:+$/, '')}:</span> {so.choiceName}
                                    {so.quantity && so.quantity > 1 ? ` x${so.quantity}` : ''}
                                    {so.priceDelta > 0 ? ` (+${formatSoles(so.priceDelta * (so.quantity || 1))})` : ''}
                                  </div>
                                ))}
                              </div>
                            )}
                            {Array.isArray(it.extras) && it.extras.length > 0 && (
                              <div className="text-[11px] text-orange-700 dark:text-orange-300 mt-0.5">
                                + Extras: {it.extras.map((e) => `${e.name}${e.quantity > 1 ? ` x${e.quantity}` : ''}`).join(', ')}
                              </div>
                            )}
                            {it.notes && (
                              <div className="text-[11px] italic text-zinc-500 mt-0.5">
                                Nota: {it.notes}
                              </div>
                            )}
                          </div>
                          <span className="text-xs font-black text-zinc-900 dark:text-white shrink-0">
                            {formatSoles(it.totalPrice)}
                          </span>
                        </div>

                        {!confirmedOrder && (
                          <div className="flex items-center justify-between pt-1">
                            <div className="inline-flex items-center gap-1 bg-white dark:bg-zinc-900 rounded-xl border border-zinc-200 dark:border-zinc-700 p-0.5">
                              <button
                                type="button"
                                onClick={() => updateCartItemQty(it.itemId, -1)}
                                className="w-7 h-7 rounded-lg flex items-center justify-center text-zinc-600 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800"
                              >
                                {it.quantity === 1 ? <Trash2 className="w-3.5 h-3.5 text-rose-500" /> : <Minus className="w-3.5 h-3.5" />}
                              </button>
                              <span className="w-6 text-center text-xs font-black">{it.quantity}</span>
                              <button
                                type="button"
                                onClick={() => updateCartItemQty(it.itemId, 1)}
                                className="w-7 h-7 rounded-lg flex items-center justify-center text-zinc-600 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800"
                              >
                                <Plus className="w-3.5 h-3.5" />
                              </button>
                            </div>
                            <span className="text-[11px] text-zinc-400">
                              {formatSoles(it.unitPrice)} c/u
                            </span>
                          </div>
                        )}
                      </div>
                    ))}
                  </div>

                  {/* Delivery & Datos */}
                  {!confirmedOrder && (
                    <div className="space-y-2.5 pt-2 border-t border-zinc-200 dark:border-zinc-800">
                      <div className="grid grid-cols-2 gap-2">
                        <button
                          type="button"
                          onClick={() => setDeliveryType('delivery')}
                          className={`h-10 rounded-xl border text-xs font-bold inline-flex items-center justify-center gap-1.5 transition ${
                            deliveryType === 'delivery'
                              ? 'border-transparent text-white'
                              : 'border-zinc-200 dark:border-zinc-700 text-zinc-600 dark:text-zinc-300'
                          }`}
                          style={deliveryType === 'delivery' ? { backgroundColor: primaryColor } : undefined}
                        >
                          <Truck className="w-3.5 h-3.5" />
                          Delivery
                        </button>
                        <button
                          type="button"
                          onClick={() => setDeliveryType('recojo')}
                          className={`h-10 rounded-xl border text-xs font-bold inline-flex items-center justify-center gap-1.5 transition ${
                            deliveryType === 'recojo'
                              ? 'border-transparent text-white'
                              : 'border-zinc-200 dark:border-zinc-700 text-zinc-600 dark:text-zinc-300'
                          }`}
                          style={deliveryType === 'recojo' ? { backgroundColor: primaryColor } : undefined}
                        >
                          <Store className="w-3.5 h-3.5" />
                          Recojo en local
                        </button>
                      </div>

                      <div className="grid grid-cols-2 gap-2">
                        <input
                          type="text"
                          value={customerName}
                          onChange={(e) => setCustomerName(e.target.value)}
                          placeholder="Tu nombre completo"
                          className="w-full h-10 px-3 rounded-xl bg-zinc-100 dark:bg-zinc-800 text-xs text-zinc-900 dark:text-white placeholder:text-zinc-400 outline-none"
                        />
                        <input
                          type="tel"
                          value={customerPhoneInput}
                          onChange={(e) => setCustomerPhoneInput(e.target.value)}
                          placeholder="Celular (9 dígitos)"
                          className="w-full h-10 px-3 rounded-xl bg-zinc-100 dark:bg-zinc-800 text-xs text-zinc-900 dark:text-white placeholder:text-zinc-400 outline-none"
                        />
                      </div>

                      {deliveryType === 'delivery' && (
                        <div className="space-y-2">
                          {/* Tarjeta de Geolocalización y Cobertura Delivery */}
                          <div
                            className={`p-3 rounded-2xl border space-y-2 ${
                              isDeliveryBlockedByCoverage
                                ? 'bg-rose-500/10 border-rose-500/30'
                                : userCoords
                                  ? 'bg-emerald-500/10 border-emerald-500/25'
                                  : 'bg-zinc-100/80 dark:bg-zinc-800/60 border-zinc-200 dark:border-zinc-700'
                            }`}
                          >
                            <div className="flex items-center justify-between gap-2">
                              <div className="flex items-center gap-1.5 min-w-0 text-xs font-bold">
                                <Navigation
                                  className={`w-3.5 h-3.5 shrink-0 ${
                                    isDeliveryBlockedByCoverage
                                      ? 'text-rose-500'
                                      : userCoords
                                        ? 'text-emerald-600 dark:text-emerald-400'
                                        : 'text-zinc-500'
                                  }`}
                                />
                                <span className="truncate">
                                  {isLocating
                                    ? 'Detectando tu ubicación...'
                                    : isDeliveryBlockedByCoverage
                                      ? 'Sin cobertura delivery en tu zona'
                                      : userCoords
                                        ? `Cobertura confirmada (${activeBranchDistanceInfo?.distanceKm?.toFixed(1) ?? '0.0'} km)`
                                        : 'Calcula el envío con tu GPS'}
                                </span>
                              </div>
                              <button
                                type="button"
                                disabled={isLocating}
                                onClick={() => requestUserLocation(false)}
                                className="px-2.5 py-1 rounded-xl bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-700 text-[11px] font-bold text-zinc-700 dark:text-zinc-200 whitespace-nowrap shrink-0 active:scale-95 transition"
                              >
                                {isLocating ? 'Ubicando...' : userCoords ? 'Actualizar GPS' : 'Usar mi GPS'}
                              </button>
                            </div>

                            {geoError && (
                              <p className="text-[11px] text-amber-700 dark:text-amber-300 font-medium">
                                {geoError}
                              </p>
                            )}

                            {userCoords && !isDeliveryBlockedByCoverage && (
                              <div className="flex items-center justify-between gap-2 text-[11px] text-emerald-700 dark:text-emerald-300">
                                <span className="truncate">
                                  Sede asignada: <strong>{currentBranch?.name}</strong> · {deliveryComputation.matchedBracketLabel}
                                </span>
                                <span className="font-black shrink-0">
                                  {effectiveDeliveryFee > 0 ? formatSoles(effectiveDeliveryFee) : 'GRATIS'}
                                </span>
                              </div>
                            )}

                            {isDeliveryBlockedByCoverage && (
                              <div className="space-y-1.5">
                                <p className="text-[11px] text-rose-700 dark:text-rose-300">
                                  {deliveryComputation.matchedBracketLabel}. Ninguna sede cercana llega por delivery hasta tu ubicación actual.
                                </p>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setDeliveryType('recojo');
                                    setPaymentError(null);
                                  }}
                                  className="h-8 px-3 rounded-xl bg-rose-600 text-white text-[11px] font-bold inline-flex items-center gap-1.5"
                                >
                                  <Store className="w-3.5 h-3.5" />
                                  Cambiar a Recojo en local cercano
                                </button>
                              </div>
                            )}
                          </div>

                          <input
                            type="text"
                            value={address}
                            onChange={(e) => setAddress(e.target.value)}
                            placeholder="Dirección de entrega *"
                            className="w-full h-10 px-3 rounded-xl bg-zinc-100 dark:bg-zinc-800 text-xs text-zinc-900 dark:text-white placeholder:text-zinc-400 outline-none"
                          />
                          <input
                            type="text"
                            value={reference}
                            onChange={(e) => setReference(e.target.value)}
                            placeholder="Referencia (opcional)"
                            className="w-full h-10 px-3 rounded-xl bg-zinc-100 dark:bg-zinc-800 text-xs text-zinc-900 dark:text-white placeholder:text-zinc-400 outline-none"
                          />
                        </div>
                      )}

                      {deliveryType === 'recojo' && (
                        <div className="p-3 rounded-2xl bg-zinc-100/80 dark:bg-zinc-800/60 border border-zinc-200 dark:border-zinc-700 space-y-2">
                          <div className="flex items-center justify-between gap-2">
                            <div className="flex items-center gap-1.5 min-w-0 text-xs font-bold text-zinc-900 dark:text-white">
                              <MapPin className="w-3.5 h-3.5 shrink-0" style={{ color: primaryColor }} />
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
                              className="px-2.5 py-1 rounded-xl bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-700 text-[11px] font-bold text-zinc-700 dark:text-zinc-200 whitespace-nowrap shrink-0 active:scale-95 transition"
                            >
                              {isLocating ? 'Ubicando...' : userCoords ? 'Actualizar GPS' : 'Ver más cercano'}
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
                                  onClick={() => setSelectedTenantId(tenant.id)}
                                  className={`w-full p-2.5 rounded-xl border text-left transition flex items-center justify-between gap-2 ${
                                    isSelected
                                      ? 'border-emerald-500 bg-emerald-500/10'
                                      : 'border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900'
                                  }`}
                                >
                                  <div className="min-w-0">
                                    <div className="flex items-center gap-1.5 flex-wrap">
                                      <span className="text-xs font-bold text-zinc-900 dark:text-white truncate">
                                        {tenant.name}
                                      </span>
                                      {isRecommended && (
                                        <span className="px-1.5 py-0.5 rounded-full bg-emerald-500 text-white text-[9px] font-black uppercase">
                                          Recomendado
                                        </span>
                                      )}
                                    </div>
                                    {tenant.operations?.address && (
                                      <div className="text-[10px] text-zinc-500 truncate mt-0.5">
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
                                    <div className="text-[10px] font-semibold text-emerald-600 dark:text-emerald-400">
                                      {isSelected ? 'Elegido ✓' : 'Elegir'}
                                    </div>
                                  </div>
                                </button>
                              );
                            })}
                          </div>
                        </div>
                      )}

                      {/* Métodos de Pago Configurados y Activos */}
                      <div className="space-y-2 pt-1">
                        <div className="text-[11px] font-bold text-zinc-700 dark:text-zinc-300 flex items-center gap-1.5">
                          <ShieldCheck className="w-3.5 h-3.5 text-emerald-500" />
                          <span>Método de pago activo</span>
                        </div>
                        <div className="grid grid-cols-2 gap-1.5">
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
                                onClick={() => {
                                  setSelectedPayment(pm.id);
                                  setPaymentError(null);
                                }}
                                className={`p-2.5 rounded-xl border text-left transition flex items-start gap-2 ${
                                  isSelected
                                    ? 'border-zinc-900 dark:border-white bg-zinc-900 dark:bg-white text-white dark:text-zinc-900'
                                    : 'border-zinc-200 dark:border-zinc-700 text-zinc-700 dark:text-zinc-300 bg-white dark:bg-zinc-900'
                                }`}
                              >
                                <Icon className="w-4 h-4 shrink-0 mt-0.5" />
                                <div className="min-w-0 leading-tight">
                                  <div className="text-[11px] font-bold truncate">{pm.label}</div>
                                  <div className={`text-[9px] truncate ${isSelected ? 'opacity-80' : 'text-zinc-400'}`}>
                                    {pm.subtitle}
                                  </div>
                                </div>
                              </button>
                            );
                          })}
                        </div>

                        {/* Detalles del método de pago seleccionado */}
                        {selectedPayment === 'culqi' && (
                          <div className="p-3 rounded-2xl bg-zinc-50 dark:bg-zinc-900/70 border border-zinc-200 dark:border-zinc-800 space-y-2">
                            <div className="flex items-center justify-between gap-2">
                              <span className="text-[11px] font-extrabold text-zinc-700 dark:text-zinc-200">
                                ¿Cómo deseas pagar con Culqi?
                              </span>
                              <span className="text-[10px] font-bold text-emerald-600 dark:text-emerald-400">
                                Confirmación automática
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
                          <div className="p-3 rounded-2xl bg-purple-500/5 border border-purple-500/20 space-y-2">
                            {activeWallets.map((w) => (
                              <div key={w.id} className="flex items-center gap-3">
                                {w.qrImageUrl && (
                                  <img
                                    src={w.qrImageUrl}
                                    alt={`QR ${w.provider}`}
                                    className="w-16 h-16 rounded-xl object-contain bg-white p-1 border border-zinc-200 shrink-0"
                                  />
                                )}
                                <div className="min-w-0 text-xs space-y-0.5">
                                  <div className="font-black text-zinc-900 dark:text-white">
                                    {w.provider}: {w.phone}
                                  </div>
                                  <div className="text-[11px] text-zinc-500 truncate">
                                    Titular: {w.holderName}
                                  </div>
                                </div>
                              </div>
                            ))}
                            <input
                              type="text"
                              value={operationCode}
                              onChange={(e) => setOperationCode(e.target.value)}
                              placeholder="Ingresa el N° de operación Yape/Plin *"
                              className="w-full h-10 px-3 rounded-xl bg-white dark:bg-zinc-900 border border-purple-500/30 text-xs text-zinc-900 dark:text-white placeholder:text-zinc-400 outline-none"
                            />
                          </div>
                        )}

                        {selectedPayment === 'transferencia' && activeBankAccounts.length > 0 && (
                          <div className="p-3 rounded-2xl bg-blue-500/5 border border-blue-500/20 space-y-2">
                            {activeBankAccounts.map((b) => (
                              <div key={b.id} className="text-xs space-y-0.5">
                                <div className="font-black text-zinc-900 dark:text-white">
                                  {b.bankName} ({b.accountType})
                                </div>
                                <div className="font-mono text-[11px] text-zinc-600 dark:text-zinc-300">
                                  N°: {b.accountNumber}
                                </div>
                                {b.cci && (
                                  <div className="font-mono text-[10px] text-zinc-500">
                                    CCI: {b.cci}
                                  </div>
                                )}
                              </div>
                            ))}
                            <input
                              type="text"
                              value={operationCode}
                              onChange={(e) => setOperationCode(e.target.value)}
                              placeholder="Ingresa el N° de operación de transferencia *"
                              className="w-full h-10 px-3 rounded-xl bg-white dark:bg-zinc-900 border border-blue-500/30 text-xs text-zinc-900 dark:text-white placeholder:text-zinc-400 outline-none"
                            />
                          </div>
                        )}

                        {selectedPayment === 'efectivo' && (
                          <input
                            type="text"
                            value={cashTendered}
                            onChange={(e) => setCashTendered(e.target.value)}
                            placeholder="¿Con cuánto pagas? (ej. S/ 100 — opcional)"
                            className="w-full h-10 px-3 rounded-xl bg-zinc-100 dark:bg-zinc-800 text-xs text-zinc-900 dark:text-white placeholder:text-zinc-400 outline-none"
                          />
                        )}
                      </div>
                    </div>
                  )}
                </>
              )}
            </div>

            {/* Footer: Compuerta de pago + Enviar a WhatsApp (sin botón Copiar) */}
            {cart.length > 0 && (
              <div className="p-4 pb-[max(1rem,env(safe-area-inset-bottom))] border-t border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 space-y-2">
                <div className="space-y-0.5 text-xs">
                  <div className="flex items-center justify-between text-zinc-500">
                    <span>Subtotal</span>
                    <span>{formatSoles(subtotal)}</span>
                  </div>
                  <div className="flex items-center justify-between text-zinc-500">
                    <span>{deliveryType === 'recojo' ? 'Recojo en local' : 'Delivery'}</span>
                    <span className={effectiveDeliveryFee === 0 ? 'text-emerald-600 dark:text-emerald-400 font-semibold' : ''}>
                      {isDeliveryBlockedByCoverage
                        ? 'Sin cobertura'
                        : effectiveDeliveryFee > 0
                          ? formatSoles(effectiveDeliveryFee)
                          : 'Gratis'}
                    </span>
                  </div>
                  <div className="flex items-center justify-between text-sm font-black text-zinc-900 dark:text-white pt-1">
                    <span>Total a pagar</span>
                    <span>{formatSoles(grandTotal)}</span>
                  </div>
                </div>

                {!confirmedOrder ? (
                  <div className="space-y-2">
                    <button
                      type="button"
                      disabled={isPaying || isDeliveryBlockedByCoverage}
                      onClick={handlePayAndConfirm}
                      className="w-full h-12 px-4 rounded-2xl text-white text-sm font-black inline-flex items-center justify-center gap-2 shadow-lg active:scale-[0.98] transition whitespace-nowrap disabled:opacity-50 disabled:cursor-not-allowed"
                      style={{ backgroundColor: primaryColor }}
                    >
                      {isPaying ? (
                        <>
                          <Loader2 className="w-4 h-4 animate-spin" />
                          <span>Procesando pago...</span>
                        </>
                      ) : isDeliveryBlockedByCoverage ? (
                        <>
                          <AlertCircle className="w-4 h-4" />
                          <span>Fuera de zona de delivery</span>
                        </>
                      ) : (
                        <>
                          <CreditCard className="w-4 h-4" />
                          <span>
                            {selectedPayment === 'culqi'
                              ? `Pagar ${formatSoles(grandTotal)} ahora`
                              : `Confirmar pago (${formatSoles(grandTotal)})`}
                          </span>
                        </>
                      )}
                    </button>

                    <button
                      type="button"
                      disabled
                      className="w-full h-11 px-4 rounded-2xl bg-zinc-200 dark:bg-zinc-800 text-zinc-400 dark:text-zinc-500 text-xs font-bold inline-flex items-center justify-center gap-2 cursor-not-allowed whitespace-nowrap"
                    >
                      <Lock className="w-3.5 h-3.5" />
                      <span>Enviar a WhatsApp (se activa al completar el pago)</span>
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => redirectToWhatsAppChat(confirmedOrder, paymentRefUsed)}
                    className="w-full h-12 px-4 rounded-2xl text-white text-sm font-black inline-flex items-center justify-center gap-2 shadow-lg active:scale-[0.98] transition whitespace-nowrap"
                    style={{ backgroundColor: '#25D366' }}
                  >
                    <Send className="w-4 h-4" />
                    <span>Volver a WhatsApp — Pedido #{confirmedOrder.orderNumber}</span>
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
