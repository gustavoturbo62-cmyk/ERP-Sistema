import React, { useCallback, useEffect, useMemo } from 'react';
import {
  Background,
  BackgroundVariant,
  Connection,
  Controls,
  Edge,
  Handle,
  MarkerType,
  MiniMap,
  Node,
  OnNodeDrag,
  Position,
  ReactFlow,
  ReactFlowProvider,
  useNodesState,
} from '@xyflow/react';
import '@xyflow/react/dist/style.css';
import { ExternalLink, FileText, Film, Flag, Image as ImageIcon, List as ListIcon, Mic, Plus, Trash2 } from 'lucide-react';
import type { AgentFlow, AgentFlowStep, AgentStepType } from './AgentFlowsModuleView';

export interface StepMetaLike {
  type: AgentStepType;
  badge: string;
  ribbonColor: string;
  iconBg: string;
  iconColor: string;
  icon: React.ComponentType<{ className?: string }>;
}

interface AgentFlowHorizontalCanvasProps {
  flow: AgentFlow;
  stepMeta: Record<AgentStepType, StepMetaLike>;
  selectedStepId: string | null;
  onSelectStep: (stepId: string | null) => void;
  onUpdateFlow: (updater: (f: AgentFlow) => AgentFlow) => void;
  onDeleteStep: (stepId: string) => void;
  onOpenAddStep: () => void;
}

interface StepNodeData extends Record<string, unknown> {
  step: AgentFlowStep;
  meta: StepMetaLike;
  isSelected: boolean;
  onSelect: (id: string) => void;
  onDelete: (id: string) => void;
}

const StartFlagNode: React.FC<{ data: { label: string } }> = () => (
  <div className="relative px-3.5 py-2.5 rounded-2xl bg-emerald-500 text-white shadow-lg shadow-emerald-500/25 ring-4 ring-white dark:ring-zinc-900 flex items-center gap-2 select-none">
    <Flag className="w-4 h-4 fill-current shrink-0" />
    <span className="text-xs font-bold whitespace-nowrap">Inicio</span>
    <Handle
      type="source"
      position={Position.Right}
      id="start"
      className="!w-3 !h-3 !bg-white !border-2 !border-emerald-600"
    />
  </div>
);

