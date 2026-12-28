import React, { useState, useEffect, useMemo } from 'react';
import { useSettings } from '../../context/SettingsContext';
import {
  ClipboardCheck,
  CheckCircle2,
  AlertTriangle,
  XCircle,
  Calendar,
  ListChecks,
  Plus,
  Trash2,
  Save,
  RotateCcw,
  Award,
} from 'lucide-react';

type SubTab = 'audit' | 'daily' | 'plan7';
type AuditScore = 0 | 1 | 2; // NO=0, PARCIAL=1, SI=2
type CheckStatus = 'ok' | 'ajustar' | 'na';

interface AuditAreaDef {
  id: string;
  title: string;
  subtitle: string;
  items: string[];
}

const AUDIT_AREAS: AuditAreaDef[] = [
  {
    id: 'area-1',
    title: '01 · Inventario y Almacenamiento',
    subtitle: 'Organización, códigos de ubicación y PEPS',
    items: [
      'Cada producto tiene un lugar definido.',
      'Estantes/cámaras identificados con código.',
      'Productos similares agrupados en la misma zona.',
      'Mayor rotación accesible al frente.',
      'Se respeta la regla PEPS / FIFO.',
      'La prioridad de uso ("Usar primero") está señalizada.',
      'Un empleado nuevo encuentra insumos sin preguntar.',
      'Empaques y secos están organizados y cerrados.',
      'Sin productos mezclados ni en el piso.',
      'Área limpia, ventilada y despejada.',
    ],
  },
  {
    id: 'area-2',
    title: '02 · Producción',
    subtitle: 'Metas por turno y control por diferencia',
    items: [
      'Existe cantidad objetivo por producto y turno.',
      'El equipo sabe cuánto producir sin improvisar.',
      'Se compara inventario listo vs. necesidad del día.',
      'Se calcula la producción por diferencia (faltante).',
      'Se usa tablero diario de producción.',
      'Todo lote producido sale identificado con etiqueta.',
      'Se registra lo que faltó o sobró al final.',
      'El criterio de liberación es comprendido por todos.',
      'El responsable revisa el avance durante el turno.',
      'Se redujo la improvisación y compras de emergencia.',
    ],
  },
  {
    id: 'area-3',
    title: '03 · Porcionado',
    subtitle: 'Fraccionamiento exacto sin calcular a ojo',
    items: [
      'Porciones definidas en gramos/unidades exactas.',
      'La porción corresponde a la capacidad del recipiente.',
      'Envase/empaque adecuado para cada insumo.',
      'La reposición en línea es rápida.',
      'Es fácil detectar excedentes o faltantes.',
      'Se mantiene frescura y cadena de frío.',
      'Evita mermas y desperdicios visibles.',
      'Todo el equipo conoce el estándar de porcionado.',
      'Recipientes porcionados están identificados.',
      'Facilita el abastecimiento entre turnos.',
    ],
  },
  {
    id: 'area-4',
    title: '04 · Estación y Reposición',
    subtitle: 'Flujo de trabajo en línea y abastecimiento',
    items: [
      'Posición fija definida para cada recipiente.',
      'Guía visual de la estación instalada.',
      'El orden físico facilita el armado rápido.',
      'Punto de reposición visible en estación.',
      'Responsable de abastecer claramente definido.',
      'Salsas, masas y utensilios al alcance.',
      'Área de apoyo organizada y despejada.',
      'Estación limpia durante todo el turno.',
      'La reposición ocurre antes de agotarse el insumo.',
      'Combina rapidez con consistencia en hora pico.',
    ],
  },
  {
    id: 'area-5',
    title: '05 · Armado y Estándar',
    subtitle: 'Uniformidad del producto final',
    items: [
      'Referencia visual (SOP) para todas las pizzas.',
      'Secuencia/orden de armado definida.',
      'Cantidades exactas por tamaño claras.',
      'Utensilio estándar asignado por ingrediente.',
      'Se evita armar "al ojo" en hora pico.',
      'Empleado nuevo reproduce el estándar fácilmente.',
      'Ingredientes identificados en la mesa.',
      'Consistencia entre rapidez y calidad.',
      'Guía visual fácil de consultar en cocina.',
      'El cliente recibe siempre la misma experiencia.',
    ],
  },
  {
    id: 'area-6',
    title: '06 · Rutina y Procesos',
    subtitle: 'Apertura, cierre y mejora continua',
    items: [
      'Procesos visibles en cada área de cocina.',
      'Rutina de apertura estandarizada.',
      'Rutina de cierre estandarizada.',
      'Responsables claros por cada etapa.',
      'Estándares de limpieza y orden claros.',
      'Procesos actualizados cuando cambia el menú.',
      'Revisión semanal de estándares programada.',
      'El equipo consulta las fichas/ERP con frecuencia.',
      'La capacitación no depende solo de memoria verbal.',
      'La práctica real coincide con lo documentado.',
    ],
  },
];

