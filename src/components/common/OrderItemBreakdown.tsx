import React from 'react';
import { CartExtra, CartSubOptionSelection } from '../../types/catalog';
import { buildOrderItemBreakdown } from '../../utils/orderItemSummary';

export interface OrderItemBreakdownProps {
  subOptions?: CartSubOptionSelection[];
  extras?: CartExtra[];
  currencySymbol?: string;
  showPrices?: boolean;
  variant?: 'default' | 'compact' | 'kds' | 'dark';
  className?: string;
}

export const OrderItemBreakdown: React.FC<OrderItemBreakdownProps> = ({
  subOptions,
  extras,
  currencySymbol = 'S/',
  showPrices = true,
  variant = 'default',
  className = '',
}) => {
  const breakdown = buildOrderItemBreakdown({ subOptions, extras });
  if (!breakdown.hasDetails) return null;

  const isDark = variant === 'dark';
  const isKds = variant === 'kds';
  const isCompact = variant === 'compact';

  const textSize = isKds ? 'text-xs' : isCompact ? 'text-[11px]' : 'text-xs';
  const mutedText = isDark
    ? 'text-slate-300'
    : isKds
      ? 'text-slate-700 dark:text-slate-200'
      : 'text-slate-600 dark:text-slate-300';
  const labelText = isDark
    ? 'text-slate-100 font-semibold'
    : 'text-slate-800 dark:text-slate-100 font-semibold';
  const includedBadge = isDark
    ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/30'
    : 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-300 dark:border-emerald-800/60';
  const dividerClass = isDark
    ? 'border-white/15'
    : 'border-slate-200/90 dark:border-slate-700/80';
  const extraTitleClass = isDark
    ? 'text-amber-300'
    : 'text-amber-700 dark:text-amber-400';
  const extraItemClass = isDark
    ? 'text-amber-200'
    : 'text-slate-800 dark:text-slate-100';
  const priceClass = isDark
    ? 'text-amber-300/90'
    : 'text-amber-700 dark:text-amber-400';

  return (
    <div className={`${textSize} leading-snug space-y-1 ${className}`}>
      {(breakdown.groupedSelections.length > 0 || breakdown.includedItems.length > 0) && (
        <div className="space-y-0.5">
          {breakdown.groupedSelections.map((group) => (
            <p key={group.groupId} className={mutedText}>
              <span className={labelText}>{group.groupName}:</span>{' '}
              {group.items.map((it, idx) => (
                <React.Fragment key={`${group.groupId}-${idx}`}>
                  {idx > 0 && <span className="mx-1 opacity-50">·</span>}
                  <span>{it.label}</span>
                  {showPrices && it.priceDelta > 0 && (
                    <span className={`ml-1 font-medium ${priceClass}`}>
                      (+{currencySymbol} {it.priceDelta.toFixed(2)})
                    </span>
                  )}
                </React.Fragment>
              ))}
            </p>
          ))}

          {breakdown.includedItems.length > 0 && (
            <div className="flex items-start gap-1.5 pt-0.5">
              <span
                className={`inline-flex shrink-0 items-center rounded px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wide border ${includedBadge}`}
              >
                Incluye
              </span>
              <span className={`${mutedText} pt-0.5`}>
                {breakdown.includedItems.map((it) => it.label).join(' + ')}
              </span>
            </div>
          )}
        </div>
      )}

      {breakdown.additionalItems.length > 0 && (
        <div
          className={
            breakdown.groupedSelections.length > 0 || breakdown.includedItems.length > 0
              ? `mt-1.5 pt-1.5 border-t border-dashed ${dividerClass} space-y-0.5`
              : 'space-y-0.5'
          }
        >
          <p className={`text-[10px] font-bold uppercase tracking-wide ${extraTitleClass}`}>
            + Adicionales
          </p>
          <div className="space-y-0.5">
            {breakdown.additionalItems.map((add, idx) => (
              <div
                key={`add-${idx}`}
                className={`flex items-baseline justify-between gap-2 ${extraItemClass}`}
              >
                <span className="font-medium">
                  + {add.quantity > 1 ? `${add.quantity}x ` : ''}
                  {add.label}
                </span>
                {showPrices && add.price > 0 && (
                  <span className={`shrink-0 font-semibold tabular-nums ${priceClass}`}>
                    +{currencySymbol} {add.price.toFixed(2)}
                  </span>
                )}
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};
