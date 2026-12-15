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
      className="pos-m3-dialog pos-m3-bottom-sheet w-full max-w-2xl p-0 bg-transparent border-0"
    >
      <div className="pos-m3-scope touch-surface m3-dialog-surface w-full max-h-[88dvh] flex flex-col overflow-hidden">
        {/* M3 Drag Handle on mobile */}
        <div className="w-10 h-1 rounded-full bg-[var(--m3-outline-variant)] mx-auto mt-2.5 sm:hidden shrink-0" />
        {/* Header */}
        <div className="p-4 sm:px-6 sm:py-4 border-b border-[var(--m3-outline-variant)] flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <span className="w-10 h-10 rounded-full bg-[var(--m3-primary-container)] text-[var(--m3-on-primary-container)] flex items-center justify-center shrink-0">
              <CalendarClock className="w-5 h-5" aria-hidden="true" />
            </span>
            <div className="min-w-0">
              <h2 id={titleId} className="text-sm sm:text-base font-bold text-[var(--m3-on-surface)] truncate">
                Reservas · {tenantName}
              </h2>
              <p className="text-xs text-[var(--m3-on-surface-variant)] truncate">
                Busca por nombre o DNI para ubicar y sentar al cliente al instante.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar reservas"
            className="h-10 w-10 rounded-full m3-surface-high text-[var(--m3-on-surface-variant)] hover:text-[var(--m3-on-surface)] flex items-center justify-center shrink-0 active:scale-95 transition-all"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* M3 Search Bar + Filter Chips */}
        <div className="p-4 sm:px-6 border-b border-[var(--m3-outline-variant)] space-y-3 m3-surface-low shrink-0">
          <div className="m3-search-bar relative flex items-center">
            <Search className="w-4 h-4 absolute left-4 top-1/2 -translate-y-1/2 text-[var(--m3-on-surface-variant)] pointer-events-none" aria-hidden="true" />
            <input
              ref={searchRef}
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Escribe Nombre, DNI (8 dígitos), Código o Teléfono..."
              className="w-full min-h-[46px] pl-11 pr-10 py-2 bg-transparent text-xs sm:text-sm text-[var(--m3-on-surface)] placeholder:text-[var(--m3-on-surface-variant)] focus:outline-none"
            />
            {query && (
              <button
                type="button"
                aria-label="Limpiar búsqueda"
                onClick={() => setQuery('')}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 h-8 w-8 rounded-full flex items-center justify-center text-[var(--m3-on-surface-variant)] hover:bg-[var(--m3-surface-container-highest)]"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          {!query.trim() && (
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                data-selected={filterTab === 'upcoming'}
                onClick={() => setFilterTab('upcoming')}
                className="m3-chip min-h-[38px] px-4 py-1.5 rounded-full text-xs flex items-center gap-1.5 whitespace-nowrap shrink-0 active:scale-95"
              >
                <BellRing className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Próximas (≤ 1h)</span>
                {upcomingCount > 0 && (
                  <span className="px-1.5 py-0.5 rounded-full bg-rose-500 text-white text-[10px] font-black tabular-nums">
                    {upcomingCount}
                  </span>
                )}
              </button>
              <button
                type="button"
                data-selected={filterTab === 'today'}
                onClick={() => setFilterTab('today')}
                className="m3-chip min-h-[38px] px-4 py-1.5 rounded-full text-xs flex items-center gap-1.5 whitespace-nowrap shrink-0 active:scale-95"
              >
                <Clock className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Hoy ({todayCount})</span>
              </button>
              <button
                type="button"
                data-selected={filterTab === 'all'}
                onClick={() => setFilterTab('all')}
                className="m3-chip min-h-[38px] px-4 py-1.5 rounded-full text-xs flex items-center gap-1.5 whitespace-nowrap shrink-0 active:scale-95"
              >
                <span>Todas ({searched.length})</span>
              </button>
            </div>
          )}
        </div>

        {/* Reservation List */}
        <div className="flex-1 overflow-y-auto p-4 sm:px-6 space-y-3 sidebar-scroll">
          {filtered.length === 0 ? (
            <div className="py-12 text-center space-y-2.5">
              <div className="w-14 h-14 rounded-full m3-surface-container flex items-center justify-center mx-auto text-[var(--m3-on-surface-variant)]">
                <CalendarClock className="w-6 h-6" aria-hidden="true" />
              </div>
              <p className="text-sm font-bold text-[var(--m3-on-surface)]">
                {query.trim()
                  ? `No se encontraron reservas para "${query.trim()}"`
                  : filterTab === 'upcoming'
                  ? 'No hay reservas próximas en la siguiente hora'
                  : 'No hay reservas registradas en esta vista'}
              </p>
              <p className="text-xs text-[var(--m3-on-surface-variant)]">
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
                  className={`p-4 rounded-[22px] border transition-all space-y-3 ${
                    isUrgent
                      ? 'border-rose-500/45 bg-[var(--m3-error-container)]/35'
                      : isSoon
                      ? 'border-[var(--m3-primary)]/40 bg-[var(--m3-primary-container)]/40'
                      : 'border-[var(--m3-outline-variant)] m3-surface-low'
                  }`}
                >
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="min-w-0 space-y-1">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="text-sm font-extrabold text-[var(--m3-on-surface)]">
                          {res.customerName}
                        </span>
                        <span className="px-2.5 py-0.5 rounded-full m3-surface-lowest border border-[var(--m3-outline-variant)] text-[10px] font-mono font-bold text-[var(--m3-on-surface-variant)]">
                          {res.code}
                        </span>
                        {countdownLabel && (
                          <span
                            className={`px-2.5 py-0.5 rounded-full text-[10px] font-extrabold flex items-center gap-1 ${
                              isUrgent
                                ? 'bg-rose-500 text-white animate-pulse'
                                : 'bg-[var(--m3-primary)] text-[var(--m3-on-primary)]'
                            }`}
                          >
                            <BellRing className="w-3 h-3" />
                            {countdownLabel}
                          </span>
                        )}
                      </div>

                      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-[var(--m3-on-surface-variant)]">
                        <span className="inline-flex items-center gap-1 font-semibold text-[var(--m3-on-surface)]">
                          <Clock className="w-3.5 h-3.5 text-[var(--m3-primary)]" />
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
                      className={`px-3 py-1 rounded-full text-[10px] font-extrabold uppercase tracking-wider shrink-0 ${
                        res.status === 'sentada'
                          ? 'bg-[var(--m3-tertiary-container)] text-[var(--m3-on-tertiary-container)]'
                          : res.status === 'cancelada' || res.status === 'no_show'
                          ? 'm3-surface-high text-[var(--m3-on-surface-variant)]'
                          : 'bg-[var(--m3-primary-container)] text-[var(--m3-on-primary-container)]'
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
                      <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full m3-surface-lowest border border-[var(--m3-outline-variant)]">
                        <UtensilsCrossed className="w-3.5 h-3.5 text-[var(--m3-primary)]" />
                        <span className="font-bold text-[var(--m3-on-surface)]">
                          {assignedTable
                            ? `${assignedTable.name} (${assignedTable.zone})`
                            : res.tableName
                            ? `${res.tableName}${res.zone ? ` (${res.zone})` : ''}`
                            : `Zona ${res.zone || 'Sin asignar'}`}
                        </span>
                      </div>
                    ) : (
                      <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-sky-500/12 text-sky-700 dark:text-sky-300 font-bold">
                        <ShoppingBag className="w-3.5 h-3.5" />
                        <span>
                          Pedido programado ({res.deliveryMode === 'delivery' ? 'Delivery' : 'Recojo'})
                        </span>
                      </div>
                    )}

                    {res.preOrderItems && res.preOrderItems.length > 0 && (
                      <span className="px-3 py-1 rounded-full bg-[var(--m3-tertiary-container)] text-[var(--m3-on-tertiary-container)] text-[11px] font-bold tabular-nums">
                        Pre-orden: {res.preOrderItems.reduce((s, i) => s + i.quantity, 0)} prod. (S/{' '}
                        {res.preOrderItems.reduce((s, i) => s + i.totalPrice, 0).toFixed(2)})
                      </span>
                    )}
                  </div>

                  {res.notes && (
                    <p className="text-[11px] text-[var(--m3-on-surface-variant)] m3-surface-lowest border border-[var(--m3-outline-variant)] px-3.5 py-2 rounded-2xl">
                      📝 {res.notes}
                    </p>
                  )}

                  {/* Actions */}
                  {isActive && (
                    <div className="flex flex-wrap items-center justify-between gap-2 pt-2.5 border-t border-[var(--m3-outline-variant)]">
                      {res.type === 'mesa' && branchTables.length > 0 ? (
                        <select
                          value={tableOverrides[res.id] || res.tableId || ''}
                          onChange={(e) =>
                            setTableOverrides((prev) => ({ ...prev, [res.id]: e.target.value }))
                          }
                          aria-label="Seleccionar mesa para la reserva"
                          className="m3-field min-h-[40px] px-3 py-1.5 text-xs font-semibold"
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
                          className="m3-btn-outlined min-h-[40px] px-4 py-1.5 text-xs flex items-center gap-1.5 whitespace-nowrap shrink-0 hover:bg-[var(--m3-error-container)] hover:text-[var(--m3-on-error-container)]"
                        >
                          <XCircle className="w-3.5 h-3.5" />
                          <span>No llegó</span>
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            onSeatReservation(res, tableOverrides[res.id] || res.tableId)
                          }
                          className="m3-btn-filled min-h-[40px] px-5 py-1.5 text-xs flex items-center gap-1.5 whitespace-nowrap shrink-0"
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
