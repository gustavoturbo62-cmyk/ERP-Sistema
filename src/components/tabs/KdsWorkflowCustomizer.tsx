import React, { useMemo } from 'react';
import {
  KdsColumnColor,
  KdsColumnConfig,
  KdsOrderStatusFilter,
  KdsOrderTypeFilter,
  OperationsWorkflowConfig,
} from '../../types/settings';
import {
  ALL_KDS_ORDER_TYPES,
  KDS_BOARD_LAYOUT_PRESETS,
  resolveKdsColumns,
} from '../../utils/businessVerticals';
import {
  AlertTriangle,
  Bike,
  CheckCircle2,
  ChefHat,
  ChevronLeft,
  ChevronRight,
  Clock,
  Columns3,
  Flame,
  LayoutGrid,
  Plus,
  ShoppingBag,
  SlidersHorizontal,
  Timer,
  Trash2,
  Truck,
  UtensilsCrossed,
} from 'lucide-react';

interface KdsWorkflowCustomizerProps {
  workflow: OperationsWorkflowConfig;
  primaryColor: string;
  onUpdateWorkflow: (patch: Partial<OperationsWorkflowConfig>) => void;
  onPresetApplied?: (presetName: string) => void;
}

const COLUMN_COLOR_OPTIONS: {
  id: KdsColumnColor;
  label: string;
  dot: string;
  headerBg: string;
  border: string;
  badge: string;
}[] = [
  {
    id: 'zinc',
    label: 'Gris',
    dot: 'bg-zinc-500',
    headerBg: 'bg-zinc-100 dark:bg-zinc-800/80',
    border: 'border-zinc-200 dark:border-zinc-700',
    badge: 'bg-zinc-200 text-zinc-800 dark:bg-zinc-700 dark:text-zinc-200',
  },
  {
    id: 'amber',
    label: 'Ámbar',
    dot: 'bg-amber-500',
    headerBg: 'bg-amber-50 dark:bg-amber-950/30',
    border: 'border-amber-300 dark:border-amber-500/40',
    badge: 'bg-amber-500/20 text-amber-800 dark:text-amber-300',
  },
  {
    id: 'orange',
    label: 'Naranja',
    dot: 'bg-orange-500',
    headerBg: 'bg-orange-50 dark:bg-orange-950/30',
    border: 'border-orange-300 dark:border-orange-500/40',
    badge: 'bg-orange-500/20 text-orange-800 dark:text-orange-300',
  },
  {
    id: 'emerald',
    label: 'Verde',
    dot: 'bg-emerald-500',
    headerBg: 'bg-emerald-50 dark:bg-emerald-950/30',
    border: 'border-emerald-300 dark:border-emerald-500/40',
    badge: 'bg-emerald-500/20 text-emerald-800 dark:text-emerald-300',
  },
  {
    id: 'blue',
    label: 'Azul',
    dot: 'bg-blue-500',
    headerBg: 'bg-blue-50 dark:bg-blue-950/30',
    border: 'border-blue-300 dark:border-blue-500/40',
    badge: 'bg-blue-500/20 text-blue-800 dark:text-blue-300',
  },
  {
    id: 'purple',
    label: 'Morado',
    dot: 'bg-purple-500',
    headerBg: 'bg-purple-50 dark:bg-purple-950/30',
    border: 'border-purple-300 dark:border-purple-500/40',
    badge: 'bg-purple-500/20 text-purple-800 dark:text-purple-300',
  },
  {
    id: 'teal',
    label: 'Turquesa',
    dot: 'bg-teal-500',
    headerBg: 'bg-teal-50 dark:bg-teal-950/30',
    border: 'border-teal-300 dark:border-teal-500/40',
    badge: 'bg-teal-500/20 text-teal-800 dark:text-teal-300',
  },
  {
    id: 'rose',
    label: 'Rojo',
    dot: 'bg-rose-500',
    headerBg: 'bg-rose-50 dark:bg-rose-950/30',
    border: 'border-rose-300 dark:border-rose-500/40',
    badge: 'bg-rose-500/20 text-rose-800 dark:text-rose-300',
  },
];

