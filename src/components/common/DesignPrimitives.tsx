import React from 'react';

export type StatusTone = 'neutral' | 'brand' | 'success' | 'warning' | 'danger' | 'info';

const STATUS_TONE_CLASSES: Record<StatusTone, { pill: string; dot: string }> = {
  neutral: {
    pill: 'bg-erp-subcard text-erp-muted border-erp-border',
    dot: 'bg-zinc-400 dark:bg-zinc-500',
  },
  brand: {
    pill: 'bg-brand-500/10 text-brand-700 dark:text-brand-300 border-brand-500/25',
    dot: 'bg-brand-500',
  },
  success: {
    pill: 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border-emerald-500/25',
    dot: 'bg-emerald-500',
  },
  warning: {
    pill: 'bg-amber-500/10 text-amber-700 dark:text-amber-300 border-amber-500/25',
    dot: 'bg-amber-500',
  },
  danger: {
    pill: 'bg-rose-500/10 text-rose-700 dark:text-rose-300 border-rose-500/25',
    dot: 'bg-rose-500',
  },
  info: {
    pill: 'bg-sky-500/10 text-sky-700 dark:text-sky-300 border-sky-500/25',
    dot: 'bg-sky-500',
  },
};

export interface StatusBadgeProps {
  label: React.ReactNode;
  tone?: StatusTone;
  withDot?: boolean;
  className?: string;
}

