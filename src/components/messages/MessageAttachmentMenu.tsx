import React, { useEffect, useRef, useState } from 'react';
import {
  Camera,
  FileText,
  Film,
  Image as ImageIcon,
  LocateFixed,
  MapPin,
  RotateCcw,
  Search,
  Send,
  X,
  Zap,
} from 'lucide-react';
import { InboxQuickReply } from '../../types/whatsapp';
import { MediaLocationData } from './MessageMediaCards';

/* ============================================================================
 * 1. MENÚ DESPLEGABLE MODERNO DE ARCHIVOS
 * ============================================================================ */
export type AttachmentAction =
  | 'image'
  | 'video'
  | 'document'
  | 'location'
  | 'camera'
  | 'quick_reply';

interface MessageAttachmentMenuProps {
  onSelect: (action: AttachmentAction) => void;
  onClose: () => void;
}

const MENU_ITEMS: Array<{
  id: AttachmentAction;
  label: string;
  desc: string;
  icon: React.ComponentType<{ className?: string }>;
  color: string;
  bg: string;
}> = [
  {
    id: 'image',
    label: 'Enviar imágenes',
    desc: 'JPG, PNG, WebP',
    icon: ImageIcon,
    color: '#10B981',
    bg: 'rgba(16, 185, 129, 0.14)',
  },
  {
    id: 'video',
    label: 'Enviar video',
    desc: 'MP4, WebM, MOV',
    icon: Film,
    color: '#8B5CF6',
    bg: 'rgba(139, 92, 246, 0.14)',
  },
  {
    id: 'document',
    label: 'Enviar documentos',
    desc: 'PDF, Word, Excel, ZIP',
    icon: FileText,
    color: '#3B82F6',
    bg: 'rgba(59, 130, 246, 0.14)',
  },
  {
    id: 'location',
    label: 'Enviar ubicación',
    desc: 'Card moderno con mapa',
    icon: MapPin,
    color: '#F43F5E',
    bg: 'rgba(244, 63, 94, 0.14)',
  },
  {
    id: 'camera',
    label: 'Tomar foto con la cámara',
    desc: 'Captura directa',
    icon: Camera,
    color: '#F59E0B',
    bg: 'rgba(245, 158, 11, 0.14)',
  },
  {
    id: 'quick_reply',
    label: 'Respuesta rápida',
    desc: 'Atajos guardados',
    icon: Zap,
    color: '#6366F1',
    bg: 'rgba(99, 102, 241, 0.14)',
  },
];

export const MessageAttachmentMenu: React.FC<MessageAttachmentMenuProps> = ({
  onSelect,
  onClose,
}) => {
  const ref = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    const onOutside = (e: MouseEvent | TouchEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) {
        onClose();
      }
    };
    window.addEventListener('keydown', onKey);
    window.addEventListener('mousedown', onOutside, true);
    window.addEventListener('touchstart', onOutside, true);
    return () => {
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('mousedown', onOutside, true);
      window.removeEventListener('touchstart', onOutside, true);
    };
  }, [onClose]);

  return (
    <div
      ref={ref}
      className="absolute bottom-full left-2 sm:left-10 mb-2 z-40 w-64 rounded-2xl bg-white/95 dark:bg-zinc-900/95 backdrop-blur-xl border border-zinc-200/85 dark:border-zinc-700/80 shadow-2xl shadow-black/20 p-1.5 animate-in fade-in slide-in-from-bottom-2 duration-150"
    >
      <div className="px-2.5 py-1.5 text-[10px] font-bold uppercase tracking-wider text-zinc-400">
        Adjuntar al chat
      </div>
      <div className="space-y-0.5">
        {MENU_ITEMS.map((item) => {
          const Icon = item.icon;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                onSelect(item.id);
                onClose();
              }}
              className="w-full flex items-center gap-3 px-2.5 py-2 rounded-xl text-left hover:bg-zinc-100 dark:hover:bg-zinc-800/80 transition-colors active:scale-[0.98]"
            >
              <span
                className="w-8 h-8 rounded-xl flex items-center justify-center shrink-0"
                style={{ backgroundColor: item.bg, color: item.color }}
              >
                <Icon className="w-4 h-4" />
              </span>
              <div className="min-w-0">
                <p className="text-xs font-semibold text-zinc-900 dark:text-white leading-tight">
                  {item.label}
                </p>
                <p className="text-[10px] text-zinc-400 truncate mt-0.5">{item.desc}</p>
              </div>
            </button>
          );
        })}
      </div>
    </div>
  );
};

