import React, { useEffect, useMemo, useState } from 'react';
import { fetchWebviewMetrics, WebviewMetricsReport } from '../../utils/webviewMetrics';
import { useSettings } from '../../context/SettingsContext';
import { useOrderCatalog } from '../../context/OrderCatalogContext';
import { useInventory } from '../../context/InventoryContext';
import { useRBAC } from '../../context/RBACContext';
import { TabId } from '../../types/settings';
import { StatusDot, StatusTone } from '../common/DesignPrimitives';
import {
  PeriodFilterBar,
  PeriodPreset,
  addLocalDays,
  computePeriodRange,
  formatOrderAgeEs,
  formatShortDateEs,
  isInLocalDateRange,
  isSameLocalDay,
  startOfLocalDay,
  toLocalDateInputValue,
} from '../common/PeriodFilterBar';
import {
  Pizza,
  Clock,
  AlertTriangle,
  Flame,
  ArrowUpRight,
  Store,
  SlidersHorizontal,
  ChevronRight,
  Bell,
  ShieldCheck,
  Bot,
  Palette,
  Globe2,
  PackagePlus,
  BarChart3,
  Wallet,
  Trophy,
} from 'lucide-react';
import type { MainModuleId } from '../MainLayout';

interface DashboardViewProps {
  onNavigateToSettings: (tab?: TabId) => void;
  onNavigateToModule?: (module: MainModuleId) => void;
}

function getGreetingByHour(hour: number): string {
  if (hour < 12) return 'Buenos días';
  if (hour < 19) return 'Buenas tardes';
  return 'Buenas noches';
}

const HOUR_SLOTS = [12, 13, 14, 15, 16, 17, 18, 19, 20, 21];

function formatDayChipEs(d: Date, compact: boolean): string {
  if (compact) return `${d.getDate()}/${d.getMonth() + 1}`;
  const weekday = d
    .toLocaleDateString('es-PE', { weekday: 'short' })
    .replace('.', '');
  const cap = weekday.charAt(0).toUpperCase() + weekday.slice(1);
  return `${cap} ${d.getDate()}`;
}

const PAYMENT_METHOD_META: Record<string, { label: string; color: string }> = {
  yape_plin: { label: 'Yape / Plin', color: '#8b5cf6' },
  efectivo: { label: 'Efectivo', color: '#10b981' },
  tarjeta: { label: 'Tarjeta', color: '#3b82f6' },
  transferencia: { label: 'Transferencia', color: '#06b6d4' },
  culqi: { label: 'Culqi', color: '#f59e0b' },
  mercadopago: { label: 'Mercado Pago', color: '#0ea5e9' },
  flow: { label: 'Flow', color: '#6366f1' },
};

