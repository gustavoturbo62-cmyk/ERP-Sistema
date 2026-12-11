import { CartExtra, CartSubOptionSelection } from '../types/catalog';

export interface OrderItemGroupedSelection {
  groupId: string;
  groupName: string;
  items: Array<{
    label: string;
    priceDelta: number;
  }>;
}

export interface OrderItemIncludedEntry {
  label: string;
  quantity: number;
}

export interface OrderItemAdditionalEntry {
  label: string;
  quantity: number;
  price: number;
}

export interface OrderItemBreakdownData {
  groupedSelections: OrderItemGroupedSelection[];
  includedItems: OrderItemIncludedEntry[];
  additionalItems: OrderItemAdditionalEntry[];
  hasDetails: boolean;
}

export interface OrderItemBreakdownInput {
  subOptions?: CartSubOptionSelection[];
  extras?: CartExtra[];
}

export function cleanGroupLabel(name?: string): string {
  return String(name || 'Opción')
    .replace(/:+\s*$/, '')
    .trim();
}

function extractBaseChoiceName(so: CartSubOptionSelection): string {
  if (so.baseChoiceName && so.baseChoiceName.trim()) {
    return so.baseChoiceName.trim();
  }
  return String(so.choiceName || '')
    .replace(/\s*\(x\d+\)\s*/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function formatSelectionLabel(so: CartSubOptionSelection, qty: number): string {
  const raw = String(so.choiceName || '').trim();
  if (qty <= 1) return raw;
  if (new RegExp(`(\\(x${qty}\\)|\\bx${qty}\\b)`, 'i').test(raw)) {
    return raw;
  }
  return `${raw} x${qty}`;
}

/**
 * Classifies an order item's subOptions and extras into 3 clean, compact buckets:
 * 1. groupedSelections: Base selections (e.g. pizza flavors, crust) grouped by groupName without repetition.
 * 2. includedItems: Fixed items already included in the promo/product (isIncluded === true).
 * 3. additionalItems: Paid extras or overflow quantities added on top of the base promo/product.
 */
export function buildOrderItemBreakdown(input: OrderItemBreakdownInput): OrderItemBreakdownData {
  const subOptions = input.subOptions || [];
  const extras = input.extras || [];

  const groupedMap = new Map<string, OrderItemGroupedSelection>();
  const includedItems: OrderItemIncludedEntry[] = [];
  const additionalItems: OrderItemAdditionalEntry[] = [];

  for (const so of subOptions) {
    const qty = Math.max(1, Number(so.quantity) || 1);
    const priceDelta = Number(so.priceDelta) || 0;
    const baseName = extractBaseChoiceName(so);

    if (so.isIncluded) {
      const incQty = Math.max(1, Number(so.includedQuantity) || (priceDelta === 0 ? qty : 1));
      includedItems.push({
        label: incQty > 1 ? `${incQty}x ${baseName}` : baseName,
        quantity: incQty,
      });

      const extraQty = Math.max(0, qty - incQty);
      if (extraQty > 0) {
        additionalItems.push({
          label: baseName,
          quantity: extraQty,
          price: priceDelta,
        });
      } else if (priceDelta > 0) {
        additionalItems.push({
          label: baseName,
          quantity: 1,
          price: priceDelta,
        });
      }
      continue;
    }

    if (!so.isRequiredGroup && priceDelta > 0) {
      additionalItems.push({
        label: baseName,
        quantity: qty,
        price: priceDelta,
      });
      continue;
    }

    const groupName = cleanGroupLabel(so.groupName);
    const key = groupName.toLowerCase();
    let bucket = groupedMap.get(key);
    if (!bucket) {
      bucket = {
        groupId: so.groupId || key,
        groupName,
        items: [],
      };
      groupedMap.set(key, bucket);
    }

    bucket.items.push({
      label: formatSelectionLabel(so, qty),
      priceDelta,
    });
  }

  for (const ext of extras) {
    const qty = Math.max(1, Number(ext.quantity) || 1);
    const unitPrice = Number(ext.price) || 0;

    if (ext.isIncluded) {
      const incQty = Math.max(1, Number(ext.includedQuantity) || 1);
      includedItems.push({
        label: incQty > 1 ? `${incQty}x ${ext.name}` : ext.name,
        quantity: incQty,
      });

      const extraQty = Math.max(0, qty - incQty);
      if (extraQty > 0) {
        additionalItems.push({
          label: ext.name,
          quantity: extraQty,
          price: unitPrice * extraQty,
        });
      }
      continue;
    }

    additionalItems.push({
      label: ext.name,
      quantity: qty,
      price: unitPrice * qty,
    });
  }

  const groupedSelections = Array.from(groupedMap.values());
  const hasDetails =
    groupedSelections.length > 0 || includedItems.length > 0 || additionalItems.length > 0;

  return {
    groupedSelections,
    includedItems,
    additionalItems,
    hasDetails,
  };
}

export interface FormatOrderItemTextOptions {
  currencySymbol?: string;
  showPrices?: boolean;
  indent?: string;
  includeAdditionalsHeader?: boolean;
}

/**
 * Formats an item breakdown into compact, human-readable lines for WhatsApp, plain text, or tickets.
 */
export function formatOrderItemBreakdownLines(
  input: OrderItemBreakdownInput,
  options: FormatOrderItemTextOptions = {}
): string[] {
  const {
    currencySymbol = 'S/',
    showPrices = true,
    indent = '',
    includeAdditionalsHeader = true,
  } = options;
  const breakdown = buildOrderItemBreakdown(input);
  const lines: string[] = [];

  for (const group of breakdown.groupedSelections) {
    const joined = group.items
      .map((it) =>
        showPrices && it.priceDelta > 0
          ? `${it.label} (+${currencySymbol} ${it.priceDelta.toFixed(2)})`
          : it.label
      )
      .join(' · ');
    lines.push(`${indent}${group.groupName}: ${joined}`);
  }

  if (breakdown.includedItems.length > 0) {
    lines.push(`${indent}Incluye: ${breakdown.includedItems.map((it) => it.label).join(' + ')}`);
  }

  if (breakdown.additionalItems.length > 0) {
    if (includeAdditionalsHeader) {
      lines.push(`${indent}Adicionales:`);
    }
    for (const add of breakdown.additionalItems) {
      const qtyPrefix = add.quantity > 1 ? `${add.quantity}x ` : '';
      const priceSuffix =
        showPrices && add.price > 0 ? ` (+${currencySymbol} ${add.price.toFixed(2)})` : '';
      lines.push(`${indent}+ ${qtyPrefix}${add.label}${priceSuffix}`);
    }
  }

  return lines;
}

/**
 * Compact single-line summary for tight previews or inline strings.
 */
export function formatOrderItemBreakdownInline(
  input: OrderItemBreakdownInput,
  options: Pick<FormatOrderItemTextOptions, 'currencySymbol' | 'showPrices'> = {}
): string {
  return formatOrderItemBreakdownLines(input, {
    ...options,
    indent: '',
    includeAdditionalsHeader: false,
  }).join(' | ');
}
