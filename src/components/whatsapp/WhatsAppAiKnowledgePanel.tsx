import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  BookOpen,
  BrainCircuit,
  Building2,
  Check,
  CheckCircle2,
  ChevronDown,
  Clock,
  ExternalLink,
  GraduationCap,
  Inbox,
  Layers,
  ListChecks,
  MapPin,
  MessageSquareQuote,
  Mic,
  PhoneOff,
  Plus,
  Receipt,
  RefreshCw,
  RotateCcw,
  Search,
  Send,
  ShieldAlert,
  ShieldCheck,
  ShoppingBag,
  Sparkles,
  Target,
  Trash2,
  UserCheck,
  Wand2,
} from 'lucide-react';
import { useSettings } from '../../context/SettingsContext';
import { useOrderCatalog } from '../../context/OrderCatalogContext';
import {
  WhatsAppAiAgentConfig,
  WhatsAppAiCoachMessage,
  WhatsAppAiCoachProposal,
  WhatsAppAiGoal,
  WhatsAppAiTone,
  WhatsAppAiTrainingExample,
  WhatsAppAiUnknownPolicy,
  WhatsAppExcludedPhone,
  WhatsAppInboxTrainingInsights,
  WhatsAppKnowledgeCategory,
  WhatsAppKnowledgeEntry,
  WhatsAppModuleConfig,
} from '../../types/whatsapp';
import {
  applyCoachProposalsToAiConfig,
  buildWhatsAppCompanyProfile,
  createDefaultAiAgentConfig,
  fetchWhatsAppInboxTrainingInsights,
  runWhatsAppAiCoachTurn,
  serializeBranchesForWhatsAppAi,
} from '../../utils/whatsappService';

interface WhatsAppAiKnowledgePanelProps {
  config: WhatsAppModuleConfig;
  onUpdateConfig: (updater: (prev: WhatsAppModuleConfig) => WhatsAppModuleConfig) => void;
  onOpenSimulator?: () => void;
  onSaveAndSync?: () => void;
  isSyncing?: boolean;
}

const CATEGORY_LABELS: Record<WhatsAppKnowledgeCategory, string> = {
  politicas: 'Políticas',
  faq: 'Preguntas Frecuentes',
  promociones: 'Promociones',
  alergenos: 'Alérgenos / Ingredientes',
  otro: 'Otro',
};

const RECOMMENDED_GUARDRAILS: string[] = [
  'Nunca inventes productos, sabores, tamaños, precios ni descuentos que no devuelva buscar_productos o la Base de Conocimiento.',
  'Si no sabes una respuesta con certeza, dilo con honestidad en 1 frase y ofrece conectar con un asesor humano.',
  'No repitas literalmente lo que escribió el cliente; responde de forma breve, natural y humana (máx. 3-4 líneas).',
  'Nunca confirmes ni crees un pedido sin mostrar primero el resumen con precios reales y recibir confirmación explícita.',
];

const DEFAULT_AI_GOALS: WhatsAppAiGoal[] = [
  {
    id: 'goal_store',
    type: 'share_store_link',
    label: 'Compartir Tienda Online',
    instruction: 'Si el cliente quiere ver toda la carta con fotos o pagar con tarjeta, compártele el enlace de la tienda online.',
    enabled: true,
  },
  {
    id: 'goal_order',
    type: 'take_order',
    label: 'Cerrar pedido en el chat',
    instruction: 'Ayuda al cliente a elegir productos reales, agrégalos al carrito y pide confirmación antes de crear el pedido.',
    enabled: true,
  },
  {
    id: 'goal_track',
    type: 'track_order',
    label: 'Resolver seguimiento de pedidos',
    instruction: 'Cuando pregunten por su pedido, consulta consultar_estado_pedido con datos reales de cocina/delivery.',
    enabled: true,
  },
];

const RECOMMENDED_EXAMPLES: WhatsAppAiTrainingExample[] = [
  {
    id: 'ex_1',
    userMessage: 'Hola, qué pizzas tienen?',
    idealReply: '¡Hola! 🍕 Hoy tenemos disponibles nuestras clásicas y especiales (por ejemplo *Americana*, *Pepperoni* y *Hawaiana*). ¿Buscas tamaño familiar, grande o alguna promo en especial?',
  },
  {
    id: 'ex_2',
    userMessage: 'Tienen pizza de sushi o ceviche?',
    idealReply: 'Por el momento no contamos con esa opción en nuestra carta 😊 Pero si gustas te muestro nuestras pizzas disponibles hoy o te comparto el catálogo completo.',
  },
  {
    id: 'ex_3',
    userMessage: 'Cuánto demora el delivery a mi casa?',
    idealReply: 'El tiempo estimado depende de tu zona. Compárteme tu *ubicación GPS* (clip 📎 → Ubicación) o tu dirección exacta para verificar cobertura y costo de envío al instante.',
  },
];

const COACH_QUICK_PROMPTS: string[] = [
  'Revisa mi carta actual con sus sub-opciones y sugiéreme 3 reglas clave para vender mejor.',
  'Cuando escriban "carta" o "tienda", respóndeles con un botón CTA nativo hacia nuestra Tienda Online.',
  'Cuando quieran hacer un pedido, muéstrales 3 botones rápidos de WhatsApp: Delivery, Recojo en tienda y Ver Carta.',
  'Cuando el cliente elija pagar con Yape o Plin, dale nuestro número oficial y pídele captura del comprobante.',
  'Si el cliente pide solo una pizza sin bebida ni entrada, recomienda brevemente 1 acompañamiento real disponible.',
];

const COACH_INTERACTIVE_ACTIONS: Array<{
  id: string;
  label: string;
  standalonePrompt: string;
  appendSnippet: string;
  icon: 'cta_carta' | 'order_btn' | 'menu_btns' | 'gps' | 'handoff';
  badgeClass: string;
}> = [
  {
    id: 'cta_carta',
    label: 'Enviar Carta por CTA',
    standalonePrompt:
      'Cuando un cliente pida la carta o quiera ver productos, respóndele brevemente y usa enviar_interaccion_whatsapp con tipo="cta_url", cta_texto="Ver Carta" y cta_url="{{carta_url}}".',
    appendSnippet:
      'y envíale el botón CTA nativo de WhatsApp (enviar_interaccion_whatsapp tipo="cta_url", cta_texto="Ver Carta", cta_url="{{carta_url}}").',
    icon: 'cta_carta',
    badgeClass:
      'border-emerald-300 dark:border-emerald-700 bg-emerald-50/80 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-100 dark:hover:bg-emerald-900/50',
  },
  {
    id: 'order_btn',
    label: 'Botón de Pedido',
    standalonePrompt:
      'Cuando un cliente quiera hacer un pedido, usa enviar_interaccion_whatsapp con tipo="cta_url", cta_texto="Hacer Pedido" y cta_url="{{carta_url}}" para que arme su pedido directo en la Carta.',
    appendSnippet:
      'y muéstrale el botón CTA de pedido (enviar_interaccion_whatsapp tipo="cta_url", cta_texto="Hacer Pedido", cta_url="{{carta_url}}").',
    icon: 'order_btn',
    badgeClass:
      'border-violet-300 dark:border-violet-700 bg-violet-50/80 dark:bg-violet-950/40 text-violet-700 dark:text-violet-300 hover:bg-violet-100 dark:hover:bg-violet-900/50',
  },
  {
    id: 'menu_btns',
    label: 'Menú 3 Botones',
    standalonePrompt:
      'Cuando un cliente salude ("Hola", "Buenas"), usa enviar_interaccion_whatsapp con tipo="buttons" y 3 botones rápidos: "Ver Carta", "Hacer Pedido" y "Hablar con Asesor".',
    appendSnippet:
      'y muéstrale 3 botones rápidos de WhatsApp (enviar_interaccion_whatsapp tipo="buttons": "Ver Carta", "Hacer Pedido", "Hablar con Asesor").',
    icon: 'menu_btns',
    badgeClass:
      'border-indigo-300 dark:border-indigo-700 bg-indigo-50/80 dark:bg-indigo-950/40 text-indigo-700 dark:text-indigo-300 hover:bg-indigo-100 dark:hover:bg-indigo-900/50',
  },
  {
    id: 'gps',
    label: 'Pedir Ubicación GPS',
    standalonePrompt:
      'Cuando un cliente pregunte por delivery o cobertura, pídele que envíe su ubicación GPS por WhatsApp para calcular el costo de envío y la sucursal más cercana.',
    appendSnippet:
      'y pídele compartir su ubicación GPS por WhatsApp para validar cobertura y costo de delivery.',
    icon: 'gps',
    badgeClass:
      'border-sky-300 dark:border-sky-700 bg-sky-50/80 dark:bg-sky-950/40 text-sky-700 dark:text-sky-300 hover:bg-sky-100 dark:hover:bg-sky-900/50',
  },
  {
    id: 'handoff',
    label: 'Transferir a Asesor',
    standalonePrompt:
      'Cuando un cliente pida hablar con un humano o reporte un reclamo, discúlpate brevemente y llama a transferir_a_asesor de inmediato.',
    appendSnippet:
      'y transfiere el chat a un asesor humano usando transferir_a_asesor.',
    icon: 'handoff',
    badgeClass:
      'border-amber-300 dark:border-amber-700 bg-amber-50/80 dark:bg-amber-950/40 text-amber-700 dark:text-amber-300 hover:bg-amber-100 dark:hover:bg-amber-900/50',
  },
];