export const DashboardView: React.FC<DashboardViewProps> = ({
  onNavigateToSettings,
  onNavigateToModule,
}) => {
  const {
    customization,
    activeTenant,
    tenants,
    branchScope,
    currentBranchProfile,
    switchTenant,
    setActiveTab,
    users,
  } = useSettings();
  const { currentUser } = useRBAC();
  const { orders } = useOrderCatalog();
  const { items: inventoryItems, recipes, getItemStock, getItemAvgCost } = useInventory();

  const [orderQuickFilter, setOrderQuickFilter] = useState<'all' | 'kitchen' | 'route'>('all');
  const [ordersFeedScope, setOrdersFeedScope] = useState<'latest' | 'period'>('latest');
  const [hoveredBarIdx, setHoveredBarIdx] = useState<number | null>(null);
  const [webviewReport, setWebviewReport] = useState<WebviewMetricsReport | null>(null);
  const [period, setPeriod] = useState<PeriodPreset>('today');
  const [nowMs] = useState(() => Date.now());
  const todayDate = useMemo(() => startOfLocalDay(new Date(nowMs)), [nowMs]);
  const [customDateStr, setCustomDateStr] = useState<string>(() => toLocalDateInputValue(new Date(nowMs)));

  const periodRange = useMemo(
    () => computePeriodRange(period, todayDate, customDateStr),
    [period, todayDate, customDateStr]
  );

  useEffect(() => {
    let cancelled = false;
    const targetBranch = branchScope === 'consolidated' ? 'all' : activeTenant.id;
    void fetchWebviewMetrics(periodRange.fetchDays, targetBranch).then((rep) => {
      if (!cancelled) setWebviewReport(rep);
    });
    return () => {
      cancelled = true;
    };
  }, [branchScope, activeTenant.id, periodRange.fetchDays]);

  const webviewPeriodSummary = useMemo(() => {
    if (!webviewReport) return null;
    if (period === 'today' || period === '7d' || period === '30d') {
      return {
        uniqueVisitors: webviewReport.summary.uniqueVisitors,
        totalViews: webviewReport.summary.totalViews,
        conversionRate: webviewReport.summary.conversionRate,
        ordersCompleted: webviewReport.summary.ordersCompleted,
      };
    }
    // Exact single past day lookup inside daily series
    const dayPoint = webviewReport.daily.find((d) => d.date === periodRange.dateKey);
    const views = dayPoint?.views || 0;
    const uniqueVisitors = dayPoint?.uniqueVisitors || 0;
    const ordersCompleted = dayPoint?.orders || 0;
    const conversionRate =
      uniqueVisitors > 0 ? Math.round((ordersCompleted / uniqueVisitors) * 1000) / 10 : 0;
    return { uniqueVisitors, totalViews: views, conversionRate, ordersCompleted };
  }, [webviewReport, period, periodRange.dateKey]);

  const jumpToTab = (tab: TabId) => {
    setActiveTab(tab);
    onNavigateToSettings(tab);
  };

  const scopedOrders = useMemo(() => {
    return orders.filter((o) => {
      if (branchScope === 'consolidated') return true;
      return o.tenantId === activeTenant.id;
    });
  }, [orders, branchScope, activeTenant.id]);

  const validOrders = useMemo(
    () => scopedOrders.filter((o) => o.status !== 'cancelado'),
    [scopedOrders]
  );

  // Pedidos reales del período seleccionado y del período anterior (sin sumar cifras simuladas)
  const periodOrders = useMemo(
    () => validOrders.filter((o) => isInLocalDateRange(o.createdAt, periodRange.start, periodRange.end)),
    [validOrders, periodRange.start, periodRange.end]
  );

  const prevPeriodSales = useMemo(
    () =>
      validOrders
        .filter((o) => isInLocalDateRange(o.createdAt, periodRange.prevStart, periodRange.prevEnd))
        .reduce((acc, o) => acc + (Number(o.total) || 0), 0),
    [validOrders, periodRange.prevStart, periodRange.prevEnd]
  );

  const totalSalesPeriod = useMemo(
    () => periodOrders.reduce((acc, o) => acc + (Number(o.total) || 0), 0),
    [periodOrders]
  );

  const paidTotalPeriod = useMemo(
    () =>
      periodOrders
        .filter((o) => o.paymentStatus === 'pagado' || o.status === 'entregado')
        .reduce((acc, o) => acc + (Number(o.total) || 0), 0),
    [periodOrders]
  );

  const pendingOrdersSales = Math.max(0, totalSalesPeriod - paidTotalPeriod);

  const totalUnitsPeriod = useMemo(
    () =>
      periodOrders.reduce(
        (acc, o) => acc + (o.items || []).reduce((iAcc, item) => iAcc + (Number(item.quantity) || 0), 0),
        0
      ),
    [periodOrders]
  );

  const avgTicket = periodOrders.length > 0 ? totalSalesPeriod / periodOrders.length : 0;

  const salesGrowthLabel = useMemo(() => {
    if (prevPeriodSales <= 0) {
      return periodOrders.length > 0
        ? `${periodOrders.length} ped. ${periodRange.titleSuffix}`
        : `Sin pedidos ${periodRange.titleSuffix}`;
    }
    const pct = Math.round(((totalSalesPeriod - prevPeriodSales) / prevPeriodSales) * 100);
    return `${pct >= 0 ? '+' : ''}${pct}% ${periodRange.comparisonLabel}`;
  }, [totalSalesPeriod, prevPeriodSales, periodOrders.length, periodRange.titleSuffix, periodRange.comparisonLabel]);

  const branchDailyGoal = 6500;
  const branchPeriodGoal = branchDailyGoal * periodRange.daysCount;
  const dailyGoalSoles =
    branchScope === 'consolidated' ? Math.max(12000, tenants.length * branchDailyGoal) : branchDailyGoal;
  const periodGoalSoles = dailyGoalSoles * periodRange.daysCount;
  const goalProgressPct =
    periodGoalSoles > 0 ? Math.min(199, Math.round((totalSalesPeriod / periodGoalSoles) * 100)) : 0;

  // Barras reales: por hora si es un solo día, por día si es 7d / 30d
  const salesBars = useMemo(() => {
    if (periodRange.isSingleDay) {
      const hourlyTotals = new Array<number>(HOUR_SLOTS.length).fill(0);
      for (const o of periodOrders) {
        const h = new Date(o.createdAt).getHours();
        const clampedHour = Math.max(HOUR_SLOTS[0], Math.min(HOUR_SLOTS[HOUR_SLOTS.length - 1], h));
        const idx = HOUR_SLOTS.indexOf(clampedHour);
        if (idx >= 0) {
          hourlyTotals[idx] += Number(o.total) || 0;
        }
      }
      const maxVal = Math.max(...hourlyTotals, 0);
      return HOUR_SLOTS.map((hour, idx) => {
        const amountSoles = Math.round(hourlyTotals[idx] * 100) / 100;
        const heightPct =
          maxVal > 0
            ? amountSoles > 0
              ? Math.max(14, Math.min(100, Math.round((amountSoles / maxVal) * 94)))
              : 6
            : 6;
        return {
          id: idx,
          label: `${hour}h`,
          shortLabel: `${hour}h`,
          showAxisLabel: true,
          amountSoles,
          heightPct,
          isPeak: hour >= 19, // 19h, 20h, 21h
        };
      });
    }

    // Rango multi-día (7d o 30d)
    const count = periodRange.daysCount;
    const days: Date[] = [];
    for (let i = 0; i < count; i++) {
      days.push(addLocalDays(periodRange.start, i));
    }
    const dailyTotals = days.map((day) => {
      let sum = 0;
      for (const o of periodOrders) {
        if (isSameLocalDay(o.createdAt, day)) {
          sum += Number(o.total) || 0;
        }
      }
      return sum;
    });
    const maxVal = Math.max(...dailyTotals, 0);
    const labelStep = count <= 7 ? 1 : 5;
    return days.map((day, idx) => {
      const amountSoles = Math.round(dailyTotals[idx] * 100) / 100;
      const heightPct =
        maxVal > 0
          ? amountSoles > 0
            ? Math.max(14, Math.min(100, Math.round((amountSoles / maxVal) * 94)))
            : 6
          : 6;
      const isPeak = maxVal > 0 && amountSoles === maxVal;
      const isEdge = idx === 0 || idx === count - 1;
      return {
        id: idx,
        label: formatShortDateEs(day),
        shortLabel: formatDayChipEs(day, count > 7),
        showAxisLabel: count <= 7 || isEdge || idx % labelStep === 0,
        amountSoles,
        heightPct,
        isPeak,
      };
    });
  }, [periodOrders, periodRange.isSingleDay, periodRange.daysCount, periodRange.start]);

  const greeting = getGreetingByHour(new Date(nowMs).getHours());
  const firstName = (currentUser?.name || 'Equipo').split(' ')[0];

  // Comandas reales del sistema (Últimas globales o filtradas por el período activo)
  const liveOrdersKdsStream = useMemo(() => {
    const sourceOrders = ordersFeedScope === 'period' ? periodOrders : validOrders;
    return [...sourceOrders]
      .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
      .slice(0, 12)
      .map((o) => {
        const tenant = tenants.find((t) => t.id === o.tenantId);
        const branchName = tenant ? tenant.name.replace('Gastro - ', '') : 'Principal';

        let statusStr = 'Preparación';
        if (o.status === 'en_horno' || o.status === 'en_cocina') statusStr = 'En horno';
        else if (o.status === 'listo') statusStr = 'Empaque';
        else if (o.status === 'en_ruta') statusStr = 'En ruta';
        else if (o.status === 'entregado') statusStr = 'Entregado';

        const itemsSummary = (o.items || []).map((i) => `${i.quantity}x ${i.productName}`).join(' · ');

        return {
          id: o.orderNumber.replace(/\D/g, '') || o.id.slice(-4),
          customer: o.customerName || (o.tableNumber ? `Mesa ${o.tableNumber}` : 'Mostrador'),
          branchName,
          items: itemsSummary || 'Sin detalle',
          totalSoles: Number(o.total) || 0,
          status: statusStr,
          timeAgo: formatOrderAgeEs(o.createdAt, nowMs),
        };
      });
  }, [ordersFeedScope, periodOrders, validOrders, tenants, nowMs]);

  // Desglose por método de pago del período
  const paymentBreakdown = useMemo(() => {
    const map = new Map<string, { method: string; label: string; color: string; total: number; count: number }>();
    for (const o of periodOrders) {
      const key = o.paymentMethod || 'efectivo';
      const meta = PAYMENT_METHOD_META[key] || { label: key, color: '#64748b' };
      const existing = map.get(key) || { method: key, label: meta.label, color: meta.color, total: 0, count: 0 };
      existing.total += Number(o.total) || 0;
      existing.count += 1;
      map.set(key, existing);
    }
    return Array.from(map.values()).sort((a, b) => b.total - a.total);
  }, [periodOrders]);

  // Costo unitario estimado por receta (base del producto) desde InventoryContext
  const productUnitCostMap = useMemo(() => {
    const map = new Map<string, number>();
    const targetTenantId = branchScope === 'branch' ? activeTenant.id : undefined;
    for (const r of recipes) {
      if (r.extraId || r.optionChoiceId) continue;
      if (map.has(r.productId)) continue;
      if (!r.lines || r.lines.length === 0) continue;
      const cost = r.lines.reduce((sum, line) => {
        const unitCost = getItemAvgCost(line.itemId, targetTenantId) || 0;
        return sum + unitCost * (Number(line.quantity) || 0);
      }, 0);
      if (cost > 0) {
        map.set(r.productId, cost);
      }
    }
    return map;
  }, [recipes, getItemAvgCost, branchScope, activeTenant.id]);

  // Top 5 productos más vendidos del período + margen estimado
  const topProductsPeriod = useMemo(() => {
    const map = new Map<
      string,
      { key: string; name: string; qty: number; revenue: number; costSum: number; hasCost: boolean }
    >();
    for (const o of periodOrders) {
      for (const item of o.items || []) {
        const qty = Number(item.quantity) || 0;
        if (qty <= 0) continue;
        const unitPrice = Number(item.unitPrice) || 0;
        const lineRevenue = Number(item.totalPrice) || unitPrice * qty;
        const key = item.productId || item.productName;
        const existing = map.get(key) || {
          key,
          name: item.productName || 'Producto',
          qty: 0,
          revenue: 0,
          costSum: 0,
          hasCost: false,
        };
        existing.qty += qty;
        existing.revenue += lineRevenue;
        const unitCost = item.productId ? productUnitCostMap.get(item.productId) : undefined;
        if (unitCost !== undefined) {
          existing.costSum += unitCost * qty;
          existing.hasCost = true;
        }
        map.set(key, existing);
      }
    }
    return Array.from(map.values())
      .sort((a, b) => b.revenue - a.revenue || b.qty - a.qty)
      .slice(0, 5)
      .map((p) => {
        const marginPct =
          p.hasCost && p.revenue > 0
            ? Math.round(((p.revenue - p.costSum) / p.revenue) * 100)
            : null;
        return { ...p, marginPct };
      });
  }, [periodOrders, productUnitCostMap]);

  const filteredLiveOrders = useMemo(() => {
    if (orderQuickFilter === 'all') return liveOrdersKdsStream.slice(0, 8);
    if (orderQuickFilter === 'kitchen') {
      return liveOrdersKdsStream
        .filter((o) => o.status === 'En horno' || o.status === 'Preparación' || o.status === 'Empaque')
        .slice(0, 8);
    }
    return liveOrdersKdsStream.filter((o) => o.status === 'En ruta').slice(0, 8);
  }, [liveOrdersKdsStream, orderQuickFilter]);

  const activeUsersInScope =
    branchScope === 'consolidated'
      ? users.filter((u) => u.status === 'active').length
      : users.filter(
          (u) =>
            u.status === 'active' &&
            (!u.branchIds ||
              u.branchIds.includes('all') ||
              u.branchIds.includes(activeTenant.id))
        ).length;

  // Tiempo promedio real en cocina/atención de pedidos del período
  const avgKitchenMinutes = useMemo(() => {
    const durations: number[] = [];
    for (const o of periodOrders) {
      const start = new Date(o.createdAt).getTime();
      const end = o.updatedAt ? new Date(o.updatedAt).getTime() : start;
      if (!Number.isNaN(start) && !Number.isNaN(end) && end > start) {
        const mins = Math.round((end - start) / 60000);
        if (mins >= 1 && mins <= 180) durations.push(mins);
      }
    }
    if (durations.length === 0) return null;
    return Math.round(durations.reduce((a, b) => a + b, 0) / durations.length);
  }, [periodOrders]);

  // Alertas reales de stock desde InventoryContext
  const lowStockInfo = useMemo(() => {
    const enabledItems = inventoryItems.filter((it) => it.enabled !== false);
    const lowItems: string[] = [];
    const targetTenants = branchScope === 'consolidated' ? tenants : [activeTenant];
    for (const it of enabledItems) {
      const isLow = targetTenants.some((t) => getItemStock(it.id, t.id) <= (it.minStock ?? 0));
      if (isLow) lowItems.push(it.name);
    }
    const count = lowItems.length;
    const summary =
      count === 0
        ? `${enabledItems.length} insumos con stock saludable`
        : `${count} bajo mínimo: ${lowItems.slice(0, 2).join(', ')}${count > 2 ? ` (+${count - 2})` : ''}`;
    return { count, summary, totalEnabled: enabledItems.length };
  }, [inventoryItems, branchScope, tenants, activeTenant, getItemStock]);

  const operationalHealthPct = useMemo(() => {
    const ovenScore = avgKitchenMinutes === null || avgKitchenMinutes <= 18 ? 100 : 78;
    const stockScore =
      lowStockInfo.totalEnabled === 0 || lowStockInfo.count === 0
        ? 100
        : Math.max(40, Math.round(((lowStockInfo.totalEnabled - lowStockInfo.count) / lowStockInfo.totalEnabled) * 100));
    return Math.round(ovenScore * 0.5 + stockScore * 0.5);
  }, [avgKitchenMinutes, lowStockInfo]);

  // Ventas reales del período por cada sucursal
  const branchSalesPeriodMap = useMemo(() => {
    const map = new Map<string, number>();
    for (const t of tenants) map.set(t.id, 0);
    for (const o of orders) {
      if (o.status === 'cancelado') continue;
      if (!isInLocalDateRange(o.createdAt, periodRange.start, periodRange.end)) continue;
      map.set(o.tenantId, (map.get(o.tenantId) || 0) + (Number(o.total) || 0));
    }
    return map;
  }, [orders, tenants, periodRange.start, periodRange.end]);

  const maxBranchSales = Math.max(1, ...Array.from(branchSalesPeriodMap.values()));

  const getOrderTone = (status: string): StatusTone => {
    switch (status) {
      case 'En horno':
      case 'Preparación':
        return 'warning';
      case 'Empaque':
      case 'En ruta':
        return 'info';
      default:
        return 'success';
    }
  };

  const quickShortcuts: Array<{
    id: TabId;
    label: string;
    desc: string;
    icon: React.ComponentType<{ className?: string }>;
  }> = [
    { id: 'appearance', label: 'Apariencia y Tema', desc: 'Contraste dual, fondos y escala', icon: Palette },
    { id: 'dialogs', label: 'Toasts y Modales', desc: 'Estilos de avisos y confirmaciones', icon: Bell },
    { id: 'roles', label: 'Matriz RBAC', desc: 'Permisos por rol y sucursal', icon: ShieldCheck },
    { id: 'connections', label: 'Gemini AI', desc: 'Asistente inteligente y catálogo', icon: Bot },
  ];

  const activeBranchShort =
    branchScope === 'consolidated'
      ? `Consolidado (${tenants.length} locales)`
      : activeTenant.name.replace('Gastro - ', '');

  return (
    <div className="w-full space-y-4 sm:space-y-6 animate-in fade-in duration-200">
      {/* 1. COMPACT GREETING HEADER */}
      <header className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-erp-text truncate">
            {greeting}, {firstName}
          </h1>
          <p className="mt-0.5 text-xs sm:text-sm text-erp-muted truncate">
            {branchScope === 'branch' && currentBranchProfile.address
              ? currentBranchProfile.address
              : `${activeBranchShort} · Resumen operativo en tiempo real`}
          </p>
        </div>

        <button
          type="button"
          onClick={() => jumpToTab('appearance')}
          className="saas-btn-secondary inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold shrink-0 active:scale-95"
          aria-label="Personalizar vista"
        >
          <SlidersHorizontal className="h-3.5 w-3.5" />
          <span className="hidden sm:inline">Personalizar vista</span>
        </button>
      </header>

      {/* 2. UNIFIED SINGLE-ROW HORIZONTAL BRANCH + PERIOD STRIP */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div
          className="flex items-center gap-1.5 overflow-x-auto pb-1 -mx-3 px-3 sm:mx-0 sm:px-0 scrollbar-none"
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

        {/* Selector de período reutilizable (Hoy / Ayer / 7d / 30d / Fecha) */}
        <PeriodFilterBar
          period={period}
          onPeriodChange={(next) => {
            setPeriod(next);
            setHoveredBarIdx(null);
          }}
          customDate={customDateStr}
          onCustomDateChange={(nextVal) => {
            setCustomDateStr(nextVal);
            setHoveredBarIdx(null);
          }}
          maxDate={toLocalDateInputValue(todayDate)}
        />
      </div>

      {/* 2B. KPI RÁPIDO: VISITAS CARTA WEBVIEW */}
      {webviewPeriodSummary && (
        <div className="saas-card px-4 py-3 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div
              className="w-9 h-9 rounded-xl flex items-center justify-center shrink-0 text-white"
              style={{ backgroundColor: customization.primaryColor }}
            >
              <BarChart3 className="h-4 w-4" />
            </div>
            <div className="min-w-0">
              <p className="text-xs font-semibold text-erp-text">
                Carta WebView {periodRange.titleSuffix} (/carta)
              </p>
              <p className="text-[11px] text-erp-muted">
                {webviewPeriodSummary.uniqueVisitors} personas únicas · {webviewPeriodSummary.totalViews} visitas · {webviewPeriodSummary.conversionRate}% conversión ({webviewPeriodSummary.ordersCompleted} pedidos)
              </p>
            </div>
          </div>
          {onNavigateToModule && (
            <button
              type="button"
              onClick={() => onNavigateToModule('marketing')}
              className="inline-flex items-center gap-1 text-xs font-semibold text-erp-text hover:opacity-80 transition-opacity whitespace-nowrap shrink-0"
            >
              Ver reporte completo
              <ChevronRight className="h-3.5 w-3.5" />
            </button>
          )}
        </div>
      )}

      {/* 3. HERO BENTO ROW: VENTAS PROTAGONISTA + SALUD OPERATIVA */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-3.5 sm:gap-5">
        {/* Protagonist Revenue Card */}
        <section className="lg:col-span-7 xl:col-span-8 saas-card p-4 sm:p-6 flex flex-col justify-between gap-4">
          <div className="flex items-start justify-between gap-3">
            <div className="space-y-1 min-w-0">
              <div className="flex items-center gap-2">
                <span className="text-xs font-medium text-erp-muted">
                  {branchScope === 'consolidated'
                    ? `Ventas consolidadas ${periodRange.titleSuffix}`
                    : `Ventas netas ${periodRange.titleSuffix}`}
                </span>
                <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-full text-[11px] font-semibold bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 tabular-nums">
                  <ArrowUpRight className="h-3 w-3" />
                  {salesGrowthLabel}
                </span>
              </div>
              <div className="text-3xl sm:text-4xl font-bold tracking-tight text-erp-text tabular-nums">
                S/ {totalSalesPeriod.toLocaleString('es-PE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
              </div>
              <p className="text-xs text-erp-muted tabular-nums">
                {periodRange.goalSuffix} S/ {periodGoalSoles.toLocaleString('es-PE')} · {goalProgressPct}% alcanzado
              </p>
            </div>

            <div className="hidden sm:flex flex-col items-end text-right shrink-0">
              <span className="text-[11px] text-erp-muted">Encargado en turno</span>
              <span className="text-xs font-semibold text-erp-text">
                {currentBranchProfile.managerName}
              </span>
            </div>
          </div>

          {/* Bar Chart with X-axis hours, Y-axis goal hint, interactive tooltip & legend */}
          <div className="space-y-2">
            <div className="flex items-center justify-between text-[11px] text-erp-muted">
              <div className="flex items-center gap-3">
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-2 h-2 rounded-xs bg-zinc-300 dark:bg-white/15" />
                  <span>{periodRange.isSingleDay ? 'Turno regular' : 'Venta diaria'}</span>
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span
                    className="w-2 h-2 rounded-xs"
                    style={{ backgroundColor: customization.primaryColor }}
                  />
                  <span>{periodRange.isSingleDay ? 'Horas pico (19h–21h)' : 'Día más alto'}</span>
                </span>
              </div>
              <span className="font-mono text-[10px] tabular-nums">
                {hoveredBarIdx !== null && salesBars[hoveredBarIdx]
                  ? `${salesBars[hoveredBarIdx].label}: S/ ${salesBars[hoveredBarIdx].amountSoles.toLocaleString('es-PE')}`
                  : periodRange.isSingleDay
                    ? 'Ritmo por hora'
                    : 'Ritmo por día'}
              </span>
            </div>

            <div className="relative pt-3">
              <div
                className="absolute inset-x-0 top-4 border-t border-dashed border-erp-border-strong/70 pointer-events-none"
                aria-hidden="true"
              />
              <div
                className="grid items-end h-24"
                style={{
                  gridTemplateColumns: `repeat(${salesBars.length}, minmax(0, 1fr))`,
                  gap: salesBars.length > 14 ? '0.25rem' : '0.5rem',
                }}
              >
                {salesBars.map((bar) => (
                  <button
                    key={bar.id}
                    type="button"
                    onMouseEnter={() => setHoveredBarIdx(bar.id)}
                    onMouseLeave={() => setHoveredBarIdx(null)}
                    onFocus={() => setHoveredBarIdx(bar.id)}
                    onBlur={() => setHoveredBarIdx(null)}
                    title={`${bar.label} — S/ ${bar.amountSoles.toLocaleString('es-PE')}`}
                    className="h-full flex flex-col justify-end items-center gap-1 group focus:outline-none"
                  >
                    <div
                      className={`w-full rounded-t-md transition-all duration-200 ${
                        hoveredBarIdx === bar.id ? 'opacity-100 ring-2 ring-brand-500/30' : 'opacity-90 group-hover:opacity-100'
                      }`}
                      style={{
                        height: `${bar.heightPct}%`,
                        backgroundColor: bar.isPeak ? customization.primaryColor : undefined,
                      }}
                    >
                      {!bar.isPeak && (
                        <div className="w-full h-full rounded-t-md bg-zinc-200/90 dark:bg-white/12 group-hover:bg-zinc-300 dark:group-hover:bg-white/20 transition-colors" />
                      )}
                    </div>
                  </button>
                ))}
              </div>
              <div
                className="grid mt-1.5"
                style={{
                  gridTemplateColumns: `repeat(${salesBars.length}, minmax(0, 1fr))`,
                  gap: salesBars.length > 14 ? '0.25rem' : '0.5rem',
                }}
              >
                {salesBars.map((bar) => (
                  <span
                    key={bar.id}
                    className={`text-[10px] font-mono tabular-nums text-center whitespace-nowrap ${
                      hoveredBarIdx === bar.id ? 'text-erp-text font-semibold' : 'text-erp-muted'
                    }`}
                  >
                    {bar.showAxisLabel || hoveredBarIdx === bar.id ? bar.shortLabel : ''}
                  </span>
                ))}
              </div>
            </div>
          </div>

          {/* 3-Column Financial Breakdown */}
          <div className="grid grid-cols-3 gap-2 pt-3 border-t border-erp-border">
            <div className="min-w-0">
              <StatusDot tone="success" label="Cobrado" className="text-[11px] text-erp-muted" />
              <div className="mt-0.5 text-sm sm:text-base font-bold text-erp-text tabular-nums truncate">
                S/ {paidTotalPeriod.toLocaleString('es-PE', { maximumFractionDigits: 0 })}
              </div>
            </div>
            <div className="min-w-0">
              <StatusDot tone="warning" label="Pendiente" className="text-[11px] text-erp-muted" />
              <div className="mt-0.5 text-sm sm:text-base font-bold text-erp-text tabular-nums truncate">
                S/ {pendingOrdersSales.toLocaleString('es-PE', { maximumFractionDigits: 0 })}
              </div>
            </div>
            <div className="min-w-0">
              <StatusDot tone="neutral" label="Ticket prom." className="text-[11px] text-erp-muted" />
              <div className="mt-0.5 text-sm sm:text-base font-bold text-erp-text tabular-nums truncate">
                S/ {avgTicket.toFixed(0)}
              </div>
            </div>
          </div>
        </section>

        {/* Operational Health Compact Card */}
        <section className="lg:col-span-5 xl:col-span-4 saas-card p-4 sm:p-6 flex flex-col justify-between gap-4">
          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-medium text-erp-muted">Salud operativa</span>
              <StatusDot
                tone={lowStockInfo.count === 0 ? 'success' : 'warning'}
                label={lowStockInfo.count === 0 ? 'Óptimo' : 'Atención'}
              />
            </div>

            <div className="flex items-baseline gap-2">
              <span className="text-3xl font-bold tracking-tight text-erp-text tabular-nums">
                {operationalHealthPct}%
              </span>
              <span className="text-xs text-erp-muted">SLA cocina y stock</span>
            </div>

            <div className="h-1.5 w-full rounded-full bg-erp-subcard overflow-hidden">
              <div
                className="h-full rounded-full transition-[width] duration-300"
                style={{
                  width: `${operationalHealthPct}%`,
                  backgroundColor: customization.primaryColor,
                }}
              />
            </div>
          </div>

          {/* 3 Clean Actionable Metric Rows */}
          <div className="divide-y divide-erp-border border-t border-erp-border pt-1">
            <div className="py-2.5 flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5 min-w-0">
                <Pizza className="h-4 w-4 text-erp-muted shrink-0" />
                <div className="min-w-0">
                  <span className="text-xs font-medium text-erp-text block">Unidades despachadas</span>
                  <span className="text-[11px] text-erp-muted block truncate">
                    {periodOrders.length} {periodOrders.length === 1 ? 'pedido' : 'pedidos'} {periodRange.titleSuffix}
                  </span>
                </div>
              </div>
              <div className="text-right shrink-0">
                <span className="text-sm font-bold text-erp-text tabular-nums block">
                  {totalUnitsPeriod}
                </span>
                <span className="text-[10px] font-medium text-emerald-600 dark:text-emerald-400 tabular-nums">
                  {activeUsersInScope} en turno
                </span>
              </div>
            </div>

            <div className="py-2.5 flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5 min-w-0">
                <Clock className="h-4 w-4 text-erp-muted shrink-0" />
                <div className="min-w-0">
                  <span className="text-xs font-medium text-erp-text block">Horno &amp; KDS</span>
                  <span className="text-[11px] text-erp-muted block">Tiempo promedio</span>
                </div>
              </div>
              <div className="text-right shrink-0">
                <span className="text-sm font-bold text-erp-text tabular-nums block">
                  {avgKitchenMinutes !== null ? `${avgKitchenMinutes} min` : '—'}
                </span>
                <span className="text-[10px] font-mono text-erp-muted tabular-nums">
                  {avgKitchenMinutes !== null ? `Ciclo real ${periodRange.titleSuffix}` : `Sin cierres ${periodRange.titleSuffix}`}
                </span>
              </div>
            </div>

            <div className="pt-2.5 flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5 min-w-0">
                <AlertTriangle
                  className={`h-4 w-4 shrink-0 ${
                    lowStockInfo.count > 0 ? 'text-amber-500' : 'text-erp-muted'
                  }`}
                />
                <div className="min-w-0">
                  <span className="text-xs font-medium text-erp-text block">Almacén</span>
                  <span className="text-[11px] text-erp-muted block truncate">
                    {lowStockInfo.summary}
                  </span>
                </div>
              </div>
              <div className="text-right shrink-0">
                {lowStockInfo.count > 0 ? (
                  <button
                    type="button"
                    onClick={() => onNavigateToModule?.('inventory')}
                    className="px-2.5 py-1.5 rounded-lg bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/30 text-amber-700 dark:text-amber-300 text-[11px] font-semibold inline-flex items-center gap-1 transition-colors whitespace-nowrap shrink-0 active:scale-95"
                  >
                    <PackagePlus className="w-3.5 h-3.5" />
                    <span>Reponer stock</span>
                  </button>
                ) : (
                  <>
                    <span className="text-sm font-bold text-erp-text tabular-nums block">100%</span>
                    <span className="text-[10px] font-medium text-emerald-600 dark:text-emerald-400">
                      Todo en orden
                    </span>
                  </>
                )}
              </div>
            </div>
          </div>
        </section>
      </div>

      {/* 3B. CAJA POR MÉTODO DE PAGO + TOP 5 PRODUCTOS */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-3.5 sm:gap-5">
        {/* Métodos de pago */}
        <section className="lg:col-span-5 saas-card p-4 sm:p-5 space-y-3.5">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-sm font-semibold text-erp-text flex items-center gap-2">
              <Wallet className="h-4 w-4 text-erp-muted" />
              <span>Métodos de pago</span>
            </h2>
            <span className="text-[11px] text-erp-muted capitalize">{periodRange.shortLabel}</span>
          </div>

          {paymentBreakdown.length === 0 ? (
            <p className="text-xs text-erp-muted py-6 text-center">
              Sin cobros registrados en este período.
            </p>
          ) : (
            <div className="space-y-2.5">
              {paymentBreakdown.map((pm) => {
                const pct =
                  totalSalesPeriod > 0 ? Math.round((pm.total / totalSalesPeriod) * 100) : 0;
                return (
                  <div key={pm.method} className="space-y-1">
                    <div className="flex items-center justify-between text-xs gap-2">
                      <span className="flex items-center gap-2 min-w-0">
                        <span
                          className="w-2.5 h-2.5 rounded-full shrink-0"
                          style={{ backgroundColor: pm.color }}
                        />
                        <span className="font-medium text-erp-text truncate">{pm.label}</span>
                        <span className="text-[10px] text-erp-muted tabular-nums shrink-0">
                          {pm.count} ped.
                        </span>
                      </span>
                      <span className="flex items-center gap-2 shrink-0 tabular-nums">
                        <span className="font-semibold text-erp-text">
                          S/ {pm.total.toLocaleString('es-PE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                        </span>
                        <span className="text-[10px] font-mono text-erp-muted w-8 text-right">
                          {pct}%
                        </span>
                      </span>
                    </div>
                    <div className="h-1.5 w-full rounded-full bg-erp-subcard overflow-hidden">
                      <div
                        className="h-full rounded-full transition-[width] duration-300"
                        style={{
                          width: `${Math.max(4, pct)}%`,
                          backgroundColor: pm.color,
                        }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>

        {/* Top 5 Productos + Margen estimado */}
        <section className="lg:col-span-7 saas-card p-4 sm:p-5 space-y-3.5">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-sm font-semibold text-erp-text flex items-center gap-2">
              <Trophy className="h-4 w-4 text-erp-muted" />
              <span>Top 5 productos</span>
            </h2>
            <span className="text-[11px] text-erp-muted capitalize">{periodRange.shortLabel}</span>
          </div>

          {topProductsPeriod.length === 0 ? (
            <p className="text-xs text-erp-muted py-6 text-center">
              Sin ventas registradas en este período.
            </p>
          ) : (
            <div className="divide-y divide-erp-border">
              {topProductsPeriod.map((prod, idx) => (
                <div
                  key={prod.key}
                  className="py-2 first:pt-0 last:pb-0 flex items-center justify-between gap-3"
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <span
                      className={`w-6 h-6 rounded-full text-[11px] font-bold flex items-center justify-center shrink-0 tabular-nums ${
                        idx === 0
                          ? 'text-white'
                          : 'bg-erp-subcard text-erp-muted border border-erp-border'
                      }`}
                      style={idx === 0 ? { backgroundColor: customization.primaryColor } : undefined}
                    >
                      {idx + 1}
                    </span>
                    <div className="min-w-0">
                      <p className="text-xs font-semibold text-erp-text truncate">{prod.name}</p>
                      <p className="text-[11px] text-erp-muted tabular-nums">
                        {prod.qty} {prod.qty === 1 ? 'unidad' : 'unidades'}
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center gap-2.5 shrink-0 tabular-nums">
                    {prod.marginPct !== null && (
                      <span
                        className={`text-[10px] font-semibold px-1.5 py-0.5 rounded-full whitespace-nowrap ${
                          prod.marginPct >= 50
                            ? 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
                            : 'bg-amber-500/10 text-amber-700 dark:text-amber-300'
                        }`}
                        title="Margen estimado según receta e insumos"
                      >
                        {prod.marginPct}% mg
                      </span>
                    )}
                    <span className="text-xs font-bold text-erp-text">
                      S/ {prod.revenue.toLocaleString('es-PE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>

      {/* 4. LOWER BENTO: INTERACTIVE LIVE ORDERS FEED + BRANCH RANKING & SHORTCUTS */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 sm:gap-5 items-start">
        {/* Live Orders Feed (Filterable + Clickable) */}
        <div className="lg:col-span-7 xl:col-span-8 saas-card overflow-hidden">
          <div className="px-4 sm:px-5 py-3.5 border-b border-erp-border flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <Flame className="h-4 w-4 text-brand-500 shrink-0" />
              <h2 className="text-sm font-semibold text-erp-text truncate">Comandas en vivo</h2>
              <div className="flex items-center gap-1 ml-1">
                {([
                  { id: 'all', label: 'Todas' },
                  { id: 'kitchen', label: 'Cocina' },
                  { id: 'route', label: 'Ruta' },
                ] as const).map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setOrderQuickFilter(tab.id)}
                    className={`px-2 py-0.5 rounded-md text-[11px] font-medium transition-colors whitespace-nowrap ${
                      orderQuickFilter === tab.id
                        ? 'bg-zinc-900 text-white dark:bg-zinc-100 dark:text-zinc-950 font-semibold'
                        : 'text-erp-muted hover:text-erp-text hover:bg-erp-subcard'
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>
            </div>
            <div className="flex items-center gap-2">
              <div className="inline-flex items-center p-0.5 rounded-lg bg-erp-subcard border border-erp-border">
                <button
                  type="button"
                  onClick={() => setOrdersFeedScope('latest')}
                  className={`px-2 py-0.5 rounded-md text-[11px] transition-colors whitespace-nowrap ${
                    ordersFeedScope === 'latest'
                      ? 'bg-erp-card text-erp-text font-semibold shadow-sm'
                      : 'text-erp-muted hover:text-erp-text'
                  }`}
                >
                  Últimas
                </button>
                <button
                  type="button"
                  onClick={() => setOrdersFeedScope('period')}
                  className={`px-2 py-0.5 rounded-md text-[11px] transition-colors whitespace-nowrap ${
                    ordersFeedScope === 'period'
                      ? 'bg-erp-card text-erp-text font-semibold shadow-sm'
                      : 'text-erp-muted hover:text-erp-text'
                  }`}
                >
                  Del período
                </button>
              </div>
              <span className="hidden sm:inline text-[11px] font-mono text-erp-muted tabular-nums whitespace-nowrap">
                Yape: {currentBranchProfile.yapeNumber}
              </span>
            </div>
          </div>

          <div className="divide-y divide-erp-border">
            {filteredLiveOrders.length === 0 ? (
              <div className="px-5 py-10 text-center text-xs text-erp-muted">
                No hay comandas en esta categoría ahora mismo.
              </div>
            ) : (
              filteredLiveOrders.map((order, idx) => (
                <button
                  key={`${order.branchName}-${order.id}-${idx}`}
                  type="button"
                  onClick={() => onNavigateToModule?.('orders')}
                  className="w-full px-4 sm:px-5 py-3 erp-row-hover flex items-center justify-between gap-3 text-left transition-colors active:opacity-80"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <span className="font-mono text-[11px] font-semibold text-erp-text bg-erp-subcard border border-erp-border px-2 py-1 rounded-lg shrink-0 tabular-nums">
                      #{order.id}
                    </span>
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        <span className="text-sm font-semibold text-erp-text truncate">
                          {order.customer}
                        </span>
                        <span className="hidden sm:inline-block text-[11px] text-erp-muted truncate">
                          · {order.branchName}
                        </span>
                      </div>
                      <p className="text-xs text-erp-muted truncate mt-0.5">{order.items}</p>
                    </div>
                  </div>

                  <div className="flex items-center gap-2.5 shrink-0">
                    <div className="flex flex-col items-end gap-0.5">
                      <span className="text-sm font-semibold text-erp-text tabular-nums">
                        S/ {order.totalSoles.toFixed(2)}
                      </span>
                      <div className="flex items-center gap-2">
                        <span className="text-[10px] font-mono text-erp-muted tabular-nums">
                          {order.timeAgo}
                        </span>
                        <StatusDot
                          tone={getOrderTone(order.status)}
                          label={order.status}
                          className="text-[11px]"
                        />
                      </div>
                    </div>
                    <ChevronRight className="w-4 h-4 text-erp-muted/60 shrink-0 hidden sm:block" />
                  </div>
                </button>
              ))
            )}
          </div>
        </div>

        {/* Right Rail: Branch Comparison with Goal % + Quick Settings */}
        <div className="lg:col-span-5 xl:col-span-4 space-y-4">
          <div className="saas-card p-4 sm:p-5 space-y-3.5">
            <div className="flex items-center justify-between gap-2">
              <div className="min-w-0">
                <h2 className="text-sm font-semibold text-erp-text flex items-center gap-2">
                  <Store className="h-4 w-4 text-erp-muted" />
                  <span>Ventas por sucursal</span>
                </h2>
                <p className="text-[11px] text-erp-muted mt-0.5">
                  Color resaltado indica sede seleccionada · % sobre {periodRange.goalSuffix.toLowerCase()}
                </p>
              </div>
              <button
                type="button"
                onClick={() => jumpToTab('tenants')}
                className="text-xs font-semibold text-brand-600 dark:text-brand-400 hover:underline whitespace-nowrap shrink-0"
              >
                Ver sedes
              </button>
            </div>

            <div className="space-y-2">
              {tenants.map((t) => {
                const sales = branchSalesPeriodMap.get(t.id) || 0;
                const pctOfMax = sales > 0 ? Math.max(4, Math.round((sales / maxBranchSales) * 100)) : 0;
                const goalPct = branchPeriodGoal > 0 ? Math.round((sales / branchPeriodGoal) * 100) : 0;
                const isCurrent = branchScope === 'branch' && t.id === activeTenant.id;

                return (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => switchTenant(t.id)}
                    className={`w-full p-2.5 rounded-xl text-left transition-all active:scale-[0.99] space-y-1.5 border ${
                      isCurrent
                        ? 'bg-erp-subcard border-erp-border-strong'
                        : 'border-transparent hover:bg-erp-subcard/70'
                    }`}
                  >
                    <div className="flex items-center justify-between text-xs gap-2">
                      <span className="font-medium text-erp-text flex items-center gap-1.5 truncate">
                        <span className="truncate">{t.name.replace('Gastro - ', '')}</span>
                        {isCurrent && (
                          <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded bg-brand-500/15 text-brand-700 dark:text-brand-300 shrink-0">
                            Activa
                          </span>
                        )}
                      </span>
                      <span className="flex items-center gap-1.5 shrink-0 tabular-nums">
                        <span className="font-semibold text-erp-text">
                          S/ {sales.toLocaleString('es-PE', { minimumFractionDigits: 2 })}
                        </span>
                        <span
                          className={`text-[10px] font-mono px-1.5 py-0.5 rounded ${
                            goalPct >= 100
                              ? 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 font-semibold'
                              : 'bg-erp-subcard text-erp-muted'
                          }`}
                        >
                          {goalPct}% meta
                        </span>
                      </span>
                    </div>
                    <div className="h-1.5 w-full rounded-full bg-erp-subcard overflow-hidden">
                      <div
                        className="h-full rounded-full bg-zinc-400/70 dark:bg-zinc-600 transition-[width] duration-300"
                        style={{
                          width: `${pctOfMax}%`,
                          backgroundColor: isCurrent ? customization.primaryColor : undefined,
                        }}
                      />
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="saas-card p-4 sm:p-5 space-y-2.5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-erp-text">Accesos directos</span>
              <span className="text-[11px] text-erp-muted tabular-nums">Configuración</span>
            </div>

            <div className="divide-y divide-erp-border">
              {quickShortcuts.map((item) => {
                const Icon = item.icon;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => jumpToTab(item.id)}
                    className="w-full group flex items-center justify-between gap-3 py-2.5 first:pt-1 last:pb-0 text-left active:opacity-75 transition-opacity"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <div className="w-8 h-8 rounded-lg bg-erp-subcard border border-erp-border text-erp-muted flex items-center justify-center shrink-0">
                        <Icon className="h-3.5 w-3.5" />
                      </div>
                      <div className="min-w-0">
                        <span className="text-xs font-semibold text-erp-text block truncate">
                          {item.label}
                        </span>
                        <span className="text-[11px] text-erp-muted block truncate">
                          {item.desc}
                        </span>
                      </div>
                    </div>
                    <ChevronRight className="h-4 w-4 text-erp-muted shrink-0" />
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
