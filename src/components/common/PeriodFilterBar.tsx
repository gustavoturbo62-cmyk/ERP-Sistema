import React from 'react';
import { M3DatePicker } from './M3DatePicker';

export type PeriodPreset = 'today' | 'yesterday' | '7d' | '30d' | 'custom';

export interface PeriodRangeInfo {
  start: Date;
  end: Date;
  prevStart: Date;
  prevEnd: Date;
  daysCount: number;
  isSingleDay: boolean;
  shortLabel: string;
  titleSuffix: string;
  comparisonLabel: string;
  goalSuffix: string;
  dateKey: string | null;
  fetchDays: number;
}

export function startOfLocalDay(d: Date): Date {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate(), 0, 0, 0, 0);
}

export function endOfLocalDay(d: Date): Date {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate(), 23, 59, 59, 999);
}

export function addLocalDays(d: Date, delta: number): Date {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate() + delta, 0, 0, 0, 0);
}

export function toLocalDateInputValue(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function parseLocalDateInput(value: string): Date | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec((value || '').trim());
  if (!match) return null;
  const y = Number(match[1]);
  const m = Number(match[2]) - 1;
  const d = Number(match[3]);
  const parsed = new Date(y, m, d, 0, 0, 0, 0);
  if (Number.isNaN(parsed.getTime())) return null;
  return parsed;
}

export function isInLocalDateRange(
  isoOrDate: string | Date,
  startInclusive: Date,
  endInclusive: Date
): boolean {
  const d = typeof isoOrDate === 'string' ? new Date(isoOrDate) : isoOrDate;
  if (Number.isNaN(d.getTime())) return false;
  const t = d.getTime();
  return t >= startInclusive.getTime() && t <= endInclusive.getTime();
}

export function isSameLocalDay(isoOrDate: string | Date, ref: Date): boolean {
  const d = typeof isoOrDate === 'string' ? new Date(isoOrDate) : isoOrDate;
  if (Number.isNaN(d.getTime())) return false;
  return (
    d.getFullYear() === ref.getFullYear() &&
    d.getMonth() === ref.getMonth() &&
    d.getDate() === ref.getDate()
  );
}

export function formatShortDateEs(d: Date): string {
  return d.toLocaleDateString('es-PE', { day: 'numeric', month: 'short' }).replace('.', '');
}

export function formatOrderAgeEs(isoOrDate: string | Date, nowMs: number): string {
  const d = typeof isoOrDate === 'string' ? new Date(isoOrDate) : isoOrDate;
  if (Number.isNaN(d.getTime())) return '—';
  const diffMin = Math.max(1, Math.round((nowMs - d.getTime()) / 60000));
  if (diffMin < 60) return `${diffMin}m`;
  if (diffMin < 24 * 60) {
    const h = Math.floor(diffMin / 60);
    const m = diffMin % 60;
    return m > 0 ? `${h}h ${m}m` : `${h}h`;
  }
  const hh = String(d.getHours()).padStart(2, '0');
  const mm = String(d.getMinutes()).padStart(2, '0');
  return `${formatShortDateEs(d)} · ${hh}:${mm}`;
}

