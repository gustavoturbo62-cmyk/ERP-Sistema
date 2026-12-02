import React, { useState, useEffect, useRef, useCallback, useMemo } from 'react';
import { Tenant, User } from '../../types/settings';
import { AttendanceEvidence } from '../../types/hr';
import { calculateHaversineKm } from '../../utils/geofence';
import { getAccessibleForeground } from '../../utils/themeTokens';
import {
  Camera,
  MapPin,
  Sun,
  RefreshCw,
  CheckCircle2,
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  KeyRound,
  Hand,
  Store,
  Loader2,
} from 'lucide-react';

interface GestureChallenge {
  id: string;
  label: string;
  instruction: string;
}

const GESTURE_CHALLENGES: GestureChallenge[] = [
  {
    id: 'thumbs_up',
    label: 'Pulgar arriba',
    instruction: 'Levanta el pulgar hacia arriba frente a la cámara',
  },
  {
    id: 'peace_v',
    label: 'Dos dedos en V',
    instruction: 'Muestra dos dedos en señal de paz (V) junto a tu rostro',
  },
  {
    id: 'open_hand',
    label: 'Mano abierta',
    instruction: 'Muestra la palma de tu mano abierta saludando',
  },
  {
    id: 'point_up',
    label: 'Señala arriba',
    instruction: 'Levanta tu dedo índice señalando hacia arriba',
  },
  {
    id: 'ok_sign',
    label: 'Señal OK',
    instruction: 'Forma la señal de OK uniendo pulgar e índice',
  },
];

const MIN_LIGHTING_LUMINANCE = 68; // 0..255 (~27% brightness minimum)
const MAX_GPS_IN_RANGE_METERS = 250;

interface AttendancePhotoCheckInPanelProps {
  user: User;
  tenants: Tenant[];
  activeTenant: Tenant;
  actionColor: string;
  onCancel: () => void;
  onFallbackTotp: () => void;
  onComplete: (result: { branchId: string; evidence: AttendanceEvidence }) => void;
}

