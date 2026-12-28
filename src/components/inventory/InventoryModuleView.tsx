import React, { useState, useMemo } from 'react';
import { useInventory } from '../../context/InventoryContext';
import { useSettings } from '../../context/SettingsContext';
import { InventoryItem, InventoryLot, MovementType, StockMovement, WasteReason } from '../../types/inventory';
import { RecipeEditor } from './RecipeEditor';
import { PurchasesPanel } from './PurchasesPanel';
import { TransfersPanel } from './TransfersPanel';
import { AuditPanel } from './AuditPanel';
import { ReportsPanel } from './ReportsPanel';
import { LabelDesigner } from './LabelDesigner';
import { ScanInput } from './ScanInput';
import { ProductionShiftBoard } from './ProductionShiftBoard';
import { KitchenStandardsPanel } from './KitchenStandardsPanel';
import { M3DatePicker } from '../common/M3DatePicker';
import {
  Boxes,
  Plus,
  Minus,
  ArrowDownLeft,
  TrendingDown,
  Layers,
  ChefHat,
  ShoppingCart,
  ArrowLeftRight,
  ClipboardCheck,
  BarChart3,
  Printer,
  Sparkles,
  History,
  Search,
  Trash2,
  Pencil,
  ScanBarcode,
  AlertTriangle,
  X,
  Award,
} from 'lucide-react';

type InventoryTabId = 'stock' | 'lots' | 'kardex' | 'production' | 'recipes' | 'purchases' | 'transfers' | 'audit' | 'standards' | 'reports';
type StockQuickFilter = 'all' | 'low' | 'out' | 'prepared';
type LotQuickFilter = 'all' | 'expired' | 'urgent' | 'soon' | 'ok';

