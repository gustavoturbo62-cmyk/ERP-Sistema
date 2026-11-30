import React, { useEffect, useMemo, useState } from 'react';
import {
  Bath,
  Check,
  ChefHat,
  Compass,
  DoorOpen,
  LayoutGrid,
  LogOut,
  Map as MapIcon,
  Monitor,
  Users,
  Wine,
  Sparkles,
  Lock,
} from 'lucide-react';
import {
  FloorPlanFixture,
  PublicReservation,
  RestaurantTable,
} from '../../types/catalog';
import {
  buildDefaultFixturesForZone,
  loadBranchFloorZonesRecord,
} from '../pos/POSFloorPlanBuilder';
import { isTableReservedForSlot } from '../../utils/posOperations';

const FIXTURES_STORAGE_KEY = 'kh_floor_plan_fixtures_v1';

function loadAllFixtures(): FloorPlanFixture[] {
  try {
    const raw = localStorage.getItem(FIXTURES_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) return parsed;
    }
  } catch {
    // ignore
  }
  return [];
}

function getDefaultTablePosition(index: number, total: number): { x: number; y: number } {
  const cols = total <= 4 ? 2 : total <= 9 ? 3 : 4;
  const col = index % cols;
  const row = Math.floor(index / cols);
  const totalRows = Math.max(1, Math.ceil(total / cols));

  const xSpan = 60;
  const xStart = 26;
  const x = xStart + (col / Math.max(1, cols - 1)) * xSpan;

  const ySpan = 46;
  const yStart = 32;
  const y = totalRows === 1 ? 54 : yStart + (row / Math.max(1, totalRows - 1)) * ySpan;

  return {
    x: Math.round(Math.max(16, Math.min(86, x))),
    y: Math.round(Math.max(26, Math.min(78, y))),
  };
}

function getFixtureBoxSize(fix: FloorPlanFixture): { w: number; h: number } {
  const sz = fix.size || 'md';
  if (fix.type === 'wall') {
    const widths = { sm: 90, md: 140, lg: 200, xl: 260 };
    return { w: widths[sz], h: 16 };
  }
  if (fix.type === 'bar' || fix.type === 'kitchen') {
    const widths = { sm: 130, md: 165, lg: 205, xl: 250 };
    const heights = { sm: 48, md: 56, lg: 64, xl: 72 };
    return { w: widths[sz], h: heights[sz] };
  }
  if (fix.type === 'entrance' || fix.type === 'exit') {
    const widths = { sm: 96, md: 120, lg: 148, xl: 175 };
    return { w: widths[sz], h: 40 };
  }
  const widths = { sm: 112, md: 140, lg: 170, xl: 200 };
  const heights = { sm: 46, md: 54, lg: 62, xl: 70 };
  return { w: widths[sz], h: heights[sz] };
}

function computeProximityHints(
  tableX: number,
  tableY: number,
  fixtures: FloorPlanFixture[]
): { near: string[]; far: string[] } {
  const landmarks = fixtures.filter((f) => f.type !== 'wall');
  if (landmarks.length === 0) return { near: [], far: [] };

  const ranked = landmarks
    .map((f) => ({
      label: f.label,
      dist: Math.hypot(tableX - f.x, tableY - f.y),
    }))
    .sort((a, b) => a.dist - b.dist);

  const near = ranked
    .filter((r) => r.dist <= 36)
    .slice(0, 2)
    .map((r) => r.label);

  const far = ranked
    .filter((r) => r.dist >= 52)
    .slice(-1)
    .map((r) => r.label);

  if (near.length === 0 && ranked.length > 0) {
    near.push(ranked[0].label);
  }

  return { near, far };
}

interface InteractiveFloorPlanPickerProps {
  tenantId: string;
  tenantName: string;
  branchTables: RestaurantTable[];
  reservations: PublicReservation[];
  date: string;
  time: string;
  guests: number;
  durationMinutes: number;
  selectedZone: string;
  selectedTableId: string;
  onChangeZone: (zone: string) => void;
  onSelectTable: (table: RestaurantTable | null) => void;
}

