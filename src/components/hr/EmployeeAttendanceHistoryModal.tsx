import React, { useEffect, useRef, useId, useMemo, useState } from 'react';
import { User } from '../../types/settings';
import { AttendanceRecord, EmployeeHRProfile } from '../../types/hr';
import { ImageLightboxModal } from '../common/ImageLightboxModal';
import { M3DatePicker } from '../common/M3DatePicker';
import {
  X,
  Calendar,
  Clock,
  MapPin,
  Camera,
  CheckCircle2,
  AlertTriangle,
  ExternalLink,
  ShieldCheck,
  Fingerprint,
  Sun,
  Hand,
} from 'lucide-react';

interface EmployeeAttendanceHistoryModalProps {
  user: User | null;
  profile: EmployeeHRProfile | null;
  records: AttendanceRecord[];
  onClose: () => void;
}

type HistoryRange = 'all' | 'last7' | 'month';

function formatLocalIsoDate(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function formatReadableDate(isoDate: string): string {
  const [y, m, d] = isoDate.split('-').map(Number);
  if (!y || !m || !d) return isoDate;
  const dt = new Date(y, m - 1, d);
  return dt.toLocaleDateString('es-PE', {
    weekday: 'short',
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}

function getMethodLabel(method: AttendanceRecord['method']): string {
  switch (method) {
    case 'photo_gps':
      return 'Foto + GPS';
    case 'biometric':
      return 'Huella biométrica';
    case 'totp_override':
      return 'Google Authenticator';
    default:
      return 'Terminal DNI';
  }
}

export const EmployeeAttendanceHistoryModal: React.FC<EmployeeAttendanceHistoryModalProps> = ({
  user,
  profile,
  records,
  onClose,
}) => {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const titleId = useId();

  const [rangePreset, setRangePreset] = useState<HistoryRange>('all');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');

  const [lightboxState, setLightboxState] = useState<{
    isOpen: boolean;
    imageUrl: string | null;
    title: string;
    subtitle?: string;
  }>({
    isOpen: false,
    imageUrl: null,
    title: '',
  });

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (user) {
      setRangePreset('all');
      setStartDate('');
      setEndDate('');
      if (!dialog.open) dialog.showModal();
    } else if (dialog.open) {
      dialog.close();
    }
  }, [user]);

  const applyRange = (preset: HistoryRange) => {
    setRangePreset(preset);
    const now = new Date();
    const today = formatLocalIsoDate(now);
    if (preset === 'all') {
      setStartDate('');
      setEndDate('');
      return;
    }
    if (preset === 'last7') {
      const start = new Date(now);
      start.setDate(start.getDate() - 6);
      setStartDate(formatLocalIsoDate(start));
      setEndDate(today);
      return;
    }
    if (preset === 'month') {
      const first = new Date(now.getFullYear(), now.getMonth(), 1);
      setStartDate(formatLocalIsoDate(first));
      setEndDate(today);
    }
  };

  const userRecords = useMemo(() => {
    if (!user) return [];
    return records
      .filter((r) => r.userId === user.id)
      .filter((r) => {
        if (startDate && r.date < startDate) return false;
        if (endDate && r.date > endDate) return false;
        return true;
      })
      .sort((a, b) => {
        if (a.date !== b.date) return b.date.localeCompare(a.date);
        return (b.checkInTime || '').localeCompare(a.checkInTime || '');
      });
  }, [user, records, startDate, endDate]);

  const summary = useMemo(() => {
    const total = userRecords.length;
    const onTime = userRecords.filter((r) => r.lateMinutes === 0 && r.status !== 'desbloqueo_totp').length;
    const late = userRecords.filter((r) => r.lateMinutes > 0).length;
    const withPhoto = userRecords.filter((r) => Boolean(r.evidence?.photoDataUrl)).length;
    return { total, onTime, late, withPhoto };
  }, [userRecords]);

  return (
    <>
      <dialog
        ref={dialogRef}
        aria-labelledby={titleId}
        onClose={(e) => {
          e.currentTarget.returnValue = '';
          onClose();
        }}
        onClick={(e) => {
          if (e.target === e.currentTarget) onClose();
        }}
        className="backdrop:bg-zinc-950/65 backdrop:backdrop-blur-xs bg-transparent p-2.5 sm:p-4 m-auto w-full max-w-2xl"
      >
        {user && (
          <div className="rounded-2xl bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 text-zinc-900 dark:text-zinc-100 shadow-2xl overflow-hidden flex flex-col max-h-[88dvh]">
            {/* Header */}
            <div className="px-5 py-4 border-b border-zinc-200/80 dark:border-zinc-800 flex items-start justify-between gap-3 bg-zinc-50/70 dark:bg-zinc-950/60">
              <div className="flex items-center gap-3 min-w-0">
                {user.avatarUrl ? (
                  <img
                    src={user.avatarUrl}
                    alt={user.name}
                    className="w-10 h-10 rounded-full object-cover border border-zinc-200 dark:border-zinc-700 shrink-0"
                  />
                ) : (
                  <div className="w-10 h-10 rounded-full bg-zinc-200 dark:bg-zinc-800 text-zinc-700 dark:text-zinc-200 text-xs font-semibold flex items-center justify-center shrink-0">
                    {user.name.trim().slice(0, 2).toUpperCase()}
                  </div>
                )}
                <div className="min-w-0">
                  <h3
                    id={titleId}
                    className="text-base font-semibold text-zinc-950 dark:text-white truncate"
                  >
                    Historial de asistencia · {user.name.replace(' (Tú)', '')}
                  </h3>
                  <p className="text-xs text-zinc-500 dark:text-zinc-400 truncate tabular-nums">
                    {profile?.position || user.roleName} · Entrada programada:{' '}
                    {profile?.scheduledEntryTime || '09:00'}
                  </p>
                </div>
              </div>

              <button
                type="button"
                aria-label="Cerrar historial"
                onClick={onClose}
                className="p-1.5 rounded-lg text-zinc-400 hover:text-zinc-800 dark:hover:text-white hover:bg-zinc-100 dark:hover:bg-zinc-800 transition-colors shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Summary & Date Filter Strip */}
            <div className="px-5 py-3 border-b border-zinc-100 dark:border-zinc-800/80 space-y-2.5 bg-white dark:bg-zinc-900">
              <div className="grid grid-cols-4 gap-2 text-center">
                <div className="p-2 rounded-xl bg-zinc-50 dark:bg-zinc-950 border border-zinc-200/70 dark:border-zinc-800">
                  <span className="text-[11px] text-zinc-500 block">Registros</span>
                  <span className="text-sm font-semibold text-zinc-950 dark:text-white tabular-nums">
                    {summary.total}
                  </span>
                </div>
                <div className="p-2 rounded-xl bg-zinc-50 dark:bg-zinc-950 border border-zinc-200/70 dark:border-zinc-800">
                  <span className="text-[11px] text-zinc-500 block">Puntuales</span>
                  <span className="text-sm font-semibold text-emerald-600 dark:text-emerald-400 tabular-nums">
                    {summary.onTime}
                  </span>
                </div>
                <div className="p-2 rounded-xl bg-zinc-50 dark:bg-zinc-950 border border-zinc-200/70 dark:border-zinc-800">
                  <span className="text-[11px] text-zinc-500 block">Tardanzas</span>
                  <span className="text-sm font-semibold text-amber-600 dark:text-amber-400 tabular-nums">
                    {summary.late}
                  </span>
                </div>
                <div className="p-2 rounded-xl bg-zinc-50 dark:bg-zinc-950 border border-zinc-200/70 dark:border-zinc-800">
                  <span className="text-[11px] text-zinc-500 block">Con foto</span>
                  <span className="text-sm font-semibold text-zinc-950 dark:text-white tabular-nums">
                    {summary.withPhoto}
                  </span>
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="inline-flex items-center p-0.5 rounded-xl bg-zinc-100 dark:bg-zinc-950 border border-zinc-200/70 dark:border-zinc-800">
                  {(
                    [
                      { id: 'all', label: 'Todo' },
                      { id: 'last7', label: '7 días' },
                      { id: 'month', label: 'Este mes' },
                    ] as const
                  ).map((p) => (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => applyRange(p.id)}
                      className={`px-2.5 py-1 rounded-lg text-xs font-medium transition-colors whitespace-nowrap ${
                        rangePreset === p.id
                          ? 'bg-white dark:bg-zinc-800 text-zinc-950 dark:text-white shadow-xs'
                          : 'text-zinc-500 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-200'
                      }`}
                    >
                      {p.label}
                    </button>
                  ))}
                </div>

                <div className="flex items-center gap-1.5 text-xs">
                  <M3DatePicker
                    value={startDate}
                    variant="compact"
                    allowClear
                    ariaLabel="Fecha desde"
                    placeholder="Desde"
                    wrapperClassName="inline-flex"
                    className="h-8 inline-flex items-center justify-between gap-1.5 px-2.5 rounded-lg bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 text-xs text-zinc-900 dark:text-white tabular-nums whitespace-nowrap"
                    onChange={(val) => {
                      setStartDate(val);
                      setRangePreset('all');
                    }}
                  />
                  <span className="text-zinc-400">—</span>
                  <M3DatePicker
                    value={endDate}
                    variant="compact"
                    allowClear
                    ariaLabel="Fecha hasta"
                    placeholder="Hasta"
                    wrapperClassName="inline-flex"
                    className="h-8 inline-flex items-center justify-between gap-1.5 px-2.5 rounded-lg bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 text-xs text-zinc-900 dark:text-white tabular-nums whitespace-nowrap"
                    onChange={(val) => {
                      setEndDate(val);
                      setRangePreset('all');
                    }}
                  />
                </div>
              </div>
            </div>

            {/* Records List */}
            <div className="p-5 space-y-3 overflow-y-auto flex-1">
              {userRecords.length === 0 ? (
                <div className="py-12 text-center rounded-xl border border-dashed border-zinc-200 dark:border-zinc-800 space-y-2">
                  <Calendar className="w-8 h-8 text-zinc-400 mx-auto" strokeWidth={1.5} />
                  <p className="text-sm font-medium text-zinc-800 dark:text-zinc-200">
                    Sin marcaciones registradas en este período
                  </p>
                  <p className="text-xs text-zinc-500 dark:text-zinc-400">
                    Las entradas con foto, GPS, huella o TOTP aparecerán aquí automáticamente.
                  </p>
                </div>
              ) : (
                userRecords.map((rec) => {
                  const ev = rec.evidence;
                  const hasGpsCoords =
                    typeof ev?.gpsLat === 'number' && typeof ev?.gpsLng === 'number';
                  const mapsUrl = hasGpsCoords
                    ? `https://www.google.com/maps?q=${ev!.gpsLat},${ev!.gpsLng}`
                    : null;

                  return (
                    <div
                      key={rec.id}
                      className="p-3.5 rounded-xl border border-zinc-200/80 dark:border-zinc-800 bg-zinc-50/50 dark:bg-zinc-950/50 flex flex-col sm:flex-row sm:items-start justify-between gap-3"
                    >
                      <div className="space-y-2 flex-1 min-w-0">
                        {/* Date + Status + Method */}
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-zinc-950 dark:text-white capitalize">
                            <Calendar className="w-3.5 h-3.5 text-zinc-400" strokeWidth={1.75} />
                            <span>{formatReadableDate(rec.date)}</span>
                          </span>

                          {rec.status === 'desbloqueo_totp' ? (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-purple-500/10 text-purple-700 dark:text-purple-300 text-[11px] font-medium">
                              <ShieldCheck className="w-3 h-3" />
                              <span>Desbloqueo 2FA</span>
                            </span>
                          ) : rec.lateMinutes > 0 ? (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-amber-500/10 text-amber-700 dark:text-amber-300 text-[11px] font-medium tabular-nums">
                              <AlertTriangle className="w-3 h-3" />
                              <span>Tardanza +{rec.lateMinutes}m</span>
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 text-[11px] font-medium">
                              <CheckCircle2 className="w-3 h-3" />
                              <span>Puntual</span>
                            </span>
                          )}

                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-zinc-100 dark:bg-zinc-800 text-zinc-600 dark:text-zinc-300 text-[11px] font-medium">
                            {rec.method === 'photo_gps' ? (
                              <Camera className="w-3 h-3" />
                            ) : rec.method === 'biometric' ? (
                              <Fingerprint className="w-3 h-3" />
                            ) : (
                              <Clock className="w-3 h-3" />
                            )}
                            <span>{getMethodLabel(rec.method)}</span>
                          </span>
                        </div>

                        {/* Times Row */}
                        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs font-mono tabular-nums text-zinc-700 dark:text-zinc-300">
                          <span className="inline-flex items-center gap-1.5">
                            <Clock className="w-3.5 h-3.5 text-zinc-400" strokeWidth={1.75} />
                            <span>
                              Entrada: <strong>{rec.checkInTime || '--:--'}</strong>
                            </span>
                          </span>
                          {(rec.breakStartTime || rec.breakEndTime) && (
                            <span className="text-zinc-500">
                              Refrig: {rec.breakStartTime || '--'} → {rec.breakEndTime || '--'}
                            </span>
                          )}
                          {rec.checkOutTime && (
                            <span>
                              Salida: <strong>{rec.checkOutTime}</strong>
                            </span>
                          )}
                        </div>

                        {/* Location / Branch & GPS Row */}
                        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-zinc-600 dark:text-zinc-400">
                          <span className="inline-flex items-center gap-1 font-medium text-zinc-800 dark:text-zinc-200">
                            <MapPin className="w-3.5 h-3.5 text-zinc-400 shrink-0" strokeWidth={1.75} />
                            <span>{rec.branchName}</span>
                          </span>

                          {ev && (
                            <>
                              {ev.gpsStatus === 'in_range' ? (
                                <span className="text-[11px] text-emerald-600 dark:text-emerald-400 tabular-nums">
                                  En rango ({ev.gpsDistanceMeters ?? 0} m)
                                </span>
                              ) : ev.gpsStatus === 'out_of_range' ? (
                                <span className="text-[11px] text-amber-600 dark:text-amber-400 tabular-nums">
                                  Fuera de rango ({ev.gpsDistanceMeters ?? 0} m)
                                </span>
                              ) : (
                                <span className="text-[11px] text-zinc-400">Sin señal GPS</span>
                              )}

                              {mapsUrl && (
                                <a
                                  href={mapsUrl}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="inline-flex items-center gap-1 text-[11px] font-medium text-sky-600 dark:text-sky-400 hover:underline"
                                >
                                  <span>Ver mapa</span>
                                  <ExternalLink className="w-3 h-3" />
                                </a>
                              )}
                            </>
                          )}
                        </div>

                        {/* Gesture & Lighting Metadata */}
                        {ev && (
                          <div className="flex flex-wrap items-center gap-3 text-[11px] text-zinc-500 dark:text-zinc-400">
                            <span className="inline-flex items-center gap-1">
                              <Hand className="w-3 h-3" />
                              <span>Seña: {ev.gesturePrompt}</span>
                            </span>
                            <span className="inline-flex items-center gap-1 tabular-nums">
                              <Sun className="w-3 h-3" />
                              <span>Luz: {Math.round((ev.lightingScore / 255) * 100)}%</span>
                            </span>
                          </div>
                        )}

                        {rec.notes && !ev && (
                          <p className="text-[11px] text-zinc-500 dark:text-zinc-400">{rec.notes}</p>
                        )}
                      </div>

                      {/* Captured Photo Thumbnail */}
                      {ev?.photoDataUrl && (
                        <button
                          type="button"
                          onClick={() =>
                            setLightboxState({
                              isOpen: true,
                              imageUrl: ev.photoDataUrl,
                              title: `Asistencia · ${user.name.replace(' (Tú)', '')}`,
                              subtitle: `${formatReadableDate(rec.date)} · ${rec.checkInTime || ''} · ${rec.branchName}`,
                            })
                          }
                          className="relative w-full sm:w-28 aspect-[4/3] rounded-xl overflow-hidden border border-zinc-200 dark:border-zinc-700 shrink-0 group bg-zinc-900"
                        >
                          <img
                            src={ev.photoDataUrl}
                            alt={`Evidencia ${rec.date}`}
                            className="w-full h-full object-cover"
                          />
                          <div className="absolute inset-0 bg-black/40 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center text-white text-[11px] font-medium">
                            Ampliar
                          </div>
                        </button>
                      )}
                    </div>
                  );
                })
              )}
            </div>

            {/* Footer */}
            <div className="px-5 py-3 border-t border-zinc-200/80 dark:border-zinc-800 flex items-center justify-end bg-zinc-50/70 dark:bg-zinc-950/60">
              <button
                type="button"
                onClick={onClose}
                className="h-9 px-4 rounded-xl bg-zinc-900 dark:bg-white text-white dark:text-zinc-950 text-xs font-medium whitespace-nowrap shrink-0 hover:opacity-90 active:scale-[0.98] transition-opacity"
              >
                Cerrar
              </button>
            </div>
          </div>
        )}
      </dialog>

      <ImageLightboxModal
        isOpen={lightboxState.isOpen}
        onClose={() => setLightboxState((prev) => ({ ...prev, isOpen: false, imageUrl: null }))}
        imageUrl={lightboxState.imageUrl}
        title={lightboxState.title}
        subtitle={lightboxState.subtitle}
      />
    </>
  );
};
