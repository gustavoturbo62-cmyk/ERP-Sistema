import React, { useState, useRef, useEffect, useMemo } from 'react';
import { Tenant, CompanyInfo, TenantCustomization } from '../../types/settings';
import { OrderItem, PaymentMethod } from '../../types/catalog';
import { useOrderCatalog } from '../../context/OrderCatalogContext';
import { useStoreCustomer } from '../../context/StoreCustomerContext';
import { useBenefits, buildFreeRewardOrderItem, formatRewardBenefitLabel } from '../../context/BenefitsContext';
import { PointReward } from '../../types/benefits';
import { useSettings } from '../../context/SettingsContext';
import { WhatsAppPhoneOtpField, WhatsAppOtpFieldState } from './WhatsAppPhoneOtpField';
import { OrderItemBreakdown } from '../common/OrderItemBreakdown';
import { lookupPersonByDni } from '../../utils/dniLookup';
import { lookupRucFacturalo, emitInvoiceFacturalo } from '../../utils/facturaloApi';
import {
  chargeSavedCulqiCard,
  CulqiPreferredFlow,
  isRealCulqiPublicKey,
  openOfficialCulqiCheckout,
  resolveCulqiPublicKey,
} from '../../utils/culqiCheckout';
import {
  chargeMercadoPagoYape,
  createMercadoPagoPreference,
  ensureMercadoPagoSdkLoaded,
} from '../../utils/mercadoPagoCheckout';
import { createFlowPayment } from '../../utils/flowCheckout';
import {
  ArrowLeft,
  ShieldCheck,
  MapPin,
  Bike,
  Store as StoreIcon,
  CreditCard,
  Banknote,
  QrCode,
  CheckCircle2,
  Clock,
  AlertTriangle,
  Sparkles,
  Gift,
  User,
  Phone,
  Mail,
  Lock,
  Eye,
  EyeOff,
  ShoppingBag,
  X,
  Search,
  Building2,
  Copy,
  Check,
  UtensilsCrossed,
} from 'lucide-react';

interface StoreCheckoutPageProps {
  onBackToStore: () => void;
  cartItems: OrderItem[];
  cartSubtotal: number;
  clearCart: () => void;
  activeTenant: Tenant;
  tenants: Tenant[];
  deliveryType: 'delivery' | 'pickup';
  deliveryAddress: string;
  deliveryCoords?: { lat: number; lng: number } | null;
  resolvedDeliveryFee: number;
  onOpenLocationModal: () => void;
  onOrderConfirmed: (orderData: {
    orderId: string;
    orderNumber: string;
    total: number;
    pointsEarned?: number;
    culqiReference?: string;
  }) => void;
  onOpenCulqiSandbox: (pendingData: any) => void;
  customization: TenantCustomization;
  companyInfo: CompanyInfo;
  isLightTheme?: boolean;
  initialRewardId?: string | null;
  initialCouponCode?: string | null;
  initialPointsAccountId?: string | null;
  qrTableContext?: {
    tenantId: string;
    tableId: string;
    tableName: string;
    zone?: string;
  } | null;
}

