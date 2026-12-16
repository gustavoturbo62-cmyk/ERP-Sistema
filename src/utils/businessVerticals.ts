import {
  BusinessVerticalId,
  KdsColumnConfig,
  KdsOrderTypeFilter,
  OperationsWorkflowConfig,
  TenantCustomization,
} from '../types/settings';
import { Order } from '../types/catalog';

export interface BusinessVerticalPreset {
  id: BusinessVerticalId;
  name: string;
  shortName: string;
  emoji: string;
  description: string;
  suggestedAppName: string;
  suggestedSlogan: string;
  suggestedColor: string;
  suggestedSeoBusinessType: 'Restaurant' | 'FastFoodRestaurant' | 'LocalBusiness';
  workflow: OperationsWorkflowConfig;
}

export const BUSINESS_VERTICAL_PRESETS: Record<BusinessVerticalId, BusinessVerticalPreset> = {
  pizzeria: {
    id: 'pizzeria',
    name: 'Pizzería Artesanal',
    shortName: 'Pizzería',
    emoji: '🍕',
    description: 'Flujo con estirado de masa, horneado a la leña y despacho caliente.',
    suggestedAppName: 'Mi Pizzería ERP',
    suggestedSlogan: 'El sabor artesanal respaldado por tecnología ágil',
    suggestedColor: '#f97316',
    suggestedSeoBusinessType: 'Restaurant',
    workflow: {
      vertical: 'pizzeria',
      moduleLabel: 'Cocina KDS',
      stationLabel: 'Estación de Cocina',
      mobileTabQueue: 'Cola',
      mobileTabProgress: 'Horno 🔥',
      mobileTabReady: 'Listos ✅',
      column1Title: '1. Por Preparar',
      column2Title: '2. En Horno a la Leña',
      column3Title: '3. Listos para Despacho',
      emptyColumn1Text: 'No hay comandas pendientes en cola',
      emptyColumn2Text: 'El horno está libre para nuevas pizzas',
      emptyColumn3Text: 'No hay pizzas esperando recojo o motorizado',
      stage1: {
        enabled: true,
        statusLabel: 'En cocina / Preparando masa',
        shortLabel: 'Cocina',
        actionLabel: 'Preparar Masa',
        emoji: '👨‍🍳',
      },
      stage2: {
        enabled: true,
        statusLabel: 'En Horno a la Leña',
        shortLabel: 'Horno',
        actionLabel: 'Al Horno 🔥',
        fromStage1ActionLabel: 'Meter al Horno 🔥',
        emoji: '🔥',
      },
      readyActionLabel: '¡Pizza Lista! Avisar Despacho ✅',
      readyShortLabel: 'Lista ✅',
      deliveryDispatchLabel: 'Enviar a Motorizado / En Ruta 🛵',
      pickupDispatchLabel: 'Entregar en Salón / Mostrador 🎉',
      warningMinutes: 12,
      lateMinutes: 20,
    },
  },
  burgers: {
    id: 'burgers',
    name: 'Hamburguesería / Parrilla',
    shortName: 'Burgers & Grill',
    emoji: '🍔',
    description: 'Ideal para burgers, fast food, parrillas y alitas con plancha y armado.',
    suggestedAppName: 'Burger House ERP',
    suggestedSlogan: 'Parrilla al instante con operación sin demoras',
    suggestedColor: '#e11d48',
    suggestedSeoBusinessType: 'FastFoodRestaurant',
    workflow: {
      vertical: 'burgers',
      moduleLabel: 'Cocina KDS',
      stationLabel: 'Estación de Parrilla',
      mobileTabQueue: 'Cola',
      mobileTabProgress: 'Parrilla 🔥',
      mobileTabReady: 'Listos ✅',
      column1Title: '1. Por Preparar',
      column2Title: '2. En Plancha y Armado',
      column3Title: '3. Listos para Despacho',
      emptyColumn1Text: 'No hay pedidos pendientes en cola',
      emptyColumn2Text: 'La plancha y parrilla están libres',
      emptyColumn3Text: 'No hay pedidos esperando entrega o delivery',
      stage1: {
        enabled: true,
        statusLabel: 'En plancha / parrilla',
        shortLabel: 'Plancha',
        actionLabel: 'A la Plancha',
        emoji: '🍳',
      },
      stage2: {
        enabled: true,
        statusLabel: 'Armado y Empaque',
        shortLabel: 'Armado',
        actionLabel: 'Armado y Empaque 🍔',
        fromStage1ActionLabel: 'Pasar a Armado 🍔',
        emoji: '🍔',
      },
      readyActionLabel: '¡Pedido Listo! Avisar Despacho ✅',
      readyShortLabel: 'Listo ✅',
      deliveryDispatchLabel: 'Enviar a Motorizado / En Ruta 🛵',
      pickupDispatchLabel: 'Entregar en Salón / Mostrador 🎉',
      warningMinutes: 10,
      lateMinutes: 18,
    },
  },
  restaurant: {
    id: 'restaurant',
    name: 'Restaurante / Pollería / Chifa',
    shortName: 'Restaurante',
    emoji: '🍽️',
    description: 'Para restaurantes de carta, pollerías, cevicherías o comida criolla.',
    suggestedAppName: 'Gastro Restaurante ERP',
    suggestedSlogan: 'Excelencia culinaria y servicio coordinado en cada mesa',
    suggestedColor: '#d97706',
    suggestedSeoBusinessType: 'Restaurant',
    workflow: {
      vertical: 'restaurant',
      moduleLabel: 'Cocina KDS',
      stationLabel: 'Estación de Cocina',
      mobileTabQueue: 'Cola',
      mobileTabProgress: 'Cocina 👨‍🍳',
      mobileTabReady: 'Listos ✅',
      column1Title: '1. Comandas Recibidas',
      column2Title: '2. En Cocina y Emplatado',
      column3Title: '3. Listos para Servir',
      emptyColumn1Text: 'No hay comandas pendientes en cola',
      emptyColumn2Text: 'No hay platos en preparación ahora',
      emptyColumn3Text: 'No hay platos esperando mozo o despacho',
      stage1: {
        enabled: true,
        statusLabel: 'En preparación',
        shortLabel: 'Cocina',
        actionLabel: 'Iniciar Preparación',
        emoji: '👨‍🍳',
      },
      stage2: {
        enabled: true,
        statusLabel: 'En Emplatado / Pase',
        shortLabel: 'Emplatado',
        actionLabel: 'Al Pase / Emplatado 🍽️',
        fromStage1ActionLabel: 'Pasar a Emplatado 🍽️',
        emoji: '🍽️',
      },
      readyActionLabel: '¡Pedido Listo! Avisar a Salón ✅',
      readyShortLabel: 'Listo ✅',
      deliveryDispatchLabel: 'Enviar a Motorizado / En Ruta 🛵',
      pickupDispatchLabel: 'Entregar en Mesa / Mostrador 🎉',
      warningMinutes: 15,
      lateMinutes: 25,
    },
  },
  cafe: {
    id: 'cafe',
    name: 'Cafetería / Pastelería / Heladería',
    shortName: 'Cafetería',
    emoji: '☕',
    description: 'Flujo ágil de 1 solo paso en barra para café, jugos, postres y panadería.',
    suggestedAppName: 'Café & Bakery ERP',
    suggestedSlogan: 'Aroma fresco y atención rápida en barra y delivery',
    suggestedColor: '#92400e',
    suggestedSeoBusinessType: 'Restaurant',
    workflow: {
      vertical: 'cafe',
      moduleLabel: 'Barra de Pedidos',
      stationLabel: 'Estación de Barra',
      mobileTabQueue: 'Cola',
      mobileTabProgress: 'En Barra ☕',
      mobileTabReady: 'Listos ✅',
      column1Title: '1. Pedidos en Cola',
      column2Title: '2. Preparando en Barra',
      column3Title: '3. Listos en Barra',
      emptyColumn1Text: 'No hay pedidos pendientes en barra',
      emptyColumn2Text: 'La barra está libre para nuevos pedidos',
      emptyColumn3Text: 'No hay pedidos esperando recojo',
      stage1: {
        enabled: true,
        statusLabel: 'Preparando en Barra',
        shortLabel: 'Barra',
        actionLabel: 'Preparar en Barra',
        emoji: '☕',
      },
      stage2: {
        enabled: false,
        statusLabel: 'Acabado y Empaque',
        shortLabel: 'Empaque',
        actionLabel: 'Empacar 🧁',
        fromStage1ActionLabel: 'Pasar a Empaque 🧁',
        emoji: '🧁',
      },
      readyActionLabel: '¡Listo en Barra! Llamar Cliente ✅',
      readyShortLabel: 'Listo ✅',
      deliveryDispatchLabel: 'Enviar a Repartidor / En Ruta 🛵',
      pickupDispatchLabel: 'Entregar en Barra / Mostrador ☕',
      warningMinutes: 6,
      lateMinutes: 12,
    },
  },
  retail: {
    id: 'retail',
    name: 'Tienda de Ropa / Retail / Calzado',
    shortName: 'Retail & Moda',
    emoji: '🛍️',
    description: 'Flujo logístico con picking de stock, control de talla/color y empaquetado.',
    suggestedAppName: 'Mi Tienda ERP',
    suggestedSlogan: 'Gestión omnicanal de inventario, ventas y despachos',
    suggestedColor: '#2563eb',
    suggestedSeoBusinessType: 'LocalBusiness',
    workflow: {
      vertical: 'retail',
      moduleLabel: 'Monitor de Despacho',
      stationLabel: 'Estación de Almacén',
      mobileTabQueue: 'Nuevos',
      mobileTabProgress: 'Picking 📦',
      mobileTabReady: 'Listos ✅',
      column1Title: '1. Órdenes por Alistar',
      column2Title: '2. Picking y Empaquetado',
      column3Title: '3. Listos para Envío / Recojo',
      emptyColumn1Text: 'No hay órdenes pendientes de alistamiento',
      emptyColumn2Text: 'No hay paquetes en preparación ahora',
      emptyColumn3Text: 'No hay paquetes esperando courier o recojo',
      stage1: {
        enabled: true,
        statusLabel: 'Picking / Buscando Stock',
        shortLabel: 'Picking',
        actionLabel: 'Iniciar Picking',
        emoji: '📋',
      },
      stage2: {
        enabled: true,
        statusLabel: 'Empaquetado y Etiquetado',
        shortLabel: 'Empaque',
        actionLabel: 'Empaquetar 📦',
        fromStage1ActionLabel: 'Pasar a Empaque 📦',
        emoji: '📦',
      },
      readyActionLabel: '¡Paquete Listo! Avisar Despacho ✅',
      readyShortLabel: 'Listo ✅',
      deliveryDispatchLabel: 'Despachar con Courier / Motorizado 🚚',
      pickupDispatchLabel: 'Entregar en Tienda / Mostrador 🛍️',
      warningMinutes: 30,
      lateMinutes: 60,
    },
  },
  pharmacy: {
    id: 'pharmacy',
    name: 'Farmacia / Minimarket / Bodega',
    shortName: 'Minimarket',
    emoji: '🏪',
    description: 'Alistamiento rápido de pedidos, verificación de productos y entrega express.',
    suggestedAppName: 'Market Express ERP',
    suggestedSlogan: 'Surtido inmediato y entregas express sin errores',
    suggestedColor: '#10b981',
    suggestedSeoBusinessType: 'LocalBusiness',
    workflow: {
      vertical: 'pharmacy',
      moduleLabel: 'Centro de Alistado',
      stationLabel: 'Estación de Almacén',
      mobileTabQueue: 'Cola',
      mobileTabProgress: 'Alistando 🛒',
      mobileTabReady: 'Listos ✅',
      column1Title: '1. Pedidos por Alistar',
      column2Title: '2. Alistando y Verificando',
      column3Title: '3. Listos para Entrega',
      emptyColumn1Text: 'No hay pedidos pendientes por alistar',
      emptyColumn2Text: 'No hay pedidos en verificación ahora',
      emptyColumn3Text: 'No hay pedidos esperando entrega o delivery',
      stage1: {
        enabled: true,
        statusLabel: 'Alistando Productos',
        shortLabel: 'Alistando',
        actionLabel: 'Alistar Pedido',
        emoji: '🛒',
      },
      stage2: {
        enabled: true,
        statusLabel: 'Verificación y Sellado',
        shortLabel: 'Verificado',
        actionLabel: 'Verificar y Sellar 📦',
        fromStage1ActionLabel: 'Verificar y Sellar 📦',
        emoji: '📦',
      },
      readyActionLabel: '¡Pedido Listo para Entrega! ✅',
      readyShortLabel: 'Listo ✅',
      deliveryDispatchLabel: 'Enviar con Repartidor / En Ruta 🛵',
      pickupDispatchLabel: 'Entregar en Caja / Mostrador ✅',
      warningMinutes: 15,
      lateMinutes: 30,
    },
  },
  custom: {
    id: 'custom',
    name: 'Personalizado',
    shortName: 'Personalizado',
    emoji: '⚙️',
    description: 'Configura libremente el nombre del módulo, etapas y botones según tu operación.',
    suggestedAppName: 'Mi Negocio ERP',
    suggestedSlogan: 'Operación comercial adaptada a tu flujo de trabajo',
    suggestedColor: '#7c3aed',
    suggestedSeoBusinessType: 'LocalBusiness',
    workflow: {
      vertical: 'custom',
      moduleLabel: 'Monitor Operativo',
      stationLabel: 'Estación Operativa',
      mobileTabQueue: 'Cola',
      mobileTabProgress: 'En Proceso ⚙️',
      mobileTabReady: 'Listos ✅',
      column1Title: '1. Pendientes',
      column2Title: '2. En Proceso',
      column3Title: '3. Listos para Entrega',
      emptyColumn1Text: 'No hay órdenes pendientes en cola',
      emptyColumn2Text: 'No hay órdenes en proceso',
      emptyColumn3Text: 'No hay órdenes listas esperando entrega',
      stage1: {
        enabled: true,
        statusLabel: 'En Proceso',
        shortLabel: 'Proceso',
        actionLabel: 'Iniciar Proceso',
        emoji: '⚙️',
      },
      stage2: {
        enabled: true,
        statusLabel: 'Control y Acabado',
        shortLabel: 'Acabado',
        actionLabel: 'Pasar a Acabado ✨',
        fromStage1ActionLabel: 'Pasar a Acabado ✨',
        emoji: '✨',
      },
      readyActionLabel: '¡Orden Lista! Avisar Entrega ✅',
      readyShortLabel: 'Lista ✅',
      deliveryDispatchLabel: 'Enviar a Despacho / En Ruta 🚚',
      pickupDispatchLabel: 'Marcar como Entregado ✅',
      warningMinutes: 15,
      lateMinutes: 30,
    },
  },
};

