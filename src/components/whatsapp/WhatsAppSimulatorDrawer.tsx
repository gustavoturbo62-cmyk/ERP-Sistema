import React, { useRef, useState } from 'react';
import {
  Bot,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  ExternalLink,
  GraduationCap,
  List,
  RotateCcw,
  Send,
  ShoppingBag,
  Sparkles,
  Wrench,
  X,
} from 'lucide-react';
import { useSettings } from '../../context/SettingsContext';
import { useOrderCatalog } from '../../context/OrderCatalogContext';
import { WhatsAppAiInteractiveReply, WhatsAppAiToolTrace, WhatsAppModuleConfig } from '../../types/whatsapp';
import {
  applyCoachProposalsToAiConfig,
  buildWhatsAppCompanyProfile,
  createDefaultAiAgentConfig,
  runWhatsAppAiCoachTurn,
  serializeBranchesForWhatsAppAi,
  simulateWhatsAppAiTurn,
} from '../../utils/whatsappService';

interface SimulatorMessage {
  id: string;
  sender: 'customer' | 'bot';
  text: string;
  sourceType?: 'flow' | 'flow_ai' | 'carta_only' | 'ai_agent' | 'legacy_bot';
  sourceLabel?: string;
  toolTrace?: WhatsAppAiToolTrace[];
  interactiveReply?: WhatsAppAiInteractiveReply;
  timestamp: string;
}

interface WhatsAppSimulatorDrawerProps {
  open?: boolean;
  onClose?: () => void;
  embedded?: boolean;
  config: WhatsAppModuleConfig;
  agentFlows?: unknown[];
  onUpdateConfig?: (updater: (prev: WhatsAppModuleConfig) => WhatsAppModuleConfig) => void;
  onSyncConfig?: (nextConfig: WhatsAppModuleConfig) => void;
}

const QUICK_PROMPTS = [
  '¿Qué pizzas tienen disponibles hoy?',
  '¿Qué métodos de pago y horarios manejan?',
  'Quiero pedir una pizza familiar con gaseosa',
  '¿En qué estado va mi último pedido?',
];