/* ============================================================================
 * 2. POPOVER DE RESPUESTAS RÁPIDAS
 * ============================================================================ */
interface MessageQuickRepliesPopoverProps {
  items: InboxQuickReply[];
  onSelect: (body: string) => void;
  onClose: () => void;
}

export const MessageQuickRepliesPopover: React.FC<MessageQuickRepliesPopoverProps> = ({
  items,
  onSelect,
  onClose,
}) => {
  const ref = useRef<HTMLDivElement | null>(null);
  const [query, setQuery] = useState('');

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    const onOutside = (e: MouseEvent | TouchEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) {
        onClose();
      }
    };
    window.addEventListener('keydown', onKey);
    window.addEventListener('mousedown', onOutside, true);
    window.addEventListener('touchstart', onOutside, true);
    return () => {
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('mousedown', onOutside, true);
      window.removeEventListener('touchstart', onOutside, true);
    };
  }, [onClose]);

  const filtered = items.filter((item) => {
    const q = query.trim().toLowerCase();
    if (!q) return true;
    return (
      item.shortcut.toLowerCase().includes(q) ||
      item.title.toLowerCase().includes(q) ||
      item.body.toLowerCase().includes(q)
    );
  });

  return (
    <div
      ref={ref}
      className="absolute bottom-full left-2 sm:left-10 mb-2 z-40 w-80 max-w-[calc(100vw-2rem)] rounded-2xl bg-white/95 dark:bg-zinc-900/95 backdrop-blur-xl border border-zinc-200/85 dark:border-zinc-700/80 shadow-2xl shadow-black/20 overflow-hidden animate-in fade-in slide-in-from-bottom-2 duration-150"
    >
      <div className="px-3 py-2.5 border-b border-zinc-200/80 dark:border-zinc-800 flex items-center justify-between gap-2">
        <span className="text-xs font-bold text-zinc-900 dark:text-white flex items-center gap-1.5">
          <Zap className="w-3.5 h-3.5 text-indigo-500" />
          Respuestas rápidas
        </span>
        <button
          type="button"
          onClick={onClose}
          className="p-1 rounded-lg text-zinc-400 hover:text-zinc-700 dark:hover:text-zinc-200"
          aria-label="Cerrar respuestas rápidas"
        >
          <X className="w-3.5 h-3.5" />
        </button>
      </div>

      <div className="p-2 border-b border-zinc-100 dark:border-zinc-800/80">
        <div className="relative">
          <Search className="w-3.5 h-3.5 text-zinc-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Buscar atajo o texto..."
            className="w-full pl-8 pr-3 py-1.5 rounded-xl bg-zinc-100 dark:bg-zinc-800 text-xs text-zinc-900 dark:text-white placeholder:text-zinc-400 focus:outline-none"
          />
        </div>
      </div>

      <div className="max-h-64 overflow-y-auto p-1.5 space-y-1">
        {filtered.length === 0 ? (
          <p className="p-4 text-center text-xs text-zinc-400">
            Sin respuestas rápidas coincidentes.
          </p>
        ) : (
          filtered.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                onSelect(item.body);
                onClose();
              }}
              className="w-full text-left p-2.5 rounded-xl hover:bg-zinc-100 dark:hover:bg-zinc-800/80 transition-colors"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-zinc-900 dark:text-white truncate">
                  {item.title}
                </span>
                <span className="px-1.5 py-0.5 rounded-md bg-indigo-500/12 text-indigo-600 dark:text-indigo-400 text-[10px] font-mono font-semibold shrink-0">
                  {item.shortcut}
                </span>
              </div>
              <p className="text-[11px] text-zinc-500 dark:text-zinc-400 line-clamp-2 mt-1 leading-snug">
                {item.body}
              </p>
            </button>
          ))
        )}
      </div>
    </div>
  );
};

/* ============================================================================
 * 3. MODAL ENVIAR UBICACIÓN
 * ============================================================================ */
interface MessageLocationModalProps {
  primaryColor: string;
  onSend: (location: MediaLocationData) => void;
  onClose: () => void;
}

