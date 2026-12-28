import React, { createContext, useContext, useState, useEffect, useRef, useCallback } from 'react';
import {
  Product,
  Order,
  OrderItem,
  OrderStatus,
  Customer,
  RestaurantTable,
  TableShape,
  TableReservation,
  PaymentMethod,
} from '../types/catalog';
import { useSettings } from './SettingsContext';
import {
  getAuthHeaders,
  getServerToken,
  isKeyHydratedFromServer,
  syncPendingOfflineQueue,
} from '../utils/diskPersistence';
import { soundSynth } from '../utils/audio';
import { syncGoogleWalletPointsInBackground } from '../utils/googleWallet';
import { notifyOrderStatusViaWhatsApp } from '../utils/whatsappService';
import { getAdminEntryUrl, matchesConfiguredAdminLocation } from '../utils/adminRoute';
import { getCurrentNotificationSurface } from '../utils/pwaManager';
import {
  OfflineSyncStatus,
  subscribeOfflineStatus,
  getOfflineStatusSnapshot,
  enqueueOfflineOperation,
} from '../utils/offlineQueue';
import {
  DriverFuelExpense,
  DriverDailyMetrics,
  FuelExpenseSource,
  loadFuelExpenses,
  saveFuelExpenses,
  buildFuelExpenseEntry,
  calculateDriverDailyMetrics,
} from '../utils/deliveryOperations';

interface OrderStatusPatch {
  assignedDriverId?: string;
  assignedDriverName?: string;
  paymentStatus?: 'pendiente' | 'pagado';
  dispatchedAt?: string;
  deliveredAt?: string;
  pickupProofPhoto?: string;
  pickupProofAt?: string;
  pickupProofDriverName?: string;
  deliveryProofPhoto?: string;
  deliveryProofAt?: string;
  deliveryProofDriverName?: string;
  deliveryAuthorizedBy?: string;
  voidReason?: string;
  voidedAt?: string;
  voidedBy?: string;
  sunatStatus?: 'no_emitido' | 'aceptado' | 'pendiente' | 'observado' | 'anulado';
  sunatSerieNumero?: string;
  sunatPdfUrl?: string;
  sunatXmlUrl?: string;
  sunatCdrUrl?: string;
  sunatQrCode?: string;
  paymentMethod?: PaymentMethod;
  paymentSplits?: Order['paymentSplits'];
  cashReceived?: number;
  changeAmount?: number;
  invoiceType?: Order['invoiceType'];
  invoiceDocument?: string;
  invoiceBusinessName?: string;
  invoiceFiscalAddress?: string;
}

export interface CreateOrderOptions {
  /** No enviar POST a /api/orders.php (el llamador lo registra de forma esperada). */
  skipServerPost?: boolean;
  /** No disparar la notificación automática de estado por WhatsApp desde el navegador. */
  skipWhatsAppNotify?: boolean;
}

interface OrderCatalogContextType {
  products: Product[];
  orders: Order[];
  customers: Customer[];
  tables: RestaurantTable[];
  lastRealtimeSyncAt: string;
  createProduct: (product: Product) => void;
  updateProduct: (product: Product) => void;
  deleteProduct: (productId: string) => void;
  toggleProductAvailability: (productId: string) => void;
  createOrder: (
    orderData: Omit<Order, 'id' | 'orderNumber' | 'createdAt' | 'status'>,
    options?: CreateOrderOptions
  ) => Order;
  updateOrderStatus: (orderId: string, status: OrderStatus, patch?: OrderStatusPatch) => void;
  appendItemsToOrder: (orderId: string, newItems: OrderItem[], additionalSubtotal: number, additionalTotal: number) => void;
  markOrderPaid: (
    orderId: string,
    opts?: {
      paymentMethod?: PaymentMethod;
      mercadoPagoReference?: string;
      culqiReference?: string;
      flowReference?: string;
      silent?: boolean;
    }
  ) => void;
  deleteOrder: (orderId: string) => void;
  // Customers CRM
  upsertCustomer: (customerData: Omit<Customer, 'id' | 'createdAt' | 'updatedAt'> & { id?: string }, silent?: boolean) => Customer;
  adjustCustomerPoints: (customerId: string, delta: number) => void;
  deleteCustomer: (customerId: string) => void;
  // Floor Tables Builder
  getTablesForTenant: (tenantId: string) => RestaurantTable[];
  addTable: (data: { tenantId: string; zone: string; name: string; capacity: number; shape: TableShape }) => RestaurantTable;
  updateTable: (table: RestaurantTable) => void;
  deleteTable: (tableId: string) => void;
  moveTableOrder: (tableId: string, direction: 'prev' | 'next') => void;
  setTableBillRequested: (tableId: string, requested: boolean) => void;
  setTableReservation: (tableId: string, reservation: TableReservation | null) => void;
  transferOrMergeTableOrder: (sourceOrderId: string, targetTable: RestaurantTable) => void;
  splitTableOrderByItems: (
    orderId: string,
    selectedItemIds: string[],
    paymentMethod: PaymentMethod
  ) => { paidOrder: Order | null; remainingOrder: Order | null };
  // Online Store Cart
  cartItems: OrderItem[];
  addToCart: (item: OrderItem) => void;
  removeFromCart: (itemId: string) => void;
  updateCartItemQty: (itemId: string, delta: number) => void;
  clearCart: () => void;
  cartSubtotal: number;
  cartTotal: number;
  deliveryFee: number;
  offlineStatus: OfflineSyncStatus;
  syncOfflineQueueNow: () => Promise<number>;
  // Delivery Fuel & Daily Operations
  fuelExpenses: DriverFuelExpense[];
  recordFuelExpense: (params: {
    driverId: string;
    driverName: string;
    tenantId: string;
    amount: number;
    source?: FuelExpenseSource;
    note?: string;
    odometerKm?: number;
  }) => DriverFuelExpense | null;
  getDriverDailyMetrics: (options?: {
    driverId?: string;
    tenantId?: string;
    date?: string;
  }) => DriverDailyMetrics;
}

const SEEDED_HALF_AND_HALF_PRODUCT: Product = {
  id: 'prod-pizza-mitad-mitad',
  name: 'Pizza Mitad y Mitad (2 Sabores) 🍕',
  description:
    'Combina dos de nuestras pizzas artesanales favoritas en una sola pizza horneada a la piedra. El precio base toma el sabor de mayor valor del tamaño elegido.',
  category: 'pizzas',
  productType: 'half_and_half',
  imageUrl: 'https://images.unsplash.com/photo-1565299624946-b28f40a0ae38?auto=format&fit=crop&w=700&q=80',
  badge: '2 Sabores 🍕',
  isAvailable: true,
  hasSizes: true,
  basePrice: 36.9,
  sizes: [
    { id: 'mediana', name: 'Mediana', label: '30 cm • 6 Cortes', slices: 6, price: 36.9, enabled: true, isDefault: true },
    { id: 'familiar', name: 'Familiar', label: '40 cm • 8 Cortes', slices: 8, price: 49.9, enabled: true },
  ],
  subOptions: [
    {
      id: 'opt-masa',
      name: 'Tipo de Masa',
      enabled: true,
      required: true,
      choices: [
        { id: 'masa-madre', name: 'Masa Madre Tradicional', priceDelta: 0, isDefault: true },
        { id: 'masa-fina', name: 'Masa Fina Crujiente', priceDelta: 0 },
        { id: 'masa-artesanal', name: 'Masa Pan Gruesa', priceDelta: 2.0 },
      ],
    },
  ],
  allowedExtras: [
    { id: 'ext-borde-queso', name: 'Borde Relleno de Mozzarella', price: 7.0, category: 'borde', enabled: true },
    { id: 'ext-queso-extra', name: 'Extra Queso Mozzarella', price: 4.0, category: 'quesos', enabled: true },
    { id: 'ext-hot-honey-dip', name: 'Dip Adicional Hot Honey', price: 3.0, category: 'salsas', enabled: true },
  ],
};