export const StatusBadge: React.FC<StatusBadgeProps> = ({
  label,
  tone = 'neutral',
  withDot = false,
  className = '',
}) => {
  const styles = STATUS_TONE_CLASSES[tone];
  return (
    <span
      className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 text-[11px] font-semibold tracking-wide border whitespace-nowrap shrink-0 ${styles.pill} ${className}`}
      style={{ borderRadius: 'var(--erp-radius-badge)' }}
    >
      {withDot && <span className={`w-1.5 h-1.5 rounded-full shrink-0 ${styles.dot}`} aria-hidden="true" />}
      {label}
    </span>
  );
};

export interface PageHeaderProps {
  title: React.ReactNode;
  subtitle?: React.ReactNode;
  badge?: React.ReactNode;
  icon?: React.ReactNode;
  actions?: React.ReactNode;
  className?: string;
}

export const PageHeader: React.FC<PageHeaderProps> = ({
  title,
  subtitle,
  badge,
  icon,
  actions,
  className = '',
}) => {
  return (
    <header
      className={`flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between pb-4 border-b border-erp-border ${className}`}
    >
      <div className="flex items-start gap-3 min-w-0">
        {icon && (
          <div
            className="w-10 h-10 shrink-0 flex items-center justify-center bg-brand-500/10 text-brand-600 dark:text-brand-400 border border-brand-500/20"
            style={{ borderRadius: 'var(--erp-radius-control)' }}
          >
            {icon}
          </div>
        )}
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-erp-text truncate">
              {title}
            </h1>
            {badge}
          </div>
          {subtitle && (
            <p className="mt-0.5 text-xs sm:text-sm text-erp-muted leading-snug">
              {subtitle}
            </p>
          )}
        </div>
      </div>
      {actions && (
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {actions}
        </div>
      )}
    </header>
  );
};

export interface KpiCardProps {
  label: string;
  value: React.ReactNode;
  helper?: React.ReactNode;
  delta?: { label: string; tone?: StatusTone };
  icon?: React.ReactNode;
  tone?: StatusTone;
  className?: string;
  onClick?: () => void;
}

export const KpiCard: React.FC<KpiCardProps> = ({
  label,
  value,
  helper,
  delta,
  icon,
  tone = 'brand',
  className = '',
  onClick,
}) => {
  const iconTone = STATUS_TONE_CLASSES[tone].pill;
  const Wrapper: React.ElementType = onClick ? 'button' : 'div';
  return (
    <Wrapper
      type={onClick ? 'button' : undefined}
      onClick={onClick}
      className={`saas-card p-4 text-left flex flex-col justify-between gap-3 ${
        onClick ? 'cursor-pointer hover:border-brand-500/50 transition-colors' : ''
      } ${className}`}
    >
      <div className="flex items-start justify-between gap-2">
        <span className="text-xs font-medium text-erp-muted leading-tight">{label}</span>
        {icon && (
          <span
            className={`w-8 h-8 shrink-0 flex items-center justify-center border ${iconTone}`}
            style={{ borderRadius: 'var(--erp-radius-control)' }}
          >
            {icon}
          </span>
        )}
      </div>
      <div>
        <div className="text-2xl sm:text-3xl font-bold tracking-tight tabular-nums text-erp-text">
          {value}
        </div>
        {(helper || delta) && (
          <div className="mt-1.5 flex flex-wrap items-center gap-2">
            {delta && <StatusBadge label={delta.label} tone={delta.tone || 'neutral'} />}
            {helper && <span className="text-xs text-erp-muted">{helper}</span>}
          </div>
        )}
      </div>
    </Wrapper>
  );
};

export interface FilterBarProps {
  children: React.ReactNode;
  actions?: React.ReactNode;
  className?: string;
}

export const FilterBar: React.FC<FilterBarProps> = ({ children, actions, className = '' }) => {
  return (
    <div
      className={`saas-card p-3 flex flex-col gap-2.5 lg:flex-row lg:items-center lg:justify-between ${className}`}
    >
      <div className="flex flex-wrap items-center gap-2 flex-1 min-w-0">{children}</div>
      {actions && <div className="flex flex-wrap items-center gap-2 shrink-0">{actions}</div>}
    </div>
  );
};

export interface EmptyStateProps {
  icon?: React.ReactNode;
  title: string;
  description?: string;
  action?: React.ReactNode;
  className?: string;
}

export const EmptyState: React.FC<EmptyStateProps> = ({
  icon,
  title,
  description,
  action,
  className = '',
}) => {
  return (
    <div
      className={`saas-card px-6 py-12 flex flex-col items-center justify-center text-center ${className}`}
    >
      {icon && (
        <div
          className="w-12 h-12 mb-3 flex items-center justify-center bg-erp-subcard border border-erp-border text-erp-muted"
          style={{ borderRadius: 'var(--erp-radius-card)' }}
        >
          {icon}
        </div>
      )}
      <h3 className="text-sm sm:text-base font-semibold text-erp-text">{title}</h3>
      {description && (
        <p className="mt-1 max-w-md text-xs sm:text-sm text-erp-muted leading-relaxed">
          {description}
        </p>
      )}
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
};

// ============================================================================
// NUEVOS PRIMITIVOS CALM CRAFT (MAYDIN / WALLBOX / SLASHPRO)
// ============================================================================

export interface StatusDotProps {
  label: React.ReactNode;
  tone?: StatusTone;
  className?: string;
}

/**
 * Indicador de estado minimalista ("● Pagado", "● En ruta") sin relleno pesado.
 * Ideal para tablas de alta densidad y tarjetas móviles.
 */
export const StatusDot: React.FC<StatusDotProps> = ({
  label,
  tone = 'neutral',
  className = '',
}) => {
  const dotClass = STATUS_TONE_CLASSES[tone].dot;
  return (
    <span
      className={`inline-flex items-center gap-1.5 text-xs font-medium text-erp-text whitespace-nowrap shrink-0 ${className}`}
    >
      <span className={`w-1.5 h-1.5 rounded-full shrink-0 ${dotClass}`} aria-hidden="true" />
      <span>{label}</span>
    </span>
  );
};

export interface SegmentedOption<T extends string = string> {
  value: T;
  label: string;
  icon?: React.ReactNode;
  count?: number;
}

export interface SegmentedViewSwitchProps<T extends string = string> {
  options: SegmentedOption<T>[];
  value: T;
  onChange: (value: T) => void;
  ariaLabel?: string;
  className?: string;
}

/**
 * Selector segmentado de vistas ("Lista | Tablero | Línea") estilo Maydin.
 */
export function SegmentedViewSwitch<T extends string = string>({
  options,
  value,
  onChange,
  ariaLabel = 'Cambiar vista',
  className = '',
}: SegmentedViewSwitchProps<T>) {
  return (
    <div
      role="tablist"
      aria-label={ariaLabel}
      className={`inline-flex items-center gap-0.5 p-1 bg-erp-subcard border border-erp-border rounded-xl shrink-0 ${className}`}
    >
      {options.map((opt) => {
        const active = opt.value === value;
        return (
          <button
            key={opt.value}
            type="button"
            role="tab"
            aria-selected={active}
            onClick={() => onChange(opt.value)}
            className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs transition-all whitespace-nowrap shrink-0 ${
              active
                ? 'bg-erp-card text-erp-text font-semibold border border-erp-border shadow-[0_1px_2px_rgba(0,0,0,0.06)] dark:shadow-none'
                : 'text-erp-muted font-medium hover:text-erp-text border border-transparent'
            }`}
          >
            {opt.icon && <span className="shrink-0 opacity-80">{opt.icon}</span>}
            <span>{opt.label}</span>
            {typeof opt.count === 'number' && (
              <span
                className={`text-[10px] font-mono tabular-nums px-1.5 py-0.5 rounded-md ${
                  active
                    ? 'bg-erp-subcard text-erp-text'
                    : 'bg-black/[0.04] dark:bg-white/[0.06] text-erp-muted'
                }`}
              >
                {opt.count}
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
}

export interface FilterChipOption<T extends string = string> {
  value: T;
  label: string;
  count?: number;
  tone?: StatusTone;
}

export interface ActiveFilterToken {
  id: string;
  label: string;
  onRemove: () => void;
}

export interface FilterChipBarProps<T extends string = string> {
  chips: FilterChipOption<T>[];
  value: T;
  onChange: (value: T) => void;
  activeTokens?: ActiveFilterToken[];
  onClearAll?: () => void;
  rightSlot?: React.ReactNode;
  className?: string;
}

/**
 * Barra de píldoras con contadores + tokens de filtros activos removibles (estilo Maydin Reports).
 */
export function FilterChipBar<T extends string = string>({
  chips,
  value,
  onChange,
  activeTokens = [],
  onClearAll,
  rightSlot,
  className = '',
}: FilterChipBarProps<T>) {
  return (
    <div className={`space-y-2 ${className}`}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5 scrollbar-none">
          {chips.map((chip) => {
            const active = chip.value === value;
            return (
              <button
                key={chip.value}
                type="button"
                onClick={() => onChange(chip.value)}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-full text-xs transition-all whitespace-nowrap shrink-0 border ${
                  active
                    ? 'bg-zinc-900 text-white border-zinc-900 dark:bg-zinc-100 dark:text-zinc-950 dark:border-zinc-100 font-semibold shadow-xs'
                    : 'bg-erp-card text-erp-muted border-erp-border hover:text-erp-text hover:border-erp-border-strong font-medium'
                }`}
              >
                {chip.tone && !active && (
                  <span
                    className={`w-1.5 h-1.5 rounded-full shrink-0 ${STATUS_TONE_CLASSES[chip.tone].dot}`}
                    aria-hidden="true"
                  />
                )}
                <span>{chip.label}</span>
                {typeof chip.count === 'number' && (
                  <span
                    className={`text-[10px] font-mono tabular-nums px-1.5 py-0.2 rounded-full ${
                      active
                        ? 'bg-white/20 text-white dark:bg-black/15 dark:text-zinc-950'
                        : 'bg-erp-subcard text-erp-muted'
                    }`}
                  >
                    {chip.count}
                  </span>
                )}
              </button>
            );
          })}
        </div>
        {rightSlot && <div className="flex items-center gap-2 shrink-0">{rightSlot}</div>}
      </div>

      {activeTokens.length > 0 && (
        <div className="flex flex-wrap items-center gap-1.5 text-xs">
          {activeTokens.map((tok) => (
            <span
              key={tok.id}
              className="inline-flex items-center gap-1.5 pl-2.5 pr-1.5 py-1 rounded-lg bg-erp-subcard border border-erp-border text-[11px] font-medium text-erp-text"
            >
              <span>{tok.label}</span>
              <button
                type="button"
                onClick={tok.onRemove}
                aria-label={`Quitar filtro ${tok.label}`}
                className="w-4 h-4 rounded hover:bg-black/10 dark:hover:bg-white/10 flex items-center justify-center text-erp-muted hover:text-erp-text"
              >
                ×
              </button>
            </span>
          ))}
          {onClearAll && (
            <button
              type="button"
              onClick={onClearAll}
              className="text-[11px] font-semibold text-brand-600 dark:text-brand-400 hover:underline px-1.5 py-1 whitespace-nowrap shrink-0"
            >
              Limpiar todo
            </button>
          )}
        </div>
      )}
    </div>
  );
}

export interface BulkActionItem {
  id: string;
  label: string;
  icon?: React.ReactNode;
  danger?: boolean;
  onClick: () => void;
}

export interface BulkActionPillProps {
  selectedCount: number;
  onClearSelection: () => void;
  actions: BulkActionItem[];
  className?: string;
}

/**
 * Píldora oscura contextual de acciones en lote estilo Slashpro ("15 seleccionados | Acciones").
 */
export const BulkActionPill: React.FC<BulkActionPillProps> = ({
  selectedCount,
  onClearSelection,
  actions,
  className = '',
}) => {
  const [open, setOpen] = React.useState(false);
  const containerRef = React.useRef<HTMLDivElement>(null);

  React.useEffect(() => {
    if (!open) return;
    const onPointerDown = (e: PointerEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('pointerdown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [open]);

  if (selectedCount <= 0) return null;

  return (
    <div ref={containerRef} className={`relative inline-flex items-center ${className}`}>
      <div className="inline-flex items-center rounded-xl bg-zinc-900 dark:bg-zinc-100 text-white dark:text-zinc-950 shadow-sm border border-zinc-800 dark:border-zinc-200 overflow-hidden text-xs font-semibold">
        <button
          type="button"
          onClick={onClearSelection}
          title="Limpiar selección"
          className="px-2.5 py-1.5 hover:bg-white/10 dark:hover:bg-black/10 transition-colors tabular-nums whitespace-nowrap shrink-0"
        >
          {selectedCount} seleccionado{selectedCount === 1 ? '' : 's'} ×
        </button>
        <span className="w-px h-4 bg-white/20 dark:bg-black/15" aria-hidden="true" />
        <button
          type="button"
          aria-haspopup="menu"
          aria-expanded={open}
          onClick={() => setOpen((v) => !v)}
          className="px-3 py-1.5 hover:bg-white/10 dark:hover:bg-black/10 transition-colors inline-flex items-center gap-1 whitespace-nowrap shrink-0"
        >
          <span>Acciones</span>
          <span className="text-[10px] opacity-75">▾</span>
        </button>
      </div>

      {open && (
        <div
          role="menu"
          className="absolute right-0 top-full mt-1.5 min-w-[200px] rounded-xl bg-erp-elevated border border-erp-border shadow-xl p-1 z-40"
        >
          {actions.map((act) => (
            <button
              key={act.id}
              type="button"
              role="menuitem"
              onClick={() => {
                setOpen(false);
                act.onClick();
              }}
              className={`w-full flex items-center gap-2 px-2.5 py-2 rounded-lg text-xs font-medium text-left transition-colors whitespace-nowrap ${
                act.danger
                  ? 'text-rose-600 dark:text-rose-400 hover:bg-rose-500/10'
                  : 'text-erp-text hover:bg-erp-subcard'
              }`}
            >
              {act.icon && <span className="shrink-0 opacity-80">{act.icon}</span>}
              <span>{act.label}</span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
};