export const INSTALLER_VERTICAL_LIST: BusinessVerticalPreset[] = [
  BUSINESS_VERTICAL_PRESETS.pizzeria,
  BUSINESS_VERTICAL_PRESETS.burgers,
  BUSINESS_VERTICAL_PRESETS.restaurant,
  BUSINESS_VERTICAL_PRESETS.cafe,
  BUSINESS_VERTICAL_PRESETS.retail,
  BUSINESS_VERTICAL_PRESETS.pharmacy,
];

export const ALL_VERTICAL_LIST: BusinessVerticalPreset[] = [
  ...INSTALLER_VERTICAL_LIST,
  BUSINESS_VERTICAL_PRESETS.custom,
];

export function getWorkflowPreset(vertical: BusinessVerticalId = 'pizzeria'): OperationsWorkflowConfig {
  const preset = BUSINESS_VERTICAL_PRESETS[vertical] || BUSINESS_VERTICAL_PRESETS.pizzeria;
  return {
    ...preset.workflow,
    stage1: { ...preset.workflow.stage1 },
    stage2: { ...preset.workflow.stage2 },
  };
}

export const ALL_KDS_ORDER_TYPES: KdsOrderTypeFilter[] = ['mesa', 'llevar', 'delivery'];

/**
 * Clasifica un pedido en su modalidad operativa para KDS: mesa, llevar o delivery.
 */
