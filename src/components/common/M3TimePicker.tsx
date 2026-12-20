import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Clock } from 'lucide-react';
import { useSettings } from '../../context/SettingsContext';

export interface M3TimePickerProps {
  value: string; // HH:mm or ''
  onChange: (value: string) => void;
  placeholder?: string;
  disabled?: boolean;
  required?: boolean;
  id?: string;
  name?: string;
  title?: string;
  ariaLabel?: string;
  className?: string;
  wrapperClassName?: string;
  variant?: 'field' | 'compact';
  allowClear?: boolean;
  showIcon?: boolean;
  minuteStep?: number;
}

const HOURS_24 = Array.from({ length: 24 }, (_, i) => i);

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

function parseTime(value: string): { hour: number; minute: number } {
  const m = /^(\d{1,2}):(\d{2})/.exec((value || '').trim());
  if (!m) return { hour: 12, minute: 0 };
  const h = Math.max(0, Math.min(23, Number(m[1]) || 0));
  const min = Math.max(0, Math.min(59, Number(m[2]) || 0));
  return { hour: h, minute: min };
}

function format12hLabel(hour: number, minute: number): string {
  const period = hour >= 12 ? 'p. m.' : 'a. m.';
  const h12 = hour % 12 === 0 ? 12 : hour % 12;
  return `${h12}:${pad2(minute)} ${period}`;
}

