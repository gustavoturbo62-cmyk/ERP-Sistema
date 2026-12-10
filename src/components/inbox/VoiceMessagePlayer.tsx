import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Mic, MicOff, Pause, Play } from 'lucide-react';
import { failedMediaUrlCache } from './inboxHelpers';

interface VoiceMessagePlayerProps {
  src: string;
  seed: string;
  isOutgoing: boolean;
  filename?: string;
}

const SPEEDS = [1, 1.5, 2] as const;

function generateWaveformBars(seed: string, count = 30): number[] {
  let hash = 2166136261;
  for (let i = 0; i < seed.length; i++) {
    hash ^= seed.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  const bars: number[] = [];
  for (let i = 0; i < count; i++) {
    hash ^= (i + 1) * 2654435761;
    hash = Math.imul(hash, 16777619);
    const norm = ((hash >>> 0) % 100) / 100;
    // Forma orgánica tipo nota de voz (más alta en el centro, suave en los extremos)
    const envelope = Math.sin(((i + 0.5) / count) * Math.PI);
    const height = Math.round(22 + (norm * 0.65 + envelope * 0.35) * 74);
    bars.push(Math.max(18, Math.min(96, height)));
  }
  return bars;
}

function parseHintSeconds(filename?: string): number {
  if (!filename) return 0;
  const match = filename.match(/(\d+)\s*s/i);
  return match ? Number(match[1]) || 0 : 0;
}

function formatAudioTime(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return '0:00';
  const total = Math.floor(seconds);
  const mins = Math.floor(total / 60);
  const secs = total % 60;
  return `${mins}:${secs.toString().padStart(2, '0')}`;
}

export const VoiceMessagePlayer: React.FC<VoiceMessagePlayerProps> = ({
  src,
  seed,
  isOutgoing,
  filename,
}) => {
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const waveRef = useRef<HTMLDivElement | null>(null);

  const cleanSrc = String(src || '').trim();
  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState<number>(() => parseHintSeconds(filename));
  const [speedIdx, setSpeedIdx] = useState(0);
  const [audioLoadError, setAudioLoadError] = useState(
    () => !cleanSrc || failedMediaUrlCache.has(cleanSrc)
  );

  useEffect(() => {
    setAudioLoadError(!cleanSrc || failedMediaUrlCache.has(cleanSrc));
  }, [cleanSrc]);

  const bars = useMemo(() => generateWaveformBars(seed || src, 30), [seed, src]);
  const playbackRate = SPEEDS[speedIdx];

  useEffect(() => {
    const onOtherPlay = (e: Event) => {
      const playingId = (e as CustomEvent<string>).detail;
      if (playingId !== seed && audioRef.current && !audioRef.current.paused) {
        audioRef.current.pause();
        setIsPlaying(false);
      }
    };
    window.addEventListener('kh-voice-play', onOtherPlay);
    return () => window.removeEventListener('kh-voice-play', onOtherPlay);
  }, [seed]);

  useEffect(() => {
    if (audioRef.current) {
      audioRef.current.playbackRate = playbackRate;
    }
  }, [playbackRate]);

  const togglePlay = async (e: React.MouseEvent) => {
    e.stopPropagation();
    const audio = audioRef.current;
    if (!audio) return;
    if (audio.paused) {
      window.dispatchEvent(new CustomEvent('kh-voice-play', { detail: seed }));
      try {
        audio.playbackRate = playbackRate;
        await audio.play();
        setIsPlaying(true);
      } catch {
        setIsPlaying(false);
      }
    } else {
      audio.pause();
      setIsPlaying(false);
    }
  };

  const handleSeek = (e: React.MouseEvent<HTMLDivElement>) => {
    e.stopPropagation();
    const audio = audioRef.current;
    const container = waveRef.current;
    if (!audio || !container) return;
    const rect = container.getBoundingClientRect();
    const ratio = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
    const effectiveDur =
      Number.isFinite(audio.duration) && audio.duration > 0 ? audio.duration : duration;
    if (effectiveDur > 0) {
      audio.currentTime = ratio * effectiveDur;
      setCurrentTime(audio.currentTime);
    }
  };

  const cycleSpeed = (e: React.MouseEvent) => {
    e.stopPropagation();
    setSpeedIdx((prev) => (prev + 1) % SPEEDS.length);
  };

  const effectiveDuration = duration > 0 ? duration : 0;
  const progress = effectiveDuration > 0 ? Math.min(1, currentTime / effectiveDuration) : 0;
  const filledCount = Math.round(progress * bars.length);

  return (
    <div className="flex items-center gap-2.5 py-0.5 min-w-[225px] max-w-[270px] select-none">
      {!audioLoadError && cleanSrc && (
        <audio
          ref={audioRef}
          src={cleanSrc}
          preload="metadata"
          onLoadedMetadata={(e) => {
            const d = e.currentTarget.duration;
            if (Number.isFinite(d) && d > 0) {
              setDuration(d);
            }
          }}
          onDurationChange={(e) => {
            const d = e.currentTarget.duration;
            if (Number.isFinite(d) && d > 0) {
              setDuration(d);
            }
          }}
          onTimeUpdate={(e) => {
            setCurrentTime(e.currentTarget.currentTime);
            const d = e.currentTarget.duration;
            if (Number.isFinite(d) && d > 0 && d !== duration) {
              setDuration(d);
            }
          }}
          onEnded={() => {
            setIsPlaying(false);
            setCurrentTime(0);
          }}
          onPause={() => setIsPlaying(false)}
          onPlay={() => setIsPlaying(true)}
          onError={() => {
            if (cleanSrc) failedMediaUrlCache.add(cleanSrc);
            setAudioLoadError(true);
          }}
        />
      )}

      {audioLoadError ? (
        !cleanSrc || cleanSrc.includes('/octuvia-media/') ? (
          <div className="inline-flex items-center gap-2 text-xs opacity-75">
            <MicOff className="w-4 h-4 shrink-0" />
            <span className="truncate">Nota de voz expirada ({filename || 'audio'})</span>
          </div>
        ) : (
          <a
            href={cleanSrc}
            target="_blank"
            rel="noopener noreferrer"
            onClick={(e) => e.stopPropagation()}
            className="inline-flex items-center gap-2 text-xs font-semibold underline opacity-90 hover:opacity-100"
          >
            <Mic className="w-4 h-4 shrink-0" />
            <span>Abrir nota de voz ({filename || 'audio'})</span>
          </a>
        )
      ) : (
        <>

      {/* Botón circular Play / Pause */}
      <button
        type="button"
        onClick={togglePlay}
        aria-label={isPlaying ? 'Pausar nota de voz' : 'Reproducir nota de voz'}
        className={`w-10 h-10 rounded-full flex items-center justify-center shrink-0 transition-transform active:scale-95 shadow-sm ${
          isOutgoing
            ? 'bg-white/20 hover:bg-white/30 text-white'
            : 'bg-emerald-500 hover:bg-emerald-600 text-white'
        }`}
      >
        {isPlaying ? (
          <Pause className="w-4 h-4 fill-current" />
        ) : (
          <Play className="w-4 h-4 fill-current ml-0.5" />
        )}
      </button>

      {/* Waveform + tiempo + velocidad */}
      <div className="flex-1 min-w-0 flex flex-col gap-1">
        <div
          ref={waveRef}
          onClick={handleSeek}
          role="slider"
          aria-label="Progreso de nota de voz"
          aria-valuemin={0}
          aria-valuemax={Math.round(effectiveDuration)}
          aria-valuenow={Math.round(currentTime)}
          tabIndex={0}
          className="h-7 flex items-center gap-[2px] cursor-pointer"
        >
          {bars.map((pct, i) => {
            const isPlayed = i < filledCount;
            return (
              <span
                key={i}
                style={{ height: `${pct}%` }}
                className={`flex-1 rounded-full transition-colors duration-100 ${
                  isOutgoing
                    ? isPlayed
                      ? 'bg-white'
                      : 'bg-white/35'
                    : isPlayed
                      ? 'bg-emerald-500'
                      : 'bg-zinc-300 dark:bg-zinc-600'
                }`}
              />
            );
          })}
        </div>

        <div className="flex items-center justify-between gap-2 text-[10px] tabular-nums leading-none">
          <span
            className={`inline-flex items-center gap-1 font-medium ${
              isOutgoing ? 'text-white/85' : 'text-zinc-500 dark:text-zinc-400'
            }`}
          >
            <Mic className="w-2.5 h-2.5 opacity-80" />
            {isPlaying || currentTime > 0
              ? `${formatAudioTime(currentTime)}${effectiveDuration > 0 ? ` / ${formatAudioTime(effectiveDuration)}` : ''}`
              : formatAudioTime(effectiveDuration)}
          </span>

          <button
            type="button"
            onClick={cycleSpeed}
            title="Cambiar velocidad de reproducción"
            className={`px-1.5 py-0.5 rounded-full text-[9px] font-bold tracking-tight transition-colors ${
              isOutgoing
                ? 'bg-white/20 hover:bg-white/30 text-white'
                : 'bg-zinc-100 dark:bg-zinc-800 hover:bg-zinc-200 dark:hover:bg-zinc-700 text-zinc-700 dark:text-zinc-200'
            }`}
          >
            {playbackRate}x
          </button>
        </div>
      </div>
        </>
      )}
    </div>
  );
};
