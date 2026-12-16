import React, { useState, useEffect, useMemo } from 'react';
import { Order } from '../../types/catalog';
import {
  KdsColumnColor,
  KdsColumnConfig,
  KdsOrderStatusFilter,
  KdsOrderTypeFilter,
} from '../../types/settings';
import { useOrderCatalog } from '../../context/OrderCatalogContext';
import { useSettings } from '../../context/SettingsContext';
import {
  resolveKdsColumns,
  resolveOperationsWorkflow,
  resolveOrderServiceType,
} from '../../utils/businessVerticals';
import { OrderItemBreakdown } from '../common/OrderItemBreakdown';
import {
  Flame,
  ChefHat,
  Clock,
  CheckCircle2,
  ShoppingBag,
  Bike,
  UtensilsCrossed,
  MapPin,
  Smartphone,
  QrCode,
  Tag,
  Truck,
} from 'lucide-react';

const KDS_COLUMN_STYLES: Record<
  KdsColumnColor,
  {
    header: string;
    title: string;
    icon: string;
    badge: string;
    mobileActive: string;
  }
> = {
  zinc: {
    header: 'bg-zinc-100 dark:bg-zinc-900 border-zinc-200 dark:border-zinc-800',
    title: 'text-zinc-800 dark:text-zinc-200',
    icon: 'text-amber-500',
    badge: 'bg-amber-500/20 text-amber-800 dark:text-amber-300',
    mobileActive: 'bg-zinc-900 text-white dark:bg-white dark:text-zinc-950 shadow-sm',
  },
  amber: {
    header: 'bg-amber-50 dark:bg-amber-950/30 border-amber-300 dark:border-amber-500/30',
    title: 'text-amber-800 dark:text-amber-300',
    icon: 'text-amber-500',
    badge: 'bg-amber-500 text-zinc-950',
    mobileActive: 'bg-amber-500 text-zinc-950 shadow-sm',
  },
  orange: {
    header: 'bg-orange-50 dark:bg-orange-950/30 border-orange-300 dark:border-orange-500/30',
    title: 'text-orange-800 dark:text-orange-300',
    icon: 'text-orange-500',
    badge: 'bg-orange-500 text-white',
    mobileActive: 'bg-orange-500 text-white shadow-sm',
  },
  emerald: {
    header: 'bg-emerald-50 dark:bg-emerald-950/30 border-emerald-300 dark:border-emerald-500/30',
    title: 'text-emerald-800 dark:text-emerald-300',
    icon: 'text-emerald-500',
    badge: 'bg-emerald-500 text-zinc-950',
    mobileActive: 'bg-emerald-500 text-zinc-950 shadow-sm',
  },
  blue: {
    header: 'bg-blue-50 dark:bg-blue-950/30 border-blue-300 dark:border-blue-500/30',
    title: 'text-blue-800 dark:text-blue-300',
    icon: 'text-blue-500',
    badge: 'bg-blue-500 text-white',
    mobileActive: 'bg-blue-600 text-white shadow-sm',
  },
  purple: {
    header: 'bg-purple-50 dark:bg-purple-950/30 border-purple-300 dark:border-purple-500/30',
    title: 'text-purple-800 dark:text-purple-300',
    icon: 'text-purple-500',
    badge: 'bg-purple-600 text-white',
    mobileActive: 'bg-purple-600 text-white shadow-sm',
  },
  teal: {
    header: 'bg-teal-50 dark:bg-teal-950/30 border-teal-300 dark:border-teal-500/30',
    title: 'text-teal-800 dark:text-teal-300',
    icon: 'text-teal-500',
    badge: 'bg-teal-500 text-zinc-950',
    mobileActive: 'bg-teal-500 text-zinc-950 shadow-sm',
  },
  rose: {
    header: 'bg-rose-50 dark:bg-rose-950/30 border-rose-300 dark:border-rose-500/30',
    title: 'text-rose-800 dark:text-rose-300',
    icon: 'text-rose-500',
    badge: 'bg-rose-500 text-white',
    mobileActive: 'bg-rose-500 text-white shadow-sm',
  },
};

const ORDER_TYPE_BADGE_META: Record<
  KdsOrderTypeFilter,
  { label: string; icon: React.ComponentType<{ className?: string }> }
