import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Calendar, ChevronDown, ChevronLeft, ChevronRight } from 'lucide-react';
import { useSettings } from '../../context/SettingsContext';

export interface M3DatePickerProps {
  value: string; // YYYY-MM-DD or ''
  onChange: (value: string) => void;
  min?: string;
  max?: string;
  placeholder?: string;
  disabled?: boolean;
  required?: boolean;
  id?: string;
  name?: string;
  title?: string;
  ariaLabel?: string;
  className?: string;
  wrapperClassName?: string;
  variant?: 'field' | 'pill' | 'compact';
  allowClear?: boolean;
  displayFormat?: 'short' | 'slash';
  showIcon?: boolean;
  active?: boolean;
}

const WEEKDAYS_MON = ['L', 'M', 'M', 'J', 'V', 'S', 'D'];
const MONTHS_ES = [
  'Enero',
  'Febrero',
  'Marzo',
  'Abril',
  'Mayo',
  'Junio',
  'Julio',
  'Agosto',
  'Septiembre',
  'Octubre',
  'Noviembre',
  'Diciembre',
];
const MONTHS_SHORT_ES = [
  'ene',
  'feb',
  'mar',
  'abr',
  'may',
  'jun',
  'jul',
  'ago',
  'sep',
  'oct',
  'nov',
  'dic',
];
const WEEKDAYS_SHORT_ES = ['Dom', 'Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb'];

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

function toIsoDate(d: Date): string {
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
}

function parseIsoDate(value: string): Date | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec((value || '').trim());
  if (!m) return null;
  const year = Number(m[1]);
  const month = Number(m[2]) - 1;
  const day = Number(m[3]);
  const dt = new Date(year, month, day, 0, 0, 0, 0);
  if (
    Number.isNaN(dt.getTime()) ||
    dt.getFullYear() !== year ||
    dt.getMonth() !== month ||
    dt.getDate() !== day
  ) {
    return null;
  }
  return dt;
}

function formatDisplayDate(
  iso: string,
  placeholder: string,
  displayFormat: 'short' | 'slash'
): string {
  const d = parseIsoDate(iso);
  if (!d) return placeholder;
  if (displayFormat === 'slash') {
    return `${pad2(d.getDate())}/${pad2(d.getMonth() + 1)}/${d.getFullYear()}`;
  }
  return `${d.getDate()} ${MONTHS_SHORT_ES[d.getMonth()]} ${d.getFullYear()}`;
}

function formatHeaderDate(iso: string): string {
  const d = parseIsoDate(iso);
  if (!d) return 'Elegir fecha';
  return `${WEEKDAYS_SHORT_ES[d.getDay()]}, ${d.getDate()} ${MONTHS_SHORT_ES[d.getMonth()]}`;
}

function isOutOfRange(iso: string, min?: string, max?: string): boolean {
  if (min && iso < min) return true;
  if (max && iso > max) return true;
  return false;
}

