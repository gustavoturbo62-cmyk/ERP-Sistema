import React, { useEffect, useRef, useState } from 'react';
import {
  Download,
  FileArchive,
  FileSpreadsheet,
  FileText,
  ImageOff,
  Maximize2,
  Pause,
  Play,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { failedMediaUrlCache } from './inboxHelpers';

interface TelegramImageCardProps {
  src: string;
  filename?: string;
  onOpenLightbox: () => void;
  overlayMeta?: React.ReactNode;
}

export const TelegramImageCard: React.FC<TelegramImageCardProps> = ({
  src,
  filename,
  onOpenLightbox,
  overlayMeta,
}) => {
  const cleanSrc = String(src || '').trim();
  const [loadFailed, setLoadFailed] = useState(() => !cleanSrc || failedMediaUrlCache.has(cleanSrc));

  useEffect(() => {
    setLoadFailed(!cleanSrc || failedMediaUrlCache.has(cleanSrc));
  }, [cleanSrc]);

  if (loadFailed) {
    const isDeadProxy = !cleanSrc || cleanSrc.includes('/octuvia-media/');
    if (isDeadProxy) {
      return (
        <div className="flex items-center justify-between gap-2.5 px-3 py-2.5 rounded-xl bg-black/10 dark:bg-white/5 border border-black/10 dark:border-white/15 text-xs">
          <div className="flex items-center gap-2 min-w-0">
            <ImageOff className="w-4 h-4 shrink-0 opacity-70" />
            <div className="min-w-0">
              <div className="font-semibold truncate">{filename || 'Imagen adjunta'}</div>
              <div className="text-[10px] opacity-70">Archivo expirado o no disponible en caché</div>
            </div>
          </div>
          {overlayMeta && (
            <div className="text-[10px] opacity-70 flex items-center gap-1 shrink-0">{overlayMeta}</div>
          )}
        </div>
      );
    }
    return (
      <a
        href={cleanSrc}
        target="_blank"
        rel="noopener noreferrer"
        onClick={(e) => e.stopPropagation()}
        className="flex items-center gap-2.5 px-3 py-2.5 rounded-xl bg-black/15 border border-white/15 text-xs hover:bg-black/25 transition-colors"
      >
        <Download className="w-4 h-4 shrink-0" />
        <div className="min-w-0">
          <div className="font-semibold truncate">{filename || 'Imagen adjunta'}</div>
          <div className="text-[10px] opacity-75">Clic para abrir / descargar</div>
        </div>
      </a>
    );
  }

  return (
    <button
      type="button"
      onClick={(e) => {
        e.stopPropagation();
        onOpenLightbox();
      }}
      className="group/img relative block w-full overflow-hidden rounded-xl bg-black/10 focus:outline-none"
      title="Clic para ampliar imagen"
    >
      <img
        src={cleanSrc}
        alt={filename || 'Imagen adjunta'}
        loading="lazy"
        onError={() => {
          if (cleanSrc) failedMediaUrlCache.add(cleanSrc);
          setLoadFailed(true);
        }}
        className="w-full max-w-[290px] max-h-72 object-cover transition-transform duration-300 group-hover/img:scale-[1.02]"
      />
      <span className="pointer-events-none absolute top-2 right-2 w-7 h-7 rounded-full bg-black/45 backdrop-blur-md text-white opacity-0 group-hover/img:opacity-100 transition-opacity flex items-center justify-center shadow">
        <Maximize2 className="w-3.5 h-3.5" />
      </span>
      {overlayMeta && (
        <div className="pointer-events-none absolute bottom-2 right-2 px-2 py-0.5 rounded-full bg-black/50 backdrop-blur-md text-white text-[10px] flex items-center gap-1 shadow-sm">
          {overlayMeta}
        </div>
      )}
    </button>
  );
};

interface TelegramVideoPlayerProps {
  src: string;
  seed: string;
  overlayMeta?: React.ReactNode;
}

function formatVideoTime(sec: number): string {
  if (!Number.isFinite(sec) || sec < 0) return '0:00';
  const total = Math.floor(sec);
  const m = Math.floor(total / 60);
  const s = total % 60;
  return `${m}:${s.toString().padStart(2, '0')}`;
}

export const TelegramVideoPlayer: React.FC<TelegramVideoPlayerProps> = ({
  src,
  seed,
  overlayMeta,
}) => {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const barRef = useRef<HTMLDivElement | null>(null);
  const [isPlaying, setIsPlaying] = useState(false);
  const [isMuted, setIsMuted] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);

  useEffect(() => {
    const onOtherPlay = (e: Event) => {
      const playingId = (e as CustomEvent<string>).detail;
      if (playingId !== seed && videoRef.current && !videoRef.current.paused) {
        videoRef.current.pause();
        setIsPlaying(false);
      }
    };
    window.addEventListener('kh-voice-play', onOtherPlay);
    return () => window.removeEventListener('kh-voice-play', onOtherPlay);
  }, [seed]);

  const togglePlay = async (e: React.MouseEvent) => {
    e.stopPropagation();
    const v = videoRef.current;
    if (!v) return;
    if (v.paused) {
      window.dispatchEvent(new CustomEvent('kh-voice-play', { detail: seed }));
      try {
        await v.play();
        setIsPlaying(true);
      } catch {
        setIsPlaying(false);
      }
    } else {
      v.pause();
      setIsPlaying(false);
    }
  };

  const toggleMute = (e: React.MouseEvent) => {
    e.stopPropagation();
    const v = videoRef.current;
    if (!v) return;
    v.muted = !v.muted;
    setIsMuted(v.muted);
  };

  const handleFullscreen = (e: React.MouseEvent) => {
    e.stopPropagation();
    const v = videoRef.current;
    if (!v) return;
    if (v.requestFullscreen) {
      void v.requestFullscreen().catch(() => {});
    }
  };

  const handleSeek = (e: React.MouseEvent<HTMLDivElement>) => {
    e.stopPropagation();
    const v = videoRef.current;
    const bar = barRef.current;
    if (!v || !bar || !duration) return;
    const rect = bar.getBoundingClientRect();
    const ratio = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
    v.currentTime = ratio * duration;
    setCurrentTime(v.currentTime);
  };

  const progressPct = duration > 0 ? Math.min(100, (currentTime / duration) * 100) : 0;

  return (
    <div
      onClick={togglePlay}
      className="group/vid relative w-full max-w-[290px] overflow-hidden rounded-xl bg-black cursor-pointer select-none"
    >
      <video
        ref={videoRef}
        src={src}
        playsInline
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
        onPause={() => setIsPlaying(false)}
        onPlay={() => setIsPlaying(true)}
        className="w-full max-h-72 object-cover block"
      />

      {/* Badge superior izquierdo estilo Telegram: duración + mute */}
      <div className="absolute top-2 left-2 flex items-center gap-1 px-2 py-0.5 rounded-full bg-black/50 backdrop-blur-md text-white text-[10px] font-medium tabular-nums">
        <span>
          {isPlaying && duration > 0
            ? `${formatVideoTime(currentTime)} / ${formatVideoTime(duration)}`
            : formatVideoTime(duration)}
        </span>
        <button
          type="button"
          onClick={toggleMute}
          className="ml-0.5 p-0.5 rounded-full hover:bg-white/20 transition-colors"
          title={isMuted ? 'Activar sonido' : 'Silenciar'}
        >
          {isMuted ? <VolumeX className="w-3 h-3" /> : <Volume2 className="w-3 h-3" />}
        </button>
      </div>

      {/* Botón pantalla completa en hover */}
      <button
        type="button"
        onClick={handleFullscreen}
        className="absolute top-2 right-2 w-7 h-7 rounded-full bg-black/45 backdrop-blur-md text-white opacity-0 group-hover/vid:opacity-100 transition-opacity flex items-center justify-center"
        title="Pantalla completa"
      >
        <Maximize2 className="w-3.5 h-3.5" />
      </button>

      {/* Botón central circular Play / Pause */}
      <div
        className={`absolute inset-0 flex items-center justify-center transition-opacity duration-150 ${
          isPlaying ? 'opacity-0 group-hover/vid:opacity-100' : 'opacity-100'
        }`}
      >
        <div className="w-12 h-12 rounded-full bg-black/50 backdrop-blur-md text-white flex items-center justify-center shadow-lg transition-transform active:scale-95">
          {isPlaying ? (
            <Pause className="w-5 h-5 fill-current" />
          ) : (
            <Play className="w-5 h-5 fill-current ml-0.5" />
          )}
        </div>
      </div>

      {/* Timestamp flotante cuando no hay texto debajo */}
      {overlayMeta && (
        <div className="pointer-events-none absolute bottom-3 right-2 px-2 py-0.5 rounded-full bg-black/50 backdrop-blur-md text-white text-[10px] flex items-center gap-1 shadow-sm">
          {overlayMeta}
        </div>
      )}

      {/* Barra de progreso delgada en el borde inferior */}
      <div
        ref={barRef}
        onClick={handleSeek}
        className="absolute bottom-0 inset-x-0 h-2 flex items-end bg-gradient-to-t from-black/40 to-transparent"
      >
        <div className="w-full h-[3px] bg-white/30">
          <div
            className="h-full bg-white transition-all duration-100"
            style={{ width: `${progressPct}%` }}
          />
        </div>
      </div>
    </div>
  );
};

