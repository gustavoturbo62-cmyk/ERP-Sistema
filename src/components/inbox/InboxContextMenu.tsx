import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Check, ChevronRight } from 'lucide-react';
import { IosEmoji } from './IosEmojiPicker';

export interface ContextMenuSubItem {
  id: string;
  label: string;
  dotColor?: string;
  active?: boolean;
  onSelect: () => void;
}

export interface ContextMenuItem {
  id: string;
  label: string;
  icon: React.ReactNode;
  danger?: boolean;
  dividerBefore?: boolean;
  onSelect?: () => void;
  subItems?: ContextMenuSubItem[];
}

interface InboxContextMenuProps {
  x: number;
  y: number;
  items: ContextMenuItem[];
  quickReactions?: string[];
  onQuickReaction?: (emoji: string) => void;
  onClose: () => void;
}

export const InboxContextMenu: React.FC<InboxContextMenuProps> = ({
  x,
  y,
  items,
  quickReactions,
  onQuickReaction,
  onClose,
}) => {
  const menuRef = useRef<HTMLDivElement | null>(null);
  const [pos, setPos] = useState({ left: x, top: y });
  const [expandedId, setExpandedId] = useState<string | null>(null);

  useLayoutEffect(() => {
    const el = menuRef.current;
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
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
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

  return (
    <div
      ref={menuRef}
      role="menu"
      style={{ left: pos.left, top: pos.top }}
      onContextMenu={(e) => e.preventDefault()}
      className="fixed z-[120] min-w-[210px] max-w-[260px] rounded-2xl bg-white/95 dark:bg-zinc-900/95 backdrop-blur-xl border border-zinc-200/90 dark:border-zinc-700/80 shadow-2xl shadow-black/15 py-1.5 text-xs select-none animate-in fade-in zoom-in-95 duration-100"
    >
      {quickReactions && quickReactions.length > 0 && onQuickReaction && (
        <div className="px-2 pb-1.5 mb-1 border-b border-zinc-100 dark:border-zinc-800 flex items-center justify-between gap-0.5">
          {quickReactions.map((emoji) => (
            <button
              key={emoji}
              type="button"
              onClick={() => {
                onQuickReaction(emoji);
                onClose();
              }}
              className="w-8 h-8 rounded-full hover:bg-zinc-100 dark:hover:bg-zinc-800 active:scale-110 transition-transform flex items-center justify-center"
              title={`Reaccionar con ${emoji}`}
            >
              <IosEmoji emoji={emoji} size={20} />
            </button>
          ))}
        </div>
      )}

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
              <div className="mx-2 my-1 py-1 rounded-xl bg-zinc-50 dark:bg-zinc-800/70 border border-zinc-200/70 dark:border-zinc-700/60 max-h-44 overflow-y-auto">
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
                      {sub.dotColor && (
                        <span
                          className="w-2.5 h-2.5 rounded-full shrink-0"
                          style={{ backgroundColor: sub.dotColor }}
                        />
                      )}
                      <span className="truncate">{sub.label}</span>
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
  );
};
