import React, { useState, useEffect, useRef, useMemo } from 'react';
import { Product, ProductCategoryItem } from '../../types/catalog';
import {
  SliderBlockConfig,
  CategoriesBlockConfig,
  ProductGridBlockConfig,
  SearchBarBlockConfig,
  PromoStripBlockConfig,
  TextBlockConfig,
  ParagraphBlockConfig,
  VideoBlockConfig,
  ImageBlockConfig,
  ButtonBlockConfig,
  ColumnsBlockConfig,
  SpacerBlockConfig,
  FaqBlockConfig,
  CountdownBlockConfig,
  LeadFormBlockConfig,
  StoreBlock,
  BlockShadowSize,
  BuilderViewport,
  StoreAnimationType,
} from '../../types/storeBuilder';
import { StoriesBlockWidget } from './StoriesBlockWidget';
import {
  ChevronLeft,
  ChevronRight,
  ChevronDown,
  Search,
  Plus,
  Eye,
  Sparkles,
  CheckCircle2,
  ArrowRight,
  ShoppingBag,
  Phone,
  ExternalLink,
  Play,
  ImageIcon,
  Clock,
  Send,
} from 'lucide-react';
import { CategoryIconBadge } from '../common/CategoryIconBadge';

export interface StoreCategoryDef {
  id: string;
  label: string;
  icon: string;
  iconType?: 'svg' | 'image' | 'emoji';
  iconSvg?: string;
  iconImageUrl?: string;
  iconColor?: string;
  iconBgColor?: string;
  bannerImg: string;
}

export const STORE_CATEGORIES: StoreCategoryDef[] = [
  {
    id: 'todos',
    label: 'Todos',
    icon: '✨',
    bannerImg: 'https://images.unsplash.com/photo-1513104890138-7c749659a591?auto=format&fit=crop&w=400&q=80',
  },
  {
    id: 'pizzas',
    label: 'Pizzas Artesanales',
    icon: '🍕',
    bannerImg: 'https://images.unsplash.com/photo-1628840042765-356cda07504e?auto=format&fit=crop&w=400&q=80',
  },
  {
    id: 'combos',
    label: 'Combos & Promos',
    icon: '🔥',
    bannerImg: 'https://images.unsplash.com/photo-1544982503-9f984c14501a?auto=format&fit=crop&w=400&q=80',
  },
  {
    id: 'entradas',
    label: 'Entradas & Alitas',
    icon: '🥖',
    bannerImg: 'https://images.unsplash.com/photo-1573140247632-f8fd74997d5c?auto=format&fit=crop&w=400&q=80',
  },
  {
    id: 'bebidas',
    label: 'Bebidas Heladas',
    icon: '🥤',
    bannerImg: 'https://images.unsplash.com/photo-1622483767028-3f66f32aef97?auto=format&fit=crop&w=400&q=80',
  },
  {
    id: 'postres',
    label: 'Postres',
    icon: '🍰',
    bannerImg: 'https://images.unsplash.com/photo-1571877227200-a0d98ea607e9?auto=format&fit=crop&w=400&q=80',
  },
];

export function getStoreCategories(): StoreCategoryDef[] {
  const todosCategory: StoreCategoryDef = {
    id: 'todos',
    label: 'Todos',
    icon: '✨',
    bannerImg: 'https://images.unsplash.com/photo-1513104890138-7c749659a591?auto=format&fit=crop&w=400&q=80',
  };
  try {
    const raw = localStorage.getItem('kh_product_categories_v1');
    if (raw !== null) {
      const parsed: ProductCategoryItem[] = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        if (parsed.length === 0) {
          return [todosCategory];
        }
        return [
          todosCategory,
          ...parsed.map((c) => {
            const fallback = STORE_CATEGORIES.find((sc) => sc.id === c.id);
            return {
              id: c.id,
              label: c.name,
              icon: c.icon ?? (c.iconType ? '' : fallback?.icon || ''),
              iconType: c.iconType,
              iconSvg: c.iconSvg,
              iconImageUrl: c.iconImageUrl,
              iconColor: c.iconColor,
              iconBgColor: c.iconBgColor,
              bannerImg:
                c.imageUrl ||
                fallback?.bannerImg ||
                'https://images.unsplash.com/photo-1513104890138-7c749659a591?auto=format&fit=crop&w=400&q=80',
            };
          }),
        ];
      }
    }
  } catch {
    // fallback
  }
  return STORE_CATEGORIES;
}

export function getAnimationClass(anim: StoreAnimationType): string {
  switch (anim) {
    case 'fade-in':
      return 'animate-in fade-in duration-500';
    case 'slide-up':
      return 'animate-in fade-in slide-in-from-bottom-3 duration-500';
    case 'zoom-in':
      return 'animate-in fade-in zoom-in-95 duration-500';
    default:
      return '';
  }
}

/* ============================================================================
   0. PROGRESSIVE STORE IMAGE (Zero abrupt pop-in + instant cache detection)
   ============================================================================ */
interface ProgressiveStoreImageProps {
  src: string;
  alt: string;
  className?: string;
  isLightTheme?: boolean;
  lazyLoad?: boolean;
  fetchPriority?: 'high' | 'low';
  width?: number;
  height?: number;
}

export const ProgressiveStoreImage: React.FC<ProgressiveStoreImageProps> = ({
  src,
  alt,
  className = '',
  isLightTheme = false,
  lazyLoad = true,
  fetchPriority,
  width,
  height,
}) => {
  const imgRef = useRef<HTMLImageElement>(null);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    const el = imgRef.current;
    if (el && el.complete && el.naturalWidth > 0) {
      setLoaded(true);
    } else {
      setLoaded(false);
    }
  }, [src]);

  return (
    <>
      {!loaded && (
        <span
          aria-hidden="true"
          className={`absolute inset-0 animate-pulse pointer-events-none ${
            isLightTheme ? 'bg-zinc-200/80' : 'bg-neutral-800/80'
          }`}
        />
      )}
      <img
        ref={imgRef}
        src={src}
        alt={alt}
        width={width}
        height={height}
        loading={lazyLoad ? 'lazy' : 'eager'}
        {...(fetchPriority ? { fetchPriority } : {})}
        decoding="async"
        onLoad={() => setLoaded(true)}
        onError={() => setLoaded(true)}
        className={`${className} transition-[opacity,filter,transform] duration-300 ease-out ${
          loaded ? 'opacity-100 blur-0 scale-100' : 'opacity-0 blur-md scale-[1.03]'
        }`}
      />
    </>
  );
};

/* ============================================================================
   1. SLIDER WIDGET (Native Scroll-Snap + Accessible Controls + 3-View Images)
   ============================================================================ */
interface StoreSliderWidgetProps {
  block: SliderBlockConfig;
  viewport: BuilderViewport;
  isLightTheme: boolean;
  accentColor: string;
  autoButtonContrast?: boolean;
  products: Product[];
  onSelectProduct: (product: Product) => void;
  isHero?: boolean;
}

