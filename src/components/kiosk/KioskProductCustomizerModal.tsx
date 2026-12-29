import React, { useEffect, useRef, useId } from 'react';
import { Product } from '../../types/catalog';
import { ModalStyle } from '../../types/settings';
import {
  resolveExtraPrice,
  resolveSizePrice,
  resolveSubOptionPriceDelta,
} from '../../utils/productPricing';
import { getAccessibleForeground } from '../../utils/themeTokens';
import { X, Plus, Minus, Check, StickyNote, Sparkles } from 'lucide-react';

export interface KioskProductCustomizerModalProps {
  product: Product | null;
  tenantId: string;
  standardPizzas: Product[];
  selectedSizeId: string;
  onSelectSizeId: (id: string) => void;
  selectedSubChoices: Record<string, string>;
  onSelectSubChoice: (groupId: string, choiceId: string) => void;
  selectedExtras: Record<string, number>;
  onChangeExtraQty: (extraId: string, delta: number) => void;
  firstHalfId: string;
  onSelectFirstHalfId: (id: string) => void;
  secondHalfId: string;
  onSelectSecondHalfId: (id: string) => void;
  customQty: number;
  onChangeQty: (delta: number) => void;
  customNotes: string;
  onChangeNotes: (val: string) => void;
  unitPrice: number;
  totalPrice: number;
  accentColor: string;
  isLight: boolean;
  modalStyle: ModalStyle;
  onClose: () => void;
  onConfirmAdd: () => void;
}