const ORDER_TYPE_OPTIONS: {
  id: KdsOrderTypeFilter;
  label: string;
  shortLabel: string;
  icon: React.ComponentType<{ className?: string }>;
  activeClass: string;
}[] = [
  {
    id: 'mesa',
    label: 'Mesa / Salón',
    shortLabel: 'Mesa',
    icon: UtensilsCrossed,
    activeClass:
      'bg-blue-500/15 text-blue-800 dark:text-blue-300 border-blue-400/60 dark:border-blue-500/50',
  },
  {
    id: 'llevar',
    label: 'Para Llevar',
    shortLabel: 'Llevar',
    icon: ShoppingBag,
    activeClass:
      'bg-teal-500/15 text-teal-800 dark:text-teal-300 border-teal-400/60 dark:border-teal-500/50',
  },
  {
    id: 'delivery',
    label: 'Delivery',
    shortLabel: 'Delivery',
    icon: Bike,
    activeClass:
      'bg-purple-500/15 text-purple-800 dark:text-purple-300 border-purple-400/60 dark:border-purple-500/50',
  },
];

const DEFAULT_NEW_COLUMN_COLORS: KdsColumnColor[] = ['zinc', 'amber', 'emerald', 'blue', 'purple'];

export const KdsWorkflowCustomizer: React.FC<KdsWorkflowCustomizerProps> = ({
  workflow,
  primaryColor,
  onUpdateWorkflow,
  onPresetApplied,
}) => {
  const columns = useMemo(() => resolveKdsColumns(workflow), [workflow]);

  const statusOptions = useMemo<
    {
      id: KdsOrderStatusFilter;
      label: string;
      icon: React.ComponentType<{ className?: string }>;
      activeClass: string;
    }[]
  >(
    () => [
      {
        id: 'recibido',
        label: 'Recibido',
        icon: Clock,
        activeClass:
          'bg-zinc-900 text-white dark:bg-white dark:text-zinc-950 border-zinc-900 dark:border-white',
      },
      {
        id: 'en_cocina',
        label: workflow.stage1.shortLabel || 'En Cocina',
        icon: ChefHat,
        activeClass:
          'bg-orange-500/20 text-orange-900 dark:text-orange-300 border-orange-400/70',
      },
      {
        id: 'en_horno',
        label: workflow.stage2.shortLabel || 'En Horno',
        icon: Flame,
        activeClass:
          'bg-amber-500/20 text-amber-900 dark:text-amber-300 border-amber-400/70',
      },
      {
        id: 'listo',
        label: 'Listo',
        icon: CheckCircle2,
        activeClass:
          'bg-emerald-500/20 text-emerald-900 dark:text-emerald-300 border-emerald-400/70',
      },
      {
        id: 'en_ruta',
        label: 'En Ruta',
        icon: Truck,
        activeClass:
          'bg-indigo-500/20 text-indigo-900 dark:text-indigo-300 border-indigo-400/70',
      },
    ],
    [workflow.stage1.shortLabel, workflow.stage2.shortLabel]
  );

  const commitColumns = (nextCols: KdsColumnConfig[]) => {
    // Sincronizar también títulos clásicos para compatibilidad
    onUpdateWorkflow({
      kdsColumns: nextCols,
      column1Title: nextCols[0]?.title || workflow.column1Title,
      column2Title: nextCols[1]?.title || workflow.column2Title,
      column3Title: nextCols[2]?.title || workflow.column3Title,
    });
  };

  const handleSetColumnCount = (targetCount: number) => {
    const clamped = Math.max(1, Math.min(5, targetCount));
    if (clamped === columns.length) return;
    if (clamped < columns.length) {
      commitColumns(columns.slice(0, clamped));
      return;
    }
    const nextCols = [...columns];
    while (nextCols.length < clamped) {
      const idx = nextCols.length + 1;
      nextCols.push({
        id: `kds-col-${Date.now()}-${idx}`,
        title: `${idx}. Nueva Columna`,
        emptyText: 'No hay pedidos en esta columna',
        color: DEFAULT_NEW_COLUMN_COLORS[(idx - 1) % DEFAULT_NEW_COLUMN_COLORS.length],
        statuses: ['recibido'],
        orderTypes: [...ALL_KDS_ORDER_TYPES],
      });
    }
    commitColumns(nextCols);
  };

  const handleUpdateColumn = (colId: string, patch: Partial<KdsColumnConfig>) => {
    commitColumns(columns.map((c) => (c.id === colId ? { ...c, ...patch } : c)));
  };

  const handleToggleStatus = (col: KdsColumnConfig, status: KdsOrderStatusFilter) => {
    const exists = col.statuses.includes(status);
    const nextStatuses = exists
      ? col.statuses.filter((s) => s !== status)
      : [...col.statuses, status];
    handleUpdateColumn(col.id, { statuses: nextStatuses });
  };

  const handleToggleOrderType = (col: KdsColumnConfig, type: KdsOrderTypeFilter) => {
    const exists = col.orderTypes.includes(type);
    const nextTypes = exists
      ? col.orderTypes.filter((t) => t !== type)
      : [...col.orderTypes, type];
    handleUpdateColumn(col.id, { orderTypes: nextTypes });
  };

  const handleMoveColumn = (index: number, direction: -1 | 1) => {
    const target = index + direction;
    if (target < 0 || target >= columns.length) return;
    const next = [...columns];
    const [moved] = next.splice(index, 1);
    next.splice(target, 0, moved);
    commitColumns(next);
  };

  const handleDeleteColumn = (colId: string) => {
    if (columns.length <= 1) return;
    commitColumns(columns.filter((c) => c.id !== colId));
  };

  // Diagnóstico didáctico: verificar si algún estado principal o modalidad quedó sin columna
  const coverageWarnings = useMemo(() => {
    const warnings: string[] = [];
    const requiredStatuses: { id: KdsOrderStatusFilter; label: string }[] = [
      { id: 'recibido', label: 'Recibido' },
      ...(workflow.stage1.enabled && workflow.stage1.actionLabel.trim().length > 0
        ? [{ id: 'en_cocina' as KdsOrderStatusFilter, label: workflow.stage1.shortLabel || 'En Cocina' }]
        : []),
      ...(workflow.stage2.enabled && workflow.stage2.actionLabel.trim().length > 0
        ? [{ id: 'en_horno' as KdsOrderStatusFilter, label: workflow.stage2.shortLabel || 'En Horno' }]
        : []),
      { id: 'listo', label: 'Listo' },
    ];

    const missingStatuses = requiredStatuses.filter(
      (req) => !columns.some((c) => c.statuses.includes(req.id) && c.orderTypes.length > 0)
    );
    if (missingStatuses.length > 0) {
      warnings.push(
        `Estados sin columna asignada: ${missingStatuses.map((s) => s.label).join(', ')}.`
      );
    }

    const missingTypes = ORDER_TYPE_OPTIONS.filter(
      (t) => !columns.some((c) => c.orderTypes.includes(t.id) && c.statuses.length > 0)
    );
    if (missingTypes.length > 0) {
      warnings.push(
        `Modalidades sin columna asignada: ${missingTypes.map((t) => t.label).join(', ')}.`
      );
    }

    return warnings;
  }, [
    columns,
    workflow.stage1.enabled,
    workflow.stage1.actionLabel,
    workflow.stage1.shortLabel,
    workflow.stage2.enabled,
    workflow.stage2.actionLabel,
    workflow.stage2.shortLabel,
  ]);

  const describeColumnRule = (col: KdsColumnConfig) => {
    if (col.statuses.length === 0) {
      return 'Sin estados seleccionados — esta columna no mostrará pedidos.';
    }
    if (col.orderTypes.length === 0) {
      return 'Sin tipo de pedido seleccionado — activa al menos Mesa, Llevar o Delivery.';
    }
    const typeText =
      col.orderTypes.length === 3
        ? 'todos los canales (Mesa, Llevar y Delivery)'
        : col.orderTypes
            .map((t) => ORDER_TYPE_OPTIONS.find((o) => o.id === t)?.shortLabel || t)
            .join(' + ');
    const statusText = col.statuses
      .map((s) => statusOptions.find((o) => o.id === s)?.label || s)
      .join(', ');
    return `Muestra pedidos de ${typeText} en estado: ${statusText}.`;
  };

  const getColorMeta = (color: KdsColumnColor) =>
    COLUMN_COLOR_OPTIONS.find((c) => c.id === color) || COLUMN_COLOR_OPTIONS[0];

  const previewGridCols =
    columns.length === 1
      ? 'grid-cols-1'
      : columns.length === 2
      ? 'grid-cols-1 md:grid-cols-2'
      : columns.length === 3
      ? 'grid-cols-1 md:grid-cols-3'
      : 'grid-cols-1 md:grid-cols-2 xl:grid-cols-4';

  const safeWarning = Math.max(1, workflow.warningMinutes || 12);
  const safeLate = Math.max(safeWarning + 1, workflow.lateMinutes || 20);
  const maxBar = Math.max(safeLate + 10, 30);
  const greenPct = Math.min(70, Math.max(15, Math.round((safeWarning / maxBar) * 100)));
  const yellowPct = Math.min(
    75 - greenPct,
    Math.max(15, Math.round(((safeLate - safeWarning) / maxBar) * 100))
  );
  const redPct = Math.max(15, 100 - greenPct - yellowPct);

  return (
    <div className="saas-subcard p-4 sm:p-5 space-y-6">
      {/* Cabecera Principal */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 pb-4 border-b border-zinc-200 dark:border-zinc-800">
        <div>
          <div className="flex items-center gap-2 text-sm font-bold text-zinc-900 dark:text-white">
            <SlidersHorizontal className="h-4 w-4" style={{ color: primaryColor }} />
            Diseñador Didáctico del Tablero KDS (Columnas, Reglas, Botones y Alertas)
          </div>
          <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-1">
            Elige cuántas columnas verán tus cocineros y decide en cada columna qué tipo de pedido (Mesa, Para Llevar, Delivery) y qué estados aparecerán.
          </p>
        </div>

        {/* Selector rápido de número de columnas */}
        <div className="flex items-center gap-2 shrink-0">
          <span className="text-[11px] font-bold uppercase tracking-wider text-zinc-500 dark:text-zinc-400 flex items-center gap-1">
            <Columns3 className="w-3.5 h-3.5" />
            Columnas:
          </span>
          <div className="inline-flex items-center p-1 rounded-xl bg-zinc-100 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800">
            {[2, 3, 4, 5].map((count) => {
              const active = columns.length === count;
              return (
                <button
                  key={count}
                  type="button"
                  onClick={() => handleSetColumnCount(count)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-black transition-all ${
                    active
                      ? 'bg-zinc-900 text-white dark:bg-white dark:text-zinc-950 shadow-sm'
                      : 'text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-white'
                  }`}
                >
                  {count}
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* Paso 1: Plantillas rápidas de tablero */}
      <div className="space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <span className="text-[11px] font-bold uppercase tracking-wider text-zinc-600 dark:text-zinc-300 flex items-center gap-1.5">
            <LayoutGrid className="w-3.5 h-3.5 text-amber-500" />
            1. Plantillas rápidas de organización (1 clic)
          </span>
          {columns.length < 5 && (
            <button
              type="button"
              onClick={() => handleSetColumnCount(columns.length + 1)}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-bold bg-zinc-100 dark:bg-zinc-800 hover:bg-zinc-200 dark:hover:bg-zinc-700 text-zinc-800 dark:text-zinc-200 transition-colors"
            >
              <Plus className="w-3.5 h-3.5" />
              Añadir columna
            </button>
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-2.5">
          {KDS_BOARD_LAYOUT_PRESETS.map((preset) => (
            <button
              key={preset.id}
              type="button"
              onClick={() => {
                const built = preset.build(workflow);
                commitColumns(built);
                onPresetApplied?.(preset.name);
              }}
              className="text-left p-3 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50/70 dark:bg-zinc-900/50 hover:border-amber-500/60 hover:bg-amber-500/5 transition-all group"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-bold text-zinc-900 dark:text-white group-hover:text-amber-600 dark:group-hover:text-amber-400">
                  {preset.name}
                </span>
                <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-zinc-200/80 dark:bg-zinc-800 text-zinc-700 dark:text-zinc-300">
                  {preset.badge}
                </span>
              </div>
              <p className="text-[11px] text-zinc-500 dark:text-zinc-400 mt-1 leading-snug">
                {preset.description}
              </p>
            </button>
          ))}
        </div>
      </div>

      {/* Paso 2: Constructor visual columna por columna */}
      <div className="space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1">
          <span className="text-[11px] font-bold uppercase tracking-wider text-zinc-600 dark:text-zinc-300 flex items-center gap-1.5">
            <Columns3 className="w-3.5 h-3.5 text-amber-500" />
            2. Configura cada columna de tu tablero ({columns.length}{' '}
            {columns.length === 1 ? 'columna' : 'columnas'})
          </span>
          <span className="text-[11px] text-zinc-500 dark:text-zinc-400">
            Marca los chips de modalidad y estado que deben entrar en cada columna
          </span>
        </div>

        {/* Diagnóstico de cobertura */}
        {coverageWarnings.length > 0 && (
          <div className="flex items-start gap-2.5 p-3 rounded-xl bg-amber-500/10 border border-amber-500/30 text-xs text-amber-800 dark:text-amber-300">
            <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-amber-500" />
            <div className="space-y-0.5">
              <div className="font-bold">Revisa la cobertura de tu tablero:</div>
              {coverageWarnings.map((w, i) => (
                <div key={i}>{w} Actívalos en alguna columna para que ningún pedido quede oculto.</div>
              ))}
            </div>
          </div>
        )}

        {/* Mini-tablero interactivo */}
        <div className={`grid ${previewGridCols} gap-3`}>
          {columns.map((col, idx) => {
            const colorMeta = getColorMeta(col.color);
            const hasWarning = col.statuses.length === 0 || col.orderTypes.length === 0;
            const allTypesSelected = col.orderTypes.length === ALL_KDS_ORDER_TYPES.length;

            return (
              <div
                key={col.id}
                className={`rounded-2xl border bg-white dark:bg-zinc-950/60 overflow-hidden flex flex-col justify-between transition-all ${
                  hasWarning ? 'border-amber-400 ring-1 ring-amber-400/30' : colorMeta.border
                }`}
              >
                <div>
                  {/* Cabecera coloreada de la columna */}
                  <div className={`p-3 border-b ${colorMeta.border} ${colorMeta.headerBg} space-y-2`}>
                    <div className="flex items-center justify-between gap-1.5">
                      <span
                        className={`px-2 py-0.5 rounded-full text-[10px] font-black uppercase tracking-wider ${colorMeta.badge}`}
                      >
                        Columna {idx + 1}
                      </span>

                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          disabled={idx === 0}
                          onClick={() => handleMoveColumn(idx, -1)}
                          title="Mover a la izquierda"
                          className="p-1 rounded-md text-zinc-500 hover:text-zinc-900 dark:hover:text-white hover:bg-black/5 dark:hover:bg-white/10 disabled:opacity-30 transition-colors"
                        >
                          <ChevronLeft className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          disabled={idx === columns.length - 1}
                          onClick={() => handleMoveColumn(idx, 1)}
                          title="Mover a la derecha"
                          className="p-1 rounded-md text-zinc-500 hover:text-zinc-900 dark:hover:text-white hover:bg-black/5 dark:hover:bg-white/10 disabled:opacity-30 transition-colors"
                        >
                          <ChevronRight className="w-3.5 h-3.5" />
                        </button>
                        {columns.length > 1 && (
                          <button
                            type="button"
                            onClick={() => handleDeleteColumn(col.id)}
                            title="Eliminar columna"
                            className="p-1 rounded-md text-zinc-400 hover:text-red-600 hover:bg-red-500/10 transition-colors"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </div>

                    {/* Título editable */}
                    <input
                      type="text"
                      value={col.title}
                      onChange={(e) => handleUpdateColumn(col.id, { title: e.target.value })}
                      placeholder={`Ej. ${idx + 1}. Por Preparar`}
                      className="w-full px-2.5 py-1.5 rounded-lg bg-white/90 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-700 text-xs font-bold text-zinc-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-amber-500/50"
                    />

                    {/* Selector de color */}
                    <div className="flex items-center gap-1.5 pt-0.5">
                      {COLUMN_COLOR_OPTIONS.map((opt) => (
                        <button
                          key={opt.id}
                          type="button"
                          title={`Color ${opt.label}`}
                          onClick={() => handleUpdateColumn(col.id, { color: opt.id })}
                          className={`w-4 h-4 rounded-full ${opt.dot} transition-transform ${
                            col.color === opt.id
                              ? 'ring-2 ring-offset-1 ring-zinc-900 dark:ring-white dark:ring-offset-zinc-900 scale-110'
                              : 'opacity-55 hover:opacity-100'
                          }`}
                        />
                      ))}
                    </div>
                  </div>

                  {/* Cuerpo de reglas de la columna */}
                  <div className="p-3 space-y-3.5">
                    {/* Tipo de pedido (Modalidad) */}
                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[10px] font-bold uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
                          Tipo de Pedido
                        </span>
                        <button
                          type="button"
                          onClick={() =>
                            handleUpdateColumn(col.id, {
                              orderTypes: [...ALL_KDS_ORDER_TYPES],
                            })
                          }
                          className={`text-[10px] font-bold transition-colors ${
                            allTypesSelected
                              ? 'text-emerald-600 dark:text-emerald-400'
                              : 'text-amber-600 dark:text-amber-400 hover:underline'
                          }`}
                        >
                          {allTypesSelected ? 'Todos activos' : 'Marcar todos'}
                        </button>
                      </div>

                      <div className="flex flex-wrap gap-1.5">
                        {ORDER_TYPE_OPTIONS.map((typeOpt) => {
                          const active = col.orderTypes.includes(typeOpt.id);
                          const Icon = typeOpt.icon;
                          return (
                            <button
                              key={typeOpt.id}
                              type="button"
                              onClick={() => handleToggleOrderType(col, typeOpt.id)}
                              className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-bold border transition-all ${
                                active
                                  ? typeOpt.activeClass
                                  : 'bg-zinc-50 dark:bg-zinc-900 text-zinc-400 dark:text-zinc-500 border-zinc-200 dark:border-zinc-800 hover:text-zinc-700 dark:hover:text-zinc-300'
                              }`}
                            >
                              <Icon className="w-3 h-3 shrink-0" />
                              <span>{typeOpt.shortLabel}</span>
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    {/* Estados de pedido */}
                    <div className="space-y-1.5">
                      <span className="block text-[10px] font-bold uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
                        Estados que muestra
                      </span>
                      <div className="flex flex-wrap gap-1.5">
                        {statusOptions.map((stOpt) => {
                          const active = col.statuses.includes(stOpt.id);
                          const Icon = stOpt.icon;
                          return (
                            <button
                              key={stOpt.id}
                              type="button"
                              onClick={() => handleToggleStatus(col, stOpt.id)}
                              className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-bold border transition-all ${
                                active
                                  ? stOpt.activeClass
                                  : 'bg-zinc-50 dark:bg-zinc-900 text-zinc-400 dark:text-zinc-500 border-zinc-200 dark:border-zinc-800 hover:text-zinc-700 dark:hover:text-zinc-300'
                              }`}
                            >
                              <Icon className="w-3 h-3 shrink-0" />
                              <span>{stOpt.label}</span>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  </div>
                </div>

                {/* Resumen didáctico en lenguaje natural */}
                <div
                  className={`px-3 py-2 border-t text-[11px] leading-snug ${
                    hasWarning
                      ? 'bg-amber-500/10 border-amber-400/40 text-amber-800 dark:text-amber-300 font-semibold'
                      : 'bg-zinc-50/80 dark:bg-zinc-900/60 border-zinc-200/70 dark:border-zinc-800 text-zinc-600 dark:text-zinc-400'
                  }`}
                >
                  {describeColumnRule(col)}
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Paso 3: Botones de acción y Semáforo de Tiempos */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-4 pt-4 border-t border-zinc-200 dark:border-zinc-800">
        {/* 3A: Etapas y textos de botones */}
        <div className="xl:col-span-8 space-y-3">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <span className="text-[11px] font-bold uppercase tracking-wider text-zinc-600 dark:text-zinc-300 flex items-center gap-1.5">
              <ChefHat className="w-3.5 h-3.5 text-amber-500" />
              3. Textos de Botones y Etapas
            </span>
            <div className="flex flex-wrap items-center gap-4">
              <label className="inline-flex items-center gap-2 text-xs font-medium text-zinc-700 dark:text-zinc-300 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={workflow.stage1.enabled}
                  onChange={(e) =>
                    onUpdateWorkflow({
                      stage1: { ...workflow.stage1, enabled: e.target.checked },
                    })
                  }
                  className="rounded border-zinc-400 text-amber-500 focus:ring-amber-500"
                />
                <span>Usar Botón Etapa 1</span>
              </label>
              <label className="inline-flex items-center gap-2 text-xs font-medium text-zinc-700 dark:text-zinc-300 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={workflow.stage2.enabled}
                  onChange={(e) =>
                    onUpdateWorkflow({
                      stage2: { ...workflow.stage2, enabled: e.target.checked },
                    })
                  }
                  className="rounded border-zinc-400 text-amber-500 focus:ring-amber-500"
                />
                <span>Usar Etapa 2 (Horno / Empaque)</span>
              </label>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            <div>
              <label className="block text-[10px] font-bold uppercase tracking-wider text-zinc-500 dark:text-zinc-400 mb-1">
                Nombre del Módulo (Menú)
              </label>
              <input
                type="text"
                value={workflow.moduleLabel}
                onChange={(e) => onUpdateWorkflow({ moduleLabel: e.target.value })}
                placeholder="Ej. Cocina KDS"
                className="w-full px-3 py-2 rounded-xl saas-input text-xs"
              />
            </div>

            {workflow.stage1.enabled && (
              <div>
                <label className="block text-[10px] font-bold uppercase tracking-wider text-zinc-500 dark:text-zinc-400 mb-1">
                  Botón Etapa 1 (Inicio)
                </label>
                <input
                  type="text"
                  value={workflow.stage1.actionLabel}
                  onChange={(e) =>
                    onUpdateWorkflow({
                      stage1: { ...workflow.stage1, actionLabel: e.target.value },
                    })
                  }
                  placeholder="Dejar vacío para ocultar botón"
                  className="w-full px-3 py-2 rounded-xl saas-input text-xs"
                />
              </div>
            )}

            <div>
              <label className="block text-[10px] font-bold uppercase tracking-wider text-zinc-500 dark:text-zinc-400 mb-1">
                Botón Final (Listo)
              </label>
              <input
                type="text"
                value={workflow.readyActionLabel}
                onChange={(e) => onUpdateWorkflow({ readyActionLabel: e.target.value })}
                placeholder="Ej. ¡Pizza Lista! Avisar Despacho ✅"
                className="w-full px-3 py-2 rounded-xl saas-input text-xs"
              />
            </div>

            {workflow.stage2.enabled && (
              <>
                <div>
                  <label className="block text-[10px] font-bold uppercase tracking-wider text-zinc-500 dark:text-zinc-400 mb-1">
                    Botón Rápido Etapa 2
                  </label>
                  <input
                    type="text"
                    value={workflow.stage2.actionLabel}
                    onChange={(e) =>
                      onUpdateWorkflow({
                        stage2: { ...workflow.stage2, actionLabel: e.target.value },
                      })
                    }
                    placeholder="Ej. Al Horno 🔥"
                    className="w-full px-3 py-2 rounded-xl saas-input text-xs"
                  />
                </div>
                <div>
                  <label className="block text-[10px] font-bold uppercase tracking-wider text-zinc-500 dark:text-zinc-400 mb-1">
                    Nombre Corto Etapa 2
                  </label>
                  <input
                    type="text"
                    value={workflow.stage2.shortLabel}
                    onChange={(e) =>
                      onUpdateWorkflow({
                        stage2: { ...workflow.stage2, shortLabel: e.target.value },
                      })
                    }
                    placeholder="Ej. Horno / Empaque"
                    className="w-full px-3 py-2 rounded-xl saas-input text-xs"
                  />
                </div>
                <div>
                  <label className="block text-[10px] font-bold uppercase tracking-wider text-zinc-500 dark:text-zinc-400 mb-1">
                    Etiqueta Tracking Etapa 2
                  </label>
                  <input
                    type="text"
                    value={workflow.stage2.statusLabel}
                    onChange={(e) =>
                      onUpdateWorkflow({
                        stage2: { ...workflow.stage2, statusLabel: e.target.value },
                      })
                    }
                    placeholder="Ej. En Horno a la Leña"
                    className="w-full px-3 py-2 rounded-xl saas-input text-xs"
                  />
                </div>
              </>
            )}

            <div>
              <label className="block text-[10px] font-bold uppercase tracking-wider text-zinc-500 dark:text-zinc-400 mb-1">
                Botón Despacho Delivery
              </label>
              <input
                type="text"
                value={workflow.deliveryDispatchLabel}
                onChange={(e) => onUpdateWorkflow({ deliveryDispatchLabel: e.target.value })}
                placeholder="Ej. Enviar a Motorizado 🛵"
                className="w-full px-3 py-2 rounded-xl saas-input text-xs"
              />
            </div>

            <div>
              <label className="block text-[10px] font-bold uppercase tracking-wider text-zinc-500 dark:text-zinc-400 mb-1">
                Botón Entrega Mesa / Llevar
              </label>
              <input
                type="text"
                value={workflow.pickupDispatchLabel}
                onChange={(e) => onUpdateWorkflow({ pickupDispatchLabel: e.target.value })}
                placeholder="Ej. Entregar en Salón / Mostrador 🎉"
                className="w-full px-3 py-2 rounded-xl saas-input text-xs"
              />
            </div>
          </div>
        </div>

        {/* 3B: Semáforo visual de tiempos de alerta */}
        <div className="xl:col-span-4 rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50/70 dark:bg-zinc-900/50 p-4 space-y-3.5">
          <div className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-zinc-700 dark:text-zinc-200">
            <Timer className="w-3.5 h-3.5 text-amber-500" />
            Semáforo de Tiempos de Alerta
          </div>

          {/* Barra visual del semáforo */}
          <div className="space-y-1.5">
            <div className="h-3 w-full rounded-full overflow-hidden flex border border-black/5 dark:border-white/10">
              <div
                style={{ width: `${greenPct}%` }}
                className="bg-emerald-500 h-full transition-all duration-300"
                title={`A tiempo: 0 - ${safeWarning} min`}
              />
              <div
                style={{ width: `${yellowPct}%` }}
                className="bg-amber-400 h-full transition-all duration-300"
                title={`Alerta amarilla: ${safeWarning} - ${safeLate} min`}
              />
              <div
                style={{ width: `${redPct}%` }}
                className="bg-red-500 h-full transition-all duration-300"
                title={`Retraso crítico: +${safeLate} min`}
              />
            </div>
            <div className="flex items-center justify-between text-[10px] font-bold">
              <span className="text-emerald-700 dark:text-emerald-400">0–{safeWarning}m OK</span>
              <span className="text-amber-700 dark:text-amber-400">
                {safeWarning}–{safeLate}m Alerta
              </span>
              <span className="text-red-600 dark:text-red-400">+{safeLate}m Retraso</span>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3 pt-1">
            <div>
              <label className="block text-[10px] font-bold uppercase tracking-wider text-amber-700 dark:text-amber-400 mb-1">
                Alerta Amarilla (min)
              </label>
              <input
                type="number"
                min={1}
                max={240}
                value={workflow.warningMinutes}
                onChange={(e) =>
                  onUpdateWorkflow({ warningMinutes: Math.max(1, Number(e.target.value) || 12) })
                }
                className="w-full px-3 py-2 rounded-xl saas-input text-xs font-bold"
              />
            </div>
            <div>
              <label className="block text-[10px] font-bold uppercase tracking-wider text-red-600 dark:text-red-400 mb-1">
                Alerta Roja (min)
              </label>
              <input
                type="number"
                min={2}
                max={480}
                value={workflow.lateMinutes}
                onChange={(e) =>
                  onUpdateWorkflow({ lateMinutes: Math.max(2, Number(e.target.value) || 20) })
                }
                className="w-full px-3 py-2 rounded-xl saas-input text-xs font-bold"
              />
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
