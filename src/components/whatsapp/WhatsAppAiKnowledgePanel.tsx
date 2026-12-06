import React, { useState } from 'react';
import {
  AlertTriangle,
  BookOpen,
  BrainCircuit,
  CheckCircle2,
  MessageSquareQuote,
  Mic,
  Plus,
  Receipt,
  Search,
  ShieldAlert,
  ShieldCheck,
  ShoppingBag,
  Sparkles,
  Target,
  Trash2,
} from 'lucide-react';
import { useSettings } from '../../context/SettingsContext';
import { useOrderCatalog } from '../../context/OrderCatalogContext';
import {
  WhatsAppAiAgentConfig,
  WhatsAppAiGoal,
  WhatsAppAiTone,
  WhatsAppAiTrainingExample,
  WhatsAppAiUnknownPolicy,
  WhatsAppKnowledgeCategory,
  WhatsAppKnowledgeEntry,
  WhatsAppModuleConfig,
} from '../../types/whatsapp';
import { createDefaultAiAgentConfig } from '../../utils/whatsappService';

interface WhatsAppAiKnowledgePanelProps {
  config: WhatsAppModuleConfig;
  onUpdateConfig: (updater: (prev: WhatsAppModuleConfig) => WhatsAppModuleConfig) => void;
  onOpenSimulator: () => void;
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

export const WhatsAppAiKnowledgePanel: React.FC<WhatsAppAiKnowledgePanelProps> = ({
  config,
  onUpdateConfig,
  onOpenSimulator,
}) => {
  const { geminiConfig, customization } = useSettings();
  const { products } = useOrderCatalog();

  const [activeSubTab, setActiveSubTab] = useState<'behavior' | 'goals' | 'knowledge'>('behavior');
  const [newGuardrail, setNewGuardrail] = useState('');

  const ai: WhatsAppAiAgentConfig = config.aiAgent || createDefaultAiAgentConfig();
  const hasGeminiKey = Boolean(geminiConfig?.apiKey && geminiConfig.apiKey.trim().length > 10);
  const availableCount = products.filter((p) => p.isAvailable !== false).length;

  const guardrails = ai.guardrails ?? RECOMMENDED_GUARDRAILS;
  const aiGoals = ai.aiGoals && ai.aiGoals.length > 0 ? ai.aiGoals : DEFAULT_AI_GOALS;
  const trainingExamples = ai.trainingExamples ?? [];

  const updateAi = (patch: Partial<WhatsAppAiAgentConfig>) => {
    onUpdateConfig((prev) => ({
      ...prev,
      aiAgent: {
        ...(prev.aiAgent || createDefaultAiAgentConfig()),
        ...patch,
      },
    }));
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
      {/* Cabecera de estado IA + Simulador */}
      <div className="saas-card p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="flex items-start gap-3.5">
          <div className="w-10 h-10 rounded-xl flex items-center justify-center bg-violet-600 text-white shrink-0 shadow-sm">
            <BrainCircuit className="w-5 h-5" />
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-base font-bold text-zinc-900 dark:text-white">
                Entrenamiento IA Anti-Alucinaciones
              </h2>
              <span
                className={`inline-flex items-center gap-1 text-[11px] font-semibold px-2 py-0.5 rounded-full ${
                  hasGeminiKey
                    ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                    : 'bg-amber-500/15 text-amber-700 dark:text-amber-300'
                }`}
              >
                {hasGeminiKey ? (
                  <>
                    <CheckCircle2 className="w-3 h-3" />
                    {geminiConfig.defaultModel || 'gemini-2.5-flash'}
                  </>
                ) : (
                  <>
                    <AlertTriangle className="w-3 h-3" />
                    Falta API Key en Configuración → Google Gemini AI
                  </>
                )}
              </span>
              <span className="text-[11px] font-medium px-2 py-0.5 rounded-full bg-zinc-100 dark:bg-zinc-800 text-zinc-600 dark:text-zinc-300">
                {availableCount} productos reales conectados
              </span>
            </div>
            <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-1">
              Combina <strong>Guardrails estrictos</strong>, <strong>Metas priorizadas</strong>, <strong>Ejemplos naturales</strong> y <strong>Base de Conocimiento</strong> + herramientas en vivo del ERP para cero alucinaciones.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-3 shrink-0">
          <label className="inline-flex items-center gap-2 text-xs font-bold cursor-pointer">
            <input
              type="checkbox"
              checked={ai.enabled}
              onChange={(e) => updateAi({ enabled: e.target.checked })}
              className="w-4 h-4 accent-violet-600"
            />
            Agente IA Activo
          </label>
          <button
            type="button"
            onClick={onOpenSimulator}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold text-white shadow-xs whitespace-nowrap shrink-0"
            style={{ backgroundColor: customization.primaryColor }}
          >
            <Sparkles className="w-3.5 h-3.5" />
            Probar Agente IA
          </button>
        </div>
      </div>

      {/* Sub-pestañas estilo ManyChat AI */}
      <div className="inline-flex flex-wrap items-center gap-1 p-1 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900">
        {[
          { id: 'behavior', label: 'Comportamiento y Guardrails', icon: ShieldCheck },
          { id: 'goals', label: 'Metas y Ejemplos Naturales', icon: Target },
          { id: 'knowledge', label: `Base de Conocimiento (${ai.knowledgeBase.length})`, icon: BookOpen },
        ].map((tab) => {
          const TabIcon = tab.icon;
          const active = activeSubTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveSubTab(tab.id as typeof activeSubTab)}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-all whitespace-nowrap shrink-0 ${
                active
                  ? 'bg-violet-600 text-white shadow-xs'
                  : 'text-zinc-600 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800'
              }`}
            >
              <TabIcon className="w-3.5 h-3.5" />
              {tab.label}
            </button>
          );
        })}
      </div>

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

            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
              <div>
                <label className="block text-xs font-semibold text-zinc-600 dark:text-zinc-400 mb-1">
                  Nombre del asistente
                </label>
                <input
                  type="text"
                  value={ai.botPersonaName}
                  onChange={(e) => updateAi({ botPersonaName: e.target.value })}
                  placeholder="Ej: Sofía, Asistente Virtual"
                  className="w-full px-3 py-2 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-950 text-xs"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-zinc-600 dark:text-zinc-400 mb-1">
                  Tono de voz
                </label>
                <select
                  value={ai.tone}
                  onChange={(e) => updateAi({ tone: e.target.value as WhatsAppAiTone })}
                  className="w-full px-3 py-2 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-950 text-xs"
                >
                  <option value="cercano">Cercano y natural (recomendado)</option>
                  <option value="profesional">Profesional y ejecutivo</option>
                  <option value="juvenil">Juvenil y dinámico</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-zinc-600 dark:text-zinc-400 mb-1">
                  Si la IA NO sabe una respuesta:
                </label>
                <select
                  value={ai.unknownFallbackPolicy || 'handoff_human'}
                  onChange={(e) =>
                    updateAi({ unknownFallbackPolicy: e.target.value as WhatsAppAiUnknownPolicy })
                  }
                  className="w-full px-3 py-2 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-950 text-xs"
                >
                  <option value="handoff_human">Admitirlo y ofrecer asesor humano</option>
                  <option value="share_store_link">Admitirlo y compartir Tienda Online</option>
                  <option value="ask_clarify">Pedir aclaración breve sin adivinar</option>
                </select>
              </div>
            </div>

            {/* Guardrails (Límites estrictos) */}
            <div className="space-y-2.5 pt-2 border-t border-zinc-100 dark:border-zinc-800">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-bold text-zinc-800 dark:text-zinc-100">
                  Guardrails / Límites Estrictos (Lo que la IA NUNCA debe hacer)
                </span>
                <button
                  type="button"
                  onClick={() => updateAi({ guardrails: RECOMMENDED_GUARDRAILS })}
                  className="text-[11px] font-bold text-violet-600 hover:underline"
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
                  placeholder="Ej: Nunca prometas entregas en menos de 20 minutos..."
                  className="flex-1 px-3 py-2 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-950 text-xs"
                />
                <button
                  type="button"
                  onClick={handleAddGuardrail}
                  className="px-3.5 py-2 rounded-xl bg-violet-600 text-white text-xs font-bold whitespace-nowrap shrink-0"
                >
                  + Regla
                </button>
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
              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg text-xs font-bold text-white whitespace-nowrap shrink-0"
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
                className="p-3.5 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50/60 dark:bg-zinc-900/50 space-y-2.5"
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
                    className="accent-violet-600"
                  />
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
                    className="px-2.5 py-1 rounded-lg border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-950 text-xs font-semibold"
                  >
                    {Object.entries(CATEGORY_LABELS).map(([k, lbl]) => (
                      <option key={k} value={k}>
                        {lbl}
                      </option>
                    ))}
                  </select>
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
                    className="flex-1 min-w-[160px] px-2.5 py-1 rounded-lg border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-950 text-xs font-bold"
                  />
                  <button
                    type="button"
                    onClick={() =>
                      updateAi({
                        knowledgeBase: ai.knowledgeBase.filter((k) => k.id !== entry.id),
                      })
                    }
                    className="p-1.5 rounded-lg text-zinc-400 hover:text-rose-500"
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
                  className="w-full px-3 py-2 rounded-lg border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-950 text-xs"
                />
              </div>
            ))}
          </div>

          <div className="pt-2 border-t border-zinc-100 dark:border-zinc-800">
            <label className="block text-xs font-bold text-zinc-700 dark:text-zinc-200 mb-1">
              Instrucciones adicionales del dueño (opcional)
            </label>
            <textarea
              rows={3}
              value={ai.customInstructions}
              onChange={(e) => updateAi({ customInstructions: e.target.value })}
              placeholder="Ej: Si piden factura electrónica, pídeles RUC y razón social antes de cerrar el pedido."
              className="w-full px-3 py-2 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-950 text-xs"
            />
          </div>
        </div>
      )}
    </div>
  );
};
