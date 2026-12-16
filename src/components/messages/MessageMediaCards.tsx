import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ChatStyle } from '../../types/settings';
import {
  CheckCheck,
  Download,
  ExternalLink,
  Eye,
  FileArchive,
  FileSpreadsheet,
  FileText,
  Film,
  ImageOff,
  MapPin,
  Maximize2,
  Mic,
  Pause,
  Play,
  Volume2,
  VolumeX,
} from 'lucide-react';

export interface MediaLocationData {
  latitude: number;
  longitude: number;
  name?: string;
  address?: string;
}

export interface StickerPayload {
  id: string;
  label: string;
  emoji: string;
  bgFrom: string;
  bgTo: string;
  subtitle?: string;
}

function formatSeconds(sec: number): string {
  if (!Number.isFinite(sec) || sec < 0) return '0:00';
  const total = Math.floor(sec);
  const mins = Math.floor(total / 60);
  const rem = total % 60;
  return `${mins}:${rem.toString().padStart(2, '0')}`;
}

function getAccentForStyle(chatStyle: ChatStyle, primaryColor: string): string {
  if (chatStyle === 'ios') return '#007AFF';
  if (chatStyle === 'whatsapp') return '#25D366';
  return primaryColor;
}

/* ============================================================================
 * 1. AUDIO CARD (SIN BURBUJA)
 * ============================================================================ */
interface StandaloneAudioCardProps {
  audioUrl?: string;
  durationSec?: number;
  isOut: boolean;
  timeLabel: string;
  chatStyle: ChatStyle;
  primaryColor: string;
  onMediaError?: () => void;
}

const WAVEFORM_BARS = [
  32, 54, 42, 78, 66, 90, 48, 36, 72, 84, 58, 40, 64, 94, 76, 52, 38, 68, 86, 62, 44, 74, 88, 56, 46, 64, 40, 28,
];