export const WhatsAppSimulatorDrawer: React.FC<WhatsAppSimulatorDrawerProps> = ({
  open = true,
  onClose,
  embedded = false,
  config,
  agentFlows,
  onUpdateConfig,
  onSyncConfig,
}) => {
  const { tenants, customization, companyInfo, geminiConfig, dispatchToast } = useSettings();
  const { products, orders } = useOrderCatalog();

  const [sessionId, setSessionId] = useState(() => `sim_${Date.now()}`);
  const [input, setInput] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [expandedTrace, setExpandedTrace] = useState<Record<string, boolean>>({});
  const [correctingMsgId, setCorrectingMsgId] = useState<string | null>(null);
  const [correctionText, setCorrectionText] = useState('');
  const [isApplyingCorrection, setIsApplyingCorrection] = useState(false);
  const [correctedMsgIds, setCorrectedMsgIds] = useState<Record<string, string>>({});
  const [cart, setCart] = useState<
    Array<{ productId: string; productName: string; unitPrice: number; quantity: number }>
  >([]);
  const [messages, setMessages] = useState<SimulatorMessage[]>([
    {
      id: 'sim_welcome',
      sender: 'bot',
      text: `¡Hola! Soy el simulador unificado de *${customization.appName}* (mismo motor que WhatsApp real: evalúa primero tus Flujos publicados y luego el Agente IA entrenado). Si algo no te convence, pulsa "Corregir respuesta" para entrenarme al instante.`,
      timestamp: new Date().toISOString(),
    },
  ]);

  const scrollRef = useRef<HTMLDivElement | null>(null);

  if (!embedded && !open) return null;

  const branchPayload = serializeBranchesForWhatsAppAi(tenants);
  const companyProfile = buildWhatsAppCompanyProfile(companyInfo, customization);

  const handleSubmitCorrection = async (botMsg: SimulatorMessage, msgIndex: number) => {
    const clean = correctionText.trim();
    if (!clean || isApplyingCorrection || !onUpdateConfig) return;

    const prevCustomerMsg = [...messages.slice(0, msgIndex)].reverse().find((m) => m.sender === 'customer');
    const promptForCoach = [
      'CORRECCIÓN DESDE SIMULADOR EN VIVO:',
      prevCustomerMsg ? `- Cliente escribió: "${prevCustomerMsg.text}"` : '',
      `- El bot respondió: "${botMsg.text}"`,
      `- Corrección del dueño (cómo debió responder / qué regla aplicar): ${clean}`,
      'Genera las reglas (add_example y/o add_guardrail o add_knowledge) necesarias para que el bot aprenda esto.',
    ]
      .filter(Boolean)
      .join('\n');

    setIsApplyingCorrection(true);
    const coachRes = await runWhatsAppAiCoachTurn({
      config,
      geminiConfig: {
        apiKey: geminiConfig.apiKey,
        defaultModel: geminiConfig.defaultModel,
        temperature: geminiConfig.temperature,
      },
      companyProfile,
      products,
      branches: branchPayload,
      coachHistory: [],
      trainerMessage: promptForCoach,
    });
    setIsApplyingCorrection(false);

    if (!coachRes.ok) {
      dispatchToast('No se pudo aplicar la corrección', coachRes.error || 'Error del Coach IA', 'warning');
      return;
    }

    const proposals =
      coachRes.proposals.length > 0
        ? coachRes.proposals
        : [
            {
              id: `prop_manual_${Date.now().toString(36)}`,
              type: 'add_example' as const,
              summary: 'Corrección directa desde simulador',
              userMessage: prevCustomerMsg?.text || 'Consulta del cliente',
              idealReply: clean,
            },
          ];

    let updatedConfigSnapshot: WhatsAppModuleConfig | null = null;
    onUpdateConfig((prev) => {
      const currentAi = prev.aiAgent || createDefaultAiAgentConfig();
      const updatedAi = applyCoachProposalsToAiConfig(currentAi, proposals);
      const nextCfg: WhatsAppModuleConfig = {
        ...prev,
        aiAgent: updatedAi,
      };
      updatedConfigSnapshot = nextCfg;
      return nextCfg;
    });

    if (updatedConfigSnapshot && onSyncConfig) {
      onSyncConfig(updatedConfigSnapshot);
    }

    setCorrectedMsgIds((prev) => ({
      ...prev,
      [botMsg.id]: `${proposals.length} aprendizaje(s) aplicado(s)`,
    }));
    setCorrectingMsgId(null);
    setCorrectionText('');
    dispatchToast(
      'Bot entrenado en vivo',
      `Se aplicaron ${proposals.length} regla(s) desde tu corrección. Puedes volver a probar ahora mismo.`,
      'success'
    );
  };

  const handleReset = async () => {
    const nextSession = `sim_${Date.now()}`;
    setSessionId(nextSession);
    setCart([]);
    setMessages([
      {
        id: `sim_welcome_${Date.now()}`,
        sender: 'bot',
        text: `Sesión reiniciada. Escribe como si fueras un cliente de WhatsApp para probar el Agente IA de *${customization.appName}*.`,
        timestamp: new Date().toISOString(),
      },
    ]);
  };

  const handleSend = async (textOverride?: string, buttonId?: string) => {
    const text = (textOverride ?? input).trim();
    if (!text || isLoading) return;
    setInput('');

    const userMsg: SimulatorMessage = {
      id: `u_${Date.now()}`,
      sender: 'customer',
      text,
      timestamp: new Date().toISOString(),
    };
    setMessages((prev) => [...prev, userMsg]);
    setIsLoading(true);

    const res = await simulateWhatsAppAiTurn({
      config,
      agentFlows,
      geminiConfig: {
        apiKey: geminiConfig.apiKey,
        defaultModel: geminiConfig.defaultModel,
        temperature: geminiConfig.temperature,
      },
      brandName: customization.appName,
      companyProfile,
      sessionId,
      customerPhone: '51999888777',
      customerName: 'Cliente Simulador',
      userText: text,
      buttonId,
      products,
      branches: branchPayload,
      orders,
    });

    setIsLoading(false);
    setCart(res.cart || []);

    const nowTs = new Date().toISOString();
    const botMsgs: SimulatorMessage[] = [
      {
        id: `b_${Date.now()}`,
        sender: 'bot',
        text: res.replyText,
        sourceType: res.sourceType,
        sourceLabel: res.sourceLabel,
        toolTrace: res.toolTrace,
        interactiveReply: res.interactiveReply,
        timestamp: nowTs,
      },
    ];
    if (Array.isArray(res.extraReplies) && res.extraReplies.length > 0) {
      res.extraReplies.forEach((extra, idx) => {
        if (extra.text || extra.interactiveReply) {
          botMsgs.push({
            id: `b_${Date.now()}_ext_${idx}`,
            sender: 'bot',
            text: extra.text || '',
            sourceType: res.sourceType,
            sourceLabel: res.sourceLabel,
            interactiveReply: extra.interactiveReply,
            timestamp: nowTs,
          });
        }
      });
    }
    setMessages((prev) => [...prev, ...botMsgs]);

    if (res.createdOrder) {
      dispatchToast(
        'Pedido simulado creado',
        `Orden ${res.createdOrder.orderNumber} por S/ ${res.createdOrder.total.toFixed(2)}`,
        'success'
      );
    }

    setTimeout(() => {
      scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight, behavior: 'smooth' });
    }, 50);
  };

  const cartTotal = cart.reduce((s, i) => s + i.unitPrice * i.quantity, 0);

  const content = (
      <div
        onClick={(e) => e.stopPropagation()}
        className={
          embedded
            ? 'w-full max-w-3xl mx-auto h-full bg-white dark:bg-zinc-900 rounded-3xl border border-zinc-200/80 dark:border-zinc-800 shadow-xs flex flex-col overflow-hidden'
            : 'w-full max-w-[420px] h-[calc(100vh-1.5rem)] sm:h-[calc(100vh-2.5rem)] max-h-[780px] bg-white dark:bg-zinc-900 rounded-3xl border border-zinc-200/80 dark:border-zinc-800 shadow-[0_24px_64px_rgba(0,0,0,0.22)] flex flex-col overflow-hidden'
        }
      >
        {/* Drawer Header M3 */}
        <div className="px-4 py-3.5 border-b border-zinc-100 dark:border-zinc-800 bg-white dark:bg-zinc-900 flex items-center justify-between gap-2.5">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-full bg-violet-500/12 text-violet-600 dark:text-violet-400 flex items-center justify-center shrink-0">
              <Bot className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h3 className="text-sm font-bold text-zinc-900 dark:text-white truncate">
                Simulador Unificado
              </h3>
              <p className="text-[11px] text-zinc-500 dark:text-zinc-400 truncate">
                Flujos + Agente IA en vivo
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={handleReset}
              title="Reiniciar conversación"
              className="inline-flex items-center justify-center gap-1.5 h-9 px-2.5 rounded-full text-xs font-semibold bg-zinc-100 dark:bg-zinc-800 text-zinc-700 dark:text-zinc-200 hover:bg-zinc-200/80 dark:hover:bg-zinc-700 transition-colors whitespace-nowrap shrink-0"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              {embedded && <span>Reiniciar</span>}
            </button>
            {!embedded && onClose && (
              <button
                type="button"
                onClick={onClose}
                title="Cerrar simulador"
                className="w-9 h-9 rounded-full inline-flex items-center justify-center bg-zinc-100 dark:bg-zinc-800 text-zinc-600 dark:text-zinc-300 hover:bg-zinc-200/80 dark:hover:bg-zinc-700 transition-colors"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>
        </div>

        {/* Quick Prompts M3 (sin scrollbar visible) */}
        <div className="px-4 py-2.5 border-b border-zinc-100 dark:border-zinc-800 bg-zinc-50/60 dark:bg-zinc-900/60 flex gap-1.5 overflow-x-auto no-scrollbar">
          {QUICK_PROMPTS.map((q) => (
            <button
              key={q}
              type="button"
              onClick={() => void handleSend(q)}
              disabled={isLoading}
              className="text-[11px] font-medium h-8 px-3 rounded-full border border-zinc-200/90 dark:border-zinc-700 bg-white dark:bg-zinc-800 text-zinc-700 dark:text-zinc-200 hover:border-violet-400 hover:bg-violet-50/50 dark:hover:bg-violet-950/30 active:scale-[0.97] whitespace-nowrap shrink-0 transition-all"
            >
              {q}
            </button>
          ))}
        </div>

        {/* Live Cart Banner */}
        {cart.length > 0 && (
          <div className="px-4 py-2 bg-emerald-500/10 border-b border-emerald-500/20 flex items-center justify-between text-xs">
            <div className="flex items-center gap-1.5 text-emerald-700 dark:text-emerald-300 font-semibold">
              <ShoppingBag className="w-3.5 h-3.5" />
              Carrito IA ({cart.reduce((s, i) => s + i.quantity, 0)} ítems)
            </div>
            <span className="font-mono font-bold text-emerald-700 dark:text-emerald-300">
              S/ {cartTotal.toFixed(2)}
            </span>
          </div>
        )}

        {/* Messages */}
        <div
          ref={scrollRef}
          className="flex-1 overflow-y-auto p-4 space-y-3 bg-zinc-50/70 dark:bg-zinc-950/40"
        >
          {messages.map((msg, msgIndex) => {
            const isUser = msg.sender === 'customer';
            const hasTools = Boolean(msg.toolTrace && msg.toolTrace.length > 0);
            const showTrace = Boolean(expandedTrace[msg.id]);
            const canCorrect = !isUser && Boolean(onUpdateConfig) && !msg.id.startsWith('sim_welcome');
            const isCorrecting = correctingMsgId === msg.id;
            const correctedLabel = correctedMsgIds[msg.id];

            return (
              <div key={msg.id} className={`flex flex-col ${isUser ? 'items-end' : 'items-start'}`}>
                {!isUser && msg.sourceLabel && (
                  <span
                    className={`mb-1 px-2 py-0.5 rounded-full text-[10px] font-bold tracking-tight ${
                      msg.sourceType === 'flow'
                        ? 'bg-indigo-500/15 text-indigo-700 dark:text-indigo-300'
                        : msg.sourceType === 'carta_only'
                          ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                          : 'bg-violet-500/15 text-violet-700 dark:text-violet-300'
                    }`}
                  >
                    {msg.sourceLabel}
                  </span>
                )}
                <div
                  className={`max-w-[88%] rounded-2xl px-3.5 py-2.5 text-xs whitespace-pre-wrap leading-relaxed shadow-xs ${
                    isUser
                      ? 'bg-emerald-600 text-white'
                      : 'bg-white dark:bg-zinc-800 text-zinc-900 dark:text-zinc-100 border border-zinc-200 dark:border-zinc-700'
                  }`}
                >
                  {!isUser && msg.interactiveReply?.headerText && (
                    <div className="font-bold text-[11px] text-zinc-900 dark:text-white mb-1">
                      {msg.interactiveReply.headerText}
                    </div>
                  )}
                  {msg.text}
                  {!isUser && msg.interactiveReply?.footerText && (
                    <div className="text-[10px] text-zinc-400 dark:text-zinc-400 mt-1.5">
                      {msg.interactiveReply.footerText}
                    </div>
                  )}
                </div>

                {/* Botones / Lista / CTA nativos de WhatsApp */}
                {!isUser && msg.interactiveReply && (
                  <div className="mt-1.5 w-full max-w-[88%] space-y-1">
                    {msg.interactiveReply.interactiveType === 'cta_url' && msg.interactiveReply.ctaUrl && (
                      <a
                        href={msg.interactiveReply.ctaUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl border border-emerald-300 dark:border-emerald-700 bg-white dark:bg-zinc-900 text-emerald-700 dark:text-emerald-300 text-xs font-semibold hover:bg-emerald-50 dark:hover:bg-emerald-950/40 transition-colors shadow-xs"
                      >
                        <ExternalLink className="w-3.5 h-3.5 shrink-0" />
                        {msg.interactiveReply.ctaLabel || 'Abrir enlace'}
                      </a>
                    )}

                    {msg.interactiveReply.interactiveType === 'buttons' &&
                      msg.interactiveReply.options.length > 0 && (
                        <div className="flex flex-col gap-1">
                          {msg.interactiveReply.options.map((opt) => (
                            <button
                              key={opt.id}
                              type="button"
                              disabled={isLoading}
                              onClick={() => void handleSend(opt.label, opt.id)}
                              className="w-full px-3 py-2 rounded-xl border border-emerald-300 dark:border-emerald-700 bg-white dark:bg-zinc-900 text-emerald-700 dark:text-emerald-300 text-xs font-semibold hover:bg-emerald-50 dark:hover:bg-emerald-950/40 disabled:opacity-50 transition-colors shadow-xs text-center"
                            >
                              {opt.label}
                            </button>
                          ))}
                        </div>
                      )}

                    {msg.interactiveReply.interactiveType === 'list' &&
                      msg.interactiveReply.options.length > 0 && (
                        <div className="rounded-xl border border-emerald-300 dark:border-emerald-700 bg-white dark:bg-zinc-900 overflow-hidden shadow-xs">
                          <div className="px-3 py-1.5 bg-emerald-50/80 dark:bg-emerald-950/40 border-b border-emerald-200 dark:border-emerald-800/70 flex items-center gap-1.5 text-[11px] font-bold text-emerald-700 dark:text-emerald-300">
                            <List className="w-3.5 h-3.5 shrink-0" />
                            {msg.interactiveReply.listButtonText || 'Ver opciones'}
                          </div>
                          <div className="divide-y divide-zinc-100 dark:divide-zinc-800">
                            {msg.interactiveReply.options.map((opt) => (
                              <button
                                key={opt.id}
                                type="button"
                                disabled={isLoading}
                                onClick={() => void handleSend(opt.label, opt.id)}
                                className="w-full text-left px-3 py-2 hover:bg-zinc-50 dark:hover:bg-zinc-800/60 disabled:opacity-50 transition-colors"
                              >
                                <div className="text-xs font-semibold text-zinc-800 dark:text-zinc-100">
                                  {opt.label}
                                </div>
                                {opt.description && (
                                  <div className="text-[10px] text-zinc-500 dark:text-zinc-400">
                                    {opt.description}
                                  </div>
                                )}
                              </button>
                            ))}
                          </div>
                        </div>
                      )}
                  </div>
                )}

                {(hasTools || canCorrect) && (
                  <div className="mt-1.5 max-w-[92%] space-y-1.5">
                    <div className="flex flex-wrap items-center gap-1.5">
                      {hasTools && (
                        <button
                          type="button"
                          onClick={() =>
                            setExpandedTrace((prev) => ({ ...prev, [msg.id]: !prev[msg.id] }))
                          }
                          className="inline-flex items-center gap-1 text-[10px] font-semibold px-2 py-0.5 rounded-full bg-violet-500/15 text-violet-700 dark:text-violet-300 hover:bg-violet-500/25 whitespace-nowrap shrink-0"
                        >
                          <Wrench className="w-2.5 h-2.5" />
                          {msg.toolTrace!.length} herramienta(s) ERP
                          {showTrace ? <ChevronUp className="w-3 h-3" /> : <ChevronDown className="w-3 h-3" />}
                        </button>
                      )}

                      {canCorrect && !correctedLabel && (
                        <button
                          type="button"
                          onClick={() => {
                            setCorrectingMsgId(isCorrecting ? null : msg.id);
                            setCorrectionText('');
                          }}
                          className="inline-flex items-center gap-1 text-[10px] font-semibold px-2 py-0.5 rounded-full bg-amber-500/15 text-amber-700 dark:text-amber-300 hover:bg-amber-500/25 whitespace-nowrap shrink-0"
                        >
                          <GraduationCap className="w-2.5 h-2.5" />
                          {isCorrecting ? 'Cancelar' : 'Corregir respuesta'}
                        </button>
                      )}

                      {correctedLabel && (
                        <span className="inline-flex items-center gap-1 text-[10px] font-semibold px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 whitespace-nowrap shrink-0">
                          <CheckCircle2 className="w-2.5 h-2.5" />
                          {correctedLabel}
                        </span>
                      )}
                    </div>

                    {showTrace && hasTools && (
                      <div className="p-2 rounded-xl border border-violet-500/20 bg-violet-500/5 space-y-1 text-[10px] font-mono">
                        {msg.toolTrace!.map((t, i) => (
                          <div key={`${msg.id}_t_${i}`} className="text-zinc-700 dark:text-zinc-300">
                            <span className="font-bold text-violet-600 dark:text-violet-400">
                              {t.tool}
                            </span>
                            <span className="text-zinc-500"> → {t.resultSummary}</span>
                          </div>
                        ))}
                      </div>
                    )}

                    {isCorrecting && (
                      <div className="p-2.5 rounded-xl border border-amber-500/30 bg-amber-500/5 space-y-2">
                        <p className="text-[11px] font-semibold text-amber-800 dark:text-amber-200">
                          Explícale al bot cómo debió responder o qué regla faltó:
                        </p>
                        <textarea
                          rows={2}
                          value={correctionText}
                          onChange={(e) => setCorrectionText(e.target.value)}
                          placeholder="Ej: Aquí debió preguntar primero el tipo de masa y ofrecer borde de queso..."
                          className="w-full px-2.5 py-1.5 rounded-lg border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-[11px] focus:outline-none focus:ring-2 focus:ring-amber-500/40"
                        />
                        <div className="flex justify-end gap-1.5">
                          <button
                            type="button"
                            onClick={() => {
                              setCorrectingMsgId(null);
                              setCorrectionText('');
                            }}
                            className="px-2.5 py-1 rounded-lg text-[11px] font-semibold text-zinc-600 dark:text-zinc-300 hover:bg-zinc-200/70 dark:hover:bg-zinc-800 whitespace-nowrap shrink-0"
                          >
                            Cancelar
                          </button>
                          <button
                            type="button"
                            disabled={isApplyingCorrection || !correctionText.trim()}
                            onClick={() => void handleSubmitCorrection(msg, msgIndex)}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-semibold bg-amber-600 hover:bg-amber-700 text-white disabled:opacity-50 whitespace-nowrap shrink-0"
                          >
                            <Sparkles className="w-3 h-3" />
                            {isApplyingCorrection ? 'Entrenando...' : 'Aplicar corrección'}
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                )}
              </div>
            );
          })}

          {isLoading && (
            <div className="flex items-center gap-2 text-xs text-violet-600 dark:text-violet-400">
              <Sparkles className="w-3.5 h-3.5 animate-pulse" />
              Consultando ERP con Gemini...
            </div>
          )}
        </div>

        {/* Input M3 pill */}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void handleSend();
          }}
          className="p-3.5 border-t border-zinc-100 dark:border-zinc-800 bg-white dark:bg-zinc-900"
        >
          <div className="flex items-center gap-2 pl-4 pr-1.5 py-1.5 rounded-full border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-800/80 focus-within:ring-2 focus-within:ring-violet-500/30 focus-within:border-violet-400 transition-all">
            <input
              type="text"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder="Escribe como un cliente de WhatsApp..."
              className="flex-1 bg-transparent text-xs text-zinc-900 dark:text-zinc-100 focus:outline-none min-w-0"
            />
            <button
              type="submit"
              disabled={isLoading || !input.trim()}
              className="inline-flex items-center gap-1.5 h-9 px-4 rounded-full text-xs font-semibold text-white disabled:opacity-45 active:scale-[0.97] transition-all whitespace-nowrap shrink-0 shadow-xs"
              style={{ backgroundColor: customization.primaryColor }}
            >
              <Send className="w-3.5 h-3.5" />
              Enviar
            </button>
          </div>
        </form>
      </div>
  );

  if (embedded) return content;

  return (
    <div
      className="fixed inset-0 z-50 bg-black/30 backdrop-blur-[2px] flex items-end justify-end p-3 sm:p-5"
      onClick={onClose}
    >
      {content}
    </div>
  );
};