export const M3DatePicker: React.FC<M3DatePickerProps> = ({
  value,
  onChange,
  min,
  max,
  placeholder = 'Seleccionar fecha',
  disabled = false,
  required = false,
  id,
  name,
  title,
  ariaLabel,
  className,
  wrapperClassName,
  variant = 'field',
  allowClear = false,
  displayFormat = 'slash',
  showIcon = true,
  active = false,
}) => {
  const { customization } = useSettings();
  const primaryColor = customization?.primaryColor || '#2563eb';

  const triggerRef = useRef<HTMLButtonElement>(null);
  const popoverRef = useRef<HTMLDivElement>(null);

  const [open, setOpen] = useState(false);
  const [viewMode, setViewMode] = useState<'days' | 'months'>('days');
  const [coords, setCoords] = useState<{ top: number; left: number; openUp: boolean } | null>(null);

  const computeCoords = useCallback(() => {
    const el = triggerRef.current;
    if (!el) return null;
    const rect = el.getBoundingClientRect();
    const popW = 312;
    const popH = 388;
    const gap = 8;

    const spaceBelow = window.innerHeight - rect.bottom;
    const spaceAbove = rect.top;
    const openUp = spaceBelow < popH + gap && spaceAbove > spaceBelow;

    let left = rect.left;
    if (left + popW > window.innerWidth - 12) {
      left = Math.max(12, window.innerWidth - popW - 12);
    }
    if (left < 12) left = 12;

    const top = openUp
      ? Math.max(12, rect.top - popH - gap)
      : Math.min(window.innerHeight - popH - 12, rect.bottom + gap);

    return { top, left, openUp };
  }, []);

  const updatePosition = useCallback(() => {
    const next = computeCoords();
    if (next) setCoords(next);
  }, [computeCoords]);

  const todayIso = useMemo(() => toIsoDate(new Date()), []);
  const parsedValue = useMemo(() => parseIsoDate(value), [value]);

  const [viewYear, setViewYear] = useState<number>(() =>
    parsedValue ? parsedValue.getFullYear() : new Date().getFullYear()
  );
  const [viewMonth, setViewMonth] = useState<number>(() =>
    parsedValue ? parsedValue.getMonth() : new Date().getMonth()
  );

  // Sync viewed month when opened
  useEffect(() => {
    if (!open) return;
    const base = parseIsoDate(value) || new Date();
    setViewYear(base.getFullYear());
    setViewMonth(base.getMonth());
    setViewMode('days');
  }, [open, value]);

  // Ensure coordinates are calculated synchronously before paint
  useLayoutEffect(() => {
    if (open) {
      updatePosition();
    }
  }, [open, updatePosition]);

  useEffect(() => {
    if (!open) return;
    const handleScrollOrResize = () => updatePosition();
    const handlePointerDown = (e: MouseEvent | TouchEvent) => {
      const target = e.target as Node;
      if (
        triggerRef.current &&
        !triggerRef.current.contains(target) &&
        popoverRef.current &&
        !popoverRef.current.contains(target)
      ) {
        setOpen(false);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setOpen(false);
        triggerRef.current?.focus();
      }
    };

    window.addEventListener('resize', handleScrollOrResize);
    window.addEventListener('scroll', handleScrollOrResize, true);
    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('touchstart', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('resize', handleScrollOrResize);
      window.removeEventListener('scroll', handleScrollOrResize, true);
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('touchstart', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [open, updatePosition]);

  // Calendar grid (42 cells, Monday first)
  const calendarDays = useMemo(() => {
    const firstDay = new Date(viewYear, viewMonth, 1);
    const startOffset = (firstDay.getDay() + 6) % 7; // Mon=0 ... Sun=6
    const cells: Array<{
      iso: string;
      day: number;
      inCurrentMonth: boolean;
      isToday: boolean;
      isSelected: boolean;
      isDisabled: boolean;
    }> = [];

    for (let i = 0; i < 42; i++) {
      const dt = new Date(viewYear, viewMonth, 1 - startOffset + i);
      const iso = toIsoDate(dt);
      cells.push({
        iso,
        day: dt.getDate(),
        inCurrentMonth: dt.getMonth() === viewMonth,
        isToday: iso === todayIso,
        isSelected: Boolean(value) && iso === value,
        isDisabled: isOutOfRange(iso, min, max),
      });
    }
    return cells;
  }, [viewYear, viewMonth, todayIso, value, min, max]);

  const handlePrevMonth = () => {
    if (viewMonth === 0) {
      setViewMonth(11);
      setViewYear((y) => y - 1);
    } else {
      setViewMonth((m) => m - 1);
    }
  };

  const handleNextMonth = () => {
    if (viewMonth === 11) {
      setViewMonth(0);
      setViewYear((y) => y + 1);
    } else {
      setViewMonth((m) => m + 1);
    }
  };

  const handleSelectDay = (iso: string, isDisabled: boolean) => {
    if (isDisabled) return;
    onChange(iso);
    setOpen(false);
  };

  const todayDisabled = isOutOfRange(todayIso, min, max);
  const displayText = formatDisplayDate(value, placeholder, displayFormat);

  const defaultButtonClasses = (() => {
    if (variant === 'pill') {
      return `inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs transition-all whitespace-nowrap shrink-0 active:scale-95 ${
        active
          ? 'bg-zinc-900 text-white dark:bg-zinc-100 dark:text-zinc-950 font-semibold'
          : 'text-erp-muted hover:text-erp-text font-medium'
      }`;
    }
    if (variant === 'compact') {
      return 'inline-flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg bg-erp-card border border-erp-border text-xs text-erp-text hover:border-erp-border-strong focus:outline-none focus:ring-2 focus:ring-brand-500/30 transition-colors whitespace-nowrap';
    }
    return 'w-full inline-flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-erp-input border border-erp-border text-xs sm:text-sm text-erp-text hover:border-erp-border-strong focus:outline-none focus:ring-2 focus:ring-brand-500/30 transition-colors';
  })();

  return (
    <div className={wrapperClassName || (variant === 'pill' ? 'inline-flex' : 'relative w-full')}>
      {name && (
        <input
          type="hidden"
          name={name}
          value={value}
          required={required}
          readOnly
        />
      )}
      <button
        ref={triggerRef}
        id={id}
        type="button"
        disabled={disabled}
        title={title}
        aria-label={ariaLabel || placeholder}
        aria-haspopup="dialog"
        aria-expanded={open}
        onClick={() => {
          if (disabled) return;
          if (!open) {
            setCoords(computeCoords());
            setOpen(true);
          } else {
            setOpen(false);
          }
        }}
        className={`${className || defaultButtonClasses} ${
          disabled ? 'opacity-55 cursor-not-allowed' : 'cursor-pointer'
        }`}
      >
        {variant === 'pill' && showIcon && (
          <Calendar className="h-3.5 w-3.5 shrink-0 opacity-85" />
        )}
        <span className={`truncate tabular-nums ${!value && variant !== 'pill' ? 'text-erp-muted' : ''}`}>
          {displayText}
        </span>
        {variant !== 'pill' && showIcon && (
          <Calendar className="h-3.5 w-3.5 shrink-0 text-erp-muted" />
        )}
      </button>

      {open &&
        coords &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            ref={popoverRef}
            role="dialog"
            aria-label="Calendario"
            style={{
              top: coords.top,
              left: coords.left,
              width: 312,
              transformOrigin: coords.openUp ? 'bottom center' : 'top center',
            }}
            className="fixed z-[9999] rounded-[24px] bg-erp-card border border-erp-border shadow-2xl shadow-black/20 dark:shadow-black/50 overflow-hidden select-none animate-in fade-in zoom-in-95 duration-150"
          >
            {/* Material Design 3 Header */}
            <div className="px-5 pt-4 pb-3 border-b border-erp-border bg-erp-subcard/60">
              <div className="text-[11px] font-medium tracking-wide text-erp-muted">
                Seleccionar fecha
              </div>
              <div className="mt-1 flex items-center justify-between gap-2">
                <span className="text-[22px] leading-tight font-semibold tracking-tight text-erp-text">
                  {formatHeaderDate(value)}
                </span>
                <div
                  className="w-8 h-8 rounded-full flex items-center justify-center shrink-0"
                  style={{
                    backgroundColor: `${primaryColor}1A`,
                    color: primaryColor,
                  }}
                >
                  <Calendar className="w-4 h-4" />
                </div>
              </div>
            </div>

            {/* Month / Year Controls */}
            <div className="px-3.5 pt-3 pb-1.5 flex items-center justify-between gap-1">
              <button
                type="button"
                onClick={() => setViewMode((m) => (m === 'days' ? 'months' : 'days'))}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-full text-xs font-semibold text-erp-text hover:bg-erp-subcard transition-colors whitespace-nowrap shrink-0"
              >
                <span>
                  {MONTHS_ES[viewMonth]} {viewYear}
                </span>
                <ChevronDown
                  className={`w-3.5 h-3.5 text-erp-muted transition-transform duration-150 ${
                    viewMode === 'months' ? 'rotate-180' : ''
                  }`}
                />
              </button>

              {viewMode === 'days' ? (
                <div className="flex items-center gap-0.5">
                  <button
                    type="button"
                    onClick={handlePrevMonth}
                    aria-label="Mes anterior"
                    className="w-8 h-8 rounded-full flex items-center justify-center text-erp-muted hover:text-erp-text hover:bg-erp-subcard transition-colors active:scale-95"
                  >
                    <ChevronLeft className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={handleNextMonth}
                    aria-label="Mes siguiente"
                    className="w-8 h-8 rounded-full flex items-center justify-center text-erp-muted hover:text-erp-text hover:bg-erp-subcard transition-colors active:scale-95"
                  >
                    <ChevronRight className="w-4 h-4" />
                  </button>
                </div>
              ) : (
                <div className="flex items-center gap-0.5">
                  <button
                    type="button"
                    onClick={() => setViewYear((y) => y - 1)}
                    aria-label="Año anterior"
                    className="w-8 h-8 rounded-full flex items-center justify-center text-erp-muted hover:text-erp-text hover:bg-erp-subcard transition-colors active:scale-95"
                  >
                    <ChevronLeft className="w-4 h-4" />
                  </button>
                  <span className="text-xs font-mono font-semibold text-erp-text px-1 tabular-nums">
                    {viewYear}
                  </span>
                  <button
                    type="button"
                    onClick={() => setViewYear((y) => y + 1)}
                    aria-label="Año siguiente"
                    className="w-8 h-8 rounded-full flex items-center justify-center text-erp-muted hover:text-erp-text hover:bg-erp-subcard transition-colors active:scale-95"
                  >
                    <ChevronRight className="w-4 h-4" />
                  </button>
                </div>
              )}
            </div>

            {viewMode === 'months' ? (
              <div className="px-4 py-3 grid grid-cols-3 gap-2">
                {MONTHS_ES.map((mName, idx) => {
                  const isCurrent = idx === viewMonth;
                  return (
                    <button
                      key={mName}
                      type="button"
                      onClick={() => {
                        setViewMonth(idx);
                        setViewMode('days');
                      }}
                      className={`py-2.5 rounded-full text-xs font-semibold transition-all active:scale-95 ${
                        isCurrent
                          ? 'text-white shadow-sm'
                          : 'text-erp-text hover:bg-erp-subcard'
                      }`}
                      style={isCurrent ? { backgroundColor: primaryColor } : undefined}
                    >
                      {mName.slice(0, 3)}
                    </button>
                  );
                })}
              </div>
            ) : (
              <div className="px-3 pb-2">
                {/* Weekday headers */}
                <div className="grid grid-cols-7 mb-1">
                  {WEEKDAYS_MON.map((wd, idx) => (
                    <span
                      key={idx}
                      className="h-8 flex items-center justify-center text-[11px] font-medium text-erp-muted"
                    >
                      {wd}
                    </span>
                  ))}
                </div>

                {/* Days grid */}
                <div className="grid grid-cols-7 gap-y-0.5 place-items-center">
                  {calendarDays.map((cell) => {
                    return (
                      <button
                        key={cell.iso}
                        type="button"
                        disabled={cell.isDisabled}
                        onClick={() => handleSelectDay(cell.iso, cell.isDisabled)}
                        aria-label={formatDisplayDate(cell.iso, '', 'short')}
                        aria-pressed={cell.isSelected}
                        className={`w-9 h-9 rounded-full text-xs flex items-center justify-center tabular-nums transition-all ${
                          cell.isDisabled
                            ? 'text-erp-muted/35 cursor-not-allowed'
                            : cell.isSelected
                              ? 'text-white font-semibold shadow-sm'
                              : cell.inCurrentMonth
                                ? 'text-erp-text hover:bg-erp-subcard font-medium active:scale-90'
                                : 'text-erp-muted/55 hover:bg-erp-subcard active:scale-90'
                        }`}
                        style={
                          cell.isSelected
                            ? { backgroundColor: primaryColor }
                            : cell.isToday && !cell.isDisabled
                              ? {
                                  boxShadow: `inset 0 0 0 1.5px ${primaryColor}`,
                                  color: primaryColor,
                                  fontWeight: 600,
                                }
                              : undefined
                        }
                      >
                        {cell.day}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Footer actions (single-line per AGENTS.md) */}
            <div className="px-4 py-2.5 border-t border-erp-border flex items-center justify-between gap-2 bg-erp-subcard/35">
              <div className="flex items-center gap-1">
                {allowClear && (
                  <button
                    type="button"
                    onClick={() => {
                      onChange('');
                      setOpen(false);
                    }}
                    className="px-3 py-1.5 rounded-full text-xs font-semibold text-erp-muted hover:text-erp-text hover:bg-erp-subcard transition-colors whitespace-nowrap shrink-0"
                  >
                    Limpiar
                  </button>
                )}
                {!todayDisabled && (
                  <button
                    type="button"
                    onClick={() => {
                      onChange(todayIso);
                      setOpen(false);
                    }}
                    className="px-3 py-1.5 rounded-full text-xs font-semibold hover:bg-erp-subcard transition-colors whitespace-nowrap shrink-0"
                    style={{ color: primaryColor }}
                  >
                    Hoy
                  </button>
                )}
              </div>

              <button
                type="button"
                onClick={() => setOpen(false)}
                className="px-3.5 py-1.5 rounded-full text-xs font-semibold text-erp-text hover:bg-erp-subcard transition-colors whitespace-nowrap shrink-0"
              >
                Cerrar
              </button>
            </div>
          </div>,
          document.body
        )}
    </div>
  );
};