interface TelegramDocumentCardProps {
  src: string;
  filename?: string;
  isOutgoing: boolean;
}

function getDocMeta(filename?: string) {
  const ext = (filename || '').split('.').pop()?.toLowerCase() || 'file';
  if (ext === 'pdf') {
    return { ext: 'PDF', label: 'Documento PDF', bg: 'bg-rose-500', icon: FileText };
  }
  if (['doc', 'docx', 'odt', 'rtf'].includes(ext)) {
    return { ext: ext.toUpperCase(), label: 'Documento Word', bg: 'bg-blue-500', icon: FileText };
  }
  if (['xls', 'xlsx', 'csv'].includes(ext)) {
    return { ext: ext.toUpperCase(), label: 'Hoja de cálculo', bg: 'bg-emerald-500', icon: FileSpreadsheet };
  }
  if (['zip', 'rar', '7z', 'tar', 'gz'].includes(ext)) {
    return { ext: ext.toUpperCase(), label: 'Archivo comprimido', bg: 'bg-amber-500', icon: FileArchive };
  }
  return {
    ext: ext.slice(0, 4).toUpperCase(),
    label: 'Archivo adjunto',
    bg: 'bg-sky-500',
    icon: FileText,
  };
}

export const TelegramDocumentCard: React.FC<TelegramDocumentCardProps> = ({
  src,
  filename,
  isOutgoing,
}) => {
  const meta = getDocMeta(filename);
  const IconComp = meta.icon;
  const displayName = filename || 'Documento';

  return (
    <a
      href={src}
      download={displayName}
      target="_blank"
      rel="noopener noreferrer"
      onClick={(e) => e.stopPropagation()}
      className={`group/doc flex items-center gap-3 p-2 rounded-xl transition-colors min-w-[220px] max-w-[270px] ${
        isOutgoing
          ? 'bg-white/12 hover:bg-white/20 text-white'
          : 'bg-zinc-100/90 dark:bg-zinc-700/50 hover:bg-zinc-200/80 dark:hover:bg-zinc-700/80 text-zinc-900 dark:text-zinc-100'
      }`}
    >
      <div
        className={`relative w-11 h-11 rounded-full ${meta.bg} text-white flex flex-col items-center justify-center shrink-0 shadow-sm`}
      >
        <IconComp className="w-4 h-4 transition-opacity group-hover/doc:opacity-0" />
        <span className="text-[8px] font-extrabold leading-none mt-0.5 tracking-tight transition-opacity group-hover/doc:opacity-0">
          {meta.ext}
        </span>
        <Download className="w-4 h-4 absolute opacity-0 group-hover/doc:opacity-100 transition-opacity" />
      </div>

      <div className="flex-1 min-w-0">
        <div className="text-[13px] font-semibold truncate leading-tight">{displayName}</div>
        <div
          className={`text-[11px] mt-0.5 truncate ${
            isOutgoing ? 'text-white/75' : 'text-zinc-500 dark:text-zinc-400'
          }`}
        >
          {meta.label} · Descargar
        </div>
      </div>
    </a>
  );
};
