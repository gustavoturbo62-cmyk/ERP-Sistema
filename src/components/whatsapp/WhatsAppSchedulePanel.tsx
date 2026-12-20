import React from 'react';
import { CalendarClock, Clock, Moon, Sparkles } from 'lucide-react';
import { M3TimePicker } from '../common/M3TimePicker';
import {
  WhatsAppAutoReplySchedule,
  WhatsAppModuleConfig,
  WhatsAppOffHoursBehavior,
  WhatsAppScheduleMode,
} from '../../types/whatsapp';
import {
  createDefaultAutoReplySchedule,
  getScheduleStatus,
} from '../../utils/whatsappService';

const WEEKDAYS: Array<{ index: number; short: string; label: string }> = [
  { index: 1, short: 'Lun', label: 'Lunes' },
  { index: 2, short: 'Mar', label: 'Martes' },
  { index: 3, short: 'Mié', label: 'Miércoles' },
  { index: 4, short: 'Jue', label: 'Jueves' },
  { index: 5, short: 'Vie', label: 'Viernes' },
  { index: 6, short: 'Sáb', label: 'Sábado' },
  { index: 0, short: 'Dom', label: 'Domingo' },
];

const TIMEZONE_OPTIONS = [
  { value: 'America/Lima', label: 'Perú (America/Lima · UTC-5)' },
  { value: 'America/Bogota', label: 'Colombia (America/Bogota · UTC-5)' },
  { value: 'America/Mexico_City', label: 'México Centro (America/Mexico_City)' },
  { value: 'America/Santiago', label: 'Chile (America/Santiago)' },
  { value: 'America/Argentina/Buenos_Aires', label: 'Argentina (Buenos Aires)' },
  { value: 'America/New_York', label: 'EE.UU. Este (New York)' },
  { value: 'Europe/Madrid', label: 'España (Madrid)' },
];

interface WhatsAppSchedulePanelProps {
  config: WhatsAppModuleConfig;
  onUpdateConfig: (updater: (prev: WhatsAppModuleConfig) => WhatsAppModuleConfig) => void;
  primaryColor: string;
  compact?: boolean;
}

/**
 * Panel compartido de programación semanal del Chatbot (24/7, 24/6 o horario personalizado).
 * Sincroniza los cambios tanto en el módulo WhatsApp como en la Bandeja Omnicanal.
 */
