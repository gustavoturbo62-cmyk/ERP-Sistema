import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ReactFlow,
  ReactFlowProvider,
  Background,
  BackgroundVariant,
  Controls,
  MiniMap,
  Handle,
  Position,
  MarkerType,
  useReactFlow,
  useNodesState,
  type Node,
  type Edge,
  type NodeProps,
  type Connection,
  type OnNodeDrag,
} from '@xyflow/react';
import '@xyflow/react/dist/style.css';
import {
  Plus,
  Trash2,
  RotateCcw,
  Maximize2,
  Bot,
  ShoppingBag,
  ExternalLink,
  Search,
  HelpCircle,
  UserCheck,
  MessageSquare,
  Store,
  X,
  Sparkles,
  LayoutGrid,
  BrainCircuit,
  MapPin,
  Navigation,
  Image as ImageIcon,
  Link2,
  Zap,
  List,
  Phone,
  PackageCheck,
  Workflow,
  UserRound,
  Images,
  Eraser,
  MousePointerClick,
  Pencil,
  Save,
  RefreshCw,
} from 'lucide-react';
import { WhatsAppFlowNode, WhatsAppFlowNodeType, WhatsAppTriggerMode } from '../../types/whatsapp';

export type WhatsAppNodePresetKey =
  | 'ai_agent'
  | 'send_location'
  | 'request_location'
  | 'send_media'
  | 'cta_url'
  | 'custom'
  | 'promo'
  | 'branch_select'
  | 'faq'
  | 'store_link'
  | 'order_status'
  | 'handoff';

interface WhatsAppFlowCanvasProps {
  nodes: WhatsAppFlowNode[];
  selectedNodeId: string;
  primaryColor: string;
  isDark?: boolean;
  onSelectNode: (nodeId: string) => void;
  onUpdateNode: (nodeId: string, patch: Partial<WhatsAppFlowNode>) => void;
  onUpdateAllNodes: (nodes: WhatsAppFlowNode[]) => void;
  onAddNode: (preset?: WhatsAppNodePresetKey) => void;
  onDeleteNode: (nodeId: string) => void;
  onRestoreDefaults: () => void;
  onTestBot?: () => void;
  onOpenInbox?: () => void;
  onSaveAndSync?: () => void;
  isSyncing?: boolean;
}

interface TriggerNodeData extends Record<string, unknown> {
  keywords: string[];
  triggerMode: WhatsAppTriggerMode;
  detectActivePaidOrder: boolean;
  requestContactPhoneForBsuid: boolean;
  isSelected: boolean;
  onSelectTrigger: () => void;
}

interface ChatbotNodeData extends Record<string, unknown> {
  flowNode: WhatsAppFlowNode;
  allNodeIds: Set<string>;
  isSelected: boolean;
  onSelectSelf: (nodeId: string) => void;
  onEditButton: (nodeId: string, optionId: string) => void;
}

type TriggerRFNode = Node<TriggerNodeData, 'triggerNode'>;
type ChatbotRFNode = Node<ChatbotNodeData, 'chatbotNode'>;
type AnyRFNode = TriggerRFNode | ChatbotRFNode;

function getFallbackPosition(index: number): { x: number; y: number } {
  if (index === 0) return { x: 360, y: 140 };
  const row = index - 1;
  return { x: 760, y: 20 + row * 195 };
}

export function getNodeVisualMeta(type: WhatsAppFlowNodeType) {
  switch (type) {
    case 'welcome':
      return { color: '#10b981', badge: 'Inicio', icon: MessageSquare };
    case 'order_catalog':
      return { color: '#f97316', badge: 'Catálogo', icon: ShoppingBag };
    case 'branch_select':
      return { color: '#14b8a6', badge: 'Sucursal', icon: Store };
    case 'store_link':
      return { color: '#4f46e5', badge: 'Tienda', icon: ExternalLink };
    case 'order_status':
      return { color: '#0ea5e9', badge: 'Tracking', icon: Search };
    case 'faq':
      return { color: '#8b5cf6', badge: 'FAQ', icon: HelpCircle };
    case 'ai_agent':
      return { color: '#7c3aed', badge: 'IA', icon: BrainCircuit };
    case 'send_location':
      return { color: '#e11d48', badge: 'GPS', icon: MapPin };
    case 'request_location':
      return { color: '#0284c7', badge: 'Pedir GPS', icon: Navigation };
    case 'send_media':
      return { color: '#db2777', badge: 'Media', icon: ImageIcon };
    case 'cta_url':
      return { color: '#4f46e5', badge: 'CTA URL', icon: Link2 };
    case 'handoff':
      return { color: '#f59e0b', badge: 'Asesor', icon: UserCheck };
    default:
      return { color: '#10b981', badge: 'Mensaje', icon: MessageSquare };
  }
}

/* ============================================================================
 * NODO DISPARADOR ESTILO MANYCHAT ("⚡ Cuando...")
 * ============================================================================ */
const TriggerNodeComponent: React.FC<NodeProps<TriggerRFNode>> = ({ data }) => {
  const { keywords, triggerMode, detectActivePaidOrder, requestContactPhoneForBsuid, isSelected, onSelectTrigger } = data;
  return (
    <div
      onClick={onSelectTrigger}
      className={`w-[260px] rounded-2xl bg-white dark:bg-zinc-900 shadow-md transition-all select-none cursor-pointer ${
        isSelected
          ? 'border-2 border-blue-500 shadow-blue-500/15'
          : 'border border-zinc-200 dark:border-zinc-800 hover:border-zinc-300 dark:hover:border-zinc-700'
      }`}
    >
      <div className="p-4 space-y-3">
        <div className="flex items-center justify-between gap-2 text-zinc-900 dark:text-white font-bold text-xs">
          <span className="flex items-center gap-2">
            <Zap className="w-4 h-4 text-amber-500 shrink-0" />
            <span>Cuando...</span>
          </span>
          {triggerMode !== 'keywords' && (
            <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-700 dark:text-emerald-300">
              {triggerMode === 'first_message' ? 'Inicio chat' : 'Todo mensaje'}
            </span>
          )}
        </div>

        <p className="text-[11px] text-zinc-500 dark:text-zinc-400 leading-relaxed">
          {triggerMode === 'first_message'
            ? 'Un cliente inicia conversación en WhatsApp (primer mensaje o tras 24 h), escriba lo que escriba.'
            : triggerMode === 'any_message'
              ? 'Un cliente envía cualquier mensaje en WhatsApp (sin depender de palabras exactas).'
              : 'Un cliente envía una palabra clave en WhatsApp para iniciar el flujo.'}
        </p>

        {detectActivePaidOrder && (
          <div className="flex items-center gap-1.5 text-[10px] font-semibold px-2 py-1 rounded-lg bg-indigo-50 dark:bg-indigo-950/50 text-indigo-700 dark:text-indigo-300 border border-indigo-200/70 dark:border-indigo-800/60">
            <PackageCheck className="w-3.5 h-3.5 shrink-0" />
            <span>Si tiene pedido pagado activo → ver estado</span>
          </div>
        )}

        {requestContactPhoneForBsuid && (
          <div className="flex items-center gap-1.5 text-[10px] font-semibold px-2 py-1 rounded-lg bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 border border-emerald-200/70 dark:border-emerald-800/60">
            <Phone className="w-3.5 h-3.5 shrink-0" />
            <span>Si usa @usuario → pedir celular nativo</span>
          </div>
        )}

        {keywords.length > 0 && (
          <div className="flex flex-wrap gap-1">
            {keywords.slice(0, 5).map((kw) => (
              <span
                key={kw}
                className="text-[10px] font-semibold px-2 py-0.5 rounded-md bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300 border border-blue-200/70 dark:border-blue-800/60"
              >
                {kw}
              </span>
            ))}
            {keywords.length > 5 && (
              <span className="text-[10px] text-zinc-400 font-semibold">+{keywords.length - 5}</span>
            )}
          </div>
        )}

        <div className="w-full py-2 px-3 rounded-xl border border-dashed border-blue-400/80 bg-blue-50/40 dark:bg-blue-950/20 text-center text-[11px] font-bold text-blue-600 dark:text-blue-400">
          + Nuevo disparador
        </div>
      </div>

      <div className="px-4 py-2 border-t border-zinc-100 dark:border-zinc-800 flex items-center justify-end relative">
        <span className="text-[11px] font-medium text-zinc-400 mr-2">Entonces</span>
        <Handle
          type="source"
          position={Position.Right}
          id="trigger_out"
          className="!w-3 !h-3 !bg-zinc-400 !border-2 !border-white dark:!border-zinc-900"
        />
      </div>
    </div>
  );
};

/* ============================================================================
 * NODO MENSAJE ESTILO MANYCHAT ("WhatsApp / Enviar mensaje")
 * ============================================================================ */
