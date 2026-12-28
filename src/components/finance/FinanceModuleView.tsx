import React, { useState, useMemo, useEffect, Suspense } from 'react';
import { lazyWithRetry } from '../../utils/lazyWithRetry';
import { M3DatePicker } from '../common/M3DatePicker';
import { addLocalDays, formatShortDateEs, parseLocalDateInput, startOfLocalDay, toLocalDateInputValue } from '../common/PeriodFilterBar';
import {
  Wallet,
  Plus,
  Fuel,
  Receipt,
  CheckCircle2,
  Trash2,
  Bike,
  TrendingUp,
  ArrowDownRight,
  Lock,
  Globe2,
  Store,
  X,
  Banknote,
  ChevronDown,
  ChevronUp,
  FileCheck2,
  AlertCircle,
} from 'lucide-react';
import { useOrderCatalog } from '../../context/OrderCatalogContext';
import { useSettings } from '../../context/SettingsContext';
import { useRBAC } from '../../context/RBACContext';
import { useHR } from '../../context/HRContext';
import { useInventory } from '../../context/InventoryContext';
import { M3Select } from '../common/M3Select';
import { FuelExpenseSource, getLocalIsoDate } from '../../utils/deliveryOperations';
import {
  FinanceExpense,
  DailyCashClosing,
  ExpenseCategory,
  ExpensePaymentSource,
  EXPENSE_CATEGORY_LABELS,
  EXPENSE_SOURCE_LABELS,
  loadFinanceExpenses,
  saveFinanceExpenses,
  loadCashClosings,
  saveCashClosings,
  computeFinanceDaySummary,
  toLocalIsoDate,
} from '../../utils/financeOperations';

const BillingModuleView = lazyWithRetry(() =>
  import('../billing/BillingModuleView').then((m) => ({ default: m.BillingModuleView }))
);

export type FinanceTab = 'cuadre' | 'egresos' | 'facturacion' | 'cierres';
type NewExpenseKind = 'operativo' | 'combustible';

export interface FinanceModuleViewProps {
  initialTab?: FinanceTab;
}

