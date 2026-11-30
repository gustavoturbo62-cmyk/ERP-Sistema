import React from 'react';
import { useInventory } from '../../context/InventoryContext';
import { useSettings } from '../../context/SettingsContext';
import { BarChart3, TrendingDown, AlertTriangle, Layers, DollarSign, Download } from 'lucide-react';

export const ReportsPanel: React.FC = () => {
  const { movements, items, stockLevels, lots } = useInventory();
  const { activeTenant, branchScope, dispatchToast } = useSettings();
  const activeTenantId = activeTenant?.id || 'tenant-1';
  const isConsolidated = branchScope === 'consolidated';

  // 1. Mermas por causa (filtradas por sucursal salvo modo consolidado)
  const wasteMovements = movements.filter(
    m => m.type === 'merma' && (isConsolidated || m.tenantId === activeTenantId)
  );
  const wasteByReason: Record<string, { count: number; totalCost: number }> = {};

  wasteMovements.forEach(m => {
    const reason = m.wasteReason || 'otro';
    if (!wasteByReason[reason]) {
      wasteByReason[reason] = { count: 0, totalCost: 0 };
    }
    wasteByReason[reason].count += 1;
    wasteByReason[reason].totalCost += Math.abs(m.quantity * m.unitCost);
  });

  // 2. Top insumos valorizados en inventario (usando costo promedio ponderado avgCost)
  const inventoryValuation = items.map(item => {
    const scopedStocks = stockLevels.filter(
      s => s.itemId === item.id && (isConsolidated || s.tenantId === activeTenantId)
    );
    const qty = scopedStocks.reduce((acc, s) => acc + s.quantity, 0);
    const value = scopedStocks.reduce(
      (acc, s) => acc + s.quantity * (s.avgCost > 0 ? s.avgCost : item.costPerUnit),
      0
    );
    return { item, qty, value };
  }).sort((a, b) => b.value - a.value);

  const scopedActiveLotsCount = lots.filter(
    l => l.quantity > 0 && (isConsolidated || l.tenantId === activeTenantId)
  ).length;

  const totalWarehouseValuation = inventoryValuation.reduce((acc, i) => acc + i.value, 0);

  const handleExportCSV = () => {
    const headers = ['SKU', 'Insumo', 'Categoría', 'Unidad', 'Stock Actual', 'Valorizado (S/)'];
    const rows = inventoryValuation.map(({ item, qty, value }) => [
      item.sku,
      `"${item.name.replace(/"/g, '""')}"`,
      item.category,
      item.unit,
      qty,
      value.toFixed(2),
    ]);
    const csv = [headers.join(','), ...rows.map(r => r.join(','))].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `inventario-valorizado-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    dispatchToast('Reporte Exportado', 'Se descargó el archivo CSV de valorización de inventario.', 'success');
  };

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-end">
        <button
          type="button"
          onClick={handleExportCSV}
          className="px-4 py-2 rounded-xl bg-zinc-900 dark:bg-white text-white dark:text-zinc-900 text-xs font-bold flex items-center gap-2 whitespace-nowrap shrink-0 hover:opacity-90 transition-opacity"
        >
          <Download className="w-4 h-4" />
          Exportar Valorización CSV
        </button>
      </div>
      {/* KPI Cards */}
      <div className="grid grid-cols-2 md:grid-cols-3 gap-2.5 sm:gap-6">
        <div className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-3xl p-6 shadow-sm">
          <div className="flex items-center justify-between mb-2">
            <span className="text-xs font-bold uppercase tracking-wider text-zinc-400">
              Valorización Total Bodega
            </span>
            <DollarSign className="w-5 h-5 text-amber-500" />
          </div>
          <div className="text-3xl font-black font-mono text-zinc-900 dark:text-white">
            S/ {totalWarehouseValuation.toFixed(2)}
          </div>
          <p className="text-xs text-zinc-500 mt-1">
            Basado en costo ponderado promedio de insumos activos.
          </p>
        </div>

        <div className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-3xl p-6 shadow-sm">
          <div className="flex items-center justify-between mb-2">
            <span className="text-xs font-bold uppercase tracking-wider text-zinc-400">
              Total Mermas Registradas
            </span>
            <TrendingDown className="w-5 h-5 text-rose-500" />
          </div>
          <div className="text-3xl font-black font-mono text-rose-600 dark:text-rose-400">
            S/ {wasteMovements.reduce((sum, m) => sum + Math.abs(m.quantity * m.unitCost), 0).toFixed(2)}
          </div>
          <p className="text-xs text-zinc-500 mt-1">
            {wasteMovements.length} eventos de merma registrados.
          </p>
        </div>

        <div className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-3xl p-6 shadow-sm">
          <div className="flex items-center justify-between mb-2">
            <span className="text-xs font-bold uppercase tracking-wider text-zinc-400">
              Lotes FEFO Activos
            </span>
            <Layers className="w-5 h-5 text-emerald-500" />
          </div>
          <div className="text-3xl font-black font-mono text-emerald-600 dark:text-emerald-400">
            {scopedActiveLotsCount}
          </div>
          <p className="text-xs text-zinc-500 mt-1">
            Lotes en almacén con control de rotación y fecha de vencimiento.
          </p>
        </div>
      </div>

      {/* Two column charts */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Mermas por causa */}
        <div className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-3xl p-6 shadow-sm">
          <h4 className="text-sm font-bold text-zinc-900 dark:text-white mb-4 flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 text-amber-500" />
            Mermas y Pérdidas por Causa
          </h4>

          {Object.keys(wasteByReason).length === 0 ? (
            <div className="p-8 text-center text-xs text-zinc-400">
              No se han registrado mermas en este período.
            </div>
          ) : (
            <div className="space-y-3">
              {Object.entries(wasteByReason).map(([reason, data]) => (
                <div key={reason} className="p-3 rounded-2xl bg-zinc-50 dark:bg-zinc-800/40 border border-zinc-100 dark:border-zinc-800 flex items-center justify-between">
                  <div className="capitalize text-xs font-semibold text-zinc-800 dark:text-zinc-200">
                    {reason.replace('_', ' ')} ({data.count} ocurrencias)
                  </div>
                  <div className="font-mono font-bold text-xs text-rose-600 dark:text-rose-400">
                    S/ {data.totalCost.toFixed(2)}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Top Insumos por Valor en Almacén */}
        <div className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-3xl p-6 shadow-sm">
          <h4 className="text-sm font-bold text-zinc-900 dark:text-white mb-4 flex items-center gap-2">
            <BarChart3 className="w-4 h-4 text-amber-500" />
            Top Insumos por Capital Invertido
          </h4>

          <div className="space-y-3">
            {inventoryValuation.slice(0, 5).map(({ item, qty, value }) => (
              <div key={item.id} className="p-3 rounded-2xl bg-zinc-50 dark:bg-zinc-800/40 border border-zinc-100 dark:border-zinc-800 flex items-center justify-between">
                <div>
                  <div className="text-xs font-semibold text-zinc-800 dark:text-zinc-200">{item.name}</div>
                  <div className="text-[11px] text-zinc-500 font-mono">
                    Stock: {qty} {item.unit}
                  </div>
                </div>
                <div className="font-mono font-bold text-xs text-zinc-900 dark:text-white">
                  S/ {value.toFixed(2)}
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
};
