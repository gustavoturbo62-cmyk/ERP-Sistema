import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Check, ChevronRight } from 'lucide-react';

export interface MessageContextMenuSubItem {
  id: string;
  label: string;
  subtitle?: string;
  dotColor?: string;
  initials?: string;
  active?: boolean;
  onSelect: () => void;
}

export interface MessageContextMenuItem {
  id: string;
  label: string;
  icon: React.ReactNode;
  danger?: boolean;
  dividerBefore?: boolean;
  onSelect?: () => void;
  subItems?: MessageContextMenuSubItem[];
}

interface MessagesContextMenuProps {
  x: number;
  y: number;
  items: MessageContextMenuItem[];
  quickReactions?: string[];
  activeReactions?: string[];
  onQuickReaction?: (emoji: string) => void;
  onClose: () => void;
}

export const MessagesContextMenu: React.FC<MessagesContextMenuProps> = ({
  x,
  y,
  items,
  quickReactions,
  activeReactions = [],
  onQuickReaction,
  onClose,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [pos, setPos] = useState({ left: x, top: y });
  const [expandedId, setExpandedId] = useState<string | null>(null);

  useLayoutEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const pad = 12;
    const maxLeft = Math.max(pad, window.innerWidth - rect.width - pad);
    const maxTop = Math.max(pad, window.innerHeight - rect.height - pad);
    setPos({
      left: Math.min(Math.max(pad, x), maxLeft),
      top: Math.min(Math.max(pad, y), maxTop),
    });
  }, [x, y, expandedId]);

  useEffect(() => {
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    const handlePointerDown = (e: MouseEvent | TouchEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKey);
    window.addEventListener('mousedown', handlePointerDown, true);
    window.addEventListener('touchstart', handlePointerDown, true);
    return () => {
      window.removeEventListener('keydown', handleKey);
      window.removeEventListener('mousedown', handlePointerDown, true);
      window.removeEventListener('touchstart', handlePointerDown, true);
    };
  }, [onClose]);

  const hasReactions = Boolean(quickReactions && quickReactions.length > 0 && onQuickReaction);

  return (
    <div
      ref={containerRef}
      style={{ left: pos.left, top: pos.top }}
      onContextMenu={(e) => e.preventDefault()}
      className="fixed z-[120] flex flex-col items-start gap-1.5 select-none animate-in fade-in zoom-in-95 duration-100"
    >
      {/* Cápsula flotante de reacciones rápidas */}
      {hasReactions && (
        <div
          role="toolbar"
          aria-label="Reacciones rápidas"
          className="inline-flex items-center gap-0.5 px-2 py-1 rounded-full bg-white/95 dark:bg-zinc-900/95 backdrop-blur-xl border border-zinc-200/90 dark:border-zinc-700/80 shadow-xl shadow-black/15"
        >
          {quickReactions!.map((emoji) => {
            const isActive = activeReactions.includes(emoji);
            return (
              <button
                key={emoji}
                type="button"
                onClick={() => {
                  onQuickReaction!(emoji);
                  onClose();
                }}
                className={`w-8 h-8 rounded-full flex items-center justify-center text-lg transition-transform hover:scale-125 active:scale-95 ${
                  isActive
                    ? 'bg-amber-500/15 ring-1 ring-amber-500/40'
                    : 'hover:bg-zinc-100 dark:hover:bg-zinc-800'
                }`}
                title={`Reaccionar con ${emoji}`}
              >
                <span>{emoji}</span>
              </button>
            );
          })}
        </div>
      )}

      {/* Menú principal */}
      <div
        role="menu"
        className="min-w-[220px] max-w-[270px] rounded-2xl bg-white/95 dark:bg-zinc-900/95 backdrop-blur-xl border border-zinc-200/90 dark:border-zinc-700/80 shadow-2xl shadow-black/15 py-1.5 text-xs"
      >
        {items.map((item) => {
          const hasSub = Boolean(item.subItems && item.subItems.length > 0);
          const isExpanded = expandedId === item.id;
          return (
            <React.Fragment key={item.id}>
              {item.dividerBefore && (
                <div className="my-1 border-t border-zinc-100 dark:border-zinc-800" />
              )}
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  if (hasSub) {
                    setExpandedId((prev) => (prev === item.id ? null : item.id));
                  } else {
                    item.onSelect?.();
                    onClose();
                  }
                }}
                className={`w-full px-3 py-2 flex items-center justify-between gap-2.5 text-left font-medium transition-colors ${
                  item.danger
                    ? 'text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40'
                    : 'text-zinc-800 dark:text-zinc-100 hover:bg-zinc-100/90 dark:hover:bg-zinc-800/80'
                }`}
              >
                <span className="flex items-center gap-2.5 min-w-0">
                  <span className="shrink-0 opacity-80">{item.icon}</span>
                  <span className="truncate">{item.label}</span>
                </span>
                {hasSub && (
                  <ChevronRight
                    className={`w-3.5 h-3.5 shrink-0 opacity-50 transition-transform ${
                      isExpanded ? 'rotate-90' : ''
                    }`}
                  />
                )}
              </button>

              {hasSub && isExpanded && (
                <div className="mx-2 my-1 py-1 rounded-xl bg-zinc-50 dark:bg-zinc-800/70 border border-zinc-200/70 dark:border-zinc-700/60 max-h-48 overflow-y-auto">
                  {item.subItems!.map((sub) => (
                    <button
                      key={sub.id}
                      type="button"
                      onClick={() => {
                        sub.onSelect();
                        onClose();
                      }}
                      className="w-full px-2.5 py-1.5 flex items-center justify-between gap-2 text-left text-[11px] font-medium text-zinc-700 dark:text-zinc-200 hover:bg-zinc-200/60 dark:hover:bg-zinc-700/60 transition-colors"
                    >
                      <span className="flex items-center gap-2 min-w-0">
                        {sub.initials ? (
                          <span
                            className="w-5 h-5 rounded-full text-[9px] font-bold flex items-center justify-center shrink-0 text-white"
                            style={{ backgroundColor: sub.dotColor || '#6366f1' }}
                          >
                            {sub.initials}
                          </span>
                        ) : sub.dotColor ? (
                          <span
                            className="w-2.5 h-2.5 rounded-full shrink-0"
                            style={{ backgroundColor: sub.dotColor }}
                          />
                        ) : null}
                        <span className="min-w-0">
                          <span className="block truncate">{sub.label}</span>
                          {sub.subtitle && (
                            <span className="block text-[10px] text-zinc-400 truncate">
                              {sub.subtitle}
                            </span>
                          )}
                        </span>
                      </span>
                      {sub.active && <Check className="w-3.5 h-3.5 text-emerald-500 shrink-0" />}
                    </button>
                  ))}
                </div>
              )}
            </React.Fragment>
          );
        })}
      </div>
    </div>
  );
};
