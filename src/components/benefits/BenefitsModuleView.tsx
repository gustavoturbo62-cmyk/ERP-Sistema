import React, { useMemo, useState } from 'react';
import {
  Gift,
  Ticket,
  Award,
  Users,
  Gamepad2,
  Plus,
  Edit2,
  Trash2,
  CheckCircle2,
  PauseCircle,
  Sparkles,
  Check,
  X,
  Star,
  History,
  Sliders,
  Image as ImageIcon,
  Flame,
  Crown,
  Upload,
  Search,
  Pizza,
  Palette,
  Wallet,
  Loader2,
  Minus,
  ChevronDown,
} from 'lucide-react';
import { useBenefits, formatRewardBenefitLabel } from '../../context/BenefitsContext';
import { useStoreCustomer } from '../../context/StoreCustomerContext';
import { useOrderCatalog } from '../../context/OrderCatalogContext';
import { useSettings } from '../../context/SettingsContext';
import {
  PromoCoupon,
  PointReward,
  CouponDiscountType,
  RewardBenefitType,
  LoyaltyCardStyle,
  LoyaltyStampStyle,
} from '../../types/benefits';
import { GamesSettingsTab } from './GamesSettingsTab';
import { CARD_STYLE_PRESETS, LoyaltyCardView } from './LoyaltyCardView';
import { GoogleWalletConfigCard } from './GoogleWalletConfigCard';

type BenefitsTab = 'coupons' | 'points_card' | 'google_wallet' | 'customers_points' | 'games';

