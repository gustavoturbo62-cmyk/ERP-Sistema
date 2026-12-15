import React, { useEffect, useRef, useState } from 'react';
import EmojiPicker, {
  Categories,
  EmojiClickData,
  EmojiStyle,
  Theme,
} from 'emoji-picker-react';
import { Smile, Sparkles } from 'lucide-react';
import { StickerPayload } from './MessageMediaCards';

const SPANISH_CATEGORIES = [
  { category: Categories.SUGGESTED, name: 'Recientes' },
  { category: Categories.SMILEYS_PEOPLE, name: 'Emoticonos y personas' },
  { category: Categories.ANIMALS_NATURE, name: 'Animales y naturaleza' },
  { category: Categories.FOOD_DRINK, name: 'Comida y bebida' },
  { category: Categories.TRAVEL_PLACES, name: 'Viajes y lugares' },
  { category: Categories.ACTIVITIES, name: 'Actividades' },
  { category: Categories.OBJECTS, name: 'Objetos' },
  { category: Categories.SYMBOLS, name: 'Símbolos' },
  { category: Categories.FLAGS, name: 'Banderas' },
];

export const MODERN_STICKERS: Array<StickerPayload & { pack: string }> = [
  // Saludos
  { id: 'stk-hola', pack: 'Saludos', emoji: '👋', label: '¡Hola!', subtitle: 'Bienvenido', bgFrom: '#3B82F6', bgTo: '#2563EB' },
  { id: 'stk-gracias', pack: 'Saludos', emoji: '🙏', label: '¡Gracias!', subtitle: 'A tu orden', bgFrom: '#10B981', bgTo: '#059669' },
  { id: 'stk-listo', pack: 'Saludos', emoji: '✨', label: '¡Listo!', subtitle: 'Confirmado', bgFrom: '#8B5CF6', bgTo: '#6D28D9' },
  { id: 'stk-genial', pack: 'Saludos', emoji: '🎉', label: '¡Genial!', subtitle: 'Excelente', bgFrom: '#F59E0B', bgTo: '#D97706' },
  // Comida
  { id: 'stk-pizza', pack: 'Comida', emoji: '🍕', label: '¡Al Horno!', subtitle: 'Masa madre', bgFrom: '#F97316', bgTo: '#EA580C' },
  { id: 'stk-delicioso', pack: 'Comida', emoji: '🤤', label: '¡Delicioso!', subtitle: 'Recién salido', bgFrom: '#EF4444', bgTo: '#DC2626' },
  { id: 'stk-promo', pack: 'Comida', emoji: '🔥', label: '¡Promo 2x1!', subtitle: 'Solo hoy', bgFrom: '#EC4899', bgTo: '#DB2777' },
  { id: 'stk-bebida', pack: 'Comida', emoji: '🥤', label: '¡Combo!', subtitle: 'Con bebida', bgFrom: '#06B6D4', bgTo: '#0891B2' },
  // Delivery
  { id: 'stk-encamino', pack: 'Delivery', emoji: '🛵', label: 'En Camino', subtitle: 'Llegamos pronto', bgFrom: '#14B8A6', bgTo: '#0D9488' },
  { id: 'stk-entregado', pack: 'Delivery', emoji: '📦', label: 'Entregado', subtitle: '¡Buen provecho!', bgFrom: '#22C55E', bgTo: '#16A34A' },
  { id: 'stk-ubicacion', pack: 'Delivery', emoji: '📍', label: 'Ubicación', subtitle: 'Confirmada', bgFrom: '#6366F1', bgTo: '#4F46E5' },
  { id: 'stk-tiempo', pack: 'Delivery', emoji: '⏱️', label: '15 Min', subtitle: 'Aprox.', bgFrom: '#EAB308', bgTo: '#CA8A04' },
  // Reacciones
  { id: 'stk-ok', pack: 'Reacciones', emoji: '👍', label: '¡Perfecto!', subtitle: 'Recibido', bgFrom: '#0EA5E9', bgTo: '#0284C7' },
  { id: 'stk-amor', pack: 'Reacciones', emoji: '❤️', label: 'Me Encanta', subtitle: 'Top', bgFrom: '#F43F5E', bgTo: '#E11D48' },
  { id: 'stk-risa', pack: 'Reacciones', emoji: '😂', label: '¡Jajaja!', subtitle: 'Buenísimo', bgFrom: '#A855F7', bgTo: '#7E22CE' },
  { id: 'stk-aplauso', pack: 'Reacciones', emoji: '👏', label: '¡Bravo!', subtitle: '5 estrellas', bgFrom: '#F97316', bgTo: '#C2410C' },
];

const STICKER_PACKS = ['Todos', 'Saludos', 'Comida', 'Delivery', 'Reacciones'] as const;

interface MessageEmojiStickerPickerProps {
  onSelectEmoji: (emoji: string) => void;
  onSelectSticker: (sticker: StickerPayload) => void;
  onClose: () => void;
  primaryColor: string;
}

