import React, { useState } from 'react';
import { useInventory } from '../../context/InventoryContext';
import { useSettings } from '../../context/SettingsContext';
import { PurchaseOrder, Supplier } from '../../types/inventory';
import { calculateReplenishmentSuggestion } from '../../utils/inventoryEngine';
import { M3DatePicker } from '../common/M3DatePicker';
import { Plus, Truck, Clock, ArrowUpRight, FileText, Pencil, Trash2, Sparkles, X } from 'lucide-react';

export const PurchasesPanel: React.FC = () => {
  const {
    suppliers,
    saveSupplier,
    deleteSupplier,
    purchases,
    createPurchaseOrder,
    updatePurchaseOrder,
    deletePurchaseOrder,
    receivePurchaseOrder,
    items,
    stockLevels,
    movements,
  } = useInventory();
  const { activeTenant, dispatchToast, openNoticeModal } = useSettings();

  const [activeSubTab, setActiveSubTab] = useState<'orders' | 'suppliers' | 'replenishment'>('orders');
  const [replenishmentWindow, setReplenishmentWindow] = useState<7 | 14 | 30>(14);

  // Create / Edit PO modal state
  const [isPOModalOpen, setIsPOModalOpen] = useState(false);
  const [editingPOId, setEditingPOId] = useState<string | null>(null);
  const [selectedSupplierId, setSelectedSupplierId] = useState(suppliers[0]?.id || '');
  const [poLines, setPoLines] = useState<{ itemId: string; qty: number; unitCost: number; receivedQty?: number }[]>([]);
  const [poNotes, setPoNotes] = useState('');

  // Receive PO modal state
  const [receivingPO, setReceivingPO] = useState<PurchaseOrder | null>(null);
  const [receiveLines, setReceiveLines] = useState<{ itemId: string; receivedQty: number; unitCost: number; expiresAt?: string }[]>([]);

  // Create / Edit Supplier modal state
  const [isSupplierModalOpen, setIsSupplierModalOpen] = useState(false);
  const [editingSupplier, setEditingSupplier] = useState<Partial<Supplier>>({
    name: '',
    ruc: '',
    phone: '',
    email: '',
    contactPerson: '',
    address: '',
    leadDays: 2,
    enabled: true,
  });

  // Replenishment suggestions
  const activeTenantId = activeTenant?.id || 'tenant-1';
  const replenishmentTable = items.map(item => {
    const curStock = stockLevels
      .filter(s => s.itemId === item.id && s.tenantId === activeTenantId)
      .reduce((acc, s) => acc + s.quantity, 0);

    const sup = suppliers.find(sp => item.supplierIds.includes(sp.id));
    const leadDays = sup?.leadDays || 3;

    const { dailyConsumption, suggestedQty } = calculateReplenishmentSuggestion(
      movements.filter(m => m.itemId === item.id && m.tenantId === activeTenantId),
      curStock,
      item.minStock,
      leadDays,
      replenishmentWindow
    );

    return {
      item,
      supplier: sup,
      curStock,
      dailyConsumption,
      suggestedQty,
    };
  });

  const itemsNeedingRestock = replenishmentTable.filter(r => r.suggestedQty > 0);

  const handleOpenNewPO = () => {
    setEditingPOId(null);
    setSelectedSupplierId(suppliers[0]?.id || '');
    setPoLines([{ itemId: items[0]?.id || '', qty: 10, unitCost: items[0]?.costPerUnit || 1, receivedQty: 0 }]);
    setPoNotes('');
    setIsPOModalOpen(true);
  };

  const handleOpenEditPO = (po: PurchaseOrder) => {
    setEditingPOId(po.id);
    setSelectedSupplierId(po.supplierId);
    setPoLines(po.lines.map(l => ({ ...l })));
    setPoNotes(po.notes || '');
    setIsPOModalOpen(true);
  };

  const handleSavePO = () => {
    const validLines = poLines.filter(l => l.itemId && l.qty > 0);
    if (validLines.length === 0) {
      dispatchToast('Error', 'Debes añadir al menos un insumo con cantidad mayor a cero.', 'error');
      return;
    }

    if (editingPOId) {
      updatePurchaseOrder(editingPOId, {
        supplierId: selectedSupplierId,
        lines: validLines.map(l => ({
          itemId: l.itemId,
          qty: l.qty,
          unitCost: l.unitCost,
          receivedQty: l.receivedQty || 0,
        })),
        notes: poNotes.trim() || undefined,
      });
    } else {
      createPurchaseOrder({
        tenantId: activeTenantId,
        supplierId: selectedSupplierId,
        status: 'borrador',
        lines: validLines.map(l => ({
          itemId: l.itemId,
          qty: l.qty,
          unitCost: l.unitCost,
          receivedQty: 0,
        })),
        notes: poNotes.trim() || undefined,
        createdBy: 'Operador ERP',
      });
    }

    setIsPOModalOpen(false);
    setEditingPOId(null);
    setPoLines([]);
  };

  const handleDeletePOConfirm = (po: PurchaseOrder) => {
    openNoticeModal({
      title: 'Eliminar Orden de Compra',
      message: `¿Seguro que deseas eliminar la orden ${po.number}? Esta acción la retirará del historial.`,
      tone: 'danger',
      confirmLabel: 'Eliminar Orden',
      cancelLabel: 'Cancelar',
      onConfirm: () => deletePurchaseOrder(po.id),
    });
  };

  const handleGeneratePOFromReplenishment = () => {
    if (itemsNeedingRestock.length === 0) {
      dispatchToast('Stock Abastecido', 'No hay insumos con reposición sugerida en este momento.', 'info');
      return;
    }

    // Group by supplier (fallback to first supplier)
    const grouped = new Map<string, { itemId: string; qty: number; unitCost: number; receivedQty: number }[]>();
    const defaultSupId = suppliers[0]?.id || 'sin-proveedor';

    itemsNeedingRestock.forEach(({ item, supplier, suggestedQty }) => {
      const supId = supplier?.id || defaultSupId;
      const list = grouped.get(supId) || [];
      list.push({
        itemId: item.id,
        qty: suggestedQty,
        unitCost: item.costPerUnit,
        receivedQty: 0,
      });
      grouped.set(supId, list);
    });

    grouped.forEach((lines, supplierId) => {
      createPurchaseOrder({
        tenantId: activeTenantId,
        supplierId,
        status: 'borrador',
        lines,
        notes: `Generada automáticamente por sugerencia de reposición (${replenishmentWindow} días)`,
        createdBy: 'Reposición Automática',
      });
    });

    setActiveSubTab('orders');
  };

  const handleOpenReceive = (po: PurchaseOrder) => {
    setReceivingPO(po);
    setReceiveLines(po.lines.map(l => ({
      itemId: l.itemId,
      receivedQty: Math.max(0, l.qty - l.receivedQty),
      unitCost: l.unitCost,
      expiresAt: '',
    })));
  };

  const handleConfirmReceive = () => {
    if (!receivingPO) return;
    receivePurchaseOrder(receivingPO.id, receiveLines);
    setReceivingPO(null);
  };

  // Supplier CRUD handlers
  const handleOpenNewSupplier = () => {
    setEditingSupplier({
      name: '',
      ruc: '',
      phone: '',
      email: '',
      contactPerson: '',
      address: '',
      leadDays: 2,
      enabled: true,
    });
    setIsSupplierModalOpen(true);
  };

  const handleOpenEditSupplier = (sp: Supplier) => {
    setEditingSupplier({ ...sp });
    setIsSupplierModalOpen(true);
  };

  const handleSaveSupplier = () => {
    if (!editingSupplier.name?.trim()) {
      dispatchToast('Campo Obligatorio', 'Ingresa el nombre o razón social del proveedor.', 'error');
      return;
    }
    const supplierToSave: Supplier = {
      id: editingSupplier.id || `sup-${Date.now()}`,
      name: editingSupplier.name.trim(),
      ruc: editingSupplier.ruc?.trim() || '--',
      phone: editingSupplier.phone?.trim() || '--',
      email: editingSupplier.email?.trim() || undefined,
      contactPerson: editingSupplier.contactPerson?.trim() || undefined,
      address: editingSupplier.address?.trim() || undefined,
      leadDays: Math.max(0, Number(editingSupplier.leadDays) || 1),
      enabled: editingSupplier.enabled ?? true,
    };
    saveSupplier(supplierToSave);
    setIsSupplierModalOpen(false);
  };

  const handleDeleteSupplierConfirm = (sp: Supplier) => {
    openNoticeModal({
      title: 'Eliminar Proveedor',
      message: `¿Seguro que deseas eliminar a "${sp.name}" (RUC: ${sp.ruc}) del directorio de proveedores?`,
      tone: 'danger',
      confirmLabel: 'Eliminar Proveedor',
      cancelLabel: 'Cancelar',
      onConfirm: () => deleteSupplier(sp.id),
    });
  };

  const poTotalEstimate = poLines.reduce((acc, l) => acc + ((Number(l.qty) || 0) * (Number(l.unitCost) || 0)), 0);

  return (
    <div className="space-y-6">
      {/* Subtabs navigation */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-zinc-200 dark:border-zinc-800 pb-4">
        <div className="flex flex-wrap items-center gap-2">
          {[
            { id: 'orders', label: 'Órdenes de Compra', icon: FileText },
            { id: 'replenishment', label: `Sugerencia de Reposición ${itemsNeedingRestock.length > 0 ? `(${itemsNeedingRestock.length})` : ''}`, icon: ArrowUpRight },
            { id: 'suppliers', label: 'Proveedores Homologados', icon: Truck },
          ].map(tab => {
            const Icon = tab.icon;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveSubTab(tab.id as 'orders' | 'suppliers' | 'replenishment')}
                className={`flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-bold whitespace-nowrap shrink-0 transition-all ${
                  activeSubTab === tab.id
                    ? 'bg-amber-600 text-white shadow-sm'
                    : 'text-zinc-600 dark:text-zinc-400 hover:bg-zinc-100 dark:hover:bg-zinc-800'
                }`}
              >
                <Icon className="w-4 h-4" />
                {tab.label}
              </button>
            );
          })}
        </div>

        {activeSubTab === 'orders' && (
          <button
            type="button"
            onClick={handleOpenNewPO}
            className="px-4 py-2 bg-amber-600 hover:bg-amber-700 text-white text-xs font-bold rounded-xl flex items-center gap-2 shadow-sm whitespace-nowrap shrink-0 transition-colors"
          >
            <Plus className="w-4 h-4" />
            Nueva Orden de Compra
          </button>
        )}

        {activeSubTab === 'replenishment' && itemsNeedingRestock.length > 0 && (
          <button
            type="button"
            onClick={handleGeneratePOFromReplenishment}
            className="px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold rounded-xl flex items-center gap-2 shadow-sm whitespace-nowrap shrink-0 transition-colors"
          >
            <Sparkles className="w-4 h-4" />
            Generar OC con Sugeridos ({itemsNeedingRestock.length})
          </button>
        )}

        {activeSubTab === 'suppliers' && (
          <button
            type="button"
            onClick={handleOpenNewSupplier}
            className="px-4 py-2 bg-amber-600 hover:bg-amber-700 text-white text-xs font-bold rounded-xl flex items-center gap-2 shadow-sm whitespace-nowrap shrink-0 transition-colors"
          >
            <Plus className="w-4 h-4" />
            Nuevo Proveedor
          </button>
        )}
      </div>

      {/* Tab: Órdenes de compra */}
      {activeSubTab === 'orders' && (
        <div className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-3xl overflow-hidden shadow-sm">
          <table className="w-full text-left text-sm">
            <thead className="bg-zinc-50 dark:bg-zinc-800/60 text-xs font-bold text-zinc-500 uppercase tracking-wider border-b border-zinc-200 dark:border-zinc-800">
              <tr>
                <th className="p-4">N° Orden</th>
                <th className="p-4">Proveedor</th>
                <th className="p-4">Fecha</th>
                <th className="p-4">Ítems</th>
                <th className="p-4">Total Est.</th>
                <th className="p-4 text-center">Estado</th>
                <th className="p-4 text-right">Acciones</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-200 dark:divide-zinc-800">
              {purchases.length === 0 ? (
                <tr>
                  <td colSpan={7} className="p-12 text-center text-xs text-zinc-400">
                    No hay órdenes de compra registradas. Haz clic en "Nueva Orden de Compra".
                  </td>
                </tr>
              ) : (
                purchases.map(po => {
                  const supplier = suppliers.find(s => s.id === po.supplierId);
                  const totalEst = po.lines.reduce((acc, l) => acc + (l.qty * l.unitCost), 0);

                  return (
                    <tr key={po.id} className="hover:bg-zinc-50/50 dark:hover:bg-zinc-800/30 transition-colors">
                      <td className="p-4 font-mono font-bold text-zinc-900 dark:text-white">
                        {po.number}
                      </td>
                      <td className="p-4">
                        <div className="font-semibold text-zinc-900 dark:text-zinc-100">
                          {supplier?.name || 'Proveedor desconocido'}
                        </div>
                        <div className="text-[11px] text-zinc-500 font-mono">
                          RUC: {supplier?.ruc || '--'}
                        </div>
                      </td>
                      <td className="p-4 text-xs text-zinc-500">
                        {new Date(po.createdAt).toLocaleDateString()}
                      </td>
                      <td className="p-4 text-xs">
                        {po.lines.length} {po.lines.length === 1 ? 'insumo' : 'insumos'}
                      </td>
                      <td className="p-4 font-mono font-bold text-xs text-zinc-900 dark:text-white">
                        S/ {totalEst.toFixed(2)}
                      </td>
                      <td className="p-4 text-center">
                        <span className={`inline-flex px-2.5 py-1 rounded-full text-[11px] font-bold ${
                          po.status === 'recibida'
                            ? 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400'
                            : po.status === 'parcial'
                            ? 'bg-amber-500/10 text-amber-600 dark:text-amber-400'
                            : 'bg-zinc-500/10 text-zinc-600 dark:text-zinc-400'
                        }`}>
                          {po.status.toUpperCase()}
                        </span>
                      </td>
                      <td className="p-4 text-right">
                        <div className="flex items-center justify-end gap-1.5">
                          {po.status !== 'recibida' && (
                            <button
                              type="button"
                              onClick={() => handleOpenReceive(po)}
                              className="px-3 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-bold whitespace-nowrap shrink-0 transition-colors shadow-sm"
                            >
                              Recepción
                            </button>
                          )}
                          {po.status !== 'recibida' && (
                            <button
                              type="button"
                              title="Editar Orden"
                              onClick={() => handleOpenEditPO(po)}
                              className="p-2 rounded-lg text-zinc-400 hover:text-blue-600 hover:bg-blue-50 dark:hover:bg-blue-950/30 transition-colors"
                            >
                              <Pencil className="w-4 h-4" />
                            </button>
                          )}
                          <button
                            type="button"
                            title="Eliminar Orden"
                            onClick={() => handleDeletePOConfirm(po)}
                            className="p-2 rounded-lg text-zinc-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/30 transition-colors"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      )}

      {/* Tab: Sugerencia de reposición */}
      {activeSubTab === 'replenishment' && (
        <div className="space-y-4">
          <div className="bg-amber-50 dark:bg-amber-950/20 border border-amber-200 dark:border-amber-900/50 rounded-2xl p-4 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
            <div className="flex items-center gap-3">
              <div className="p-2 bg-amber-500/10 rounded-xl text-amber-600 dark:text-amber-400">
                <Clock className="w-5 h-5" />
              </div>
              <div>
                <h4 className="text-xs font-bold uppercase tracking-wider text-amber-950 dark:text-amber-200">
                  Algoritmo Predictivo de Abastecimiento
                </h4>
                <p className="text-xs text-amber-800/80 dark:text-amber-300/80">
                  Calcula demanda media diaria por ventas/mermas + tiempo de entrega del proveedor + colchón de seguridad.
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2">
              <span className="text-xs text-zinc-500">Ventana de cálculo:</span>
              {[7, 14, 30].map(days => (
                <button
                  key={days}
                  type="button"
                  onClick={() => setReplenishmentWindow(days as 7 | 14 | 30)}
                  className={`px-3 py-1 rounded-lg text-xs font-bold transition-all whitespace-nowrap shrink-0 ${
                    replenishmentWindow === days
                      ? 'bg-amber-600 text-white'
                      : 'bg-white dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 text-zinc-700 dark:text-zinc-300'
                  }`}
                >
                  {days} días
                </button>
              ))}
            </div>
          </div>

          <div className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-3xl overflow-hidden shadow-sm">
            <table className="w-full text-left text-sm">
              <thead className="bg-zinc-50 dark:bg-zinc-800/60 text-xs font-bold text-zinc-500 uppercase tracking-wider border-b border-zinc-200 dark:border-zinc-800">
                <tr>
                  <th className="p-4">Insumo</th>
                  <th className="p-4">Proveedor</th>
                  <th className="p-4">Stock Actual</th>
                  <th className="p-4">Mínimo</th>
                  <th className="p-4">Consumo Diario</th>
                  <th className="p-4 text-right">Cant. Sugerida</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-200 dark:divide-zinc-800">
                {replenishmentTable.map(({ item, supplier, curStock, dailyConsumption, suggestedQty }) => (
                  <tr key={item.id} className="hover:bg-zinc-50/50 dark:hover:bg-zinc-800/30 transition-colors">
                    <td className="p-4">
                      <div className="font-semibold text-zinc-900 dark:text-zinc-100">{item.name}</div>
                      <div className="text-[11px] text-zinc-500 font-mono">{item.sku}</div>
                    </td>
                    <td className="p-4 text-xs text-zinc-600 dark:text-zinc-400">
                      {supplier?.name || 'Sin proveedor asignado'}
                    </td>
                    <td className="p-4 font-mono font-semibold text-xs">
                      {curStock} {item.unit}
                    </td>
                    <td className="p-4 font-mono text-xs text-zinc-500">
                      {item.minStock} {item.unit}
                    </td>
                    <td className="p-4 font-mono text-xs text-zinc-500">
                      ~{dailyConsumption} {item.unit}/día
                    </td>
                    <td className="p-4 text-right">
                      {suggestedQty > 0 ? (
                        <span className="font-mono font-black text-amber-600 dark:text-amber-400 bg-amber-500/10 px-2.5 py-1 rounded-lg">
                          + {suggestedQty} {item.unit}
                        </span>
                      ) : (
                        <span className="text-xs text-zinc-400">Abastecido</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Tab: Proveedores */}
      {activeSubTab === 'suppliers' && (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          {suppliers.length === 0 ? (
            <div className="col-span-full p-12 text-center text-xs text-zinc-400 bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-3xl">
              No hay proveedores registrados. Haz clic en "Nuevo Proveedor".
            </div>
          ) : (
            suppliers.map(sp => (
              <div key={sp.id} className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-3xl p-6 shadow-sm flex flex-col justify-between">
                <div>
                  <div className="flex items-start justify-between gap-2 mb-2">
                    <h4 className="font-bold text-zinc-900 dark:text-white text-base">
                      {sp.name}
                    </h4>
                    <span className="text-[11px] font-mono bg-zinc-100 dark:bg-zinc-800 px-2 py-0.5 rounded text-zinc-600 dark:text-zinc-400 whitespace-nowrap shrink-0">
                      {sp.leadDays}d entrega
                    </span>
                  </div>
                  <div className="space-y-1 text-xs text-zinc-500 mb-4 font-mono">
                    <div>RUC: {sp.ruc}</div>
                    <div>Tel: {sp.phone}</div>
                    <div>Email: {sp.email || '--'}</div>
                    <div>Contacto: {sp.contactPerson || '--'}</div>
                  </div>
                </div>

                <div className="pt-3 border-t border-zinc-100 dark:border-zinc-800 flex items-center justify-end gap-1.5">
                  <button
                    type="button"
                    onClick={() => handleOpenEditSupplier(sp)}
                    className="px-3 py-1.5 rounded-xl border border-zinc-200 dark:border-zinc-700 text-xs font-semibold text-zinc-700 dark:text-zinc-300 hover:bg-zinc-50 dark:hover:bg-zinc-800 flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors"
                  >
                    <Pencil className="w-3.5 h-3.5" />
                    Editar
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDeleteSupplierConfirm(sp)}
                    className="px-3 py-1.5 rounded-xl border border-rose-200 dark:border-rose-900/50 text-xs font-semibold text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/30 flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    Eliminar
                  </button>
                </div>
              </div>
            ))
          )}
        </div>
      )}

      {/* Modal: Crear / Editar Orden de Compra */}
      {isPOModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-3xl max-w-2xl w-full p-6 shadow-2xl max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-lg font-black text-zinc-900 dark:text-white">
                {editingPOId ? 'Editar Orden de Compra' : 'Nueva Orden de Compra'}
              </h3>
              <button
                type="button"
                onClick={() => setIsPOModalOpen(false)}
                className="p-1.5 rounded-xl text-zinc-400 hover:text-zinc-600 dark:hover:text-zinc-200"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-4 mb-6">
              <div>
                <label className="text-xs font-bold text-zinc-600 dark:text-zinc-400 block mb-1">Proveedor</label>
                <select
                  value={selectedSupplierId}
                  onChange={(e) => setSelectedSupplierId(e.target.value)}
                  className="w-full px-3 py-2 bg-zinc-50 dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 rounded-xl text-xs font-semibold"
                >
                  {suppliers.map(s => (
                    <option key={s.id} value={s.id}>{s.name} (RUC: {s.ruc})</option>
                  ))}
                </select>
              </div>

              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <label className="text-xs font-bold text-zinc-600 dark:text-zinc-400">Insumos Solicitados</label>
                  <button
                    type="button"
                    onClick={() => setPoLines(prev => [
                      ...prev,
                      { itemId: items[0]?.id || '', qty: 5, unitCost: items[0]?.costPerUnit || 1, receivedQty: 0 },
                    ])}
                    className="px-2.5 py-1 rounded-lg bg-amber-600 hover:bg-amber-700 text-white text-[11px] font-bold flex items-center gap-1 whitespace-nowrap shrink-0"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    Añadir Línea
                  </button>
                </div>

                {poLines.map((line, idx) => (
                  <div key={idx} className="grid grid-cols-12 gap-2 items-center">
                    <select
                      value={line.itemId}
                      onChange={(e) => {
                        const val = e.target.value;
                        const found = items.find(i => i.id === val);
                        setPoLines(prev => prev.map((l, i) => i === idx ? {
                          ...l,
                          itemId: val,
                          unitCost: found ? found.costPerUnit : l.unitCost,
                        } : l));
                      }}
                      className="col-span-6 px-2.5 py-2 bg-zinc-50 dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 rounded-xl text-xs font-medium"
                    >
                      {items.map(it => (
                        <option key={it.id} value={it.id}>{it.name} ({it.unit})</option>
                      ))}
                    </select>
                    <input
                      type="number"
                      step="0.5"
                      min="0.1"
                      placeholder="Cant."
                      value={line.qty}
                      onChange={(e) => {
                        const val = Number(e.target.value);
                        setPoLines(prev => prev.map((l, i) => i === idx ? { ...l, qty: val } : l));
                      }}
                      className="col-span-2 px-2.5 py-2 bg-zinc-50 dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 rounded-xl text-xs font-mono font-bold"
                    />
                    <input
                      type="number"
                      step="0.01"
                      min="0"
                      placeholder="S/ Unit"
                      value={line.unitCost}
                      onChange={(e) => {
                        const val = Number(e.target.value);
                        setPoLines(prev => prev.map((l, i) => i === idx ? { ...l, unitCost: val } : l));
                      }}
                      className="col-span-3 px-2.5 py-2 bg-zinc-50 dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 rounded-xl text-xs font-mono"
                    />
                    <button
                      type="button"
                      onClick={() => setPoLines(prev => prev.filter((_, i) => i !== idx))}
                      className="col-span-1 p-1.5 text-zinc-400 hover:text-rose-500 rounded-lg justify-self-center"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                ))}
              </div>

              <div>
                <label className="text-xs font-bold text-zinc-600 dark:text-zinc-400 block mb-1">Notas / Condiciones de Entrega</label>
                <input
                  type="text"
                  placeholder="ej. Entregar antes de las 10:00 AM en puerta de almacén..."
                  value={poNotes}
                  onChange={(e) => setPoNotes(e.target.value)}
                  className="w-full px-3 py-2 bg-zinc-50 dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 rounded-xl text-xs"
                />
              </div>

              <div className="p-3 rounded-2xl bg-zinc-50 dark:bg-zinc-800/60 flex items-center justify-between text-xs font-bold">
                <span className="text-zinc-500">Total Estimado de Orden:</span>
                <span className="font-mono text-base text-zinc-900 dark:text-white">S/ {poTotalEstimate.toFixed(2)}</span>
              </div>
            </div>

            <div className="flex items-center justify-end gap-3 pt-4 border-t border-zinc-200 dark:border-zinc-800">
              <button
                type="button"
                onClick={() => setIsPOModalOpen(false)}
                className="px-5 py-2.5 rounded-xl border border-zinc-200 dark:border-zinc-700 text-zinc-700 dark:text-zinc-300 font-semibold text-xs whitespace-nowrap shrink-0 transition-colors"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={handleSavePO}
                className="px-6 py-2.5 rounded-xl bg-amber-600 hover:bg-amber-700 text-white font-bold text-xs shadow-lg shadow-amber-600/20 whitespace-nowrap shrink-0 transition-all"
              >
                {editingPOId ? 'Guardar Cambios' : 'Emitir Orden de Compra'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal: Crear / Editar Proveedor */}
      {isSupplierModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-3xl max-w-lg w-full p-6 shadow-2xl">
            <h3 className="text-lg font-black text-zinc-900 dark:text-white mb-4">
              {editingSupplier.id ? 'Editar Proveedor' : 'Nuevo Proveedor Homologado'}
            </h3>

            <div className="space-y-3 mb-6">
              <div>
                <label className="text-xs text-zinc-500 block mb-1">Razón Social / Nombre</label>
                <input
                  type="text"
                  value={editingSupplier.name || ''}
                  onChange={(e) => setEditingSupplier(prev => ({ ...prev, name: e.target.value }))}
                  placeholder="ej. Distribuidora Lácteos del Sur S.A.C."
                  className="w-full px-3 py-2 bg-zinc-50 dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 rounded-xl text-xs font-semibold"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-xs text-zinc-500 block mb-1">RUC</label>
                  <input
                    type="text"
                    value={editingSupplier.ruc || ''}
                    onChange={(e) => setEditingSupplier(prev => ({ ...prev, ruc: e.target.value }))}
                    className="w-full px-3 py-2 bg-zinc-50 dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 rounded-xl text-xs font-mono"
                  />
                </div>
                <div>
                  <label className="text-xs text-zinc-500 block mb-1">Teléfono</label>
                  <input
                    type="text"
                    value={editingSupplier.phone || ''}
                    onChange={(e) => setEditingSupplier(prev => ({ ...prev, phone: e.target.value }))}
                    className="w-full px-3 py-2 bg-zinc-50 dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 rounded-xl text-xs font-mono"
                  />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-xs text-zinc-500 block mb-1">Persona de Contacto</label>
                  <input
                    type="text"
                    value={editingSupplier.contactPerson || ''}
                    onChange={(e) => setEditingSupplier(prev => ({ ...prev, contactPerson: e.target.value }))}
                    className="w-full px-3 py-2 bg-zinc-50 dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 rounded-xl text-xs"
                  />
                </div>
                <div>
                  <label className="text-xs text-zinc-500 block mb-1">Días de Entrega (Lead Time)</label>
                  <input
                    type="number"
                    min="0"
                    value={editingSupplier.leadDays ?? 2}
                    onChange={(e) => setEditingSupplier(prev => ({ ...prev, leadDays: Number(e.target.value) }))}
                    className="w-full px-3 py-2 bg-zinc-50 dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 rounded-xl text-xs font-mono font-bold"
                  />
                </div>
              </div>
              <div>
                <label className="text-xs text-zinc-500 block mb-1">Email</label>
                <input
                  type="email"
                  value={editingSupplier.email || ''}
                  onChange={(e) => setEditingSupplier(prev => ({ ...prev, email: e.target.value }))}
                  className="w-full px-3 py-2 bg-zinc-50 dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 rounded-xl text-xs"
                />
              </div>
            </div>

            <div className="flex items-center justify-end gap-3 pt-4 border-t border-zinc-200 dark:border-zinc-800">
              <button
                type="button"
                onClick={() => setIsSupplierModalOpen(false)}
                className="px-5 py-2.5 rounded-xl border border-zinc-200 dark:border-zinc-700 text-zinc-700 dark:text-zinc-300 font-semibold text-xs whitespace-nowrap shrink-0 transition-colors"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={handleSaveSupplier}
                className="px-6 py-2.5 rounded-xl bg-amber-600 hover:bg-amber-700 text-white font-bold text-xs shadow-lg shadow-amber-600/20 whitespace-nowrap shrink-0 transition-all"
              >
                Guardar Proveedor
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal: Recepción de Orden de Compra */}
      {receivingPO && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-3xl max-w-2xl w-full p-6 shadow-2xl">
            <h3 className="text-lg font-black text-zinc-900 dark:text-white mb-1">
              Recepción de Mercadería: {receivingPO.number}
            </h3>
            <p className="text-xs text-zinc-500 mb-4">
              Ingresa las cantidades reales recibidas en almacén y registra fechas de vencimiento para generar lotes FEFO automáticos.
            </p>

            <div className="space-y-4 max-h-[60vh] overflow-y-auto mb-6 pr-2">
              {receiveLines.map((line, idx) => {
                const item = items.find(i => i.id === line.itemId);
                return (
                  <div key={idx} className="p-4 rounded-2xl bg-zinc-50 dark:bg-zinc-800/50 border border-zinc-200 dark:border-zinc-700 space-y-3">
                    <div className="font-semibold text-sm text-zinc-900 dark:text-white">
                      {item?.name} ({item?.unit})
                    </div>
                    <div className="grid grid-cols-3 gap-3">
                      <div>
                        <label className="text-[11px] text-zinc-500 block mb-1">Cant. Recibida</label>
                        <input
                          type="number"
                          step="0.01"
                          value={line.receivedQty}
                          onChange={(e) => {
                            const val = Number(e.target.value);
                            setReceiveLines(prev => prev.map((l, i) => i === idx ? { ...l, receivedQty: val } : l));
                          }}
                          className="w-full px-3 py-2 bg-white dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 rounded-xl text-xs font-mono font-bold"
                        />
                      </div>
                      <div>
                        <label className="text-[11px] text-zinc-500 block mb-1">Costo Unitario Real</label>
                        <input
                          type="number"
                          step="0.01"
                          value={line.unitCost}
                          onChange={(e) => {
                            const val = Number(e.target.value);
                            setReceiveLines(prev => prev.map((l, i) => i === idx ? { ...l, unitCost: val } : l));
                          }}
                          className="w-full px-3 py-2 bg-white dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 rounded-xl text-xs font-mono font-bold"
                        />
                      </div>
                      <div>
                        <label className="text-[11px] text-zinc-500 block mb-1">Fecha Vence (Lote)</label>
                        <M3DatePicker
                          value={line.expiresAt || ''}
                          onChange={(val) => {
                            setReceiveLines(prev => prev.map((l, i) => i === idx ? { ...l, expiresAt: val } : l));
                          }}
                          allowClear
                          ariaLabel="Fecha Vence (Lote)"
                          className="w-full inline-flex items-center justify-between gap-2 px-3 py-2 bg-white dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 rounded-xl text-xs font-mono text-zinc-900 dark:text-white"
                        />
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>

            <div className="flex items-center justify-end gap-3 pt-4 border-t border-zinc-200 dark:border-zinc-800">
              <button
                type="button"
                onClick={() => setReceivingPO(null)}
                className="px-5 py-2.5 rounded-xl border border-zinc-200 dark:border-zinc-700 text-zinc-700 dark:text-zinc-300 font-semibold text-xs whitespace-nowrap shrink-0 transition-colors"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={handleConfirmReceive}
                className="px-6 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs shadow-lg shadow-emerald-600/20 whitespace-nowrap shrink-0 transition-all"
              >
                Confirmar Ingreso a Almacén
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