export const WhatsAppSchedulePanel: React.FC<WhatsAppSchedulePanelProps> = ({
  config,
  onUpdateConfig,
  primaryColor,
  compact = false,
}) => {
  const schedule: WhatsAppAutoReplySchedule = {
    ...createDefaultAutoReplySchedule(),
    ...(config.autoReplySchedule || {}),
  };
  const status = getScheduleStatus(config);

  const patchSchedule = (patch: Partial<WhatsAppAutoReplySchedule>) => {
    onUpdateConfig((prev) => ({
      ...prev,
      autoReplySchedule: {
        ...createDefaultAutoReplySchedule(),
        ...(prev.autoReplySchedule || {}),
        ...patch,
      },
    }));
  };

  const handleSelectMode = (mode: WhatsAppScheduleMode) => {
    if (mode === '24_7') {
      patchSchedule({
        mode: '24_7',
        activeDays: [0, 1, 2, 3, 4, 5, 6],
        restrictHours: false,
      });
      return;
    }
    if (mode === '24_6') {
      // Mantiene exactamente 6 días activos si ya tiene 6; si no, Lunes a Sábado (descanso Domingo)
      const currentSix = schedule.activeDays.length === 6 ? schedule.activeDays : [1, 2, 3, 4, 5, 6];
      patchSchedule({
        mode: '24_6',
        activeDays: currentSix,
        restrictHours: false,
      });
      return;
    }
    patchSchedule({
      mode: 'custom',
      activeDays: schedule.activeDays.length > 0 ? schedule.activeDays : [1, 2, 3, 4, 5, 6],
    });
  };

  const handleToggleDay = (dayIndex: number) => {
    const exists = schedule.activeDays.includes(dayIndex);
    let nextDays = exists
      ? schedule.activeDays.filter((d) => d !== dayIndex)
      : [...schedule.activeDays, dayIndex];

    // Evitar dejar 0 días activos accidentalmente
    if (nextDays.length === 0) {
      nextDays = [dayIndex];
    }

    const inferredMode: WhatsAppScheduleMode =
      nextDays.length === 7 && !schedule.restrictHours
        ? '24_7'
        : nextDays.length === 6 && !schedule.restrictHours
          ? '24_6'
          : 'custom';

    patchSchedule({
      mode: inferredMode,
      activeDays: nextDays,
    });
  };

  return (
    <div
      className={`rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50/70 dark:bg-zinc-900/60 ${
        compact ? 'p-3.5 space-y-3' : 'p-4 space-y-4'
      }`}
    >
      {/* Cabecera + Interruptor principal */}
      <div className="flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex items-center gap-2 min-w-0">
          <CalendarClock className="w-4 h-4 text-emerald-600 shrink-0" />
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs font-bold text-zinc-900 dark:text-white">
                Programación de Respuesta Automática
              </span>
              <span
                className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold ${
                  !status.isBotEnabled
                    ? 'bg-zinc-200 dark:bg-zinc-800 text-zinc-600 dark:text-zinc-400'
                    : status.isWithinSchedule
                      ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                      : 'bg-amber-500/15 text-amber-700 dark:text-amber-300'
                }`}
              >
                {!status.isWithinSchedule && status.isBotEnabled && <Moon className="w-2.5 h-2.5" />}
                {status.badgeLabel}
              </span>
            </div>
            <p className="text-[11px] text-zinc-500 dark:text-zinc-400 truncate">
              {status.detailLabel}
            </p>
          </div>
        </div>

        <label className="inline-flex items-center gap-2 cursor-pointer shrink-0">
          <input
            type="checkbox"
            checked={config.autoReplyEnabled}
            onChange={(e) =>
              onUpdateConfig((prev) => ({ ...prev, autoReplyEnabled: e.target.checked }))
            }
            className="w-4 h-4 accent-emerald-600 rounded"
          />
          <span className="text-xs font-semibold text-zinc-800 dark:text-zinc-200">
            Chatbot Activo
          </span>
        </label>
      </div>

      {/* Selector de esquema: 24/7 | 24/6 | Personalizado */}
      <div className="grid grid-cols-3 gap-2">
        {(
          [
            { id: '24_7', title: '24/7 Continuo', desc: 'Todos los días' },
            { id: '24_6', title: '24/6 (1 día libre)', desc: '6 días activos' },
            { id: 'custom', title: 'Personalizado', desc: 'Días y horas' },
          ] as const
        ).map((opt) => {
          const active = schedule.mode === opt.id;
          return (
            <button
              key={opt.id}
              type="button"
              onClick={() => handleSelectMode(opt.id)}
              className={`p-2.5 rounded-lg border text-left transition-all ${
                active
                  ? 'border-emerald-500 bg-emerald-500/10'
                  : 'border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 hover:border-zinc-300'
              }`}
            >
              <div className="text-xs font-bold text-zinc-900 dark:text-white">{opt.title}</div>
              <div className="text-[10px] text-zinc-500 dark:text-zinc-400">{opt.desc}</div>
            </button>
          );
        })}
      </div>

      {/* Selector de días activos (visible en 24/6 y custom) */}
      {schedule.mode !== '24_7' && (
        <div className="space-y-3 pt-1">
          <div>
            <label className="block text-[11px] font-semibold text-zinc-600 dark:text-zinc-400 mb-1.5">
              Días en los que el Chatbot responde automáticamente (pulsa para activar/descansar)
            </label>
            <div className="flex flex-wrap gap-1.5">
              {WEEKDAYS.map((day) => {
                const isActive = schedule.activeDays.includes(day.index);
                return (
                  <button
                    key={day.index}
                    type="button"
                    onClick={() => handleToggleDay(day.index)}
                    title={`${day.label}: ${isActive ? 'Activo' : 'Día de descanso'}`}
                    className={`px-3 py-1.5 rounded-lg text-xs font-bold border transition-all whitespace-nowrap shrink-0 ${
                      isActive
                        ? 'text-white border-transparent shadow-xs'
                        : 'border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-zinc-400 line-through'
                    }`}
                    style={isActive ? { backgroundColor: primaryColor } : undefined}
                  >
                    {day.short}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Franja horaria opcional + zona horaria */}
          <div className="grid grid-cols-1 md:grid-cols-12 gap-2.5 items-end">
            <div className="md:col-span-4">
              <label className="inline-flex items-center gap-2 text-xs font-semibold text-zinc-700 dark:text-zinc-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={schedule.restrictHours}
                  onChange={(e) =>
                    patchSchedule({
                      restrictHours: e.target.checked,
                      mode: e.target.checked
                        ? 'custom'
                        : schedule.activeDays.length === 6
                          ? '24_6'
                          : schedule.activeDays.length === 7
                            ? '24_7'
                            : 'custom',
                    })
                  }
                  className="accent-emerald-600"
                />
                <Clock className="w-3.5 h-3.5 text-zinc-500" />
                Limitar por horario diario
              </label>
            </div>

            {schedule.restrictHours && (
              <>
                <div className="md:col-span-2">
                  <label className="block text-[10px] font-semibold text-zinc-500 mb-1">
                    Desde
                  </label>
                  <M3TimePicker
                    value={schedule.startTime}
                    onChange={(val) => patchSchedule({ startTime: val })}
                    variant="compact"
                    ariaLabel="Hora desde"
                    className="w-full inline-flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-xs text-zinc-900 dark:text-white"
                  />
                </div>
                <div className="md:col-span-2">
                  <label className="block text-[10px] font-semibold text-zinc-500 mb-1">
                    Hasta
                  </label>
                  <M3TimePicker
                    value={schedule.endTime}
                    onChange={(val) => patchSchedule({ endTime: val })}
                    variant="compact"
                    ariaLabel="Hora hasta"
                    className="w-full inline-flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-xs text-zinc-900 dark:text-white"
                  />
                </div>
              </>
            )}

            <div className={schedule.restrictHours ? 'md:col-span-4' : 'md:col-span-8'}>
              <label className="block text-[10px] font-semibold text-zinc-500 mb-1">
                Zona horaria del local
              </label>
              <select
                value={schedule.timezone}
                onChange={(e) => patchSchedule({ timezone: e.target.value })}
                className="w-full px-2.5 py-1.5 rounded-lg border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-xs"
              >
                {!TIMEZONE_OPTIONS.some((t) => t.value === schedule.timezone) && (
                  <option value={schedule.timezone}>{schedule.timezone}</option>
                )}
                {TIMEZONE_OPTIONS.map((tz) => (
                  <option key={tz.value} value={tz.value}>
                    {tz.label}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Comportamiento en día de descanso / fuera de horario */}
          <div className="space-y-2 pt-1 border-t border-zinc-200/80 dark:border-zinc-800">
            <div>
              <label className="block text-[11px] font-semibold text-zinc-600 dark:text-zinc-400 mb-1">
                Acción en día de descanso / fuera de horario
              </label>
              <select
                value={schedule.offHoursBehavior}
                onChange={(e) =>
                  patchSchedule({
                    offHoursBehavior: e.target.value as WhatsAppOffHoursBehavior,
                  })
                }
                className="w-full px-3 py-2 rounded-lg border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-xs"
              >
                <option value="away_once_per_day">
                  Enviar aviso automático 1 vez por día (recomendado: ahorra mensajes Meta)
                </option>
                <option value="away_always">
                  Enviar aviso automático cada vez que escriba el cliente
                </option>
                <option value="silent">
                  Silencio total (solo guardar en Bandeja para respuesta humana)
                </option>
              </select>
            </div>

            {schedule.offHoursBehavior !== 'silent' && (
              <div>
                <label className="flex items-center justify-between text-[11px] font-semibold text-zinc-600 dark:text-zinc-400 mb-1">
                  <span>Mensaje automático de descanso / ausencia</span>
                  <span className="inline-flex items-center gap-1 text-[10px] font-normal text-zinc-400">
                    <Sparkles className="w-3 h-3" />
                    {'{{cliente}}'}, {'{{marca}}'}, {'{{link_tienda}}'}
                  </span>
                </label>
                <textarea
                  rows={compact ? 2 : 3}
                  value={schedule.offHoursMessage}
                  onChange={(e) => patchSchedule({ offHoursMessage: e.target.value })}
                  className="w-full px-3 py-2 rounded-lg border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-xs"
                />
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
