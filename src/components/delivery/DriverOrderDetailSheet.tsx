import React, { useCallback, useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import {
  ArrowLeft,
  Bike,
  Clock,
  Copy,
  ExternalLink,
  MapPin,
  Navigation,
  PackageCheck,
  Phone,
  Store,
  X,
} from 'lucide-react';
import { Order } from '../../types/catalog';
import { OrderMiniMapPreview } from './OrderMiniMapPreview';
import { OrderItemBreakdown } from '../common/OrderItemBreakdown';

interface DriverOrderDetailSheetProps {
  order: Order | null;
  exactCoords: [number, number] | null;
  stopNumber?: number | null;
  distanceBadge?: string | null;
  orderBranch: string;
  elapsedLabel: string;
  statusText: string;
  statusPillClass: string;
  paymentLabel: string;
  paymentClass: string;
  PaymentIcon: React.ComponentType<{ className?: string }>;
  isTakeaway: boolean;
  isReadyToPick: boolean;
  isInKitchen: boolean;
  isMineInRoute: boolean;
  isOtherInRoute: boolean;
  darkMap: boolean;
  onClose: () => void;
  onCopyCoords: (coordsText: string) => void;
  onOpenGoogleMaps: () => void;
  onOpenWaze: () => void;
  onTakeOrder: () => void;
  onOpenRouteMap: () => void;
  onOpenProofPhoto?: () => void;
}

function formatOrderCode(orderNumber: string): string {
  const clean = String(orderNumber || '').replace(/^#+/, '');
  return `#${clean}`;
}

export const DriverOrderDetailSheet: React.FC<DriverOrderDetailSheetProps> = ({
  order,
  exactCoords,
  stopNumber,
  distanceBadge,
  orderBranch,
  elapsedLabel,
  statusText,
  statusPillClass,
  paymentLabel,
  paymentClass,
  PaymentIcon,
  isTakeaway,
  isReadyToPick,
  isInKitchen,
  isMineInRoute,
  isOtherInRoute,
  darkMap,
  onClose,
  onCopyCoords,
  onOpenGoogleMaps,
  onOpenWaze,
  onTakeOrder,
  onOpenRouteMap,
  onOpenProofPhoto,
}) => {
  const sheetRef = useRef<HTMLDivElement>(null);
  const backdropRef = useRef<HTMLDivElement>(null);
  const scrollBodyRef = useRef<HTMLDivElement>(null);

  const dragAxisRef = useRef<'none' | 'y' | 'x'>('none');
  const startXRef = useRef(0);
  const startYRef = useRef(0);
  const startTimeRef = useRef(0);
  const currentOffsetRef = useRef(0);
  const isDismissingRef = useRef(false);

  // Close on Escape key
  useEffect(() => {
    if (!order) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [order, onClose]);

  const resetTransform = useCallback(() => {
    const sheet = sheetRef.current;
    const backdrop = backdropRef.current;
    if (sheet) {
      sheet.style.transition = 'transform 260ms cubic-bezier(0.32, 0.72, 0, 1)';
      sheet.style.transform = 'translate3d(0, 0, 0)';
    }
    if (backdrop) {
      backdrop.style.transition = 'opacity 260ms cubic-bezier(0.32, 0.72, 0, 1)';
      backdrop.style.opacity = '1';
    }
  }, []);

  const animateOutAndClose = useCallback(
    (axis: 'x' | 'y') => {
      if (isDismissingRef.current) return;
      isDismissingRef.current = true;
      const sheet = sheetRef.current;
      const backdrop = backdropRef.current;
      if (sheet) {
        sheet.style.transition = 'transform 220ms cubic-bezier(0.32, 0.72, 0, 1)';
        sheet.style.transform =
          axis === 'x' ? 'translate3d(100%, 0, 0)' : 'translate3d(0, 100%, 0)';
      }
      if (backdrop) {
        backdrop.style.transition = 'opacity 200ms ease-out';
        backdrop.style.opacity = '0';
      }
      window.setTimeout(() => {
        isDismissingRef.current = false;
        onClose();
      }, 210);
    },
    [onClose]
  );

  const handleTouchStart = useCallback((e: React.TouchEvent) => {
    if (e.touches.length !== 1 || isDismissingRef.current) return;
    const touch = e.touches[0];
    startXRef.current = touch.clientX;
    startYRef.current = touch.clientY;
    startTimeRef.current = performance.now();
    currentOffsetRef.current = 0;
    dragAxisRef.current = 'none';
  }, []);

  const handleTouchMove = useCallback((e: React.TouchEvent) => {
    if (e.touches.length !== 1 || isDismissingRef.current) return;
    const touch = e.touches[0];
    const dx = touch.clientX - startXRef.current;
    const dy = touch.clientY - startYRef.current;

    if (dragAxisRef.current === 'none') {
      // Lock to edge-swipe-right if started near left edge (<= 38px)
      if (startXRef.current <= 38 && dx > 10 && dx > Math.abs(dy) * 1.2) {
        dragAxisRef.current = 'x';
      } else if (dy > 8 && dy > Math.abs(dx) * 1.15) {
        // Lock to swipe-down only if body is at top (scrollTop <= 1)
        const scrollTop = scrollBodyRef.current?.scrollTop ?? 0;
        if (scrollTop <= 1) {
          dragAxisRef.current = 'y';
        } else {
          return;
        }
      } else {
        return;
      }
    }

    const sheet = sheetRef.current;
    const backdrop = backdropRef.current;
    if (!sheet) return;

    sheet.style.transition = 'none';
    if (backdrop) backdrop.style.transition = 'none';

    if (dragAxisRef.current === 'y') {
      const offset = Math.max(0, dy);
      currentOffsetRef.current = offset;
      sheet.style.transform = `translate3d(0, ${offset}px, 0)`;
      if (backdrop) {
        const progress = Math.min(1, offset / Math.max(240, sheet.offsetHeight || 420));
        backdrop.style.opacity = String(Math.max(0, 1 - progress * 0.9));
      }
    } else if (dragAxisRef.current === 'x') {
      const offset = Math.max(0, dx);
      currentOffsetRef.current = offset;
      sheet.style.transform = `translate3d(${offset}px, 0, 0)`;
      if (backdrop) {
        const progress = Math.min(1, offset / Math.max(240, window.innerWidth || 390));
        backdrop.style.opacity = String(Math.max(0, 1 - progress * 0.9));
      }
    }
  }, []);

  const handleTouchEnd = useCallback(() => {
    const axis = dragAxisRef.current;
    dragAxisRef.current = 'none';
    if (axis === 'none' || isDismissingRef.current) return;

    const distance = currentOffsetRef.current;
    const elapsed = Math.max(1, performance.now() - startTimeRef.current);
    const velocity = distance / elapsed; // px/ms

    const threshold = axis === 'x' ? 84 : 96;
    if (distance >= threshold || (distance >= 28 && velocity >= 0.45)) {
      animateOutAndClose(axis);
    } else {
      resetTransform();
    }
    currentOffsetRef.current = 0;
  }, [animateOutAndClose, resetTransform]);

  if (!order) return null;

  const itemsCount = order.items.reduce((sum, it) => sum + (it.quantity || 1), 0);
  const cleanPhone = (order.customerPhone || '').replace(/[^\d+]/g, '');
  const coordsText = exactCoords
    ? `${exactCoords[0].toFixed(6)}, ${exactCoords[1].toFixed(6)}`
    : null;

  return createPortal(
    <div
      className="fixed inset-0 z-[120] flex items-end sm:items-center justify-center sm:p-4 select-none [-webkit-tap-highlight-color:transparent]"
      role="dialog"
      aria-modal="true"
      aria-label={`Detalle de pedido ${formatOrderCode(order.orderNumber)}`}
    >
      {/* Backdrop vinculado 1:1 al gesto */}
      <div
        ref={backdropRef}
        onClick={() => animateOutAndClose('y')}
        className="absolute inset-0 bg-black/45 backdrop-blur-[2px] transition-opacity duration-200"
      />

      {/* Sheet M3 */}
      <div
        ref={sheetRef}
        onTouchStart={handleTouchStart}
        onTouchMove={handleTouchMove}
        onTouchEnd={handleTouchEnd}
        onTouchCancel={handleTouchEnd}
        className="relative w-full sm:max-w-md max-h-[90dvh] rounded-t-[28px] sm:rounded-[28px] bg-[#F8FAFD] dark:bg-[#171A21] border-t sm:border border-black/8 dark:border-white/10 shadow-2xl flex flex-col overflow-hidden will-change-transform animate-in slide-in-from-bottom-4 duration-200"
      >
        {/* Drag Handle M3 + Top App Bar del Card */}
        <div className="shrink-0 px-4 pt-2.5 pb-2.5 bg-white dark:bg-[#1C2029] border-b border-black/5 dark:border-white/6 touch-none">
          <div className="w-9 h-1 rounded-full bg-zinc-300 dark:bg-zinc-600 mx-auto mb-2.5" />
          <div className="flex items-center justify-between gap-2">
            <button
              type="button"
              onClick={() => animateOutAndClose('y')}
              className="carta-m3-press h-9 px-3 -ml-1 rounded-full bg-[#EEF2F8] dark:bg-zinc-800 text-zinc-800 dark:text-zinc-100 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <ArrowLeft className="w-4 h-4 shrink-0" />
              <span>Volver</span>
            </button>

            <div className="flex items-center gap-1.5 min-w-0">
              <span className="text-sm font-black text-zinc-950 dark:text-white tabular-nums">
                {formatOrderCode(order.orderNumber)}
              </span>
              <span
                className={`px-2 py-0.5 rounded-full text-[10px] font-extrabold bg-[#EEF2F8] dark:bg-zinc-800 ${statusPillClass}`}
              >
                {statusText}
              </span>
            </div>

            <button
              type="button"
              onClick={() => animateOutAndClose('y')}
              aria-label="Cerrar detalle"
              className="carta-m3-press w-9 h-9 rounded-full bg-[#EEF2F8] dark:bg-zinc-800 text-zinc-600 dark:text-zinc-300 inline-flex items-center justify-center cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Contenido desplazable */}
        <div
          ref={scrollBodyRef}
          className="flex-1 overflow-y-auto overscroll-contain touch-pan-y"
        >
          {/* Minimapa amplio con Maps / Waze / Copiar GPS */}
          <OrderMiniMapPreview
            variant="detail"
            coords={exactCoords}
            stopNumber={stopNumber}
            distanceBadge={distanceBadge}
            statusLabel={statusText}
            statusPillClass={statusPillClass}
            onCopyCoords={onCopyCoords}
            onOpenGoogleMaps={onOpenGoogleMaps}
            onOpenWaze={onOpenWaze}
            darkMap={darkMap}
          />

          <div className="p-4 space-y-3.5">
            {/* Cliente + Total + Pago */}
            <div className="p-3.5 rounded-[22px] bg-white dark:bg-[#1C2029] border border-black/5 dark:border-white/6 flex items-start justify-between gap-3">
              <div className="min-w-0 space-y-1">
                <h2 className="text-base font-extrabold text-zinc-950 dark:text-white leading-tight truncate">
                  {order.customerName}
                </h2>
                <div className="flex items-center gap-2 flex-wrap text-[11px] font-semibold text-zinc-500 dark:text-zinc-400">
                  <span className="inline-flex items-center gap-1">
                    <Clock className="w-3.5 h-3.5 shrink-0" />
                    Hace {elapsedLabel}
                  </span>
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[#EEF2F8] dark:bg-zinc-800 text-zinc-700 dark:text-zinc-300 text-[10px] font-bold">
                    <Store className="w-3 h-3 shrink-0" />
                    {orderBranch}
                  </span>
                </div>
              </div>

              <div className="text-right shrink-0">
                <p className="text-lg font-black text-zinc-950 dark:text-white tabular-nums leading-none">
                  S/ {order.total.toFixed(2)}
                </p>
                <span
                  className={`inline-flex items-center gap-1 mt-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-bold ${paymentClass}`}
                >
                  <PaymentIcon className="w-3 h-3 shrink-0" />
                  {paymentLabel}
                </span>
              </div>
            </div>

            {/* Dirección completa + Referencia */}
            <div className="p-3.5 rounded-[22px] bg-white dark:bg-[#1C2029] border border-black/5 dark:border-white/6 space-y-2">
              <div className="flex items-start gap-2.5">
                <div className="w-8 h-8 rounded-full bg-rose-500/12 text-rose-600 dark:text-rose-400 flex items-center justify-center shrink-0 mt-0.5">
                  <MapPin className="w-4 h-4" />
                </div>
                <div className="min-w-0 flex-1">
                  <p className="text-[11px] font-bold uppercase tracking-wide text-zinc-400 dark:text-zinc-500">
                    Dirección de entrega
                  </p>
                  <p className="text-[13px] font-bold text-zinc-900 dark:text-zinc-100 leading-snug mt-0.5">
                    {isTakeaway
                      ? `Recojo en ${orderBranch}`
                      : order.deliveryAddress || 'Sin dirección especificada'}
                  </p>
                  {order.deliveryReference && (
                    <p className="text-xs text-zinc-600 dark:text-zinc-400 mt-1 break-words">
                      Ref: {order.deliveryReference}
                    </p>
                  )}
                </div>
              </div>

              {/* Acciones rápidas M3 tonales */}
              <div className="grid grid-cols-3 gap-2 pt-1">
                <button
                  type="button"
                  onClick={onOpenGoogleMaps}
                  className="carta-m3-press h-10 rounded-2xl bg-[#EEF2F8] dark:bg-zinc-800 text-zinc-900 dark:text-white text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <Navigation className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400 shrink-0" />
                  <span>Maps</span>
                </button>
                <button
                  type="button"
                  onClick={onOpenWaze}
                  className="carta-m3-press h-10 rounded-2xl bg-sky-500/14 text-sky-700 dark:text-sky-300 text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <ExternalLink className="w-3.5 h-3.5 shrink-0" />
                  <span>Waze</span>
                </button>
                {cleanPhone ? (
                  <a
                    href={`tel:${cleanPhone}`}
                    className="carta-m3-press h-10 rounded-2xl bg-emerald-500/14 text-emerald-700 dark:text-emerald-300 text-xs font-bold inline-flex items-center justify-center gap-1.5"
                  >
                    <Phone className="w-3.5 h-3.5 shrink-0" />
                    <span>Llamar</span>
                  </a>
                ) : coordsText ? (
                  <button
                    type="button"
                    onClick={() => onCopyCoords(coordsText)}
                    className="carta-m3-press h-10 rounded-2xl bg-[#EEF2F8] dark:bg-zinc-800 text-zinc-800 dark:text-zinc-200 text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <Copy className="w-3.5 h-3.5 shrink-0" />
                    <span>GPS</span>
                  </button>
                ) : (
                  <div className="h-10 rounded-2xl bg-zinc-100 dark:bg-zinc-800/60 text-zinc-400 text-[11px] font-semibold inline-flex items-center justify-center">
                    Sin tel.
                  </div>
                )}
              </div>
            </div>

            {/* Detalle completo de productos */}
            <div className="p-3.5 rounded-[22px] bg-white dark:bg-[#1C2029] border border-black/5 dark:border-white/6 space-y-2">
              <div className="flex items-center justify-between">
                <p className="text-[11px] font-bold uppercase tracking-wide text-zinc-400 dark:text-zinc-500">
                  Pedido ({itemsCount} {itemsCount === 1 ? 'ítem' : 'ítems'})
                </p>
              </div>
              <div className="divide-y divide-black/5 dark:divide-white/6">
                {order.items.map((item, idx) => (
                  <div key={`${item.productId}-${idx}`} className="py-2 first:pt-0 last:pb-0">
                    <div className="flex items-start justify-between gap-2 text-xs">
                      <p className="font-bold text-zinc-900 dark:text-zinc-100 leading-snug">
                        <span className="text-[#1A73E8] dark:text-blue-400 mr-1 tabular-nums">
                          {item.quantity}x
                        </span>
                        {item.productName}
                      </p>
                      <span className="font-bold text-zinc-700 dark:text-zinc-300 tabular-nums shrink-0">
                        S/ {(item.unitPrice * item.quantity).toFixed(2)}
                      </span>
                    </div>
                    <OrderItemBreakdown
                      subOptions={item.subOptions}
                      extras={item.extras}
                      variant="compact"
                      className="mt-1 pl-4"
                    />
                    {item.notes && (
                      <p className="text-[11px] text-amber-700 dark:text-amber-300 mt-1 pl-4">
                        Nota: {item.notes}
                      </p>
                    )}
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>

        {/* Footer CTA fijo M3 */}
        <div
          className="shrink-0 px-4 pt-2.5 bg-white dark:bg-[#1C2029] border-t border-black/5 dark:border-white/6"
          style={{ paddingBottom: 'max(0.85rem, env(safe-area-inset-bottom, 0px))' }}
        >
          {order.status !== 'entregado' ? (
            isReadyToPick ? (
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onTakeOrder();
                }}
                className="carta-m3-press w-full min-h-[48px] px-4 rounded-full bg-[#0B875B] hover:bg-emerald-600 text-white text-sm font-bold flex items-center justify-center gap-2 shadow-sm cursor-pointer"
              >
                <PackageCheck className="w-4 h-4 shrink-0" />
                <span>Aceptar y Recoger</span>
              </button>
            ) : isInKitchen ? (
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onTakeOrder();
                }}
                className="carta-m3-press w-full min-h-[48px] px-4 rounded-full bg-[#1A73E8] hover:bg-blue-600 text-white text-sm font-bold flex items-center justify-center gap-2 shadow-sm cursor-pointer"
              >
                <PackageCheck className="w-4 h-4 shrink-0" />
                <span>Aceptar Pedido ({statusText})</span>
              </button>
            ) : isMineInRoute ? (
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onOpenRouteMap();
                }}
                className="carta-m3-press w-full min-h-[48px] px-4 rounded-full bg-zinc-950 dark:bg-white text-white dark:text-zinc-950 text-sm font-bold flex items-center justify-center gap-2 shadow-sm cursor-pointer"
              >
                <Bike className="w-4 h-4 shrink-0" />
                <span>Ver en mapa y entregar</span>
              </button>
            ) : isOtherInRoute ? (
              <button
                type="button"
                disabled
                className="w-full min-h-[48px] px-4 rounded-full bg-zinc-200 dark:bg-zinc-800 text-zinc-500 dark:text-zinc-400 text-xs font-bold flex items-center justify-center gap-2 cursor-not-allowed"
              >
                <Bike className="w-4 h-4 shrink-0" />
                <span>En ruta · {order.assignedDriverName || 'Otro motorizado'}</span>
              </button>
            ) : null
          ) : order.deliveryProofPhoto && onOpenProofPhoto ? (
            <button
              type="button"
              onClick={() => {
                onClose();
                onOpenProofPhoto();
              }}
              className="carta-m3-press w-full min-h-[46px] px-4 rounded-full bg-[#EEF2F8] dark:bg-zinc-800 text-zinc-900 dark:text-white text-sm font-bold cursor-pointer"
            >
              Ver evidencia fotográfica
            </button>
          ) : (
            <button
              type="button"
              onClick={() => animateOutAndClose('y')}
              className="carta-m3-press w-full min-h-[46px] px-4 rounded-full bg-[#EEF2F8] dark:bg-zinc-800 text-zinc-900 dark:text-white text-sm font-bold cursor-pointer"
            >
              Cerrar
            </button>
          )}
        </div>
      </div>
    </div>,
    document.body
  );
};