export const MessageEmojiStickerPicker: React.FC<MessageEmojiStickerPickerProps> = ({
  onSelectEmoji,
  onSelectSticker,
  onClose,
  primaryColor,
}) => {
  const wrapRef = useRef<HTMLDivElement | null>(null);
  const [tab, setTab] = useState<'emojis' | 'stickers'>('emojis');
  const [pack, setPack] = useState<(typeof STICKER_PACKS)[number]>('Todos');
  const [isDark, setIsDark] = useState<boolean>(() =>
    typeof document !== 'undefined'
      ? document.documentElement.classList.contains('dark')
      : false
  );
  const [pickerWidth, setPickerWidth] = useState<number>(() =>
    typeof window !== 'undefined' ? Math.min(352, window.innerWidth - 24) : 352
  );

  useEffect(() => {
    const onResize = () => setPickerWidth(Math.min(352, window.innerWidth - 24));
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    const onOutside = (e: MouseEvent | TouchEvent) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) {
        onClose();
      }
    };
    const observer = new MutationObserver(() => {
      setIsDark(document.documentElement.classList.contains('dark'));
    });
    observer.observe(document.documentElement, { attributes: true, attributeFilter: ['class'] });

    window.addEventListener('resize', onResize);
    window.addEventListener('keydown', onKey);
    window.addEventListener('mousedown', onOutside, true);
    window.addEventListener('touchstart', onOutside, true);
    return () => {
      observer.disconnect();
      window.removeEventListener('resize', onResize);
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('mousedown', onOutside, true);
      window.removeEventListener('touchstart', onOutside, true);
    };
  }, [onClose]);

  const visibleStickers =
    pack === 'Todos'
      ? MODERN_STICKERS
      : MODERN_STICKERS.filter((s) => s.pack === pack);

  return (
    <div
      ref={wrapRef}
      style={{ width: pickerWidth }}
      className="absolute bottom-full left-2 sm:left-3 mb-2 z-40 rounded-2xl overflow-hidden shadow-2xl shadow-black/25 border border-zinc-200/85 dark:border-zinc-700/80 bg-white dark:bg-zinc-900"
    >
      {/* Selector Emoticones / Stickers */}
      <div className="p-2 border-b border-zinc-200/80 dark:border-zinc-800 bg-zinc-50/90 dark:bg-zinc-950/90">
        <div className="grid grid-cols-2 gap-1 p-1 rounded-xl bg-zinc-200/70 dark:bg-zinc-800/90">
          <button
            type="button"
            onClick={() => setTab('emojis')}
            className={`py-1.5 px-2.5 rounded-lg text-xs font-semibold flex items-center justify-center gap-1.5 transition-all ${
              tab === 'emojis'
                ? 'bg-white dark:bg-zinc-900 text-zinc-950 dark:text-white shadow-xs'
                : 'text-zinc-500 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-200'
            }`}
          >
            <Smile className="w-3.5 h-3.5" />
            <span>Emoticones</span>
          </button>
          <button
            type="button"
            onClick={() => setTab('stickers')}
            className={`py-1.5 px-2.5 rounded-lg text-xs font-semibold flex items-center justify-center gap-1.5 transition-all ${
              tab === 'stickers'
                ? 'bg-white dark:bg-zinc-900 text-zinc-950 dark:text-white shadow-xs'
                : 'text-zinc-500 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-200'
            }`}
          >
            <Sparkles className="w-3.5 h-3.5" />
            <span>Stickers</span>
          </button>
        </div>
      </div>

      {tab === 'emojis' ? (
        <EmojiPicker
          emojiStyle={EmojiStyle.APPLE}
          theme={isDark ? Theme.DARK : Theme.LIGHT}
          width={pickerWidth}
          height={360}
          lazyLoadEmojis
          searchPlaceholder="Buscar emoticón..."
          categories={SPANISH_CATEGORIES}
          previewConfig={{ showPreview: false }}
          skinTonesDisabled={false}
          onEmojiClick={(emojiData: EmojiClickData) => {
            onSelectEmoji(emojiData.emoji);
          }}
        />
      ) : (
        <div className="h-[360px] flex flex-col">
          {/* Packs */}
          <div className="px-2.5 pt-2 pb-1.5 flex items-center gap-1 overflow-x-auto no-scrollbar border-b border-zinc-100 dark:border-zinc-800/80">
            {STICKER_PACKS.map((p) => {
              const active = pack === p;
              return (
                <button
                  key={p}
                  type="button"
                  onClick={() => setPack(p)}
                  className={`px-2.5 py-1 rounded-full text-[11px] font-semibold whitespace-nowrap transition-colors ${
                    active
                      ? 'text-white shadow-xs'
                      : 'bg-zinc-100 dark:bg-zinc-800 text-zinc-600 dark:text-zinc-300 hover:bg-zinc-200 dark:hover:bg-zinc-700'
                  }`}
                  style={active ? { backgroundColor: primaryColor } : undefined}
                >
                  {p}
                </button>
              );
            })}
          </div>

          {/* Grid de Stickers */}
          <div className="flex-1 overflow-y-auto p-3 grid grid-cols-3 gap-2.5">
            {visibleStickers.map((stk) => (
              <button
                key={stk.id}
                type="button"
                onClick={() => {
                  onSelectSticker(stk);
                  onClose();
                }}
                className="aspect-square rounded-2xl p-2 flex flex-col items-center justify-center text-center shadow-sm transition-transform hover:scale-105 active:scale-95"
                style={{
                  background: `linear-gradient(135deg, ${stk.bgFrom}, ${stk.bgTo})`,
                }}
                title={`Enviar sticker: ${stk.label}`}
              >
                <span className="text-3xl leading-none drop-shadow-xs">{stk.emoji}</span>
                <span className="mt-1.5 px-1.5 py-0.5 rounded-full bg-black/25 text-[10px] font-bold text-white leading-none truncate max-w-full">
                  {stk.label}
                </span>
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};
