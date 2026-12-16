import React, { useEffect, useMemo, useState } from 'react';
import { useSettings } from '../../context/SettingsContext';
import { useOrderCatalog } from '../../context/OrderCatalogContext';
import { PermissionGate } from '../common/PermissionGate';
import { CategoryIconBadge } from '../common/CategoryIconBadge';
import { ProductCategoryItem } from '../../types/catalog';
import {
  CartaBuilderConfig,
  CartaCategoryStyle,
  CartaStyleId,
} from '../../types/settings';
import {
  CARTA_CATEGORY_STYLES,
  CARTA_STYLE_PRESETS,
  hasCustomCategoryIconDesign,
  loadStoredProductCategories,
  resolveCartaConfig,
  sortCategoriesByCartaOrder,
} from '../../utils/cartaStyles';
import {
  ArrowDown,
  ArrowUp,
  BookOpen,
  Check,
  ChevronLeft,
  ExternalLink,
  GripVertical,
  Heart,
  LayoutGrid,
  Minus,
  Plus,
  RotateCcw,
  Search,
  ShoppingBag,
  Smartphone,
  Sparkles,
  Truck,
} from 'lucide-react';

type PreviewScreen = 'welcome' | 'card' | 'detail' | 'checkout';

const DEFAULT_CAT_LABELS: Record<string, string> = {
  pizzas: 'Pizzas',
  combos: 'Combos',
  entradas: 'Entradas',
  bebidas: 'Bebidas',
  postres: 'Postres',
};

