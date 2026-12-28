/**
 * Utilidad de compresión y optimización de imágenes en el cliente (navegador).
 * Reduce imágenes de alta resolución a dimensiones y calidad optimizadas
 * para almacenamiento en base64 / localStorage y rendimiento web.
 */

export interface WatermarkOptions {
  /** Texto semitransparente (ej. nombre de la marca). */
  text?: string;
  /** Data URL o URL con CORS de un logo PNG/WebP para estampar. */
  logoUrl?: string;
  /** Opacidad entre 0.05 y 0.9 (default 0.28). */
  opacity?: number;
  /** Posición de la marca de agua (default 'bottom-right'). */
  position?: 'bottom-right' | 'bottom-left' | 'center' | 'tiled';
  /** Tamaño relativo del logo respecto al ancho (default 0.18). */
  logoScale?: number;
}

export interface CompressionOptions {
  maxWidth?: number;
  maxHeight?: number;
  quality?: number; // 0.1 a 1.0 (default 0.82)
  outputFormat?: 'image/jpeg' | 'image/webp' | 'image/png';
  /** Marca de agua opcional incrustada en los píxeles de la imagen. */
  watermark?: WatermarkOptions;
}

export interface CompressedImageResult {
  dataUrl: string;
  originalSizeBytes: number;
  compressedSizeBytes: number;
  width: number;
  height: number;
  name: string;
}

const DEFAULT_OPTIONS: Required<Omit<CompressionOptions, 'watermark'>> = {
  maxWidth: 1280,
  maxHeight: 1280,
  quality: 0.82,
  outputFormat: 'image/jpeg',
};

function loadWatermarkLogo(logoUrl: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    const logo = new Image();
    logo.crossOrigin = 'anonymous';
    const timer = window.setTimeout(() => resolve(null), 2500);
    logo.onload = () => {
      window.clearTimeout(timer);
      resolve(logo);
    };
    logo.onerror = () => {
      window.clearTimeout(timer);
      resolve(null);
    };
    logo.src = logoUrl;
  });
}

async function applyWatermarkToCanvas(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  watermark: WatermarkOptions
): Promise<void> {
  const opacity = Math.min(0.9, Math.max(0.05, watermark.opacity ?? 0.28));
  const position = watermark.position ?? 'bottom-right';
  const padding = Math.max(12, Math.round(Math.min(width, height) * 0.035));

  ctx.save();
  ctx.globalAlpha = opacity;

  if (watermark.logoUrl) {
    const logo = await loadWatermarkLogo(watermark.logoUrl);
    if (logo && logo.naturalWidth > 0 && logo.naturalHeight > 0) {
      const targetW = Math.max(36, Math.round(width * (watermark.logoScale ?? 0.18)));
      const aspect = logo.naturalHeight / logo.naturalWidth;
      const targetH = Math.round(targetW * aspect);

      if (position === 'tiled') {
        const stepX = Math.max(targetW * 1.9, 140);
        const stepY = Math.max(targetH * 2.1, 110);
        for (let y = -targetH; y < height + targetH; y += stepY) {
          for (let x = -targetW; x < width + targetW; x += stepX) {
            ctx.drawImage(logo, x, y, targetW, targetH);
          }
        }
      } else if (position === 'center') {
        ctx.drawImage(logo, (width - targetW) / 2, (height - targetH) / 2, targetW, targetH);
      } else if (position === 'bottom-left') {
        ctx.drawImage(logo, padding, height - targetH - padding, targetW, targetH);
      } else {
        ctx.drawImage(logo, width - targetW - padding, height - targetH - padding, targetW, targetH);
      }
      ctx.restore();
      return;
    }
  }

  const label = (watermark.text || '').trim();
  if (!label) {
    ctx.restore();
    return;
  }

  const fontSize = Math.max(14, Math.round(Math.min(width, height) * 0.045));
  ctx.font = `700 ${fontSize}px system-ui, -apple-system, sans-serif`;
  ctx.fillStyle = '#FFFFFF';
  ctx.shadowColor = 'rgba(0, 0, 0, 0.55)';
  ctx.shadowBlur = Math.max(3, Math.round(fontSize * 0.25));
  ctx.textBaseline = 'middle';

  if (position === 'tiled') {
    ctx.translate(width / 2, height / 2);
    ctx.rotate(-Math.PI / 6);
    const diag = Math.hypot(width, height);
    const textW = ctx.measureText(label).width;
    const stepX = Math.max(textW + fontSize * 2.5, 180);
    const stepY = Math.max(fontSize * 4, 120);
    ctx.textAlign = 'center';
    for (let y = -diag / 2; y <= diag / 2; y += stepY) {
      for (let x = -diag / 2; x <= diag / 2; x += stepX) {
        ctx.fillText(label, x, y);
      }
    }
  } else if (position === 'center') {
    ctx.textAlign = 'center';
    ctx.fillText(label, width / 2, height / 2);
  } else if (position === 'bottom-left') {
    ctx.textAlign = 'left';
    ctx.fillText(label, padding, height - padding - fontSize / 2);
  } else {
    ctx.textAlign = 'right';
    ctx.fillText(label, width - padding, height - padding - fontSize / 2);
  }

  ctx.restore();
}

