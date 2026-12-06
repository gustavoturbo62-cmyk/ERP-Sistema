import React, { useEffect, useId, useMemo, useRef, useState } from 'react';
import {
  BellRing,
  CalendarClock,
  CheckCircle2,
  Clock,
  CreditCard,
  Phone,
  Search,
  ShoppingBag,
  Users,
  UtensilsCrossed,
  X,
  XCircle,
} from 'lucide-react';
import { PublicReservation, RestaurantTable } from '../../types/catalog';
import {
  getMinutesUntilReservation,
  searchReservationsByQuery,
} from '../../utils/posOperations';

interface POSReservationsModalProps {
  isOpen: boolean;
  onClose: () => void;
  tenantId: string;
  tenantName: string;
  reservations: PublicReservation[];
  branchTables: RestaurantTable[];
  initialQuery?: string;
  onSeatReservation: (reservation: PublicReservation, tableId?: string) => void;
  onUpdateReservationStatus: (
    reservationId: string,
    status: PublicReservation['status']
  ) => void;
}

export const POSReservationsModal: React.FC<POSReservationsModalProps> = ({
  isOpen,
  onClose,
  tenantId,
  tenantName,
  reservations,
  branchTables,
  initialQuery = '',
  onSeatReservation,
  onUpdateReservationStatus,
}) => {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);
  const titleId = useId();

  const [query, setQuery] = useState(initialQuery);
  const [filterTab, setFilterTab] = useState<'upcoming' | 'today' | 'all'>('today');
  const [tableOverrides, setTableOverrides] = useState<Record<string, string>>({});

  useEffect(() => {
    const dlg = dialogRef.current;
    if (!dlg) return;
    if (isOpen) {
      setQuery(initialQuery);
      if (!dlg.open) {
        try {
          dlg.showModal();
        } catch {
          // ignore
        }
      }
      setTimeout(() => searchRef.current?.focus(), 60);
    } else if (dlg.open) {
      dlg.close();
    }
  }, [isOpen, initialQuery]);

  const todayStr = new Date().toISOString().split('T')[0];

  const searched = useMemo(
    () => searchReservationsByQuery(reservations, tenantId, query),
    [reservations, tenantId, query]
  );

  const filtered = useMemo(() => {
    const now = new Date();
    // If user typed a search query (name or DNI), show matches across all dates immediately
    if (query.trim()) {
      return [...searched].sort((a, b) => {
        const activeA = a.status === 'pendiente' || a.status === 'confirmada' ? 0 : 1;
        const activeB = b.status === 'pendiente' || b.status === 'confirmada' ? 0 : 1;
        if (activeA !== activeB) return activeA - activeB;
        return `${a.date} ${a.time}`.localeCompare(`${b.date} ${b.time}`);
      });
    }

    return searched
      .filter((r) => {
        if (filterTab === 'upcoming') {
          if (r.status !== 'pendiente' && r.status !== 'confirmada') return false;
          const mins = getMinutesUntilReservation(r, now);
          return mins !== null && mins >= -15 && mins <= 60;
        }
        if (filterTab === 'today') {
          return r.date === todayStr;
        }
        return true;
      })
      .sort((a, b) => {
        const activeA = a.status === 'pendiente' || a.status === 'confirmada' ? 0 : 1;
        const activeB = b.status === 'pendiente' || b.status === 'confirmada' ? 0 : 1;
        if (activeA !== activeB) return activeA - activeB;
        return `${a.date} ${a.time}`.localeCompare(`${b.date} ${b.time}`);
      });
  }, [searched, query, filterTab, todayStr]);

  const upcomingCount = useMemo(() => {
    const now = new Date();
    return reservations.filter((r) => {
      if (r.tenantId !== tenantId) return false;
      if (r.status !== 'pendiente' && r.status !== 'confirmada') return false;
      const mins = getMinutesUntilReservation(r, now);
      return mins !== null && mins >= -15 && mins <= 60;
    }).length;
  }, [reservations, tenantId]);

  const todayCount = useMemo(
    () =>
      reservations.filter(
        (r) =>
          r.tenantId === tenantId &&
          r.date === todayStr &&
          (r.status === 'pendiente' || r.status === 'confirmada')
      ).length,
    [reservations, tenantId, todayStr]
  );

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby={titleId}
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      onClick={(e) => {
        if (e.target === dialogRef.current) onClose();
      }}
      className="w-[calc(100%-1.5rem)] sm:w-full max-w-2xl p-0 bg-transparent border-0"
    >
      <div className="touch-surface w-full max-h-[85dvh] flex flex-col rounded-3xl bg-erp-card text-erp-text border border-erp-border shadow-2xl overflow-hidden">
        {/* Header */}
        <div className="p-4 sm:p-5 border-b border-erp-border bg-erp-card flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <span className="w-10 h-10 rounded-xl bg-brand-500/12 border border-brand-500/25 text-brand-600 dark:text-brand-400 flex items-center justify-center shrink-0">
              <CalendarClock className="w-5 h-5" />
            </span>
            <div className="min-w-0">
              <h2 id={titleId} className="text-sm sm:text-base font-extrabold text-erp-text truncate">
                Reservas · {tenantName}
              </h2>
              <p className="text-xs text-erp-muted truncate">
                Busca por nombre o DNI para ubicar y sentar al cliente al instante.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar reservas"
            className="h-10 w-10 rounded-xl bg-erp-subcard border border-erp-border hover:border-brand-500/40 text-erp-muted hover:text-erp-text flex items-center justify-center shrink-0 active:scale-95 transition-all"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Search + Filter Tabs */}
        <div className="p-4 border-b border-erp-border space-y-3 bg-erp-subcard/60 shrink-0">
          <div className="relative">
            <Search className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-erp-muted" />
            <input
              ref={searchRef}
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Escribe Nombre, DNI (8 dígitos), Código o Teléfono..."
              className="w-full min-h-[44px] pl-10 pr-9 py-2.5 rounded-xl bg-erp-card border border-erp-border text-xs sm:text-sm text-erp-text placeholder:text-erp-muted focus:outline-none focus:border-brand-500 transition-colors"
            />
            {query && (
              <button
                type="button"
                onClick={() => setQuery('')}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-erp-muted hover:text-erp-text"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          {!query.trim() && (
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => setFilterTab('upcoming')}
                className={`min-h-[38px] px-3.5 py-1.5 rounded-xl text-xs font-bold flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-all active:scale-95 ${
                  filterTab === 'upcoming'
                    ? 'bg-brand-500 text-brand-foreground shadow-xs'
                    : 'bg-erp-card border border-erp-border text-erp-text hover:border-brand-500/40'
                }`}
              >
                <BellRing className="w-3.5 h-3.5" />
                <span>Próximas (≤ 1h)</span>
                {upcomingCount > 0 && (
                  <span className="px-1.5 py-0.2 rounded-md bg-rose-500 text-white text-[10px] font-black tabular-nums">
                    {upcomingCount}
                  </span>
                )}
              </button>
              <button
                type="button"
                onClick={() => setFilterTab('today')}
                className={`min-h-[38px] px-3.5 py-1.5 rounded-xl text-xs font-bold flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-all active:scale-95 ${
                  filterTab === 'today'
                    ? 'bg-brand-500 text-brand-foreground shadow-xs'
                    : 'bg-erp-card border border-erp-border text-erp-text hover:border-brand-500/40'
                }`}
              >
                <Clock className="w-3.5 h-3.5" />
                <span>Hoy ({todayCount})</span>
              </button>
              <button
                type="button"
                onClick={() => setFilterTab('all')}
                className={`min-h-[38px] px-3.5 py-1.5 rounded-xl text-xs font-bold flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-all active:scale-95 ${
                  filterTab === 'all'
                    ? 'bg-brand-500 text-brand-foreground shadow-xs'
                    : 'bg-erp-card border border-erp-border text-erp-text hover:border-brand-500/40'
                }`}
              >
                <span>Todas ({searched.length})</span>
              </button>
            </div>
          )}
        </div>

        {/* Reservation List */}
        <div className="flex-1 overflow-y-auto p-4 space-y-3 bg-erp-card sidebar-scroll">
          {filtered.length === 0 ? (
            <div className="py-12 text-center space-y-2">
              <div className="w-12 h-12 rounded-2xl bg-erp-subcard border border-erp-border flex items-center justify-center mx-auto text-erp-muted">
                <CalendarClock className="w-6 h-6" />
              </div>
              <p className="text-sm font-bold text-erp-text">
                {query.trim()
                  ? `No se encontraron reservas para "${query.trim()}"`
                  : filterTab === 'upcoming'
                  ? 'No hay reservas próximas en la siguiente hora'
                  : 'No hay reservas registradas en esta vista'}
              </p>
              <p className="text-xs text-erp-muted">
                Puedes buscar por nombre completo, DNI o código de reserva.
              </p>
            </div>
          ) : (
            filtered.map((res) => {
              const minsUntil = getMinutesUntilReservation(res);
              const isActive = res.status === 'pendiente' || res.status === 'confirmada';
              const isUrgent = isActive && minsUntil !== null && minsUntil >= -15 && minsUntil <= 30;
              const isSoon = isActive && minsUntil !== null && minsUntil > 30 && minsUntil <= 60;
              const assignedTable = branchTables.find(
                (t) => t.id === (tableOverrides[res.id] || res.tableId)
              );

              const countdownLabel =
                !isActive || minsUntil === null
                  ? null
                  : minsUntil < 0
                  ? `Hace ${Math.abs(minsUntil)} min`
                  : minsUntil === 0
                  ? '¡Ahora mismo!'
                  : minsUntil <= 60
                  ? `En ${minsUntil} min`
                  : null;

              return (
                <div
                  key={res.id}
                  className={`p-3.5 sm:p-4 rounded-2xl border transition-all space-y-3 ${
                    isUrgent
                      ? 'border-rose-500/50 bg-rose-500/[0.06]'
                      : isSoon
                      ? 'border-brand-500/50 bg-brand-500/[0.06]'
                      : 'border-erp-border bg-erp-subcard/60'
                  }`}
                >
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="min-w-0 space-y-1">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="text-sm font-extrabold text-erp-text">
                          {res.customerName}
                        </span>
                        <span className="px-2 py-0.5 rounded-md bg-erp-card border border-erp-border text-[10px] font-mono font-bold text-erp-muted">
                          {res.code}
                        </span>
                        {countdownLabel && (
                          <span
                            className={`px-2 py-0.5 rounded-full text-[10px] font-black flex items-center gap-1 ${
                              isUrgent
                                ? 'bg-rose-500 text-white animate-pulse'
                                : 'bg-brand-500 text-brand-foreground'
                            }`}
                          >
                            <BellRing className="w-3 h-3" />
                            {countdownLabel}
                          </span>
                        )}
                      </div>

                      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-erp-muted">
                        <span className="inline-flex items-center gap-1 font-semibold text-erp-text">
                          <Clock className="w-3.5 h-3.5 text-brand-500" />
                          {res.date === todayStr ? 'Hoy' : res.date} · {res.time}
                        </span>
                        {res.customerDni && (
                          <span className="inline-flex items-center gap-1 font-mono">
                            <CreditCard className="w-3 h-3" />
                            DNI {res.customerDni}
                          </span>
                        )}
                        {res.customerPhone && (
                          <span className="inline-flex items-center gap-1">
                            <Phone className="w-3 h-3" />
                            {res.customerPhone}
                          </span>
                        )}
                        {res.type === 'mesa' && res.guests && (
                          <span className="inline-flex items-center gap-1">
                            <Users className="w-3 h-3" />
                            {res.guests} pers.
                          </span>
                        )}
                      </div>
                    </div>

                    {/* Status badge */}
                    <span
                      className={`px-2.5 py-1 rounded-full text-[10px] font-black uppercase tracking-wider shrink-0 ${
                        res.status === 'sentada'
                          ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400'
                          : res.status === 'cancelada' || res.status === 'no_show'
                          ? 'bg-erp-subcard text-erp-muted'
                          : 'bg-brand-500/12 text-brand-600 dark:text-brand-400'
                      }`}
                    >
                      {res.status === 'sentada'
                        ? 'En mesa'
                        : res.status === 'no_show'
                        ? 'No llegó'
                        : res.status}
                    </span>
                  </div>

                  {/* Table + Pre-order + Notes */}
                  <div className="flex flex-wrap items-center gap-2 text-xs">
                    {res.type === 'mesa' ? (
                      <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl bg-erp-card border border-erp-border">
                        <UtensilsCrossed className="w-3.5 h-3.5 text-brand-500" />
                        <span className="font-bold text-erp-text">
                          {assignedTable
                            ? `${assignedTable.name} (${assignedTable.zone})`
                            : res.tableName
                            ? `${res.tableName}${res.zone ? ` (${res.zone})` : ''}`
                            : `Zona ${res.zone || 'Sin asignar'}`}
                        </span>
                      </div>
                    ) : (
                      <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl bg-sky-500/10 border border-sky-500/30 text-sky-600 dark:text-sky-300 font-bold">
                        <ShoppingBag className="w-3.5 h-3.5" />
                        <span>
                          Pedido programado ({res.deliveryMode === 'delivery' ? 'Delivery' : 'Recojo'})
                        </span>
                      </div>
                    )}

                    {res.preOrderItems && res.preOrderItems.length > 0 && (
                      <span className="px-2.5 py-1 rounded-xl bg-emerald-500/10 border border-emerald-500/30 text-emerald-700 dark:text-emerald-300 text-[11px] font-bold tabular-nums">
                        Pre-orden: {res.preOrderItems.reduce((s, i) => s + i.quantity, 0)} prod. (S/{' '}
                        {res.preOrderItems.reduce((s, i) => s + i.totalPrice, 0).toFixed(2)})
                      </span>
                    )}
                  </div>

                  {res.notes && (
                    <p className="text-[11px] text-erp-muted bg-erp-card border border-erp-border px-3 py-1.5 rounded-xl">
                      📝 {res.notes}
                    </p>
                  )}

                  {/* Actions */}
                  {isActive && (
                    <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-erp-border">
                      {res.type === 'mesa' && branchTables.length > 0 ? (
                        <select
                          value={tableOverrides[res.id] || res.tableId || ''}
                          onChange={(e) =>
                            setTableOverrides((prev) => ({ ...prev, [res.id]: e.target.value }))
                          }
                          aria-label="Seleccionar mesa para la reserva"
                          className="min-h-[38px] px-2.5 py-1.5 rounded-xl bg-erp-card border border-erp-border text-xs font-semibold text-erp-text focus:outline-none focus:border-brand-500"
                        >
                          <option value="">Asignar mesa...</option>
                          {branchTables.map((t) => (
                            <option key={t.id} value={t.id}>
                              {t.name} · {t.zone} ({t.capacity}p)
                            </option>
                          ))}
                        </select>
                      ) : (
                        <span />
                      )}

                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => onUpdateReservationStatus(res.id, 'no_show')}
                          className="min-h-[38px] px-3 py-1.5 rounded-xl border border-erp-border bg-erp-card hover:border-rose-500/50 text-xs font-bold text-erp-muted hover:text-rose-500 flex items-center gap-1 whitespace-nowrap shrink-0 transition-colors"
                        >
                          <XCircle className="w-3.5 h-3.5" />
                          <span>No llegó</span>
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            onSeatReservation(res, tableOverrides[res.id] || res.tableId)
                          }
                          className="saas-btn-primary min-h-[38px] px-3.5 py-1.5 rounded-xl text-xs font-bold flex items-center gap-1.5 whitespace-nowrap shrink-0 active:scale-95"
                        >
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          <span>{res.type === 'mesa' ? 'Sentar en Mesa' : 'Cargar Pedido'}</span>
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              );
            })
          )}
        </div>
      </div>
    </dialog>
  );
};
