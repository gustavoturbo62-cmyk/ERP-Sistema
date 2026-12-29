import React, { useEffect, useMemo, useState } from 'react';
import {
  Check,
  ChevronDown,
  ClipboardPaste,
  Edit2,
  Eye,
  EyeOff,
  FileImage,
  Gift,
  Image as ImageIcon,
  Layers,
  Package,
  Percent,
  Plus,
  Search,
  SlidersHorizontal,
  Sparkles,
  Trash2,
} from 'lucide-react';
import {
  Product,
  ProductCategoryItem,
  SubOptionChoice,
  SubOptionGroup,
} from '../../types/catalog';
import { useSettings } from '../../context/SettingsContext';
import { MediaGalleryModal } from '../media/MediaGalleryModal';

interface BulkOptionGroupsViewProps {
  products: Product[];
  categories: ProductCategoryItem[];
  primaryColor: string;
  onUpdateProduct: (product: Product) => void;
}

interface AggregatedGroup {
  key: string;
  name: string;
  productIds: string[];
  optionCount: number;
  sampleGroup: SubOptionGroup;
}

interface AggregatedOption {
  key: string;
  name: string;
  productIds: string[];
  prices: number[];
  hiddenCount: number;
  visibleCount: number;
  sampleChoice: SubOptionChoice;
}

const normalizeKey = (value?: string) => (value || '').trim().toLowerCase();

const readSessionJson = <T,>(key: string): T | null => {
  try {
    const raw = sessionStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : null;
  } catch {
    return null;
  }
};

