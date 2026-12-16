import React, { useState } from 'react';
import {
  BlockAdvancedOptions,
  BuilderViewport,
  StoriesBlockConfig,
  StoriesVisualStyle,
  StoryCircleItem,
  StorySlideItem,
  TextAlignOption,
} from '../../types/storeBuilder';
import { Product } from '../../types/catalog';
import { MediaGalleryModal } from '../media/MediaGalleryModal';
import type { InspectorTab } from './FloatingWidgetInspectorCard';
import {
  ArrowDown,
  ArrowUp,
  ChevronDown,
  ChevronUp,
  Image as ImageIcon,
  Monitor,
  Plus,
  RotateCcw,
  Smartphone,
  Tablet,
  Trash2,
} from 'lucide-react';

interface StoriesInspectorProps {
  block: StoriesBlockConfig;
  activeTab: InspectorTab;
  viewport: BuilderViewport;
  onChangeViewport: (vp: BuilderViewport) => void;
  products: Product[];
  onPatch: (partial: Partial<StoriesBlockConfig>) => void;
  renderDeviceVisibility: () => React.ReactNode;
  renderAdvanced: (
    value: BlockAdvancedOptions,
    onChange: (next: BlockAdvancedOptions) => void
  ) => React.ReactNode;
}

const TEXT_GRADIENTS: Array<{ label: string; value: string }> = [
  { label: 'Instagram', value: 'linear-gradient(135deg, #f43f5e 0%, #f59e0b 100%)' },
  { label: 'WhatsApp', value: 'linear-gradient(135deg, #075E54 0%, #128C7E 55%, #25D366 100%)' },
  { label: 'Telegram', value: 'linear-gradient(135deg, #1d4ed8 0%, #2AABEE 55%, #7c3aed 100%)' },
  { label: 'Nocturno', value: 'linear-gradient(135deg, #18181b 0%, #3f3f46 100%)' },
  { label: 'Fuego', value: 'linear-gradient(135deg, #b91c1c 0%, #ea580c 100%)' },
];

const ViewportTabs: React.FC<{
  viewport: BuilderViewport;
  onChange: (vp: BuilderViewport) => void;
}> = ({ viewport, onChange }) => (
  <div className="flex items-center justify-between gap-2 p-1 rounded-xl bg-[#0d0f15] border border-[#252836]">
    <span className="text-[10px] font-bold uppercase tracking-wider text-zinc-400 pl-2">
      Vista
    </span>
    <div className="flex items-center gap-1">
      {(
        [
          ['desktop', 'PC', Monitor],
          ['tablet', 'Tablet', Tablet],
          ['mobile', 'Móvil', Smartphone],
        ] as const
      ).map(([vp, label, Icon]) => {
        const active = viewport === vp;
        return (
          <button
            key={vp}
            type="button"
            onClick={() => onChange(vp)}
            className={`px-2 py-1 rounded-lg text-[10px] font-bold flex items-center gap-1 transition-colors ${
              active
                ? 'bg-rose-600 text-white'
                : 'text-zinc-400 hover:text-white hover:bg-[#1a1d28]'
            }`}
          >
            <Icon className="w-3 h-3" />
            <span>{label}</span>
          </button>
        );
      })}
    </div>
  </div>
);

