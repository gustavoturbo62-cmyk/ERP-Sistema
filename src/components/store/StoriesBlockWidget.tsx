import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  StoriesBlockConfig,
  StoryCircleItem,
  BuilderViewport,
} from '../../types/storeBuilder';
import { Product } from '../../types/catalog';
import {
  ChevronLeft,
  ChevronRight,
  ExternalLink,
  MessageCircle,
  Pause,
  Play,
  ShoppingBag,
  Sparkles,
  X,
} from 'lucide-react';

interface StoriesBlockWidgetProps {
  block: StoriesBlockConfig;
  viewport: BuilderViewport;
  themeMode: 'dark' | 'light';
  accentColor: string;
  products: Product[];
  onSelectProduct: (prod: Product) => void;
  onCtaClick?: () => void;
}

const AVATAR_SIZE_PX: Record<'sm' | 'md' | 'lg', number> = {
  sm: 60,
  md: 76,
  lg: 92,
};

const WhatsAppSegmentedRing: React.FC<{
  size: number;
  thickness: number;
  segments: number;
  color: string;
}> = ({ size, thickness, segments, color }) => {
  const safeSegments = Math.max(1, Math.min(12, segments));
  const radius = (size - thickness) / 2;
  const circumference = 2 * Math.PI * radius;
  const gap = safeSegments > 1 ? 5 : 0;
  const dashLength = Math.max(4, circumference / safeSegments - gap);

  return (
    <svg
      width={size}
      height={size}
      viewBox={`0 0 ${size} ${size}`}
      className="absolute inset-0 -rotate-90 pointer-events-none"
      aria-hidden="true"
    >
      <circle
        cx={size / 2}
        cy={size / 2}
        r={radius}
        fill="none"
        stroke={color}
        strokeWidth={thickness}
        strokeLinecap="round"
        strokeDasharray={safeSegments === 1 ? undefined : `${dashLength} ${gap}`}
      />
    </svg>
  );
};

