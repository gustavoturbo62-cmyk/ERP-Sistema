import React, { useMemo, useState } from 'react';
import {
  MessageSquarePlus,
  Search,
  Trash2,
  MessageSquare,
  PanelLeftClose,
  Sparkles,
} from 'lucide-react';
import { CopilotThread } from '../../types/copilot';

interface CopilotSidebarProps {
  threads: CopilotThread[];
  activeThreadId: string | null;
  onSelectThread: (threadId: string) => void;
  onNewChat: () => void;
  onDeleteThread: (thread: CopilotThread) => void;
  onCloseMobile?: () => void;
}

function groupThreadsByDate(threads: CopilotThread[]) {
  const now = new Date();
  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const startOfYesterday = startOfToday - 86400000;
  const startOf7Days = startOfToday - 7 * 86400000;

  const groups: Array<{ label: string; items: CopilotThread[] }> = [
    { label: 'Hoy', items: [] },
    { label: 'Ayer', items: [] },
    { label: 'Últimos 7 días', items: [] },
    { label: 'Anteriores', items: [] },
  ];

  for (const t of threads) {
    const ts = Date.parse(t.updatedAt || t.createdAt || '') || 0;
    if (ts >= startOfToday) groups[0].items.push(t);
    else if (ts >= startOfYesterday) groups[1].items.push(t);
    else if (ts >= startOf7Days) groups[2].items.push(t);
    else groups[3].items.push(t);
  }

  return groups.filter((g) => g.items.length > 0);
}

export const CopilotSidebar: React.FC<CopilotSidebarProps> = ({
  threads,
  activeThreadId,
  onSelectThread,
  onNewChat,
  onDeleteThread,
  onCloseMobile,
}) => {
  const [query, setQuery] = useState('');

  const filteredGroups = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = q
      ? threads.filter(
          (t) =>
            t.title.toLowerCase().includes(q) ||
            t.messages.some((m) => m.content.toLowerCase().includes(q))
        )
      : threads;
    return groupThreadsByDate(list);
  }, [threads, query]);

  return (
    <aside className="flex flex-col h-full w-full bg-erp-shell border-r border-erp-border select-none">
      {/* Header */}
      <div className="flex items-center justify-between gap-2 px-3.5 pt-3.5 pb-2.5">
        <div className="flex items-center gap-2 min-w-0">
          <div className="w-7 h-7 rounded-lg bg-brand-500/15 text-brand-500 flex items-center justify-center shrink-0">
            <Sparkles className="w-4 h-4" />
          </div>
          <span className="text-sm font-semibold tracking-tight text-erp-text truncate">
            Copiloto IA
          </span>
        </div>
        {onCloseMobile && (
          <button
            type="button"
            onClick={onCloseMobile}
            className="p-1.5 rounded-lg text-erp-muted hover:text-erp-text hover:bg-erp-subcard transition-colors lg:hidden"
            aria-label="Cerrar historial"
          >
            <PanelLeftClose className="w-4 h-4" />
          </button>
        )}
      </div>

      {/* New Chat Button */}
      <div className="px-3 pb-2.5">
        <button
          type="button"
          onClick={() => {
            onNewChat();
            onCloseMobile?.();
          }}
          className="w-full saas-btn-primary flex items-center justify-center gap-2 py-2.5 px-3 text-sm font-medium rounded-xl"
        >
          <MessageSquarePlus className="w-4 h-4 shrink-0" />
          <span className="whitespace-nowrap">Nuevo chat</span>
        </button>
      </div>

      {/* Search */}
      <div className="px-3 pb-3">
        <div className="relative">
          <Search className="w-3.5 h-3.5 text-erp-muted absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Buscar conversaciones..."
            className="w-full saas-input pl-8 pr-3 py-1.5 text-xs rounded-lg"
          />
        </div>
      </div>

      {/* Thread Groups */}
      <div className="flex-1 overflow-y-auto px-2 pb-4 space-y-4">
        {filteredGroups.length === 0 ? (
          <div className="px-3 py-8 text-center">
            <MessageSquare className="w-6 h-6 mx-auto mb-2 text-erp-muted/60" />
            <p className="text-xs text-erp-muted">
              {query ? 'Sin coincidencias' : 'Tus conversaciones aparecerán aquí'}
            </p>
          </div>
        ) : (
          filteredGroups.map((group) => (
            <div key={group.label} className="space-y-0.5">
              <div className="px-2.5 pb-1 text-[10px] font-semibold uppercase tracking-wider text-erp-muted">
                {group.label}
              </div>
              {group.items.map((thread) => {
                const isActive = thread.id === activeThreadId;
                return (
                  <div
                    key={thread.id}
                    className={`group flex items-center gap-2 rounded-lg px-2.5 py-2 cursor-pointer transition-colors ${
                      isActive
                        ? 'bg-brand-500/12 text-erp-text'
                        : 'text-erp-muted hover:bg-erp-subcard hover:text-erp-text'
                    }`}
                    onClick={() => {
                      onSelectThread(thread.id);
                      onCloseMobile?.();
                    }}
                  >
                    <MessageSquare
                      className={`w-3.5 h-3.5 shrink-0 ${isActive ? 'text-brand-500' : 'opacity-70'}`}
                    />
                    <span className="flex-1 text-xs font-medium truncate">
                      {thread.title}
                    </span>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onDeleteThread(thread);
                      }}
                      className="opacity-0 group-hover:opacity-100 focus:opacity-100 p-1 rounded-md text-erp-muted hover:text-rose-500 hover:bg-rose-500/10 transition-all shrink-0"
                      title="Eliminar conversación"
                      aria-label="Eliminar conversación"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                );
              })}
            </div>
          ))
        )}
      </div>
    </aside>
  );
};
