import React, { useMemo, useRef, useState } from 'react';
import {
  Check,
  AlertTriangle,
  Info,
  XCircle,
  Flame,
  X,
} from 'lucide-react';
import { useSettings, ToastItem } from '../../context/SettingsContext';
import { StoreToastPosition, StoreToastVariant } from '../../types/settings';

export interface StoreToastStyleMeta {
  id: StoreToastVariant;
  name: string;
  desc: string;
  badge?: string;
}

export const STORE_TOAST_STYLES: StoreToastStyleMeta[] = [
  {
    id: 'micro-pill',
    name: 'Micro Cápsula',
    desc: 'Píldora compacta en 1 línea, ultra discreta estilo app de delivery.',
    badge: 'Recomendado',
  },
  {
    id: 'frosted-glass',
    name: 'Cristal Translúcido',
    desc: 'Vidrio esmerilado con blur suave que deja entrever las fotos de la carta.',
  },
  {
    id: 'notch-island',
    name: 'Isla Dinámica Compacta',
    desc: 'Cápsula negra flotante con punto de estado vivo tipo iOS Dynamic Island.',
  },
  {
    id: 'soft-tint',
    name: 'Tinte Suave',
    desc: 'Fondo pastel semántico de alto contraste sin sombras pesadas.',
  },
  {
    id: 'accent-bar',
    name: 'Línea de Acento',
    desc: 'Tarjeta limpia con barra lateral fina de 3px según el tipo de aviso.',
  },
  {
    id: 'outline-mono',
    name: 'Editorial Minimal',
    desc: 'Superficie sólida del tema con borde fino definido, cero ruido visual.',
  },
  {
    id: 'brand-chip',
    name: 'Identidad de Marca',
    desc: 'Integra el color principal de tu tienda en el distintivo de estado.',
  },
  {
    id: 'progress-slim',
    name: 'Barra de Tiempo Fina',
    desc: 'Micro-tarjeta con línea de progreso de 2px que indica cuándo desaparece.',
  },
];

export const STORE_TOAST_POSITIONS: {
  id: StoreToastPosition;
  label: string;
  short: string;
  row: 'top' | 'bottom';
  col: 'left' | 'center' | 'right';
}[] = [
  { id: 'top-left', label: 'Arriba Izquierda', short: 'Sup. Izq.', row: 'top', col: 'left' },
  { id: 'top-center', label: 'Arriba Centro', short: 'Sup. Centro', row: 'top', col: 'center' },
  { id: 'top-right', label: 'Arriba Derecha', short: 'Sup. Der.', row: 'top', col: 'right' },
  { id: 'bottom-left', label: 'Abajo Izquierda', short: 'Inf. Izq.', row: 'bottom', col: 'left' },
  { id: 'bottom-center', label: 'Abajo Centro', short: 'Inf. Centro', row: 'bottom', col: 'center' },
  { id: 'bottom-right', label: 'Abajo Derecha', short: 'Inf. Der.', row: 'bottom', col: 'right' },
];

interface StoreToastContainerProps {
  isLightTheme?: boolean;
  accentColor?: string;
  hasFloatingCartPill?: boolean;
  /** Optional preview overrides (used in Admin preview modal/card) */
  previewVariant?: StoreToastVariant;
  previewPosition?: StoreToastPosition;
  previewItems?: ToastItem[];
  onDismissPreview?: (id: string) => void;
}

