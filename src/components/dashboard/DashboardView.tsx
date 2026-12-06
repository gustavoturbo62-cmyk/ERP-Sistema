import React, { useMemo, useState } from 'react';
import { useSettings } from '../../context/SettingsContext';
import { useOrderCatalog } from '../../context/OrderCatalogContext';
import { useRBAC } from '../../context/RBACContext';
import { TabId } from '../../types/settings';
import { StatusDot, StatusTone } from '../common/DesignPrimitives';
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

const HOUR_SLOTS = ['12h', '13h', '14h', '15h', '16h', '17h', '18h', '19h', '20h', '21h'];
const BASE_BAR_WEIGHTS = [0.05, 0.08, 0.11, 0.09, 0.10, 0.11, 0.12, 0.13, 0.12, 0.09];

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

  const [orderQuickFilter, setOrderQuickFilter] = useState<'all' | 'kitchen' | 'route'>('all');
  const [hoveredBarIdx, setHoveredBarIdx] = useState<number | null>(null);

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

  const liveOrdersSales = useMemo(
    () => validOrders.reduce((acc, o) => acc + o.total, 0),
    [validOrders]
  );

  const paidOrdersSales = useMemo(
    () =>
      validOrders
        .filter((o) => o.paymentStatus === 'pagado' || o.status === 'entregado')
        .reduce((acc, o) => acc + o.total, 0),
    [validOrders]
  );

  const pendingOrdersSales = Math.max(0, liveOrdersSales - paidOrdersSales);

  const livePizzasCount = useMemo(
    () =>
      validOrders.reduce(
        (acc, o) => acc + (o.items || []).reduce((iAcc, item) => iAcc + item.quantity, 0),
        0
      ),
    [validOrders]
  );

  const totalSalesToday = currentBranchProfile.salesTodaySoles + liveOrdersSales;
  const totalPizzasToday = currentBranchProfile.pizzasToday + livePizzasCount;
  const paidTotalToday = currentBranchProfile.salesTodaySoles + paidOrdersSales;
  const avgTicket =
    validOrders.length > 0
      ? liveOrdersSales / validOrders.length
      : totalPizzasToday > 0
      ? totalSalesToday / Math.max(1, Math.round(totalPizzasToday / 1.8))
      : 0;

  const branchDailyGoal = 6500;
  const dailyGoalSoles =
    branchScope === 'consolidated' ? Math.max(12000, tenants.length * branchDailyGoal) : branchDailyGoal;
  const goalProgressPct = Math.min(199, Math.round((totalSalesToday / dailyGoalSoles) * 100));

  // Barras por hora con etiquetas X, monto estimado y leyenda clara (regular vs. horas pico 19h-21h)
  const salesBars = useMemo(() => {
    const maxWeight = Math.max(...BASE_BAR_WEIGHTS);
    return HOUR_SLOTS.map((label, idx) => {
      const weight = BASE_BAR_WEIGHTS[idx];
      const amountSoles = Math.round(totalSalesToday * weight);
      const heightPct = Math.max(16, Math.min(100, Math.round((weight / maxWeight) * 94)));
      return {
        id: idx,
        label,
        amountSoles,
        heightPct,
        isPeak: idx >= 7, // 19h, 20h, 21h
      };
    });
  }, [totalSalesToday]);

  const [nowMs] = useState(() => Date.now());
  const greeting = getGreetingByHour(new Date(nowMs).getHours());
  const firstName = (currentUser?.name || 'Equipo').split(' ')[0];

  const liveOrdersKdsStream = useMemo(() => {
    if (scopedOrders.length === 0) return currentBranchProfile.liveOrders;

    return scopedOrders
      .filter((o) => o.status !== 'cancelado')
      .slice(0, 12)
      .map((o) => {
        const tenant = tenants.find((t) => t.id === o.tenantId);
        const branchName = tenant ? tenant.name.replace('Gastro - ', '') : 'Principal';

        let statusStr = 'Preparación';
        if (o.status === 'en_horno' || o.status === 'en_cocina') statusStr = 'En horno';
        else if (o.status === 'listo') statusStr = 'Empaque';
        else if (o.status === 'en_ruta') statusStr = 'En ruta';
        else if (o.status === 'entregado') statusStr = 'Entregado';

        const diffMin = Math.max(1, Math.round((nowMs - new Date(o.createdAt).getTime()) / 60000));
        const itemsSummary = (o.items || []).map((i) => `${i.quantity}x ${i.productName}`).join(' · ');

        return {
          id: o.orderNumber.replace(/\D/g, ''),
          customer: o.customerName || (o.tableNumber ? `Mesa ${o.tableNumber}` : 'Mostrador'),
          branchName,
          items: itemsSummary,
          totalSoles: o.total,
          status: statusStr,
          timeAgo: `${diffMin}m`,
        };
      });
  }, [scopedOrders, tenants, currentBranchProfile.liveOrders, nowMs]);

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

  const operationalHealthPct = useMemo(() => {
    const ovenScore = currentBranchProfile.avgOvenMinutes <= 12 ? 100 : 78;
    const stockScore = currentBranchProfile.stockAlertsCount === 0 ? 100 : 68;
    return Math.round(ovenScore * 0.6 + stockScore * 0.4);
  }, [currentBranchProfile.avgOvenMinutes, currentBranchProfile.stockAlertsCount]);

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

  const maxBranchSales = Math.max(
    1,
    ...tenants.map((t) => t.operations?.salesTodaySoles || 1000)
  );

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

      {/* 2. UNIFIED SINGLE-ROW HORIZONTAL BRANCH STRIP (sin datos duplicados de encargado/horno) */}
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

      {/* 3. HERO BENTO ROW: VENTAS PROTAGONISTA + SALUD OPERATIVA */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-3.5 sm:gap-5">
        {/* Protagonist Revenue Card */}
        <section className="lg:col-span-7 xl:col-span-8 saas-card p-4 sm:p-6 flex flex-col justify-between gap-4">
          <div className="flex items-start justify-between gap-3">
            <div className="space-y-1 min-w-0">
              <div className="flex items-center gap-2">
                <span className="text-xs font-medium text-erp-muted">
                  {branchScope === 'consolidated' ? 'Ventas consolidadas hoy' : 'Ventas netas hoy'}
                </span>
                <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-full text-[11px] font-semibold bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 tabular-nums">
                  <ArrowUpRight className="h-3 w-3" />
                  {currentBranchProfile.salesGrowthPct}
                </span>
              </div>
              <div className="text-3xl sm:text-4xl font-bold tracking-tight text-erp-text tabular-nums">
                S/ {totalSalesToday.toLocaleString('es-PE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
              </div>
              <p className="text-xs text-erp-muted tabular-nums">
                Meta diaria S/ {dailyGoalSoles.toLocaleString('es-PE')} · {goalProgressPct}% alcanzado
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
                  <span>Turno regular</span>
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span
                    className="w-2 h-2 rounded-xs"
                    style={{ backgroundColor: customization.primaryColor }}
                  />
                  <span>Horas pico (19h–21h)</span>
                </span>
              </div>
              <span className="font-mono text-[10px] tabular-nums">
                {hoveredBarIdx !== null
                  ? `${salesBars[hoveredBarIdx].label}: S/ ${salesBars[hoveredBarIdx].amountSoles.toLocaleString('es-PE')}`
                  : `Ritmo por hora`}
              </span>
            </div>

            <div className="relative pt-3">
              <div
                className="absolute inset-x-0 top-4 border-t border-dashed border-erp-border-strong/70 pointer-events-none"
                aria-hidden="true"
              />
              <div className="grid grid-cols-10 items-end gap-1.5 sm:gap-2.5 h-24">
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
              <div className="grid grid-cols-10 gap-1.5 sm:gap-2.5 mt-1.5">
                {salesBars.map((bar) => (
                  <span
                    key={bar.id}
                    className={`text-[10px] font-mono tabular-nums text-center ${
                      hoveredBarIdx === bar.id ? 'text-erp-text font-semibold' : 'text-erp-muted'
                    }`}
                  >
                    {bar.label}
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
                S/ {paidTotalToday.toLocaleString('es-PE', { maximumFractionDigits: 0 })}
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
                tone={currentBranchProfile.stockAlertsCount === 0 ? 'success' : 'warning'}
                label={currentBranchProfile.stockAlertsCount === 0 ? 'Óptimo' : 'Atención'}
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
                  <span className="text-xs font-medium text-erp-text block">Pizzas despachadas</span>
                  <span className="text-[11px] text-erp-muted block truncate">
                    {currentBranchProfile.activeOvens}
                  </span>
                </div>
              </div>
              <div className="text-right shrink-0">
                <span className="text-sm font-bold text-erp-text tabular-nums block">
                  {totalPizzasToday}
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
                  {currentBranchProfile.avgOvenMinutes} min
                </span>
                <span className="text-[10px] font-mono text-erp-muted tabular-nums">
                  {currentBranchProfile.ovenTempC}°C
                </span>
              </div>
            </div>

            <div className="pt-2.5 flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5 min-w-0">
                <AlertTriangle
                  className={`h-4 w-4 shrink-0 ${
                    currentBranchProfile.stockAlertsCount > 0 ? 'text-amber-500' : 'text-erp-muted'
                  }`}
                />
                <div className="min-w-0">
                  <span className="text-xs font-medium text-erp-text block">Almacén</span>
                  <span className="text-[11px] text-erp-muted block truncate">
                    {currentBranchProfile.stockAlertSummary}
                  </span>
                </div>
              </div>
              <div className="text-right shrink-0">
                {currentBranchProfile.stockAlertsCount > 0 ? (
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
            <span className="text-[11px] font-mono text-erp-muted tabular-nums whitespace-nowrap">
              Yape: {currentBranchProfile.yapeNumber}
            </span>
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
                  Color resaltado indica sede seleccionada · % sobre meta diaria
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
                const sales = t.operations?.salesTodaySoles || 0;
                const pctOfMax = Math.round((sales / maxBranchSales) * 100);
                const goalPct = Math.round((sales / branchDailyGoal) * 100);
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