const ChatbotNodeComponent: React.FC<NodeProps<ChatbotRFNode>> = ({ data }) => {
  const { flowNode, allNodeIds, isSelected, onSelectSelf, onEditButton } = data;
  const meta = getNodeVisualMeta(flowNode.type);
  const Icon = meta.icon;
  const iType = flowNode.interactionType || 'buttons';

  return (
    <div
      onClick={() => onSelectSelf(flowNode.id)}
      className={`w-[275px] rounded-2xl bg-white dark:bg-zinc-900 shadow-md transition-all select-none cursor-pointer ${
        isSelected
          ? 'border-2 border-emerald-500 shadow-emerald-500/15'
          : 'border border-zinc-200 dark:border-zinc-800 hover:border-zinc-300 dark:hover:border-zinc-700'
      } ${!flowNode.enabled ? 'opacity-50' : ''}`}
    >
      <Handle
        type="target"
        position={Position.Left}
        className="!w-3 !h-3 !bg-zinc-400 dark:!bg-zinc-500 !border-2 !border-white dark:!border-zinc-900 hover:!bg-emerald-500"
        style={{ top: 28 }}
      />

      {/* Cabecera ManyChat */}
      <div className="px-3.5 py-2.5 flex items-center gap-2.5">
        <span
          className="w-7 h-7 rounded-full flex items-center justify-center text-white shrink-0 shadow-xs"
          style={{ backgroundColor: meta.color }}
        >
          <Icon className="w-3.5 h-3.5" />
        </span>
        <div className="min-w-0 flex-1">
          <div className="text-[10px] font-semibold text-zinc-400 leading-none">WhatsApp</div>
          <div className="text-xs font-bold text-zinc-900 dark:text-white truncate mt-0.5">
            {flowNode.title}
          </div>
        </div>
        <div className="flex items-center gap-1 shrink-0">
          {(flowNode.aiAssistEnabled || flowNode.type === 'ai_agent') && (
            <span className="inline-flex items-center gap-0.5 text-[9px] font-extrabold uppercase px-1.5 py-0.5 rounded bg-violet-100 dark:bg-violet-950/70 text-violet-700 dark:text-violet-300 border border-violet-200 dark:border-violet-800">
              <Sparkles className="w-2.5 h-2.5" />
              IA
            </span>
          )}
          <span className="text-[9px] font-bold uppercase px-1.5 py-0.5 rounded bg-zinc-100 dark:bg-zinc-800 text-zinc-500 dark:text-zinc-400">
            {iType === 'cta_url'
              ? 'CTA URL'
              : iType === 'carousel'
                ? 'Carrusel'
                : iType === 'catalog'
                  ? 'Catálogo'
                  : iType === 'flow'
                    ? 'Flow'
                    : iType === 'list'
                      ? 'Lista'
                      : iType === 'buttons'
                        ? 'Botones'
                        : meta.badge}
          </span>
        </div>
      </div>

      {/* Burbuja interior gris suave (exacto a ManyChat) */}
      <div className="px-3 pb-3">
        <div className="rounded-xl bg-zinc-50 dark:bg-zinc-800/70 border border-zinc-100 dark:border-zinc-800 p-2.5 space-y-2">
          <p className="text-[11px] text-zinc-700 dark:text-zinc-300 line-clamp-3 leading-relaxed whitespace-pre-wrap">
            {flowNode.messageBody || 'Añadir texto...'}
          </p>

          {/* CTA URL preview */}
          {(iType === 'cta_url' || flowNode.type === 'cta_url') && (
            <div className="py-1.5 px-2.5 rounded-lg bg-white dark:bg-zinc-900 border border-indigo-200 dark:border-indigo-800/70 flex items-center justify-center gap-1.5 text-[11px] font-bold text-indigo-600 dark:text-indigo-400">
              <ExternalLink className="w-3 h-3 shrink-0" />
              <span className="truncate">{flowNode.ctaLabel || 'Ver tienda'}</span>
            </div>
          )}

          {/* Catálogo / Flow / Producto / Carrusel / Llamada preview */}
          {iType === 'catalog' && (
            <div className="py-1.5 px-2.5 rounded-lg bg-white dark:bg-zinc-900 border border-emerald-200 dark:border-emerald-800/70 flex items-center justify-center gap-1.5 text-[11px] font-bold text-emerald-600">
              <Store className="w-3 h-3" /> Ver catálogo WhatsApp
            </div>
          )}
          {iType === 'flow' && (
            <div className="py-1.5 px-2.5 rounded-lg bg-white dark:bg-zinc-900 border border-emerald-200 dark:border-emerald-800/70 flex items-center justify-center gap-1.5 text-[11px] font-bold text-emerald-600">
              <Workflow className="w-3 h-3" /> {flowNode.flowMeta?.flowCta || 'Abrir Flow'}
            </div>
          )}
          {iType === 'carousel' && (
            <div className="py-1.5 px-2.5 rounded-lg bg-white dark:bg-zinc-900 border border-violet-200 dark:border-violet-800/70 flex items-center justify-center gap-1.5 text-[11px] font-bold text-violet-600">
              <Images className="w-3 h-3" /> Carrusel ({flowNode.carouselCards?.length || 0} tarjetas)
            </div>
          )}
          {iType === 'call' && (
            <div className="py-1.5 px-2.5 rounded-lg bg-white dark:bg-zinc-900 border border-teal-200 dark:border-teal-800/70 flex items-center justify-center gap-1.5 text-[11px] font-bold text-teal-600">
              <Phone className="w-3 h-3" /> {flowNode.callMeta?.displayText || 'Llamar ahora'}
            </div>
          )}

          {/* Botones interactivos con puertos circulares a la derecha */}
          {(iType === 'buttons' || iType === 'list') && flowNode.options.length > 0 && (
            <div className="space-y-1.5 pt-0.5">
              {flowNode.options.map((opt) => {
                const isConnected = Boolean(opt.nextNodeId && allNodeIds.has(opt.nextNodeId));
                return (
                  <div
                    key={opt.id}
                    onClick={(e) => {
                      e.stopPropagation();
                      onEditButton(flowNode.id, opt.id);
                    }}
                    className="relative flex items-center justify-between gap-2 px-3 py-1.5 rounded-lg bg-white dark:bg-zinc-900 border border-zinc-200/90 dark:border-zinc-700 hover:border-blue-400 text-[11px] font-semibold text-zinc-800 dark:text-zinc-100 shadow-2xs transition-colors"
                  >
                    <span className="truncate flex-1 text-center">{opt.label || 'Botón'}</span>
                    <Handle
                      type="source"
                      position={Position.Right}
                      id={`opt:${opt.id}`}
                      className={`!w-3 !h-3 !border-2 !border-white dark:!border-zinc-900 !-right-[7px] ${
                        isConnected ? '!bg-emerald-500' : '!bg-zinc-300 dark:!bg-zinc-600 hover:!bg-blue-500'
                      }`}
                    />
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>

      <div className="px-3.5 py-1.5 border-t border-zinc-100 dark:border-zinc-800 flex items-center justify-end">
        <span className="text-[10px] text-zinc-400">Siguiente paso</span>
      </div>
    </div>
  );
};

const nodeTypes = {
  triggerNode: TriggerNodeComponent,
  chatbotNode: ChatbotNodeComponent,
};

/* ============================================================================
 * LIENZO + BARRA LATERAL IZQUIERDA ESTILO MANYCHAT + POPOVER "EDITAR BOTÓN"
 * ============================================================================ */
const InnerFlowCanvas: React.FC<WhatsAppFlowCanvasProps> = ({
  nodes,
  selectedNodeId,
  primaryColor,
  isDark = false,
  onSelectNode,
  onUpdateNode,
  onUpdateAllNodes,
  onAddNode,
  onDeleteNode,
  onRestoreDefaults,
  onTestBot,
  onOpenInbox,
  onSaveAndSync,
  isSyncing = false,
}) => {
  const { fitView } = useReactFlow();
  const [sidebarTarget, setSidebarTarget] = useState<'node' | 'trigger'>('node');
  const [inspectorOpen, setInspectorOpen] = useState(false);
  const [fabMenuOpen, setFabMenuOpen] = useState(false);
  const [editingButton, setEditingButton] = useState<{ nodeId: string; optionId: string } | null>(null);
  const [newKeywordInput, setNewKeywordInput] = useState('');

  const welcomeNode = useMemo(
    () => nodes.find((n) => n.id === 'welcome' || n.type === 'welcome') || nodes[0] || null,
    [nodes]
  );

  const selectedNode = useMemo(
    () => nodes.find((n) => n.id === selectedNodeId) || nodes[0] || null,
    [nodes, selectedNodeId]
  );

  const allNodeIds = useMemo(() => new Set(nodes.map((n) => n.id)), [nodes]);

  const handleSelectSelf = useCallback(
    (nodeId: string) => {
      onSelectNode(nodeId);
      setSidebarTarget('node');
      setInspectorOpen(true);
      setFabMenuOpen(false);
      setEditingButton(null);
    },
    [onSelectNode]
  );

  const handleEditButton = useCallback(
    (nodeId: string, optionId: string) => {
      onSelectNode(nodeId);
      setSidebarTarget('node');
      setInspectorOpen(true);
      setFabMenuOpen(false);
      setEditingButton({ nodeId, optionId });
    },
    [onSelectNode]
  );

  const handleSelectTrigger = useCallback(() => {
    setSidebarTarget('trigger');
    setInspectorOpen(true);
    setFabMenuOpen(false);
    setEditingButton(null);
  }, []);

  const computedRFNodes = useMemo<AnyRFNode[]>(() => {
    const triggerRF: TriggerRFNode = {
      id: '__trigger__',
      type: 'triggerNode',
      position: { x: 24, y: 145 },
      draggable: true,
      data: {
        keywords: welcomeNode?.triggerKeywords || [],
        triggerMode: welcomeNode?.triggerMode || 'keywords',
        detectActivePaidOrder: welcomeNode?.detectActivePaidOrder !== false,
        requestContactPhoneForBsuid: welcomeNode?.requestContactPhoneForBsuid !== false,
        isSelected: sidebarTarget === 'trigger',
        onSelectTrigger: handleSelectTrigger,
      },
    };

    const flowRF: ChatbotRFNode[] = nodes.map((flowNode, index) => ({
      id: flowNode.id,
      type: 'chatbotNode',
      position: flowNode.position || getFallbackPosition(index),
      data: {
        flowNode,
        allNodeIds,
        isSelected: sidebarTarget === 'node' && flowNode.id === selectedNodeId,
        onSelectSelf: handleSelectSelf,
        onEditButton: handleEditButton,
      },
    }));

    return [triggerRF, ...flowRF];
  }, [nodes, allNodeIds, selectedNodeId, sidebarTarget, welcomeNode, handleSelectSelf, handleEditButton, handleSelectTrigger]);

  const [rfNodes, setRfNodes, onNodesChange] = useNodesState<AnyRFNode>(computedRFNodes);

  useEffect(() => {
    setRfNodes((prev) => {
      const prevMap = new Map(prev.map((n) => [n.id, n.position]));
      return computedRFNodes.map((n) => ({
        ...n,
        position: n.id === '__trigger__' ? prevMap.get('__trigger__') || n.position : n.position,
      }));
    });
  }, [computedRFNodes, setRfNodes]);

  const edges = useMemo<Edge[]>(() => {
    const list: Edge[] = [];
    if (welcomeNode) {
      list.push({
        id: `e-trigger-${welcomeNode.id}`,
        source: '__trigger__',
        sourceHandle: 'trigger_out',
        target: welcomeNode.id,
        type: 'smoothstep',
        style: { stroke: '#94a3b8', strokeWidth: 2 },
        markerEnd: { type: MarkerType.ArrowClosed, color: '#94a3b8', width: 16, height: 16 },
      });
    }

    nodes.forEach((node) => {
      if (node.interactionType !== 'buttons' && node.interactionType !== 'list') return;
      node.options.forEach((opt) => {
        if (!opt.nextNodeId || !allNodeIds.has(opt.nextNodeId)) return;
        list.push({
          id: `e-${node.id}-${opt.id}-${opt.nextNodeId}`,
          source: node.id,
          sourceHandle: `opt:${opt.id}`,
          target: opt.nextNodeId,
          type: 'smoothstep',
          animated: node.id === selectedNodeId,
          style: { stroke: node.id === selectedNodeId ? '#10b981' : '#94a3b8', strokeWidth: 2 },
          markerEnd: {
            type: MarkerType.ArrowClosed,
            color: node.id === selectedNodeId ? '#10b981' : '#94a3b8',
            width: 16,
            height: 16,
          },
        });
      });
    });

    return list;
  }, [nodes, allNodeIds, selectedNodeId, welcomeNode]);

  const onNodeDragStop: OnNodeDrag<AnyRFNode> = useCallback(
    (_event, draggedNode) => {
      if (draggedNode.id === '__trigger__') return;
      onUpdateNode(draggedNode.id, {
        position: {
          x: Math.round(draggedNode.position.x),
          y: Math.round(draggedNode.position.y),
        },
      });
    },
    [onUpdateNode]
  );

  const onConnect = useCallback(
    (connection: Connection) => {
      if (!connection.source || !connection.target || connection.source === '__trigger__') return;
      if (connection.source === connection.target) return;
      const sourceNode = nodes.find((n) => n.id === connection.source);
      if (!sourceNode) return;
      const optId = connection.sourceHandle?.startsWith('opt:')
        ? connection.sourceHandle.slice('opt:'.length)
        : '';
      if (!optId) return;
      onUpdateNode(sourceNode.id, {
        options: sourceNode.options.map((o) =>
          o.id === optId ? { ...o, nextNodeId: connection.target! } : o
        ),
      });
    },
    [nodes, onUpdateNode]
  );

  const handleAutoLayout = useCallback(() => {
    const startId = welcomeNode?.id || nodes[0]?.id;
    const depth = new Map<string, number>();
    if (startId) {
      depth.set(startId, 0);
      const queue = [startId];
      while (queue.length > 0) {
        const cur = queue.shift()!;
        const d = depth.get(cur) || 0;
        const curNode = nodes.find((n) => n.id === cur);
        if (!curNode) continue;
        curNode.options.forEach((opt) => {
          if (opt.nextNodeId && allNodeIds.has(opt.nextNodeId) && !depth.has(opt.nextNodeId)) {
            depth.set(opt.nextNodeId, d + 1);
            queue.push(opt.nextNodeId);
          }
        });
      }
    }
    const cols = new Map<number, WhatsAppFlowNode[]>();
    nodes.forEach((n) => {
      const col = depth.has(n.id) ? depth.get(n.id)! : 1;
      const arr = cols.get(col) || [];
      arr.push(n);
      cols.set(col, arr);
    });
    const positioned = new Map<string, { x: number; y: number }>();
    cols.forEach((colNodes, col) => {
      colNodes.forEach((n, row) => {
        positioned.set(n.id, { x: 360 + col * 360, y: 30 + row * 215 });
      });
    });
    onUpdateAllNodes(nodes.map((n) => ({ ...n, position: positioned.get(n.id) || n.position })));
    setTimeout(() => fitView({ padding: 0.2, duration: 300 }), 60);
  }, [nodes, allNodeIds, welcomeNode, onUpdateAllNodes, fitView]);

  const handleStartBlank = () => {
    const blankNode: WhatsAppFlowNode = {
      id: 'welcome',
      title: 'Enviar mensaje',
      type: 'welcome',
      enabled: true,
      triggerKeywords: ['hola', 'menu'],
      messageBody: '¡Hola! Bienvenido a *{{marca}}* 👋\n¿En qué podemos ayudarte hoy?',
      interactionType: 'buttons',
      position: { x: 360, y: 140 },
      options: [{ id: `opt_${Date.now()}`, label: 'Ver Tienda', nextNodeId: '' }],
    };
    onUpdateAllNodes([blankNode]);
    onSelectNode('welcome');
    setSidebarTarget('node');
    setEditingButton(null);
    setTimeout(() => fitView({ padding: 0.25, duration: 300 }), 80);
  };

  /* Crear y conectar un nodo hijo desde el popover "Editar botón" (exacto a ManyChat!) */
  const handleCreateAndLinkFromButton = (
    actionKind: 'message' | 'cta_url' | 'ai_agent' | 'catalog' | 'carousel' | 'location' | 'call' | 'handoff'
  ) => {
    if (!editingButton) return;
    const parent = nodes.find((n) => n.id === editingButton.nodeId);
    if (!parent) return;

    const uid = `step_${Date.now().toString(36)}`;
    const parentPos = parent.position || { x: 360, y: 140 };
    const siblingOffset = parent.options.findIndex((o) => o.id === editingButton.optionId);
    const pos = {
      x: parentPos.x + 360,
      y: Math.max(20, parentPos.y + (siblingOffset >= 0 ? siblingOffset : 0) * 180 - 60),
    };

    const presets: Record<typeof actionKind, WhatsAppFlowNode> = {
      message: {
        id: uid,
        title: 'Enviar mensaje',
        type: 'custom',
        enabled: true,
        triggerKeywords: [],
        messageBody: 'Escribe tu mensaje aquí...',
        interactionType: 'buttons',
        position: pos,
        options: [],
      },
      cta_url: {
        id: uid,
        title: 'Abrir Mi Tienda',
        type: 'cta_url',
        enabled: true,
        triggerKeywords: ['tienda', 'web'],
        messageBody: 'MI TIENDA — Explora nuestra carta y haz tu pedido online 🍕🔥',
        interactionType: 'cta_url',
        ctaLabel: 'Ver tienda',
        ctaUrl: '{{link_tienda}}',
        position: pos,
        options: [],
      },
      ai_agent: {
        id: uid,
        title: 'Agente IA (Gemini)',
        type: 'ai_agent',
        enabled: true,
        triggerKeywords: [],
        messageBody: 'Atiende al cliente consultando productos reales del catálogo y toma su pedido.',
        interactionType: 'text',
        position: pos,
        options: [],
      },
      catalog: {
        id: uid,
        title: 'Catálogo WhatsApp',
        type: 'order_catalog',
        enabled: true,
        triggerKeywords: ['catalogo'],
        messageBody: 'Explora nuestro catálogo directamente dentro de WhatsApp 🛍️',
        interactionType: 'catalog',
        catalogMeta: {},
        position: pos,
        options: [],
      },
      carousel: {
        id: uid,
        title: 'Carrusel de Productos',
        type: 'custom',
        enabled: true,
        triggerKeywords: ['promos'],
        messageBody: 'Desliza y elige tu favorito 👇',
        interactionType: 'carousel',
        carouselCards: [
          { id: `c_${Date.now()}_1`, imageUrl: '', bodyText: 'Promo 1', buttonText: 'Ver tienda', url: '{{link_tienda}}' },
          { id: `c_${Date.now()}_2`, imageUrl: '', bodyText: 'Promo 2', buttonText: 'Pedir ahora', url: '{{link_tienda}}' },
        ],
        position: pos,
        options: [],
      },
      location: {
        id: uid,
        title: 'Ubicación GPS',
        type: 'send_location',
        enabled: true,
        triggerKeywords: ['ubicacion'],
        messageBody: 'Aquí nos encuentras 📍',
        interactionType: 'location',
        locationMode: 'send',
        position: pos,
        options: [],
      },
      call: {
        id: uid,
        title: 'Llamar al Local',
        type: 'custom',
        enabled: true,
        triggerKeywords: ['llamar'],
        messageBody: '¿Deseas comunicarte por llamada telefónica?',
        interactionType: 'call',
        callMeta: { displayText: 'Llamar ahora', phoneNumber: '' },
        position: pos,
        options: [],
      },
      handoff: {
        id: uid,
        title: 'Asesor Humano',
        type: 'handoff',
        enabled: true,
        triggerKeywords: ['asesor'],
        messageBody: '👨‍💻 Te estoy comunicando con un asesor humano. En breve te responderá por aquí.',
        interactionType: 'text',
        position: pos,
        options: [],
      },
    };

    const created = presets[actionKind];
    const updatedNodes = [
      ...nodes.map((n) =>
        n.id === parent.id
          ? {
              ...n,
              options: n.options.map((o) =>
                o.id === editingButton.optionId ? { ...o, nextNodeId: created.id } : o
              ),
            }
          : n
      ),
      created,
    ];
    onUpdateAllNodes(updatedNodes);
    onSelectNode(created.id);
    setEditingButton(null);
    setTimeout(() => fitView({ padding: 0.2, duration: 300 }), 80);
  };

  const handleAddButtonToSelected = () => {
    if (!selectedNode) return;
    const isList = selectedNode.interactionType === 'list';
    const maxBtns = isList ? 10 : 3;
    if (selectedNode.options.length >= maxBtns) return;
    const newOptId = `opt_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`;
    const nextOpts = [
      ...selectedNode.options,
      { id: newOptId, label: `Botón #${selectedNode.options.length + 1}`, nextNodeId: '' },
    ];
    onUpdateNode(selectedNode.id, {
      interactionType: isList ? 'list' : 'buttons',
      options: nextOpts,
    });
    setEditingButton({ nodeId: selectedNode.id, optionId: newOptId });
  };

  const activeButtonObj = useMemo(() => {
    if (!editingButton) return null;
    const owner = nodes.find((n) => n.id === editingButton.nodeId);
    const opt = owner?.options.find((o) => o.id === editingButton.optionId);
    return owner && opt ? { owner, opt } : null;
  }, [editingButton, nodes]);

  return (
    <div className="rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-950 overflow-hidden shadow-sm">
      {/* Barra superior minimalista estilo ManyChat */}
      <div className="px-4 py-2.5 border-b border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 text-xs">
          <span className="font-bold text-zinc-900 dark:text-white flex items-center gap-1.5">
            <Zap className="w-4 h-4 text-emerald-500" />
            Flujo de WhatsApp
          </span>
          <span className="px-2 py-0.5 rounded-full bg-zinc-100 dark:bg-zinc-800 text-zinc-500 dark:text-zinc-400 text-[11px] font-semibold">
            {nodes.length} {nodes.length === 1 ? 'paso' : 'pasos'}
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={handleAutoLayout}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-zinc-200 dark:border-zinc-700 text-xs font-semibold text-zinc-700 dark:text-zinc-200 hover:bg-zinc-50 dark:hover:bg-zinc-800 whitespace-nowrap shrink-0"
          >
            <LayoutGrid className="w-3.5 h-3.5" />
            Ordenar
          </button>
          <button
            type="button"
            onClick={() => fitView({ padding: 0.2, duration: 300 })}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-zinc-200 dark:border-zinc-700 text-xs font-semibold text-zinc-700 dark:text-zinc-200 hover:bg-zinc-50 dark:hover:bg-zinc-800 whitespace-nowrap shrink-0"
          >
            <Maximize2 className="w-3.5 h-3.5" />
            Centrar
          </button>
          <button
            type="button"
            onClick={handleStartBlank}
            title="Dejar solo 1 paso limpio para armar desde cero"
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-zinc-200 dark:border-zinc-700 text-xs font-semibold text-zinc-700 dark:text-zinc-200 hover:bg-zinc-50 dark:hover:bg-zinc-800 whitespace-nowrap shrink-0"
          >
            <Eraser className="w-3.5 h-3.5" />
            Desde cero
          </button>
          <button
            type="button"
            onClick={onRestoreDefaults}
            title="Cargar plantilla rápida de 4 pasos"
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-zinc-200 dark:border-zinc-700 text-xs font-semibold text-zinc-700 dark:text-zinc-200 hover:bg-zinc-50 dark:hover:bg-zinc-800 whitespace-nowrap shrink-0"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            Plantilla
          </button>
          {onTestBot && (
            <button
              type="button"
              onClick={onTestBot}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold text-white shadow-xs transition-opacity hover:opacity-95 whitespace-nowrap shrink-0"
              style={{ backgroundColor: '#7c3aed' }}
            >
              <Sparkles className="w-3.5 h-3.5" />
              Probar Bot
            </button>
          )}
          {onOpenInbox && (
            <button
              type="button"
              onClick={onOpenInbox}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-zinc-200 dark:border-zinc-700 text-xs font-semibold text-zinc-700 dark:text-zinc-200 hover:bg-zinc-50 dark:hover:bg-zinc-800 whitespace-nowrap shrink-0"
            >
              <MessageSquare className="w-3.5 h-3.5 text-emerald-500" />
              Bandeja
            </button>
          )}
          {onSaveAndSync && (
            <button
              type="button"
              onClick={onSaveAndSync}
              disabled={isSyncing}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold text-white shadow-xs transition-opacity hover:opacity-95 disabled:opacity-60 whitespace-nowrap shrink-0"
              style={{ backgroundColor: primaryColor }}
            >
              {isSyncing ? (
                <RefreshCw className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Save className="w-3.5 h-3.5" />
              )}
              {isSyncing ? 'Guardando...' : 'Guardar y Sincronizar'}
            </button>
          )}
        </div>
      </div>

      {/* Cuerpo: Lienzo 100% limpio + Panel flotante al hacer clic + Botón circular (+) */}
      <div className="relative flex h-[680px]">
        {/* PANEL FLOTANTE DE CONFIGURACIÓN (Solo se abre al hacer clic en un paso o disparador) */}
        {inspectorOpen && (
        <div className="absolute left-3 top-3 bottom-3 w-[335px] max-w-[calc(100%-24px)] rounded-2xl border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 shadow-2xl flex flex-col overflow-hidden z-20">
          {sidebarTarget === 'trigger' && welcomeNode ? (
            <div className="flex-1 overflow-y-auto p-4 space-y-4">
              <div className="flex items-center justify-between pb-3 border-b border-zinc-100 dark:border-zinc-800">
                <div className="flex items-center gap-2 font-bold text-sm text-zinc-900 dark:text-white">
                  <Zap className="w-4 h-4 text-amber-500" />
                  Disparador de inicio
                </div>
                <button
                  type="button"
                  onClick={() => setInspectorOpen(false)}
                  className="p-1 rounded-lg text-zinc-400 hover:text-zinc-700 dark:hover:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-800"
                  title="Cerrar configuración"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="space-y-2">
                <label className="block text-[11px] font-bold uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
                  ¿Cuándo activar el flujo?
                </label>
                {(
                  [
                    {
                      mode: 'first_message' as WhatsAppTriggerMode,
                      title: 'Al iniciar conversación (Recomendado)',
                      desc: 'Se dispara con el primer mensaje del cliente (o tras 24 h), escriba como escriba.',
                    },
                    {
                      mode: 'any_message' as WhatsAppTriggerMode,
                      title: 'Con cualquier mensaje',
                      desc: 'Responde siempre con este flujo ante cualquier texto que no sea un botón ni otra palabra clave.',
                    },
                    {
                      mode: 'keywords' as WhatsAppTriggerMode,
                      title: 'Solo palabras clave exactas',
                      desc: 'Se activa únicamente si el mensaje contiene alguna de las palabras de abajo.',
                    },
                  ]
                ).map((item) => {
                  const active = (welcomeNode.triggerMode || 'keywords') === item.mode;
                  return (
                    <button
                      key={item.mode}
                      type="button"
                      onClick={() => onUpdateNode(welcomeNode.id, { triggerMode: item.mode })}
                      className={`w-full text-left p-2.5 rounded-xl border transition-all ${
                        active
                          ? 'border-blue-500 bg-blue-50/70 dark:bg-blue-950/40'
                          : 'border-zinc-200 dark:border-zinc-700 hover:border-zinc-300 dark:hover:border-zinc-600'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-bold text-zinc-900 dark:text-white">{item.title}</span>
                        <span
                          className={`w-3.5 h-3.5 rounded-full border-2 shrink-0 ${
                            active ? 'border-blue-600 bg-blue-600' : 'border-zinc-300 dark:border-zinc-600'
                          }`}
                        />
                      </div>
                      <p className="text-[11px] text-zinc-500 dark:text-zinc-400 mt-0.5 leading-snug">
                        {item.desc}
                      </p>
                    </button>
                  );
                })}
              </div>

              <div className="pt-2 border-t border-zinc-100 dark:border-zinc-800">
                <label className="flex items-start gap-2.5 p-2.5 rounded-xl border border-indigo-200/80 dark:border-indigo-900/60 bg-indigo-50/50 dark:bg-indigo-950/30 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={welcomeNode.detectActivePaidOrder !== false}
                    onChange={(e) =>
                      onUpdateNode(welcomeNode.id, { detectActivePaidOrder: e.target.checked })
                    }
                    className="mt-0.5 rounded border-indigo-300 text-indigo-600 focus:ring-indigo-500"
                  />
                  <div className="space-y-0.5">
                    <span className="block text-xs font-bold text-zinc-900 dark:text-white">
                      Detectar pedido pagado activo
                    </span>
                    <span className="block text-[11px] text-zinc-500 dark:text-zinc-400 leading-snug">
                      Si el cliente ya pagó un pedido y vuelve a escribir, el bot no reinicia el flujo: le muestra el estado real de su pedido con opción de actualizar o hacer otro pedido.
                    </span>
                  </div>
                </label>

                <div className="mt-2.5 p-2.5 rounded-xl border border-emerald-200/80 dark:border-emerald-900/60 bg-emerald-50/50 dark:bg-emerald-950/30 space-y-2">
                  <label className="flex items-start gap-2.5 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={welcomeNode.requestContactPhoneForBsuid !== false}
                      onChange={(e) =>
                        onUpdateNode(welcomeNode.id, { requestContactPhoneForBsuid: e.target.checked })
                      }
                      className="mt-0.5 rounded border-emerald-300 text-emerald-600 focus:ring-emerald-500"
                    />
                    <div className="space-y-0.5">
                      <span className="block text-xs font-bold text-zinc-900 dark:text-white">
                        Pedir celular a usuarios con @usuario
                      </span>
                      <span className="block text-[11px] text-zinc-500 dark:text-zinc-400 leading-snug">
                        Envía el botón nativo de WhatsApp (&quot;Compartir info. de contacto&quot;) cuando el cliente oculta su número (BSUID). Al enviarlo, guarda su celular y continúa automáticamente el flujo.
                      </span>
                    </div>
                  </label>
                  {welcomeNode.requestContactPhoneForBsuid !== false && (
                    <textarea
                      rows={3}
                      value={
                        welcomeNode.requestContactMessage ??
                        'Para continuar, necesitamos tu número celular. 📱\n\nSelecciona *"Compartir info. de contacto"* y luego *"Enviar"* para poder atender tu pedido y avisarte su estado.'
                      }
                      onChange={(e) =>
                        onUpdateNode(welcomeNode.id, { requestContactMessage: e.target.value })
                      }
                      className="w-full px-2.5 py-1.5 rounded-lg border border-emerald-200 dark:border-emerald-800 bg-white dark:bg-zinc-900 text-[11px] text-zinc-800 dark:text-zinc-200 resize-none focus:outline-none focus:ring-1 focus:ring-emerald-500"
                      placeholder="Mensaje para solicitar el número celular..."
                    />
                  )}
                </div>
              </div>

              <div className="pt-2 border-t border-zinc-100 dark:border-zinc-800 space-y-2.5">
                <p className="text-xs text-zinc-500 dark:text-zinc-400 leading-relaxed">
                  {(welcomeNode.triggerMode || 'keywords') === 'keywords'
                    ? 'Cuando un cliente escriba cualquiera de estas palabras en WhatsApp, se enviará automáticamente tu primer mensaje.'
                    : 'Palabras clave opcionales (atajos para volver a mostrar el menú principal en cualquier momento):'}
                </p>

              <div className="flex gap-1.5">
                <input
                  type="text"
                  value={newKeywordInput}
                  onChange={(e) => setNewKeywordInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && newKeywordInput.trim()) {
                      e.preventDefault();
                      const kw = newKeywordInput.trim().toLowerCase();
                      if (!welcomeNode.triggerKeywords.includes(kw)) {
                        onUpdateNode(welcomeNode.id, {
                          triggerKeywords: [...welcomeNode.triggerKeywords, kw],
                        });
                      }
                      setNewKeywordInput('');
                    }
                  }}
                  placeholder="Ej: hola, menu, carta..."
                  className="flex-1 px-3 py-2 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-800 text-xs"
                />
                <button
                  type="button"
                  onClick={() => {
                    const kw = newKeywordInput.trim().toLowerCase();
                    if (!kw) return;
                    if (!welcomeNode.triggerKeywords.includes(kw)) {
                      onUpdateNode(welcomeNode.id, {
                        triggerKeywords: [...welcomeNode.triggerKeywords, kw],
                      });
                    }
                    setNewKeywordInput('');
                  }}
                  className="px-3 py-2 rounded-xl bg-blue-600 text-white text-xs font-bold whitespace-nowrap shrink-0"
                >
                  + Añadir
                </button>
              </div>

              <div className="flex flex-wrap gap-1.5">
                {welcomeNode.triggerKeywords.map((kw) => (
                  <span
                    key={kw}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-blue-50 dark:bg-blue-950/50 text-blue-700 dark:text-blue-300 border border-blue-200 dark:border-blue-800 text-xs font-semibold"
                  >
                    {kw}
                    <button
                      type="button"
                      onClick={() =>
                        onUpdateNode(welcomeNode.id, {
                          triggerKeywords: welcomeNode.triggerKeywords.filter((k) => k !== kw),
                        })
                      }
                      className="hover:text-rose-500"
                    >
                      <X className="w-3 h-3" />
                    </button>
                  </span>
                ))}
              </div>
              </div>
            </div>
          ) : selectedNode ? (
            <>
              {/* Cabecera editable del paso */}
              <div className="px-4 py-3 border-b border-zinc-100 dark:border-zinc-800 flex items-center justify-between gap-2 bg-zinc-50/70 dark:bg-zinc-900">
                <div className="flex items-center gap-1.5 min-w-0 flex-1">
                  <input
                    type="text"
                    value={selectedNode.title}
                    onChange={(e) => onUpdateNode(selectedNode.id, { title: e.target.value })}
                    className="w-full bg-transparent text-sm font-extrabold text-zinc-900 dark:text-white focus:outline-none focus:bg-white dark:focus:bg-zinc-800 px-1.5 py-0.5 rounded-lg"
                  />
                  <Pencil className="w-3.5 h-3.5 text-zinc-400 shrink-0" />
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  <input
                    type="checkbox"
                    title="Paso activo"
                    checked={selectedNode.enabled}
                    onChange={(e) => onUpdateNode(selectedNode.id, { enabled: e.target.checked })}
                    className="accent-emerald-600 rounded"
                  />
                  {selectedNode.id !== 'welcome' && (
                    <button
                      type="button"
                      onClick={() => {
                        setEditingButton(null);
                        setInspectorOpen(false);
                        onDeleteNode(selectedNode.id);
                      }}
                      title="Eliminar paso"
                      className="p-1.5 rounded-lg text-zinc-400 hover:text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-950/40"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      setEditingButton(null);
                      setInspectorOpen(false);
                    }}
                    title="Cerrar configuración"
                    className="p-1.5 rounded-lg text-zinc-400 hover:text-zinc-700 dark:hover:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-800"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              </div>

              {/* Contenido scrollable estilo ManyChat */}
              <div className="flex-1 overflow-y-auto p-4 space-y-4">
                {/* Switcher IA por paso (Modo Inteligente con Google Gemini) */}
                <div
                  className={`p-3 rounded-2xl border transition-all ${
                    selectedNode.aiAssistEnabled || selectedNode.type === 'ai_agent'
                      ? 'border-violet-400 dark:border-violet-700 bg-violet-50/80 dark:bg-violet-950/40'
                      : 'border-zinc-200 dark:border-zinc-800 bg-zinc-50/60 dark:bg-zinc-800/30'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 min-w-0">
                      <span className="w-7 h-7 rounded-lg bg-violet-600 text-white flex items-center justify-center shrink-0 shadow-xs">
                        <Sparkles className="w-3.5 h-3.5" />
                      </span>
                      <div className="min-w-0">
                        <div className="text-xs font-extrabold text-zinc-900 dark:text-white leading-tight">
                          Modo Inteligente IA
                        </div>
                        <div className="text-[10px] text-zinc-500 dark:text-zinc-400 leading-tight mt-0.5">
                          Gemini responde y da solución en este paso
                        </div>
                      </div>
                    </div>
                    <button
                      type="button"
                      role="switch"
                      aria-checked={Boolean(selectedNode.aiAssistEnabled || selectedNode.type === 'ai_agent')}
                      onClick={() => {
                        const nextVal = !(selectedNode.aiAssistEnabled || selectedNode.type === 'ai_agent');
                        onUpdateNode(selectedNode.id, {
                          aiAssistEnabled: nextVal,
                          ...(selectedNode.type === 'ai_agent' && !nextVal ? { type: 'custom' } : {}),
                        });
                      }}
                      className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ${
                        selectedNode.aiAssistEnabled || selectedNode.type === 'ai_agent'
                          ? 'bg-violet-600'
                          : 'bg-zinc-300 dark:bg-zinc-700'
                      }`}
                    >
                      <span
                        className={`pointer-events-none inline-block h-5 w-5 transform rounded-full bg-white shadow-sm transition duration-200 ${
                          selectedNode.aiAssistEnabled || selectedNode.type === 'ai_agent'
                            ? 'translate-x-5'
                            : 'translate-x-0'
                        }`}
                      />
                    </button>
                  </div>
                </div>

                {/* Burbuja editable principal + botones adjuntos */}
                <div className="rounded-2xl bg-zinc-100/80 dark:bg-zinc-800/60 border border-zinc-200/80 dark:border-zinc-700/80 overflow-hidden">
                  <div className="p-3 space-y-2">
                    <textarea
                      rows={3}
                      maxLength={1024}
                      value={selectedNode.messageBody}
                      onChange={(e) => onUpdateNode(selectedNode.id, { messageBody: e.target.value })}
                      placeholder="Introduce tu texto..."
                      className="w-full bg-transparent text-xs text-zinc-900 dark:text-white placeholder:text-zinc-400 focus:outline-none resize-none leading-relaxed"
                    />
                    <div className="flex items-center justify-between gap-1">
                      <div className="flex flex-wrap gap-1">
                        {['{{marca}}', '{{cliente}}', '{{link_tienda}}'].map((v) => (
                          <button
                            key={v}
                            type="button"
                            onClick={() =>
                              onUpdateNode(selectedNode.id, {
                                messageBody: `${selectedNode.messageBody}${selectedNode.messageBody ? ' ' : ''}${v}`,
                              })
                            }
                            className="text-[10px] px-1.5 py-0.5 rounded bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-700 text-zinc-600 dark:text-zinc-300 hover:border-blue-400 font-mono"
                          >
                            +{v.replace(/[{}]/g, '')}
                          </button>
                        ))}
                      </div>
                      <span className="text-[10px] font-mono text-zinc-400 shrink-0">
                        {(selectedNode.messageBody || '').length}/1024
                      </span>
                    </div>
                  </div>

                  {/* Botones integrados directamente a la burbuja (exacto a ManyChat!) */}
                  {(selectedNode.interactionType === 'buttons' || selectedNode.interactionType === 'list') && (
                    <div className="px-2.5 pb-2.5 space-y-1.5">
                      {selectedNode.options.map((opt) => {
                        const isEditingThis =
                          editingButton?.nodeId === selectedNode.id && editingButton?.optionId === opt.id;
                        const targetTitle = nodes.find((n) => n.id === opt.nextNodeId)?.title;
                        return (
                          <button
                            key={opt.id}
                            type="button"
                            onClick={() => setEditingButton({ nodeId: selectedNode.id, optionId: opt.id })}
                            className={`w-full flex items-center justify-between gap-2 px-3 py-2 rounded-xl text-xs font-bold bg-white dark:bg-zinc-900 border transition-all ${
                              isEditingThis
                                ? 'border-emerald-500 ring-2 ring-emerald-500/20 text-emerald-700 dark:text-emerald-300'
                                : 'border-zinc-200 dark:border-zinc-700 text-blue-600 dark:text-blue-400 hover:border-blue-400'
                            }`}
                          >
                            <div className="min-w-0 flex-1 text-center">
                              <div className="truncate">{opt.label || 'Botón sin título'}</div>
                              {targetTitle && (
                                <div className="text-[9px] font-normal text-zinc-400 truncate">
                                  → {targetTitle}
                                </div>
                              )}
                            </div>
                            <span
                              className={`w-3.5 h-3.5 rounded-full border-2 shrink-0 ${
                                targetTitle
                                  ? 'border-emerald-500 bg-emerald-500'
                                  : 'border-zinc-300 dark:border-zinc-600'
                              }`}
                            />
                          </button>
                        );
                      })}

                      {selectedNode.options.length < (selectedNode.interactionType === 'list' ? 10 : 3) && (
                        <button
                          type="button"
                          onClick={handleAddButtonToSelected}
                          className="w-full py-2 px-3 rounded-xl border border-dashed border-zinc-300 dark:border-zinc-600 text-xs font-semibold text-zinc-500 hover:text-blue-600 hover:border-blue-400 hover:bg-white/80 dark:hover:bg-zinc-900/60 transition-all"
                        >
                          + Añadir botón
                        </button>
                      )}
                    </div>
                  )}

                  {/* Editor inline para AI Step / Modo Inteligente IA (Contexto + Tareas Secuenciales) */}
                  {(selectedNode.type === 'ai_agent' || selectedNode.aiAssistEnabled) && (
                    <div className="px-3 pb-3 space-y-2 border-t border-violet-200/70 dark:border-violet-800/60 pt-2.5 bg-violet-50/50 dark:bg-violet-950/30">
                      <div className="flex items-center justify-between">
                        <span className="text-[11px] font-bold text-violet-700 dark:text-violet-300 flex items-center gap-1">
                          <Sparkles className="w-3.5 h-3.5" /> Tareas del Paso IA
                        </span>
                        <button
                          type="button"
                          onClick={() =>
                            onUpdateNode(selectedNode.id, {
                              aiTasks: [
                                ...(selectedNode.aiTasks || []),
                                `Tarea ${(selectedNode.aiTasks?.length || 0) + 1}: `,
                              ],
                            })
                          }
                          className="text-[11px] font-bold text-violet-600 hover:underline"
                        >
                          + Tarea
                        </button>
                      </div>
                      {(selectedNode.aiTasks || []).length === 0 ? (
                        <p className="text-[10px] text-zinc-500">
                          Divide el objetivo en tareas paso a paso (ej. 1. Preguntar qué desea, 2. Consultar catálogo real, 3. Confirmar precio).
                        </p>
                      ) : (
                        <div className="space-y-1.5">
                          {(selectedNode.aiTasks || []).map((task, tIdx) => (
                            <div key={tIdx} className="flex items-center gap-1">
                              <input
                                type="text"
                                value={task}
                                onChange={(e) =>
                                  onUpdateNode(selectedNode.id, {
                                    aiTasks: (selectedNode.aiTasks || []).map((t, i) =>
                                      i === tIdx ? e.target.value : t
                                    ),
                                  })
                                }
                                className="flex-1 px-2 py-1 rounded-lg border border-violet-200 dark:border-violet-800 bg-white dark:bg-zinc-950 text-[11px]"
                              />
                              <button
                                type="button"
                                onClick={() =>
                                  onUpdateNode(selectedNode.id, {
                                    aiTasks: (selectedNode.aiTasks || []).filter((_, i) => i !== tIdx),
                                  })
                                }
                                className="text-zinc-400 hover:text-rose-500 p-1"
                              >
                                <Trash2 className="w-3 h-3" />
                              </button>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  )}

                  {/* Editor inline para CTA URL (Mi Tienda) */}
                  {(selectedNode.interactionType === 'cta_url' || selectedNode.type === 'cta_url') && (
                    <div className="px-3 pb-3 space-y-2 border-t border-zinc-200/70 dark:border-zinc-700/70 pt-2.5 bg-white/70 dark:bg-zinc-900/60">
                      <div className="flex items-center justify-between">
                        <span className="text-[11px] font-bold text-indigo-600 dark:text-indigo-400 flex items-center gap-1">
                          <Link2 className="w-3.5 h-3.5" /> Botón Abrir Sitio Web (CTA URL)
                        </span>
                        <button
                          type="button"
                          onClick={() =>
                            onUpdateNode(selectedNode.id, {
                              messageBody: 'MI TIENDA',
                              ctaLabel: 'Ver tienda',
                              ctaUrl: '{{link_tienda}}',
                              interactionType: 'cta_url',
                            })
                          }
                          className="text-[10px] font-bold text-indigo-600 hover:underline"
                        >
                          Usar Mi Tienda
                        </button>
                      </div>
                      <input
                        type="text"
                        maxLength={20}
                        value={selectedNode.ctaLabel || ''}
                        onChange={(e) => onUpdateNode(selectedNode.id, { ctaLabel: e.target.value })}
                        placeholder="Texto del botón (ej. Ver tienda)"
                        className="w-full px-2.5 py-1.5 rounded-lg border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-950 text-xs"
                      />
                      <input
                        type="url"
                        value={selectedNode.ctaUrl || ''}
                        onChange={(e) => onUpdateNode(selectedNode.id, { ctaUrl: e.target.value.trim() })}
                        placeholder="https://pizzakhalessi.com"
                        className="w-full px-2.5 py-1.5 rounded-lg border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-950 text-xs font-mono"
                      />
                    </div>
                  )}

                  {/* Editor inline para Carrusel */}
                  {selectedNode.interactionType === 'carousel' && (
                    <div className="px-3 pb-3 space-y-2 border-t border-zinc-200/70 dark:border-zinc-700/70 pt-2.5 bg-white/70 dark:bg-zinc-900/60">
                      <div className="flex items-center justify-between">
                        <span className="text-[11px] font-bold text-violet-600">
                          Tarjetas Carrusel ({selectedNode.carouselCards?.length || 0}/10)
                        </span>
                        <button
                          type="button"
                          onClick={() =>
                            onUpdateNode(selectedNode.id, {
                              carouselCards: [
                                ...(selectedNode.carouselCards || []),
                                { id: `c_${Date.now()}`, imageUrl: '', bodyText: '', buttonText: 'Ver tienda', url: '{{link_tienda}}' },
                              ],
                            })
                          }
                          className="text-[11px] font-bold text-violet-600 hover:underline"
                        >
                          + Tarjeta
                        </button>
                      </div>
                      {(selectedNode.carouselCards || []).map((card, i) => (
                        <div key={card.id} className="p-2 rounded-lg border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-950 space-y-1.5">
                          <div className="flex justify-between text-[10px] font-bold text-zinc-500">
                            <span>Tarjeta {i + 1}</span>
                            <button
                              type="button"
                              onClick={() =>
                                onUpdateNode(selectedNode.id, {
                                  carouselCards: (selectedNode.carouselCards || []).filter((c) => c.id !== card.id),
                                })
                              }
                              className="text-rose-500"
                            >
                              Quitar
                            </button>
                          </div>
                          <input
                            type="url"
                            value={card.imageUrl}
                            onChange={(e) =>
                              onUpdateNode(selectedNode.id, {
                                carouselCards: (selectedNode.carouselCards || []).map((c) =>
                                  c.id === card.id ? { ...c, imageUrl: e.target.value } : c
                                ),
                              })
                            }
                            placeholder="URL imagen*"
                            className="w-full px-2 py-1 rounded border border-zinc-200 dark:border-zinc-700 text-[11px]"
                          />
                          <input
                            type="text"
                            maxLength={160}
                            value={card.bodyText || ''}
                            onChange={(e) =>
                              onUpdateNode(selectedNode.id, {
                                carouselCards: (selectedNode.carouselCards || []).map((c) =>
                                  c.id === card.id ? { ...c, bodyText: e.target.value } : c
                                ),
                              })
                            }
                            placeholder="Texto tarjeta"
                            className="w-full px-2 py-1 rounded border border-zinc-200 dark:border-zinc-700 text-[11px]"
                          />
                          <div className="grid grid-cols-2 gap-1">
                            <input
                              type="text"
                              maxLength={20}
                              value={card.buttonText}
                              onChange={(e) =>
                                onUpdateNode(selectedNode.id, {
                                  carouselCards: (selectedNode.carouselCards || []).map((c) =>
                                    c.id === card.id ? { ...c, buttonText: e.target.value } : c
                                  ),
                                })
                              }
                              placeholder="Botón*"
                              className="px-2 py-1 rounded border border-zinc-200 dark:border-zinc-700 text-[11px]"
                            />
                            <input
                              type="url"
                              value={card.url}
                              onChange={(e) =>
                                onUpdateNode(selectedNode.id, {
                                  carouselCards: (selectedNode.carouselCards || []).map((c) =>
                                    c.id === card.id ? { ...c, url: e.target.value } : c
                                  ),
                                })
                              }
                              placeholder="URL*"
                              className="px-2 py-1 rounded border border-zinc-200 dark:border-zinc-700 text-[11px] font-mono"
                            />
                          </div>
                        </div>
                      ))}
                    </div>
                  )}

                  {/* Editor inline para Flow / Catálogo / Producto / Ubicación / Contacto / Llamada */}
                  {selectedNode.interactionType === 'flow' && (
                    <div className="px-3 pb-3 space-y-1.5 border-t border-zinc-200/70 dark:border-zinc-700/70 pt-2.5 bg-white/70 dark:bg-zinc-900/60">
                      <input
                        type="text"
                        value={selectedNode.flowMeta?.flowId || ''}
                        onChange={(e) =>
                          onUpdateNode(selectedNode.id, {
                            flowMeta: { flowCta: selectedNode.flowMeta?.flowCta || 'Abrir', ...selectedNode.flowMeta, flowId: e.target.value },
                          })
                        }
                        placeholder="Flow ID (Meta / Octuvia)"
                        className="w-full px-2.5 py-1.5 rounded-lg border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-950 text-xs font-mono"
                      />
                      <input
                        type="text"
                        maxLength={20}
                        value={selectedNode.flowMeta?.flowCta || ''}
                        onChange={(e) =>
                          onUpdateNode(selectedNode.id, {
                            flowMeta: { flowId: selectedNode.flowMeta?.flowId || '', ...selectedNode.flowMeta, flowCta: e.target.value },
                          })
                        }
                        placeholder="Texto botón (ej. Abrir tienda)"
                        className="w-full px-2.5 py-1.5 rounded-lg border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-950 text-xs"
                      />
                    </div>
                  )}

                  {selectedNode.interactionType === 'catalog' && (
                    <div className="px-3 pb-3 space-y-1.5 border-t border-zinc-200/70 dark:border-zinc-700/70 pt-2.5 bg-white/70 dark:bg-zinc-900/60">
                      <input
                        type="text"
                        value={selectedNode.catalogMeta?.thumbnailProductRetailerId || ''}
                        onChange={(e) =>
                          onUpdateNode(selectedNode.id, {
                            catalogMeta: { ...selectedNode.catalogMeta, thumbnailProductRetailerId: e.target.value },
                          })
                        }
                        placeholder="SKU producto portada (opcional)"
                        className="w-full px-2.5 py-1.5 rounded-lg border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-950 text-xs font-mono"
                      />
                    </div>
                  )}

                  {selectedNode.interactionType === 'location' && (
                    <div className="px-3 pb-3 space-y-1.5 border-t border-zinc-200/70 dark:border-zinc-700/70 pt-2.5 bg-white/70 dark:bg-zinc-900/60">
                      <div className="grid grid-cols-2 gap-1.5">
                        <button
                          type="button"
                          onClick={() => onUpdateNode(selectedNode.id, { locationMode: 'send' })}
                          className={`py-1 rounded-lg text-[11px] font-bold border ${
                            selectedNode.locationMode !== 'request'
                              ? 'border-blue-500 bg-blue-50 text-blue-700'
                              : 'border-zinc-200 text-zinc-500'
                          }`}
                        >
                          Enviar mapa
                        </button>
                        <button
                          type="button"
                          onClick={() => onUpdateNode(selectedNode.id, { locationMode: 'request' })}
                          className={`py-1 rounded-lg text-[11px] font-bold border ${
                            selectedNode.locationMode === 'request'
                              ? 'border-blue-500 bg-blue-50 text-blue-700'
                              : 'border-zinc-200 text-zinc-500'
                          }`}
                        >
                          Pedir GPS
                        </button>
                      </div>
                      {selectedNode.locationMode !== 'request' && (
                        <>
                          <input
                            type="text"
                            value={selectedNode.locationName || ''}
                            onChange={(e) => onUpdateNode(selectedNode.id, { locationName: e.target.value })}
                            placeholder="Nombre del local"
                            className="w-full px-2.5 py-1.5 rounded-lg border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-950 text-xs"
                          />
                          <div className="grid grid-cols-2 gap-1.5">
                            <input
                              type="number"
                              step="any"
                              value={selectedNode.locationLat ?? ''}
                              onChange={(e) => onUpdateNode(selectedNode.id, { locationLat: Number(e.target.value) })}
                              placeholder="Latitud"
                              className="px-2 py-1 rounded-lg border border-zinc-200 dark:border-zinc-700 text-xs font-mono"
                            />
                            <input
                              type="number"
                              step="any"
                              value={selectedNode.locationLng ?? ''}
                              onChange={(e) => onUpdateNode(selectedNode.id, { locationLng: Number(e.target.value) })}
                              placeholder="Longitud"
                              className="px-2 py-1 rounded-lg border border-zinc-200 dark:border-zinc-700 text-xs font-mono"
                            />
                          </div>
                        </>
                      )}
                    </div>
                  )}

                  {selectedNode.interactionType === 'contacts' && (
                    <div className="px-3 pb-3 space-y-1.5 border-t border-zinc-200/70 dark:border-zinc-700/70 pt-2.5 bg-white/70 dark:bg-zinc-900/60">
                      <input
                        type="text"
                        value={selectedNode.contactCard?.name || ''}
                        onChange={(e) => onUpdateNode(selectedNode.id, { contactCard: { ...selectedNode.contactCard, name: e.target.value } })}
                        placeholder="Nombre del contacto"
                        className="w-full px-2.5 py-1.5 rounded-lg border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-950 text-xs"
                      />
                      <input
                        type="text"
                        value={selectedNode.contactCard?.phone || ''}
                        onChange={(e) =>
                          onUpdateNode(selectedNode.id, {
                            contactCard: { name: selectedNode.contactCard?.name || '', ...selectedNode.contactCard, phone: e.target.value },
                          })
                        }
                        placeholder="Teléfono (+51999888777)"
                        className="w-full px-2.5 py-1.5 rounded-lg border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-950 text-xs font-mono"
                      />
                    </div>
                  )}

                  {selectedNode.interactionType === 'call' && (
                    <div className="px-3 pb-3 space-y-1.5 border-t border-zinc-200/70 dark:border-zinc-700/70 pt-2.5 bg-white/70 dark:bg-zinc-900/60">
                      <input
                        type="text"
                        maxLength={20}
                        value={selectedNode.callMeta?.displayText || 'Llamar ahora'}
                        onChange={(e) => onUpdateNode(selectedNode.id, { callMeta: { ...selectedNode.callMeta, displayText: e.target.value } })}
                        placeholder="Texto del botón"
                        className="w-full px-2.5 py-1.5 rounded-lg border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-950 text-xs"
                      />
                      <input
                        type="text"
                        value={selectedNode.callMeta?.phoneNumber || ''}
                        onChange={(e) =>
                          onUpdateNode(selectedNode.id, {
                            callMeta: { displayText: selectedNode.callMeta?.displayText || 'Llamar ahora', ...selectedNode.callMeta, phoneNumber: e.target.value },
                          })
                        }
                        placeholder="+51999888777"
                        className="w-full px-2.5 py-1.5 rounded-lg border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-950 text-xs font-mono"
                      />
                    </div>
                  )}

                  {selectedNode.interactionType === 'product' && (
                    <div className="px-3 pb-3 space-y-1.5 border-t border-zinc-200/70 dark:border-zinc-700/70 pt-2.5 bg-white/70 dark:bg-zinc-900/60">
                      <input
                        type="text"
                        value={selectedNode.productMeta?.catalogId || ''}
                        onChange={(e) =>
                          onUpdateNode(selectedNode.id, {
                            productMeta: { productRetailerId: selectedNode.productMeta?.productRetailerId || '', ...selectedNode.productMeta, catalogId: e.target.value },
                          })
                        }
                        placeholder="Catalog ID"
                        className="w-full px-2.5 py-1.5 rounded-lg border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-950 text-xs font-mono"
                      />
                      <input
                        type="text"
                        value={selectedNode.productMeta?.productRetailerId || ''}
                        onChange={(e) =>
                          onUpdateNode(selectedNode.id, {
                            productMeta: { catalogId: selectedNode.productMeta?.catalogId || '', ...selectedNode.productMeta, productRetailerId: e.target.value },
                          })
                        }
                        placeholder="SKU / Product Retailer ID"
                        className="w-full px-2.5 py-1.5 rounded-lg border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-950 text-xs font-mono"
                      />
                    </div>
                  )}
                </div>

                {/* Bloques de contenido estilo ManyChat ("Añade uno de los bloques de contenido:") */}
                <div className="space-y-2">
                  <div className="text-[11px] font-semibold text-zinc-500 dark:text-zinc-400">
                    Tipo de bloque de contenido:
                  </div>
                  <div className="space-y-1.5">
                    {(
                      [
                        { id: 'buttons', title: 'Texto y botones', desc: 'Hasta 3 botones de respuesta rápida', icon: MousePointerClick },
                        { id: 'cta_url', title: 'Abrir sitio web (CTA URL)', desc: 'Botón nativo para abrir tu Tienda Online', icon: ExternalLink },
                        { id: 'list', title: 'Lista desplegable', desc: 'Menú de hasta 10 opciones', icon: List },
                        { id: 'carousel', title: 'Carrusel de tarjetas', desc: '2 a 10 tarjetas con foto y botón URL', icon: Images },
                        { id: 'catalog', title: 'Catálogo en WhatsApp', desc: 'Tienda nativa dentro del chat', icon: Store },
                        { id: 'flow', title: 'WhatsApp Flow', desc: 'Formulario o tienda nativa (Flow ID)', icon: Workflow },
                        { id: 'location', title: 'Ubicación GPS', desc: 'Enviar mapa del local o pedir GPS', icon: MapPin },
                      ] as const
                    ).map((blk) => {
                      const BlkIcon = blk.icon;
                      const isCurrent = selectedNode.interactionType === blk.id;
                      return (
                        <button
                          key={blk.id}
                          type="button"
                          onClick={() => onUpdateNode(selectedNode.id, { interactionType: blk.id })}
                          className={`w-full flex items-center gap-3 p-2.5 rounded-xl border border-dashed text-left transition-all ${
                            isCurrent
                              ? 'border-blue-500 bg-blue-50/70 dark:bg-blue-950/40'
                              : 'border-zinc-300 dark:border-zinc-700 hover:border-blue-400 hover:bg-zinc-50 dark:hover:bg-zinc-800/50'
                          }`}
                        >
                          <BlkIcon className={`w-4 h-4 shrink-0 ${isCurrent ? 'text-blue-600' : 'text-zinc-500'}`} />
                          <div className="min-w-0">
                            <div className={`text-xs font-bold ${isCurrent ? 'text-blue-700 dark:text-blue-300' : 'text-zinc-800 dark:text-zinc-100'}`}>
                              {blk.title}
                            </div>
                            <div className="text-[10px] text-zinc-500 truncate">{blk.desc}</div>
                          </div>
                        </button>
                      );
                    })}

                    <div className="grid grid-cols-3 gap-1.5 pt-1">
                      {(
                        [
                          { id: 'product', label: 'Producto', icon: ShoppingBag },
                          { id: 'contacts', label: 'Contacto', icon: UserRound },
                          { id: 'call', label: 'Llamada', icon: Phone },
                        ] as const
                      ).map((extra) => {
                        const ExIcon = extra.icon;
                        const isCur = selectedNode.interactionType === extra.id;
                        return (
                          <button
                            key={extra.id}
                            type="button"
                            onClick={() => onUpdateNode(selectedNode.id, { interactionType: extra.id })}
                            className={`flex items-center justify-center gap-1 py-1.5 px-2 rounded-xl border border-dashed text-[11px] font-semibold transition-all ${
                              isCur
                                ? 'border-blue-500 bg-blue-50 dark:bg-blue-950/40 text-blue-700 dark:text-blue-300'
                                : 'border-zinc-300 dark:border-zinc-700 text-zinc-600 dark:text-zinc-400 hover:border-blue-400'
                            }`}
                          >
                            <ExIcon className="w-3 h-3 shrink-0" />
                            {extra.label}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                </div>
              </div>

              {/* Botón inferior estilo ManyChat */}
              <div className="p-3 border-t border-zinc-100 dark:border-zinc-800 bg-white dark:bg-zinc-900">
                <button
                  type="button"
                  onClick={() => onAddNode('custom')}
                  className="w-full py-2 px-3 rounded-xl border border-dashed border-blue-400 text-xs font-bold text-blue-600 dark:text-blue-400 hover:bg-blue-50/60 dark:hover:bg-blue-950/30 transition-colors"
                >
                  + Elegir Siguiente Paso
                </button>
              </div>
            </>
          ) : null}
        </div>
        )}

        {/* POPOVER FLOTANTE "EDITAR BOTÓN" */}
        {inspectorOpen && activeButtonObj && (
          <div className="absolute left-3 lg:left-[358px] top-3 bottom-3 w-[290px] max-w-[calc(100%-24px)] z-30 rounded-2xl border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 shadow-2xl flex flex-col overflow-hidden">
            <div className="px-4 py-3 border-b border-zinc-100 dark:border-zinc-800 flex items-center justify-between">
              <span className="text-sm font-extrabold text-zinc-900 dark:text-white">Editar botón</span>
              <button
                type="button"
                onClick={() => setEditingButton(null)}
                className="p-1 rounded-lg text-zinc-400 hover:text-zinc-700 dark:hover:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-800"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-4 space-y-3.5">
              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="text-xs font-semibold text-zinc-600 dark:text-zinc-300">
                    Título del botón
                  </label>
                  <span className="text-[10px] font-mono text-zinc-400">
                    {activeButtonObj.opt.label.length}/20
                  </span>
                </div>
                <input
                  type="text"
                  maxLength={20}
                  value={activeButtonObj.opt.label}
                  onChange={(e) =>
                    onUpdateNode(activeButtonObj.owner.id, {
                      options: activeButtonObj.owner.options.map((o) =>
                        o.id === activeButtonObj.opt.id ? { ...o, label: e.target.value } : o
                      ),
                    })
                  }
                  className="w-full px-3 py-2 rounded-xl border-2 border-blue-500/80 bg-white dark:bg-zinc-950 text-xs font-bold text-zinc-900 dark:text-white focus:outline-none"
                />
              </div>

              <div className="space-y-1.5">
                <div className="text-[11px] font-semibold text-zinc-500 dark:text-zinc-400">
                  Cuando se presiona este botón:
                </div>

                {(
                  [
                    { id: 'message', label: 'Enviar mensaje WhatsApp', icon: MessageSquare, color: 'text-emerald-600' },
                    { id: 'cta_url', label: 'Abrir sitio web / Mi Tienda', icon: Link2, color: 'text-blue-600' },
                    { id: 'ai_agent', label: 'Agente IA (Gemini)', icon: Sparkles, color: 'text-violet-600' },
                    { id: 'catalog', label: 'Catálogo dentro de WhatsApp', icon: Store, color: 'text-emerald-600' },
                    { id: 'carousel', label: 'Carrusel de Productos', icon: Images, color: 'text-indigo-600' },
                    { id: 'location', label: 'Ubicación GPS', icon: MapPin, color: 'text-rose-500' },
                    { id: 'call', label: 'Llamar número', icon: Phone, color: 'text-sky-600' },
                    { id: 'handoff', label: 'Hablar con Asesor Humano', icon: UserCheck, color: 'text-amber-600' },
                  ] as const
                ).map((act) => {
                  const ActIcon = act.icon;
                  return (
                    <button
                      key={act.id}
                      type="button"
                      onClick={() => handleCreateAndLinkFromButton(act.id)}
                      className="w-full flex items-center gap-2.5 px-3 py-2 rounded-xl border border-dashed border-zinc-300 dark:border-zinc-700 hover:border-blue-500 hover:bg-blue-50/50 dark:hover:bg-blue-950/30 text-xs font-semibold text-zinc-800 dark:text-zinc-100 transition-all text-left"
                    >
                      <ActIcon className={`w-4 h-4 shrink-0 ${act.color}`} />
                      <span className="truncate">{act.label}</span>
                    </button>
                  );
                })}

                <div className="pt-2">
                  <label className="block text-[11px] font-semibold text-zinc-500 dark:text-zinc-400 mb-1">
                    O seleccionar paso existente:
                  </label>
                  <select
                    value={activeButtonObj.opt.nextNodeId}
                    onChange={(e) =>
                      onUpdateNode(activeButtonObj.owner.id, {
                        options: activeButtonObj.owner.options.map((o) =>
                          o.id === activeButtonObj.opt.id ? { ...o, nextNodeId: e.target.value } : o
                        ),
                      })
                    }
                    className="w-full px-2.5 py-2 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-800 text-xs font-semibold"
                  >
                    <option value="">Sin destino asignado</option>
                    {nodes
                      .filter((n) => n.id !== activeButtonObj.owner.id)
                      .map((n) => (
                        <option key={n.id} value={n.id}>
                          → {n.title}
                        </option>
                      ))}
                  </select>
                </div>
              </div>
            </div>

            {/* Footer de acciones en 1 sola línea */}
            <div className="px-4 py-3 border-t border-zinc-100 dark:border-zinc-800 flex items-center justify-between gap-2 bg-zinc-50/70 dark:bg-zinc-900">
              <button
                type="button"
                onClick={() => {
                  onUpdateNode(activeButtonObj.owner.id, {
                    options: activeButtonObj.owner.options.filter((o) => o.id !== activeButtonObj.opt.id),
                  });
                  setEditingButton(null);
                }}
                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl border border-zinc-200 dark:border-zinc-700 text-xs font-bold text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40 whitespace-nowrap shrink-0"
              >
                <Trash2 className="w-3.5 h-3.5" />
                Eliminar
              </button>
              <button
                type="button"
                onClick={() => setEditingButton(null)}
                className="px-4 py-1.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-xs font-bold text-white whitespace-nowrap shrink-0"
              >
                Listo
              </button>
            </div>
          </div>
        )}

        {/* LIENZO INTERACTIVO MANYCHAT */}
        <div
          className="flex-1 relative min-h-[420px]"
          style={{ backgroundColor: isDark ? '#09090b' : '#f8fafc' }}
        >
          <div className="pointer-events-none absolute top-3 left-1/2 -translate-x-1/2 z-10 px-3 py-1 rounded-full bg-zinc-200/80 dark:bg-zinc-800/80 backdrop-blur-xs text-[11px] font-semibold text-zinc-600 dark:text-zinc-300 whitespace-nowrap">
            👆 Haz clic en cualquier paso para configurarlo o arrastra desde un punto ○
          </div>

          {/* BOTÓN CIRCULAR FLOTANTE (+) PARA AGREGAR NUEVOS PASOS */}
          <div className="absolute top-4 right-4 z-20 flex flex-col items-end gap-2">
            <button
              type="button"
              onClick={() => setFabMenuOpen((v) => !v)}
              title="Agregar nuevo paso al flujo"
              className="w-12 h-12 rounded-full text-white shadow-xl hover:scale-105 active:scale-95 transition-all flex items-center justify-center cursor-pointer"
              style={{ backgroundColor: primaryColor }}
            >
              <Plus className={`w-6 h-6 transition-transform duration-200 ${fabMenuOpen ? 'rotate-45' : ''}`} />
            </button>

            {fabMenuOpen && (
              <div className="w-56 rounded-2xl border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 shadow-2xl p-2 space-y-1">
                <div className="px-2.5 py-1 text-[10px] font-extrabold uppercase tracking-wider text-zinc-400">
                  Agregar paso
                </div>
                {(
                  [
                    { preset: 'custom' as const, label: 'Mensaje / Botones', icon: MessageSquare, color: 'text-emerald-600' },
                    { preset: 'cta_url' as const, label: 'Botón Tienda (CTA URL)', icon: Link2, color: 'text-indigo-600' },
                    { preset: 'ai_agent' as const, label: 'Paso IA (Gemini)', icon: Sparkles, color: 'text-violet-600' },
                    { preset: 'send_location' as const, label: 'Enviar Ubicación GPS', icon: MapPin, color: 'text-rose-500' },
                    { preset: 'request_location' as const, label: 'Pedir GPS Delivery', icon: Navigation, color: 'text-sky-600' },
                    { preset: 'order_status' as const, label: 'Seguimiento Pedido', icon: Search, color: 'text-blue-600' },
                    { preset: 'handoff' as const, label: 'Derivar a Asesor', icon: UserCheck, color: 'text-amber-600' },
                  ] as const
                ).map((item) => {
                  const ItemIcon = item.icon;
                  return (
                    <button
                      key={item.preset}
                      type="button"
                      onClick={() => {
                        onAddNode(item.preset);
                        setFabMenuOpen(false);
                        setInspectorOpen(true);
                        setSidebarTarget('node');
                      }}
                      className="w-full flex items-center gap-2.5 px-2.5 py-2 rounded-xl hover:bg-zinc-100 dark:hover:bg-zinc-800 text-xs font-semibold text-zinc-800 dark:text-zinc-100 transition-colors text-left cursor-pointer"
                    >
                      <ItemIcon className={`w-4 h-4 shrink-0 ${item.color}`} />
                      <span className="truncate">{item.label}</span>
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          <ReactFlow
            nodes={rfNodes}
            edges={edges}
            nodeTypes={nodeTypes}
            onNodesChange={onNodesChange}
            onNodeDragStop={onNodeDragStop}
            onConnect={onConnect}
            onPaneClick={() => {
              setEditingButton(null);
              setInspectorOpen(false);
              setFabMenuOpen(false);
            }}
            fitView
            fitViewOptions={{ padding: 0.25 }}
            minZoom={0.35}
            maxZoom={1.5}
            proOptions={{ hideAttribution: true }}
          >
            <Background
              variant={BackgroundVariant.Dots}
              gap={20}
              size={1.2}
              color={isDark ? '#27272a' : '#cbd5e1'}
            />
            <Controls
              position="bottom-right"
              className="!rounded-xl !border !border-zinc-200 dark:!border-zinc-700 !shadow-md !overflow-hidden"
            />
            <MiniMap
              position="bottom-left"
              pannable
              zoomable
              nodeColor={(n) => (n.id === '__trigger__' ? '#3b82f6' : '#10b981')}
              className="!rounded-xl !border !border-zinc-200 dark:!border-zinc-700 !shadow-md !bg-white/90 dark:!bg-zinc-900/90"
            />
          </ReactFlow>
        </div>
      </div>
    </div>
  );
};

export const WhatsAppFlowCanvas: React.FC<WhatsAppFlowCanvasProps> = (props) => (
  <ReactFlowProvider>
    <InnerFlowCanvas {...props} />
  </ReactFlowProvider>
);