const MiniPresetThumbnail: React.FC<{
  styleId: CartaStyleId;
  primaryColor: string;
}> = ({ styleId, primaryColor }) => {
  const isEditorial = styleId === 'editorial';
  const isVivid = styleId === 'vivid';

  return (
    <div
      className={`overflow-hidden border ${
        isEditorial
          ? 'rounded-lg border-zinc-300 dark:border-zinc-700 bg-[#FAFAF8] dark:bg-[#111113]'
          : isVivid
          ? 'rounded-2xl border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-[#101116]'
          : 'rounded-2xl border-zinc-200/90 dark:border-zinc-800 bg-[#F3F5F9] dark:bg-[#0D0E12]'
      }`}
    >
      {/* Mini Header */}
      <div
        className={`px-3 py-2 flex items-center justify-between ${
          isVivid
            ? 'text-white'
            : isEditorial
            ? 'bg-white dark:bg-[#161618] border-b border-zinc-200 dark:border-zinc-800'
            : 'bg-white/95 dark:bg-[#121318] border-b border-zinc-200/70 dark:border-zinc-800'
        }`}
        style={isVivid ? { backgroundColor: primaryColor } : undefined}
      >
        <div className="flex items-center gap-1.5">
          <span
            className={`w-4 h-4 flex items-center justify-center text-[8px] font-black ${
              isEditorial ? 'rounded-xs bg-zinc-900 dark:bg-white text-white dark:text-zinc-900' : 'rounded-md bg-white/25 text-white'
            }`}
            style={!isEditorial && !isVivid ? { backgroundColor: primaryColor } : undefined}
          >
            K
          </span>
          <span
            className={`text-[10px] font-bold ${
              isVivid ? 'text-white' : 'text-zinc-900 dark:text-white'
            }`}
          >
            Carta Digital
          </span>
        </div>
        <span
          className={`px-1.5 py-0.5 text-[8px] font-bold ${
            isEditorial
              ? 'rounded-xs border border-zinc-300 dark:border-zinc-700 text-zinc-700 dark:text-zinc-300'
              : isVivid
              ? 'rounded-full bg-white/20 text-white'
              : 'rounded-full bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
          }`}
        >
          Delivery
        </span>
      </div>

      {/* Mini Body */}
      <div className="p-2.5 space-y-2">
        {/* Mini category strip */}
        <div className="flex items-center gap-1">
          {['Todos', 'Pizzas', 'Combos'].map((label, i) => (
            <span
              key={label}
              className={`px-2 py-0.5 text-[8px] font-bold ${
                isEditorial
                  ? i === 0
                    ? 'border-b-2 text-zinc-950 dark:text-white'
                    : 'text-zinc-400'
                  : i === 0
                  ? 'rounded-full text-white'
                  : 'rounded-full bg-white dark:bg-zinc-900 text-zinc-500 border border-zinc-200/80 dark:border-zinc-800'
              }`}
              style={
                i === 0
                  ? isEditorial
                    ? { borderColor: primaryColor }
                    : { backgroundColor: primaryColor }
                  : undefined
              }
            >
              {label}
            </span>
          ))}
        </div>

        {/* Mini 2 cards */}
        <div className="grid grid-cols-2 gap-1.5">
          {[1, 2].map((n) => (
            <div
              key={n}
              className={`overflow-hidden bg-white dark:bg-[#16181E] border ${
                isEditorial
                  ? 'rounded-md border-zinc-200 dark:border-zinc-800'
                  : isVivid
                  ? 'rounded-xl border-zinc-200/80 dark:border-zinc-800 shadow-xs'
                  : 'rounded-2xl border-zinc-200/75 dark:border-zinc-800'
              }`}
            >
              <div className={isEditorial ? 'h-9 bg-zinc-200/70 dark:bg-zinc-800' : 'p-1 pb-0'}>
                {!isEditorial && (
                  <div
                    className={`h-8 ${
                      isVivid ? 'rounded-lg' : 'rounded-xl'
                    } bg-zinc-200/75 dark:bg-zinc-800`}
                  />
                )}
              </div>
              <div className="p-1.5 space-y-1">
                <div className="h-2 w-4/5 rounded-xs bg-zinc-800/80 dark:bg-zinc-200/80" />
                <div className="flex items-center justify-between gap-1 pt-0.5">
                  <span
                    className={`text-[8px] font-black ${
                      isVivid
                        ? 'px-1.5 py-0.5 rounded-md text-white'
                        : 'text-zinc-900 dark:text-white'
                    }`}
                    style={isVivid ? { backgroundColor: primaryColor } : undefined}
                  >
                    S/ {n === 1 ? '39.90' : '28.50'}
                  </span>
                  <span
                    className={`h-4 px-1.5 inline-flex items-center justify-center text-[7px] font-bold text-white ${
                      isEditorial ? 'rounded-xs bg-zinc-900 dark:bg-white dark:text-zinc-900' : 'rounded-full'
                    }`}
                    style={!isEditorial ? { backgroundColor: primaryColor } : undefined}
                  >
                    +
                  </span>
                </div>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};

export const CartaBuilderTab: React.FC = () => {
  const {
    customization,
    updateCustomization,
    saveAllSettings,
    isSaving,
    dispatchToast,
  } = useSettings();
  const { products } = useOrderCatalog();

  const cartaConfig = useMemo(
    () => resolveCartaConfig(customization.cartaConfig),
    [customization.cartaConfig]
  );

  const [previewScreen, setPreviewScreen] = useState<PreviewScreen>('welcome');
  const [draggedCatId, setDraggedCatId] = useState<string | null>(null);
  const [storedCategories, setStoredCategories] = useState<ProductCategoryItem[]>(
    loadStoredProductCategories
  );

  useEffect(() => {
    const sync = () => setStoredCategories(loadStoredProductCategories());
    window.addEventListener('storage', sync);
    window.addEventListener('kh:categories-updated', sync);
    window.addEventListener('kh:disk-hydrated', sync);
    return () => {
      window.removeEventListener('storage', sync);
      window.removeEventListener('kh:categories-updated', sync);
      window.removeEventListener('kh:disk-hydrated', sync);
    };
  }, []);

  const primaryColor = customization.primaryColor || '#f97316';
  const brandName = customization.appName || 'Carta Digital';

  const patchCartaConfig = (partial: Partial<CartaBuilderConfig>) => {
    const next: CartaBuilderConfig = {
      ...cartaConfig,
      ...partial,
    };
    updateCustomization({ cartaConfig: next });
  };

  const handleSelectMasterPreset = (presetId: CartaStyleId) => {
    patchCartaConfig({
      preset: presetId,
      welcomeStyle: presetId,
      productCardStyle: presetId,
      productDetailStyle: presetId,
      checkoutStyle: presetId,
    });
    const meta = CARTA_STYLE_PRESETS.find((item) => item.id === presetId);
    if (meta) {
      dispatchToast(
        `Estilo de Carta: ${meta.name}`,
        'Se aplicó a Pantalla Inicial, Card de Producto, Info del Producto y Checkout.',
        'success'
      );
    }
  };

  const handleSelectCategoryStyle = (styleId: CartaCategoryStyle) => {
    patchCartaConfig({ categoryStyle: styleId });
  };

  // Discover real categories from Products (kh_product_categories_v1) + catalog products
  const orderedCategories = useMemo(() => {
    const visible = (products || []).filter((p) => !p.hideInStorefront);
    const countMap = new Map<string, number>();
    const productImageMap = new Map<string, string>();

    for (const p of visible) {
      if (!p.category) continue;
      countMap.set(p.category, (countMap.get(p.category) || 0) + 1);
      if (p.imageUrl && !productImageMap.has(p.category)) {
        productImageMap.set(p.category, p.imageUrl);
      }
    }

    const storedById = new Map<string, ProductCategoryItem>();
    for (const sc of storedCategories) {
      storedById.set(sc.id, sc);
    }

    const orderedIds: string[] = [];
    for (const sc of storedCategories) {
      if (sc.enabled !== false && (countMap.has(sc.id) || countMap.size === 0)) {
        orderedIds.push(sc.id);
      }
    }
    for (const id of countMap.keys()) {
      if (!orderedIds.includes(id)) orderedIds.push(id);
    }

    const baseIds =
      orderedIds.length > 0
        ? orderedIds
        : ['pizzas', 'combos', 'entradas', 'bebidas', 'postres'];

    const items = baseIds.map((catId) => {
      const def = storedById.get(catId);
      return {
        id: catId,
        name:
          def?.name?.trim() ||
          DEFAULT_CAT_LABELS[catId] ||
          catId.charAt(0).toUpperCase() + catId.slice(1).replace(/[-_]/g, ' '),
        count: countMap.get(catId) || 0,
        image: def?.imageUrl || productImageMap.get(catId) || '',
        icon: def?.icon,
        iconType: def?.iconType,
        iconSvg: def?.iconSvg,
        iconImageUrl: def?.iconImageUrl,
        iconColor: def?.iconColor,
        iconBgColor: def?.iconBgColor,
      };
    });

    return sortCategoriesByCartaOrder(items, cartaConfig.categoryOrder);
  }, [products, storedCategories, cartaConfig.categoryOrder]);

  const moveCategory = (index: number, direction: -1 | 1) => {
    const target = index + direction;
    if (target < 0 || target >= orderedCategories.length) return;
    const ids = orderedCategories.map((c) => c.id);
    const [moved] = ids.splice(index, 1);
    ids.splice(target, 0, moved);
    patchCartaConfig({ categoryOrder: ids });
  };

  const handleDropCategory = (targetCatId: string) => {
    if (!draggedCatId || draggedCatId === targetCatId) {
      setDraggedCatId(null);
      return;
    }
    const ids = orderedCategories.map((c) => c.id);
    const fromIdx = ids.indexOf(draggedCatId);
    const toIdx = ids.indexOf(targetCatId);
    if (fromIdx === -1 || toIdx === -1) {
      setDraggedCatId(null);
      return;
    }
    const [moved] = ids.splice(fromIdx, 1);
    ids.splice(toIdx, 0, moved);
    patchCartaConfig({ categoryOrder: ids });
    setDraggedCatId(null);
  };

  const resetCategoryOrder = () => {
    patchCartaConfig({ categoryOrder: [] });
    dispatchToast('Orden restablecido', 'Las categorías volverán al orden predeterminado del catálogo.', 'info');
  };

  const currentSectionStyle: CartaStyleId =
    previewScreen === 'welcome'
      ? cartaConfig.welcomeStyle
      : previewScreen === 'card'
      ? cartaConfig.productCardStyle
      : previewScreen === 'detail'
      ? cartaConfig.productDetailStyle
      : cartaConfig.checkoutStyle;

  const setCurrentSectionStyle = (styleId: CartaStyleId) => {
    if (previewScreen === 'welcome') patchCartaConfig({ welcomeStyle: styleId });
    else if (previewScreen === 'card') patchCartaConfig({ productCardStyle: styleId });
    else if (previewScreen === 'detail') patchCartaConfig({ productDetailStyle: styleId });
    else patchCartaConfig({ checkoutStyle: styleId });
  };

  const previewCategoryList = useMemo(() => {
    const list = orderedCategories.slice(0, 4);
    if (cartaConfig.showAllCategoryTab) {
      return [
        {
          id: 'all',
          name: 'Todos',
          image: '',
          count: 0,
          icon: undefined,
          iconType: undefined,
          iconSvg: undefined,
          iconImageUrl: undefined,
          iconColor: undefined,
          iconBgColor: undefined,
        },
        ...list,
      ];
    }
    return list;
  }, [orderedCategories, cartaConfig.showAllCategoryTab]);

  return (
    <div className="space-y-6 animate-in fade-in duration-200">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-5 border-b border-zinc-200 dark:border-zinc-800">
        <div>
          <h2 className="text-xl font-semibold tracking-tight text-zinc-950 dark:text-white flex items-center gap-2">
            <BookOpen className="h-5 w-5" style={{ color: primaryColor }} />
            Constructor de Carta
          </h2>
          <p className="text-sm text-zinc-600 dark:text-zinc-400 mt-1">
            Personaliza los 3 estilos de tu Carta Digital (pantalla inicial, cards, info del producto y checkout), el diseño de categorías y su orden.
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <a
            href="/carta"
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-xl border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-zinc-700 dark:text-zinc-200 hover:bg-zinc-50 dark:hover:bg-zinc-800 transition-colors whitespace-nowrap shrink-0"
          >
            <ExternalLink className="h-3.5 w-3.5" />
            Abrir /carta
          </a>
          <PermissionGate permission="settings:manage" hideInsteadOfBanner>
            <button
              type="button"
              onClick={saveAllSettings}
              disabled={isSaving}
              className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white rounded-xl shadow-sm transition-all hover:opacity-95 disabled:opacity-50 whitespace-nowrap shrink-0"
              style={{ backgroundColor: primaryColor }}
            >
              <Check className="h-3.5 w-3.5" />
              {isSaving ? 'Guardando...' : 'Guardar Carta'}
            </button>
          </PermissionGate>
        </div>
      </div>

      <PermissionGate permission="settings:manage">
        {/* 1. Los 3 primeros estilos maestros de Carta */}
        <section className="space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-bold text-zinc-950 dark:text-white">
                1. Estilo General de la Carta (3 Estilos)
              </h3>
              <p className="text-xs text-zinc-500 dark:text-zinc-400">
                Al elegir un estilo se actualiza automáticamente la pantalla inicial, las tarjetas de producto, la info del producto y el checkout.
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            {CARTA_STYLE_PRESETS.map((option) => {
              const isSelected =
                cartaConfig.preset === option.id &&
                cartaConfig.welcomeStyle === option.id &&
                cartaConfig.productCardStyle === option.id &&
                cartaConfig.productDetailStyle === option.id &&
                cartaConfig.checkoutStyle === option.id;

              return (
                <button
                  key={option.id}
                  type="button"
                  onClick={() => handleSelectMasterPreset(option.id)}
                  className={`text-left saas-card p-4 transition-all flex flex-col justify-between gap-3.5 hover:shadow-md ${
                    isSelected
                      ? 'ring-2 ring-offset-2 dark:ring-offset-zinc-950'
                      : 'hover:border-zinc-300 dark:hover:border-zinc-700'
                  }`}
                  style={
                    isSelected
                      ? ({ '--tw-ring-color': primaryColor } as React.CSSProperties)
                      : undefined
                  }
                >
                  <div className="space-y-3">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <div className="flex items-center gap-2">
                          <h4 className="text-sm font-bold text-zinc-950 dark:text-white">
                            {option.name}
                          </h4>
                          <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-zinc-100 dark:bg-zinc-800 text-zinc-600 dark:text-zinc-300">
                            {option.badge}
                          </span>
                        </div>
                        <p className="text-[11px] font-medium text-zinc-500 dark:text-zinc-400 mt-0.5">
                          {option.tagline}
                        </p>
                      </div>

                      <span
                        className={`w-5 h-5 rounded-full flex items-center justify-center shrink-0 transition-colors ${
                          isSelected
                            ? 'text-white shadow-xs'
                            : 'border border-zinc-300 dark:border-zinc-700 bg-transparent'
                        }`}
                        style={isSelected ? { backgroundColor: primaryColor } : undefined}
                      >
                        {isSelected && <Check className="w-3 h-3 stroke-[3]" />}
                      </span>
                    </div>

                    <MiniPresetThumbnail styleId={option.id} primaryColor={primaryColor} />

                    <p className="text-xs text-zinc-600 dark:text-zinc-400 leading-relaxed">
                      {option.description}
                    </p>
                  </div>

                  <div className="flex flex-wrap gap-1.5 pt-2 border-t border-zinc-100 dark:border-zinc-800/80">
                    {option.highlights.map((tag) => (
                      <span
                        key={tag}
                        className="px-2 py-0.5 rounded-md text-[10px] font-medium bg-zinc-100/90 dark:bg-zinc-800/80 text-zinc-600 dark:text-zinc-300"
                      >
                        {tag}
                      </span>
                    ))}
                  </div>
                </button>
              );
            })}
          </div>
        </section>

        {/* 2. Vista Previa por Pantalla + Ajuste fino por sección */}
        <section className="saas-card overflow-hidden">
          <div className="px-5 py-3.5 border-b border-zinc-200 dark:border-zinc-800 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <Smartphone className="w-4 h-4" style={{ color: primaryColor }} />
              <span className="text-xs font-bold text-zinc-900 dark:text-white">
                Vista Previa y Ajuste por Pantalla
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              {(
                [
                  { id: 'welcome', label: 'Pantalla Inicial' },
                  { id: 'card', label: 'Card de Producto' },
                  { id: 'detail', label: 'Info del Producto' },
                  { id: 'checkout', label: 'Checkout' },
                ] as { id: PreviewScreen; label: string }[]
              ).map((tab) => {
                const active = previewScreen === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setPreviewScreen(tab.id)}
                    className={`px-3 py-1.5 rounded-lg text-[11px] font-semibold transition-colors whitespace-nowrap ${
                      active
                        ? 'text-white shadow-xs'
                        : 'bg-zinc-100 dark:bg-zinc-800 text-zinc-600 dark:text-zinc-300 hover:bg-zinc-200/80 dark:hover:bg-zinc-700'
                    }`}
                    style={active ? { backgroundColor: primaryColor } : undefined}
                  >
                    {tab.label}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="p-5 grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            {/* Left controls: per-section style switcher */}
            <div className="lg:col-span-5 space-y-4">
              <div>
                <p className="text-xs font-bold text-zinc-900 dark:text-white">
                  Estilo de{' '}
                  {previewScreen === 'welcome'
                    ? 'Pantalla Inicial'
                    : previewScreen === 'card'
                    ? 'Card de Producto'
                    : previewScreen === 'detail'
                    ? 'Info del Producto'
                    : 'Checkout'}
                </p>
                <p className="text-[11px] text-zinc-500 dark:text-zinc-400 mt-0.5">
                  Puedes mantener el estilo maestro o combinar un estilo distinto solo para esta pantalla.
                </p>
              </div>

              <div className="space-y-2">
                {CARTA_STYLE_PRESETS.map((opt) => {
                  const selected = currentSectionStyle === opt.id;
                  const note =
                    previewScreen === 'welcome'
                      ? opt.sectionNotes.welcome
                      : previewScreen === 'card'
                      ? opt.sectionNotes.card
                      : previewScreen === 'detail'
                      ? opt.sectionNotes.detail
                      : opt.sectionNotes.checkout;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setCurrentSectionStyle(opt.id)}
                      className={`w-full text-left p-3 rounded-xl border transition-all ${
                        selected
                          ? 'bg-zinc-50 dark:bg-zinc-900 border-zinc-900 dark:border-white shadow-xs'
                          : 'bg-white dark:bg-zinc-950 border-zinc-200 dark:border-zinc-800 hover:border-zinc-300 dark:hover:border-zinc-700'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-bold text-zinc-900 dark:text-white">
                          {opt.name}
                        </span>
                        {selected && (
                          <span
                            className="px-2 py-0.5 rounded-full text-[10px] font-bold text-white"
                            style={{ backgroundColor: primaryColor }}
                          >
                            Activo
                          </span>
                        )}
                      </div>
                      <p className="text-[11px] text-zinc-500 dark:text-zinc-400 mt-1 leading-relaxed">
                        {note}
                      </p>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Right phone frame preview */}
            <div className="lg:col-span-7 flex justify-center">
              <div className="w-full max-w-[330px] rounded-[30px] border-[5px] border-zinc-900 dark:border-zinc-700 bg-[#F3F5F9] dark:bg-[#0D0E12] shadow-xl overflow-hidden">
                {/* Phone notch */}
                <div className="h-5 bg-zinc-900 dark:bg-zinc-800 flex items-center justify-center">
                  <div className="w-16 h-2 rounded-full bg-zinc-700 dark:bg-zinc-600" />
                </div>

                {/* Screen 1: Welcome / Pantalla Inicial */}
                {previewScreen === 'welcome' && (
                  <div
                    className={`min-h-[390px] flex flex-col ${
                      cartaConfig.welcomeStyle === 'editorial'
                        ? 'bg-[#FAFAF7] dark:bg-[#111113]'
                        : cartaConfig.welcomeStyle === 'vivid'
                        ? 'bg-zinc-50 dark:bg-[#0F1016]'
                        : 'bg-[#F3F5F9] dark:bg-[#0D0E12]'
                    }`}
                  >
                    <div
                      className={`p-3.5 space-y-2.5 ${
                        cartaConfig.welcomeStyle === 'vivid'
                          ? 'text-white rounded-b-[24px] shadow-md'
                          : cartaConfig.welcomeStyle === 'editorial'
                          ? 'bg-white dark:bg-[#161618] border-b-2 border-zinc-900/10 dark:border-zinc-800'
                          : 'bg-[#F9FAFC] dark:bg-[#121318] border-b border-zinc-200/80 dark:border-zinc-800'
                      }`}
                      style={
                        cartaConfig.welcomeStyle === 'vivid'
                          ? { backgroundColor: primaryColor }
                          : undefined
                      }
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2 min-w-0">
                          <div
                            className={`w-8 h-8 flex items-center justify-center text-xs font-black shrink-0 ${
                              cartaConfig.welcomeStyle === 'editorial'
                                ? 'rounded-md bg-zinc-900 dark:bg-white text-white dark:text-zinc-900'
                                : cartaConfig.welcomeStyle === 'vivid'
                                ? 'rounded-xl bg-white/20 text-white'
                                : 'rounded-xl text-white'
                            }`}
                            style={
                              cartaConfig.welcomeStyle === 'expressive'
                                ? { backgroundColor: primaryColor }
                                : undefined
                            }
                          >
                            {brandName.charAt(0).toUpperCase()}
                          </div>
                          <div className="min-w-0">
                            <p
                              className={`text-xs font-black truncate ${
                                cartaConfig.welcomeStyle === 'vivid'
                                  ? 'text-white'
                                  : 'text-zinc-950 dark:text-white'
                              }`}
                            >
                              {brandName}
                            </p>
                            <p
                              className={`text-[10px] ${
                                cartaConfig.welcomeStyle === 'vivid'
                                  ? 'text-white/85'
                                  : 'text-zinc-500 dark:text-zinc-400'
                              }`}
                            >
                              Sede Principal · Abierto
                            </p>
                          </div>
                        </div>
                        <span
                          className={`px-2 py-1 text-[9px] font-bold inline-flex items-center gap-1 ${
                            cartaConfig.welcomeStyle === 'editorial'
                              ? 'rounded-md border border-zinc-300 dark:border-zinc-700 text-zinc-800 dark:text-zinc-200'
                              : cartaConfig.welcomeStyle === 'vivid'
                              ? 'rounded-full bg-white/20 text-white'
                              : 'rounded-full bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                          }`}
                        >
                          <Truck className="w-3 h-3" /> Delivery
                        </span>
                      </div>

                      <div
                        className={`h-9 px-3 flex items-center gap-2 text-[11px] ${
                          cartaConfig.welcomeStyle === 'editorial'
                            ? 'rounded-md bg-zinc-100 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-700 text-zinc-500'
                            : cartaConfig.welcomeStyle === 'vivid'
                            ? 'rounded-2xl bg-white text-zinc-500 shadow-sm'
                            : 'rounded-full bg-[#E9EDF4] dark:bg-zinc-900 text-zinc-500'
                        }`}
                      >
                        <Search className="w-3.5 h-3.5" />
                        <span>Buscar en la carta...</span>
                      </div>
                    </div>

                    {/* Preview Category Bar */}
                    <div className="px-3 py-2.5 bg-white dark:bg-[#121318] border-b border-zinc-200/70 dark:border-zinc-800 overflow-x-auto">
                      <div className="flex items-center gap-1.5">
                        {previewCategoryList.map((cat, idx) => {
                          const isActive = idx === 0;
                          const useCustomIcon = hasCustomCategoryIconDesign(cat);
                          if (cartaConfig.categoryStyle === 'underline') {
                            return (
                              <span
                                key={cat.id}
                                className={`px-2.5 py-1.5 text-[10px] font-bold whitespace-nowrap border-b-2 inline-flex items-center gap-1 ${
                                  isActive
                                    ? 'text-zinc-950 dark:text-white'
                                    : 'border-transparent text-zinc-500'
                                }`}
                                style={isActive ? { borderColor: primaryColor } : undefined}
                              >
                                {useCustomIcon && <CategoryIconBadge category={cat} alt="" size="xs" />}
                                {cat.name}
                              </span>
                            );
                          }
                          if (cartaConfig.categoryStyle === 'cards-mini') {
                            return (
                              <div
                                key={cat.id}
                                className={`px-2 py-1.5 rounded-xl border flex flex-col items-center gap-1 min-w-[54px] shrink-0 ${
                                  isActive
                                    ? 'text-white border-transparent'
                                    : 'bg-zinc-50 dark:bg-zinc-900 border-zinc-200 dark:border-zinc-800 text-zinc-700 dark:text-zinc-300'
                                }`}
                                style={isActive ? { backgroundColor: primaryColor } : undefined}
                              >
                                {useCustomIcon ? (
                                  <CategoryIconBadge category={cat} alt="" size="sm" className="w-6 h-6 rounded-lg" />
                                ) : cat.image ? (
                                  <img src={cat.image} alt="" className="w-6 h-6 rounded-lg object-cover" />
                                ) : (
                                  <span className="w-6 h-6 rounded-lg bg-black/10 dark:bg-white/10 flex items-center justify-center text-[9px] font-black">
                                    {cat.id === 'all' ? <LayoutGrid className="w-3 h-3" /> : cat.name.charAt(0)}
                                  </span>
                                )}
                                <span className="text-[9px] font-bold truncate max-w-[48px]">
                                  {cat.name}
                                </span>
                              </div>
                            );
                          }
                          if (cartaConfig.categoryStyle === 'pills-solid') {
                            return (
                              <span
                                key={cat.id}
                                className={`px-2.5 py-1 rounded-full text-[10px] font-bold whitespace-nowrap inline-flex items-center gap-1 ${
                                  isActive
                                    ? 'text-white'
                                    : 'bg-zinc-100 dark:bg-zinc-800 text-zinc-600 dark:text-zinc-300'
                                }`}
                                style={isActive ? { backgroundColor: primaryColor } : undefined}
                              >
                                {useCustomIcon && <CategoryIconBadge category={cat} alt="" size="xs" />}
                                {cat.name}
                              </span>
                            );
                          }
                          return (
                            <span
                              key={cat.id}
                              className={`h-8 pl-1 pr-2.5 rounded-full border inline-flex items-center gap-1.5 text-[10px] font-bold whitespace-nowrap shrink-0 ${
                                isActive
                                  ? 'text-white border-transparent'
                                  : 'bg-white dark:bg-zinc-900 border-zinc-200 dark:border-zinc-800 text-zinc-700 dark:text-zinc-300'
                              }`}
                              style={isActive ? { backgroundColor: primaryColor } : undefined}
                            >
                              {useCustomIcon ? (
                                <CategoryIconBadge category={cat} alt="" size="xs" className="w-5 h-5 rounded-full" />
                              ) : cat.image ? (
                                <img src={cat.image} alt="" className="w-5 h-5 rounded-full object-cover" />
                              ) : (
                                <span className="w-5 h-5 rounded-full bg-black/10 dark:bg-white/15 flex items-center justify-center text-[8px]">
                                  {cat.id === 'all' ? <LayoutGrid className="w-2.5 h-2.5" /> : cat.name.charAt(0)}
                                </span>
                              )}
                              {cat.name}
                            </span>
                          );
                        })}
                      </div>
                    </div>

                    {/* Welcome onboarding card mini preview */}
                    <div className="p-3.5 flex-1 flex flex-col justify-center">
                      <div
                        className={`p-3.5 border space-y-2.5 ${
                          cartaConfig.welcomeStyle === 'editorial'
                            ? 'rounded-lg bg-white dark:bg-[#17171A] border-zinc-300 dark:border-zinc-700'
                            : cartaConfig.welcomeStyle === 'vivid'
                            ? 'rounded-2xl bg-white dark:bg-[#171922] border-transparent shadow-md'
                            : 'rounded-[22px] bg-white dark:bg-zinc-900 border-zinc-200/80 dark:border-zinc-800 shadow-xs'
                        }`}
                      >
                        <p className="text-xs font-black text-zinc-950 dark:text-white">
                          ¿Cómo deseas tu pedido?
                        </p>
                        <div className="grid grid-cols-2 gap-2">
                          <div
                            className={`p-2.5 text-center text-[10px] font-bold text-white ${
                              cartaConfig.welcomeStyle === 'editorial'
                                ? 'rounded-md bg-zinc-900 dark:bg-white dark:text-zinc-900'
                                : 'rounded-xl'
                            }`}
                            style={
                              cartaConfig.welcomeStyle !== 'editorial'
                                ? { backgroundColor: primaryColor }
                                : undefined
                            }
                          >
                            Delivery
                          </div>
                          <div
                            className={`p-2.5 text-center text-[10px] font-bold border border-zinc-200 dark:border-zinc-700 text-zinc-800 dark:text-zinc-200 ${
                              cartaConfig.welcomeStyle === 'editorial' ? 'rounded-md' : 'rounded-xl'
                            }`}
                          >
                            Recojo en local
                          </div>
                        </div>
                      </div>
                    </div>
                  </div>
                )}

                {/* Screen 2: Product Card */}
                {previewScreen === 'card' && (
                  <div className="p-3.5 min-h-[390px] grid grid-cols-2 gap-2.5 content-start">
                    {[
                      { name: 'Pizza Artesanal Pepperoni', price: 'S/ 42.90', badge: 'Top Ventas' },
                      { name: 'Combo Familiar 2x1', price: 'S/ 64.90', badge: '-15%' },
                    ].map((item) => {
                      const s = cartaConfig.productCardStyle;
                      return (
                        <div
                          key={item.name}
                          className={`flex flex-col overflow-hidden bg-white dark:bg-[#16181E] border ${
                            s === 'editorial'
                              ? 'rounded-lg border-zinc-300/90 dark:border-zinc-700'
                              : s === 'vivid'
                              ? 'rounded-2xl border-zinc-200/80 dark:border-zinc-800 shadow-md'
                              : 'rounded-[22px] border-zinc-200/75 dark:border-zinc-800 shadow-xs'
                          }`}
                        >
                          <div className={s === 'editorial' ? 'relative' : 'p-1.5 pb-0 relative'}>
                            <div
                              className={`w-full aspect-square bg-gradient-to-br from-amber-100 to-orange-200 dark:from-zinc-800 dark:to-zinc-700 flex items-center justify-center text-2xl ${
                                s === 'editorial'
                                  ? ''
                                  : s === 'vivid'
                                  ? 'rounded-xl'
                                  : 'rounded-[16px]'
                              }`}
                            >
                              🍕
                            </div>
                            <span
                              className={`absolute top-2.5 left-2.5 px-1.5 py-0.5 text-[8px] font-black text-white ${
                                s === 'editorial' ? 'rounded-xs bg-zinc-950' : 'rounded-full'
                              }`}
                              style={s !== 'editorial' ? { backgroundColor: primaryColor } : undefined}
                            >
                              {item.badge}
                            </span>
                          </div>
                          <div className="p-2.5 flex-1 flex flex-col justify-between gap-2">
                            <p className="text-[11px] font-extrabold text-zinc-950 dark:text-white leading-snug">
                              {item.name}
                            </p>
                            <div className="space-y-1.5">
                              <span
                                className={`inline-block text-xs font-black ${
                                  s === 'vivid'
                                    ? 'px-2 py-0.5 rounded-lg text-white'
                                    : 'text-zinc-950 dark:text-white'
                                }`}
                                style={s === 'vivid' ? { backgroundColor: primaryColor } : undefined}
                              >
                                {item.price}
                              </span>
                              <div
                                className={`w-full h-8 text-[10px] font-extrabold flex items-center justify-center gap-1 ${
                                  s === 'editorial'
                                    ? 'rounded-md bg-zinc-950 dark:bg-white text-white dark:text-zinc-950'
                                    : s === 'vivid'
                                    ? 'rounded-xl text-white shadow-sm'
                                    : 'rounded-full text-white'
                                }`}
                                style={s !== 'editorial' ? { backgroundColor: primaryColor } : undefined}
                              >
                                <Plus className="w-3 h-3" /> Elegir
                              </div>
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}

                {/* Screen 3: Product Detail */}
                {previewScreen === 'detail' && (
                  <div className="min-h-[390px] flex flex-col bg-white dark:bg-[#121318]">
                    <div
                      className={`relative h-36 flex items-center justify-center text-5xl ${
                        cartaConfig.productDetailStyle === 'vivid'
                          ? ''
                          : 'bg-gradient-to-br from-amber-100 to-orange-200 dark:from-zinc-800 dark:to-zinc-900'
                      }`}
                      style={
                        cartaConfig.productDetailStyle === 'vivid'
                          ? {
                              background: `linear-gradient(135deg, ${primaryColor}33 0%, ${primaryColor}88 100%)`,
                            }
                          : undefined
                      }
                    >
                      🍕
                      <span
                        className={`absolute top-3 left-3 w-7 h-7 bg-white/95 dark:bg-zinc-900 flex items-center justify-center shadow-sm ${
                          cartaConfig.productDetailStyle === 'editorial' ? 'rounded-md' : 'rounded-full'
                        }`}
                      >
                        <ChevronLeft className="w-4 h-4 text-zinc-900 dark:text-white" />
                      </span>
                      <span
                        className={`absolute top-3 right-3 w-7 h-7 bg-white/95 dark:bg-zinc-900 flex items-center justify-center shadow-sm ${
                          cartaConfig.productDetailStyle === 'editorial' ? 'rounded-md' : 'rounded-full'
                        }`}
                      >
                        <Heart className="w-3.5 h-3.5 text-zinc-700 dark:text-zinc-200" />
                      </span>
                    </div>

                    <div
                      className={`flex-1 p-3.5 bg-white dark:bg-[#121318] space-y-3 ${
                        cartaConfig.productDetailStyle === 'editorial'
                          ? 'border-t-2 border-zinc-900 dark:border-zinc-700'
                          : '-mt-5 rounded-t-[24px] relative z-10 shadow-sm'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <p className="text-xs font-black text-zinc-950 dark:text-white">
                            Pizza Pepperoni Artesanal
                          </p>
                          <p className="text-[10px] text-zinc-500 mt-0.5">
                            Masa madre 48h, mozzarella fior di latte y pepperoni.
                          </p>
                        </div>
                        <span
                          className={`text-xs font-black shrink-0 ${
                            cartaConfig.productDetailStyle === 'vivid'
                              ? 'px-2 py-0.5 rounded-lg text-white'
                              : 'text-zinc-950 dark:text-white'
                          }`}
                          style={
                            cartaConfig.productDetailStyle === 'vivid'
                              ? { backgroundColor: primaryColor }
                              : undefined
                          }
                        >
                          S/ 42.90
                        </span>
                      </div>

                      <div className="space-y-1.5">
                        <p className="text-[10px] font-bold text-zinc-500 uppercase">Tamaño</p>
                        <div className="flex gap-1.5">
                          {['Mediana', 'Familiar', 'XL'].map((sz, i) => (
                            <span
                              key={sz}
                              className={`px-2.5 py-1 text-[10px] font-bold ${
                                cartaConfig.productDetailStyle === 'editorial'
                                  ? i === 1
                                    ? 'rounded-md bg-zinc-950 dark:bg-white text-white dark:text-zinc-950'
                                    : 'rounded-md border border-zinc-300 dark:border-zinc-700 text-zinc-600 dark:text-zinc-300'
                                  : i === 1
                                  ? 'rounded-full text-white'
                                  : 'rounded-full bg-zinc-100 dark:bg-zinc-800 text-zinc-600 dark:text-zinc-300'
                              }`}
                              style={
                                i === 1 && cartaConfig.productDetailStyle !== 'editorial'
                                  ? { backgroundColor: primaryColor }
                                  : undefined
                              }
                            >
                              {sz}
                            </span>
                          ))}
                        </div>
                      </div>
                    </div>

                    <div className="p-3 border-t border-zinc-200/80 dark:border-zinc-800 flex items-center gap-2">
                      <div
                        className={`h-9 px-2 flex items-center gap-2 bg-zinc-100 dark:bg-zinc-800 ${
                          cartaConfig.productDetailStyle === 'editorial' ? 'rounded-md' : 'rounded-full'
                        }`}
                      >
                        <Minus className="w-3 h-3" />
                        <span className="text-xs font-black">1</span>
                        <Plus className="w-3 h-3" />
                      </div>
                      <div
                        className={`flex-1 h-9 px-3 text-[11px] font-black text-white flex items-center justify-between ${
                          cartaConfig.productDetailStyle === 'editorial'
                            ? 'rounded-md bg-zinc-950 dark:bg-white dark:text-zinc-950'
                            : cartaConfig.productDetailStyle === 'vivid'
                            ? 'rounded-xl shadow-md'
                            : 'rounded-full'
                        }`}
                        style={
                          cartaConfig.productDetailStyle !== 'editorial'
                            ? { backgroundColor: primaryColor }
                            : undefined
                        }
                      >
                        <span>Agregar</span>
                        <span>S/ 42.90</span>
                      </div>
                    </div>
                  </div>
                )}

                {/* Screen 4: Checkout */}
                {previewScreen === 'checkout' && (
                  <div className="min-h-[390px] flex flex-col bg-[#F3F5F9] dark:bg-[#0D0E12]">
                    <div
                      className={`px-3.5 py-3 flex items-center justify-between border-b ${
                        cartaConfig.checkoutStyle === 'vivid'
                          ? 'text-white border-transparent'
                          : cartaConfig.checkoutStyle === 'editorial'
                          ? 'bg-white dark:bg-[#161618] border-zinc-300 dark:border-zinc-700'
                          : 'bg-[#F9FAFC] dark:bg-[#121318] border-zinc-200/80 dark:border-zinc-800'
                      }`}
                      style={
                        cartaConfig.checkoutStyle === 'vivid'
                          ? { backgroundColor: primaryColor }
                          : undefined
                      }
                    >
                      <div className="flex items-center gap-2">
                        <ShoppingBag className="w-4 h-4" />
                        <span className="text-xs font-black">Tu Pedido</span>
                      </div>
                      <span className="text-[10px] font-bold opacity-80">Paso 2 de 2</span>
                    </div>

                    <div className="p-3.5 flex-1 space-y-2.5">
                      <div
                        className={`p-3 bg-white dark:bg-[#16181E] border ${
                          cartaConfig.checkoutStyle === 'editorial'
                            ? 'rounded-md border-zinc-300 dark:border-zinc-700'
                            : 'rounded-2xl border-zinc-200/80 dark:border-zinc-800'
                        }`}
                      >
                        <div className="flex items-center justify-between text-xs font-bold text-zinc-900 dark:text-white">
                          <span>1x Pizza Pepperoni</span>
                          <span>S/ 42.90</span>
                        </div>
                        <p className="text-[10px] text-zinc-500 mt-0.5">Familiar · Borde queso</p>
                      </div>

                      <div
                        className={`p-3 bg-white dark:bg-[#16181E] border space-y-1.5 ${
                          cartaConfig.checkoutStyle === 'editorial'
                            ? 'rounded-md border-zinc-300 dark:border-zinc-700'
                            : 'rounded-2xl border-zinc-200/80 dark:border-zinc-800'
                        }`}
                      >
                        <p className="text-[10px] font-bold text-zinc-500 uppercase">Método de pago</p>
                        <div className="grid grid-cols-2 gap-1.5">
                          <span
                            className={`px-2 py-1.5 text-center text-[10px] font-bold border ${
                              cartaConfig.checkoutStyle === 'editorial'
                                ? 'rounded-md border-zinc-900 dark:border-white text-zinc-950 dark:text-white'
                                : 'rounded-xl text-white border-transparent'
                            }`}
                            style={
                              cartaConfig.checkoutStyle !== 'editorial'
                                ? { backgroundColor: primaryColor }
                                : undefined
                            }
                          >
                            Yape / Plin
                          </span>
                          <span
                            className={`px-2 py-1.5 text-center text-[10px] font-bold border border-zinc-200 dark:border-zinc-700 text-zinc-600 dark:text-zinc-300 ${
                              cartaConfig.checkoutStyle === 'editorial' ? 'rounded-md' : 'rounded-xl'
                            }`}
                          >
                            Tarjeta
                          </span>
                        </div>
                      </div>
                    </div>

                    <div className="p-3.5 bg-white dark:bg-[#121318] border-t border-zinc-200/80 dark:border-zinc-800 space-y-2">
                      <div className="flex items-center justify-between text-xs font-black text-zinc-950 dark:text-white">
                        <span>Total</span>
                        <span style={{ color: primaryColor }}>S/ 42.90</span>
                      </div>
                      <div
                        className={`w-full h-10 text-xs font-black text-white flex items-center justify-center ${
                          cartaConfig.checkoutStyle === 'editorial'
                            ? 'rounded-md bg-zinc-950 dark:bg-white dark:text-zinc-950'
                            : cartaConfig.checkoutStyle === 'vivid'
                            ? 'rounded-xl shadow-md'
                            : 'rounded-full'
                        }`}
                        style={
                          cartaConfig.checkoutStyle !== 'editorial'
                            ? { backgroundColor: primaryColor }
                            : undefined
                        }
                      >
                        Confirmar pedido · S/ 42.90
                      </div>
                    </div>
                  </div>
                )}
              </div>
            </div>
          </div>
        </section>

        {/* 3. Estilos de Categoría & Orden de Pestañas */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          {/* Estilos de Categoría */}
          <section className="lg:col-span-6 saas-card p-5 space-y-4">
            <div className="flex items-start justify-between gap-2">
              <div>
                <h3 className="text-sm font-bold text-zinc-950 dark:text-white flex items-center gap-1.5">
                  <Sparkles className="w-4 h-4" style={{ color: primaryColor }} />
                  2. Estilos de Categoría
                </h3>
                <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5">
                  Define cómo se ven las pestañas de categorías en la barra superior de la Carta.
                </p>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {CARTA_CATEGORY_STYLES.map((catStyle) => {
                const isSelected = cartaConfig.categoryStyle === catStyle.id;
                return (
                  <button
                    key={catStyle.id}
                    type="button"
                    onClick={() => handleSelectCategoryStyle(catStyle.id)}
                    className={`text-left p-3.5 rounded-xl border transition-all space-y-2 ${
                      isSelected
                        ? 'bg-zinc-50 dark:bg-zinc-900 border-zinc-900 dark:border-white shadow-xs'
                        : 'bg-white dark:bg-zinc-950 border-zinc-200 dark:border-zinc-800 hover:border-zinc-300 dark:hover:border-zinc-700'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-bold text-zinc-950 dark:text-white">
                        {catStyle.name}
                      </span>
                      <span className="px-1.5 py-0.5 rounded-md text-[9px] font-semibold bg-zinc-100 dark:bg-zinc-800 text-zinc-600 dark:text-zinc-300">
                        {catStyle.badge}
                      </span>
                    </div>
                    <p className="text-[11px] text-zinc-500 dark:text-zinc-400 leading-snug">
                      {catStyle.description}
                    </p>
                  </button>
                );
              })}
            </div>

            <label className="flex items-center justify-between gap-3 pt-3 border-t border-zinc-100 dark:border-zinc-800 cursor-pointer">
              <div>
                <span className="text-xs font-bold text-zinc-900 dark:text-white block">
                  Mostrar pestaña &quot;Todos&quot; al inicio
                </span>
                <span className="text-[11px] text-zinc-500 dark:text-zinc-400">
                  Si se desactiva, la carta abrirá directamente en la primera categoría del orden.
                </span>
              </div>
              <input
                type="checkbox"
                checked={cartaConfig.showAllCategoryTab}
                onChange={(e) => patchCartaConfig({ showAllCategoryTab: e.target.checked })}
                className="w-4 h-4 rounded accent-orange-500 cursor-pointer"
              />
            </label>
          </section>

          {/* Orden de Pestañas de Categorías */}
          <section className="lg:col-span-6 saas-card p-5 space-y-4">
            <div className="flex items-start justify-between gap-2">
              <div>
                <h3 className="text-sm font-bold text-zinc-950 dark:text-white">
                  3. Orden de las Pestañas de Categorías
                </h3>
                <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5">
                  Arrastra o usa las flechas para definir el orden exacto en que aparecen en /carta.
                </p>
              </div>
              <button
                type="button"
                onClick={resetCategoryOrder}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-[11px] font-semibold text-zinc-600 dark:text-zinc-300 bg-zinc-100 dark:bg-zinc-800 hover:bg-zinc-200 dark:hover:bg-zinc-700 transition-colors shrink-0"
              >
                <RotateCcw className="w-3 h-3" />
                Restablecer
              </button>
            </div>

            <div className="space-y-2 max-h-[340px] overflow-y-auto pr-1">
              {orderedCategories.map((cat, idx) => (
                <div
                  key={cat.id}
                  draggable
                  onDragStart={() => setDraggedCatId(cat.id)}
                  onDragOver={(e) => e.preventDefault()}
                  onDrop={() => handleDropCategory(cat.id)}
                  className={`flex items-center justify-between gap-3 p-2.5 rounded-xl border bg-white dark:bg-zinc-950 transition-all ${
                    draggedCatId === cat.id
                      ? 'border-dashed border-zinc-400 opacity-60'
                      : 'border-zinc-200/90 dark:border-zinc-800 hover:border-zinc-300 dark:hover:border-zinc-700'
                  }`}
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <GripVertical className="w-4 h-4 text-zinc-400 cursor-grab shrink-0" />
                    <span className="w-5 h-5 rounded-md bg-zinc-100 dark:bg-zinc-800 text-[10px] font-bold text-zinc-500 dark:text-zinc-400 flex items-center justify-center shrink-0">
                      {idx + 1}
                    </span>
                    {hasCustomCategoryIconDesign(cat) ? (
                      <CategoryIconBadge category={cat} alt={cat.name} size="md" className="shrink-0" />
                    ) : cat.image ? (
                      <img
                        src={cat.image}
                        alt={cat.name}
                        className="w-8 h-8 rounded-lg object-cover border border-zinc-200 dark:border-zinc-800 shrink-0"
                      />
                    ) : (
                      <div className="w-8 h-8 rounded-lg bg-zinc-100 dark:bg-zinc-800 text-xs font-bold text-zinc-600 dark:text-zinc-300 flex items-center justify-center shrink-0">
                        {cat.name.charAt(0).toUpperCase()}
                      </div>
                    )}
                    <div className="min-w-0">
                      <p className="text-xs font-bold text-zinc-900 dark:text-white truncate">
                        {cat.name}
                      </p>
                      <p className="text-[10px] text-zinc-500 dark:text-zinc-400">
                        {cat.count > 0 ? `${cat.count} producto${cat.count === 1 ? '' : 's'}` : `ID: ${cat.id}`}
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      onClick={() => moveCategory(idx, -1)}
                      disabled={idx === 0}
                      className="w-7 h-7 rounded-lg border border-zinc-200 dark:border-zinc-800 flex items-center justify-center text-zinc-600 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800 disabled:opacity-30"
                      aria-label={`Subir ${cat.name}`}
                    >
                      <ArrowUp className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => moveCategory(idx, 1)}
                      disabled={idx === orderedCategories.length - 1}
                      className="w-7 h-7 rounded-lg border border-zinc-200 dark:border-zinc-800 flex items-center justify-center text-zinc-600 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800 disabled:opacity-30"
                      aria-label={`Bajar ${cat.name}`}
                    >
                      <ArrowDown className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </section>
        </div>
      </PermissionGate>
    </div>
  );
};
