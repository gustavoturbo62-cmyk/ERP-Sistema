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
  Unlink,
  Sparkles,
  LayoutGrid,
  BrainCircuit,
  MapPin,
  Navigation,
  Image as ImageIcon,
  Link2,
  Eye,
} from 'lucide-react';
import { WhatsAppFlowNode, WhatsAppFlowNodeType } from '../../types/whatsapp';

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
}

interface ChatbotNodeData extends Record<string, unknown> {
  flowNode: WhatsAppFlowNode;
  allNodeIds: Set<string>;
  isSelected: boolean;
  onAddOption: (nodeId: string) => void;
  onDisconnectOption: (nodeId: string, optionId: string) => void;
  onOpenInspector: (nodeId: string) => void;
}

type ChatbotRFNode = Node<ChatbotNodeData, 'chatbotNode'>;

function getFallbackPosition(index: number): { x: number; y: number } {
  const col = index % 3;
  const row = Math.floor(index / 3);
  return { x: 48 + col * 360, y: 48 + row * 240 };
}

export function getNodeVisualMeta(type: WhatsAppFlowNodeType) {
  switch (type) {
    case 'welcome':
      return { color: '#10b981', badge: 'Inicio', icon: Bot };
    case 'order_catalog':
      return { color: '#f97316', badge: 'Catálogo', icon: ShoppingBag };
    case 'branch_select':
      return { color: '#14b8a6', badge: 'Sucursal', icon: Store };
    case 'store_link':
      return { color: '#6366f1', badge: 'Tienda', icon: ExternalLink };
    case 'order_status':
      return { color: '#0ea5e9', badge: 'Tracking', icon: Search };
    case 'faq':
      return { color: '#8b5cf6', badge: 'FAQ', icon: HelpCircle };
    case 'ai_agent':
      return { color: '#7c3aed', badge: 'IA Gemini', icon: BrainCircuit };
    case 'send_location':
      return { color: '#e11d48', badge: 'Enviar GPS', icon: MapPin };
    case 'request_location':
      return { color: '#0284c7', badge: 'Pedir GPS', icon: Navigation };
    case 'send_media':
      return { color: '#db2777', badge: 'Multimedia', icon: ImageIcon };
    case 'cta_url':
      return { color: '#4f46e5', badge: 'Botón URL', icon: Link2 };
    case 'handoff':
      return { color: '#f59e0b', badge: 'Asesor', icon: UserCheck };
    default:
      return { color: '#25D366', badge: 'Paso', icon: MessageSquare };
  }
}

const ChatbotNodeComponent: React.FC<NodeProps<ChatbotRFNode>> = ({ data }) => {
  const { flowNode, allNodeIds, isSelected, onAddOption, onDisconnectOption, onOpenInspector } = data;
  const meta = getNodeVisualMeta(flowNode.type);
  const Icon = meta.icon;

  return (
    <div
      onClick={() => onOpenInspector(flowNode.id)}
      className={`w-[280px] rounded-2xl border bg-white dark:bg-zinc-900 shadow-md transition-all select-none ${
        isSelected
          ? 'ring-2 ring-emerald-500 border-emerald-500/80 shadow-xl'
          : 'border-zinc-200 dark:border-zinc-800 hover:border-zinc-300 dark:hover:border-zinc-700 hover:shadow-lg'
      } ${!flowNode.enabled ? 'opacity-55' : ''}`}
    >
      {/* Target Handle (Left) */}
      <Handle
        type="target"
        position={Position.Left}
        className="!w-3.5 !h-3.5 !bg-zinc-400 dark:!bg-zinc-500 !border-2 !border-white dark:!border-zinc-900 hover:!bg-emerald-500 transition-colors"
        style={{ top: 22 }}
      />

      {/* Header */}
      <div className="px-3.5 py-2.5 flex items-center justify-between gap-2 border-b border-zinc-100 dark:border-zinc-800 rounded-t-2xl bg-zinc-50/90 dark:bg-zinc-800/50">
        <div className="flex items-center gap-2 min-w-0">
          <span
            className="w-6 h-6 rounded-lg flex items-center justify-center text-white shrink-0 shadow-xs"
            style={{ backgroundColor: meta.color }}
          >
            <Icon className="w-3.5 h-3.5" />
          </span>
          <span className="text-xs font-bold text-zinc-900 dark:text-white truncate">
            {flowNode.title}
          </span>
        </div>
        <span
          className="text-[10px] font-bold px-1.5 py-0.5 rounded-md shrink-0"
          style={{
            backgroundColor: `${meta.color}20`,
            color: meta.color,
          }}
        >
          {meta.badge}
        </span>
      </div>

      {/* Body Preview */}
      <div className="px-3.5 py-2.5 space-y-2">
        <p className="text-[11px] text-zinc-600 dark:text-zinc-400 line-clamp-2 leading-relaxed">
          {flowNode.messageBody || 'Sin mensaje configurado...'}
        </p>

        {flowNode.triggerKeywords.length > 0 && (
          <div className="flex flex-wrap gap-1">
            {flowNode.triggerKeywords.slice(0, 3).map((kw) => (
              <span
                key={kw}
                className="text-[10px] px-1.5 py-0.5 rounded bg-zinc-100 dark:bg-zinc-800 text-zinc-600 dark:text-zinc-400 font-medium"
              >
                {kw}
              </span>
            ))}
            {flowNode.triggerKeywords.length > 3 && (
              <span className="text-[10px] px-1 py-0.5 text-zinc-400">
                +{flowNode.triggerKeywords.length - 3}
              </span>
            )}
          </div>
        )}
      </div>

      {/* Options with individual Source Handles (Right) */}
      {(flowNode.options.length > 0 || flowNode.interactionType !== 'text') && (
        <div className="border-t border-zinc-100 dark:border-zinc-800 divide-y divide-zinc-100 dark:divide-zinc-800/80">
          {flowNode.options.map((opt) => {
            const isConnected = Boolean(opt.nextNodeId && allNodeIds.has(opt.nextNodeId));
            return (
              <div
                key={opt.id}
                className="relative px-3.5 py-2 flex items-center justify-between gap-2 text-[11px]"
              >
                <span className="font-semibold text-zinc-800 dark:text-zinc-200 truncate pr-1">
                  {opt.label || 'Opción sin nombre'}
                </span>
                <div className="flex items-center gap-1 shrink-0 mr-1.5">
                  {isConnected ? (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onDisconnectOption(flowNode.id, opt.id);
                      }}
                      title="Desconectar enlace"
                      className="nodrag p-0.5 text-zinc-400 hover:text-rose-500 transition-colors"
                    >
                      <Unlink className="w-3 h-3" />
                    </button>
                  ) : (
                    <span className="text-[10px] text-zinc-400">Sin conectar</span>
                  )}
                </div>

                <Handle
                  type="source"
                  position={Position.Right}
                  id={opt.id}
                  className={`!w-3.5 !h-3.5 !border-2 !border-white dark:!border-zinc-900 transition-transform hover:!scale-125 ${
                    isConnected ? '!bg-emerald-500' : '!bg-amber-500'
                  }`}
                />
              </div>
            );
          })}

          {flowNode.interactionType !== 'text' && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onAddOption(flowNode.id);
              }}
              className="nodrag w-full py-1.5 px-3 text-[11px] font-semibold text-emerald-600 dark:text-emerald-400 hover:bg-emerald-500/10 flex items-center justify-center gap-1 rounded-b-2xl transition-colors"
            >
              <Plus className="w-3 h-3" />
              Añadir opción
            </button>
          )}
        </div>
      )}
    </div>
  );
};