export const StoreCheckoutPage: React.FC<StoreCheckoutPageProps> = ({
  onBackToStore,
  cartItems,
  cartSubtotal,
  clearCart,
  activeTenant,
  tenants,
  deliveryType,
  deliveryAddress,
  deliveryCoords = null,
  resolvedDeliveryFee,
  onOpenLocationModal,
  onOrderConfirmed,
  onOpenCulqiSandbox,
  customization,
  companyInfo,
  isLightTheme = true,
  initialRewardId = null,
  initialCouponCode = null,
  initialPointsAccountId = null,
  qrTableContext = null,
}) => {
  const isTableQrMode = Boolean(qrTableContext);
  const { createOrder, products } = useOrderCatalog();
  const {
    currentCustomer,
    allCustomerAccounts,
    registerCustomer,
    loginCustomer,
    awardCustomerPoints,
    adjustAccountPointsById,
    redeemCustomerPoints,
    recordStoreOrder,
  } = useStoreCustomer();
  const {
    coupons,
    pointsConfig,
    rewards,
    redeemReward,
    registerCouponUsage,
    calculateRewardDiscount,
    validateCoupon,
  } = useBenefits();
  const { dispatchToast, openNoticeModal } = useSettings();

  const accentColor = customization.primaryColor || '#e11d48';

  const headerLogoUrl =
    customization.storeHeaderLogo?.trim() ||
    (isLightTheme ? customization.logoLight : customization.logoDark)?.trim() ||
    customization.logoLight?.trim() ||
    customization.logoDark?.trim() ||
    '';

  const waPrefill = useMemo(() => {
    if (typeof window === 'undefined') return null;
    try {
      const raw = sessionStorage.getItem('kh_wa_store_prefill_v1');
      return raw ? JSON.parse(raw) : null;
    } catch {
      return null;
    }
  }, []);

  // Customer Contact Fields
  const [customerName, setCustomerName] = useState(
    currentCustomer?.fullName || (waPrefill?.name ? String(waPrefill.name) : '')
  );
  const [customerPhone, setCustomerPhone] = useState(
    currentCustomer?.phone || (waPrefill?.phone ? String(waPrefill.phone) : '')
  );
  const [customerEmail, setCustomerEmail] = useState(currentCustomer?.email || '');
  const [isLookingUpDni, setIsLookingUpDni] = useState(false);
  const [isLookingUpRuc, setIsLookingUpRuc] = useState(false);

  // Quick Auth Modal State
  const [isAuthModalOpen, setIsAuthModalOpen] = useState(false);
  const [isEditingContact, setIsEditingContact] = useState(false);

  // QR Table Quick Points Lookup (Nombre, DNI o Celular)
  const [pointsLookupQuery, setPointsLookupQuery] = useState('');
  const [selectedPointsAccountId, setSelectedPointsAccountId] = useState<string | null>(initialPointsAccountId);

  useEffect(() => {
    if (initialPointsAccountId) {
      setSelectedPointsAccountId(initialPointsAccountId);
    }
  }, [initialPointsAccountId]);

  const selectedPointsAccount = useMemo(
    () =>
      selectedPointsAccountId
        ? allCustomerAccounts.find((a) => a.id === selectedPointsAccountId) || null
        : null,
    [allCustomerAccounts, selectedPointsAccountId]
  );

  useEffect(() => {
    if (!currentCustomer && selectedPointsAccount) {
      setCustomerName(prev => (prev.trim() ? prev : selectedPointsAccount.fullName));
      if (selectedPointsAccount.phone) {
        setCustomerPhone(prev => (prev.trim() ? prev : selectedPointsAccount.phone));
      }
      if (selectedPointsAccount.email) {
        setCustomerEmail(prev => (prev.trim() ? prev : selectedPointsAccount.email));
      }
    }
  }, [currentCustomer, selectedPointsAccount]);

  const pointsLookupMatches = useMemo(() => {
    const q = pointsLookupQuery.trim();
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
  }, [pointsLookupQuery, allCustomerAccounts]);

  const maskCustomerLabel = (fullName: string, phone?: string) => {
    const parts = fullName.trim().split(/\s+/);
    const maskedName = parts
      .map((p, idx) => (idx === 0 ? p : `${p.slice(0, 1)}***`))
      .join(' ');
    const phoneSuffix = phone ? `··· ${phone.slice(-4)}` : '';
    return `${maskedName}${phoneSuffix ? ` (${phoneSuffix})` : ''}`;
  };
  const [authModalTab, setAuthModalTab] = useState<'signup' | 'login'>('signup');
  const [authName, setAuthName] = useState('');
  const [authPhone, setAuthPhone] = useState('');
  const [authEmail, setAuthEmail] = useState('');
  const [authDni, setAuthDni] = useState('');
  const [authPassword, setAuthPassword] = useState('');
  const [showAuthPwd, setShowAuthPwd] = useState(false);
  const [isSubmittingAuth, setIsSubmittingAuth] = useState(false);
  const [checkoutOtpState, setCheckoutOtpState] = useState<WhatsAppOtpFieldState>({
    otpRequired: false,
    verified: false,
    verificationToken: '',
    verifiedPhone: '',
  });

  const authDialogRef = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const dialog = authDialogRef.current;
    if (!dialog) return;
    if (isAuthModalOpen) {
      if (!dialog.open) dialog.showModal();
    } else if (dialog.open) {
      dialog.close();
    }
  }, [isAuthModalOpen]);

  // Delivery Specifics
  const [deliveryReference, setDeliveryReference] = useState('');
  const [orderNotes, setOrderNotes] = useState('');

  // Payment Selection & Enabled Methods (respects system-configured checkoutPaymentMethods for both Web and QR Table)
  const hasWallets = (companyInfo.wallets || []).length > 0;
  const hasBankAccounts = (companyInfo.bankAccounts || []).length > 0;
  const rawCulqiEnabled =
    (companyInfo.checkoutPaymentMethods?.culqiEnabled ?? true) &&
    (companyInfo.culqiConfig?.enabled ?? true);
  const mercadoPagoEnabled =
    (companyInfo.checkoutPaymentMethods?.mercadoPagoEnabled ??
      companyInfo.mercadoPagoConfig?.enabled ??
      false) &&
    (companyInfo.mercadoPagoConfig?.enabled ?? false);
  const flowEnabled =
    (companyInfo.checkoutPaymentMethods?.flowEnabled ??
      companyInfo.flowConfig?.enabled ??
      false) &&
    (companyInfo.flowConfig?.enabled ?? false);
  const walletsEnabled =
    hasWallets && (companyInfo.checkoutPaymentMethods?.walletsEnabled ?? true);
  const bankTransferEnabled =
    hasBankAccounts && (companyInfo.checkoutPaymentMethods?.bankTransferEnabled ?? true);
  const cashEnabled =
    companyInfo.checkoutPaymentMethods?.cashEnabled ??
    companyInfo.culqiConfig?.allowCashFallback ??
    true;
  const culqiEnabled =
    rawCulqiEnabled ||
    (!flowEnabled && !mercadoPagoEnabled && !walletsEnabled && !bankTransferEnabled && !cashEnabled);

  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>(() => {
    if (flowEnabled) return 'flow';
    if (mercadoPagoEnabled) return 'mercadopago';
    if (culqiEnabled) return 'culqi';
    if (walletsEnabled) return 'yape_plin';
    if (bankTransferEnabled) return 'transferencia';
    return 'efectivo';
  });

  const savedCulqiCards = useMemo(
    () => (currentCustomer?.paymentMethods || []).filter(pm => pm.type === 'tarjeta'),
    [currentCustomer?.paymentMethods]
  );
  const [selectedSavedCardId, setSelectedSavedCardId] = useState<string | null>(null);
  const culqiYapeEnabled = companyInfo.culqiConfig?.yapeEnabled !== false;
  const culqiBilleteraEnabled = Boolean(companyInfo.culqiConfig?.billeteraEnabled);
  const [culqiFlow, setCulqiFlow] = useState<CulqiPreferredFlow>(() =>
    culqiYapeEnabled ? 'yape_express' : 'tarjeta'
  );
  const [mpSubFlow, setMpSubFlow] = useState<'yape' | 'card'>(() =>
    companyInfo.mercadoPagoConfig?.yapeEnabled !== false ? 'yape' : 'card'
  );
  const [mpYapePhone, setMpYapePhone] = useState('');
  const [mpYapeOtp, setMpYapeOtp] = useState('');

  useEffect(() => {
    if (mpYapePhone.trim()) return;
    const cleaned = String(customerPhone || currentCustomer?.phone || '')
      .replace(/\D/g, '')
      .replace(/^51(?=\d{9}$)/, '')
      .slice(0, 9);
    if (cleaned.length === 9 && cleaned.startsWith('9')) {
      setMpYapePhone(cleaned);
    }
  }, [customerPhone, currentCustomer?.phone, mpYapePhone]);

  useEffect(() => {
    if (paymentMethod === 'mercadopago' && mpSubFlow === 'yape' && mercadoPagoEnabled) {
      void ensureMercadoPagoSdkLoaded();
    }
  }, [paymentMethod, mpSubFlow, mercadoPagoEnabled]);

  useEffect(() => {
    if (savedCulqiCards.length === 0) {
      setSelectedSavedCardId(null);
      return;
    }
    const stillExists = savedCulqiCards.some(c => c.id === selectedSavedCardId);
    if (!stillExists) {
      const def =
        savedCulqiCards.find(c => c.isDefault && c.culqiCardId && !c.culqiCardId.startsWith('crd_sandbox_')) ||
        savedCulqiCards.find(c => c.culqiCardId && !c.culqiCardId.startsWith('crd_sandbox_')) ||
        null;
      setSelectedSavedCardId(def ? def.id : null);
    }
  }, [savedCulqiCards]);

  useEffect(() => {
    const isCurrentValid =
      (paymentMethod === 'flow' && flowEnabled) ||
      (paymentMethod === 'mercadopago' && mercadoPagoEnabled) ||
      (paymentMethod === 'culqi' && culqiEnabled) ||
      (paymentMethod === 'yape_plin' && walletsEnabled) ||
      (paymentMethod === 'transferencia' && bankTransferEnabled) ||
      (paymentMethod === 'efectivo' && cashEnabled);

    if (!isCurrentValid) {
      if (flowEnabled) setPaymentMethod('flow');
      else if (mercadoPagoEnabled) setPaymentMethod('mercadopago');
      else if (culqiEnabled) setPaymentMethod('culqi');
      else if (walletsEnabled) setPaymentMethod('yape_plin');
      else if (bankTransferEnabled) setPaymentMethod('transferencia');
      else if (cashEnabled) setPaymentMethod('efectivo');
    }
  }, [paymentMethod, flowEnabled, mercadoPagoEnabled, culqiEnabled, walletsEnabled, bankTransferEnabled, cashEnabled]);
  const [cashBillAmount, setCashBillAmount] = useState<string>('exact'); // 'exact' | '50' | '100' | 'custom'
  const [cashCustomAmount, setCashCustomAmount] = useState<string>('');
  const [yapeOperationCode, setYapeOperationCode] = useState('');
  const [transferOperationCode, setTransferOperationCode] = useState('');
  const [copiedPaymentText, setCopiedPaymentText] = useState<string | null>(null);

  const handleCopyPaymentField = (value: string) => {
    navigator.clipboard?.writeText(value);
    setCopiedPaymentText(value);
    setTimeout(() => setCopiedPaymentText(null), 1800);
  };

  // Invoicing (Boleta / Factura)
  const [invoiceType, setInvoiceType] = useState<'boleta_simple' | 'boleta_dni' | 'factura_ruc'>('boleta_simple');
  const [invoiceDocument, setInvoiceDocument] = useState(currentCustomer?.dni || '');
  const [invoiceBusinessName, setInvoiceBusinessName] = useState('');
  const [invoiceFiscalAddress, setInvoiceFiscalAddress] = useState('');

  // Synchronize with active customer
  useEffect(() => {
    if (currentCustomer) {
      setCustomerName(prev => prev || currentCustomer.fullName || '');
      setCustomerPhone(prev => prev || currentCustomer.phone || '');
      setCustomerEmail(prev => prev || currentCustomer.email || '');
      if (currentCustomer.dni) {
        setInvoiceDocument(prev => prev || currentCustomer.dni);
      }
    }
  }, [currentCustomer]);

  // Coupon & Rewards
  const [couponCodeInput, setCouponCodeInput] = useState(initialCouponCode || '');
  const [appliedCoupon, setAppliedCoupon] = useState<{ code: string; discountSoles: number } | null>(() => {
    if (!initialCouponCode) return null;
    const res = validateCoupon(initialCouponCode, cartSubtotal);
    return res.valid && res.coupon ? { code: res.coupon.code, discountSoles: res.discountAmount } : null;
  });
  const [appliedReward, setAppliedReward] = useState<PointReward | null>(() => {
    if (!initialRewardId || !currentCustomer) return null;
    const found = rewards.find((r) => r.id === initialRewardId && r.isActive);
    return found && (currentCustomer.points || 0) >= found.pointsCost ? found : null;
  });

  const [isSubmitting, setIsSubmitting] = useState(false);

  // Calculate discounts
  const couponDiscountSoles = appliedCoupon ? appliedCoupon.discountSoles : 0;
  const rewardDiscountSoles = appliedReward
    ? calculateRewardDiscount(appliedReward, Math.max(0, cartSubtotal - couponDiscountSoles))
    : 0;
  const discountSoles = Number(Math.min(cartSubtotal, couponDiscountSoles + rewardDiscountSoles).toFixed(2));
  const effectiveDeliveryFee = !isTableQrMode && deliveryType === 'delivery' ? resolvedDeliveryFee : 0;
  const payableTotal = Math.max(
    0,
    Number((cartSubtotal + effectiveDeliveryFee - discountSoles).toFixed(2))
  );

  // RENIEC / DNI Lookup helper (integrado con docs.facturalo.pe)
  const handleDniLookup = async () => {
    const clean = invoiceDocument.replace(/\D/g, '');
    if (clean.length !== 8) {
      dispatchToast('DNI Inválido', 'Ingresa 8 dígitos para consultar RENIEC / Factúralo.', 'warning');
      return;
    }
    setIsLookingUpDni(true);
    try {
      const res = await lookupPersonByDni(clean, []);
      if (res && res.fullName) {
        if (!customerName) setCustomerName(res.fullName);
        dispatchToast('DNI Verificado', `Titular: ${res.fullName}`, 'success');
      } else {
        dispatchToast('No Encontrado', 'No se obtuvo respuesta de RENIEC. Ingresa tu nombre manualmente.', 'info');
      }
    } catch {
      dispatchToast('Error de Conexión', 'No se pudo consultar RENIEC / Factúralo.', 'warning');
    } finally {
      setIsLookingUpDni(false);
    }
  };

  // Facturalo / SUNAT RUC Lookup helper
  const handleRucLookup = async () => {
    const clean = invoiceDocument.replace(/\D/g, '');
    if (clean.length !== 11) {
      dispatchToast('RUC Inválido', 'Ingresa 11 dígitos para consultar SUNAT.', 'warning');
      return;
    }
    setIsLookingUpRuc(true);
    try {
      const res = await lookupRucFacturalo(clean);
      if (res && res.success && res.razonSocial) {
        setInvoiceBusinessName(res.razonSocial);
        if (res.direccion) setInvoiceFiscalAddress(res.direccion);
        dispatchToast('RUC Verificado', `Razón Social: ${res.razonSocial} (${res.estado} - ${res.condicion})`, 'success');
      } else {
        dispatchToast('No Encontrado', 'No se obtuvo respuesta de SUNAT / Factúralo. Ingresa los datos manualmente.', 'info');
      }
    } catch {
      dispatchToast('Error de Conexión', 'No se pudo consultar el servicio RUC.', 'warning');
    } finally {
      setIsLookingUpRuc(false);
    }
  };

  const handleQuickAuthSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSubmittingAuth(true);

    if (authModalTab === 'signup') {
      if (!authName.trim() || !authPhone.trim() || !authEmail.trim() || !authPassword.trim()) {
        dispatchToast('Campos requeridos', 'Por favor completa todos los campos del registro.', 'warning');
        setIsSubmittingAuth(false);
        return;
      }
      if (checkoutOtpState.otpRequired && !checkoutOtpState.verified) {
        dispatchToast(
          'Verificación WhatsApp requerida',
          'Ingresa el código OTP enviado a tu WhatsApp para completar tu registro.',
          'warning'
        );
        setIsSubmittingAuth(false);
        return;
      }
      const res = await registerCustomer({
        fullName: authName.trim(),
        phone: authPhone.trim(),
        email: authEmail.trim(),
        dni: authDni.trim() || undefined,
        password: authPassword.trim(),
        otpVerificationToken: checkoutOtpState.verificationToken || undefined,
        phoneVerified: checkoutOtpState.verified,
      });
      setIsSubmittingAuth(false);
      if (res.ok) {
        setCustomerName(authName.trim());
        setCustomerPhone(authPhone.trim());
        setCustomerEmail(authEmail.trim());
        if (authDni.trim()) setInvoiceDocument(authDni.trim());
        setIsAuthModalOpen(false);
        dispatchToast('¡Bienvenido!', 'Tu cuenta ha sido creada exitosamente. Ya puedes confirmar tu pedido.', 'success');
      } else {
        dispatchToast('Error al registrar', res.error || 'No se pudo crear la cuenta.', 'error');
      }
    } else {
      if (!authEmail.trim() || !authPassword.trim()) {
        dispatchToast('Campos requeridos', 'Ingresa tu correo/teléfono y tu contraseña.', 'warning');
        setIsSubmittingAuth(false);
        return;
      }
      const res = await loginCustomer(authEmail.trim(), authPassword.trim());
      setIsSubmittingAuth(false);
      if (res.ok) {
        setIsAuthModalOpen(false);
        dispatchToast('Sesión Iniciada', 'Has ingresado correctamente. Procediendo con tu pedido.', 'success');
      } else {
        dispatchToast('Acceso Inválido', res.error || 'Credenciales incorrectas.', 'error');
      }
    }
  };

  // Apply coupon
  const handleApplyCoupon = () => {
    const code = couponCodeInput.trim().toUpperCase();
    if (!code) return;
    const found = coupons.find(c => c.code.toUpperCase() === code && c.isActive);
    if (!found) {
      dispatchToast('Cupón no válido', 'El código ingresado no existe o expiró.', 'warning');
      return;
    }
    let disc = 0;
    if (found.discountType === 'percentage') {
      disc = (cartSubtotal * found.discountValue) / 100;
    } else {
      disc = found.discountValue;
    }
    disc = Math.min(disc, cartSubtotal);
    setAppliedCoupon({ code: found.code, discountSoles: disc });
    dispatchToast('¡Cupón Aplicado!', `Descuento de S/ ${disc.toFixed(2)} activado.`, 'success');
  };

  // Order submission
  const handleSubmitOrder = async (e: React.FormEvent) => {
    e.preventDefault();

    if (!currentCustomer && !isTableQrMode) {
      setAuthModalTab('signup');
      setIsAuthModalOpen(true);
      dispatchToast('Registro Requerido', 'Debes crear tu cuenta o iniciar sesión antes de confirmar el pedido.', 'warning');
      return;
    }

    if (!customerName.trim() || !customerPhone.trim()) {
      dispatchToast('Datos Requeridos', 'Ingresa tu nombre y celular para confirmar el pedido.', 'warning');
      return;
    }

    if (!isTableQrMode && deliveryType === 'delivery' && !deliveryAddress.trim()) {
      dispatchToast('Dirección Requerida', 'Selecciona tu dirección de entrega en el mapa.', 'warning');
      return;
    }

    if (invoiceType === 'boleta_dni' && invoiceDocument.replace(/\D/g, '').length !== 8) {
      dispatchToast('DNI Inválido', 'Ingresa un DNI válido de 8 dígitos.', 'warning');
      return;
    }

    if (invoiceType === 'factura_ruc' && (invoiceDocument.replace(/\D/g, '').length !== 11 || !invoiceBusinessName.trim())) {
      dispatchToast('Datos de Factura', 'Ingresa un RUC de 11 dígitos y la Razón Social.', 'warning');
      return;
    }

    setIsSubmitting(true);

    // Flow Perú (Yape One Shot sin código OTP + Plin QR + Tarjetas)
    if (paymentMethod === 'flow' && payableTotal > 0) {
      const pointsTargetAccount = currentCustomer || selectedPointsAccount;
      const willEarnPoints =
        Boolean(pointsTargetAccount) &&
        pointsConfig.enabled &&
        pointsConfig.status !== 'paused' &&
        cartSubtotal >= pointsConfig.minPurchaseAmountForPoint
          ? pointsConfig.pointsPerPurchase
          : 0;

      const pendingOrder = createOrder({
        channel: 'online',
        tenantId: activeTenant.id,
        customerId: pointsTargetAccount?.crmCustomerId,
        customerDni:
          invoiceType === 'boleta_dni' && invoiceDocument.trim()
            ? invoiceDocument.trim()
            : pointsTargetAccount?.dni || undefined,
        customerName: customerName.trim(),
        customerPhone: customerPhone.trim(),
        customerEmail: customerEmail.trim() || pointsTargetAccount?.email || undefined,
        deliveryAddress: isTableQrMode
          ? `Consumo en Mesa — ${qrTableContext!.tableName} (${activeTenant.name})`
          : deliveryType === 'delivery'
          ? deliveryAddress.trim()
          : `Para Llevar — Recojo en ${activeTenant.name}`,
        deliveryReference: isTableQrMode ? undefined : deliveryReference.trim() || undefined,
        tableId: qrTableContext?.tableId,
        tableNumber: qrTableContext?.tableName,
        paymentMethod: 'flow',
        paymentStatus: 'pendiente',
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
        couponCode: appliedCoupon?.code,
        rewardRedeemedTitle: appliedReward ? appliedReward.title : undefined,
        pointsEarned: willEarnPoints > 0 ? willEarnPoints : undefined,
        items:
          appliedReward && appliedReward.benefitType === 'free_product'
            ? [
                ...cartItems,
                buildFreeRewardOrderItem(
                  appliedReward,
                  products.find((p) => p.id === appliedReward.linkedProductId)
                ),
              ]
            : cartItems,
        subtotal: cartSubtotal,
        deliveryFee: effectiveDeliveryFee,
        discount: discountSoles,
        total: payableTotal,
        notes: orderNotes.trim() || undefined,
        estimatedMinutes: isTableQrMode ? 18 : deliveryType === 'delivery' ? 35 : 20,
      });

      recordStoreOrder(pendingOrder.id);

      const flowRes = await createFlowPayment({
        config: companyInfo.flowConfig,
        orderId: pendingOrder.id,
        orderNumber: pendingOrder.orderNumber,
        total: payableTotal,
        customerEmail: customerEmail.trim() || currentCustomer?.email || undefined,
      });

      if (!flowRes.ok || !flowRes.checkoutUrl) {
        setIsSubmitting(false);
        dispatchToast(
          'Error en Flow',
          flowRes.errorMessage || 'No se pudo iniciar la pasarela Flow. Revisa tus credenciales.',
          'error'
        );
        return;
      }

      try {
        sessionStorage.setItem(
          'kh_flow_pending_checkout',
          JSON.stringify({
            orderId: pendingOrder.id,
            orderNumber: pendingOrder.orderNumber,
            total: pendingOrder.total,
            pointsEarned: willEarnPoints > 0 ? willEarnPoints : undefined,
          })
        );
      } catch {
        // noop
      }

      window.location.href = flowRes.checkoutUrl;
      return;
    }

    // Mercado Pago: Yape Directo (1 paso sin redirección) o Checkout Pro (Tarjetas)
    if (paymentMethod === 'mercadopago' && payableTotal > 0) {
      if (mpSubFlow === 'yape') {
        const yapeRes = await chargeMercadoPagoYape({
          config: companyInfo.mercadoPagoConfig,
          phoneNumber: mpYapePhone || customerPhone,
          otp: mpYapeOtp,
          amount: payableTotal,
          description: `Pedido ${companyInfo.commercialName || customization.appName}`,
          email: customerEmail.trim() || currentCustomer?.email || 'cliente@pizzakhalessi.com',
        });
        if (!yapeRes.ok || !yapeRes.reference) {
          setIsSubmitting(false);
          dispatchToast(
            'Pago con Yape no completado',
            yapeRes.errorMessage || 'Verifica tu celular y el código de aprobación de 6 dígitos.',
            'warning'
          );
          return;
        }
        setMpYapeOtp('');
        finalizeOrder({ mercadoPagoReference: yapeRes.reference, isPaid: true });
        return;
      }

      const pointsTargetAccount = currentCustomer || selectedPointsAccount;
      const willEarnPoints =
        Boolean(pointsTargetAccount) &&
        pointsConfig.enabled &&
        pointsConfig.status !== 'paused' &&
        cartSubtotal >= pointsConfig.minPurchaseAmountForPoint
          ? pointsConfig.pointsPerPurchase
          : 0;

      const pendingOrder = createOrder({
        channel: 'online',
        tenantId: activeTenant.id,
        customerId: pointsTargetAccount?.crmCustomerId,
        customerDni:
          invoiceType === 'boleta_dni' && invoiceDocument.trim()
            ? invoiceDocument.trim()
            : pointsTargetAccount?.dni || undefined,
        customerName: customerName.trim(),
        customerPhone: customerPhone.trim(),
        customerEmail: customerEmail.trim() || pointsTargetAccount?.email || undefined,
        deliveryAddress: isTableQrMode
          ? `Consumo en Mesa — ${qrTableContext!.tableName} (${activeTenant.name})`
          : deliveryType === 'delivery'
          ? deliveryAddress.trim()
          : `Para Llevar — Recojo en ${activeTenant.name}`,
        deliveryReference: isTableQrMode
          ? undefined
          : [
              deliveryReference.trim(),
              deliveryType === 'delivery' &&
              deliveryCoords &&
              Number.isFinite(deliveryCoords.lat) &&
              Number.isFinite(deliveryCoords.lng)
                ? `GPS: https://maps.google.com/?q=${deliveryCoords.lat.toFixed(6)},${deliveryCoords.lng.toFixed(6)}`
                : '',
            ]
              .filter(Boolean)
              .join(' · ') || undefined,
        ...(deliveryType === 'delivery' &&
        !isTableQrMode &&
        deliveryCoords &&
        Number.isFinite(deliveryCoords.lat) &&
        Number.isFinite(deliveryCoords.lng)
          ? {
              deliveryLat: Number(deliveryCoords.lat.toFixed(6)),
              deliveryLng: Number(deliveryCoords.lng.toFixed(6)),
            }
          : {}),
        tableId: qrTableContext?.tableId,
        tableNumber: qrTableContext?.tableName,
        paymentMethod: 'mercadopago',
        paymentStatus: 'pendiente',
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
        couponCode: appliedCoupon?.code,
        rewardRedeemedTitle: appliedReward ? appliedReward.title : undefined,
        pointsEarned: willEarnPoints > 0 ? willEarnPoints : undefined,
        items:
          appliedReward && appliedReward.benefitType === 'free_product'
            ? [
                ...cartItems,
                buildFreeRewardOrderItem(
                  appliedReward,
                  products.find((p) => p.id === appliedReward.linkedProductId)
                ),
              ]
            : cartItems,
        subtotal: cartSubtotal,
        deliveryFee: effectiveDeliveryFee,
        discount: discountSoles,
        total: payableTotal,
        notes: orderNotes.trim() || undefined,
        estimatedMinutes: isTableQrMode ? 18 : deliveryType === 'delivery' ? 35 : 20,
      });

      recordStoreOrder(pendingOrder.id);

      const prefRes = await createMercadoPagoPreference({
        config: companyInfo.mercadoPagoConfig,
        orderId: pendingOrder.id,
        orderNumber: pendingOrder.orderNumber,
        tenantId: activeTenant.id,
        total: payableTotal,
        items: cartItems.map((it) => ({
          title: it.productName,
          quantity: it.quantity,
          unitPrice: it.unitPrice,
        })),
        customerName: customerName.trim(),
        customerEmail: customerEmail.trim() || currentCustomer?.email || undefined,
        customerPhone: customerPhone.trim(),
      });

      if (!prefRes.ok || !prefRes.checkoutUrl) {
        setIsSubmitting(false);
        dispatchToast(
          'Error en Mercado Pago',
          prefRes.errorMessage ||
            'No se pudo abrir Mercado Pago Checkout Pro. Verifica la configuración de la pasarela.',
          'error'
        );
        return;
      }

      try {
        sessionStorage.setItem(
          'kh_mp_pending_checkout',
          JSON.stringify({
            orderId: pendingOrder.id,
            orderNumber: pendingOrder.orderNumber,
            total: pendingOrder.total,
            pointsEarned: willEarnPoints > 0 ? willEarnPoints : undefined,
            couponCode: appliedCoupon?.code,
            preferenceId: prefRes.preferenceId,
          })
        );
      } catch {
        // ignore storage errors
      }

      window.location.href = prefRes.checkoutUrl;
      return;
    }

    // Culqi Checkout Integration (1-Click Saved Card OR Official Checkout v4 Modal)
    if (paymentMethod === 'culqi' && payableTotal > 0) {
      const culqiCfg = companyInfo.culqiConfig;
      const chosenSavedCard =
        culqiFlow === 'tarjeta' && selectedSavedCardId
          ? savedCulqiCards.find(c => c.id === selectedSavedCardId)
          : undefined;

      if (chosenSavedCard) {
        const chargeRes = await chargeSavedCulqiCard({
          config: culqiCfg,
          culqiCardId: chosenSavedCard.culqiCardId,
          amountSoles: payableTotal,
          email: currentCustomer?.email || 'cliente@pizzakhalessi.com',
          description: `Pedido ${companyInfo.commercialName || customization.appName}`,
          customerName,
          customerPhone,
        });
        if (!chargeRes.ok) {
          setIsSubmitting(false);
          dispatchToast(
            'Pago no completado',
            chargeRes.errorMessage || 'No se pudo procesar el cobro con tu tarjeta guardada.',
            'warning'
          );
          return;
        }
        finalizeOrder({ culqiReference: chargeRes.chargeId, isPaid: true });
        return;
      }

      if (culqiCfg && isRealCulqiPublicKey(resolveCulqiPublicKey(culqiCfg))) {
        const res = await openOfficialCulqiCheckout({
          config: culqiCfg,
          storeTitle: companyInfo.commercialName || customization.appName,
          amountSoles: payableTotal,
          accentColor,
          logoUrl: customization.storeHeaderLogo || customization.logoDark,
          customerEmail: customerEmail.trim() || currentCustomer?.email || undefined,
          customerName,
          customerPhone,
          preferredFlow: culqiFlow,
        });

        if (!res.ok || !res.referenceId) {
          setIsSubmitting(false);
          dispatchToast('Pago no completado', res.errorMessage || 'No se completó el pago en Culqi. No se generó ningún pedido.', 'warning');
          return;
        }

        finalizeOrder({ culqiReference: res.referenceId, isPaid: true });
        return;
      }

      // If demo or sandbox key, open sandbox dialog
      setIsSubmitting(false);
      onOpenCulqiSandbox({
        amount: payableTotal,
        customerName,
        customerPhone,
        onSuccess: (refId: string) => finalizeOrder({ culqiReference: refId, isPaid: true }),
      });
      return;
    }

    // Yape/Plin y Transferencia manuales quedan pendientes hasta verificación en caja
    finalizeOrder({ isPaid: false });
  };

  const finalizeOrder = (opts?: { culqiReference?: string; mercadoPagoReference?: string; isPaid?: boolean }) => {
    const isAutoPaid = opts?.isPaid ?? false;

    let finalNotes = orderNotes.trim();
    if (paymentMethod === 'efectivo') {
      const cashText = cashBillAmount === 'exact' ? 'Monto exacto' : `Paga con S/ ${cashBillAmount === 'custom' ? cashCustomAmount : cashBillAmount}`;
      finalNotes = finalNotes ? `${finalNotes} | [Efectivo: ${cashText}]` : `[Efectivo: ${cashText}]`;
    } else if (paymentMethod === 'yape_plin' && yapeOperationCode.trim()) {
      finalNotes = finalNotes ? `${finalNotes} | [Op. Yape: ${yapeOperationCode.trim()}]` : `[Op. Yape: ${yapeOperationCode.trim()}]`;
    } else if (paymentMethod === 'transferencia' && transferOperationCode.trim()) {
      finalNotes = finalNotes ? `${finalNotes} | [Op. Transferencia: ${transferOperationCode.trim()}]` : `[Op. Transferencia: ${transferOperationCode.trim()}]`;
    }

    const pointsTargetAccount = currentCustomer || selectedPointsAccount;
    const willEarnPoints =
      Boolean(pointsTargetAccount) &&
      pointsConfig.enabled &&
      pointsConfig.status !== 'paused' &&
      cartSubtotal >= pointsConfig.minPurchaseAmountForPoint
        ? pointsConfig.pointsPerPurchase
        : 0;

    const newOrder = createOrder({
      channel: 'online',
      tenantId: activeTenant.id,
      customerId: pointsTargetAccount?.crmCustomerId,
      customerDni:
        invoiceType === 'boleta_dni' && invoiceDocument.trim()
          ? invoiceDocument.trim()
          : pointsTargetAccount?.dni || undefined,
      customerName: customerName.trim(),
      customerPhone: customerPhone.trim(),
      customerEmail: customerEmail.trim() || pointsTargetAccount?.email || undefined,
      deliveryAddress: isTableQrMode
        ? `Consumo en Mesa — ${qrTableContext!.tableName} (${activeTenant.name})`
        : deliveryType === 'delivery'
        ? deliveryAddress.trim()
        : `Para Llevar — Recojo en ${activeTenant.name}`,
      deliveryReference: isTableQrMode
        ? undefined
        : [
            deliveryReference.trim(),
            deliveryType === 'delivery' &&
            deliveryCoords &&
            Number.isFinite(deliveryCoords.lat) &&
            Number.isFinite(deliveryCoords.lng)
              ? `GPS: https://maps.google.com/?q=${deliveryCoords.lat.toFixed(6)},${deliveryCoords.lng.toFixed(6)}`
              : '',
          ]
            .filter(Boolean)
            .join(' · ') || undefined,
      ...(deliveryType === 'delivery' &&
      !isTableQrMode &&
      deliveryCoords &&
      Number.isFinite(deliveryCoords.lat) &&
      Number.isFinite(deliveryCoords.lng)
        ? {
            deliveryLat: Number(deliveryCoords.lat.toFixed(6)),
            deliveryLng: Number(deliveryCoords.lng.toFixed(6)),
          }
        : {}),
      tableId: qrTableContext?.tableId,
      tableNumber: qrTableContext?.tableName,
      paymentMethod,
      paymentStatus: isAutoPaid ? 'pagado' : 'pendiente',
      culqiReference: opts?.culqiReference,
      mercadoPagoReference: opts?.mercadoPagoReference,
      invoiceType,
      invoiceDocument: invoiceType !== 'boleta_simple' && invoiceDocument.trim() ? invoiceDocument.trim() : undefined,
      invoiceBusinessName: invoiceType === 'factura_ruc' && invoiceBusinessName.trim() ? invoiceBusinessName.trim() : undefined,
      invoiceFiscalAddress: invoiceType === 'factura_ruc' && invoiceFiscalAddress.trim() ? invoiceFiscalAddress.trim() : undefined,
      couponCode: appliedCoupon?.code,
      rewardRedeemedTitle: appliedReward ? appliedReward.title : undefined,
      pointsEarned: willEarnPoints > 0 ? willEarnPoints : undefined,
      items:
          appliedReward && appliedReward.benefitType === 'free_product'
            ? [
                ...cartItems,
                buildFreeRewardOrderItem(
                  appliedReward,
                  products.find((p) => p.id === appliedReward.linkedProductId)
                ),
              ]
            : cartItems,
      subtotal: cartSubtotal,
      deliveryFee: effectiveDeliveryFee,
      discount: discountSoles,
      total: payableTotal,
      notes: finalNotes || undefined,
      estimatedMinutes: isTableQrMode ? 18 : deliveryType === 'delivery' ? 35 : 20,
    });

    recordStoreOrder(newOrder.id);

    // Notificar confirmación automática al WhatsApp del cliente para CUALQUIER método de pago (Culqi, Yape/Plin, Transferencia o Efectivo)
    if (customerPhone.trim()) {
      void fetch('/api/culqi-pay.php?action=notify_store_order', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          order: newOrder,
          paid: isAutoPaid,
          ref: opts?.culqiReference || '',
        }),
      }).catch(() => {});
    }

    if (appliedCoupon) {
      registerCouponUsage(appliedCoupon.code);
    }

    if (appliedReward && currentCustomer) {
      const redeemedOk = redeemCustomerPoints(
        appliedReward.pointsCost,
        appliedReward.title,
        newOrder.orderNumber
      );
      if (redeemedOk) {
        redeemReward(appliedReward.id, customerName, customerPhone, newOrder.orderNumber);
      }
    }

    if (willEarnPoints > 0) {
      if (currentCustomer) {
        awardCustomerPoints(willEarnPoints, `Compra Web ${newOrder.orderNumber}`, newOrder.orderNumber);
      } else if (selectedPointsAccount) {
        adjustAccountPointsById(
          selectedPointsAccount.id,
          willEarnPoints,
          `Compra Mesa QR ${newOrder.orderNumber}`
        );
      }
    }

    clearCart();
    setIsSubmitting(false);

    onOrderConfirmed({
      orderId: newOrder.id,
      orderNumber: newOrder.orderNumber,
      total: newOrder.total,
      pointsEarned: willEarnPoints > 0 ? willEarnPoints : undefined,
      culqiReference: opts?.mercadoPagoReference || opts?.culqiReference,
    });
  };

  return (
    <div className={`min-h-[100dvh] store-checkout-scroll-safe w-full max-w-full overflow-x-clip ${isLightTheme ? 'bg-zinc-50 text-zinc-900' : 'bg-neutral-950 text-white'} pb-28 lg:pb-16`}>
      {/* Top Header Bar */}
      <header className={`sticky top-0 z-40 border-b backdrop-blur-md ${isLightTheme ? 'bg-white/90 border-zinc-200' : 'bg-neutral-900/90 border-neutral-800'}`}>
        <div className="max-w-6xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-4">
          <button
            type="button"
            onClick={onBackToStore}
            className={`inline-flex items-center gap-2 px-3 py-1.5 text-xs font-bold rounded-xl transition-colors whitespace-nowrap shrink-0 ${
              isLightTheme ? 'bg-zinc-100 hover:bg-zinc-200 text-zinc-700' : 'bg-neutral-800 hover:bg-neutral-700 text-neutral-200'
            }`}
          >
            <ArrowLeft className="w-4 h-4" />
            <span>{isTableQrMode ? 'Volver a la Carta' : 'Volver a la Tienda'}</span>
          </button>

          {/* Brand Logo & Title / Branch + Table in QR Mode */}
          <div className="flex items-center gap-2.5 min-w-0">
            {headerLogoUrl ? (
              <img
                src={headerLogoUrl}
                alt={companyInfo.commercialName || customization.appName || 'Logo'}
                className="h-7 sm:h-9 w-auto max-w-[96px] sm:max-w-[160px] object-contain shrink-0"
              />
            ) : (
              <div className="w-8 h-8 rounded-xl bg-gradient-to-br from-red-600 to-rose-700 flex flex-col items-center justify-center text-white shrink-0 shadow-sm">
                <span className="text-[7px] font-black leading-tight">PIZZA</span>
                <span className="text-[5px] font-bold tracking-tighter opacity-90">GASTRO</span>
              </div>
            )}
            {isTableQrMode && qrTableContext ? (
              <div className="min-w-0 flex flex-col leading-tight">
                <span className="font-black text-xs sm:text-sm tracking-tight truncate">
                  {activeTenant.name.replace(/^Gastro\s*-\s*/i, '')}
                </span>
                <span className="inline-flex items-center gap-1 text-[10px] sm:text-xs font-extrabold text-amber-600 dark:text-amber-400 truncate">
                  <QrCode className="w-3 h-3 shrink-0" />
                  <span>{qrTableContext.tableName}</span>
                </span>
              </div>
            ) : (
              <span className="font-black text-sm sm:text-base tracking-tight hidden sm:inline">
                Finalizar Pedido
              </span>
            )}
          </div>

          {/* Trust Badge */}
          <div className="flex items-center gap-1.5 text-emerald-600 dark:text-emerald-400 text-xs font-bold whitespace-nowrap shrink-0">
            <ShieldCheck className="w-4 h-4" />
            <span className="hidden md:inline">Checkout Seguro</span>
          </div>
        </div>
      </header>

      {/* Main Content: 2-Column Responsive Layout */}
      <main className="max-w-6xl mx-auto px-4 sm:px-6 pt-6 sm:pt-8 pb-28 lg:pb-12">
        {/* Customer Authentication Warning / Quick Points Lookup (QR Mode) / Greeting Banner */}
        {!currentCustomer && isTableQrMode ? (
          <div className={`mb-6 p-4 sm:p-5 rounded-3xl border shadow-sm space-y-3 ${isLightTheme ? 'bg-white border-zinc-200' : 'bg-neutral-900 border-neutral-800'}`}>
            <div className="flex items-center justify-between gap-3 flex-wrap">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-amber-500/15 text-amber-600 dark:text-amber-400 flex items-center justify-center shrink-0">
                  <Sparkles className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="font-black text-sm text-zinc-950 dark:text-white">
                    ¿Quieres sumar puntos con este pedido? (Opcional)
                  </h3>
                  <p className="text-xs text-zinc-500 dark:text-zinc-400">
                    Busca tu cuenta por Nombre, DNI o Celular para acumular +{pointsConfig.pointsPerPurchase || 1} punto(s).
                  </p>
                </div>
              </div>
              {selectedPointsAccount && (
                <button
                  type="button"
                  onClick={() => {
                    setSelectedPointsAccountId(null);
                    setPointsLookupQuery('');
                  }}
                  className="text-xs font-bold text-rose-600 dark:text-rose-400 hover:underline whitespace-nowrap shrink-0"
                >
                  Cambiar cuenta
                </button>
              )}
            </div>

            {selectedPointsAccount ? (
              <div className="p-3 rounded-2xl border border-emerald-300 dark:border-emerald-700/60 bg-emerald-50/70 dark:bg-emerald-950/25 flex items-center justify-between gap-3 text-xs">
                <div className="flex items-center gap-2 text-emerald-800 dark:text-emerald-300 min-w-0">
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                  <span className="truncate">
                    Sumarás puntos a: <strong>{maskCustomerLabel(selectedPointsAccount.fullName, selectedPointsAccount.phone)}</strong>
                  </span>
                </div>
                <span className="font-bold text-emerald-700 dark:text-emerald-400 bg-emerald-100 dark:bg-emerald-900/40 px-2.5 py-0.5 rounded-full text-[11px] whitespace-nowrap shrink-0">
                  ⭐ {selectedPointsAccount.points || 0} Puntos
                </span>
              </div>
            ) : (
              <div className="space-y-2">
                <div className="relative">
                  <Search className="w-4 h-4 absolute left-3.5 top-3 text-zinc-400" />
                  <input
                    type="search"
                    enterKeyHint="search"
                    value={pointsLookupQuery}
                    onChange={(e) => setPointsLookupQuery(e.target.value)}
                    placeholder="Ingresa tu Nombre, DNI o Celular (ej. 987654321)"
                    className={`w-full pl-10 pr-4 py-2.5 text-xs rounded-xl border focus:outline-none focus:ring-2 focus:ring-amber-500/30 transition-all ${
                      isLightTheme ? 'bg-zinc-50 border-zinc-200 text-zinc-900' : 'bg-neutral-950 border-neutral-800 text-white'
                    }`}
                  />
                </div>
                {pointsLookupQuery.trim().length >= 3 && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    {pointsLookupMatches.length > 0 ? (
                      pointsLookupMatches.map((acc) => (
                        <button
                          key={acc.id}
                          type="button"
                          onClick={() => {
                            setSelectedPointsAccountId(acc.id);
                            if (!customerName.trim()) setCustomerName(acc.fullName);
                            if (!customerPhone.trim() && acc.phone) setCustomerPhone(acc.phone);
                            if (!customerEmail.trim() && acc.email) setCustomerEmail(acc.email);
                          }}
                          className={`p-2.5 rounded-xl border text-left flex items-center justify-between gap-2 transition-colors ${
                            isLightTheme
                              ? 'bg-zinc-50 hover:bg-amber-50 border-zinc-200 hover:border-amber-300'
                              : 'bg-neutral-950 hover:bg-amber-950/30 border-neutral-800 hover:border-amber-700'
                          }`}
                        >
                          <span className="text-xs font-bold truncate">
                            {maskCustomerLabel(acc.fullName, acc.phone)}
                          </span>
                          <span className="text-[11px] font-black text-amber-600 dark:text-amber-400 whitespace-nowrap shrink-0">
                            ⭐ {acc.points || 0}
                          </span>
                        </button>
                      ))
                    ) : (
                      <p className="text-[11px] text-zinc-500 dark:text-zinc-400 col-span-full px-1">
                        No encontramos cuentas con "{pointsLookupQuery.trim()}". Puedes continuar tu pedido igual.
                      </p>
                    )}
                  </div>
                )}
              </div>
            )}
          </div>
        ) : !currentCustomer ? (
          <div className="mb-6 p-4 sm:p-5 rounded-3xl border-2 border-amber-300 dark:border-amber-600/40 bg-gradient-to-r from-amber-50 to-orange-50 dark:from-amber-950/30 dark:to-orange-950/20 shadow-sm flex flex-col sm:flex-row items-center justify-between gap-4">
            <div className="flex items-center gap-3.5">
              <div className="w-12 h-12 rounded-2xl bg-amber-500/20 text-amber-700 dark:text-amber-300 flex items-center justify-center shrink-0">
                <User className="w-6 h-6" />
              </div>
              <div>
                <h3 className="font-black text-sm sm:text-base text-zinc-950 dark:text-white">
                  ¡Regístrate para realizar tu pedido!
                </h3>
                <p className="text-xs text-zinc-600 dark:text-zinc-300 mt-0.5">
                  Es obligatorio contar con una cuenta para enviar tu orden a cocina, acumular puntos y hacer seguimiento en tiempo real.
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => {
                setAuthModalTab('signup');
                setIsAuthModalOpen(true);
              }}
              className="px-5 py-2.5 rounded-xl text-xs sm:text-sm font-black text-white shadow-md transition-all whitespace-nowrap shrink-0 hover:opacity-95 active:scale-95"
              style={{ backgroundColor: accentColor }}
            >
              Crear Cuenta / Iniciar Sesión
            </button>
          </div>
        ) : (
          <div className="mb-6 p-3.5 px-4 rounded-2xl border border-emerald-200 dark:border-emerald-800/60 bg-emerald-50/50 dark:bg-emerald-950/20 flex items-center justify-between gap-3 text-xs">
            <div className="flex items-center gap-2 text-emerald-800 dark:text-emerald-300">
              <CheckCircle2 className="w-4 h-4 text-emerald-600" />
              <span>Pedido asociado a: <strong>{currentCustomer.fullName}</strong> ({currentCustomer.phone})</span>
            </div>
            <span className="font-bold text-emerald-700 dark:text-emerald-400 bg-emerald-100 dark:bg-emerald-900/40 px-2.5 py-0.5 rounded-full text-[11px]">
              ⭐ {currentCustomer.points || 0} Puntos
            </span>
          </div>
        )}

        <form id="store-checkout-form" onSubmit={handleSubmitOrder} className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
          {/* Left Column (8 cols): Step by step easy checkout */}
          <div className="lg:col-span-7 space-y-6">
            {/* Step 1: Entrega o Recojo o Mesa QR */}
            <div className={`p-5 rounded-3xl border shadow-sm ${isLightTheme ? 'bg-white border-zinc-200' : 'bg-neutral-900 border-neutral-800'}`}>
              <div className="flex items-center justify-between pb-3 border-b border-zinc-200 dark:border-neutral-800 mb-4">
                <div className="flex items-center gap-2">
                  <div className="w-7 h-7 rounded-lg bg-rose-500/10 text-rose-600 dark:text-rose-400 flex items-center justify-center font-black text-xs">
                    1
                  </div>
                  <h3 className="font-black text-sm sm:text-base">
                    {isTableQrMode ? 'Mesa Asignada (QR)' : 'Punto de Entrega'}
                  </h3>
                </div>
                {!isTableQrMode && (
                  <button
                    type="button"
                    onClick={onOpenLocationModal}
                    className="text-xs font-bold text-rose-600 dark:text-rose-400 hover:underline flex items-center gap-1 whitespace-nowrap shrink-0"
                  >
                    <MapPin className="w-3.5 h-3.5" />
                    <span>Cambiar en el mapa</span>
                  </button>
                )}
              </div>

              <div className="space-y-3">
                <div className={`p-3.5 rounded-2xl border flex items-center gap-3 ${isLightTheme ? 'bg-zinc-50 border-zinc-200' : 'bg-neutral-950 border-neutral-800'}`}>
                  <div className="w-10 h-10 rounded-xl bg-rose-500/15 text-rose-600 dark:text-rose-400 flex items-center justify-center shrink-0">
                    {isTableQrMode ? (
                      <UtensilsCrossed className="w-5 h-5" />
                    ) : deliveryType === 'delivery' ? (
                      <Bike className="w-5 h-5" />
                    ) : (
                      <StoreIcon className="w-5 h-5" />
                    )}
                  </div>
                  <div className="flex-1 min-w-0">
                    <span className="text-[10px] font-black uppercase text-rose-600 dark:text-rose-400">
                      {isTableQrMode
                        ? `Consumo en Mesa · ${qrTableContext?.tableName}`
                        : deliveryType === 'delivery'
                        ? 'Envío a Domicilio'
                        : 'Retiro en Local'}
                    </span>
                    <h4 className="font-black text-xs sm:text-sm truncate">
                      {activeTenant.name.replace('Gastro - ', '')}
                    </h4>
                    <p className={`text-xs truncate ${isLightTheme ? 'text-zinc-500' : 'text-neutral-400'}`}>
                      {isTableQrMode
                        ? `${qrTableContext?.zone || 'Salón'} — Pedido directo a cocina`
                        : deliveryType === 'delivery'
                        ? deliveryAddress || 'Dirección seleccionada en mapa'
                        : activeTenant.operations?.address}
                    </p>
                  </div>
                </div>

                {!isTableQrMode && deliveryType === 'delivery' && (
                  <div>
                    <label className="text-xs font-bold text-zinc-700 dark:text-zinc-300 block mb-1">
                      Referencia o N° de Dpto / Timbre (Opcional)
                    </label>
                    <input
                      type="text"
                      enterKeyHint="next"
                      placeholder="Ej: Dpto 302, Timbre B, dejar en portería"
                      value={deliveryReference}
                      onChange={e => setDeliveryReference(e.target.value)}
                      className={`w-full px-3.5 py-2.5 text-xs rounded-xl border focus:outline-none focus:ring-2 focus:ring-rose-500/20 transition-all ${
                        isLightTheme ? 'bg-zinc-50 border-zinc-200 text-zinc-900' : 'bg-neutral-950 border-neutral-800 text-white'
                      }`}
                    />
                  </div>
                )}
              </div>
            </div>

            {/* Step 2: Datos de Contacto */}
            <div className={`p-5 rounded-3xl border shadow-sm ${isLightTheme ? 'bg-white border-zinc-200' : 'bg-neutral-900 border-neutral-800'}`}>
              <div className="flex items-center justify-between gap-2 pb-3 border-b border-zinc-200 dark:border-neutral-800 mb-4">
                <div className="flex items-center gap-2">
                  <div className="w-7 h-7 rounded-lg bg-rose-500/10 text-rose-600 dark:text-rose-400 flex items-center justify-center font-black text-xs">
                    2
                  </div>
                  <h3 className="font-black text-sm sm:text-base">Datos de Contacto</h3>
                </div>
                {currentCustomer && (
                  <button
                    type="button"
                    onClick={() => setIsEditingContact((v) => !v)}
                    className="text-xs font-bold text-rose-600 dark:text-rose-400 hover:underline whitespace-nowrap shrink-0"
                  >
                    {isEditingContact ? 'Listo' : 'Editar datos'}
                  </button>
                )}
              </div>

              {currentCustomer ? (
                <div className="space-y-4">
                  <div
                    className={`p-3.5 rounded-2xl border flex items-center justify-between gap-3 ${
                      isLightTheme
                        ? 'bg-emerald-50/70 border-emerald-200'
                        : 'bg-emerald-950/20 border-emerald-800/50'
                    }`}
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <div className="w-10 h-10 rounded-full bg-emerald-600 text-white font-black text-xs flex items-center justify-center shrink-0">
                        {currentCustomer.fullName
                          .split(' ')
                          .slice(0, 2)
                          .map((w) => w[0])
                          .join('')
                          .toUpperCase()}
                      </div>
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <span className="text-[10px] font-black uppercase tracking-wider text-emerald-700 dark:text-emerald-400 flex items-center gap-1">
                            <CheckCircle2 className="w-3 h-3" /> Sesión activa
                          </span>
                        </div>
                        <p className="text-xs sm:text-sm font-black truncate">
                          {customerName || currentCustomer.fullName}
                        </p>
                        <p className={`text-[11px] truncate ${isLightTheme ? 'text-zinc-600' : 'text-neutral-400'}`}>
                          {customerPhone || currentCustomer.phone}
                          {(customerEmail || currentCustomer.email)
                            ? ` · ${customerEmail || currentCustomer.email}`
                            : ''}
                        </p>
                      </div>
                    </div>
                    <span className="font-bold text-emerald-700 dark:text-emerald-300 bg-emerald-100 dark:bg-emerald-900/40 px-2.5 py-1 rounded-full text-[11px] whitespace-nowrap shrink-0">
                      ⭐ {currentCustomer.points || 0} pts
                    </span>
                  </div>

                  {isEditingContact && (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-1">
                      <div>
                        <label htmlFor="checkout-customer-name" className="text-xs font-bold text-zinc-700 dark:text-zinc-300 block mb-1">
                          Nombre y Apellidos *
                        </label>
                        <div className="relative">
                          <User className="w-4 h-4 absolute left-3 top-3 text-zinc-400" />
                          <input
                            id="checkout-customer-name"
                            name="name"
                            type="text"
                            autoComplete="name"
                            enterKeyHint="next"
                            required
                            placeholder="Tu nombre completo"
                            value={customerName}
                            onChange={e => setCustomerName(e.target.value)}
                            className={`w-full pl-9 pr-3 py-2.5 text-xs rounded-xl border focus:outline-none focus:ring-2 focus:ring-rose-500/20 transition-all ${
                              isLightTheme ? 'bg-zinc-50 border-zinc-200 text-zinc-900' : 'bg-neutral-950 border-neutral-800 text-white'
                            }`}
                          />
                        </div>
                      </div>

                      <div>
                        <label htmlFor="checkout-customer-phone" className="text-xs font-bold text-zinc-700 dark:text-zinc-300 block mb-1">
                          Teléfono Celular / WhatsApp *
                        </label>
                        <div className="relative">
                          <Phone className="w-4 h-4 absolute left-3 top-3 text-zinc-400" />
                          <input
                            id="checkout-customer-phone"
                            name="tel"
                            type="tel"
                            inputMode="tel"
                            autoComplete="tel"
                            enterKeyHint="next"
                            required
                            placeholder="987 654 321"
                            value={customerPhone}
                            onChange={e => setCustomerPhone(e.target.value)}
                            className={`w-full pl-9 pr-3 py-2.5 text-xs rounded-xl border focus:outline-none focus:ring-2 focus:ring-rose-500/20 transition-all ${
                              isLightTheme ? 'bg-zinc-50 border-zinc-200 text-zinc-900' : 'bg-neutral-950 border-neutral-800 text-white'
                            }`}
                          />
                        </div>
                      </div>

                      <div className="sm:col-span-2">
                        <label htmlFor="checkout-customer-email" className="text-xs font-bold text-zinc-700 dark:text-zinc-300 block mb-1">
                          Correo Electrónico (Opcional para recibo)
                        </label>
                        <div className="relative">
                          <Mail className="w-4 h-4 absolute left-3 top-3 text-zinc-400" />
                          <input
                            id="checkout-customer-email"
                            name="email"
                            type="email"
                            inputMode="email"
                            autoComplete="email"
                            autoCapitalize="none"
                            autoCorrect="off"
                            enterKeyHint="next"
                            placeholder="tu-correo@ejemplo.com"
                            value={customerEmail}
                            onChange={e => setCustomerEmail(e.target.value)}
                            className={`w-full pl-9 pr-3 py-2.5 text-xs rounded-xl border focus:outline-none focus:ring-2 focus:ring-rose-500/20 transition-all ${
                              isLightTheme ? 'bg-zinc-50 border-zinc-200 text-zinc-900' : 'bg-neutral-950 border-neutral-800 text-white'
                            }`}
                          />
                        </div>
                      </div>
                    </div>
                  )}
                </div>
              ) : (
                <div className="space-y-4">
                  {/* Session detection prompt: Sign in or Register */}
                  <div
                    className={`p-3.5 rounded-2xl border flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
                      isLightTheme
                        ? 'bg-amber-50/70 border-amber-200'
                        : 'bg-amber-950/20 border-amber-800/50'
                    }`}
                  >
                    <div className="min-w-0">
                      <p className="text-xs font-black text-zinc-900 dark:text-white">
                        No tienes sesión iniciada
                      </p>
                      <p className="text-[11px] text-zinc-600 dark:text-zinc-400 mt-0.5">
                        Inicia sesión o regístrate para autocompletar tus datos y sumar puntos.
                      </p>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => {
                          setAuthModalTab('login');
                          setIsAuthModalOpen(true);
                        }}
                        className={`px-3 py-2 rounded-xl border text-xs font-bold transition-colors whitespace-nowrap shrink-0 ${
                          isLightTheme
                            ? 'bg-white border-zinc-300 text-zinc-800 hover:bg-zinc-100'
                            : 'bg-neutral-900 border-neutral-700 text-neutral-200 hover:bg-neutral-800'
                        }`}
                      >
                        Iniciar Sesión
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setAuthModalTab('signup');
                          setIsAuthModalOpen(true);
                        }}
                        style={{ backgroundColor: accentColor }}
                        className="px-3.5 py-2 rounded-xl text-white text-xs font-black shadow-xs hover:brightness-110 transition-all whitespace-nowrap shrink-0"
                      >
                        Registrarse
                      </button>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label htmlFor="checkout-customer-name" className="text-xs font-bold text-zinc-700 dark:text-zinc-300 block mb-1">
                        Nombre y Apellidos *
                      </label>
                      <div className="relative">
                        <User className="w-4 h-4 absolute left-3 top-3 text-zinc-400" />
                        <input
                          id="checkout-customer-name"
                          name="name"
                          type="text"
                          autoComplete="name"
                          required
                          placeholder="Tu nombre completo"
                          value={customerName}
                          onChange={e => setCustomerName(e.target.value)}
                          className={`w-full pl-9 pr-3 py-2.5 text-xs rounded-xl border focus:outline-none focus:ring-2 focus:ring-rose-500/20 transition-all ${
                            isLightTheme ? 'bg-zinc-50 border-zinc-200 text-zinc-900' : 'bg-neutral-950 border-neutral-800 text-white'
                          }`}
                        />
                      </div>
                    </div>

                    <div>
                      <label htmlFor="checkout-customer-phone" className="text-xs font-bold text-zinc-700 dark:text-zinc-300 block mb-1">
                        Teléfono Celular / WhatsApp *
                      </label>
                      <div className="relative">
                        <Phone className="w-4 h-4 absolute left-3 top-3 text-zinc-400" />
                        <input
                          id="checkout-customer-phone"
                          name="tel"
                          type="tel"
                          inputMode="tel"
                          autoComplete="tel"
                          required
                          placeholder="987 654 321"
                          value={customerPhone}
                          onChange={e => setCustomerPhone(e.target.value)}
                          className={`w-full pl-9 pr-3 py-2.5 text-xs rounded-xl border focus:outline-none focus:ring-2 focus:ring-rose-500/20 transition-all ${
                            isLightTheme ? 'bg-zinc-50 border-zinc-200 text-zinc-900' : 'bg-neutral-950 border-neutral-800 text-white'
                          }`}
                        />
                      </div>
                    </div>

                    <div className="sm:col-span-2">
                      <label htmlFor="checkout-customer-email" className="text-xs font-bold text-zinc-700 dark:text-zinc-300 block mb-1">
                        Correo Electrónico (Opcional para recibo)
                      </label>
                      <div className="relative">
                        <Mail className="w-4 h-4 absolute left-3 top-3 text-zinc-400" />
                        <input
                          id="checkout-customer-email"
                          name="email"
                          type="email"
                          autoComplete="email"
                          placeholder="tu-correo@ejemplo.com"
                          value={customerEmail}
                          onChange={e => setCustomerEmail(e.target.value)}
                          className={`w-full pl-9 pr-3 py-2.5 text-xs rounded-xl border focus:outline-none focus:ring-2 focus:ring-rose-500/20 transition-all ${
                            isLightTheme ? 'bg-zinc-50 border-zinc-200 text-zinc-900' : 'bg-neutral-950 border-neutral-800 text-white'
                          }`}
                        />
                      </div>
                    </div>
                  </div>
                </div>
              )}
            </div>

            {/* Step 3: Método de Pago */}
            <div className={`p-5 rounded-3xl border shadow-sm ${isLightTheme ? 'bg-white border-zinc-200' : 'bg-neutral-900 border-neutral-800'}`}>
              <div className="flex items-center gap-2 pb-3 border-b border-zinc-200 dark:border-neutral-800 mb-4">
                <div className="w-7 h-7 rounded-lg bg-rose-500/10 text-rose-600 dark:text-rose-400 flex items-center justify-center font-black text-xs">
                  3
                </div>
                <h3 className="font-black text-sm sm:text-base">Método de Pago</h3>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 mb-4">
                {/* Flow Perú (Yape One Shot sin OTP + Plin QR + Tarjetas) */}
                {flowEnabled && (
                  <button
                    type="button"
                    onClick={() => setPaymentMethod('flow')}
                    className={`p-3.5 rounded-2xl border-2 text-left transition-all flex flex-col justify-between ${
                      paymentMethod === 'flow'
                        ? 'border-indigo-500 bg-indigo-50/60 dark:bg-indigo-950/25 shadow-sm'
                        : isLightTheme
                        ? 'border-zinc-200 hover:border-zinc-300 bg-white'
                        : 'border-neutral-800 hover:border-neutral-700 bg-neutral-950'
                    }`}
                  >
                    <div className="flex items-center justify-between w-full mb-2">
                      <span className="inline-flex items-center px-2 py-0.5 rounded-md text-[10px] font-black bg-indigo-600 text-white">
                        Flow
                      </span>
                      {paymentMethod === 'flow' && <CheckCircle2 className="w-4 h-4 text-indigo-600" />}
                    </div>
                    <div>
                      <span className="block font-black text-xs sm:text-sm">Yape / Plin / Tarjeta</span>
                      <span className="text-[10px] text-zinc-500 dark:text-neutral-400">
                        Sin código OTP · 1 toque
                      </span>
                    </div>
                  </button>
                )}

                {/* Mercado Pago Checkout Pro (Yape + Tarjetas) */}
                {mercadoPagoEnabled && (
                  <button
                    type="button"
                    onClick={() => setPaymentMethod('mercadopago')}
                    className={`p-3.5 rounded-2xl border-2 text-left transition-all flex flex-col justify-between ${
                      paymentMethod === 'mercadopago'
                        ? 'border-sky-500 bg-sky-50/60 dark:bg-sky-950/25 shadow-sm'
                        : isLightTheme
                        ? 'border-zinc-200 hover:border-zinc-300 bg-white'
                        : 'border-neutral-800 hover:border-neutral-700 bg-neutral-950'
                    }`}
                  >
                    <div className="flex items-center justify-between w-full mb-2">
                      <span className="inline-flex items-center px-2 py-0.5 rounded-md text-[10px] font-black bg-sky-600 text-white">
                        MP
                      </span>
                      {paymentMethod === 'mercadopago' && <CheckCircle2 className="w-4 h-4 text-sky-600" />}
                    </div>
                    <div>
                      <span className="block font-black text-xs sm:text-sm">Mercado Pago</span>
                      <span className="text-[10px] text-zinc-500 dark:text-neutral-400">
                        {companyInfo.mercadoPagoConfig?.yapeEnabled !== false
                          ? 'Yape y Tarjetas'
                          : 'Tarjetas y Saldo MP'}
                      </span>
                    </div>
                  </button>
                )}

                {/* Culqi Online Card */}
                {culqiEnabled && (
                  <button
                    type="button"
                    onClick={() => setPaymentMethod('culqi')}
                    className={`p-3.5 rounded-2xl border-2 text-left transition-all flex flex-col justify-between ${
                      paymentMethod === 'culqi'
                        ? 'border-rose-500 bg-rose-50/50 dark:bg-rose-950/20 shadow-sm'
                        : isLightTheme
                        ? 'border-zinc-200 hover:border-zinc-300 bg-white'
                        : 'border-neutral-800 hover:border-neutral-700 bg-neutral-950'
                    }`}
                  >
                    <div className="flex items-center justify-between w-full mb-2">
                      <CreditCard className={`w-5 h-5 ${paymentMethod === 'culqi' ? 'text-rose-600 dark:text-rose-400' : 'text-zinc-400'}`} />
                      {paymentMethod === 'culqi' && <CheckCircle2 className="w-4 h-4 text-rose-600" />}
                    </div>
                    <div>
                      <span className="block font-black text-xs sm:text-sm">Pago en Línea</span>
                      <span className="text-[10px] text-zinc-500 dark:text-neutral-400">
                        {culqiYapeEnabled || culqiBilleteraEnabled
                          ? 'Yape, Plin QR y Tarjeta'
                          : 'Crédito, Débito'}
                      </span>
                    </div>
                  </button>
                )}

                {/* Yape / Plin */}
                {walletsEnabled && (
                  <button
                    type="button"
                    onClick={() => setPaymentMethod('yape_plin')}
                    className={`p-3.5 rounded-2xl border-2 text-left transition-all flex flex-col justify-between ${
                      paymentMethod === 'yape_plin'
                        ? 'border-purple-500 bg-purple-50/50 dark:bg-purple-950/20 shadow-sm'
                        : isLightTheme
                        ? 'border-zinc-200 hover:border-zinc-300 bg-white'
                        : 'border-neutral-800 hover:border-neutral-700 bg-neutral-950'
                    }`}
                  >
                    <div className="flex items-center justify-between w-full mb-2">
                      <QrCode className={`w-5 h-5 ${paymentMethod === 'yape_plin' ? 'text-purple-600 dark:text-purple-400' : 'text-zinc-400'}`} />
                      {paymentMethod === 'yape_plin' && <CheckCircle2 className="w-4 h-4 text-purple-600" />}
                    </div>
                    <div>
                      <span className="block font-black text-xs sm:text-sm">Yape / Plin QR</span>
                      <span className="text-[10px] text-zinc-500 dark:text-neutral-400">Billetera digital</span>
                    </div>
                  </button>
                )}

                {/* Bank Transfer */}
                {bankTransferEnabled && (
                  <button
                    type="button"
                    onClick={() => setPaymentMethod('transferencia')}
                    className={`p-3.5 rounded-2xl border-2 text-left transition-all flex flex-col justify-between ${
                      paymentMethod === 'transferencia'
                        ? 'border-blue-500 bg-blue-50/50 dark:bg-blue-950/20 shadow-sm'
                        : isLightTheme
                        ? 'border-zinc-200 hover:border-zinc-300 bg-white'
                        : 'border-neutral-800 hover:border-neutral-700 bg-neutral-950'
                    }`}
                  >
                    <div className="flex items-center justify-between w-full mb-2">
                      <Building2 className={`w-5 h-5 ${paymentMethod === 'transferencia' ? 'text-blue-600 dark:text-blue-400' : 'text-zinc-400'}`} />
                      {paymentMethod === 'transferencia' && <CheckCircle2 className="w-4 h-4 text-blue-600" />}
                    </div>
                    <div>
                      <span className="block font-black text-xs sm:text-sm">Transferencia</span>
                      <span className="text-[10px] text-zinc-500 dark:text-neutral-400">Cuentas Bancarias</span>
                    </div>
                  </button>
                )}

                {/* Cash on Delivery */}
                {cashEnabled && (
                  <button
                    type="button"
                    onClick={() => setPaymentMethod('efectivo')}
                    className={`p-3.5 rounded-2xl border-2 text-left transition-all flex flex-col justify-between ${
                      paymentMethod === 'efectivo'
                        ? 'border-emerald-500 bg-emerald-50/50 dark:bg-emerald-950/20 shadow-sm'
                        : isLightTheme
                        ? 'border-zinc-200 hover:border-zinc-300 bg-white'
                        : 'border-neutral-800 hover:border-neutral-700 bg-neutral-950'
                    }`}
                  >
                    <div className="flex items-center justify-between w-full mb-2">
                      <Banknote className={`w-5 h-5 ${paymentMethod === 'efectivo' ? 'text-emerald-600 dark:text-emerald-400' : 'text-zinc-400'}`} />
                      {paymentMethod === 'efectivo' && <CheckCircle2 className="w-4 h-4 text-emerald-600" />}
                    </div>
                    <div>
                      <span className="block font-black text-xs sm:text-sm">Efectivo</span>
                      <span className="text-[10px] text-zinc-500 dark:text-neutral-400">Contra entrega</span>
                    </div>
                  </button>
                )}
              </div>

              {/* Payment Details Accordion */}
              {paymentMethod === 'flow' && (
                <div
                  className={`p-4 rounded-2xl border space-y-2.5 mb-3 ${
                    isLightTheme
                      ? 'bg-indigo-50/70 border-indigo-200 text-indigo-950'
                      : 'bg-indigo-950/25 border-indigo-800/70 text-indigo-100'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2 flex-wrap">
                    <span className="text-xs font-black tracking-tight">
                      Flow Perú · Yape One Shot, Plin QR y Tarjetas
                    </span>
                    <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-500/15 text-emerald-700 dark:text-emerald-300">
                      Sin código de 6 dígitos
                    </span>
                  </div>
                  <p className="text-[11px] opacity-85 leading-relaxed">
                    Aprueba tu pago con <strong>Yape</strong> directo desde una notificación push en tu app (sin buscar códigos OTP), escanea <strong>Plin QR</strong> o paga con tarjeta.
                  </p>
                </div>
              )}

              {paymentMethod === 'mercadopago' && (
                <div
                  className={`p-4 rounded-2xl border space-y-3 mb-3 ${
                    isLightTheme
                      ? 'bg-zinc-50/90 border-zinc-200 text-zinc-900'
                      : 'bg-neutral-950/70 border-neutral-800 text-zinc-100'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2 flex-wrap">
                    <span className="text-xs font-black tracking-tight">
                      Elige cómo pagar con Mercado Pago
                    </span>
                    <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-500/15 text-emerald-700 dark:text-emerald-300">
                      Confirmación automática
                    </span>
                  </div>

                  <div className="grid grid-cols-2 gap-2">
                    {companyInfo.mercadoPagoConfig?.yapeEnabled !== false && (
                      <button
                        type="button"
                        onClick={() => setMpSubFlow('yape')}
                        className={`p-3 rounded-xl border-2 text-left transition-all ${
                          mpSubFlow === 'yape'
                            ? 'border-[#742384] bg-[#742384]/10 dark:bg-[#742384]/25 shadow-sm'
                            : isLightTheme
                            ? 'border-zinc-200 bg-white hover:border-zinc-300'
                            : 'border-neutral-800 bg-neutral-900 hover:border-neutral-700'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-1 mb-1">
                          <span className="inline-flex items-center px-2 py-0.5 rounded-md text-[10px] font-black bg-[#742384] text-white">
                            Yape
                          </span>
                          {mpSubFlow === 'yape' && (
                            <CheckCircle2 className="w-4 h-4 text-[#742384] dark:text-purple-300 shrink-0" />
                          )}
                        </div>
                        <span className="block text-xs font-extrabold">Yape Directo (1 paso)</span>
                        <span className="block text-[10px] text-zinc-500 dark:text-neutral-400">
                          Sin salir de la tienda
                        </span>
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={() => setMpSubFlow('card')}
                      className={`p-3 rounded-xl border-2 text-left transition-all ${
                        mpSubFlow === 'card'
                          ? 'border-sky-500 bg-sky-50/70 dark:bg-sky-950/25 shadow-sm'
                          : isLightTheme
                          ? 'border-zinc-200 bg-white hover:border-zinc-300'
                          : 'border-neutral-800 bg-neutral-900 hover:border-neutral-700'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-1 mb-1">
                        <CreditCard
                          className={`w-4 h-4 ${
                            mpSubFlow === 'card' ? 'text-sky-600 dark:text-sky-400' : 'text-zinc-400'
                          }`}
                        />
                        {mpSubFlow === 'card' && (
                          <CheckCircle2 className="w-4 h-4 text-sky-600 dark:text-sky-400 shrink-0" />
                        )}
                      </div>
                      <span className="block text-xs font-extrabold">Tarjeta / Otros</span>
                      <span className="block text-[10px] text-zinc-500 dark:text-neutral-400">
                        Checkout Pro (Visa, MC, Amex)
                      </span>
                    </button>
                  </div>

                  {mpSubFlow === 'yape' ? (
                    <div className="space-y-2.5 pt-1">
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <div>
                          <label className="block text-[11px] font-bold mb-1">
                            Celular asociado a Yape *
                          </label>
                          <input
                            type="tel"
                            inputMode="numeric"
                            maxLength={9}
                            placeholder="987654321"
                            value={mpYapePhone}
                            onChange={(e) => setMpYapePhone(e.target.value.replace(/\D/g, '').slice(0, 9))}
                            className="w-full px-3.5 py-2.5 text-sm font-mono font-bold tracking-wider rounded-xl bg-white dark:bg-neutral-900 border border-purple-200 dark:border-purple-800"
                          />
                        </div>
                        <div>
                          <label className="block text-[11px] font-bold mb-1">
                            Código de aprobación Yape (6 dígitos) *
                          </label>
                          <input
                            type="text"
                            inputMode="numeric"
                            autoComplete="one-time-code"
                            maxLength={6}
                            placeholder="123456"
                            value={mpYapeOtp}
                            onChange={(e) => setMpYapeOtp(e.target.value.replace(/\D/g, '').slice(0, 6))}
                            className="w-full px-3.5 py-2.5 text-sm font-mono font-black tracking-[0.25em] text-center text-[#742384] dark:text-purple-300 rounded-xl bg-white dark:bg-neutral-900 border border-purple-200 dark:border-purple-800"
                          />
                        </div>
                      </div>
                      <p className="text-[11px] text-zinc-500 dark:text-neutral-400">
                        Abre tu app <strong>Yape → menú ☰ → Aprobar compras</strong>, ingresa el código de 6 dígitos y pulsa confirmar para pagar al instante sin salir de aquí.
                      </p>
                    </div>
                  ) : (
                    <p className="text-[11px] opacity-85 leading-relaxed">
                      Al confirmar te redirigiremos a la pasarela oficial de <strong>Mercado Pago Checkout Pro</strong> para pagar con tarjeta de crédito/débito y volver automáticamente.
                    </p>
                  )}
                </div>
              )}

              {paymentMethod === 'culqi' && (culqiYapeEnabled || culqiBilleteraEnabled) && (
                <div
                  className={`p-4 rounded-2xl border space-y-3 mb-3 ${
                    isLightTheme
                      ? 'bg-zinc-50/90 border-zinc-200 text-zinc-900'
                      : 'bg-neutral-950/70 border-neutral-800 text-zinc-100'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-black tracking-tight">
                      Elige cómo pagar al instante con Culqi
                    </span>
                    <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-500/15 text-emerald-700 dark:text-emerald-300">
                      Confirmación automática
                    </span>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                    {culqiYapeEnabled && (
                      <button
                        type="button"
                        onClick={() => {
                          setCulqiFlow('yape_express');
                          setSelectedSavedCardId(null);
                        }}
                        className={`p-3 rounded-xl border-2 text-left transition-all ${
                          culqiFlow === 'yape_express'
                            ? 'border-[#742384] bg-[#742384]/10 dark:bg-[#742384]/25 shadow-sm'
                            : isLightTheme
                            ? 'border-zinc-200 bg-white hover:border-zinc-300'
                            : 'border-neutral-800 bg-neutral-900 hover:border-neutral-700'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-1 mb-1">
                          <span className="inline-flex items-center px-2 py-0.5 rounded-md text-[10px] font-black bg-[#742384] text-white">
                            Yape
                          </span>
                          {culqiFlow === 'yape_express' && (
                            <CheckCircle2 className="w-4 h-4 text-[#742384] dark:text-purple-300 shrink-0" />
                          )}
                        </div>
                        <span className="block text-xs font-extrabold">Yape al instante</span>
                        <span className="block text-[10px] text-zinc-500 dark:text-neutral-400">
                          Código de 6 dígitos en 1 paso
                        </span>
                      </button>
                    )}

                    {culqiBilleteraEnabled && (
                      <button
                        type="button"
                        disabled={payableTotal < 6}
                        onClick={() => {
                          setCulqiFlow('billetera_qr');
                          setSelectedSavedCardId(null);
                        }}
                        className={`p-3 rounded-xl border-2 text-left transition-all disabled:opacity-50 disabled:cursor-not-allowed ${
                          culqiFlow === 'billetera_qr'
                            ? 'border-cyan-500 bg-cyan-500/10 dark:bg-cyan-500/20 shadow-sm'
                            : isLightTheme
                            ? 'border-zinc-200 bg-white hover:border-zinc-300'
                            : 'border-neutral-800 bg-neutral-900 hover:border-neutral-700'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-1 mb-1">
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-black bg-cyan-600 text-white">
                            <QrCode className="w-3 h-3" /> QR
                          </span>
                          {culqiFlow === 'billetera_qr' && (
                            <CheckCircle2 className="w-4 h-4 text-cyan-600 dark:text-cyan-400 shrink-0" />
                          )}
                        </div>
                        <span className="block text-xs font-extrabold">Plin / Billeteras QR</span>
                        <span className="block text-[10px] text-zinc-500 dark:text-neutral-400">
                          {payableTotal < 6 ? 'Disponible desde S/ 6.00' : 'Escanea con Plin, Yape o banco'}
                        </span>
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={() => setCulqiFlow('tarjeta')}
                      className={`p-3 rounded-xl border-2 text-left transition-all ${
                        culqiFlow === 'tarjeta'
                          ? 'border-rose-500 bg-rose-50/70 dark:bg-rose-950/25 shadow-sm'
                          : isLightTheme
                          ? 'border-zinc-200 bg-white hover:border-zinc-300'
                          : 'border-neutral-800 bg-neutral-900 hover:border-neutral-700'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-1 mb-1">
                        <CreditCard
                          className={`w-4 h-4 ${
                            culqiFlow === 'tarjeta' ? 'text-rose-600 dark:text-rose-400' : 'text-zinc-400'
                          }`}
                        />
                        {culqiFlow === 'tarjeta' && (
                          <CheckCircle2 className="w-4 h-4 text-rose-600 dark:text-rose-400 shrink-0" />
                        )}
                      </div>
                      <span className="block text-xs font-extrabold">Tarjeta</span>
                      <span className="block text-[10px] text-zinc-500 dark:text-neutral-400">
                        Visa, Mastercard, Amex
                      </span>
                    </button>
                  </div>
                </div>
              )}

              {paymentMethod === 'culqi' && culqiFlow === 'tarjeta' && savedCulqiCards.length > 0 && (
                <div className={`p-4 rounded-2xl border space-y-2.5 mb-3 ${isLightTheme ? 'bg-rose-50/40 border-rose-200/80 text-zinc-900' : 'bg-rose-950/20 border-rose-900/50 text-zinc-100'}`}>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-black uppercase tracking-wider text-rose-600 dark:text-rose-400">
                      Tus tarjetas guardadas (Pago en 1 clic)
                    </span>
                    <span className="text-[10px] font-bold text-zinc-500 dark:text-neutral-400">
                      Culqi Seguro
                    </span>
                  </div>
                  <div className="space-y-2">
                    {savedCulqiCards.map(card => {
                      const isSelected = selectedSavedCardId === card.id;
                      const isLegacySandbox = !card.culqiCardId || card.culqiCardId.startsWith('crd_sandbox_');
                      return (
                        <button
                          key={card.id}
                          type="button"
                          onClick={() => setSelectedSavedCardId(card.id)}
                          className={`w-full p-3 rounded-xl border text-left transition-all flex items-center justify-between gap-3 ${
                            isSelected
                              ? 'border-rose-500 bg-white dark:bg-neutral-900 shadow-sm'
                              : isLightTheme
                              ? 'border-zinc-200 bg-white/70 hover:border-zinc-300'
                              : 'border-neutral-800 bg-neutral-950/70 hover:border-neutral-700'
                          }`}
                        >
                          <div className="flex items-center gap-2.5 min-w-0">
                            <CreditCard className={`w-4 h-4 shrink-0 ${isSelected ? 'text-rose-600' : 'text-zinc-400'}`} />
                            <div className="min-w-0">
                              <div className="text-xs font-bold truncate">
                                {card.alias || `${card.cardBrand || 'Tarjeta'} •••• ${card.cardLast4 || '****'}`}
                              </div>
                              <div className="text-[10px] text-zinc-500 dark:text-neutral-400">
                                {isLegacySandbox
                                  ? 'Guardada en modo prueba · vuelve a registrarla en tu perfil'
                                  : `Vence ${card.cardExpiry || '--/--'} · Cobro directo sin volver a digitar`}
                              </div>
                            </div>
                          </div>
                          {isSelected && <CheckCircle2 className="w-4 h-4 text-rose-600 shrink-0" />}
                        </button>
                      );
                    })}
                    <button
                      type="button"
                      onClick={() => setSelectedSavedCardId(null)}
                      className={`w-full p-2.5 rounded-xl border text-left transition-all flex items-center justify-between gap-2 ${
                        selectedSavedCardId === null
                          ? 'border-rose-500 bg-white dark:bg-neutral-900 shadow-sm'
                          : isLightTheme
                          ? 'border-dashed border-zinc-300 hover:border-zinc-400 bg-transparent'
                          : 'border-dashed border-neutral-700 hover:border-neutral-600 bg-transparent'
                      }`}
                    >
                      <span className="text-xs font-bold">Usar otra tarjeta o Yape (Abrir pasarela Culqi)</span>
                      {selectedSavedCardId === null && <CheckCircle2 className="w-4 h-4 text-rose-600 shrink-0" />}
                    </button>
                  </div>
                </div>
              )}

              {paymentMethod === 'yape_plin' && (
                <div className={`p-4 rounded-2xl border space-y-3 ${isLightTheme ? 'bg-purple-50/60 border-purple-200 text-purple-900' : 'bg-purple-950/30 border-purple-800 text-purple-200'}`}>
                  {(companyInfo.wallets || []).length > 0 ? (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      {(companyInfo.wallets || []).map(wallet => (
                        <div
                          key={wallet.id}
                          className={`p-3 rounded-xl border flex items-center gap-3 ${
                            isLightTheme ? 'bg-white border-purple-200' : 'bg-neutral-900 border-purple-800/60'
                          }`}
                        >
                          {wallet.qrImageUrl && (
                            <img
                              src={wallet.qrImageUrl}
                              alt={`QR ${wallet.provider}`}
                              className="w-16 h-16 rounded-lg object-cover border border-zinc-200 dark:border-zinc-700 shrink-0 bg-white"
                            />
                          )}
                          <div className="min-w-0 flex-1 space-y-0.5">
                            <span className="inline-block px-2 py-0.5 rounded-full text-[10px] font-black uppercase bg-purple-600 text-white">
                              {wallet.provider}
                            </span>
                            <p className="text-xs font-extrabold truncate">{wallet.holderName}</p>
                            <div className="flex items-center gap-1.5">
                              <span className="text-xs font-mono font-bold tracking-wider">{wallet.phone}</span>
                              <button
                                type="button"
                                onClick={() => handleCopyPaymentField(wallet.phone)}
                                className="p-1 rounded hover:bg-purple-100 dark:hover:bg-purple-900/40"
                                title="Copiar número"
                              >
                                {copiedPaymentText === wallet.phone ? (
                                  <Check className="w-3.5 h-3.5 text-emerald-500" />
                                ) : (
                                  <Copy className="w-3.5 h-3.5" />
                                )}
                              </button>
                            </div>
                          </div>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <div className="space-y-1">
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-bold">Número Yape de la Sede:</span>
                        <span className="font-black text-sm tracking-wider">
                          {activeTenant.operations?.yapeNumber || 'Consultar en caja'}
                        </span>
                      </div>
                      {activeTenant.operations?.yapeHolderName && (
                        <div className="flex items-center justify-between text-[11px] opacity-80">
                          <span>Titular:</span>
                          <span className="font-bold">{activeTenant.operations.yapeHolderName}</span>
                        </div>
                      )}
                    </div>
                  )}
                  <div>
                    <label className="text-[11px] font-semibold block mb-1">
                      Código de Operación o últimos 4 dígitos (Opcional):
                    </label>
                    <input
                      type="text"
                      inputMode="numeric"
                      enterKeyHint="done"
                      placeholder="Ej: 849201"
                      value={yapeOperationCode}
                      onChange={e => setYapeOperationCode(e.target.value)}
                      className="w-full px-3 py-2 text-xs rounded-xl bg-white dark:bg-neutral-900 border border-purple-200 dark:border-purple-800"
                    />
                  </div>
                </div>
              )}

              {paymentMethod === 'transferencia' && (
                <div className={`p-4 rounded-2xl border space-y-3 ${isLightTheme ? 'bg-blue-50/60 border-blue-200 text-blue-900' : 'bg-blue-950/30 border-blue-800 text-blue-200'}`}>
                  {(companyInfo.bankAccounts || []).length > 0 ? (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      {(companyInfo.bankAccounts || []).map(bank => (
                        <div
                          key={bank.id}
                          className={`p-3 rounded-xl border space-y-1 ${
                            isLightTheme ? 'bg-white border-blue-200' : 'bg-neutral-900 border-blue-800/60'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-xs font-extrabold truncate">{bank.bankName}</span>
                            <span className="px-2 py-0.5 rounded-full text-[10px] font-bold uppercase bg-blue-600 text-white shrink-0">
                              {bank.currency}
                            </span>
                          </div>
                          <p className="text-[11px] opacity-80 truncate">Titular: {bank.holderName}</p>
                          <div className="flex items-center justify-between gap-2 text-xs font-mono">
                            <span className="truncate">N°: <strong>{bank.accountNumber}</strong></span>
                            <button
                              type="button"
                              onClick={() => handleCopyPaymentField(bank.accountNumber)}
                              className="p-1 rounded hover:bg-blue-100 dark:hover:bg-blue-900/40 shrink-0"
                              title="Copiar cuenta"
                            >
                              {copiedPaymentText === bank.accountNumber ? (
                                <Check className="w-3.5 h-3.5 text-emerald-500" />
                              ) : (
                                <Copy className="w-3.5 h-3.5" />
                              )}
                            </button>
                          </div>
                          {bank.cci && (
                            <div className="flex items-center justify-between gap-2 text-[11px] font-mono opacity-85">
                              <span className="truncate">CCI: {bank.cci}</span>
                              <button
                                type="button"
                                onClick={() => handleCopyPaymentField(bank.cci || '')}
                                className="p-1 rounded hover:bg-blue-100 dark:hover:bg-blue-900/40 shrink-0"
                                title="Copiar CCI"
                              >
                                {copiedPaymentText === bank.cci ? (
                                  <Check className="w-3.5 h-3.5 text-emerald-500" />
                                ) : (
                                  <Copy className="w-3.5 h-3.5" />
                                )}
                              </button>
                            </div>
                          )}
                        </div>
                      ))}
                    </div>
                  ) : (
                    <p className="text-xs">No hay cuentas bancarias configuradas aún.</p>
                  )}
                  <div>
                    <label className="text-[11px] font-semibold block mb-1">
                      N° de Operación / Constancia (Opcional):
                    </label>
                    <input
                      type="text"
                      placeholder="Ej: 00293847"
                      value={transferOperationCode}
                      onChange={e => setTransferOperationCode(e.target.value)}
                      className="w-full px-3 py-2 text-xs rounded-xl bg-white dark:bg-neutral-900 border border-blue-200 dark:border-blue-800"
                    />
                  </div>
                </div>
              )}

              {paymentMethod === 'efectivo' && (
                <div className={`p-4 rounded-2xl border space-y-3 ${isLightTheme ? 'bg-emerald-50/60 border-emerald-200 text-emerald-900' : 'bg-emerald-950/30 border-emerald-800 text-emerald-200'}`}>
                  <span className="text-xs font-bold block">¿Con cuánto vas a pagar? (Para que el repartidor lleve tu vuelto):</span>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                    {[
                      { id: 'exact', label: 'Monto exacto' },
                      { id: '50', label: 'Con S/ 50' },
                      { id: '100', label: 'Con S/ 100' },
                      { id: 'custom', label: 'Otro billete' },
                    ].map(opt => (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => setCashBillAmount(opt.id)}
                        className={`py-2 px-3 rounded-xl text-xs font-bold border transition-all whitespace-nowrap shrink-0 ${
                          cashBillAmount === opt.id
                            ? 'bg-emerald-600 text-white border-emerald-600 shadow-sm'
                            : 'bg-white dark:bg-neutral-900 border-zinc-200 dark:border-neutral-700 text-zinc-700 dark:text-neutral-300'
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>

                  {cashBillAmount === 'custom' && (
                    <input
                      type="number"
                      placeholder="Ingresa con cuánto pagarás (ej: 70)"
                      value={cashCustomAmount}
                      onChange={e => setCashCustomAmount(e.target.value)}
                      className="w-full px-3 py-2 text-xs rounded-xl bg-white dark:bg-neutral-900 border border-emerald-300 dark:border-emerald-800"
                    />
                  )}
                </div>
              )}
            </div>

            {/* Step 4: Comprobante y Notas */}
            <div className={`p-5 rounded-3xl border shadow-sm ${isLightTheme ? 'bg-white border-zinc-200' : 'bg-neutral-900 border-neutral-800'}`}>
              <div className="flex items-center gap-2 pb-3 border-b border-zinc-200 dark:border-neutral-800 mb-4">
                <div className="w-7 h-7 rounded-lg bg-rose-500/10 text-rose-600 dark:text-rose-400 flex items-center justify-center font-black text-xs">
                  4
                </div>
                <h3 className="font-black text-sm sm:text-base">Comprobante y Notas</h3>
              </div>

              {/* Comprobante Switcher */}
              <div className="space-y-3 mb-4">
                <label className="text-xs font-bold text-zinc-700 dark:text-zinc-300 block">Tipo de Comprobante</label>
                <div className="grid grid-cols-3 gap-2">
                  {[
                    { id: 'boleta_simple', label: 'Boleta Simple' },
                    { id: 'boleta_dni', label: 'Boleta con DNI' },
                    { id: 'factura_ruc', label: 'Factura con RUC' },
                  ].map(opt => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setInvoiceType(opt.id as any)}
                      className={`py-2 px-2 text-center text-xs font-bold rounded-xl border transition-all whitespace-nowrap shrink-0 ${
                        invoiceType === opt.id
                          ? 'bg-rose-500 text-white border-rose-500 shadow-sm'
                          : isLightTheme
                          ? 'bg-zinc-50 border-zinc-200 text-zinc-600'
                          : 'bg-neutral-950 border-neutral-800 text-neutral-400'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>

                {invoiceType === 'boleta_dni' && (
                  <div className="pt-2 flex items-center gap-2">
                    <input
                      type="text"
                      maxLength={8}
                      placeholder="DNI (8 dígitos)"
                      value={invoiceDocument}
                      onChange={e => setInvoiceDocument(e.target.value)}
                      className={`flex-1 px-3.5 py-2 text-xs font-mono rounded-xl border focus:outline-none focus:ring-2 focus:ring-rose-500/20 ${
                        isLightTheme ? 'bg-zinc-50 border-zinc-200' : 'bg-neutral-950 border-neutral-800'
                      }`}
                    />
                    <button
                      type="button"
                      onClick={handleDniLookup}
                      disabled={isLookingUpDni}
                      className="px-3 py-2 text-xs font-bold rounded-xl bg-zinc-800 text-white hover:bg-zinc-700 whitespace-nowrap shrink-0 disabled:opacity-50"
                    >
                      {isLookingUpDni ? 'Buscando...' : 'Consultar DNI (Factúralo / RENIEC)'}
                    </button>
                  </div>
                )}

                {invoiceType === 'factura_ruc' && (
                  <div className="pt-2 space-y-2">
                    <div className="flex items-center gap-2">
                      <input
                        type="text"
                        maxLength={11}
                        placeholder="RUC (11 dígitos)"
                        value={invoiceDocument}
                        onChange={e => setInvoiceDocument(e.target.value)}
                        className={`flex-1 px-3.5 py-2 text-xs font-mono rounded-xl border focus:outline-none focus:ring-2 focus:ring-rose-500/20 ${
                          isLightTheme ? 'bg-zinc-50 border-zinc-200' : 'bg-neutral-950 border-neutral-800'
                        }`}
                      />
                      <button
                        type="button"
                        onClick={handleRucLookup}
                        disabled={isLookingUpRuc}
                        className="px-3 py-2 text-xs font-bold rounded-xl bg-zinc-800 text-white hover:bg-zinc-700 whitespace-nowrap shrink-0 disabled:opacity-50"
                      >
                        {isLookingUpRuc ? 'Buscando...' : 'Consultar RUC SUNAT'}
                      </button>
                    </div>
                    <input
                      type="text"
                      placeholder="Razón Social (autocompletado por Factúralo / SUNAT)"
                      value={invoiceBusinessName}
                      onChange={e => setInvoiceBusinessName(e.target.value)}
                      className={`w-full px-3.5 py-2 text-xs rounded-xl border focus:outline-none focus:ring-2 focus:ring-rose-500/20 ${
                        isLightTheme ? 'bg-zinc-50 border-zinc-200' : 'bg-neutral-950 border-neutral-800'
                      }`}
                    />
                    <input
                      type="text"
                      placeholder="Dirección Fiscal (autocompletada por Factúralo)"
                      value={invoiceFiscalAddress}
                      onChange={e => setInvoiceFiscalAddress(e.target.value)}
                      className={`w-full px-3.5 py-2 text-xs rounded-xl border focus:outline-none focus:ring-2 focus:ring-rose-500/20 ${
                        isLightTheme ? 'bg-zinc-50 border-zinc-200' : 'bg-neutral-950 border-neutral-800'
                      }`}
                    />
                  </div>
                )}
              </div>

              {/* Order Notes */}
              <div>
                <label className="text-xs font-bold text-zinc-700 dark:text-zinc-300 block mb-1">
                  Instrucciones Especiales para Cocina / Repartidor
                </label>
                <textarea
                  rows={2}
                  placeholder="Ej: Poco orégano, salsa de ajo adicional, tocar timbre 2 veces..."
                  value={orderNotes}
                  onChange={e => setOrderNotes(e.target.value)}
                  className={`w-full px-3.5 py-2.5 text-xs rounded-xl border focus:outline-none focus:ring-2 focus:ring-rose-500/20 ${
                    isLightTheme ? 'bg-zinc-50 border-zinc-200' : 'bg-neutral-950 border-neutral-800'
                  }`}
                />
              </div>
            </div>
          </div>

          {/* Right Column (5 cols): Sticky Order Summary & Big Action Button */}
          <div className="lg:col-span-5 sticky top-24 space-y-4">
            <div className={`p-6 rounded-3xl border shadow-lg ${isLightTheme ? 'bg-white border-zinc-200' : 'bg-neutral-900 border-neutral-800'}`}>
              <div className="flex items-center justify-between pb-4 border-b border-zinc-200 dark:border-neutral-800 mb-4">
                <div className="flex items-center gap-2">
                  <ShoppingBag className="w-5 h-5 text-rose-500" />
                  <h3 className="font-black text-base">Resumen del Pedido</h3>
                </div>
                <span className="text-xs font-bold px-2 py-0.5 rounded-full bg-zinc-100 dark:bg-neutral-800 text-zinc-600 dark:text-neutral-400">
                  {cartItems.reduce((acc, i) => acc + i.quantity, 0)} productos
                </span>
              </div>

              {/* Cart Items List */}
              <div className="space-y-3 max-h-64 overflow-y-auto custom-scrollbar pr-1 mb-4">
                {cartItems.map(item => (
                  <div key={item.itemId} className="flex items-start gap-3 text-xs">
                    {item.productImage ? (
                      <img
                        src={item.productImage}
                        alt={item.productName}
                        className="w-12 h-12 rounded-xl object-cover shrink-0 border border-zinc-200 dark:border-neutral-800"
                      />
                    ) : (
                      <div className="w-12 h-12 rounded-xl bg-zinc-100 dark:bg-neutral-800 flex items-center justify-center text-lg shrink-0">
                        🍕
                      </div>
                    )}
                    <div className="flex-1 min-w-0">
                      <div className="flex items-start justify-between gap-1">
                        <span className="font-bold truncate">{item.productName}</span>
                        <span className="font-black whitespace-nowrap shrink-0">
                          S/ {(item.unitPrice * item.quantity).toFixed(2)}
                        </span>
                      </div>
                      <span className="text-[11px] text-zinc-500 dark:text-neutral-400 block">
                        Cant: {item.quantity} · {item.size?.name || 'Estándar'}
                      </span>
                      {item.halfAndHalf && (
                        <span className="text-[11px] font-bold text-amber-600 dark:text-amber-400 block mt-0.5">
                          🍕 1/2 {item.halfAndHalf.firstHalfName} + 1/2 {item.halfAndHalf.secondHalfName}
                        </span>
                      )}
                      <OrderItemBreakdown
                        subOptions={item.subOptions}
                        extras={item.extras}
                        variant="compact"
                        className="mt-1"
                      />
                      {item.notes && (
                        <div className="mt-1 text-[11px] italic text-zinc-500 dark:text-neutral-400 break-words">📝 {item.notes}</div>
                      )}
                    </div>
                  </div>
                ))}
              </div>

              {/* Available Rewards in Summary */}
              {currentCustomer &&
                pointsConfig.enabled &&
                pointsConfig.status !== 'paused' &&
                (currentCustomer.points || 0) > 0 &&
                rewards.filter((r) => r.isActive && r.pointsCost <= (currentCustomer.points || 0)).length > 0 && (
                  <div className="mb-4 p-3.5 rounded-2xl border border-amber-300 dark:border-amber-700/60 bg-gradient-to-r from-amber-50 to-orange-50 dark:from-amber-950/20 dark:to-orange-950/20 shadow-xs">
                    <div className="flex items-center justify-between gap-2 mb-2">
                      <div className="flex items-center gap-1.5 min-w-0">
                        <Sparkles className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400 shrink-0" />
                        <span className="text-[11px] font-black uppercase text-amber-950 dark:text-amber-200 leading-tight">
                          Premios para Canjear ({currentCustomer.points || 0} pts)
                        </span>
                      </div>
                      {appliedReward && (
                        <button
                          type="button"
                          onClick={() => setAppliedReward(null)}
                          className="text-[11px] font-bold text-rose-600 dark:text-rose-400 hover:underline whitespace-nowrap shrink-0"
                        >
                          Quitar
                        </button>
                      )}
                    </div>
                    <div className="grid grid-cols-1 gap-2">
                      {rewards
                        .filter((r) => r.isActive && r.pointsCost <= (currentCustomer.points || 0))
                        .map((reward) => {
                          const isSelected = appliedReward?.id === reward.id;
                          return (
                            <button
                              key={reward.id}
                              type="button"
                              onClick={() => setAppliedReward(isSelected ? null : reward)}
                              className={`p-2.5 rounded-xl border text-left transition-all flex items-center justify-between gap-2 ${
                                isSelected
                                  ? 'border-amber-500 bg-amber-100/70 dark:bg-amber-900/50 ring-2 ring-amber-500/30'
                                  : 'border-amber-200 dark:border-amber-800/40 bg-white dark:bg-zinc-900 hover:border-amber-400'
                              }`}
                            >
                              <div className="flex items-center gap-2.5 min-w-0">
                                {reward.benefitType === 'free_product' && reward.imageUrl ? (
                                  <img
                                    src={reward.imageUrl}
                                    alt={reward.title}
                                    className="w-9 h-9 rounded-lg object-cover shrink-0 border border-amber-200 dark:border-amber-800/40"
                                  />
                                ) : (
                                  <span className="text-lg shrink-0">{reward.badgeIcon}</span>
                                )}
                                <div className="min-w-0">
                                  <p className="text-xs font-bold text-zinc-900 dark:text-white truncate">
                                    {reward.title}
                                  </p>
                                  <p className="text-[11px] text-amber-700 dark:text-amber-400 font-semibold">
                                    {formatRewardBenefitLabel(reward)} · Cuesta {reward.pointsCost} pts
                                  </p>
                                </div>
                              </div>
                              <span
                                className={`text-[10px] font-black px-2 py-1 rounded-lg uppercase whitespace-nowrap shrink-0 ${
                                  isSelected
                                    ? 'bg-amber-500 text-zinc-950'
                                    : 'bg-zinc-100 dark:bg-zinc-800 text-zinc-600 dark:text-zinc-300'
                                }`}
                              >
                                {isSelected ? 'Aplicado' : 'Canjear'}
                              </span>
                            </button>
                          );
                        })}
                    </div>
                  </div>
                )}

              {/* Coupon Input */}
              <div className="pb-4 border-b border-zinc-200 dark:border-neutral-800 mb-4">
                <div className="flex items-center gap-2">
                  <input
                    type="text"
                    enterKeyHint="done"
                    autoCapitalize="characters"
                    autoCorrect="off"
                    spellCheck={false}
                    placeholder="Código de cupón o descuento"
                    value={couponCodeInput}
                    onChange={e => setCouponCodeInput(e.target.value)}
                    className={`flex-1 px-3 py-2 text-xs rounded-xl border uppercase tracking-wider font-bold focus:outline-none focus:ring-2 focus:ring-rose-500/20 ${
                      isLightTheme ? 'bg-zinc-50 border-zinc-200' : 'bg-neutral-950 border-neutral-800'
                    }`}
                  />
                  <button
                    type="button"
                    onClick={handleApplyCoupon}
                    className="px-3 py-2 text-xs font-bold rounded-xl bg-zinc-800 text-white hover:bg-zinc-700 whitespace-nowrap shrink-0"
                  >
                    Aplicar
                  </button>
                </div>
              </div>

              {/* Breakdown */}
              <div className="space-y-2 text-xs mb-5 tabular-nums">
                <div className="flex justify-between text-zinc-500 dark:text-neutral-400">
                  <span>Subtotal</span>
                  <span>S/ {cartSubtotal.toFixed(2)}</span>
                </div>

                {appliedCoupon && (
                  <div className="flex justify-between text-emerald-600 dark:text-emerald-400 font-bold">
                    <span>Cupón {appliedCoupon.code}</span>
                    <span>- S/ {couponDiscountSoles.toFixed(2)}</span>
                  </div>
                )}
                {appliedReward && (
                  <div className="flex justify-between text-emerald-600 dark:text-emerald-400 font-bold">
                    <span>
                      {appliedReward.benefitType === 'free_product'
                        ? `Premio gratis: ${appliedReward.title}`
                        : appliedReward.benefitType === 'fixed_discount'
                        ? `Crédito a favor: ${appliedReward.title}`
                        : `Premio: ${appliedReward.title}`}
                    </span>
                    <span>
                      {appliedReward.benefitType === 'free_product'
                        ? 'GRATIS'
                        : `- S/ ${rewardDiscountSoles.toFixed(2)}`}
                    </span>
                  </div>
                )}

                {!isTableQrMode && deliveryType === 'delivery' && (
                  <div className="flex justify-between text-zinc-500 dark:text-neutral-400">
                    <span>Costo de Envío</span>
                    <span className="font-bold">
                      {resolvedDeliveryFee === 0 ? 'GRATIS' : `S/ ${resolvedDeliveryFee.toFixed(2)}`}
                    </span>
                  </div>
                )}

                <div className="flex justify-between text-base font-black pt-3 border-t border-zinc-200 dark:border-neutral-800 text-zinc-950 dark:text-white">
                  <span>Total a Pagar</span>
                  <span style={{ color: accentColor }}>
                    S/ {payableTotal.toFixed(2)}
                  </span>
                </div>
              </div>

              {/* Estimated Delivery Time Guaranteed */}
              <div className="p-3 rounded-2xl bg-amber-500/10 border border-amber-500/20 text-amber-700 dark:text-amber-300 text-xs font-bold flex items-center gap-2 mb-4">
                <Clock className="w-4 h-4 shrink-0 text-amber-500" />
                <span>Tiempo estimado: {deliveryType === 'delivery' ? '25 - 40 min' : '15 - 20 min'} · Pizza recién horneada</span>
              </div>

              {/* Big CTA Button (Desktop) */}
              <button
                type="submit"
                disabled={isSubmitting || cartItems.length === 0}
                className="hidden lg:flex w-full py-4 px-6 rounded-2xl text-white font-black text-sm sm:text-base shadow-xl hover:opacity-95 active:scale-[0.98] transition-all items-center justify-between whitespace-nowrap shrink-0 disabled:opacity-50"
                style={{ backgroundColor: accentColor }}
              >
                <span>{isSubmitting ? 'Procesando Pedido...' : 'Confirmar y Pedir Ahora'}</span>
                <span className="font-black tracking-tight tabular-nums">S/ {payableTotal.toFixed(2)} →</span>
              </button>
            </div>
          </div>
        </form>
      </main>

      {/* Fixed Bottom CTA Bar (Responsive Mobile & Tablet only) */}
      <div
        className={`fixed inset-x-0 bottom-0 z-40 lg:hidden px-4 pt-3 pb-[max(0.875rem,env(safe-area-inset-bottom,0px))] border-t backdrop-blur-md ${
          isLightTheme
            ? 'bg-white/95 border-zinc-200 shadow-[0_-10px_30px_rgba(0,0,0,0.08)]'
            : 'bg-neutral-950/95 border-neutral-800 shadow-[0_-10px_30px_rgba(0,0,0,0.6)]'
        }`}
      >
        <button
          type="submit"
          form="store-checkout-form"
          disabled={isSubmitting || cartItems.length === 0}
          className="w-full py-3.5 px-5 rounded-2xl text-white font-black text-sm shadow-xl hover:opacity-95 active:scale-[0.98] transition-all flex items-center justify-between whitespace-nowrap shrink-0 disabled:opacity-50"
          style={{ backgroundColor: accentColor }}
        >
          <span>{isSubmitting ? 'Procesando Pedido...' : 'Confirmar y Pedir Ahora'}</span>
          <span className="font-black tracking-tight tabular-nums">S/ {payableTotal.toFixed(2)} →</span>
        </button>
      </div>

      {/* Quick Customer Authentication Dialog */}
      <dialog
        ref={authDialogRef}
        onClose={() => {
          if (authDialogRef.current) authDialogRef.current.returnValue = '';
          setIsAuthModalOpen(false);
        }}
        className="max-w-md w-full"
      >
        {isAuthModalOpen && (
          <div className="saas-card !rounded-3xl p-6 space-y-5 shadow-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900">
            <div className="flex items-start justify-between gap-3 border-b border-zinc-100 dark:border-zinc-800 pb-3">
              <div>
                <span className="text-[10px] font-black uppercase tracking-wider text-rose-600 dark:text-rose-400">
                  GASTROERP • ACCESO OBLIGATORIO
                </span>
                <h3 className="text-lg font-black text-zinc-950 dark:text-white mt-0.5">
                  {authModalTab === 'signup' ? 'Crea tu cuenta de cliente' : 'Inicia sesión'}
                </h3>
                <p className="text-xs text-zinc-500">
                  {authModalTab === 'signup'
                    ? 'Regístrate para despachar tu pedido y acumular puntos.'
                    : 'Ingresa tus datos para continuar con tu orden.'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setIsAuthModalOpen(false)}
                className="p-1.5 rounded-xl text-zinc-400 hover:text-zinc-900 dark:hover:text-white hover:bg-zinc-100 dark:hover:bg-zinc-800"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {/* Subtabs switcher */}
            <div className="grid grid-cols-2 p-1 rounded-xl bg-zinc-100 dark:bg-zinc-800/80">
              <button
                type="button"
                onClick={() => setAuthModalTab('signup')}
                className={`py-1.5 text-xs font-bold rounded-lg transition-all ${
                  authModalTab === 'signup'
                    ? 'bg-white dark:bg-zinc-700 text-zinc-950 dark:text-white shadow-sm'
                    : 'text-zinc-500 dark:text-zinc-400 hover:text-zinc-900'
                }`}
              >
                Crear Cuenta
              </button>
              <button
                type="button"
                onClick={() => setAuthModalTab('login')}
                className={`py-1.5 text-xs font-bold rounded-lg transition-all ${
                  authModalTab === 'login'
                    ? 'bg-white dark:bg-zinc-700 text-zinc-950 dark:text-white shadow-sm'
                    : 'text-zinc-500 dark:text-zinc-400 hover:text-zinc-900'
                }`}
              >
                Ya tengo cuenta
              </button>
            </div>

            <form onSubmit={handleQuickAuthSubmit} className="space-y-3.5">
              {authModalTab === 'signup' && (
                <>
                  <div>
                    <label className="block text-[11px] font-bold text-zinc-700 dark:text-zinc-300 mb-1">
                      Nombres y Apellidos *
                    </label>
                    <div className="relative">
                      <User className="w-4 h-4 absolute left-3 top-3 text-zinc-400" />
                      <input
                        type="text"
                        autoComplete="name"
                        enterKeyHint="next"
                        required
                        value={authName}
                        onChange={e => setAuthName(e.target.value)}
                        placeholder="Ej. Juan Pérez"
                        className="w-full pl-9 pr-3 py-2 text-xs rounded-xl saas-input font-medium"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-2.5">
                    <div>
                      <label className="block text-[11px] font-bold text-zinc-700 dark:text-zinc-300 mb-1">
                        Teléfono / WhatsApp *
                      </label>
                      <div className="relative">
                        <Phone className="w-4 h-4 absolute left-3 top-3 text-zinc-400" />
                        <input
                          type="tel"
                          inputMode="tel"
                          autoComplete="tel"
                          enterKeyHint="next"
                          required
                          value={authPhone}
                          onChange={e => setAuthPhone(e.target.value)}
                          placeholder="987 654 321"
                          className="w-full pl-9 pr-3 py-2 text-xs rounded-xl saas-input font-mono"
                        />
                      </div>
                    </div>

                    <div>
                      <label className="block text-[11px] font-bold text-zinc-700 dark:text-zinc-300 mb-1">
                        DNI (Opcional)
                      </label>
                      <input
                        type="text"
                        inputMode="numeric"
                        enterKeyHint="next"
                        maxLength={8}
                        value={authDni}
                        onChange={e => setAuthDni(e.target.value)}
                        placeholder="8 dígitos"
                        className="w-full px-3 py-2 text-xs rounded-xl saas-input font-mono"
                      />
                    </div>
                  </div>
                  <WhatsAppPhoneOtpField
                    phone={authPhone}
                    branchId={activeTenant.id}
                    brandName={companyInfo.commercialName || companyInfo.legalName}
                    isLightTheme={true}
                    accentColor={accentColor}
                    onStateChange={setCheckoutOtpState}
                  />
                </>
              )}

              <div>
                <label className="block text-[11px] font-bold text-zinc-700 dark:text-zinc-300 mb-1">
                  Correo Electrónico {authModalTab === 'login' && 'o Teléfono'} *
                </label>
                <div className="relative">
                  <Mail className="w-4 h-4 absolute left-3 top-3 text-zinc-400" />
                  <input
                    type={authModalTab === 'signup' ? 'email' : 'text'}
                    inputMode={authModalTab === 'signup' ? 'email' : undefined}
                    autoComplete={authModalTab === 'signup' ? 'email' : 'username'}
                    autoCapitalize="none"
                    autoCorrect="off"
                    enterKeyHint="next"
                    required
                    value={authEmail}
                    onChange={e => setAuthEmail(e.target.value)}
                    placeholder="tu-correo@ejemplo.com"
                    className="w-full pl-9 pr-3 py-2 text-xs rounded-xl saas-input"
                  />
                </div>
              </div>

              <div>
                <label className="block text-[11px] font-bold text-zinc-700 dark:text-zinc-300 mb-1">
                  Contraseña *
                </label>
                <div className="relative">
                  <Lock className="w-4 h-4 absolute left-3 top-3 text-zinc-400" />
                  <input
                    type={showAuthPwd ? 'text' : 'password'}
                    autoComplete={authModalTab === 'signup' ? 'new-password' : 'current-password'}
                    enterKeyHint="done"
                    required
                    value={authPassword}
                    onChange={e => setAuthPassword(e.target.value)}
                    placeholder="Mínimo 4 caracteres"
                    className="w-full pl-9 pr-10 py-2 text-xs rounded-xl saas-input font-mono"
                  />
                  <button
                    type="button"
                    onClick={() => setShowAuthPwd(!showAuthPwd)}
                    className="absolute right-3 top-2.5 text-zinc-400 hover:text-zinc-700 dark:hover:text-zinc-200"
                  >
                    {showAuthPwd ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
              </div>

              <div className="pt-2">
                <button
                  type="submit"
                  disabled={
                    isSubmittingAuth ||
                    (authModalTab === 'signup' && checkoutOtpState.otpRequired && !checkoutOtpState.verified)
                  }
                  className="w-full py-3 px-4 rounded-xl text-white font-black text-xs sm:text-sm shadow-md transition-all whitespace-nowrap shrink-0 hover:opacity-95 disabled:opacity-45 disabled:cursor-not-allowed"
                  style={{ backgroundColor: accentColor }}
                >
                  {isSubmittingAuth
                    ? 'Procesando...'
                    : authModalTab === 'signup'
                    ? checkoutOtpState.otpRequired && !checkoutOtpState.verified
                      ? 'Verifica tu WhatsApp (OTP)'
                      : 'Crear Cuenta y Continuar Pedido'
                    : 'Ingresar y Continuar Pedido'}
                </button>
              </div>
            </form>
          </div>
        )}
      </dialog>
    </div>
  );
};
