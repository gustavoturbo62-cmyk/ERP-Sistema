import React, { Suspense, useEffect, useMemo, useState } from 'react';
import { lazyWithRetry } from '../../utils/lazyWithRetry';
import { useSettings } from '../../context/SettingsContext';
import { loadWhatsAppConfig, syncAgentFlowsToServer } from '../../utils/whatsappService';
import { AgentFlowHorizontalCanvas } from './AgentFlowHorizontalCanvas';
import {
  ArrowDown,
  ArrowUp,
  BarChart3,
  BellRing,
  Bot,
  BrainCircuit,
  Check,
  ChevronDown,
  Clock,
  Code2,
  Copy,
  ExternalLink,
  Flag,
  GitBranch,
  Hand,
  Image as ImageIcon,
  Layers,
  List as ListIcon,
  ListChecks,
  MapPin,
  Play,
  Plus,
  RotateCcw,
  SlidersHorizontal,
  Save,
  Send,
  Sparkles,
  Tag,
  Trash2,
  X,
} from 'lucide-react';

const WhatsAppModuleView = lazyWithRetry(() =>
  import('../whatsapp/WhatsAppModuleView').then((m) => ({ default: m.WhatsAppModuleView }))
);

type AgentSubmoduleId = 'flows' | 'wa_ai' | 'wa_tracking' | 'wa_metrics';

export interface AgentFlowsModuleViewProps {
  onOpenMessages?: () => void;
}

export type AgentFlowChannel = 'all' | 'whatsapp' | 'facebook' | 'instagram';
export type AgentFlowTrigger =
  | 'keywords'
  | 'first_message'
  | 'fallback'
  | 'order_received'
  | 'off_hours';

export type AgentStepType =
  | 'text'
  | 'cta_url'
  | 'buttons'
  | 'list'
  | 'typing'
  | 'media'
  | 'location'
  | 'ai_agent'
  | 'crm_tag'
  | 'handoff';

export interface AgentFlowStep {
  id: string;
  type: AgentStepType;
  title: string;
  body: string;
  ctaLabel?: string;
  ctaUrl?: string;
  ctaNextStepId?: string;
  buttons?: string[];
  buttonTargets?: Record<string, string>;
  listButtonText?: string;
  listItems?: string[];
  listTargets?: Record<string, string>;
  typingSeconds?: number;
  mediaType?: 'image' | 'video' | 'audio' | 'document';
  mediaUrl?: string;
  locationName?: string;
  locationAddress?: string;
  aiPrompt?: string;
  crmTag?: string;
  nextStepId?: string;
  position?: { x: number; y: number };
}

export interface AgentFlow {
  id: string;
  name: string;
  channel: AgentFlowChannel;
  trigger: AgentFlowTrigger;
  keywords: string;
  isDraft: boolean;
  steps: AgentFlowStep[];
  startPosition?: { x: number; y: number };
  startNextStepId?: string;
  updatedAt: string;
}

interface StepTypeMeta {
  type: AgentStepType;
  badge: string;
  defaultTitle: string;
  ribbonColor: string;
  iconBg: string;
  iconColor: string;
  description: string;
  icon: React.ComponentType<{ className?: string }>;
}

const STEP_TYPE_META: Record<AgentStepType, StepTypeMeta> = {
  text: {
    type: 'text',
    badge: 'Bot Dice (Texto)',
    defaultTitle: 'Mensaje del Bot',
    ribbonColor: '#10B981',
    iconBg: 'rgba(16, 185, 129, 0.12)',
    iconColor: '#059669',
    description: 'Envía un mensaje de texto personalizado al cliente.',
    icon: Bot,
  },
  cta_url: {
    type: 'cta_url',
    badge: 'Botón CTA Enlace URL',
    defaultTitle: 'Botón Enlace CTA',
    ribbonColor: '#2563EB',
    iconBg: 'rgba(37, 99, 235, 0.12)',
    iconColor: '#2563EB',
    description: 'Envía un botón interactivo que abre un enlace web o catálogo.',
    icon: ExternalLink,
  },
  buttons: {
    type: 'buttons',
    badge: 'Botones Rápidos',
    defaultTitle: 'Opciones Interactivas',
    ribbonColor: '#6366F1',
    iconBg: 'rgba(99, 102, 241, 0.12)',
    iconColor: '#4F46E5',
    description: 'Muestra hasta 3 botones de respuesta rápida en WhatsApp/FB/IG.',
    icon: ListChecks,
  },
  list: {
    type: 'list',
    badge: 'Lista Interactiva',
    defaultTitle: 'Menú de Lista',
    ribbonColor: '#4F46E5',
    iconBg: 'rgba(79, 70, 229, 0.12)',
    iconColor: '#4F46E5',
    description: 'Muestra un menú desplegable con opciones conectables.',
    icon: ListIcon,
  },
  typing: {
    type: 'typing',
    badge: 'Escribiendo en Vivo',
    defaultTitle: 'Escribiendo…',
    ribbonColor: '#F59E0B',
    iconBg: 'rgba(245, 158, 11, 0.14)',
    iconColor: '#D97706',
    description: 'Muestra el indicador "escribiendo..." durante X segundos.',
    icon: Clock,
  },
  media: {
    type: 'media',
    badge: 'Multimedia',
    defaultTitle: 'Enviar Archivo / Media',
    ribbonColor: '#8B5CF6',
    iconBg: 'rgba(139, 92, 246, 0.12)',
    iconColor: '#7C3AED',
    description: 'Envía una imagen, video, nota de voz o PDF.',
    icon: ImageIcon,
  },
  location: {
    type: 'location',
    badge: 'Ubicación / Mapa',
    defaultTitle: 'Compartir Ubicación',
    ribbonColor: '#F43F5E',
    iconBg: 'rgba(244, 63, 94, 0.12)',
    iconColor: '#E11D48',
    description: 'Envía una tarjeta moderna de ubicación del local.',
    icon: MapPin,
  },
  ai_agent: {
    type: 'ai_agent',
    badge: 'Agente IA',
    defaultTitle: 'Respuesta Inteligente IA',
    ribbonColor: '#D946EF',
    iconBg: 'rgba(217, 70, 239, 0.12)',
    iconColor: '#C026D3',
    description: 'Responde con IA usando el catálogo y conocimiento del negocio.',
    icon: Sparkles,
  },
  crm_tag: {
    type: 'crm_tag',
    badge: 'Etiquetar CRM',
    defaultTitle: 'Asignar Etiqueta',
    ribbonColor: '#F59E0B',
    iconBg: 'rgba(245, 158, 11, 0.14)',
    iconColor: '#D97706',
    description: 'Etiqueta automáticamente el chat para segmentación CRM.',
    icon: Tag,
  },
  handoff: {
    type: 'handoff',
    badge: 'Transferir a Asesor',
    defaultTitle: 'Derivar a Humano',
    ribbonColor: '#F97316',
    iconBg: 'rgba(249, 115, 22, 0.14)',
    iconColor: '#EA580C',
    description: 'Pausa el bot y avisa a un asesor humano para tomar el control.',
    icon: Hand,
  },
};

const STORAGE_KEY = 'kh_agent_flows_v1';

