import React, { useEffect, useRef, useState } from 'react';
import EmojiPicker, { Categories, Emoji, EmojiClickData, EmojiStyle, Theme } from 'emoji-picker-react';

function emojiToUnified(emoji: string): string {
  return Array.from(emoji)
    .map((ch) => ch.codePointAt(0)?.toString(16) || '')
    .filter((hex) => hex && hex !== 'fe0f')
    .join('-');
}

interface IosEmojiProps {
  emoji: string;
  size?: number;
}

export const IosEmoji: React.FC<IosEmojiProps> = ({ emoji, size = 18 }) => {
  const unified = emojiToUnified(emoji);
  if (!unified) return <span>{emoji}</span>;
  return <Emoji unified={unified} emojiStyle={EmojiStyle.APPLE} size={size} lazyLoad />;
};

interface IosEmojiPickerProps {
  onSelect: (emoji: string) => void;
  onClose: () => void;
}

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

export const IosEmojiPicker: React.FC<IosEmojiPickerProps> = ({ onSelect, onClose }) => {
  const wrapRef = useRef<HTMLDivElement | null>(null);
  const [isDark, setIsDark] = useState<boolean>(() =>
    typeof document !== 'undefined' ? document.documentElement.classList.contains('dark') : false
  );
  const [pickerWidth, setPickerWidth] = useState<number>(() =>
    typeof window !== 'undefined' ? Math.min(340, window.innerWidth - 24) : 340
  );

  useEffect(() => {
    const onResize = () => setPickerWidth(Math.min(340, window.innerWidth - 24));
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

  return (
    <div
      ref={wrapRef}
      className="absolute bottom-full left-2 sm:left-3 mb-2 z-40 rounded-2xl overflow-hidden shadow-2xl shadow-black/20 border border-zinc-200/80 dark:border-zinc-700/80"
    >
      <EmojiPicker
        emojiStyle={EmojiStyle.APPLE}
        theme={isDark ? Theme.DARK : Theme.LIGHT}
        width={pickerWidth}
        height={380}
        lazyLoadEmojis
        searchPlaceholder="Buscar emoji..."
        categories={SPANISH_CATEGORIES}
        previewConfig={{ showPreview: false }}
        skinTonesDisabled={false}
        onEmojiClick={(emojiData: EmojiClickData) => {
          onSelect(emojiData.emoji);
        }}
      />
    </div>
  );
};