export const M3TimePicker: React.FC<M3TimePickerProps> = ({
  value,
  onChange,
  placeholder = '--:--',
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
  showIcon = true,
  minuteStep = 5,
}) => {
  const { customization } = useSettings();
  const primaryColor = customization?.primaryColor || '#2563eb';

  const triggerRef = useRef<HTMLButtonElement>(null);
  const popoverRef = useRef<HTMLDivElement>(null);
  const hourListRef = useRef<HTMLDivElement>(null);
  const minuteListRef = useRef<HTMLDivElement>(null);

  const [open, setOpen] = useState(false);
  const [coords, setCoords] = useState<{ top: number; left: number; openUp: boolean } | null>(null);

  const initial = useMemo(() => parseTime(value), [value]);
  const [draftHour, setDraftHour] = useState<number>(initial.hour);
  const [draftMinute, setDraftMinute] = useState<number>(initial.minute);

  const minuteOptions = useMemo(() => {
    const step = minuteStep > 0 && minuteStep <= 30 ? minuteStep : 5;
    const opts: number[] = [];
    for (let m = 0; m < 60; m += step) {
      opts.push(m);
    }
    if (value && !opts.includes(initial.minute)) {
      opts.push(initial.minute);
      opts.sort((a, b) => a - b);
    }
    return opts;
  }, [minuteStep, value, initial.minute]);

  const computeCoords = useCallback(() => {
    const el = triggerRef.current;
    if (!el) return null;
    const rect = el.getBoundingClientRect();
    const popW = 264;
    const popH = 328;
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

  useEffect(() => {
    if (!open) return;
    const parsed = parseTime(value);
    setDraftHour(parsed.hour);
    setDraftMinute(parsed.minute);
  }, [open, value]);

  useLayoutEffect(() => {
    if (!open) return;
    updatePosition();
    // Scroll active hour/minute into view cleanly
    const activeHourBtn = hourListRef.current?.querySelector(`[data-hour="${draftHour}"]`) as HTMLElement | null;
    activeHourBtn?.scrollIntoView({ block: 'center' });
    const activeMinBtn = minuteListRef.current?.querySelector(`[data-min="${draftMinute}"]`) as HTMLElement | null;
    activeMinBtn?.scrollIntoView({ block: 'center' });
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

  const applyTime = (h: number, m: number) => {
    onChange(`${pad2(h)}:${pad2(m)}`);
  };

  const defaultButtonClasses =
    variant === 'compact'
      ? 'inline-flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg bg-erp-card border border-erp-border text-xs text-erp-text hover:border-erp-border-strong focus:outline-none focus:ring-2 focus:ring-brand-500/30 transition-colors whitespace-nowrap tabular-nums'
      : 'w-full inline-flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-erp-input border border-erp-border text-xs sm:text-sm text-erp-text hover:border-erp-border-strong focus:outline-none focus:ring-2 focus:ring-brand-500/30 transition-colors tabular-nums';

  const displayText = value ? `${pad2(initial.hour)}:${pad2(initial.minute)}` : placeholder;

  return (
    <div className={wrapperClassName || 'relative w-full'}>
      {name && <input type="hidden" name={name} value={value} required={required} readOnly />}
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
        <span className={`truncate tabular-nums ${!value ? 'text-erp-muted' : ''}`}>
          {displayText}
        </span>
        {showIcon && <Clock className="h-3.5 w-3.5 shrink-0 text-erp-muted" />}
      </button>

      {open &&
        coords &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            ref={popoverRef}
            role="dialog"
            aria-label="Selector de hora"
            style={{
              top: coords.top,
              left: coords.left,
              width: 264,
              transformOrigin: coords.openUp ? 'bottom center' : 'top center',
            }}
            className="fixed z-[9999] rounded-[24px] bg-erp-card border border-erp-border shadow-2xl shadow-black/20 dark:shadow-black/50 overflow-hidden select-none animate-in fade-in zoom-in-95 duration-150"
          >
            {/* Material Design 3 Header */}
            <div className="px-5 pt-4 pb-3 border-b border-erp-border bg-erp-subcard/60">
              <div className="text-[11px] font-medium tracking-wide text-erp-muted">
                Seleccionar hora
              </div>
              <div className="mt-1 flex items-center justify-between gap-2">
                <div className="flex items-baseline gap-2">
                  <span className="text-[24px] leading-tight font-semibold tracking-tight text-erp-text tabular-nums">
                    {pad2(draftHour)}:{pad2(draftMinute)}
                  </span>
                  <span className="text-[11px] font-medium text-erp-muted tabular-nums">
                    {format12hLabel(draftHour, draftMinute)}
                  </span>
                </div>
                <div
                  className="w-8 h-8 rounded-full flex items-center justify-center shrink-0"
                  style={{
                    backgroundColor: `${primaryColor}1A`,
                    color: primaryColor,
                  }}
                >
                  <Clock className="w-4 h-4" />
                </div>
              </div>
            </div>

            {/* Dual scrollable columns: Hora | Minutos */}
            <div className="grid grid-cols-2 divide-x divide-erp-border px-1 py-2">
              <div className="flex flex-col">
                <div className="text-[10px] font-semibold uppercase tracking-wider text-erp-muted text-center pb-1.5">
                  Hora
                </div>
                <div
                  ref={hourListRef}
                  className="h-44 overflow-y-auto px-2 space-y-0.5 scrollbar-none"
                >
                  {HOURS_24.map((h) => {
                    const selected = h === draftHour;
                    return (
                      <button
                        key={h}
                        data-hour={h}
                        type="button"
                        onClick={() => {
                          setDraftHour(h);
                          applyTime(h, draftMinute);
                        }}
                        className={`w-full py-1.5 rounded-full text-xs font-semibold tabular-nums transition-all active:scale-95 ${
                          selected
                            ? 'text-white shadow-sm'
                            : 'text-erp-text hover:bg-erp-subcard'
                        }`}
                        style={selected ? { backgroundColor: primaryColor } : undefined}
                      >
                        {pad2(h)}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="flex flex-col">
                <div className="text-[10px] font-semibold uppercase tracking-wider text-erp-muted text-center pb-1.5">
                  Min
                </div>
                <div
                  ref={minuteListRef}
                  className="h-44 overflow-y-auto px-2 space-y-0.5 scrollbar-none"
                >
                  {minuteOptions.map((m) => {
                    const selected = m === draftMinute;
                    return (
                      <button
                        key={m}
                        data-min={m}
                        type="button"
                        onClick={() => {
                          setDraftMinute(m);
                          applyTime(draftHour, m);
                        }}
                        className={`w-full py-1.5 rounded-full text-xs font-semibold tabular-nums transition-all active:scale-95 ${
                          selected
                            ? 'text-white shadow-sm'
                            : 'text-erp-text hover:bg-erp-subcard'
                        }`}
                        style={selected ? { backgroundColor: primaryColor } : undefined}
                      >
                        {pad2(m)}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>

            {/* Footer actions */}
            <div className="px-4 py-2.5 border-t border-erp-border flex items-center justify-between gap-2 bg-erp-subcard/35">
              <div className="flex items-center gap-1">
                {allowClear && (
                  <button
                    type="button"
                    onClick={() => {
                      onChange('');
                      setOpen(false);
                    }}
                    className="px-2.5 py-1.5 rounded-full text-xs font-semibold text-erp-muted hover:text-erp-text hover:bg-erp-subcard transition-colors whitespace-nowrap shrink-0"
                  >
                    Limpiar
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => {
                    const now = new Date();
                    const h = now.getHours();
                    const m = now.getMinutes();
                    setDraftHour(h);
                    setDraftMinute(m);
                    applyTime(h, m);
                    setOpen(false);
                  }}
                  className="px-2.5 py-1.5 rounded-full text-xs font-semibold hover:bg-erp-subcard transition-colors whitespace-nowrap shrink-0"
                  style={{ color: primaryColor }}
                >
                  Ahora
                </button>
              </div>
              <button
                type="button"
                onClick={() => setOpen(false)}
                className="px-3 py-1.5 rounded-full text-xs font-semibold text-erp-text hover:bg-erp-subcard transition-colors whitespace-nowrap shrink-0"
              >
                Listo
              </button>
            </div>
          </div>,
          document.body
        )}
    </div>
  );
};
