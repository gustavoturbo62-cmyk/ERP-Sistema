import React, { useState, useEffect, useRef, useMemo } from 'react';
import {
  Product,
  ProductSizeConfig,
  OrderItem,
  CartSubOptionSelection,
  CartExtra,
  SubOptionChoice,
  SubOptionGroup,
} from '../../types/catalog';
import { useOrderCatalog } from '../../context/OrderCatalogContext';
import { useSettings } from '../../context/SettingsContext';
import {
  resolveExtraPrice,
  resolveProductBasePrice,
  resolveSizePrice,
  resolveSubOptionPriceDelta,
  findMatchingApparelVariant,
  resolveApparelVariantStock,
  resolveApparelUnitPrice,
} from '../../utils/productPricing';
import { toProductSlug, StoreProductDetailVariant } from '../../types/storeBuilder';
import { shareStoreContent, updateDocumentShareMeta } from '../../utils/pwaManager';
import { triggerHaptic } from '../../utils/haptics';
import {
  ArrowLeft,
  ChevronDown,
  Plus,
  Minus,
  Check,
  ChefHat,
  Sparkles,
  FileText,
  ShoppingBag,
  MapPin,
  Share2,
  Shirt,
  Palette,
  Ruler,
  Gift,
  Flame,
  Zap,
  Clock,
  Leaf,
  Waves,
  Hexagon,
  Coffee,
} from 'lucide-react';