const DIAGNOSTIC_MAP = [
  { signal: 'Producto fuera de lugar / búsquedas constantes', meaning: 'Falta codificación de almacén', action: 'Codificar ubicaciones (ej. G01 · E-P02)' },
  { signal: 'Vencimientos frecuentes o lotes olvidados', meaning: 'PEPS / FIFO no aplicado', action: 'Activar cinta "USAR PRIMERO" en etiquetas' },
  { signal: 'Faltantes en hora pico', meaning: 'Sin metas por turno ni punto de reposición', action: 'Configurar Tablero Diario de Producción' },
  { signal: 'Porciones desiguales entre turnos', meaning: 'Cálculo "al ojo" sin utensilio fijo', action: 'Asignar utensilio estándar en Recetas' },
  { signal: 'Costo de insumo mayor al teórico', meaning: 'Merma no medida en preparación', action: 'Usar calculadora Peso Bruto vs. Útil' },
  { signal: 'Dependencia del empleado antiguo', meaning: 'Procesos guardados en la memoria', action: 'Usar Guía Visual de Armado (SOP)' },
];

const DAILY_SECTIONS = [
  {
    id: 'apertura',
    title: 'Antes de Abrir (Apertura)',
    items: [
      'Limpieza inicial del área (superficies, pisos y equipos).',
      'Encender y verificar equipos (refrigeradores, horno, amasadora, extractor).',
      'Revisar productos clave (masas, quesos, salsas, coberturas y envases).',
      'Revisar etiquetas, fechas de caducidad y prioridad PEPS.',
      'Abastecer la estación de armado y dejar todo listo para abrir.',
    ],
  },
  {
    id: 'operacion',
    title: 'Durante la Operación',
    items: [
      'Mantener las estaciones ordenadas y limpias.',
      'Reponer ingredientes antes de que se agoten según demanda.',
      'Seguir estándares de armado, porcionado y utensilio.',
      'Controlar calidad y tiempos de preparación (KDS).',
      'Comunicar y registrar rápido cualquier faltante o merma.',
    ],
  },
  {
    id: 'cierre',
    title: 'Antes de Cerrar (Cierre)',
    items: [
      'Guardar ingredientes correctamente y ordenar inventario.',
      'Registrar pérdidas, mermas y sobrantes del día.',
      'Limpiar y desinfectar equipos y superficies.',
      'Desechar productos vencidos o fuera de estándar.',
      'Reponer / dejar lista la planificación para el día siguiente.',
    ],
  },
];

const SEVEN_DAYS = [
  { day: 1, title: 'Ordenar almacén y cámaras', goal: 'Definir ubicaciones codificadas y agrupar por categoría.' },
  { day: 2, title: 'Tablero y metas de producción', goal: 'Fijar cantidades objetivo por turno en el ERP.' },
  { day: 3, title: 'Estandarizar porcionado y utensilios', goal: 'Definir gramos, recipientes y utensilios por insumo.' },
  { day: 4, title: 'Implementar etiquetado PEPS', goal: 'Imprimir etiquetas con fecha, ubicación y cinta "Usar primero".' },
  { day: 5, title: 'Organizar estación de armado', goal: 'Fijar orden de recipientes y guía visual SOP.' },
  { day: 6, title: 'Rutina de apertura y cierre', goal: 'Aplicar checklist diario con responsable y hora.' },
  { day: 7, title: 'Revisión y mantenimiento', goal: 'Ejecutar auditoría visual y plan de acción semanal.' },
];

