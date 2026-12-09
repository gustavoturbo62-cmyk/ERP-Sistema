import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Video,
  Play,
  Pause,
  RotateCcw,
  Trash2,
  Smartphone,
  Monitor,
  ShoppingBag,
  CheckCircle2,
  Clock,
  MousePointerClick,
  ArrowDownToLine,
  RefreshCw,
  ShieldCheck,
  Loader2,
  FastForward,
  X,
  Download,
  Square,
} from 'lucide-react';
import type { Replayer } from 'rrweb';
import { useSettings } from '../../context/SettingsContext';
import {
  deleteWebviewRecording,
  fetchWebviewRecordingDetail,
  fetchWebviewRecordings,
  SessionRecordingDetail,
  SessionRecordingMeta,
} from '../../utils/webviewBehavior';

interface WebviewRecordingsPanelProps {
  days: number;
  branchId: string;
  branchNameById: Map<string, string>;
}

const SOURCE_LABELS: Record<string, string> = {
  whatsapp: 'WhatsApp',
  qr: 'Código QR',
  direct: 'Enlace Directo',
  instagram: 'Instagram',
  facebook: 'Facebook',
  tiktok: 'TikTok',
  google: 'Google',
};

function formatDuration(ms: number): string {
  const totalSec = Math.max(0, Math.floor(ms / 1000));
  const mins = Math.floor(totalSec / 60);
  const secs = totalSec % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

function formatShortDate(raw: string): string {
  if (!raw) return '—';
  const normalized = raw.includes('T') ? raw : raw.replace(' ', 'T');
  const d = new Date(normalized);
  if (Number.isNaN(d.getTime())) return raw.slice(0, 16);
  return d.toLocaleString('es-PE', {
    day: '2-digit',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export const WebviewRecordingsPanel: React.FC<WebviewRecordingsPanelProps> = ({
  days,
  branchId,
  branchNameById,
}) => {
  const { customization, openNoticeModal, dispatchToast } = useSettings();
  const [deviceFilter, setDeviceFilter] = useState<'all' | 'mobile' | 'desktop'>('all');
  const [outcomeFilter, setOutcomeFilter] = useState<'all' | 'cart' | 'order'>('all');
  const [recordings, setRecordings] = useState<SessionRecordingMeta[]>([]);
  const [loadingList, setLoadingList] = useState<boolean>(true);

  const [activeSessionId, setActiveSessionId] = useState<string | null>(null);
  const [activeDetail, setActiveDetail] = useState<SessionRecordingDetail | null>(null);
  const [loadingReplay, setLoadingReplay] = useState<boolean>(false);

  // Estado del reproductor rrweb
  const [isPlaying, setIsPlaying] = useState<boolean>(false);
  const [speed, setSpeed] = useState<number>(2);
  const [skipInactive, setSkipInactive] = useState<boolean>(true);
  const [currentTime, setCurrentTime] = useState<number>(0);
  const [totalTime, setTotalTime] = useState<number>(0);
  const [isExportingVideo, setIsExportingVideo] = useState<boolean>(false);

  const playerMountRef = useRef<HTMLDivElement | null>(null);
  const replayerRef = useRef<Replayer | null>(null);
  const tickTimerRef = useRef<number | null>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const exportStreamRef = useRef<MediaStream | null>(null);
  const onReplayFinishExportRef = useRef<(() => void) | null>(null);
  const exportAbortedRef = useRef<boolean>(false);

  const loadList = async () => {
    setLoadingList(true);
    const res = await fetchWebviewRecordings(days, branchId, deviceFilter);
    setRecordings(res.recordings);
    setLoadingList(false);
  };

  useEffect(() => {
    void loadList();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [days, branchId, deviceFilter]);

  const filteredRecordings = useMemo(() => {
    return recordings.filter((r) => {
      if (outcomeFilter === 'cart') return r.addedToCart || r.completedOrder;
      if (outcomeFilter === 'order') return r.completedOrder;
      return true;
    });
  }, [recordings, outcomeFilter]);

  const stopVideoExport = (abort = false) => {
    exportAbortedRef.current = abort;
    onReplayFinishExportRef.current = null;
    const rec = mediaRecorderRef.current;
    if (rec && rec.state !== 'inactive') {
      try {
        rec.stop();
      } catch {
        // ignore
      }
    }
    mediaRecorderRef.current = null;
    if (exportStreamRef.current) {
      exportStreamRef.current.getTracks().forEach((t) => {
        try {
          t.stop();
        } catch {
          // ignore
        }
      });
      exportStreamRef.current = null;
    }
    setIsExportingVideo(false);
  };

  const destroyReplayer = () => {
    stopVideoExport(true);
    if (tickTimerRef.current !== null) {
      window.clearInterval(tickTimerRef.current);
      tickTimerRef.current = null;
    }
    try {
      replayerRef.current?.destroy();
    } catch {
      // ignore
    }
    replayerRef.current = null;
    if (playerMountRef.current) {
      playerMountRef.current.innerHTML = '';
    }
    setIsPlaying(false);
    setCurrentTime(0);
    setTotalTime(0);
  };

  useEffect(() => {
    return () => {
      destroyReplayer();
    };
  }, []);

  const handleOpenRecording = async (sessionId: string) => {
    destroyReplayer();
    setActiveSessionId(sessionId);
    setActiveDetail(null);
    setLoadingReplay(true);

    const detail = await fetchWebviewRecordingDetail(sessionId);
    setLoadingReplay(false);

    if (!detail || !detail.events || detail.events.length < 2) {
      setActiveDetail(detail);
      dispatchToast(
        'Grabación incompleta',
        'Esta sesión cerró antes de capturar suficientes eventos para reproducir.',
        'warning'
      );
      return;
    }
    setActiveDetail(detail);
  };

  // Montar rrweb.Replayer cuando activeDetail esté listo
  useEffect(() => {
    if (!activeDetail || !activeDetail.events || activeDetail.events.length < 2) return;
    if (!playerMountRef.current) return;

    let cancelled = false;

    void Promise.all([import('rrweb'), import('rrweb/dist/style.css')])
      .then(([rrwebMod]) => {
        if (cancelled || !playerMountRef.current) return;
        destroyReplayer();

        const mountEl = playerMountRef.current;
        const replayer = new rrwebMod.Replayer(
          activeDetail.events as ConstructorParameters<typeof rrwebMod.Replayer>[0],
          {
            root: mountEl,
            speed,
            skipInactive,
            showWarning: false,
            showDebug: false,
            mouseTail: {
              duration: 450,
              lineCap: 'round',
              lineWidth: 2.5,
              strokeStyle: customization.primaryColor || '#dc2626',
            },
          }
        );

        replayerRef.current = replayer;
        const meta = replayer.getMetaData();
        const dur = Math.max(0, meta.totalTime || activeDetail.recording.durationMs || 0);
        setTotalTime(dur);

        // Escalar wrapper del iframe para que encaje nítidamente en el escenario
        const vw = Math.max(280, activeDetail.recording.viewportW || 390);
        const vh = Math.max(400, activeDetail.recording.viewportH || 780);
        const maxStageW = activeDetail.recording.device === 'mobile' ? 360 : 720;
        const maxStageH = 560;
        const scale = Math.min(1, maxStageW / vw, maxStageH / vh);

        const wrapper = mountEl.querySelector('.replayer-wrapper') as HTMLElement | null;
        if (wrapper) {
          wrapper.style.transformOrigin = 'top left';
          wrapper.style.transform = `scale(${scale})`;
          wrapper.style.position = 'absolute';
          wrapper.style.top = '0';
          wrapper.style.left = '0';
        }
        mountEl.style.width = `${Math.round(vw * scale)}px`;
        mountEl.style.height = `${Math.round(vh * scale)}px`;

        replayer.on('finish', () => {
          setIsPlaying(false);
          setCurrentTime(dur);
          if (onReplayFinishExportRef.current) {
            const finishCb = onReplayFinishExportRef.current;
            onReplayFinishExportRef.current = null;
            window.setTimeout(finishCb, 350);
          }
        });

        replayer.play(0);
        setIsPlaying(true);

        tickTimerRef.current = window.setInterval(() => {
          if (!replayerRef.current) return;
          const now = Math.max(0, replayerRef.current.getCurrentTime());
          setCurrentTime(Math.min(dur, now));
        }, 200);
      })
      .catch(() => {
        dispatchToast('Error al reproducir', 'No se pudo inicializar el reproductor de sesión.', 'error');
      });

    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeDetail]);

  // Actualizar velocidad / skipInactive en caliente
  useEffect(() => {
    try {
      replayerRef.current?.setConfig({ speed, skipInactive });
    } catch {
      // ignore
    }
  }, [speed, skipInactive]);

  const togglePlay = () => {
    const rep = replayerRef.current;
    if (!rep) return;
    if (isPlaying) {
      rep.pause();
      setIsPlaying(false);
    } else {
      const startFrom = currentTime >= totalTime - 150 ? 0 : currentTime;
      rep.play(startFrom);
      setIsPlaying(true);
    }
  };

  const handleRestart = () => {
    const rep = replayerRef.current;
    if (!rep) return;
    rep.play(0);
    setCurrentTime(0);
    setIsPlaying(true);
  };

  const handleSeek = (nextMs: number) => {
    const rep = replayerRef.current;
    if (!rep) return;
    setCurrentTime(nextMs);
    if (isPlaying) {
      rep.play(nextMs);
    } else {
      rep.pause(nextMs);
    }
  };

  const handleDownloadVideo = async () => {
    if (isExportingVideo) {
      replayerRef.current?.pause();
      setIsPlaying(false);
      stopVideoExport(false);
      return;
    }

    const rep = replayerRef.current;
    const mountEl = playerMountRef.current;
    if (!rep || !mountEl || !activeSessionId) return;

    if (!navigator.mediaDevices?.getDisplayMedia || typeof MediaRecorder === 'undefined') {
      dispatchToast(
        'Navegador no compatible',
        'Tu navegador no soporta la exportación directa a video. Usa Google Chrome o Microsoft Edge en escritorio.',
        'warning'
      );
      return;
    }

    const sessionShort = activeSessionId.slice(-8);

    try {
      rep.pause(0);
      setCurrentTime(0);
      setIsPlaying(false);
      mountEl.scrollIntoView({ block: 'center', behavior: 'instant' });

      const displayStream = await navigator.mediaDevices.getDisplayMedia({
        video: {
          displaySurface: 'browser',
          frameRate: { ideal: 30, max: 60 },
        },
        audio: false,
        preferCurrentTab: true,
        selfBrowserSurface: 'include',
        surfaceSwitching: 'exclude',
      } as DisplayMediaStreamOptions);

      const videoTrack = displayStream.getVideoTracks()[0];
      if (!videoTrack) {
        displayStream.getTracks().forEach((t) => t.stop());
        return;
      }

      // Recortar exactamente al contenedor del reproductor usando Region Capture (Chrome / Edge)
      const cropTargetApi = (window as unknown as {
        CropTarget?: { fromElement?: (el: Element) => Promise<unknown> };
      }).CropTarget;
      const croppableTrack = videoTrack as MediaStreamTrack & {
        cropTo?: (target: unknown) => Promise<void>;
      };

      if (cropTargetApi?.fromElement && typeof croppableTrack.cropTo === 'function') {
        try {
          const target = await cropTargetApi.fromElement(mountEl);
          await croppableTrack.cropTo(target);
        } catch {
          // Si el usuario eligió otra ventana o pantalla completa, continuamos grabando el stream sin recorte
        }
      }

      const mimeCandidates = [
        { mime: 'video/mp4;codecs=avc1.42E01E', ext: 'mp4' },
        { mime: 'video/mp4', ext: 'mp4' },
        { mime: 'video/webm;codecs=vp9', ext: 'webm' },
        { mime: 'video/webm;codecs=vp8', ext: 'webm' },
        { mime: 'video/webm', ext: 'webm' },
      ];
      const chosen =
        mimeCandidates.find((c) => MediaRecorder.isTypeSupported(c.mime)) || {
          mime: '',
          ext: 'webm',
        };

      const recorder = new MediaRecorder(
        displayStream,
        chosen.mime
          ? { mimeType: chosen.mime, videoBitsPerSecond: 4_000_000 }
          : undefined
      );

      const chunks: Blob[] = [];
      exportAbortedRef.current = false;
      exportStreamRef.current = displayStream;
      mediaRecorderRef.current = recorder;

      recorder.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) {
          chunks.push(ev.data);
        }
      };

      recorder.onstop = () => {
        const wasAborted = exportAbortedRef.current;
        if (exportStreamRef.current) {
          exportStreamRef.current.getTracks().forEach((t) => {
            try {
              t.stop();
            } catch {
              // ignore
            }
          });
          exportStreamRef.current = null;
        }
        mediaRecorderRef.current = null;
        onReplayFinishExportRef.current = null;
        setIsExportingVideo(false);

        if (wasAborted || chunks.length === 0) return;

        const blob = new Blob(chunks, { type: chosen.mime || 'video/webm' });
        if (blob.size === 0) return;

        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `sesion-${sessionShort}.${chosen.ext}`;
        document.body.appendChild(a);
        a.click();
        a.remove();
        window.setTimeout(() => URL.revokeObjectURL(url), 5000);

        dispatchToast(
          'Video descargado',
          `Se guardó sesion-${sessionShort}.${chosen.ext} correctamente.`,
          'success'
        );
      };

      videoTrack.onended = () => {
        replayerRef.current?.pause();
        setIsPlaying(false);
        stopVideoExport(false);
      };

      onReplayFinishExportRef.current = () => {
        stopVideoExport(false);
      };

      setIsExportingVideo(true);
      recorder.start(250);
      rep.play(0);
      setIsPlaying(true);

      dispatchToast(
        'Grabando video...',
        `Reproduciendo sesión #${sessionShort} a ${speed}x. El archivo se descargará automáticamente al terminar.`,
        'info'
      );
    } catch (err) {
      stopVideoExport(true);
      const errName = err instanceof DOMException ? err.name : '';
      if (errName !== 'NotAllowedError' && errName !== 'AbortError') {
        dispatchToast(
          'No se pudo exportar el video',
          'Verifica los permisos de captura de pantalla del navegador e inténtalo de nuevo.',
          'error'
        );
      }
    }
  };

  const handleDeleteRecording = (rec: SessionRecordingMeta) => {
    openNoticeModal({
      title: 'Eliminar grabación de sesión',
      message: `¿Seguro que deseas eliminar la grabación de la sesión ${rec.sessionId.slice(-8)} (${formatDuration(rec.durationMs)})? Esta acción no se puede deshacer.`,
      tone: 'danger',
      confirmLabel: 'Eliminar',
      cancelLabel: 'Cancelar',
      onConfirm: async () => {
        const ok = await deleteWebviewRecording(rec.sessionId);
        if (ok) {
          if (activeSessionId === rec.sessionId) {
            destroyReplayer();
            setActiveSessionId(null);
            setActiveDetail(null);
          }
          setRecordings((prev) => prev.filter((x) => x.sessionId !== rec.sessionId));
          dispatchToast('Grabación eliminada', 'La sesión se eliminó correctamente.', 'success');
        } else {
          dispatchToast('Error', 'No se pudo eliminar la grabación.', 'error');
        }
      },
    });
  };

  return (
    <div className="space-y-4">
      {/* Filter & Privacy Bar */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 p-4 rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900">
        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex items-center p-1 rounded-xl bg-zinc-100 dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700">
            {([
              { id: 'all', label: 'Todos' },
              { id: 'mobile', label: 'Móvil' },
              { id: 'desktop', label: 'Escritorio' },
            ] as const).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setDeviceFilter(opt.id)}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-all whitespace-nowrap ${
                  deviceFilter === opt.id
                    ? 'bg-white dark:bg-zinc-900 text-zinc-900 dark:text-white shadow-sm'
                    : 'text-zinc-600 dark:text-zinc-300'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          <div className="inline-flex items-center p-1 rounded-xl bg-zinc-100 dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700">
            {([
              { id: 'all', label: 'Todas las sesiones' },
              { id: 'cart', label: 'Con carrito' },
              { id: 'order', label: 'Con pedido' },
            ] as const).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setOutcomeFilter(opt.id)}
                style={outcomeFilter === opt.id ? { backgroundColor: customization.primaryColor } : undefined}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-all whitespace-nowrap ${
                  outcomeFilter === opt.id
                    ? 'text-white shadow-sm'
                    : 'text-zinc-600 dark:text-zinc-300'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>

        <div className="flex items-center gap-2">
          <span className="inline-flex items-center gap-1.5 text-[11px] text-emerald-700 dark:text-emerald-400 bg-emerald-500/10 px-2.5 py-1 rounded-full font-medium">
            <ShieldCheck className="w-3.5 h-3.5" />
            Teléfonos, correos y claves se ocultan automáticamente
          </span>
          <button
            type="button"
            onClick={() => void loadList()}
            disabled={loadingList}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-800 text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-700 transition-colors"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loadingList ? 'animate-spin' : ''}`} />
            Actualizar
          </button>
        </div>
      </div>

      {/* Main Split: Sessions List + Replay Stage */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-4 items-start">
        {/* Session List */}
        <div className="xl:col-span-5 rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 overflow-hidden">
          <div className="px-4 py-3 border-b border-zinc-100 dark:border-zinc-800 flex items-center justify-between">
            <h4 className="text-sm font-bold text-zinc-900 dark:text-zinc-100 flex items-center gap-2">
              <Video className="w-4 h-4" style={{ color: customization.primaryColor }} />
              Sesiones grabadas ({filteredRecordings.length})
            </h4>
          </div>

          <div className="divide-y divide-zinc-100 dark:divide-zinc-800 max-h-[640px] overflow-y-auto">
            {loadingList ? (
              <div className="p-8 flex items-center justify-center gap-2 text-xs text-zinc-500">
                <Loader2 className="w-4 h-4 animate-spin" />
                Cargando sesiones...
              </div>
            ) : filteredRecordings.length === 0 ? (
              <div className="p-6 text-center space-y-2">
                <Video className="w-8 h-8 text-zinc-300 dark:text-zinc-700 mx-auto" />
                <p className="text-xs font-semibold text-zinc-700 dark:text-zinc-300">
                  Aún no hay grabaciones en este período
                </p>
                <p className="text-[11px] text-zinc-500 dark:text-zinc-400">
                  Cada vez que un cliente abra <code>/carta</code> y navegue por el menú, su interacción se grabará automáticamente aquí.
                </p>
              </div>
            ) : (
              filteredRecordings.map((rec) => {
                const selected = activeSessionId === rec.sessionId;
                return (
                  <div
                    key={rec.sessionId}
                    onClick={() => void handleOpenRecording(rec.sessionId)}
                    className={`p-3.5 cursor-pointer transition-colors ${
                      selected
                        ? 'bg-red-50/70 dark:bg-red-950/20'
                        : 'hover:bg-zinc-50 dark:hover:bg-zinc-800/50'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex items-center gap-2.5 min-w-0">
                        <div
                          className="w-8 h-8 rounded-xl flex items-center justify-center shrink-0"
                          style={{
                            backgroundColor: selected ? customization.primaryColor : undefined,
                            color: selected ? '#fff' : undefined,
                          }}
                        >
                          {rec.device === 'desktop' ? (
                            <Monitor className={`w-4 h-4 ${selected ? '' : 'text-zinc-500'}`} />
                          ) : (
                            <Smartphone className={`w-4 h-4 ${selected ? '' : 'text-zinc-500'}`} />
                          )}
                        </div>
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <span className="text-xs font-bold text-zinc-900 dark:text-zinc-100">
                              {formatShortDate(rec.startedAt)}
                            </span>
                            <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded bg-zinc-100 dark:bg-zinc-800 text-zinc-600 dark:text-zinc-300">
                              {SOURCE_LABELS[rec.source] || rec.source}
                            </span>
                            {rec.branchId && (
                              <span className="text-[10px] text-zinc-500 truncate max-w-[110px]">
                                {branchNameById.get(rec.branchId) || rec.branchId}
                              </span>
                            )}
                          </div>
                          <div className="flex items-center gap-3 mt-1 text-[11px] text-zinc-500 dark:text-zinc-400">
                            <span className="inline-flex items-center gap-1">
                              <Clock className="w-3 h-3" />
                              {formatDuration(rec.durationMs)}
                            </span>
                            <span className="inline-flex items-center gap-1">
                              <MousePointerClick className="w-3 h-3" />
                              {rec.clicksCount} clics
                            </span>
                            <span className="inline-flex items-center gap-1">
                              <ArrowDownToLine className="w-3 h-3" />
                              {rec.maxScrollPct}%
                            </span>
                          </div>
                        </div>
                      </div>

                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          handleDeleteRecording(rec);
                        }}
                        className="p-1.5 rounded-lg text-zinc-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40 transition-colors shrink-0"
                        title="Eliminar grabación"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>

                    {(rec.addedToCart || rec.completedOrder) && (
                      <div className="flex items-center gap-1.5 mt-2">
                        {rec.addedToCart && (
                          <span className="inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-full bg-amber-500/15 text-amber-700 dark:text-amber-400">
                            <ShoppingBag className="w-3 h-3" />
                            Agregó al carrito
                          </span>
                        )}
                        {rec.completedOrder && (
                          <span className="inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-700 dark:text-emerald-400">
                            <CheckCircle2 className="w-3 h-3" />
                            Completó pedido
                          </span>
                        )}
                      </div>
                    )}
                  </div>
                );
              })
            )}
          </div>
        </div>

        {/* Replay Stage */}
        <div className="xl:col-span-7 rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 overflow-hidden flex flex-col">
          {!activeSessionId ? (
            <div className="p-12 text-center space-y-3">
              <div className="w-12 h-12 rounded-2xl bg-zinc-100 dark:bg-zinc-800 flex items-center justify-center mx-auto">
                <Play className="w-5 h-5 text-zinc-500" />
              </div>
              <h4 className="text-sm font-bold text-zinc-900 dark:text-zinc-100">
                Selecciona una sesión para ver la grabación
              </h4>
              <p className="text-xs text-zinc-500 dark:text-zinc-400 max-w-md mx-auto">
                Podrás ver exactamente dónde hizo scroll el cliente, qué productos abrió, dónde dudó y qué botones tocó dentro de tu Carta WebView.
              </p>
            </div>
          ) : loadingReplay ? (
            <div className="p-16 flex flex-col items-center justify-center gap-2 text-xs text-zinc-500">
              <Loader2 className="w-6 h-6 animate-spin" style={{ color: customization.primaryColor }} />
              <span>Reconstruyendo sesión grabada...</span>
            </div>
          ) : (
            <>
              {/* Player Header */}
              <div className="px-4 py-3 border-b border-zinc-100 dark:border-zinc-800 flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <span className="text-xs font-bold text-zinc-900 dark:text-zinc-100">
                      Sesión #{activeSessionId.slice(-8)}
                    </span>
                    {activeDetail?.recording && (
                      <span className="text-[11px] text-zinc-500">
                        {activeDetail.recording.viewportW}×{activeDetail.recording.viewportH} ·{' '}
                        {activeDetail.recording.device === 'desktop' ? 'Escritorio' : 'Móvil'}
                      </span>
                    )}
                  </div>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  {activeDetail && activeDetail.events && activeDetail.events.length >= 2 && (
                    <button
                      type="button"
                      onClick={() => void handleDownloadVideo()}
                      className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold transition-colors whitespace-nowrap ${
                        isExportingVideo
                          ? 'bg-rose-600 text-white hover:bg-rose-700 shadow-sm'
                          : 'border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-800 text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-700'
                      }`}
                      title={
                        isExportingVideo
                          ? 'Detener grabación y descargar ahora'
                          : 'Exportar y descargar esta sesión como archivo de video'
                      }
                    >
                      {isExportingVideo ? (
                        <>
                          <span className="w-2 h-2 rounded-full bg-white animate-pulse" />
                          <Square className="w-3 h-3 fill-current" />
                          Detener y guardar
                        </>
                      ) : (
                        <>
                          <Download className="w-3.5 h-3.5" />
                          Descargar video
                        </>
                      )}
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      destroyReplayer();
                      setActiveSessionId(null);
                      setActiveDetail(null);
                    }}
                    className="p-1.5 rounded-lg text-zinc-400 hover:text-zinc-700 dark:hover:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-800"
                    title="Cerrar reproductor"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              </div>

              {isExportingVideo && (
                <div className="px-4 py-2 bg-rose-50 dark:bg-rose-950/30 border-b border-rose-200/70 dark:border-rose-900/50 flex items-center justify-between gap-2 text-[11px] text-rose-700 dark:text-rose-300">
                  <span className="inline-flex items-center gap-2 font-medium">
                    <span className="w-2 h-2 rounded-full bg-rose-600 animate-pulse shrink-0" />
                    Grabando video de la sesión ({formatDuration(currentTime)} / {formatDuration(totalTime)}). Mantén esta pestaña visible hasta que termine.
                  </span>
                </div>
              )}

              {/* Video-like DOM Stage */}
              <div className="p-5 bg-zinc-100 dark:bg-zinc-950 flex items-center justify-center min-h-[420px]">
                <div className="relative rounded-[24px] border-4 border-zinc-800 dark:border-zinc-700 bg-white shadow-2xl overflow-hidden">
                  <div ref={playerMountRef} className="relative overflow-hidden bg-white" />
                </div>
              </div>

              {/* Player Controls */}
              <div className="p-4 border-t border-zinc-100 dark:border-zinc-800 space-y-3 bg-white dark:bg-zinc-900">
                <div className="flex items-center gap-3">
                  <span className="text-[11px] font-mono text-zinc-500 w-10">
                    {formatDuration(currentTime)}
                  </span>
                  <input
                    type="range"
                    min={0}
                    max={Math.max(1, totalTime)}
                    value={Math.min(currentTime, totalTime)}
                    onChange={(e) => handleSeek(Number(e.target.value))}
                    className="flex-1 accent-red-600 cursor-pointer"
                  />
                  <span className="text-[11px] font-mono text-zinc-500 w-10 text-right">
                    {formatDuration(totalTime)}
                  </span>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={togglePlay}
                      style={{ backgroundColor: customization.primaryColor }}
                      className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl text-xs font-bold text-white shadow-sm hover:opacity-95 transition-opacity whitespace-nowrap"
                    >
                      {isPlaying ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
                      {isPlaying ? 'Pausar' : 'Reproducir'}
                    </button>
                    <button
                      type="button"
                      onClick={handleRestart}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl text-xs font-semibold border border-zinc-200 dark:border-zinc-700 text-zinc-700 dark:text-zinc-200 hover:bg-zinc-50 dark:hover:bg-zinc-800 whitespace-nowrap"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                      Reiniciar
                    </button>
                  </div>

                  <div className="flex items-center gap-2">
                    <div className="inline-flex items-center p-0.5 rounded-lg bg-zinc-100 dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700">
                      {[1, 2, 4, 8].map((s) => (
                        <button
                          key={s}
                          type="button"
                          onClick={() => setSpeed(s)}
                          className={`px-2 py-1 rounded-md text-[11px] font-bold transition-colors ${
                            speed === s
                              ? 'bg-white dark:bg-zinc-900 text-zinc-900 dark:text-white shadow-sm'
                              : 'text-zinc-500 hover:text-zinc-800 dark:hover:text-zinc-200'
                          }`}
                        >
                          {s}x
                        </button>
                      ))}
                    </div>

                    <button
                      type="button"
                      onClick={() => setSkipInactive((v) => !v)}
                      className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl text-[11px] font-semibold border transition-colors whitespace-nowrap ${
                        skipInactive
                          ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-400'
                          : 'border-zinc-200 dark:border-zinc-700 text-zinc-600 dark:text-zinc-400'
                      }`}
                      title="Omitir pausas donde el cliente no movió la pantalla"
                    >
                      <FastForward className="w-3.5 h-3.5" />
                      Saltar pausas
                    </button>
                  </div>
                </div>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
};