export const ElementorStoriesInspector: React.FC<StoriesInspectorProps> = ({
  block,
  activeTab,
  viewport,
  onChangeViewport,
  products,
  onPatch,
  renderDeviceVisibility,
  renderAdvanced,
}) => {
  const [expandedStoryId, setExpandedStoryId] = useState<string | null>(
    block.stories[0]?.id ?? null
  );
  const [mediaTarget, setMediaTarget] = useState<
    | { kind: 'avatar'; storyId: string }
    | { kind: 'slide'; storyId: string; slideId: string }
    | null
  >(null);

  const vpSuffix =
    viewport === 'mobile' ? 'Mobile' : viewport === 'tablet' ? 'Tablet' : 'Desktop';

  const updateStory = (storyId: string, updater: (st: StoryCircleItem) => StoryCircleItem) => {
    onPatch({
      stories: block.stories.map(st => (st.id === storyId ? updater(st) : st)),
    });
  };

  const addStory = () => {
    const newId = `story-${Date.now()}`;
    const newStory: StoryCircleItem = {
      id: newId,
      name: `Historia ${block.stories.length + 1}`,
      avatarUrl:
        'https://images.unsplash.com/photo-1513104890138-7c749659a591?auto=format&fit=crop&w=400&q=80',
      badgeText: 'NUEVO',
      timestampLabel: 'Ahora',
      isHighlight: false,
      slides: [
        {
          id: `${newId}-s1`,
          mediaType: 'image',
          imageUrl:
            'https://images.unsplash.com/photo-1513104890138-7c749659a591?auto=format&fit=crop&w=900&q=85',
          headline: 'Nueva promoción activa',
          caption: 'Personaliza esta historia desde el panel del constructor.',
          durationSec: block.autoplaySeconds || 5,
          ctaLabel: '',
          actionType: 'none',
        },
      ],
    };
    onPatch({ stories: [...block.stories, newStory] });
    setExpandedStoryId(newId);
  };

  const removeStory = (storyId: string) => {
    onPatch({ stories: block.stories.filter(st => st.id !== storyId) });
    if (expandedStoryId === storyId) setExpandedStoryId(null);
  };

  const moveStory = (idx: number, dir: -1 | 1) => {
    const target = idx + dir;
    if (target < 0 || target >= block.stories.length) return;
    const next = [...block.stories];
    const [moved] = next.splice(idx, 1);
    next.splice(target, 0, moved);
    onPatch({ stories: next });
  };

  const addSlide = (storyId: string) => {
    const newSlide: StorySlideItem = {
      id: `slide-${Date.now()}`,
      mediaType: 'text',
      headline: 'Promo relámpago',
      caption: 'Disponible por tiempo limitado hoy.',
      bgGradient: TEXT_GRADIENTS[0].value,
      durationSec: block.autoplaySeconds || 5,
      ctaLabel: '',
      actionType: 'none',
    };
    updateStory(storyId, st => ({ ...st, slides: [...st.slides, newSlide] }));
  };

  const updateSlide = (
    storyId: string,
    slideId: string,
    partial: Partial<StorySlideItem>
  ) => {
    updateStory(storyId, st => ({
      ...st,
      slides: st.slides.map(sl => (sl.id === slideId ? { ...sl, ...partial } : sl)),
    }));
  };

  const removeSlide = (storyId: string, slideId: string) => {
    updateStory(storyId, st => ({
      ...st,
      slides: st.slides.length > 1 ? st.slides.filter(sl => sl.id !== slideId) : st.slides,
    }));
  };

  if (activeTab === 'advanced') {
    return <>{renderAdvanced(block.advanced, advanced => onPatch({ advanced }))}</>;
  }

  if (activeTab === 'style') {
    const sizeKey = `avatarSize${vpSuffix}` as
      | 'avatarSizeMobile'
      | 'avatarSizeTablet'
      | 'avatarSizeDesktop';
    const alignKey = `align${vpSuffix}` as 'alignMobile' | 'alignTablet' | 'alignDesktop';

    return (
      <div className="space-y-3.5">
        <ViewportTabs viewport={viewport} onChange={onChangeViewport} />

        <div>
          <label className="block text-[10px] font-bold uppercase text-zinc-400 mb-1.5">
            Tamaño de Círculos ({viewport === 'mobile' ? 'Móvil' : viewport === 'tablet' ? 'Tablet' : 'PC'})
          </label>
          <div className="grid grid-cols-3 gap-1.5">
            {(
              [
                ['sm', 'Pequeño'],
                ['md', 'Mediano'],
                ['lg', 'Grande'],
              ] as const
            ).map(([val, label]) => (
              <button
                key={val}
                type="button"
                onClick={() => onPatch({ [sizeKey]: val })}
                className={`py-1.5 rounded-lg text-[11px] font-bold border transition-colors ${
                  block[sizeKey] === val
                    ? 'bg-rose-600 border-rose-500 text-white'
                    : 'bg-[#161821] border-[#262938] text-zinc-300 hover:text-white'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        <div>
          <label className="block text-[10px] font-bold uppercase text-zinc-400 mb-1.5">
            Alineación ({viewport === 'mobile' ? 'Móvil' : viewport === 'tablet' ? 'Tablet' : 'PC'})
          </label>
          <div className="grid grid-cols-3 gap-1.5">
            {(
              [
                ['left', 'Izquierda'],
                ['center', 'Centro'],
                ['right', 'Derecha'],
              ] as Array<[TextAlignOption, string]>
            ).map(([val, label]) => (
              <button
                key={val}
                type="button"
                onClick={() => onPatch({ [alignKey]: val })}
                className={`py-1.5 rounded-lg text-[11px] font-bold border transition-colors ${
                  block[alignKey] === val
                    ? 'bg-rose-600 border-rose-500 text-white'
                    : 'bg-[#161821] border-[#262938] text-zinc-300 hover:text-white'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        <div className="grid grid-cols-2 gap-2">
          <div>
            <label className="block text-[10px] font-bold uppercase text-zinc-400 mb-1">
              Grosor Aro (px)
            </label>
            <input
              type="number"
              min={2}
              max={5}
              value={block.ringThicknessPx}
              onChange={e =>
                onPatch({
                  ringThicknessPx: Math.max(2, Math.min(5, Number(e.target.value) || 3)),
                })
              }
              className="w-full px-2.5 py-1.5 rounded-xl bg-[#161821] border border-[#262938] text-xs text-white"
            />
          </div>
          <div>
            <label className="block text-[10px] font-bold uppercase text-zinc-400 mb-1">
              Autoplay (seg)
            </label>
            <input
              type="number"
              min={2}
              max={15}
              value={block.autoplaySeconds}
              onChange={e =>
                onPatch({
                  autoplaySeconds: Math.max(2, Math.min(15, Number(e.target.value) || 5)),
                })
              }
              className="w-full px-2.5 py-1.5 rounded-xl bg-[#161821] border border-[#262938] text-xs text-white"
            />
          </div>
        </div>

        {/* Visual Toggles */}
        <div className="space-y-1.5 p-2.5 rounded-xl bg-[#11131b] border border-[#232736]">
          {(
            [
              ['showLabels', 'Mostrar nombres debajo'],
              ['showTimestamp', 'Mostrar hora / estado'],
              ['showCountBadge', 'Mostrar contador de slides'],
            ] as const
          ).map(([key, label]) => (
            <label
              key={key}
              className="flex items-center justify-between gap-2 text-xs text-zinc-300 cursor-pointer py-0.5"
            >
              <span>{label}</span>
              <input
                type="checkbox"
                checked={Boolean(block[key])}
                onChange={e => onPatch({ [key]: e.target.checked })}
                className="accent-rose-500 w-4 h-4 rounded"
              />
            </label>
          ))}
        </div>

        {/* Custom Colors */}
        <div className="space-y-2">
          <div className="flex items-center justify-between gap-2">
            <label className="text-[10px] font-bold uppercase text-zinc-400">
              Color de Aro Personalizado
            </label>
            {block.customRingColor && (
              <button
                type="button"
                onClick={() => onPatch({ customRingColor: '' })}
                className="text-[10px] text-rose-400 hover:underline flex items-center gap-1"
              >
                <RotateCcw className="w-3 h-3" />
                <span>Usar nativo</span>
              </button>
            )}
          </div>
          <div className="flex items-center gap-2">
            <input
              type="color"
              value={block.customRingColor || '#e1306c'}
              onChange={e => onPatch({ customRingColor: e.target.value })}
              className="w-9 h-8 rounded-lg bg-transparent border border-[#262938] cursor-pointer"
            />
            <input
              type="text"
              value={block.customRingColor || ''}
              placeholder="Vacío = degradado oficial"
              onChange={e => onPatch({ customRingColor: e.target.value })}
              className="flex-1 px-2.5 py-1.5 rounded-xl bg-[#161821] border border-[#262938] text-xs text-white"
            />
          </div>
        </div>

        <div className="grid grid-cols-2 gap-2">
          <div>
            <label className="block text-[10px] font-bold uppercase text-zinc-400 mb-1">
              Fondo Caja (opc.)
            </label>
            <div className="flex items-center gap-1.5">
              <input
                type="color"
                value={block.bgColor || '#11131b'}
                onChange={e => onPatch({ bgColor: e.target.value })}
                className="w-8 h-8 rounded-lg bg-transparent border border-[#262938] cursor-pointer"
              />
              {block.bgColor && (
                <button
                  type="button"
                  onClick={() => onPatch({ bgColor: '' })}
                  className="text-[10px] text-zinc-400 hover:text-white"
                >
                  Limpiar
                </button>
              )}
            </div>
          </div>
          <div>
            <label className="block text-[10px] font-bold uppercase text-zinc-400 mb-1">
              Borde Caja (px)
            </label>
            <input
              type="number"
              min={0}
              max={36}
              value={block.borderRadiusPx}
              onChange={e =>
                onPatch({ borderRadiusPx: Math.max(0, Number(e.target.value) || 0) })
              }
              className="w-full px-2.5 py-1.5 rounded-xl bg-[#161821] border border-[#262938] text-xs text-white"
            />
          </div>
        </div>
      </div>
    );
  }

  // CONTENT TAB
  const styleOptions: Array<{
    id: StoriesVisualStyle;
    label: string;
    desc: string;
    ringPreview: string;
  }> = [
    {
      id: 'instagram',
      label: 'Instagram',
      desc: 'Aro degradado',
      ringPreview: 'linear-gradient(45deg, #f09433, #dc2743, #bc1888)',
    },
    {
      id: 'whatsapp',
      label: 'WhatsApp',
      desc: 'Estado trazado',
      ringPreview: 'conic-gradient(#25D366 0 75deg, transparent 75deg 90deg, #25D366 90deg 165deg, transparent 165deg 180deg, #25D366 180deg 255deg, transparent 255deg 270deg, #25D366 270deg 345deg, transparent 345deg 360deg)',
    },
    {
      id: 'telegram',
      label: 'Telegram',
      desc: 'Aro azul/violeta',
      ringPreview: 'linear-gradient(135deg, #2AABEE, #3B82F6, #8B5CF6)',
    },
  ];

  return (
    <div className="space-y-4">
      {/* Platform Style Selector */}
      <div className="space-y-1.5">
        <label className="block text-[10px] font-bold uppercase tracking-wider text-zinc-400">
          Estilo de Historias / Estados
        </label>
        <div className="grid grid-cols-3 gap-1.5">
          {styleOptions.map(opt => {
            const active = block.visualStyle === opt.id;
            return (
              <button
                key={opt.id}
                type="button"
                onClick={() => onPatch({ visualStyle: opt.id })}
                className={`p-2 rounded-xl border text-center transition-all flex flex-col items-center gap-1.5 ${
                  active
                    ? 'bg-rose-500/15 border-rose-500 text-white shadow-sm'
                    : 'bg-[#161821] border-[#262938] text-zinc-400 hover:text-zinc-200'
                }`}
              >
                <span
                  className="w-8 h-8 rounded-full p-[2.5px] flex items-center justify-center"
                  style={{ background: opt.ringPreview }}
                >
                  <span className="w-full h-full rounded-full bg-[#161821] block" />
                </span>
                <span className="text-[11px] font-bold leading-none">{opt.label}</span>
                <span className="text-[9px] opacity-70 leading-none">{opt.desc}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Direct Device Visibility Controls (Mobile / Tablet / PC) */}
      <div className="p-2.5 rounded-xl bg-[#11131b] border border-[#232736]">
        {renderDeviceVisibility()}
      </div>

      {/* Section Title & Subtitle */}
      <div className="space-y-2">
        <div>
          <label className="block text-[10px] font-bold uppercase text-zinc-400 mb-1">
            Título del Bloque (opcional)
          </label>
          <input
            type="text"
            value={block.title || ''}
            onChange={e => onPatch({ title: e.target.value })}
            placeholder="Ej. Historias & Promos del Día"
            className="w-full px-3 py-2 rounded-xl bg-[#161821] border border-[#262938] text-xs text-white"
          />
        </div>
        <div>
          <label className="block text-[10px] font-bold uppercase text-zinc-400 mb-1">
            Subtítulo (opcional)
          </label>
          <input
            type="text"
            value={block.subtitle || ''}
            onChange={e => onPatch({ subtitle: e.target.value })}
            placeholder="Ej. Toca una historia para ver ofertas"
            className="w-full px-3 py-2 rounded-xl bg-[#161821] border border-[#262938] text-xs text-white"
          />
        </div>
      </div>

      {/* Stories List */}
      <div className="space-y-2">
        <div className="flex items-center justify-between">
          <span className="text-[10px] font-bold uppercase tracking-wider text-zinc-400">
            Historias ({block.stories.length})
          </span>
          <button
            type="button"
            onClick={addStory}
            className="px-2.5 py-1 rounded-lg bg-rose-600 hover:bg-rose-500 text-white text-[11px] font-bold flex items-center gap-1 transition-colors"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Nueva Historia</span>
          </button>
        </div>

        <div className="space-y-2">
          {block.stories.map((story, idx) => {
            const isOpen = expandedStoryId === story.id;
            return (
              <div
                key={story.id}
                className="rounded-xl border border-[#262938] bg-[#141722] overflow-hidden"
              >
                <div className="flex items-center justify-between gap-2 p-2">
                  <button
                    type="button"
                    onClick={() => setExpandedStoryId(isOpen ? null : story.id)}
                    className="flex items-center gap-2 min-w-0 flex-1 text-left"
                  >
                    <img
                      src={story.avatarUrl}
                      alt={story.name}
                      className="w-8 h-8 rounded-full object-cover border border-white/20 shrink-0"
                    />
                    <div className="min-w-0">
                      <span className="block text-xs font-bold text-white truncate">
                        {story.name || `Historia ${idx + 1}`}
                      </span>
                      <span className="block text-[10px] text-zinc-400">
                        {story.slides.length} {story.slides.length === 1 ? 'slide' : 'slides'}
                        {story.badgeText ? ` • ${story.badgeText}` : ''}
                      </span>
                    </div>
                  </button>

                  <div className="flex items-center gap-0.5 shrink-0">
                    <button
                      type="button"
                      disabled={idx === 0}
                      onClick={() => moveStory(idx, -1)}
                      className="p-1 rounded text-zinc-400 hover:text-white disabled:opacity-25"
                      title="Subir"
                    >
                      <ArrowUp className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      disabled={idx === block.stories.length - 1}
                      onClick={() => moveStory(idx, 1)}
                      className="p-1 rounded text-zinc-400 hover:text-white disabled:opacity-25"
                      title="Bajar"
                    >
                      <ArrowDown className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => removeStory(story.id)}
                      className="p-1 rounded text-zinc-400 hover:text-rose-400"
                      title="Eliminar historia"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setExpandedStoryId(isOpen ? null : story.id)}
                      className="p-1 rounded text-zinc-400 hover:text-white"
                    >
                      {isOpen ? (
                        <ChevronUp className="w-3.5 h-3.5" />
                      ) : (
                        <ChevronDown className="w-3.5 h-3.5" />
                      )}
                    </button>
                  </div>
                </div>

                {isOpen && (
                  <div className="p-2.5 pt-1 border-t border-[#232736] space-y-2.5 bg-[#0f111a]">
                    <div className="grid grid-cols-2 gap-2">
                      <div>
                        <label className="block text-[10px] text-zinc-400 mb-1">Nombre</label>
                        <input
                          type="text"
                          value={story.name}
                          onChange={e =>
                            updateStory(story.id, st => ({ ...st, name: e.target.value }))
                          }
                          className="w-full px-2.5 py-1.5 rounded-lg bg-[#161821] border border-[#262938] text-xs text-white"
                        />
                      </div>
                      <div>
                        <label className="block text-[10px] text-zinc-400 mb-1">
                          Badge (opc.)
                        </label>
                        <input
                          type="text"
                          value={story.badgeText || ''}
                          placeholder="NUEVO, LIVE, 2x1"
                          onChange={e =>
                            updateStory(story.id, st => ({ ...st, badgeText: e.target.value }))
                          }
                          className="w-full px-2.5 py-1.5 rounded-lg bg-[#161821] border border-[#262938] text-xs text-white"
                        />
                      </div>
                    </div>

                    <div className="grid grid-cols-2 gap-2 items-end">
                      <div>
                        <label className="block text-[10px] text-zinc-400 mb-1">
                          Hora / Estado
                        </label>
                        <input
                          type="text"
                          value={story.timestampLabel || ''}
                          placeholder="Hace 10 min"
                          onChange={e =>
                            updateStory(story.id, st => ({
                              ...st,
                              timestampLabel: e.target.value,
                            }))
                          }
                          className="w-full px-2.5 py-1.5 rounded-lg bg-[#161821] border border-[#262938] text-xs text-white"
                        />
                      </div>
                      <label className="flex items-center gap-2 text-[11px] text-zinc-300 cursor-pointer pb-1.5">
                        <input
                          type="checkbox"
                          checked={Boolean(story.isHighlight)}
                          onChange={e =>
                            updateStory(story.id, st => ({
                              ...st,
                              isHighlight: e.target.checked,
                            }))
                          }
                          className="accent-emerald-500 w-3.5 h-3.5"
                        />
                        <span>Aro destacado (Verde)</span>
                      </label>
                    </div>

                    <div>
                      <label className="block text-[10px] text-zinc-400 mb-1">
                        Imagen de Portada (Avatar)
                      </label>
                      <div className="flex items-center gap-1.5">
                        <input
                          type="text"
                          value={story.avatarUrl}
                          onChange={e =>
                            updateStory(story.id, st => ({ ...st, avatarUrl: e.target.value }))
                          }
                          className="flex-1 px-2.5 py-1.5 rounded-lg bg-[#161821] border border-[#262938] text-xs text-white"
                        />
                        <button
                          type="button"
                          onClick={() => setMediaTarget({ kind: 'avatar', storyId: story.id })}
                          className="px-2.5 py-1.5 rounded-lg bg-[#232738] hover:bg-[#2e3348] text-xs text-zinc-200 flex items-center gap-1 shrink-0"
                        >
                          <ImageIcon className="w-3.5 h-3.5" />
                          <span>Galería</span>
                        </button>
                      </div>
                    </div>

                    {/* Slides inside this Story */}
                    <div className="pt-1.5 border-t border-[#232736] space-y-2">
                      <div className="flex items-center justify-between">
                        <span className="text-[10px] font-bold uppercase text-zinc-400">
                          Diapositivas ({story.slides.length})
                        </span>
                        <button
                          type="button"
                          onClick={() => addSlide(story.id)}
                          className="px-2 py-0.5 rounded-md bg-white/10 hover:bg-white/15 text-[10px] font-bold text-white flex items-center gap-1"
                        >
                          <Plus className="w-3 h-3" />
                          <span>Agregar Slide</span>
                        </button>
                      </div>

                      {story.slides.map((slide, sIdx) => (
                        <div
                          key={slide.id}
                          className="p-2 rounded-lg bg-[#161821] border border-[#262938] space-y-2"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-[10px] font-bold text-rose-300">
                              Slide #{sIdx + 1}
                            </span>
                            <div className="flex items-center gap-1">
                              <select
                                value={slide.mediaType}
                                onChange={e =>
                                  updateSlide(story.id, slide.id, {
                                    mediaType: e.target.value as 'image' | 'text',
                                  })
                                }
                                className="px-2 py-0.5 rounded bg-[#0d0f15] border border-[#262938] text-[10px] text-white"
                              >
                                <option value="image">Foto / Imagen</option>
                                <option value="text">Tarjeta Texto</option>
                              </select>
                              {story.slides.length > 1 && (
                                <button
                                  type="button"
                                  onClick={() => removeSlide(story.id, slide.id)}
                                  className="p-1 text-zinc-400 hover:text-rose-400"
                                  title="Eliminar slide"
                                >
                                  <Trash2 className="w-3 h-3" />
                                </button>
                              )}
                            </div>
                          </div>

                          {slide.mediaType === 'image' ? (
                            <div className="flex items-center gap-1.5">
                              <input
                                type="text"
                                value={slide.imageUrl || ''}
                                placeholder="URL de imagen..."
                                onChange={e =>
                                  updateSlide(story.id, slide.id, { imageUrl: e.target.value })
                                }
                                className="flex-1 px-2 py-1 rounded bg-[#0d0f15] border border-[#262938] text-[11px] text-white"
                              />
                              <button
                                type="button"
                                onClick={() =>
                                  setMediaTarget({
                                    kind: 'slide',
                                    storyId: story.id,
                                    slideId: slide.id,
                                  })
                                }
                                className="px-2 py-1 rounded bg-[#232738] hover:bg-[#2e3348] text-[11px] text-zinc-200 shrink-0"
                              >
                                Galería
                              </button>
                            </div>
                          ) : (
                            <div className="flex items-center gap-1.5 flex-wrap">
                              {TEXT_GRADIENTS.map(g => (
                                <button
                                  key={g.label}
                                  type="button"
                                  onClick={() =>
                                    updateSlide(story.id, slide.id, { bgGradient: g.value })
                                  }
                                  title={g.label}
                                  className={`w-6 h-6 rounded-full border-2 ${
                                    slide.bgGradient === g.value
                                      ? 'border-white scale-110'
                                      : 'border-transparent opacity-75'
                                  }`}
                                  style={{ background: g.value }}
                                />
                              ))}
                            </div>
                          )}

                          <input
                            type="text"
                            value={slide.headline || ''}
                            placeholder="Titular de la historia"
                            onChange={e =>
                              updateSlide(story.id, slide.id, { headline: e.target.value })
                            }
                            className="w-full px-2 py-1 rounded bg-[#0d0f15] border border-[#262938] text-[11px] text-white"
                          />
                          <textarea
                            rows={2}
                            value={slide.caption || ''}
                            placeholder="Descripción corta..."
                            onChange={e =>
                              updateSlide(story.id, slide.id, { caption: e.target.value })
                            }
                            className="w-full px-2 py-1 rounded bg-[#0d0f15] border border-[#262938] text-[11px] text-white resize-none"
                          />

                          <div className="grid grid-cols-2 gap-1.5">
                            <div>
                              <label className="block text-[9px] text-zinc-400 mb-0.5">
                                Acción Botón
                              </label>
                              <select
                                value={slide.actionType}
                                onChange={e =>
                                  updateSlide(story.id, slide.id, {
                                    actionType: e.target.value as StorySlideItem['actionType'],
                                  })
                                }
                                className="w-full px-2 py-1 rounded bg-[#0d0f15] border border-[#262938] text-[11px] text-white"
                              >
                                <option value="none">Sin botón</option>
                                <option value="product">Abrir Producto</option>
                                <option value="url">Abrir Enlace</option>
                                <option value="whatsapp">WhatsApp</option>
                              </select>
                            </div>
                            <div>
                              <label className="block text-[9px] text-zinc-400 mb-0.5">
                                Duración (seg)
                              </label>
                              <input
                                type="number"
                                min={2}
                                max={15}
                                value={slide.durationSec}
                                onChange={e =>
                                  updateSlide(story.id, slide.id, {
                                    durationSec: Math.max(
                                      2,
                                      Math.min(15, Number(e.target.value) || 5)
                                    ),
                                  })
                                }
                                className="w-full px-2 py-1 rounded bg-[#0d0f15] border border-[#262938] text-[11px] text-white"
                              />
                            </div>
                          </div>

                          {slide.actionType !== 'none' && (
                            <div className="space-y-1.5 pt-1">
                              <input
                                type="text"
                                value={slide.ctaLabel || ''}
                                placeholder="Texto del botón (ej. Pedir ahora)"
                                onChange={e =>
                                  updateSlide(story.id, slide.id, { ctaLabel: e.target.value })
                                }
                                className="w-full px-2 py-1 rounded bg-[#0d0f15] border border-[#262938] text-[11px] text-white"
                              />
                              {slide.actionType === 'product' && (
                                <select
                                  value={slide.productId || ''}
                                  onChange={e =>
                                    updateSlide(story.id, slide.id, {
                                      productId: e.target.value,
                                    })
                                  }
                                  className="w-full px-2 py-1 rounded bg-[#0d0f15] border border-[#262938] text-[11px] text-white"
                                >
                                  <option value="">Selecciona un producto...</option>
                                  {products.map(p => (
                                    <option key={p.id} value={p.id}>
                                      {p.name}
                                    </option>
                                  ))}
                                </select>
                              )}
                              {slide.actionType === 'url' && (
                                <input
                                  type="text"
                                  value={slide.linkUrl || ''}
                                  placeholder="https://..."
                                  onChange={e =>
                                    updateSlide(story.id, slide.id, { linkUrl: e.target.value })
                                  }
                                  className="w-full px-2 py-1 rounded bg-[#0d0f15] border border-[#262938] text-[11px] text-white"
                                />
                              )}
                              {slide.actionType === 'whatsapp' && (
                                <div className="grid grid-cols-2 gap-1.5">
                                  <input
                                    type="text"
                                    value={slide.whatsappNumber || ''}
                                    placeholder="51999999999"
                                    onChange={e =>
                                      updateSlide(story.id, slide.id, {
                                        whatsappNumber: e.target.value,
                                      })
                                    }
                                    className="w-full px-2 py-1 rounded bg-[#0d0f15] border border-[#262938] text-[11px] text-white"
                                  />
                                  <input
                                    type="text"
                                    value={slide.whatsappMessage || ''}
                                    placeholder="Mensaje WhatsApp"
                                    onChange={e =>
                                      updateSlide(story.id, slide.id, {
                                        whatsappMessage: e.target.value,
                                      })
                                    }
                                    className="w-full px-2 py-1 rounded bg-[#0d0f15] border border-[#262938] text-[11px] text-white"
                                  />
                                </div>
                              )}
                            </div>
                          )}
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>

      <MediaGalleryModal
        isOpen={mediaTarget !== null}
        onClose={() => setMediaTarget(null)}
        onSelect={url => {
          if (!mediaTarget) return;
          if (mediaTarget.kind === 'avatar') {
            updateStory(mediaTarget.storyId, st => ({ ...st, avatarUrl: url }));
          } else {
            updateSlide(mediaTarget.storyId, mediaTarget.slideId, { imageUrl: url });
          }
          setMediaTarget(null);
        }}
      />
    </div>
  );
};