export const StoriesBlockWidget: React.FC<StoriesBlockWidgetProps> = ({
  block,
  viewport,
  themeMode,
  accentColor,
  products,
  onSelectProduct,
  onCtaClick,
}) => {
  const isLight = themeMode === 'light';
  const stories = useMemo(() => block.stories || [], [block.stories]);
  const [viewedIds, setViewedIds] = useState<Record<string, boolean>>({});
  const [viewerState, setViewerState] = useState<{
    storyIdx: number;
    slideIdx: number;
  } | null>(null);
  const [isPaused, setIsPaused] = useState(false);
  const [progress, setProgress] = useState(0);
  const scrollRef = useRef<HTMLDivElement | null>(null);

  const avatarSizeKey =
    viewport === 'mobile'
      ? block.avatarSizeMobile
      : viewport === 'tablet'
      ? block.avatarSizeTablet
      : block.avatarSizeDesktop;

  const align =
    viewport === 'mobile'
      ? block.alignMobile
      : viewport === 'tablet'
      ? block.alignTablet
      : block.alignDesktop;

  const outerSize = AVATAR_SIZE_PX[avatarSizeKey || 'md'];
  const ringThickness = Math.max(2, Math.min(5, block.ringThicknessPx || 3));
  const innerGap = 3;

  const activeStory: StoryCircleItem | null =
    viewerState && stories[viewerState.storyIdx] ? stories[viewerState.storyIdx] : null;
  const activeSlide =
    activeStory && viewerState ? activeStory.slides[viewerState.slideIdx] || activeStory.slides[0] : null;

  const markViewed = (storyId: string) => {
    setViewedIds(prev => (prev[storyId] ? prev : { ...prev, [storyId]: true }));
  };

  const openStory = (storyIdx: number) => {
    const target = stories[storyIdx];
    if (!target || target.slides.length === 0) return;
    setIsPaused(false);
    setProgress(0);
    setViewerState({ storyIdx, slideIdx: 0 });
    markViewed(target.id);
  };

  const closeViewer = () => {
    setViewerState(null);
    setIsPaused(false);
    setProgress(0);
  };

  const goNext = () => {
    setViewerState(prev => {
      if (!prev) return null;
      const curStory = stories[prev.storyIdx];
      if (!curStory) return null;
      if (prev.slideIdx + 1 < curStory.slides.length) {
        setProgress(0);
        return { storyIdx: prev.storyIdx, slideIdx: prev.slideIdx + 1 };
      }
      if (prev.storyIdx + 1 < stories.length) {
        const nextStory = stories[prev.storyIdx + 1];
        if (nextStory) markViewed(nextStory.id);
        setProgress(0);
        return { storyIdx: prev.storyIdx + 1, slideIdx: 0 };
      }
      return null;
    });
  };

  const goPrev = () => {
    setViewerState(prev => {
      if (!prev) return null;
      if (prev.slideIdx > 0) {
        setProgress(0);
        return { storyIdx: prev.storyIdx, slideIdx: prev.slideIdx - 1 };
      }
      if (prev.storyIdx > 0) {
        const prevStory = stories[prev.storyIdx - 1];
        setProgress(0);
        return {
          storyIdx: prev.storyIdx - 1,
          slideIdx: Math.max(0, (prevStory?.slides.length || 1) - 1),
        };
      }
      setProgress(0);
      return prev;
    });
  };

  // Auto-advance timer inside viewer
  useEffect(() => {
    if (!viewerState || !activeSlide || isPaused) return;
    const durationMs = Math.max(2, activeSlide.durationSec || block.autoplaySeconds || 5) * 1000;
    const stepMs = 50;
    const increment = (stepMs / durationMs) * 100;

    const timer = window.setInterval(() => {
      setProgress(prev => {
        if (prev + increment >= 100) {
          window.setTimeout(() => goNext(), 0);
          return 100;
        }
        return prev + increment;
      });
    }, stepMs);

    return () => window.clearInterval(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [viewerState?.storyIdx, viewerState?.slideIdx, isPaused, block.autoplaySeconds]);

  // Keyboard shortcuts when viewer is open
  useEffect(() => {
    if (!viewerState) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') closeViewer();
      else if (e.key === 'ArrowRight') goNext();
      else if (e.key === 'ArrowLeft') goPrev();
      else if (e.key === ' ') {
        e.preventDefault();
        setIsPaused(p => !p);
      }
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [viewerState]);

  const handleSlideCta = () => {
    if (!activeSlide) return;
    onCtaClick?.();
    if (activeSlide.actionType === 'product' && activeSlide.productId) {
      const found = products.find(p => p.id === activeSlide.productId);
      if (found) {
        closeViewer();
        onSelectProduct(found);
      }
      return;
    }
    if (activeSlide.actionType === 'url' && activeSlide.linkUrl) {
      window.open(activeSlide.linkUrl, '_blank', 'noopener,noreferrer');
      return;
    }
    if (activeSlide.actionType === 'whatsapp') {
      const digits = (activeSlide.whatsappNumber || '').replace(/\D/g, '');
      const msg = encodeURIComponent(activeSlide.whatsappMessage || 'Hola, vi esta historia en la tienda.');
      const url = digits ? `https://wa.me/${digits}?text=${msg}` : `https://wa.me/?text=${msg}`;
      window.open(url, '_blank', 'noopener,noreferrer');
    }
  };

  const getRingBackground = (story: StoryCircleItem, isViewed: boolean) => {
    if (isViewed) {
      return isLight ? '#d4d4d8' : '#3f3f46';
    }
    if (block.customRingColor?.trim()) {
      return block.customRingColor.trim();
    }
    if (block.visualStyle === 'instagram') {
      if (story.isHighlight) {
        return 'linear-gradient(135deg, #22c55e 0%, #16a34a 100%)';
      }
      return 'linear-gradient(45deg, #f09433 0%, #e6683c 25%, #dc2743 50%, #cc2366 75%, #bc1888 100%)';
    }
    if (block.visualStyle === 'telegram') {
      if (story.isHighlight) {
        return 'linear-gradient(135deg, #34d399 0%, #10b981 100%)';
      }
      return 'linear-gradient(135deg, #2AABEE 0%, #3B82F6 55%, #8B5CF6 100%)';
    }
    // WhatsApp fallback color
    return story.isHighlight ? '#10b981' : '#25D366';
  };

  const platformBadge =
    block.visualStyle === 'whatsapp'
      ? { label: 'Estados', color: '#25D366' }
      : block.visualStyle === 'telegram'
      ? { label: 'Historias', color: '#2AABEE' }
      : { label: 'Stories', color: '#e1306c' };

  const justifyClass =
    align === 'center'
      ? 'justify-center'
      : align === 'right'
      ? 'justify-end'
      : 'justify-start';

  const surfaceGapBg = block.bgColor?.trim() || (isLight ? '#ffffff' : '#09090b');

  return (
    <section
      style={{
        paddingTop: block.advanced.paddingTop,
        paddingBottom: block.advanced.paddingBottom,
        marginBottom: block.advanced.marginBottom,
      }}
      className="w-full"
    >
      <div
        style={{
          backgroundColor: block.bgColor?.trim() || undefined,
          color: block.textColor?.trim() || undefined,
          borderRadius: block.bgColor?.trim() ? `${block.borderRadiusPx || 20}px` : undefined,
        }}
        className={block.bgColor?.trim() ? 'p-4 sm:p-5 border border-white/10' : ''}
      >
        {(block.title?.trim() || block.subtitle?.trim()) && (
          <div
            className={`mb-3 flex flex-col gap-0.5 ${
              align === 'center'
                ? 'items-center text-center'
                : align === 'right'
                ? 'items-end text-right'
                : 'items-start text-left'
            }`}
          >
            {block.title?.trim() && (
              <div className="flex items-center gap-2">
                <h3
                  className={`text-sm sm:text-base font-black tracking-tight ${
                    block.textColor?.trim()
                      ? ''
                      : isLight
                      ? 'text-zinc-900'
                      : 'text-white'
                  }`}
                >
                  {block.title}
                </h3>
                <span
                  className="text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-full border"
                  style={{
                    color: platformBadge.color,
                    borderColor: `${platformBadge.color}44`,
                    backgroundColor: `${platformBadge.color}18`,
                  }}
                >
                  {platformBadge.label}
                </span>
              </div>
            )}
            {block.subtitle?.trim() && (
              <p
                className={`text-xs ${
                  block.textColor?.trim()
                    ? 'opacity-75'
                    : isLight
                    ? 'text-zinc-500'
                    : 'text-zinc-400'
                }`}
              >
                {block.subtitle}
              </p>
            )}
          </div>
        )}

        {stories.length === 0 ? (
          <div
            className={`rounded-2xl border border-dashed p-6 text-center text-xs ${
              isLight
                ? 'border-zinc-300 text-zinc-500 bg-zinc-50'
                : 'border-zinc-800 text-zinc-400 bg-zinc-900/40'
            }`}
          >
            Agrega historias desde el panel del constructor para mostrarlas aquí.
          </div>
        ) : (
          <div
            ref={scrollRef}
            className={`flex items-start gap-3.5 sm:gap-4 overflow-x-auto pb-2 pt-1 px-0.5 no-scrollbar ${justifyClass}`}
            style={{ scrollbarWidth: 'none' }}
          >
            {stories.map((story, idx) => {
              const isViewed = Boolean(viewedIds[story.id]);
              const ringBg = getRingBackground(story, isViewed);
              const slideCount = story.slides.length;
              const isLiveBadge = story.badgeText?.trim().toUpperCase() === 'LIVE';

              return (
                <button
                  key={story.id}
                  type="button"
                  onClick={() => openStory(idx)}
                  className="group/story flex flex-col items-center shrink-0 focus:outline-none"
                  style={{ width: `${Math.max(72, outerSize + 10)}px` }}
                >
                  <div
                    className="relative flex items-center justify-center rounded-full transition-transform duration-200 group-hover/story:scale-[1.05] group-active/story:scale-95"
                    style={{
                      width: `${outerSize}px`,
                      height: `${outerSize}px`,
                      padding:
                        block.visualStyle === 'whatsapp'
                          ? `${ringThickness + innerGap}px`
                          : `${ringThickness}px`,
                      background: block.visualStyle === 'whatsapp' ? 'transparent' : ringBg,
                    }}
                  >
                    {block.visualStyle === 'whatsapp' && (
                      <WhatsAppSegmentedRing
                        size={outerSize}
                        thickness={ringThickness}
                        segments={slideCount}
                        color={
                          isViewed
                            ? isLight
                              ? '#a1a1aa'
                              : '#52525b'
                            : block.customRingColor?.trim() ||
                              (story.isHighlight ? '#10b981' : '#25D366')
                        }
                      />
                    )}

                    <div
                      className="w-full h-full rounded-full overflow-hidden flex items-center justify-center"
                      style={{
                        padding: block.visualStyle === 'whatsapp' ? '0px' : `${innerGap}px`,
                        backgroundColor:
                          block.visualStyle === 'whatsapp' ? 'transparent' : surfaceGapBg,
                      }}
                    >
                      <img
                        src={story.avatarUrl}
                        alt={story.name}
                        loading="lazy"
                        className="w-full h-full object-cover rounded-full"
                      />
                    </div>

                    {/* Slide count pill (Telegram / WhatsApp / optional) */}
                    {block.showCountBadge && slideCount > 1 && (
                      <span
                        className="absolute -top-0.5 -right-0.5 min-w-[20px] h-5 px-1 rounded-full text-[10px] font-black flex items-center justify-center shadow-md border-2"
                        style={{
                          backgroundColor:
                            block.visualStyle === 'whatsapp'
                              ? '#25D366'
                              : block.visualStyle === 'telegram'
                              ? '#2AABEE'
                              : '#e1306c',
                          color: '#ffffff',
                          borderColor: surfaceGapBg,
                        }}
                      >
                        {slideCount}
                      </span>
                    )}

                    {/* Bottom badge (LIVE, NUEVO, 2x1, etc.) */}
                    {story.badgeText?.trim() && (
                      <span
                        className="absolute -bottom-1.5 left-1/2 -translate-x-1/2 px-2 py-0.5 rounded-full text-[9px] font-black uppercase tracking-wider shadow-md whitespace-nowrap border-2"
                        style={{
                          backgroundColor: isLiveBadge
                            ? '#e11d48'
                            : block.visualStyle === 'whatsapp'
                            ? '#00A884'
                            : block.visualStyle === 'telegram'
                            ? '#2AABEE'
                            : accentColor || '#e1306c',
                          color: '#ffffff',
                          borderColor: surfaceGapBg,
                        }}
                      >
                        {story.badgeText}
                      </span>
                    )}
                  </div>

                  {block.showLabels && (
                    <span
                      className={`mt-2.5 text-[11px] font-bold leading-tight text-center line-clamp-1 w-full transition-colors ${
                        block.textColor?.trim()
                          ? ''
                          : isViewed
                          ? isLight
                            ? 'text-zinc-500'
                            : 'text-zinc-400'
                          : isLight
                          ? 'text-zinc-900'
                          : 'text-zinc-100'
                      }`}
                    >
                      {story.name}
                    </span>
                  )}

                  {block.showTimestamp && story.timestampLabel?.trim() && (
                    <span
                      className={`text-[10px] leading-tight text-center line-clamp-1 w-full ${
                        block.textColor?.trim()
                          ? 'opacity-65'
                          : isLight
                          ? 'text-zinc-500'
                          : 'text-zinc-500'
                      }`}
                    >
                      {story.timestampLabel}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        )}
      </div>

      {/* Fullscreen Interactive Story Viewer */}
      {viewerState &&
        activeStory &&
        activeSlide &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            className="fixed inset-0 z-[120] bg-black/90 backdrop-blur-md flex items-center justify-center p-2 sm:p-6 select-none"
            onClick={closeViewer}
            role="dialog"
            aria-modal="true"
            aria-label={`Historia: ${activeStory.name}`}
          >
            {/* Desktop Prev Arrow */}
            <button
              type="button"
              onClick={e => {
                e.stopPropagation();
                goPrev();
              }}
              aria-label="Historia anterior"
              className="hidden sm:flex items-center justify-center w-11 h-11 rounded-full bg-white/10 hover:bg-white/20 text-white mr-4 transition-colors shrink-0 whitespace-nowrap"
            >
              <ChevronLeft className="w-6 h-6" />
            </button>

            {/* Story Frame (9:16 mobile aspect) */}
            <div
              onClick={e => e.stopPropagation()}
              className="relative w-full max-w-[400px] h-[min(86vh,720px)] rounded-3xl overflow-hidden bg-zinc-950 shadow-2xl border border-white/15 flex flex-col"
            >
              {/* Slide Media / Background */}
              {activeSlide.mediaType === 'image' && activeSlide.imageUrl ? (
                <>
                  <img
                    src={activeSlide.imageUrl}
                    alt={activeSlide.headline || activeStory.name}
                    className="absolute inset-0 w-full h-full object-cover"
                  />
                  <div className="absolute inset-0 bg-gradient-to-b from-black/65 via-black/10 to-black/80 pointer-events-none" />
                </>
              ) : (
                <div
                  className="absolute inset-0 flex flex-col items-center justify-center p-8 text-center"
                  style={{
                    background:
                      activeSlide.bgGradient ||
                      (block.visualStyle === 'whatsapp'
                        ? 'linear-gradient(135deg, #075E54 0%, #128C7E 55%, #25D366 100%)'
                        : block.visualStyle === 'telegram'
                        ? 'linear-gradient(135deg, #1d4ed8 0%, #2AABEE 55%, #7c3aed 100%)'
                        : 'linear-gradient(135deg, #f43f5e 0%, #f59e0b 100%)'),
                  }}
                >
                  <Sparkles className="w-8 h-8 text-white/80 mb-3" />
                  {activeSlide.headline && (
                    <h4 className="text-2xl sm:text-3xl font-black text-white leading-tight drop-shadow">
                      {activeSlide.headline}
                    </h4>
                  )}
                  {activeSlide.caption && (
                    <p className="mt-3 text-sm sm:text-base text-white/90 leading-relaxed max-w-xs">
                      {activeSlide.caption}
                    </p>
                  )}
                </div>
              )}

              {/* Tap Navigation Zones */}
              <div className="absolute inset-0 z-10 flex">
                <div
                  className="w-[35%] h-full cursor-pointer"
                  onClick={goPrev}
                  title="Anterior"
                />
                <div
                  className="w-[65%] h-full cursor-pointer"
                  onClick={goNext}
                  title="Siguiente"
                />
              </div>

              {/* Top Progress Bars + Header */}
              <div className="relative z-20 p-3.5 space-y-2.5">
                <div className="flex items-center gap-1">
                  {activeStory.slides.map((s, sIdx) => {
                    const fillPct =
                      sIdx < viewerState.slideIdx
                        ? 100
                        : sIdx === viewerState.slideIdx
                        ? progress
                        : 0;
                    return (
                      <div
                        key={s.id}
                        className="flex-1 h-1 rounded-full bg-white/30 overflow-hidden"
                      >
                        <div
                          className="h-full rounded-full transition-[width] duration-75"
                          style={{
                            width: `${fillPct}%`,
                            backgroundColor:
                              block.visualStyle === 'whatsapp'
                                ? '#25D366'
                                : block.visualStyle === 'telegram'
                                ? '#38bdf8'
                                : '#ffffff',
                          }}
                        />
                      </div>
                    );
                  })}
                </div>

                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <img
                      src={activeStory.avatarUrl}
                      alt={activeStory.name}
                      className="w-9 h-9 rounded-full object-cover border border-white/40 shrink-0"
                    />
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        <span className="text-sm font-bold text-white truncate">
                          {activeStory.name}
                        </span>
                        {activeStory.badgeText?.trim() && (
                          <span className="px-1.5 py-0.5 rounded-full text-[9px] font-black uppercase bg-white/20 text-white whitespace-nowrap shrink-0">
                            {activeStory.badgeText}
                          </span>
                        )}
                      </div>
                      {activeStory.timestampLabel?.trim() && (
                        <span className="block text-[11px] text-white/75 truncate">
                          {activeStory.timestampLabel}
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => setIsPaused(p => !p)}
                      aria-label={isPaused ? 'Reanudar' : 'Pausar'}
                      className="w-8 h-8 rounded-full bg-black/40 hover:bg-black/65 text-white flex items-center justify-center transition-colors shrink-0 whitespace-nowrap"
                    >
                      {isPaused ? <Play className="w-4 h-4" /> : <Pause className="w-4 h-4" />}
                    </button>
                    <button
                      type="button"
                      onClick={closeViewer}
                      aria-label="Cerrar historia"
                      className="w-8 h-8 rounded-full bg-black/40 hover:bg-black/65 text-white flex items-center justify-center transition-colors shrink-0 whitespace-nowrap"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              </div>

              {/* Bottom Caption & CTA */}
              <div className="relative z-20 mt-auto p-5 space-y-3">
                {activeSlide.mediaType === 'image' &&
                  (activeSlide.headline?.trim() || activeSlide.caption?.trim()) && (
                    <div className="space-y-1">
                      {activeSlide.headline?.trim() && (
                        <h4 className="text-xl font-black text-white leading-tight drop-shadow">
                          {activeSlide.headline}
                        </h4>
                      )}
                      {activeSlide.caption?.trim() && (
                        <p className="text-sm text-white/90 leading-snug drop-shadow">
                          {activeSlide.caption}
                        </p>
                      )}
                    </div>
                  )}

                {activeSlide.actionType !== 'none' && activeSlide.ctaLabel?.trim() && (
                  <button
                    type="button"
                    onClick={handleSlideCta}
                    className="w-full py-3 px-4 rounded-2xl font-bold text-sm text-white shadow-lg flex items-center justify-center gap-2 transition-transform active:scale-95 whitespace-nowrap shrink-0"
                    style={{
                      background:
                        activeSlide.actionType === 'whatsapp'
                          ? '#25D366'
                          : block.visualStyle === 'telegram'
                          ? 'linear-gradient(135deg, #2AABEE 0%, #3B82F6 100%)'
                          : accentColor || '#e11d48',
                    }}
                  >
                    {activeSlide.actionType === 'product' && <ShoppingBag className="w-4 h-4 shrink-0" />}
                    {activeSlide.actionType === 'whatsapp' && (
                      <MessageCircle className="w-4 h-4 shrink-0" />
                    )}
                    {activeSlide.actionType === 'url' && <ExternalLink className="w-4 h-4 shrink-0" />}
                    <span>{activeSlide.ctaLabel}</span>
                  </button>
                )}
              </div>
            </div>

            {/* Desktop Next Arrow */}
            <button
              type="button"
              onClick={e => {
                e.stopPropagation();
                goNext();
              }}
              aria-label="Siguiente historia"
              className="hidden sm:flex items-center justify-center w-11 h-11 rounded-full bg-white/10 hover:bg-white/20 text-white ml-4 transition-colors shrink-0 whitespace-nowrap"
            >
              <ChevronRight className="w-6 h-6" />
            </button>
          </div>,
          document.body
        )}
    </section>
  );
};