const createCartItemId = () => `item-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;

interface StoreProductDetailPageProps {
  product: Product;
  isLightTheme: boolean;
  accentColor: string;
  buttonColor: string;
  buttonTextColor: string;
  autoButtonContrast: boolean;
  branchName: string;
  orderMode: 'delivery' | 'pickup';
  cartCount: number;
  onBackToCatalog: () => void;
  onOpenCart: () => void;
  onAddToCart: (item: OrderItem) => void;
  isPreview?: boolean;
  forceMobileLayout?: boolean;
  previewTenantId?: string;
  pdpVariant?: StoreProductDetailVariant;
}

export const StoreProductDetailPage: React.FC<StoreProductDetailPageProps> = ({
  product,
  isLightTheme,
  accentColor,
  buttonColor,
  buttonTextColor,
  autoButtonContrast,
  branchName,
  orderMode,
  cartCount,
  onBackToCatalog,
  onOpenCart,
  onAddToCart,
  isPreview = false,
  forceMobileLayout = false,
  previewTenantId,
  pdpVariant = 'default',
}) => {
  const isBrasasPdp = pdpVariant === 'brasas_nocturnas';
  const isHutPdp = pdpVariant === 'hut_express';
  const isAtelierPdp = pdpVariant === 'atelier_botanico';
  const isCostaPdp = pdpVariant === 'costa_azul';
  const isColmenaPdp = pdpVariant === 'colmena_dorada';
  const isCafePdp = pdpVariant === 'tostaduria_noir';
  const headingRef = useRef<HTMLHeadingElement>(null);
  const accordionContainerRef = useRef<HTMLDivElement>(null);
  const { products: catalogProducts } = useOrderCatalog();
  const { activeTenant } = useSettings();
  const activeTenantId = previewTenantId ?? activeTenant?.id;

  const isHalfAndHalf = product.productType === 'half_and_half';
  const isApparel = product.productType === 'apparel';

  const [apparelSizeId, setApparelSizeId] = useState<string>(
    () => product.apparelConfig?.sizes.find((s) => s.enabled)?.id || ''
  );
  const [apparelColorId, setApparelColorId] = useState<string>(
    () => product.apparelConfig?.colors.find((c) => c.enabled)?.id || ''
  );
  const [apparelModelId, setApparelModelId] = useState<string>(
    () => product.apparelConfig?.models.find((m) => m.enabled)?.id || ''
  );
  const [apparelGiftWrap, setApparelGiftWrap] = useState(false);
  const [apparelCustomPrintText, setApparelCustomPrintText] = useState('');
  const [showSizeGuide, setShowSizeGuide] = useState(false);
  const availableFlavorPizzas = useMemo(
    () =>
      catalogProducts.filter(
        p => p.category === 'pizzas' && p.productType !== 'half_and_half' && p.isAvailable
      ),
    [catalogProducts]
  );

  const [firstHalfId, setFirstHalfId] = useState<string>(() => availableFlavorPizzas[0]?.id || '');
  const [secondHalfId, setSecondHalfId] = useState<string>(
    () => availableFlavorPizzas[1]?.id || availableFlavorPizzas[0]?.id || ''
  );

  const [selectedSize, setSelectedSize] = useState<ProductSizeConfig | null>(() => {
    if (product.hasSizes && product.sizes.length > 0) {
      return (
        product.sizes.find(s => s.isDefault && s.enabled) ||
        product.sizes.find(s => s.enabled) ||
        product.sizes[0]
      );
    }
    return null;
  });

  const [selectedSubOptions, setSelectedSubOptions] = useState<Record<string, string>>(() => {
    const initial: Record<string, string> = {};
    (product.subOptions || []).forEach(group => {
      const visibleChoices = (group.choices || []).filter(c => !c.hidden);
      if (group.enabled !== false && visibleChoices.length > 0) {
        const hasMultiple = visibleChoices.some(c => c.isMultiple);
        const isGroupMulti = Boolean(group.maxSelection && group.maxSelection > 1);
        if (!hasMultiple && !isGroupMulti) {
          const def = visibleChoices.find(c => c.isDefault || c.isIncluded) || visibleChoices[0];
          if (def) initial[group.id] = def.id;
        }
      }
    });
    return initial;
  });

  const [selectedSubOptionsMulti, setSelectedSubOptionsMulti] = useState<Record<string, string[]>>(() => {
    const initial: Record<string, string[]> = {};
    (product.subOptions || []).forEach(group => {
      const visibleChoices = (group.choices || []).filter(c => !c.hidden);
      if (group.enabled !== false && visibleChoices.length > 0 && group.maxSelection && group.maxSelection > 1) {
        const defaults = visibleChoices
          .filter(c => !c.isMultiple && (c.isDefault || c.isIncluded))
          .slice(0, group.maxSelection)
          .map(c => c.id);
        if (defaults.length > 0) {
          initial[group.id] = defaults;
        }
      }
    });
    return initial;
  });

  const [subOptionQuantities, setSubOptionQuantities] = useState<Record<string, number>>(() => {
    const initial: Record<string, number> = {};
    (product.subOptions || []).forEach(group => {
      if (group.enabled !== false && group.choices) {
        group.choices.filter(c => !c.hidden).forEach(choice => {
          if (choice.isMultiple) {
            initial[choice.id] = (choice.isIncluded || choice.isDefault)
              ? Math.max(1, choice.freeQuantity || 1)
              : 0;
          }
        });
      }
    });
    return initial;
  });

  const [selectedNestedChoices, setSelectedNestedChoices] = useState<Record<string, string[]>>({});
  const [nestedChoiceQuantities, setNestedChoiceQuantities] = useState<Record<string, number>>({});

  const isSingleChoiceSelected = (group: SubOptionGroup, choiceId: string) => {
    if (group.maxSelection && group.maxSelection > 1) {
      return (selectedSubOptionsMulti[group.id] || []).includes(choiceId);
    }
    return selectedSubOptions[group.id] === choiceId;
  };

  const getGroupTotalSelected = (group: SubOptionGroup) => {
    return (group.choices || []).reduce((sum, c) => {
      if (c.isMultiple) return sum + (subOptionQuantities[c.id] || 0);
      return sum + (isSingleChoiceSelected(group, c.id) ? 1 : 0);
    }, 0);
  };

  const handleSelectSingleChoice = (group: SubOptionGroup, choiceId: string) => {
    if (group.maxSelection && group.maxSelection > 1) {
      const curList = selectedSubOptionsMulti[group.id] || [];
      if (curList.includes(choiceId)) {
        const targetChoice = (group.choices || []).find(c => c.id === choiceId);
        if (targetChoice?.isIncluded) return;
        setSelectedSubOptionsMulti(prev => ({
          ...prev,
          [group.id]: curList.filter(id => id !== choiceId),
        }));
        return;
      }
      const curTotal = getGroupTotalSelected(group);
      if (curTotal >= group.maxSelection) return;
      setSelectedSubOptionsMulti(prev => ({
        ...prev,
        [group.id]: [...curList, choiceId],
      }));
      return;
    }

    setSelectedSubOptions(prev => ({
      ...prev,
      [group.id]: choiceId,
    }));
  };

  const handleUpdateNestedQty = (
    choice: SubOptionChoice,
    nest: { id: string; maxQty?: number },
    delta: number
  ) => {
    const key = `${choice.id}::${nest.id}`;
    const curQty = nestedChoiceQuantities[key] || 0;
    const nextQty = Math.max(0, curQty + delta);

    if (delta > 0) {
      const maxPerNest = nest.maxQty && nest.maxQty > 0 ? nest.maxQty : 99;
      if (nextQty > maxPerNest) return;

      if (choice.subExtrasLimit && choice.subExtrasLimit > 0) {
        const curNestedIds = selectedNestedChoices[choice.id] || [];
        const totalNested = (choice.nestedChoices || []).reduce((sum, n) => {
          if (n.isMultiple) return sum + (nestedChoiceQuantities[`${choice.id}::${n.id}`] || 0);
          return sum + (curNestedIds.includes(n.id) ? 1 : 0);
        }, 0);
        if (totalNested >= choice.subExtrasLimit) return;
      }
    }

    setNestedChoiceQuantities(prev => ({
      ...prev,
      [key]: nextQty,
    }));
  };

  const handleUpdateChoiceQty = (
    groupId: string,
    choice: SubOptionChoice,
    delta: number
  ) => {
    const group = (product.subOptions || []).find(g => g.id === groupId);
    const curQty = subOptionQuantities[choice.id] || 0;
    const minQty = choice.isIncluded ? Math.max(1, choice.freeQuantity || 1) : 0;
    const nextQty = Math.max(minQty, curQty + delta);

    if (delta > 0) {
      const maxPerChoice = choice.maxQuantity && choice.maxQuantity > 0 ? choice.maxQuantity : 99;
      if (nextQty > maxPerChoice) return;

      if (group && group.maxSelection && group.maxSelection > 0) {
        const curGroupTotal = getGroupTotalSelected(group);
        if (curGroupTotal >= group.maxSelection) return;
      }
    }

    setSubOptionQuantities(prev => ({
      ...prev,
      [choice.id]: nextQty,
    }));
  };

  const [selectedExtras, setSelectedExtras] = useState<Record<string, boolean>>(() => {
    const initial: Record<string, boolean> = {};
    (product.allowedExtras || []).forEach(e => {
      if (e.enabled !== false && e.isIncluded) {
        initial[e.id] = true;
      }
    });
    return initial;
  });
  const [notes, setNotes] = useState('');
  const [quantity, setQuantity] = useState(1);
  const [allExpanded, setAllExpanded] = useState(true);

  // Route programmatic focus to heading on entry for accessibility after View Transition
  useEffect(() => {
    if (isPreview) return;
    headingRef.current?.focus({ preventScroll: true });
    window.scrollTo({ top: 0 });
  }, [product.id, isPreview]);

  // Sync Expand/Collapse All button state when individual <details> toggle
  const syncExpandAllState = () => {
    const container = accordionContainerRef.current;
    if (!container) return;
    const detailsList = Array.from(container.querySelectorAll(':scope > details')) as HTMLDetailsElement[];
    if (detailsList.length === 0) return;
    setAllExpanded(detailsList.every(d => d.open));
  };

  const handleToggleAllAccordions = () => {
    const container = accordionContainerRef.current;
    if (!container) return;
    const nextOpen = !allExpanded;
    const detailsList = Array.from(container.querySelectorAll(':scope > details')) as HTMLDetailsElement[];
    detailsList.forEach(d => {
      d.open = nextOpen;
    });
    setAllExpanded(nextOpen);
  };

  const resolveFlavorSizePrice = (flavor: Product | undefined, size: ProductSizeConfig | null): number => {
    if (!flavor) return size ? resolveSizePrice(product, size, activeTenantId) : resolveProductBasePrice(product, activeTenantId);
    if (!size) return resolveProductBasePrice(flavor, activeTenantId);
    const matched =
      flavor.sizes.find(s => s.id === size.id) ||
      flavor.sizes.find(s => s.name.toLowerCase() === size.name.toLowerCase());
    return matched ? resolveSizePrice(flavor, matched, activeTenantId) : resolveSizePrice(product, size, activeTenantId);
  };

  const firstHalfPizza = availableFlavorPizzas.find(p => p.id === firstHalfId) || availableFlavorPizzas[0];
  const secondHalfPizza =
    availableFlavorPizzas.find(p => p.id === secondHalfId) ||
    availableFlavorPizzas[1] ||
    availableFlavorPizzas[0];

  const matchedApparelVariant = isApparel
    ? findMatchingApparelVariant(product.apparelConfig, apparelSizeId, apparelColorId, apparelModelId)
    : undefined;
  const matchedApparelStock = isApparel
    ? resolveApparelVariantStock(matchedApparelVariant, activeTenantId)
    : undefined;
  const selectedApparelColor = isApparel
    ? product.apparelConfig?.colors.find(c => c.id === apparelColorId)
    : undefined;

  // Price computation (Half & Half uses the highest flavor price for the chosen size)
  const basePrice = isApparel
    ? resolveApparelUnitPrice(product, activeTenantId, {
        sizeId: apparelSizeId,
        colorId: apparelColorId,
        modelId: apparelModelId,
        giftWrap: apparelGiftWrap,
        customPrint: Boolean(apparelCustomPrintText.trim()),
      })
    : isHalfAndHalf && firstHalfPizza && secondHalfPizza
      ? Math.max(
          resolveFlavorSizePrice(firstHalfPizza, selectedSize),
          resolveFlavorSizePrice(secondHalfPizza, selectedSize)
        )
      : selectedSize
      ? resolveSizePrice(product, selectedSize, activeTenantId)
      : resolveProductBasePrice(product, activeTenantId);

  let subOptionsDelta = 0;
  (product.subOptions || []).forEach(group => {
    if (group.enabled === false) return;

    (group.choices || []).forEach(choice => {
      let isChoiceActive = false;

      if (choice.isMultiple) {
        const qty = subOptionQuantities[choice.id] || 0;
        if (qty > 0) {
          isChoiceActive = true;
          const freeQty = choice.isIncluded
            ? Math.max(1, choice.freeQuantity || 1)
            : (choice.freeQuantity || 0);
          const billableQty = Math.max(0, qty - freeQty);
          subOptionsDelta += billableQty * (choice.priceDelta || 0);
        }
      } else {
        if (isSingleChoiceSelected(group, choice.id)) {
          isChoiceActive = true;
          if (!choice.isIncluded) {
            subOptionsDelta += choice.priceDelta || 0;
          }
        }
      }

      if (isChoiceActive) {
        const nestedSelected = selectedNestedChoices[choice.id] || [];
        (choice.nestedChoices || []).forEach(nest => {
          if (nest.isMultiple) {
            const nestQty = nestedChoiceQuantities[`${choice.id}::${nest.id}`] || 0;
            if (nestQty > 0) {
              subOptionsDelta += nestQty * (nest.priceDelta || 0);
            }
          } else if (nestedSelected.includes(nest.id)) {
            subOptionsDelta += nest.priceDelta || 0;
          }
        });
      }
    });
  });

  const enabledExtras = (product.allowedExtras || []).filter(e => e.enabled !== false);
  let extrasTotal = 0;
  let selectedExtrasCount = 0;
  enabledExtras.forEach(extra => {
    if (selectedExtras[extra.id]) {
      const cost = resolveExtraPrice(product, extra, 1, activeTenantId);
      extrasTotal += cost;
      selectedExtrasCount += 1;
    }
  });

  const unitPrice = basePrice + subOptionsDelta + extrasTotal;
  const totalPrice = unitPrice * quantity;

  const selectionValidation = useMemo(() => {
    if (isHalfAndHalf && (!firstHalfPizza || !secondHalfPizza)) {
      return { valid: false, reason: 'Elige las 2 mitades de tu pizza' };
    }

    for (const group of product.subOptions || []) {
      if (group.enabled === false || !group.choices || group.choices.length === 0) continue;

      const groupTotal = getGroupTotalSelected(group);

      if (group.required) {
        if (group.maxSelection && group.maxSelection > 1) {
          const hasMultiChoice = group.choices.some(c => c.isMultiple);
          const requiredCount = hasMultiChoice
            ? group.maxSelection
            : Math.min(group.maxSelection, group.choices.length);
          if (groupTotal < requiredCount) {
            return {
              valid: false,
              reason: `Elige ${requiredCount} opciones en "${group.name}" (${groupTotal}/${requiredCount})`,
            };
          }
        } else if (groupTotal === 0) {
          return { valid: false, reason: `Elige una opción en "${group.name}"` };
        }
      }

      if (group.maxSelection && group.maxSelection > 0 && groupTotal > group.maxSelection) {
        return {
          valid: false,
          reason: `Máximo ${group.maxSelection} opciones en "${group.name}"`,
        };
      }

      for (const choice of group.choices) {
        const isChoiceActive = choice.isMultiple
          ? (subOptionQuantities[choice.id] || 0) > 0
          : isSingleChoiceSelected(group, choice.id);

        if (!isChoiceActive || !choice.nestedChoices || choice.nestedChoices.length === 0) {
          continue;
        }

        const subLimit = choice.subExtrasLimit && choice.subExtrasLimit > 0 ? choice.subExtrasLimit : 0;
        if (subLimit > 0) {
          const hasMultiNested = choice.nestedChoices.some(n => n.isMultiple);
          const requiredCount = hasMultiNested
            ? subLimit
            : Math.min(subLimit, choice.nestedChoices.length);
          const curNestedIds = selectedNestedChoices[choice.id] || [];
          const nestedCount = choice.nestedChoices.reduce((sum, n) => {
            if (n.isMultiple) return sum + (nestedChoiceQuantities[`${choice.id}::${n.id}`] || 0);
            return sum + (curNestedIds.includes(n.id) ? 1 : 0);
          }, 0);
          if (nestedCount !== requiredCount) {
            return {
              valid: false,
              reason: `Elige ${requiredCount} sub-opciones en "${choice.name}" (${nestedCount}/${requiredCount})`,
            };
          }
        }
      }
    }

    return { valid: true, reason: '' };
  }, [
    firstHalfPizza,
    isHalfAndHalf,
    nestedChoiceQuantities,
    product.subOptions,
    secondHalfPizza,
    selectedNestedChoices,
    selectedSubOptions,
    selectedSubOptionsMulti,
    subOptionQuantities,
  ]);

  const handleAdd = () => {
    if (!selectionValidation.valid) return;
    const subOptionsList: CartSubOptionSelection[] = [];
    (product.subOptions || []).forEach(group => {
      if (group.enabled === false) return;

      (group.choices || []).forEach(choice => {
        const nestedSelected = selectedNestedChoices[choice.id] || [];
        let nestedPriceDelta = 0;
        const nestedNames: string[] = [];
        (choice.nestedChoices || []).forEach(n => {
          if (n.isMultiple) {
            const nq = nestedChoiceQuantities[`${choice.id}::${n.id}`] || 0;
            if (nq > 0) {
              nestedNames.push(nq > 1 ? `${n.name} x${nq}` : n.name);
              nestedPriceDelta += nq * (n.priceDelta || 0);
            }
          } else if (nestedSelected.includes(n.id)) {
            nestedNames.push(n.name);
            nestedPriceDelta += n.priceDelta || 0;
          }
        });

        if (choice.isMultiple) {
          const minIncludedQty = choice.isIncluded ? Math.max(1, choice.freeQuantity || 1) : 0;
          const qty = Math.max(minIncludedQty, subOptionQuantities[choice.id] || 0);
          if (qty > 0) {
            const freeQty = choice.isIncluded
              ? Math.max(1, choice.freeQuantity || 1)
              : (choice.freeQuantity || 0);
            const billableQty = Math.max(0, qty - freeQty);
            const totalChoicePrice = billableQty * (choice.priceDelta || 0) + nestedPriceDelta;

            const baseChoiceName =
              nestedNames.length > 0 ? `${choice.name} (${nestedNames.join(', ')})` : choice.name;
            let choiceName = choice.name;
            if (qty > 1) {
              choiceName += ` (x${qty})`;
            }
            if (nestedNames.length > 0) {
              choiceName += ` (${nestedNames.join(', ')})`;
            }

            subOptionsList.push({
              groupId: group.id,
              groupName: group.name,
              choiceId: choice.id,
              choiceName,
              baseChoiceName,
              priceDelta: totalChoicePrice,
              quantity: qty,
              ...(choice.isIncluded ? { isIncluded: true, includedQuantity: freeQty } : {}),
              ...(group.required ? { isRequiredGroup: true } : {}),
            });
          }
        } else {
          if (choice.isIncluded || isSingleChoiceSelected(group, choice.id)) {
            let fullChoiceName = choice.name;
            if (nestedNames.length > 0) {
              fullChoiceName += ` (${nestedNames.join(', ')})`;
            }

            subOptionsList.push({
              groupId: group.id,
              groupName: group.name,
              choiceId: choice.id,
              choiceName: fullChoiceName,
              baseChoiceName: fullChoiceName,
              priceDelta: (choice.isIncluded ? 0 : (choice.priceDelta || 0)) + nestedPriceDelta,
              quantity: 1,
              ...(choice.isIncluded ? { isIncluded: true, includedQuantity: 1 } : {}),
              ...(group.required ? { isRequiredGroup: true } : {}),
            });
          }
        }
      });
    });

    const extrasList: CartExtra[] = [];
    enabledExtras.forEach(extra => {
      if (extra.isIncluded || selectedExtras[extra.id]) {
        extrasList.push({
          id: extra.id,
          name: extra.name,
          price: extra.isIncluded ? 0 : resolveExtraPrice(product, extra, 1, activeTenantId),
          quantity: 1,
          ...(extra.isIncluded ? { isIncluded: true, includedQuantity: 1 } : {}),
        });
      }
    });

    const apparelCfg = product.apparelConfig;
    const selAppSize = apparelCfg?.sizes.find(s => s.id === apparelSizeId);
    const selAppColor = apparelCfg?.colors.find(c => c.id === apparelColorId);
    const selAppModel = apparelCfg?.models.find(m => m.id === apparelModelId);

    if (isApparel && apparelCfg) {
      if (selAppModel) {
        subOptionsList.push({
          groupId: 'apparel-model',
          groupName: 'Modelo',
          choiceId: selAppModel.id,
          choiceName: selAppModel.name,
          priceDelta: selAppModel.priceDelta || 0,
        });
      }
      if (selAppColor) {
        subOptionsList.push({
          groupId: 'apparel-color',
          groupName: 'Color',
          choiceId: selAppColor.id,
          choiceName: selAppColor.name,
          priceDelta: selAppColor.priceDelta || 0,
        });
      }
      if (selAppSize) {
        subOptionsList.push({
          groupId: 'apparel-size',
          groupName: 'Talla',
          choiceId: selAppSize.id,
          choiceName: selAppSize.name,
          priceDelta: selAppSize.priceDelta || 0,
        });
      }
      if (apparelGiftWrap && apparelCfg.allowGiftWrap) {
        subOptionsList.push({
          groupId: 'apparel-giftwrap',
          groupName: 'Empaque',
          choiceId: 'gift-wrap',
          choiceName: 'Empaque de regalo',
          priceDelta: apparelCfg.giftWrapPrice || 0,
        });
      }
      if (apparelCustomPrintText.trim() && apparelCfg.allowCustomPrint) {
        subOptionsList.push({
          groupId: 'apparel-customprint',
          groupName: apparelCfg.customPrintLabel || 'Personalización',
          choiceId: 'custom-print',
          choiceName: apparelCustomPrintText.trim(),
          priceDelta: apparelCfg.customPrintPrice || 0,
        });
      }
    }

    const item: OrderItem = {
      itemId: createCartItemId(),
      productId: product.id,
      productName: product.name,
      productImage:
        isApparel && selAppColor?.imageUrl
          ? selAppColor.imageUrl
          : isHalfAndHalf && firstHalfPizza
          ? firstHalfPizza.imageUrl
          : product.imageUrl,
      halfAndHalf:
        isHalfAndHalf && firstHalfPizza && secondHalfPizza
          ? {
              firstHalfId: firstHalfPizza.id,
              firstHalfName: firstHalfPizza.name,
              firstHalfImage: firstHalfPizza.imageUrl,
              secondHalfId: secondHalfPizza.id,
              secondHalfName: secondHalfPizza.name,
              secondHalfImage: secondHalfPizza.imageUrl,
            }
          : undefined,
      apparelSelection: isApparel
        ? {
            sizeId: selAppSize?.id,
            sizeName: selAppSize?.name,
            colorId: selAppColor?.id,
            colorName: selAppColor?.name,
            colorHex: selAppColor?.hex,
            modelId: selAppModel?.id,
            modelName: selAppModel?.name,
            variantId: matchedApparelVariant?.id,
            variantSku: matchedApparelVariant?.sku,
            giftWrap: apparelGiftWrap || undefined,
            customPrintText: apparelCustomPrintText.trim() || undefined,
          }
        : undefined,
      size: selectedSize
        ? {
            id: selectedSize.id,
            name: selectedSize.name,
            slices: selectedSize.slices,
            price: basePrice,
          }
        : undefined,
      subOptions: subOptionsList,
      extras: extrasList,
      notes: notes.trim() || undefined,
      unitPrice,
      quantity,
      totalPrice,
    };

    onAddToCart(item);
    if (!isPreview) {
      onBackToCatalog();
    }
  };

  const shareDisplayPrice = useMemo(() => {
    if (product.productType !== 'apparel' && product.hasSizes && Array.isArray(product.sizes) && product.sizes.length > 0) {
      return resolveSizePrice(product, product.sizes[0], activeTenantId);
    }
    return resolveProductBasePrice(product, activeTenantId);
  }, [product, activeTenantId]);

  useEffect(() => {
    if (isPreview) return;
    const slug = toProductSlug(product.name);
    const shareUrl = `${window.location.origin}/producto/${slug}`;
    updateDocumentShareMeta({
      title: `${product.name} — S/ ${shareDisplayPrice.toFixed(2)} | ${branchName}`,
      description: product.description || `Pide ${product.name} en ${branchName}.`,
      image: product.imageUrl || undefined,
      url: shareUrl,
      type: 'product',
    });
  }, [product.id, product.name, shareDisplayPrice, product.description, product.imageUrl, branchName, isPreview]);

  const handleShareProduct = async () => {
    const slug = toProductSlug(product.name);
    const shareUrl = `${window.location.origin}/producto/${slug}`;
    await shareStoreContent({
      title: `${product.name} — S/ ${shareDisplayPrice.toFixed(2)}`,
      text: `Pide ${product.name} (S/ ${shareDisplayPrice.toFixed(2)}) en ${branchName}`,
      url: shareUrl,
    });
  };

  const categoryLabel = useMemo(() => {
    if (product.category === 'pizzas') return 'PIZZAS CLÁSICAS';
    if (product.category === 'combos') return 'COMBOS & PROMOS';
    if (product.category === 'entradas') return 'ENTRADAS & ALITAS';
    if (product.category === 'bebidas') return 'BEBIDAS HELADAS';
    return (product.category || 'CARTA').toUpperCase();
  }, [product.category]);

  const buttonVars = {
    '--store-btn-bg': buttonColor,
    '--store-btn-fg': buttonTextColor,
  } as React.CSSProperties;

  return (
    <div
      style={{
        ...buttonVars,
        ...(isBrasasPdp || isCafePdp ? { colorScheme: 'dark' as const } : {}),
      }}
      className={`${isPreview ? 'min-h-full pb-0' : 'min-h-dvh pb-28'} w-full max-w-full overflow-x-clip flex flex-col ${
        isBrasasPdp
          ? 'bg-[#09090d] text-zinc-100'
          : isCafePdp
          ? 'bg-[#120E0C] text-[#F5EDE4]'
          : isAtelierPdp
          ? 'bg-[#F8F5EE] text-[#1F241F]'
          : isColmenaPdp
          ? 'bg-[#FBF7EE] text-[#2C1D0E]'
          : isCostaPdp
          ? 'bg-[#F4F8FB] text-[#0A2540]'
          : isHutPdp
          ? 'bg-[#f6f6f8] text-zinc-900'
          : isLightTheme
          ? 'bg-zinc-50 text-zinc-900'
          : 'bg-neutral-950 text-neutral-100'
      }`}
    >
      {/* App-Style Top Navigation Bar — Distinct per Theme */}
      <div
        style={isHutPdp ? { backgroundColor: accentColor || '#C8102E' } : undefined}
        className={`sticky top-0 z-30 border-b relative ${forceMobileLayout ? 'px-3 py-2.5' : 'px-4 py-3'} ${
          isBrasasPdp
            ? 'bg-[#09090d]/92 backdrop-blur-xl border-white/[0.08] text-zinc-100'
            : isCafePdp
            ? 'bg-[#120E0C]/95 backdrop-blur-xl border-[#C47A44]/25 text-[#E6D5C3]'
            : isAtelierPdp
            ? 'bg-[#F8F5EE]/95 backdrop-blur-md border-[#DDD5C7] text-[#1F241F]'
            : isColmenaPdp
            ? 'bg-[#FBF7EE]/95 backdrop-blur-md border-[#E8D8BA] text-[#2C1D0E]'
            : isCostaPdp
            ? 'bg-white/95 backdrop-blur-md border-sky-200/80 text-[#0A2540] shadow-xs'
            : isHutPdp
            ? 'border-black/10 text-white shadow-md'
            : isLightTheme
            ? 'bg-white border-zinc-200 text-zinc-900 shadow-xs'
            : 'bg-neutral-950 border-neutral-800 text-neutral-100'
        }`}
      >
        {isCostaPdp && (
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-0 top-0 h-1"
            style={{
              background: `linear-gradient(90deg, ${accentColor || '#0F4C81'} 0%, #0284C7 65%, #FF6B57 100%)`,
            }}
          />
        )}
        {isBrasasPdp && (
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-0 bottom-0 h-px"
            style={{
              background: `linear-gradient(90deg, transparent 0%, ${accentColor}77 50%, transparent 100%)`,
            }}
          />
        )}
        <div className="max-w-6xl mx-auto flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={onBackToCatalog}
            style={{ touchAction: 'manipulation' }}
            className={`inline-flex items-center gap-1.5 ${
              forceMobileLayout ? 'px-3 py-1.5 text-xs' : 'px-3.5 py-2 text-xs sm:text-sm'
            } ${
              isHutPdp || isAtelierPdp || isCostaPdp || isColmenaPdp || isCafePdp ? 'rounded-full' : 'rounded-2xl'
            } font-bold border active:scale-[0.97] transition-transform whitespace-nowrap shrink-0 ${
              isBrasasPdp
                ? 'bg-white/[0.06] border-white/[0.1] text-zinc-100 hover:bg-white/[0.12]'
                : isCafePdp
                ? 'bg-[#1B1512] border-[#2E241E] text-[#E6D5C3] hover:bg-[#241C18]'
                : isAtelierPdp
                ? 'bg-[#EFE9DC] border-[#DDD5C7] text-[#1F241F] hover:bg-[#E7DFCE]'
                : isColmenaPdp
                ? 'bg-[#F5EBDA] border-[#E8D8BA] text-[#2C1D0E] hover:bg-[#EFE0C5]'
                : isCostaPdp
                ? 'bg-[#EAF3FA] border-sky-200 text-[#0F4C81] hover:bg-[#DCEBFA]'
                : isHutPdp
                ? 'bg-white/15 border-white/25 text-white hover:bg-white/25'
                : isLightTheme
                ? 'bg-zinc-100 border-zinc-200 text-zinc-800 hover:bg-zinc-200'
                : 'bg-neutral-900 border-neutral-800 text-neutral-100 hover:bg-neutral-800'
            }`}
          >
            <ArrowLeft className="w-4 h-4" />
            <span>Volver a la Carta</span>
          </button>

          <div className="flex items-center gap-2">
            {!forceMobileLayout && (
              <span
                className={`hidden sm:inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-[11px] font-bold border ${
                  isBrasasPdp
                    ? 'bg-[#12131a] border-white/[0.09] text-zinc-300'
                    : isHutPdp
                    ? 'bg-black/20 border-white/15 text-white'
                    : isLightTheme
                    ? 'bg-zinc-100 border-zinc-200 text-zinc-700'
                    : 'bg-neutral-900 border-neutral-800 text-neutral-300'
                }`}
              >
                <MapPin className="w-3.5 h-3.5" style={{ color: isHutPdp ? '#ffffff' : accentColor }} />
                <span className="truncate max-w-[160px]">{branchName}</span>
                <span>•</span>
                <span>{orderMode === 'delivery' ? 'Delivery' : 'Para Llevar'}</span>
              </span>
            )}

            <button
              type="button"
              onClick={onOpenCart}
              data-auto-contrast={autoButtonContrast ? 'true' : 'false'}
              className={`${
                isHutPdp
                  ? 'bg-white text-zinc-950 hover:bg-zinc-100 rounded-full'
                  : 'store-btn-solid rounded-2xl'
              } relative inline-flex items-center gap-1.5 px-3 py-1.5 sm:px-3.5 sm:py-2 text-xs font-black active:scale-[0.97] transition-transform whitespace-nowrap shrink-0 shadow-xs`}
            >
              <ShoppingBag className="w-4 h-4" style={isHutPdp ? { color: accentColor } : undefined} />
              <span>Pedido</span>
              {cartCount > 0 && (
                <span
                  className={`px-1.5 py-0.5 rounded-full text-[10px] font-black ${
                    isHutPdp ? 'bg-red-600 text-white' : 'bg-black/20'
                  }`}
                >
                  {cartCount}
                </span>
              )}
            </button>
          </div>
        </div>
      </div>

      {/* Product Slug Page Main Content — Distinct Architecture per Theme */}
      <main
        className={`max-w-6xl mx-auto w-full flex-1 ${
          forceMobileLayout ? 'px-3.5 pt-4 pb-6' : 'px-4 sm:px-6 pt-6 pb-8'
        }`}
      >
        <div
          className={
            forceMobileLayout
              ? 'grid grid-cols-1 gap-5 items-start'
              : 'grid grid-cols-1 lg:grid-cols-12 gap-8 items-start'
          }
        >
          {/* Left Column: Product Hero Image (Sticky on Desktop, Full-Width Top on Mobile) */}
          <div
            className={
              forceMobileLayout
                ? 'space-y-3'
                : isBrasasPdp
                ? 'lg:col-span-6 lg:sticky lg:top-20 space-y-4'
                : isHutPdp
                ? 'lg:col-span-5 lg:order-2 lg:sticky lg:top-20 space-y-3'
                : 'lg:col-span-5 lg:sticky lg:top-20 space-y-4'
            }
          >
            <div
              style={
                isBrasasPdp
                  ? { boxShadow: `0 22px 48px -22px ${accentColor}45` }
                  : undefined
              }
              className={`relative overflow-hidden border aspect-square ${
                isBrasasPdp
                  ? 'rounded-[28px] bg-[#111218] border-amber-500/25'
                  : isCafePdp
                  ? 'rounded-[28px] bg-[#181310] border-[#C47A44]/35 shadow-[0_20px_42px_-20px_rgba(196,122,68,0.35)]'
                  : isAtelierPdp
                  ? 'rounded-[32px] bg-[#FFFDF8] border-[#E5DEC9] ring-4 ring-[#EFE9DC] shadow-sm'
                  : isColmenaPdp
                  ? 'rounded-[30px] bg-[#FFFDF7] border-[#E8D8BA] shadow-[0_18px_38px_-18px_rgba(201,122,22,0.32)]'
                  : isCostaPdp
                  ? 'rounded-3xl bg-white border-sky-200/80 shadow-[0_18px_40px_-20px_rgba(15,76,129,0.28)]'
                  : isHutPdp
                  ? 'rounded-2xl bg-white border-zinc-200 shadow-md'
                  : isLightTheme
                  ? 'rounded-3xl bg-zinc-100 border-zinc-200/90 shadow-sm'
                  : 'rounded-3xl bg-neutral-900 border-neutral-800 shadow-sm'
              }`}
            >
              {isHalfAndHalf && firstHalfPizza && secondHalfPizza ? (
                <div className="w-full h-full grid grid-cols-2 relative" style={{ viewTransitionName: 'store-product-hero' }}>
                  <div className="relative h-full overflow-hidden border-r-2 border-white">
                    <img
                      src={firstHalfPizza.imageUrl}
                      alt={firstHalfPizza.name}
                      className="w-full h-full object-cover"
                    />
                    <span className="absolute bottom-3 left-3 right-2 px-2.5 py-1 rounded-xl bg-zinc-950/85 text-white text-[10px] font-black truncate">
                      1/2 {firstHalfPizza.name}
                    </span>
                  </div>
                  <div className="relative h-full overflow-hidden border-l-2 border-white">
                    <img
                      src={secondHalfPizza.imageUrl}
                      alt={secondHalfPizza.name}
                      className="w-full h-full object-cover"
                    />
                    <span className="absolute bottom-3 left-2 right-3 px-2.5 py-1 rounded-xl bg-zinc-950/85 text-white text-[10px] font-black truncate">
                      1/2 {secondHalfPizza.name}
                    </span>
                  </div>
                </div>
              ) : (
                <img
                  src={product.imageUrl}
                  alt={product.name}
                  style={{ viewTransitionName: 'store-product-hero' }}
                  className="w-full h-full object-cover"
                />
              )}

              {/* Floating Top-Left Category Tag */}
              <span
                className={`absolute top-3.5 left-3.5 px-3 py-1.5 rounded-full text-xs font-black uppercase tracking-wider backdrop-blur-md shadow-md flex items-center gap-1.5 border ${
                  isLightTheme
                    ? 'bg-white/95 text-zinc-900 border-zinc-200/90'
                    : 'bg-neutral-900/95 text-white border-neutral-700'
                }`}
              >
                <span className="w-2 h-2 rounded-full bg-red-600 shrink-0" />
                <span>{categoryLabel}</span>
              </span>

              {/* Floating Top-Right Share Button */}
              <button
                type="button"
                onClick={handleShareProduct}
                aria-label="Compartir enlace del producto"
                title="Compartir o copiar enlace"
                className={`absolute top-3.5 right-3.5 w-9 h-9 rounded-full backdrop-blur-md hover:text-red-600 shadow-md flex items-center justify-center transition-transform active:scale-90 border ${
                  isLightTheme
                    ? 'bg-white/95 text-zinc-700 hover:bg-zinc-100 border-zinc-200/90'
                    : 'bg-neutral-900/95 text-zinc-200 hover:bg-neutral-800 border-neutral-700'
                }`}
              >
                <Share2 className="w-4 h-4" />
              </button>

              {product.badge && (
                <span
                  data-auto-contrast={autoButtonContrast ? 'true' : 'false'}
                  className="store-btn-solid absolute bottom-3.5 left-3.5 px-3.5 py-1.5 rounded-full text-xs font-black uppercase tracking-wider shadow-lg border border-white/20"
                >
                  {product.badge}
                </span>
              )}
            </div>

            {/* Theme-Specific Product Guarantee Strip under Hero Image */}
            {isBrasasPdp && (
              <div className="grid grid-cols-3 gap-2 text-center">
                {[
                  { icon: Flame, label: 'Horno 430°C' },
                  { icon: Sparkles, label: 'Masa 48h' },
                  { icon: Clock, label: 'Al momento' },
                ].map(item => {
                  const Icon = item.icon;
                  return (
                    <div
                      key={item.label}
                      className="p-2.5 rounded-2xl bg-[#111218] border border-white/[0.08] flex flex-col items-center gap-1"
                    >
                      <Icon className="w-4 h-4" style={{ color: accentColor }} />
                      <span className="text-[10px] font-bold text-zinc-300">{item.label}</span>
                    </div>
                  );
                })}
              </div>
            )}

            {isHutPdp && (
              <div className="p-3 rounded-2xl bg-white border border-zinc-200 flex items-center justify-between gap-2 text-xs">
                <div className="flex items-center gap-2 min-w-0">
                  <span
                    style={{ backgroundColor: accentColor }}
                    className="w-8 h-8 rounded-xl text-white flex items-center justify-center shrink-0"
                  >
                    <Zap className="w-4 h-4" />
                  </span>
                  <div className="min-w-0">
                    <span className="block font-black text-zinc-900 text-xs truncate">
                      Entrega Express Garantizada
                    </span>
                    <span className="block text-[10px] text-zinc-500 truncate">
                      Caliente y recién salido del horno
                    </span>
                  </div>
                </div>
              </div>
            )}

            {isAtelierPdp && (
              <div className="p-4 rounded-3xl bg-[#EFE9DC] border border-[#DDD5C7] space-y-2.5">
                <div className="flex items-center gap-1.5 text-[10px] font-black uppercase tracking-[0.18em] text-[#C85A32]">
                  <Leaf className="w-3.5 h-3.5" />
                  <span>Notas de Cocina</span>
                </div>
                <div className="grid grid-cols-3 gap-2 text-center">
                  {['Ingredientes Frescos', 'Hecho al Día', 'Empaque Eco'].map(note => (
                    <div
                      key={note}
                      className="px-2 py-2 rounded-2xl bg-[#FFFDF8] border border-[#E5DEC9] text-[10px] font-bold text-[#234B36] leading-tight"
                    >
                      {note}
                    </div>
                  ))}
                </div>
              </div>
            )}

            {isCostaPdp && (
              <div className="p-3.5 rounded-3xl bg-white border border-sky-200/80 shadow-2xs space-y-2.5">
                <div className="flex items-center gap-1.5 text-[10px] font-black uppercase tracking-[0.16em] text-[#0F4C81]">
                  <Waves className="w-3.5 h-3.5 text-[#FF6B57]" />
                  <span>Promesa Flash Costa Azul</span>
                </div>
                <div className="grid grid-cols-3 gap-2 text-center">
                  {['Preparación 15m', 'Fresco del Día', 'Tracking Vivo'].map(note => (
                    <div
                      key={note}
                      className="px-2 py-2 rounded-2xl bg-[#EAF3FA] text-[10px] font-extrabold text-[#0A2540] leading-tight"
                    >
                      {note}
                    </div>
                  ))}
                </div>
              </div>
            )}

            {isColmenaPdp && (
              <div className="p-4 rounded-3xl bg-[#F5EBDA] border border-[#E8D8BA] space-y-2.5">
                <div className="flex items-center gap-1.5 text-[10px] font-black uppercase tracking-[0.18em] text-[#C97A16]">
                  <Hexagon className="w-3.5 h-3.5" />
                  <span>Certificado de Pureza del Apiario</span>
                </div>
                <div className="grid grid-cols-3 gap-2 text-center">
                  {['100% Cruda y Pura', 'Sin Azúcar Añadida', 'Frasco de Vidrio'].map(note => (
                    <div
                      key={note}
                      className="px-2 py-2 rounded-2xl bg-[#FFFDF7] border border-[#E8D8BA] text-[10px] font-extrabold text-[#2C1D0E] leading-tight"
                    >
                      {note}
                    </div>
                  ))}
                </div>
              </div>
            )}

            {isCafePdp && (
              <div className="p-4 rounded-2xl bg-[#181310] border border-[#C47A44]/30 space-y-2.5">
                <div className="flex items-center gap-1.5 font-mono text-[10px] font-bold uppercase tracking-[0.18em] text-[#C47A44]">
                  <Coffee className="w-3.5 h-3.5" />
                  <span>Ficha de Tueste & Origen</span>
                </div>
                <div className="grid grid-cols-3 gap-2 text-center">
                  {['Tueste Semanal', 'Molienda a Medida', 'Bolsa con Válvula'].map(note => (
                    <div
                      key={note}
                      className="px-2 py-2 rounded-xl bg-[#120E0C] border border-[#2E241E] font-mono text-[10px] font-bold text-[#E6D5C3] leading-tight"
                    >
                      {note}
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>

          {/* Right Column: Category Tag, Title, Price Box, Ingredients & Option Accordions */}
          <div
            className={
              forceMobileLayout
                ? 'space-y-4'
                : isBrasasPdp
                ? 'lg:col-span-6 space-y-4'
                : isHutPdp
                ? 'lg:col-span-7 lg:order-1 space-y-4'
                : 'lg:col-span-7 space-y-4'
            }
          >
            {/* Category Tag & SKU */}
            <div className="flex items-center justify-between gap-3 flex-wrap">
              <span
                className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-black uppercase tracking-wider border shadow-2xs ${
                  isLightTheme
                    ? 'bg-rose-50 text-rose-700 border-rose-200/90'
                    : 'bg-rose-950/40 text-rose-300 border-rose-900/50'
                }`}
              >
                <span className="w-1.5 h-1.5 rounded-full bg-red-600 shrink-0" />
                <span>{categoryLabel}</span>
              </span>
              <span
                className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-mono font-bold tracking-wider border shrink-0 ${
                  isLightTheme
                    ? 'bg-zinc-100/90 text-zinc-600 border-zinc-200/80'
                    : 'bg-neutral-800/80 text-zinc-300 border-neutral-700'
                }`}
              >
                <span className="text-zinc-400 font-sans font-medium text-[10px]">SKU:</span>
                <span>{product.id.slice(0, 8).toUpperCase()}</span>
              </span>
            </div>

            {/* Product Title */}
            <h1
              id="detail-heading"
              ref={headingRef}
              tabIndex={-1}
              className={`${
                forceMobileLayout ? 'text-xl' : 'text-2xl sm:text-3xl'
              } font-black tracking-tight focus:outline-none ${
                isLightTheme ? 'text-zinc-950' : 'text-white'
              }`}
            >
              {product.name}
            </h1>

            {/* Base Price Card (Never wraps awkwardly on mobile) */}
            {!product.hideBasePriceCard && (
              <div
                className={`p-3.5 sm:p-4 rounded-2xl border flex items-center justify-between gap-3 shadow-xs ${
                  isBrasasPdp
                    ? 'bg-[#111218] border-amber-500/25'
                    : isCafePdp
                    ? 'bg-[#181310] border-[#C47A44]/30'
                    : isAtelierPdp
                    ? 'bg-[#FFFDF8] border-[#DDD5C7]'
                    : isColmenaPdp
                    ? 'bg-[#FFFDF7] border-[#E8D8BA]'
                    : isCostaPdp
                    ? 'bg-white border-sky-200/90 shadow-sm'
                    : isHutPdp
                    ? 'bg-white border-red-200/90 shadow-sm'
                    : isLightTheme
                    ? 'bg-zinc-50/90 border-zinc-200/90'
                    : 'bg-neutral-900/90 border-neutral-800'
                }`}
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <span
                    style={
                      isCafePdp
                        ? { color: '#E6D5C3' }
                        : isBrasasPdp || isHutPdp || isAtelierPdp || isCostaPdp || isColmenaPdp
                        ? { color: accentColor }
                        : undefined
                    }
                    className={`text-2xl sm:text-3xl font-black tracking-tight whitespace-nowrap shrink-0 ${
                      isBrasasPdp || isCafePdp ? 'font-mono' : ''
                    } ${
                      !isBrasasPdp && !isHutPdp && !isAtelierPdp && !isCostaPdp && !isColmenaPdp && !isCafePdp
                        ? isLightTheme
                          ? 'text-zinc-950'
                          : 'text-white'
                        : ''
                    }`}
                  >
                    S/&nbsp;{basePrice.toFixed(2)}
                  </span>
                  <span
                    className={`text-[9px] sm:text-[10px] font-black uppercase tracking-wider px-2 py-0.5 rounded-md border shrink-0 ${
                      isLightTheme
                        ? 'bg-zinc-200/80 border-zinc-300 text-zinc-600'
                        : 'bg-neutral-800 border-neutral-700 text-zinc-400'
                    }`}
                  >
                    PRECIO BASE
                  </span>
                </div>
                <div
                  className={`inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-1 rounded-full text-[11px] sm:text-xs font-bold border shrink-0 ${
                    isLightTheme
                      ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                      : 'bg-emerald-950/40 text-emerald-300 border-emerald-800/60'
                  }`}
                >
                  <span className="w-1.5 h-1.5 sm:w-2 sm:h-2 rounded-full bg-emerald-500 animate-pulse shrink-0" />
                  <span className="whitespace-nowrap">
                    Disponible<span className="hidden sm:inline"> para pedido</span>
                  </span>
                </div>
              </div>
            )}

            {/* Ingredients Description */}
            {product.description && (
              <p
                className={`text-xs sm:text-sm leading-relaxed ${
                  isLightTheme ? 'text-zinc-600' : 'text-neutral-400'
                }`}
              >
                <span className={`font-bold ${isLightTheme ? 'text-zinc-900' : 'text-zinc-200'}`}>Ingredientes: </span>
                {product.description}
              </p>
            )}

            {/* Accordion Expand / Collapse Controller */}
            <div className="flex items-center justify-between pt-2 px-1">
              <span
                className={`text-xs font-black uppercase tracking-wider ${
                  isLightTheme ? 'text-zinc-500' : 'text-neutral-400'
                }`}
              >
                Personaliza tu orden
              </span>

              <button
                type="button"
                aria-expanded={allExpanded}
                onClick={handleToggleAllAccordions}
                style={{ touchAction: 'manipulation', color: accentColor }}
                className="text-xs font-bold hover:underline active:scale-95 transition-transform"
              >
                {allExpanded ? 'Ocultar todas las opciones' : 'Desplegar todas las opciones'}
              </button>
            </div>

            {/* Customization Accordions (Styled Per Image 4) */}
            <div
              ref={accordionContainerRef}
              aria-label="Opciones de personalización del producto"
              className="store-option-accordion space-y-3"
            >
              {/* Apparel Selectors (Color, Model, Size, Textile Options) */}
              {isApparel && product.apparelConfig && (
                <div
                  className={`rounded-3xl border p-4 sm:p-5 space-y-4 shadow-xs ${
                    isLightTheme ? 'bg-white border-zinc-200/90' : 'bg-neutral-900 border-neutral-800'
                  }`}
                >
                  {(product.apparelConfig.brand || product.apparelConfig.material || product.apparelConfig.collection) && (
                    <div className="flex flex-wrap gap-1.5 text-[11px]">
                      {product.apparelConfig.brand && (
                        <span className="px-2.5 py-0.5 rounded-full bg-zinc-100 dark:bg-zinc-800 font-bold text-zinc-700 dark:text-zinc-300">
                          Marca: {product.apparelConfig.brand}
                        </span>
                      )}
                      {product.apparelConfig.material && (
                        <span className="px-2.5 py-0.5 rounded-full bg-zinc-100 dark:bg-zinc-800 font-bold text-zinc-700 dark:text-zinc-300">
                          {product.apparelConfig.material}
                        </span>
                      )}
                      {product.apparelConfig.collection && (
                        <span className="px-2.5 py-0.5 rounded-full bg-sky-500/15 font-bold text-sky-600 dark:text-sky-300">
                          {product.apparelConfig.collection}
                        </span>
                      )}
                    </div>
                  )}

                  {product.apparelConfig.colors.filter(c => c.enabled).length > 0 && (
                    <div className="space-y-2">
                      <span className="text-xs font-black uppercase tracking-wider text-purple-600 dark:text-purple-400 flex items-center gap-1.5">
                        <Palette className="w-4 h-4" /> Color: {selectedApparelColor?.name || 'Elige'}
                      </span>
                      <div className="flex flex-wrap gap-2">
                        {product.apparelConfig.colors
                          .filter(c => c.enabled)
                          .map(col => (
                            <button
                              key={col.id}
                              type="button"
                              onClick={() => setApparelColorId(col.id)}
                              className={`px-3 py-2 rounded-xl border text-xs font-bold flex items-center gap-2 transition-all ${
                                apparelColorId === col.id
                                  ? 'border-purple-500 bg-purple-500/15 ring-2 ring-purple-500/30'
                                  : isLightTheme
                                  ? 'border-zinc-200 bg-zinc-50 text-zinc-700'
                                  : 'border-neutral-800 bg-neutral-800/50 text-neutral-300'
                              }`}
                            >
                              <span
                                className="w-4 h-4 rounded-full border border-zinc-300 dark:border-zinc-600 shrink-0"
                                style={{ backgroundColor: col.hex }}
                              />
                              <span>{col.name}</span>
                            </button>
                          ))}
                      </div>
                    </div>
                  )}

                  {product.apparelConfig.models.filter(m => m.enabled).length > 0 && (
                    <div className="space-y-2">
                      <span className="text-xs font-black uppercase tracking-wider text-emerald-600 dark:text-emerald-400 flex items-center gap-1.5">
                        <Shirt className="w-4 h-4" /> Modelo / Corte
                      </span>
                      <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                        {product.apparelConfig.models
                          .filter(m => m.enabled)
                          .map(mod => (
                            <button
                              key={mod.id}
                              type="button"
                              onClick={() => setApparelModelId(mod.id)}
                              className={`p-2.5 rounded-xl border text-left transition-all ${
                                apparelModelId === mod.id
                                  ? 'border-emerald-500 bg-emerald-500/15 ring-2 ring-emerald-500/30'
                                  : isLightTheme
                                  ? 'border-zinc-200 bg-zinc-50 text-zinc-700'
                                  : 'border-neutral-800 bg-neutral-800/50 text-neutral-300'
                              }`}
                            >
                              <div className="font-bold text-xs">{mod.name}</div>
                              {mod.description && (
                                <div className="text-[10px] opacity-70 line-clamp-1">{mod.description}</div>
                              )}
                            </button>
                          ))}
                      </div>
                    </div>
                  )}

                  {product.apparelConfig.sizes.filter(s => s.enabled).length > 0 && (
                    <div className="space-y-2">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-black uppercase tracking-wider text-amber-600 dark:text-amber-400 flex items-center gap-1.5">
                          <Ruler className="w-4 h-4" /> Talla
                        </span>
                        {product.apparelConfig.sizeGuideText && (
                          <button
                            type="button"
                            onClick={() => setShowSizeGuide(v => !v)}
                            className="text-xs font-bold text-indigo-600 dark:text-indigo-400 hover:underline"
                          >
                            {showSizeGuide ? 'Ocultar Guía' : 'Guía de Tallas'}
                          </button>
                        )}
                      </div>
                      {showSizeGuide && product.apparelConfig.sizeGuideText && (
                        <div className="p-3 rounded-xl bg-indigo-500/10 border border-indigo-500/30 text-xs">
                          {product.apparelConfig.sizeGuideText}
                        </div>
                      )}
                      <div className="flex flex-wrap gap-2">
                        {product.apparelConfig.sizes
                          .filter(s => s.enabled)
                          .map(sz => (
                            <button
                              key={sz.id}
                              type="button"
                              onClick={() => setApparelSizeId(sz.id)}
                              className={`min-w-[52px] px-3 py-2 rounded-xl border text-xs font-black transition-all ${
                                apparelSizeId === sz.id
                                  ? 'border-amber-500 bg-amber-500/20 ring-2 ring-amber-500/40'
                                  : isLightTheme
                                  ? 'border-zinc-200 bg-zinc-50 text-zinc-700'
                                  : 'border-neutral-800 bg-neutral-800/50 text-neutral-300'
                              }`}
                            >
                              {sz.name}
                            </button>
                          ))}
                      </div>
                    </div>
                  )}

                  {matchedApparelVariant && (
                    <div className="flex flex-wrap items-center gap-2 text-[11px]">
                      {matchedApparelVariant.sku && (
                        <span className="px-2.5 py-1 rounded-lg bg-zinc-100 dark:bg-zinc-800 font-mono">
                          SKU: {matchedApparelVariant.sku}
                        </span>
                      )}
                      {typeof matchedApparelStock === 'number' && (
                        <span
                          className={`px-2.5 py-1 rounded-lg font-bold ${
                            matchedApparelStock > 0
                              ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-300'
                              : 'bg-rose-500/15 text-rose-600 dark:text-rose-300'
                          }`}
                        >
                          {matchedApparelStock > 0 ? `Stock: ${matchedApparelStock} und.` : 'Agotado'}
                        </span>
                      )}
                    </div>
                  )}

                  {(product.apparelConfig.allowGiftWrap || product.apparelConfig.allowCustomPrint) && (
                    <div className="space-y-2 pt-1">
                      {product.apparelConfig.allowGiftWrap && (
                        <label className="flex items-center justify-between p-3 rounded-xl border border-zinc-200 dark:border-neutral-800 cursor-pointer">
                          <span className="flex items-center gap-2 text-xs font-bold">
                            <Gift className="w-4 h-4 text-rose-500" />
                            <span>Empaque de regalo</span>
                          </span>
                          <div className="flex items-center gap-2">
                            {(product.apparelConfig.giftWrapPrice || 0) > 0 && (
                              <span className="text-xs font-black text-amber-600 dark:text-amber-400">
                                +S/ {(product.apparelConfig.giftWrapPrice || 0).toFixed(2)}
                              </span>
                            )}
                            <input
                              type="checkbox"
                              checked={apparelGiftWrap}
                              onChange={e => setApparelGiftWrap(e.target.checked)}
                              className="accent-amber-500"
                            />
                          </div>
                        </label>
                      )}
                      {product.apparelConfig.allowCustomPrint && (
                        <div className="p-3 rounded-xl border border-zinc-200 dark:border-neutral-800 space-y-1.5">
                          <div className="flex items-center justify-between text-xs font-bold">
                            <span>{product.apparelConfig.customPrintLabel || 'Personalización'}</span>
                            {(product.apparelConfig.customPrintPrice || 0) > 0 && (
                              <span className="text-amber-600 dark:text-amber-400 font-black">
                                +S/ {(product.apparelConfig.customPrintPrice || 0).toFixed(2)}
                              </span>
                            )}
                          </div>
                          <input
                            type="text"
                            value={apparelCustomPrintText}
                            onChange={e => setApparelCustomPrintText(e.target.value)}
                            placeholder="Texto o iniciales para bordar/estampar (opcional)..."
                            className="w-full px-3 py-1.5 rounded-lg bg-transparent border border-zinc-300 dark:border-neutral-700 text-xs"
                          />
                        </div>
                      )}
                    </div>
                  )}
                </div>
              )}

              {/* 1. Size Selection Accordion (Image 4 Design) */}
              {!isApparel && product.hasSizes && product.sizes.some(s => s.enabled) && (
                <details
                  open
                  onToggle={syncExpandAllState}
                  className={`kh-details-smooth group rounded-3xl border overflow-hidden transition-all shadow-xs ${
                    isLightTheme
                      ? 'bg-white border-zinc-200/90'
                      : 'bg-neutral-900 border-neutral-800'
                  }`}
                >
                  <summary
                    style={{ touchAction: 'manipulation' }}
                    className={`cursor-pointer px-4 sm:px-5 py-4 flex items-center justify-between gap-3 select-none transition-colors ${
                      isLightTheme ? 'hover:bg-zinc-50' : 'hover:bg-neutral-800/60'
                    }`}
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span className="w-5 h-5 rounded-full bg-red-600 text-white flex items-center justify-center shrink-0 shadow-xs">
                        <span className="w-2 h-2 rounded-full bg-white" />
                      </span>
                      <div className="min-w-0">
                        <h2
                          className={`font-black text-sm sm:text-base leading-tight truncate ${
                            isLightTheme ? 'text-zinc-900' : 'text-white'
                          }`}
                        >
                          Elige el tamaño de tu pizza
                        </h2>
                        <div className="flex items-center gap-2 mt-0.5">
                          <span
                            className={`text-[11px] font-semibold ${
                              isLightTheme ? 'text-zinc-500' : 'text-neutral-400'
                            }`}
                          >
                            Elige 1 opción
                          </span>
                          <span
                            className={`px-2 py-0.5 rounded-full text-[10px] font-black uppercase tracking-wider border ${
                              isLightTheme
                                ? 'bg-rose-50 text-rose-700 border-rose-200/80'
                                : 'bg-rose-950/40 text-rose-300 border-rose-900/40'
                            }`}
                          >
                            REQUERIDO
                          </span>
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      <span
                        className={`text-xs font-black px-2.5 py-1 rounded-full ${
                          isLightTheme
                            ? 'bg-zinc-100 text-zinc-700'
                            : 'bg-neutral-800 text-neutral-300'
                        }`}
                      >
                        {selectedSize ? '1 / 1' : '0 / 1'}
                      </span>
                      <ChevronDown className="w-4 h-4 shrink-0 transition-transform -rotate-90 group-open:rotate-0 text-zinc-400" />
                    </div>
                  </summary>

                  <div
                    className={`px-4 sm:px-5 pb-5 pt-2 border-t space-y-2.5 ${
                      isLightTheme ? 'border-zinc-100' : 'border-neutral-800'
                    }`}
                  >
                    {product.sizes
                      .filter(s => s.enabled)
                      .map(size => {
                        const isSelected = selectedSize?.id === size.id;
                        return (
                          <button
                            key={size.id}
                            type="button"
                            onClick={() => setSelectedSize(size)}
                            style={{ touchAction: 'manipulation' }}
                            className={`w-full p-3 sm:p-3.5 rounded-2xl border-2 transition-all flex items-center justify-between gap-3 text-left active:scale-[0.99] ${
                              isSelected
                                ? isLightTheme
                                  ? 'border-red-600 bg-rose-50/70 shadow-xs'
                                  : 'border-red-600 bg-rose-950/30 shadow-xs'
                                : isLightTheme
                                ? 'border-zinc-200 bg-white hover:border-zinc-300 hover:bg-zinc-50/60 text-zinc-900'
                                : 'border-neutral-800 bg-neutral-900 hover:border-neutral-700 text-white'
                            }`}
                          >
                            {/* Left: Slice Badge graphic (e.g. 04 Tajadas de Pizza) */}
                            <div className="flex items-center gap-3.5 min-w-0">
                              <div
                                className={`w-12 h-11 rounded-xl flex items-center justify-center shrink-0 border transition-colors ${
                                  isSelected
                                    ? isLightTheme
                                      ? 'bg-white border-red-200 text-red-600 shadow-xs'
                                      : 'bg-neutral-800 border-red-900/50 text-red-400 shadow-xs'
                                    : isLightTheme
                                    ? 'bg-zinc-100 border-zinc-200 text-zinc-700'
                                    : 'bg-neutral-800 border-neutral-700 text-zinc-300'
                                }`}
                              >
                                <div className="flex flex-col items-center justify-center leading-none">
                                  <span className="text-sm font-black">
                                    {String(size.slices).padStart(2, '0')}
                                  </span>
                                  <span
                                    className={`text-[8px] font-extrabold uppercase tracking-tight ${
                                      isLightTheme ? 'text-zinc-500' : 'text-zinc-400'
                                    }`}
                                  >
                                    Tajadas
                                  </span>
                                </div>
                              </div>

                              <div className="min-w-0">
                                <span
                                  className={`block font-bold text-sm leading-snug ${
                                    isSelected
                                      ? isLightTheme
                                        ? 'text-zinc-950'
                                        : 'text-white'
                                      : isLightTheme
                                      ? 'text-zinc-900'
                                      : 'text-zinc-200'
                                  }`}
                                >
                                  {size.name.toLowerCase().includes('tajada')
                                    ? size.name
                                    : `${String(size.slices).padStart(2, '0')} Tajadas de Pizza (${size.name})`}
                                </span>
                                <span
                                  className={`block text-xs font-black mt-0.5 ${
                                    isSelected
                                      ? isLightTheme
                                        ? 'text-red-600'
                                        : 'text-red-400'
                                      : isLightTheme
                                      ? 'text-zinc-600'
                                      : 'text-zinc-400'
                                  }`}
                                >
                                  S/ {size.price.toFixed(2)}
                                </span>
                              </div>
                            </div>

                            {/* Right: Custom radio indicator matching Image 4 */}
                            <div className="shrink-0 pl-2">
                              <div
                                className={`w-5 h-5 rounded-full border-2 flex items-center justify-center transition-all ${
                                  isSelected
                                    ? isLightTheme
                                      ? 'border-red-600 bg-white shadow-xs'
                                      : 'border-red-600 bg-neutral-900 shadow-xs'
                                    : isLightTheme
                                    ? 'border-zinc-300 bg-transparent'
                                    : 'border-neutral-600 bg-transparent'
                                }`}
                              >
                                {isSelected && (
                                  <div className="w-2.5 h-2.5 rounded-full bg-red-600" />
                                )}
                              </div>
                            </div>
                          </button>
                        );
                      })}
                  </div>
                </details>
              )}

              {/* 1B. Half & Half Flavor Selectors (1ra Mitad + 2da Mitad) */}
              {isHalfAndHalf && availableFlavorPizzas.length > 0 && (
                <>
                  {(
                    [
                      {
                        key: 'first',
                        label: '1ra Mitad (Lado Izquierdo)',
                        selected: firstHalfPizza,
                        onSelect: setFirstHalfId,
                      },
                      {
                        key: 'second',
                        label: '2da Mitad (Lado Derecho)',
                        selected: secondHalfPizza,
                        onSelect: setSecondHalfId,
                      },
                    ] as const
                  ).map(side => (
                    <details
                      key={side.key}
                      open
                      onToggle={syncExpandAllState}
                      className={`kh-details-smooth group rounded-3xl border overflow-hidden transition-all shadow-xs ${
                        isLightTheme
                          ? 'bg-white border-zinc-200/90'
                          : 'bg-neutral-900 border-neutral-800'
                      }`}
                    >
                      <summary
                        style={{ touchAction: 'manipulation' }}
                        className={`cursor-pointer px-4 sm:px-5 py-4 flex items-center justify-between gap-3 select-none transition-colors ${
                          isLightTheme ? 'hover:bg-zinc-50' : 'hover:bg-neutral-800/60'
                        }`}
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <span className="w-5 h-5 rounded-full bg-red-600 text-white flex items-center justify-center shrink-0 shadow-xs">
                            <span className="w-2 h-2 rounded-full bg-white" />
                          </span>
                          <div className="min-w-0">
                            <h2
                              className={`font-black text-sm sm:text-base leading-tight truncate ${
                                isLightTheme ? 'text-zinc-900' : 'text-white'
                              }`}
                            >
                              {side.label}
                            </h2>
                            <div className="flex items-center gap-2 mt-0.5">
                              <span
                                className={`text-[11px] font-semibold ${
                                  isLightTheme ? 'text-zinc-500' : 'text-neutral-400'
                                }`}
                              >
                                Elige 1 sabor
                              </span>
                              <span
                                className={`px-2 py-0.5 rounded-full text-[10px] font-black uppercase tracking-wider border ${
                                  isLightTheme
                                    ? 'bg-rose-50 text-rose-700 border-rose-200/80'
                                    : 'bg-rose-950/40 text-rose-300 border-rose-900/40'
                                }`}
                              >
                                REQUERIDO
                              </span>
                            </div>
                          </div>
                        </div>

                        <div className="flex items-center gap-2 shrink-0">
                          <span
                            className={`text-xs font-black px-2.5 py-1 rounded-full truncate max-w-[140px] ${
                              isLightTheme
                                ? 'bg-zinc-100 text-zinc-700'
                                : 'bg-neutral-800 text-neutral-300'
                            }`}
                          >
                            {side.selected ? side.selected.name : 'Elegir sabor'}
                          </span>
                          <ChevronDown className="w-4 h-4 shrink-0 transition-transform -rotate-90 group-open:rotate-0 text-zinc-400" />
                        </div>
                      </summary>

                      <div
                        className={`px-4 sm:px-5 pb-5 pt-2 border-t grid grid-cols-1 sm:grid-cols-2 gap-2.5 ${
                          isLightTheme ? 'border-zinc-100' : 'border-neutral-800'
                        }`}
                      >
                        {availableFlavorPizzas.map(flav => {
                          const isChosen = side.selected?.id === flav.id;
                          const flavPrice = resolveFlavorSizePrice(flav, selectedSize);
                          return (
                            <button
                              key={flav.id}
                              type="button"
                              onClick={() => side.onSelect(flav.id)}
                              style={{ touchAction: 'manipulation' }}
                              className={`p-3 rounded-2xl border-2 text-left flex items-center justify-between gap-3 active:scale-[0.98] transition-all ${
                                isChosen
                                  ? isLightTheme
                                    ? 'border-red-600 bg-rose-50/70 shadow-xs'
                                    : 'border-red-600 bg-rose-950/30 shadow-xs'
                                  : isLightTheme
                                  ? 'border-zinc-200 bg-white hover:border-zinc-300 hover:bg-zinc-50/60 text-zinc-800'
                                  : 'border-neutral-800 bg-neutral-900 hover:border-neutral-700 text-neutral-300'
                              }`}
                            >
                              <div className="flex items-center gap-3 min-w-0 flex-1">
                                <img
                                  src={flav.imageUrl}
                                  alt={flav.name}
                                  className="h-12 w-12 rounded-xl object-cover shrink-0"
                                />
                                <div className="min-w-0 flex-1">
                                  <span
                                    className={`block text-xs sm:text-sm font-bold truncate ${
                                      isChosen
                                        ? isLightTheme
                                          ? 'text-zinc-950'
                                          : 'text-white'
                                        : isLightTheme
                                        ? 'text-zinc-800'
                                        : 'text-zinc-200'
                                    }`}
                                  >
                                    {flav.name}
                                  </span>
                                  <span
                                    className={`block text-[11px] font-black mt-0.5 ${
                                      isLightTheme ? 'text-rose-600' : 'text-rose-400'
                                    }`}
                                  >
                                    Ref. S/ {flavPrice.toFixed(2)}
                                  </span>
                                </div>
                              </div>

                              <div className="shrink-0 pl-1">
                                <div
                                  className={`w-5 h-5 rounded-full border-2 flex items-center justify-center transition-all ${
                                    isChosen
                                      ? isLightTheme
                                        ? 'border-red-600 bg-white shadow-xs'
                                        : 'border-red-600 bg-neutral-900 shadow-xs'
                                      : isLightTheme
                                      ? 'border-zinc-300 bg-transparent'
                                      : 'border-neutral-600 bg-transparent'
                                  }`}
                                >
                                  {isChosen && (
                                    <div className="w-2.5 h-2.5 rounded-full bg-red-600" />
                                  )}
                                </div>
                              </div>
                            </button>
                          );
                        })}
                      </div>
                    </details>
                  ))}
                </>
              )}

              {/* 2. SubOptions Accordions (Masa, Salsa, Toppings, etc. con soporte de Grid, Pills, Fotos y Sub-opciones anidadas) */}
              {(product.subOptions || [])
                .filter(g => g.enabled !== false && g.choices && g.choices.length > 0)
                .map(group => {
                  const chosenId = selectedSubOptions[group.id];
                  const chosenObj = (group.choices || []).find(c => c.id === chosenId);
                  const isGrid = group.layoutVisual === 'grid';
                  const isPills = group.layoutVisual === 'pills';

                  return (
                    <details
                      key={group.id}
                      open={group.openByDefault !== false}
                      onToggle={syncExpandAllState}
                      className={`kh-details-smooth group rounded-3xl border overflow-hidden transition-all shadow-xs ${
                        isLightTheme
                          ? 'bg-white border-zinc-200/90'
                          : 'bg-neutral-900 border-neutral-800'
                      }`}
                    >
                      <summary
                        style={{ touchAction: 'manipulation' }}
                        className={`cursor-pointer px-4 sm:px-5 py-4 flex items-center justify-between gap-3 select-none transition-colors ${
                          isLightTheme ? 'hover:bg-zinc-50' : 'hover:bg-neutral-800/60'
                        }`}
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <span className="w-5 h-5 rounded-full bg-red-600 text-white flex items-center justify-center shrink-0 shadow-xs">
                            <span className="w-2 h-2 rounded-full bg-white" />
                          </span>
                          <div className="min-w-0">
                            <h2
                              className={`font-black text-sm sm:text-base leading-tight truncate ${
                                isLightTheme ? 'text-zinc-900' : 'text-white'
                              }`}
                            >
                              {group.name}
                            </h2>
                            <div className="flex items-center gap-2 mt-0.5">
                              <span
                                className={`text-[11px] font-semibold ${
                                  isLightTheme ? 'text-zinc-500' : 'text-neutral-400'
                                }`}
                              >
                                {group.maxSelection && group.maxSelection > 1
                                  ? `Hasta ${group.maxSelection} opciones`
                                  : 'Elige 1 opción'}
                              </span>
                              <span
                                className={`px-2 py-0.5 rounded-full text-[10px] font-black uppercase tracking-wider border ${
                                  group.required
                                    ? isLightTheme
                                      ? 'bg-rose-50 text-rose-700 border-rose-200/80'
                                      : 'bg-rose-950/40 text-rose-300 border-rose-900/40'
                                    : isLightTheme
                                    ? 'bg-zinc-100 text-zinc-600 border-zinc-200'
                                    : 'bg-neutral-800 text-neutral-400 border border-neutral-700'
                                }`}
                              >
                                {group.required ? 'REQUERIDO' : 'OPCIONAL'}
                              </span>
                            </div>
                          </div>
                        </div>

                        <div className="flex items-center gap-2 shrink-0">
                          <span
                            className={`text-xs font-black px-2.5 py-1 rounded-full truncate max-w-[130px] ${
                              isLightTheme
                                ? 'bg-zinc-100 text-zinc-700'
                                : 'bg-neutral-800 text-neutral-300'
                            }`}
                          >
                            {(() => {
                              const hasMultiple = (group.choices || []).some(c => c.isMultiple);
                              const groupTotal = getGroupTotalSelected(group);
                              if (group.maxSelection && group.maxSelection > 0) {
                                return `${groupTotal} / ${group.maxSelection}`;
                              }
                              if (hasMultiple) {
                                return `${groupTotal} selec.`;
                              }
                              return chosenObj ? chosenObj.name : 'Seleccionar';
                            })()}
                          </span>
                          <ChevronDown className="w-4 h-4 shrink-0 transition-transform -rotate-90 group-open:rotate-0 text-zinc-400" />
                        </div>
                      </summary>

                      <div
                        className={`px-4 sm:px-5 pb-5 pt-3 border-t ${
                          isLightTheme ? 'border-zinc-100' : 'border-neutral-800'
                        } ${
                          isGrid
                            ? 'grid grid-cols-2 sm:grid-cols-3 gap-3'
                            : isPills
                            ? 'flex flex-wrap gap-2.5'
                            : 'space-y-3'
                        }`}
                      >
                        {group.choices.filter(c => !c.hidden).map(choice => {
                          const isMultiple = !!choice.isMultiple;
                          const qty = isMultiple ? (subOptionQuantities[choice.id] || 0) : 0;
                          const minQty = choice.isIncluded ? Math.max(1, choice.freeQuantity || 1) : 0;
                          const isSelected = isMultiple ? qty > 0 : isSingleChoiceSelected(group, choice.id);
                          const freeQty = choice.isIncluded
                            ? Math.max(1, choice.freeQuantity || 1)
                            : (choice.freeQuantity || 0);
                          const groupTotal = getGroupTotalSelected(group);
                          const isGroupMulti = Boolean(group.maxSelection && group.maxSelection > 1);
                          const isAtMax = Boolean(
                            (choice.maxQuantity && choice.maxQuantity > 0 && qty >= choice.maxQuantity) ||
                            (group.maxSelection && group.maxSelection > 0 && groupTotal >= group.maxSelection)
                          );

                          let priceSubtitle = '';
                          if (!choice.hidePrice) {
                            if (isMultiple) {
                              if (qty === 0) {
                                priceSubtitle = freeQty > 0
                                  ? `S/ ${choice.priceDelta.toFixed(2)} c/u (${freeQty} gratis)`
                                  : `+ S/ ${choice.priceDelta.toFixed(2)} c/u`;
                              } else {
                                const billable = Math.max(0, qty - freeQty);
                                priceSubtitle = billable === 0
                                  ? (choice.isIncluded ? 'Incluido' : 'Gratis')
                                  : `+ S/ ${(billable * choice.priceDelta).toFixed(2)}`;
                              }
                            } else {
                              priceSubtitle = choice.isIncluded
                                ? 'Incluido'
                                : choice.priceDelta > 0
                                ? `+ S/ ${choice.priceDelta.toFixed(2)}`
                                : 'Incluido';
                            }
                          } else if (choice.isIncluded) {
                            priceSubtitle = 'Incluido';
                          }

                          if (isPills) {
                            return (
                              <div
                                key={choice.id}
                                className={`px-3 py-2 rounded-2xl border-2 text-xs font-bold flex items-center gap-2 transition-all ${
                                  isSelected
                                    ? isLightTheme
                                      ? 'border-red-600 bg-rose-50/70 text-zinc-950 shadow-xs'
                                      : 'border-red-600 bg-rose-950/40 text-white shadow-xs'
                                    : isLightTheme
                                    ? 'border-zinc-200 bg-white text-zinc-800 hover:border-zinc-300'
                                    : 'border-neutral-800 bg-neutral-900 text-neutral-300 hover:border-neutral-700'
                                }`}
                              >
                                {choice.imageUrl && (
                                  <img src={choice.imageUrl} alt={choice.name} className="w-5 h-5 rounded-md object-cover" />
                                )}
                                <span>{choice.name}</span>
                                {priceSubtitle && (
                                  <span className={`font-black ${isLightTheme ? 'text-red-600' : 'text-rose-400'}`}>
                                    {priceSubtitle}
                                  </span>
                                )}

                                {isMultiple ? (
                                  <div className="flex items-center gap-1 ml-1" onClick={e => e.stopPropagation()}>
                                    <button
                                      type="button"
                                      disabled={qty <= 0}
                                      onClick={() => handleUpdateChoiceQty(group.id, choice, -1)}
                                      className={`w-6 h-6 rounded-lg flex items-center justify-center font-bold disabled:opacity-30 ${
                                        isLightTheme ? 'bg-zinc-200 hover:bg-zinc-300 text-zinc-800' : 'bg-neutral-800 hover:bg-neutral-700 text-white'
                                      }`}
                                    >
                                      <Minus className="w-3 h-3" />
                                    </button>
                                    <span className={`w-4 text-center font-black ${isLightTheme ? 'text-zinc-950' : 'text-white'}`}>{qty}</span>
                                    <button
                                      type="button"
                                      disabled={isAtMax}
                                      onClick={() => handleUpdateChoiceQty(group.id, choice, 1)}
                                      className="w-6 h-6 rounded-lg bg-red-600 text-white hover:bg-red-700 flex items-center justify-center font-bold disabled:opacity-30"
                                    >
                                      <Plus className="w-3 h-3" />
                                    </button>
                                  </div>
                                ) : (
                                  <button
                                    type="button"
                                    disabled={!isSelected && isGroupMulti && isAtMax}
                                    onClick={() => handleSelectSingleChoice(group, choice.id)}
                                    className="ml-1 text-[11px] font-bold text-red-600 disabled:opacity-35"
                                  >
                                    {isSelected ? '✓' : 'Elegir'}
                                  </button>
                                )}
                              </div>
                            );
                          }

                          if (isGrid) {
                            return (
                              <div
                                key={choice.id}
                                className={`p-3 rounded-2xl border-2 text-left flex flex-col justify-between transition-all relative overflow-hidden ${
                                  isSelected
                                    ? isLightTheme
                                      ? 'border-red-600 bg-rose-50/70 shadow-xs'
                                      : 'border-red-600 bg-rose-950/30 shadow-xs'
                                    : isLightTheme
                                    ? 'border-zinc-200 bg-white hover:border-zinc-300 hover:bg-zinc-50/60 text-zinc-800'
                                    : 'border-neutral-800 bg-neutral-900 hover:border-neutral-700 text-neutral-300'
                                }`}
                              >
                                {choice.imageUrl ? (
                                  <div className={`w-full h-24 rounded-xl overflow-hidden mb-2.5 ${isLightTheme ? 'bg-zinc-100' : 'bg-neutral-800'}`}>
                                    <img src={choice.imageUrl} alt={choice.name} className="w-full h-full object-cover" />
                                  </div>
                                ) : null}

                                <div className="space-y-1 flex-1">
                                  <div className="flex flex-wrap items-center justify-between gap-1">
                                    <span
                                      className={`font-bold text-xs sm:text-sm line-clamp-1 ${
                                        isSelected
                                          ? isLightTheme ? 'text-zinc-950' : 'text-white'
                                          : isLightTheme ? 'text-zinc-800' : 'text-zinc-200'
                                      }`}
                                    >
                                      {choice.name}
                                    </span>
                                    {choice.isRecommended && (
                                      <span className="text-[10px] text-amber-500 font-bold shrink-0">⭐</span>
                                    )}
                                  </div>

                                  {choice.description && (
                                    <p
                                      className={`text-[11px] line-clamp-2 leading-tight ${
                                        isLightTheme ? 'text-zinc-600' : 'text-neutral-400'
                                      }`}
                                    >
                                      {choice.description}
                                    </p>
                                  )}

                                  {priceSubtitle && (
                                    <span
                                      className={`block text-xs font-bold pt-1 ${
                                        isLightTheme ? 'text-red-600' : 'text-rose-400'
                                      }`}
                                    >
                                      {priceSubtitle}
                                    </span>
                                  )}
                                </div>

                                <div
                                  className={`mt-3 pt-2 border-t flex items-center justify-between gap-2 ${
                                    isLightTheme ? 'border-zinc-100' : 'border-neutral-800'
                                  }`}
                                >
                                  {freeQty > 0 && (
                                    <span
                                      className={`px-1.5 py-0.5 rounded-md text-[10px] font-black border ${
                                        isLightTheme
                                          ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                                          : 'bg-emerald-500/15 text-emerald-400 border-emerald-500/20'
                                      }`}
                                    >
                                      🎁 {freeQty} Gratis
                                    </span>
                                  )}

                                  {isMultiple ? (
                                    <div className="flex items-center gap-1.5 ml-auto" onClick={e => e.stopPropagation()}>
                                      <button
                                        type="button"
                                        disabled={qty <= minQty}
                                        onClick={() => handleUpdateChoiceQty(group.id, choice, -1)}
                                        className={`w-7 h-7 rounded-lg border flex items-center justify-center font-bold text-xs disabled:opacity-30 transition-all active:scale-90 ${
                                          isLightTheme
                                            ? 'border-zinc-300 bg-white hover:bg-zinc-100 text-zinc-800'
                                            : 'border-neutral-700 bg-neutral-800 hover:bg-neutral-700 text-white'
                                        }`}
                                      >
                                        <Minus className="w-3 h-3" />
                                      </button>
                                      <span
                                        className={`w-5 text-center font-black text-xs ${
                                          isLightTheme ? 'text-zinc-950' : 'text-white'
                                        }`}
                                      >
                                        {qty}
                                      </span>
                                      <button
                                        type="button"
                                        disabled={isAtMax}
                                        onClick={() => handleUpdateChoiceQty(group.id, choice, 1)}
                                        className="w-7 h-7 rounded-lg bg-red-600 hover:bg-red-700 text-white flex items-center justify-center font-bold text-xs disabled:opacity-30 transition-all active:scale-90"
                                      >
                                        <Plus className="w-3 h-3" />
                                      </button>
                                    </div>
                                  ) : (
                                    <button
                                      type="button"
                                      disabled={!isSelected && isGroupMulti && isAtMax}
                                      onClick={() => handleSelectSingleChoice(group, choice.id)}
                                      className="ml-auto disabled:opacity-35"
                                    >
                                      <div
                                        className={`w-4 h-4 ${isGroupMulti ? 'rounded-md' : 'rounded-full'} border-2 flex items-center justify-center ${
                                          isSelected ? 'border-red-600 bg-red-600' : 'border-zinc-300'
                                        }`}
                                      >
                                        {isSelected && (isGroupMulti ? <Check className="w-2.5 h-2.5 text-white" /> : <div className="w-1.5 h-1.5 rounded-full bg-white" />)}
                                      </div>
                                    </button>
                                  )}
                                </div>
                              </div>
                            );
                          }

                          // Default: List view (Image 4 and Image 2 Design)
                          return (
                            <div key={choice.id} className="space-y-2">
                              <div
                                onClick={() => {
                                  if (isMultiple) {
                                    if (qty === 0 && !isAtMax) {
                                      handleUpdateChoiceQty(group.id, choice, 1);
                                    }
                                  } else {
                                    handleSelectSingleChoice(group, choice.id);
                                  }
                                }}
                                style={{ touchAction: 'manipulation' }}
                                className={`w-full p-3 sm:p-3.5 rounded-2xl border-2 transition-all flex items-center justify-between gap-3 text-left cursor-pointer active:scale-[0.99] ${
                                  isSelected
                                    ? isLightTheme
                                      ? 'border-red-600 bg-rose-50/70 shadow-xs'
                                      : 'border-red-600 bg-rose-950/30 shadow-xs'
                                    : isLightTheme
                                    ? 'border-zinc-200 bg-white hover:border-zinc-300 hover:bg-zinc-50/60 text-zinc-900'
                                    : 'border-neutral-800 bg-neutral-900 hover:border-neutral-700 text-white'
                                }`}
                              >
                                <div className="flex items-center gap-3 min-w-0 flex-1">
                                  {choice.imageUrl ? (
                                    <img
                                      src={choice.imageUrl}
                                      alt={choice.name}
                                      className={`w-12 h-12 rounded-xl object-cover shrink-0 border ${
                                        isLightTheme ? 'border-zinc-200' : 'border-neutral-800'
                                      }`}
                                    />
                                  ) : null}

                                  <div className="min-w-0 flex-1">
                                    <div className="flex flex-wrap items-center gap-1.5">
                                      <span
                                        className={`font-bold text-sm leading-snug ${
                                          isSelected
                                            ? isLightTheme ? 'text-zinc-950' : 'text-white'
                                            : isLightTheme ? 'text-zinc-900' : 'text-zinc-200'
                                        }`}
                                      >
                                        {choice.name}
                                      </span>
                                      {choice.isRecommended && (
                                        <span
                                          className={`px-1.5 py-0.2 rounded-md text-[10px] font-black border ${
                                            isLightTheme
                                              ? 'bg-amber-50 text-amber-800 border-amber-200'
                                              : 'bg-amber-500/15 text-amber-400 border-amber-500/30'
                                          }`}
                                        >
                                          ⭐ Recomendado
                                        </span>
                                      )}
                                      {freeQty > 0 && (
                                        <span
                                          className={`px-1.5 py-0.2 rounded-md text-[10px] font-black border ${
                                            isLightTheme
                                              ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                                              : 'bg-emerald-500/15 text-emerald-400 border-emerald-500/20'
                                          }`}
                                        >
                                          🎁 {freeQty} Gratis
                                        </span>
                                      )}
                                      {choice.isIncluded && (
                                        <span className="px-1.5 py-0.5 rounded-md bg-emerald-500/15 text-emerald-700 dark:text-emerald-400 text-[10px] font-black uppercase">
                                          ✓ Incluido
                                        </span>
                                      )}
                                      {choice.maxQuantity && choice.maxQuantity > 0 ? (
                                        <span
                                          className={`px-1.5 py-0.2 rounded-md text-[10px] font-bold ${
                                            isLightTheme
                                              ? 'bg-zinc-100 text-zinc-600 border border-zinc-200'
                                              : 'bg-neutral-800 text-neutral-300 border border-neutral-700'
                                          }`}
                                        >
                                          Máx. {choice.maxQuantity}
                                        </span>
                                      ) : null}
                                    </div>

                                    {choice.description && (
                                      <p
                                        className={`text-xs line-clamp-1 mt-0.5 ${
                                          isLightTheme ? 'text-zinc-600' : 'text-neutral-400'
                                        }`}
                                      >
                                        {choice.description}
                                      </p>
                                    )}

                                    {priceSubtitle && (
                                      <span
                                        className={`block text-xs font-semibold mt-0.5 ${
                                          priceSubtitle === 'Gratis' || priceSubtitle === 'Incluido'
                                            ? isLightTheme ? 'text-emerald-700 font-bold' : 'text-emerald-400 font-bold'
                                            : choice.priceDelta > 0
                                            ? isLightTheme ? 'text-red-600 font-bold' : 'text-rose-400 font-bold'
                                            : isLightTheme
                                            ? 'text-zinc-600'
                                            : 'text-neutral-400'
                                        }`}
                                      >
                                        {priceSubtitle}
                                      </span>
                                    )}
                                  </div>
                                </div>

                                {/* Right: Quantity Selector when isMultiple, else radio circle */}
                                {isMultiple ? (
                                  <div className="flex items-center gap-1.5 shrink-0 pl-2" onClick={e => e.stopPropagation()}>
                                    <button
                                      type="button"
                                      onClick={() => handleUpdateChoiceQty(group.id, choice, -1)}
                                      disabled={qty <= minQty}
                                      className={`w-8 h-8 rounded-xl border flex items-center justify-center text-sm font-black disabled:opacity-25 disabled:cursor-not-allowed transition-all active:scale-90 ${
                                        isLightTheme
                                          ? 'border-zinc-300 bg-white hover:bg-zinc-100 text-zinc-800'
                                          : 'border-neutral-700 bg-neutral-800 hover:bg-neutral-700 text-white'
                                      }`}
                                      title="Disminuir cantidad"
                                    >
                                      <Minus className="w-3.5 h-3.5" />
                                    </button>

                                    <span
                                      className={`w-6 text-center font-black text-xs sm:text-sm ${
                                        isLightTheme ? 'text-zinc-950' : 'text-white'
                                      }`}
                                    >
                                      {qty}
                                    </span>

                                    <button
                                      type="button"
                                      onClick={() => handleUpdateChoiceQty(group.id, choice, 1)}
                                      disabled={isAtMax}
                                      className="w-8 h-8 rounded-xl bg-red-600 hover:bg-red-700 text-white flex items-center justify-center text-sm font-black disabled:opacity-25 disabled:cursor-not-allowed transition-all shadow-xs active:scale-90"
                                      title="Aumentar cantidad"
                                    >
                                      <Plus className="w-3.5 h-3.5" />
                                    </button>
                                  </div>
                                ) : (
                                  <div className="shrink-0 pl-2">
                                    <div
                                      className={`w-5 h-5 ${isGroupMulti ? 'rounded-md' : 'rounded-full'} border-2 flex items-center justify-center transition-all ${
                                        isSelected
                                          ? isGroupMulti
                                            ? 'border-red-600 bg-red-600 shadow-xs'
                                            : isLightTheme
                                            ? 'border-red-600 bg-white shadow-xs'
                                            : 'border-red-600 bg-neutral-900 shadow-xs'
                                          : isLightTheme
                                          ? 'border-zinc-300 bg-transparent'
                                          : 'border-neutral-600 bg-transparent'
                                      }`}
                                    >
                                      {isSelected &&
                                        (isGroupMulti ? (
                                          <Check className="w-3 h-3 text-white" />
                                        ) : (
                                          <div className="w-2.5 h-2.5 rounded-full bg-red-600" />
                                        ))}
                                    </div>
                                  </div>
                                )}
                              </div>

                              {/* Nested choices drawer if this choice is selected */}
                              {isSelected && choice.nestedChoices && choice.nestedChoices.length > 0 && (() => {
                                const curNestedIds = selectedNestedChoices[choice.id] || [];
                                const maxSubLimit =
                                  choice.subExtrasLimit && choice.subExtrasLimit > 0
                                    ? choice.subExtrasLimit
                                    : null;
                                const requiredSubCount =
                                  maxSubLimit !== null
                                    ? Math.min(maxSubLimit, choice.nestedChoices.length)
                                    : null;
                                const totalNestedSelected = choice.nestedChoices.reduce((sum, n) => {
                                  if (n.isMultiple) return sum + (nestedChoiceQuantities[`${choice.id}::${n.id}`] || 0);
                                  return sum + (curNestedIds.includes(n.id) ? 1 : 0);
                                }, 0);
                                const isSubLimitReached =
                                  maxSubLimit !== null && totalNestedSelected >= maxSubLimit;

                                return (
                                  <div
                                    className={`ml-4 sm:ml-8 p-3 rounded-2xl border-2 border-dashed space-y-2 ${
                                      isLightTheme
                                        ? 'border-rose-300 bg-rose-50/60'
                                        : 'border-rose-900/40 bg-rose-950/20'
                                    }`}
                                  >
                                    <div className="flex items-center justify-between gap-2">
                                      <span
                                        className={`text-[11px] font-black uppercase tracking-wider block ${
                                          isLightTheme ? 'text-rose-700' : 'text-rose-400'
                                        }`}
                                      >
                                        Sub-opciones Disponibles:
                                      </span>
                                      {requiredSubCount !== null && (
                                        <span
                                          className={`px-2 py-0.5 rounded-full text-[10px] font-black uppercase tracking-wider ${
                                            totalNestedSelected === requiredSubCount
                                              ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400'
                                              : 'bg-rose-500/15 text-rose-600 dark:text-rose-400'
                                          }`}
                                        >
                                          Elige {requiredSubCount} ({totalNestedSelected}/{requiredSubCount})
                                        </span>
                                      )}
                                    </div>
                                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                                      {choice.nestedChoices.map(nest => {
                                        const isNestMultiple = !!nest.isMultiple;
                                        const nestQty = isNestMultiple
                                          ? (nestedChoiceQuantities[`${choice.id}::${nest.id}`] || 0)
                                          : 0;
                                        const isNestSelected = isNestMultiple
                                          ? nestQty > 0
                                          : curNestedIds.includes(nest.id);
                                        const isNestAtMax = Boolean(
                                          (nest.maxQty && nest.maxQty > 0 && nestQty >= nest.maxQty) ||
                                          isSubLimitReached
                                        );
                                        const isNestDisabled = isNestMultiple
                                          ? nestQty === 0 && isSubLimitReached
                                          : !isNestSelected && isSubLimitReached;

                                        if (isNestMultiple) {
                                          return (
                                            <div
                                              key={nest.id}
                                              onClick={() => {
                                                if (nestQty === 0 && !isNestAtMax) {
                                                  handleUpdateNestedQty(choice, nest, 1);
                                                }
                                              }}
                                              className={`p-2.5 rounded-xl border text-left flex items-center justify-between gap-2 text-xs transition-colors cursor-pointer ${
                                                isNestSelected
                                                  ? isLightTheme
                                                    ? 'border-red-500 bg-white text-red-600 font-bold shadow-xs'
                                                    : 'border-red-500 bg-neutral-900 text-red-400 font-bold shadow-xs'
                                                  : isNestDisabled
                                                  ? isLightTheme
                                                    ? 'border-zinc-200 bg-zinc-100/70 text-zinc-400 opacity-45 cursor-not-allowed'
                                                    : 'border-neutral-800 bg-neutral-950 text-neutral-600 opacity-45 cursor-not-allowed'
                                                  : isLightTheme
                                                  ? 'border-zinc-200 bg-white text-zinc-800 hover:border-zinc-300'
                                                  : 'border-neutral-800 bg-neutral-900 text-neutral-300 hover:border-neutral-700'
                                              }`}
                                            >
                                              <div className="flex items-center gap-2 min-w-0 flex-1">
                                                {nest.imageUrl && (
                                                  <img src={nest.imageUrl} alt={nest.name} className="w-7 h-7 rounded-lg object-cover shrink-0" />
                                                )}
                                                <div className="min-w-0">
                                                  <span className="block truncate">{nest.name}</span>
                                                  {nest.priceDelta > 0 && !nest.hidePrice && (
                                                    <span className="font-bold text-red-600 text-[11px]">
                                                      +S/{nest.priceDelta.toFixed(2)} c/u
                                                    </span>
                                                  )}
                                                </div>
                                              </div>

                                              <div className="flex items-center gap-1 shrink-0" onClick={e => e.stopPropagation()}>
                                                <button
                                                  type="button"
                                                  disabled={nestQty <= 0}
                                                  onClick={() => handleUpdateNestedQty(choice, nest, -1)}
                                                  className={`w-6 h-6 rounded-lg border flex items-center justify-center font-black disabled:opacity-25 ${
                                                    isLightTheme
                                                      ? 'border-zinc-300 bg-white hover:bg-zinc-100 text-zinc-800'
                                                      : 'border-neutral-700 bg-neutral-800 hover:bg-neutral-700 text-white'
                                                  }`}
                                                >
                                                  <Minus className="w-3 h-3" />
                                                </button>
                                                <span className={`w-5 text-center font-black text-xs ${isLightTheme ? 'text-zinc-950' : 'text-white'}`}>
                                                  {nestQty}
                                                </span>
                                                <button
                                                  type="button"
                                                  disabled={isNestAtMax}
                                                  onClick={() => handleUpdateNestedQty(choice, nest, 1)}
                                                  className="w-6 h-6 rounded-lg bg-red-600 hover:bg-red-700 text-white flex items-center justify-center font-black disabled:opacity-25"
                                                >
                                                  <Plus className="w-3 h-3" />
                                                </button>
                                              </div>
                                            </div>
                                          );
                                        }

                                        return (
                                          <button
                                            key={nest.id}
                                            type="button"
                                            disabled={isNestDisabled}
                                            onClick={() => {
                                              setSelectedNestedChoices(prev => {
                                                const cur = prev[choice.id] || [];
                                                if (cur.includes(nest.id)) {
                                                  return {
                                                    ...prev,
                                                    [choice.id]: cur.filter(id => id !== nest.id),
                                                  };
                                                }
                                                if (maxSubLimit !== null && totalNestedSelected >= maxSubLimit) {
                                                  return prev;
                                                }
                                                if (maxSubLimit !== null && maxSubLimit > 1) {
                                                  return { ...prev, [choice.id]: [...cur, nest.id] };
                                                }
                                                return { ...prev, [choice.id]: [nest.id] };
                                              });
                                            }}
                                            className={`p-2.5 rounded-xl border text-left flex items-center justify-between gap-2 text-xs transition-colors ${
                                              isNestSelected
                                                ? isLightTheme
                                                  ? 'border-red-500 bg-white text-red-600 font-bold shadow-xs'
                                                  : 'border-red-500 bg-neutral-900 text-red-400 font-bold shadow-xs'
                                                : isNestDisabled
                                                ? isLightTheme
                                                  ? 'border-zinc-200 bg-zinc-100/70 text-zinc-400 opacity-45 cursor-not-allowed'
                                                  : 'border-neutral-800 bg-neutral-950 text-neutral-600 opacity-45 cursor-not-allowed'
                                                : isLightTheme
                                                ? 'border-zinc-200 bg-white text-zinc-800 hover:border-zinc-300'
                                                : 'border-neutral-800 bg-neutral-900 text-neutral-300 hover:border-neutral-700'
                                            }`}
                                          >
                                            <div className="flex items-center gap-2 min-w-0">
                                              {nest.imageUrl && (
                                                <img src={nest.imageUrl} alt={nest.name} className="w-6 h-6 rounded-md object-cover shrink-0" />
                                              )}
                                              <span className="truncate">{nest.name}</span>
                                            </div>
                                            {nest.priceDelta > 0 && !nest.hidePrice && (
                                              <span className="font-bold text-red-600 shrink-0">+S/{nest.priceDelta.toFixed(2)}</span>
                                            )}
                                          </button>
                                        );
                                      })}
                                    </div>
                                  </div>
                                );
                              })()}
                            </div>
                          );
                        })}
                      </div>
                    </details>
                  );
                })}

              {/* 3. Extras & Bordes Accordion (Image 4 Format) */}
              {enabledExtras.length > 0 && (
                <details
                  onToggle={syncExpandAllState}
                  className={`kh-details-smooth group rounded-3xl border overflow-hidden transition-all shadow-xs ${
                    isLightTheme
                      ? 'bg-white border-zinc-200/90'
                      : 'bg-neutral-900 border-neutral-800'
                  }`}
                >
                  <summary
                    style={{ touchAction: 'manipulation' }}
                    className={`cursor-pointer px-4 sm:px-5 py-4 flex items-center justify-between gap-3 select-none transition-colors ${
                      isLightTheme ? 'hover:bg-zinc-50' : 'hover:bg-neutral-800/60'
                    }`}
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span className="w-5 h-5 rounded-full bg-amber-500 text-white flex items-center justify-center shrink-0 shadow-xs">
                        <Sparkles className="w-3 h-3" />
                      </span>
                      <div className="min-w-0">
                        <h2
                          className={`font-black text-sm sm:text-base leading-tight truncate ${
                            isLightTheme ? 'text-zinc-900' : 'text-white'
                          }`}
                        >
                          Extras y Bordes Rellenos
                        </h2>
                        <div className="flex items-center gap-2 mt-0.5">
                          <span
                            className={`text-[11px] font-semibold ${
                              isLightTheme ? 'text-zinc-500' : 'text-neutral-400'
                            }`}
                          >
                            Elige varias opciones
                          </span>
                          <span
                            className={`px-2 py-0.5 rounded-full text-[10px] font-black uppercase tracking-wider ${
                              isLightTheme
                                ? 'bg-zinc-100 text-zinc-600 border border-zinc-200'
                                : 'bg-neutral-800 text-neutral-400 border border-neutral-700'
                            }`}
                          >
                            OPCIONAL
                          </span>
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      <span
                        className={`text-xs font-black px-2.5 py-1 rounded-full ${
                          selectedExtrasCount > 0
                            ? 'bg-amber-500 text-neutral-950 font-black'
                            : isLightTheme
                            ? 'bg-zinc-100 text-zinc-700'
                            : 'bg-neutral-800 text-neutral-300'
                        }`}
                      >
                        {selectedExtrasCount} / {enabledExtras.length}
                      </span>
                      <ChevronDown className="w-4 h-4 shrink-0 transition-transform -rotate-90 group-open:rotate-0 text-zinc-400" />
                    </div>
                  </summary>

                  <div
                    className={`px-4 sm:px-5 pb-5 pt-2 border-t grid grid-cols-1 sm:grid-cols-2 gap-2.5 ${
                      isLightTheme ? 'border-zinc-100' : 'border-neutral-800'
                    }`}
                  >
                    {enabledExtras.map(extra => {
                      const isChecked = Boolean(selectedExtras[extra.id]);
                      return (
                        <button
                          key={extra.id}
                          type="button"
                          onClick={() =>
                            setSelectedExtras(prev => ({
                              ...prev,
                              [extra.id]: !prev[extra.id],
                            }))
                          }
                          style={{ touchAction: 'manipulation' }}
                          className={`p-3 rounded-2xl border-2 transition-all flex items-center justify-between gap-2.5 text-left active:scale-[0.99] ${
                            isChecked
                              ? isLightTheme
                                ? 'border-amber-500 bg-amber-50/70 shadow-xs'
                                : 'border-amber-500 bg-amber-950/30 shadow-xs'
                              : isLightTheme
                              ? 'border-zinc-200 bg-white hover:border-zinc-300 hover:bg-zinc-50/60 text-zinc-900'
                              : 'border-neutral-800 bg-neutral-900 hover:border-neutral-700 text-white'
                          }`}
                        >
                          <div className="flex items-center gap-2.5 min-w-0">
                            <div
                              className={`w-5 h-5 rounded-lg border-2 flex items-center justify-center shrink-0 transition-all ${
                                isChecked
                                  ? 'border-amber-500 bg-amber-500 text-neutral-950'
                                  : isLightTheme
                                  ? 'border-zinc-300 bg-transparent'
                                  : 'border-neutral-600 bg-transparent'
                              }`}
                            >
                              {isChecked && <Check className="w-3.5 h-3.5 stroke-[3]" />}
                            </div>

                            {extra.imageUrl && (
                              <img
                                src={extra.imageUrl}
                                alt={extra.name}
                                className="w-10 h-10 rounded-xl object-cover shrink-0 border border-zinc-200 dark:border-neutral-700"
                              />
                            )}

                            <div className="min-w-0">
                              <span
                                className={`text-xs sm:text-sm font-bold truncate block ${
                                  isChecked
                                    ? isLightTheme
                                      ? 'text-zinc-950'
                                      : 'text-white'
                                    : isLightTheme
                                    ? 'text-zinc-800'
                                    : 'text-zinc-200'
                                }`}
                              >
                                {extra.name}
                              </span>
                              {extra.isIncluded && (
                                <span className="text-[10px] font-black uppercase text-emerald-600 dark:text-emerald-400 block mt-0.5">
                                  ✓ Incluido por defecto
                                </span>
                              )}
                            </div>
                          </div>

                          <span
                            className={`text-xs font-black shrink-0 ${
                              extra.isIncluded
                                ? isLightTheme
                                  ? 'text-emerald-700 bg-emerald-100 px-2 py-0.5 rounded-full'
                                  : 'text-emerald-400 bg-emerald-950/60 px-2 py-0.5 rounded-full'
                                : isLightTheme
                                ? 'text-amber-700'
                                : 'text-amber-400'
                            }`}
                          >
                            {extra.isIncluded ? 'Incluido' : `+ S/ ${extra.price.toFixed(2)}`}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </details>
              )}

              {/* 4. Kitchen Instructions Accordion */}
              <details
                onToggle={syncExpandAllState}
                className={`kh-details-smooth group rounded-3xl border overflow-hidden transition-all shadow-xs ${
                  isLightTheme
                    ? 'bg-white border-zinc-200/90'
                    : 'bg-neutral-900 border-neutral-800'
                }`}
              >
                <summary
                  style={{ touchAction: 'manipulation' }}
                  className={`cursor-pointer px-4 sm:px-5 py-4 flex items-center justify-between gap-3 select-none transition-colors ${
                    isLightTheme ? 'hover:bg-zinc-50' : 'hover:bg-neutral-800/60'
                  }`}
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <span className="w-5 h-5 rounded-full bg-zinc-600 text-white flex items-center justify-center shrink-0 shadow-xs">
                      <FileText className="w-3 h-3" />
                    </span>
                    <div className="min-w-0">
                      <h2
                        className={`font-black text-sm sm:text-base leading-tight truncate ${
                          isLightTheme ? 'text-zinc-900' : 'text-white'
                        }`}
                      >
                        Instrucciones para Cocina / Horno
                      </h2>
                      <span
                        className={`block text-[11px] font-semibold mt-0.5 ${
                          isLightTheme ? 'text-zinc-500' : 'text-neutral-400'
                        }`}
                      >
                        Notas especiales para el horneado
                      </span>
                    </div>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <span
                      className={`text-xs font-semibold px-2.5 py-1 rounded-full ${
                        isLightTheme
                          ? 'bg-zinc-100 text-zinc-600'
                          : 'bg-neutral-800 text-neutral-400'
                      }`}
                    >
                      {notes.trim() ? 'Con nota' : 'Opcional'}
                    </span>
                    <ChevronDown className="w-4 h-4 shrink-0 transition-transform -rotate-90 group-open:rotate-0 text-zinc-400" />
                  </div>
                </summary>

                <div
                  className={`px-4 sm:px-5 pb-5 pt-2 border-t ${
                    isLightTheme ? 'border-zinc-100' : 'border-neutral-800'
                  }`}
                >
                  <label htmlFor="prod-kitchen-notes" className="sr-only">
                    Instrucciones especiales para cocina
                  </label>
                  <textarea
                    id="prod-kitchen-notes"
                    rows={2}
                    value={notes}
                    onChange={e => setNotes(e.target.value)}
                    placeholder="Ej: Bien dorada, sin orégano, cortar en 8 porciones..."
                    className={`w-full px-3.5 py-2.5 rounded-2xl border text-xs sm:text-sm focus:outline-none ${
                      isLightTheme
                        ? 'bg-zinc-50 border-zinc-200 text-zinc-900 placeholder-zinc-400'
                        : 'bg-neutral-950 border-neutral-800 text-white placeholder-neutral-500'
                    }`}
                  />
                </div>
              </details>
            </div>
          </div>
        </div>
      </main>

      {/* Fixed (or Sticky inside Preview) Mobile-App Bottom Action Bar */}
      <div
        className={`${
          isPreview ? 'sticky bottom-0 z-30' : 'fixed bottom-0 left-0 right-0 z-40'
        } border-t safe-bottom-bar ${
          forceMobileLayout ? 'px-3 py-2.5' : 'px-3 sm:px-6 py-2.5 sm:py-3'
        } ${
          isBrasasPdp
            ? 'bg-[#09090d]/95 backdrop-blur-xl border-amber-500/25 shadow-[0_-10px_30px_rgba(0,0,0,0.7)]'
            : isCafePdp
            ? 'bg-[#120E0C]/95 backdrop-blur-xl border-[#C47A44]/30 shadow-[0_-10px_30px_rgba(0,0,0,0.75)]'
            : isAtelierPdp
            ? 'bg-[#FFFDF8]/95 backdrop-blur-md border-[#DDD5C7] shadow-[0_-8px_24px_rgba(35,75,54,0.08)]'
            : isColmenaPdp
            ? 'bg-[#FFFDF7]/95 backdrop-blur-md border-[#E8D8BA] shadow-[0_-8px_24px_rgba(201,122,22,0.1)]'
            : isCostaPdp
            ? 'bg-white/95 backdrop-blur-md border-sky-200 shadow-[0_-8px_24px_rgba(15,76,129,0.1)]'
            : isHutPdp
            ? 'bg-white border-red-200 shadow-[0_-8px_24px_rgba(200,16,46,0.1)]'
            : isLightTheme
            ? 'bg-white border-zinc-200 shadow-[0_-8px_24px_rgba(0,0,0,0.06)]'
            : 'bg-neutral-950 border-neutral-800 shadow-[0_-8px_28px_rgba(0,0,0,0.6)]'
        }`}
      >
        <div
          className={`max-w-6xl mx-auto flex items-center justify-between ${
            forceMobileLayout ? 'gap-2' : 'gap-2.5 sm:gap-4'
          }`}
        >
          {/* App-Style Stepper */}
          <div
            className={`flex items-center rounded-2xl border ${
              forceMobileLayout ? 'p-0.5' : 'p-0.5 sm:p-1'
            } shrink-0 ${
              isLightTheme
                ? 'bg-zinc-100 border-zinc-200'
                : 'bg-neutral-900 border-neutral-800'
            }`}
          >
            <button
              type="button"
              aria-label="Disminuir cantidad"
              disabled={quantity <= 1}
              onClick={() => {
                triggerHaptic('tap');
                setQuantity(q => Math.max(1, q - 1));
              }}
              style={{ touchAction: 'manipulation' }}
              className={`${
                forceMobileLayout ? 'w-11 h-11' : 'w-11 h-11 sm:w-10 sm:h-10'
              } kh-tactile rounded-xl flex items-center justify-center disabled:opacity-30 active:scale-90 transition-transform`}
            >
              <Minus className="w-4 h-4" />
            </button>
            <span
              className={`${
                forceMobileLayout ? 'w-7 text-sm' : 'w-7 sm:w-8 text-sm sm:text-base'
              } text-center font-black tabular-nums ${
                isLightTheme ? 'text-zinc-950' : 'text-white'
              }`}
            >
              {quantity}
            </span>
            <button
              type="button"
              aria-label="Aumentar cantidad"
              onClick={() => {
                triggerHaptic('tap');
                setQuantity(q => q + 1);
              }}
              style={{ touchAction: 'manipulation' }}
              className={`${
                forceMobileLayout ? 'w-11 h-11' : 'w-11 h-11 sm:w-10 sm:h-10'
              } kh-tactile rounded-xl flex items-center justify-center active:scale-90 transition-transform`}
            >
              <Plus className="w-4 h-4" />
            </button>
          </div>

          {/* Solid App Button with Configured Button & Contrast Colors */}
          <button
            type="button"
            disabled={!selectionValidation.valid}
            title={!selectionValidation.valid ? selectionValidation.reason : undefined}
            onClick={() => {
              triggerHaptic('add');
              handleAdd();
            }}
            data-auto-contrast={autoButtonContrast ? 'true' : 'false'}
            className="store-btn-solid kh-tactile flex-1 min-w-0 min-h-[46px] py-3 sm:py-3.5 px-3.5 sm:px-5 rounded-2xl font-black text-xs sm:text-base shadow-md active:scale-[0.98] transition-all flex items-center justify-between gap-2 whitespace-nowrap disabled:opacity-45 disabled:cursor-not-allowed disabled:active:scale-100"
          >
            <span className="truncate">
              {selectionValidation.valid ? 'Agregar al Pedido' : selectionValidation.reason}
            </span>
            <span className="shrink-0 px-2 sm:px-2.5 py-0.5 rounded-lg bg-black/15 font-black text-xs sm:text-sm tabular-nums">
              S/&nbsp;{totalPrice.toFixed(2)}
            </span>
          </button>
        </div>
      </div>
    </div>
  );
};