export function resolveOrderServiceType(order: Order): KdsOrderTypeFilter {
  const addr = (order.deliveryAddress || '').toLowerCase().trim();
  if (
    order.channel === 'pos-salon' ||
    order.channel === 'kiosco-salon' ||
    (order.channel === 'online' && Boolean(order.tableNumber || order.tableId)) ||
    addr.startsWith('consumo en mesa')
  ) {
    return 'mesa';
  }
  const isPickupAddress =
    addr === 'recojo en sucursal' ||
    addr.startsWith('para llevar') ||
    addr.startsWith('recojo');
  if (
    order.channel === 'pos-delivery' ||
    (order.channel === 'online' && !order.tableNumber && !order.tableId && !isPickupAddress)
  ) {
    return 'delivery';
  }
  return 'llevar';
}

export function buildDefaultKdsColumns(workflow: OperationsWorkflowConfig): KdsColumnConfig[] {
  return [
    {
      id: 'kds-col-1',
      title: workflow.column1Title || '1. Por Preparar',
      emptyText: workflow.emptyColumn1Text || 'No hay comandas pendientes en cola',
      color: 'zinc',
      statuses: ['recibido'],
      orderTypes: [...ALL_KDS_ORDER_TYPES],
    },
    {
      id: 'kds-col-2',
      title: workflow.column2Title || '2. En Proceso',
      emptyText: workflow.emptyColumn2Text || 'No hay pedidos en preparación ahora',
      color: 'amber',
      statuses: workflow.stage2.enabled ? ['en_cocina', 'en_horno'] : ['en_cocina'],
      orderTypes: [...ALL_KDS_ORDER_TYPES],
    },
    {
      id: 'kds-col-3',
      title: workflow.column3Title || '3. Listos para Despacho',
      emptyText: workflow.emptyColumn3Text || 'No hay pedidos esperando entrega o motorizado',
      color: 'emerald',
      statuses: ['listo'],
      orderTypes: [...ALL_KDS_ORDER_TYPES],
    },
  ];
}