const DEFAULT_PRODUCTS: Product[] = [
  SEEDED_HALF_AND_HALF_PRODUCT,
  {
    id: 'prod-pepperoni-honey',
    name: 'Pepperoni Hot Honey 🌶️🍯',
    description: 'Pepperoni americano crocante, queso mozzarella de autor, orégano y un toque irresistible de Hot Honey artesanal.',
    category: 'pizzas',
    imageUrl: 'https://images.unsplash.com/photo-1628840042765-356cda07504e?auto=format&fit=crop&w=700&q=80',
    badge: 'Más Pedida 🔥',
    isAvailable: true,
    hasSizes: true,
    basePrice: 24.90,
    sizes: [
      { id: 'personal', name: 'Personal', label: '20 cm • 4 Cortes', slices: 4, price: 24.90, enabled: true },
      { id: 'mediana', name: 'Mediana', label: '30 cm • 6 Cortes', slices: 6, price: 36.90, enabled: true, isDefault: true },
      { id: 'familiar', name: 'Familiar', label: '40 cm • 8 Cortes', slices: 8, price: 49.90, enabled: true },
    ],
    subOptions: [
      {
        id: 'opt-masa',
        name: 'Tipo de Masa',
        enabled: true,
        required: true,
        choices: [
          { id: 'masa-madre', name: 'Masa Madre Tradicional', priceDelta: 0, isDefault: true },
          { id: 'masa-fina', name: 'Masa Fina Crujiente', priceDelta: 0 },
          { id: 'masa-artesanal', name: 'Masa Pan Gruesa', priceDelta: 2.0 },
        ],
      },
      {
        id: 'opt-salsa',
        name: 'Salsa Base',
        enabled: true,
        required: true,
        choices: [
          { id: 'salsa-pomodoro', name: 'Pomodoro San Marzano', priceDelta: 0, isDefault: true },
          { id: 'salsa-bbq', name: 'Salsa BBQ Ahumada', priceDelta: 1.5 },
        ],
      },
    ],
    allowedExtras: [
      { id: 'ext-borde-queso', name: 'Borde Relleno de Mozzarella', price: 7.00, category: 'borde', enabled: true },
      { id: 'ext-pepperoni', name: 'Extra Pepperoni Americano', price: 4.50, category: 'toppings', enabled: true },
      { id: 'ext-queso-extra', name: 'Extra Queso Mozzarella', price: 4.00, category: 'quesos', enabled: true },
      { id: 'ext-champinones', name: 'Champiñones Frescos', price: 3.50, category: 'toppings', enabled: true },
      { id: 'ext-hot-honey-dip', name: 'Dip Adicional Hot Honey', price: 3.00, category: 'salsas', enabled: true },
    ],
  },
  {
    id: 'prod-carnivora-especial',
    name: 'Carnívora Especial Supreme 🥩',
    description: 'Para los verdaderos amantes de la carne: Jamón selecto, pepperoni crocante, carne sazonada, tocino ahumado y doble mozzarella.',
    category: 'pizzas',
    imageUrl: 'https://images.unsplash.com/photo-1513104890138-7c749659a591?auto=format&fit=crop&w=700&q=80',
    badge: 'Favorita',
    isAvailable: true,
    hasSizes: true,
    basePrice: 27.90,
    sizes: [
      { id: 'personal', name: 'Personal', label: '20 cm • 4 Cortes', slices: 4, price: 27.90, enabled: true },
      { id: 'mediana', name: 'Mediana', label: '30 cm • 6 Cortes', slices: 6, price: 40.90, enabled: true, isDefault: true },
      { id: 'familiar', name: 'Familiar', label: '40 cm • 8 Cortes', slices: 8, price: 54.90, enabled: true },
    ],
    subOptions: [
      {
        id: 'opt-masa',
        name: 'Tipo de Masa',
        enabled: true,
        required: true,
        choices: [
          { id: 'masa-madre', name: 'Masa Madre Tradicional', priceDelta: 0, isDefault: true },
          { id: 'masa-fina', name: 'Masa Fina Crujiente', priceDelta: 0 },
        ],
      },
    ],
    allowedExtras: [
      { id: 'ext-borde-queso', name: 'Borde Relleno de Mozzarella', price: 7.00, category: 'borde', enabled: true },
      { id: 'ext-tocino', name: 'Extra Tocino Ahumado', price: 4.50, category: 'toppings', enabled: true },
      { id: 'ext-queso-extra', name: 'Extra Queso Mozzarella', price: 4.00, category: 'quesos', enabled: true },
    ],
  },
  {
    id: 'prod-cuatro-quesos',
    name: 'Cuatro Quesos Fior di Latte 🧀',
    description: 'Mozzarella de búfala, provolone fundido, queso azul selecto y lluvia de parmesano gratinado.',
    category: 'pizzas',
    imageUrl: 'https://images.unsplash.com/photo-1573821663912-569905455b1c?auto=format&fit=crop&w=700&q=80',
    badge: 'Gourmet',
    isAvailable: true,
    hasSizes: true,
    basePrice: 26.90,
    sizes: [
      { id: 'personal', name: 'Personal', label: '20 cm • 4 Cortes', slices: 4, price: 26.90, enabled: true },
      { id: 'mediana', name: 'Mediana', label: '30 cm • 6 Cortes', slices: 6, price: 38.90, enabled: true, isDefault: true },
      { id: 'familiar', name: 'Familiar', label: '40 cm • 8 Cortes', slices: 8, price: 51.90, enabled: true },
    ],
    subOptions: [
      {
        id: 'opt-masa',
        name: 'Tipo de Masa',
        enabled: true,
        required: true,
        choices: [
          { id: 'masa-madre', name: 'Masa Madre Tradicional', priceDelta: 0, isDefault: true },
          { id: 'masa-fina', name: 'Masa Fina Crujiente', priceDelta: 0 },
        ],
      },
    ],
    allowedExtras: [
      { id: 'ext-borde-queso', name: 'Borde Relleno de Mozzarella', price: 7.00, category: 'borde', enabled: true },
      { id: 'ext-queso-azul', name: 'Porción Extra Queso Azul', price: 5.00, category: 'quesos', enabled: true },
    ],
  },
  {
    id: 'prod-americana',
    name: 'Americana Tradicional 🍕',
    description: 'Salsa pomodoro tradicional, generosa capa de jamón inglés artesanal y mozzarella cremosa derretida.',
    category: 'pizzas',
    imageUrl: 'https://images.unsplash.com/photo-1534308983496-4fabb1a015ee?auto=format&fit=crop&w=700&q=80',
    isAvailable: true,
    hasSizes: true,
    basePrice: 21.90,
    sizes: [
      { id: 'personal', name: 'Personal', label: '20 cm • 4 Cortes', slices: 4, price: 21.90, enabled: true },
      { id: 'mediana', name: 'Mediana', label: '30 cm • 6 Cortes', slices: 6, price: 32.90, enabled: true, isDefault: true },
      { id: 'familiar', name: 'Familiar', label: '40 cm • 8 Cortes', slices: 8, price: 44.90, enabled: true },
    ],
    subOptions: [
      {
        id: 'opt-masa',
        name: 'Tipo de Masa',
        enabled: true,
        required: true,
        choices: [
          { id: 'masa-madre', name: 'Masa Madre Tradicional', priceDelta: 0, isDefault: true },
          { id: 'masa-fina', name: 'Masa Fina Crujiente', priceDelta: 0 },
        ],
      },
    ],
    allowedExtras: [
      { id: 'ext-borde-queso', name: 'Borde Relleno de Mozzarella', price: 7.00, category: 'borde', enabled: true },
      { id: 'ext-champinones', name: 'Champiñones Frescos', price: 3.50, category: 'toppings', enabled: true },
    ],
  },
  {
    id: 'prod-combo-pareja',
    name: 'Combo Pareja Especial 🍕🥖🥤',
    description: '1 Pizza Familiar a elección + 1 Porción de Pan al Ajo con Queso + 1 Gaseosa 1.5L.',
    category: 'combos',
    imageUrl: 'https://images.unsplash.com/photo-1544982503-9f984c14501a?auto=format&fit=crop&w=700&q=80',
    badge: 'Super Ahorro 💰',
    isAvailable: true,
    hasSizes: false,
    basePrice: 59.90,
    sizes: [],
    subOptions: [
      {
        id: 'opt-pizza-sabor',
        name: 'Sabor de Pizza Familiar',
        enabled: true,
        required: true,
        choices: [
          { id: 'sab-pepperoni', name: 'Pepperoni Hot Honey', priceDelta: 0, isDefault: true },
          { id: 'sab-carnivora', name: 'Carnívora Especial', priceDelta: 4.0 },
          { id: 'sab-americana', name: 'Americana Clásica', priceDelta: 0 },
        ],
      },
      {
        id: 'opt-bebida',
        name: 'Bebida 1.5L',
        enabled: true,
        required: true,
        choices: [
          { id: 'beb-inca', name: 'Inca Kola 1.5L', priceDelta: 0, isDefault: true },
          { id: 'beb-coca', name: 'Coca Cola 1.5L', priceDelta: 0 },
          { id: 'beb-chicha', name: 'Chicha Morada Casera 1L', priceDelta: 2.0 },
        ],
      },
    ],
    allowedExtras: [
      { id: 'ext-borde-queso', name: 'Borde Relleno en la Pizza', price: 7.00, category: 'borde', enabled: true },
      { id: 'ext-alitas', name: 'Agregar 4 Alitas BBQ', price: 10.00, category: 'toppings', enabled: true },
    ],
  },
  {
    id: 'prod-pan-ajo',
    name: 'Pan al Ajo Supremo con Mozzarella 🥖🧀',
    description: 'Baguette horneada a la leña, mantequilla de ajo y hierbas aromáticas cubierta con abundante mozzarella derretida.',
    category: 'entradas',
    imageUrl: 'https://images.unsplash.com/photo-1573140247632-f8fd74997d5c?auto=format&fit=crop&w=700&q=80',
    isAvailable: true,
    hasSizes: false,
    basePrice: 15.90,
    sizes: [],
    subOptions: [],
    allowedExtras: [
      { id: 'ext-queso-extra', name: 'Doble Queso Mozzarella', price: 3.50, category: 'quesos', enabled: true },
      { id: 'ext-salsa-pomodoro', name: 'Salsa Pomodoro Dip', price: 2.50, category: 'salsas', enabled: true },
    ],
  },
  {
    id: 'prod-alitas-bbq',
    name: 'Alitas Glaseadas BBQ x6 🍗',
    description: 'Alitas crocantes bañadas en nuestra salsa BBQ ahumada con miel y ajonjolí tostado.',
    category: 'entradas',
    imageUrl: 'https://images.unsplash.com/photo-1567620832903-9fc6debc209f?auto=format&fit=crop&w=700&q=80',
    badge: 'Crocantes',
    isAvailable: true,
    hasSizes: false,
    basePrice: 21.90,
    sizes: [],
    subOptions: [
      {
        id: 'opt-alitas-salsa',
        name: 'Salsa de Cobertura',
        enabled: true,
        required: true,
        choices: [
          { id: 'bbq-sweet', name: 'BBQ Melosa Dulce', priceDelta: 0, isDefault: true },
          { id: 'bbq-spicy', name: 'BBQ Picante Spicy', priceDelta: 0 },
          { id: 'alitas-buffalo', name: 'Buffalo Clásica Picante', priceDelta: 1.0 },
        ],
      },
    ],
    allowedExtras: [
      { id: 'ext-papas', name: 'Porción de Papas Nativas', price: 6.00, category: 'toppings', enabled: true },
    ],
  },
  {
    id: 'prod-bebida-inca',
    name: 'Inca Kola 1.5L Helada 🥤',
    description: 'La bebida de sabor nacional en presentación familiar para compartir.',
    category: 'bebidas',
    imageUrl: 'https://images.unsplash.com/photo-1622483767028-3f66f32aef97?auto=format&fit=crop&w=700&q=80',
    isAvailable: true,
    hasSizes: false,
    basePrice: 9.50,
    sizes: [],
    subOptions: [],
    allowedExtras: [],
  },
];

const INITIAL_ORDERS: Order[] = [
  {
    id: 'ord-1021',
    orderNumber: '#KH-1021',
    channel: 'online',
    tenantId: 'tenant-1',
    customerDni: '45891234',
    customerName: 'Rodrigo Alejandro Mendoza Salazar',
    customerPhone: '+51 984 123 456',
    customerEmail: 'rodrigo.mendoza@gmail.com',
    deliveryAddress: 'Av. Larco 452, Dpto 402 - Miraflores',
    deliveryReference: 'Frente al parque Kennedy, portón negro',
    paymentMethod: 'yape_plin',
    paymentStatus: 'pagado',
    items: [
      {
        itemId: 'item-1',
        productId: 'prod-pepperoni-honey',
        productName: 'Pepperoni Hot Honey 🌶️🍯',
        productImage: 'https://images.unsplash.com/photo-1628840042765-356cda07504e?auto=format&fit=crop&w=700&q=80',
        size: { id: 'familiar', name: 'Familiar', slices: 8, price: 49.90 },
        subOptions: [
          { groupId: 'opt-masa', groupName: 'Tipo de Masa', choiceId: 'masa-madre', choiceName: 'Masa Madre Tradicional', priceDelta: 0 },
        ],
        extras: [
          { id: 'ext-borde-queso', name: 'Borde Relleno de Mozzarella', price: 7.00, quantity: 1 },
          { id: 'ext-pepperoni', name: 'Extra Pepperoni Americano', price: 4.50, quantity: 1 },
        ],
        notes: 'Bien doradita y cortar en 8 porciones iguales por favor',
        unitPrice: 61.40,
        quantity: 1,
        totalPrice: 61.40,
      },
    ],
    subtotal: 61.40,
    deliveryFee: 5.00,
    discount: 0,
    total: 66.40,
    status: 'listo',
    createdAt: new Date(Date.now() - 1000 * 60 * 12).toISOString(),
    estimatedMinutes: 25,
  },
  {
    id: 'ord-1022',
    orderNumber: '#KH-1022',
    channel: 'pos-salon',
    tenantId: 'tenant-1',
    customerDni: '71234567',
    customerName: 'Camila Fernanda Paredes Torres',
    customerPhone: '+51 991 204 510',
    tableNumber: 'Mesa 4',
    paymentMethod: 'tarjeta',
    paymentStatus: 'pagado',
    items: [
      {
        itemId: 'item-2',
        productId: 'prod-carnivora-especial',
        productName: 'Carnívora Especial Supreme 🥩',
        productImage: 'https://images.unsplash.com/photo-1513104890138-7c749659a591?auto=format&fit=crop&w=700&q=80',
        size: { id: 'mediana', name: 'Mediana', slices: 6, price: 40.90 },
        subOptions: [
          { groupId: 'opt-masa', groupName: 'Tipo de Masa', choiceId: 'masa-fina', choiceName: 'Masa Fina Crujiente', priceDelta: 0 },
        ],
        extras: [],
        unitPrice: 40.90,
        quantity: 1,
        totalPrice: 40.90,
      },
      {
        itemId: 'item-3',
        productId: 'prod-pan-ajo',
        productName: 'Pan al Ajo Supremo con Mozzarella 🥖🧀',
        productImage: 'https://images.unsplash.com/photo-1573140247632-f8fd74997d5c?auto=format&fit=crop&w=700&q=80',
        subOptions: [],
        extras: [],
        unitPrice: 15.90,
        quantity: 1,
        totalPrice: 15.90,
      },
    ],
    subtotal: 56.80,
    deliveryFee: 0,
    discount: 0,
    total: 56.80,
    status: 'en_horno',
    createdAt: new Date(Date.now() - 1000 * 60 * 5).toISOString(),
    estimatedMinutes: 18,
  },
];

