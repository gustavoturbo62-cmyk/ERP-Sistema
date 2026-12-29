import React, { useState, useEffect, useRef, useId, useMemo } from 'react';
import {
  Product,
  ProductSizeConfig,
  OrderItem,
  CartSubOptionSelection,
  CartExtra,
  SubOptionGroup,
  SubOptionChoice,
  SubOptionNestedChoice,
  ExtraModifier,
} from '../../types/catalog';
import { useOrderCatalog } from '../../context/OrderCatalogContext';
import { useSettings } from '../../context/SettingsContext';
import { CartaStyleId } from '../../types/settings';
import { SmartImage } from './SmartImage';
import {
  resolveProductBasePrice,
  resolveSizePrice,
  resolveSubOptionPriceDelta,
  resolveExtraPrice,
  findMatchingApparelVariant,
  resolveApparelVariantStock,
  resolveApparelUnitPrice,
} from '../../utils/productPricing';
import {
  X,
  Plus,
  Minus,
  Check,
  Pizza,
  Sparkles,
  ChefHat,
  Layers,
  AlertCircle,
  Shirt,
  Palette,
  Ruler,
  Gift,
  ChevronLeft,
  ChevronDown,
  Heart,
  CheckCircle2,
} from 'lucide-react';

interface ProductCustomizerModalProps {
  product: Product | null;
  isOpen: boolean;
  onClose: () => void;
  onAddToCart: (item: OrderItem) => void;
  mode?: 'storefront' | 'pos';
  previewTenantId?: string;
  layoutVariant?: 'modal' | 'carta_sheet';
  cartaStyle?: CartaStyleId;
}

const getNestedKey = (choiceId: string, nestId: string) => `${choiceId}::${nestId}`;

const getEffectiveExtraUnitPrice = (extra: ExtraModifier, qty: number): number => {
  if (extra.isIncluded || qty <= 0) return 0;
  if (extra.conditionalRule && qty >= extra.conditionalRule.minQty) {
    return extra.conditionalRule.discountedPrice;
  }
  return extra.price;
};

