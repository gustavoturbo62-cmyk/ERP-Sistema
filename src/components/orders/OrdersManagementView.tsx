import React, { useState, useEffect, useRef, useId, useMemo } from 'react';
import { Order, OrderChannel, OrderStatus } from '../../types/catalog';
import { useOrderCatalog } from '../../context/OrderCatalogContext';
import { useSettings } from '../../context/SettingsContext';
import { resolveOperationsWorkflow } from '../../utils/businessVerticals';
import { useRBAC } from '../../context/RBACContext';
import { ThermalTicketBuilderModal } from '../pos/ThermalTicketBuilderModal';
import { buildLiveBusinessProfile, printThermalTicket } from '../../utils/thermalPrinter';
import { OrderDeleteTotpModal } from './OrderDeleteTotpModal';
import { ImageLightboxModal } from '../common/ImageLightboxModal';
import { OrderItemBreakdown } from '../common/OrderItemBreakdown';
import { M3DatePicker } from '../common/M3DatePicker';
import {
  ActiveFilterToken,
  FilterChipBar,
  SegmentedViewSwitch,
  StatusDot,
  StatusTone,
} from '../common/DesignPrimitives';
import {
  ClipboardList,
  Search,
  Store,
  UtensilsCrossed,
  ShoppingBag,
  Bike,
  Globe2,
  MessageCircle,
  CheckCircle2,
  XCircle,
  Eye,
  X,
  MapPin,
  Clock,
  Smartphone,
  Printer,
  Flame,
  Camera,
  SlidersHorizontal,
  RotateCcw,
  ChevronDown,
  ChevronUp,
  Calendar,
  Trash2,
  ShieldCheck,
  Copy,
  Check,
  Phone,
  Mail,
  Receipt,
  CreditCard,
  List,
  Columns3,
  ArrowRight,
} from 'lucide-react';

const STATUS_OPTIONS: { value: OrderStatus; label: string; dotClass: string }[] = [
  { value: 'recibido', label: 'Recibido', dotClass: 'bg-sky-500' },
  { value: 'en_cocina', label: 'Preparando', dotClass: 'bg-amber-500' },
  { value: 'en_horno', label: 'En horno', dotClass: 'bg-orange-500' },
  { value: 'listo', label: 'Listo', dotClass: 'bg-teal-500' },
  { value: 'en_ruta', label: 'En ruta', dotClass: 'bg-indigo-500' },
  { value: 'entregado', label: 'Entregado', dotClass: 'bg-emerald-500' },
  { value: 'cancelado', label: 'Cancelado', dotClass: 'bg-zinc-400' },
];

type DatePreset = 'all' | 'today' | 'yesterday' | 'last7' | 'month' | 'custom';
type StatusTab = 'all' | 'active' | 'ready' | 'delivered' | 'cancelled';