export const BenefitsModuleView: React.FC = () => {
  const {
    coupons,
    pointsConfig,
    rewards,
    redemptionHistory,
    saveCoupon,
    toggleCouponActive,
    deleteCoupon,
    updatePointsConfig,
    saveReward,
    toggleRewardActive,
    deleteReward,
  } = useBenefits();
  const { allCustomerAccounts, adjustAccountPointsById } = useStoreCustomer();
  const { customers, orders, products, adjustCustomerPoints, upsertCustomer, deleteCustomer } = useOrderCatalog();
  const { activeTenant, branchScope, companyInfo, updateCompanyInfo, dispatchToast, openNoticeModal } = useSettings();

  const [activeTab, setActiveTab] = useState<BenefitsTab>('coupons');
  const [customerSearch, setCustomerSearch] = useState('');
  const [debouncedCustomerSearch, setDebouncedCustomerSearch] = useState('');
  const [isSearchingCustomers, setIsSearchingCustomers] = useState(false);
  const [selectedCustomerKeys, setSelectedCustomerKeys] = useState<string[]>([]);
  const [bulkPointsAmount, setBulkPointsAmount] = useState(1);
  const [editingPointCustomer, setEditingPointCustomer] = useState<{
    key: string;
    storeAccountId?: string;
    crmCustomerId?: string;
    fullName: string;
    phone: string;
    email: string;
    dni: string;
    points: number;
  } | null>(null);
  const [previewPoints, setPreviewPoints] = useState(5);
  const [openCardSections, setOpenCardSections] = useState<Record<string, boolean>>({
    rules: true,
    icon: false,
    style: false,
    bg: false,
    meta: false,
    rewards: true,
  });
  const toggleCardSection = (id: string) =>
    setOpenCardSections(prev => ({ ...prev, [id]: !prev[id] }));

  React.useEffect(() => {
    setIsSearchingCustomers(true);
    const timer = window.setTimeout(() => {
      setDebouncedCustomerSearch(customerSearch.trim().toLowerCase());
      setIsSearchingCustomers(false);
    }, 180);
    return () => window.clearTimeout(timer);
  }, [customerSearch]);

  const unifiedPointCustomers = useMemo(() => {
    type UnifiedPointCard = {
      key: string;
      storeAccountId?: string;
      crmCustomer?: (typeof customers)[number];
      fullName: string;
      phone: string;
      email: string;
      dni?: string;
      points: number;
      ordersCount: number;
      source: 'store' | 'crm';
    };

    const list: UnifiedPointCard[] = [];
    const matchedCrmIds = new Set<string>();
    const matchedEmails = new Set<string>();
    const matchedPhones = new Set<string>();
    const matchedDnis = new Set<string>();

    const normPhone = (p?: string) => (p || '').replace(/\D/g, '').slice(-9);
    const branchCustomers =
      branchScope === 'consolidated'
        ? customers
        : customers.filter(c => !c.tenantId || c.tenantId === activeTenant.id);

    for (const acc of allCustomerAccounts) {
      const emailClean = (acc.email || '').trim().toLowerCase();
      const phoneDigits = normPhone(acc.phone);
      const dniClean = (acc.dni || '').replace(/\D/g, '');

      const crmMatch = customers.find(
        c =>
          (acc.crmCustomerId && c.id === acc.crmCustomerId) ||
          (emailClean && c.email?.trim().toLowerCase() === emailClean) ||
          (phoneDigits.length >= 7 && normPhone(c.whatsapp) === phoneDigits) ||
          (dniClean.length >= 8 && c.dni === dniClean)
      );

      if (
        branchScope !== 'consolidated' &&
        crmMatch?.tenantId &&
        crmMatch.tenantId !== activeTenant.id
      ) {
        continue;
      }

      if (crmMatch) matchedCrmIds.add(crmMatch.id);
      if (emailClean) matchedEmails.add(emailClean);
      if (phoneDigits.length >= 7) matchedPhones.add(phoneDigits);
      if (dniClean.length >= 8) matchedDnis.add(dniClean);

      const ordersCount = orders.filter(
        o =>
          acc.orderIds.includes(o.id) ||
          (crmMatch && o.customerId === crmMatch.id) ||
          (emailClean && o.customerEmail?.trim().toLowerCase() === emailClean) ||
          (phoneDigits.length >= 7 && normPhone(o.customerPhone) === phoneDigits)
      ).length;

      const resolvedPoints =
        crmMatch &&
        typeof crmMatch.loyaltyPoints === 'number' &&
        new Date(crmMatch.updatedAt || 0).getTime() >= new Date(acc.updatedAt || 0).getTime()
          ? crmMatch.loyaltyPoints
          : acc.points ?? crmMatch?.loyaltyPoints ?? 0;

      list.push({
        key: `acc-${acc.id}`,
        storeAccountId: acc.id,
        crmCustomer: crmMatch,
        fullName: acc.fullName,
        phone: acc.phone || crmMatch?.whatsapp || 'Sin teléfono',
        email: acc.email || crmMatch?.email || 'Sin correo',
        dni: acc.dni || crmMatch?.dni,
        points: resolvedPoints,
        ordersCount,
        source: 'store',
      });
    }

    for (const c of branchCustomers) {
      if (matchedCrmIds.has(c.id)) continue;
      const emailClean = (c.email || '').trim().toLowerCase();
      const phoneDigits = normPhone(c.whatsapp);
      const dniClean = (c.dni || '').replace(/\D/g, '');

      if (emailClean && matchedEmails.has(emailClean)) continue;
      if (phoneDigits.length >= 7 && matchedPhones.has(phoneDigits)) continue;
      if (dniClean.length >= 8 && matchedDnis.has(dniClean)) continue;

      const ordersCount = orders.filter(
        o =>
          o.customerId === c.id ||
          (emailClean && o.customerEmail?.trim().toLowerCase() === emailClean) ||
          (phoneDigits.length >= 7 && normPhone(o.customerPhone) === phoneDigits) ||
          (dniClean.length >= 8 && o.customerDni === dniClean)
      ).length;

      list.push({
        key: `crm-${c.id}`,
        crmCustomer: c,
        fullName: c.fullName || 'Cliente sin nombre',
        phone: c.whatsapp || 'Sin teléfono',
        email: c.email || 'Sin correo',
        dni: c.dni,
        points: c.loyaltyPoints || 0,
        ordersCount,
        source: 'crm',
      });
    }

    return list;
  }, [allCustomerAccounts, customers, orders, branchScope, activeTenant.id]);

  const filteredPointCustomers = useMemo(() => {
    const q = debouncedCustomerSearch;
    if (!q) return unifiedPointCustomers;
    return unifiedPointCustomers.filter(
      item =>
        item.fullName.toLowerCase().includes(q) ||
        item.phone.toLowerCase().includes(q) ||
        item.email.toLowerCase().includes(q) ||
        (item.dni && item.dni.toLowerCase().includes(q))
    );
  }, [unifiedPointCustomers, debouncedCustomerSearch]);

  const selectedCustomers = useMemo(
    () => unifiedPointCustomers.filter(c => selectedCustomerKeys.includes(c.key)),
    [unifiedPointCustomers, selectedCustomerKeys]
  );

  const allVisibleSelected =
    filteredPointCustomers.length > 0 &&
    filteredPointCustomers.every(c => selectedCustomerKeys.includes(c.key));

  const toggleSelectAllVisible = () => {
    if (allVisibleSelected) {
      const visibleSet = new Set(filteredPointCustomers.map(c => c.key));
      setSelectedCustomerKeys(prev => prev.filter(k => !visibleSet.has(k)));
    } else {
      const merged = new Set([...selectedCustomerKeys, ...filteredPointCustomers.map(c => c.key)]);
      setSelectedCustomerKeys(Array.from(merged));
    }
  };

  const toggleSelectCustomer = (key: string) => {
    setSelectedCustomerKeys(prev =>
      prev.includes(key) ? prev.filter(k => k !== key) : [...prev, key]
    );
  };

  const handleAdjustCustomerPoints = (
    item: (typeof unifiedPointCustomers)[number],
    delta: number,
    reason: string
  ) => {
    if (delta < 0 && item.points <= 0) return;

    if (item.storeAccountId) {
      adjustAccountPointsById(item.storeAccountId, delta, reason);
    } else if (item.crmCustomer) {
      adjustCustomerPoints(item.crmCustomer.id, delta);
    }

    dispatchToast(
      delta > 0 ? 'Puntos Agregados' : 'Puntos Descontados',
      `${delta > 0 ? `+${delta}` : `${delta}`} ${Math.abs(delta) === 1 ? 'punto' : 'puntos'} para ${item.fullName}.`,
      delta > 0 ? 'success' : 'info'
    );
  };

  const handleBulkAdjustPoints = (sign: 1 | -1) => {
    const qty = Math.max(1, Math.round(Number(bulkPointsAmount) || 1));
    if (selectedCustomers.length === 0) return;
    const delta = qty * sign;
    const reason = sign > 0 ? `Bono masivo (+${qty} pts) desde Beneficios` : `Ajuste masivo (-${qty} pts) desde Beneficios`;
    selectedCustomers.forEach(item => {
      if (item.storeAccountId) {
        adjustAccountPointsById(item.storeAccountId, delta, reason);
      } else if (item.crmCustomer) {
        adjustCustomerPoints(item.crmCustomer.id, delta);
      }
    });
    dispatchToast(
      sign > 0 ? 'Puntos Agregados' : 'Puntos Descontados',
      `Se aplicó ${sign > 0 ? '+' : '-'}${qty} ${qty === 1 ? 'punto' : 'puntos'} a ${selectedCustomers.length} ${selectedCustomers.length === 1 ? 'cliente' : 'clientes'}.`,
      sign > 0 ? 'success' : 'info'
    );
  };

  const openEditPointCustomer = (item: (typeof unifiedPointCustomers)[number]) => {
    setEditingPointCustomer({
      key: item.key,
      storeAccountId: item.storeAccountId,
      crmCustomerId: item.crmCustomer?.id,
      fullName: item.fullName === 'Cliente sin nombre' ? '' : item.fullName,
      phone: item.phone === 'Sin teléfono' ? '' : item.phone,
      email: item.email === 'Sin correo' ? '' : item.email,
      dni: item.dni || '',
      points: item.points,
    });
  };

  const handleSaveEditPointCustomer = (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingPointCustomer) return;
    const target = unifiedPointCustomers.find(c => c.key === editingPointCustomer.key);
    if (!target) {
      setEditingPointCustomer(null);
      return;
    }

    const cleanName = editingPointCustomer.fullName.trim() || 'Cliente';
    const cleanPhone = editingPointCustomer.phone.trim();
    const cleanEmail = editingPointCustomer.email.trim();
    const cleanDni = editingPointCustomer.dni.replace(/\D/g, '').slice(0, 12);
    const nextPoints = Math.max(0, Math.round(Number(editingPointCustomer.points) || 0));
    const delta = nextPoints - target.points;

    if (editingPointCustomer.crmCustomerId || cleanPhone || cleanEmail) {
      upsertCustomer(
        {
          id: editingPointCustomer.crmCustomerId,
          fullName: cleanName,
          whatsapp: cleanPhone || target.phone,
          email: cleanEmail,
          dni: cleanDni,
          address: target.crmCustomer?.address || '',
          reference: target.crmCustomer?.reference || '',
          tenantId: target.crmCustomer?.tenantId || activeTenant.id,
        },
        true
      );
    }

    if (delta !== 0) {
      if (target.storeAccountId) {
        adjustAccountPointsById(target.storeAccountId, delta, 'Edición manual de puntos en Beneficios');
      } else if (target.crmCustomer) {
        adjustCustomerPoints(target.crmCustomer.id, delta);
      }
    }

    setEditingPointCustomer(null);
    dispatchToast('Cliente Actualizado', `Se guardaron los cambios de ${cleanName}.`, 'success');
  };

  const handleBulkDeleteCustomers = () => {
    if (selectedCustomers.length === 0) return;
    const crmTargets = selectedCustomers.filter(c => c.crmCustomer?.id);
    const count = selectedCustomers.length;

    if (crmTargets.length === 0) {
      openNoticeModal({
        title: 'Baja gestionada desde CRM',
        message: 'Las cuentas seleccionadas solo existen en Tienda Virtual. Vincúlalas o gestiona su baja desde el módulo de Clientes CRM.',
        tone: 'info',
        confirmLabel: 'Entendido',
      });
      return;
    }

    openNoticeModal({
      title: count === 1 ? '¿Eliminar cliente seleccionado?' : `¿Eliminar ${count} clientes seleccionados?`,
      message:
        count === 1
          ? `Se eliminará "${selectedCustomers[0].fullName}" del CRM y su historial asociado.`
          : `Se eliminarán ${crmTargets.length} registros de CRM seleccionados junto con su historial.`,
      tone: 'danger',
      confirmLabel: 'Eliminar',
      cancelLabel: 'Cancelar',
      onConfirm: () => {
        crmTargets.forEach(item => {
          if (item.crmCustomer?.id) {
            deleteCustomer(item.crmCustomer.id);
          }
        });
        setSelectedCustomerKeys([]);
        dispatchToast(
          'Clientes Eliminados',
          `Se eliminaron ${crmTargets.length} ${crmTargets.length === 1 ? 'cliente' : 'clientes'} correctamente.`,
          'info'
        );
      },
    });
  };

  // Coupon Modal State
  const [isCouponModalOpen, setIsCouponModalOpen] = useState(false);
  const [editingCouponId, setEditingCouponId] = useState<string | undefined>(undefined);
  const [cpnCode, setCpnCode] = useState('');
  const [cpnTitle, setCpnTitle] = useState('');
  const [cpnDesc, setCpnDesc] = useState('');
  const [cpnType, setCpnType] = useState<CouponDiscountType>('percentage');
  const [cpnValue, setCpnValue] = useState(15);
  const [cpnMinOrder, setCpnMinOrder] = useState(40);
  const [cpnMaxDiscount, setCpnMaxDiscount] = useState<string>('30');
  const [cpnUsageLimit, setCpnUsageLimit] = useState<string>('');

  // Reward Modal State
  const [isRewardModalOpen, setIsRewardModalOpen] = useState(false);
  const [editingRewardId, setEditingRewardId] = useState<string | undefined>(undefined);
  const [rewTitle, setRewTitle] = useState('');
  const [rewDesc, setRewDesc] = useState('');
  const [rewPointsCost, setRewPointsCost] = useState(5);
  const [rewType, setRewType] = useState<RewardBenefitType>('free_product');
  const [rewValue, setRewValue] = useState(24.9);
  const [rewLinkedProductId, setRewLinkedProductId] = useState('');
  const [rewIcon, setRewIcon] = useState('🍕');
  const [rewImageUrl, setRewImageUrl] = useState('');
  const [rewProductQuery, setRewProductQuery] = useState('');
  const [debouncedRewProductQuery, setDebouncedRewProductQuery] = useState('');
  const [isSearchingRewProducts, setIsSearchingRewProducts] = useState(false);

  React.useEffect(() => {
    if (!rewProductQuery.trim()) {
      setDebouncedRewProductQuery('');
      setIsSearchingRewProducts(false);
      return;
    }
    setIsSearchingRewProducts(true);
    const timer = window.setTimeout(() => {
      setDebouncedRewProductQuery(rewProductQuery.trim().toLowerCase());
      setIsSearchingRewProducts(false);
    }, 180);
    return () => window.clearTimeout(timer);
  }, [rewProductQuery]);

  const openCreateCoupon = () => {
    setEditingCouponId(undefined);
    setCpnCode('');
    setCpnTitle('');
    setCpnDesc('');
    setCpnType('percentage');
    setCpnValue(15);
    setCpnMinOrder(40);
    setCpnMaxDiscount('30');
    setCpnUsageLimit('');
    setIsCouponModalOpen(true);
  };

  const openEditCoupon = (c: PromoCoupon) => {
    setEditingCouponId(c.id);
    setCpnCode(c.code);
    setCpnTitle(c.title);
    setCpnDesc(c.description);
    setCpnType(c.discountType);
    setCpnValue(c.discountValue);
    setCpnMinOrder(c.minOrderAmount);
    setCpnMaxDiscount(c.maxDiscountAmount ? String(c.maxDiscountAmount) : '');
    setCpnUsageLimit(c.usageLimit ? String(c.usageLimit) : '');
    setIsCouponModalOpen(true);
  };

  const handleSaveCouponForm = (e: React.FormEvent) => {
    e.preventDefault();
    if (!cpnCode.trim() || !cpnTitle.trim() || cpnValue <= 0) {
      dispatchToast('Campos Incompletos', 'Ingresa un código, título y valor de descuento válido.', 'warning');
      return;
    }
    saveCoupon({
      id: editingCouponId,
      code: cpnCode,
      title: cpnTitle.trim(),
      description: cpnDesc.trim() || 'Promoción exclusiva Tienda Virtual Gastro',
      discountType: cpnType,
      discountValue: Number(cpnValue),
      minOrderAmount: Math.max(0, Number(cpnMinOrder)),
      maxDiscountAmount: cpnMaxDiscount ? Number(cpnMaxDiscount) : undefined,
      usageLimit: cpnUsageLimit ? Number(cpnUsageLimit) : undefined,
      isActive: true,
    });
    setIsCouponModalOpen(false);
    dispatchToast(
      editingCouponId ? 'Cupón Actualizado' : 'Cupón Creado',
      `El código ${cpnCode.toUpperCase()} ya está disponible para la tienda virtual.`,
      'success'
    );
  };

  const handleConfirmDeleteCoupon = (c: PromoCoupon) => {
    openNoticeModal({
      title: `¿Eliminar cupón ${c.code}?`,
      message: `Se retirará permanentemente "${c.title}" del gestor de beneficios.`,
      tone: 'danger',
      confirmLabel: 'Eliminar Cupón',
      cancelLabel: 'Cancelar',
      onConfirm: () => {
        deleteCoupon(c.id);
        dispatchToast('Cupón Eliminado', `Se eliminó el código ${c.code}.`, 'info');
      },
    });
  };

  const openCreateReward = () => {
    setEditingRewardId(undefined);
    setRewTitle('');
    setRewDesc('');
    setRewPointsCost(4);
    setRewType('free_product');
    setRewValue(0);
    setRewLinkedProductId('');
    setRewIcon('🍕');
    setRewImageUrl('');
    setRewProductQuery('');
    setIsRewardModalOpen(true);
  };

  const openEditReward = (r: PointReward) => {
    setEditingRewardId(r.id);
    setRewTitle(r.title);
    setRewDesc(r.description);
    setRewPointsCost(r.pointsCost);
    setRewType(r.benefitType);
    setRewValue(r.discountValue);
    setRewLinkedProductId(r.linkedProductId || '');
    setRewIcon(r.badgeIcon);
    setRewImageUrl(r.imageUrl || '');
    setRewProductQuery('');
    setIsRewardModalOpen(true);
  };

  const handleSaveRewardForm = (e: React.FormEvent) => {
    e.preventDefault();
    if (!rewTitle.trim() || rewPointsCost < 1 || (rewType !== 'free_product' && rewValue <= 0)) {
      dispatchToast('Datos Inválidos', 'Revisa el nombre, puntos requeridos y valor del premio.', 'warning');
      return;
    }
    const linkedProd =
      rewType === 'free_product' && rewLinkedProductId
        ? products.find(p => p.id === rewLinkedProductId)
        : undefined;
    const resolvedImageUrl =
      rewType === 'free_product' ? (rewImageUrl.trim() || linkedProd?.imageUrl || undefined) : undefined;
    saveReward({
      id: editingRewardId,
      title: rewTitle.trim(),
      description: rewDesc.trim() || `Canjeable con ${rewPointsCost} puntos acumulados.`,
      pointsCost: Math.max(1, Math.round(rewPointsCost)),
      benefitType: rewType,
      discountValue: rewType === 'free_product' ? Math.max(0, Number(rewValue || 0)) : Number(rewValue),
      linkedProductId: rewType === 'free_product' && rewLinkedProductId ? rewLinkedProductId : undefined,
      badgeIcon: rewIcon || '🎁',
      imageUrl: resolvedImageUrl,
      isActive: true,
    });
    setIsRewardModalOpen(false);
    dispatchToast(
      editingRewardId ? 'Premio Actualizado' : 'Premio Creado',
      `"${rewTitle}" ahora forma parte del catálogo de puntos.`,
      'success'
    );
  };

  const handleConfirmDeleteReward = (r: PointReward) => {
    openNoticeModal({
      title: '¿Retirar premio del programa?',
      message: `El premio "${r.title}" (${r.pointsCost} pts) ya no aparecerá para canje.`,
      tone: 'danger',
      confirmLabel: 'Eliminar Premio',
      cancelLabel: 'Cancelar',
      onConfirm: () => {
        deleteReward(r.id);
        dispatchToast('Premio Eliminado', `Se retiró "${r.title}" del programa de puntos.`, 'info');
      },
    });
  };

  return (
    <div className="space-y-5">
      {/* Navegación Material Design 3 (sin título ni descripción del módulo) */}
      <div className="bg-zinc-100/90 dark:bg-zinc-900/90 border border-zinc-200/80 dark:border-zinc-800 rounded-full p-1.5 overflow-x-auto no-scrollbar">
        <div className="flex items-center gap-1 min-w-max">
          {[
            { id: 'coupons' as const, label: 'Cupones', icon: Ticket, count: coupons.length },
            { id: 'points_card' as const, label: 'Tarjetas & Premios', icon: Award, count: rewards.length },
            {
              id: 'google_wallet' as const,
              label: 'Google Wallet',
              icon: Wallet,
              badge: pointsConfig.googleWallet?.enabled ? 'Activo' : undefined,
            },
            { id: 'customers_points' as const, label: 'Puntos de Clientes', icon: Users, count: unifiedPointCustomers.length },
            { id: 'games' as const, label: 'Juegos', icon: Gamepad2 },
          ].map(t => {
            const Icon = t.icon;
            const active = activeTab === t.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => setActiveTab(t.id)}
                className={`inline-flex items-center gap-2 px-4 py-2.5 rounded-full text-xs font-bold transition-all whitespace-nowrap shrink-0 ${
                  active
                    ? 'bg-amber-500 text-zinc-950 shadow-sm'
                    : 'text-zinc-600 dark:text-zinc-400 hover:bg-white/70 dark:hover:bg-zinc-800/70 hover:text-zinc-950 dark:hover:text-white'
                }`}
              >
                <Icon className="w-4 h-4" />
                <span>{t.label}</span>
                {typeof t.count === 'number' && (
                  <span
                    className={`px-2 py-0.5 rounded-full text-[10px] font-black tabular-nums ${
                      active ? 'bg-zinc-950/15 text-zinc-950' : 'bg-zinc-200/80 dark:bg-zinc-800 text-zinc-600 dark:text-zinc-400'
                    }`}
                  >
                    {t.count}
                  </span>
                )}
                {t.badge && (
                  <span
                    className={`px-2 py-0.5 rounded-full text-[10px] font-black ${
                      active ? 'bg-zinc-950/15 text-zinc-950' : 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                    }`}
                  >
                    {t.badge}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </div>

      {/* TAB 1: CUPONES PROMOCIONALES */}
      {activeTab === 'coupons' && (
        <div className="space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-white dark:bg-zinc-900 border border-zinc-200/80 dark:border-zinc-800 rounded-3xl p-5 shadow-sm">
            <div>
              <h2 className="text-base font-bold text-zinc-950 dark:text-white">Cupones de descuento</h2>
              <p className="text-xs text-zinc-500 dark:text-zinc-400">
                Los códigos activos pueden aplicarse en el carrito y checkout.
              </p>
            </div>
            <button
              type="button"
              onClick={openCreateCoupon}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-full bg-amber-500 hover:bg-amber-400 text-zinc-950 text-xs font-bold transition-colors whitespace-nowrap shrink-0 shadow-sm"
            >
              <Plus className="w-4 h-4" />
              <span>Nuevo cupón</span>
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
            {coupons.map(c => (
              <div
                key={c.id}
                className={`rounded-3xl border p-5 bg-white dark:bg-zinc-900 flex flex-col justify-between gap-4 transition-all shadow-sm ${
                  c.isActive
                    ? 'border-zinc-200/80 dark:border-zinc-800 hover:border-amber-500/40'
                    : 'border-zinc-200/60 dark:border-zinc-800/60 opacity-65'
                }`}
              >
                <div className="space-y-3">
                  <div className="flex items-start justify-between gap-2">
                    <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg bg-amber-500/15 text-amber-600 dark:text-amber-400 font-mono text-sm font-black tracking-wider border border-amber-500/30">
                      <Ticket className="w-3.5 h-3.5" />
                      {c.code}
                    </span>
                    <span
                      className={`px-2.5 py-0.5 rounded-full text-[11px] font-bold ${
                        c.isActive
                          ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400'
                          : 'bg-zinc-200 dark:bg-zinc-800 text-zinc-500'
                      }`}
                    >
                      {c.isActive ? 'Activo' : 'Pausado'}
                    </span>
                  </div>

                  <div>
                    <h3 className="text-base font-black text-zinc-950 dark:text-white">{c.title}</h3>
                    <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5">{c.description}</p>
                  </div>

                  <div className="grid grid-cols-3 gap-2 pt-2 border-t border-zinc-100 dark:border-zinc-800/80 text-center">
                    <div className="p-2 rounded-xl bg-zinc-50 dark:bg-zinc-950/60">
                      <div className="text-[10px] uppercase font-bold text-zinc-400">Beneficio</div>
                      <div className="text-sm font-black text-zinc-900 dark:text-white">
                        {c.discountType === 'percentage' ? `${c.discountValue}%` : `S/ ${c.discountValue.toFixed(2)}`}
                      </div>
                    </div>
                    <div className="p-2 rounded-xl bg-zinc-50 dark:bg-zinc-950/60">
                      <div className="text-[10px] uppercase font-bold text-zinc-400">Mínimo</div>
                      <div className="text-sm font-black text-zinc-900 dark:text-white">
                        S/ {c.minOrderAmount.toFixed(0)}
                      </div>
                    </div>
                    <div className="p-2 rounded-xl bg-zinc-50 dark:bg-zinc-950/60">
                      <div className="text-[10px] uppercase font-bold text-zinc-400">Usos</div>
                      <div className="text-sm font-black text-zinc-900 dark:text-white">
                        {c.usedCount}
                        {c.usageLimit ? `/${c.usageLimit}` : ''}
                      </div>
                    </div>
                  </div>
                </div>

                <div className="flex items-center justify-between gap-2 pt-2 border-t border-zinc-100 dark:border-zinc-800">
                  <button
                    type="button"
                    onClick={() => toggleCouponActive(c.id)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold bg-zinc-100 dark:bg-zinc-800 text-zinc-700 dark:text-zinc-300 hover:bg-zinc-200 dark:hover:bg-zinc-700 whitespace-nowrap shrink-0"
                  >
                    {c.isActive ? <PauseCircle className="w-3.5 h-3.5" /> : <CheckCircle2 className="w-3.5 h-3.5" />}
                    <span>{c.isActive ? 'Pausar' : 'Activar'}</span>
                  </button>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => openEditCoupon(c)}
                      className="p-2 rounded-lg bg-zinc-100 dark:bg-zinc-800 text-zinc-700 dark:text-zinc-300 hover:text-amber-500"
                      title="Editar cupón"
                    >
                      <Edit2 className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleConfirmDeleteCoupon(c)}
                      className="p-2 rounded-lg bg-zinc-100 dark:bg-zinc-800 text-zinc-700 dark:text-zinc-300 hover:text-rose-500"
                      title="Eliminar cupón"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* TAB 2: TARJETAS DE PUNTOS & PREMIOS */}
      {activeTab === 'points_card' && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
            {/* Configurador de Reglas de la Tarjeta (Cards Colapsables MD3) */}
            <div className="lg:col-span-7 space-y-3">
              {/* Barra superior: Activo / Pausado */}
              <div className="bg-white dark:bg-zinc-900 border border-zinc-200/80 dark:border-zinc-800 rounded-3xl px-5 py-4 flex items-center justify-between gap-3 shadow-sm">
                <div className="flex items-center gap-3 min-w-0">
                  <span className="h-10 w-10 rounded-2xl bg-amber-500/15 text-amber-600 dark:text-amber-400 flex items-center justify-center shrink-0">
                    <Sliders className="w-5 h-5" />
                  </span>
                  <div className="min-w-0">
                    <h2 className="text-sm sm:text-base font-bold text-zinc-950 dark:text-white truncate">
                      Configuración de la tarjeta
                    </h2>
                    <p className="text-[11px] text-zinc-500 dark:text-zinc-400 truncate">
                      Abre cada bloque para ajustar reglas, diseño y fondo.
                    </p>
                  </div>
                </div>

                {/* Switcher Activo / Pausado */}
                {(() => {
                  const isCardActive = pointsConfig.enabled && pointsConfig.status !== 'paused';
                  return (
                    <div className="flex items-center gap-2.5 p-2 px-3 rounded-full border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-950 shrink-0">
                      <span className="text-xs font-bold text-zinc-900 dark:text-white hidden sm:inline">
                        {isCardActive ? 'Activa' : 'Pausada'}
                      </span>
                      <label className="relative inline-flex items-center cursor-pointer shrink-0">
                        <input
                          type="checkbox"
                          checked={isCardActive}
                          onChange={(e) => {
                            const checked = e.target.checked;
                            updatePointsConfig({
                              enabled: checked,
                              status: checked ? 'active' : 'paused',
                            });
                            dispatchToast(
                              checked ? 'Tarjeta Activada' : 'Tarjeta Pausada',
                              checked
                                ? 'La tarjeta y puntos ahora se mostrarán en la tienda virtual.'
                                : 'La tarjeta se ha ocultado de la tienda virtual.',
                              checked ? 'success' : 'info'
                            );
                          }}
                          className="sr-only peer"
                        />
                        <div className="w-11 h-6 bg-zinc-300 peer-focus:outline-none rounded-full peer dark:bg-zinc-700 peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-zinc-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-emerald-500" />
                      </label>
                    </div>
                  );
                })()}
              </div>

              {/* Card colapsable 1: Lógica de Acumulación de Puntos */}
              <div className="bg-white dark:bg-zinc-900 border border-zinc-200/80 dark:border-zinc-800 rounded-3xl overflow-hidden shadow-sm">
                <button
                  type="button"
                  onClick={() => toggleCardSection('rules')}
                  className="w-full px-5 py-4 flex items-center justify-between gap-3 text-left hover:bg-zinc-50/80 dark:hover:bg-zinc-800/40 transition-colors"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <span className="h-9 w-9 rounded-2xl bg-amber-500/15 text-amber-600 dark:text-amber-400 flex items-center justify-center shrink-0">
                      <Sparkles className="w-4 h-4" />
                    </span>
                    <div className="min-w-0">
                      <span className="block text-sm font-bold text-zinc-950 dark:text-white truncate">
                        Lógica de acumulación de puntos
                      </span>
                      <span className="block text-[11px] text-zinc-500 dark:text-zinc-400 truncate">
                        +{pointsConfig.pointsPerPurchase || 1} pt por pedido · Compra mín. S/ {pointsConfig.minPurchaseAmountForPoint ?? 0}
                      </span>
                    </div>
                  </div>
                  <ChevronDown
                    className={`w-4 h-4 text-zinc-500 shrink-0 transition-transform duration-200 ${
                      openCardSections.rules ? 'rotate-180' : ''
                    }`}
                  />
                </button>
                {openCardSections.rules && (
                  <div className="px-5 pb-5 pt-1 border-t border-zinc-100 dark:border-zinc-800/80 space-y-2.5">
                  {/* Switch 1: Puntos por cada nuevo pedido + cantidad configurable */}
                  <div className="p-2.5 rounded-xl bg-erp-card border border-erp-border space-y-2.5">
                    <div className="flex items-center justify-between gap-3">
                      <div>
                        <span className="text-xs font-bold text-zinc-900 dark:text-white block">
                          +{pointsConfig.pointsPerPurchase || 1}{' '}
                          {(pointsConfig.pointsPerPurchase || 1) === 1 ? 'Punto' : 'Puntos'} por Cada Nuevo Pedido
                        </span>
                        <span className="text-[11px] text-zinc-500">
                          Suma puntos automáticamente al completar y confirmar la compra en la tienda
                        </span>
                      </div>
                      <label className="relative inline-flex items-center cursor-pointer shrink-0">
                        <input
                          type="checkbox"
                          checked={pointsConfig.awardPointPerOrder !== false}
                          onChange={(e) => updatePointsConfig({ awardPointPerOrder: e.target.checked })}
                          className="sr-only peer"
                        />
                        <div className="w-9 h-5 bg-zinc-300 peer-focus:outline-none rounded-full peer dark:bg-zinc-700 peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-zinc-300 after:border after:rounded-full after:h-4 after:w-4 after:transition-all peer-checked:bg-amber-500" />
                      </label>
                    </div>

                    {pointsConfig.awardPointPerOrder !== false && (
                      <div className="grid grid-cols-2 gap-2.5 pt-2 border-t border-zinc-100 dark:border-zinc-800">
                        <div>
                          <label className="block text-[10px] font-bold text-zinc-500 uppercase mb-1">
                            Puntos a Acumular
                          </label>
                          <input
                            type="number"
                            min={1}
                            max={100}
                            value={pointsConfig.pointsPerPurchase || 1}
                            onChange={(e) =>
                              updatePointsConfig({
                                pointsPerPurchase: Math.max(1, Math.min(100, Number(e.target.value) || 1)),
                              })
                            }
                            className="w-full px-3.5 py-2 rounded-2xl bg-zinc-100/80 dark:bg-zinc-950 border border-transparent focus:border-amber-500/60 focus:bg-white dark:focus:bg-zinc-900 text-xs font-black text-zinc-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-amber-500/20 transition-all"
                          />
                        </div>
                        <div>
                          <label className="block text-[10px] font-bold text-zinc-500 uppercase mb-1">
                            Compra Mínima (S/)
                          </label>
                          <input
                            type="number"
                            min={0}
                            step="1"
                            value={pointsConfig.minPurchaseAmountForPoint ?? 0}
                            onChange={(e) =>
                              updatePointsConfig({
                                minPurchaseAmountForPoint: Math.max(0, Number(e.target.value) || 0),
                              })
                            }
                            className="w-full px-3.5 py-2 rounded-2xl bg-zinc-100/80 dark:bg-zinc-950 border border-transparent focus:border-amber-500/60 focus:bg-white dark:focus:bg-zinc-900 text-xs font-black text-zinc-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-amber-500/20 transition-all"
                          />
                        </div>
                      </div>
                    )}
                  </div>

                  {/* Switch 2: Puntos de bienvenida al registrarse + cantidad configurable */}
                  <div className="p-2.5 rounded-xl bg-erp-card border border-erp-border space-y-2.5">
                    <div className="flex items-center justify-between gap-3">
                      <div>
                        <span className="text-xs font-bold text-zinc-900 dark:text-white block">
                          +{pointsConfig.welcomePointsAmount || 1}{' '}
                          {(pointsConfig.welcomePointsAmount || 1) === 1 ? 'Punto' : 'Puntos'} al Registrarse por Primera Vez
                        </span>
                        <span className="text-[11px] text-zinc-500">
                          {pointsConfig.awardPointOnRegister
                            ? `Activado: el nuevo usuario recibe ${pointsConfig.welcomePointsAmount || 1} ${(pointsConfig.welcomePointsAmount || 1) === 1 ? 'punto' : 'puntos'} de bienvenida`
                            : 'Desactivado: el usuario comienza con 0 puntos'}
                        </span>
                      </div>
                      <label className="relative inline-flex items-center cursor-pointer shrink-0">
                        <input
                          type="checkbox"
                          checked={Boolean(pointsConfig.awardPointOnRegister)}
                          onChange={(e) => updatePointsConfig({ awardPointOnRegister: e.target.checked })}
                          className="sr-only peer"
                        />
                        <div className="w-9 h-5 bg-zinc-300 peer-focus:outline-none rounded-full peer dark:bg-zinc-700 peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-zinc-300 after:border after:rounded-full after:h-4 after:w-4 after:transition-all peer-checked:bg-amber-500" />
                      </label>
                    </div>

                    {pointsConfig.awardPointOnRegister && (
                      <div className="pt-2 border-t border-zinc-100 dark:border-zinc-800 flex items-center justify-between gap-3">
                        <label className="text-[11px] font-bold text-zinc-600 dark:text-zinc-400">
                          Cantidad de puntos de bienvenida:
                        </label>
                        <input
                          type="number"
                          min={1}
                          max={100}
                          value={pointsConfig.welcomePointsAmount || 1}
                          onChange={(e) =>
                            updatePointsConfig({
                              welcomePointsAmount: Math.max(1, Math.min(100, Number(e.target.value) || 1)),
                            })
                          }
                          className="w-24 px-2.5 py-1.5 rounded-lg bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 text-xs font-black text-zinc-900 dark:text-white text-center"
                        />
                      </div>
                    )}
                  </div>

                  {/* Switch 3: Mostrar Tarjeta de Fidelización en la Carta Digital (/carta) */}
                  <div className="p-2.5 rounded-xl bg-erp-card border border-erp-border space-y-2.5">
                    <div className="flex items-center justify-between gap-3">
                      <div>
                        <span className="text-xs font-bold text-zinc-900 dark:text-white block">
                          Mostrar en la Carta Digital (/carta)
                        </span>
                        <span className="text-[11px] text-zinc-500">
                          Permite ver sus sellos, acumular puntos al pedir y canjear premios directo en la Carta
                        </span>
                      </div>
                      <label className="relative inline-flex items-center cursor-pointer shrink-0">
                        <input
                          type="checkbox"
                          checked={pointsConfig.showInCarta !== false}
                          onChange={(e) => updatePointsConfig({ showInCarta: e.target.checked })}
                          className="sr-only peer"
                        />
                        <div className="w-9 h-5 bg-zinc-300 peer-focus:outline-none rounded-full peer dark:bg-zinc-700 peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-zinc-300 after:border after:rounded-full after:h-4 after:w-4 after:transition-all peer-checked:bg-amber-500" />
                      </label>
                    </div>

                    {pointsConfig.showInCarta !== false && (
                      <div className="pt-2 border-t border-zinc-100 dark:border-zinc-800 space-y-1.5">
                        <span className="block text-[10px] font-bold text-zinc-500 uppercase">
                          Formato en la Carta Digital
                        </span>
                        <div className="grid grid-cols-2 gap-2">
                          <button
                            type="button"
                            onClick={() => updatePointsConfig({ cartaDisplayMode: 'floating_banner' })}
                            className={`px-2.5 py-2 rounded-xl border text-left transition-all ${
                              (pointsConfig.cartaDisplayMode || 'floating_banner') === 'floating_banner'
                                ? 'border-amber-500 bg-amber-500/10 text-zinc-900 dark:text-white'
                                : 'border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-950 text-zinc-600 dark:text-zinc-400 hover:border-zinc-300'
                            }`}
                          >
                            <span className="block text-[11px] font-black">Banner superior</span>
                            <span className="block text-[10px] opacity-80 leading-tight mt-0.5">
                              Barra compacta arriba que abre la tarjeta visual
                            </span>
                          </button>
                          <button
                            type="button"
                            onClick={() => updatePointsConfig({ cartaDisplayMode: 'top_section' })}
                            className={`px-2.5 py-2 rounded-xl border text-left transition-all ${
                              pointsConfig.cartaDisplayMode === 'top_section'
                                ? 'border-amber-500 bg-amber-500/10 text-zinc-900 dark:text-white'
                                : 'border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-950 text-zinc-600 dark:text-zinc-400 hover:border-zinc-300'
                            }`}
                          >
                            <span className="block text-[11px] font-black">Sección fija arriba</span>
                            <span className="block text-[10px] opacity-80 leading-tight mt-0.5">
                              Tarjeta visual visible directo sobre el menú
                            </span>
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                  </div>
                )}
              </div>

              {/* Card colapsable 2: Ícono Personalizado de la Tarjeta */}
              <div className="bg-white dark:bg-zinc-900 border border-zinc-200/80 dark:border-zinc-800 rounded-3xl overflow-hidden shadow-sm">
                <button
                  type="button"
                  onClick={() => toggleCardSection('icon')}
                  className="w-full px-5 py-4 flex items-center justify-between gap-3 text-left hover:bg-zinc-50/80 dark:hover:bg-zinc-800/40 transition-colors"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <span className="h-9 w-9 rounded-2xl bg-amber-500/15 text-amber-600 dark:text-amber-400 flex items-center justify-center shrink-0">
                      <Crown className="w-4 h-4" />
                    </span>
                    <div className="min-w-0">
                      <span className="block text-sm font-bold text-zinc-950 dark:text-white truncate">
                        Ícono y tamaño en sellos
                      </span>
                      <span className="block text-[11px] text-zinc-500 dark:text-zinc-400 truncate">
                        {pointsConfig.customIconUrl ? 'Ícono propio subido' : `Ícono ${pointsConfig.cardIcon || 'crown'}`} · {pointsConfig.iconSize || 20} px
                      </span>
                    </div>
                  </div>
                  <ChevronDown
                    className={`w-4 h-4 text-zinc-500 shrink-0 transition-transform duration-200 ${
                      openCardSections.icon ? 'rotate-180' : ''
                    }`}
                  />
                </button>
                {openCardSections.icon && (
                  <div className="px-5 pb-5 pt-3 border-t border-zinc-100 dark:border-zinc-800/80 space-y-2.5">
                    {pointsConfig.customIconUrl && (
                      <div className="flex justify-end">
                        <button
                          type="button"
                          onClick={() => updatePointsConfig({ customIconUrl: undefined })}
                          className="text-[11px] text-rose-500 hover:underline font-bold"
                        >
                          Quitar Ícono Propio
                        </button>
                      </div>
                    )}

                <div className="grid grid-cols-7 gap-2">
                  {[
                    { id: 'crown', label: 'Corona', Icon: Crown },
                    { id: 'pizza', label: 'Pizza', Icon: Pizza },
                    { id: 'flame', label: 'Fuego', Icon: Flame },
                    { id: 'award', label: 'Medalla', Icon: Award },
                    { id: 'star', label: 'Estrella', Icon: Star },
                    { id: 'sparkles', label: 'Brillo', Icon: Sparkles },
                  ].map((ico) => {
                    const IconCmp = ico.Icon;
                    const selected = !pointsConfig.customIconUrl && (pointsConfig.cardIcon || 'crown') === ico.id;
                    return (
                      <button
                        key={ico.id}
                        type="button"
                        onClick={() => updatePointsConfig({ cardIcon: ico.id, customIconUrl: undefined })}
                        className={`p-2 rounded-xl border flex flex-col items-center justify-center gap-1 transition-all ${
                          selected
                            ? 'bg-amber-500/20 border-amber-500 text-amber-600 dark:text-amber-400 font-bold shadow-xs'
                            : 'bg-white dark:bg-zinc-900 border-zinc-200 dark:border-zinc-800 text-zinc-500 hover:text-zinc-900 dark:hover:text-white'
                        }`}
                      >
                        <IconCmp className="w-4 h-4" />
                        <span className="text-[10px]">{ico.label}</span>
                      </button>
                    );
                  })}

                  {/* 7mo slot: Subir Ícono Propio */}
                  <label
                    className={`p-2 rounded-xl border flex flex-col items-center justify-center gap-1 cursor-pointer transition-all ${
                      pointsConfig.customIconUrl
                        ? 'bg-amber-500/20 border-amber-500 text-amber-600 dark:text-amber-400 font-bold shadow-xs'
                        : 'bg-white dark:bg-zinc-900 border-dashed border-zinc-300 dark:border-zinc-700 text-zinc-500 hover:border-amber-400'
                    }`}
                  >
                    {pointsConfig.customIconUrl ? (
                      <img src={pointsConfig.customIconUrl} alt="Ícono" className="w-4 h-4 object-contain" />
                    ) : (
                      <Upload className="w-4 h-4 text-amber-500" />
                    )}
                    <span className="text-[10px] text-center leading-tight">
                      {pointsConfig.customIconUrl ? 'Subido' : 'Subir'}
                    </span>
                    <input
                      type="file"
                      accept="image/*"
                      className="hidden"
                      onChange={(e) => {
                        const file = e.target.files?.[0];
                        if (!file) return;
                        const reader = new FileReader();
                        reader.onload = (ev) => {
                          if (ev.target?.result) {
                            updatePointsConfig({ customIconUrl: String(ev.target.result) });
                            dispatchToast('Ícono Personalizado Cargado', 'Se aplicó el nuevo ícono a la tarjeta.', 'success');
                          }
                        };
                        reader.readAsDataURL(file);
                      }}
                    />
                  </label>
                </div>

                {/* Deslizable de Tamaño del Ícono */}
                <div className="pt-1 space-y-1.5">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-bold text-zinc-700 dark:text-zinc-300">
                      Tamaño del Ícono en Sellos y Tarjeta
                    </span>
                    <span className="font-mono font-black text-amber-600 dark:text-amber-400">
                      {pointsConfig.iconSize || 20} px
                    </span>
                  </div>
                  <input
                    type="range"
                    min={14}
                    max={40}
                    step={1}
                    value={pointsConfig.iconSize || 20}
                    onChange={e => updatePointsConfig({ iconSize: Number(e.target.value) })}
                    className="m3-slider"
                  />
                </div>

                {/* Etiqueta de Tamaño Recomendado para el Ícono */}
                <div className="p-2 rounded-xl bg-amber-500/10 border border-amber-500/20 text-amber-800 dark:text-amber-300 text-xs flex items-center gap-2">
                  <span className="font-bold shrink-0">📐 Tamaño del Ícono:</span>
                  <span>
                    Diseña tu ícono en <strong>128 x 128 px</strong> o <strong>256 x 256 px</strong> (cuadrado 1:1, PNG con fondo transparente o SVG).
                  </span>
                </div>
                  </div>
                )}
              </div>

              {/* Card colapsable 3: Estilo de Tarjeta, Colores y Estilo de Sellos */}
              <div className="bg-white dark:bg-zinc-900 border border-zinc-200/80 dark:border-zinc-800 rounded-3xl overflow-hidden shadow-sm">
                <button
                  type="button"
                  onClick={() => toggleCardSection('style')}
                  className="w-full px-5 py-4 flex items-center justify-between gap-3 text-left hover:bg-zinc-50/80 dark:hover:bg-zinc-800/40 transition-colors"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <span className="h-9 w-9 rounded-2xl bg-amber-500/15 text-amber-600 dark:text-amber-400 flex items-center justify-center shrink-0">
                      <Palette className="w-4 h-4" />
                    </span>
                    <div className="min-w-0">
                      <span className="block text-sm font-bold text-zinc-950 dark:text-white truncate">
                        Estilo, colores y forma de sellos
                      </span>
                      <span className="block text-[11px] text-zinc-500 dark:text-zinc-400 truncate">
                        Plantilla {pointsConfig.cardStyle || 'modern_dark'} · Sellos {pointsConfig.stampStyle || 'pills'}
                      </span>
                    </div>
                  </div>
                  <ChevronDown
                    className={`w-4 h-4 text-zinc-500 shrink-0 transition-transform duration-200 ${
                      openCardSections.style ? 'rotate-180' : ''
                    }`}
                  />
                </button>
                {openCardSections.style && (
                  <div className="px-5 pb-5 pt-3 border-t border-zinc-100 dark:border-zinc-800/80 space-y-3.5">

                {/* Estilos de Tarjeta Predefinidos */}
                <div className="space-y-1.5">
                  <label className="block text-[11px] font-bold text-zinc-500 uppercase tracking-wider">
                    Estilo Base de la Tarjeta
                  </label>
                  <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
                    {(Object.keys(CARD_STYLE_PRESETS) as LoyaltyCardStyle[]).map(styleKey => {
                      const preset = CARD_STYLE_PRESETS[styleKey];
                      const active = (pointsConfig.cardStyle || 'modern_dark') === styleKey;
                      return (
                        <button
                          key={styleKey}
                          type="button"
                          onClick={() =>
                            updatePointsConfig({
                              cardStyle: styleKey,
                              cardBgColor: preset.bgColor,
                              cardAccentColor: preset.accentColor,
                              cardTextColor: preset.textColor,
                              cardTitleColor: preset.textColor,
                              cardSubtitleColor: undefined,
                              cardBadgeBgColor: preset.accentColor,
                              cardBadgeTextColor: undefined,
                              cardCounterColor: preset.accentColor,
                              cardBgOverlayOpacity: preset.overlayOpacity,
                            })
                          }
                          className={`p-2 rounded-xl border text-left transition-colors ${
                            active
                              ? 'border-amber-500 bg-amber-500/15 text-amber-700 dark:text-amber-300 font-bold'
                              : 'border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 text-zinc-600 dark:text-zinc-300'
                          }`}
                        >
                          <div className="flex items-center gap-1.5 mb-1">
                            <span
                              className="w-3.5 h-3.5 rounded-full border border-black/15 shrink-0"
                              style={{ backgroundColor: preset.bgColor }}
                            />
                            <span
                              className="w-2.5 h-2.5 rounded-full shrink-0"
                              style={{ backgroundColor: preset.accentColor }}
                            />
                          </div>
                          <span className="text-[11px] leading-tight block">{preset.label}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Colores Personalizados */}
                <div className="space-y-2">
                  <label className="block text-[11px] font-bold text-zinc-500 uppercase tracking-wider">
                    Colores de Tarjeta, Badge, Sellos y Textos
                  </label>
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                    {[
                      {
                        label: 'Fondo Tarjeta',
                        val: pointsConfig.cardBgColor || '#18181b',
                        onChange: (v: string) => updatePointsConfig({ cardBgColor: v }),
                      },
                      {
                        label: 'Color Sellos',
                        val: pointsConfig.cardAccentColor || '#f59e0b',
                        onChange: (v: string) => updatePointsConfig({ cardAccentColor: v }),
                      },
                      {
                        label: 'Fondo Badge',
                        val: pointsConfig.cardBadgeBgColor || pointsConfig.cardAccentColor || '#f59e0b',
                        onChange: (v: string) => updatePointsConfig({ cardBadgeBgColor: v }),
                      },
                      {
                        label: 'Letra Badge',
                        val: pointsConfig.cardBadgeTextColor || '#18181b',
                        onChange: (v: string) => updatePointsConfig({ cardBadgeTextColor: v }),
                      },
                      {
                        label: 'Número Sellos',
                        val: pointsConfig.cardCounterColor || pointsConfig.cardAccentColor || '#f59e0b',
                        onChange: (v: string) => updatePointsConfig({ cardCounterColor: v }),
                      },
                      {
                        label: 'Color Título',
                        val: pointsConfig.cardTitleColor || pointsConfig.cardTextColor || '#ffffff',
                        onChange: (v: string) => updatePointsConfig({ cardTitleColor: v }),
                      },
                      {
                        label: 'Color Párrafo',
                        val: pointsConfig.cardSubtitleColor || '#d4d4d8',
                        onChange: (v: string) => updatePointsConfig({ cardSubtitleColor: v }),
                      },
                    ].map(c => (
                      <label
                        key={c.label}
                        className="flex items-center justify-between gap-2 p-2.5 rounded-xl bg-erp-card border border-erp-border cursor-pointer"
                      >
                        <span className="text-xs font-bold text-zinc-700 dark:text-zinc-300 truncate">{c.label}</span>
                        <div className="flex items-center gap-1.5 shrink-0">
                          <span className="text-[10px] font-mono text-zinc-400 uppercase">{c.val}</span>
                          <input
                            type="color"
                            value={c.val}
                            onChange={e => c.onChange(e.target.value)}
                            className="m3-color-swatch shrink-0"
                          />
                        </div>
                      </label>
                    ))}
                  </div>
                </div>

                {/* Estilo de Sellos y Puntos */}
                <div className="space-y-1.5">
                  <label className="block text-[11px] font-bold text-zinc-500 uppercase tracking-wider">
                    Estilo de los Sellos y Puntos
                  </label>
                  <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
                    {(
                      [
                        { id: 'pills', label: 'Cápsulas' },
                        { id: 'circles', label: 'Círculos' },
                        { id: 'squares', label: 'Cuadrados' },
                        { id: 'tickets', label: 'Tickets' },
                        { id: 'minimal_dots', label: 'Barra + Puntos' },
                      ] as { id: LoyaltyStampStyle; label: string }[]
                    ).map(st => {
                      const active = (pointsConfig.stampStyle || 'pills') === st.id;
                      return (
                        <button
                          key={st.id}
                          type="button"
                          onClick={() => updatePointsConfig({ stampStyle: st.id })}
                          className={`px-3 py-2 rounded-full border text-xs font-bold transition-colors ${
                            active
                              ? 'border-amber-500 bg-amber-500/15 text-amber-700 dark:text-amber-300'
                              : 'border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 text-zinc-600 dark:text-zinc-300'
                          }`}
                        >
                          {st.label}
                        </button>
                      );
                    })}
                  </div>
                </div>
                  </div>
                )}
              </div>

              {/* Card colapsable 4: Imagen de Fondo de la Tarjeta */}
              <div className="bg-white dark:bg-zinc-900 border border-zinc-200/80 dark:border-zinc-800 rounded-3xl overflow-hidden shadow-sm">
                <button
                  type="button"
                  onClick={() => toggleCardSection('bg')}
                  className="w-full px-5 py-4 flex items-center justify-between gap-3 text-left hover:bg-zinc-50/80 dark:hover:bg-zinc-800/40 transition-colors"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <span className="h-9 w-9 rounded-2xl bg-amber-500/15 text-amber-600 dark:text-amber-400 flex items-center justify-center shrink-0">
                      <ImageIcon className="w-4 h-4" />
                    </span>
                    <div className="min-w-0">
                      <span className="block text-sm font-bold text-zinc-950 dark:text-white truncate">
                        Imagen de fondo de la tarjeta
                      </span>
                      <span className="block text-[11px] text-zinc-500 dark:text-zinc-400 truncate">
                        {pointsConfig.cardBgImage ? 'Imagen configurada' : 'Sin imagen de fondo (color sólido)'}
                      </span>
                    </div>
                  </div>
                  <ChevronDown
                    className={`w-4 h-4 text-zinc-500 shrink-0 transition-transform duration-200 ${
                      openCardSections.bg ? 'rotate-180' : ''
                    }`}
                  />
                </button>
                {openCardSections.bg && (
                  <div className="px-5 pb-5 pt-3 border-t border-zinc-100 dark:border-zinc-800/80 space-y-2.5">
                    {pointsConfig.cardBgImage && (
                      <div className="flex justify-end">
                        <button
                          type="button"
                          onClick={() => updatePointsConfig({ cardBgImage: undefined })}
                          className="text-[11px] text-rose-500 hover:underline font-bold"
                        >
                          Quitar Imagen
                        </button>
                      </div>
                    )}

                <div className="flex items-center gap-2">
                  <input
                    type="text"
                    value={pointsConfig.cardBgImage || ''}
                    onChange={(e) => updatePointsConfig({ cardBgImage: e.target.value })}
                    placeholder="https://... o sube una imagen de fondo"
                    className="flex-1 px-3 py-2 text-xs rounded-xl saas-input font-mono"
                  />
                  <label className="px-4 py-2 rounded-full bg-zinc-200 dark:bg-zinc-800 hover:bg-zinc-300 dark:hover:bg-zinc-700 text-xs font-bold cursor-pointer whitespace-nowrap shrink-0 transition-colors">
                    <span>Subir Foto</span>
                    <input
                      type="file"
                      accept="image/*"
                      className="hidden"
                      onChange={(e) => {
                        const file = e.target.files?.[0];
                        if (!file) return;
                        const reader = new FileReader();
                        reader.onload = (ev) => {
                          if (ev.target?.result) {
                            updatePointsConfig({ cardBgImage: String(ev.target.result) });
                            dispatchToast('Imagen de Tarjeta Cargada', 'Fondo actualizado para clientes.', 'success');
                          }
                        };
                        reader.readAsDataURL(file);
                      }}
                    />
                  </label>
                </div>

                {pointsConfig.cardBgImage && (
                  <div className="pt-1 space-y-1">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-bold text-zinc-700 dark:text-zinc-300">
                        Velo / Opacidad sobre la Imagen de Fondo
                      </span>
                      <span className="font-mono font-black text-amber-600 dark:text-amber-400">
                        {pointsConfig.cardBgOverlayOpacity ?? 45}%
                      </span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={90}
                      step={5}
                      value={pointsConfig.cardBgOverlayOpacity ?? 45}
                      onChange={e => updatePointsConfig({ cardBgOverlayOpacity: Number(e.target.value) })}
                      className="m3-slider"
                    />
                  </div>
                )}

                {/* Indicación de Tamaño Recomendado */}
                <div className="p-2.5 rounded-xl bg-amber-500/10 border border-amber-500/20 text-amber-800 dark:text-amber-300 text-xs flex items-center gap-2">
                  <span className="font-bold shrink-0">ℹ️ Dimensiones Recomendadas:</span>
                  <span>
                    Diseña tu tarjeta en <strong>1000 x 600 px</strong> (proporción 5:3 / formato estándar CR80).
                  </span>
                </div>
                  </div>
                )}
              </div>

              {/* Card colapsable 5: Título, subtítulo, meta y tope */}
              <div className="bg-white dark:bg-zinc-900 border border-zinc-200/80 dark:border-zinc-800 rounded-3xl overflow-hidden shadow-sm">
                <button
                  type="button"
                  onClick={() => toggleCardSection('meta')}
                  className="w-full px-5 py-4 flex items-center justify-between gap-3 text-left hover:bg-zinc-50/80 dark:hover:bg-zinc-800/40 transition-colors"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <span className="h-9 w-9 rounded-2xl bg-amber-500/15 text-amber-600 dark:text-amber-400 flex items-center justify-center shrink-0">
                      <Award className="w-4 h-4" />
                    </span>
                    <div className="min-w-0">
                      <span className="block text-sm font-bold text-zinc-950 dark:text-white truncate">
                        Textos, meta de sellos y tope
                      </span>
                      <span className="block text-[11px] text-zinc-500 dark:text-zinc-400 truncate">
                        {pointsConfig.cardTitle} · Meta {pointsConfig.stampsPerCardGoal} sellos{pointsConfig.capPointsAtGoal !== false ? ' (no acumulables)' : ''}
                      </span>
                    </div>
                  </div>
                  <ChevronDown
                    className={`w-4 h-4 text-zinc-500 shrink-0 transition-transform duration-200 ${
                      openCardSections.meta ? 'rotate-180' : ''
                    }`}
                  />
                </button>
                {openCardSections.meta && (
                  <div className="px-5 pb-5 pt-3 border-t border-zinc-100 dark:border-zinc-800/80 space-y-3.5">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-bold text-zinc-600 dark:text-zinc-400 mb-1">
                    Título de la Tarjeta
                  </label>
                  <input
                    type="text"
                    value={pointsConfig.cardTitle}
                    onChange={e => updatePointsConfig({ cardTitle: e.target.value })}
                    className="w-full px-4 py-2.5 rounded-2xl bg-zinc-100/80 dark:bg-zinc-950 border border-transparent focus:border-amber-500/60 focus:bg-white dark:focus:bg-zinc-900 text-sm font-semibold text-zinc-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-amber-500/20 transition-all"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-zinc-600 dark:text-zinc-400 mb-1">
                    Meta Visual de Sellos
                  </label>
                  <input
                    type="number"
                    min={4}
                    max={15}
                    value={pointsConfig.stampsPerCardGoal}
                    onChange={e =>
                      updatePointsConfig({
                        stampsPerCardGoal: Math.min(15, Math.max(4, Number(e.target.value) || 8)),
                      })
                    }
                    className="w-full px-4 py-2.5 rounded-2xl bg-zinc-100/80 dark:bg-zinc-950 border border-transparent focus:border-amber-500/60 focus:bg-white dark:focus:bg-zinc-900 text-sm font-black text-zinc-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-amber-500/20 transition-all"
                  />
                </div>
              </div>

              <label className="flex items-center justify-between gap-3 p-3 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50/70 dark:bg-zinc-950/60 cursor-pointer">
                <div>
                  <span className="block text-xs font-bold text-zinc-900 dark:text-white">
                    Tope en la meta (puntos no acumulables)
                  </span>
                  <span className="block text-[11px] text-zinc-500 dark:text-zinc-400">
                    Al llegar a {pointsConfig.stampsPerCardGoal} puntos/sellos, no suma más hasta que canjee un premio.
                  </span>
                </div>
                <input
                  type="checkbox"
                  checked={pointsConfig.capPointsAtGoal !== false}
                  onChange={e => updatePointsConfig({ capPointsAtGoal: e.target.checked })}
                  className="m3-checkbox shrink-0"
                />
              </label>

              <div>
                <label className="block text-xs font-bold text-zinc-600 dark:text-zinc-400 mb-1">
                  Descripción / Subtítulo de la Tarjeta
                </label>
                <input
                  type="text"
                  value={pointsConfig.cardSubtitle}
                  onChange={e => updatePointsConfig({ cardSubtitle: e.target.value })}
                  className="w-full px-4 py-2.5 rounded-2xl bg-zinc-100/80 dark:bg-zinc-950 border border-transparent focus:border-amber-500/60 focus:bg-white dark:focus:bg-zinc-900 text-sm text-zinc-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-amber-500/20 transition-all"
                />
              </div>
                  </div>
                )}
              </div>

              {/* Card colapsable 6: Catálogo de Premios Canjeables con Puntos */}
              <div className="bg-white dark:bg-zinc-900 border border-zinc-200/80 dark:border-zinc-800 rounded-3xl overflow-hidden shadow-sm">
                <button
                  type="button"
                  onClick={() => toggleCardSection('rewards')}
                  className="w-full px-5 py-4 flex items-center justify-between gap-3 text-left hover:bg-zinc-50/80 dark:hover:bg-zinc-800/40 transition-colors"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <span className="h-9 w-9 rounded-2xl bg-amber-500/15 text-amber-600 dark:text-amber-400 flex items-center justify-center shrink-0">
                      <Gift className="w-4 h-4" />
                    </span>
                    <div className="min-w-0">
                      <span className="block text-sm font-bold text-zinc-950 dark:text-white truncate">
                        Catálogo de Premios Canjeables ({rewards.length})
                      </span>
                      <span className="block text-[11px] text-zinc-500 dark:text-zinc-400 truncate">
                        {rewards.filter(r => r.isActive).length} activos · Producto gratis, bono o descuento
                      </span>
                    </div>
                  </div>
                  <ChevronDown
                    className={`w-4 h-4 text-zinc-500 shrink-0 transition-transform duration-200 ${
                      openCardSections.rewards ? 'rotate-180' : ''
                    }`}
                  />
                </button>
                {openCardSections.rewards && (
                  <div className="px-5 pb-5 pt-3 border-t border-zinc-100 dark:border-zinc-800/80 space-y-3.5">
                    <div className="flex items-center justify-between gap-3 flex-wrap">
                      <p className="text-xs text-zinc-500 dark:text-zinc-400">
                        Define cuántos puntos cuesta cada premio y su beneficio al canjear.
                      </p>
                      <button
                        type="button"
                        onClick={openCreateReward}
                        className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-amber-500 hover:bg-amber-400 text-zinc-950 text-xs font-bold transition-colors whitespace-nowrap shrink-0 shadow-sm"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        <span>Nuevo Premio</span>
                      </button>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      {rewards.map(r => (
                        <div
                          key={r.id}
                          className={`rounded-2xl border p-4 bg-zinc-50/70 dark:bg-zinc-950/60 flex flex-col justify-between gap-3 transition-all ${
                            r.isActive
                              ? 'border-zinc-200/80 dark:border-zinc-800'
                              : 'border-zinc-200/60 dark:border-zinc-800/60 opacity-60'
                          }`}
                        >
                          <div className="space-y-2.5">
                            <div className="flex items-center justify-between gap-2">
                              {r.benefitType === 'free_product' && r.imageUrl ? (
                                <img
                                  src={r.imageUrl}
                                  alt={r.title}
                                  className="h-11 w-11 rounded-2xl object-cover border border-amber-500/30 bg-zinc-100 dark:bg-zinc-800"
                                />
                              ) : (
                                <span className="h-11 w-11 rounded-2xl bg-amber-500/15 border border-amber-500/30 flex items-center justify-center text-2xl">
                                  {r.badgeIcon}
                                </span>
                              )}
                              <span className="px-2.5 py-1 rounded-full bg-zinc-950 dark:bg-amber-500 text-white dark:text-zinc-950 text-[11px] font-black tabular-nums whitespace-nowrap">
                                {r.pointsCost} {r.pointsCost === 1 ? 'Punto' : 'Puntos'}
                              </span>
                            </div>
                            <div>
                              <h4 className="text-sm font-bold text-zinc-950 dark:text-white leading-snug">{r.title}</h4>
                              <p className="text-[11px] text-zinc-500 dark:text-zinc-400 mt-0.5 line-clamp-2">{r.description}</p>
                            </div>
                            <div className="flex items-center justify-between text-[11px] pt-2 border-t border-zinc-200/70 dark:border-zinc-800">
                              <span className="text-zinc-500">Beneficio:</span>
                              <span className="font-bold text-emerald-600 dark:text-emerald-400">
                                {formatRewardBenefitLabel(r)}
                              </span>
                            </div>
                          </div>

                          <div className="flex items-center justify-between gap-2 pt-2 border-t border-zinc-200/70 dark:border-zinc-800">
                            <button
                              type="button"
                              onClick={() => toggleRewardActive(r.id)}
                              className="px-3 py-1.5 rounded-full text-[11px] font-bold bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-700 text-zinc-700 dark:text-zinc-300 whitespace-nowrap shrink-0"
                            >
                              {r.isActive ? 'Pausar' : 'Activar'}
                            </button>
                            <div className="flex items-center gap-1">
                              <span className="text-[10px] text-zinc-400 mr-1 tabular-nums">{r.redeemedCount} canjes</span>
                              <button
                                type="button"
                                onClick={() => openEditReward(r)}
                                className="p-2 rounded-full bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 text-zinc-700 dark:text-zinc-300 hover:text-amber-500"
                              >
                                <Edit2 className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => handleConfirmDeleteReward(r)}
                                className="p-2 rounded-full bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 text-zinc-700 dark:text-zinc-300 hover:text-rose-500"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            </div>

            {/* Vista Previa en Vivo (Columna derecha FIJA / sticky) */}
            <div className="lg:col-span-5 lg:sticky lg:top-4 self-start space-y-3">
              <div className="flex items-center justify-between px-1">
                <span className="text-xs font-bold uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
                  Vista Previa Real del Cliente
                </span>
                <span className="text-[11px] font-bold text-emerald-600 dark:text-emerald-400">
                  Idéntica en Tienda Virtual
                </span>
              </div>

              <LoyaltyCardView
                config={pointsConfig}
                points={previewPoints}
                rewardsCount={rewards.filter(r => r.isActive).length}
                isPreview
              />

              <div className="p-4 rounded-3xl bg-white dark:bg-zinc-900 border border-zinc-200/80 dark:border-zinc-800 space-y-2 shadow-sm">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-bold text-zinc-600 dark:text-zinc-400">
                    Simular puntos acumulados del cliente
                  </span>
                  <span className="font-mono font-black text-amber-600 dark:text-amber-400 tabular-nums">
                    {previewPoints} / {pointsConfig.stampsPerCardGoal} pts
                  </span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={pointsConfig.stampsPerCardGoal}
                  step={1}
                  value={previewPoints}
                  onChange={e => setPreviewPoints(Number(e.target.value))}
                  className="m3-slider"
                />
              </div>
            </div>
          </div>
        </div>
      )}

      {/* TAB GOOGLE WALLET */}
      {activeTab === 'google_wallet' && (
        <div className="rounded-3xl bg-white/60 dark:bg-zinc-900/40 border border-zinc-200/70 dark:border-zinc-800 p-2 sm:p-4">
          <GoogleWalletConfigCard
            pointsConfig={pointsConfig}
            previewPoints={previewPoints}
            onUpdateConfig={updatePointsConfig}
          />
        </div>
      )}

      {/* TAB 3: PUNTOS DE CLIENTES & HISTORIAL DE CANJES (MD3 TABLE + BULK ACTIONS) */}
      {activeTab === 'customers_points' && (
        <div className="space-y-5">
          <div className="bg-white dark:bg-zinc-900 border border-zinc-200/80 dark:border-zinc-800 rounded-3xl p-4 sm:p-5 space-y-4 shadow-sm">
            {/* Buscador tipo AJAX + resumen */}
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
              <div className="relative flex-1 max-w-md">
                {isSearchingCustomers ? (
                  <Loader2 className="w-4 h-4 text-amber-500 absolute left-3.5 top-1/2 -translate-y-1/2 animate-spin" />
                ) : (
                  <Search className="w-4 h-4 text-zinc-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                )}
                <input
                  type="text"
                  value={customerSearch}
                  onChange={e => setCustomerSearch(e.target.value)}
                  placeholder="Buscar por nombre, teléfono, DNI o correo..."
                  className="w-full pl-10 pr-9 py-2.5 text-xs sm:text-sm rounded-full bg-zinc-100 dark:bg-zinc-950 border border-transparent focus:border-amber-500/60 focus:bg-white dark:focus:bg-zinc-900 text-zinc-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-amber-500/20 transition-all"
                />
                {customerSearch && (
                  <button
                    type="button"
                    onClick={() => setCustomerSearch('')}
                    aria-label="Limpiar búsqueda"
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 rounded-full text-zinc-400 hover:text-zinc-700 dark:hover:text-zinc-200 hover:bg-zinc-200/70 dark:hover:bg-zinc-800"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>

              <div className="flex items-center gap-2 text-xs text-zinc-500 dark:text-zinc-400">
                <span className="px-3 py-1.5 rounded-full bg-zinc-100 dark:bg-zinc-800/80 font-bold tabular-nums">
                  {filteredPointCustomers.length} de {unifiedPointCustomers.length} clientes
                </span>
                <span className="px-3 py-1.5 rounded-full bg-amber-500/10 text-amber-700 dark:text-amber-300 font-bold tabular-nums">
                  Meta: {pointsConfig.stampsPerCardGoal} pts
                </span>
              </div>
            </div>

            {/* Barra de acciones masivas MD3 */}
            {selectedCustomers.length > 0 && (
              <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 rounded-2xl bg-amber-500/10 border border-amber-500/30">
                <div className="flex items-center gap-2.5">
                  <span className="px-2.5 py-1 rounded-full bg-amber-500 text-zinc-950 text-xs font-black tabular-nums">
                    {selectedCustomers.length}
                  </span>
                  <span className="text-xs font-bold text-zinc-900 dark:text-white">
                    {selectedCustomers.length === 1 ? 'cliente seleccionado' : 'clientes seleccionados'}
                  </span>
                  <button
                    type="button"
                    onClick={() => setSelectedCustomerKeys([])}
                    className="text-[11px] font-bold text-zinc-600 dark:text-zinc-400 hover:underline whitespace-nowrap shrink-0"
                  >
                    Limpiar
                  </button>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <div className="inline-flex items-center gap-1.5 bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-700 rounded-full px-2 py-1">
                    <span className="text-[11px] font-bold text-zinc-500 pl-1">Pts:</span>
                    <input
                      type="number"
                      min={1}
                      max={100}
                      value={bulkPointsAmount}
                      onChange={e => setBulkPointsAmount(Math.max(1, Number(e.target.value) || 1))}
                      className="w-12 text-center text-xs font-black bg-transparent text-zinc-900 dark:text-white focus:outline-none tabular-nums"
                    />
                  </div>
                  <button
                    type="button"
                    onClick={() => handleBulkAdjustPoints(1)}
                    className="inline-flex items-center gap-1 px-3.5 py-1.5 rounded-full bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold whitespace-nowrap shrink-0 transition-colors"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    Agregar
                  </button>
                  <button
                    type="button"
                    onClick={() => handleBulkAdjustPoints(-1)}
                    className="inline-flex items-center gap-1 px-3.5 py-1.5 rounded-full bg-zinc-200 dark:bg-zinc-800 hover:bg-zinc-300 dark:hover:bg-zinc-700 text-zinc-800 dark:text-zinc-200 text-xs font-bold whitespace-nowrap shrink-0 transition-colors"
                  >
                    <Minus className="w-3.5 h-3.5" />
                    Quitar
                  </button>
                  <button
                    type="button"
                    disabled={selectedCustomers.length !== 1}
                    onClick={() => selectedCustomers[0] && openEditPointCustomer(selectedCustomers[0])}
                    className="inline-flex items-center gap-1 px-3.5 py-1.5 rounded-full bg-white dark:bg-zinc-900 border border-zinc-300 dark:border-zinc-700 text-zinc-800 dark:text-zinc-200 text-xs font-bold whitespace-nowrap shrink-0 disabled:opacity-40 hover:border-amber-500 transition-colors"
                  >
                    <Edit2 className="w-3.5 h-3.5" />
                    Editar
                  </button>
                  <button
                    type="button"
                    onClick={handleBulkDeleteCustomers}
                    className="inline-flex items-center gap-1 px-3.5 py-1.5 rounded-full bg-rose-600 hover:bg-rose-500 text-white text-xs font-bold whitespace-nowrap shrink-0 transition-colors"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    Eliminar
                  </button>
                </div>
              </div>
            )}

            {filteredPointCustomers.length === 0 ? (
              <div className="p-10 text-center rounded-3xl border border-dashed border-zinc-200 dark:border-zinc-800 text-xs text-zinc-500">
                {unifiedPointCustomers.length === 0
                  ? 'Aún no hay clientes registrados. Cuando un cliente se registre en la Tienda Virtual o en Clientes CRM, aparecerá aquí.'
                  : 'No se encontraron clientes que coincidan con tu búsqueda.'}
              </div>
            ) : (
              <>
                {/* Vista Desktop: Tabla MD3 moderna sin scroll horizontal */}
                <div className="hidden md:block rounded-2xl border border-zinc-200/80 dark:border-zinc-800 overflow-hidden">
                  <table className="w-full text-left border-collapse table-fixed">
                    <thead>
                      <tr className="bg-zinc-50 dark:bg-zinc-950/70 border-b border-zinc-200/80 dark:border-zinc-800 text-[11px] font-bold text-zinc-500 dark:text-zinc-400">
                        <th className="w-11 px-3 py-3 text-center">
                          <input
                            type="checkbox"
                            checked={allVisibleSelected}
                            onChange={toggleSelectAllVisible}
                            aria-label="Seleccionar todos"
                            className="m3-checkbox"
                          />
                        </th>
                        <th className="px-3 py-3 w-[32%]">Cliente</th>
                        <th className="px-3 py-3 w-[22%]">Contacto</th>
                        <th className="px-3 py-3 w-[12%] text-center">Pedidos</th>
                        <th className="px-3 py-3 w-[18%]">Puntos / Meta</th>
                        <th className="px-3 py-3 w-[16%] text-right">Acciones</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-zinc-100 dark:divide-zinc-800/80 text-xs">
                      {filteredPointCustomers.map(item => {
                        const isSelected = selectedCustomerKeys.includes(item.key);
                        const goal = Math.max(1, Number(pointsConfig.stampsPerCardGoal || 8));
                        const pct = Math.min(100, Math.round((item.points / goal) * 100));
                        const initials = item.fullName
                          .split(' ')
                          .filter(Boolean)
                          .slice(0, 2)
                          .map(s => s[0]?.toUpperCase() || '')
                          .join('') || 'CL';
                        return (
                          <tr
                            key={item.key}
                            className={`transition-colors ${
                              isSelected
                                ? 'bg-amber-500/8 dark:bg-amber-500/10'
                                : 'hover:bg-zinc-50/80 dark:hover:bg-zinc-800/40'
                            }`}
                          >
                            <td className="px-3 py-3 text-center">
                              <input
                                type="checkbox"
                                checked={isSelected}
                                onChange={() => toggleSelectCustomer(item.key)}
                                aria-label={`Seleccionar ${item.fullName}`}
                                className="m3-checkbox"
                              />
                            </td>
                            <td className="px-3 py-3">
                              <div className="flex items-center gap-2.5 min-w-0">
                                <span className="h-9 w-9 rounded-full bg-amber-500/15 text-amber-700 dark:text-amber-300 font-black text-xs flex items-center justify-center shrink-0">
                                  {initials}
                                </span>
                                <div className="min-w-0">
                                  <div className="font-bold text-zinc-900 dark:text-white truncate">
                                    {item.fullName}
                                  </div>
                                  <span
                                    className={`inline-block text-[10px] font-bold px-2 py-0.5 rounded-full mt-0.5 ${
                                      item.source === 'store'
                                        ? 'bg-amber-500/15 text-amber-700 dark:text-amber-300'
                                        : 'bg-blue-500/15 text-blue-700 dark:text-blue-300'
                                    }`}
                                  >
                                    {item.source === 'store' ? 'Tienda' : 'CRM'}
                                  </span>
                                </div>
                              </div>
                            </td>
                            <td className="px-3 py-3">
                              <div className="text-zinc-800 dark:text-zinc-200 font-medium truncate">
                                {item.phone}
                              </div>
                              <div className="text-[11px] text-zinc-500 truncate">
                                {item.dni ? `DNI ${item.dni}` : item.email}
                              </div>
                            </td>
                            <td className="px-3 py-3 text-center font-bold text-zinc-700 dark:text-zinc-300 tabular-nums">
                              {item.ordersCount}
                            </td>
                            <td className="px-3 py-3">
                              <div className="flex items-center justify-between gap-2 mb-1">
                                <span className="font-black text-amber-600 dark:text-amber-400 tabular-nums">
                                  {item.points} pts
                                </span>
                                <span className="text-[10px] text-zinc-400 tabular-nums">
                                  {Math.min(item.points, goal)}/{goal}
                                </span>
                              </div>
                              <div className="h-1.5 w-full rounded-full bg-zinc-200 dark:bg-zinc-800 overflow-hidden">
                                <div
                                  className={`h-full rounded-full transition-all ${
                                    item.points >= goal ? 'bg-emerald-500' : 'bg-amber-500'
                                  }`}
                                  style={{ width: `${pct}%` }}
                                />
                              </div>
                            </td>
                            <td className="px-3 py-3">
                              <div className="flex items-center justify-end gap-1.5">
                                <button
                                  type="button"
                                  disabled={item.points <= 0}
                                  onClick={() => handleAdjustCustomerPoints(item, -1, 'Ajuste manual de puntos')}
                                  className="h-8 w-8 rounded-full bg-zinc-100 dark:bg-zinc-800 hover:bg-zinc-200 dark:hover:bg-zinc-700 text-zinc-700 dark:text-zinc-300 flex items-center justify-center disabled:opacity-40 transition-colors"
                                  title="Quitar 1 punto"
                                >
                                  <Minus className="w-3.5 h-3.5" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleAdjustCustomerPoints(item, 1, 'Bono otorgado por Administración')}
                                  className="h-8 w-8 rounded-full bg-emerald-600 hover:bg-emerald-500 text-white flex items-center justify-center transition-colors"
                                  title="Agregar 1 punto"
                                >
                                  <Plus className="w-3.5 h-3.5" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => openEditPointCustomer(item)}
                                  className="h-8 w-8 rounded-full bg-zinc-100 dark:bg-zinc-800 hover:bg-amber-500/20 text-zinc-700 dark:text-zinc-300 hover:text-amber-600 flex items-center justify-center transition-colors"
                                  title="Editar cliente"
                                >
                                  <Edit2 className="w-3.5 h-3.5" />
                                </button>
                              </div>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>

                {/* Vista Móvil: Tarjetas MD3 compactas sin scroll horizontal */}
                <div className="md:hidden space-y-2.5">
                  <label className="flex items-center gap-2 px-2 py-1 text-xs font-bold text-zinc-600 dark:text-zinc-400">
                    <input
                      type="checkbox"
                      checked={allVisibleSelected}
                      onChange={toggleSelectAllVisible}
                      className="m3-checkbox"
                    />
                    Seleccionar todos ({filteredPointCustomers.length})
                  </label>
                  {filteredPointCustomers.map(item => {
                    const isSelected = selectedCustomerKeys.includes(item.key);
                    return (
                      <div
                        key={item.key}
                        className={`p-3.5 rounded-2xl border transition-colors ${
                          isSelected
                            ? 'border-amber-500 bg-amber-500/8'
                            : 'border-zinc-200 dark:border-zinc-800 bg-zinc-50/50 dark:bg-zinc-950/50'
                        }`}
                      >
                        <div className="flex items-start justify-between gap-2.5">
                          <div className="flex items-start gap-2.5 min-w-0">
                            <input
                              type="checkbox"
                              checked={isSelected}
                              onChange={() => toggleSelectCustomer(item.key)}
                              className="m3-checkbox mt-1 shrink-0"
                            />
                            <div className="min-w-0">
                              <div className="text-sm font-bold text-zinc-900 dark:text-white truncate">
                                {item.fullName}
                              </div>
                              <div className="text-xs text-zinc-500 truncate">{item.phone}</div>
                              <div className="text-[11px] text-zinc-400 mt-0.5">
                                {item.ordersCount} {item.ordersCount === 1 ? 'pedido' : 'pedidos'} ·{' '}
                                {item.source === 'store' ? 'Tienda' : 'CRM'}
                              </div>
                            </div>
                          </div>
                          <span className="px-2.5 py-1 rounded-full bg-amber-500/15 text-amber-600 dark:text-amber-400 text-xs font-black tabular-nums shrink-0">
                            {item.points} pts
                          </span>
                        </div>
                        <div className="flex items-center justify-end gap-2 mt-3 pt-2.5 border-t border-zinc-200/70 dark:border-zinc-800">
                          <button
                            type="button"
                            disabled={item.points <= 0}
                            onClick={() => handleAdjustCustomerPoints(item, -1, 'Ajuste manual de puntos')}
                            className="px-3 py-1.5 rounded-full bg-zinc-200 dark:bg-zinc-800 text-zinc-700 dark:text-zinc-300 text-xs font-bold disabled:opacity-40"
                          >
                            -1
                          </button>
                          <button
                            type="button"
                            onClick={() => handleAdjustCustomerPoints(item, 1, 'Bono otorgado por Administración')}
                            className="px-3 py-1.5 rounded-full bg-emerald-600 text-white text-xs font-bold"
                          >
                            +1 Pto
                          </button>
                          <button
                            type="button"
                            onClick={() => openEditPointCustomer(item)}
                            className="px-3 py-1.5 rounded-full bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-700 text-xs font-bold"
                          >
                            Editar
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </>
            )}
          </div>

          {/* Últimos Premios Canjeados */}
          <div className="bg-white dark:bg-zinc-900 border border-zinc-200/80 dark:border-zinc-800 rounded-3xl p-5 space-y-4 shadow-sm">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <History className="w-4 h-4 text-amber-500" />
                <h3 className="text-sm font-bold text-zinc-950 dark:text-white">Últimos premios canjeados</h3>
              </div>
              <span className="px-2.5 py-0.5 rounded-full bg-zinc-100 dark:bg-zinc-800 text-[11px] font-bold text-zinc-600 dark:text-zinc-400 tabular-nums">
                {redemptionHistory.length}
              </span>
            </div>
            {redemptionHistory.length === 0 ? (
              <div className="p-6 text-center rounded-2xl border border-dashed border-zinc-200 dark:border-zinc-800 text-xs text-zinc-500">
                Los canjes de premios realizados en el checkout aparecerán aquí en tiempo real.
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                {redemptionHistory.slice(0, 12).map(rec => (
                  <div
                    key={rec.id}
                    className="p-3.5 rounded-2xl bg-zinc-50 dark:bg-zinc-950 border border-zinc-200/70 dark:border-zinc-800 text-xs flex items-center justify-between gap-2"
                  >
                    <div className="min-w-0">
                      <div className="font-bold text-zinc-900 dark:text-white truncate">{rec.rewardTitle}</div>
                      <div className="text-zinc-500 truncate">
                        {rec.customerName} • {rec.orderNumber}
                      </div>
                    </div>
                    <span className="px-2.5 py-1 rounded-full bg-amber-500/15 text-amber-600 dark:text-amber-400 font-black whitespace-nowrap shrink-0 tabular-nums">
                      -{rec.pointsSpent} pts
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* MODAL EDITAR CLIENTE Y PUNTOS (MD3) */}
      {editingPointCustomer && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs p-4">
          <form
            onSubmit={handleSaveEditPointCustomer}
            className="w-full max-w-lg rounded-3xl bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 shadow-2xl overflow-hidden"
          >
            <div className="px-6 py-4 border-b border-zinc-200/80 dark:border-zinc-800 flex items-center justify-between">
              <h3 className="text-base font-bold text-zinc-950 dark:text-white">
                Editar cliente y puntos
              </h3>
              <button
                type="button"
                onClick={() => setEditingPointCustomer(null)}
                className="p-1.5 rounded-full text-zinc-500 hover:bg-zinc-100 dark:hover:bg-zinc-800"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-6 space-y-4">
              <div>
                <label className="block text-xs font-bold text-zinc-600 dark:text-zinc-400 mb-1">Nombre completo</label>
                <input
                  type="text"
                  required
                  value={editingPointCustomer.fullName}
                  onChange={e =>
                    setEditingPointCustomer(prev => (prev ? { ...prev, fullName: e.target.value } : prev))
                  }
                  className="w-full px-4 py-2.5 rounded-2xl bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 text-sm font-semibold"
                />
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-zinc-600 dark:text-zinc-400 mb-1">Teléfono</label>
                  <input
                    type="text"
                    value={editingPointCustomer.phone}
                    onChange={e =>
                      setEditingPointCustomer(prev => (prev ? { ...prev, phone: e.target.value } : prev))
                    }
                    className="w-full px-4 py-2.5 rounded-2xl bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-zinc-600 dark:text-zinc-400 mb-1">DNI</label>
                  <input
                    type="text"
                    value={editingPointCustomer.dni}
                    onChange={e =>
                      setEditingPointCustomer(prev => (prev ? { ...prev, dni: e.target.value } : prev))
                    }
                    className="w-full px-4 py-2.5 rounded-2xl bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 text-sm"
                  />
                </div>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="sm:col-span-2">
                  <label className="block text-xs font-bold text-zinc-600 dark:text-zinc-400 mb-1">Correo</label>
                  <input
                    type="email"
                    value={editingPointCustomer.email}
                    onChange={e =>
                      setEditingPointCustomer(prev => (prev ? { ...prev, email: e.target.value } : prev))
                    }
                    className="w-full px-4 py-2.5 rounded-2xl bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-zinc-600 dark:text-zinc-400 mb-1">Puntos</label>
                  <input
                    type="number"
                    min={0}
                    value={editingPointCustomer.points}
                    onChange={e =>
                      setEditingPointCustomer(prev =>
                        prev ? { ...prev, points: Math.max(0, Number(e.target.value) || 0) } : prev
                      )
                    }
                    className="w-full px-4 py-2.5 rounded-2xl bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 text-sm font-black tabular-nums"
                  />
                </div>
              </div>
            </div>

            <div className="px-6 py-4 border-t border-zinc-200/80 dark:border-zinc-800 flex items-center justify-end gap-2.5">
              <button
                type="button"
                onClick={() => setEditingPointCustomer(null)}
                className="px-5 py-2.5 rounded-full bg-zinc-100 dark:bg-zinc-800 text-zinc-700 dark:text-zinc-300 text-xs font-bold whitespace-nowrap shrink-0"
              >
                Cancelar
              </button>
              <button
                type="submit"
                className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-full bg-amber-500 hover:bg-amber-400 text-zinc-950 text-xs font-bold whitespace-nowrap shrink-0"
              >
                <Check className="w-4 h-4" />
                Guardar cambios
              </button>
            </div>
          </form>
        </div>
      )}

      {/* TAB 4: JUEGOS INTERACTIVOS (RULETA & ROMPECABEZAS) */}
      {activeTab === 'games' && <GamesSettingsTab />}

      {/* MODAL CREAR / EDITAR CUPÓN (MD3, sin dropdowns) */}
      {isCouponModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs p-4">
          <form
            onSubmit={handleSaveCouponForm}
            className="w-full max-w-lg rounded-3xl bg-white dark:bg-zinc-900 border border-zinc-200/80 dark:border-zinc-800 shadow-2xl overflow-hidden"
          >
            <div className="px-6 py-4 border-b border-zinc-200/80 dark:border-zinc-800 flex items-center justify-between">
              <h3 className="text-base font-bold text-zinc-950 dark:text-white">
                {editingCouponId ? 'Editar Cupón Promocional' : 'Crear Nuevo Cupón'}
              </h3>
              <button
                type="button"
                onClick={() => setIsCouponModalOpen(false)}
                className="p-2 rounded-full text-zinc-500 hover:bg-zinc-100 dark:hover:bg-zinc-800 transition-colors"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-6 space-y-4 max-h-[75vh] overflow-y-auto">
              <div>
                <label className="block text-xs font-bold text-zinc-600 dark:text-zinc-400 mb-1.5">
                  Tipo de Descuento
                </label>
                <div className="grid grid-cols-2 gap-2 p-1 rounded-full bg-zinc-100 dark:bg-zinc-950">
                  {(
                    [
                      { id: 'percentage', label: 'Porcentaje (%)' },
                      { id: 'fixed', label: 'Monto Fijo (S/)' },
                    ] as { id: CouponDiscountType; label: string }[]
                  ).map(opt => {
                    const active = cpnType === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => setCpnType(opt.id)}
                        className={`py-2 px-3 rounded-full text-xs font-bold transition-all whitespace-nowrap ${
                          active
                            ? 'bg-amber-500 text-zinc-950 shadow-sm'
                            : 'text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-white'
                        }`}
                      >
                        {opt.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-zinc-600 dark:text-zinc-400 mb-1">
                    Código del Cupón *
                  </label>
                  <input
                    type="text"
                    required
                    placeholder="Ej. PROMO20"
                    value={cpnCode}
                    onChange={e => setCpnCode(e.target.value.toUpperCase())}
                    className="w-full px-4 py-2.5 rounded-2xl bg-zinc-100/80 dark:bg-zinc-950 border border-transparent focus:border-amber-500/60 focus:bg-white dark:focus:bg-zinc-900 text-sm font-mono font-black uppercase focus:outline-none focus:ring-2 focus:ring-amber-500/20 transition-all"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-zinc-600 dark:text-zinc-400 mb-1">
                    Valor ({cpnType === 'percentage' ? '%' : 'S/'}) *
                  </label>
                  <input
                    type="number"
                    min={1}
                    step="0.5"
                    required
                    value={cpnValue}
                    onChange={e => setCpnValue(Number(e.target.value))}
                    className="w-full px-4 py-2.5 rounded-2xl bg-zinc-100/80 dark:bg-zinc-950 border border-transparent focus:border-amber-500/60 focus:bg-white dark:focus:bg-zinc-900 text-sm font-black tabular-nums focus:outline-none focus:ring-2 focus:ring-amber-500/20 transition-all"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-zinc-600 dark:text-zinc-400 mb-1">
                  Título Comercial *
                </label>
                <input
                  type="text"
                  required
                  placeholder="Ej. 20% Dscto. Noches de Pizza"
                  value={cpnTitle}
                  onChange={e => setCpnTitle(e.target.value)}
                  className="w-full px-4 py-2.5 rounded-2xl bg-zinc-100/80 dark:bg-zinc-950 border border-transparent focus:border-amber-500/60 focus:bg-white dark:focus:bg-zinc-900 text-sm font-semibold focus:outline-none focus:ring-2 focus:ring-amber-500/20 transition-all"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-zinc-600 dark:text-zinc-400 mb-1">
                  Descripción
                </label>
                <input
                  type="text"
                  placeholder="Condiciones breves visibles para el cliente"
                  value={cpnDesc}
                  onChange={e => setCpnDesc(e.target.value)}
                  className="w-full px-4 py-2.5 rounded-2xl bg-zinc-100/80 dark:bg-zinc-950 border border-transparent focus:border-amber-500/60 focus:bg-white dark:focus:bg-zinc-900 text-xs focus:outline-none focus:ring-2 focus:ring-amber-500/20 transition-all"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-zinc-600 dark:text-zinc-400 mb-1">
                    Compra Mín. (S/)
                  </label>
                  <input
                    type="number"
                    min={0}
                    step="1"
                    value={cpnMinOrder}
                    onChange={e => setCpnMinOrder(Number(e.target.value))}
                    className="w-full px-4 py-2.5 rounded-2xl bg-zinc-100/80 dark:bg-zinc-950 border border-transparent focus:border-amber-500/60 focus:bg-white dark:focus:bg-zinc-900 text-sm font-bold tabular-nums focus:outline-none focus:ring-2 focus:ring-amber-500/20 transition-all"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-zinc-600 dark:text-zinc-400 mb-1">
                    Límite Usos (Opc.)
                  </label>
                  <input
                    type="number"
                    min={1}
                    placeholder="Ilimitado"
                    value={cpnUsageLimit}
                    onChange={e => setCpnUsageLimit(e.target.value)}
                    className="w-full px-4 py-2.5 rounded-2xl bg-zinc-100/80 dark:bg-zinc-950 border border-transparent focus:border-amber-500/60 focus:bg-white dark:focus:bg-zinc-900 text-sm font-bold tabular-nums focus:outline-none focus:ring-2 focus:ring-amber-500/20 transition-all"
                  />
                </div>
              </div>
            </div>

            <div className="px-6 py-4 border-t border-zinc-200/80 dark:border-zinc-800 flex items-center justify-end gap-2.5">
              <button
                type="button"
                onClick={() => setIsCouponModalOpen(false)}
                className="px-5 py-2.5 rounded-full bg-zinc-100 dark:bg-zinc-800 hover:bg-zinc-200 dark:hover:bg-zinc-700 text-zinc-700 dark:text-zinc-300 text-xs font-bold whitespace-nowrap shrink-0 transition-colors"
              >
                Cancelar
              </button>
              <button
                type="submit"
                className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-full bg-amber-500 hover:bg-amber-400 text-zinc-950 text-xs font-bold whitespace-nowrap shrink-0 shadow-sm transition-colors"
              >
                <Check className="w-4 h-4" />
                <span>Guardar Cupón</span>
              </button>
            </div>
          </form>
        </div>
      )}

      {/* MODAL CREAR / EDITAR PREMIO DE PUNTOS (MD3, sin dropdowns) */}
      {isRewardModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs p-4">
          <form
            onSubmit={handleSaveRewardForm}
            className="w-full max-w-xl rounded-3xl bg-white dark:bg-zinc-900 border border-zinc-200/80 dark:border-zinc-800 shadow-2xl overflow-hidden"
          >
            <div className="px-6 py-4 border-b border-zinc-200/80 dark:border-zinc-800 flex items-center justify-between">
              <h3 className="text-base font-bold text-zinc-950 dark:text-white">
                {editingRewardId ? 'Editar Premio de Puntos' : 'Nuevo Premio Canjeable'}
              </h3>
              <button
                type="button"
                onClick={() => setIsRewardModalOpen(false)}
                className="p-2 rounded-full text-zinc-500 hover:bg-zinc-100 dark:hover:bg-zinc-800 transition-colors"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-6 space-y-4 max-h-[75vh] overflow-y-auto">
              {/* Tipo de Beneficio como tarjetas MD3 (sin dropdown) */}
              <div>
                <label className="block text-xs font-bold text-zinc-600 dark:text-zinc-400 mb-2">
                  Tipo de Beneficio
                </label>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                  {(
                    [
                      { id: 'free_product', title: 'Producto Gratis', desc: 'S/ 0.00 en pedido' },
                      { id: 'fixed_discount', title: 'Bono en Soles', desc: 'Crédito a favor' },
                      { id: 'percentage_discount', title: 'Descuento %', desc: 'Dscto. en carrito' },
                    ] as { id: RewardBenefitType; title: string; desc: string }[]
                  ).map(opt => {
                    const active = rewType === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => setRewType(opt.id)}
                        className={`p-3 rounded-2xl border text-left transition-all ${
                          active
                            ? 'border-amber-500 bg-amber-500/12 text-zinc-950 dark:text-white ring-2 ring-amber-500/20'
                            : 'border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-950 text-zinc-600 dark:text-zinc-400 hover:border-zinc-300 dark:hover:border-zinc-700'
                        }`}
                      >
                        <span className="flex items-center justify-between gap-1 text-xs font-bold">
                          <span>{opt.title}</span>
                          {active && <Check className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400 shrink-0" />}
                        </span>
                        <span className="block text-[10px] opacity-75 mt-0.5">{opt.desc}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="grid grid-cols-4 gap-3">
                <div>
                  <label className="block text-xs font-bold text-zinc-600 dark:text-zinc-400 mb-1">
                    {rewType === 'free_product' ? 'Imagen' : 'Ícono'}
                  </label>
                  {rewType === 'free_product' ? (
                    <div className="relative h-[44px] w-full">
                      <label className="h-full w-full rounded-2xl bg-zinc-100/80 dark:bg-zinc-950 border border-dashed border-zinc-300 dark:border-zinc-700 hover:border-amber-500 flex items-center justify-center cursor-pointer overflow-hidden transition-colors">
                        {rewImageUrl ? (
                          <img src={rewImageUrl} alt="Vista previa" className="h-full w-full object-cover" />
                        ) : (
                          <span className="inline-flex items-center gap-1 text-[11px] font-bold text-zinc-500">
                            <Upload className="w-3.5 h-3.5" />
                            Subir
                          </span>
                        )}
                        <input
                          type="file"
                          accept="image/*"
                          className="hidden"
                          onChange={e => {
                            const file = e.target.files?.[0];
                            if (!file) return;
                            const reader = new FileReader();
                            reader.onload = ev => {
                              if (ev.target?.result) {
                                setRewImageUrl(String(ev.target.result));
                              }
                            };
                            reader.readAsDataURL(file);
                            e.target.value = '';
                          }}
                        />
                      </label>
                      {rewImageUrl && (
                        <button
                          type="button"
                          onClick={() => setRewImageUrl('')}
                          title="Quitar imagen"
                          className="absolute -top-1.5 -right-1.5 h-5 w-5 rounded-full bg-zinc-900 text-white flex items-center justify-center shadow hover:bg-rose-600"
                        >
                          <X className="w-3 h-3" />
                        </button>
                      )}
                    </div>
                  ) : (
                    <input
                      type="text"
                      value={rewIcon}
                      onChange={e => setRewIcon(e.target.value)}
                      className="w-full h-[44px] px-3 rounded-2xl bg-zinc-100/80 dark:bg-zinc-950 border border-transparent focus:border-amber-500/60 text-center text-lg focus:outline-none focus:ring-2 focus:ring-amber-500/20"
                    />
                  )}
                </div>
                <div className="col-span-3">
                  <label className="block text-xs font-bold text-zinc-600 dark:text-zinc-400 mb-1">
                    Nombre del Premio *
                  </label>
                  <input
                    type="text"
                    required
                    placeholder="Ej. Pizza Personal Clásica Gratis"
                    value={rewTitle}
                    onChange={e => setRewTitle(e.target.value)}
                    className="w-full px-4 py-2.5 rounded-2xl bg-zinc-100/80 dark:bg-zinc-950 border border-transparent focus:border-amber-500/60 focus:bg-white dark:focus:bg-zinc-900 text-sm font-bold focus:outline-none focus:ring-2 focus:ring-amber-500/20 transition-all"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-zinc-600 dark:text-zinc-400 mb-1">Descripción</label>
                <input
                  type="text"
                  placeholder="Detalle del premio al alcanzar la meta de puntos"
                  value={rewDesc}
                  onChange={e => setRewDesc(e.target.value)}
                  className="w-full px-4 py-2.5 rounded-2xl bg-zinc-100/80 dark:bg-zinc-950 border border-transparent focus:border-amber-500/60 focus:bg-white dark:focus:bg-zinc-900 text-xs focus:outline-none focus:ring-2 focus:ring-amber-500/20 transition-all"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-zinc-600 dark:text-zinc-400 mb-1">
                    Costo en Puntos *
                  </label>
                  <input
                    type="number"
                    min={1}
                    required
                    value={rewPointsCost}
                    onChange={e => setRewPointsCost(Number(e.target.value))}
                    className="w-full px-4 py-2.5 rounded-2xl bg-zinc-100/80 dark:bg-zinc-950 border border-transparent focus:border-amber-500/60 focus:bg-white dark:focus:bg-zinc-900 text-sm font-black tabular-nums focus:outline-none focus:ring-2 focus:ring-amber-500/20 transition-all"
                  />
                </div>

                {rewType !== 'free_product' && (
                  <div>
                    <label className="block text-xs font-bold text-zinc-600 dark:text-zinc-400 mb-1">
                      {rewType === 'percentage_discount' ? 'Descuento (%) *' : 'Crédito a favor (S/) *'}
                    </label>
                    <input
                      type="number"
                      min={1}
                      step="0.5"
                      required
                      value={rewValue}
                      onChange={e => setRewValue(Number(e.target.value))}
                      className="w-full px-4 py-2.5 rounded-2xl bg-zinc-100/80 dark:bg-zinc-950 border border-transparent focus:border-amber-500/60 focus:bg-white dark:focus:bg-zinc-900 text-sm font-black tabular-nums focus:outline-none focus:ring-2 focus:ring-amber-500/20 transition-all"
                    />
                  </div>
                )}
              </div>

              {/* Selector visual de Producto vinculado (buscador tipo AJAX, sin dropdown) */}
              {rewType === 'free_product' && (() => {
                const selectedLinkedProduct = products.find(p => p.id === rewLinkedProductId) || null;
                const ajaxMatches = debouncedRewProductQuery
                  ? products
                      .filter(p => p.name.toLowerCase().includes(debouncedRewProductQuery))
                      .slice(0, 8)
                  : [];
                const previewImg = rewImageUrl || selectedLinkedProduct?.imageUrl || '';
                const previewTitle = rewTitle.trim() || selectedLinkedProduct?.name || 'Nombre del premio gratis';
                const previewDesc =
                  rewDesc.trim() || `Canjeable con ${Math.max(1, rewPointsCost || 1)} ${rewPointsCost === 1 ? 'punto' : 'puntos'} acumulados.`;

                return (
                  <div className="space-y-3">
                    <div className="space-y-2">
                      <div className="flex items-center justify-between gap-2">
                        <label className="text-xs font-bold text-zinc-600 dark:text-zinc-400">
                          Producto vinculado (opcional)
                        </label>
                        {selectedLinkedProduct && (
                          <button
                            type="button"
                            onClick={() => setRewLinkedProductId('')}
                            className="text-[11px] font-bold text-amber-600 dark:text-amber-400 hover:underline"
                          >
                            Quitar vínculo
                          </button>
                        )}
                      </div>

                      <div className="relative">
                        {isSearchingRewProducts ? (
                          <Loader2 className="w-3.5 h-3.5 text-amber-500 absolute left-3.5 top-1/2 -translate-y-1/2 animate-spin" />
                        ) : (
                          <Search className="w-3.5 h-3.5 text-zinc-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                        )}
                        <input
                          type="text"
                          value={rewProductQuery}
                          onChange={e => setRewProductQuery(e.target.value)}
                          placeholder="Escribe para buscar un producto de la carta..."
                          className="w-full pl-9 pr-9 py-2.5 rounded-full bg-zinc-100/80 dark:bg-zinc-950 border border-transparent focus:border-amber-500/60 focus:bg-white dark:focus:bg-zinc-900 text-xs focus:outline-none focus:ring-2 focus:ring-amber-500/20 transition-all"
                        />
                        {rewProductQuery && (
                          <button
                            type="button"
                            onClick={() => setRewProductQuery('')}
                            aria-label="Limpiar búsqueda"
                            className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 rounded-full text-zinc-400 hover:text-zinc-700 dark:hover:text-zinc-200 hover:bg-zinc-200/70 dark:hover:bg-zinc-800"
                          >
                            <X className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>

                      {selectedLinkedProduct && !rewProductQuery.trim() && (
                        <div className="flex items-center justify-between gap-2 px-3 py-2 rounded-2xl bg-amber-500/10 border border-amber-500/30">
                          <div className="flex items-center gap-2 min-w-0">
                            {selectedLinkedProduct.imageUrl ? (
                              <img
                                src={selectedLinkedProduct.imageUrl}
                                alt={selectedLinkedProduct.name}
                                className="w-8 h-8 rounded-xl object-cover shrink-0"
                              />
                            ) : (
                              <span className="w-8 h-8 rounded-xl bg-amber-500/20 flex items-center justify-center shrink-0">
                                <Pizza className="w-4 h-4 text-amber-600" />
                              </span>
                            )}
                            <div className="min-w-0">
                              <span className="block text-xs font-bold text-zinc-900 dark:text-white truncate">
                                {selectedLinkedProduct.name}
                              </span>
                              <span className="block text-[10px] text-amber-700 dark:text-amber-300 font-semibold">
                                Vinculado al premio
                              </span>
                            </div>
                          </div>
                          <Check className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0" />
                        </div>
                      )}

                      {rewProductQuery.trim() && (
                        <div className="max-h-36 overflow-y-auto grid grid-cols-1 sm:grid-cols-2 gap-1.5 pr-1">
                          {isSearchingRewProducts ? (
                            <div className="col-span-full py-3 text-center text-[11px] text-zinc-500">
                              Buscando productos...
                            </div>
                          ) : ajaxMatches.length === 0 ? (
                            <div className="col-span-full py-3 text-center text-[11px] text-zinc-500">
                              No se encontraron productos para “{rewProductQuery.trim()}”.
                            </div>
                          ) : (
                            ajaxMatches.map(p => {
                              const selected = rewLinkedProductId === p.id;
                              return (
                                <button
                                  key={p.id}
                                  type="button"
                                  onClick={() => {
                                    setRewLinkedProductId(p.id);
                                    if (!rewImageUrl && p.imageUrl) {
                                      setRewImageUrl(p.imageUrl);
                                    }
                                    setRewProductQuery('');
                                  }}
                                  className={`flex items-center gap-2 p-2 rounded-2xl border text-left transition-all ${
                                    selected
                                      ? 'border-amber-500 bg-amber-500/12 text-zinc-950 dark:text-white'
                                      : 'border-zinc-200/80 dark:border-zinc-800 bg-zinc-50/70 dark:bg-zinc-950/60 text-zinc-700 dark:text-zinc-300 hover:border-amber-400'
                                  }`}
                                >
                                  {p.imageUrl ? (
                                    <img
                                      src={p.imageUrl}
                                      alt={p.name}
                                      className="w-8 h-8 rounded-xl object-cover shrink-0"
                                    />
                                  ) : (
                                    <span className="w-8 h-8 rounded-xl bg-zinc-200 dark:bg-zinc-800 flex items-center justify-center shrink-0">
                                      <Pizza className="w-3.5 h-3.5 text-zinc-500" />
                                    </span>
                                  )}
                                  <span className="text-[11px] font-bold truncate flex-1">{p.name}</span>
                                </button>
                              );
                            })
                          )}
                        </div>
                      )}
                    </div>

                    {/* Previsualización en card del Premio Producto Gratis */}
                    <div className="space-y-1.5">
                      <span className="block text-[11px] font-bold text-zinc-500 dark:text-zinc-400">
                        Vista previa del premio
                      </span>
                      <div className="rounded-2xl border border-zinc-200/80 dark:border-zinc-800 bg-zinc-50/80 dark:bg-zinc-950/70 p-3.5 flex items-center gap-3.5">
                        {previewImg ? (
                          <img
                            src={previewImg}
                            alt={previewTitle}
                            className="w-16 h-16 rounded-2xl object-cover border border-amber-500/30 bg-white dark:bg-zinc-900 shrink-0"
                          />
                        ) : (
                          <div className="w-16 h-16 rounded-2xl bg-amber-500/15 border border-dashed border-amber-500/40 flex items-center justify-center shrink-0">
                            <ImageIcon className="w-6 h-6 text-amber-600 dark:text-amber-400" />
                          </div>
                        )}
                        <div className="min-w-0 flex-1 space-y-1">
                          <div className="flex items-start justify-between gap-2">
                            <h4 className="text-sm font-bold text-zinc-950 dark:text-white truncate">
                              {previewTitle}
                            </h4>
                            <span className="px-2.5 py-0.5 rounded-full bg-zinc-950 dark:bg-amber-500 text-white dark:text-zinc-950 text-[10px] font-black tabular-nums whitespace-nowrap shrink-0">
                              {Math.max(1, rewPointsCost || 1)} {rewPointsCost === 1 ? 'pt' : 'pts'}
                            </span>
                          </div>
                          <p className="text-[11px] text-zinc-500 dark:text-zinc-400 line-clamp-2">
                            {previewDesc}
                          </p>
                          <span className="inline-flex items-center px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 text-[10px] font-bold">
                            Producto gratis (S/ 0.00)
                          </span>
                        </div>
                      </div>
                    </div>
                  </div>
                );
              })()}

              <p className="text-[11px] text-zinc-600 dark:text-zinc-400 bg-zinc-100/70 dark:bg-zinc-950 rounded-2xl px-4 py-2.5">
                {rewType === 'free_product'
                  ? 'No descuenta dinero del carrito. Al canjearse se añade como producto gratis (S/ 0.00) en el pedido.'
                  : rewType === 'fixed_discount'
                  ? 'Funciona como crédito a favor en S/ que el cliente aplica para reducir el total a pagar.'
                  : 'Se aplica como porcentaje de descuento sobre el subtotal del carrito.'}
              </p>
            </div>

            <div className="px-6 py-4 border-t border-zinc-200/80 dark:border-zinc-800 flex items-center justify-end gap-2.5">
              <button
                type="button"
                onClick={() => setIsRewardModalOpen(false)}
                className="px-5 py-2.5 rounded-full bg-zinc-100 dark:bg-zinc-800 hover:bg-zinc-200 dark:hover:bg-zinc-700 text-zinc-700 dark:text-zinc-300 text-xs font-bold whitespace-nowrap shrink-0 transition-colors"
              >
                Cancelar
              </button>
              <button
                type="submit"
                className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-full bg-amber-500 hover:bg-amber-400 text-zinc-950 text-xs font-bold whitespace-nowrap shrink-0 shadow-sm transition-colors"
              >
                <Check className="w-4 h-4" />
                <span>Guardar Premio</span>
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
