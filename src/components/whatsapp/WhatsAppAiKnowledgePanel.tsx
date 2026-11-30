import React from 'react';
import {
  BookOpen,
  BrainCircuit,
  CheckCircle2,
  AlertTriangle,
  Mic,
  Plus,
  Receipt,
  Search,
  ShieldAlert,
  ShoppingBag,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { useSettings } from '../../context/SettingsContext';
import { useOrderCatalog } from '../../context/OrderCatalogContext';
import {
  WhatsAppAiAgentConfig,
  WhatsAppAiTone,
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

export const WhatsAppAiKnowledgePanel: React.FC<WhatsAppAiKnowledgePanelProps> = ({
  config,
  onUpdateConfig,
  onOpenSimulator,
}) => {
  const { geminiConfig, customization } = useSettings();
  const { products } = useOrderCatalog();

  const ai: WhatsAppAiAgentConfig = config.aiAgent || createDefaultAiAgentConfig();
  const hasGeminiKey = Boolean(geminiConfig?.apiKey && geminiConfig.apiKey.trim().length > 10);
  const availableCount = products.filter((p) => p.isAvailable !== false).length;

  const updateAi = (patch: Partial<WhatsAppAiAgentConfig>) => {
    onUpdateConfig((prev) => ({
      ...prev,
      aiAgent: {
        ...(prev.aiAgent || createDefaultAiAgentConfig()),
        ...patch,
      },
    }));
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

  const handleUpdateKnowledge = (id: string, patch: Partial<WhatsAppKnowledgeEntry>) => {
    updateAi({
      knowledgeBase: ai.knowledgeBase.map((item) =>
        item.id === id ? { ...item, ...patch } : item
      ),
    });
  };

  const handleDeleteKnowledge = (id: string) => {
    updateAi({
      knowledgeBase: ai.knowledgeBase.filter((item) => item.id !== id),
    });
  };

  return (
    <div className="space-y-5">
      {/* Estado del Motor IA + Acceso a Simulador */}
      <div className="saas-card p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="flex items-start gap-3.5">
          <div className="w-10 h-10 rounded-xl flex items-center justify-center bg-violet-600 text-white shrink-0 shadow-sm">
            <BrainCircuit className="w-5 h-5" />
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-base font-bold text-zinc-900 dark:text-white">
                Agente IA Autónomo (Google Gemini)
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
                {availableCount} productos disponibles en vivo
              </span>
            </div>
            <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-1">
              Responde de forma natural usando herramientas en tiempo real del ERP (catálogo, stock, seguimiento KDS y creación de pedidos) sin inventar datos.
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

      {/* Capacidades del Agente (Herramientas ERP) */}
      <div className="saas-card p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-bold text-zinc-900 dark:text-white">
              Herramientas ERP y Comportamiento
            </h3>
            <p className="text-xs text-zinc-500 dark:text-zinc-400">
              Activa o desactiva lo que el Agente IA tiene permiso de hacer de forma autónoma.
            </p>
          </div>

          <label className="inline-flex items-center gap-2 text-xs font-semibold cursor-pointer px-3 py-1.5 rounded-lg border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-800/60">
            <input
              type="checkbox"
              checked={ai.fallbackWhenNoFlowMatch}
              onChange={(e) => updateAi({ fallbackWhenNoFlowMatch: e.target.checked })}
              className="accent-violet-600"
            />
            Responder texto libre fuera de botones
          </label>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
          {(
            [
              {
                key: 'allowOrderCreation',
                icon: ShoppingBag,
                title: 'Tomar Pedidos en el Chat',
                desc: 'Arma el carrito con precios reales, pide confirmación y envía la comanda a Cocina KDS.',
              },
              {
                key: 'allowOrderTracking',
                icon: Search,
                title: 'Seguimiento en Vivo (KDS)',
                desc: 'Consulta el estado real de cualquier pedido en cocina, horno o delivery.',
              },
              {
                key: 'allowUpselling',
                icon: Sparkles,
                title: 'Upselling Natural',
                desc: 'Sugiere bebidas o entradas disponibles cuando el pedido no incluye complementos.',
              },
              {
                key: 'enableVoiceNotes',
                icon: Mic,
                title: 'Notas de Voz (Audio)',
                desc: 'Escucha audios de WhatsApp con Gemini multimodal y responde al pedido.',
              },
              {
                key: 'enablePaymentVoucherVision',
                icon: Receipt,
                title: 'Comprobantes Yape / Plin',
                desc: 'Lee capturas de pago con Gemini Vision para extraer monto y código de operación.',
              },
              {
                key: 'autoHandoffOnComplaint',
                icon: ShieldAlert,
                title: 'Derivación por Reclamos',
                desc: 'Pausa el bot y avisa a un asesor con un resumen si detecta molestia o queja.',
              },
            ] as const
          ).map((item) => {
            const Icon = item.icon;
            const checked = Boolean(ai[item.key]);
            return (
              <label
                key={item.key}
                className={`p-3.5 rounded-xl border cursor-pointer transition-all flex items-start gap-3 ${
                  checked
                    ? 'border-violet-500/50 bg-violet-500/5'
                    : 'border-zinc-200 dark:border-zinc-800 hover:border-zinc-300 dark:hover:border-zinc-700'
                }`}
              >
                <input
                  type="checkbox"
                  checked={checked}
                  onChange={(e) => updateAi({ [item.key]: e.target.checked })}
                  className="mt-0.5 accent-violet-600 shrink-0"
                />
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5 text-xs font-bold text-zinc-900 dark:text-white">
                    <Icon className="w-3.5 h-3.5 text-violet-500 shrink-0" />
                    {item.title}
                  </div>
                  <p className="text-[11px] text-zinc-500 dark:text-zinc-400 mt-1 leading-snug">
                    {item.desc}
                  </p>
                </div>
              </label>
            );
          })}
        </div>
      </div>

      {/* Personalidad e Instrucciones */}
      <div className="saas-card p-5 space-y-4">
        <h3 className="text-sm font-bold text-zinc-900 dark:text-white">
          Personalidad y Reglas del Asistente
        </h3>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-semibold text-zinc-600 dark:text-zinc-400 mb-1">
              Nombre del Asistente
            </label>
            <input
              type="text"
              value={ai.botPersonaName}
              onChange={(e) => updateAi({ botPersonaName: e.target.value })}
              placeholder="Ej. Sofía, asistente de Khalessi Pizza"
              className="w-full px-3 py-2 rounded-lg border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-950 text-sm"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-zinc-600 dark:text-zinc-400 mb-1">
              Tono de Conversación
            </label>
            <div className="grid grid-cols-3 gap-2">
              {(
                [
                  { id: 'cercano', label: 'Cercano' },
                  { id: 'profesional', label: 'Profesional' },
                  { id: 'juvenil', label: 'Juvenil' },
                ] as Array<{ id: WhatsAppAiTone; label: string }>
              ).map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => updateAi({ tone: t.id })}
                  className={`py-2 px-3 rounded-lg text-xs font-semibold border transition-all ${
                    ai.tone === t.id
                      ? 'border-violet-500 bg-violet-500/15 text-violet-700 dark:text-violet-300'
                      : 'border-zinc-200 dark:border-zinc-700 text-zinc-600 dark:text-zinc-400'
                  }`}
                >
                  {t.label}
                </button>
              ))}
            </div>
          </div>
        </div>

        <div>
          <label className="block text-xs font-semibold text-zinc-600 dark:text-zinc-400 mb-1">
            Instrucciones y Reglas Generales (Guardrails)
          </label>
          <textarea
            rows={3}
            value={ai.customInstructions}
            onChange={(e) => updateAi({ customInstructions: e.target.value })}
            placeholder="Ej: Nunca prometas entregas en menos de 30 minutos. Siempre ofrece pago con Yape o Plin..."
            className="w-full px-3 py-2 rounded-lg border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-950 text-xs leading-relaxed"
          />
        </div>
      </div>

      {/* Mini Base de Conocimiento */}
      <div className="saas-card p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <BookOpen className="w-4 h-4 text-violet-500" />
            <div>
              <h3 className="text-sm font-bold text-zinc-900 dark:text-white">
                Mini Base de Conocimiento ({ai.knowledgeBase.length})
              </h3>
              <p className="text-xs text-zinc-500 dark:text-zinc-400">
                Información complementaria que no está en el catálogo (políticas, promociones, alérgenos, eventos). Los productos y precios se leen siempre en vivo del ERP.
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={handleAddKnowledge}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold text-white whitespace-nowrap shrink-0"
            style={{ backgroundColor: customization.primaryColor }}
          >
            <Plus className="w-3.5 h-3.5" />
            Añadir Ficha
          </button>
        </div>

        {ai.knowledgeBase.length === 0 ? (
          <div className="py-8 text-center border border-dashed border-zinc-200 dark:border-zinc-800 rounded-xl text-xs text-zinc-500">
            No hay fichas en la base de conocimiento. Haz clic en &quot;Añadir Ficha&quot; para agregar políticas o respuestas frecuentes.
          </div>
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-3.5">
            {ai.knowledgeBase.map((entry) => (
              <div
                key={entry.id}
                className={`p-3.5 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50/60 dark:bg-zinc-950/40 space-y-2.5 ${
                  entry.enabled ? '' : 'opacity-60'
                }`}
              >
                <div className="flex items-center gap-2">
                  <select
                    value={entry.category}
                    onChange={(e) =>
                      handleUpdateKnowledge(entry.id, {
                        category: e.target.value as WhatsAppKnowledgeCategory,
                      })
                    }
                    className="px-2 py-1 rounded-lg border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-[11px] font-semibold"
                  >
                    {(Object.keys(CATEGORY_LABELS) as WhatsAppKnowledgeCategory[]).map((cat) => (
                      <option key={cat} value={cat}>
                        {CATEGORY_LABELS[cat]}
                      </option>
                    ))}
                  </select>

                  <input
                    type="text"
                    value={entry.title}
                    onChange={(e) => handleUpdateKnowledge(entry.id, { title: e.target.value })}
                    placeholder="Título de la ficha..."
                    className="flex-1 min-w-0 px-2.5 py-1 rounded-lg border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-xs font-semibold"
                  />

                  <label className="inline-flex items-center gap-1 text-[11px] font-semibold cursor-pointer shrink-0">
                    <input
                      type="checkbox"
                      checked={entry.enabled}
                      onChange={(e) => handleUpdateKnowledge(entry.id, { enabled: e.target.checked })}
                      className="accent-violet-600"
                    />
                  </label>

                  <button
                    type="button"
                    onClick={() => handleDeleteKnowledge(entry.id)}
                    className="p-1 text-rose-500 hover:bg-rose-500/10 rounded-lg shrink-0"
                    title="Eliminar ficha"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>

                <textarea
                  rows={3}
                  value={entry.content}
                  onChange={(e) => handleUpdateKnowledge(entry.id, { content: e.target.value })}
                  placeholder="Escribe el detalle que el Agente IA debe conocer y usar al responder..."
                  className="w-full px-2.5 py-1.5 rounded-lg border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-xs leading-relaxed"
                />
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