/**
 * Comprime una imagen a partir de un objeto File.
 */
export async function compressImageFile(
  file: File,
  options?: CompressionOptions
): Promise<CompressedImageResult> {
  const originalSizeBytes = file.size;
  const rawDataUrl = await fileToDataUrl(file);
  return compressImageDataUrl(rawDataUrl, file.name, originalSizeBytes, options);
}

/**
 * Comprime una imagen a partir de una cadena DataURL (Base64) existente.
 */
export async function compressImageDataUrl(
  dataUrl: string,
  name: string = 'imagen.jpg',
  originalSizeBytes?: number,
  options?: CompressionOptions
): Promise<CompressedImageResult> {
  const config = { ...DEFAULT_OPTIONS, ...options };
  const approxOriginalSize = originalSizeBytes ?? estimateDataUrlSizeBytes(dataUrl);

  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';

    img.onload = async () => {
      try {
        let { width, height } = img;

        // Calcular escalado manteniendo relación de aspecto
        if (width > config.maxWidth || height > config.maxHeight) {
          const ratio = Math.min(config.maxWidth / width, config.maxHeight / height);
          width = Math.round(width * ratio);
          height = Math.round(height * ratio);
        }

        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;

        const ctx = canvas.getContext('2d');
        if (!ctx) {
          throw new Error('No se pudo obtener el contexto 2D de canvas');
        }

        ctx.imageSmoothingEnabled = true;
        ctx.imageSmoothingQuality = 'high';

        // Fondo blanco para imágenes transparentes que se exportan a JPEG
        if (config.outputFormat === 'image/jpeg') {
          ctx.fillStyle = '#FFFFFF';
          ctx.fillRect(0, 0, width, height);
        }

        ctx.drawImage(img, 0, 0, width, height);

        if (config.watermark && (config.watermark.text || config.watermark.logoUrl)) {
          await applyWatermarkToCanvas(ctx, width, height, config.watermark);
        }

        const compressedDataUrl = canvas.toDataURL(config.outputFormat, config.quality);
        const compressedSizeBytes = estimateDataUrlSizeBytes(compressedDataUrl);

        resolve({
          dataUrl: compressedDataUrl,
          originalSizeBytes: approxOriginalSize,
          compressedSizeBytes,
          width,
          height,
          name,
        });
      } catch (err) {
        reject(err);
      }
    };

    img.onerror = (err) => {
      reject(new Error('No se pudo cargar la imagen para compresión: ' + String(err)));
    };

    img.src = dataUrl;
  });
}

function fileToDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        resolve(reader.result);
      } else {
        reject(new Error('Formato de archivo inválido'));
      }
    };
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(file);
  });
}

export function estimateDataUrlSizeBytes(dataUrl: string): number {
  const head = 'data:image/jpeg;base64,';
  const commaIndex = dataUrl.indexOf(',');
  const base64Str = commaIndex >= 0 ? dataUrl.slice(commaIndex + 1) : dataUrl;
  return Math.round((base64Str.length * 3) / 4);
}

export function formatBytes(bytes: number): string {
  if (bytes === 0) return '0 B';
  const k = 1024;
  const sizes = ['B', 'KB', 'MB', 'GB'];
  const i = Math.floor(Math.log(bytes) / Math.log(k));
  return parseFloat((bytes / Math.pow(k, i)).toFixed(1)) + ' ' + sizes[i];
}

/**
 * Función de compatibilidad para captura de evidencias fotográficas en Delivery.
 * Retorna directamente el string DataURL comprimido.
 */
export async function compressPhotoEvidence(
  file: File,
  maxDimension: number = 800,
  quality: number = 0.7
): Promise<string> {
  const result = await compressImageFile(file, {
    maxWidth: maxDimension,
    maxHeight: maxDimension,
    quality,
    outputFormat: 'image/jpeg',
  });
  return result.dataUrl;
}

