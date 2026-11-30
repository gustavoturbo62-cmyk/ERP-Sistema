import React, { useMemo, useState } from 'react';
import { useSettings } from '../../context/SettingsContext';
import { useOrderCatalog } from '../../context/OrderCatalogContext';
import { TabId } from '../../types/settings';
import { FilterBar, PageHeader, StatusBadge } from '../common/DesignPrimitives';
import {
  Pizza,
  Clock,
  AlertTriangle,
  Flame,
  ArrowUpRight,
  Store,
  DollarSign,
  SlidersHorizontal,
  ChevronRight,
  Bell,
  ShieldCheck,
  Bot,
  Palette,
  Globe2,
  MapPin,
  UserCheck,
  Thermometer,
} from 'lucide-react';

interface DashboardViewProps {
  onNavigateToSettings: (tab?: TabId) => void;
}

export const DashboardView: React.FC<DashboardViewProps> = ({ onNavigateToSettings }) => {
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

  const jumpToTab = (tab: TabId) => {
    setActiveTab(tab);
    onNavigateToSettings(tab);
  };

  const { orders } = useOrderCatalog();

  const scopedOrders = useMemo(() => {
    return orders.filter(o => {
      if (branchScope === 'consolidated') return true;
      return o.tenantId === activeTenant.id;
    });
  }, [orders, branchScope, activeTenant.id]);

  const validOrders = useMemo(() => {
    return scopedOrders.filter(o => o.status !== 'cancelado');
  }, [scopedOrders]);

  const liveOrdersSales = useMemo(() => {
    return validOrders.reduce((acc, o) => acc + o.total, 0);
  }, [validOrders]);

  const livePizzasCount = useMemo(() => {
    return validOrders.reduce((acc, o) => {
      return acc + (o.items || []).reduce((iAcc, item) => iAcc + item.quantity, 0);
    }, 0);
  }, [validOrders]);

  const totalSalesToday = currentBranchProfile.salesTodaySoles + liveOrdersSales;
  const totalPizzasToday = currentBranchProfile.pizzasToday + livePizzasCount;

  const [nowMs] = useState(() => Date.now());

  const liveOrdersKdsStream = useMemo(() => {
    if (scopedOrders.length === 0) return currentBranchProfile.liveOrders;

    return scopedOrders
      .filter(o => o.status !== 'cancelado')
      .slice(0, 10)
      .map(o => {
        const tenant = tenants.find(t => t.id === o.tenantId);
        const branchName = tenant ? tenant.name.replace('Gastro - ', '') : 'Principal';

        let statusStr = 'Preparación';
        if (o.status === 'en_horno' || o.status === 'en_cocina') statusStr = 'En horno';
        else if (o.status === 'listo') statusStr = 'Empaque';
        else if (o.status === 'en_ruta') statusStr = 'En ruta';
        else if (o.status === 'entregado') statusStr = 'Entregado';

        const diffMin = Math.max(1, Math.round((nowMs - new Date(o.createdAt).getTime()) / 60000));
        const itemsSummary = (o.items || []).map(i => `${i.quantity}x ${i.productName}`).join(' · ');

        return {
          id: o.orderNumber.replace(/\D/g, ''),
          customer: o.customerName || (o.tableNumber ? `Mesa ${o.tableNumber}` : 'Cliente Mostrador'),
          branchName,
          items: itemsSummary,
          totalSoles: o.total,
          status: statusStr,
          timeAgo: `hace ${diffMin}m`,
        };
      });
  }, [scopedOrders, tenants, currentBranchProfile.liveOrders, nowMs]);

  const activeUsersInScope =
    branchScope === 'consolidated'
      ? users.filter(u => u.status === 'active').length
      : users.filter(
          u =>
            u.status === 'active' &&
            (!u.branchIds ||
              u.branchIds.includes('all') ||
              u.branchIds.includes(activeTenant.id))
        ).length;

  const kpis = [
    {
      title: branchScope === 'consolidated' ? 'Ventas consolidadas hoy' : 'Ventas netas local hoy',
      value: `S/ ${totalSalesToday.toLocaleString('es-PE', {
        minimumFractionDigits: 2,
      })}`,
      change: currentBranchProfile.salesGrowthPct,
      positive: true,
      subtitle:
        branchScope === 'consolidated'
          ? `Suma de ${tenants.length} locales activos (${validOrders.length} pedidos)`
          : `Encargado: ${currentBranchProfile.managerName} (${validOrders.length} pedidos)`,
      icon: DollarSign,
      progress: Math.min(95, Math.round((totalSalesToday / 9000) * 100)),
    },
    {
      title: 'Pizzas despachadas',
      value: `${totalPizzasToday}`,
      change: `${activeUsersInScope} en turno`,
      positive: true,
      subtitle: currentBranchProfile.activeOvens,
      icon: Pizza,
      progress: Math.min(92, Math.round((totalPizzasToday / 220) * 100)),
    },
    {
      title: 'Horno de piedra & KDS',
      value: `${currentBranchProfile.avgOvenMinutes} min`,
      change: `${currentBranchProfile.ovenTempC}°C`,
      positive: currentBranchProfile.avgOvenMinutes <= 12,
      subtitle: 'Temperatura y cocción promedio',
      icon: Clock,
      progress: Math.max(40, Math.round(100 - (currentBranchProfile.avgOvenMinutes - 8) * 12)),
    },
    {
      title: 'Estado de almacén',
      value:
        currentBranchProfile.stockAlertsCount === 0
          ? 'Óptimo'
          : `${currentBranchProfile.stockAlertsCount} alerta(s)`,
      change: currentBranchProfile.stockAlertsCount === 0 ? '100% OK' : 'Reponer',
      positive: currentBranchProfile.stockAlertsCount === 0,
      subtitle: currentBranchProfile.stockAlertSummary,
      icon: AlertTriangle,
      progress: currentBranchProfile.stockAlertsCount === 0 ? 96 : 38,
    },
  ];

  const getOrderBadge = (status: string) => {
    switch (status) {
      case 'En horno':
        return {
          dot: 'bg-amber-500',
          badge: 'bg-amber-500/15 text-amber-700 dark:text-amber-300 ring-amber-500/30',
        };
      case 'Preparación':
        return {
          dot: 'bg-orange-500',
          badge: 'bg-orange-500/15 text-orange-700 dark:text-orange-300 ring-orange-500/30',
        };
      case 'Empaque':
        return {
          dot: 'bg-sky-500',
          badge: 'bg-sky-500/15 text-sky-700 dark:text-sky-300 ring-sky-500/30',
        };
      case 'En ruta':
        return {
          dot: 'bg-indigo-500',
          badge: 'bg-indigo-500/15 text-indigo-700 dark:text-indigo-300 ring-indigo-500/30',
        };
      default:
        return {
          dot: 'bg-emerald-500',
          badge: 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 ring-emerald-500/30',
        };
    }
  };

  const quickShortcuts: Array<{
    id: TabId;
    label: string;
    desc: string;
    icon: React.ComponentType<{ className?: string }>;
  }> = [
    { id: 'appearance', label: 'Design System', desc: 'Contraste dual, fondos y escala', icon: Palette },
    { id: 'dialogs', label: 'Toasts 3D y Modales', desc: 'Isla dinámica y estilos de aviso', icon: Bell },
    { id: 'roles', label: 'Matriz RBAC', desc: 'Tabla ágil de 13 módulos ERP', icon: ShieldCheck },
    { id: 'connections', label: 'Gemini AI', desc: 'Predicción de demanda por local', icon: Bot },
  ];

  const maxBranchSales = Math.max(
    1,
    ...tenants.map(t => t.operations?.salesTodaySoles || 1000)
  );

  return (
    <div className="w-full space-y-6 animate-in fade-in duration-200">
      {/* Top Row: Context Header + Quick Multisucursal Switcher */}
      <PageHeader
        title={
          branchScope === 'consolidated'
            ? 'Centro de Comando Multisucursal'
            : `Operación en Vivo — ${activeTenant.name.replace('Gastro - ', '')}`
        }
        subtitle={
          <span className="inline-flex flex-wrap items-center gap-1.5">
            <MapPin className="h-3.5 w-3.5 shrink-0" />
            <span>{currentBranchProfile.address}</span>
          </span>
        }
        badge={
          <StatusBadge
            tone="success"
            withDot
            label={
              branchScope === 'consolidated'
                ? 'Vista Consolidada Corporativa'
                : activeTenant.name
            }
          />
        }
        actions={
          <button
            type="button"
            onClick={() => onNavigateToSettings()}
            className="saas-btn-primary inline-flex items-center gap-2 px-4 py-2 text-xs"
          >
            <SlidersHorizontal className="h-3.5 w-3.5" />
            Configurar Plataforma
          </button>
        }
      />

      {/* Interactive Multi-Branch Filter Strip (Instant Switching!) */}
      <FilterBar
        actions={
          <div className="flex items-center gap-3 px-2 text-xs text-erp-muted shrink-0">
            <span className="inline-flex items-center gap-1.5">
              <UserCheck className="h-3.5 w-3.5" />
              {currentBranchProfile.managerName}
            </span>
            <span className="inline-flex items-center gap-1.5 font-mono tabular-nums text-erp-text">
              <Thermometer className="h-3.5 w-3.5 text-brand-500" />
              {currentBranchProfile.ovenTempC}°C
            </span>
          </div>
        }
      >
        <span className="text-xs font-medium text-erp-muted px-2">
          Sucursal activa
        </span>

        <button
          type="button"
          onClick={() => switchTenant('consolidated')}
          className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
            branchScope === 'consolidated' ? 'saas-option-active' : 'saas-option'
          }`}
        >
          <Globe2 className={`h-3.5 w-3.5 ${branchScope === 'consolidated' ? 'text-brand-500' : 'text-erp-muted'}`} />
          Todas las Sedes ({tenants.length})
        </button>

        {tenants.map(t => {
          const active = branchScope === 'branch' && t.id === activeTenant.id;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => switchTenant(t.id)}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                active ? 'saas-option-active' : 'saas-option'
              }`}
            >
              <Store className={`h-3.5 w-3.5 ${active ? 'text-brand-500' : 'text-erp-muted'}`} />
              {t.name.replace('Gastro - ', '')}
            </button>
          );
        })}
      </FilterBar>

      {/* SaaS Metric Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        {kpis.map((kpi, idx) => {
          const Icon = kpi.icon;
          return (
            <div
              key={idx}
              className="group saas-card hover:border-brand-500/40 p-4 sm:p-5 transition-colors flex flex-col justify-between gap-3"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-medium text-erp-muted truncate">
                  {kpi.title}
                </span>
                <Icon className="h-4 w-4 text-erp-muted group-hover:text-brand-500 transition-colors shrink-0" />
              </div>

              <div className="space-y-1.5">
                <div className="flex items-baseline justify-between gap-2 flex-wrap">
                  <span className="text-xl sm:text-2xl font-bold tracking-tight text-erp-text tabular-nums">
                    {kpi.value}
                  </span>
                  <span
                    className={`inline-flex items-center gap-0.5 px-2 py-0.5 rounded-md text-xs font-medium ring-1 ring-inset tabular-nums whitespace-nowrap ${
                      kpi.positive
                        ? 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 ring-emerald-500/25'
                        : 'bg-amber-500/10 text-amber-700 dark:text-amber-300 ring-amber-500/25'
                    }`}
                  >
                    {kpi.positive && <ArrowUpRight className="h-3 w-3" />}
                    {kpi.change}
                  </span>
                </div>

                <span className="text-xs text-erp-muted block truncate">
                  {kpi.subtitle}
                </span>
              </div>
            </div>
          );
        })}
      </div>

      {/* Main Bento Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 xl:gap-6 items-start">
        {/* Live Kitchen / POS Stream per Branch */}
        <div className="lg:col-span-7 xl:col-span-8 saas-card overflow-hidden">
          <div className="px-5 py-4 border-b border-erp-border flex items-center justify-between gap-4">
            <div className="flex items-center gap-2.5">
              <Flame className="h-4 w-4 text-brand-500" />
              <h2 className="text-sm font-semibold text-erp-text">
                Comandas KDS en vivo —{' '}
                {branchScope === 'consolidated'
                  ? 'Todas las Sucursales'
                  : activeTenant.name.replace('Gastro - ', '')}
              </h2>
            </div>
            <span className="text-[11px] font-mono text-zinc-500 dark:text-zinc-400 whitespace-nowrap">
              Yape Local: {currentBranchProfile.yapeNumber}
            </span>
          </div>

          <div className="divide-y divide-zinc-100 dark:divide-zinc-800">
            {liveOrdersKdsStream.map((order, idx) => {
              const badgeInfo = getOrderBadge(order.status);
              return (
                <div
                  key={`${order.branchName}-${order.id}-${idx}`}
                  className="px-5 py-3.5 hover:bg-zinc-50/90 dark:hover:bg-zinc-800/40 transition-colors flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                >
                  <div className="flex items-start sm:items-center gap-3.5 min-w-0">
                    <span className="font-mono text-xs font-medium text-zinc-700 dark:text-zinc-200 saas-subcard px-2 py-1 rounded-md shrink-0">
                      #{order.id}
                    </span>
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="text-sm font-medium text-zinc-900 dark:text-zinc-100 truncate">
                          {order.customer}
                        </span>
                        <span className="text-xs font-normal px-2 py-0.5 rounded bg-zinc-100 dark:bg-zinc-800 text-zinc-600 dark:text-zinc-300 shrink-0">
                          {order.branchName}
                        </span>
                      </div>
                      <p className="text-xs text-zinc-600 dark:text-zinc-400 truncate mt-0.5">
                        {order.items}
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center justify-between sm:justify-end gap-4 shrink-0">
                    <span className="text-xs font-mono text-zinc-500 dark:text-zinc-400 tabular-nums">
                      {order.timeAgo}
                    </span>
                    <span className="text-xs font-semibold text-zinc-900 dark:text-zinc-100 tabular-nums w-24 text-right">
                      S/ {order.totalSoles.toFixed(2)}
                    </span>
                    <span
                      className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-medium ring-1 ring-inset whitespace-nowrap ${badgeInfo.badge}`}
                    >
                      <span className={`h-1.5 w-1.5 rounded-full ${badgeInfo.dot}`} />
                      {order.status}
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Right Rail: Interactive Branch Ranking + Shortcuts */}
        <div className="lg:col-span-5 xl:col-span-4 space-y-6">
          <div className="saas-card p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100 flex items-center gap-2">
                <Store className="h-4 w-4 text-zinc-400" />
                Comparativa por Sucursal
              </h2>
              <button
                type="button"
                onClick={() => jumpToTab('tenants')}
                className="text-[11px] font-semibold text-brand-600 dark:text-brand-400 hover:underline"
              >
                Administrar sedes
              </button>
            </div>

            <div className="space-y-3">
              {tenants.map(t => {
                const sales = t.operations?.salesTodaySoles || 0;
                const pct = Math.round((sales / maxBranchSales) * 100);
                const isCurrent = branchScope === 'branch' && t.id === activeTenant.id;

                return (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => switchTenant(t.id)}
                    className={`w-full p-2.5 rounded-xl text-left transition-colors space-y-1.5 ${
                      isCurrent ? 'saas-option-active' : 'hover:bg-zinc-100/70 dark:hover:bg-zinc-800/50'
                    }`}
                  >
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-medium text-zinc-800 dark:text-zinc-100 flex items-center gap-1.5 truncate">
                        {t.name.replace('Gastro - ', '')}
                        {isCurrent && (
                          <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
                        )}
                      </span>
                      <span className="font-semibold text-zinc-950 dark:text-white tabular-nums">
                        S/ {sales.toLocaleString('es-PE', { minimumFractionDigits: 2 })}
                      </span>
                    </div>
                    <div className="h-1.5 w-full rounded-full bg-zinc-200/70 dark:bg-zinc-800 overflow-hidden">
                      <div
                        className="h-full rounded-full bg-zinc-400 dark:bg-zinc-600 transition-[width] duration-300"
                        style={{
                          width: `${pct}%`,
                          backgroundColor: isCurrent ? customization.primaryColor : undefined,
                        }}
                      />
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="saas-card p-5 space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-zinc-500 dark:text-zinc-400">
                Accesos directos ERP
              </span>
              <span className="text-xs text-zinc-500 dark:text-zinc-400 tabular-nums">12 secciones</span>
            </div>

            <div className="space-y-2">
              {quickShortcuts.map(item => {
                const Icon = item.icon;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => jumpToTab(item.id)}
                    className="w-full group flex items-center justify-between gap-3 p-2.5 rounded-xl saas-option text-left"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <div className="p-1.5 rounded-lg bg-zinc-200/70 dark:bg-zinc-700/70 text-zinc-700 dark:text-zinc-200">
                        <Icon className="h-3.5 w-3.5" />
                      </div>
                      <div className="min-w-0">
                        <span className="text-xs font-semibold text-zinc-900 dark:text-zinc-100 block truncate">
                          {item.label}
                        </span>
                        <span className="text-[11px] text-zinc-500 dark:text-zinc-400 block truncate">
                          {item.desc}
                        </span>
                      </div>
                    </div>
                    <ChevronRight className="h-3.5 w-3.5 text-zinc-400 dark:text-zinc-300 group-hover:translate-x-0.5 transition-transform shrink-0" />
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
