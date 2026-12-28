import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Sparkles,
  PanelLeftOpen,
  BarChart3,
  TrendingUp,
  Boxes,
  GitBranch,
  PanelRightOpen,
} from 'lucide-react';
import { useSettings } from '../../context/SettingsContext';
import { useRBAC } from '../../context/RBACContext';
import { useOrderCatalog } from '../../context/OrderCatalogContext';
import { useInventory } from '../../context/InventoryContext';
import {
  CopilotAttachment,
  CopilotCanvasDocument,
  CopilotMessage,
  CopilotRichBlock,
  CopilotSnapshot,
  CopilotThread,
} from '../../types/copilot';
import {
  deleteRemoteCopilotThread,
  deriveThreadTitle,
  fetchRemoteCopilotThreads,
  generateCopilotId,
  loadLocalCopilotThreads,
  saveLocalCopilotThreads,
  streamCopilotChat,
  upsertRemoteCopilotThread,
} from '../../utils/copilotService';
import { CopilotSidebar } from './CopilotSidebar';
import { CopilotComposer } from './CopilotComposer';
import { CopilotMessageItem } from './CopilotMessageItem';
import { CopilotCanvasPanel } from './CopilotCanvasPanel';

const QUICK_ACTIONS = [
  {
    icon: BarChart3,
    title: 'Resumen de ventas',
    description: 'Pedidos, ticket promedio, canales y hora pico',
    prompt: '/reporte Dame el resumen ejecutivo de los últimos 7 días',
  },
  {
    icon: TrendingUp,
    title: 'Pronóstico 7 días',
    description: 'Demanda proyectada para planificar masa y turnos',
    prompt: '/pronostico Proyecta la demanda de los próximos 7 días',
  },
  {
    icon: Boxes,
    title: 'Stock por agotarse',
    description: 'Insumos críticos y sugerencia de compra',
    prompt: '/stock ¿Qué insumos están bajos o críticos y cuánto pedir?',
  },
  {
    icon: GitBranch,
    title: 'Mejorar flujos',
    description: 'Cuellos de botella en cocina, delivery y WhatsApp',
    prompt: '/flujo Analiza los cuellos de botella en cocina, delivery y flujos de WhatsApp',
  },
];

export interface CopilotViewProps {
  onNavigateToModule?: (moduleId: string) => void;
}