export const FinanceModuleView: React.FC<FinanceModuleViewProps> = ({ initialTab }) => {
  const { orders, fuelExpenses, recordFuelExpense } = useOrderCatalog();
  const { activeTenant, branchScope, tenants, users, switchTenant, openNoticeModal, dispatchToast } = useSettings();
  const { currentUser } = useRBAC();
  const { profiles, payrollMovements } = useHR();
  const { purchases, suppliers } = useInventory();

  const [activeTab, setActiveTab] = useState<FinanceTab>(initialTab || 'cuadre');

  useEffect(() => {
    if (initialTab) {
      setActiveTab(initialTab);
    }
  }, [initialTab]);
  const todayIso = useMemo(() => getLocalIsoDate(), []);
  const yesterdayIso = useMemo(() => {
    const today = startOfLocalDay(new Date());
    return toLocalDateInputValue(addLocalDays(today, -1));
  }, []);
  const [selectedDate, setSelectedDate] = useState<string>(todayIso);
  const selectedDateLabel = useMemo(() => {
    if (selectedDate === todayIso) return 'Hoy';
    if (selectedDate === yesterdayIso) return 'Ayer';
    const parsed = parseLocalDateInput(selectedDate);
    return parsed ? formatShortDateEs(parsed) : selectedDate;
  }, [selectedDate, todayIso, yesterdayIso]);
  const [showKpis, setShowKpis] = useState(false);
  const [categoryFilter, setCategoryFilter] = useState<'all' | 'combustible' | ExpenseCategory>('all');
  const [financeExpenses, setFinanceExpenses] = useState<FinanceExpense[]>(() => loadFinanceExpenses());
  const [cashClosings, setCashClosings] = useState<DailyCashClosing[]>(() => loadCashClosings());

  useEffect(() => {
    const syncExpenses = () => setFinanceExpenses(loadFinanceExpenses());
    const syncClosings = () => setCashClosings(loadCashClosings());
    window.addEventListener('kh:finance-expenses-changed', syncExpenses);
    window.addEventListener('storage', syncExpenses);
    window.addEventListener('storage', syncClosings);
    return () => {
      window.removeEventListener('kh:finance-expenses-changed', syncExpenses);
      window.removeEventListener('storage', syncExpenses);
      window.removeEventListener('storage', syncClosings);
    };
  }, []);

  // Modal de registro de egreso / combustible
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [expenseKind, setExpenseKind] = useState<NewExpenseKind>('operativo');
  const [formTenantId, setFormTenantId] = useState<string>(activeTenant.id);
  const [formAmount, setFormAmount] = useState<string>('');
  const [formCategory, setFormCategory] = useState<ExpenseCategory>('insumos');
  const [formSource, setFormSource] = useState<ExpensePaymentSource>('caja_chica');
  const [formFuelSource, setFormFuelSource] = useState<FuelExpenseSource>('caja_chica');
  const [formDriverId, setFormDriverId] = useState<string>('');
  const [formDescription, setFormDescription] = useState<string>('');

  const driverProfiles = useMemo(() => {
    const driverIds = new Set(
      Object.values(profiles)
        .filter((p) => p.isDriver || p.position === 'Motorizado Propio')
        .map((p) => p.userId)
    );
    const list = users
      .filter((u) => driverIds.has(u.id) || u.roleId === 'role-delivery')
      .map((u) => ({ userId: u.id, fullName: u.name }));
    return list;
  }, [profiles, users]);

  const scopeTenantId = branchScope === 'consolidated' ? 'consolidated' : activeTenant.id;

  const summary = useMemo(
    () =>
      computeFinanceDaySummary(orders, fuelExpenses, financeExpenses, {
        tenantId: scopeTenantId,
        date: selectedDate,
      }),
    [orders, fuelExpenses, financeExpenses, scopeTenantId, selectedDate]
  );

  const branchNameById = (tenantId: string) => {
    const found = tenants.find((t) => t.id === tenantId);
    return found ? found.name.replace('Gastro - ', '') : tenantId;
  };

  // Lista unificada de egresos del día (combustible + otros egresos)
  const unifiedDayOutflows = useMemo(() => {
    const fuelItems = fuelExpenses
      .filter((f) => {
        if (scopeTenantId !== 'consolidated' && f.tenantId !== scopeTenantId) return false;
        return toLocalIsoDate(f.createdAt) === selectedDate;
      })
      .map((f) => ({
        id: f.id,
        kind: 'combustible' as const,
        tenantId: f.tenantId,
        categoryLabel: 'Combustible Motorizado',
        categoryKey: 'combustible' as const,
        amount: f.amount,
        sourceLabel: f.source === 'efectivo_ruta' ? 'Efectivo de ruta' : 'Caja Chica',
        description: `${f.driverName} — ${f.note}`,
        createdAt: f.createdAt,
        canDelete: false,
      }));

    const otherItems = financeExpenses
      .filter((e) => {
        if (scopeTenantId !== 'consolidated' && e.tenantId !== scopeTenantId) return false;
        return toLocalIsoDate(e.createdAt) === selectedDate;
      })
      .map((e) => ({
        id: e.id,
        kind: 'operativo' as const,
        tenantId: e.tenantId,
        categoryLabel: EXPENSE_CATEGORY_LABELS[e.category] || e.category,
        categoryKey: e.category,
        amount: e.amount,
        sourceLabel: EXPENSE_SOURCE_LABELS[e.source] || e.source,
        description: e.description,
        createdAt: e.createdAt,
        canDelete: true,
      }));

    const purchaseItems = (purchases || [])
      .filter((po) => {
        if (po.status === 'cancelada' || po.status === 'borrador') return false;
        if (scopeTenantId !== 'consolidated' && po.tenantId !== scopeTenantId) return false;
        return toLocalIsoDate(po.receivedAt || po.createdAt) === selectedDate;
      })
      .map((po) => {
        const total = (po.lines || []).reduce((sum, l) => {
          const qty = po.status === 'recibida' && l.receivedQty > 0 ? l.receivedQty : l.qty;
          return sum + (Number(qty) || 0) * (Number(l.unitCost) || 0);
        }, 0);
        const supplierName = (suppliers || []).find((s) => s.id === po.supplierId)?.name || 'Proveedor';
        return {
          id: `po-${po.id}`,
          kind: 'compra_inventario' as const,
          tenantId: po.tenantId,
          categoryLabel: 'Compra Inventario (OC)',
          categoryKey: 'insumos' as const,
          amount: Math.round((total + Number.EPSILON) * 100) / 100,
          sourceLabel: `OC ${po.number}`,
          description: `${supplierName}${po.notes ? ` — ${po.notes}` : ''}`,
          createdAt: po.receivedAt || po.createdAt,
          canDelete: false,
        };
      })
      .filter((item) => item.amount > 0);

    const payrollItems = (payrollMovements || [])
      .filter((mv) => {
        if (scopeTenantId !== 'consolidated' && mv.branchId !== scopeTenantId) return false;
        return toLocalIsoDate(mv.date) === selectedDate;
      })
      .map((mv) => {
        const empName =
          users.find((u) => u.id === mv.userId)?.name || 'Colaborador';
        const typeLabel =
          mv.type === 'adelanto'
            ? 'Adelanto'
            : mv.type === 'bono_puntualidad'
              ? 'Bono'
              : mv.type === 'hora_extra'
                ? 'Hora extra'
                : 'Consumo';
        return {
          id: `hr-${mv.id}`,
          kind: 'rrhh_planilla' as const,
          tenantId: mv.branchId,
          categoryLabel: 'RRHH / Planilla',
          categoryKey: 'planilla' as const,
          amount: Math.round((Number(mv.amountSoles) || 0) * 100) / 100,
          sourceLabel: `RRHH · ${typeLabel}`,
          description: `${empName}${mv.description ? ` — ${mv.description}` : ''}`,
          createdAt: mv.date.includes('T') ? mv.date : `${mv.date}T12:00:00`,
          canDelete: false,
        };
      })
      .filter((item) => item.amount > 0);

    return [...fuelItems, ...otherItems, ...purchaseItems, ...payrollItems]
      .filter((item) => categoryFilter === 'all' || item.categoryKey === categoryFilter)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }, [fuelExpenses, financeExpenses, purchases, suppliers, payrollMovements, profiles, users, scopeTenantId, selectedDate, categoryFilter]);

  const filteredClosings = useMemo(
    () =>
      cashClosings
        .filter((c) => scopeTenantId === 'consolidated' || c.tenantId === scopeTenantId)
        .sort((a, b) => b.closedAt.localeCompare(a.closedAt)),
    [cashClosings, scopeTenantId]
  );

  const openCreateModal = () => {
    setFormTenantId(activeTenant.id);
    setFormAmount('');
    setFormDescription('');
    setFormDriverId(driverProfiles[0]?.userId || currentUser.id);
    setIsModalOpen(true);
  };

  const handleSaveExpense = (e: React.FormEvent) => {
    e.preventDefault();
    const numericAmount = parseFloat(formAmount);
    if (!Number.isFinite(numericAmount) || numericAmount <= 0) {
      dispatchToast('Monto inválido', 'Ingresa un monto mayor a S/ 0.00.', 'warning');
      return;
    }

    if (expenseKind === 'combustible') {
      const matchedProfile = driverProfiles.find((p) => p.userId === formDriverId);
      const driverName = matchedProfile?.fullName || currentUser.name;
      const driverId = matchedProfile?.userId || formDriverId || currentUser.id;
      recordFuelExpense({
        driverId,
        driverName,
        tenantId: formTenantId,
        amount: numericAmount,
        source: formFuelSource,
        note: formDescription.trim() || 'Recarga registrada en Finanzas',
      });
      setIsModalOpen(false);
      return;
    }

    const newItem: FinanceExpense = {
      id: `fin-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      tenantId: formTenantId,
      category: formCategory,
      amount: Math.round((numericAmount + Number.EPSILON) * 100) / 100,
      source: formSource,
      description: formDescription.trim() || EXPENSE_CATEGORY_LABELS[formCategory],
      createdBy: currentUser.name,
      createdAt: new Date().toISOString(),
    };

    const next = [newItem, ...financeExpenses];
    setFinanceExpenses(next);
    saveFinanceExpenses(next);
    setIsModalOpen(false);
    dispatchToast(
      'Egreso Registrado',
      `${EXPENSE_CATEGORY_LABELS[formCategory]}: S/ ${newItem.amount.toFixed(2)} en ${branchNameById(formTenantId)}.`,
      'success'
    );
  };

  const handleDeleteExpense = (expenseId: string, description: string, amount: number) => {
    openNoticeModal({
      title: 'Eliminar Egreso',
      message: `¿Confirmas eliminar el gasto "${description}" por S/ ${amount.toFixed(2)}? Esta acción actualizará el cuadre del día.`,
      tone: 'warning',
      confirmLabel: 'Eliminar Egreso',
      cancelLabel: 'Cancelar',
      onConfirm: () => {
        const next = financeExpenses.filter((item) => item.id !== expenseId);
        setFinanceExpenses(next);
        saveFinanceExpenses(next);
        dispatchToast('Egreso Eliminado', 'El registro fue removido del flujo de caja.', 'info');
      },
    });
  };

  const handleCloseDailyCash = () => {
    if (scopeTenantId === 'consolidated') {
      dispatchToast(
        'Selecciona una Sucursal',
        'El cierre de caja diario debe realizarse por sucursal individual y no en vista consolidada.',
        'warning'
      );
      return;
    }
    const targetTenantId = scopeTenantId;
    const targetTenantName = branchNameById(targetTenantId);

    openNoticeModal({
      title: `Cerrar Caja — ${targetTenantName}`,
      message: `Fecha ${selectedDate}: Ingresos S/ ${summary.totalRevenue.toFixed(2)}, Egresos S/ ${summary.totalOutflows.toFixed(2)}. Efectivo esperado en gaveta: S/ ${summary.expectedCashInDrawer.toFixed(2)}. ¿Confirmas registrar este cierre?`,
      tone: 'info',
      confirmLabel: 'Confirmar Cierre',
      cancelLabel: 'Seguir Editando',
      onConfirm: () => {
        const closing: DailyCashClosing = {
          id: `cls-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          date: selectedDate,
          tenantId: targetTenantId,
          tenantName: targetTenantName,
          totalRevenue: summary.totalRevenue,
          cashRevenue: summary.cashRevenue,
          digitalRevenue: summary.digitalRevenue,
          fuelExpensesTotal: summary.fuelExpensesTotal,
          fuelFromRouteCash: summary.fuelFromRouteCash,
          fuelFromPettyCash: summary.fuelFromPettyCash,
          otherExpensesTotal: summary.otherExpensesTotal,
          otherExpensesFromCash: summary.otherExpensesFromCash,
          expectedCashInDrawer: summary.expectedCashInDrawer,
          netBalance: summary.netBalance,
          deliveredOrdersCount: summary.deliveredOrdersCount,
          costPerDelivery: summary.costPerDelivery,
          closedBy: currentUser.name,
          closedAt: new Date().toISOString(),
        };
        const next = [closing, ...cashClosings];
        setCashClosings(next);
        saveCashClosings(next);
        dispatchToast('Cierre de Caja Guardado', `Se registró el cierre del ${selectedDate} para ${targetTenantName}.`, 'success');
      },
    });
  };

  const totalPaymentMix = summary.cashRevenue + summary.yapePlinRevenue + summary.cardRevenue;
  const cashSharePct = summary.totalRevenue > 0 ? Math.round((summary.cashRevenue / summary.totalRevenue) * 100) : 0;
  const digitalSharePct = summary.totalRevenue > 0 ? Math.max(0, 100 - cashSharePct) : 0;
  const otherDigitalRevenue = Math.max(0, summary.totalRevenue - totalPaymentMix);

  const openCreateModalWithKind = (kind: NewExpenseKind = 'operativo') => {
    setExpenseKind(kind);
    setFormTenantId(activeTenant.id);
    setFormAmount('');
    setFormDescription('');
    setFormDriverId(driverProfiles[0]?.userId || currentUser.id);
    setIsModalOpen(true);
  };

  return (
    <div className="w-full space-y-4 sm:space-y-5 animate-in fade-in duration-200">
      {/* 1. CLEAN EDITORIAL HEADER */}
      <header className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-erp-text truncate">
            Finanzas &amp; Caja
          </h1>
          <p className="mt-0.5 text-xs sm:text-sm text-erp-muted truncate">
            {branchScope === 'consolidated'
              ? `Consolidado (${tenants.length} locales)`
              : branchNameById(activeTenant.id)}{' '}
            · Control diario de ingresos, gastos y cierre · {selectedDateLabel}
          </p>
        </div>

        <button
          type="button"
          onClick={() => openCreateModalWithKind('operativo')}
          className="saas-btn-primary inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold shrink-0 whitespace-nowrap active:scale-95"
        >
          <Plus className="w-4 h-4 shrink-0" />
          <span className="hidden sm:inline">Registrar Egreso</span>
          <span className="sm:hidden">Egreso</span>
        </button>
      </header>

      {/* 2. UNIFIED BRANCH + DATE FILTER STRIP */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div
          className="flex items-center gap-1.5 overflow-x-auto pb-0.5 -mx-3 px-3 sm:mx-0 sm:px-0 scrollbar-none"
          style={{ scrollSnapType: 'x proximity', WebkitOverflowScrolling: 'touch' }}
        >
          <button
            type="button"
            onClick={() => switchTenant('consolidated')}
            style={{ scrollSnapAlign: 'start' }}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs transition-all whitespace-nowrap shrink-0 border active:scale-95 ${
              branchScope === 'consolidated'
                ? 'bg-zinc-900 text-white border-zinc-900 dark:bg-zinc-100 dark:text-zinc-950 dark:border-zinc-100 font-semibold'
                : 'bg-erp-card text-erp-muted border-erp-border hover:text-erp-text font-medium'
            }`}
          >
            <Globe2 className="h-3.5 w-3.5 shrink-0" />
            <span>Todas ({tenants.length})</span>
          </button>

          {tenants.map((t) => {
            const active = branchScope === 'branch' && t.id === activeTenant.id;
            const shortName = t.name.replace('Gastro - ', '').replace('Local ', '');
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => switchTenant(t.id)}
                style={{ scrollSnapAlign: 'start' }}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs transition-all whitespace-nowrap shrink-0 border active:scale-95 ${
                  active
                    ? 'bg-zinc-900 text-white border-zinc-900 dark:bg-zinc-100 dark:text-zinc-950 dark:border-zinc-100 font-semibold'
                    : 'bg-erp-card text-erp-muted border-erp-border hover:text-erp-text font-medium'
                }`}
              >
                <Store className="h-3 w-3 shrink-0 opacity-75" />
                <span>{shortName}</span>
              </button>
            );
          })}
        </div>

        <div className="flex items-center gap-1 p-1 rounded-full bg-erp-card border border-erp-border overflow-x-auto max-w-full scrollbar-none">
          {[
            { id: todayIso, label: 'Hoy' },
            { id: yesterdayIso, label: 'Ayer' },
          ].map((opt) => {
            const active = selectedDate === opt.id;
            return (
              <button
                key={opt.id}
                type="button"
                onClick={() => setSelectedDate(opt.id)}
                className={`px-2.5 py-1 rounded-full text-xs transition-all whitespace-nowrap shrink-0 active:scale-95 ${
                  active
                    ? 'bg-zinc-900 text-white dark:bg-zinc-100 dark:text-zinc-950 font-semibold'
                    : 'text-erp-muted hover:text-erp-text font-medium'
                }`}
              >
                {opt.label}
              </button>
            );
          })}
          <M3DatePicker
            value={selectedDate}
            max={todayIso}
            variant="pill"
            displayFormat="short"
            active={selectedDate !== todayIso && selectedDate !== yesterdayIso}
            ariaLabel="Fecha de finanzas"
            title="Elegir una fecha específica"
            onChange={(val) => {
              if (val) setSelectedDate(val);
            }}
          />
        </div>
      </div>

      {/* Mobile KPI Summary Toggle */}
      <div className="flex sm:hidden">
        <button
          type="button"
          onClick={() => setShowKpis((v) => !v)}
          className="w-full min-h-[38px] px-3.5 py-2 rounded-xl bg-erp-card border border-erp-border text-xs font-medium text-erp-text inline-flex items-center justify-between gap-2 whitespace-nowrap"
        >
          <span className="tabular-nums truncate">
            Ingresos: <span className="font-semibold text-emerald-600 dark:text-emerald-400">S/ {summary.totalRevenue.toFixed(2)}</span>
            <span className="mx-1.5 text-erp-muted">·</span>
            Gaveta: <span className="font-semibold">S/ {summary.expectedCashInDrawer.toFixed(2)}</span>
          </span>
          {showKpis ? <ChevronUp className="w-3.5 h-3.5 text-erp-muted shrink-0" /> : <ChevronDown className="w-3.5 h-3.5 text-erp-muted shrink-0" />}
        </button>
      </div>

      {/* 3. BENTO KPI ROW */}
      <div className={`${showKpis ? 'grid' : 'hidden sm:grid'} grid-cols-1 sm:grid-cols-2 xl:grid-cols-12 gap-3.5 sm:gap-4`}>
        {/* Hero Revenue Card */}
        <div className="sm:col-span-2 xl:col-span-4 saas-card p-4 sm:p-5 flex flex-col justify-between gap-3">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-medium text-erp-muted">Ingresos netos · {selectedDateLabel}</span>
            <span className="w-7 h-7 rounded-lg bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 flex items-center justify-center shrink-0">
              <TrendingUp className="w-3.5 h-3.5" />
            </span>
          </div>
          <div>
            <p className="text-2xl sm:text-3xl font-bold tracking-tight text-erp-text tabular-nums">
              S/ {summary.totalRevenue.toLocaleString('es-PE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
            </p>
            <div className="mt-2.5 flex items-center gap-1.5 h-1.5 w-full rounded-full bg-erp-subcard overflow-hidden">
              {summary.totalRevenue > 0 && (
                <>
                  <div
                    className="h-full bg-emerald-500 rounded-l-full transition-[width] duration-300"
                    style={{ width: `${cashSharePct}%` }}
                  />
                  <div
                    className="h-full bg-violet-500 rounded-r-full transition-[width] duration-300"
                    style={{ width: `${digitalSharePct}%` }}
                  />
                </>
              )}
            </div>
            <div className="mt-2 flex flex-wrap items-center justify-between gap-x-3 gap-y-1 text-[11px] text-erp-muted tabular-nums">
              <span>Efec: <strong className="text-erp-text font-semibold">S/ {summary.cashRevenue.toFixed(2)}</strong></span>
              <span>Dig: <strong className="text-erp-text font-semibold">S/ {summary.digitalRevenue.toFixed(2)}</strong></span>
              <span className="text-[10px]">POS ({summary.posOrdersCount}) · Tienda ({summary.storeOrdersCount})</span>
            </div>
          </div>
        </div>

        {/* Egresos */}
        <div className="xl:col-span-3 saas-card p-4 sm:p-5 flex flex-col justify-between gap-3">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-medium text-erp-muted">Egresos totales</span>
            <span className="w-7 h-7 rounded-lg bg-rose-500/10 text-rose-600 dark:text-rose-400 flex items-center justify-center shrink-0">
              <ArrowDownRight className="w-3.5 h-3.5" />
            </span>
          </div>
          <div>
            <p className="text-2xl font-bold tracking-tight text-rose-600 dark:text-rose-400 tabular-nums">
              S/ {summary.totalOutflows.toLocaleString('es-PE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
            </p>
            <p className="mt-1.5 text-[11px] text-erp-muted tabular-nums">
              Combustible S/ {summary.fuelExpensesTotal.toFixed(2)} · Otros S/ {summary.otherExpensesTotal.toFixed(2)}
            </p>
          </div>
        </div>

        {/* Efectivo Esperado */}
        <div className="xl:col-span-3 saas-card p-4 sm:p-5 flex flex-col justify-between gap-3">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-medium text-erp-muted">Efectivo en gaveta</span>
            <span className="w-7 h-7 rounded-lg bg-amber-500/10 text-amber-600 dark:text-amber-400 flex items-center justify-center shrink-0">
              <Banknote className="w-3.5 h-3.5" />
            </span>
          </div>
          <div>
            <p className="text-2xl font-bold tracking-tight text-erp-text tabular-nums">
              S/ {summary.expectedCashInDrawer.toLocaleString('es-PE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
            </p>
            <p className="mt-1.5 text-[11px] text-erp-muted tabular-nums">
              Balance neto:{' '}
              <span className={summary.netBalance >= 0 ? 'text-emerald-600 dark:text-emerald-400 font-semibold' : 'text-rose-600 dark:text-rose-400 font-semibold'}>
                S/ {summary.netBalance.toFixed(2)}
              </span>
            </p>
          </div>
        </div>

        {/* Costo Delivery */}
        <div className="xl:col-span-2 saas-card p-4 sm:p-5 flex flex-col justify-between gap-3">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-medium text-erp-muted">Delivery</span>
            <span className="w-7 h-7 rounded-lg bg-sky-500/10 text-sky-600 dark:text-sky-400 flex items-center justify-center shrink-0">
              <Bike className="w-3.5 h-3.5" />
            </span>
          </div>
          <div>
            <p className="text-2xl font-bold tracking-tight text-erp-text tabular-nums">
              S/ {summary.costPerDelivery.toFixed(2)}
              <span className="text-[11px] font-normal text-erp-muted ml-1">/ envío</span>
            </p>
            <p className="mt-1.5 text-[11px] text-erp-muted tabular-nums">
              {summary.deliveredOrdersCount} entregas · Mg S/ {summary.netDeliveryMargin.toFixed(2)}
            </p>
          </div>
        </div>
      </div>

      {/* 4. SEGMENTED PILL TABS (cohesive neutral active style) */}
      <div className="flex items-center gap-1 p-1 rounded-2xl bg-erp-subcard border border-erp-border overflow-x-auto max-w-full w-fit scrollbar-none">
        {[
          { id: 'cuadre' as const, label: 'Cuadre & Cierre', icon: CheckCircle2 },
          { id: 'egresos' as const, label: `Egresos (${unifiedDayOutflows.length})`, icon: Receipt },
          { id: 'facturacion' as const, label: 'Facturación SUNAT', icon: FileCheck2 },
          { id: 'cierres' as const, label: `Historial (${filteredClosings.length})`, icon: Lock },
        ].map((tab) => {
          const Icon = tab.icon;
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs transition-all whitespace-nowrap shrink-0 active:scale-95 ${
                active
                  ? 'bg-erp-card text-erp-text font-semibold shadow-sm border border-erp-border'
                  : 'text-erp-muted hover:text-erp-text font-medium border border-transparent'
              }`}
            >
              <Icon className="w-3.5 h-3.5 shrink-0" />
              {tab.label}
            </button>
          );
        })}
      </div>

      {/* Tab 1: Cuadre & Cierre */}
      {activeTab === 'cuadre' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 sm:gap-5 items-start">
          {/* Left Column */}
          <div className="lg:col-span-8 space-y-4">
            {/* Driver Settlement Card */}
            <div className="saas-card overflow-hidden">
              <div className="px-5 py-4 border-b border-erp-border flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <div className="w-8 h-8 rounded-xl bg-amber-500/10 text-amber-600 dark:text-amber-400 flex items-center justify-center shrink-0">
                    <Bike className="w-4 h-4" />
                  </div>
                  <div>
                    <h2 className="text-sm font-semibold text-erp-text">
                      Cuadre por Motorizado
                    </h2>
                    <p className="text-[11px] text-erp-muted">
                      Efectivo cobrado − Gasolina de ruta · {selectedDateLabel}
                    </p>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => openCreateModalWithKind('combustible')}
                  className="saas-btn-secondary inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold whitespace-nowrap shrink-0"
                >
                  <Fuel className="w-3.5 h-3.5 text-amber-500" />
                  <span>Vale de gasolina</span>
                </button>
              </div>

              {summary.driverRows.length === 0 ? (
                <div className="px-5 py-10 flex flex-col items-center justify-center text-center gap-2.5">
                  <div className="w-11 h-11 rounded-2xl bg-erp-subcard border border-erp-border flex items-center justify-center text-erp-muted">
                    <Bike className="w-5 h-5" />
                  </div>
                  <div className="space-y-0.5">
                    <p className="text-xs font-semibold text-erp-text">
                      Sin liquidaciones pendientes para {selectedDateLabel.toLowerCase()}
                    </p>
                    <p className="text-[11px] text-erp-muted max-w-sm">
                      Cuando los motorizados completen entregas o registres vales de combustible, el cuadre aparecerá aquí automáticamente.
                    </p>
                  </div>
                </div>
              ) : (
                <div className="erp-table-wrapper overflow-x-auto px-5 pb-3">
                  <table className="erp-stack-table w-full text-left text-xs">
                    <thead>
                      <tr className="border-b border-erp-border text-erp-muted">
                        <th className="py-3 pr-3 font-medium">Motorizado</th>
                        <th className="py-3 px-3 font-medium text-right">Entregas</th>
                        <th className="py-3 px-3 font-medium text-right">Efectivo</th>
                        <th className="py-3 px-3 font-medium text-right">Gasolina</th>
                        <th className="py-3 px-3 font-medium text-right">Costo/Envío</th>
                        <th className="py-3 pl-3 font-medium text-right">Neto a Rendir</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-erp-border/70">
                      {summary.driverRows.map((row) => (
                        <tr key={row.driverId} className="text-erp-text erp-row-hover">
                          <th scope="row" className="py-3 px-3 sm:pl-0 font-semibold text-left">
                            <span className="inline-flex items-center gap-2">
                              <span className="w-6 h-6 rounded-full bg-erp-subcard border border-erp-border text-[10px] font-bold flex items-center justify-center shrink-0">
                                {row.driverName.charAt(0).toUpperCase()}
                              </span>
                              <span>{row.driverName}</span>
                            </span>
                          </th>
                          <td data-label="Entregas" className="py-3 px-3 text-right tabular-nums">{row.deliveredCount}</td>
                          <td data-label="Efectivo" className="py-3 px-3 text-right tabular-nums">S/ {row.cashCollected.toFixed(2)}</td>
                          <td data-label="Gasolina" className="py-3 px-3 text-right tabular-nums text-rose-600 dark:text-rose-400">
                            − S/ {row.fuelTotal.toFixed(2)}
                          </td>
                          <td data-label="Costo/Envío" className="py-3 px-3 text-right tabular-nums text-erp-muted">S/ {row.costPerDelivery.toFixed(2)}</td>
                          <td data-label="Neto a Rendir" className="py-3 px-3 sm:pr-0 text-right font-bold tabular-nums text-emerald-600 dark:text-emerald-400">
                            S/ {row.netCashToSettle.toFixed(2)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>

            {/* Composición de ingresos por método */}
            <div className="saas-card p-5 space-y-3.5">
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-sm font-semibold text-erp-text flex items-center gap-2">
                  <Wallet className="w-4 h-4 text-erp-muted" />
                  <span>Distribución por método de pago</span>
                </h2>
                <span className="text-[11px] font-mono text-erp-muted tabular-nums">
                  {selectedDate}
                </span>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                {[
                  { label: 'Efectivo', amount: summary.cashRevenue, color: '#10b981' },
                  { label: 'Yape / Plin', amount: summary.yapePlinRevenue, color: '#8b5cf6' },
                  { label: 'Tarjeta', amount: summary.cardRevenue, color: '#3b82f6' },
                  { label: 'Otros / Transf.', amount: otherDigitalRevenue, color: '#64748b' },
                ].map((m) => {
                  const pct = summary.totalRevenue > 0 ? Math.round((m.amount / summary.totalRevenue) * 100) : 0;
                  return (
                    <div
                      key={m.label}
                      className="p-3 rounded-xl bg-erp-subcard/70 border border-erp-border space-y-1.5"
                    >
                      <div className="flex items-center justify-between gap-1">
                        <span className="inline-flex items-center gap-1.5 text-[11px] text-erp-muted font-medium truncate">
                          <span className="w-2 h-2 rounded-full shrink-0" style={{ backgroundColor: m.color }} />
                          <span className="truncate">{m.label}</span>
                        </span>
                        <span className="text-[10px] font-mono text-erp-muted tabular-nums">{pct}%</span>
                      </div>
                      <p className="text-sm font-bold text-erp-text tabular-nums">
                        S/ {m.amount.toFixed(2)}
                      </p>
                      <div className="h-1 w-full rounded-full bg-erp-border overflow-hidden">
                        <div
                          className="h-full rounded-full transition-[width] duration-300"
                          style={{ width: `${pct}%`, backgroundColor: m.color }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>

          {/* Right Column: Polished Cash Closing Ticket */}
          <div className="lg:col-span-4 saas-card overflow-hidden flex flex-col">
            <div className="px-5 py-4 border-b border-erp-border bg-erp-subcard/50 flex items-center justify-between gap-2">
              <h2 className="text-sm font-semibold text-erp-text flex items-center gap-2">
                <Lock className="w-4 h-4 text-emerald-500" />
                <span>Cierre de Caja</span>
              </h2>
              <span className="text-[10px] font-mono px-2 py-0.5 rounded-full bg-erp-card border border-erp-border text-erp-muted tabular-nums">
                {selectedDate}
              </span>
            </div>

            <div className="p-5 space-y-4">
              {/* Ingresos */}
              <div className="space-y-2 text-xs">
                <p className="text-[10px] font-semibold uppercase tracking-wider text-erp-muted">
                  Entradas
                </p>
                <div className="flex justify-between text-erp-text">
                  <span className="text-erp-muted">Ventas en Efectivo</span>
                  <span className="font-semibold tabular-nums">S/ {summary.cashRevenue.toFixed(2)}</span>
                </div>
                <div className="flex justify-between text-erp-text">
                  <span className="text-erp-muted">Ventas Yape / Plin</span>
                  <span className="font-semibold tabular-nums">S/ {summary.yapePlinRevenue.toFixed(2)}</span>
                </div>
                <div className="flex justify-between text-erp-text">
                  <span className="text-erp-muted">Ventas Tarjeta</span>
                  <span className="font-semibold tabular-nums">S/ {summary.cardRevenue.toFixed(2)}</span>
                </div>
              </div>

              {/* Salidas */}
              <div className="space-y-2 text-xs pt-3 border-t border-dashed border-erp-border">
                <p className="text-[10px] font-semibold uppercase tracking-wider text-erp-muted">
                  Salidas de caja
                </p>
                <div className="flex justify-between text-rose-600 dark:text-rose-400">
                  <span>Gasolina (Caja Chica)</span>
                  <span className="font-semibold tabular-nums">− S/ {summary.fuelFromPettyCash.toFixed(2)}</span>
                </div>
                <div className="flex justify-between text-rose-600 dark:text-rose-400">
                  <span>Gasolina (Efectivo Ruta)</span>
                  <span className="font-semibold tabular-nums">− S/ {summary.fuelFromRouteCash.toFixed(2)}</span>
                </div>
                <div className="flex justify-between text-rose-600 dark:text-rose-400">
                  <span>Otros Egresos Caja Chica</span>
                  <span className="font-semibold tabular-nums">− S/ {summary.otherExpensesFromCash.toFixed(2)}</span>
                </div>
              </div>

              {/* Total Box */}
              <div className="p-3.5 rounded-2xl bg-erp-subcard border border-erp-border flex items-center justify-between gap-2">
                <div>
                  <span className="text-[11px] font-medium text-erp-muted block">Efectivo esperado</span>
                  <span className="text-[10px] text-erp-muted">En gaveta física</span>
                </div>
                <span className="text-xl font-bold text-erp-text tabular-nums">
                  S/ {summary.expectedCashInDrawer.toFixed(2)}
                </span>
              </div>

              {scopeTenantId === 'consolidated' && (
                <div className="px-3 py-2 rounded-xl bg-amber-500/10 border border-amber-500/20 text-[11px] text-amber-700 dark:text-amber-300 flex items-start gap-2">
                  <AlertCircle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                  <span>Selecciona una sucursal arriba para registrar el cierre diario.</span>
                </div>
              )}

              <button
                type="button"
                onClick={handleCloseDailyCash}
                className="saas-btn-primary w-full py-2.5 px-4 text-xs font-semibold whitespace-nowrap shrink-0 active:scale-[0.99]"
              >
                Cerrar Caja del Día
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Tab 2: Egresos y Combustible */}
      {activeTab === 'egresos' && (
        <div className="rounded-3xl bg-white dark:bg-zinc-900 border border-zinc-200/75 dark:border-zinc-800 shadow-xs p-5 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <h2 className="text-sm font-bold text-zinc-950 dark:text-white">
              Detalle de Egresos y Combustible ({selectedDate})
            </h2>
            <M3Select
              ariaLabel="Filtrar egresos por categoría"
              title="Categoría de egreso"
              value={categoryFilter}
              onChange={(next) => setCategoryFilter(next as 'all' | 'combustible' | ExpenseCategory)}
              options={[
                { value: 'all', label: 'Todas las categorías' },
                { value: 'combustible', label: 'Combustible Motorizado', dotClass: 'bg-amber-500' },
                ...Object.entries(EXPENSE_CATEGORY_LABELS).map(([k, label]) => ({
                  value: k,
                  label,
                })),
              ]}
              triggerClassName="h-10 px-4 rounded-full bg-zinc-100/90 dark:bg-zinc-800/80 border border-zinc-200/70 dark:border-zinc-700/70 text-xs font-semibold text-zinc-800 dark:text-zinc-100 hover:border-brand-500/40"
            />
          </div>

          {unifiedDayOutflows.length === 0 ? (
            <div className="py-10 text-center text-xs text-zinc-500 dark:text-zinc-400">
              No hay egresos registrados para los filtros seleccionados.
            </div>
          ) : (
            <div className="erp-table-wrapper overflow-x-auto">
              <table className="erp-stack-table w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-zinc-200 dark:border-zinc-800 text-zinc-500 dark:text-zinc-400">
                    <th className="py-2.5 pr-3 font-semibold">Hora</th>
                    <th className="py-2.5 px-3 font-semibold">Sucursal</th>
                    <th className="py-2.5 px-3 font-semibold">Categoría</th>
                    <th className="py-2.5 px-3 font-semibold">Origen</th>
                    <th className="py-2.5 px-3 font-semibold">Detalle</th>
                    <th className="py-2.5 px-3 font-semibold text-right">Monto</th>
                    <th className="py-2.5 pl-3 text-right">Acción</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-erp-border/80">
                  {unifiedDayOutflows.map((item) => (
                    <tr key={item.id} className="text-zinc-800 dark:text-zinc-200">
                      <th scope="row" className="py-2.5 px-3 sm:pl-0 font-mono text-[11px] text-zinc-500 text-left">
                        {new Date(item.createdAt).toLocaleTimeString('es-PE', { hour: '2-digit', minute: '2-digit' })}
                      </th>
                      <td data-label="Sucursal" className="py-2.5 px-3 font-semibold">{branchNameById(item.tenantId)}</td>
                      <td data-label="Categoría" className="py-2.5 px-3">
                        <span
                          className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-bold ${
                            item.kind === 'combustible'
                              ? 'bg-amber-500/15 text-amber-700 dark:text-amber-300'
                              : 'bg-zinc-100 dark:bg-zinc-800 text-zinc-700 dark:text-zinc-300'
                          }`}
                        >
                          {item.kind === 'combustible' && <Fuel className="w-3 h-3" />}
                          {item.categoryLabel}
                        </span>
                      </td>
                      <td data-label="Origen" className="py-2.5 px-3 text-zinc-500 dark:text-zinc-400">{item.sourceLabel}</td>
                      <td data-label="Detalle" className="py-2.5 px-3">{item.description}</td>
                      <td data-label="Monto" className="py-2.5 px-3 text-right font-bold tabular-nums text-rose-600 dark:text-rose-400">
                        S/ {item.amount.toFixed(2)}
                      </td>
                      <td data-label="Acción" className="py-2.5 px-3 sm:pr-0 text-right">
                        {item.canDelete ? (
                          <button
                            type="button"
                            onClick={() => handleDeleteExpense(item.id, item.description, item.amount)}
                            className="p-2 rounded-lg text-zinc-400 hover:text-rose-500 hover:bg-rose-500/10 transition-colors"
                            title="Eliminar egreso"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        ) : (
                          <span className="text-[10px] text-zinc-400">Auto</span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* Tab 3: Historial de Cierres */}
      {activeTab === 'cierres' && (
        <div className="saas-card p-5 space-y-4">
          <h2 className="text-sm font-bold text-zinc-950 dark:text-white">
            Historial de Cierres Diarios
          </h2>
          {filteredClosings.length === 0 ? (
            <div className="py-10 text-center text-xs text-zinc-500 dark:text-zinc-400">
              Aún no hay cierres de caja registrados.
            </div>
          ) : (
            <div className="erp-table-wrapper overflow-x-auto">
              <table className="erp-stack-table w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-zinc-200 dark:border-zinc-800 text-zinc-500 dark:text-zinc-400">
                    <th className="py-2.5 pr-3 font-semibold">Fecha</th>
                    <th className="py-2.5 px-3 font-semibold">Sucursal</th>
                    <th className="py-2.5 px-3 font-semibold text-right">Ingresos</th>
                    <th className="py-2.5 px-3 font-semibold text-right">Combustible</th>
                    <th className="py-2.5 px-3 font-semibold text-right">Otros Egresos</th>
                    <th className="py-2.5 px-3 font-semibold text-right">Gaveta</th>
                    <th className="py-2.5 px-3 font-semibold text-right">Balance</th>
                    <th className="py-2.5 pl-3 font-semibold">Cerrado por</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-erp-border/80">
                  {filteredClosings.map((c) => (
                    <tr key={c.id} className="text-zinc-800 dark:text-zinc-200">
                      <th scope="row" className="py-2.5 px-3 sm:pl-0 font-bold text-left">{c.date}</th>
                      <td data-label="Sucursal" className="py-2.5 px-3">{c.tenantName}</td>
                      <td data-label="Ingresos" className="py-2.5 px-3 text-right tabular-nums">S/ {c.totalRevenue.toFixed(2)}</td>
                      <td data-label="Combustible" className="py-2.5 px-3 text-right tabular-nums text-amber-600 dark:text-amber-400">
                        S/ {c.fuelExpensesTotal.toFixed(2)}
                      </td>
                      <td data-label="Otros Egresos" className="py-2.5 px-3 text-right tabular-nums text-rose-600 dark:text-rose-400">
                        S/ {c.otherExpensesTotal.toFixed(2)}
                      </td>
                      <td data-label="Gaveta" className="py-2.5 px-3 text-right font-bold tabular-nums">S/ {c.expectedCashInDrawer.toFixed(2)}</td>
                      <td data-label="Balance" className="py-2.5 px-3 text-right font-black tabular-nums text-emerald-600 dark:text-emerald-400">
                        S/ {c.netBalance.toFixed(2)}
                      </td>
                      <td data-label="Cerrado por" className="py-2.5 px-3 sm:pr-0 text-zinc-500 dark:text-zinc-400">{c.closedBy}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* Tab 4: Facturación Electrónica SUNAT */}
      {activeTab === 'facturacion' && (
        <Suspense
          fallback={
            <div className="saas-card p-10 text-center text-xs text-erp-muted">
              Cargando módulo de Facturación SUNAT...
            </div>
          }
        >
          <BillingModuleView />
        </Suspense>
      )}

      {/* Modal Nuevo Egreso / Combustible */}
      {isModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm">
          <div className="w-full max-w-lg rounded-2xl bg-erp-card border border-erp-border shadow-2xl p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-black text-zinc-950 dark:text-white">
                Registrar Egreso o Combustible
              </h3>
              <button
                type="button"
                onClick={() => setIsModalOpen(false)}
                className="p-1.5 rounded-lg text-zinc-400 hover:text-zinc-700 dark:hover:text-zinc-200"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-2 gap-2 p-1 rounded-xl bg-zinc-100 dark:bg-zinc-800">
              <button
                type="button"
                onClick={() => setExpenseKind('operativo')}
                className={`py-2 rounded-lg text-xs font-bold transition-colors whitespace-nowrap shrink-0 ${
                  expenseKind === 'operativo'
                    ? 'bg-white dark:bg-zinc-900 text-zinc-950 dark:text-white shadow-sm'
                    : 'text-zinc-500 dark:text-zinc-400'
                }`}
              >
                Egreso / Caja Chica
              </button>
              <button
                type="button"
                onClick={() => setExpenseKind('combustible')}
                className={`py-2 rounded-lg text-xs font-bold transition-colors whitespace-nowrap shrink-0 ${
                  expenseKind === 'combustible'
                    ? 'bg-white dark:bg-zinc-900 text-zinc-950 dark:text-white shadow-sm'
                    : 'text-zinc-500 dark:text-zinc-400'
                }`}
              >
                Gasolina Motorizado
              </button>
            </div>

            <form onSubmit={handleSaveExpense} className="space-y-3">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-bold text-zinc-500 dark:text-zinc-400 mb-1.5">
                    Sucursal
                  </label>
                  <M3Select
                    variant="field"
                    fullWidth
                    ariaLabel="Sucursal"
                    title="Sucursal"
                    value={formTenantId}
                    onChange={(next) => setFormTenantId(next)}
                    options={tenants.map((t) => ({
                      value: t.id,
                      label: t.name.replace('Gastro - ', ''),
                    }))}
                    triggerClassName="h-11 px-4 rounded-2xl bg-zinc-100/90 dark:bg-zinc-950 border border-transparent hover:border-brand-500/40 text-xs font-semibold text-zinc-900 dark:text-white"
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-bold text-zinc-500 dark:text-zinc-400 mb-1.5">
                    Monto (S/)
                  </label>
                  <input
                    type="number"
                    step="0.10"
                    min="0.10"
                    required
                    placeholder="30.00"
                    value={formAmount}
                    onChange={(e) => setFormAmount(e.target.value)}
                    className="w-full h-11 px-4 rounded-2xl bg-zinc-100/90 dark:bg-zinc-950 border border-transparent focus:border-brand-500/60 focus:bg-white dark:focus:bg-zinc-900 focus:ring-2 focus:ring-brand-500/15 text-xs font-semibold text-zinc-900 dark:text-white focus:outline-none transition-all"
                  />
                </div>
              </div>

              {expenseKind === 'operativo' ? (
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-[11px] font-bold text-zinc-500 dark:text-zinc-400 mb-1.5">
                      Categoría
                    </label>
                    <M3Select
                      variant="field"
                      fullWidth
                      ariaLabel="Categoría"
                      title="Categoría"
                      value={formCategory}
                      onChange={(next) => setFormCategory(next as ExpenseCategory)}
                      options={Object.entries(EXPENSE_CATEGORY_LABELS).map(([k, label]) => ({
                        value: k,
                        label,
                      }))}
                      triggerClassName="h-11 px-4 rounded-2xl bg-zinc-100/90 dark:bg-zinc-950 border border-transparent hover:border-brand-500/40 text-xs font-semibold text-zinc-900 dark:text-white"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-bold text-zinc-500 dark:text-zinc-400 mb-1.5">
                      Fuente de Pago
                    </label>
                    <M3Select
                      variant="field"
                      fullWidth
                      ariaLabel="Fuente de Pago"
                      title="Fuente de Pago"
                      value={formSource}
                      onChange={(next) => setFormSource(next as ExpensePaymentSource)}
                      options={Object.entries(EXPENSE_SOURCE_LABELS).map(([k, label]) => ({
                        value: k,
                        label,
                      }))}
                      triggerClassName="h-11 px-4 rounded-2xl bg-zinc-100/90 dark:bg-zinc-950 border border-transparent hover:border-brand-500/40 text-xs font-semibold text-zinc-900 dark:text-white"
                    />
                  </div>
                </div>
              ) : (
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-[11px] font-bold text-zinc-500 dark:text-zinc-400 mb-1.5">
                      Motorizado
                    </label>
                    <M3Select
                      variant="field"
                      fullWidth
                      ariaLabel="Motorizado"
                      title="Motorizado"
                      value={formDriverId}
                      onChange={(next) => setFormDriverId(next)}
                      options={
                        driverProfiles.length > 0
                          ? driverProfiles.map((p) => ({ value: p.userId, label: p.fullName }))
                          : [{ value: currentUser.id, label: currentUser.name }]
                      }
                      triggerClassName="h-11 px-4 rounded-2xl bg-zinc-100/90 dark:bg-zinc-950 border border-transparent hover:border-brand-500/40 text-xs font-semibold text-zinc-900 dark:text-white"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-bold text-zinc-500 dark:text-zinc-400 mb-1.5">
                      Origen del Dinero
                    </label>
                    <M3Select
                      variant="field"
                      fullWidth
                      ariaLabel="Origen del Dinero"
                      title="Origen del Dinero"
                      value={formFuelSource}
                      onChange={(next) => setFormFuelSource(next as FuelExpenseSource)}
                      options={[
                        { value: 'caja_chica', label: 'Caja Chica (Efectivo)' },
                        { value: 'efectivo_ruta', label: 'Efectivo de Ruta' },
                      ]}
                      triggerClassName="h-11 px-4 rounded-2xl bg-zinc-100/90 dark:bg-zinc-950 border border-transparent hover:border-brand-500/40 text-xs font-semibold text-zinc-900 dark:text-white"
                    />
                  </div>
                </div>
              )}

              <div>
                <label className="block text-[11px] font-bold text-zinc-500 dark:text-zinc-400 mb-1">
                  Descripción / Nota
                </label>
                <input
                  type="text"
                  placeholder={expenseKind === 'combustible' ? 'Ej. Tanqueo grifo Primax' : 'Ej. Compra de gas / servilletas'}
                  value={formDescription}
                  onChange={(e) => setFormDescription(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-950 text-xs text-zinc-900 dark:text-white"
                />
              </div>

              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setIsModalOpen(false)}
                  className="saas-btn-secondary px-4 py-2 text-xs font-semibold whitespace-nowrap shrink-0"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  className="saas-btn-primary px-4 py-2 text-xs font-semibold whitespace-nowrap shrink-0"
                >
                  Guardar Registro
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
