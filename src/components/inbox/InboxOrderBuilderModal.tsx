import React, { useState, useMemo } from 'react';
import {
  X,
  ShoppingBag,
  Plus,
  Minus,
  Tag,
  MapPin,
  Link2,
  CheckCircle2,
  Search,
  SlidersHorizontal,
  Trash2,
  Store,
  Truck,
  Sparkles,
  Pizza,
  Layers,
} from 'lucide-react';
import { Order, OrderItem, PaymentMethod, Product } from '../../types/catalog';
import { useBenefits } from '../../context/BenefitsContext';
import { ProductCustomizerModal } from '../common/ProductCustomizerModal';
import {
  resolveProductAvailability,
  resolveProductDisplayPrice,
} from '../../utils/productPricing';

interface InboxOrderBuilderModalProps {
  isOpen: boolean;
  onClose: () => void;
  customerName: string;
  customerPhone: string;
  initialAddress?: string;
  savedAddresses?: Array<{ label: string; address: string; reference?: string }>;
  preselectedItems?: Array<{ product: Product; quantity: number; unitPrice: number }>;
  products: Product[];
  tenantId: string;
  storefrontUrl: string;
  primaryColor: string;
  onCreateOrder: (
    orderData: Omit<Order, 'id' | 'orderNumber' | 'createdAt' | 'status'>
  ) => Order;
  onOrderCreatedInChat: (order: Order, sendPaymentLink: boolean) => void;
}

function getProductLogicBadges(p: Product): string[] {
  const badges: string[] = [];
  if (p.productType === 'half_and_half') badges.push('Mitad y Mitad');
  if (p.productType === 'apparel') badges.push('Talla/Color');
  if (p.hasSizes && p.sizes && p.sizes.length > 0) badges.push(`${p.sizes.length} tamaños`);
  if (p.subOptions && p.subOptions.length > 0) {
    const hasNested = p.subOptions.some((g) =>
      (g.choices || []).some((c) => Array.isArray(c.nestedChoices) && c.nestedChoices.length > 0)
    );
    badges.push(hasNested ? 'Opciones + Sub-opc.' : `${p.subOptions.length} opc.`);
  }
  if (p.allowedExtras && p.allowedExtras.length > 0) badges.push('Extras');
  return badges;
}

function productNeedsCustomizer(p: Product): boolean {
  return Boolean(
    (p.hasSizes && p.sizes && p.sizes.length > 0) ||
      (p.subOptions && p.subOptions.length > 0) ||
      (p.allowedExtras && p.allowedExtras.length > 0) ||
      p.productType === 'half_and_half' ||
      p.productType === 'apparel'
  );
}

const PAYMENT_OPTIONS: Array<{ id: PaymentMethod; label: string }> = [
  { id: 'yape_plin', label: 'Yape / Plin' },
  { id: 'efectivo', label: 'Efectivo' },
  { id: 'culqi', label: 'Culqi (Link)' },
  { id: 'transferencia', label: 'Transferencia' },
];

