import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  CheckCircle2,
  ChefHat,
  Clock,
  Download,
  Flame,
  Loader2,
  MapPin,
  PackageCheck,
  RefreshCw,
  ShoppingBag,
  Truck,
  XCircle,
} from 'lucide-react';
import { Order, OrderStatus } from '../../types/catalog';
import { buildOrderItemBreakdown } from '../../utils/orderItemSummary';
import { cleanDeliveryReference, getThermalConfig, resolveLiveBusinessProfile, stripEmojis } from '../../utils/thermalPrinter';
import { generateOrderTicketImageDataUrl } from '../../utils/ticketImageGenerator';

interface PublicOrderViewProps {
  orderNumber: string;
}

const STATUS_STEPS: Array<{
  key: OrderStatus;
  label: string;
  desc: string;
  icon: React.FC<{ className?: string }>;
}> = [
  { key: 'recibido', label: 'Recibido', desc: 'Tu pedido fue confirmado', icon: ShoppingBag },
  { key: 'en_cocina', label: 'En cocina', desc: 'Estamos preparando tu orden', icon: ChefHat },
  { key: 'en_horno', label: 'En horno', desc: 'Horneando al momento', icon: Flame },
  { key: 'listo', label: 'Listo', desc: 'Empacado y listo para entrega', icon: PackageCheck },
  { key: 'en_ruta', label: 'En ruta', desc: 'El motorizado va en camino', icon: Truck },
  { key: 'entregado', label: 'Entregado', desc: '¡Buen provecho!', icon: CheckCircle2 },
];

const PAYMENT_LABELS: Record<string, string> = {
  yape: 'Yape',
  yape_plin: 'Yape / Plin',
  plin: 'Plin',
  tarjeta: 'Tarjeta',
  culqi: 'Tarjeta / Culqi',
  mercadopago: 'Mercado Pago',
  flow: 'Flow Perú',
  culqi_card: 'Tarjeta Culqi',
  culqi_yape: 'Yape Culqi',
  efectivo: 'Efectivo',
  transferencia: 'Transferencia',
  mixto: 'Mixto',
};

const CHANNEL_LABELS: Record<string, string> = {
  pos: 'POS SALÓN',
  online: 'TIENDA WEB',
  whatsapp: 'WHATSAPP',
  kiosko: 'KIOSKO',
  delivery: 'DELIVERY',
};