export const ProductCustomizerModal: React.FC<ProductCustomizerModalProps> = ({
  product,
  isOpen,
  onClose,
  onAddToCart,
  mode = 'storefront',
  previewTenantId,
  layoutVariant = 'modal',
  cartaStyle = 'expressive',
}) => {
  const isCartaSheet = layoutVariant === 'carta_sheet';
  const dialogRef = useRef<HTMLDialogElement>(null);
  const cartaScrollRef = useRef<HTMLDivElement>(null);
  const sectionRefs = useRef<Record<string, HTMLDivElement | null>>({});
  const collapseTimersRef = useRef<Record<string, number>>({});
  const titleId = useId();
  const notesId = useId();
  const { products: catalogProducts } = useOrderCatalog();
  const { activeTenant } = useSettings();
  const activeTenantId = previewTenantId ?? activeTenant?.id;

  const isHalfAndHalf = product?.productType === 'half_and_half';
  const isApparel = product?.productType === 'apparel';
  const availableFlavorPizzas = useMemo(
    () =>
      catalogProducts.filter(
        (p) => p.category === 'pizzas' && p.productType !== 'half_and_half' && p.isAvailable
      ),
    [catalogProducts]
  );

  const [firstHalfId, setFirstHalfId] = useState<string>('');
  const [secondHalfId, setSecondHalfId] = useState<string>('');
  const [selectedSize, setSelectedSize] = useState<ProductSizeConfig | null>(null);
  const [selectedSubOptions, setSelectedSubOptions] = useState<Record<string, string>>({});
  const [selectedSubOptionsMulti, setSelectedSubOptionsMulti] = useState<Record<string, string[]>>({});
  const [subOptionQuantities, setSubOptionQuantities] = useState<Record<string, number>>({});
  const [selectedNestedChoices, setSelectedNestedChoices] = useState<Record<string, string[]>>({});
  const [nestedChoiceQuantities, setNestedChoiceQuantities] = useState<Record<string, number>>({});
  const [extraQuantities, setExtraQuantities] = useState<Record<string, number>>({});
  const [notes, setNotes] = useState('');
  const [quantity, setQuantity] = useState(1);

  // Apparel states
  const [apparelSizeId, setApparelSizeId] = useState<string>('');
  const [apparelColorId, setApparelColorId] = useState<string>('');
  const [apparelModelId, setApparelModelId] = useState<string>('');
  const [apparelGiftWrap, setApparelGiftWrap] = useState(false);
  const [apparelCustomPrintText, setApparelCustomPrintText] = useState('');
  const [showSizeGuide, setShowSizeGuide] = useState(false);

  // Carta sheet UX states (all options start open; auto-close when chosen)
  const [collapsedSections, setCollapsedSections] = useState<Record<string, boolean>>({});
  const [isScrolledPastHero, setIsScrolledPastHero] = useState(false);
  const [favoriteIds, setFavoriteIds] = useState<string[]>(() => {
    if (typeof window === 'undefined') return [];
    try {
      const raw = localStorage.getItem('kh_carta_favorites_v1');
      const parsed = raw ? JSON.parse(raw) : [];
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  });

  const isFavorite = Boolean(product && favoriteIds.includes(product.id));
  const toggleFavorite = () => {
    if (!product) return;
    setFavoriteIds((prev) => {
      const next = prev.includes(product.id)
        ? prev.filter((id) => id !== product.id)
        : [...prev, product.id];
      try {
        localStorage.setItem('kh_carta_favorites_v1', JSON.stringify(next));
      } catch {
        // noop
      }
      return next;
    });
  };

  useEffect(() => {
    if (isCartaSheet) return;
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (isOpen && product) {
      if (!dialog.open) dialog.showModal();
    } else if (dialog.open) {
      dialog.close();
    }
  }, [isOpen, product, isCartaSheet]);

  useEffect(() => {
    if (!isCartaSheet || !isOpen || !product) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [isCartaSheet, isOpen, product, onClose]);

  useEffect(() => {
    return () => {
      Object.values(collapseTimersRef.current).forEach((t) => window.clearTimeout(t));
      collapseTimersRef.current = {};
    };
  }, []);

  useEffect(() => {
    if (!product) return;

    setFirstHalfId(availableFlavorPizzas[0]?.id || '');
    setSecondHalfId(availableFlavorPizzas[1]?.id || availableFlavorPizzas[0]?.id || '');

    if (product.hasSizes && product.sizes.length > 0) {
      const defaultSize =
        product.sizes.find((s) => s.isDefault && s.enabled) ||
        product.sizes.find((s) => s.enabled) ||
        product.sizes[0];
      setSelectedSize(defaultSize);
    } else {
      setSelectedSize(null);
    }

    const initialSingle: Record<string, string> = {};
    const initialMulti: Record<string, string[]> = {};
    const initialQtys: Record<string, number> = {};

    (product.subOptions || []).forEach((group) => {
      const visibleChoices = (group.choices || []).filter((c) => !c.hidden);
      if (group.enabled === false || visibleChoices.length === 0) return;

      const hasMultipleChoice = visibleChoices.some((c) => c.isMultiple);
      const isGroupMulti = Boolean(group.maxSelection && group.maxSelection > 1);

      visibleChoices.forEach((choice) => {
        if (choice.isMultiple) {
          initialQtys[choice.id] =
            choice.isIncluded || choice.isDefault ? Math.max(1, choice.freeQuantity || 1) : 0;
        }
      });

      if (isGroupMulti) {
        const defaults = visibleChoices
          .filter((c) => !c.isMultiple && (c.isDefault || c.isIncluded))
          .slice(0, group.maxSelection)
          .map((c) => c.id);
        if (defaults.length > 0) {
          initialMulti[group.id] = defaults;
        } else if (group.required) {
          const fallbackChoice =
            visibleChoices.find((c) => !c.isMultiple && (c.priceDelta ?? 0) <= 0) ||
            visibleChoices.find((c) => !c.isMultiple);
          if (fallbackChoice) initialMulti[group.id] = [fallbackChoice.id];
        }
      } else {
        const nonMultiDefault = visibleChoices.find((c) => !c.isMultiple && (c.isDefault || c.isIncluded));
        if (nonMultiDefault) {
          initialSingle[group.id] = nonMultiDefault.id;
        } else if (!hasMultipleChoice && group.required) {
          const fallback = visibleChoices.find((c) => (c.priceDelta ?? 0) <= 0) || visibleChoices[0];
          if (fallback) initialSingle[group.id] = fallback.id;
        } else if (hasMultipleChoice && group.required) {
          // Si el grupo obligatorio usa contadores múltiples y ninguno vino preseleccionado, marcar 1 en la primera opción sin recargo
          const totalMultipleSelected = visibleChoices.reduce(
            (acc, c) => acc + (c.isMultiple ? initialQtys[c.id] || 0 : 0),
            0
          );
          if (totalMultipleSelected === 0) {
            const fallbackMulti =
              visibleChoices.find((c) => c.isMultiple && (c.priceDelta ?? 0) <= 0) ||
              visibleChoices.find((c) => c.isMultiple);
            if (fallbackMulti) {
              initialQtys[fallbackMulti.id] = 1;
            }
          }
        }
      }
    });

    setSelectedSubOptions(initialSingle);
    setSelectedSubOptionsMulti(initialMulti);
    setSubOptionQuantities(initialQtys);
    setSelectedNestedChoices({});
    setNestedChoiceQuantities({});

    const initialExtras: Record<string, number> = {};
    (product.allowedExtras || []).forEach((ext) => {
      if (ext.enabled !== false && ext.isIncluded) {
        initialExtras[ext.id] = 1;
      }
    });
    setExtraQuantities(initialExtras);
    setNotes('');
    setQuantity(1);

    if (product.productType === 'apparel' && product.apparelConfig) {
      const cfg = product.apparelConfig;
      setApparelSizeId(cfg.sizes.find((s) => s.enabled)?.id || '');
      setApparelColorId(cfg.colors.find((c) => c.enabled)?.id || '');
      setApparelModelId(cfg.models.find((m) => m.enabled)?.id || '');
      setApparelGiftWrap(false);
      setApparelCustomPrintText('');
      setShowSizeGuide(false);
    }

    // Reset carta_sheet UI state: all option sections start OPEN
    Object.values(collapseTimersRef.current).forEach((t) => window.clearTimeout(t));
    collapseTimersRef.current = {};
    setCollapsedSections({});
    setIsScrolledPastHero(false);
    if (cartaScrollRef.current) {
      cartaScrollRef.current.scrollTop = 0;
    }
  }, [product, isOpen, availableFlavorPizzas]);

  // Light dismiss fallback when clicking outside dialog card
  const handleBackdropClick = (e: React.MouseEvent<HTMLDialogElement>) => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    const rect = dialog.getBoundingClientRect();
    const isOutside =
      e.clientX < rect.left ||
      e.clientX > rect.right ||
      e.clientY < rect.top ||
      e.clientY > rect.bottom;
    if (isOutside && e.target === dialog) {
      onClose();
    }
  };

  const isSingleChoiceSelected = (group: SubOptionGroup, choiceId: string) => {
    if (group.maxSelection && group.maxSelection > 1) {
      return (selectedSubOptionsMulti[group.id] || []).includes(choiceId);
    }
    return selectedSubOptions[group.id] === choiceId;
  };

  const isChoiceActive = (group: SubOptionGroup, choice: SubOptionChoice): boolean => {
    if (choice.isMultiple) return (subOptionQuantities[choice.id] || 0) > 0;
    return isSingleChoiceSelected(group, choice.id);
  };

  const getGroupTotalSelected = (group: SubOptionGroup) =>
    (group.choices || []).reduce((sum, c) => {
      if (c.isMultiple) return sum + (subOptionQuantities[c.id] || 0);
      return sum + (isSingleChoiceSelected(group, c.id) ? 1 : 0);
    }, 0);

  // Collect all active option IDs and names for conditional group visibility (conditionOptionId)
  const activeConditionTokens = useMemo(() => {
    const tokens = new Set<string>();
    if (!product) return tokens;

    if (selectedSize) {
      tokens.add(selectedSize.id);
      tokens.add(selectedSize.name.toLowerCase());
    }

    (product.subOptions || []).forEach((group) => {
      if (group.enabled === false) return;
      (group.choices || []).forEach((choice) => {
        const active = choice.isMultiple
          ? (subOptionQuantities[choice.id] || 0) > 0
          : group.maxSelection && group.maxSelection > 1
          ? (selectedSubOptionsMulti[group.id] || []).includes(choice.id)
          : selectedSubOptions[group.id] === choice.id;

        if (active) {
          tokens.add(choice.id);
          tokens.add(choice.name.toLowerCase());

          const curNested = selectedNestedChoices[choice.id] || [];
          (choice.nestedChoices || []).forEach((nest) => {
            const nestActive = nest.isMultiple
              ? (nestedChoiceQuantities[getNestedKey(choice.id, nest.id)] || 0) > 0
              : curNested.includes(nest.id);
            if (nestActive) {
              tokens.add(nest.id);
              tokens.add(nest.name.toLowerCase());
            }
          });
        }
      });
    });

    (product.allowedExtras || []).forEach((ext) => {
      if (ext.enabled !== false && (extraQuantities[ext.id] || 0) > 0) {
        tokens.add(ext.id);
        tokens.add(ext.name.toLowerCase());
      }
    });

    return tokens;
  }, [
    product,
    selectedSize,
    selectedSubOptions,
    selectedSubOptionsMulti,
    subOptionQuantities,
    selectedNestedChoices,
    nestedChoiceQuantities,
    extraQuantities,
  ]);

  const isGroupVisible = (group: SubOptionGroup): boolean => {
    if (group.enabled === false) return false;
    const cond = group.conditionOptionId?.trim();
    if (!cond) return true;
    return activeConditionTokens.has(cond) || activeConditionTokens.has(cond.toLowerCase());
  };

  const visibleSubOptionGroups = useMemo(
    () => (product?.subOptions || []).filter(isGroupVisible),
    [product, activeConditionTokens]
  );

  const resolveFlavorSizePrice = (flavor: Product | undefined, size: ProductSizeConfig | null): number => {
    if (!flavor) {
      if (size && product) return resolveSizePrice(product, size, activeTenantId);
      return product ? resolveProductBasePrice(product, activeTenantId) : 0;
    }
    if (!size) return resolveProductBasePrice(flavor, activeTenantId);
    const matched =
      flavor.sizes.find((s) => s.id === size.id) ||
      flavor.sizes.find((s) => s.name.toLowerCase() === size.name.toLowerCase());
    return matched ? resolveSizePrice(flavor, matched, activeTenantId) : product ? resolveSizePrice(product, size, activeTenantId) : size.price;
  };

  const firstHalfPizza = availableFlavorPizzas.find((p) => p.id === firstHalfId) || availableFlavorPizzas[0];
  const secondHalfPizza =
    availableFlavorPizzas.find((p) => p.id === secondHalfId) ||
    availableFlavorPizzas[1] ||
    availableFlavorPizzas[0];

  const matchedApparelVariant = isApparel
    ? findMatchingApparelVariant(product?.apparelConfig, apparelSizeId, apparelColorId, apparelModelId)
    : undefined;
  const matchedApparelStock = isApparel
    ? resolveApparelVariantStock(matchedApparelVariant, activeTenantId)
    : undefined;
  const selectedApparelColor = isApparel
    ? product?.apparelConfig?.colors.find((c) => c.id === apparelColorId)
    : undefined;

  const basePrice = !product
    ? 0
    : isApparel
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
  visibleSubOptionGroups.forEach((group) => {
    (group.choices || []).forEach((choice) => {
      if (!isChoiceActive(group, choice)) return;
      const effectiveDelta = resolveSubOptionPriceDelta(choice, activeTenantId);

      if (choice.isMultiple) {
        const qty = subOptionQuantities[choice.id] || 0;
        const includedFree = choice.isIncluded ? Math.max(1, choice.freeQuantity || 0) : choice.freeQuantity || 0;
        const billableQty = Math.max(0, qty - includedFree);
        subOptionsDelta += billableQty * effectiveDelta;
      } else if (!choice.isIncluded) {
        subOptionsDelta += effectiveDelta;
      }

      const nestedSelected = selectedNestedChoices[choice.id] || [];
      (choice.nestedChoices || []).forEach((nest) => {
        if (nest.isMultiple) {
          const nestQty = nestedChoiceQuantities[getNestedKey(choice.id, nest.id)] || 0;
          if (nestQty > 0) {
            subOptionsDelta += nestQty * (nest.priceDelta || 0);
          }
        } else if (nestedSelected.includes(nest.id)) {
          subOptionsDelta += nest.priceDelta || 0;
        }
      });
    });
  });

  let extrasTotal = 0;
  if (product) {
    (product.allowedExtras || []).forEach((extra) => {
      if (extra.enabled === false) return;
      const qty = extraQuantities[extra.id] || 0;
      if (qty > 0) {
        extrasTotal += resolveExtraPrice(product, extra, qty, activeTenantId) * qty;
      }
    });
  }

  const unitPrice = basePrice + subOptionsDelta + extrasTotal;
  const totalPrice = unitPrice * quantity;

  const selectionValidation = useMemo(() => {
    if (!product) return { valid: false, reason: '' };
    if (!isApparel && product.hasSizes && (product.sizes || []).some((s) => s.enabled) && !selectedSize) {
      return { valid: false, reason: 'Elige un tamaño para continuar' };
    }
    if (isHalfAndHalf && (!firstHalfPizza || !secondHalfPizza)) {
      return { valid: false, reason: 'Elige las 2 mitades de la pizza' };
    }

    for (const group of visibleSubOptionGroups) {
      if (!group.choices || group.choices.length === 0) continue;

      const groupTotal = getGroupTotalSelected(group);
      const hasQuota = Boolean(group.maxSelection && group.maxSelection > 1);
      const mustFulfill = Boolean(group.required) || (isCartaSheet && hasQuota);

      if (mustFulfill) {
        if (hasQuota && group.maxSelection) {
          const hasMultiChoice = group.choices.some((c) => c.isMultiple);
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
        return { valid: false, reason: `Máximo ${group.maxSelection} opciones en "${group.name}"` };
      }

      for (const choice of group.choices) {
        if (!isChoiceActive(group, choice) || !choice.nestedChoices || choice.nestedChoices.length === 0) {
          continue;
        }
        const subLimit = choice.subExtrasLimit && choice.subExtrasLimit > 0 ? choice.subExtrasLimit : 0;
        if (subLimit > 0) {
          const hasMultiNested = choice.nestedChoices.some((n) => n.isMultiple);
          const requiredCount = hasMultiNested
            ? subLimit
            : Math.min(subLimit, choice.nestedChoices.length);
          const curNestedIds = selectedNestedChoices[choice.id] || [];
          const nestedCount = choice.nestedChoices.reduce((sum, n) => {
            if (n.isMultiple) return sum + (nestedChoiceQuantities[getNestedKey(choice.id, n.id)] || 0);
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
    product,
    isApparel,
    isCartaSheet,
    selectedSize,
    isHalfAndHalf,
    firstHalfPizza,
    secondHalfPizza,
    visibleSubOptionGroups,
    selectedSubOptions,
    selectedSubOptionsMulti,
    subOptionQuantities,
    selectedNestedChoices,
    nestedChoiceQuantities,
  ]);

  const enabledExtras = (product?.allowedExtras || []).filter((e) => e.enabled !== false);

  const orderedCartaSectionIds = useMemo(() => {
    if (!product) return [] as string[];
    const ids: string[] = [];
    if (isHalfAndHalf && availableFlavorPizzas.length > 0) ids.push('half_and_half');
    if (isApparel && product.apparelConfig) {
      if (product.apparelConfig.colors.some((c) => c.enabled)) ids.push('apparel_color');
      if (product.apparelConfig.sizes.some((s) => s.enabled)) ids.push('apparel_size');
      if (product.apparelConfig.models.some((m) => m.enabled)) ids.push('apparel_model');
    }
    if (!isApparel && product.hasSizes && product.sizes.some((s) => s.enabled)) {
      ids.push('size');
    }
    visibleSubOptionGroups.forEach((g) => {
      if (g.choices && g.choices.length > 0) ids.push(`sub:${g.id}`);
    });
    if (enabledExtras.length > 0) ids.push('extras');
    return ids;
  }, [product, isHalfAndHalf, availableFlavorPizzas.length, isApparel, visibleSubOptionGroups, enabledExtras.length]);

  const scheduleCollapseAndAdvance = (sectionId: string) => {
    if (!isCartaSheet) return;
    if (collapseTimersRef.current[sectionId]) {
      window.clearTimeout(collapseTimersRef.current[sectionId]);
    }
    collapseTimersRef.current[sectionId] = window.setTimeout(() => {
      setCollapsedSections((prev) => {
        const next = { ...prev, [sectionId]: true };
        const currentIdx = orderedCartaSectionIds.indexOf(sectionId);
        if (currentIdx >= 0) {
          const nextOpenId = orderedCartaSectionIds
            .slice(currentIdx + 1)
            .find((id) => !next[id]);
          if (nextOpenId) {
            window.setTimeout(() => {
              sectionRefs.current[nextOpenId]?.scrollIntoView({
                behavior: 'smooth',
                block: 'nearest',
              });
            }, 130);
          }
        }
        return next;
      });
      delete collapseTimersRef.current[sectionId];
    }, 200);
  };

  const toggleSectionCollapsed = (sectionId: string) => {
    if (collapseTimersRef.current[sectionId]) {
      window.clearTimeout(collapseTimersRef.current[sectionId]);
      delete collapseTimersRef.current[sectionId];
    }
    setCollapsedSections((prev) => ({ ...prev, [sectionId]: !prev[sectionId] }));
  };

  const handleSelectSingleChoice = (group: SubOptionGroup, choiceId: string) => {
    const targetChoice = (group.choices || []).find((c) => c.id === choiceId);
    const hasNested = Boolean(targetChoice?.nestedChoices && targetChoice.nestedChoices.length > 0);

    if (group.maxSelection && group.maxSelection > 1) {
      const curList = selectedSubOptionsMulti[group.id] || [];
      if (curList.includes(choiceId)) {
        if (targetChoice?.isIncluded) return;
        setSelectedSubOptionsMulti((prev) => ({
          ...prev,
          [group.id]: curList.filter((id) => id !== choiceId),
        }));
        return;
      }
      const currentTotal = getGroupTotalSelected(group);
      if (currentTotal >= group.maxSelection) return;
      setSelectedSubOptionsMulti((prev) => ({
        ...prev,
        [group.id]: [...curList, choiceId],
      }));
      if (currentTotal + 1 >= group.maxSelection && !hasNested) {
        scheduleCollapseAndAdvance(`sub:${group.id}`);
      }
      return;
    }

    const wasAlreadySelected = selectedSubOptions[group.id] === choiceId;
    setSelectedSubOptions((prev) => {
      if (!group.required && prev[group.id] === choiceId) {
        if (!targetChoice?.isIncluded) {
          const next = { ...prev };
          delete next[group.id];
          return next;
        }
      }
      return {
        ...prev,
        [group.id]: choiceId,
      };
    });

    const isUnselectingOptional = !group.required && wasAlreadySelected && !targetChoice?.isIncluded;
    if (!isUnselectingOptional && !hasNested) {
      scheduleCollapseAndAdvance(`sub:${group.id}`);
    }
  };

  const handleUpdateChoiceQty = (group: SubOptionGroup, choice: SubOptionChoice, delta: number) => {
    const curQty = subOptionQuantities[choice.id] || 0;
    const minQty = choice.isIncluded ? Math.max(1, choice.freeQuantity || 1) : 0;
    const nextQty = Math.max(minQty, curQty + delta);
    const currentTotal = getGroupTotalSelected(group);

    if (delta > 0) {
      const maxPerChoice = choice.maxQuantity && choice.maxQuantity > 0 ? choice.maxQuantity : 99;
      if (nextQty > maxPerChoice) return;
      if (group.maxSelection && group.maxSelection > 0 && currentTotal >= group.maxSelection) {
        return;
      }
    }

    setSubOptionQuantities((prev) => ({
      ...prev,
      [choice.id]: nextQty,
    }));

    const hasNested = Boolean(choice.nestedChoices && choice.nestedChoices.length > 0);
    if (
      delta > 0 &&
      group.maxSelection &&
      group.maxSelection > 0 &&
      currentTotal + (nextQty - curQty) >= group.maxSelection &&
      !hasNested
    ) {
      scheduleCollapseAndAdvance(`sub:${group.id}`);
    }
  };

  const handleUpdateNestedQty = (
    choice: SubOptionChoice,
    nest: SubOptionNestedChoice,
    delta: number,
    parentGroup?: SubOptionGroup
  ) => {
    const key = getNestedKey(choice.id, nest.id);
    const curQty = nestedChoiceQuantities[key] || 0;
    const nextQty = Math.max(0, curQty + delta);
    const curNestedIds = selectedNestedChoices[choice.id] || [];
    const totalNested = (choice.nestedChoices || []).reduce((sum, n) => {
      if (n.isMultiple) return sum + (nestedChoiceQuantities[getNestedKey(choice.id, n.id)] || 0);
      return sum + (curNestedIds.includes(n.id) ? 1 : 0);
    }, 0);

    if (delta > 0) {
      const maxPerNest = nest.maxQty && nest.maxQty > 0 ? nest.maxQty : 99;
      if (nextQty > maxPerNest) return;

      if (choice.subExtrasLimit && choice.subExtrasLimit > 0) {
        if (totalNested >= choice.subExtrasLimit) return;
      }
    }

    setNestedChoiceQuantities((prev) => ({
      ...prev,
      [key]: nextQty,
    }));

    if (
      delta > 0 &&
      parentGroup &&
      choice.subExtrasLimit &&
      choice.subExtrasLimit > 0 &&
      totalNested + (nextQty - curQty) >= choice.subExtrasLimit
    ) {
      const isParentSatisfied =
        !parentGroup.maxSelection ||
        parentGroup.maxSelection <= 1 ||
        getGroupTotalSelected(parentGroup) >= parentGroup.maxSelection;
      if (isParentSatisfied) {
        scheduleCollapseAndAdvance(`sub:${parentGroup.id}`);
      }
    }
  };

  const handleToggleNestedChoice = (
    choice: SubOptionChoice,
    nestId: string,
    maxSubLimit: number | null,
    totalNestedSelected: number,
    parentGroup?: SubOptionGroup
  ) => {
    const cur = selectedNestedChoices[choice.id] || [];
    const isRemoving = cur.includes(nestId);
    if (!isRemoving && maxSubLimit !== null && totalNestedSelected >= maxSubLimit) {
      return;
    }

    setSelectedNestedChoices((prev) => {
      const prevCur = prev[choice.id] || [];
      if (prevCur.includes(nestId)) {
        return { ...prev, [choice.id]: prevCur.filter((id) => id !== nestId) };
      }
      if (maxSubLimit === 1) {
        return { ...prev, [choice.id]: [nestId] };
      }
      return { ...prev, [choice.id]: [...prevCur, nestId] };
    });

    if (!isRemoving && parentGroup) {
      const requiredSubCount =
        maxSubLimit !== null && choice.nestedChoices
          ? Math.min(maxSubLimit, choice.nestedChoices.length)
          : 1;
      const nextNestedCount = maxSubLimit === 1 ? 1 : totalNestedSelected + 1;
      if (nextNestedCount >= requiredSubCount) {
        const isParentSatisfied =
          !parentGroup.maxSelection ||
          parentGroup.maxSelection <= 1 ||
          getGroupTotalSelected(parentGroup) >= parentGroup.maxSelection;
        if (isParentSatisfied) {
          scheduleCollapseAndAdvance(`sub:${parentGroup.id}`);
        }
      }
    }
  };

  const handleToggleExtra = (extraId: string) => {
    setExtraQuantities((prev) => {
      const cur = prev[extraId] || 0;
      return { ...prev, [extraId]: cur > 0 ? 0 : 1 };
    });
  };

  const handleUpdateExtraQty = (extraId: string, delta: number) => {
    setExtraQuantities((prev) => {
      const cur = prev[extraId] || 0;
      return { ...prev, [extraId]: Math.max(0, cur + delta) };
    });
  };

  const handleAdd = () => {
    if (!product || !selectionValidation.valid) return;

    const subOptionsList: CartSubOptionSelection[] = [];
    visibleSubOptionGroups.forEach((group) => {
      (group.choices || []).forEach((choice) => {
        if (!choice.isIncluded && !isChoiceActive(group, choice)) return;

        const nestedSelected = selectedNestedChoices[choice.id] || [];
        let nestedPriceDelta = 0;
        const nestedNames: string[] = [];

        (choice.nestedChoices || []).forEach((nest) => {
          if (nest.isMultiple) {
            const nq = nestedChoiceQuantities[getNestedKey(choice.id, nest.id)] || 0;
            if (nq > 0) {
              nestedNames.push(nq > 1 ? `${nest.name} x${nq}` : nest.name);
              nestedPriceDelta += nq * (nest.priceDelta || 0);
            }
          } else if (nestedSelected.includes(nest.id)) {
            nestedNames.push(nest.name);
            nestedPriceDelta += nest.priceDelta || 0;
          }
        });

        const effectiveDelta = resolveSubOptionPriceDelta(choice, activeTenantId);
        if (choice.isMultiple) {
          const minIncludedQty = choice.isIncluded ? Math.max(1, choice.freeQuantity || 1) : 0;
          const qty = Math.max(minIncludedQty, subOptionQuantities[choice.id] || 0);
          const includedFree = choice.isIncluded ? Math.max(1, choice.freeQuantity || 0) : choice.freeQuantity || 0;
          const billableQty = Math.max(0, qty - includedFree);
          const baseDelta = billableQty * effectiveDelta;
          const baseChoiceName =
            nestedNames.length > 0 ? `${choice.name} (${nestedNames.join(', ')})` : choice.name;
          let choiceName = choice.name;
          if (qty > 1) choiceName += ` (x${qty})`;
          if (nestedNames.length > 0) choiceName += ` (${nestedNames.join(', ')})`;

          subOptionsList.push({
            groupId: group.id,
            groupName: group.name,
            choiceId: choice.id,
            choiceName,
            baseChoiceName,
            priceDelta: baseDelta + nestedPriceDelta,
            quantity: qty,
            ...(choice.isIncluded ? { isIncluded: true, includedQuantity: includedFree } : {}),
            ...(group.required ? { isRequiredGroup: true } : {}),
          });
        } else {
          const baseDelta = choice.isIncluded ? 0 : effectiveDelta;
          const choiceName =
            nestedNames.length > 0 ? `${choice.name} (${nestedNames.join(', ')})` : choice.name;

          subOptionsList.push({
            groupId: group.id,
            groupName: group.name,
            choiceId: choice.id,
            choiceName,
            baseChoiceName: choiceName,
            priceDelta: baseDelta + nestedPriceDelta,
            ...(choice.isIncluded ? { isIncluded: true, includedQuantity: 1 } : {}),
            ...(group.required ? { isRequiredGroup: true } : {}),
          });
        }
      });
    });

    const extrasList: CartExtra[] = [];
    (product.allowedExtras || []).forEach((extra) => {
      if (extra.enabled === false) return;
      const qty = Math.max(extra.isIncluded ? 1 : 0, extraQuantities[extra.id] || 0);
      if (qty > 0) {
        extrasList.push({
          id: extra.id,
          name: extra.name,
          price: resolveExtraPrice(product, extra, qty, activeTenantId),
          quantity: qty,
          ...(extra.isIncluded ? { isIncluded: true, includedQuantity: 1 } : {}),
        });
      }
    });

    const apparelCfg = product.apparelConfig;
    const selAppSize = apparelCfg?.sizes.find((s) => s.id === apparelSizeId);
    const selAppColor = apparelCfg?.colors.find((c) => c.id === apparelColorId);
    const selAppModel = apparelCfg?.models.find((m) => m.id === apparelModelId);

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
      itemId: `item-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`,
      productId: product.id,
      productName:
        isHalfAndHalf && firstHalfPizza && secondHalfPizza
          ? `${product.name} (${firstHalfPizza.name} / ${secondHalfPizza.name})`
          : product.name,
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
    onClose();
  };

  const summaryChips = useMemo(() => {
    if (!product) return [] as string[];
    const chips: string[] = [];
    if (isApparel && product.apparelConfig) {
      const col = product.apparelConfig.colors.find((c) => c.id === apparelColorId);
      const mod = product.apparelConfig.models.find((m) => m.id === apparelModelId);
      const sz = product.apparelConfig.sizes.find((s) => s.id === apparelSizeId);
      if (col) chips.push(col.name);
      if (mod) chips.push(mod.name);
      if (sz) chips.push(`Talla ${sz.name}`);
      if (apparelGiftWrap) chips.push('Regalo');
      if (apparelCustomPrintText.trim()) chips.push('Personalizado');
    } else {
      if (selectedSize) chips.push(selectedSize.name);
      if (isHalfAndHalf && firstHalfPizza && secondHalfPizza) {
        chips.push(`${firstHalfPizza.name} / ${secondHalfPizza.name}`);
      }
      visibleSubOptionGroups.forEach((group) => {
        (group.choices || []).forEach((choice) => {
          if (!isChoiceActive(group, choice)) return;
          const q = choice.isMultiple ? subOptionQuantities[choice.id] || 0 : 1;
          const nestedSelected = selectedNestedChoices[choice.id] || [];
          const nestedLabels: string[] = [];
          (choice.nestedChoices || []).forEach((nest) => {
            if (nest.isMultiple) {
              const nq = nestedChoiceQuantities[getNestedKey(choice.id, nest.id)] || 0;
              if (nq > 0) nestedLabels.push(nq > 1 ? `${nest.name} x${nq}` : nest.name);
            } else if (nestedSelected.includes(nest.id)) {
              nestedLabels.push(nest.name);
            }
          });
          let label = q > 1 ? `${choice.name} x${q}` : choice.name;
          if (nestedLabels.length > 0) label += ` (${nestedLabels.join(', ')})`;
          chips.push(label);
        });
      });
      enabledExtras.forEach((ext) => {
        const q = extraQuantities[ext.id] || 0;
        if (q > 0) chips.push(q > 1 ? `+${ext.name} x${q}` : `+${ext.name}`);
      });
    }
    return chips;
  }, [
    product,
    isApparel,
    apparelColorId,
    apparelModelId,
    apparelSizeId,
    apparelGiftWrap,
    apparelCustomPrintText,
    selectedSize,
    isHalfAndHalf,
    firstHalfPizza,
    secondHalfPizza,
    visibleSubOptionGroups,
    selectedSubOptions,
    selectedSubOptionsMulti,
    subOptionQuantities,
    enabledExtras,
    extraQuantities,
  ]);

  const liveTicketLines = useMemo(() => {
    if (!product) return [] as Array<{ label: string; detail?: string; amount?: number; included?: boolean }>;
    const lines: Array<{ label: string; detail?: string; amount?: number; included?: boolean }> = [];

    if (isApparel && product.apparelConfig) {
      const col = product.apparelConfig.colors.find((c) => c.id === apparelColorId);
      const sz = product.apparelConfig.sizes.find((s) => s.id === apparelSizeId);
      const mod = product.apparelConfig.models.find((m) => m.id === apparelModelId);
      if (col) lines.push({ label: `Color: ${col.name}`, amount: col.priceDelta || 0 });
      if (sz) lines.push({ label: `Talla: ${sz.name}`, amount: sz.priceDelta || 0 });
      if (mod) lines.push({ label: `Corte: ${mod.name}`, amount: mod.priceDelta || 0 });
      if (apparelGiftWrap) {
        lines.push({ label: 'Empaque de regalo', amount: product.apparelConfig.giftWrapPrice || 0 });
      }
      if (apparelCustomPrintText.trim()) {
        lines.push({
          label: `Personalizado: ${apparelCustomPrintText.trim()}`,
          amount: product.apparelConfig.customPrintPrice || 0,
        });
      }
    } else {
      if (selectedSize) {
        lines.push({
          label: `Tamaño: ${selectedSize.name}`,
          amount: resolveSizePrice(product, selectedSize, activeTenantId),
        });
      }
      if (isHalfAndHalf && firstHalfPizza && secondHalfPizza) {
        lines.push({
          label: 'Mitad y Mitad',
          detail: `${firstHalfPizza.name} / ${secondHalfPizza.name}`,
        });
      }
      visibleSubOptionGroups.forEach((group) => {
        (group.choices || []).forEach((choice) => {
          if (!isChoiceActive(group, choice)) return;
          const q = choice.isMultiple ? subOptionQuantities[choice.id] || 0 : 1;
          if (q <= 0) return;
          const delta = resolveSubOptionPriceDelta(choice, activeTenantId);
          const freeQty = choice.freeQuantity || 0;
          const paidQty = choice.isIncluded ? 0 : Math.max(0, q - freeQty);
          const lineAmt = paidQty * delta;

          const nestedSelected = selectedNestedChoices[choice.id] || [];
          const nestedParts: string[] = [];
          let nestedAmt = 0;
          (choice.nestedChoices || []).forEach((nest) => {
            if (nest.isMultiple) {
              const nq = nestedChoiceQuantities[getNestedKey(choice.id, nest.id)] || 0;
              if (nq > 0) {
                nestedParts.push(nq > 1 ? `${nq}x ${nest.name}` : nest.name);
                nestedAmt += nq * (nest.priceDelta || 0);
              }
            } else if (nestedSelected.includes(nest.id)) {
              nestedParts.push(nest.name);
              nestedAmt += nest.priceDelta || 0;
            }
          });

          lines.push({
            label: q > 1 ? `${q}x ${choice.name}` : choice.name,
            detail: nestedParts.length > 0 ? nestedParts.join(', ') : undefined,
            amount: lineAmt + nestedAmt,
            included: choice.isIncluded || lineAmt + nestedAmt === 0,
          });
        });
      });

      enabledExtras.forEach((ext) => {
        const q = extraQuantities[ext.id] || 0;
        if (q <= 0) return;
        const unitExt = getEffectiveExtraUnitPrice(ext, q);
        const lineAmt = ext.isIncluded ? 0 : unitExt * q;
        lines.push({
          label: q > 1 ? `${q}x ${ext.name}` : ext.name,
          amount: lineAmt,
          included: ext.isIncluded || lineAmt === 0,
        });
      });
    }

    return lines;
  }, [
    product,
    isApparel,
    apparelColorId,
    apparelSizeId,
    apparelModelId,
    apparelGiftWrap,
    apparelCustomPrintText,
    selectedSize,
    activeTenantId,
    isHalfAndHalf,
    firstHalfPizza,
    secondHalfPizza,
    visibleSubOptionGroups,
    selectedSubOptions,
    selectedSubOptionsMulti,
    subOptionQuantities,
    selectedNestedChoices,
    nestedChoiceQuantities,
    enabledExtras,
    extraQuantities,
  ]);

  const productImageSrc =
    (isApparel && selectedApparelColor?.imageUrl) ||
    (!isApparel && selectedSize?.imageUrl) ||
    product?.imageUrl ||
    '';

  const getGroupSelectedSummary = (group: SubOptionGroup): string => {
    const labels: string[] = [];
    (group.choices || []).forEach((choice) => {
      if (!isChoiceActive(group, choice)) return;
      const q = choice.isMultiple ? subOptionQuantities[choice.id] || 0 : 1;
      const nestedSelected = selectedNestedChoices[choice.id] || [];
      const nestedNames: string[] = [];
      (choice.nestedChoices || []).forEach((nest) => {
        if (nest.isMultiple) {
          const nq = nestedChoiceQuantities[getNestedKey(choice.id, nest.id)] || 0;
          if (nq > 0) nestedNames.push(nq > 1 ? `${nest.name} x${nq}` : nest.name);
        } else if (nestedSelected.includes(nest.id)) {
          nestedNames.push(nest.name);
        }
      });
      let lbl = q > 1 ? `${choice.name} x${q}` : choice.name;
      if (nestedNames.length > 0) lbl += ` (${nestedNames.join(', ')})`;
      labels.push(lbl);
    });
    return labels.join(', ');
  };

  const enabledSizes = useMemo(
    () => (product?.sizes || []).filter((s) => s.enabled),
    [product?.sizes]
  );

  if (isCartaSheet) {
    if (!isOpen || !product) return null;

    const extrasSelectedCount = enabledExtras.reduce(
      (sum, ext) => sum + ((extraQuantities[ext.id] || 0) > 0 ? 1 : 0),
      0
    );

    const renderCollapsibleSection = (
      sectionId: string,
      title: string,
      opts: {
        summary?: string;
        badgeText?: string;
        badgeRequired?: boolean;
        children: React.ReactNode;
      }
    ) => {
      const isCollapsed = Boolean(collapsedSections[sectionId]);
      const hasSummary = Boolean(opts.summary && opts.summary.trim().length > 0);

      return (
        <div
          key={sectionId}
          ref={(el) => {
            sectionRefs.current[sectionId] = el;
          }}
          className={`transition-colors duration-200 ${
            isCollapsed
              ? 'rounded-2xl border border-zinc-200/80 dark:border-zinc-800 bg-zinc-50/90 dark:bg-zinc-900/70 px-3.5 py-2.5'
              : 'space-y-3'
          }`}
        >
          <button
            type="button"
            onClick={() => toggleSectionCollapsed(sectionId)}
            aria-expanded={!isCollapsed}
            className="w-full flex items-center justify-between gap-2 text-left active:opacity-80 transition-opacity"
          >
            <div className="min-w-0 flex items-center gap-2 flex-1">
              {isCollapsed && hasSummary && (
                <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0" aria-hidden="true" />
              )}
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2 flex-wrap">
                  <span
                    className={`font-extrabold tracking-tight ${
                      isCollapsed
                        ? 'text-xs text-zinc-500 dark:text-zinc-400'
                        : 'text-[15px] text-zinc-950 dark:text-white'
                    }`}
                  >
                    {title}
                  </span>
                  {!isCollapsed && opts.badgeText && (
                    <span
                      className={`text-[10px] font-bold px-2 py-0.5 rounded-full shrink-0 ${
                        opts.badgeRequired
                          ? 'bg-brand-500/12 text-brand-600 dark:text-brand-400'
                          : 'bg-zinc-100 dark:bg-zinc-800 text-zinc-500 dark:text-zinc-400'
                      }`}
                    >
                      {opts.badgeText}
                    </span>
                  )}
                </div>
                {isCollapsed && hasSummary && (
                  <p className="text-[13px] font-bold text-zinc-900 dark:text-white truncate mt-0.5">
                    {opts.summary}
                  </p>
                )}
              </div>
            </div>

            <div className="flex items-center gap-1 shrink-0 text-zinc-400 dark:text-zinc-500">
              {isCollapsed && (
                <span className="text-[11px] font-bold text-brand-600 dark:text-brand-400">
                  Cambiar
                </span>
              )}
              <ChevronDown
                className={`w-4 h-4 transition-transform duration-200 ${
                  isCollapsed ? 'rotate-0' : 'rotate-180'
                }`}
                aria-hidden="true"
              />
            </div>
          </button>

          <div
            className={`grid transition-[grid-template-rows,opacity] duration-250 ease-out ${
              isCollapsed ? 'grid-rows-[0fr] opacity-0' : 'grid-rows-[1fr] opacity-100'
            }`}
          >
            <div className="overflow-hidden">
              <div className={isCollapsed ? '' : 'pt-0.5'}>{opts.children}</div>
            </div>
          </div>
        </div>
      );
    };

    return (
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        onClick={onClose}
        className="fixed inset-0 z-50 bg-black/50 md:backdrop-blur-xs overflow-hidden overscroll-contain flex items-stretch md:items-center md:justify-center"
      >
        <div
          onClick={(e) => e.stopPropagation()}
          className={`carta-product-view-enter touch-surface relative w-full md:max-w-[520px] h-full md:h-[92dvh] md:shadow-2xl bg-white dark:bg-zinc-950 flex flex-col overflow-hidden text-zinc-950 dark:text-white ${
            cartaStyle === 'editorial'
              ? 'md:rounded-xl md:border md:border-zinc-300 dark:md:border-zinc-700'
              : cartaStyle === 'vivid'
              ? 'md:rounded-[26px]'
              : 'md:rounded-[30px]'
          }`}
        >
          {/* Floating Top Controls (stay pinned while white sheet slides over hero image) */}
          <div
            className={`absolute top-0 left-0 right-0 z-30 pointer-events-none flex items-center justify-between gap-3 pl-[max(1rem,env(safe-area-inset-left,0px))] pr-[max(1rem,env(safe-area-inset-right,0px))] pt-[max(0.85rem,env(safe-area-inset-top))] pb-2.5 transition-colors duration-200 ${
              isScrolledPastHero
                ? cartaStyle === 'vivid'
                  ? 'bg-brand-500 text-brand-foreground shadow-md'
                  : 'bg-white dark:bg-zinc-950 border-b border-zinc-200/80 dark:border-zinc-800 shadow-xs'
                : 'bg-transparent'
            }`}
          >
            <button
              type="button"
              onClick={onClose}
              aria-label="Volver a la carta"
              className={`pointer-events-auto w-10 h-10 bg-white/95 dark:bg-zinc-900/90 text-zinc-900 dark:text-white shadow-md border border-black/5 dark:border-white/10 flex items-center justify-center active:scale-90 transition-transform shrink-0 ${
                cartaStyle === 'editorial' ? 'rounded-lg' : 'rounded-full'
              }`}
            >
              <ChevronLeft className="w-5 h-5 stroke-[2.5]" aria-hidden="true" />
            </button>

            <div
              className={`min-w-0 flex-1 text-center transition-[opacity,transform] duration-200 ${
                isScrolledPastHero ? 'opacity-100 translate-y-0' : 'opacity-0 -translate-y-1'
              }`}
            >
              <p
                className={`text-sm font-extrabold truncate leading-tight ${
                  cartaStyle === 'vivid' && isScrolledPastHero
                    ? 'text-brand-foreground'
                    : 'text-zinc-950 dark:text-white'
                }`}
              >
                {product.name}
              </p>
              <p
                className={`text-[11px] font-black tabular-nums ${
                  cartaStyle === 'vivid' && isScrolledPastHero
                    ? 'text-brand-foreground/90'
                    : 'text-brand-600 dark:text-brand-400'
                }`}
              >
                S/ {unitPrice.toFixed(2)}
              </p>
            </div>

            <button
              type="button"
              onClick={toggleFavorite}
              aria-label={isFavorite ? 'Quitar de favoritos' : 'Agregar a favoritos'}
              aria-pressed={isFavorite}
              className={`pointer-events-auto w-10 h-10 bg-white/95 dark:bg-zinc-900/90 text-zinc-900 dark:text-white shadow-md border border-black/5 dark:border-white/10 flex items-center justify-center active:scale-90 transition-transform shrink-0 ${
                cartaStyle === 'editorial' ? 'rounded-lg' : 'rounded-full'
              }`}
            >
              <Heart
                className={`w-5 h-5 transition-colors ${
                  isFavorite
                    ? 'fill-brand-500 text-brand-500'
                    : 'text-zinc-800 dark:text-zinc-200'
                }`}
                aria-hidden="true"
              />
            </button>
          </div>

          {/* Scrollable Body: Sticky Hero Image Behind + White Rounded Sheet Sliding Over It */}
          <div
            ref={cartaScrollRef}
            onScroll={(e) => {
              const past = e.currentTarget.scrollTop > 190;
              if (past !== isScrolledPastHero) setIsScrolledPastHero(past);
            }}
            className="flex-1 min-h-0 overflow-y-auto overscroll-y-contain relative bg-zinc-950"
          >
            {/* Sticky Full-Bleed Hero Image (z-0, covered by white sheet on scroll; sin blur-2xl pesado para fluidez en gama baja) */}
            <div className="sticky top-0 z-0 w-full h-[36vh] h-[36dvh] sm:h-[42dvh] min-h-[160px] sm:min-h-[210px] max-h-[380px] overflow-hidden bg-zinc-900 select-none">
              {productImageSrc ? (
                <SmartImage
                  src={productImageSrc}
                  alt={product.name}
                  targetWidth={720}
                  sizes="(max-width: 640px) 100vw, 512px"
                  loading="eager"
                  fetchPriority="high"
                  wrapperClassName="relative z-10 w-full h-full overflow-hidden"
                  imgClassName="w-full h-full object-cover object-center"
                />
              ) : (
                <div className="w-full h-full flex items-center justify-center text-zinc-500 text-5xl">
                  🍽️
                </div>
              )}
              <div className="absolute inset-0 z-20 bg-gradient-to-b from-black/35 via-transparent to-black/45 pointer-events-none" />

              {product.badge?.trim() && (
                <span className="absolute bottom-10 left-5 z-20 px-2.5 py-1 rounded-full bg-brand-500 text-brand-foreground text-[10px] font-black uppercase tracking-wide shadow-md">
                  {product.badge.trim()}
                </span>
              )}
            </div>

            {/* White Rounded Sheet (z-10, Material Design 3 spacious surface) */}
            <div
              className={`relative z-10 bg-white dark:bg-[#121318] min-h-[68vh] min-h-[68dvh] pl-[max(1rem,env(safe-area-inset-left,0px))] pr-[max(1rem,env(safe-area-inset-right,0px))] sm:px-5 pt-6 pb-10 space-y-5 sm:space-y-6 overflow-x-clip ${
                cartaStyle === 'editorial'
                  ? 'border-t-2 border-zinc-900 dark:border-zinc-700'
                  : '-mt-7 rounded-t-[30px] shadow-[0_-10px_28px_rgba(0,0,0,0.14)]'
              }`}
            >
              {/* Product Title + Price + Description */}
              <div className="space-y-2">
                <div className="flex items-start justify-between gap-2.5 sm:gap-3">
                  <h2
                    id={titleId}
                    className="min-w-0 flex-1 text-lg min-[360px]:text-[22px] font-black tracking-[-0.02em] text-zinc-950 dark:text-white leading-tight break-words"
                  >
                    {product.name}
                  </h2>
                  <div className="text-right shrink-0">
                    <span
                      className={`text-lg min-[360px]:text-[21px] font-black tracking-tight tabular-nums block leading-tight ${
                        cartaStyle === 'vivid'
                          ? 'px-2.5 py-1 rounded-xl bg-brand-500 text-brand-foreground shadow-xs'
                          : 'text-zinc-950 dark:text-white'
                      }`}
                    >
                      S/ {unitPrice.toFixed(2)}
                    </span>
                    {product.compareAtPrice && product.compareAtPrice > unitPrice && (
                      <span className="text-xs font-semibold text-zinc-400 line-through tabular-nums">
                        S/ {product.compareAtPrice.toFixed(2)}
                      </span>
                    )}
                  </div>
                </div>

                {product.description?.trim() && (
                  <p className="text-[13.5px] text-zinc-500 dark:text-zinc-400 leading-relaxed">
                    {product.description.trim()}
                  </p>
                )}
              </div>

              {/* 0. Half & Half Flavor Selector */}
              {isHalfAndHalf &&
                availableFlavorPizzas.length > 0 &&
                renderCollapsibleSection('half_and_half', 'Combina tus 2 Mitades', {
                  summary:
                    firstHalfPizza && secondHalfPizza
                      ? `${firstHalfPizza.name} / ${secondHalfPizza.name}`
                      : undefined,
                  badgeText: 'Obligatorio',
                  badgeRequired: true,
                  children: (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      <div>
                        <label className="text-[11px] font-semibold text-zinc-500 dark:text-zinc-400 block mb-1">
                          1ra Mitad
                        </label>
                        <select
                          value={firstHalfId}
                          onChange={(e) => setFirstHalfId(e.target.value)}
                          className="w-full min-h-[52px] px-4 py-3 rounded-2xl bg-zinc-50/90 dark:bg-zinc-900 border-[1.5px] border-zinc-200/90 dark:border-zinc-800 text-sm font-semibold text-zinc-900 dark:text-white focus:outline-none focus:border-brand-500 transition-colors"
                        >
                          {availableFlavorPizzas.map((p) => (
                            <option key={p.id} value={p.id}>
                              {p.name} (S/ {resolveFlavorSizePrice(p, selectedSize).toFixed(2)})
                            </option>
                          ))}
                        </select>
                      </div>
                      <div>
                        <label className="text-[11px] font-semibold text-zinc-500 dark:text-zinc-400 block mb-1">
                          2da Mitad
                        </label>
                        <select
                          value={secondHalfId}
                          onChange={(e) => {
                            setSecondHalfId(e.target.value);
                            scheduleCollapseAndAdvance('half_and_half');
                          }}
                          className="w-full min-h-[52px] px-4 py-3 rounded-2xl bg-zinc-50/90 dark:bg-zinc-900 border-[1.5px] border-zinc-200/90 dark:border-zinc-800 text-sm font-semibold text-zinc-900 dark:text-white focus:outline-none focus:border-brand-500 transition-colors"
                        >
                          {availableFlavorPizzas.map((p) => (
                            <option key={p.id} value={p.id}>
                              {p.name} (S/ {resolveFlavorSizePrice(p, selectedSize).toFixed(2)})
                            </option>
                          ))}
                        </select>
                      </div>
                    </div>
                  ),
                })}

              {/* 0.5 Apparel Selectors */}
              {isApparel && product.apparelConfig && (
                <div className="space-y-4">
                  {product.apparelConfig.colors.filter((c) => c.enabled).length > 0 &&
                    renderCollapsibleSection('apparel_color', 'Color', {
                      summary: selectedApparelColor?.name,
                      badgeText: 'Obligatorio',
                      badgeRequired: true,
                      children: (
                        <div className="flex flex-wrap gap-2">
                          {product.apparelConfig.colors
                            .filter((c) => c.enabled)
                            .map((col) => {
                              const isSel = apparelColorId === col.id;
                              return (
                                <button
                                  key={col.id}
                                  type="button"
                                  onClick={() => {
                                    setApparelColorId(col.id);
                                    scheduleCollapseAndAdvance('apparel_color');
                                  }}
                                  className={`min-h-[42px] px-3.5 py-2 rounded-full text-xs font-bold flex items-center gap-2 transition-all active:scale-95 ${
                                    isSel
                                      ? 'bg-brand-500 text-brand-foreground shadow-sm'
                                      : 'bg-zinc-100 dark:bg-zinc-900 text-zinc-800 dark:text-zinc-200 hover:bg-zinc-200/80 dark:hover:bg-zinc-800'
                                  }`}
                                >
                                  <span
                                    className="w-4 h-4 rounded-full border border-black/15 dark:border-white/20 shrink-0"
                                    style={{ backgroundColor: col.hex }}
                                  />
                                  <span>{col.name}</span>
                                  {col.priceDelta ? (
                                    <span className="text-[11px] font-bold opacity-90 tabular-nums">
                                      +S/ {col.priceDelta.toFixed(2)}
                                    </span>
                                  ) : null}
                                </button>
                              );
                            })}
                        </div>
                      ),
                    })}

                  {product.apparelConfig.sizes.filter((s) => s.enabled).length > 0 &&
                    renderCollapsibleSection('apparel_size', 'Talla', {
                      summary: product.apparelConfig.sizes.find((s) => s.id === apparelSizeId)?.name,
                      badgeText: 'Obligatorio',
                      badgeRequired: true,
                      children: (
                        <div className="flex flex-wrap gap-2">
                          {product.apparelConfig.sizes
                            .filter((s) => s.enabled)
                            .map((sz) => {
                              const isSel = apparelSizeId === sz.id;
                              return (
                                <button
                                  key={sz.id}
                                  type="button"
                                  onClick={() => {
                                    setApparelSizeId(sz.id);
                                    scheduleCollapseAndAdvance('apparel_size');
                                  }}
                                  className={`min-h-[42px] min-w-[54px] px-4 py-2 rounded-full text-xs font-extrabold transition-all active:scale-95 ${
                                    isSel
                                      ? 'bg-brand-500 text-brand-foreground shadow-sm'
                                      : 'bg-zinc-100 dark:bg-zinc-900 text-zinc-800 dark:text-zinc-200 hover:bg-zinc-200/80 dark:hover:bg-zinc-800'
                                  }`}
                                >
                                  {sz.name}
                                </button>
                              );
                            })}
                        </div>
                      ),
                    })}

                  {product.apparelConfig.models.filter((m) => m.enabled).length > 0 &&
                    renderCollapsibleSection('apparel_model', 'Modelo / Corte', {
                      summary: product.apparelConfig.models.find((m) => m.id === apparelModelId)?.name,
                      badgeText: 'Obligatorio',
                      badgeRequired: true,
                      children: (
                        <div className="flex flex-wrap gap-2">
                          {product.apparelConfig.models
                            .filter((m) => m.enabled)
                            .map((mod) => {
                              const isSel = apparelModelId === mod.id;
                              return (
                                <button
                                  key={mod.id}
                                  type="button"
                                  onClick={() => {
                                    setApparelModelId(mod.id);
                                    scheduleCollapseAndAdvance('apparel_model');
                                  }}
                                  className={`min-h-[42px] px-4 py-2 rounded-full text-xs font-extrabold transition-all active:scale-95 ${
                                    isSel
                                      ? 'bg-brand-500 text-brand-foreground shadow-sm'
                                      : 'bg-zinc-100 dark:bg-zinc-900 text-zinc-800 dark:text-zinc-200 hover:bg-zinc-200/80 dark:hover:bg-zinc-800'
                                  }`}
                                >
                                  {mod.name}
                                </button>
                              );
                            })}
                        </div>
                      ),
                    })}
                </div>
              )}

              {/* 1. Size Selection (Reference-style pills; auto-collapses when chosen) */}
              {!isApparel &&
                product.hasSizes &&
                enabledSizes.length > 0 &&
                renderCollapsibleSection('size', 'Tamaño', {
                  summary: selectedSize
                    ? `${selectedSize.name} · S/ ${resolveSizePrice(product, selectedSize, activeTenantId).toFixed(2)}`
                    : undefined,
                  badgeText: 'Obligatorio',
                  badgeRequired: true,
                  children: (
                    <div className="flex flex-wrap gap-2.5">
                      {enabledSizes.map((size) => {
                        const isSelected = selectedSize?.id === size.id;
                        const sizePrice = resolveSizePrice(product, size, activeTenantId);
                        return (
                          <button
                            key={size.id}
                            type="button"
                            onClick={() => {
                              setSelectedSize(size);
                              scheduleCollapseAndAdvance('size');
                            }}
                            className={`flex-1 min-w-[100px] min-h-[54px] px-4 py-2.5 rounded-2xl border-[1.5px] text-center transition-colors carta-m3-press flex flex-col items-center justify-center ${
                              isSelected
                                ? 'border-brand-500 bg-brand-500 text-brand-foreground shadow-[0_6px_16px_-6px_rgba(0,0,0,0.3)]'
                                : 'border-zinc-200/90 dark:border-zinc-800 bg-[#F4F5F8] dark:bg-zinc-900 text-zinc-800 dark:text-zinc-200 hover:border-brand-500/40'
                            }`}
                          >
                            <span className="font-extrabold text-[13px] leading-tight">{size.name}</span>
                            <span
                              className={`text-[11px] font-bold tabular-nums mt-0.5 ${
                                isSelected ? 'text-brand-foreground/90' : 'text-zinc-500 dark:text-zinc-400'
                              }`}
                            >
                              {size.slices > 0 ? `${size.slices}c · ` : ''}S/ {sizePrice.toFixed(2)}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  ),
                })}

              {/* 2. Sub-options (all start OPEN; auto-close when chosen to advance to the next option) */}
              {visibleSubOptionGroups.map((group) => {
                if (!group.choices || group.choices.length === 0) return null;
                const isGroupMulti = Boolean(group.maxSelection && group.maxSelection > 1);
                const groupTotalSelected = getGroupTotalSelected(group);
                const isGroupAtMax = Boolean(
                  group.maxSelection && group.maxSelection > 0 && groupTotalSelected >= group.maxSelection
                );
                const groupSummary = getGroupSelectedSummary(group);

                return renderCollapsibleSection(`sub:${group.id}`, group.name, {
                  summary: groupSummary || undefined,
                  badgeText: isGroupMulti
                    ? `Obligatorio · ${groupTotalSelected}/${group.maxSelection}`
                    : group.required
                    ? 'Obligatorio'
                    : 'Opcional',
                  badgeRequired: group.required || isGroupMulti,
                  children: (
                    <div className="space-y-2">
                      {(group.choices || []).filter((c) => !c.hidden).map((choice) => {
                        const isMultiple = !!choice.isMultiple;
                        const qty = isMultiple ? subOptionQuantities[choice.id] || 0 : 0;
                        const isSelected = isMultiple ? qty > 0 : isSingleChoiceSelected(group, choice.id);
                        const maxPerChoice =
                          choice.maxQuantity && choice.maxQuantity > 0 ? choice.maxQuantity : 99;
                        const isChoiceAtMax = isMultiple ? qty >= maxPerChoice || isGroupAtMax : isGroupAtMax;
                        const freeQty = choice.freeQuantity || 0;

                        const hasNested = Boolean(choice.nestedChoices && choice.nestedChoices.length > 0);
                        const curNestedIds = selectedNestedChoices[choice.id] || [];
                        const maxSubLimit =
                          choice.subExtrasLimit && choice.subExtrasLimit > 0 ? choice.subExtrasLimit : null;
                        const hasMultiNested = (choice.nestedChoices || []).some((n) => n.isMultiple);
                        const requiredSubCount =
                          maxSubLimit !== null && hasNested
                            ? hasMultiNested
                              ? maxSubLimit
                              : Math.min(maxSubLimit, choice.nestedChoices!.length)
                            : null;
                        const totalNestedSelected = (choice.nestedChoices || []).reduce((sum, n) => {
                          if (n.isMultiple)
                            return sum + (nestedChoiceQuantities[getNestedKey(choice.id, n.id)] || 0);
                          return sum + (curNestedIds.includes(n.id) ? 1 : 0);
                        }, 0);
                        const isSubLimitReached = maxSubLimit !== null && totalNestedSelected >= maxSubLimit;
                        const effectiveDelta = resolveSubOptionPriceDelta(choice, activeTenantId);

                        return (
                          <div key={choice.id} className="space-y-2">
                            <div
                              onClick={() => {
                                if (isMultiple) {
                                  if (qty === 0 && !isChoiceAtMax) {
                                    handleUpdateChoiceQty(group, choice, 1);
                                  }
                                } else {
                                  if (!isSelected && isGroupMulti && isGroupAtMax) return;
                                  handleSelectSingleChoice(group, choice.id);
                                }
                              }}
                              className={`min-h-[56px] w-full flex items-center justify-between px-4 py-3.5 rounded-[20px] border-[1.5px] text-xs sm:text-sm transition-colors cursor-pointer carta-m3-press ${
                                isSelected
                                  ? 'border-brand-500 bg-brand-500/8 text-zinc-950 dark:text-white font-semibold shadow-xs'
                                  : !isSelected && isGroupMulti && isGroupAtMax
                                  ? 'border-zinc-200/70 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900/50 text-zinc-400 opacity-50 cursor-not-allowed'
                                  : 'border-zinc-200/85 dark:border-zinc-800 bg-[#F7F8FB] dark:bg-zinc-900/80 text-zinc-900 dark:text-zinc-100 hover:border-brand-500/40'
                              }`}
                            >
                              <div className="flex items-center gap-2.5 min-w-0 flex-1">
                                {!isMultiple && (
                                  <div
                                    className={`w-5 h-5 ${
                                      isGroupMulti ? 'rounded-md' : 'rounded-full'
                                    } border flex items-center justify-center shrink-0 transition-colors ${
                                      isSelected
                                        ? 'border-brand-500 bg-brand-500 text-brand-foreground'
                                        : 'border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-950'
                                    }`}
                                  >
                                    {isSelected &&
                                      (isGroupMulti ? (
                                        <Check className="w-3.5 h-3.5 stroke-[3]" aria-hidden="true" />
                                      ) : (
                                        <div className="w-2 h-2 rounded-full bg-brand-foreground" />
                                      ))}
                                  </div>
                                )}

                                {choice.imageUrl && (
                                  <SmartImage
                                    src={choice.imageUrl}
                                    alt={choice.name}
                                    width={40}
                                    height={40}
                                    targetWidth={120}
                                    sizes="40px"
                                    loading="lazy"
                                    wrapperClassName="relative w-10 h-10 rounded-xl overflow-hidden bg-white dark:bg-zinc-950 shrink-0 border border-zinc-200/70 dark:border-zinc-800"
                                    imgClassName="w-full h-full object-contain"
                                    skeletonClassName="rounded-xl"
                                  />
                                )}

                                <div className="min-w-0 flex-1">
                                  <div className="flex items-center gap-1.5 flex-wrap">
                                    <span className="font-bold text-[13px] leading-snug line-clamp-2">{choice.name}</span>
                                    {choice.isIncluded && (
                                      <span className="px-1.5 py-0.5 rounded-full bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 text-[9px] font-bold uppercase">
                                        Incluido
                                      </span>
                                    )}
                                    {choice.isRecommended && (
                                      <span className="px-1.5 py-0.5 rounded-full bg-brand-500/15 text-brand-600 dark:text-brand-400 text-[9px] font-bold uppercase">
                                        Recomendado
                                      </span>
                                    )}
                                    {freeQty > 0 && (
                                      <span className="px-1.5 py-0.5 rounded-full bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 text-[9px] font-bold">
                                        {freeQty} Gratis
                                      </span>
                                    )}
                                  </div>
                                  {isMultiple && !choice.hidePrice && (
                                    <span
                                      className={`block text-[11px] font-bold tabular-nums mt-0.5 ${
                                        choice.isIncluded
                                          ? 'text-emerald-600 dark:text-emerald-400'
                                          : 'text-zinc-500 dark:text-zinc-400'
                                      }`}
                                    >
                                      {choice.isIncluded
                                        ? 'Incluido'
                                        : effectiveDelta > 0
                                        ? `+S/ ${effectiveDelta.toFixed(2)}`
                                        : 'Incluido'}
                                    </span>
                                  )}
                                  {choice.description && (
                                    <p className="text-[11px] text-zinc-500 dark:text-zinc-400 truncate">
                                      {choice.description}
                                    </p>
                                  )}
                                </div>
                              </div>

                              <div className="flex items-center gap-2 shrink-0 ml-2">
                                {!isMultiple && !choice.hidePrice && (
                                  <span
                                    className={`text-xs font-bold tabular-nums ${
                                      choice.isIncluded
                                        ? 'text-emerald-600 dark:text-emerald-400'
                                        : 'text-zinc-500 dark:text-zinc-400'
                                    }`}
                                  >
                                    {choice.isIncluded
                                      ? 'Incluido'
                                      : effectiveDelta > 0
                                      ? `+S/ ${effectiveDelta.toFixed(2)}`
                                      : 'Incluido'}
                                  </span>
                                )}

                                {isMultiple && (
                                  <div
                                    className="inline-flex items-center h-10 p-1 gap-1 rounded-full border border-zinc-200/80 dark:border-zinc-700/80 bg-[#EEF0F5] dark:bg-zinc-800/90 shrink-0"
                                    onClick={(e) => e.stopPropagation()}
                                  >
                                    <button
                                      type="button"
                                      disabled={qty <= 0}
                                      onClick={() => handleUpdateChoiceQty(group, choice, -1)}
                                      aria-label={`Disminuir ${choice.name}`}
                                      className="!min-h-0 !min-w-0 w-8 h-8 rounded-full bg-white dark:bg-zinc-900 text-zinc-700 dark:text-zinc-200 shadow-2xs flex items-center justify-center disabled:opacity-35 carta-m3-press"
                                    >
                                      <Minus className="w-3.5 h-3.5 stroke-[2.2]" aria-hidden="true" />
                                    </button>
                                    <span className="min-w-[26px] text-center font-black text-sm text-zinc-900 dark:text-white tabular-nums select-none">
                                      {qty}
                                    </span>
                                    <button
                                      type="button"
                                      disabled={isChoiceAtMax}
                                      onClick={() => handleUpdateChoiceQty(group, choice, 1)}
                                      aria-label={`Aumentar ${choice.name}`}
                                      className="!min-h-0 !min-w-0 w-8 h-8 rounded-full bg-brand-500 text-brand-foreground shadow-xs flex items-center justify-center disabled:opacity-35 carta-m3-press"
                                    >
                                      <Plus className="w-3.5 h-3.5 stroke-[2.4]" aria-hidden="true" />
                                    </button>
                                  </div>
                                )}
                              </div>
                            </div>

                            {/* Nested Sub-extras Drawer */}
                            {isSelected && hasNested && (
                              <div className="ml-3 p-3 rounded-2xl border border-dashed border-brand-500/40 bg-brand-500/[0.04] space-y-2">
                                <div className="flex items-center justify-between gap-2">
                                  <span className="text-[11px] font-bold uppercase tracking-wider text-brand-600 dark:text-brand-400">
                                    Sub-opciones de {choice.name}
                                  </span>
                                  {requiredSubCount !== null && (
                                    <span
                                      className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider ${
                                        totalNestedSelected === requiredSubCount
                                          ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400'
                                          : 'bg-brand-500/15 text-brand-600 dark:text-brand-400'
                                      }`}
                                    >
                                      Elige {requiredSubCount} ({totalNestedSelected}/{requiredSubCount})
                                    </span>
                                  )}
                                </div>

                                <div className="grid grid-cols-1 min-[380px]:grid-cols-2 gap-2">
                                  {choice.nestedChoices!.map((nest) => {
                                    const isNestMultiple = !!nest.isMultiple;
                                    const nestQty = isNestMultiple
                                      ? nestedChoiceQuantities[getNestedKey(choice.id, nest.id)] || 0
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
                                              handleUpdateNestedQty(choice, nest, 1, group);
                                            }
                                          }}
                                          className={`min-h-[42px] p-2 rounded-xl border text-left flex items-center justify-between gap-1.5 text-xs transition-colors cursor-pointer ${
                                            isNestSelected
                                              ? 'border-brand-500 bg-white dark:bg-zinc-900 font-bold shadow-2xs'
                                              : isNestDisabled
                                              ? 'border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900/50 text-zinc-400 opacity-45 cursor-not-allowed'
                                              : 'border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 hover:border-brand-500/40'
                                          }`}
                                        >
                                          <div className="min-w-0 flex-1">
                                            <span className="block truncate">{nest.name}</span>
                                            {nest.priceDelta > 0 && !nest.hidePrice && (
                                              <span className="font-bold text-brand-600 dark:text-brand-400 text-[10px] tabular-nums">
                                                +S/ {nest.priceDelta.toFixed(2)}
                                              </span>
                                            )}
                                          </div>
                                          <div
                                            className="inline-flex items-center h-9 p-0.5 gap-1 rounded-full border border-zinc-200/80 dark:border-zinc-700 bg-[#EEF0F5] dark:bg-zinc-800 shrink-0"
                                            onClick={(e) => e.stopPropagation()}
                                          >
                                            <button
                                              type="button"
                                              disabled={nestQty <= 0}
                                              onClick={() => handleUpdateNestedQty(choice, nest, -1, group)}
                                              aria-label={`Disminuir ${nest.name}`}
                                              className="!min-h-0 !min-w-0 w-7 h-7 rounded-full bg-white dark:bg-zinc-900 text-zinc-700 dark:text-zinc-200 shadow-2xs flex items-center justify-center disabled:opacity-35 carta-m3-press"
                                            >
                                              <Minus className="w-3 h-3 stroke-[2.2]" aria-hidden="true" />
                                            </button>
                                            <span className="min-w-[22px] text-center font-black text-xs text-zinc-900 dark:text-white tabular-nums select-none">
                                              {nestQty}
                                            </span>
                                            <button
                                              type="button"
                                              disabled={isNestAtMax}
                                              onClick={() => handleUpdateNestedQty(choice, nest, 1, group)}
                                              aria-label={`Aumentar ${nest.name}`}
                                              className="!min-h-0 !min-w-0 w-7 h-7 rounded-full bg-brand-500 text-brand-foreground shadow-xs flex items-center justify-center disabled:opacity-35 carta-m3-press"
                                            >
                                              <Plus className="w-3 h-3 stroke-[2.4]" aria-hidden="true" />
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
                                        onClick={() =>
                                          handleToggleNestedChoice(
                                            choice,
                                            nest.id,
                                            maxSubLimit,
                                            totalNestedSelected,
                                            group
                                          )
                                        }
                                        className={`min-h-[42px] p-2.5 rounded-xl border text-left flex items-center justify-between gap-2 text-xs transition-colors active:scale-[0.98] ${
                                          isNestSelected
                                            ? 'border-brand-500 bg-brand-500/10 font-bold'
                                            : isNestDisabled
                                            ? 'border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900/50 text-zinc-400 opacity-45 cursor-not-allowed'
                                            : 'border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 hover:border-brand-500/40'
                                        }`}
                                      >
                                        <span className="truncate">{nest.name}</span>
                                        {nest.priceDelta > 0 && !nest.hidePrice && (
                                          <span className="font-bold text-brand-600 dark:text-brand-400 shrink-0 tabular-nums text-[11px]">
                                            +S/ {nest.priceDelta.toFixed(2)}
                                          </span>
                                        )}
                                      </button>
                                    );
                                  })}
                                </div>
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  ),
                });
              })}

              {/* 3. Extras & Adicionales (Reference-style Add-Ons cards, open by default) */}
              {enabledExtras.length > 0 &&
                renderCollapsibleSection('extras', 'Adicionales', {
                  summary:
                    extrasSelectedCount > 0
                      ? `${extrasSelectedCount} seleccionado${extrasSelectedCount > 1 ? 's' : ''}`
                      : 'Ninguno',
                  badgeText: 'Opcional',
                  badgeRequired: false,
                  children: (
                    <div className="grid grid-cols-1 min-[390px]:grid-cols-2 gap-2.5">
                      {enabledExtras.map((extra) => {
                        const qty = extraQuantities[extra.id] || 0;
                        const isChecked = qty > 0;
                        const effectivePrice = getEffectiveExtraUnitPrice(extra, Math.max(1, qty));

                        return (
                          <div
                            key={extra.id}
                            onClick={() => {
                              if (!extra.conditionalRule || qty === 0) {
                                handleToggleExtra(extra.id);
                              }
                            }}
                            className={`flex items-center justify-between gap-2.5 p-3.5 rounded-[22px] border-[1.5px] transition-colors cursor-pointer carta-m3-press ${
                              isChecked
                                ? 'border-brand-500 bg-brand-500/[0.07] shadow-xs'
                                : 'border-zinc-200/85 dark:border-zinc-800 bg-[#F7F8FB] dark:bg-zinc-900/90 hover:border-brand-500/40'
                            }`}
                          >
                            <div className="flex items-center gap-2.5 min-w-0 flex-1">
                              {extra.imageUrl && (
                                <SmartImage
                                  src={extra.imageUrl}
                                  alt={extra.name}
                                  width={48}
                                  height={48}
                                  targetWidth={120}
                                  sizes="48px"
                                  loading="lazy"
                                  wrapperClassName="relative w-12 h-12 rounded-2xl overflow-hidden bg-white dark:bg-zinc-800 shrink-0 border border-zinc-200/60 dark:border-zinc-700"
                                  imgClassName="w-full h-full object-contain"
                                  skeletonClassName="rounded-2xl"
                                />
                              )}
                              <div className="min-w-0 flex-1">
                                <span className="block text-[13px] font-extrabold text-zinc-950 dark:text-white truncate leading-tight">
                                  {extra.name}
                                </span>
                                <span className="block text-xs font-bold text-zinc-500 dark:text-zinc-400 tabular-nums mt-0.5">
                                  {extra.isIncluded ? 'Incluido' : `+ S/ ${effectivePrice.toFixed(2)}`}
                                </span>
                              </div>
                            </div>

                            {extra.conditionalRule && isChecked ? (
                              <div
                                className="inline-flex items-center h-9 p-0.5 gap-1 rounded-full border border-zinc-200/80 dark:border-zinc-700 bg-white dark:bg-zinc-950 shrink-0"
                                onClick={(e) => e.stopPropagation()}
                              >
                                <button
                                  type="button"
                                  onClick={() => handleUpdateExtraQty(extra.id, -1)}
                                  aria-label={`Disminuir ${extra.name}`}
                                  className="!min-h-0 !min-w-0 w-7 h-7 rounded-full bg-zinc-100 dark:bg-zinc-800 text-zinc-700 dark:text-zinc-200 flex items-center justify-center carta-m3-press"
                                >
                                  <Minus className="w-3 h-3 stroke-[2.2]" aria-hidden="true" />
                                </button>
                                <span className="min-w-[22px] text-center font-black text-xs text-zinc-900 dark:text-white tabular-nums select-none">
                                  {qty}
                                </span>
                                <button
                                  type="button"
                                  onClick={() => handleUpdateExtraQty(extra.id, 1)}
                                  aria-label={`Aumentar ${extra.name}`}
                                  className="!min-h-0 !min-w-0 w-7 h-7 rounded-full bg-brand-500 text-brand-foreground flex items-center justify-center carta-m3-press"
                                >
                                  <Plus className="w-3 h-3 stroke-[2.4]" aria-hidden="true" />
                                </button>
                              </div>
                            ) : (
                              <span
                                className={`w-9 h-9 rounded-full flex items-center justify-center shrink-0 transition-colors shadow-xs ${
                                  isChecked
                                    ? 'bg-emerald-500 text-white'
                                    : 'bg-brand-500 text-brand-foreground'
                                }`}
                              >
                                {isChecked ? (
                                  <Check className="w-4 h-4 stroke-[3]" aria-hidden="true" />
                                ) : (
                                  <Plus className="w-4 h-4 stroke-[2.6]" aria-hidden="true" />
                                )}
                              </span>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  ),
                })}

              {/* Notes (Material Design 3 spacious textarea) */}
              <div className="space-y-2 pt-1">
                <label
                  htmlFor={notesId}
                  className="text-xs font-bold text-zinc-700 dark:text-zinc-300 block pl-1"
                >
                  {isApparel ? 'Nota adicional / Observación' : 'Instrucciones para cocina (opcional)'}
                </label>
                <textarea
                  id={notesId}
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder={
                    isApparel
                      ? 'Ej: Entregar en bolsa separada, nota de regalo...'
                      : 'Ej: Sin orégano, bien crocante, salsa aparte...'
                  }
                  rows={3}
                  className="w-full px-4 py-3.5 text-sm bg-zinc-50/90 dark:bg-zinc-900 border-[1.5px] border-zinc-200/90 dark:border-zinc-800 rounded-2xl text-zinc-900 dark:text-white placeholder:text-zinc-400 focus:outline-none focus:border-brand-500 focus:bg-white dark:focus:bg-zinc-900 resize-none transition-colors"
                />
              </div>
            </div>
          </div>

          {/* Validation hint if incomplete */}
          {!selectionValidation.valid && selectionValidation.reason && (
            <div className="px-4 py-2 bg-rose-500/10 border-t border-rose-500/20 text-rose-600 dark:text-rose-400 text-xs font-bold flex items-center gap-2 shrink-0">
              <AlertCircle className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span>{selectionValidation.reason}</span>
            </div>
          )}

          {/* Footer Actions M3: Pill Stepper ergonómico + CTA Filled Pill */}
          <div className="pl-[max(1rem,env(safe-area-inset-left,0px))] pr-[max(1rem,env(safe-area-inset-right,0px))] sm:px-5 pt-3.5 pb-[calc(1.45rem+env(safe-area-inset-bottom,0px))] border-t border-zinc-200/80 dark:border-zinc-800 bg-[#F9FAFC] dark:bg-[#121318] flex items-center justify-between gap-3 shrink-0">
            <div
              className={`flex items-center h-12 p-1 gap-1 bg-[#ECEFF4] dark:bg-zinc-800/90 border border-zinc-200/80 dark:border-zinc-700/80 shrink-0 ${
                cartaStyle === 'editorial'
                  ? 'rounded-lg'
                  : cartaStyle === 'vivid'
                  ? 'rounded-2xl'
                  : 'rounded-full'
              }`}
            >
              <button
                type="button"
                aria-label="Disminuir cantidad"
                onClick={() => setQuantity((q) => Math.max(1, q - 1))}
                disabled={quantity <= 1}
                className={`!min-h-0 !min-w-0 h-10 w-10 bg-white dark:bg-zinc-900 shadow-2xs flex items-center justify-center text-zinc-700 dark:text-zinc-200 disabled:opacity-35 carta-m3-press ${
                  cartaStyle === 'editorial' ? 'rounded-md' : 'rounded-full'
                }`}
              >
                <Minus className="w-4 h-4 stroke-[2.2]" aria-hidden="true" />
              </button>
              <span className="min-w-[28px] text-center font-black text-base text-zinc-950 dark:text-white tabular-nums select-none">
                {quantity}
              </span>
              <button
                type="button"
                aria-label="Aumentar cantidad"
                onClick={() => setQuantity((q) => q + 1)}
                className={`!min-h-0 !min-w-0 h-10 w-10 bg-white dark:bg-zinc-900 shadow-2xs flex items-center justify-center text-zinc-900 dark:text-white carta-m3-press ${
                  cartaStyle === 'editorial' ? 'rounded-md' : 'rounded-full'
                }`}
              >
                <Plus className="w-4 h-4 stroke-[2.4]" aria-hidden="true" />
              </button>
            </div>

            <button
              type="button"
              onClick={handleAdd}
              disabled={!selectionValidation.valid}
              className={`saas-btn-primary flex-1 min-w-0 min-h-[52px] whitespace-nowrap shrink-0 px-4 sm:px-5 py-3 font-black text-xs min-[360px]:text-sm sm:text-[15px] disabled:opacity-45 disabled:cursor-not-allowed carta-m3-press shadow-[0_10px_24px_-6px_rgba(0,0,0,0.34)] flex items-center justify-between gap-2 sm:gap-3 ${
                cartaStyle === 'editorial'
                  ? '!rounded-lg !bg-zinc-950 dark:!bg-white !text-white dark:!text-zinc-950'
                  : cartaStyle === 'vivid'
                  ? '!rounded-2xl'
                  : '!rounded-full'
              }`}
            >
              <span className="truncate min-[360px]:hidden">
                {mode === 'pos' ? 'Comanda' : 'Agregar'}
              </span>
              <span className="truncate hidden min-[360px]:inline">
                {mode === 'pos' ? 'Agregar a Comanda' : 'Agregar a la Orden'}
              </span>
              <span className="font-black tracking-tight tabular-nums shrink-0">
                S/ {totalPrice.toFixed(2)}
              </span>
            </button>
          </div>
        </div>
      </div>
    );
  }

  const isPosMode = mode === 'pos';

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby={titleId}
      onClose={onClose}
      onClick={handleBackdropClick}
      className={`modal-pos-customizer p-0 bg-transparent border-0 ${
        isPosMode ? 'pos-m3-dialog pos-m3-bottom-sheet' : ''
      }`}
    >
      {isOpen && product && (
        <div
          className={`touch-surface w-full max-h-[92dvh] md:max-h-[86dvh] flex flex-col overflow-hidden ${
            isPosMode
              ? 'pos-m3-scope m3-dialog-surface'
              : 'bg-erp-card border border-erp-border rounded-3xl shadow-2xl text-erp-text'
          }`}
        >
          {isPosMode && (
            <div className="w-10 h-1 rounded-full bg-[var(--m3-outline-variant)] mx-auto mt-2.5 md:hidden shrink-0" />
          )}
          {/* COMPACT MOBILE HEADER (< md) */}
          <div
            className={`md:hidden flex items-center gap-3 px-4 py-3 border-b shrink-0 ${
              isPosMode
                ? 'border-[var(--m3-outline-variant)] m3-surface-lowest'
                : 'border-erp-border bg-erp-card'
            }`}
          >
            <div
              className={`w-16 h-16 rounded-2xl overflow-hidden shrink-0 flex items-center justify-center ${
                isPosMode
                  ? 'm3-surface-low border border-[var(--m3-outline-variant)]'
                  : 'bg-erp-subcard border border-erp-border'
              }`}
            >
              <SmartImage
                src={productImageSrc}
                alt={product.name}
                width={64}
                height={64}
                targetWidth={160}
                loading="eager"
                fetchPriority="high"
                wrapperClassName="relative w-full h-full overflow-hidden"
                imgClassName="w-full h-full object-contain"
                skeletonClassName="rounded-2xl"
              />
            </div>
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-1.5 flex-wrap">
                {product.badge && (
                  <span className="px-2.5 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wide bg-brand-500 text-brand-foreground">
                    {product.badge}
                  </span>
                )}
                <span className="text-xs font-extrabold text-brand-600 dark:text-brand-400 font-mono tabular-nums">
                  S/ {unitPrice.toFixed(2)} c/u
                </span>
              </div>
              <h2
                id={titleId}
                className={`text-base font-extrabold leading-tight line-clamp-2 mt-0.5 ${
                  isPosMode ? 'text-[var(--m3-on-surface)]' : 'text-erp-text'
                }`}
              >
                {product.name}
              </h2>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Cerrar personalizador de producto"
              className={`h-11 w-11 flex items-center justify-center shrink-0 active:scale-95 transition-all ${
                isPosMode
                  ? 'rounded-full m3-surface-high text-[var(--m3-on-surface-variant)] hover:text-[var(--m3-on-surface)]'
                  : 'rounded-2xl bg-erp-subcard border border-erp-border text-erp-muted hover:text-erp-text'
              }`}
            >
              <X className="w-5 h-5" aria-hidden="true" />
            </button>
          </div>

          {/* MAIN SPLIT BODY (Left Product Summary on Desktop + Right Scrollable Options) */}
          <div className="flex-1 min-h-0 flex flex-col md:flex-row overflow-hidden">
            {/* DESKTOP LEFT PANEL: Product Image + Modern Live Thermal Ticket */}
            <aside
              className={`hidden md:flex md:w-[275px] lg:w-[305px] xl:w-[335px] shrink-0 flex-col border-r p-4 gap-3.5 overflow-y-auto sidebar-scroll ${
                isPosMode
                  ? 'border-[var(--m3-outline-variant)] m3-surface-low'
                  : 'border-erp-border bg-erp-subcard/55'
              }`}
            >
              <div className="relative aspect-[4/3] lg:aspect-square w-full max-h-[220px] lg:max-h-[250px] rounded-2xl bg-erp-card border border-erp-border overflow-hidden flex items-center justify-center shrink-0 p-2">
                <SmartImage
                  src={productImageSrc}
                  alt={product.name}
                  targetWidth={480}
                  loading="eager"
                  fetchPriority="high"
                  wrapperClassName="relative w-full h-full overflow-hidden"
                  imgClassName="w-full h-full object-contain"
                  skeletonClassName="rounded-xl"
                />
                {product.badge && (
                  <span className="absolute top-2.5 left-2.5 px-2.5 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider bg-brand-500 text-brand-foreground shadow-sm">
                    {product.badge}
                  </span>
                )}
              </div>

              <div className="space-y-1">
                <h2 className="text-base lg:text-[17px] font-black text-erp-text leading-snug break-words">
                  {product.name}
                </h2>
                {product.description && (
                  <p className="text-[11px] text-erp-muted leading-relaxed line-clamp-2">
                    {product.description}
                  </p>
                )}
              </div>

              {/* Modern Live Thermal Ticket Card */}
              <div className="relative flex-1 flex flex-col rounded-2xl bg-white dark:bg-zinc-900 border border-zinc-200/90 dark:border-zinc-800 shadow-[0_6px_22px_-12px_rgba(0,0,0,0.18)] overflow-hidden">
                {/* Ticket Header Strip */}
                <div className="px-3.5 py-2.5 bg-zinc-900 dark:bg-zinc-950 text-white flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5 min-w-0">
                    <span className="w-2 h-2 rounded-full bg-emerald-400 shrink-0" />
                    <span className="text-[10px] font-black uppercase tracking-[0.12em] truncate">
                      Ticket en vivo
                    </span>
                  </div>
                  <span className="px-2 py-0.5 rounded-full bg-white/15 text-[10px] font-black tabular-nums shrink-0">
                    {quantity} {quantity === 1 ? 'und.' : 'unds.'}
                  </span>
                </div>

                {/* Ticket Body */}
                <div className="relative px-3.5 py-3 flex-1 flex flex-col justify-between gap-3">
                  {/* Subtle perforated ticket notches */}
                  <span
                    aria-hidden="true"
                    className="pointer-events-none absolute -left-2 top-8 w-4 h-4 rounded-full bg-erp-subcard border-r border-zinc-200 dark:border-zinc-800"
                  />
                  <span
                    aria-hidden="true"
                    className="pointer-events-none absolute -right-2 top-8 w-4 h-4 rounded-full bg-erp-subcard border-l border-zinc-200 dark:border-zinc-800"
                  />

                  <div className="space-y-2">
                    <div className="flex items-start justify-between gap-2 pb-2 border-b border-dashed border-zinc-200 dark:border-zinc-800">
                      <span className="text-xs font-extrabold text-zinc-900 dark:text-white leading-snug break-words">
                        {quantity}x {product.name}
                      </span>
                      <span className="text-xs font-black text-zinc-900 dark:text-white tabular-nums shrink-0">
                        S/ {resolveProductBasePrice(product, activeTenantId).toFixed(2)}
                      </span>
                    </div>

                    {liveTicketLines.length > 0 ? (
                      <div className="space-y-1.5 max-h-[180px] overflow-y-auto sidebar-scroll pr-0.5">
                        {liveTicketLines.map((line, idx) => (
                          <div key={`${line.label}-${idx}`} className="flex items-start justify-between gap-2 text-[11px]">
                            <div className="min-w-0 flex-1 leading-snug">
                              <span className="font-semibold text-zinc-700 dark:text-zinc-200 break-words">
                                · {line.label}
                              </span>
                              {line.detail && (
                                <span className="block text-[10px] text-zinc-500 dark:text-zinc-400 pl-2">
                                  {line.detail}
                                </span>
                              )}
                            </div>
                            <span
                              className={`font-bold tabular-nums shrink-0 ${
                                line.included
                                  ? 'text-emerald-600 dark:text-emerald-400'
                                  : 'text-zinc-800 dark:text-zinc-200'
                              }`}
                            >
                              {line.included
                                ? 'Incl.'
                                : line.amount && line.amount > 0
                                  ? `+S/ ${line.amount.toFixed(2)}`
                                  : 'S/ 0.00'}
                            </span>
                          </div>
                        ))}
                      </div>
                    ) : (
                      <p className="text-[11px] text-zinc-400 dark:text-zinc-500 italic py-1 leading-snug">
                        Selecciona tamaño, complementos o bebidas para ver el desglose aquí.
                      </p>
                    )}

                    {notes.trim() && (
                      <div className="mt-1.5 px-2.5 py-1.5 rounded-lg bg-amber-500/10 border border-amber-500/25 text-[10.5px] text-amber-800 dark:text-amber-300 leading-snug break-words">
                        <strong>Nota:</strong> {notes.trim()}
                      </div>
                    )}
                  </div>

                  {/* Ticket Totals Footer */}
                  <div className="pt-2.5 border-t border-dashed border-zinc-300 dark:border-zinc-700 space-y-1">
                    <div className="flex items-center justify-between text-[11px] text-zinc-500 dark:text-zinc-400">
                      <span>Precio unitario</span>
                      <span className="font-bold text-zinc-800 dark:text-zinc-200 tabular-nums">
                        S/ {unitPrice.toFixed(2)}
                      </span>
                    </div>
                    <div className="flex items-center justify-between text-sm font-black text-zinc-950 dark:text-white pt-0.5">
                      <span>TOTAL</span>
                      <span className="text-brand-600 dark:text-brand-400 tabular-nums">
                        S/ {totalPrice.toFixed(2)}
                      </span>
                    </div>
                  </div>
                </div>
              </div>

              {/* Apparel SKU & Stock on Desktop Left Panel */}
              {isApparel && matchedApparelVariant && (
                <div className="pt-2 border-t border-erp-border/60 flex flex-col gap-1.5 text-[11px]">
                  {matchedApparelVariant.sku && (
                    <span className="px-2.5 py-1 rounded-lg bg-erp-card border border-erp-border font-mono text-erp-muted truncate">
                      SKU: {matchedApparelVariant.sku}
                    </span>
                  )}
                  {typeof matchedApparelStock === 'number' && (
                    <span
                      className={`px-2.5 py-1 rounded-lg font-bold ${
                        matchedApparelStock > 0
                          ? 'bg-emerald-500/12 text-emerald-700 dark:text-emerald-300'
                          : 'bg-rose-500/12 text-rose-700 dark:text-rose-300'
                      }`}
                    >
                      {matchedApparelStock > 0
                        ? `Stock en sede: ${matchedApparelStock} und.`
                        : 'Agotado en esta sede'}
                    </span>
                  )}
                </div>
              )}
            </aside>

            {/* RIGHT PANEL: Clean Top Bar (Desktop Close) + Scrollable Options */}
            <div className={`flex-1 min-w-0 flex flex-col overflow-hidden ${isPosMode ? 'm3-surface-lowest' : 'bg-erp-card'}`}>
              <div
                className={`hidden md:flex items-center justify-between px-5 py-3.5 border-b shrink-0 ${
                  isPosMode ? 'border-[var(--m3-outline-variant)]' : 'border-erp-border'
                }`}
              >
                <div className="flex items-center gap-2 min-w-0">
                  <span
                    className={`text-xs font-bold uppercase tracking-wider ${
                      isPosMode ? 'text-[var(--m3-on-surface-variant)]' : 'text-erp-muted'
                    }`}
                  >
                    {isApparel ? 'Configurar prenda y variantes' : 'Personalizar pedido'}
                  </span>
                  {mode === 'pos' && (
                    <span className="px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-[var(--m3-primary-container)] text-[var(--m3-on-primary-container)]">
                      POS Rápido
                    </span>
                  )}
                </div>
                <button
                  type="button"
                  onClick={onClose}
                  aria-label="Cerrar personalizador de producto"
                  className={`h-10 w-10 flex items-center justify-center transition-colors active:scale-95 ${
                    isPosMode
                      ? 'rounded-full m3-surface-high text-[var(--m3-on-surface-variant)] hover:text-[var(--m3-on-surface)]'
                      : 'h-9 w-9 rounded-xl bg-erp-subcard border border-erp-border text-erp-muted hover:text-erp-text'
                  }`}
                >
                  <X className="w-4 h-4" aria-hidden="true" />
                </button>
              </div>

              {/* Scrollable Configuration Body */}
              <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-4 sidebar-scroll">
                {/* 0. Half & Half Flavor Selector */}
                {isHalfAndHalf && availableFlavorPizzas.length > 0 && (
                  <div className="space-y-3 p-3.5 rounded-2xl border border-erp-border bg-erp-subcard/50">
                    <span className="text-xs font-bold uppercase tracking-wider text-erp-text flex items-center gap-1.5">
                      <Pizza className="w-4 h-4 text-brand-500" aria-hidden="true" /> Combina tus 2 Mitades
                    </span>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      <div>
                        <label className="text-[11px] font-semibold text-erp-muted block mb-1">
                          1ra Mitad
                        </label>
                        <select
                          value={firstHalfId}
                          onChange={(e) => setFirstHalfId(e.target.value)}
                          className="w-full min-h-[44px] px-3 py-2 rounded-xl bg-erp-card border border-erp-border text-xs font-bold text-erp-text focus:outline-none focus:border-brand-500"
                        >
                          {availableFlavorPizzas.map((p) => (
                            <option key={p.id} value={p.id}>
                              {p.name} (S/ {resolveFlavorSizePrice(p, selectedSize).toFixed(2)})
                            </option>
                          ))}
                        </select>
                      </div>
                      <div>
                        <label className="text-[11px] font-semibold text-erp-muted block mb-1">
                          2da Mitad
                        </label>
                        <select
                          value={secondHalfId}
                          onChange={(e) => setSecondHalfId(e.target.value)}
                          className="w-full min-h-[44px] px-3 py-2 rounded-xl bg-erp-card border border-erp-border text-xs font-bold text-erp-text focus:outline-none focus:border-brand-500"
                        >
                          {availableFlavorPizzas.map((p) => (
                            <option key={p.id} value={p.id}>
                              {p.name} (S/ {resolveFlavorSizePrice(p, selectedSize).toFixed(2)})
                            </option>
                          ))}
                        </select>
                      </div>
                    </div>
                  </div>
                )}

                {/* 0.5 Apparel Selectors (Color, Model, Size, Textile Options) */}
                {isApparel && product.apparelConfig && (
                  <div className="space-y-4">
                    {(product.apparelConfig.brand || product.apparelConfig.material || product.apparelConfig.collection) && (
                      <div className="flex flex-wrap gap-1.5 text-[11px]">
                        {product.apparelConfig.brand && (
                          <span className="px-2.5 py-1 rounded-lg bg-erp-subcard border border-erp-border font-semibold text-erp-text">
                            Marca: {product.apparelConfig.brand}
                          </span>
                        )}
                        {product.apparelConfig.material && (
                          <span className="px-2.5 py-1 rounded-lg bg-erp-subcard border border-erp-border font-semibold text-erp-muted">
                            {product.apparelConfig.material}
                          </span>
                        )}
                        {product.apparelConfig.collection && (
                          <span className="px-2.5 py-1 rounded-lg bg-brand-500/12 font-bold text-brand-600 dark:text-brand-400">
                            {product.apparelConfig.collection}
                          </span>
                        )}
                      </div>
                    )}

                    {/* Colores */}
                    {product.apparelConfig.colors.filter((c) => c.enabled).length > 0 && (
                      <div className="space-y-2">
                        <div className="flex items-center justify-between">
                          <span className="text-xs font-bold uppercase tracking-wider text-erp-text flex items-center gap-1.5">
                            <Palette className="w-3.5 h-3.5 text-brand-500" aria-hidden="true" /> Color
                          </span>
                          <span className="text-xs font-semibold text-erp-muted">
                            {selectedApparelColor?.name || 'Elige un color'}
                          </span>
                        </div>
                        <div className="flex flex-wrap gap-2">
                          {product.apparelConfig.colors
                            .filter((c) => c.enabled)
                            .map((col) => {
                              const isSel = apparelColorId === col.id;
                              return (
                                <button
                                  key={col.id}
                                  type="button"
                                  onClick={() => setApparelColorId(col.id)}
                                  className={`min-h-[44px] px-3.5 py-2 rounded-xl border text-xs font-bold flex items-center gap-2 transition-all active:scale-95 ${
                                    isSel
                                      ? 'border-brand-500 bg-brand-500/10 text-erp-text ring-2 ring-brand-500/25 shadow-2xs'
                                      : 'border-erp-border bg-erp-subcard/60 text-erp-text hover:border-brand-500/40'
                                  }`}
                                >
                                  <span
                                    className="w-4 h-4 rounded-full border border-black/15 dark:border-white/20 shrink-0 shadow-2xs"
                                    style={{ backgroundColor: col.hex }}
                                  />
                                  <span>{col.name}</span>
                                  {col.priceDelta ? (
                                    <span className="text-[11px] font-bold text-brand-600 dark:text-brand-400 tabular-nums">
                                      +S/ {col.priceDelta.toFixed(2)}
                                    </span>
                                  ) : null}
                                  {isSel && <Check className="w-3.5 h-3.5 text-brand-500 shrink-0" aria-hidden="true" />}
                                </button>
                              );
                            })}
                        </div>
                      </div>
                    )}

                    {/* Tallas */}
                    {product.apparelConfig.sizes.filter((s) => s.enabled).length > 0 && (
                      <div className="space-y-2">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-bold uppercase tracking-wider text-erp-text flex items-center gap-1.5">
                            <Ruler className="w-3.5 h-3.5 text-brand-500" aria-hidden="true" /> Talla
                          </span>
                          {product.apparelConfig.sizeGuideText && (
                            <button
                              type="button"
                              onClick={() => setShowSizeGuide((v) => !v)}
                              className="text-xs font-bold text-brand-600 dark:text-brand-400 hover:underline py-1"
                            >
                              {showSizeGuide ? 'Ocultar guía' : 'Guía de tallas'}
                            </button>
                          )}
                        </div>
                        {showSizeGuide && product.apparelConfig.sizeGuideText && (
                          <div className="p-3 rounded-xl bg-erp-subcard border border-erp-border text-xs text-erp-muted leading-relaxed">
                            {product.apparelConfig.sizeGuideText}
                          </div>
                        )}
                        <div className="grid grid-cols-4 sm:grid-cols-5 gap-2">
                          {product.apparelConfig.sizes
                            .filter((s) => s.enabled)
                            .map((sz) => {
                              const isSel = apparelSizeId === sz.id;
                              return (
                                <button
                                  key={sz.id}
                                  type="button"
                                  onClick={() => setApparelSizeId(sz.id)}
                                  className={`min-h-[46px] px-2.5 py-2 rounded-xl border text-sm font-extrabold transition-all active:scale-95 flex flex-col items-center justify-center ${
                                    isSel
                                      ? 'border-brand-500 bg-brand-500 text-brand-foreground shadow-sm'
                                      : 'border-erp-border bg-erp-subcard/60 text-erp-text hover:border-brand-500/40'
                                  }`}
                                >
                                  <span>{sz.name}</span>
                                  {sz.priceDelta ? (
                                    <span className={`text-[10px] font-bold tabular-nums ${isSel ? 'opacity-90' : 'text-erp-muted'}`}>
                                      +S/{sz.priceDelta.toFixed(0)}
                                    </span>
                                  ) : null}
                                </button>
                              );
                            })}
                        </div>
                      </div>
                    )}

                    {/* Modelos / Cortes */}
                    {product.apparelConfig.models.filter((m) => m.enabled).length > 0 && (
                      <div className="space-y-2">
                        <span className="text-xs font-bold uppercase tracking-wider text-erp-text flex items-center gap-1.5">
                          <Shirt className="w-3.5 h-3.5 text-brand-500" aria-hidden="true" /> Modelo / Corte
                        </span>
                        <div className="grid grid-cols-2 gap-2">
                          {product.apparelConfig.models
                            .filter((m) => m.enabled)
                            .map((mod) => {
                              const isSel = apparelModelId === mod.id;
                              return (
                                <button
                                  key={mod.id}
                                  type="button"
                                  onClick={() => setApparelModelId(mod.id)}
                                  className={`min-h-[52px] p-3 rounded-xl border text-left transition-all active:scale-[0.98] flex items-center justify-between gap-2 ${
                                    isSel
                                      ? 'border-brand-500 bg-brand-500/10 text-erp-text ring-2 ring-brand-500/20'
                                      : 'border-erp-border bg-erp-subcard/60 text-erp-text hover:border-brand-500/40'
                                  }`}
                                >
                                  <div className="min-w-0">
                                    <div className="font-bold text-xs truncate">{mod.name}</div>
                                    {mod.description && (
                                      <div className="text-[11px] text-erp-muted line-clamp-1">
                                        {mod.description}
                                      </div>
                                    )}
                                    {mod.priceDelta ? (
                                      <div className="text-[11px] font-bold text-brand-600 dark:text-brand-400 mt-0.5 tabular-nums">
                                        +S/ {mod.priceDelta.toFixed(2)}
                                      </div>
                                    ) : null}
                                  </div>
                                  {isSel && <Check className="w-4 h-4 text-brand-500 shrink-0" aria-hidden="true" />}
                                </button>
                              );
                            })}
                        </div>
                      </div>
                    )}

                    {/* SKU & Stock badge on Mobile only (Desktop shows in left sidebar) */}
                    {matchedApparelVariant && (
                      <div className="md:hidden flex flex-wrap items-center gap-2 text-[11px]">
                        {matchedApparelVariant.sku && (
                          <span className="px-2.5 py-1 rounded-lg bg-erp-subcard border border-erp-border font-mono text-erp-muted">
                            SKU: {matchedApparelVariant.sku}
                          </span>
                        )}
                        {typeof matchedApparelStock === 'number' && (
                          <span
                            className={`px-2.5 py-1 rounded-lg font-bold ${
                              matchedApparelStock > 0
                                ? 'bg-emerald-500/12 text-emerald-700 dark:text-emerald-300'
                                : 'bg-rose-500/12 text-rose-700 dark:text-rose-300'
                            }`}
                          >
                            {matchedApparelStock > 0
                              ? `Stock en sede: ${matchedApparelStock} und.`
                              : 'Agotado en esta sede'}
                          </span>
                        )}
                      </div>
                    )}

                    {/* Opciones retail adicionales */}
                    {(product.apparelConfig.allowGiftWrap || product.apparelConfig.allowCustomPrint) && (
                      <div className="space-y-2.5 pt-1">
                        {product.apparelConfig.allowGiftWrap && (
                          <label
                            className={`min-h-[48px] flex items-center justify-between px-3.5 py-2.5 rounded-xl border cursor-pointer transition-all ${
                              apparelGiftWrap
                                ? 'border-brand-500 bg-brand-500/10'
                                : 'border-erp-border bg-erp-subcard/60 hover:border-brand-500/40'
                            }`}
                          >
                            <span className="flex items-center gap-2.5 text-xs font-bold text-erp-text">
                              <Gift className="w-4 h-4 text-brand-500 shrink-0" aria-hidden="true" />
                              <span>Empaque de regalo</span>
                            </span>
                            <div className="flex items-center gap-2.5">
                              {(product.apparelConfig.giftWrapPrice || 0) > 0 && (
                                <span className="text-xs font-extrabold text-brand-600 dark:text-brand-400 tabular-nums">
                                  +S/ {(product.apparelConfig.giftWrapPrice || 0).toFixed(2)}
                                </span>
                              )}
                              <input
                                type="checkbox"
                                checked={apparelGiftWrap}
                                onChange={(e) => setApparelGiftWrap(e.target.checked)}
                                className="w-4 h-4 rounded accent-[var(--brand-500)]"
                              />
                            </div>
                          </label>
                        )}

                        {product.apparelConfig.allowCustomPrint && (
                          <div className="p-3.5 rounded-xl border border-erp-border bg-erp-subcard/60 space-y-2">
                            <div className="flex items-center justify-between text-xs font-bold text-erp-text">
                              <span>{product.apparelConfig.customPrintLabel || 'Personalización'}</span>
                              {(product.apparelConfig.customPrintPrice || 0) > 0 && (
                                <span className="text-brand-600 dark:text-brand-400 font-extrabold tabular-nums">
                                  +S/ {(product.apparelConfig.customPrintPrice || 0).toFixed(2)}
                                </span>
                              )}
                            </div>
                            <input
                              type="text"
                              value={apparelCustomPrintText}
                              onChange={(e) => setApparelCustomPrintText(e.target.value)}
                              placeholder="Texto / iniciales para bordar o estampar (opcional)..."
                              className="w-full min-h-[42px] px-3 py-2 rounded-xl bg-erp-card border border-erp-border text-xs text-erp-text placeholder:text-erp-muted focus:outline-none focus:border-brand-500"
                            />
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                )}

                {/* 1. Size Selection */}
                {!isApparel && product.hasSizes && product.sizes.filter((s) => s.enabled).length > 0 && (
                  <div className="space-y-2">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-bold uppercase tracking-wider text-erp-text flex items-center gap-1.5">
                        <Pizza className="w-3.5 h-3.5 text-brand-500" aria-hidden="true" /> Tamaño
                      </span>
                      <span className="text-[11px] font-medium text-erp-muted">Elige 1 opción</span>
                    </div>

                    <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                      {product.sizes
                        .filter((s) => s.enabled)
                        .map((size) => {
                          const isSelected = selectedSize?.id === size.id;
                          return (
                            <button
                              key={size.id}
                              type="button"
                              onClick={() => setSelectedSize(size)}
                              className={`min-h-[68px] flex flex-col items-center justify-center p-2.5 rounded-2xl border text-center transition-all active:scale-[0.97] ${
                                isSelected
                                  ? 'border-brand-500 bg-brand-500/10 text-erp-text ring-2 ring-brand-500/25 shadow-2xs'
                                  : 'border-erp-border bg-erp-subcard/60 text-erp-text hover:border-brand-500/40'
                              }`}
                            >
                              <span className="font-extrabold text-sm leading-tight">{size.name}</span>
                              <span className="text-[11px] text-erp-muted mt-0.5">{size.slices} cortes</span>
                              <span className="text-xs font-black text-brand-600 dark:text-brand-400 mt-1 tabular-nums">
                                S/ {resolveSizePrice(product, size, activeTenantId).toFixed(2)}
                              </span>
                            </button>
                          );
                        })}
                    </div>
                  </div>
                )}

                {/* 2. Sub-options (with conditional visibility, multi-select, quantities & nested sub-extras) */}
                {visibleSubOptionGroups.map((group) => {
                  const isGroupMulti = Boolean(group.maxSelection && group.maxSelection > 1);
                  const groupTotalSelected = getGroupTotalSelected(group);
                  const isGroupAtMax = Boolean(
                    group.maxSelection && group.maxSelection > 0 && groupTotalSelected >= group.maxSelection
                  );

                  return (
                    <div key={group.id} className="space-y-2">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-bold uppercase tracking-wider text-erp-text flex items-center gap-1.5">
                          <ChefHat className="w-3.5 h-3.5 text-brand-500" aria-hidden="true" /> {group.name}
                        </span>
                        <span
                          className={`text-[11px] font-semibold px-2 py-0.5 rounded-full shrink-0 ${
                            group.required
                              ? 'bg-brand-500/12 text-brand-600 dark:text-brand-400'
                              : 'bg-erp-subcard text-erp-muted'
                          }`}
                        >
                          {isGroupMulti
                            ? `${group.required ? 'Obligatorio · ' : ''}${groupTotalSelected}/${group.maxSelection}`
                            : group.required
                            ? 'Obligatorio'
                            : 'Opcional'}
                        </span>
                      </div>

                      <div className="grid grid-cols-1 xl:grid-cols-2 gap-2.5">
                        {(group.choices || []).filter((c) => !c.hidden).map((choice) => {
                          const isMultiple = !!choice.isMultiple;
                          const qty = isMultiple ? subOptionQuantities[choice.id] || 0 : 0;
                          const isSelected = isMultiple ? qty > 0 : isSingleChoiceSelected(group, choice.id);
                          const maxPerChoice =
                            choice.maxQuantity && choice.maxQuantity > 0 ? choice.maxQuantity : 99;
                          const isChoiceAtMax = isMultiple ? qty >= maxPerChoice || isGroupAtMax : isGroupAtMax;
                          const freeQty = choice.freeQuantity || 0;

                          const hasNested = Boolean(choice.nestedChoices && choice.nestedChoices.length > 0);
                          const curNestedIds = selectedNestedChoices[choice.id] || [];
                          const maxSubLimit =
                            choice.subExtrasLimit && choice.subExtrasLimit > 0 ? choice.subExtrasLimit : null;
                          const hasMultiNested = (choice.nestedChoices || []).some((n) => n.isMultiple);
                          const requiredSubCount =
                            maxSubLimit !== null && hasNested
                              ? hasMultiNested
                                ? maxSubLimit
                                : Math.min(maxSubLimit, choice.nestedChoices!.length)
                              : null;
                          const totalNestedSelected = (choice.nestedChoices || []).reduce((sum, n) => {
                            if (n.isMultiple) return sum + (nestedChoiceQuantities[getNestedKey(choice.id, n.id)] || 0);
                            return sum + (curNestedIds.includes(n.id) ? 1 : 0);
                          }, 0);
                          const isSubLimitReached = maxSubLimit !== null && totalNestedSelected >= maxSubLimit;

                          return (
                            <div key={choice.id} className={`space-y-2 ${isSelected && hasNested ? 'xl:col-span-2' : ''}`}>
                              <div
                                onClick={() => {
                                  if (isMultiple) {
                                    if (qty === 0 && !isChoiceAtMax) {
                                      handleUpdateChoiceQty(group, choice, 1);
                                    }
                                  } else {
                                    if (!isSelected && isGroupMulti && isGroupAtMax) return;
                                    handleSelectSingleChoice(group, choice.id);
                                  }
                                }}
                                className={`min-h-[56px] w-full flex items-center justify-between gap-2.5 px-3.5 py-2.5 rounded-2xl border-[1.5px] text-xs sm:text-sm transition-colors cursor-pointer active:scale-[0.99] ${
                                  isSelected
                                    ? 'border-brand-500 bg-brand-500/10 text-erp-text font-semibold ring-1 ring-brand-500/20'
                                    : !isSelected && isGroupMulti && isGroupAtMax
                                    ? 'border-erp-border bg-erp-subcard/40 text-erp-muted opacity-50 cursor-not-allowed'
                                    : 'border-erp-border bg-erp-subcard/60 text-erp-text hover:border-brand-500/40'
                                }`}
                              >
                                <div className="flex items-center gap-2.5 min-w-0 flex-1">
                                  {!isMultiple && (
                                    <div
                                      className={`w-5 h-5 ${
                                        isGroupMulti ? 'rounded-md' : 'rounded-full'
                                      } border flex items-center justify-center shrink-0 transition-colors ${
                                        isSelected
                                          ? 'border-brand-500 bg-brand-500 text-brand-foreground'
                                          : 'border-erp-border bg-erp-card'
                                      }`}
                                    >
                                      {isSelected &&
                                        (isGroupMulti ? (
                                          <Check className="w-3.5 h-3.5 stroke-[3]" aria-hidden="true" />
                                        ) : (
                                          <div className="w-2 h-2 rounded-full bg-brand-foreground" />
                                        ))}
                                    </div>
                                  )}

                                  {choice.imageUrl && (
                                    <SmartImage
                                      src={choice.imageUrl}
                                      alt={choice.name}
                                      width={40}
                                      height={40}
                                      targetWidth={120}
                                      loading="lazy"
                                      wrapperClassName="relative w-10 h-10 rounded-xl overflow-hidden bg-erp-card shrink-0 border border-erp-border"
                                      imgClassName="w-full h-full object-contain"
                                      skeletonClassName="rounded-xl"
                                    />
                                  )}

                                  <div className="min-w-0 flex-1">
                                    <div className="flex items-center gap-1.5 flex-wrap">
                                      <span className="font-bold text-[13px] leading-snug break-words line-clamp-2">
                                        {choice.name}
                                      </span>
                                      {choice.isRecommended && (
                                        <span className="px-1.5 py-0.5 rounded-full bg-brand-500/15 text-brand-600 dark:text-brand-400 text-[9px] font-bold uppercase shrink-0">
                                          Recomendado
                                        </span>
                                      )}
                                      {freeQty > 0 && (
                                        <span className="px-1.5 py-0.5 rounded-full bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 text-[9px] font-bold shrink-0">
                                          {freeQty} Gratis
                                        </span>
                                      )}
                                      {hasNested && (
                                        <span className="px-1.5 py-0.5 rounded-full bg-erp-card border border-erp-border text-erp-muted text-[9px] font-bold inline-flex items-center gap-0.5 shrink-0">
                                          <Layers className="w-2.5 h-2.5" aria-hidden="true" />
                                          {choice.nestedChoices!.length} sub-opc.
                                        </span>
                                      )}
                                    </div>
                                    {isMultiple && !choice.hidePrice && (
                                      <span
                                        className={`block text-[11px] font-bold tabular-nums mt-0.5 ${
                                          choice.isIncluded || resolveSubOptionPriceDelta(choice, activeTenantId) <= 0
                                            ? 'text-emerald-600 dark:text-emerald-400'
                                            : 'text-brand-600 dark:text-brand-400'
                                        }`}
                                      >
                                        {choice.isIncluded || resolveSubOptionPriceDelta(choice, activeTenantId) <= 0
                                          ? 'Incluido'
                                          : `+S/ ${resolveSubOptionPriceDelta(choice, activeTenantId).toFixed(2)}`}
                                      </span>
                                    )}
                                    {choice.description && (
                                      <p className="text-[11px] text-erp-muted leading-snug line-clamp-2 mt-0.5">
                                        {choice.description}
                                      </p>
                                    )}
                                  </div>
                                </div>

                                <div className="flex items-center gap-2 shrink-0">
                                  {!isMultiple && !choice.hidePrice && (
                                    <span className="text-xs font-extrabold text-erp-muted tabular-nums whitespace-nowrap">
                                      {resolveSubOptionPriceDelta(choice, activeTenantId) > 0
                                        ? `+S/ ${resolveSubOptionPriceDelta(choice, activeTenantId).toFixed(2)}`
                                        : 'Incluido'}
                                    </span>
                                  )}

                                  {isMultiple && (
                                    <div
                                      className="inline-flex items-center h-9 p-0.5 gap-1 rounded-full bg-erp-card border border-erp-border shrink-0"
                                      onClick={(e) => e.stopPropagation()}
                                    >
                                      <button
                                        type="button"
                                        disabled={qty <= 0}
                                        onClick={() => handleUpdateChoiceQty(group, choice, -1)}
                                        aria-label={`Disminuir ${choice.name}`}
                                        className="w-7 h-7 rounded-full border border-erp-border bg-erp-subcard text-erp-text flex items-center justify-center disabled:opacity-30 active:scale-90 transition-transform"
                                      >
                                        <Minus className="w-3.5 h-3.5" aria-hidden="true" />
                                      </button>
                                      <span className="min-w-[22px] text-center font-black text-xs tabular-nums select-none">
                                        {qty}
                                      </span>
                                      <button
                                        type="button"
                                        disabled={isChoiceAtMax}
                                        onClick={() => handleUpdateChoiceQty(group, choice, 1)}
                                        aria-label={`Aumentar ${choice.name}`}
                                        className="w-7 h-7 rounded-full bg-brand-500 text-brand-foreground flex items-center justify-center font-black disabled:opacity-30 active:scale-90 transition-transform"
                                      >
                                        <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                                      </button>
                                    </div>
                                  )}
                                </div>
                              </div>

                              {/* Nested Sub-extras Drawer */}
                              {isSelected && hasNested && (
                                <div className="ml-3 sm:ml-5 p-3 rounded-2xl border border-dashed border-brand-500/40 bg-brand-500/[0.04] space-y-2">
                                  <div className="flex items-center justify-between gap-2">
                                    <span className="text-[11px] font-bold uppercase tracking-wider text-brand-600 dark:text-brand-400">
                                      Sub-opciones de {choice.name}
                                    </span>
                                    {requiredSubCount !== null && (
                                      <span
                                        className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider ${
                                          totalNestedSelected === requiredSubCount
                                            ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400'
                                            : 'bg-brand-500/15 text-brand-600 dark:text-brand-400'
                                        }`}
                                      >
                                        Elige {requiredSubCount} ({totalNestedSelected}/{requiredSubCount})
                                      </span>
                                    )}
                                  </div>

                                  <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-2">
                                    {choice.nestedChoices!.map((nest) => {
                                      const isNestMultiple = !!nest.isMultiple;
                                      const nestQty = isNestMultiple
                                        ? nestedChoiceQuantities[getNestedKey(choice.id, nest.id)] || 0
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
                                            className={`min-h-[44px] p-2.5 rounded-xl border text-left flex items-center justify-between gap-2 text-xs transition-colors cursor-pointer ${
                                              isNestSelected
                                                ? 'border-brand-500 bg-erp-card text-erp-text font-bold shadow-2xs'
                                                : isNestDisabled
                                                ? 'border-erp-border bg-erp-subcard text-erp-muted opacity-45 cursor-not-allowed'
                                                : 'border-erp-border bg-erp-card text-erp-text hover:border-brand-500/40'
                                            }`}
                                          >
                                            <div className="flex items-center gap-2 min-w-0 flex-1">
                                              {nest.imageUrl && (
                                                <SmartImage
                                                  src={nest.imageUrl}
                                                  alt={nest.name}
                                                  width={28}
                                                  height={28}
                                                  targetWidth={96}
                                                  loading="lazy"
                                                  wrapperClassName="relative w-7 h-7 rounded-lg overflow-hidden bg-erp-subcard shrink-0"
                                                  imgClassName="w-full h-full object-contain"
                                                  skeletonClassName="rounded-lg"
                                                />
                                              )}
                                              <div className="min-w-0">
                                                <span className="block line-clamp-2 leading-snug break-words">{nest.name}</span>
                                                {nest.priceDelta > 0 && !nest.hidePrice && (
                                                  <span className="font-bold text-brand-600 dark:text-brand-400 text-[11px] tabular-nums">
                                                    +S/ {nest.priceDelta.toFixed(2)} c/u
                                                  </span>
                                                )}
                                              </div>
                                            </div>

                                            <div
                                              className="flex items-center gap-1 shrink-0"
                                              onClick={(e) => e.stopPropagation()}
                                            >
                                              <button
                                                type="button"
                                                disabled={nestQty <= 0}
                                                onClick={() => handleUpdateNestedQty(choice, nest, -1)}
                                                aria-label={`Disminuir ${nest.name}`}
                                                className="w-7 h-7 rounded-lg border border-erp-border bg-erp-subcard flex items-center justify-center font-black disabled:opacity-25"
                                              >
                                                <Minus className="w-3 h-3" aria-hidden="true" />
                                              </button>
                                              <span className="w-5 text-center font-black text-xs tabular-nums">{nestQty}</span>
                                              <button
                                                type="button"
                                                disabled={isNestAtMax}
                                                onClick={() => handleUpdateNestedQty(choice, nest, 1)}
                                                aria-label={`Aumentar ${nest.name}`}
                                                className="w-7 h-7 rounded-lg bg-brand-500 text-brand-foreground flex items-center justify-center font-black disabled:opacity-25"
                                              >
                                                <Plus className="w-3 h-3" aria-hidden="true" />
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
                                          onClick={() =>
                                            handleToggleNestedChoice(
                                              choice,
                                              nest.id,
                                              maxSubLimit,
                                              totalNestedSelected
                                            )
                                          }
                                          className={`min-h-[44px] p-2.5 rounded-xl border text-left flex items-center justify-between gap-2 text-xs transition-colors active:scale-[0.98] ${
                                            isNestSelected
                                              ? 'border-brand-500 bg-brand-500/10 text-erp-text font-bold shadow-2xs'
                                              : isNestDisabled
                                              ? 'border-erp-border bg-erp-subcard text-erp-muted opacity-45 cursor-not-allowed'
                                              : 'border-erp-border bg-erp-card text-erp-text hover:border-brand-500/40'
                                          }`}
                                        >
                                          <div className="flex items-center gap-2 min-w-0">
                                            {nest.imageUrl && (
                                              <SmartImage
                                                src={nest.imageUrl}
                                                alt={nest.name}
                                                width={24}
                                                height={24}
                                                targetWidth={96}
                                                loading="lazy"
                                                wrapperClassName="relative w-6 h-6 rounded-md overflow-hidden bg-erp-subcard shrink-0"
                                                imgClassName="w-full h-full object-contain"
                                                skeletonClassName="rounded-md"
                                              />
                                            )}
                                            <span className="truncate">{nest.name}</span>
                                          </div>
                                          {nest.priceDelta > 0 && !nest.hidePrice && (
                                            <span className="font-bold text-brand-600 dark:text-brand-400 shrink-0 tabular-nums">
                                              +S/ {nest.priceDelta.toFixed(2)}
                                            </span>
                                          )}
                                        </button>
                                      );
                                    })}
                                  </div>
                                </div>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  );
                })}

                {/* 3. Extras & Modifiers (with quantity & conditionalRule pricing) */}
                {enabledExtras.length > 0 && (
                  <div className="space-y-2">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-bold uppercase tracking-wider text-erp-text flex items-center gap-1.5">
                        <Sparkles className="w-3.5 h-3.5 text-brand-500" aria-hidden="true" /> Extras & Adicionales
                      </span>
                      <span className="text-[11px] text-erp-muted">Suma al total</span>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      {enabledExtras.map((extra) => {
                        const qty = extraQuantities[extra.id] || 0;
                        const isChecked = qty > 0;
                        const effectivePrice = getEffectiveExtraUnitPrice(extra, Math.max(1, qty));
                        const isDiscountActive = Boolean(
                          extra.conditionalRule && qty >= extra.conditionalRule.minQty
                        );

                        return (
                          <div
                            key={extra.id}
                            onClick={() => {
                              if (!extra.conditionalRule || qty === 0) {
                                handleToggleExtra(extra.id);
                              }
                            }}
                            className={`min-h-[48px] flex items-center justify-between px-3 py-2.5 rounded-xl border text-xs transition-all text-left cursor-pointer active:scale-[0.98] ${
                              isChecked
                                ? 'border-brand-500 bg-brand-500/10 text-erp-text ring-1 ring-brand-500/25 font-semibold'
                                : 'border-erp-border bg-erp-subcard/60 text-erp-text hover:border-brand-500/40'
                            }`}
                          >
                            <div className="flex items-center gap-2.5 min-w-0 mr-2">
                              <div
                                className={`w-5 h-5 rounded-md border flex items-center justify-center shrink-0 ${
                                  isChecked
                                    ? 'border-brand-500 bg-brand-500 text-brand-foreground'
                                    : 'border-erp-border bg-erp-card'
                                }`}
                              >
                                {isChecked && <Check className="w-3.5 h-3.5 stroke-[3]" aria-hidden="true" />}
                              </div>

                              {extra.imageUrl && (
                                <SmartImage
                                  src={extra.imageUrl}
                                  alt={extra.name}
                                  width={32}
                                  height={32}
                                  targetWidth={96}
                                  loading="lazy"
                                  wrapperClassName="relative w-8 h-8 rounded-lg overflow-hidden bg-erp-card shrink-0 border border-erp-border"
                                  imgClassName="w-full h-full object-contain"
                                  skeletonClassName="rounded-lg"
                                />
                              )}

                              <div className="min-w-0">
                                <span className="truncate block font-bold">{extra.name}</span>
                                {extra.isIncluded && (
                                  <span className="text-[10px] font-bold text-emerald-600 dark:text-emerald-400 block">
                                    Incluido
                                  </span>
                                )}
                                {extra.conditionalRule && !extra.isIncluded && (
                                  <span className="text-[10px] font-semibold text-brand-600 dark:text-brand-400 block">
                                    Desde {extra.conditionalRule.minQty}u: S/{' '}
                                    {extra.conditionalRule.discountedPrice.toFixed(2)} c/u
                                  </span>
                                )}
                              </div>
                            </div>

                            {extra.conditionalRule && isChecked ? (
                              <div
                                className="flex items-center gap-1 shrink-0"
                                onClick={(e) => e.stopPropagation()}
                              >
                                <button
                                  type="button"
                                  onClick={() => handleUpdateExtraQty(extra.id, -1)}
                                  aria-label={`Disminuir ${extra.name}`}
                                  className="w-8 h-8 rounded-lg border border-erp-border bg-erp-card flex items-center justify-center active:scale-90"
                                >
                                  <Minus className="w-3.5 h-3.5" aria-hidden="true" />
                                </button>
                                <span className="w-5 text-center font-black text-xs tabular-nums">{qty}</span>
                                <button
                                  type="button"
                                  onClick={() => handleUpdateExtraQty(extra.id, 1)}
                                  aria-label={`Aumentar ${extra.name}`}
                                  className="w-8 h-8 rounded-lg bg-brand-500 text-brand-foreground flex items-center justify-center font-black active:scale-90"
                                >
                                  <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                                </button>
                              </div>
                            ) : (
                              <span
                                className={`text-xs font-bold shrink-0 tabular-nums ${
                                  extra.isIncluded
                                    ? 'text-emerald-600 dark:text-emerald-400 bg-emerald-500/12 px-2 py-0.5 rounded-full'
                                    : isDiscountActive
                                    ? 'text-emerald-600 dark:text-emerald-400'
                                    : 'text-brand-600 dark:text-brand-400'
                                }`}
                              >
                                {extra.isIncluded ? 'Incluido' : `+S/ ${effectivePrice.toFixed(2)}`}
                              </span>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}

                {/* Notes */}
                <div className="space-y-1.5">
                  <label htmlFor={notesId} className="text-[11px] font-bold uppercase tracking-wider text-erp-muted block">
                    {isApparel ? 'Nota adicional / Observación' : 'Instrucciones especiales para cocina'}
                  </label>
                  <textarea
                    id={notesId}
                    value={notes}
                    onChange={(e) => setNotes(e.target.value)}
                    placeholder={
                      isApparel
                        ? 'Ej: Entregar en bolsa separada, nota de regalo...'
                        : 'Ej: Sin orégano, bien crocante, cortar en porciones pequeñas...'
                    }
                    rows={2}
                    className="w-full px-3.5 py-2.5 text-xs sm:text-sm bg-erp-subcard/60 border border-erp-border rounded-xl text-erp-text placeholder:text-erp-muted focus:outline-none focus:border-brand-500 resize-none"
                  />
                </div>
              </div>
            </div>
          </div>

          {/* Validation hint if incomplete */}
          {!selectionValidation.valid && selectionValidation.reason && (
            <div className="px-4 py-2 bg-rose-500/10 border-t border-rose-500/20 text-rose-600 dark:text-rose-400 text-xs font-bold flex items-center gap-2 shrink-0">
              <AlertCircle className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span>{selectionValidation.reason}</span>
            </div>
          )}

          {/* Footer Actions */}
          <div
            className={`p-3.5 sm:px-5 sm:py-4 border-t flex items-center justify-between gap-2.5 sm:gap-3 shrink-0 ${
              isPosMode
                ? 'border-[var(--m3-outline-variant)] m3-surface-low'
                : 'border-erp-border bg-erp-subcard/60'
            }`}
          >
            <div
              className={`flex items-center p-1 shrink-0 ${
                isPosMode
                  ? 'm3-surface-lowest border border-[var(--m3-outline-variant)] rounded-full'
                  : 'bg-erp-card border border-erp-border rounded-xl'
              }`}
            >
              <button
                type="button"
                aria-label="Disminuir cantidad"
                onClick={() => setQuantity((q) => Math.max(1, q - 1))}
                disabled={quantity <= 1}
                className={`h-10 w-10 flex items-center justify-center disabled:opacity-30 active:scale-95 transition-all ${
                  isPosMode
                    ? 'rounded-full text-[var(--m3-on-surface)] hover:bg-[var(--m3-surface-container-high)]'
                    : 'sm:h-11 sm:w-11 rounded-lg text-erp-muted hover:text-erp-text hover:bg-erp-subcard'
                }`}
              >
                <Minus className="w-4 h-4" aria-hidden="true" />
              </button>
              <span
                className={`w-8 sm:w-9 text-center font-mono font-extrabold text-sm tabular-nums ${
                  isPosMode ? 'text-[var(--m3-on-surface)]' : 'text-erp-text'
                }`}
              >
                {quantity}
              </span>
              <button
                type="button"
                aria-label="Aumentar cantidad"
                onClick={() => setQuantity((q) => q + 1)}
                className={`h-10 w-10 flex items-center justify-center active:scale-95 transition-all ${
                  isPosMode
                    ? 'rounded-full bg-[var(--m3-primary-container)] text-[var(--m3-on-primary-container)] hover:brightness-95'
                    : 'sm:h-11 sm:w-11 rounded-lg text-erp-muted hover:text-erp-text hover:bg-erp-subcard'
                }`}
              >
                <Plus className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>

            <button
              type="button"
              onClick={handleAdd}
              disabled={!selectionValidation.valid}
              className={
                isPosMode
                  ? 'm3-btn-filled flex-1 min-w-0 min-h-[50px] whitespace-nowrap shrink-0 px-5 py-3 text-xs sm:text-sm disabled:opacity-45 disabled:cursor-not-allowed flex items-center justify-between gap-2 sm:gap-3'
                  : 'saas-btn-primary flex-1 min-w-0 min-h-[48px] sm:min-h-[50px] whitespace-nowrap shrink-0 px-3.5 sm:px-5 py-2.5 sm:py-3 rounded-xl font-bold text-xs sm:text-base disabled:opacity-45 disabled:cursor-not-allowed active:scale-[0.98] transition-all flex items-center justify-between gap-2 sm:gap-3'
              }
            >
              <span className="truncate">{mode === 'pos' ? 'Agregar a Comanda' : 'Agregar a la Orden'}</span>
              <span className="font-mono font-black tracking-tight tabular-nums shrink-0">
                S/ {totalPrice.toFixed(2)}
              </span>
            </button>
          </div>
        </div>
      )}
    </dialog>
  );
};