const AgentStepCardNode: React.FC<{ data: StepNodeData }> = ({ data }) => {
  const { step, meta, isSelected, onSelect, onDelete } = data;
  const Icon = meta.icon;
  const buttons = Array.isArray(step.buttons) ? step.buttons.filter((b) => b.trim()) : [];
  const listItems = Array.isArray(step.listItems) ? step.listItems.filter((b) => b.trim()) : [];

  return (
    <div
      onClick={(e) => {
        e.stopPropagation();
        onSelect(step.id);
      }}
      className={`relative w-[272px] rounded-2xl bg-white dark:bg-zinc-900 border transition-all text-left shadow-sm hover:shadow-md cursor-pointer ${
        isSelected
          ? 'border-indigo-500 ring-2 ring-indigo-500/25 shadow-lg'
          : 'border-zinc-200/90 dark:border-zinc-800'
      }`}
    >
      {/* Conector de entrada (Izquierda) */}
      <Handle
        type="target"
        position={Position.Left}
        className="!w-3 !h-3 !bg-indigo-500 !border-2 !border-white dark:!border-zinc-900"
      />

      {/* Franja de color izquierda */}
      <div
        className="absolute left-0 top-3 bottom-3 w-1 rounded-r-full"
        style={{ backgroundColor: meta.ribbonColor }}
      />

      <div className="pl-3.5 pr-3 py-2.5 space-y-2">
        {/* Cabecera */}
        <div className="flex items-start justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <span
              className="w-7 h-7 rounded-xl flex items-center justify-center shrink-0"
              style={{ backgroundColor: meta.iconBg, color: meta.iconColor }}
            >
              <Icon className="w-3.5 h-3.5" />
            </span>
            <div className="min-w-0">
              <p className="text-[11px] font-bold text-zinc-950 dark:text-white truncate">
                {step.title || meta.badge}
              </p>
              <span className="inline-block text-[9px] font-semibold text-zinc-400">
                {meta.badge}
              </span>
            </div>
          </div>

          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onDelete(step.id);
            }}
            className="p-1 rounded-lg text-zinc-400 hover:text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-950/40 shrink-0"
            title="Eliminar paso"
          >
            <Trash2 className="w-3.5 h-3.5" />
          </button>
        </div>

        {/* Contenido según tipo */}
        {step.mediaUrl && (step.type === 'cta_url' || step.type === 'buttons' || step.type === 'list' || step.type === 'media') && (
          <div className="flex items-center gap-1.5 px-2 py-1 rounded-lg bg-indigo-500/10 border border-indigo-500/20 text-[10px] font-semibold text-indigo-700 dark:text-indigo-300">
            {step.mediaType === 'video' ? (
              <Film className="w-3 h-3 shrink-0" />
            ) : step.mediaType === 'audio' ? (
              <Mic className="w-3 h-3 shrink-0" />
            ) : step.mediaType === 'document' ? (
              <FileText className="w-3 h-3 shrink-0" />
            ) : (
              <ImageIcon className="w-3 h-3 shrink-0" />
            )}
            <span className="truncate">
              {step.mediaFilename ||
                (step.mediaType === 'video'
                  ? 'Video adjunto'
                  : step.mediaType === 'audio'
                    ? 'Audio adjunto'
                    : step.mediaType === 'document'
                      ? 'Documento adjunto'
                      : 'Imagen adjunta')}
            </span>
          </div>
        )}
        {step.type === 'typing' ? (
          <div className="px-2.5 py-1.5 rounded-xl bg-amber-500/10 text-amber-700 dark:text-amber-300 text-[11px] font-semibold flex items-center justify-between">
            <span>Escribiendo en vivo…</span>
            <span className="tabular-nums font-bold">{step.typingSeconds || 3}s</span>
          </div>
        ) : step.body ? (
          <p className="text-[11px] text-zinc-600 dark:text-zinc-300 line-clamp-2 leading-snug">
            {step.body}
          </p>
        ) : null}

        {/* Conectores individuales por Botón */}
        {step.type === 'buttons' && buttons.length > 0 && (
          <div className="space-y-1 pt-1 border-t border-zinc-100 dark:border-zinc-800">
            {buttons.map((label, idx) => (
              <div
                key={idx}
                className="relative flex items-center justify-between px-2 py-1 rounded-lg bg-zinc-50 dark:bg-zinc-800/80 border border-zinc-200/70 dark:border-zinc-700/70 text-[10px] font-semibold text-zinc-700 dark:text-zinc-200 pr-4"
              >
                <span className="truncate">{label}</span>
                <Handle
                  type="source"
                  position={Position.Right}
                  id={`btn-${idx}`}
                  style={{ top: '50%', right: -6 }}
                  className="!w-2.5 !h-2.5 !bg-amber-500 !border-2 !border-white dark:!border-zinc-900"
                />
              </div>
            ))}
          </div>
        )}

        {/* Conectores individuales por Opción de Lista */}
        {step.type === 'list' && (
          <div className="space-y-1 pt-1 border-t border-zinc-100 dark:border-zinc-800">
            <div className="flex items-center gap-1 text-[10px] font-bold text-indigo-600 dark:text-indigo-400">
              <ListIcon className="w-3 h-3" />
              <span className="truncate">{step.listButtonText || 'Ver opciones'}</span>
            </div>
            {listItems.map((label, idx) => (
              <div
                key={idx}
                className="relative flex items-center justify-between px-2 py-1 rounded-lg bg-zinc-50 dark:bg-zinc-800/80 border border-zinc-200/70 dark:border-zinc-700/70 text-[10px] font-semibold text-zinc-700 dark:text-zinc-200 pr-4"
              >
                <span className="truncate">{label}</span>
                <Handle
                  type="source"
                  position={Position.Right}
                  id={`list-${idx}`}
                  style={{ top: '50%', right: -6 }}
                  className="!w-2.5 !h-2.5 !bg-indigo-500 !border-2 !border-white dark:!border-zinc-900"
                />
              </div>
            ))}
          </div>
        )}

        {/* Conector para CTA URL */}
        {step.type === 'cta_url' && (
          <div className="relative flex items-center justify-between px-2.5 py-1.5 rounded-lg bg-blue-500/10 border border-blue-500/25 text-[10px] font-bold text-blue-700 dark:text-blue-300 pr-4">
            <span className="flex items-center gap-1 truncate">
              <ExternalLink className="w-3 h-3 shrink-0" />
              <span className="truncate">{step.ctaLabel || 'Abrir enlace'}</span>
            </span>
            <Handle
              type="source"
              position={Position.Right}
              id="cta"
              style={{ top: '50%', right: -6 }}
              className="!w-2.5 !h-2.5 !bg-blue-500 !border-2 !border-white dark:!border-zinc-900"
            />
          </div>
        )}

        {/* Conectores de 2 salidas para Condición Si / No */}
        {step.type === 'condition' && (
          <div className="space-y-1.5 pt-0.5">
            <div className="relative flex items-center justify-between px-2.5 py-1.5 rounded-lg bg-emerald-500/10 border border-emerald-500/25 text-[10px] font-bold text-emerald-700 dark:text-emerald-300 pr-4">
              <span>Sí cumple</span>
              <Handle
                type="source"
                position={Position.Right}
                id="cond-true"
                style={{ top: '50%', right: -6 }}
                className="!w-2.5 !h-2.5 !bg-emerald-500 !border-2 !border-white dark:!border-zinc-900"
              />
            </div>
            <div className="relative flex items-center justify-between px-2.5 py-1.5 rounded-lg bg-rose-500/10 border border-rose-500/25 text-[10px] font-bold text-rose-700 dark:text-rose-300 pr-4">
              <span>No cumple</span>
              <Handle
                type="source"
                position={Position.Right}
                id="cond-false"
                style={{ top: '50%', right: -6 }}
                className="!w-2.5 !h-2.5 !bg-rose-500 !border-2 !border-white dark:!border-zinc-900"
              />
            </div>
          </div>
        )}

        {/* Conectores de 2 salidas para Esperar Respuesta / Capturar Dato */}
        {(step.type === 'wait_reply' || step.type === 'wait_input') && (
          <div className="space-y-1.5 pt-0.5">
            <div className="relative flex items-center justify-between px-2.5 py-1.5 rounded-lg bg-teal-500/10 border border-teal-500/25 text-[10px] font-bold text-teal-700 dark:text-teal-300 pr-4">
              <span>Responde {step.waitVariableName ? `→ {{${step.waitVariableName}}}` : ''}</span>
              <Handle
                type="source"
                position={Position.Right}
                id="wait-reply"
                style={{ top: '50%', right: -6 }}
                className="!w-2.5 !h-2.5 !bg-teal-500 !border-2 !border-white dark:!border-zinc-900"
              />
            </div>
            <div className="relative flex items-center justify-between px-2.5 py-1.5 rounded-lg bg-amber-500/10 border border-amber-500/25 text-[10px] font-bold text-amber-700 dark:text-amber-300 pr-4">
              <span>Si vence ({step.waitTimeoutMinutes ?? 15} min)</span>
              <Handle
                type="source"
                position={Position.Right}
                id="wait-timeout"
                style={{ top: '50%', right: -6 }}
                className="!w-2.5 !h-2.5 !bg-amber-500 !border-2 !border-white dark:!border-zinc-900"
              />
            </div>
          </div>
        )}

        {/* Resumen visual para Asignar Asesor / Round Robin */}
        {step.type === 'assign_agent' && (
          <div className="px-2.5 py-1.5 rounded-lg bg-sky-500/10 border border-sky-500/25 text-[10px] font-bold text-sky-700 dark:text-sky-300">
            {step.assignMode === 'specific'
              ? `Asignar: ${step.assignAgentName || 'Asesor específico'}`
              : 'Distribución automática (Round Robin)'}
          </div>
        )}
      </div>

      {/* Conector de salida general (Derecha) */}
      {step.type !== 'buttons' &&
        step.type !== 'list' &&
        step.type !== 'cta_url' &&
        step.type !== 'condition' &&
        step.type !== 'wait_reply' &&
        step.type !== 'wait_input' && (
          <Handle
            type="source"
            position={Position.Right}
            id="default"
            className="!w-3 !h-3 !bg-emerald-500 !border-2 !border-white dark:!border-zinc-900"
          />
        )}
    </div>
  );
};