export const KioskProductCustomizerModal: React.FC<KioskProductCustomizerModalProps> = ({
  product,
  tenantId,
  standardPizzas,
  selectedSizeId,
  onSelectSizeId,
  selectedSubChoices,
  onSelectSubChoice,
  selectedExtras,
  onChangeExtraQty,
  firstHalfId,
  onSelectFirstHalfId,
  secondHalfId,
  onSelectSecondHalfId,
  customQty,
  onChangeQty,
  customNotes,
  onChangeNotes,
  unitPrice,
  totalPrice,
  accentColor,
  isLight,
  modalStyle,
  onClose,
  onConfirmAdd,
}) => {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const titleId = useId();

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (product) {
      if (!dialog.open) dialog.showModal();
    } else if (dialog.open) {
      dialog.close();
    }
  }, [product]);

  const accentFg = getAccessibleForeground(accentColor);

  // Surface tokens aligned with DESIGN.md & active kiosk theme
  const shellBg = isLight
    ? 'bg-white text-neutral-950 border-neutral-200'
    : 'bg-[#141418] text-white border-white/10';
  const subSurface = isLight
    ? 'bg-neutral-50 border-neutral-200 text-neutral-900'
    : 'bg-[#1c1c22] border-white/10 text-neutral-100';
  const footerSurface = isLight
    ? 'bg-neutral-50 border-neutral-200'
    : 'bg-[#18181e] border-white/10';
  const mutedText = isLight ? 'text-neutral-500' : 'text-neutral-400';
  const controlBtn = isLight
    ? 'bg-neutral-200/80 hover:bg-neutral-300 text-neutral-900'
    : 'bg-white/10 hover:bg-white/15 text-white';

  // Modal style shell classes mirroring SystemNoticeModal (halo | frost | executive | minimalist)
  const modalContainerClass =
    modalStyle === 'frost'
      ? `${shellBg} rounded-3xl border shadow-2xl backdrop-blur-2xl`
      : modalStyle === 'executive'
      ? `${shellBg} rounded-2xl border shadow-2xl`
      : modalStyle === 'minimalist'
      ? `${shellBg} rounded-xl border shadow-xl`
      : `${shellBg} rounded-[28px] border shadow-2xl`;

  let stepCounter = 0;
  const nextStep = () => {
    stepCounter += 1;
    return stepCounter;
  };

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby={titleId}
      onClose={(e) => {
        e.currentTarget.returnValue = '';
        onClose();
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget) {
          e.currentTarget.close('backdrop');
        }
      }}
      className="backdrop:bg-black/75 backdrop:backdrop-blur-sm bg-transparent p-2 sm:p-4 w-full max-w-xl m-auto outline-none"
    >
      {product && (
        <div className={`${modalContainerClass} overflow-hidden flex flex-col max-h-[90dvh]`}>
          {/* Top Accent Strip for Frost / Executive */}
          {(modalStyle === 'frost' || modalStyle === 'executive') && (
            <div className="h-1.5 w-full shrink-0" style={{ backgroundColor: accentColor }} />
          )}

          {/* Hero Header */}
          <div className="relative h-44 sm:h-48 shrink-0 overflow-hidden bg-neutral-900">
            <img
              src={product.imageUrl}
              alt={product.name}
              className="block w-full h-full object-cover"
            />
            <div className="absolute inset-0 bg-gradient-to-t from-black/85 via-black/35 to-black/15" />

            <button
              type="button"
              onClick={onClose}
              aria-label="Cerrar personalizador"
              className="absolute top-3.5 right-3.5 w-10 h-10 rounded-full bg-black/60 hover:bg-black/80 text-white flex items-center justify-center transition-colors border border-white/15"
            >
              <X className="w-5 h-5" />
            </button>

            <div className="absolute bottom-3.5 left-4 right-4 flex items-end justify-between gap-3">
              <div className="min-w-0">
                {product.badge && (
                  <span
                    className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold tracking-wide mb-1.5"
                    style={{ backgroundColor: accentColor, color: accentFg }}
                  >
                    <Sparkles className="w-3 h-3" />
                    {product.badge}
                  </span>
                )}
                <h3 id={titleId} className="text-lg sm:text-xl font-bold text-white leading-tight">
                  {product.name}
                </h3>
                {product.description && (
                  <p className="text-xs text-white/80 line-clamp-2 mt-0.5 leading-snug">
                    {product.description}
                  </p>
                )}
              </div>
              <div className="shrink-0 text-right bg-black/55 backdrop-blur-md px-3 py-1.5 rounded-xl border border-white/15">
                <span className="text-[10px] font-medium text-white/75 block">Unitario</span>
                <span className="text-base font-bold text-white tabular-nums">
                  S/ {unitPrice.toFixed(2)}
                </span>
              </div>
            </div>
          </div>

          {/* Scrollable Body */}
          <div
            className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-5"
            style={{ overscrollBehavior: 'contain' }}
          >
            {/* 1. Size Selection */}
            {product.hasSizes && product.sizes.filter((s) => s.enabled).length > 0 && (
              <section className="space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span
                      className="w-6 h-6 rounded-full text-xs font-bold flex items-center justify-center shrink-0 tabular-nums"
                      style={{ backgroundColor: accentColor, color: accentFg }}
                    >
                      {nextStep()}
                    </span>
                    <h4 className="text-sm font-bold tracking-tight">Elige el tamaño</h4>
                  </div>
                  <span className={`text-[11px] font-semibold ${mutedText}`}>Obligatorio</span>
                </div>

                <div className="grid grid-cols-2 gap-2.5">
                  {product.sizes
                    .filter((s) => s.enabled)
                    .map((sz) => {
                      const active = selectedSizeId === sz.id;
                      const price = resolveSizePrice(product, sz, tenantId);
                      return (
                        <button
                          key={sz.id}
                          type="button"
                          onClick={() => onSelectSizeId(sz.id)}
                          style={
                            active
                              ? {
                                  borderColor: accentColor,
                                  boxShadow: `0 0 0 1px ${accentColor}`,
                                }
                              : undefined
                          }
                          className={`relative p-3.5 rounded-2xl border text-left transition-all min-h-[74px] flex flex-col justify-between ${
                            active
                              ? isLight
                                ? 'bg-neutral-50'
                                : 'bg-white/[0.06]'
                              : `${subSurface} hover:opacity-90`
                          }`}
                        >
                          <div className="flex items-start justify-between gap-2">
                            <div>
                              <span className="text-sm font-bold block leading-tight">
                                {sz.name}
                              </span>
                              <span className={`text-[11px] block mt-0.5 ${mutedText}`}>
                                {sz.label || `${sz.slices} porciones`}
                              </span>
                            </div>
                            {active && (
                              <span
                                className="w-5 h-5 rounded-full flex items-center justify-center shrink-0"
                                style={{ backgroundColor: accentColor, color: accentFg }}
                              >
                                <Check className="w-3.5 h-3.5" />
                              </span>
                            )}
                          </div>
                          <span
                            className="text-sm font-bold tabular-nums mt-2 block"
                            style={{ color: active ? accentColor : undefined }}
                          >
                            S/ {price.toFixed(2)}
                          </span>
                        </button>
                      );
                    })}
                </div>
              </section>
            )}

            {/* 2. Half & Half Visual Picker */}
            {product.productType === 'half_and_half' && standardPizzas.length > 0 && (
              <section className="space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span
                      className="w-6 h-6 rounded-full text-xs font-bold flex items-center justify-center shrink-0 tabular-nums"
                      style={{ backgroundColor: accentColor, color: accentFg }}
                    >
                      {nextStep()}
                    </span>
                    <h4 className="text-sm font-bold tracking-tight">Combina tus 2 mitades</h4>
                  </div>
                  <span className={`text-[11px] font-semibold ${mutedText}`}>2 sabores</span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {/* First Half */}
                  <div className={`p-3 rounded-2xl border space-y-2 ${subSurface}`}>
                    <span className="text-xs font-bold block">Primera mitad (Izquierda)</span>
                    <div className="space-y-1.5 max-h-44 overflow-y-auto pr-1">
                      {standardPizzas.map((p) => {
                        const selected = firstHalfId === p.id;
                        return (
                          <button
                            key={p.id}
                            type="button"
                            onClick={() => onSelectFirstHalfId(p.id)}
                            style={selected ? { borderColor: accentColor } : undefined}
                            className={`w-full p-2 rounded-xl border flex items-center gap-2.5 text-left transition-all ${
                              selected
                                ? isLight
                                  ? 'bg-white shadow-sm'
                                  : 'bg-white/10'
                                : 'border-transparent hover:bg-black/5 dark:hover:bg-white/5'
                            }`}
                          >
                            <img
                              src={p.imageUrl}
                              alt={p.name}
                              className="w-9 h-9 rounded-lg object-cover shrink-0"
                            />
                            <span className="text-xs font-semibold flex-1 truncate">{p.name}</span>
                            {selected && (
                              <span
                                className="w-5 h-5 rounded-full flex items-center justify-center shrink-0"
                                style={{ backgroundColor: accentColor, color: accentFg }}
                              >
                                <Check className="w-3 h-3" />
                              </span>
                            )}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* Second Half */}
                  <div className={`p-3 rounded-2xl border space-y-2 ${subSurface}`}>
                    <span className="text-xs font-bold block">Segunda mitad (Derecha)</span>
                    <div className="space-y-1.5 max-h-44 overflow-y-auto pr-1">
                      {standardPizzas.map((p) => {
                        const selected = secondHalfId === p.id;
                        return (
                          <button
                            key={p.id}
                            type="button"
                            onClick={() => onSelectSecondHalfId(p.id)}
                            style={selected ? { borderColor: accentColor } : undefined}
                            className={`w-full p-2 rounded-xl border flex items-center gap-2.5 text-left transition-all ${
                              selected
                                ? isLight
                                  ? 'bg-white shadow-sm'
                                  : 'bg-white/10'
                                : 'border-transparent hover:bg-black/5 dark:hover:bg-white/5'
                            }`}
                          >
                            <img
                              src={p.imageUrl}
                              alt={p.name}
                              className="w-9 h-9 rounded-lg object-cover shrink-0"
                            />
                            <span className="text-xs font-semibold flex-1 truncate">{p.name}</span>
                            {selected && (
                              <span
                                className="w-5 h-5 rounded-full flex items-center justify-center shrink-0"
                                style={{ backgroundColor: accentColor, color: accentFg }}
                              >
                                <Check className="w-3 h-3" />
                              </span>
                            )}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                </div>
              </section>
            )}

            {/* 3. SubOptions (Masa, Cocción, etc.) */}
            {product.subOptions
              .filter((g) => g.enabled)
              .map((group) => (
                <section key={group.id} className="space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span
                        className="w-6 h-6 rounded-full text-xs font-bold flex items-center justify-center shrink-0 tabular-nums"
                        style={{ backgroundColor: accentColor, color: accentFg }}
                      >
                        {nextStep()}
                      </span>
                      <h4 className="text-sm font-bold tracking-tight">{group.name}</h4>
                    </div>
                    <span className={`text-[11px] font-semibold ${mutedText}`}>
                      {group.required ? 'Obligatorio' : 'Opcional'}
                    </span>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    {group.choices.filter((ch) => !ch.hidden).map((ch) => {
                      const isSelected = selectedSubChoices[group.id] === ch.id;
                      const delta = ch.isIncluded ? 0 : resolveSubOptionPriceDelta(ch, tenantId);
                      return (
                        <button
                          key={ch.id}
                          type="button"
                          onClick={() => onSelectSubChoice(group.id, ch.id)}
                          style={
                            isSelected
                              ? {
                                  borderColor: accentColor,
                                  boxShadow: `0 0 0 1px ${accentColor}`,
                                }
                              : undefined
                          }
                          className={`p-3 rounded-xl border text-left flex items-center justify-between gap-2 min-h-[48px] transition-all ${
                            isSelected
                              ? isLight
                                ? 'bg-neutral-50'
                                : 'bg-white/[0.06]'
                              : subSurface
                          }`}
                        >
                          <div className="flex items-center gap-2 min-w-0">
                            <span
                              className="w-4 h-4 rounded-full border flex items-center justify-center shrink-0"
                              style={
                                isSelected
                                  ? { backgroundColor: accentColor, borderColor: accentColor }
                                  : undefined
                              }
                            >
                              {isSelected && (
                                <Check className="w-2.5 h-2.5" style={{ color: accentFg }} />
                              )}
                            </span>
                            <span className="text-xs sm:text-sm font-semibold truncate">
                              {ch.name}
                            </span>
                          </div>
                          <span
                            className={`text-xs font-bold tabular-nums shrink-0 ${
                              delta > 0 ? '' : mutedText
                            }`}
                            style={delta > 0 && isSelected ? { color: accentColor } : undefined}
                          >
                            {delta > 0 ? `+S/ ${delta.toFixed(2)}` : 'Incluido'}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </section>
              ))}

            {/* 4. Allowed Extras */}
            {product.allowedExtras.filter((e) => e.enabled).length > 0 && (
              <section className="space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span
                      className="w-6 h-6 rounded-full text-xs font-bold flex items-center justify-center shrink-0 tabular-nums"
                      style={{ backgroundColor: accentColor, color: accentFg }}
                    >
                      {nextStep()}
                    </span>
                    <h4 className="text-sm font-bold tracking-tight">Adicionales y bordes</h4>
                  </div>
                  <span className={`text-[11px] font-semibold ${mutedText}`}>Opcional</span>
                </div>

                <div className="space-y-2">
                  {product.allowedExtras
                    .filter((e) => e.enabled)
                    .map((ext) => {
                      const qty = selectedExtras[ext.id] || 0;
                      const extraPrice = ext.isIncluded
                        ? 0
                        : resolveExtraPrice(product, ext, Math.max(1, qty), tenantId);
                      return (
                        <div
                          key={ext.id}
                          style={qty > 0 ? { borderColor: accentColor } : undefined}
                          className={`p-3 rounded-xl border flex items-center justify-between gap-3 transition-colors ${subSurface}`}
                        >
                          <div className="min-w-0">
                            <span className="text-xs sm:text-sm font-semibold block truncate">
                              {ext.name}
                            </span>
                            <span className={`text-xs font-bold tabular-nums ${mutedText}`}>
                              {extraPrice > 0 ? `+ S/ ${extraPrice.toFixed(2)}` : 'Sin costo'}
                            </span>
                          </div>
                          <div className="flex items-center gap-2 shrink-0">
                            <button
                              type="button"
                              onClick={() => onChangeExtraQty(ext.id, -1)}
                              disabled={qty <= 0}
                              aria-label={`Quitar ${ext.name}`}
                              className={`w-9 h-9 rounded-xl flex items-center justify-center transition-colors disabled:opacity-35 ${controlBtn}`}
                            >
                              <Minus className="w-4 h-4" />
                            </button>
                            <span className="w-6 text-center text-sm font-bold tabular-nums">
                              {qty}
                            </span>
                            <button
                              type="button"
                              onClick={() => onChangeExtraQty(ext.id, 1)}
                              aria-label={`Agregar ${ext.name}`}
                              style={{ backgroundColor: accentColor, color: accentFg }}
                              className="w-9 h-9 rounded-xl flex items-center justify-center font-bold transition-transform active:scale-95"
                            >
                              <Plus className="w-4 h-4" />
                            </button>
                          </div>
                        </div>
                      );
                    })}
                </div>
              </section>
            )}

            {/* 5. Optional Kitchen Notes */}
            <section className="space-y-2">
              <label
                htmlFor="kiosk-custom-notes"
                className={`flex items-center gap-1.5 text-xs font-semibold ${mutedText}`}
              >
                <StickyNote className="w-3.5 h-3.5" />
                <span>¿Alguna indicación especial para cocina? (Opcional)</span>
              </label>
              <input
                id="kiosk-custom-notes"
                type="text"
                maxLength={120}
                placeholder="Ej. Sin cebolla, bien dorada, cortar en 8..."
                value={customNotes}
                onChange={(e) => onChangeNotes(e.target.value)}
                className={`w-full px-3.5 py-2.5 rounded-xl border text-base sm:text-sm font-medium focus:outline-none ${subSurface}`}
              />
            </section>
          </div>

          {/* Sticky Footer with Quantity Stepper + Single-Line Action Buttons */}
          <div
            className={`p-4 border-t flex flex-wrap sm:flex-nowrap items-center justify-between gap-3 shrink-0 ${footerSurface}`}
          >
            <div className={`flex items-center gap-2 p-1 rounded-xl border shrink-0 ${subSurface}`}>
              <button
                type="button"
                onClick={() => onChangeQty(-1)}
                disabled={customQty <= 1}
                aria-label="Disminuir cantidad"
                className={`w-10 h-10 rounded-lg flex items-center justify-center disabled:opacity-40 ${controlBtn}`}
              >
                <Minus className="w-4 h-4" />
              </button>
              <span className="w-8 text-center text-base font-bold tabular-nums">{customQty}</span>
              <button
                type="button"
                onClick={() => onChangeQty(1)}
                aria-label="Aumentar cantidad"
                className={`w-10 h-10 rounded-lg flex items-center justify-center ${controlBtn}`}
              >
                <Plus className="w-4 h-4" />
              </button>
            </div>

            <div className="flex items-center gap-2 flex-1 sm:flex-initial justify-end">
              <button
                type="button"
                onClick={onClose}
                className={`px-4 py-3 rounded-xl text-sm font-semibold whitespace-nowrap shrink-0 transition-colors ${controlBtn}`}
              >
                Cancelar
              </button>
              <button
                type="button"
                autoFocus
                onClick={onConfirmAdd}
                style={{ backgroundColor: accentColor, color: accentFg }}
                className="px-5 py-3 rounded-xl text-sm font-bold shadow-sm flex items-center justify-center gap-2 whitespace-nowrap shrink-0 active:scale-[0.98] transition-transform tabular-nums"
              >
                <span>Agregar • S/ {totalPrice.toFixed(2)}</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </dialog>
  );
};
