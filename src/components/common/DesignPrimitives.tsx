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
