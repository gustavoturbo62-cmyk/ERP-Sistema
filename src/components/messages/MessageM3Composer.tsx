import React, { useEffect, useRef, useState } from 'react';
import { ChatStyle } from '../../types/settings';
import { getChatStyleAccent, MESSENGER_GRADIENT } from '../../utils/chatStyles';
import {
  ArrowUp,
  Mic,
  Paperclip,
  Pause,
  Play,
  Send,
  Smile,
  Square,
  Trash2,
} from 'lucide-react';

interface MessageM3ComposerProps {
  draft: string;
  onDraftChange: (value: string) => void;
  onSendText: () => void;
  onSendAudio: (audioUrl: string, durationSec: number) => void;
  placeholder: string;
  chatStyle: ChatStyle;
  primaryColor: string;
  emojiPickerOpen: boolean;
  attachMenuOpen: boolean;
  onToggleEmojiPicker: () => void;
  onToggleAttachMenu: () => void;
  onNotify?: (title: string, message: string, type?: 'info' | 'warning' | 'success') => void;
}

type RecorderPhase = 'idle' | 'recording' | 'review';

const RECORD_BARS = [35, 62, 48, 84, 56, 92, 44, 70, 88, 52, 66, 78, 42, 60, 82, 48, 72, 40];

function formatTimer(sec: number): string {
  const s = Math.max(0, Math.floor(sec));
  const mins = Math.floor(s / 60);
  const rem = s % 60;
  return `${mins}:${rem.toString().padStart(2, '0')}`;
}

function getActionAccent(chatStyle: ChatStyle, primaryColor: string): string {
  return getChatStyleAccent(chatStyle, primaryColor);
}