export const AttendancePhotoCheckInPanel: React.FC<AttendancePhotoCheckInPanelProps> = ({
  user,
  tenants,
  activeTenant,
  actionColor,
  onCancel,
  onFallbackTotp,
  onComplete,
}) => {
  const actionForeground = getAccessibleForeground(actionColor);

  const [gesture] = useState<GestureChallenge>(() => {
    const idx = Math.floor(Math.random() * GESTURE_CHALLENGES.length);
    return GESTURE_CHALLENGES[idx];
  });

  // Camera & lighting state
  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const sampleCanvasRef = useRef<HTMLCanvasElement | null>(null);

  const [cameraStatus, setCameraStatus] = useState<'loading' | 'ready' | 'error'>('loading');
  const [cameraError, setCameraError] = useState('');
  const [lightingScore, setLightingScore] = useState<number>(0);
  const [capturedPhotoUrl, setCapturedPhotoUrl] = useState<string | null>(null);

  // GPS & branch detection state
  const [gpsLoading, setGpsLoading] = useState(true);
  const [gpsCoords, setGpsCoords] = useState<{
    lat: number;
    lng: number;
    accuracy: number;
  } | null>(null);
  const [gpsError, setGpsError] = useState('');

  // Resolve assigned or closest branch automatically
  const detectedBranchInfo = useMemo(() => {
    const assignedBranch =
      user.branchIds && !user.branchIds.includes('all') && user.branchIds.length > 0
        ? tenants.find((t) => t.id === user.branchIds?.[0])
        : undefined;

    if (gpsCoords && tenants.length > 0) {
      // Find closest branch among all tenants
      let closest = tenants[0];
      let closestMeters = Infinity;
      for (const t of tenants) {
        const bLat = t.operations?.latitude;
        const bLng = t.operations?.longitude;
        if (typeof bLat === 'number' && typeof bLng === 'number') {
          const distM = Math.round(
            calculateHaversineKm(gpsCoords.lat, gpsCoords.lng, bLat, bLng) * 1000
          );
          if (distM < closestMeters) {
            closestMeters = distM;
            closest = t;
          }
        }
      }

      const targetBranch = assignedBranch || closest || activeTenant;
      const targetLat = targetBranch.operations?.latitude;
      const targetLng = targetBranch.operations?.longitude;
      const targetDistanceMeters =
        typeof targetLat === 'number' && typeof targetLng === 'number'
          ? Math.round(calculateHaversineKm(gpsCoords.lat, gpsCoords.lng, targetLat, targetLng) * 1000)
          : undefined;

      const gpsStatus: AttendanceEvidence['gpsStatus'] =
        targetDistanceMeters === undefined
          ? 'unavailable'
          : targetDistanceMeters <= MAX_GPS_IN_RANGE_METERS
          ? 'in_range'
          : 'out_of_range';

      return {
        branch: targetBranch,
        branchName: targetBranch.name.replace('Gastro - ', ''),
        distanceMeters: targetDistanceMeters,
        gpsStatus,
      };
    }

    const fallbackBranch = assignedBranch || activeTenant;
    return {
      branch: fallbackBranch,
      branchName: fallbackBranch.name.replace('Gastro - ', ''),
      distanceMeters: undefined,
      gpsStatus: 'unavailable' as const,
    };
  }, [user.branchIds, tenants, activeTenant, gpsCoords]);

  const stopCamera = useCallback(() => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }
  }, []);

  const startCamera = useCallback(async () => {
    stopCamera();
    setCapturedPhotoUrl(null);
    setCameraStatus('loading');
    setCameraError('');

    if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
      setCameraStatus('error');
      setCameraError('Este navegador o dispositivo no tiene cámara disponible.');
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: {
          facingMode: 'user',
          width: { ideal: 640 },
          height: { ideal: 480 },
        },
        audio: false,
      });
      streamRef.current = stream;
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play().catch(() => {});
      }
      setCameraStatus('ready');
    } catch {
      setCameraStatus('error');
      setCameraError('Permiso de cámara denegado o sin cámara conectada.');
    }
  }, [stopCamera]);

  const requestLocation = useCallback(() => {
    setGpsLoading(true);
    setGpsError('');
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      setGpsLoading(false);
      setGpsError('Geolocalización no soportada en este equipo.');
      return;
    }

    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setGpsCoords({
          lat: pos.coords.latitude,
          lng: pos.coords.longitude,
          accuracy: Math.round(pos.coords.accuracy),
        });
        setGpsLoading(false);
      },
      () => {
        setGpsLoading(false);
        setGpsError('Ubicación GPS no autorizada (se registrará alerta).');
      },
      { enableHighAccuracy: true, timeout: 8000, maximumAge: 15000 }
    );
  }, []);

  // Initialize camera & GPS on mount
  useEffect(() => {
    void startCamera();
    requestLocation();
    return () => {
      stopCamera();
    };
  }, [startCamera, requestLocation, stopCamera]);

  // Real-time lighting luminance meter (every 350ms while camera is live)
  useEffect(() => {
    if (cameraStatus !== 'ready' || capturedPhotoUrl) return;

    if (!sampleCanvasRef.current) {
      const c = document.createElement('canvas');
      c.width = 64;
      c.height = 48;
      sampleCanvasRef.current = c;
    }

    const timer = window.setInterval(() => {
      const video = videoRef.current;
      const canvas = sampleCanvasRef.current;
      if (!video || !canvas || video.readyState < 2) return;

      const ctx = canvas.getContext('2d', { willReadFrequently: true });
      if (!ctx) return;

      ctx.drawImage(video, 0, 0, 64, 48);
      const { data } = ctx.getImageData(0, 0, 64, 48);
      let totalLum = 0;
      const pixelCount = data.length / 4;
      for (let i = 0; i < data.length; i += 4) {
        totalLum += 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2];
      }
      setLightingScore(Math.round(totalLum / pixelCount));
    }, 350);

    return () => window.clearInterval(timer);
  }, [cameraStatus, capturedPhotoUrl]);

  const isLightingValid = lightingScore >= MIN_LIGHTING_LUMINANCE;
  const lightingPct = Math.min(100, Math.round((lightingScore / 255) * 100));

  const handleCapturePhoto = () => {
    const video = videoRef.current;
    if (!video || !isLightingValid) return;

    const width = 640;
    const height = 480;
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    // Mirror selfie frame horizontally for natural preview
    ctx.save();
    ctx.translate(width, 0);
    ctx.scale(-1, 1);
    ctx.drawImage(video, 0, 0, width, height);
    ctx.restore();

    // Burn tamper-evident audit watermark onto the bottom strip
    ctx.fillStyle = 'rgba(9, 9, 11, 0.72)';
    ctx.fillRect(0, height - 76, width, 76);

    ctx.fillStyle = '#ffffff';
    ctx.font = '600 15px system-ui, -apple-system, sans-serif';
    ctx.fillText(
      `${user.name.replace(' (Tú)', '')} · ${detectedBranchInfo.branchName}`,
      16,
      height - 50
    );

    const nowStamp = new Date().toLocaleString('es-PE', {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hour12: false,
    });

    ctx.fillStyle = '#d4d4d8';
    ctx.font = '500 12px monospace';
    ctx.fillText(`${nowStamp} · Seña: ${gesture.label} · Luz: ${lightingPct}%`, 16, height - 30);

    const gpsLine = gpsCoords
      ? `GPS: ${gpsCoords.lat.toFixed(5)}, ${gpsCoords.lng.toFixed(5)}${
          detectedBranchInfo.distanceMeters !== undefined
            ? ` · ${detectedBranchInfo.distanceMeters} m del local`
            : ''
        }`
      : 'GPS: No disponible en este dispositivo';
    ctx.fillStyle = detectedBranchInfo.gpsStatus === 'in_range' ? '#6ee7b7' : '#fcd34d';
    ctx.fillText(gpsLine, 16, height - 12);

    const dataUrl = canvas.toDataURL('image/jpeg', 0.78);
    setCapturedPhotoUrl(dataUrl);
    stopCamera();
  };

  const handleConfirmCheckIn = () => {
    if (!capturedPhotoUrl) return;
    const evidence: AttendanceEvidence = {
      photoDataUrl: capturedPhotoUrl,
      gesturePrompt: gesture.label,
      lightingScore,
      gpsLat: gpsCoords?.lat,
      gpsLng: gpsCoords?.lng,
      gpsAccuracyMeters: gpsCoords?.accuracy,
      gpsDistanceMeters: detectedBranchInfo.distanceMeters,
      gpsStatus: detectedBranchInfo.gpsStatus,
      detectedBranchId: detectedBranchInfo.branch.id,
      detectedBranchName: detectedBranchInfo.branchName,
    };
    onComplete({
      branchId: detectedBranchInfo.branch.id,
      evidence,
    });
  };

  return (
    <div className="space-y-4">
      {/* Top User & Back Row */}
      <div className="flex items-center justify-between gap-2">
        <div className="min-w-0">
          <h2 className="text-lg font-semibold tracking-tight text-zinc-950 dark:text-white truncate">
            Verificación de asistencia
          </h2>
          <p className="text-xs text-zinc-500 dark:text-zinc-400 truncate">
            {user.name.replace(' (Tú)', '')} · {user.roleName}
          </p>
        </div>
        <button
          type="button"
          onClick={() => {
            stopCamera();
            onCancel();
          }}
          className="inline-flex items-center gap-1 text-xs font-medium text-zinc-500 hover:text-zinc-900 dark:hover:text-white transition-colors whitespace-nowrap shrink-0"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          <span>Cambiar</span>
        </button>
      </div>

      {/* Detected Branch & GPS Telemetry Strip */}
      <div className="p-2.5 rounded-xl bg-zinc-50 dark:bg-zinc-900 border border-zinc-200/80 dark:border-zinc-800 space-y-1.5 text-xs">
        <div className="flex items-center justify-between gap-2">
          <span className="inline-flex items-center gap-1.5 font-medium text-zinc-900 dark:text-white truncate">
            <Store className="w-3.5 h-3.5 text-zinc-400 shrink-0" strokeWidth={1.75} />
            <span className="truncate">{detectedBranchInfo.branchName}</span>
          </span>

          {gpsLoading ? (
            <span className="inline-flex items-center gap-1 text-[11px] text-zinc-500 shrink-0">
              <Loader2 className="w-3 h-3 animate-spin" />
              <span>Ubicando...</span>
            </span>
          ) : detectedBranchInfo.gpsStatus === 'in_range' ? (
            <span className="inline-flex items-center gap-1 text-[11px] font-medium text-emerald-600 dark:text-emerald-400 shrink-0 tabular-nums">
              <MapPin className="w-3 h-3" />
              <span>En local ({detectedBranchInfo.distanceMeters} m)</span>
            </span>
          ) : detectedBranchInfo.gpsStatus === 'out_of_range' ? (
            <span className="inline-flex items-center gap-1 text-[11px] font-medium text-amber-600 dark:text-amber-400 shrink-0 tabular-nums">
              <MapPin className="w-3 h-3" />
              <span>A {detectedBranchInfo.distanceMeters} m</span>
            </span>
          ) : (
            <button
              type="button"
              onClick={requestLocation}
              className="inline-flex items-center gap-1 text-[11px] font-medium text-amber-600 dark:text-amber-400 hover:underline shrink-0"
            >
              <MapPin className="w-3 h-3" />
              <span>Reintentar GPS</span>
            </button>
          )}
        </div>
        {gpsError && (
          <p className="text-[11px] text-amber-600 dark:text-amber-400">{gpsError}</p>
        )}
      </div>

      {/* Random Gesture Challenge Banner */}
      <div className="px-3 py-2.5 rounded-xl bg-zinc-900 dark:bg-zinc-100 text-white dark:text-zinc-950 flex items-center gap-2.5">
        <div className="w-8 h-8 rounded-lg bg-white/15 dark:bg-black/10 flex items-center justify-center shrink-0">
          <Hand className="w-4 h-4" strokeWidth={1.75} />
        </div>
        <div className="min-w-0">
          <p className="text-xs font-semibold leading-snug">Seña requerida: {gesture.label}</p>
          <p className="text-[11px] opacity-80 leading-snug">{gesture.instruction}</p>
        </div>
      </div>

      {/* Live Camera / Captured Preview Viewport */}
      <div className="relative rounded-2xl overflow-hidden bg-zinc-950 border border-zinc-200 dark:border-zinc-800 aspect-[4/3]">
        {capturedPhotoUrl ? (
          <img
            src={capturedPhotoUrl}
            alt="Foto de asistencia capturada"
            className="w-full h-full object-cover"
          />
        ) : cameraStatus === 'error' ? (
          <div className="w-full h-full flex flex-col items-center justify-center p-5 text-center space-y-2.5 text-zinc-300">
            <AlertCircle className="w-7 h-7 text-amber-400" strokeWidth={1.75} />
            <p className="text-xs font-medium">{cameraError}</p>
            <button
              type="button"
              onClick={() => void startCamera()}
              className="px-3 py-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-xs font-medium text-white inline-flex items-center gap-1.5 transition-colors"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span>Reintentar cámara</span>
            </button>
          </div>
        ) : (
          <>
            <video
              ref={videoRef}
              autoPlay
              playsInline
              muted
              className="w-full h-full object-cover -scale-x-100"
            />
            {cameraStatus === 'loading' && (
              <div className="absolute inset-0 bg-zinc-950/80 flex items-center justify-center text-white text-xs gap-2">
                <Loader2 className="w-4 h-4 animate-spin" />
                <span>Iniciando cámara...</span>
              </div>
            )}

            {/* Live Lighting Indicator Pill */}
            {cameraStatus === 'ready' && (
              <div className="absolute top-2.5 left-2.5 right-2.5 flex items-center justify-between gap-2 pointer-events-none">
                <span
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-medium backdrop-blur-md border ${
                    isLightingValid
                      ? 'bg-emerald-950/70 border-emerald-400/30 text-emerald-200'
                      : 'bg-rose-950/75 border-rose-400/40 text-rose-200'
                  }`}
                >
                  <Sun className="w-3 h-3 shrink-0" />
                  <span>
                    {isLightingValid
                      ? `Iluminación óptima (${lightingPct}%)`
                      : `Muy oscuro (${lightingPct}%) · Busca luz`}
                  </span>
                </span>
              </div>
            )}
          </>
        )}
      </div>

      {/* Primary Action Buttons */}
      {capturedPhotoUrl ? (
        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={() => void startCamera()}
            className="h-11 px-3 rounded-xl border border-zinc-200 dark:border-zinc-700 hover:bg-zinc-100 dark:hover:bg-zinc-800 text-xs font-medium text-zinc-700 dark:text-zinc-200 inline-flex items-center justify-center gap-1.5 whitespace-nowrap shrink-0 transition-colors active:scale-[0.98]"
          >
            <RefreshCw className="w-3.5 h-3.5" strokeWidth={1.75} />
            <span>Repetir foto</span>
          </button>
          <button
            type="button"
            onClick={handleConfirmCheckIn}
            className="h-11 px-3 rounded-xl text-xs font-medium inline-flex items-center justify-center gap-1.5 hover:opacity-95 active:scale-[0.98] transition-[transform,opacity] duration-150 whitespace-nowrap shrink-0"
            style={{ backgroundColor: actionColor, color: actionForeground }}
          >
            <CheckCircle2 className="w-4 h-4 shrink-0" strokeWidth={1.75} />
            <span>Confirmar turno</span>
          </button>
        </div>
      ) : (
        <button
          type="button"
          disabled={cameraStatus !== 'ready' || !isLightingValid}
          onClick={handleCapturePhoto}
          className="w-full h-11 px-4 rounded-xl text-sm font-medium inline-flex items-center justify-center gap-2 hover:opacity-95 active:scale-[0.98] disabled:opacity-45 disabled:pointer-events-none transition-[transform,opacity] duration-150 whitespace-nowrap"
          style={{ backgroundColor: actionColor, color: actionForeground }}
        >
          <Camera className="w-4 h-4 shrink-0" strokeWidth={1.75} />
          <span>
            {cameraStatus !== 'ready'
              ? 'Esperando cámara...'
              : isLightingValid
              ? 'Tomar foto y marcar asistencia'
              : 'Mejora la iluminación para continuar'}
          </span>
          {cameraStatus === 'ready' && isLightingValid && (
            <ArrowRight className="w-4 h-4 shrink-0" strokeWidth={1.75} />
          )}
        </button>
      )}

      {/* Supervisor TOTP Fallback */}
      <div className="pt-1 text-center">
        <button
          type="button"
          onClick={() => {
            stopCamera();
            onFallbackTotp();
          }}
          className="inline-flex items-center gap-1.5 text-xs text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-200 transition-colors"
        >
          <KeyRound className="w-3.5 h-3.5" strokeWidth={1.75} />
          <span>¿Sin cámara? Autorizar con Google Authenticator</span>
        </button>
      </div>
    </div>
  );
};
