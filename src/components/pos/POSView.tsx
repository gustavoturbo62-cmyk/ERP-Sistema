import React, { useState, useEffect, useRef, useId, useMemo } from 'react';
import {
  Product,
  OrderItem,
  Order,
  OrderChannel,
  PaymentMethod,
  PaymentSplit,
  HeldOrder,
  InvoiceDocumentType,
  RestaurantTable,
  TableShape,
  Customer,
  PublicReservation,
} from '../../types/catalog';
import {
  emitInvoiceFacturalo,
  lookupRucFacturalo,
} from '../../utils/facturaloApi';
import {
  resolveProductAvailability,
  resolveProductBasePrice,
  resolveSizePrice,
} from '../../utils/productPricing';
import { OrderItemBreakdown } from '../common/OrderItemBreakdown';
import {
  loadHeldOrders,
  saveHeldOrders,
  appendSunatInvoiceRecord,
  PUBLIC_RESERVATIONS_KEY,
  loadPublicReservations,
  savePublicReservations,
  getUpcomingReservationsForTenant,
} from '../../utils/posOperations';
import { POSReservationsModal } from './POSReservationsModal';
import { POSOrderConfirmModal, POSOrderConfirmPayload } from './POSOrderConfirmModal';
import { useOrderCatalog } from '../../context/OrderCatalogContext';
import { getStoreCategories } from '../store/StorefrontWidgets';
import { useSettings } from '../../context/SettingsContext';
import { useRBAC } from '../../context/RBACContext';
import { useStoreCustomer } from '../../context/StoreCustomerContext';
import { lookupPersonByDni } from '../../utils/dniLookup';
import { ProductCustomizerModal } from '../common/ProductCustomizerModal';
import { CategoryIconBadge } from '../common/CategoryIconBadge';
import { ThermalTicketBuilderModal } from './ThermalTicketBuilderModal';
import { TableOperationsModal } from './TableOperationsModal';
import { TableQRModal } from './TableQRModal';
import {
  POSFloorPlanBuilder,
  FLOOR_ZONES_STORAGE_KEY,
  loadBranchFloorZonesRecord,
  saveBranchFloorZonesRecord,
  BranchFloorZonesRecord,
} from './POSFloorPlanBuilder';
import { OfflineStatusBadge } from '../common/OfflineStatusBadge';
import { CustomerAddressMapPicker } from './CustomerAddressMapPicker';
import { calculateDynamicDeliveryFee } from '../../utils/culqiCheckout';
import { printThermalTicket } from '../../utils/thermalPrinter';
import { getLocalIsoDate } from '../../utils/deliveryOperations';
import {
  computeFinanceDaySummary,
  loadFinanceExpenses,
  saveFinanceExpenses,
  loadCashClosings,
  saveCashClosings,
  DailyCashClosing,
  FinanceExpense,
  ExpenseCategory,
  ExpensePaymentSource,
  EXPENSE_CATEGORY_LABELS,
  EXPENSE_SOURCE_LABELS,
} from '../../utils/financeOperations';
import {
  Receipt,
  Plus,
  Minus,
  Trash2,
  UtensilsCrossed,
  ShoppingBag,
  Bike,
  User as UserIcon,
  CreditCard,
  Banknote,
  Smartphone,
  Flame,
  Search,
  Lock,
  Unlock,
  Coins,
  X,
  LayoutGrid,
  Users,
  Wrench,
  Edit2,
  ChevronLeft,
  ChevronRight,
  CheckCircle2,
  Fingerprint,
  Loader2,
  MapPin,
  Mail,
  Phone,
  ChevronDown,
  Printer,
  QrCode,
  Sun,
  Moon,
  Sparkles,
  Tag,
  Wallet,
  PauseCircle,
  PlayCircle,
  Ban,
  FileCheck2,
  Split,
  SlidersHorizontal,
  MessageSquarePlus,
  Map as MapIcon,
  CalendarClock,
  BellRing,
  UserPlus,
  UserCheck,
} from 'lucide-react';
import { useBenefits, buildFreeRewardOrderItem, formatRewardBenefitLabel } from '../../context/BenefitsContext';
import { PointReward } from '../../types/benefits';

interface CashRegisterSession {
  isOpen: boolean;
  openedAt?: string;
  initialFloat: number;
  cashierName: string;
}

export interface POSViewProps {
  activeTab?: 'carta' | 'mesas';
  onTabChange?: (tab: 'carta' | 'mesas') => void;
  hideHeader?: boolean;
}

