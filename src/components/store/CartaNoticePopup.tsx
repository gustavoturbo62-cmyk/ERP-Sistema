import React from 'react';
import { Bell, ExternalLink, Megaphone, Sparkles, X } from 'lucide-react';
import { CartaNoticePopupConfig } from '../../types/settings';

interface CartaNoticePopupProps {
  config: CartaNoticePopupConfig;
  primaryColor: string;
  onClose: () => void;
  /** Cuando true, se renderiza contenido dentro del marco de vista previa del constructor */
  isPreview?: boolean;
}

export const CartaNoticePopup: React.FC<CartaNoticePopupProps> = ({
  config,
  primaryColor,
  onClose,
  isPreview = false,
}) => {
  const showImage =
    (config.contentType === 'image' || config.contentType === 'both') &&
    Boolean(config.imageUrl?.trim());
  const showText = config.contentType === 'text' || config.contentType === 'both';
  const hasCtaUrl = Boolean(config.ctaUrl?.trim());
  const ctaLabel = config.ctaLabel?.trim() || 'Entendido';
  const style = config.style || 'modern';

  const handleCtaClick = () => {
    if (hasCtaUrl && !isPreview) {
      const url = config.ctaUrl!.trim();
      if (/^https?:\/\//i.test(url) || url.startsWith('/')) {
        window.open(url, url.startsWith('/') ? '_self' : '_blank', 'noopener,noreferrer');
      }
    }
    onClose();
  };

  const overlayClass = isPreview
    ? `absolute inset-0 z-20 flex p-3 ${
        style === 'banner-bottom' ? 'items-end justify-center' : 'items-center justify-center'
      } ${
        style === 'glass'
          ? 'bg-zinc-950/35 backdrop-blur-[3px]'
          : 'bg-black/45 backdrop-blur-[1px]'
      }`
    : `fixed inset-0 z-[130] flex p-4 ${
        style === 'banner-bottom'
          ? 'items-end justify-center pb-[max(1rem,env(safe-area-inset-bottom,0px))]'
          : 'items-center justify-center'
      } ${
        style === 'glass'
          ? 'bg-zinc-950/45 backdrop-blur-md'
          : 'bg-black/55 backdrop-blur-[2px]'
      } animate-in fade-in duration-200`;

  const cardWidthClass = isPreview ? 'w-full max-w-[290px]' : 'w-full max-w-md';

  const closeBtnBase =
    'w-8 h-8 flex items-center justify-center transition-colors shrink-0 cursor-pointer';

  const renderCta = (className: string, inlineStyle?: React.CSSProperties) => (
    <button
      type="button"
      onClick={handleCtaClick}
      className={`${className} whitespace-nowrap shrink-0 inline-flex items-center justify-center gap-1.5 cursor-pointer`}
      style={inlineStyle}
    >
      <span>{ctaLabel}</span>
      {hasCtaUrl && <ExternalLink className="w-3.5 h-3.5" />}
    </button>
  );

  // Image-only clean wrapper shared adjustments
  const imageBoxClass = isPreview
    ? 'w-full max-h-[170px] object-cover block'
    : 'w-full max-h-[60vh] object-cover block';

  return (
    <div className={overlayClass} onClick={onClose} role="dialog" aria-modal="true" aria-label={config.title || 'Aviso'}>
      {/* 1. MODERNO M3 */}
      {style === 'modern' && (
        <div
          className={`${cardWidthClass} rounded-[28px] bg-white dark:bg-zinc-900 border border-zinc-200/80 dark:border-zinc-800 shadow-2xl overflow-hidden animate-in zoom-in-95 duration-200`}
          onClick={(e) => e.stopPropagation()}
        >
          <div className="relative">
            {showImage && (
              <img src={config.imageUrl} alt={config.title || 'Aviso'} className={imageBoxClass} />
            )}
            <button
              type="button"
              onClick={onClose}
              aria-label="Cerrar aviso"
              className={`${closeBtnBase} rounded-full absolute top-3 right-3 bg-white/90 dark:bg-zinc-900/90 text-zinc-700 dark:text-zinc-200 shadow-sm hover:bg-white`}
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className={isPreview ? 'p-4 space-y-2.5' : 'p-6 space-y-4'}>
            {showText && (
              <div className="space-y-2">
                {!showImage && (
                  <div
                    className="w-11 h-11 rounded-2xl flex items-center justify-center text-white shadow-sm"
                    style={{ backgroundColor: primaryColor }}
                  >
                    <Bell className="w-5 h-5" />
                  </div>
                )}
                {config.title?.trim() && (
                  <h3 className={`${isPreview ? 'text-sm' : 'text-lg'} font-black text-zinc-950 dark:text-white leading-snug pr-6`}>
                    {config.title}
                  </h3>
                )}
                {config.message?.trim() && (
                  <p className={`${isPreview ? 'text-[11px]' : 'text-sm'} text-zinc-600 dark:text-zinc-300 leading-relaxed whitespace-pre-line`}>
                    {config.message}
                  </p>
                )}
              </div>
            )}

            <div className="flex justify-end pt-1">
              {renderCta(
                `w-full ${isPreview ? 'h-9 text-xs' : 'h-11 text-sm'} rounded-full font-bold text-white shadow-sm hover:opacity-95 transition-opacity`,
                { backgroundColor: primaryColor }
              )}
            </div>
          </div>
        </div>
      )}

      {/* 2. EDITORIAL BOUTIQUE */}
      {style === 'editorial' && (
        <div
          className={`${cardWidthClass} rounded-lg bg-[#FAFAF8] dark:bg-[#141416] border border-zinc-900/15 dark:border-zinc-700 shadow-2xl overflow-hidden animate-in zoom-in-95 duration-200`}
          onClick={(e) => e.stopPropagation()}
        >
          <div className="h-1.5 w-full" style={{ backgroundColor: primaryColor }} />
          <div className="relative">
            {showImage && (
              <img src={config.imageUrl} alt={config.title || 'Aviso'} className={imageBoxClass} />
            )}
            <button
              type="button"
              onClick={onClose}
              aria-label="Cerrar aviso"
              className={`${closeBtnBase} rounded-md absolute top-2.5 right-2.5 bg-zinc-950/85 text-white hover:bg-zinc-950`}
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className={isPreview ? 'p-4 space-y-2.5' : 'p-6 space-y-4'}>
            {showText && (
              <div className="space-y-2">
                <span className="inline-block text-[10px] font-bold uppercase tracking-[0.18em] text-zinc-500 dark:text-zinc-400">
                  Comunicado
                </span>
                {config.title?.trim() && (
                  <h3 className={`${isPreview ? 'text-sm' : 'text-xl'} font-extrabold tracking-tight text-zinc-950 dark:text-white leading-tight`}>
                    {config.title}
                  </h3>
                )}
                {config.message?.trim() && (
                  <p className={`${isPreview ? 'text-[11px]' : 'text-sm'} text-zinc-600 dark:text-zinc-300 leading-relaxed whitespace-pre-line border-l-2 border-zinc-300 dark:border-zinc-700 pl-3`}>
                    {config.message}
                  </p>
                )}
              </div>
            )}

            <div className="pt-2 border-t border-zinc-200 dark:border-zinc-800 flex items-center justify-end gap-2">
              {renderCta(
                `${isPreview ? 'h-9 px-4 text-xs' : 'h-10 px-6 text-xs'} rounded-md font-bold uppercase tracking-wider bg-zinc-950 dark:bg-white text-white dark:text-zinc-950 hover:opacity-90 transition-opacity`
              )}
            </div>
          </div>
        </div>
      )}

      {/* 3. IMPACTO MARCA (VIBRANT) */}
      {style === 'vibrant' && (
        <div
          className={`${cardWidthClass} rounded-3xl bg-white dark:bg-zinc-900 shadow-2xl overflow-hidden animate-in zoom-in-95 duration-200`}
          onClick={(e) => e.stopPropagation()}
        >
          <div
            className={`${isPreview ? 'px-3.5 py-2.5' : 'px-5 py-3.5'} text-white flex items-center justify-between gap-2`}
            style={{ backgroundColor: primaryColor }}
          >
            <div className="flex items-center gap-2 min-w-0">
              <span className="w-7 h-7 rounded-xl bg-white/20 flex items-center justify-center shrink-0">
                <Megaphone className="w-4 h-4" />
              </span>
              <span className={`${isPreview ? 'text-xs' : 'text-sm'} font-black tracking-tight truncate`}>
                {config.title?.trim() || 'Aviso Destacado'}
              </span>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Cerrar aviso"
              className={`${closeBtnBase} rounded-full bg-white/20 hover:bg-white/30 text-white`}
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {showImage && (
            <div className="p-2.5 pb-0">
              <img
                src={config.imageUrl}
                alt={config.title || 'Aviso'}
                className={`${imageBoxClass} rounded-2xl`}
              />
            </div>
          )}

          <div className={isPreview ? 'p-4 space-y-3' : 'p-5 space-y-4'}>
            {showText && config.message?.trim() && (
              <p className={`${isPreview ? 'text-[11px]' : 'text-sm'} font-medium text-zinc-700 dark:text-zinc-200 leading-relaxed text-center whitespace-pre-line`}>
                {config.message}
              </p>
            )}
            {renderCta(
              `w-full ${isPreview ? 'h-9 text-xs' : 'h-11 text-sm'} rounded-2xl font-black text-white shadow-md hover:opacity-95 transition-opacity`,
              { backgroundColor: primaryColor }
            )}
          </div>
        </div>
      )}

      {/* 4. CRISTAL TRANSLÚCIDO (GLASS) */}
      {style === 'glass' && (
        <div
          className={`${cardWidthClass} rounded-[26px] bg-white/75 dark:bg-zinc-900/75 backdrop-blur-xl border border-white/60 dark:border-white/15 shadow-[0_24px_60px_rgba(0,0,0,0.28)] overflow-hidden animate-in zoom-in-95 duration-200`}
          onClick={(e) => e.stopPropagation()}
        >
          <div className="relative">
            {showImage && (
              <img src={config.imageUrl} alt={config.title || 'Aviso'} className={imageBoxClass} />
            )}
            <button
              type="button"
              onClick={onClose}
              aria-label="Cerrar aviso"
              className={`${closeBtnBase} rounded-full absolute top-3 right-3 bg-white/70 dark:bg-zinc-900/70 backdrop-blur-md border border-white/50 dark:border-white/15 text-zinc-800 dark:text-zinc-100 hover:bg-white`}
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className={isPreview ? 'p-4 space-y-2.5' : 'p-6 space-y-4'}>
            {showText && (
              <div className="space-y-1.5">
                <span
                  className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-bold text-white"
                  style={{ backgroundColor: primaryColor }}
                >
                  <Sparkles className="w-3 h-3" /> Aviso
                </span>
                {config.title?.trim() && (
                  <h3 className={`${isPreview ? 'text-sm' : 'text-lg'} font-black text-zinc-950 dark:text-white leading-snug`}>
                    {config.title}
                  </h3>
                )}
                {config.message?.trim() && (
                  <p className={`${isPreview ? 'text-[11px]' : 'text-sm'} text-zinc-700 dark:text-zinc-200 leading-relaxed whitespace-pre-line`}>
                    {config.message}
                  </p>
                )}
              </div>
            )}

            <div className="flex items-center gap-2 pt-1">
              {renderCta(
                `flex-1 ${isPreview ? 'h-9 text-xs' : 'h-11 text-sm'} rounded-2xl font-bold text-white shadow-sm hover:opacity-95 transition-opacity`,
                { backgroundColor: primaryColor }
              )}
            </div>
          </div>
        </div>
      )}

      {/* 5. HOJA INFERIOR (BANNER BOTTOM) */}
      {style === 'banner-bottom' && (
        <div
          className={`${isPreview ? 'w-full' : 'w-full max-w-lg'} rounded-3xl bg-white dark:bg-zinc-900 border border-zinc-200/80 dark:border-zinc-800 shadow-2xl overflow-hidden animate-in slide-in-from-bottom-6 duration-200`}
          onClick={(e) => e.stopPropagation()}
        >
          <div className="w-10 h-1 rounded-full bg-zinc-300 dark:bg-zinc-700 mx-auto mt-2.5" />
          <div className={`${isPreview ? 'p-3.5' : 'p-5'} space-y-3`}>
            {config.contentType === 'image' && showImage ? (
              <div className="relative">
                <img
                  src={config.imageUrl}
                  alt={config.title || 'Aviso'}
                  className={`${imageBoxClass} rounded-2xl`}
                />
                <button
                  type="button"
                  onClick={onClose}
                  aria-label="Cerrar aviso"
                  className={`${closeBtnBase} rounded-full absolute top-2.5 right-2.5 bg-white/90 dark:bg-zinc-900/90 text-zinc-700 dark:text-zinc-200 shadow-sm hover:bg-white`}
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            ) : (
              <div className="flex items-start gap-3">
                {showImage && (
                  <img
                    src={config.imageUrl}
                    alt={config.title || 'Aviso'}
                    className={`${
                      isPreview ? 'w-14 h-14' : 'w-20 h-20'
                    } rounded-2xl object-cover border border-zinc-200 dark:border-zinc-800 shrink-0`}
                  />
                )}
                {showText && (
                  <div className="flex-1 min-w-0 space-y-1">
                    {config.title?.trim() && (
                      <h3 className={`${isPreview ? 'text-xs' : 'text-base'} font-black text-zinc-950 dark:text-white leading-snug`}>
                        {config.title}
                      </h3>
                    )}
                    {config.message?.trim() && (
                      <p className={`${isPreview ? 'text-[10px]' : 'text-xs sm:text-sm'} text-zinc-600 dark:text-zinc-300 leading-relaxed whitespace-pre-line`}>
                        {config.message}
                      </p>
                    )}
                  </div>
                )}
                <button
                  type="button"
                  onClick={onClose}
                  aria-label="Cerrar aviso"
                  className={`${closeBtnBase} rounded-full bg-zinc-100 dark:bg-zinc-800 text-zinc-600 dark:text-zinc-300 hover:bg-zinc-200 dark:hover:bg-zinc-700`}
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            )}

            <div className="flex justify-end">
              {renderCta(
                `w-full ${isPreview ? 'h-9 text-xs' : 'h-10 text-xs sm:text-sm'} rounded-full font-bold text-white shadow-sm hover:opacity-95 transition-opacity`,
                { backgroundColor: primaryColor }
              )}
            </div>
          </div>
        </div>
      )}

      {/* 6. MINIMALISTA LIMPIO */}
      {style === 'minimal' && (
        <div
          className={`${cardWidthClass} rounded-2xl bg-white dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 shadow-lg overflow-hidden animate-in fade-in duration-150`}
          onClick={(e) => e.stopPropagation()}
        >
          <div className="relative">
            {showImage && (
              <img src={config.imageUrl} alt={config.title || 'Aviso'} className={imageBoxClass} />
            )}
            <button
              type="button"
              onClick={onClose}
              aria-label="Cerrar aviso"
              className={`${closeBtnBase} rounded-lg absolute top-2.5 right-2.5 bg-white/95 dark:bg-zinc-900/95 text-zinc-500 hover:text-zinc-900 dark:hover:text-white border border-zinc-200 dark:border-zinc-800`}
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className={isPreview ? 'p-4 space-y-2.5' : 'p-6 space-y-4'}>
            {showText && (
              <div className="space-y-1.5 text-center">
                {config.title?.trim() && (
                  <h3 className={`${isPreview ? 'text-sm' : 'text-lg'} font-bold text-zinc-950 dark:text-white`}>
                    {config.title}
                  </h3>
                )}
                {config.message?.trim() && (
                  <p className={`${isPreview ? 'text-[11px]' : 'text-sm'} text-zinc-500 dark:text-zinc-400 leading-relaxed whitespace-pre-line`}>
                    {config.message}
                  </p>
                )}
              </div>
            )}

            <div className="flex justify-center pt-1">
              {renderCta(
                `${isPreview ? 'h-9 px-5 text-xs' : 'h-10 px-6 text-sm'} rounded-xl font-semibold border border-zinc-300 dark:border-zinc-700 text-zinc-900 dark:text-white hover:bg-zinc-100 dark:hover:bg-zinc-900 transition-colors`
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