export const PublicOrderView: React.FC<PublicOrderViewProps> = ({ orderNumber }) => {
  const [order, setOrder] = useState<Order | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [downloading, setDownloading] = useState(false);

  const verificationKey = useMemo(() => {
    if (typeof window === 'undefined') return '';
    return new URLSearchParams(window.location.search).get('k') || '';
  }, []);

  const fetchOrder = useCallback(
    async (silent = false) => {
      if (!silent) setLoading(true);
      else setRefreshing(true);

      const normTarget = orderNumber.replace(/^#/, '').trim().toUpperCase();
      try {
        const qs = new URLSearchParams({
          public_order: normTarget,
          ...(verificationKey ? { k: verificationKey } : {}),
        });
        const resp = await fetch(`/api/orders.php?${qs.toString()}`);
        const data = await resp.json().catch(() => null);
        if (resp.ok && data?.success && data?.data) {
          setOrder(data.data as Order);
          setError(null);
          return;
        }
      } catch {
        // Fallback a localStorage si está en entorno local sin PHP
      } finally {
        setLoading(false);
        setRefreshing(false);
      }

      try {
        const raw = localStorage.getItem('kh_orders_list');
        if (raw) {
          const parsed = JSON.parse(raw) as Order[];
          const localMatch = Array.isArray(parsed)
            ? parsed.find(
                (o) =>
                  String(o.orderNumber || '').replace(/^#/, '').toUpperCase() === normTarget ||
                  String(o.id || '').toUpperCase() === normTarget
              )
            : null;
          if (localMatch) {
            setOrder(localMatch);
            setError(null);
            return;
          }
        }
      } catch {
        // ignore
      }

      setError('No encontramos este pedido o el enlace ya expiró.');
    },
    [orderNumber, verificationKey]
  );

  useEffect(() => {
    void fetchOrder(false);
  }, [fetchOrder]);

  useEffect(() => {
    if (!order || order.status === 'entregado' || order.status === 'cancelado') return;
    const timer = window.setInterval(() => {
      void fetchOrder(true);
    }, 12000);
    return () => window.clearInterval(timer);
  }, [order, fetchOrder]);

  const handleDownloadTicket = async () => {
    if (!order || downloading) return;
    setDownloading(true);
    try {
      const dataUrl = await generateOrderTicketImageDataUrl(order);
      if (dataUrl) {
        const a = document.createElement('a');
        a.href = dataUrl;
        a.download = `ticket-${String(order.orderNumber || 'pedido').replace(/^#/, '')}.jpg`;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
      }
    } finally {
      setDownloading(false);
    }
  };

  const ticketCfg = useMemo(() => getThermalConfig(), []);
  const liveBiz = useMemo(() => resolveLiveBusinessProfile(order?.tenantId), [order?.tenantId]);

  if (loading) {
    return (
      <div className="min-h-screen bg-zinc-100 flex flex-col items-center justify-center p-6 text-zinc-700">
        <Loader2 className="w-8 h-8 animate-spin text-zinc-900 mb-3" />
        <p className="text-sm font-semibold">Cargando detalle de tu pedido...</p>
      </div>
    );
  }

  if (error || !order) {
    return (
      <div className="min-h-screen bg-zinc-100 flex flex-col items-center justify-center p-6 text-center">
        <div className="max-w-sm w-full bg-white rounded-2xl border border-zinc-200 p-6 shadow-xs">
          <XCircle className="w-10 h-10 text-rose-500 mx-auto mb-3" />
          <h1 className="text-base font-extrabold text-zinc-900">Pedido no encontrado</h1>
          <p className="text-xs text-zinc-500 mt-1.5">{error || 'Verifica el número de pedido.'}</p>
          <button
            type="button"
            onClick={() => void fetchOrder(false)}
            className="mt-4 w-full py-2.5 px-4 rounded-xl bg-zinc-900 text-white text-xs font-bold"
          >
            Reintentar
          </button>
        </div>
      </div>
    );
  }

  const r = ticketCfg.receipt;
  const resolvedBrand = stripEmojis(r.businessName?.trim() || liveBiz.brandName || 'PIZZA KHALESSI');
  const resolvedRuc = stripEmojis(r.ruc?.trim() || liveBiz.ruc || '');
  const resolvedAddress = stripEmojis(r.address?.trim() || liveBiz.address || '');
  const resolvedPhone = stripEmojis(r.phone?.trim() || liveBiz.phone || '');
  const orderNum = String(order.orderNumber || '').startsWith('#')
    ? String(order.orderNumber)
    : `#${order.orderNumber}`;
  const channelLabel = CHANNEL_LABELS[order.channel] || String(order.channel || 'TIENDA WEB').toUpperCase();
  const dateStr = new Date(order.createdAt || Date.now()).toLocaleString('es-PE', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
  const paymentLabel = order.paymentMethod ? PAYMENT_LABELS[order.paymentMethod] || order.paymentMethod : '';
  const payStatusLabel =
    order.paymentStatus === 'pagado' ? 'Pagado' : order.paymentStatus === 'pendiente' ? 'Pendiente' : '';

  const subtotal = order.subtotal ?? Math.max(0, order.total - (order.deliveryFee || 0));
  const opGravada = order.total / 1.18;
  const igvAmount = order.total - opGravada;

  const activeIdx = STATUS_STEPS.findIndex((s) => s.key === order.status);
  const currentStep = activeIdx >= 0 ? STATUS_STEPS[activeIdx] : STATUS_STEPS[0];

  return (
    <div className="min-h-screen bg-zinc-100 py-5 px-3 sm:px-4">
      <div className="max-w-md mx-auto space-y-4">
        {/* Barra superior de estado en vivo */}
        <div className="bg-white rounded-2xl border border-zinc-200/90 p-4 shadow-xs">
          <div className="flex items-center justify-between gap-2">
            <div>
              <span className="text-[11px] font-bold uppercase tracking-wider text-zinc-400">
                Seguimiento en vivo
              </span>
              <h1 className="text-lg font-black text-zinc-950 tracking-tight">
                Pedido {orderNum}
              </h1>
            </div>
            <button
              type="button"
              onClick={() => void fetchOrder(true)}
              disabled={refreshing}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-zinc-100 hover:bg-zinc-200 text-zinc-800 text-xs font-bold transition-colors"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin' : ''}`} />
              <span>Actualizar</span>
            </button>
          </div>

          {order.status === 'cancelado' ? (
            <div className="mt-3 p-3 rounded-xl bg-rose-50 border border-rose-200 flex items-center gap-2.5 text-rose-700">
              <XCircle className="w-5 h-5 shrink-0" />
              <div>
                <p className="text-xs font-extrabold">Pedido cancelado</p>
                <p className="text-[11px] opacity-85">Contáctanos por WhatsApp si necesitas ayuda.</p>
              </div>
            </div>
          ) : (
            <>
              <div className="mt-3 p-3 rounded-xl bg-emerald-50 border border-emerald-200/80 flex items-center gap-3">
                <div className="w-9 h-9 rounded-full bg-emerald-600 text-white flex items-center justify-center shrink-0">
                  <currentStep.icon className="w-4 h-4" />
                </div>
                <div className="min-w-0">
                  <p className="text-xs font-extrabold text-emerald-950">{currentStep.label}</p>
                  <p className="text-[11px] text-emerald-800">{currentStep.desc}</p>
                  {order.status === 'en_ruta' && (order as Order & { assignedDriverName?: string }).assignedDriverName && (
                    <p className="text-[11px] font-bold text-emerald-900 mt-0.5">
                      Motorizado: {(order as Order & { assignedDriverName?: string }).assignedDriverName}
                    </p>
                  )}
                </div>
              </div>

              {/* Barra de progreso compacta */}
              <div className="mt-3 grid grid-cols-6 gap-1">
                {STATUS_STEPS.map((st, idx) => {
                  const done = idx <= (activeIdx >= 0 ? activeIdx : 0);
                  return (
                    <div key={st.key} className="flex flex-col items-center gap-1">
                      <div
                        className={`h-1.5 w-full rounded-full transition-colors ${
                          done ? 'bg-emerald-600' : 'bg-zinc-200'
                        }`}
                      />
                      <span
                        className={`text-[9px] font-bold text-center leading-tight ${
                          done ? 'text-zinc-900' : 'text-zinc-400'
                        }`}
                      >
                        {st.label}
                      </span>
                    </div>
                  );
                })}
              </div>
            </>
          )}
        </div>

        {/* Ticket Digital con el diseño del sistema */}
        <div className="bg-white rounded-2xl border border-zinc-200/90 p-5 shadow-xs text-zinc-900">
          {/* Cabecera negocio */}
          <div className="text-center mb-4">
            {r.showLogo && liveBiz.logoUrl && (
              <img
                src={liveBiz.logoUrl}
                alt={resolvedBrand}
                className="h-12 max-w-[140px] object-contain mx-auto mb-2 grayscale contrast-125"
              />
            )}
            <h2 className="text-lg font-black uppercase tracking-tight">{resolvedBrand}</h2>
            {resolvedRuc && <p className="text-[11px] font-bold mt-0.5">{resolvedRuc}</p>}
            {liveBiz.branchName && (
              <p className="text-[11px] font-bold mt-0.5">Sede: {stripEmojis(liveBiz.branchName)}</p>
            )}
            {resolvedAddress && <p className="text-[10.5px] text-zinc-600 mt-0.5">{resolvedAddress}</p>}
            {resolvedPhone && <p className="text-[10.5px] text-zinc-600 mt-0.5">{resolvedPhone}</p>}
          </div>

          {/* Caja de datos del pedido */}
          <div className="border-2 border-zinc-900 rounded-xl p-3 mb-4 text-[11.5px] space-y-1">
            <div className="flex items-center justify-between pb-2 mb-2 border-b border-dashed border-zinc-400">
              <span className="text-sm font-black tracking-tight tabular-nums">{orderNum}</span>
              <span className="px-2.5 py-0.5 rounded-full bg-zinc-900 text-white text-[10px] font-extrabold tracking-wide">
                {channelLabel}
              </span>
            </div>
            <div className="flex justify-between gap-2">
              <span className="text-zinc-500 font-semibold">Fecha</span>
              <span className="font-bold tabular-nums text-right">{dateStr}</span>
            </div>
            {order.customerName && (
              <div className="flex justify-between gap-2">
                <span className="text-zinc-500 font-semibold">Cliente</span>
                <span className="font-bold text-right">
                  {order.customerName}
                  {order.customerDni ? ` · ${order.customerDni}` : ''}
                </span>
              </div>
            )}
            {order.customerPhone && (
              <div className="flex justify-between gap-2">
                <span className="text-zinc-500 font-semibold">Teléfono</span>
                <span className="font-bold tabular-nums text-right">{order.customerPhone}</span>
              </div>
            )}
            {paymentLabel && (
              <div className="flex justify-between gap-2">
                <span className="text-zinc-500 font-semibold">Pago</span>
                <span className="font-bold text-right">
                  {paymentLabel}
                  {payStatusLabel ? ` · ${payStatusLabel}` : ''}
                </span>
              </div>
            )}
            {(order.flowReference || order.mercadoPagoReference || order.culqiReference) && (
              <p className="text-[10.5px] text-zinc-600 pt-0.5">
                <span className="font-semibold">Ref. pago:</span> {order.flowReference || order.mercadoPagoReference || order.culqiReference}
              </p>
            )}
            {order.deliveryAddress && (
              <p className="text-[11px] pt-1 flex items-start gap-1">
                <MapPin className="w-3.5 h-3.5 shrink-0 mt-0.5 text-zinc-600" />
                <span>
                  <span className="font-semibold text-zinc-500">Dirección: </span>
                  <span className="font-semibold">{order.deliveryAddress}</span>
                </span>
              </p>
            )}
            {order.deliveryReference && cleanDeliveryReference(order.deliveryReference) && (
              <p className="text-[10.5px] text-zinc-600 break-words">
                <span className="font-semibold">Ref.:</span>{' '}
                {cleanDeliveryReference(order.deliveryReference)}
              </p>
            )}
          </div>

          {/* Tabla de ítems */}
          <div className="border-b-2 border-zinc-900 pb-1.5 mb-2 flex justify-between text-[10px] font-extrabold uppercase tracking-wider">
            <span>Detalle</span>
            <span>Importe</span>
          </div>

          <div className="divide-y divide-dashed divide-zinc-300">
            {(order.items || []).map((item, idx) => {
              const bd = buildOrderItemBreakdown(item);
              const qty = Math.max(1, Number(item.quantity) || 1);
              const lineTotal = Number(item.totalPrice || item.unitPrice * qty);
              const additionalsTotal = bd.additionalItems.reduce(
                (acc, a) => acc + Number(a.price || 0) * qty,
                0
              );
              const showSplit = additionalsTotal > 0 && lineTotal >= additionalsTotal;
              const baseLineTotal = showSplit
                ? Number((lineTotal - additionalsTotal).toFixed(2))
                : lineTotal;
              return (
                <div key={item.itemId || idx} className="py-2.5 text-[12px]">
                  <div className="flex justify-between gap-3 items-start">
                    <div className="min-w-0">
                      <p className="font-extrabold leading-snug">
                        <span className="tabular-nums mr-1">{qty}x</span>
                        {item.productName}
                        {item.size ? (
                          <span className="text-[10.5px] font-semibold text-zinc-600"> ({item.size.name})</span>
                        ) : null}
                      </p>
                      {item.halfAndHalf && (
                        <p className="text-[10.5px] text-zinc-600 pl-2 mt-0.5">
                          ½ {item.halfAndHalf.firstHalfName} + ½ {item.halfAndHalf.secondHalfName}
                        </p>
                      )}
                      {bd.groupedSelections.length > 0 && (
                        <div className="pl-2 mt-1 space-y-0.5 text-[10.5px] text-zinc-700">
                          {bd.groupedSelections.map((g, gi) => (
                            <p key={gi}>
                              <strong>{stripEmojis(g.groupName)}:</strong>{' '}
                              {g.items
                                .map(
                                  (x) =>
                                    `${stripEmojis(x.label)}${
                                      !showSplit && x.priceDelta > 0
                                        ? ` (+S/ ${x.priceDelta.toFixed(2)})`
                                        : ''
                                    }`
                                )
                                .join(' · ')}
                            </p>
                          ))}
                        </div>
                      )}
                      {bd.includedItems.length > 0 && (
                        <p className="pl-2 mt-0.5 text-[10.5px] text-zinc-700">
                          <strong>Incluye:</strong>{' '}
                          {bd.includedItems.map((x) => stripEmojis(x.label)).join(' + ')}
                        </p>
                      )}
                    </div>
                    <span className="shrink-0 font-extrabold text-[12px] tabular-nums">
                      S/ {baseLineTotal.toFixed(2)}
                    </span>
                  </div>

                  {bd.additionalItems.length > 0 && (
                    <div className="pl-2 mt-1.5 space-y-0.5 text-[10.5px] text-zinc-700">
                      <p className="font-extrabold text-zinc-900">+ Adicionales:</p>
                      {bd.additionalItems.map((a, ai) => {
                        const addAmount = Number(a.price || 0) * qty;
                        return (
                          <div key={ai} className="flex justify-between gap-3 items-baseline pl-2">
                            <span className="min-w-0">
                              · {a.quantity > 1 ? `${a.quantity}x ` : ''}
                              {stripEmojis(a.label)}
                            </span>
                            {addAmount > 0 && (
                              <span className="shrink-0 font-bold text-zinc-900 tabular-nums">
                                S/ {addAmount.toFixed(2)}
                              </span>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  )}

                  {item.notes && (
                    <p className="text-[10.5px] italic text-zinc-500 pl-2 mt-1">Nota: {item.notes}</p>
                  )}
                </div>
              );
            })}
          </div>

          {/* Totales en orden claro */}
          <div className="mt-3 pt-2 border-t border-zinc-200 space-y-1 text-xs tabular-nums">
            <div className="flex justify-between">
              <span className="text-zinc-600">Subtotal</span>
              <span className="font-bold">S/ {subtotal.toFixed(2)}</span>
            </div>
            {order.deliveryFee !== undefined && order.deliveryFee > 0 && (
              <div className="flex justify-between">
                <span className="text-zinc-600">Delivery</span>
                <span className="font-bold">S/ {order.deliveryFee.toFixed(2)}</span>
              </div>
            )}
            {order.discount !== undefined && order.discount > 0 && (
              <div className="flex justify-between">
                <span className="text-zinc-600">Descuento</span>
                <span className="font-bold">- S/ {order.discount.toFixed(2)}</span>
              </div>
            )}
            {r.showIgvBreakdown && (
              <>
                <div className="flex justify-between text-[11px] text-zinc-500">
                  <span>Op. Gravada</span>
                  <span>S/ {opGravada.toFixed(2)}</span>
                </div>
                <div className="flex justify-between text-[11px] text-zinc-500">
                  <span>IGV (18%)</span>
                  <span>S/ {igvAmount.toFixed(2)}</span>
                </div>
              </>
            )}

            <div className="flex justify-between items-center bg-zinc-950 text-white rounded-xl px-3.5 py-2.5 mt-2 text-sm font-black">
              <span>TOTAL A PAGAR</span>
              <span>S/ {Number(order.total || 0).toFixed(2)}</span>
            </div>
          </div>

          {r.footerMessage && (
            <p className="mt-4 pt-3 border-t border-dashed border-zinc-300 text-center text-[11px] font-bold text-zinc-800">
              {stripEmojis(r.footerMessage)}
            </p>
          )}
        </div>

        {/* Botón para descargar imagen del ticket */}
        <button
          type="button"
          onClick={() => void handleDownloadTicket()}
          disabled={downloading}
          className="w-full py-3 px-4 rounded-xl bg-white border border-zinc-200 hover:bg-zinc-50 text-zinc-900 text-xs font-extrabold flex items-center justify-center gap-2 shadow-2xs"
        >
          {downloading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Download className="w-4 h-4" />}
          <span>Descargar ticket en imagen</span>
        </button>

        <p className="text-center text-[10.5px] text-zinc-400 flex items-center justify-center gap-1 pb-4">
          <Clock className="w-3 h-3" />
          <span>Esta vista se actualiza automáticamente cada 12 segundos</span>
        </p>
      </div>
    </div>
  );
};