export const StandaloneAudioCard: React.FC<StandaloneAudioCardProps> = ({
  audioUrl,
  durationSec = 14,
  isOut,
  timeLabel,
  chatStyle,
  primaryColor,
  onMediaError,
}) => {
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const simTimerRef = useRef<number | null>(null);

  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(durationSec);
  const [rate, setRate] = useState<1 | 1.5 | 2>(1);

  const accent = getAccentForStyle(chatStyle, primaryColor);
  const hasRealAudio = Boolean(audioUrl && !audioUrl.startsWith('demo://'));

  useEffect(() => {
    return () => {
      if (simTimerRef.current) window.clearInterval(simTimerRef.current);
    };
  }, []);

  useEffect(() => {
    if (audioRef.current) {
      audioRef.current.playbackRate = rate;
    }
  }, [rate]);

  const stopSimulated = () => {
    if (simTimerRef.current) {
      window.clearInterval(simTimerRef.current);
      simTimerRef.current = null;
    }
  };

  const togglePlay = () => {
    if (hasRealAudio && audioRef.current) {
      if (isPlaying) {
        audioRef.current.pause();
        setIsPlaying(false);
      } else {
        void audioRef.current.play().then(() => setIsPlaying(true)).catch(() => setIsPlaying(false));
      }
      return;
    }

    // Reproducción simulada fluida para audios de prueba
    if (isPlaying) {
      stopSimulated();
      setIsPlaying(false);
    } else {
      setIsPlaying(true);
      const startFrom = currentTime >= duration ? 0 : currentTime;
      setCurrentTime(startFrom);
      simTimerRef.current = window.setInterval(() => {
        setCurrentTime((prev) => {
          const next = prev + 0.1 * rate;
          if (next >= duration) {
            stopSimulated();
            setIsPlaying(false);
            return 0;
          }
          return next;
        });
      }, 100);
    }
  };

  const handleSeek = (ratio: number) => {
    const clamped = Math.max(0, Math.min(1, ratio));
    const target = clamped * duration;
    setCurrentTime(target);
    if (hasRealAudio && audioRef.current) {
      audioRef.current.currentTime = target;
    }
  };

  const cycleRate = () => {
    setRate((prev) => (prev === 1 ? 1.5 : prev === 1.5 ? 2 : 1));
  };

  const progress = duration > 0 ? Math.min(1, currentTime / duration) : 0;

  return (
    <div className="w-[min(82vw,300px)] sm:w-[310px] rounded-2xl bg-white dark:bg-zinc-900 border border-zinc-200/85 dark:border-zinc-800 shadow-sm px-3.5 py-3 transition-shadow hover:shadow-md">
      {hasRealAudio && (
        <audio
          ref={audioRef}
          src={audioUrl}
          preload="metadata"
          onLoadedMetadata={(e) => {
            const d = e.currentTarget.duration;
            if (Number.isFinite(d) && d > 0) setDuration(d);
          }}
          onTimeUpdate={(e) => setCurrentTime(e.currentTarget.currentTime)}
          onEnded={() => {
            setIsPlaying(false);
            setCurrentTime(0);
          }}
          onError={() => onMediaError?.()}
        />
      )}

      <div className="flex items-center gap-3">
        <button
          type="button"
          onClick={togglePlay}
          className="w-10 h-10 rounded-full text-white flex items-center justify-center shrink-0 shadow-xs transition-transform active:scale-95"
          style={{ backgroundColor: accent }}
          aria-label={isPlaying ? 'Pausar nota de voz' : 'Reproducir nota de voz'}
        >
          {isPlaying ? (
            <Pause className="w-4 h-4 fill-current" />
          ) : (
            <Play className="w-4 h-4 fill-current ml-0.5" />
          )}
        </button>

        <div className="flex-1 min-w-0 space-y-1.5">
          {/* Waveform interactivo */}
          <div
            className="flex items-center gap-[2.5px] h-7 cursor-pointer"
            onClick={(e) => {
              const rect = e.currentTarget.getBoundingClientRect();
              handleSeek((e.clientX - rect.left) / rect.width);
            }}
            role="slider"
            aria-label="Progreso del audio"
            aria-valuemin={0}
            aria-valuemax={Math.round(duration)}
            aria-valuenow={Math.round(currentTime)}
            tabIndex={0}
          >
            {WAVEFORM_BARS.map((heightPct, idx) => {
              const barRatio = (idx + 1) / WAVEFORM_BARS.length;
              const isPlayed = barRatio <= progress;
              return (
                <span
                  key={idx}
                  className="flex-1 rounded-full transition-colors duration-100"
                  style={{
                    height: `${heightPct}%`,
                    backgroundColor: isPlayed ? accent : undefined,
                  }}
                >
                  {!isPlayed && (
                    <span className="block w-full h-full rounded-full bg-zinc-200 dark:bg-zinc-700" />
                  )}
                </span>
              );
            })}
          </div>

          <div className="flex items-center justify-between gap-2 text-[10px] text-zinc-500 dark:text-zinc-400">
            <span className="inline-flex items-center gap-1 font-medium tabular-nums">
              <Mic className="w-3 h-3 opacity-70" />
              {isPlaying || currentTime > 0
                ? `${formatSeconds(currentTime)} / ${formatSeconds(duration)}`
                : formatSeconds(duration)}
            </span>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={cycleRate}
                className="px-1.5 py-0.5 rounded-md bg-zinc-100 dark:bg-zinc-800 text-[10px] font-bold text-zinc-700 dark:text-zinc-300 hover:bg-zinc-200 dark:hover:bg-zinc-700 transition-colors tabular-nums"
                title="Cambiar velocidad de reproducción"
              >
                {rate}x
              </button>
              <span className="inline-flex items-center gap-0.5 tabular-nums">
                {timeLabel}
                {isOut && <CheckCheck className="w-3 h-3 text-[#53BDEB]" />}
              </span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

/* ============================================================================
 * 2. DOCUMENT CARD (SIN MOSTRAR LA URL)
 * ============================================================================ */
interface StandaloneDocumentCardProps {
  filename: string;
  fileSizeLabel?: string;
  fileUrl?: string;
  isOut: boolean;
  timeLabel: string;
  onPreview?: (url: string, filename: string) => void;
}

function getDocBadge(filename: string): {
  ext: string;
  color: string;
  bg: string;
  icon: 'pdf' | 'sheet' | 'archive' | 'doc';
} {
  const parts = filename.split('.');
  const ext = (parts.length > 1 ? parts[parts.length - 1] : 'DOC').toUpperCase().slice(0, 4);
  if (ext === 'PDF') {
    return { ext, color: '#EF4444', bg: 'rgba(239, 68, 68, 0.12)', icon: 'pdf' };
  }
  if (['XLS', 'XLSX', 'CSV'].includes(ext)) {
    return { ext, color: '#10B981', bg: 'rgba(16, 185, 129, 0.12)', icon: 'sheet' };
  }
  if (['ZIP', 'RAR', '7Z'].includes(ext)) {
    return { ext, color: '#F59E0B', bg: 'rgba(245, 158, 11, 0.12)', icon: 'archive' };
  }
  return { ext, color: '#3B82F6', bg: 'rgba(59, 130, 246, 0.12)', icon: 'doc' };
}

export const StandaloneDocumentCard: React.FC<StandaloneDocumentCardProps> = ({
  filename,
  fileSizeLabel = 'Documento',
  fileUrl,
  isOut,
  timeLabel,
  onPreview,
}) => {
  const badge = useMemo(() => getDocBadge(filename), [filename]);
  const canDownload = Boolean(fileUrl && !fileUrl.startsWith('demo://'));

  const handleDownload = () => {
    if (!canDownload || !fileUrl) return;
    const a = document.createElement('a');
    a.href = fileUrl;
    a.download = filename;
    a.target = '_blank';
    a.rel = 'noopener noreferrer';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
  };

  return (
    <div className="w-[min(82vw,300px)] sm:w-[310px] rounded-2xl bg-white dark:bg-zinc-900 border border-zinc-200/85 dark:border-zinc-800 shadow-sm p-3 transition-shadow hover:shadow-md">
      <div className="flex items-center gap-3">
        <div
          className="w-11 h-11 rounded-xl flex flex-col items-center justify-center shrink-0"
          style={{ backgroundColor: badge.bg, color: badge.color }}
        >
          {badge.icon === 'sheet' ? (
            <FileSpreadsheet className="w-5 h-5" />
          ) : badge.icon === 'archive' ? (
            <FileArchive className="w-5 h-5" />
          ) : (
            <FileText className="w-5 h-5" />
          )}
        </div>

        <div className="flex-1 min-w-0">
          <p
            className="text-xs font-semibold text-zinc-900 dark:text-white truncate"
            title={filename}
          >
            {filename}
          </p>
          <div className="flex items-center gap-1.5 mt-0.5 text-[10px] text-zinc-500 dark:text-zinc-400">
            <span
              className="px-1.5 py-0.5 rounded font-bold tracking-wide"
              style={{ backgroundColor: badge.bg, color: badge.color }}
            >
              {badge.ext}
            </span>
            <span className="truncate">{fileSizeLabel}</span>
          </div>
        </div>

        <div className="flex items-center gap-1 shrink-0">
          {canDownload && fileUrl && onPreview && (
            <button
              type="button"
              onClick={() => onPreview(fileUrl, filename)}
              className="w-8 h-8 rounded-xl bg-zinc-100 dark:bg-zinc-800 text-zinc-700 dark:text-zinc-200 hover:bg-zinc-200 dark:hover:bg-zinc-700 flex items-center justify-center shrink-0 transition-colors"
              title="Ver documento"
              aria-label="Ver documento"
            >
              <Eye className="w-4 h-4" />
            </button>
          )}
          <button
            type="button"
            onClick={handleDownload}
            disabled={!canDownload}
            className="w-8 h-8 rounded-xl bg-zinc-100 dark:bg-zinc-800 text-zinc-700 dark:text-zinc-200 hover:bg-zinc-200 dark:hover:bg-zinc-700 disabled:opacity-45 flex items-center justify-center shrink-0 transition-colors"
            title={canDownload ? 'Descargar documento' : 'Documento de vista previa'}
            aria-label="Descargar documento"
          >
            <Download className="w-4 h-4" />
          </button>
        </div>
      </div>

      <div className="mt-2 pt-2 border-t border-zinc-100 dark:border-zinc-800/80 flex items-center justify-between text-[10px] text-zinc-400">
        <span>Archivo adjunto</span>
        <span className="inline-flex items-center gap-0.5 tabular-nums">
          {timeLabel}
          {isOut && <CheckCheck className="w-3 h-3 text-[#53BDEB]" />}
        </span>
      </div>
    </div>
  );
};

/* ============================================================================
 * 3. VIDEO CARD (CON SU PROPIO REPRODUCTOR MODERNO)
 * ============================================================================ */
interface StandaloneVideoPlayerCardProps {
  videoUrl?: string;
  caption?: string;
  durationSec?: number;
  isOut: boolean;
  timeLabel: string;
  chatStyle: ChatStyle;
  primaryColor: string;
  onMediaError?: () => void;
}

export const StandaloneVideoPlayerCard: React.FC<StandaloneVideoPlayerCardProps> = ({
  videoUrl,
  caption,
  durationSec = 18,
  isOut,
  timeLabel,
  chatStyle,
  primaryColor,
  onMediaError,
}) => {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const simTimerRef = useRef<number | null>(null);

  const [isPlaying, setIsPlaying] = useState(false);
  const [isMuted, setIsMuted] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(durationSec);

  const accent = getAccentForStyle(chatStyle, primaryColor);
  const hasRealVideo = Boolean(videoUrl && !videoUrl.startsWith('demo://'));

  useEffect(() => {
    return () => {
      if (simTimerRef.current) window.clearInterval(simTimerRef.current);
    };
  }, []);

  const stopSimulated = () => {
    if (simTimerRef.current) {
      window.clearInterval(simTimerRef.current);
      simTimerRef.current = null;
    }
  };

  const togglePlay = () => {
    if (hasRealVideo && videoRef.current) {
      if (isPlaying) {
        videoRef.current.pause();
        setIsPlaying(false);
      } else {
        void videoRef.current.play().then(() => setIsPlaying(true)).catch(() => setIsPlaying(false));
      }
      return;
    }

    if (isPlaying) {
      stopSimulated();
      setIsPlaying(false);
    } else {
      setIsPlaying(true);
      simTimerRef.current = window.setInterval(() => {
        setCurrentTime((prev) => {
          const next = prev + 0.2;
          if (next >= duration) {
            stopSimulated();
            setIsPlaying(false);
            return 0;
          }
          return next;
        });
      }, 200);
    }
  };

  const toggleMute = () => {
    setIsMuted((prev) => {
      const next = !prev;
      if (videoRef.current) videoRef.current.muted = next;
      return next;
    });
  };

  const handleScrub = (e: React.ChangeEvent<HTMLInputElement>) => {
    const val = Number(e.target.value);
    setCurrentTime(val);
    if (videoRef.current) videoRef.current.currentTime = val;
  };

  const handleFullscreen = () => {
    if (videoRef.current && videoRef.current.requestFullscreen) {
      void videoRef.current.requestFullscreen().catch(() => {});
    }
  };

  return (
    <div className="w-[min(84vw,310px)] sm:w-[330px] rounded-2xl overflow-hidden bg-zinc-950 border border-zinc-200/80 dark:border-zinc-800 shadow-md">
      {/* Viewport del reproductor */}
      <div className="relative aspect-video bg-gradient-to-br from-zinc-900 via-zinc-800 to-zinc-950 flex items-center justify-center group">
        {hasRealVideo ? (
          <video
            ref={videoRef}
            src={videoUrl}
            playsInline
            muted={isMuted}
            onClick={togglePlay}
            onLoadedMetadata={(e) => {
              const d = e.currentTarget.duration;
              if (Number.isFinite(d) && d > 0) setDuration(d);
            }}
            onTimeUpdate={(e) => setCurrentTime(e.currentTarget.currentTime)}
            onEnded={() => setIsPlaying(false)}
            onError={() => onMediaError?.()}
            className="w-full h-full object-cover cursor-pointer"
          />
        ) : (
          <div
            onClick={togglePlay}
            className="w-full h-full flex flex-col items-center justify-center gap-2 cursor-pointer select-none px-4 text-center"
          >
            <div className="w-12 h-12 rounded-2xl bg-white/10 backdrop-blur-md flex items-center justify-center text-white/90">
              <Film className="w-6 h-6" />
            </div>
            <p className="text-[11px] font-medium text-white/80">
              {isPlaying ? 'Reproduciendo video de prueba...' : 'Video de muestra · Toca para reproducir'}
            </p>
          </div>
        )}

        {/* Botón Play central */}
        {!isPlaying && (
          <button
            type="button"
            onClick={togglePlay}
            className="absolute inset-0 m-auto w-12 h-12 rounded-full bg-black/55 hover:bg-black/70 backdrop-blur-md text-white flex items-center justify-center shadow-lg transition-transform active:scale-95"
            aria-label="Reproducir video"
          >
            <Play className="w-5 h-5 fill-current ml-0.5" />
          </button>
        )}

        {/* Badge de duración superior */}
        <span className="absolute top-2.5 left-2.5 px-2 py-0.5 rounded-full bg-black/55 backdrop-blur-md text-[10px] font-semibold text-white tabular-nums">
          {formatSeconds(currentTime)} / {formatSeconds(duration)}
        </span>

        {/* Barra de controles propios */}
        <div className="absolute inset-x-0 bottom-0 px-3 pb-2.5 pt-6 bg-gradient-to-t from-black/80 via-black/40 to-transparent flex items-center gap-2">
          <button
            type="button"
            onClick={togglePlay}
            className="text-white hover:opacity-80 shrink-0"
            aria-label={isPlaying ? 'Pausar' : 'Reproducir'}
          >
            {isPlaying ? <Pause className="w-3.5 h-3.5 fill-current" /> : <Play className="w-3.5 h-3.5 fill-current" />}
          </button>

          <input
            type="range"
            min={0}
            max={Math.max(1, duration)}
            step={0.1}
            value={Math.min(currentTime, duration)}
            onChange={handleScrub}
            className="flex-1 h-1 accent-white cursor-pointer"
            style={{ accentColor: accent }}
            aria-label="Progreso del video"
          />

          <button
            type="button"
            onClick={toggleMute}
            className="text-white/90 hover:text-white shrink-0"
            aria-label={isMuted ? 'Activar sonido' : 'Silenciar'}
          >
            {isMuted ? <VolumeX className="w-3.5 h-3.5" /> : <Volume2 className="w-3.5 h-3.5" />}
          </button>

          {hasRealVideo && (
            <button
              type="button"
              onClick={handleFullscreen}
              className="text-white/90 hover:text-white shrink-0"
              aria-label="Pantalla completa"
            >
              <Maximize2 className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      </div>

      {/* Pie opcional */}
      <div className="px-3.5 py-2 bg-white dark:bg-zinc-900 flex items-center justify-between gap-2">
        <span className="text-xs text-zinc-700 dark:text-zinc-200 truncate">
          {caption || 'Video'}
        </span>
        <span className="inline-flex items-center gap-0.5 text-[10px] text-zinc-400 tabular-nums shrink-0">
          {timeLabel}
          {isOut && <CheckCheck className="w-3 h-3 text-[#53BDEB]" />}
        </span>
      </div>
    </div>
  );
};

/* ============================================================================
 * 4. LOCATION CARD MODERNO (SIN ESTAR DENTRO DE LA BURBUJA)
 * ============================================================================ */
interface StandaloneLocationCardProps {
  location: MediaLocationData;
  isOut: boolean;
  timeLabel: string;
  chatStyle: ChatStyle;
  primaryColor: string;
}

export const StandaloneLocationCard: React.FC<StandaloneLocationCardProps> = ({
  location,
  isOut,
  timeLabel,
  chatStyle,
  primaryColor,
}) => {
  const accent = getAccentForStyle(chatStyle, primaryColor);
  const mapsUrl = `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(
    `${location.latitude},${location.longitude}`
  )}`;

  return (
    <div className="w-[min(82vw,300px)] sm:w-[310px] rounded-2xl overflow-hidden bg-white dark:bg-zinc-900 border border-zinc-200/85 dark:border-zinc-800 shadow-sm transition-shadow hover:shadow-md">
      {/* Cabecera visual de mapa moderno */}
      <div className="relative h-32 bg-gradient-to-br from-emerald-50 via-sky-50 to-indigo-50 dark:from-zinc-900 dark:via-slate-900 dark:to-zinc-950 overflow-hidden flex items-center justify-center">
        {/* Retícula de calles estilizada */}
        <svg
          className="absolute inset-0 w-full h-full opacity-45 dark:opacity-20"
          xmlns="http://www.w3.org/2000/svg"
        >
          <defs>
            <pattern id="msg-map-grid" width="28" height="28" patternUnits="userSpaceOnUse">
              <path
                d="M 28 0 L 0 0 0 28"
                fill="none"
                stroke="currentColor"
                strokeWidth="0.75"
                className="text-slate-400"
              />
            </pattern>
          </defs>
          <rect width="100%" height="100%" fill="url(#msg-map-grid)" />
          <path
            d="M -10 92 Q 90 60 175 74 T 340 34"
            fill="none"
            stroke="#38BDF8"
            strokeWidth="5"
            strokeLinecap="round"
            opacity="0.45"
          />
          <path
            d="M 45 -10 Q 95 65 140 140"
            fill="none"
            stroke="#94A3B8"
            strokeWidth="4"
            strokeLinecap="round"
            opacity="0.4"
          />
        </svg>

        {/* Pin central animado */}
        <div className="relative flex flex-col items-center">
          <span
            className="absolute w-12 h-12 rounded-full opacity-25 animate-ping"
            style={{ backgroundColor: accent }}
          />
          <div
            className="relative w-10 h-10 rounded-full text-white flex items-center justify-center shadow-lg ring-4 ring-white dark:ring-zinc-900"
            style={{ backgroundColor: accent }}
          >
            <MapPin className="w-5 h-5" />
          </div>
        </div>

        {/* Pill de coordenadas */}
        <span className="absolute bottom-2 left-2.5 px-2 py-0.5 rounded-full bg-white/90 dark:bg-zinc-900/90 backdrop-blur-md text-[10px] font-mono text-zinc-600 dark:text-zinc-300 shadow-xs">
          {location.latitude.toFixed(4)}, {location.longitude.toFixed(4)}
        </span>
      </div>

      {/* Información + acción */}
      <div className="p-3 space-y-2.5">
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <p className="text-xs font-bold text-zinc-950 dark:text-white truncate">
              {location.name || 'Ubicación compartida'}
            </p>
            {location.address && (
              <p className="text-[11px] text-zinc-500 dark:text-zinc-400 line-clamp-2 mt-0.5 leading-snug">
                {location.address}
              </p>
            )}
          </div>
          <span className="inline-flex items-center gap-0.5 text-[10px] text-zinc-400 tabular-nums shrink-0 mt-0.5">
            {timeLabel}
            {isOut && <CheckCheck className="w-3 h-3 text-[#53BDEB]" />}
          </span>
        </div>

        <a
          href={mapsUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="w-full py-2 px-3 rounded-xl text-xs font-semibold text-white flex items-center justify-center gap-1.5 transition-opacity hover:opacity-95 whitespace-nowrap"
          style={{ backgroundColor: accent }}
        >
          <ExternalLink className="w-3.5 h-3.5" />
          <span>Abrir en Google Maps</span>
        </a>
      </div>
    </div>
  );
};

/* ============================================================================
 * 5. STICKER CARD (SIN BURBUJA)
 * ============================================================================ */
export const StandaloneStickerCard: React.FC<{
  sticker: StickerPayload;
  isOut: boolean;
  timeLabel: string;
}> = ({ sticker, isOut, timeLabel }) => {
  return (
    <div className="flex flex-col items-end gap-1">
      <div
        className="w-36 h-36 rounded-3xl p-3 flex flex-col items-center justify-center text-center shadow-md border border-white/40 dark:border-white/10 select-none transition-transform hover:scale-[1.03]"
        style={{
          background: `linear-gradient(135deg, ${sticker.bgFrom}, ${sticker.bgTo})`,
        }}
      >
        <span className="text-5xl leading-none drop-shadow-sm">{sticker.emoji}</span>
        <span className="mt-2 px-2.5 py-0.5 rounded-full bg-black/25 backdrop-blur-xs text-[11px] font-extrabold text-white tracking-tight">
          {sticker.label}
        </span>
        {sticker.subtitle && (
          <span className="text-[9px] font-semibold text-white/90 mt-0.5">
            {sticker.subtitle}
          </span>
        )}
      </div>
      <span className="inline-flex items-center gap-0.5 text-[10px] text-zinc-400 px-1 tabular-nums">
        {timeLabel}
        {isOut && <CheckCheck className="w-3 h-3 text-[#53BDEB]" />}
      </span>
    </div>
  );
};

/* ============================================================================
 * 6. IMAGE CARD (SIN BURBUJA)
 * ============================================================================ */
export const StandaloneImageCard: React.FC<{
  imageUrl: string;
  caption?: string;
  isOut: boolean;
  timeLabel: string;
  onPreview?: (url: string) => void;
  onMediaError?: () => void;
}> = ({ imageUrl, caption, isOut, timeLabel, onPreview, onMediaError }) => {
  const [loadError, setLoadError] = useState(false);
  const [retrySrc, setRetrySrc] = useState<string | null>(null);

  useEffect(() => {
    setLoadError(false);
    setRetrySrc(null);
  }, [imageUrl]);

  const activeSrc = retrySrc || imageUrl;

  const handleManualRetry = () => {
    const sep = imageUrl.includes('?') ? '&' : '?';
    setLoadError(false);
    setRetrySrc(`${imageUrl}${sep}retry=1&t=${Date.now()}`);
    onMediaError?.();
  };

  return (
    <div className="w-[min(80vw,280px)] sm:w-[300px] rounded-2xl overflow-hidden bg-white dark:bg-zinc-900 border border-zinc-200/85 dark:border-zinc-800 shadow-sm">
      {loadError ? (
        <div className="h-32 w-full bg-zinc-100 dark:bg-zinc-800/80 flex flex-col items-center justify-center gap-2 text-zinc-500 px-3 text-center">
          <ImageOff className="w-6 h-6" />
          <span className="text-[11px] font-medium">No se pudo cargar la imagen</span>
          <button
            type="button"
            onClick={handleManualRetry}
            className="px-2.5 py-1 rounded-lg bg-zinc-900 dark:bg-white text-white dark:text-zinc-900 text-[10px] font-bold"
          >
            Reintentar
          </button>
        </div>
      ) : (
        <button
          type="button"
          onClick={() => onPreview?.(activeSrc)}
          className="block w-full overflow-hidden bg-zinc-100 dark:bg-zinc-800"
        >
          <img
            src={activeSrc}
            alt={caption || 'Imagen adjunta'}
            onError={() => {
              setLoadError(true);
              onMediaError?.();
            }}
            className="w-full max-h-64 object-cover transition-transform duration-200 hover:scale-[1.02]"
          />
        </button>
      )}
      <div className="px-3 py-2 flex items-center justify-between gap-2">
        <span className="text-xs text-zinc-700 dark:text-zinc-200 truncate">
          {caption || 'Imagen'}
        </span>
        <span className="inline-flex items-center gap-0.5 text-[10px] text-zinc-400 tabular-nums shrink-0">
          {timeLabel}
          {isOut && <CheckCheck className="w-3 h-3 text-[#53BDEB]" />}
        </span>
      </div>
    </div>
  );
};