const PROPOSAL_TYPE_META: Record<
  WhatsAppAiCoachProposal['type'],
  { label: string; badgeClass: string }
> = {
  add_guardrail: {
    label: 'Guardrail Estricto',
    badgeClass: 'bg-rose-500/15 text-rose-700 dark:text-rose-300',
  },
  add_knowledge: {
    label: 'Base de Conocimiento',
    badgeClass: 'bg-sky-500/15 text-sky-700 dark:text-sky-300',
  },
  add_example: {
    label: 'Ejemplo de Chat',
    badgeClass: 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300',
  },
  update_custom_instructions: {
    label: 'Instrucción Operativa',
    badgeClass: 'bg-violet-500/15 text-violet-700 dark:text-violet-300',
  },
  update_tone: {
    label: 'Tono de Voz',
    badgeClass: 'bg-amber-500/15 text-amber-700 dark:text-amber-300',
  },
};

export const WhatsAppAiKnowledgePanel: React.FC<WhatsAppAiKnowledgePanelProps> = ({
  config,
  onUpdateConfig,
  onOpenSimulator,
  onSaveAndSync,
  isSyncing = false,
}) => {
  const { geminiConfig, customization, companyInfo, tenants, activeTenant, branchScope, dispatchToast, openNoticeModal } =
    useSettings();
  const { products } = useOrderCatalog();

  const [activeSubTab, setActiveSubTab] = useState<'coach' | 'behavior' | 'goals' | 'knowledge'>('coach');
  const [newGuardrail, setNewGuardrail] = useState('');
  const [newExcludedPhone, setNewExcludedPhone] = useState('');
  const [newExcludedLabel, setNewExcludedLabel] = useState('');
  const [coachInput, setCoachInput] = useState('');
  const [isCoachLoading, setIsCoachLoading] = useState(false);
  const [inboxInsights, setInboxInsights] = useState<WhatsAppInboxTrainingInsights | null>(null);
  const [isLoadingInsights, setIsLoadingInsights] = useState(false);
  const coachScrollRef = useRef<HTMLDivElement | null>(null);
  const coachInputRef = useRef<HTMLTextAreaElement | null>(null);

  const effectiveBranchId = branchScope === 'consolidated' ? 'consolidated' : activeTenant?.id || '';

  const loadInboxInsights = useCallback(async () => {
    setIsLoadingInsights(true);
    try {
      const res = await fetchWhatsAppInboxTrainingInsights({
        serverBaseUrl: config.realtimeServerUrl,
        branchId: effectiveBranchId,
      });
      if (res.ok) {
        setInboxInsights(res.insights);
      }
    } finally {
      setIsLoadingInsights(false);
    }
  }, [config.realtimeServerUrl, effectiveBranchId]);

  useEffect(() => {
    if (activeSubTab === 'coach') {
      void loadInboxInsights();
    }
  }, [activeSubTab, loadInboxInsights]);

  const ai: WhatsAppAiAgentConfig = config.aiAgent || createDefaultAiAgentConfig();
  const hasGeminiKey = Boolean(geminiConfig?.apiKey && geminiConfig.apiKey.trim().length > 10);
  const availableCount = products.filter((p) => p.isAvailable !== false).length;
  const subOptionProductsCount = products.filter(
    (p) => Array.isArray(p.subOptions) && p.subOptions.some((g) => g.enabled !== false && g.choices.length > 0)
  ).length;
  const walletsCount = Array.isArray(companyInfo?.wallets) ? companyInfo.wallets.length : 0;
  const banksCount = Array.isArray(companyInfo?.bankAccounts) ? companyInfo.bankAccounts.length : 0;

  const guardrails = ai.guardrails ?? RECOMMENDED_GUARDRAILS;
  const aiGoals = ai.aiGoals && ai.aiGoals.length > 0 ? ai.aiGoals : DEFAULT_AI_GOALS;
  const trainingExamples = ai.trainingExamples ?? [];
  const coachHistory: WhatsAppAiCoachMessage[] = ai.coachHistory ?? [];

  const trainedCorpusNormalized = useMemo(() => {
    const parts: string[] = [
      ...guardrails,
      ...(ai.knowledgeBase ?? []).flatMap((k) => [k.title, k.content]),
      ...trainingExamples.flatMap((e) => [e.userMessage, e.idealReply]),
      ai.customInstructions || '',
    ];
    return parts
      .join(' ')
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '');
  }, [guardrails, ai.knowledgeBase, trainingExamples, ai.customInstructions]);

  const isWordCovered = useCallback(
    (word: string) => {
      const norm = word
        .toLowerCase()
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .trim();
      return norm.length >= 3 && trainedCorpusNormalized.includes(norm);
    },
    [trainedCorpusNormalized]
  );

  const uncoveredWordsCount = useMemo(() => {
    if (!inboxInsights?.topWords) return 0;
    return inboxInsights.topWords.filter((w) => !isWordCovered(w.word)).length;
  }, [inboxInsights, isWordCovered]);

  const prefillCoachInput = (text: string) => {
    setCoachInput(text);
    setTimeout(() => {
      coachInputRef.current?.focus();
    }, 20);
  };

  const updateAi = (patch: Partial<WhatsAppAiAgentConfig>) => {
    onUpdateConfig((prev) => ({
      ...prev,
      aiAgent: {
        ...(prev.aiAgent || createDefaultAiAgentConfig()),
        ...patch,
      },
    }));
  };

  const handleSendCoachMessage = async (overrideText?: string) => {
    const clean = (overrideText ?? coachInput).trim();
    if (!clean || isCoachLoading) return;
    setCoachInput('');

    const trainerMsg: WhatsAppAiCoachMessage = {
      id: `cm_t_${Date.now().toString(36)}`,
      role: 'trainer',
      text: clean,
      timestamp: new Date().toISOString(),
    };
    const nextHistory = [...coachHistory, trainerMsg];
    updateAi({ coachHistory: nextHistory });
    setIsCoachLoading(true);

    setTimeout(() => {
      coachScrollRef.current?.scrollTo({ top: coachScrollRef.current.scrollHeight, behavior: 'smooth' });
    }, 30);

    const res = await runWhatsAppAiCoachTurn({
      config,
      geminiConfig: {
        apiKey: geminiConfig.apiKey,
        defaultModel: geminiConfig.defaultModel,
        temperature: geminiConfig.temperature,
      },
      companyProfile: buildWhatsAppCompanyProfile(companyInfo, customization),
      products,
      branches: serializeBranchesForWhatsAppAi(tenants),
      coachHistory: nextHistory.slice(0, -1),
      trainerMessage: clean,
      branchId: effectiveBranchId,
      inboxInsights,
    });

    setIsCoachLoading(false);

    const coachMsg: WhatsAppAiCoachMessage = {
      id: `cm_c_${Date.now().toString(36)}`,
      role: 'coach',
      text: res.replyText,
      timestamp: new Date().toISOString(),
      proposals: res.proposals,
      appliedProposalIds: [],
      isError: !res.ok,
      retryPrompt: !res.ok ? clean : undefined,
    };
    updateAi({ coachHistory: [...nextHistory, coachMsg] });

    if (!res.ok) {
      dispatchToast('Coach IA no disponible', res.error || 'Revisa la conexión con el servidor y Gemini.', 'warning');
    }

    setTimeout(() => {
      coachScrollRef.current?.scrollTo({ top: coachScrollRef.current.scrollHeight, behavior: 'smooth' });
    }, 50);
  };

  const handleApplyProposals = (messageId: string, proposalsToApply: WhatsAppAiCoachProposal[]) => {
    if (proposalsToApply.length === 0) return;
    const idsToMark = proposalsToApply.map((p) => p.id);
    onUpdateConfig((prev) => {
      const currentAi = prev.aiAgent || createDefaultAiAgentConfig();
      const updatedAi = applyCoachProposalsToAiConfig(currentAi, proposalsToApply);
      const updatedHistory = (currentAi.coachHistory ?? []).map((m) =>
        m.id === messageId
          ? {
              ...m,
              appliedProposalIds: Array.from(new Set([...(m.appliedProposalIds ?? []), ...idsToMark])),
            }
          : m
      );
      return {
        ...prev,
        aiAgent: {
          ...updatedAi,
          coachHistory: updatedHistory,
        },
      };
    });
    dispatchToast(
      'Entrenamiento aplicado al bot',
      `${proposalsToApply.length} regla(s) guardada(s). Recuerda pulsar "Guardar y Sincronizar" para actualizar WhatsApp en vivo.`,
      'success'
    );
  };

  const handleClearCoachHistory = () => {
    openNoticeModal({
      title: 'Limpiar conversación del Chat Entrenador',
      message:
        'Se borrará únicamente el historial visual del chat con el Coach. Todas las reglas, ejemplos y fichas de conocimiento que ya aplicaste al bot se mantendrán intactas.',
      tone: 'warning',
      confirmLabel: 'Limpiar Chat',
      cancelLabel: 'Cancelar',
      onConfirm: () => {
        updateAi({ coachHistory: [] });
        dispatchToast('Historial limpiado', 'Puedes iniciar una nueva sesión de entrenamiento.', 'info');
      },
    });
  };

  const handleAddGuardrail = () => {
    const clean = newGuardrail.trim();
    if (!clean) return;
    updateAi({ guardrails: [...guardrails, clean] });
    setNewGuardrail('');
  };

  const handleAddExample = () => {
    const next: WhatsAppAiTrainingExample = {
      id: `ex_${Date.now().toString(36)}`,
      userMessage: '',
      idealReply: '',
    };
    updateAi({ trainingExamples: [next, ...trainingExamples] });
  };

  const handleAddKnowledge = () => {
    const newEntry: WhatsAppKnowledgeEntry = {
      id: `kb_${Date.now().toString(36)}`,
      category: 'faq',
      title: 'Nueva regla o pregunta frecuente',
      content: '',
      enabled: true,
    };
    updateAi({ knowledgeBase: [newEntry, ...ai.knowledgeBase] });
  };

  return (
    <div className="space-y-4">
      {/* Barra superior Material Design 3: Pestañas + Switch Agente IA + Guardar y Sincronizar */}
      <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-3">
        {/* Sub-pestañas M3 tipo pill tonal */}
        <div
          role="tablist"
          aria-label="Secciones de Agente IA"
          className="inline-flex items-center gap-1 p-1.5 rounded-full border border-zinc-200/80 dark:border-zinc-800 bg-zinc-100/80 dark:bg-zinc-900/90 backdrop-blur-sm overflow-x-auto max-w-full shadow-[inset_0_1px_2px_rgba(0,0,0,0.03)]"
        >
          {[
            { id: 'coach', label: 'Chat Entrenador (Modo Coach)', icon: GraduationCap },
            { id: 'behavior', label: 'Comportamiento y Guardrails', icon: ShieldCheck },
            { id: 'goals', label: 'Metas y Ejemplos Naturales', icon: Target },
            { id: 'knowledge', label: `Base de Conocimiento (${ai.knowledgeBase.length})`, icon: BookOpen },
          ].map((tab) => {
            const TabIcon = tab.icon;
            const active = activeSubTab === tab.id;
            return (
              <button
                key={tab.id}
                role="tab"
                type="button"
                aria-selected={active}
                onClick={() => setActiveSubTab(tab.id as typeof activeSubTab)}
                className={`inline-flex items-center gap-1.5 h-9 px-4 rounded-full text-xs font-semibold transition-all duration-200 whitespace-nowrap shrink-0 focus:outline-none focus:ring-2 focus:ring-violet-500/30 ${
                  active
                    ? 'bg-violet-600 text-white shadow-sm shadow-violet-600/25'
                    : 'text-zinc-600 dark:text-zinc-300 hover:bg-white/80 dark:hover:bg-zinc-800/80 hover:text-zinc-900 dark:hover:text-white'
                }`}
              >
                <TabIcon className="w-3.5 h-3.5" />
                {tab.label}
              </button>
            );
          })}
        </div>

        {/* Controles M3 a la derecha: Alerta API (si falta) + Switch Agente IA + Guardar y Sincronizar */}
        <div className="flex flex-wrap items-center justify-end gap-2.5 shrink-0">
          {!hasGeminiKey && (
            <span className="inline-flex items-center gap-1.5 h-9 px-3 rounded-full bg-amber-500/12 border border-amber-500/25 text-amber-700 dark:text-amber-300 text-[11px] font-semibold whitespace-nowrap shrink-0">
              <AlertTriangle className="w-3.5 h-3.5" />
              Falta API Key Gemini
            </span>
          )}

          {/* Switch Material Design 3 */}
          <button
            type="button"
            role="switch"
            aria-checked={ai.enabled}
            onClick={() => updateAi({ enabled: !ai.enabled })}
            className={`group inline-flex items-center gap-2.5 h-10 pl-3 pr-2 rounded-full border transition-all duration-200 whitespace-nowrap shrink-0 focus:outline-none focus:ring-2 focus:ring-violet-500/25 ${
              ai.enabled
                ? 'bg-violet-500/10 dark:bg-violet-500/15 border-violet-500/30 text-violet-900 dark:text-violet-100'
                : 'bg-zinc-100/90 dark:bg-zinc-900 border-zinc-200 dark:border-zinc-700 text-zinc-600 dark:text-zinc-300'
            }`}
          >
            <span className="inline-flex items-center gap-1.5 text-xs font-semibold">
              <span
                className={`w-2 h-2 rounded-full transition-colors ${
                  ai.enabled ? 'bg-emerald-500 shadow-[0_0_6px_rgba(16,185,129,0.65)]' : 'bg-zinc-400'
                }`}
              />
              {ai.enabled ? 'Agente IA Activo' : 'Agente IA Pausado'}
            </span>
            <span
              className={`relative inline-flex items-center w-11 h-6 rounded-full transition-colors duration-200 ${
                ai.enabled
                  ? 'bg-violet-600'
                  : 'bg-zinc-300 dark:bg-zinc-700 border border-zinc-400/50 dark:border-zinc-600'
              }`}
            >
              <span
                className={`inline-flex items-center justify-center rounded-full bg-white shadow-sm transition-all duration-200 ${
                  ai.enabled
                    ? 'w-5 h-5 translate-x-[22px] text-violet-600'
                    : 'w-4 h-4 translate-x-1 text-zinc-500'
                }`}
              >
                {ai.enabled ? (
                  <CheckCircle2 className="w-3 h-3 stroke-[2.5]" />
                ) : (
                  <span className="w-1.5 h-1.5 rounded-full bg-zinc-400" />
                )}
              </span>
            </span>
          </button>

          {onOpenSimulator && (
            <button
              type="button"
              onClick={onOpenSimulator}
              className="inline-flex items-center gap-1.5 h-10 px-4 rounded-full text-xs font-semibold border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-zinc-800 dark:text-zinc-100 hover:bg-zinc-50 dark:hover:bg-zinc-800 transition-all whitespace-nowrap shrink-0"
            >
              <Sparkles className="w-3.5 h-3.5 text-violet-500" />
              Probar
            </button>
          )}

          {onSaveAndSync && (
            <button
              type="button"
              onClick={onSaveAndSync}
              disabled={isSyncing}
              className="inline-flex items-center gap-2 h-10 px-5 rounded-full text-xs font-semibold text-white transition-all duration-200 hover:opacity-95 active:scale-[0.98] disabled:opacity-60 whitespace-nowrap shrink-0 shadow-sm focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-rose-500/30"
              style={{ backgroundColor: customization.primaryColor }}
            >
              <RefreshCw className={`w-3.5 h-3.5 ${isSyncing ? 'animate-spin' : ''}`} />
              {isSyncing ? 'Guardando...' : 'Guardar y Sincronizar'}
            </button>
          )}
        </div>
      </div>

      {/* TAB 0: CHAT ENTRENADOR CONVERSACIONAL (MODO COACH) EN 2 COLUMNAS M3 */}
      {activeSubTab === 'coach' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-stretch">
          {/* COLUMNA IZQUIERDA: Bandeja real (arriba) + Textos sugeridos */}
          <div className="lg:col-span-5 flex flex-col gap-4">
            {/* 1. Palabras y frases reales que la gente escribe en la Bandeja */}
            <div className="rounded-3xl border border-zinc-200/80 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-4 sm:p-5 space-y-3 shadow-xs">
              <div className="flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <h3 className="text-sm font-bold text-zinc-900 dark:text-white flex items-center gap-2">
                    <span className="w-7 h-7 rounded-full bg-emerald-500/12 text-emerald-600 dark:text-emerald-400 inline-flex items-center justify-center shrink-0">
                      <Inbox className="w-3.5 h-3.5" />
                    </span>
                    Lo que escribe la gente en la Bandeja
                  </h3>
                  <p className="text-[11px] text-zinc-500 dark:text-zinc-400 mt-1 pl-9">
                    {inboxInsights
                      ? `${inboxInsights.totalCustomerMessages} mensajes en ${inboxInsights.totalConversations} chat(s)`
                      : 'Cargando palabras reales de tus clientes...'}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => void loadInboxInsights()}
                  disabled={isLoadingInsights}
                  title="Actualizar palabras de la Bandeja"
                  className="inline-flex items-center gap-1 h-8 px-3 rounded-full text-[11px] font-semibold bg-zinc-100 dark:bg-zinc-800 text-zinc-700 dark:text-zinc-200 hover:bg-zinc-200/70 dark:hover:bg-zinc-700 transition-colors whitespace-nowrap shrink-0"
                >
                  <RefreshCw className={`w-3 h-3 ${isLoadingInsights ? 'animate-spin' : ''}`} />
                  Actualizar
                </button>
              </div>

              {inboxInsights && inboxInsights.topWords.length > 0 ? (
                <div className="space-y-3">
                  <div className="space-y-2">
                    <div className="flex items-center justify-between gap-2 text-[11px]">
                      <span className="font-semibold text-zinc-600 dark:text-zinc-300">
                        Toca una palabra para entrenarla en el chat
                      </span>
                      {uncoveredWordsCount > 0 && (
                        <span className="px-2.5 py-0.5 rounded-full bg-amber-500/15 text-amber-700 dark:text-amber-300 font-semibold text-[10px]">
                          {uncoveredWordsCount} sin entrenar
                        </span>
                      )}
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {inboxInsights.topWords.slice(0, 16).map((item) => {
                        const covered = isWordCovered(item.word);
                        const sample = item.sampleMessages[0] || '';
                        return (
                          <button
                            key={item.word}
                            type="button"
                            onClick={() =>
                              prefillCoachInput(
                                sample
                                  ? `Cuando un cliente escriba sobre "${item.word}" (por ejemplo: "${sample}"), respóndele: `
                                  : `Cuando un cliente pregunte o escriba sobre "${item.word}", respóndele: `
                              )
                            }
                            title={
                              covered
                                ? `Cubierta en tu entrenamiento · Ej: ${sample}`
                                : `Aún sin entrenar · Clic para crear respuesta · Ej: ${sample}`
                            }
                            className={`inline-flex items-center gap-1.5 h-8 px-3 rounded-full text-[11px] font-medium border transition-all active:scale-[0.97] ${
                              covered
                                ? 'border-emerald-200 dark:border-emerald-800/70 bg-emerald-50/70 dark:bg-emerald-950/30 text-emerald-800 dark:text-emerald-200 hover:border-emerald-400'
                                : 'border-amber-300 dark:border-amber-700/80 bg-amber-50/80 dark:bg-amber-950/30 text-amber-900 dark:text-amber-200 hover:border-violet-500'
                            }`}
                          >
                            <span
                              className={`w-1.5 h-1.5 rounded-full shrink-0 ${
                                covered ? 'bg-emerald-500' : 'bg-amber-500'
                              }`}
                            />
                            <span>{item.word}</span>
                            <span className="text-[10px] opacity-70 font-semibold">×{item.count}</span>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {inboxInsights.commonPhrases.length > 0 && (
                    <div className="space-y-1.5 pt-3 border-t border-zinc-100 dark:border-zinc-800">
                      <span className="block text-[11px] font-semibold text-zinc-600 dark:text-zinc-300">
                        Mensajes reales frecuentes
                      </span>
                      <div className="space-y-1.5 max-h-[200px] overflow-y-auto pr-0.5">
                        {inboxInsights.commonPhrases.slice(0, 6).map((phrase, idx) => (
                          <button
                            key={`${phrase.text}_${idx}`}
                            type="button"
                            onClick={() =>
                              prefillCoachInput(
                                `Cuando un cliente escriba: "${phrase.text}", el bot debe responder: `
                              )
                            }
                            className="w-full text-left px-3 py-2.5 rounded-2xl border border-zinc-200/80 dark:border-zinc-800 bg-zinc-50/80 dark:bg-zinc-800/50 hover:border-violet-400 hover:bg-violet-50/40 dark:hover:bg-violet-950/25 transition-all flex items-center justify-between gap-2"
                          >
                            <span className="text-xs text-zinc-800 dark:text-zinc-100 leading-snug line-clamp-2">
                              “{phrase.text}”
                            </span>
                            <div className="flex items-center gap-1.5 shrink-0">
                              {phrase.needsReply && (
                                <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-amber-500/15 text-amber-700 dark:text-amber-300 whitespace-nowrap">
                                  Sin bot
                                </span>
                              )}
                              <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-zinc-200/80 dark:bg-zinc-700 text-zinc-700 dark:text-zinc-200">
                                ×{phrase.count}
                              </span>
                            </div>
                          </button>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              ) : (
                <div className="p-3.5 rounded-2xl border border-dashed border-zinc-200 dark:border-zinc-800 bg-zinc-50/60 dark:bg-zinc-900/40 text-xs text-zinc-500 dark:text-zinc-400 leading-relaxed">
                  Aún no hay suficientes mensajes de clientes en la Bandeja. Apenas lleguen chats, aquí verás las palabras más repetidas para entrenar a tu IA con 1 clic.
                </div>
              )}

              <button
                type="button"
                disabled={isCoachLoading}
                onClick={() =>
                  void handleSendCoachMessage(
                    'Analiza las palabras y mensajes más comunes que escriben nuestros clientes en la Bandeja. Dime cuáles son las palabras más frecuentes, cuáles aún no tienen respuesta clara en nuestro entrenamiento actual para no dejar de responderles, y propón reglas listas para aplicar.'
                  )
                }
                className="w-full inline-flex items-center justify-center gap-1.5 h-10 px-4 rounded-full text-xs font-semibold border border-violet-300/90 dark:border-violet-700/80 bg-violet-50/80 dark:bg-violet-950/40 text-violet-700 dark:text-violet-300 hover:bg-violet-100 dark:hover:bg-violet-900/50 disabled:opacity-50 whitespace-nowrap transition-colors"
              >
                <Sparkles className="w-3.5 h-3.5" />
                Detectar palabras comunes con IA
              </button>
            </div>

            {/* 2. Textos rápidos sugeridos */}
            <div className="rounded-3xl border border-zinc-200/80 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-4 sm:p-5 space-y-2.5 shadow-xs">
              <span className="block text-xs font-bold text-zinc-900 dark:text-white">
                Ideas rápidas para entrenar
              </span>
              <div className="space-y-1.5">
                {COACH_QUICK_PROMPTS.map((q) => (
                  <button
                    key={q}
                    type="button"
                    disabled={isCoachLoading}
                    onClick={() => prefillCoachInput(q)}
                    className="w-full text-left text-xs leading-snug px-3.5 py-2.5 rounded-2xl border border-zinc-200/80 dark:border-zinc-800 bg-zinc-50/70 dark:bg-zinc-800/45 text-zinc-700 dark:text-zinc-300 hover:border-violet-400 hover:bg-violet-50/50 dark:hover:bg-violet-950/30 disabled:opacity-50 transition-all"
                  >
                    {q}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* COLUMNA DERECHA: Chat de entrenamiento M3 con Definir Acción integrado */}
          <div className="lg:col-span-7 rounded-3xl border border-zinc-200/80 dark:border-zinc-800 bg-white dark:bg-zinc-900 overflow-hidden flex flex-col shadow-xs min-h-[600px]">
            {/* Cabecera limpia del chat (sin chips saturados) */}
            <div className="px-5 py-3.5 border-b border-zinc-100 dark:border-zinc-800 bg-white dark:bg-zinc-900 flex items-center justify-between gap-2.5">
              <div className="flex items-center gap-2.5 min-w-0">
                <span className="w-8 h-8 rounded-full bg-violet-500/12 text-violet-600 dark:text-violet-400 inline-flex items-center justify-center shrink-0">
                  <Wand2 className="w-4 h-4" />
                </span>
                <div className="min-w-0">
                  <h3 className="text-sm font-bold text-zinc-900 dark:text-white truncate">
                    Chat de Entrenamiento
                  </h3>
                  <p className="text-[11px] text-zinc-500 dark:text-zinc-400 truncate">
                    Define respuestas y acciones de WhatsApp aquí mismo
                  </p>
                </div>
              </div>

              {coachHistory.length > 0 && (
                <button
                  type="button"
                  onClick={handleClearCoachHistory}
                  className="inline-flex items-center gap-1.5 h-8 px-3 rounded-full text-[11px] font-semibold bg-zinc-100 dark:bg-zinc-800 text-zinc-600 dark:text-zinc-300 hover:bg-zinc-200/80 dark:hover:bg-zinc-700 transition-colors whitespace-nowrap shrink-0"
                >
                  <RotateCcw className="w-3 h-3" />
                  Limpiar chat
                </button>
              )}
            </div>

            {/* Área de mensajes del Coach */}
            <div
              ref={coachScrollRef}
              className="flex-1 min-h-[340px] max-h-[480px] overflow-y-auto p-5 space-y-4 bg-zinc-50/50 dark:bg-zinc-950/30"
            >
              {coachHistory.length === 0 && (
                <div className="max-w-sm mx-auto text-center py-10 space-y-3">
                  <div className="w-12 h-12 rounded-2xl bg-violet-600/12 text-violet-600 dark:text-violet-300 flex items-center justify-center mx-auto">
                    <GraduationCap className="w-6 h-6" />
                  </div>
                  <h4 className="text-sm font-bold text-zinc-900 dark:text-white">
                    Entrena tu Agente IA conversando
                  </h4>
                  <p className="text-xs text-zinc-500 dark:text-zinc-400 leading-relaxed">
                    Elige una palabra real de tu <strong>Bandeja</strong>, toca una <strong>acción de WhatsApp</strong> abajo o escribe directamente qué debe responder tu bot.
                  </p>
                </div>
              )}

              {coachHistory.map((msg) => {
                const isTrainer = msg.role === 'trainer';
                const appliedSet = new Set(msg.appliedProposalIds ?? []);
                const pendingProposals = (msg.proposals ?? []).filter((p) => !appliedSet.has(p.id));

                return (
                  <div key={msg.id} className={`flex flex-col ${isTrainer ? 'items-end' : 'items-start'}`}>
                    <div
                      className={`max-w-[88%] rounded-2xl px-4 py-2.5 text-xs whitespace-pre-wrap leading-relaxed shadow-xs ${
                        isTrainer
                          ? 'bg-violet-600 text-white'
                          : msg.isError
                          ? 'bg-amber-50 dark:bg-amber-950/40 text-amber-900 dark:text-amber-200 border border-amber-200 dark:border-amber-800'
                          : 'bg-white dark:bg-zinc-800 text-zinc-900 dark:text-zinc-100 border border-zinc-200 dark:border-zinc-700'
                      }`}
                    >
                      {msg.text}
                      {!isTrainer && msg.isError && msg.retryPrompt && (
                        <div className="mt-2 pt-2 border-t border-amber-200/70 dark:border-amber-800/60">
                          <button
                            type="button"
                            disabled={isCoachLoading}
                            onClick={() => void handleSendCoachMessage(msg.retryPrompt)}
                            className="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg text-[11px] font-semibold bg-amber-600 hover:bg-amber-700 text-white disabled:opacity-50 whitespace-nowrap shrink-0"
                          >
                            <RefreshCw className="w-3 h-3" />
                            Reintentar ahora
                          </button>
                        </div>
                      )}
                    </div>

                    {!isTrainer && Array.isArray(msg.proposals) && msg.proposals.length > 0 && (
                      <div className="mt-2 w-full max-w-[94%] space-y-2">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-[11px] font-bold text-violet-700 dark:text-violet-300">
                            Propuestas de entrenamiento ({msg.proposals.length})
                          </span>
                          {pendingProposals.length > 1 && (
                            <button
                              type="button"
                              onClick={() => handleApplyProposals(msg.id, pendingProposals)}
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-semibold bg-emerald-600 hover:bg-emerald-700 text-white whitespace-nowrap shrink-0"
                            >
                              <Check className="w-3 h-3" />
                              Aplicar todo ({pendingProposals.length})
                            </button>
                          )}
                        </div>

                        {msg.proposals.map((prop) => {
                          const isApplied = appliedSet.has(prop.id);
                          const meta = PROPOSAL_TYPE_META[prop.type] || PROPOSAL_TYPE_META.add_knowledge;
                          return (
                            <div
                              key={prop.id}
                              className="p-3 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 flex flex-col sm:flex-row sm:items-start justify-between gap-3"
                            >
                              <div className="space-y-1 min-w-0 flex-1">
                                <div className="flex flex-wrap items-center gap-1.5">
                                  <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${meta.badgeClass}`}>
                                    {meta.label}
                                  </span>
                                  <span className="text-xs font-bold text-zinc-900 dark:text-white">
                                    {prop.summary}
                                  </span>
                                </div>

                                {prop.type === 'add_guardrail' && prop.guardrailText && (
                                  <p className="text-[11px] text-zinc-600 dark:text-zinc-300">{prop.guardrailText}</p>
                                )}
                                {prop.type === 'add_knowledge' && (
                                  <div className="text-[11px] text-zinc-600 dark:text-zinc-300 space-y-0.5">
                                    {prop.knowledgeTitle && <p className="font-semibold">{prop.knowledgeTitle}</p>}
                                    {prop.knowledgeContent && <p>{prop.knowledgeContent}</p>}
                                  </div>
                                )}
                                {prop.type === 'add_example' && (
                                  <div className="text-[11px] space-y-0.5 bg-zinc-50 dark:bg-zinc-800/70 p-2 rounded-lg">
                                    <p className="text-zinc-500 dark:text-zinc-400">
                                      <strong>Cliente:</strong> {prop.userMessage}
                                    </p>
                                    <p className="text-zinc-800 dark:text-zinc-200">
                                      <strong>Bot ideal:</strong> {prop.idealReply}
                                    </p>
                                  </div>
                                )}
                                {prop.type === 'update_custom_instructions' && prop.instructionsAppend && (
                                  <p className="text-[11px] text-zinc-600 dark:text-zinc-300">{prop.instructionsAppend}</p>
                                )}
                                {prop.type === 'update_tone' && prop.tone && (
                                  <p className="text-[11px] text-zinc-600 dark:text-zinc-300">
                                    Cambiar tono del bot a: <strong>{prop.tone}</strong>
                                  </p>
                                )}
                              </div>

                              <div className="shrink-0">
                                {isApplied ? (
                                  <span className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-[11px] font-semibold bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 whitespace-nowrap shrink-0">
                                    <CheckCircle2 className="w-3.5 h-3.5" />
                                    Aplicado
                                  </span>
                                ) : (
                                  <button
                                    type="button"
                                    onClick={() => handleApplyProposals(msg.id, [prop])}
                                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg text-[11px] font-semibold bg-violet-600 hover:bg-violet-700 text-white whitespace-nowrap shrink-0"
                                  >
                                    <Plus className="w-3.5 h-3.5" />
                                    Aplicar al Bot
                                  </button>
                                )}
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                );
              })}

              {isCoachLoading && (
                <div className="flex items-center gap-2 text-xs text-violet-600 dark:text-violet-400">
                  <Sparkles className="w-3.5 h-3.5 animate-pulse" />
                  Analizando tu catálogo, Bandeja y preparando reglas de entrenamiento...
                </div>
              )}
            </div>

            {/* Compositor M3 integrado en el mismo Chat: Definir acción + Caja de texto + Enviar */}
            <form
              onSubmit={(e) => {
                e.preventDefault();
                void handleSendCoachMessage();
              }}
              className="p-4 border-t border-zinc-200/80 dark:border-zinc-800 bg-white dark:bg-zinc-900 space-y-2.5"
            >
              <div className="space-y-1.5">
                <span className="block text-[10px] font-bold uppercase tracking-wider text-zinc-400">
                  Definir acción de WhatsApp (clic para agregar al chat)
                </span>
                <div className="flex flex-wrap gap-1.5">
                  {COACH_INTERACTIVE_ACTIONS.map((act) => {
                    const ActionIcon =
                      act.icon === 'cta_carta'
                        ? ExternalLink
                        : act.icon === 'order_btn'
                          ? ShoppingBag
                          : act.icon === 'menu_btns'
                            ? ListChecks
                            : act.icon === 'gps'
                              ? MapPin
                              : UserCheck;
                    return (
                      <button
                        key={act.id}
                        type="button"
                        disabled={isCoachLoading}
                        onClick={() => {
                          const current = coachInput.trim();
                          const nextText = current
                            ? `${current.replace(/[:.\s]+$/, '')}: ${act.appendSnippet}`
                            : act.standalonePrompt;
                          prefillCoachInput(nextText);
                        }}
                        className={`inline-flex items-center gap-1 h-7 px-2.5 rounded-full text-[11px] font-semibold border transition-all active:scale-[0.97] whitespace-nowrap shrink-0 disabled:opacity-50 ${act.badgeClass}`}
                      >
                        <ActionIcon className="w-3 h-3 shrink-0" />
                        <span>{act.label}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="flex items-end gap-2.5 p-2 rounded-3xl border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-800/70 focus-within:ring-2 focus-within:ring-violet-500/30 focus-within:border-violet-400 transition-all">
                <textarea
                  ref={coachInputRef}
                  rows={2}
                  value={coachInput}
                  onChange={(e) => setCoachInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && !e.shiftKey) {
                      e.preventDefault();
                      void handleSendCoachMessage();
                    }
                  }}
                  placeholder="Escribe qué debe responder tu agente... (Enter para enviar)"
                  className="flex-1 bg-transparent px-3 py-1.5 text-xs text-zinc-900 dark:text-zinc-100 leading-relaxed resize-none focus:outline-none min-h-[44px] max-h-[140px]"
                />
                <button
                  type="submit"
                  disabled={isCoachLoading || !coachInput.trim()}
                  className="inline-flex items-center gap-1.5 h-10 px-4 rounded-full text-xs font-semibold text-white disabled:opacity-45 whitespace-nowrap shrink-0 shadow-sm active:scale-[0.97] transition-all"
                  style={{ backgroundColor: customization.primaryColor }}
                >
                  <Send className="w-3.5 h-3.5" />
                  Entrenar
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* TAB 1: COMPORTAMIENTO, ANTI-ALUCINACIÓN Y GUARDRAILS */}
      {activeSubTab === 'behavior' && (
        <div className="space-y-4">
          <div className="saas-card p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-bold text-zinc-900 dark:text-white flex items-center gap-1.5">
                  <ShieldCheck className="w-4 h-4 text-emerald-500" />
                  Control Anti-Alucinaciones y Personalidad
                </h3>
                <p className="text-xs text-zinc-500">
                  Define el rol de tu asistente y las reglas estrictas para que jamás invente precios ni datos.
                </p>
              </div>
              <label className="inline-flex items-center gap-2 px-3 py-1.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 text-xs font-bold text-emerald-700 dark:text-emerald-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={ai.strictAntiHallucination !== false}
                  onChange={(e) => updateAi({ strictAntiHallucination: e.target.checked })}
                  className="accent-emerald-600"
                />
                Modo Estricto Anti-Alucinación (Temp. 0.18)
              </label>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-3.5">
              <div>
                <label className="block text-xs font-semibold text-zinc-600 dark:text-zinc-300 mb-1.5">
                  Nombre del asistente
                </label>
                <input
                  type="text"
                  value={ai.botPersonaName}
                  onChange={(e) => updateAi({ botPersonaName: e.target.value })}
                  className="w-full h-10 px-3.5 rounded-2xl border border-zinc-200 dark:border-zinc-700 bg-zinc-50/70 dark:bg-zinc-900 text-xs text-zinc-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-violet-500/25 focus:border-violet-400 transition-all"
                />
                <div className="flex flex-wrap gap-1 mt-1.5">
                  {['Sofía', 'Asistente Virtual', 'Atención Express'].map((preset) => (
                    <button
                      key={preset}
                      type="button"
                      onClick={() => updateAi({ botPersonaName: preset })}
                      className="text-[10px] font-medium px-2 py-0.5 rounded-full bg-zinc-100 dark:bg-zinc-800 text-zinc-600 dark:text-zinc-300 hover:bg-violet-500/12 hover:text-violet-700 dark:hover:text-violet-300 transition-colors"
                    >
                      {preset}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-zinc-600 dark:text-zinc-300 mb-1.5">
                  Tono de voz
                </label>
                <div className="relative">
                  <select
                    value={ai.tone}
                    onChange={(e) => updateAi({ tone: e.target.value as WhatsAppAiTone })}
                    className="w-full h-10 pl-3.5 pr-9 rounded-2xl border border-zinc-200 dark:border-zinc-700 bg-zinc-50/70 dark:bg-zinc-900 text-xs font-medium text-zinc-900 dark:text-white appearance-none focus:outline-none focus:ring-2 focus:ring-violet-500/25 focus:border-violet-400 transition-all cursor-pointer"
                  >
                    <option value="cercano" className="bg-white dark:bg-zinc-900 text-zinc-900 dark:text-white">Cercano y natural (recomendado)</option>
                    <option value="profesional" className="bg-white dark:bg-zinc-900 text-zinc-900 dark:text-white">Profesional y ejecutivo</option>
                    <option value="juvenil" className="bg-white dark:bg-zinc-900 text-zinc-900 dark:text-white">Juvenil y dinámico</option>
                  </select>
                  <ChevronDown className="w-4 h-4 text-zinc-400 pointer-events-none absolute right-3 top-1/2 -translate-y-1/2" />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-zinc-600 dark:text-zinc-300 mb-1.5">
                  Si la IA NO sabe una respuesta:
                </label>
                <div className="relative">
                  <select
                    value={ai.unknownFallbackPolicy || 'handoff_human'}
                    onChange={(e) =>
                      updateAi({ unknownFallbackPolicy: e.target.value as WhatsAppAiUnknownPolicy })
                    }
                    className="w-full h-10 pl-3.5 pr-9 rounded-2xl border border-zinc-200 dark:border-zinc-700 bg-zinc-50/70 dark:bg-zinc-900 text-xs font-medium text-zinc-900 dark:text-white appearance-none focus:outline-none focus:ring-2 focus:ring-violet-500/25 focus:border-violet-400 transition-all cursor-pointer"
                  >
                    <option value="handoff_human" className="bg-white dark:bg-zinc-900 text-zinc-900 dark:text-white">Admitirlo y ofrecer asesor humano</option>
                    <option value="share_store_link" className="bg-white dark:bg-zinc-900 text-zinc-900 dark:text-white">Admitirlo y compartir Tienda Online</option>
                    <option value="ask_clarify" className="bg-white dark:bg-zinc-900 text-zinc-900 dark:text-white">Pedir aclaración breve sin adivinar</option>
                  </select>
                  <ChevronDown className="w-4 h-4 text-zinc-400 pointer-events-none absolute right-3 top-1/2 -translate-y-1/2" />
                </div>
              </div>
            </div>

            {/* Guardrails (Límites estrictos) */}
            <div className="space-y-2.5 pt-3 border-t border-zinc-100 dark:border-zinc-800">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-bold text-zinc-800 dark:text-zinc-100">
                  Guardrails / Límites Estrictos (Lo que la IA NUNCA debe hacer)
                </span>
                <button
                  type="button"
                  onClick={() => updateAi({ guardrails: RECOMMENDED_GUARDRAILS })}
                  className="text-[11px] font-bold px-3 py-1 rounded-full bg-violet-500/10 text-violet-700 dark:text-violet-300 hover:bg-violet-500/20 transition-colors"
                >
                  Cargar guardrails recomendados
                </button>
              </div>

              <div className="flex gap-2">
                <input
                  type="text"
                  value={newGuardrail}
                  onChange={(e) => setNewGuardrail(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      handleAddGuardrail();
                    }
                  }}
                  placeholder="Escribe una regla o elige un badge abajo..."
                  className="flex-1 h-10 px-4 rounded-full border border-zinc-200 dark:border-zinc-700 bg-zinc-50/70 dark:bg-zinc-900 text-xs text-zinc-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-violet-500/25 focus:border-violet-400 transition-all"
                />
                <button
                  type="button"
                  onClick={handleAddGuardrail}
                  className="h-10 px-4 rounded-full bg-violet-600 hover:bg-violet-700 text-white text-xs font-semibold whitespace-nowrap shrink-0 shadow-xs active:scale-[0.97] transition-all"
                >
                  + Regla
                </button>
              </div>

              <div className="flex flex-wrap gap-1.5">
                {[
                  'Nunca prometas entregas en menos de 20 minutos',
                  'No inventes precios ni promociones fuera del catálogo',
                  'Deriva reclamos o pedidos urgentes a un asesor',
                ].map((example) => (
                  <button
                    key={example}
                    type="button"
                    onClick={() => setNewGuardrail(example)}
                    className="text-[11px] font-medium px-2.5 py-1 rounded-full border border-zinc-200/80 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-800/70 text-zinc-600 dark:text-zinc-300 hover:border-violet-400 hover:text-violet-700 dark:hover:text-violet-300 transition-colors"
                  >
                    {example}
                  </button>
                ))}
              </div>

              <div className="space-y-1.5">
                {guardrails.map((rule, idx) => (
                  <div
                    key={idx}
                    className="flex items-start justify-between gap-2 p-2.5 rounded-xl bg-zinc-50 dark:bg-zinc-900/70 border border-zinc-200/80 dark:border-zinc-800 text-xs text-zinc-700 dark:text-zinc-200"
                  >
                    <span className="leading-relaxed">
                      <strong className="text-rose-500 mr-1.5">✕</strong>
                      {rule}
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        updateAi({ guardrails: guardrails.filter((_, i) => i !== idx) })
                      }
                      className="text-zinc-400 hover:text-rose-500 shrink-0 p-0.5"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            </div>

            {/* Interruptor rápido Modo Cero Charla / Solo Botón /carta */}
            <div
              className={`p-3 rounded-xl border flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
                config.orderMode === 'carta_only'
                  ? 'border-amber-500/40 bg-amber-500/10'
                  : 'border-zinc-200 dark:border-zinc-800 bg-zinc-50/70 dark:bg-zinc-900/50'
              }`}
            >
              <div className="space-y-0.5 min-w-0">
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="text-xs font-bold text-zinc-900 dark:text-white">
                    Modo &quot;Cero Charla / Solo Botón /carta&quot;
                  </span>
                  <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-amber-500/15 text-amber-700 dark:text-amber-300">
                    {config.orderMode === 'carta_only' ? 'ACTIVO · Costo $0 en pedidos' : 'Desactivado'}
                  </span>
                </div>
                <p className="text-[11px] text-zinc-600 dark:text-zinc-400">
                  {config.orderMode === 'carta_only'
                    ? 'Los pedidos, precios, audios y textos largos se interceptan sin usar Gemini y envían siempre el botón nativo a /carta.'
                    : 'Actívalo para que el bot no tome pedidos por texto y derive toda intención de compra al botón /carta.'}
                </p>
              </div>
              <button
                type="button"
                onClick={() =>
                  onUpdateConfig((prev) => ({
                    ...prev,
                    orderMode: prev.orderMode === 'carta_only' ? 'conversational' : 'carta_only',
                  }))
                }
                className={`px-3 py-1.5 rounded-lg text-xs font-bold whitespace-nowrap shrink-0 transition-colors ${
                  config.orderMode === 'carta_only'
                    ? 'bg-amber-600 hover:bg-amber-700 text-white'
                    : 'bg-zinc-900 dark:bg-white text-white dark:text-zinc-900 hover:opacity-90'
                }`}
              >
                {config.orderMode === 'carta_only' ? 'Desactivar Solo /carta' : 'Activar Solo /carta'}
              </button>
            </div>

            {/* Ahorro de Mensajes Meta & Números Excluidos del Bot */}
            <div className="p-4 rounded-xl border border-emerald-500/30 bg-emerald-500/5 space-y-4">
              <div className="flex items-start justify-between gap-3 flex-wrap">
                <div className="space-y-0.5">
                  <div className="flex items-center gap-2">
                    <PhoneOff className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                    <span className="text-xs font-bold text-zinc-900 dark:text-white">
                      Ahorro de Mensajes Meta &amp; Números Excluidos
                    </span>
                  </div>
                  <p className="text-[11px] text-zinc-600 dark:text-zinc-400">
                    Evita que el bot responda a números internos del equipo y controla la agrupación de ráfagas para reducir cobros de WhatsApp API.
                  </p>
                </div>
              </div>

              {/* Presets de Debounce y Cooldown CTA */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                <div className="p-3 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-950/60 space-y-2">
                  <label className="text-[11px] font-bold text-zinc-700 dark:text-zinc-200 flex items-center gap-1.5">
                    <Clock className="w-3.5 h-3.5 text-emerald-500" />
                    Agrupación de ráfagas (Debounce)
                  </label>
                  <div className="grid grid-cols-3 gap-1.5">
                    {[
                      { ms: 2800, label: '2.8s · Rápido' },
                      { ms: 5000, label: '5s · Ideal' },
                      { ms: 8000, label: '8s · Ahorro' },
                    ].map((opt) => {
                      const currentMs = typeof ai.debounceMs === 'number' ? ai.debounceMs : 4500;
                      const isActive = Math.abs(currentMs - opt.ms) <= 500;
                      return (
                        <button
                          key={opt.ms}
                          type="button"
                          onClick={() => updateAi({ debounceMs: opt.ms })}
                          className={`px-2 py-1.5 rounded-lg text-[11px] font-semibold border transition-colors whitespace-nowrap ${
                            isActive
                              ? 'border-emerald-500 bg-emerald-600 text-white'
                              : 'border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-900 text-zinc-700 dark:text-zinc-300 hover:border-emerald-400'
                          }`}
                        >
                          {opt.label}
                        </button>
                      );
                    })}
                  </div>
                  <p className="text-[10px] text-zinc-500">
                    Espera unos segundos antes de responder para unir mensajes seguidos del cliente en 1 sola respuesta.
                  </p>
                </div>

                <div className="p-3 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-950/60 space-y-2">
                  <label className="text-[11px] font-bold text-zinc-700 dark:text-zinc-200 flex items-center gap-1.5">
                    <ShieldCheck className="w-3.5 h-3.5 text-emerald-500" />
                    Cooldown anti-duplicado botón /carta
                  </label>
                  <div className="grid grid-cols-3 gap-1.5">
                    {[
                      { sec: 60, label: '1 min' },
                      { sec: 180, label: '3 min · Ideal' },
                      { sec: 300, label: '5 min' },
                    ].map((opt) => {
                      const currentSec = typeof ai.ctaCooldownSeconds === 'number' ? ai.ctaCooldownSeconds : 180;
                      const isActive = currentSec === opt.sec;
                      return (
                        <button
                          key={opt.sec}
                          type="button"
                          onClick={() => updateAi({ ctaCooldownSeconds: opt.sec })}
                          className={`px-2 py-1.5 rounded-lg text-[11px] font-semibold border transition-colors whitespace-nowrap ${
                            isActive
                              ? 'border-emerald-500 bg-emerald-600 text-white'
                              : 'border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-900 text-zinc-700 dark:text-zinc-300 hover:border-emerald-400'
                          }`}
                        >
                          {opt.label}
                        </button>
                      );
                    })}
                  </div>
                  <p className="text-[10px] text-zinc-500">
                    Impide reenviar el mismo botón /carta dos veces seguidas en el mismo chat.
                  </p>
                </div>
              </div>

              {/* Lista de números excluidos */}
              <div className="space-y-2">
                <label className="text-[11px] font-bold text-zinc-700 dark:text-zinc-200 block">
                  Números excluidos del bot (Equipo, Repartidores, Coordinación)
                </label>
                <div className="flex flex-col sm:flex-row gap-2">
                  <input
                    type="text"
                    value={newExcludedPhone}
                    onChange={(e) => setNewExcludedPhone(e.target.value)}
                    placeholder="Ej. 987654321 o +51 987654321"
                    className="flex-1 px-3 py-1.5 text-xs rounded-lg border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-950 text-zinc-900 dark:text-white"
                  />
                  <input
                    type="text"
                    value={newExcludedLabel}
                    onChange={(e) => setNewExcludedLabel(e.target.value)}
                    placeholder="Etiqueta (ej. Cocina, Delivery 1)"
                    className="sm:w-48 px-3 py-1.5 text-xs rounded-lg border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-950 text-zinc-900 dark:text-white"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      const digits = newExcludedPhone.replace(/\D+/g, '');
                      if (digits.length < 7) {
                        dispatchToast(
                          'Número inválido',
                          'Ingresa al menos 7 dígitos (ej. 987654321 o 51987654321).',
                          'warning'
                        );
                        return;
                      }
                      const existing: WhatsAppExcludedPhone[] = Array.isArray(config.excludedPhones)
                        ? config.excludedPhones
                        : [];
                      const normNew = digits.length >= 9 ? digits.slice(-9) : digits;
                      const alreadyExists = existing.some((item) => {
                        const d = String(item.phone || '').replace(/\D+/g, '');
                        return d === digits || (d.length >= 9 && d.slice(-9) === normNew);
                      });
                      if (alreadyExists) {
                        dispatchToast(
                          'Número ya registrado',
                          'Ese número ya está en la lista de excluidos del bot.',
                          'info'
                        );
                        return;
                      }
                      const nextItem: WhatsAppExcludedPhone = {
                        id: `excl_${Date.now()}`,
                        phone: digits,
                        label: newExcludedLabel.trim() || undefined,
                        createdAt: new Date().toISOString(),
                      };
                      onUpdateConfig((prev) => ({
                        ...prev,
                        excludedPhones: [...(Array.isArray(prev.excludedPhones) ? prev.excludedPhones : []), nextItem],
                      }));
                      setNewExcludedPhone('');
                      setNewExcludedLabel('');
                      dispatchToast(
                        'Número excluido guardado',
                        'Se guardó en la base de datos y se sincronizó automáticamente con el servidor del bot.',
                        'success'
                      );
                    }}
                    className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold inline-flex items-center justify-center gap-1.5 whitespace-nowrap shrink-0"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    Excluir número
                  </button>
                </div>

                {Array.isArray(config.excludedPhones) && config.excludedPhones.length > 0 ? (
                  <div className="flex flex-wrap gap-2 pt-1">
                    {config.excludedPhones.map((item) => (
                      <div
                        key={item.id}
                        className="inline-flex items-center gap-2 px-2.5 py-1 rounded-lg border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-xs"
                      >
                        <span className="font-mono font-semibold text-zinc-800 dark:text-zinc-100">
                          {item.phone}
                        </span>
                        {item.label && (
                          <span className="text-[11px] text-zinc-500 dark:text-zinc-400">
                            · {item.label}
                          </span>
                        )}
                        <button
                          type="button"
                          onClick={() =>
                            onUpdateConfig((prev) => ({
                              ...prev,
                              excludedPhones: (prev.excludedPhones || []).filter((x) => x.id !== item.id),
                            }))
                          }
                          className="text-zinc-400 hover:text-rose-500 transition-colors"
                          title="Quitar de excluidos"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    ))}
                  </div>
                ) : (
                  <p className="text-[11px] text-zinc-500 italic">
                    Aún no hay números excluidos. Agrega los números de tu equipo para que el bot nunca les responda.
                  </p>
                )}
              </div>
            </div>

            {/* Permisos / Herramientas ERP */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5 pt-2 border-t border-zinc-100 dark:border-zinc-800">
              {[
                { key: 'fallbackWhenNoFlowMatch' as const, label: 'Responder mensajes libres (Fallback IA)', icon: BrainCircuit },
                { key: 'allowOrderCreation' as const, label: 'Tomar pedidos y crear comandas ERP', icon: ShoppingBag },
                { key: 'allowOrderTracking' as const, label: 'Consultar estado KDS en vivo', icon: Search },
                { key: 'enableVoiceNotes' as const, label: 'Escuchar notas de voz (audio)', icon: Mic },
                { key: 'enablePaymentVoucherVision' as const, label: 'Leer comprobantes Yape/Plin', icon: Receipt },
                { key: 'autoHandoffOnComplaint' as const, label: 'Derivar reclamos a humano', icon: ShieldAlert },
              ].map((perm) => {
                const PIcon = perm.icon;
                return (
                  <label
                    key={perm.key}
                    className="flex items-center gap-2.5 p-2.5 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-950/60 cursor-pointer text-xs font-semibold text-zinc-700 dark:text-zinc-200"
                  >
                    <input
                      type="checkbox"
                      checked={Boolean(ai[perm.key])}
                      onChange={(e) => updateAi({ [perm.key]: e.target.checked })}
                      className="accent-violet-600"
                    />
                    <PIcon className="w-3.5 h-3.5 text-violet-500 shrink-0" />
                    <span className="truncate">{perm.label}</span>
                  </label>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: METAS (AI GOALS) + EJEMPLOS DE CONVERSACIÓN NATURAL (FEW-SHOT) */}
      {activeSubTab === 'goals' && (
        <div className="space-y-4">
          <div className="saas-card p-5 space-y-3">
            <div>
              <h3 className="text-sm font-bold text-zinc-900 dark:text-white flex items-center gap-1.5">
                <Target className="w-4 h-4 text-violet-500" />
                Metas Priorizadas de la IA (AI Goals)
              </h3>
              <p className="text-xs text-zinc-500">
                Después de responder una consulta, la IA guiará naturalmente al cliente hacia estas metas de negocio.
              </p>
            </div>
            <div className="space-y-2">
              {aiGoals.map((goal) => (
                <div
                  key={goal.id}
                  className="p-3 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50/50 dark:bg-zinc-900/50 space-y-2"
                >
                  <div className="flex items-center justify-between gap-2">
                    <label className="inline-flex items-center gap-2 text-xs font-bold text-zinc-900 dark:text-white cursor-pointer">
                      <input
                        type="checkbox"
                        checked={goal.enabled}
                        onChange={(e) =>
                          updateAi({
                            aiGoals: aiGoals.map((g) =>
                              g.id === goal.id ? { ...g, enabled: e.target.checked } : g
                            ),
                          })
                        }
                        className="accent-violet-600"
                      />
                      {goal.label}
                    </label>
                  </div>
                  <input
                    type="text"
                    value={goal.instruction}
                    onChange={(e) =>
                      updateAi({
                        aiGoals: aiGoals.map((g) =>
                          g.id === goal.id ? { ...g, instruction: e.target.value } : g
                        ),
                      })
                    }
                    className="w-full px-3 py-1.5 rounded-lg border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-950 text-xs"
                  />
                </div>
              ))}
            </div>
          </div>

          {/* Ejemplos Few-Shot para tono humano */}
          <div className="saas-card p-5 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-bold text-zinc-900 dark:text-white flex items-center gap-1.5">
                  <MessageSquareQuote className="w-4 h-4 text-emerald-500" />
                  Ejemplos de Conversación Natural (Entrenamiento por Ejemplos)
                </h3>
                <p className="text-xs text-zinc-500">
                  Muéstrale 2 a 5 ejemplos reales de cómo hablas con tus clientes para que suene 100% natural.
                </p>
              </div>
              <div className="flex items-center gap-2">
                {trainingExamples.length === 0 && (
                  <button
                    type="button"
                    onClick={() => updateAi({ trainingExamples: RECOMMENDED_EXAMPLES })}
                    className="px-3 py-1.5 rounded-lg border border-emerald-300 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/40 text-xs font-bold text-emerald-700 dark:text-emerald-300"
                  >
                    Cargar ejemplos recomendados
                  </button>
                )}
                <button
                  type="button"
                  onClick={handleAddExample}
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-violet-600 text-white text-xs font-bold whitespace-nowrap shrink-0"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Ejemplo
                </button>
              </div>
            </div>

            {trainingExamples.length === 0 ? (
              <p className="text-xs text-zinc-400 text-center py-6 border border-dashed border-zinc-200 dark:border-zinc-800 rounded-xl">
                Aún no tienes ejemplos. Haz clic en <strong>Cargar ejemplos recomendados</strong> para entrenar el estilo en 1 clic.
              </p>
            ) : (
              <div className="space-y-2.5">
                {trainingExamples.map((ex, idx) => (
                  <div
                    key={ex.id}
                    className="p-3 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50/50 dark:bg-zinc-900/50 space-y-2"
                  >
                    <div className="flex items-center justify-between">
                      <span className="text-[11px] font-bold text-zinc-500">Ejemplo #{idx + 1}</span>
                      <button
                        type="button"
                        onClick={() =>
                          updateAi({
                            trainingExamples: trainingExamples.filter((e) => e.id !== ex.id),
                          })
                        }
                        className="text-zinc-400 hover:text-rose-500"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                    <input
                      type="text"
                      value={ex.userMessage}
                      onChange={(e) =>
                        updateAi({
                          trainingExamples: trainingExamples.map((item) =>
                            item.id === ex.id ? { ...item, userMessage: e.target.value } : item
                          ),
                        })
                      }
                      placeholder='Si el cliente dice: "Hola, cuánto cuesta el delivery?"'
                      className="w-full px-3 py-1.5 rounded-lg border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-950 text-xs"
                    />
                    <textarea
                      rows={2}
                      value={ex.idealReply}
                      onChange={(e) =>
                        updateAi({
                          trainingExamples: trainingExamples.map((item) =>
                            item.id === ex.id ? { ...item, idealReply: e.target.value } : item
                          ),
                        })
                      }
                      placeholder="Respuesta ideal natural de tu marca..."
                      className="w-full px-3 py-1.5 rounded-lg border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-950 text-xs"
                    />
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 3: BASE DE CONOCIMIENTO (FUENTE ÚNICA DE VERDAD) */}
      {activeSubTab === 'knowledge' && (
        <div className="saas-card p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-bold text-zinc-900 dark:text-white flex items-center gap-1.5">
                <BookOpen className="w-4 h-4 text-violet-500" />
                Base de Conocimiento del Negocio (Fuente Única de Verdad)
              </h3>
              <p className="text-xs text-zinc-500">
                Horarios, pagos, promociones, alérgenos y políticas. Mientras más clara esté, cero improvisación.
              </p>
            </div>
            <button
              type="button"
              onClick={handleAddKnowledge}
              className="inline-flex items-center gap-1.5 h-10 px-4 rounded-full text-xs font-semibold text-white whitespace-nowrap shrink-0 shadow-xs active:scale-[0.97] transition-all"
              style={{ backgroundColor: customization.primaryColor }}
            >
              <Plus className="w-3.5 h-3.5" />
              Nueva Ficha
            </button>
          </div>

          <div className="space-y-3">
            {ai.knowledgeBase.map((entry) => (
              <div
                key={entry.id}
                className="p-4 rounded-2xl border border-zinc-200/80 dark:border-zinc-800 bg-zinc-50/60 dark:bg-zinc-900/50 space-y-2.5"
              >
                <div className="flex flex-wrap items-center gap-2">
                  <input
                    type="checkbox"
                    checked={entry.enabled}
                    onChange={(e) =>
                      updateAi({
                        knowledgeBase: ai.knowledgeBase.map((k) =>
                          k.id === entry.id ? { ...k, enabled: e.target.checked } : k
                        ),
                      })
                    }
                    className="w-4 h-4 accent-violet-600"
                  />
                  <div className="relative">
                    <select
                      value={entry.category}
                      onChange={(e) =>
                        updateAi({
                          knowledgeBase: ai.knowledgeBase.map((k) =>
                            k.id === entry.id
                              ? { ...k, category: e.target.value as WhatsAppKnowledgeCategory }
                              : k
                          ),
                        })
                      }
                      className="h-9 pl-3 pr-8 rounded-full border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-950 text-xs font-semibold text-zinc-900 dark:text-white appearance-none focus:outline-none focus:ring-2 focus:ring-violet-500/25 cursor-pointer"
                    >
                      {Object.entries(CATEGORY_LABELS).map(([k, lbl]) => (
                        <option key={k} value={k} className="bg-white dark:bg-zinc-900 text-zinc-900 dark:text-white">
                          {lbl}
                        </option>
                      ))}
                    </select>
                    <ChevronDown className="w-3.5 h-3.5 text-zinc-400 pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2" />
                  </div>
                  <input
                    type="text"
                    value={entry.title}
                    onChange={(e) =>
                      updateAi({
                        knowledgeBase: ai.knowledgeBase.map((k) =>
                          k.id === entry.id ? { ...k, title: e.target.value } : k
                        ),
                      })
                    }
                    placeholder="Título de la ficha"
                    className="flex-1 min-w-[160px] h-9 px-3.5 rounded-2xl border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-950 text-xs font-bold text-zinc-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-violet-500/25"
                  />
                  <button
                    type="button"
                    onClick={() =>
                      updateAi({
                        knowledgeBase: ai.knowledgeBase.filter((k) => k.id !== entry.id),
                      })
                    }
                    className="w-8 h-8 rounded-full inline-flex items-center justify-center text-zinc-400 hover:text-rose-500 hover:bg-rose-500/10 transition-colors"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
                <textarea
                  rows={2}
                  value={entry.content}
                  onChange={(e) =>
                    updateAi({
                      knowledgeBase: ai.knowledgeBase.map((k) =>
                        k.id === entry.id ? { ...k, content: e.target.value } : k
                      ),
                    })
                  }
                  placeholder="Escribe el detalle exacto y verificado que la IA debe responder..."
                  className="w-full px-3.5 py-2.5 rounded-2xl border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-950 text-xs text-zinc-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-violet-500/25"
                />
              </div>
            ))}
          </div>

          <div className="pt-3 border-t border-zinc-100 dark:border-zinc-800 space-y-2">
            <label className="block text-xs font-bold text-zinc-700 dark:text-zinc-200">
              Instrucciones adicionales del dueño (opcional)
            </label>
            <textarea
              rows={3}
              value={ai.customInstructions}
              onChange={(e) => updateAi({ customInstructions: e.target.value })}
              className="w-full px-3.5 py-2.5 rounded-2xl border border-zinc-200 dark:border-zinc-700 bg-zinc-50/70 dark:bg-zinc-900 text-xs text-zinc-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-violet-500/25"
            />
            <div className="flex flex-wrap gap-1.5">
              {[
                'Si piden factura electrónica, pídeles RUC y razón social antes de cerrar el pedido.',
                'Antes de confirmar delivery, valida referencia exacta y método de pago.',
              ].map((tip) => (
                <button
                  key={tip}
                  type="button"
                  onClick={() =>
                    updateAi({
                      customInstructions: ai.customInstructions?.trim()
                        ? `${ai.customInstructions.trim()}\n${tip}`
                        : tip,
                    })
                  }
                  className="text-[11px] font-medium px-2.5 py-1 rounded-full border border-zinc-200/80 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-800/70 text-zinc-600 dark:text-zinc-300 hover:border-violet-400 hover:text-violet-700 dark:hover:text-violet-300 transition-colors"
                >
                  + {tip}
                </button>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
