import React, { useState, useMemo, useEffect } from 'react';
import { useInventory } from '../../context/InventoryContext';
import { useOrderCatalog } from '../../context/OrderCatalogContext';
import { useSettings } from '../../context/SettingsContext';
import { useRBAC } from '../../context/RBACContext';
import { resolveRecipeLines } from '../../utils/inventoryEngine';
import { InventoryItem, InventoryLot, WasteReason } from '../../types/inventory';
import { LabelDesigner } from '../inventory/LabelDesigner';
import {
  ChefHat,
  Sparkles,
  BookOpen,
  TrendingDown,
  ThermometerSnowflake,
  BellRing,
  ClipboardList,
  Flame,
  Plus,
  Trash2,
  Pencil,
  Printer,
  Check,
  Clock,
  Play,
  Pause,
  RotateCcw,
  AlertTriangle,
  PackageOpen,
  Search,
  CheckCircle2,
  X,
} from 'lucide-react';

type KitchenStationTab = 'production' | 'recipes' | 'waste' | 'freshness' | 'restock' | 'checklist';

interface PrepFormula {
  id: string;
  name: string;
  preparedItemId: string;
  baseQty: number;
  shelfLifeDays: number;
  notes?: string;
  ingredients: { itemId: string; qtyPerBase: number }[];
}

interface KitchenTimer {
  id: string;
  label: string;
  totalSeconds: number;
  remainingSeconds: number;
  running: boolean;
}

interface KitchenRestockRequest {
  id: string;
  tenantId: string;
  itemId: string;
  qty: number;
  urgency: 'urgente' | 'normal';
  status: 'pendiente' | 'recibido';
  note?: string;
  requestedBy: string;
  createdAt: string;
}

interface ShiftCheckItem {
  id: string;
  shift: 'apertura' | 'cierre';
  label: string;
  done: boolean;
  doneBy?: string;
  doneAt?: string;
}

const STORAGE_FORMULAS_KEY = 'kh_kitchen_prep_formulas_v1';
const STORAGE_RESTOCK_KEY = 'kh_kitchen_restock_requests_v1';
const STORAGE_CHECKLIST_PREFIX = 'kh_kitchen_checklist_v1';

const DEFAULT_FORMULAS: PrepFormula[] = [
  {
    id: 'form-masa-biga',
    name: 'Masa Biga 48h (Bollos)',
    preparedItemId: 'item-masa-madre-preparada',
    baseQty: 10,
    shelfLifeDays: 3,
    notes: 'Fermentación 48h en cámara fría a 4°C',
    ingredients: [
      { itemId: 'item-harina-00', qtyPerBase: 2.2 },
    ],
  },
];

const DEFAULT_CHECKLIST: ShiftCheckItem[] = [
  { id: 'chk-ap-1', shift: 'apertura', label: 'Precalentar horno de piedra a 320°C', done: false },
  { id: 'chk-ap-2', shift: 'apertura', label: 'Verificar temperatura de cámara fría (2°C - 4°C)', done: false },
  { id: 'chk-ap-3', shift: 'apertura', label: 'Revisar fermentación y vencimiento de bollos de masa', done: false },
  { id: 'chk-ap-4', shift: 'apertura', label: 'Porcionar queso Fior di Latte y toppings en línea fría', done: false },
  { id: 'chk-ap-5', shift: 'apertura', label: 'Verificar stock de cajas y empaques en estación de corte', done: false },
  { id: 'chk-ci-1', shift: 'cierre', label: 'Etiquetar con fecha FEFO masas y salsas sobrantes', done: false },
  { id: 'chk-ci-2', shift: 'cierre', label: 'Registrar todas las mermas ocurridas en el turno', done: false },
  { id: 'chk-ci-3', shift: 'cierre', label: 'Limpiar piedra del horno y mesón de estirado', done: false },
  { id: 'chk-ci-4', shift: 'cierre', label: 'Cerrar válvula general de gas y apagar equipos', done: false },
];

const WASTE_CAUSES: { id: WasteReason; label: string; emoji: string }[] = [
  { id: 'error_cocina', label: 'Quemada / Error Cocina', emoji: '🔥' },
  { id: 'caducidad', label: 'Vencida / Mal estado', emoji: '⏳' },
  { id: 'rotura', label: 'Caída / Rotura', emoji: '💥' },
  { id: 'temperatura', label: 'Cadena de frío', emoji: '❄️' },
  { id: 'devolucion', label: 'Devolución cliente', emoji: '↩️' },
  { id: 'otro', label: 'Otro motivo', emoji: '📝' },
];

export interface KitchenStationViewProps {
  onOpenKDS?: () => void;
}