function formatLocalIsoDate(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function getOrderLocalIsoDate(createdAt: string): string {
  const parsed = new Date(createdAt);
  if (Number.isNaN(parsed.getTime())) {
    return createdAt.slice(0, 10);
  }
  return formatLocalIsoDate(parsed);
}

function formatOrderTimestamp(createdAt: string): string {
  const parsed = new Date(createdAt);
  if (Number.isNaN(parsed.getTime())) return createdAt;

  const todayIso = formatLocalIsoDate(new Date());
  const yesterday = new Date();
  yesterday.setDate(yesterday.getDate() - 1);
  const yesterdayIso = formatLocalIsoDate(yesterday);
  const orderIso = formatLocalIsoDate(parsed);

  const time = parsed.toLocaleTimeString('es-PE', {
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  });

  if (orderIso === todayIso) return `Hoy, ${time}`;
  if (orderIso === yesterdayIso) return `Ayer, ${time}`;

  const datePart = parsed.toLocaleDateString('es-PE', {
    day: '2-digit',
    month: 'short',
  });
  return `${datePart}, ${time}`;
}

function formatPaymentMethod(method: string): string {
  const map: Record<string, string> = {
    efectivo: 'Efectivo',
    yape_plin: 'Yape / Plin',
    tarjeta: 'Tarjeta',
    culqi: 'Culqi',
    mercadopago: 'Mercado Pago',
    flow: 'Flow Perú',
    transferencia: 'Transferencia',
    mixto: 'Mixto',
  };
  return map[method] || method.replace('_', ' ');
}

export const OrdersManagementView: React.FC = () => {
  const { orders, updateOrderStatus, markOrderPaid, deleteOrder, lastRealtimeSyncAt } =
    useOrderCatalog();
  const {
    activeTenant,
    branchScope,
    tenants,
    switchTenant,
    companyInfo,
    customization,
    openNoticeModal,
    dispatchToast,
    logAuditEvent,
  } = useSettings();
  const operationsWorkflow = resolveOperationsWorkflow(customization);
  const statusOptions = useMemo(() => {
    const list: { value: OrderStatus; label: string; dotClass: string }[] = [
      { value: 'recibido', label: 'Recibido', dotClass: 'bg-sky-500' },
      { value: 'en_cocina', label: operationsWorkflow.stage1.shortLabel, dotClass: 'bg-amber-500' },
    ];
    if (operationsWorkflow.stage2.enabled) {
      list.push({
        value: 'en_horno',
        label: operationsWorkflow.stage2.shortLabel,
        dotClass: 'bg-orange-500',
      });
    }
    list.push(
      { value: 'listo', label: 'Listo', dotClass: 'bg-teal-500' },
      { value: 'en_ruta', label: 'En ruta', dotClass: 'bg-indigo-500' },
      { value: 'entregado', label: 'Entregado', dotClass: 'bg-emerald-500' },
      { value: 'cancelado', label: 'Cancelado', dotClass: 'bg-zinc-400' }
    );
    return list;
  }, [operationsWorkflow]);
  const { currentUser } = useRBAC();

  const [selectedBranch, setSelectedBranch] = useState<string>(
    branchScope === 'consolidated' ? 'all' : activeTenant.id
  );
  const [channelFilter, setChannelFilter] = useState<
    'all' | OrderChannel | 'source:whatsapp' | 'source:facebook' | 'source:instagram'
  >('all');
  const [statusTab, setStatusTab] = useState<StatusTab>('all');
  const [statusFilter, setStatusFilter] = useState<'all' | OrderStatus>('all');
  const [searchQuery, setSearchQuery] = useState('');

  // Direct date filtering state
  const [datePreset, setDatePreset] = useState<DatePreset>('all');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [showMobileDateRange, setShowMobileDateRange] = useState(false);

  const [driverFilter, setDriverFilter] = useState('all');
  const [hourRangeFilter, setHourRangeFilter] = useState('all');

  const [inspectedOrderId, setInspectedOrderId] = useState<string | null>(null);
  const [copiedRef, setCopiedRef] = useState(false);
  const [orderPendingDelete, setOrderPendingDelete] = useState<Order | null>(null);
  const [isThermalModalOpen, setIsThermalModalOpen] = useState(false);
  const [isFiltersOpen, setIsFiltersOpen] = useState(false);
  const [showBreakdown, setShowBreakdown] = useState(false);
  const [viewMode, setViewMode] = useState<'list' | 'board'>('list');
  const [draggingOrderId, setDraggingOrderId] = useState<string | null>(null);
  const [dragOverColumn, setDragOverColumn] = useState<OrderStatus | null>(null);

  const [lightboxState, setLightboxState] = useState<{
    isOpen: boolean;
    imageUrl: string | null;
    title: string;
    subtitle?: string;
    metadata?: {
      capturedAt?: string;
      operatorOrDriver?: string;
      stageLabel?: string;
    };
  }>({
    isOpen: false,
    imageUrl: null,
    title: '',
  });

  const inspectedOrder = useMemo(
    () => (inspectedOrderId ? orders.find((o) => o.id === inspectedOrderId) || null : null),
    [orders, inspectedOrderId]
  );

  const availableDrivers = useMemo(() => {
    const set = new Set<string>();
    orders.forEach((o) => {
      if (o.assignedDriverName) set.add(o.assignedDriverName);
      if (o.pickupProofDriverName) set.add(o.pickupProofDriverName);
      if (o.deliveryProofDriverName) set.add(o.deliveryProofDriverName);
      if (o.deliveryAuthorizedBy) set.add(o.deliveryAuthorizedBy);
    });
    return Array.from(set).filter(Boolean);
  }, [orders]);

  const inspectDialogRef = useRef<HTMLDialogElement>(null);
  const inspectTitleId = useId();

  useEffect(() => {
    setSelectedBranch(branchScope === 'consolidated' ? 'all' : activeTenant.id);
  }, [activeTenant.id, branchScope]);

  useEffect(() => {
    const dialog = inspectDialogRef.current;
    if (!dialog) return;
    if (inspectedOrder) {
      if (!dialog.open) dialog.showModal();
    } else if (dialog.open) {
      dialog.close();
    }
  }, [inspectedOrder]);

  const applyDatePreset = (preset: DatePreset) => {
    setDatePreset(preset);
    const now = new Date();
    const today = formatLocalIsoDate(now);

    if (preset === 'all') {
      setStartDate('');
      setEndDate('');
      return;
    }
    if (preset === 'today') {
      setStartDate(today);
      setEndDate(today);
      return;
    }
    if (preset === 'yesterday') {
      const y = new Date(now);
      y.setDate(y.getDate() - 1);
      const yIso = formatLocalIsoDate(y);
      setStartDate(yIso);
      setEndDate(yIso);
      return;
    }
    if (preset === 'last7') {
      const start = new Date(now);
      start.setDate(start.getDate() - 6);
      setStartDate(formatLocalIsoDate(start));
      setEndDate(today);
      return;
    }
    if (preset === 'month') {
      const firstDay = new Date(now.getFullYear(), now.getMonth(), 1);
      setStartDate(formatLocalIsoDate(firstDay));
      setEndDate(today);
    }
  };

  const handleManualStartDate = (value: string) => {
    setStartDate(value);
    setDatePreset(value || endDate ? 'custom' : 'all');
  };

  const handleManualEndDate = (value: string) => {
    setEndDate(value);
    setDatePreset(startDate || value ? 'custom' : 'all');
  };

  const getBranchName = (tenantId: string) => {
    const found = tenants.find((t) => t.id === tenantId);
    return found ? found.name.replace('Gastro - ', '') : tenantId;
  };

  // Base filtered list (branch, channel, date, driver, shift, search) — used to compute status tab counts
  const baseFilteredOrders = useMemo(() => {
    return orders.filter((o) => {
      if (selectedBranch !== 'all' && o.tenantId !== selectedBranch) return false;
      if (channelFilter !== 'all') {
        if (channelFilter === 'source:facebook' && o.sourceChannel !== 'facebook') return false;
        if (channelFilter === 'source:instagram' && o.sourceChannel !== 'instagram') return false;
        if (channelFilter === 'source:whatsapp' && o.sourceChannel !== 'whatsapp') return false;
        if (!channelFilter.startsWith('source:') && o.channel !== channelFilter) {
          return false;
        }
      }
      if (startDate || endDate) {
        const orderDate = getOrderLocalIsoDate(o.createdAt);
        if (startDate && orderDate < startDate) return false;
        if (endDate && orderDate > endDate) return false;
      }
      if (driverFilter !== 'all') {
        const match =
          o.assignedDriverName === driverFilter ||
          o.pickupProofDriverName === driverFilter ||
          o.deliveryProofDriverName === driverFilter ||
          o.deliveryAuthorizedBy === driverFilter;
        if (!match) return false;
      }
      if (hourRangeFilter !== 'all') {
        const hour = new Date(o.createdAt).getHours();
        if (hourRangeFilter === 'morning' && (hour < 6 || hour >= 14)) return false;
        if (hourRangeFilter === 'afternoon' && (hour < 14 || hour >= 19)) return false;
        if (hourRangeFilter === 'night' && hour < 19 && hour >= 6) return false;
      }
      if (!searchQuery.trim()) return true;
      const q = searchQuery.trim().toLowerCase();
      return (
        o.orderNumber.toLowerCase().includes(q) ||
        o.customerName.toLowerCase().includes(q) ||
        (o.customerDni && o.customerDni.toLowerCase().includes(q)) ||
        (o.tableNumber && o.tableNumber.toLowerCase().includes(q)) ||
        (o.deliveryAddress && o.deliveryAddress.toLowerCase().includes(q)) ||
        (o.assignedDriverName && o.assignedDriverName.toLowerCase().includes(q)) ||
        (o.deliveryAuthorizedBy && o.deliveryAuthorizedBy.toLowerCase().includes(q))
      );
    });
  }, [
    orders,
    selectedBranch,
    channelFilter,
    startDate,
    endDate,
    driverFilter,
    hourRangeFilter,
    searchQuery,
  ]);

  const statusCounts = useMemo(() => {
    let active = 0;
    let ready = 0;
    let delivered = 0;
    let cancelled = 0;

    for (const o of baseFilteredOrders) {
      if (o.status === 'recibido' || o.status === 'en_cocina' || o.status === 'en_horno') {
        active += 1;
      } else if (o.status === 'listo' || o.status === 'en_ruta') {
        ready += 1;
      } else if (o.status === 'entregado') {
        delivered += 1;
      } else if (o.status === 'cancelado') {
        cancelled += 1;
      }
    }

    return {
      all: baseFilteredOrders.length,
      active,
      ready,
      delivered,
      cancelled,
    };
  }, [baseFilteredOrders]);

  // Final filtered list after status tab & drawer status selector
  const filteredOrders = useMemo(() => {
    return baseFilteredOrders.filter((o) => {
      if (statusFilter !== 'all' && o.status !== statusFilter) return false;
      if (statusTab === 'active') {
        return o.status === 'recibido' || o.status === 'en_cocina' || o.status === 'en_horno';
      }
      if (statusTab === 'ready') {
        return o.status === 'listo' || o.status === 'en_ruta';
      }
      if (statusTab === 'delivered') {
        return o.status === 'entregado';
      }
      if (statusTab === 'cancelled') {
        return o.status === 'cancelado';
      }
      return true;
    });
  }, [baseFilteredOrders, statusFilter, statusTab]);

  const advancedFiltersCount = [
    channelFilter !== 'all',
    statusFilter !== 'all',
    driverFilter !== 'all',
    hourRangeFilter !== 'all',
  ].filter(Boolean).length;

  const hasAnyFilter =
    advancedFiltersCount > 0 ||
    Boolean(startDate) ||
    Boolean(endDate) ||
    statusTab !== 'all' ||
    Boolean(searchQuery.trim());

  const resetAllFilters = () => {
    setChannelFilter('all');
    setStatusFilter('all');
    setStatusTab('all');
    setDatePreset('all');
    setStartDate('');
    setEndDate('');
    setShowMobileDateRange(false);
    setDriverFilter('all');
    setHourRangeFilter('all');
    setSearchQuery('');
  };

  const activeValidOrders = filteredOrders.filter((o) => o.status !== 'cancelado');
  const totalRevenue = activeValidOrders.reduce((acc, o) => acc + o.total, 0);
  const totalSubtotal = activeValidOrders.reduce((acc, o) => acc + (o.subtotal ?? o.total), 0);
  const totalDeliveryFees = activeValidOrders.reduce((acc, o) => acc + (o.deliveryFee || 0), 0);
  const totalDiscounts = activeValidOrders.reduce((acc, o) => acc + (o.discount || 0), 0);
  const inProgressCount = filteredOrders.filter(
    (o) =>
      o.status === 'recibido' ||
      o.status === 'en_cocina' ||
      o.status === 'en_horno' ||
      o.status === 'listo' ||
      o.status === 'en_ruta'
  ).length;

  const handleCancelOrder = (order: Order) => {
    openNoticeModal({
      title: `¿Anular pedido ${order.orderNumber}?`,
      message: `El pedido de ${order.customerName} se marcará como cancelado en POS, Cocina KDS y Delivery en tiempo real.`,
      tone: 'danger',
      confirmLabel: 'Anular pedido',
      cancelLabel: 'Volver',
      onConfirm: () => updateOrderStatus(order.id, 'cancelado'),
    });
  };

  const handleAuthorizedDelete = (order: Order, authSource: 'master' | 'personal') => {
    deleteOrder(order.id);
    if (inspectedOrderId === order.id) {
      setInspectedOrderId(null);
    }
    const sourceLabel =
      authSource === 'master'
        ? 'Google Authenticator (Llave Maestra)'
        : 'Google Authenticator (Personal)';
    logAuditEvent(
      'fiscal',
      'critical',
      `Eliminación de pedido ${order.orderNumber}`,
      `${currentUser.name} eliminó el pedido ${order.orderNumber} de ${order.customerName} (S/ ${order.total.toFixed(2)}) mediante ${sourceLabel}.`
    );
    dispatchToast(
      `Pedido ${order.orderNumber} eliminado`,
      `Autorizado con ${sourceLabel} y registrado en auditoría.`,
      'success'
    );
  };

  const renderChannelTag = (order: Order) => {
    switch (order.channel) {
      case 'pos-salon':
        return (
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-xs font-medium bg-zinc-100 dark:bg-zinc-800 text-zinc-700 dark:text-zinc-300">
            <UtensilsCrossed className="w-3 h-3 text-zinc-500" strokeWidth={1.75} />
            <span>{order.tableNumber || 'Salón'}</span>
          </span>
        );
      case 'pos-takeaway':
        return (
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-xs font-medium bg-zinc-100 dark:bg-zinc-800 text-zinc-700 dark:text-zinc-300">
            <ShoppingBag className="w-3 h-3 text-zinc-500" strokeWidth={1.75} />
            <span>Para llevar</span>
          </span>
        );
      case 'pos-delivery':
        return (
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-xs font-medium bg-zinc-100 dark:bg-zinc-800 text-zinc-700 dark:text-zinc-300">
            <Bike className="w-3 h-3 text-zinc-500" strokeWidth={1.75} />
            <span>Delivery POS</span>
          </span>
        );
      case 'online': {
        if (order.sourceChannel === 'facebook') {
          return (
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-xs font-semibold bg-blue-50 dark:bg-blue-950/50 text-blue-700 dark:text-blue-300 border border-blue-200/80 dark:border-blue-800/60">
              <MessageCircle className="w-3 h-3 text-blue-600 dark:text-blue-400" strokeWidth={1.9} />
              <span>Facebook</span>
            </span>
          );
        }
        if (order.sourceChannel === 'instagram') {
          return (
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-xs font-semibold bg-pink-50 dark:bg-pink-950/50 text-pink-700 dark:text-pink-300 border border-pink-200/80 dark:border-pink-800/60">
              <MessageCircle className="w-3 h-3 text-pink-600 dark:text-pink-400" strokeWidth={1.9} />
              <span>Instagram</span>
            </span>
          );
        }
        if (order.sourceChannel === 'whatsapp') {
          return (
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-xs font-semibold bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 border border-emerald-200/80 dark:border-emerald-800/60">
              <MessageCircle className="w-3 h-3 text-emerald-600 dark:text-emerald-400" strokeWidth={1.9} />
              <span>WhatsApp</span>
            </span>
          );
        }
        return (
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-xs font-medium bg-zinc-100 dark:bg-zinc-800 text-zinc-700 dark:text-zinc-300">
            <Globe2 className="w-3 h-3 text-zinc-500" strokeWidth={1.75} />
            <span>Tienda web</span>
          </span>
        );
      }
      case 'kiosco-salon':
        return (
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-xs font-medium bg-zinc-100 dark:bg-zinc-800 text-zinc-700 dark:text-zinc-300">
            <Smartphone className="w-3 h-3 text-zinc-500" strokeWidth={1.75} />
            <span>Kiosco salón</span>
          </span>
        );
      case 'kiosco-takeaway':
        return (
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-xs font-medium bg-zinc-100 dark:bg-zinc-800 text-zinc-700 dark:text-zinc-300">
            <Smartphone className="w-3 h-3 text-zinc-500" strokeWidth={1.75} />
            <span>Kiosco llevar</span>
          </span>
        );
    }
  };

  const getStatusDotClass = (status: OrderStatus) => {
    return STATUS_OPTIONS.find((s) => s.value === status)?.dotClass || 'bg-zinc-400';
  };

  const getCustomerInitials = (name: string) => {
    const parts = name.trim().split(/\s+/).filter(Boolean);
    if (parts.length === 0) return 'CL';
    if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
    return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
  };

  const handleCopyReference = (text: string) => {
    if (typeof navigator !== 'undefined' && navigator.clipboard) {
      void navigator.clipboard.writeText(text).catch(() => {});
    }
    setCopiedRef(true);
    window.setTimeout(() => setCopiedRef(false), 1800);
  };

  const datePresets: { id: DatePreset; label: string }[] = [
    { id: 'today', label: 'Hoy' },
    { id: 'yesterday', label: 'Ayer' },
    { id: 'last7', label: '7 días' },
    { id: 'month', label: 'Este mes' },
    { id: 'all', label: 'Todo' },
  ];

  const statusTabs: { id: StatusTab; label: string; count: number }[] = [
    { id: 'all', label: 'Todos', count: statusCounts.all },
    { id: 'active', label: 'En cocina', count: statusCounts.active },
    { id: 'ready', label: 'Listos y ruta', count: statusCounts.ready },
    { id: 'delivered', label: 'Entregados', count: statusCounts.delivered },
    { id: 'cancelled', label: 'Cancelados', count: statusCounts.cancelled },
  ];

  return (
    <div className="w-full space-y-2.5 sm:space-y-4 touch-surface">
      {/* Compact Header Bar — collapses redundant title on mobile where topbar already shows "Pedidos" */}
      <div className="px-3 py-2 sm:px-4 sm:py-3 rounded-2xl bg-white dark:bg-zinc-900 border border-zinc-200/90 dark:border-zinc-800 flex items-center justify-between gap-2.5">
        <div className="hidden sm:flex items-center gap-3 min-w-0">
          <div className="w-9 h-9 rounded-xl bg-zinc-100 dark:bg-zinc-800/80 border border-zinc-200/70 dark:border-zinc-700/60 flex items-center justify-center shrink-0">
            <ClipboardList className="w-4 h-4 text-zinc-600 dark:text-zinc-300" strokeWidth={1.75} />
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-2.5">
              <h2 className="text-base sm:text-lg font-semibold text-zinc-950 dark:text-white truncate">
                Central de pedidos
              </h2>
              <span
                className="inline-flex items-center gap-1.5 text-xs text-zinc-500 dark:text-zinc-400 shrink-0"
                title={`Última sincronización: ${new Date(lastRealtimeSyncAt).toLocaleTimeString()}`}
              >
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
                <span>En vivo</span>
              </span>
            </div>
            <p className="text-xs text-zinc-500 dark:text-zinc-400 truncate">
              {selectedBranch === 'all'
                ? `Todas las sucursales · ${filteredOrders.length} pedidos`
                : `${getBranchName(selectedBranch)} · ${filteredOrders.length} pedidos`}
            </p>
          </div>
        </div>

        <div className="flex items-center justify-between sm:justify-end gap-2 w-full sm:w-auto shrink-0">
          <button
            type="button"
            onClick={() => setShowBreakdown((v) => !v)}
            className="h-9 px-3 rounded-xl bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 hover:bg-zinc-100 dark:hover:bg-zinc-800/70 text-xs font-medium text-zinc-800 dark:text-zinc-200 inline-flex items-center justify-between sm:justify-center gap-2 flex-1 sm:flex-initial whitespace-nowrap transition-colors active:scale-[0.98]"
          >
            <span className="inline-flex items-center gap-1.5 tabular-nums truncate">
              <span
                className="sm:hidden w-1.5 h-1.5 rounded-full bg-emerald-500 shrink-0"
                aria-hidden="true"
              />
              <span className="font-semibold text-zinc-950 dark:text-white">
                S/ {totalRevenue.toFixed(2)}
              </span>
              <span className="text-zinc-400">·</span>
              <span className="text-zinc-500 dark:text-zinc-400">{inProgressCount} en curso</span>
            </span>
            {showBreakdown ? (
              <ChevronUp className="w-3.5 h-3.5 text-zinc-400 shrink-0" />
            ) : (
              <ChevronDown className="w-3.5 h-3.5 text-zinc-400 shrink-0" />
            )}
          </button>

          <SegmentedViewSwitch
            value={viewMode}
            onChange={setViewMode}
            ariaLabel="Modo de vista de pedidos"
            options={[
              { value: 'list', label: 'Lista', icon: <List className="w-3.5 h-3.5" /> },
              { value: 'board', label: 'Tablero', icon: <Columns3 className="w-3.5 h-3.5" /> },
            ]}
          />

          <button
            type="button"
            onClick={() => setIsThermalModalOpen(true)}
            aria-label="Constructor de ticket térmico"
            title="Ticket térmico"
            className="h-9 px-2.5 sm:px-3 rounded-xl border border-zinc-200 dark:border-zinc-700 hover:bg-zinc-100 dark:hover:bg-zinc-800 text-xs font-medium text-zinc-700 dark:text-zinc-200 inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors active:scale-[0.98]"
          >
            <Printer className="w-3.5 h-3.5 text-zinc-500 dark:text-zinc-400" strokeWidth={1.75} />
            <span className="hidden sm:inline">Ticket térmico</span>
          </button>
        </div>
      </div>

      {/* Collapsible Financial Breakdown */}
      {showBreakdown && (
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 sm:gap-3">
          <div className="p-3 rounded-2xl bg-white dark:bg-zinc-900 border border-zinc-200/90 dark:border-zinc-800">
            <span className="text-[11px] sm:text-xs text-zinc-500 dark:text-zinc-400 block">
              Subtotal productos
            </span>
            <span className="text-sm sm:text-base font-semibold text-zinc-950 dark:text-white mt-0.5 block tabular-nums">
              S/ {totalSubtotal.toFixed(2)}
            </span>
          </div>
          <div className="p-3 rounded-2xl bg-white dark:bg-zinc-900 border border-zinc-200/90 dark:border-zinc-800">
            <span className="text-[11px] sm:text-xs text-zinc-500 dark:text-zinc-400 block">
              Fletes delivery
            </span>
            <span className="text-sm sm:text-base font-semibold text-zinc-950 dark:text-white mt-0.5 block tabular-nums">
              S/ {totalDeliveryFees.toFixed(2)}
            </span>
          </div>
          <div className="p-3 rounded-2xl bg-white dark:bg-zinc-900 border border-zinc-200/90 dark:border-zinc-800">
            <span className="text-[11px] sm:text-xs text-zinc-500 dark:text-zinc-400 block">
              Descuentos
            </span>
            <span className="text-sm sm:text-base font-semibold text-rose-600 dark:text-rose-400 mt-0.5 block tabular-nums">
              - S/ {totalDiscounts.toFixed(2)}
            </span>
          </div>
          <div className="p-3 rounded-2xl bg-white dark:bg-zinc-900 border border-zinc-200/90 dark:border-zinc-800">
            <span className="text-[11px] sm:text-xs text-zinc-500 dark:text-zinc-400 block">
              Total cobrado
            </span>
            <span className="text-sm sm:text-base font-semibold text-emerald-600 dark:text-emerald-400 mt-0.5 block tabular-nums">
              S/ {totalRevenue.toFixed(2)}
            </span>
          </div>
        </div>
      )}

      {/* Unified Control Bar: Search + Direct Date Filter + Status Tabs */}
      <div className="p-2.5 sm:p-3.5 rounded-2xl bg-white dark:bg-zinc-900 border border-zinc-200/90 dark:border-zinc-800 space-y-2 sm:space-y-3">
        {/* Row 1: Search & Filters — always on ONE row */}
        <div className="flex items-center gap-2">
          <div className="relative flex-1 min-w-0">
            <Search
              className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-zinc-400 pointer-events-none"
              strokeWidth={1.75}
            />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Buscar #pedido, cliente, DNI..."
              aria-label="Buscar pedido"
              className="w-full h-9 sm:h-10 pl-9 pr-3 rounded-xl bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 text-xs sm:text-sm text-zinc-900 dark:text-white placeholder:text-zinc-400 focus:outline-none focus:border-zinc-400 dark:focus:border-zinc-600 transition-colors"
            />
          </div>

          {hasAnyFilter && (
            <button
              type="button"
              onClick={resetAllFilters}
              aria-label="Limpiar filtros"
              title="Limpiar filtros"
              className="h-9 sm:h-10 px-2.5 sm:px-3 rounded-xl border border-zinc-200 dark:border-zinc-800 hover:bg-zinc-100 dark:hover:bg-zinc-800 text-xs font-medium text-zinc-600 dark:text-zinc-300 inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors active:scale-[0.98]"
            >
              <RotateCcw className="w-3.5 h-3.5" strokeWidth={1.75} />
              <span className="hidden sm:inline">Limpiar</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => setIsFiltersOpen(true)}
            aria-label="Más filtros"
            className="h-9 sm:h-10 px-2.5 sm:px-3.5 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 hover:bg-zinc-50 dark:hover:bg-zinc-800 text-xs font-medium text-zinc-800 dark:text-zinc-200 inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors active:scale-[0.98]"
          >
            <SlidersHorizontal className="w-3.5 h-3.5 text-zinc-500" strokeWidth={1.75} />
            <span className="hidden sm:inline">Más filtros</span>
            {advancedFiltersCount > 0 && (
              <span
                className="px-1.5 py-0.5 rounded-md text-[11px] font-mono tabular-nums text-white"
                style={{ backgroundColor: customization.primaryColor }}
              >
                {advancedFiltersCount}
              </span>
            )}
          </button>
        </div>

        {/* Row 2: Direct Date Presets + Compact Range Toggle on Mobile / Inline Inputs on Desktop */}
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-2 pt-2 border-t border-zinc-100 dark:border-zinc-800/80">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden min-w-0">
              <div className="inline-flex items-center p-0.5 rounded-xl bg-zinc-100 dark:bg-zinc-950 border border-zinc-200/70 dark:border-zinc-800">
                {datePresets.map((preset) => {
                  const isActive = datePreset === preset.id;
                  return (
                    <button
                      key={preset.id}
                      type="button"
                      onClick={() => {
                        applyDatePreset(preset.id);
                        setShowMobileDateRange(false);
                      }}
                      className={`px-2.5 py-1 rounded-lg text-xs font-medium whitespace-nowrap transition-colors ${
                        isActive
                          ? 'bg-white dark:bg-zinc-800 text-zinc-950 dark:text-white shadow-xs'
                          : 'text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-200'
                      }`}
                    >
                      {preset.label}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Mobile toggle for custom date range */}
            <button
              type="button"
              onClick={() => setShowMobileDateRange((v) => !v)}
              aria-expanded={showMobileDateRange || datePreset === 'custom'}
              className={`lg:hidden h-8 px-2.5 rounded-xl border text-xs font-medium inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors ${
                showMobileDateRange || datePreset === 'custom'
                  ? 'border-zinc-900 dark:border-zinc-200 bg-zinc-900 dark:bg-zinc-100 text-white dark:text-zinc-950'
                  : 'border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-950 text-zinc-700 dark:text-zinc-300'
              }`}
            >
              <Calendar className="w-3.5 h-3.5" strokeWidth={1.75} />
              <span>Rango</span>
            </button>
          </div>

          {/* Custom Date Range: always visible on desktop (lg:), collapsible on mobile */}
          <div
            className={`${
              showMobileDateRange || datePreset === 'custom' ? 'grid' : 'hidden'
            } lg:flex grid-cols-2 items-center gap-2`}
          >
            <div className="flex flex-col lg:flex-row lg:items-center gap-1 lg:gap-1.5 text-[11px] lg:text-xs text-zinc-500 dark:text-zinc-400 min-w-0">
              <span>Desde</span>
              <M3DatePicker
                value={startDate}
                variant="compact"
                allowClear
                placeholder="Desde"
                ariaLabel="Fecha desde"
                wrapperClassName="w-full lg:w-auto inline-flex"
                onChange={(val) => handleManualStartDate(val)}
                className="w-full lg:w-auto h-8 inline-flex items-center justify-between gap-1.5 px-2.5 rounded-lg bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 text-xs font-medium text-zinc-900 dark:text-white tabular-nums whitespace-nowrap hover:border-zinc-400 dark:hover:border-zinc-600"
              />
            </div>
            <div className="flex flex-col lg:flex-row lg:items-center gap-1 lg:gap-1.5 text-[11px] lg:text-xs text-zinc-500 dark:text-zinc-400 min-w-0">
              <span>Hasta</span>
              <M3DatePicker
                value={endDate}
                variant="compact"
                allowClear
                placeholder="Hasta"
                ariaLabel="Fecha hasta"
                wrapperClassName="w-full lg:w-auto inline-flex"
                onChange={(val) => handleManualEndDate(val)}
                className="w-full lg:w-auto h-8 inline-flex items-center justify-between gap-1.5 px-2.5 rounded-lg bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 text-xs font-medium text-zinc-900 dark:text-white tabular-nums whitespace-nowrap hover:border-zinc-400 dark:hover:border-zinc-600"
              />
            </div>
            {(startDate || endDate) && (
              <button
                type="button"
                onClick={() => {
                  applyDatePreset('all');
                  setShowMobileDateRange(false);
                }}
                aria-label="Quitar filtro de fecha"
                title="Quitar filtro de fecha"
                className="col-span-2 lg:col-span-1 h-7 lg:h-8 lg:w-8 px-2 lg:px-0 rounded-lg border border-zinc-200 dark:border-zinc-800 hover:bg-zinc-100 dark:hover:bg-zinc-800 text-xs text-zinc-500 hover:text-zinc-900 dark:hover:text-white inline-flex items-center justify-center gap-1 transition-colors"
              >
                <X className="w-3.5 h-3.5" />
                <span className="lg:hidden">Quitar fechas</span>
              </button>
            )}
          </div>
        </div>

        {/* Row 3: Quick Status Filter Chips + Active Filter Tokens (Maydin Reports style) */}
        <div className="pt-2 border-t border-erp-border">
          {(() => {
            const activeTokens: ActiveFilterToken[] = [];
            if (selectedBranch !== 'all' && branchScope === 'consolidated') {
              activeTokens.push({
                id: 'branch',
                label: `Sede: ${getBranchName(selectedBranch)}`,
                onRemove: () => setSelectedBranch('all'),
              });
            }
            if (channelFilter !== 'all') {
              activeTokens.push({
                id: 'channel',
                label: `Canal: ${channelFilter.replace('_', ' ')}`,
                onRemove: () => setChannelFilter('all'),
              });
            }
            if (datePreset !== 'all') {
              activeTokens.push({
                id: 'date',
                label: `Fecha: ${datePreset === 'custom' ? `${startDate || '...'} → ${endDate || '...'}` : datePreset}`,
                onRemove: () => {
                  setDatePreset('all');
                  setStartDate('');
                  setEndDate('');
                },
              });
            }
            if (driverFilter !== 'all') {
              activeTokens.push({
                id: 'driver',
                label: `Repartidor: ${driverFilter}`,
                onRemove: () => setDriverFilter('all'),
              });
            }
            if (searchQuery.trim()) {
              activeTokens.push({
                id: 'search',
                label: `Búsqueda: "${searchQuery.trim()}"`,
                onRemove: () => setSearchQuery(''),
              });
            }

            const tabToneMap: Record<StatusTab, StatusTone | undefined> = {
              all: undefined,
              active: 'warning',
              ready: 'info',
              delivered: 'success',
              cancelled: 'neutral',
            };

            return (
              <FilterChipBar
                value={statusTab}
                onChange={(next) => {
                  setStatusTab(next);
                  if (statusFilter !== 'all') setStatusFilter('all');
                }}
                chips={statusTabs.map((tab) => ({
                  value: tab.id,
                  label: tab.label,
                  count: tab.count,
                  tone: tabToneMap[tab.id],
                }))}
                activeTokens={activeTokens}
                onClearAll={activeTokens.length > 0 ? resetAllFilters : undefined}
              />
            );
          })()}
        </div>
      </div>

      {/* Orders List OR Kanban Board */}
      {filteredOrders.length === 0 ? (
        <div className="p-12 text-center rounded-2xl bg-erp-card border border-dashed border-erp-border-strong space-y-3">
          <ClipboardList className="w-9 h-9 text-erp-muted mx-auto" strokeWidth={1.5} />
          <div className="space-y-1">
            <p className="text-sm font-semibold text-erp-text">
              No se encontraron pedidos en este rango
            </p>
            <p className="text-xs text-erp-muted">
              Ajusta las fechas seleccionadas o limpia los filtros activos para ver el historial.
            </p>
          </div>
          {hasAnyFilter && (
            <button
              type="button"
              onClick={resetAllFilters}
              className="mt-1 saas-btn-secondary px-4 py-2 text-xs font-medium inline-flex items-center gap-1.5"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Ver todos los pedidos</span>
            </button>
          )}
        </div>
      ) : viewMode === 'board' ? (
        /* KANBAN BOARD VIEW (Maydin Projects style + 1-tap touch advance) */
        (() => {
          const boardColumns: {
            status: OrderStatus;
            title: string;
            tone: StatusTone;
            matches: OrderStatus[];
            nextStatus?: OrderStatus;
            nextLabel?: string;
          }[] = [
            {
              status: 'recibido',
              title: 'Recibido',
              tone: 'info',
              matches: ['recibido'],
              nextStatus: 'en_cocina',
              nextLabel: 'A cocina',
            },
            {
              status: 'en_cocina',
              title: 'En cocina / Horno',
              tone: 'warning',
              matches: ['en_cocina', 'en_horno'],
              nextStatus: 'listo',
              nextLabel: 'Marcar listo',
            },
            {
              status: 'listo',
              title: 'Listo para despacho',
              tone: 'brand',
              matches: ['listo'],
              nextStatus: 'en_ruta',
              nextLabel: 'Enviar a ruta',
            },
            {
              status: 'en_ruta',
              title: 'En ruta / Entregado',
              tone: 'success',
              matches: ['en_ruta', 'entregado'],
              nextStatus: 'entregado',
              nextLabel: 'Entregado',
            },
          ];

          return (
            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-3.5 items-start">
              {boardColumns.map((col) => {
                const colOrders = filteredOrders.filter((o) => col.matches.includes(o.status));
                const isDropTarget = dragOverColumn === col.status;

                return (
                  <div
                    key={col.status}
                    onDragOver={(e) => {
                      e.preventDefault();
                      if (dragOverColumn !== col.status) setDragOverColumn(col.status);
                    }}
                    onDragLeave={() => {
                      if (dragOverColumn === col.status) setDragOverColumn(null);
                    }}
                    onDrop={(e) => {
                      e.preventDefault();
                      setDragOverColumn(null);
                      const droppedId = e.dataTransfer.getData('text/plain') || draggingOrderId;
                      setDraggingOrderId(null);
                      if (droppedId) {
                        updateOrderStatus(droppedId, col.status);
                        dispatchToast('Estado actualizado', `Pedido movido a ${col.title}.`, 'success');
                      }
                    }}
                    className={`rounded-2xl bg-erp-subcard border p-2.5 space-y-2.5 min-h-[220px] transition-colors ${
                      isDropTarget
                        ? 'border-brand-500 ring-2 ring-brand-500/20'
                        : 'border-erp-border'
                    }`}
                  >
                    <div className="flex items-center justify-between px-1.5 py-1">
                      <StatusDot tone={col.tone} label={col.title} className="font-semibold" />
                      <span className="text-[11px] font-mono tabular-nums px-1.5 py-0.5 rounded-md bg-erp-card border border-erp-border text-erp-muted">
                        {colOrders.length}
                      </span>
                    </div>

                    {colOrders.length === 0 ? (
                      <div className="py-10 text-center text-[11px] text-erp-muted border border-dashed border-erp-border rounded-xl">
                        Sin pedidos en esta etapa
                      </div>
                    ) : (
                      <div className="space-y-2">
                        {colOrders.map((o) => {
                          const isDragging = draggingOrderId === o.id;
                          const canAdvance = Boolean(col.nextStatus && o.status !== 'entregado');
                          return (
                            <article
                              key={o.id}
                              draggable
                              onDragStart={(e) => {
                                setDraggingOrderId(o.id);
                                e.dataTransfer.setData('text/plain', o.id);
                                e.dataTransfer.effectAllowed = 'move';
                              }}
                              onDragEnd={() => {
                                setDraggingOrderId(null);
                                setDragOverColumn(null);
                              }}
                              onClick={() => setInspectedOrderId(o.id)}
                              className={`saas-card p-3 space-y-2 cursor-pointer transition-all hover:border-erp-border-strong ${
                                isDragging ? 'erp-drag-card opacity-80' : ''
                              }`}
                            >
                              <div className="flex items-center justify-between gap-2">
                                <span className="font-mono text-xs font-bold text-erp-text tabular-nums">
                                  {o.orderNumber}
                                </span>
                                <span className="text-[11px] font-mono text-erp-muted tabular-nums">
                                  {formatOrderTimestamp(o.createdAt)}
                                </span>
                              </div>

                              <div className="min-w-0">
                                <p className="text-xs font-semibold text-erp-text truncate">
                                  {o.customerName || (o.tableNumber ? `Mesa ${o.tableNumber}` : 'Mostrador')}
                                </p>
                                <p className="text-[11px] text-erp-muted line-clamp-2 mt-0.5">
                                  {(o.items || []).map((i) => `${i.quantity}x ${i.productName}`).join(' · ')}
                                </p>
                              </div>

                              <div className="flex items-center justify-between gap-2 pt-1.5 border-t border-erp-border">
                                <span className="text-xs font-bold text-erp-text tabular-nums">
                                  S/ {o.total.toFixed(2)}
                                </span>
                                {canAdvance && col.nextStatus ? (
                                  <button
                                    type="button"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      updateOrderStatus(o.id, col.nextStatus!);
                                    }}
                                    className="px-2 py-1 rounded-lg bg-erp-subcard hover:bg-brand-500 hover:text-white border border-erp-border text-[11px] font-semibold text-erp-text inline-flex items-center gap-1 transition-colors whitespace-nowrap shrink-0"
                                  >
                                    <span>{col.nextLabel}</span>
                                    <ArrowRight className="w-3 h-3" />
                                  </button>
                                ) : (
                                  <StatusDot tone="success" label="Entregado" className="text-[11px]" />
                                )}
                              </div>
                            </article>
                          );
                        })}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          );
        })()
      ) : (
        <div className="rounded-2xl bg-erp-card border border-erp-border divide-y divide-erp-border overflow-hidden">
          {filteredOrders.map((liveOrder) => {
            const isCancelled = liveOrder.status === 'cancelado';
            const canCancel = liveOrder.status !== 'cancelado' && liveOrder.status !== 'entregado';

            return (
              <div
                key={liveOrder.id}
                className={`p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-4 transition-colors hover:bg-zinc-50/70 dark:hover:bg-zinc-800/30 ${
                  isCancelled ? 'opacity-60' : ''
                }`}
              >
                {/* Left: Order Identity, Customer & Items */}
                <div className="space-y-1.5 flex-1 min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="inline-flex items-center gap-2 font-semibold text-sm text-zinc-950 dark:text-white tabular-nums">
                      <span className={`w-2 h-2 rounded-full shrink-0 ${getStatusDotClass(liveOrder.status)}`} />
                      <span>{liveOrder.orderNumber}</span>
                    </span>
                    {renderChannelTag(liveOrder)}
                    <span className="px-2 py-0.5 rounded-md text-xs text-zinc-600 dark:text-zinc-400 bg-zinc-50 dark:bg-zinc-800/60 border border-zinc-200/60 dark:border-zinc-700/50">
                      {getBranchName(liveOrder.tenantId)}
                    </span>
                    <span className="inline-flex items-center gap-1 text-xs text-zinc-500 dark:text-zinc-400 tabular-nums">
                      <Clock className="w-3 h-3 shrink-0" strokeWidth={1.75} />
                      <span>{formatOrderTimestamp(liveOrder.createdAt)}</span>
                    </span>
                  </div>

                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs min-w-0">
                    <span className="font-medium text-zinc-900 dark:text-zinc-100 truncate max-w-[260px]">
                      {liveOrder.customerName}
                    </span>
                    {liveOrder.invoiceType === 'factura_ruc' && liveOrder.invoiceDocument && (
                      <span className="px-1.5 py-0.5 rounded bg-sky-500/10 text-sky-700 dark:text-sky-300 font-mono text-[11px]">
                        RUC {liveOrder.invoiceDocument}
                      </span>
                    )}
                    {liveOrder.customerDni && (
                      <span className="font-mono text-[11px] text-zinc-500 dark:text-zinc-400">
                        DNI {liveOrder.customerDni}
                      </span>
                    )}
                    {liveOrder.scheduledFor && (
                      <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-amber-500/10 text-amber-700 dark:text-amber-300 text-[11px] font-medium">
                        <Clock className="w-3 h-3" />
                        <span>Programado: {liveOrder.scheduledFor}</span>
                      </span>
                    )}
                    {liveOrder.deliveryAddress && (
                      <span className="inline-flex items-center gap-1 text-zinc-500 dark:text-zinc-400 min-w-0 max-w-md">
                        <MapPin className="w-3 h-3 text-zinc-400 shrink-0" strokeWidth={1.75} />
                        <span className="truncate">{liveOrder.deliveryAddress}</span>
                      </span>
                    )}
                  </div>

                  <p className="text-xs text-zinc-500 dark:text-zinc-400 truncate">
                    {liveOrder.items
                      .map(
                        (i) =>
                          `${i.quantity}x ${i.productName}${
                            i.halfAndHalf
                              ? ` [1/2 ${i.halfAndHalf.firstHalfName} + 1/2 ${i.halfAndHalf.secondHalfName}]`
                              : ''
                          }${i.size ? ` (${i.size.name})` : ''}`
                      )
                      .join(' · ')}
                  </p>

                  {/* Photo Proofs */}
                  {(liveOrder.pickupProofPhoto || liveOrder.deliveryProofPhoto) && (
                    <div className="flex items-center gap-2 pt-1 flex-wrap">
                      {liveOrder.pickupProofPhoto && (
                        <button
                          type="button"
                          onClick={() =>
                            setLightboxState({
                              isOpen: true,
                              imageUrl: liveOrder.pickupProofPhoto!,
                              title: `Foto salida de tienda · ${liveOrder.orderNumber}`,
                              subtitle: `Motorizado: ${
                                liveOrder.pickupProofDriverName ||
                                liveOrder.assignedDriverName ||
                                'Asignado'
                              }`,
                              metadata: {
                                stageLabel: 'Salida de tienda',
                                operatorOrDriver:
                                  liveOrder.pickupProofDriverName ||
                                  liveOrder.assignedDriverName ||
                                  liveOrder.deliveryAuthorizedBy,
                                capturedAt: liveOrder.pickupProofAt,
                              },
                            })
                          }
                          className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-zinc-100 dark:bg-zinc-800 hover:bg-zinc-200/80 dark:hover:bg-zinc-700 text-zinc-700 dark:text-zinc-200 text-xs font-medium whitespace-nowrap shrink-0 transition-colors"
                        >
                          <Camera className="w-3.5 h-3.5 text-zinc-500" strokeWidth={1.75} />
                          <span>Foto salida</span>
                        </button>
                      )}
                      {liveOrder.deliveryProofPhoto && (
                        <button
                          type="button"
                          onClick={() =>
                            setLightboxState({
                              isOpen: true,
                              imageUrl: liveOrder.deliveryProofPhoto!,
                              title: `Foto entrega conforme · ${liveOrder.orderNumber}`,
                              subtitle: `Cliente: ${liveOrder.customerName}`,
                              metadata: {
                                stageLabel: 'Entrega conforme',
                                operatorOrDriver:
                                  liveOrder.deliveryProofDriverName || liveOrder.assignedDriverName,
                                capturedAt: liveOrder.deliveryProofAt,
                              },
                            })
                          }
                          className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-emerald-500/10 hover:bg-emerald-500/20 text-emerald-700 dark:text-emerald-300 text-xs font-medium whitespace-nowrap shrink-0 transition-colors"
                        >
                          <CheckCircle2 className="w-3.5 h-3.5" strokeWidth={1.75} />
                          <span>Foto entrega</span>
                        </button>
                      )}
                    </div>
                  )}
                </div>

                {/* Right: Amount, Status Control & Actions */}
                <div className="flex flex-wrap sm:flex-nowrap items-center justify-between lg:justify-end gap-2.5 pt-3 lg:pt-0 border-t lg:border-t-0 border-zinc-100 dark:border-zinc-800 shrink-0">
                  <div className="text-left sm:text-right mr-1 min-w-[110px]">
                    <span className="font-semibold text-sm sm:text-base text-zinc-950 dark:text-white block tabular-nums whitespace-nowrap">
                      S/ {liveOrder.total.toFixed(2)}
                    </span>
                    <div className="text-[11px] text-zinc-500 dark:text-zinc-400 tabular-nums whitespace-nowrap">
                      <span>Sub S/ {(liveOrder.subtotal ?? liveOrder.total).toFixed(2)}</span>
                      {liveOrder.deliveryFee > 0 && (
                        <span> · Flete S/ {liveOrder.deliveryFee.toFixed(2)}</span>
                      )}
                    </div>
                    {liveOrder.paymentStatus === 'pagado' ? (
                      <span className="text-[11px] font-medium text-emerald-600 dark:text-emerald-400 block mt-0.5">
                        Pagado · {formatPaymentMethod(liveOrder.paymentMethod)}
                      </span>
                    ) : (
                      <button
                        type="button"
                        onClick={() => markOrderPaid(liveOrder.id)}
                        className="text-[11px] font-medium text-amber-600 dark:text-amber-400 underline underline-offset-2 hover:text-amber-500 block mt-0.5"
                      >
                        Cobrar pendiente
                      </button>
                    )}
                  </div>

                  <select
                    aria-label={`Cambiar estado de ${liveOrder.orderNumber}`}
                    value={liveOrder.status}
                    onChange={(e) => updateOrderStatus(liveOrder.id, e.target.value as OrderStatus)}
                    className="h-9 px-2.5 rounded-xl bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-700 text-xs font-medium text-zinc-900 dark:text-white focus:outline-none focus:border-zinc-400 dark:focus:border-zinc-500 transition-colors"
                  >
                    {statusOptions.map((st) => (
                      <option key={st.value} value={st.value}>
                        {st.label}
                      </option>
                    ))}
                  </select>

                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      aria-label={`Ver detalle de ${liveOrder.orderNumber}`}
                      onClick={() => setInspectedOrderId(liveOrder.id)}
                      className="h-9 px-3 rounded-xl border border-zinc-200 dark:border-zinc-700 hover:bg-zinc-100 dark:hover:bg-zinc-800 text-xs font-medium text-zinc-700 dark:text-zinc-200 inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors active:scale-[0.98]"
                    >
                      <Eye className="w-3.5 h-3.5 text-zinc-500 dark:text-zinc-400" strokeWidth={1.75} />
                      <span className="hidden sm:inline">Detalle</span>
                    </button>

                    {canCancel && (
                      <button
                        type="button"
                        aria-label={`Anular pedido ${liveOrder.orderNumber}`}
                        title="Anular pedido"
                        onClick={() => handleCancelOrder(liveOrder)}
                        className="h-9 w-9 rounded-xl border border-zinc-200 dark:border-zinc-700 hover:bg-amber-500/10 hover:border-amber-500/30 text-zinc-500 hover:text-amber-600 dark:hover:text-amber-400 flex items-center justify-center shrink-0 transition-colors active:scale-[0.98]"
                      >
                        <XCircle className="w-4 h-4" strokeWidth={1.75} />
                      </button>
                    )}

                    <button
                      type="button"
                      aria-label={`Eliminar pedido ${liveOrder.orderNumber} con Google Authenticator`}
                      title="Eliminar pedido (requiere Google Authenticator)"
                      onClick={() => setOrderPendingDelete(liveOrder)}
                      className="h-9 w-9 rounded-xl border border-zinc-200 dark:border-zinc-700 hover:bg-rose-500/10 hover:border-rose-500/30 text-zinc-500 hover:text-rose-600 dark:hover:text-rose-400 flex items-center justify-center shrink-0 transition-colors active:scale-[0.98]"
                    >
                      <Trash2 className="w-4 h-4" strokeWidth={1.75} />
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Slide-over Advanced Filters Drawer */}
      {isFiltersOpen && (
        <div
          className="fixed inset-0 z-50 bg-zinc-950/55 backdrop-blur-xs flex items-end sm:items-stretch sm:justify-end"
          onClick={() => setIsFiltersOpen(false)}
        >
          <div
            className="w-full sm:max-w-md bg-white dark:bg-zinc-900 border-t sm:border-t-0 sm:border-l border-zinc-200 dark:border-zinc-800 rounded-t-3xl sm:rounded-none p-5 flex flex-col max-h-[85dvh] sm:max-h-full shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between pb-3 border-b border-zinc-200 dark:border-zinc-800">
              <div className="flex items-center gap-2">
                <SlidersHorizontal className="w-4 h-4 text-zinc-500" strokeWidth={1.75} />
                <h3 className="text-sm font-semibold text-zinc-950 dark:text-white">
                  Filtros avanzados
                </h3>
              </div>
              <button
                type="button"
                aria-label="Cerrar filtros"
                onClick={() => setIsFiltersOpen(false)}
                className="p-1.5 rounded-lg hover:bg-zinc-100 dark:hover:bg-zinc-800 text-zinc-500 transition-colors"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto py-4 space-y-4 text-xs">
              {/* Sucursal */}
              <div className="space-y-1.5">
                <label className="text-xs font-medium text-zinc-600 dark:text-zinc-400 block">
                  Sucursal
                </label>
                <div className="flex flex-wrap gap-1.5">
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedBranch('all');
                      switchTenant('consolidated');
                    }}
                    className={`px-3 py-1.5 rounded-xl text-xs font-medium inline-flex items-center gap-1.5 border transition-colors whitespace-nowrap ${
                      selectedBranch === 'all'
                        ? 'text-white border-transparent'
                        : 'bg-zinc-50 dark:bg-zinc-950 text-zinc-700 dark:text-zinc-300 border-zinc-200 dark:border-zinc-800'
                    }`}
                    style={
                      selectedBranch === 'all'
                        ? { backgroundColor: customization.primaryColor }
                        : undefined
                    }
                  >
                    <Globe2 className="w-3.5 h-3.5" />
                    <span>Todas ({orders.length})</span>
                  </button>
                  {tenants.map((t) => {
                    const count = orders.filter((o) => o.tenantId === t.id).length;
                    const active = selectedBranch === t.id;
                    return (
                      <button
                        key={t.id}
                        type="button"
                        onClick={() => {
                          setSelectedBranch(t.id);
                          switchTenant(t.id);
                        }}
                        className={`px-3 py-1.5 rounded-xl text-xs font-medium inline-flex items-center gap-1.5 border transition-colors whitespace-nowrap ${
                          active
                            ? 'text-white border-transparent'
                            : 'bg-zinc-50 dark:bg-zinc-950 text-zinc-700 dark:text-zinc-300 border-zinc-200 dark:border-zinc-800'
                        }`}
                        style={active ? { backgroundColor: customization.primaryColor } : undefined}
                      >
                        <Store className="w-3.5 h-3.5" />
                        <span>
                          {t.name.replace('Gastro - ', '')} ({count})
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Canal & Estado específico */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label className="text-xs font-medium text-zinc-600 dark:text-zinc-400 block">
                    Canal de venta
                  </label>
                  <select
                    aria-label="Filtrar por canal"
                    value={channelFilter}
                    onChange={(e) =>
                      setChannelFilter(
                        e.target.value as
                          | 'all'
                          | OrderChannel
                          | 'source:whatsapp'
                          | 'source:facebook'
                          | 'source:instagram'
                      )
                    }
                    className="w-full h-9 px-3 rounded-xl bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 text-xs font-medium text-zinc-900 dark:text-white"
                  >
                    <option value="all">Todos los canales</option>
                    <option value="source:whatsapp">WhatsApp</option>
                    <option value="source:facebook">Facebook</option>
                    <option value="source:instagram">Instagram</option>
                    <option value="kiosco-salon">Kiosco salón</option>
                    <option value="kiosco-takeaway">Kiosco llevar</option>
                    <option value="pos-salon">Salón (mesas)</option>
                    <option value="pos-takeaway">Para llevar</option>
                    <option value="pos-delivery">Delivery POS</option>
                    <option value="online">Tienda web</option>
                  </select>
                </div>

                <div className="space-y-1">
                  <label className="text-xs font-medium text-zinc-600 dark:text-zinc-400 block">
                    Estado específico
                  </label>
                  <select
                    aria-label="Filtrar por estado"
                    value={statusFilter}
                    onChange={(e) => {
                      setStatusFilter(e.target.value as 'all' | OrderStatus);
                      if (e.target.value !== 'all') setStatusTab('all');
                    }}
                    className="w-full h-9 px-3 rounded-xl bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 text-xs font-medium text-zinc-900 dark:text-white"
                  >
                    <option value="all">Todos los estados</option>
                    {statusOptions.map((st) => (
                      <option key={st.value} value={st.value}>
                        {st.label}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {/* Turno & Repartidor */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label className="text-xs font-medium text-zinc-600 dark:text-zinc-400 block">
                    Turno horario
                  </label>
                  <select
                    value={hourRangeFilter}
                    onChange={(e) => setHourRangeFilter(e.target.value)}
                    className="w-full h-9 px-3 rounded-xl bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 text-xs font-medium text-zinc-900 dark:text-white"
                  >
                    <option value="all">Todas las horas</option>
                    <option value="morning">Mañana (06:00 - 14:00)</option>
                    <option value="afternoon">Tarde (14:00 - 19:00)</option>
                    <option value="night">Noche (19:00 - 05:59)</option>
                  </select>
                </div>

                <div className="space-y-1">
                  <label className="text-xs font-medium text-zinc-600 dark:text-zinc-400 block">
                    Repartidor / Autoriza
                  </label>
                  <select
                    value={driverFilter}
                    onChange={(e) => setDriverFilter(e.target.value)}
                    className="w-full h-9 px-3 rounded-xl bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 text-xs font-medium text-zinc-900 dark:text-white"
                  >
                    <option value="all">Todos los operadores</option>
                    {availableDrivers.map((d) => (
                      <option key={d} value={d}>
                        {d}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
            </div>

            <div className="pt-3 border-t border-zinc-200 dark:border-zinc-800 flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={resetAllFilters}
                className="h-9 px-3.5 rounded-xl border border-zinc-200 dark:border-zinc-700 hover:bg-zinc-100 dark:hover:bg-zinc-800 text-xs font-medium text-zinc-700 dark:text-zinc-200 inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Restablecer</span>
              </button>
              <button
                type="button"
                onClick={() => setIsFiltersOpen(false)}
                className="h-9 px-4 rounded-xl text-white text-xs font-medium whitespace-nowrap shrink-0 hover:opacity-95 transition-opacity"
                style={{ backgroundColor: customization.primaryColor }}
              >
                Ver {filteredOrders.length} pedidos
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Native <dialog> Order Detail Inspector — Redesigned Ticket & Operations Modal */}
      <dialog
        ref={inspectDialogRef}
        aria-labelledby={inspectTitleId}
        onClose={(e) => {
          e.currentTarget.returnValue = '';
          setInspectedOrderId(null);
          setCopiedRef(false);
        }}
        onClick={(e) => {
          if (e.target === e.currentTarget) e.currentTarget.close('backdrop');
        }}
        className="backdrop:bg-zinc-950/60 backdrop:backdrop-blur-xs bg-transparent p-2.5 sm:p-4 m-auto w-full max-w-xl"
      >
        {inspectedOrder && (
          <div className="rounded-2xl bg-white dark:bg-zinc-900 border border-zinc-200/90 dark:border-zinc-800 text-zinc-900 dark:text-zinc-100 shadow-2xl overflow-hidden flex flex-col max-h-[90dvh]">
            {/* Header: Order Number + Live Status + Payment Badge */}
            <div className="px-5 pt-4 pb-3.5 border-b border-zinc-100 dark:border-zinc-800/90 space-y-3 bg-white dark:bg-zinc-900">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0 space-y-1">
                  <div className="flex items-center gap-2 flex-wrap">
                    <h3
                      id={inspectTitleId}
                      className="text-lg font-semibold text-zinc-950 dark:text-white tracking-tight tabular-nums"
                    >
                      {inspectedOrder.orderNumber}
                    </h3>
                    {renderChannelTag(inspectedOrder)}
                    {(() => {
                      const isPickup =
                        /para llevar|recojo/i.test(inspectedOrder.deliveryAddress || '') ||
                        (inspectedOrder as any).fulfillmentType === 'pickup';
                      const isTable = Boolean(inspectedOrder.tableNumber);
                      if (isTable) {
                        return (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-violet-500/10 text-violet-700 dark:text-violet-300 text-xs font-medium">
                            <UtensilsCrossed className="w-3 h-3" strokeWidth={2} />
                            <span>Salón · Mesa {inspectedOrder.tableNumber}</span>
                          </span>
                        );
                      }
                      if (isPickup) {
                        return (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-sky-500/10 text-sky-700 dark:text-sky-300 text-xs font-medium">
                            <ShoppingBag className="w-3 h-3" strokeWidth={2} />
                            <span>Para llevar</span>
                          </span>
                        );
                      }
                      if (inspectedOrder.deliveryAddress) {
                        return (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-indigo-500/10 text-indigo-700 dark:text-indigo-300 text-xs font-medium">
                            <Bike className="w-3 h-3" strokeWidth={2} />
                            <span>Delivery</span>
                          </span>
                        );
                      }
                      return null;
                    })()}
                    {inspectedOrder.paymentStatus === 'pagado' ? (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 text-xs font-medium">
                        <CheckCircle2 className="w-3 h-3" strokeWidth={2} />
                        <span>Pagado</span>
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-amber-500/10 text-amber-700 dark:text-amber-300 text-xs font-medium">
                        <Clock className="w-3 h-3" strokeWidth={2} />
                        <span>Pago pendiente</span>
                      </span>
                    )}
                  </div>
                  <p className="text-xs text-zinc-500 dark:text-zinc-400 tabular-nums">
                    {getBranchName(inspectedOrder.tenantId)} ·{' '}
                    {new Date(inspectedOrder.createdAt).toLocaleString('es-PE', {
                      day: '2-digit',
                      month: 'short',
                      year: 'numeric',
                      hour: '2-digit',
                      minute: '2-digit',
                      hour12: false,
                    })}
                    {(() => {
                      const diffMin = Math.floor((Date.now() - new Date(inspectedOrder.createdAt).getTime()) / 60000);
                      if (!Number.isFinite(diffMin) || diffMin < 0 || inspectedOrder.status === 'entregado' || inspectedOrder.status === 'cancelado') {
                        return null;
                      }
                      const label = diffMin < 1 ? 'ahora' : diffMin < 60 ? `hace ${diffMin} min` : `hace ${Math.floor(diffMin / 60)}h ${diffMin % 60}m`;
                      const cls = diffMin >= 30 ? 'text-rose-600 dark:text-rose-400 font-semibold' : diffMin >= 18 ? 'text-amber-600 dark:text-amber-400 font-medium' : 'text-emerald-600 dark:text-emerald-400 font-medium';
                      return (
                        <>
                          {' · '}
                          <span className={cls}>{label}</span>
                        </>
                      );
                    })()}
                  </p>
                </div>

                <button
                  type="button"
                  aria-label="Cerrar detalle"
                  onClick={() => setInspectedOrderId(null)}
                  className="p-1.5 rounded-lg text-zinc-400 hover:text-zinc-800 dark:hover:text-white hover:bg-zinc-100 dark:hover:bg-zinc-800 transition-colors shrink-0"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              {/* Inline Status Stepper + Quick Advance */}
              {(() => {
                const progressSteps = statusOptions.filter((st) => st.value !== 'cancelado');
                const currentIdx = progressSteps.findIndex((st) => st.value === inspectedOrder.status);
                const nextStep = currentIdx >= 0 && currentIdx < progressSteps.length - 1 ? progressSteps[currentIdx + 1] : null;
                return (
                  <div className="px-3.5 py-2.5 rounded-xl bg-zinc-50 dark:bg-zinc-950/80 border border-zinc-200/70 dark:border-zinc-800 space-y-2.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2 min-w-0">
                        <span
                          className={`w-2 h-2 rounded-full shrink-0 ${getStatusDotClass(inspectedOrder.status)}`}
                        />
                        <span className="text-xs font-medium text-zinc-700 dark:text-zinc-300">
                          Estado actual
                        </span>
                      </div>
                      <div className="flex items-center gap-2">
                        {nextStep && inspectedOrder.status !== 'cancelado' && (
                          <button
                            type="button"
                            onClick={() => updateOrderStatus(inspectedOrder.id, nextStep.value)}
                            className="h-8 px-2.5 rounded-lg bg-brand-500/12 hover:bg-brand-500/20 text-brand-600 dark:text-brand-400 text-xs font-semibold inline-flex items-center gap-1 whitespace-nowrap shrink-0 transition-colors"
                          >
                            <span>Pasar a {nextStep.label}</span>
                            <ArrowRight className="w-3 h-3" />
                          </button>
                        )}
                        <select
                          aria-label={`Cambiar estado de ${inspectedOrder.orderNumber}`}
                          value={inspectedOrder.status}
                          onChange={(e) =>
                            updateOrderStatus(inspectedOrder.id, e.target.value as OrderStatus)
                          }
                          className="h-8 px-2.5 rounded-lg bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-700 text-xs font-medium text-zinc-900 dark:text-white focus:outline-none focus:border-zinc-400 transition-colors"
                        >
                          {statusOptions.map((st) => (
                            <option key={st.value} value={st.value}>
                              {st.label}
                            </option>
                          ))}
                        </select>
                      </div>
                    </div>

                    {inspectedOrder.status !== 'cancelado' && (
                      <div className="grid gap-1.5" style={{ gridTemplateColumns: `repeat(${progressSteps.length}, minmax(0, 1fr))` }}>
                        {progressSteps.map((st, idx) => {
                          const reached = currentIdx >= idx;
                          const isCurrent = currentIdx === idx;
                          return (
                            <button
                              key={st.value}
                              type="button"
                              onClick={() => updateOrderStatus(inspectedOrder.id, st.value)}
                              className="text-left group focus:outline-none"
                              title={`Marcar como ${st.label}`}
                            >
                              <div
                                className={`h-1.5 rounded-full transition-all ${
                                  reached
                                    ? isCurrent
                                      ? getStatusDotClass(st.value)
                                      : 'bg-emerald-500/70'
                                    : 'bg-zinc-200 dark:bg-zinc-800 group-hover:bg-zinc-300 dark:group-hover:bg-zinc-700'
                                }`}
                              />
                              <span
                                className={`block mt-1 text-[10px] truncate ${
                                  isCurrent
                                    ? 'font-semibold text-zinc-900 dark:text-white'
                                    : reached
                                      ? 'font-medium text-zinc-600 dark:text-zinc-400'
                                      : 'text-zinc-400 dark:text-zinc-500'
                                }`}
                              >
                                {st.label}
                              </span>
                            </button>
                          );
                        })}
                      </div>
                    )}
                  </div>
                );
              })()}
            </div>

            {/* Scrollable Body */}
            <div className="p-5 space-y-4 overflow-y-auto flex-1">
              {/* Customer & Logistics Card */}
              <div className="rounded-xl border border-zinc-200/80 dark:border-zinc-800 bg-zinc-50/50 dark:bg-zinc-950/50 divide-y divide-zinc-200/70 dark:divide-zinc-800/80">
                {/* Identity Row */}
                <div className="p-3.5 flex items-start gap-3">
                  <div className="w-9 h-9 rounded-full bg-zinc-200/80 dark:bg-zinc-800 text-zinc-700 dark:text-zinc-200 text-xs font-semibold flex items-center justify-center shrink-0">
                    {getCustomerInitials(inspectedOrder.customerName)}
                  </div>
                  <div className="min-w-0 flex-1 space-y-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-sm font-medium text-zinc-950 dark:text-white truncate">
                        {inspectedOrder.customerName}
                      </span>
                      {inspectedOrder.customerDni && (
                        <span className="text-[11px] font-mono text-zinc-500 dark:text-zinc-400 shrink-0">
                          DNI {inspectedOrder.customerDni}
                        </span>
                      )}
                    </div>

                    {(inspectedOrder.customerPhone || inspectedOrder.customerEmail) && (
                      <div className="flex flex-wrap items-center gap-2">
                        {inspectedOrder.customerPhone && (() => {
                          const waDigits = inspectedOrder.customerPhone.replace(/\D/g, '');
                          const waPhone = waDigits.length === 9 ? `51${waDigits}` : waDigits;
                          return (
                            <div className="inline-flex items-center gap-1 flex-wrap">
                              <a
                                href={`tel:${inspectedOrder.customerPhone}`}
                                className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md bg-white dark:bg-zinc-900 border border-zinc-200/80 dark:border-zinc-800 hover:border-zinc-300 dark:hover:border-zinc-700 text-[11px] font-medium text-zinc-700 dark:text-zinc-300 tabular-nums transition-colors"
                                title="Llamar al cliente"
                              >
                                <Phone className="w-3 h-3 text-zinc-400" strokeWidth={1.75} />
                                <span>{inspectedOrder.customerPhone}</span>
                              </a>
                              {waPhone && (
                                <a
                                  href={`https://wa.me/${waPhone}`}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-emerald-500/10 hover:bg-emerald-500/20 text-emerald-700 dark:text-emerald-300 text-[11px] font-medium transition-colors"
                                  title="Abrir chat en WhatsApp"
                                >
                                  <MessageCircle className="w-3 h-3" strokeWidth={1.75} />
                                  <span>WhatsApp</span>
                                </a>
                              )}
                              <button
                                type="button"
                                onClick={() => handleCopyReference(inspectedOrder.customerPhone!)}
                                className="p-1 rounded-md text-zinc-400 hover:text-zinc-700 dark:hover:text-zinc-200 hover:bg-zinc-200/70 dark:hover:bg-zinc-800 transition-colors"
                                title="Copiar teléfono"
                                aria-label="Copiar teléfono"
                              >
                                <Copy className="w-3 h-3" />
                              </button>
                            </div>
                          );
                        })()}
                        {inspectedOrder.customerEmail && (
                          <a
                            href={`mailto:${inspectedOrder.customerEmail}`}
                            className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md bg-white dark:bg-zinc-900 border border-zinc-200/80 dark:border-zinc-800 hover:border-zinc-300 dark:hover:border-zinc-700 text-[11px] text-zinc-600 dark:text-zinc-400 truncate max-w-[230px] transition-colors"
                          >
                            <Mail className="w-3 h-3 text-zinc-400 shrink-0" strokeWidth={1.75} />
                            <span className="truncate">{inspectedOrder.customerEmail}</span>
                          </a>
                        )}
                      </div>
                    )}
                  </div>
                </div>

                {/* Delivery / Table Row */}
                {(inspectedOrder.deliveryAddress || inspectedOrder.tableNumber) && (() => {
                  const isPickup =
                    /para llevar|recojo/i.test(inspectedOrder.deliveryAddress || '') ||
                    (inspectedOrder as any).fulfillmentType === 'pickup';
                  const rawRef = (inspectedOrder.deliveryReference || '').trim();
                  const mapsMatch = rawRef.match(/https?:\/\/[^\s]+/i);
                  const mapsUrl = mapsMatch ? mapsMatch[0] : null;
                  const cleanRef = rawRef
                    .replace(/https?:\/\/[^\s]+/gi, '')
                    .replace(/^\s*(GPS|Ref)\s*:\s*/gi, '')
                    .replace(/\s*·\s*$/, '')
                    .trim();
                  return (
                    <div className="px-3.5 py-2.5 flex items-start gap-2.5 text-xs">
                      <MapPin
                        className="w-3.5 h-3.5 text-zinc-400 shrink-0 mt-0.5"
                        strokeWidth={1.75}
                      />
                      <div className="min-w-0 flex-1 space-y-1">
                        {inspectedOrder.tableNumber && (
                          <p className="font-medium text-zinc-900 dark:text-white">
                            Mesa: {inspectedOrder.tableNumber}
                          </p>
                        )}
                        {inspectedOrder.deliveryAddress && (
                          <p className="font-medium text-zinc-800 dark:text-zinc-200 break-words">
                            {inspectedOrder.deliveryAddress}
                          </p>
                        )}
                        {cleanRef && (
                          <p className="text-[11px] text-zinc-500 dark:text-zinc-400">
                            Referencia: {cleanRef}
                          </p>
                        )}
                        {mapsUrl && !isPickup && (
                          <a
                            href={mapsUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1.5 mt-0.5 px-2.5 py-1 rounded-lg bg-sky-500/10 hover:bg-sky-500/20 text-sky-700 dark:text-sky-300 text-[11px] font-semibold transition-colors"
                          >
                            <MapPin className="w-3 h-3" strokeWidth={2} />
                            <span>Ver ubicación en Google Maps</span>
                            <ArrowRight className="w-3 h-3" />
                          </a>
                        )}
                      </div>
                    </div>
                  );
                })()}

                {/* Billing & Payment Grid */}
                <div className="grid grid-cols-1 sm:grid-cols-2 divide-y sm:divide-y-0 sm:divide-x divide-zinc-200/70 dark:divide-zinc-800/80 text-xs">
                  <div className="px-3.5 py-2.5 space-y-0.5">
                    <span className="text-[11px] text-zinc-500 dark:text-zinc-400 inline-flex items-center gap-1">
                      <Receipt className="w-3 h-3" strokeWidth={1.75} />
                      <span>Comprobante SUNAT</span>
                    </span>
                    <p className="font-medium text-zinc-900 dark:text-white">
                      {inspectedOrder.invoiceType === 'factura_ruc'
                        ? `Factura · ${inspectedOrder.invoiceDocument || ''}`
                        : inspectedOrder.invoiceType === 'boleta_dni'
                        ? `Boleta DNI · ${inspectedOrder.invoiceDocument || inspectedOrder.customerDni || ''}`
                        : 'Boleta simple'}
                    </p>
                    {inspectedOrder.invoiceBusinessName && (
                      <p className="text-[11px] text-zinc-500 truncate">
                        {inspectedOrder.invoiceBusinessName}
                      </p>
                    )}
                  </div>

                  <div className="px-3.5 py-2.5 space-y-0.5">
                    <span className="text-[11px] text-zinc-500 dark:text-zinc-400 inline-flex items-center gap-1">
                      <CreditCard className="w-3 h-3" strokeWidth={1.75} />
                      <span>Pago · {formatPaymentMethod(inspectedOrder.paymentMethod)}</span>
                    </span>
                    {inspectedOrder.flowReference || inspectedOrder.mercadoPagoReference || inspectedOrder.culqiReference ? (
                      <div className="flex items-center gap-1.5">
                        <span className="font-mono text-[11px] font-medium text-emerald-700 dark:text-emerald-400 truncate">
                          {inspectedOrder.flowReference || inspectedOrder.mercadoPagoReference || inspectedOrder.culqiReference}
                        </span>
                        <button
                          type="button"
                          onClick={() =>
                            handleCopyReference(
                              (inspectedOrder.flowReference || inspectedOrder.mercadoPagoReference || inspectedOrder.culqiReference)!
                            )
                          }
                          aria-label="Copiar referencia de pago"
                          title="Copiar referencia"
                          className="p-1 rounded-md hover:bg-zinc-200/70 dark:hover:bg-zinc-800 text-zinc-400 hover:text-zinc-700 dark:hover:text-zinc-200 transition-colors shrink-0"
                        >
                          {copiedRef ? (
                            <Check className="w-3 h-3 text-emerald-600" />
                          ) : (
                            <Copy className="w-3 h-3" />
                          )}
                        </button>
                      </div>
                    ) : (
                      <p className="font-medium text-zinc-800 dark:text-zinc-200">
                        {inspectedOrder.paymentStatus === 'pagado' ? 'Cobrado' : 'Pendiente de cobro'}
                      </p>
                    )}
                  </div>
                </div>
              </div>

              {/* Delivery Photo Evidence (only when present) */}
              {(inspectedOrder.pickupProofPhoto ||
                inspectedOrder.deliveryProofPhoto ||
                inspectedOrder.assignedDriverName ||
                inspectedOrder.deliveryAuthorizedBy) && (
                <div className="p-3.5 rounded-xl bg-zinc-50/70 dark:bg-zinc-950/60 border border-zinc-200/80 dark:border-zinc-800 space-y-3 text-xs">
                  <div className="flex items-center justify-between">
                    <span className="font-medium text-zinc-900 dark:text-zinc-100 flex items-center gap-1.5">
                      <Camera className="w-3.5 h-3.5 text-zinc-500" strokeWidth={1.75} />
                      <span>Evidencias de despacho</span>
                    </span>
                    {inspectedOrder.assignedDriverName && (
                      <span className="text-[11px] text-zinc-500 dark:text-zinc-400">
                        Motorizado: {inspectedOrder.assignedDriverName}
                      </span>
                    )}
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    <div className="p-2.5 rounded-xl border border-zinc-200/80 dark:border-zinc-800 bg-white dark:bg-zinc-900 space-y-2">
                      <div className="flex items-center justify-between">
                        <span className="font-medium text-zinc-700 dark:text-zinc-300">
                          1. Salida de tienda
                        </span>
                        {inspectedOrder.pickupProofAt && (
                          <span className="text-[11px] text-zinc-400 tabular-nums">
                            {new Date(inspectedOrder.pickupProofAt).toLocaleTimeString('es-PE', {
                              hour: '2-digit',
                              minute: '2-digit',
                            })}
                          </span>
                        )}
                      </div>

                      {inspectedOrder.pickupProofPhoto ? (
                        <button
                          type="button"
                          onClick={() =>
                            setLightboxState({
                              isOpen: true,
                              imageUrl: inspectedOrder.pickupProofPhoto!,
                              title: `Evidencia de salida · ${inspectedOrder.orderNumber}`,
                              subtitle: `Autorizado por: ${
                                inspectedOrder.deliveryAuthorizedBy || 'Encargado'
                              }`,
                              metadata: {
                                stageLabel: 'Salida de tienda',
                                operatorOrDriver:
                                  inspectedOrder.pickupProofDriverName ||
                                  inspectedOrder.assignedDriverName,
                                capturedAt: inspectedOrder.pickupProofAt,
                              },
                            })
                          }
                          className="relative w-full rounded-lg overflow-hidden border border-zinc-200 dark:border-zinc-700 aspect-video group bg-black/10 block"
                        >
                          <img
                            src={inspectedOrder.pickupProofPhoto}
                            alt="Evidencia salida"
                            className="w-full h-full object-cover"
                          />
                          <div className="absolute inset-0 bg-black/40 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center text-white font-medium text-xs">
                            Ver en grande
                          </div>
                        </button>
                      ) : (
                        <div className="p-4 rounded-lg bg-zinc-100 dark:bg-zinc-800 text-center text-zinc-400 text-[11px]">
                          Sin foto de salida
                        </div>
                      )}
                    </div>

                    <div className="p-2.5 rounded-xl border border-zinc-200/80 dark:border-zinc-800 bg-white dark:bg-zinc-900 space-y-2">
                      <div className="flex items-center justify-between">
                        <span className="font-medium text-zinc-700 dark:text-zinc-300">
                          2. Entrega al cliente
                        </span>
                        {inspectedOrder.deliveryProofAt && (
                          <span className="text-[11px] text-zinc-400 tabular-nums">
                            {new Date(inspectedOrder.deliveryProofAt).toLocaleTimeString('es-PE', {
                              hour: '2-digit',
                              minute: '2-digit',
                            })}
                          </span>
                        )}
                      </div>

                      {inspectedOrder.deliveryProofPhoto ? (
                        <button
                          type="button"
                          onClick={() =>
                            setLightboxState({
                              isOpen: true,
                              imageUrl: inspectedOrder.deliveryProofPhoto!,
                              title: `Evidencia de entrega · ${inspectedOrder.orderNumber}`,
                              subtitle: `Entregado a: ${inspectedOrder.customerName}`,
                              metadata: {
                                stageLabel: 'Entrega conforme',
                                operatorOrDriver:
                                  inspectedOrder.deliveryProofDriverName ||
                                  inspectedOrder.assignedDriverName,
                                capturedAt: inspectedOrder.deliveryProofAt,
                              },
                            })
                          }
                          className="relative w-full rounded-lg overflow-hidden border border-zinc-200 dark:border-zinc-700 aspect-video group bg-black/10 block"
                        >
                          <img
                            src={inspectedOrder.deliveryProofPhoto}
                            alt="Evidencia entrega"
                            className="w-full h-full object-cover"
                          />
                          <div className="absolute inset-0 bg-black/40 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center text-white font-medium text-xs">
                            Ver en grande
                          </div>
                        </button>
                      ) : (
                        <div className="p-4 rounded-lg bg-zinc-100 dark:bg-zinc-800 text-center text-zinc-400 text-[11px]">
                          Sin foto de entrega
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              )}

              {/* Ticket / Comanda Receipt Block */}
              <div className="rounded-xl border border-zinc-200/80 dark:border-zinc-800 overflow-hidden">
                <div className="px-3.5 py-2 bg-zinc-50/80 dark:bg-zinc-950/70 border-b border-zinc-200/70 dark:border-zinc-800 flex items-center justify-between text-xs">
                  <span className="font-medium text-zinc-700 dark:text-zinc-300">
                    Detalle de comanda
                  </span>
                  <span className="text-[11px] text-zinc-500 dark:text-zinc-400 tabular-nums">
                    {inspectedOrder.items.reduce((acc, it) => acc + it.quantity, 0)} art.
                  </span>
                </div>

                <div className="divide-y divide-zinc-100 dark:divide-zinc-800/80 bg-white dark:bg-zinc-900">
                  {inspectedOrder.items.map((it, idx) => (
                    <div
                      key={idx}
                      className="px-3.5 py-3 flex items-start justify-between gap-3 text-xs"
                    >
                      <div className="flex items-start gap-2.5 min-w-0">
                        <span className="px-1.5 py-0.5 rounded-md bg-zinc-100 dark:bg-zinc-800 text-zinc-700 dark:text-zinc-300 font-mono text-[11px] font-medium tabular-nums shrink-0">
                          {it.quantity}×
                        </span>
                        <div className="min-w-0">
                          <span className="font-medium text-zinc-950 dark:text-white block leading-snug">
                            {it.productName}
                            {it.size ? (
                              <span className="text-zinc-500 dark:text-zinc-400 font-normal">
                                {' '}
                                · {it.size.name}
                              </span>
                            ) : null}
                          </span>
                          {it.halfAndHalf && (
                            <p className="text-[11px] text-zinc-500 dark:text-zinc-400 mt-0.5">
                              1/2 {it.halfAndHalf.firstHalfName} + 1/2{' '}
                              {it.halfAndHalf.secondHalfName}
                            </p>
                          )}
                          <OrderItemBreakdown
                            subOptions={it.subOptions}
                            extras={it.extras}
                            variant="compact"
                            className="mt-1"
                          />
                        </div>
                      </div>
                      <span className="font-medium text-zinc-950 dark:text-white shrink-0 tabular-nums">
                        S/ {it.totalPrice.toFixed(2)}
                      </span>
                    </div>
                  ))}
                </div>

                {/* Dashed Receipt Totals */}
                <div className="px-3.5 py-3 bg-zinc-50/70 dark:bg-zinc-950/60 border-t border-dashed border-zinc-200 dark:border-zinc-800 space-y-1.5 text-xs">
                  <div className="flex justify-between text-zinc-500 dark:text-zinc-400 tabular-nums">
                    <span>Subtotal</span>
                    <span>S/ {inspectedOrder.subtotal.toFixed(2)}</span>
                  </div>
                  {inspectedOrder.deliveryFee > 0 && (
                    <div className="flex justify-between text-zinc-500 dark:text-zinc-400 tabular-nums">
                      <span>Delivery</span>
                      <span>S/ {inspectedOrder.deliveryFee.toFixed(2)}</span>
                    </div>
                  )}
                  {inspectedOrder.discount && inspectedOrder.discount > 0 ? (
                    <div className="flex justify-between text-rose-600 dark:text-rose-400 tabular-nums">
                      <span>Descuento</span>
                      <span>- S/ {inspectedOrder.discount.toFixed(2)}</span>
                    </div>
                  ) : null}
                  <div className="flex items-baseline justify-between pt-2 border-t border-zinc-200/80 dark:border-zinc-800">
                    <span className="text-xs font-medium text-zinc-700 dark:text-zinc-300">
                      Total comanda
                    </span>
                    <span className="text-base font-semibold text-zinc-950 dark:text-white tabular-nums">
                      S/ {inspectedOrder.total.toFixed(2)}
                    </span>
                  </div>
                </div>
              </div>
            </div>

            {/* Footer Actions — Single-line buttons guaranteed */}
            <div className="px-5 py-3 border-t border-zinc-200/80 dark:border-zinc-800 flex flex-wrap items-center justify-between gap-2 bg-zinc-50/60 dark:bg-zinc-950/60">
              <div className="flex items-center gap-2">
                {/* Segmented Print Group */}
                <div className="inline-flex items-center rounded-xl border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 overflow-hidden divide-x divide-zinc-200 dark:divide-zinc-700">
                  <button
                    type="button"
                    onClick={() =>
                      printThermalTicket(
                        'receipt',
                        inspectedOrder,
                        undefined,
                        buildLiveBusinessProfile({
                          companyInfo,
                          customization,
                          tenants,
                          activeTenantId: activeTenant.id,
                          orderTenantId: inspectedOrder.tenantId,
                        })
                      )
                    }
                    className="h-9 px-3 hover:bg-zinc-100 dark:hover:bg-zinc-800 text-xs font-medium text-zinc-700 dark:text-zinc-200 inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors active:scale-[0.98]"
                  >
                    <Printer className="w-3.5 h-3.5 text-zinc-500" strokeWidth={1.75} />
                    <span>Recibo</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => printThermalTicket('comanda', inspectedOrder)}
                    className="h-9 px-3 hover:bg-zinc-100 dark:hover:bg-zinc-800 text-xs font-medium text-zinc-700 dark:text-zinc-200 inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors active:scale-[0.98]"
                  >
                    <Flame className="w-3.5 h-3.5 text-zinc-500" strokeWidth={1.75} />
                    <span>Comanda</span>
                  </button>
                </div>

                <button
                  type="button"
                  onClick={() => {
                    const target = inspectedOrder;
                    setInspectedOrderId(null);
                    setOrderPendingDelete(target);
                  }}
                  title="Eliminar pedido (requiere Google Authenticator)"
                  className="h-9 px-3 rounded-xl border border-transparent hover:border-rose-200/90 dark:hover:border-rose-500/30 bg-transparent hover:bg-rose-500/10 text-xs font-medium text-rose-600 dark:text-rose-400 inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors active:scale-[0.98]"
                >
                  <Trash2 className="w-3.5 h-3.5" strokeWidth={1.75} />
                  <span>Eliminar</span>
                </button>
              </div>

              <div className="flex items-center gap-2">
                {inspectedOrder.paymentStatus !== 'pagado' && (
                  <button
                    type="button"
                    onClick={() => markOrderPaid(inspectedOrder.id)}
                    className="h-9 px-3.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors active:scale-[0.98]"
                  >
                    <CheckCircle2 className="w-3.5 h-3.5" strokeWidth={1.75} />
                    <span>Confirmar pago</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setInspectedOrderId(null)}
                  className="h-9 px-4 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 hover:bg-zinc-100 dark:hover:bg-zinc-800 text-zinc-700 dark:text-zinc-200 text-xs font-medium whitespace-nowrap shrink-0 transition-colors active:scale-[0.98]"
                >
                  Cerrar
                </button>
              </div>
            </div>
          </div>
        )}
      </dialog>

      {/* Google Authenticator Delete Verification Modal */}
      <OrderDeleteTotpModal
        order={orderPendingDelete}
        branchName={orderPendingDelete ? getBranchName(orderPendingDelete.tenantId) : ''}
        onClose={() => setOrderPendingDelete(null)}
        onAuthorizedDelete={handleAuthorizedDelete}
      />

      {/* Thermal Receipt & Kitchen Comanda Builder Modal */}
      <ThermalTicketBuilderModal
        isOpen={isThermalModalOpen}
        onClose={() => setIsThermalModalOpen(false)}
      />

      {/* Lightbox para Visualización de Evidencias */}
      <ImageLightboxModal
        isOpen={lightboxState.isOpen}
        onClose={() => setLightboxState((prev) => ({ ...prev, isOpen: false, imageUrl: null }))}
        imageUrl={lightboxState.imageUrl}
        title={lightboxState.title}
        subtitle={lightboxState.subtitle}
        metadata={lightboxState.metadata}
      />
    </div>
  );
};
