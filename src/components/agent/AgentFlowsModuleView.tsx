import React, { Suspense, useEffect, useMemo, useRef, useState } from 'react';
import { lazyWithRetry } from '../../utils/lazyWithRetry';
import { useSettings } from '../../context/SettingsContext';
import { useOrderCatalog } from '../../context/OrderCatalogContext';
import type { AgentFlowMetrics, WhatsAppModuleConfig } from '../../types/whatsapp';
import {
  WHATSAPP_CONFIG_KEY,
  buildWhatsAppCompanyProfile,
  buildWhatsAppEndpoint,
  loadWhatsAppConfig,
  saveWhatsAppConfig,
  serializeBranchesForWhatsAppAi,
  syncAgentFlowsToServer,
  syncWhatsAppConfigToServer,
} from '../../utils/whatsappService';
import { forcePersistKeyToServer, getAuthHeaders } from '../../utils/diskPersistence';
import { WhatsAppSimulatorDrawer } from '../whatsapp/WhatsAppSimulatorDrawer';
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
  RefreshCw,
  RotateCcw,
  SlidersHorizontal,
  Save,
  Send,
  Sparkles,
  Tag,
  Trash2,
  UserCheck,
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
  | 'condition'
  | 'wait_input'
  | 'wait_reply'
  | 'assign_agent'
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
  buttonUrls?: Record<string, string>;
  listButtonText?: string;
  listItems?: string[];
  listTargets?: Record<string, string>;
  listUrls?: Record<string, string>;
  typingSeconds?: number;
  waitTimeoutMinutes?: number;
  waitExpectedType?: 'text' | 'phone' | 'dni' | 'ruc' | 'email' | 'location';
  waitVariableName?: string;
  onReplyNextStepId?: string;
  onTimeoutNextStepId?: string;
  conditionField?: 'has_tag' | 'channel' | 'has_active_order' | 'is_registered' | 'cart_not_empty';
  conditionValue?: string;
  conditionTrueStepId?: string;
  conditionFalseStepId?: string;
  assignMode?: 'round_robin' | 'specific';
  assignAgentName?: string;
  mediaType?: 'image' | 'video' | 'audio' | 'document';
  mediaUrl?: string;
  mediaFilename?: string;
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
  wait_reply: {
    type: 'wait_reply',
    badge: 'Esperar Respuesta',
    defaultTitle: 'Esperar Respuesta',
    ribbonColor: '#0D9488',
    iconBg: 'rgba(13, 148, 136, 0.12)',
    iconColor: '#0F766E',
    description: 'Espera que el cliente responda (con 2 salidas: responde o vence tiempo).',
    icon: Clock,
  },
  wait_input: {
    type: 'wait_input',
    badge: 'Capturar Dato',
    defaultTitle: 'Capturar y Validar Dato',
    ribbonColor: '#0891B2',
    iconBg: 'rgba(8, 145, 178, 0.12)',
    iconColor: '#0E7490',
    description: 'Solicita y valida teléfono, DNI, RUC, correo o ubicación GPS en variable.',
    icon: Clock,
  },
  condition: {
    type: 'condition',
    badge: 'Condición Si / No',
    defaultTitle: 'Evaluar Condición',
    ribbonColor: '#10B981',
    iconBg: 'rgba(16, 185, 129, 0.12)',
    iconColor: '#059669',
    description: 'Bifurca el flujo según etiqueta, canal, pedido activo, cuenta o carrito.',
    icon: GitBranch,
  },
  assign_agent: {
    type: 'assign_agent',
    badge: 'Asignar Asesor',
    defaultTitle: 'Asignar Asesor',
    ribbonColor: '#0284C7',
    iconBg: 'rgba(2, 132, 199, 0.12)',
    iconColor: '#0369A1',
    description: 'Asigna el chat por Round Robin o a un asesor específico del equipo.',
    icon: UserCheck,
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
        ctaLabel: 'Abrir Carta',
        ctaUrl: '{{carta_url}}',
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

export const AgentFlowsModuleView: React.FC<AgentFlowsModuleViewProps> = ({
  onOpenMessages,
}) => {
  const { customization, tenants, companyInfo, geminiConfig, dispatchToast, openNoticeModal } = useSettings();
  const { products, orders } = useOrderCatalog();

  const [activeSubmodule, setActiveSubmodule] = useState<AgentSubmoduleId>('flows');
  const [simulatorOpen, setSimulatorOpen] = useState(false);

  const [flows, setFlows] = useState<AgentFlow[]>(loadInitialFlows);
  const [activeFlowId, setActiveFlowId] = useState<string>(() => loadInitialFlows()[0]?.id || DEFAULT_FLOWS[0].id);
  const [viewMode, setViewMode] = useState<'builder' | 'script' | 'metrics'>('builder');
  const [flowMetrics, setFlowMetrics] = useState<Record<string, AgentFlowMetrics>>({});
  const [isLoadingMetrics, setIsLoadingMetrics] = useState(false);

  const loadFlowMetrics = async () => {
    setIsLoadingMetrics(true);
    try {
      const cfg = loadWhatsAppConfig();
      const url = buildWhatsAppEndpoint(cfg.realtimeServerUrl, '/api/whatsapp/agent-flows/metrics');
      const res = await fetch(url, { headers: getAuthHeaders() });
      const data = await res.json();
      if (data?.ok && data?.metrics && typeof data.metrics === 'object') {
        setFlowMetrics(data.metrics as Record<string, AgentFlowMetrics>);
      }
    } catch {
      // silent fallback
    } finally {
      setIsLoadingMetrics(false);
    }
  };

  useEffect(() => {
    if (viewMode === 'metrics') {
      void loadFlowMetrics();
    }
  }, [viewMode]);
  const [flowsDropdownOpen, setFlowsDropdownOpen] = useState(false);
  const [triggerCardOpen, setTriggerCardOpen] = useState(false);

  // Step selection & insertion
  const [selectedStepId, setSelectedStepId] = useState<string | null>(null);
  const [insertAtIndex, setInsertAtIndex] = useState<number | null>(null);

  // Script tab state
  const [scriptText, setScriptText] = useState('');
  const [scriptError, setScriptError] = useState<string | null>(null);

  // Unified simulator & AI Agent tab state (shared engine with Flujos, Agente IA & real WhatsApp)
  const [waConfigForSim, setWaConfigForSim] = useState<WhatsAppModuleConfig>(() => loadWhatsAppConfig());
  const waAutoSyncTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (waAutoSyncTimerRef.current) {
        window.clearTimeout(waAutoSyncTimerRef.current);
      }
    };
  }, []);

  useEffect(() => {
    if (simulatorOpen || activeSubmodule === 'wa_ai') {
      setWaConfigForSim(loadWhatsAppConfig());
    }
  }, [activeSubmodule, simulatorOpen]);

  // Hidratar flujos y configuración WhatsApp en vivo cuando MySQL / otro navegador sincronice
  useEffect(() => {
    const refreshFromStorage = () => {
      const fresh = loadInitialFlows();
      setFlows(fresh);
      setActiveFlowId((curr) => (fresh.some((f) => f.id === curr) ? curr : fresh[0]?.id || DEFAULT_FLOWS[0].id));
    };
    const refreshWaConfig = () => {
      setWaConfigForSim(loadWhatsAppConfig());
    };
    const onStorage = (ev: StorageEvent) => {
      if (!ev.key || ev.key === STORAGE_KEY) refreshFromStorage();
      if (!ev.key || ev.key === WHATSAPP_CONFIG_KEY) refreshWaConfig();
    };
    const onServerSync = (ev: Event) => {
      const detail = (ev as CustomEvent)?.detail;
      if (!detail?.key || detail.key === STORAGE_KEY) refreshFromStorage();
      if (!detail?.key || detail.key === WHATSAPP_CONFIG_KEY) refreshWaConfig();
    };
    const onHydrated = () => {
      refreshFromStorage();
      refreshWaConfig();
    };
    window.addEventListener('storage', onStorage);
    window.addEventListener('kh-server-sync', onServerSync);
    window.addEventListener('kh-storage-hydrated', onHydrated);
    return () => {
      window.removeEventListener('storage', onStorage);
      window.removeEventListener('kh-server-sync', onServerSync);
      window.removeEventListener('kh-storage-hydrated', onHydrated);
    };
  }, []);

  const handleSyncWaConfigFromSim = (nextConfig: WhatsAppModuleConfig) => {
    void syncWhatsAppConfigToServer({
      config: nextConfig,
      products,
      branches: serializeBranchesForWhatsAppAi(tenants),
      orders,
      geminiConfig: {
        apiKey: geminiConfig.apiKey,
        defaultModel: geminiConfig.defaultModel,
        temperature: geminiConfig.temperature,
      },
      brandName: customization.appName,
      companyProfile: buildWhatsAppCompanyProfile(companyInfo, customization),
    });
  };

  const handleUpdateWaConfigFromSim = (
    updater: (prev: WhatsAppModuleConfig) => WhatsAppModuleConfig
  ) => {
    setWaConfigForSim((prev) => {
      const saved = saveWhatsAppConfig(updater(prev));
      void forcePersistKeyToServer(WHATSAPP_CONFIG_KEY, JSON.stringify(saved)).catch(() => null);
      if (waAutoSyncTimerRef.current) {
        window.clearTimeout(waAutoSyncTimerRef.current);
      }
      waAutoSyncTimerRef.current = window.setTimeout(() => {
        handleSyncWaConfigFromSim(saved);
      }, 600);
      return saved;
    });
  };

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

  const handleSaveFlows = async () => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(flows));
    } catch {
      // Si hay imágenes/videos grandes en base64 que superan cuota de localStorage, igual sincronizamos con el servidor
    }
    const origin =
      typeof window !== 'undefined' && window.location?.origin && /^https?:\/\//i.test(window.location.origin)
        ? window.location.origin.replace(/\/+$/, '')
        : '';
    const flowsForServer = flows.map((f) => ({
      ...f,
      steps: f.steps.map((st) =>
        st.mediaUrl && st.mediaUrl.startsWith('/') && origin
          ? { ...st, mediaUrl: `${origin}${st.mediaUrl}` }
          : st
      ),
    }));
    const waCfg = loadWhatsAppConfig();
    const syncRes = await syncAgentFlowsToServer({
      flows: flowsForServer,
      serverBaseUrl: waCfg.realtimeServerUrl,
    });
    if (syncRes.ok) {
      dispatchToast(
        'Flujo guardado',
        `"${activeFlow?.name}" guardado y sincronizado (${activeFlow?.isDraft ? 'Borrador' : 'Publicado'}).`,
        'success'
      );
    } else {
      dispatchToast(
        'Error al sincronizar flujo',
        syncRes.error || 'No se pudo enviar el flujo al servidor. Intenta con un archivo más liviano o URL pública.',
        'warning'
      );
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
          ? 'Para una atención más rápida haz tu pedido por nuestra Carta 👇'
          : type === 'buttons'
          ? 'Elige una de las siguientes opciones:'
          : type === 'list'
          ? 'Selecciona una opción de la lista:'
          : type === 'handoff'
          ? 'Te estamos transfiriendo con un asesor humano en este momento.'
          : '',
      ...(type === 'cta_url' ? { ctaLabel: 'Abrir Carta', ctaUrl: '{{carta_url}}' } : {}),
      ...(type === 'buttons' ? { buttons: ['Opción 1', 'Opción 2'] } : {}),
      ...(type === 'list'
        ? { listButtonText: 'Ver opciones', listItems: ['Opción A', 'Opción B'] }
        : {}),
      ...(type === 'wait_reply' || type === 'wait_input'
        ? { waitTimeoutMinutes: 15, waitExpectedType: type === 'wait_input' ? 'phone' : 'text', waitVariableName: type === 'wait_input' ? 'dato' : '' }
        : {}),
      ...(type === 'condition'
        ? { conditionField: 'has_tag', conditionValue: 'VIP' }
        : {}),
      ...(type === 'assign_agent'
        ? { assignMode: 'round_robin', assignAgentName: '' }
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
              className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full text-xs font-semibold transition-all whitespace-nowrap shrink-0 ${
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
          {/* Dropdown Flujos M3 */}
          <div className="relative">
            <button
              type="button"
              onClick={() => setFlowsDropdownOpen((o) => !o)}
              className="inline-flex items-center gap-2 h-9 px-3.5 rounded-full bg-zinc-100/90 dark:bg-zinc-800 border border-zinc-200/80 dark:border-zinc-700 text-xs font-semibold text-zinc-900 dark:text-white hover:bg-zinc-200/70 dark:hover:bg-zinc-700 transition-colors whitespace-nowrap"
            >
              <Layers className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400" />
              <span>Flujos</span>
              <span className="px-1.5 py-0.5 rounded-full bg-white dark:bg-zinc-900 text-[10px] font-bold tabular-nums shadow-2xs">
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

          {/* Nombre Editable del Flujo M3 */}
          <input
            type="text"
            value={activeFlow.name}
            onChange={(e) => updateActiveFlow((f) => ({ ...f, name: e.target.value }))}
            aria-label="Nombre del flujo"
            className="h-9 px-4 rounded-full bg-zinc-100/80 dark:bg-zinc-800/80 border border-transparent focus:border-indigo-400 focus:ring-2 focus:ring-indigo-500/20 focus:bg-white dark:focus:bg-zinc-900 text-xs font-bold text-zinc-900 dark:text-white focus:outline-none min-w-[190px] sm:min-w-[230px] transition-all"
          />

          {/* Switch Builder / Script / Métricas */}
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
            <button
              type="button"
              onClick={() => setViewMode('metrics')}
              className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold transition-all whitespace-nowrap ${
                viewMode === 'metrics'
                  ? 'bg-indigo-100 dark:bg-indigo-500/25 text-indigo-700 dark:text-indigo-300 shadow-2xs'
                  : 'text-zinc-500 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-white'
              }`}
            >
              <BarChart3 className="w-3.5 h-3.5" />
              <span>Métricas</span>
            </button>
          </div>
        </div>

        {/* Derecha: Switch M3 Publicado/Borrador + Guardar + Eliminar */}
        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            role="switch"
            aria-checked={!activeFlow.isDraft}
            onClick={() => updateActiveFlow((f) => ({ ...f, isDraft: !f.isDraft }))}
            className={`inline-flex items-center gap-2 h-9 pl-3 pr-1.5 rounded-full border text-xs font-semibold transition-all whitespace-nowrap shrink-0 ${
              !activeFlow.isDraft
                ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-800 dark:text-emerald-200'
                : 'bg-zinc-100/90 dark:bg-zinc-800 border-zinc-200/80 dark:border-zinc-700 text-zinc-600 dark:text-zinc-300'
            }`}
          >
            <span className="inline-flex items-center gap-1.5">
              <span
                className={`w-1.5 h-1.5 rounded-full ${
                  !activeFlow.isDraft ? 'bg-emerald-500' : 'bg-zinc-400'
                }`}
              />
              {activeFlow.isDraft ? 'Borrador' : 'Publicado'}
            </span>
            <span
              className={`relative inline-flex items-center w-10 h-5 rounded-full transition-colors ${
                !activeFlow.isDraft ? 'bg-emerald-500' : 'bg-zinc-300 dark:bg-zinc-700'
              }`}
            >
              <span
                className={`w-4 h-4 rounded-full bg-white shadow-xs transition-transform ${
                  !activeFlow.isDraft ? 'translate-x-[22px]' : 'translate-x-0.5'
                }`}
              />
            </span>
          </button>

          <button
            type="button"
            onClick={handleSaveFlows}
            className="inline-flex items-center gap-1.5 h-9 px-4 rounded-full text-xs font-semibold text-white bg-indigo-600 hover:bg-indigo-700 shadow-sm active:scale-[0.97] transition-all whitespace-nowrap shrink-0"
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
        ) : viewMode === 'metrics' ? (
          <div className="flex-1 overflow-y-auto p-4 sm:p-6">
            <div className="max-w-6xl mx-auto rounded-3xl bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 shadow-xs overflow-hidden">
              <div className="px-5 py-4 border-b border-zinc-100 dark:border-zinc-800 flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h3 className="text-sm font-bold text-zinc-950 dark:text-white flex items-center gap-2">
                    <BarChart3 className="w-4 h-4 text-indigo-600 dark:text-indigo-400" />
                    Métricas de Flujos (Estilo Kommo)
                  </h3>
                  <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5">
                    Lanzamientos, sesiones activas y conversiones reales reportadas por el servidor.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => void loadFlowMetrics()}
                  disabled={isLoadingMetrics}
                  className="inline-flex items-center gap-1.5 h-9 px-4 rounded-full text-xs font-semibold bg-zinc-100 dark:bg-zinc-800 text-zinc-700 dark:text-zinc-200 hover:bg-zinc-200/80 dark:hover:bg-zinc-700 disabled:opacity-50 whitespace-nowrap shrink-0 transition-colors"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${isLoadingMetrics ? 'animate-spin' : ''}`} />
                  Actualizar
                </button>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-zinc-100 dark:border-zinc-800 text-[10px] font-bold uppercase tracking-wider text-zinc-500 dark:text-zinc-400 bg-zinc-50/70 dark:bg-zinc-950/40">
                      <th className="px-5 py-3">Nombre</th>
                      <th className="px-4 py-3">Canal</th>
                      <th className="px-4 py-3">Disparador</th>
                      <th className="px-4 py-3 text-right">Lanzamientos</th>
                      <th className="px-4 py-3 text-right">Sesiones activas</th>
                      <th className="px-4 py-3 text-right">Derivaciones</th>
                      <th className="px-4 py-3 text-right">Conversión</th>
                      <th className="px-4 py-3">Estado</th>
                      <th className="px-5 py-3 text-right">Acción</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-zinc-100 dark:divide-zinc-800 text-xs">
                    {flows.map((f) => {
                      const m = flowMetrics[f.id] || {
                        flowId: f.id,
                        launches: 0,
                        activeSessions: 0,
                        completions: 0,
                        conversions: 0,
                        handoffs: 0,
                      };
                      const convPct = m.launches > 0 ? ((m.conversions / m.launches) * 100).toFixed(1) : '0.0';
                      const chLabel =
                        f.channel === 'all'
                          ? 'WA / FB / IG'
                          : f.channel === 'whatsapp'
                            ? 'WhatsApp'
                            : f.channel === 'facebook'
                              ? 'Messenger'
                              : 'Instagram';
                      return (
                        <tr
                          key={f.id}
                          className="hover:bg-zinc-50/80 dark:hover:bg-zinc-800/40 transition-colors"
                        >
                          <td className="px-5 py-3.5 font-bold text-zinc-900 dark:text-white whitespace-nowrap">
                            {f.name}
                          </td>
                          <td className="px-4 py-3.5">
                            <span className="inline-flex px-2.5 py-0.5 rounded-full bg-zinc-100 dark:bg-zinc-800 text-[11px] font-medium text-zinc-700 dark:text-zinc-300 whitespace-nowrap">
                              {chLabel}
                            </span>
                          </td>
                          <td className="px-4 py-3.5 text-zinc-600 dark:text-zinc-300 whitespace-nowrap">
                            {f.trigger}
                          </td>
                          <td className="px-4 py-3.5 text-right font-mono font-semibold text-zinc-900 dark:text-white">
                            {m.launches}
                          </td>
                          <td className="px-4 py-3.5 text-right font-mono font-semibold text-teal-600 dark:text-teal-400">
                            {m.activeSessions}
                          </td>
                          <td className="px-4 py-3.5 text-right font-mono font-semibold text-amber-600 dark:text-amber-400">
                            {m.handoffs}
                          </td>
                          <td className="px-4 py-3.5 text-right font-mono font-bold text-emerald-600 dark:text-emerald-400">
                            {convPct}%
                          </td>
                          <td className="px-4 py-3.5">
                            <span
                              className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-semibold whitespace-nowrap ${
                                f.isDraft
                                  ? 'bg-zinc-100 dark:bg-zinc-800 text-zinc-600 dark:text-zinc-300'
                                  : 'bg-emerald-500/12 text-emerald-700 dark:text-emerald-300'
                              }`}
                            >
                              <span
                                className={`w-1.5 h-1.5 rounded-full ${
                                  f.isDraft ? 'bg-zinc-400' : 'bg-emerald-500'
                                }`}
                              />
                              {f.isDraft ? 'Borrador' : 'Publicado'}
                            </span>
                          </td>
                          <td className="px-5 py-3.5 text-right">
                            <button
                              type="button"
                              onClick={() => {
                                setActiveFlowId(f.id);
                                setSelectedStepId(null);
                                setViewMode('builder');
                              }}
                              className="inline-flex items-center gap-1 h-8 px-3 rounded-full text-[11px] font-semibold bg-indigo-500/10 text-indigo-700 dark:text-indigo-300 hover:bg-indigo-500/20 whitespace-nowrap transition-colors"
                            >
                              Abrir
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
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
         * INSPECTOR FLOTANTE M3 DE PASO SELECCIONADO (4 ESQUINAS REDONDEADAS)
         * ================================================================== */}
        {selectedStep && (
          <aside className="absolute top-3 right-3 bottom-20 z-30 w-[calc(100%-1.5rem)] max-w-[360px] rounded-3xl border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 flex flex-col min-h-0 shadow-[0_20px_50px_rgba(0,0,0,0.28)] overflow-hidden">
            <div className="px-4 py-3.5 border-b border-zinc-100 dark:border-zinc-800 flex items-center justify-between gap-2">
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
                  className="w-8 h-8 rounded-full inline-flex items-center justify-center bg-zinc-100 dark:bg-zinc-800 text-zinc-500 hover:text-zinc-900 dark:hover:text-white hover:bg-zinc-200/80 dark:hover:bg-zinc-700 transition-colors"
                  title="Subir paso"
                >
                  <ArrowUp className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => handleMoveStep(selectedStep.id, 'down')}
                  className="w-8 h-8 rounded-full inline-flex items-center justify-center bg-zinc-100 dark:bg-zinc-800 text-zinc-500 hover:text-zinc-900 dark:hover:text-white hover:bg-zinc-200/80 dark:hover:bg-zinc-700 transition-colors"
                  title="Bajar paso"
                >
                  <ArrowDown className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => setSelectedStepId(null)}
                  className="w-8 h-8 rounded-full inline-flex items-center justify-center bg-zinc-100 dark:bg-zinc-800 text-zinc-500 hover:text-zinc-900 dark:hover:text-white hover:bg-zinc-200/80 dark:hover:bg-zinc-700 transition-colors"
                  aria-label="Cerrar editor de paso"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            <div className="flex-1 overflow-y-auto p-4 space-y-4 no-scrollbar">
              <div>
                <label className="block text-xs font-semibold text-zinc-700 dark:text-zinc-300 mb-1.5">
                  Título del paso
                </label>
                <input
                  type="text"
                  value={selectedStep.title}
                  onChange={(e) => handleUpdateStep(selectedStep.id, { title: e.target.value })}
                  className="w-full h-10 px-3.5 rounded-2xl bg-zinc-100 dark:bg-zinc-800 border border-zinc-300 dark:border-zinc-700 text-xs font-medium text-zinc-950 dark:text-white focus:bg-white dark:focus:bg-zinc-900 focus:outline-none focus:ring-2 focus:ring-indigo-500/25 focus:border-indigo-500 transition-all"
                />
              </div>

              {(selectedStep.type === 'text' ||
                selectedStep.type === 'cta_url' ||
                selectedStep.type === 'buttons' ||
                selectedStep.type === 'list' ||
                selectedStep.type === 'handoff') && (
                <div>
                  <label className="block text-xs font-semibold text-zinc-700 dark:text-zinc-300 mb-1.5">
                    Mensaje del bot
                  </label>
                  <textarea
                    rows={4}
                    value={selectedStep.body}
                    onChange={(e) => handleUpdateStep(selectedStep.id, { body: e.target.value })}
                    className="w-full px-3.5 py-2.5 rounded-2xl bg-zinc-100 dark:bg-zinc-800 border border-zinc-300 dark:border-zinc-700 text-xs font-medium text-zinc-950 dark:text-white focus:bg-white dark:focus:bg-zinc-900 focus:outline-none focus:ring-2 focus:ring-indigo-500/25 focus:border-indigo-500 transition-all resize-none"
                  />
                </div>
              )}

              {selectedStep.type === 'cta_url' && (
                <>
                  <div>
                    <label className="block text-xs font-semibold text-zinc-700 dark:text-zinc-300 mb-1.5">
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
                      className="w-full h-10 px-3.5 rounded-2xl bg-zinc-100 dark:bg-zinc-800 border border-zinc-300 dark:border-zinc-700 text-xs font-medium text-zinc-950 dark:text-white focus:bg-white dark:focus:bg-zinc-900 focus:outline-none focus:ring-2 focus:ring-indigo-500/25 focus:border-indigo-500 transition-all"
                    />
                  </div>
                  <div>
                    <div className="flex items-center justify-between mb-1.5">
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
                        className="text-[10px] font-bold px-2.5 py-0.5 rounded-full bg-indigo-500/12 text-indigo-700 dark:text-indigo-300 hover:bg-indigo-500/20 transition-colors"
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
                      className="w-full h-10 px-3.5 rounded-2xl bg-zinc-100 dark:bg-zinc-800 border border-zinc-300 dark:border-zinc-700 text-xs font-medium text-zinc-950 dark:text-white focus:bg-white dark:focus:bg-zinc-900 focus:outline-none focus:ring-2 focus:ring-indigo-500/25 focus:border-indigo-500 transition-all"
                    />
                    <p className="mt-1 text-[10px] text-zinc-500 dark:text-zinc-400 leading-snug">
                      Se envía como botón nativo dentro de WhatsApp. Cualquier link suelto en la cabecera o texto se limpia automáticamente.
                    </p>
                  </div>
                </>
              )}

              {selectedStep.type === 'buttons' && (() => {
                const btns = selectedStep.buttons || [];
                const targets = selectedStep.buttonTargets || {};
                const urls = selectedStep.buttonUrls || {};
                const otherSteps = activeFlow.steps.filter((s) => s.id !== selectedStep.id);

                const handleAddButton = () => {
                  if (btns.length >= 3) return;
                  handleUpdateStep(selectedStep.id, {
                    buttons: [...btns, `Opción ${btns.length + 1}`],
                  });
                };

                const handleRemoveButton = (idx: number) => {
                  const nextBtns = btns.filter((_, i) => i !== idx);
                  const nextTargets: Record<string, string> = {};
                  const nextUrls: Record<string, string> = {};
                  nextBtns.forEach((_, newIdx) => {
                    const oldIdx = newIdx >= idx ? newIdx + 1 : newIdx;
                    if (targets[String(oldIdx)]) nextTargets[String(newIdx)] = targets[String(oldIdx)];
                    if (urls[String(oldIdx)]) nextUrls[String(newIdx)] = urls[String(oldIdx)];
                  });
                  handleUpdateStep(selectedStep.id, {
                    buttons: nextBtns,
                    buttonTargets: nextTargets,
                    buttonUrls: nextUrls,
                  });
                };

                const setButtonMode = (idx: number, mode: 'step' | 'url') => {
                  const nextTargets = { ...targets };
                  const nextUrls = { ...urls };
                  if (mode === 'url') {
                    delete nextTargets[String(idx)];
                    if (nextUrls[String(idx)] === undefined) nextUrls[String(idx)] = '';
                  } else {
                    delete nextUrls[String(idx)];
                  }
                  handleUpdateStep(selectedStep.id, {
                    buttonTargets: nextTargets,
                    buttonUrls: nextUrls,
                  });
                };

                return (
                  <div className="space-y-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <label className="block text-xs font-semibold text-zinc-700 dark:text-zinc-300">
                        Botones rápidos ({btns.length}/3)
                      </label>
                      <button
                        type="button"
                        onClick={handleAddButton}
                        disabled={btns.length >= 3}
                        className="inline-flex items-center gap-1 h-7 px-3 rounded-full text-[11px] font-semibold bg-indigo-600 hover:bg-indigo-700 text-white disabled:opacity-40 whitespace-nowrap shrink-0 transition-all"
                      >
                        <Plus className="w-3 h-3" />
                        Agregar
                      </button>
                    </div>

                    <div className="space-y-2.5">
                      {btns.map((label, idx) => {
                        const isUrlMode = Object.prototype.hasOwnProperty.call(urls, String(idx));
                        return (
                          <div
                            key={idx}
                            className="p-3 rounded-2xl bg-zinc-50 dark:bg-zinc-800/70 border border-zinc-200 dark:border-zinc-700 space-y-2"
                          >
                            <div className="flex items-center gap-2">
                              <span className="w-5 h-5 rounded-full bg-indigo-500/15 text-indigo-700 dark:text-indigo-300 text-[10px] font-bold inline-flex items-center justify-center shrink-0">
                                {idx + 1}
                              </span>
                              <input
                                type="text"
                                maxLength={20}
                                value={label}
                                onChange={(e) => {
                                  const nextBtns = [...btns];
                                  nextBtns[idx] = e.target.value;
                                  handleUpdateStep(selectedStep.id, { buttons: nextBtns });
                                }}
                                placeholder="Nombre del botón (máx. 20)"
                                className="flex-1 h-9 px-3 rounded-xl bg-white dark:bg-zinc-900 border border-zinc-300 dark:border-zinc-700 text-xs font-medium text-zinc-950 dark:text-white focus:outline-none focus:ring-2 focus:ring-indigo-500/25 focus:border-indigo-500"
                              />
                              <button
                                type="button"
                                onClick={() => handleRemoveButton(idx)}
                                title="Eliminar botón"
                                className="w-8 h-8 rounded-full inline-flex items-center justify-center text-zinc-400 hover:text-rose-500 hover:bg-rose-500/10 transition-colors shrink-0"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>

                            {/* Selector M3 de acción: Conectar paso vs Enlace URL */}
                            <div className="grid grid-cols-2 gap-1 p-0.5 rounded-full bg-zinc-200/70 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-700">
                              <button
                                type="button"
                                onClick={() => setButtonMode(idx, 'step')}
                                className={`h-7 rounded-full text-[11px] font-semibold transition-all whitespace-nowrap ${
                                  !isUrlMode
                                    ? 'bg-white dark:bg-zinc-800 text-indigo-700 dark:text-indigo-300 shadow-2xs'
                                    : 'text-zinc-500 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-white'
                                }`}
                              >
                                Conectar paso
                              </button>
                              <button
                                type="button"
                                onClick={() => setButtonMode(idx, 'url')}
                                className={`h-7 rounded-full text-[11px] font-semibold transition-all whitespace-nowrap ${
                                  isUrlMode
                                    ? 'bg-white dark:bg-zinc-800 text-indigo-700 dark:text-indigo-300 shadow-2xs'
                                    : 'text-zinc-500 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-white'
                                }`}
                              >
                                Enlace URL
                              </button>
                            </div>

                            {!isUrlMode ? (
                              <div className="relative">
                                <select
                                  value={targets[String(idx)] || ''}
                                  onChange={(e) => {
                                    const nextTargets = { ...targets };
                                    if (e.target.value) nextTargets[String(idx)] = e.target.value;
                                    else delete nextTargets[String(idx)];
                                    handleUpdateStep(selectedStep.id, { buttonTargets: nextTargets });
                                  }}
                                  className="w-full h-9 pl-3 pr-8 rounded-xl bg-white dark:bg-zinc-900 border border-zinc-300 dark:border-zinc-700 text-xs font-medium text-zinc-950 dark:text-white appearance-none focus:outline-none focus:ring-2 focus:ring-indigo-500/25 cursor-pointer"
                                >
                                  <option value="" className="bg-white dark:bg-zinc-900 text-zinc-900 dark:text-white">
                                    Sin paso conectado
                                  </option>
                                  {otherSteps.map((s) => (
                                    <option
                                      key={s.id}
                                      value={s.id}
                                      className="bg-white dark:bg-zinc-900 text-zinc-900 dark:text-white"
                                    >
                                      {s.title || STEP_TYPE_META[s.type].badge}
                                    </option>
                                  ))}
                                </select>
                                <ChevronDown className="w-3.5 h-3.5 text-zinc-400 pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2" />
                              </div>
                            ) : (
                              <div className="space-y-1.5">
                                <input
                                  type="url"
                                  value={urls[String(idx)] || ''}
                                  onChange={(e) =>
                                    handleUpdateStep(selectedStep.id, {
                                      buttonUrls: { ...urls, [String(idx)]: e.target.value },
                                    })
                                  }
                                  placeholder="https://tuempresa.com/carta"
                                  className="w-full h-9 px-3 rounded-xl bg-white dark:bg-zinc-900 border border-zinc-300 dark:border-zinc-700 text-xs font-medium text-zinc-950 dark:text-white focus:outline-none focus:ring-2 focus:ring-indigo-500/25 focus:border-indigo-500"
                                />
                                <div className="flex flex-wrap gap-1">
                                  {['{{carta_url}}', '{{link_tienda}}'].map((v) => (
                                    <button
                                      key={v}
                                      type="button"
                                      onClick={() =>
                                        handleUpdateStep(selectedStep.id, {
                                          buttonUrls: { ...urls, [String(idx)]: v },
                                        })
                                      }
                                      className="text-[10px] font-mono font-semibold px-2 py-0.5 rounded-full bg-indigo-500/10 text-indigo-700 dark:text-indigo-300 hover:bg-indigo-500/20 transition-colors"
                                    >
                                      {v}
                                    </button>
                                  ))}
                                </div>
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>

                    <p className="text-[10px] text-zinc-500 dark:text-zinc-400 leading-snug">
                      También puedes arrastrar el punto derecho de cada botón en el lienzo para conectarlo visualmente.
                    </p>
                  </div>
                );
              })()}

              {selectedStep.type === 'list' && (() => {
                const items = selectedStep.listItems || [];
                const targets = selectedStep.listTargets || {};
                const urls = selectedStep.listUrls || {};
                const otherSteps = activeFlow.steps.filter((s) => s.id !== selectedStep.id);

                const handleAddItem = () => {
                  if (items.length >= 10) return;
                  handleUpdateStep(selectedStep.id, {
                    listItems: [...items, `Opción ${items.length + 1}`],
                  });
                };

                const handleRemoveItem = (idx: number) => {
                  const nextItems = items.filter((_, i) => i !== idx);
                  const nextTargets: Record<string, string> = {};
                  const nextUrls: Record<string, string> = {};
                  nextItems.forEach((_, newIdx) => {
                    const oldIdx = newIdx >= idx ? newIdx + 1 : newIdx;
                    if (targets[String(oldIdx)]) nextTargets[String(newIdx)] = targets[String(oldIdx)];
                    if (urls[String(oldIdx)]) nextUrls[String(newIdx)] = urls[String(oldIdx)];
                  });
                  handleUpdateStep(selectedStep.id, {
                    listItems: nextItems,
                    listTargets: nextTargets,
                    listUrls: nextUrls,
                  });
                };

                const setItemMode = (idx: number, mode: 'step' | 'url') => {
                  const nextTargets = { ...targets };
                  const nextUrls = { ...urls };
                  if (mode === 'url') {
                    delete nextTargets[String(idx)];
                    if (nextUrls[String(idx)] === undefined) nextUrls[String(idx)] = '';
                  } else {
                    delete nextUrls[String(idx)];
                  }
                  handleUpdateStep(selectedStep.id, {
                    listTargets: nextTargets,
                    listUrls: nextUrls,
                  });
                };

                return (
                  <div className="space-y-3">
                    <div>
                      <label className="block text-xs font-semibold text-zinc-700 dark:text-zinc-300 mb-1.5">
                        Texto del botón de lista (máx. 20)
                      </label>
                      <input
                        type="text"
                        maxLength={20}
                        value={selectedStep.listButtonText || ''}
                        onChange={(e) =>
                          handleUpdateStep(selectedStep.id, { listButtonText: e.target.value })
                        }
                        placeholder="Ver opciones"
                        className="w-full h-10 px-3.5 rounded-2xl bg-zinc-100 dark:bg-zinc-800 border border-zinc-300 dark:border-zinc-700 text-xs font-medium text-zinc-950 dark:text-white focus:bg-white dark:focus:bg-zinc-900 focus:outline-none focus:ring-2 focus:ring-indigo-500/25 focus:border-indigo-500 transition-all"
                      />
                    </div>

                    <div className="space-y-2.5">
                      <div className="flex items-center justify-between gap-2">
                        <label className="block text-xs font-semibold text-zinc-700 dark:text-zinc-300">
                          Opciones de lista ({items.length}/10)
                        </label>
                        <button
                          type="button"
                          onClick={handleAddItem}
                          disabled={items.length >= 10}
                          className="inline-flex items-center gap-1 h-7 px-3 rounded-full text-[11px] font-semibold bg-indigo-600 hover:bg-indigo-700 text-white disabled:opacity-40 whitespace-nowrap shrink-0 transition-all"
                        >
                          <Plus className="w-3 h-3" />
                          Agregar
                        </button>
                      </div>

                      <div className="space-y-2.5">
                        {items.map((label, idx) => {
                          const isUrlMode = Object.prototype.hasOwnProperty.call(urls, String(idx));
                          return (
                            <div
                              key={idx}
                              className="p-3 rounded-2xl bg-zinc-50 dark:bg-zinc-800/70 border border-zinc-200 dark:border-zinc-700 space-y-2"
                            >
                              <div className="flex items-center gap-2">
                                <span className="w-5 h-5 rounded-full bg-indigo-500/15 text-indigo-700 dark:text-indigo-300 text-[10px] font-bold inline-flex items-center justify-center shrink-0">
                                  {idx + 1}
                                </span>
                                <input
                                  type="text"
                                  maxLength={24}
                                  value={label}
                                  onChange={(e) => {
                                    const nextItems = [...items];
                                    nextItems[idx] = e.target.value;
                                    handleUpdateStep(selectedStep.id, { listItems: nextItems });
                                  }}
                                  placeholder="Nombre de la opción (máx. 24)"
                                  className="flex-1 h-9 px-3 rounded-xl bg-white dark:bg-zinc-900 border border-zinc-300 dark:border-zinc-700 text-xs font-medium text-zinc-950 dark:text-white focus:outline-none focus:ring-2 focus:ring-indigo-500/25 focus:border-indigo-500"
                                />
                                <button
                                  type="button"
                                  onClick={() => handleRemoveItem(idx)}
                                  title="Eliminar opción"
                                  className="w-8 h-8 rounded-full inline-flex items-center justify-center text-zinc-400 hover:text-rose-500 hover:bg-rose-500/10 transition-colors shrink-0"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              </div>

                              <div className="grid grid-cols-2 gap-1 p-0.5 rounded-full bg-zinc-200/70 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-700">
                                <button
                                  type="button"
                                  onClick={() => setItemMode(idx, 'step')}
                                  className={`h-7 rounded-full text-[11px] font-semibold transition-all whitespace-nowrap ${
                                    !isUrlMode
                                      ? 'bg-white dark:bg-zinc-800 text-indigo-700 dark:text-indigo-300 shadow-2xs'
                                      : 'text-zinc-500 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-white'
                                  }`}
                                >
                                  Conectar paso
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setItemMode(idx, 'url')}
                                  className={`h-7 rounded-full text-[11px] font-semibold transition-all whitespace-nowrap ${
                                    isUrlMode
                                      ? 'bg-white dark:bg-zinc-800 text-indigo-700 dark:text-indigo-300 shadow-2xs'
                                      : 'text-zinc-500 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-white'
                                  }`}
                                >
                                  Enlace URL
                                </button>
                              </div>

                              {!isUrlMode ? (
                                <div className="relative">
                                  <select
                                    value={targets[String(idx)] || ''}
                                    onChange={(e) => {
                                      const nextTargets = { ...targets };
                                      if (e.target.value) nextTargets[String(idx)] = e.target.value;
                                      else delete nextTargets[String(idx)];
                                      handleUpdateStep(selectedStep.id, { listTargets: nextTargets });
                                    }}
                                    className="w-full h-9 pl-3 pr-8 rounded-xl bg-white dark:bg-zinc-900 border border-zinc-300 dark:border-zinc-700 text-xs font-medium text-zinc-950 dark:text-white appearance-none focus:outline-none focus:ring-2 focus:ring-indigo-500/25 cursor-pointer"
                                  >
                                    <option value="" className="bg-white dark:bg-zinc-900 text-zinc-900 dark:text-white">
                                      Sin paso conectado
                                    </option>
                                    {otherSteps.map((s) => (
                                      <option
                                        key={s.id}
                                        value={s.id}
                                        className="bg-white dark:bg-zinc-900 text-zinc-900 dark:text-white"
                                      >
                                        {s.title || STEP_TYPE_META[s.type].badge}
                                      </option>
                                    ))}
                                  </select>
                                  <ChevronDown className="w-3.5 h-3.5 text-zinc-400 pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2" />
                                </div>
                              ) : (
                                <div className="space-y-1.5">
                                  <input
                                    type="url"
                                    value={urls[String(idx)] || ''}
                                    onChange={(e) =>
                                      handleUpdateStep(selectedStep.id, {
                                        listUrls: { ...urls, [String(idx)]: e.target.value },
                                      })
                                    }
                                    placeholder="https://tuempresa.com/carta"
                                    className="w-full h-9 px-3 rounded-xl bg-white dark:bg-zinc-900 border border-zinc-300 dark:border-zinc-700 text-xs font-medium text-zinc-950 dark:text-white focus:outline-none focus:ring-2 focus:ring-indigo-500/25 focus:border-indigo-500"
                                  />
                                  <div className="flex flex-wrap gap-1">
                                    {['{{carta_url}}', '{{link_tienda}}'].map((v) => (
                                      <button
                                        key={v}
                                        type="button"
                                        onClick={() =>
                                          handleUpdateStep(selectedStep.id, {
                                            listUrls: { ...urls, [String(idx)]: v },
                                          })
                                        }
                                        className="text-[10px] font-mono font-semibold px-2 py-0.5 rounded-full bg-indigo-500/10 text-indigo-700 dark:text-indigo-300 hover:bg-indigo-500/20 transition-colors"
                                      >
                                        {v}
                                      </button>
                                    ))}
                                  </div>
                                </div>
                              )}
                            </div>
                          );
                        })}
                      </div>

                      <p className="text-[10px] text-zinc-500 dark:text-zinc-400 leading-snug">
                        Cada opción tiene su propio conector derecho en el lienzo para unirla visualmente.
                      </p>
                    </div>
                  </div>
                );
              })()}

              {(selectedStep.type === 'cta_url' ||
                selectedStep.type === 'buttons' ||
                selectedStep.type === 'list') && (() => {
                const mType = selectedStep.mediaType || '';
                const hasMediaType = Boolean(mType);
                const acceptAttr =
                  mType === 'image'
                    ? 'image/*'
                    : mType === 'video'
                      ? 'video/*'
                      : mType === 'audio'
                        ? 'audio/*'
                        : '.pdf,.doc,.docx,.xls,.xlsx,application/pdf';
                const typeLabel =
                  mType === 'image'
                    ? 'imagen'
                    : mType === 'video'
                      ? 'video'
                      : mType === 'audio'
                        ? 'audio'
                        : 'documento';
                const isNativeHeader =
                  (selectedStep.type === 'cta_url' || selectedStep.type === 'buttons') &&
                  (mType === 'image' || mType === 'video' || mType === 'document');

                const handleInteractiveFilePick = (e: React.ChangeEvent<HTMLInputElement>) => {
                  const file = e.target.files?.[0];
                  e.target.value = '';
                  if (!file) return;
                  if (file.size > 10 * 1024 * 1024) {
                    dispatchToast(
                      'Archivo demasiado grande',
                      'El archivo debe pesar máximo 10 MB para enviarlo por WhatsApp.',
                      'warning'
                    );
                    return;
                  }
                  const reader = new FileReader();
                  reader.onload = () => {
                    const result = typeof reader.result === 'string' ? reader.result : '';
                    if (result) {
                      handleUpdateStep(selectedStep.id, {
                        mediaType: (mType || 'image') as AgentFlowStep['mediaType'],
                        mediaUrl: result,
                        mediaFilename: file.name,
                      });
                      dispatchToast(
                        'Archivo adjuntado',
                        `${file.name} se enviará junto con este mensaje interactivo.`,
                        'success'
                      );
                    }
                  };
                  reader.readAsDataURL(file);
                };

                return (
                  <div className="pt-3 border-t border-zinc-200 dark:border-zinc-800 space-y-2.5">
                    <div>
                      <label className="block text-xs font-semibold text-zinc-700 dark:text-zinc-300 mb-1.5">
                        Adjuntar multimedia (opcional)
                      </label>
                      <div className="relative">
                        <select
                          value={mType}
                          onChange={(e) => {
                            const val = e.target.value as '' | NonNullable<AgentFlowStep['mediaType']>;
                            handleUpdateStep(selectedStep.id, {
                              mediaType: val || undefined,
                              mediaUrl: undefined,
                              mediaFilename: undefined,
                            });
                          }}
                          className="w-full h-10 pl-3.5 pr-9 rounded-2xl bg-zinc-100 dark:bg-zinc-800 border border-zinc-300 dark:border-zinc-700 text-xs font-medium text-zinc-950 dark:text-white appearance-none focus:bg-white dark:focus:bg-zinc-900 focus:outline-none focus:ring-2 focus:ring-indigo-500/25 focus:border-indigo-500 transition-all cursor-pointer"
                        >
                          <option value="" className="bg-white dark:bg-zinc-900 text-zinc-900 dark:text-white">
                            Sin archivo adjunto
                          </option>
                          <option value="image" className="bg-white dark:bg-zinc-900 text-zinc-900 dark:text-white">
                            Imagen
                          </option>
                          <option value="video" className="bg-white dark:bg-zinc-900 text-zinc-900 dark:text-white">
                            Video
                          </option>
                          <option value="document" className="bg-white dark:bg-zinc-900 text-zinc-900 dark:text-white">
                            Documento PDF
                          </option>
                          <option value="audio" className="bg-white dark:bg-zinc-900 text-zinc-900 dark:text-white">
                            Audio
                          </option>
                        </select>
                        <ChevronDown className="w-4 h-4 text-zinc-400 pointer-events-none absolute right-3 top-1/2 -translate-y-1/2" />
                      </div>
                    </div>

                    {hasMediaType && (
                      <div className="space-y-2">
                        {selectedStep.mediaUrl ? (
                          <div className="p-2.5 rounded-2xl bg-zinc-100 dark:bg-zinc-800 border border-zinc-300 dark:border-zinc-700 space-y-2">
                            {mType === 'image' && (
                              <img
                                src={selectedStep.mediaUrl}
                                alt={selectedStep.mediaFilename || 'Vista previa'}
                                className="w-full max-h-40 object-cover rounded-xl bg-white dark:bg-zinc-900"
                              />
                            )}
                            {mType === 'video' && (
                              <video
                                src={selectedStep.mediaUrl}
                                controls
                                className="w-full max-h-40 rounded-xl bg-black"
                              />
                            )}
                            {mType === 'audio' && (
                              <audio src={selectedStep.mediaUrl} controls className="w-full h-9" />
                            )}
                            <div className="flex items-center justify-between gap-2 px-1">
                              <span className="text-[11px] font-medium text-zinc-800 dark:text-zinc-100 truncate">
                                {selectedStep.mediaFilename || 'Archivo adjunto'}
                              </span>
                              <button
                                type="button"
                                onClick={() =>
                                  handleUpdateStep(selectedStep.id, {
                                    mediaUrl: undefined,
                                    mediaFilename: undefined,
                                  })
                                }
                                title="Quitar archivo"
                                className="w-7 h-7 rounded-full inline-flex items-center justify-center text-rose-500 hover:bg-rose-500/10 shrink-0 transition-colors"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </div>
                        ) : (
                          <label className="flex flex-col items-center justify-center gap-1.5 py-4 px-4 rounded-2xl border-2 border-dashed border-zinc-300 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-800/60 hover:border-indigo-400 hover:bg-indigo-50/40 dark:hover:bg-indigo-950/20 cursor-pointer transition-all text-center">
                            <input
                              type="file"
                              accept={acceptAttr}
                              onChange={handleInteractiveFilePick}
                              className="sr-only"
                            />
                            <span className="w-8 h-8 rounded-full bg-indigo-500/12 text-indigo-600 dark:text-indigo-400 inline-flex items-center justify-center">
                              <ImageIcon className="w-4 h-4" />
                            </span>
                            <span className="text-xs font-semibold text-zinc-800 dark:text-zinc-100">
                              Subir {typeLabel} desde tu equipo
                            </span>
                            <span className="text-[10px] text-zinc-500 dark:text-zinc-400">
                              Máximo 10 MB
                            </span>
                          </label>
                        )}

                        <input
                          type="url"
                          value={
                            selectedStep.mediaUrl && !selectedStep.mediaUrl.startsWith('data:')
                              ? selectedStep.mediaUrl
                              : ''
                          }
                          onChange={(e) =>
                            handleUpdateStep(selectedStep.id, {
                              mediaUrl: e.target.value.trim() || undefined,
                              mediaFilename: undefined,
                            })
                          }
                          placeholder="O pega una URL pública https://..."
                          className="w-full h-9 px-3.5 rounded-2xl bg-zinc-100 dark:bg-zinc-800 border border-zinc-300 dark:border-zinc-700 text-xs font-medium text-zinc-950 dark:text-white focus:bg-white dark:focus:bg-zinc-900 focus:outline-none focus:ring-2 focus:ring-indigo-500/25 focus:border-indigo-500 transition-all"
                        />

                        <p className="text-[10px] text-zinc-500 dark:text-zinc-400 leading-snug">
                          {isNativeHeader
                            ? 'Se envía en el encabezado nativo del mensaje (con respaldo automático en 2 mensajes si el proveedor no admite encabezado multimedia).'
                            : 'WhatsApp no permite este tipo de archivo en el encabezado; se enviará el archivo primero y enseguida el mensaje interactivo automáticamente.'}
                        </p>
                      </div>
                    )}
                  </div>
                );
              })()}

              {(selectedStep.type === 'wait_reply' || selectedStep.type === 'wait_input') && (() => {
                const otherSteps = activeFlow.steps.filter((s) => s.id !== selectedStep.id);
                const timeoutMins = Math.max(1, Number(selectedStep.waitTimeoutMinutes ?? 15));
                return (
                  <div className="space-y-3">
                    <div>
                      <label className="block text-xs font-semibold text-zinc-700 dark:text-zinc-300 mb-1.5">
                        Mensaje opcional antes de esperar
                      </label>
                      <textarea
                        rows={2}
                        value={selectedStep.body}
                        onChange={(e) => handleUpdateStep(selectedStep.id, { body: e.target.value })}
                        placeholder="Ej: ¿Cuál es tu dirección o distrito?"
                        className="w-full px-3.5 py-2.5 rounded-2xl bg-zinc-100 dark:bg-zinc-800 border border-zinc-300 dark:border-zinc-700 text-xs font-medium text-zinc-950 dark:text-white focus:bg-white dark:focus:bg-zinc-900 focus:outline-none focus:ring-2 focus:ring-teal-500/25 focus:border-teal-500 transition-all resize-none"
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-semibold text-zinc-700 dark:text-zinc-300 mb-1.5">
                        Tipo de respuesta esperada
                      </label>
                      <div className="relative">
                        <select
                          value={selectedStep.waitExpectedType || 'text'}
                          onChange={(e) =>
                            handleUpdateStep(selectedStep.id, {
                              waitExpectedType: e.target.value as AgentFlowStep['waitExpectedType'],
                            })
                          }
                          className="w-full h-10 pl-3.5 pr-9 rounded-2xl bg-zinc-100 dark:bg-zinc-800 border border-zinc-300 dark:border-zinc-700 text-xs font-medium text-zinc-950 dark:text-white appearance-none focus:bg-white dark:focus:bg-zinc-900 focus:outline-none focus:ring-2 focus:ring-teal-500/25 cursor-pointer"
                        >
                          <option value="text" className="bg-white dark:bg-zinc-900 text-zinc-900 dark:text-white">Cualquier texto libre</option>
                          <option value="phone" className="bg-white dark:bg-zinc-900 text-zinc-900 dark:text-white">Teléfono / Celular</option>
                          <option value="dni" className="bg-white dark:bg-zinc-900 text-zinc-900 dark:text-white">DNI (8 dígitos)</option>
                          <option value="ruc" className="bg-white dark:bg-zinc-900 text-zinc-900 dark:text-white">RUC (11 dígitos)</option>
                          <option value="email" className="bg-white dark:bg-zinc-900 text-zinc-900 dark:text-white">Correo electrónico</option>
                          <option value="location" className="bg-white dark:bg-zinc-900 text-zinc-900 dark:text-white">Ubicación GPS</option>
                        </select>
                        <ChevronDown className="w-4 h-4 text-zinc-400 pointer-events-none absolute right-3 top-1/2 -translate-y-1/2" />
                      </div>
                    </div>

                    <div>
                      <label className="block text-xs font-semibold text-zinc-700 dark:text-zinc-300 mb-1.5">
                        Guardar respuesta en variable (opcional)
                      </label>
                      <input
                        type="text"
                        value={selectedStep.waitVariableName || ''}
                        onChange={(e) =>
                          handleUpdateStep(selectedStep.id, {
                            waitVariableName: e.target.value.replace(/[^a-zA-Z0-9_]/g, ''),
                          })
                        }
                        placeholder="Ej: direccion, dni, correo"
                        className="w-full h-10 px-3.5 rounded-2xl bg-zinc-100 dark:bg-zinc-800 border border-zinc-300 dark:border-zinc-700 text-xs font-mono font-medium text-zinc-950 dark:text-white focus:bg-white dark:focus:bg-zinc-900 focus:outline-none focus:ring-2 focus:ring-teal-500/25 focus:border-teal-500 transition-all"
                      />
                    </div>

                    <div className="space-y-1.5">
                      <label className="block text-xs font-semibold text-zinc-700 dark:text-zinc-300">
                        Tiempo límite de espera (minutos)
                      </label>
                      <div className="flex items-center gap-2">
                        <input
                          type="number"
                          min={1}
                          max={1440}
                          value={timeoutMins}
                          onChange={(e) =>
                            handleUpdateStep(selectedStep.id, {
                              waitTimeoutMinutes: Math.max(1, Math.min(1440, Number(e.target.value) || 15)),
                            })
                          }
                          className="w-24 h-9 px-3 rounded-2xl bg-zinc-100 dark:bg-zinc-800 border border-zinc-300 dark:border-zinc-700 text-xs font-semibold text-zinc-950 dark:text-white focus:outline-none focus:ring-2 focus:ring-teal-500/25"
                        />
                        <div className="flex flex-wrap gap-1">
                          {[5, 15, 30, 60].map((m) => (
                            <button
                              key={m}
                              type="button"
                              onClick={() => handleUpdateStep(selectedStep.id, { waitTimeoutMinutes: m })}
                              className={`text-[10px] font-semibold px-2 py-1 rounded-full border transition-colors ${
                                timeoutMins === m
                                  ? 'bg-teal-600 border-teal-600 text-white'
                                  : 'bg-zinc-100 dark:bg-zinc-800 border-zinc-200 dark:border-zinc-700 text-zinc-600 dark:text-zinc-300 hover:border-teal-400'
                              }`}
                            >
                              {m}m
                            </button>
                          ))}
                        </div>
                      </div>
                    </div>

                    {/* Salida 1: Si el cliente SÍ responde */}
                    <div className="p-3 rounded-2xl bg-emerald-500/8 border border-emerald-500/25 space-y-1.5">
                      <label className="flex items-center gap-1.5 text-[11px] font-bold text-emerald-700 dark:text-emerald-300">
                        <span className="w-2 h-2 rounded-full bg-emerald-500" />
                        Si el cliente SÍ responde → ir a:
                      </label>
                      <div className="relative">
                        <select
                          value={selectedStep.onReplyNextStepId || ''}
                          onChange={(e) =>
                            handleUpdateStep(selectedStep.id, {
                              onReplyNextStepId: e.target.value || undefined,
                            })
                          }
                          className="w-full h-9 pl-3 pr-8 rounded-xl bg-white dark:bg-zinc-900 border border-zinc-300 dark:border-zinc-700 text-xs font-medium text-zinc-950 dark:text-white appearance-none focus:outline-none focus:ring-2 focus:ring-emerald-500/25 cursor-pointer"
                        >
                          <option value="" className="bg-white dark:bg-zinc-900 text-zinc-900 dark:text-white">
                            Continuar con Agente IA / fin
                          </option>
                          {otherSteps.map((s) => (
                            <option key={s.id} value={s.id} className="bg-white dark:bg-zinc-900 text-zinc-900 dark:text-white">
                              {s.title || STEP_TYPE_META[s.type].badge}
                            </option>
                          ))}
                        </select>
                        <ChevronDown className="w-3.5 h-3.5 text-zinc-400 pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2" />
                      </div>
                    </div>

                    {/* Salida 2: Si el cliente NO responde */}
                    <div className="p-3 rounded-2xl bg-amber-500/8 border border-amber-500/25 space-y-1.5">
                      <label className="flex items-center gap-1.5 text-[11px] font-bold text-amber-700 dark:text-amber-300">
                        <span className="w-2 h-2 rounded-full bg-amber-500" />
                        Si NO responde en {timeoutMins} min → ir a:
                      </label>
                      <div className="relative">
                        <select
                          value={selectedStep.onTimeoutNextStepId || ''}
                          onChange={(e) =>
                            handleUpdateStep(selectedStep.id, {
                              onTimeoutNextStepId: e.target.value || undefined,
                            })
                          }
                          className="w-full h-9 pl-3 pr-8 rounded-xl bg-white dark:bg-zinc-900 border border-zinc-300 dark:border-zinc-700 text-xs font-medium text-zinc-950 dark:text-white appearance-none focus:outline-none focus:ring-2 focus:ring-amber-500/25 cursor-pointer"
                        >
                          <option value="" className="bg-white dark:bg-zinc-900 text-zinc-900 dark:text-white">
                            No enviar recordatorio (cerrar)
                          </option>
                          {otherSteps.map((s) => (
                            <option key={s.id} value={s.id} className="bg-white dark:bg-zinc-900 text-zinc-900 dark:text-white">
                              {s.title || STEP_TYPE_META[s.type].badge}
                            </option>
                          ))}
                        </select>
                        <ChevronDown className="w-3.5 h-3.5 text-zinc-400 pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2" />
                      </div>
                    </div>
                  </div>
                );
              })()}

              {selectedStep.type === 'condition' && (() => {
                const otherSteps = activeFlow.steps.filter((s) => s.id !== selectedStep.id);
                const condField = selectedStep.conditionField || 'has_tag';
                return (
                  <div className="space-y-3">
                    <div>
                      <label className="block text-xs font-semibold text-zinc-700 dark:text-zinc-300 mb-1.5">
                        Evaluar condición
                      </label>
                      <div className="relative">
                        <select
                          value={condField}
                          onChange={(e) =>
                            handleUpdateStep(selectedStep.id, {
                              conditionField: e.target.value as AgentFlowStep['conditionField'],
                            })
                          }
                          className="w-full h-10 pl-3.5 pr-9 rounded-2xl bg-zinc-100 dark:bg-zinc-800 border border-zinc-300 dark:border-zinc-700 text-xs font-medium text-zinc-950 dark:text-white appearance-none focus:bg-white dark:focus:bg-zinc-900 focus:outline-none focus:ring-2 focus:ring-emerald-500/25 cursor-pointer"
                        >
                          <option value="has_tag" className="bg-white dark:bg-zinc-900 text-zinc-900 dark:text-white">El chat tiene la etiqueta</option>
                          <option value="channel" className="bg-white dark:bg-zinc-900 text-zinc-900 dark:text-white">Canal de origen es</option>
                          <option value="has_active_order" className="bg-white dark:bg-zinc-900 text-zinc-900 dark:text-white">Tiene pedido activo</option>
                          <option value="is_registered" className="bg-white dark:bg-zinc-900 text-zinc-900 dark:text-white">Es cliente registrado</option>
                          <option value="cart_not_empty" className="bg-white dark:bg-zinc-900 text-zinc-900 dark:text-white">Tiene productos en carrito</option>
                        </select>
                        <ChevronDown className="w-4 h-4 text-zinc-400 pointer-events-none absolute right-3 top-1/2 -translate-y-1/2" />
                      </div>
                    </div>

                    {(condField === 'has_tag' || condField === 'channel') && (
                      <div>
                        <label className="block text-xs font-semibold text-zinc-700 dark:text-zinc-300 mb-1.5">
                          Valor a comparar
                        </label>
                        <input
                          type="text"
                          value={selectedStep.conditionValue || ''}
                          onChange={(e) =>
                            handleUpdateStep(selectedStep.id, { conditionValue: e.target.value })
                          }
                          placeholder={condField === 'has_tag' ? 'Ej: VIP, Mayorista' : 'whatsapp / facebook / instagram'}
                          className="w-full h-10 px-3.5 rounded-2xl bg-zinc-100 dark:bg-zinc-800 border border-zinc-300 dark:border-zinc-700 text-xs font-medium text-zinc-950 dark:text-white focus:bg-white dark:focus:bg-zinc-900 focus:outline-none focus:ring-2 focus:ring-emerald-500/25 focus:border-emerald-500 transition-all"
                        />
                      </div>
                    )}

                    <div className="p-3 rounded-2xl bg-emerald-500/8 border border-emerald-500/25 space-y-1.5">
                      <label className="flex items-center gap-1.5 text-[11px] font-bold text-emerald-700 dark:text-emerald-300">
                        <span className="w-2 h-2 rounded-full bg-emerald-500" />
                        Si SÍ cumple → ir a:
                      </label>
                      <div className="relative">
                        <select
                          value={selectedStep.conditionTrueStepId || ''}
                          onChange={(e) =>
                            handleUpdateStep(selectedStep.id, {
                              conditionTrueStepId: e.target.value || undefined,
                            })
                          }
                          className="w-full h-9 pl-3 pr-8 rounded-xl bg-white dark:bg-zinc-900 border border-zinc-300 dark:border-zinc-700 text-xs font-medium text-zinc-950 dark:text-white appearance-none focus:outline-none focus:ring-2 focus:ring-emerald-500/25 cursor-pointer"
                        >
                          <option value="" className="bg-white dark:bg-zinc-900 text-zinc-900 dark:text-white">Finalizar / Sin destino</option>
                          {otherSteps.map((s) => (
                            <option key={s.id} value={s.id} className="bg-white dark:bg-zinc-900 text-zinc-900 dark:text-white">
                              {s.title || STEP_TYPE_META[s.type].badge}
                            </option>
                          ))}
                        </select>
                        <ChevronDown className="w-3.5 h-3.5 text-zinc-400 pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2" />
                      </div>
                    </div>

                    <div className="p-3 rounded-2xl bg-rose-500/8 border border-rose-500/25 space-y-1.5">
                      <label className="flex items-center gap-1.5 text-[11px] font-bold text-rose-700 dark:text-rose-300">
                        <span className="w-2 h-2 rounded-full bg-rose-500" />
                        Si NO cumple → ir a:
                      </label>
                      <div className="relative">
                        <select
                          value={selectedStep.conditionFalseStepId || ''}
                          onChange={(e) =>
                            handleUpdateStep(selectedStep.id, {
                              conditionFalseStepId: e.target.value || undefined,
                            })
                          }
                          className="w-full h-9 pl-3 pr-8 rounded-xl bg-white dark:bg-zinc-900 border border-zinc-300 dark:border-zinc-700 text-xs font-medium text-zinc-950 dark:text-white appearance-none focus:outline-none focus:ring-2 focus:ring-rose-500/25 cursor-pointer"
                        >
                          <option value="" className="bg-white dark:bg-zinc-900 text-zinc-900 dark:text-white">Finalizar / Sin destino</option>
                          {otherSteps.map((s) => (
                            <option key={s.id} value={s.id} className="bg-white dark:bg-zinc-900 text-zinc-900 dark:text-white">
                              {s.title || STEP_TYPE_META[s.type].badge}
                            </option>
                          ))}
                        </select>
                        <ChevronDown className="w-3.5 h-3.5 text-zinc-400 pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2" />
                      </div>
                    </div>
                  </div>
                );
              })()}

              {selectedStep.type === 'assign_agent' && (
                <div className="space-y-3">
                  <div>
                    <label className="block text-xs font-semibold text-zinc-700 dark:text-zinc-300 mb-1.5">
                      Modo de asignación
                    </label>
                    <div className="grid grid-cols-2 gap-1 p-1 rounded-full bg-zinc-200/70 dark:bg-zinc-800 border border-zinc-300 dark:border-zinc-700">
                      <button
                        type="button"
                        onClick={() => handleUpdateStep(selectedStep.id, { assignMode: 'round_robin' })}
                        className={`h-8 rounded-full text-[11px] font-semibold transition-all whitespace-nowrap ${
                          (selectedStep.assignMode || 'round_robin') === 'round_robin'
                            ? 'bg-white dark:bg-zinc-900 text-sky-700 dark:text-sky-300 shadow-2xs'
                            : 'text-zinc-600 dark:text-zinc-300'
                        }`}
                      >
                        Round Robin
                      </button>
                      <button
                        type="button"
                        onClick={() => handleUpdateStep(selectedStep.id, { assignMode: 'specific' })}
                        className={`h-8 rounded-full text-[11px] font-semibold transition-all whitespace-nowrap ${
                          selectedStep.assignMode === 'specific'
                            ? 'bg-white dark:bg-zinc-900 text-sky-700 dark:text-sky-300 shadow-2xs'
                            : 'text-zinc-600 dark:text-zinc-300'
                        }`}
                      >
                        Asesor fijo
                      </button>
                    </div>
                  </div>

                  {selectedStep.assignMode === 'specific' && (
                    <div>
                      <label className="block text-xs font-semibold text-zinc-700 dark:text-zinc-300 mb-1.5">
                        Nombre o ID del asesor
                      </label>
                      <input
                        type="text"
                        value={selectedStep.assignAgentName || ''}
                        onChange={(e) =>
                          handleUpdateStep(selectedStep.id, { assignAgentName: e.target.value })
                        }
                        placeholder="Ej: María (Ventas)"
                        className="w-full h-10 px-3.5 rounded-2xl bg-zinc-100 dark:bg-zinc-800 border border-zinc-300 dark:border-zinc-700 text-xs font-medium text-zinc-950 dark:text-white focus:bg-white dark:focus:bg-zinc-900 focus:outline-none focus:ring-2 focus:ring-sky-500/25 focus:border-sky-500 transition-all"
                      />
                    </div>
                  )}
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

              {selectedStep.type === 'media' && (() => {
                const mType = selectedStep.mediaType || 'image';
                const acceptAttr =
                  mType === 'image'
                    ? 'image/*'
                    : mType === 'video'
                      ? 'video/*'
                      : mType === 'audio'
                        ? 'audio/*'
                        : '.pdf,.doc,.docx,.xls,.xlsx,application/pdf';
                const typeLabel =
                  mType === 'image'
                    ? 'imagen'
                    : mType === 'video'
                      ? 'video'
                      : mType === 'audio'
                        ? 'audio'
                        : 'documento';

                const handleFilePick = (e: React.ChangeEvent<HTMLInputElement>) => {
                  const file = e.target.files?.[0];
                  e.target.value = '';
                  if (!file) return;
                  if (file.size > 10 * 1024 * 1024) {
                    dispatchToast(
                      'Archivo demasiado grande',
                      'El archivo debe pesar máximo 10 MB para enviarlo por WhatsApp.',
                      'warning'
                    );
                    return;
                  }
                  const reader = new FileReader();
                  reader.onload = () => {
                    const result = typeof reader.result === 'string' ? reader.result : '';
                    if (result) {
                      handleUpdateStep(selectedStep.id, {
                        mediaUrl: result,
                        mediaFilename: file.name,
                      });
                      dispatchToast(
                        'Archivo adjuntado',
                        `${file.name} listo para enviarse con este paso.`,
                        'success'
                      );
                    }
                  };
                  reader.readAsDataURL(file);
                };

                return (
                  <div className="space-y-3">
                    <div>
                      <label className="block text-xs font-semibold text-zinc-700 dark:text-zinc-300 mb-1.5">
                        Tipo de archivo
                      </label>
                      <div className="relative">
                        <select
                          value={mType}
                          onChange={(e) =>
                            handleUpdateStep(selectedStep.id, {
                              mediaType: e.target.value as AgentFlowStep['mediaType'],
                              mediaUrl: undefined,
                              mediaFilename: undefined,
                            })
                          }
                          className="w-full h-10 pl-3.5 pr-9 rounded-2xl bg-zinc-100 dark:bg-zinc-800 border border-zinc-300 dark:border-zinc-700 text-xs font-medium text-zinc-950 dark:text-white appearance-none focus:bg-white dark:focus:bg-zinc-900 focus:outline-none focus:ring-2 focus:ring-indigo-500/25 focus:border-indigo-500 transition-all cursor-pointer"
                        >
                          <option value="image" className="bg-white dark:bg-zinc-900 text-zinc-900 dark:text-white">Imagen</option>
                          <option value="video" className="bg-white dark:bg-zinc-900 text-zinc-900 dark:text-white">Video</option>
                          <option value="audio" className="bg-white dark:bg-zinc-900 text-zinc-900 dark:text-white">Audio</option>
                          <option value="document" className="bg-white dark:bg-zinc-900 text-zinc-900 dark:text-white">Documento PDF</option>
                        </select>
                        <ChevronDown className="w-4 h-4 text-zinc-400 pointer-events-none absolute right-3 top-1/2 -translate-y-1/2" />
                      </div>
                    </div>

                    {/* Zona de adjunto / subida M3 */}
                    <div className="space-y-2">
                      <label className="block text-xs font-semibold text-zinc-700 dark:text-zinc-300">
                        Adjuntar {typeLabel}
                      </label>

                      {selectedStep.mediaUrl ? (
                        <div className="p-2.5 rounded-2xl bg-zinc-100 dark:bg-zinc-800 border border-zinc-300 dark:border-zinc-700 space-y-2">
                          {mType === 'image' && (
                            <img
                              src={selectedStep.mediaUrl}
                              alt={selectedStep.mediaFilename || 'Vista previa'}
                              className="w-full max-h-44 object-cover rounded-xl bg-white dark:bg-zinc-900"
                            />
                          )}
                          {mType === 'video' && (
                            <video
                              src={selectedStep.mediaUrl}
                              controls
                              className="w-full max-h-44 rounded-xl bg-black"
                            />
                          )}
                          {mType === 'audio' && (
                            <audio src={selectedStep.mediaUrl} controls className="w-full h-9" />
                          )}
                          <div className="flex items-center justify-between gap-2 px-1">
                            <span className="text-[11px] font-medium text-zinc-800 dark:text-zinc-100 truncate">
                              {selectedStep.mediaFilename || 'Archivo adjunto'}
                            </span>
                            <button
                              type="button"
                              onClick={() =>
                                handleUpdateStep(selectedStep.id, {
                                  mediaUrl: undefined,
                                  mediaFilename: undefined,
                                })
                              }
                              title="Quitar archivo"
                              className="w-7 h-7 rounded-full inline-flex items-center justify-center text-rose-500 hover:bg-rose-500/10 shrink-0 transition-colors"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>
                      ) : (
                        <label className="flex flex-col items-center justify-center gap-1.5 py-5 px-4 rounded-2xl border-2 border-dashed border-zinc-300 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-800/60 hover:border-indigo-400 hover:bg-indigo-50/40 dark:hover:bg-indigo-950/20 cursor-pointer transition-all text-center">
                          <input
                            type="file"
                            accept={acceptAttr}
                            onChange={handleFilePick}
                            className="sr-only"
                          />
                          <span className="w-9 h-9 rounded-full bg-indigo-500/12 text-indigo-600 dark:text-indigo-400 inline-flex items-center justify-center">
                            <ImageIcon className="w-4 h-4" />
                          </span>
                          <span className="text-xs font-semibold text-zinc-800 dark:text-zinc-100">
                            Subir {typeLabel} desde tu equipo
                          </span>
                          <span className="text-[10px] text-zinc-500 dark:text-zinc-400">
                            Máximo 10 MB
                          </span>
                        </label>
                      )}

                      <input
                        type="url"
                        value={
                          selectedStep.mediaUrl && !selectedStep.mediaUrl.startsWith('data:')
                            ? selectedStep.mediaUrl
                            : ''
                        }
                        onChange={(e) =>
                          handleUpdateStep(selectedStep.id, {
                            mediaUrl: e.target.value.trim() || undefined,
                            mediaFilename: undefined,
                          })
                        }
                        placeholder="O pega una URL pública https://..."
                        className="w-full h-9 px-3.5 rounded-2xl bg-zinc-100 dark:bg-zinc-800 border border-zinc-300 dark:border-zinc-700 text-xs font-medium text-zinc-950 dark:text-white focus:bg-white dark:focus:bg-zinc-900 focus:outline-none focus:ring-2 focus:ring-indigo-500/25 focus:border-indigo-500 transition-all"
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-semibold text-zinc-700 dark:text-zinc-300 mb-1.5">
                        Descripción / Pie de archivo
                      </label>
                      <input
                        type="text"
                        value={selectedStep.body}
                        onChange={(e) => handleUpdateStep(selectedStep.id, { body: e.target.value })}
                        placeholder="Carta actualizada 2026"
                        className="w-full h-10 px-3.5 rounded-2xl bg-zinc-100 dark:bg-zinc-800 border border-zinc-300 dark:border-zinc-700 text-xs font-medium text-zinc-950 dark:text-white focus:bg-white dark:focus:bg-zinc-900 focus:outline-none focus:ring-2 focus:ring-indigo-500/25 focus:border-indigo-500 transition-all"
                      />
                    </div>
                  </div>
                );
              })()}
            </div>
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

      {/* Burbuja flotante M3 del Simulador (disponible en todo el módulo Agente) */}
      {!simulatorOpen && (
        <button
          type="button"
          onClick={() => setSimulatorOpen(true)}
          aria-label="Abrir Simulador del Agente"
          title="Probar Flujos y Agente IA en vivo"
          className="fixed bottom-5 right-5 z-40 inline-flex items-center gap-2 h-14 px-5 rounded-full text-white font-semibold text-xs shadow-[0_8px_24px_rgba(0,0,0,0.22)] hover:shadow-[0_12px_32px_rgba(0,0,0,0.28)] hover:scale-[1.03] active:scale-[0.97] transition-all duration-200 focus:outline-none focus:ring-4 focus:ring-violet-500/30"
          style={{ backgroundColor: customization.primaryColor }}
        >
          <span className="relative inline-flex items-center justify-center w-6 h-6">
            <Play className="w-4 h-4 fill-current" />
            <span className="absolute -top-0.5 -right-0.5 w-2.5 h-2.5 rounded-full bg-emerald-400 border-2 border-white" />
          </span>
          <span className="hidden sm:inline whitespace-nowrap">Simulador</span>
        </button>
      )}

      {/* Drawer flotante del Simulador Unificado */}
      <WhatsAppSimulatorDrawer
        open={simulatorOpen}
        onClose={() => setSimulatorOpen(false)}
        config={waConfigForSim}
        agentFlows={flows}
        onUpdateConfig={handleUpdateWaConfigFromSim}
        onSyncConfig={handleSyncWaConfigFromSim}
      />
    </div>
  );
};