export const CopilotView: React.FC<CopilotViewProps> = ({ onNavigateToModule }) => {
  const { activeTenant, companyInfo, dispatchToast, openNoticeModal } = useSettings();
  const { currentUser, hasPermission } = useRBAC();
  const { orders } = useOrderCatalog();
  const { items: inventoryItems, getItemStock, getItemAvgCost } = useInventory();

  const [threads, setThreads] = useState<CopilotThread[]>(() => loadLocalCopilotThreads());
  const [activeThreadId, setActiveThreadId] = useState<string | null>(null);
  const [inputValue, setInputValue] = useState('');
  const [attachments, setAttachments] = useState<CopilotAttachment[]>([]);
  const [branchScope, setBranchScope] = useState<'active' | 'consolidated'>('consolidated');
  const [isStreaming, setIsStreaming] = useState(false);
  const [mobileSidebarOpen, setMobileSidebarOpen] = useState(false);
  const [activeCanvas, setActiveCanvas] = useState<CopilotCanvasDocument | null>(null);

  const abortRef = useRef<AbortController | null>(null);
  const scrollEndRef = useRef<HTMLDivElement>(null);

  // Sincronizar hilos desde servidor al montar
  useEffect(() => {
    let mounted = true;
    void fetchRemoteCopilotThreads(currentUser?.id).then((remote) => {
      if (!mounted || !remote || remote.length === 0) return;
      setThreads((prev) => {
        const map = new Map<string, CopilotThread>();
        for (const t of prev) map.set(t.id, t);
        for (const t of remote) map.set(t.id, t);
        const merged = Array.from(map.values()).sort(
          (a, b) => Date.parse(b.updatedAt || '') - Date.parse(a.updatedAt || '')
        );
        saveLocalCopilotThreads(merged);
        return merged;
      });
    });
    return () => {
      mounted = false;
    };
  }, [currentUser?.id]);

  const activeThread = useMemo(
    () => threads.find((t) => t.id === activeThreadId) || null,
    [threads, activeThreadId]
  );

  useEffect(() => {
    scrollEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [activeThread?.messages.length, isStreaming]);

  const activeBranchId = activeTenant?.id || 'default';
  const activeBranchLabel = activeTenant?.name || 'Sede activa';
  const effectiveBranchId = branchScope === 'consolidated' ? 'consolidated' : activeBranchId;

  const buildSnapshot = useCallback((): CopilotSnapshot => {
    const invMapped = (inventoryItems || []).map((it: any) => {
      const stock = getItemStock(it.id, branchScope === 'consolidated' ? undefined : activeBranchId);
      const avgCost = getItemAvgCost(it.id, branchScope === 'consolidated' ? undefined : activeBranchId);
      return {
        id: String(it.id),
        branchId: branchScope === 'consolidated' ? undefined : activeBranchId,
        name: String(it.name || 'Insumo'),
        unit: String(it.baseUnit || it.unit || 'unid'),
        stock: Number(stock) || 0,
        minStock: Number(it.minStock ?? it.reorderPoint ?? 0) || 0,
        dailyUsage: Number(it.avgDailyUsage ?? 0) || 0,
        cost: Number(avgCost || it.referenceCost || 0) || 0,
      };
    });

    const ordersMapped = (orders || []).slice(-300).map((o: any) => ({
      id: String(o.id),
      branchId: o.tenantId || o.branchId,
      channel: o.channel || o.source || 'pos',
      status: o.status,
      total: Number(o.total) || 0,
      createdAt: o.createdAt,
      items: Array.isArray(o.items)
        ? o.items.map((it: any) => ({
            name: String(it.name || it.productName || 'Producto'),
            quantity: Number(it.quantity || 1),
            price: Number(it.price || it.unitPrice || 0),
          }))
        : [],
      statusHistory: o.statusHistory || o.stageTimestamps,
    }));

    return {
      branchId: effectiveBranchId,
      branchName: branchScope === 'consolidated' ? 'Todas las sedes' : activeBranchLabel,
      currency: companyInfo?.currency || 'S/',
      orders: ordersMapped,
      inventory: invMapped,
      conversationsSummary: {
        total: 0,
        unresolved: 0,
        abandonedCarts: 0,
        handoffCount: 0,
        topTopics: [],
      },
    };
  }, [inventoryItems, getItemStock, getItemAvgCost, orders, effectiveBranchId, branchScope, activeBranchId, activeBranchLabel, companyInfo?.currency]);

  const persistThreads = useCallback((next: CopilotThread[], upsertTarget?: CopilotThread) => {
    setThreads(next);
    saveLocalCopilotThreads(next);
    if (upsertTarget) {
      void upsertRemoteCopilotThread(upsertTarget);
    }
  }, []);

  const handleNewChat = () => {
    abortRef.current?.abort();
    setIsStreaming(false);
    setActiveThreadId(null);
    setActiveCanvas(null);
    setInputValue('');
    setAttachments([]);
  };

  const handleDeleteThread = (thread: CopilotThread) => {
    openNoticeModal({
      title: '¿Eliminar conversación?',
      message: `Se eliminará "${thread.title}" del historial del Copiloto IA. Esta acción no se puede deshacer.`,
      tone: 'danger',
      confirmLabel: 'Eliminar',
      cancelLabel: 'Cancelar',
      onConfirm: () => {
        const next = threads.filter((t) => t.id !== thread.id);
        persistThreads(next);
        void deleteRemoteCopilotThread(thread.id);
        if (activeThreadId === thread.id) {
          setActiveThreadId(null);
          setActiveCanvas(null);
        }
        dispatchToast('Copiloto IA', 'Conversación eliminada del historial.', 'info');
      },
    });
  };

  const handleAddAttachment = (file: File) => {
    if (attachments.length >= 3) {
      dispatchToast('Límite de adjuntos', 'Máximo 3 imágenes por consulta.', 'warning');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = typeof reader.result === 'string' ? reader.result : '';
      setAttachments((prev) => [
        ...prev,
        {
          id: generateCopilotId('att'),
          name: file.name,
          mimeType: file.type || 'image/jpeg',
          previewUrl: dataUrl,
          base64: dataUrl,
        },
      ]);
    };
    reader.readAsDataURL(file);
  };

  const sendPrompt = async (overridePrompt?: string) => {
    const prompt = (overridePrompt !== undefined ? overridePrompt : inputValue).trim();
    if (!prompt && attachments.length === 0) return;
    if (isStreaming) return;

    const nowIso = new Date().toISOString();
    const userMsg: CopilotMessage = {
      id: generateCopilotId('msg-u'),
      role: 'user',
      content: prompt || 'Analiza la imagen adjunta.',
      createdAt: nowIso,
      branchScope: effectiveBranchId,
      attachments: attachments.length > 0 ? [...attachments] : undefined,
    };

    const assistantMsgId = generateCopilotId('msg-a');
    const assistantMsg: CopilotMessage = {
      id: assistantMsgId,
      role: 'assistant',
      content: '',
      createdAt: nowIso,
      branchScope: effectiveBranchId,
      blocks: [],
      statusLabel: 'Iniciando análisis...',
      isStreaming: true,
    };

    let targetThread: CopilotThread;
    if (activeThread) {
      targetThread = {
        ...activeThread,
        updatedAt: nowIso,
        branchScope: effectiveBranchId,
        messages: [...activeThread.messages, userMsg, assistantMsg],
      };
    } else {
      targetThread = {
        id: generateCopilotId('thread'),
        title: deriveThreadTitle(prompt || 'Análisis de imagen'),
        userId: currentUser?.id,
        branchScope: effectiveBranchId,
        createdAt: nowIso,
        updatedAt: nowIso,
        messages: [userMsg, assistantMsg],
      };
      setActiveThreadId(targetThread.id);
    }

    const updatedList = [
      targetThread,
      ...threads.filter((t) => t.id !== targetThread.id),
    ];
    persistThreads(updatedList);
    setInputValue('');
    const sentAttachments = [...attachments];
    setAttachments([]);
    setIsStreaming(true);

    const controller = new AbortController();
    abortRef.current = controller;

    const updateAssistant = (updater: (msg: CopilotMessage) => CopilotMessage, finalize = false) => {
      setThreads((prev) => {
        const next = prev.map((t) => {
          if (t.id !== targetThread.id) return t;
          const nextMsgs = t.messages.map((m) => (m.id === assistantMsgId ? updater(m) : m));
          return { ...t, updatedAt: new Date().toISOString(), messages: nextMsgs };
        });
        saveLocalCopilotThreads(next);
        if (finalize) {
          const finalThread = next.find((t) => t.id === targetThread.id);
          if (finalThread) void upsertRemoteCopilotThread(finalThread);
        }
        return next;
      });
    };

    await streamCopilotChat({
      prompt: userMsg.content,
      history: targetThread.messages.slice(0, -2),
      snapshot: buildSnapshot(),
      branchId: effectiveBranchId,
      attachments: sentAttachments,
      signal: controller.signal,
      callbacks: {
        onStatus: (label) => {
          updateAssistant((m) => ({ ...m, statusLabel: label }));
        },
        onBlock: (block) => {
          updateAssistant((m) => ({ ...m, blocks: [...(m.blocks || []), block] }));
        },
        onDelta: (text) => {
          updateAssistant((m) => ({ ...m, content: m.content + text }));
        },
        onCanvas: (canvas) => {
          updateAssistant((m) => ({ ...m, canvas }));
          setActiveCanvas(canvas);
        },
        onError: (message) => {
          updateAssistant((m) => ({ ...m, error: message, isStreaming: false }), true);
          setIsStreaming(false);
        },
        onDone: () => {
          updateAssistant((m) => ({ ...m, isStreaming: false, statusLabel: undefined }), true);
          setIsStreaming(false);
        },
      },
    });
  };

  const handleCopy = (text: string) => {
    void navigator.clipboard?.writeText(text);
    dispatchToast('Copiado', 'Texto copiado al portapapeles.', 'success');
  };

  const handleExportCsv = (doc: CopilotCanvasDocument) => {
    if (!doc.tableData) return;
    if (!hasPermission('copilot:export') && !hasPermission('dashboard:export')) {
      dispatchToast('Permiso requerido', 'No tienes permiso para exportar reportes.', 'warning');
      return;
    }
    const escape = (s: string) => `"${String(s || '').replace(/"/g, '""')}"`;
    const csv = [
      doc.tableData.columns.map(escape).join(','),
      ...doc.tableData.rows.map((r) => r.map(escape).join(',')),
    ].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${doc.title.replace(/[^a-zA-Z0-9-_]+/g, '_').toLowerCase()}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    dispatchToast('CSV descargado', 'El archivo se exportó correctamente.', 'success');
  };

  const handleApplyProposal = (
    messageId: string,
    proposal: Extract<CopilotRichBlock, { type: 'proposal_card' }>
  ) => {
    openNoticeModal({
      title: '¿Revisar y aplicar propuesta?',
      message: `${proposal.title}\n\n${proposal.description}`,
      tone: 'info',
      confirmLabel: 'Sí, continuar',
      cancelLabel: 'Cancelar',
      onConfirm: () => {
        setThreads((prev) => {
          const next = prev.map((t) => {
            if (t.id !== activeThreadId) return t;
            return {
              ...t,
              messages: t.messages.map((m) => {
                if (m.id !== messageId || !m.blocks) return m;
                return {
                  ...m,
                  blocks: m.blocks.map((b) =>
                    b.type === 'proposal_card' && b.id === proposal.id
                      ? { ...b, applied: true }
                      : b
                  ),
                };
              }),
            };
          });
          saveLocalCopilotThreads(next);
          return next;
        });

        if (proposal.actionType === 'create_purchase_draft' && onNavigateToModule) {
          onNavigateToModule('inventory');
          dispatchToast('Inventario', 'Abriendo Inventario para completar la orden sugerida.', 'success');
        } else if (proposal.actionType === 'review_agent_flows' && onNavigateToModule) {
          onNavigateToModule('agent');
          dispatchToast('Agente & Flujos IA', 'Abriendo el constructor para revisar el ajuste.', 'success');
        } else {
          dispatchToast('Copiloto IA', 'Propuesta marcada como revisada.', 'success');
        }
      },
    });
  };

  const firstName = (currentUser?.name || 'Equipo').split(' ')[0];

  return (
    <div className="flex h-[calc(100dvh-4rem)] w-full overflow-hidden rounded-2xl border border-erp-border bg-erp-canvas relative">
      {/* Desktop Sidebar */}
      <div className="hidden lg:block w-64 shrink-0 h-full">
        <CopilotSidebar
          threads={threads}
          activeThreadId={activeThreadId}
          onSelectThread={(id) => {
            setActiveThreadId(id);
            const found = threads.find((t) => t.id === id);
            const lastCanvas = found?.messages
              .slice()
              .reverse()
              .find((m) => m.canvas)?.canvas;
            setActiveCanvas(lastCanvas || null);
          }}
          onNewChat={handleNewChat}
          onDeleteThread={handleDeleteThread}
        />
      </div>

      {/* Mobile Sidebar Drawer */}
      {mobileSidebarOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div
            className="absolute inset-0 bg-black/50"
            onClick={() => setMobileSidebarOpen(false)}
          />
          <div className="relative w-72 max-w-[85vw] h-full shadow-2xl">
            <CopilotSidebar
              threads={threads}
              activeThreadId={activeThreadId}
              onSelectThread={(id) => setActiveThreadId(id)}
              onNewChat={handleNewChat}
              onDeleteThread={handleDeleteThread}
              onCloseMobile={() => setMobileSidebarOpen(false)}
            />
          </div>
        </div>
      )}

      {/* Center Chat Area */}
      <main className="flex-1 flex flex-col min-w-0 h-full bg-erp-canvas">
        {/* Top bar */}
        <header className="flex items-center justify-between gap-2 px-3 sm:px-5 h-12 border-b border-erp-border shrink-0">
          <div className="flex items-center gap-2 min-w-0">
            <button
              type="button"
              onClick={() => setMobileSidebarOpen(true)}
              className="lg:hidden p-1.5 rounded-lg text-erp-muted hover:text-erp-text hover:bg-erp-subcard"
              aria-label="Abrir historial"
            >
              <PanelLeftOpen className="w-4 h-4" />
            </button>
            <div className="flex items-center gap-2 min-w-0">
              <Sparkles className="w-4 h-4 text-brand-500 shrink-0" />
              <span className="text-sm font-semibold text-erp-text truncate">
                {activeThread ? activeThread.title : 'Copiloto IA'}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {activeCanvas && (
              <button
                type="button"
                onClick={() => setActiveCanvas(activeCanvas)}
                className="xl:hidden inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-medium text-brand-500 bg-brand-500/10"
              >
                <PanelRightOpen className="w-3.5 h-3.5" />
                <span>Canvas</span>
              </button>
            )}
            <span className="hidden sm:inline-flex items-center px-2.5 py-1 rounded-full text-[11px] font-medium bg-erp-subcard border border-erp-border text-erp-muted">
              Gemini · Datos en vivo
            </span>
          </div>
        </header>

        {/* Scrollable feed or Welcome Screen */}
        <div className="flex-1 overflow-y-auto">
          {!activeThread ? (
            <div className="h-full flex flex-col items-center justify-center px-4 py-8">
              <div className="w-full max-w-2xl space-y-6 text-center">
                <div className="inline-flex items-center justify-center w-12 h-12 rounded-2xl bg-brand-500/15 text-brand-500 mx-auto">
                  <Sparkles className="w-6 h-6" />
                </div>
                <div className="space-y-1.5">
                  <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-erp-text">
                    Hola, {firstName}
                  </h1>
                  <p className="text-sm text-erp-muted">
                    ¿Qué analizamos hoy en {companyInfo?.commercialName || 'tu negocio'}?
                  </p>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-left">
                  {QUICK_ACTIONS.map((qa) => {
                    const Icon = qa.icon;
                    return (
                      <button
                        key={qa.title}
                        type="button"
                        onClick={() => void sendPrompt(qa.prompt)}
                        className="saas-card p-4 text-left hover:border-brand-500/50 hover:bg-erp-subcard/60 transition-all group space-y-2"
                      >
                        <div className="w-8 h-8 rounded-lg bg-brand-500/10 text-brand-500 flex items-center justify-center group-hover:scale-105 transition-transform">
                          <Icon className="w-4 h-4" />
                        </div>
                        <div>
                          <div className="text-sm font-semibold text-erp-text">{qa.title}</div>
                          <div className="text-xs text-erp-muted mt-0.5">{qa.description}</div>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          ) : (
            <div className="w-full max-w-3xl mx-auto px-3 sm:px-5 py-6 space-y-6">
              {activeThread.messages.map((msg, idx) => (
                <CopilotMessageItem
                  key={msg.id}
                  message={msg}
                  onCopy={handleCopy}
                  onOpenCanvas={(doc) => setActiveCanvas(doc)}
                  onApplyProposal={(prop) => handleApplyProposal(msg.id, prop)}
                  onRegenerate={
                    msg.role === 'assistant' && idx === activeThread.messages.length - 1
                      ? () => {
                          const prevUser = activeThread.messages[idx - 1];
                          if (prevUser?.role === 'user') void sendPrompt(prevUser.content);
                        }
                      : undefined
                  }
                />
              ))}
              <div ref={scrollEndRef} />
            </div>
          )}
        </div>

        {/* Floating Composer */}
        <CopilotComposer
          value={inputValue}
          onChange={setInputValue}
          onSend={() => void sendPrompt()}
          onStop={() => {
            abortRef.current?.abort();
            setIsStreaming(false);
          }}
          isStreaming={isStreaming}
          branchScope={branchScope}
          activeBranchLabel={activeBranchLabel}
          onChangeBranchScope={(s) => setBranchScope(s as 'active' | 'consolidated')}
          attachments={attachments}
          onAddAttachment={handleAddAttachment}
          onRemoveAttachment={(id) => setAttachments((prev) => prev.filter((a) => a.id !== id))}
          onVoiceTranscript={(text) => setInputValue((prev) => (prev ? `${prev} ${text}` : text))}
          onNotify={(message, type = 'info') => dispatchToast('Copiloto IA', message, type)}
        />
      </main>

      {/* Right Canvas Panel (Desktop side-by-side) */}
      {activeCanvas && (
        <div className="hidden xl:block w-[420px] shrink-0 h-full">
          <CopilotCanvasPanel
            document={activeCanvas}
            onClose={() => setActiveCanvas(null)}
            onCopy={handleCopy}
            onExportCsv={handleExportCsv}
          />
        </div>
      )}

      {/* Right Canvas Drawer (Mobile / Tablet) */}
      {activeCanvas && (
        <div className="fixed inset-0 z-50 flex justify-end xl:hidden">
          <div className="absolute inset-0 bg-black/50" onClick={() => setActiveCanvas(null)} />
          <div className="relative w-full max-w-md h-full shadow-2xl">
            <CopilotCanvasPanel
              document={activeCanvas}
              onClose={() => setActiveCanvas(null)}
              onCopy={handleCopy}
              onExportCsv={handleExportCsv}
            />
          </div>
        </div>
      )}
    </div>
  );
};