export const MessageLocationModal: React.FC<MessageLocationModalProps> = ({
  primaryColor,
  onSend,
  onClose,
}) => {
  const [name, setName] = useState('Local Principal — Miraflores');
  const [address, setAddress] = useState('Av. José Larco 450, Miraflores, Lima');
  const [lat, setLat] = useState('-12.1219');
  const [lng, setLng] = useState('-77.0295');
  const [locating, setLocating] = useState(false);

  const handleUseGps = () => {
    if (!navigator.geolocation) return;
    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setLat(pos.coords.latitude.toFixed(6));
        setLng(pos.coords.longitude.toFixed(6));
        setName('Mi ubicación actual');
        setLocating(false);
      },
      () => {
        setLocating(false);
      },
      { enableHighAccuracy: true, timeout: 8000 }
    );
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const parsedLat = Number(lat);
    const parsedLng = Number(lng);
    if (!Number.isFinite(parsedLat) || !Number.isFinite(parsedLng)) return;
    onSend({
      latitude: parsedLat,
      longitude: parsedLng,
      name: name.trim() || 'Ubicación compartida',
      address: address.trim() || undefined,
    });
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-lg rounded-2xl bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-5 py-4 border-b border-zinc-200 dark:border-zinc-800 flex items-center justify-between">
          <h3 className="text-sm font-bold text-zinc-950 dark:text-white flex items-center gap-2">
            <MapPin className="w-4 h-4 text-rose-500" />
            Enviar ubicación
          </h3>
          <button
            type="button"
            onClick={onClose}
            className="p-1 rounded-lg text-zinc-400 hover:text-zinc-700 dark:hover:text-zinc-200"
            aria-label="Cerrar modal"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-4">
          <button
            type="button"
            onClick={handleUseGps}
            disabled={locating}
            className="w-full py-2.5 px-3 rounded-xl bg-rose-500/10 text-rose-600 dark:text-rose-400 hover:bg-rose-500/15 border border-rose-500/20 text-xs font-semibold flex items-center justify-center gap-2 transition-colors whitespace-nowrap"
          >
            <LocateFixed className={`w-4 h-4 ${locating ? 'animate-spin' : ''}`} />
            <span>{locating ? 'Obteniendo GPS...' : 'Usar mi ubicación actual (GPS)'}</span>
          </button>

          <div>
            <label className="block text-xs font-semibold text-zinc-700 dark:text-zinc-300 mb-1">
              Nombre del lugar
            </label>
            <input
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="w-full px-3.5 py-2 rounded-xl bg-zinc-100/90 dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 text-xs text-zinc-900 dark:text-white focus:outline-none"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-zinc-700 dark:text-zinc-300 mb-1">
              Dirección / Referencia
            </label>
            <input
              type="text"
              value={address}
              onChange={(e) => setAddress(e.target.value)}
              className="w-full px-3.5 py-2 rounded-xl bg-zinc-100/90 dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 text-xs text-zinc-900 dark:text-white focus:outline-none"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-zinc-700 dark:text-zinc-300 mb-1">
                Latitud
              </label>
              <input
                type="text"
                value={lat}
                onChange={(e) => setLat(e.target.value)}
                className="w-full px-3 py-2 rounded-xl bg-zinc-100/90 dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 text-xs font-mono text-zinc-900 dark:text-white focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-zinc-700 dark:text-zinc-300 mb-1">
                Longitud
              </label>
              <input
                type="text"
                value={lng}
                onChange={(e) => setLng(e.target.value)}
                className="w-full px-3 py-2 rounded-xl bg-zinc-100/90 dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 text-xs font-mono text-zinc-900 dark:text-white focus:outline-none"
              />
            </div>
          </div>

          <div className="flex items-center justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-xl text-xs font-semibold bg-zinc-100 dark:bg-zinc-800 text-zinc-700 dark:text-zinc-200 hover:bg-zinc-200 dark:hover:bg-zinc-700 whitespace-nowrap shrink-0"
            >
              Cancelar
            </button>
            <button
              type="submit"
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-semibold text-white shadow-sm hover:opacity-95 whitespace-nowrap shrink-0"
              style={{ backgroundColor: primaryColor }}
            >
              <Send className="w-3.5 h-3.5" />
              <span>Enviar Ubicación</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

/* ============================================================================
 * 4. MODAL TOMAR FOTO CON LA CÁMARA
 * ============================================================================ */
interface MessageCameraModalProps {
  primaryColor: string;
  onCapture: (dataUrl: string, caption?: string) => void;
  onClose: () => void;
}

