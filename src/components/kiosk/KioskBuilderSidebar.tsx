import React, { useState, useRef } from 'react';
import {
  KioskBuilderConfig,
  KioskMediaMode,
  KioskMediaSlide,
  KIOSK_PRESET_VIDEOS,
} from '../../types/kioskBuilder';
import { ModalStyle } from '../../types/settings';
import { MediaGalleryModal } from '../media/MediaGalleryModal';
import { StatusBadge } from '../common/DesignPrimitives';
import {
  Film,
  Images,
  LayoutGrid,
  Palette,
  Sliders,
  Plus,
  Trash2,
  ChevronUp,
  ChevronDown,
  Eye,
  EyeOff,
  FolderOpen,
  Upload,
  RotateCcw,
  Sparkles,
  Store,
  Globe,
  Play,
  Image as ImageIcon,
  Layers,
  Copy,
} from 'lucide-react';

export interface KioskBuilderSidebarProps {
  config: KioskBuilderConfig;
  onChange: (next: KioskBuilderConfig) => void;
  scope: 'global' | 'branch';
  hasBranchOverride: boolean;
  branchName: string;
  onChangeScope: (scope: 'global' | 'branch') => void;
  onClearBranchOverride: () => void;
  onResetDefaults: () => void;
  onPreviewModal: () => void;
  onJumpToStep: (step: 'attract' | 'catalog' | 'checkout' | 'ticket') => void;
  systemPrimaryColor: string;
  systemModalStyle: ModalStyle;
}

type BuilderTab = 'media' | 'style' | 'ux';

const ACCENT_SWATCHES = [
  '#ea580c',
  '#dc2626',
  '#d97706',
  '#059669',
  '#2563eb',
  '#7c3aed',
  '#db2777',
  '#18181b',
];

