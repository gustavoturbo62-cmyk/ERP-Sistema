import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  BarChart3,
  BellRing,
  BrainCircuit,
  ChevronDown,
  ChevronUp,
  GitBranch,
  List,
  MessageSquare,
  Plus,
  RefreshCw,
  RotateCcw,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { useSettings } from '../../context/SettingsContext';
import { useOrderCatalog } from '../../context/OrderCatalogContext';
import { WhatsAppFlowNode, WhatsAppModuleConfig } from '../../types/whatsapp';
import {
  DEFAULT_CHATBOT_FLOW_NODES,
  WHATSAPP_CONFIG_KEY,
  buildWhatsAppCompanyProfile,
  createDefaultOtpConfig,
  createOctuviaTemplate,
  loadWhatsAppConfig,
  resolveActiveCredentials,
  saveWhatsAppConfig,
  serializeBranchesForWhatsAppAi,
  syncWhatsAppConfigToServer,
} from '../../utils/whatsappService';
import { forcePersistKeyToServer } from '../../utils/diskPersistence';
import {
  getNodeVisualMeta,
  WhatsAppFlowCanvas,
  WhatsAppNodePresetKey,
} from './WhatsAppFlowCanvas';
import { WhatsAppAiKnowledgePanel } from './WhatsAppAiKnowledgePanel';
import { WebviewMetricsPanel } from './WebviewMetricsPanel';

type WorkspaceSection = 'canvas' | 'ai' | 'tracking' | 'metrics';

const TEMPLATE_VARIABLES = [
  '{{cliente}}',
  '{{pedido}}',
  '{{sucursal}}',
  '{{total}}',
  '{{repartidor}}',
  '{{link_tienda}}',
];

interface WhatsAppModuleViewProps {
  onOpenInbox?: () => void;
  /** Cuando está embebido en las pestañas superiores de Marketing */
  externalSection?: WorkspaceSection;
}