export function resolveKdsColumns(workflow: OperationsWorkflowConfig): KdsColumnConfig[] {
  if (Array.isArray(workflow.kdsColumns) && workflow.kdsColumns.length > 0) {
    return workflow.kdsColumns.map((col, idx) => ({
      ...col,
      id: col.id || `kds-col-${idx + 1}`,
      title: col.title || `Columna ${idx + 1}`,
      color: col.color || 'zinc',
      statuses: Array.isArray(col.statuses) ? col.statuses : [],
      orderTypes: Array.isArray(col.orderTypes) ? col.orderTypes : [...ALL_KDS_ORDER_TYPES],
    }));
  }
  return buildDefaultKdsColumns(workflow);
}

export interface KdsBoardLayoutPreset {
  id: string;
  name: string;
  badge: string;
  description: string;
  build: (workflow: OperationsWorkflowConfig) => KdsColumnConfig[];
}

export const KDS_BOARD_LAYOUT_PRESETS: KdsBoardLayoutPreset[] = [
  {
    id: 'classic-3',
    name: 'Flujo Clásico',
    badge: '3 columnas',
    description: 'Recibidos → Preparación/Horno → Listos (todos los canales).',
    build: (wf) => buildDefaultKdsColumns(wf),
  },
  {
    id: 'stages-4',
    name: 'Por Etapas',
    badge: '4 columnas',
    description: 'Separa Recibidos, Preparación, Horno/Empaque y Listos.',
    build: (wf) => [
      {
        id: 'kds-col-1',
        title: wf.column1Title || '1. Recibidos',
        emptyText: wf.emptyColumn1Text,
        color: 'zinc',
        statuses: ['recibido'],
        orderTypes: [...ALL_KDS_ORDER_TYPES],
      },
      {
        id: 'kds-col-2',
        title: `2. ${wf.stage1.shortLabel || 'Preparación'}`,
        emptyText: 'Sin pedidos en preparación',
        color: 'orange',
        statuses: ['en_cocina'],
        orderTypes: [...ALL_KDS_ORDER_TYPES],
      },
      {
        id: 'kds-col-3',
        title: `3. ${wf.stage2.shortLabel || 'Horno / Empaque'}`,
        emptyText: wf.emptyColumn2Text,
        color: 'amber',
        statuses: ['en_horno'],
        orderTypes: [...ALL_KDS_ORDER_TYPES],
      },
      {
        id: 'kds-col-4',
        title: '4. Listos para Despacho',
        emptyText: wf.emptyColumn3Text,
        color: 'emerald',
        statuses: ['listo'],
        orderTypes: [...ALL_KDS_ORDER_TYPES],
      },
    ],
  },
  {
    id: 'by-service-4',
    name: 'Por Tipo de Pedido',
    badge: '4 columnas',
    description: 'Separa Mesa, Para Llevar, Delivery y una columna de Listos.',
    build: () => [
      {
        id: 'kds-col-mesa',
        title: 'Salón / Mesa',
        emptyText: 'Sin comandas de mesa pendientes',
        color: 'blue',
        statuses: ['recibido', 'en_cocina', 'en_horno'],
        orderTypes: ['mesa'],
      },
      {
        id: 'kds-col-llevar',
        title: 'Para Llevar',
        emptyText: 'Sin pedidos para llevar pendientes',
        color: 'teal',
        statuses: ['recibido', 'en_cocina', 'en_horno'],
        orderTypes: ['llevar'],
      },
      {
        id: 'kds-col-delivery',
        title: 'Delivery',
        emptyText: 'Sin pedidos delivery pendientes',
        color: 'purple',
        statuses: ['recibido', 'en_cocina', 'en_horno'],
        orderTypes: ['delivery'],
      },
      {
        id: 'kds-col-listos',
        title: 'Listos para Entrega',
        emptyText: 'No hay pedidos listos para despacho',
        color: 'emerald',
        statuses: ['listo'],
        orderTypes: [...ALL_KDS_ORDER_TYPES],
      },
    ],
  },
  {
    id: 'compact-2',
    name: 'Ágil / Compacto',
    badge: '2 columnas',
    description: 'Solo En Cocina (todos los activos) y Listos para Entrega.',
    build: () => [
      {
        id: 'kds-col-active',
        title: '1. En Cocina',
        emptyText: 'No hay pedidos activos en cocina',
        color: 'amber',
        statuses: ['recibido', 'en_cocina', 'en_horno'],
        orderTypes: [...ALL_KDS_ORDER_TYPES],
      },
      {
        id: 'kds-col-ready',
        title: '2. Listos para Despacho',
        emptyText: 'No hay pedidos listos esperando entrega',
        color: 'emerald',
        statuses: ['listo'],
        orderTypes: [...ALL_KDS_ORDER_TYPES],
      },
    ],
  },
];

