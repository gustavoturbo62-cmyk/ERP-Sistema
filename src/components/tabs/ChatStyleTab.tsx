import React, { useState } from 'react';
import { useSettings } from '../../context/SettingsContext';
import { PermissionGate } from '../common/PermissionGate';
import { ChatStyle } from '../../types/settings';
import {
  CHAT_STYLE_OPTIONS,
  MESSENGER_GRADIENT,
  TELEGRAM_PATTERN_DARK,
  TELEGRAM_PATTERN_LIGHT,
  WHATSAPP_PATTERN_DARK,
  WHATSAPP_PATTERN_LIGHT,
  resolveChatStyle,
} from '../../utils/chatStyles';
import {
  ArrowUp,
  Check,
  CheckCheck,
  MessageCircle,
  Paperclip,
  Send,
  Smile,
  Sparkles,
} from 'lucide-react';

interface PreviewMessage {
  id: string;
  from: 'in' | 'out';
  text: string;
  time: string;
}

const INITIAL_PREVIEW_MESSAGES: PreviewMessage[] = [
  {
    id: 'm1',
    from: 'in',
    text: 'Hola, ¿tienen disponible la pizza artesanal familiar para hoy?',
    time: '12:04',
  },
  {
    id: 'm2',
    from: 'out',
    text: '¡Hola! Sí, está disponible. Te la preparamos al momento con masa madre.',
    time: '12:05',
  },
  {
    id: 'm3',
    from: 'in',
    text: 'Genial, quiero confirmar el envío para las 7:30 pm.',
    time: '12:05',
  },
];