const getToneMeta = (type: ToastItem['type']) => {
  switch (type) {
    case 'success':
      return {
        dot: 'bg-emerald-500',
        ring: 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400',
        bar: 'bg-emerald-500',
        borderLeft: 'border-l-emerald-500',
        softLight: 'bg-emerald-50 border-emerald-200/90 text-emerald-950',
        softDark: 'bg-emerald-950/85 border-emerald-800/70 text-emerald-50',
        icon: <Check className="w-3.5 h-3.5 stroke-[2.6]" />,
      };
    case 'warning':
      return {
        dot: 'bg-amber-500',
        ring: 'bg-amber-500/15 text-amber-600 dark:text-amber-400',
        bar: 'bg-amber-500',
        borderLeft: 'border-l-amber-500',
        softLight: 'bg-amber-50 border-amber-200/90 text-amber-950',
        softDark: 'bg-amber-950/85 border-amber-800/70 text-amber-50',
        icon: <AlertTriangle className="w-3.5 h-3.5" />,
      };
    case 'error':
      return {
        dot: 'bg-rose-500',
        ring: 'bg-rose-500/15 text-rose-600 dark:text-rose-400',
        bar: 'bg-rose-500',
        borderLeft: 'border-l-rose-500',
        softLight: 'bg-rose-50 border-rose-200/90 text-rose-950',
        softDark: 'bg-rose-950/85 border-rose-800/70 text-rose-50',
        icon: <XCircle className="w-3.5 h-3.5" />,
      };
    case 'critical':
      return {
        dot: 'bg-rose-500',
        ring: 'bg-rose-500/20 text-rose-600 dark:text-rose-400',
        bar: 'bg-rose-500',
        borderLeft: 'border-l-rose-500',
        softLight: 'bg-rose-50 border-rose-300 text-rose-950',
        softDark: 'bg-rose-950/90 border-rose-700 text-rose-50',
        icon: <Flame className="w-3.5 h-3.5" />,
      };
    case 'info':
    default:
      return {
        dot: 'bg-sky-500',
        ring: 'bg-sky-500/15 text-sky-600 dark:text-sky-400',
        bar: 'bg-sky-500',
        borderLeft: 'border-l-sky-500',
        softLight: 'bg-sky-50 border-sky-200/90 text-sky-950',
        softDark: 'bg-sky-950/85 border-sky-800/70 text-sky-50',
        icon: <Info className="w-3.5 h-3.5" />,
      };
  }
};

