import React, { useState, useMemo, useEffect } from 'react';
import { useInventory } from '../../context/InventoryContext';
import { useSettings } from '../../context/SettingsContext';
import { ProductionShift, ProductionTarget } from '../../types/inventory';
import {
  ClipboardList,
  Plus,
  Trash2,
  Package,
  AlertTriangle,
  CheckCircle2,
  Play,
  MapPin,
  User,
} from 'lucide-react';

interface ProductionShiftBoardProps {
  onQuickProduce: (itemId: string, suggestedQty: number, location?: string, responsible?: string) => void;
}

const SHIFT_META: Record<ProductionShift, { label: string; hours: string; color: string }> = {
  manana: { label: 'Mañana', hours: '08:00 – 13:00', color: 'amber' },
  tarde: { label: 'Tarde', hours: '13:00 – 18:00', color: 'orange' },
  noche: { label: 'Noche', hours: '18:00 – 23:30', color: 'indigo' },
};

const STORAGE_KEY = 'kh_production_shift_targets_v1';

export const ProductionShiftBoard: React.FC<ProductionShiftBoardProps> = ({ onQuickProduce }) => {
  const { items, getItemStock } = useInventory();
  const { activeTenant, branchScope, dispatchToast, openNoticeModal } = useSettings();
  const activeTenantId = activeTenant?.id || 'tenant-1';

  const [selectedShift, setSelectedShift] = useState<ProductionShift>('noche');
  const [targets, setTargets] = useState<ProductionTarget[]>(() => {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) return parsed;
      }
    } catch {
      // ignore corrupted local storage
    }
    return [];
  });

  // Form state for adding a target
  const [newItemId, setNewItemId] = useState<string>(() => items.find(i => i.isPrepared)?.id || items[0]?.id || '');
  const [newTargetQty, setNewTargetQty] = useState<number>(30);
  const [newContainerCap, setNewContainerCap] = useState<number>(10);
  const [newLocation, setNewLocation] = useState<string>('');
  const [newResponsible, setNewResponsible] = useState<string>('');

  // Quick Container Replenishment Calculator
  const [calcContainerCap, setCalcContainerCap] = useState<number>(2.5);
  const [calcCurrentLevelPct, setCalcCurrentLevelPct] = useState<number>(25);
  const [calcTargetContainers, setCalcTargetContainers] = useState<number>(2);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(targets));
    } catch {
      // ignore storage quota
    }
  }, [targets]);

  const scopedTargets = useMemo(() => {
    return targets.filter(t => {
      const matchesTenant = branchScope === 'consolidated' || t.tenantId === activeTenantId;
      return matchesTenant && t.shift === selectedShift;
    });
  }, [targets, branchScope, activeTenantId, selectedShift]);

  const summary = useMemo(() => {
    let pendingCount = 0;
    let readyCount = 0;
    let totalShortage = 0;
    scopedTargets.forEach(t => {
      const stock = getItemStock(t.itemId, t.tenantId);
      const shortage = Math.max(0, t.targetQty - stock);
      if (shortage > 0) {
        pendingCount++;
        totalShortage += shortage;
      } else {
        readyCount++;
      }
    });
    return { total: scopedTargets.length, pendingCount, readyCount, totalShortage };
  }, [scopedTargets, getItemStock]);

  const calcNeeded = useMemo(() => {
    const targetTotal = calcContainerCap * calcTargetContainers;
    const currentAmount = calcContainerCap * (Math.min(100, Math.max(0, calcCurrentLevelPct)) / 100);
    return Math.max(0, Math.round((targetTotal - currentAmount) * 100) / 100);
  }, [calcContainerCap, calcCurrentLevelPct, calcTargetContainers]);

  const handleAddTarget = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newItemId || newTargetQty <= 0) return;

    const item = items.find(i => i.id === newItemId);
    const created: ProductionTarget = {
      id: `pt-${Date.now()}`,
      tenantId: activeTenantId,
      itemId: newItemId,
      shift: selectedShift,
      targetQty: newTargetQty,
      containerCapacity: newContainerCap > 0 ? newContainerCap : undefined,
      storageLocation: newLocation.trim() || item?.storageLocation || undefined,
      responsibleName: newResponsible.trim() || undefined,
    };

    setTargets(prev => [created, ...prev]);
    setNewLocation('');
    dispatchToast('Meta agregada', `${item?.name || 'Insumo'} añadido al turno ${SHIFT_META[selectedShift].label}.`);
  };

  const handleUpdateTargetQty = (id: string, qty: number) => {
    setTargets(prev => prev.map(t => (t.id === id ? { ...t, targetQty: Math.max(0, qty) } : t)));
  };

  const handleDeleteTarget = (t: ProductionTarget) => {
    const item = items.find(i => i.id === t.itemId);
    openNoticeModal({
      title: 'Eliminar Meta de Turno',
      message: `¿Deseas quitar "${item?.name || 'este insumo'}" del tablero de producción del turno ${SHIFT_META[t.shift].label}?`,
      tone: 'warning',
      confirmLabel: 'Eliminar',
      cancelLabel: 'Cancelar',
      onConfirm: () => {
        setTargets(prev => prev.filter(x => x.id !== t.id));
      },
    });
  };

  return (
    <div className="space-y-6">
      {/* Header + Shift Tabs */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-2xl p-5">
        <div className="flex items-start gap-3">
          <div className="p-2.5 rounded-xl bg-amber-500/10 text-amber-600 dark:text-amber-400">
            <ClipboardList className="w-5 h-5" />
          </div>
          <div>
            <h3 className="text-base font-black text-zinc-900 dark:text-white">
              Tablero Diario de Producción por Turno
            </h3>
            <p className="text-xs text-zinc-500 dark:text-zinc-400">
              Define cuánto producir según la meta del turno. El ERP compara contra el stock real y calcula el faltante automático.
            </p>
          </div>
        </div>

        <div className="inline-flex p-1 rounded-xl bg-zinc-100 dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 self-start md:self-auto">
          {(Object.keys(SHIFT_META) as ProductionShift[]).map(shift => (
            <button
              key={shift}
              type="button"
              onClick={() => setSelectedShift(shift)}
              className={`px-3.5 py-1.5 rounded-lg text-xs font-bold transition-all whitespace-nowrap ${
                selectedShift === shift
                  ? 'bg-white dark:bg-zinc-900 text-zinc-900 dark:text-white shadow-sm'
                  : 'text-zinc-500 hover:text-zinc-800 dark:hover:text-zinc-200'
              }`}
            >
              {SHIFT_META[shift].label}
              <span className="hidden sm:inline ml-1 text-[10px] opacity-60 font-medium">
                ({SHIFT_META[shift].hours})
              </span>
            </button>
          ))}
        </div>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="p-4 rounded-2xl bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800">
          <div className="text-[11px] font-bold uppercase tracking-wider text-zinc-400">Metas en turno</div>
          <div className="text-2xl font-black text-zinc-900 dark:text-white mt-1">{summary.total}</div>
        </div>
        <div className="p-4 rounded-2xl bg-white dark:bg-zinc-900 border border-amber-200 dark:border-amber-500/30">
          <div className="text-[11px] font-bold uppercase tracking-wider text-amber-600 dark:text-amber-400">Con faltante</div>
          <div className="text-2xl font-black text-amber-600 dark:text-amber-400 mt-1">{summary.pendingCount}</div>
        </div>
        <div className="p-4 rounded-2xl bg-white dark:bg-zinc-900 border border-emerald-200 dark:border-emerald-500/30">
          <div className="text-[11px] font-bold uppercase tracking-wider text-emerald-600 dark:text-emerald-400">Stock suficiente</div>
          <div className="text-2xl font-black text-emerald-600 dark:text-emerald-400 mt-1">{summary.readyCount}</div>
        </div>
        <div className="p-4 rounded-2xl bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800">
          <div className="text-[11px] font-bold uppercase tracking-wider text-zinc-400">Unid. faltantes</div>
          <div className="text-2xl font-black text-zinc-900 dark:text-white mt-1">{summary.totalShortage.toFixed(1)}</div>
        </div>
      </div>

      {/* Add Target Form */}
      <form
        onSubmit={handleAddTarget}
        className="bg-zinc-50 dark:bg-zinc-900/60 border border-zinc-200 dark:border-zinc-800 rounded-2xl p-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-3 items-end"
      >
        <div className="lg:col-span-2">
          <label className="text-[11px] font-bold uppercase text-zinc-500 block mb-1">Insumo / Preparado</label>
          <select
            value={newItemId}
            onChange={(e) => setNewItemId(e.target.value)}
            className="w-full px-3 py-2 rounded-xl bg-white dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 text-sm text-zinc-900 dark:text-zinc-100"
          >
            {items.map(i => (
              <option key={i.id} value={i.id}>
                {i.name} ({i.unit})
              </option>
            ))}
          </select>
        </div>

        <div>
          <label className="text-[11px] font-bold uppercase text-zinc-500 block mb-1">Meta turno</label>
          <input
            type="number"
            min={1}
            step="0.5"
            value={newTargetQty}
            onChange={(e) => setNewTargetQty(Number(e.target.value))}
            className="w-full px-3 py-2 rounded-xl bg-white dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 text-sm font-semibold text-zinc-900 dark:text-zinc-100"
          />
        </div>

        <div>
          <label className="text-[11px] font-bold uppercase text-zinc-500 block mb-1">Cap. Recipiente</label>
          <input
            type="number"
            min={0}
            step="0.5"
            value={newContainerCap}
            onChange={(e) => setNewContainerCap(Number(e.target.value))}
            placeholder="ej. 10"
            className="w-full px-3 py-2 rounded-xl bg-white dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 text-sm text-zinc-900 dark:text-zinc-100"
          />
        </div>

        <div>
          <label className="text-[11px] font-bold uppercase text-zinc-500 block mb-1">Responsable</label>
          <input
            type="text"
            value={newResponsible}
            onChange={(e) => setNewResponsible(e.target.value)}
            placeholder="ej. Maestro Masa"
            className="w-full px-3 py-2 rounded-xl bg-white dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 text-sm text-zinc-900 dark:text-zinc-100"
          />
        </div>

        <button
          type="submit"
          className="px-4 py-2 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-sm font-bold flex items-center justify-center gap-1.5 whitespace-nowrap shrink-0 transition-colors"
        >
          <Plus className="w-4 h-4" />
          Añadir Meta
        </button>
      </form>

      {/* Targets Table */}
      <div className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-2xl overflow-hidden">
        {scopedTargets.length === 0 ? (
          <div className="p-10 text-center text-zinc-500 dark:text-zinc-400">
            <Package className="w-8 h-8 mx-auto mb-2 opacity-40" />
            <p className="text-sm font-semibold">Sin metas configuradas para el turno {SHIFT_META[selectedShift].label}.</p>
            <p className="text-xs mt-1">Agrega bollos de masa, salsa o ingredientes porcionados arriba para calcular el faltante automáticamente.</p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="bg-zinc-50 dark:bg-zinc-800/60 text-[11px] uppercase tracking-wider text-zinc-500 border-b border-zinc-200 dark:border-zinc-800">
                <tr>
                  <th className="px-4 py-3 font-bold">Insumo / Ubicación</th>
                  <th className="px-4 py-3 font-bold text-right">Meta Turno</th>
                  <th className="px-4 py-3 font-bold text-right">Stock Actual</th>
                  <th className="px-4 py-3 font-bold text-right">Faltante</th>
                  <th className="px-4 py-3 font-bold text-center">Recipientes</th>
                  <th className="px-4 py-3 font-bold">Responsable</th>
                  <th className="px-4 py-3 font-bold text-right">Acciones</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-100 dark:divide-zinc-800">
                {scopedTargets.map(t => {
                  const item = items.find(i => i.id === t.itemId);
                  if (!item) return null;
                  const currentStock = getItemStock(t.itemId, t.tenantId);
                  const shortage = Math.max(0, t.targetQty - currentStock);
                  const containersNeeded = t.containerCapacity && t.containerCapacity > 0
                    ? Math.ceil(shortage / t.containerCapacity)
                    : null;

                  return (
                    <tr key={t.id} className="hover:bg-zinc-50/70 dark:hover:bg-zinc-800/40 transition-colors">
                      <td className="px-4 py-3">
                        <div className="font-bold text-zinc-900 dark:text-white">{item.name}</div>
                        <div className="flex items-center gap-2 text-[11px] text-zinc-500 mt-0.5">
                          <span className="font-mono">{item.sku}</span>
                          {(t.storageLocation || item.storageLocation) && (
                            <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-zinc-100 dark:bg-zinc-800 text-zinc-600 dark:text-zinc-300 font-semibold">
                              <MapPin className="w-3 h-3" />
                              {t.storageLocation || item.storageLocation}
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="px-4 py-3 text-right">
                        <input
                          type="number"
                          min={0}
                          step="0.5"
                          value={t.targetQty}
                          onChange={(e) => handleUpdateTargetQty(t.id, Number(e.target.value))}
                          className="w-20 px-2 py-1 text-right rounded-lg bg-zinc-50 dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 font-bold text-zinc-900 dark:text-white"
                        />
                        <span className="text-[11px] text-zinc-400 ml-1">{item.unit}</span>
                      </td>
                      <td className="px-4 py-3 text-right font-mono font-semibold text-zinc-700 dark:text-zinc-300">
                        {currentStock.toFixed(1)} {item.unit}
                      </td>
                      <td className="px-4 py-3 text-right">
                        {shortage > 0 ? (
                          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-amber-500/15 text-amber-700 dark:text-amber-300 text-xs font-black">
                            <AlertTriangle className="w-3.5 h-3.5" />
                            -{shortage.toFixed(1)} {item.unit}
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 text-xs font-bold">
                            <CheckCircle2 className="w-3.5 h-3.5" />
                            OK
                          </span>
                        )}
                      </td>
                      <td className="px-4 py-3 text-center text-xs font-semibold text-zinc-600 dark:text-zinc-300">
                        {containersNeeded !== null ? (
                          shortage > 0 ? `${containersNeeded} recip.` : 'Completo'
                        ) : '—'}
                      </td>
                      <td className="px-4 py-3 text-xs text-zinc-600 dark:text-zinc-300">
                        {t.responsibleName ? (
                          <span className="inline-flex items-center gap-1">
                            <User className="w-3.5 h-3.5 text-zinc-400" />
                            {t.responsibleName}
                          </span>
                        ) : '—'}
                      </td>
                      <td className="px-4 py-3 text-right">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => onQuickProduce(
                              t.itemId,
                              shortage > 0 ? Math.ceil(shortage) : t.targetQty,
                              t.storageLocation || item.storageLocation,
                              t.responsibleName
                            )}
                            className="px-2.5 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-700 text-white text-xs font-bold inline-flex items-center gap-1 whitespace-nowrap"
                          >
                            <Play className="w-3 h-3" />
                            Producir
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDeleteTarget(t)}
                            className="p-1.5 rounded-lg text-zinc-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-500/10"
                            title="Eliminar meta"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Container Replenishment Calculator (Proceso 10) */}
      <div className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-2xl p-5">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div>
            <h4 className="text-sm font-black text-zinc-900 dark:text-white">
              Calculadora de Reposición por Recipiente
            </h4>
            <p className="text-xs text-zinc-500 dark:text-zinc-400">
              Evita reponer "al ojo": calcula exactamente cuánto falta según el tamaño del tupper/bandeja y el nivel actual.
            </p>
          </div>
          <div className="px-4 py-2 rounded-xl bg-amber-500/10 border border-amber-500/30 text-amber-700 dark:text-amber-300 font-black text-sm whitespace-nowrap">
            Reponer: {calcNeeded} kg / und
          </div>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 mt-4">
          <div>
            <label className="text-[11px] font-bold uppercase text-zinc-500 block mb-1">
              Capacidad del recipiente (kg/und)
            </label>
            <input
              type="number"
              min={0.1}
              step="0.1"
              value={calcContainerCap}
              onChange={(e) => setCalcContainerCap(Math.max(0.1, Number(e.target.value)))}
              className="w-full px-3 py-2 rounded-xl bg-zinc-50 dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 text-sm font-semibold text-zinc-900 dark:text-white"
            />
          </div>
          <div>
            <label className="text-[11px] font-bold uppercase text-zinc-500 block mb-1">
              Recipientes objetivo en estación
            </label>
            <input
              type="number"
              min={1}
              step="1"
              value={calcTargetContainers}
              onChange={(e) => setCalcTargetContainers(Math.max(1, Number(e.target.value)))}
              className="w-full px-3 py-2 rounded-xl bg-zinc-50 dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 text-sm font-semibold text-zinc-900 dark:text-white"
            />
          </div>
          <div>
            <label className="text-[11px] font-bold uppercase text-zinc-500 block mb-1">
              Nivel actual visible ({calcCurrentLevelPct}%)
            </label>
            <input
              type="range"
              min={0}
              max={100}
              step={5}
              value={calcCurrentLevelPct}
              onChange={(e) => setCalcCurrentLevelPct(Number(e.target.value))}
              className="w-full accent-amber-600 mt-2"
            />
          </div>
        </div>
      </div>
    </div>
  );
};