export const POSView: React.FC<POSViewProps> = ({
  activeTab: propActiveTab,
  onTabChange: propOnTabChange,
  hideHeader = false,
}) => {
  const {
    products,
    orders,
    fuelExpenses,
    customers,
    createOrder,
    updateOrderStatus,
    appendItemsToOrder,
    markOrderPaid,
    upsertCustomer,
    getTablesForTenant,
    addTable,
    updateTable,
    deleteTable,
    moveTableOrder,
    setTableBillRequested,
    setTableReservation,
    transferOrMergeTableOrder,
    splitTableOrderByItems,
  } = useOrderCatalog();
  const {
    activeTenant,
    companyInfo,
    customization,
    dispatchToast,
    openNoticeModal,
    isDarkResolved,
    updateCustomization,
  } = useSettings();
  const { currentUser } = useRBAC();
  const { rewards, redeemReward, pointsConfig, calculateRewardDiscount } = useBenefits();
  const { allCustomerAccounts, adjustAccountPointsById } = useStoreCustomer();
  const accounts = allCustomerAccounts;

  const [internalActiveTab, setInternalActiveTab] = useState<'carta' | 'mesas'>('carta');
  const activePosTab = propActiveTab ?? internalActiveTab;
  const setActivePosTab = propOnTabChange ?? setInternalActiveTab;
  const [opsTableId, setOpsTableId] = useState<string | null>(null);

  const [isUserMenuOpen, setIsUserMenuOpen] = useState(false);
  const userMenuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (userMenuRef.current && !userMenuRef.current.contains(e.target as Node)) {
        setIsUserMenuOpen(false);
      }
    };
    if (isUserMenuOpen) {
      document.addEventListener('mousedown', handleClickOutside);
    }
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
    };
  }, [isUserMenuOpen]);

  const [activeCategory, setActiveCategory] = useState<string>('todos');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedProduct, setSelectedProduct] = useState<Product | null>(null);
  const [isThermalModalOpen, setIsThermalModalOpen] = useState(false);
  const [editingNoteItemId, setEditingNoteItemId] = useState<string | null>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);

  // Cash Register State (persisted per branch and cashier)
  const cashRegisterStorageKey = `kh_cash_register_${activeTenant.id}_${currentUser.id}`;
  const [cashSession, setCashSession] = useState<CashRegisterSession>(() => {
    try {
      const saved = localStorage.getItem(cashRegisterStorageKey);
      if (saved) return JSON.parse(saved);
    } catch {
      // ignore
    }
    return {
      isOpen: false,
      initialFloat: 200.0,
      cashierName: currentUser.name,
    };
  });

  useEffect(() => {
    try {
      const saved = localStorage.getItem(cashRegisterStorageKey);
      if (saved) {
        setCashSession(JSON.parse(saved));
      } else {
        setCashSession({ isOpen: false, initialFloat: 200.0, cashierName: currentUser.name });
      }
    } catch {
      // ignore
    }
  }, [cashRegisterStorageKey, currentUser.name]);

  useEffect(() => {
    try {
      localStorage.setItem(cashRegisterStorageKey, JSON.stringify(cashSession));
    } catch {
      // ignore
    }
  }, [cashSession, cashRegisterStorageKey]);

  useEffect(() => {
    const onStorage = (e: StorageEvent) => {
      if (e.key === cashRegisterStorageKey && e.newValue) {
        try {
          setCashSession(JSON.parse(e.newValue));
        } catch {
          // ignore
        }
      }
    };
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, [cashRegisterStorageKey]);

  // Native <dialog> refs
  const aperturaDialogRef = useRef<HTMLDialogElement>(null);
  const cierreDialogRef = useRef<HTMLDialogElement>(null);
  const expenseDialogRef = useRef<HTMLDialogElement>(null);
  const customerDialogRef = useRef<HTMLDialogElement>(null);
  const tableEditorDialogRef = useRef<HTMLDialogElement>(null);
  const mobileCartDialogRef = useRef<HTMLDialogElement>(null);

  const aperturaTitleId = useId();
  const cierreTitleId = useId();
  const expenseTitleId = useId();
  const customerTitleId = useId();
  const tableEditorTitleId = useId();
  const mobileCartTitleId = useId();

  const [isAperturaModalOpen, setIsAperturaModalOpen] = useState(false);
  const [isCierreModalOpen, setIsCierreModalOpen] = useState(false);
  const [isExpenseModalOpen, setIsExpenseModalOpen] = useState(false);
  const [expAmount, setExpAmount] = useState('');
  const [expCategory, setExpCategory] = useState<ExpenseCategory>('insumos');
  const [expSource, setExpSource] = useState<ExpensePaymentSource>('caja_chica');
  const [expDescription, setExpDescription] = useState('');
  const [countedCashInput, setCountedCashInput] = useState('');
  const [inputFloatAmount, setInputFloatAmount] = useState('200.00');
  const [isMobileCartOpen, setIsMobileCartOpen] = useState(false);
  const [isCustomerPopoverOpen, setIsCustomerPopoverOpen] = useState(false);
  const customerPopoverRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!isCustomerPopoverOpen) return;
    const handleOutside = (e: MouseEvent) => {
      if (customerPopoverRef.current && !customerPopoverRef.current.contains(e.target as Node)) {
        setIsCustomerPopoverOpen(false);
      }
    };
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setIsCustomerPopoverOpen(false);
    };
    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('keydown', handleEsc);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('keydown', handleEsc);
    };
  }, [isCustomerPopoverOpen]);

  // Ticket / Comanda State
  const [ticketItems, setTicketItems] = useState<OrderItem[]>([]);
  const [channel, setChannel] = useState<OrderChannel>('pos-salon');
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('efectivo');

  // Pago Mixto + Calculadora de Vuelto
  const [isSplitPayment, setIsSplitPayment] = useState(false);
  const [paymentSplits, setPaymentSplits] = useState<PaymentSplit[]>([
    { method: 'yape_plin', amount: 0 },
    { method: 'efectivo', amount: 0 },
  ]);
  const [cashReceivedInput, setCashReceivedInput] = useState('');

  // Pedidos en Espera (Hold Orders)
  const [heldOrders, setHeldOrders] = useState<HeldOrder[]>(() => loadHeldOrders());
  const [isHoldModalOpen, setIsHoldModalOpen] = useState(false);
  const [holdLabelInput, setHoldLabelInput] = useState('');
  const [isHeldListOpen, setIsHeldListOpen] = useState(false);

  // Reservas (Búsqueda por Nombre / DNI + Alertas 30-60 min antes)
  const [publicReservations, setPublicReservations] = useState<PublicReservation[]>(() =>
    loadPublicReservations()
  );
  const [isReservationsModalOpen, setIsReservationsModalOpen] = useState(false);
  const [reservationQuickSearch, setReservationQuickSearch] = useState('');
  const [reservationTick, setReservationTick] = useState(0);
  const alertedReservationKeysRef = useRef<Set<string>>(new Set());

  useEffect(() => {
    const onStorage = (e: StorageEvent) => {
      if (e.key === PUBLIC_RESERVATIONS_KEY) {
        setPublicReservations(loadPublicReservations());
      }
    };
    window.addEventListener('storage', onStorage);
    const interval = window.setInterval(() => {
      setPublicReservations(loadPublicReservations());
      setReservationTick((t) => t + 1);
    }, 30000);
    return () => {
      window.removeEventListener('storage', onStorage);
      window.clearInterval(interval);
    };
  }, []);

  const upcomingReservations = useMemo(() => {
    void reservationTick;
    return getUpcomingReservationsForTenant(publicReservations, activeTenant.id, 60);
  }, [publicReservations, activeTenant.id, reservationTick]);

  const upcomingReservationsByTable = useMemo(() => {
    const map = new Map<string, { reservation: PublicReservation; minutesUntil: number }>();
    for (const item of upcomingReservations) {
      if (item.reservation.tableId && !map.has(item.reservation.tableId)) {
        map.set(item.reservation.tableId, item);
      }
    }
    return map;
  }, [upcomingReservations]);

  const todayActiveReservationsCount = useMemo(() => {
    const todayStr = new Date().toISOString().split('T')[0];
    return publicReservations.filter(
      (r) =>
        r.tenantId === activeTenant.id &&
        r.date === todayStr &&
        (r.status === 'pendiente' || r.status === 'confirmada')
    ).length;
  }, [publicReservations, activeTenant.id]);

  // Proactive toast alerts at ≤ 60 min and ≤ 30 min before reservation time
  useEffect(() => {
    for (const { reservation, minutesUntil } of upcomingReservations) {
      const tableLabel = reservation.tableName || reservation.zone || 'Mesa';
      if (minutesUntil <= 30) {
        const key30 = `${reservation.id}::30`;
        if (!alertedReservationKeysRef.current.has(key30)) {
          alertedReservationKeysRef.current.add(key30);
          alertedReservationKeysRef.current.add(`${reservation.id}::60`);
          dispatchToast(
            minutesUntil <= 0
              ? 'Reserva llegando ahora'
              : `Reserva próxima en ${minutesUntil} min`,
            `${reservation.customerName}${reservation.customerDni ? ` (DNI ${reservation.customerDni})` : ''} · ${tableLabel} (${reservation.time}).`,
            'warning'
          );
        }
      } else if (minutesUntil <= 60) {
        const key60 = `${reservation.id}::60`;
        if (!alertedReservationKeysRef.current.has(key60)) {
          alertedReservationKeysRef.current.add(key60);
          dispatchToast(
            `Reserva en ${minutesUntil} min`,
            `${reservation.customerName} · ${tableLabel} a las ${reservation.time}.`,
            'info'
          );
        }
      }
    }
  }, [upcomingReservations, dispatchToast]);

  const handleUpdateReservationStatus = (
    reservationId: string,
    status: PublicReservation['status']
  ) => {
    const next = loadPublicReservations().map((r) =>
      r.id === reservationId ? { ...r, status } : r
    );
    savePublicReservations(next);
    setPublicReservations(next);
    const target = next.find((r) => r.id === reservationId);
    if (target?.tableId && (status === 'cancelada' || status === 'no_show')) {
      setTableReservation(target.tableId, null);
    }
    dispatchToast(
      'Reserva Actualizada',
      status === 'no_show'
        ? 'Reserva marcada como No llegó y mesa liberada.'
        : 'Estado de reserva actualizado.',
      'info'
    );
  };

  const handleSeatReservation = (res: PublicReservation, tableId?: string) => {
    const finalTableId = tableId || res.tableId;
    const targetTable = finalTableId
      ? branchTables.find((t) => t.id === finalTableId)
      : undefined;

    const next = loadPublicReservations().map((r) =>
      r.id === res.id
        ? {
            ...r,
            status: 'sentada' as const,
            tableId: targetTable?.id || r.tableId,
            tableName: targetTable?.name || r.tableName,
          }
        : r
    );
    savePublicReservations(next);
    setPublicReservations(next);

    if (res.type === 'mesa' && targetTable) {
      setSelectedTableId(targetTable.id);
      setChannel('pos-salon');
      setTableReservation(targetTable.id, null);
    } else if (res.type === 'pedido') {
      setChannel(res.deliveryMode === 'delivery' ? 'pos-delivery' : 'pos-takeaway');
    }

    if (res.preOrderItems && res.preOrderItems.length > 0) {
      setTicketItems((prev) => [...prev, ...res.preOrderItems!]);
    }

    setIsReservationsModalOpen(false);
    setActivePosTab('carta');
    dispatchToast(
      res.type === 'mesa' ? 'Cliente Sentado en Mesa' : 'Pedido Programado Cargado',
      `${res.customerName}${targetTable ? ` en ${targetTable.name}` : ''}${
        res.preOrderItems?.length ? ` · ${res.preOrderItems.length} producto(s) pre-ordenados cargados` : ''
      }.`,
      'success'
    );
  };

  // Comprobante SUNAT en Checkout
  const [invoiceDocType, setInvoiceDocType] = useState<InvoiceDocumentType>('boleta_simple');
  const [invoiceDocNumber, setInvoiceDocNumber] = useState('');
  const [invoiceBusinessName, setInvoiceBusinessName] = useState('');
  const [invoiceFiscalAddress, setInvoiceFiscalAddress] = useState('');
  const [isLookingUpRuc, setIsLookingUpRuc] = useState(false);

  // Anulación Controlada de Pedidos
  const [isVoidOrdersModalOpen, setIsVoidOrdersModalOpen] = useState(false);
  const [voidTargetOrder, setVoidTargetOrder] = useState<Order | null>(null);
  const [voidReasonInput, setVoidReasonInput] = useState('');

  // Floor Tables & Builder State
  const branchTables = getTablesForTenant(activeTenant.id);
  const [branchZonesRecord, setBranchZonesRecord] = useState<BranchFloorZonesRecord>(() =>
    loadBranchFloorZonesRecord()
  );

  useEffect(() => {
    const onStorage = (e: StorageEvent) => {
      if (e.key === FLOOR_ZONES_STORAGE_KEY) {
        setBranchZonesRecord(loadBranchFloorZonesRecord());
      }
    };
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, []);

  const [selectedTableId, setSelectedTableId] = useState<string>('');
  const [showFloorMap, setShowFloorMap] = useState<boolean>(true);
  const [isTableBuilderMode, setIsTableBuilderMode] = useState<boolean>(false);
  const [activeZoneFilter, setActiveZoneFilter] = useState<string>(() => {
    const rec = loadBranchFloorZonesRecord();
    const saved = rec.zonesByTenant?.[activeTenant.id];
    if (saved && saved.length > 0) return saved[0];
    return 'Salón Principal';
  });

  // Table Editor Modal State
  const [isTableModalOpen, setIsTableModalOpen] = useState(false);
  const [editingTable, setEditingTable] = useState<RestaurantTable | null>(null);
  const [isQrModalOpen, setIsQrModalOpen] = useState(false);
  const [qrInitialTableId, setQrInitialTableId] = useState<string | null>(null);
  const [tblName, setTblName] = useState('');
  const [tblZone, setTblZone] = useState('Salón Principal');
  const [tblCapacity, setTblCapacity] = useState(4);
  const [tblShape, setTblShape] = useState<TableShape>('square');

  // Clear selectedTableId only if switching to a branch where that table doesn't exist
  useEffect(() => {
    if (selectedTableId && !branchTables.some((t) => t.id === selectedTableId)) {
      setSelectedTableId('');
    }
  }, [branchTables, selectedTableId]);

  const selectedTable = selectedTableId
    ? branchTables.find((t) => t.id === selectedTableId) || null
    : null;

  // Customer Identification & Registration State
  const [selectedCustomer, setSelectedCustomer] = useState<Customer | null>(null);
  const [quickDniInput, setQuickDniInput] = useState('');
  const [isLookingUpDni, setIsLookingUpDni] = useState(false);
  const [isCustomerModalOpen, setIsCustomerModalOpen] = useState(false);
  const [confirmModalMode, setConfirmModalMode] = useState<'takeaway' | 'delivery' | null>(null);
  const [appliedReward, setAppliedReward] = useState<PointReward | null>(null);
  const [customerSearchMatches, setCustomerSearchMatches] = useState<Customer[]>([]);
  const [showCustomerSearchDropdown, setShowCustomerSearchDropdown] = useState(false);

  // Matched Storefront Customer Account (Omnichannel Loyalty Sync)
  const matchedStoreAccount = useMemo(() => {
    if (!selectedCustomer) return null;
    const cleanDni = (selectedCustomer.dni || '').replace(/\D/g, '');
    const cleanPhone = (selectedCustomer.whatsapp || '').replace(/\D/g, '').slice(-9);
    return (
      accounts.find(
        (a) =>
          (cleanDni.length >= 8 && a.dni && a.dni.replace(/\D/g, '') === cleanDni) ||
          (cleanPhone.length >= 7 && a.phone && a.phone.replace(/\D/g, '').slice(-9) === cleanPhone) ||
          (a.fullName &&
            selectedCustomer.fullName &&
            a.fullName.toLowerCase().trim() === selectedCustomer.fullName.toLowerCase().trim())
      ) || null
    );
  }, [selectedCustomer, accounts]);

  const customerPoints = matchedStoreAccount
    ? (matchedStoreAccount.points || 0)
    : (selectedCustomer?.loyaltyPoints || 0);

  // Sync points to selectedCustomer in state if account has updated points
  useEffect(() => {
    if (selectedCustomer && matchedStoreAccount) {
      if ((selectedCustomer.loyaltyPoints ?? 0) !== (matchedStoreAccount.points ?? 0)) {
        setSelectedCustomer((prev) =>
          prev ? { ...prev, loyaltyPoints: matchedStoreAccount.points || 0 } : null
        );
      }
    }
  }, [selectedCustomer, matchedStoreAccount]);

  // Auto-apertura de caja si la caja está cerrada al ingresar al POS
  useEffect(() => {
    if (!cashSession.isOpen) {
      setIsAperturaModalOpen(true);
    }
  }, [cashSession.isOpen]);

  // Customer Form Fields (DNI API + Manual)
  const [custId, setCustId] = useState<string | undefined>(undefined);
  const [custDni, setCustDni] = useState('');
  const [custFullName, setCustFullName] = useState('');
  const [custEmail, setCustEmail] = useState('');
  const [custWhatsapp, setCustWhatsapp] = useState('');
  const [custAddress, setCustAddress] = useState('');
  const [custReference, setCustReference] = useState('');
  const [custCoords, setCustCoords] = useState<[number, number] | null>(null);
  const [custDistanceKm, setCustDistanceKm] = useState<number | undefined>(undefined);
  const [isMapPickerOpen, setIsMapPickerOpen] = useState(false);
  const [dniFeedbackMsg, setDniFeedbackMsg] = useState('');

  // Sync native <dialog> visibility
  useEffect(() => {
    const dlg = aperturaDialogRef.current;
    if (!dlg) return;
    if (isAperturaModalOpen) {
      if (!dlg.open) dlg.showModal();
    } else if (dlg.open) {
      dlg.close();
    }
  }, [isAperturaModalOpen]);

  useEffect(() => {
    const dlg = cierreDialogRef.current;
    if (!dlg) return;
    if (isCierreModalOpen) {
      if (!dlg.open) dlg.showModal();
    } else if (dlg.open) {
      dlg.close();
    }
  }, [isCierreModalOpen]);

  useEffect(() => {
    const dlg = expenseDialogRef.current;
    if (!dlg) return;
    if (isExpenseModalOpen) {
      if (!dlg.open) dlg.showModal();
    } else if (dlg.open) {
      dlg.close();
    }
  }, [isExpenseModalOpen]);

  useEffect(() => {
    const onOpenCashClose = () => {
      setCountedCashInput('');
      setIsCierreModalOpen(true);
    };
    const onOpenCashRegister = () => {
      setIsAperturaModalOpen(true);
    };
    const onOpenExpense = () => {
      setExpAmount('');
      setExpCategory('insumos');
      setExpSource('caja_chica');
      setExpDescription('');
      setIsExpenseModalOpen(true);
    };
    window.addEventListener('kh:open-cash-close-modal', onOpenCashClose);
    window.addEventListener('kh:open-cash-open-modal', onOpenCashRegister);
    window.addEventListener('kh:open-cash-expense-modal', onOpenExpense);
    return () => {
      window.removeEventListener('kh:open-cash-close-modal', onOpenCashClose);
      window.removeEventListener('kh:open-cash-open-modal', onOpenCashRegister);
      window.removeEventListener('kh:open-cash-expense-modal', onOpenExpense);
    };
  }, []);

  useEffect(() => {
    window.dispatchEvent(
      new CustomEvent('kh:cash-session-changed', {
        detail: {
          key: cashRegisterStorageKey,
          session: cashSession,
        },
      })
    );
  }, [cashSession, cashRegisterStorageKey]);

  useEffect(() => {
    const dlg = customerDialogRef.current;
    if (!dlg) return;
    if (isCustomerModalOpen) {
      if (!dlg.open) dlg.showModal();
    } else if (dlg.open) {
      dlg.close();
    }
  }, [isCustomerModalOpen]);

  useEffect(() => {
    const dlg = tableEditorDialogRef.current;
    if (!dlg) return;
    if (isTableModalOpen) {
      if (!dlg.open) dlg.showModal();
    } else if (dlg.open) {
      dlg.close();
    }
  }, [isTableModalOpen]);

  useEffect(() => {
    const dlg = mobileCartDialogRef.current;
    if (!dlg) return;
    if (isMobileCartOpen) {
      if (!dlg.open) dlg.showModal();
    } else if (dlg.open) {
      dlg.close();
    }
  }, [isMobileCartOpen]);

  // Zones / Floors for active branch (persisted in kh_floor_zones_v1 so users can create, rename & delete floors)
  const availableZones = useMemo(() => {
    const savedZones = branchZonesRecord.zonesByTenant?.[activeTenant.id];
    if (Array.isArray(savedZones) && savedZones.length > 0) {
      const merged = [...savedZones];
      branchTables.forEach((t) => {
        if (t.zone && !merged.includes(t.zone)) {
          merged.push(t.zone);
        }
      });
      return merged;
    }
    const initialSet = new Set<string>(['Salón Principal', 'Terraza', 'Barra']);
    branchTables.forEach((t) => {
      if (t.zone) initialSet.add(t.zone);
    });
    return Array.from(initialSet);
  }, [branchZonesRecord, activeTenant.id, branchTables]);

  useEffect(() => {
    if (
      activeZoneFilter !== 'todas' &&
      availableZones.length > 0 &&
      !availableZones.includes(activeZoneFilter)
    ) {
      setActiveZoneFilter(availableZones[0]);
    }
  }, [availableZones, activeZoneFilter]);

  const visibleTables = useMemo(() => {
    if (activeZoneFilter === 'todas') return branchTables;
    return branchTables.filter((t) => t.zone === activeZoneFilter);
  }, [branchTables, activeZoneFilter]);

  // Active live salon orders mapped by tableId or tableNumber
  const activeSalonOrdersByTable = useMemo(() => {
    const map = new Map<string, typeof orders[number]>();
    orders
      .filter(
        (o) =>
          o.tenantId === activeTenant.id &&
          (o.channel === 'pos-salon' ||
            (o.channel === 'online' &&
              Boolean(o.tableId || o.tableNumber) &&
              o.paymentStatus === 'pagado')) &&
          o.status !== 'entregado' &&
          o.status !== 'cancelado'
      )
      .forEach((o) => {
        if (o.tableId && !map.has(o.tableId)) {
          map.set(o.tableId, o);
        } else if (o.tableNumber) {
          const matchTbl = branchTables.find((t) => t.name === o.tableNumber);
          if (matchTbl && !map.has(matchTbl.id)) {
            map.set(matchTbl.id, o);
          }
        }
      });
    return map;
  }, [orders, activeTenant.id, branchTables]);

  const occupiedTablesCount = useMemo(() => {
    return activeSalonOrdersByTable.size;
  }, [activeSalonOrdersByTable]);

  // Filter catalog products & count per category
  const availableBranchProducts = useMemo(() => {
    return products.filter((p) => resolveProductAvailability(p, activeTenant.id));
  }, [products, activeTenant.id]);

  const productCountByCategory = useMemo(() => {
    const map: Record<string, number> = { todos: availableBranchProducts.length };
    availableBranchProducts.forEach((p) => {
      map[p.category] = (map[p.category] || 0) + 1;
    });
    return map;
  }, [availableBranchProducts]);

  const filteredProducts = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return availableBranchProducts.filter((p) => {
      const matchesCategory = activeCategory === 'todos' || p.category === activeCategory;
      const matchesSearch =
        !q ||
        p.name.toLowerCase().includes(q) ||
        p.description.toLowerCase().includes(q);
      return matchesCategory && matchesSearch;
    });
  }, [availableBranchProducts, activeCategory, searchQuery]);

  // Quick quantity lookup by productId in active comanda
  const ticketQtyByProductId = useMemo(() => {
    const map: Record<string, { qty: number; lastItemId: string }> = {};
    ticketItems.forEach((it) => {
      const cur = map[it.productId];
      map[it.productId] = {
        qty: (cur?.qty || 0) + it.quantity,
        lastItemId: it.itemId,
      };
    });
    return map;
  }, [ticketItems]);

  const subtotal = ticketItems.reduce((acc, item) => acc + item.totalPrice, 0);
  const activeBranchTariff = activeTenant.operations?.deliveryTariff || companyInfo.deliveryTariff;
  const currentCustomerDistanceKm = selectedCustomer?.distanceKm ?? custDistanceKm ?? null;
  const dynamicDelivery = calculateDynamicDeliveryFee({
    orderMode: channel === 'pos-delivery' ? 'delivery' : 'pickup',
    distanceKm: currentCustomerDistanceKm,
    branchMaxRadiusKm: activeTenant.operations?.deliveryRadiusKm || 8,
    cartSubtotal: subtotal,
    tariff: activeBranchTariff,
  });
  const deliveryExtra = channel === 'pos-delivery' && ticketItems.length > 0 ? dynamicDelivery.feeSoles : 0;
  const rewardDiscount = appliedReward ? calculateRewardDiscount(appliedReward, subtotal) : 0;
  const total = Math.max(0, subtotal + deliveryExtra - rewardDiscount);
  const totalUnits = ticketItems.reduce((acc, item) => acc + item.quantity, 0);

  const handleAddItemToTicket = (item: OrderItem) => {
    setTicketItems((prev) => {
      const existingIdx = prev.findIndex(
        (i) =>
          i.productId === item.productId &&
          i.size?.id === item.size?.id &&
          JSON.stringify(i.subOptions) === JSON.stringify(item.subOptions) &&
          JSON.stringify(i.extras) === JSON.stringify(item.extras) &&
          (i.notes || '') === (item.notes || '')
      );
      if (existingIdx >= 0) {
        const copy = [...prev];
        const existing = copy[existingIdx];
        const nextQty = existing.quantity + item.quantity;
        copy[existingIdx] = {
          ...existing,
          quantity: nextQty,
          totalPrice: existing.unitPrice * nextQty,
        };
        return copy;
      }
      return [...prev, item];
    });
  };

  const handleUpdateItemNote = (itemId: string, noteText: string) => {
    setTicketItems((prev) =>
      prev.map((item) => (item.itemId === itemId ? { ...item, notes: noteText } : item))
    );
  };

  // Detect whether a product has ANY configurable type, options, sub-options, conditional logic, or extras
  const productRequiresCustomizer = (product: Product): boolean => {
    if (product.productType === 'half_and_half' || product.productType === 'apparel') {
      return true;
    }
    const hasActiveSubOptions =
      Array.isArray(product.subOptions) &&
      product.subOptions.some(
        (g) => g.enabled !== false && Array.isArray(g.choices) && g.choices.length > 0
      );
    if (hasActiveSubOptions) return true;

    const hasActiveExtras =
      Array.isArray(product.allowedExtras) &&
      product.allowedExtras.some((e) => e.enabled !== false);
    if (hasActiveExtras) return true;

    return false;
  };

  // Direct 1-tap add ONLY for simple products with no configurable type, sub-options, conditional logic, or extras
  const handleQuickAddProduct = (
    product: Product,
    chosenSize?: Product['sizes'][number]
  ) => {
    if (productRequiresCustomizer(product)) {
      setSelectedProduct(product);
      return;
    }

    const enabledSizes = product.hasSizes ? product.sizes.filter((s) => s.enabled) : [];
    if (product.hasSizes && enabledSizes.length > 0 && !chosenSize) {
      if (enabledSizes.length === 1) {
        chosenSize = enabledSizes[0];
      } else {
        setSelectedProduct(product);
        return;
      }
    }

    const unitPrice = chosenSize
      ? resolveSizePrice(product, chosenSize, activeTenant.id)
      : resolveProductBasePrice(product, activeTenant.id);

    const newItem: OrderItem = {
      itemId: `pos-item-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      productId: product.id,
      productName: product.name,
      productImage: product.imageUrl,
      size: chosenSize
        ? {
            id: chosenSize.id,
            name: chosenSize.name,
            slices: chosenSize.slices,
            price: unitPrice,
          }
        : undefined,
      subOptions: [],
      extras: [],
      unitPrice,
      quantity: 1,
      totalPrice: unitPrice,
    };

    handleAddItemToTicket(newItem);
  };

  const handleRemoveTicketItem = (itemId: string) => {
    setTicketItems((prev) => prev.filter((i) => i.itemId !== itemId));
  };

  const handleUpdateItemQty = (itemId: string, delta: number) => {
    setTicketItems((prev) =>
      prev
        .map((item) => {
          if (item.itemId === itemId) {
            const nextQty = item.quantity + delta;
            if (nextQty <= 0) return null;
            return {
              ...item,
              quantity: nextQty,
              totalPrice: item.unitPrice * nextQty,
            };
          }
          return item;
        })
        .filter(Boolean) as OrderItem[]
    );
  };

  // Cash Register handlers
  const handleOpenCashRegister = (e: React.FormEvent) => {
    e.preventDefault();
    const amount = parseFloat(inputFloatAmount) || 0;
    setCashSession({
      isOpen: true,
      openedAt: new Date().toISOString(),
      initialFloat: amount,
      cashierName: currentUser.name,
    });
    setIsAperturaModalOpen(false);
    dispatchToast('Caja Aperturada', `Turno iniciado con fondo de caja de S/ ${amount.toFixed(2)}.`, 'success');
  };

  const closingDaySummary = useMemo(() => {
    const today = getLocalIsoDate();
    const financeExpenses = isCierreModalOpen ? loadFinanceExpenses() : [];
    return computeFinanceDaySummary(orders, fuelExpenses, financeExpenses, {
      tenantId: activeTenant.id,
      date: today,
    });
  }, [orders, fuelExpenses, activeTenant.id, isCierreModalOpen]);

  const handleCloseCashRegister = () => {
    setCountedCashInput('');
    setIsCierreModalOpen(true);
  };

  const handleConfirmCloseCashRegister = (e: React.FormEvent) => {
    e.preventDefault();
    const closing: DailyCashClosing = {
      id: `cls-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      date: closingDaySummary.date,
      tenantId: activeTenant.id,
      tenantName: activeTenant.name.replace('Gastro - ', ''),
      totalRevenue: closingDaySummary.totalRevenue,
      cashRevenue: closingDaySummary.cashRevenue,
      digitalRevenue: closingDaySummary.digitalRevenue,
      fuelExpensesTotal: closingDaySummary.fuelExpensesTotal,
      fuelFromRouteCash: closingDaySummary.fuelFromRouteCash,
      fuelFromPettyCash: closingDaySummary.fuelFromPettyCash,
      otherExpensesTotal: closingDaySummary.otherExpensesTotal,
      otherExpensesFromCash: closingDaySummary.otherExpensesFromCash,
      expectedCashInDrawer: cashSession.initialFloat + closingDaySummary.expectedCashInDrawer,
      netBalance: closingDaySummary.netBalance,
      deliveredOrdersCount: closingDaySummary.deliveredOrdersCount,
      costPerDelivery: closingDaySummary.costPerDelivery,
      closedBy: currentUser.name,
      closedAt: new Date().toISOString(),
    };
    saveCashClosings([closing, ...loadCashClosings()]);

    setCashSession({
      isOpen: false,
      initialFloat: 0,
      cashierName: currentUser.name,
    });
    setIsCierreModalOpen(false);
    dispatchToast(
      'Caja Cerrada',
      `Cierre registrado: S/ ${closingDaySummary.totalRevenue.toFixed(2)} en ventas del día.`,
      'info'
    );
  };

  const handleOpenExpenseModal = () => {
    setExpAmount('');
    setExpCategory('insumos');
    setExpSource('caja_chica');
    setExpDescription('');
    setIsExpenseModalOpen(true);
  };

  const handleSavePosExpense = (e: React.FormEvent) => {
    e.preventDefault();
    const numericAmount = parseFloat(expAmount);
    if (!Number.isFinite(numericAmount) || numericAmount <= 0) {
      dispatchToast('Monto inválido', 'Ingresa un monto mayor a S/ 0.00.', 'warning');
      return;
    }

    const newExpense: FinanceExpense = {
      id: `exp-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      tenantId: activeTenant.id,
      category: expCategory,
      amount: Math.round((numericAmount + Number.EPSILON) * 100) / 100,
      source: expSource,
      description: expDescription.trim() || EXPENSE_CATEGORY_LABELS[expCategory],
      createdBy: currentUser.name,
      createdAt: new Date().toISOString(),
    };

    const existing = loadFinanceExpenses();
    saveFinanceExpenses([newExpense, ...existing]);
    setIsExpenseModalOpen(false);
    dispatchToast(
      'Gasto Registrado',
      `S/ ${newExpense.amount.toFixed(2)} (${EXPENSE_CATEGORY_LABELS[expCategory]}) guardado en Finanzas.`,
      'success'
    );
  };

  // DNI Lookup & Customer Modal handlers
  const openCustomerModal = (prefill?: Partial<Customer>, statusNote = '') => {
    setCustId(prefill?.id);
    setCustDni(prefill?.dni || quickDniInput.replace(/\D/g, '').slice(0, 8));
    setCustFullName(prefill?.fullName || '');
    setCustEmail(prefill?.email || '');
    setCustWhatsapp(prefill?.whatsapp || '');
    setCustAddress(prefill?.address || '');
    setCustReference(prefill?.reference || '');
    setCustCoords(prefill?.latitude && prefill?.longitude ? [prefill.latitude, prefill.longitude] : null);
    setCustDistanceKm(prefill?.distanceKm);
    setDniFeedbackMsg(statusNote);
    setIsCustomerModalOpen(true);
  };

  const handleConfirmMapLocation = (coords: [number, number], addressText: string, distance: number) => {
    setCustCoords(coords);
    if (addressText) {
      setCustAddress(addressText);
    }
    setCustDistanceKm(distance);
    dispatchToast('Ubicación Fijada', `Coordenadas guardadas a ${distance} km de la sede.`, 'success');
  };

  const handleQuickCustomerSearch = async (searchTerm?: string) => {
    const raw = (searchTerm ?? quickDniInput).trim();
    if (!raw) return;

    // Check if it's 8 digits (DNI lookup)
    const digitsOnly = raw.replace(/\D/g, '');
    if (digitsOnly.length === 8 && raw.length === 8) {
      await handleQuickDniLookup(digitsOnly);
      return;
    }

    // Search by name, phone or DNI in CRM
    const q = raw.toLowerCase();
    const matches = customers.filter(
      (c) =>
        c.fullName.toLowerCase().includes(q) ||
        c.dni.includes(q) ||
        c.whatsapp.includes(q)
    );

    if (matches.length === 1) {
      setSelectedCustomer(matches[0]);
      setShowCustomerSearchDropdown(false);
      setQuickDniInput('');
      dispatchToast('Cliente Vinculado', `${matches[0].fullName} cargado (${matches[0].loyaltyPoints || 0} pts).`, 'success');
    } else if (matches.length > 1) {
      setCustomerSearchMatches(matches);
      setShowCustomerSearchDropdown(true);
    } else {
      if (digitsOnly.length === 8) {
        await handleQuickDniLookup(digitsOnly);
      } else {
        dispatchToast('No Encontrado', `No se encontró ningún cliente con "${raw}". Puedes crearlo con "+ Manual".`, 'info');
      }
    }
  };

  const handleQuickDniLookup = async (rawDniValue?: string) => {
    const clean = (rawDniValue ?? quickDniInput).replace(/\D/g, '').slice(0, 8);
    if (clean.length !== 8) {
      dispatchToast('DNI de 8 Dígitos', 'Ingresa 8 números de DNI para consultar o abre el registro manual.', 'warning');
      return;
    }

    setIsLookingUpDni(true);
    const result = await lookupPersonByDni(clean, customers);
    setIsLookingUpDni(false);

    if (result.source === 'crm' && result.existingCustomer) {
      setSelectedCustomer(result.existingCustomer);
      setQuickDniInput(clean);
      dispatchToast('Cliente Vinculado', `${result.existingCustomer.fullName} cargado desde Clientes CRM.`, 'success');
      return;
    }

    openCustomerModal(
      {
        dni: clean,
        fullName: result.fullName,
        email: result.email || '',
        whatsapp: result.whatsapp || '',
        address: result.address || '',
        reference: result.reference || '',
      },
      result.message
    );
  };

  const handleModalDniLookup = async () => {
    const clean = custDni.replace(/\D/g, '').slice(0, 8);
    if (clean.length !== 8) {
      setDniFeedbackMsg('Ingresa los 8 dígitos del DNI para consultar RENIEC.');
      return;
    }
    setIsLookingUpDni(true);
    const result = await lookupPersonByDni(clean, customers);
    setIsLookingUpDni(false);
    setDniFeedbackMsg(result.message);

    if (result.existingCustomer) {
      setCustId(result.existingCustomer.id);
      setCustFullName(result.existingCustomer.fullName);
      setCustEmail(result.existingCustomer.email);
      setCustWhatsapp(result.existingCustomer.whatsapp);
      setCustAddress(result.existingCustomer.address);
      setCustReference(result.existingCustomer.reference);
      setCustCoords(
        result.existingCustomer.latitude && result.existingCustomer.longitude
          ? [result.existingCustomer.latitude, result.existingCustomer.longitude]
          : null
      );
      setCustDistanceKm(result.existingCustomer.distanceKm);
    } else if (result.fullName) {
      setCustFullName(result.fullName);
    }
  };

  const handleSaveCustomerModal = (e: React.FormEvent) => {
    e.preventDefault();
    if (!custFullName.trim()) {
      dispatchToast('Nombre Requerido', 'Ingresa los nombres y apellidos del cliente.', 'warning');
      return;
    }

    const saved = upsertCustomer({
      id: custId,
      dni: custDni.replace(/\D/g, '').slice(0, 8),
      fullName: custFullName.trim(),
      email: custEmail.trim(),
      whatsapp: custWhatsapp.trim(),
      address: custAddress.trim(),
      reference: custReference.trim(),
      latitude: custCoords ? custCoords[0] : undefined,
      longitude: custCoords ? custCoords[1] : undefined,
      distanceKm: custDistanceKm,
      tenantId: activeTenant.id,
    });

    setSelectedCustomer(saved);
    setQuickDniInput(saved.dni || '');
    setIsCustomerModalOpen(false);
  };

  // Floor Table Builder & Floor/Zone CRUD handlers
  const persistTenantZones = (nextZones: string[]) => {
    const cleaned = Array.from(new Set(nextZones.map((z) => z.trim()).filter(Boolean)));
    const finalZones = cleaned.length > 0 ? cleaned : ['Salón Principal'];
    setBranchZonesRecord((prev) => {
      const next: BranchFloorZonesRecord = {
        ...prev,
        zonesByTenant: {
          ...(prev.zonesByTenant || {}),
          [activeTenant.id]: finalZones,
        },
      };
      saveBranchFloorZonesRecord(next);
      return next;
    });
    return finalZones;
  };

  const handleCreateZone = (zoneName: string) => {
    const trimmed = zoneName.trim();
    if (!trimmed) return;
    const nextZones = persistTenantZones([...availableZones, trimmed]);
    if (nextZones.includes(trimmed)) {
      setActiveZoneFilter(trimmed);
      dispatchToast(
        'Piso / Ambiente Creado',
        `Se creó "${trimmed}" en ${activeTenant.name}. Ahora puedes agregar mesas y detalles arquitectónicos.`,
        'success'
      );
    }
  };

  const handleRenameZone = (oldName: string, newName: string) => {
    const trimmed = newName.trim();
    if (!trimmed || trimmed === oldName) return;
    const updatedList = availableZones.map((z) => (z === oldName ? trimmed : z));
    persistTenantZones(updatedList);
    branchTables.forEach((t) => {
      if (t.zone === oldName) {
        updateTable({ ...t, zone: trimmed });
      }
    });
    setActiveZoneFilter(trimmed);
    dispatchToast(
      'Piso / Ambiente Actualizado',
      `"${oldName}" ahora se llama "${trimmed}".`,
      'success'
    );
  };

  const handleDeleteZone = (zoneName: string) => {
    if (availableZones.length <= 1) {
      dispatchToast(
        'Acción No Permitida',
        'El local debe conservar al menos un piso o ambiente activo.',
        'warning'
      );
      return;
    }
    const tablesInZone = branchTables.filter((t) => t.zone === zoneName);
    const hasOccupied = tablesInZone.some((t) => activeSalonOrdersByTable.has(t.id));
    if (hasOccupied) {
      dispatchToast(
        'Piso con Mesas en Consumo',
        `No puedes eliminar "${zoneName}" mientras tenga mesas con comandas abiertas.`,
        'warning'
      );
      return;
    }
    tablesInZone.forEach((t) => deleteTable(t.id));
    const remaining = persistTenantZones(availableZones.filter((z) => z !== zoneName));
    setActiveZoneFilter(remaining[0] || 'Salón Principal');
    dispatchToast(
      'Piso / Ambiente Eliminado',
      `Se eliminó "${zoneName}" y sus elementos del plano de ${activeTenant.name}.`,
      'info'
    );
  };

  const handleOpenCreateTable = () => {
    setEditingTable(null);
    const targetZone =
      activeZoneFilter === 'todas'
        ? availableZones[0] || 'Salón Principal'
        : activeZoneFilter;
    const zoneCount = branchTables.filter((t) => t.zone === targetZone).length;
    setTblName(`Mesa ${zoneCount + 1}`);
    setTblZone(targetZone);
    setTblCapacity(4);
    setTblShape('square');
    setIsTableModalOpen(true);
  };

  const handleOpenEditTable = (table: RestaurantTable) => {
    setEditingTable(table);
    setTblName(table.name);
    setTblZone(table.zone);
    setTblCapacity(table.capacity);
    setTblShape(table.shape);
    setIsTableModalOpen(true);
  };

  const handleSaveTableModal = (e: React.FormEvent) => {
    e.preventDefault();
    if (!tblName.trim()) return;
    const chosenZone = tblZone.trim() || availableZones[0] || 'Salón Principal';
    if (!availableZones.includes(chosenZone)) {
      persistTenantZones([...availableZones, chosenZone]);
    }
    if (editingTable) {
      updateTable({
        ...editingTable,
        name: tblName.trim(),
        zone: chosenZone,
        capacity: tblCapacity,
        shape: tblShape,
      });
      dispatchToast('Mesa Actualizada', `Se guardaron los cambios de ${tblName.trim()}.`, 'success');
    } else {
      const created = addTable({
        tenantId: activeTenant.id,
        name: tblName.trim(),
        zone: chosenZone,
        capacity: tblCapacity,
        shape: tblShape,
      });
      setSelectedTableId(created.id);
      setActiveZoneFilter(chosenZone);
      dispatchToast('Mesa Creada', `Se agregó ${created.name} en ${chosenZone}.`, 'success');
    }
    setIsTableModalOpen(false);
  };

  const handleConfirmDeleteTable = (table: RestaurantTable) => {
    if (activeSalonOrdersByTable.has(table.id)) {
      dispatchToast(
        'Mesa con Comanda Activa',
        `Cobra o transfiere la cuenta de ${table.name} antes de eliminarla del plano.`,
        'warning'
      );
      return;
    }
    openNoticeModal({
      title: `¿Eliminar ${table.name}?`,
      message: `Se retirará "${table.name}" (${table.zone}) del plano de ${activeTenant.name}.`,
      tone: 'danger',
      confirmLabel: 'Eliminar Mesa',
      cancelLabel: 'Cancelar',
      onConfirm: () => {
        deleteTable(table.id);
        dispatchToast('Mesa Eliminada', `Se retiró ${table.name} de ${table.zone}.`, 'info');
      },
    });
  };

  const branchHeldOrders = useMemo(
    () => heldOrders.filter((h) => h.tenantId === activeTenant.id),
    [heldOrders, activeTenant.id]
  );

  const recentVoidableOrders = useMemo(
    () =>
      orders
        .filter((o) => o.tenantId === activeTenant.id && o.status !== 'cancelado')
        .slice(0, 12),
    [orders, activeTenant.id]
  );

  const computePaymentOutcome = (amountDue: number) => {
    if (isSplitPayment) {
      const validSplits = paymentSplits.filter((s) => Number(s.amount) > 0);
      const covered = validSplits.reduce((acc, s) => acc + Number(s.amount || 0), 0);
      const missing = Math.max(0, Number((amountDue - covered).toFixed(2)));
      const change = Math.max(0, Number((covered - amountDue).toFixed(2)));
      const primaryMethod = validSplits[0]?.method || paymentMethod;
      return { validSplits, covered, missing, change, primaryMethod };
    }
    const received =
      paymentMethod === 'efectivo' && cashReceivedInput.trim() !== ''
        ? Number(cashReceivedInput)
        : amountDue;
    const change =
      paymentMethod === 'efectivo'
        ? Math.max(0, Number((received - amountDue).toFixed(2)))
        : 0;
    return {
      validSplits: undefined,
      covered: received,
      missing: paymentMethod === 'efectivo' && received < amountDue ? Number((amountDue - received).toFixed(2)) : 0,
      change,
      primaryMethod: paymentMethod,
    };
  };

  const handleParkCurrentOrder = () => {
    if (ticketItems.length === 0) {
      dispatchToast('Carrito Vacío', 'Agrega productos antes de poner un pedido en espera.', 'warning');
      return;
    }
    const label = holdLabelInput.trim() || selectedCustomer?.fullName || `Espera #${branchHeldOrders.length + 1}`;
    const newHeld: HeldOrder = {
      id: `hold-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      tenantId: activeTenant.id,
      label,
      channel,
      items: ticketItems,
      customerId: selectedCustomer?.id,
      customerDni: selectedCustomer?.dni,
      customerName: selectedCustomer?.fullName,
      customerPhone: selectedCustomer?.whatsapp,
      customerEmail: selectedCustomer?.email,
      deliveryAddress: selectedCustomer?.address,
      deliveryReference: selectedCustomer?.reference,
      createdAt: new Date().toISOString(),
      createdBy: currentUser.name,
    };
    const updated = [newHeld, ...heldOrders];
    setHeldOrders(updated);
    saveHeldOrders(updated);
    setTicketItems([]);
    setHoldLabelInput('');
    setIsHoldModalOpen(false);
    dispatchToast('Pedido en Espera', `"${label}" quedó guardado para retomarlo luego.`, 'info');
  };

  const handleResumeHeldOrder = (held: HeldOrder) => {
    const applyResume = () => {
      setChannel(held.channel);
      setTicketItems(held.items);
      if (held.customerId || held.customerName) {
        const found = customers.find((c) => c.id === held.customerId) || null;
        setSelectedCustomer(found);
      }
      const updated = heldOrders.filter((h) => h.id !== held.id);
      setHeldOrders(updated);
      saveHeldOrders(updated);
      setIsHeldListOpen(false);
      dispatchToast('Pedido Retomado', `"${held.label}" cargado en la comanda.`, 'success');
    };

    if (ticketItems.length > 0) {
      openNoticeModal({
        title: 'Reemplazar Comanda Actual',
        message: `Tienes ${ticketItems.length} ítem(s) en la comanda actual. ¿Deseas reemplazarlos con "${held.label}"?`,
        tone: 'warning',
        confirmLabel: 'Retomar Espera',
        cancelLabel: 'Cancelar',
        onConfirm: applyResume,
      });
      return;
    }
    applyResume();
  };

  const handleDiscardHeldOrder = (held: HeldOrder) => {
    openNoticeModal({
      title: 'Descartar Pedido en Espera',
      message: `Se eliminará "${held.label}" (${held.items.length} ítems) de la lista de espera.`,
      tone: 'danger',
      confirmLabel: 'Descartar',
      cancelLabel: 'Seguir Guardando',
      onConfirm: () => {
        const updated = heldOrders.filter((h) => h.id !== held.id);
        setHeldOrders(updated);
        saveHeldOrders(updated);
      },
    });
  };

  const handleLookupInvoiceRuc = async () => {
    const clean = invoiceDocNumber.replace(/\D/g, '');
    if (clean.length !== 11) {
      dispatchToast('RUC Inválido', 'Ingresa un RUC válido de 11 dígitos para consultar SUNAT.', 'warning');
      return;
    }
    setIsLookingUpRuc(true);
    try {
      const res = await lookupRucFacturalo(clean);
      if (res.success) {
        setInvoiceBusinessName(res.razonSocial);
        setInvoiceFiscalAddress(res.direccion);
        dispatchToast('RUC Encontrado', res.razonSocial, 'success');
      } else {
        dispatchToast('RUC no encontrado', res.message || 'Ingresa la razón social manualmente.', 'warning');
      }
    } finally {
      setIsLookingUpRuc(false);
    }
  };

  const triggerSunatEmission = async (targetOrder: Order, docType: InvoiceDocumentType) => {
    if (docType === 'boleta_simple') return;
    const apiType = docType === 'factura_ruc' ? 'factura' : 'boleta';
    const emission = await emitInvoiceFacturalo({
      order: targetOrder,
      invoiceType: apiType,
      tenant: activeTenant,
      companyInfo,
    });
    appendSunatInvoiceRecord(targetOrder, apiType === 'factura' ? '01' : '03', emission);
    updateOrderStatus(targetOrder.id, targetOrder.status, {
      sunatStatus: emission.success ? 'aceptado' : 'pendiente',
      sunatSerieNumero: emission.serieNumero,
      sunatPdfUrl: emission.pdfUrl,
      sunatXmlUrl: emission.xmlUrl,
      sunatCdrUrl: emission.cdrUrl,
      sunatQrCode: emission.qrCode,
    });
    if (emission.success) {
      dispatchToast('Comprobante SUNAT Emitido', `${emission.serieNumero} aceptado correctamente.`, 'success');
    } else {
      dispatchToast('Comprobante en Contingencia', emission.errorMessage || 'Guardado como pendiente para reenvío.', 'warning');
    }
  };

  const handleConfirmVoidOrder = () => {
    if (!voidTargetOrder) return;
    const reason = voidReasonInput.trim();
    if (!reason) {
      dispatchToast('Motivo Obligatorio', 'Indica el motivo de anulación para auditoría de caja.', 'warning');
      return;
    }
    const nowIso = new Date().toISOString();
    updateOrderStatus(voidTargetOrder.id, 'cancelado', {
      voidReason: reason,
      voidedAt: nowIso,
      voidedBy: currentUser.name,
      ...(voidTargetOrder.sunatSerieNumero ? { sunatStatus: 'anulado' } : {}),
    });
    // Nota: computeFinanceDaySummary ya excluye los pedidos con status === 'cancelado' de ingresos y caja.
    // No se inserta un FinanceExpense adicional para evitar descontar 2× el monto anulado.
    dispatchToast(
      'Pedido Anulado',
      `${voidTargetOrder.orderNumber} fue anulado y registrado en auditoría.`,
      'info'
    );
    setVoidTargetOrder(null);
    setVoidReasonInput('');
  };

  const handleSendToKitchen = () => {
    if (!cashSession.isOpen) {
      setIsMobileCartOpen(false);
      setIsAperturaModalOpen(true);
      dispatchToast('Apertura Requerida', 'Debes aperturar la caja con el fondo inicial antes de emitir comandas.', 'warning');
      return;
    }

    if (ticketItems.length === 0) {
      dispatchToast('Comanda Vacía', 'Toca al menos un producto para agregarlo al pedido.', 'warning');
      return;
    }

    if (channel === 'pos-salon' && !selectedTable) {
      dispatchToast('Selecciona una Mesa', 'Elige una mesa en el constructor de salón antes de comandar.', 'warning');
      return;
    }

    if (channel === 'pos-takeaway') {
      setIsMobileCartOpen(false);
      setConfirmModalMode('takeaway');
      return;
    }

    if (channel === 'pos-delivery') {
      setIsMobileCartOpen(false);
      setConfirmModalMode('delivery');
      return;
    }

    if (invoiceDocType === 'factura_ruc' && (!invoiceDocNumber.trim() || !invoiceBusinessName.trim())) {
      dispatchToast('Datos de Factura', 'Ingresa RUC (11 dígitos) y Razón Social para emitir Factura.', 'warning');
      return;
    }

    const payOutcome = computePaymentOutcome(total);
    if (channel !== 'pos-salon' && payOutcome.missing > 0) {
      dispatchToast('Monto Incompleto', `Falta cubrir S/ ${payOutcome.missing.toFixed(2)} del total.`, 'warning');
      return;
    }

    const displayCustomerName = selectedCustomer
      ? selectedCustomer.fullName
      : channel === 'pos-salon' && selectedTable
      ? `${selectedTable.name} (Salón)`
      : 'Cliente Mostrador';

    const resolvedDoc =
      invoiceDocType === 'factura_ruc'
        ? invoiceDocNumber.trim()
        : invoiceDocType === 'boleta_dni'
        ? invoiceDocNumber.trim() || selectedCustomer?.dni || '00000000'
        : selectedCustomer?.dni;

    const newOrder = createOrder({
      channel,
      tenantId: activeTenant.id,
      customerId: selectedCustomer?.id,
      customerDni: selectedCustomer?.dni || undefined,
      customerName: displayCustomerName,
      customerPhone: selectedCustomer?.whatsapp || (channel === 'pos-salon' ? 'Salón' : 'POS Mostrador'),
      customerEmail: selectedCustomer?.email || undefined,
      tableId: channel === 'pos-salon' ? selectedTable?.id : undefined,
      tableNumber: channel === 'pos-salon' ? selectedTable?.name : undefined,
      deliveryAddress: undefined,
      deliveryReference: undefined,
      paymentMethod: payOutcome.primaryMethod,
      paymentSplits: payOutcome.validSplits,
      cashReceived: payOutcome.covered,
      changeAmount: payOutcome.change,
      paymentStatus: channel === 'pos-salon' ? 'pendiente' : 'pagado',
      invoiceType: invoiceDocType,
      invoiceDocument: resolvedDoc,
      invoiceBusinessName: invoiceDocType === 'factura_ruc' ? invoiceBusinessName.trim() : displayCustomerName,
      invoiceFiscalAddress: invoiceDocType === 'factura_ruc' ? invoiceFiscalAddress.trim() : undefined,
      items:
        appliedReward && appliedReward.benefitType === 'free_product'
          ? [
              ...ticketItems,
              buildFreeRewardOrderItem(
                appliedReward,
                products.find((p) => p.id === appliedReward.linkedProductId)
              ),
            ]
          : ticketItems,
      subtotal,
      deliveryFee: deliveryExtra,
      discount: rewardDiscount,
      rewardRedeemedTitle: appliedReward ? appliedReward.title : undefined,
      total,
      estimatedMinutes: 18,
    });

    if (channel !== 'pos-salon' && invoiceDocType !== 'boleta_simple') {
      void triggerSunatEmission(newOrder, invoiceDocType);
    }

    if (appliedReward && selectedCustomer) {
      if (matchedStoreAccount) {
        adjustAccountPointsById(
          matchedStoreAccount.id,
          -appliedReward.pointsCost,
          `Canje en POS (${appliedReward.title})`
        );
      }
      const remainingPts = Math.max(0, customerPoints - appliedReward.pointsCost);
      upsertCustomer(
        {
          ...selectedCustomer,
          loyaltyPoints: remainingPts,
        },
        true
      );
      setSelectedCustomer((prev) => (prev ? { ...prev, loyaltyPoints: remainingPts } : null));
      redeemReward(appliedReward.id, selectedCustomer.fullName, selectedCustomer.whatsapp, newOrder.orderNumber);
      dispatchToast(
        'Premio Canjeado',
        `Se canjeó "${appliedReward.title}" por ${appliedReward.pointsCost} puntos.`,
        'success'
      );
      setAppliedReward(null);
    }

    setTicketItems([]);
    if (channel === 'pos-salon') {
      setSelectedTableId('');
    }
    setCashReceivedInput('');
    setIsSplitPayment(false);
    setPaymentSplits([
      { method: 'yape_plin', amount: 0 },
      { method: 'efectivo', amount: 0 },
    ]);
    setIsMobileCartOpen(false);
  };

  const handleConfirmOrderFromModal = (payload: POSOrderConfirmPayload) => {
    const orderChannel: OrderChannel = confirmModalMode === 'delivery' ? 'pos-delivery' : 'pos-takeaway';
    if (payload.customer) {
      upsertCustomer(payload.customer, true);
      setSelectedCustomer(payload.customer);
    }

    const finalTotal = Math.max(0, subtotal + payload.deliveryFee - rewardDiscount);
    const displayCustomerName = payload.customer
      ? payload.customer.fullName
      : orderChannel === 'pos-delivery'
        ? 'Cliente Delivery'
        : 'Cliente Para Llevar';

    const resolvedDoc =
      invoiceDocType === 'factura_ruc'
        ? invoiceDocNumber.trim()
        : invoiceDocType === 'boleta_dni'
          ? invoiceDocNumber.trim() || payload.customer?.dni || '00000000'
          : payload.customer?.dni;

    const newOrder = createOrder({
      channel: orderChannel,
      tenantId: activeTenant.id,
      customerId: payload.customer?.id,
      customerDni: payload.customer?.dni || undefined,
      customerName: displayCustomerName,
      customerPhone: payload.customer?.whatsapp || 'POS Mostrador',
      customerEmail: payload.customer?.email || undefined,
      deliveryAddress: orderChannel === 'pos-delivery' ? payload.deliveryAddress : undefined,
      deliveryReference: orderChannel === 'pos-delivery' ? payload.deliveryReference : undefined,
      paymentMethod: payload.paymentMethod,
      paymentSplits: [{ method: payload.paymentMethod, amount: finalTotal }],
      cashReceived: payload.cashReceived,
      changeAmount: payload.changeAmount,
      paymentStatus: payload.paymentStatus,
      invoiceType: invoiceDocType,
      invoiceDocument: resolvedDoc,
      invoiceBusinessName:
        invoiceDocType === 'factura_ruc' ? invoiceBusinessName.trim() : displayCustomerName,
      invoiceFiscalAddress:
        invoiceDocType === 'factura_ruc' ? invoiceFiscalAddress.trim() : undefined,
      items:
        appliedReward && appliedReward.benefitType === 'free_product'
          ? [
              ...ticketItems,
              buildFreeRewardOrderItem(
                appliedReward,
                products.find((p) => p.id === appliedReward.linkedProductId)
              ),
            ]
          : ticketItems,
      subtotal,
      deliveryFee: payload.deliveryFee,
      discount: rewardDiscount,
      rewardRedeemedTitle: appliedReward ? appliedReward.title : undefined,
      total: finalTotal,
      estimatedMinutes: orderChannel === 'pos-delivery' ? 30 : 18,
    });

    if (invoiceDocType !== 'boleta_simple') {
      void triggerSunatEmission(newOrder, invoiceDocType);
    }

    setTicketItems([]);
    setConfirmModalMode(null);
    setCashReceivedInput('');
    setIsSplitPayment(false);
    setIsMobileCartOpen(false);
    dispatchToast(
      orderChannel === 'pos-delivery' ? 'Comanda Delivery Enviada' : 'Pedido Pagado y Comandado',
      `Pedido #${newOrder.orderNumber} enviado a cocina (S/ ${finalTotal.toFixed(2)}).`,
      'success'
    );
  };

  const handlePayTableOrder = (activeOrder: Order) => {
    const payOutcome = computePaymentOutcome(activeOrder.total);
    if (payOutcome.missing > 0) {
      dispatchToast('Monto Incompleto', `Falta cubrir S/ ${payOutcome.missing.toFixed(2)} del total.`, 'warning');
      return;
    }
    if (invoiceDocType === 'factura_ruc' && (!invoiceDocNumber.trim() || !invoiceBusinessName.trim())) {
      dispatchToast('Datos de Factura', 'Ingresa RUC (11 dígitos) y Razón Social para emitir Factura.', 'warning');
      return;
    }

    const enrichedOrder: Order = {
      ...activeOrder,
      paymentMethod: payOutcome.primaryMethod,
      paymentSplits: payOutcome.validSplits,
      cashReceived: payOutcome.covered,
      changeAmount: payOutcome.change,
      invoiceType: invoiceDocType,
      invoiceDocument:
        invoiceDocType === 'factura_ruc'
          ? invoiceDocNumber.trim()
          : invoiceDocType === 'boleta_dni'
          ? invoiceDocNumber.trim() || activeOrder.customerDni || '00000000'
          : activeOrder.customerDni,
      invoiceBusinessName:
        invoiceDocType === 'factura_ruc' ? invoiceBusinessName.trim() : activeOrder.customerName,
      invoiceFiscalAddress:
        invoiceDocType === 'factura_ruc' ? invoiceFiscalAddress.trim() : activeOrder.deliveryAddress,
    };

    markOrderPaid(activeOrder.id);
    updateOrderStatus(activeOrder.id, 'entregado', {
      paymentStatus: 'pagado',
      paymentMethod: enrichedOrder.paymentMethod,
      paymentSplits: enrichedOrder.paymentSplits,
      cashReceived: enrichedOrder.cashReceived,
      changeAmount: enrichedOrder.changeAmount,
      invoiceType: enrichedOrder.invoiceType,
      invoiceDocument: enrichedOrder.invoiceDocument,
      invoiceBusinessName: enrichedOrder.invoiceBusinessName,
      invoiceFiscalAddress: enrichedOrder.invoiceFiscalAddress,
    });
    if (invoiceDocType !== 'boleta_simple') {
      void triggerSunatEmission(enrichedOrder, invoiceDocType);
    }
    printThermalTicket('receipt', enrichedOrder);
    dispatchToast(
      'Mesa Cobrada y Liberada',
      payOutcome.change > 0
        ? `Orden ${activeOrder.orderNumber} cobrada. Vuelto: S/ ${payOutcome.change.toFixed(2)}.`
        : `La orden ${activeOrder.orderNumber} (${selectedTable?.name || 'Salón'}) fue cobrada y el recibo se envió a impresión.`,
      'success'
    );
    setCashReceivedInput('');
    setIsSplitPayment(false);
    setIsMobileCartOpen(false);
  };

  const handleSendAdditionalToKitchen = (activeOrder: Order) => {
    if (ticketItems.length === 0) return;
    appendItemsToOrder(activeOrder.id, ticketItems, subtotal, total);
    printThermalTicket('comanda', {
      ...activeOrder,
      items: ticketItems,
      total,
    });
    setTicketItems([]);
    setIsMobileCartOpen(false);
  };

  const handlePrintTableBill = (activeOrder: Order) => {
    printThermalTicket('receipt', activeOrder);
    dispatchToast(
      'Pre-cuenta Impresa',
      `Se envió la pre-cuenta de ${selectedTable?.name || 'la mesa'} a la impresora térmica.`,
      'info'
    );
  };

  // Shared Comanda / Ticket Panel JSX (rendered in narrow desktop sidebar AND mobile bottom-sheet dialog)
  const renderComandaContent = () => {
    const currentTableActiveOrder =
      channel === 'pos-salon' && selectedTable
        ? activeSalonOrdersByTable.get(selectedTable.id)
        : null;

    return (
    <div className="flex flex-col h-full min-h-0 gap-3">
      {/* M3 Segmented Channel Switcher (Salón / Llevar / Delivery) */}
      <div className="grid grid-cols-3 gap-1 m3-segmented w-full shrink-0" role="tablist" aria-label="Canal de atención">
        {[
          { id: 'pos-salon' as const, label: 'Salón', icon: UtensilsCrossed },
          { id: 'pos-takeaway' as const, label: 'Llevar', icon: ShoppingBag },
          { id: 'pos-delivery' as const, label: 'Delivery', icon: Bike },
        ].map((ch) => {
          const Icon = ch.icon;
          const active = channel === ch.id;
          return (
            <button
              key={ch.id}
              type="button"
              role="tab"
              aria-selected={active}
              data-active={active}
              onClick={() => {
                setChannel(ch.id);
              }}
              className="m3-segmented-btn min-h-[42px] sm:min-h-[40px] flex items-center justify-center gap-1.5 px-2.5 py-1.5 text-xs active:scale-95 whitespace-nowrap"
            >
              <Icon className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              <span>{ch.label}</span>
            </button>
          );
        })}
      </div>

      {/* Comanda Header + M3 Circular Tonal Client Button */}
      <div className="relative flex items-center justify-between gap-2 pb-2.5 border-b border-[var(--m3-outline-variant)] shrink-0" ref={customerPopoverRef}>
        <div className="flex items-center gap-2 min-w-0">
          <span className="w-7 h-7 rounded-full bg-[var(--m3-primary-container)] text-[var(--m3-on-primary-container)] flex items-center justify-center shrink-0">
            <Receipt className="w-3.5 h-3.5" aria-hidden="true" />
          </span>
          <span className="text-xs font-extrabold uppercase tracking-wider text-[var(--m3-on-surface)] truncate">
            {currentTableActiveOrder && ticketItems.length === 0 ? 'Mesa en Consumo' : 'Comanda Activa'}
          </span>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <span className="text-[10px] font-bold px-2.5 py-1 rounded-full bg-[var(--m3-secondary-container)] text-[var(--m3-on-secondary-container)] uppercase shrink-0">
            {channel === 'pos-salon' ? 'Salón' : channel === 'pos-takeaway' ? 'Para Llevar' : 'Delivery'}
          </span>

          {(!currentTableActiveOrder || ticketItems.length > 0) && (
            <button
              type="button"
              onClick={() => setIsCustomerPopoverOpen((v) => !v)}
              aria-label={selectedCustomer ? `Cliente: ${selectedCustomer.fullName}` : 'Buscar o agregar cliente'}
              title={selectedCustomer ? `Cliente: ${selectedCustomer.fullName}` : 'Buscar o vincular cliente'}
              className={`relative h-9 w-9 rounded-full flex items-center justify-center transition-all active:scale-95 shrink-0 ${
                selectedCustomer
                  ? 'bg-[var(--m3-primary)] text-[var(--m3-on-primary)] shadow-[var(--m3-elev-1)]'
                  : isCustomerPopoverOpen
                  ? 'bg-[var(--m3-primary-container)] text-[var(--m3-on-primary-container)]'
                  : 'm3-surface-high text-[var(--m3-on-surface-variant)] hover:text-[var(--m3-on-surface)]'
              }`}
            >
              {selectedCustomer ? (
                <UserCheck className="w-4 h-4" aria-hidden="true" />
              ) : (
                <UserPlus className="w-4 h-4" aria-hidden="true" />
              )}
              {selectedCustomer && (
                <span className="absolute -top-0.5 -right-0.5 w-2.5 h-2.5 rounded-full bg-emerald-500 ring-2 ring-[var(--m3-surface-container-lowest)]" />
              )}
            </button>
          )}
        </div>

        {/* Floating Card Popover: Buscar / Vincular Cliente (M3 Menu Surface) */}
        {isCustomerPopoverOpen && (!currentTableActiveOrder || ticketItems.length > 0) && (
          <div className="absolute right-0 top-full mt-2 w-80 max-w-[calc(100vw-2rem)] z-40 m3-menu-surface p-4 space-y-3 animate-in fade-in zoom-in-95 duration-150">
            <div className="flex items-center justify-between gap-2 pb-2 border-b border-[var(--m3-outline-variant)]">
              <span className="text-xs font-bold text-[var(--m3-on-surface)] flex items-center gap-1.5">
                <UserIcon className="w-3.5 h-3.5 text-[var(--m3-primary)]" aria-hidden="true" /> Cliente (DNI / CRM)
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setIsCustomerPopoverOpen(false);
                    openCustomerModal(selectedCustomer || undefined);
                  }}
                  className="text-[11px] font-bold text-[var(--m3-primary)] hover:underline whitespace-nowrap"
                >
                  {selectedCustomer ? 'Editar Datos' : '+ Manual'}
                </button>
                <button
                  type="button"
                  aria-label="Cerrar buscador de cliente"
                  onClick={() => setIsCustomerPopoverOpen(false)}
                  className="h-7 w-7 rounded-full m3-surface-high text-[var(--m3-on-surface-variant)] hover:text-[var(--m3-on-surface)] flex items-center justify-center"
                >
                  <X className="w-3.5 h-3.5" aria-hidden="true" />
                </button>
              </div>
            </div>

            {selectedCustomer ? (
              <div className="p-2.5 rounded-xl bg-erp-subcard/70 border border-emerald-500/30 space-y-2">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0 text-xs">
                    <p className="font-bold text-erp-text truncate">{selectedCustomer.fullName}</p>
                    <p className="text-[11px] text-erp-muted truncate">
                      {selectedCustomer.dni ? `DNI ${selectedCustomer.dni}` : 'Sin DNI'}
                      {selectedCustomer.whatsapp ? ` · ${selectedCustomer.whatsapp}` : ''}
                    </p>
                    {selectedCustomer.address && (
                      <p className="text-[10px] text-brand-600 dark:text-brand-400 truncate mt-0.5">
                        📍 {selectedCustomer.address}
                      </p>
                    )}
                  </div>
                  <button
                    type="button"
                    aria-label="Desvincular cliente"
                    onClick={() => {
                      setSelectedCustomer(null);
                      setAppliedReward(null);
                      setQuickDniInput('');
                    }}
                    className="p-1.5 rounded-lg text-erp-muted hover:text-rose-500 hover:bg-rose-500/10 shrink-0"
                  >
                    <X className="w-3.5 h-3.5" aria-hidden="true" />
                  </button>
                </div>

                {/* Loyalty Points & Active Rewards */}
                <div className="pt-2 border-t border-erp-border">
                  <div className="flex items-center justify-between gap-1 mb-1">
                    <span className="text-[10px] font-black uppercase text-brand-600 dark:text-brand-400 flex items-center gap-1">
                      <Sparkles className="w-3 h-3 text-brand-500" />
                      Puntos Club: {customerPoints} pts
                    </span>
                    {appliedReward && (
                      <button
                        type="button"
                        onClick={() => setAppliedReward(null)}
                        className="text-[10px] font-bold text-rose-500 hover:underline"
                      >
                        Quitar canje
                      </button>
                    )}
                  </div>

                  {appliedReward ? (
                    <div className="p-1.5 rounded-md bg-emerald-500/10 border border-emerald-500/30 text-emerald-800 dark:text-emerald-300 text-[11px] font-bold flex items-center justify-between gap-2">
                      <span className="truncate">🎁 {appliedReward.title}</span>
                      <span className="shrink-0 font-mono">
                        {appliedReward.benefitType === 'free_product'
                          ? 'GRATIS'
                          : `-S/ ${rewardDiscount.toFixed(2)}`}
                      </span>
                    </div>
                  ) : (
                    (() => {
                      const claimable = rewards.filter(
                        (r) => r.isActive && r.pointsCost <= customerPoints
                      );
                      if (claimable.length === 0) {
                        return (
                          <p className="text-[10px] text-erp-muted italic">
                            {customerPoints === 0
                              ? 'Sin puntos acumulados aún.'
                              : 'No alcanza para premios activos.'}
                          </p>
                        );
                      }
                      return (
                        <div className="space-y-1">
                          <p className="text-[10px] text-erp-muted font-semibold">Premios canjeables:</p>
                          {claimable.map((r) => (
                            <button
                              key={r.id}
                              type="button"
                              onClick={() => {
                                setAppliedReward(r);
                                dispatchToast('Premio Seleccionado', `Se aplicará "${r.title}" al ticket.`, 'info');
                              }}
                              className="w-full p-1.5 rounded-lg border border-brand-500/30 bg-brand-500/5 hover:border-brand-500 text-left text-xs flex items-center justify-between transition-all"
                            >
                              <span className="flex items-center gap-1.5 min-w-0 text-erp-text font-medium">
                                {r.benefitType === 'free_product' && r.imageUrl ? (
                                  <img
                                    src={r.imageUrl}
                                    alt={r.title}
                                    className="w-6 h-6 rounded-md object-cover shrink-0 border border-brand-500/30"
                                  />
                                ) : (
                                  <span className="shrink-0">{r.badgeIcon}</span>
                                )}
                                <span className="truncate">
                                  {r.title} · {formatRewardBenefitLabel(r)} ({r.pointsCost} pts)
                                </span>
                              </span>
                              <span className="text-[10px] font-black text-brand-600 dark:text-brand-400 shrink-0 ml-1">
                                Canjear
                              </span>
                            </button>
                          ))}
                        </div>
                      );
                    })()
                  )}
                </div>
              </div>
            ) : (
              <div className="space-y-2">
                <div className="flex items-center gap-1.5">
                  <input
                    type="text"
                    autoFocus
                    value={quickDniInput}
                    onChange={(e) => {
                      const val = e.target.value;
                      setQuickDniInput(val);
                      const q = val.trim().toLowerCase();
                      if (q.length >= 2) {
                        const matches = customers
                          .filter(
                            (c) =>
                              c.fullName.toLowerCase().includes(q) ||
                              c.dni.includes(q) ||
                              c.whatsapp.includes(q)
                          )
                          .slice(0, 5);
                        setCustomerSearchMatches(matches);
                        setShowCustomerSearchDropdown(matches.length > 0);
                      } else {
                        setShowCustomerSearchDropdown(false);
                      }
                      const clean = val.replace(/\D/g, '').slice(0, 8);
                      if (clean.length === 8 && val.length === 8) {
                        void handleQuickDniLookup(clean);
                      }
                    }}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        void handleQuickCustomerSearch();
                      }
                    }}
                    placeholder="DNI (8 dígitos) o Nombre..."
                    aria-label="Buscar cliente por DNI o Nombre"
                    className="min-h-[42px] flex-1 min-w-0 px-3 py-2 bg-erp-subcard border border-erp-border rounded-xl text-xs font-mono text-erp-text focus:outline-none focus:border-brand-500"
                  />
                  <button
                    type="button"
                    disabled={isLookingUpDni}
                    onClick={() => void handleQuickCustomerSearch()}
                    className="saas-btn-primary min-h-[42px] px-3 py-2 rounded-xl text-xs font-bold flex items-center gap-1 shrink-0"
                  >
                    {isLookingUpDni ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
                    ) : (
                      <Search className="w-3.5 h-3.5" aria-hidden="true" />
                    )}
                    <span>Buscar</span>
                  </button>
                </div>

                {/* Autocomplete Results inside Floating Card */}
                {showCustomerSearchDropdown && customerSearchMatches.length > 0 && (
                  <div className="bg-erp-subcard/70 border border-erp-border rounded-xl overflow-hidden max-h-48 overflow-y-auto sidebar-scroll">
                    {customerSearchMatches.map((c) => {
                      const cleanDni = (c.dni || '').replace(/\D/g, '');
                      const cleanPhone = (c.whatsapp || '').replace(/\D/g, '').slice(-9);
                      const acc = accounts.find(
                        (a) =>
                          (cleanDni && a.dni && a.dni.replace(/\D/g, '') === cleanDni) ||
                          (cleanPhone && a.phone && a.phone.replace(/\D/g, '').slice(-9) === cleanPhone) ||
                          (a.fullName &&
                            c.fullName &&
                            a.fullName.toLowerCase().trim() === c.fullName.toLowerCase().trim())
                      );
                      const pts = acc ? acc.points || 0 : c.loyaltyPoints || 0;
                      return (
                        <button
                          key={c.id}
                          type="button"
                          onClick={() => {
                            setSelectedCustomer({ ...c, loyaltyPoints: pts });
                            setShowCustomerSearchDropdown(false);
                            setQuickDniInput('');
                            setIsCustomerPopoverOpen(false);
                            dispatchToast(
                              'Cliente Vinculado',
                              `${c.fullName} seleccionado (${pts} pts).`,
                              'success'
                            );
                          }}
                          className="w-full text-left p-2.5 hover:bg-brand-500/10 border-b border-erp-border last:border-0 flex items-center justify-between gap-2 transition-colors"
                        >
                          <div className="min-w-0">
                            <p className="text-xs font-bold text-erp-text truncate">{c.fullName}</p>
                            <p className="text-[10px] text-erp-muted">
                              {c.dni ? `DNI ${c.dni}` : 'Sin DNI'} {c.whatsapp ? `· ${c.whatsapp}` : ''}
                            </p>
                          </div>
                          <span className="text-[10px] font-black text-brand-600 dark:text-brand-400 bg-brand-500/10 px-2 py-0.5 rounded-md shrink-0">
                            ⭐ {pts} pts
                          </span>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            )}
          </div>
        )}
      </div>

      {/* Compact Selected Customer Chip (only when a customer is linked) */}
      {selectedCustomer && (!currentTableActiveOrder || ticketItems.length > 0) && (
        <div className="flex items-center justify-between gap-2 px-3 py-1.5 rounded-xl bg-emerald-500/10 border border-emerald-500/25 text-xs">
          <button
            type="button"
            onClick={() => setIsCustomerPopoverOpen(true)}
            className="flex items-center gap-2 min-w-0 text-left flex-1"
          >
            <UserCheck className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" aria-hidden="true" />
            <span className="font-bold text-zinc-900 dark:text-white truncate">{selectedCustomer.fullName}</span>
            <span className="text-[10px] font-bold text-brand-600 dark:text-brand-400 shrink-0">
              · {customerPoints} pts
            </span>
          </button>
          <button
            type="button"
            aria-label="Quitar cliente"
            onClick={() => {
              setSelectedCustomer(null);
              setAppliedReward(null);
              setQuickDniInput('');
            }}
            className="p-1 rounded-md text-zinc-400 hover:text-rose-500 shrink-0"
          >
            <X className="w-3.5 h-3.5" aria-hidden="true" />
          </button>
        </div>
      )}

      {/* Selected Table Indicator (Salón) — M3 Tonal Interactive Card */}
      {channel === 'pos-salon' && (
        <button
          type="button"
          onClick={() => {
            setIsMobileCartOpen(false);
            setActivePosTab('mesas');
          }}
          className={`min-h-[52px] w-full px-3.5 py-2.5 rounded-[20px] border flex items-center justify-between gap-2 text-left transition-all active:scale-[0.99] shrink-0 ${
            selectedTable
              ? 'bg-[var(--m3-primary-container)] border-[var(--m3-primary)]/30'
              : 'm3-surface-low hover:m3-surface-container border-dashed border-[var(--m3-outline-variant)]'
          }`}
        >
          <div className="min-w-0">
            <span className="text-[10px] font-bold uppercase tracking-wider text-[var(--m3-primary)] block">
              {selectedTable ? 'Mesa Asignada' : 'Mesa (Sin asignar)'}
            </span>
            <span className="text-xs font-bold text-[var(--m3-on-surface)] truncate block">
              {selectedTable
                ? `${selectedTable.name} · ${selectedTable.zone} (${selectedTable.capacity}p)`
                : 'Toca aquí para elegir una mesa'}
            </span>
          </div>
          <span className="text-[11px] font-bold text-[var(--m3-on-primary-container)] shrink-0 bg-[var(--m3-primary-container)] px-3 py-1.5 rounded-full whitespace-nowrap">
            {selectedTable ? 'Cambiar' : 'Elegir Mesa'}
          </span>
        </button>
      )}

      {/* Cart Items List OR Occupied Table Active Order */}
      {currentTableActiveOrder && ticketItems.length === 0 ? (
        // OCCUPIED TABLE: Shows the current active order waiting to be billed/paid
        <div className="flex-1 min-h-[140px] overflow-y-auto saas-scroll space-y-2 pr-0.5">
          <div className="p-2.5 rounded-2xl bg-[var(--m3-primary-container)] text-xs font-bold text-[var(--m3-on-primary-container)] flex items-center justify-between gap-2">
            <span className="flex items-center gap-1.5 min-w-0 truncate">
              <Flame className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              <span className="truncate">Cuenta Activa {currentTableActiveOrder.orderNumber}</span>
            </span>
            <span className="px-2.5 py-0.5 rounded-full text-[10px] font-extrabold uppercase bg-[var(--m3-primary)] text-[var(--m3-on-primary)] shrink-0">
              {currentTableActiveOrder.status === 'en_horno'
                ? 'En Horno 🔥'
                : currentTableActiveOrder.status === 'listo'
                ? 'Listo ✅'
                : 'En Cocina 👨‍🍳'}
            </span>
          </div>

          <div className="space-y-1.5">
            {currentTableActiveOrder.items.map((item, idx) => (
              <div
                key={idx}
                className="p-3 m3-surface-low border border-[var(--m3-outline-variant)] rounded-[18px] space-y-1"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <span className="font-bold text-xs text-[var(--m3-on-surface)] leading-tight">
                        {item.quantity}x {item.productName}
                      </span>
                      {item.roundNumber && item.roundNumber > 1 && (
                        <span className="text-[9px] font-black uppercase px-2 py-0.5 rounded-full bg-blue-500/15 text-blue-600 dark:text-blue-300">
                          Ronda {item.roundNumber}
                        </span>
                      )}
                      {item.size && (
                        <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-[var(--m3-primary-container)] text-[var(--m3-on-primary-container)]">
                          {item.size.name}
                        </span>
                      )}
                    </div>
                    <OrderItemBreakdown
                      subOptions={item.subOptions}
                      extras={item.extras}
                      variant="compact"
                      showPrices={false}
                      className="mt-1"
                    />
                    {item.notes && (
                      <div className="text-[10px] text-[var(--m3-on-surface-variant)] italic">"{item.notes}"</div>
                    )}
                  </div>
                  <span className="font-mono font-bold text-xs tabular-nums text-[var(--m3-on-surface)] shrink-0">
                    S/ {item.totalPrice.toFixed(2)}
                  </span>
                </div>
              </div>
            ))}
          </div>

          <div className="p-3 rounded-[18px] border border-dashed border-[var(--m3-outline-variant)] text-center m3-surface-low">
            <p className="text-[11px] font-semibold text-[var(--m3-on-surface-variant)]">
              ¿Desean pedir algo más a la mesa?
            </p>
            <p className="text-[10px] text-[var(--m3-primary)] font-bold mt-0.5">
              Toca cualquier producto de la carta para agregar adicionales.
            </p>
          </div>
        </div>
      ) : (
        // TICKET ITEMS LIST
        <div className="flex-1 min-h-[140px] overflow-y-auto saas-scroll space-y-2 pr-0.5">
          {currentTableActiveOrder && ticketItems.length > 0 && (
            <div className="p-2.5 rounded-2xl bg-blue-500/12 border border-blue-500/25 flex items-center justify-between text-xs">
              <span className="font-bold text-blue-700 dark:text-blue-300 truncate">
                + Adicionales p/ {selectedTable?.name} ({currentTableActiveOrder.orderNumber})
              </span>
              <button
                type="button"
                onClick={() => setTicketItems([])}
                className="text-[10px] text-rose-500 underline font-bold shrink-0 ml-2"
              >
                Descartar
              </button>
            </div>
          )}

          {ticketItems.length === 0 ? (
            <div className="h-36 sm:h-44 flex flex-col items-center justify-center text-center p-4 rounded-[22px] m3-surface-low border border-dashed border-[var(--m3-outline-variant)]">
              <div className="w-11 h-11 rounded-full m3-surface-container flex items-center justify-center mb-2 text-[var(--m3-on-surface-variant)]">
                <Receipt className="w-5 h-5 opacity-70" aria-hidden="true" />
              </div>
              <p className="text-xs font-bold text-[var(--m3-on-surface)]">Comanda vacía</p>
              <p className="text-[11px] text-[var(--m3-on-surface-variant)] mt-0.5">
                Toca cualquier producto para añadirlo.
              </p>
            </div>
          ) : (
            ticketItems.map((item) => (
              <div
                key={item.itemId}
                className="p-3 m3-surface-low border border-[var(--m3-outline-variant)] rounded-[18px] space-y-2"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <span className="font-bold text-xs text-[var(--m3-on-surface)] leading-tight">
                        {item.productName}
                      </span>
                      {item.size && (
                        <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-[var(--m3-primary-container)] text-[var(--m3-on-primary-container)]">
                          {item.size.name}
                        </span>
                      )}
                    </div>

                    <OrderItemBreakdown
                      subOptions={item.subOptions}
                      extras={item.extras}
                      variant="compact"
                      showPrices={false}
                      className="mt-1"
                    />

                    {item.notes && editingNoteItemId !== item.itemId && (
                      <div className="text-[10px] text-[var(--m3-primary)] italic mt-0.5">
                        Nota: "{item.notes}"
                      </div>
                    )}
                  </div>

                  <div className="flex items-center gap-0.5 shrink-0">
                    <button
                      type="button"
                      title="Agregar nota de cocina"
                      aria-label={`Nota para ${item.productName}`}
                      onClick={() =>
                        setEditingNoteItemId((prev) =>
                          prev === item.itemId ? null : item.itemId
                        )
                      }
                      className={`h-8 w-8 rounded-full flex items-center justify-center transition-colors ${
                        item.notes || editingNoteItemId === item.itemId
                          ? 'bg-[var(--m3-primary-container)] text-[var(--m3-on-primary-container)]'
                          : 'text-[var(--m3-on-surface-variant)] hover:bg-[var(--m3-surface-container-high)]'
                      }`}
                    >
                      <MessageSquarePlus className="w-3.5 h-3.5" aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      aria-label={`Quitar ${item.productName}`}
                      onClick={() => handleRemoveTicketItem(item.itemId)}
                      className="h-8 w-8 rounded-full flex items-center justify-center text-[var(--m3-on-surface-variant)] hover:text-rose-600 hover:bg-[var(--m3-error-container)] shrink-0 transition-colors"
                    >
                      <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                    </button>
                  </div>
                </div>

                {editingNoteItemId === item.itemId && (
                  <div className="pt-0.5">
                    <input
                      type="text"
                      value={item.notes || ''}
                      onChange={(e) => handleUpdateItemNote(item.itemId, e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          setEditingNoteItemId(null);
                        }
                      }}
                      placeholder="Nota cocina (ej: sin cebolla, bien cocido)..."
                      autoFocus
                      className="m3-field w-full px-3 py-1.5 text-[11px]"
                    />
                  </div>
                )}

                <div className="flex items-center justify-between pt-2 border-t border-[var(--m3-outline-variant)]">
                  <div className="inline-flex items-center m3-surface-lowest border border-[var(--m3-outline-variant)] rounded-full p-0.5">
                    <button
                      type="button"
                      aria-label="Restar unidad"
                      onClick={() => handleUpdateItemQty(item.itemId, -1)}
                      className="h-7 w-7 rounded-full flex items-center justify-center text-[var(--m3-on-surface)] hover:bg-[var(--m3-surface-container-high)] active:scale-95 transition-transform"
                    >
                      <Minus className="w-3.5 h-3.5" aria-hidden="true" />
                    </button>
                    <span className="w-7 text-center font-mono font-bold text-xs tabular-nums text-[var(--m3-on-surface)]">
                      {item.quantity}
                    </span>
                    <button
                      type="button"
                      aria-label="Sumar unidad"
                      onClick={() => handleUpdateItemQty(item.itemId, 1)}
                      className="h-7 w-7 rounded-full flex items-center justify-center bg-[var(--m3-primary-container)] text-[var(--m3-on-primary-container)] hover:brightness-95 active:scale-95 transition-transform"
                    >
                      <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                    </button>
                  </div>

                  <span className="font-mono font-extrabold text-xs tabular-nums text-[var(--m3-primary)]">
                    S/ {item.totalPrice.toFixed(2)}
                  </span>
                </div>
              </div>
            ))
          )}
        </div>
      )}

      {/* Acciones Rápidas de Caja: Espera & Anulación (M3 Pill Chips) */}
      <div className="flex items-center gap-1.5 pt-2 border-t border-[var(--m3-outline-variant)] shrink-0">
        {ticketItems.length > 0 && !currentTableActiveOrder && (
          <button
            type="button"
            onClick={() => {
              setHoldLabelInput(selectedCustomer?.fullName || '');
              setIsHoldModalOpen(true);
            }}
            className="flex-1 min-h-[38px] px-3 py-1.5 rounded-full bg-[var(--m3-primary-container)] text-[var(--m3-on-primary-container)] text-[11px] font-bold flex items-center justify-center gap-1.5 hover:brightness-95 transition-all whitespace-nowrap shrink-0 active:scale-95"
          >
            <PauseCircle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            <span>En Espera</span>
          </button>
        )}
        <button
          type="button"
          onClick={() => setIsHeldListOpen(true)}
          className="m3-btn-outlined flex-1 min-h-[38px] px-3 py-1.5 text-[11px] font-bold flex items-center justify-center gap-1.5 whitespace-nowrap shrink-0"
        >
          <PlayCircle className="w-3.5 h-3.5 text-[var(--m3-primary)] shrink-0" aria-hidden="true" />
          <span>Espera ({branchHeldOrders.length})</span>
        </button>
        <button
          type="button"
          onClick={() => setIsVoidOrdersModalOpen(true)}
          className="min-h-[38px] px-3 py-1.5 rounded-full border border-[var(--m3-outline-variant)] hover:bg-[var(--m3-error-container)] text-rose-600 dark:text-rose-400 text-[11px] font-bold flex items-center justify-center gap-1 transition-colors whitespace-nowrap shrink-0 active:scale-95"
          title="Anular o devolver pedido reciente"
        >
          <Ban className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
          <span>Anular</span>
        </button>
      </div>

      {/* Tactile Payment Method & SUNAT Selector:
          Oculto en canal Salón (porque el cobro y comprobante se gestionan en el modal de la mesa)
          y oculto cuando la comanda está vacía para mantener la barra lateral limpia. */}
      {channel !== 'pos-salon' && ticketItems.length > 0 && (() => {
        const activeAmountDue = total;
        const payOutcome = computePaymentOutcome(activeAmountDue);

        return (
          <div className="space-y-2 pt-2 border-t border-zinc-200 dark:border-zinc-800">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[10px] font-bold uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
                Método de Pago
              </span>
              <button
                type="button"
                onClick={() => {
                  const next = !isSplitPayment;
                  setIsSplitPayment(next);
                  if (next && activeAmountDue > 0) {
                    const half = Number((activeAmountDue / 2).toFixed(2));
                    setPaymentSplits([
                      { method: 'yape_plin', amount: half },
                      { method: 'efectivo', amount: Number((activeAmountDue - half).toFixed(2)) },
                    ]);
                  }
                }}
                className={`px-2 py-0.5 rounded-md text-[10px] font-bold border flex items-center gap-1 transition-colors whitespace-nowrap shrink-0 ${
                  isSplitPayment
                    ? 'bg-brand-500/20 border-brand-500 text-brand-700 dark:text-brand-300'
                    : 'bg-zinc-50 dark:bg-zinc-950 border-zinc-200 dark:border-zinc-800 text-zinc-600 dark:text-zinc-400'
                }`}
              >
                <Split className="w-3 h-3" aria-hidden="true" />
                <span>{isSplitPayment ? 'Pago Mixto ON' : 'Pago Mixto'}</span>
              </button>
            </div>

            {!isSplitPayment ? (
              <>
                <div className="grid grid-cols-3 gap-1.5">
                  {[
                    { id: 'efectivo' as const, label: 'Efectivo', icon: Banknote },
                    { id: 'yape_plin' as const, label: 'Yape/Plin', icon: Smartphone },
                    { id: 'tarjeta' as const, label: 'Tarjeta', icon: CreditCard },
                  ].map((pm) => {
                    const Icon = pm.icon;
                    const active = paymentMethod === pm.id;
                    return (
                      <button
                        key={pm.id}
                        type="button"
                        onClick={() => setPaymentMethod(pm.id)}
                        className={`min-h-[40px] px-2 py-1 rounded-xl border text-[11px] font-bold flex flex-col items-center justify-center gap-0.5 transition-all active:scale-95 ${
                          active
                            ? 'border-brand-500 bg-brand-500/15 text-brand-700 dark:text-brand-300 ring-1 ring-brand-500/40'
                            : 'border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-950 text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-white'
                        }`}
                      >
                        <Icon className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>{pm.label}</span>
                      </button>
                    );
                  })}
                </div>

                {paymentMethod === 'efectivo' && activeAmountDue > 0 && (
                  <div className="p-2 rounded-xl bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 space-y-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[10px] font-bold text-zinc-500 dark:text-zinc-400">
                        Paga con (S/):
                      </span>
                      <input
                        type="number"
                        min="0"
                        step="0.5"
                        value={cashReceivedInput}
                        onChange={(e) => setCashReceivedInput(e.target.value)}
                        placeholder={activeAmountDue.toFixed(2)}
                        className="w-24 px-2 py-1 rounded-lg bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-700 text-xs font-black text-right text-zinc-900 dark:text-white"
                      />
                    </div>
                    <div className="flex items-center gap-1 flex-wrap">
                      {[20, 50, 100, 200].map((bill) => (
                        <button
                          key={bill}
                          type="button"
                          onClick={() => setCashReceivedInput(String(bill))}
                          className="px-2 py-0.5 rounded-md bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-700 text-[10px] font-bold text-zinc-700 dark:text-zinc-300 hover:border-brand-500"
                        >
                          S/{bill}
                        </button>
                      ))}
                      <button
                        type="button"
                        onClick={() => setCashReceivedInput(activeAmountDue.toFixed(2))}
                        className="px-2 py-0.5 rounded-md bg-emerald-500/10 border border-emerald-500/30 text-[10px] font-bold text-emerald-700 dark:text-emerald-300"
                      >
                        Exacto
                      </button>
                    </div>
                    {cashReceivedInput.trim() !== '' && (
                      <div className="flex justify-between text-[11px] font-black pt-0.5">
                        <span className={payOutcome.missing > 0 ? 'text-rose-500' : 'text-emerald-600 dark:text-emerald-400'}>
                          {payOutcome.missing > 0 ? 'Falta:' : 'Vuelto:'}
                        </span>
                        <span className={payOutcome.missing > 0 ? 'text-rose-500' : 'text-emerald-600 dark:text-emerald-400'}>
                          S/ {(payOutcome.missing > 0 ? payOutcome.missing : payOutcome.change).toFixed(2)}
                        </span>
                      </div>
                    )}
                  </div>
                )}
              </>
            ) : (
              <div className="p-2 rounded-xl bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 space-y-1.5">
                {paymentSplits.map((split, idx) => (
                  <div key={idx} className="flex items-center gap-1.5">
                    <select
                      value={split.method}
                      onChange={(e) => {
                        const val = e.target.value as PaymentMethod;
                        setPaymentSplits((prev) =>
                          prev.map((s, i) => (i === idx ? { ...s, method: val } : s))
                        );
                      }}
                      className="flex-1 px-2 py-1 rounded-lg bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-700 text-[11px] font-bold text-zinc-800 dark:text-zinc-200"
                    >
                      <option value="efectivo">Efectivo</option>
                      <option value="yape_plin">Yape/Plin</option>
                      <option value="tarjeta">Tarjeta</option>
                      <option value="transferencia">Transferencia</option>
                    </select>
                    <input
                      type="number"
                      min="0"
                      step="0.5"
                      value={split.amount || ''}
                      onChange={(e) => {
                        const amt = Number(e.target.value) || 0;
                        setPaymentSplits((prev) =>
                          prev.map((s, i) => (i === idx ? { ...s, amount: amt } : s))
                        );
                      }}
                      placeholder="0.00"
                      className="w-20 px-2 py-1 rounded-lg bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-700 text-xs font-black text-right text-zinc-900 dark:text-white"
                    />
                    {paymentSplits.length > 2 && (
                      <button
                        type="button"
                        onClick={() => setPaymentSplits((prev) => prev.filter((_, i) => i !== idx))}
                        className="p-1 text-zinc-400 hover:text-rose-500"
                        aria-label="Quitar método"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                ))}
                <div className="flex items-center justify-between pt-0.5 text-[10px]">
                  <button
                    type="button"
                    onClick={() =>
                      setPaymentSplits((prev) => [...prev, { method: 'tarjeta', amount: 0 }])
                    }
                    className="font-bold text-brand-600 dark:text-brand-400 hover:underline"
                  >
                    + Agregar método
                  </button>
                  <span
                    className={`font-black ${
                      payOutcome.missing > 0
                        ? 'text-rose-500'
                        : 'text-emerald-600 dark:text-emerald-400'
                    }`}
                  >
                    {payOutcome.missing > 0
                      ? `Falta: S/ ${payOutcome.missing.toFixed(2)}`
                      : payOutcome.change > 0
                      ? `Vuelto: S/ ${payOutcome.change.toFixed(2)}`
                      : 'Cubierto exacto'}
                  </span>
                </div>
              </div>
            )}

            {/* Selector Comprobante SUNAT */}
            <div className="space-y-1.5 pt-1">
              <div className="flex items-center justify-between">
                <span className="text-[10px] font-bold uppercase tracking-wider text-zinc-500 dark:text-zinc-400 flex items-center gap-1">
                  <FileCheck2 className="w-3 h-3 text-brand-500" aria-hidden="true" />
                  Comprobante SUNAT
                </span>
              </div>
              <div className="grid grid-cols-3 gap-1">
                {[
                  { id: 'boleta_simple' as const, label: 'Ticket' },
                  { id: 'boleta_dni' as const, label: 'Boleta DNI' },
                  { id: 'factura_ruc' as const, label: 'Factura RUC' },
                ].map((docOpt) => (
                  <button
                    key={docOpt.id}
                    type="button"
                    onClick={() => setInvoiceDocType(docOpt.id)}
                    className={`py-1.5 px-1.5 rounded-lg border text-[10px] font-bold transition-colors ${
                      invoiceDocType === docOpt.id
                        ? 'border-brand-500 bg-brand-500/15 text-brand-700 dark:text-brand-300'
                        : 'border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-950 text-zinc-600 dark:text-zinc-400'
                    }`}
                  >
                    {docOpt.label}
                  </button>
                ))}
              </div>
              {invoiceDocType === 'boleta_dni' && (
                <input
                  type="text"
                  maxLength={8}
                  value={invoiceDocNumber}
                  onChange={(e) => setInvoiceDocNumber(e.target.value.replace(/\D/g, ''))}
                  placeholder="DNI cliente (opcional)"
                  className="w-full px-2.5 py-1.5 rounded-lg bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 text-xs text-zinc-900 dark:text-white"
                />
              )}
              {invoiceDocType === 'factura_ruc' && (
                <div className="space-y-1.5 p-2 rounded-xl bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800">
                  <div className="flex gap-1.5">
                    <input
                      type="text"
                      maxLength={11}
                      value={invoiceDocNumber}
                      onChange={(e) => setInvoiceDocNumber(e.target.value.replace(/\D/g, ''))}
                      placeholder="RUC (11 dígitos)"
                      className="flex-1 px-2 py-1 rounded-lg bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-700 text-xs font-bold text-zinc-900 dark:text-white"
                    />
                    <button
                      type="button"
                      onClick={() => void handleLookupInvoiceRuc()}
                      disabled={isLookingUpRuc}
                      className="px-2.5 py-1 rounded-lg bg-brand-500 text-brand-foreground text-[11px] font-black whitespace-nowrap shrink-0 flex items-center gap-1"
                    >
                      {isLookingUpRuc ? <Loader2 className="w-3 h-3 animate-spin" /> : 'RUC'}
                    </button>
                  </div>
                  <input
                    type="text"
                    value={invoiceBusinessName}
                    onChange={(e) => setInvoiceBusinessName(e.target.value)}
                    placeholder="Razón Social"
                    className="w-full px-2 py-1 rounded-lg bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-700 text-xs text-zinc-900 dark:text-white"
                  />
                  <input
                    type="text"
                    value={invoiceFiscalAddress}
                    onChange={(e) => setInvoiceFiscalAddress(e.target.value)}
                    placeholder="Dirección fiscal"
                    className="w-full px-2 py-1 rounded-lg bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-700 text-xs text-zinc-900 dark:text-white"
                  />
                </div>
              )}
            </div>
          </div>
        );
      })()}

      {/* Totals & Submit (M3 Anchored Footer) */}
      <div className="pt-2.5 border-t border-[var(--m3-outline-variant)] space-y-2 shrink-0">
        {currentTableActiveOrder && ticketItems.length === 0 ? (
          // OCCUPIED TABLE: Totals and "Cobrar Mesa" (NOT "Comandar a Cocina"!)
          <>
            <div className="flex justify-between text-xs text-[var(--m3-on-surface-variant)]">
              <span>Subtotal ({currentTableActiveOrder.items.reduce((s, i) => s + i.quantity, 0)} ítems)</span>
              <span className="font-mono tabular-nums">S/ {currentTableActiveOrder.subtotal.toFixed(2)}</span>
            </div>
            <div className="flex justify-between text-base font-extrabold text-[var(--m3-on-surface)] pt-0.5">
              <span>Total a Cobrar</span>
              <span className="font-mono tabular-nums text-emerald-600 dark:text-emerald-400">
                S/ {currentTableActiveOrder.total.toFixed(2)}
              </span>
            </div>

            <div className="grid grid-cols-2 gap-2 pt-1">
              <button
                type="button"
                onClick={() => handlePrintTableBill(currentTableActiveOrder)}
                className="m3-btn-tonal min-h-[48px] whitespace-nowrap shrink-0 py-2 px-3 text-xs flex items-center justify-center gap-1.5"
              >
                <Printer className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span>Pre-cuenta</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  if (selectedTable) {
                    setIsMobileCartOpen(false);
                    setOpsTableId(selectedTable.id);
                  } else {
                    handlePayTableOrder(currentTableActiveOrder);
                  }
                }}
                className="min-h-[48px] whitespace-nowrap shrink-0 py-2 px-3 rounded-full font-extrabold text-xs bg-emerald-500 hover:bg-emerald-400 text-zinc-950 shadow-[var(--m3-elev-2)] active:scale-[0.98] transition-all flex items-center justify-center gap-1.5"
              >
                <CheckCircle2 className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span>Cobrar Mesa</span>
              </button>
            </div>
          </>
        ) : currentTableActiveOrder && ticketItems.length > 0 ? (
          // OCCUPIED TABLE + NEW ITEMS: "Comandar Adicional"
          <>
            <div className="flex justify-between text-xs text-[var(--m3-on-surface-variant)]">
              <span>Adicional ({totalUnits} ítems)</span>
              <span className="font-mono tabular-nums">S/ {subtotal.toFixed(2)}</span>
            </div>
            <div className="flex justify-between text-base font-extrabold text-[var(--m3-on-surface)] pt-0.5">
              <span>Total Adicional</span>
              <span className="font-mono tabular-nums text-[var(--m3-primary)]">S/ {total.toFixed(2)}</span>
            </div>

            <button
              type="button"
              onClick={() => handleSendAdditionalToKitchen(currentTableActiveOrder)}
              className="m3-btn-filled w-full min-h-[52px] whitespace-nowrap shrink-0 py-3 px-5 text-xs sm:text-sm flex items-center justify-between"
            >
              <span className="flex items-center gap-2">
                <Flame className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span>Comandar Adicional</span>
              </span>
              <span className="font-mono tabular-nums">S/ {total.toFixed(2)}</span>
            </button>
          </>
        ) : (
          // STANDARD FREE TABLE / TAKEAWAY / DELIVERY: "Comandar a Cocina"
          <>
            <div className="flex justify-between text-xs text-[var(--m3-on-surface-variant)]">
              <span>Subtotal ({totalUnits} ítems)</span>
              <span className="font-mono tabular-nums">S/ {subtotal.toFixed(2)}</span>
            </div>
            {deliveryExtra > 0 && (
              <div className="flex justify-between text-xs text-[var(--m3-on-surface-variant)]">
                <span>Envío Delivery</span>
                <span className="font-mono tabular-nums">S/ {deliveryExtra.toFixed(2)}</span>
              </div>
            )}
            {rewardDiscount > 0 && (
              <div className="flex justify-between text-xs text-emerald-600 dark:text-emerald-400 font-bold">
                <span>Premio Canjeado ({appliedReward?.title})</span>
                <span className="font-mono tabular-nums">-S/ {rewardDiscount.toFixed(2)}</span>
              </div>
            )}
            <div className="flex justify-between text-base font-extrabold text-[var(--m3-on-surface)] pt-0.5">
              <span>Total</span>
              <span className="font-mono tabular-nums text-[var(--m3-primary)]">S/ {total.toFixed(2)}</span>
            </div>

            <button
              type="button"
              onClick={handleSendToKitchen}
              disabled={ticketItems.length === 0 || (channel === 'pos-salon' && !selectedTable)}
              className="m3-btn-filled w-full min-h-[52px] whitespace-nowrap shrink-0 py-3 px-5 text-xs sm:text-sm disabled:opacity-40 disabled:cursor-not-allowed flex items-center justify-between"
            >
              <span className="flex items-center gap-2 min-w-0">
                <Flame className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span className="truncate">
                  {channel === 'pos-salon'
                    ? !selectedTable && ticketItems.length > 0
                      ? 'Elige una mesa para comandar'
                      : 'Comandar a Cocina'
                    : channel === 'pos-takeaway'
                      ? 'Pagar y Comandar'
                      : 'Elegir Destino y Comandar'}
                </span>
              </span>
              <span className="font-mono tabular-nums shrink-0 ml-2">S/ {total.toFixed(2)}</span>
            </button>
          </>
        )}
      </div>
    </div>
    );
  };

  return (
    <div className="pos-m3-scope pos-m3-scroll-host touch-surface w-full max-w-[1920px] mx-auto space-y-3.5 sm:space-y-4 pb-28 lg:pb-4">
      {/* Clean Unified M3 Top Header (Hidden in dedicated Cashier Station mode to avoid double headers) */}
      {!hideHeader && (
        <header className="p-3 sm:px-4 sm:py-3 rounded-[24px] m3-card-elevated flex flex-wrap items-center justify-between gap-3">
          {/* Left: Branding & Branch & Cash badge */}
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-2xl bg-[var(--m3-primary-container)] text-[var(--m3-on-primary-container)] flex items-center justify-center shrink-0 font-bold text-lg overflow-hidden">
              {customization.favicon ? (
                <img src={customization.favicon} alt="Favicon" className="w-7 h-7 object-contain rounded-lg" />
              ) : (
                <UtensilsCrossed className="w-5 h-5" />
              )}
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <h2 className="text-base font-bold text-[var(--m3-on-surface)] leading-tight">
                  Punto de Venta POS
                </h2>
                {cashSession.isOpen ? (
                  <button
                    type="button"
                    onClick={handleCloseCashRegister}
                    title="Clic para ver resumen o cerrar turno de caja"
                    className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[11px] font-bold bg-[var(--m3-tertiary-container)] text-[var(--m3-on-tertiary-container)] transition-colors active:scale-95"
                  >
                    <span className="w-2 h-2 rounded-full bg-emerald-500" />
                    <span className="font-mono tabular-nums">Caja S/ {cashSession.initialFloat.toFixed(2)}</span>
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => setIsAperturaModalOpen(true)}
                    className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[11px] font-bold bg-amber-500 hover:bg-amber-400 text-zinc-950 transition-colors active:scale-95"
                  >
                    <Lock className="w-3 h-3" />
                    <span>Abrir Caja</span>
                  </button>
                )}
              </div>
              <p className="text-xs text-[var(--m3-on-surface-variant)] truncate mt-0.5">
                Sucursal: <strong className="font-semibold text-[var(--m3-on-surface)]">{activeTenant.name}</strong>
              </p>
            </div>
          </div>

          {/* Center: M3 Segmented Workspace Switcher (Carta vs Plano de Salón 2D) */}
          <div className="inline-flex m3-segmented">
            <button
              type="button"
              data-active={activePosTab === 'carta'}
              onClick={() => setActivePosTab('carta')}
              className="m3-segmented-btn min-h-[38px] px-4 py-1.5 text-xs flex items-center gap-2 active:scale-[0.97]"
            >
              <UtensilsCrossed className="w-3.5 h-3.5 shrink-0" />
              <span>Carta</span>
              <span className="text-[10px] font-mono tabular-nums px-1.5 py-0.5 rounded-full bg-black/10 dark:bg-white/15">
                {availableBranchProducts.length}
              </span>
            </button>

            <button
              type="button"
              data-active={activePosTab === 'mesas'}
              onClick={() => setActivePosTab('mesas')}
              className="m3-segmented-btn min-h-[38px] px-4 py-1.5 text-xs flex items-center gap-2 active:scale-[0.97]"
            >
              <MapIcon className="w-3.5 h-3.5 shrink-0" />
              <span>Plano de Salón</span>
              <span
                className={`text-[10px] font-mono tabular-nums px-1.5 py-0.5 rounded-full font-bold ${
                  occupiedTablesCount > 0 && activePosTab !== 'mesas'
                    ? 'bg-[var(--m3-primary)] text-[var(--m3-on-primary)]'
                    : 'bg-black/10 dark:bg-white/15'
                }`}
              >
                {occupiedTablesCount}/{branchTables.length}
              </span>
            </button>
          </div>

          {/* Right: Offline Badge + User Popover */}
          <div className="flex items-center gap-2 justify-end">
            <OfflineStatusBadge />
            <div className="relative" ref={userMenuRef}>
              <button
                type="button"
                onClick={() => setIsUserMenuOpen((v) => !v)}
                className="min-h-[42px] pl-1.5 pr-3.5 py-1 rounded-full m3-surface-high border border-[var(--m3-outline-variant)] text-[var(--m3-on-surface)] flex items-center gap-2.5 transition-all active:scale-95"
              >
                <div className="w-8 h-8 rounded-full bg-[var(--m3-primary)] text-[var(--m3-on-primary)] font-extrabold text-xs flex items-center justify-center">
                  {currentUser.name.charAt(0).toUpperCase()}
                </div>
                <div className="text-left hidden sm:block">
                  <span className="text-xs font-bold block leading-tight truncate max-w-[120px]">
                    {currentUser.name}
                  </span>
                  <span className="text-[10px] text-[var(--m3-on-surface-variant)] block leading-tight truncate">
                    {currentUser.roleName}
                  </span>
                </div>
                <ChevronDown className={`w-3.5 h-3.5 text-[var(--m3-on-surface-variant)] transition-transform ${isUserMenuOpen ? 'rotate-180' : ''}`} />
              </button>

              {/* M3 Menu Dropdown */}
              {isUserMenuOpen && (
                <div className="absolute right-0 mt-2 w-72 sm:w-80 m3-menu-surface p-2.5 z-50 space-y-1.5">
                  {/* User Info Header */}
                  <div className="p-3 rounded-[20px] m3-surface-container border border-[var(--m3-outline-variant)]">
                    <div className="flex items-center gap-2.5">
                      <div className="w-10 h-10 rounded-full bg-[var(--m3-primary)] text-[var(--m3-on-primary)] font-extrabold text-sm flex items-center justify-center shrink-0">
                        {currentUser.name.charAt(0).toUpperCase()}
                      </div>
                      <div className="min-w-0">
                        <p className="text-xs font-extrabold text-[var(--m3-on-surface)] truncate">{currentUser.name}</p>
                        <p className="text-[11px] text-[var(--m3-on-surface-variant)] truncate">{currentUser.email}</p>
                        <span className="inline-block mt-1 text-[10px] font-bold px-2 py-0.5 rounded-full bg-[var(--m3-primary-container)] text-[var(--m3-on-primary-container)]">
                          {currentUser.roleName} · {activeTenant.name.replace('Gastro - ', '')}
                        </span>
                      </div>
                    </div>
                  </div>

                  {/* Vistas / Pestañas del POS en el Desplegable */}
                  <div className="pt-1 pb-1 border-y border-zinc-100 dark:border-zinc-800 space-y-1">
                    <span className="text-[10px] font-bold uppercase tracking-wider text-zinc-400 px-2.5 block pt-0.5">
                      Pestañas del POS
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        setActivePosTab('carta');
                        setIsUserMenuOpen(false);
                      }}
                      className={`w-full p-2.5 rounded-xl text-left text-xs font-bold flex items-center justify-between transition-colors ${
                        activePosTab === 'carta'
                          ? 'bg-brand-500/15 text-amber-900 dark:text-amber-200 border border-brand-500/30'
                          : 'hover:bg-zinc-100 dark:hover:bg-zinc-800 text-zinc-800 dark:text-zinc-200'
                      }`}
                    >
                      <span className="flex items-center gap-2">
                        <UtensilsCrossed className="w-4 h-4 text-brand-500" />
                        <span>Carta de Productos</span>
                      </span>
                      {activePosTab === 'carta' && (
                        <span className="w-2 h-2 rounded-full bg-amber-500" />
                      )}
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        setActivePosTab('mesas');
                        setIsUserMenuOpen(false);
                      }}
                      className={`w-full p-2.5 rounded-xl text-left text-xs font-bold flex items-center justify-between transition-colors ${
                        activePosTab === 'mesas'
                          ? 'bg-brand-500/15 text-amber-900 dark:text-amber-200 border border-brand-500/30'
                          : 'hover:bg-zinc-100 dark:hover:bg-zinc-800 text-zinc-800 dark:text-zinc-200'
                      }`}
                    >
                      <span className="flex items-center gap-2">
                        <LayoutGrid className="w-4 h-4 text-brand-500" />
                        <span>Plano de Mesas</span>
                      </span>
                      <div className="flex items-center gap-1.5">
                        {occupiedTablesCount > 0 && (
                          <span className="px-1.5 py-0.5 rounded-full text-[10px] font-black bg-brand-500 text-brand-foreground">
                            {occupiedTablesCount} ocup.
                          </span>
                        )}
                        {activePosTab === 'mesas' && (
                          <span className="w-2 h-2 rounded-full bg-amber-500" />
                        )}
                      </div>
                    </button>
                  </div>

                  {/* Cash Session Action */}
                  <div className="pt-0.5">
                    {cashSession.isOpen ? (
                      <button
                        type="button"
                        onClick={() => {
                          setIsUserMenuOpen(false);
                          handleCloseCashRegister();
                        }}
                        className="w-full p-2.5 rounded-xl text-left hover:bg-rose-50 dark:hover:bg-rose-950/30 text-rose-600 dark:text-rose-400 text-xs font-bold flex items-center justify-between transition-colors"
                      >
                        <span className="flex items-center gap-2">
                          <Lock className="w-4 h-4" />
                          <span>Cerrar Turno de Caja</span>
                        </span>
                        <span className="text-[10px] font-normal text-zinc-400">Fondo S/ {cashSession.initialFloat.toFixed(0)}</span>
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => {
                          setIsUserMenuOpen(false);
                          setIsAperturaModalOpen(true);
                        }}
                        className="w-full p-2.5 rounded-xl text-left hover:bg-emerald-50 dark:hover:bg-emerald-950/30 text-emerald-700 dark:text-emerald-300 text-xs font-bold flex items-center justify-between transition-colors"
                      >
                        <span className="flex items-center gap-2">
                          <Unlock className="w-4 h-4" />
                          <span>Aperturar Turno de Caja</span>
                        </span>
                        <span className="text-[10px] font-normal text-zinc-400">Iniciar</span>
                      </button>
                    )}
                  </div>

                  {/* Registrar Gasto / Egreso */}
                  <button
                    type="button"
                    onClick={() => {
                      setIsUserMenuOpen(false);
                      handleOpenExpenseModal();
                    }}
                    className="w-full p-2.5 rounded-xl text-left hover:bg-zinc-100 dark:hover:bg-zinc-800 text-zinc-800 dark:text-zinc-200 text-xs font-bold flex items-center justify-between transition-colors"
                  >
                    <span className="flex items-center gap-2">
                      <Wallet className="w-4 h-4 text-rose-500" />
                      <span>Registrar Gasto / Egreso</span>
                    </span>
                    <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-rose-500/15 text-rose-600 dark:text-rose-400">
                      Caja Chica
                    </span>
                  </button>

                  {/* Constructor de Recibos Térmicos */}
                  <button
                    type="button"
                    onClick={() => {
                      setIsUserMenuOpen(false);
                      setIsThermalModalOpen(true);
                    }}
                    className="w-full p-2.5 rounded-xl text-left hover:bg-zinc-100 dark:hover:bg-zinc-800 text-zinc-800 dark:text-zinc-200 text-xs font-bold flex items-center justify-between transition-colors"
                  >
                    <span className="flex items-center gap-2">
                      <Printer className="w-4 h-4 text-brand-500" />
                      <span>Formato de Recibos y Comandas</span>
                    </span>
                    <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-brand-500/20 text-brand-700 dark:text-brand-400">
                      80/58mm
                    </span>
                  </button>

                  {/* Dark / Light Mode Switch */}
                  <button
                    type="button"
                    onClick={() => {
                      updateCustomization({ themePreference: isDarkResolved ? 'light' : 'dark' });
                    }}
                    className="w-full p-2.5 rounded-xl text-left hover:bg-zinc-100 dark:hover:bg-zinc-800 text-zinc-800 dark:text-zinc-200 text-xs font-bold flex items-center justify-between transition-colors"
                  >
                    <span className="flex items-center gap-2">
                      {isDarkResolved ? (
                        <Sun className="w-4 h-4 text-brand-400" />
                      ) : (
                        <Moon className="w-4 h-4 text-indigo-500" />
                      )}
                      <span>Modo {isDarkResolved ? 'Claro' : 'Oscuro'}</span>
                    </span>
                    <span className="text-[10px] font-bold text-zinc-400">
                      {isDarkResolved ? 'Activar Día ☀️' : 'Activar Noche 🌙'}
                    </span>
                  </button>
                </div>
              )}
            </div>
          </div>
        </header>
      )}

      {/* Compact Back-to-Carta bar only when viewing Plano de Salón inside MainLayout */}
      {hideHeader && activePosTab === 'mesas' && (
        <div className="flex items-center justify-between gap-2 px-3.5 py-2.5 rounded-[22px] m3-card-elevated">
          <button
            type="button"
            onClick={() => setActivePosTab('carta')}
            className="m3-btn-tonal min-h-[40px] px-4 py-1.5 text-xs flex items-center gap-1.5"
          >
            <ChevronLeft className="w-4 h-4 shrink-0" />
            <span>Volver a la Carta ({availableBranchProducts.length})</span>
          </button>
          <span className="text-xs font-bold text-[var(--m3-on-surface-variant)] tabular-nums">
            Plano de Salón · {occupiedTablesCount}/{branchTables.length} ocupadas
          </span>
        </div>
      )}

      {/* Proactive Upcoming Reservations Alert Strip (30-60 min before) */}
      {upcomingReservations.length > 0 && (
        <div className="px-3.5 py-2.5 rounded-2xl border border-brand-500/50 bg-amber-50/90 dark:bg-amber-950/30 flex flex-wrap items-center justify-between gap-2.5 shadow-2xs">
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="w-8 h-8 rounded-xl bg-brand-500 text-brand-foreground flex items-center justify-center shrink-0 animate-pulse">
              <BellRing className="w-4 h-4" />
            </span>
            <div className="min-w-0">
              <p className="text-xs font-black text-amber-950 dark:text-amber-200 truncate">
                {upcomingReservations.length === 1
                  ? `Reserva próxima ${
                      upcomingReservations[0].minutesUntil <= 0
                        ? '¡AHORA!'
                        : `en ${upcomingReservations[0].minutesUntil} min`
                    }: ${upcomingReservations[0].reservation.customerName}${
                      upcomingReservations[0].reservation.customerDni
                        ? ` · DNI ${upcomingReservations[0].reservation.customerDni}`
                        : ''
                    }`
                  : `${upcomingReservations.length} reservas próximas en la siguiente hora`}
              </p>
              <p className="text-[11px] text-amber-800/80 dark:text-brand-300/80 truncate">
                {upcomingReservations
                  .slice(0, 3)
                  .map(
                    ({ reservation, minutesUntil }) =>
                      `${reservation.tableName || reservation.zone || 'Mesa'} (${reservation.time}${
                        minutesUntil > 0 ? ` · en ${minutesUntil}m` : ' · ahora'
                      })`
                  )
                  .join(' · ')}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => {
              setReservationQuickSearch('');
              setIsReservationsModalOpen(true);
            }}
            className="px-3 py-1.5 rounded-xl bg-brand-500 hover:bg-brand-600 text-brand-foreground text-xs font-black whitespace-nowrap shrink-0"
          >
            Ver / Sentar
          </button>
        </div>
      )}

      {/* Main Two-Area Workspace: Wide Left Area + Sticky Right Cart Sidebar */}
      <div className="flex flex-col lg:flex-row items-start gap-4">
        {/* LEFT AREA: Either 2D Architectural Floor Plan OR Product Catalog based on activePosTab */}
        <div className="flex-1 w-full min-w-0 space-y-3.5">
          {activePosTab === 'mesas' ? (
            <POSFloorPlanBuilder
              tenantId={activeTenant.id}
              tenantName={activeTenant.name}
              branchTables={branchTables}
              visibleTables={visibleTables}
              availableZones={availableZones}
              activeZoneFilter={activeZoneFilter}
              onChangeZoneFilter={setActiveZoneFilter}
              selectedTable={selectedTable}
              activeSalonOrdersByTable={activeSalonOrdersByTable}
              upcomingReservationsByTable={upcomingReservationsByTable}
              isBuilderMode={isTableBuilderMode}
              onToggleBuilderMode={() => setIsTableBuilderMode((v) => !v)}
              onSelectTable={(table, activeOrder) => {
                setSelectedTableId(table.id);
                setChannel('pos-salon');
                if (activeOrder) {
                  setOpsTableId(table.id);
                } else {
                  setActivePosTab('carta');
                  dispatchToast(
                    'Mesa Asignada',
                    `${table.name} lista. Toca los productos para agregarlos a la comanda.`,
                    'info'
                  );
                }
              }}
              onOpenTableOps={(tableId) => setOpsTableId(tableId)}
              onOpenCreateTable={handleOpenCreateTable}
              onOpenEditTable={handleOpenEditTable}
              onConfirmDeleteTable={handleConfirmDeleteTable}
              onUpdateTable={updateTable}
              onMoveTableOrder={moveTableOrder}
              onMarkOrderServed={(orderId) => updateOrderStatus(orderId, 'entregado')}
              onOpenQrModal={(initialTableId) => {
                setQrInitialTableId(initialTableId);
                setIsQrModalOpen(true);
              }}
              onCreateZone={handleCreateZone}
              onRenameZone={handleRenameZone}
              onDeleteZone={handleDeleteZone}
              openNoticeModal={openNoticeModal}
              dispatchToast={dispatchToast}
            />
          ) : (
            /* Dedicated Product Catalog View (Fast 1-Tap Add, Inline Sizes & Live Quantity Steppers) */
            <>
              {/* M3 Search & Category Filter Surface */}
              <div className="p-3 sm:p-3.5 rounded-[26px] m3-card-elevated space-y-3">
                <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5">
                  <div className="m3-search-bar relative flex-1 min-w-0 flex items-center">
                    <Search
                      className="w-4 h-4 absolute left-4 top-1/2 -translate-y-1/2 text-[var(--m3-on-surface-variant)] pointer-events-none"
                      aria-hidden="true"
                    />
                    <input
                      ref={searchInputRef}
                      type="search"
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      placeholder="Buscar producto por nombre o ingrediente..."
                      aria-label="Buscar productos en el catálogo POS"
                      className="min-h-[46px] w-full pl-11 pr-10 py-2 bg-transparent text-xs sm:text-sm text-[var(--m3-on-surface)] placeholder:text-[var(--m3-on-surface-variant)] focus:outline-none"
                    />
                    {searchQuery && (
                      <button
                        type="button"
                        aria-label="Limpiar búsqueda"
                        onClick={() => setSearchQuery('')}
                        className="absolute right-2.5 top-1/2 -translate-y-1/2 h-8 w-8 rounded-full flex items-center justify-center text-[var(--m3-on-surface-variant)] hover:bg-[var(--m3-surface-container-highest)] hover:text-[var(--m3-on-surface)]"
                      >
                        <X className="w-4 h-4" />
                      </button>
                    )}
                  </div>

                  {/* Quick Actions next to Search Bar: M3 Tonal Pill Buttons */}
                  <div className="grid grid-cols-2 sm:flex sm:items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => {
                        setReservationQuickSearch('');
                        setIsReservationsModalOpen(true);
                      }}
                      className={`min-h-[46px] px-4 py-2 rounded-full text-xs font-bold flex items-center justify-center gap-2 active:scale-[0.97] transition-all whitespace-nowrap ${
                        upcomingReservations.length > 0
                          ? 'bg-[var(--m3-primary-container)] text-[var(--m3-on-primary-container)] shadow-[var(--m3-elev-1)]'
                          : 'm3-btn-tonal'
                      }`}
                    >
                      {upcomingReservations.length > 0 ? (
                        <BellRing className="w-4 h-4 animate-pulse shrink-0" aria-hidden="true" />
                      ) : (
                        <CalendarClock className="w-4 h-4 shrink-0" aria-hidden="true" />
                      )}
                      <span>Reservas</span>
                      {(upcomingReservations.length > 0 || todayActiveReservationsCount > 0) && (
                        <span
                          className={`px-2 py-0.5 rounded-full text-[10px] font-black tabular-nums ${
                            upcomingReservations.length > 0
                              ? 'bg-rose-500 text-white'
                              : 'm3-surface-lowest text-[var(--m3-on-surface)]'
                          }`}
                        >
                          {upcomingReservations.length > 0
                            ? upcomingReservations.length
                            : todayActiveReservationsCount}
                        </span>
                      )}
                    </button>

                    <button
                      type="button"
                      onClick={handleOpenExpenseModal}
                      className="min-h-[46px] px-4 py-2 rounded-full bg-[var(--m3-error-container)]/75 hover:bg-[var(--m3-error-container)] text-[var(--m3-on-error-container)] text-xs font-bold flex items-center justify-center gap-2 active:scale-[0.97] transition-all whitespace-nowrap"
                    >
                      <Wallet className="w-4 h-4 shrink-0" aria-hidden="true" />
                      <span>Gasto</span>
                    </button>
                  </div>
                </div>

                {/* M3 Filter Chips Strip with CategoryIconBadge & Counts */}
                <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-0.5 snap-x">
                  {getStoreCategories().map((cat) => {
                    const count = productCountByCategory[cat.id] ?? 0;
                    if (cat.id !== 'todos' && count === 0) return null;
                    const active = activeCategory === cat.id;
                    return (
                      <button
                        key={cat.id}
                        type="button"
                        data-selected={active}
                        aria-pressed={active}
                        onClick={() => setActiveCategory(cat.id)}
                        className="m3-chip snap-start min-h-[40px] px-3.5 py-1.5 text-xs whitespace-nowrap active:scale-[0.97] flex items-center gap-2 shrink-0"
                      >
                        {cat.id !== 'todos' && (
                          <CategoryIconBadge category={cat} alt={cat.label} size="xs" />
                        )}
                        <span>{cat.id === 'todos' ? 'Todos' : cat.label}</span>
                        <span
                          className={`text-[10px] font-mono tabular-nums px-2 py-0.5 rounded-full ${
                            active
                              ? 'bg-[var(--m3-primary)] text-[var(--m3-on-primary)] font-bold'
                              : 'm3-surface-container text-[var(--m3-on-surface-variant)]'
                          }`}
                        >
                          {count}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Container-Query Adaptive M3 Product Grid (Mobile, Square, Tablet, Laptop, Ultrawide) */}
              <div className="pos-m3-catalog-container">
                {filteredProducts.length === 0 ? (
                  <div className="p-10 rounded-[26px] m3-card-elevated text-center space-y-3">
                    <p className="text-sm font-bold text-[var(--m3-on-surface)]">
                      No se encontraron productos con "{searchQuery}"
                    </p>
                    <button
                      type="button"
                      onClick={() => {
                        setSearchQuery('');
                        setActiveCategory('todos');
                      }}
                      className="m3-btn-filled px-5 py-2.5 text-xs"
                    >
                      Ver toda la carta
                    </button>
                  </div>
                ) : (
                  <div className="pos-m3-product-grid">
                    {filteredProducts.map((p) => {
                      const enabledSizes =
                        p.productType !== 'apparel' && p.hasSizes
                          ? p.sizes.filter((s) => s.enabled)
                          : [];
                      const basePrice =
                        enabledSizes.length > 0
                          ? Math.min(
                              ...enabledSizes.map((s) => resolveSizePrice(p, s, activeTenant.id))
                            )
                          : resolveProductBasePrice(p, activeTenant.id);
                      const inTicket = ticketQtyByProductId[p.id];
                      const requiresCustomizer = productRequiresCustomizer(p);
                      const canQuickAddSingle = enabledSizes.length <= 1 && !requiresCustomizer;

                      return (
                        <div
                          key={p.id}
                          data-in-ticket={Boolean(inTicket)}
                          onClick={() => {
                            if (canQuickAddSingle) {
                              handleQuickAddProduct(p, enabledSizes[0]);
                            } else {
                              setSelectedProduct(p);
                            }
                          }}
                          role="button"
                          tabIndex={0}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter' || e.key === ' ') {
                              e.preventDefault();
                              if (canQuickAddSingle) {
                                handleQuickAddProduct(p, enabledSizes[0]);
                              } else {
                                setSelectedProduct(p);
                              }
                            }
                          }}
                          className="pos-m3-product-card p-2.5 flex flex-col justify-between text-left cursor-pointer select-none group"
                        >
                          <div>
                            <div className="relative aspect-square w-full rounded-[16px] overflow-hidden mb-2.5 m3-surface-low flex items-center justify-center">
                              <img
                                src={p.imageUrl}
                                alt={p.name}
                                loading="lazy"
                                className="w-full h-full object-contain group-hover:scale-[1.04] transition-transform duration-200"
                              />
                              {p.badge && (
                                <span className="absolute top-2 left-2 px-2 py-0.5 rounded-full text-[10px] font-bold bg-zinc-900/85 backdrop-blur-xs text-white">
                                  {p.badge}
                                </span>
                              )}

                              {/* M3 Options Chip */}
                              <button
                                type="button"
                                title="Personalizar tamaños, mitad y mitad, extras o notas"
                                aria-label={`Opciones de ${p.name}`}
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setSelectedProduct(p);
                                }}
                                className="absolute top-2 right-2 min-h-[32px] min-w-[32px] px-2.5 rounded-full bg-zinc-950/75 hover:bg-zinc-950/95 backdrop-blur-sm text-white text-[10px] font-bold flex items-center justify-center gap-1 transition-all active:scale-95"
                              >
                                <SlidersHorizontal className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                                <span className="hidden sm:inline">Opciones</span>
                              </button>

                              {/* Active quantity badge when already in comanda (M3 Floating Pill Stepper) */}
                              {inTicket && (
                                <div
                                  onClick={(e) => e.stopPropagation()}
                                  className="absolute bottom-2 left-2 right-2 p-1 rounded-full bg-zinc-950/92 backdrop-blur-md text-white flex items-center justify-between shadow-[var(--m3-elev-2)]"
                                >
                                  <button
                                    type="button"
                                    aria-label="Restar unidad"
                                    onClick={() => handleUpdateItemQty(inTicket.lastItemId, -1)}
                                    className="w-8 h-8 rounded-full bg-white/15 hover:bg-white/25 flex items-center justify-center active:scale-95"
                                  >
                                    <Minus className="w-3.5 h-3.5" />
                                  </button>
                                  <span className="text-xs font-mono font-bold tabular-nums text-white px-1">
                                    {inTicket.qty}
                                  </span>
                                  <button
                                    type="button"
                                    aria-label="Sumar unidad"
                                    onClick={() => handleUpdateItemQty(inTicket.lastItemId, 1)}
                                    className="w-8 h-8 rounded-full bg-[var(--m3-primary)] text-[var(--m3-on-primary)] flex items-center justify-center active:scale-95"
                                  >
                                    <Plus className="w-3.5 h-3.5 stroke-[2.5]" />
                                  </button>
                                </div>
                              )}
                            </div>

                            <h4 className="font-bold text-xs sm:text-[13px] text-[var(--m3-on-surface)] line-clamp-2 leading-snug min-h-[2.25rem]">
                              {p.name}
                            </h4>
                          </div>

                          {/* Bottom Action Area: Direct 1-Tap Size Pills OR Price + M3 Tonal Pill */}
                          {enabledSizes.length > 1 && !requiresCustomizer ? (
                            <div
                              onClick={(e) => e.stopPropagation()}
                              className="mt-2 pt-2 border-t border-[var(--m3-outline-variant)] grid grid-cols-2 gap-1.5"
                            >
                              {enabledSizes.slice(0, 4).map((sz) => {
                                const szPrice = resolveSizePrice(p, sz, activeTenant.id);
                                return (
                                  <button
                                    key={sz.id}
                                    type="button"
                                    onClick={() => handleQuickAddProduct(p, sz)}
                                    className="min-h-[34px] px-2 py-1 rounded-full m3-surface-container hover:bg-[var(--m3-primary)] hover:text-[var(--m3-on-primary)] text-[var(--m3-on-surface)] text-[10px] font-bold flex items-center justify-between gap-1 transition-colors active:scale-95"
                                    title={`Agregar ${p.name} (${sz.name})`}
                                  >
                                    <span className="truncate">{sz.name.slice(0, 5)}.</span>
                                    <span className="font-mono font-bold tabular-nums shrink-0">
                                      S/{szPrice.toFixed(0)}
                                    </span>
                                  </button>
                                );
                              })}
                            </div>
                          ) : (
                            <div className="flex items-center justify-between gap-1.5 mt-2 pt-2 border-t border-[var(--m3-outline-variant)]">
                              <span className="text-xs sm:text-[13px] font-mono font-extrabold tabular-nums text-[var(--m3-on-surface)] truncate">
                                S/ {basePrice.toFixed(2)}
                              </span>
                              <span className="min-h-[32px] inline-flex items-center gap-1 px-3 py-1 rounded-full bg-[var(--m3-primary-container)] text-[var(--m3-on-primary-container)] group-hover:bg-[var(--m3-primary)] group-hover:text-[var(--m3-on-primary)] text-[11px] font-bold transition-colors whitespace-nowrap shrink-0">
                                <Plus className="w-3.5 h-3.5 stroke-[2.5]" aria-hidden="true" />
                                <span>{canQuickAddSingle ? 'Agregar' : 'Elegir'}</span>
                              </span>
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </>
          )}
        </div>

        {/* ADAPTIVE RIGHT COMANDA RAIL ON DESKTOP / SQUARE SCREENS (lg+) */}
        <aside className="hidden lg:flex lg:w-[320px] xl:w-[368px] 2xl:w-[400px] shrink-0 sticky top-3 max-h-[calc(100dvh-6rem)] m3-card-elevated rounded-[28px] p-4 flex-col overflow-hidden">
          {renderComandaContent()}
        </aside>
      </div>

      {/* MOBILE & COMPACT TABLET M3 DOCKED BOTTOM BAR (< lg) */}
      {(() => {
        const currentTableActiveOrder =
          channel === 'pos-salon' && selectedTable
            ? activeSalonOrdersByTable.get(selectedTable.id)
            : null;

        return (
          <div
            className="fixed bottom-0 left-0 right-0 z-30 lg:hidden m3-surface-low/95 backdrop-blur-md border-t border-[var(--m3-outline-variant)] pt-2.5 px-3 shadow-[var(--m3-elev-3)]"
            style={{
              paddingBottom: 'max(0.75rem, env(safe-area-inset-bottom, 0px))',
              paddingLeft: 'max(0.75rem, env(safe-area-inset-left, 0px))',
              paddingRight: 'max(0.75rem, env(safe-area-inset-right, 0px))',
            }}
          >
            <div className="max-w-2xl mx-auto flex items-center justify-between gap-2">
              {/* Quick 1-Tap Carta / Salón toggle on mobile (< md) */}
              <button
                type="button"
                onClick={() => setActivePosTab(activePosTab === 'carta' ? 'mesas' : 'carta')}
                aria-label={activePosTab === 'carta' ? 'Ir al Plano de Salón' : 'Volver a la Carta'}
                className="md:hidden m3-btn-tonal min-h-[50px] px-3.5 py-2 text-xs flex items-center gap-1.5 shrink-0 whitespace-nowrap"
              >
                {activePosTab === 'carta' ? (
                  <>
                    <MapIcon className="w-4 h-4 shrink-0" aria-hidden="true" />
                    <span>Salón</span>
                  </>
                ) : (
                  <>
                    <UtensilsCrossed className="w-4 h-4 shrink-0" aria-hidden="true" />
                    <span>Carta</span>
                  </>
                )}
              </button>

              {currentTableActiveOrder && ticketItems.length === 0 ? (
                <button
                  type="button"
                  onClick={() => setIsMobileCartOpen(true)}
                  className="flex-1 min-h-[50px] px-5 py-2.5 rounded-full bg-emerald-500 hover:bg-emerald-400 text-zinc-950 font-extrabold text-xs sm:text-sm flex items-center justify-between shadow-[var(--m3-elev-2)] active:scale-[0.98]"
                >
                  <span className="flex items-center gap-2 min-w-0 truncate">
                    <CheckCircle2 className="w-4 h-4 shrink-0" aria-hidden="true" />
                    <span className="truncate">Cobrar {selectedTable?.name}</span>
                  </span>
                  <span className="font-mono tabular-nums shrink-0 ml-2">
                    S/ {currentTableActiveOrder.total.toFixed(2)}
                  </span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => setIsMobileCartOpen(true)}
                  className="m3-btn-filled flex-1 min-h-[50px] px-5 py-2.5 text-xs sm:text-sm flex items-center justify-between"
                >
                  <span className="flex items-center gap-2 min-w-0">
                    <Receipt className="w-4 h-4 shrink-0" aria-hidden="true" />
                    <span className="truncate">Ver Comanda ({totalUnits})</span>
                    {channel === 'pos-salon' && selectedTable && (
                      <span className="px-2 py-0.5 rounded-full bg-black/15 text-[10px] font-bold shrink-0">
                        {selectedTable.name}
                      </span>
                    )}
                  </span>
                  <span className="font-mono tabular-nums shrink-0 ml-2">S/ {total.toFixed(2)}</span>
                </button>
              )}
            </div>
          </div>
        );
      })()}

      {/* MOBILE M3 MODAL BOTTOM SHEET FOR COMANDA */}
      <dialog
        ref={mobileCartDialogRef}
        aria-labelledby={mobileCartTitleId}
        onClose={() => setIsMobileCartOpen(false)}
        className="pos-m3-dialog pos-m3-bottom-sheet max-w-lg w-full p-0 bg-transparent border-0"
      >
        {isMobileCartOpen && (
          <div className="pos-m3-scope touch-surface m3-dialog-surface w-full max-h-[90dvh] p-4 sm:p-5 flex flex-col overflow-hidden">
            {/* M3 Drag Handle */}
            <div className="w-10 h-1 rounded-full bg-[var(--m3-outline-variant)] mx-auto mb-3 shrink-0 sm:hidden" />
            <div className="flex items-center justify-between pb-3 mb-2 border-b border-[var(--m3-outline-variant)] shrink-0">
              <h2 id={mobileCartTitleId} className="font-extrabold text-sm sm:text-base text-[var(--m3-on-surface)] truncate">
                Comanda · {activeTenant.name}
              </h2>
              <button
                type="button"
                aria-label="Cerrar comanda móvil"
                onClick={() => setIsMobileCartOpen(false)}
                className="h-10 w-10 rounded-full m3-surface-high flex items-center justify-center text-[var(--m3-on-surface-variant)] hover:text-[var(--m3-on-surface)] active:scale-95 shrink-0"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="flex-1 min-h-0 overflow-y-auto saas-scroll">
              {renderComandaContent()}
            </div>
          </div>
        )}
      </dialog>

      {/* NATIVE <dialog>: APERTURA DE CAJA (M3 Dialog) */}
      <dialog
        ref={aperturaDialogRef}
        aria-labelledby={aperturaTitleId}
        onClose={() => setIsAperturaModalOpen(false)}
        className="pos-m3-dialog pos-m3-bottom-sheet max-w-md w-full p-0 bg-transparent border-0"
      >
        {isAperturaModalOpen && (
          <div className="pos-m3-scope touch-surface m3-dialog-surface w-full p-6 space-y-4">
            <div className="flex items-center justify-between border-b border-[var(--m3-outline-variant)] pb-3.5">
              <div className="flex items-center gap-3 min-w-0">
                <span className="w-10 h-10 rounded-full bg-[var(--m3-primary-container)] text-[var(--m3-on-primary-container)] flex items-center justify-center shrink-0">
                  <Coins className="w-5 h-5" aria-hidden="true" />
                </span>
                <h2 id={aperturaTitleId} className="font-bold text-base text-[var(--m3-on-surface)] truncate">
                  Apertura de Caja del Turno
                </h2>
              </div>
              <button
                type="button"
                aria-label="Cerrar apertura de caja"
                onClick={() => setIsAperturaModalOpen(false)}
                className="h-10 w-10 rounded-full m3-surface-high flex items-center justify-center text-[var(--m3-on-surface-variant)] hover:text-[var(--m3-on-surface)] shrink-0"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleOpenCashRegister} className="space-y-4">
              <div>
                <label htmlFor="pos-float-amount" className="text-xs font-bold text-[var(--m3-on-surface)] block mb-1.5">
                  Monto de Fondo Inicial (Soles) *
                </label>
                <div className="relative">
                  <span className="absolute left-4 top-1/2 -translate-y-1/2 font-bold text-[var(--m3-on-surface-variant)] text-sm">S/</span>
                  <input
                    id="pos-float-amount"
                    type="number"
                    step="0.5"
                    required
                    value={inputFloatAmount}
                    onChange={(e) => setInputFloatAmount(e.target.value)}
                    className="m3-field min-h-[48px] w-full pl-10 pr-4 py-2.5 text-base font-bold font-mono tabular-nums"
                  />
                </div>
                <p className="text-[11px] text-[var(--m3-on-surface-variant)] mt-1.5">
                  Efectivo base para vuelto durante el turno en {activeTenant.name}.
                </p>
              </div>

              <div className="pt-2 flex items-center justify-end gap-2.5">
                <button
                  type="button"
                  onClick={() => setIsAperturaModalOpen(false)}
                  className="m3-btn-outlined min-h-[44px] whitespace-nowrap shrink-0 px-5 py-2 text-xs"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  className="m3-btn-filled min-h-[44px] whitespace-nowrap shrink-0 px-6 py-2 text-xs"
                >
                  Confirmar Apertura
                </button>
              </div>
            </form>
          </div>
        )}
      </dialog>

      {/* NATIVE <dialog>: CIERRE DE CAJA CON RESUMEN DEL DÍA (M3 Dialog) */}
      <dialog
        ref={cierreDialogRef}
        aria-labelledby={cierreTitleId}
        onClose={() => setIsCierreModalOpen(false)}
        className="pos-m3-dialog pos-m3-bottom-sheet max-w-lg w-full p-0 bg-transparent border-0"
      >
        {isCierreModalOpen && (() => {
          const expectedDrawerCash = cashSession.initialFloat + closingDaySummary.expectedCashInDrawer;
          const cashOutflows =
            closingDaySummary.fuelFromPettyCash +
            closingDaySummary.fuelFromRouteCash +
            closingDaySummary.otherExpensesFromCash;
          const nonCashOutflows = Math.max(0, closingDaySummary.totalOutflows - cashOutflows);
          const hasCounted = countedCashInput.trim() !== '';
          const countedVal = parseFloat(countedCashInput);
          const cashDiff = hasCounted && Number.isFinite(countedVal) ? countedVal - expectedDrawerCash : null;

          return (
            <div className="pos-m3-scope touch-surface m3-dialog-surface w-full max-h-[90dvh] flex flex-col overflow-hidden">
              <div className="flex items-center justify-between border-b border-[var(--m3-outline-variant)] px-6 py-4 shrink-0">
                <div className="flex items-center gap-3 min-w-0">
                  <span className="w-10 h-10 rounded-full bg-[var(--m3-primary-container)] text-[var(--m3-on-primary-container)] flex items-center justify-center shrink-0">
                    <Lock className="w-5 h-5" aria-hidden="true" />
                  </span>
                  <div className="min-w-0">
                    <h2 id={cierreTitleId} className="font-bold text-base text-[var(--m3-on-surface)] truncate">
                      Resumen y Cierre de Caja
                    </h2>
                    <p className="text-[11px] text-[var(--m3-on-surface-variant)] truncate">
                      {activeTenant.name} · {currentUser.name} · {closingDaySummary.date}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  aria-label="Cerrar resumen de caja"
                  onClick={() => setIsCierreModalOpen(false)}
                  className="h-10 w-10 rounded-full m3-surface-high flex items-center justify-center text-[var(--m3-on-surface-variant)] hover:text-[var(--m3-on-surface)] shrink-0"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              <form onSubmit={handleConfirmCloseCashRegister} className="flex-1 overflow-y-auto px-6 py-4 space-y-4 sidebar-scroll">
                <div className="rounded-[22px] m3-surface-low border border-[var(--m3-outline-variant)] p-4 space-y-2.5 text-xs">
                  <div className="flex items-center justify-between">
                    <span className="text-[var(--m3-on-surface-variant)]">Fondo inicial de apertura</span>
                    <span className="font-mono font-semibold text-[var(--m3-on-surface)] tabular-nums">
                      S/ {cashSession.initialFloat.toFixed(2)}
                    </span>
                  </div>

                  <div className="flex items-center justify-between pt-2 border-t border-[var(--m3-outline-variant)]">
                    <span className="font-bold text-[var(--m3-on-surface)]">
                      Ventas del día ({closingDaySummary.ordersCount} pedidos)
                    </span>
                    <span className="text-sm font-mono font-extrabold text-emerald-600 dark:text-emerald-400 tabular-nums">
                      S/ {closingDaySummary.totalRevenue.toFixed(2)}
                    </span>
                  </div>

                  <div className="grid grid-cols-3 gap-2 pt-1 text-[11px]">
                    <div className="rounded-2xl m3-surface-lowest border border-[var(--m3-outline-variant)] px-3 py-2">
                      <span className="block text-[var(--m3-on-surface-variant)]">Efectivo</span>
                      <span className="font-mono font-bold text-[var(--m3-on-surface)] tabular-nums">
                        S/ {closingDaySummary.cashRevenue.toFixed(2)}
                      </span>
                    </div>
                    <div className="rounded-2xl m3-surface-lowest border border-[var(--m3-outline-variant)] px-3 py-2">
                      <span className="block text-[var(--m3-on-surface-variant)]">Yape / Plin</span>
                      <span className="font-mono font-bold text-[var(--m3-on-surface)] tabular-nums">
                        S/ {closingDaySummary.yapePlinRevenue.toFixed(2)}
                      </span>
                    </div>
                    <div className="rounded-2xl m3-surface-lowest border border-[var(--m3-outline-variant)] px-3 py-2">
                      <span className="block text-[var(--m3-on-surface-variant)]">Tarjeta</span>
                      <span className="font-mono font-bold text-[var(--m3-on-surface)] tabular-nums">
                        S/ {closingDaySummary.cardRevenue.toFixed(2)}
                      </span>
                    </div>
                  </div>

                  <div className="flex items-center justify-between text-[11px] text-[var(--m3-on-surface-variant)] pt-1">
                    <span>POS: S/ {closingDaySummary.posRevenue.toFixed(2)} ({closingDaySummary.posOrdersCount})</span>
                    <span>Tienda Online: S/ {closingDaySummary.storeRevenue.toFixed(2)} ({closingDaySummary.storeOrdersCount})</span>
                  </div>

                  {cashOutflows > 0 && (
                    <div className="flex items-center justify-between text-rose-600 dark:text-rose-400 pt-1.5 border-t border-[var(--m3-outline-variant)]">
                      <span>Egresos en efectivo / ruta</span>
                      <span className="font-mono font-bold tabular-nums">- S/ {cashOutflows.toFixed(2)}</span>
                    </div>
                  )}

                  {nonCashOutflows > 0 && (
                    <div className="flex items-center justify-between text-[var(--m3-on-surface-variant)]">
                      <span>Otros egresos (Transf. / Tarjeta)</span>
                      <span className="font-mono font-bold tabular-nums">S/ {nonCashOutflows.toFixed(2)}</span>
                    </div>
                  )}

                  <div className="flex items-center justify-between pt-2 border-t border-[var(--m3-outline-variant)]">
                    <span className="font-bold text-[var(--m3-on-surface)]">Efectivo esperado en gaveta</span>
                    <span className="text-base font-mono font-extrabold text-[var(--m3-primary)] tabular-nums">
                      S/ {expectedDrawerCash.toFixed(2)}
                    </span>
                  </div>
                </div>

                <div>
                  <label htmlFor="pos-counted-cash" className="text-xs font-bold text-[var(--m3-on-surface)] block mb-1.5">
                    Efectivo contado en gaveta (opcional)
                  </label>
                  <div className="relative">
                    <span className="absolute left-4 top-1/2 -translate-y-1/2 font-bold text-[var(--m3-on-surface-variant)] text-sm">S/</span>
                    <input
                      id="pos-counted-cash"
                      type="number"
                      step="0.01"
                      placeholder={expectedDrawerCash.toFixed(2)}
                      value={countedCashInput}
                      onChange={(e) => setCountedCashInput(e.target.value)}
                      className="m3-field min-h-[46px] w-full pl-10 pr-4 py-2 text-sm font-mono font-bold tabular-nums"
                    />
                  </div>
                  {cashDiff !== null && (
                    <p
                      className={`text-[11px] font-bold mt-1.5 ${
                        Math.abs(cashDiff) < 0.01
                          ? 'text-emerald-600 dark:text-emerald-400'
                          : cashDiff > 0
                          ? 'text-sky-600 dark:text-sky-400'
                          : 'text-rose-600 dark:text-rose-400'
                      }`}
                    >
                      {Math.abs(cashDiff) < 0.01
                        ? 'Cuadre exacto con el efectivo esperado.'
                        : cashDiff > 0
                        ? `Sobrante en caja: +S/ ${cashDiff.toFixed(2)}`
                        : `Faltante en caja: -S/ ${Math.abs(cashDiff).toFixed(2)}`}
                    </p>
                  )}
                </div>

                <p className="text-xs text-[var(--m3-on-surface-variant)]">
                  ¿Estás conforme con estos montos del día para cerrar la caja y registrar el cierre en Finanzas?
                </p>

                <div className="pt-2 flex items-center justify-end gap-2.5">
                  <button
                    type="button"
                    onClick={() => setIsCierreModalOpen(false)}
                    className="m3-btn-outlined min-h-[44px] whitespace-nowrap shrink-0 px-5 py-2 text-xs"
                  >
                    Seguir Operando
                  </button>
                  <button
                    type="submit"
                    className="m3-btn-filled min-h-[44px] whitespace-nowrap shrink-0 px-6 py-2 text-xs"
                  >
                    Confirmar y Cerrar Caja
                  </button>
                </div>
              </form>
            </div>
          );
        })()}
      </dialog>

      {/* NATIVE <dialog>: REGISTRAR GASTO / EGRESO TÁCTIL EN POS (M3 Dialog / Bottom Sheet) */}
      <dialog
        ref={expenseDialogRef}
        aria-labelledby={expenseTitleId}
        onClose={() => setIsExpenseModalOpen(false)}
        className="pos-m3-dialog pos-m3-bottom-sheet max-w-lg w-full p-0 bg-transparent border-0"
      >
        {isExpenseModalOpen && (
          <form
            onSubmit={handleSavePosExpense}
            className="pos-m3-scope touch-surface m3-dialog-surface w-full max-h-[90dvh] flex flex-col overflow-hidden"
          >
            {/* M3 Drag Handle on mobile */}
            <div className="w-10 h-1 rounded-full bg-[var(--m3-outline-variant)] mx-auto mt-2.5 sm:hidden shrink-0" />
            {/* Fixed Header */}
            <div className="flex items-center justify-between border-b border-[var(--m3-outline-variant)] px-5 sm:px-6 py-4 shrink-0">
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-10 h-10 rounded-full bg-[var(--m3-error-container)] text-[var(--m3-on-error-container)] flex items-center justify-center shrink-0">
                  <Wallet className="w-5 h-5" aria-hidden="true" />
                </div>
                <div className="min-w-0">
                  <h2 id={expenseTitleId} className="font-bold text-base text-[var(--m3-on-surface)] truncate">
                    Registrar Gasto / Egreso
                  </h2>
                  <p className="text-[11px] text-[var(--m3-on-surface-variant)] truncate">
                    {activeTenant.name} · {currentUser.name}
                  </p>
                </div>
              </div>
              <button
                type="button"
                aria-label="Cerrar registro de gasto"
                onClick={() => setIsExpenseModalOpen(false)}
                className="h-10 w-10 rounded-full m3-surface-high flex items-center justify-center text-[var(--m3-on-surface-variant)] hover:text-[var(--m3-on-surface)] shrink-0 active:scale-95"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Scrollable Body */}
            <div className="flex-1 overflow-y-auto px-5 sm:px-6 py-4 space-y-4 sidebar-scroll">
              {/* Monto con botones táctiles rápidos M3 */}
              <div className="space-y-2.5">
                <label htmlFor="pos-expense-amount" className="text-xs font-bold text-[var(--m3-on-surface)] block">
                  Monto del Gasto (S/) *
                </label>
                <div className="relative">
                  <span className="absolute left-4 top-1/2 -translate-y-1/2 font-extrabold text-[var(--m3-on-surface-variant)] text-base">S/</span>
                  <input
                    id="pos-expense-amount"
                    type="number"
                    step="0.01"
                    min="0.01"
                    required
                    placeholder="0.00"
                    value={expAmount}
                    onChange={(e) => setExpAmount(e.target.value)}
                    className="m3-field min-h-[52px] w-full pl-11 pr-4 py-2.5 text-xl font-mono font-extrabold tabular-nums"
                  />
                </div>
                <div className="grid grid-cols-5 gap-1.5 sm:gap-2">
                  {[5, 10, 20, 50, 100].map((preset) => (
                    <button
                      key={preset}
                      type="button"
                      onClick={() => setExpAmount(preset.toFixed(2))}
                      className="m3-chip min-h-[38px] text-xs font-mono font-bold tabular-nums active:scale-95"
                    >
                      S/ {preset}
                    </button>
                  ))}
                </div>
              </div>

              {/* Categoría táctil M3 Filter Chips */}
              <div className="space-y-2">
                <span className="text-xs font-bold text-[var(--m3-on-surface)] block">Categoría</span>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {(Object.keys(EXPENSE_CATEGORY_LABELS) as ExpenseCategory[]).map((cat) => {
                    const active = expCategory === cat;
                    return (
                      <button
                        key={cat}
                        type="button"
                        data-selected={active}
                        onClick={() => setExpCategory(cat)}
                        className="m3-chip min-h-[44px] px-3.5 py-2 text-left text-xs active:scale-[0.98]"
                      >
                        {EXPENSE_CATEGORY_LABELS[cat]}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Origen del dinero M3 Segmented / Chips */}
              <div className="space-y-2">
                <span className="text-xs font-bold text-[var(--m3-on-surface)] block">Medio de Pago</span>
                <div className="grid grid-cols-3 gap-2">
                  {(Object.keys(EXPENSE_SOURCE_LABELS) as ExpensePaymentSource[]).map((src) => {
                    const active = expSource === src;
                    return (
                      <button
                        key={src}
                        type="button"
                        data-selected={active}
                        onClick={() => setExpSource(src)}
                        className="m3-chip min-h-[44px] px-2.5 py-2 text-center text-[11px] leading-tight active:scale-[0.98]"
                      >
                        {EXPENSE_SOURCE_LABELS[src]}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Motivo / Descripción */}
              <div className="space-y-2">
                <label htmlFor="pos-expense-desc" className="text-xs font-bold text-[var(--m3-on-surface)] block">
                  Detalle / Motivo
                </label>
                <input
                  id="pos-expense-desc"
                  type="text"
                  placeholder="Ej: Compra rápida de queso, hielo, gas, limpieza..."
                  value={expDescription}
                  onChange={(e) => setExpDescription(e.target.value)}
                  className="m3-field min-h-[46px] w-full px-4 py-2 text-xs font-semibold"
                />
                <div className="flex flex-wrap gap-1.5">
                  {['Compra de insumos', 'Gas / Agua', 'Limpieza', 'Hielo / Bebidas'].map((chip) => (
                    <button
                      key={chip}
                      type="button"
                      onClick={() => setExpDescription(chip)}
                      className="m3-chip min-h-[34px] px-3 py-1 rounded-full text-[11px] font-semibold"
                    >
                      {chip}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {/* Fixed Bottom Footer (M3 Dialog Actions, always single-line) */}
            <div className="px-5 sm:px-6 py-4 border-t border-[var(--m3-outline-variant)] m3-surface-low grid grid-cols-2 sm:flex sm:items-center sm:justify-end gap-2.5 shrink-0">
              <button
                type="button"
                onClick={() => setIsExpenseModalOpen(false)}
                className="m3-btn-outlined min-h-[46px] whitespace-nowrap shrink-0 px-5 py-2.5 text-xs"
              >
                Cancelar
              </button>
              <button
                type="submit"
                className="m3-btn-filled min-h-[46px] whitespace-nowrap shrink-0 px-6 py-2.5 text-xs"
              >
                Guardar Gasto
              </button>
            </div>
          </form>
        )}
      </dialog>

      {/* NATIVE <dialog>: BÚSQUEDA API DNI & REGISTRO MANUAL DE CLIENTE (CRM) */}
      <dialog
        ref={customerDialogRef}
        aria-labelledby={customerTitleId}
        onClose={() => setIsCustomerModalOpen(false)}
        className="max-w-lg w-full p-0 bg-transparent border-0"
      >
        {isCustomerModalOpen && (
          <div className="touch-surface w-full bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-3xl shadow-2xl overflow-hidden text-zinc-900 dark:text-zinc-100">
            <div className="px-5 py-4 border-b border-zinc-200 dark:border-zinc-800 flex items-center justify-between bg-zinc-50 dark:bg-zinc-950">
              <div className="flex items-center gap-2">
                <Fingerprint className="w-5 h-5 text-brand-500" aria-hidden="true" />
                <div>
                  <h2 id={customerTitleId} className="font-bold text-base text-zinc-950 dark:text-white">
                    Identificar o Registrar Cliente (CRM)
                  </h2>
                  <p className="text-[11px] text-zinc-500 dark:text-zinc-400">
                    Consulta por API DNI o registra manualmente en el módulo Clientes.
                  </p>
                </div>
              </div>
              <button
                type="button"
                aria-label="Cerrar registro de cliente"
                onClick={() => setIsCustomerModalOpen(false)}
                className="h-9 w-9 rounded-xl flex items-center justify-center text-zinc-400 hover:text-zinc-950 dark:hover:text-white"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSaveCustomerModal} className="p-5 space-y-3.5 max-h-[80dvh] overflow-y-auto saas-scroll">
              {/* DNI Search Row */}
              <div>
                <label htmlFor="pos-cust-dni" className="text-xs font-bold text-zinc-700 dark:text-zinc-300 block mb-1">
                  Número de DNI (8 dígitos - Consulta Automática RENIEC)
                </label>
                <div className="flex items-center gap-2">
                  <input
                    id="pos-cust-dni"
                    type="text"
                    inputMode="numeric"
                    maxLength={8}
                    value={custDni}
                    onChange={(e) => setCustDni(e.target.value.replace(/\D/g, '').slice(0, 8))}
                    placeholder="Ej: 45891234"
                    className="min-h-[44px] flex-1 px-3.5 py-2 bg-zinc-50 dark:bg-zinc-950 border border-zinc-300 dark:border-zinc-700 rounded-xl text-sm font-mono text-zinc-900 dark:text-white focus:outline-none focus:border-brand-500"
                  />
                  <button
                    type="button"
                    disabled={isLookingUpDni}
                    onClick={() => void handleModalDniLookup()}
                    className="min-h-[44px] whitespace-nowrap shrink-0 px-4 py-2 rounded-xl bg-brand-500 hover:bg-brand-600 text-brand-foreground text-xs font-black flex items-center gap-1.5 shadow-sm"
                  >
                    {isLookingUpDni ? (
                      <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                    ) : (
                      <Search className="w-4 h-4" aria-hidden="true" />
                    )}
                    <span>Consultar DNI</span>
                  </button>
                </div>
                {dniFeedbackMsg && (
                  <p className="text-[11px] font-medium text-brand-600 dark:text-brand-400 mt-1">
                    {dniFeedbackMsg}
                  </p>
                )}
              </div>

              {/* Full Name */}
              <div>
                <label htmlFor="pos-cust-name" className="text-xs font-bold text-zinc-700 dark:text-zinc-300 block mb-1">
                  Nombres y Apellidos *
                </label>
                <input
                  id="pos-cust-name"
                  name="name"
                  type="text"
                  autoComplete="name"
                  required
                  value={custFullName}
                  onChange={(e) => setCustFullName(e.target.value)}
                  placeholder="Ej: Rodrigo Alejandro Mendoza Salazar"
                  className="min-h-[44px] w-full px-3.5 py-2 bg-zinc-50 dark:bg-zinc-950 border border-zinc-300 dark:border-zinc-700 rounded-xl text-xs sm:text-sm text-zinc-900 dark:text-white focus:outline-none focus:border-brand-500"
                />
              </div>

              {/* WhatsApp & Email */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label htmlFor="pos-cust-phone" className="text-xs font-bold text-zinc-700 dark:text-zinc-300 block mb-1">
                    WhatsApp / Celular
                  </label>
                  <div className="relative">
                    <Phone className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-zinc-400" aria-hidden="true" />
                    <input
                      id="pos-cust-phone"
                      name="tel"
                      type="tel"
                      autoComplete="tel"
                      value={custWhatsapp}
                      onChange={(e) => setCustWhatsapp(e.target.value)}
                      placeholder="+51 999 888 777"
                      className="min-h-[44px] w-full pl-9 pr-3 py-2 bg-zinc-50 dark:bg-zinc-950 border border-zinc-300 dark:border-zinc-700 rounded-xl text-xs sm:text-sm text-zinc-900 dark:text-white focus:outline-none focus:border-brand-500"
                    />
                  </div>
                </div>

                <div>
                  <label htmlFor="pos-cust-email" className="text-xs font-bold text-zinc-700 dark:text-zinc-300 block mb-1">
                    Correo Electrónico
                  </label>
                  <div className="relative">
                    <Mail className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-zinc-400" aria-hidden="true" />
                    <input
                      id="pos-cust-email"
                      name="email"
                      type="email"
                      autoComplete="email"
                      value={custEmail}
                      onChange={(e) => setCustEmail(e.target.value)}
                      placeholder="cliente@correo.com"
                      className="min-h-[44px] w-full pl-9 pr-3 py-2 bg-zinc-50 dark:bg-zinc-950 border border-zinc-300 dark:border-zinc-700 rounded-xl text-xs sm:text-sm text-zinc-900 dark:text-white focus:outline-none focus:border-brand-500"
                    />
                  </div>
                </div>
              </div>

              {/* Address & Reference with GPS PIN Map Picker */}
              <div>
                <div className="flex items-center justify-between mb-1">
                  <label htmlFor="pos-cust-address" className="text-xs font-bold text-zinc-700 dark:text-zinc-300">
                    Dirección Exacta {channel === 'pos-delivery' ? '*' : ''}
                  </label>
                  <button
                    type="button"
                    onClick={() => setIsMapPickerOpen(true)}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-bold text-brand-600 dark:text-brand-400 bg-brand-500/10 hover:bg-brand-500/20 border border-brand-500/30 rounded-xl transition-all shadow-xs cursor-pointer"
                  >
                    <MapPin className="w-3.5 h-3.5" />
                    <span>Marcar en Mapa con PIN</span>
                  </button>
                </div>
                <div className="relative">
                  <MapPin className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-zinc-400" aria-hidden="true" />
                  <input
                    id="pos-cust-address"
                    name="address-line1"
                    type="text"
                    autoComplete="address-line1"
                    required={channel === 'pos-delivery'}
                    value={custAddress}
                    onChange={(e) => setCustAddress(e.target.value)}
                    placeholder="Av. / Jr. / Calle, Número, Dpto, Distrito"
                    className="min-h-[44px] w-full pl-9 pr-3 py-2 bg-zinc-50 dark:bg-zinc-950 border border-zinc-300 dark:border-zinc-700 rounded-xl text-xs sm:text-sm text-zinc-900 dark:text-white focus:outline-none focus:border-brand-500"
                  />
                </div>
                {custDistanceKm !== undefined && (
                  <div className="mt-1.5 p-2 rounded-xl bg-emerald-500/10 border border-emerald-500/20 flex items-center justify-between text-xs text-emerald-800 dark:text-emerald-300">
                    <span className="font-bold flex items-center gap-1.5">
                      <Bike className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                      GPS fijado: a {custDistanceKm} km de {activeTenant.name.replace('Gastro - ', '')}
                    </span>
                    <span className="text-[11px] font-bold">
                      {custDistanceKm <= (activeTenant.operations?.deliveryRadiusKm || 8) ? '✓ Dentro de cobertura' : '⚠️ Fuera de cobertura'}
                    </span>
                  </div>
                )}
              </div>

              <div>
                <label htmlFor="pos-cust-ref" className="text-xs font-bold text-zinc-700 dark:text-zinc-300 block mb-1">
                  Referencia de Ubicación
                </label>
                <input
                  id="pos-cust-ref"
                  name="address-line2"
                  type="text"
                  autoComplete="address-line2"
                  value={custReference}
                  onChange={(e) => setCustReference(e.target.value)}
                  placeholder="Ej: Frente al parque, casa reja blanca, timbre 2"
                  className="min-h-[44px] w-full px-3.5 py-2 bg-zinc-50 dark:bg-zinc-950 border border-zinc-300 dark:border-zinc-700 rounded-xl text-xs sm:text-sm text-zinc-900 dark:text-white focus:outline-none focus:border-brand-500"
                />
              </div>

              <div className="pt-3 border-t border-zinc-200 dark:border-zinc-800 flex items-center justify-end gap-2.5">
                <button
                  type="button"
                  onClick={() => setIsCustomerModalOpen(false)}
                  className="whitespace-nowrap shrink-0 px-4 py-2.5 rounded-xl border border-zinc-300 dark:border-zinc-700 text-zinc-700 dark:text-zinc-300 text-xs font-semibold"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  className="whitespace-nowrap shrink-0 px-5 py-2.5 rounded-xl bg-brand-500 hover:bg-brand-600 text-brand-foreground text-xs font-black shadow-md shadow-amber-500/20"
                >
                  Guardar Cliente y Vincular
                </button>
              </div>
            </form>
          </div>
        )}
      </dialog>

      {/* MAPA PICKER CON PIN PARA FIJAR DIRECCIÓN Y COORDENADAS EXACTAS */}
      <CustomerAddressMapPicker
        isOpen={isMapPickerOpen}
        onClose={() => setIsMapPickerOpen(false)}
        branchCoords={[
          activeTenant.operations?.latitude || -11.93605,
          activeTenant.operations?.longitude || -77.05432,
        ]}
        branchName={activeTenant.name}
        branchRadiusKm={activeTenant.operations?.deliveryRadiusKm || 8}
        initialCoords={custCoords}
        initialAddress={custAddress}
        tariff={activeTenant.operations?.deliveryTariff || companyInfo.deliveryTariff}
        onConfirm={handleConfirmMapLocation}
      />

      {/* NATIVE <dialog>: CONSTRUCTOR DE MESA (CREAR / EDITAR MESA) */}
      <dialog
        ref={tableEditorDialogRef}
        aria-labelledby={tableEditorTitleId}
        onClose={() => setIsTableModalOpen(false)}
        className="max-w-md w-full p-0 bg-transparent border-0"
      >
        {isTableModalOpen && (
          <div className="touch-surface w-full bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-3xl shadow-2xl p-6 text-zinc-900 dark:text-zinc-100 space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-zinc-200 dark:border-zinc-800">
              <div className="flex items-center gap-2">
                <LayoutGrid className="w-5 h-5 text-brand-500" aria-hidden="true" />
                <h2 id={tableEditorTitleId} className="font-bold text-base text-zinc-950 dark:text-white">
                  {editingTable ? `Editar ${editingTable.name}` : 'Nueva Mesa en Salón'}
                </h2>
              </div>
              <button
                type="button"
                aria-label="Cerrar constructor de mesa"
                onClick={() => setIsTableModalOpen(false)}
                className="h-9 w-9 rounded-xl flex items-center justify-center text-zinc-400 hover:text-zinc-950 dark:hover:text-white"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSaveTableModal} className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label htmlFor="tbl-name" className="text-xs font-bold text-zinc-700 dark:text-zinc-300 block mb-1">
                    Nombre / Código de Mesa *
                  </label>
                  <input
                    id="tbl-name"
                    type="text"
                    required
                    value={tblName}
                    onChange={(e) => setTblName(e.target.value)}
                    placeholder="Ej: Mesa 7, VIP 1"
                    className="min-h-[44px] w-full px-3 py-2 bg-zinc-50 dark:bg-zinc-950 border border-zinc-300 dark:border-zinc-700 rounded-xl text-xs sm:text-sm text-zinc-900 dark:text-white focus:outline-none focus:border-brand-500"
                  />
                </div>
                <div>
                  <label htmlFor="tbl-zone" className="text-xs font-bold text-zinc-700 dark:text-zinc-300 block mb-1">
                    Zona / Ambiente *
                  </label>
                  <input
                    id="tbl-zone"
                    type="text"
                    list="pos-zones-list"
                    required
                    value={tblZone}
                    onChange={(e) => setTblZone(e.target.value)}
                    placeholder="Salón Principal, Terraza..."
                    className="min-h-[44px] w-full px-3 py-2 bg-zinc-50 dark:bg-zinc-950 border border-zinc-300 dark:border-zinc-700 rounded-xl text-xs sm:text-sm text-zinc-900 dark:text-white focus:outline-none focus:border-brand-500"
                  />
                  <datalist id="pos-zones-list">
                    {availableZones.map((z) => (
                      <option key={z} value={z} />
                    ))}
                  </datalist>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label htmlFor="tbl-cap" className="text-xs font-bold text-zinc-700 dark:text-zinc-300 block mb-1">
                    Capacidad (Sillas)
                  </label>
                  <select
                    id="tbl-cap"
                    value={tblCapacity}
                    onChange={(e) => setTblCapacity(parseInt(e.target.value, 10) || 4)}
                    className="min-h-[44px] w-full px-3 py-2 bg-zinc-50 dark:bg-zinc-950 border border-zinc-300 dark:border-zinc-700 rounded-xl text-xs sm:text-sm font-bold text-zinc-900 dark:text-white focus:outline-none focus:border-brand-500"
                  >
                    {[2, 4, 6, 8, 10, 12].map((n) => (
                      <option key={n} value={n}>
                        {n} Personas
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label htmlFor="tbl-shape" className="text-xs font-bold text-zinc-700 dark:text-zinc-300 block mb-1">
                    Forma Visual
                  </label>
                  <select
                    id="tbl-shape"
                    value={tblShape}
                    onChange={(e) => setTblShape(e.target.value as TableShape)}
                    className="min-h-[44px] w-full px-3 py-2 bg-zinc-50 dark:bg-zinc-950 border border-zinc-300 dark:border-zinc-700 rounded-xl text-xs sm:text-sm font-bold text-zinc-900 dark:text-white focus:outline-none focus:border-brand-500"
                  >
                    <option value="square">Cuadrada</option>
                    <option value="round">Redonda</option>
                    <option value="rect">Familiar Larga</option>
                  </select>
                </div>
              </div>

              <div className="pt-2 flex items-center justify-end gap-2.5">
                <button
                  type="button"
                  onClick={() => setIsTableModalOpen(false)}
                  className="whitespace-nowrap shrink-0 px-4 py-2.5 rounded-xl border border-zinc-300 dark:border-zinc-700 text-zinc-700 dark:text-zinc-300 text-xs font-semibold"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  className="whitespace-nowrap shrink-0 px-5 py-2.5 rounded-xl bg-brand-500 hover:bg-brand-600 text-brand-foreground text-xs font-black shadow-md"
                >
                  {editingTable ? 'Guardar Mesa' : 'Crear Mesa'}
                </button>
              </div>
            </form>
          </div>
        )}
      </dialog>

      {/* Product Customizer Modal */}
      <ProductCustomizerModal
        product={selectedProduct}
        isOpen={!!selectedProduct}
        onClose={() => setSelectedProduct(null)}
        onAddToCart={handleAddItemToTicket}
        mode="pos"
      />

      {/* Thermal Receipt & Kitchen Comanda Builder Modal */}
      <ThermalTicketBuilderModal
        isOpen={isThermalModalOpen}
        onClose={() => setIsThermalModalOpen(false)}
      />

      {/* Dine-In Table Operations: Split Bill, Transfer/Merge, Reservations & Courses */}
      <TableOperationsModal
        isOpen={!!opsTableId}
        table={branchTables.find((t) => t.id === opsTableId) || null}
        activeOrder={opsTableId ? activeSalonOrdersByTable.get(opsTableId) || null : null}
        allBranchTables={branchTables}
        occupiedTableIds={new Set(activeSalonOrdersByTable.keys())}
        onClose={() => setOpsTableId(null)}
        onAddRoundToTable={(tbl) => {
          setSelectedTableId(tbl.id);
          setChannel('pos-salon');
          setActivePosTab('carta');
          dispatchToast(
            'Agregar Ronda',
            `Selecciona productos en la carta para sumarlos a ${tbl.name}.`,
            'info'
          );
        }}
        onToggleBillRequested={(tbl, requested) => {
          setTableBillRequested(tbl.id, requested);
          dispatchToast(
            requested ? 'Cuenta Pedida' : 'Cuenta Reabierta',
            `${tbl.name} ${requested ? 'marcada como Cuenta Pedida.' : 'vuelve a estado Ocupada.'}`,
            'info'
          );
        }}
        onTransferOrMerge={(orderId, targetTable) => {
          transferOrMergeTableOrder(orderId, targetTable);
          setSelectedTableId(targetTable.id);
        }}
        onSplitByItems={(orderId, itemIds, method) => {
          const res = splitTableOrderByItems(orderId, itemIds, method);
          if (res.paidOrder) {
            dispatchToast(
              'Sub-cuenta Cobrada',
              `Cobro parcial ${res.paidOrder.orderNumber} por S/ ${res.paidOrder.total.toFixed(2)} (${method}).`,
              'success'
            );
          }
        }}
        onCollectFullTable={(order, method, details) => {
          const docType = details?.invoiceType || 'boleta_simple';
          const enrichedOrder: Order = {
            ...order,
            paymentMethod: method,
            cashReceived: details?.cashReceived ?? order.total,
            changeAmount: details?.changeAmount ?? 0,
            invoiceType: docType,
            invoiceDocument: details?.invoiceDocument || order.customerDni,
            invoiceBusinessName: details?.invoiceBusinessName || order.customerName,
            invoiceFiscalAddress: details?.invoiceFiscalAddress || order.deliveryAddress,
          };
          markOrderPaid(order.id);
          updateOrderStatus(order.id, 'entregado', {
            paymentStatus: 'pagado',
            paymentMethod: enrichedOrder.paymentMethod,
            cashReceived: enrichedOrder.cashReceived,
            changeAmount: enrichedOrder.changeAmount,
            invoiceType: enrichedOrder.invoiceType,
            invoiceDocument: enrichedOrder.invoiceDocument,
            invoiceBusinessName: enrichedOrder.invoiceBusinessName,
            invoiceFiscalAddress: enrichedOrder.invoiceFiscalAddress,
          });
          if (order.tableId) {
            setTableBillRequested(order.tableId, false);
          }
          if (docType !== 'boleta_simple') {
            void triggerSunatEmission(enrichedOrder, docType);
          }
          printThermalTicket('receipt', enrichedOrder);
          dispatchToast(
            'Mesa Cobrada y Liberada',
            details?.changeAmount && details.changeAmount > 0
              ? `${order.tableNumber || 'Mesa'} cobrada. Vuelto: S/ ${details.changeAmount.toFixed(2)}.`
              : `${order.tableNumber || 'Mesa'} cobrada por S/ ${order.total.toFixed(2)} (${method}).`,
            'success'
          );
        }}
        onPrintPreBill={(order) => handlePrintTableBill(order)}
        onSaveReservation={(tbl, reservation) => {
          setTableReservation(tbl.id, reservation);
          dispatchToast(
            reservation ? 'Reserva Guardada' : 'Reserva Liberada',
            reservation
              ? `${tbl.name} reservada para ${reservation.customerName} a las ${reservation.time}.`
              : `${tbl.name} vuelve a estar disponible.`,
            'success'
          );
        }}
      />

      <TableQRModal
        isOpen={isQrModalOpen}
        onClose={() => setIsQrModalOpen(false)}
        tenant={activeTenant}
        tables={branchTables}
        initialTableId={qrInitialTableId}
      />

      {/* Modal: Guardar Pedido en Espera (M3 Dialog) */}
      {isHoldModalOpen && (
        <div
          className="pos-m3-scope fixed inset-0 z-50 bg-black/55 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="m3-dialog-surface w-full max-w-lg rounded-b-none sm:rounded-[28px] p-5 sm:p-6 space-y-4">
            <div className="w-10 h-1 rounded-full bg-[var(--m3-outline-variant)] mx-auto sm:hidden" />
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-base font-bold text-[var(--m3-on-surface)] flex items-center gap-2.5">
                <span className="w-9 h-9 rounded-full bg-[var(--m3-primary-container)] text-[var(--m3-on-primary-container)] flex items-center justify-center shrink-0">
                  <PauseCircle className="w-5 h-5" />
                </span>
                <span>Aparcar Pedido en Espera</span>
              </h3>
              <button
                type="button"
                aria-label="Cerrar"
                onClick={() => setIsHoldModalOpen(false)}
                className="h-9 w-9 rounded-full m3-surface-high text-[var(--m3-on-surface-variant)] flex items-center justify-center"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="space-y-2">
              <label className="text-xs font-bold text-[var(--m3-on-surface)] block">
                Referencia o nombre del cliente
              </label>
              <input
                type="text"
                value={holdLabelInput}
                onChange={(e) => setHoldLabelInput(e.target.value)}
                placeholder="Ej: Cliente polo rojo, Llamada WhatsApp..."
                autoFocus
                className="m3-field min-h-[46px] w-full px-4 py-2.5 text-sm"
              />
            </div>
            <div className="flex items-center justify-end gap-2.5 pt-2">
              <button
                type="button"
                onClick={() => setIsHoldModalOpen(false)}
                className="m3-btn-outlined min-h-[44px] px-5 py-2 text-xs whitespace-nowrap shrink-0"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={handleParkCurrentOrder}
                className="m3-btn-filled min-h-[44px] px-6 py-2 text-xs whitespace-nowrap shrink-0"
              >
                Guardar en Espera
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal: Lista de Pedidos en Espera (M3 Dialog) */}
      {isHeldListOpen && (
        <div
          className="pos-m3-scope fixed inset-0 z-50 bg-black/55 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="m3-dialog-surface w-full max-w-xl rounded-b-none sm:rounded-[28px] p-5 sm:p-6 space-y-4">
            <div className="w-10 h-1 rounded-full bg-[var(--m3-outline-variant)] mx-auto sm:hidden" />
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-base font-bold text-[var(--m3-on-surface)] flex items-center gap-2.5">
                <span className="w-9 h-9 rounded-full bg-[var(--m3-primary-container)] text-[var(--m3-on-primary-container)] flex items-center justify-center shrink-0">
                  <PlayCircle className="w-5 h-5" />
                </span>
                <span>Pedidos en Espera ({branchHeldOrders.length})</span>
              </h3>
              <button
                type="button"
                aria-label="Cerrar"
                onClick={() => setIsHeldListOpen(false)}
                className="h-9 w-9 rounded-full m3-surface-high text-[var(--m3-on-surface-variant)] flex items-center justify-center"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {branchHeldOrders.length === 0 ? (
              <div className="py-10 text-center text-xs text-[var(--m3-on-surface-variant)] border border-dashed border-[var(--m3-outline-variant)] rounded-[20px] m3-surface-low">
                No hay pedidos aparcados en esta sucursal.
              </div>
            ) : (
              <div className="max-h-80 overflow-y-auto space-y-2 pr-1">
                {branchHeldOrders.map((held) => {
                  const heldTotal = held.items.reduce((s, i) => s + i.totalPrice, 0);
                  return (
                    <div
                      key={held.id}
                      className="p-3.5 rounded-[20px] m3-surface-low border border-[var(--m3-outline-variant)] flex items-center justify-between gap-3"
                    >
                      <div className="min-w-0">
                        <p className="text-sm font-bold text-[var(--m3-on-surface)] truncate">
                          {held.label}
                        </p>
                        <p className="text-[11px] text-[var(--m3-on-surface-variant)] font-mono tabular-nums">
                          {held.items.length} ítem(s) · S/ {heldTotal.toFixed(2)} ·{' '}
                          {new Date(held.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                        </p>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <button
                          type="button"
                          onClick={() => handleDiscardHeldOrder(held)}
                          className="min-h-[38px] px-3.5 py-1.5 rounded-full bg-[var(--m3-error-container)]/70 hover:bg-[var(--m3-error-container)] text-[var(--m3-on-error-container)] text-xs font-bold whitespace-nowrap shrink-0"
                        >
                          Descartar
                        </button>
                        <button
                          type="button"
                          onClick={() => handleResumeHeldOrder(held)}
                          className="m3-btn-filled min-h-[38px] px-4 py-1.5 text-xs whitespace-nowrap shrink-0"
                        >
                          Retomar
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}

            <div className="flex justify-end pt-1">
              <button
                type="button"
                onClick={() => setIsHeldListOpen(false)}
                className="m3-btn-outlined min-h-[42px] px-5 py-2 text-xs whitespace-nowrap shrink-0"
              >
                Cerrar
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal: Anulación / Devolución Controlada (M3 Dialog) */}
      {isVoidOrdersModalOpen && (
        <div
          className="pos-m3-scope fixed inset-0 z-50 bg-black/55 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="m3-dialog-surface w-full max-w-2xl rounded-b-none sm:rounded-[28px] p-5 sm:p-6 space-y-4">
            <div className="w-10 h-1 rounded-full bg-[var(--m3-outline-variant)] mx-auto sm:hidden" />
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-base font-bold text-[var(--m3-on-surface)] flex items-center gap-2.5">
                <span className="w-9 h-9 rounded-full bg-[var(--m3-error-container)] text-[var(--m3-on-error-container)] flex items-center justify-center shrink-0">
                  <Ban className="w-5 h-5" />
                </span>
                <span>Anulación / Devolución Controlada</span>
              </h3>
              <button
                type="button"
                aria-label="Cerrar"
                onClick={() => {
                  setIsVoidOrdersModalOpen(false);
                  setVoidTargetOrder(null);
                  setVoidReasonInput('');
                }}
                className="h-9 w-9 rounded-full m3-surface-high text-[var(--m3-on-surface-variant)] flex items-center justify-center"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {!voidTargetOrder ? (
              <div className="max-h-80 overflow-y-auto space-y-2 pr-1">
                {recentVoidableOrders.length === 0 ? (
                  <p className="text-xs text-[var(--m3-on-surface-variant)] text-center py-8">
                    No hay órdenes recientes disponibles para anular en esta sede.
                  </p>
                ) : (
                  recentVoidableOrders.map((ord) => (
                    <div
                      key={ord.id}
                      className="p-3.5 rounded-[20px] m3-surface-low border border-[var(--m3-outline-variant)] flex items-center justify-between gap-3"
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="text-xs font-extrabold text-[var(--m3-on-surface)]">
                            {ord.orderNumber}
                          </span>
                          <span className="text-[10px] font-bold px-2.5 py-0.5 rounded-full m3-surface-high text-[var(--m3-on-surface-variant)]">
                            {ord.status}
                          </span>
                          {ord.sunatSerieNumero && (
                            <span className="text-[10px] font-bold px-2.5 py-0.5 rounded-full bg-[var(--m3-primary-container)] text-[var(--m3-on-primary-container)]">
                              {ord.sunatSerieNumero}
                            </span>
                          )}
                        </div>
                        <p className="text-[11px] text-[var(--m3-on-surface-variant)] truncate mt-0.5">
                          {ord.customerName} · S/ {ord.total.toFixed(2)} ({ord.paymentStatus})
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => setVoidTargetOrder(ord)}
                        className="min-h-[38px] px-4 py-1.5 rounded-full bg-[var(--m3-error-container)] text-[var(--m3-on-error-container)] text-xs font-bold whitespace-nowrap shrink-0"
                      >
                        Seleccionar
                      </button>
                    </div>
                  ))
                )}
              </div>
            ) : (
              <div className="space-y-3">
                <div className="p-3.5 rounded-[20px] bg-[var(--m3-error-container)]/75 text-[var(--m3-on-error-container)] space-y-1">
                  <p className="text-xs font-extrabold">
                    Anulando {voidTargetOrder.orderNumber} — S/ {voidTargetOrder.total.toFixed(2)}
                  </p>
                  {(voidTargetOrder.status === 'en_cocina' || voidTargetOrder.status === 'en_horno') && (
                    <p className="text-[11px] font-bold">
                      ⚠️ Atención: este pedido ya entró a cocina/horno ({voidTargetOrder.status}).
                    </p>
                  )}
                </div>

                <div className="space-y-1.5">
                  <label className="text-xs font-bold text-[var(--m3-on-surface)] block">
                    Motivo obligatorio de anulación
                  </label>
                  <textarea
                    rows={3}
                    value={voidReasonInput}
                    onChange={(e) => setVoidReasonInput(e.target.value)}
                    placeholder="Ej: Error de digitación, cliente canceló antes de despacho..."
                    className="m3-field w-full px-4 py-3 text-xs"
                  />
                </div>

                <div className="flex items-center justify-end gap-2.5 pt-1">
                  <button
                    type="button"
                    onClick={() => {
                      setVoidTargetOrder(null);
                      setVoidReasonInput('');
                    }}
                    className="m3-btn-outlined min-h-[44px] px-5 py-2 text-xs whitespace-nowrap shrink-0"
                  >
                    Volver
                  </button>
                  <button
                    type="button"
                    onClick={handleConfirmVoidOrder}
                    className="min-h-[44px] px-5 py-2 rounded-full bg-rose-600 hover:bg-rose-500 text-white text-xs font-bold whitespace-nowrap shrink-0 shadow-[var(--m3-elev-1)]"
                  >
                    Confirmar Anulación
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}
      {/* Modal de Pago / Destino Delivery con Mapa Interactivo, Tarifario y Búsqueda de Cliente */}
      <POSOrderConfirmModal
        isOpen={Boolean(confirmModalMode)}
        mode={confirmModalMode || 'takeaway'}
        subtotal={subtotal}
        discount={rewardDiscount}
        itemsCount={totalUnits}
        activeTenant={activeTenant}
        tariff={activeBranchTariff}
        primaryColor={customization.primaryColor}
        initialCustomer={selectedCustomer}
        customers={customers}
        storeAccounts={accounts}
        onClose={() => setConfirmModalMode(null)}
        onConfirm={handleConfirmOrderFromModal}
      />

      {/* Modal de Búsqueda y Gestión Rápida de Reservas (Nombre / DNI) */}
      <POSReservationsModal
        isOpen={isReservationsModalOpen}
        onClose={() => setIsReservationsModalOpen(false)}
        tenantId={activeTenant.id}
        tenantName={activeTenant.name}
        reservations={publicReservations}
        branchTables={branchTables}
        initialQuery={reservationQuickSearch}
        onSeatReservation={handleSeatReservation}
        onUpdateReservationStatus={handleUpdateReservationStatus}
      />
    </div>
  );
};