const DEFAULT_FLOWS: AgentFlow[] = [
  {
    id: 'flow-welcome-support',
    name: 'Flujo de Bienvenida y Soporte',
    channel: 'all',
    trigger: 'keywords',
    keywords: 'hola, info, soporte, ayuda, precio',
    isDraft: true,
    updatedAt: new Date().toISOString(),
    steps: [
      {
        id: 'step-1',
        type: 'text',
        title: 'Bienvenida Inicial',
        body: 'Hola, bienvenido a nuestro canal de atención. ¿En qué podemos ayudarte hoy?',
      },
      {
        id: 'step-2',
        type: 'cta_url',
        title: 'Botón Enlace CTA',
        body: 'Explora nuestra carta completa y haz tu pedido al instante.',
        ctaLabel: 'Abrir Catálogo',
        ctaUrl: 'https://tuempresa.com/catalogo',
      },
    ],
  },
  {
    id: 'flow-delivery-order',
    name: 'Flujo de Pedidos Delivery',
    channel: 'whatsapp',
    trigger: 'keywords',
    keywords: 'pedir, delivery, pizza, menu, carta',
    isDraft: false,
    updatedAt: new Date().toISOString(),
    steps: [
      {
        id: 'step-d1',
        type: 'text',
        title: 'Saludo Delivery',
        body: '¡Hola! 🍕 Qué gusto atenderte. Elige cómo deseas continuar con tu pedido:',
      },
      {
        id: 'step-d2',
        type: 'buttons',
        title: 'Opciones Rápidas',
        body: 'Selecciona una opción para atenderte más rápido:',
        buttons: ['Ver Promos 2x1', 'Pedir Ahora', 'Hablar con Asesor'],
      },
      {
        id: 'step-d3',
        type: 'ai_agent',
        title: 'Asistente de Ventas IA',
        body: 'Recomienda pizzas según el número de personas y solicita dirección de entrega.',
        aiPrompt: 'Ayuda al cliente a armar su pedido y confirma método de pago (Yape, Plin, Tarjeta o Efectivo).',
      },
    ],
  },
];

function loadInitialFlows(): AgentFlow[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed) && parsed.length > 0) {
        return parsed as AgentFlow[];
      }
    }
  } catch {
    // ignore
  }
  return DEFAULT_FLOWS;
}

function getStepPreview(step: AgentFlowStep): string {
  if (step.type === 'cta_url') {
    return `${step.ctaLabel || 'Abrir enlace'} — ${step.ctaUrl || 'https://...'}`;
  }
  if (step.type === 'buttons') {
    const list = (step.buttons || []).filter(Boolean);
    return list.length > 0 ? list.join(' · ') : step.body;
  }
  if (step.type === 'list') {
    const list = (step.listItems || []).filter(Boolean);
    return list.length > 0 ? `${step.listButtonText || 'Opciones'}: ${list.join(' · ')}` : step.body;
  }
  if (step.type === 'typing') {
    return `Escribiendo en tiempo real durante ${step.typingSeconds || 3}s`;
  }
  if (step.type === 'crm_tag') {
    return `Etiqueta: #${step.crmTag || 'Lead'}`;
  }
  if (step.type === 'location') {
    return `${step.locationName || 'Local Principal'} — ${step.locationAddress || 'Ubicación'}`;
  }
  if (step.type === 'ai_agent') {
    return step.aiPrompt || step.body;
  }
  return step.body || 'Haz clic para configurar este paso...';
}

interface SimMessage {
  id: string;
  sender: 'user' | 'bot';
  text: string;
  ctaLabel?: string;
  ctaUrl?: string;
  buttons?: string[];
  badge?: string;
}