export const KitchenStationView: React.FC<KitchenStationViewProps> = ({ onOpenKDS }) => {
  const {
    items,
    lots,
    movements,
    recipes,
    getItemStock,
    getExpiringLotsSummary,
    registerMovement,
    deleteMovement,
    updateLot,
    registerProductionBatch,
  } = useInventory();
  const { products, orders } = useOrderCatalog();
  const { activeTenant, customization, dispatchToast, openNoticeModal } = useSettings();
  const { currentUser } = useRBAC();

  const activeTenantId = activeTenant?.id || 'tenant-1';
  const cookName = currentUser?.name || 'Cocinero en Turno';
  const todayKey = new Date().toISOString().slice(0, 10);

  const [activeTab, setActiveTab] = useState<KitchenStationTab>('production');
  const [labelModalData, setLabelModalData] = useState<{ item: InventoryItem; lot?: InventoryLot } | null>(null);

  // ---- 1. PRODUCTION FORMULAS & TIMERS ----
  const [formulas, setFormulas] = useState<PrepFormula[]>(() => {
    try {
      const raw = localStorage.getItem(STORAGE_FORMULAS_KEY);
      return raw ? JSON.parse(raw) : DEFAULT_FORMULAS;
    } catch {
      return DEFAULT_FORMULAS;
    }
  });

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_FORMULAS_KEY, JSON.stringify(formulas));
    } catch { /* ignore */ }
  }, [formulas]);

  const [selectedFormulaId, setSelectedFormulaId] = useState<string>(formulas[0]?.id || '');
  const [targetBatchQty, setTargetBatchQty] = useState<number>(20);
  const [batchNotes, setBatchNotes] = useState('');

  // Create/Edit Formula Modal
  const [isFormulaModalOpen, setIsFormulaModalOpen] = useState(false);
  const [editingFormula, setEditingFormula] = useState<Partial<PrepFormula>>({});

  // Kitchen Timers
  const [timers, setTimers] = useState<KitchenTimer[]>([]);
  const [customTimerLabel, setCustomTimerLabel] = useState('');
  const [customTimerMin, setCustomTimerMin] = useState(30);

  useEffect(() => {
    const hasRunning = timers.some(t => t.running && t.remainingSeconds > 0);
    if (!hasRunning) return;
    const interval = window.setInterval(() => {
      setTimers(prev => prev.map(t => {
        if (!t.running) return t;
        if (t.remainingSeconds <= 1) {
          dispatchToast('⏰ Temporizador Finalizado', `Listo: ${t.label}`, 'warning');
          return { ...t, remainingSeconds: 0, running: false };
        }
        return { ...t, remainingSeconds: t.remainingSeconds - 1 };
      }));
    }, 1000);
    return () => window.clearInterval(interval);
  }, [timers, dispatchToast]);

  const addTimer = (label: string, minutes: number) => {
    const secs = Math.max(1, Math.round(minutes * 60));
    setTimers(prev => [
      { id: `tmr-${Date.now()}`, label, totalSeconds: secs, remainingSeconds: secs, running: true },
      ...prev,
    ]);
  };

  const formatTimer = (secs: number) => {
    const h = Math.floor(secs / 3600);
    const m = Math.floor((secs % 3600) / 60);
    const s = secs % 60;
    if (h > 0) return `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
    return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  };

  // ---- 2. RECETARIO (NO COSTS) ----
  const [recipeSearch, setRecipeSearch] = useState('');
  const [selectedSizeByProduct, setSelectedSizeByProduct] = useState<Record<string, string>>({});

  // ---- 3. MERMA EN 2 TOQUES ----
  const [wasteSearch, setWasteSearch] = useState('');
  const [wasteItemId, setWasteItemId] = useState<string>(items[0]?.id || '');
  const [wasteQty, setWasteQty] = useState<number>(1);
  const [wasteReason, setWasteReason] = useState<WasteReason>('error_cocina');
  const [wasteNote, setWasteNote] = useState('');

  // ---- 5. PEDIDO RAPIDO A ALMACEN ----
  const [restockRequests, setRestockRequests] = useState<KitchenRestockRequest[]>(() => {
    try {
      const raw = localStorage.getItem(STORAGE_RESTOCK_KEY);
      return raw ? JSON.parse(raw) : [];
    } catch {
      return [];
    }
  });

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_RESTOCK_KEY, JSON.stringify(restockRequests));
    } catch { /* ignore */ }
  }, [restockRequests]);

  const [restockItemId, setRestockItemId] = useState<string>(items[0]?.id || '');
  const [restockQty, setRestockQty] = useState<number>(5);
  const [restockUrgency, setRestockUrgency] = useState<'urgente' | 'normal'>('urgente');
  const [restockNote, setRestockNote] = useState('');

  // ---- 6. CHECKLIST DE TURNO ----
  const checklistStorageKey = `${STORAGE_CHECKLIST_PREFIX}_${activeTenantId}_${todayKey}`;
  const [checklist, setChecklist] = useState<ShiftCheckItem[]>(() => {
    try {
      const raw = localStorage.getItem(checklistStorageKey);
      return raw ? JSON.parse(raw) : DEFAULT_CHECKLIST;
    } catch {
      return DEFAULT_CHECKLIST;
    }
  });

  useEffect(() => {
    try {
      const raw = localStorage.getItem(checklistStorageKey);
      setChecklist(raw ? JSON.parse(raw) : DEFAULT_CHECKLIST);
    } catch {
      setChecklist(DEFAULT_CHECKLIST);
    }
  }, [checklistStorageKey]);

  const saveChecklist = (next: ShiftCheckItem[]) => {
    setChecklist(next);
    try {
      localStorage.setItem(checklistStorageKey, JSON.stringify(next));
    } catch { /* ignore */ }
  };

  const [activeShift, setActiveShift] = useState<'apertura' | 'cierre'>('apertura');
  const [newTaskLabel, setNewTaskLabel] = useState('');

  // Computed helpers
  const activeFormula = formulas.find(f => f.id === selectedFormulaId) || formulas[0];
  const activeKdsCount = useMemo(
    () => orders.filter(o => o.status === 'recibido' || o.status === 'en_cocina' || o.status === 'en_horno').length,
    [orders]
  );

  const expiringSummary = getExpiringLotsSummary();
  const urgentLotsCount = expiringSummary.expired.length + expiringSummary.today.length + expiringSummary.in1Day.length;

  const scopedLots = useMemo(() => {
    return lots
      .filter(l => l.tenantId === activeTenantId && l.quantity > 0)
      .sort((a, b) => {
        if (!a.expiresAt) return 1;
        if (!b.expiresAt) return -1;
        return new Date(a.expiresAt).getTime() - new Date(b.expiresAt).getTime();
      });
  }, [lots, activeTenantId]);

  const todayWasteMovements = useMemo(() => {
    return movements.filter(
      m => m.tenantId === activeTenantId && m.type === 'merma' && m.createdAt.slice(0, 10) === todayKey
    );
  }, [movements, activeTenantId, todayKey]);

  const scopedRestockRequests = useMemo(
    () => restockRequests.filter(r => r.tenantId === activeTenantId),
    [restockRequests, activeTenantId]
  );

  const lowStockItems = useMemo(
    () => items.filter(i => getItemStock(i.id) <= i.minStock),
    [items, getItemStock]
  );

  const pendingRestockCount = scopedRestockRequests.filter(r => r.status === 'pendiente').length;

  // Handlers
  const handleRunFormulaProduction = () => {
    if (!activeFormula) return;
    const preparedItem = items.find(i => i.id === activeFormula.preparedItemId);
    if (!preparedItem) {
      dispatchToast('Fórmula sin Insumo', 'Edita la fórmula y asigna el producto preparado.', 'error');
      return;
    }
    const ratio = targetBatchQty / Math.max(1, activeFormula.baseQty);
    const ingredientLines = activeFormula.ingredients.map(ing => ({
      itemId: ing.itemId,
      qty: Math.round(ing.qtyPerBase * ratio * 1000) / 1000,
    }));

    const newLot = registerProductionBatch({
      preparedItemId: preparedItem.id,
      producedQty: targetBatchQty,
      shelfLifeDays: activeFormula.shelfLifeDays,
      ingredientLines,
      notes: batchNotes.trim() || activeFormula.notes,
    });

    setBatchNotes('');
    setLabelModalData({ item: preparedItem, lot: newLot });
  };

  const handleOpenNewFormula = () => {
    const prepCandidate = items.find(i => i.isPrepared) || items[0];
    const rawCandidate = items.find(i => !i.isPrepared) || items[0];
    setEditingFormula({
      name: '',
      preparedItemId: prepCandidate?.id || '',
      baseQty: 10,
      shelfLifeDays: prepCandidate?.shelfLifeDays || 3,
      notes: '',
      ingredients: rawCandidate ? [{ itemId: rawCandidate.id, qtyPerBase: 1 }] : [],
    });
    setIsFormulaModalOpen(true);
  };

  const handleSaveFormula = () => {
    if (!editingFormula.name?.trim() || !editingFormula.preparedItemId) {
      dispatchToast('Datos Incompletos', 'Ingresa un nombre y selecciona el producto preparado.', 'error');
      return;
    }
    const saved: PrepFormula = {
      id: editingFormula.id || `form-${Date.now()}`,
      name: editingFormula.name.trim(),
      preparedItemId: editingFormula.preparedItemId,
      baseQty: Math.max(1, Number(editingFormula.baseQty) || 10),
      shelfLifeDays: Math.max(1, Number(editingFormula.shelfLifeDays) || 3),
      notes: editingFormula.notes?.trim() || undefined,
      ingredients: (editingFormula.ingredients || []).filter(i => i.itemId && i.qtyPerBase > 0),
    };
    setFormulas(prev => {
      const idx = prev.findIndex(f => f.id === saved.id);
      if (idx >= 0) {
        const copy = [...prev];
        copy[idx] = saved;
        return copy;
      }
      return [...prev, saved];
    });
    setSelectedFormulaId(saved.id);
    setIsFormulaModalOpen(false);
    dispatchToast('Fórmula Guardada', `"${saved.name}" lista para producción rápida.`, 'success');
  };

  const handleDeleteFormula = (formula: PrepFormula) => {
    openNoticeModal({
      title: 'Eliminar Fórmula de Cocina',
      message: `¿Seguro que deseas eliminar la fórmula "${formula.name}"?`,
      tone: 'danger',
      confirmLabel: 'Eliminar',
      cancelLabel: 'Cancelar',
      onConfirm: () => {
        setFormulas(prev => prev.filter(f => f.id !== formula.id));
        dispatchToast('Fórmula Eliminada', `Se eliminó "${formula.name}".`, 'info');
      },
    });
  };

  const handleRegisterQuickWaste = () => {
    const itm = items.find(i => i.id === wasteItemId);
    if (!itm || wasteQty <= 0) {
      dispatchToast('Selecciona Insumo y Cantidad', 'Verifica el insumo y una cantidad mayor a cero.', 'error');
      return;
    }
    registerMovement({
      itemId: itm.id,
      type: 'merma',
      quantity: -Math.abs(wasteQty),
      wasteReason,
      note: wasteNote.trim() || `Merma rápida en cocina (${WASTE_CAUSES.find(c => c.id === wasteReason)?.label})`,
    });
    dispatchToast('Merma Registrada', `-${wasteQty} ${itm.unit} de ${itm.name}`, 'warning');
    setWasteNote('');
  };

  const handleMarkLotOpened = (lot: InventoryLot, hours = 48) => {
    const itm = items.find(i => i.id === lot.itemId);
    const newExp = new Date(Date.now() + hours * 60 * 60 * 1000).toISOString();
    openNoticeModal({
      title: 'Marcar Envase Abierto (Vida Útil Secundaria)',
      message: `¿Recalcular vencimiento del lote ${lot.code} (${itm?.name || ''}) a ${hours} horas desde ahora e imprimir etiqueta?`,
      tone: 'info',
      confirmLabel: `Abrir (${hours}h)`,
      cancelLabel: 'Cancelar',
      onConfirm: () => {
        updateLot(lot.id, {
          expiresAt: newExp,
          batchNotes: `Abierto por ${cookName} (${new Date().toLocaleTimeString()})`,
        });
        if (itm) {
          setLabelModalData({ item: itm, lot: { ...lot, expiresAt: newExp } });
        }
      },
    });
  };

  const handleWasteLot = (lot: InventoryLot) => {
    const itm = items.find(i => i.id === lot.itemId);
    openNoticeModal({
      title: 'Mermar Lote de Cámara Fría',
      message: `¿Dar de baja los ${lot.quantity} ${itm?.unit || ''} restantes del lote ${lot.code} (${itm?.name || ''}) por caducidad?`,
      tone: 'warning',
      confirmLabel: 'Mermar Lote',
      cancelLabel: 'Cancelar',
      onConfirm: () => {
        registerMovement({
          itemId: lot.itemId,
          type: 'merma',
          quantity: -lot.quantity,
          unitCost: lot.unitCost,
          lotId: lot.id,
          wasteReason: 'caducidad',
          note: `Baja desde Estación de Cocina (${lot.code})`,
          tenantId: lot.tenantId,
        });
        dispatchToast('Lote Dado de Baja', `${lot.code} registrado como merma.`, 'info');
      },
    });
  };

  const handleCreateRestockRequest = (itemIdOverride?: string, qtyOverride?: number, urgencyOverride?: 'urgente' | 'normal') => {
    const targetId = itemIdOverride || restockItemId;
    const itm = items.find(i => i.id === targetId);
    if (!itm) return;
    const qtyVal = qtyOverride ?? restockQty;
    const req: KitchenRestockRequest = {
      id: `req-${Date.now()}`,
      tenantId: activeTenantId,
      itemId: itm.id,
      qty: Math.max(0.1, qtyVal),
      urgency: urgencyOverride || restockUrgency,
      status: 'pendiente',
      note: itemIdOverride ? 'Stock bajo en estación de cocina' : (restockNote.trim() || undefined),
      requestedBy: cookName,
      createdAt: new Date().toISOString(),
    };
    setRestockRequests(prev => [req, ...prev]);
    setRestockNote('');
    dispatchToast('Pedido Enviado a Almacén', `Se solicitó ${req.qty} ${itm.unit} de ${itm.name}.`, 'success');
  };

  const handleMarkRestockReceived = (req: KitchenRestockRequest) => {
    const itm = items.find(i => i.id === req.itemId);
    setRestockRequests(prev => prev.map(r => r.id === req.id ? { ...r, status: 'recibido' } : r));
    dispatchToast('Reposición Recibida', `${itm?.name || 'Insumo'} marcado como abastecido en cocina.`, 'success');
  };

  const handleDeleteRestock = (req: KitchenRestockRequest) => {
    const itm = items.find(i => i.id === req.itemId);
    openNoticeModal({
      title: 'Eliminar Solicitud',
      message: `¿Eliminar el pedido de reposición de "${itm?.name || 'Insumo'}"?`,
      tone: 'danger',
      confirmLabel: 'Eliminar',
      cancelLabel: 'Cancelar',
      onConfirm: () => {
        setRestockRequests(prev => prev.filter(r => r.id !== req.id));
      },
    });
  };

  const handleToggleCheck = (taskId: string) => {
    saveChecklist(checklist.map(c => c.id === taskId ? {
      ...c,
      done: !c.done,
      doneBy: !c.done ? cookName : undefined,
      doneAt: !c.done ? new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : undefined,
    } : c));
  };

  const handleAddChecklistTask = () => {
    if (!newTaskLabel.trim()) return;
    const task: ShiftCheckItem = {
      id: `chk-${Date.now()}`,
      shift: activeShift,
      label: newTaskLabel.trim(),
      done: false,
    };
    saveChecklist([...checklist, task]);
    setNewTaskLabel('');
  };

  const handleDeleteChecklistTask = (task: ShiftCheckItem) => {
    openNoticeModal({
      title: 'Eliminar Tarea del Turno',
      message: `¿Eliminar "${task.label}" del checklist de ${task.shift}?`,
      tone: 'danger',
      confirmLabel: 'Eliminar',
      cancelLabel: 'Cancelar',
      onConfirm: () => saveChecklist(checklist.filter(c => c.id !== task.id)),
    });
  };

  const shiftTasks = checklist.filter(c => c.shift === activeShift);
  const shiftDoneCount = shiftTasks.filter(c => c.done).length;
  const shiftProgress = shiftTasks.length > 0 ? Math.round((shiftDoneCount / shiftTasks.length) * 100) : 0;

  return (
    <div className="w-full space-y-4">
      {/* Header táctil */}
      <div className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-2xl px-4 py-3.5 shadow-sm flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <div
            className="p-2.5 rounded-2xl text-white shrink-0 shadow-sm"
            style={{ backgroundColor: customization.primaryColor }}
          >
            <ChefHat className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <h1 className="text-base sm:text-lg font-black text-zinc-900 dark:text-white truncate">
              Estación de Cocina
            </h1>
            <p className="text-xs text-zinc-500 dark:text-zinc-400 truncate">
              Turno: <span className="font-semibold text-zinc-700 dark:text-zinc-200">{cookName}</span> • {activeTenant?.name || 'Sucursal Principal'}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {onOpenKDS && (
            <button
              type="button"
              onClick={onOpenKDS}
              className="px-3.5 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold flex items-center gap-1.5 shadow-sm whitespace-nowrap shrink-0 transition-colors"
            >
              <Flame className="w-4 h-4" />
              Ir a Cocina KDS {activeKdsCount > 0 ? `(${activeKdsCount})` : ''}
            </button>
          )}
        </div>
      </div>

      {/* Tactile Navigation Tabs */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2">
        {[
          { id: 'production', label: 'Producción & Timers', icon: Sparkles, badge: timers.filter(t => t.running).length || undefined },
          { id: 'recipes', label: 'Recetario Gramajes', icon: BookOpen },
          { id: 'waste', label: 'Merma en 2 Toques', icon: TrendingDown, badge: todayWasteMovements.length || undefined },
          { id: 'freshness', label: 'Cámara Fría FEFO', icon: ThermometerSnowflake, badge: urgentLotsCount || undefined, alert: urgentLotsCount > 0 },
          { id: 'restock', label: 'Pedir a Almacén', icon: BellRing, badge: pendingRestockCount || undefined },
          { id: 'checklist', label: 'Checklist Turno', icon: ClipboardList, badge: `${shiftProgress}%` },
        ].map(tab => {
          const Icon = tab.icon;
          const isActive = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id as KitchenStationTab)}
              className={`p-3 rounded-2xl border text-left flex items-center justify-between gap-2 transition-all ${
                isActive
                  ? 'text-white border-transparent shadow-md'
                  : 'bg-white dark:bg-zinc-900 border-zinc-200 dark:border-zinc-800 text-zinc-700 dark:text-zinc-300 hover:bg-zinc-50 dark:hover:bg-zinc-800'
              }`}
              style={isActive ? { backgroundColor: customization.primaryColor } : undefined}
            >
              <div className="flex items-center gap-2 min-w-0">
                <Icon className="w-4 h-4 shrink-0" />
                <span className="text-xs font-bold truncate">{tab.label}</span>
              </div>
              {tab.badge !== undefined && (
                <span className={`text-[10px] font-mono font-bold px-1.5 py-0.5 rounded-full shrink-0 ${
                  isActive
                    ? 'bg-white/20 text-white'
                    : tab.alert
                    ? 'bg-rose-500/15 text-rose-600 dark:text-rose-400'
                    : 'bg-zinc-100 dark:bg-zinc-800 text-zinc-600 dark:text-zinc-300'
                }`}>
                  {tab.badge}
                </span>
              )}
            </button>
          );
        })}
      </div>

      {/* 1. PRODUCCIÓN RÁPIDA & TEMPORIZADORES */}
      {activeTab === 'production' && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
          {/* Escalador de Producción */}
          <div className="lg:col-span-2 bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-3xl p-5 shadow-sm space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-base font-black text-zinc-900 dark:text-white flex items-center gap-2">
                <Sparkles className="w-5 h-5 text-purple-500" />
                Producción Rápida de Masas y Salsas
              </h2>
              <button
                type="button"
                onClick={handleOpenNewFormula}
                className="px-3 py-1.5 rounded-xl border border-zinc-200 dark:border-zinc-700 text-xs font-bold text-zinc-700 dark:text-zinc-200 hover:bg-zinc-50 dark:hover:bg-zinc-800 flex items-center gap-1.5 whitespace-nowrap shrink-0"
              >
                <Plus className="w-3.5 h-3.5" />
                Nueva Fórmula
              </button>
            </div>

            {/* Formula Selector Cards */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {formulas.map(f => {
                const selected = activeFormula?.id === f.id;
                const prep = items.find(i => i.id === f.preparedItemId);
                return (
                  <div
                    key={f.id}
                    onClick={() => setSelectedFormulaId(f.id)}
                    className={`p-3.5 rounded-2xl border cursor-pointer transition-all flex items-start justify-between gap-2 ${
                      selected
                        ? 'border-purple-500 bg-purple-500/10 ring-1 ring-purple-500/40'
                        : 'border-zinc-200 dark:border-zinc-800 hover:bg-zinc-50 dark:hover:bg-zinc-800/50'
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="font-bold text-sm text-zinc-900 dark:text-white truncate">{f.name}</div>
                      <div className="text-[11px] text-zinc-500">
                        Base: {f.baseQty} {prep?.unit || 'und'} • Vida útil: {f.shelfLifeDays}d
                      </div>
                    </div>
                    <div className="flex items-center gap-1 shrink-0" onClick={e => e.stopPropagation()}>
                      <button
                        type="button"
                        title="Editar fórmula"
                        onClick={() => {
                          setEditingFormula({ ...f, ingredients: f.ingredients.map(i => ({ ...i })) });
                          setIsFormulaModalOpen(true);
                        }}
                        className="p-1.5 rounded-lg text-zinc-400 hover:text-blue-600"
                      >
                        <Pencil className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        title="Eliminar fórmula"
                        onClick={() => handleDeleteFormula(f)}
                        className="p-1.5 rounded-lg text-zinc-400 hover:text-rose-600"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>

            {activeFormula && (
              <div className="space-y-4 pt-2 border-t border-zinc-100 dark:border-zinc-800">
                <div>
                  <label className="text-xs font-bold text-zinc-600 dark:text-zinc-400 block mb-2">
                    ¿Cuánto vas a preparar hoy? ({items.find(i => i.id === activeFormula.preparedItemId)?.unit || 'und'})
                  </label>
                  <div className="flex flex-wrap items-center gap-2">
                    {[10, 20, 30, 50, 80, 100].map(preset => (
                      <button
                        key={preset}
                        type="button"
                        onClick={() => setTargetBatchQty(preset)}
                        className={`px-4 py-2.5 rounded-xl font-mono font-black text-sm transition-all whitespace-nowrap shrink-0 ${
                          targetBatchQty === preset
                            ? 'bg-purple-600 text-white shadow-sm'
                            : 'bg-zinc-100 dark:bg-zinc-800 text-zinc-700 dark:text-zinc-300 hover:bg-zinc-200 dark:hover:bg-zinc-700'
                        }`}
                      >
                        {preset}
                      </button>
                    ))}
                    <input
                      type="number"
                      min="1"
                      value={targetBatchQty}
                      onChange={e => setTargetBatchQty(Math.max(1, Number(e.target.value)))}
                      className="w-24 px-3 py-2.5 bg-zinc-50 dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 rounded-xl text-sm font-mono font-black text-center"
                    />
                  </div>
                </div>

                {/* Scaled Ingredients Preview (No costs!) */}
                <div className="p-4 rounded-2xl bg-zinc-50 dark:bg-zinc-800/50 border border-zinc-200 dark:border-zinc-800 space-y-2">
                  <div className="text-xs font-bold text-zinc-700 dark:text-zinc-300">
                    Ingredientes exactos para esta tanda:
                  </div>
                  {activeFormula.ingredients.map((ing, idx) => {
                    const raw = items.find(i => i.id === ing.itemId);
                    const needed = Math.round((ing.qtyPerBase * (targetBatchQty / Math.max(1, activeFormula.baseQty))) * 100) / 100;
                    const available = raw ? getItemStock(raw.id) : 0;
                    const lack = available < needed;
                    return (
                      <div key={idx} className="flex items-center justify-between text-xs py-1 border-b last:border-b-0 border-zinc-200/60 dark:border-zinc-700/50">
                        <span className="font-semibold text-zinc-800 dark:text-zinc-200">{raw?.name || 'Insumo'}</span>
                        <div className="flex items-center gap-2 font-mono">
                          <span className="font-black text-sm text-purple-600 dark:text-purple-400">
                            {needed} {raw?.unit}
                          </span>
                          <span className={`text-[10px] px-2 py-0.5 rounded-full font-bold ${
                            lack ? 'bg-rose-500/15 text-rose-600' : 'bg-emerald-500/15 text-emerald-600'
                          }`}>
                            Stock: {available}
                          </span>
                        </div>
                      </div>
                    );
                  })}
                </div>

                <input
                  type="text"
                  placeholder="Nota rápida del maestro pizzero (opcional)..."
                  value={batchNotes}
                  onChange={e => setBatchNotes(e.target.value)}
                  className="w-full px-3.5 py-2.5 bg-zinc-50 dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 rounded-xl text-xs"
                />

                <button
                  type="button"
                  onClick={handleRunFormulaProduction}
                  className="w-full py-3.5 bg-purple-600 hover:bg-purple-700 text-white font-black text-sm rounded-2xl shadow-lg shadow-purple-600/20 flex items-center justify-center gap-2 whitespace-nowrap shrink-0 transition-all"
                >
                  <Sparkles className="w-4 h-4" />
                  Registrar Tanda ({targetBatchQty}) &amp; Imprimir Etiqueta FEFO
                </button>
              </div>
            )}
          </div>

          {/* Temporizadores de Cocina */}
          <div className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-3xl p-5 shadow-sm space-y-4">
            <h3 className="text-sm font-black text-zinc-900 dark:text-white flex items-center gap-2">
              <Clock className="w-4 h-4 text-amber-500" />
              Temporizadores de Cocina
            </h3>

            <div className="grid grid-cols-2 gap-2">
              {[
                { label: 'Horno 5m', min: 5 },
                { label: 'Salsa 20m', min: 20 },
                { label: 'Reposo Masa 30m', min: 30 },
                { label: 'Fermentación 2h', min: 120 },
              ].map(p => (
                <button
                  key={p.label}
                  type="button"
                  onClick={() => addTimer(p.label, p.min)}
                  className="p-2.5 rounded-xl bg-amber-500/10 hover:bg-amber-500/20 text-amber-700 dark:text-amber-300 text-xs font-bold transition-colors text-center"
                >
                  + {p.label}
                </button>
              ))}
            </div>

            <div className="flex items-center gap-1.5">
              <input
                type="text"
                placeholder="Nombre..."
                value={customTimerLabel}
                onChange={e => setCustomTimerLabel(e.target.value)}
                className="flex-1 px-2.5 py-2 bg-zinc-50 dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 rounded-xl text-xs"
              />
              <input
                type="number"
                min="1"
                value={customTimerMin}
                onChange={e => setCustomTimerMin(Number(e.target.value))}
                className="w-16 px-2 py-2 bg-zinc-50 dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 rounded-xl text-xs font-mono font-bold text-center"
              />
              <button
                type="button"
                onClick={() => {
                  addTimer(customTimerLabel.trim() || `Timer ${customTimerMin}m`, customTimerMin);
                  setCustomTimerLabel('');
                }}
                className="px-3 py-2 rounded-xl bg-zinc-900 dark:bg-white text-white dark:text-zinc-900 text-xs font-bold shrink-0"
              >
                <Plus className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-2.5">
              {timers.length === 0 ? (
                <div className="p-6 text-center text-xs text-zinc-400">
                  Toca un botón arriba para iniciar un temporizador.
                </div>
              ) : (
                timers.map(t => (
                  <div
                    key={t.id}
                    className={`p-3 rounded-2xl border flex items-center justify-between gap-2 ${
                      t.remainingSeconds === 0
                        ? 'bg-rose-500/10 border-rose-400 animate-pulse'
                        : 'bg-zinc-50 dark:bg-zinc-800/60 border-zinc-200 dark:border-zinc-700'
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="text-xs font-bold text-zinc-900 dark:text-white truncate">{t.label}</div>
                      <div className="text-xl font-black font-mono text-amber-600 dark:text-amber-400">
                        {formatTimer(t.remainingSeconds)}
                      </div>
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => setTimers(prev => prev.map(x => x.id === t.id ? { ...x, running: !x.running } : x))}
                        className="p-2 rounded-lg bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-700 text-zinc-700 dark:text-zinc-200"
                      >
                        {t.running ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
                      </button>
                      <button
                        type="button"
                        onClick={() => setTimers(prev => prev.map(x => x.id === t.id ? { ...x, remainingSeconds: x.totalSeconds, running: false } : x))}
                        className="p-2 rounded-lg bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-700 text-zinc-500"
                      >
                        <RotateCcw className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setTimers(prev => prev.filter(x => x.id !== t.id))}
                        className="p-2 rounded-lg text-zinc-400 hover:text-rose-500"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}

      {/* 2. RECETARIO DE COCINA (FICHAS TÉCNICAS SIN COSTOS) */}
      {activeTab === 'recipes' && (
        <div className="space-y-4">
          <div className="relative max-w-md">
            <Search className="w-4 h-4 text-zinc-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              placeholder="Buscar pizza o plato en el recetario..."
              value={recipeSearch}
              onChange={e => setRecipeSearch(e.target.value)}
              className="w-full pl-9 pr-3 py-2.5 bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-2xl text-xs font-semibold"
            />
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {products
              .filter(p => !recipeSearch.trim() || p.name.toLowerCase().includes(recipeSearch.trim().toLowerCase()))
              .map(product => {
                const sizes = product.sizes || [];
                const activeSizeId = selectedSizeByProduct[product.id] || sizes[0]?.id || '';
                const lines = resolveRecipeLines(recipes, product.id, activeSizeId || undefined);
                const directRec = recipes.find(r => r.productId === product.id && (r.sizeId || '') === activeSizeId);

                return (
                  <div
                    key={product.id}
                    className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-3xl p-5 shadow-sm flex flex-col justify-between gap-4"
                  >
                    <div className="space-y-3">
                      <div className="flex items-start justify-between gap-2">
                        <h3 className="font-black text-base text-zinc-900 dark:text-white leading-tight">
                          {product.name}
                        </h3>
                        <span className="text-[10px] font-bold uppercase px-2 py-0.5 rounded-full bg-amber-500/10 text-amber-600 dark:text-amber-400 shrink-0">
                          Ficha Cocina
                        </span>
                      </div>

                      {sizes.length > 0 && (
                        <div className="flex flex-wrap gap-1.5">
                          {sizes.map(sz => (
                            <button
                              key={sz.id}
                              type="button"
                              onClick={() => setSelectedSizeByProduct(prev => ({ ...prev, [product.id]: sz.id }))}
                              className={`px-2.5 py-1 rounded-xl text-[11px] font-bold transition-colors ${
                                activeSizeId === sz.id
                                  ? 'bg-zinc-900 text-white dark:bg-white dark:text-zinc-900'
                                  : 'bg-zinc-100 dark:bg-zinc-800 text-zinc-600 dark:text-zinc-400'
                              }`}
                            >
                              {sz.name}
                            </button>
                          ))}
                        </div>
                      )}

                      {lines.length === 0 ? (
                        <div className="p-4 rounded-2xl bg-zinc-50 dark:bg-zinc-800/40 text-xs text-zinc-400 text-center">
                          Sin gramajes configurados para este tamaño.
                        </div>
                      ) : (
                        <div className="space-y-1.5">
                          {lines.map((line, i) => {
                            const itm = items.find(x => x.id === line.itemId);
                            const stock = itm ? getItemStock(itm.id) : 0;
                            const isOut = stock < line.quantity;
                            return (
                              <div
                                key={i}
                                className="flex items-center justify-between text-xs px-3 py-2 rounded-xl bg-zinc-50 dark:bg-zinc-800/50"
                              >
                                <div className="flex items-center gap-1.5 min-w-0">
                                  <span className={`w-2 h-2 rounded-full shrink-0 ${isOut ? 'bg-rose-500' : 'bg-emerald-500'}`} />
                                  <span className="font-semibold text-zinc-800 dark:text-zinc-200 truncate">
                                    {itm?.name || line.itemId}
                                  </span>
                                </div>
                                <span className="font-mono font-black text-sm text-zinc-900 dark:text-white whitespace-nowrap ml-2">
                                  {line.quantity} {itm?.unit}
                                </span>
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </div>

                    {directRec?.yieldNote && (
                      <div className="text-[11px] text-zinc-500 dark:text-zinc-400 pt-2 border-t border-zinc-100 dark:border-zinc-800 italic">
                        Nota: {directRec.yieldNote}
                      </div>
                    )}
                  </div>
                );
              })}
          </div>
        </div>
      )}

      {/* 3. MERMA EN 2 TOQUES */}
      {activeTab === 'waste' && (
        <div className="grid grid-cols-1 lg:grid-cols-5 gap-5">
          <div className="lg:col-span-3 bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-3xl p-5 shadow-sm space-y-5">
            <h2 className="text-base font-black text-zinc-900 dark:text-white flex items-center gap-2">
              <TrendingDown className="w-5 h-5 text-rose-500" />
              Registrar Merma Rápida en Cocina
            </h2>

            {/* Step 1: Select item */}
            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-bold text-zinc-500">1. Toca el insumo:</span>
                <input
                  type="text"
                  placeholder="Filtrar..."
                  value={wasteSearch}
                  onChange={e => setWasteSearch(e.target.value)}
                  className="w-40 px-2.5 py-1 bg-zinc-50 dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 rounded-lg text-xs"
                />
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 max-h-48 overflow-y-auto pr-1">
                {items
                  .filter(i => !wasteSearch.trim() || i.name.toLowerCase().includes(wasteSearch.trim().toLowerCase()))
                  .map(item => {
                    const active = wasteItemId === item.id;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => setWasteItemId(item.id)}
                        className={`p-3 rounded-2xl border text-left transition-all ${
                          active
                            ? 'border-rose-500 bg-rose-500/10 ring-1 ring-rose-500/40'
                            : 'border-zinc-200 dark:border-zinc-800 hover:bg-zinc-50 dark:hover:bg-zinc-800/50'
                        }`}
                      >
                        <div className="text-xs font-bold text-zinc-900 dark:text-white line-clamp-2">{item.name}</div>
                        <div className="text-[11px] font-mono text-zinc-500 mt-1">
                          Stock: {getItemStock(item.id)} {item.unit}
                        </div>
                      </button>
                    );
                  })}
              </div>
            </div>

            {/* Step 2: Quick Qty */}
            <div className="space-y-2">
              <span className="text-xs font-bold text-zinc-500 block">
                2. Cantidad perdida ({items.find(i => i.id === wasteItemId)?.unit || 'und'}):
              </span>
              <div className="flex flex-wrap items-center gap-2">
                {[0.1, 0.25, 0.5, 1, 2, 5].map(q => (
                  <button
                    key={q}
                    type="button"
                    onClick={() => setWasteQty(q)}
                    className={`px-4 py-2 rounded-xl font-mono font-black text-sm transition-colors ${
                      wasteQty === q
                        ? 'bg-rose-600 text-white'
                        : 'bg-zinc-100 dark:bg-zinc-800 text-zinc-700 dark:text-zinc-300'
                    }`}
                  >
                    {q}
                  </button>
                ))}
                <input
                  type="number"
                  step="0.05"
                  min="0.01"
                  value={wasteQty}
                  onChange={e => setWasteQty(Number(e.target.value))}
                  className="w-24 px-3 py-2 bg-zinc-50 dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 rounded-xl text-sm font-mono font-black text-center"
                />
              </div>
            </div>

            {/* Step 3: Cause */}
            <div className="space-y-2">
              <span className="text-xs font-bold text-zinc-500 block">3. Motivo:</span>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                {WASTE_CAUSES.map(c => (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => setWasteReason(c.id)}
                    className={`p-2.5 rounded-xl border text-xs font-bold flex items-center gap-2 transition-all ${
                      wasteReason === c.id
                        ? 'border-rose-500 bg-rose-500/10 text-rose-700 dark:text-rose-300'
                        : 'border-zinc-200 dark:border-zinc-800 text-zinc-600 dark:text-zinc-400'
                    }`}
                  >
                    <span>{c.emoji}</span>
                    <span className="truncate">{c.label}</span>
                  </button>
                ))}
              </div>
            </div>

            <input
              type="text"
              placeholder="Detalle breve (opcional)..."
              value={wasteNote}
              onChange={e => setWasteNote(e.target.value)}
              className="w-full px-3.5 py-2.5 bg-zinc-50 dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 rounded-xl text-xs"
            />

            <button
              type="button"
              onClick={handleRegisterQuickWaste}
              className="w-full py-3.5 bg-rose-600 hover:bg-rose-700 text-white font-black text-sm rounded-2xl shadow-lg shadow-rose-600/20 flex items-center justify-center gap-2 whitespace-nowrap shrink-0 transition-all"
            >
              <TrendingDown className="w-4 h-4" />
              Registrar Merma Ahora
            </button>
          </div>

          {/* Today's Kitchen Waste Log */}
          <div className="lg:col-span-2 bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-3xl p-5 shadow-sm space-y-4">
            <h3 className="text-sm font-black text-zinc-900 dark:text-white">
              Mermas Registradas Hoy ({todayWasteMovements.length})
            </h3>
            {todayWasteMovements.length === 0 ? (
              <div className="p-8 text-center text-xs text-zinc-400">
                ¡Excelente turno! Sin mermas registradas hoy.
              </div>
            ) : (
              <div className="space-y-2.5 max-h-[460px] overflow-y-auto">
                {todayWasteMovements.map(m => {
                  const itm = items.find(i => i.id === m.itemId);
                  return (
                    <div
                      key={m.id}
                      className="p-3 rounded-2xl bg-rose-500/5 border border-rose-500/20 flex items-center justify-between gap-2"
                    >
                      <div className="min-w-0">
                        <div className="text-xs font-bold text-zinc-900 dark:text-white truncate">{itm?.name}</div>
                        <div className="text-[11px] text-zinc-500 truncate">{m.note || m.wasteReason}</div>
                        <div className="text-[10px] font-mono text-zinc-400">
                          {new Date(m.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })} • {m.userName}
                        </div>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <span className="font-mono font-black text-xs text-rose-600">
                          {m.quantity} {itm?.unit}
                        </span>
                        <button
                          type="button"
                          title="Revertir y eliminar"
                          onClick={() => openNoticeModal({
                            title: 'Revertir Merma',
                            message: `¿Eliminar esta merma de ${itm?.name || ''} y devolver ${Math.abs(m.quantity)} ${itm?.unit || ''} al stock?`,
                            tone: 'warning',
                            confirmLabel: 'Revertir Merma',
                            cancelLabel: 'Cancelar',
                            onConfirm: () => deleteMovement(m.id),
                          })}
                          className="p-1.5 rounded-lg text-zinc-400 hover:text-rose-600"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}

      {/* 4. SEMÁFORO DE CÁMARA FRÍA (FEFO) */}
      {activeTab === 'freshness' && (
        <div className="space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {scopedLots.length === 0 ? (
              <div className="col-span-full p-12 text-center text-xs text-zinc-400 bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-3xl">
                No hay lotes activos en cámara fría para esta sede.
              </div>
            ) : (
              scopedLots.map(lot => {
                const itm = items.find(i => i.id === lot.itemId);
                const nowMs = Date.now();
                const expMs = lot.expiresAt ? new Date(lot.expiresAt).getTime() : null;
                const hoursLeft = expMs ? Math.round((expMs - nowMs) / (1000 * 60 * 60)) : null;
                const isExpired = hoursLeft !== null && hoursLeft < 0;
                const isUrgent = hoursLeft !== null && hoursLeft >= 0 && hoursLeft <= 24;

                return (
                  <div
                    key={lot.id}
                    className={`p-5 rounded-3xl border shadow-sm flex flex-col justify-between gap-4 ${
                      isExpired
                        ? 'bg-rose-50 dark:bg-rose-950/20 border-rose-300 dark:border-rose-900'
                        : isUrgent
                        ? 'bg-amber-50 dark:bg-amber-950/20 border-amber-300 dark:border-amber-900'
                        : 'bg-white dark:bg-zinc-900 border-zinc-200 dark:border-zinc-800'
                    }`}
                  >
                    <div className="space-y-2">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-mono font-bold text-xs text-amber-600 dark:text-amber-400">
                          {lot.code}
                        </span>
                        <span className={`px-2.5 py-0.5 rounded-full text-[10px] font-black uppercase ${
                          isExpired
                            ? 'bg-rose-600 text-white'
                            : isUrgent
                            ? 'bg-amber-500 text-white'
                            : 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                        }`}>
                          {isExpired
                            ? 'VENCIDO'
                            : isUrgent
                            ? `Vence en ${hoursLeft}h`
                            : lot.expiresAt
                            ? `Vence ${new Date(lot.expiresAt).toLocaleDateString()}`
                            : 'Sin caducidad'}
                        </span>
                      </div>

                      <div className="font-black text-sm text-zinc-900 dark:text-white">
                        {itm?.name || 'Insumo'}
                      </div>
                      <div className="text-xs font-mono font-bold text-zinc-600 dark:text-zinc-300">
                        Disponible: {lot.quantity} {itm?.unit}
                      </div>
                      {lot.batchNotes && (
                        <div className="text-[11px] text-zinc-500 italic">{lot.batchNotes}</div>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5 pt-3 border-t border-zinc-200/60 dark:border-zinc-800">
                      <button
                        type="button"
                        onClick={() => handleMarkLotOpened(lot, 48)}
                        className="flex-1 px-3 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold flex items-center justify-center gap-1.5 whitespace-nowrap shrink-0 transition-colors"
                      >
                        <PackageOpen className="w-3.5 h-3.5" />
                        Abrir (48h)
                      </button>
                      <button
                        type="button"
                        onClick={() => handleWasteLot(lot)}
                        className="px-3 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold flex items-center gap-1 whitespace-nowrap shrink-0 transition-colors"
                      >
                        <AlertTriangle className="w-3.5 h-3.5" />
                        Mermar
                      </button>
                      {itm && (
                        <button
                          type="button"
                          title="Imprimir etiqueta"
                          onClick={() => setLabelModalData({ item: itm, lot })}
                          className="p-2 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-800 text-zinc-600 dark:text-zinc-300"
                        >
                          <Printer className="w-4 h-4" />
                        </button>
                      )}
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>
      )}

      {/* 5. PEDIDO RÁPIDO A ALMACÉN ("ME ESTÁ FALTANDO") */}
      {activeTab === 'restock' && (
        <div className="grid grid-cols-1 lg:grid-cols-5 gap-5">
          <div className="lg:col-span-3 space-y-4">
            {lowStockItems.length > 0 && (
              <div className="bg-amber-50 dark:bg-amber-950/20 border border-amber-200 dark:border-amber-900/50 rounded-3xl p-5 space-y-3">
                <h3 className="text-xs font-black uppercase tracking-wider text-amber-800 dark:text-amber-300">
                  Insumos en Stock Bajo (Pedir en 1 toque)
                </h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {lowStockItems.map(item => (
                    <div
                      key={item.id}
                      className="p-3 rounded-2xl bg-white dark:bg-zinc-900 border border-amber-200/80 dark:border-amber-900/40 flex items-center justify-between gap-2"
                    >
                      <div className="min-w-0">
                        <div className="text-xs font-bold text-zinc-900 dark:text-white truncate">{item.name}</div>
                        <div className="text-[11px] font-mono text-rose-600 font-bold">
                          Queda: {getItemStock(item.id)} {item.unit}
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => handleCreateRestockRequest(item.id, Math.max(1, item.reorderPoint - getItemStock(item.id)), 'urgente')}
                        className="px-3 py-1.5 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-xs font-bold whitespace-nowrap shrink-0"
                      >
                        Pedir
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            )}

            <div className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-3xl p-5 shadow-sm space-y-4">
              <h3 className="text-sm font-black text-zinc-900 dark:text-white flex items-center gap-2">
                <BellRing className="w-4 h-4 text-amber-500" />
                Solicitar Insumo al Almacén / Compras
              </h3>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="sm:col-span-2">
                  <label className="text-xs text-zinc-500 block mb-1">Insumo</label>
                  <select
                    value={restockItemId}
                    onChange={e => setRestockItemId(e.target.value)}
                    className="w-full px-3 py-2.5 bg-zinc-50 dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 rounded-xl text-xs font-semibold"
                  >
                    {items.map(i => (
                      <option key={i.id} value={i.id}>{i.name} ({i.unit})</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="text-xs text-zinc-500 block mb-1">Cantidad</label>
                  <input
                    type="number"
                    min="0.5"
                    step="0.5"
                    value={restockQty}
                    onChange={e => setRestockQty(Number(e.target.value))}
                    className="w-full px-3 py-2.5 bg-zinc-50 dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 rounded-xl text-xs font-mono font-bold"
                  />
                </div>
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setRestockUrgency('urgente')}
                  className={`flex-1 py-2 rounded-xl text-xs font-bold border transition-colors ${
                    restockUrgency === 'urgente'
                      ? 'bg-rose-600 text-white border-rose-600'
                      : 'border-zinc-200 dark:border-zinc-700 text-zinc-600 dark:text-zinc-400'
                  }`}
                >
                  🚨 Urgente (Hoy)
                </button>
                <button
                  type="button"
                  onClick={() => setRestockUrgency('normal')}
                  className={`flex-1 py-2 rounded-xl text-xs font-bold border transition-colors ${
                    restockUrgency === 'normal'
                      ? 'bg-zinc-900 dark:bg-white text-white dark:text-zinc-900 border-transparent'
                      : 'border-zinc-200 dark:border-zinc-700 text-zinc-600 dark:text-zinc-400'
                  }`}
                >
                  📦 Para próximo turno
                </button>
              </div>

              <input
                type="text"
                placeholder="Nota para almacén (ej. Traer queso rallado para turno noche)..."
                value={restockNote}
                onChange={e => setRestockNote(e.target.value)}
                className="w-full px-3.5 py-2.5 bg-zinc-50 dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 rounded-xl text-xs"
              />

              <button
                type="button"
                onClick={() => handleCreateRestockRequest()}
                className="w-full py-3 rounded-2xl text-white font-black text-sm shadow-sm whitespace-nowrap shrink-0 transition-opacity hover:opacity-95"
                style={{ backgroundColor: customization.primaryColor }}
              >
                Enviar Solicitud a Almacén
              </button>
            </div>
          </div>

          {/* Active Requests List */}
          <div className="lg:col-span-2 bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-3xl p-5 shadow-sm space-y-3">
            <h3 className="text-sm font-black text-zinc-900 dark:text-white">
              Solicitudes de Cocina ({scopedRestockRequests.length})
            </h3>
            {scopedRestockRequests.length === 0 ? (
              <div className="p-8 text-center text-xs text-zinc-400">
                No hay solicitudes de reposición activas.
              </div>
            ) : (
              <div className="space-y-2.5 max-h-[480px] overflow-y-auto">
                {scopedRestockRequests.map(req => {
                  const itm = items.find(i => i.id === req.itemId);
                  return (
                    <div
                      key={req.id}
                      className={`p-3.5 rounded-2xl border space-y-2 ${
                        req.status === 'recibido'
                          ? 'bg-emerald-500/5 border-emerald-500/20 opacity-75'
                          : req.urgency === 'urgente'
                          ? 'bg-rose-500/5 border-rose-500/30'
                          : 'bg-zinc-50 dark:bg-zinc-800/40 border-zinc-200 dark:border-zinc-800'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="text-xs font-bold text-zinc-900 dark:text-white truncate">{itm?.name}</div>
                          <div className="text-[11px] font-mono font-bold text-zinc-600 dark:text-zinc-300">
                            Pedido: {req.qty} {itm?.unit} • {req.urgency.toUpperCase()}
                          </div>
                          {req.note && <div className="text-[11px] text-zinc-500">{req.note}</div>}
                        </div>
                        <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase shrink-0 ${
                          req.status === 'recibido'
                            ? 'bg-emerald-500/15 text-emerald-600'
                            : 'bg-amber-500/15 text-amber-600'
                        }`}>
                          {req.status}
                        </span>
                      </div>
                      <div className="flex items-center justify-between pt-2 border-t border-zinc-200/60 dark:border-zinc-800">
                        <span className="text-[10px] text-zinc-400 font-mono">Por: {req.requestedBy}</span>
                        <div className="flex items-center gap-1.5">
                          {req.status === 'pendiente' && (
                            <button
                              type="button"
                              onClick={() => handleMarkRestockReceived(req)}
                              className="px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-bold flex items-center gap-1 whitespace-nowrap shrink-0"
                            >
                              <Check className="w-3 h-3" />
                              Recibido
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => handleDeleteRestock(req)}
                            className="p-1 rounded-lg text-zinc-400 hover:text-rose-500"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}

      {/* 6. CHECKLIST DE TURNO (APERTURA / CIERRE) */}
      {activeTab === 'checklist' && (
        <div className="max-w-3xl bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-3xl p-6 shadow-sm space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setActiveShift('apertura')}
                className={`px-4 py-2 rounded-xl text-xs font-black transition-colors ${
                  activeShift === 'apertura'
                    ? 'bg-amber-600 text-white shadow-sm'
                    : 'bg-zinc-100 dark:bg-zinc-800 text-zinc-600 dark:text-zinc-300'
                }`}
              >
                ☀️ Turno Apertura
              </button>
              <button
                type="button"
                onClick={() => setActiveShift('cierre')}
                className={`px-4 py-2 rounded-xl text-xs font-black transition-colors ${
                  activeShift === 'cierre'
                    ? 'bg-indigo-600 text-white shadow-sm'
                    : 'bg-zinc-100 dark:bg-zinc-800 text-zinc-600 dark:text-zinc-300'
                }`}
              >
                🌙 Turno Cierre
              </button>
            </div>
            <div className="text-xs font-mono font-bold text-zinc-600 dark:text-zinc-300">
              {shiftDoneCount} / {shiftTasks.length} completadas ({shiftProgress}%)
            </div>
          </div>

          {/* Progress Bar */}
          <div className="h-2.5 w-full rounded-full bg-zinc-100 dark:bg-zinc-800 overflow-hidden">
            <div
              className="h-full rounded-full bg-emerald-500 transition-all duration-300"
              style={{ width: `${shiftProgress}%` }}
            />
          </div>

          <div className="space-y-2">
            {shiftTasks.map(task => (
              <div
                key={task.id}
                onClick={() => handleToggleCheck(task.id)}
                className={`p-3.5 rounded-2xl border cursor-pointer flex items-center justify-between gap-3 transition-all ${
                  task.done
                    ? 'bg-emerald-500/5 border-emerald-500/30'
                    : 'bg-zinc-50 dark:bg-zinc-800/40 border-zinc-200 dark:border-zinc-800 hover:bg-zinc-100/70 dark:hover:bg-zinc-800'
                }`}
              >
                <div className="flex items-center gap-3 min-w-0">
                  <div className={`w-6 h-6 rounded-xl flex items-center justify-center shrink-0 border transition-colors ${
                    task.done
                      ? 'bg-emerald-600 border-emerald-600 text-white'
                      : 'border-zinc-300 dark:border-zinc-600 bg-white dark:bg-zinc-900'
                  }`}>
                    {task.done && <CheckCircle2 className="w-4 h-4" />}
                  </div>
                  <div className="min-w-0">
                    <div className={`text-sm font-semibold ${task.done ? 'line-through text-zinc-400' : 'text-zinc-900 dark:text-white'}`}>
                      {task.label}
                    </div>
                    {task.done && task.doneBy && (
                      <div className="text-[10px] font-mono text-emerald-600 dark:text-emerald-400">
                        Completado por {task.doneBy} a las {task.doneAt}
                      </div>
                    )}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={e => {
                    e.stopPropagation();
                    handleDeleteChecklistTask(task);
                  }}
                  className="p-1.5 rounded-lg text-zinc-400 hover:text-rose-500 shrink-0"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            ))}
          </div>

          <div className="flex items-center gap-2 pt-3 border-t border-zinc-100 dark:border-zinc-800">
            <input
              type="text"
              placeholder={`Agregar tarea al checklist de ${activeShift}...`}
              value={newTaskLabel}
              onChange={e => setNewTaskLabel(e.target.value)}
              onKeyDown={e => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  handleAddChecklistTask();
                }
              }}
              className="flex-1 px-3.5 py-2.5 bg-zinc-50 dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 rounded-xl text-xs"
            />
            <button
              type="button"
              onClick={handleAddChecklistTask}
              className="px-4 py-2.5 rounded-xl bg-zinc-900 dark:bg-white text-white dark:text-zinc-900 text-xs font-bold flex items-center gap-1.5 whitespace-nowrap shrink-0"
            >
              <Plus className="w-4 h-4" />
              Añadir
            </button>
          </div>
        </div>
      )}

      {/* MODAL: CREAR / EDITAR FÓRMULA DE PRODUCCIÓN */}
      {isFormulaModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-3xl max-w-xl w-full p-6 shadow-2xl max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-lg font-black text-zinc-900 dark:text-white">
                {editingFormula.id ? 'Editar Fórmula de Cocina' : 'Nueva Fórmula de Preparación'}
              </h3>
              <button
                type="button"
                onClick={() => setIsFormulaModalOpen(false)}
                className="p-1.5 rounded-xl text-zinc-400 hover:text-zinc-600"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-4 mb-6">
              <div>
                <label className="text-xs text-zinc-500 block mb-1">Nombre de la Fórmula</label>
                <input
                  type="text"
                  placeholder="ej. Masa Biga 48h / Salsa Pomodoro"
                  value={editingFormula.name || ''}
                  onChange={e => setEditingFormula(prev => ({ ...prev, name: e.target.value }))}
                  className="w-full px-3 py-2 bg-zinc-50 dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 rounded-xl text-xs font-semibold"
                />
              </div>

              <div className="grid grid-cols-3 gap-3">
                <div className="col-span-3 sm:col-span-1">
                  <label className="text-xs text-zinc-500 block mb-1">Producto Resultante</label>
                  <select
                    value={editingFormula.preparedItemId || ''}
                    onChange={e => setEditingFormula(prev => ({ ...prev, preparedItemId: e.target.value }))}
                    className="w-full px-3 py-2 bg-zinc-50 dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 rounded-xl text-xs font-semibold"
                  >
                    {items.map(i => (
                      <option key={i.id} value={i.id}>{i.name} ({i.unit})</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="text-xs text-zinc-500 block mb-1">Rendimiento Base</label>
                  <input
                    type="number"
                    min="1"
                    value={editingFormula.baseQty ?? 10}
                    onChange={e => setEditingFormula(prev => ({ ...prev, baseQty: Number(e.target.value) }))}
                    className="w-full px-3 py-2 bg-zinc-50 dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 rounded-xl text-xs font-mono font-bold"
                  />
                </div>
                <div>
                  <label className="text-xs text-zinc-500 block mb-1">Vida Útil (Días)</label>
                  <input
                    type="number"
                    min="1"
                    value={editingFormula.shelfLifeDays ?? 3}
                    onChange={e => setEditingFormula(prev => ({ ...prev, shelfLifeDays: Number(e.target.value) }))}
                    className="w-full px-3 py-2 bg-zinc-50 dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 rounded-xl text-xs font-mono font-bold"
                  />
                </div>
              </div>

              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <label className="text-xs font-bold text-zinc-600 dark:text-zinc-400">
                    Ingredientes por rendimiento base
                  </label>
                  <button
                    type="button"
                    onClick={() => setEditingFormula(prev => ({
                      ...prev,
                      ingredients: [...(prev.ingredients || []), { itemId: items[0]?.id || '', qtyPerBase: 1 }],
                    }))}
                    className="px-2.5 py-1 rounded-lg bg-purple-600 text-white text-[11px] font-bold flex items-center gap-1 whitespace-nowrap shrink-0"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    Añadir
                  </button>
                </div>
                {(editingFormula.ingredients || []).map((ing, idx) => (
                  <div key={idx} className="flex items-center gap-2">
                    <select
                      value={ing.itemId}
                      onChange={e => {
                        const val = e.target.value;
                        setEditingFormula(prev => ({
                          ...prev,
                          ingredients: (prev.ingredients || []).map((x, i) => i === idx ? { ...x, itemId: val } : x),
                        }));
                      }}
                      className="flex-1 px-2.5 py-2 bg-zinc-50 dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 rounded-xl text-xs"
                    >
                      {items.map(it => (
                        <option key={it.id} value={it.id}>{it.name} ({it.unit})</option>
                      ))}
                    </select>
                    <input
                      type="number"
                      step="0.05"
                      min="0.01"
                      value={ing.qtyPerBase}
                      onChange={e => {
                        const val = Number(e.target.value);
                        setEditingFormula(prev => ({
                          ...prev,
                          ingredients: (prev.ingredients || []).map((x, i) => i === idx ? { ...x, qtyPerBase: val } : x),
                        }));
                      }}
                      className="w-24 px-2.5 py-2 bg-zinc-50 dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 rounded-xl text-xs font-mono font-bold"
                    />
                    <button
                      type="button"
                      onClick={() => setEditingFormula(prev => ({
                        ...prev,
                        ingredients: (prev.ingredients || []).filter((_, i) => i !== idx),
                      }))}
                      className="p-1.5 text-zinc-400 hover:text-rose-500"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                ))}
              </div>
            </div>

            <div className="flex items-center justify-end gap-3 pt-4 border-t border-zinc-200 dark:border-zinc-800">
              <button
                type="button"
                onClick={() => setIsFormulaModalOpen(false)}
                className="px-5 py-2.5 rounded-xl border border-zinc-200 dark:border-zinc-700 text-zinc-700 dark:text-zinc-300 font-semibold text-xs whitespace-nowrap shrink-0"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={handleSaveFormula}
                className="px-5 py-2.5 rounded-xl bg-purple-600 hover:bg-purple-700 text-white font-bold text-xs whitespace-nowrap shrink-0"
              >
                Guardar Fórmula
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL: ETIQUETAS ADHESIVAS */}
      {labelModalData && (
        <LabelDesigner
          item={labelModalData.item}
          lot={labelModalData.lot}
          isOpen={Boolean(labelModalData)}
          onClose={() => setLabelModalData(null)}
        />
      )}
    </div>
  );
};