export const StoreToastContainer: React.FC<StoreToastContainerProps> = ({
  isLightTheme = false,
  accentColor = '#f97316',
  hasFloatingCartPill = false,
  previewVariant,
  previewPosition,
  previewItems,
  onDismissPreview,
}) => {
  const { toasts, removeToast, customization, noticeModal, showUnsavedModal } = useSettings();

  const variant: StoreToastVariant =
    previewVariant ?? customization.storeToastVariant ?? 'micro-pill';
  const position: StoreToastPosition =
    previewPosition ?? customization.storeToastPosition ?? 'top-center';

  const visibleToasts = useMemo(() => {
    const source = previewItems ?? toasts.filter(t => (t.scope ?? 'admin') === 'storefront');
    // Non-intrusive cap: max 2 simultaneous micro-toasts in storefront
    return source.slice(0, 2);
  }, [previewItems, toasts]);

  const [swipingId, setSwipingId] = useState<string | null>(null);
  const [swipeDelta, setSwipeDelta] = useState({ x: 0, y: 0 });
  const startPointRef = useRef<{ x: number; y: number } | null>(null);

  const isBottom = position.startsWith('bottom-');
  const isModalBlocking = !previewItems && Boolean(noticeModal || showUnsavedModal);

  const dismiss = (id: string) => {
    if (onDismissPreview) {
      onDismissPreview(id);
    } else {
      removeToast(id);
    }
  };

  const getPositionClasses = (): string => {
    // On mobile (< 640px), automatically center horizontally so toasts never crowd edges
    const mobileBottom = hasFloatingCartPill
      ? 'bottom-[calc(9.25rem+env(safe-area-inset-bottom,0px))] lg:bottom-5'
      : 'bottom-[calc(5.9rem+env(safe-area-inset-bottom,0px))] lg:bottom-5';
    const mobileTop = 'top-[calc(0.75rem+env(safe-area-inset-top,0px))] sm:top-4';

    switch (position) {
      case 'top-left':
        return `${mobileTop} left-1/2 -translate-x-1/2 sm:left-4 sm:translate-x-0 items-center sm:items-start`;
      case 'top-right':
        return `${mobileTop} left-1/2 -translate-x-1/2 sm:left-auto sm:right-4 sm:translate-x-0 items-center sm:items-end`;
      case 'bottom-left':
        return `${mobileBottom} left-1/2 -translate-x-1/2 sm:left-4 sm:translate-x-0 items-center sm:items-start`;
      case 'bottom-right':
        return `${mobileBottom} left-1/2 -translate-x-1/2 sm:left-auto sm:right-4 sm:translate-x-0 items-center sm:items-end`;
      case 'bottom-center':
        return `${mobileBottom} left-1/2 -translate-x-1/2 items-center`;
      case 'top-center':
      default:
        return `${mobileTop} left-1/2 -translate-x-1/2 items-center`;
    }
  };

  const handlePointerDown = (e: React.PointerEvent, id: string) => {
    if ((e.target as HTMLElement).closest('button')) return;
    startPointRef.current = { x: e.clientX, y: e.clientY };
    setSwipingId(id);
    setSwipeDelta({ x: 0, y: 0 });
  };

  const handlePointerMove = (e: React.PointerEvent, id: string) => {
    if (swipingId !== id || !startPointRef.current) return;
    const dx = e.clientX - startPointRef.current.x;
    const dy = e.clientY - startPointRef.current.y;
    setSwipeDelta({ x: dx, y: dy });
  };

  const handlePointerEnd = (id: string) => {
    if (swipingId !== id) return;
    const dismissedByX = Math.abs(swipeDelta.x) > 56;
    const dismissedByY = isBottom ? swipeDelta.y > 32 : swipeDelta.y < -32;
    if (dismissedByX || dismissedByY) {
      dismiss(id);
    }
    setSwipingId(null);
    setSwipeDelta({ x: 0, y: 0 });
    startPointRef.current = null;
  };

  const latestAnnouncement = visibleToasts[0]
    ? `${visibleToasts[0].title}. ${visibleToasts[0].message}`
    : '';

  const getShellClasses = (tone: ReturnType<typeof getToneMeta>): string => {
    switch (variant) {
      case 'micro-pill':
        return isLightTheme
          ? 'rounded-full bg-zinc-900 text-white border border-zinc-800 shadow-[0_10px_28px_rgba(0,0,0,0.2)] px-3.5 py-2'
          : 'rounded-full bg-white text-zinc-950 border border-zinc-200 shadow-[0_12px_30px_rgba(0,0,0,0.45)] px-3.5 py-2';

      case 'frosted-glass':
        return isLightTheme
          ? 'rounded-2xl bg-white/80 backdrop-blur-xl text-zinc-900 border border-zinc-200/80 shadow-[0_10px_28px_rgba(15,23,42,0.12)] px-3.5 py-2.5'
          : 'rounded-2xl bg-neutral-900/78 backdrop-blur-xl text-white border border-white/12 shadow-[0_14px_34px_rgba(0,0,0,0.55)] px-3.5 py-2.5';

      case 'notch-island':
        return 'rounded-full bg-black text-white border border-white/12 shadow-[0_14px_36px_rgba(0,0,0,0.62)] px-3.5 py-2';

      case 'soft-tint':
        return `rounded-2xl border shadow-sm px-3.5 py-2.5 ${
          isLightTheme ? tone.softLight : tone.softDark
        }`;

      case 'accent-bar':
        return `rounded-xl border border-l-[3.5px] ${tone.borderLeft} shadow-[0_10px_26px_rgba(0,0,0,0.14)] px-3.5 py-2.5 ${
          isLightTheme
            ? 'bg-white border-zinc-200 text-zinc-900'
            : 'bg-neutral-900 border-neutral-800 text-white'
        }`;

      case 'outline-mono':
        return `rounded-2xl border-[1.5px] px-3.5 py-2 ${
          isLightTheme
            ? 'bg-white border-zinc-900/85 text-zinc-950 shadow-sm'
            : 'bg-neutral-950 border-neutral-300/80 text-white shadow-lg'
        }`;

      case 'brand-chip':
        return `rounded-full border shadow-[0_10px_26px_rgba(0,0,0,0.16)] px-3.5 py-2 ${
          isLightTheme
            ? 'bg-white border-zinc-200 text-zinc-900'
            : 'bg-neutral-900 border-neutral-800 text-white'
        }`;

      case 'progress-slim':
        return `rounded-2xl border shadow-[0_10px_26px_rgba(0,0,0,0.16)] px-3.5 pt-2.5 pb-3 overflow-hidden ${
          isLightTheme
            ? 'bg-white border-zinc-200 text-zinc-900'
            : 'bg-neutral-900 border-neutral-800 text-white'
        }`;
    }
  };

  const renderToast = (toast: ToastItem, idx: number) => {
    const tone = getToneMeta(toast.type);
    const isSwiping = swipingId === toast.id;
    const compactSingleLine =
      variant === 'micro-pill' || variant === 'notch-island' || variant === 'brand-chip';

    const dragStyle: React.CSSProperties | undefined = isSwiping
      ? {
          transform: `translate3d(${swipeDelta.x}px, ${swipeDelta.y * 0.45}px, 0)`,
          opacity: Math.max(0.25, 1 - Math.abs(swipeDelta.x) / 160),
          transition: 'none',
        }
      : idx > 0
      ? { transform: 'scale(0.96)', opacity: 0.88 }
      : undefined;

    return (
      <div
        key={toast.id}
        role={toast.type === 'error' || toast.type === 'critical' ? 'alert' : 'status'}
        onPointerDown={e => handlePointerDown(e, toast.id)}
        onPointerMove={e => handlePointerMove(e, toast.id)}
        onPointerUp={() => handlePointerEnd(toast.id)}
        onPointerCancel={() => handlePointerEnd(toast.id)}
        style={{
          ...dragStyle,
          touchAction: 'none',
          borderColor: variant === 'brand-chip' ? `${accentColor}55` : undefined,
        }}
        className={`pointer-events-auto relative w-fit max-w-[min(92vw,370px)] select-none cursor-grab active:cursor-grabbing ${
          isBottom ? 'kh-store-toast-bottom' : 'kh-store-toast-top'
        } ${getShellClasses(tone)}`}
      >
        <div className="flex items-center gap-2.5 min-w-0">
          {/* Leading indicator */}
          {variant === 'notch-island' ? (
            <span className="relative flex h-2.5 w-2.5 shrink-0">
              <span
                className={`animate-ping absolute inline-flex h-full w-full rounded-full opacity-60 ${tone.dot}`}
              />
              <span className={`relative inline-flex rounded-full h-2.5 w-2.5 ${tone.dot}`} />
            </span>
          ) : variant === 'brand-chip' ? (
            <span
              className="w-6 h-6 rounded-full flex items-center justify-center text-white shrink-0 shadow-xs"
              style={{ backgroundColor: accentColor }}
            >
              {tone.icon}
            </span>
          ) : variant === 'micro-pill' ? (
            <span
              className={`w-5 h-5 rounded-full flex items-center justify-center shrink-0 text-white ${tone.dot}`}
            >
              {tone.icon}
            </span>
          ) : (
            <span
              className={`w-6 h-6 rounded-full flex items-center justify-center shrink-0 ${tone.ring}`}
            >
              {tone.icon}
            </span>
          )}

          {/* Text content */}
          <div className="min-w-0 flex-1">
            {compactSingleLine ? (
              <p className="text-xs font-bold leading-snug truncate">
                <span>{toast.title}</span>
                {toast.message && (
                  <span className="font-medium opacity-75"> · {toast.message}</span>
                )}
              </p>
            ) : (
              <>
                <p className="text-xs font-extrabold leading-tight truncate">{toast.title}</p>
                {toast.message && (
                  <p className="text-[11px] leading-snug opacity-75 line-clamp-2 mt-0.5">
                    {toast.message}
                  </p>
                )}
              </>
            )}
          </div>

          {/* Subtle close button */}
          <button
            type="button"
            aria-label="Cerrar notificación"
            onClick={() => dismiss(toast.id)}
            className="p-1 -mr-1 rounded-full opacity-55 hover:opacity-100 active:scale-90 transition-opacity shrink-0"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>

        {/* Slim countdown bar for progress-slim variant */}
        {variant === 'progress-slim' && !toast.pinned && (
          <div className="absolute inset-x-0 bottom-0 h-[2.5px] bg-black/10 dark:bg-white/10 overflow-hidden">
            <div
              className={`h-full w-full kh-store-toast-timer ${tone.bar}`}
              style={
                {
                  '--kh-toast-dur': `${toast.durationMs ?? 2800}ms`,
                } as React.CSSProperties
              }
            />
          </div>
        )}
      </div>
    );
  };

  return (
    <>
      <div className="sr-only" aria-live="polite" aria-atomic="true">
        {latestAnnouncement}
      </div>

      {visibleToasts.length > 0 && !isModalBlocking && (
        <div
          className={`fixed z-[70] pointer-events-none flex ${
            isBottom ? 'flex-col-reverse' : 'flex-col'
          } gap-2 transition-[top,bottom] duration-200 ${getPositionClasses()}`}
        >
          {visibleToasts.map((toast, idx) => renderToast(toast, idx))}
        </div>
      )}
    </>
  );
};