const MiniChatThumbnail: React.FC<{
  styleId: ChatStyle;
  primaryColor: string;
  isDark: boolean;
}> = ({ styleId, primaryColor, isDark }) => {
  if (styleId === 'ios') {
    return (
      <div className="rounded-2xl overflow-hidden border border-zinc-200/90 dark:border-zinc-800 bg-white dark:bg-black shadow-xs">
        <div className="px-3 py-2 bg-zinc-50/90 dark:bg-zinc-950/90 backdrop-blur-md border-b border-zinc-200/70 dark:border-zinc-800/80 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <div className="w-6 h-6 rounded-full bg-gradient-to-br from-sky-400 to-blue-600 text-white text-[10px] font-bold flex items-center justify-center">
              CM
            </div>
            <div>
              <p className="text-[11px] font-semibold text-zinc-900 dark:text-white leading-tight">
                Camila Mendoza
              </p>
              <p className="text-[9px] text-zinc-400">iMessage</p>
            </div>
          </div>
          <span className="w-2 h-2 rounded-full bg-[#007AFF]" />
        </div>
        <div className="p-3 space-y-2 bg-white dark:bg-black">
          <div className="flex justify-start">
            <div className="max-w-[78%] px-3 py-1.5 rounded-[18px] rounded-bl-[5px] bg-[#E9E9EB] dark:bg-[#262629] text-[11px] text-zinc-900 dark:text-zinc-100 leading-snug">
              ¿Ya salió mi pedido?
            </div>
          </div>
          <div className="flex flex-col items-end">
            <div className="max-w-[82%] px-3 py-1.5 rounded-[18px] rounded-br-[5px] bg-[#007AFF] text-white text-[11px] leading-snug">
              ¡Listo! Va saliendo en 5 min.
            </div>
            <span className="text-[9px] text-zinc-400 mt-0.5 pr-1">Leído 12:05</span>
          </div>
        </div>
        <div className="px-2.5 py-2 bg-zinc-50/90 dark:bg-zinc-950/90 border-t border-zinc-200/70 dark:border-zinc-800/80 flex items-center gap-1.5">
          <div className="flex-1 h-7 rounded-full border border-zinc-300/90 dark:border-zinc-700 bg-white dark:bg-zinc-900 px-3 flex items-center text-[10px] text-zinc-400">
            Mensaje...
          </div>
          <div className="w-6 h-6 rounded-full bg-[#007AFF] text-white flex items-center justify-center shrink-0">
            <ArrowUp className="w-3.5 h-3.5 stroke-[2.5]" />
          </div>
        </div>
      </div>
    );
  }

  if (styleId === 'whatsapp') {
    return (
      <div className="rounded-2xl overflow-hidden border border-zinc-200/90 dark:border-zinc-800 shadow-xs">
        <div className="px-3 py-2 bg-[#F0F2F5] dark:bg-[#202C33] border-b border-zinc-200/80 dark:border-zinc-800 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <div className="w-6 h-6 rounded-full bg-emerald-600 text-white text-[10px] font-bold flex items-center justify-center">
              CM
            </div>
            <div>
              <p className="text-[11px] font-semibold text-zinc-900 dark:text-zinc-100 leading-tight">
                Camila Mendoza
              </p>
              <p className="text-[9px] text-emerald-600 dark:text-emerald-400">en línea</p>
            </div>
          </div>
          <span className="w-2 h-2 rounded-full bg-[#25D366]" />
        </div>
        <div
          className="p-3 space-y-2"
          style={{
            backgroundColor: isDark ? '#0B141A' : '#EFEAE2',
            backgroundImage: isDark ? WHATSAPP_PATTERN_DARK : WHATSAPP_PATTERN_LIGHT,
            backgroundSize: '20px 20px',
            backgroundPosition: '0 0, 10px 10px',
          }}
        >
          <div className="flex justify-start">
            <div className="max-w-[78%] px-2.5 py-1.5 rounded-xl rounded-tl-xs bg-white dark:bg-[#202C33] text-[11px] text-zinc-900 dark:text-zinc-100 shadow-xs leading-snug">
              <span>¿Ya salió mi pedido?</span>
              <span className="text-[9px] text-zinc-400 ml-2">12:04</span>
            </div>
          </div>
          <div className="flex justify-end">
            <div className="max-w-[84%] px-2.5 py-1.5 rounded-xl rounded-tr-xs bg-[#D9FDD3] dark:bg-[#005C4B] text-[11px] text-zinc-900 dark:text-zinc-100 shadow-xs leading-snug inline-flex items-end gap-1.5">
              <span>¡Listo! Va saliendo en 5 min.</span>
              <span className="inline-flex items-center gap-0.5 text-[9px] text-zinc-500 dark:text-zinc-300 shrink-0">
                12:05
                <CheckCheck className="w-3 h-3 text-[#53BDEB]" />
              </span>
            </div>
          </div>
        </div>
        <div className="px-2.5 py-2 bg-[#F0F2F5] dark:bg-[#202C33] border-t border-zinc-200/80 dark:border-zinc-800 flex items-center gap-1.5">
          <div className="flex-1 h-7 rounded-full bg-white dark:bg-[#2A3942] px-3 flex items-center text-[10px] text-zinc-400">
            Escribe un mensaje
          </div>
          <div className="w-6 h-6 rounded-full bg-[#25D366] text-white flex items-center justify-center shrink-0">
            <Send className="w-3 h-3" />
          </div>
        </div>
      </div>
    );
  }

  if (styleId === 'telegram') {
    return (
      <div className="rounded-2xl overflow-hidden border border-sky-200/80 dark:border-[#22303F] shadow-xs">
        <div className="px-3 py-2 bg-white dark:bg-[#17212B] border-b border-sky-100 dark:border-[#22303F] flex items-center justify-between">
          <div className="flex items-center gap-2">
            <div className="w-6 h-6 rounded-full bg-[#2AABEE] text-white text-[10px] font-bold flex items-center justify-center">
              CM
            </div>
            <div>
              <p className="text-[11px] font-semibold text-zinc-900 dark:text-white leading-tight">
                Camila Mendoza
              </p>
              <p className="text-[9px] text-[#2AABEE]">últ. vez reciente</p>
            </div>
          </div>
          <span className="w-2 h-2 rounded-full bg-[#2AABEE]" />
        </div>
        <div
          className="p-3 space-y-2"
          style={{
            backgroundColor: isDark ? '#0E1621' : '#E7EFF6',
            backgroundImage: isDark ? TELEGRAM_PATTERN_DARK : TELEGRAM_PATTERN_LIGHT,
            backgroundSize: '20px 20px',
            backgroundPosition: '0 0, 10px 10px',
          }}
        >
          <div className="flex justify-start">
            <div className="max-w-[78%] px-2.5 py-1.5 rounded-2xl rounded-bl-[4px] bg-white dark:bg-[#182533] border border-sky-100 dark:border-[#243447] text-[11px] text-zinc-900 dark:text-zinc-100 leading-snug">
              ¿Ya salió mi pedido?
            </div>
          </div>
          <div className="flex justify-end">
            <div className="max-w-[84%] px-2.5 py-1.5 rounded-2xl rounded-br-[4px] bg-[#EFFDDE] dark:bg-[#2B5278] text-[11px] text-zinc-900 dark:text-white leading-snug inline-flex items-end gap-1.5">
              <span>¡Listo! Va saliendo.</span>
              <CheckCheck className="w-3 h-3 text-[#2AABEE] dark:text-[#64C4F7] shrink-0" />
            </div>
          </div>
        </div>
        <div className="px-2.5 py-2 bg-white dark:bg-[#17212B] border-t border-sky-100 dark:border-[#22303F] flex items-center gap-1.5">
          <div className="flex-1 h-7 rounded-full bg-sky-50/80 dark:bg-[#243447] px-3 flex items-center text-[10px] text-zinc-400">
            Mensaje...
          </div>
          <div className="w-6 h-6 rounded-full bg-[#2AABEE] text-white flex items-center justify-center shrink-0">
            <Send className="w-3 h-3" />
          </div>
        </div>
      </div>
    );
  }

  if (styleId === 'messenger') {
    return (
      <div className="rounded-2xl overflow-hidden border border-zinc-200/90 dark:border-zinc-800 bg-white dark:bg-[#0F1014] shadow-xs">
        <div className="px-3 py-2 bg-white dark:bg-[#14151A] border-b border-zinc-100 dark:border-zinc-800 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <div
              className="w-6 h-6 rounded-full text-white text-[10px] font-bold flex items-center justify-center"
              style={{ background: MESSENGER_GRADIENT }}
            >
              CM
            </div>
            <div>
              <p className="text-[11px] font-semibold text-zinc-900 dark:text-white leading-tight">
                Camila Mendoza
              </p>
              <p className="text-[9px] text-emerald-500">Activa ahora</p>
            </div>
          </div>
          <span className="w-2 h-2 rounded-full" style={{ background: MESSENGER_GRADIENT }} />
        </div>
        <div className="p-3 space-y-2 bg-white dark:bg-[#0F1014]">
          <div className="flex justify-start">
            <div className="max-w-[78%] px-3 py-1.5 rounded-[20px] rounded-bl-[5px] bg-[#F0F0F0] dark:bg-[#2A2B30] text-[11px] text-zinc-900 dark:text-zinc-100 leading-snug">
              ¿Ya salió mi pedido?
            </div>
          </div>
          <div className="flex justify-end">
            <div
              className="max-w-[82%] px-3 py-1.5 rounded-[20px] rounded-br-[5px] text-white text-[11px] leading-snug shadow-xs"
              style={{ background: MESSENGER_GRADIENT }}
            >
              ¡Listo! Va saliendo en 5 min.
            </div>
          </div>
        </div>
        <div className="px-2.5 py-2 bg-white dark:bg-[#14151A] border-t border-zinc-100 dark:border-zinc-800 flex items-center gap-1.5">
          <div className="flex-1 h-7 rounded-full bg-[#F0F2F5] dark:bg-[#24252A] px-3 flex items-center text-[10px] text-zinc-400">
            Aa
          </div>
          <div
            className="w-6 h-6 rounded-full text-white flex items-center justify-center shrink-0"
            style={{ background: MESSENGER_GRADIENT }}
          >
            <Send className="w-3 h-3" />
          </div>
        </div>
      </div>
    );
  }

  if (styleId === 'slack') {
    return (
      <div className="rounded-2xl overflow-hidden border border-zinc-200/90 dark:border-zinc-800 bg-[#FAFAFB] dark:bg-[#141519] shadow-xs">
        <div className="px-3 py-2 bg-white dark:bg-[#18191F] border-b border-zinc-200 dark:border-zinc-800 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <div className="w-6 h-6 rounded-lg bg-[#4A154B] text-white text-[10px] font-bold flex items-center justify-center">
              #
            </div>
            <div>
              <p className="text-[11px] font-semibold text-zinc-900 dark:text-white leading-tight">
                Camila Mendoza
              </p>
              <p className="text-[9px] font-mono text-zinc-400">ticket · activo</p>
            </div>
          </div>
          <span className="w-2 h-2 rounded-sm bg-[#4A154B] dark:bg-[#C084FC]" />
        </div>
        <div className="p-2.5 space-y-2 bg-[#FAFAFB] dark:bg-[#141519]">
          <div className="px-2.5 py-1.5 rounded-lg bg-white dark:bg-[#1B1D24] border border-zinc-200 dark:border-zinc-800 border-l-3 border-l-zinc-300 dark:border-l-zinc-600 text-[11px] text-zinc-800 dark:text-zinc-100 leading-snug">
            <div className="flex items-center justify-between text-[9px] text-zinc-400 mb-0.5">
              <span className="font-bold text-zinc-700 dark:text-zinc-300">Cliente</span>
              <span className="font-mono">12:04</span>
            </div>
            ¿Ya salió mi pedido?
          </div>
          <div className="px-2.5 py-1.5 rounded-lg bg-[#FBF7FC] dark:bg-[#241A29] border border-[#4A154B]/20 dark:border-[#9E4FA1]/35 border-l-3 border-l-[#4A154B] dark:border-l-[#C084FC] text-[11px] text-zinc-900 dark:text-zinc-100 leading-snug">
            <div className="flex items-center justify-between text-[9px] text-zinc-400 mb-0.5">
              <span className="font-bold text-[#4A154B] dark:text-[#D8B4FE]">Agente</span>
              <span className="font-mono">12:05</span>
            </div>
            ¡Listo! Va saliendo en 5 min.
          </div>
        </div>
        <div className="px-2.5 py-2 bg-white dark:bg-[#18191F] border-t border-zinc-200 dark:border-zinc-800 flex items-center gap-1.5">
          <div className="flex-1 h-7 rounded-lg border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-900 px-2.5 flex items-center text-[10px] text-zinc-400">
            Escribir respuesta...
          </div>
          <div className="w-6 h-6 rounded-lg bg-[#4A154B] text-white flex items-center justify-center shrink-0">
            <Send className="w-3 h-3" />
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="rounded-2xl overflow-hidden border border-zinc-200/90 dark:border-zinc-800 bg-slate-50 dark:bg-zinc-950 shadow-xs">
      <div className="px-3 py-2 bg-white dark:bg-zinc-900 border-b border-zinc-200/80 dark:border-zinc-800 flex items-center justify-between">
        <div className="flex items-center gap-2">
          <div
            className="w-6 h-6 rounded-lg text-white text-[10px] font-bold flex items-center justify-center"
            style={{ backgroundColor: primaryColor }}
          >
            CM
          </div>
          <div>
            <p className="text-[11px] font-semibold text-zinc-900 dark:text-white leading-tight">
              Camila Mendoza
            </p>
            <p className="text-[9px] text-zinc-400">Canal directo</p>
          </div>
        </div>
        <span
          className="w-2 h-2 rounded-full"
          style={{ backgroundColor: primaryColor }}
        />
      </div>
      <div className="p-3 space-y-2 bg-slate-50 dark:bg-zinc-950">
        <div className="flex justify-start">
          <div className="max-w-[78%] px-3 py-1.5 rounded-2xl rounded-bl-sm bg-white dark:bg-zinc-900 border border-zinc-200/90 dark:border-zinc-800 text-[11px] text-zinc-800 dark:text-zinc-100 leading-snug">
            ¿Ya salió mi pedido?
          </div>
        </div>
        <div className="flex flex-col items-end">
          <div
            className="max-w-[82%] px-3 py-1.5 rounded-2xl rounded-br-sm text-white text-[11px] leading-snug shadow-xs"
            style={{ backgroundColor: primaryColor }}
          >
            ¡Listo! Va saliendo en 5 min.
          </div>
          <span className="text-[9px] text-zinc-400 mt-0.5 pr-1">12:05 · Visto</span>
        </div>
      </div>
      <div className="px-2.5 py-2 bg-slate-50 dark:bg-zinc-950 flex items-center gap-1.5">
        <div className="flex-1 h-7 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 px-3 flex items-center justify-between text-[10px] text-zinc-400 shadow-xs">
          <span>Responder...</span>
          <span
            className="w-5 h-5 rounded-lg text-white flex items-center justify-center"
            style={{ backgroundColor: primaryColor }}
          >
            <Send className="w-2.5 h-2.5" />
          </span>
        </div>
      </div>
    </div>
  );
};

export const ChatStyleTab: React.FC = () => {
  const {
    customization,
    updateCustomization,
    saveAllSettings,
    isSaving,
    isDarkResolved,
    dispatchToast,
  } = useSettings();

  const activeStyle: ChatStyle = resolveChatStyle(customization.chatStyle);
  const [previewMessages, setPreviewMessages] = useState<PreviewMessage[]>(INITIAL_PREVIEW_MESSAGES);
  const [draft, setDraft] = useState('');

  const handleSelectStyle = (styleId: ChatStyle) => {
    updateCustomization({ chatStyle: styleId });
    const meta = CHAT_STYLE_OPTIONS.find((item) => item.id === styleId);
    if (meta) {
      dispatchToast(
        `Estilo de chat: ${meta.name}`,
        'Se aplicó a la vista previa y al módulo Mensajes.',
        'success'
      );
    }
  };

  const handleSendPreview = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = draft.trim();
    if (!trimmed) return;
    const now = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    setPreviewMessages((prev) => [
      ...prev,
      { id: `preview-${Date.now()}`, from: 'out', text: trimmed, time: now },
    ]);
    setDraft('');
  };

  const activeMeta =
    CHAT_STYLE_OPTIONS.find((item) => item.id === activeStyle) ?? CHAT_STYLE_OPTIONS[0];

  return (
    <div className="space-y-6 animate-in fade-in duration-200">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-5 border-b border-zinc-200 dark:border-zinc-800">
        <div>
          <h2 className="text-xl font-semibold tracking-tight text-zinc-950 dark:text-white flex items-center gap-2">
            <MessageCircle className="h-5 w-5" style={{ color: customization.primaryColor }} />
            Estilo de Chat
          </h2>
          <p className="text-sm text-zinc-600 dark:text-zinc-400 mt-1">
            Elige la apariencia visual de las conversaciones y burbujas que se usará en el módulo de Mensajes.
          </p>
        </div>

        <PermissionGate permission="settings:manage" hideInsteadOfBanner>
          <button
            type="button"
            onClick={saveAllSettings}
            disabled={isSaving}
            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white rounded-xl shadow-sm transition-all hover:opacity-95 disabled:opacity-50 whitespace-nowrap shrink-0"
            style={{ backgroundColor: customization.primaryColor }}
          >
            <Check className="h-3.5 w-3.5" />
            {isSaving ? 'Guardando...' : 'Guardar Preferencias'}
          </button>
        </PermissionGate>
      </div>

      <PermissionGate permission="settings:manage">
        {/* 6 Chat Styles Grid */}
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {CHAT_STYLE_OPTIONS.map((option) => {
            const isSelected = activeStyle === option.id;
            return (
              <button
                key={option.id}
                type="button"
                onClick={() => handleSelectStyle(option.id)}
                className={`text-left saas-card p-4 transition-all flex flex-col justify-between gap-4 hover:shadow-md ${
                  isSelected
                    ? 'ring-2 ring-offset-2 dark:ring-offset-zinc-950'
                    : 'hover:border-zinc-300 dark:hover:border-zinc-700'
                }`}
                style={
                  isSelected
                    ? ({ '--tw-ring-color': customization.primaryColor } as React.CSSProperties)
                    : undefined
                }
              >
                <div className="space-y-3">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="flex items-center gap-2">
                        <h3 className="text-sm font-bold text-zinc-950 dark:text-white">
                          {option.name}
                        </h3>
                        <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-zinc-100 dark:bg-zinc-800 text-zinc-600 dark:text-zinc-300">
                          {option.badge}
                        </span>
                      </div>
                      <p className="text-[11px] font-medium text-zinc-500 dark:text-zinc-400 mt-0.5">
                        {option.tagline}
                      </p>
                    </div>

                    <span
                      className={`w-5 h-5 rounded-full flex items-center justify-center shrink-0 transition-colors ${
                        isSelected
                          ? 'text-white shadow-xs'
                          : 'border border-zinc-300 dark:border-zinc-700 bg-transparent'
                      }`}
                      style={isSelected ? { backgroundColor: customization.primaryColor } : undefined}
                    >
                      {isSelected && <Check className="w-3 h-3 stroke-[3]" />}
                    </span>
                  </div>

                  {/* Mini visual preview */}
                  <MiniChatThumbnail
                    styleId={option.id}
                    primaryColor={customization.primaryColor}
                    isDark={isDarkResolved}
                  />

                  <p className="text-xs text-zinc-600 dark:text-zinc-400 leading-relaxed">
                    {option.description}
                  </p>
                </div>

                <div className="flex flex-wrap gap-1.5 pt-2 border-t border-zinc-100 dark:border-zinc-800/80">
                  {option.highlights.map((tag) => (
                    <span
                      key={tag}
                      className="px-2 py-0.5 rounded-md text-[10px] font-medium bg-zinc-100/90 dark:bg-zinc-800/80 text-zinc-600 dark:text-zinc-300"
                    >
                      {tag}
                    </span>
                  ))}
                </div>
              </button>
            );
          })}
        </div>

        {/* Interactive Live Preview */}
        <div className="saas-card overflow-hidden">
          <div className="px-5 py-3.5 border-b border-zinc-200 dark:border-zinc-800 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Sparkles className="w-4 h-4" style={{ color: customization.primaryColor }} />
              <span className="text-xs font-bold text-zinc-900 dark:text-white">
                Vista Previa Interactiva — {activeMeta.name}
              </span>
            </div>
            <button
              type="button"
              onClick={() => setPreviewMessages(INITIAL_PREVIEW_MESSAGES)}
              className="text-[11px] font-semibold text-zinc-500 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-white transition-colors"
            >
              Reiniciar demo
            </button>
          </div>

          <div
            className={`transition-colors ${
              activeStyle === 'ios'
                ? 'bg-white dark:bg-black'
                : activeStyle === 'messenger'
                ? 'bg-white dark:bg-[#0F1014]'
                : activeStyle === 'slack'
                ? 'bg-[#FAFAFB] dark:bg-[#141519]'
                : activeStyle === 'modern'
                ? 'bg-slate-50 dark:bg-zinc-950'
                : ''
            }`}
            style={
              activeStyle === 'whatsapp'
                ? {
                    backgroundColor: isDarkResolved ? '#0B141A' : '#EFEAE2',
                    backgroundImage: isDarkResolved
                      ? WHATSAPP_PATTERN_DARK
                      : WHATSAPP_PATTERN_LIGHT,
                    backgroundSize: '24px 24px',
                    backgroundPosition: '0 0, 12px 12px',
                  }
                : activeStyle === 'telegram'
                ? {
                    backgroundColor: isDarkResolved ? '#0E1621' : '#E7EFF6',
                    backgroundImage: isDarkResolved
                      ? TELEGRAM_PATTERN_DARK
                      : TELEGRAM_PATTERN_LIGHT,
                    backgroundSize: '26px 26px',
                    backgroundPosition: '0 0, 13px 13px',
                  }
                : undefined
            }
          >
            {/* Preview Chat Header */}
            <div
              className={`px-5 py-3 flex items-center justify-between border-b ${
                activeStyle === 'ios'
                  ? 'bg-zinc-50/85 dark:bg-zinc-950/85 backdrop-blur-xl border-zinc-200/70 dark:border-zinc-800/80'
                  : activeStyle === 'whatsapp'
                  ? 'bg-[#F0F2F5] dark:bg-[#202C33] border-zinc-200/80 dark:border-zinc-800'
                  : activeStyle === 'telegram'
                  ? 'bg-white/95 dark:bg-[#17212B] border-sky-100 dark:border-[#22303F]'
                  : activeStyle === 'messenger'
                  ? 'bg-white dark:bg-[#14151A] border-zinc-100 dark:border-zinc-800'
                  : activeStyle === 'slack'
                  ? 'bg-white dark:bg-[#18191F] border-zinc-200 dark:border-zinc-800'
                  : 'bg-white dark:bg-zinc-900 border-zinc-200/80 dark:border-zinc-800'
              }`}
            >
              <div className="flex items-center gap-3">
                <div
                  className={`w-9 h-9 text-white text-xs font-bold flex items-center justify-center ${
                    activeStyle === 'modern' || activeStyle === 'slack'
                      ? 'rounded-xl'
                      : 'rounded-full'
                  }`}
                  style={
                    activeStyle === 'messenger'
                      ? { background: MESSENGER_GRADIENT }
                      : {
                          backgroundColor:
                            activeStyle === 'ios'
                              ? '#007AFF'
                              : activeStyle === 'whatsapp'
                              ? '#00A884'
                              : activeStyle === 'telegram'
                              ? '#2AABEE'
                              : activeStyle === 'slack'
                              ? '#4A154B'
                              : customization.primaryColor,
                        }
                  }
                >
                  LP
                </div>
                <div>
                  <p className="text-sm font-semibold text-zinc-900 dark:text-white leading-tight">
                    Lucía Paredes
                  </p>
                  <p className="text-[11px] text-zinc-500 dark:text-zinc-400">
                    {activeStyle === 'ios'
                      ? 'iMessage · Activo ahora'
                      : activeStyle === 'whatsapp'
                      ? 'en línea'
                      : activeStyle === 'telegram'
                      ? 'Telegram · última vez recientemente'
                      : activeStyle === 'messenger'
                      ? 'Messenger · Activa ahora'
                      : activeStyle === 'slack'
                      ? '#atencion-cliente · Hilo activo'
                      : 'Conversación de prueba'}
                  </p>
                </div>
              </div>
              <span className="px-2.5 py-1 rounded-full text-[11px] font-semibold bg-zinc-200/70 dark:bg-zinc-800 text-zinc-700 dark:text-zinc-200">
                {activeMeta.name}
              </span>
            </div>

            {/* Preview Messages */}
            <div className="p-5 space-y-2.5 max-h-72 overflow-y-auto">
              {previewMessages.map((msg) => {
                const isOut = msg.from === 'out';

                if (activeStyle === 'ios') {
                  return (
                    <div
                      key={msg.id}
                      className={`flex flex-col ${isOut ? 'items-end' : 'items-start'}`}
                    >
                      <div
                        className={`max-w-[78%] px-3.5 py-2 text-xs leading-relaxed ${
                          isOut
                            ? 'rounded-[20px] rounded-br-[6px] bg-[#007AFF] text-white'
                            : 'rounded-[20px] rounded-bl-[6px] bg-[#E9E9EB] dark:bg-[#262629] text-zinc-900 dark:text-zinc-100'
                        }`}
                      >
                        {msg.text}
                      </div>
                      <span className="text-[10px] text-zinc-400 mt-0.5 px-1.5">
                        {isOut ? `Entregado · ${msg.time}` : msg.time}
                      </span>
                    </div>
                  );
                }

                if (activeStyle === 'whatsapp') {
                  return (
                    <div
                      key={msg.id}
                      className={`flex ${isOut ? 'justify-end' : 'justify-start'}`}
                    >
                      <div
                        className={`max-w-[78%] px-3 py-2 text-xs leading-relaxed shadow-xs ${
                          isOut
                            ? 'rounded-xl rounded-tr-xs bg-[#D9FDD3] dark:bg-[#005C4B] text-zinc-900 dark:text-zinc-100'
                            : 'rounded-xl rounded-tl-xs bg-white dark:bg-[#202C33] text-zinc-900 dark:text-zinc-100'
                        }`}
                      >
                        <span>{msg.text}</span>
                        <span className="inline-flex items-center gap-0.5 text-[10px] text-zinc-500 dark:text-zinc-300/80 ml-2 align-bottom">
                          {msg.time}
                          {isOut && <CheckCheck className="w-3.5 h-3.5 text-[#53BDEB]" />}
                        </span>
                      </div>
                    </div>
                  );
                }

                if (activeStyle === 'telegram') {
                  return (
                    <div
                      key={msg.id}
                      className={`flex ${isOut ? 'justify-end' : 'justify-start'}`}
                    >
                      <div
                        className={`max-w-[78%] px-3.5 py-2 text-xs leading-relaxed shadow-xs ${
                          isOut
                            ? 'rounded-2xl rounded-br-[4px] bg-[#EFFDDE] dark:bg-[#2B5278] text-zinc-900 dark:text-white border border-emerald-200/70 dark:border-[#376898]'
                            : 'rounded-2xl rounded-bl-[4px] bg-white dark:bg-[#182533] text-zinc-900 dark:text-zinc-100 border border-sky-100 dark:border-[#243447]'
                        }`}
                      >
                        <span>{msg.text}</span>
                        <span className="inline-flex items-center gap-0.5 text-[10px] text-emerald-700/70 dark:text-sky-200/80 ml-2 align-bottom">
                          {msg.time}
                          {isOut && <CheckCheck className="w-3.5 h-3.5 text-[#2AABEE] dark:text-[#64C4F7]" />}
                        </span>
                      </div>
                    </div>
                  );
                }

                if (activeStyle === 'messenger') {
                  return (
                    <div
                      key={msg.id}
                      className={`flex flex-col ${isOut ? 'items-end' : 'items-start'}`}
                    >
                      <div
                        className={`max-w-[78%] px-4 py-2 text-xs leading-relaxed ${
                          isOut
                            ? 'rounded-[22px] rounded-br-[6px] text-white shadow-xs'
                            : 'rounded-[22px] rounded-bl-[6px] bg-[#F0F0F0] dark:bg-[#2A2B30] text-zinc-900 dark:text-zinc-100'
                        }`}
                        style={isOut ? { background: MESSENGER_GRADIENT } : undefined}
                      >
                        {msg.text}
                      </div>
                      <span className="text-[10px] text-zinc-400 mt-0.5 px-1.5">
                        {msg.time}
                      </span>
                    </div>
                  );
                }

                if (activeStyle === 'slack') {
                  return (
                    <div
                      key={msg.id}
                      className={`flex flex-col ${isOut ? 'items-end' : 'items-start'}`}
                    >
                      <div
                        className={`max-w-[82%] px-3.5 py-2 text-xs leading-relaxed rounded-xl border shadow-2xs ${
                          isOut
                            ? 'bg-[#FBF7FC] dark:bg-[#241A29] border-[#4A154B]/20 dark:border-[#9E4FA1]/35 border-l-4 border-l-[#4A154B] dark:border-l-[#C084FC] text-zinc-900 dark:text-zinc-100'
                            : 'bg-white dark:bg-[#1B1D24] border-zinc-200 dark:border-zinc-800 border-l-4 border-l-zinc-300 dark:border-l-zinc-600 text-zinc-900 dark:text-zinc-100'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-3 mb-0.5">
                          <span className="text-[10px] font-bold text-zinc-700 dark:text-zinc-300">
                            {isOut ? 'Agente' : 'Lucía Paredes'}
                          </span>
                          <span className="font-mono text-[10px] text-zinc-400">{msg.time}</span>
                        </div>
                        {msg.text}
                      </div>
                    </div>
                  );
                }

                return (
                  <div
                    key={msg.id}
                    className={`flex flex-col ${isOut ? 'items-end' : 'items-start'}`}
                  >
                    <div
                      className={`max-w-[78%] px-3.5 py-2 text-xs leading-relaxed ${
                        isOut
                          ? 'rounded-2xl rounded-br-sm text-white shadow-xs'
                          : 'rounded-2xl rounded-bl-sm bg-white dark:bg-zinc-900 border border-zinc-200/90 dark:border-zinc-800 text-zinc-900 dark:text-zinc-100'
                      }`}
                      style={isOut ? { backgroundColor: customization.primaryColor } : undefined}
                    >
                      {msg.text}
                    </div>
                    <span className="text-[10px] text-zinc-400 mt-0.5 px-1">
                      {msg.time}
                    </span>
                  </div>
                );
              })}
            </div>

            {/* Preview Composer */}
            <form
              onSubmit={handleSendPreview}
              className={`px-4 py-3 border-t flex items-center gap-2 ${
                activeStyle === 'ios'
                  ? 'bg-zinc-50/85 dark:bg-zinc-950/85 backdrop-blur-xl border-zinc-200/70 dark:border-zinc-800/80'
                  : activeStyle === 'whatsapp'
                  ? 'bg-[#F0F2F5] dark:bg-[#202C33] border-zinc-200/80 dark:border-zinc-800'
                  : activeStyle === 'telegram'
                  ? 'bg-white dark:bg-[#17212B] border-sky-100 dark:border-[#22303F]'
                  : activeStyle === 'messenger'
                  ? 'bg-white dark:bg-[#14151A] border-zinc-100 dark:border-zinc-800'
                  : activeStyle === 'slack'
                  ? 'bg-white dark:bg-[#18191F] border-zinc-200 dark:border-zinc-800'
                  : 'bg-white dark:bg-zinc-900 border-zinc-200/80 dark:border-zinc-800'
              }`}
            >
              <span className="p-1.5 text-zinc-400">
                <Smile className="w-4 h-4" />
              </span>
              <span className="p-1.5 text-zinc-400">
                <Paperclip className="w-4 h-4" />
              </span>
              <input
                type="text"
                value={draft}
                onChange={(e) => setDraft(e.target.value)}
                placeholder="Escribe un mensaje de prueba para ver el estilo..."
                className={`flex-1 min-w-0 px-3.5 py-2 text-xs text-zinc-900 dark:text-white placeholder:text-zinc-400 focus:outline-none ${
                  activeStyle === 'ios'
                    ? 'rounded-full border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-900'
                    : activeStyle === 'whatsapp'
                    ? 'rounded-full bg-white dark:bg-[#2A3942] border border-transparent'
                    : activeStyle === 'telegram'
                    ? 'rounded-full bg-sky-50/80 dark:bg-[#243447] border border-transparent'
                    : activeStyle === 'messenger'
                    ? 'rounded-full bg-[#F0F2F5] dark:bg-[#24252A] border border-transparent'
                    : activeStyle === 'slack'
                    ? 'rounded-lg bg-zinc-50 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-700'
                    : 'rounded-xl bg-zinc-100/90 dark:bg-zinc-800/80 border border-transparent focus:border-zinc-300 dark:focus:border-zinc-700'
                }`}
              />
              <button
                type="submit"
                className={`inline-flex items-center justify-center text-white transition-transform active:scale-95 shrink-0 ${
                  activeStyle === 'ios'
                    ? 'w-8 h-8 rounded-full bg-[#007AFF]'
                    : activeStyle === 'whatsapp'
                    ? 'w-9 h-9 rounded-full bg-[#25D366]'
                    : activeStyle === 'telegram'
                    ? 'w-9 h-9 rounded-full bg-[#2AABEE]'
                    : activeStyle === 'messenger'
                    ? 'w-9 h-9 rounded-full'
                    : activeStyle === 'slack'
                    ? 'h-9 px-3.5 rounded-lg bg-[#4A154B] text-xs font-semibold gap-1.5'
                    : 'h-9 px-3.5 rounded-xl text-xs font-semibold gap-1.5'
                }`}
                style={
                  activeStyle === 'messenger'
                    ? { background: MESSENGER_GRADIENT }
                    : activeStyle === 'modern'
                    ? { backgroundColor: customization.primaryColor }
                    : undefined
                }
                aria-label="Enviar mensaje de prueba"
              >
                {activeStyle === 'ios' ? (
                  <ArrowUp className="w-4 h-4 stroke-[2.5]" />
                ) : activeStyle === 'whatsapp' || activeStyle === 'telegram' || activeStyle === 'messenger' ? (
                  <Send className="w-4 h-4" />
                ) : (
                  <>
                    <Send className="w-3.5 h-3.5" />
                    <span>Enviar</span>
                  </>
                )}
              </button>
            </form>
          </div>
        </div>
      </PermissionGate>
    </div>
  );
};