export const InteractiveFloorPlanPicker: React.FC<InteractiveFloorPlanPickerProps> = ({
  tenantId,
  tenantName,
  branchTables,
  reservations,
  date,
  time,
  guests,
  durationMinutes,
  selectedZone,
  selectedTableId,
  onChangeZone,
  onSelectTable,
}) => {
  const [viewMode, setViewMode] = useState<'map' | 'list'>('map');
  const [allFixtures, setAllFixtures] = useState<FloorPlanFixture[]>(() => loadAllFixtures());

  useEffect(() => {
    const onStorage = (e: StorageEvent) => {
      if (e.key === FIXTURES_STORAGE_KEY && e.newValue) {
        try {
          const parsed = JSON.parse(e.newValue);
          if (Array.isArray(parsed)) setAllFixtures(parsed);
        } catch {
          // ignore
        }
      }
    };
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, []);

  const availableZones = useMemo(() => {
    const record = loadBranchFloorZonesRecord();
    const configured = record.zonesByTenant?.[tenantId] || [];
    const fromTables = branchTables.map((t) => t.zone).filter(Boolean);
    const merged = Array.from(new Set([...configured, ...fromTables]));
    return merged.length > 0 ? merged : ['Salón Principal'];
  }, [tenantId, branchTables]);

  const effectiveZone = availableZones.includes(selectedZone)
    ? selectedZone
    : availableZones[0];

  const zoneTables = useMemo(
    () => branchTables.filter((t) => t.zone === effectiveZone),
    [branchTables, effectiveZone]
  );

  const zoneFixtures = useMemo(() => {
    const saved = allFixtures.filter(
      (f) => f.tenantId === tenantId && f.zone === effectiveZone
    );
    if (saved.length > 0) return saved;
    const record = loadBranchFloorZonesRecord();
    if (record.seededZones[`${tenantId}::${effectiveZone}`]) {
      return [];
    }
    return buildDefaultFixturesForZone(tenantId, effectiveZone);
  }, [allFixtures, tenantId, effectiveZone]);

  const tableStates = useMemo(() => {
    const map = new Map<
      string,
      {
        reservedBy: PublicReservation | null;
        tooSmall: boolean;
        selectable: boolean;
        x: number;
        y: number;
      }
    >();
    const todayStr = new Date().toISOString().split('T')[0];

    zoneTables.forEach((table, idx) => {
      const fallbackPos = getDefaultTablePosition(idx, zoneTables.length);
      const x = typeof table.x === 'number' ? table.x : fallbackPos.x;
      const y = typeof table.y === 'number' ? table.y : fallbackPos.y;

      let reservedBy = isTableReservedForSlot(
        reservations,
        tenantId,
        table.id,
        date,
        time,
        durationMinutes
      );

      // Also check legacy inline POS table.reservation if reserving for today around the same time
      if (!reservedBy && date === todayStr && table.reservation?.time) {
        const inlineMatch = isTableReservedForSlot(
          [
            {
              id: `inline-${table.id}`,
              code: 'POS',
              tenantId,
              type: 'mesa',
              date: todayStr,
              time: table.reservation.time,
              tableId: table.id,
              customerName: table.reservation.customerName,
              customerPhone: '',
              status: 'confirmada',
              createdAt: new Date().toISOString(),
            },
          ],
          tenantId,
          table.id,
          date,
          time,
          durationMinutes
        );
        reservedBy = inlineMatch;
      }

      const tooSmall = table.capacity < guests;
      const selectable = !reservedBy && !tooSmall;
      map.set(table.id, { reservedBy, tooSmall, selectable, x, y });
    });

    return map;
  }, [zoneTables, reservations, tenantId, date, time, guests, durationMinutes]);

  const selectedTable = useMemo(
    () => branchTables.find((t) => t.id === selectedTableId) || null,
    [branchTables, selectedTableId]
  );

  const selectedTableHints = useMemo(() => {
    if (!selectedTable || selectedTable.zone !== effectiveZone) return null;
    const st = tableStates.get(selectedTable.id);
    if (!st) return null;
    return computeProximityHints(st.x, st.y, zoneFixtures);
  }, [selectedTable, effectiveZone, tableStates, zoneFixtures]);

  // Count available tables per zone for floor tabs
  const availableCountByZone = useMemo(() => {
    const counts: Record<string, number> = {};
    for (const z of availableZones) {
      const tablesInZ = branchTables.filter((t) => t.zone === z);
      counts[z] = tablesInZ.filter((t) => {
        if (t.capacity < guests) return false;
        return !isTableReservedForSlot(
          reservations,
          tenantId,
          t.id,
          date,
          time,
          durationMinutes
        );
      }).length;
    }
    return counts;
  }, [availableZones, branchTables, reservations, tenantId, date, time, guests, durationMinutes]);

  return (
    <div className="space-y-3 pt-2 border-t border-zinc-800">
      {/* Header + Floor Tabs + View Toggle */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
        <div>
          <span className="text-xs font-black uppercase tracking-wider text-amber-400 flex items-center gap-1.5">
            <Compass className="w-3.5 h-3.5" />
            Elige tu mesa en el plano · {tenantName}
          </span>
          <p className="text-[11px] text-zinc-400 mt-0.5">
            Toca una mesa disponible para ubicarla cerca a la barra, entrada o en una zona más tranquila.
          </p>
        </div>

        <div className="inline-flex p-1 rounded-xl bg-zinc-950 border border-zinc-800 self-start sm:self-auto shrink-0">
          <button
            type="button"
            onClick={() => setViewMode('map')}
            className={`px-2.5 py-1 rounded-lg text-[11px] font-bold flex items-center gap-1 transition-colors whitespace-nowrap ${
              viewMode === 'map'
                ? 'bg-amber-500 text-zinc-950'
                : 'text-zinc-400 hover:text-white'
            }`}
          >
            <MapIcon className="w-3.5 h-3.5" />
            <span>Plano 2D</span>
          </button>
          <button
            type="button"
            onClick={() => setViewMode('list')}
            className={`px-2.5 py-1 rounded-lg text-[11px] font-bold flex items-center gap-1 transition-colors whitespace-nowrap ${
              viewMode === 'list'
                ? 'bg-amber-500 text-zinc-950'
                : 'text-zinc-400 hover:text-white'
            }`}
          >
            <LayoutGrid className="w-3.5 h-3.5" />
            <span>Lista</span>
          </button>
        </div>
      </div>

      {/* Floor / Zone Tabs */}
      <div className="flex flex-wrap items-center gap-2">
        {availableZones.map((z) => {
          const active = z === effectiveZone;
          const freeCount = availableCountByZone[z] ?? 0;
          return (
            <button
              key={z}
              type="button"
              onClick={() => onChangeZone(z)}
              className={`px-3 py-1.5 rounded-xl border text-xs font-bold flex items-center gap-1.5 transition-all ${
                active
                  ? 'border-amber-500 bg-amber-500/15 text-amber-300 shadow-xs'
                  : 'border-zinc-800 bg-zinc-950 text-zinc-400 hover:border-zinc-700 hover:text-zinc-200'
              }`}
            >
              <span>{z}</span>
              <span
                className={`px-1.5 py-0.5 rounded-md text-[10px] font-mono ${
                  active
                    ? 'bg-amber-500/25 text-amber-200'
                    : freeCount > 0
                    ? 'bg-emerald-500/15 text-emerald-400'
                    : 'bg-zinc-800 text-zinc-500'
                }`}
              >
                {freeCount} libre{freeCount === 1 ? '' : 's'}
              </span>
            </button>
          );
        })}
      </div>

      {/* Legend */}
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-[11px] text-zinc-400 px-1">
        <span className="inline-flex items-center gap-1.5">
          <span className="w-2.5 h-2.5 rounded-full bg-emerald-500" />
          Disponible
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="w-2.5 h-2.5 rounded-full bg-amber-400 ring-2 ring-amber-400/40" />
          Tu mesa elegida
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="w-2.5 h-2.5 rounded-full bg-rose-500/80" />
          Reservada ({time})
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="w-2.5 h-2.5 rounded-full bg-zinc-600" />
          Capacidad menor a {guests} pers.
        </span>
      </div>

      {/* Interactive 2D Blueprint Canvas OR Mobile List */}
      {viewMode === 'map' ? (
        <div className="overflow-x-auto rounded-2xl border border-zinc-800 bg-zinc-950 shadow-inner">
          <div
            style={{
              backgroundImage:
                'radial-gradient(circle, rgba(255,255,255,0.06) 1px, transparent 1px)',
              backgroundSize: '22px 22px',
            }}
            className="relative min-w-[640px] w-full h-[460px] sm:h-[500px] select-none overflow-hidden"
          >
            {/* Floor watermark */}
            <div className="absolute top-3 left-3.5 z-10 pointer-events-none flex items-center gap-2">
              <span className="px-2.5 py-1 rounded-lg bg-zinc-900/90 border border-zinc-800 text-[10px] font-black uppercase tracking-widest text-zinc-400">
                {effectiveZone}
              </span>
            </div>

            {/* 1. ARCHITECTURAL FIXTURES (Barra, Baños, Cocina, Puertas, Caja, Muros) */}
            {zoneFixtures.map((fix) => {
              const box = getFixtureBoxSize(fix);
              const rot = fix.rotation || 0;
              return (
                <div
                  key={fix.id}
                  style={{
                    left: `${fix.x}%`,
                    top: `${fix.y}%`,
                    width: `${box.w}px`,
                    height: `${box.h}px`,
                    transform: `translate(-50%, -50%) rotate(${rot}deg)`,
                  }}
                  className="absolute z-10 pointer-events-none"
                >
                  {(fix.type === 'entrance' || fix.type === 'exit') && (
                    <div
                      className={`w-full h-full rounded-xl border-2 border-dashed px-2.5 py-1 flex items-center justify-center gap-1.5 ${
                        fix.type === 'entrance'
                          ? 'bg-emerald-950/60 border-emerald-500/50 text-emerald-300'
                          : 'bg-rose-950/50 border-rose-500/45 text-rose-300'
                      }`}
                    >
                      {fix.type === 'entrance' ? (
                        <DoorOpen className="w-3.5 h-3.5 shrink-0" />
                      ) : (
                        <LogOut className="w-3.5 h-3.5 shrink-0" />
                      )}
                      <span className="text-[10px] font-bold truncate">{fix.label}</span>
                    </div>
                  )}

                  {fix.type === 'restroom' && (
                    <div className="w-full h-full rounded-xl bg-sky-950/60 border-2 border-sky-500/45 px-2.5 py-1.5 flex items-center gap-2">
                      <span className="w-6 h-6 rounded-lg bg-sky-500/20 border border-sky-400/40 text-sky-300 flex items-center justify-center shrink-0">
                        <Bath className="w-3.5 h-3.5" />
                      </span>
                      <div className="min-w-0">
                        <span className="text-[10px] font-bold text-sky-100 block truncate">
                          {fix.label}
                        </span>
                        <span className="text-[8px] font-mono text-sky-300/80 block">
                          SS.HH. / WC
                        </span>
                      </div>
                    </div>
                  )}

                  {fix.type === 'bar' && (
                    <div className="w-full h-full flex flex-col justify-between">
                      <div className="w-full flex-1 rounded-xl bg-amber-500/15 border-2 border-amber-500/55 px-3 py-1 flex items-center gap-2">
                        <span className="w-6 h-6 rounded-lg bg-amber-500 text-zinc-950 flex items-center justify-center shrink-0">
                          <Wine className="w-3.5 h-3.5" />
                        </span>
                        <div className="min-w-0">
                          <span className="text-[11px] font-bold text-amber-100 block truncate">
                            {fix.label}
                          </span>
                          <span className="text-[8px] text-amber-300/80 block">
                            Barra & Bebidas
                          </span>
                        </div>
                      </div>
                      <div className="flex items-center justify-around px-3 pt-1">
                        {[0, 1, 2, 3, 4].map((stool) => (
                          <span
                            key={stool}
                            className="w-2.5 h-2.5 rounded-full bg-amber-400/25 border border-amber-400/50 block"
                          />
                        ))}
                      </div>
                    </div>
                  )}

                  {fix.type === 'kitchen' && (
                    <div className="w-full h-full rounded-xl bg-orange-500/15 border-2 border-orange-500/45 px-2.5 py-1 flex items-center gap-2">
                      <span className="w-6 h-6 rounded-lg bg-orange-500 text-zinc-950 flex items-center justify-center shrink-0">
                        <ChefHat className="w-3.5 h-3.5" />
                      </span>
                      <div className="min-w-0">
                        <span className="text-[10px] font-bold text-orange-100 block truncate">
                          {fix.label}
                        </span>
                        <span className="text-[8px] text-orange-300/80 block">
                          Cocina / Horno
                        </span>
                      </div>
                    </div>
                  )}

                  {fix.type === 'cashier' && (
                    <div className="w-full h-full rounded-xl bg-zinc-800/90 border-2 border-zinc-600 px-2.5 py-1 flex items-center gap-2 text-white">
                      <span className="w-5 h-5 rounded-md bg-amber-500 text-zinc-950 flex items-center justify-center shrink-0">
                        <Monitor className="w-3 h-3" />
                      </span>
                      <span className="text-[10px] font-bold truncate">{fix.label}</span>
                    </div>
                  )}

                  {fix.type === 'wall' && (
                    <div className="w-full h-full rounded-full bg-zinc-700 border border-zinc-600 flex items-center justify-center">
                      <span className="text-[7px] font-mono uppercase tracking-widest text-zinc-300 px-1 truncate">
                        {fix.label}
                      </span>
                    </div>
                  )}
                </div>
              );
            })}

            {/* 2. INTERACTIVE TABLES */}
            {zoneTables.map((table) => {
              const st = tableStates.get(table.id);
              if (!st) return null;
              const isSelected = selectedTableId === table.id;
              const rot = table.rotation || 0;
              const cap = Math.max(2, Math.min(12, table.capacity || 4));
              const topChairs = Math.ceil((cap - 2) / 2);
              const bottomChairs = Math.max(1, Math.floor((cap - 2) / 2));

              const shapeSizeClass =
                table.shape === 'rect'
                  ? 'w-32 h-20 rounded-2xl'
                  : table.shape === 'round'
                  ? 'w-24 h-24 rounded-full'
                  : 'w-24 h-22 rounded-2xl';

              const surfaceClass = isSelected
                ? 'border-amber-400 bg-amber-500/20 ring-2 ring-amber-400/50 shadow-lg shadow-amber-500/20'
                : st.reservedBy
                ? 'border-rose-500/50 bg-rose-950/40 opacity-70 cursor-not-allowed'
                : st.tooSmall
                ? 'border-zinc-700 bg-zinc-900/70 opacity-55 cursor-not-allowed'
                : 'border-emerald-500/60 bg-zinc-900/95 hover:border-amber-400 hover:bg-zinc-800/95 cursor-pointer shadow-sm';

              const chairClass = isSelected
                ? 'bg-amber-400/60 border-amber-400'
                : st.reservedBy
                ? 'bg-rose-500/30 border-rose-500/40'
                : st.tooSmall
                ? 'bg-zinc-800 border-zinc-700'
                : 'bg-emerald-500/30 border-emerald-500/50';

              return (
                <button
                  key={table.id}
                  type="button"
                  disabled={!st.selectable && !isSelected}
                  onClick={() => {
                    if (isSelected) {
                      onSelectTable(null);
                    } else if (st.selectable) {
                      onSelectTable(table);
                    }
                  }}
                  title={
                    st.reservedBy
                      ? `${table.name} reservada a las ${st.reservedBy.time}`
                      : st.tooSmall
                      ? `${table.name} tiene capacidad para ${table.capacity} personas (necesitas ${guests})`
                      : `Seleccionar ${table.name} (${table.capacity} pers.)`
                  }
                  style={{
                    left: `${st.x}%`,
                    top: `${st.y}%`,
                    transform: `translate(-50%, -50%) rotate(${rot}deg)`,
                    touchAction: 'manipulation',
                  }}
                  className="absolute z-20 p-1.5 transition-transform active:scale-95 focus:outline-none"
                >
                  {/* Top Chairs */}
                  <div className="flex items-center justify-around px-2.5 mb-1">
                    {Array.from({ length: Math.max(1, topChairs) }).map((_, i) => (
                      <span key={i} className={`w-4 h-1.5 rounded-t-md border ${chairClass}`} />
                    ))}
                  </div>

                  <div className="flex items-center">
                    <span className={`w-1.5 h-5 rounded-l-md border mr-1 shrink-0 ${chairClass}`} />

                    <div
                      className={`relative border-2 p-2 flex flex-col justify-between text-left transition-all ${shapeSizeClass} ${surfaceClass}`}
                    >
                      {isSelected && (
                        <span className="absolute -top-2 -right-2 w-5 h-5 rounded-full bg-amber-400 text-zinc-950 flex items-center justify-center shadow-md">
                          <Check className="w-3 h-3 stroke-[3]" />
                        </span>
                      )}

                      <div className="flex items-start justify-between gap-1">
                        <span className="font-black text-[11px] text-white leading-tight truncate">
                          {table.name}
                        </span>
                        <span className="inline-flex items-center gap-0.5 px-1 py-0.2 rounded text-[9px] font-mono font-bold bg-white/10 text-zinc-200 shrink-0">
                          <Users className="w-2.5 h-2.5" />
                          {table.capacity}
                        </span>
                      </div>

                      {st.reservedBy ? (
                        <span className="text-[9px] font-bold text-rose-300 flex items-center gap-1 truncate">
                          <Lock className="w-2.5 h-2.5 shrink-0" />
                          Res. {st.reservedBy.time}
                        </span>
                      ) : st.tooSmall ? (
                        <span className="text-[9px] font-semibold text-zinc-500 truncate">
                          Máx. {table.capacity} pers.
                        </span>
                      ) : isSelected ? (
                        <span className="text-[9px] font-black text-amber-300 truncate">
                          ✓ Seleccionada
                        </span>
                      ) : (
                        <span className="text-[9px] font-bold text-emerald-400 flex items-center gap-1">
                          <span className="w-1.5 h-1.5 rounded-full bg-emerald-400" />
                          Libre
                        </span>
                      )}
                    </div>

                    <span className={`w-1.5 h-5 rounded-r-md border ml-1 shrink-0 ${chairClass}`} />
                  </div>

                  {/* Bottom Chairs */}
                  <div className="flex items-center justify-around px-2.5 mt-1">
                    {Array.from({ length: Math.max(1, bottomChairs) }).map((_, i) => (
                      <span key={i} className={`w-4 h-1.5 rounded-b-md border ${chairClass}`} />
                    ))}
                  </div>
                </button>
              );
            })}

            {zoneTables.length === 0 && (
              <div className="absolute inset-0 flex flex-col items-center justify-center text-center p-6 pointer-events-none">
                <p className="text-xs font-bold text-zinc-400">
                  No hay mesas configuradas en {effectiveZone}
                </p>
                <p className="text-[11px] text-zinc-500 mt-1">
                  Prueba seleccionando otro piso o ambiente arriba.
                </p>
              </div>
            )}
          </div>
        </div>
      ) : (
        /* Compact List View */
        <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
          {zoneTables.map((table) => {
            const st = tableStates.get(table.id);
            if (!st) return null;
            const isSelected = selectedTableId === table.id;
            const hints = computeProximityHints(st.x, st.y, zoneFixtures);
            return (
              <button
                key={table.id}
                type="button"
                disabled={!st.selectable && !isSelected}
                onClick={() => {
                  if (isSelected) onSelectTable(null);
                  else if (st.selectable) onSelectTable(table);
                }}
                className={`p-3 rounded-2xl border text-left transition-all ${
                  isSelected
                    ? 'border-amber-400 bg-amber-500/15 ring-1 ring-amber-400/50'
                    : st.reservedBy
                    ? 'border-rose-500/40 bg-rose-950/25 opacity-60 cursor-not-allowed'
                    : st.tooSmall
                    ? 'border-zinc-800 bg-zinc-950/60 opacity-50 cursor-not-allowed'
                    : 'border-zinc-800 bg-zinc-950 hover:border-emerald-500/60'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-black text-white truncate">{table.name}</span>
                  <span className="text-[10px] font-mono font-bold text-zinc-300 flex items-center gap-0.5 shrink-0">
                    <Users className="w-3 h-3 text-amber-400" />
                    {table.capacity}
                  </span>
                </div>
                {hints.near.length > 0 && (
                  <p className="text-[10px] text-zinc-400 mt-1 truncate">
                    Cerca de {hints.near[0]}
                  </p>
                )}
                <p
                  className={`text-[10px] font-bold mt-1.5 ${
                    isSelected
                      ? 'text-amber-300'
                      : st.reservedBy
                      ? 'text-rose-400'
                      : st.tooSmall
                      ? 'text-zinc-500'
                      : 'text-emerald-400'
                  }`}
                >
                  {isSelected
                    ? '✓ Seleccionada'
                    : st.reservedBy
                    ? `Reservada (${st.reservedBy.time})`
                    : st.tooSmall
                    ? `Máx. ${table.capacity} pers.`
                    : 'Disponible'}
                </p>
              </button>
            );
          })}
        </div>
      )}

      {/* Selected Table Dynamic Summary & Spatial References */}
      {selectedTable ? (
        <div className="p-3.5 rounded-2xl bg-amber-500/10 border border-amber-500/40 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
          <div className="space-y-0.5 min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <span className="inline-flex items-center gap-1 text-xs font-black text-amber-300">
                <Sparkles className="w-3.5 h-3.5" />
                Mesa elegida: {selectedTable.name}
              </span>
              <span className="px-2 py-0.5 rounded-md bg-zinc-900/80 border border-zinc-700 text-[10px] font-bold text-zinc-200">
                {selectedTable.zone} · {selectedTable.capacity} personas
              </span>
            </div>
            {selectedTableHints && (selectedTableHints.near.length > 0 || selectedTableHints.far.length > 0) && (
              <p className="text-[11px] text-zinc-300">
                {selectedTableHints.near.length > 0 && (
                  <span>Cerca de <strong>{selectedTableHints.near.join(' y ')}</strong></span>
                )}
                {selectedTableHints.near.length > 0 && selectedTableHints.far.length > 0 && ' · '}
                {selectedTableHints.far.length > 0 && (
                  <span>Alejada de <strong>{selectedTableHints.far[0]}</strong></span>
                )}
              </p>
            )}
          </div>
          <button
            type="button"
            onClick={() => onSelectTable(null)}
            className="px-3 py-1.5 rounded-xl bg-zinc-900 hover:bg-zinc-800 border border-zinc-700 text-[11px] font-bold text-zinc-300 whitespace-nowrap shrink-0 self-start sm:self-auto"
          >
            Cambiar mesa
          </button>
        </div>
      ) : (
        <div className="p-3 rounded-xl bg-zinc-950/70 border border-zinc-800 text-[11px] text-zinc-400">
          💡 Toca cualquier mesa en verde del plano para reservar exactamente ese lugar. Si no eliges una, asignaremos automáticamente la mejor mesa disponible en <strong>{effectiveZone}</strong>.
        </div>
      )}
    </div>
  );
};