export function resolveOperationsWorkflow(
  customization?: Partial<TenantCustomization> | null
): OperationsWorkflowConfig {
  const vertical: BusinessVerticalId =
    customization?.operationsWorkflow?.vertical ||
    customization?.businessVertical ||
    'pizzeria';
  const base = getWorkflowPreset(vertical);
  const custom = customization?.operationsWorkflow;
  if (!custom) return base;
  return {
    ...base,
    ...custom,
    stage1: {
      ...base.stage1,
      ...(custom.stage1 || {}),
    },
    stage2: {
      ...base.stage2,
      ...(custom.stage2 || {}),
    },
    warningMinutes:
      typeof custom.warningMinutes === 'number' && custom.warningMinutes > 0
        ? custom.warningMinutes
        : base.warningMinutes,
    lateMinutes:
      typeof custom.lateMinutes === 'number' && custom.lateMinutes > 0
        ? custom.lateMinutes
        : base.lateMinutes,
    kdsColumns: Array.isArray(custom.kdsColumns) && custom.kdsColumns.length > 0
      ? custom.kdsColumns.map((col) => ({
          ...col,
          statuses: Array.isArray(col.statuses) ? [...col.statuses] : [],
          orderTypes: Array.isArray(col.orderTypes) ? [...col.orderTypes] : [...ALL_KDS_ORDER_TYPES],
        }))
      : undefined,
  };
}
