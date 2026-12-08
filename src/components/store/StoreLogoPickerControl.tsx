import React, { useMemo, useRef, useState } from 'react';
import {
  Check,
  Image as ImageIcon,
  Loader2,
  RotateCcw,
  Sparkles,
  Upload,
} from 'lucide-react';
import { useSettings } from '../../context/SettingsContext';
import { useMediaGallery } from '../../context/MediaGalleryContext';
import { MediaGalleryModal } from '../media/MediaGalleryModal';

interface StoreLogoPickerControlProps {
  value: string;
  onChange: (nextUrl: string) => void;
  inputClassName?: string;
  labelClassName?: string;
}

interface SystemLogoOption {
  id: string;
  label: string;
  url: string;
  previewBg: 'dark' | 'light';
}

function isImageSrc(val?: string): boolean {
  if (!val) return false;
  const trimmed = val.trim();
  return /^(https?:\/\/|data:image\/|\/)/i.test(trimmed);
}

export const StoreLogoPickerControl: React.FC<StoreLogoPickerControlProps> = ({
  value,
  onChange,
  inputClassName = 'w-full px-2.5 py-1.5 rounded-lg bg-[#0d0f17] border border-[#2a2f42] text-xs text-zinc-100 focus:outline-none focus:border-amber-500/60',
  labelClassName = 'block text-[10px] font-bold uppercase tracking-wider text-zinc-400 mb-1',
}) => {
  const { customization, dispatchToast } = useSettings();
  const { uploadFiles } = useMediaGallery();
  const [isGalleryOpen, setIsGalleryOpen] = useState(false);
  const [isUploading, setIsUploading] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const systemLogos = useMemo<SystemLogoOption[]>(() => {
    const candidates: SystemLogoOption[] = [];
    if (isImageSrc(customization.storeHeaderLogo)) {
      candidates.push({
        id: 'store-header',
        label: 'Tienda Web',
        url: customization.storeHeaderLogo!.trim(),
        previewBg: 'dark',
      });
    }
    if (isImageSrc(customization.logoDark)) {
      candidates.push({
        id: 'logo-dark',
        label: 'Modo Oscuro',
        url: customization.logoDark!.trim(),
        previewBg: 'dark',
      });
    }
    if (isImageSrc(customization.logoLight)) {
      candidates.push({
        id: 'logo-light',
        label: 'Modo Claro',
        url: customization.logoLight!.trim(),
        previewBg: 'light',
      });
    }
    if (isImageSrc(customization.collapsedLogo)) {
      candidates.push({
        id: 'logo-compact',
        label: 'Compacto',
        url: customization.collapsedLogo!.trim(),
        previewBg: 'dark',
      });
    }
    return candidates;
  }, [
    customization.storeHeaderLogo,
    customization.logoDark,
    customization.logoLight,
    customization.collapsedLogo,
  ]);

  const globalFallbackLogo =
    (isImageSrc(customization.storeHeaderLogo) && customization.storeHeaderLogo!.trim()) ||
    (isImageSrc(customization.logoDark) && customization.logoDark!.trim()) ||
    (isImageSrc(customization.logoLight) && customization.logoLight!.trim()) ||
    '';

  const trimmedValue = (value || '').trim();
  const activePreviewUrl = trimmedValue || globalFallbackLogo;
  const isUsingGlobal = !trimmedValue;

  const handleDirectUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    if (!file.type.startsWith('image/')) {
      dispatchToast('Archivo no válido', 'Selecciona una imagen PNG, SVG, JPG o WebP.', 'warning');
      return;
    }

    setIsUploading(true);
    try {
      if (file.type === 'image/svg+xml') {
        const dataUrl = await new Promise<string>((resolve, reject) => {
          const reader = new FileReader();
          reader.onload = () => resolve(String(reader.result || ''));
          reader.onerror = () => reject(new Error('No se pudo leer el archivo SVG.'));
          reader.readAsDataURL(file);
        });
        if (dataUrl) {
          onChange(dataUrl);
          dispatchToast('Logo actualizado', 'Se cargó el archivo SVG correctamente.', 'success');
        }
        return;
      }

      const uploaded = await uploadFiles([file]);
      if (uploaded[0]?.dataUrl) {
        onChange(uploaded[0].dataUrl);
        dispatchToast(
          'Logo actualizado',
          'Imagen subida y guardada en tu Galería de Medios.',
          'success'
        );
      }
    } catch {
      dispatchToast('Error al subir logo', 'No se pudo procesar la imagen seleccionada.', 'error');
    } finally {
      setIsUploading(false);
    }
  };

  return (
    <div className="space-y-2.5">
      <div className="flex items-center justify-between gap-2">
        <label className={`${labelClassName} mb-0`}>Logo del Bloque</label>
        {!isUsingGlobal && (
          <button
            type="button"
            onClick={() => onChange('')}
            className="inline-flex items-center gap-1 text-[10px] font-bold text-amber-400 hover:text-amber-300 transition-colors whitespace-nowrap shrink-0"
            title="Volver al logo global de Identidad"
          >
            <RotateCcw className="w-3 h-3" />
            <span>Usar global</span>
          </button>
        )}
      </div>

      {/* Live Preview + Quick Actions */}
      <div className="p-2.5 rounded-xl bg-[#0d0f17] border border-[#2a2f42] space-y-2.5">
        <div className="flex items-center gap-2.5">
          <div className="w-16 h-11 rounded-lg bg-[#161925] border border-white/[0.08] flex items-center justify-center p-1.5 shrink-0 overflow-hidden">
            {activePreviewUrl ? (
              <img
                src={activePreviewUrl}
                alt="Vista previa logo"
                className="max-h-full max-w-full object-contain"
              />
            ) : (
              <ImageIcon className="w-4 h-4 text-zinc-600" />
            )}
          </div>
          <div className="min-w-0 flex-1">
            <span className="block text-[11px] font-bold text-zinc-100 truncate">
              {isUsingGlobal ? 'Logo global de Identidad' : 'Logo personalizado'}
            </span>
            <span className="block text-[10px] text-zinc-400 truncate">
              {activePreviewUrl
                ? isUsingGlobal
                  ? 'Sincronizado con Configuración'
                  : 'Aplicado solo a este bloque'
                : 'Sin imagen configurada'}
            </span>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-1.5">
          <button
            type="button"
            onClick={() => setIsGalleryOpen(true)}
            className="inline-flex items-center justify-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-[#1a1f2e] hover:bg-[#23293d] border border-[#2e354c] text-[11px] font-bold text-zinc-100 transition-colors whitespace-nowrap"
          >
            <ImageIcon className="w-3.5 h-3.5 text-amber-400 shrink-0" />
            <span>Galería</span>
          </button>
          <button
            type="button"
            disabled={isUploading}
            onClick={() => fileInputRef.current?.click()}
            className="inline-flex items-center justify-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/35 text-[11px] font-bold text-amber-300 transition-colors whitespace-nowrap disabled:opacity-50"
          >
            {isUploading ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
            ) : (
              <Upload className="w-3.5 h-3.5 shrink-0" />
            )}
            <span>{isUploading ? 'Subiendo...' : 'Subir logo'}</span>
          </button>
          <input
            ref={fileInputRef}
            type="file"
            accept="image/png,image/jpeg,image/webp,image/svg+xml,image/gif"
            onChange={handleDirectUpload}
            className="hidden"
          />
        </div>
      </div>

      {/* System Logos Picker */}
      <div className="space-y-1.5">
        <span className="block text-[10px] font-bold uppercase tracking-wider text-zinc-500">
          Logos del Sistema
        </span>
        <div className="grid grid-cols-2 gap-1.5">
          {/* Global Auto Option */}
          <button
            type="button"
            onClick={() => onChange('')}
            className={`relative flex items-center gap-2 p-2 rounded-lg border text-left transition-colors ${
              isUsingGlobal
                ? 'bg-amber-500/15 border-amber-500/60 text-amber-200'
                : 'bg-[#0d0f17] border-[#262a3b] text-zinc-300 hover:border-zinc-600'
            }`}
          >
            <span className="w-7 h-7 rounded-md bg-white/[0.06] flex items-center justify-center shrink-0">
              <Sparkles className="w-3.5 h-3.5 text-amber-400" />
            </span>
            <span className="text-[10px] font-bold leading-tight truncate">Global (Auto)</span>
            {isUsingGlobal && (
              <Check className="w-3 h-3 text-amber-400 shrink-0 ml-auto" />
            )}
          </button>

          {systemLogos.map((opt) => {
            const isSelected = !isUsingGlobal && trimmedValue === opt.url;
            return (
              <button
                key={opt.id}
                type="button"
                onClick={() => onChange(opt.url)}
                className={`relative flex items-center gap-2 p-2 rounded-lg border text-left transition-colors ${
                  isSelected
                    ? 'bg-amber-500/15 border-amber-500/60 text-amber-200'
                    : 'bg-[#0d0f17] border-[#262a3b] text-zinc-300 hover:border-zinc-600'
                }`}
              >
                <span
                  className={`w-7 h-7 rounded-md flex items-center justify-center p-1 shrink-0 overflow-hidden ${
                    opt.previewBg === 'light'
                      ? 'bg-zinc-100 border border-zinc-300'
                      : 'bg-[#171a26] border border-white/10'
                  }`}
                >
                  <img
                    src={opt.url}
                    alt={opt.label}
                    className="max-h-full max-w-full object-contain"
                  />
                </span>
                <span className="text-[10px] font-bold leading-tight truncate">{opt.label}</span>
                {isSelected && (
                  <Check className="w-3 h-3 text-amber-400 shrink-0 ml-auto" />
                )}
              </button>
            );
          })}
        </div>
        {systemLogos.length === 0 && (
          <p className="text-[10px] text-zinc-500 leading-snug">
            Aún no hay logos cargados en Identidad Global. Puedes subir uno o elegirlo desde la Galería.
          </p>
        )}
      </div>

      {/* Direct URL Input */}
      <div>
        <label className={labelClassName}>URL Logo Personalizado (opcional)</label>
        <input
          type="text"
          value={value || ''}
          placeholder="Usa logo global de Identidad"
          onChange={(e) => onChange(e.target.value)}
          className={inputClassName}
        />
      </div>

      <MediaGalleryModal
        isOpen={isGalleryOpen}
        onClose={() => setIsGalleryOpen(false)}
        title="Seleccionar Logo"
        subtitle="Elige un logo de tu galería, sube uno nuevo o pégalo con Ctrl+V."
        onSelect={(url) => {
          onChange(url);
          setIsGalleryOpen(false);
        }}
      />
    </div>
  );
};