export const MessageCameraModal: React.FC<MessageCameraModalProps> = ({
  primaryColor,
  onCapture,
  onClose,
}) => {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const fallbackInputRef = useRef<HTMLInputElement | null>(null);

  const [capturedUrl, setCapturedUrl] = useState<string | null>(null);
  const [caption, setCaption] = useState('');
  const [cameraError, setCameraError] = useState<string | null>(null);

  const stopStream = () => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
  };

  useEffect(() => {
    let active = true;
    const startCamera = async () => {
      if (!navigator.mediaDevices?.getUserMedia) {
        setCameraError('Tu navegador no permite acceso directo a la cámara.');
        return;
      }
      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: 'environment' },
          audio: false,
        });
        if (!active) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        streamRef.current = stream;
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
        }
      } catch {
        if (active) {
          setCameraError('No se pudo acceder a la cámara. Puedes subir una foto directamente.');
        }
      }
    };
    void startCamera();
    return () => {
      active = false;
      stopStream();
    };
  }, []);

  const handleTakeSnapshot = () => {
    const video = videoRef.current;
    if (!video || !video.videoWidth) return;
    const canvas = document.createElement('canvas');
    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
    const dataUrl = canvas.toDataURL('image/jpeg', 0.88);
    setCapturedUrl(dataUrl);
    stopStream();
  };

  const handleFallbackFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setCapturedUrl(reader.result);
        stopStream();
      }
    };
    reader.readAsDataURL(file);
  };

  const handleSend = () => {
    if (!capturedUrl) return;
    onCapture(capturedUrl, caption.trim() || undefined);
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-lg rounded-2xl bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-5 py-4 border-b border-zinc-200 dark:border-zinc-800 flex items-center justify-between">
          <h3 className="text-sm font-bold text-zinc-950 dark:text-white flex items-center gap-2">
            <Camera className="w-4 h-4 text-amber-500" />
            Tomar foto con la cámara
          </h3>
          <button
            type="button"
            onClick={onClose}
            className="p-1 rounded-lg text-zinc-400 hover:text-zinc-700 dark:hover:text-zinc-200"
            aria-label="Cerrar cámara"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-4 space-y-3">
          <div className="relative aspect-video rounded-xl overflow-hidden bg-zinc-950 flex items-center justify-center">
            {capturedUrl ? (
              <img
                src={capturedUrl}
                alt="Foto capturada"
                className="w-full h-full object-cover"
              />
            ) : cameraError ? (
              <div className="p-6 text-center space-y-3">
                <p className="text-xs text-zinc-300">{cameraError}</p>
                <button
                  type="button"
                  onClick={() => fallbackInputRef.current?.click()}
                  className="px-4 py-2 rounded-xl text-xs font-semibold text-white whitespace-nowrap shrink-0"
                  style={{ backgroundColor: primaryColor }}
                >
                  Seleccionar / Capturar Foto
                </button>
              </div>
            ) : (
              <video
                ref={videoRef}
                autoPlay
                playsInline
                muted
                className="w-full h-full object-cover"
              />
            )}
          </div>

          <input
            ref={fallbackInputRef}
            type="file"
            accept="image/*"
            capture="environment"
            className="hidden"
            onChange={handleFallbackFile}
          />

          {capturedUrl && (
            <input
              type="text"
              value={caption}
              onChange={(e) => setCaption(e.target.value)}
              placeholder="Agregar comentario (opcional)..."
              className="w-full px-3.5 py-2 rounded-xl bg-zinc-100/90 dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 text-xs text-zinc-900 dark:text-white focus:outline-none"
            />
          )}

          <div className="flex items-center justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-xl text-xs font-semibold bg-zinc-100 dark:bg-zinc-800 text-zinc-700 dark:text-zinc-200 hover:bg-zinc-200 dark:hover:bg-zinc-700 whitespace-nowrap shrink-0"
            >
              Cancelar
            </button>

            {capturedUrl ? (
              <>
                <button
                  type="button"
                  onClick={() => setCapturedUrl(null)}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-semibold bg-zinc-100 dark:bg-zinc-800 text-zinc-700 dark:text-zinc-200 hover:bg-zinc-200 dark:hover:bg-zinc-700 whitespace-nowrap shrink-0"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>Repetir</span>
                </button>
                <button
                  type="button"
                  onClick={handleSend}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-semibold text-white shadow-sm hover:opacity-95 whitespace-nowrap shrink-0"
                  style={{ backgroundColor: primaryColor }}
                >
                  <Send className="w-3.5 h-3.5" />
                  <span>Enviar Foto</span>
                </button>
              </>
            ) : (
              !cameraError && (
                <button
                  type="button"
                  onClick={handleTakeSnapshot}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-semibold text-white shadow-sm hover:opacity-95 whitespace-nowrap shrink-0"
                  style={{ backgroundColor: primaryColor }}
                >
                  <Camera className="w-3.5 h-3.5" />
                  <span>Capturar Foto</span>
                </button>
              )
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