export const StoreSliderWidget: React.FC<StoreSliderWidgetProps> = ({
  block,
  viewport,
  isLightTheme,
  accentColor,
  autoButtonContrast = false,
  products,
  onSelectProduct,
  isHero = false,
}) => {
  const trackRef = useRef<HTMLDivElement>(null);
  const pendingTargetRef = useRef<number | null>(null);
  const settledIdxRef = useRef<number>(0);

  const [activeIdx, setActiveIdx] = useState(0);
  const [settledAnnouncement, setSettledAnnouncement] = useState('');
  const [isPaused, setIsPaused] = useState(false);

  const slides = block.slides;

  const resolvedHeight =
    viewport === 'mobile'
      ? block.heightMobile
      : viewport === 'tablet'
      ? block.heightTablet
      : block.heightDesktop;

  const resolvedWidth =
    viewport === 'mobile'
      ? block.widthMobile
      : viewport === 'tablet'
      ? block.widthTablet
      : block.widthDesktop;

  const resolvedSliderCols = Math.max(
    1,
    viewport === 'mobile'
      ? block.columnsMobile || 1
      : viewport === 'tablet'
      ? block.columnsTablet || 1
      : block.columnsDesktop || 1
  );

  const sliderStyle = block.visualStyle || 'classic';

  const scrollToSlide = (targetIndex: number) => {
    const track = trackRef.current;
    if (!track || slides.length === 0) return;
    const bounded = ((targetIndex % slides.length) + slides.length) % slides.length;
    const slideEl = track.children[bounded] as HTMLElement | undefined;
    if (!slideEl) return;

    pendingTargetRef.current = bounded;
    setActiveIdx(bounded);

    const trackCenter = track.scrollLeft + track.clientWidth / 2;
    const slideCenter = slideEl.offsetLeft + slideEl.offsetWidth / 2;
    const delta = slideCenter - trackCenter;
    track.scrollBy({ left: delta });
  };

  // Wire scroll (rAF-throttled live marker) + scrollend / debounced scroll settle
  useEffect(() => {
    const track = trackRef.current;
    if (!track || slides.length <= 1) return;

    let rafId = 0;
    let debounceTimer: ReturnType<typeof setTimeout> | null = null;
    const supportsScrollEnd = 'onscrollend' in window;

    const findNearestIndex = () => {
      const center = track.scrollLeft + track.clientWidth / 2;
      let bestIdx = 0;
      let bestDist = Infinity;
      for (let i = 0; i < track.children.length; i += 1) {
        const el = track.children[i] as HTMLElement;
        const elCenter = el.offsetLeft + el.offsetWidth / 2;
        const dist = Math.abs(elCenter - center);
        if (dist < bestDist) {
          bestDist = dist;
          bestIdx = i;
        }
      }
      return bestIdx;
    };

    const handleSettle = () => {
      pendingTargetRef.current = null;
      const nearest = findNearestIndex();
      setActiveIdx(nearest);
      if (nearest !== settledIdxRef.current) {
        settledIdxRef.current = nearest;
        setSettledAnnouncement(`Diapositiva ${nearest + 1} de ${slides.length}`);
      }
    };

    const handleScroll = () => {
      if (pendingTargetRef.current === null && !rafId) {
        rafId = window.requestAnimationFrame(() => {
          rafId = 0;
          const nearest = findNearestIndex();
          setActiveIdx(prev => (prev === nearest ? prev : nearest));
        });
      }
      if (!supportsScrollEnd) {
        if (debounceTimer) clearTimeout(debounceTimer);
        debounceTimer = setTimeout(handleSettle, 140);
      }
    };

    track.addEventListener('scroll', handleScroll, { passive: true });
    if (supportsScrollEnd) {
      track.addEventListener('scrollend', handleSettle);
    }

    return () => {
      if (rafId) window.cancelAnimationFrame(rafId);
      if (debounceTimer) clearTimeout(debounceTimer);
      track.removeEventListener('scroll', handleScroll);
      if (supportsScrollEnd) {
        track.removeEventListener('scrollend', handleSettle);
      }
    };
  }, [slides.length]);

  // Autoplay loop
  useEffect(() => {
    if (!block.autoplay || isPaused || slides.length <= 1) return;
    const ms = Math.max(2, block.autoplaySpeedSec || 5) * 1000;
    const id = setInterval(() => {
      const base = pendingTargetRef.current ?? activeIdx;
      scrollToSlide((base + 1) % slides.length);
    }, ms);
    return () => clearInterval(id);
  }, [block.autoplay, block.autoplaySpeedSec, isPaused, slides.length, activeIdx]);

  if (slides.length === 0) return null;

  const handleSlideTrigger = (slide: SliderBlockConfig['slides'][number]) => {
    if (slide.actionType === 'product' && slide.productId) {
      const targetProd = products.find(p => p.id === slide.productId);
      if (targetProd) {
        onSelectProduct(targetProd);
      }
    } else if (slide.actionType === 'url' && slide.linkUrl) {
      window.open(slide.linkUrl, '_blank', 'noopener,noreferrer');
    }
  };

  return (
    <section
      aria-roledescription="carousel"
      aria-label={block.title || 'Destacados promocionales'}
      style={{
        paddingTop: `${block.advanced.paddingTop}px`,
        paddingBottom: `${block.advanced.paddingBottom}px`,
        marginBottom: `${block.advanced.marginBottom}px`,
      }}
      className={getAnimationClass(block.advanced.animation)}
      onMouseEnter={() => setIsPaused(true)}
      onMouseLeave={() => setIsPaused(false)}
      onFocus={() => setIsPaused(true)}
      onBlur={() => setIsPaused(false)}
    >
      {block.title && (
        <h3
          className={`text-lg sm:text-xl font-black mb-3 tracking-tight ${
            isLightTheme ? 'text-zinc-900' : 'text-white'
          }`}
        >
          {block.title}
        </h3>
      )}

      <div
        className="relative mx-auto overflow-hidden shadow-xl"
        style={{
          width: resolvedWidth || '100%',
          maxWidth: '100%',
          borderRadius: `${block.borderRadiusPx ?? 20}px`,
        }}
      >
        {/* Previous / Next Controls placed BEFORE track in DOM order */}
        {block.showArrows && slides.length > 1 && (
          <div className="pointer-events-none absolute inset-0 z-20 flex items-center justify-between px-3 sm:px-4">
            <button
              type="button"
              aria-label="Diapositiva anterior"
              onClick={() => {
                const base = pendingTargetRef.current ?? activeIdx;
                scrollToSlide(base - 1);
              }}
              className="pointer-events-auto h-9 w-9 sm:h-10 sm:w-10 rounded-full bg-white/85 text-zinc-900 border border-zinc-200/80 shadow-md flex items-center justify-center transition-transform active:scale-95 focus-visible:outline focus-visible:outline-2 focus-visible:outline-amber-400"
              style={{ touchAction: 'manipulation' }}
            >
              <ChevronLeft className="h-5 w-5" />
            </button>

            <button
              type="button"
              aria-label="Diapositiva siguiente"
              onClick={() => {
                const base = pendingTargetRef.current ?? activeIdx;
                scrollToSlide(base + 1);
              }}
              className="pointer-events-auto h-9 w-9 sm:h-10 sm:w-10 rounded-full bg-white/85 text-zinc-900 border border-zinc-200/80 shadow-md flex items-center justify-center transition-transform active:scale-95 focus-visible:outline focus-visible:outline-2 focus-visible:outline-amber-400"
              style={{ touchAction: 'manipulation' }}
            >
              <ChevronRight className="h-5 w-5" />
            </button>
          </div>
        )}

        {/* Scroll-Snap Track */}
        <div
          ref={trackRef}
          tabIndex={0}
          role="group"
          aria-label="Diapositivas"
          style={{ gap: resolvedSliderCols > 1 ? '14px' : '0px' }}
          className="store-carousel-track w-full focus-visible:outline focus-visible:outline-2 focus-visible:outline-amber-400"
        >
          {slides.map((slide, idx) => {
            const imgSrc =
              viewport === 'mobile'
                ? slide.imageMobile || slide.imageTablet || slide.imageDesktop
                : viewport === 'tablet'
                ? slide.imageTablet || slide.imageDesktop
                : slide.imageDesktop || slide.imageTablet || slide.imageMobile;

            const isClickable =
              (slide.actionType === 'product' && Boolean(slide.productId)) ||
              (slide.actionType === 'url' && Boolean(slide.linkUrl));

            const linkedProduct =
              slide.actionType === 'product' && slide.productId
                ? products.find(p => p.id === slide.productId)
                : undefined;

            const slideBasis =
              resolvedSliderCols > 1
                ? `calc((100% - ${(resolvedSliderCols - 1) * 14}px) / ${resolvedSliderCols})`
                : '100%';

            const showSlideTexts = !slide.hideTexts;
            const showSlideButton =
              !slide.hideButton && Boolean(slide.ctaLabel?.trim()) && isClickable;
            const hasOverlayContent =
              (showSlideTexts && Boolean(slide.badge || slide.headline || slide.subheadline)) ||
              showSlideButton;

            return (
              <div
                key={slide.id}
                role={isClickable ? 'button' : 'group'}
                tabIndex={isClickable ? 0 : undefined}
                aria-roledescription="slide"
                aria-label={`${idx + 1} de ${slides.length}${slide.headline ? `: ${slide.headline}` : ''}`}
                onClick={() => {
                  if (isClickable) {
                    handleSlideTrigger(slide);
                  }
                }}
                onKeyDown={e => {
                  if (isClickable && (e.key === 'Enter' || e.key === ' ')) {
                    e.preventDefault();
                    handleSlideTrigger(slide);
                  }
                }}
                style={{
                  height: `${resolvedHeight}px`,
                  flex: `0 0 ${slideBasis}`,
                  borderRadius: resolvedSliderCols > 1 ? `${Math.max(12, (block.borderRadiusPx ?? 20) - 4)}px` : undefined,
                }}
                className={`kh-cq-card relative snap-center overflow-hidden select-none ${
                  isClickable ? 'cursor-pointer' : ''
                } ${
                  sliderStyle === 'magazine'
                    ? 'ring-2 ring-inset ring-white/25'
                    : ''
                }`}
              >
                {sliderStyle === 'split_card' ? (
                  <div className="w-full h-full grid grid-cols-1 sm:grid-cols-2 bg-neutral-950">
                    <div className="p-5 sm:p-8 flex flex-col justify-center items-start space-y-2.5 text-white order-2 sm:order-1">
                      {showSlideTexts && slide.badge && (
                        <span
                          style={{ backgroundColor: accentColor }}
                          className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-black uppercase text-neutral-950"
                        >
                          {slide.badge}
                        </span>
                      )}
                      {showSlideTexts && slide.headline && (
                        <h2 className="kh-cq-title text-lg sm:text-2xl font-black tracking-tight leading-tight">
                          {slide.headline}
                        </h2>
                      )}
                      {showSlideTexts && slide.subheadline && (
                        <p className="text-xs text-zinc-300 line-clamp-2 leading-relaxed">
                          {slide.subheadline}
                        </p>
                      )}
                      {showSlideButton && (
                        <button
                          type="button"
                          onClick={e => {
                            e.stopPropagation();
                            handleSlideTrigger(slide);
                          }}
                          data-auto-contrast={autoButtonContrast ? 'true' : 'false'}
                          className="store-btn-solid inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-black shadow-md whitespace-nowrap shrink-0"
                        >
                          <span>
                            {slide.ctaLabel || (linkedProduct ? `Pedir ${linkedProduct.name}` : 'Ver Más')}
                          </span>
                          <ArrowRight className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </div>
                    <div className="relative h-full w-full min-h-[120px] order-1 sm:order-2 overflow-hidden">
                      <img
                        src={imgSrc}
                        alt={slide.headline || `Slide ${idx + 1}`}
                        width={800}
                        height={resolvedHeight}
                        loading={idx === 0 && isHero ? 'eager' : 'lazy'}
                        fetchPriority={idx === 0 && isHero ? 'high' : 'low'}
                        decoding={idx === 0 && isHero ? 'sync' : 'async'}
                        className="absolute inset-0 w-full h-full object-cover"
                      />
                    </div>
                  </div>
                ) : (
                  <>
                    {idx === 0 && isHero ? (
                      <img
                        src={imgSrc}
                        alt={slide.headline || `Slide ${idx + 1}`}
                        width={1200}
                        height={resolvedHeight}
                        fetchPriority="high"
                        decoding="async"
                        className="absolute inset-0 w-full h-full object-cover"
                      />
                    ) : (
                      <ProgressiveStoreImage
                        src={imgSrc}
                        alt={slide.headline || `Slide ${idx + 1}`}
                        width={1200}
                        height={resolvedHeight}
                        isLightTheme={isLightTheme}
                        lazyLoad={true}
                        fetchPriority="low"
                        className="absolute inset-0 w-full h-full object-cover"
                      />
                    )}

                    {sliderStyle === 'cinema' && hasOverlayContent && (
                      <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/30 to-transparent pointer-events-none" />
                    )}

                    {hasOverlayContent && (
                      <div
                        className={`relative z-10 h-full px-5 sm:px-10 py-5 flex flex-col text-white ${
                          sliderStyle === 'cinema'
                            ? 'justify-end items-center text-center mx-auto max-w-2xl pb-8'
                            : sliderStyle === 'magazine'
                            ? 'justify-between items-start'
                            : 'justify-center items-start max-w-2xl'
                        }`}
                      >
                        <div
                          className={
                            sliderStyle === 'floating_glass'
                              ? 'p-4 sm:p-6 rounded-2xl bg-black/55 backdrop-blur-md border border-white/15 space-y-2 max-w-lg shadow-xl'
                              : 'space-y-2'
                          }
                        >
                          {showSlideTexts && slide.badge && (
                            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[10px] sm:text-[11px] font-bold border border-white/30 bg-zinc-900/75 text-white shadow-sm">
                              {slide.badge}
                            </span>
                          )}

                          {showSlideTexts && slide.headline && (
                            <h2 className="text-lg sm:text-3xl md:text-4xl font-black tracking-tight leading-tight drop-shadow-[0_2px_8px_rgba(0,0,0,0.65)]">
                              {slide.headline}
                            </h2>
                          )}

                          {showSlideTexts && slide.subheadline && (
                            <p className="text-xs sm:text-sm text-white max-w-lg line-clamp-2 leading-relaxed font-medium drop-shadow-[0_1px_6px_rgba(0,0,0,0.75)]">
                              {slide.subheadline}
                            </p>
                          )}

                          {showSlideButton && (
                            <div className="pt-1.5">
                              <button
                                type="button"
                                onClick={e => {
                                  e.stopPropagation();
                                  handleSlideTrigger(slide);
                                }}
                                data-auto-contrast={autoButtonContrast ? 'true' : 'false'}
                                className="store-btn-solid inline-flex items-center gap-2 px-4 py-2 rounded-2xl text-xs sm:text-sm font-black shadow-md active:scale-[0.97] transition-transform whitespace-nowrap shrink-0"
                              >
                                <span>
                                  {slide.ctaLabel ||
                                    (linkedProduct ? `Pedir ${linkedProduct.name}` : 'Ver Más')}
                                </span>
                                <ArrowRight className="h-4 w-4" />
                              </button>
                            </div>
                          )}
                        </div>
                      </div>
                    )}
                  </>
                )}
              </div>
            );
          })}
        </div>

        {/* Visually Hidden Polite Live Region */}
        <p className="sr-only" role="status" aria-live="polite">
          {settledAnnouncement}
        </p>

        {/* Pagination Dots */}
        {block.showDots && slides.length > 1 && (
          <nav
            aria-label="Elegir diapositiva"
            className="absolute bottom-3 left-1/2 -translate-x-1/2 z-20 flex items-center gap-2 px-3 py-1.5 rounded-full bg-black/45 backdrop-blur-md border border-white/10"
          >
            {slides.map((s, idx) => {
              const isCurrent = activeIdx === idx;
              return (
                <button
                  key={s.id}
                  type="button"
                  aria-label={`Ir a diapositiva ${idx + 1}`}
                  aria-current={isCurrent ? 'true' : undefined}
                  onClick={() => scrollToSlide(idx)}
                  style={{
                    touchAction: 'manipulation',
                    backgroundColor: isCurrent ? accentColor : 'rgba(255,255,255,0.45)',
                  }}
                  className={`h-2.5 rounded-full transition-all cursor-pointer focus-visible:outline focus-visible:outline-2 focus-visible:outline-white ${
                    isCurrent ? 'w-6' : 'w-2.5 hover:bg-white/75'
                  }`}
                />
              );
            })}
          </nav>
        )}
      </div>
    </section>
  );
};

/* ============================================================================
   2. CATEGORIES WIDGET (9 Visual Styles + Counter + Gap + Columns per Device)
   ============================================================================ */
interface StoreCategoriesWidgetProps {
  block: CategoriesBlockConfig;
  viewport: BuilderViewport;
  isLightTheme: boolean;
  accentColor: string;
  autoButtonContrast?: boolean;
  products: Product[];
  activeCategory: string;
  onSelectCategory: (catId: string) => void;
}

export const StoreCategoriesWidget: React.FC<StoreCategoriesWidgetProps> = ({
  block,
  viewport,
  isLightTheme,
  accentColor,
  autoButtonContrast = false,
  products,
  activeCategory,
  onSelectCategory,
}) => {
  const allCategories = useMemo(() => getStoreCategories(), []);

  const visibleCategories = useMemo(() => {
    const hiddenSet = new Set(block.hiddenCategories || []);
    return allCategories.filter(cat => {
      if (hiddenSet.has(cat.id)) return false;
      return true;
    });
  }, [block.hiddenCategories, allCategories]);

  const countByCategory = useMemo(() => {
    const map: Record<string, number> = {
      todos: products.filter(p => p.isAvailable).length,
    };
    allCategories.forEach(c => {
      if (c.id !== 'todos') {
        map[c.id] = products.filter(p => p.isAvailable && p.category === c.id).length;
      }
    });
    return map;
  }, [products, allCategories]);

  const resolvedCols =
    viewport === 'mobile'
      ? block.columnsMobile
      : viewport === 'tablet'
      ? block.columnsTablet
      : block.columnsDesktop;

  const isAutoCols = resolvedCols === 'auto';
  const numericCols = isAutoCols ? 0 : Math.max(1, Number(resolvedCols) || 1);
  const isDenseGrid = !isAutoCols && numericCols >= 3;

  const containerStyle: React.CSSProperties = isAutoCols
    ? { display: 'flex', gap: `${block.gapPx}px` }
    : {
        display: 'grid',
        gridTemplateColumns: `repeat(${numericCols}, minmax(0, 1fr))`,
        gap: `${block.gapPx}px`,
      };

  return (
    <div
      style={{
        paddingTop: `${block.advanced.paddingTop}px`,
        paddingBottom: `${block.advanced.paddingBottom}px`,
        marginBottom: `${block.advanced.marginBottom}px`,
      }}
      className={getAnimationClass(block.advanced.animation)}
    >
      {block.title && (
        <h3
          className={`text-base sm:text-lg font-black mb-3 tracking-tight ${
            isLightTheme ? 'text-zinc-900' : 'text-white'
          }`}
        >
          {block.title}
        </h3>
      )}

      <div
        style={containerStyle}
        className={isAutoCols ? 'kh-cat-rail overflow-x-auto pb-1.5 items-stretch' : 'w-full'}
      >
        {visibleCategories.map(cat => {
          const isActive = activeCategory === cat.id;
          const count = countByCategory[cat.id] ?? 0;
          const cardModeClass = isAutoCols ? 'kh-cat-auto' : 'kh-cat-cq';

          const renderModernMedia = (
            size: 'xs' | 'sm' | 'md' = 'sm',
            shapeClass = 'rounded-xl',
            preferBanner = false
          ) => {
            if (cat.iconType === 'svg' || cat.iconType === 'image') {
              return <CategoryIconBadge category={cat} alt={cat.label} size={size} className={shapeClass} />;
            }
            if (preferBanner && cat.bannerImg) {
              const dim = size === 'xs' ? 'w-5 h-5' : size === 'md' ? 'w-9 h-9' : 'w-7 h-7';
              return (
                <img
                  src={cat.bannerImg}
                  alt={cat.label}
                  width={36}
                  height={36}
                  loading="lazy"
                  decoding="async"
                  className={`${dim} ${shapeClass} object-cover shrink-0`}
                />
              );
            }
            if (cat.bannerImg) {
              const dim = size === 'xs' ? 'w-5 h-5' : size === 'md' ? 'w-8 h-8' : 'w-6 h-6';
              return (
                <img
                  src={cat.bannerImg}
                  alt={cat.label}
                  width={32}
                  height={32}
                  loading="lazy"
                  decoding="async"
                  className={`${dim} ${shapeClass} object-cover shrink-0`}
                />
              );
            }
            return <CategoryIconBadge category={cat} alt={cat.label} size={size} className={shapeClass} />;
          };

          /* ================================================================
             THEME-EXCLUSIVE CATEGORY STYLES: BRASAS NOCTURNAS (DARK)
             ================================================================ */

          // BRASAS 1: BRASA ENCENDIDA — Dark charcoal tile with glowing amber bottom ember bar
          if (block.style === 'brasas_ember') {
            return (
              <button
                key={cat.id}
                type="button"
                onClick={() => onSelectCategory(cat.id)}
                style={{
                  touchAction: 'manipulation',
                  ...(isActive
                    ? {
                        borderColor: `${accentColor}88`,
                        boxShadow: `0 10px 24px -10px ${accentColor}80`,
                      }
                    : {}),
                }}
                className={`${cardModeClass} group relative overflow-hidden rounded-2xl border p-2.5 sm:p-3 transition-all duration-200 active:scale-[0.97] ${
                  isAutoCols ? 'px-4 py-2.5' : ''
                } ${
                  isActive
                    ? 'bg-[#17151a] text-white'
                    : 'bg-[#111218] border-white/[0.08] text-zinc-300 hover:bg-[#161822] hover:border-white/[0.16]'
                }`}
              >
                {isActive && (
                  <span
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-x-3 bottom-0 h-[2.5px] rounded-full"
                    style={{
                      background: `linear-gradient(90deg, transparent, ${accentColor}, transparent)`,
                    }}
                  />
                )}
                <div className="kh-cat-inner">
                  <span
                    style={
                      isActive
                        ? { backgroundColor: `${accentColor}26`, color: accentColor }
                        : undefined
                    }
                    className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 border transition-transform duration-200 group-hover:scale-105 ${
                      isActive
                        ? 'border-amber-500/40'
                        : 'bg-white/[0.04] border-white/[0.08]'
                    }`}
                  >
                    {renderModernMedia('sm', 'rounded-lg')}
                  </span>
                  <div className="kh-cat-text-wrap">
                    <span className="kh-cat-label font-extrabold tracking-tight">{cat.label}</span>
                  </div>
                  {block.showCount && (
                    <span
                      style={isActive ? { backgroundColor: accentColor, color: '#09090b' } : undefined}
                      className={`kh-cat-count-adaptive text-[10px] font-mono font-black px-1.5 py-0.5 rounded-full leading-none shrink-0 ${
                        isActive ? '' : 'bg-white/[0.06] text-zinc-400'
                      }`}
                    >
                      {count}
                    </span>
                  )}
                </div>
              </button>
            );
          }

          // BRASAS 2: ARCO GOURMET — Dark vertical arch pedestal with warm ember ring
          if (block.style === 'brasas_arch') {
            return (
              <button
                key={cat.id}
                type="button"
                onClick={() => onSelectCategory(cat.id)}
                style={{
                  touchAction: 'manipulation',
                  ...(isActive
                    ? {
                        borderColor: accentColor,
                        boxShadow: `0 12px 28px -12px ${accentColor}88`,
                      }
                    : {}),
                }}
                className={`${cardModeClass} group relative rounded-t-[26px] rounded-b-2xl border p-2.5 flex flex-col items-center text-center gap-2 transition-all duration-200 active:scale-[0.97] ${
                  isAutoCols ? 'min-w-[96px] px-3.5' : ''
                } ${
                  isActive
                    ? 'bg-[#16151c] text-white'
                    : 'bg-[#101117] border-white/[0.08] text-zinc-300 hover:bg-[#151720] hover:border-white/[0.16]'
                }`}
              >
                <span
                  style={isActive ? { borderColor: accentColor } : undefined}
                  className={`w-12 h-12 rounded-t-[20px] rounded-b-xl flex items-center justify-center overflow-hidden border transition-transform duration-200 group-hover:scale-105 ${
                    isActive ? 'bg-amber-500/15' : 'bg-white/[0.04] border-white/[0.08]'
                  }`}
                >
                  {renderModernMedia('md', 'rounded-t-[16px] rounded-b-lg')}
                </span>
                <span className="text-[11px] font-black uppercase tracking-wider leading-tight line-clamp-1">
                  {cat.label}
                </span>
                {block.showCount && (
                  <span
                    style={isActive ? { color: accentColor } : undefined}
                    className="text-[10px] font-mono font-bold text-zinc-500"
                  >
                    {count} ítems
                  </span>
                )}
              </button>
            );
          }

          // BRASAS 3: OBSIDIANA MINIMAL — Architectural flat dark tile with left ember rail
          if (block.style === 'brasas_obsidian') {
            return (
              <button
                key={cat.id}
                type="button"
                onClick={() => onSelectCategory(cat.id)}
                style={{ touchAction: 'manipulation' }}
                className={`${cardModeClass} group relative overflow-hidden rounded-xl border pl-3.5 pr-3 py-2.5 transition-all duration-200 active:scale-[0.97] ${
                  isActive
                    ? 'bg-[#15161e] border-white/[0.16] text-white'
                    : 'bg-[#0d0e14] border-white/[0.06] text-zinc-400 hover:bg-[#13141c] hover:text-zinc-200'
                }`}
              >
                <span
                  aria-hidden="true"
                  style={{ backgroundColor: isActive ? accentColor : 'transparent' }}
                  className="absolute left-0 top-2 bottom-2 w-1 rounded-r-full transition-colors"
                />
                <div className="flex items-center justify-between gap-2.5 w-full min-w-0">
                  <div className="flex items-center gap-2 min-w-0">
                    <span className="w-7 h-7 rounded-lg bg-white/[0.05] flex items-center justify-center shrink-0">
                      {renderModernMedia('sm', 'rounded-md')}
                    </span>
                    <span className="text-xs font-extrabold tracking-tight truncate">{cat.label}</span>
                  </div>
                  {block.showCount && (
                    <span
                      style={isActive ? { color: accentColor } : undefined}
                      className="text-[10px] font-mono font-bold text-zinc-500 shrink-0"
                    >
                      {count}
                    </span>
                  )}
                </div>
              </button>
            );
          }

          /* ================================================================
             THEME-EXCLUSIVE CATEGORY STYLES: HUT EXPRESS (ROJO & BLANCO)
             ================================================================ */

          // HUT 1: CINTA EXPRESS — High-contrast fast-food white/crimson pill
          if (block.style === 'hut_ribbon') {
            return (
              <button
                key={cat.id}
                type="button"
                onClick={() => onSelectCategory(cat.id)}
                style={{
                  touchAction: 'manipulation',
                  ...(isActive
                    ? { backgroundColor: accentColor, borderColor: accentColor, color: '#ffffff' }
                    : {}),
                }}
                className={`${cardModeClass} group rounded-full border-2 px-3.5 py-2 transition-all duration-200 active:scale-[0.97] ${
                  isActive
                    ? 'shadow-md'
                    : 'bg-white border-zinc-200 text-zinc-800 hover:border-red-500/60 hover:text-red-700'
                }`}
              >
                <div className="flex items-center gap-2 min-w-0">
                  <span
                    className={`w-7 h-7 rounded-full flex items-center justify-center shrink-0 ${
                      isActive ? 'bg-white/20' : 'bg-red-50'
                    }`}
                  >
                    {renderModernMedia('sm', 'rounded-full')}
                  </span>
                  <span className="text-xs font-black uppercase tracking-tight truncate">
                    {cat.label}
                  </span>
                  {block.showCount && (
                    <span
                      className={`text-[10px] font-black px-1.5 py-0.5 rounded-full leading-none shrink-0 ${
                        isActive ? 'bg-black/20 text-white' : 'bg-zinc-100 text-zinc-600'
                      }`}
                    >
                      {count}
                    </span>
                  )}
                </div>
              </button>
            );
          }

          // HUT 2: TICKET FAST-FOOD — Coupon-style white card with top crimson stripe
          if (block.style === 'hut_ticket') {
            return (
              <button
                key={cat.id}
                type="button"
                onClick={() => onSelectCategory(cat.id)}
                style={{
                  touchAction: 'manipulation',
                  ...(isActive ? { borderColor: accentColor } : {}),
                }}
                className={`${cardModeClass} group relative overflow-hidden rounded-2xl border-2 bg-white text-zinc-900 p-3 pt-4 flex flex-col items-center text-center gap-2 transition-all duration-200 active:scale-[0.97] ${
                  isAutoCols ? 'min-w-[104px]' : ''
                } ${
                  isActive
                    ? 'shadow-md'
                    : 'border-zinc-200 hover:border-zinc-300 shadow-2xs'
                }`}
              >
                <span
                  aria-hidden="true"
                  style={{ backgroundColor: isActive ? accentColor : '#e4e4e7' }}
                  className="absolute inset-x-0 top-0 h-1.5 transition-colors"
                />
                <span className="w-11 h-11 rounded-xl bg-zinc-50 border border-zinc-200/80 flex items-center justify-center shrink-0 group-hover:scale-105 transition-transform">
                  {renderModernMedia('md', 'rounded-lg')}
                </span>
                <span className="text-xs font-black tracking-tight leading-tight line-clamp-1">
                  {cat.label}
                </span>
                {block.showCount && (
                  <span
                    style={isActive ? { backgroundColor: accentColor, color: '#ffffff' } : undefined}
                    className={`text-[10px] font-black px-2 py-0.5 rounded-full leading-none ${
                      isActive ? '' : 'bg-zinc-100 text-zinc-500'
                    }`}
                  >
                    {count}
                  </span>
                )}
              </button>
            );
          }

          // HUT 3: MEDALLÓN ROJO — Circular fast-food avatar with crimson active ring
          if (block.style === 'hut_circle_red') {
            return (
              <button
                key={cat.id}
                type="button"
                onClick={() => onSelectCategory(cat.id)}
                style={{ touchAction: 'manipulation' }}
                className={`${cardModeClass} group flex flex-col items-center text-center gap-2 p-1.5 transition-transform active:scale-[0.96] ${
                  isAutoCols ? 'min-w-[84px]' : ''
                }`}
              >
                <span
                  style={
                    isActive
                      ? { borderColor: accentColor, boxShadow: `0 6px 18px -6px ${accentColor}90` }
                      : undefined
                  }
                  className={`w-14 h-14 sm:w-16 sm:h-16 rounded-full p-1 border-2 flex items-center justify-center bg-white transition-all duration-200 group-hover:scale-105 ${
                    isActive ? '' : 'border-zinc-200 group-hover:border-zinc-300'
                  }`}
                >
                  <span className="w-full h-full rounded-full overflow-hidden bg-zinc-50 flex items-center justify-center">
                    {renderModernMedia('md', 'rounded-full')}
                  </span>
                </span>
                <span
                  style={isActive ? { color: accentColor } : undefined}
                  className={`text-[11px] font-black tracking-tight leading-tight line-clamp-1 ${
                    isActive ? '' : 'text-zinc-800'
                  }`}
                >
                  {cat.label}
                </span>
              </button>
            );
          }

          /* ================================================================
             THEME-EXCLUSIVE CATEGORY STYLES: ATELIER BOTÁNICO (CREMA & OLIVA)
             ================================================================ */

          // ATELIER 1: POSTAL BOTÁNICA — Warm ivory framed card with olive active ring & terracotta dot
          if (block.style === 'atelier_polaroid') {
            return (
              <button
                key={cat.id}
                type="button"
                onClick={() => onSelectCategory(cat.id)}
                style={{
                  touchAction: 'manipulation',
                  ...(isActive ? { borderColor: accentColor } : {}),
                }}
                className={`${cardModeClass} group relative rounded-2xl border p-2.5 sm:p-3 flex flex-col items-center text-center gap-2 transition-all duration-200 active:scale-[0.97] ${
                  isAutoCols ? 'min-w-[104px]' : ''
                } ${
                  isActive
                    ? 'bg-white shadow-md text-[#1F241F]'
                    : 'bg-[#FFFDF8] border-[#E5DEC9] text-[#454D45] hover:bg-white hover:border-[#234B36]/40'
                }`}
              >
                <span className="w-full aspect-[4/3] max-h-16 rounded-xl bg-[#F3EDE0] border border-[#E5DEC9]/80 flex items-center justify-center overflow-hidden group-hover:scale-[1.03] transition-transform">
                  {renderModernMedia('md', 'rounded-lg')}
                </span>
                <div className="flex items-center justify-center gap-1.5 w-full min-w-0">
                  {isActive && (
                    <span className="w-1.5 h-1.5 rounded-full bg-[#C85A32] shrink-0" />
                  )}
                  <span className="text-xs font-extrabold tracking-tight truncate">
                    {cat.label}
                  </span>
                </div>
                {block.showCount && (
                  <span className="text-[10px] font-semibold text-[#7A8278]">
                    {count} {count === 1 ? 'opción' : 'opciones'}
                  </span>
                )}
              </button>
            );
          }

          // ATELIER 2: SELLO ARTESANAL — Double-bordered warm sand pill, deep olive fill on active
          if (block.style === 'atelier_stamp') {
            return (
              <button
                key={cat.id}
                type="button"
                onClick={() => onSelectCategory(cat.id)}
                style={{
                  touchAction: 'manipulation',
                  ...(isActive
                    ? { backgroundColor: accentColor, borderColor: accentColor, color: '#F8F5EE' }
                    : {}),
                }}
                className={`${cardModeClass} group rounded-full border ring-1 ring-inset px-3.5 py-2 transition-all duration-200 active:scale-[0.97] ${
                  isActive
                    ? 'ring-white/25 shadow-sm'
                    : 'bg-[#EFE9DC] border-[#DDD5C7] ring-white/70 text-[#1F241F] hover:bg-[#E7DFCE]'
                }`}
              >
                <div className="flex items-center gap-2 min-w-0">
                  <span
                    className={`w-6 h-6 rounded-full flex items-center justify-center shrink-0 ${
                      isActive ? 'bg-white/15' : 'bg-white border border-[#DDD5C7]'
                    }`}
                  >
                    {renderModernMedia('sm', 'rounded-full')}
                  </span>
                  <span className="text-[11px] font-black uppercase tracking-[0.08em] truncate">
                    {cat.label}
                  </span>
                  {block.showCount && (
                    <span
                      className={`text-[10px] font-bold px-1.5 py-0.5 rounded-full leading-none shrink-0 ${
                        isActive ? 'bg-[#C85A32] text-white' : 'bg-white/80 text-[#525951]'
                      }`}
                    >
                      {count}
                    </span>
                  )}
                </div>
              </button>
            );
          }

          // ATELIER 3: LINO EDITORIAL — Minimal tab with terracotta underline rule & circular thumb
          if (block.style === 'atelier_linen') {
            return (
              <button
                key={cat.id}
                type="button"
                onClick={() => onSelectCategory(cat.id)}
                style={{ touchAction: 'manipulation' }}
                className={`${cardModeClass} group relative px-3 py-2.5 border-b-2 transition-colors active:scale-[0.98] ${
                  isActive
                    ? 'border-[#C85A32] text-[#1F241F]'
                    : 'border-transparent text-[#6A7268] hover:text-[#1F241F] hover:border-[#DDD5C7]'
                }`}
              >
                <div className="flex items-center gap-2 min-w-0">
                  <span className="w-7 h-7 rounded-full overflow-hidden bg-[#EFE9DC] border border-[#DDD5C7] flex items-center justify-center shrink-0">
                    {renderModernMedia('sm', 'rounded-full')}
                  </span>
                  <span className="text-xs font-extrabold tracking-tight truncate">
                    {cat.label}
                  </span>
                  {block.showCount && (
                    <span className="text-[10px] font-mono font-bold text-[#8A8F86] shrink-0">
                      ({count})
                    </span>
                  )}
                </div>
              </button>
            );
          }

          /* ================================================================
             THEME-EXCLUSIVE CATEGORY STYLES: COSTA AZUL (COBALTO & CORAL)
             ================================================================ */

          // COSTA 1: OLA COBALTO — Crisp ice-blue pill that fills cobalt with coral counter on active
          if (block.style === 'costa_wave_pill') {
            return (
              <button
                key={cat.id}
                type="button"
                onClick={() => onSelectCategory(cat.id)}
                style={{
                  touchAction: 'manipulation',
                  ...(isActive
                    ? { backgroundColor: accentColor, borderColor: accentColor, color: '#ffffff' }
                    : {}),
                }}
                className={`${cardModeClass} group rounded-full border px-3.5 py-2 transition-all duration-200 active:scale-[0.97] ${
                  isActive
                    ? 'shadow-md shadow-[#0F4C81]/25'
                    : 'bg-white border-sky-200/80 text-[#0A2540] hover:bg-[#EAF3FA] hover:border-sky-300'
                }`}
              >
                <div className="flex items-center gap-2 min-w-0">
                  <span
                    className={`w-7 h-7 rounded-full flex items-center justify-center shrink-0 ${
                      isActive ? 'bg-white/20' : 'bg-[#EAF3FA]'
                    }`}
                  >
                    {renderModernMedia('sm', 'rounded-full')}
                  </span>
                  <span className="text-xs font-extrabold tracking-tight truncate">
                    {cat.label}
                  </span>
                  {block.showCount && (
                    <span
                      className={`text-[10px] font-black px-1.5 py-0.5 rounded-full leading-none shrink-0 ${
                        isActive ? 'bg-[#FF6B57] text-white' : 'bg-[#EAF3FA] text-[#0F4C81]'
                      }`}
                    >
                      {count}
                    </span>
                  )}
                </div>
              </button>
            );
          }

          // COSTA 2: AZULEJO MEDITERRÁNEO — Crisp white coastal tile with sky frame & coral count
          if (block.style === 'costa_tile_coral') {
            return (
              <button
                key={cat.id}
                type="button"
                onClick={() => onSelectCategory(cat.id)}
                style={{
                  touchAction: 'manipulation',
                  ...(isActive ? { borderColor: accentColor } : {}),
                }}
                className={`${cardModeClass} group relative rounded-2xl border-2 p-2.5 flex flex-col items-center text-center gap-2 transition-all duration-200 active:scale-[0.97] ${
                  isAutoCols ? 'min-w-[96px]' : ''
                } ${
                  isActive
                    ? 'bg-white text-[#0A2540] shadow-md'
                    : 'bg-white border-sky-100 text-[#0A2540] hover:border-sky-300'
                }`}
              >
                {block.showCount && (
                  <span className="absolute top-1.5 right-1.5 px-1.5 py-0.5 rounded-full bg-[#FF6B57] text-white text-[9px] font-black leading-none">
                    {count}
                  </span>
                )}
                <span className="w-11 h-11 rounded-xl bg-[#EAF3FA] border border-sky-200/70 flex items-center justify-center shrink-0 group-hover:scale-105 transition-transform">
                  {renderModernMedia('md', 'rounded-lg')}
                </span>
                <span className="text-[11px] font-black tracking-tight leading-tight line-clamp-1">
                  {cat.label}
                </span>
              </button>
            );
          }

          // COSTA 3: DOCK COSTERO — Compact app dock chip on ice-blue surface with cobalt bottom bar
          if (block.style === 'costa_dock_mini') {
            return (
              <button
                key={cat.id}
                type="button"
                onClick={() => onSelectCategory(cat.id)}
                style={{ touchAction: 'manipulation' }}
                className={`${cardModeClass} group relative overflow-hidden rounded-2xl border px-3 py-2.5 flex flex-col items-center text-center gap-1.5 transition-all active:scale-[0.97] ${
                  isAutoCols ? 'min-w-[84px]' : ''
                } ${
                  isActive
                    ? 'bg-white border-sky-300 text-[#0F4C81] shadow-xs'
                    : 'bg-[#EAF3FA] border-transparent text-slate-600 hover:bg-white hover:border-sky-200'
                }`}
              >
                <span className="w-8 h-8 rounded-xl bg-white border border-sky-100 flex items-center justify-center shrink-0">
                  {renderModernMedia('sm', 'rounded-lg')}
                </span>
                <span className="text-[11px] font-extrabold tracking-tight line-clamp-1">
                  {cat.label}
                </span>
                {isActive && (
                  <span
                    aria-hidden="true"
                    style={{ backgroundColor: accentColor }}
                    className="absolute inset-x-4 bottom-0 h-1 rounded-t-full"
                  />
                )}
              </button>
            );
          }

          /* ================================================================
             THEME-EXCLUSIVE CATEGORY STYLES: COLMENA DORADA (MIEL & CERA)
             ================================================================ */

          // COLMENA 1: PANAL HEXAGONAL — Honey parchment tile with true hexagonal clipped medallion
          if (block.style === 'colmena_hex') {
            return (
              <button
                key={cat.id}
                type="button"
                onClick={() => onSelectCategory(cat.id)}
                style={{
                  touchAction: 'manipulation',
                  ...(isActive ? { borderColor: accentColor } : {}),
                }}
                className={`${cardModeClass} group relative rounded-2xl border p-3 flex flex-col items-center text-center gap-2 transition-all duration-200 active:scale-[0.97] ${
                  isAutoCols ? 'min-w-[100px]' : ''
                } ${
                  isActive
                    ? 'bg-[#FFFDF7] text-[#2C1D0E] shadow-md'
                    : 'bg-[#F5EBDA]/75 border-[#E8D8BA] text-[#5C442B] hover:bg-[#FFFDF7] hover:border-[#C97A16]/50'
                }`}
              >
                <span
                  style={{
                    clipPath: 'polygon(50% 0%, 95% 25%, 95% 75%, 50% 100%, 5% 75%, 5% 25%)',
                    backgroundColor: isActive ? accentColor : '#E8D8BA',
                  }}
                  className="w-14 h-14 p-[2px] flex items-center justify-center transition-transform duration-200 group-hover:scale-105 shrink-0"
                >
                  <span
                    style={{
                      clipPath: 'polygon(50% 0%, 95% 25%, 95% 75%, 50% 100%, 5% 75%, 5% 25%)',
                    }}
                    className="w-full h-full bg-[#FFFDF7] flex items-center justify-center overflow-hidden"
                  >
                    {renderModernMedia('md', 'rounded-none')}
                  </span>
                </span>
                <span className="text-xs font-black tracking-tight leading-tight line-clamp-1">
                  {cat.label}
                </span>
                {block.showCount && (
                  <span
                    style={isActive ? { backgroundColor: '#2C1D0E', color: '#E7A834' } : undefined}
                    className={`text-[10px] font-bold px-2 py-0.5 rounded-full leading-none ${
                      isActive ? '' : 'bg-white/80 text-[#7A5E3E]'
                    }`}
                  >
                    {count}
                  </span>
                )}
              </button>
            );
          }

          // COLMENA 2: GOTA DE MIEL — Warm honey pill switching to deep wax-brown with golden count
          if (block.style === 'colmena_gota') {
            return (
              <button
                key={cat.id}
                type="button"
                onClick={() => onSelectCategory(cat.id)}
                style={{ touchAction: 'manipulation' }}
                className={`${cardModeClass} group rounded-full border px-3.5 py-2 transition-all duration-200 active:scale-[0.97] ${
                  isActive
                    ? 'bg-[#2C1D0E] border-[#2C1D0E] text-[#FBF7EE] shadow-md'
                    : 'bg-[#F5EBDA] border-[#E8D8BA] text-[#2C1D0E] hover:bg-[#EFE0C5]'
                }`}
              >
                <div className="flex items-center gap-2 min-w-0">
                  <span
                    className={`w-2 h-2 rounded-full shrink-0 ${
                      isActive ? 'bg-[#E7A834]' : 'bg-[#C97A16]'
                    }`}
                  />
                  <span className="text-xs font-extrabold tracking-tight truncate">
                    {cat.label}
                  </span>
                  {block.showCount && (
                    <span
                      className={`text-[10px] font-black px-1.5 py-0.5 rounded-full leading-none shrink-0 ${
                        isActive ? 'bg-[#E7A834] text-[#2C1D0E]' : 'bg-white/90 text-[#6B5439]'
                      }`}
                    >
                      {count}
                    </span>
                  )}
                </div>
              </button>
            );
          }

          // COLMENA 3: SELLO DE CERA — Apothecary label card with double golden hairline rules
          if (block.style === 'colmena_sello') {
            return (
              <button
                key={cat.id}
                type="button"
                onClick={() => onSelectCategory(cat.id)}
                style={{
                  touchAction: 'manipulation',
                  ...(isActive ? { borderColor: accentColor } : {}),
                }}
                className={`${cardModeClass} group rounded-xl border-y-2 border-x px-3 py-2.5 bg-[#FFFDF7] transition-all active:scale-[0.98] ${
                  isActive
                    ? 'text-[#2C1D0E] shadow-xs'
                    : 'border-[#E8D8BA] text-[#6B5439] hover:border-[#C97A16]/60 hover:text-[#2C1D0E]'
                }`}
              >
                <div className="flex items-center gap-2 min-w-0">
                  <span className="w-7 h-7 rounded-full bg-[#F5EBDA] border border-[#E8D8BA] flex items-center justify-center shrink-0">
                    {renderModernMedia('sm', 'rounded-full')}
                  </span>
                  <span className="text-[11px] font-black uppercase tracking-[0.08em] truncate">
                    {cat.label}
                  </span>
                  {block.showCount && (
                    <span className="text-[10px] font-mono font-bold text-[#C97A16] ml-auto shrink-0">
                      {count}
                    </span>
                  )}
                </div>
              </button>
            );
          }

          /* ================================================================
             THEME-EXCLUSIVE CATEGORY STYLES: TOSTADURÍA NOIR (ESPRESSO & COBRE)
             ================================================================ */

          // CAFE 1: FICHA DE TUESTE — Espresso tile with copper top hairline & monospace count
          if (block.style === 'cafe_roast_tab') {
            return (
              <button
                key={cat.id}
                type="button"
                onClick={() => onSelectCategory(cat.id)}
                style={{
                  touchAction: 'manipulation',
                  ...(isActive ? { borderColor: `${accentColor}99` } : {}),
                }}
                className={`${cardModeClass} group relative overflow-hidden rounded-xl border p-2.5 sm:p-3 transition-all duration-200 active:scale-[0.97] ${
                  isAutoCols ? 'px-4' : ''
                } ${
                  isActive
                    ? 'bg-[#1F1814] text-[#F5EDE4] shadow-md'
                    : 'bg-[#171210] border-[#2E241E] text-[#B8A594] hover:bg-[#1D1714] hover:text-[#E6D5C3]'
                }`}
              >
                <span
                  aria-hidden="true"
                  style={{ backgroundColor: isActive ? accentColor : 'transparent' }}
                  className="absolute inset-x-0 top-0 h-[2px] transition-colors"
                />
                <div className="flex items-center justify-between gap-2.5 w-full min-w-0">
                  <div className="flex items-center gap-2 min-w-0">
                    <span className="w-7 h-7 rounded-lg bg-[#120E0C] border border-[#2E241E] flex items-center justify-center shrink-0">
                      {renderModernMedia('sm', 'rounded-md')}
                    </span>
                    <span className="font-mono text-[11px] font-bold uppercase tracking-[0.08em] truncate">
                      {cat.label}
                    </span>
                  </div>
                  {block.showCount && (
                    <span
                      style={isActive ? { color: accentColor } : undefined}
                      className="font-mono text-[10px] font-bold text-[#7A6858] shrink-0"
                    >
                      [{count}]
                    </span>
                  )}
                </div>
              </button>
            );
          }

          // CAFE 2: PÍLDORA ESPRESSO — Dark espresso pill inverting to crema-latte on active
          if (block.style === 'cafe_cup_pill') {
            return (
              <button
                key={cat.id}
                type="button"
                onClick={() => onSelectCategory(cat.id)}
                style={{ touchAction: 'manipulation' }}
                className={`${cardModeClass} group rounded-full border px-3.5 py-2 transition-all duration-200 active:scale-[0.97] ${
                  isActive
                    ? 'bg-[#E6D5C3] border-[#E6D5C3] text-[#120E0C] shadow-md'
                    : 'bg-[#181310] border-[#2E241E] text-[#D8C7B6] hover:bg-[#221B17] hover:border-[#C47A44]/50'
                }`}
              >
                <div className="flex items-center gap-2 min-w-0">
                  <span
                    className={`w-6 h-6 rounded-full flex items-center justify-center shrink-0 ${
                      isActive ? 'bg-[#120E0C]/10' : 'bg-[#120E0C] border border-[#2E241E]'
                    }`}
                  >
                    {renderModernMedia('sm', 'rounded-full')}
                  </span>
                  <span className="text-xs font-extrabold tracking-tight truncate">
                    {cat.label}
                  </span>
                  {block.showCount && (
                    <span
                      style={isActive ? { backgroundColor: accentColor, color: '#ffffff' } : undefined}
                      className={`font-mono text-[10px] font-bold px-1.5 py-0.5 rounded-full leading-none shrink-0 ${
                        isActive ? '' : 'bg-[#120E0C] text-[#9E8875]'
                      }`}
                    >
                      {count}
                    </span>
                  )}
                </div>
              </button>
            );
          }

          // CAFE 3: SELLO DE ORIGEN — Square dark apothecary origin badge with copper active ring
          if (block.style === 'cafe_origin_badge') {
            return (
              <button
                key={cat.id}
                type="button"
                onClick={() => onSelectCategory(cat.id)}
                style={{
                  touchAction: 'manipulation',
                  ...(isActive ? { borderColor: accentColor } : {}),
                }}
                className={`${cardModeClass} group rounded-2xl border p-2.5 flex flex-col items-center text-center gap-2 transition-all active:scale-[0.97] ${
                  isAutoCols ? 'min-w-[96px]' : ''
                } ${
                  isActive
                    ? 'bg-[#1C1613] text-[#F5EDE4] shadow-md'
                    : 'bg-[#14100E] border-[#2A211C] text-[#A89482] hover:border-[#C47A44]/50 hover:text-[#E6D5C3]'
                }`}
              >
                <span
                  style={isActive ? { borderColor: accentColor } : undefined}
                  className="w-11 h-11 rounded-full border border-[#2E241E] bg-[#120E0C] flex items-center justify-center overflow-hidden group-hover:scale-105 transition-transform"
                >
                  {renderModernMedia('md', 'rounded-full')}
                </span>
                <span className="font-mono text-[10px] font-bold uppercase tracking-[0.1em] line-clamp-1">
                  {cat.label}
                </span>
              </button>
            );
          }

          /* ================================================================
             8 MODERN COLUMN-ADAPTIVE CATEGORY STYLES
             ================================================================ */

          // 1. BENTO SUAVE (App) — Soft elevated pedestal card, stacks cleanly when narrow, horizontal when wide
          if (block.style === 'bento_soft') {
            return (
              <button
                key={cat.id}
                type="button"
                onClick={() => onSelectCategory(cat.id)}
                style={{
                  touchAction: 'manipulation',
                  ...(isActive
                    ? {
                        borderColor: accentColor,
                        boxShadow: `0 6px 18px -8px ${accentColor}75`,
                        backgroundColor: isLightTheme ? `${accentColor}12` : `${accentColor}1c`,
                      }
                    : {}),
                }}
                className={`${cardModeClass} group relative rounded-2xl border p-2.5 sm:p-3 transition-all duration-200 active:scale-[0.97] ${
                  isAutoCols ? 'px-3.5 py-2.5' : ''
                } ${
                  isActive
                    ? isLightTheme
                      ? 'text-zinc-950'
                      : 'text-white'
                    : isLightTheme
                    ? 'bg-zinc-50/90 border-zinc-200/80 text-zinc-700 hover:bg-white hover:border-zinc-300'
                    : 'bg-neutral-900/75 border-neutral-800/90 text-neutral-300 hover:bg-neutral-900 hover:border-neutral-700'
                }`}
              >
                <div className="kh-cat-inner">
                  <span
                    style={
                      isActive
                        ? { backgroundColor: `${accentColor}26`, color: accentColor }
                        : undefined
                    }
                    className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 transition-transform duration-200 group-hover:scale-105 ${
                      isActive
                        ? 'shadow-xs'
                        : isLightTheme
                        ? 'bg-white shadow-2xs ring-1 ring-black/5'
                        : 'bg-neutral-800/90 ring-1 ring-white/5'
                    }`}
                  >
                    {renderModernMedia('sm', 'rounded-lg')}
                  </span>
                  <div className="kh-cat-text-wrap">
                    <span className="kh-cat-label font-extrabold tracking-tight">{cat.label}</span>
                  </div>
                  {block.showCount && (
                    <span
                      style={isActive ? { backgroundColor: accentColor, color: '#09090b' } : undefined}
                      className={`kh-cat-count-adaptive text-[10px] font-mono font-black px-1.5 py-0.5 rounded-full leading-none shrink-0 ${
                        isActive
                          ? ''
                          : isLightTheme
                          ? 'bg-zinc-200/80 text-zinc-600'
                          : 'bg-neutral-800 text-neutral-400'
                      }`}
                    >
                      {count}
                    </span>
                  )}
                </div>
              </button>
            );
          }

          // 2. VITRINA FOTO (Visual) — Rich photo-backdrop tile with dark gradient scrim & frosted count badge
          if (block.style === 'editorial_photo') {
            return (
              <button
                key={cat.id}
                type="button"
                onClick={() => onSelectCategory(cat.id)}
                style={{
                  touchAction: 'manipulation',
                  ...(isActive
                    ? {
                        borderColor: accentColor,
                        boxShadow: `0 8px 22px -8px ${accentColor}90`,
                      }
                    : {}),
                }}
                className={`${cardModeClass} group relative rounded-2xl overflow-hidden border-2 text-left transition-all duration-200 active:scale-[0.98] ${
                  isAutoCols ? 'min-w-[136px] h-[76px]' : 'min-h-[82px]'
                } ${
                  isActive
                    ? ''
                    : isLightTheme
                    ? 'border-zinc-200/80'
                    : 'border-neutral-800/90'
                }`}
              >
                {cat.bannerImg ? (
                  <img
                    src={cat.bannerImg}
                    alt={cat.label}
                    width={220}
                    height={110}
                    loading="lazy"
                    decoding="async"
                    className="absolute inset-0 w-full h-full object-cover transition-transform duration-300 group-hover:scale-105"
                  />
                ) : (
                  <div
                    style={{
                      background: isActive
                        ? `linear-gradient(135deg, ${accentColor}dd, #18181b)`
                        : 'linear-gradient(135deg, #27272a, #09090b)',
                    }}
                    className="absolute inset-0"
                  />
                )}
                <div
                  className={`absolute inset-0 transition-opacity ${
                    isActive
                      ? 'bg-gradient-to-t from-black/85 via-black/45 to-black/15'
                      : 'bg-gradient-to-t from-black/80 via-black/50 to-black/25 group-hover:from-black/75'
                  }`}
                />
                {block.showCount && (
                  <span
                    style={isActive ? { backgroundColor: accentColor, color: '#09090b' } : undefined}
                    className={`absolute top-2 right-2 z-10 text-[10px] font-mono font-black px-1.5 py-0.5 rounded-full leading-none backdrop-blur-md ${
                      isActive ? '' : 'bg-black/45 text-white/90 border border-white/15'
                    }`}
                  >
                    {count}
                  </span>
                )}
                <div className="relative z-10 h-full p-2.5 flex flex-col justify-end gap-1">
                  <div className="flex items-center gap-1.5 min-w-0">
                    {!cat.bannerImg && (
                      <span className="shrink-0 text-white">
                        {renderModernMedia('xs', 'rounded-md')}
                      </span>
                    )}
                    <span className="kh-cat-label font-black text-white drop-shadow-xs">
                      {cat.label}
                    </span>
                  </div>
                  {isActive && (
                    <span
                      style={{ backgroundColor: accentColor }}
                      className="h-[3px] w-7 rounded-full block"
                    />
                  )}
                </div>
              </button>
            );
          }

          // 3. MEDALLÓN PRO (App) — Clean circular avatar medallion; adapts to sleek avatar-row in wide 1–2 col grids
          if (block.style === 'float_avatar') {
            return (
              <button
                key={cat.id}
                type="button"
                onClick={() => onSelectCategory(cat.id)}
                style={{
                  touchAction: 'manipulation',
                  ...(isActive
                    ? {
                        borderColor: `${accentColor}70`,
                        backgroundColor: isLightTheme ? `${accentColor}0d` : `${accentColor}16`,
                      }
                    : {}),
                }}
                className={`${cardModeClass} group relative rounded-2xl border p-1.5 transition-all duration-200 active:scale-[0.97] ${
                  isAutoCols ? 'min-w-[76px] px-2 py-1.5' : ''
                } ${
                  isActive
                    ? ''
                    : 'border-transparent hover:bg-black/[0.03] dark:hover:bg-white/[0.04]'
                }`}
              >
                <div className="kh-cat-avatar-inner">
                  <div className="relative shrink-0">
                    <div
                      style={
                        isActive
                          ? {
                              borderColor: accentColor,
                              boxShadow: `0 6px 16px -6px ${accentColor}88`,
                            }
                          : undefined
                      }
                      className={`kh-cat-avatar-ring rounded-full p-[2.5px] border-2 transition-transform duration-200 group-hover:scale-105 ${
                        isActive
                          ? ''
                          : isLightTheme
                          ? 'border-zinc-200 bg-white'
                          : 'border-neutral-800 bg-neutral-900'
                      }`}
                    >
                      <div
                        className={`w-full h-full rounded-full overflow-hidden flex items-center justify-center ${
                          isLightTheme ? 'bg-zinc-50 text-zinc-800' : 'bg-neutral-900 text-white'
                        }`}
                      >
                        {cat.iconType === 'svg' || cat.iconType === 'image' ? (
                          <CategoryIconBadge category={cat} alt={cat.label} size="md" className="rounded-full" />
                        ) : cat.bannerImg ? (
                          <img
                            src={cat.bannerImg}
                            alt={cat.label}
                            width={56}
                            height={56}
                            loading="lazy"
                            decoding="async"
                            className="w-full h-full object-cover"
                          />
                        ) : (
                          <CategoryIconBadge category={cat} alt={cat.label} size="md" className="rounded-full" />
                        )}
                      </div>
                    </div>
                    {block.showCount && (
                      <span
                        style={isActive ? { backgroundColor: accentColor, color: '#09090b' } : undefined}
                        className={`absolute -top-0.5 -right-1 text-[9px] font-mono font-black px-1.5 py-0.5 rounded-full leading-none shadow-xs border ${
                          isActive
                            ? 'border-transparent'
                            : isLightTheme
                            ? 'bg-white border-zinc-200 text-zinc-700'
                            : 'bg-neutral-900 border-neutral-700 text-neutral-300'
                        }`}
                      >
                        {count}
                      </span>
                    )}
                  </div>
                  <div className="kh-cat-text-wrap">
                    <span
                      style={isActive ? { color: isLightTheme ? '#09090b' : '#ffffff' } : undefined}
                      className={`kh-cat-label font-extrabold ${
                        isActive
                          ? ''
                          : isLightTheme
                          ? 'text-zinc-600'
                          : 'text-neutral-400'
                      }`}
                    >
                      {cat.label}
                    </span>
                  </div>
                </div>
              </button>
            );
          }

          // 4. CÁPSULA NEO (Moderna) — Adaptive capsule: squircle stack when narrow, full pill when wide/auto
          if (block.style === 'neon_pill') {
            return (
              <button
                key={cat.id}
                type="button"
                onClick={() => onSelectCategory(cat.id)}
                style={{ touchAction: 'manipulation' }}
                className={`${cardModeClass} group text-left transition-transform duration-200 active:scale-[0.97]`}
              >
                <div
                  data-auto-contrast={isActive && autoButtonContrast ? 'true' : 'false'}
                  className={`kh-cat-inner kh-cat-pill-surface relative border transition-all duration-200 ${
                    isActive
                      ? 'store-btn-solid border-transparent shadow-md'
                      : isLightTheme
                      ? 'bg-white border-zinc-200/90 text-zinc-700 hover:border-zinc-400 hover:bg-zinc-50'
                      : 'bg-neutral-900/90 border-neutral-800 text-neutral-300 hover:border-neutral-600 hover:text-white'
                  }`}
                >
                  <span
                    className={`w-7 h-7 rounded-full flex items-center justify-center shrink-0 ${
                      isActive
                        ? 'bg-black/15'
                        : isLightTheme
                        ? 'bg-zinc-100'
                        : 'bg-neutral-800'
                    }`}
                  >
                    {renderModernMedia('xs', 'rounded-full')}
                  </span>
                  <div className="kh-cat-text-wrap">
                    <span className="kh-cat-label font-extrabold">{cat.label}</span>
                  </div>
                  {block.showCount && (
                    <span
                      className={`kh-cat-count-adaptive text-[10px] font-mono font-black px-1.5 py-0.5 rounded-full leading-none shrink-0 ${
                        isActive
                          ? 'bg-black/20'
                          : isLightTheme
                          ? 'bg-zinc-100 text-zinc-600'
                          : 'bg-neutral-800 text-neutral-400'
                      }`}
                    >
                      {count}
                    </span>
                  )}
                </div>
              </button>
            );
          }

          // 5. LÍNEA EDITORIAL (Clean) — Minimalist navigation tab with bold bottom accent bar
          if (block.style === 'underline_tab') {
            return (
              <button
                key={cat.id}
                type="button"
                onClick={() => onSelectCategory(cat.id)}
                style={{ touchAction: 'manipulation' }}
                className={`${cardModeClass} group relative rounded-t-xl px-2.5 pt-2.5 pb-3 transition-colors duration-200 ${
                  isAutoCols ? 'px-3.5' : ''
                } ${
                  isActive
                    ? isLightTheme
                      ? 'bg-zinc-100/70 text-zinc-950'
                      : 'bg-white/[0.06] text-white'
                    : isLightTheme
                    ? 'text-zinc-500 hover:text-zinc-900 hover:bg-zinc-100/40'
                    : 'text-neutral-400 hover:text-white hover:bg-white/[0.03]'
                }`}
              >
                <div className="kh-cat-inner">
                  <span className="shrink-0 opacity-90">
                    {renderModernMedia('xs', 'rounded-md')}
                  </span>
                  <div className="kh-cat-text-wrap">
                    <span className="kh-cat-label font-extrabold">{cat.label}</span>
                  </div>
                  {block.showCount && (
                    <span
                      style={isActive ? { color: accentColor } : undefined}
                      className={`kh-cat-count-adaptive text-[10px] font-mono font-bold leading-none shrink-0 ${
                        isActive ? '' : 'opacity-60'
                      }`}
                    >
                      {count}
                    </span>
                  )}
                </div>
                <span
                  style={isActive ? { backgroundColor: accentColor } : undefined}
                  className={`absolute bottom-0 inset-x-1.5 h-[3px] rounded-full transition-all duration-200 ${
                    isActive
                      ? 'opacity-100 scale-x-100'
                      : isLightTheme
                      ? 'bg-zinc-200 opacity-60 scale-x-75 group-hover:opacity-100'
                      : 'bg-neutral-800 opacity-70 scale-x-75 group-hover:opacity-100'
                  }`}
                />
              </button>
            );
          }

          // 6. BARRA ACENTO (Ecom) — Crisp e-commerce card with top (narrow) or left (wide/auto) accent rail
          if (block.style === 'accent_rail') {
            return (
              <button
                key={cat.id}
                type="button"
                onClick={() => onSelectCategory(cat.id)}
                style={{
                  touchAction: 'manipulation',
                  ...(isActive ? { borderColor: `${accentColor}75` } : {}),
                }}
                className={`${cardModeClass} group relative rounded-2xl border overflow-hidden transition-all duration-200 active:scale-[0.98] ${
                  isActive
                    ? isLightTheme
                      ? 'bg-white text-zinc-950 shadow-sm'
                      : 'bg-neutral-900 text-white shadow-md'
                    : isLightTheme
                    ? 'bg-white/90 border-zinc-200/90 text-zinc-700 hover:border-zinc-300 hover:bg-zinc-50/80'
                    : 'bg-neutral-900/70 border-neutral-800 text-neutral-300 hover:border-neutral-700 hover:bg-neutral-900'
                }`}
              >
                <span
                  aria-hidden="true"
                  style={{
                    backgroundColor: isActive
                      ? accentColor
                      : isLightTheme
                      ? '#e4e4e7'
                      : '#262626',
                  }}
                  className="kh-cat-rail-bar transition-colors"
                />
                <div className="kh-cat-inner kh-cat-rail-inner">
                  <span
                    style={
                      isActive
                        ? { backgroundColor: `${accentColor}20`, color: accentColor }
                        : undefined
                    }
                    className={`w-8 h-8 rounded-xl flex items-center justify-center shrink-0 ${
                      isActive
                        ? ''
                        : isLightTheme
                        ? 'bg-zinc-100'
                        : 'bg-neutral-800/90'
                    }`}
                  >
                    {renderModernMedia('xs', 'rounded-lg')}
                  </span>
                  <div className="kh-cat-text-wrap">
                    <span className="kh-cat-label font-extrabold">{cat.label}</span>
                  </div>
                  {block.showCount && (
                    <span
                      style={isActive ? { backgroundColor: accentColor, color: '#09090b' } : undefined}
                      className={`kh-cat-count-adaptive text-[10px] font-mono font-black px-1.5 py-0.5 rounded-md leading-none shrink-0 ${
                        isActive
                          ? ''
                          : isLightTheme
                          ? 'bg-zinc-100 text-zinc-600'
                          : 'bg-neutral-800 text-neutral-400'
                      }`}
                    >
                      {count}
                    </span>
                  )}
                </div>
              </button>
            );
          }

          // 7. CRISTAL FROSTED (Glass) — Translucent frosted glassmorphism with luminous active halo
          if (block.style === 'frosted_glass') {
            return (
              <button
                key={cat.id}
                type="button"
                onClick={() => onSelectCategory(cat.id)}
                style={{
                  touchAction: 'manipulation',
                  ...(isActive
                    ? {
                        borderColor: `${accentColor}bb`,
                        boxShadow: `0 8px 24px -8px ${accentColor}75, inset 0 1px 0 rgba(255,255,255,0.28)`,
                      }
                    : {}),
                }}
                className={`${cardModeClass} group relative rounded-2xl border backdrop-blur-xl transition-all duration-200 active:scale-[0.97] ${
                  isAutoCols ? 'px-3.5 py-2.5' : 'p-2.5'
                } ${
                  isActive
                    ? isLightTheme
                      ? 'bg-white/90 text-zinc-950'
                      : 'bg-white/14 text-white'
                    : isLightTheme
                    ? 'bg-white/55 border-zinc-200/80 text-zinc-700 hover:bg-white/80'
                    : 'bg-white/[0.04] border-white/10 text-neutral-300 hover:bg-white/[0.08]'
                }`}
              >
                <div className="kh-cat-inner">
                  <span
                    style={
                      isActive
                        ? {
                            backgroundColor: `${accentColor}26`,
                            boxShadow: `0 0 12px -2px ${accentColor}70`,
                          }
                        : undefined
                    }
                    className={`w-8 h-8 rounded-full flex items-center justify-center shrink-0 border ${
                      isActive
                        ? 'border-white/30'
                        : isLightTheme
                        ? 'bg-white/80 border-zinc-200/70'
                        : 'bg-white/10 border-white/10'
                    }`}
                  >
                    {renderModernMedia('xs', 'rounded-full')}
                  </span>
                  <div className="kh-cat-text-wrap">
                    <span className="kh-cat-label font-extrabold">{cat.label}</span>
                  </div>
                  {block.showCount && (
                    <span
                      style={isActive ? { backgroundColor: accentColor, color: '#09090b' } : undefined}
                      className={`kh-cat-count-adaptive text-[10px] font-mono font-black px-1.5 py-0.5 rounded-full leading-none shrink-0 ${
                        isActive
                          ? ''
                          : isLightTheme
                          ? 'bg-black/5 text-zinc-600'
                          : 'bg-white/10 text-neutral-300'
                      }`}
                    >
                      {count}
                    </span>
                  )}
                </div>
              </button>
            );
          }

          // 8. BLOQUE DÚO (Bold) — High-contrast brand block with solid active fill & tinted icon well
          if (block.style === 'solid_duo') {
            return (
              <button
                key={cat.id}
                type="button"
                onClick={() => onSelectCategory(cat.id)}
                data-auto-contrast={isActive && autoButtonContrast ? 'true' : 'false'}
                style={{ touchAction: 'manipulation' }}
                className={`${cardModeClass} group relative rounded-2xl border transition-all duration-200 active:scale-[0.97] ${
                  isAutoCols ? 'px-3.5 py-2.5' : 'p-2.5'
                } ${
                  isActive
                    ? 'store-btn-solid border-transparent shadow-md'
                    : isLightTheme
                    ? 'bg-zinc-100/90 border-zinc-200/70 text-zinc-800 hover:bg-zinc-200/70'
                    : 'bg-neutral-900 border-neutral-800 text-neutral-200 hover:bg-neutral-800'
                }`}
              >
                <div className="kh-cat-inner">
                  <span
                    className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 transition-transform duration-200 group-hover:scale-105 ${
                      isActive
                        ? 'bg-black/15'
                        : isLightTheme
                        ? 'bg-white shadow-2xs'
                        : 'bg-neutral-800'
                    }`}
                  >
                    {renderModernMedia('sm', 'rounded-lg')}
                  </span>
                  <div className="kh-cat-text-wrap">
                    <span className="kh-cat-label font-black tracking-tight">{cat.label}</span>
                  </div>
                  {block.showCount && (
                    <span
                      className={`kh-cat-count-adaptive text-[10px] font-mono font-black px-1.5 py-0.5 rounded-lg leading-none shrink-0 ${
                        isActive
                          ? 'bg-black/20'
                          : isLightTheme
                          ? 'bg-white text-zinc-700'
                          : 'bg-neutral-800 text-neutral-400'
                      }`}
                    >
                      {count}
                    </span>
                  )}
                </div>
              </button>
            );
          }

          /* ================================================================
             LEGACY STYLES (preserved for backward compatibility)
             ================================================================ */

          if (block.style === 'cards') {
            return (
              <button
                key={cat.id}
                type="button"
                onClick={() => onSelectCategory(cat.id)}
                style={
                  isActive
                    ? { borderColor: accentColor, backgroundColor: `${accentColor}18` }
                    : undefined
                }
                className={`kh-cq-card ${
                  isDenseGrid ? 'p-2.5' : 'p-3.5'
                } rounded-2xl border text-left transition-all flex items-center justify-between gap-2 ${
                  isAutoCols ? 'shrink-0' : 'w-full min-w-0'
                } ${
                  isActive
                    ? isLightTheme
                      ? 'text-zinc-950 shadow-sm'
                      : 'text-white shadow-md'
                    : isLightTheme
                    ? 'bg-white border-zinc-200 text-zinc-700 hover:border-zinc-300'
                    : 'bg-neutral-900/90 border-neutral-800 text-neutral-300 hover:bg-neutral-800'
                }`}
              >
                <div className="flex items-center gap-2 min-w-0">
                  {cat.iconType === 'svg' || cat.iconType === 'image' ? (
                    <CategoryIconBadge category={cat} alt={cat.label} size={isDenseGrid ? 'sm' : 'md'} />
                  ) : cat.bannerImg ? (
                    <div className={`${isDenseGrid ? 'w-6 h-6' : 'w-8 h-8'} rounded-xl overflow-hidden shrink-0 border border-zinc-200/60 dark:border-zinc-700/60 shadow-xs`}>
                      <img src={cat.bannerImg} alt={cat.label} width={32} height={32} loading="lazy" decoding="async" className="w-full h-full object-cover" />
                    </div>
                  ) : (
                    <CategoryIconBadge category={cat} alt={cat.label} size="sm" />
                  )}
                  <span className="text-xs sm:text-sm font-bold truncate">{cat.label}</span>
                </div>
                {block.showCount && (
                  <span
                    className={`text-[10px] font-mono font-bold px-1.5 py-0.5 rounded-full shrink-0 ${
                      isActive
                        ? 'bg-black/15 dark:bg-white/15'
                        : isLightTheme
                        ? 'bg-zinc-100 text-zinc-600'
                        : 'bg-neutral-800 text-neutral-400'
                    }`}
                  >
                    {count}
                  </span>
                )}
              </button>
            );
          }

          if (block.style === 'circles') {
            return (
              <button
                key={cat.id}
                type="button"
                onClick={() => onSelectCategory(cat.id)}
                className={`kh-cq-card flex flex-col items-center gap-1.5 group ${
                  isAutoCols ? 'shrink-0 min-w-[76px]' : 'w-full min-w-0'
                }`}
              >
                <div
                  data-auto-contrast={isActive && autoButtonContrast ? 'true' : 'false'}
                  className={`${
                    isDenseGrid ? 'h-12 w-12 text-xl' : 'h-14 w-14 text-2xl'
                  } rounded-full border-2 flex items-center justify-center transition-transform group-hover:scale-105 overflow-hidden ${
                    isActive
                      ? 'store-btn-solid border-transparent shadow-md'
                      : isLightTheme
                      ? 'bg-white border-zinc-200'
                      : 'bg-neutral-900 border-neutral-800'
                  }`}
                >
                  {cat.bannerImg ? (
                    <img src={cat.bannerImg} alt={cat.label} width={56} height={56} loading="lazy" decoding="async" className="w-full h-full object-cover" />
                  ) : (
                    cat.icon
                  )}
                </div>
                <span
                  className={`text-[11px] font-bold text-center truncate max-w-full ${
                    isActive
                      ? isLightTheme
                        ? 'text-zinc-950'
                        : 'text-white'
                      : isLightTheme
                      ? 'text-zinc-600'
                      : 'text-neutral-400'
                  }`}
                >
                  {cat.label} {block.showCount ? `(${count})` : ''}
                </span>
              </button>
            );
          }

          if (block.style === 'tabs') {
            return (
              <button
                key={cat.id}
                type="button"
                onClick={() => onSelectCategory(cat.id)}
                style={isActive ? { borderBottomColor: accentColor, color: accentColor } : undefined}
                className={`kh-cq-card pb-2.5 px-2 border-b-2 text-xs sm:text-sm font-bold transition-colors flex items-center justify-center gap-1.5 ${
                  isAutoCols ? 'shrink-0 whitespace-nowrap' : 'w-full min-w-0'
                } ${
                  isActive
                    ? ''
                    : isLightTheme
                    ? 'border-transparent text-zinc-500 hover:text-zinc-900'
                    : 'border-transparent text-neutral-400 hover:text-white'
                }`}
              >
                {cat.bannerImg ? (
                  <img src={cat.bannerImg} alt={cat.label} width={16} height={16} loading="lazy" decoding="async" className="w-4 h-4 rounded-md object-cover shrink-0" />
                ) : (
                  <span className="shrink-0">{cat.icon}</span>
                )}
                <span className="truncate">{cat.label}</span>
                {block.showCount && (
                  <span className="text-[11px] opacity-75 font-mono shrink-0">({count})</span>
                )}
              </button>
            );
          }

          if (block.style === 'banners') {
            return (
              <button
                key={cat.id}
                type="button"
                onClick={() => onSelectCategory(cat.id)}
                style={isActive ? { outline: `2px solid ${accentColor}`, outlineOffset: '2px' } : undefined}
                className={`kh-cq-card relative h-20 rounded-2xl overflow-hidden group text-left ${
                  isAutoCols ? 'min-w-[150px] shrink-0' : 'w-full min-w-0'
                }`}
              >
                <img
                  src={cat.bannerImg}
                  alt={cat.label}
                  width={180}
                  height={80}
                  loading="lazy"
                  decoding="async"
                  className="absolute inset-0 w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                />
                <div className="absolute inset-0 bg-black/60" />
                <div className="relative z-10 h-full p-2.5 flex flex-col justify-end text-white">
                  <span className="text-xs font-black leading-tight flex items-center gap-1 min-w-0">
                    <span className="shrink-0">{cat.icon}</span>
                    <span className="truncate">{cat.label}</span>
                  </span>
                  {block.showCount && (
                    <span className="text-[10px] text-zinc-300 font-medium truncate">{count} opciones</span>
                  )}
                </div>
              </button>
            );
          }

          if (block.style === 'glass') {
            return (
              <button
                key={cat.id}
                type="button"
                onClick={() => onSelectCategory(cat.id)}
                style={
                  isActive
                    ? {
                        borderColor: accentColor,
                        boxShadow: `0 6px 20px -6px ${accentColor}66`,
                      }
                    : undefined
                }
                className={`kh-cq-card px-3.5 py-2.5 rounded-2xl backdrop-blur-md border transition-all flex items-center justify-between gap-2 ${
                  isAutoCols ? 'shrink-0 whitespace-nowrap' : 'w-full min-w-0'
                } ${
                  isActive
                    ? isLightTheme
                      ? 'bg-white/95 text-zinc-950 font-black'
                      : 'bg-white/15 text-white font-black'
                    : isLightTheme
                    ? 'bg-white/60 border-zinc-200/80 text-zinc-700 hover:bg-white'
                    : 'bg-neutral-900/55 border-white/10 text-neutral-300 hover:bg-neutral-900/80'
                }`}
              >
                <div className="flex items-center gap-2 min-w-0">
                  <CategoryIconBadge category={cat} alt={cat.label} size="sm" />
                  <span className="text-xs font-bold truncate">{cat.label}</span>
                </div>
                {block.showCount && (
                  <span
                    style={isActive ? { backgroundColor: accentColor, color: '#09090b' } : undefined}
                    className={`text-[10px] font-mono font-black px-1.5 py-0.5 rounded-lg shrink-0 ${
                      isActive
                        ? ''
                        : isLightTheme
                        ? 'bg-zinc-200/70 text-zinc-700'
                        : 'bg-white/10 text-neutral-300'
                    }`}
                  >
                    {count}
                  </span>
                )}
              </button>
            );
          }

          if (block.style === 'mosaic') {
            return (
              <button
                key={cat.id}
                type="button"
                onClick={() => onSelectCategory(cat.id)}
                style={isActive ? { borderColor: accentColor } : undefined}
                className={`kh-cq-card group relative rounded-2xl border-2 overflow-hidden p-3 flex flex-col items-center justify-center text-center gap-1.5 transition-all ${
                  isAutoCols ? 'min-w-[110px] shrink-0' : 'w-full min-w-0'
                } ${
                  isActive
                    ? isLightTheme
                      ? 'bg-amber-50/70 text-zinc-950 shadow-md'
                      : 'bg-neutral-900 text-white shadow-md'
                    : isLightTheme
                    ? 'bg-white border-zinc-200 text-zinc-700 hover:border-zinc-300'
                    : 'bg-neutral-900/80 border-neutral-800 text-neutral-300 hover:border-neutral-700'
                }`}
              >
                {cat.bannerImg ? (
                  <div className="w-10 h-10 rounded-xl overflow-hidden shadow-sm">
                    <img
                      src={cat.bannerImg}
                      alt={cat.label}
                      width={40}
                      height={40}
                      loading="lazy"
                      decoding="async"
                      className="w-full h-full object-cover group-hover:scale-110 transition-transform"
                    />
                  </div>
                ) : (
                  <span className="text-2xl">{cat.icon}</span>
                )}
                <span className="text-xs font-black truncate max-w-full">{cat.label}</span>
                {block.showCount && (
                  <span className="text-[10px] opacity-65 font-mono">{count} items</span>
                )}
              </button>
            );
          }

          if (block.style === 'minimal_chip') {
            return (
              <button
                key={cat.id}
                type="button"
                onClick={() => onSelectCategory(cat.id)}
                className={`kh-cq-card px-3 py-2 rounded-xl border text-xs font-bold flex items-center justify-center gap-2 transition-all ${
                  isAutoCols ? 'shrink-0 whitespace-nowrap' : 'w-full min-w-0'
                } ${
                  isActive
                    ? isLightTheme
                      ? 'bg-zinc-900 text-white border-zinc-900 shadow-xs'
                      : 'bg-white text-zinc-950 border-white shadow-xs'
                    : isLightTheme
                    ? 'bg-transparent border-zinc-200 text-zinc-600 hover:border-zinc-400'
                    : 'bg-transparent border-neutral-800 text-neutral-400 hover:border-neutral-600'
                }`}
              >
                <span
                  className="w-2 h-2 rounded-full shrink-0"
                  style={{
                    backgroundColor: isActive ? accentColor : isLightTheme ? '#d4d4d8' : '#52525b',
                  }}
                />
                <span className="truncate">{cat.label}</span>
                {block.showCount && (
                  <span className="text-[10px] opacity-70 font-mono shrink-0">{count}</span>
                )}
              </button>
            );
          }

          if (block.style === 'split_badge') {
            return (
              <button
                key={cat.id}
                type="button"
                onClick={() => onSelectCategory(cat.id)}
                style={isActive ? { borderColor: accentColor } : undefined}
                className={`kh-cq-card rounded-2xl border overflow-hidden flex items-stretch transition-all ${
                  isAutoCols ? 'shrink-0 min-w-[140px]' : 'w-full min-w-0'
                } ${
                  isActive
                    ? isLightTheme
                      ? 'bg-white text-zinc-950 shadow-sm'
                      : 'bg-neutral-900 text-white shadow-md'
                    : isLightTheme
                    ? 'bg-white border-zinc-200 text-zinc-700 hover:bg-zinc-50'
                    : 'bg-neutral-900/90 border-neutral-800 text-neutral-300 hover:bg-neutral-800'
                }`}
              >
                <div
                  style={isActive ? { backgroundColor: accentColor, color: '#09090b' } : undefined}
                  className={`px-2.5 py-2 flex items-center justify-center text-base shrink-0 ${
                    isActive
                      ? ''
                      : isLightTheme
                      ? 'bg-zinc-100 text-zinc-700'
                      : 'bg-neutral-800 text-neutral-300'
                  }`}
                >
                  {cat.icon}
                </div>
                <div className="px-2.5 py-2 flex items-center justify-between gap-1.5 flex-1 min-w-0">
                  <span className="text-xs font-bold truncate">{cat.label}</span>
                  {block.showCount && (
                    <span className="text-[10px] font-mono opacity-65 shrink-0">({count})</span>
                  )}
                </div>
              </button>
            );
          }

          if (block.style === 'app_stories') {
            return (
              <button
                key={cat.id}
                type="button"
                onClick={() => onSelectCategory(cat.id)}
                className={`kh-cq-card group flex flex-col items-center gap-1.5 transition-all ${
                  isAutoCols ? 'shrink-0 min-w-[76px]' : 'w-full min-w-0'
                }`}
              >
                <div
                  style={
                    isActive
                      ? { background: `linear-gradient(135deg, ${accentColor}, #f59e0b)` }
                      : undefined
                  }
                  className={`p-[2.5px] rounded-full transition-transform group-hover:scale-105 ${
                    isActive
                      ? 'shadow-md'
                      : isLightTheme
                      ? 'bg-zinc-200'
                      : 'bg-neutral-800'
                  }`}
                >
                  <div
                    className={`w-13 h-13 sm:w-14 sm:h-14 rounded-full flex items-center justify-center text-xl border-2 ${
                      isLightTheme
                        ? 'bg-white border-white text-zinc-800'
                        : 'bg-neutral-900 border-neutral-950 text-white'
                    }`}
                  >
                    {cat.icon}
                  </div>
                </div>
                <span
                  className={`text-[11px] font-extrabold text-center leading-tight line-clamp-1 ${
                    isActive
                      ? isLightTheme
                        ? 'text-zinc-950'
                        : 'text-white'
                      : isLightTheme
                      ? 'text-zinc-600'
                      : 'text-neutral-400'
                  }`}
                >
                  {cat.label}
                </span>
                {block.showCount && (
                  <span className="text-[9px] font-bold opacity-60 -mt-1">{count}</span>
                )}
              </button>
            );
          }

          if (block.style === 'app_dock') {
            return (
              <button
                key={cat.id}
                type="button"
                onClick={() => onSelectCategory(cat.id)}
                style={isActive ? { borderColor: accentColor } : undefined}
                className={`kh-cq-card px-3 py-2.5 rounded-2xl border flex flex-col items-center justify-center gap-1.5 transition-all active:scale-95 ${
                  isAutoCols ? 'shrink-0 min-w-[88px]' : 'w-full min-w-0'
                } ${
                  isActive
                    ? isLightTheme
                      ? 'bg-white shadow-md text-zinc-950 ring-1 ring-black/5'
                      : 'bg-neutral-900 shadow-lg text-white ring-1 ring-white/10'
                    : isLightTheme
                    ? 'bg-zinc-100/80 border-zinc-200/80 text-zinc-600 hover:bg-white'
                    : 'bg-neutral-900/60 border-neutral-800 text-neutral-400 hover:bg-neutral-900'
                }`}
              >
                <span
                  style={isActive ? { backgroundColor: `${accentColor}22`, color: accentColor } : undefined}
                  className={`w-9 h-9 rounded-xl flex items-center justify-center text-lg transition-colors ${
                    isActive ? '' : isLightTheme ? 'bg-white shadow-2xs' : 'bg-neutral-800'
                  }`}
                >
                  {cat.icon}
                </span>
                <span className="text-[11px] font-extrabold truncate max-w-full">
                  {cat.label}
                </span>
                {block.showCount && (
                  <span className="text-[9px] font-mono opacity-60 leading-none">{count} items</span>
                )}
              </button>
            );
          }

          if (block.style === 'ecom_segmented') {
            return (
              <button
                key={cat.id}
                type="button"
                onClick={() => onSelectCategory(cat.id)}
                className={`kh-cq-card px-3.5 py-2 rounded-xl text-xs font-extrabold flex items-center justify-center gap-2 transition-all ${
                  isAutoCols ? 'shrink-0 whitespace-nowrap' : 'w-full min-w-0'
                } ${
                  isActive
                    ? isLightTheme
                      ? 'bg-white text-zinc-950 shadow-sm ring-1 ring-black/10'
                      : 'bg-neutral-800 text-white shadow-sm ring-1 ring-white/15'
                    : isLightTheme
                    ? 'bg-zinc-100/70 text-zinc-600 hover:text-zinc-900'
                    : 'bg-neutral-900/60 text-neutral-400 hover:text-white'
                }`}
              >
                <span className="text-sm shrink-0">{cat.icon}</span>
                <span className="truncate">{cat.label}</span>
                {block.showCount && (
                  <span
                    style={isActive ? { backgroundColor: accentColor, color: '#09090b' } : undefined}
                    className={`px-1.5 py-0.5 rounded-full text-[10px] font-black leading-none shrink-0 ${
                      isActive
                        ? ''
                        : isLightTheme
                        ? 'bg-zinc-200/80 text-zinc-600'
                        : 'bg-neutral-800 text-neutral-400'
                    }`}
                  >
                    {count}
                  </span>
                )}
              </button>
            );
          }

          if (block.style === 'ecom_tile') {
            return (
              <button
                key={cat.id}
                type="button"
                onClick={() => onSelectCategory(cat.id)}
                style={isActive ? { borderColor: accentColor } : undefined}
                className={`kh-cq-card p-3 rounded-2xl border flex items-center gap-2.5 text-left transition-all active:scale-[0.98] ${
                  isAutoCols ? 'shrink-0 min-w-[150px]' : 'w-full min-w-0'
                } ${
                  isActive
                    ? isLightTheme
                      ? 'bg-white text-zinc-950 shadow-sm'
                      : 'bg-neutral-900 text-white shadow-md'
                    : isLightTheme
                    ? 'bg-white/80 border-zinc-200 text-zinc-700 hover:border-zinc-300'
                    : 'bg-neutral-950/70 border-neutral-800 text-neutral-300 hover:border-neutral-700'
                }`}
              >
                <div
                  style={isActive ? { backgroundColor: accentColor, color: '#09090b' } : undefined}
                  className={`w-10 h-10 rounded-xl flex items-center justify-center text-lg shrink-0 ${
                    isActive
                      ? 'shadow-xs'
                      : isLightTheme
                      ? 'bg-zinc-100'
                      : 'bg-neutral-900'
                  }`}
                >
                  {cat.icon}
                </div>
                <div className="min-w-0 flex-1">
                  <span className="text-xs font-extrabold block truncate">{cat.label}</span>
                  {block.showCount && (
                    <span className="text-[10px] opacity-60 block">{count} opciones</span>
                  )}
                </div>
              </button>
            );
          }

          // Default: 'pills' (Pastillas)
          return (
            <button
              key={cat.id}
              type="button"
              onClick={() => onSelectCategory(cat.id)}
              data-auto-contrast={isActive && autoButtonContrast ? 'true' : 'false'}
              style={{ touchAction: 'manipulation' }}
              className={`kh-cq-card flex items-center justify-center gap-1.5 px-3.5 py-2.5 rounded-2xl text-xs sm:text-sm font-bold active:scale-[0.97] transition-all ${
                isAutoCols ? 'shrink-0 whitespace-nowrap' : 'w-full min-w-0'
              } ${
                isActive
                  ? 'store-btn-solid shadow-sm'
                  : isLightTheme
                  ? 'bg-white border border-zinc-200 text-zinc-700 hover:bg-zinc-100'
                  : 'bg-neutral-900 border border-neutral-800 text-neutral-300 hover:bg-neutral-800 hover:text-white'
              }`}
            >
              {cat.iconType === 'svg' || cat.iconType === 'image' ? (
                <CategoryIconBadge category={cat} alt={cat.label} size="xs" />
              ) : cat.bannerImg ? (
                <img src={cat.bannerImg} alt={cat.label} width={16} height={16} loading="lazy" decoding="async" className="w-4 h-4 rounded-full object-cover shrink-0" />
              ) : (
                <CategoryIconBadge category={cat} alt={cat.label} size="xs" />
              )}
              <span className="truncate">{cat.label}</span>
              {block.showCount && (
                <span
                  className={`text-[10px] px-1.5 py-0.2 rounded-full font-mono shrink-0 ${
                    isActive
                      ? 'bg-black/15'
                      : isLightTheme
                      ? 'bg-zinc-100 text-zinc-500'
                      : 'bg-neutral-800 text-neutral-400'
                  }`}
                >
                  {count}
                </span>
              )}
            </button>
          );
        })}
      </div>
    </div>
  );
};

/* ============================================================================
   3. PRODUCT GRID WIDGET (10 Card Styles + Container Queries + Exact Columns)
   ============================================================================ */
interface StoreProductGridWidgetProps {
  block: ProductGridBlockConfig;
  viewport: BuilderViewport;
  isLightTheme: boolean;
  accentColor: string;
  autoButtonContrast?: boolean;
  products: Product[];
  activeCategory: string;
  searchQuery: string;
  onSelectProduct: (product: Product, imgEl?: HTMLImageElement | null) => void;
  onQuickViewProduct: (product: Product) => void;
  onResetCategory?: () => void;
  onOpenLocationModal?: () => void;
  isAboveFold?: boolean;
  isBuilderMode?: boolean;
}

export const StoreProductGridWidget: React.FC<StoreProductGridWidgetProps> = ({
  block,
  viewport,
  isLightTheme,
  accentColor,
  autoButtonContrast = false,
  products,
  activeCategory,
  searchQuery,
  onSelectProduct,
  onQuickViewProduct,
  onResetCategory,
  onOpenLocationModal,
  isAboveFold = false,
  isBuilderMode = false,
}) => {
  const carouselRef = useRef<HTMLDivElement>(null);
  const [visibleLimit, setVisibleLimit] = useState<number>(block.maxInitialProducts || 10);

  useEffect(() => {
    setVisibleLimit(block.maxInitialProducts || 10);
  }, [block.maxInitialProducts, activeCategory, block.categoryFilter]);

  const matchingProducts = useMemo(() => {
    // Keep available products first, unavailable last (shown clearly as "Agotado" without breaking the grid)
    const sorted = [...products].sort((a, b) => Number(b.isAvailable) - Number(a.isAvailable));

    // 1. Check Manual IDs filter if specified (supports 1-based index like "1, 4, 7" OR product IDs)
    const rawManual = (block.manualIds || '').trim();
    let pool = sorted;
    if (rawManual) {
      const tokens = rawManual
        .split(',')
        .map(s => s.trim())
        .filter(Boolean);
      if (tokens.length > 0) {
        pool = sorted.filter((p, idx) => {
          const oneBased = String(idx + 1);
          return tokens.includes(oneBased) || tokens.includes(p.id);
        });
      }
    } else {
      // 2. Category filter
      if (block.categoryFilter === 'active_sync') {
        if (activeCategory !== 'todos') {
          pool = pool.filter(p => p.category === activeCategory);
        }
      } else if (block.categoryFilter !== 'all') {
        pool = pool.filter(p => p.category === block.categoryFilter);
      }
    }

    // 3. Search query filter (when synced or global search active)
    const q = searchQuery.trim().toLowerCase();
    if (q) {
      pool = pool.filter(
        p =>
          p.name.toLowerCase().includes(q) ||
          p.description.toLowerCase().includes(q) ||
          p.category.toLowerCase().includes(q)
      );
    }

    return pool;
  }, [products, block.manualIds, block.categoryFilter, activeCategory, searchQuery]);

  const displayedProducts = useMemo(
    () => matchingProducts.slice(0, Math.max(1, visibleLimit)),
    [matchingProducts, visibleLimit]
  );

  const resolvedCols = Math.max(
    1,
    Number(
      viewport === 'mobile'
        ? block.columnsMobile
        : viewport === 'tablet'
        ? block.columnsTablet
        : block.columnsDesktop
    ) || 1
  );

  const isDense =
    (viewport === 'mobile' && resolvedCols >= 2) ||
    (viewport === 'tablet' && resolvedCols >= 3) ||
    (viewport === 'desktop' && resolvedCols >= 5);

  const headingLabel =
    block.title && block.title.trim()
      ? block.title
      : block.categoryFilter === 'active_sync'
      ? getStoreCategories().find(c => c.id === activeCategory)?.label || 'Catálogo'
      : '';

  const renderCard = (product: Product, cardIdx = 0) => {
    const shouldLazyLoadImg = !isAboveFold || cardIdx >= 8;
    const lowestPrice =
      product.hasSizes && product.sizes.length > 0
        ? Math.min(...product.sizes.filter(s => s.enabled).map(s => s.price))
        : product.basePrice;

    const enabledSizes = product.hasSizes
      ? product.sizes.filter(s => s.enabled).map(s => s.name)
      : [];

    /* ======================================================================
       THEME-EXCLUSIVE PRODUCT CARDS: BRASAS NOCTURNAS (DARK)
       ====================================================================== */

    // BRASAS CARD 1: BRASA GOURMET — Obsidian card, bleed image, floating amber price & warm CTA
    if (block.cardStyle === 'brasas_gourmet') {
      return (
        <div
          key={product.id}
          onClick={() => onSelectProduct(product)}
          className="kh-cq-card group relative rounded-2xl overflow-hidden border border-white/[0.08] hover:border-amber-500/45 bg-[#111218] text-white cursor-pointer transition-all duration-200 hover:-translate-y-0.5 hover:shadow-[0_14px_34px_-14px_rgba(245,158,11,0.35)] flex flex-col"
        >
          <div className={`relative w-full ${block.squareImage ? 'aspect-square' : 'aspect-[4/3]'} overflow-hidden bg-[#09090d]`}>
            <img
              src={product.imageUrl}
              alt={product.name}
              loading={shouldLazyLoadImg ? 'lazy' : 'eager'}
              decoding="async"
              className={`w-full h-full ${block.imageFit === 'contain' ? 'object-contain p-2' : 'object-cover'} transition-transform duration-500 group-hover:scale-105`}
            />
            <div className="pointer-events-none absolute inset-x-0 bottom-0 h-20 bg-gradient-to-t from-[#111218] via-[#111218]/60 to-transparent" />
            {product.badge && (
              <span
                style={{ backgroundColor: accentColor }}
                className="absolute top-2.5 left-2.5 px-2.5 py-0.5 rounded-full text-[10px] font-black uppercase tracking-wider text-zinc-950 shadow-sm"
              >
                {product.badge}
              </span>
            )}
            {block.showPrice && (
              <span className="absolute bottom-2.5 right-2.5 px-2.5 py-1 rounded-xl bg-[#09090d]/90 border border-amber-500/35 backdrop-blur-md text-xs font-black font-mono text-amber-400">
                S/ {lowestPrice.toFixed(2)}
              </span>
            )}
          </div>
          <div className="p-3.5 sm:p-4 flex-1 flex flex-col justify-between gap-3">
            <div className="space-y-1.5">
              <h4 className="kh-cq-title font-black tracking-tight text-white line-clamp-2">
                {product.name}
              </h4>
              {block.showDescription && (
                <p className="text-xs text-zinc-400 line-clamp-2 leading-relaxed">
                  {product.description}
                </p>
              )}
              {block.showVariants && enabledSizes.length > 0 && (
                <div className="flex flex-wrap gap-1 pt-0.5">
                  {enabledSizes.slice(0, 3).map(sz => (
                    <span
                      key={sz}
                      className="text-[10px] px-2 py-0.5 rounded-md bg-white/[0.05] border border-white/[0.08] text-zinc-300 font-semibold"
                    >
                      {sz}
                    </span>
                  ))}
                </div>
              )}
            </div>
            {block.quickViewButton && (
              <button
                type="button"
                data-auto-contrast={autoButtonContrast ? 'true' : 'false'}
                className="store-btn-solid w-full py-2.5 px-3 rounded-xl text-xs font-black tracking-wide flex items-center justify-center gap-1.5 transition-opacity hover:opacity-95"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Ordenar</span>
              </button>
            )}
          </div>
        </div>
      );
    }

    // BRASAS CARD 2: HORNO DE LEÑA — Editorial horizontal dark card with framed photo & ember accent
    if (block.cardStyle === 'brasas_horno') {
      return (
        <div
          key={product.id}
          onClick={() => onSelectProduct(product)}
          className="kh-cq-card group rounded-2xl border border-white/[0.08] hover:border-amber-500/40 bg-[#12131a] p-3 text-white cursor-pointer transition-all duration-200 hover:bg-[#161822]"
        >
          <div className="flex items-stretch gap-3.5">
            <div className="relative w-24 h-24 sm:w-28 sm:h-28 rounded-xl overflow-hidden bg-[#09090d] border border-white/[0.08] shrink-0">
              <img
                src={product.imageUrl}
                alt={product.name}
                loading={shouldLazyLoadImg ? 'lazy' : 'eager'}
                decoding="async"
                className="w-full h-full object-cover transition-transform duration-500 group-hover:scale-105"
              />
              {product.badge && (
                <span
                  style={{ backgroundColor: accentColor }}
                  className="absolute bottom-1.5 left-1.5 px-1.5 py-0.5 rounded-md text-[9px] font-black uppercase text-zinc-950 max-w-[90%] truncate"
                >
                  {product.badge}
                </span>
              )}
            </div>
            <div className="flex-1 min-w-0 flex flex-col justify-between gap-2">
              <div className="space-y-1">
                <h4 className="font-black text-sm tracking-tight text-white line-clamp-2">
                  {product.name}
                </h4>
                {block.showDescription && (
                  <p className="text-[11px] text-zinc-400 line-clamp-2 leading-snug">
                    {product.description}
                  </p>
                )}
              </div>
              <div className="flex items-center justify-between gap-2 pt-1 border-t border-white/[0.06]">
                {block.showPrice && (
                  <span className="font-mono font-black text-sm" style={{ color: accentColor }}>
                    S/ {lowestPrice.toFixed(2)}
                  </span>
                )}
                {block.quickViewButton && (
                  <span
                    data-auto-contrast={autoButtonContrast ? 'true' : 'false'}
                    className="store-btn-solid inline-flex items-center justify-center w-8 h-8 rounded-full shadow-sm transition-transform group-hover:scale-105 shrink-0"
                  >
                    <Plus className="w-4 h-4" />
                  </span>
                )}
              </div>
            </div>
          </div>
        </div>
      );
    }

    // BRASAS CARD 3: NOCTURNA GLASS — Smoked glassmorphism card with inset photo & luminous pill CTA
    if (block.cardStyle === 'brasas_nocturna') {
      return (
        <div
          key={product.id}
          onClick={() => onSelectProduct(product)}
          className="kh-cq-card group rounded-3xl border border-white/[0.1] hover:border-amber-500/45 bg-white/[0.035] backdrop-blur-md p-2.5 text-white cursor-pointer transition-all duration-200 hover:bg-white/[0.06] flex flex-col gap-3"
        >
          <div className={`relative w-full ${block.squareImage ? 'aspect-square' : 'aspect-[4/3]'} rounded-2xl overflow-hidden bg-[#09090d]`}>
            <img
              src={product.imageUrl}
              alt={product.name}
              loading={shouldLazyLoadImg ? 'lazy' : 'eager'}
              decoding="async"
              className="w-full h-full object-cover transition-transform duration-500 group-hover:scale-105"
            />
            {product.badge && (
              <span className="absolute top-2 left-2 px-2.5 py-0.5 rounded-full bg-black/75 border border-amber-500/40 text-amber-300 text-[10px] font-black uppercase backdrop-blur-md">
                {product.badge}
              </span>
            )}
          </div>
          <div className="px-1.5 pb-1 flex-1 flex flex-col justify-between gap-2.5">
            <div>
              <h4 className="font-black text-sm text-white line-clamp-2">{product.name}</h4>
              {block.showDescription && (
                <p className="text-[11px] text-zinc-400 line-clamp-2 mt-1">{product.description}</p>
              )}
            </div>
            <div className="flex items-center justify-between gap-2 pt-1">
              {block.showPrice && (
                <span className="font-mono font-black text-sm text-amber-400">
                  S/ {lowestPrice.toFixed(2)}
                </span>
              )}
              {block.quickViewButton && (
                <span
                  data-auto-contrast={autoButtonContrast ? 'true' : 'false'}
                  className="store-btn-solid inline-flex items-center gap-1 px-3 py-1.5 rounded-full text-[11px] font-black whitespace-nowrap"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Agregar</span>
                </span>
              )}
            </div>
          </div>
        </div>
      );
    }

    /* ======================================================================
       THEME-EXCLUSIVE PRODUCT CARDS: HUT EXPRESS (ROJO & BLANCO)
       ====================================================================== */

    // HUT CARD 1: COMBO EXPRESS — High-conversion white fast-food card with crimson CTA
    if (block.cardStyle === 'hut_combo') {
      return (
        <div
          key={product.id}
          onClick={() => onSelectProduct(product)}
          className="kh-cq-card group rounded-2xl overflow-hidden border border-zinc-200 hover:border-red-500/60 bg-white text-zinc-900 cursor-pointer transition-all duration-200 hover:shadow-lg flex flex-col"
        >
          <div className={`relative w-full ${block.squareImage ? 'aspect-square' : 'aspect-[4/3]'} overflow-hidden bg-zinc-100`}>
            <img
              src={product.imageUrl}
              alt={product.name}
              loading={shouldLazyLoadImg ? 'lazy' : 'eager'}
              decoding="async"
              className={`w-full h-full ${block.imageFit === 'contain' ? 'object-contain p-2' : 'object-cover'} transition-transform duration-300 group-hover:scale-105`}
            />
            {product.badge && (
              <span
                style={{ backgroundColor: accentColor }}
                className="absolute top-2.5 left-0 px-2.5 py-1 rounded-r-full text-[10px] font-black uppercase tracking-wider text-white shadow-sm"
              >
                {product.badge}
              </span>
            )}
          </div>
          <div className="p-3 sm:p-3.5 flex-1 flex flex-col justify-between gap-2.5">
            <div className="space-y-1">
              <h4 className="kh-cq-title font-black text-zinc-900 line-clamp-2 leading-snug">
                {product.name}
              </h4>
              {block.showDescription && (
                <p className="text-[11px] text-zinc-500 line-clamp-2 leading-snug">
                  {product.description}
                </p>
              )}
            </div>
            <div className="space-y-2 pt-1">
              {block.showPrice && (
                <div className="flex items-baseline justify-between gap-1">
                  <span className="text-[10px] font-bold uppercase text-zinc-400">Desde</span>
                  <span className="font-black text-base tabular-nums" style={{ color: accentColor }}>
                    S/ {lowestPrice.toFixed(2)}
                  </span>
                </div>
              )}
              {block.quickViewButton && (
                <button
                  type="button"
                  data-auto-contrast={autoButtonContrast ? 'true' : 'false'}
                  className="store-btn-solid w-full py-2 px-3 rounded-xl text-xs font-black uppercase tracking-wide flex items-center justify-center gap-1.5 hover:opacity-95 transition-opacity"
                >
                  <span>¡Pedir Ahora!</span>
                </button>
              )}
            </div>
          </div>
        </div>
      );
    }

    // HUT CARD 2: FILA FAST-FOOD — Fast horizontal white card with quick crimson + button
    if (block.cardStyle === 'hut_fast_row') {
      return (
        <div
          key={product.id}
          onClick={() => onSelectProduct(product)}
          className="kh-cq-card group rounded-2xl border border-zinc-200 hover:border-red-500/60 bg-white p-2.5 sm:p-3 text-zinc-900 cursor-pointer transition-all hover:shadow-md"
        >
          <div className="flex items-center gap-3">
            <div className="relative w-20 h-20 sm:w-24 sm:h-24 rounded-xl overflow-hidden bg-zinc-100 shrink-0">
              <img
                src={product.imageUrl}
                alt={product.name}
                loading={shouldLazyLoadImg ? 'lazy' : 'eager'}
                decoding="async"
                className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-105"
              />
            </div>
            <div className="flex-1 min-w-0 space-y-1">
              {product.badge && (
                <span
                  style={{ color: accentColor }}
                  className="inline-block text-[10px] font-black uppercase tracking-wider"
                >
                  {product.badge}
                </span>
              )}
              <h4 className="font-black text-xs sm:text-sm text-zinc-900 line-clamp-2 leading-tight">
                {product.name}
              </h4>
              {block.showDescription && (
                <p className="text-[11px] text-zinc-500 line-clamp-2">{product.description}</p>
              )}
              <div className="flex items-center justify-between gap-2 pt-1">
                {block.showPrice && (
                  <span className="font-black text-sm tabular-nums" style={{ color: accentColor }}>
                    S/ {lowestPrice.toFixed(2)}
                  </span>
                )}
                {block.quickViewButton && (
                  <span
                    data-auto-contrast={autoButtonContrast ? 'true' : 'false'}
                    className="store-btn-solid inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-black whitespace-nowrap shrink-0"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Agregar</span>
                  </span>
                )}
              </div>
            </div>
          </div>
        </div>
      );
    }

    // HUT CARD 3: PROMO CARMESÍ — Clean white card with dark price pill & fast-action arrow CTA
    if (block.cardStyle === 'hut_promo_card') {
      return (
        <div
          key={product.id}
          onClick={() => onSelectProduct(product)}
          className="kh-cq-card group rounded-2xl overflow-hidden border-2 border-zinc-200/90 hover:border-red-600 bg-white text-zinc-900 cursor-pointer transition-all duration-200 hover:shadow-lg flex flex-col"
        >
          <div className={`relative w-full ${block.squareImage ? 'aspect-square' : 'aspect-[4/3]'} overflow-hidden bg-zinc-100`}>
            <img
              src={product.imageUrl}
              alt={product.name}
              loading={shouldLazyLoadImg ? 'lazy' : 'eager'}
              decoding="async"
              className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-105"
            />
            {block.showPrice && (
              <span className="absolute bottom-2 right-2 px-2.5 py-1 rounded-full bg-zinc-950 text-white text-xs font-black tabular-nums shadow-md">
                S/ {lowestPrice.toFixed(2)}
              </span>
            )}
          </div>
          <div className="p-3 flex-1 flex flex-col justify-between gap-2.5">
            <div>
              <h4 className="font-black text-xs sm:text-sm text-zinc-900 line-clamp-2">
                {product.name}
              </h4>
              {block.showDescription && (
                <p className="text-[11px] text-zinc-500 line-clamp-2 mt-1">{product.description}</p>
              )}
            </div>
            {block.quickViewButton && (
              <span
                data-auto-contrast={autoButtonContrast ? 'true' : 'false'}
                className="store-btn-solid w-full py-2 px-3 rounded-full text-[11px] font-black flex items-center justify-center gap-1.5"
              >
                <span>Ver y Ordenar</span>
                <ChevronRight className="w-3.5 h-3.5" />
              </span>
            )}
          </div>
        </div>
      );
    }

    /* ======================================================================
       THEME-EXCLUSIVE PRODUCT CARDS: ATELIER BOTÁNICO (CREMA & OLIVA)
       ====================================================================== */

    // ATELIER CARD 1: VITRINA EDITORIAL — Warm white card, inset photo, terracotta badge & olive CTA
    if (block.cardStyle === 'atelier_editorial') {
      return (
        <div
          key={product.id}
          onClick={() => onSelectProduct(product)}
          className="kh-cq-card group rounded-3xl border border-[#E5DEC9] hover:border-[#234B36]/55 bg-[#FFFDF8] p-3 text-[#1F241F] cursor-pointer transition-all duration-200 hover:-translate-y-0.5 hover:shadow-[0_14px_30px_-14px_rgba(35,75,54,0.2)] flex flex-col gap-3"
        >
          <div className={`relative w-full ${block.squareImage ? 'aspect-square' : 'aspect-[4/3]'} rounded-2xl overflow-hidden bg-[#F3EDE0]`}>
            <img
              src={product.imageUrl}
              alt={product.name}
              loading={shouldLazyLoadImg ? 'lazy' : 'eager'}
              decoding="async"
              className={`w-full h-full ${block.imageFit === 'contain' ? 'object-contain p-2' : 'object-cover'} transition-transform duration-500 group-hover:scale-105`}
            />
            {product.badge && (
              <span className="absolute top-2.5 left-2.5 px-2.5 py-0.5 rounded-full bg-[#C85A32] text-white text-[10px] font-black uppercase tracking-wider shadow-xs">
                {product.badge}
              </span>
            )}
          </div>
          <div className="px-1 flex-1 flex flex-col justify-between gap-3">
            <div className="space-y-1.5">
              <h4 className="kh-cq-title font-black tracking-tight text-[#1F241F] line-clamp-2">
                {product.name}
              </h4>
              {block.showDescription && (
                <p className="text-xs text-[#5E665D] line-clamp-2 leading-relaxed">
                  {product.description}
                </p>
              )}
              {block.showVariants && enabledSizes.length > 0 && (
                <div className="flex flex-wrap gap-1 pt-0.5">
                  {enabledSizes.slice(0, 3).map(sz => (
                    <span
                      key={sz}
                      className="text-[10px] px-2 py-0.5 rounded-full bg-[#EFE9DC] text-[#3E473D] font-semibold"
                    >
                      {sz}
                    </span>
                  ))}
                </div>
              )}
            </div>
            <div className="flex items-center justify-between gap-2 pt-2 border-t border-[#EFE9DC]">
              {block.showPrice && (
                <span className="font-black text-base tabular-nums" style={{ color: accentColor }}>
                  S/ {lowestPrice.toFixed(2)}
                </span>
              )}
              {block.quickViewButton && (
                <button
                  type="button"
                  data-auto-contrast={autoButtonContrast ? 'true' : 'false'}
                  className="store-btn-solid inline-flex items-center gap-1 px-3.5 py-1.5 rounded-full text-xs font-black whitespace-nowrap hover:opacity-95 transition-opacity"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Agregar</span>
                </button>
              )}
            </div>
          </div>
        </div>
      );
    }

    // ATELIER CARD 2: CARTA DE BISTRÓ — Horizontal menu-sheet card with warm cream paper feel
    if (block.cardStyle === 'atelier_menu_sheet') {
      return (
        <div
          key={product.id}
          onClick={() => onSelectProduct(product)}
          className="kh-cq-card group rounded-2xl border border-[#DDD5C7] hover:border-[#234B36]/55 bg-[#FFFDF8] p-3 sm:p-3.5 text-[#1F241F] cursor-pointer transition-all hover:shadow-md"
        >
          <div className="flex items-stretch gap-3.5">
            <div className="relative w-24 h-24 sm:w-28 sm:h-28 rounded-2xl overflow-hidden bg-[#F3EDE0] border border-[#E5DEC9] shrink-0">
              <img
                src={product.imageUrl}
                alt={product.name}
                loading={shouldLazyLoadImg ? 'lazy' : 'eager'}
                decoding="async"
                className="w-full h-full object-cover transition-transform duration-500 group-hover:scale-105"
              />
            </div>
            <div className="flex-1 min-w-0 flex flex-col justify-between gap-2">
              <div className="space-y-1">
                {product.badge && (
                  <span className="inline-block text-[10px] font-black uppercase tracking-[0.12em] text-[#C85A32]">
                    {product.badge}
                  </span>
                )}
                <h4 className="font-black text-sm sm:text-[15px] tracking-tight text-[#1F241F] line-clamp-2 leading-snug">
                  {product.name}
                </h4>
                {block.showDescription && (
                  <p className="text-[11px] text-[#5E665D] line-clamp-2 leading-relaxed">
                    {product.description}
                  </p>
                )}
              </div>
              <div className="flex items-center justify-between gap-2 pt-1.5 border-t border-dashed border-[#DDD5C7]">
                {block.showPrice && (
                  <span className="font-black text-sm tabular-nums" style={{ color: accentColor }}>
                    S/ {lowestPrice.toFixed(2)}
                  </span>
                )}
                {block.quickViewButton && (
                  <span
                    data-auto-contrast={autoButtonContrast ? 'true' : 'false'}
                    className="store-btn-solid inline-flex items-center gap-1 px-3 py-1 rounded-full text-[11px] font-black whitespace-nowrap shrink-0"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Pedir</span>
                  </span>
                )}
              </div>
            </div>
          </div>
        </div>
      );
    }

    // ATELIER CARD 3: TARJETA TERRACOTA — Warm sand-tinted card with floating cream price & olive CTA
    if (block.cardStyle === 'atelier_terracotta') {
      return (
        <div
          key={product.id}
          onClick={() => onSelectProduct(product)}
          className="kh-cq-card group rounded-3xl overflow-hidden border border-[#DDD5C7] hover:border-[#C85A32]/65 bg-[#F3EDE0] text-[#1F241F] cursor-pointer transition-all duration-200 hover:shadow-lg flex flex-col"
        >
          <div className={`relative w-full ${block.squareImage ? 'aspect-square' : 'aspect-[4/3]'} overflow-hidden bg-[#E7DFCE]`}>
            <img
              src={product.imageUrl}
              alt={product.name}
              loading={shouldLazyLoadImg ? 'lazy' : 'eager'}
              decoding="async"
              className="w-full h-full object-cover transition-transform duration-500 group-hover:scale-105"
            />
            {block.showPrice && (
              <span className="absolute bottom-2.5 left-2.5 px-3 py-1 rounded-full bg-[#FFFDF8]/95 border border-[#DDD5C7] text-[#234B36] text-xs font-black tabular-nums shadow-sm">
                S/ {lowestPrice.toFixed(2)}
              </span>
            )}
          </div>
          <div className="p-3.5 flex-1 flex flex-col justify-between gap-3">
            <div>
              <h4 className="font-black text-sm text-[#1F241F] line-clamp-2">{product.name}</h4>
              {block.showDescription && (
                <p className="text-[11px] text-[#5E665D] line-clamp-2 mt-1">{product.description}</p>
              )}
            </div>
            {block.quickViewButton && (
              <button
                type="button"
                data-auto-contrast={autoButtonContrast ? 'true' : 'false'}
                className="store-btn-solid w-full py-2.5 px-3 rounded-full text-xs font-black flex items-center justify-center gap-1.5 hover:opacity-95 transition-opacity"
              >
                <span>Ordenar</span>
                <ChevronRight className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        </div>
      );
    }

    /* ======================================================================
       THEME-EXCLUSIVE PRODUCT CARDS: COSTA AZUL (COBALTO & CORAL)
       ====================================================================== */

    // COSTA CARD 1: TARJETA FLASH — Crisp white card with coral flash badge, cobalt price & coral CTA
    if (block.cardStyle === 'costa_flash') {
      return (
        <div
          key={product.id}
          onClick={() => onSelectProduct(product)}
          className="kh-cq-card group rounded-3xl overflow-hidden border border-sky-100 hover:border-sky-300 bg-white text-[#0A2540] cursor-pointer transition-all duration-200 hover:-translate-y-0.5 hover:shadow-[0_14px_30px_-12px_rgba(15,76,129,0.2)] flex flex-col"
        >
          <div className={`relative w-full ${block.squareImage ? 'aspect-square' : 'aspect-[4/3]'} overflow-hidden bg-[#EAF3FA]`}>
            <img
              src={product.imageUrl}
              alt={product.name}
              loading={shouldLazyLoadImg ? 'lazy' : 'eager'}
              decoding="async"
              className={`w-full h-full ${block.imageFit === 'contain' ? 'object-contain p-2' : 'object-cover'} transition-transform duration-400 group-hover:scale-105`}
            />
            {product.badge && (
              <span className="absolute top-2.5 left-2.5 px-2.5 py-0.5 rounded-full bg-[#FF6B57] text-white text-[10px] font-black uppercase tracking-wider shadow-xs">
                {product.badge}
              </span>
            )}
          </div>
          <div className="p-3.5 flex-1 flex flex-col justify-between gap-3">
            <div className="space-y-1">
              <h4 className="kh-cq-title font-black tracking-tight text-[#0A2540] line-clamp-2">
                {product.name}
              </h4>
              {block.showDescription && (
                <p className="text-[11px] text-slate-500 line-clamp-2 leading-relaxed">
                  {product.description}
                </p>
              )}
            </div>
            <div className="flex items-center justify-between gap-2 pt-2 border-t border-sky-100">
              {block.showPrice && (
                <span className="font-black text-base tabular-nums" style={{ color: accentColor }}>
                  S/ {lowestPrice.toFixed(2)}
                </span>
              )}
              {block.quickViewButton && (
                <button
                  type="button"
                  className="inline-flex items-center gap-1 px-3.5 py-1.5 rounded-full bg-[#FF6B57] hover:opacity-95 text-white text-xs font-black whitespace-nowrap transition-opacity shadow-xs"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Flash</span>
                </button>
              )}
            </div>
          </div>
        </div>
      );
    }

    // COSTA CARD 2: FILA 1-TOQUE — Ultra-fast app delivery horizontal row with round coral + button
    if (block.cardStyle === 'costa_quick_row') {
      return (
        <div
          key={product.id}
          onClick={() => onSelectProduct(product)}
          className="kh-cq-card group rounded-2xl border border-sky-100 hover:border-sky-300 bg-white hover:bg-[#F9FCFF] p-3 text-[#0A2540] cursor-pointer transition-all hover:shadow-md"
        >
          <div className="flex items-center gap-3">
            <div className="relative w-20 h-20 sm:w-24 sm:h-24 rounded-2xl overflow-hidden bg-[#EAF3FA] border border-sky-100 shrink-0">
              <img
                src={product.imageUrl}
                alt={product.name}
                loading={shouldLazyLoadImg ? 'lazy' : 'eager'}
                decoding="async"
                className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-105"
              />
            </div>
            <div className="flex-1 min-w-0 space-y-1">
              {product.badge && (
                <span className="inline-block text-[10px] font-black uppercase tracking-wider text-[#FF6B57]">
                  {product.badge}
                </span>
              )}
              <h4 className="font-black text-xs sm:text-sm text-[#0A2540] line-clamp-2 leading-snug">
                {product.name}
              </h4>
              {block.showDescription && (
                <p className="text-[11px] text-slate-500 line-clamp-2">{product.description}</p>
              )}
              <div className="flex items-center justify-between gap-2 pt-1">
                {block.showPrice && (
                  <span className="font-black text-sm tabular-nums" style={{ color: accentColor }}>
                    S/ {lowestPrice.toFixed(2)}
                  </span>
                )}
                {block.quickViewButton && (
                  <span className="inline-flex items-center justify-center w-8 h-8 rounded-full bg-[#FF6B57] text-white shadow-xs group-hover:scale-105 transition-transform shrink-0">
                    <Plus className="w-4 h-4" />
                  </span>
                )}
              </div>
            </div>
          </div>
        </div>
      );
    }

    // COSTA CARD 3: VITRINA COBALTO — White coastal card with top cobalt stripe & solid cobalt CTA
    if (block.cardStyle === 'costa_card_mar') {
      return (
        <div
          key={product.id}
          onClick={() => onSelectProduct(product)}
          className="kh-cq-card group rounded-2xl overflow-hidden border border-sky-200/80 hover:border-[#0F4C81] bg-white text-[#0A2540] cursor-pointer transition-all duration-200 hover:shadow-lg flex flex-col"
        >
          <div className="h-1 w-full" style={{ backgroundColor: accentColor }} />
          <div className={`relative w-full ${block.squareImage ? 'aspect-square' : 'aspect-[4/3]'} overflow-hidden bg-[#EAF3FA]`}>
            <img
              src={product.imageUrl}
              alt={product.name}
              loading={shouldLazyLoadImg ? 'lazy' : 'eager'}
              decoding="async"
              className="w-full h-full object-cover transition-transform duration-400 group-hover:scale-105"
            />
            {block.showPrice && (
              <span className="absolute bottom-2.5 right-2.5 px-3 py-1 rounded-full bg-white/95 border border-sky-200 text-[#0F4C81] text-xs font-black tabular-nums shadow-sm">
                S/ {lowestPrice.toFixed(2)}
              </span>
            )}
          </div>
          <div className="p-3.5 flex-1 flex flex-col justify-between gap-2.5">
            <div className="space-y-1">
              <h4 className="font-black text-sm text-[#0A2540] line-clamp-2">{product.name}</h4>
              {block.showDescription && (
                <p className="text-[11px] text-slate-500 line-clamp-2">{product.description}</p>
              )}
              {block.showVariants && enabledSizes.length > 0 && (
                <div className="flex flex-wrap gap-1 pt-0.5">
                  {enabledSizes.slice(0, 3).map(sz => (
                    <span
                      key={sz}
                      className="text-[10px] px-2 py-0.5 rounded-full bg-[#EAF3FA] text-[#0F4C81] font-bold"
                    >
                      {sz}
                    </span>
                  ))}
                </div>
              )}
            </div>
            {block.quickViewButton && (
              <button
                type="button"
                data-auto-contrast={autoButtonContrast ? 'true' : 'false'}
                className="store-btn-solid w-full py-2 px-3 rounded-xl text-xs font-black flex items-center justify-center gap-1.5 hover:opacity-95 transition-opacity"
              >
                <span>Ordenar</span>
                <ChevronRight className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        </div>
      );
    }

    /* ======================================================================
       THEME-EXCLUSIVE PRODUCT CARDS: COLMENA DORADA (MIEL & CERA)
       ====================================================================== */

    // COLMENA CARD 1: FRASCO DE COSECHA — Tall warm parchment card with honey price & wax-brown CTA
    if (block.cardStyle === 'colmena_tarro') {
      return (
        <div
          key={product.id}
          onClick={() => onSelectProduct(product)}
          className="kh-cq-card group rounded-3xl overflow-hidden border border-[#E8D8BA] hover:border-[#C97A16]/70 bg-[#FFFDF7] text-[#2C1D0E] cursor-pointer transition-all duration-200 hover:-translate-y-0.5 hover:shadow-[0_14px_30px_-14px_rgba(201,122,22,0.28)] flex flex-col"
        >
          <div className={`relative w-full ${block.squareImage ? 'aspect-square' : 'aspect-[4/4.2]'} overflow-hidden bg-[#F5EBDA]`}>
            <img
              src={product.imageUrl}
              alt={product.name}
              loading={shouldLazyLoadImg ? 'lazy' : 'eager'}
              decoding="async"
              className={`w-full h-full ${block.imageFit === 'contain' ? 'object-contain p-3' : 'object-cover'} transition-transform duration-500 group-hover:scale-105`}
            />
            {product.badge && (
              <span className="absolute top-2.5 left-2.5 px-2.5 py-0.5 rounded-full bg-[#E7A834] text-[#2C1D0E] text-[10px] font-black uppercase tracking-wider shadow-xs">
                {product.badge}
              </span>
            )}
          </div>
          <div className="p-3.5 sm:p-4 flex-1 flex flex-col justify-between gap-3">
            <div className="space-y-1.5">
              <h4 className="kh-cq-title font-black tracking-tight text-[#2C1D0E] line-clamp-2">
                {product.name}
              </h4>
              {block.showDescription && (
                <p className="text-xs text-[#6B5439] line-clamp-2 leading-relaxed">
                  {product.description}
                </p>
              )}
              {block.showVariants && enabledSizes.length > 0 && (
                <div className="flex flex-wrap gap-1 pt-0.5">
                  {enabledSizes.slice(0, 3).map(sz => (
                    <span
                      key={sz}
                      className="text-[10px] px-2 py-0.5 rounded-full bg-[#F5EBDA] border border-[#E8D8BA] text-[#5C442B] font-bold"
                    >
                      {sz}
                    </span>
                  ))}
                </div>
              )}
            </div>
            <div className="space-y-2.5 pt-2 border-t border-[#F0E3CC]">
              {block.showPrice && (
                <div className="flex items-baseline justify-between gap-1">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-[#8C7051]">
                    Cosecha
                  </span>
                  <span className="font-black text-base tabular-nums" style={{ color: accentColor }}>
                    S/ {lowestPrice.toFixed(2)}
                  </span>
                </div>
              )}
              {block.quickViewButton && (
                <button
                  type="button"
                  className="w-full py-2.5 px-3 rounded-full bg-[#2C1D0E] hover:bg-[#3F2A15] text-[#FBF7EE] text-xs font-black flex items-center justify-center gap-1.5 transition-colors"
                >
                  <Plus className="w-3.5 h-3.5 text-[#E7A834]" />
                  <span>Agregar al Pedido</span>
                </button>
              )}
            </div>
          </div>
        </div>
      );
    }

    // COLMENA CARD 2: ETIQUETA DE APIARIO — Apothecary jar-label card with dashed inner rule
    if (block.cardStyle === 'colmena_etiqueta') {
      return (
        <div
          key={product.id}
          onClick={() => onSelectProduct(product)}
          className="kh-cq-card group rounded-2xl border border-[#E8D8BA] hover:border-[#C97A16] bg-white p-2.5 text-[#2C1D0E] cursor-pointer transition-all hover:shadow-md flex flex-col gap-3"
        >
          <div className="rounded-xl border border-dashed border-[#E8D8BA] p-2.5 flex-1 flex flex-col justify-between gap-3">
            <div className={`relative w-full ${block.squareImage ? 'aspect-square' : 'aspect-[4/3]'} rounded-lg overflow-hidden bg-[#F5EBDA]`}>
              <img
                src={product.imageUrl}
                alt={product.name}
                loading={shouldLazyLoadImg ? 'lazy' : 'eager'}
                decoding="async"
                className="w-full h-full object-cover transition-transform duration-500 group-hover:scale-105"
              />
              {product.badge && (
                <span
                  style={{ backgroundColor: accentColor }}
                  className="absolute bottom-2 left-2 px-2 py-0.5 rounded-md text-[9px] font-black uppercase tracking-wider text-white"
                >
                  {product.badge}
                </span>
              )}
            </div>
            <div className="space-y-1.5">
              <h4 className="font-black text-sm tracking-tight text-[#2C1D0E] line-clamp-2">
                {product.name}
              </h4>
              {block.showDescription && (
                <p className="text-[11px] text-[#6B5439] line-clamp-2 leading-relaxed">
                  {product.description}
                </p>
              )}
            </div>
            <div className="flex items-center justify-between gap-2 pt-2 border-t border-dashed border-[#E8D8BA]">
              {block.showPrice && (
                <span className="font-black text-sm tabular-nums" style={{ color: accentColor }}>
                  S/ {lowestPrice.toFixed(2)}
                </span>
              )}
              {block.quickViewButton && (
                <span
                  data-auto-contrast={autoButtonContrast ? 'true' : 'false'}
                  className="store-btn-solid inline-flex items-center gap-1 px-3 py-1 rounded-full text-[11px] font-black whitespace-nowrap"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Agregar</span>
                </span>
              )}
            </div>
          </div>
        </div>
      );
    }

    // COLMENA CARD 3: FILA MIELERA — Warm horizontal apothecary row with round wax-brown + CTA
    if (block.cardStyle === 'colmena_panal_row') {
      return (
        <div
          key={product.id}
          onClick={() => onSelectProduct(product)}
          className="kh-cq-card group rounded-2xl border border-[#E8D8BA] hover:border-[#C97A16] bg-[#FFFDF7] p-3 text-[#2C1D0E] cursor-pointer transition-all hover:shadow-md"
        >
          <div className="flex items-center gap-3.5">
            <div className="relative w-20 h-20 sm:w-24 sm:h-24 rounded-2xl overflow-hidden bg-[#F5EBDA] border border-[#E8D8BA] shrink-0">
              <img
                src={product.imageUrl}
                alt={product.name}
                loading={shouldLazyLoadImg ? 'lazy' : 'eager'}
                decoding="async"
                className="w-full h-full object-cover transition-transform duration-400 group-hover:scale-105"
              />
            </div>
            <div className="flex-1 min-w-0 space-y-1">
              {product.badge && (
                <span className="inline-block text-[10px] font-black uppercase tracking-wider text-[#C97A16]">
                  {product.badge}
                </span>
              )}
              <h4 className="font-black text-sm text-[#2C1D0E] line-clamp-2 leading-snug">
                {product.name}
              </h4>
              {block.showDescription && (
                <p className="text-[11px] text-[#6B5439] line-clamp-2">{product.description}</p>
              )}
              <div className="flex items-center justify-between gap-2 pt-1">
                {block.showPrice && (
                  <span className="font-black text-sm tabular-nums" style={{ color: accentColor }}>
                    S/ {lowestPrice.toFixed(2)}
                  </span>
                )}
                {block.quickViewButton && (
                  <span className="inline-flex items-center justify-center w-8 h-8 rounded-full bg-[#2C1D0E] text-[#E7A834] shadow-xs group-hover:scale-105 transition-transform shrink-0">
                    <Plus className="w-4 h-4" />
                  </span>
                )}
              </div>
            </div>
          </div>
        </div>
      );
    }

    /* ======================================================================
       THEME-EXCLUSIVE PRODUCT CARDS: TOSTADURÍA NOIR (ESPRESSO & COBRE)
       ====================================================================== */

    // CAFE CARD 1: BOLSA DE TOSTADURÍA — Dark roastery-bag card with monospace copper badge & latte CTA
    if (block.cardStyle === 'cafe_bolsa') {
      return (
        <div
          key={product.id}
          onClick={() => onSelectProduct(product)}
          className="kh-cq-card group rounded-2xl overflow-hidden border border-[#2E241E] hover:border-[#C47A44]/70 bg-[#181310] text-[#F5EDE4] cursor-pointer transition-all duration-200 hover:-translate-y-0.5 hover:shadow-[0_16px_32px_-16px_rgba(196,122,68,0.35)] flex flex-col"
        >
          <div className={`relative w-full ${block.squareImage ? 'aspect-square' : 'aspect-[4/4.2]'} overflow-hidden bg-[#120E0C]`}>
            <img
              src={product.imageUrl}
              alt={product.name}
              loading={shouldLazyLoadImg ? 'lazy' : 'eager'}
              decoding="async"
              className={`w-full h-full ${block.imageFit === 'contain' ? 'object-contain p-3' : 'object-cover'} transition-transform duration-500 group-hover:scale-105`}
            />
            {product.badge && (
              <span
                style={{ backgroundColor: accentColor }}
                className="absolute top-2.5 left-2.5 px-2.5 py-0.5 rounded-md font-mono text-[9px] font-bold uppercase tracking-[0.14em] text-white shadow-xs"
              >
                {product.badge}
              </span>
            )}
          </div>
          <div className="p-3.5 sm:p-4 flex-1 flex flex-col justify-between gap-3">
            <div className="space-y-1.5">
              <h4 className="kh-cq-title font-black tracking-tight text-[#F5EDE4] line-clamp-2">
                {product.name}
              </h4>
              {block.showDescription && (
                <p className="text-xs text-[#A89482] line-clamp-2 leading-relaxed">
                  {product.description}
                </p>
              )}
              {block.showVariants && enabledSizes.length > 0 && (
                <div className="flex flex-wrap gap-1 pt-0.5">
                  {enabledSizes.slice(0, 3).map(sz => (
                    <span
                      key={sz}
                      className="font-mono text-[10px] px-2 py-0.5 rounded bg-[#120E0C] border border-[#2E241E] text-[#D8C7B6]"
                    >
                      {sz}
                    </span>
                  ))}
                </div>
              )}
            </div>
            <div className="space-y-2.5 pt-2 border-t border-[#2A211C]">
              {block.showPrice && (
                <div className="flex items-baseline justify-between gap-1">
                  <span className="font-mono text-[10px] uppercase tracking-wider text-[#8C7866]">
                    Lote
                  </span>
                  <span className="font-mono font-black text-base text-[#E6D5C3]">
                    S/ {lowestPrice.toFixed(2)}
                  </span>
                </div>
              )}
              {block.quickViewButton && (
                <button
                  type="button"
                  className="w-full py-2.5 px-3 rounded-xl bg-[#E6D5C3] hover:bg-[#F5EDE4] text-[#120E0C] text-xs font-black flex items-center justify-center gap-1.5 transition-colors"
                >
                  <Plus className="w-3.5 h-3.5" style={{ color: accentColor }} />
                  <span>Ordenar Lote</span>
                </button>
              )}
            </div>
          </div>
        </div>
      );
    }

    // CAFE CARD 2: TARJETA DE CATA — Editorial tasting-note dark card with copper pill CTA
    if (block.cardStyle === 'cafe_cata_card') {
      return (
        <div
          key={product.id}
          onClick={() => onSelectProduct(product)}
          className="kh-cq-card group rounded-2xl border border-[#2A211C] hover:border-[#C47A44]/65 bg-[#14100E] p-3 text-[#F5EDE4] cursor-pointer transition-all hover:bg-[#191411] flex flex-col gap-3"
        >
          <div className={`relative w-full ${block.squareImage ? 'aspect-square' : 'aspect-[4/3]'} rounded-xl overflow-hidden bg-[#120E0C]`}>
            <img
              src={product.imageUrl}
              alt={product.name}
              loading={shouldLazyLoadImg ? 'lazy' : 'eager'}
              decoding="async"
              className="w-full h-full object-cover transition-transform duration-500 group-hover:scale-105"
            />
            {product.badge && (
              <span className="absolute bottom-2 left-2 px-2 py-0.5 rounded bg-[#120E0C]/85 border border-[#C47A44]/40 font-mono text-[9px] font-bold uppercase tracking-wider text-[#E6D5C3] backdrop-blur-sm">
                {product.badge}
              </span>
            )}
          </div>
          <div className="flex-1 flex flex-col justify-between gap-2.5">
            <div className="space-y-1">
              <h4 className="font-black text-sm tracking-tight text-[#F5EDE4] line-clamp-2">
                {product.name}
              </h4>
              {block.showDescription && (
                <p className="text-[11px] text-[#A89482] line-clamp-2 leading-relaxed">
                  {product.description}
                </p>
              )}
            </div>
            <div className="flex items-center justify-between gap-2 pt-2 border-t border-dashed border-[#2E241E]">
              {block.showPrice && (
                <span className="font-mono font-black text-sm text-[#E6D5C3]">
                  S/ {lowestPrice.toFixed(2)}
                </span>
              )}
              {block.quickViewButton && (
                <span
                  style={{ backgroundColor: accentColor }}
                  className="inline-flex items-center gap-1 px-3 py-1 rounded-full text-white text-[11px] font-black whitespace-nowrap"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Agregar</span>
                </span>
              )}
            </div>
          </div>
        </div>
      );
    }

    // CAFE CARD 3: FILA ESPRESSO BAR — Sleek dark horizontal espresso-bar menu row
    if (block.cardStyle === 'cafe_barra_row') {
      return (
        <div
          key={product.id}
          onClick={() => onSelectProduct(product)}
          className="kh-cq-card group rounded-2xl border border-[#2E241E] hover:border-[#C47A44]/65 bg-[#181310] p-3 text-[#F5EDE4] cursor-pointer transition-all hover:bg-[#1E1814]"
        >
          <div className="flex items-center gap-3.5">
            <div className="relative w-20 h-20 sm:w-24 sm:h-24 rounded-xl overflow-hidden bg-[#120E0C] border border-[#2E241E] shrink-0">
              <img
                src={product.imageUrl}
                alt={product.name}
                loading={shouldLazyLoadImg ? 'lazy' : 'eager'}
                decoding="async"
                className="w-full h-full object-cover transition-transform duration-400 group-hover:scale-105"
              />
            </div>
            <div className="flex-1 min-w-0 space-y-1">
              {product.badge && (
                <span
                  style={{ color: accentColor }}
                  className="inline-block font-mono text-[9px] font-bold uppercase tracking-[0.14em]"
                >
                  {product.badge}
                </span>
              )}
              <h4 className="font-black text-sm text-[#F5EDE4] line-clamp-2 leading-snug">
                {product.name}
              </h4>
              {block.showDescription && (
                <p className="text-[11px] text-[#A89482] line-clamp-2">{product.description}</p>
              )}
              <div className="flex items-center justify-between gap-2 pt-1">
                {block.showPrice && (
                  <span className="font-mono font-black text-sm text-[#E6D5C3]">
                    S/ {lowestPrice.toFixed(2)}
                  </span>
                )}
                {block.quickViewButton && (
                  <span className="inline-flex items-center justify-center w-8 h-8 rounded-full bg-[#E6D5C3] text-[#120E0C] shadow-xs group-hover:scale-105 transition-transform shrink-0">
                    <Plus className="w-4 h-4" />
                  </span>
                )}
              </div>
            </div>
          </div>
        </div>
      );
    }

    // CARD STYLE 3: COMPACTA HORIZONTAL (Rappi / UberEats adaptable con @container)
    if (block.cardStyle === 'compacta') {
      return (
        <div
          key={product.id}
          onClick={() => onSelectProduct(product)}
          className={`kh-cq-card group rounded-2xl border ${
            isDense ? 'p-2.5' : 'p-3.5'
          } cursor-pointer transition-all hover:shadow-lg ${
            isLightTheme
              ? 'bg-white border-zinc-200 hover:border-zinc-300 text-zinc-900'
              : 'bg-neutral-900/80 border-neutral-800 hover:border-neutral-700 text-white'
          }`}
        >
          <div className="kh-cq-horizontal">
            <div className="flex-1 min-w-0 space-y-1.5">
              <div className="flex items-center gap-1.5 flex-wrap">
                {product.badge && (
                  <span
                    className="px-2 py-0.5 rounded-full text-[10px] font-black uppercase text-neutral-950 truncate max-w-full"
                    style={{ backgroundColor: accentColor }}
                  >
                    {product.badge}
                  </span>
                )}
                {block.showStock && (
                  <span className="inline-flex items-center gap-1 text-[10px] font-bold text-emerald-500">
                    <CheckCircle2 className="h-3 w-3 shrink-0" /> En stock
                  </span>
                )}
              </div>

              <h4 className="kh-cq-title font-bold line-clamp-2">{product.name}</h4>

              {block.showDescription && (
                <p
                  className={`text-xs line-clamp-2 ${
                    isLightTheme ? 'text-zinc-500' : 'text-neutral-400'
                  }`}
                >
                  {product.description}
                </p>
              )}

              {block.showVariants && enabledSizes.length > 0 && (
                <div className="flex flex-wrap gap-1 pt-0.5">
                  {enabledSizes.map(sz => (
                    <span
                      key={sz}
                      className={`text-[10px] px-1.5 py-0.5 rounded font-semibold ${
                        isLightTheme
                          ? 'bg-zinc-100 text-zinc-600'
                          : 'bg-neutral-800 text-neutral-300'
                      }`}
                    >
                      {sz}
                    </span>
                  ))}
                </div>
              )}

              {block.showPrice && (
                <div className="pt-1 flex items-baseline gap-1.5 flex-wrap">
                  <span className="kh-cq-price font-black" style={{ color: accentColor }}>
                    S/ {lowestPrice.toFixed(2)}
                  </span>
                  {product.hasSizes && (
                    <span className="text-[9px] uppercase font-bold opacity-60">Desde</span>
                  )}
                </div>
              )}
            </div>

            <div className="kh-cq-thumb relative h-24 w-24 sm:h-28 sm:w-28 shrink-0 rounded-xl overflow-hidden bg-neutral-950">
              <ProgressiveStoreImage
                src={product.imageUrl}
                alt={product.name}
                width={128}
                height={128}
                isLightTheme={isLightTheme}
                lazyLoad={shouldLazyLoadImg}
                className={`w-full h-full ${
                  block.imageFit === 'contain' ? 'object-contain' : 'object-cover'
                } group-hover:scale-105 transition-transform duration-300`}
              />
              {block.quickViewButton && (
                <button
                  type="button"
                  aria-label={`Vista rápida de ${product.name}`}
                  onClick={e => {
                    e.stopPropagation();
                    onQuickViewProduct(product);
                  }}
                  className="absolute top-1.5 right-1.5 h-7 w-7 rounded-full bg-black/65 text-white flex items-center justify-center hover:bg-black"
                >
                  <Eye className="h-3.5 w-3.5" />
                </button>
              )}
              <button
                type="button"
                aria-label={`Agregar ${product.name}`}
                onClick={e => {
                  e.stopPropagation();
                  onSelectProduct(product);
                }}
                data-auto-contrast={autoButtonContrast ? 'true' : 'false'}
                className="store-btn-solid absolute bottom-1.5 right-1.5 h-8 w-8 rounded-xl font-black shadow-md flex items-center justify-center active:scale-90 transition-transform"
              >
                <Plus className="h-4 w-4" />
              </button>
            </div>
          </div>
        </div>
      );
    }

    // CARD STYLE 5: INMERSIVA PÓSTER
    if (block.cardStyle === 'inmersiva') {
      return (
        <div
          key={product.id}
          onClick={() => onSelectProduct(product)}
          className={`kh-cq-card group relative ${
            block.squareImage ? 'aspect-square' : isDense ? 'h-64' : 'h-80'
          } rounded-3xl overflow-hidden cursor-pointer shadow-lg hover:-translate-y-1 transition-all`}
        >
          <ProgressiveStoreImage
            src={product.imageUrl}
            alt={product.name}
            width={400}
            height={block.squareImage ? 400 : 320}
            isLightTheme={false}
            lazyLoad={shouldLazyLoadImg}
            className={`absolute inset-0 w-full h-full ${
              block.imageFit === 'contain' ? 'object-contain' : 'object-cover'
            } group-hover:scale-105 transition-transform duration-500`}
          />
          <div className="absolute inset-0 bg-gradient-to-t from-black/90 via-black/45 to-black/15" />

          <div className="absolute top-2.5 left-2.5 right-2.5 flex items-center justify-between gap-1.5">
            {product.badge ? (
              <span
                data-auto-contrast={autoButtonContrast ? 'true' : 'false'}
                className="store-btn-solid px-2 py-0.5 rounded-full text-[9px] font-black uppercase shadow truncate max-w-[75%]"
              >
                {product.badge}
              </span>
            ) : (
              <span />
            )}

            {block.quickViewButton && (
              <button
                type="button"
                aria-label={`Vista rápida de ${product.name}`}
                onClick={e => {
                  e.stopPropagation();
                  onQuickViewProduct(product);
                }}
                className="h-7 w-7 rounded-full bg-black/70 hover:bg-black text-white flex items-center justify-center border border-white/15 shrink-0"
              >
                <Eye className="h-3.5 w-3.5" />
              </button>
            )}
          </div>

          <div className={`absolute inset-x-0 bottom-0 ${isDense ? 'p-3' : 'p-4'} text-white space-y-1.5`}>
            {block.showVariants && enabledSizes.length > 0 && (
              <div className="text-[9px] font-bold text-zinc-300 uppercase tracking-wider truncate">
                {enabledSizes.join(' • ')}
              </div>
            )}

            <h4 className="kh-cq-title font-black line-clamp-2">{product.name}</h4>

            {block.showDescription && (
              <p className="text-[11px] text-zinc-300 line-clamp-2">{product.description}</p>
            )}

            <div className="kh-cq-actions pt-1.5">
              {block.showPrice ? (
                <div className="min-w-0">
                  <span className="text-[9px] uppercase text-zinc-400 block font-bold leading-none">
                    {product.hasSizes ? 'Desde' : 'Precio'}
                  </span>
                  <span className="kh-cq-price font-black" style={{ color: accentColor }}>
                    S/ {lowestPrice.toFixed(2)}
                  </span>
                </div>
              ) : (
                <span />
              )}

              <button
                type="button"
                onClick={e => {
                  e.stopPropagation();
                  onSelectProduct(product);
                }}
                data-auto-contrast={autoButtonContrast ? 'true' : 'false'}
                className="kh-cq-cta store-btn-solid inline-flex items-center gap-1 px-3 py-1.5 rounded-xl text-[11px] font-black shadow-md active:scale-95 transition-transform whitespace-nowrap shrink-0"
              >
                <Plus className="h-3.5 w-3.5 shrink-0" />
                <span>Elegir</span>
              </button>
            </div>
          </div>
        </div>
      );
    }

    // CARD STYLE 6: VITRINA FLOTANTE (Floating Price Pill + Glass Footer)
    if (block.cardStyle === 'vitrina') {
      return (
        <div
          key={product.id}
          onClick={e => {
            const img = e.currentTarget.querySelector('img');
            onSelectProduct(product, img);
          }}
          className={`kh-cq-card group rounded-3xl overflow-hidden flex flex-col justify-between cursor-pointer transition-all duration-300 hover:-translate-y-1 border ${
            isLightTheme
              ? 'bg-gradient-to-b from-white to-zinc-50/90 border-zinc-200/90 shadow-sm hover:shadow-xl text-zinc-900'
              : 'bg-gradient-to-b from-neutral-900 to-neutral-950 border-neutral-800 hover:border-neutral-700 text-white'
          }`}
        >
          <div className="relative p-2.5 pb-0">
            <div
              className={`relative ${
                block.squareImage ? 'aspect-square' : isDense ? 'h-36' : 'h-44'
              } w-full rounded-2xl overflow-hidden ${
                isLightTheme ? 'bg-zinc-100' : 'bg-neutral-950'
              }`}
            >
              <ProgressiveStoreImage
                src={product.imageUrl}
                alt={product.name}
                width={400}
                height={block.squareImage ? 400 : 220}
                isLightTheme={isLightTheme}
                lazyLoad={shouldLazyLoadImg}
                className={`w-full h-full ${
                  block.imageFit === 'contain' ? 'object-contain' : 'object-cover'
                } group-hover:scale-105 transition-transform duration-500`}
              />
              {block.showPrice && (
                <div
                  style={{ backgroundColor: accentColor }}
                  className="absolute bottom-2 right-2 px-2.5 py-1 rounded-xl text-neutral-950 font-black text-xs shadow-lg whitespace-nowrap"
                >
                  S/ {lowestPrice.toFixed(2)}
                </div>
              )}
              {product.badge && (
                <span className="absolute top-2 left-2 px-2 py-0.5 rounded-lg bg-black/75 backdrop-blur-md text-white text-[9px] font-black uppercase tracking-wider truncate max-w-[75%]">
                  {product.badge}
                </span>
              )}
            </div>
          </div>

          <div className={`${isDense ? 'p-3' : 'p-4'} flex-1 flex flex-col justify-between gap-2.5`}>
            <div>
              <h4 className="kh-cq-title font-black line-clamp-2">{product.name}</h4>
              {block.showDescription && (
                <p
                  className={`text-xs line-clamp-2 mt-1 ${
                    isLightTheme ? 'text-zinc-500' : 'text-neutral-400'
                  }`}
                >
                  {product.description}
                </p>
              )}
            </div>

            <button
              type="button"
              onClick={e => {
                e.stopPropagation();
                const cardEl = e.currentTarget.closest('.group');
                const img = cardEl?.querySelector('img') as HTMLImageElement | null;
                onSelectProduct(product, img);
              }}
              data-auto-contrast={autoButtonContrast ? 'true' : 'false'}
              className="store-btn-solid w-full py-2 px-3 rounded-xl font-black text-xs flex items-center justify-center gap-1.5 shadow-sm active:scale-95 transition-transform whitespace-nowrap"
            >
              <Plus className="w-3.5 h-3.5 shrink-0" />
              <span>Personalizar / Pedir</span>
            </button>
          </div>
        </div>
      );
    }

    // CARD STYLE 7: BENTO GRID MODERNO
    if (block.cardStyle === 'bento') {
      return (
        <div
          key={product.id}
          onClick={e => {
            const img = e.currentTarget.querySelector('img');
            onSelectProduct(product, img);
          }}
          className={`kh-cq-card group rounded-3xl p-2.5 flex flex-col justify-between gap-2 cursor-pointer transition-all border ${
            isLightTheme
              ? 'bg-zinc-100/80 border-zinc-200/80 hover:bg-white hover:shadow-md text-zinc-900'
              : 'bg-neutral-900/60 border-neutral-800 hover:bg-neutral-900 text-white'
          }`}
        >
          <div
            className={`relative ${
              block.squareImage ? 'aspect-square' : isDense ? 'h-36' : 'h-44'
            } w-full rounded-2xl overflow-hidden bg-neutral-950`}
          >
            <ProgressiveStoreImage
              src={product.imageUrl}
              alt={product.name}
              width={400}
              height={block.squareImage ? 400 : 220}
              isLightTheme={isLightTheme}
              lazyLoad={shouldLazyLoadImg}
              className={`w-full h-full ${
                block.imageFit === 'contain' ? 'object-contain' : 'object-cover'
              } group-hover:scale-105 transition-transform duration-500`}
            />
            {product.badge && (
              <span
                style={{ backgroundColor: accentColor }}
                className="absolute top-2 left-2 px-2 py-0.5 rounded-lg text-[9px] font-black uppercase text-neutral-950 shadow-xs truncate max-w-[80%]"
              >
                {product.badge}
              </span>
            )}
          </div>

          <div
            className={`rounded-2xl p-3 flex-1 flex flex-col justify-between gap-2 ${
              isLightTheme ? 'bg-white shadow-2xs' : 'bg-neutral-950/90 border border-neutral-800/80'
            }`}
          >
            <div>
              <h4 className="kh-cq-title font-bold line-clamp-2">{product.name}</h4>
              {block.showDescription && (
                <p className="text-[11px] opacity-65 line-clamp-2 mt-1">{product.description}</p>
              )}
            </div>

            <div className="kh-cq-actions pt-1">
              {block.showPrice ? (
                <span className="kh-cq-price font-black" style={{ color: accentColor }}>
                  S/ {lowestPrice.toFixed(2)}
                </span>
              ) : (
                <span className="text-[10px] opacity-60">Ver opciones</span>
              )}
              <button
                type="button"
                onClick={e => {
                  e.stopPropagation();
                  const cardEl = e.currentTarget.closest('.group');
                  const img = cardEl?.querySelector('img') as HTMLImageElement | null;
                  onSelectProduct(product, img);
                }}
                data-auto-contrast={autoButtonContrast ? 'true' : 'false'}
                className="kh-cq-cta store-btn-solid px-3 py-1.5 rounded-xl font-black text-xs flex items-center gap-1 whitespace-nowrap shrink-0"
              >
                <Plus className="w-3.5 h-3.5 shrink-0" />
                <span>Elegir</span>
              </button>
            </div>
          </div>
        </div>
      );
    }

    // CARD STYLE 8: GALERÍA EDITORIAL CENTRADA
    if (block.cardStyle === 'galeria') {
      return (
        <div
          key={product.id}
          onClick={e => {
            const img = e.currentTarget.querySelector('img');
            onSelectProduct(product, img);
          }}
          className={`kh-cq-card group rounded-3xl overflow-hidden flex flex-col items-center text-center justify-between cursor-pointer transition-all border ${
            isDense ? 'p-3' : 'p-4'
          } ${
            isLightTheme
              ? 'bg-white border-zinc-200 hover:shadow-lg text-zinc-900'
              : 'bg-neutral-900 border-neutral-800 hover:border-neutral-700 text-white'
          }`}
        >
          <div className="w-full">
            <div
              className={`relative ${
                block.squareImage ? 'aspect-square' : isDense ? 'h-36' : 'h-44'
              } w-full rounded-2xl overflow-hidden mb-3 ${
                isLightTheme ? 'bg-zinc-100' : 'bg-neutral-950'
              }`}
            >
              <ProgressiveStoreImage
                src={product.imageUrl}
                alt={product.name}
                width={400}
                height={block.squareImage ? 400 : 220}
                isLightTheme={isLightTheme}
                lazyLoad={shouldLazyLoadImg}
                className={`w-full h-full ${
                  block.imageFit === 'contain' ? 'object-contain' : 'object-cover'
                } group-hover:scale-105 transition-transform duration-500`}
              />
              {product.badge && (
                <span
                  style={{ backgroundColor: accentColor }}
                  className="absolute top-2 inset-x-4 mx-auto w-fit px-2.5 py-0.5 rounded-full text-[9px] font-black uppercase text-neutral-950 shadow truncate max-w-[85%]"
                >
                  {product.badge}
                </span>
              )}
            </div>

            <h4 className="kh-cq-title font-black line-clamp-2">{product.name}</h4>
            {block.showDescription && (
              <p className="text-xs opacity-65 line-clamp-2 mt-1">{product.description}</p>
            )}
          </div>

          <div className="w-full pt-3 mt-2 border-t border-zinc-200/60 dark:border-neutral-800 flex flex-col items-center gap-2">
            {block.showPrice && (
              <div className="flex items-baseline gap-1">
                {product.hasSizes && (
                  <span className="text-[9px] uppercase font-bold opacity-55">Desde</span>
                )}
                <span className="kh-cq-price font-black" style={{ color: accentColor }}>
                  S/ {lowestPrice.toFixed(2)}
                </span>
              </div>
            )}
            <button
              type="button"
              onClick={e => {
                e.stopPropagation();
                const cardEl = e.currentTarget.closest('.group');
                const img = cardEl?.querySelector('img') as HTMLImageElement | null;
                onSelectProduct(product, img);
              }}
              data-auto-contrast={autoButtonContrast ? 'true' : 'false'}
              className="store-btn-solid w-full py-2 px-3 rounded-xl font-black text-xs flex items-center justify-center gap-1 whitespace-nowrap"
            >
              <Plus className="w-3.5 h-3.5 shrink-0" />
              <span>Elegir</span>
            </button>
          </div>
        </div>
      );
    }

    // CARD STYLE 9: LISTA MENÚ TRATTORIA (Carta de Pizzería Tradicional)
    if (block.cardStyle === 'lista_menu') {
      return (
        <div
          key={product.id}
          onClick={() => onSelectProduct(product)}
          className={`kh-cq-card group rounded-2xl border p-3.5 cursor-pointer transition-all ${
            isLightTheme
              ? 'bg-amber-50/40 border-amber-200/80 hover:bg-white hover:shadow-md text-zinc-900'
              : 'bg-neutral-900/90 border-neutral-800 hover:border-amber-500/40 text-white'
          }`}
        >
          <div className="flex items-start gap-3">
            <div className="h-16 w-16 rounded-xl overflow-hidden shrink-0 border border-black/10 bg-neutral-950">
              <ProgressiveStoreImage
                src={product.imageUrl}
                alt={product.name}
                width={64}
                height={64}
                isLightTheme={isLightTheme}
                lazyLoad={shouldLazyLoadImg}
                className="w-full h-full object-cover group-hover:scale-105 transition-transform"
              />
            </div>
            <div className="flex-1 min-w-0">
              <div className="flex items-baseline justify-between gap-2 border-b border-dashed border-zinc-300 dark:border-neutral-700 pb-1">
                <h4 className="kh-cq-title font-black truncate">{product.name}</h4>
                {block.showPrice && (
                  <span className="kh-cq-price font-black shrink-0" style={{ color: accentColor }}>
                    S/ {lowestPrice.toFixed(2)}
                  </span>
                )}
              </div>
              {block.showDescription && (
                <p className="text-xs opacity-70 line-clamp-2 mt-1">{product.description}</p>
              )}
              <div className="flex items-center justify-between gap-2 mt-2">
                {product.badge ? (
                  <span
                    style={{ color: accentColor }}
                    className="text-[10px] font-black uppercase tracking-wider truncate"
                  >
                    ★ {product.badge}
                  </span>
                ) : (
                  <span />
                )}
                <button
                  type="button"
                  onClick={e => {
                    e.stopPropagation();
                    onSelectProduct(product);
                  }}
                  data-auto-contrast={autoButtonContrast ? 'true' : 'false'}
                  className="store-btn-solid px-2.5 py-1 rounded-lg font-black text-[11px] flex items-center gap-1 whitespace-nowrap shrink-0"
                >
                  <Plus className="w-3 h-3 shrink-0" />
                  <span>Pedir</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      );
    }

    // CARD STYLE 11: APP DELIVERY EXPRESS (Estilo App Rappi / Uber Eats)
    if (block.cardStyle === 'app_delivery') {
      return (
        <div
          key={product.id}
          onClick={e => {
            if (!product.isAvailable) return;
            const img = e.currentTarget.querySelector('img');
            onSelectProduct(product, img);
          }}
          className={`kh-cq-card group rounded-2xl border overflow-hidden flex flex-col justify-between transition-all duration-200 ${
            !product.isAvailable ? 'opacity-60 cursor-not-allowed' : 'cursor-pointer hover:shadow-md'
          } ${
            isLightTheme
              ? 'bg-white border-zinc-200/80 text-zinc-900'
              : 'bg-neutral-900 border-neutral-800 text-white'
          }`}
        >
          <div className="relative aspect-[4/3] w-full overflow-hidden bg-neutral-900">
            <ProgressiveStoreImage
              src={product.imageUrl}
              alt={product.name}
              width={400}
              height={300}
              isLightTheme={isLightTheme}
              lazyLoad={shouldLazyLoadImg}
              className={`w-full h-full ${
                block.imageFit === 'contain' ? 'object-contain' : 'object-cover'
              } group-hover:scale-105 transition-transform duration-300`}
            />
            {product.badge && (
              <span
                style={{ backgroundColor: accentColor }}
                className="absolute top-2 left-2 px-2 py-0.5 rounded-lg text-[10px] font-black uppercase text-neutral-950 shadow-sm truncate max-w-[75%]"
              >
                {product.badge}
              </span>
            )}
            <button
              type="button"
              aria-label={`Agregar ${product.name}`}
              disabled={!product.isAvailable}
              onClick={e => {
                e.stopPropagation();
                if (!product.isAvailable) return;
                const cardEl = e.currentTarget.closest('.group');
                const img = cardEl?.querySelector('img') as HTMLImageElement | null;
                onSelectProduct(product, img);
              }}
              data-no-doodle="true"
              data-auto-contrast={autoButtonContrast ? 'true' : 'false'}
              className="store-btn-solid absolute bottom-2 right-2 w-8 h-8 rounded-full flex items-center justify-center shadow-lg active:scale-90 transition-transform"
            >
              <Plus className="w-4 h-4" />
            </button>
          </div>
          <div className="p-3 space-y-1 flex-1 flex flex-col justify-between">
            <div>
              <h4 className="font-extrabold text-xs sm:text-sm leading-snug line-clamp-2">
                {product.name}
              </h4>
              {block.showDescription && product.description && (
                <p className="text-[11px] opacity-65 line-clamp-1 mt-0.5">{product.description}</p>
              )}
            </div>
            {block.showPrice && (
              <div className="pt-1 flex items-center justify-between gap-2">
                <span className="font-black text-sm tabular-nums" style={{ color: accentColor }}>
                  S/ {lowestPrice.toFixed(2)}
                </span>
                {product.hasSizes && (
                  <span className="text-[10px] font-semibold opacity-55">Personalizable</span>
                )}
              </div>
            )}
          </div>
        </div>
      );
    }

    // CARD STYLE 12: E-COMMERCE GLASSMORPHISM
    if (block.cardStyle === 'ecom_glass') {
      return (
        <div
          key={product.id}
          onClick={e => {
            if (!product.isAvailable) return;
            const img = e.currentTarget.querySelector('img');
            onSelectProduct(product, img);
          }}
          className={`kh-cq-card group rounded-3xl border backdrop-blur-md overflow-hidden flex flex-col justify-between transition-all duration-300 ${
            !product.isAvailable ? 'opacity-60 cursor-not-allowed' : 'cursor-pointer hover:-translate-y-0.5'
          } ${
            isLightTheme
              ? 'bg-white/75 border-white shadow-sm hover:shadow-lg text-zinc-900'
              : 'bg-neutral-900/70 border-white/10 shadow-md text-white'
          }`}
        >
          <div className="p-2 pb-0">
            <div className="relative aspect-[4/3] w-full rounded-2xl overflow-hidden bg-neutral-900">
              <ProgressiveStoreImage
                src={product.imageUrl}
                alt={product.name}
                width={400}
                height={300}
                isLightTheme={isLightTheme}
                lazyLoad={shouldLazyLoadImg}
                className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500"
              />
              {block.showPrice && (
                <span className="absolute bottom-2 left-2 px-2.5 py-1 rounded-xl bg-black/70 backdrop-blur-md text-white text-xs font-black tabular-nums">
                  S/ {lowestPrice.toFixed(2)}
                </span>
              )}
            </div>
          </div>
          <div className="p-3.5 flex-1 flex flex-col justify-between gap-2.5">
            <div>
              <h4 className="kh-cq-title font-black line-clamp-2">{product.name}</h4>
              {block.showDescription && (
                <p className="text-xs opacity-70 line-clamp-2 mt-1">{product.description}</p>
              )}
            </div>
            <button
              type="button"
              disabled={!product.isAvailable}
              onClick={e => {
                e.stopPropagation();
                if (!product.isAvailable) return;
                const cardEl = e.currentTarget.closest('.group');
                const img = cardEl?.querySelector('img') as HTMLImageElement | null;
                onSelectProduct(product, img);
              }}
              data-no-doodle="true"
              data-auto-contrast={autoButtonContrast ? 'true' : 'false'}
              className="store-btn-solid w-full py-2 px-3 rounded-xl text-xs font-black flex items-center justify-center gap-1.5 shadow-xs"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Agregar</span>
            </button>
          </div>
        </div>
      );
    }

    // CARD STYLE 13: TARJETA SPLIT APP (Horizontal Moderna)
    if (block.cardStyle === 'app_split') {
      return (
        <div
          key={product.id}
          onClick={e => {
            if (!product.isAvailable) return;
            const img = e.currentTarget.querySelector('img');
            onSelectProduct(product, img);
          }}
          className={`kh-cq-card group p-3 rounded-2xl border flex items-center gap-3 transition-all ${
            !product.isAvailable ? 'opacity-60 cursor-not-allowed' : 'cursor-pointer hover:shadow-sm'
          } ${
            isLightTheme
              ? 'bg-white border-zinc-200/90 text-zinc-900'
              : 'bg-neutral-900 border-neutral-800 text-white'
          }`}
        >
          <div className="relative w-22 h-22 sm:w-24 sm:h-24 rounded-2xl overflow-hidden shrink-0 bg-neutral-900">
            <ProgressiveStoreImage
              src={product.imageUrl}
              alt={product.name}
              width={180}
              height={180}
              isLightTheme={isLightTheme}
              lazyLoad={shouldLazyLoadImg}
              className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
            />
          </div>
          <div className="min-w-0 flex-1 flex flex-col justify-between gap-1.5">
            <div>
              {product.badge && (
                <span
                  style={{ color: accentColor }}
                  className="text-[10px] font-black uppercase tracking-wider block"
                >
                  {product.badge}
                </span>
              )}
              <h4 className="font-extrabold text-sm leading-tight line-clamp-1">{product.name}</h4>
              {block.showDescription && product.description && (
                <p className="text-[11px] opacity-65 line-clamp-2 mt-0.5">{product.description}</p>
              )}
            </div>
            <div className="flex items-center justify-between gap-2 pt-1">
              {block.showPrice ? (
                <span className="font-black text-sm tabular-nums" style={{ color: accentColor }}>
                  S/ {lowestPrice.toFixed(2)}
                </span>
              ) : (
                <span />
              )}
              <button
                type="button"
                disabled={!product.isAvailable}
                onClick={e => {
                  e.stopPropagation();
                  if (!product.isAvailable) return;
                  const cardEl = e.currentTarget.closest('.group');
                  const img = cardEl?.querySelector('img') as HTMLImageElement | null;
                  onSelectProduct(product, img);
                }}
                data-no-doodle="true"
                data-auto-contrast={autoButtonContrast ? 'true' : 'false'}
                className="store-btn-solid px-3 py-1.5 rounded-xl text-[11px] font-black inline-flex items-center gap-1 whitespace-nowrap shrink-0"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Pedir</span>
              </button>
            </div>
          </div>
        </div>
      );
    }

    // CARD STYLE 14: E-COMMERCE RETAIL PRO (Marketplace)
    if (block.cardStyle === 'ecom_retail') {
      return (
        <div
          key={product.id}
          onClick={e => {
            if (!product.isAvailable) return;
            const img = e.currentTarget.querySelector('img');
            onSelectProduct(product, img);
          }}
          className={`kh-cq-card group rounded-2xl border overflow-hidden flex flex-col justify-between transition-all duration-200 ${
            !product.isAvailable ? 'opacity-60 cursor-not-allowed' : 'cursor-pointer hover:shadow-md'
          } ${
            isLightTheme
              ? 'bg-white border-zinc-200 text-zinc-900'
              : 'bg-neutral-950 border-neutral-800 text-white'
          }`}
        >
          <div className="relative aspect-square w-full overflow-hidden bg-zinc-100 dark:bg-neutral-900">
            <ProgressiveStoreImage
              src={product.imageUrl}
              alt={product.name}
              width={400}
              height={400}
              isLightTheme={isLightTheme}
              lazyLoad={shouldLazyLoadImg}
              className={`w-full h-full ${
                block.imageFit === 'contain' ? 'object-contain' : 'object-cover'
              } group-hover:scale-105 transition-transform duration-300`}
            />
            {product.badge && (
              <span
                style={{ backgroundColor: accentColor }}
                className="absolute top-2.5 left-2.5 px-2.5 py-0.5 rounded-full text-[10px] font-black uppercase text-neutral-950 shadow-xs"
              >
                {product.badge}
              </span>
            )}
          </div>
          <div className="p-3.5 flex-1 flex flex-col justify-between gap-2.5">
            <div className="space-y-1">
              <h4 className="font-bold text-xs sm:text-sm leading-snug line-clamp-2">
                {product.name}
              </h4>
              {block.showDescription && product.description && (
                <p className="text-[11px] opacity-65 line-clamp-2">{product.description}</p>
              )}
              {block.showPrice && (
                <p className="font-black text-base tabular-nums pt-0.5" style={{ color: accentColor }}>
                  S/ {lowestPrice.toFixed(2)}
                </p>
              )}
            </div>
            <button
              type="button"
              disabled={!product.isAvailable}
              onClick={e => {
                e.stopPropagation();
                if (!product.isAvailable) return;
                const cardEl = e.currentTarget.closest('.group');
                const img = cardEl?.querySelector('img') as HTMLImageElement | null;
                onSelectProduct(product, img);
              }}
              data-no-doodle="true"
              data-auto-contrast={autoButtonContrast ? 'true' : 'false'}
              className="store-btn-solid w-full py-2 px-3 rounded-xl text-xs font-black flex items-center justify-center gap-1.5 shadow-2xs"
            >
              <ShoppingBag className="w-3.5 h-3.5" />
              <span>Elegir Opciones</span>
            </button>
          </div>
        </div>
      );
    }

    // CARD STYLE 10: NEÓN PROMO (Borde Luminoso + Alto Impacto)
    if (block.cardStyle === 'neon_promo') {
      return (
        <div
          key={product.id}
          onClick={e => {
            const img = e.currentTarget.querySelector('img');
            onSelectProduct(product, img);
          }}
          style={{
            borderColor: `${accentColor}66`,
            boxShadow: `0 10px 30px -12px ${accentColor}40`,
          }}
          className={`kh-cq-card group rounded-3xl overflow-hidden flex flex-col justify-between cursor-pointer transition-all duration-300 hover:-translate-y-1 border-2 ${
            isLightTheme ? 'bg-white text-zinc-900' : 'bg-neutral-950 text-white'
          }`}
        >
          <div
            className={`relative ${
              block.squareImage ? 'aspect-square' : isDense ? 'h-36' : 'h-44'
            } w-full overflow-hidden bg-neutral-900`}
          >
            <ProgressiveStoreImage
              src={product.imageUrl}
              alt={product.name}
              width={400}
              height={block.squareImage ? 400 : 220}
              isLightTheme={isLightTheme}
              lazyLoad={shouldLazyLoadImg}
              className={`w-full h-full ${
                block.imageFit === 'contain' ? 'object-contain' : 'object-cover'
              } group-hover:scale-105 transition-transform duration-500`}
            />
            {product.badge && (
              <span
                style={{ backgroundColor: accentColor }}
                className="absolute top-2.5 left-2.5 px-2.5 py-0.5 rounded-full text-[9px] font-black uppercase text-neutral-950 shadow-md truncate max-w-[80%]"
              >
                {product.badge}
              </span>
            )}
          </div>

          <div className={`${isDense ? 'p-3' : 'p-4'} flex-1 flex flex-col justify-between gap-2.5`}>
            <div>
              <h4 className="kh-cq-title font-black line-clamp-2">{product.name}</h4>
              {block.showDescription && (
                <p className="text-xs opacity-70 line-clamp-2 mt-1">{product.description}</p>
              )}
            </div>

            <div className="kh-cq-actions pt-2 border-t border-zinc-200/60 dark:border-neutral-800">
              {block.showPrice ? (
                <div className="min-w-0">
                  <span className="text-[9px] uppercase font-bold opacity-60 block leading-none">
                    {product.hasSizes ? 'Promo Desde' : 'Promo'}
                  </span>
                  <span className="kh-cq-price font-black" style={{ color: accentColor }}>
                    S/ {lowestPrice.toFixed(2)}
                  </span>
                </div>
              ) : (
                <span />
              )}
              <button
                type="button"
                onClick={e => {
                  e.stopPropagation();
                  const cardEl = e.currentTarget.closest('.group');
                  const img = cardEl?.querySelector('img') as HTMLImageElement | null;
                  onSelectProduct(product, img);
                }}
                data-auto-contrast={autoButtonContrast ? 'true' : 'false'}
                className="kh-cq-cta store-btn-solid px-3.5 py-2 rounded-xl font-black text-xs flex items-center gap-1 shadow-md whitespace-nowrap shrink-0"
              >
                <Plus className="w-3.5 h-3.5 shrink-0" />
                <span>Elegir</span>
              </button>
            </div>
          </div>
        </div>
      );
    }

    // CARD STYLES: 'elegante' | 'clasica' | 'minimalista'
    const isMinimal = block.cardStyle === 'minimalista';
    const isClassic = block.cardStyle === 'clasica';
    const isUnavailable = !product.isAvailable;
    const comparePrice =
      typeof product.compareAtPrice === 'number' && product.compareAtPrice > lowestPrice
        ? product.compareAtPrice
        : null;
    const discountPct = comparePrice
      ? Math.max(1, Math.round((1 - lowestPrice / comparePrice) * 100))
      : 0;

    return (
      <div
        key={product.id}
        aria-disabled={isUnavailable || undefined}
        onClick={e => {
          if (isUnavailable) return;
          const img = e.currentTarget.querySelector('img');
          onSelectProduct(product, img);
        }}
        style={isClassic ? { borderTopWidth: '4px', borderTopColor: accentColor } : undefined}
        className={`kh-cq-card group rounded-3xl overflow-hidden flex flex-col justify-between transition-all duration-300 ${
          isUnavailable ? 'opacity-65 cursor-not-allowed' : 'cursor-pointer hover:-translate-y-0.5'
        } ${
          isMinimal
            ? isLightTheme
              ? 'bg-transparent border border-zinc-200 hover:bg-white hover:shadow-md text-zinc-900'
              : 'bg-neutral-950 border border-neutral-800 hover:border-neutral-700 text-white'
            : isLightTheme
            ? 'bg-white border border-zinc-200 shadow-sm hover:shadow-lg text-zinc-900'
            : 'bg-neutral-900 border border-neutral-800 hover:border-neutral-700 text-white'
        }`}
      >
        <div className={block.bleedImages ? '' : isDense ? 'p-2 pb-0' : 'p-3 pb-0'}>
          <div
            className={`relative ${
              block.squareImage ? 'aspect-square' : 'aspect-[4/3]'
            } w-full overflow-hidden ${
              isLightTheme ? 'bg-zinc-100' : 'bg-neutral-950'
            } ${block.bleedImages ? '' : 'rounded-2xl'}`}
          >
            <ProgressiveStoreImage
              src={product.imageUrl}
              alt={product.name}
              width={400}
              height={block.squareImage ? 400 : 300}
              isLightTheme={isLightTheme}
              lazyLoad={shouldLazyLoadImg}
              className={`w-full h-full ${
                block.imageFit === 'contain' ? 'object-contain' : 'object-cover'
              } ${
                isUnavailable ? 'grayscale opacity-75' : 'group-hover:scale-105'
              } transition-transform duration-500`}
            />

            {/* Top-left badges: Agotado / % OFF / Solo en local / Badge */}
            <div className="absolute top-2.5 left-2.5 flex flex-wrap items-center gap-1.5 max-w-[82%]">
              {isUnavailable ? (
                <span className="px-2.5 py-0.5 rounded-full bg-zinc-950/90 text-white border border-white/15 text-[10px] font-black uppercase tracking-wider shadow-sm">
                  Agotado
                </span>
              ) : (
                <>
                  {discountPct > 0 && (
                    <span className="px-2 py-0.5 rounded-full bg-emerald-600 text-white text-[10px] font-black uppercase tracking-wider shadow-sm tabular-nums">
                      -{discountPct}% OFF
                    </span>
                  )}
                  {product.dineInOnly && (
                    <span className="px-2 py-0.5 rounded-full bg-amber-500 text-zinc-950 text-[9px] font-black uppercase tracking-wider shadow-sm">
                      Solo en local
                    </span>
                  )}
                  {product.badge && (
                    <span
                      data-auto-contrast={autoButtonContrast ? 'true' : 'false'}
                      className="store-btn-solid px-2 py-0.5 rounded-full text-[9px] font-black uppercase tracking-wider shadow-sm truncate"
                    >
                      {product.badge}
                    </span>
                  )}
                </>
              )}
            </div>

            {block.quickViewButton && (
              <button
                type="button"
                aria-label={`Vista rápida de ${product.name}`}
                onClick={e => {
                  e.stopPropagation();
                  onQuickViewProduct(product);
                }}
                className="absolute top-2.5 right-2.5 h-7 w-7 rounded-full bg-black/70 hover:bg-black text-white flex items-center justify-center border border-white/15 transition-transform hover:scale-105"
                title="Vista Rápida"
              >
                <Eye className="h-3.5 w-3.5" />
              </button>
            )}

            <div className="absolute bottom-2 left-2.5 right-2.5 flex items-center justify-between gap-1.5">
              {block.showVariants && enabledSizes.length > 0 ? (
                <div className="flex items-center gap-1 bg-black/75 px-2 py-0.5 rounded-lg text-[9px] text-neutral-100 font-semibold border border-white/10 truncate">
                  {enabledSizes.join(' • ')}
                </div>
              ) : (
                <span />
              )}

              {block.showStock && (
                <span className="px-2 py-0.5 rounded-lg bg-emerald-500 text-neutral-950 text-[9px] font-black shrink-0">
                  En Stock
                </span>
              )}
            </div>
          </div>
        </div>

        <div className={`${isDense ? 'p-3' : 'p-4'} flex-1 flex flex-col justify-between space-y-2.5`}>
          <div>
            <h4
              className={`kh-cq-title font-bold line-clamp-2 transition-colors ${
                isLightTheme ? 'text-zinc-900' : 'text-white'
              }`}
            >
              {product.name}
            </h4>

            {block.showDescription && (
              <p
                className={`text-xs line-clamp-2 mt-1 leading-relaxed ${
                  isLightTheme ? 'text-zinc-500' : 'text-neutral-400'
                }`}
              >
                {product.description}
              </p>
            )}
          </div>

          <div
            className={`kh-cq-actions pt-2.5 border-t ${
              isLightTheme ? 'border-zinc-100' : 'border-neutral-800'
            }`}
          >
            {block.showPrice ? (
              <div className="min-w-0">
                <span
                  className={`text-[9px] uppercase font-bold block leading-none mb-0.5 ${
                    isLightTheme ? 'text-zinc-400' : 'text-neutral-500'
                  }`}
                >
                  {product.hasSizes ? 'Desde' : 'Precio'}
                </span>
                <div className="flex items-baseline gap-1.5 flex-wrap">
                  <span className="kh-cq-price font-black tabular-nums" style={{ color: accentColor }}>
                    S/ {lowestPrice.toFixed(2)}
                  </span>
                  {comparePrice && (
                    <span
                      className={`text-[11px] font-semibold line-through tabular-nums ${
                        isLightTheme ? 'text-zinc-400' : 'text-neutral-500'
                      }`}
                    >
                      S/ {comparePrice.toFixed(2)}
                    </span>
                  )}
                </div>
              </div>
            ) : (
              <span className="text-xs font-semibold opacity-70">Personalizable</span>
            )}

            <button
              type="button"
              disabled={isUnavailable}
              onClick={e => {
                e.stopPropagation();
                if (isUnavailable) return;
                const cardEl = e.currentTarget.closest('.group');
                const img = cardEl?.querySelector('img') as HTMLImageElement | null;
                onSelectProduct(product, img);
              }}
              data-auto-contrast={autoButtonContrast ? 'true' : 'false'}
              className={`kh-cq-cta flex items-center gap-1 px-3.5 py-2 rounded-2xl font-black text-xs transition-transform shadow-sm whitespace-nowrap shrink-0 ${
                isUnavailable
                  ? isLightTheme
                    ? 'bg-zinc-200 text-zinc-500 cursor-not-allowed'
                    : 'bg-neutral-800 text-neutral-500 cursor-not-allowed'
                  : 'store-btn-solid active:scale-95'
              }`}
            >
              {isUnavailable ? (
                <span>Agotado</span>
              ) : (
                <>
                  <Plus className="w-3.5 h-3.5 shrink-0" />
                  <span>Elegir</span>
                </>
              )}
            </button>
          </div>
        </div>
      </div>
    );
  };

  const gapValue = block.gapPx ?? 18;

  if (displayedProducts.length === 0 && !isBuilderMode && block.categoryFilter !== 'active_sync') {
    return null;
  }

  return (
    <div
      style={{
        paddingTop: `${block.advanced.paddingTop}px`,
        paddingBottom: `${block.advanced.paddingBottom}px`,
        marginBottom: `${block.advanced.marginBottom}px`,
      }}
      className={getAnimationClass(block.advanced.animation)}
    >
      {(headingLabel || block.horizontalCarousel) && (
        <div className="flex items-center justify-between gap-3 mb-4">
          {headingLabel ? (
            <h3
              className={`text-base sm:text-lg font-bold flex items-center gap-2 flex-wrap ${
                isLightTheme ? 'text-zinc-900' : 'text-white'
              }`}
            >
              <span>{headingLabel}</span>
              <span
                className={`text-xs font-normal ${
                  isLightTheme ? 'text-zinc-500' : 'text-neutral-400'
                }`}
              >
                ({matchingProducts.length} productos)
              </span>
            </h3>
          ) : (
            <span />
          )}

          {block.horizontalCarousel && displayedProducts.length > 1 && (
            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                aria-label="Desplazar productos a la izquierda"
                onClick={() => carouselRef.current?.scrollBy({ left: -320, behavior: 'smooth' })}
                className={`h-8 w-8 rounded-full border flex items-center justify-center ${
                  isLightTheme
                    ? 'bg-white border-zinc-200 text-zinc-700 hover:bg-zinc-100'
                    : 'bg-neutral-900 border-neutral-800 text-neutral-300 hover:text-white'
                }`}
              >
                <ChevronLeft className="h-4 w-4" />
              </button>
              <button
                type="button"
                aria-label="Desplazar productos a la derecha"
                onClick={() => carouselRef.current?.scrollBy({ left: 320, behavior: 'smooth' })}
                className={`h-8 w-8 rounded-full border flex items-center justify-center ${
                  isLightTheme
                    ? 'bg-white border-zinc-200 text-zinc-700 hover:bg-zinc-100'
                    : 'bg-neutral-900 border-neutral-800 text-neutral-300 hover:text-white'
                }`}
              >
                <ChevronRight className="h-4 w-4" />
              </button>
            </div>
          )}
        </div>
      )}

      {displayedProducts.length === 0 ? (
        isBuilderMode && block.categoryFilter !== 'active_sync' ? (
          <div className="p-4 rounded-2xl border border-dashed border-amber-500/40 bg-amber-500/5 text-center space-y-1">
            <p className="text-xs font-bold text-amber-500">
              Bloque vacío (0 productos con el filtro actual)
            </p>
            <p className="text-[11px] opacity-65">
              En la tienda pública este bloque se oculta automáticamente mientras no tenga productos.
            </p>
          </div>
        ) : (
        <div
          className={`p-8 rounded-3xl border text-center space-y-3 ${
            isLightTheme
              ? 'bg-white border-zinc-200/90 text-zinc-700 shadow-xs'
              : 'bg-neutral-900/60 border-neutral-800 text-neutral-300'
          }`}
        >
          <p className="text-sm font-black">
            No encontramos productos disponibles con los filtros actuales
          </p>
          <p className={`text-xs ${isLightTheme ? 'text-zinc-500' : 'text-neutral-400'}`}>
            Prueba viendo toda la carta o cambiando a otra sucursal cercana.
          </p>
          {(onResetCategory || onOpenLocationModal) && (
            <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
              {onResetCategory && (
                <button
                  type="button"
                  onClick={onResetCategory}
                  data-no-doodle="true"
                  data-auto-contrast={autoButtonContrast ? 'true' : 'false'}
                  className="store-btn-solid px-4 py-2 rounded-xl text-xs font-black active:scale-95 transition-transform whitespace-nowrap"
                >
                  Ver todo el menú
                </button>
              )}
              {onOpenLocationModal && (
                <button
                  type="button"
                  onClick={onOpenLocationModal}
                  className={`px-4 py-2 rounded-xl text-xs font-bold border active:scale-95 transition-all whitespace-nowrap ${
                    isLightTheme
                      ? 'bg-zinc-100 border-zinc-200 text-zinc-800 hover:bg-zinc-200'
                      : 'bg-neutral-800 border-neutral-700 text-neutral-200 hover:bg-neutral-700'
                  }`}
                >
                  Cambiar de sucursal
                </button>
              )}
            </div>
          )}
        </div>
        )
      ) : block.horizontalCarousel ? (
        <div
          ref={carouselRef}
          style={{ gap: `${gapValue}px` }}
          className="store-carousel-track pb-2"
        >
          {displayedProducts.map((product, cardIdx) => (
            <div
              key={product.id}
              style={{
                flex: `0 0 calc((100% - ${(resolvedCols - 1) * gapValue}px) / ${resolvedCols})`,
                minWidth: 0,
              }}
              className="snap-start"
            >
              {renderCard(product, cardIdx)}
            </div>
          ))}
        </div>
      ) : (
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: `repeat(${resolvedCols}, minmax(0, 1fr))`,
            gap: `${block.gapPx ?? 20}px`,
          }}
        >
          {displayedProducts.map((product, cardIdx) => renderCard(product, cardIdx))}
        </div>
      )}

      {/* Load More Pagination Button */}
      {block.enableLoadMore && matchingProducts.length > displayedProducts.length && (
        <div className="pt-6 text-center">
          <button
            type="button"
            onClick={() =>
              setVisibleLimit(prev => prev + Math.max(4, block.maxInitialProducts || 6))
            }
            style={{ borderColor: `${accentColor}66` }}
            className={`px-6 py-2.5 rounded-xl border text-xs sm:text-sm font-bold transition-all whitespace-nowrap shrink-0 ${
              isLightTheme
                ? 'bg-white text-zinc-900 hover:bg-zinc-50 shadow-sm'
                : 'bg-neutral-900 text-white hover:bg-neutral-800'
            }`}
          >
            Cargar Más Productos ({matchingProducts.length - displayedProducts.length} restantes)
          </button>
        </div>
      )}
    </div>
  );
};

/* ============================================================================
   4. SEARCH BAR WIDGET (7 Visual Styles + Device Columns)
   ============================================================================ */
export const StoreSearchBarWidget: React.FC<{
  block: SearchBarBlockConfig;
  viewport?: BuilderViewport;
  accentColor?: string;
  isLightTheme: boolean;
  searchQuery: string;
  onChangeSearch: (q: string) => void;
}> = ({
  block,
  viewport = 'desktop',
  accentColor = '#f59e0b',
  isLightTheme,
  searchQuery,
  onChangeSearch,
}) => {
  const resolvedCols = Math.max(
    1,
    Number(
      viewport === 'mobile'
        ? block.columnsMobile ?? 1
        : viewport === 'tablet'
        ? block.columnsTablet ?? 1
        : block.columnsDesktop ?? 1
    ) || 1
  );

  const quickTags = ['Pizza Familiar', '2 Sabores', 'Promociones', 'Bebidas'];
  const styleMode = block.visualStyle || 'modern';

  return (
    <search
      style={{
        paddingTop: `${block.advanced.paddingTop}px`,
        paddingBottom: `${block.advanced.paddingBottom}px`,
        marginBottom: `${block.advanced.marginBottom}px`,
      }}
      className={getAnimationClass(block.advanced.animation)}
    >
      <div
        style={
          resolvedCols > 1
            ? {
                display: 'grid',
                gridTemplateColumns: `repeat(${resolvedCols}, minmax(0, 1fr))`,
                gap: '12px',
                alignItems: 'center',
              }
            : undefined
        }
        className={
          styleMode === 'hero_banner'
            ? `p-4 sm:p-5 rounded-3xl border ${
                isLightTheme
                  ? 'bg-gradient-to-r from-amber-50 via-white to-orange-50 border-amber-200/80 shadow-sm'
                  : 'bg-gradient-to-r from-neutral-900 via-neutral-900 to-neutral-950 border-neutral-800 shadow-lg'
              }`
            : styleMode === 'elevated_card'
            ? `p-3.5 rounded-2xl border shadow-md ${
                isLightTheme
                  ? 'bg-white border-zinc-200/90'
                  : 'bg-neutral-900 border-neutral-800'
              }`
            : ''
        }
      >
        {block.title && (
          <label
            htmlFor={`search-${block.id}`}
            className={`block text-sm font-black ${resolvedCols > 1 ? 'mb-0' : 'mb-2'} ${
              isLightTheme ? 'text-zinc-800' : 'text-neutral-200'
            }`}
          >
            {block.title}
          </label>
        )}

        <div className="relative w-full min-w-0">
          <Search
            className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
            style={{ color: styleMode === 'neon_outline' ? accentColor : '#a1a1aa' }}
          />
          <input
            id={`search-${block.id}`}
            name="storeSearch"
            type="search"
            autoCorrect="off"
            value={searchQuery}
            onChange={e => onChangeSearch(e.target.value)}
            placeholder={block.placeholder || 'Buscar pizza, bebida o ingrediente...'}
            style={
              styleMode === 'neon_outline'
                ? {
                    borderColor: accentColor,
                    boxShadow: `0 0 18px -4px ${accentColor}55`,
                  }
                : undefined
            }
            className={`w-full pl-10 pr-4 py-3 text-sm transition-all focus:outline-none focus:ring-2 focus:ring-amber-500/40 ${
              styleMode === 'pill'
                ? 'rounded-full'
                : styleMode === 'minimal'
                ? 'rounded-none border-x-0 border-t-0 border-b-2 bg-transparent'
                : styleMode === 'glass'
                ? 'rounded-2xl backdrop-blur-md bg-white/70 dark:bg-neutral-900/60'
                : styleMode === 'neon_outline'
                ? 'rounded-2xl border-2'
                : 'rounded-xl'
            } ${
              isLightTheme
                ? 'bg-white border border-zinc-200 text-zinc-900 placeholder-zinc-400 shadow-xs'
                : 'bg-neutral-900/90 border border-neutral-800 text-white placeholder-neutral-500 shadow-inner'
            }`}
          />
        </div>

        {resolvedCols > 1 && (
          <div className="flex items-center gap-1.5 flex-wrap">
            {quickTags.map(tag => (
              <button
                key={tag}
                type="button"
                onClick={() => onChangeSearch(searchQuery === tag ? '' : tag)}
                className={`px-2.5 py-1.5 rounded-xl text-[11px] font-bold transition-all whitespace-nowrap ${
                  searchQuery === tag
                    ? 'bg-amber-500 text-neutral-950 shadow-xs'
                    : isLightTheme
                    ? 'bg-zinc-100 text-zinc-700 hover:bg-zinc-200'
                    : 'bg-neutral-800 text-neutral-300 hover:bg-neutral-700'
                }`}
              >
                {tag}
              </button>
            ))}
          </div>
        )}
      </div>
    </search>
  );
};

/* ============================================================================
   5. PROMO STRIP WIDGET (5 Visual Styles + 7 Tones + Device Columns)
   ============================================================================ */
export const StorePromoStripWidget: React.FC<{
  block: PromoStripBlockConfig;
  viewport?: BuilderViewport;
  accentColor?: string;
  products: Product[];
  autoButtonContrast?: boolean;
  onSelectProduct: (p: Product) => void;
}> = ({
  block,
  viewport = 'desktop',
  accentColor = '#f59e0b',
  products,
  autoButtonContrast = false,
  onSelectProduct,
}) => {
  const toneClasses: Record<PromoStripBlockConfig['bgTone'], string> = {
    amber: 'bg-amber-600 text-white',
    crimson: 'bg-rose-600 text-white',
    emerald: 'bg-emerald-700 text-white',
    dark: 'bg-zinc-900 text-white border border-amber-500/30',
    royal: 'bg-indigo-700 text-white',
    sunset: 'bg-gradient-to-r from-orange-600 via-rose-600 to-pink-600 text-white',
    gold: 'bg-gradient-to-r from-amber-500 via-yellow-500 to-amber-600 text-neutral-950',
  };

  const resolvedCols = Math.max(
    1,
    Number(
      viewport === 'mobile'
        ? block.columnsMobile ?? 1
        : viewport === 'tablet'
        ? block.columnsTablet ?? 1
        : block.columnsDesktop ?? 1
    ) || 1
  );

  const visualStyle = block.visualStyle || 'banner';

  const handleTrigger = () => {
    if (block.actionType === 'product' && block.productId) {
      const prod = products.find(p => p.id === block.productId);
      if (prod) onSelectProduct(prod);
    } else if (block.actionType === 'url' && block.linkUrl) {
      window.open(block.linkUrl, '_blank', 'noopener,noreferrer');
    }
  };

  return (
    <div
      style={{
        paddingTop: `${block.advanced.paddingTop}px`,
        paddingBottom: `${block.advanced.paddingBottom}px`,
        marginBottom: `${block.advanced.marginBottom}px`,
      }}
      className={getAnimationClass(block.advanced.animation)}
    >
      <div
        style={
          visualStyle === 'glass_glow'
            ? { boxShadow: `0 12px 32px -10px ${accentColor}66` }
            : undefined
        }
        className={`kh-cq-card relative overflow-hidden ${
          visualStyle === 'ticket_coupon'
            ? 'rounded-2xl border-2 border-dashed border-white/45 p-4 sm:px-6'
            : visualStyle === 'compact_bar'
            ? 'rounded-xl px-4 py-2.5'
            : visualStyle === 'split_hero'
            ? 'rounded-3xl p-5 sm:p-6'
            : 'rounded-2xl p-4 sm:px-6 sm:py-4'
        } ${toneClasses[block.bgTone] || toneClasses.amber} shadow-lg`}
      >
        <div
          style={
            resolvedCols > 1
              ? {
                  display: 'grid',
                  gridTemplateColumns: `repeat(${resolvedCols}, minmax(0, 1fr))`,
                  gap: '12px',
                  alignItems: 'center',
                }
              : undefined
          }
          className={resolvedCols === 1 ? 'kh-cq-actions' : ''}
        >
          <div className="space-y-0.5 min-w-0">
            {block.badgeText && (
              <span className="inline-flex items-center gap-1 text-[10px] font-black uppercase tracking-widest px-2 py-0.5 rounded bg-black/25 text-white">
                <Sparkles className="h-3 w-3 shrink-0" /> {block.badgeText}
              </span>
            )}
            <h4 className="kh-cq-title font-black">{block.title}</h4>
            {block.subtitle && resolvedCols === 1 && (
              <p className="text-xs opacity-90">{block.subtitle}</p>
            )}
          </div>

          {resolvedCols > 1 && block.subtitle && (
            <p className="text-xs opacity-95 font-medium">{block.subtitle}</p>
          )}

          {block.ctaLabel && block.actionType !== 'none' && (
            <div className={resolvedCols > 1 ? 'flex justify-end' : ''}>
              <button
                type="button"
                onClick={handleTrigger}
                data-auto-contrast={autoButtonContrast ? 'true' : 'false'}
                className="kh-cq-cta store-btn-solid px-4 py-2 rounded-2xl font-black text-xs shadow active:scale-95 transition-transform whitespace-nowrap shrink-0"
              >
                {block.ctaLabel}
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

// ============================================================================
// 6. TEXT / HEADING WIDGET (100% Customizable & Responsive)
// ============================================================================
function pickVp<T>(vp: BuilderViewport, mobile: T, tablet: T, desktop: T): T {
  if (vp === 'mobile') return mobile;
  if (vp === 'tablet') return tablet;
  return desktop;
}

const SHADOW_CLASS_MAP: Record<BlockShadowSize, string> = {
  none: 'shadow-none',
  sm: 'shadow-sm',
  md: 'shadow-md',
  lg: 'shadow-xl',
};

const ASPECT_RATIO_STYLE: Record<string, string> = {
  auto: 'auto',
  '16:9': '16 / 9',
  '4:3': '4 / 3',
  '1:1': '1 / 1',
  '3:4': '3 / 4',
  '9:16': '9 / 16',
  '21:9': '21 / 9',
};

export const TextWidget: React.FC<{
  block: TextBlockConfig;
  viewport: BuilderViewport;
  themeMode: 'dark' | 'light';
  accentColor: string;
}> = ({ block, viewport, themeMode, accentColor }) => {
  const isLight = themeMode === 'light';
  const fontSize = pickVp(viewport, block.fontSizeMobile, block.fontSizeTablet, block.fontSizeDesktop);
  const align = pickVp(viewport, block.alignMobile, block.alignTablet, block.alignDesktop);
  const maxWidth = pickVp(viewport, block.maxWidthMobile, block.maxWidthTablet, block.maxWidthDesktop);

  const alignClass =
    align === 'center' ? 'text-center mx-auto' : align === 'right' ? 'text-right ml-auto' : 'text-left mr-auto';
  const trackingClass =
    block.letterSpacing === 'tight'
      ? 'tracking-tight'
      : block.letterSpacing === 'wide'
      ? 'tracking-wider'
      : 'tracking-normal';
  const leadingClass =
    block.lineHeight === 'tight'
      ? 'leading-tight'
      : block.lineHeight === 'relaxed'
      ? 'leading-relaxed'
      : 'leading-snug';

  const resolvedTextColor = block.textColor || (isLight ? '#09090b' : '#ffffff');
  const resolvedAccent = block.accentColor || accentColor || '#e11d48';
  const Tag = block.tag || 'h2';

  return (
    <div style={{ maxWidth }} className={`${alignClass} w-full transition-all`}>
      <div
        style={{
          backgroundColor: block.bgColor || 'transparent',
          borderColor: block.borderColor || 'transparent',
          borderWidth: block.borderWidth > 0 ? `${block.borderWidth}px` : undefined,
          borderStyle: block.borderWidth > 0 ? 'solid' : undefined,
          borderRadius: `${block.borderRadiusPx}px`,
          paddingLeft: block.paddingX ? `${block.paddingX}px` : undefined,
          paddingRight: block.paddingX ? `${block.paddingX}px` : undefined,
          paddingTop: block.paddingY ? `${block.paddingY}px` : undefined,
          paddingBottom: block.paddingY ? `${block.paddingY}px` : undefined,
          borderLeftWidth: block.accentPosition === 'left' ? '4px' : undefined,
          borderLeftColor: block.accentPosition === 'left' ? resolvedAccent : undefined,
          borderLeftStyle: block.accentPosition === 'left' ? 'solid' : undefined,
        }}
        className={block.accentPosition === 'left' ? 'pl-4' : ''}
      >
        {block.eyebrow && (
          <span
            style={{ color: resolvedAccent }}
            className="inline-block text-[11px] font-bold uppercase tracking-[0.14em] mb-1.5"
          >
            {block.eyebrow}
          </span>
        )}
        <Tag
          style={{
            fontSize: `${fontSize}px`,
            fontWeight: block.fontWeight,
            color: resolvedTextColor,
          }}
          className={`${trackingClass} ${leadingClass} whitespace-pre-line break-words`}
        >
          {block.text || 'Escribe tu título aquí'}
        </Tag>
        {block.accentPosition === 'bottom' && (
          <div
            style={{ backgroundColor: resolvedAccent }}
            className={`h-1 w-14 rounded-full mt-2.5 ${
              align === 'center' ? 'mx-auto' : align === 'right' ? 'ml-auto' : ''
            }`}
          />
        )}
      </div>
    </div>
  );
};

// ============================================================================
// 7. PARAGRAPH WIDGET (100% Customizable & Responsive)
// ============================================================================
export const ParagraphWidget: React.FC<{
  block: ParagraphBlockConfig;
  viewport: BuilderViewport;
  themeMode: 'dark' | 'light';
  accentColor: string;
}> = ({ block, viewport, themeMode, accentColor }) => {
  const isLight = themeMode === 'light';
  const fontSize = pickVp(viewport, block.fontSizeMobile, block.fontSizeTablet, block.fontSizeDesktop);
  const align = pickVp(viewport, block.alignMobile, block.alignTablet, block.alignDesktop);
  const maxWidth = pickVp(viewport, block.maxWidthMobile, block.maxWidthTablet, block.maxWidthDesktop);

  const alignClass =
    align === 'center'
      ? 'text-center mx-auto'
      : align === 'right'
      ? 'text-right ml-auto'
      : align === 'justify'
      ? 'text-justify mr-auto'
      : 'text-left mr-auto';

  const leadingClass =
    block.lineHeight === 'snug'
      ? 'leading-snug'
      : block.lineHeight === 'loose'
      ? 'leading-loose'
      : 'leading-relaxed';

  const resolvedTextColor = block.textColor || (isLight ? '#3f3f46' : '#d4d4d8');
  const resolvedAccent = block.accentColor || accentColor || '#e11d48';

  return (
    <div style={{ maxWidth }} className={`${alignClass} w-full transition-all`}>
      <div
        style={{
          backgroundColor: block.bgColor || 'transparent',
          borderColor: block.borderColor || 'transparent',
          borderWidth: block.borderWidth > 0 ? `${block.borderWidth}px` : undefined,
          borderStyle: block.borderWidth > 0 ? 'solid' : undefined,
          borderRadius: `${block.borderRadiusPx}px`,
          paddingLeft: block.paddingX ? `${block.paddingX}px` : undefined,
          paddingRight: block.paddingX ? `${block.paddingX}px` : undefined,
          paddingTop: block.paddingY ? `${block.paddingY}px` : undefined,
          paddingBottom: block.paddingY ? `${block.paddingY}px` : undefined,
          borderLeftWidth: block.leftBorderAccent ? '3px' : undefined,
          borderLeftColor: block.leftBorderAccent ? resolvedAccent : undefined,
          borderLeftStyle: block.leftBorderAccent ? 'solid' : undefined,
        }}
        className={block.leftBorderAccent ? 'pl-4' : ''}
      >
        {block.leadText && (
          <p
            style={{
              fontSize: `${Math.min(fontSize + 2, 26)}px`,
              color: isLight ? '#18181b' : '#ffffff',
            }}
            className="font-bold mb-1.5"
          >
            {block.leadText}
          </p>
        )}
        <p
          style={{
            fontSize: `${fontSize}px`,
            fontWeight: block.fontWeight,
            color: resolvedTextColor,
          }}
          className={`${leadingClass} whitespace-pre-line break-words`}
        >
          {block.text || 'Escribe el contenido del párrafo aquí.'}
        </p>
      </div>
    </div>
  );
};

// ============================================================================
// 8. VIDEO WIDGET (YouTube / Vimeo / Direct MP4, Responsive)
// ============================================================================
function parseVideoSource(url: string): { kind: 'youtube' | 'vimeo' | 'direct' | 'empty'; src: string } {
  const clean = (url || '').trim();
  if (!clean) return { kind: 'empty', src: '' };

  const ytMatch = clean.match(
    /(?:youtube\.com\/(?:watch\?v=|embed\/|shorts\/)|youtu\.be\/)([a-zA-Z0-9_-]{6,})/
  );
  if (ytMatch?.[1]) {
    return { kind: 'youtube', src: `https://www.youtube.com/embed/${ytMatch[1]}` };
  }

  const vimeoMatch = clean.match(/vimeo\.com\/(?:video\/)?(\d+)/);
  if (vimeoMatch?.[1]) {
    return { kind: 'vimeo', src: `https://player.vimeo.com/video/${vimeoMatch[1]}` };
  }

  return { kind: 'direct', src: clean };
}

export const VideoWidget: React.FC<{
  block: VideoBlockConfig;
  viewport: BuilderViewport;
  themeMode: 'dark' | 'light';
}> = ({ block, viewport, themeMode }) => {
  const isLight = themeMode === 'light';
  const width = pickVp(viewport, block.widthMobile, block.widthTablet, block.widthDesktop);
  const heightPx = pickVp(viewport, block.heightMobile, block.heightTablet, block.heightDesktop);
  const align = pickVp(viewport, block.alignMobile, block.alignTablet, block.alignDesktop);

  const alignClass =
    align === 'center' ? 'mx-auto' : align === 'right' ? 'ml-auto' : 'mr-auto';
  const parsed = parseVideoSource(block.videoUrl);

  const embedParams = new URLSearchParams();
  if (block.autoplay) embedParams.set('autoplay', '1');
  if (block.muted) embedParams.set('mute', '1');
  if (block.loop) embedParams.set('loop', '1');
  if (!block.controls) embedParams.set('controls', '0');
  const queryStr = embedParams.toString();

  return (
    <div style={{ width }} className={`${alignClass} max-w-full space-y-2`}>
      {block.title && (
        <h3 className={`text-sm font-bold ${isLight ? 'text-zinc-900' : 'text-white'}`}>
          {block.title}
        </h3>
      )}

      <div
        style={{
          borderRadius: `${block.borderRadiusPx}px`,
          borderColor: block.borderColor || (isLight ? '#e4e4e7' : '#27272a'),
          borderWidth: `${block.borderWidth}px`,
          borderStyle: block.borderWidth > 0 ? 'solid' : 'none',
          aspectRatio: heightPx > 0 ? undefined : ASPECT_RATIO_STYLE[block.aspectRatio] || '16 / 9',
          height: heightPx > 0 ? `${heightPx}px` : undefined,
        }}
        className={`w-full overflow-hidden bg-zinc-950 relative ${SHADOW_CLASS_MAP[block.shadow]}`}
      >
        {parsed.kind === 'empty' ? (
          <div className="w-full h-full min-h-[180px] flex flex-col items-center justify-center gap-2 text-zinc-400 p-6">
            <Play className="h-8 w-8 opacity-60" />
            <span className="text-xs font-medium">Agrega una URL de YouTube, Vimeo o MP4</span>
          </div>
        ) : parsed.kind === 'youtube' || parsed.kind === 'vimeo' ? (
          <iframe
            src={`${parsed.src}${queryStr ? `?${queryStr}` : ''}`}
            title={block.title || 'Video incrustado'}
            className="w-full h-full border-0"
            allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
            allowFullScreen
          />
        ) : (
          <video
            src={parsed.src}
            poster={block.posterUrl || undefined}
            autoPlay={block.autoplay}
            muted={block.muted}
            loop={block.loop}
            controls={block.controls}
            playsInline
            className="w-full h-full object-cover"
          />
        )}
      </div>

      {block.caption && (
        <p className={`text-xs ${isLight ? 'text-zinc-500' : 'text-zinc-400'}`}>{block.caption}</p>
      )}
    </div>
  );
};

// ============================================================================
// 9. IMAGE WIDGET (100% Customizable & Responsive)
// ============================================================================
export const ImageWidget: React.FC<{
  block: ImageBlockConfig;
  viewport: BuilderViewport;
  themeMode: 'dark' | 'light';
  products: Product[];
  onSelectProduct: (product: Product) => void;
  onOpenLightbox?: (src: string, alt: string) => void;
}> = ({ block, viewport, themeMode, products, onSelectProduct, onOpenLightbox }) => {
  const isLight = themeMode === 'light';
  const width = pickVp(viewport, block.widthMobile, block.widthTablet, block.widthDesktop);
  const heightPx = pickVp(viewport, block.heightMobile, block.heightTablet, block.heightDesktop);
  const align = pickVp(viewport, block.alignMobile, block.alignTablet, block.alignDesktop);

  const resolvedSrc =
    viewport === 'mobile' && block.srcMobile
      ? block.srcMobile
      : viewport === 'tablet' && block.srcTablet
      ? block.srcTablet
      : block.src;

  const alignClass =
    align === 'center' ? 'mx-auto' : align === 'right' ? 'ml-auto' : 'mr-auto';

  const handleClick = () => {
    if (block.actionType === 'product' && block.productId) {
      const target = products.find(p => p.id === block.productId);
      if (target) onSelectProduct(target);
      return;
    }
    if (block.actionType === 'url' && block.linkUrl) {
      if (block.openInNewTab) {
        window.open(block.linkUrl, '_blank', 'noopener,noreferrer');
      } else {
        window.location.href = block.linkUrl;
      }
      return;
    }
    if (block.actionType === 'lightbox' && resolvedSrc && onOpenLightbox) {
      onOpenLightbox(resolvedSrc, block.alt || 'Imagen');
    }
  };

  const isClickable = block.actionType !== 'none';

  return (
    <figure style={{ width }} className={`${alignClass} max-w-full space-y-2`}>
      <div
        onClick={isClickable ? handleClick : undefined}
        style={{
          borderRadius: `${block.borderRadiusPx}px`,
          borderColor: block.borderColor || (isLight ? '#e4e4e7' : '#27272a'),
          borderWidth: `${block.borderWidth}px`,
          borderStyle: block.borderWidth > 0 ? 'solid' : 'none',
          aspectRatio:
            heightPx > 0 || block.aspectRatio === 'auto'
              ? undefined
              : ASPECT_RATIO_STYLE[block.aspectRatio],
          height: heightPx > 0 ? `${heightPx}px` : undefined,
        }}
        className={`w-full overflow-hidden ${SHADOW_CLASS_MAP[block.shadow]} ${
          isClickable ? 'cursor-pointer group' : ''
        } ${isLight ? 'bg-zinc-100' : 'bg-zinc-900'}`}
      >
        {resolvedSrc ? (
          <img
            src={resolvedSrc}
            alt={block.alt || 'Imagen'}
            style={{ objectFit: block.objectFit || 'cover' }}
            className={`w-full ${
              heightPx > 0 || block.aspectRatio !== 'auto' ? 'h-full' : 'h-auto'
            } ${isClickable ? 'group-hover:scale-[1.02] transition-transform duration-300' : ''}`}
          />
        ) : (
          <div className="w-full min-h-[160px] flex flex-col items-center justify-center gap-2 text-zinc-400 p-6">
            <ImageIcon className="h-8 w-8 opacity-60" />
            <span className="text-xs font-medium">Selecciona o pega una imagen</span>
          </div>
        )}
      </div>
      {block.caption && (
        <figcaption className={`text-xs ${isLight ? 'text-zinc-500' : 'text-zinc-400'}`}>
          {block.caption}
        </figcaption>
      )}
    </figure>
  );
};

// ============================================================================
// 10. BUTTON WIDGET (100% Customizable & Responsive)
// ============================================================================
export const ButtonWidget: React.FC<{
  block: ButtonBlockConfig;
  viewport: BuilderViewport;
  themeMode: 'dark' | 'light';
  accentColor: string;
  products: Product[];
  onSelectProduct: (product: Product) => void;
}> = ({ block, viewport, themeMode, accentColor, products, onSelectProduct }) => {
  const isLight = themeMode === 'light';
  const align = pickVp(viewport, block.alignMobile, block.alignTablet, block.alignDesktop);
  const size = pickVp(viewport, block.sizeMobile, block.sizeTablet, block.sizeDesktop);

  const wrapperAlignClass =
    align === 'center'
      ? 'justify-center'
      : align === 'right'
      ? 'justify-end'
      : 'justify-start';

  const sizeClasses: Record<'sm' | 'md' | 'lg' | 'xl', string> = {
    sm: 'px-3.5 py-2 text-xs',
    md: 'px-5 py-2.5 text-sm',
    lg: 'px-6 py-3.5 text-sm',
    xl: 'px-8 py-4 text-base',
  };

  const baseColor = block.bgColor || accentColor || '#e11d48';
  const resolvedTextColor =
    block.textColor ||
    (block.variant === 'solid'
      ? '#ffffff'
      : block.variant === 'outline'
      ? baseColor
      : isLight
      ? '#18181b'
      : '#ffffff');

  const buttonStyle: React.CSSProperties = {
    borderRadius: `${block.borderRadiusPx}px`,
    fontWeight: block.fontWeight,
    color: resolvedTextColor,
    backgroundColor:
      block.variant === 'solid'
        ? baseColor
        : block.variant === 'soft'
        ? isLight
          ? '#f4f4f5'
          : '#18181b'
        : 'transparent',
    borderColor: block.borderColor || (block.variant === 'outline' ? baseColor : 'transparent'),
    borderWidth: block.variant === 'outline' || block.borderColor ? '1.5px' : '0px',
    borderStyle: 'solid',
  };

  const renderIcon = () => {
    const cls = 'h-4 w-4 shrink-0';
    switch (block.icon) {
      case 'arrow':
        return <ArrowRight className={cls} />;
      case 'cart':
        return <ShoppingBag className={cls} />;
      case 'phone':
      case 'whatsapp':
        return <Phone className={cls} />;
      case 'external':
        return <ExternalLink className={cls} />;
      case 'sparkles':
        return <Sparkles className={cls} />;
      default:
        return null;
    }
  };

  const handleAction = () => {
    if (block.actionType === 'scroll_top') {
      window.scrollTo({ top: 0, behavior: 'smooth' });
      return;
    }
    if (block.actionType === 'product' && block.productId) {
      const target = products.find(p => p.id === block.productId);
      if (target) onSelectProduct(target);
      return;
    }
    if (block.actionType === 'whatsapp') {
      const digits = (block.whatsappNumber || '').replace(/\D/g, '');
      const text = encodeURIComponent(block.whatsappMessage || '');
      const waUrl = `https://wa.me/${digits}${text ? `?text=${text}` : ''}`;
      window.open(waUrl, '_blank', 'noopener,noreferrer');
      return;
    }
    if (block.actionType === 'url' && block.linkUrl) {
      if (block.openInNewTab) {
        window.open(block.linkUrl, '_blank', 'noopener,noreferrer');
      } else {
        window.location.href = block.linkUrl;
      }
    }
  };

  return (
    <div className={`w-full flex ${wrapperAlignClass}`}>
      <button
        type="button"
        onClick={handleAction}
        style={buttonStyle}
        className={`inline-flex items-center justify-center gap-2.5 transition-all active:scale-[0.98] hover:opacity-95 ${
          sizeClasses[size]
        } ${align === 'full' ? 'w-full' : 'w-auto'} ${SHADOW_CLASS_MAP[block.shadow]}`}
      >
        <span className="flex flex-col items-center leading-tight">
          <span>{block.label || 'Botón'}</span>
          {block.sublabel && (
            <span className="text-[10px] font-medium opacity-80">{block.sublabel}</span>
          )}
        </span>
        {renderIcon()}
      </button>
    </div>
  );
};

// ============================================================================
// 11. SPACER & DIVIDER WIDGET
// ============================================================================
export const SpacerWidget: React.FC<{
  block: SpacerBlockConfig;
  viewport: BuilderViewport;
  themeMode: 'dark' | 'light';
}> = ({ block, viewport, themeMode }) => {
  const isLight = themeMode === 'light';
  const height = pickVp(viewport, block.heightMobile, block.heightTablet, block.heightDesktop);
  const lineColor = block.dividerColor || (isLight ? '#e4e4e7' : '#27272a');

  return (
    <div
      style={{ height: `${height}px` }}
      className="w-full flex items-center justify-center"
      aria-hidden="true"
    >
      {block.showDivider && (
        <div
          style={{
            width: block.dividerWidth || '100%',
            borderTopWidth: `${block.dividerThickness || 1}px`,
            borderTopStyle: block.dividerStyle || 'solid',
            borderTopColor: lineColor,
          }}
        />
      )}
    </div>
  );
};

// ============================================================================
// 12. FAQ ACCORDION WIDGET
// ============================================================================
export const FaqWidget: React.FC<{
  block: FaqBlockConfig;
  themeMode: 'dark' | 'light';
  accentColor: string;
}> = ({ block, themeMode, accentColor }) => {
  const isLight = themeMode === 'light';
  const [openIds, setOpenIds] = useState<string[]>(() =>
    block.items[0] ? [block.items[0].id] : []
  );
  const resolvedAccent = block.accentColor || accentColor || '#e11d48';

  const toggle = (id: string) => {
    setOpenIds(prev => {
      const exists = prev.includes(id);
      if (block.allowMultipleOpen) {
        return exists ? prev.filter(x => x !== id) : [...prev, id];
      }
      return exists ? [] : [id];
    });
  };

  return (
    <div className="w-full space-y-4">
      {(block.title || block.subtitle) && (
        <div className="space-y-1">
          {block.title && (
            <h3 className={`text-lg sm:text-xl font-extrabold ${isLight ? 'text-zinc-900' : 'text-white'}`}>
              {block.title}
            </h3>
          )}
          {block.subtitle && (
            <p className={`text-xs sm:text-sm ${isLight ? 'text-zinc-500' : 'text-zinc-400'}`}>
              {block.subtitle}
            </p>
          )}
        </div>
      )}

      <div className="space-y-2.5">
        {block.items.map(item => {
          const isOpen = openIds.includes(item.id);
          return (
            <div
              key={item.id}
              style={{
                borderRadius: `${block.borderRadiusPx}px`,
                borderColor: isOpen ? resolvedAccent : isLight ? '#e4e4e7' : '#27272a',
              }}
              className={`border transition-colors overflow-hidden ${
                isLight ? 'bg-white' : 'bg-[#12141B]'
              }`}
            >
              <button
                type="button"
                onClick={() => toggle(item.id)}
                className="w-full px-4 py-3.5 text-left flex items-center justify-between gap-3"
              >
                <span className={`text-sm font-bold ${isLight ? 'text-zinc-900' : 'text-white'}`}>
                  {item.question}
                </span>
                <ChevronDown
                  style={isOpen ? { color: resolvedAccent } : undefined}
                  className={`w-4 h-4 shrink-0 transition-transform duration-200 ${
                    isOpen ? 'rotate-180' : 'text-zinc-400'
                  }`}
                />
              </button>
              {isOpen && (
                <div
                  className={`px-4 pb-4 pt-0 text-xs sm:text-sm leading-relaxed ${
                    isLight ? 'text-zinc-600' : 'text-zinc-300'
                  }`}
                >
                  {item.answer}
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
};

// ============================================================================
// 13. COUNTDOWN TIMER WIDGET
// ============================================================================
export const CountdownWidget: React.FC<{
  block: CountdownBlockConfig;
  viewport: BuilderViewport;
  themeMode: 'dark' | 'light';
  accentColor: string;
  onCtaClick?: () => void;
}> = ({ block, viewport, themeMode, accentColor, onCtaClick }) => {
  const isLight = themeMode === 'light';
  const align = pickVp(viewport, block.alignMobile, block.alignTablet, block.alignDesktop);
  const resolvedAccent = block.accentColor || accentColor || '#e11d48';
  const resolvedBg = block.bgColor || (isLight ? '#f4f4f5' : '#12141B');
  const resolvedText = block.textColor || (isLight ? '#09090b' : '#ffffff');

  const computeRemaining = () => {
    const targetMs = new Date(block.targetDateIso).getTime();
    const diff = Math.max(0, (Number.isNaN(targetMs) ? 0 : targetMs) - Date.now());
    return {
      total: diff,
      days: Math.floor(diff / (1000 * 60 * 60 * 24)),
      hours: Math.floor((diff / (1000 * 60 * 60)) % 24),
      minutes: Math.floor((diff / (1000 * 60)) % 60),
      seconds: Math.floor((diff / 1000) % 60),
    };
  };

  const [timeLeft, setTimeLeft] = useState(computeRemaining);

  useEffect(() => {
    setTimeLeft(computeRemaining());
    const id = window.setInterval(() => setTimeLeft(computeRemaining()), 1000);
    return () => window.clearInterval(id);
  }, [block.targetDateIso]);

  const alignClass =
    align === 'center' ? 'text-center items-center' : align === 'right' ? 'text-right items-end' : 'text-left items-start';

  return (
    <div
      style={{
        backgroundColor: resolvedBg,
        color: resolvedText,
        borderRadius: `${block.borderRadiusPx}px`,
      }}
      className={`w-full p-5 sm:p-7 border ${
        isLight ? 'border-zinc-200' : 'border-zinc-800'
      } flex flex-col gap-4 ${alignClass}`}
    >
      <div className="space-y-1">
        <div className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider opacity-80">
          <Clock className="w-3.5 h-3.5" style={{ color: resolvedAccent }} />
          <span>Tiempo Restante</span>
        </div>
        <h3 className="text-lg sm:text-2xl font-extrabold tracking-tight">{block.title}</h3>
        {block.subtitle && <p className="text-xs sm:text-sm opacity-75">{block.subtitle}</p>}
      </div>

      {timeLeft.total <= 0 ? (
        <p className="text-sm font-bold px-4 py-2 rounded-xl bg-black/10 dark:bg-white/10">
          {block.expiredText || 'Promoción finalizada'}
        </p>
      ) : (
        <div className="flex flex-wrap gap-2.5 sm:gap-3">
          {[
            ['Días', timeLeft.days],
            ['Horas', timeLeft.hours],
            ['Min', timeLeft.minutes],
            ['Seg', timeLeft.seconds],
          ].map(([label, val]) => (
            <div
              key={label as string}
              className={`min-w-[64px] sm:min-w-[74px] px-3 py-2.5 rounded-xl border text-center ${
                isLight ? 'bg-white border-zinc-200' : 'bg-zinc-900 border-zinc-800'
              }`}
            >
              <span className="block text-xl sm:text-2xl font-black font-mono leading-none">
                {String(val).padStart(2, '0')}
              </span>
              <span className="block text-[10px] font-bold uppercase tracking-wider opacity-60 mt-1">
                {label}
              </span>
            </div>
          ))}
        </div>
      )}

      {block.ctaLabel && (
        <button
          type="button"
          onClick={() => {
            onCtaClick?.();
            if (block.ctaUrl) window.location.href = block.ctaUrl;
          }}
          style={{ backgroundColor: resolvedAccent }}
          className="px-5 py-2.5 rounded-xl text-xs font-bold text-white inline-flex items-center gap-2 hover:opacity-90 transition-opacity"
        >
          <span>{block.ctaLabel}</span>
          <ArrowRight className="w-3.5 h-3.5" />
        </button>
      )}
    </div>
  );
};

// ============================================================================
// 14. LEAD / CONTACT FORM WIDGET (Connects directly to CRM)
// ============================================================================
export const LeadFormWidget: React.FC<{
  block: LeadFormBlockConfig;
  themeMode: 'dark' | 'light';
  accentColor: string;
  onSubmitLead?: (lead: { fullName: string; phone: string; email?: string; message?: string }) => void;
}> = ({ block, themeMode, accentColor, onSubmitLead }) => {
  const isLight = themeMode === 'light';
  const resolvedAccent = block.accentColor || accentColor || '#e11d48';
  const resolvedBg = block.bgColor || (isLight ? '#ffffff' : '#12141B');

  const [fullName, setFullName] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [message, setMessage] = useState('');
  const [submitted, setSubmitted] = useState(false);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!fullName.trim() || !phone.trim()) return;
    onSubmitLead?.({
      fullName: fullName.trim(),
      phone: phone.trim(),
      email: email.trim() || undefined,
      message: message.trim() || undefined,
    });
    setSubmitted(true);
    setFullName('');
    setPhone('');
    setEmail('');
    setMessage('');
  };

  return (
    <div
      style={{
        backgroundColor: resolvedBg,
        borderRadius: `${block.borderRadiusPx}px`,
      }}
      className={`w-full p-5 sm:p-7 border ${
        isLight ? 'border-zinc-200 text-zinc-900' : 'border-zinc-800 text-white'
      }`}
    >
      {submitted ? (
        <div className="py-6 text-center space-y-2">
          <CheckCircle2 className="w-10 h-10 mx-auto text-emerald-500" />
          <p className="text-sm font-bold">{block.successMessage}</p>
          <button
            type="button"
            onClick={() => setSubmitted(false)}
            className="text-xs font-semibold underline opacity-75 hover:opacity-100"
          >
            Enviar otra consulta
          </button>
        </div>
      ) : (
        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="space-y-1">
            <h3 className="text-lg font-extrabold">{block.title}</h3>
            {block.subtitle && (
              <p className={`text-xs ${isLight ? 'text-zinc-500' : 'text-zinc-400'}`}>
                {block.subtitle}
              </p>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <input
              type="text"
              required
              value={fullName}
              onChange={e => setFullName(e.target.value)}
              placeholder="Nombre completo *"
              className={`w-full px-3.5 py-2.5 rounded-xl border text-xs focus:outline-none ${
                isLight
                  ? 'bg-zinc-50 border-zinc-200 text-zinc-900'
                  : 'bg-zinc-900 border-zinc-800 text-white'
              }`}
            />
            <input
              type="tel"
              required
              value={phone}
              onChange={e => setPhone(e.target.value)}
              placeholder="WhatsApp / Teléfono *"
              className={`w-full px-3.5 py-2.5 rounded-xl border text-xs focus:outline-none ${
                isLight
                  ? 'bg-zinc-50 border-zinc-200 text-zinc-900'
                  : 'bg-zinc-900 border-zinc-800 text-white'
              }`}
            />
          </div>

          {block.showEmail && (
            <input
              type="email"
              value={email}
              onChange={e => setEmail(e.target.value)}
              placeholder="Correo electrónico (opcional)"
              className={`w-full px-3.5 py-2.5 rounded-xl border text-xs focus:outline-none ${
                isLight
                  ? 'bg-zinc-50 border-zinc-200 text-zinc-900'
                  : 'bg-zinc-900 border-zinc-800 text-white'
              }`}
            />
          )}

          {block.showMessage && (
            <textarea
              rows={3}
              value={message}
              onChange={e => setMessage(e.target.value)}
              placeholder="Cuéntanos qué necesitas..."
              className={`w-full px-3.5 py-2.5 rounded-xl border text-xs focus:outline-none resize-none ${
                isLight
                  ? 'bg-zinc-50 border-zinc-200 text-zinc-900'
                  : 'bg-zinc-900 border-zinc-800 text-white'
              }`}
            />
          )}

          <button
            type="submit"
            style={{ backgroundColor: resolvedAccent }}
            className="px-5 py-2.5 rounded-xl text-xs font-bold text-white inline-flex items-center gap-2 hover:opacity-90 transition-opacity"
          >
            <Send className="w-3.5 h-3.5" />
            <span>{block.submitLabel || 'Enviar'}</span>
          </button>
        </form>
      )}
    </div>
  );
};

// ============================================================================
// 15. COLUMNS CONTAINER WIDGET (2, 3 or 4 responsive columns)
// ============================================================================
export const ColumnsWidget: React.FC<{
  block: ColumnsBlockConfig;
  viewport: BuilderViewport;
  themeMode: 'dark' | 'light';
  accentColor: string;
  autoButtonContrast: boolean;
  products: Product[];
  activeCategory?: string;
  searchQuery?: string;
  onSelectCategory?: (catId: string) => void;
  onChangeSearch?: (q: string) => void;
  onSelectProduct: (product: Product, imgEl?: HTMLElement | null) => void;
  onQuickViewProduct?: (product: Product) => void;
  onSubmitLead?: (lead: { fullName: string; phone: string; email?: string; message?: string }) => void;
  onCtaClick?: () => void;
}> = ({
  block,
  viewport,
  themeMode,
  accentColor,
  autoButtonContrast,
  products,
  activeCategory = 'todos',
  searchQuery = '',
  onSelectCategory = () => {},
  onChangeSearch = () => {},
  onSelectProduct,
  onQuickViewProduct = () => {},
  onSubmitLead,
  onCtaClick,
}) => {
  const isLight = themeMode === 'light';
  const cols = pickVp(viewport, block.columnsMobile, block.columnsTablet, block.columnsDesktop);
  const alignItems =
    block.verticalAlign === 'center'
      ? 'items-center'
      : block.verticalAlign === 'stretch'
      ? 'items-stretch'
      : 'items-start';

  return (
    <div
      style={{
        backgroundColor: block.bgColor || 'transparent',
        borderColor: block.borderColor || 'transparent',
        borderWidth: block.borderWidth > 0 ? `${block.borderWidth}px` : undefined,
        borderStyle: block.borderWidth > 0 ? 'solid' : undefined,
        borderRadius: `${block.borderRadiusPx}px`,
        padding: block.paddingPx > 0 ? `${block.paddingPx}px` : undefined,
      }}
      className="w-full space-y-3"
    >
      {block.title && (
        <h3 className={`text-base font-extrabold ${isLight ? 'text-zinc-900' : 'text-white'}`}>
          {block.title}
        </h3>
      )}

      <div
        style={{
          display: 'grid',
          gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))`,
          gap: `${block.gapPx}px`,
        }}
        className={alignItems}
      >
        {block.columns.map(col => (
          <div key={col.id} className="min-w-0 space-y-3">
            {col.blocks.map((child, idx) => (
              <StoreBlockRenderer
                key={child.id}
                block={child}
                index={idx}
                viewport={viewport}
                themeMode={themeMode}
                accentColor={accentColor}
                autoButtonContrast={autoButtonContrast}
                products={products}
                activeCategory={activeCategory}
                searchQuery={searchQuery}
                onSelectCategory={onSelectCategory}
                onChangeSearch={onChangeSearch}
                onSelectProduct={onSelectProduct}
                onQuickViewProduct={onQuickViewProduct}
                onSubmitLead={onSubmitLead}
                onCtaClick={onCtaClick}
              />
            ))}
          </div>
        ))}
      </div>
    </div>
  );
};

// ============================================================================
// UNIFIED BLOCK RENDERER (Used by Storefront, Pages Module, Public View & Columns)
// ============================================================================
export const StoreBlockRenderer: React.FC<{
  block: StoreBlock;
  index?: number;
  viewport: BuilderViewport;
  themeMode: 'dark' | 'light';
  accentColor: string;
  autoButtonContrast?: boolean;
  products: Product[];
  activeCategory?: string;
  searchQuery?: string;
  onSelectCategory?: (catId: string) => void;
  onChangeSearch?: (q: string) => void;
  onSelectProduct: (product: Product, imgEl?: HTMLElement | null) => void;
  onQuickViewProduct?: (product: Product) => void;
  onSubmitLead?: (lead: { fullName: string; phone: string; email?: string; message?: string }) => void;
  onCtaClick?: () => void;
  onResetCategory?: () => void;
  onOpenLocationModal?: () => void;
  isBuilderMode?: boolean;
}> = ({
  block,
  index = 0,
  viewport,
  themeMode,
  accentColor,
  autoButtonContrast = false,
  products,
  activeCategory = 'todos',
  searchQuery = '',
  onSelectCategory = () => {},
  onChangeSearch = () => {},
  onSelectProduct,
  onQuickViewProduct = () => {},
  onSubmitLead,
  onCtaClick,
  onResetCategory,
  onOpenLocationModal,
  isBuilderMode = false,
}) => {
  const isLight = themeMode === 'light';

  switch (block.type) {
    case 'slider':
      return (
        <StoreSliderWidget
          block={block}
          viewport={viewport}
          isLightTheme={isLight}
          accentColor={accentColor}
          autoButtonContrast={autoButtonContrast}
          products={products}
          onSelectProduct={prod => onSelectProduct(prod)}
          isHero={index === 0}
        />
      );
    case 'categories':
      return (
        <StoreCategoriesWidget
          block={block}
          viewport={viewport}
          isLightTheme={isLight}
          accentColor={accentColor}
          autoButtonContrast={autoButtonContrast}
          products={products}
          activeCategory={activeCategory}
          onSelectCategory={onSelectCategory}
        />
      );
    case 'product_grid':
      return (
        <StoreProductGridWidget
          block={block}
          viewport={viewport}
          isLightTheme={isLight}
          accentColor={accentColor}
          autoButtonContrast={autoButtonContrast}
          products={products}
          activeCategory={activeCategory}
          searchQuery={searchQuery}
          onSelectProduct={onSelectProduct}
          onQuickViewProduct={onQuickViewProduct}
          onResetCategory={onResetCategory}
          onOpenLocationModal={onOpenLocationModal}
          isAboveFold={index <= 2}
          isBuilderMode={isBuilderMode}
        />
      );
    case 'search_bar':
      return (
        <StoreSearchBarWidget
          block={block}
          viewport={viewport}
          accentColor={accentColor}
          isLightTheme={isLight}
          searchQuery={searchQuery}
          onChangeSearch={onChangeSearch}
        />
      );
    case 'promo_strip':
      return (
        <StorePromoStripWidget
          block={block}
          viewport={viewport}
          accentColor={accentColor}
          products={products}
          autoButtonContrast={autoButtonContrast}
          onSelectProduct={prod => onSelectProduct(prod)}
        />
      );
    case 'text':
      return (
        <TextWidget
          block={block}
          viewport={viewport}
          themeMode={themeMode}
          accentColor={accentColor}
        />
      );
    case 'paragraph':
      return (
        <ParagraphWidget
          block={block}
          viewport={viewport}
          themeMode={themeMode}
          accentColor={accentColor}
        />
      );
    case 'video':
      return <VideoWidget block={block} viewport={viewport} themeMode={themeMode} />;
    case 'image':
      return (
        <ImageWidget
          block={block}
          viewport={viewport}
          themeMode={themeMode}
          products={products}
          onSelectProduct={prod => onSelectProduct(prod)}
        />
      );
    case 'button':
      return (
        <div onClick={onCtaClick}>
          <ButtonWidget
            block={block}
            viewport={viewport}
            themeMode={themeMode}
            accentColor={accentColor}
            products={products}
            onSelectProduct={prod => onSelectProduct(prod)}
          />
        </div>
      );
    case 'spacer':
      return <SpacerWidget block={block} viewport={viewport} themeMode={themeMode} />;
    case 'faq':
      return <FaqWidget block={block} themeMode={themeMode} accentColor={accentColor} />;
    case 'countdown':
      return (
        <CountdownWidget
          block={block}
          viewport={viewport}
          themeMode={themeMode}
          accentColor={accentColor}
          onCtaClick={onCtaClick}
        />
      );
    case 'lead_form':
      return (
        <LeadFormWidget
          block={block}
          themeMode={themeMode}
          accentColor={accentColor}
          onSubmitLead={onSubmitLead}
        />
      );
    case 'stories':
      return (
        <StoriesBlockWidget
          block={block}
          viewport={viewport}
          themeMode={themeMode}
          accentColor={accentColor}
          products={products}
          onSelectProduct={prod => onSelectProduct(prod)}
          onCtaClick={onCtaClick}
        />
      );
    case 'columns':
      return (
        <ColumnsWidget
          block={block}
          viewport={viewport}
          themeMode={themeMode}
          accentColor={accentColor}
          autoButtonContrast={autoButtonContrast}
          products={products}
          activeCategory={activeCategory}
          searchQuery={searchQuery}
          onSelectCategory={onSelectCategory}
          onChangeSearch={onChangeSearch}
          onSelectProduct={onSelectProduct}
          onQuickViewProduct={onQuickViewProduct}
          onSubmitLead={onSubmitLead}
          onCtaClick={onCtaClick}
        />
      );
  }
};
