import React, { useMemo, useState, useEffect } from 'react';
import {
  Search,
  X,
  ShoppingBag,
  Plus,
  Minus,
  Trash2,
  MapPin,
  SlidersHorizontal,
  Check,
  Copy,
  Send,
  Share2,
  Sparkles,
  Store,
  Truck,
  ChevronDown,
} from 'lucide-react';
import { useOrderCatalog } from '../../context/OrderCatalogContext';
import { useSettings } from '../../context/SettingsContext';
import { OrderItem, Product } from '../../types/catalog';
import { ProductCustomizerModal } from '../common/ProductCustomizerModal';
import {
  resolveProductAvailability,
  resolveProductBasePrice,
  resolveProductCompareAtPrice,
  resolveSizePrice,
} from '../../utils/productPricing';
import { buildWhatsAppEndpoint, loadWhatsAppConfig } from '../../utils/whatsappService';

interface WhatsAppWebviewMenuProps {
  initialBranchId?: string | null;
  initialPhone?: string | null;
}

const normalizeSearch = (value: string) =>
  String(value || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim();

const formatSoles = (amount: number) => `S/ ${Number(amount || 0).toFixed(2)}`;

export const WhatsAppWebviewMenu: React.FC<WhatsAppWebviewMenuProps> = ({
  initialBranchId,
  initialPhone,
}) => {
  const { products } = useOrderCatalog();
  const { activeTenant, tenants, customization, companyInfo, dispatchToast } = useSettings();

  const availableTenants = useMemo(() => tenants || [], [tenants]);

  const [selectedTenantId, setSelectedTenantId] = useState<string>(() => {
    if (initialBranchId && availableTenants.some((t) => t.id === initialBranchId)) {
      return initialBranchId;
    }
    return activeTenant?.id || availableTenants[0]?.id || 'tenant-1';
  });

  useEffect(() => {
    if (initialBranchId && availableTenants.some((t) => t.id === initialBranchId)) {
      setSelectedTenantId(initialBranchId);
    } else if (!availableTenants.some((t) => t.id === selectedTenantId) && availableTenants[0]?.id) {
      setSelectedTenantId(availableTenants[0].id);
    }
  }, [initialBranchId, availableTenants, selectedTenantId]);

  const currentBranch = useMemo(
    () => availableTenants.find((t) => t.id === selectedTenantId) || activeTenant,
    [availableTenants, selectedTenantId, activeTenant]
  );

  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<string>('all');
  const [branchMenuOpen, setBranchMenuOpen] = useState(false);

  // Producto actualmente abierto en el personalizador (con todas sus lógicas, extras y sub-extras)
  const [customizingProduct, setCustomizingProduct] = useState<Product | null>(null);

  // Carrito / Comanda Virtual del Webview
  const [cart, setCart] = useState<OrderItem[]>([]);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [deliveryType, setDeliveryType] = useState<'delivery' | 'recojo'>('delivery');
  const [address, setAddress] = useState('');
  const [reference, setReference] = useState('');
  const [paymentMethod, setPaymentMethod] = useState<'yape_plin' | 'efectivo' | 'tarjeta'>('yape_plin');
  const [customerName, setCustomerName] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [syncedMessage, setSyncedMessage] = useState<string | null>(null);
  const [copiedFlag, setCopiedFlag] = useState(false);

  const visibleProducts = useMemo(() => {
    return (products || []).filter((p) => !p.hideInStorefront);
  }, [products]);

  const activeCategories = useMemo(() => {
    const usedIds = Array.from(new Set(visibleProducts.map((p) => p.category).filter(Boolean)));
    const defaultLabels: Record<string, string> = {
      pizzas: 'Pizzas',
      combos: 'Combos',
      entradas: 'Entradas',
      bebidas: 'Bebidas',
      postres: 'Postres',
    };
    return usedIds.map((catId) => ({
      id: catId,
      name: defaultLabels[catId] || catId.charAt(0).toUpperCase() + catId.slice(1).replace(/[-_]/g, ' '),
    }));
  }, [visibleProducts]);

  const filteredProducts = useMemo(() => {
    const q = normalizeSearch(searchQuery);
    return visibleProducts.filter((p) => {
      if (selectedCategory !== 'all' && p.category !== selectedCategory) return false;
      if (!q) return true;
      const subOptNames = (p.subOptions || [])
        .filter((g) => g.enabled)
        .flatMap((g) => [g.name, ...(g.choices || []).map((c) => c.name)])
        .join(' ');
      const hay = normalizeSearch(`${p.name} ${p.description || ''} ${p.category} ${subOptNames}`);
      return q.split(/\s+/).every((word) => hay.includes(word));
    });
  }, [visibleProducts, selectedCategory, searchQuery]);

  const getProductDisplayPrice = (product: Product): { price: number; isFrom: boolean; compareAt?: number } => {
    const enabledSizes = (product.sizes || []).filter((s) => s.enabled !== false);
    if (product.hasSizes && enabledSizes.length > 0) {
      const prices = enabledSizes.map((s) => resolveSizePrice(product, s, selectedTenantId));
      const minP = Math.min(...prices);
      const maxP = Math.max(...prices);
      return {
        price: minP,
        isFrom: maxP > minP,
        compareAt: resolveProductCompareAtPrice(product, selectedTenantId),
      };
    }
    return {
      price: resolveProductBasePrice(product, selectedTenantId),
      isFrom: false,
      compareAt: resolveProductCompareAtPrice(product, selectedTenantId),
    };
  };

  const productNeedsCustomizer = (product: Product): boolean => {
    if (product.productType === 'half_and_half' || product.productType === 'apparel') return true;
    const enabledSizes = (product.sizes || []).filter((s) => s.enabled !== false);
    if (product.hasSizes && enabledSizes.length > 0) return true;
    const enabledGroups = (product.subOptions || []).filter((g) => g.enabled && g.choices.length > 0);
    if (enabledGroups.length > 0) return true;
    const enabledExtras = (product.allowedExtras || []).filter((e) => e.enabled);
    if (enabledExtras.length > 0) return true;
    return false;
  };

  const handleQuickAddOrCustomize = (product: Product, forceOpenModal = false) => {
    if (!resolveProductAvailability(product, selectedTenantId)) {
      dispatchToast('Producto agotado', `${product.name} no está disponible en ${currentBranch?.name || 'esta sede'}.`, 'warning');
      return;
    }
    if (forceOpenModal || productNeedsCustomizer(product)) {
      setCustomizingProduct(product);
      return;
    }
    const unitPrice = resolveProductBasePrice(product, selectedTenantId);
    const newItem: OrderItem = {
      itemId: `wv_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      productId: product.id,
      productName: product.name,
      productImage: product.imageUrl || '',
      subOptions: [],
      extras: [],
      unitPrice,
      quantity: 1,
      totalPrice: unitPrice,
    };
    handleAddToCart(newItem);
  };

  const handleAddToCart = (item: OrderItem) => {
    setCart((prev) => {
      const sig = JSON.stringify({
        productId: item.productId,
        sizeId: item.size?.id || '',
        half: item.halfAndHalf ? `${item.halfAndHalf.firstHalfId}|${item.halfAndHalf.secondHalfId}` : '',
        sub: item.subOptions.map((s) => `${s.groupId}:${s.choiceId}:${s.quantity || 1}`).sort(),
        ext: item.extras.map((e) => `${e.id}:${e.quantity}`).sort(),
        notes: item.notes || '',
      });
      const idx = prev.findIndex((existing) => {
        const exSig = JSON.stringify({
          productId: existing.productId,
          sizeId: existing.size?.id || '',
          half: existing.halfAndHalf ? `${existing.halfAndHalf.firstHalfId}|${existing.halfAndHalf.secondHalfId}` : '',
          sub: existing.subOptions.map((s) => `${s.groupId}:${s.choiceId}:${s.quantity || 1}`).sort(),
          ext: existing.extras.map((e) => `${e.id}:${e.quantity}`).sort(),
          notes: existing.notes || '',
        });
        return exSig === sig;
      });
      if (idx !== -1) {
        const next = [...prev];
        const mergedQty = next[idx].quantity + item.quantity;
        next[idx] = {
          ...next[idx],
          quantity: mergedQty,
          totalPrice: Number((next[idx].unitPrice * mergedQty).toFixed(2)),
        };
        return next;
      }
      return [...prev, item];
    });
    setSyncedMessage(null);
    dispatchToast('Agregado a tu comanda', `${item.quantity}x ${item.productName}`, 'success');
  };

  const updateCartItemQty = (itemId: string, delta: number) => {
    setCart((prev) =>
      prev
        .map((it) => {
          if (it.itemId !== itemId) return it;
          const nextQty = it.quantity + delta;
          if (nextQty <= 0) return null;
          return {
            ...it,
            quantity: nextQty,
            totalPrice: Number((it.unitPrice * nextQty).toFixed(2)),
          };
        })
        .filter((x): x is OrderItem => x !== null)
    );
  };

  const totalItemsCount = useMemo(() => cart.reduce((acc, it) => acc + it.quantity, 0), [cart]);
  const subtotal = useMemo(
    () => Number(cart.reduce((acc, it) => acc + Number(it.totalPrice || it.unitPrice * it.quantity), 0).toFixed(2)),
    [cart]
  );

  const brandName = customization.appName || companyInfo.commercialName || 'Carta Express';
  const brandLogoUrl = customization.logoLight || customization.logoDark || '';
  const primaryColor = customization.primaryColor || '#e11d48';

  const buildWhatsAppSummaryText = () => {
    const lines: string[] = [];
    lines.push(`🧾 *MI PEDIDO — ${brandName}*`);
    if (currentBranch?.name) lines.push(`🏪 Sede: *${currentBranch.name}*`);
    if (customerName.trim()) lines.push(`👤 Cliente: *${customerName.trim()}*`);
    lines.push('');
    cart.forEach((it, idx) => {
      const sizeStr = it.size?.name ? ` (${it.size.name})` : '';
      lines.push(`${idx + 1}. *${it.quantity}x ${it.productName}*${sizeStr} — *${formatSoles(it.totalPrice)}*`);
      if (it.halfAndHalf?.firstHalfName && it.halfAndHalf?.secondHalfName) {
        lines.push(`   • Mitades: ${it.halfAndHalf.firstHalfName} / ${it.halfAndHalf.secondHalfName}`);
      }
      if (it.subOptions.length > 0) {
        it.subOptions.forEach((so) => {
          const qtyStr = so.quantity && so.quantity > 1 ? ` x${so.quantity}` : '';
          const deltaStr = so.priceDelta > 0 ? ` (+${formatSoles(so.priceDelta * (so.quantity || 1))})` : '';
          lines.push(`   • ${so.groupName}: ${so.choiceName}${qtyStr}${deltaStr}`);
        });
      }
      if (it.extras.length > 0) {
        const extStr = it.extras
          .map((e) => `${e.name}${e.quantity > 1 ? ` x${e.quantity}` : ''}`)
          .join(', ');
        lines.push(`   • Extras: ${extStr}`);
      }
      if (it.notes?.trim()) {
        lines.push(`   • Nota: ${it.notes.trim()}`);
      }
    });
    lines.push('');
    lines.push(`🚚 Entrega: *${deliveryType === 'recojo' ? 'Recojo en sucursal' : 'Delivery'}*`);
    if (deliveryType === 'delivery' && address.trim()) {
      lines.push(`📍 Dirección: ${address.trim()}${reference.trim() ? ` (${reference.trim()})` : ''}`);
    }
    const payLabels = { yape_plin: 'Yape / Plin', efectivo: 'Efectivo', tarjeta: 'Tarjeta' };
    lines.push(`💳 Pago: *${payLabels[paymentMethod]}*`);
    lines.push(`💰 *Subtotal: ${formatSoles(subtotal)}*`);
    return lines.join('\n');
  };

  const resolveBranchWhatsAppDigits = () => {
    const candidates = [
      currentBranch?.operations?.phone,
      companyInfo?.socialLinks?.whatsapp,
      companyInfo?.phone,
    ];
    for (const c of candidates) {
      const digits = String(c || '').replace(/\D/g, '');
      if (digits.length === 9 && digits.startsWith('9')) return `51${digits}`;
      if (digits.length >= 10) return digits;
    }
    return '';
  };

  const handleSubmitToWhatsApp = async () => {
    if (cart.length === 0) return;
    setIsSubmitting(true);
    const summaryText = buildWhatsAppSummaryText();

    // 1) Si viene vinculado a un chat (?phone=...), sincronizar directamente la Comanda Virtual en el servidor Node.js
    if (initialPhone) {
      try {
        const waCfg = loadWhatsAppConfig();
        const endpoint = buildWhatsAppEndpoint(waCfg.realtimeServerUrl, '/api/whatsapp/webview-comanda');
        const resp = await fetch(endpoint, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            phone: initialPhone,
            branchId: selectedTenantId,
            customerName: customerName.trim() || undefined,
            deliveryType,
            address: deliveryType === 'delivery' ? address.trim() : 'Recojo en Sucursal',
            reference: reference.trim(),
            paymentMethod,
            items: cart.map((it) => ({
              id: it.itemId,
              productId: it.productId,
              baseProductName: it.productName,
              productName: [
                it.productName,
                it.size?.name ? `(${it.size.name})` : '',
                it.subOptions.length > 0
                  ? `[${it.subOptions.map((s) => `${s.groupName}: ${s.choiceName}${s.quantity && s.quantity > 1 ? ` x${s.quantity}` : ''}`).join(' · ')}]`
                  : '',
                it.extras.length > 0 ? `+ ${it.extras.map((e) => `${e.name}${e.quantity > 1 ? ` x${e.quantity}` : ''}`).join(', ')}` : '',
                it.notes ? `(Nota: ${it.notes})` : '',
              ]
                .filter(Boolean)
                .join(' '),
              sizeName: it.size?.name,
              halfAndHalf: it.halfAndHalf
                ? { first: it.halfAndHalf.firstHalfName, second: it.halfAndHalf.secondHalfName }
                : null,
              subOptions: it.subOptions.map((s) => ({
                groupName: s.groupName,
                choiceName: s.choiceName,
                quantity: s.quantity || 1,
                priceDelta: Number(s.priceDelta || 0),
              })),
              extras: it.extras.map((e) => ({
                name: e.name,
                quantity: e.quantity,
                unitPrice: Number(e.price || 0),
              })),
              notes: it.notes || undefined,
              unitPrice: Number(it.unitPrice),
              quantity: it.quantity,
            })),
          }),
        });
        if (resp.ok) {
          setSyncedMessage('¡Tu comanda se cargó en tu chat de WhatsApp! Puedes volver al chat o enviarla ahora.');
        }
      } catch {
        // continuar con el envío directo por wa.me
      }
    }

    setIsSubmitting(false);
    const waDigits = resolveBranchWhatsAppDigits();
    if (waDigits) {
      const waUrl = `https://wa.me/${waDigits}?text=${encodeURIComponent(summaryText)}`;
      window.location.href = waUrl;
    } else {
      try {
        await navigator.clipboard.writeText(summaryText);
        setCopiedFlag(true);
        setTimeout(() => setCopiedFlag(false), 2500);
        dispatchToast('Comanda copiada', 'Pégala en tu chat de WhatsApp para enviarla.', 'success');
      } catch {
        dispatchToast('Comanda lista', 'Copia el resumen para enviarlo por WhatsApp.', 'info');
      }
    }
  };

  const handleCopySummary = async () => {
    const text = buildWhatsAppSummaryText();
    try {
      await navigator.clipboard.writeText(text);
      setCopiedFlag(true);
      setTimeout(() => setCopiedFlag(false), 2000);
      dispatchToast('Comanda copiada', 'Lista para pegar en WhatsApp.', 'success');
    } catch {
      dispatchToast('No se pudo copiar', 'Intenta nuevamente.', 'warning');
    }
  };

  const handleShareMenuLink = async () => {
    const shareUrl = `${window.location.origin}/carta?branch=${encodeURIComponent(selectedTenantId)}`;
    try {
      if (navigator.share) {
        await navigator.share({
          title: `Carta Express — ${brandName}`,
          text: `Mira nuestra carta y arma tu pedido rápido aquí:`,
          url: shareUrl,
        });
        return;
      }
      await navigator.clipboard.writeText(shareUrl);
      dispatchToast('Enlace copiado', 'Compártelo en WhatsApp para abrir como Webview.', 'success');
    } catch {
      // usuario canceló share sheet
    }
  };

  return (
    <div className="min-h-screen bg-zinc-50 dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100 pb-28">
      {/* Sticky Mobile-First Header */}
      <header className="sticky top-0 z-30 bg-white/95 dark:bg-zinc-900/95 backdrop-blur-md border-b border-zinc-200/80 dark:border-zinc-800">
        <div className="max-w-lg mx-auto px-3.5 pt-3 pb-2.5 space-y-2.5">
          {/* Top Brand + Branch Row */}
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2.5 min-w-0">
              {brandLogoUrl ? (
                <img
                  src={brandLogoUrl}
                  alt={brandName}
                  className="w-9 h-9 rounded-xl object-cover border border-zinc-200 dark:border-zinc-700 shrink-0"
                />
              ) : (
                <div
                  className="w-9 h-9 rounded-xl flex items-center justify-center text-white font-black text-sm shrink-0"
                  style={{ backgroundColor: primaryColor }}
                >
                  {brandName.slice(0, 1).toUpperCase()}
                </div>
              )}
              <div className="min-w-0">
                <h1 className="text-sm font-black tracking-tight text-zinc-900 dark:text-white truncate">
                  {brandName}
                </h1>
                {availableTenants.length > 1 ? (
                  <div className="relative">
                    <button
                      type="button"
                      onClick={() => setBranchMenuOpen((o) => !o)}
                      className="inline-flex items-center gap-1 text-[11px] font-semibold text-zinc-500 dark:text-zinc-400 hover:text-zinc-800 dark:hover:text-zinc-200"
                    >
                      <MapPin className="w-3 h-3 shrink-0" style={{ color: primaryColor }} />
                      <span className="truncate max-w-[160px]">{currentBranch?.name || 'Sucursal'}</span>
                      <ChevronDown className="w-3 h-3 shrink-0" />
                    </button>
                    {branchMenuOpen && (
                      <div className="absolute left-0 top-6 z-40 w-56 rounded-2xl bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 shadow-xl py-1.5">
                        {availableTenants.map((t) => (
                          <button
                            key={t.id}
                            type="button"
                            onClick={() => {
                              setSelectedTenantId(t.id);
                              setBranchMenuOpen(false);
                            }}
                            className={`w-full text-left px-3 py-2 text-xs flex items-center justify-between gap-2 hover:bg-zinc-100 dark:hover:bg-zinc-800 ${
                              t.id === selectedTenantId ? 'font-bold text-zinc-900 dark:text-white' : 'text-zinc-600 dark:text-zinc-400'
                            }`}
                          >
                            <span className="truncate">{t.name}</span>
                            {t.id === selectedTenantId && <Check className="w-3.5 h-3.5 shrink-0" style={{ color: primaryColor }} />}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                ) : (
                  <p className="text-[11px] text-zinc-500 dark:text-zinc-400 truncate flex items-center gap-1">
                    <MapPin className="w-3 h-3 shrink-0" style={{ color: primaryColor }} />
                    {currentBranch?.name || 'Carta Digital'}
                  </p>
                )}
              </div>
            </div>

            <button
              type="button"
              onClick={handleShareMenuLink}
              title="Compartir enlace de carta"
              className="h-9 px-3 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-800 text-zinc-700 dark:text-zinc-200 text-xs font-semibold inline-flex items-center gap-1.5 active:scale-95 transition shrink-0"
            >
              <Share2 className="w-3.5 h-3.5" />
              <span>Compartir</span>
            </button>
          </div>

          {/* Search Bar */}
          <div className="relative">
            <Search className="w-4 h-4 text-zinc-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Buscar pizzas, combos, bebidas..."
              className="w-full h-11 pl-10 pr-9 rounded-2xl bg-zinc-100 dark:bg-zinc-800/90 border border-transparent focus:border-zinc-300 dark:focus:border-zinc-600 focus:bg-white dark:focus:bg-zinc-900 text-sm text-zinc-900 dark:text-white placeholder:text-zinc-400 outline-none transition"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 w-6 h-6 rounded-full bg-zinc-200 dark:bg-zinc-700 flex items-center justify-center text-zinc-600 dark:text-zinc-300"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          {/* Horizontal Category Pills */}
          <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5 -mx-1 px-1">
            <button
              type="button"
              onClick={() => setSelectedCategory('all')}
              className={`h-9 px-3.5 rounded-full text-xs font-bold whitespace-nowrap shrink-0 transition active:scale-95 ${
                selectedCategory === 'all'
                  ? 'text-white shadow-sm'
                  : 'bg-zinc-100 dark:bg-zinc-800 text-zinc-600 dark:text-zinc-300 hover:bg-zinc-200/70 dark:hover:bg-zinc-700'
              }`}
              style={selectedCategory === 'all' ? { backgroundColor: primaryColor } : undefined}
            >
              Todos ({visibleProducts.length})
            </button>
            {activeCategories.map((cat) => {
              const count = visibleProducts.filter((p) => p.category === cat.id).length;
              const isActive = selectedCategory === cat.id;
              return (
                <button
                  key={cat.id}
                  type="button"
                  onClick={() => setSelectedCategory(cat.id)}
                  className={`h-9 px-3.5 rounded-full text-xs font-bold whitespace-nowrap shrink-0 transition active:scale-95 ${
                    isActive
                      ? 'text-white shadow-sm'
                      : 'bg-zinc-100 dark:bg-zinc-800 text-zinc-600 dark:text-zinc-300 hover:bg-zinc-200/70 dark:hover:bg-zinc-700'
                  }`}
                  style={isActive ? { backgroundColor: primaryColor } : undefined}
                >
                  {cat.name} ({count})
                </button>
              );
            })}
          </div>
        </div>
      </header>

      {/* Main Product Feed */}
      <main className="max-w-lg mx-auto px-3.5 pt-3 space-y-2.5">
        {filteredProducts.length === 0 ? (
          <div className="py-16 text-center space-y-2">
            <div className="w-12 h-12 rounded-2xl bg-zinc-200/70 dark:bg-zinc-800 mx-auto flex items-center justify-center text-zinc-400">
              <Search className="w-5 h-5" />
            </div>
            <p className="text-sm font-bold text-zinc-700 dark:text-zinc-200">
              No encontramos productos
            </p>
            <p className="text-xs text-zinc-500">
              Prueba con otra palabra o selecciona otra categoría.
            </p>
            {(searchQuery || selectedCategory !== 'all') && (
              <button
                type="button"
                onClick={() => {
                  setSearchQuery('');
                  setSelectedCategory('all');
                }}
                className="mt-2 px-4 py-2 rounded-xl text-xs font-bold text-white"
                style={{ backgroundColor: primaryColor }}
              >
                Ver toda la carta
              </button>
            )}
          </div>
        ) : (
          filteredProducts.map((product) => {
            const isAvailable = resolveProductAvailability(product, selectedTenantId);
            const { price, isFrom, compareAt } = getProductDisplayPrice(product);
            const customizable = productNeedsCustomizer(product);
            const qtyInCart = cart
              .filter((c) => c.productId === product.id)
              .reduce((sum, c) => sum + c.quantity, 0);

            return (
              <div
                key={product.id}
                onClick={() => handleQuickAddOrCustomize(product, true)}
                role="button"
                tabIndex={0}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    handleQuickAddOrCustomize(product, true);
                  }
                }}
                className={`group relative flex items-stretch gap-3 p-3 rounded-2xl bg-white dark:bg-zinc-900 border transition active:scale-[0.99] cursor-pointer ${
                  isAvailable
                    ? 'border-zinc-200/80 dark:border-zinc-800 shadow-[0_1px_3px_rgba(0,0,0,0.03)] hover:border-zinc-300 dark:hover:border-zinc-700'
                    : 'border-zinc-200/60 dark:border-zinc-800/60 opacity-60'
                }`}
              >
                {/* Text Info */}
                <div className="flex-1 min-w-0 flex flex-col justify-between gap-1.5">
                  <div className="space-y-1">
                    <div className="flex items-start gap-1.5">
                      <h2 className="text-[14px] font-bold text-zinc-900 dark:text-white leading-snug line-clamp-2">
                        {product.name}
                      </h2>
                      {qtyInCart > 0 && (
                        <span
                          className="px-1.5 py-0.5 rounded-full text-[10px] font-black text-white shrink-0"
                          style={{ backgroundColor: primaryColor }}
                        >
                          {qtyInCart}
                        </span>
                      )}
                    </div>
                    {product.description && (
                      <p className="text-[12px] text-zinc-500 dark:text-zinc-400 leading-snug line-clamp-2">
                        {product.description}
                      </p>
                    )}
                    <div className="flex flex-wrap items-center gap-1 pt-0.5">
                      {!isAvailable && (
                        <span className="px-1.5 py-0.5 rounded-md bg-rose-500/15 text-rose-600 dark:text-rose-400 text-[10px] font-bold">
                          Agotado
                        </span>
                      )}
                      {product.productType === 'half_and_half' && (
                        <span className="px-1.5 py-0.5 rounded-md bg-amber-500/15 text-amber-700 dark:text-amber-300 text-[10px] font-bold inline-flex items-center gap-0.5">
                          <Sparkles className="w-2.5 h-2.5" /> Mitad y Mitad
                        </span>
                      )}
                      {customizable && product.productType !== 'half_and_half' && (
                        <span className="px-1.5 py-0.5 rounded-md bg-zinc-100 dark:bg-zinc-800 text-zinc-600 dark:text-zinc-300 text-[10px] font-semibold inline-flex items-center gap-0.5">
                          <SlidersHorizontal className="w-2.5 h-2.5" /> Personalizable
                        </span>
                      )}
                      {product.dineInOnly && (
                        <span className="px-1.5 py-0.5 rounded-md bg-blue-500/10 text-blue-600 dark:text-blue-400 text-[10px] font-semibold">
                          Solo salón
                        </span>
                      )}
                    </div>
                  </div>

                  {/* Price + Add Action */}
                  <div className="flex items-center justify-between gap-2 pt-1">
                    <div className="flex items-baseline gap-1.5">
                      {!product.hideBasePriceCard && (
                        <span className="text-[14px] font-black text-zinc-900 dark:text-white">
                          {isFrom ? 'Desde ' : ''}
                          {formatSoles(price)}
                        </span>
                      )}
                      {compareAt && compareAt > price && (
                        <span className="text-[11px] text-zinc-400 line-through">
                          {formatSoles(compareAt)}
                        </span>
                      )}
                    </div>

                    <button
                      type="button"
                      disabled={!isAvailable}
                      onClick={(e) => {
                        e.stopPropagation();
                        handleQuickAddOrCustomize(product, false);
                      }}
                      className="h-8 px-3 rounded-xl text-xs font-bold text-white inline-flex items-center gap-1 shadow-sm active:scale-95 transition disabled:opacity-40 whitespace-nowrap shrink-0"
                      style={{ backgroundColor: primaryColor }}
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>{customizable ? 'Elegir' : 'Agregar'}</span>
                    </button>
                  </div>
                </div>

                {/* Product Image */}
                <div className="w-[88px] h-[88px] rounded-xl overflow-hidden bg-zinc-100 dark:bg-zinc-800 shrink-0 self-center border border-zinc-200/60 dark:border-zinc-700/50">
                  {product.imageUrl ? (
                    <img
                      src={product.imageUrl}
                      alt={product.name}
                      loading="lazy"
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    <div className="w-full h-full flex items-center justify-center text-zinc-400 text-xs font-bold">
                      🍽️
                    </div>
                  )}
                </div>
              </div>
            );
          })
        )}
      </main>

      {/* Sticky Bottom Thumb-Zone Cart Bar */}
      {totalItemsCount > 0 && (
        <div className="fixed inset-x-0 bottom-0 z-30 p-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] bg-gradient-to-t from-zinc-50 via-zinc-50/95 to-transparent dark:from-zinc-950 dark:via-zinc-950/95 pointer-events-none">
          <div className="max-w-lg mx-auto pointer-events-auto">
            <button
              type="button"
              onClick={() => setDrawerOpen(true)}
              className="w-full h-14 px-4 rounded-2xl text-white shadow-xl flex items-center justify-between gap-3 active:scale-[0.98] transition"
              style={{ backgroundColor: primaryColor }}
            >
              <div className="flex items-center gap-2.5">
                <span className="w-7 h-7 rounded-xl bg-white/20 flex items-center justify-center text-xs font-black">
                  {totalItemsCount}
                </span>
                <div className="text-left leading-tight">
                  <div className="text-sm font-black">Ver mi comanda</div>
                  <div className="text-[10px] text-white/85">Toca para revisar y enviar a WhatsApp</div>
                </div>
              </div>
              <div className="flex items-center gap-1.5 font-black text-base shrink-0">
                <span>{formatSoles(subtotal)}</span>
                <ShoppingBag className="w-4 h-4" />
              </div>
            </button>
          </div>
        </div>
      )}

      {/* Product Customizer Modal (100% de lógicas, tamaños, extras y sub-extras del ERP) */}
      <ProductCustomizerModal
        product={customizingProduct}
        isOpen={Boolean(customizingProduct)}
        onClose={() => setCustomizingProduct(null)}
        onAddToCart={handleAddToCart}
        mode="storefront"
        previewTenantId={selectedTenantId}
      />

      {/* Ergonomic Mobile Comanda Bottom Sheet */}
      {drawerOpen && (
        <div
          className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-end justify-center"
          onClick={() => setDrawerOpen(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-lg max-h-[88vh] rounded-t-3xl bg-white dark:bg-zinc-900 border-t border-zinc-200 dark:border-zinc-800 flex flex-col overflow-hidden shadow-2xl"
          >
            {/* Sheet Handle & Header */}
            <div className="pt-2.5 pb-3 px-4 border-b border-zinc-200 dark:border-zinc-800 flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <span className="text-lg">🧾</span>
                <div>
                  <h3 className="text-sm font-black text-zinc-900 dark:text-white">
                    Tu Comanda ({totalItemsCount})
                  </h3>
                  <p className="text-[11px] text-zinc-500">
                    {currentBranch?.name || brandName}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setDrawerOpen(false)}
                className="w-9 h-9 rounded-full bg-zinc-100 dark:bg-zinc-800 flex items-center justify-center text-zinc-500"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Scrollable Body */}
            <div className="flex-1 overflow-y-auto px-4 py-3 space-y-3">
              {syncedMessage && (
                <div className="p-3 rounded-2xl bg-emerald-500/10 border border-emerald-500/30 text-xs font-semibold text-emerald-700 dark:text-emerald-300">
                  {syncedMessage}
                </div>
              )}

              {cart.length === 0 ? (
                <p className="text-center text-xs text-zinc-500 py-8">
                  Tu comanda está vacía. Agrega productos desde la carta.
                </p>
              ) : (
                <>
                  {/* Items */}
                  <div className="space-y-2">
                    {cart.map((it) => (
                      <div
                        key={it.itemId}
                        className="p-3 rounded-2xl bg-zinc-50 dark:bg-zinc-800/60 border border-zinc-200/80 dark:border-zinc-700/60 space-y-1.5"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <div className="text-xs font-black text-zinc-900 dark:text-white leading-snug">
                              {it.productName}
                              {it.size?.name ? ` (${it.size.name})` : ''}
                            </div>
                            {it.halfAndHalf && (
                              <div className="text-[11px] text-zinc-600 dark:text-zinc-400">
                                • Mitades: {it.halfAndHalf.firstHalfName} / {it.halfAndHalf.secondHalfName}
                              </div>
                            )}
                            {it.subOptions.length > 0 && (
                              <div className="mt-0.5 space-y-0.5">
                                {it.subOptions.map((so, idx) => (
                                  <div key={idx} className="text-[11px] text-zinc-600 dark:text-zinc-400">
                                    • <span className="font-semibold">{so.groupName}:</span> {so.choiceName}
                                    {so.quantity && so.quantity > 1 ? ` x${so.quantity}` : ''}
                                    {so.priceDelta > 0 ? ` (+${formatSoles(so.priceDelta * (so.quantity || 1))})` : ''}
                                  </div>
                                ))}
                              </div>
                            )}
                            {it.extras.length > 0 && (
                              <div className="text-[11px] text-orange-700 dark:text-orange-300 mt-0.5">
                                + Extras: {it.extras.map((e) => `${e.name}${e.quantity > 1 ? ` x${e.quantity}` : ''}`).join(', ')}
                              </div>
                            )}
                            {it.notes && (
                              <div className="text-[11px] italic text-zinc-500 mt-0.5">
                                Nota: {it.notes}
                              </div>
                            )}
                          </div>
                          <span className="text-xs font-black text-zinc-900 dark:text-white shrink-0">
                            {formatSoles(it.totalPrice)}
                          </span>
                        </div>

                        <div className="flex items-center justify-between pt-1">
                          <div className="inline-flex items-center gap-1 bg-white dark:bg-zinc-900 rounded-xl border border-zinc-200 dark:border-zinc-700 p-0.5">
                            <button
                              type="button"
                              onClick={() => updateCartItemQty(it.itemId, -1)}
                              className="w-7 h-7 rounded-lg flex items-center justify-center text-zinc-600 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800"
                            >
                              {it.quantity === 1 ? <Trash2 className="w-3.5 h-3.5 text-rose-500" /> : <Minus className="w-3.5 h-3.5" />}
                            </button>
                            <span className="w-6 text-center text-xs font-black">{it.quantity}</span>
                            <button
                              type="button"
                              onClick={() => updateCartItemQty(it.itemId, 1)}
                              className="w-7 h-7 rounded-lg flex items-center justify-center text-zinc-600 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800"
                            >
                              <Plus className="w-3.5 h-3.5" />
                            </button>
                          </div>
                          <span className="text-[11px] text-zinc-400">
                            {formatSoles(it.unitPrice)} c/u
                          </span>
                        </div>
                      </div>
                    ))}
                  </div>

                  {/* Quick Delivery / Payment Controls */}
                  <div className="space-y-2.5 pt-2 border-t border-zinc-200 dark:border-zinc-800">
                    <div className="grid grid-cols-2 gap-2">
                      <button
                        type="button"
                        onClick={() => setDeliveryType('delivery')}
                        className={`h-10 rounded-xl border text-xs font-bold inline-flex items-center justify-center gap-1.5 transition ${
                          deliveryType === 'delivery'
                            ? 'border-transparent text-white'
                            : 'border-zinc-200 dark:border-zinc-700 text-zinc-600 dark:text-zinc-300'
                        }`}
                        style={deliveryType === 'delivery' ? { backgroundColor: primaryColor } : undefined}
                      >
                        <Truck className="w-3.5 h-3.5" />
                        Delivery
                      </button>
                      <button
                        type="button"
                        onClick={() => setDeliveryType('recojo')}
                        className={`h-10 rounded-xl border text-xs font-bold inline-flex items-center justify-center gap-1.5 transition ${
                          deliveryType === 'recojo'
                            ? 'border-transparent text-white'
                            : 'border-zinc-200 dark:border-zinc-700 text-zinc-600 dark:text-zinc-300'
                        }`}
                        style={deliveryType === 'recojo' ? { backgroundColor: primaryColor } : undefined}
                      >
                        <Store className="w-3.5 h-3.5" />
                        Recojo en local
                      </button>
                    </div>

                    <input
                      type="text"
                      value={customerName}
                      onChange={(e) => setCustomerName(e.target.value)}
                      placeholder="Tu nombre (opcional)"
                      className="w-full h-10 px-3 rounded-xl bg-zinc-100 dark:bg-zinc-800 text-xs text-zinc-900 dark:text-white placeholder:text-zinc-400 outline-none"
                    />

                    {deliveryType === 'delivery' && (
                      <div className="space-y-2">
                        <input
                          type="text"
                          value={address}
                          onChange={(e) => setAddress(e.target.value)}
                          placeholder="Dirección de entrega"
                          className="w-full h-10 px-3 rounded-xl bg-zinc-100 dark:bg-zinc-800 text-xs text-zinc-900 dark:text-white placeholder:text-zinc-400 outline-none"
                        />
                        <input
                          type="text"
                          value={reference}
                          onChange={(e) => setReference(e.target.value)}
                          placeholder="Referencia (opcional)"
                          className="w-full h-10 px-3 rounded-xl bg-zinc-100 dark:bg-zinc-800 text-xs text-zinc-900 dark:text-white placeholder:text-zinc-400 outline-none"
                        />
                      </div>
                    )}

                    <div className="grid grid-cols-3 gap-1.5">
                      {(
                        [
                          { id: 'yape_plin', label: 'Yape / Plin' },
                          { id: 'efectivo', label: 'Efectivo' },
                          { id: 'tarjeta', label: 'Tarjeta' },
                        ] as const
                      ).map((pm) => (
                        <button
                          key={pm.id}
                          type="button"
                          onClick={() => setPaymentMethod(pm.id)}
                          className={`h-9 rounded-xl text-[11px] font-bold border transition ${
                            paymentMethod === pm.id
                              ? 'border-zinc-900 dark:border-white bg-zinc-900 dark:bg-white text-white dark:text-zinc-900'
                              : 'border-zinc-200 dark:border-zinc-700 text-zinc-600 dark:text-zinc-300'
                          }`}
                        >
                          {pm.label}
                        </button>
                      ))}
                    </div>
                  </div>
                </>
              )}
            </div>

            {/* Footer Submit Actions */}
            {cart.length > 0 && (
              <div className="p-4 pb-[max(1rem,env(safe-area-inset-bottom))] border-t border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 space-y-2.5">
                <div className="flex items-center justify-between text-sm font-black">
                  <span>Subtotal</span>
                  <span>{formatSoles(subtotal)}</span>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={handleCopySummary}
                    className="h-12 px-3.5 rounded-2xl border border-zinc-200 dark:border-zinc-700 text-xs font-bold text-zinc-700 dark:text-zinc-200 inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 active:scale-95 transition"
                  >
                    {copiedFlag ? <Check className="w-4 h-4 text-emerald-500" /> : <Copy className="w-4 h-4" />}
                    <span>{copiedFlag ? 'Copiado' : 'Copiar'}</span>
                  </button>
                  <button
                    type="button"
                    disabled={isSubmitting}
                    onClick={handleSubmitToWhatsApp}
                    className="flex-1 h-12 px-4 rounded-2xl text-white text-sm font-black inline-flex items-center justify-center gap-2 shadow-lg active:scale-[0.98] transition whitespace-nowrap disabled:opacity-60"
                    style={{ backgroundColor: '#25D366' }}
                  >
                    <Send className="w-4 h-4" />
                    <span>{isSubmitting ? 'Enviando...' : 'Enviar a WhatsApp'}</span>
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