const INITIAL_CUSTOMERS: Customer[] = [
  {
    id: 'cust-1',
    dni: '45891234',
    fullName: 'Rodrigo Alejandro Mendoza Salazar',
    email: 'rodrigo.mendoza@gmail.com',
    whatsapp: '+51 984 123 456',
    address: 'Av. Larco 452, Dpto 402 - Miraflores',
    reference: 'Frente al parque Kennedy, portón negro',
    tenantId: 'tenant-1',
    createdAt: '2026-10-12T18:30:00.000Z',
    updatedAt: new Date().toISOString(),
  },
  {
    id: 'cust-2',
    dni: '71234567',
    fullName: 'Camila Fernanda Paredes Torres',
    email: 'camila.paredes@outlook.com',
    whatsapp: '+51 991 204 510',
    address: 'Jr. Monterrey 310, Chacarilla - Surco',
    reference: 'Edificio empresarial torre B, recepción',
    tenantId: 'tenant-1',
    createdAt: '2026-10-25T20:15:00.000Z',
    updatedAt: new Date().toISOString(),
  },
];

function buildDefaultTablesForTenant(tenantId: string): RestaurantTable[] {
  const templates: Array<{ zone: string; name: string; capacity: number; shape: TableShape }> = [
    { zone: 'Salón Principal', name: 'Mesa 1', capacity: 4, shape: 'square' },
    { zone: 'Salón Principal', name: 'Mesa 2', capacity: 4, shape: 'square' },
    { zone: 'Salón Principal', name: 'Mesa 3', capacity: 2, shape: 'round' },
    { zone: 'Salón Principal', name: 'Mesa 4', capacity: 6, shape: 'rect' },
    { zone: 'Salón Principal', name: 'Mesa 5', capacity: 4, shape: 'square' },
    { zone: 'Salón Principal', name: 'Mesa 6', capacity: 8, shape: 'rect' },
    { zone: 'Terraza', name: 'Terraza 1', capacity: 4, shape: 'round' },
    { zone: 'Terraza', name: 'Terraza 2', capacity: 6, shape: 'rect' },
    { zone: 'Barra', name: 'Barra 1', capacity: 2, shape: 'round' },
    { zone: 'Barra', name: 'Barra 2', capacity: 2, shape: 'round' },
  ];
  return templates.map((tpl, idx) => ({
    id: `tbl-${tenantId}-${idx + 1}`,
    tenantId,
    zone: tpl.zone,
    name: tpl.name,
    capacity: tpl.capacity,
    shape: tpl.shape,
    orderIndex: idx,
  }));
}

const STORAGE_KEYS = {
  products: 'kh_catalog_products',
  orders: 'kh_orders_list',
  customers: 'kh_customers_crm_v1',
  tables: 'kh_floor_tables_v1',
  cart: 'kh_store_cart',
} as const;

const REALTIME_CHANNEL_NAME = 'gastro_erp_realtime_v1';

interface RealtimeMessage {
  senderId: string;
  entity: 'products' | 'orders' | 'customers' | 'tables';
  eventHint?: 'new_order' | 'order_status' | 'generic';
  orderNumber?: string;
  orderStatus?: OrderStatus;
  timestamp: string;
}

// External order event callbacks (e.g. for automatic inventory deduction and restocking)
type OrderLifecycleCallback = (order: Order, prevStatus?: OrderStatus, newStatus?: OrderStatus) => void;
const orderLifecycleListeners = new Set<OrderLifecycleCallback>();

export const registerOrderLifecycleListener = (cb: OrderLifecycleCallback): (() => void) => {
  orderLifecycleListeners.add(cb);
  return () => {
    orderLifecycleListeners.delete(cb);
  };
};

const OrderCatalogContext = createContext<OrderCatalogContextType | undefined>(undefined);