export const AgentFlowsModuleView: React.FC<AgentFlowsModuleViewProps> = ({
  onOpenMessages,
}) => {
  const { customization, dispatchToast, openNoticeModal } = useSettings();

  const [activeSubmodule, setActiveSubmodule] = useState<AgentSubmoduleId>('flows');

  const [flows, setFlows] = useState<AgentFlow[]>(loadInitialFlows);
  const [activeFlowId, setActiveFlowId] = useState<string>(() => loadInitialFlows()[0]?.id || DEFAULT_FLOWS[0].id);
  const [viewMode, setViewMode] = useState<'builder' | 'script'>('builder');
  const [flowsDropdownOpen, setFlowsDropdownOpen] = useState(false);
  const [triggerCardOpen, setTriggerCardOpen] = useState(false);

  // Step selection & insertion
  const [selectedStepId, setSelectedStepId] = useState<string | null>(null);
  const [insertAtIndex, setInsertAtIndex] = useState<number | null>(null);

  // Script tab state
  const [scriptText, setScriptText] = useState('');
  const [scriptError, setScriptError] = useState<string | null>(null);

  // Simulator drawer state
  const [simulatorOpen, setSimulatorOpen] = useState(false);
  const [simMessages, setSimMessages] = useState<SimMessage[]>([]);
  const [simInput, setSimInput] = useState('');

  const activeFlow = useMemo(
    () => flows.find((f) => f.id === activeFlowId) || flows[0],
    [flows, activeFlowId]
  );

  const selectedStep = useMemo(
    () => activeFlow?.steps.find((s) => s.id === selectedStepId) || null,
    [activeFlow, selectedStepId]
  );

  // Sync script editor text when switching flow or entering script mode
  useEffect(() => {
    if (viewMode === 'script' && activeFlow) {
      setScriptText(JSON.stringify(activeFlow, null, 2));
      setScriptError(null);
    }
  }, [viewMode, activeFlow]);

  const updateActiveFlow = (updater: (flow: AgentFlow) => AgentFlow) => {
    if (!activeFlow) return;
    setFlows((prev) =>
      prev.map((f) =>
        f.id === activeFlow.id
          ? { ...updater(f), updatedAt: new Date().toISOString() }
          : f
      )
    );
  };

  const handleSaveFlows = () => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(flows));
      const waCfg = loadWhatsAppConfig();
      void syncAgentFlowsToServer({
        flows,
        serverBaseUrl: waCfg.realtimeServerUrl,
      });
      dispatchToast(
        'Flujo guardado',
        `"${activeFlow?.name}" guardado y sincronizado (${activeFlow?.isDraft ? 'Borrador' : 'Publicado'}).`,
        'success'
      );
    } catch {
      dispatchToast('Error al guardar', 'No se pudo escribir en almacenamiento local.', 'warning');
    }
  };

  const handleCreateFlow = () => {
    const newFlow: AgentFlow = {
      id: `flow-${Date.now()}`,
      name: `Nuevo Flujo ${flows.length + 1}`,
      channel: 'all',
      trigger: 'keywords',
      keywords: 'hola, info',
      isDraft: true,
      updatedAt: new Date().toISOString(),
      steps: [
        {
          id: `step-${Date.now()}`,
          type: 'text',
          title: 'Bienvenida Inicial',
          body: '¡Hola! Gracias por escribirnos. ¿En qué te ayudamos hoy?',
        },
      ],
    };
    setFlows((prev) => [newFlow, ...prev]);
    setActiveFlowId(newFlow.id);
    setSelectedStepId(null);
    setFlowsDropdownOpen(false);
    dispatchToast('Nuevo flujo creado', newFlow.name, 'info');
  };

  const handleDeleteFlow = () => {
    if (!activeFlow) return;
    if (flows.length <= 1) {
      dispatchToast('Acción no permitida', 'Debe existir al menos un flujo en el módulo Agente.', 'warning');
      return;
    }
    openNoticeModal({
      title: 'Eliminar flujo del Agente',
      message: `¿Deseas eliminar permanentemente "${activeFlow.name}" y todos sus pasos?`,
      tone: 'danger',
      confirmLabel: 'Eliminar flujo',
      cancelLabel: 'Cancelar',
      onConfirm: () => {
        const remaining = flows.filter((f) => f.id !== activeFlow.id);
        setFlows(remaining);
        setActiveFlowId(remaining[0].id);
        setSelectedStepId(null);
        localStorage.setItem(STORAGE_KEY, JSON.stringify(remaining));
        dispatchToast('Flujo eliminado', `"${activeFlow.name}" fue eliminado.`, 'info');
      },
    });
  };

  const handleInsertStep = (type: AgentStepType) => {
    if (insertAtIndex === null || !activeFlow) return;
    const meta = STEP_TYPE_META[type];
    const newStep: AgentFlowStep = {
      id: `step-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
      type,
      title: meta.defaultTitle,
      body:
        type === 'text'
          ? 'Escribe aquí la respuesta del bot...'
          : type === 'cta_url'
          ? 'Haz clic en el enlace para continuar.'
          : type === 'buttons'
          ? 'Elige una de las siguientes opciones:'
          : type === 'list'
          ? 'Selecciona una opción de la lista:'
          : type === 'handoff'
          ? 'Te estamos transfiriendo con un asesor humano en este momento.'
          : '',
      ...(type === 'cta_url' ? { ctaLabel: 'Abrir Enlace', ctaUrl: 'https://tuempresa.com' } : {}),
      ...(type === 'buttons' ? { buttons: ['Opción 1', 'Opción 2'] } : {}),
      ...(type === 'list'
        ? { listButtonText: 'Ver opciones', listItems: ['Opción A', 'Opción B'] }
        : {}),
      ...(type === 'typing' ? { typingSeconds: 3 } : {}),
      position: {
        x: 240 + (activeFlow.steps.length % 4) * 320,
        y: 120 + Math.floor(activeFlow.steps.length / 4) * 200,
      },
      ...(type === 'media' ? { mediaType: 'image', mediaUrl: '' } : {}),
      ...(type === 'location'
        ? { locationName: 'Local Principal', locationAddress: 'Av. José Larco 450, Miraflores' }
        : {}),
      ...(type === 'ai_agent'
        ? { aiPrompt: 'Responde de forma amable usando la carta y promociones activas.' }
        : {}),
      ...(type === 'crm_tag' ? { crmTag: 'Interesado' } : {}),
    };

    updateActiveFlow((flow) => {
      const nextSteps = [...flow.steps];
      nextSteps.splice(insertAtIndex, 0, newStep);
      return { ...flow, steps: nextSteps };
    });
    setInsertAtIndex(null);
    setSelectedStepId(newStep.id);
  };

  const handleUpdateStep = (stepId: string, patch: Partial<AgentFlowStep>) => {
    updateActiveFlow((flow) => ({
      ...flow,
      steps: flow.steps.map((s) => (s.id === stepId ? { ...s, ...patch } : s)),
    }));
  };

  const handleDeleteStep = (stepId: string) => {
    updateActiveFlow((flow) => ({
      ...flow,
      steps: flow.steps.filter((s) => s.id !== stepId),
    }));
    if (selectedStepId === stepId) setSelectedStepId(null);
  };

  const handleMoveStep = (stepId: string, direction: 'up' | 'down') => {
    updateActiveFlow((flow) => {
      const idx = flow.steps.findIndex((s) => s.id === stepId);
      if (idx < 0) return flow;
      const target = direction === 'up' ? idx - 1 : idx + 1;
      if (target < 0 || target >= flow.steps.length) return flow;
      const next = [...flow.steps];
      const [moved] = next.splice(idx, 1);
      next.splice(target, 0, moved);
      return { ...flow, steps: next };
    });
  };

  const handleApplyScript = () => {
    try {
      const parsed = JSON.parse(scriptText) as AgentFlow;
      if (!parsed || !Array.isArray(parsed.steps)) {
        setScriptError('El JSON debe incluir un arreglo válido de "steps".');
        return;
      }
      updateActiveFlow(() => ({
        ...activeFlow,
        ...parsed,
        id: activeFlow.id,
      }));
      setScriptError(null);
      dispatchToast('Script aplicado', 'Los cambios del script se sincronizaron con el Builder.', 'success');
    } catch (err) {
      setScriptError(err instanceof Error ? err.message : 'JSON inválido');
    }
  };

  const runSimulatorForText = (userText: string) => {
    if (!activeFlow) return;
    const userMsg: SimMessage = {
      id: `sim-u-${Date.now()}`,
      sender: 'user',
      text: userText,
    };
    setSimMessages((prev) => [...prev, userMsg]);

    const kwList = activeFlow.keywords
      .split(',')
      .map((k) => k.trim().toLowerCase())
      .filter(Boolean);
    const lower = userText.toLowerCase();
    const matched =
      activeFlow.trigger !== 'keywords' ||
      kwList.length === 0 ||
      kwList.some((k) => lower.includes(k));

    if (!matched) {
      window.setTimeout(() => {
        setSimMessages((prev) => [
          ...prev,
          {
            id: `sim-nomatch-${Date.now()}`,
            sender: 'bot',
            text: `No coincidió con las palabras clave (${activeFlow.keywords}). Prueba escribiendo "${kwList[0] || 'hola'}".`,
            badge: 'Sin coincidencia',
          },
        ]);
      }, 300);
      return;
    }

    activeFlow.steps.forEach((step, idx) => {
      window.setTimeout(() => {
        const meta = STEP_TYPE_META[step.type];
        setSimMessages((prev) => [
          ...prev,
          {
            id: `sim-b-${Date.now()}-${idx}`,
            sender: 'bot',
            text:
              step.type === 'crm_tag'
                ? `Se asignó la etiqueta #${step.crmTag || 'Lead'} al chat.`
                : step.type === 'ai_agent'
                ? `🤖 [IA]: ${step.body || step.aiPrompt || 'Respuesta generada automáticamente.'}`
                : step.type === 'cta_url'
                ? (step.body || step.title)
                    .replace(/https?:\/\/[^\s]+/gi, '')
                    .replace(/\bwww\.[^\s]+/gi, '')
                    .replace(/\{\{\s*(?:link_tienda|tienda_url|carta_url|link_carta)\s*\}\}/gi, '')
                    .replace(/[:\-–—]\s*$/g, '')
                    .trim() || 'Toca el botón de abajo para continuar 👇'
                : step.body || step.title,
            ctaLabel: step.type === 'cta_url' ? step.ctaLabel : undefined,
            ctaUrl: step.type === 'cta_url' ? step.ctaUrl : undefined,
            buttons: step.type === 'buttons' ? step.buttons : undefined,
            badge: `Paso ${idx + 1} · ${meta.badge}`,
          },
        ]);
      }, 350 * (idx + 1));
    });
  };

  if (!activeFlow) return null;

  return (
    <div className="w-full h-full flex flex-col bg-zinc-50 dark:bg-zinc-950 rounded-none lg:rounded-2xl border-0 lg:border border-zinc-200/80 dark:border-zinc-800 overflow-hidden">
      {/* SUBMÓDULOS DE AGENTE: Flujos | Agente IA | Seguimiento | Métricas Carta */}
      <div className="shrink-0 bg-white dark:bg-zinc-900 border-b border-zinc-200/80 dark:border-zinc-800 px-3 sm:px-4 py-2 flex items-center gap-1.5 overflow-x-auto no-scrollbar">
        {(
          [
            { id: 'flows', label: 'Flujos', icon: Layers },
            { id: 'wa_ai', label: 'Agente IA', icon: BrainCircuit },
            { id: 'wa_tracking', label: 'Seguimiento', icon: BellRing },
            { id: 'wa_metrics', label: 'Métricas Carta', icon: BarChart3 },
          ] as const
        ).map((sub) => {
          const Icon = sub.icon;
          const active = activeSubmodule === sub.id;
          return (
            <button
              key={sub.id}
              type="button"
              onClick={() => setActiveSubmodule(sub.id)}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold transition-all whitespace-nowrap shrink-0 ${
                active
                  ? 'text-white shadow-xs'
                  : 'bg-zinc-100/90 dark:bg-zinc-800/80 text-zinc-600 dark:text-zinc-300 hover:text-zinc-950 dark:hover:text-white'
              }`}
              style={active ? { backgroundColor: customization.primaryColor } : undefined}
            >
              <Icon className="w-3.5 h-3.5 shrink-0" />
              <span>{sub.label}</span>
            </button>
          );
        })}
      </div>

      {activeSubmodule !== 'flows' ? (
        <div className="flex-1 min-h-0 overflow-y-auto p-3 sm:p-5">
          <Suspense
            fallback={
              <div className="saas-card p-10 text-center text-xs text-zinc-500 dark:text-zinc-400">
                Cargando submódulo de Agente...
              </div>
            }
          >
            <WhatsAppModuleView
              onOpenInbox={onOpenMessages}
              externalSection={
                activeSubmodule === 'wa_ai'
                  ? 'ai'
                  : activeSubmodule === 'wa_tracking'
                  ? 'tracking'
                  : 'metrics'
              }
            />
          </Suspense>
        </div>
      ) : (
        <>
      {/* ====================================================================
       * BARRA SUPERIOR DEL BUILDER (Exacta al diseño de referencia)
       * ==================================================================== */}
      <div className="shrink-0 bg-white dark:bg-zinc-900 border-b border-zinc-200/80 dark:border-zinc-800 px-3 sm:px-4 py-2.5 flex flex-wrap items-center justify-between gap-2.5">
        {/* Izquierda: Selector de Flujos + Nombre + Builder/Script */}
        <div className="flex flex-wrap items-center gap-2 min-w-0">
          {/* Dropdown Flujos */}
          <div className="relative">
            <button
              type="button"
              onClick={() => setFlowsDropdownOpen((o) => !o)}
              className="inline-flex items-center gap-2 h-9 px-3 rounded-xl bg-zinc-100/90 dark:bg-zinc-800 border border-zinc-200/80 dark:border-zinc-700 text-xs font-semibold text-zinc-900 dark:text-white hover:bg-zinc-200/70 dark:hover:bg-zinc-700 transition-colors whitespace-nowrap"
            >
              <Layers className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400" />
              <span>Flujos</span>
              <span className="px-1.5 py-0.5 rounded-md bg-white dark:bg-zinc-900 text-[10px] font-bold tabular-nums shadow-2xs">
                {flows.length}
              </span>
              <ChevronDown className="w-3.5 h-3.5 text-zinc-400" />
            </button>

            {flowsDropdownOpen && (
              <div className="absolute left-0 top-full mt-1.5 z-40 w-72 rounded-2xl bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-700 shadow-2xl p-1.5 space-y-1">
                {flows.map((f) => {
                  const isCurrent = f.id === activeFlow.id;
                  return (
                    <button
                      key={f.id}
                      type="button"
                      onClick={() => {
                        setActiveFlowId(f.id);
                        setSelectedStepId(null);
                        setFlowsDropdownOpen(false);
                      }}
                      className={`w-full text-left px-3 py-2 rounded-xl flex items-center justify-between gap-2 transition-colors ${
                        isCurrent
                          ? 'bg-indigo-50 dark:bg-indigo-950/40 text-indigo-700 dark:text-indigo-300'
                          : 'hover:bg-zinc-100 dark:hover:bg-zinc-800 text-zinc-800 dark:text-zinc-200'
                      }`}
                    >
                      <div className="min-w-0">
                        <p className="text-xs font-semibold truncate">{f.name}</p>
                        <p className="text-[10px] text-zinc-400">
                          {f.steps.length} paso(s) · {f.isDraft ? 'Borrador' : 'Publicado'}
                        </p>
                      </div>
                      {isCurrent && <Check className="w-3.5 h-3.5 shrink-0" />}
                    </button>
                  );
                })}
                <div className="pt-1 border-t border-zinc-100 dark:border-zinc-800">
                  <button
                    type="button"
                    onClick={handleCreateFlow}
                    className="w-full py-2 px-3 rounded-xl text-xs font-semibold text-indigo-600 dark:text-indigo-400 hover:bg-indigo-50 dark:hover:bg-indigo-950/30 flex items-center justify-center gap-1.5"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Crear nuevo flujo</span>
                  </button>
                </div>
              </div>
            )}
          </div>

          {/* Nombre Editable del Flujo */}
          <input
            type="text"
            value={activeFlow.name}
            onChange={(e) => updateActiveFlow((f) => ({ ...f, name: e.target.value }))}
            aria-label="Nombre del flujo"
            className="h-9 px-3 rounded-xl bg-zinc-100/80 dark:bg-zinc-800/80 border border-transparent focus:border-indigo-400 focus:bg-white dark:focus:bg-zinc-900 text-xs font-bold text-zinc-900 dark:text-white focus:outline-none min-w-[190px] sm:min-w-[230px]"
          />

          {/* Switch Builder / Script */}
          <div className="inline-flex items-center p-1 rounded-full bg-zinc-100 dark:bg-zinc-800 border border-zinc-200/70 dark:border-zinc-700">
            <button
              type="button"
              onClick={() => setViewMode('builder')}
              className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold transition-all whitespace-nowrap ${
                viewMode === 'builder'
                  ? 'bg-indigo-100 dark:bg-indigo-500/25 text-indigo-700 dark:text-indigo-300 shadow-2xs'
                  : 'text-zinc-500 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-white'
              }`}
            >
              <GitBranch className="w-3.5 h-3.5" />
              <span>Builder</span>
            </button>
            <button
              type="button"
              onClick={() => setViewMode('script')}
              className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold transition-all whitespace-nowrap ${
                viewMode === 'script'
                  ? 'bg-indigo-100 dark:bg-indigo-500/25 text-indigo-700 dark:text-indigo-300 shadow-2xs'
                  : 'text-zinc-500 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-white'
              }`}
            >
              <Code2 className="w-3.5 h-3.5" />
              <span>Script</span>
            </button>
          </div>
        </div>

        {/* Derecha: Borrador + Simulador + Guardar + Eliminar */}
        <div className="flex items-center gap-2 shrink-0">
          <label className="inline-flex items-center gap-1.5 h-9 px-3 rounded-xl bg-zinc-100/90 dark:bg-zinc-800 border border-zinc-200/80 dark:border-zinc-700 text-xs font-semibold text-zinc-700 dark:text-zinc-200 cursor-pointer select-none whitespace-nowrap">
            <input
              type="checkbox"
              checked={!activeFlow.isDraft}
              onChange={(e) => {
                const isPublished = e.target.checked;
                updateActiveFlow((f) => ({ ...f, isDraft: !isPublished }));
              }}
              className="rounded border-zinc-300 text-indigo-600 focus:ring-indigo-500"
            />
            <span>{activeFlow.isDraft ? 'Borrador' : 'Publicado'}</span>
          </label>

          <button
            type="button"
            onClick={() => setSimulatorOpen((o) => !o)}
            className={`inline-flex items-center gap-1.5 h-9 px-3 rounded-xl border text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
              simulatorOpen
                ? 'bg-zinc-900 dark:bg-white text-white dark:text-zinc-900 border-transparent'
                : 'bg-white dark:bg-zinc-900 border-zinc-200 dark:border-zinc-700 text-zinc-800 dark:text-zinc-200 hover:bg-zinc-50 dark:hover:bg-zinc-800'
            }`}
          >
            <Play className="w-3.5 h-3.5" />
            <span>Simulador</span>
          </button>

          <button
            type="button"
            onClick={handleSaveFlows}
            className="inline-flex items-center gap-1.5 h-9 px-4 rounded-xl text-xs font-semibold text-white bg-indigo-600 hover:bg-indigo-700 shadow-sm active:scale-[0.97] transition-all whitespace-nowrap shrink-0"
          >
            <Save className="w-3.5 h-3.5" />
            <span>Guardar</span>
          </button>

          <button
            type="button"
            onClick={handleDeleteFlow}
            className="inline-flex items-center justify-center w-9 h-9 rounded-xl bg-rose-50 dark:bg-rose-950/40 text-rose-500 hover:bg-rose-100 dark:hover:bg-rose-950/70 border border-rose-200/70 dark:border-rose-900/50 transition-colors shrink-0"
            title="Eliminar flujo"
            aria-label="Eliminar flujo"
          >
            <Trash2 className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* ====================================================================
       * CARD DESPLEGABLE DE CANAL / DISPARADOR / PALABRAS CLAVE
       * ==================================================================== */}
      <div className="shrink-0 px-3 sm:px-4 py-2 bg-zinc-50/90 dark:bg-zinc-950 border-b border-zinc-200/70 dark:border-zinc-800/80">
        <button
          type="button"
          onClick={() => setTriggerCardOpen((o) => !o)}
          className="w-full flex items-center justify-between gap-3 px-3.5 py-2 rounded-xl bg-white dark:bg-zinc-900 border border-zinc-200/85 dark:border-zinc-800 text-xs hover:bg-zinc-50 dark:hover:bg-zinc-800/60 transition-colors"
        >
          <span className="flex items-center gap-2 min-w-0">
            <SlidersHorizontal className="w-3.5 h-3.5 text-indigo-500 shrink-0" />
            <span className="font-bold text-zinc-900 dark:text-white shrink-0">
              Disparador y Canal
            </span>
            <span className="text-[11px] text-zinc-500 dark:text-zinc-400 truncate">
              · {activeFlow.channel === 'all' ? 'WA / FB / IG' : activeFlow.channel.toUpperCase()} ·{' '}
              {activeFlow.trigger === 'keywords'
                ? `Palabras clave (${activeFlow.keywords || 'sin definir'})`
                : activeFlow.trigger}
            </span>
          </span>
          <ChevronDown
            className={`w-4 h-4 text-zinc-400 shrink-0 transition-transform ${
              triggerCardOpen ? 'rotate-180' : ''
            }`}
          />
        </button>

        {triggerCardOpen && (
          <div className="mt-2 grid grid-cols-1 md:grid-cols-12 gap-3 animate-in fade-in slide-in-from-top-1 duration-150">
            {/* CANAL */}
            <div className="md:col-span-3 rounded-2xl bg-white dark:bg-zinc-900 border border-zinc-200/85 dark:border-zinc-800 px-3.5 py-2.5 shadow-2xs">
              <label className="block text-[10px] font-bold uppercase tracking-wider text-zinc-400 mb-1.5">
                Canal
              </label>
              <select
                value={activeFlow.channel}
                onChange={(e) =>
                  updateActiveFlow((f) => ({ ...f, channel: e.target.value as AgentFlowChannel }))
                }
                className="w-full h-9 px-3 rounded-xl bg-zinc-50 dark:bg-zinc-800/90 border border-zinc-200/90 dark:border-zinc-700 text-xs font-semibold text-zinc-900 dark:text-white focus:outline-none"
              >
                <option value="all">Todos (WA / FB / IG)</option>
                <option value="whatsapp">WhatsApp (WA)</option>
                <option value="facebook">Facebook Messenger (FB)</option>
                <option value="instagram">Instagram DM (IG)</option>
              </select>
            </div>

            {/* DISPARADOR */}
            <div className="md:col-span-3 rounded-2xl bg-white dark:bg-zinc-900 border border-zinc-200/85 dark:border-zinc-800 px-3.5 py-2.5 shadow-2xs">
              <label className="block text-[10px] font-bold uppercase tracking-wider text-zinc-400 mb-1.5">
                Disparador
              </label>
              <select
                value={activeFlow.trigger}
                onChange={(e) =>
                  updateActiveFlow((f) => ({ ...f, trigger: e.target.value as AgentFlowTrigger }))
                }
                className="w-full h-9 px-3 rounded-xl bg-zinc-50 dark:bg-zinc-800/90 border border-zinc-200/90 dark:border-zinc-700 text-xs font-semibold text-zinc-900 dark:text-white focus:outline-none"
              >
                <option value="keywords">Palabras clave</option>
                <option value="first_message">Primer mensaje</option>
                <option value="fallback">Siempre (Fallback)</option>
                <option value="order_received">Pedido recibido</option>
                <option value="off_hours">Fuera de horario</option>
              </select>
            </div>

            {/* PALABRAS CLAVE */}
            <div className="md:col-span-6 rounded-2xl bg-white dark:bg-zinc-900 border border-zinc-200/85 dark:border-zinc-800 px-3.5 py-2.5 shadow-2xs">
              <label className="block text-[10px] font-bold uppercase tracking-wider text-zinc-400 mb-1.5">
                Palabras clave (separadas por coma)
              </label>
              <input
                type="text"
                value={activeFlow.keywords}
                onChange={(e) => updateActiveFlow((f) => ({ ...f, keywords: e.target.value }))}
                placeholder="hola, info, soporte, ayuda, precio"
                className="w-full h-9 px-3 rounded-xl bg-zinc-50 dark:bg-zinc-800/90 border border-zinc-200/90 dark:border-zinc-700 text-xs text-zinc-900 dark:text-white placeholder:text-zinc-400 focus:outline-none focus:border-indigo-400"
              />
            </div>
          </div>
        )}
      </div>

      {/* ====================================================================
       * ÁREA PRINCIPAL: LIENZO LIBRE HORIZONTAL (BUILDER) O EDITOR SCRIPT
       * ==================================================================== */}
      <div className="flex-1 min-h-0 flex relative overflow-hidden">
        {viewMode === 'builder' ? (
          <AgentFlowHorizontalCanvas
            flow={activeFlow}
            stepMeta={STEP_TYPE_META}
            selectedStepId={selectedStepId}
            onSelectStep={setSelectedStepId}
            onUpdateFlow={updateActiveFlow}
            onDeleteStep={handleDeleteStep}
            onOpenAddStep={() => setInsertAtIndex(activeFlow.steps.length)}
          />
        ) : (
          /* ================================================================
           * MODO SCRIPT (</> Script)
           * ================================================================ */
          <div className="flex-1 flex flex-col p-4 sm:p-6 overflow-hidden">
            <div className="max-w-4xl w-full mx-auto flex-1 flex flex-col rounded-2xl bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 shadow-sm overflow-hidden">
              <div className="px-4 py-3 border-b border-zinc-200 dark:border-zinc-800 flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-bold text-zinc-900 dark:text-white flex items-center gap-2">
                  <Code2 className="w-4 h-4 text-indigo-500" />
                  Script JSON del Flujo
                </span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      void navigator.clipboard?.writeText(scriptText);
                      dispatchToast('Copiado', 'Script copiado al portapapeles.', 'info');
                    }}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-zinc-100 dark:bg-zinc-800 text-zinc-700 dark:text-zinc-200 hover:bg-zinc-200 dark:hover:bg-zinc-700 whitespace-nowrap"
                  >
                    <Copy className="w-3.5 h-3.5" />
                    <span>Copiar</span>
                  </button>
                  <button
                    type="button"
                    onClick={handleApplyScript}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold text-white bg-indigo-600 hover:bg-indigo-700 whitespace-nowrap"
                  >
                    <Check className="w-3.5 h-3.5" />
                    <span>Aplicar Script</span>
                  </button>
                </div>
              </div>

              {scriptError && (
                <div className="px-4 py-2 bg-rose-50 dark:bg-rose-950/40 text-rose-600 dark:text-rose-400 text-xs font-medium border-b border-rose-200/70 dark:border-rose-900/50">
                  {scriptError}
                </div>
              )}

              <textarea
                value={scriptText}
                onChange={(e) => setScriptText(e.target.value)}
                spellCheck={false}
                className="flex-1 w-full p-4 font-mono text-xs bg-zinc-950 text-emerald-300 focus:outline-none resize-none leading-relaxed"
              />
            </div>
          </div>
        )}

        {/* ==================================================================
         * INSPECTOR LATERAL DE PASO SELECCIONADO
         * ================================================================== */}
        {selectedStep && !simulatorOpen && (
          <aside className="w-80 sm:w-96 shrink-0 border-l border-zinc-200/80 dark:border-zinc-800 bg-white dark:bg-zinc-900 flex flex-col min-h-0 shadow-xl lg:shadow-none fixed lg:static inset-y-0 right-0 z-30">
            <div className="px-4 py-3 border-b border-zinc-200 dark:border-zinc-800 flex items-center justify-between gap-2">
              <div className="min-w-0">
                <p className="text-[10px] font-bold uppercase tracking-wider text-zinc-400">
                  Editor de paso
                </p>
                <h4 className="text-xs font-bold text-zinc-950 dark:text-white truncate">
                  {STEP_TYPE_META[selectedStep.type].badge}
                </h4>
              </div>
              <div className="flex items-center gap-1 shrink-0">
                <button
                  type="button"
                  onClick={() => handleMoveStep(selectedStep.id, 'up')}
                  className="p-1.5 rounded-lg text-zinc-400 hover:text-zinc-900 dark:hover:text-white hover:bg-zinc-100 dark:hover:bg-zinc-800"
                  title="Subir paso"
                >
                  <ArrowUp className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => handleMoveStep(selectedStep.id, 'down')}
                  className="p-1.5 rounded-lg text-zinc-400 hover:text-zinc-900 dark:hover:text-white hover:bg-zinc-100 dark:hover:bg-zinc-800"
                  title="Bajar paso"
                >
                  <ArrowDown className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => setSelectedStepId(null)}
                  className="p-1.5 rounded-lg text-zinc-400 hover:text-zinc-900 dark:hover:text-white hover:bg-zinc-100 dark:hover:bg-zinc-800"
                  aria-label="Cerrar editor de paso"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            <div className="flex-1 overflow-y-auto p-4 space-y-4">
              <div>
                <label className="block text-xs font-semibold text-zinc-700 dark:text-zinc-300 mb-1">
                  Título del paso
                </label>
                <input
                  type="text"
                  value={selectedStep.title}
                  onChange={(e) => handleUpdateStep(selectedStep.id, { title: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl bg-zinc-100 dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 text-xs text-zinc-900 dark:text-white focus:outline-none"
                />
              </div>

              {(selectedStep.type === 'text' ||
                selectedStep.type === 'cta_url' ||
                selectedStep.type === 'buttons' ||
                selectedStep.type === 'list' ||
                selectedStep.type === 'handoff') && (
                <div>
                  <label className="block text-xs font-semibold text-zinc-700 dark:text-zinc-300 mb-1">
                    Mensaje del bot
                  </label>
                  <textarea
                    rows={4}
                    value={selectedStep.body}
                    onChange={(e) => handleUpdateStep(selectedStep.id, { body: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl bg-zinc-100 dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 text-xs text-zinc-900 dark:text-white focus:outline-none resize-none"
                  />
                </div>
              )}

              {selectedStep.type === 'cta_url' && (
                <>
                  <div>
                    <label className="block text-xs font-semibold text-zinc-700 dark:text-zinc-300 mb-1">
                      Texto del botón CTA (máx. 20)
                    </label>
                    <input
                      type="text"
                      maxLength={20}
                      value={selectedStep.ctaLabel || ''}
                      onChange={(e) =>
                        handleUpdateStep(selectedStep.id, { ctaLabel: e.target.value })
                      }
                      placeholder="Abrir Catálogo"
                      className="w-full px-3 py-2 rounded-xl bg-zinc-100 dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 text-xs text-zinc-900 dark:text-white focus:outline-none"
                    />
                  </div>
                  <div>
                    <div className="flex items-center justify-between mb-1">
                      <label className="block text-xs font-semibold text-zinc-700 dark:text-zinc-300">
                        URL de destino
                      </label>
                      <button
                        type="button"
                        onClick={() =>
                          handleUpdateStep(selectedStep.id, {
                            ctaLabel: selectedStep.ctaLabel || 'Abrir Carta',
                            ctaUrl: '{{carta_url}}',
                          })
                        }
                        className="text-[10px] font-bold text-indigo-600 dark:text-indigo-400 hover:underline"
                      >
                        Usar Carta Webview
                      </button>
                    </div>
                    <input
                      type="url"
                      value={selectedStep.ctaUrl || ''}
                      onChange={(e) =>
                        handleUpdateStep(selectedStep.id, { ctaUrl: e.target.value })
                      }
                      placeholder="https://tuempresa.com/carta"
                      className="w-full px-3 py-2 rounded-xl bg-zinc-100 dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 text-xs text-zinc-900 dark:text-white focus:outline-none"
                    />
                    <p className="mt-1 text-[10px] text-zinc-500 dark:text-zinc-400 leading-snug">
                      Se envía como botón nativo dentro de WhatsApp. Cualquier link suelto en la cabecera o texto se limpia automáticamente.
                    </p>
                  </div>
                </>
              )}

              {selectedStep.type === 'buttons' && (
                <div className="space-y-2">
                  <label className="block text-xs font-semibold text-zinc-700 dark:text-zinc-300">
                    Botones (uno por línea, máx. 3)
                  </label>
                  <textarea
                    rows={3}
                    value={(selectedStep.buttons || []).join('\n')}
                    onChange={(e) =>
                      handleUpdateStep(selectedStep.id, {
                        buttons: e.target.value.split('\n').slice(0, 3),
                      })
                    }
                    className="w-full px-3 py-2 rounded-xl bg-zinc-100 dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 text-xs text-zinc-900 dark:text-white focus:outline-none"
                  />
                  <p className="text-[10px] text-zinc-400">
                    Arrastra el punto derecho de cada botón en el lienzo para conectarlo a otro paso.
                  </p>
                </div>
              )}

              {selectedStep.type === 'list' && (
                <div className="space-y-3">
                  <div>
                    <label className="block text-xs font-semibold text-zinc-700 dark:text-zinc-300 mb-1">
                      Texto del botón de lista
                    </label>
                    <input
                      type="text"
                      value={selectedStep.listButtonText || ''}
                      onChange={(e) =>
                        handleUpdateStep(selectedStep.id, { listButtonText: e.target.value })
                      }
                      placeholder="Ver opciones"
                      className="w-full px-3 py-2 rounded-xl bg-zinc-100 dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 text-xs text-zinc-900 dark:text-white focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-zinc-700 dark:text-zinc-300 mb-1">
                      Opciones de lista (una por línea, máx. 10)
                    </label>
                    <textarea
                      rows={4}
                      value={(selectedStep.listItems || []).join('\n')}
                      onChange={(e) =>
                        handleUpdateStep(selectedStep.id, {
                          listItems: e.target.value.split('\n').slice(0, 10),
                        })
                      }
                      className="w-full px-3 py-2 rounded-xl bg-zinc-100 dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 text-xs text-zinc-900 dark:text-white focus:outline-none"
                    />
                    <p className="text-[10px] text-zinc-400 mt-1">
                      Cada opción tiene su propio conector derecho en el lienzo.
                    </p>
                  </div>
                </div>
              )}

              {selectedStep.type === 'typing' && (
                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <label className="text-xs font-semibold text-zinc-700 dark:text-zinc-300">
                      Duración de escribiendo (segundos)
                    </label>
                    <span className="text-xs font-bold text-amber-600 dark:text-amber-400 tabular-nums">
                      {selectedStep.typingSeconds || 3}s
                    </span>
                  </div>
                  <input
                    type="range"
                    min={1}
                    max={15}
                    value={selectedStep.typingSeconds || 3}
                    onChange={(e) =>
                      handleUpdateStep(selectedStep.id, {
                        typingSeconds: Number(e.target.value) || 3,
                      })
                    }
                    className="w-full accent-amber-500"
                  />
                  <p className="text-[10px] text-zinc-400">
                    Muestra el estado "escribiendo..." en tiempo real antes de enviar el siguiente paso conectado.
                  </p>
                </div>
              )}

              {selectedStep.type === 'ai_agent' && (
                <div>
                  <label className="block text-xs font-semibold text-zinc-700 dark:text-zinc-300 mb-1">
                    Instrucción para la IA
                  </label>
                  <textarea
                    rows={4}
                    value={selectedStep.aiPrompt || ''}
                    onChange={(e) =>
                      handleUpdateStep(selectedStep.id, { aiPrompt: e.target.value })
                    }
                    placeholder="Indica cómo debe responder el agente IA en este paso..."
                    className="w-full px-3 py-2 rounded-xl bg-zinc-100 dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 text-xs text-zinc-900 dark:text-white focus:outline-none resize-none"
                  />
                </div>
              )}

              {selectedStep.type === 'crm_tag' && (
                <div>
                  <label className="block text-xs font-semibold text-zinc-700 dark:text-zinc-300 mb-1">
                    Nombre de etiqueta CRM
                  </label>
                  <input
                    type="text"
                    value={selectedStep.crmTag || ''}
                    onChange={(e) => handleUpdateStep(selectedStep.id, { crmTag: e.target.value })}
                    placeholder="Ej: Cliente VIP, Cotización"
                    className="w-full px-3 py-2 rounded-xl bg-zinc-100 dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 text-xs text-zinc-900 dark:text-white focus:outline-none"
                  />
                </div>
              )}

              {selectedStep.type === 'location' && (
                <>
                  <div>
                    <label className="block text-xs font-semibold text-zinc-700 dark:text-zinc-300 mb-1">
                      Nombre del lugar
                    </label>
                    <input
                      type="text"
                      value={selectedStep.locationName || ''}
                      onChange={(e) =>
                        handleUpdateStep(selectedStep.id, { locationName: e.target.value })
                      }
                      className="w-full px-3 py-2 rounded-xl bg-zinc-100 dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 text-xs text-zinc-900 dark:text-white focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-zinc-700 dark:text-zinc-300 mb-1">
                      Dirección
                    </label>
                    <input
                      type="text"
                      value={selectedStep.locationAddress || ''}
                      onChange={(e) =>
                        handleUpdateStep(selectedStep.id, { locationAddress: e.target.value })
                      }
                      className="w-full px-3 py-2 rounded-xl bg-zinc-100 dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 text-xs text-zinc-900 dark:text-white focus:outline-none"
                    />
                  </div>
                </>
              )}

              {selectedStep.type === 'media' && (
                <>
                  <div>
                    <label className="block text-xs font-semibold text-zinc-700 dark:text-zinc-300 mb-1">
                      Tipo de archivo
                    </label>
                    <select
                      value={selectedStep.mediaType || 'image'}
                      onChange={(e) =>
                        handleUpdateStep(selectedStep.id, {
                          mediaType: e.target.value as AgentFlowStep['mediaType'],
                        })
                      }
                      className="w-full px-3 py-2 rounded-xl bg-zinc-100 dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 text-xs text-zinc-900 dark:text-white focus:outline-none"
                    >
                      <option value="image">Imagen</option>
                      <option value="video">Video</option>
                      <option value="audio">Audio</option>
                      <option value="document">Documento PDF</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-zinc-700 dark:text-zinc-300 mb-1">
                      Descripción / Pie de archivo
                    </label>
                    <input
                      type="text"
                      value={selectedStep.body}
                      onChange={(e) => handleUpdateStep(selectedStep.id, { body: e.target.value })}
                      placeholder="Carta actualizada 2026"
                      className="w-full px-3 py-2 rounded-xl bg-zinc-100 dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 text-xs text-zinc-900 dark:text-white focus:outline-none"
                    />
                  </div>
                </>
              )}
            </div>
          </aside>
        )}

        {/* ==================================================================
         * SIMULADOR EN VIVO DEL FLUJO
         * ================================================================== */}
        {simulatorOpen && (
          <aside className="w-80 sm:w-96 shrink-0 border-l border-zinc-200/80 dark:border-zinc-800 bg-white dark:bg-zinc-900 flex flex-col min-h-0 shadow-xl lg:shadow-none fixed lg:static inset-y-0 right-0 z-30">
            <div className="px-4 py-3 border-b border-zinc-200 dark:border-zinc-800 flex items-center justify-between gap-2">
              <div className="min-w-0">
                <p className="text-xs font-bold text-zinc-950 dark:text-white flex items-center gap-1.5">
                  <Play className="w-3.5 h-3.5 text-emerald-500" />
                  Simulador en Vivo
                </p>
                <p className="text-[10px] text-zinc-400 truncate">{activeFlow.name}</p>
              </div>
              <div className="flex items-center gap-1 shrink-0">
                <button
                  type="button"
                  onClick={() => setSimMessages([])}
                  className="p-1.5 rounded-lg text-zinc-400 hover:text-zinc-900 dark:hover:text-white hover:bg-zinc-100 dark:hover:bg-zinc-800"
                  title="Reiniciar simulación"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => setSimulatorOpen(false)}
                  className="p-1.5 rounded-lg text-zinc-400 hover:text-zinc-900 dark:hover:text-white hover:bg-zinc-100 dark:hover:bg-zinc-800"
                  aria-label="Cerrar simulador"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            <div className="flex-1 overflow-y-auto p-3.5 space-y-2.5 bg-zinc-50/70 dark:bg-zinc-950">
              {simMessages.length === 0 ? (
                <div className="p-5 text-center space-y-3">
                  <p className="text-xs text-zinc-500 dark:text-zinc-400">
                    Escribe un mensaje para probar cómo responde este flujo.
                  </p>
                  <button
                    type="button"
                    onClick={() =>
                      runSimulatorForText(activeFlow.keywords.split(',')[0]?.trim() || 'hola')
                    }
                    className="px-3.5 py-2 rounded-xl text-xs font-semibold text-white bg-indigo-600 hover:bg-indigo-700 whitespace-nowrap"
                  >
                    Probar disparador ("{activeFlow.keywords.split(',')[0]?.trim() || 'hola'}")
                  </button>
                </div>
              ) : (
                simMessages.map((m) => (
                  <div
                    key={m.id}
                    className={`flex flex-col ${m.sender === 'user' ? 'items-end' : 'items-start'}`}
                  >
                    {m.badge && (
                      <span className="text-[9px] font-bold text-zinc-400 mb-0.5 px-1">
                        {m.badge}
                      </span>
                    )}
                    <div
                      className={`max-w-[85%] rounded-2xl px-3 py-2 text-xs leading-relaxed ${
                        m.sender === 'user'
                          ? 'bg-indigo-600 text-white rounded-br-sm'
                          : 'bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 text-zinc-900 dark:text-zinc-100 rounded-bl-sm shadow-2xs'
                      }`}
                    >
                      <p>{m.text}</p>
                      {m.ctaLabel && (
                        <a
                          href={m.ctaUrl || '#'}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="mt-2 w-full py-1.5 px-3 rounded-xl bg-blue-600 text-white text-[11px] font-semibold flex items-center justify-center gap-1.5"
                        >
                          <ExternalLink className="w-3 h-3" />
                          <span>{m.ctaLabel}</span>
                        </a>
                      )}
                      {m.buttons && m.buttons.length > 0 && (
                        <div className="mt-2 flex flex-wrap gap-1">
                          {m.buttons.map((b, i) => (
                            <button
                              key={i}
                              type="button"
                              onClick={() => runSimulatorForText(b)}
                              className="px-2.5 py-1 rounded-lg bg-indigo-50 dark:bg-indigo-950/50 text-indigo-600 dark:text-indigo-300 text-[11px] font-semibold"
                            >
                              {b}
                            </button>
                          ))}
                        </div>
                      )}
                    </div>
                  </div>
                ))
              )}
            </div>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (!simInput.trim()) return;
                runSimulatorForText(simInput.trim());
                setSimInput('');
              }}
              className="p-3 border-t border-zinc-200 dark:border-zinc-800 flex items-center gap-2"
            >
              <input
                type="text"
                value={simInput}
                onChange={(e) => setSimInput(e.target.value)}
                placeholder="Escribe un mensaje de prueba..."
                className="flex-1 min-w-0 px-3 py-2 rounded-full bg-zinc-100 dark:bg-zinc-800 text-xs text-zinc-900 dark:text-white focus:outline-none"
              />
              <button
                type="submit"
                className="w-9 h-9 rounded-full text-white flex items-center justify-center shrink-0"
                style={{ backgroundColor: customization.primaryColor }}
                aria-label="Enviar al simulador"
              >
                <Send className="w-3.5 h-3.5" />
              </button>
            </form>
          </aside>
        )}
      </div>

      {/* ====================================================================
       * MODAL AGREGAR PASO AL FLUJO
       * ==================================================================== */}
      {insertAtIndex !== null && (
        <div
          className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => setInsertAtIndex(null)}
        >
          <div
            className="w-full max-w-lg rounded-2xl bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 shadow-2xl overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-5 py-4 border-b border-zinc-200 dark:border-zinc-800 flex items-center justify-between">
              <div>
                <h3 className="text-sm font-bold text-zinc-950 dark:text-white">
                  Agregar paso al flujo
                </h3>
                <p className="text-[11px] text-zinc-500 dark:text-zinc-400">
                  Elige qué acción ejecutará el Agente en el Paso {insertAtIndex + 1}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setInsertAtIndex(null)}
                className="p-1 rounded-lg text-zinc-400 hover:text-zinc-700 dark:hover:text-zinc-200"
                aria-label="Cerrar selector de paso"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-4 grid grid-cols-1 sm:grid-cols-2 gap-2.5 max-h-[65vh] overflow-y-auto">
              {(Object.values(STEP_TYPE_META) as StepTypeMeta[]).map((meta) => {
                const Icon = meta.icon;
                return (
                  <button
                    key={meta.type}
                    type="button"
                    onClick={() => handleInsertStep(meta.type)}
                    className="text-left p-3 rounded-xl border border-zinc-200/85 dark:border-zinc-800 hover:border-indigo-400 dark:hover:border-indigo-500 hover:bg-zinc-50 dark:hover:bg-zinc-800/60 transition-all flex items-start gap-3"
                  >
                    <span
                      className="w-9 h-9 rounded-xl flex items-center justify-center shrink-0"
                      style={{ backgroundColor: meta.iconBg, color: meta.iconColor }}
                    >
                      <Icon className="w-4 h-4" />
                    </span>
                    <div className="min-w-0">
                      <p className="text-xs font-bold text-zinc-950 dark:text-white">
                        {meta.badge}
                      </p>
                      <p className="text-[11px] text-zinc-500 dark:text-zinc-400 mt-0.5 leading-snug">
                        {meta.description}
                      </p>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}
        </>
      )}
    </div>
  );
};