const WEEKLY_STANDARDS = ['Área', 'Inventario', 'Etiquetado', 'Estación de armado', 'Apertura', 'Cierre', 'Reposición'];
const WEEK_DAYS = ['LUN', 'MAR', 'MIÉ', 'JUE', 'VIE', 'SÁB', 'DOM'];

interface ActionItem {
  id: string;
  priority: 'alta' | 'media' | 'baja';
  issue: string;
  action: string;
  responsible: string;
  dueDate: string;
  done: boolean;
}

interface AuditHistoryEntry {
  id: string;
  date: string;
  normalizedScore: number;
  rawScore: number;
  level: string;
  tenantId: string;
}

function getOperationLevel(score: number): { label: string; action: string; tone: string } {
  if (score <= 30) return { label: 'Depende de la memoria', action: 'Corregir con urgencia', tone: 'rose' };
  if (score <= 60) return { label: 'Parcialmente estandarizada', action: 'Estructurar procesos', tone: 'amber' };
  if (score <= 80) return { label: 'Operación organizada', action: 'Consolidar el estándar', tone: 'blue' };
  return { label: 'Operación muy estandarizada', action: 'Mantener y revisar', tone: 'emerald' };
}

export const KitchenStandardsPanel: React.FC = () => {
  const { activeTenant, dispatchToast, openNoticeModal } = useSettings();
  const tenantId = activeTenant?.id || 'tenant-1';
  const storagePrefix = `kh_kitchen_standards_${tenantId}`;

  const [subTab, setSubTab] = useState<SubTab>('audit');

  // 1. Visual Audit state
  const [auditResponses, setAuditResponses] = useState<Record<string, AuditScore>>({});
  const [auditHistory, setAuditHistory] = useState<AuditHistoryEntry[]>([]);

  // 2. Daily Checklist state
  const [dailyStatus, setDailyStatus] = useState<Record<string, CheckStatus>>({});
  const [dailyResponsible, setDailyResponsible] = useState('');
  const [dailyNotes, setDailyNotes] = useState('');

  // 3. 7-Day Plan & Weekly tracker
  const [completedDays, setCompletedDays] = useState<Record<number, boolean>>({});
  const [weeklyGrid, setWeeklyGrid] = useState<Record<string, boolean>>({});
  const [actions, setActions] = useState<ActionItem[]>([]);
  const [newActionIssue, setNewActionIssue] = useState('');
  const [newActionText, setNewActionText] = useState('');
  const [newActionResp, setNewActionResp] = useState('');
  const [newActionPriority, setNewActionPriority] = useState<'alta' | 'media' | 'baja'>('alta');

  // Load persisted data per tenant
  useEffect(() => {
    try {
      const raw = localStorage.getItem(storagePrefix);
      if (raw) {
        const parsed = JSON.parse(raw);
        setAuditResponses(parsed.auditResponses || {});
        setAuditHistory(parsed.auditHistory || []);
        setDailyStatus(parsed.dailyStatus || {});
        setDailyResponsible(parsed.dailyResponsible || '');
        setDailyNotes(parsed.dailyNotes || '');
        setCompletedDays(parsed.completedDays || {});
        setWeeklyGrid(parsed.weeklyGrid || {});
        setActions(parsed.actions || []);
      } else {
        setAuditResponses({});
        setAuditHistory([]);
        setDailyStatus({});
        setDailyResponsible('');
        setDailyNotes('');
        setCompletedDays({});
        setWeeklyGrid({});
        setActions([]);
      }
    } catch {
      // ignore corrupted storage
    }
  }, [storagePrefix]);

  // Persist changes per tenant
  useEffect(() => {
    try {
      localStorage.setItem(storagePrefix, JSON.stringify({
        auditResponses,
        auditHistory,
        dailyStatus,
        dailyResponsible,
        dailyNotes,
        completedDays,
        weeklyGrid,
        actions,
      }));
    } catch {
      // ignore storage quota
    }
  }, [storagePrefix, auditResponses, auditHistory, dailyStatus, dailyResponsible, dailyNotes, completedDays, weeklyGrid, actions]);

  const auditSummary = useMemo(() => {
    const areaScores = AUDIT_AREAS.map(area => {
      const score = area.items.reduce((acc, _, idx) => {
        const key = `${area.id}-${idx}`;
        return acc + (auditResponses[key] ?? 0);
      }, 0);
      return { id: area.id, title: area.title, score, max: 20 };
    });
    const rawTotal = areaScores.reduce((acc, a) => acc + a.score, 0);
    const normalized = Math.round((rawTotal / 120) * 100);
    const level = getOperationLevel(normalized);
    const answeredCount = Object.keys(auditResponses).length;
    return { areaScores, rawTotal, normalized, level, answeredCount };
  }, [auditResponses]);

  const handleSaveAuditSnapshot = () => {
    const entry: AuditHistoryEntry = {
      id: `aud-vis-${Date.now()}`,
      date: new Date().toLocaleDateString('es-PE', { day: '2-digit', month: '2-digit', year: 'numeric' }),
      rawScore: auditSummary.rawTotal,
      normalizedScore: auditSummary.normalized,
      level: auditSummary.level.label,
      tenantId,
    };
    setAuditHistory(prev => [entry, ...prev].slice(0, 12));
    dispatchToast('Auditoría Guardada', `Puntaje: ${auditSummary.normalized}/100 (${auditSummary.level.label}).`);
  };

  const handleResetAudit = () => {
    openNoticeModal({
      title: 'Reiniciar Auditoría Visual',
      message: '¿Deseas limpiar las respuestas actuales para iniciar una nueva evaluación desde cero?',
      tone: 'warning',
      confirmLabel: 'Reiniciar',
      cancelLabel: 'Cancelar',
      onConfirm: () => setAuditResponses({}),
    });
  };

  const handleAddAction = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newActionIssue.trim() && !newActionText.trim()) return;
    setActions(prev => [
      {
        id: `act-${Date.now()}`,
        priority: newActionPriority,
        issue: newActionIssue.trim(),
        action: newActionText.trim(),
        responsible: newActionResp.trim() || 'Por asignar',
        dueDate: '',
        done: false,
      },
      ...prev,
    ]);
    setNewActionIssue('');
    setNewActionText('');
    setNewActionResp('');
    dispatchToast('Acción registrada', 'Se añadió al plan de acción de cocina.');
  };

  const toneBadge = (tone: string) => {
    if (tone === 'emerald') return 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/30';
    if (tone === 'blue') return 'bg-blue-500/15 text-blue-700 dark:text-blue-300 border-blue-500/30';
    if (tone === 'amber') return 'bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-500/30';
    return 'bg-rose-500/15 text-rose-700 dark:text-rose-300 border-rose-500/30';
  };

  return (
    <div className="space-y-6">
      {/* Sub-navigation */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-2xl p-4">
        <div className="flex items-center gap-3">
          <div className="p-2.5 rounded-xl bg-amber-500/10 text-amber-600 dark:text-amber-400">
            <Award className="w-5 h-5" />
          </div>
          <div>
            <h2 className="text-base font-black text-zinc-900 dark:text-white">
              Estándares Visuales de Cocina
            </h2>
            <p className="text-xs text-zinc-500 dark:text-zinc-400">
              Auditoría de 60 puntos, checklists de apertura/cierre y plan de implementación en 7 días ({activeTenant?.name || 'Sede'}).
            </p>
          </div>
        </div>

        <div className="inline-flex p-1 rounded-xl bg-zinc-100 dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 self-start sm:self-auto">
          {[
            { id: 'audit' as SubTab, label: 'Auditoría Visual', icon: ClipboardCheck },
            { id: 'daily' as SubTab, label: 'Checklist Diario', icon: ListChecks },
            { id: 'plan7' as SubTab, label: 'Plan 7 Días', icon: Calendar },
          ].map(tab => {
            const Icon = tab.icon;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setSubTab(tab.id)}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold inline-flex items-center gap-1.5 whitespace-nowrap transition-all ${
                  subTab === tab.id
                    ? 'bg-white dark:bg-zinc-900 text-zinc-900 dark:text-white shadow-sm'
                    : 'text-zinc-500 hover:text-zinc-800 dark:hover:text-zinc-200'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                {tab.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* TAB 1: AUDITORÍA VISUAL (BONO 1) */}
      {subTab === 'audit' && (
        <div className="space-y-6">
          {/* Score Header */}
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
            <div className="lg:col-span-2 bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-2xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div>
                <span className="text-[11px] font-bold uppercase tracking-wider text-zinc-400">
                  Puntaje Global Normalizado (SÍ=2 · Parcial=1 · NO=0)
                </span>
                <div className="flex items-baseline gap-3 mt-1">
                  <span className="text-4xl font-black text-zinc-900 dark:text-white">
                    {auditSummary.normalized}
                  </span>
                  <span className="text-sm font-bold text-zinc-400">/ 100 pts ({auditSummary.rawTotal}/120)</span>
                </div>
                <div className={`inline-flex items-center gap-1.5 mt-2 px-3 py-1 rounded-full text-xs font-bold border ${toneBadge(auditSummary.level.tone)}`}>
                  {auditSummary.level.label} — {auditSummary.level.action}
                </div>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={handleResetAudit}
                  className="px-3.5 py-2 rounded-xl border border-zinc-200 dark:border-zinc-700 text-xs font-bold text-zinc-600 dark:text-zinc-300 hover:bg-zinc-50 dark:hover:bg-zinc-800 inline-flex items-center gap-1.5 whitespace-nowrap"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  Reiniciar
                </button>
                <button
                  type="button"
                  onClick={handleSaveAuditSnapshot}
                  className="px-4 py-2 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-xs font-bold inline-flex items-center gap-1.5 whitespace-nowrap shadow-sm"
                >
                  <Save className="w-3.5 h-3.5" />
                  Guardar Evaluación
                </button>
              </div>
            </div>

            <div className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-2xl p-5">
              <div className="text-[11px] font-bold uppercase tracking-wider text-zinc-400 mb-2">
                Últimas Evaluaciones
              </div>
              {auditHistory.length === 0 ? (
                <p className="text-xs text-zinc-500">Aún no hay evaluaciones guardadas para esta sede.</p>
              ) : (
                <div className="space-y-2 max-h-28 overflow-y-auto">
                  {auditHistory.map(h => (
                    <div key={h.id} className="flex items-center justify-between text-xs border-b border-zinc-100 dark:border-zinc-800 pb-1">
                      <span className="font-mono text-zinc-500">{h.date}</span>
                      <span className="font-black text-zinc-900 dark:text-white">{h.normalizedScore}/100</span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>

          {/* 6 Areas Grid */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {AUDIT_AREAS.map((area, areaIdx) => {
              const scoreObj = auditSummary.areaScores[areaIdx];
              const pct = Math.round((scoreObj.score / scoreObj.max) * 100);
              return (
                <div key={area.id} className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-2xl p-5 space-y-3">
                  <div className="flex items-center justify-between border-b border-zinc-100 dark:border-zinc-800 pb-3">
                    <div>
                      <h3 className="text-sm font-black text-zinc-900 dark:text-white">{area.title}</h3>
                      <p className="text-[11px] text-zinc-500">{area.subtitle}</p>
                    </div>
                    <div className="text-right">
                      <div className="text-sm font-black text-amber-600 dark:text-amber-400">{scoreObj.score}/{scoreObj.max}</div>
                      <div className="text-[10px] font-bold text-zinc-400">{pct}%</div>
                    </div>
                  </div>
                  <div className="space-y-2">
                    {area.items.map((label, idx) => {
                      const key = `${area.id}-${idx}`;
                      const current = auditResponses[key];
                      return (
                        <div key={key} className="flex items-center justify-between gap-3 text-xs">
                          <span className="text-zinc-700 dark:text-zinc-300 leading-snug">{idx + 1}. {label}</span>
                          <div className="inline-flex rounded-lg border border-zinc-200 dark:border-zinc-700 overflow-hidden shrink-0">
                            {([
                              { val: 2 as AuditScore, txt: 'SÍ', active: 'bg-emerald-600 text-white' },
                              { val: 1 as AuditScore, txt: 'PARC', active: 'bg-amber-500 text-white' },
                              { val: 0 as AuditScore, txt: 'NO', active: 'bg-rose-600 text-white' },
                            ]).map(opt => (
                              <button
                                key={opt.val}
                                type="button"
                                onClick={() => setAuditResponses(prev => ({ ...prev, [key]: opt.val }))}
                                className={`px-2 py-1 text-[10px] font-black transition-colors ${
                                  current === opt.val
                                    ? opt.active
                                    : 'bg-zinc-50 dark:bg-zinc-800 text-zinc-500 hover:bg-zinc-100 dark:hover:bg-zinc-700'
                                }`}
                              >
                                {opt.txt}
                              </button>
                            ))}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              );
            })}
          </div>

          {/* Diagnostic guide */}
          <div className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-2xl p-5">
            <h3 className="text-sm font-black text-zinc-900 dark:text-white mb-3">
              Del Diagnóstico al Proceso Adecuado
            </h3>
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
              {DIAGNOSTIC_MAP.map((d, i) => (
                <div key={i} className="p-3 rounded-xl bg-zinc-50 dark:bg-zinc-800/60 border border-zinc-100 dark:border-zinc-800 text-xs">
                  <div className="font-bold text-zinc-900 dark:text-white">{d.signal}</div>
                  <div className="text-zinc-500 mt-1">{d.meaning}</div>
                  <div className="text-amber-600 dark:text-amber-400 font-bold mt-1.5">→ {d.action}</div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: CHECKLIST DIARIO APERTURA / OPERACIÓN / CIERRE (BONO 2 DÍA 6) */}
      {subTab === 'daily' && (
        <div className="space-y-5">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            {DAILY_SECTIONS.map(sec => (
              <div key={sec.id} className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-2xl p-5 space-y-3">
                <h3 className="text-sm font-black text-zinc-900 dark:text-white border-b border-zinc-100 dark:border-zinc-800 pb-2">
                  {sec.title}
                </h3>
                <div className="space-y-3">
                  {sec.items.map((item, idx) => {
                    const key = `${sec.id}-${idx}`;
                    const status = dailyStatus[key];
                    return (
                      <div key={key} className="space-y-1.5">
                        <div className="text-xs text-zinc-700 dark:text-zinc-300 leading-snug">{idx + 1}. {item}</div>
                        <div className="inline-flex gap-1.5">
                          <button
                            type="button"
                            onClick={() => setDailyStatus(prev => ({ ...prev, [key]: 'ok' }))}
                            className={`px-2 py-1 rounded-md text-[10px] font-bold inline-flex items-center gap-1 border ${
                              status === 'ok'
                                ? 'bg-emerald-600 text-white border-emerald-600'
                                : 'bg-zinc-50 dark:bg-zinc-800 text-zinc-500 border-zinc-200 dark:border-zinc-700'
                            }`}
                          >
                            <CheckCircle2 className="w-3 h-3" /> OK
                          </button>
                          <button
                            type="button"
                            onClick={() => setDailyStatus(prev => ({ ...prev, [key]: 'ajustar' }))}
                            className={`px-2 py-1 rounded-md text-[10px] font-bold inline-flex items-center gap-1 border ${
                              status === 'ajustar'
                                ? 'bg-amber-500 text-white border-amber-500'
                                : 'bg-zinc-50 dark:bg-zinc-800 text-zinc-500 border-zinc-200 dark:border-zinc-700'
                            }`}
                          >
                            <AlertTriangle className="w-3 h-3" /> Ajustar
                          </button>
                          <button
                            type="button"
                            onClick={() => setDailyStatus(prev => ({ ...prev, [key]: 'na' }))}
                            className={`px-2 py-1 rounded-md text-[10px] font-bold inline-flex items-center gap-1 border ${
                              status === 'na'
                                ? 'bg-zinc-600 text-white border-zinc-600'
                                : 'bg-zinc-50 dark:bg-zinc-800 text-zinc-500 border-zinc-200 dark:border-zinc-700'
                            }`}
                          >
                            <XCircle className="w-3 h-3" /> N/A
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>

          <div className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-2xl p-5 grid grid-cols-1 md:grid-cols-3 gap-4 items-end">
            <div>
              <label className="text-[11px] font-bold uppercase text-zinc-500 block mb-1">Responsable del Turno</label>
              <input
                type="text"
                value={dailyResponsible}
                onChange={(e) => setDailyResponsible(e.target.value)}
                placeholder="Nombre del encargado"
                className="w-full px-3 py-2 rounded-xl bg-zinc-50 dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 text-sm text-zinc-900 dark:text-white"
              />
            </div>
            <div>
              <label className="text-[11px] font-bold uppercase text-zinc-500 block mb-1">Observaciones del Día</label>
              <input
                type="text"
                value={dailyNotes}
                onChange={(e) => setDailyNotes(e.target.value)}
                placeholder="Incidencias, pendientes o mermas detectadas..."
                className="w-full px-3 py-2 rounded-xl bg-zinc-50 dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 text-sm text-zinc-900 dark:text-white"
              />
            </div>
            <div className="flex items-center gap-2 justify-end">
              <button
                type="button"
                onClick={() => {
                  setDailyStatus({});
                  setDailyNotes('');
                  dispatchToast('Checklist reiniciado', 'Listo para un nuevo turno.', 'info');
                }}
                className="px-4 py-2 rounded-xl border border-zinc-200 dark:border-zinc-700 text-xs font-bold text-zinc-600 dark:text-zinc-300 hover:bg-zinc-50 dark:hover:bg-zinc-800 whitespace-nowrap"
              >
                Nuevo Día
              </button>
              <button
                type="button"
                onClick={() => dispatchToast('Checklist Guardado', 'El avance del turno se sincronizó localmente.')}
                className="px-4 py-2 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-xs font-bold whitespace-nowrap"
              >
                Confirmar Turno
              </button>
            </div>
          </div>
        </div>
      )}

      {/* TAB 3: PLAN 7 DÍAS + PLAN DE ACCIÓN + SEMANAL (BONO 2) */}
      {subTab === 'plan7' && (
        <div className="space-y-6">
          {/* 7 Days roadmap */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            {SEVEN_DAYS.map(d => {
              const done = Boolean(completedDays[d.day]);
              return (
                <button
                  key={d.day}
                  type="button"
                  onClick={() => setCompletedDays(prev => ({ ...prev, [d.day]: !done }))}
                  className={`text-left p-4 rounded-2xl border transition-all ${
                    done
                      ? 'bg-emerald-500/10 border-emerald-500/40'
                      : 'bg-white dark:bg-zinc-900 border-zinc-200 dark:border-zinc-800 hover:border-amber-400'
                  }`}
                >
                  <div className="flex items-center justify-between mb-1.5">
                    <span className="text-[11px] font-black uppercase tracking-wider text-amber-600 dark:text-amber-400">
                      Día {d.day}
                    </span>
                    <CheckCircle2 className={`w-4 h-4 ${done ? 'text-emerald-600' : 'text-zinc-300 dark:text-zinc-700'}`} />
                  </div>
                  <div className="text-sm font-black text-zinc-900 dark:text-white">{d.title}</div>
                  <div className="text-[11px] text-zinc-500 mt-1">{d.goal}</div>
                </button>
              );
            })}
          </div>

          {/* Weekly Standards Tracker (LUN–DOM) */}
          <div className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-2xl p-5 overflow-x-auto">
            <h3 className="text-sm font-black text-zinc-900 dark:text-white mb-3">
              Seguimiento Semanal de los Estándares
            </h3>
            <table className="w-full text-xs">
              <thead>
                <tr className="border-b border-zinc-200 dark:border-zinc-800 text-zinc-500">
                  <th className="py-2 pr-4 text-left font-bold">Estándar</th>
                  {WEEK_DAYS.map(wd => (
                    <th key={wd} className="py-2 px-2 text-center font-bold">{wd}</th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-100 dark:divide-zinc-800">
                {WEEKLY_STANDARDS.map(std => (
                  <tr key={std}>
                    <td className="py-2.5 pr-4 font-semibold text-zinc-800 dark:text-zinc-200 whitespace-nowrap">{std}</td>
                    {WEEK_DAYS.map(wd => {
                      const key = `${std}-${wd}`;
                      const checked = Boolean(weeklyGrid[key]);
                      return (
                        <td key={key} className="py-2 px-2 text-center">
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={(e) => setWeeklyGrid(prev => ({ ...prev, [key]: e.target.checked }))}
                            className="w-4 h-4 rounded text-emerald-600 accent-emerald-600 cursor-pointer"
                          />
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* Post-implementation Action Plan */}
          <div className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-2xl p-5 space-y-4">
            <h3 className="text-sm font-black text-zinc-900 dark:text-white">
              Plan de Acción tras la Implementación
            </h3>
            <form onSubmit={handleAddAction} className="grid grid-cols-1 md:grid-cols-5 gap-2.5">
              <select
                value={newActionPriority}
                onChange={(e) => setNewActionPriority(e.target.value as 'alta' | 'media' | 'baja')}
                className="px-3 py-2 rounded-xl bg-zinc-50 dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 text-xs font-bold"
              >
                <option value="alta">Prioridad ALTA</option>
                <option value="media">Prioridad MEDIA</option>
                <option value="baja">Prioridad BAJA</option>
              </select>
              <input
                type="text"
                value={newActionIssue}
                onChange={(e) => setNewActionIssue(e.target.value)}
                placeholder="Qué ajustar..."
                className="px-3 py-2 rounded-xl bg-zinc-50 dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 text-xs"
              />
              <input
                type="text"
                value={newActionText}
                onChange={(e) => setNewActionText(e.target.value)}
                placeholder="Acción concreta..."
                className="px-3 py-2 rounded-xl bg-zinc-50 dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 text-xs"
              />
              <input
                type="text"
                value={newActionResp}
                onChange={(e) => setNewActionResp(e.target.value)}
                placeholder="Responsable..."
                className="px-3 py-2 rounded-xl bg-zinc-50 dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 text-xs"
              />
              <button
                type="submit"
                className="px-3 py-2 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-xs font-bold inline-flex items-center justify-center gap-1 whitespace-nowrap"
              >
                <Plus className="w-3.5 h-3.5" />
                Agregar
              </button>
            </form>

            {actions.length > 0 && (
              <div className="space-y-2">
                {actions.map(act => (
                  <div key={act.id} className="flex flex-wrap items-center justify-between gap-2 p-3 rounded-xl bg-zinc-50 dark:bg-zinc-800/50 border border-zinc-100 dark:border-zinc-800 text-xs">
                    <div className="flex items-center gap-2.5 flex-1 min-w-[200px]">
                      <input
                        type="checkbox"
                        checked={act.done}
                        onChange={(e) => setActions(prev => prev.map(x => x.id === act.id ? { ...x, done: e.target.checked } : x))}
                        className="w-4 h-4 rounded accent-emerald-600"
                      />
                      <span className={`px-2 py-0.5 rounded text-[10px] font-black uppercase ${
                        act.priority === 'alta'
                          ? 'bg-rose-500/15 text-rose-600'
                          : act.priority === 'media'
                            ? 'bg-amber-500/15 text-amber-600'
                            : 'bg-zinc-200 dark:bg-zinc-700 text-zinc-600 dark:text-zinc-300'
                      }`}>
                        {act.priority}
                      </span>
                      <div className={act.done ? 'line-through opacity-50' : ''}>
                        <span className="font-bold text-zinc-900 dark:text-white">{act.issue}</span>
                        {act.action && <span className="text-zinc-500"> — {act.action}</span>}
                        <span className="text-zinc-400 ml-2">({act.responsible})</span>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => setActions(prev => prev.filter(x => x.id !== act.id))}
                      className="p-1 text-zinc-400 hover:text-rose-600"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
