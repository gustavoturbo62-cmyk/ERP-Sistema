import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ShoppingBag } from 'lucide-react';

/**
 * Optimiza URLs de CDNs externos conocidos (Unsplash, Pexels, Cloudinary)
 * para dimensiones móviles, sin alterar rutas locales (/uploads/...) ni data URIs.
 */
export function optimizeImageUrl(rawUrl?: string, targetWidth = 420): string {
  const url = String(rawUrl || '').trim();
  if (!url || url.startsWith('data:') || url.startsWith('blob:')) return url;
  try {
    if (url.includes('images.unsplash.com/')) {
      const u = new URL(url);
      u.searchParams.set('w', String(targetWidth));
      u.searchParams.set('q', '75');
      u.searchParams.set('auto', 'format');
      u.searchParams.set('fit', 'crop');
      return u.toString();
    }
    if (url.includes('images.pexels.com/')) {
      const u = new URL(url);
      u.searchParams.set('auto', 'compress');
      u.searchParams.set('cs', 'tinysrgb');
      u.searchParams.set('w', String(targetWidth));
      return u.toString();
    }
    if (
      url.includes('res.cloudinary.com/') &&
      url.includes('/upload/') &&
      !url.includes('/upload/f_auto')
    ) {
      return url.replace('/upload/', `/upload/f_auto,q_auto:good,w_${targetWidth},c_limit/`);
    }
  } catch {
    // Ruta relativa o no parseable
  }
  return url;
}

export interface SmartImageProps {
  src?: string;
  alt: string;
  width?: number;
  height?: number;
  targetWidth?: number;
  sizes?: string;
  loading?: 'eager' | 'lazy';
  fetchPriority?: 'high' | 'low' | 'auto';
  wrapperClassName?: string;
  imgClassName?: string;
  skeletonClassName?: string;
  fallback?: React.ReactNode;
}

/**
 * Imagen optimizada con shimmer skeleton integrado:
 * - Oculta la descarga progresiva parcial con `.carta-skeleton` hasta que decodifica completa.
 * - Si ya está en caché del navegador, aparece instantáneamente sin parpadeo.
 * - Transición suave de opacidad al cargar.
 */
export const SmartImage: React.FC<SmartImageProps> = React.memo(
  ({
    src,
    alt,
    width,
    height,
    targetWidth = 420,
    sizes,
    loading = 'lazy',
    fetchPriority = 'auto',
    wrapperClassName = 'relative w-full h-full overflow-hidden',
    imgClassName = 'w-full h-full object-contain',
    skeletonClassName = '',
    fallback,
  }) => {
    const optimizedSrc = useMemo(() => optimizeImageUrl(src, targetWidth), [src, targetWidth]);
    const imgRef = useRef<HTMLImageElement | null>(null);
    const [loaded, setLoaded] = useState<boolean>(false);
    const [errored, setErrored] = useState<boolean>(false);

    useEffect(() => {
      setErrored(false);
      const el = imgRef.current;
      if (el && el.complete && el.naturalWidth > 0) {
        setLoaded(true);
      } else {
        setLoaded(false);
      }
    }, [optimizedSrc]);

    return (
      <span className={`block ${wrapperClassName}`}>
        {!optimizedSrc || errored ? (
          fallback !== undefined ? (
            fallback
          ) : (
            <span className="w-full h-full flex items-center justify-center text-zinc-400">
              <ShoppingBag className="w-6 h-6 opacity-40" />
            </span>
          )
        ) : (
          <>
            {!loaded && (
              <span
                aria-hidden="true"
                className={`carta-skeleton block absolute inset-0 z-10 ${skeletonClassName}`}
              />
            )}
            <img
              ref={imgRef}
              src={optimizedSrc}
              alt={alt}
              width={width}
              height={height}
              sizes={sizes}
              loading={loading}
              decoding="async"
              fetchPriority={fetchPriority}
              onLoad={() => setLoaded(true)}
              onError={() => {
                setErrored(true);
                setLoaded(true);
              }}
              className={`${imgClassName} transition-opacity duration-200 ${
                loaded ? 'opacity-100' : 'opacity-0'
              }`}
            />
          </>
        )}
      </span>
    );
  }
);