> = {
  mesa: { label: 'Mesa', icon: UtensilsCrossed },
  llevar: { label: 'Llevar', icon: ShoppingBag },
  delivery: { label: 'Delivery', icon: Bike },
};

export const KitchenKDSView: React.FC = () => {
  const { orders, updateOrderStatus } = useOrderCatalog();
  const { activeTenant, branchScope, tenants, customization } = useSettings();
  const workflow = resolveOperationsWorkflow(customization);
  const kdsColumns = useMemo(() => resolveKdsColumns(workflow), [workflow]);
  const [, setTick] = useState(0);
  const [activeMobileColId, setActiveMobileColId] = useState<string>(
    () => kdsColumns[0]?.id || 'kds-col-1'
  );

  // Asegurar que la pestaña móvil activa siempre corresponda a una columna existente
  useEffect(() => {
    if (!kdsColumns.some((c) => c.id === activeMobileColId) && kdsColumns[0]) {
      setActiveMobileColId(kdsColumns[0].id);
    }
  }, [kdsColumns, activeMobileColId]);

  // Live timer tick every 10 seconds to update elapsed badges
  useEffect(() => {
    const timer = setInterval(() => setTick((t) => t + 1), 10000);
    return () => clearInterval(timer);
  }, []);

  // Filter orders for active branch if not consolidated
  const branchOrders = orders.filter((o) => {
    if (branchScope === 'consolidated') return true;
    return o.tenantId === activeTenant.id;
  });

  const otherBranchesActiveCount =
    branchScope === 'branch'
      ? orders.filter(
          (o) =>
            o.tenantId !== activeTenant.id &&
            (o.status === 'recibido' ||
              o.status === 'en_cocina' ||
              o.status === 'en_horno' ||
              o.status === 'listo')
        ).length
      : 0;

  // Retener pedidos con enlace de pago online Culqi pendiente y pedidos QR de mesa hasta que el pago sea confirmado
  const isAwaitingOnlinePayment = (o: Order) =>
    o.paymentStatus === 'pendiente' &&
    ((o.paymentMethod === 'culqi' &&
      Boolean(o.deliveryReference?.includes('Bandeja Omnicanal') || o.channel === 'online')) ||
      (o.channel === 'online' && Boolean(o.tableId || o.tableNumber)));

  const awaitingPaymentCount = branchOrders.filter(
    (o) => o.status === 'recibido' && isAwaitingOnlinePayment(o)
  ).length;

  // Filtrar pedidos para cada columna configurada según estado y modalidad (mesa / llevar / delivery)
  const columnsWithOrders = useMemo(() => {
    return kdsColumns.map((col) => {
      const colOrders = branchOrders.filter((o) => {
        if (o.status === 'recibido' && isAwaitingOnlinePayment(o)) return false;
        if (!col.statuses.includes(o.status as KdsOrderStatusFilter)) return false;
        const serviceType = resolveOrderServiceType(o);
        if (col.orderTypes.length > 0 && !col.orderTypes.includes(serviceType)) return false;
        return true;
      });
      return { col, orders: colOrders };
    });
  }, [kdsColumns, branchOrders]);

  const renderColumnIcon = (col: KdsColumnConfig, iconClass: string) => {
    if (col.orderTypes.length === 1) {
      if (col.orderTypes[0] === 'mesa') return <UtensilsCrossed className={`w-4 h-4 ${iconClass}`} />;
      if (col.orderTypes[0] === 'llevar') return <ShoppingBag className={`w-4 h-4 ${iconClass}`} />;
      if (col.orderTypes[0] === 'delivery') return <Bike className={`w-4 h-4 ${iconClass}`} />;
    }
    if (col.statuses.includes('listo') && col.statuses.length === 1) {
      return <CheckCircle2 className={`w-4 h-4 ${iconClass}`} />;
    }
    if (col.statuses.includes('en_ruta') && col.statuses.length === 1) {
      return <Truck className={`w-4 h-4 ${iconClass}`} />;
    }
    if (col.statuses.includes('en_horno')) {
      return <Flame className={`w-4 h-4 ${iconClass}`} />;
    }
    if (col.statuses.includes('en_cocina')) {
      return <ChefHat className={`w-4 h-4 ${iconClass}`} />;
    }
    return <Clock className={`w-4 h-4 ${iconClass}`} />;
  };

  const desktopGridClass =
    kdsColumns.length === 1
      ? 'md:grid-cols-1'
      : kdsColumns.length === 2
      ? 'md:grid-cols-2'
      : kdsColumns.length === 3
      ? 'md:grid-cols-3'
      : kdsColumns.length === 4
      ? 'md:grid-cols-2 xl:grid-cols-4'
      : 'md:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-5';

  const getBranchShortName = (tenantId: string) => {
    const found = tenants.find((t) => t.id === tenantId);
    return found ? found.name.replace('Gastro - ', '') : tenantId;
  };

  const [nowMs, setNowMs] = useState(() => Date.now());
  useEffect(() => {
    const id = window.setInterval(() => setNowMs(Date.now()), 30000);
    return () => window.clearInterval(id);
  }, []);

  const getElapsedMinutes = (createdAt: string) => {
    const elapsedMs = nowMs - new Date(createdAt).getTime();
    return Math.max(1, Math.floor(elapsedMs / (1000 * 60)));
  };

  const isDeliveryChannel = (order: Order) => resolveOrderServiceType(order) === 'delivery';

  const renderOrderCard = (order: Order) => {
    const elapsed = getElapsedMinutes(order.createdAt);
    const isLate = elapsed > workflow.lateMinutes;
    const isWarning = elapsed > workflow.warningMinutes;
    const isDelivery = isDeliveryChannel(order);

    return (
      <div
        key={order.id}
        className={`bg-white dark:bg-zinc-900 border rounded-2xl p-4 space-y-3 shadow-sm transition-all ${
          isLate
            ? 'border-red-500/80 bg-red-50/40 dark:bg-red-950/20 ring-1 ring-red-500/30'
            : isWarning
            ? 'border-amber-500/80 bg-amber-50/40 dark:bg-amber-950/20 ring-1 ring-amber-500/30'
            : 'border-zinc-200 dark:border-zinc-800'
        }`}
      >
        {/* Card Header: Order Number, Channel, Timer */}
        <div className="flex items-center justify-between gap-2 border-b border-zinc-200 dark:border-zinc-800/80 pb-2.5">
          <div className="flex items-center gap-1.5 flex-wrap">
            <span className="font-black text-sm sm:text-base text-zinc-950 dark:text-white tracking-wider">
              {order.orderNumber}
            </span>
            <span
              className={`px-2 py-0.5 rounded-lg text-[10px] font-black uppercase tracking-wider flex items-center gap-1 whitespace-nowrap shrink-0 ${
                order.channel === 'online' && (order.tableNumber || order.tableId)
                  ? 'bg-teal-100 text-teal-800 dark:bg-teal-500/20 dark:text-teal-300 border border-teal-300 dark:border-teal-500/30'
                  : order.channel === 'online'
                  ? 'bg-purple-100 text-purple-800 dark:bg-purple-500/20 dark:text-purple-300 border border-purple-300 dark:border-purple-500/30'
                  : order.channel === 'pos-delivery'
                  ? 'bg-orange-100 text-orange-800 dark:bg-orange-500/20 dark:text-orange-300 border border-orange-300 dark:border-orange-500/30'
                  : order.channel === 'kiosco-salon' || order.channel === 'kiosco-takeaway'
                  ? 'bg-amber-100 text-amber-900 dark:bg-amber-500/20 dark:text-amber-300 border border-amber-300 dark:border-amber-500/30'
                  : order.channel === 'pos-salon'
                  ? 'bg-blue-100 text-blue-800 dark:bg-blue-500/20 dark:text-blue-300 border border-blue-300 dark:border-blue-500/30'
                  : 'bg-emerald-100 text-emerald-800 dark:bg-emerald-500/20 dark:text-emerald-300 border border-emerald-300 dark:border-emerald-500/30'
              }`}
            >
              {order.channel === 'online' && (order.tableNumber || order.tableId) ? (
                <>
                  <QrCode className="w-3 h-3" /> QR {order.tableNumber || 'Mesa'}
                </>
              ) : order.channel === 'online' ? (
                <>
                  <Bike className="w-3 h-3" /> Web Delivery
                </>
              ) : order.channel === 'pos-delivery' ? (
                <>
                  <Bike className="w-3 h-3" /> POS Delivery
                </>
              ) : order.channel === 'kiosco-salon' ? (
                <>
                  <Smartphone className="w-3 h-3" /> Kiosco Salón
                </>
              ) : order.channel === 'kiosco-takeaway' ? (
                <>
                  <Smartphone className="w-3 h-3" /> Kiosco Llevar
                </>
              ) : order.channel === 'pos-salon' ? (
                <>
                  <UtensilsCrossed className="w-3 h-3" /> {order.tableNumber || 'Salón'}
                </>
              ) : (
                <>
                  <ShoppingBag className="w-3 h-3" /> Para Llevar
                </>
              )}
            </span>

            {branchScope === 'consolidated' && (
              <span className="px-2 py-0.5 rounded-md text-[10px] font-bold bg-zinc-100 dark:bg-zinc-800 text-zinc-700 dark:text-zinc-300 border border-zinc-200 dark:border-zinc-700">
                {getBranchShortName(order.tenantId)}
              </span>
            )}
          </div>

          {/* Live Elapsed Badge */}
          <div
            className={`flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-bold shadow-sm shrink-0 ${
              isLate
                ? 'bg-red-500 text-white animate-pulse'
                : isWarning
                ? 'bg-amber-500 text-zinc-950 font-black'
                : 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border border-emerald-500/30'
            }`}
          >
            <Clock className="w-3 h-3" />
            <span>{elapsed}m</span>
          </div>
        </div>

        {/* Customer / Address preview */}
        <div className="space-y-1">
          <div className="text-xs text-zinc-600 dark:text-zinc-300 flex items-center justify-between gap-2">
            <span className="font-bold text-zinc-900 dark:text-zinc-100 truncate">
              {order.customerName}
            </span>
            <span className="text-zinc-400 text-[11px] shrink-0">
              {new Date(order.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
            </span>
          </div>
          {isDelivery && order.deliveryAddress && (
            <div className="flex items-center gap-1 text-[11px] text-zinc-500 dark:text-zinc-400 truncate">
              <MapPin className="w-3 h-3 text-amber-500 shrink-0" />
              <span className="truncate">{order.deliveryAddress}</span>
            </div>
          )}
        </div>

        {/* Items List for Chefs & Horneros */}
        <div className="space-y-2 pt-0.5">
          {order.items.map((item, idx) => (
            <div
              key={idx}
              className="p-2.5 bg-zinc-50 dark:bg-zinc-950 rounded-xl border border-zinc-200 dark:border-zinc-800/80 space-y-1"
            >
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <span className="w-6 h-6 rounded-lg bg-amber-500 text-zinc-950 font-black text-xs flex items-center justify-center shrink-0">
                    {item.quantity}
                  </span>
                  <span className="font-bold text-xs sm:text-sm text-zinc-900 dark:text-white truncate">
                    {item.productName}
                  </span>
                </div>

                {item.size && (
                  <span className="text-[10px] font-black uppercase px-2 py-0.5 rounded bg-amber-500/15 text-amber-800 dark:text-amber-300 border border-amber-500/30 whitespace-nowrap shrink-0">
                    {item.size.name}{item.size.slices > 0 ? ` (${item.size.slices}c)` : ''}
                  </span>
                )}
              </div>

              {/* Apparel / Retail variant details (talla, color, modelo, SKU) */}
              {item.apparelSelection && (
                <div className="pl-8 pt-0.5 flex flex-wrap gap-1.5">
                  {item.apparelSelection.sizeName && (
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-bold bg-blue-500/15 text-blue-700 dark:text-blue-300 border border-blue-500/30">
                      <Tag className="w-2.5 h-2.5" /> Talla: {item.apparelSelection.sizeName}
                    </span>
                  )}
                  {item.apparelSelection.colorName && (
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-bold bg-zinc-200 dark:bg-zinc-800 text-zinc-800 dark:text-zinc-200">
                      {item.apparelSelection.colorHex && (
                        <span
                          className="w-2.5 h-2.5 rounded-full border border-black/20"
                          style={{ backgroundColor: item.apparelSelection.colorHex }}
                        />
                      )}
                      {item.apparelSelection.colorName}
                    </span>
                  )}
                  {item.apparelSelection.modelName && (
                    <span className="inline-flex items-center px-2 py-0.5 rounded-md text-[10px] font-semibold bg-zinc-100 dark:bg-zinc-800 text-zinc-700 dark:text-zinc-300">
                      {item.apparelSelection.modelName}
                    </span>
                  )}
                  {item.apparelSelection.variantSku && (
                    <span className="inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-mono bg-zinc-100 dark:bg-zinc-800 text-zinc-500 dark:text-zinc-400">
                      SKU: {item.apparelSelection.variantSku}
                    </span>
                  )}
                </div>
              )}

              {/* Half & Half Split Flavors */}
              {item.halfAndHalf && (
                <div className="pl-8 pt-0.5">
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-black bg-zinc-950 text-amber-400 border border-amber-500/40">
                    🍕 1/2 {item.halfAndHalf.firstHalfName} + 1/2 {item.halfAndHalf.secondHalfName}
                  </span>
                </div>
              )}

              {/* Sub-options, incluidos y adicionales compactos para cocina */}
              {((Array.isArray(item.subOptions) && item.subOptions.length > 0) ||
                (Array.isArray(item.extras) && item.extras.length > 0)) && (
                <div className="pl-8 pt-1">
                  <div className="bg-zinc-100/90 dark:bg-zinc-800/80 border border-zinc-200/80 dark:border-zinc-700/70 rounded-lg px-2.5 py-1.5">
                    <OrderItemBreakdown
                      subOptions={item.subOptions}
                      extras={item.extras}
                      variant="kds"
                      showPrices={false}
                    />
                  </div>
                </div>
              )}

              {item.notes && (
                <div className="pl-8 text-[11px] text-amber-700 dark:text-amber-400 font-semibold italic">
                  ⚠️ Nota: &quot;{item.notes}&quot;
                </div>
              )}
            </div>
          ))}
        </div>

        {/* Tactile Action Controls (min-h-[48px] for touch screens & single-line text) */}
        <div className="pt-2 flex items-center gap-2">
          {order.status === 'recibido' && (() => {
            const showStage1 =
              workflow.stage1.enabled && workflow.stage1.actionLabel.trim().length > 0;
            const showStage2 =
              workflow.stage2.enabled && workflow.stage2.actionLabel.trim().length > 0;

            if (!showStage1 && !showStage2) {
              return (
                <button
                  type="button"
                  onClick={() => updateOrderStatus(order.id, 'listo')}
                  className="w-full min-h-[48px] whitespace-nowrap shrink-0 py-2.5 px-4 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-zinc-950 font-black text-xs sm:text-sm flex items-center justify-center gap-2 shadow-sm transition-all active:scale-[0.98]"
                >
                  <CheckCircle2 className="w-4 h-4 shrink-0" />
                  <span>{workflow.readyActionLabel || workflow.readyShortLabel || 'Listo ✅'}</span>
                </button>
              );
            }

            return (
              <>
                {showStage1 && (
                  <button
                    type="button"
                    onClick={() => updateOrderStatus(order.id, 'en_cocina')}
                    className="flex-1 min-h-[48px] whitespace-nowrap shrink-0 py-2.5 px-3 rounded-xl bg-zinc-900 dark:bg-zinc-800 hover:bg-zinc-800 dark:hover:bg-zinc-700 text-white font-black text-xs flex items-center justify-center gap-1.5 shadow-sm transition-all active:scale-[0.98]"
                  >
                    <ChefHat className="w-4 h-4 text-amber-400 shrink-0" />
                    <span>{workflow.stage1.actionLabel}</span>
                  </button>
                )}
                {showStage2 ? (
                  <button
                    type="button"
                    onClick={() => updateOrderStatus(order.id, 'en_horno')}
                    className="flex-1 min-h-[48px] whitespace-nowrap shrink-0 py-2.5 px-3 rounded-xl bg-amber-500 hover:bg-amber-400 text-zinc-950 font-black text-xs flex items-center justify-center gap-1.5 shadow-sm transition-all active:scale-[0.98]"
                  >
                    <Flame className="w-4 h-4 fill-zinc-950 shrink-0" />
                    <span>{workflow.stage2.actionLabel}</span>
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => updateOrderStatus(order.id, 'listo')}
                    className="min-h-[48px] whitespace-nowrap shrink-0 py-2.5 px-3.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-zinc-950 font-black text-xs flex items-center justify-center gap-1.5 shadow-sm transition-all active:scale-[0.98]"
                  >
                    <CheckCircle2 className="w-4 h-4 shrink-0" />
                    <span>{workflow.readyShortLabel}</span>
                  </button>
                )}
              </>
            );
          })()}

          {order.status === 'en_cocina' && (
            workflow.stage2.enabled && (workflow.stage2.fromStage1ActionLabel || workflow.stage2.actionLabel).trim().length > 0 ? (
              <>
                <button
                  type="button"
                  onClick={() => updateOrderStatus(order.id, 'en_horno')}
                  className="flex-1 min-h-[48px] whitespace-nowrap shrink-0 py-2.5 px-3 rounded-xl bg-amber-500 hover:bg-amber-400 text-zinc-950 font-black text-xs flex items-center justify-center gap-1.5 shadow-sm transition-all active:scale-[0.98]"
                >
                  <Flame className="w-4 h-4 fill-zinc-950 shrink-0" />
                  <span>{workflow.stage2.fromStage1ActionLabel || workflow.stage2.actionLabel}</span>
                </button>
                <button
                  type="button"
                  onClick={() => updateOrderStatus(order.id, 'listo')}
                  className="min-h-[48px] whitespace-nowrap shrink-0 py-2.5 px-3.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-zinc-950 font-black text-xs flex items-center justify-center gap-1.5 shadow-sm transition-all active:scale-[0.98]"
                >
                  <CheckCircle2 className="w-4 h-4 shrink-0" />
                  <span>{workflow.readyShortLabel}</span>
                </button>
              </>
            ) : (
              <button
                type="button"
                onClick={() => updateOrderStatus(order.id, 'listo')}
                className="w-full min-h-[48px] whitespace-nowrap shrink-0 py-2.5 px-4 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-zinc-950 font-black text-xs sm:text-sm flex items-center justify-center gap-2 shadow-sm transition-all active:scale-[0.98]"
              >
                <CheckCircle2 className="w-4 h-4 shrink-0" />
                <span>{workflow.readyActionLabel}</span>
              </button>
            )
          )}

          {order.status === 'en_horno' && (
            <button
              type="button"
              onClick={() => updateOrderStatus(order.id, 'listo')}
              className="w-full min-h-[48px] whitespace-nowrap shrink-0 py-2.5 px-4 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-zinc-950 font-black text-xs sm:text-sm flex items-center justify-center gap-2 shadow-sm transition-all active:scale-[0.98]"
            >
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              <span>{workflow.readyActionLabel}</span>
            </button>
          )}

          {order.status === 'listo' &&
            (isDelivery ? (
              <button
                type="button"
                onClick={() => updateOrderStatus(order.id, 'en_ruta')}
                className="saas-btn-primary w-full min-h-[48px] whitespace-nowrap shrink-0 py-2.5 px-4 font-black text-xs sm:text-sm flex items-center justify-center gap-2"
              >
                <Bike className="w-4 h-4 shrink-0" />
                <span>{workflow.deliveryDispatchLabel}</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={() => updateOrderStatus(order.id, 'entregado')}
                className="w-full min-h-[48px] whitespace-nowrap shrink-0 py-2.5 px-4 rounded-xl bg-zinc-900 dark:bg-zinc-800 hover:bg-zinc-800 dark:hover:bg-zinc-700 text-white font-bold text-xs sm:text-sm flex items-center justify-center gap-2 border border-zinc-700 transition-all active:scale-[0.98]"
              >
                <span>{workflow.pickupDispatchLabel}</span>
              </button>
            ))}

          {order.status === 'en_ruta' && (
            <button
              type="button"
              onClick={() => updateOrderStatus(order.id, 'entregado')}
              className="w-full min-h-[48px] whitespace-nowrap shrink-0 py-2.5 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-black text-xs sm:text-sm flex items-center justify-center gap-2 shadow-sm transition-all active:scale-[0.98]"
            >
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              <span>Marcar como Entregado ✅</span>
            </button>
          )}
        </div>
      </div>
    );
  };

  return (
    <div className="max-w-[1600px] mx-auto w-full space-y-4 touch-surface">
      {awaitingPaymentCount > 0 && (
        <div className="flex items-center justify-between gap-3 px-4 py-2.5 rounded-xl bg-amber-500/10 border border-amber-500/25 text-xs text-amber-800 dark:text-amber-300">
          <span className="font-semibold">
            ⏳ {awaitingPaymentCount} pedido(s) de WhatsApp/Online esperando confirmación de pago Culqi — pasarán automáticamente a Recibidos apenas se apruebe el cobro.
          </span>
        </div>
      )}


      {/* Mobile Stage Tabs (Dinámicas según columnas configuradas) */}
      <div className="flex gap-2 overflow-x-auto md:hidden p-1.5 rounded-2xl bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 shadow-sm">
        {columnsWithOrders.map(({ col, orders: colOrders }) => {
          const style = KDS_COLUMN_STYLES[col.color] || KDS_COLUMN_STYLES.zinc;
          const isActive = activeMobileColId === col.id;
          return (
            <button
              key={col.id}
              type="button"
              onClick={() => setActiveMobileColId(col.id)}
              className={`flex-1 min-w-[110px] min-h-[46px] px-2.5 py-2 rounded-xl text-xs font-black flex items-center justify-center gap-1.5 transition-all whitespace-nowrap shrink-0 ${
                isActive ? style.mobileActive : 'text-zinc-600 dark:text-zinc-400'
              }`}
            >
              <span className="truncate max-w-[110px]">{col.title}</span>
              <span className="px-1.5 py-0.5 rounded-full bg-black/15 text-[10px]">
                {colOrders.length}
              </span>
            </button>
          );
        })}
      </div>

      {/* Kanban Dinámico (1 a 5 columnas configurables) */}
      <div className={`grid grid-cols-1 ${desktopGridClass} gap-4 lg:gap-5 items-start`}>
        {columnsWithOrders.map(({ col, orders: colOrders }) => {
          const style = KDS_COLUMN_STYLES[col.color] || KDS_COLUMN_STYLES.zinc;
          const isFilteredByType = col.orderTypes.length > 0 && col.orderTypes.length < 3;

          return (
            <div
              key={col.id}
              className={`space-y-3 ${activeMobileColId !== col.id ? 'hidden md:block' : ''}`}
            >
              <div
                className={`flex items-center justify-between gap-2 p-3 rounded-xl border ${style.header}`}
              >
                <div className="flex items-center gap-2 min-w-0 flex-wrap">
                  <span
                    className={`font-bold text-xs uppercase tracking-wider flex items-center gap-2 truncate ${style.title}`}
                  >
                    {renderColumnIcon(col, style.icon)}
                    <span className="truncate">{col.title}</span>
                  </span>

                  {isFilteredByType && (
                    <div className="flex items-center gap-1">
                      {col.orderTypes.map((typeKey) => {
                        const meta = ORDER_TYPE_BADGE_META[typeKey];
                        const TypeIcon = meta.icon;
                        return (
                          <span
                            key={typeKey}
                            className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-md text-[9px] font-black uppercase bg-white/80 dark:bg-zinc-900/70 text-zinc-700 dark:text-zinc-300 border border-black/10 dark:border-white/10"
                          >
                            <TypeIcon className="w-2.5 h-2.5" />
                            {meta.label}
                          </span>
                        );
                      })}
                    </div>
                  )}
                </div>

                <span
                  className={`px-2.5 py-0.5 rounded-full text-xs font-black shrink-0 ${style.badge}`}
                >
                  {colOrders.length}
                </span>
              </div>

              <div className="space-y-3 min-h-[260px] md:min-h-[420px]">
                {colOrders.length === 0 ? (
                  <div className="p-8 text-center text-zinc-500 dark:text-zinc-400 text-xs border border-dashed border-zinc-300 dark:border-zinc-800 rounded-2xl bg-white/60 dark:bg-zinc-900/50">
                    {col.emptyText || 'No hay pedidos en esta columna'}
                  </div>
                ) : (
                  colOrders.map(renderOrderCard)
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};