export const OrderCatalogProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { dispatchToast, activeTenant, tenants, customization } = useSettings();
  const [tabInstanceId] = useState(() => `tab-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`);
  const tabInstanceIdRef = useRef(tabInstanceId);
  const broadcastRef = useRef<BroadcastChannel | null>(null);
  const [lastRealtimeSyncAt, setLastRealtimeSyncAt] = useState<string>(() => new Date().toISOString());
  const [offlineStatus, setOfflineStatus] = useState<OfflineSyncStatus>(() => getOfflineStatusSnapshot());

  useEffect(() => {
    return subscribeOfflineStatus(setOfflineStatus);
  }, []);

  // Products state (persisted from storage; respects deletions including pizza mitad y mitad)
  const [products, setProducts] = useState<Product[]>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEYS.products);
      if (saved !== null) {
        const parsed: Product[] = JSON.parse(saved);
        if (Array.isArray(parsed)) {
          return parsed;
        }
      }
    } catch {
      // fallback
    }
    // Seed default catalog only on first-ever run (nothing stored anywhere yet)
    try {
      if (localStorage.getItem(STORAGE_KEYS.products) === null) {
        localStorage.setItem(STORAGE_KEYS.products, JSON.stringify(DEFAULT_PRODUCTS));
      }
    } catch {
      // ignore
    }
    return DEFAULT_PRODUCTS;
  });

  // Normaliza pedidos antiguos o externos (Bot WhatsApp / Webview) para evitar campos undefined en Pedidos, KDS, POS y Tienda
  const sanitizeOrderRecord = (raw: any): Order => {
    const o = raw && typeof raw === 'object' ? raw : {};
    const rawItems = Array.isArray(o.items) ? o.items : [];
    const safeItems: OrderItem[] = rawItems.map((it: any, idx: number) => {
      if (typeof it === 'string') {
        const match = it.match(/^(\d+)\s*[x×]\s*(.+)$/i);
        const qty = match ? Math.max(1, parseInt(match[1], 10) || 1) : 1;
        const name = match ? match[2].trim() : it.trim() || 'Producto';
        return {
          itemId: `norm_it_${o.id || 'ord'}_${idx}`,
          productId: `norm_prod_${idx}`,
          productName: name,
          productImage: '',
          subOptions: [],
          extras: [],
          unitPrice: 0,
          quantity: qty,
          totalPrice: 0,
        };
      }
      const obj = it && typeof it === 'object' ? it : {};
      const qty = Math.max(1, Number(obj.quantity || 1));
      const unitP = Number(obj.unitPrice ?? obj.price ?? 0);
      const totalP = Number(obj.totalPrice ?? unitP * qty);
      const safeSubOptions = Array.isArray(obj.subOptions)
        ? obj.subOptions
            .filter((s: any) => s && typeof s === 'object')
            .map((s: any, sIdx: number) => ({
              groupId: String(s.groupId || `grp_${sIdx}`),
              groupName: String(s.groupName || s.group || 'Opción'),
              choiceId: String(s.choiceId || `ch_${sIdx}`),
              choiceName: String(s.choiceName || s.name || s.label || ''),
              ...(typeof s.baseChoiceName === 'string' && s.baseChoiceName ? { baseChoiceName: s.baseChoiceName } : {}),
              priceDelta: Number(s.priceDelta || 0),
              ...(typeof s.quantity === 'number' ? { quantity: s.quantity } : {}),
              ...(s.isIncluded ? { isIncluded: true } : {}),
              ...(typeof s.includedQuantity === 'number' ? { includedQuantity: s.includedQuantity } : {}),
              ...(s.isRequiredGroup ? { isRequiredGroup: true } : {}),
            }))
            .filter((s: any) => s.choiceName)
        : [];
      const safeExtras = Array.isArray(obj.extras)
        ? obj.extras
            .filter((e: any) => e && (typeof e === 'object' || typeof e === 'string'))
            .map((e: any, eIdx: number) =>
              typeof e === 'string'
                ? { id: `ext_${eIdx}`, name: e, price: 0, quantity: 1 }
                : {
                    id: String(e.id || `ext_${eIdx}`),
                    name: String(e.name || e.label || 'Extra'),
                    price: Number(e.price ?? e.unitPrice ?? 0),
                    quantity: Math.max(1, Number(e.quantity || 1)),
                    ...(e.isIncluded ? { isIncluded: true } : {}),
                    ...(typeof e.includedQuantity === 'number' ? { includedQuantity: e.includedQuantity } : {}),
                  }
            )
        : [];
      return {
        ...obj,
        itemId: String(obj.itemId || obj.id || `norm_it_${o.id || 'ord'}_${idx}`),
        productId: String(obj.productId || `norm_prod_${idx}`),
        productName: String(obj.productName || obj.baseProductName || obj.name || 'Producto'),
        productImage: String(obj.productImage || ''),
        subOptions: safeSubOptions,
        extras: safeExtras,
        unitPrice: Number.isFinite(unitP) ? unitP : 0,
        quantity: Number.isFinite(qty) ? qty : 1,
        totalPrice: Number.isFinite(totalP) ? totalP : 0,
      };
    });

    const computedSub = safeItems.reduce((s, i) => s + Number(i.totalPrice || 0), 0);
    const subtotal = Number.isFinite(Number(o.subtotal)) ? Number(o.subtotal) : computedSub;
    const deliveryFee = Number.isFinite(Number(o.deliveryFee)) ? Number(o.deliveryFee) : 0;
    const discount = Number.isFinite(Number(o.discount)) ? Number(o.discount) : 0;
    const total = Number.isFinite(Number(o.total)) ? Number(o.total) : Math.max(0, subtotal + deliveryFee - discount);

    const rawLat = o.deliveryLat ?? o.delivery_lat;
    const rawLng = o.deliveryLng ?? o.delivery_lng;
    const parsedLat = rawLat !== null && rawLat !== undefined && rawLat !== '' ? Number(rawLat) : NaN;
    const parsedLng = rawLng !== null && rawLng !== undefined && rawLng !== '' ? Number(rawLng) : NaN;
    const hasValidCoords =
      Number.isFinite(parsedLat) &&
      Number.isFinite(parsedLng) &&
      Math.abs(parsedLat) <= 90 &&
      Math.abs(parsedLng) <= 180 &&
      (Math.abs(parsedLat) > 0.0001 || Math.abs(parsedLng) > 0.0001);

    return {
      ...o,
      id: String(o.id || `ord_${Date.now()}`),
      orderNumber: String(o.orderNumber || o.id || 'KH-0000'),
      tenantId: o.tenantId === 'sucursal-centro' ? activeTenant?.id || 'tenant-1' : String(o.tenantId || activeTenant?.id || 'tenant-1'),
      channel: o.channel || 'online',
      status: o.status || 'recibido',
      customerName: String(o.customerName || 'Cliente'),
      customerPhone: String(o.customerPhone || ''),
      deliveryAddress: String(o.deliveryAddress || 'Recojo en Sucursal'),
      deliveryReference: String(o.deliveryReference || o.delivery_reference || ''),
      ...(hasValidCoords ? { deliveryLat: parsedLat, deliveryLng: parsedLng } : {}),
      paymentMethod: o.paymentMethod || 'yape_plin',
      paymentStatus: o.paymentStatus || 'pendiente',
      subtotal,
      deliveryFee,
      discount,
      total,
      estimatedMinutes: Number.isFinite(Number(o.estimatedMinutes)) ? Number(o.estimatedMinutes) : 35,
      createdAt: String(o.createdAt || new Date().toISOString()),
      items: safeItems,
    } as Order;
  };

  const sanitizeOrdersList = (list: any): Order[] =>
    Array.isArray(list) ? list.filter(Boolean).map(sanitizeOrderRecord) : [];

  // Orders state (persisted, migrating legacy sucursal-centro -> tenant-1)
  const [orders, setOrders] = useState<Order[]>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEYS.orders);
      if (saved) {
        const parsed = JSON.parse(saved);
        return sanitizeOrdersList(parsed);
      }
    } catch {
      // fallback
    }
    return INITIAL_ORDERS.map((o) => ({ ...o, tenantId: activeTenant?.id || 'tenant-1' }));
  });

  const ordersRef = useRef<Order[]>(orders);
  useEffect(() => {
    ordersRef.current = orders;
  }, [orders]);

  const dispatchToastRef = useRef(dispatchToast);
  const audioThemeRef = useRef(customization.toastAudioTheme);
  useEffect(() => {
    dispatchToastRef.current = dispatchToast;
    audioThemeRef.current = customization.toastAudioTheme;
  }, [dispatchToast, customization.toastAudioTheme]);

  // Customers CRM state (persisted)
  const [customers, setCustomers] = useState<Customer[]>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEYS.customers);
      if (saved) return JSON.parse(saved);
    } catch {
      // fallback
    }
    return INITIAL_CUSTOMERS;
  });

  // Restaurant Floor Tables state (persisted per branch)
  const [tables, setTables] = useState<RestaurantTable[]>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEYS.tables);
      if (saved) {
        const parsed: RestaurantTable[] = JSON.parse(saved);
        if (Array.isArray(parsed) && parsed.length > 0) return parsed;
      }
    } catch {
      // fallback
    }
    return buildDefaultTablesForTenant(activeTenant?.id || 'tenant-1');
  });

  // Online Store Cart state
  const [cartItems, setCartItems] = useState<OrderItem[]>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEYS.cart);
      if (saved) return JSON.parse(saved);
    } catch {
      // fallback
    }
    return [];
  });

  const deliveryFee = 5.0;

  // Ensure every configured sucursal has floor tables ONLY AFTER `kh_floor_tables_v1` itself
  // has been hydrated from MySQL in an authenticated ERP session
  // (prevents scoped boots like login/kds/carta/catalog from overwriting custom floor plans with default seeds)
  const [tablesHydrated, setTablesHydrated] = useState<boolean>(() =>
    isKeyHydratedFromServer(STORAGE_KEYS.tables)
  );
  useEffect(() => {
    if (tablesHydrated) return;
    const checkHydrated = () => {
      if (isKeyHydratedFromServer(STORAGE_KEYS.tables)) {
        setTablesHydrated(true);
      }
    };
    window.addEventListener('kh:keys-hydrated', checkHydrated);
    window.addEventListener('kh:initial-reconcile-complete', checkHydrated);
    checkHydrated();
    return () => {
      window.removeEventListener('kh:keys-hydrated', checkHydrated);
      window.removeEventListener('kh:initial-reconcile-complete', checkHydrated);
    };
  }, [tablesHydrated]);

  useEffect(() => {
    if (!tablesHydrated || !getServerToken()) return;
    const allTenantIds = Array.from(new Set([activeTenant.id, ...tenants.map((t) => t.id)]));
    setTables((prev) => {
      // Re-read authoritative storage first in case hydration just populated it
      let base = prev;
      try {
        const raw = localStorage.getItem(STORAGE_KEYS.tables);
        if (raw) {
          const parsed: RestaurantTable[] = JSON.parse(raw);
          if (Array.isArray(parsed) && parsed.length > 0) {
            base = parsed;
          }
        }
      } catch {
        // ignore
      }
      let changed = false;
      let next = [...base];
      for (const tid of allTenantIds) {
        if (tid && !next.some((tb) => tb.tenantId === tid)) {
          next = [...next, ...buildDefaultTablesForTenant(tid)];
          changed = true;
        }
      }
      if (changed) {
        try {
          localStorage.setItem(STORAGE_KEYS.tables, JSON.stringify(next));
        } catch {
          // ignore
        }
        return next;
      }
      return base !== prev ? base : prev;
    });
  }, [activeTenant.id, tenants, tablesHydrated]);

  const emitRealtimeSync = useCallback(
    (
      entity: RealtimeMessage['entity'],
      extra?: Pick<RealtimeMessage, 'eventHint' | 'orderNumber' | 'orderStatus'>
    ) => {
      const nowIso = new Date().toISOString();
      setLastRealtimeSyncAt(nowIso);
      if (broadcastRef.current) {
        try {
          const msg: RealtimeMessage = {
            senderId: tabInstanceIdRef.current,
            entity,
            timestamp: nowIso,
            ...extra,
          };
          broadcastRef.current.postMessage(msg);
        } catch {
          // ignore closed channel
        }
      }
    },
    []
  );

  // Setup BroadcastChannel + window storage event listener for real-time Store <-> POS <-> KDS <-> Delivery sync across tabs & devices
  useEffect(() => {
    const reloadEntityFromStorage = (entity: RealtimeMessage['entity'], fromBroadcast = false) => {
      try {
        if (entity === 'orders') {
          const raw = localStorage.getItem(STORAGE_KEYS.orders);
          if (raw) {
            const parsed: Order[] = sanitizeOrdersList(JSON.parse(raw));
            const prevOrders = ordersRef.current;
            const prevIds = new Set(prevOrders.map((o) => o.id));
            const newlyArrived = parsed.filter((o) => !prevIds.has(o.id));

            setOrders(parsed);

            // When an order arrives or changes status from another device via SSE
            if (!fromBroadcast) {
              if (newlyArrived.length > 0) {
                soundSynth.play(audioThemeRef.current || 'chime');
                const isErpSurface =
                  typeof window !== 'undefined' &&
                  (matchesConfiguredAdminLocation() ||
                    (localStorage.getItem('kh_active_main_module') || 'storefront') !== 'storefront');
                if (isErpSurface) {
                  const latest = newlyArrived[0];
                  dispatchToastRef.current(
                    `¡Nuevo Pedido en Vivo! ${latest.orderNumber}`,
                    `${latest.customerName} · S/ ${latest.total.toFixed(2)} (${
                      latest.channel === 'online' ? 'Tienda Virtual' : latest.channel
                    })`,
                    'success'
                  );
                }
              } else {
                const prevStatusById = new Map(prevOrders.map((o) => [o.id, o.status]));
                const statusAdvanced = parsed.some((o) => {
                  const oldSt = prevStatusById.get(o.id);
                  return oldSt && oldSt !== o.status && (o.status === 'listo' || o.status === 'en_ruta');
                });
                if (statusAdvanced) {
                  soundSynth.play(audioThemeRef.current || 'modern');
                }
              }
            }
          }
        } else if (entity === 'tables') {
          const raw = localStorage.getItem(STORAGE_KEYS.tables);
          if (raw) setTables(JSON.parse(raw));
        } else if (entity === 'customers') {
          const raw = localStorage.getItem(STORAGE_KEYS.customers);
          if (raw) {
            const parsed: Customer[] = JSON.parse(raw);
            if (Array.isArray(parsed)) {
              setCustomers((prev) => {
                const byId = new Map<string, Customer>(prev.map((c) => [c.id, c]));
                for (const incoming of parsed) {
                  if (!incoming?.id) continue;
                  const existing = byId.get(incoming.id);
                  if (!existing) {
                    byId.set(incoming.id, incoming);
                  } else {
                    const prevTs = new Date(existing.updatedAt || existing.createdAt || 0).getTime();
                    const nextTs = new Date(incoming.updatedAt || incoming.createdAt || 0).getTime();
                    if (nextTs >= prevTs) {
                      byId.set(incoming.id, incoming);
                    }
                  }
                }
                return Array.from(byId.values());
              });
            }
          }
        } else if (entity === 'products') {
          const raw = localStorage.getItem(STORAGE_KEYS.products);
          if (raw !== null) setProducts(JSON.parse(raw));
        }
        setLastRealtimeSyncAt(new Date().toISOString());
      } catch {
        // ignore parse errors
      }
    };

    if (typeof window !== 'undefined' && 'BroadcastChannel' in window) {
      const channel = new BroadcastChannel(REALTIME_CHANNEL_NAME);
      broadcastRef.current = channel;
      channel.onmessage = (ev: MessageEvent<RealtimeMessage>) => {
        const msg = ev.data;
        if (!msg || msg.senderId === tabInstanceIdRef.current) return;
        reloadEntityFromStorage(msg.entity, true);

        if (msg.eventHint === 'new_order') {
          soundSynth.play(audioThemeRef.current || 'chime');
          if (matchesConfiguredAdminLocation() && msg.orderNumber) {
            dispatchToastRef.current(
              `¡Nuevo Pedido en Vivo! ${msg.orderNumber}`,
              'Comanda recibida automáticamente en Cocina KDS y Pedidos.',
              'success'
            );
          }
        } else if (msg.eventHint === 'order_status' && (msg.orderStatus === 'listo' || msg.orderStatus === 'en_ruta')) {
          soundSynth.play(audioThemeRef.current || 'modern');
        }
      };
    }

    const handleStorageEvent = (e: StorageEvent) => {
      if (e.key === STORAGE_KEYS.orders) reloadEntityFromStorage('orders', false);
      else if (e.key === STORAGE_KEYS.tables) reloadEntityFromStorage('tables', false);
      else if (e.key === STORAGE_KEYS.customers) reloadEntityFromStorage('customers', false);
      else if (e.key === STORAGE_KEYS.products) reloadEntityFromStorage('products', false);
    };

    window.addEventListener('storage', handleStorageEvent);
    return () => {
      window.removeEventListener('storage', handleStorageEvent);
      if (broadcastRef.current) {
        broadcastRef.current.close();
        broadcastRef.current = null;
      }
    };
  }, []);

  // Persist cart locally
  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEYS.cart, JSON.stringify(cartItems));
    } catch {
      // ignore
    }
  }, [cartItems]);

  const persistAndSyncProducts = (updater: (prev: Product[]) => Product[]) => {
    setProducts((prev) => {
      const next = updater(prev);
      try {
        localStorage.setItem(STORAGE_KEYS.products, JSON.stringify(next));
      } catch {
        // ignore
      }
      emitRealtimeSync('products');
      return next;
    });
  };

  const persistAndSyncOrders = (
    updater: (prev: Order[]) => Order[],
    hint?: Pick<RealtimeMessage, 'eventHint' | 'orderNumber' | 'orderStatus'>
  ) => {
    const next = sanitizeOrdersList(updater(ordersRef.current));
    ordersRef.current = next;
    try {
      localStorage.setItem(STORAGE_KEYS.orders, JSON.stringify(next));
    } catch {
      // ignore
    }
    emitRealtimeSync('orders', hint);
    setOrders(next);
  };

  const persistAndSyncCustomers = (updater: (prev: Customer[]) => Customer[]) => {
    setCustomers((prev) => {
      const next = updater(prev);
      try {
        localStorage.setItem(STORAGE_KEYS.customers, JSON.stringify(next));
      } catch {
        // ignore
      }
      emitRealtimeSync('customers');
      return next;
    });
  };

  const persistAndSyncTables = (updater: (prev: RestaurantTable[]) => RestaurantTable[]) => {
    setTables((prev) => {
      const next = updater(prev);
      try {
        localStorage.setItem(STORAGE_KEYS.tables, JSON.stringify(next));
      } catch {
        // ignore
      }
      emitRealtimeSync('tables');
      return next;
    });
  };

  const createProduct = (newProd: Product) => {
    persistAndSyncProducts((prev) => [newProd, ...prev]);
    dispatchToast('Producto Creado', `${newProd.name} se agregó al catálogo oficial.`, 'success');
  };

  const updateProduct = (updated: Product) => {
    persistAndSyncProducts((prev) => prev.map((p) => (p.id === updated.id ? updated : p)));
    dispatchToast('Producto Actualizado', `Los cambios en ${updated.name} se guardaron correctamente.`, 'success');
  };

  const deleteProduct = (productId: string) => {
    const target = products.find((p) => p.id === productId);
    persistAndSyncProducts((prev) => prev.filter((p) => p.id !== productId));
    dispatchToast(
      'Producto Eliminado',
      `Se quitó ${target?.name || 'el producto'} definitivamente del catálogo.`,
      'info'
    );
  };

  const toggleProductAvailability = (productId: string) => {
    persistAndSyncProducts((prev) =>
      prev.map((p) => {
        if (p.id === productId) {
          const next = !p.isAvailable;
          dispatchToast(
            next ? 'Producto Disponible' : 'Producto Pausado',
            `${p.name} ahora está ${next ? 'disponible para pedidos' : 'oculto de la venta'}.`,
            'info'
          );
          return { ...p, isAvailable: next };
        }
        return p;
      })
    );
  };

  // Customers CRM operations
  const upsertCustomer = (
    customerData: Omit<Customer, 'id' | 'createdAt' | 'updatedAt'> & { id?: string },
    silent = false
  ): Customer => {
    const cleanDni = (customerData.dni || '').replace(/\D/g, '');
    const cleanPhone = (customerData.whatsapp || '').trim();
    const now = new Date().toISOString();

    const existing = customers.find(
      (c) =>
        (customerData.id && c.id === customerData.id) ||
        (cleanDni.length >= 8 && c.dni === cleanDni) ||
        (!cleanDni && cleanPhone.length >= 7 && c.whatsapp === cleanPhone)
    );

    const record: Customer = existing
      ? {
          ...existing,
          dni: cleanDni || existing.dni,
          fullName: customerData.fullName.trim() || existing.fullName,
          email: customerData.email.trim() || existing.email,
          whatsapp: cleanPhone || existing.whatsapp,
          address: customerData.address.trim() || existing.address,
          reference: customerData.reference.trim() || existing.reference,
          loyaltyPoints:
            typeof customerData.loyaltyPoints === 'number'
              ? customerData.loyaltyPoints
              : existing.loyaltyPoints || 0,
          tenantId: customerData.tenantId || existing.tenantId,
          updatedAt: now,
        }
      : {
          id: customerData.id || `cust-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          dni: cleanDni,
          fullName: customerData.fullName.trim(),
          email: customerData.email.trim(),
          whatsapp: cleanPhone,
          address: customerData.address.trim(),
          reference: customerData.reference.trim(),
          loyaltyPoints: customerData.loyaltyPoints || 0,
          tenantId: customerData.tenantId || activeTenant.id,
          createdAt: now,
          updatedAt: now,
        };

    persistAndSyncCustomers((prev) => {
      const idx = prev.findIndex((c) => c.id === record.id);
      if (idx >= 0) {
        const copy = [...prev];
        copy[idx] = record;
        return copy;
      }
      return [record, ...prev];
    });

    if (!silent) {
      dispatchToast(
        existing ? 'Cliente Actualizado' : 'Cliente Registrado en CRM',
        `${record.fullName} sincronizado en el módulo Clientes.`,
        'success'
      );
    }

    return record;
  };

  const deleteCustomer = (customerId: string) => {
    const target = customers.find((c) => c.id === customerId);
    const targetEmail = (target?.email || '').trim().toLowerCase();
    const targetPhone = (target?.whatsapp || '').replace(/\D/g, '').slice(-9);
    const targetDni = (target?.dni || '').replace(/\D/g, '');

    persistAndSyncCustomers((prev) => prev.filter((c) => c.id !== customerId));

    // Eliminar también todo el historial de pedidos asociados al cliente
    const deletedOrderIds = new Set<string>();
    const matchesCustomerOrder = (o: Order): boolean => {
      if (o.customerId === customerId) return true;
      if (targetEmail && o.customerEmail && o.customerEmail.trim().toLowerCase() === targetEmail) {
        return true;
      }
      if (
        targetPhone.length >= 7 &&
        o.customerPhone &&
        o.customerPhone.replace(/\D/g, '').slice(-9) === targetPhone
      ) {
        return true;
      }
      if (targetDni.length >= 8 && o.customerDni && o.customerDni.replace(/\D/g, '') === targetDni) {
        return true;
      }
      return false;
    };

    for (const o of orders) {
      if (matchesCustomerOrder(o)) {
        deletedOrderIds.add(o.id);
      }
    }

    if (deletedOrderIds.size > 0) {
      for (const orderId of deletedOrderIds) {
        void fetch(`/api/orders.php?id=${encodeURIComponent(orderId)}`, {
          method: 'DELETE',
          headers: { ...getAuthHeaders() },
        }).catch(() => {});
      }
      persistAndSyncOrders((prev) => prev.filter((o) => !deletedOrderIds.has(o.id)));
    }

    // También eliminar la cuenta vinculada en Tienda Virtual y sus respaldos locales para permitir re-registro y cerrar sesiones activas
    try {
      const STORE_ACCOUNTS_KEY = 'kh_store_customer_accounts_v1';
      const rawAccounts = localStorage.getItem(STORE_ACCOUNTS_KEY);
      if (rawAccounts) {
        const parsed = JSON.parse(rawAccounts);
        if (Array.isArray(parsed)) {
          const filtered = parsed.filter((acc: any) => {
            if (!acc || typeof acc !== 'object') return false;
            if (acc.crmCustomerId && acc.crmCustomerId === customerId) return false;
            const accEmail = String(acc.email || '').trim().toLowerCase();
            const accPhone = String(acc.phone || '').replace(/\D/g, '').slice(-9);
            const accDni = String(acc.dni || '').replace(/\D/g, '');
            if (targetEmail && accEmail === targetEmail) return false;
            if (targetPhone.length >= 7 && accPhone === targetPhone) return false;
            if (targetDni.length >= 8 && accDni === targetDni) return false;
            return true;
          });
          if (filtered.length !== parsed.length) {
            // Registrar bajas explícitas (tombstones) para que la tienda distinga una eliminación real
            // de una simple sobrescritura/sincronización de la lista de cuentas.
            try {
              const removedIds = parsed
                .filter((acc: any) => acc && typeof acc === 'object' && !filtered.includes(acc))
                .map((acc: any) => String(acc.id || ''))
                .filter(Boolean);
              if (removedIds.length > 0) {
                const TOMBSTONE_KEY = 'kh_store_deleted_account_ids_v1';
                const prevTomb = JSON.parse(localStorage.getItem(TOMBSTONE_KEY) || '[]');
                const nextTomb = Array.from(
                  new Set([...(Array.isArray(prevTomb) ? prevTomb : []), ...removedIds])
                ).slice(-200);
                localStorage.setItem(TOMBSTONE_KEY, JSON.stringify(nextTomb));
              }
            } catch {
              // ignore
            }
            const nextStr = JSON.stringify(filtered);
            localStorage.setItem(STORE_ACCOUNTS_KEY, nextStr);
            window.dispatchEvent(
              new StorageEvent('storage', { key: STORE_ACCOUNTS_KEY, newValue: nextStr })
            );
          }
        }
      }

      if (deletedOrderIds.size > 0) {
        const GUEST_IDS_KEY = 'kh_store_device_order_ids_v1';
        const rawGuestIds = localStorage.getItem(GUEST_IDS_KEY);
        if (rawGuestIds) {
          const parsedIds = JSON.parse(rawGuestIds);
          if (Array.isArray(parsedIds)) {
            const nextIds = parsedIds.filter((id) => !deletedOrderIds.has(String(id)));
            if (nextIds.length !== parsedIds.length) {
              const nextIdsStr = JSON.stringify(nextIds);
              localStorage.setItem(GUEST_IDS_KEY, nextIdsStr);
              window.dispatchEvent(
                new StorageEvent('storage', { key: GUEST_IDS_KEY, newValue: nextIdsStr })
              );
            }
          }
        }

        const OWN_ORDERS_KEY = 'kh_store_device_orders_v1';
        const rawSnapshots = localStorage.getItem(OWN_ORDERS_KEY);
        if (rawSnapshots) {
          const parsedSnapshots = JSON.parse(rawSnapshots);
          if (Array.isArray(parsedSnapshots)) {
            const nextSnaps = parsedSnapshots.filter(
              (o: any) => o && !deletedOrderIds.has(String(o.id))
            );
            if (nextSnaps.length !== parsedSnapshots.length) {
              const nextSnapsStr = JSON.stringify(nextSnaps);
              localStorage.setItem(OWN_ORDERS_KEY, nextSnapsStr);
              window.dispatchEvent(
                new StorageEvent('storage', { key: OWN_ORDERS_KEY, newValue: nextSnapsStr })
              );
            }
          }
        }
      }
    } catch {
      // ignore
    }

    dispatchToast(
      'Cliente Eliminado',
      deletedOrderIds.size > 0
        ? `El registro y sus ${deletedOrderIds.size} pedido(s) históricos fueron eliminados.`
        : 'El registro fue retirado de la cartera CRM.',
      'info'
    );
  };

  const adjustCustomerPoints = (customerId: string, delta: number) => {
    const now = new Date().toISOString();
    persistAndSyncCustomers((prev) =>
      prev.map((c) => {
        if (c.id !== customerId) return c;
        let nextPoints = Math.max(0, (c.loyaltyPoints || 0) + delta);
        if (delta > 0) {
          try {
            const bRaw = localStorage.getItem('kh_erp_benefits_v1');
            if (bRaw) {
              const bParsed = JSON.parse(bRaw) as { pointsConfig?: { stampsPerCardGoal?: number; capPointsAtGoal?: boolean } };
              if (bParsed?.pointsConfig?.capPointsAtGoal !== false) {
                const goal = Math.max(1, Number(bParsed?.pointsConfig?.stampsPerCardGoal || 8));
                const cur = Math.max(0, Number(c.loyaltyPoints || 0));
                nextPoints = cur >= goal ? cur : Math.min(goal, cur + delta);
              }
            }
          } catch {
            // ignore storage errors
          }
        }
        let walletCustomerId = c.id;
        try {
          const accRaw = localStorage.getItem('kh_store_customer_accounts_v1');
          if (accRaw) {
            const accs = JSON.parse(accRaw) as Array<{ id?: string; crmCustomerId?: string; phone?: string }>;
            const cleanCrmPhone = (c.whatsapp || '').replace(/\D+/g, '').slice(-9);
            const matchedAcc = Array.isArray(accs)
              ? accs.find(
                  (a) =>
                    a?.crmCustomerId === c.id ||
                    (cleanCrmPhone.length >= 9 && (a?.phone || '').replace(/\D+/g, '').slice(-9) === cleanCrmPhone)
                )
              : undefined;
            if (matchedAcc?.id) {
              walletCustomerId = matchedAcc.id;
            }
          }
        } catch {
          // fallback to CRM customer id
        }
        syncGoogleWalletPointsInBackground({ customerId: walletCustomerId, points: nextPoints });
        return {
          ...c,
          loyaltyPoints: nextPoints,
          updatedAt: now,
        };
      })
    );
  };

  // Floor Tables operations
  const getTablesForTenant = useCallback(
    (tenantId: string): RestaurantTable[] => {
      return tables
        .filter((t) => t.tenantId === tenantId)
        .sort((a, b) => a.orderIndex - b.orderIndex);
    },
    [tables]
  );

  const addTable = (data: {
    tenantId: string;
    zone: string;
    name: string;
    capacity: number;
    shape: TableShape;
  }): RestaurantTable => {
    const branchTables = tables.filter((t) => t.tenantId === data.tenantId);
    const nextOrder = branchTables.length > 0 ? Math.max(...branchTables.map((t) => t.orderIndex)) + 1 : 0;
    const newTable: RestaurantTable = {
      id: `tbl-${data.tenantId}-${Date.now()}`,
      tenantId: data.tenantId,
      zone: data.zone.trim() || 'Salón Principal',
      name: data.name.trim(),
      capacity: Math.max(1, data.capacity),
      shape: data.shape,
      orderIndex: nextOrder,
    };
    persistAndSyncTables((prev) => [...prev, newTable]);
    dispatchToast('Mesa Añadida', `${newTable.name} creada en ${newTable.zone}.`, 'success');
    return newTable;
  };

  const updateTable = (updated: RestaurantTable) => {
    persistAndSyncTables((prev) => prev.map((t) => (t.id === updated.id ? updated : t)));
    dispatchToast('Mesa Actualizada', `Configuración de ${updated.name} guardada.`, 'success');
  };

  const deleteTable = (tableId: string) => {
    persistAndSyncTables((prev) => prev.filter((t) => t.id !== tableId));
    dispatchToast('Mesa Eliminada', 'La mesa fue retirada del plano de salón.', 'info');
  };

  const moveTableOrder = (tableId: string, direction: 'prev' | 'next') => {
    persistAndSyncTables((prev) => {
      const target = prev.find((t) => t.id === tableId);
      if (!target) return prev;
      const sameZone = prev
        .filter((t) => t.tenantId === target.tenantId && t.zone === target.zone)
        .sort((a, b) => a.orderIndex - b.orderIndex);
      const idx = sameZone.findIndex((t) => t.id === tableId);
      const swapIdx = direction === 'prev' ? idx - 1 : idx + 1;
      if (idx < 0 || swapIdx < 0 || swapIdx >= sameZone.length) return prev;

      const neighbor = sameZone[swapIdx];
      return prev.map((t) => {
        if (t.id === target.id) return { ...t, orderIndex: neighbor.orderIndex };
        if (t.id === neighbor.id) return { ...t, orderIndex: target.orderIndex };
        return t;
      });
    });
  };

  const setTableBillRequested = (tableId: string, requested: boolean) => {
    persistAndSyncTables((prev) =>
      prev.map((t) => (t.id === tableId ? { ...t, billRequested: requested } : t))
    );
  };

  const setTableReservation = (tableId: string, reservation: TableReservation | null) => {
    persistAndSyncTables((prev) =>
      prev.map((t) => (t.id === tableId ? { ...t, reservation } : t))
    );
  };

  const transferOrMergeTableOrder = (sourceOrderId: string, targetTable: RestaurantTable) => {
    const sourceOrder = orders.find((o) => o.id === sourceOrderId);
    if (!sourceOrder) return;
    const nowIso = new Date().toISOString();

    const targetActiveOrder = orders.find(
      (o) =>
        o.id !== sourceOrderId &&
        o.tenantId === targetTable.tenantId &&
        o.tableId === targetTable.id &&
        o.status !== 'cancelado' &&
        (o.status !== 'entregado' || o.paymentStatus === 'pendiente')
    );

    if (targetActiveOrder) {
      persistAndSyncOrders((prev) =>
        prev
          .filter((o) => o.id !== sourceOrderId)
          .map((o) => {
            if (o.id !== targetActiveOrder.id) return o;
            const mergedItems = [...o.items, ...sourceOrder.items];
            const newSubtotal = Number(
              mergedItems.reduce((acc, it) => acc + it.totalPrice, 0).toFixed(2)
            );
            const newTotal = Math.max(0, Number((newSubtotal + o.deliveryFee - o.discount).toFixed(2)));
            return {
              ...o,
              items: mergedItems,
              subtotal: newSubtotal,
              total: newTotal,
              updatedAt: nowIso,
            };
          })
      );
      dispatchToast(
        'Mesas Unidas',
        `La cuenta de ${sourceOrder.tableNumber || 'Mesa'} se fusionó con ${targetTable.name}.`,
        'success'
      );
    } else {
      persistAndSyncOrders((prev) =>
        prev.map((o) =>
          o.id === sourceOrderId
            ? {
                ...o,
                tableId: targetTable.id,
                tableNumber: targetTable.name,
                updatedAt: nowIso,
              }
            : o
        )
      );
      dispatchToast('Mesa Transferida', `Pedido movido a ${targetTable.name}.`, 'success');
    }
  };

  const splitTableOrderByItems = (
    orderId: string,
    selectedItemIds: string[],
    paymentMethod: PaymentMethod
  ): { paidOrder: Order | null; remainingOrder: Order | null } => {
    const source = orders.find((o) => o.id === orderId);
    if (!source || selectedItemIds.length === 0) {
      return { paidOrder: null, remainingOrder: null };
    }

    const selectedSet = new Set(selectedItemIds);
    const paidItems = source.items.filter((i) => selectedSet.has(i.itemId));
    const remainingItems = source.items.filter((i) => !selectedSet.has(i.itemId));
    if (paidItems.length === 0) return { paidOrder: null, remainingOrder: source };

    const nowIso = new Date().toISOString();

    if (remainingItems.length === 0) {
      const paidFull: Order = {
        ...source,
        paymentMethod,
        paymentStatus: 'pagado',
        status: 'entregado',
        deliveredAt: nowIso,
        updatedAt: nowIso,
      };
      persistAndSyncOrders((prev) => prev.map((o) => (o.id === orderId ? paidFull : o)));
      if (source.tableId) setTableBillRequested(source.tableId, false);
      return { paidOrder: paidFull, remainingOrder: null };
    }

    const paidSubtotal = Number(paidItems.reduce((acc, i) => acc + i.totalPrice, 0).toFixed(2));
    const remSubtotal = Number(remainingItems.reduce((acc, i) => acc + i.totalPrice, 0).toFixed(2));

    const paidOrder: Order = {
      ...source,
      id: `ord-split-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      orderNumber: `${source.orderNumber}-S`,
      items: paidItems,
      subtotal: paidSubtotal,
      deliveryFee: 0,
      discount: 0,
      total: paidSubtotal,
      paymentMethod,
      paymentStatus: 'pagado',
      status: 'entregado',
      createdAt: nowIso,
      deliveredAt: nowIso,
      updatedAt: nowIso,
    };

    const remainingOrder: Order = {
      ...source,
      items: remainingItems,
      subtotal: remSubtotal,
      total: Math.max(0, Number((remSubtotal + source.deliveryFee - source.discount).toFixed(2))),
      updatedAt: nowIso,
    };

    persistAndSyncOrders((prev) => [
      paidOrder,
      ...prev.map((o) => (o.id === orderId ? remainingOrder : o)),
    ]);

    return { paidOrder, remainingOrder };
  };

  const createOrder = (
    orderData: Omit<Order, 'id' | 'orderNumber' | 'createdAt' | 'status'>,
    options?: CreateOrderOptions
  ): Order => {
    const maxNum = ordersRef.current.reduce((max, o) => {
      const num = parseInt(o.orderNumber.replace(/\D/g, ''), 10);
      return Number.isFinite(num) && num > max ? num : max;
    }, 1020);
    const nextNumber = maxNum + 1;
    const nowIso = new Date().toISOString();

    // Auto-register or update customer in CRM if real customer details are provided
    let linkedCustomerId = orderData.customerId;
    const rawName = (orderData.customerName || '').trim();
    const isGenericCustomer =
      !rawName ||
      rawName.toLowerCase() === 'cliente mostrador' ||
      rawName.toLowerCase().startsWith('mesa ');

    if (!isGenericCustomer || (orderData.customerDni && orderData.customerDni.length >= 8)) {
      const savedCustomer = upsertCustomer(
        {
          id: orderData.customerId,
          dni: orderData.customerDni || '',
          fullName: isGenericCustomer ? `Cliente DNI ${orderData.customerDni}` : rawName,
          email: orderData.customerEmail || '',
          whatsapp:
            orderData.customerPhone && orderData.customerPhone !== 'POS Mostrador' && orderData.customerPhone !== 'Salón'
              ? orderData.customerPhone
              : '',
          address:
            orderData.deliveryAddress && orderData.deliveryAddress !== 'Recojo en Sucursal'
              ? orderData.deliveryAddress
              : '',
          reference: orderData.deliveryReference || '',
          tenantId: orderData.tenantId,
        },
        true
      );
      linkedCustomerId = savedCustomer.id;
    }

    // Sanitizar ítems para evitar que imágenes pesadas en Base64 se dupliquen por cada pedido y llenen los 5MB de localStorage
    const sanitizedItems = (orderData.items || []).map(item => ({
      ...item,
      productImage:
        item.productImage && item.productImage.startsWith('data:') && item.productImage.length > 300
          ? ''
          : item.productImage,
      halfAndHalf: item.halfAndHalf
        ? {
            ...item.halfAndHalf,
            firstHalfImage:
              item.halfAndHalf.firstHalfImage &&
              item.halfAndHalf.firstHalfImage.startsWith('data:') &&
              item.halfAndHalf.firstHalfImage.length > 300
                ? ''
                : item.halfAndHalf.firstHalfImage,
            secondHalfImage:
              item.halfAndHalf.secondHalfImage &&
              item.halfAndHalf.secondHalfImage.startsWith('data:') &&
              item.halfAndHalf.secondHalfImage.length > 300
                ? ''
                : item.halfAndHalf.secondHalfImage,
          }
        : undefined,
    }));

    const newOrder: Order = {
      ...orderData,
      items: sanitizedItems,
      customerId: linkedCustomerId,
      id: `ord-${Date.now()}`,
      orderNumber: `#KH-${nextNumber}`,
      createdAt: nowIso,
      updatedAt: nowIso,
      status: 'recibido',
    };

    persistAndSyncOrders((prev) => [newOrder, ...prev], {
      eventHint: 'new_order',
      orderNumber: newOrder.orderNumber,
      orderStatus: 'recibido',
    });

    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      void enqueueOfflineOperation({
        id: `order:${newOrder.id}`,
        type: 'order_create',
        key: STORAGE_KEYS.orders,
        payload: JSON.stringify({ orderId: newOrder.id, orderNumber: newOrder.orderNumber }),
      });
      dispatchToast(
        'Modo Offline Activo',
        `Pedido ${newOrder.orderNumber} guardado en IndexedDB. Se sincronizará al volver la red.`,
        'warning',
        { scope: 'admin' }
      );
    }

    // Respaldo directo en tabla relacional MySQL (orders / order_items)
    // La difusión SSE ocurre automáticamente en diskPersistence al confirmar guardado en kv_storage
    // (La Carta WhatsApp registra el pedido ella misma de forma esperada para garantizar que llegue a Central)
    if (!options?.skipServerPost) void (async () => {
      try {
        await fetch('/api/orders.php', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', ...getAuthHeaders() },
          body: JSON.stringify({
            id: newOrder.id,
            tenant_id: newOrder.tenantId,
            order_number: newOrder.orderNumber,
            channel: newOrder.channel,
            status: newOrder.status,
            customer_name: newOrder.customerName,
            customer_phone: newOrder.customerPhone,
            delivery_address: newOrder.deliveryAddress,
            delivery_reference: newOrder.deliveryReference || '',
            delivery_lat: typeof newOrder.deliveryLat === 'number' ? newOrder.deliveryLat : null,
            delivery_lng: typeof newOrder.deliveryLng === 'number' ? newOrder.deliveryLng : null,
            payment_method: newOrder.paymentMethod,
            payment_status: newOrder.paymentStatus,
            total: newOrder.total,
            items: (newOrder.items || []).map((it) => ({
              id: it.productId,
              name: it.productName,
              quantity: it.quantity,
              price: it.unitPrice,
              totalPrice: it.totalPrice,
            })),
            order: newOrder,
          }),
        });
      } catch {
        // ignore
      }
    })();

    dispatchToast(
      '¡Nuevo Pedido Sincronizado!',
      `Orden ${newOrder.orderNumber} enviada en tiempo real a Cocina KDS${
        newOrder.channel === 'online' || newOrder.channel === 'pos-delivery' ? ' y Delivery' : ''
      }.`,
      'success',
      {
        scope: 'admin',
        browserNotify: typeof document !== 'undefined' && document.hidden,
        browserTag: `order-${newOrder.orderNumber}`,
        browserUrl: getAdminEntryUrl(),
      }
    );

    const branchForWa = tenants.find((t) => t.id === newOrder.tenantId)?.name || activeTenant.name;
    const isUnpaidOnlinePayment =
      newOrder.paymentStatus === 'pendiente' &&
      (newOrder.paymentMethod === 'culqi' || String(newOrder.id || '').startsWith('ord_wa_'));
    if (!isUnpaidOnlinePayment && !options?.skipWhatsAppNotify) {
      void notifyOrderStatusViaWhatsApp({
        order: newOrder,
        status: 'recibido',
        branchName: branchForWa,
        brandName: customization.appName,
      });
    }

    return newOrder;
  };

  // Inyectar en tiempo real pedidos creados por el Agente IA de WhatsApp vía SSE
  const createOrderRef = useRef(createOrder);
  createOrderRef.current = createOrder;
  const productsRef = useRef(products);
  productsRef.current = products;

  useEffect(() => {
    const handleWaOrder = (ev: Event) => {
      // Solo procesar inyección operativa de pedidos WhatsApp en el panel ERP/Admin (nunca en la tienda del cliente)
      if (getCurrentNotificationSurface() !== 'admin') return;
      const incoming = (ev as CustomEvent)?.detail;
      if (!incoming || !incoming.orderNumber || !Array.isArray(incoming.items)) return;
      const alreadyExists = ordersRef.current.some(
        (o) => o.orderNumber === incoming.orderNumber || o.id === incoming.id
      );
      if (alreadyExists) return;

      const resolvedTenantId = tenants.some((t) => t.id === incoming.tenantId)
        ? String(incoming.tenantId)
        : activeTenant.id;
      const nowIso = new Date().toISOString();
      const waOrder: Order = {
        id: String(incoming.id || `ord_wa_${Date.now()}`),
        orderNumber: String(incoming.orderNumber),
        tenantId: resolvedTenantId,
        channel: incoming.channel === 'pos-takeaway' ? 'pos-takeaway' : 'online',
        status: incoming.paymentStatus === 'pagado' ? 'recibido' : ('recibido' as OrderStatus),
        customerName: String(incoming.customerName || 'Cliente WhatsApp'),
        customerPhone: String(incoming.customerPhone || ''),
        deliveryAddress: String(incoming.deliveryAddress || 'Por confirmar'),
        deliveryReference: String(incoming.deliveryReference || 'Pedido tomado por Bot WhatsApp'),
        paymentMethod: incoming.paymentMethod || 'culqi',
        paymentStatus: incoming.paymentStatus === 'pagado' ? 'pagado' : 'pendiente',
        subtotal: Number(incoming.subtotal || incoming.total || 0),
        deliveryFee: Number(incoming.deliveryFee || 0),
        discount: 0,
        total: Number(incoming.total || 0),
        estimatedMinutes: Number(incoming.estimatedMinutes || 35),
        createdAt: String(incoming.createdAt || nowIso),
        updatedAt: String(incoming.updatedAt || nowIso),
        items: incoming.items.map((item: {
          itemId?: string;
          productId: string;
          productName: string;
          size?: Order['items'][number]['size'];
          subOptions?: Order['items'][number]['subOptions'];
          extras?: Order['items'][number]['extras'];
          unitPrice: number;
          quantity: number;
          totalPrice?: number;
        }, idx: number) => ({
          itemId: item.itemId || `wa_ai_${Date.now()}_${idx}`,
          productId: item.productId,
          productName: item.productName,
          productImage: productsRef.current.find((p) => p.id === item.productId)?.imageUrl || '',
          ...(item.size ? { size: item.size } : {}),
          subOptions: Array.isArray(item.subOptions) ? item.subOptions : [],
          extras: Array.isArray(item.extras) ? item.extras : [],
          unitPrice: Number(item.unitPrice || 0),
          quantity: Number(item.quantity || 1),
          totalPrice: Number(item.totalPrice ?? Number(item.unitPrice || 0) * Number(item.quantity || 1)),
        })),
      };
      persistAndSyncOrders((prev) => {
        if (prev.some((o) => o.id === waOrder.id || o.orderNumber === waOrder.orderNumber)) {
          return prev;
        }
        return [waOrder, ...prev];
      });
      dispatchToast(
        'Nuevo Pedido WhatsApp',
        `${waOrder.orderNumber} (${waOrder.paymentStatus === 'pagado' ? 'Pagado' : 'Pendiente de pago'}) registrado en Pedidos.`,
        'info',
        { scope: 'admin' }
      );
    };

    window.addEventListener('kh-sse-whatsapp-order-created', handleWaOrder);
    return () => window.removeEventListener('kh-sse-whatsapp-order-created', handleWaOrder);
  }, [activeTenant.id]);

  const updateOrderStatus = (orderId: string, status: OrderStatus, patch?: OrderStatusPatch) => {
    const targetOrder = orders.find((o) => o.id === orderId);
    const nowIso = new Date().toISOString();

    persistAndSyncOrders(
      (prev) =>
        prev.map((o) => {
          if (o.id !== orderId) return o;
          return {
            ...o,
            status,
            updatedAt: nowIso,
            ...(patch?.assignedDriverId ? { assignedDriverId: patch.assignedDriverId } : {}),
            ...(patch?.assignedDriverName ? { assignedDriverName: patch.assignedDriverName } : {}),
            ...(patch?.paymentStatus ? { paymentStatus: patch.paymentStatus } : {}),
            ...(patch?.pickupProofPhoto ? { pickupProofPhoto: patch.pickupProofPhoto } : {}),
            ...(patch?.pickupProofAt ? { pickupProofAt: patch.pickupProofAt } : {}),
            ...(patch?.pickupProofDriverName ? { pickupProofDriverName: patch.pickupProofDriverName } : {}),
            ...(patch?.deliveryProofPhoto ? { deliveryProofPhoto: patch.deliveryProofPhoto } : {}),
            ...(patch?.deliveryProofAt ? { deliveryProofAt: patch.deliveryProofAt } : {}),
            ...(patch?.deliveryProofDriverName ? { deliveryProofDriverName: patch.deliveryProofDriverName } : {}),
            ...(patch?.deliveryAuthorizedBy ? { deliveryAuthorizedBy: patch.deliveryAuthorizedBy } : {}),
            ...(patch?.voidReason ? { voidReason: patch.voidReason } : {}),
            ...(patch?.voidedAt ? { voidedAt: patch.voidedAt } : {}),
            ...(patch?.voidedBy ? { voidedBy: patch.voidedBy } : {}),
            ...(patch?.sunatStatus ? { sunatStatus: patch.sunatStatus } : {}),
            ...(patch?.sunatSerieNumero ? { sunatSerieNumero: patch.sunatSerieNumero } : {}),
            ...(patch?.sunatPdfUrl ? { sunatPdfUrl: patch.sunatPdfUrl } : {}),
            ...(patch?.sunatXmlUrl ? { sunatXmlUrl: patch.sunatXmlUrl } : {}),
            ...(patch?.sunatCdrUrl ? { sunatCdrUrl: patch.sunatCdrUrl } : {}),
            ...(patch?.sunatQrCode ? { sunatQrCode: patch.sunatQrCode } : {}),
            ...(patch?.paymentMethod ? { paymentMethod: patch.paymentMethod } : {}),
            ...(patch?.paymentSplits ? { paymentSplits: patch.paymentSplits } : {}),
            ...(patch?.cashReceived !== undefined ? { cashReceived: patch.cashReceived } : {}),
            ...(patch?.changeAmount !== undefined ? { changeAmount: patch.changeAmount } : {}),
            ...(patch?.invoiceType ? { invoiceType: patch.invoiceType } : {}),
            ...(patch?.invoiceDocument !== undefined ? { invoiceDocument: patch.invoiceDocument } : {}),
            ...(patch?.invoiceBusinessName !== undefined ? { invoiceBusinessName: patch.invoiceBusinessName } : {}),
            ...(patch?.invoiceFiscalAddress !== undefined ? { invoiceFiscalAddress: patch.invoiceFiscalAddress } : {}),
            ...(status === 'en_ruta' ? { dispatchedAt: nowIso } : {}),
            ...(status === 'entregado' ? { deliveredAt: nowIso, paymentStatus: 'pagado' } : {}),
          };
        }),
      {
        eventHint: 'order_status',
        orderNumber: targetOrder?.orderNumber,
        orderStatus: status,
      }
    );

    void fetch(`/api/orders.php?id=${encodeURIComponent(orderId)}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', ...getAuthHeaders() },
      body: JSON.stringify({
        status,
        ...(patch?.assignedDriverId ? { assignedDriverId: patch.assignedDriverId } : {}),
        ...(patch?.assignedDriverName ? { assignedDriverName: patch.assignedDriverName } : {}),
      }),
    })
      .then(async (res) => {
        if (res.status === 409) {
          const payload = await res.json().catch(() => null);
          dispatchToast(
            'Conflicto de Asignación',
            payload?.error || 'Este pedido ya fue tomado o cambió de estado.',
            'warning'
          );
        }
      })
      .catch(() => {});

    if (targetOrder) {
      const prevStatus = targetOrder.status;
      const statusLabels: Record<OrderStatus, string> = {
        recibido: 'En Espera',
        en_cocina: 'En Preparación',
        en_horno: 'En Horno a la Leña 🔥',
        listo: 'Listo para Despacho / Recojo ✅',
        en_ruta: 'En Ruta de Delivery 🛵',
        entregado: 'Entregado / Completado 🎉',
        cancelado: 'Cancelado ❌',
      };
      dispatchToast(
        `Pedido ${targetOrder.orderNumber}`,
        `Estado en tiempo real: ${statusLabels[status]}`,
        'info',
        { scope: 'admin' }
      );

      if (prevStatus !== status) {
        const branchForWa = tenants.find((t) => t.id === targetOrder.tenantId)?.name || activeTenant.name;
        const updatedOrderSnapshot: Order = {
          ...targetOrder,
          status,
          ...(patch?.assignedDriverName ? { assignedDriverName: patch.assignedDriverName } : {}),
        };
        void notifyOrderStatusViaWhatsApp({
          order: updatedOrderSnapshot,
          status,
          branchName: branchForWa,
          brandName: customization.appName,
        });
      }

      // Notify external lifecycle listeners
      orderLifecycleListeners.forEach((listener) => {
        try {
          listener({ ...targetOrder, status }, prevStatus, status);
        } catch (err) {
          console.error('[OrderCatalog] Error en listener de ciclo de vida:', err);
        }
      });
    }
  };

  const appendItemsToOrder = (
    orderId: string,
    newItems: OrderItem[],
    additionalSubtotal: number,
    additionalTotal: number
  ) => {
    const nowIso = new Date().toISOString();
    persistAndSyncOrders(
      (prev) =>
        prev.map((o) => {
          if (o.id !== orderId) return o;
          const maxExistingRound = o.items.reduce((max, item) => Math.max(max, item.roundNumber || 1), 1);
          const nextRound = maxExistingRound + 1;
          const taggedNewItems = newItems.map((item) => ({
            ...item,
            roundNumber: nextRound,
            addedAt: nowIso,
          }));
          return {
            ...o,
            items: [...o.items, ...taggedNewItems],
            subtotal: o.subtotal + additionalSubtotal,
            total: o.total + additionalTotal,
            updatedAt: nowIso,
            status: 'en_cocina',
          };
        }),
      {
        eventHint: 'order_status',
        orderStatus: 'en_cocina',
      }
    );
    dispatchToast(
      'Comanda Adicional Enviada',
      'Los productos fueron agregados a la mesa y despachados a Cocina KDS.',
      'success'
    );
  };

  const markOrderPaid = (
    orderId: string,
    opts?: {
      paymentMethod?: PaymentMethod;
      mercadoPagoReference?: string;
      culqiReference?: string;
      flowReference?: string;
      silent?: boolean;
    }
  ) => {
    persistAndSyncOrders((prev) =>
      prev.map((o) =>
        o.id === orderId
          ? {
              ...o,
              paymentStatus: 'pagado',
              ...(opts?.paymentMethod ? { paymentMethod: opts.paymentMethod } : {}),
              ...(opts?.mercadoPagoReference ? { mercadoPagoReference: opts.mercadoPagoReference } : {}),
              ...(opts?.culqiReference ? { culqiReference: opts.culqiReference } : {}),
              ...(opts?.flowReference ? { flowReference: opts.flowReference } : {}),
              updatedAt: new Date().toISOString(),
            }
          : o
      )
    );
    if (!opts?.silent) {
      dispatchToast('Pago Confirmado', 'El pedido figura como pagado en todas las terminales.', 'success');
    }
  };

  const deleteOrder = (orderId: string) => {
    void fetch(`/api/orders.php?id=${encodeURIComponent(orderId)}`, {
      method: 'DELETE',
      headers: { ...getAuthHeaders() },
    }).catch(() => {});
    persistAndSyncOrders((prev) => prev.filter((o) => o.id !== orderId));
  };

  // Cart operations
  const addToCart = (item: OrderItem) => {
    setCartItems((prev) => {
      const existingIdx = prev.findIndex(
        (i) =>
          i.productId === item.productId &&
          i.size?.id === item.size?.id &&
          JSON.stringify(i.subOptions) === JSON.stringify(item.subOptions) &&
          JSON.stringify(i.extras) === JSON.stringify(item.extras)
      );
      if (existingIdx >= 0) {
        const copy = [...prev];
        const existing = copy[existingIdx];
        const newQty = existing.quantity + item.quantity;
        copy[existingIdx] = {
          ...existing,
          quantity: newQty,
          totalPrice: existing.unitPrice * newQty,
        };
        return copy;
      }
      return [...prev, item];
    });

    dispatchToast(
      'Agregado a la Bolsa',
      `${item.quantity}x ${item.productName} ${item.size ? `(${item.size.name})` : ''} añadido.`,
      'success'
    );
  };

  const removeFromCart = (itemId: string) => {
    setCartItems((prev) => prev.filter((i) => i.itemId !== itemId));
  };

  const updateCartItemQty = (itemId: string, delta: number) => {
    setCartItems((prev) =>
      prev
        .map((item) => {
          if (item.itemId === itemId) {
            const nextQty = item.quantity + delta;
            if (nextQty <= 0) return null;
            return {
              ...item,
              quantity: nextQty,
              totalPrice: item.unitPrice * nextQty,
            };
          }
          return item;
        })
        .filter(Boolean) as OrderItem[]
    );
  };

  const clearCart = () => {
    setCartItems([]);
  };

  const [fuelExpenses, setFuelExpenses] = useState<DriverFuelExpense[]>(() => loadFuelExpenses());

  useEffect(() => {
    const authHeaders = getAuthHeaders();
    if (!authHeaders['x-erp-token']) return;
    void fetch('/api/driver-expenses.php', { headers: { ...authHeaders } })
      .then(async (res) => {
        if (!res.ok) return;
        const json = await res.json().catch(() => null);
        if (json?.success && Array.isArray(json.data)) {
          setFuelExpenses(json.data);
          saveFuelExpenses(json.data);
        }
      })
      .catch(() => {});
  }, []);

  const recordFuelExpense = useCallback(
    (params: {
      driverId: string;
      driverName: string;
      tenantId: string;
      amount: number;
      source?: FuelExpenseSource;
      note?: string;
      odometerKm?: number;
    }): DriverFuelExpense | null => {
      if (!Number.isFinite(params.amount) || params.amount <= 0) {
        dispatchToast('Monto inválido', 'El gasto de combustible debe ser mayor a S/ 0.00.', 'warning');
        return null;
      }

      const entry = buildFuelExpenseEntry(params);
      setFuelExpenses((prev) => {
        const next = [entry, ...prev].slice(0, 1000);
        saveFuelExpenses(next);
        return next;
      });

      const authHeaders = getAuthHeaders();
      if (authHeaders['x-erp-token']) {
        void fetch('/api/driver-expenses.php', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', ...authHeaders },
          body: JSON.stringify(entry),
        }).catch(() => {});
      }

      dispatchToast(
        'Combustible Registrado',
        `${entry.driverName}: S/ ${entry.amount.toFixed(2)} (${entry.source === 'efectivo_ruta' ? 'Efectivo de ruta' : 'Caja chica'}).`,
        'success'
      );
      return entry;
    },
    [dispatchToast]
  );

  const getDriverDailyMetrics = useCallback(
    (options?: { driverId?: string; tenantId?: string; date?: string }) =>
      calculateDriverDailyMetrics(orders, fuelExpenses, options),
    [orders, fuelExpenses]
  );

  const cartSubtotal = cartItems.reduce((acc, item) => acc + item.totalPrice, 0);
  const cartTotal = cartSubtotal > 0 ? cartSubtotal + deliveryFee : 0;

  return (
    <OrderCatalogContext.Provider
      value={{
        products,
        orders,
        customers,
        tables,
        lastRealtimeSyncAt,
        createProduct,
        updateProduct,
        deleteProduct,
        toggleProductAvailability,
        createOrder,
        updateOrderStatus,
        appendItemsToOrder,
        markOrderPaid,
        deleteOrder,
        upsertCustomer,
        adjustCustomerPoints,
        deleteCustomer,
        getTablesForTenant,
        addTable,
        updateTable,
        deleteTable,
        moveTableOrder,
        setTableBillRequested,
        setTableReservation,
        transferOrMergeTableOrder,
        splitTableOrderByItems,
        cartItems,
        addToCart,
        removeFromCart,
        updateCartItemQty,
        clearCart,
        cartSubtotal,
        cartTotal,
        deliveryFee,
        offlineStatus,
        syncOfflineQueueNow: syncPendingOfflineQueue,
        fuelExpenses,
        recordFuelExpense,
        getDriverDailyMetrics,
      }}
    >
      {children}
    </OrderCatalogContext.Provider>
  );
};

export const useOrderCatalog = () => {
  const context = useContext(OrderCatalogContext);
  if (!context) {
    throw new Error('useOrderCatalog must be used within an OrderCatalogProvider');
  }
  return context;
};