export function computePeriodRange(
  period: PeriodPreset,
  todayDate: Date,
  customDateStr: string
): PeriodRangeInfo {
  const yesterday = addLocalDays(todayDate, -1);
  if (period === 'yesterday') {
    return {
      start: yesterday,
      end: endOfLocalDay(yesterday),
      prevStart: addLocalDays(yesterday, -1),
      prevEnd: endOfLocalDay(addLocalDays(yesterday, -1)),
      daysCount: 1,
      isSingleDay: true,
      shortLabel: `ayer (${formatShortDateEs(yesterday)})`,
      titleSuffix: 'ayer',
      comparisonLabel: 'vs anteayer',
      goalSuffix: 'Meta diaria',
      dateKey: toLocalDateInputValue(yesterday),
      fetchDays: 2,
    };
  }
  if (period === '7d') {
    const start = addLocalDays(todayDate, -6);
    const prevStart = addLocalDays(start, -7);
    const prevEnd = endOfLocalDay(addLocalDays(start, -1));
    return {
      start,
      end: endOfLocalDay(todayDate),
      prevStart,
      prevEnd,
      daysCount: 7,
      isSingleDay: false,
      shortLabel: 'últimos 7 días',
      titleSuffix: '(7 días)',
      comparisonLabel: 'vs 7d ant.',
      goalSuffix: 'Meta 7 días',
      dateKey: null,
      fetchDays: 7,
    };
  }
  if (period === '30d') {
    const start = addLocalDays(todayDate, -29);
    const prevStart = addLocalDays(start, -30);
    const prevEnd = endOfLocalDay(addLocalDays(start, -1));
    return {
      start,
      end: endOfLocalDay(todayDate),
      prevStart,
      prevEnd,
      daysCount: 30,
      isSingleDay: false,
      shortLabel: 'últimos 30 días',
      titleSuffix: '(30 días)',
      comparisonLabel: 'vs 30d ant.',
      goalSuffix: 'Meta 30 días',
      dateKey: null,
      fetchDays: 30,
    };
  }
  if (period === 'custom') {
    const parsed = parseLocalDateInput(customDateStr) || todayDate;
    const diffMs = todayDate.getTime() - parsed.getTime();
    const diffDays = Math.max(0, Math.round(diffMs / 86400000));
    const prev = addLocalDays(parsed, -1);
    const formatted = formatShortDateEs(parsed);
    return {
      start: parsed,
      end: endOfLocalDay(parsed),
      prevStart: prev,
      prevEnd: endOfLocalDay(prev),
      daysCount: 1,
      isSingleDay: true,
      shortLabel: formatted,
      titleSuffix: `(${formatted})`,
      comparisonLabel: 'vs día ant.',
      goalSuffix: 'Meta diaria',
      dateKey: toLocalDateInputValue(parsed),
      fetchDays: Math.min(90, Math.max(1, diffDays + 1)),
    };
  }
  return {
    start: todayDate,
    end: endOfLocalDay(todayDate),
    prevStart: yesterday,
    prevEnd: endOfLocalDay(yesterday),
    daysCount: 1,
    isSingleDay: true,
    shortLabel: 'hoy',
    titleSuffix: 'hoy',
    comparisonLabel: 'vs ayer',
    goalSuffix: 'Meta diaria',
    dateKey: toLocalDateInputValue(todayDate),
    fetchDays: 1,
  };
}

interface PeriodFilterBarProps {
  period: PeriodPreset;
  onPeriodChange: (period: PeriodPreset) => void;
  customDate: string;
  onCustomDateChange: (isoDate: string) => void;
  maxDate?: string;
  showRanges?: boolean;
  className?: string;
}

export const PeriodFilterBar: React.FC<PeriodFilterBarProps> = ({
  period,
  onPeriodChange,
  customDate,
  onCustomDateChange,
  maxDate,
  showRanges = true,
  className = '',
}) => {
  const options: Array<{ id: Exclude<PeriodPreset, 'custom'>; label: string }> = showRanges
    ? [
        { id: 'today', label: 'Hoy' },
        { id: 'yesterday', label: 'Ayer' },
        { id: '7d', label: '7 días' },
        { id: '30d', label: '30 días' },
      ]
    : [
        { id: 'today', label: 'Hoy' },
        { id: 'yesterday', label: 'Ayer' },
      ];

  return (
    <div
      className={`flex items-center gap-1 p-1 rounded-full bg-erp-card border border-erp-border overflow-x-auto max-w-full scrollbar-none ${className}`}
      role="group"
      aria-label="Seleccionar período"
    >
      {options.map((opt) => {
        const active = period === opt.id;
        return (
          <button
            key={opt.id}
            type="button"
            onClick={() => onPeriodChange(opt.id)}
            className={`px-2.5 py-1 rounded-full text-xs transition-all whitespace-nowrap shrink-0 active:scale-95 ${
              active
                ? 'bg-zinc-900 text-white dark:bg-zinc-100 dark:text-zinc-950 font-semibold'
                : 'text-erp-muted hover:text-erp-text font-medium'
            }`}
          >
            {opt.label}
          </button>
        );
      })}
      <M3DatePicker
        value={customDate}
        max={maxDate}
        variant="pill"
        displayFormat="short"
        active={period === 'custom'}
        ariaLabel="Elegir fecha específica"
        title="Elegir una fecha específica"
        onChange={(nextVal) => {
          if (nextVal) {
            onCustomDateChange(nextVal);
            onPeriodChange('custom');
          }
        }}
      />
    </div>
  );
};