export const KioskBuilderSidebar: React.FC<KioskBuilderSidebarProps> = ({
  config,
  onChange,
  scope,
  hasBranchOverride,
  branchName,
  onChangeScope,
  onClearBranchOverride,
  onResetDefaults,
  onPreviewModal,
  onJumpToStep,
  systemPrimaryColor,
  systemModalStyle,
}) => {
  const [activeTab, setActiveTab] = useState<BuilderTab>('media');
  const [expandedSlideId, setExpandedSlideId] = useState<string | null>(
    config.slides[0]?.id ?? null
  );
  const [galleryTarget, setGalleryTarget] = useState<{
    slideId: string;
    field: 'url' | 'posterUrl';
  } | null>(null);
  const videoFileInputRef = useRef<HTMLInputElement>(null);
  const [uploadingSlideId, setUploadingSlideId] = useState<string | null>(null);

  const update = (patch: Partial<KioskBuilderConfig>) => {
    onChange({ ...config, ...patch });
  };

  const updateSlide = (slideId: string, patch: Partial<KioskMediaSlide>) => {
    update({
      slides: config.slides.map((s) => (s.id === slideId ? { ...s, ...patch } : s)),
    });
  };

  const addSlide = (type: 'image' | 'video', preset?: { url: string; posterUrl?: string; title?: string }) => {
    const newSlide: KioskMediaSlide = {
      id: `slide-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      type,
      url:
        preset?.url ||
        (type === 'video'
          ? KIOSK_PRESET_VIDEOS[0].url
          : 'https://images.unsplash.com/photo-1628840042765-356cda07504e?auto=format&fit=crop&w=1080&q=85'),
      posterUrl: preset?.posterUrl || (type === 'video' ? KIOSK_PRESET_VIDEOS[0].posterUrl : undefined),
      badge: type === 'video' ? 'EN VIVO' : 'PROMOCIÓN',
      title: preset?.title || '',
      subtitle: '',
      enabled: true,
    };
    const nextSlides = [...config.slides, newSlide];
    update({
      slides: nextSlides,
      mediaMode: config.mediaMode === 'catalog' ? (type === 'video' ? 'video' : 'slider') : config.mediaMode,
    });
    setExpandedSlideId(newSlide.id);
    onJumpToStep('attract');
  };

  const duplicateSlide = (slide: KioskMediaSlide) => {
    const copy: KioskMediaSlide = {
      ...slide,
      id: `slide-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    };
    const idx = config.slides.findIndex((s) => s.id === slide.id);
    const next = [...config.slides];
    next.splice(idx + 1, 0, copy);
    update({ slides: next });
    setExpandedSlideId(copy.id);
  };

  const removeSlide = (slideId: string) => {
    const next = config.slides.filter((s) => s.id !== slideId);
    update({ slides: next });
    if (expandedSlideId === slideId) {
      setExpandedSlideId(next[0]?.id ?? null);
    }
  };

  const moveSlide = (slideId: string, dir: -1 | 1) => {
    const idx = config.slides.findIndex((s) => s.id === slideId);
    if (idx < 0) return;
    const target = idx + dir;
    if (target < 0 || target >= config.slides.length) return;
    const next = [...config.slides];
    const [moved] = next.splice(idx, 1);
    next.splice(target, 0, moved);
    update({ slides: next });
  };

  const handleLocalVideoSelected = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !uploadingSlideId) return;
    const objectUrl = URL.createObjectURL(file);
    updateSlide(uploadingSlideId, {
      type: 'video',
      url: objectUrl,
    });
    setUploadingSlideId(null);
    e.target.value = '';
    onJumpToStep('attract');
  };

  return (
    <aside className="saas-card flex flex-col h-full overflow-hidden">
      {/* Hidden local video picker */}
      <input
        ref={videoFileInputRef}
        type="file"
        accept="video/mp4,video/webm,video/ogg"
        onChange={handleLocalVideoSelected}
        className="hidden"
      />

      {/* Scope Bar: Global vs Branch Override */}
      <div className="p-3 border-b border-erp-border bg-erp-subcard/60 flex flex-wrap items-center justify-between gap-2 shrink-0">
        <div className="flex items-center gap-1 p-0.5 rounded-lg bg-erp-card border border-erp-border">
          <button
            type="button"
            onClick={() => onChangeScope('global')}
            className={`px-2.5 py-1 rounded-md text-xs font-semibold flex items-center gap-1.5 transition-colors whitespace-nowrap ${
              scope === 'global'
                ? 'bg-brand-500 text-brand-foreground'
                : 'text-erp-muted hover:text-erp-text'
            }`}
          >
            <Globe className="w-3.5 h-3.5" />
            <span>Global</span>
          </button>
          <button
            type="button"
            onClick={() => onChangeScope('branch')}
            className={`px-2.5 py-1 rounded-md text-xs font-semibold flex items-center gap-1.5 transition-colors whitespace-nowrap ${
              scope === 'branch'
                ? 'bg-brand-500 text-brand-foreground'
                : 'text-erp-muted hover:text-erp-text'
            }`}
          >
            <Store className="w-3.5 h-3.5" />
            <span className="max-w-[110px] truncate">{branchName}</span>
          </button>
        </div>

        {scope === 'branch' && hasBranchOverride && (
          <button
            type="button"
            onClick={onClearBranchOverride}
            className="text-[11px] font-semibold text-erp-muted hover:text-erp-text underline underline-offset-2 whitespace-nowrap"
          >
            Usar diseño Global
          </button>
        )}
        {scope === 'branch' && !hasBranchOverride && (
          <StatusBadge label="Heredando Global" tone="neutral" />
        )}
      </div>

      {/* Builder Section Tabs */}
      <div className="grid grid-cols-3 gap-1 p-2 border-b border-erp-border bg-erp-card shrink-0">
        {(
          [
            { id: 'media', label: 'Inicio y Media', icon: Images },
            { id: 'style', label: 'Estilo y Modales', icon: Palette },
            { id: 'ux', label: 'Catálogo y UX', icon: Sliders },
          ] as { id: BuilderTab; label: string; icon: React.ComponentType<{ className?: string }> }[]
        ).map((tab) => {
          const Icon = tab.icon;
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              className={`px-2 py-2 rounded-lg text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap ${
                active
                  ? 'bg-brand-500/12 text-brand-600 dark:text-brand-400 border border-brand-500/30'
                  : 'text-erp-muted hover:text-erp-text hover:bg-erp-subcard border border-transparent'
              }`}
            >
              <Icon className="w-3.5 h-3.5 shrink-0" />
              <span className="truncate">{tab.label}</span>
            </button>
          );
        })}
      </div>

      {/* Scrollable Editor Body */}
      <div className="flex-1 overflow-y-auto p-4 space-y-5" style={{ overscrollBehavior: 'contain' }}>
        {/* =======================================================
            TAB 1: PANTALLA DE INICIO, VIDEOS Y SLIDER
           ======================================================= */}
        {activeTab === 'media' && (
          <>
            {/* Media Mode Selector */}
            <section className="space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-erp-text">Modo de pantalla de inicio</span>
                <button
                  type="button"
                  onClick={() => onJumpToStep('attract')}
                  className="text-[11px] font-semibold text-brand-600 dark:text-brand-400 hover:underline"
                >
                  Ver inicio
                </button>
              </div>
              <div className="grid grid-cols-3 gap-2">
                {(
                  [
                    { id: 'slider', label: 'Slider', desc: 'Fotos y videos', icon: Images },
                    { id: 'video', label: 'Video', desc: 'Bucle continuo', icon: Film },
                    { id: 'catalog', label: 'Catálogo', desc: 'Automático', icon: LayoutGrid },
                  ] as {
                    id: KioskMediaMode;
                    label: string;
                    desc: string;
                    icon: React.ComponentType<{ className?: string }>;
                  }[]
                ).map((m) => {
                  const Icon = m.icon;
                  const active = config.mediaMode === m.id;
                  return (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() => {
                        update({ mediaMode: m.id });
                        onJumpToStep('attract');
                      }}
                      className={`p-2.5 rounded-xl border text-left transition-all ${
                        active
                          ? 'bg-brand-500/10 border-brand-500 text-erp-text'
                          : 'bg-erp-subcard border-erp-border text-erp-muted hover:text-erp-text'
                      }`}
                    >
                      <Icon
                        className={`w-4 h-4 mb-1.5 ${
                          active ? 'text-brand-600 dark:text-brand-400' : 'text-erp-muted'
                        }`}
                      />
                      <span className="text-xs font-semibold block leading-tight text-erp-text">
                        {m.label}
                      </span>
                      <span className="text-[10px] text-erp-muted block mt-0.5">{m.desc}</span>
                    </button>
                  );
                })}
              </div>
            </section>

            {/* Slides / Videos Manager */}
            {config.mediaMode !== 'catalog' && (
              <section className="space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <span className="text-xs font-semibold text-erp-text block">
                      {config.mediaMode === 'video' ? 'Playlist de videos' : 'Diapositivas del slider'}
                    </span>
                    <span className="text-[11px] text-erp-muted">
                      {config.slides.filter((s) => s.enabled).length} activos de {config.slides.length}
                    </span>
                  </div>
                  <div className="flex items-center gap-1.5">
                    {config.mediaMode === 'slider' && (
                      <button
                        type="button"
                        onClick={() => addSlide('image')}
                        className="saas-btn-secondary px-2.5 py-1.5 text-xs flex items-center gap-1 whitespace-nowrap"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        <span>Imagen</span>
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => addSlide('video')}
                      className="saas-btn-primary px-2.5 py-1.5 text-xs flex items-center gap-1 whitespace-nowrap"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>Video</span>
                    </button>
                  </div>
                </div>

                {/* Quick Culinary Video Presets */}
                <div className="p-2.5 rounded-xl bg-erp-subcard border border-erp-border space-y-1.5">
                  <span className="text-[11px] font-semibold text-erp-muted flex items-center gap-1">
                    <Sparkles className="w-3 h-3 text-brand-500" />
                    Videos listos para agregar en 1 clic
                  </span>
                  <div className="flex flex-wrap gap-1.5">
                    {KIOSK_PRESET_VIDEOS.map((pv) => (
                      <button
                        key={pv.url}
                        type="button"
                        onClick={() =>
                          addSlide('video', {
                            url: pv.url,
                            posterUrl: pv.posterUrl,
                            title: pv.label,
                          })
                        }
                        className="px-2 py-1 rounded-lg bg-erp-card border border-erp-border hover:border-brand-500 text-[11px] font-medium text-erp-text flex items-center gap-1 transition-colors"
                      >
                        <Play className="w-3 h-3 text-brand-500" />
                        <span>{pv.label}</span>
                      </button>
                    ))}
                  </div>
                </div>

                {/* Slide List */}
                <div className="space-y-2">
                  {config.slides.length === 0 && (
                    <div className="p-4 rounded-xl border border-dashed border-erp-border text-center text-xs text-erp-muted">
                      Agrega al menos una imagen o video para mostrar en la pantalla de inicio.
                    </div>
                  )}

                  {config.slides.map((slide, idx) => {
                    const isExpanded = expandedSlideId === slide.id;
                    return (
                      <div
                        key={slide.id}
                        className={`rounded-xl border transition-colors overflow-hidden ${
                          slide.enabled
                            ? 'bg-erp-card border-erp-border'
                            : 'bg-erp-subcard/50 border-erp-border opacity-65'
                        }`}
                      >
                        {/* Slide Header Row */}
                        <div className="p-2.5 flex items-center gap-2.5">
                          <button
                            type="button"
                            onClick={() =>
                              setExpandedSlideId(isExpanded ? null : slide.id)
                            }
                            className="w-11 h-11 rounded-lg overflow-hidden bg-erp-subcard border border-erp-border shrink-0 relative flex items-center justify-center"
                          >
                            {slide.type === 'video' ? (
                              slide.posterUrl ? (
                                <>
                                  <img
                                    src={slide.posterUrl}
                                    alt={slide.title || 'Video'}
                                    className="w-full h-full object-cover"
                                  />
                                  <span className="absolute inset-0 bg-black/45 flex items-center justify-center">
                                    <Play className="w-4 h-4 text-white fill-white" />
                                  </span>
                                </>
                              ) : (
                                <Film className="w-4 h-4 text-brand-500" />
                              )
                            ) : (
                              <img
                                src={slide.url}
                                alt={slide.title || 'Slide'}
                                className="w-full h-full object-cover"
                              />
                            )}
                          </button>

                          <button
                            type="button"
                            onClick={() => setExpandedSlideId(isExpanded ? null : slide.id)}
                            className="flex-1 min-w-0 text-left"
                          >
                            <div className="flex items-center gap-1.5">
                              <span className="text-xs font-semibold text-erp-text truncate">
                                {slide.title || `Slide #${idx + 1}`}
                              </span>
                              <StatusBadge
                                label={slide.type === 'video' ? 'Video' : 'Imagen'}
                                tone={slide.type === 'video' ? 'brand' : 'info'}
                              />
                            </div>
                            <span className="text-[11px] text-erp-muted truncate block mt-0.5">
                              {slide.badge || slide.subtitle || 'Toca para editar contenido'}
                            </span>
                          </button>

                          <div className="flex items-center gap-0.5 shrink-0">
                            <button
                              type="button"
                              onClick={() => moveSlide(slide.id, -1)}
                              disabled={idx === 0}
                              title="Subir"
                              className="p-1.5 rounded-lg text-erp-muted hover:text-erp-text hover:bg-erp-subcard disabled:opacity-30"
                            >
                              <ChevronUp className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => moveSlide(slide.id, 1)}
                              disabled={idx === config.slides.length - 1}
                              title="Bajar"
                              className="p-1.5 rounded-lg text-erp-muted hover:text-erp-text hover:bg-erp-subcard disabled:opacity-30"
                            >
                              <ChevronDown className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => updateSlide(slide.id, { enabled: !slide.enabled })}
                              title={slide.enabled ? 'Ocultar' : 'Mostrar'}
                              className="p-1.5 rounded-lg text-erp-muted hover:text-erp-text hover:bg-erp-subcard"
                            >
                              {slide.enabled ? (
                                <Eye className="w-3.5 h-3.5" />
                              ) : (
                                <EyeOff className="w-3.5 h-3.5" />
                              )}
                            </button>
                            <button
                              type="button"
                              onClick={() => removeSlide(slide.id)}
                              title="Eliminar"
                              className="p-1.5 rounded-lg text-erp-muted hover:text-rose-500 hover:bg-rose-500/10"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>

                        {/* Expanded Slide Editor */}
                        {isExpanded && (
                          <div className="p-3 pt-2 border-t border-erp-border bg-erp-subcard/40 space-y-3">
                            {/* Type toggle */}
                            <div className="flex items-center justify-between gap-2">
                              <div className="flex items-center gap-1 p-0.5 rounded-lg bg-erp-card border border-erp-border">
                                <button
                                  type="button"
                                  onClick={() => updateSlide(slide.id, { type: 'image' })}
                                  className={`px-2.5 py-1 rounded-md text-[11px] font-semibold flex items-center gap-1 ${
                                    slide.type === 'image'
                                      ? 'bg-brand-500 text-brand-foreground'
                                      : 'text-erp-muted'
                                  }`}
                                >
                                  <ImageIcon className="w-3 h-3" />
                                  <span>Imagen</span>
                                </button>
                                <button
                                  type="button"
                                  onClick={() => updateSlide(slide.id, { type: 'video' })}
                                  className={`px-2.5 py-1 rounded-md text-[11px] font-semibold flex items-center gap-1 ${
                                    slide.type === 'video'
                                      ? 'bg-brand-500 text-brand-foreground'
                                      : 'text-erp-muted'
                                  }`}
                                >
                                  <Film className="w-3 h-3" />
                                  <span>Video</span>
                                </button>
                              </div>
                              <button
                                type="button"
                                onClick={() => duplicateSlide(slide)}
                                className="text-[11px] font-semibold text-erp-muted hover:text-erp-text flex items-center gap-1"
                              >
                                <Copy className="w-3 h-3" />
                                <span>Duplicar</span>
                              </button>
                            </div>

                            {/* Media URL + Gallery / Upload */}
                            <div className="space-y-1.5">
                              <label className="text-[11px] font-semibold text-erp-muted block">
                                {slide.type === 'video'
                                  ? 'URL del video (MP4 / WebM)'
                                  : 'URL de la imagen'}
                              </label>
                              <div className="flex items-center gap-1.5">
                                <input
                                  type="text"
                                  value={slide.url}
                                  onChange={(e) => updateSlide(slide.id, { url: e.target.value })}
                                  placeholder={
                                    slide.type === 'video'
                                      ? 'https://.../promo.mp4'
                                      : 'https://.../banner.jpg'
                                  }
                                  className="saas-input flex-1 text-xs py-1.5"
                                />
                                {slide.type === 'image' ? (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setGalleryTarget({ slideId: slide.id, field: 'url' })
                                    }
                                    className="saas-btn-secondary px-2.5 py-1.5 text-xs flex items-center gap-1 whitespace-nowrap shrink-0"
                                  >
                                    <FolderOpen className="w-3.5 h-3.5" />
                                    <span>Galería</span>
                                  </button>
                                ) : (
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setUploadingSlideId(slide.id);
                                      videoFileInputRef.current?.click();
                                    }}
                                    className="saas-btn-secondary px-2.5 py-1.5 text-xs flex items-center gap-1 whitespace-nowrap shrink-0"
                                  >
                                    <Upload className="w-3.5 h-3.5" />
                                    <span>Archivo</span>
                                  </button>
                                )}
                              </div>
                            </div>

                            {/* Optional Poster for Video */}
                            {slide.type === 'video' && (
                              <div className="space-y-1.5">
                                <label className="text-[11px] font-semibold text-erp-muted block">
                                  Imagen de portada (poster mientras carga)
                                </label>
                                <div className="flex items-center gap-1.5">
                                  <input
                                    type="text"
                                    value={slide.posterUrl || ''}
                                    onChange={(e) =>
                                      updateSlide(slide.id, { posterUrl: e.target.value })
                                    }
                                    placeholder="URL de imagen de respaldo"
                                    className="saas-input flex-1 text-xs py-1.5"
                                  />
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setGalleryTarget({ slideId: slide.id, field: 'posterUrl' })
                                    }
                                    className="saas-btn-secondary px-2.5 py-1.5 text-xs flex items-center gap-1 whitespace-nowrap shrink-0"
                                  >
                                    <FolderOpen className="w-3.5 h-3.5" />
                                    <span>Galería</span>
                                  </button>
                                </div>
                              </div>
                            )}

                            {/* Optional Overlay Copy */}
                            <div className="grid grid-cols-2 gap-2">
                              <div className="space-y-1">
                                <label className="text-[11px] font-semibold text-erp-muted block">
                                  Etiqueta promo
                                </label>
                                <input
                                  type="text"
                                  value={slide.badge || ''}
                                  onChange={(e) => updateSlide(slide.id, { badge: e.target.value })}
                                  placeholder="Ej. PROMO 2x1"
                                  className="saas-input w-full text-xs py-1.5"
                                />
                              </div>
                              <div className="space-y-1">
                                <label className="text-[11px] font-semibold text-erp-muted block">
                                  Título sobre imagen
                                </label>
                                <input
                                  type="text"
                                  value={slide.title || ''}
                                  onChange={(e) => updateSlide(slide.id, { title: e.target.value })}
                                  placeholder="Opcional"
                                  className="saas-input w-full text-xs py-1.5"
                                />
                              </div>
                            </div>
                            <div className="space-y-1">
                              <label className="text-[11px] font-semibold text-erp-muted block">
                                Subtítulo promocional
                              </label>
                              <input
                                type="text"
                                value={slide.subtitle || ''}
                                onChange={(e) =>
                                  updateSlide(slide.id, { subtitle: e.target.value })
                                }
                                placeholder="Texto breve de apoyo (opcional)"
                                className="saas-input w-full text-xs py-1.5"
                              />
                            </div>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>

                {/* Slider Playback Controls */}
                <div className="p-3 rounded-xl bg-erp-subcard border border-erp-border space-y-3">
                  <span className="text-xs font-semibold text-erp-text block">
                    Reproducción y contraste
                  </span>

                  <div className="space-y-1">
                    <div className="flex items-center justify-between text-[11px]">
                      <span className="text-erp-muted font-medium">Intervalo entre slides</span>
                      <span className="font-semibold text-erp-text tabular-nums">
                        {config.sliderIntervalSec} seg
                      </span>
                    </div>
                    <input
                      type="range"
                      min={3}
                      max={15}
                      value={config.sliderIntervalSec}
                      onChange={(e) => update({ sliderIntervalSec: Number(e.target.value) })}
                      className="w-full accent-brand-500"
                    />
                  </div>

                  <div className="space-y-1">
                    <div className="flex items-center justify-between text-[11px]">
                      <span className="text-erp-muted font-medium">Oscurecimiento del fondo</span>
                      <span className="font-semibold text-erp-text tabular-nums">
                        {config.overlayOpacity}%
                      </span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={85}
                      step={5}
                      value={config.overlayOpacity}
                      onChange={(e) => update({ overlayOpacity: Number(e.target.value) })}
                      className="w-full accent-brand-500"
                    />
                  </div>

                  <div className="grid grid-cols-2 gap-2">
                    <label className="flex items-center gap-2 text-xs text-erp-text cursor-pointer">
                      <input
                        type="checkbox"
                        checked={config.showSliderIndicators}
                        onChange={(e) => update({ showSliderIndicators: e.target.checked })}
                        className="rounded accent-brand-500"
                      />
                      <span>Indicadores</span>
                    </label>
                    <label className="flex items-center gap-2 text-xs text-erp-text cursor-pointer">
                      <input
                        type="checkbox"
                        checked={config.showSliderArrows}
                        onChange={(e) => update({ showSliderArrows: e.target.checked })}
                        className="rounded accent-brand-500"
                      />
                      <span>Flechas táctiles</span>
                    </label>
                  </div>
                </div>
              </section>
            )}

            {/* Welcome Texts & Dining Mode Buttons */}
            <section className="space-y-3 pt-2 border-t border-erp-border">
              <span className="text-xs font-semibold text-erp-text block">
                Textos y botones de inicio
              </span>

              <div className="grid grid-cols-1 gap-2.5">
                <div className="space-y-1">
                  <label className="text-[11px] font-semibold text-erp-muted block">
                    Etiqueta superior
                  </label>
                  <input
                    type="text"
                    value={config.eyebrowText}
                    onChange={(e) => update({ eyebrowText: e.target.value })}
                    className="saas-input w-full text-xs py-1.5"
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-[11px] font-semibold text-erp-muted block">
                    Llamado a la acción inferior
                  </label>
                  <input
                    type="text"
                    value={config.promptText}
                    onChange={(e) => update({ promptText: e.target.value })}
                    className="saas-input w-full text-xs py-1.5"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 gap-2">
                <div className="p-2.5 rounded-xl bg-erp-subcard border border-erp-border space-y-2">
                  <label className="flex items-center justify-between text-xs font-semibold text-erp-text cursor-pointer">
                    <span>Botón "Comer Aquí"</span>
                    <input
                      type="checkbox"
                      checked={config.enableSalonMode}
                      onChange={(e) => {
                        if (!e.target.checked && !config.enableTakeawayMode) return;
                        update({ enableSalonMode: e.target.checked });
                      }}
                      className="rounded accent-brand-500"
                    />
                  </label>
                  {config.enableSalonMode && (
                    <div className="grid grid-cols-2 gap-2">
                      <input
                        type="text"
                        value={config.salonLabel}
                        onChange={(e) => update({ salonLabel: e.target.value })}
                        placeholder="Título"
                        className="saas-input text-xs py-1"
                      />
                      <input
                        type="text"
                        value={config.salonSubtitle}
                        onChange={(e) => update({ salonSubtitle: e.target.value })}
                        placeholder="Subtítulo"
                        className="saas-input text-xs py-1"
                      />
                    </div>
                  )}
                </div>

                <div className="p-2.5 rounded-xl bg-erp-subcard border border-erp-border space-y-2">
                  <label className="flex items-center justify-between text-xs font-semibold text-erp-text cursor-pointer">
                    <span>Botón "Para Llevar"</span>
                    <input
                      type="checkbox"
                      checked={config.enableTakeawayMode}
                      onChange={(e) => {
                        if (!e.target.checked && !config.enableSalonMode) return;
                        update({ enableTakeawayMode: e.target.checked });
                      }}
                      className="rounded accent-brand-500"
                    />
                  </label>
                  {config.enableTakeawayMode && (
                    <div className="grid grid-cols-2 gap-2">
                      <input
                        type="text"
                        value={config.takeawayLabel}
                        onChange={(e) => update({ takeawayLabel: e.target.value })}
                        placeholder="Título"
                        className="saas-input text-xs py-1"
                      />
                      <input
                        type="text"
                        value={config.takeawaySubtitle}
                        onChange={(e) => update({ takeawaySubtitle: e.target.value })}
                        placeholder="Subtítulo"
                        className="saas-input text-xs py-1"
                      />
                    </div>
                  )}
                </div>
              </div>
            </section>
          </>
        )}

        {/* =======================================================
            TAB 2: ESTILO DEL SISTEMA Y MODALES
           ======================================================= */}
        {activeTab === 'style' && (
          <>
            {/* Theme Mode */}
            <section className="space-y-2">
              <span className="text-xs font-semibold text-erp-text block">
                Tema visual del kiosco
              </span>
              <div className="grid grid-cols-3 gap-2">
                {(
                  [
                    { id: 'system', label: 'Del sistema' },
                    { id: 'light', label: 'Claro' },
                    { id: 'dark', label: 'Oscuro OLED' },
                  ] as const
                ).map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => update({ themeMode: opt.id })}
                    className={`py-2 px-2.5 rounded-xl border text-xs font-semibold transition-colors ${
                      config.themeMode === opt.id
                        ? 'bg-brand-500/10 border-brand-500 text-brand-600 dark:text-brand-400'
                        : 'bg-erp-subcard border-erp-border text-erp-muted hover:text-erp-text'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </section>

            {/* Brand Accent Color */}
            <section className="space-y-2.5 pt-2 border-t border-erp-border">
              <label className="flex items-center justify-between text-xs font-semibold text-erp-text cursor-pointer">
                <span>Usar color principal del sistema</span>
                <input
                  type="checkbox"
                  checked={config.useSystemBrandColor}
                  onChange={(e) => update({ useSystemBrandColor: e.target.checked })}
                  className="rounded accent-brand-500"
                />
              </label>

              {!config.useSystemBrandColor ? (
                <div className="p-3 rounded-xl bg-erp-subcard border border-erp-border space-y-2.5">
                  <div className="flex items-center gap-2 flex-wrap">
                    {ACCENT_SWATCHES.map((hex) => (
                      <button
                        key={hex}
                        type="button"
                        onClick={() => update({ customAccentColor: hex })}
                        style={{ backgroundColor: hex }}
                        aria-label={`Color ${hex}`}
                        className={`w-7 h-7 rounded-full border-2 transition-transform ${
                          config.customAccentColor.toLowerCase() === hex.toLowerCase()
                            ? 'scale-110 border-erp-text'
                            : 'border-transparent'
                        }`}
                      />
                    ))}
                    <input
                      type="color"
                      value={config.customAccentColor}
                      onChange={(e) => update({ customAccentColor: e.target.value })}
                      className="w-7 h-7 rounded-full cursor-pointer border border-erp-border bg-transparent"
                    />
                  </div>
                </div>
              ) : (
                <div className="flex items-center gap-2 text-[11px] text-erp-muted">
                  <span
                    className="w-4 h-4 rounded-full border border-erp-border shrink-0"
                    style={{ backgroundColor: systemPrimaryColor }}
                  />
                  <span>Sincronizado automáticamente con la marca del ERP ({systemPrimaryColor})</span>
                </div>
              )}
            </section>

            {/* Modal Style */}
            <section className="space-y-2.5 pt-2 border-t border-erp-border">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-erp-text flex items-center gap-1.5">
                  <Layers className="w-3.5 h-3.5 text-brand-500" />
                  Estilo de modales del kiosco
                </span>
                <button
                  type="button"
                  onClick={onPreviewModal}
                  className="text-[11px] font-semibold text-brand-600 dark:text-brand-400 hover:underline whitespace-nowrap"
                >
                  Probar modal
                </button>
              </div>
              <div className="grid grid-cols-2 gap-2">
                {(
                  [
                    { id: 'system', label: `Del sistema (${systemModalStyle})` },
                    { id: 'halo', label: 'Halo moderno' },
                    { id: 'frost', label: 'Cristal (Frost)' },
                    { id: 'executive', label: 'Ejecutivo' },
                    { id: 'minimalist', label: 'Minimalista' },
                  ] as { id: 'system' | ModalStyle; label: string }[]
                ).map((ms) => (
                  <button
                    key={ms.id}
                    type="button"
                    onClick={() => update({ modalStyleOverride: ms.id })}
                    className={`py-2 px-2.5 rounded-xl border text-xs font-semibold text-left transition-colors ${
                      config.modalStyleOverride === ms.id
                        ? 'bg-brand-500/10 border-brand-500 text-brand-600 dark:text-brand-400'
                        : 'bg-erp-subcard border-erp-border text-erp-muted hover:text-erp-text'
                    }`}
                  >
                    {ms.label}
                  </button>
                ))}
              </div>
            </section>

            {/* Layout Density & Columns */}
            <section className="space-y-3 pt-2 border-t border-erp-border">
              <span className="text-xs font-semibold text-erp-text block">
                Distribución del catálogo
              </span>
              <div className="grid grid-cols-2 gap-2">
                <div className="space-y-1">
                  <span className="text-[11px] text-erp-muted font-medium block">
                    Columnas en Tótem 9:16
                  </span>
                  <div className="grid grid-cols-2 gap-1.5">
                    {([1, 2] as const).map((cols) => (
                      <button
                        key={cols}
                        type="button"
                        onClick={() => {
                          update({ totemColumns: cols });
                          onJumpToStep('catalog');
                        }}
                        className={`py-1.5 rounded-lg border text-xs font-semibold ${
                          config.totemColumns === cols
                            ? 'bg-brand-500 text-brand-foreground border-brand-500'
                            : 'bg-erp-subcard border-erp-border text-erp-muted'
                        }`}
                      >
                        {cols} col
                      </button>
                    ))}
                  </div>
                </div>

                <div className="space-y-1">
                  <span className="text-[11px] text-erp-muted font-medium block">
                    Estilo de bordes
                  </span>
                  <div className="grid grid-cols-3 gap-1">
                    {(
                      [
                        { id: 'sharp', label: 'Recto' },
                        { id: 'balanced', label: 'Suave' },
                        { id: 'pill', label: 'Curvo' },
                      ] as const
                    ).map((r) => (
                      <button
                        key={r.id}
                        type="button"
                        onClick={() => update({ roundedStyle: r.id })}
                        className={`py-1.5 rounded-lg border text-[11px] font-semibold ${
                          config.roundedStyle === r.id
                            ? 'bg-brand-500 text-brand-foreground border-brand-500'
                            : 'bg-erp-subcard border-erp-border text-erp-muted'
                        }`}
                      >
                        {r.label}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            </section>
          </>
        )}

        {/* =======================================================
            TAB 3: CATÁLOGO, CHECKOUT Y UX
           ======================================================= */}
        {activeTab === 'ux' && (
          <>
            <section className="space-y-2.5">
              <div className="space-y-1">
                <label className="text-xs font-semibold text-erp-text block">
                  Título en pantalla de catálogo
                </label>
                <input
                  type="text"
                  value={config.catalogTitle}
                  onChange={(e) => {
                    update({ catalogTitle: e.target.value });
                    onJumpToStep('catalog');
                  }}
                  className="saas-input w-full text-xs py-2"
                />
              </div>

              <div className="space-y-2 pt-1">
                {(
                  [
                    { key: 'showSearchBar', label: 'Mostrar buscador táctil en catálogo' },
                    { key: 'showProductDescriptions', label: 'Mostrar descripción en tarjetas' },
                    { key: 'showProductBadges', label: 'Mostrar etiquetas destacadas' },
                    { key: 'showUpsellInCheckout', label: 'Sugerir acompañamientos en pago (Upsell)' },
                    { key: 'allowInvoiceSelection', label: 'Permitir elegir Boleta DNI / Factura RUC' },
                    { key: 'enableOrderBot', label: 'Mostrar asistente virtual flotante' },
                  ] as { key: keyof KioskBuilderConfig; label: string }[]
                ).map((item) => (
                  <label
                    key={item.key}
                    className="p-2.5 rounded-xl bg-erp-subcard border border-erp-border flex items-center justify-between gap-2 text-xs font-medium text-erp-text cursor-pointer"
                  >
                    <span>{item.label}</span>
                    <input
                      type="checkbox"
                      checked={Boolean(config[item.key])}
                      onChange={(e) => update({ [item.key]: e.target.checked })}
                      className="rounded accent-brand-500"
                    />
                  </label>
                ))}
              </div>
            </section>

            {/* Timers */}
            <section className="space-y-3 pt-2 border-t border-erp-border">
              <span className="text-xs font-semibold text-erp-text block">
                Temporizadores del tótem
              </span>

              <div className="space-y-1">
                <div className="flex items-center justify-between text-[11px]">
                  <span className="text-erp-muted font-medium">Reinicio por inactividad</span>
                  <span className="font-semibold text-erp-text tabular-nums">
                    {config.inactivityLimitSec}s
                  </span>
                </div>
                <input
                  type="range"
                  min={30}
                  max={300}
                  step={15}
                  value={config.inactivityLimitSec}
                  onChange={(e) => update({ inactivityLimitSec: Number(e.target.value) })}
                  className="w-full accent-brand-500"
                />
              </div>

              <div className="space-y-1">
                <div className="flex items-center justify-between text-[11px]">
                  <span className="text-erp-muted font-medium">Duración de pantalla de turno</span>
                  <span className="font-semibold text-erp-text tabular-nums">
                    {config.ticketResetSec}s
                  </span>
                </div>
                <input
                  type="range"
                  min={5}
                  max={60}
                  step={5}
                  value={config.ticketResetSec}
                  onChange={(e) => update({ ticketResetSec: Number(e.target.value) })}
                  className="w-full accent-brand-500"
                />
              </div>
            </section>
          </>
        )}
      </div>

      {/* Footer Actions */}
      <div className="p-3 border-t border-erp-border bg-erp-subcard/60 flex items-center justify-between gap-2 shrink-0">
        <span className="text-[11px] text-erp-muted">Cambios guardados en vivo</span>
        <button
          type="button"
          onClick={onResetDefaults}
          className="saas-btn-secondary px-2.5 py-1.5 text-xs flex items-center gap-1.5 whitespace-nowrap shrink-0"
        >
          <RotateCcw className="w-3.5 h-3.5" />
          <span>Restablecer</span>
        </button>
      </div>

      {/* Media Gallery Modal for picking slide images or video posters */}
      <MediaGalleryModal
        isOpen={Boolean(galleryTarget)}
        onClose={() => setGalleryTarget(null)}
        title="Seleccionar imagen para el Kiosco"
        subtitle="Elige una imagen optimizada de tu galería o sube una nueva."
        onSelect={(imageUrl) => {
          if (!galleryTarget) return;
          if (galleryTarget.field === 'url') {
            updateSlide(galleryTarget.slideId, { type: 'image', url: imageUrl });
          } else {
            updateSlide(galleryTarget.slideId, { posterUrl: imageUrl });
          }
          setGalleryTarget(null);
          onJumpToStep('attract');
        }}
      />
    </aside>
  );
};