const NODE_TYPES = {
  startFlag: StartFlagNode,
  agentStep: AgentStepCardNode,
};

const CanvasInner: React.FC<AgentFlowHorizontalCanvasProps> = ({
  flow,
  stepMeta,
  selectedStepId,
  onSelectStep,
  onUpdateFlow,
  onDeleteStep,
  onOpenAddStep,
}) => {
  const initialNodes = useMemo<Node[]>(() => {
    const startNode: Node = {
      id: '__start__',
      type: 'startFlag',
      position: flow.startPosition || { x: 40, y: 180 },
      data: { label: 'Inicio' },
      draggable: true,
    };

    const stepNodes: Node[] = flow.steps.map((step, idx) => ({
      id: step.id,
      type: 'agentStep',
      position: step.position || { x: 240 + idx * 330, y: 140 },
      data: {
        step,
        meta: stepMeta[step.type] || stepMeta.text,
        isSelected: selectedStepId === step.id,
        onSelect: onSelectStep,
        onDelete: onDeleteStep,
      },
      draggable: true,
    }));

    return [startNode, ...stepNodes];
  }, [flow.steps, flow.startPosition, stepMeta, selectedStepId, onSelectStep, onDeleteStep]);

  const [nodes, setNodes, onNodesChange] = useNodesState<Node>(initialNodes);

  useEffect(() => {
    setNodes(initialNodes);
  }, [initialNodes, setNodes]);

  const edges = useMemo<Edge[]>(() => {
    const list: Edge[] = [];
    const stepIds = new Set(flow.steps.map((s) => s.id));
    const startTarget =
      flow.startNextStepId && stepIds.has(flow.startNextStepId)
        ? flow.startNextStepId
        : flow.steps[0]?.id;

    if (startTarget) {
      list.push({
        id: `e-start-${startTarget}`,
        source: '__start__',
        sourceHandle: 'start',
        target: startTarget,
        animated: true,
        style: { stroke: '#10B981', strokeWidth: 2 },
        markerEnd: { type: MarkerType.ArrowClosed, color: '#10B981' },
      });
    }

    flow.steps.forEach((step, idx) => {
      if (step.type === 'buttons') {
        const btns = Array.isArray(step.buttons) ? step.buttons : [];
        btns.forEach((_, bIdx) => {
          const targetId = step.buttonTargets?.[String(bIdx)];
          if (targetId && stepIds.has(targetId)) {
            list.push({
              id: `e-${step.id}-btn-${bIdx}-${targetId}`,
              source: step.id,
              sourceHandle: `btn-${bIdx}`,
              target: targetId,
              animated: true,
              style: { stroke: '#F59E0B', strokeWidth: 2 },
              markerEnd: { type: MarkerType.ArrowClosed, color: '#F59E0B' },
            });
          }
        });
      } else if (step.type === 'list') {
        const items = Array.isArray(step.listItems) ? step.listItems : [];
        items.forEach((_, lIdx) => {
          const targetId = step.listTargets?.[String(lIdx)];
          if (targetId && stepIds.has(targetId)) {
            list.push({
              id: `e-${step.id}-list-${lIdx}-${targetId}`,
              source: step.id,
              sourceHandle: `list-${lIdx}`,
              target: targetId,
              animated: true,
              style: { stroke: '#6366F1', strokeWidth: 2 },
              markerEnd: { type: MarkerType.ArrowClosed, color: '#6366F1' },
            });
          }
        });
      } else if (step.type === 'cta_url') {
        if (step.ctaNextStepId && stepIds.has(step.ctaNextStepId)) {
          list.push({
            id: `e-${step.id}-cta-${step.ctaNextStepId}`,
            source: step.id,
            sourceHandle: 'cta',
            target: step.ctaNextStepId,
            animated: true,
            style: { stroke: '#2563EB', strokeWidth: 2 },
            markerEnd: { type: MarkerType.ArrowClosed, color: '#2563EB' },
          });
        }
      } else if (step.type === 'condition') {
        if (step.conditionTrueStepId && stepIds.has(step.conditionTrueStepId)) {
          list.push({
            id: `e-${step.id}-cond-true-${step.conditionTrueStepId}`,
            source: step.id,
            sourceHandle: 'cond-true',
            target: step.conditionTrueStepId,
            animated: true,
            style: { stroke: '#10B981', strokeWidth: 2 },
            markerEnd: { type: MarkerType.ArrowClosed, color: '#10B981' },
          });
        }
        if (step.conditionFalseStepId && stepIds.has(step.conditionFalseStepId)) {
          list.push({
            id: `e-${step.id}-cond-false-${step.conditionFalseStepId}`,
            source: step.id,
            sourceHandle: 'cond-false',
            target: step.conditionFalseStepId,
            animated: true,
            style: { stroke: '#F43F5E', strokeWidth: 2 },
            markerEnd: { type: MarkerType.ArrowClosed, color: '#F43F5E' },
          });
        }
      } else if (step.type === 'wait_reply' || step.type === 'wait_input') {
        if (step.onReplyNextStepId && stepIds.has(step.onReplyNextStepId)) {
          list.push({
            id: `e-${step.id}-wait-reply-${step.onReplyNextStepId}`,
            source: step.id,
            sourceHandle: 'wait-reply',
            target: step.onReplyNextStepId,
            animated: true,
            style: { stroke: '#14B8A6', strokeWidth: 2 },
            markerEnd: { type: MarkerType.ArrowClosed, color: '#14B8A6' },
          });
        }
        if (step.onTimeoutNextStepId && stepIds.has(step.onTimeoutNextStepId)) {
          list.push({
            id: `e-${step.id}-wait-timeout-${step.onTimeoutNextStepId}`,
            source: step.id,
            sourceHandle: 'wait-timeout',
            target: step.onTimeoutNextStepId,
            animated: true,
            style: { stroke: '#F59E0B', strokeWidth: 2 },
            markerEnd: { type: MarkerType.ArrowClosed, color: '#F59E0B' },
          });
        }
      } else {
        const nextId =
          step.nextStepId && stepIds.has(step.nextStepId)
            ? step.nextStepId
            : flow.steps[idx + 1]?.id;
        if (nextId && nextId !== step.id) {
          list.push({
            id: `e-${step.id}-default-${nextId}`,
            source: step.id,
            sourceHandle: 'default',
            target: nextId,
            animated: true,
            style: { stroke: '#6366F1', strokeWidth: 2 },
            markerEnd: { type: MarkerType.ArrowClosed, color: '#6366F1' },
          });
        }
      }
    });

    return list;
  }, [flow.steps, flow.startNextStepId]);

  const handleNodeDragStop: OnNodeDrag<Node> = useCallback(
    (_event, draggedNode) => {
      onUpdateFlow((f) => {
        if (draggedNode.id === '__start__') {
          return { ...f, startPosition: draggedNode.position };
        }
        return {
          ...f,
          steps: f.steps.map((s) =>
            s.id === draggedNode.id ? { ...s, position: draggedNode.position } : s
          ),
        };
      });
    },
    [onUpdateFlow]
  );

  const handleConnect = useCallback(
    (conn: Connection) => {
      if (!conn.source || !conn.target || conn.source === conn.target) return;
      const handle = conn.sourceHandle || 'default';
      onUpdateFlow((f) => {
        if (conn.source === '__start__') {
          return { ...f, startNextStepId: conn.target! };
        }
        return {
          ...f,
          steps: f.steps.map((s) => {
            if (s.id !== conn.source) return s;
            if (handle.startsWith('btn-')) {
              const idxKey = handle.slice(4);
              return {
                ...s,
                buttonTargets: { ...(s.buttonTargets || {}), [idxKey]: conn.target! },
              };
            }
            if (handle.startsWith('list-')) {
              const idxKey = handle.slice(5);
              return {
                ...s,
                listTargets: { ...(s.listTargets || {}), [idxKey]: conn.target! },
              };
            }
            if (handle === 'cta') {
              return { ...s, ctaNextStepId: conn.target! };
            }
            if (handle === 'cond-true') {
              return { ...s, conditionTrueStepId: conn.target! };
            }
            if (handle === 'cond-false') {
              return { ...s, conditionFalseStepId: conn.target! };
            }
            if (handle === 'wait-reply') {
              return { ...s, onReplyNextStepId: conn.target! };
            }
            if (handle === 'wait-timeout') {
              return { ...s, onTimeoutNextStepId: conn.target! };
            }
            return { ...s, nextStepId: conn.target! };
          }),
        };
      });
    },
    [onUpdateFlow]
  );

  const handleEdgesDelete = useCallback(
    (deleted: Edge[]) => {
      if (!deleted.length) return;
      onUpdateFlow((f) => {
        let nextFlow = { ...f };
        for (const edge of deleted) {
          if (edge.source === '__start__') {
            nextFlow.startNextStepId = undefined;
            continue;
          }
          nextFlow = {
            ...nextFlow,
            steps: nextFlow.steps.map((s) => {
              if (s.id !== edge.source) return s;
              const handle = edge.sourceHandle || 'default';
              if (handle.startsWith('btn-')) {
                const copy = { ...(s.buttonTargets || {}) };
                delete copy[handle.slice(4)];
                return { ...s, buttonTargets: copy };
              }
              if (handle.startsWith('list-')) {
                const copy = { ...(s.listTargets || {}) };
                delete copy[handle.slice(5)];
                return { ...s, listTargets: copy };
              }
              if (handle === 'cta') {
                return { ...s, ctaNextStepId: undefined };
              }
              return { ...s, nextStepId: '' };
            }),
          };
        }
        return nextFlow;
      });
    },
    [onUpdateFlow]
  );

  return (
    <div className="relative flex-1 h-full min-h-[420px] bg-zinc-50 dark:bg-zinc-950">
      <ReactFlow
        nodes={nodes}
        edges={edges}
        nodeTypes={NODE_TYPES}
        onNodesChange={onNodesChange}
        onNodeDragStop={handleNodeDragStop}
        onConnect={handleConnect}
        onEdgesDelete={handleEdgesDelete}
        onPaneClick={() => onSelectStep(null)}
        fitView
        fitViewOptions={{ padding: 0.25 }}
        deleteKeyCode={['Backspace', 'Delete']}
        proOptions={{ hideAttribution: true }}
      >
        <Background variant={BackgroundVariant.Dots} gap={20} size={1.2} color="#94a3b8" />
        <Controls position="bottom-left" />
        <MiniMap
          position="bottom-right"
          pannable
          zoomable
          className="!rounded-xl !border !border-zinc-200 dark:!border-zinc-800 !bg-white/90 dark:!bg-zinc-900/90"
        />
      </ReactFlow>

      {/* Botón flotante para agregar un paso en el lienzo */}
      <button
        type="button"
        onClick={onOpenAddStep}
        className="absolute top-3 right-3 z-20 inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold text-white bg-indigo-600 hover:bg-indigo-700 shadow-lg shadow-indigo-600/25 active:scale-95 transition-all"
      >
        <Plus className="w-4 h-4" />
        <span>Agregar paso</span>
      </button>
    </div>
  );
};

export const AgentFlowHorizontalCanvas: React.FC<AgentFlowHorizontalCanvasProps> = (props) => (
  <ReactFlowProvider>
    <CanvasInner {...props} />
  </ReactFlowProvider>
);