export const InboxOrderBuilderModal: React.FC<InboxOrderBuilderModalProps> = ({
  isOpen,
  onClose,
  customerName,
  customerPhone,
  initialAddress = '',
  savedAddresses = [],
  preselectedItems = [],
  products,
  tenantId,
  storefrontUrl,
  primaryColor,
  onCreateOrder,
  onOrderCreatedInChat,
}) => {
  const { validateCoupon, registerCouponUsage } = useBenefits();

  const [cart, setCart] = useState<OrderItem[]>(() =>
    preselectedItems.map((it, idx) => ({
      itemId: `chat_pre_${Date.now()}_${idx}`,
      productId: it.product.id,
      productName: it.product.name,
      productImage: it.product.imageUrl || '',
      subOptions: [],
      extras: [],
      unitPrice: it.unitPrice,
      quantity: it.quantity,
      totalPrice: it.unitPrice * it.quantity,
    }))
  );
  const [productSearch, setProductSearch] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<string>('all');
  const [customizingProduct, setCustomizingProduct] = useState<Product | null>(null);

  const defaultIsDelivery = Boolean(
    initialAddress && !initialAddress.toLowerCase().includes('recojo')
  );
  const [fulfillmentMode, setFulfillmentMode] = useState<'pickup' | 'delivery'>(
    defaultIsDelivery ? 'delivery' : 'pickup'
  );
  const [address, setAddress] = useState(
    initialAddress || savedAddresses[0]?.address || 'Recojo en Tienda'
  );
  const [deliveryZoneFee, setDeliveryZoneFee] = useState<number>(defaultIsDelivery ? 6 : 0);
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('yape_plin');
  const [couponCode, setCouponCode] = useState('');
  const [appliedDiscount, setAppliedDiscount] = useState(0);
  const [couponFeedback, setCouponFeedback] = useState<string | null>(null);
  const [sendStorePayLink, setSendStorePayLink] = useState(false);

  const branchAvailableProducts = useMemo(
    () => products.filter((p) => resolveProductAvailability(p, tenantId)),
    [products, tenantId]
  );

  const categories = useMemo(() => {
    const map = new Map<string, number>();
    for (const p of branchAvailableProducts) {
      const cat = String(p.category || 'otros').trim();
      map.set(cat, (map.get(cat) || 0) + 1);
    }
    return Array.from(map.entries()).map(([id, count]) => ({
      id,
      label: id.charAt(0).toUpperCase() + id.slice(1).replace(/_/g, ' '),
      count,
    }));
  }, [branchAvailableProducts]);

  const filteredProducts = useMemo(() => {
    const q = productSearch.trim().toLowerCase();
    return branchAvailableProducts.filter((p) => {
      if (selectedCategory !== 'all' && String(p.category || 'otros').trim() !== selectedCategory) {
        return false;
      }
      if (!q) return true;
      return (
        p.name.toLowerCase().includes(q) ||
        (p.category || '').toLowerCase().includes(q) ||
        (p.description || '').toLowerCase().includes(q)
      );
    });
  }, [branchAvailableProducts, selectedCategory, productSearch]);

  const cartQtyByProduct = useMemo(() => {
    const map = new Map<string, number>();
    for (const item of cart) {
      map.set(item.productId, (map.get(item.productId) || 0) + item.quantity);
    }
    return map;
  }, [cart]);

  if (!isOpen) return null;

  const effectiveDeliveryFee = fulfillmentMode === 'pickup' ? 0 : deliveryZoneFee;
  const subtotal = cart.reduce((sum, it) => sum + it.unitPrice * it.quantity, 0);
  const total = Math.max(0, subtotal + effectiveDeliveryFee - appliedDiscount);
  const totalItemsCount = cart.reduce((sum, it) => sum + it.quantity, 0);

  const mergeOrderItemIntoCart = (item: OrderItem) => {
    setCart((prev) => {
      const idx = prev.findIndex(
        (i) =>
          i.productId === item.productId &&
          i.size?.id === item.size?.id &&
          (i.notes || '') === (item.notes || '') &&
          JSON.stringify(i.subOptions || []) === JSON.stringify(item.subOptions || []) &&
          JSON.stringify(i.extras || []) === JSON.stringify(item.extras || []) &&
          JSON.stringify(i.halfAndHalf || null) === JSON.stringify(item.halfAndHalf || null) &&
          JSON.stringify(i.apparelSelection || null) === JSON.stringify(item.apparelSelection || null)
      );
      if (idx >= 0) {
        return prev.map((existing, k) => {
          if (k !== idx) return existing;
          const nextQty = existing.quantity + item.quantity;
          return {
            ...existing,
            quantity: nextQty,
            totalPrice: existing.unitPrice * nextQty,
          };
        });
      }
      return [...prev, item];
    });
  };

  const handleSelectProduct = (prod: Product, forceCustomize = false) => {
    if (forceCustomize || productNeedsCustomizer(prod)) {
      setCustomizingProduct(prod);
      return;
    }
    const unitPrice = resolveProductDisplayPrice(prod, tenantId);
    mergeOrderItemIntoCart({
      itemId: `chat_pos_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      productId: prod.id,
      productName: prod.name,
      productImage: prod.imageUrl || '',
      subOptions: [],
      extras: [],
      unitPrice,
      quantity: 1,
      totalPrice: unitPrice,
    });
  };

  const handleQtyDelta = (itemId: string, delta: number) => {
    setCart((prev) =>
      prev
        .map((i) => {
          if (i.itemId !== itemId) return i;
          const nextQty = i.quantity + delta;
          return { ...i, quantity: nextQty, totalPrice: i.unitPrice * nextQty };
        })
        .filter((i) => i.quantity > 0)
    );
  };

  const handleRemoveItem = (itemId: string) => {
    setCart((prev) => prev.filter((i) => i.itemId !== itemId));
  };

  const handleApplyCoupon = () => {
    if (!couponCode.trim()) return;
    const res = validateCoupon(couponCode.trim(), subtotal);
    if (res.valid) {
      setAppliedDiscount(res.discountAmount);
      setCouponFeedback(`Cupón aplicado: -S/ ${res.discountAmount.toFixed(2)}`);
    } else {
      setAppliedDiscount(0);
      setCouponFeedback(res.error || 'Cupón no válido');
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (cart.length === 0) return;

    const isPickup = fulfillmentMode === 'pickup';
    const created = onCreateOrder({
      tenantId,
      channel: isPickup ? 'pos-takeaway' : 'pos-delivery',
      customerName: customerName || 'Cliente Chat',
      customerPhone,
      deliveryAddress: isPickup ? 'Recojo en Tienda' : address.trim() || 'Delivery por confirmar',
      deliveryReference: `Generado desde Bandeja Omnicanal (${storefrontUrl})`,
      paymentMethod,
      paymentStatus: 'pendiente',
      subtotal,
      deliveryFee: effectiveDeliveryFee,
      discount: appliedDiscount,
      couponCode: appliedDiscount > 0 ? couponCode.trim().toUpperCase() : undefined,
      total,
      estimatedMinutes: 30,
      items: cart,
    });

    if (appliedDiscount > 0 && couponCode.trim()) {
      registerCouponUsage(couponCode.trim());
    }

    onOrderCreatedInChat(created, sendStorePayLink);
    onClose();
  };

  return (
    <>
      <div
        onClick={onClose}
        className="fixed inset-0 z-50 bg-black/55 backdrop-blur-sm flex items-center justify-center p-2 sm:p-4"
      >
        <div
          onClick={(e) => e.stopPropagation()}
          className="w-full max-w-5xl h-[90vh] max-h-[820px] rounded-2xl border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 shadow-2xl flex flex-col overflow-hidden"
        >
          {/* Cabecera */}
          <div className="px-5 py-3.5 border-b border-zinc-200 dark:border-zinc-800 flex items-center justify-between gap-3 shrink-0 bg-zinc-50/70 dark:bg-zinc-900">
            <div className="flex items-center gap-2.5 min-w-0">
              <span
                className="w-9 h-9 rounded-xl flex items-center justify-center text-white shrink-0 shadow-xs"
                style={{ backgroundColor: primaryColor }}
              >
                <ShoppingBag className="w-4 h-4" />
              </span>
              <div className="min-w-0">
                <h2 className="font-extrabold text-sm text-zinc-900 dark:text-white truncate">
                  Crear Pedido POS — {customerName}
                </h2>
                <p className="text-[11px] text-zinc-500 font-mono truncate">
                  {customerPhone} · Todas las lógicas de tamaños, extras, opciones y sub-opciones activas
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={onClose}
              className="p-2 rounded-xl text-zinc-500 hover:bg-zinc-200/70 dark:hover:bg-zinc-800 cursor-pointer shrink-0"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {/* Cuerpo 2 columnas POS */}
          <form onSubmit={handleSubmit} className="flex-1 min-h-0 flex flex-col lg:flex-row overflow-hidden">
            {/* COLUMNA IZQUIERDA: CATÁLOGO DINÁMICO CON CATEGORÍAS Y TARJETAS */}
            <div className="lg:w-[58%] flex flex-col min-h-0 border-b lg:border-b-0 lg:border-r border-zinc-200 dark:border-zinc-800 bg-zinc-50/40 dark:bg-zinc-950/30">
              {/* Buscador + Categorías */}
              <div className="p-3.5 space-y-2.5 border-b border-zinc-200/80 dark:border-zinc-800 bg-white dark:bg-zinc-900/80 shrink-0">
                <div className="relative">
                  <Search className="w-4 h-4 text-zinc-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="text"
                    value={productSearch}
                    onChange={(e) => setProductSearch(e.target.value)}
                    placeholder="Buscar producto, pizza, promo, bebida o extra..."
                    className="w-full pl-9 pr-3 py-2 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-800/80 text-xs text-zinc-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-emerald-500/40"
                  />
                </div>

                {/* Pestañas de Categorías */}
                <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5">
                  <button
                    type="button"
                    onClick={() => setSelectedCategory('all')}
                    className={`px-2.5 py-1 rounded-lg text-[11px] font-bold transition-all whitespace-nowrap shrink-0 cursor-pointer ${
                      selectedCategory === 'all'
                        ? 'text-white shadow-xs'
                        : 'bg-zinc-100 dark:bg-zinc-800 text-zinc-600 dark:text-zinc-300 hover:bg-zinc-200/80 dark:hover:bg-zinc-700'
                    }`}
                    style={selectedCategory === 'all' ? { backgroundColor: primaryColor } : undefined}
                  >
                    Todos ({branchAvailableProducts.length})
                  </button>
                  {categories.map((cat) => (
                    <button
                      key={cat.id}
                      type="button"
                      onClick={() => setSelectedCategory(cat.id)}
                      className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold transition-all whitespace-nowrap shrink-0 cursor-pointer ${
                        selectedCategory === cat.id
                          ? 'text-white shadow-xs'
                          : 'bg-zinc-100 dark:bg-zinc-800 text-zinc-600 dark:text-zinc-300 hover:bg-zinc-200/80 dark:hover:bg-zinc-700'
                      }`}
                      style={selectedCategory === cat.id ? { backgroundColor: primaryColor } : undefined}
                    >
                      {cat.label} ({cat.count})
                    </button>
                  ))}
                </div>
              </div>

              {/* Grilla de Productos */}
              <div className="flex-1 overflow-y-auto p-3.5">
                {filteredProducts.length === 0 ? (
                  <div className="h-full flex flex-col items-center justify-center text-center py-10 text-zinc-400">
                    <Pizza className="w-8 h-8 mb-2 opacity-40" />
                    <p className="text-xs font-semibold">No se encontraron productos disponibles</p>
                    <p className="text-[11px]">Prueba con otro nombre o categoría</p>
                  </div>
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    {filteredProducts.map((p) => {
                      const price = resolveProductDisplayPrice(p, tenantId);
                      const needsConfig = productNeedsCustomizer(p);
                      const badges = getProductLogicBadges(p);
                      const qtyInCart = cartQtyByProduct.get(p.id) || 0;

                      return (
                        <div
                          key={p.id}
                          onClick={() => handleSelectProduct(p)}
                          className={`group relative rounded-xl border p-2.5 bg-white dark:bg-zinc-900 cursor-pointer transition-all hover:shadow-md flex items-start gap-2.5 ${
                            qtyInCart > 0
                              ? 'border-emerald-500/80 ring-1 ring-emerald-500/20'
                              : 'border-zinc-200/90 dark:border-zinc-800 hover:border-emerald-500/50'
                          }`}
                        >
                          {/* Miniatura */}
                          <div className="w-14 h-14 rounded-lg bg-zinc-100 dark:bg-zinc-800 shrink-0 overflow-hidden flex items-center justify-center relative">
                            {p.imageUrl ? (
                              <img
                                src={p.imageUrl}
                                alt={p.name}
                                className="w-full h-full object-cover group-hover:scale-105 transition-transform"
                              />
                            ) : (
                              <Pizza className="w-5 h-5 text-zinc-400" />
                            )}
                            {qtyInCart > 0 && (
                              <span className="absolute -top-1 -right-1 min-w-[20px] h-5 px-1 rounded-full bg-emerald-600 text-white text-[10px] font-extrabold flex items-center justify-center shadow-sm">
                                {qtyInCart}
                              </span>
                            )}
                          </div>

                          {/* Info y Lógicas */}
                          <div className="min-w-0 flex-1 space-y-1">
                            <div className="text-xs font-bold text-zinc-900 dark:text-white leading-snug line-clamp-2">
                              {p.name}
                            </div>

                            {badges.length > 0 && (
                              <div className="flex flex-wrap gap-1">
                                {badges.slice(0, 3).map((b) => (
                                  <span
                                    key={b}
                                    className="inline-flex items-center gap-0.5 text-[9px] font-bold px-1.5 py-0.5 rounded bg-indigo-50 dark:bg-indigo-950/60 text-indigo-600 dark:text-indigo-300"
                                  >
                                    <Layers className="w-2.5 h-2.5" />
                                    {b}
                                  </span>
                                ))}
                              </div>
                            )}

                            <div className="flex items-center justify-between gap-2 pt-0.5">
                              <span className="text-xs font-extrabold font-mono text-emerald-600 dark:text-emerald-400">
                                {p.hasSizes && p.sizes.length > 0 ? 'Desde ' : ''}S/ {price.toFixed(2)}
                              </span>

                              <div className="flex items-center gap-1">
                                {!needsConfig && (
                                  <button
                                    type="button"
                                    title="Agregar nota o personalizar"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      handleSelectProduct(p, true);
                                    }}
                                    className="p-1 rounded-md text-zinc-400 hover:text-indigo-600 hover:bg-indigo-50 dark:hover:bg-indigo-950/50 transition-colors"
                                  >
                                    <SlidersHorizontal className="w-3.5 h-3.5" />
                                  </button>
                                )}
                                <span
                                  className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[10px] font-bold text-white shadow-xs"
                                  style={{ backgroundColor: needsConfig ? '#4f46e5' : primaryColor }}
                                >
                                  {needsConfig ? (
                                    <>
                                      <SlidersHorizontal className="w-2.5 h-2.5" />
                                      Elegir
                                    </>
                                  ) : (
                                    <>
                                      <Plus className="w-2.5 h-2.5" />
                                      Agregar
                                    </>
                                  )}
                                </span>
                              </div>
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>

            {/* COLUMNA DERECHA: CARRITO DETALLADO + DELIVERY + PAGO */}
            <div className="lg:w-[42%] flex flex-col min-h-0 bg-white dark:bg-zinc-900">
              <div className="flex-1 overflow-y-auto p-4 space-y-3.5">
                {/* Resumen del Carrito */}
                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-extrabold uppercase tracking-wider text-zinc-700 dark:text-zinc-200 flex items-center gap-1.5">
                      <ShoppingBag className="w-3.5 h-3.5 text-emerald-600" />
                      Detalle del Pedido ({totalItemsCount})
                    </span>
                    {cart.length > 0 && (
                      <button
                        type="button"
                        onClick={() => setCart([])}
                        className="text-[11px] font-semibold text-rose-500 hover:underline cursor-pointer"
                      >
                        Vaciar
                      </button>
                    )}
                  </div>

                  {cart.length === 0 ? (
                    <div className="rounded-xl border border-dashed border-zinc-300 dark:border-zinc-700 p-5 text-center space-y-1">
                      <Sparkles className="w-5 h-5 mx-auto text-zinc-400" />
                      <p className="text-xs font-semibold text-zinc-600 dark:text-zinc-300">
                        Carrito vacío
                      </p>
                      <p className="text-[11px] text-zinc-400">
                        Toca cualquier producto de la izquierda para elegir tamaños, sabores, sub-opciones y extras.
                      </p>
                    </div>
                  ) : (
                    <div className="rounded-xl border border-zinc-200 dark:border-zinc-800 divide-y divide-zinc-100 dark:divide-zinc-800 max-h-[250px] overflow-y-auto">
                      {cart.map((item) => (
                        <div key={item.itemId} className="p-2.5 flex items-start justify-between gap-2 text-xs">
                          <div className="min-w-0 flex-1 space-y-0.5">
                            <div className="font-bold text-zinc-900 dark:text-white leading-snug">
                              {item.productName}
                              {item.size?.name && (
                                <span className="ml-1 text-[10px] font-bold px-1.5 py-0.5 rounded bg-zinc-100 dark:bg-zinc-800 text-zinc-600 dark:text-zinc-300">
                                  {item.size.name}
                                </span>
                              )}
                            </div>

                            {item.halfAndHalf && (
                              <div className="text-[11px] text-indigo-600 dark:text-indigo-400 font-medium">
                                🍕 Mitades: {item.halfAndHalf.firstHalfName} / {item.halfAndHalf.secondHalfName}
                              </div>
                            )}

                            {item.apparelSelection && (
                              <div className="text-[11px] text-indigo-600 dark:text-indigo-400 font-medium">
                                👕 {[item.apparelSelection.colorName, item.apparelSelection.sizeName ? `Talla ${item.apparelSelection.sizeName}` : ''].filter(Boolean).join(' · ')}
                              </div>
                            )}

                            {item.subOptions && item.subOptions.length > 0 && (
                              <div className="text-[11px] text-zinc-500 dark:text-zinc-400 leading-snug">
                                {item.subOptions
                                  .map(
                                    (s) =>
                                      `${s.groupName}: ${s.choiceName}${
                                        s.quantity && s.quantity > 1 ? ` x${s.quantity}` : ''
                                      }`
                                  )
                                  .join(' · ')}
                              </div>
                            )}

                            {item.extras && item.extras.length > 0 && (
                              <div className="text-[11px] text-emerald-600 dark:text-emerald-400 font-medium">
                                + {item.extras.map((ex) => `${ex.quantity}x ${ex.name}`).join(', ')}
                              </div>
                            )}

                            {item.notes && (
                              <div className="text-[11px] italic text-amber-600 dark:text-amber-400">
                                Nota: {item.notes}
                              </div>
                            )}
                          </div>

                          <div className="flex flex-col items-end gap-1.5 shrink-0">
                            <span className="font-mono font-extrabold text-zinc-900 dark:text-white">
                              S/ {(item.unitPrice * item.quantity).toFixed(2)}
                            </span>
                            <div className="flex items-center gap-1">
                              <button
                                type="button"
                                onClick={() => handleQtyDelta(item.itemId, -1)}
                                className="w-6 h-6 rounded-lg bg-zinc-100 dark:bg-zinc-800 flex items-center justify-center hover:bg-zinc-200 dark:hover:bg-zinc-700 cursor-pointer"
                              >
                                <Minus className="w-3 h-3" />
                              </button>
                              <span className="font-mono font-bold w-5 text-center">{item.quantity}</span>
                              <button
                                type="button"
                                onClick={() => handleQtyDelta(item.itemId, 1)}
                                className="w-6 h-6 rounded-lg bg-zinc-100 dark:bg-zinc-800 flex items-center justify-center hover:bg-zinc-200 dark:hover:bg-zinc-700 cursor-pointer"
                              >
                                <Plus className="w-3 h-3" />
                              </button>
                              <button
                                type="button"
                                onClick={() => handleRemoveItem(item.itemId)}
                                className="w-6 h-6 rounded-lg text-zinc-400 hover:text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-950/40 flex items-center justify-center cursor-pointer"
                              >
                                <Trash2 className="w-3 h-3" />
                              </button>
                            </div>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                {/* Modalidad: Recojo vs Delivery */}
                <div className="space-y-2">
                  <div className="grid grid-cols-2 gap-1.5 p-1 rounded-xl bg-zinc-100 dark:bg-zinc-800">
                    <button
                      type="button"
                      onClick={() => {
                        setFulfillmentMode('pickup');
                        setDeliveryZoneFee(0);
                      }}
                      className={`flex items-center justify-center gap-1.5 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                        fulfillmentMode === 'pickup'
                          ? 'bg-white dark:bg-zinc-900 text-zinc-900 dark:text-white shadow-xs'
                          : 'text-zinc-500 hover:text-zinc-800 dark:hover:text-zinc-200'
                      }`}
                    >
                      <Store className="w-3.5 h-3.5" />
                      Recojo en Tienda
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setFulfillmentMode('delivery');
                        if (deliveryZoneFee === 0) setDeliveryZoneFee(6);
                        if (address === 'Recojo en Tienda') {
                          setAddress(savedAddresses[0]?.address || '');
                        }
                      }}
                      className={`flex items-center justify-center gap-1.5 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                        fulfillmentMode === 'delivery'
                          ? 'bg-white dark:bg-zinc-900 text-zinc-900 dark:text-white shadow-xs'
                          : 'text-zinc-500 hover:text-zinc-800 dark:hover:text-zinc-200'
                      }`}
                    >
                      <Truck className="w-3.5 h-3.5" />
                      Delivery
                    </button>
                  </div>

                  {fulfillmentMode === 'delivery' && (
                    <div className="space-y-2">
                      <div className="grid grid-cols-3 gap-2">
                        <div className="col-span-2 relative">
                          <MapPin className="w-3.5 h-3.5 text-zinc-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                          <input
                            type="text"
                            value={address}
                            onChange={(e) => setAddress(e.target.value)}
                            placeholder="Dirección exacta de entrega..."
                            className="w-full pl-8 pr-2.5 py-1.5 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-800 text-xs"
                          />
                        </div>
                        <select
                          value={deliveryZoneFee}
                          onChange={(e) => setDeliveryZoneFee(Number(e.target.value))}
                          className="px-2 py-1.5 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-800 text-xs font-mono"
                        >
                          <option value={5}>S/ 5.00</option>
                          <option value={6}>S/ 6.00</option>
                          <option value={8}>S/ 8.00</option>
                          <option value={10}>S/ 10.00</option>
                          <option value={12}>S/ 12.00</option>
                          <option value={15}>S/ 15.00</option>
                        </select>
                      </div>
                      {savedAddresses.length > 0 && (
                        <div className="flex flex-wrap gap-1">
                          {savedAddresses.map((sa, idx) => (
                            <button
                              key={idx}
                              type="button"
                              onClick={() => setAddress(sa.address)}
                              className="text-[10px] px-2 py-0.5 rounded-full bg-zinc-100 dark:bg-zinc-800 text-zinc-700 dark:text-zinc-300 hover:bg-emerald-500/15"
                            >
                              📍 {sa.label}: {sa.address}
                            </button>
                          ))}
                        </div>
                      )}
                    </div>
                  )}
                </div>

                {/* Método de pago (chips rápidos) */}
                <div className="space-y-1.5">
                  <label className="text-[11px] font-bold text-zinc-600 dark:text-zinc-400">
                    Método de pago
                  </label>
                  <div className="grid grid-cols-2 gap-1.5">
                    {PAYMENT_OPTIONS.map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => {
                          setPaymentMethod(opt.id);
                          if (opt.id === 'culqi') setSendStorePayLink(true);
                        }}
                        className={`py-1.5 px-2.5 rounded-xl text-[11px] font-bold border transition-all cursor-pointer ${
                          paymentMethod === opt.id
                            ? 'border-emerald-500 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300'
                            : 'border-zinc-200 dark:border-zinc-700 text-zinc-600 dark:text-zinc-300 hover:bg-zinc-50 dark:hover:bg-zinc-800'
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Cupón */}
                <div className="space-y-1">
                  <div className="flex gap-1.5">
                    <div className="relative flex-1">
                      <Tag className="w-3.5 h-3.5 text-zinc-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                      <input
                        type="text"
                        value={couponCode}
                        onChange={(e) => setCouponCode(e.target.value.toUpperCase())}
                        placeholder="Cupón (ej. KHALESSI10)"
                        className="w-full pl-8 pr-2.5 py-1.5 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-800 text-xs font-mono"
                      />
                    </div>
                    <button
                      type="button"
                      onClick={handleApplyCoupon}
                      className="px-3 py-1.5 rounded-xl bg-zinc-900 dark:bg-white text-white dark:text-zinc-950 text-xs font-bold whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      Aplicar
                    </button>
                  </div>
                  {couponFeedback && (
                    <p className="text-[11px] text-emerald-600 dark:text-emerald-400">{couponFeedback}</p>
                  )}
                </div>

                <label className="flex items-center gap-2 text-xs text-zinc-700 dark:text-zinc-300 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={sendStorePayLink}
                    onChange={(e) => setSendStorePayLink(e.target.checked)}
                    className="accent-emerald-600 rounded"
                  />
                  <Link2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                  <span>Incluir enlace de pago online en el chat</span>
                </label>
              </div>

              {/* Pie fijo con Totales y Botones en una sola línea */}
              <div className="p-4 border-t border-zinc-200 dark:border-zinc-800 bg-zinc-50/80 dark:bg-zinc-900/90 space-y-3 shrink-0">
                <div className="flex items-end justify-between gap-2">
                  <div className="text-[11px] text-zinc-500 space-y-0.5">
                    <div>
                      Subtotal: <strong className="font-mono">S/ {subtotal.toFixed(2)}</strong>
                      {effectiveDeliveryFee > 0 && (
                        <> · Delivery: <strong className="font-mono">S/ {effectiveDeliveryFee.toFixed(2)}</strong></>
                      )}
                    </div>
                    {appliedDiscount > 0 && (
                      <div className="text-emerald-600 font-semibold">
                        Descuento: -S/ {appliedDiscount.toFixed(2)}
                      </div>
                    )}
                  </div>
                  <div className="text-right">
                    <div className="text-[10px] uppercase font-bold text-zinc-400">Total a Cobrar</div>
                    <div className="text-lg font-extrabold font-mono text-zinc-900 dark:text-white leading-none">
                      S/ {total.toFixed(2)}
                    </div>
                  </div>
                </div>

                <div className="flex items-center justify-end gap-2">
                  <button
                    type="button"
                    onClick={onClose}
                    className="px-4 py-2 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-800 text-xs font-bold text-zinc-700 dark:text-zinc-200 whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    Cancelar
                  </button>
                  <button
                    type="submit"
                    disabled={cart.length === 0}
                    className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl text-xs font-bold text-white disabled:opacity-45 whitespace-nowrap shrink-0 cursor-pointer shadow-sm"
                    style={{ backgroundColor: primaryColor }}
                  >
                    <CheckCircle2 className="w-4 h-4 shrink-0" />
                    Crear Pedido y Enviar al Chat
                  </button>
                </div>
              </div>
            </div>
          </form>
        </div>
      </div>

      <ProductCustomizerModal
        product={customizingProduct}
        isOpen={Boolean(customizingProduct)}
        onClose={() => setCustomizingProduct(null)}
        onAddToCart={(configuredItem) => {
          mergeOrderItemIntoCart(configuredItem);
          setCustomizingProduct(null);
        }}
        mode="pos"
        previewTenantId={tenantId}
      />
    </>
  );
};