export const WhatsAppModuleView: React.FC<WhatsAppModuleViewProps> = ({
  onOpenInbox,
  externalSection,
}) => {
  const { activeTenant, tenants, customization, companyInfo, geminiConfig, dispatchToast, openNoticeModal } = useSettings();
  const { products, orders } = useOrderCatalog();

  const [internalSection, setInternalSection] = useState<WorkspaceSection>('canvas');
  const section: WorkspaceSection = externalSection ?? internalSection;
  const setSection = setInternalSection;
  const [config, setConfig] = useState<WhatsAppModuleConfig>(() => loadWhatsAppConfig());

  useEffect(() => {
    const syncFromStorage = () => {
      setConfig(loadWhatsAppConfig());
    };
    const onStorage = (ev: StorageEvent) => {
      if (!ev.key || ev.key === WHATSAPP_CONFIG_KEY) {
        syncFromStorage();
      }
    };
    window.addEventListener('storage', onStorage);
    window.addEventListener('kh:initial-reconcile-complete', syncFromStorage);
    return () => {
      window.removeEventListener('storage', onStorage);
      window.removeEventListener('kh:initial-reconcile-complete', syncFromStorage);
    };
  }, []);
  const [selectedNodeId, setSelectedNodeId] = useState<string>(
    () => config.flowNodes[0]?.id || 'welcome'
  );
  const [expandedTrackingAdvanced, setExpandedTrackingAdvanced] = useState<Record<string, boolean>>({});
  const [isSyncingServer, setIsSyncingServer] = useState(false);
  const [isCreatingOtpTemplate, setIsCreatingOtpTemplate] = useState(false);

  const isDark = useMemo(() => {
    if (customization.themePreference === 'dark') return true;
    if (customization.themePreference === 'light') return false;
    return typeof window !== 'undefined' && window.matchMedia?.('(prefers-color-scheme: dark)').matches;
  }, [customization.themePreference]);

  const autoSyncTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (autoSyncTimerRef.current) {
        window.clearTimeout(autoSyncTimerRef.current);
      }
    };
  }, []);

  const updateConfig = (updater: (prev: WhatsAppModuleConfig) => WhatsAppModuleConfig) => {
    setConfig((prev) => {
      const next = saveWhatsAppConfig(updater(prev));
      void forcePersistKeyToServer(WHATSAPP_CONFIG_KEY, JSON.stringify(next)).catch(() => null);
      if (autoSyncTimerRef.current) {
        window.clearTimeout(autoSyncTimerRef.current);
      }
      autoSyncTimerRef.current = window.setTimeout(() => {
        void syncWhatsAppConfigToServer({
          config: next,
          products,
          brandName: customization.appName,
          companyProfile: buildWhatsAppCompanyProfile(companyInfo, customization),
          geminiConfig: {
            apiKey: geminiConfig.apiKey,
            defaultModel: geminiConfig.defaultModel,
            temperature: geminiConfig.temperature,
          },
          branches: serializeBranchesForWhatsAppAi(tenants),
          orders,
        });
      }, 1200);
      return next;
    });
  };

  const selectedNode = useMemo(
    () => config.flowNodes.find((n) => n.id === selectedNodeId) || config.flowNodes[0] || null,
    [config.flowNodes, selectedNodeId]
  );

  // --- Gestión de Flujos ---
  const handleUpdateNode = (nodeId: string, patch: Partial<WhatsAppFlowNode>) => {
    updateConfig((prev) => ({
      ...prev,
      flowNodes: prev.flowNodes.map((n) => (n.id === nodeId ? { ...n, ...patch } : n)),
    }));
  };

  const handleAddCustomNode = (preset: WhatsAppNodePresetKey = 'custom') => {
    const newId = `${preset}_${Date.now().toString(36)}`;
    const basePosition = {
      x: 100 + (config.flowNodes.length % 3) * 340,
      y: 60 + Math.floor(config.flowNodes.length / 3) * 230,
    };

    const presetMap: Record<WhatsAppNodePresetKey, Omit<WhatsAppFlowNode, 'id' | 'position'>> = {
      ai_agent: {
        title: 'Agente IA (Gemini)',
        type: 'ai_agent',
        enabled: true,
        triggerKeywords: ['ayuda', 'recomiendame', 'recomendame', 'consulta'],
        messageBody:
          'Atiende al cliente de forma natural usando el catálogo real del ERP, responde preguntas de la Base de Conocimiento y toma pedidos confirmados.',
        interactionType: 'text',
        options: [],
      },
      send_location: {
        title: 'Ubicación del Local',
        type: 'send_location',
        enabled: true,
        triggerKeywords: ['ubicacion', 'ubicación', 'direccion', 'dirección', 'donde estan', 'mapa'],
        messageBody: '📍 Aquí tienes nuestra ubicación exacta en Google Maps. ¡Te esperamos!',
        interactionType: 'buttons',
        locationName: customization.appName,
        locationAddress: activeTenant.operations?.address || '',
        locationLat: activeTenant.operations?.latitude,
        locationLng: activeTenant.operations?.longitude,
        options: [{ id: `opt_loc_${Date.now()}`, label: 'Menú principal', nextNodeId: 'welcome' }],
      },
      request_location: {
        title: 'Validar Cobertura Delivery',
        type: 'request_location',
        enabled: true,
        triggerKeywords: ['delivery', 'envio', 'envío', 'cobertura', 'llegar'],
        messageBody:
          '🛵 Por favor compártenos tu *ubicación GPS* (clip 📎 → Ubicación) para validar cobertura y calcular el costo exacto de envío.',
        interactionType: 'text',
        autoTag: 'Delivery',
        options: [],
      },
      send_media: {
        title: 'Enviar Carta / Promo Visual',
        type: 'send_media',
        enabled: true,
        triggerKeywords: ['carta', 'catalogo', 'catálogo', 'pdf', 'flyer'],
        messageBody: '📄 Aquí tienes nuestra carta actualizada con precios y promociones vigentes.',
        interactionType: 'buttons',
        mediaType: 'image',
        mediaUrl: '',
        options: [{ id: `opt_med_${Date.now()}`, label: 'Hacer un pedido', nextNodeId: 'order_catalog' }],
      },
      cta_url: {
        title: 'Botón Tienda / Pago Directo',
        type: 'cta_url',
        enabled: true,
        triggerKeywords: ['pagar', 'tienda', 'web', 'link'],
        messageBody: '🛒 Haz tu pedido online en segundos con pago seguro y seguimiento en vivo:',
        interactionType: 'cta_url',
        ctaLabel: 'Abrir Tienda',
        ctaUrl: config.storefrontBaseUrl || (typeof window !== 'undefined' ? window.location.origin : 'https://'),
        options: [],
      },
      custom: {
        title: 'Nuevo Paso Personalizado',
        type: 'custom',
        enabled: true,
        triggerKeywords: ['info', 'consulta'],
        messageBody:
          'Escribe aquí la respuesta automática de este paso y conecta sus botones hacia otros nodos.',
        interactionType: 'buttons',
        options: [{ id: `opt_${Date.now()}`, label: 'Menú principal', nextNodeId: 'welcome' }],
      },
      promo: {
        title: 'Promociones y Combos',
        type: 'custom',
        enabled: true,
        triggerKeywords: ['promo', 'promocion', 'promoción', 'combo', 'oferta'],
        messageBody:
          '*Promociones de hoy:*\n• 2x1 en Pizzas Familiares\n• Combo Dúo + Gaseosa 1.5L\n\n¿Deseas pedir alguna promoción?',
        interactionType: 'buttons',
        options: [
          { id: `opt_p1_${Date.now()}`, label: 'Pedir promo', nextNodeId: 'order_catalog' },
          { id: `opt_p2_${Date.now()}`, label: 'Menú principal', nextNodeId: 'welcome' },
        ],
      },
      branch_select: {
        title: 'Selector de Sucursal',
        type: 'branch_select',
        enabled: true,
        triggerKeywords: ['sucursal', 'local', 'sede', 'tienda'],
        messageBody: 'Selecciona la *sucursal más cercana* para atender tu pedido:',
        interactionType: 'list',
        options: [{ id: `opt_b1_${Date.now()}`, label: 'Ver catálogo', nextNodeId: 'order_catalog' }],
      },
      faq: {
        title: 'Horarios y Medios de Pago',
        type: 'faq',
        enabled: true,
        triggerKeywords: ['horario', 'pago', 'yape', 'plin', 'tarjeta'],
        messageBody:
          '*Horario:* Lunes a Domingo 12:00 p.m. - 11:00 p.m.\n*Pagos:* Yape, Plin, Tarjeta y Efectivo.',
        interactionType: 'buttons',
        options: [{ id: `opt_f1_${Date.now()}`, label: 'Hacer un pedido', nextNodeId: 'order_catalog' }],
      },
      store_link: {
        title: 'Enlace a Tienda Online',
        type: 'store_link',
        enabled: true,
        triggerKeywords: ['link', 'web', 'tienda'],
        messageBody: 'Realiza tu pedido y paga online al instante aquí:\n{{link_tienda}}',
        interactionType: 'buttons',
        options: [{ id: `opt_s1_${Date.now()}`, label: 'Seguir pedido', nextNodeId: 'order_status' }],
      },
      order_status: {
        title: 'Consultar Estado de Pedido',
        type: 'order_status',
        enabled: true,
        triggerKeywords: ['seguimiento', 'estado', 'pedido'],
        messageBody:
          'Indícame tu *número de pedido* para consultar su estado en cocina o delivery.',
        interactionType: 'text',
        options: [],
      },
      handoff: {
        title: 'Derivar a Asesor Humano',
        type: 'handoff',
        enabled: true,
        triggerKeywords: ['asesor', 'humano', 'soporte'],
        messageBody:
          'He pausado el bot y notifiqué a nuestro equipo. Un asesor te atenderá en breve.',
        interactionType: 'text',
        options: [],
      },
    };

    const newNode: WhatsAppFlowNode = {
      id: newId,
      position: basePosition,
      ...presetMap[preset],
    };

    updateConfig((prev) => ({ ...prev, flowNodes: [...prev.flowNodes, newNode] }));
    setSelectedNodeId(newId);
    dispatchToast(
      'Paso agregado al flujo',
      `"${newNode.title}" ya está listo para editar o conectar.`,
      'success'
    );
  };

  const handleDeleteNode = (nodeId: string) => {
    openNoticeModal({
      title: '¿Eliminar paso del flujo?',
      message:
        'Este nodo dejará de responder automáticamente a los clientes. Podrás volver a crearlo cuando quieras.',
      tone: 'warning',
      confirmLabel: 'Eliminar Paso',
      cancelLabel: 'Cancelar',
      onConfirm: () => {
        updateConfig((prev) => ({
          ...prev,
          flowNodes: prev.flowNodes.filter((n) => n.id !== nodeId),
        }));
        setSelectedNodeId('welcome');
        dispatchToast('Nodo eliminado', 'El flujo del chatbot fue actualizado.', 'info');
      },
    });
  };

  const handleRestoreDefaultFlows = () => {
    openNoticeModal({
      title: '¿Restaurar flujos recomendados?',
      message:
        'Se reemplazarán tus pasos actuales por la plantilla recomendada (Bienvenida, Catálogo, Tienda, Seguimiento, FAQ y Asesor).',
      tone: 'warning',
      confirmLabel: 'Restaurar Flujos',
      cancelLabel: 'Cancelar',
      onConfirm: () => {
        updateConfig((prev) => ({
          ...prev,
          flowNodes: DEFAULT_CHATBOT_FLOW_NODES,
        }));
        setSelectedNodeId('welcome');
        dispatchToast('Flujos restaurados', 'Se cargó la plantilla recomendada.', 'success');
      },
    });
  };

  const handleSyncServer = async (overrideConfig?: WhatsAppModuleConfig) => {
    setIsSyncingServer(true);
    const res = await syncWhatsAppConfigToServer({
      config: overrideConfig ?? config,
      products,
      brandName: customization.appName,
      companyProfile: buildWhatsAppCompanyProfile(companyInfo, customization),
      geminiConfig: {
        apiKey: geminiConfig.apiKey,
        defaultModel: geminiConfig.defaultModel,
        temperature: geminiConfig.temperature,
      },
      branches: serializeBranchesForWhatsAppAi(tenants),
      orders,
    });
    setIsSyncingServer(false);
    if (res.ok) {
      dispatchToast(
        'Flujos y Agente IA sincronizados',
        'El servidor ya cuenta con el catálogo completo, flujos, Base de Conocimiento y Gemini actualizados.',
        'success'
      );
    } else {
      dispatchToast(
        'Guardado localmente',
        `No se pudo alcanzar el servidor (${res.error}). Se sincronizará cuando esté disponible.`,
        'warning'
      );
    }
  };

  const activeTrackingCount = config.orderNotifications.filter((r) => r.enabled).length;
  const totalTrackingCount = config.orderNotifications.length;

  const handleSaveAndSyncServer = async () => {
    const persisted = saveWhatsAppConfig(config);
    setConfig(persisted);
    await handleSyncServer();
  };

  return (
    <div className="space-y-4 pb-6">
      {/* Barra interna solo cuando NO está controlado desde las pestañas superiores de Marketing */}
      {!externalSection && (
      <div className="flex flex-wrap items-center justify-between gap-3">
        {/* Selector unificado: Mapa Visual / IA / Seguimiento */}
        <div className="inline-flex items-center p-1 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 shadow-xs">
          <button
            type="button"
            onClick={() => setSection('canvas')}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-all whitespace-nowrap shrink-0 ${
              section === 'canvas'
                ? 'text-white shadow-xs'
                : 'text-zinc-600 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800'
            }`}
            style={section === 'canvas' ? { backgroundColor: customization.primaryColor } : undefined}
          >
            <GitBranch className="w-3.5 h-3.5" />
            Mapa Visual
          </button>

          <button
            type="button"
            onClick={() => setSection('ai')}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-all whitespace-nowrap shrink-0 ${
              section === 'ai'
                ? 'text-white shadow-xs'
                : 'text-zinc-600 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800'
            }`}
            style={section === 'ai' ? { backgroundColor: customization.primaryColor } : undefined}
          >
            <BrainCircuit className="w-3.5 h-3.5" />
            Agente IA
          </button>

          <button
            type="button"
            onClick={() => setSection('tracking')}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-all whitespace-nowrap shrink-0 ${
              section === 'tracking'
                ? 'text-white shadow-xs'
                : 'text-zinc-600 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800'
            }`}
            style={section === 'tracking' ? { backgroundColor: customization.primaryColor } : undefined}
          >
            <BellRing className="w-3.5 h-3.5" />
            Seguimiento
            <span
              className={`text-[10px] font-mono px-1.5 py-0.5 rounded-md ${
                section === 'tracking'
                  ? 'bg-white/20 text-white'
                  : 'bg-zinc-100 dark:bg-zinc-800 text-zinc-600 dark:text-zinc-400'
              }`}
            >
              {activeTrackingCount}/{totalTrackingCount}
            </span>
          </button>

          <button
            type="button"
            onClick={() => setSection('metrics')}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-all whitespace-nowrap shrink-0 ${
              section === 'metrics'
                ? 'text-white shadow-xs'
                : 'text-zinc-600 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800'
            }`}
            style={section === 'metrics' ? { backgroundColor: customization.primaryColor } : undefined}
          >
            <BarChart3 className="w-3.5 h-3.5" />
            Métricas Carta
          </button>
        </div>

        {/* Acciones rápidas */}
        <div className="flex flex-wrap items-center gap-2">
          {onOpenInbox && (
            <button
              type="button"
              onClick={onOpenInbox}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-zinc-700 dark:text-zinc-200 hover:bg-zinc-50 dark:hover:bg-zinc-800 transition-colors whitespace-nowrap shrink-0"
            >
              <MessageSquare className="w-3.5 h-3.5 text-emerald-500" />
              Bandeja
            </button>
          )}
          <button
            type="button"
            onClick={handleSaveAndSyncServer}
            disabled={isSyncingServer}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold text-white transition-opacity hover:opacity-95 whitespace-nowrap shrink-0 shadow-xs"
            style={{ backgroundColor: customization.primaryColor }}
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isSyncingServer ? 'animate-spin' : ''}`} />
            {isSyncingServer ? 'Guardando...' : 'Guardar y Sincronizar'}
          </button>
        </div>
      </div>
      )}

      {/* Acciones rápidas compactas para Seguimiento / Métricas cuando se controla desde arriba */}
      {externalSection && section !== 'canvas' && section !== 'ai' && (
        <div className="flex flex-wrap items-center justify-end gap-2">
          <button
            type="button"
            onClick={handleSaveAndSyncServer}
            disabled={isSyncingServer}
            className="inline-flex items-center gap-1.5 px-4 h-10 rounded-full text-xs font-semibold text-white transition-all hover:opacity-95 whitespace-nowrap shrink-0 shadow-sm"
            style={{ backgroundColor: customization.primaryColor }}
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isSyncingServer ? 'animate-spin' : ''}`} />
            {isSyncingServer ? 'Guardando...' : 'Guardar y Sincronizar'}
          </button>
        </div>
      )}

      {/* VISTA 1: LIENZO VISUAL ROBUSTO (@xyflow/react) */}
      {section === 'canvas' && (
        <WhatsAppFlowCanvas
          nodes={config.flowNodes}
          selectedNodeId={selectedNode?.id || 'welcome'}
          primaryColor={customization.primaryColor}
          isDark={isDark}
          onSelectNode={setSelectedNodeId}
          onUpdateNode={handleUpdateNode}
          onUpdateAllNodes={(nextNodes) =>
            updateConfig((prev) => ({ ...prev, flowNodes: nextNodes }))
          }
          onAddNode={handleAddCustomNode}
          onDeleteNode={handleDeleteNode}
          onRestoreDefaults={handleRestoreDefaultFlows}
          onOpenInbox={onOpenInbox}
          onSaveAndSync={handleSaveAndSyncServer}
          isSyncing={isSyncingServer}
        />
      )}

      {/* VISTA LEGACY OCULTA */}
      {false && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          {/* Lista de pasos */}
          <div className="lg:col-span-4 saas-card p-4 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-sm font-bold text-zinc-900 dark:text-white">
                Pasos ({config.flowNodes.length})
              </h3>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={handleRestoreDefaultFlows}
                  title="Restaurar plantilla recomendada"
                  className="p-1.5 rounded-lg border border-zinc-200 dark:border-zinc-700 text-zinc-600 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => handleAddCustomNode('custom')}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-semibold text-white whitespace-nowrap shrink-0"
                  style={{ backgroundColor: customization.primaryColor }}
                >
                  <Plus className="w-3.5 h-3.5" />
                  Nuevo Paso
                </button>
              </div>
            </div>

            <div className="space-y-2">
              {config.flowNodes.map((node) => {
                const meta = getNodeVisualMeta(node.type);
                const Icon = meta.icon;
                const isSelected = selectedNode?.id === node.id;
                return (
                  <button
                    key={node.id}
                    type="button"
                    onClick={() => setSelectedNodeId(node.id)}
                    className={`w-full text-left p-3 rounded-xl border transition-all ${
                      isSelected
                        ? 'border-emerald-500 bg-emerald-500/10'
                        : 'border-zinc-200 dark:border-zinc-800 hover:bg-zinc-50 dark:hover:bg-zinc-800/50'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2 min-w-0">
                        <span
                          className="w-6 h-6 rounded-lg flex items-center justify-center text-white shrink-0"
                          style={{ backgroundColor: meta.color }}
                        >
                          <Icon className="w-3.5 h-3.5" />
                        </span>
                        <span className="font-semibold text-sm text-zinc-900 dark:text-white truncate">
                          {node.title}
                        </span>
                      </div>
                      <span
                        className={`text-[10px] font-bold px-2 py-0.5 rounded-full shrink-0 ${
                          node.enabled
                            ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                            : 'bg-zinc-200 dark:bg-zinc-800 text-zinc-500'
                        }`}
                      >
                        {node.enabled ? 'Activo' : 'Inactivo'}
                      </span>
                    </div>
                    <p className="text-[11px] text-zinc-500 dark:text-zinc-400 truncate mt-1.5">
                      {node.triggerKeywords.length > 0
                        ? `Activa con: ${node.triggerKeywords.join(', ')}`
                        : 'Se activa mediante botón'}
                    </p>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Editor simplificado */}
          <div className="lg:col-span-8 saas-card p-5 space-y-4">
            {selectedNode ? (
              <>
                <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-zinc-200/80 dark:border-zinc-800">
                  <div className="flex items-center gap-2">
                    <Sparkles className="w-4 h-4 text-emerald-500" />
                    <h3 className="font-bold text-zinc-900 dark:text-white">
                      {selectedNode.title}
                    </h3>
                  </div>
                  <div className="flex items-center gap-2">
                    <label className="inline-flex items-center gap-2 text-xs font-semibold cursor-pointer">
                      <input
                        type="checkbox"
                        checked={selectedNode.enabled}
                        onChange={(e) =>
                          handleUpdateNode(selectedNode.id, { enabled: e.target.checked })
                        }
                        className="accent-emerald-600"
                      />
                      Paso activo
                    </label>
                    {selectedNode.id !== 'welcome' && (
                      <button
                        type="button"
                        onClick={() => handleDeleteNode(selectedNode.id)}
                        className="p-1.5 rounded-lg text-rose-500 hover:bg-rose-500/10"
                        title="Eliminar paso"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    )}
                  </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-semibold text-zinc-600 dark:text-zinc-400 mb-1">
                      Nombre del Paso
                    </label>
                    <input
                      type="text"
                      value={selectedNode.title}
                      onChange={(e) => handleUpdateNode(selectedNode.id, { title: e.target.value })}
                      className="w-full px-3 py-2 rounded-lg border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-950 text-sm"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-zinc-600 dark:text-zinc-400 mb-1">
                      ¿Cómo responde el cliente?
                    </label>
                    <div className="grid grid-cols-3 gap-1.5">
                      {(
                        [
                          { id: 'buttons', label: 'Botones' },
                          { id: 'list', label: 'Lista' },
                          { id: 'text', label: 'Solo texto' },
                        ] as const
                      ).map((mode) => (
                        <button
                          key={mode.id}
                          type="button"
                          onClick={() =>
                            handleUpdateNode(selectedNode.id, { interactionType: mode.id })
                          }
                          className={`py-2 px-2 rounded-lg text-xs font-semibold border transition-all ${
                            selectedNode.interactionType === mode.id
                              ? 'border-emerald-500 bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                              : 'border-zinc-200 dark:border-zinc-700 text-zinc-600 dark:text-zinc-400'
                          }`}
                        >
                          {mode.label}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>

                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="text-xs font-semibold text-zinc-600 dark:text-zinc-400">
                      Mensaje que envía el Bot
                    </label>
                    <div className="flex items-center gap-1">
                      {['{{marca}}', '{{link_tienda}}'].map((v) => (
                        <button
                          key={v}
                          type="button"
                          onClick={() =>
                            handleUpdateNode(selectedNode.id, {
                              messageBody: `${selectedNode.messageBody}${selectedNode.messageBody ? ' ' : ''}${v}`,
                            })
                          }
                          className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-zinc-100 dark:bg-zinc-800 text-zinc-600 dark:text-zinc-300 hover:bg-emerald-500/15 hover:text-emerald-600"
                        >
                          +{v}
                        </button>
                      ))}
                    </div>
                  </div>
                  <textarea
                    rows={4}
                    value={selectedNode.messageBody}
                    onChange={(e) =>
                      handleUpdateNode(selectedNode.id, { messageBody: e.target.value })
                    }
                    className="w-full px-3 py-2 rounded-lg border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-950 text-sm"
                  />
                </div>

                {selectedNode.interactionType !== 'text' && (
                  <div className="space-y-2.5">
                    <div className="flex items-center justify-between">
                      <label className="text-xs font-semibold text-zinc-600 dark:text-zinc-400">
                        Opciones y destino
                      </label>
                      <button
                        type="button"
                        onClick={() =>
                          handleUpdateNode(selectedNode.id, {
                            options: [
                              ...selectedNode.options,
                              {
                                id: `opt_${Date.now()}`,
                                label: 'Nueva opción',
                                nextNodeId: 'welcome',
                              },
                            ],
                          })
                        }
                        className="text-xs font-semibold text-emerald-600 hover:underline inline-flex items-center gap-1"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        Añadir botón
                      </button>
                    </div>

                    {selectedNode.options.map((opt, idx) => (
                      <div
                        key={opt.id}
                        className="grid grid-cols-1 md:grid-cols-12 gap-2 items-center"
                      >
                        <input
                          type="text"
                          value={opt.label}
                          maxLength={24}
                          onChange={(e) => {
                            const next = [...selectedNode.options];
                            next[idx] = { ...opt, label: e.target.value };
                            handleUpdateNode(selectedNode.id, { options: next });
                          }}
                          placeholder="Texto del botón"
                          className="md:col-span-5 px-3 py-2 rounded-lg border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-950 text-xs"
                        />
                        <select
                          value={opt.nextNodeId}
                          onChange={(e) => {
                            const next = [...selectedNode.options];
                            next[idx] = { ...opt, nextNodeId: e.target.value };
                            handleUpdateNode(selectedNode.id, { options: next });
                          }}
                          className="md:col-span-6 px-3 py-2 rounded-lg border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-950 text-xs"
                        >
                          <option value="">Sin destino asignado</option>
                          {config.flowNodes
                            .filter((n) => n.id !== selectedNode.id)
                            .map((n) => (
                              <option key={n.id} value={n.id}>
                                Ir a → {n.title}
                              </option>
                            ))}
                        </select>
                        <button
                          type="button"
                          onClick={() =>
                            handleUpdateNode(selectedNode.id, {
                              options: selectedNode.options.filter((_, i) => i !== idx),
                            })
                          }
                          className="md:col-span-1 p-2 text-rose-500 hover:bg-rose-500/10 rounded-lg justify-self-end"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    ))}
                  </div>
                )}

                <div>
                  <label className="block text-xs font-semibold text-zinc-600 dark:text-zinc-400 mb-1">
                    Palabras clave disparadoras (separadas por coma)
                  </label>
                  <input
                    type="text"
                    value={selectedNode.triggerKeywords.join(', ')}
                    onChange={(e) =>
                      handleUpdateNode(selectedNode.id, {
                        triggerKeywords: e.target.value
                          .split(',')
                          .map((s) => s.trim())
                          .filter(Boolean),
                      })
                    }
                    className="w-full px-3 py-2 rounded-lg border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-950 text-sm"
                  />
                </div>
              </>
            ) : null}
          </div>
        </div>
      )}

      {/* VISTA 2B: AGENTE IA & MINI BASE DE CONOCIMIENTO */}
      {section === 'ai' && (
        <WhatsAppAiKnowledgePanel
          config={config}
          onUpdateConfig={updateConfig}
          onSaveAndSync={handleSaveAndSyncServer}
          isSyncing={isSyncingServer}
        />
      )}

      {/* VISTA 4: MÉTRICAS DE CARTA WEBVIEW (/carta) */}
      {section === 'metrics' && <WebviewMetricsPanel />}

      {/* VISTA 3: SEGUIMIENTO DE PEDIDOS UNIFICADO Y OTP DE REGISTRO */}
      {section === 'tracking' && (
        <div className="space-y-4">
          {/* TARJETA DE VERIFICACIÓN OTP POR WHATSAPP */}
          {(() => {
            const otpCfg = config.otpConfig || createDefaultOtpConfig();
            const updateOtp = (patch: Partial<typeof otpCfg>) =>
              updateConfig((prev) => ({
                ...prev,
                otpConfig: {
                  ...(prev.otpConfig || createDefaultOtpConfig()),
                  ...patch,
                },
              }));
            return (
              <div className="saas-card p-4 space-y-3 border-emerald-200/80 dark:border-emerald-500/25">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span
                        className={`w-2 h-2 rounded-full shrink-0 ${
                          otpCfg.enabled ? 'bg-emerald-500' : 'bg-zinc-400'
                        }`}
                      />
                      <h3 className="font-bold text-sm text-zinc-900 dark:text-white">
                        Verificación OTP al Registrar Cliente (WhatsApp)
                      </h3>
                      <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-emerald-100 dark:bg-emerald-500/20 text-emerald-700 dark:text-emerald-300">
                        6 dígitos
                      </span>
                    </div>
                    <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5">
                      Envía un código OTP de 6 dígitos por WhatsApp cuando un cliente nuevo registra su número en la Tienda Virtual o Checkout.
                    </p>
                  </div>
                  <label className="inline-flex items-center gap-1.5 text-xs font-semibold cursor-pointer shrink-0">
                    <input
                      type="checkbox"
                      checked={otpCfg.enabled}
                      onChange={(e) => updateOtp({ enabled: e.target.checked })}
                      className="w-4 h-4 accent-emerald-600"
                    />
                    {otpCfg.enabled ? 'Activo' : 'Inactivo'}
                  </label>
                </div>

                {otpCfg.enabled && (
                  <div className="space-y-3 pt-1">
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                      <div>
                        <label className="block text-[11px] font-semibold text-zinc-500 mb-1">
                          Expiración (minutos)
                        </label>
                        <input
                          type="number"
                          min={2}
                          max={15}
                          value={otpCfg.expiryMinutes}
                          onChange={(e) =>
                            updateOtp({ expiryMinutes: Math.max(2, Math.min(15, Number(e.target.value) || 5)) })
                          }
                          className="w-full px-2.5 py-1.5 rounded-lg border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-950 text-xs font-mono"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-semibold text-zinc-500 mb-1">
                          Espera entre reenvíos (seg)
                        </label>
                        <input
                          type="number"
                          min={20}
                          max={180}
                          value={otpCfg.resendCooldownSeconds}
                          onChange={(e) =>
                            updateOtp({
                              resendCooldownSeconds: Math.max(20, Math.min(180, Number(e.target.value) || 60)),
                            })
                          }
                          className="w-full px-2.5 py-1.5 rounded-lg border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-950 text-xs font-mono"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-semibold text-zinc-500 mb-1">
                          Plantilla Meta (Autenticación OTP)
                        </label>
                        <div className="flex items-center gap-2">
                          <input
                            type="text"
                            value={otpCfg.templateName}
                            onChange={(e) => updateOtp({ templateName: e.target.value })}
                            placeholder="codigo_otp_auth"
                            className="flex-1 min-w-0 px-2.5 py-1.5 rounded-lg border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-950 text-xs font-mono"
                          />
                          <label className="inline-flex items-center gap-1 text-[11px] text-zinc-600 dark:text-zinc-300 cursor-pointer shrink-0">
                            <input
                              type="checkbox"
                              checked={otpCfg.useMetaTemplate}
                              onChange={(e) => updateOtp({ useMetaTemplate: e.target.checked })}
                              className="accent-emerald-600"
                            />
                            Template
                          </label>
                        </div>
                        <div className="mt-1.5 flex items-center justify-between gap-2">
                          <span className="text-[10px] text-zinc-400">
                            Usa un nombre nuevo si el anterior fue rechazado.
                          </span>
                          <button
                            type="button"
                            disabled={isCreatingOtpTemplate}
                            onClick={async () => {
                              const rawName = (otpCfg.templateName || '').trim().toLowerCase();
                              const targetName =
                                !rawName || rawName === 'codigo_verificacion_otp'
                                  ? 'codigo_otp_auth'
                                  : rawName;
                              const activeCreds = resolveActiveCredentials(
                                config,
                                activeTenant?.id || 'central'
                              );
                              setIsCreatingOtpTemplate(true);
                              const res = await createOctuviaTemplate({
                                octuviaApiKey: activeCreds?.octuviaApiKey || '',
                                accountId: activeCreds?.octuviaAccountId || '',
                                name: targetName,
                                language: otpCfg.templateLanguage || 'es',
                                category: 'AUTHENTICATION',
                                codeExpirationMinutes: otpCfg.expiryMinutes || 5,
                                serverBaseUrl: config.realtimeServerUrl,
                              });
                              setIsCreatingOtpTemplate(false);
                              if (res.ok && res.template) {
                                const createdName = res.template.name || targetName;
                                const nextConfig: WhatsAppModuleConfig = {
                                  ...config,
                                  otpConfig: {
                                    ...otpCfg,
                                    templateName: createdName,
                                    useMetaTemplate: true,
                                  },
                                };
                                setConfig(nextConfig);
                                saveWhatsAppConfig(nextConfig);
                                void handleSyncServer(nextConfig);
                                dispatchToast(
                                  'Plantilla OTP oficial creada',
                                  `"${createdName}" (${res.template.status}) fue enviada a Meta como Autenticación y sincronizada.`,
                                  'success'
                                );
                              } else {
                                openNoticeModal({
                                  title: 'No se pudo crear la plantilla OTP',
                                  message:
                                    res.error ||
                                    'Verifica tu API Key / Account ID de Octuvia o intenta con otro nombre en snake_case.',
                                  tone: 'warning',
                                  confirmLabel: 'Entendido',
                                  hideCancel: true,
                                });
                              }
                            }}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 text-white text-[11px] font-semibold transition-colors whitespace-nowrap shrink-0"
                          >
                            <Sparkles className="w-3 h-3" />
                            {isCreatingOtpTemplate ? 'Creando...' : 'Crear OTP oficial'}
                          </button>
                        </div>
                      </div>
                    </div>

                    <div>
                      <div className="flex flex-wrap items-center justify-between gap-1.5 mb-2">
                        <label className="text-[11px] font-semibold text-zinc-600 dark:text-zinc-300">
                          Mensaje OTP (texto libre o respaldo si la plantilla Meta no está aprobada)
                        </label>
                        <div className="flex flex-wrap items-center gap-1.5">
                          {['{{codigo}}', '{{marca}}', '{{minutos}}'].map((v) => (
                            <button
                              key={v}
                              type="button"
                              onClick={() =>
                                updateOtp({
                                  messageTemplate: `${otpCfg.messageTemplate ? `${otpCfg.messageTemplate} ` : ''}${v}`,
                                })
                              }
                              title={`Clic para insertar ${v}`}
                              className="inline-flex items-center gap-1 h-7 px-2.5 rounded-full text-[11px] font-mono font-semibold bg-violet-500/10 dark:bg-violet-500/15 border border-violet-500/25 text-violet-700 dark:text-violet-300 hover:bg-violet-500/20 active:scale-[0.96] transition-all whitespace-nowrap shrink-0"
                            >
                              <span className="w-1.5 h-1.5 rounded-full bg-violet-500" />
                              {v}
                            </button>
                          ))}
                        </div>
                      </div>
                      <textarea
                        rows={2}
                        value={otpCfg.messageTemplate}
                        onChange={(e) => updateOtp({ messageTemplate: e.target.value })}
                        className="w-full px-3.5 py-2.5 rounded-2xl border border-zinc-200 dark:border-zinc-700 bg-zinc-50/70 dark:bg-zinc-900 text-xs text-zinc-900 dark:text-white leading-relaxed focus:outline-none focus:ring-2 focus:ring-violet-500/25 focus:border-violet-400 transition-all"
                      />
                    </div>
                  </div>
                )}
              </div>
            );
          })()}

          <div className="flex flex-wrap items-center justify-between gap-2.5 px-1">
            <p className="text-xs text-zinc-500 dark:text-zinc-400">
              Mensajes automáticos que se envían por WhatsApp cuando Cocina KDS, POS o Delivery cambia el estado del pedido.
            </p>
            <div className="flex flex-wrap gap-1.5">
              {TEMPLATE_VARIABLES.map((v) => (
                <button
                  key={v}
                  type="button"
                  onClick={() => {
                    navigator.clipboard?.writeText(v).catch(() => {});
                    dispatchToast('Variable copiada', `Se copió ${v} al portapapeles.`, 'info');
                  }}
                  title={`Clic para copiar ${v}`}
                  className="inline-flex items-center gap-1 h-7 px-2.5 rounded-full text-[11px] font-mono font-semibold bg-emerald-500/10 dark:bg-emerald-500/15 border border-emerald-500/25 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-500/20 active:scale-[0.96] transition-all whitespace-nowrap shrink-0"
                >
                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
                  {v}
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {config.orderNotifications.map((rule) => {
              const showAdvanced = Boolean(expandedTrackingAdvanced[rule.status]);
              return (
                <div
                  key={rule.status}
                  className={`saas-card p-4 space-y-3 transition-opacity ${
                    rule.enabled ? '' : 'opacity-70'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 min-w-0">
                      <span
                        className={`w-2 h-2 rounded-full shrink-0 ${
                          rule.enabled ? 'bg-emerald-500' : 'bg-zinc-400'
                        }`}
                      />
                      <h3 className="font-bold text-sm text-zinc-900 dark:text-white truncate">
                        {rule.label}
                      </h3>
                      <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-zinc-100 dark:bg-zinc-800 text-zinc-500">
                        {rule.status}
                      </span>
                    </div>

                    <label className="inline-flex items-center gap-1.5 text-xs font-semibold cursor-pointer shrink-0">
                      <input
                        type="checkbox"
                        checked={rule.enabled}
                        onChange={(e) =>
                          updateConfig((prev) => ({
                            ...prev,
                            orderNotifications: prev.orderNotifications.map((r) =>
                              r.status === rule.status ? { ...r, enabled: e.target.checked } : r
                            ),
                          }))
                        }
                        className="w-4 h-4 accent-emerald-600"
                      />
                      {rule.enabled ? 'Activo' : 'Inactivo'}
                    </label>
                  </div>

                  <textarea
                    rows={3}
                    value={rule.bodyText}
                    onChange={(e) =>
                      updateConfig((prev) => ({
                        ...prev,
                        orderNotifications: prev.orderNotifications.map((r) =>
                          r.status === rule.status ? { ...r, bodyText: e.target.value } : r
                        ),
                      }))
                    }
                    className="w-full px-3 py-2 rounded-lg border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-950 text-xs leading-relaxed"
                  />

                  <div className="flex items-center justify-between pt-0.5">
                    <button
                      type="button"
                      onClick={() =>
                        setExpandedTrackingAdvanced((prev) => ({
                          ...prev,
                          [rule.status]: !prev[rule.status],
                        }))
                      }
                      className="inline-flex items-center gap-1 text-[11px] font-semibold text-zinc-500 hover:text-zinc-800 dark:hover:text-zinc-200"
                    >
                      {showAdvanced ? (
                        <ChevronUp className="w-3.5 h-3.5" />
                      ) : (
                        <ChevronDown className="w-3.5 h-3.5" />
                      )}
                      Plantilla Meta ({rule.useMetaTemplate ? rule.templateName || 'Activa' : 'Texto libre'})
                    </button>
                  </div>

                  {showAdvanced && (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-2 border-t border-zinc-100 dark:border-zinc-800">
                      <div>
                        <label className="block text-[11px] font-semibold text-zinc-500 mb-1">
                          Plantilla Meta (Utility)
                        </label>
                        <input
                          type="text"
                          value={rule.templateName}
                          onChange={(e) =>
                            updateConfig((prev) => ({
                              ...prev,
                              orderNotifications: prev.orderNotifications.map((r) =>
                                r.status === rule.status ? { ...r, templateName: e.target.value } : r
                              ),
                            }))
                          }
                          className="w-full px-2.5 py-1.5 rounded-lg border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-950 text-xs font-mono"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-semibold text-zinc-500 mb-1">
                          Idioma y modo
                        </label>
                        <div className="flex items-center gap-2">
                          <input
                            type="text"
                            value={rule.templateLanguage}
                            onChange={(e) =>
                              updateConfig((prev) => ({
                                ...prev,
                                orderNotifications: prev.orderNotifications.map((r) =>
                                  r.status === rule.status
                                    ? { ...r, templateLanguage: e.target.value }
                                    : r
                                ),
                              }))
                            }
                            className="w-16 px-2 py-1.5 rounded-lg border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-950 text-xs font-mono"
                          />
                          <label className="inline-flex items-center gap-1.5 text-[11px] text-zinc-600 dark:text-zinc-300 cursor-pointer">
                            <input
                              type="checkbox"
                              checked={rule.useMetaTemplate}
                              onChange={(e) =>
                                updateConfig((prev) => ({
                                  ...prev,
                                  orderNotifications: prev.orderNotifications.map((r) =>
                                    r.status === rule.status
                                      ? { ...r, useMetaTemplate: e.target.checked }
                                      : r
                                  ),
                                }))
                              }
                              className="accent-emerald-600"
                            />
                            Usar Template Meta
                          </label>
                        </div>
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
};
