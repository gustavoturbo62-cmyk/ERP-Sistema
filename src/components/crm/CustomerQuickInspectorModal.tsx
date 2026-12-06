import React, { useEffect, useId, useRef } from 'react';
import { Customer, Order } from '../../types/catalog';
import { StatusDot } from '../common/DesignPrimitives';
import {
  X,
  Edit2,
  Receipt,
  Trash2,
  Phone,
  Mail,
  MapPin,
  MessageCircle,
  IdCard,
  Award,
} from 'lucide-react';

interface CustomerQuickInspectorModalProps {
  customer: Customer | null;
  orders: Order[];
  branchName: string;
  favoriteFlavors: string[];
  onClose: () => void;
  onEdit: (customer: Customer) => void;
  onViewHistory: (customer: Customer) => void;
  onDelete: (customer: Customer) => void;
}

/**
 * Inspector rápido de cliente estilo Wallbox:
 * Permite ver LTV, pedidos, puntos y datos clave sin salir de la tabla,
 * con acciones en una sola línea (SINGLE_LINE_MODAL_ACTIONS).
 */
export const CustomerQuickInspectorModal: React.FC<CustomerQuickInspectorModalProps> = ({
  customer,
  orders,
  branchName,
  favoriteFlavors,
  onClose,
  onEdit,
  onViewHistory,
  onDelete,
}) => {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const titleId = useId();

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (customer) {
      if (!dialog.open) dialog.showModal();
    } else if (dialog.open) {
      dialog.close();
    }
  }, [customer]);

  const validOrders = orders.filter((o) => o.status !== 'cancelado');
  const totalSpent = validOrders.reduce((acc, o) => acc + o.total, 0);
  const avgTicket = validOrders.length > 0 ? totalSpent / validOrders.length : 0;
  const latestOrder = validOrders[0] || null;
  const waDigits = (customer?.whatsapp || '').replace(/\D/g, '');
  const waHref = waDigits
    ? `https://wa.me/${waDigits.startsWith('51') ? waDigits : `51${waDigits}`}`
    : null;

  const initials = (customer?.fullName || 'CL')
    .split(' ')
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0])
    .join('')
    .toUpperCase();

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby={titleId}
      onClose={() => onClose()}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      className="backdrop:bg-black/60 backdrop:backdrop-blur-xs max-w-lg w-full"
    >
      {customer && (
        <div className="bg-erp-card border border-erp-border rounded-2xl shadow-2xl overflow-hidden text-erp-text">
          {/* Header */}
          <div className="px-5 pt-5 pb-4 flex items-start justify-between gap-3 border-b border-erp-border">
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-11 h-11 rounded-full bg-erp-subcard border border-erp-border flex items-center justify-center text-xs font-bold text-erp-text shrink-0">
                {initials}
              </div>
              <div className="min-w-0">
                <h3 id={titleId} className="text-base font-bold text-erp-text truncate">
                  {customer.fullName}
                </h3>
                <p className="text-xs text-erp-muted truncate mt-0.5">
                  {customer.email || 'Sin correo registrado'}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Cerrar inspector de cliente"
              className="p-1.5 rounded-lg text-erp-muted hover:text-erp-text hover:bg-erp-subcard transition-colors shrink-0"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {/* Body */}
          <div className="p-5 space-y-4">
            {/* Compact Status Pills */}
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="px-2.5 py-1 rounded-lg bg-erp-subcard border border-erp-border text-[11px] font-medium text-erp-text">
                {branchName}
              </span>
              {customer.dni && (
                <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-erp-subcard border border-erp-border text-[11px] font-mono text-erp-text">
                  <IdCard className="w-3 h-3 text-erp-muted" />
                  DNI {customer.dni}
                </span>
              )}
              <span className="inline-flex items-center px-2.5 py-1 rounded-lg bg-erp-subcard border border-erp-border">
                <StatusDot
                  tone={validOrders.length > 0 ? 'success' : 'neutral'}
                  label={validOrders.length > 0 ? 'Cliente activo' : 'Nuevo registro'}
                  className="text-[11px]"
                />
              </span>
            </div>

            {/* 2x2 Metrics Grid (Wallbox style) */}
            <div className="grid grid-cols-2 gap-2.5">
              <div className="p-3 rounded-xl bg-erp-subcard border border-erp-border">
                <span className="text-[11px] text-erp-muted block">Total consumido (LTV)</span>
                <span className="mt-1 text-lg font-bold text-erp-text tabular-nums block">
                  S/ {totalSpent.toLocaleString('es-PE', { minimumFractionDigits: 2 })}
                </span>
              </div>
              <div className="p-3 rounded-xl bg-erp-subcard border border-erp-border">
                <span className="text-[11px] text-erp-muted block">Pedidos válidos</span>
                <span className="mt-1 text-lg font-bold text-erp-text tabular-nums block">
                  {validOrders.length}
                </span>
              </div>
              <div className="p-3 rounded-xl bg-erp-subcard border border-erp-border">
                <span className="text-[11px] text-erp-muted block">Ticket promedio</span>
                <span className="mt-1 text-lg font-bold text-erp-text tabular-nums block">
                  S/ {avgTicket.toFixed(2)}
                </span>
              </div>
              <div className="p-3 rounded-xl bg-erp-subcard border border-erp-border">
                <span className="text-[11px] text-erp-muted flex items-center gap-1">
                  <Award className="w-3 h-3 text-amber-500" />
                  Puntos acumulados
                </span>
                <span className="mt-1 text-lg font-bold text-erp-text tabular-nums block">
                  {customer.loyaltyPoints || 0} pts
                </span>
              </div>
            </div>

            {/* Aligned Metadata Rows */}
            <div className="divide-y divide-erp-border border-t border-b border-erp-border text-xs">
              <div className="py-2.5 flex items-center justify-between gap-3">
                <span className="text-erp-muted inline-flex items-center gap-1.5 shrink-0">
                  <Phone className="w-3.5 h-3.5" />
                  WhatsApp
                </span>
                {waHref ? (
                  <a
                    href={waHref}
                    target="_blank"
                    rel="noreferrer"
                    className="font-mono font-semibold text-emerald-600 dark:text-emerald-400 hover:underline inline-flex items-center gap-1"
                  >
                    <MessageCircle className="w-3.5 h-3.5" />
                    {customer.whatsapp}
                  </a>
                ) : (
                  <span className="text-erp-muted">No registrado</span>
                )}
              </div>

              <div className="py-2.5 flex items-center justify-between gap-3">
                <span className="text-erp-muted inline-flex items-center gap-1.5 shrink-0">
                  <Mail className="w-3.5 h-3.5" />
                  Último pedido
                </span>
                <span className="font-medium text-erp-text tabular-nums truncate">
                  {latestOrder
                    ? `${latestOrder.orderNumber} · ${new Date(latestOrder.createdAt).toLocaleDateString('es-PE', {
                        day: '2-digit',
                        month: 'short',
                        year: 'numeric',
                      })}`
                    : 'Sin pedidos aún'}
                </span>
              </div>

              <div className="py-2.5 flex items-start justify-between gap-3">
                <span className="text-erp-muted inline-flex items-center gap-1.5 shrink-0">
                  <MapPin className="w-3.5 h-3.5 mt-0.5" />
                  Dirección
                </span>
                <span className="text-right text-erp-text leading-snug">
                  {customer.address || 'Sin dirección guardada'}
                </span>
              </div>
            </div>

            {favoriteFlavors.length > 0 && (
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="text-[11px] text-erp-muted mr-1">Preferencias:</span>
                {favoriteFlavors.slice(0, 4).map((fl) => (
                  <span
                    key={fl}
                    className="px-2 py-0.5 rounded-md text-[11px] font-medium bg-brand-500/10 text-brand-700 dark:text-brand-300 capitalize"
                  >
                    {fl}
                  </span>
                ))}
              </div>
            )}
          </div>

          {/* Footer Actions (STRICT single-line buttons per AGENTS.md) */}
          <div className="px-5 py-3.5 bg-erp-subcard/60 border-t border-erp-border flex items-center justify-between gap-2">
            <button
              type="button"
              onClick={() => {
                onClose();
                onDelete(customer);
              }}
              className="px-3 py-2 rounded-xl border border-rose-500/30 bg-rose-500/10 hover:bg-rose-500/20 text-rose-600 dark:text-rose-400 text-xs font-semibold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>Eliminar</span>
            </button>

            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onViewHistory(customer);
                }}
                className="saas-btn-secondary px-3 py-2 text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
              >
                <Receipt className="w-3.5 h-3.5" />
                <span>Historial</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onEdit(customer);
                }}
                className="saas-btn-primary px-3.5 py-2 text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
              >
                <Edit2 className="w-3.5 h-3.5" />
                <span>Editar</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </dialog>
  );
};