export const MessageM3Composer: React.FC<MessageM3ComposerProps> = ({
  draft,
  onDraftChange,
  onSendText,
  onSendAudio,
  placeholder,
  chatStyle,
  primaryColor,
  emojiPickerOpen,
  attachMenuOpen,
  onToggleEmojiPicker,
  onToggleAttachMenu,
  onNotify,
}) => {
  const [phase, setPhase] = useState<RecorderPhase>('idle');
  const [elapsedSec, setElapsedSec] = useState(0);
  const [recordedUrl, setRecordedUrl] = useState<string | null>(null);
  const [recordedDuration, setRecordedDuration] = useState(0);
  const [isPlayingPreview, setIsPlayingPreview] = useState(false);
  const [previewTime, setPreviewTime] = useState(0);
  const [waveTick, setWaveTick] = useState(0);

  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const timerRef = useRef<number | null>(null);
  const previewAudioRef = useRef<HTMLAudioElement | null>(null);
  const previewSimRef = useRef<number | null>(null);
  const elapsedRef = useRef(0);
  const discardOnStopRef = useRef(false);

  const hasText = draft.trim().length > 0;
  const accent = getActionAccent(chatStyle, primaryColor);

  const clearTimers = () => {
    if (timerRef.current) {
      window.clearInterval(timerRef.current);
      timerRef.current = null;
    }
    if (previewSimRef.current) {
      window.clearInterval(previewSimRef.current);
      previewSimRef.current = null;
    }
  };

  const stopMediaTracks = () => {
    if (mediaStreamRef.current) {
      mediaStreamRef.current.getTracks().forEach((t) => t.stop());
      mediaStreamRef.current = null;
    }
  };

  useEffect(() => {
    return () => {
      clearTimers();
      stopMediaTracks();
      if (recordedUrl && recordedUrl.startsWith('blob:')) {
        URL.revokeObjectURL(recordedUrl);
      }
    };
  }, [recordedUrl]);

  const startRecording = async () => {
    clearTimers();
    discardOnStopRef.current = false;
    chunksRef.current = [];
    elapsedRef.current = 0;
    setElapsedSec(0);
    setRecordedDuration(0);
    setPreviewTime(0);
    setIsPlayingPreview(false);

    if (recordedUrl && recordedUrl.startsWith('blob:')) {
      URL.revokeObjectURL(recordedUrl);
    }
    setRecordedUrl(null);

    try {
      if (navigator.mediaDevices?.getUserMedia && typeof MediaRecorder !== 'undefined') {
        const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
        mediaStreamRef.current = stream;

        const mimeType = MediaRecorder.isTypeSupported('audio/webm;codecs=opus')
          ? 'audio/webm;codecs=opus'
          : MediaRecorder.isTypeSupported('audio/mp4')
          ? 'audio/mp4'
          : '';
        const recorder = mimeType
          ? new MediaRecorder(stream, { mimeType })
          : new MediaRecorder(stream);

        recorder.ondataavailable = (ev) => {
          if (ev.data && ev.data.size > 0) {
            chunksRef.current.push(ev.data);
          }
        };

        recorder.onstop = () => {
          stopMediaTracks();
          if (discardOnStopRef.current) {
            chunksRef.current = [];
            return;
          }
          const blob = new Blob(chunksRef.current, {
            type: recorder.mimeType || 'audio/webm',
          });
          const url = URL.createObjectURL(blob);
          const finalDur = Math.max(1, Math.round(elapsedRef.current));
          setRecordedUrl(url);
          setRecordedDuration(finalDur);
          setPhase('review');
        };

        mediaRecorderRef.current = recorder;
        recorder.start(150);
      } else {
        mediaRecorderRef.current = null;
      }
    } catch {
      // Fallback de grabación simulada si no hay micrófono disponible para probar la UX
      mediaRecorderRef.current = null;
      onNotify?.(
        'Modo prueba de audio',
        'No se detectó micrófono; puedes probar el flujo de grabación y vista previa.',
        'info'
      );
    }

    setPhase('recording');
    timerRef.current = window.setInterval(() => {
      elapsedRef.current += 0.2;
      setElapsedSec(elapsedRef.current);
      setWaveTick((t) => t + 1);
    }, 200);
  };

  const stopRecordingToReview = () => {
    clearTimers();
    const rec = mediaRecorderRef.current;
    if (rec && rec.state !== 'inactive') {
      rec.stop();
      mediaRecorderRef.current = null;
      return;
    }
    stopMediaTracks();
    const finalDur = Math.max(1, Math.round(elapsedRef.current));
    setRecordedUrl('demo://recorded-voice');
    setRecordedDuration(finalDur);
    setPhase('review');
  };

  const handleDiscardRecording = () => {
    discardOnStopRef.current = true;
    clearTimers();
    if (previewAudioRef.current) {
      previewAudioRef.current.pause();
    }
    const rec = mediaRecorderRef.current;
    if (rec && rec.state !== 'inactive') {
      rec.stop();
      mediaRecorderRef.current = null;
    }
    stopMediaTracks();
    if (recordedUrl && recordedUrl.startsWith('blob:')) {
      URL.revokeObjectURL(recordedUrl);
    }
    setRecordedUrl(null);
    setRecordedDuration(0);
    setElapsedSec(0);
    setPreviewTime(0);
    setIsPlayingPreview(false);
    setPhase('idle');
  };

  const togglePreviewPlayback = () => {
    const isReal = Boolean(recordedUrl && !recordedUrl.startsWith('demo://'));
    if (isReal && previewAudioRef.current) {
      if (isPlayingPreview) {
        previewAudioRef.current.pause();
        setIsPlayingPreview(false);
      } else {
        void previewAudioRef.current
          .play()
          .then(() => setIsPlayingPreview(true))
          .catch(() => setIsPlayingPreview(false));
      }
      return;
    }

    // Reproducción simulada en modo prueba sin micrófono
    if (isPlayingPreview) {
      if (previewSimRef.current) {
        window.clearInterval(previewSimRef.current);
        previewSimRef.current = null;
      }
      setIsPlayingPreview(false);
    } else {
      setIsPlayingPreview(true);
      const total = Math.max(1, recordedDuration);
      if (previewTime >= total) setPreviewTime(0);
      previewSimRef.current = window.setInterval(() => {
        setPreviewTime((prev) => {
          const next = prev + 0.1;
          if (next >= total) {
            if (previewSimRef.current) {
              window.clearInterval(previewSimRef.current);
              previewSimRef.current = null;
            }
            setIsPlayingPreview(false);
            return 0;
          }
          return next;
        });
      }, 100);
    }
  };

  const handleSendRecordedAudio = () => {
    if (!recordedUrl) return;
    clearTimers();
    if (previewAudioRef.current) {
      previewAudioRef.current.pause();
    }
    const urlToSend = recordedUrl;
    const durToSend = Math.max(1, recordedDuration);
    setRecordedUrl(null);
    setRecordedDuration(0);
    setElapsedSec(0);
    setPreviewTime(0);
    setIsPlayingPreview(false);
    setPhase('idle');
    onSendAudio(urlToSend, durToSend);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (phase === 'review') {
      handleSendRecordedAudio();
      return;
    }
    if (hasText) {
      onSendText();
    }
  };

  const previewProgress =
    recordedDuration > 0 ? Math.min(1, previewTime / recordedDuration) : 0;

  return (
    <form
      onSubmit={handleSubmit}
      className={`px-3 sm:px-4 pt-2 pb-[calc(0.75rem+env(safe-area-inset-bottom,0px))] sm:py-3 flex items-center gap-2 ${
        chatStyle === 'ios'
          ? 'bg-zinc-50/85 dark:bg-zinc-950/85 backdrop-blur-xl border-t border-zinc-200/70 dark:border-zinc-800/80'
          : chatStyle === 'slack'
          ? 'bg-white dark:bg-[#141519] border-t border-zinc-200 dark:border-zinc-800'
          : chatStyle === 'messenger'
          ? 'bg-white/95 dark:bg-[#0F1014]/95 border-t border-zinc-100 dark:border-zinc-800/80'
          : 'bg-transparent'
      }`}
    >
      {/* AUDIO ELEMENT FOR REAL PREVIEW */}
      {recordedUrl && !recordedUrl.startsWith('demo://') && (
        <audio
          ref={previewAudioRef}
          src={recordedUrl}
          preload="metadata"
          onLoadedMetadata={(e) => {
            const d = e.currentTarget.duration;
            if (Number.isFinite(d) && d > 0) setRecordedDuration(Math.max(1, Math.round(d)));
          }}
          onTimeUpdate={(e) => setPreviewTime(e.currentTarget.currentTime)}
          onEnded={() => {
            setIsPlayingPreview(false);
            setPreviewTime(0);
          }}
        />
      )}

      {/* CÁPSULA MATERIAL DESIGN 3 */}
      {phase === 'idle' ? (
        <div
          className={`flex-1 min-w-0 flex items-center gap-1 px-1.5 py-1 bg-white/95 dark:bg-zinc-900/95 border border-zinc-200/90 dark:border-zinc-700/80 shadow-[0_2px_12px_rgba(0,0,0,0.06)] dark:shadow-[0_2px_12px_rgba(0,0,0,0.3)] focus-within:ring-2 focus-within:ring-zinc-900/10 dark:focus-within:ring-white/15 transition-all ${
            chatStyle === 'slack' ? 'rounded-xl' : 'rounded-[28px]'
          }`}
        >
          <button
            type="button"
            onClick={onToggleEmojiPicker}
            className={`w-9 h-9 rounded-full flex items-center justify-center transition-colors shrink-0 ${
              emojiPickerOpen
                ? 'bg-zinc-200/90 dark:bg-zinc-700 text-zinc-950 dark:text-white'
                : 'text-zinc-500 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-white hover:bg-zinc-100 dark:hover:bg-zinc-800'
            }`}
            title="Emoticones y Stickers"
            aria-label="Abrir emoticones y stickers"
          >
            <Smile className="w-5 h-5" />
          </button>

          <input
            type="text"
            value={draft}
            onChange={(e) => onDraftChange(e.target.value)}
            placeholder={placeholder}
            className="flex-1 min-w-0 bg-transparent px-1.5 py-2 text-sm sm:text-[13px] text-zinc-950 dark:text-white placeholder:text-zinc-400 focus:outline-none"
          />

          <button
            type="button"
            onClick={onToggleAttachMenu}
            className={`w-9 h-9 rounded-full flex items-center justify-center transition-colors shrink-0 ${
              attachMenuOpen
                ? 'bg-zinc-200/90 dark:bg-zinc-700 text-zinc-950 dark:text-white'
                : 'text-zinc-500 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-white hover:bg-zinc-100 dark:hover:bg-zinc-800'
            }`}
            title="Adjuntar archivos, ubicación, cámara o respuesta rápida"
            aria-label="Abrir menú de archivos"
          >
            <Paperclip className="w-[18px] h-[18px]" />
          </button>
        </div>
      ) : phase === 'recording' ? (
        /* CÁPSULA EN MODO GRABADORA EN VIVO (M3) */
        <div className="flex-1 min-w-0 flex items-center gap-2 px-2 py-1.5 rounded-[28px] bg-white/95 dark:bg-zinc-900/95 border border-rose-500/40 shadow-[0_4px_18px_rgba(244,63,94,0.14)] animate-in fade-in duration-150">
          <button
            type="button"
            onClick={handleDiscardRecording}
            className="w-9 h-9 rounded-full bg-rose-500/12 text-rose-600 dark:text-rose-400 hover:bg-rose-500/20 flex items-center justify-center shrink-0 transition-colors"
            title="Eliminar grabación"
            aria-label="Eliminar grabación"
          >
            <Trash2 className="w-4 h-4" />
          </button>

          <div className="flex items-center gap-2 shrink-0">
            <span className="w-2.5 h-2.5 rounded-full bg-rose-500 animate-pulse" />
            <span className="text-xs font-bold tabular-nums text-zinc-900 dark:text-white">
              {formatTimer(elapsedSec)}
            </span>
          </div>

          {/* Onda animada en tiempo real */}
          <div className="flex-1 min-w-0 flex items-center justify-center gap-[3px] h-6 px-1 overflow-hidden">
            {RECORD_BARS.map((base, idx) => {
              const dynamicHeight = 25 + ((base + waveTick * 17 + idx * 13) % 70);
              return (
                <span
                  key={idx}
                  className="w-[3px] rounded-full bg-rose-500/80 transition-all duration-150"
                  style={{ height: `${dynamicHeight}%` }}
                />
              );
            })}
          </div>

          <button
            type="button"
            onClick={stopRecordingToReview}
            className="w-9 h-9 rounded-full bg-zinc-900 dark:bg-white text-white dark:text-zinc-900 hover:opacity-90 flex items-center justify-center shrink-0 transition-transform active:scale-95"
            title="Detener para escuchar antes de enviar"
            aria-label="Detener grabación"
          >
            <Square className="w-3.5 h-3.5 fill-current" />
          </button>
        </div>
      ) : (
        /* CÁPSULA EN MODO ESCUCHA PREVIA ANTES DE ENVIAR O ELIMINAR (M3) */
        <div className="flex-1 min-w-0 flex items-center gap-2 px-2 py-1.5 rounded-[28px] bg-white/95 dark:bg-zinc-900/95 border border-zinc-200/90 dark:border-zinc-700/80 shadow-[0_4px_16px_rgba(0,0,0,0.08)] animate-in fade-in duration-150">
          <button
            type="button"
            onClick={handleDiscardRecording}
            className="w-9 h-9 rounded-full bg-rose-500/12 text-rose-600 dark:text-rose-400 hover:bg-rose-500/20 flex items-center justify-center shrink-0 transition-colors"
            title="Eliminar audio"
            aria-label="Eliminar audio grabado"
          >
            <Trash2 className="w-4 h-4" />
          </button>

          <button
            type="button"
            onClick={togglePreviewPlayback}
            className="w-9 h-9 rounded-full text-white flex items-center justify-center shrink-0 shadow-xs transition-transform active:scale-95"
            style={{ backgroundColor: accent }}
            title={isPlayingPreview ? 'Pausar vista previa' : 'Escuchar audio antes de enviar'}
            aria-label={isPlayingPreview ? 'Pausar vista previa' : 'Escuchar audio'}
          >
            {isPlayingPreview ? (
              <Pause className="w-4 h-4 fill-current" />
            ) : (
              <Play className="w-4 h-4 fill-current ml-0.5" />
            )}
          </button>

          {/* Barra de progreso clicable */}
          <div className="flex-1 min-w-0 flex flex-col justify-center gap-1">
            <div className="flex items-center gap-[2.5px] h-5">
              {RECORD_BARS.map((h, idx) => {
                const ratio = (idx + 1) / RECORD_BARS.length;
                const activeBar = ratio <= previewProgress;
                return (
                  <span
                    key={idx}
                    className="flex-1 rounded-full transition-colors"
                    style={{
                      height: `${h}%`,
                      backgroundColor: activeBar ? accent : undefined,
                    }}
                  >
                    {!activeBar && (
                      <span className="block w-full h-full rounded-full bg-zinc-200 dark:bg-zinc-700" />
                    )}
                  </span>
                );
              })}
            </div>
          </div>

          <span className="text-[11px] font-semibold tabular-nums text-zinc-500 dark:text-zinc-400 pr-2 shrink-0">
            {isPlayingPreview || previewTime > 0
              ? `${formatTimer(previewTime)} / ${formatTimer(recordedDuration)}`
              : formatTimer(recordedDuration)}
          </span>
        </div>
      )}

      {/* BOTÓN FAB CIRCULAR M3 (SOLO ICONO: MICRÓFONO O ENVIAR) */}
      {phase === 'idle' && !hasText ? (
        <button
          type="button"
          onClick={() => void startRecording()}
          className="w-11 h-11 rounded-full text-white flex items-center justify-center shadow-md hover:opacity-95 active:scale-95 transition-all shrink-0"
          style={{ backgroundColor: accent }}
          title="Grabar nota de voz"
          aria-label="Grabar nota de voz"
        >
          <Mic className="w-5 h-5" />
        </button>
      ) : phase === 'recording' ? (
        <button
          type="button"
          onClick={stopRecordingToReview}
          className="w-11 h-11 rounded-full bg-rose-500 text-white flex items-center justify-center shadow-md hover:bg-rose-600 active:scale-95 transition-all shrink-0"
          title="Detener y revisar audio"
          aria-label="Detener y revisar audio"
        >
          <Square className="w-4 h-4 fill-current" />
        </button>
      ) : (
        <button
          type="submit"
          className={`w-11 h-11 text-white flex items-center justify-center shadow-md hover:opacity-95 active:scale-95 transition-all shrink-0 ${
            chatStyle === 'slack' ? 'rounded-xl' : 'rounded-full'
          }`}
          style={
            chatStyle === 'messenger'
              ? { background: MESSENGER_GRADIENT }
              : { backgroundColor: accent }
          }
          title="Enviar"
          aria-label="Enviar"
        >
          {chatStyle === 'ios' ? (
            <ArrowUp className="w-5 h-5 stroke-[2.5]" />
          ) : (
            <Send className="w-4 h-4 ml-0.5" />
          )}
        </button>
      )}
    </form>
  );
};
