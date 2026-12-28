import React, { useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Check, ChevronDown, X } from 'lucide-react';

export interface M3SelectOption<T extends string = string> {
  value: T;
  label: string;
  dotClass?: string;
  description?: string;
}

interface M3SelectProps<T extends string = string> {
  value: T;
  options: M3SelectOption<T>[];
  onChange: (value: T) => void;
  ariaLabel?: string;
  title?: string;
  placeholder?: string;
  variant?: 'pill' | 'field';
  triggerClassName?: string;
  menuWidthClass?: string;
  showDotInTrigger?: boolean;
  fullWidth?: boolean;
  disabled?: boolean;
}

export function M3Select<T extends string = string>({
  value,
  options,
  onChange,
  ariaLabel,
  title,
  placeholder = 'Seleccionar',
  variant = 'pill',
  triggerClassName = '',
  menuWidthClass = 'min-w-[196px]',
  showDotInTrigger = true,
  fullWidth = false,
  disabled = false,
}: M3SelectProps<T>) {
  const [open, setOpen] = useState(false);
  const [isMobile, setIsMobile] = useState(() =>
    typeof window !== 'undefined' ? window.innerWidth < 640 : false
  );
  const [coords, setCoords] = useState<{
    top: number;
    left: number;
    width: number;
    openUp: boolean;
    ready: boolean;
  }>({
    top: 0,
    left: 0,
    width: 196,
    openUp: false,
    ready: false,
  });

  const triggerRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const listboxId = useId();

  const selected = options.find((o) => o.value === value) || null;

  useEffect(() => {
    const check = () => setIsMobile(window.innerWidth < 640);
    check();
    window.addEventListener('resize', check);
    return () => window.removeEventListener('resize', check);
  }, []);

  const updatePosition = () => {
    const el = triggerRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const estimatedHeight = Math.min(options.length * 42 + 16, 320);
    const spaceBelow = window.innerHeight - rect.bottom;
    const openUp = spaceBelow < estimatedHeight && rect.top > estimatedHeight;
    const width = Math.max(rect.width, 192);
    const left = Math.max(12, Math.min(rect.right - width, window.innerWidth - width - 12));
    const top = openUp ? rect.top - 8 : rect.bottom + 8;
    setCoords({ top, left, width, openUp, ready: true });
  };

  useLayoutEffect(() => {
    if (!open || isMobile) return;
    updatePosition();
    const onScrollOrResize = () => updatePosition();
    window.addEventListener('scroll', onScrollOrResize, true);
    window.addEventListener('resize', onScrollOrResize);
    return () => {
      window.removeEventListener('scroll', onScrollOrResize, true);
      window.removeEventListener('resize', onScrollOrResize);
    };
  }, [open, isMobile, options.length]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    const onPointerDown = (e: MouseEvent) => {
      const target = e.target as Node;
      if (
        triggerRef.current?.contains(target) ||
        menuRef.current?.contains(target)
      ) {
        return;
      }
      setOpen(false);
    };
    document.addEventListener('keydown', onKeyDown);
    document.addEventListener('mousedown', onPointerDown);
    return () => {
      document.removeEventListener('keydown', onKeyDown);
      document.removeEventListener('mousedown', onPointerDown);
    };
  }, [open]);

  const defaultBase =
    variant === 'field'
      ? 'h-10 px-4 rounded-2xl bg-erp-subcard border border-erp-border text-xs font-medium text-erp-text hover:border-brand-500/40'
      : 'h-10 pl-3.5 pr-3 rounded-full bg-erp-subcard border border-erp-border text-xs font-semibold text-erp-text';

  const handleSelect = (optValue: T) => {
    onChange(optValue);
    setOpen(false);
  };

  const menuPortal =
    open && typeof document !== 'undefined' && (isMobile || coords.ready)
      ? createPortal(
          isMobile ? (
            <div className="fixed inset-0 z-[120] flex flex-col justify-end sm:hidden">
              <div
                className="absolute inset-0 bg-black/45 backdrop-blur-[2px] animate-in fade-in duration-150"
                onClick={() => setOpen(false)}
              />
              <div
                ref={menuRef}
                role="listbox"
                id={listboxId}
                aria-label={ariaLabel || title || placeholder}
                className="relative w-full bg-white dark:bg-zinc-900 rounded-t-[1.75rem] border-t border-erp-border shadow-2xl pb-[calc(1rem+env(safe-area-inset-bottom,0px))] max-h-[75dvh] flex flex-col animate-in slide-in-from-bottom duration-200"
              >
                <div className="flex justify-center pt-2.5 pb-1">
                  <span className="w-10 h-1 rounded-full bg-zinc-300 dark:bg-zinc-700" />
                </div>
                <div className="flex items-center justify-between px-5 pb-3 pt-1 border-b border-erp-border/70">
                  <span className="text-sm font-semibold text-erp-text">
                    {title || ariaLabel || placeholder}
                  </span>
                  <button
                    type="button"
                    onClick={() => setOpen(false)}
                    className="w-8 h-8 rounded-full bg-erp-subcard text-erp-muted flex items-center justify-center"
                    aria-label="Cerrar"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
                <div className="overflow-y-auto p-3 space-y-1">
                  {options.map((opt) => {
                    const isActive = opt.value === value;
                    return (
                      <button
                        key={opt.value}
                        type="button"
                        role="option"
                        aria-selected={isActive}
                        onClick={() => handleSelect(opt.value)}
                        className={`w-full h-12 px-4 rounded-2xl flex items-center justify-between gap-3 text-left transition-colors ${
                          isActive
                            ? 'bg-brand-500/12 text-brand-700 dark:text-brand-300 font-semibold'
                            : 'text-erp-text hover:bg-erp-subcard font-medium'
                        }`}
                      >
                        <span className="flex items-center gap-3 min-w-0">
                          {opt.dotClass && (
                            <span className={`w-2.5 h-2.5 rounded-full shrink-0 ${opt.dotClass}`} />
                          )}
                          <span className="text-sm truncate">{opt.label}</span>
                        </span>
                        {isActive && <Check className="w-4 h-4 shrink-0 text-brand-500" strokeWidth={2.5} />}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          ) : (
            <div
              ref={menuRef}
              role="listbox"
              id={listboxId}
              aria-label={ariaLabel || title || placeholder}
              style={{
                position: 'fixed',
                top: coords.top,
                left: coords.left,
                minWidth: coords.width,
                transform: coords.openUp ? 'translateY(-100%)' : undefined,
                transformOrigin: coords.openUp ? 'bottom right' : 'top right',
              }}
              className={`z-[120] ${menuWidthClass} max-h-72 overflow-y-auto p-1.5 rounded-2xl bg-white dark:bg-zinc-900 border border-zinc-200/90 dark:border-zinc-700/80 shadow-xl ring-1 ring-black/5 dark:ring-white/5 space-y-0.5 animate-in fade-in zoom-in-95 duration-120`}
            >
              {options.map((opt) => {
                const isActive = opt.value === value;
                return (
                  <button
                    key={opt.value}
                    type="button"
                    role="option"
                    aria-selected={isActive}
                    onClick={() => handleSelect(opt.value)}
                    className={`w-full px-3 py-2 rounded-xl flex items-center justify-between gap-2.5 text-left text-xs transition-colors ${
                      isActive
                        ? 'bg-brand-500/12 text-brand-700 dark:text-brand-300 font-semibold'
                        : 'text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-800 font-medium'
                    }`}
                  >
                    <span className="flex items-center gap-2.5 min-w-0">
                      {opt.dotClass && (
                        <span className={`w-2 h-2 rounded-full shrink-0 ${opt.dotClass}`} />
                      )}
                      <span className="truncate">{opt.label}</span>
                    </span>
                    {isActive && <Check className="w-3.5 h-3.5 shrink-0 text-brand-500" strokeWidth={2.5} />}
                  </button>
                );
              })}
            </div>
          ),
          document.body
        )
      : null;

  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        disabled={disabled}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={listboxId}
        aria-label={ariaLabel}
        title={title}
        onClick={() => {
          if (!open && !isMobile) updatePosition();
          setOpen((v) => !v);
        }}
        className={`inline-flex items-center justify-between gap-2 whitespace-nowrap cursor-pointer focus:outline-none focus:ring-2 focus:ring-brand-500/20 transition-all active:scale-[0.98] disabled:opacity-50 ${
          fullWidth ? 'w-full' : ''
        } ${triggerClassName || defaultBase}`}
      >
        <span className="inline-flex items-center gap-2 min-w-0 truncate">
          {showDotInTrigger && selected?.dotClass && (
            <span className={`w-2 h-2 rounded-full shrink-0 ${selected.dotClass}`} />
          )}
          <span className="truncate">{selected ? selected.label : placeholder}</span>
        </span>
        <ChevronDown
          className={`w-3.5 h-3.5 shrink-0 opacity-70 transition-transform duration-150 ${
            open ? 'rotate-180' : ''
          }`}
        />
      </button>
      {menuPortal}
    </>
  );
}