const NODE_TYPES = {
  chatbotNode: ChatbotNodeComponent,
};

const NODE_PRESETS: Array<{ key: WhatsAppNodePresetKey; label: string; desc: string }> = [
  { key: 'ai_agent', label: 'Agente IA (Gemini)', desc: 'Atiende natural con catálogo real y toma pedidos' },
  { key: 'send_location', label: 'Enviar Ubicación GPS', desc: 'Envía el pin real de tu local en WhatsApp' },
  { key: 'request_location', label: 'Pedir Ubicación GPS', desc: 'Valida cobertura y tarifa de delivery automáticamente' },
  { key: 'send_media', label: 'Imagen / Video / Carta PDF', desc: 'Envía flyers de promos o carta en PDF' },
  { key: 'cta_url', label: 'Botón con Enlace (CTA URL)', desc: 'Botón nativo que abre tu tienda o link de pago' },
  { key: 'custom', label: 'Mensaje personalizado', desc: 'Texto + botones libres' },
  { key: 'promo', label: 'Promociones y Combos', desc: 'Ofertas del día' },
  { key: 'branch_select', label: 'Selector de Sucursal', desc: 'Elegir local cercano' },
  { key: 'faq', label: 'Horarios y Pagos', desc: 'Preguntas frecuentes' },
  { key: 'store_link', label: 'Enlace a Tienda Online', desc: 'Link directo para pagar' },
  { key: 'order_status', label: 'Consultar Pedido', desc: 'Estado en cocina o ruta' },
  { key: 'handoff', label: 'Derivar a Asesor', desc: 'Pausa bot y avisa al equipo' },
];