export const InventoryModuleView: React.FC = () => {
  const {
    items,
    lots,
    movements,
    suppliers,
    saveItem,
    deleteItem,
    registerMovement,
    updateMovement,
    deleteMovement,
    updateLot,
    deleteLot,
    registerProductionBatch,
    getItemStock,
    getItemAvgCost,
    getExpiringLotsSummary,
  } = useInventory();

  const { activeTenant, branchScope, customization, dispatchToast, openNoticeModal } = useSettings();
  const activeTenantId = activeTenant?.id || 'tenant-1';
  const scopedLots = branchScope === 'consolidated'
    ? lots
    : lots.filter(l => l.tenantId === activeTenantId);
  const scopedMovements = branchScope === 'consolidated'
    ? movements
    : movements.filter(m => m.tenantId === activeTenantId);

  const [inventoryNowMs] = useState(() => Date.now());
  const [activeTab, setActiveTab] = useState<InventoryTabId>('stock');
  const [searchTerm, setSearchTerm] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<string>('all');
  const [stockQuickFilter, setStockQuickFilter] = useState<StockQuickFilter>('all');
  const [showMobileScanner, setShowMobileScanner] = useState(false);

  // Lots filters
  const [lotSearch, setLotSearch] = useState('');
  const [lotFilter, setLotFilter] = useState<LotQuickFilter>('all');

  // Kardex filters
  const [kardexSearch, setKardexSearch] = useState('');
  const [kardexTypeFilter, setKardexTypeFilter] = useState<string>('all');

  // Label Designer Modal
  const [labelModalData, setLabelModalData] = useState<{ item: InventoryItem; lot?: InventoryLot; isPepsPriority?: boolean } | null>(null);

  // Create / Edit Item Modal
  const [isEditingItem, setIsEditingItem] = useState(false);
  const [initialStockInput, setInitialStockInput] = useState<number>(0);
  const [editingItemData, setEditingItemData] = useState<Partial<InventoryItem>>({
    name: '',
    category: 'masas',
    unit: 'kg',
    costPerUnit: 1,
    minStock: 10,
    reorderPoint: 20,
    trackLots: true,
    enabled: true,
  });

  // Manual Movement Modal (Ingreso / Merma / Ajuste)
  const [movementModal, setMovementModal] = useState<{
    isOpen: boolean;
    item?: InventoryItem;
    type: MovementType;
  }>({ isOpen: false, type: 'ingreso' });
  const [movSelectedItemId, setMovSelectedItemId] = useState<string>('');
  const [movQty, setMovQty] = useState<number>(1);
  const [movCost, setMovCost] = useState<number>(0);
  const [movReason, setMovReason] = useState<WasteReason>('error_cocina');
  const [movNote, setMovNote] = useState('');

  // Edit Movement Modal
  const [editingMovement, setEditingMovement] = useState<StockMovement | null>(null);
  const [editMovQty, setEditMovQty] = useState<number>(0);
  const [editMovCost, setEditMovCost] = useState<number>(0);
  const [editMovReason, setEditMovReason] = useState<WasteReason>('error_cocina');
  const [editMovNote, setEditMovNote] = useState<string>('');

  // Edit Lot Modal
  const [editingLot, setEditingLot] = useState<InventoryLot | null>(null);
  const [editLotQty, setEditLotQty] = useState<number>(0);
  const [editLotExpires, setEditLotExpires] = useState<string>('');
  const [editLotCost, setEditLotCost] = useState<number>(0);
  const [editLotNotes, setEditLotNotes] = useState<string>('');
  const [editLotStatus, setEditLotStatus] = useState<'en_espera' | 'liberado' | 'en_evaluacion'>('liberado');
  const [editLotLocation, setEditLotLocation] = useState<string>('');
  const [editLotResponsible, setEditLotResponsible] = useState<string>('');
  const [editLotIntendedUse, setEditLotIntendedUse] = useState<string>('');

  // PEPS/FIFO: earliest expiring active non-expired lot per (itemId, tenantId)
  const pepsPriorityLotIds = useMemo(() => {
    const earliest = new Map<string, { lotId: string; ts: number }>();
    scopedLots.forEach(l => {
      if (l.quantity <= 0 || !l.expiresAt) return;
      const ts = new Date(l.expiresAt).getTime();
      if (ts < inventoryNowMs) return;
      const key = `${l.tenantId}::${l.itemId}`;
      const prev = earliest.get(key);
      if (!prev || ts < prev.ts) {
        earliest.set(key, { lotId: l.id, ts });
      }
    });
    return new Set(Array.from(earliest.values()).map(v => v.lotId));
  }, [scopedLots, inventoryNowMs]);

  // Production batch state
  const preparedItems = useMemo(() => items.filter(i => i.isPrepared), [items]);
  const [prodItem, setProdItem] = useState<string>(preparedItems[0]?.id || items[0]?.id || '');
  const [prodQty, setProdQty] = useState<number>(10);
  const [prodShelfDays, setProdShelfDays] = useState<number>(
    preparedItems[0]?.shelfLifeDays || 3
  );
  const [prodNotes, setProdNotes] = useState('');
  const [prodIngredients, setProdIngredients] = useState<{ itemId: string; qty: number }[]>(() => {
    const defaultFlour = items.find(i => i.id === 'item-harina-00') || items.find(i => !i.isPrepared);
    return defaultFlour ? [{ itemId: defaultFlour.id, qty: 2.2 }] : [];
  });

  // Quick stock counts for filter badges
  const stockCounts = useMemo(() => {
    let low = 0;
    let out = 0;
    let prepared = 0;
    items.forEach(item => {
      const st = getItemStock(item.id);
      if (st <= 0) out++;
      else if (st <= item.minStock) low++;
      if (item.isPrepared) prepared++;
    });
    return { total: items.length, low, out, prepared };
  }, [items, getItemStock]);

  // Filter items
  const filteredItems = useMemo(() => {
    return items.filter(item => {
      const q = searchTerm.trim().toLowerCase();
      const matchesSearch = !q ||
        item.name.toLowerCase().includes(q) ||
        item.sku.toLowerCase().includes(q) ||
        item.barcode.toLowerCase().includes(q);
      const matchesCat = selectedCategory === 'all' || item.category === selectedCategory;
      if (!matchesSearch || !matchesCat) return false;

      const stock = getItemStock(item.id);
      if (stockQuickFilter === 'out') return stock <= 0;
      if (stockQuickFilter === 'low') return stock > 0 && stock <= item.minStock;
      if (stockQuickFilter === 'prepared') return Boolean(item.isPrepared);
      return true;
    });
  }, [items, searchTerm, selectedCategory, stockQuickFilter, getItemStock]);

  const expiringSummary = getExpiringLotsSummary();

  // Filtered lots
  const filteredLots = useMemo(() => {
    const expiredIds = new Set(expiringSummary.expired.map(l => l.id));
    const urgentIds = new Set([...expiringSummary.today, ...expiringSummary.in1Day].map(l => l.id));
    const soonIds = new Set([...expiringSummary.in2Days, ...expiringSummary.in3Days].map(l => l.id));

    return scopedLots.filter(lot => {
      if (lot.quantity <= 0) return false;
      if (lotFilter === 'expired' && !expiredIds.has(lot.id)) return false;
      if (lotFilter === 'urgent' && !urgentIds.has(lot.id)) return false;
      if (lotFilter === 'soon' && !soonIds.has(lot.id)) return false;
      if (lotFilter === 'ok' && (expiredIds.has(lot.id) || urgentIds.has(lot.id) || soonIds.has(lot.id))) return false;

      if (lotSearch.trim()) {
        const q = lotSearch.trim().toLowerCase();
        const itm = items.find(i => i.id === lot.itemId);
        const matchCode = lot.code.toLowerCase().includes(q);
        const matchItem = itm?.name.toLowerCase().includes(q) || itm?.sku.toLowerCase().includes(q);
        if (!matchCode && !matchItem) return false;
      }
      return true;
    });
  }, [scopedLots, expiringSummary, lotFilter, lotSearch, items]);

  // Filtered movements
  const filteredMovements = useMemo(() => {
    return scopedMovements.filter(m => {
      if (kardexTypeFilter !== 'all' && m.type !== kardexTypeFilter) return false;
      if (kardexSearch.trim()) {
        const q = kardexSearch.trim().toLowerCase();
        const itm = items.find(i => i.id === m.itemId);
        const matchItem = itm?.name.toLowerCase().includes(q) || itm?.sku.toLowerCase().includes(q);
        const matchNote = (m.note || '').toLowerCase().includes(q) || m.userName.toLowerCase().includes(q);
        if (!matchItem && !matchNote) return false;
      }
      return true;
    });
  }, [scopedMovements, kardexTypeFilter, kardexSearch, items]);

  const productionLots = useMemo(
    () => scopedLots.filter(l => l.source === 'produccion'),
    [scopedLots]
  );

  const handleScanCode = (code: string) => {
    const lotFound = lots.find(l => l.code === code);
    if (lotFound) {
      const itm = items.find(i => i.id === lotFound.itemId);
      if (itm) {
        dispatchToast('Lote Identificado', `Lote: ${lotFound.code} • ${itm.name} (Stock: ${lotFound.quantity} ${itm.unit})`, 'info');
        setLabelModalData({ item: itm, lot: lotFound });
        return;
      }
    }

    const itemFound = items.find(i => i.barcode === code || i.sku === code);
    if (itemFound) {
      setSearchTerm(itemFound.name);
      setActiveTab('stock');
      dispatchToast('Insumo Encontrado', `${itemFound.name} (Stock: ${getItemStock(itemFound.id)} ${itemFound.unit})`, 'success');
      return;
    }

    dispatchToast('Código No Registrado', `El código "${code}" no coincide con ningún insumo o lote activo.`, 'warning');
  };

  const openCreateItemModal = () => {
    setEditingItemData({
      name: '',
      sku: '',
      barcode: '',
      category: 'masas',
      unit: 'kg',
      costPerUnit: 1,
      minStock: 10,
      reorderPoint: 20,
      shelfLifeDays: undefined,
      supplierIds: [],
      trackLots: true,
      isPrepared: false,
      enabled: true,
    });
    setInitialStockInput(0);
    setIsEditingItem(true);
  };

  const openEditItemModal = (item: InventoryItem) => {
    setEditingItemData({ ...item });
    setInitialStockInput(0);
    setIsEditingItem(true);
  };

  const handleSaveItem = () => {
    if (!editingItemData.name?.trim()) {
      dispatchToast('Campo Obligatorio', 'El insumo debe tener un nombre representativo.', 'error');
      return;
    }

    const isNew = !editingItemData.id;
    const itemId = editingItemData.id || `item-${Date.now()}`;
    const itemToSave: InventoryItem = {
      id: itemId,
      sku: editingItemData.sku?.trim() || `KH-${(editingItemData.category || 'GEN').substring(0, 3).toUpperCase()}-${String(items.length + 1).padStart(3, '0')}`,
      barcode: editingItemData.barcode?.trim() || `775${Date.now().toString().slice(-10)}`,
      name: editingItemData.name.trim(),
      category: editingItemData.category || 'masas',
      unit: editingItemData.unit || 'kg',
      costPerUnit: Number(editingItemData.costPerUnit) || 0,
      minStock: Number(editingItemData.minStock) || 0,
      reorderPoint: Number(editingItemData.reorderPoint) || 0,
      shelfLifeDays: editingItemData.shelfLifeDays ? Number(editingItemData.shelfLifeDays) : undefined,
      isPrepared: editingItemData.isPrepared ?? false,
      trackLots: editingItemData.trackLots ?? true,
      supplierIds: editingItemData.supplierIds || [],
      enabled: editingItemData.enabled ?? true,
      description: editingItemData.description?.trim(),
    };

    saveItem(itemToSave);

    if (isNew && initialStockInput > 0) {
      registerMovement({
        itemId,
        type: 'ingreso',
        quantity: initialStockInput,
        unitCost: itemToSave.costPerUnit,
        note: 'Stock inicial al crear insumo',
      });
    }

    setIsEditingItem(false);
  };

  const handleDeleteItemConfirm = (item: InventoryItem) => {
    openNoticeModal({
      title: 'Eliminar Insumo',
      message: `¿Seguro que deseas eliminar "${item.name}" (${item.sku}) del catálogo de inventario? Esta acción no se puede deshacer.`,
      tone: 'danger',
      confirmLabel: 'Eliminar Insumo',
      cancelLabel: 'Cancelar',
      onConfirm: () => deleteItem(item.id),
    });
  };

  const handleQuickStockStep = (item: InventoryItem, delta: number) => {
    const current = getItemStock(item.id);
    if (delta < 0 && current <= 0) {
      dispatchToast('Sin Stock', `"${item.name}" ya está en 0 ${item.unit}.`, 'warning');
      return;
    }
    registerMovement({
      itemId: item.id,
      type: 'ajuste',
      quantity: delta,
      note: `Ajuste rápido (${delta > 0 ? `+${delta}` : delta} ${item.unit})`,
    });
    dispatchToast(
      'Stock Ajustado',
      `${item.name}: ${delta > 0 ? `+${delta}` : delta} ${item.unit}`,
      'success'
    );
  };

  const openMovementModal = (type: MovementType, item?: InventoryItem) => {
    const target = item || items[0];
    setMovSelectedItemId(target?.id || '');
    setMovCost(target?.costPerUnit || 0);
    setMovQty(1);
    setMovNote('');
    setMovementModal({ isOpen: true, item, type });
  };

  const handleConfirmMovement = () => {
    const targetItem = movementModal.item || items.find(i => i.id === movSelectedItemId);
    if (!targetItem) {
      dispatchToast('Selecciona un Insumo', 'Debes elegir el insumo para registrar el movimiento.', 'error');
      return;
    }
    if (!movQty || movQty <= 0) {
      dispatchToast('Cantidad Inválida', 'Ingresa una cantidad mayor a cero.', 'error');
      return;
    }

    const qty = movementModal.type === 'ingreso' || movementModal.type === 'reposicion'
      ? Math.abs(movQty)
      : -Math.abs(movQty);

    registerMovement({
      itemId: targetItem.id,
      type: movementModal.type,
      quantity: qty,
      unitCost: movCost > 0 ? movCost : undefined,
      wasteReason: movementModal.type === 'merma' ? movReason : undefined,
      note: movNote.trim() || undefined,
    });

    dispatchToast('Movimiento Registrado', `${targetItem.name}: ${qty > 0 ? `+${qty}` : qty} ${targetItem.unit}`, 'success');
    setMovementModal({ isOpen: false, type: 'ingreso' });
    setMovQty(1);
    setMovCost(0);
    setMovNote('');
  };

  // Lot actions
  const openEditLotModal = (lot: InventoryLot) => {
    setEditingLot(lot);
    setEditLotQty(lot.quantity);
    setEditLotExpires(lot.expiresAt ? lot.expiresAt.slice(0, 10) : '');
    setEditLotCost(lot.unitCost);
    setEditLotNotes(lot.batchNotes || '');
    setEditLotStatus(lot.status || 'liberado');
    setEditLotLocation(lot.storageLocation || '');
    setEditLotResponsible(lot.responsibleName || '');
    setEditLotIntendedUse(lot.intendedUse || '');
  };

  const handleSaveLotEdit = () => {
    if (!editingLot) return;
    updateLot(editingLot.id, {
      quantity: Math.max(0, Number(editLotQty) || 0),
      expiresAt: editLotExpires ? new Date(`${editLotExpires}T23:59:59`).toISOString() : '',
      unitCost: Number(editLotCost) || 0,
      batchNotes: editLotNotes.trim(),
      status: editLotStatus,
      storageLocation: editLotLocation.trim(),
      responsibleName: editLotResponsible.trim(),
      intendedUse: editLotIntendedUse.trim(),
    });
    setEditingLot(null);
  };

  const handleDeleteLotConfirm = (lot: InventoryLot) => {
    const itm = items.find(i => i.id === lot.itemId);
    openNoticeModal({
      title: 'Eliminar Lote',
      message: `¿Eliminar el lote ${lot.code} (${itm?.name || 'Insumo'}) con ${lot.quantity} ${itm?.unit || ''}? Se descontará del stock actual.`,
      tone: 'danger',
      confirmLabel: 'Eliminar Lote',
      cancelLabel: 'Cancelar',
      onConfirm: () => deleteLot(lot.id),
    });
  };

  const handleWasteLotQuick = (lot: InventoryLot) => {
    const itm = items.find(i => i.id === lot.itemId);
    openNoticeModal({
      title: 'Dar de Baja por Merma',
      message: `¿Registrar como merma por caducidad los ${lot.quantity} ${itm?.unit || ''} del lote ${lot.code} (${itm?.name || ''})?`,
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
          note: `Baja rápida lote ${lot.code}`,
          tenantId: lot.tenantId,
        });
        dispatchToast('Lote Mermado', `Se dio de baja el lote ${lot.code} en Kardex.`, 'info');
      },
    });
  };

  // Movement actions
  const openEditMovementModal = (m: StockMovement) => {
    setEditingMovement(m);
    setEditMovQty(m.quantity);
    setEditMovCost(m.unitCost);
    setEditMovReason(m.wasteReason || 'error_cocina');
    setEditMovNote(m.note || '');
  };

  const handleSaveMovementEdit = () => {
    if (!editingMovement) return;
    updateMovement(editingMovement.id, {
      quantity: Number(editMovQty),
      unitCost: Number(editMovCost) || 0,
      wasteReason: editingMovement.type === 'merma' ? editMovReason : undefined,
      note: editMovNote.trim(),
    });
    setEditingMovement(null);
  };

  const handleDeleteMovementConfirm = (m: StockMovement) => {
    const itm = items.find(i => i.id === m.itemId);
    openNoticeModal({
      title: 'Eliminar y Revertir Movimiento',
      message: `¿Eliminar este movimiento de ${itm?.name || 'Insumo'} (${m.quantity > 0 ? `+${m.quantity}` : m.quantity} ${itm?.unit || ''})? El stock del almacén se revertirá automáticamente.`,
      tone: 'danger',
      confirmLabel: 'Eliminar y Revertir',
      cancelLabel: 'Cancelar',
      onConfirm: () => deleteMovement(m.id),
    });
  };

  // Production actions
  const handleSelectProdItem = (itemId: string) => {
    setProdItem(itemId);
    const found = items.find(i => i.id === itemId);
    if (found?.shelfLifeDays) {
      setProdShelfDays(found.shelfLifeDays);
    }
  };

  const handleAddProdIngredient = () => {
    const rawCandidate = items.find(i => !i.isPrepared && !prodIngredients.some(p => p.itemId === i.id)) || items[0];
    if (!rawCandidate) return;
    setProdIngredients(prev => [...prev, { itemId: rawCandidate.id, qty: 1 }]);
  };

  const handleExecuteProduction = () => {
    const targetItem = items.find(i => i.id === prodItem);
    if (!targetItem) {
      dispatchToast('Selecciona un Producto', 'Elige el insumo preparado a elaborar.', 'error');
      return;
    }
    if (prodQty <= 0) {
      dispatchToast('Cantidad Inválida', 'La cantidad producida debe ser mayor a cero.', 'error');
      return;
    }

    const validLines = prodIngredients.filter(l => l.itemId && l.qty > 0);
    const newLot = registerProductionBatch({
      preparedItemId: targetItem.id,
      producedQty: prodQty,
      shelfLifeDays: Math.max(1, Number(prodShelfDays) || 3),
      ingredientLines: validLines,
      notes: prodNotes.trim() || undefined,
    });

    setProdNotes('');
    setLabelModalData({ item: targetItem, lot: newLot });
  };

  return (
    <div className="w-full space-y-4">
      {/* Top Banner / Navigation */}
      <div className="bg-erp-card border border-erp-border rounded-2xl px-4 py-3 shadow-sm flex flex-col gap-3">
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="p-2 bg-zinc-100 dark:bg-zinc-800 text-zinc-700 dark:text-zinc-300 rounded-xl shrink-0">
              <Boxes className="w-5 h-5" />
            </div>
            <h1 className="text-base sm:text-lg font-semibold text-zinc-900 dark:text-white truncate">
              Inventario, Recetas &amp; Trazabilidad
            </h1>
          </div>

          <button
            type="button"
            onClick={() => setShowMobileScanner((v) => !v)}
            className="md:hidden px-3 py-1.5 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-800 text-xs font-medium text-zinc-700 dark:text-zinc-200 inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
          >
            <ScanBarcode className="w-4 h-4 text-zinc-500 dark:text-zinc-400" />
            <span>Escanear</span>
          </button>

          {/* Global Barcode / QR Scanner Input (Desktop inline) */}
          <div className="hidden md:block w-80 shrink-0">
            <ScanInput onScan={handleScanCode} />
          </div>
        </div>

        {/* Mobile collapsible scanner */}
        {showMobileScanner && (
          <div className="md:hidden">
            <ScanInput onScan={handleScanCode} />
          </div>
        )}
      </div>

      {/* Main Tabs Navigation */}
      <div className="flex items-center gap-1.5 overflow-x-auto pb-1 no-scrollbar">
        {[
          { id: 'stock', label: 'Existencias & Almacén', icon: Boxes },
          { id: 'lots', label: `Lotes FEFO ${expiringSummary.expired.length > 0 ? `(${expiringSummary.expired.length} Vencidos)` : ''}`, icon: Layers },
          { id: 'kardex', label: 'Kardex & Mermas', icon: History },
          { id: 'production', label: 'Producción de Masas', icon: Sparkles },
          { id: 'recipes', label: 'Escandallos BOM', icon: ChefHat },
          { id: 'purchases', label: 'Compras & Proveedores', icon: ShoppingCart },
          { id: 'transfers', label: 'Transferencias Sedes', icon: ArrowLeftRight },
          { id: 'audit', label: 'Auditoría Física', icon: ClipboardCheck },
          { id: 'standards', label: 'Estándares Cocina', icon: Award },
          { id: 'reports', label: 'Reportes & Métricas', icon: BarChart3 },
        ].map(tab => {
          const Icon = tab.icon;
          const isActive = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id as InventoryTabId)}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-medium whitespace-nowrap shrink-0 transition-colors ${
                isActive
                  ? 'text-white shadow-sm'
                  : 'bg-erp-card border border-erp-border text-zinc-600 dark:text-zinc-400 hover:bg-zinc-50 dark:hover:bg-zinc-800'
              }`}
              style={isActive ? { backgroundColor: customization.primaryColor } : undefined}
            >
              <Icon className="w-3.5 h-3.5" />
              {tab.label}
            </button>
          );
        })}
      </div>

      {/* TAB 1: STOCK & ALMACÉN */}
      {activeTab === 'stock' && (
        <div className="space-y-4">
          {/* Controls: Search, Categories, New Insumo */}
          <div className="flex flex-wrap sm:flex-nowrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 flex-1 min-w-0">
              <div className="relative flex-1 min-w-[140px]">
                <Search className="w-4 h-4 text-zinc-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  placeholder="Buscar insumo, SKU o código de barras..."
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                  className="w-full pl-9 pr-3 py-2 bg-erp-card border border-erp-border rounded-xl text-xs font-medium"
                />
              </div>

              <select
                value={selectedCategory}
                onChange={(e) => setSelectedCategory(e.target.value)}
                className="w-36 sm:w-44 px-2.5 py-2 bg-erp-card border border-erp-border rounded-xl text-xs font-medium shrink-0"
              >
                <option value="all">Todas las categorías</option>
                <option value="masas">Masas &amp; Harinas</option>
                <option value="quesos">Quesos</option>
                <option value="salsas">Salsas</option>
                <option value="toppings">Toppings &amp; Embutidos</option>
                <option value="empaques">Empaques &amp; Cajas</option>
                <option value="bebidas">Bebidas</option>
                <option value="insumos_generales">Insumos Generales</option>
              </select>
            </div>

            <button
              type="button"
              onClick={openCreateItemModal}
              className="px-3.5 py-2 text-white rounded-xl text-xs font-semibold flex items-center gap-1.5 shadow-sm whitespace-nowrap shrink-0 transition-opacity hover:opacity-95"
              style={{ backgroundColor: customization.primaryColor }}
            >
              <Plus className="w-4 h-4" />
              <span className="hidden sm:inline">Nuevo Insumo</span>
              <span className="sm:hidden">Nuevo</span>
            </button>
          </div>

          {/* Quick Status Filter Pills */}
          <div className="flex flex-wrap items-center gap-1.5">
            {[
              { id: 'all', label: `Todos (${stockCounts.total})` },
              { id: 'low', label: `Stock Bajo (${stockCounts.low})` },
              { id: 'out', label: `Agotados (${stockCounts.out})` },
              { id: 'prepared', label: `Preparados (${stockCounts.prepared})` },
            ].map(pill => {
              const active = stockQuickFilter === pill.id;
              return (
                <button
                  key={pill.id}
                  type="button"
                  onClick={() => setStockQuickFilter(pill.id as StockQuickFilter)}
                  className={`px-3 py-1 rounded-full text-[11px] font-bold transition-colors whitespace-nowrap shrink-0 ${
                    active
                      ? 'bg-zinc-900 text-white dark:bg-white dark:text-zinc-900'
                      : 'bg-erp-card border border-erp-border text-zinc-600 dark:text-zinc-400 hover:bg-zinc-50 dark:hover:bg-zinc-800'
                  }`}
                >
                  {pill.label}
                </button>
              );
            })}
          </div>

          {/* Table */}
          <div className="erp-table-wrapper bg-erp-card border border-erp-border rounded-3xl overflow-hidden shadow-sm">
            <table className="erp-stack-table w-full text-left text-sm">
              <thead className="bg-zinc-50 dark:bg-zinc-800/60 text-xs font-bold text-zinc-500 uppercase tracking-wider border-b border-zinc-200 dark:border-zinc-800">
                <tr>
                  <th className="p-4">Insumo / SKU</th>
                  <th className="p-4">Categoría</th>
                  <th className="p-4">Stock Actual</th>
                  <th className="p-4">Mínimo / Reorden</th>
                  <th className="p-4">Costo Promedio</th>
                  <th className="p-4 text-center">Estado</th>
                  <th className="p-4 text-right">Acciones</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-200 dark:divide-zinc-800">
                {filteredItems.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="p-10 text-center text-xs text-zinc-400">
                      No se encontraron insumos con los filtros actuales.
                    </td>
                  </tr>
                ) : (
                  filteredItems.map(item => {
                    const stock = getItemStock(item.id);
                    const avgCost = getItemAvgCost(item.id);
                    const isLow = stock <= item.minStock;
                    const isOut = stock <= 0;

                    return (
                      <tr key={item.id} className="hover:bg-zinc-50/50 dark:hover:bg-zinc-800/30 transition-colors">
                        <th scope="row" className="p-4 text-left font-normal">
                          <div className="font-semibold text-zinc-900 dark:text-zinc-100 flex items-center gap-2">
                            {item.name}
                            {item.isPrepared && (
                              <span className="text-[10px] font-mono bg-purple-500/10 text-purple-600 dark:text-purple-400 px-2 py-0.5 rounded-full font-bold">
                                Preparado
                              </span>
                            )}
                          </div>
                          <div className="text-[11px] text-zinc-500 font-mono">
                            SKU: {item.sku} • Barra: {item.barcode}
                          </div>
                        </th>
                        <td data-label="Categoría" className="p-4 text-xs font-semibold capitalize text-zinc-600 dark:text-zinc-400">
                          {item.category.replace('_', ' ')}
                        </td>
                        <td data-label="Stock" className="p-4 font-mono font-bold text-xs tabular-nums">
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              type="button"
                              title={`Restar 1 ${item.unit}`}
                              onClick={() => handleQuickStockStep(item, -1)}
                              className="w-6 h-6 rounded-lg border border-zinc-200 dark:border-zinc-700 flex items-center justify-center text-zinc-500 hover:text-rose-600 hover:border-rose-300 dark:hover:border-rose-800 transition-colors"
                            >
                              <Minus className="w-3 h-3" />
                            </button>
                            <span className={`text-base min-w-[2.5rem] text-center ${isOut ? 'text-rose-500' : isLow ? 'text-amber-500' : 'text-zinc-900 dark:text-white'}`}>
                              {stock}
                            </span>
                            <button
                              type="button"
                              title={`Sumar 1 ${item.unit}`}
                              onClick={() => handleQuickStockStep(item, 1)}
                              className="w-6 h-6 rounded-lg border border-zinc-200 dark:border-zinc-700 flex items-center justify-center text-zinc-500 hover:text-emerald-600 hover:border-emerald-300 dark:hover:border-emerald-800 transition-colors"
                            >
                              <Plus className="w-3 h-3" />
                            </button>
                            <span className="text-zinc-500 ml-0.5">{item.unit}</span>
                          </div>
                        </td>
                        <td data-label="Mínimo" className="p-4 text-xs font-mono text-zinc-500 tabular-nums">
                          Min: {item.minStock} / Reorden: {item.reorderPoint}
                        </td>
                        <td data-label="Costo Prom." className="p-4 text-xs font-mono font-semibold tabular-nums text-zinc-900 dark:text-white">
                          S/ {avgCost.toFixed(2)}
                        </td>
                        <td data-label="Estado" className="p-4 text-center">
                          <span className={`inline-flex px-2.5 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider ${
                            isOut
                              ? 'bg-rose-500/10 text-rose-600 dark:text-rose-400'
                              : isLow
                              ? 'bg-amber-500/10 text-amber-600 dark:text-amber-400'
                              : 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400'
                          }`}>
                            {isOut ? 'Agotado' : isLow ? 'Stock Bajo' : 'Óptimo'}
                          </span>
                        </td>
                        <td data-label="Acciones" className="p-4 text-right">
                          <div className="flex items-center justify-end gap-1">
                            <button
                              type="button"
                              title="Ingreso de Stock"
                              onClick={() => openMovementModal('ingreso', item)}
                              className="p-2 rounded-lg text-zinc-400 hover:text-emerald-600 hover:bg-emerald-50 dark:hover:bg-emerald-950/30 transition-colors"
                            >
                              <ArrowDownLeft className="w-4 h-4" />
                            </button>
                            <button
                              type="button"
                              title="Registrar Merma"
                              onClick={() => openMovementModal('merma', item)}
                              className="p-2 rounded-lg text-zinc-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/30 transition-colors"
                            >
                              <TrendingDown className="w-4 h-4" />
                            </button>
                            <button
                              type="button"
                              title="Imprimir Etiquetas Adhesivas"
                              onClick={() => setLabelModalData({ item })}
                              className="p-2 rounded-lg text-zinc-400 hover:text-amber-600 hover:bg-amber-50 dark:hover:bg-amber-950/30 transition-colors"
                            >
                              <Printer className="w-4 h-4" />
                            </button>
                            <button
                              type="button"
                              title="Editar Insumo"
                              onClick={() => openEditItemModal(item)}
                              className="p-2 rounded-lg text-zinc-400 hover:text-blue-600 hover:bg-blue-50 dark:hover:bg-blue-950/30 transition-colors"
                            >
                              <Pencil className="w-4 h-4" />
                            </button>
                            <button
                              type="button"
                              title="Eliminar Insumo"
                              onClick={() => handleDeleteItemConfirm(item)}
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
        </div>
      )}

      {/* TAB 2: LOTES FEFO */}
      {activeTab === 'lots' && (
        <div className="space-y-4">
          {/* Interactive KPI Filter Cards */}
          <div className="grid grid-cols-2 md:grid-cols-4 gap-2.5 sm:gap-4">
            <button
              type="button"
              onClick={() => setLotFilter(prev => prev === 'expired' ? 'all' : 'expired')}
              className={`text-left p-4 rounded-2xl border transition-all ${
                lotFilter === 'expired'
                  ? 'ring-2 ring-rose-500 bg-rose-50 dark:bg-rose-950/40 border-rose-300 dark:border-rose-800'
                  : 'bg-rose-50 dark:bg-rose-950/20 border-rose-200 dark:border-rose-900/50 hover:border-rose-300'
              }`}
            >
              <span className="text-xs font-bold text-rose-700 dark:text-rose-400 block mb-1">Vencidos</span>
              <span className="text-2xl font-black font-mono text-rose-700 dark:text-rose-300">
                {expiringSummary.expired.length} lotes
              </span>
            </button>
            <button
              type="button"
              onClick={() => setLotFilter(prev => prev === 'urgent' ? 'all' : 'urgent')}
              className={`text-left p-4 rounded-2xl border transition-all ${
                lotFilter === 'urgent'
                  ? 'ring-2 ring-amber-500 bg-amber-50 dark:bg-amber-950/40 border-amber-300 dark:border-amber-800'
                  : 'bg-amber-50 dark:bg-amber-950/20 border-amber-200 dark:border-amber-900/50 hover:border-amber-300'
              }`}
            >
              <span className="text-xs font-bold text-amber-700 dark:text-amber-400 block mb-1">Vencen Hoy / 24h</span>
              <span className="text-2xl font-black font-mono text-amber-700 dark:text-amber-300">
                {expiringSummary.today.length + expiringSummary.in1Day.length} lotes
              </span>
            </button>
            <button
              type="button"
              onClick={() => setLotFilter(prev => prev === 'soon' ? 'all' : 'soon')}
              className={`text-left p-4 rounded-2xl border transition-all ${
                lotFilter === 'soon'
                  ? 'ring-2 ring-amber-500 bg-amber-50 dark:bg-amber-950/40 border-amber-300 dark:border-amber-800'
                  : 'bg-amber-50 dark:bg-amber-950/20 border-amber-200 dark:border-amber-900/50 hover:border-amber-300'
              }`}
            >
              <span className="text-xs font-bold text-amber-700 dark:text-amber-400 block mb-1">Vencen en 48h - 72h</span>
              <span className="text-2xl font-black font-mono text-amber-700 dark:text-amber-300">
                {expiringSummary.in2Days.length + expiringSummary.in3Days.length} lotes
              </span>
            </button>
            <button
              type="button"
              onClick={() => setLotFilter('all')}
              className={`text-left p-4 rounded-2xl border transition-all ${
                lotFilter === 'all'
                  ? 'ring-2 ring-emerald-500 bg-emerald-50 dark:bg-emerald-950/40 border-emerald-300 dark:border-emerald-800'
                  : 'bg-emerald-50 dark:bg-emerald-950/20 border-emerald-200 dark:border-emerald-900/50 hover:border-emerald-300'
              }`}
            >
              <span className="text-xs font-bold text-emerald-700 dark:text-emerald-400 block mb-1">Todos Activos</span>
              <span className="text-2xl font-black font-mono text-emerald-700 dark:text-emerald-300">
                {scopedLots.filter(l => l.quantity > 0).length} en total
              </span>
            </button>
          </div>

          {/* Lot Search */}
          <div className="flex items-center gap-2">
            <div className="relative flex-1 max-w-md">
              <Search className="w-4 h-4 text-zinc-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                placeholder="Buscar por código de lote o insumo..."
                value={lotSearch}
                onChange={(e) => setLotSearch(e.target.value)}
                className="w-full pl-9 pr-3 py-2 bg-erp-card border border-erp-border rounded-xl text-xs font-medium"
              />
            </div>
            {lotFilter !== 'all' && (
              <button
                type="button"
                onClick={() => setLotFilter('all')}
                className="px-3 py-2 rounded-xl border border-zinc-200 dark:border-zinc-800 text-xs font-semibold text-zinc-600 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800 whitespace-nowrap shrink-0"
              >
                Limpiar filtro
              </button>
            )}
          </div>

          <div className="erp-table-wrapper bg-erp-card border border-erp-border rounded-3xl overflow-hidden shadow-sm">
            <table className="erp-stack-table w-full text-left text-sm">
              <thead className="bg-zinc-50 dark:bg-zinc-800/60 text-xs font-bold text-zinc-500 uppercase tracking-wider border-b border-zinc-200 dark:border-zinc-800">
                <tr>
                  <th className="p-4">Código Lote</th>
                  <th className="p-4">Insumo</th>
                  <th className="p-4">Stock Restante</th>
                  <th className="p-4">Elaboración</th>
                  <th className="p-4">Vencimiento</th>
                  <th className="p-4">Origen</th>
                  <th className="p-4 text-right">Acciones</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-200 dark:divide-zinc-800">
                {filteredLots.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="p-10 text-center text-xs text-zinc-400">
                      No hay lotes activos que coincidan con el filtro.
                    </td>
                  </tr>
                ) : (
                  filteredLots.map(lot => {
                    const itm = items.find(i => i.id === lot.itemId);
                    const isExp = lot.expiresAt && new Date(lot.expiresAt).getTime() < inventoryNowMs;
                    const isPeps = pepsPriorityLotIds.has(lot.id);

                    return (
                      <tr key={lot.id} className="hover:bg-zinc-50/50 dark:hover:bg-zinc-800/30 transition-colors">
                        <th scope="row" className="p-4 text-left font-mono font-bold text-xs text-amber-600 dark:text-amber-400">
                          <div>{lot.code}</div>
                          {isPeps && (
                            <span className="inline-block mt-1 px-1.5 py-0.5 rounded bg-yellow-400 text-black text-[9px] font-black uppercase tracking-wider font-sans">
                              Usar primero · PEPS
                            </span>
                          )}
                          {lot.status && (
                            <span className={`inline-block mt-1 ml-1 px-1.5 py-0.5 rounded text-[9px] font-black uppercase font-sans ${
                              lot.status === 'liberado'
                                ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                                : lot.status === 'en_evaluacion'
                                  ? 'bg-rose-500/15 text-rose-700 dark:text-rose-300'
                                  : 'bg-amber-500/15 text-amber-700 dark:text-amber-300'
                            }`}>
                              {lot.status === 'liberado' ? 'Liberado' : lot.status === 'en_evaluacion' ? 'En eval.' : 'En espera'}
                            </span>
                          )}
                        </th>
                        <td data-label="Insumo" className="p-4">
                          <div className="font-semibold text-zinc-900 dark:text-white">{itm?.name || 'Insumo eliminado'}</div>
                          <div className="text-[11px] text-zinc-500 font-mono">
                            {itm?.sku}
                            {(lot.storageLocation || itm?.storageLocation) && (
                              <span className="ml-2 px-1.5 py-0.5 rounded bg-zinc-100 dark:bg-zinc-800 text-zinc-600 dark:text-zinc-300 font-sans font-semibold">
                                {lot.storageLocation || itm?.storageLocation}
                              </span>
                            )}
                          </div>
                        </td>
                        <td data-label="Restante" className="p-4 font-mono font-bold text-xs tabular-nums">
                          {lot.quantity} / {lot.initialQuantity} {itm?.unit}
                        </td>
                        <td data-label="Elaboración" className="p-4 text-xs text-zinc-500">
                          {new Date(lot.producedAt).toLocaleDateString()}
                        </td>
                        <td data-label="Vencimiento" className="p-4 text-xs font-semibold">
                          <span className={isExp ? 'text-rose-500 font-bold' : 'text-zinc-700 dark:text-zinc-300'}>
                            {lot.expiresAt ? new Date(lot.expiresAt).toLocaleDateString() : 'Sin caducidad'}
                          </span>
                        </td>
                        <td data-label="Origen" className="p-4 capitalize text-xs text-zinc-500">
                          {lot.source}
                        </td>
                        <td data-label="Acciones" className="p-4 text-right">
                          <div className="flex items-center justify-end gap-1">
                            <button
                              type="button"
                              title="Dar de baja por merma"
                              onClick={() => handleWasteLotQuick(lot)}
                              className="p-2 rounded-lg text-zinc-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/30 transition-colors"
                            >
                              <AlertTriangle className="w-4 h-4" />
                            </button>
                            {itm && (
                              <button
                                type="button"
                                title="Imprimir Etiqueta"
                                onClick={() => setLabelModalData({ item: itm, lot, isPepsPriority: isPeps })}
                                className="p-2 rounded-lg text-zinc-400 hover:text-amber-600 hover:bg-amber-50 dark:hover:bg-amber-950/30 transition-colors"
                              >
                                <Printer className="w-4 h-4" />
                              </button>
                            )}
                            <button
                              type="button"
                              title="Editar Lote"
                              onClick={() => openEditLotModal(lot)}
                              className="p-2 rounded-lg text-zinc-400 hover:text-blue-600 hover:bg-blue-50 dark:hover:bg-blue-950/30 transition-colors"
                            >
                              <Pencil className="w-4 h-4" />
                            </button>
                            <button
                              type="button"
                              title="Eliminar Lote"
                              onClick={() => handleDeleteLotConfirm(lot)}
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
        </div>
      )}

      {/* TAB 3: KARDEX & MERMAS */}
      {activeTab === 'kardex' && (
        <div className="space-y-4">
          <div className="flex flex-wrap sm:flex-nowrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 flex-1 min-w-0">
              <div className="relative flex-1 min-w-[140px]">
                <Search className="w-4 h-4 text-zinc-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  placeholder="Buscar por insumo, nota o responsable..."
                  value={kardexSearch}
                  onChange={(e) => setKardexSearch(e.target.value)}
                  className="w-full pl-9 pr-3 py-2 bg-erp-card border border-erp-border rounded-xl text-xs font-medium"
                />
              </div>

              <select
                value={kardexTypeFilter}
                onChange={(e) => setKardexTypeFilter(e.target.value)}
                className="w-40 sm:w-48 px-2.5 py-2 bg-erp-card border border-erp-border rounded-xl text-xs font-medium shrink-0"
              >
                <option value="all">Todos los tipos</option>
                <option value="ingreso">Ingreso</option>
                <option value="merma">Merma</option>
                <option value="consumo">Consumo</option>
                <option value="ajuste">Ajuste</option>
                <option value="conteo">Conteo Auditoría</option>
                <option value="produccion_in">Producción (+)</option>
                <option value="produccion_out">Producción (-)</option>
                <option value="transfer_in">Transferencia (+)</option>
                <option value="transfer_out">Transferencia (-)</option>
                <option value="reposicion">Reposición</option>
              </select>
            </div>

            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={() => openMovementModal('ingreso')}
                className="px-3 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors"
              >
                <ArrowDownLeft className="w-3.5 h-3.5" />
                Ingreso
              </button>
              <button
                type="button"
                onClick={() => openMovementModal('merma')}
                className="px-3 py-2 bg-rose-600 hover:bg-rose-700 text-white rounded-xl text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors"
              >
                <TrendingDown className="w-3.5 h-3.5" />
                Merma
              </button>
            </div>
          </div>

          <div className="erp-table-wrapper bg-erp-card border border-erp-border rounded-3xl overflow-hidden shadow-sm">
            <table className="erp-stack-table w-full text-left text-sm">
              <thead className="bg-zinc-50 dark:bg-zinc-800/60 text-xs font-bold text-zinc-500 uppercase tracking-wider border-b border-zinc-200 dark:border-zinc-800">
                <tr>
                  <th className="p-4">Fecha &amp; Hora</th>
                  <th className="p-4">Insumo</th>
                  <th className="p-4">Tipo Movimiento</th>
                  <th className="p-4">Cantidad</th>
                  <th className="p-4">Costo U.</th>
                  <th className="p-4">Responsable / Nota</th>
                  <th className="p-4 text-right">Acciones</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-200 dark:divide-zinc-800">
                {filteredMovements.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="p-12 text-center text-xs text-zinc-400">
                      No hay movimientos registrados que coincidan con el filtro.
                    </td>
                  </tr>
                ) : (
                  filteredMovements.map(m => {
                    const itm = items.find(i => i.id === m.itemId);
                    const isPositive = m.quantity > 0;

                    return (
                      <tr key={m.id} className="hover:bg-zinc-50/50 dark:hover:bg-zinc-800/30 transition-colors">
                        <th scope="row" className="p-4 text-left text-xs text-zinc-500 font-mono font-normal">
                          {new Date(m.createdAt).toLocaleString()}
                        </th>
                        <td data-label="Insumo" className="p-4">
                          <div className="font-semibold text-zinc-900 dark:text-white">{itm?.name || 'Insumo eliminado'}</div>
                          <div className="text-[11px] text-zinc-500 font-mono">{itm?.sku}</div>
                        </td>
                        <td data-label="Movimiento" className="p-4">
                          <span className={`inline-flex px-2 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider ${
                            m.type === 'ingreso' || m.type === 'produccion_in' || m.type === 'reposicion'
                              ? 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400'
                              : m.type === 'merma'
                              ? 'bg-rose-500/10 text-rose-600 dark:text-rose-400'
                              : 'bg-zinc-500/10 text-zinc-600 dark:text-zinc-400'
                          }`}>
                            {m.type.replace('_', ' ')}
                          </span>
                        </td>
                        <td data-label="Cantidad" className="p-4 font-mono font-bold text-xs tabular-nums">
                          <span className={isPositive ? 'text-emerald-500' : 'text-rose-500'}>
                            {isPositive ? `+${m.quantity}` : m.quantity} {itm?.unit}
                          </span>
                        </td>
                        <td data-label="Costo U." className="p-4 font-mono text-xs text-zinc-500 tabular-nums">
                          S/ {m.unitCost.toFixed(2)}
                        </td>
                        <td data-label="Nota" className="p-4 text-xs text-zinc-600 dark:text-zinc-400">
                          <div>{m.note || '--'}</div>
                          <div className="text-[10px] text-zinc-400 font-mono">Por: {m.userName}</div>
                        </td>
                        <td data-label="Acciones" className="p-4 text-right">
                          <div className="flex items-center justify-end gap-1">
                            <button
                              type="button"
                              title="Editar Movimiento"
                              onClick={() => openEditMovementModal(m)}
                              className="p-2 rounded-lg text-zinc-400 hover:text-blue-600 hover:bg-blue-50 dark:hover:bg-blue-950/30 transition-colors"
                            >
                              <Pencil className="w-4 h-4" />
                            </button>
                            <button
                              type="button"
                              title="Eliminar y Revertir"
                              onClick={() => handleDeleteMovementConfirm(m)}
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
        </div>
      )}

      {/* TAB 4: PRODUCCIÓN DE MASAS + TABLERO POR TURNO */}
      {activeTab === 'production' && (
        <div className="space-y-6">
          <ProductionShiftBoard
            onQuickProduce={(itemId, suggestedQty, location, responsible) => {
              setProdItem(itemId);
              setProdQty(Math.max(1, suggestedQty));
              const noteParts = [];
              if (location) noteParts.push(`Ubic: ${location}`);
              if (responsible) noteParts.push(`Resp: ${responsible}`);
              if (noteParts.length > 0) setProdNotes(noteParts.join(' · '));
              dispatchToast('Lote precargado', `Se cargaron ${Math.max(1, suggestedQty)} unidades en el formulario de producción.`, 'info');
            }}
          />
          <div className="grid grid-cols-1 lg:grid-cols-5 gap-6">
          <div className="lg:col-span-3 bg-erp-card border border-erp-border rounded-3xl p-6 shadow-sm space-y-5">
            <div className="flex items-center gap-3">
              <div className="p-3 bg-purple-500/10 text-purple-600 dark:text-purple-400 rounded-2xl">
                <Sparkles className="w-6 h-6" />
              </div>
              <div>
                <h3 className="text-lg font-black text-zinc-900 dark:text-white">
                  Registro de Lote de Producción Interna
                </h3>
                <p className="text-xs text-zinc-500 dark:text-zinc-400">
                  Transforma materias primas en masas o salsas preparadas con etiqueta térmica y código QR FEFO.
                </p>
              </div>
            </div>

            <div className="space-y-4">
              <div>
                <label className="text-xs font-bold text-zinc-700 dark:text-zinc-300 block mb-1">
                  Producto / Masa a Elaborar
                </label>
                <select
                  value={prodItem}
                  onChange={(e) => handleSelectProdItem(e.target.value)}
                  className="w-full px-4 py-2.5 bg-zinc-50 dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 rounded-xl text-sm font-semibold"
                >
                  {(preparedItems.length > 0 ? preparedItems : items).map(i => (
                    <option key={i.id} value={i.id}>{i.name} ({i.unit})</option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="text-xs font-bold text-zinc-700 dark:text-zinc-300 block mb-1">
                    Cantidad Producida
                  </label>
                  <input
                    type="number"
                    min="1"
                    step="0.5"
                    value={prodQty}
                    onChange={(e) => setProdQty(Number(e.target.value))}
                    className="w-full px-4 py-2 bg-zinc-50 dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 rounded-xl text-sm font-mono font-bold"
                  />
                </div>
                <div>
                  <label className="text-xs font-bold text-zinc-700 dark:text-zinc-300 block mb-1">
                    Vida Útil (Días en Cámara)
                  </label>
                  <input
                    type="number"
                    min="1"
                    value={prodShelfDays}
                    onChange={(e) => setProdShelfDays(Number(e.target.value))}
                    className="w-full px-4 py-2 bg-zinc-50 dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 rounded-xl text-sm font-mono font-bold"
                  />
                </div>
              </div>

              {/* Editable Ingredients Consumed */}
              <div className="p-4 bg-purple-500/5 border border-purple-500/20 rounded-2xl space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-purple-700 dark:text-purple-300">
                    Ingredientes Consumidos en esta Tanda
                  </span>
                  <button
                    type="button"
                    onClick={handleAddProdIngredient}
                    className="px-2.5 py-1 rounded-lg bg-purple-600 hover:bg-purple-700 text-white text-[11px] font-bold flex items-center gap-1 whitespace-nowrap shrink-0 transition-colors"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    Añadir Ingrediente
                  </button>
                </div>

                {prodIngredients.length === 0 ? (
                  <p className="text-xs text-zinc-400">
                    Sin ingredientes asignados (solo se creará el lote producido).
                  </p>
                ) : (
                  <div className="space-y-2">
                    {prodIngredients.map((line, idx) => {
                      const raw = items.find(i => i.id === line.itemId);
                      return (
                        <div key={idx} className="flex items-center gap-2">
                          <select
                            value={line.itemId}
                            onChange={(e) => {
                              const val = e.target.value;
                              setProdIngredients(prev => prev.map((l, i) => i === idx ? { ...l, itemId: val } : l));
                            }}
                            className="flex-1 px-3 py-1.5 bg-white dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 rounded-xl text-xs font-medium"
                          >
                            {items.map(i => (
                              <option key={i.id} value={i.id}>
                                {i.name} ({getItemStock(i.id)} {i.unit})
                              </option>
                            ))}
                          </select>
                          <input
                            type="number"
                            step="0.05"
                            min="0.01"
                            value={line.qty}
                            onChange={(e) => {
                              const val = Number(e.target.value);
                              setProdIngredients(prev => prev.map((l, i) => i === idx ? { ...l, qty: val } : l));
                            }}
                            className="w-24 px-2.5 py-1.5 bg-white dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 rounded-xl text-xs font-mono font-bold"
                          />
                          <span className="text-[11px] font-mono text-zinc-500 w-8">{raw?.unit || ''}</span>
                          <button
                            type="button"
                            onClick={() => setProdIngredients(prev => prev.filter((_, i) => i !== idx))}
                            className="p-1.5 text-zinc-400 hover:text-rose-500 rounded-lg"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              <div>
                <label className="text-xs font-bold text-zinc-700 dark:text-zinc-300 block mb-1">
                  Notas de Horneado / Temperatura de Fermentación
                </label>
                <input
                  type="text"
                  placeholder="ej. Fermentación 48h a 18°C en cámara fría..."
                  value={prodNotes}
                  onChange={(e) => setProdNotes(e.target.value)}
                  className="w-full px-4 py-2 bg-zinc-50 dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 rounded-xl text-xs"
                />
              </div>

              <button
                type="button"
                onClick={handleExecuteProduction}
                className="w-full py-3 bg-purple-600 hover:bg-purple-700 text-white font-bold text-sm rounded-xl shadow-lg shadow-purple-600/20 flex items-center justify-center gap-2 whitespace-nowrap shrink-0 transition-all"
              >
                <Sparkles className="w-4 h-4" />
                Producir Lote &amp; Generar Etiquetas Adhesivas
              </button>
            </div>
          </div>

          {/* Production History with Edit / Delete / Print */}
          <div className="lg:col-span-2 bg-erp-card border border-erp-border rounded-3xl p-6 shadow-sm space-y-4">
            <h4 className="text-sm font-black text-zinc-900 dark:text-white flex items-center gap-2">
              <History className="w-4 h-4 text-purple-500" />
              Historial de Tandas Producidas ({productionLots.length})
            </h4>

            {productionLots.length === 0 ? (
              <div className="p-8 text-center text-xs text-zinc-400">
                Aún no hay lotes de producción registrados.
              </div>
            ) : (
              <div className="space-y-2.5 max-h-[520px] overflow-y-auto pr-1">
                {productionLots.map(lot => {
                  const itm = items.find(i => i.id === lot.itemId);
                  return (
                    <div
                      key={lot.id}
                      className="p-3.5 rounded-2xl bg-zinc-50 dark:bg-zinc-800/40 border border-zinc-200 dark:border-zinc-800 space-y-2"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="font-mono font-bold text-xs text-purple-600 dark:text-purple-400">
                            {lot.code}
                          </div>
                          <div className="font-semibold text-xs text-zinc-900 dark:text-white truncate">
                            {itm?.name || 'Preparado'}
                          </div>
                        </div>
                        <span className="font-mono font-bold text-xs text-zinc-800 dark:text-zinc-200 whitespace-nowrap">
                          {lot.quantity}/{lot.initialQuantity} {itm?.unit}
                        </span>
                      </div>

                      <div className="flex items-center justify-between text-[11px] text-zinc-500">
                        <span>Vence: {lot.expiresAt ? new Date(lot.expiresAt).toLocaleDateString() : 'N/A'}</span>
                        <div className="flex items-center gap-1">
                          {itm && (
                            <button
                              type="button"
                              title="Imprimir etiqueta"
                              onClick={() => setLabelModalData({ item: itm, lot })}
                              className="p-1.5 rounded-lg text-zinc-400 hover:text-amber-600 hover:bg-amber-50 dark:hover:bg-amber-950/30"
                            >
                              <Printer className="w-3.5 h-3.5" />
                            </button>
                          )}
                          <button
                            type="button"
                            title="Editar tanda"
                            onClick={() => openEditLotModal(lot)}
                            className="p-1.5 rounded-lg text-zinc-400 hover:text-blue-600 hover:bg-blue-50 dark:hover:bg-blue-950/30"
                          >
                            <Pencil className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            title="Eliminar tanda"
                            onClick={() => handleDeleteLotConfirm(lot)}
                            className="p-1.5 rounded-lg text-zinc-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/30"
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
        </div>
      )}

      {/* TAB 5: ESCANDALLOS BOM */}
      {activeTab === 'recipes' && <RecipeEditor />}

      {/* TAB 6: COMPRAS & PROVEEDORES */}
      {activeTab === 'purchases' && <PurchasesPanel />}

      {/* TAB 7: TRANSFERENCIAS */}
      {activeTab === 'transfers' && <TransfersPanel />}

      {/* TAB 8: AUDITORÍA */}
      {activeTab === 'audit' && <AuditPanel />}

      {/* TAB 9: ESTÁNDARES DE COCINA */}
      {activeTab === 'standards' && <KitchenStandardsPanel />}

      {/* TAB 10: REPORTES */}
      {activeTab === 'reports' && <ReportsPanel />}

      {/* MODAL: ETIQUETAS ADHESIVAS (DESIGNER) */}
      {labelModalData && (
        <LabelDesigner
          item={labelModalData.item}
          lot={labelModalData.lot}
          isPepsPriority={labelModalData.isPepsPriority}
          isOpen={Boolean(labelModalData)}
          onClose={() => setLabelModalData(null)}
        />
      )}

      {/* MODAL: CREAR / EDITAR INSUMO */}
      {isEditingItem && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-erp-card border border-erp-border rounded-3xl max-w-xl w-full p-6 shadow-2xl max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-lg font-black text-zinc-900 dark:text-white">
                {editingItemData.id ? 'Editar Insumo' : 'Nuevo Insumo de Cocina'}
              </h3>
              <button
                type="button"
                onClick={() => setIsEditingItem(false)}
                className="p-1.5 rounded-xl text-zinc-400 hover:text-zinc-600 dark:hover:text-zinc-200"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-4 mb-6">
              <div>
                <label className="text-xs text-zinc-500 block mb-1">Nombre del Insumo</label>
                <input
                  type="text"
                  placeholder="ej. Queso Fior di Latte Artesanal"
                  value={editingItemData.name || ''}
                  onChange={(e) => setEditingItemData(prev => ({ ...prev, name: e.target.value }))}
                  className="w-full px-3 py-2 bg-zinc-50 dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 rounded-xl text-sm font-semibold"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-xs text-zinc-500 block mb-1">SKU (Opcional)</label>
                  <input
                    type="text"
                    placeholder="Auto-generado si vacío"
                    value={editingItemData.sku || ''}
                    onChange={(e) => setEditingItemData(prev => ({ ...prev, sku: e.target.value }))}
                    className="w-full px-3 py-2 bg-zinc-50 dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 rounded-xl text-xs font-mono"
                  />
                </div>
                <div>
                  <label className="text-xs text-zinc-500 block mb-1">Código de Barras (Opcional)</label>
                  <input
                    type="text"
                    placeholder="Auto-generado si vacío"
                    value={editingItemData.barcode || ''}
                    onChange={(e) => setEditingItemData(prev => ({ ...prev, barcode: e.target.value }))}
                    className="w-full px-3 py-2 bg-zinc-50 dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 rounded-xl text-xs font-mono"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-xs text-zinc-500 block mb-1">Categoría</label>
                  <select
                    value={editingItemData.category || 'masas'}
                    onChange={(e) => setEditingItemData(prev => ({ ...prev, category: e.target.value }))}
                    className="w-full px-3 py-2 bg-zinc-50 dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 rounded-xl text-xs font-semibold"
                  >
                    <option value="masas">Masas &amp; Harinas</option>
                    <option value="quesos">Quesos</option>
                    <option value="salsas">Salsas</option>
                    <option value="toppings">Toppings</option>
                    <option value="empaques">Empaques</option>
                    <option value="bebidas">Bebidas</option>
                    <option value="insumos_generales">Insumos Generales</option>
                  </select>
                </div>
                <div>
                  <label className="text-xs text-zinc-500 block mb-1">Unidad de Medida</label>
                  <select
                    value={editingItemData.unit || 'kg'}
                    onChange={(e) => setEditingItemData(prev => ({ ...prev, unit: e.target.value as InventoryItem['unit'] }))}
                    className="w-full px-3 py-2 bg-zinc-50 dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 rounded-xl text-xs font-semibold"
                  >
                    <option value="kg">Kilogramos (kg)</option>
                    <option value="g">Gramos (g)</option>
                    <option value="l">Litros (l)</option>
                    <option value="ml">Mililitros (ml)</option>
                    <option value="und">Unidades (und)</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="text-xs text-zinc-500 block mb-1">Costo Unitario (S/)</label>
                  <input
                    type="number"
                    step="0.01"
                    value={editingItemData.costPerUnit ?? 0}
                    onChange={(e) => setEditingItemData(prev => ({ ...prev, costPerUnit: Number(e.target.value) }))}
                    className="w-full px-3 py-2 bg-zinc-50 dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 rounded-xl text-xs font-mono font-bold"
                  />
                </div>
                <div>
                  <label className="text-xs text-zinc-500 block mb-1">Stock Mínimo</label>
                  <input
                    type="number"
                    value={editingItemData.minStock ?? 0}
                    onChange={(e) => setEditingItemData(prev => ({ ...prev, minStock: Number(e.target.value) }))}
                    className="w-full px-3 py-2 bg-zinc-50 dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 rounded-xl text-xs font-mono"
                  />
                </div>
                <div>
                  <label className="text-xs text-zinc-500 block mb-1">Pto. Reorden</label>
                  <input
                    type="number"
                    value={editingItemData.reorderPoint ?? 0}
                    onChange={(e) => setEditingItemData(prev => ({ ...prev, reorderPoint: Number(e.target.value) }))}
                    className="w-full px-3 py-2 bg-zinc-50 dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 rounded-xl text-xs font-mono"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-xs text-zinc-500 block mb-1">Ubicación Codificada</label>
                  <input
                    type="text"
                    placeholder="ej. G01 · E-P02"
                    value={editingItemData.storageLocation || ''}
                    onChange={(e) => setEditingItemData(prev => ({ ...prev, storageLocation: e.target.value }))}
                    className="w-full px-3 py-2 bg-zinc-50 dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 rounded-xl text-xs font-mono"
                  />
                </div>
                <div>
                  <label className="text-xs text-zinc-500 block mb-1">Utensilio Estándar</label>
                  <input
                    type="text"
                    placeholder="ej. Cuchara 60 g"
                    value={editingItemData.utensil || ''}
                    onChange={(e) => setEditingItemData(prev => ({ ...prev, utensil: e.target.value }))}
                    className="w-full px-3 py-2 bg-zinc-50 dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 rounded-xl text-xs"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-xs text-zinc-500 block mb-1">Vida Útil (Días, opcional)</label>
                  <input
                    type="number"
                    min="0"
                    placeholder="ej. 15"
                    value={editingItemData.shelfLifeDays ?? ''}
                    onChange={(e) => setEditingItemData(prev => ({
                      ...prev,
                      shelfLifeDays: e.target.value ? Number(e.target.value) : undefined,
                    }))}
                    className="w-full px-3 py-2 bg-zinc-50 dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 rounded-xl text-xs font-mono"
                  />
                </div>
                <div>
                  <label className="text-xs text-zinc-500 block mb-1">Proveedor Principal</label>
                  <select
                    value={editingItemData.supplierIds?.[0] || ''}
                    onChange={(e) => setEditingItemData(prev => ({
                      ...prev,
                      supplierIds: e.target.value ? [e.target.value] : [],
                    }))}
                    className="w-full px-3 py-2 bg-zinc-50 dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 rounded-xl text-xs font-semibold"
                  >
                    <option value="">Sin proveedor asignado</option>
                    {suppliers.map(s => (
                      <option key={s.id} value={s.id}>{s.name}</option>
                    ))}
                  </select>
                </div>
              </div>

              {!editingItemData.id && (
                <div className="p-3 rounded-2xl bg-emerald-500/5 border border-emerald-500/20">
                  <label className="text-xs font-bold text-emerald-700 dark:text-emerald-400 block mb-1">
                    Stock Inicial en esta Sucursal ({editingItemData.unit || 'kg'})
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    value={initialStockInput}
                    onChange={(e) => setInitialStockInput(Number(e.target.value))}
                    className="w-full px-3 py-2 bg-white dark:bg-zinc-800 border border-emerald-200 dark:border-emerald-800 rounded-xl text-xs font-mono font-bold"
                  />
                </div>
              )}

              <div className="flex flex-wrap items-center gap-4 pt-2">
                <label className="flex items-center gap-2 text-xs font-semibold cursor-pointer">
                  <input
                    type="checkbox"
                    checked={editingItemData.trackLots ?? true}
                    onChange={(e) => setEditingItemData(prev => ({ ...prev, trackLots: e.target.checked }))}
                    className="rounded text-amber-600 focus:ring-amber-500/20"
                  />
                  Controlar Lotes &amp; Vencimiento (FEFO)
                </label>
                <label className="flex items-center gap-2 text-xs font-semibold cursor-pointer">
                  <input
                    type="checkbox"
                    checked={editingItemData.isPrepared ?? false}
                    onChange={(e) => setEditingItemData(prev => ({ ...prev, isPrepared: e.target.checked }))}
                    className="rounded text-amber-600 focus:ring-amber-500/20"
                  />
                  Es Preparado Interno (Masa/Salsa)
                </label>
              </div>
            </div>

            <div className="flex items-center justify-end gap-3 pt-4 border-t border-zinc-200 dark:border-zinc-800">
              <button
                type="button"
                onClick={() => setIsEditingItem(false)}
                className="px-5 py-2.5 rounded-xl border border-zinc-200 dark:border-zinc-700 text-zinc-700 dark:text-zinc-300 font-semibold text-xs whitespace-nowrap shrink-0 transition-colors"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={handleSaveItem}
                className="px-5 py-2.5 rounded-xl text-white font-semibold text-xs shadow-sm whitespace-nowrap shrink-0 transition-opacity hover:opacity-95"
                style={{ backgroundColor: customization.primaryColor }}
              >
                Guardar Insumo
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL: REGISTRO MANUAL DE MOVIMIENTO (INGRESO / MERMA) */}
      {movementModal.isOpen && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-erp-card border border-erp-border rounded-3xl max-w-lg w-full p-6 shadow-2xl">
            <h3 className="text-lg font-black text-zinc-900 dark:text-white mb-1 capitalize">
              {movementModal.type === 'ingreso' ? 'Registrar Ingreso Manual' : 'Registrar Merma / Pérdida'}
            </h3>
            {movementModal.item ? (
              <p className="text-xs text-zinc-500 mb-4">
                {movementModal.item.name} ({movementModal.item.unit})
              </p>
            ) : (
              <div className="mb-4 mt-3">
                <label className="text-xs text-zinc-500 block mb-1">Insumo</label>
                <select
                  value={movSelectedItemId}
                  onChange={(e) => {
                    const id = e.target.value;
                    setMovSelectedItemId(id);
                    const found = items.find(i => i.id === id);
                    if (found) setMovCost(found.costPerUnit);
                  }}
                  className="w-full px-3 py-2 bg-zinc-50 dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 rounded-xl text-xs font-semibold"
                >
                  {items.map(i => (
                    <option key={i.id} value={i.id}>{i.name} ({i.unit})</option>
                  ))}
                </select>
              </div>
            )}

            <div className="space-y-4 mb-6">
              <div>
                <label className="text-xs text-zinc-500 block mb-1">
                  Cantidad ({(movementModal.item || items.find(i => i.id === movSelectedItemId))?.unit || 'und'})
                </label>
                <input
                  type="number"
                  step="0.01"
                  min="0.01"
                  value={movQty}
                  onChange={(e) => setMovQty(Number(e.target.value))}
                  className="w-full px-3 py-2 bg-zinc-50 dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 rounded-xl text-sm font-mono font-bold"
                />
              </div>

              {movementModal.type === 'ingreso' && (
                <div>
                  <label className="text-xs text-zinc-500 block mb-1">Costo Unitario (S/)</label>
                  <input
                    type="number"
                    step="0.01"
                    value={movCost}
                    onChange={(e) => setMovCost(Number(e.target.value))}
                    className="w-full px-3 py-2 bg-zinc-50 dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 rounded-xl text-sm font-mono"
                  />
                </div>
              )}

              {movementModal.type === 'merma' && (
                <div>
                  <label className="text-xs text-zinc-500 block mb-1">Causa de la Merma</label>
                  <select
                    value={movReason}
                    onChange={(e) => setMovReason(e.target.value as WasteReason)}
                    className="w-full px-3 py-2 bg-zinc-50 dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 rounded-xl text-xs font-semibold"
                  >
                    <option value="error_cocina">Error en Cocina / Quema de masa</option>
                    <option value="caducidad">Vencimiento / Caducidad</option>
                    <option value="devolucion">Devolución de cliente</option>
                    <option value="temperatura">Pérdida de cadena de frío</option>
                    <option value="rotura">Rotura / Accidente físico</option>
                    <option value="otro">Otro motivo</option>
                  </select>
                </div>
              )}

              <div>
                <label className="text-xs text-zinc-500 block mb-1">Detalle / Justificación</label>
                <input
                  type="text"
                  placeholder="ej. Sobrante no aprovechable tras servicio..."
                  value={movNote}
                  onChange={(e) => setMovNote(e.target.value)}
                  className="w-full px-3 py-2 bg-zinc-50 dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 rounded-xl text-xs"
                />
              </div>
            </div>

            <div className="flex items-center justify-end gap-3 pt-4 border-t border-zinc-200 dark:border-zinc-800">
              <button
                type="button"
                onClick={() => setMovementModal({ isOpen: false, type: 'ingreso' })}
                className="px-5 py-2.5 rounded-xl border border-zinc-200 dark:border-zinc-700 text-zinc-700 dark:text-zinc-300 font-semibold text-xs whitespace-nowrap shrink-0 transition-colors"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={handleConfirmMovement}
                className={`px-6 py-2.5 rounded-xl text-white font-bold text-xs shadow-lg whitespace-nowrap shrink-0 transition-all ${
                  movementModal.type === 'ingreso'
                    ? 'bg-emerald-600 hover:bg-emerald-700 shadow-emerald-600/20'
                    : 'bg-rose-600 hover:bg-rose-700 shadow-rose-600/20'
                }`}
              >
                Registrar Movimiento
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL: EDITAR LOTE */}
      {editingLot && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-erp-card border border-erp-border rounded-3xl max-w-lg w-full p-6 shadow-2xl">
            <h3 className="text-lg font-black text-zinc-900 dark:text-white mb-1">
              Editar Lote {editingLot.code}
            </h3>
            <p className="text-xs text-zinc-500 mb-4">
              {items.find(i => i.id === editingLot.itemId)?.name || 'Insumo'}
            </p>

            <div className="space-y-4 mb-6">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-xs text-zinc-500 block mb-1">Cantidad Restante</label>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    value={editLotQty}
                    onChange={(e) => setEditLotQty(Number(e.target.value))}
                    className="w-full px-3 py-2 bg-zinc-50 dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 rounded-xl text-sm font-mono font-bold"
                  />
                </div>
                <div>
                  <label className="text-xs text-zinc-500 block mb-1">Costo Unitario (S/)</label>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    value={editLotCost}
                    onChange={(e) => setEditLotCost(Number(e.target.value))}
                    className="w-full px-3 py-2 bg-zinc-50 dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 rounded-xl text-sm font-mono"
                  />
                </div>
              </div>

              <div>
                <label className="text-xs text-zinc-500 block mb-1">Fecha de Vencimiento</label>
                <M3DatePicker
                  value={editLotExpires}
                  onChange={(val) => setEditLotExpires(val)}
                  allowClear
                  ariaLabel="Fecha de Vencimiento"
                  className="w-full inline-flex items-center justify-between gap-2 px-3 py-2 bg-zinc-50 dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 rounded-xl text-xs font-mono text-zinc-900 dark:text-white"
                />
              </div>

              <div>
                <label className="text-xs text-zinc-500 block mb-1">Notas del Lote</label>
                <input
                  type="text"
                  value={editLotNotes}
                  onChange={(e) => setEditLotNotes(e.target.value)}
                  placeholder="Observaciones de conservación o tanda..."
                  className="w-full px-3 py-2 bg-zinc-50 dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 rounded-xl text-xs"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-xs text-zinc-500 block mb-1">Estado de Liberación</label>
                  <select
                    value={editLotStatus}
                    onChange={(e) => setEditLotStatus(e.target.value as 'en_espera' | 'liberado' | 'en_evaluacion')}
                    className="w-full px-3 py-2 bg-zinc-50 dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 rounded-xl text-xs font-semibold"
                  >
                    <option value="en_espera">En espera</option>
                    <option value="liberado">Liberado para uso</option>
                    <option value="en_evaluacion">En evaluación</option>
                  </select>
                </div>
                <div>
                  <label className="text-xs text-zinc-500 block mb-1">Ubicación (Cámara / Nivel)</label>
                  <input
                    type="text"
                    placeholder="ej. G01 · D-P01"
                    value={editLotLocation}
                    onChange={(e) => setEditLotLocation(e.target.value)}
                    className="w-full px-3 py-2 bg-zinc-50 dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 rounded-xl text-xs font-mono"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-xs text-zinc-500 block mb-1">Responsable</label>
                  <input
                    type="text"
                    placeholder="Nombre del encargado"
                    value={editLotResponsible}
                    onChange={(e) => setEditLotResponsible(e.target.value)}
                    className="w-full px-3 py-2 bg-zinc-50 dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 rounded-xl text-xs"
                  />
                </div>
                <div>
                  <label className="text-xs text-zinc-500 block mb-1">Uso Previsto</label>
                  <input
                    type="text"
                    placeholder="ej. Discos 32cm · turno noche"
                    value={editLotIntendedUse}
                    onChange={(e) => setEditLotIntendedUse(e.target.value)}
                    className="w-full px-3 py-2 bg-zinc-50 dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 rounded-xl text-xs"
                  />
                </div>
              </div>
            </div>

            <div className="flex items-center justify-end gap-3 pt-4 border-t border-zinc-200 dark:border-zinc-800">
              <button
                type="button"
                onClick={() => setEditingLot(null)}
                className="px-5 py-2.5 rounded-xl border border-zinc-200 dark:border-zinc-700 text-zinc-700 dark:text-zinc-300 font-semibold text-xs whitespace-nowrap shrink-0 transition-colors"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={handleSaveLotEdit}
                className="px-5 py-2.5 rounded-xl text-white font-semibold text-xs shadow-sm whitespace-nowrap shrink-0 transition-opacity hover:opacity-95"
                style={{ backgroundColor: customization.primaryColor }}
              >
                Guardar Cambios
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL: EDITAR MOVIMIENTO KARDEX */}
      {editingMovement && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-erp-card border border-erp-border rounded-3xl max-w-lg w-full p-6 shadow-2xl">
            <h3 className="text-lg font-black text-zinc-900 dark:text-white mb-1">
              Editar Movimiento de Kardex
            </h3>
            <p className="text-xs text-zinc-500 mb-4">
              {items.find(i => i.id === editingMovement.itemId)?.name || 'Insumo'} • Tipo: {editingMovement.type.replace('_', ' ')}
            </p>

            <div className="space-y-4 mb-6">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-xs text-zinc-500 block mb-1">Cantidad (+ ingreso / - salida)</label>
                  <input
                    type="number"
                    step="0.01"
                    value={editMovQty}
                    onChange={(e) => setEditMovQty(Number(e.target.value))}
                    className="w-full px-3 py-2 bg-zinc-50 dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 rounded-xl text-sm font-mono font-bold"
                  />
                </div>
                <div>
                  <label className="text-xs text-zinc-500 block mb-1">Costo Unitario (S/)</label>
                  <input
                    type="number"
                    step="0.01"
                    value={editMovCost}
                    onChange={(e) => setEditMovCost(Number(e.target.value))}
                    className="w-full px-3 py-2 bg-zinc-50 dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 rounded-xl text-sm font-mono"
                  />
                </div>
              </div>

              {editingMovement.type === 'merma' && (
                <div>
                  <label className="text-xs text-zinc-500 block mb-1">Causa de Merma</label>
                  <select
                    value={editMovReason}
                    onChange={(e) => setEditMovReason(e.target.value as WasteReason)}
                    className="w-full px-3 py-2 bg-zinc-50 dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 rounded-xl text-xs font-semibold"
                  >
                    <option value="error_cocina">Error en Cocina / Quema de masa</option>
                    <option value="caducidad">Vencimiento / Caducidad</option>
                    <option value="devolucion">Devolución de cliente</option>
                    <option value="temperatura">Pérdida de cadena de frío</option>
                    <option value="rotura">Rotura / Accidente físico</option>
                    <option value="otro">Otro motivo</option>
                  </select>
                </div>
              )}

              <div>
                <label className="text-xs text-zinc-500 block mb-1">Nota / Justificación</label>
                <input
                  type="text"
                  value={editMovNote}
                  onChange={(e) => setEditMovNote(e.target.value)}
                  className="w-full px-3 py-2 bg-zinc-50 dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 rounded-xl text-xs"
                />
              </div>
            </div>

            <div className="flex items-center justify-end gap-3 pt-4 border-t border-zinc-200 dark:border-zinc-800">
              <button
                type="button"
                onClick={() => setEditingMovement(null)}
                className="px-5 py-2.5 rounded-xl border border-zinc-200 dark:border-zinc-700 text-zinc-700 dark:text-zinc-300 font-semibold text-xs whitespace-nowrap shrink-0 transition-colors"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={handleSaveMovementEdit}
                className="px-5 py-2.5 rounded-xl text-white font-semibold text-xs shadow-sm whitespace-nowrap shrink-0 transition-opacity hover:opacity-95"
                style={{ backgroundColor: customization.primaryColor }}
              >
                Guardar Movimiento
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
