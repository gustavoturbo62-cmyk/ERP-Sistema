import React, { useRef, useState } from 'react';
import {
  ArrowUp,
  Square,
  Paperclip,
  Mic,
  MicOff,
  X,
  Building2,
  Globe2,
  Terminal,
} from 'lucide-react';
import {
  COPILOT_SLASH_COMMANDS,
  CopilotAttachment,
} from '../../types/copilot';

interface CopilotComposerProps {
  value: string;
  onChange: (value: string) => void;
  onSend: () => void;
  onStop: () => void;
  isStreaming: boolean;
  branchScope: string;
  activeBranchLabel: string;
  onChangeBranchScope: (scope: string) => void;
  attachments: CopilotAttachment[];
  onAddAttachment: (file: File) => void;
  onRemoveAttachment: (id: string) => void;
  onVoiceTranscript: (text: string) => void;
  onNotify: (msg: string, type?: 'info' | 'warning' | 'error') => void;
}

export const CopilotComposer: React.FC<CopilotComposerProps> = ({
  value,
  onChange,
  onSend,
  onStop,
  isStreaming,
  branchScope,
  activeBranchLabel,
  onChangeBranchScope,
  attachments,
  onAddAttachment,
  onRemoveAttachment,
  onVoiceTranscript,
  onNotify,
}) => {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const [isListening, setIsListening] = useState(false);
  const recognitionRef = useRef<any>(null);

  const showSlashMenu = value.startsWith('/') && !value.includes(' ');
  const filteredCommands = showSlashMenu
    ? COPILOT_SLASH_COMMANDS.filter((c) =>
        c.command.toLowerCase().startsWith(value.toLowerCase())
      )
    : [];

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      if (!isStreaming && (value.trim() || attachments.length > 0)) {
        onSend();
      }
    }
  };

  const handleTextareaChange = (e: React.ChangeEvent<HTMLTextAreaElement>) => {
    onChange(e.target.value);
    const el = e.target;
    el.style.height = 'auto';
    el.style.height = `${Math.min(160, el.scrollHeight)}px`;
  };

  const toggleVoice = () => {
    const SpeechRec =
      (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    if (!SpeechRec) {
      onNotify('Tu navegador no soporta dictado por voz.', 'warning');
      return;
    }
    if (isListening && recognitionRef.current) {
      recognitionRef.current.stop();
      setIsListening(false);
      return;
    }
    try {
      const rec = new SpeechRec();
      rec.lang = 'es-PE';
      rec.interimResults = false;
      rec.maxAlternatives = 1;
      rec.onresult = (event: any) => {
        const transcript = event?.results?.[0]?.[0]?.transcript || '';
        if (transcript) {
          onVoiceTranscript(transcript);
        }
      };
      rec.onerror = () => {
        setIsListening(false);
        onNotify('No se pudo capturar audio del micrófono.', 'warning');
      };
      rec.onend = () => setIsListening(false);
      recognitionRef.current = rec;
      rec.start();
      setIsListening(true);
    } catch {
      setIsListening(false);
      onNotify('Activa los permisos de micrófono para usar dictado.', 'warning');
    }
  };

  const canSend = !isStreaming && (value.trim().length > 0 || attachments.length > 0);

  return (
    <div className="w-full max-w-3xl mx-auto px-3 sm:px-4 pb-3 pt-1 relative">
      {/* Slash Command Autocomplete */}
      {filteredCommands.length > 0 && (
        <div className="mb-2 rounded-2xl border border-erp-border bg-erp-elevated shadow-lg overflow-hidden">
          <div className="px-3 py-1.5 text-[10px] font-semibold uppercase tracking-wider text-erp-muted border-b border-erp-border flex items-center gap-1.5">
            <Terminal className="w-3 h-3" />
            Comandos rápidos
          </div>
          <div className="max-h-56 overflow-y-auto divide-y divide-erp-border/50">
            {filteredCommands.map((cmd) => (
              <button
                key={cmd.command}
                type="button"
                onClick={() => {
                  onChange(cmd.template);
                  textareaRef.current?.focus();
                }}
                className="w-full text-left px-3 py-2.5 hover:bg-erp-subcard transition-colors flex items-center justify-between gap-3"
              >
                <div className="min-w-0">
                  <div className="text-xs font-semibold text-erp-text">
                    <span className="text-brand-500 font-mono mr-2">{cmd.command}</span>
                    {cmd.label}
                  </div>
                  <div className="text-[11px] text-erp-muted truncate">
                    {cmd.description}
                  </div>
                </div>
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Composer Box */}
      <div className="rounded-3xl border border-erp-border-strong bg-erp-card shadow-sm focus-within:border-brand-500 focus-within:ring-2 focus-within:ring-brand-500/15 transition-all">
        {/* Attachments preview */}
        {attachments.length > 0 && (
          <div className="flex flex-wrap gap-2 px-4 pt-3">
            {attachments.map((att) => (
              <div
                key={att.id}
                className="relative group rounded-xl border border-erp-border bg-erp-subcard p-1 flex items-center gap-2 pr-2"
              >
                {att.mimeType.startsWith('image/') ? (
                  <img
                    src={att.previewUrl}
                    alt={att.name}
                    className="w-10 h-10 rounded-lg object-cover"
                  />
                ) : (
                  <div className="w-10 h-10 rounded-lg bg-brand-500/10 text-brand-500 flex items-center justify-center text-[10px] font-bold">
                    FILE
                  </div>
                )}
                <span className="text-xs text-erp-text max-w-[140px] truncate">{att.name}</span>
                <button
                  type="button"
                  onClick={() => onRemoveAttachment(att.id)}
                  className="p-0.5 rounded-full bg-erp-elevated border border-erp-border text-erp-muted hover:text-rose-500"
                  aria-label="Quitar adjunto"
                >
                  <X className="w-3 h-3" />
                </button>
              </div>
            ))}
          </div>
        )}

        <textarea
          ref={textareaRef}
          rows={1}
          value={value}
          onChange={handleTextareaChange}
          onKeyDown={handleKeyDown}
          placeholder="Pregunta sobre ventas, pronósticos, stock o escribe / para comandos..."
          className="w-full resize-none bg-transparent px-4 pt-3.5 pb-2 text-sm text-erp-text placeholder:text-erp-muted focus:outline-none max-h-40"
        />

        {/* Controls Bar */}
        <div className="flex items-center justify-between gap-2 px-3 pb-2.5 pt-1">
          <div className="flex items-center gap-1.5 min-w-0">
            {/* Branch scope switcher */}
            <button
              type="button"
              onClick={() =>
                onChangeBranchScope(branchScope === 'consolidated' ? 'active' : 'consolidated')
              }
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-full text-xs font-medium bg-erp-subcard border border-erp-border text-erp-text hover:border-brand-500/50 transition-colors max-w-[190px]"
              title="Cambiar alcance de datos"
            >
              {branchScope === 'consolidated' ? (
                <Globe2 className="w-3.5 h-3.5 text-brand-500 shrink-0" />
              ) : (
                <Building2 className="w-3.5 h-3.5 text-brand-500 shrink-0" />
              )}
              <span className="truncate">
                {branchScope === 'consolidated' ? 'Consolidado' : activeBranchLabel}
              </span>
            </button>

            <input
              ref={fileInputRef}
              type="file"
              accept="image/*"
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) onAddAttachment(file);
                e.target.value = '';
              }}
            />
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="p-2 rounded-full text-erp-muted hover:text-erp-text hover:bg-erp-subcard transition-colors"
              title="Adjuntar imagen (ej. factura o captura)"
              aria-label="Adjuntar imagen"
            >
              <Paperclip className="w-4 h-4" />
            </button>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={toggleVoice}
              className={`p-2 rounded-full transition-colors ${
                isListening
                  ? 'bg-rose-500/15 text-rose-500 animate-pulse'
                  : 'text-erp-muted hover:text-erp-text hover:bg-erp-subcard'
              }`}
              title={isListening ? 'Detener dictado' : 'Dictar por voz'}
              aria-label={isListening ? 'Detener dictado' : 'Dictar por voz'}
            >
              {isListening ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
            </button>

            {isStreaming ? (
              <button
                type="button"
                onClick={onStop}
                className="w-9 h-9 rounded-full bg-erp-text text-erp-canvas flex items-center justify-center hover:opacity-90 active:scale-95 transition-all"
                title="Detener respuesta"
                aria-label="Detener respuesta"
              >
                <Square className="w-3.5 h-3.5 fill-current" />
              </button>
            ) : (
              <button
                type="button"
                disabled={!canSend}
                onClick={onSend}
                className={`w-9 h-9 rounded-full flex items-center justify-center transition-all ${
                  canSend
                    ? 'bg-brand-500 text-brand-foreground hover:opacity-90 active:scale-95'
                    : 'bg-erp-subcard text-erp-muted cursor-not-allowed'
                }`}
                title="Enviar"
                aria-label="Enviar"
              >
                <ArrowUp className="w-4 h-4" />
              </button>
            )}
          </div>
        </div>
      </div>

      <p className="text-[11px] text-center text-erp-muted mt-2">
        Los KPIs y pronósticos se calculan con datos reales del ERP. Verifica siempre antes de aprobar acciones.
      </p>
    </div>
  );
};