const FlowCanvasInner: React.FC<WhatsAppFlowCanvasProps> = ({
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
}) => {
  const { fitView } = useReactFlow();
  const [inspectorOpen, setInspectorOpen] = useState(false);
  const [addMenuOpen, setAddMenuOpen] = useState(false);

  const selectedNode = useMemo(
    () => nodes.find((n) => n.id === selectedNodeId) || nodes[0] || null,
    [nodes, selectedNodeId]
  );

  const allNodeIds = useMemo(() => new Set(nodes.map((n) => n.id)), [nodes]);

  const handleOpenInspector = useCallback(
    (nodeId: string) => {
      onSelectNode(nodeId);
      setInspectorOpen(true);
      setAddMenuOpen(false);
    },
    [onSelectNode]
  );

  const handleAddOption = useCallback(
    (nodeId: string) => {
      const target = nodes.find((n) => n.id === nodeId);
      if (!target) return;
      onSelectNode(nodeId);
      onUpdateNode(nodeId, {
        options: [
          ...target.options,
          {
            id: `opt_${Date.now().toString(36)}`,
            label: 'Nueva opción',
            nextNodeId: '',
          },
        ],
      });
    },
    [nodes, onSelectNode, onUpdateNode]
  );

  const handleDisconnectOption = useCallback(
    (sourceNodeId: string, optionId: string) => {
      const sourceNode = nodes.find((n) => n.id === sourceNodeId);
      if (!sourceNode) return;
      onUpdateNode(sourceNodeId, {
        options: sourceNode.options.map((o) => (o.id === optionId ? { ...o, nextNodeId: '' } : o)),
      });
    },
    [nodes, onUpdateNode]
  );

  // Sync React Flow internal nodes state for ultra-smooth dragging
  const buildRFNodes = useCallback(
    (sourceNodes: WhatsAppFlowNode[]): ChatbotRFNode[] =>
      sourceNodes.map((node, idx) => ({
        id: node.id,
        type: 'chatbotNode',
        position: node.position || getFallbackPosition(idx),
        data: {
          flowNode: node,
          allNodeIds,
          isSelected: selectedNode?.id === node.id,
          onAddOption: handleAddOption,
          onDisconnectOption: handleDisconnectOption,
          onOpenInspector: handleOpenInspector,
        },
      })),
    [allNodeIds, selectedNode?.id, handleAddOption, handleDisconnectOption, handleOpenInspector]
  );

  const [rfNodes, setRfNodes, onNodesChange] = useNodesState<ChatbotRFNode>(buildRFNodes(nodes));

  useEffect(() => {
    setRfNodes(buildRFNodes(nodes));
  }, [nodes, buildRFNodes, setRfNodes]);

  const handleNodeDragStop: OnNodeDrag<ChatbotRFNode> = useCallback(
    (_, draggedNode) => {
      onUpdateNode(draggedNode.id, {
        position: {
          x: Math.round(draggedNode.position.x),
          y: Math.round(draggedNode.position.y),
        },
      });
    },
    [onUpdateNode]
  );

  // Build React Flow edges from node options
  const rfEdges: Edge[] = useMemo(() => {
    const list: Edge[] = [];
    nodes.forEach((node) => {
      node.options.forEach((opt) => {
        if (!opt.nextNodeId) return;
        const targetNode = nodes.find((n) => n.id === opt.nextNodeId);
        if (!targetNode) return;
        const meta = getNodeVisualMeta(targetNode.type);
        const isHighlighted = node.id === selectedNode?.id;

        list.push({
          id: `${node.id}__${opt.id}__${targetNode.id}`,
          source: node.id,
          sourceHandle: opt.id,
          target: targetNode.id,
          type: 'smoothstep',
          animated: isHighlighted,
          label: opt.label.length > 18 ? `${opt.label.slice(0, 17)}…` : opt.label,
          style: {
            stroke: meta.color,
            strokeWidth: isHighlighted ? 2.5 : 2,
          },
          labelStyle: {
            fill: isDark ? '#f4f4f5' : '#18181b',
            fontSize: 10,
            fontWeight: 600,
          },
          labelBgStyle: {
            fill: isDark ? '#18181b' : '#ffffff',
            fillOpacity: 0.92,
            stroke: isDark ? '#3f3f46' : '#e4e4e7',
          },
          labelBgPadding: [6, 3],
          labelBgBorderRadius: 6,
          markerEnd: {
            type: MarkerType.ArrowClosed,
            color: meta.color,
            width: 16,
            height: 16,
          },
        });
      });
    });
    return list;
  }, [nodes, selectedNode?.id, isDark]);

  const handleConnect = useCallback(
    (connection: Connection) => {
      if (!connection.source || !connection.target || connection.source === connection.target) return;
      const sourceNode = nodes.find((n) => n.id === connection.source);
      if (!sourceNode) return;

      const handleId = connection.sourceHandle;
      if (handleId) {
        onUpdateNode(sourceNode.id, {
          options: sourceNode.options.map((opt) =>
            opt.id === handleId ? { ...opt, nextNodeId: connection.target! } : opt
          ),
        });
      }
    },
    [nodes, onUpdateNode]
  );

  // Hierarchical BFS auto-layout from 'welcome' node
  const handleAutoLayout = useCallback(() => {
    if (nodes.length === 0) return;
    const startNode = nodes.find((n) => n.type === 'welcome') || nodes[0];
    const levelMap = new Map<string, number>();
    const queue: string[] = [startNode.id];
    levelMap.set(startNode.id, 0);

    while (queue.length > 0) {
      const currentId = queue.shift()!;
      const currentLevel = levelMap.get(currentId) || 0;
      const currentNode = nodes.find((n) => n.id === currentId);
      if (!currentNode) continue;

      currentNode.options.forEach((opt) => {
        if (opt.nextNodeId && !levelMap.has(opt.nextNodeId)) {
          levelMap.set(opt.nextNodeId, currentLevel + 1);
          queue.push(opt.nextNodeId);
        }
      });
    }

    // Any disconnected nodes go to the next available column
    const maxLevel = Math.max(0, ...Array.from(levelMap.values()));
    nodes.forEach((n) => {
      if (!levelMap.has(n.id)) {
        levelMap.set(n.id, maxLevel + 1);
      }
    });

    const columns = new Map<number, WhatsAppFlowNode[]>();
    nodes.forEach((n) => {
      const lvl = levelMap.get(n.id) ?? 0;
      const col = columns.get(lvl) || [];
      col.push(n);
      columns.set(lvl, col);
    });

    const laidOut = nodes.map((node) => {
      const lvl = levelMap.get(node.id) ?? 0;
      const colNodes = columns.get(lvl) || [node];
      const rowIdx = colNodes.findIndex((n) => n.id === node.id);
      const totalHeight = colNodes.length * 240;
      const startY = Math.max(40, 260 - totalHeight / 2);

      return {
        ...node,
        position: {
          x: 48 + lvl * 380,
          y: Math.round(startY + rowIdx * 240),
        },
      };
    });

    onUpdateAllNodes(laidOut);
    setTimeout(() => {
      void fitView({ padding: 0.18, duration: 350 });
    }, 50);
  }, [nodes, onUpdateAllNodes, fitView]);

  const insertVariable = (variable: string) => {
    if (!selectedNode) return;
    const current = selectedNode.messageBody || '';
    const spacer = current && !current.endsWith(' ') && !current.endsWith('\n') ? ' ' : '';
    onUpdateNode(selectedNode.id, { messageBody: `${current}${spacer}${variable}` });
  };

  return (
    <div className="relative w-full saas-card overflow-hidden flex flex-col">
      {/* Compact Canvas Action Bar */}
      <div className="px-3.5 py-2 border-b border-zinc-200 dark:border-zinc-800 flex flex-wrap items-center justify-between gap-2 bg-zinc-50/70 dark:bg-zinc-900/70">
        <div className="text-xs text-zinc-500 dark:text-zinc-400">
          Arrastra los nodos o conecta un puerto naranja/verde hacia otro paso · Clic en un nodo para editar
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={handleAutoLayout}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-semibold border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-800 whitespace-nowrap shrink-0"
            title="Ordenar nodos automáticamente"
          >
            <LayoutGrid className="w-3.5 h-3.5" />
            Auto-ordenar
          </button>

          <button
            type="button"
            onClick={() => void fitView({ padding: 0.18, duration: 300 })}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-semibold border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-800 whitespace-nowrap shrink-0"
            title="Ajustar vista al contenido"
          >
            <Maximize2 className="w-3.5 h-3.5" />
            Centrar
          </button>

          <button
            type="button"
            onClick={onRestoreDefaults}
            className="p-1.5 rounded-lg border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-zinc-600 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800"
            title="Restaurar plantilla recomendada"
          >
            <RotateCcw className="w-3.5 h-3.5" />
          </button>

          <div className="relative">
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                setAddMenuOpen((prev) => !prev);
              }}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold text-white whitespace-nowrap shrink-0 shadow-xs"
              style={{ backgroundColor: primaryColor }}
            >
              <Plus className="w-3.5 h-3.5" />
              Nuevo Paso
            </button>

            {addMenuOpen && (
              <div
                onClick={(e) => e.stopPropagation()}
                className="absolute right-0 mt-1.5 w-60 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 shadow-2xl p-1.5 z-40 space-y-0.5"
              >
                {NODE_PRESETS.map((item) => (
                  <button
                    key={item.key}
                    type="button"
                    onClick={() => {
                      onAddNode(item.key);
                      setAddMenuOpen(false);
                      setInspectorOpen(true);
                    }}
                    className="w-full text-left px-2.5 py-2 rounded-lg hover:bg-zinc-100 dark:hover:bg-zinc-800 transition-colors"
                  >
                    <div className="text-xs font-semibold text-zinc-900 dark:text-zinc-100">
                      + {item.label}
                    </div>
                    <div className="text-[10px] text-zinc-500 dark:text-zinc-400">
                      {item.desc}
                    </div>
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* React Flow Interactive Canvas */}
      <div className="relative h-[calc(100vh-195px)] min-h-[580px] w-full bg-zinc-50 dark:bg-zinc-950">
        <ReactFlow
          nodes={rfNodes}
          edges={rfEdges}
          nodeTypes={NODE_TYPES}
          onNodesChange={onNodesChange}
          onNodeDragStop={handleNodeDragStop}
          onConnect={handleConnect}
          onPaneClick={() => {
            setInspectorOpen(false);
            setAddMenuOpen(false);
          }}
          onEdgeClick={(_, edge) => {
            onSelectNode(edge.source);
            setInspectorOpen(true);
          }}
          className={isDark ? 'dark' : ''}
          snapToGrid
          snapGrid={[16, 16]}
          fitView
          fitViewOptions={{ padding: 0.2 }}
          minZoom={0.35}
          maxZoom={1.6}
          proOptions={{ hideAttribution: true }}
        >
          <Background
            variant={BackgroundVariant.Dots}
            gap={20}
            size={1.2}
            color={isDark ? '#3f3f46' : '#cbd5e1'}
          />
          <Controls
            showInteractive={false}
            className="!rounded-xl !border !border-zinc-200 dark:!border-zinc-700 !shadow-md overflow-hidden"
          />
          <MiniMap
            zoomable
            pannable
            nodeStrokeWidth={3}
            nodeColor={(n) => {
              const flowNode = (n.data as ChatbotNodeData)?.flowNode;
              return flowNode ? getNodeVisualMeta(flowNode.type).color : '#10b981';
            }}
            className="!rounded-xl !border !border-zinc-200 dark:!border-zinc-700 !shadow-md hidden md:block"
          />
        </ReactFlow>

        {/* Simplified Floating Inspector */}
        {inspectorOpen && selectedNode && (
          <div
            onClick={(e) => e.stopPropagation()}
            className="absolute top-3 right-3 bottom-3 w-[360px] max-w-[calc(100%-1.5rem)] z-30 rounded-2xl border border-zinc-200 dark:border-zinc-700 bg-white/95 dark:bg-zinc-900/95 backdrop-blur-md shadow-2xl flex flex-col overflow-hidden"
          >
            {/* Inspector Header */}
            <div className="px-4 py-3 border-b border-zinc-200/80 dark:border-zinc-800 flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <Sparkles className="w-4 h-4 text-emerald-500 shrink-0" />
                <span className="font-bold text-sm text-zinc-900 dark:text-white truncate">
                  Configurar Paso
                </span>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                <label className="inline-flex items-center gap-1.5 text-xs font-semibold cursor-pointer mr-1">
                  <input
                    type="checkbox"
                    checked={selectedNode.enabled}
                    onChange={(e) => onUpdateNode(selectedNode.id, { enabled: e.target.checked })}
                    className="accent-emerald-600"
                  />
                  Activo
                </label>
                {selectedNode.id !== 'welcome' && (
                  <button
                    type="button"
                    onClick={() => {
                      onDeleteNode(selectedNode.id);
                      setInspectorOpen(false);
                    }}
                    className="p-1.5 rounded-lg text-rose-500 hover:bg-rose-500/10"
                    title="Eliminar paso"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setInspectorOpen(false)}
                  className="p-1.5 rounded-lg text-zinc-500 hover:text-zinc-900 dark:hover:text-white hover:bg-zinc-100 dark:hover:bg-zinc-800"
                  title="Cerrar editor"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            {/* Inspector Form Body */}
            <div className="flex-1 overflow-y-auto p-4 space-y-4">
              <div>
                <label className="block text-xs font-semibold text-zinc-600 dark:text-zinc-400 mb-1">
                  Nombre del paso
                </label>
                <input
                  type="text"
                  value={selectedNode.title}
                  onChange={(e) => onUpdateNode(selectedNode.id, { title: e.target.value })}
                  className="w-full px-3 py-2 rounded-lg border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-950 text-sm"
                />
              </div>

              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="text-xs font-semibold text-zinc-600 dark:text-zinc-400">
                    {selectedNode.type === 'ai_agent'
                      ? 'Objetivo / Instrucción del Agente IA'
                      : 'Mensaje que envía el Bot'}
                  </label>
                  {selectedNode.type !== 'ai_agent' && (
                    <div className="flex items-center gap-1">
                      {['{{marca}}', '{{link_tienda}}'].map((v) => (
                        <button
                          key={v}
                          type="button"
                          onClick={() => insertVariable(v)}
                          className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-zinc-100 dark:bg-zinc-800 text-zinc-600 dark:text-zinc-300 hover:bg-emerald-500/15 hover:text-emerald-600 transition-colors"
                        >
                          +{v}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
                {selectedNode.type === 'ai_agent' && (
                  <p className="text-[11px] text-violet-600 dark:text-violet-400 mb-1.5">
                    Este nodo usa Gemini con acceso en tiempo real a tu catálogo, stock, pedidos y Base de Conocimiento.
                  </p>
                )}
                <textarea
                  rows={4}
                  value={selectedNode.messageBody}
                  onChange={(e) => onUpdateNode(selectedNode.id, { messageBody: e.target.value })}
                  placeholder={
                    selectedNode.type === 'ai_agent'
                      ? 'Ej: Ayuda al cliente a elegir pizzas reales del catálogo, responde dudas y toma su pedido...'
                      : 'Escribe el mensaje automático...'
                  }
                  className="w-full px-3 py-2 rounded-lg border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-950 text-xs leading-relaxed"
                />
              </div>

              {/* Selector de Tipo de Mensaje Interactivo (10 tipos + Solo texto) */}
              <div>
                <label className="block text-xs font-semibold text-zinc-600 dark:text-zinc-400 mb-1.5">
                  Tipo de mensaje WhatsApp
                </label>
                <div className="grid grid-cols-3 gap-1.5">
                  {(
                    [
                      { id: 'buttons', label: 'Botones' },
                      { id: 'list', label: 'Lista' },
                      { id: 'cta_url', label: 'CTA URL' },
                      { id: 'flow', label: 'Flow' },
                      { id: 'location', label: 'Ubicación' },
                      { id: 'contacts', label: 'Contacto' },
                      { id: 'call', label: 'Llamada' },
                      { id: 'product', label: 'Producto' },
                      { id: 'catalog', label: 'Catálogo' },
                      { id: 'carousel', label: 'Carrusel' },
                      { id: 'text', label: 'Solo texto' },
                    ] as const
                  ).map((mode) => (
                    <button
                      key={mode.id}
                      type="button"
                      onClick={() => onUpdateNode(selectedNode.id, { interactionType: mode.id })}
                      className={`py-1.5 px-2 rounded-lg text-[11px] font-semibold border transition-all truncate ${
                        selectedNode.interactionType === mode.id
                          ? 'border-emerald-500 bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                          : 'border-zinc-200 dark:border-zinc-700 text-zinc-600 dark:text-zinc-400 hover:bg-zinc-50 dark:hover:bg-zinc-800'
                      }`}
                    >
                      {mode.label}
                    </button>
                  ))}
                </div>
              </div>

              {/* Options List */}
              {(selectedNode.interactionType === 'buttons' || selectedNode.interactionType === 'list') && (
                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <label className="text-xs font-semibold text-zinc-600 dark:text-zinc-400">
                      Opciones y destino
                    </label>
                    <button
                      type="button"
                      onClick={() => handleAddOption(selectedNode.id)}
                      className="text-xs font-semibold text-emerald-600 dark:text-emerald-400 hover:underline inline-flex items-center gap-1"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      Añadir
                    </button>
                  </div>

                  {selectedNode.options.length === 0 ? (
                    <p className="text-[11px] text-zinc-500 py-2 text-center border border-dashed border-zinc-200 dark:border-zinc-800 rounded-lg">
                      Añade botones para conectar este paso con otros nodos.
                    </p>
                  ) : (
                    <div className="space-y-2">
                      {selectedNode.options.map((opt, idx) => (
                        <div
                          key={opt.id}
                          className="p-2.5 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50/70 dark:bg-zinc-950/60 space-y-2"
                        >
                          <div className="flex items-center gap-1.5">
                            <input
                              type="text"
                              value={opt.label}
                              maxLength={24}
                              onChange={(e) => {
                                const next = [...selectedNode.options];
                                next[idx] = { ...opt, label: e.target.value };
                                onUpdateNode(selectedNode.id, { options: next });
                              }}
                              placeholder="Texto del botón"
                              className="flex-1 px-2.5 py-1.5 rounded-lg border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-xs font-medium"
                            />
                            <button
                              type="button"
                              onClick={() =>
                                onUpdateNode(selectedNode.id, {
                                  options: selectedNode.options.filter((_, i) => i !== idx),
                                })
                              }
                              className="p-1.5 text-rose-500 hover:bg-rose-500/10 rounded-lg"
                              title="Eliminar opción"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>

                          <select
                            value={opt.nextNodeId}
                            onChange={(e) => {
                              const next = [...selectedNode.options];
                              next[idx] = { ...opt, nextNodeId: e.target.value };
                              onUpdateNode(selectedNode.id, { options: next });
                            }}
                            className="w-full px-2.5 py-1.5 rounded-lg border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-xs"
                          >
                            <option value="">Sin destino asignado</option>
                            {nodes
                              .filter((n) => n.id !== selectedNode.id)
                              .map((n) => (
                                <option key={n.id} value={n.id}>
                                  Ir a → {n.title}
                                </option>
                              ))}
                          </select>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {/* Campos especializados según tipo de nodo (Flujos 2.0 / Octuvia) */}
              {(selectedNode.type === 'send_location' || selectedNode.interactionType === 'location') && (
                <div className="p-3 rounded-xl border border-rose-500/30 bg-rose-500/5 space-y-2">
                  <div className="text-[11px] font-bold text-rose-600 dark:text-rose-400 flex items-center gap-1.5">
                    <MapPin className="w-3.5 h-3.5" /> Pin GPS de la Sucursal
                  </div>
                  <input
                    type="text"
                    value={selectedNode.locationName || ''}
                    onChange={(e) => onUpdateNode(selectedNode.id, { locationName: e.target.value })}
                    placeholder="Nombre del local (ej. Local Principal)"
                    className="w-full px-2.5 py-1.5 rounded-lg border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-950 text-xs"
                  />
                  <input
                    type="text"
                    value={selectedNode.locationAddress || ''}
                    onChange={(e) => onUpdateNode(selectedNode.id, { locationAddress: e.target.value })}
                    placeholder="Dirección completa"
                    className="w-full px-2.5 py-1.5 rounded-lg border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-950 text-xs"
                  />
                  <div className="grid grid-cols-2 gap-2">
                    <input
                      type="number"
                      step="any"
                      value={selectedNode.locationLat ?? ''}
                      onChange={(e) =>
                        onUpdateNode(selectedNode.id, {
                          locationLat: e.target.value ? Number(e.target.value) : undefined,
                        })
                      }
                      placeholder="Latitud (-12.046)"
                      className="px-2.5 py-1.5 rounded-lg border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-950 text-xs font-mono"
                    />
                    <input
                      type="number"
                      step="any"
                      value={selectedNode.locationLng ?? ''}
                      onChange={(e) =>
                        onUpdateNode(selectedNode.id, {
                          locationLng: e.target.value ? Number(e.target.value) : undefined,
                        })
                      }
                      placeholder="Longitud (-77.042)"
                      className="px-2.5 py-1.5 rounded-lg border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-950 text-xs font-mono"
                    />
                  </div>
                </div>
              )}

              {selectedNode.type === 'send_media' && (
                <div className="p-3 rounded-xl border border-pink-500/30 bg-pink-500/5 space-y-2">
                  <div className="text-[11px] font-bold text-pink-600 dark:text-pink-400 flex items-center gap-1.5">
                    <ImageIcon className="w-3.5 h-3.5" /> Archivo Multimedia (Imagen / Video / PDF)
                  </div>
                  <select
                    value={selectedNode.mediaType || 'image'}
                    onChange={(e) =>
                      onUpdateNode(selectedNode.id, {
                        mediaType: e.target.value as 'image' | 'video' | 'document' | 'audio',
                      })
                    }
                    className="w-full px-2.5 py-1.5 rounded-lg border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-950 text-xs"
                  >
                    <option value="image">Imagen (JPG / PNG / WebP)</option>
                    <option value="document">Documento / Carta PDF</option>
                    <option value="video">Video MP4</option>
                    <option value="audio">Audio MP3 / OGG</option>
                  </select>
                  <input
                    type="url"
                    value={selectedNode.mediaUrl || ''}
                    onChange={(e) => onUpdateNode(selectedNode.id, { mediaUrl: e.target.value.trim() })}
                    placeholder="https://tu-dominio.com/uploads/carta.pdf"
                    className="w-full px-2.5 py-1.5 rounded-lg border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-950 text-xs font-mono"
                  />
                </div>
              )}

              {(selectedNode.type === 'cta_url' || selectedNode.interactionType === 'cta_url') && (
                <div className="p-3 rounded-xl border border-indigo-500/30 bg-indigo-500/5 space-y-2">
                  <div className="text-[11px] font-bold text-indigo-600 dark:text-indigo-400 flex items-center gap-1.5">
                    <Link2 className="w-3.5 h-3.5" /> Botón Nativo con Enlace (CTA URL)
                  </div>
                  <input
                    type="text"
                    maxLength={20}
                    value={selectedNode.ctaLabel || ''}
                    onChange={(e) => onUpdateNode(selectedNode.id, { ctaLabel: e.target.value })}
                    placeholder="Texto botón (máx. 20, ej. Ver tienda)"
                    className="w-full px-2.5 py-1.5 rounded-lg border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-950 text-xs"
                  />
                  <input
                    type="url"
                    value={selectedNode.ctaUrl || ''}
                    onChange={(e) => onUpdateNode(selectedNode.id, { ctaUrl: e.target.value.trim() })}
                    placeholder="https://tu-tienda.com"
                    className="w-full px-2.5 py-1.5 rounded-lg border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-950 text-xs font-mono"
                  />
                </div>
              )}

              {selectedNode.interactionType === 'flow' && (
                <div className="p-3 rounded-xl border border-emerald-500/30 bg-emerald-500/5 space-y-2">
                  <div className="text-[11px] font-bold text-emerald-600 dark:text-emerald-400">
                    WhatsApp Flow nativo (dentro de WhatsApp)
                  </div>
                  <input
                    type="text"
                    value={selectedNode.flowMeta?.flowId || ''}
                    onChange={(e) =>
                      onUpdateNode(selectedNode.id, {
                        flowMeta: {
                          flowCta: selectedNode.flowMeta?.flowCta || 'Abrir tienda',
                          ...selectedNode.flowMeta,
                          flowId: e.target.value.trim(),
                        },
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
                        flowMeta: {
                          flowId: selectedNode.flowMeta?.flowId || '',
                          ...selectedNode.flowMeta,
                          flowCta: e.target.value,
                        },
                      })
                    }
                    placeholder="Texto botón CTA (ej. Abrir tienda)"
                    className="w-full px-2.5 py-1.5 rounded-lg border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-950 text-xs"
                  />
                </div>
              )}

              {selectedNode.interactionType === 'catalog' && (
                <div className="p-3 rounded-xl border border-emerald-500/30 bg-emerald-500/5 space-y-2">
                  <div className="text-[11px] font-bold text-emerald-600 dark:text-emerald-400">
                    Catálogo nativo dentro de WhatsApp
                  </div>
                  <input
                    type="text"
                    value={selectedNode.catalogMeta?.thumbnailProductRetailerId || ''}
                    onChange={(e) =>
                      onUpdateNode(selectedNode.id, {
                        catalogMeta: {
                          ...selectedNode.catalogMeta,
                          thumbnailProductRetailerId: e.target.value.trim(),
                        },
                      })
                    }
                    placeholder="SKU de producto portada (opcional)"
                    className="w-full px-2.5 py-1.5 rounded-lg border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-950 text-xs font-mono"
                  />
                </div>
              )}

              {selectedNode.interactionType === 'product' && (
                <div className="p-3 rounded-xl border border-orange-500/30 bg-orange-500/5 space-y-2">
                  <div className="text-[11px] font-bold text-orange-600 dark:text-orange-400">
                    Producto único de catálogo
                  </div>
                  <input
                    type="text"
                    value={selectedNode.productMeta?.catalogId || ''}
                    onChange={(e) =>
                      onUpdateNode(selectedNode.id, {
                        productMeta: {
                          productRetailerId: selectedNode.productMeta?.productRetailerId || '',
                          ...selectedNode.productMeta,
                          catalogId: e.target.value.trim(),
                        },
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
                        productMeta: {
                          catalogId: selectedNode.productMeta?.catalogId || '',
                          ...selectedNode.productMeta,
                          productRetailerId: e.target.value.trim(),
                        },
                      })
                    }
                    placeholder="Product Retailer ID / SKU"
                    className="w-full px-2.5 py-1.5 rounded-lg border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-950 text-xs font-mono"
                  />
                </div>
              )}

              {selectedNode.interactionType === 'contacts' && (
                <div className="p-3 rounded-xl border border-sky-500/30 bg-sky-500/5 space-y-2">
                  <div className="text-[11px] font-bold text-sky-600 dark:text-sky-400">Tarjeta de Contacto</div>
                  <input
                    type="text"
                    value={selectedNode.contactCard?.name || ''}
                    onChange={(e) =>
                      onUpdateNode(selectedNode.id, {
                        contactCard: { ...selectedNode.contactCard, name: e.target.value },
                      })
                    }
                    placeholder="Nombre del contacto"
                    className="w-full px-2.5 py-1.5 rounded-lg border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-950 text-xs"
                  />
                  <input
                    type="text"
                    value={selectedNode.contactCard?.phone || ''}
                    onChange={(e) =>
                      onUpdateNode(selectedNode.id, {
                        contactCard: {
                          name: selectedNode.contactCard?.name || '',
                          ...selectedNode.contactCard,
                          phone: e.target.value,
                        },
                      })
                    }
                    placeholder="Teléfono (+51999888777)"
                    className="w-full px-2.5 py-1.5 rounded-lg border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-950 text-xs font-mono"
                  />
                </div>
              )}

              {selectedNode.interactionType === 'call' && (
                <div className="p-3 rounded-xl border border-teal-500/30 bg-teal-500/5 space-y-2">
                  <div className="text-[11px] font-bold text-teal-600 dark:text-teal-400">Botón de Llamada</div>
                  <input
                    type="text"
                    maxLength={20}
                    value={selectedNode.callMeta?.displayText || 'Llamar ahora'}
                    onChange={(e) =>
                      onUpdateNode(selectedNode.id, {
                        callMeta: { ...selectedNode.callMeta, displayText: e.target.value },
                      })
                    }
                    placeholder="Texto del botón"
                    className="w-full px-2.5 py-1.5 rounded-lg border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-950 text-xs"
                  />
                  <input
                    type="text"
                    value={selectedNode.callMeta?.phoneNumber || ''}
                    onChange={(e) =>
                      onUpdateNode(selectedNode.id, {
                        callMeta: {
                          displayText: selectedNode.callMeta?.displayText || 'Llamar ahora',
                          ...selectedNode.callMeta,
                          phoneNumber: e.target.value,
                        },
                      })
                    }
                    placeholder="+51999888777"
                    className="w-full px-2.5 py-1.5 rounded-lg border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-950 text-xs font-mono"
                  />
                </div>
              )}

              {selectedNode.interactionType === 'carousel' && (
                <div className="p-3 rounded-xl border border-violet-500/30 bg-violet-500/5 space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-bold text-violet-600 dark:text-violet-400">
                      Carrusel ({selectedNode.carouselCards?.length || 0}/10)
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        onUpdateNode(selectedNode.id, {
                          carouselCards: [
                            ...(selectedNode.carouselCards || []),
                            {
                              id: `card_${Date.now()}`,
                              imageUrl: '',
                              bodyText: '',
                              buttonText: 'Ver tienda',
                              url: '',
                            },
                          ],
                        })
                      }
                      className="text-[11px] font-bold text-violet-600 hover:underline"
                    >
                      + Tarjeta
                    </button>
                  </div>
                  {(selectedNode.carouselCards || []).map((card, cIdx) => (
                    <div key={card.id} className="p-2 rounded-lg border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-950 space-y-1.5">
                      <div className="flex items-center justify-between text-[10px] font-bold text-zinc-500">
                        <span>Tarjeta {cIdx + 1}</span>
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
                        placeholder="URL de imagen*"
                        className="w-full px-2 py-1 rounded border border-zinc-200 dark:border-zinc-700 bg-transparent text-[11px]"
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
                        placeholder="Texto de la tarjeta"
                        className="w-full px-2 py-1 rounded border border-zinc-200 dark:border-zinc-700 bg-transparent text-[11px]"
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
                          className="px-2 py-1 rounded border border-zinc-200 dark:border-zinc-700 bg-transparent text-[11px]"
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
                          className="px-2 py-1 rounded border border-zinc-200 dark:border-zinc-700 bg-transparent text-[11px] font-mono"
                        />
                      </div>
                    </div>
                  ))}
                </div>
              )}

              {/* Auto-etiqueta CRM al entrar al paso */}
              <div>
                <label className="block text-xs font-semibold text-zinc-600 dark:text-zinc-400 mb-1">
                  Auto-etiquetar chat (opcional)
                </label>
                <input
                  type="text"
                  value={selectedNode.autoTag || ''}
                  onChange={(e) => onUpdateNode(selectedNode.id, { autoTag: e.target.value })}
                  placeholder="Ej: Delivery, Consulta, Cliente VIP"
                  className="w-full px-3 py-2 rounded-lg border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-950 text-xs"
                />
              </div>

              {/* Vista Previa en Vivo estilo WhatsApp */}
              <div className="rounded-xl border border-emerald-500/30 bg-[#efeae2] dark:bg-zinc-950 p-3 space-y-1.5">
                <div className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wider text-emerald-700 dark:text-emerald-400">
                  <Eye className="w-3 h-3" /> Vista previa WhatsApp
                </div>
                <div className="rounded-xl rounded-tl-none bg-white dark:bg-zinc-900 border border-zinc-200/80 dark:border-zinc-800 p-2.5 shadow-xs space-y-2">
                  {(selectedNode.type === 'send_location' || selectedNode.interactionType === 'location') && (
                    <div className="rounded-lg bg-rose-500/10 border border-rose-500/20 p-2 flex items-center gap-2 text-[11px] text-rose-700 dark:text-rose-300 font-semibold">
                      <MapPin className="w-4 h-4 shrink-0" />
                      <span className="truncate">{selectedNode.locationName || 'Ubicación GPS de Sucursal'}</span>
                    </div>
                  )}
                  {selectedNode.type === 'send_media' && selectedNode.mediaUrl && (
                    <div className="rounded-lg bg-zinc-100 dark:bg-zinc-800 p-2 text-[11px] text-zinc-600 dark:text-zinc-300 truncate">
                      📎 {selectedNode.mediaType?.toUpperCase() || 'MEDIA'}: {selectedNode.mediaUrl}
                    </div>
                  )}
                  <div className="text-xs text-zinc-800 dark:text-zinc-100 whitespace-pre-wrap leading-relaxed">
                    {selectedNode.messageBody || 'Escribe tu mensaje aquí...'}
                  </div>
                  {selectedNode.type === 'cta_url' && (
                    <div className="pt-1 border-t border-zinc-200 dark:border-zinc-800 text-center text-xs font-bold text-sky-600 dark:text-sky-400 flex items-center justify-center gap-1">
                      <ExternalLink className="w-3.5 h-3.5" />
                      {selectedNode.ctaLabel || 'Abrir enlace'}
                    </div>
                  )}
                  {selectedNode.interactionType !== 'text' && selectedNode.options.length > 0 && (
                    <div className="pt-1 border-t border-zinc-200 dark:border-zinc-800 flex flex-col gap-1">
                      {selectedNode.options.slice(0, 3).map((opt) => (
                        <div
                          key={opt.id}
                          className="py-1 px-2 rounded-lg bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 text-[11px] font-semibold text-center"
                        >
                          {opt.label || 'Opción'}
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>

              {/* Keywords */}
              <div>
                <label className="block text-xs font-semibold text-zinc-600 dark:text-zinc-400 mb-1">
                  Palabras clave que activan este paso
                </label>
                <input
                  type="text"
                  value={selectedNode.triggerKeywords.join(', ')}
                  onChange={(e) =>
                    onUpdateNode(selectedNode.id, {
                      triggerKeywords: e.target.value
                        .split(',')
                        .map((s) => s.trim())
                        .filter(Boolean),
                    })
                  }
                  placeholder="Ej: hola, menu, pedir, promociones"
                  className="w-full px-3 py-2 rounded-lg border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-950 text-xs"
                />
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};

export const WhatsAppFlowCanvas: React.FC<WhatsAppFlowCanvasProps> = (props) => {
  return (
    <ReactFlowProvider>
      <FlowCanvasInner {...props} />
    </ReactFlowProvider>
  );
};
