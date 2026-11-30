import React, { useState, useMemo } from 'react';
import { useInventory } from '../../context/InventoryContext';
import { useSettings } from '../../context/SettingsContext';
import { useRBAC } from '../../context/RBACContext';
import { ClipboardCheck, Lock, Plus, X, Pencil, Trash2, Search, RotateCcw } from 'lucide-react';

export const AuditPanel: React.FC = () => {
  const {
    audits,
    openStockAudit,
    updateStockAudit,
    deleteStockAudit,
    recordAuditCount,
    closeStockAudit,
    items,
  } = useInventory();
  const { activeTenant, branchScope, openNoticeModal, dispatchToast } = useSettings();
  const { hasPermission } = useRBAC();
  const activeTenantId = activeTenant?.id || 'tenant-1';
  const scopedAudits = branchScope === 'consolidated'
    ? audits
    : audits.filter(a => a.tenantId === activeTenantId);

  const [selectedAuditId, setSelectedAuditId] = useState<string>(scopedAudits[0]?.id || '');
  const [auditSearch, setAuditSearch] = useState('');
  const [onlyDifferences, setOnlyDifferences] = useState(false);

  const [isAuditModalOpen, setIsAuditModalOpen] = useState<boolean>(false);
  const [editingAuditId, setEditingAuditId] = useState<string | null>(null);
  const [auditPeriodInput, setAuditPeriodInput] = useState<string>(() => {
    const now = new Date();
    return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
  });
  const [auditNotesInput, setAuditNotesInput] = useState<string>('Conteo físico mensual');

  const activeAudit = scopedAudits.find(a => a.id === selectedAuditId) || scopedAudits[0];
  const canAudit = hasPermission('inventory:audit');

  const filteredLines = useMemo(() => {
    if (!activeAudit) return [];
    return activeAudit.lines.filter(line => {
      if (onlyDifferences && line.difference === 0) return false;
      if (auditSearch.trim()) {
        const q = auditSearch.trim().toLowerCase();
        const item = items.find(i => i.id === line.itemId);
        if (!item) return false;
        return item.name.toLowerCase().includes(q) || item.sku.toLowerCase().includes(q);
      }
      return true;
    });
  }, [activeAudit, onlyDifferences, auditSearch, items]);

  const handleOpenNewAudit = () => {
    setEditingAuditId(null);
    const now = new Date();
    setAuditPeriodInput(`${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`);
    setAuditNotesInput('Conteo físico mensual');
    setIsAuditModalOpen(true);
  };

  const handleOpenEditAudit = () => {
    if (!activeAudit) return;
    setEditingAuditId(activeAudit.id);
    setAuditPeriodInput(activeAudit.period);
    setAuditNotesInput(activeAudit.notes || '');
    setIsAuditModalOpen(true);
  };

  const handleConfirmSaveAudit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanPeriod = auditPeriodInput.trim() || '2026-11';
    const cleanNotes = auditNotesInput.trim() || 'Conteo físico mensual';

    if (editingAuditId) {
      updateStockAudit(editingAuditId, { period: cleanPeriod, notes: cleanNotes });
    } else {
      const created = openStockAudit(cleanPeriod, cleanNotes);
      setSelectedAuditId(created.id);
      dispatchToast('Auditoría Abierta', `Se inició el período de conteo ${cleanPeriod}.`);
    }
    setIsAuditModalOpen(false);
    setEditingAuditId(null);
  };

  const handleDeleteAuditConfirm = () => {
    if (!activeAudit) return;
    openNoticeModal({
      title: 'Eliminar Auditoría',
      message: `¿Seguro que deseas eliminar la auditoría del período ${activeAudit.period}? Esta acción no se puede deshacer.`,
      tone: 'danger',
      confirmLabel: 'Eliminar Auditoría',
      cancelLabel: 'Cancelar',
      onConfirm: () => {
        deleteStockAudit(activeAudit.id);
        setSelectedAuditId('');
      },
    });
  };

  const handleMatchAllToSystem = () => {
    if (!activeAudit || activeAudit.status !== 'abierta') return;
    activeAudit.lines.forEach(l => {
      if (l.countedQty !== l.systemQty) {
        recordAuditCount(activeAudit.id, l.itemId, l.systemQty);
      }
    });
    dispatchToast('Conteo Igualado', 'Todas las cantidades físicas se igualaron al stock del sistema.', 'info');
  };

  const handleCloseAuditConfirm = (auditId: string, period: string) => {
    openNoticeModal({
      title: 'Cerrar Auditoría y Ajustar Kardex',
      message: `¿Confirmas el cierre definitivo de la auditoría ${period}? Las diferencias registradas ajustarán el stock del almacén.`,
      tone: 'warning',
      confirmLabel: 'Cerrar y Ajustar',
      cancelLabel: 'Cancelar',
      onConfirm: () => {
        closeStockAudit(auditId);
      },
    });
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-zinc-200 dark:border-zinc-800 pb-4">
        <div>
          <h3 className="text-base font-black text-zinc-900 dark:text-white flex items-center gap-2">
            <ClipboardCheck className="w-5 h-5 text-amber-500" />
            Auditoría de Stock e Inventario Físico
          </h3>
          <p className="text-xs text-zinc-500 dark:text-zinc-400">
            Compara el conteo ciego en bodega vs. el stock registrado en el sistema y valoriza las diferencias.
          </p>
        </div>

        {canAudit && (
          <button
            type="button"
            onClick={handleOpenNewAudit}
            className="px-4 py-2 bg-amber-600 hover:bg-amber-700 text-white text-xs font-bold rounded-xl shadow-sm flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors"
          >
            <Plus className="w-4 h-4" />
            Abrir Auditoría Mensual
          </button>
        )}
      </div>

      {scopedAudits.length === 0 ? (
        <div className="p-12 text-center text-xs text-zinc-400 bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-3xl">
          No hay auditorías activas para esta sucursal. Haz clic en "Abrir Auditoría Mensual".
        </div>
      ) : (
        <div className="space-y-4">
          {/* Selector de auditorías y acciones */}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs font-bold text-zinc-500">Período:</span>
              <select
                value={activeAudit?.id || ''}
                onChange={(e) => setSelectedAuditId(e.target.value)}
                className="px-4 py-2 bg-white dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 rounded-xl text-xs font-bold"
              >
                {scopedAudits.map(a => (
                  <option key={a.id} value={a.id}>
                    {a.period} • {a.status.toUpperCase()} ({new Date(a.createdAt).toLocaleDateString()})
                  </option>
                ))}
              </select>

              {activeAudit && (
                <>
                  <button
                    type="button"
                    title="Editar período o notas"
                    onClick={handleOpenEditAudit}
                    className="p-2 rounded-xl border border-zinc-200 dark:border-zinc-700 text-zinc-500 hover:text-blue-600 hover:bg-blue-50 dark:hover:bg-blue-950/30 transition-colors"
                  >
                    <Pencil className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    title="Eliminar auditoría"
                    onClick={handleDeleteAuditConfirm}
                    className="p-2 rounded-xl border border-zinc-200 dark:border-zinc-700 text-zinc-500 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/30 transition-colors"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </>
              )}
            </div>

            {activeAudit?.status === 'abierta' && canAudit && (
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={handleMatchAllToSystem}
                  className="px-3 py-2 rounded-xl border border-zinc-200 dark:border-zinc-700 text-xs font-semibold text-zinc-600 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800 flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  Igualar al sistema
                </button>
                <button
                  type="button"
                  onClick={() => handleCloseAuditConfirm(activeAudit.id, activeAudit.period)}
                  className="px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold rounded-xl shadow-sm flex items-center gap-2 whitespace-nowrap shrink-0 transition-colors"
                >
                  <Lock className="w-4 h-4" />
                  Cerrar y Ajustar Kardex
                </button>
              </div>
            )}
          </div>

          {/* Search & quick filter */}
          {activeAudit && (
            <div className="flex flex-wrap items-center gap-2">
              <div className="relative flex-1 min-w-[200px] max-w-md">
                <Search className="w-4 h-4 text-zinc-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  placeholder="Filtrar insumo o SKU en conteo..."
                  value={auditSearch}
                  onChange={(e) => setAuditSearch(e.target.value)}
                  className="w-full pl-9 pr-3 py-2 bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-xl text-xs font-medium"
                />
              </div>
              <button
                type="button"
                onClick={() => setOnlyDifferences(v => !v)}
                className={`px-3 py-2 rounded-xl text-xs font-bold border whitespace-nowrap shrink-0 transition-colors ${
                  onlyDifferences
                    ? 'bg-amber-600 text-white border-amber-600'
                    : 'bg-white dark:bg-zinc-900 border-zinc-200 dark:border-zinc-800 text-zinc-600 dark:text-zinc-400'
                }`}
              >
                Solo con diferencias
              </button>
            </div>
          )}

          {activeAudit && (
            <div className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-3xl overflow-hidden shadow-sm">
              <table className="w-full text-left text-sm">
                <thead className="bg-zinc-50 dark:bg-zinc-800/60 text-xs font-bold text-zinc-500 uppercase tracking-wider border-b border-zinc-200 dark:border-zinc-800">
                  <tr>
                    <th className="p-4">Insumo</th>
                    <th className="p-4">Stock Sistema</th>
                    <th className="p-4 w-40">Conteo Físico</th>
                    <th className="p-4">Diferencia</th>
                    <th className="p-4 text-right">Impacto Valorizado</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-200 dark:divide-zinc-800">
                  {filteredLines.length === 0 ? (
                    <tr>
                      <td colSpan={5} className="p-10 text-center text-xs text-zinc-400">
                        No hay líneas que coincidan con el filtro.
                      </td>
                    </tr>
                  ) : (
                    filteredLines.map(line => {
                      const item = items.find(i => i.id === line.itemId);
                      const diffValue = line.difference * line.unitCost;

                      return (
                        <tr key={line.itemId} className="hover:bg-zinc-50/50 dark:hover:bg-zinc-800/30 transition-colors">
                          <td className="p-4">
                            <div className="font-semibold text-zinc-900 dark:text-zinc-100">{item?.name}</div>
                            <div className="text-[11px] text-zinc-500 font-mono">{item?.sku}</div>
                          </td>
                          <td className="p-4 font-mono font-semibold text-xs">
                            {line.systemQty} {item?.unit}
                          </td>
                          <td className="p-4">
                            {activeAudit.status === 'abierta' ? (
                              <input
                                type="number"
                                step="0.1"
                                value={line.countedQty}
                                onChange={(e) => recordAuditCount(activeAudit.id, line.itemId, Number(e.target.value))}
                                className="w-full px-3 py-1.5 bg-zinc-50 dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 rounded-lg text-xs font-mono font-bold"
                              />
                            ) : (
                              <span className="font-mono font-bold text-xs">{line.countedQty} {item?.unit}</span>
                            )}
                          </td>
                          <td className="p-4">
                            <span className={`font-mono font-bold text-xs ${
                              line.difference < 0 ? 'text-rose-500' : line.difference > 0 ? 'text-emerald-500' : 'text-zinc-400'
                            }`}>
                              {line.difference > 0 ? `+${line.difference}` : line.difference} {item?.unit}
                            </span>
                          </td>
                          <td className="p-4 text-right font-mono font-bold text-xs">
                            <span className={diffValue < 0 ? 'text-rose-600 dark:text-rose-400' : diffValue > 0 ? 'text-emerald-600 dark:text-emerald-400' : 'text-zinc-400'}>
                              S/ {diffValue.toFixed(2)}
                            </span>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {isAuditModalOpen && (
        <div
          className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="audit-modal-title"
        >
          <form
            onSubmit={handleConfirmSaveAudit}
            className="w-full max-w-lg bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-3xl shadow-2xl overflow-hidden"
          >
            <div className="p-6 border-b border-zinc-200 dark:border-zinc-800 flex items-center justify-between">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-2xl bg-amber-500/10 border border-amber-500/20 flex items-center justify-center">
                  {editingAuditId ? <Pencil className="w-5 h-5 text-amber-500" /> : <Plus className="w-5 h-5 text-amber-500" />}
                </div>
                <div>
                  <h4 id="audit-modal-title" className="text-sm font-black text-zinc-900 dark:text-white">
                    {editingAuditId ? 'Editar Auditoría de Stock' : 'Abrir Nueva Auditoría de Stock'}
                  </h4>
                  <p className="text-xs text-zinc-500 dark:text-zinc-400">
                    {editingAuditId ? 'Actualiza el período u observaciones del corte.' : 'Inicia un corte de inventario físico para valorizar diferencias.'}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setIsAuditModalOpen(false)}
                className="p-2 rounded-xl text-zinc-400 hover:text-zinc-600 dark:hover:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-800 transition-colors"
                aria-label="Cerrar modal"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-6 space-y-4">
              <div>
                <label className="block text-xs font-bold text-zinc-700 dark:text-zinc-300 mb-1.5">
                  Período de Auditoría (AAAA-MM)
                </label>
                <input
                  type="text"
                  required
                  value={auditPeriodInput}
                  onChange={e => setAuditPeriodInput(e.target.value)}
                  placeholder="Ej. 2026-11"
                  className="w-full px-3.5 py-2.5 bg-zinc-50 dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 rounded-xl text-xs font-mono font-bold text-zinc-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-amber-500"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-zinc-700 dark:text-zinc-300 mb-1.5">
                  Observaciones / Motivo
                </label>
                <input
                  type="text"
                  value={auditNotesInput}
                  onChange={e => setAuditNotesInput(e.target.value)}
                  placeholder="Conteo físico mensual"
                  className="w-full px-3.5 py-2.5 bg-zinc-50 dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 rounded-xl text-xs text-zinc-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-amber-500"
                />
              </div>
            </div>

            <div className="px-6 py-4 bg-zinc-50 dark:bg-zinc-900/60 border-t border-zinc-200 dark:border-zinc-800 flex items-center justify-end gap-3">
              <button
                type="button"
                onClick={() => setIsAuditModalOpen(false)}
                className="px-4 py-2.5 rounded-xl border border-zinc-200 dark:border-zinc-700 text-zinc-700 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800 text-xs font-bold whitespace-nowrap shrink-0 transition-colors"
              >
                Cancelar
              </button>
              <button
                type="submit"
                className="px-5 py-2.5 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-xs font-bold shadow-sm whitespace-nowrap shrink-0 transition-colors"
              >
                {editingAuditId ? 'Guardar Cambios' : 'Iniciar Auditoría'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