export const BulkOptionGroupsView: React.FC<BulkOptionGroupsViewProps> = ({
  products,
  categories,
  primaryColor,
  onUpdateProduct,
}) => {
  const { dispatchToast, openNoticeModal } = useSettings();

  const [groupSearch, setGroupSearch] = useState('');
  const [selectedGroupKey, setSelectedGroupKey] = useState<string | null>(null);
  const [activeSubTab, setActiveSubTab] = useState<'options' | 'settings' | 'products'>('options');
  const [selectedProductIds, setSelectedProductIds] = useState<Set<string>>(new Set());
  const [productCatFilter, setProductCatFilter] = useState<string>('all');
  const [productSearch, setProductSearch] = useState('');

  // Quick price edit map: optionKey -> input string
  const [quickPriceMap, setQuickPriceMap] = useState<Record<string, string>>({});

  // Mass price adjustment over all options in selected group
  const [bulkPriceMode, setBulkPriceMode] = useState<'fixed' | 'delta' | 'percent'>('delta');
  const [bulkPriceValue, setBulkPriceValue] = useState<string>('1');
  const [bulkPriceOnlyPositive, setBulkPriceOnlyPositive] = useState(true);

  // Full bulk edit drawer for a specific option
  const [editingOptionKey, setEditingOptionKey] = useState<string | null>(null);
  const [editDraft, setEditDraft] = useState<{
    name: string;
    description: string;
    priceDelta: string;
    imageUrl: string;
    applyPrice: boolean;
    applyDescription: boolean;
    applyImage: boolean;
    applyFlags: boolean;
    isIncluded: boolean;
    isDefault: boolean;
    isRecommended: boolean;
    isMultiple: boolean;
    hidePrice: boolean;
    hidden: boolean;
    freeQuantity: number;
    maxQuantity: number;
    subExtrasLimit: number;
  } | null>(null);

  // Add new option to selected group across selected products
  const [isAddingOption, setIsAddingOption] = useState(false);
  const [newOptName, setNewOptName] = useState('');
  const [newOptPrice, setNewOptPrice] = useState<string>('0');
  const [newOptDesc, setNewOptDesc] = useState('');
  const [newOptImage, setNewOptImage] = useState('');
  const [newOptIncluded, setNewOptIncluded] = useState(false);
  const [newOptDefault, setNewOptDefault] = useState(false);
  const [newOptRecommended, setNewOptRecommended] = useState(false);
  const [newOptMultiple, setNewOptMultiple] = useState(false);
  const [newOptHidePrice, setNewOptHidePrice] = useState(false);
  const [newOptHidden, setNewOptHidden] = useState(false);
  const [newOptFreeQty, setNewOptFreeQty] = useState(0);
  const [newOptMaxQty, setNewOptMaxQty] = useState(0);
  const [newOptSubExtrasLimit, setNewOptSubExtrasLimit] = useState(0);
  const [skipIfOptionExists, setSkipIfOptionExists] = useState(true);

  // Group settings bulk form
  const [groupSettingsDraft, setGroupSettingsDraft] = useState<{
    name: string;
    maxSelection: number;
    required: boolean;
    openByDefault: boolean;
    layoutVisual: 'list' | 'grid' | 'pills';
    accordionStyle: 'standard' | 'collapsible';
  } | null>(null);

  // Push group to products that don't have it yet / create new group across products
  const [isCreateGroupOpen, setIsCreateGroupOpen] = useState(false);
  const [newGroupName, setNewGroupName] = useState('');
  const [newGroupMaxSel, setNewGroupMaxSel] = useState(1);
  const [newGroupRequired, setNewGroupRequired] = useState(false);
  const [newGroupTargetProductIds, setNewGroupTargetProductIds] = useState<Set<string>>(new Set());
  const [newGroupCatFilter, setNewGroupCatFilter] = useState<string>('all');
  const [addExistingGroupTargetIds, setAddExistingGroupTargetIds] = useState<Set<string>>(new Set());

  // Media picker
  const [mediaPicker, setMediaPicker] = useState<{
    isOpen: boolean;
    title: string;
    onSelect: (url: string) => void;
  }>({ isOpen: false, title: 'Galería de Medios', onSelect: () => {} });

  // Copied items from sessionStorage (shared with ProductCatalogView)
  const copiedChoiceSession = readSessionJson<{ choice: SubOptionChoice }>('kh_copied_suboption_choice_v1');
  const copiedGroupSession = readSessionJson<SubOptionGroup>('kh_copied_suboption_group_v1');

  const categoryLabelMap = useMemo(() => {
    const map = new Map<string, string>();
    for (const c of categories) {
      map.set(c.id, c.name);
    }
    return map;
  }, [categories]);

  // 1. Discover all unique groups across catalog
  const aggregatedGroups = useMemo<AggregatedGroup[]>(() => {
    const byKey = new Map<string, { name: string; productIds: Set<string>; optionKeys: Set<string>; sample: SubOptionGroup }>();
    for (const p of products) {
      for (const g of p.subOptions || []) {
        const k = normalizeKey(g.name);
        if (!k) continue;
        let entry = byKey.get(k);
        if (!entry) {
          entry = { name: g.name.trim(), productIds: new Set(), optionKeys: new Set(), sample: g };
          byKey.set(k, entry);
        }
        entry.productIds.add(p.id);
        for (const c of g.choices || []) {
          const ck = normalizeKey(c.name);
          if (ck) entry.optionKeys.add(ck);
        }
      }
    }
    return Array.from(byKey.entries())
      .map(([key, v]) => ({
        key,
        name: v.name,
        productIds: Array.from(v.productIds),
        optionCount: v.optionKeys.size,
        sampleGroup: v.sample,
      }))
      .sort((a, b) => b.productIds.length - a.productIds.length || a.name.localeCompare(b.name));
  }, [products]);

  const filteredGroups = useMemo(() => {
    const q = normalizeKey(groupSearch);
    if (!q) return aggregatedGroups;
    return aggregatedGroups.filter((g) => normalizeKey(g.name).includes(q));
  }, [aggregatedGroups, groupSearch]);

  // Auto-select first group
  useEffect(() => {
    if (!selectedGroupKey && aggregatedGroups.length > 0) {
      setSelectedGroupKey(aggregatedGroups[0].key);
    } else if (selectedGroupKey && !aggregatedGroups.some((g) => g.key === selectedGroupKey)) {
      setSelectedGroupKey(aggregatedGroups[0]?.key || null);
    }
  }, [aggregatedGroups, selectedGroupKey]);

  const activeGroup = useMemo(
    () => aggregatedGroups.find((g) => g.key === selectedGroupKey) || null,
    [aggregatedGroups, selectedGroupKey]
  );

  // Products that have the selected group vs products that don't
  const productsWithGroup = useMemo(() => {
    if (!activeGroup) return [];
    const set = new Set(activeGroup.productIds);
    return products.filter((p) => set.has(p.id));
  }, [products, activeGroup]);

  const productsWithoutGroup = useMemo(() => {
    if (!activeGroup) return [];
    const set = new Set(activeGroup.productIds);
    return products.filter((p) => !set.has(p.id));
  }, [products, activeGroup]);

  // Sync selectedProductIds & groupSettingsDraft when switching selected group
  useEffect(() => {
    if (!activeGroup) {
      setSelectedProductIds(new Set());
      setGroupSettingsDraft(null);
      return;
    }
    setSelectedProductIds(new Set(activeGroup.productIds));
    setAddExistingGroupTargetIds(new Set());
    setEditingOptionKey(null);
    setEditDraft(null);
    setGroupSettingsDraft({
      name: activeGroup.sampleGroup.name || activeGroup.name,
      maxSelection: activeGroup.sampleGroup.maxSelection ?? 1,
      required: Boolean(activeGroup.sampleGroup.required),
      openByDefault: activeGroup.sampleGroup.openByDefault ?? true,
      layoutVisual: activeGroup.sampleGroup.layoutVisual || 'list',
      accordionStyle: activeGroup.sampleGroup.accordionStyle || 'standard',
    });
  }, [activeGroup?.key]);

  // Target products = products with this group that are currently checked
  const targetProducts = useMemo(
    () => productsWithGroup.filter((p) => selectedProductIds.has(p.id)),
    [productsWithGroup, selectedProductIds]
  );

  // Aggregate options across targetProducts (or all productsWithGroup if none selected, for display)
  const aggregatedOptions = useMemo<AggregatedOption[]>(() => {
    if (!activeGroup) return [];
    const source = targetProducts.length > 0 ? targetProducts : productsWithGroup;
    const byKey = new Map<
      string,
      {
        name: string;
        productIds: Set<string>;
        prices: Set<number>;
        hiddenCount: number;
        visibleCount: number;
        sample: SubOptionChoice;
      }
    >();

    for (const p of source) {
      const matchingGroups = (p.subOptions || []).filter((g) => normalizeKey(g.name) === activeGroup.key);
      for (const g of matchingGroups) {
        for (const c of g.choices || []) {
          const ck = normalizeKey(c.name);
          if (!ck) continue;
          let entry = byKey.get(ck);
          if (!entry) {
            entry = {
              name: c.name.trim(),
              productIds: new Set(),
              prices: new Set(),
              hiddenCount: 0,
              visibleCount: 0,
              sample: c,
            };
            byKey.set(ck, entry);
          }
          entry.productIds.add(p.id);
          entry.prices.add(Number(c.priceDelta || 0));
          if (c.hidden) entry.hiddenCount += 1;
          else entry.visibleCount += 1;
        }
      }
    }

    return Array.from(byKey.entries())
      .map(([key, v]) => ({
        key,
        name: v.name,
        productIds: Array.from(v.productIds),
        prices: Array.from(v.prices).sort((a, b) => a - b),
        hiddenCount: v.hiddenCount,
        visibleCount: v.visibleCount,
        sampleChoice: v.sample,
      }))
      .sort((a, b) => b.productIds.length - a.productIds.length || a.name.localeCompare(b.name));
  }, [activeGroup, targetProducts, productsWithGroup]);

  // Helper to apply mutation to matching groups in targetProducts
  const mutateTargetProducts = (
    mutator: (group: SubOptionGroup, product: Product) => { group: SubOptionGroup | null; changed: boolean }
  ): number => {
    if (!activeGroup || targetProducts.length === 0) return 0;
    let updatedCount = 0;
    for (const prod of targetProducts) {
      let prodChanged = false;
      const nextGroups: SubOptionGroup[] = [];
      for (const g of prod.subOptions || []) {
        if (normalizeKey(g.name) === activeGroup.key) {
          const res = mutator(g, prod);
          if (res.changed) prodChanged = true;
          if (res.group !== null) nextGroups.push(res.group);
        } else {
          nextGroups.push(g);
        }
      }
      if (prodChanged) {
        onUpdateProduct({ ...prod, subOptions: nextGroups });
        updatedCount += 1;
      }
    }
    return updatedCount;
  };

  // --- ACTIONS ---

  const handleQuickPriceApply = (opt: AggregatedOption) => {
    const raw = quickPriceMap[opt.key];
    if (raw === undefined || raw.trim() === '') return;
    const parsed = parseFloat(raw);
    if (Number.isNaN(parsed) || parsed < 0) {
      dispatchToast('Precio inválido', 'Ingresa un monto numérico válido mayor o igual a 0.', 'warning');
      return;
    }
    const count = mutateTargetProducts((g) => {
      let changed = false;
      const choices = (g.choices || []).map((c) => {
        if (normalizeKey(c.name) === opt.key && c.priceDelta !== parsed) {
          changed = true;
          return { ...c, priceDelta: parsed };
        }
        return c;
      });
      return { group: { ...g, choices }, changed };
    });
    dispatchToast(
      'Precio actualizado masivamente',
      `"${opt.name}" ahora cuesta S/ ${parsed.toFixed(2)} en ${count} producto(s).`,
      'success'
    );
  };

  const handleToggleOptionHiddenBulk = (opt: AggregatedOption) => {
    const shouldHide = opt.visibleCount > 0;
    const count = mutateTargetProducts((g) => {
      let changed = false;
      const choices = (g.choices || []).map((c) => {
        if (normalizeKey(c.name) === opt.key && Boolean(c.hidden) !== shouldHide) {
          changed = true;
          return { ...c, hidden: shouldHide };
        }
        return c;
      });
      return { group: { ...g, choices }, changed };
    });
    dispatchToast(
      shouldHide ? 'Opción ocultada masivamente' : 'Opción visible masivamente',
      `"${opt.name}" se ${shouldHide ? 'ocultó' : 'mostró'} en ${count} producto(s).`,
      'success'
    );
  };

  const handleDeleteOptionBulk = (opt: AggregatedOption) => {
    openNoticeModal({
      title: `Eliminar "${opt.name}" del grupo`,
      message: `Se eliminará la opción "${opt.name}" del grupo "${activeGroup?.name}" en ${targetProducts.length} producto(s) seleccionados. Esta acción no afecta otros grupos.`,
      tone: 'danger',
      confirmLabel: 'Sí, eliminar masivamente',
      cancelLabel: 'Cancelar',
      onConfirm: () => {
        const count = mutateTargetProducts((g) => {
          const before = (g.choices || []).length;
          const choices = (g.choices || []).filter((c) => normalizeKey(c.name) !== opt.key);
          return { group: { ...g, choices }, changed: choices.length !== before };
        });
        if (editingOptionKey === opt.key) {
          setEditingOptionKey(null);
          setEditDraft(null);
        }
        dispatchToast(
          'Opción eliminada masivamente',
          `Se eliminó "${opt.name}" de ${count} producto(s).`,
          'info'
        );
      },
    });
  };

  const handleStartFullEditOption = (opt: AggregatedOption) => {
    if (editingOptionKey === opt.key) {
      setEditingOptionKey(null);
      setEditDraft(null);
      return;
    }
    const s = opt.sampleChoice;
    setEditingOptionKey(opt.key);
    setEditDraft({
      name: s.name || opt.name,
      description: s.description || '',
      priceDelta: String(s.priceDelta ?? 0),
      imageUrl: s.imageUrl || '',
      applyPrice: true,
      applyDescription: false,
      applyImage: false,
      applyFlags: false,
      isIncluded: Boolean(s.isIncluded),
      isDefault: Boolean(s.isDefault),
      isRecommended: Boolean(s.isRecommended),
      isMultiple: Boolean(s.isMultiple),
      hidePrice: Boolean(s.hidePrice),
      hidden: Boolean(s.hidden),
      freeQuantity: s.freeQuantity ?? 0,
      maxQuantity: s.maxQuantity ?? 0,
      subExtrasLimit: s.subExtrasLimit ?? 0,
    });
  };

  const handleSaveFullEditOption = (opt: AggregatedOption) => {
    if (!editDraft) return;
    const cleanName = editDraft.name.trim();
    if (!cleanName) {
      dispatchToast('Nombre requerido', 'La opción debe tener un nombre.', 'warning');
      return;
    }
    const parsedPrice = parseFloat(editDraft.priceDelta);
    if (editDraft.applyPrice && (Number.isNaN(parsedPrice) || parsedPrice < 0)) {
      dispatchToast('Precio inválido', 'Ingresa un precio válido.', 'warning');
      return;
    }

    const count = mutateTargetProducts((g) => {
      let changed = false;
      const choices = (g.choices || []).map((c) => {
        if (normalizeKey(c.name) !== opt.key) return c;
        changed = true;
        return {
          ...c,
          name: cleanName,
          ...(editDraft.applyPrice ? { priceDelta: parsedPrice } : {}),
          ...(editDraft.applyDescription ? { description: editDraft.description } : {}),
          ...(editDraft.applyImage ? { imageUrl: editDraft.imageUrl } : {}),
          ...(editDraft.applyFlags
            ? {
                isIncluded: editDraft.isIncluded,
                isDefault: editDraft.isDefault,
                isRecommended: editDraft.isRecommended,
                isMultiple: editDraft.isMultiple,
                hidePrice: editDraft.hidePrice,
                hidden: editDraft.hidden,
                freeQuantity: editDraft.freeQuantity,
                maxQuantity: editDraft.maxQuantity,
                subExtrasLimit: editDraft.subExtrasLimit,
              }
            : {}),
        };
      });
      return { group: { ...g, choices }, changed };
    });

    setEditingOptionKey(null);
    setEditDraft(null);
    dispatchToast(
      'Cambios aplicados masivamente',
      `Se actualizó "${cleanName}" en ${count} producto(s).`,
      'success'
    );
  };

  const handleBulkPriceAdjustmentAllOptions = () => {
    const val = parseFloat(bulkPriceValue);
    if (Number.isNaN(val)) {
      dispatchToast('Valor inválido', 'Ingresa un número válido para ajustar los precios.', 'warning');
      return;
    }
    const modeLabel =
      bulkPriceMode === 'fixed'
        ? `fijar en S/ ${val.toFixed(2)}`
        : bulkPriceMode === 'delta'
        ? `${val >= 0 ? 'sumar' : 'restar'} S/ ${Math.abs(val).toFixed(2)}`
        : `${val >= 0 ? 'subir' : 'bajar'} ${Math.abs(val)}%`;

    openNoticeModal({
      title: 'Confirmar ajuste masivo de precios',
      message: `Vas a ${modeLabel} en ${bulkPriceOnlyPositive ? 'las opciones con precio mayor a S/ 0' : 'TODAS las opciones'} del grupo "${activeGroup?.name}" en ${targetProducts.length} producto(s).`,
      tone: 'warning',
      confirmLabel: 'Aplicar ajuste',
      cancelLabel: 'Cancelar',
      onConfirm: () => {
        const count = mutateTargetProducts((g) => {
          let changed = false;
          const choices = (g.choices || []).map((c) => {
            const cur = Number(c.priceDelta || 0);
            if (bulkPriceOnlyPositive && cur <= 0) return c;
            let nextPrice = cur;
            if (bulkPriceMode === 'fixed') nextPrice = Math.max(0, val);
            else if (bulkPriceMode === 'delta') nextPrice = Math.max(0, cur + val);
            else nextPrice = Math.max(0, cur * (1 + val / 100));
            nextPrice = Math.round(nextPrice * 100) / 100;
            if (nextPrice !== cur) {
              changed = true;
              return { ...c, priceDelta: nextPrice };
            }
            return c;
          });
          return { group: { ...g, choices }, changed };
        });
        dispatchToast(
          'Precios actualizados',
          `Se ajustaron los precios del grupo "${activeGroup?.name}" en ${count} producto(s).`,
          'success'
        );
      },
    });
  };

  const handleAddOptionToGroupBulk = (sourceChoice?: SubOptionChoice) => {
    const cleanName = sourceChoice ? sourceChoice.name.trim() : newOptName.trim();
    if (!cleanName) {
      dispatchToast('Nombre requerido', 'Ingresa el nombre de la nueva opción.', 'warning');
      return;
    }
    const parsedPrice = sourceChoice ? Number(sourceChoice.priceDelta || 0) : parseFloat(newOptPrice) || 0;
    const baseStamp = Date.now();
    let idx = 0;

    const count = mutateTargetProducts((g) => {
      if (skipIfOptionExists && (g.choices || []).some((c) => normalizeKey(c.name) === normalizeKey(cleanName))) {
        return { group: g, changed: false };
      }
      idx += 1;
      const stamp = `${baseStamp}-${idx}-${Math.random().toString(36).slice(2, 5)}`;
      const created: SubOptionChoice = sourceChoice
        ? {
            ...JSON.parse(JSON.stringify(sourceChoice)),
            id: `ch-${stamp}`,
            nestedChoices: (sourceChoice.nestedChoices || []).map((n, nIdx) => ({
              ...JSON.parse(JSON.stringify(n)),
              id: `nest-${stamp}-${nIdx}`,
            })),
          }
        : {
            id: `ch-${stamp}`,
            name: cleanName,
            description: newOptDesc.trim(),
            priceDelta: Math.max(0, parsedPrice),
            imageUrl: newOptImage.trim(),
            isIncluded: newOptIncluded,
            isDefault: newOptDefault,
            isRecommended: newOptRecommended,
            isMultiple: newOptMultiple,
            hidePrice: newOptHidePrice,
            hidden: newOptHidden,
            storePricesEnabled: false,
            freeQuantity: newOptFreeQty,
            maxQuantity: newOptMaxQty,
            subExtrasLimit: newOptSubExtrasLimit,
            nestedChoices: [],
          };
      return { group: { ...g, choices: [...(g.choices || []), created] }, changed: true };
    });

    if (!sourceChoice) {
      setNewOptName('');
      setNewOptPrice('0');
      setNewOptDesc('');
      setNewOptImage('');
      setNewOptIncluded(false);
      setNewOptDefault(false);
      setNewOptRecommended(false);
      setNewOptMultiple(false);
      setNewOptHidePrice(false);
      setNewOptHidden(false);
      setNewOptFreeQty(0);
      setNewOptMaxQty(0);
      setNewOptSubExtrasLimit(0);
      setIsAddingOption(false);
    }

    dispatchToast(
      count > 0 ? 'Opción agregada masivamente' : 'Sin cambios',
      count > 0
        ? `Se agregó "${cleanName}" en ${count} producto(s).`
        : `Todos los productos seleccionados ya tenían "${cleanName}".`,
      count > 0 ? 'success' : 'info'
    );
  };

  const handleSaveGroupSettingsBulk = () => {
    if (!groupSettingsDraft || !activeGroup) return;
    const cleanName = groupSettingsDraft.name.trim();
    if (!cleanName) {
      dispatchToast('Nombre requerido', 'El grupo debe tener un nombre.', 'warning');
      return;
    }
    const count = mutateTargetProducts((g) => ({
      group: {
        ...g,
        name: cleanName,
        maxSelection: groupSettingsDraft.maxSelection,
        required: groupSettingsDraft.required,
        openByDefault: groupSettingsDraft.openByDefault,
        layoutVisual: groupSettingsDraft.layoutVisual,
        accordionStyle: groupSettingsDraft.accordionStyle,
      },
      changed: true,
    }));
    setSelectedGroupKey(normalizeKey(cleanName));
    dispatchToast(
      'Ajustes del grupo actualizados',
      `Se aplicó la configuración de "${cleanName}" en ${count} producto(s).`,
      'success'
    );
  };

  const handleDeleteGroupBulk = () => {
    if (!activeGroup) return;
    openNoticeModal({
      title: `Eliminar grupo "${activeGroup.name}"`,
      message: `Se eliminará completamente el grupo "${activeGroup.name}" y todas sus opciones de ${targetProducts.length} producto(s) seleccionados.`,
      tone: 'danger',
      confirmLabel: 'Sí, eliminar grupo',
      cancelLabel: 'Cancelar',
      onConfirm: () => {
        const count = mutateTargetProducts(() => ({ group: null, changed: true }));
        dispatchToast(
          'Grupo eliminado masivamente',
          `Se quitó "${activeGroup.name}" de ${count} producto(s).`,
          'info'
        );
      },
    });
  };

  const handleAddActiveGroupToOtherProducts = () => {
    if (!activeGroup || addExistingGroupTargetIds.size === 0) return;
    const baseStamp = Date.now();
    let count = 0;
    for (const prod of productsWithoutGroup) {
      if (!addExistingGroupTargetIds.has(prod.id)) continue;
      count += 1;
      const stamp = `${baseStamp}-${count}-${Math.random().toString(36).slice(2, 5)}`;
      const clonedGroup: SubOptionGroup = {
        ...JSON.parse(JSON.stringify(activeGroup.sampleGroup)),
        id: `grp-${stamp}`,
        choices: (activeGroup.sampleGroup.choices || []).map((c, cIdx) => ({
          ...JSON.parse(JSON.stringify(c)),
          id: `ch-${stamp}-${cIdx}`,
          nestedChoices: (c.nestedChoices || []).map((n, nIdx) => ({
            ...JSON.parse(JSON.stringify(n)),
            id: `nest-${stamp}-${cIdx}-${nIdx}`,
          })),
        })),
      };
      onUpdateProduct({
        ...prod,
        subOptions: [...(prod.subOptions || []), clonedGroup],
      });
    }
    setAddExistingGroupTargetIds(new Set());
    dispatchToast(
      'Grupo agregado a productos',
      `Se copió "${activeGroup.name}" en ${count} producto(s) nuevos.`,
      'success'
    );
  };

  const handleCreateOrPasteGroupToProducts = (templateGroup?: SubOptionGroup) => {
    const cleanName = templateGroup ? templateGroup.name.trim() : newGroupName.trim();
    if (!cleanName) {
      dispatchToast('Nombre requerido', 'Ingresa un nombre para el nuevo grupo.', 'warning');
      return;
    }
    if (newGroupTargetProductIds.size === 0) {
      dispatchToast('Selecciona productos', 'Marca al menos un producto destino.', 'warning');
      return;
    }
    const baseStamp = Date.now();
    let count = 0;
    for (const prod of products) {
      if (!newGroupTargetProductIds.has(prod.id)) continue;
      count += 1;
      const stamp = `${baseStamp}-${count}-${Math.random().toString(36).slice(2, 5)}`;
      const created: SubOptionGroup = templateGroup
        ? {
            ...JSON.parse(JSON.stringify(templateGroup)),
            id: `grp-${stamp}`,
            choices: (templateGroup.choices || []).map((c, cIdx) => ({
              ...JSON.parse(JSON.stringify(c)),
              id: `ch-${stamp}-${cIdx}`,
              nestedChoices: (c.nestedChoices || []).map((n, nIdx) => ({
                ...JSON.parse(JSON.stringify(n)),
                id: `nest-${stamp}-${cIdx}-${nIdx}`,
              })),
            })),
          }
        : {
            id: `grp-${stamp}`,
            name: cleanName,
            enabled: true,
            required: newGroupRequired,
            maxSelection: newGroupMaxSel,
            openByDefault: true,
            layoutVisual: 'list',
            accordionStyle: 'standard',
            choices: [],
          };
      onUpdateProduct({
        ...prod,
        subOptions: [...(prod.subOptions || []), created],
      });
    }
    setIsCreateGroupOpen(false);
    setNewGroupName('');
    setNewGroupTargetProductIds(new Set());
    setSelectedGroupKey(normalizeKey(cleanName));
    dispatchToast(
      'Grupo creado masivamente',
      `Se agregó "${cleanName}" a ${count} producto(s).`,
      'success'
    );
  };

  const filteredProductsWithGroup = useMemo(() => {
    const q = normalizeKey(productSearch);
    return productsWithGroup.filter((p) => {
      if (productCatFilter !== 'all' && p.category !== productCatFilter) return false;
      if (q && !normalizeKey(p.name).includes(q)) return false;
      return true;
    });
  }, [productsWithGroup, productCatFilter, productSearch]);

  const filteredNewGroupProducts = useMemo(() => {
    return products.filter((p) => newGroupCatFilter === 'all' || p.category === newGroupCatFilter);
  }, [products, newGroupCatFilter]);

  return (
    <div className="space-y-4">
      {/* Header Banner */}
      <div className="p-4 sm:p-5 rounded-3xl bg-white dark:bg-zinc-900 border border-zinc-200/80 dark:border-zinc-800 shadow-xs flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-start gap-3">
          <div
            className="w-10 h-10 rounded-2xl flex items-center justify-center text-white shrink-0 shadow-xs"
            style={{ backgroundColor: primaryColor }}
          >
            <Layers className="w-5 h-5" />
          </div>
          <div>
            <h2 className="text-sm sm:text-base font-black text-zinc-950 dark:text-white">
              Editor Masivo de Grupos y Opciones
            </h2>
            <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5">
              Cambia precios, agrega opciones, oculta o edita cualquier grupo en varios productos a la vez sin entrar uno por uno.
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={() => setIsCreateGroupOpen((v) => !v)}
          className="h-10 px-4 rounded-full text-white text-xs font-bold inline-flex items-center justify-center gap-1.5 shadow-xs hover:opacity-95 transition-opacity whitespace-nowrap shrink-0"
          style={{ backgroundColor: primaryColor }}
        >
          <Plus className="w-4 h-4" />
          <span>{isCreateGroupOpen ? 'Cerrar creador' : 'Agregar grupo a productos'}</span>
        </button>
      </div>

      {/* Create / Paste Group Mass Drawer */}
      {isCreateGroupOpen && (
        <div className="p-4 sm:p-5 rounded-3xl bg-white dark:bg-zinc-900 border-2 border-brand-500/40 shadow-md space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-xs sm:text-sm font-black text-zinc-950 dark:text-white flex items-center gap-1.5">
              <Sparkles className="w-4 h-4 text-brand-500" />
              Agregar grupo masivamente a múltiples productos
            </h3>
            {copiedGroupSession && (
              <button
                type="button"
                onClick={() => handleCreateOrPasteGroupToProducts(copiedGroupSession)}
                className="h-9 px-3.5 rounded-full bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
              >
                <ClipboardPaste className="w-3.5 h-3.5" />
                <span>Pegar &quot;{copiedGroupSession.name}&quot; ({copiedGroupSession.choices.length} opcs.) en marcados</span>
              </button>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
            <div className="sm:col-span-2">
              <label className="text-[11px] font-bold text-zinc-600 dark:text-zinc-400 block mb-1">
                Nombre del nuevo grupo
              </label>
              <input
                type="text"
                value={newGroupName}
                onChange={(e) => setNewGroupName(e.target.value)}
                placeholder="Ej. Elige tu Bebida, Bordes Especiales..."
                className="w-full h-10 px-3.5 rounded-2xl bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 text-xs font-semibold text-zinc-900 dark:text-white"
              />
            </div>
            <div>
              <label className="text-[11px] font-bold text-zinc-600 dark:text-zinc-400 block mb-1">
                Máx. selección
              </label>
              <input
                type="number"
                min={0}
                value={newGroupMaxSel}
                onChange={(e) => setNewGroupMaxSel(parseInt(e.target.value) || 0)}
                className="w-full h-10 px-3.5 rounded-2xl bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 text-xs font-bold text-zinc-900 dark:text-white"
              />
            </div>
            <div className="flex items-end">
              <label className="h-10 px-3.5 w-full rounded-2xl bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 flex items-center gap-2 cursor-pointer text-xs font-bold text-zinc-800 dark:text-zinc-200">
                <input
                  type="checkbox"
                  checked={newGroupRequired}
                  onChange={(e) => setNewGroupRequired(e.target.checked)}
                  className="w-4 h-4 accent-rose-600"
                />
                <span>Requerido</span>
              </label>
            </div>
          </div>

          <div className="space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <span className="text-xs font-bold text-zinc-700 dark:text-zinc-300">
                  Productos destino ({newGroupTargetProductIds.size} seleccionados)
                </span>
                <div className="relative">
                  <select
                    value={newGroupCatFilter}
                    onChange={(e) => setNewGroupCatFilter(e.target.value)}
                    className="h-9 pl-3 pr-8 rounded-full appearance-none bg-zinc-100 dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 text-xs font-semibold text-zinc-800 dark:text-zinc-200 focus:outline-none focus:ring-2 focus:ring-brand-500/20"
                  >
                    <option value="all" className="bg-white dark:bg-zinc-900">Todas las categorías</option>
                    {categories.map((c) => (
                      <option key={c.id} value={c.id} className="bg-white dark:bg-zinc-900">
                        {c.name}
                      </option>
                    ))}
                  </select>
                  <ChevronDown className="w-3.5 h-3.5 text-zinc-500 absolute right-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                </div>
              </div>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() =>
                    setNewGroupTargetProductIds(new Set(filteredNewGroupProducts.map((p) => p.id)))
                  }
                  className="px-2.5 py-1 rounded-full bg-zinc-100 dark:bg-zinc-800 text-[11px] font-bold text-zinc-700 dark:text-zinc-300 hover:bg-zinc-200 dark:hover:bg-zinc-700"
                >
                  Marcar visibles
                </button>
                <button
                  type="button"
                  onClick={() => setNewGroupTargetProductIds(new Set())}
                  className="px-2.5 py-1 rounded-full bg-zinc-100 dark:bg-zinc-800 text-[11px] font-bold text-zinc-700 dark:text-zinc-300 hover:bg-zinc-200 dark:hover:bg-zinc-700"
                >
                  Limpiar
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2 max-h-48 overflow-y-auto p-1">
              {filteredNewGroupProducts.map((p) => {
                const checked = newGroupTargetProductIds.has(p.id);
                return (
                  <label
                    key={p.id}
                    className={`flex items-center gap-2 p-2 rounded-xl border cursor-pointer transition-colors text-xs ${
                      checked
                        ? 'bg-brand-500/10 border-brand-500/50 text-zinc-950 dark:text-white font-bold'
                        : 'bg-zinc-50 dark:bg-zinc-950 border-zinc-200 dark:border-zinc-800 text-zinc-700 dark:text-zinc-300'
                    }`}
                  >
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() => {
                        const next = new Set(newGroupTargetProductIds);
                        if (checked) next.delete(p.id);
                        else next.add(p.id);
                        setNewGroupTargetProductIds(next);
                      }}
                      className="w-4 h-4 accent-rose-600 shrink-0"
                    />
                    <span className="truncate">{p.name}</span>
                  </label>
                );
              })}
            </div>
          </div>

          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setIsCreateGroupOpen(false)}
              className="h-10 px-4 rounded-full border border-zinc-200 dark:border-zinc-700 text-xs font-bold text-zinc-700 dark:text-zinc-300 whitespace-nowrap shrink-0"
            >
              Cancelar
            </button>
            <button
              type="button"
              onClick={() => handleCreateOrPasteGroupToProducts()}
              className="h-10 px-5 rounded-full text-white text-xs font-bold whitespace-nowrap shrink-0 shadow-xs"
              style={{ backgroundColor: primaryColor }}
            >
              Crear grupo en {newGroupTargetProductIds.size} producto(s)
            </button>
          </div>
        </div>
      )}

      {/* Main 2-Column Workspace */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
        {/* Left Sidebar: Discovered Groups */}
        <aside className="lg:col-span-4 rounded-3xl bg-white dark:bg-zinc-900 border border-zinc-200/80 dark:border-zinc-800 p-4 space-y-3 shadow-xs">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-black uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
              Grupos en tu catálogo ({aggregatedGroups.length})
            </span>
          </div>

          <div className="relative">
            <Search className="w-3.5 h-3.5 text-zinc-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={groupSearch}
              onChange={(e) => setGroupSearch(e.target.value)}
              placeholder="Buscar grupo..."
              className="w-full h-10 pl-9 pr-3.5 rounded-full bg-zinc-100 dark:bg-zinc-950 border border-transparent focus:border-zinc-300 dark:focus:border-zinc-700 text-xs text-zinc-900 dark:text-white focus:outline-none"
            />
          </div>

          {filteredGroups.length === 0 ? (
            <div className="p-6 text-center rounded-2xl border border-dashed border-zinc-200 dark:border-zinc-800">
              <SlidersHorizontal className="w-6 h-6 text-zinc-400 mx-auto mb-1.5" />
              <p className="text-xs font-semibold text-zinc-600 dark:text-zinc-400">
                No se encontraron grupos
              </p>
            </div>
          ) : (
            <div className="space-y-1.5 max-h-[600px] overflow-y-auto pr-1">
              {filteredGroups.map((g) => {
                const active = activeGroup?.key === g.key;
                return (
                  <button
                    key={g.key}
                    type="button"
                    onClick={() => setSelectedGroupKey(g.key)}
                    className={`w-full text-left p-3 rounded-2xl border transition-all flex items-center justify-between gap-2 ${
                      active
                        ? 'bg-zinc-950 dark:bg-white text-white dark:text-zinc-950 border-transparent shadow-sm'
                        : 'bg-zinc-50/70 dark:bg-zinc-950/50 border-zinc-200/80 dark:border-zinc-800 text-zinc-900 dark:text-white hover:border-zinc-300 dark:hover:border-zinc-700'
                    }`}
                  >
                    <div className="min-w-0">
                      <p className="text-xs font-black truncate">{g.name}</p>
                      <p
                        className={`text-[11px] mt-0.5 ${
                          active ? 'text-white/75 dark:text-zinc-600' : 'text-zinc-500 dark:text-zinc-400'
                        }`}
                      >
                        {g.optionCount} {g.optionCount === 1 ? 'opción' : 'opciones'}
                      </p>
                    </div>
                    <span
                      className={`px-2.5 py-1 rounded-full text-[10px] font-black whitespace-nowrap shrink-0 ${
                        active
                          ? 'bg-white/20 dark:bg-zinc-900/15 text-white dark:text-zinc-950'
                          : 'bg-white dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 text-zinc-700 dark:text-zinc-300'
                      }`}
                    >
                      {g.productIds.length} prod.
                    </span>
                  </button>
                );
              })}
            </div>
          )}
        </aside>

        {/* Right Panel: Bulk Operations for Selected Group */}
        <div className="lg:col-span-8 space-y-4">
          {!activeGroup ? (
            <div className="p-10 text-center rounded-3xl bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800">
              <Layers className="w-8 h-8 text-zinc-400 mx-auto mb-2" />
              <p className="text-sm font-bold text-zinc-700 dark:text-zinc-300">
                Selecciona un grupo de la izquierda para editarlo masivamente
              </p>
            </div>
          ) : (
            <div className="rounded-3xl bg-white dark:bg-zinc-900 border border-zinc-200/80 dark:border-zinc-800 shadow-xs overflow-hidden">
              {/* Group Top Bar + Sub-tabs */}
              <div className="p-4 sm:p-5 border-b border-zinc-200 dark:border-zinc-800 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h3 className="text-base font-black text-zinc-950 dark:text-white">
                      {activeGroup.name}
                    </h3>
                    <p className="text-xs text-zinc-500 dark:text-zinc-400">
                      Aplicando cambios en{' '}
                      <strong className="text-zinc-900 dark:text-white">
                        {targetProducts.length} de {productsWithGroup.length}
                      </strong>{' '}
                      producto(s) que tienen este grupo.
                    </p>
                  </div>

                  <div className="inline-flex p-1 rounded-full bg-zinc-100 dark:bg-zinc-950 border border-zinc-200/80 dark:border-zinc-800">
                    {(
                      [
                        { id: 'options', label: `Opciones (${aggregatedOptions.length})` },
                        { id: 'settings', label: 'Ajustes del grupo' },
                        { id: 'products', label: `Productos (${productsWithGroup.length})` },
                      ] as const
                    ).map((t) => (
                      <button
                        key={t.id}
                        type="button"
                        onClick={() => setActiveSubTab(t.id)}
                        className={`px-3.5 py-1.5 rounded-full text-xs font-bold transition-all whitespace-nowrap ${
                          activeSubTab === t.id
                            ? 'bg-white dark:bg-zinc-800 text-zinc-950 dark:text-white shadow-xs'
                            : 'text-zinc-500 dark:text-zinc-400 hover:text-zinc-800 dark:hover:text-zinc-200'
                        }`}
                      >
                        {t.label}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              {/* SUB-TAB 1: OPTIONS */}
              {activeSubTab === 'options' && (
                <div className="p-4 sm:p-5 space-y-4">
                  {/* Toolbar: Mass price adjustment + Add Option */}
                  <div className="p-3.5 rounded-2xl bg-zinc-50 dark:bg-zinc-950/60 border border-zinc-200/80 dark:border-zinc-800 flex flex-wrap items-center justify-between gap-3">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-xs font-black text-zinc-800 dark:text-zinc-200 flex items-center gap-1">
                        <Percent className="w-3.5 h-3.5 text-brand-500" />
                        Ajuste masivo:
                      </span>
                      <div className="relative">
                        <select
                          value={bulkPriceMode}
                          onChange={(e) => setBulkPriceMode(e.target.value as 'fixed' | 'delta' | 'percent')}
                          className="h-9 pl-3 pr-8 rounded-full appearance-none bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-700 text-xs font-bold text-zinc-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-brand-500/20"
                        >
                          <option value="delta" className="bg-white dark:bg-zinc-900">Sumar / Restar (S/)</option>
                          <option value="percent" className="bg-white dark:bg-zinc-900">Subir / Bajar (%)</option>
                          <option value="fixed" className="bg-white dark:bg-zinc-900">Fijar precio (S/)</option>
                        </select>
                        <ChevronDown className="w-3.5 h-3.5 text-zinc-500 absolute right-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                      </div>
                      <input
                        type="number"
                        step="0.5"
                        value={bulkPriceValue}
                        onChange={(e) => setBulkPriceValue(e.target.value)}
                        className="w-20 h-9 px-3 rounded-full bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-700 text-xs font-black text-center text-zinc-900 dark:text-white"
                      />
                      <label className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-zinc-600 dark:text-zinc-400 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={bulkPriceOnlyPositive}
                          onChange={(e) => setBulkPriceOnlyPositive(e.target.checked)}
                          className="w-3.5 h-3.5 accent-rose-600"
                        />
                        <span>Solo precio &gt; 0</span>
                      </label>
                      <button
                        type="button"
                        disabled={targetProducts.length === 0}
                        onClick={handleBulkPriceAdjustmentAllOptions}
                        className="h-9 px-3.5 rounded-full bg-zinc-900 dark:bg-white text-white dark:text-zinc-950 text-xs font-bold hover:opacity-90 disabled:opacity-40 whitespace-nowrap shrink-0"
                      >
                        Aplicar a todas
                      </button>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      {copiedChoiceSession?.choice && (
                        <button
                          type="button"
                          disabled={targetProducts.length === 0}
                          onClick={() => handleAddOptionToGroupBulk(copiedChoiceSession.choice)}
                          className="h-9 px-3.5 rounded-full bg-amber-50 dark:bg-amber-950/35 border border-amber-300 dark:border-amber-700/70 text-amber-800 dark:text-amber-300 hover:bg-amber-100 text-xs font-bold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 disabled:opacity-40"
                        >
                          <ClipboardPaste className="w-3.5 h-3.5" />
                          <span>Pegar &quot;{copiedChoiceSession.choice.name || 'Opción'}&quot;</span>
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => setIsAddingOption((v) => !v)}
                        className="h-9 px-3.5 rounded-full text-white text-xs font-bold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 shadow-xs"
                        style={{ backgroundColor: primaryColor }}
                      >
                        <Plus className="w-3.5 h-3.5" />
                        <span>{isAddingOption ? 'Cerrar' : 'Agregar opción'}</span>
                      </button>
                    </div>
                  </div>

                  {/* Add New Option Inline Form */}
                  {isAddingOption && (
                    <div className="p-4 rounded-2xl border-2 border-dashed border-rose-400/60 bg-rose-50/30 dark:bg-rose-950/15 space-y-3">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-black text-rose-700 dark:text-rose-300">
                          Nueva opción para &quot;{activeGroup.name}&quot; en {targetProducts.length} producto(s)
                        </span>
                        <label className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-zinc-600 dark:text-zinc-300 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={skipIfOptionExists}
                            onChange={(e) => setSkipIfOptionExists(e.target.checked)}
                            className="w-3.5 h-3.5 accent-rose-600"
                          />
                          <span>No duplicar si ya existe</span>
                        </label>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5 items-center">
                        <div className="sm:col-span-5">
                          <input
                            type="text"
                            value={newOptName}
                            onChange={(e) => setNewOptName(e.target.value)}
                            placeholder="Nombre de la opción (ej. Inca Kola 1.5L)"
                            className="w-full h-10 px-3 rounded-xl bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-700 text-xs font-bold text-zinc-900 dark:text-white"
                          />
                        </div>
                        <div className="sm:col-span-2">
                          <div className="flex items-center gap-1 h-10 px-2.5 rounded-xl bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-700">
                            <span className="text-xs font-black text-zinc-500">S/</span>
                            <input
                              type="number"
                              step="0.5"
                              value={newOptPrice}
                              onChange={(e) => setNewOptPrice(e.target.value)}
                              className="w-full bg-transparent text-xs font-black text-brand-500 focus:outline-none"
                            />
                          </div>
                        </div>
                        <div className="sm:col-span-4">
                          <input
                            type="text"
                            value={newOptDesc}
                            onChange={(e) => setNewOptDesc(e.target.value)}
                            placeholder="Descripción breve (opcional)"
                            className="w-full h-10 px-3 rounded-xl bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-700 text-xs text-zinc-800 dark:text-zinc-200"
                          />
                        </div>
                        <div className="sm:col-span-1 flex justify-end">
                          <button
                            type="button"
                            onClick={() =>
                              setMediaPicker({
                                isOpen: true,
                                title: 'Imagen para nueva opción masiva',
                                onSelect: (url) => setNewOptImage(url),
                              })
                            }
                            className="w-10 h-10 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 overflow-hidden flex items-center justify-center text-zinc-500 hover:text-brand-600 shrink-0"
                            title="Elegir imagen desde galería"
                          >
                            {newOptImage ? (
                              <img src={newOptImage} alt="" className="w-full h-full object-cover" />
                            ) : (
                              <ImageIcon className="w-4 h-4" />
                            )}
                          </button>
                        </div>
                      </div>

                      {/* Feature Chips */}
                      <div className="flex flex-wrap items-center gap-2 text-xs">
                        {[
                          { label: 'Incluido', val: newOptIncluded, set: setNewOptIncluded },
                          { label: 'Preseleccionado', val: newOptDefault, set: setNewOptDefault },
                          { label: 'Recomendado', val: newOptRecommended, set: setNewOptRecommended },
                          { label: 'Múltiple', val: newOptMultiple, set: setNewOptMultiple },
                          { label: 'Ocultar $', val: newOptHidePrice, set: setNewOptHidePrice },
                          { label: 'Oculta', val: newOptHidden, set: setNewOptHidden },
                        ].map((chip) => (
                          <button
                            key={chip.label}
                            type="button"
                            onClick={() => chip.set(!chip.val)}
                            className={`px-3 py-1.5 rounded-xl border text-xs font-bold transition-colors ${
                              chip.val
                                ? 'bg-zinc-900 dark:bg-white text-white dark:text-zinc-950 border-transparent'
                                : 'bg-white dark:bg-zinc-900 border-zinc-200 dark:border-zinc-700 text-zinc-600 dark:text-zinc-400'
                            }`}
                          >
                            {chip.label}
                          </button>
                        ))}
                      </div>

                      <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                        <div className="flex flex-wrap items-center gap-2 text-xs">
                          <div className="flex items-center gap-1.5 px-2.5 py-1 rounded-xl bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-700">
                            <Gift className="w-3.5 h-3.5 text-emerald-500" />
                            <span className="font-bold text-zinc-500">Gratis:</span>
                            <input
                              type="number"
                              min={0}
                              value={newOptFreeQty}
                              onChange={(e) => setNewOptFreeQty(parseInt(e.target.value) || 0)}
                              className="w-10 bg-transparent text-center font-black"
                            />
                          </div>
                          <div className="flex items-center gap-1.5 px-2.5 py-1 rounded-xl bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-700">
                            <span className="font-bold text-zinc-500">Máx. Qty:</span>
                            <input
                              type="number"
                              min={0}
                              value={newOptMaxQty}
                              onChange={(e) => setNewOptMaxQty(parseInt(e.target.value) || 0)}
                              className="w-10 bg-transparent text-center font-black"
                            />
                          </div>
                          <div className="flex items-center gap-1.5 px-2.5 py-1 rounded-xl bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-700">
                            <span className="font-bold text-zinc-500">Lím. Sub:</span>
                            <input
                              type="number"
                              min={0}
                              value={newOptSubExtrasLimit}
                              onChange={(e) => setNewOptSubExtrasLimit(parseInt(e.target.value) || 0)}
                              className="w-10 bg-transparent text-center font-black"
                            />
                          </div>
                        </div>

                        <button
                          type="button"
                          disabled={targetProducts.length === 0}
                          onClick={() => handleAddOptionToGroupBulk()}
                          className="h-9 px-4 rounded-full text-white text-xs font-bold whitespace-nowrap shrink-0 disabled:opacity-40"
                          style={{ backgroundColor: primaryColor }}
                        >
                          Agregar en {targetProducts.length} producto(s)
                        </button>
                      </div>
                    </div>
                  )}

                  {/* List of Aggregated Options */}
                  {aggregatedOptions.length === 0 ? (
                    <div className="p-8 text-center rounded-2xl border border-dashed border-zinc-200 dark:border-zinc-800 text-xs text-zinc-500">
                      Este grupo aún no tiene opciones en los productos seleccionados.
                    </div>
                  ) : (
                    <div className="space-y-2.5">
                      {aggregatedOptions.map((opt) => {
                        const isAllHidden = opt.visibleCount === 0 && opt.hiddenCount > 0;
                        const isMixedHidden = opt.visibleCount > 0 && opt.hiddenCount > 0;
                        const priceDisplay =
                          opt.prices.length === 1
                            ? `S/ ${opt.prices[0].toFixed(2)}`
                            : `S/ ${opt.prices[0].toFixed(2)} – S/ ${opt.prices[opt.prices.length - 1].toFixed(2)}`;
                        const quickPriceVal =
                          quickPriceMap[opt.key] !== undefined
                            ? quickPriceMap[opt.key]
                            : String(opt.prices[0] ?? 0);
                        const isEditing = editingOptionKey === opt.key && editDraft !== null;

                        return (
                          <div
                            key={opt.key}
                            className={`rounded-2xl border p-3 transition-all space-y-3 ${
                              isAllHidden
                                ? 'border-dashed border-zinc-300 dark:border-zinc-700 bg-zinc-50/70 dark:bg-zinc-950/40 opacity-80'
                                : 'border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-950/40'
                            }`}
                          >
                            <div className="flex flex-wrap items-center gap-2.5">
                              {/* Thumbnail */}
                              <div className="w-10 h-10 rounded-xl bg-zinc-100 dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 overflow-hidden flex items-center justify-center shrink-0">
                                {opt.sampleChoice.imageUrl ? (
                                  <img
                                    src={opt.sampleChoice.imageUrl}
                                    alt={opt.name}
                                    className="w-full h-full object-cover"
                                  />
                                ) : (
                                  <Package className="w-4 h-4 text-zinc-400" />
                                )}
                              </div>

                              {/* Name & meta */}
                              <div className="flex-1 min-w-[160px]">
                                <div className="flex flex-wrap items-center gap-1.5">
                                  <span
                                    className={`text-xs sm:text-sm font-black ${
                                      isAllHidden
                                        ? 'line-through text-zinc-500'
                                        : 'text-zinc-950 dark:text-white'
                                    }`}
                                  >
                                    {opt.name}
                                  </span>
                                  <span className="px-2 py-0.5 rounded-full bg-zinc-100 dark:bg-zinc-800 text-[10px] font-bold text-zinc-600 dark:text-zinc-300">
                                    {opt.productIds.length}/{targetProducts.length || productsWithGroup.length} prod.
                                  </span>
                                  {isAllHidden && (
                                    <span className="px-2 py-0.5 rounded-full bg-zinc-200 dark:bg-zinc-800 text-[10px] font-black text-zinc-600 dark:text-zinc-300 uppercase">
                                      Oculta
                                    </span>
                                  )}
                                  {isMixedHidden && (
                                    <span className="px-2 py-0.5 rounded-full bg-amber-100 dark:bg-amber-950/50 text-[10px] font-bold text-amber-700 dark:text-amber-300">
                                      Oculta en {opt.hiddenCount}
                                    </span>
                                  )}
                                </div>
                                <p className="text-[11px] text-zinc-500 dark:text-zinc-400 mt-0.5">
                                  Precio actual: <strong className="text-zinc-800 dark:text-zinc-200">{priceDisplay}</strong>
                                </p>
                              </div>

                              {/* Inline Quick Price Change */}
                              <div className="flex items-center gap-1.5 shrink-0">
                                <div className="flex items-center gap-1 h-9 px-2.5 rounded-full bg-zinc-50 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-700">
                                  <span className="text-[11px] font-black text-zinc-500">S/</span>
                                  <input
                                    type="number"
                                    step="0.5"
                                    min={0}
                                    value={quickPriceVal}
                                    onChange={(e) =>
                                      setQuickPriceMap((prev) => ({
                                        ...prev,
                                        [opt.key]: e.target.value,
                                      }))
                                    }
                                    className="w-16 bg-transparent text-xs font-black text-brand-500 focus:outline-none"
                                  />
                                </div>
                                <button
                                  type="button"
                                  disabled={targetProducts.length === 0}
                                  onClick={() => handleQuickPriceApply(opt)}
                                  className="h-9 px-3 rounded-full bg-zinc-900 dark:bg-white text-white dark:text-zinc-950 text-[11px] font-bold hover:opacity-90 disabled:opacity-40 whitespace-nowrap shrink-0"
                                  title="Aplicar este precio en todos los productos seleccionados"
                                >
                                  Aplicar
                                </button>
                              </div>

                              {/* Action Icons */}
                              <div className="flex items-center gap-1 shrink-0">
                                <button
                                  type="button"
                                  disabled={targetProducts.length === 0}
                                  onClick={() => handleToggleOptionHiddenBulk(opt)}
                                  className={`p-2 rounded-xl transition-colors ${
                                    isAllHidden
                                      ? 'bg-zinc-200 dark:bg-zinc-800 text-zinc-700 dark:text-zinc-200'
                                      : 'text-zinc-400 hover:text-zinc-800 dark:hover:text-white hover:bg-zinc-100 dark:hover:bg-zinc-800'
                                  }`}
                                  title={isAllHidden ? 'Mostrar opción masivamente' : 'Ocultar opción masivamente'}
                                >
                                  {isAllHidden ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleStartFullEditOption(opt)}
                                  className={`p-2 rounded-xl transition-colors ${
                                    isEditing
                                      ? 'bg-brand-500/15 text-brand-600 dark:text-brand-400'
                                      : 'text-zinc-400 hover:text-brand-600 hover:bg-zinc-100 dark:hover:bg-zinc-800'
                                  }`}
                                  title="Edición masiva completa (nombre, descripción, imagen, chips)"
                                >
                                  <Edit2 className="w-4 h-4" />
                                </button>
                                <button
                                  type="button"
                                  disabled={targetProducts.length === 0}
                                  onClick={() => handleDeleteOptionBulk(opt)}
                                  className="p-2 rounded-xl text-zinc-400 hover:text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-950/30 transition-colors"
                                  title="Eliminar opción masivamente"
                                >
                                  <Trash2 className="w-4 h-4" />
                                </button>
                              </div>
                            </div>

                            {/* Expanded Full Bulk Edit Panel */}
                            {isEditing && editDraft && (
                              <div className="p-3.5 rounded-2xl bg-zinc-50 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 space-y-3">
                                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                                  <div>
                                    <label className="text-[11px] font-bold text-zinc-600 dark:text-zinc-400 block mb-1">
                                      Renombrar opción
                                    </label>
                                    <input
                                      type="text"
                                      value={editDraft.name}
                                      onChange={(e) => setEditDraft({ ...editDraft, name: e.target.value })}
                                      className="w-full h-9 px-3 rounded-xl bg-white dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-700 text-xs font-bold"
                                    />
                                  </div>
                                  <div>
                                    <label className="inline-flex items-center gap-1.5 text-[11px] font-bold text-zinc-600 dark:text-zinc-400 mb-1 cursor-pointer">
                                      <input
                                        type="checkbox"
                                        checked={editDraft.applyPrice}
                                        onChange={(e) =>
                                          setEditDraft({ ...editDraft, applyPrice: e.target.checked })
                                        }
                                        className="w-3.5 h-3.5 accent-rose-600"
                                      />
                                      <span>Sobrescribir precio (S/)</span>
                                    </label>
                                    <input
                                      type="number"
                                      step="0.5"
                                      disabled={!editDraft.applyPrice}
                                      value={editDraft.priceDelta}
                                      onChange={(e) =>
                                        setEditDraft({ ...editDraft, priceDelta: e.target.value })
                                      }
                                      className="w-full h-9 px-3 rounded-xl bg-white dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-700 text-xs font-bold disabled:opacity-50"
                                    />
                                  </div>
                                </div>

                                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                                  <div>
                                    <label className="inline-flex items-center gap-1.5 text-[11px] font-bold text-zinc-600 dark:text-zinc-400 mb-1 cursor-pointer">
                                      <input
                                        type="checkbox"
                                        checked={editDraft.applyDescription}
                                        onChange={(e) =>
                                          setEditDraft({ ...editDraft, applyDescription: e.target.checked })
                                        }
                                        className="w-3.5 h-3.5 accent-rose-600"
                                      />
                                      <span>Sobrescribir descripción</span>
                                    </label>
                                    <input
                                      type="text"
                                      disabled={!editDraft.applyDescription}
                                      value={editDraft.description}
                                      onChange={(e) =>
                                        setEditDraft({ ...editDraft, description: e.target.value })
                                      }
                                      placeholder="Descripción breve..."
                                      className="w-full h-9 px-3 rounded-xl bg-white dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-700 text-xs disabled:opacity-50"
                                    />
                                  </div>
                                  <div>
                                    <label className="inline-flex items-center gap-1.5 text-[11px] font-bold text-zinc-600 dark:text-zinc-400 mb-1 cursor-pointer">
                                      <input
                                        type="checkbox"
                                        checked={editDraft.applyImage}
                                        onChange={(e) =>
                                          setEditDraft({ ...editDraft, applyImage: e.target.checked })
                                        }
                                        className="w-3.5 h-3.5 accent-rose-600"
                                      />
                                      <span>Sobrescribir imagen</span>
                                    </label>
                                    <div className="flex items-center gap-1.5">
                                      <input
                                        type="text"
                                        disabled={!editDraft.applyImage}
                                        value={editDraft.imageUrl}
                                        onChange={(e) =>
                                          setEditDraft({ ...editDraft, imageUrl: e.target.value })
                                        }
                                        placeholder="URL o elige de galería..."
                                        className="flex-1 h-9 px-3 rounded-xl bg-white dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-700 text-xs disabled:opacity-50"
                                      />
                                      <button
                                        type="button"
                                        onClick={() =>
                                          setMediaPicker({
                                            isOpen: true,
                                            title: `Imagen para "${editDraft.name}"`,
                                            onSelect: (url) =>
                                              setEditDraft((prev) =>
                                                prev ? { ...prev, applyImage: true, imageUrl: url } : prev
                                              ),
                                          })
                                        }
                                        className="h-9 px-2.5 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-950 text-xs font-bold inline-flex items-center gap-1 shrink-0"
                                      >
                                        <FileImage className="w-3.5 h-3.5" />
                                      </button>
                                    </div>
                                  </div>
                                </div>

                                <div className="space-y-2 pt-1 border-t border-zinc-200 dark:border-zinc-800">
                                  <label className="inline-flex items-center gap-1.5 text-[11px] font-bold text-zinc-700 dark:text-zinc-300 cursor-pointer">
                                    <input
                                      type="checkbox"
                                      checked={editDraft.applyFlags}
                                      onChange={(e) =>
                                        setEditDraft({ ...editDraft, applyFlags: e.target.checked })
                                      }
                                      className="w-3.5 h-3.5 accent-rose-600"
                                    />
                                    <span>Sobrescribir estados y límites (Incluido, Preseleccionado, Múltiple, Oculta, Cant. Gratis, Máx. Qty)</span>
                                  </label>

                                  {editDraft.applyFlags && (
                                    <div className="space-y-2">
                                      <div className="flex flex-wrap gap-1.5">
                                        {(
                                          [
                                            ['isIncluded', 'Incluido'],
                                            ['isDefault', 'Preseleccionado'],
                                            ['isRecommended', 'Recomendado'],
                                            ['isMultiple', 'Múltiple'],
                                            ['hidePrice', 'Ocultar $'],
                                            ['hidden', 'Oculta'],
                                          ] as const
                                        ).map(([field, label]) => (
                                          <button
                                            key={field}
                                            type="button"
                                            onClick={() =>
                                              setEditDraft({
                                                ...editDraft,
                                                [field]: !editDraft[field],
                                              })
                                            }
                                            className={`px-2.5 py-1 rounded-xl border text-[11px] font-bold ${
                                              editDraft[field]
                                                ? 'bg-zinc-900 dark:bg-white text-white dark:text-zinc-950 border-transparent'
                                                : 'bg-white dark:bg-zinc-950 border-zinc-200 dark:border-zinc-700 text-zinc-600 dark:text-zinc-400'
                                            }`}
                                          >
                                            {label}
                                          </button>
                                        ))}
                                      </div>
                                      <div className="flex flex-wrap gap-2 text-xs">
                                        <label className="flex items-center gap-1.5 px-2.5 py-1 rounded-xl bg-white dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-700">
                                          <span className="font-bold text-zinc-500">Gratis:</span>
                                          <input
                                            type="number"
                                            min={0}
                                            value={editDraft.freeQuantity}
                                            onChange={(e) =>
                                              setEditDraft({
                                                ...editDraft,
                                                freeQuantity: parseInt(e.target.value) || 0,
                                              })
                                            }
                                            className="w-12 bg-transparent text-center font-black"
                                          />
                                        </label>
                                        <label className="flex items-center gap-1.5 px-2.5 py-1 rounded-xl bg-white dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-700">
                                          <span className="font-bold text-zinc-500">Máx. Qty:</span>
                                          <input
                                            type="number"
                                            min={0}
                                            value={editDraft.maxQuantity}
                                            onChange={(e) =>
                                              setEditDraft({
                                                ...editDraft,
                                                maxQuantity: parseInt(e.target.value) || 0,
                                              })
                                            }
                                            className="w-12 bg-transparent text-center font-black"
                                          />
                                        </label>
                                        <label className="flex items-center gap-1.5 px-2.5 py-1 rounded-xl bg-white dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-700">
                                          <span className="font-bold text-zinc-500">Lím. Sub:</span>
                                          <input
                                            type="number"
                                            min={0}
                                            value={editDraft.subExtrasLimit}
                                            onChange={(e) =>
                                              setEditDraft({
                                                ...editDraft,
                                                subExtrasLimit: parseInt(e.target.value) || 0,
                                              })
                                            }
                                            className="w-12 bg-transparent text-center font-black"
                                          />
                                        </label>
                                      </div>
                                    </div>
                                  )}
                                </div>

                                <div className="flex justify-end gap-2 pt-1">
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setEditingOptionKey(null);
                                      setEditDraft(null);
                                    }}
                                    className="h-9 px-3.5 rounded-full border border-zinc-200 dark:border-zinc-700 text-xs font-bold text-zinc-600 dark:text-zinc-300 whitespace-nowrap shrink-0"
                                  >
                                    Cancelar
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => handleSaveFullEditOption(opt)}
                                    className="h-9 px-4 rounded-full text-white text-xs font-bold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
                                    style={{ backgroundColor: primaryColor }}
                                  >
                                    <Check className="w-3.5 h-3.5" />
                                    <span>Aplicar en {targetProducts.length} producto(s)</span>
                                  </button>
                                </div>
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}

              {/* SUB-TAB 2: GROUP SETTINGS */}
              {activeSubTab === 'settings' && groupSettingsDraft && (
                <div className="p-4 sm:p-5 space-y-5">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label className="text-xs font-bold text-zinc-700 dark:text-zinc-300 block mb-1.5">
                        Nombre del grupo (renombrar masivamente)
                      </label>
                      <input
                        type="text"
                        value={groupSettingsDraft.name}
                        onChange={(e) =>
                          setGroupSettingsDraft({ ...groupSettingsDraft, name: e.target.value })
                        }
                        className="w-full h-10 px-3.5 rounded-2xl bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 text-xs font-bold text-zinc-900 dark:text-white"
                      />
                    </div>
                    <div>
                      <label className="text-xs font-bold text-zinc-700 dark:text-zinc-300 block mb-1.5">
                        # Máx. selección
                      </label>
                      <input
                        type="number"
                        min={0}
                        value={groupSettingsDraft.maxSelection}
                        onChange={(e) =>
                          setGroupSettingsDraft({
                            ...groupSettingsDraft,
                            maxSelection: parseInt(e.target.value) || 0,
                          })
                        }
                        className="w-full h-10 px-3.5 rounded-2xl bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 text-xs font-bold text-zinc-900 dark:text-white"
                      />
                    </div>
                    <div>
                      <label className="text-xs font-bold text-zinc-700 dark:text-zinc-300 block mb-1.5">
                        Layout Visual
                      </label>
                      <div className="relative">
                        <select
                          value={groupSettingsDraft.layoutVisual}
                          onChange={(e) =>
                            setGroupSettingsDraft({
                              ...groupSettingsDraft,
                              layoutVisual: e.target.value as 'list' | 'grid' | 'pills',
                            })
                          }
                          className="w-full h-10 pl-3.5 pr-9 rounded-2xl appearance-none bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 text-xs font-bold text-zinc-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-brand-500/20"
                        >
                          <option value="list" className="bg-white dark:bg-zinc-900">Lista (Normal)</option>
                          <option value="grid" className="bg-white dark:bg-zinc-900">Grid</option>
                          <option value="pills" className="bg-white dark:bg-zinc-900">Pills</option>
                        </select>
                        <ChevronDown className="w-4 h-4 text-zinc-500 absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                      </div>
                    </div>
                    <div>
                      <label className="text-xs font-bold text-zinc-700 dark:text-zinc-300 block mb-1.5">
                        Estilo Acordeón
                      </label>
                      <div className="relative">
                        <select
                          value={groupSettingsDraft.accordionStyle}
                          onChange={(e) =>
                            setGroupSettingsDraft({
                              ...groupSettingsDraft,
                              accordionStyle: e.target.value as 'standard' | 'collapsible',
                            })
                          }
                          className="w-full h-10 pl-3.5 pr-9 rounded-2xl appearance-none bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 text-xs font-bold text-zinc-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-brand-500/20"
                        >
                          <option value="standard" className="bg-white dark:bg-zinc-900">Estándar</option>
                          <option value="collapsible" className="bg-white dark:bg-zinc-900">Colapsable</option>
                        </select>
                        <ChevronDown className="w-4 h-4 text-zinc-500 absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                      </div>
                    </div>
                  </div>

                  <div className="flex flex-wrap gap-3">
                    <label className="inline-flex items-center gap-2 px-3.5 py-2 rounded-2xl bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 cursor-pointer text-xs font-bold text-zinc-800 dark:text-zinc-200">
                      <input
                        type="checkbox"
                        checked={groupSettingsDraft.required}
                        onChange={(e) =>
                          setGroupSettingsDraft({ ...groupSettingsDraft, required: e.target.checked })
                        }
                        className="w-4 h-4 accent-rose-600"
                      />
                      <span>Requerido</span>
                    </label>
                    <label className="inline-flex items-center gap-2 px-3.5 py-2 rounded-2xl bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 cursor-pointer text-xs font-bold text-zinc-800 dark:text-zinc-200">
                      <input
                        type="checkbox"
                        checked={groupSettingsDraft.openByDefault}
                        onChange={(e) =>
                          setGroupSettingsDraft({
                            ...groupSettingsDraft,
                            openByDefault: e.target.checked,
                          })
                        }
                        className="w-4 h-4 accent-rose-600"
                      />
                      <span>Abierto por defecto</span>
                    </label>
                  </div>

                  <div className="pt-3 border-t border-zinc-200 dark:border-zinc-800 flex flex-wrap items-center justify-between gap-3">
                    <button
                      type="button"
                      disabled={targetProducts.length === 0}
                      onClick={handleDeleteGroupBulk}
                      className="h-10 px-4 rounded-full border border-rose-200 dark:border-rose-900/50 text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/30 text-xs font-bold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 disabled:opacity-40"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      <span>Eliminar grupo de {targetProducts.length} producto(s)</span>
                    </button>

                    <button
                      type="button"
                      disabled={targetProducts.length === 0}
                      onClick={handleSaveGroupSettingsBulk}
                      className="h-10 px-5 rounded-full text-white text-xs font-bold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 shadow-xs disabled:opacity-40"
                      style={{ backgroundColor: primaryColor }}
                    >
                      <Check className="w-4 h-4" />
                      <span>Guardar ajustes en {targetProducts.length} producto(s)</span>
                    </button>
                  </div>
                </div>
              )}

              {/* SUB-TAB 3: PRODUCTS SCOPE & COPY TO OTHER PRODUCTS */}
              {activeSubTab === 'products' && (
                <div className="p-4 sm:p-5 space-y-5">
                  {/* Section A: Products that already have this group */}
                  <div className="space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <h4 className="text-xs font-black text-zinc-950 dark:text-white">
                          Productos con &quot;{activeGroup.name}&quot; ({targetProducts.length}/{productsWithGroup.length} seleccionados)
                        </h4>
                        <p className="text-[11px] text-zinc-500">
                          Desmarca cualquier producto si no quieres incluirlo en los cambios masivos.
                        </p>
                      </div>
                      <div className="flex flex-wrap items-center gap-2">
                        <input
                          type="text"
                          value={productSearch}
                          onChange={(e) => setProductSearch(e.target.value)}
                          placeholder="Filtrar producto..."
                          className="h-9 px-3 rounded-full bg-zinc-100 dark:bg-zinc-950 text-xs text-zinc-900 dark:text-white focus:outline-none"
                        />
                        <div className="relative">
                          <select
                            value={productCatFilter}
                            onChange={(e) => setProductCatFilter(e.target.value)}
                            className="h-9 pl-3 pr-8 rounded-full appearance-none bg-zinc-100 dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 text-xs font-semibold text-zinc-800 dark:text-zinc-200"
                          >
                            <option value="all" className="bg-white dark:bg-zinc-900">Todas</option>
                            {categories.map((c) => (
                              <option key={c.id} value={c.id} className="bg-white dark:bg-zinc-900">
                                {c.name}
                              </option>
                            ))}
                          </select>
                          <ChevronDown className="w-3.5 h-3.5 text-zinc-500 absolute right-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                        </div>
                        <button
                          type="button"
                          onClick={() =>
                            setSelectedProductIds(new Set(productsWithGroup.map((p) => p.id)))
                          }
                          className="h-9 px-3 rounded-full bg-zinc-100 dark:bg-zinc-800 text-[11px] font-bold text-zinc-700 dark:text-zinc-300"
                        >
                          Todos
                        </button>
                        <button
                          type="button"
                          onClick={() => setSelectedProductIds(new Set())}
                          className="h-9 px-3 rounded-full bg-zinc-100 dark:bg-zinc-800 text-[11px] font-bold text-zinc-700 dark:text-zinc-300"
                        >
                          Ninguno
                        </button>
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-64 overflow-y-auto pr-1">
                      {filteredProductsWithGroup.map((p) => {
                        const checked = selectedProductIds.has(p.id);
                        return (
                          <label
                            key={p.id}
                            className={`flex items-center justify-between gap-2 p-2.5 rounded-2xl border cursor-pointer transition-colors ${
                              checked
                                ? 'bg-brand-500/10 border-brand-500/40'
                                : 'bg-zinc-50 dark:bg-zinc-950 border-zinc-200 dark:border-zinc-800'
                            }`}
                          >
                            <div className="flex items-center gap-2 min-w-0">
                              <input
                                type="checkbox"
                                checked={checked}
                                onChange={() => {
                                  const next = new Set(selectedProductIds);
                                  if (checked) next.delete(p.id);
                                  else next.add(p.id);
                                  setSelectedProductIds(next);
                                }}
                                className="w-4 h-4 accent-rose-600 shrink-0"
                              />
                              <span className="text-xs font-bold text-zinc-900 dark:text-white truncate">
                                {p.name}
                              </span>
                            </div>
                            <span className="text-[10px] font-semibold text-zinc-500 shrink-0">
                              {categoryLabelMap.get(p.category) || p.category}
                            </span>
                          </label>
                        );
                      })}
                    </div>
                  </div>

                  {/* Section B: Add this group to products that don't have it yet */}
                  {productsWithoutGroup.length > 0 && (
                    <div className="pt-4 border-t border-zinc-200 dark:border-zinc-800 space-y-3">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <h4 className="text-xs font-black text-zinc-950 dark:text-white">
                            Agregar &quot;{activeGroup.name}&quot; a otros productos ({productsWithoutGroup.length} disponibles)
                          </h4>
                          <p className="text-[11px] text-zinc-500">
                            Marca los productos que aún no tienen este grupo para clonarlo en ellos con todas sus opciones.
                          </p>
                        </div>
                        <button
                          type="button"
                          disabled={addExistingGroupTargetIds.size === 0}
                          onClick={handleAddActiveGroupToOtherProducts}
                          className="h-9 px-4 rounded-full text-white text-xs font-bold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 disabled:opacity-40"
                          style={{ backgroundColor: primaryColor }}
                        >
                          <Plus className="w-3.5 h-3.5" />
                          <span>Agregar a {addExistingGroupTargetIds.size} producto(s)</span>
                        </button>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-52 overflow-y-auto pr-1">
                        {productsWithoutGroup.map((p) => {
                          const checked = addExistingGroupTargetIds.has(p.id);
                          return (
                            <label
                              key={p.id}
                              className={`flex items-center justify-between gap-2 p-2.5 rounded-2xl border cursor-pointer transition-colors ${
                                checked
                                  ? 'bg-emerald-500/10 border-emerald-500/40'
                                  : 'bg-zinc-50 dark:bg-zinc-950 border-zinc-200 dark:border-zinc-800'
                              }`}
                            >
                              <div className="flex items-center gap-2 min-w-0">
                                <input
                                  type="checkbox"
                                  checked={checked}
                                  onChange={() => {
                                    const next = new Set(addExistingGroupTargetIds);
                                    if (checked) next.delete(p.id);
                                    else next.add(p.id);
                                    setAddExistingGroupTargetIds(next);
                                  }}
                                  className="w-4 h-4 accent-emerald-600 shrink-0"
                                />
                                <span className="text-xs font-semibold text-zinc-800 dark:text-zinc-200 truncate">
                                  {p.name}
                                </span>
                              </div>
                              <span className="text-[10px] font-semibold text-zinc-500 shrink-0">
                                {categoryLabelMap.get(p.category) || p.category}
                              </span>
                            </label>
                          );
                        })}
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>
          )}
        </div>
      </div>

      <MediaGalleryModal
        isOpen={mediaPicker.isOpen}
        title={mediaPicker.title}
        onClose={() => setMediaPicker((prev) => ({ ...prev, isOpen: false }))}
        onSelect={(url) => {
          mediaPicker.onSelect(url);
          setMediaPicker((prev) => ({ ...prev, isOpen: false }));
        }}
      />
    </div>
  );
};
