import React, { useState, useEffect, useRef, useMemo, useCallback } from 'react';
import { createPortal } from 'react-dom';
import { Order, OrderStatus, PaymentMethod } from '../../types/catalog';
import { ActiveNavigationRoute, DriverAvailabilityStatus } from '../../types/delivery';
import { WhatsAppChatMessage, WhatsAppConversation } from '../../types/whatsapp';
import { useOrderCatalog } from '../../context/OrderCatalogContext';
import { useSettings } from '../../context/SettingsContext';
import { useRBAC } from '../../context/RBACContext';
import { InAppDriverMap, extractExactOrderCoords, formatExactCoords } from './InAppDriverMap';
import { OrderMiniMapPreview } from './OrderMiniMapPreview';
import { DriverOrderDetailSheet } from './DriverOrderDetailSheet';
import { DriverRouteBuilderModal } from './DriverRouteBuilderModal';
import { ProofPhotoCaptureModal } from './ProofPhotoCaptureModal';
import { ImageLightboxModal } from '../common/ImageLightboxModal';
import { OrderItemBreakdown } from '../common/OrderItemBreakdown';
import { getMapboxSettings } from '../../utils/mapboxConfig';
import { soundSynth } from '../../utils/audio';
import {
  startNativeDriverLocation,
  stopNativeDriverLocation,
} from '../../utils/inboxNativeBridge';
import {
  DRIVER_FLEET_EVENT,
  fetchInAppRoute,
  formatDurationCompact,
  haversineDistanceMeters,
  loadDriverFleetSnapshot,
  pushDriverLocationToServer,
  recordDriverLocationPing,
  setDriverAvailabilityStatus,
} from '../../utils/driverTracking';
import {
  fetchWhatsAppServerState,
  loadWhatsAppConfig,
  loadWhatsAppConversations,
  normalizeWhatsAppPhone,
  saveWhatsAppConversations,
  sendAgentWhatsAppReply,
  WHATSAPP_CONVERSATIONS_KEY,
} from '../../utils/whatsappService';
import { syncStorageNow } from '../../utils/diskPersistence';
import { resolveMediaUrl } from '../../utils/serverUrl';
import {
  AlertCircle,
  ArrowLeft,
  Bike,
  Coffee,
  LogOut,
  Navigation,
  Phone,
  MessageCircle,
  Camera,
  CheckCircle2,
  MapPin,
  Clock,
  PackageCheck,
  Banknote,
  Smartphone,
  CreditCard,
  ExternalLink,
  BellRing,
  X,
  Send,
  ShoppingBag,
  ChevronDown,
  ChevronUp,
  Store,
  Check,
  CheckCheck,
  Plus,
  Copy,
  Route,
} from 'lucide-react';

type DriverHomeTab = 'activos' | 'listos' | 'cocina' | 'entregados';

const QUICK_DRIVER_MESSAGES = [
  { short: '🛵 Voy en camino', full: '¡Hola! Ya recogí tu pedido y voy en camino 🛵' },
  { short: '📍 Llego en 3 min', full: 'Estoy llegando en unos 3 minutos 📍' },
  { short: '🔔 Ya estoy afuera', full: 'Ya estoy afuera en la dirección indicada 🔔' },
  { short: '📞 No me contesta', full: 'Hola, intenté llamarte y ya estoy afuera con tu pedido 📞' },
] as const;

function formatOrderCode(orderNumber: string): string {
  const clean = String(orderNumber || '').replace(/^#+/, '');
  return `#${clean}`;
}

function formatElapsedCompact(createdAt: string, nowMs: number): string {
  const mins = Math.max(1, Math.floor((nowMs - new Date(createdAt).getTime()) / 60000));
  if (mins < 60) return `${mins}m`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) {
    const rem = mins % 60;
    return rem > 0 ? `${hours}h ${rem}m` : `${hours}h`;
  }
  const days = Math.floor(hours / 24);
  return `${days}d`;
}

function formatDistanceShort(meters: number): string {
  const rounded = Math.max(0, Math.round(meters));
  if (rounded < 1000) return `${rounded} m`;
  return `${(rounded / 1000).toFixed(1)} km`;
}

interface RoutedOrderItem {
  order: Order;
  exactCoords: [number, number] | null;
  stopNumber: number | null;
  distanceFromPrevMeters: number | null;
  distanceBadge: string | null;
}

/**
 * Ordena los pedidos por cercanía encadenada (vecino más cercano):
 * Parada #1 = más cercana al motorizado (o sucursal).
 * Parada #2 = más cercana a la Parada #1, Parada #3 = más cercana a la Parada #2, etc.
 * Los pedidos sin coordenadas GPS exactas se colocan al final sin inventar pines.
 */
function sortOrdersByProximityRoute(
  list: Order[],
  origin: [number, number],
  hasDriverGps: boolean
): RoutedOrderItem[] {
  const withCoords: Array<{ order: Order; coords: [number, number] }> = [];
  const withoutCoords: Order[] = [];

  for (const order of list) {
    const exact = extractExactOrderCoords(order);
    if (exact) {
      withCoords.push({ order, coords: exact });
    } else {
      withoutCoords.push(order);
    }
  }

  const ordered: RoutedOrderItem[] = [];
  const remaining = [...withCoords];
  let currentPoint: [number, number] = origin;

  while (remaining.length > 0) {
    let bestIdx = 0;
    let bestDist = Infinity;
    for (let i = 0; i < remaining.length; i++) {
      const d = haversineDistanceMeters(
        currentPoint[0],
        currentPoint[1],
        remaining[i].coords[0],
        remaining[i].coords[1]
      );
      if (d < bestDist) {
        bestDist = d;
        bestIdx = i;
      }
    }

    const picked = remaining.splice(bestIdx, 1)[0];
    const stopNumber = ordered.length + 1;
    const distanceBadge =
      stopNumber === 1
        ? `${formatDistanceShort(bestDist)} ${hasDriverGps ? 'desde ti' : 'desde local'}`
        : `+${formatDistanceShort(bestDist)} desde #${stopNumber - 1}`;

    ordered.push({
      order: picked.order,
      exactCoords: picked.coords,
      stopNumber,
      distanceFromPrevMeters: Math.round(bestDist),
      distanceBadge,
    });
    currentPoint = picked.coords;
  }

  for (const order of withoutCoords) {
    ordered.push({
      order,
      exactCoords: null,
      stopNumber: null,
      distanceFromPrevMeters: null,
      distanceBadge: null,
    });
  }

  return ordered;
}

function maskCustomerPhone(raw?: string): string {
  const digits = String(raw || '').replace(/\D/g, '');
  if (digits.length < 4) return 'Teléfono protegido';
  const last3 = digits.slice(-3);
  const first = digits.length >= 9 ? digits.slice(-9, -8) : digits.slice(0, 1);
  return `${first}•• ••• ${last3}`;
}

function getOrderChatWindowStartMs(order: Order): number {
  const anchor = order.dispatchedAt || order.pickupProofAt || order.updatedAt || order.createdAt;
  const parsed = Date.parse(anchor);
  if (!Number.isFinite(parsed)) return Date.now() - 2 * 60 * 1000;
  // Margen de 2 minutos antes de la recogida por si el cliente envió ubicación o indicación justo al salir
  return parsed - 2 * 60 * 1000;
}

function isOrderTakeaway(order: Order): boolean {
  return (
    order.channel === 'pos-takeaway' ||
    order.channel === 'kiosco-takeaway' ||
    (order.channel === 'online' && order.deliveryAddress === 'Recojo en Sucursal')
  );
}

function isOrderDelivery(order: Order): boolean {
  return (
    order.channel === 'pos-delivery' ||
    (order.channel === 'online' && order.deliveryAddress !== 'Recojo en Sucursal')
  );
}

function getStatusProgressIndex(status: OrderStatus): number {
  switch (status) {
    case 'recibido':
      return 0;
    case 'en_cocina':
      return 1;
    case 'en_horno':
      return 2;
    case 'listo':
    case 'en_ruta':
    case 'entregado':
      return 3;
    default:
      return 0;
  }
}

function getStatusLabel(status: OrderStatus): { text: string; pillClass: string } {
  switch (status) {
    case 'recibido':
      return { text: 'Recibido', pillClass: 'bg-zinc-200/80 dark:bg-zinc-800 text-zinc-700 dark:text-zinc-300' };
    case 'en_cocina':
      return { text: 'En Cocina', pillClass: 'bg-amber-500/15 text-amber-700 dark:text-amber-300' };
    case 'en_horno':
      return { text: 'En Horno', pillClass: 'bg-orange-500/15 text-orange-700 dark:text-orange-300' };
    case 'listo':
      return { text: 'Listo para recoger', pillClass: 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300' };
    case 'en_ruta':
      return { text: 'En Ruta', pillClass: 'bg-blue-500/15 text-blue-700 dark:text-blue-300' };
    case 'entregado':
      return { text: 'Entregado', pillClass: 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300' };
    default:
      return { text: status, pillClass: 'bg-zinc-200 dark:bg-zinc-800 text-zinc-600' };
  }
}

export const DriverModeView: React.FC = () => {
  const { orders, updateOrderStatus } = useOrderCatalog();
  const {
    activeTenant,
    branchScope,
    tenants,
    customization,
    isDarkResolved,
    openNoticeModal,
    dispatchToast,
  } = useSettings();
  const { currentUser } = useRBAC();

  const mapDefaults = useMemo(() => getMapboxSettings(), []);
  const defaultBranchCenter: [number, number] = useMemo(
    () => [mapDefaults.defaultLat, mapDefaults.defaultLng],
    [mapDefaults.defaultLat, mapDefaults.defaultLng]
  );

  // Driver live state synced from storage/events
  const [fleetSnapshot, setFleetSnapshot] = useState(() => loadDriverFleetSnapshot());
  const selfDriverState = fleetSnapshot.drivers[currentUser.id];
  const driverStatus: DriverAvailabilityStatus = selfDriverState?.status || 'disponible';

  // Live GPS coordinates
  const [driverPos, setDriverPos] = useState<[number, number] | null>(() =>
    selfDriverState?.lastLocation
      ? [selfDriverState.lastLocation.lat, selfDriverState.lastLocation.lng]
      : defaultBranchCenter
  );
  const [driverHeading, setDriverHeading] = useState<number>(
    selfDriverState?.lastLocation?.heading || 0
  );

  // Live clock for timers (break timer & elapsed minutes)
  const [nowMs, setNowMs] = useState(() => Date.now());
  useEffect(() => {
    const id = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, []);

  // Listen to fleet updates
  useEffect(() => {
    const onFleet = () => setFleetSnapshot(loadDriverFleetSnapshot());
    window.addEventListener(DRIVER_FLEET_EVENT, onFleet);
    return () => window.removeEventListener(DRIVER_FLEET_EVENT, onFleet);
  }, []);

  // All delivery orders for branch scope (recibido, en_cocina, en_horno, listo, en_ruta, entregado)
  const dispatchOrders = useMemo(
    () =>
      orders.filter((o) => {
        if (o.status === 'cancelado') return false;
        if (!isOrderDelivery(o)) return false;
        if (branchScope === 'consolidated') return true;
        return o.tenantId === activeTenant.id;
      }),
    [orders, branchScope, activeTenant.id]
  );

  // All active orders explicitly picked up by this driver (soporta 2, 3 o más pedidos simultáneos)
  const [selectedActiveOrderId, setSelectedActiveOrderId] = useState<string | null>(null);
  const [showPickupBoard, setShowPickupBoard] = useState<boolean>(false);
  const [routeBuilderOpen, setRouteBuilderOpen] = useState<boolean>(false);
  // Cards colapsables M3 en la vista de ruta activa + expansión cuando hay más de 5 pedidos
  const [routeCardOpen, setRouteCardOpen] = useState<boolean>(false);
  const [itemsCardOpen, setItemsCardOpen] = useState<boolean>(false);
  const [quickMsgCardOpen, setQuickMsgCardOpen] = useState<boolean>(false);
  const [showAllActiveStops, setShowAllActiveStops] = useState<boolean>(false);

  const myActiveOrdersRouted = useMemo(() => {
    const active = dispatchOrders.filter(
      (o) => o.status === 'en_ruta' && o.assignedDriverId === currentUser.id
    );
    const refOrigin = driverPos || defaultBranchCenter;
    return sortOrdersByProximityRoute(active, refOrigin, Boolean(driverPos));
  }, [dispatchOrders, currentUser.id, driverPos, defaultBranchCenter]);

  const myActiveOrders = useMemo(
    () => myActiveOrdersRouted.map((item) => item.order),
    [myActiveOrdersRouted]
  );

  const myActiveOrder = useMemo(() => {
    if (myActiveOrders.length === 0) return null;
    if (selectedActiveOrderId) {
      const exact = myActiveOrders.find((o) => o.id === selectedActiveOrderId);
      if (exact) return exact;
    }
    return myActiveOrders[0];
  }, [myActiveOrders, selectedActiveOrderId]);

  const otherActiveOrders = useMemo(
    () => (myActiveOrder ? myActiveOrders.filter((o) => o.id !== myActiveOrder.id) : []),
    [myActiveOrders, myActiveOrder]
  );

  // Volver automáticamente al modo normal si ya no quedan pedidos activos
  useEffect(() => {
    if (myActiveOrders.length === 0 && showPickupBoard) {
      setShowPickupBoard(false);
    }
  }, [myActiveOrders.length, showPickupBoard]);

  // Avisar al shell (MainLayout) para ocultar la cabecera superior en la vista de mapa en ruta (pantalla completa M3)
  const isRouteFullscreen = Boolean(myActiveOrder && !showPickupBoard);
  useEffect(() => {
    if (typeof window === 'undefined') return;
    window.dispatchEvent(
      new CustomEvent('kh:driver-route-fullscreen', { detail: { fullscreen: isRouteFullscreen } })
    );
    return () => {
      window.dispatchEvent(
        new CustomEvent('kh:driver-route-fullscreen', { detail: { fullscreen: false } })
      );
    };
  }, [isRouteFullscreen]);

  const readyOrders = useMemo(
    () =>
      dispatchOrders.filter(
        (o) => o.status === 'listo' || (o.status === 'en_ruta' && !o.assignedDriverId)
      ),
    [dispatchOrders]
  );

  const kitchenOrders = useMemo(
    () =>
      dispatchOrders.filter(
        (o) => o.status === 'recibido' || o.status === 'en_cocina' || o.status === 'en_horno'
      ),
    [dispatchOrders]
  );

  const assignedInRouteOrders = useMemo(
    () =>
      dispatchOrders.filter((o) => o.status === 'en_ruta' && Boolean(o.assignedDriverId)),
    [dispatchOrders]
  );

  const activeAllOrders = useMemo(
    () => [...readyOrders, ...kitchenOrders, ...assignedInRouteOrders],
    [readyOrders, kitchenOrders, assignedInRouteOrders]
  );

  const myDeliveredToday = useMemo(
    () =>
      dispatchOrders
        .filter(
          (o) =>
            o.status === 'entregado' &&
            (!o.assignedDriverId || o.assignedDriverId === currentUser.id)
        )
        .slice(0, 15),
    [dispatchOrders, currentUser.id]
  );

  const [homeTab, setHomeTab] = useState<DriverHomeTab>('activos');
  const [orderSearchQuery, setOrderSearchQuery] = useState<string>(() => {
    if (typeof window === 'undefined') return '';
    return String((window as unknown as Record<string, unknown>).__khDriverSearchQuery || '');
  });
  const [activeRoute, setActiveRoute] = useState<ActiveNavigationRoute | null>(null);
  const [inspectedOrderId, setInspectedOrderId] = useState<string | null>(null);

  // Sincronización del buscador de pedidos ubicado en la cabecera superior (MainLayout)
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const onSearch = (ev: Event) => {
      const detail = (ev as CustomEvent<{ query?: string }>).detail;
      setOrderSearchQuery(String(detail?.query ?? ''));
    };
    window.addEventListener('kh:driver-search', onSearch);
    return () => window.removeEventListener('kh:driver-search', onSearch);
  }, []);

  // Sincronización inmediata al entrar
  useEffect(() => {
    void syncStorageNow(false);
  }, []);

  // In-app WhatsApp chat state for active order (conectado en vivo a Bandeja Omnicanal)
  const [chatExpanded, setChatExpanded] = useState(false);
  const [chatDraft, setChatDraft] = useState('');
  const [isSendingChat, setIsSendingChat] = useState(false);
  const [inboxConversations, setInboxConversations] = useState<WhatsAppConversation[]>(() =>
    loadWhatsAppConversations()
  );
  const chatScrollRef = useRef<HTMLDivElement>(null);
  const lastCustomerMsgIdRef = useRef<string | null>(null);

  const mergeServerConversations = useCallback(
    (incomingList: WhatsAppConversation[]) => {
      if (!Array.isArray(incomingList) || incomingList.length === 0) return;
      setInboxConversations((prev) => {
        const next = [...prev];
        let changed = false;
        for (const srv of incomingList) {
          if (!srv || !srv.id) continue;
          const srvChannel = srv.channel || 'whatsapp';
          const srvTail = normalizeWhatsAppPhone(srv.customerPhone).slice(-9);
          const idx = next.findIndex(
            (c) =>
              c.id === srv.id ||
              (c.channel === srvChannel &&
                srvTail &&
                normalizeWhatsAppPhone(c.customerPhone).slice(-9) === srvTail)
          );
          if (idx === -1) {
            next.unshift({
              ...srv,
              channel: srvChannel,
              branchId: srv.branchId || activeTenant.id,
              tags: Array.isArray(srv.tags) ? srv.tags : [],
              cart: Array.isArray(srv.cart) ? srv.cart : [],
              messages: Array.isArray(srv.messages) ? srv.messages : [],
            });
            changed = true;
            continue;
          }
          const existing = next[idx];
          const srvMessages = srv.messages || [];
          const srvMsgMap = new Map(srvMessages.map((m) => [m.id, m]));
          let mutated = false;
          const updatedMsgs = existing.messages.map((m) => {
            const remote = srvMsgMap.get(m.id);
            if (!remote) return m;
            if (m.text !== remote.text || (remote.status && m.status !== remote.status)) {
              mutated = true;
              return { ...m, ...remote };
            }
            return m;
          });
          const existingIds = new Set(updatedMsgs.map((m) => m.id));
          const remainingSrvMsgs: WhatsAppChatMessage[] = [];
          for (const remote of srvMessages) {
            if (existingIds.has(remote.id)) continue;
            // Reconciliar mensaje optimista local (drv_…) si el SSE llegó antes que la respuesta HTTP
            const remoteTs = Date.parse(remote.timestamp);
            const optIdx = updatedMsgs.findIndex(
              (m) =>
                m.id.startsWith('drv_') &&
                m.sender === remote.sender &&
                m.text.trim() === String(remote.text || '').trim() &&
                Number.isFinite(remoteTs) &&
                Math.abs(Date.parse(m.timestamp) - remoteTs) <= 30000
            );
            if (optIdx >= 0) {
              updatedMsgs[optIdx] = { ...updatedMsgs[optIdx], ...remote };
              existingIds.add(remote.id);
              mutated = true;
              continue;
            }
            remainingSrvMsgs.push(remote);
          }
          if (remainingSrvMsgs.length === 0 && !mutated) continue;
          const dedupMap = new Map<string, WhatsAppChatMessage>();
          for (const m of [...updatedMsgs, ...remainingSrvMsgs]) {
            dedupMap.set(m.id, m);
          }
          const mergedMsgs = Array.from(dedupMap.values()).sort(
            (a, b) => Date.parse(a.timestamp) - Date.parse(b.timestamp)
          );
          const newCustomerCount = remainingSrvMsgs.filter((m) => m.sender === 'customer').length;
          next[idx] = {
            ...existing,
            customerName: srv.customerName || existing.customerName,
            lastMessageAt: srv.lastMessageAt || existing.lastMessageAt,
            unreadCount: (existing.unreadCount || 0) + newCustomerCount,
            messages: mergedMsgs,
          };
          changed = true;
        }
        if (changed) {
          saveWhatsAppConversations(next);
          return next;
        }
        return prev;
      });
    },
    [activeTenant.id]
  );

  // Sincronizar conversaciones en tiempo real: storage + SSE (kh-sse-whatsapp-message / status) + polling servidor
  useEffect(() => {
    const syncLocalConvs = (ev?: StorageEvent) => {
      if (ev && ev.key && ev.key !== WHATSAPP_CONVERSATIONS_KEY) return;
      setInboxConversations(loadWhatsAppConversations());
    };
    const onSseMessage = (ev: Event) => {
      const srv = (ev as CustomEvent<WhatsAppConversation>).detail;
      if (srv?.id) mergeServerConversations([srv]);
    };
    const onSseStatus = (ev: Event) => {
      const detail = (ev as CustomEvent<{
        conversationId?: string;
        messageId?: string;
        status?: 'sent' | 'delivered' | 'read' | 'failed';
      }>).detail;
      if (!detail?.messageId || !detail?.status) return;
      setInboxConversations((prev) => {
        let changed = false;
        const next = prev.map((c) => {
          if (detail.conversationId && c.id !== detail.conversationId) return c;
          if (!c.messages.some((m) => m.id === detail.messageId)) return c;
          changed = true;
          return {
            ...c,
            messages: c.messages.map((m) =>
              m.id === detail.messageId ? { ...m, status: detail.status } : m
            ),
          };
        });
        if (changed) {
          saveWhatsAppConversations(next);
          return next;
        }
        return prev;
      });
    };

    window.addEventListener('storage', syncLocalConvs);
    window.addEventListener('kh-sse-whatsapp-message', onSseMessage);
    window.addEventListener('kh-sse-whatsapp-status', onSseStatus);
    syncLocalConvs();

    return () => {
      window.removeEventListener('storage', syncLocalConvs);
      window.removeEventListener('kh-sse-whatsapp-message', onSseMessage);
      window.removeEventListener('kh-sse-whatsapp-status', onSseStatus);
    };
  }, [myActiveOrder?.id, mergeServerConversations]);

  // Consultar al servidor WhatsApp en vivo mientras el motorizado lleva un pedido activo
  useEffect(() => {
    if (!myActiveOrder?.customerPhone) return;
    let cancelled = false;
    const pullFromWhatsAppServer = async () => {
      const cfg = loadWhatsAppConfig();
      const state = await fetchWhatsAppServerState(cfg.realtimeServerUrl);
      if (!cancelled && state.ok && state.conversations.length > 0) {
        mergeServerConversations(state.conversations);
      }
    };
    void pullFromWhatsAppServer();
    const pollId = window.setInterval(() => {
      if (document.visibilityState === 'visible') {
        void pullFromWhatsAppServer();
      }
    }, 4000);
    return () => {
      cancelled = true;
      window.clearInterval(pollId);
    };
  }, [myActiveOrder?.id, myActiveOrder?.customerPhone, mergeServerConversations]);

  const getConversationForOrder = useCallback(
    (order: Order | null): WhatsAppConversation | null => {
      if (!order?.customerPhone) return null;
      const cleanPhone = normalizeWhatsAppPhone(order.customerPhone);
      if (!cleanPhone) return null;
      const tail = cleanPhone.slice(-9);
      return (
        inboxConversations.find(
          (c) =>
            c.channel === 'whatsapp' &&
            normalizeWhatsAppPhone(c.customerPhone).slice(-9) === tail
        ) ||
        inboxConversations.find(
          (c) => normalizeWhatsAppPhone(c.customerPhone).slice(-9) === tail
        ) ||
        null
      );
    },
    [inboxConversations]
  );

  const activeOrderConversation = useMemo(
    () => getConversationForOrder(myActiveOrder),
    [getConversationForOrder, myActiveOrder]
  );

  // Privacidad: el motorizado SOLO ve mensajes de la ventana activa de esta entrega (desde la recogida)
  // y únicamente respuestas del cliente + mensajes del propio motorizado (nunca historial previo ni bot).
  const getScopedMessagesForOrder = useCallback(
    (order: Order | null, conv: WhatsAppConversation | null): WhatsAppChatMessage[] => {
      if (!order || !conv) return [];
      if (order.status !== 'en_ruta' || order.assignedDriverId !== currentUser.id) return [];
      const windowStartMs = getOrderChatWindowStartMs(order);
      return (conv.messages || []).filter((m) => {
        const msgTs = Date.parse(m.timestamp);
        if (Number.isFinite(msgTs) && msgTs < windowStartMs) return false;
        if (m.sender === 'customer') return true;
        if (
          m.sender === 'agent' &&
          (m.id.startsWith('drv_') || String(m.senderName || '').includes('(Motorizado)'))
        ) {
          return true;
        }
        return false;
      });
    },
    [currentUser.id]
  );

  const [driverSeenMsgCountByOrder, setDriverSeenMsgCountByOrder] = useState<Record<string, number>>({});

  const getScopedUnreadForOrder = useCallback(
    (order: Order | null, conv: WhatsAppConversation | null): number => {
      if (!order || !conv) return 0;
      const scoped = getScopedMessagesForOrder(order, conv);
      const customerCount = scoped.filter((m) => m.sender === 'customer').length;
      const seenCount = driverSeenMsgCountByOrder[order.id] ?? 0;
      return Math.max(0, customerCount - seenCount);
    },
    [getScopedMessagesForOrder, driverSeenMsgCountByOrder]
  );

  const activeScopedMessages = useMemo(
    () => getScopedMessagesForOrder(myActiveOrder, activeOrderConversation),
    [getScopedMessagesForOrder, myActiveOrder, activeOrderConversation]
  );

  // Notificar al motorizado en vivo cuando el cliente responde durante la entrega activa
  useEffect(() => {
    if (!myActiveOrder) {
      lastCustomerMsgIdRef.current = null;
      return;
    }
    const customerMsgs = activeScopedMessages.filter((m) => m.sender === 'customer');
    const latestCustomerMsg = customerMsgs[customerMsgs.length - 1];
    if (!latestCustomerMsg) return;

    if (lastCustomerMsgIdRef.current === null) {
      lastCustomerMsgIdRef.current = latestCustomerMsg.id;
      return;
    }
    if (lastCustomerMsgIdRef.current !== latestCustomerMsg.id) {
      lastCustomerMsgIdRef.current = latestCustomerMsg.id;
      soundSynth.play('chime');
      try {
        if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
          navigator.vibrate([100, 60, 100]);
        }
      } catch {
        // ignore
      }
      if (!chatExpanded) {
        dispatchToast(
          `Mensaje de ${myActiveOrder.customerName}`,
          latestCustomerMsg.text || 'El cliente envió un archivo o ubicación',
          'info'
        );
      }
    }
  }, [activeScopedMessages, myActiveOrder, chatExpanded, dispatchToast]);

  // Marcar mensajes de esta entrega como leídos y auto-scroll al abrir o recibir nuevos mensajes
  useEffect(() => {
    if (!chatExpanded || !myActiveOrder) return;
    const customerCount = activeScopedMessages.filter((m) => m.sender === 'customer').length;
    setDriverSeenMsgCountByOrder((prev) =>
      prev[myActiveOrder.id] === customerCount ? prev : { ...prev, [myActiveOrder.id]: customerCount }
    );
    if (activeOrderConversation && (activeOrderConversation.unreadCount || 0) > 0) {
      setInboxConversations((prev) => {
        const next = prev.map((c) =>
          c.id === activeOrderConversation.id ? { ...c, unreadCount: 0 } : c
        );
        saveWhatsAppConversations(next);
        return next;
      });
    }
    const id = window.setTimeout(() => {
      if (chatScrollRef.current) {
        chatScrollRef.current.scrollTop = chatScrollRef.current.scrollHeight;
      }
    }, 50);
    return () => window.clearTimeout(id);
  }, [chatExpanded, myActiveOrder?.id, activeOrderConversation?.id, activeScopedMessages.length]);

  // Incoming offer alert when a new order transitions to 'listo' while Disponible
  const [incomingOfferOrder, setIncomingOfferOrder] = useState<Order | null>(null);
  const seenReadyIdsRef = useRef<Set<string> | null>(null);

  useEffect(() => {
    const currentReadyIds = new Set(readyOrders.map((o) => o.id));
    if (seenReadyIdsRef.current === null) {
      seenReadyIdsRef.current = currentReadyIds;
      return;
    }
    const newlyReady = readyOrders.find((o) => !seenReadyIdsRef.current!.has(o.id));
    seenReadyIdsRef.current = currentReadyIds;

    if (newlyReady && driverStatus === 'disponible' && !myActiveOrder) {
      setIncomingOfferOrder(newlyReady);
      try {
        if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
          navigator.vibrate([140, 70, 140]);
        }
      } catch {
        // ignore
      }
      soundSynth.play('chime');
    }
  }, [readyOrders, driverStatus, myActiveOrder]);

  useEffect(() => {
    if (incomingOfferOrder && !readyOrders.some((o) => o.id === incomingOfferOrder.id)) {
      setIncomingOfferOrder(null);
    }
  }, [incomingOfferOrder, readyOrders]);

  // Photo proof & Lightbox
  const [photoModalState, setPhotoModalState] = useState<{
    isOpen: boolean;
    order: Order | null;
    stage: 'pickup' | 'delivery';
    title: string;
  }>({ isOpen: false, order: null, stage: 'pickup', title: '' });

  const [lightboxState, setLightboxState] = useState<{
    isOpen: boolean;
    imageUrl: string | null;
    title: string;
    subtitle?: string;
  }>({ isOpen: false, imageUrl: null, title: '' });

  // ============================================================================
  // GESTOS NATIVOS PARA RETROCEDER EN LA APP (Edge Swipe-Right M3 + Botón Atrás)
  // ============================================================================
  const canGoBackInApp = Boolean(
    routeBuilderOpen ||
      lightboxState.isOpen ||
      photoModalState.isOpen ||
      inspectedOrderId ||
      chatExpanded ||
      (myActiveOrder && !showPickupBoard) ||
      homeTab !== 'activos' ||
      (showPickupBoard && myActiveOrders.length > 0)
  );

  const handleInAppBack = useCallback((): boolean => {
    if (routeBuilderOpen) {
      setRouteBuilderOpen(false);
      return true;
    }
    if (lightboxState.isOpen) {
      setLightboxState((s) => ({ ...s, isOpen: false }));
      return true;
    }
    if (photoModalState.isOpen) {
      setPhotoModalState((s) => ({ ...s, isOpen: false }));
      return true;
    }
    if (inspectedOrderId) {
      setInspectedOrderId(null);
      return true;
    }
    if (chatExpanded) {
      setChatExpanded(false);
      return true;
    }
    if (myActiveOrder && !showPickupBoard) {
      setShowPickupBoard(true);
      return true;
    }
    if (homeTab !== 'activos') {
      setHomeTab('activos');
      return true;
    }
    if (showPickupBoard && myActiveOrders.length > 0) {
      setShowPickupBoard(false);
      return true;
    }
    return false;
  }, [
    routeBuilderOpen,
    lightboxState.isOpen,
    photoModalState.isOpen,
    inspectedOrderId,
    chatExpanded,
    myActiveOrder,
    showPickupBoard,
    homeTab,
    myActiveOrders.length,
  ]);

  // Sincronización con botón/gesto Atrás del sistema (Android / navegador)
  const historySentinelRef = useRef(false);
  useEffect(() => {
    if (canGoBackInApp && !historySentinelRef.current) {
      try {
        window.history.pushState({ khDriverBack: true }, '');
        historySentinelRef.current = true;
      } catch {
        // Ignorar si el navegador restringe pushState
      }
    }
  }, [canGoBackInApp]);

  useEffect(() => {
    const onPopState = () => {
      historySentinelRef.current = false;
      const handled = handleInAppBack();
      if (handled) {
        try {
          window.history.pushState({ khDriverBack: true }, '');
          historySentinelRef.current = true;
        } catch {
          // noop
        }
      }
    };
    window.addEventListener('popstate', onPopState);
    const onAndroidBack = (ev: Event) => {
      if (handleInAppBack()) {
        ev.preventDefault();
      }
    };
    window.addEventListener('kh-android-back', onAndroidBack);
    return () => {
      window.removeEventListener('popstate', onPopState);
      window.removeEventListener('kh-android-back', onAndroidBack);
    };
  }, [handleInAppBack]);

  // Gesto táctil Predictive Back desde el borde izquierdo (1:1 sin re-renders por frame)
  const edgePillRef = useRef<HTMLDivElement>(null);
  const edgeStartRef = useRef<{ x: number; y: number; time: number; active: boolean; ready: boolean; dx: number }>({
    x: 0,
    y: 0,
    time: 0,
    active: false,
    ready: false,
    dx: 0,
  });

  const handleEdgeTouchStart = useCallback(
    (e: React.TouchEvent) => {
      if (!canGoBackInApp || e.touches.length !== 1) return;
      const t = e.touches[0];
      // Solo activar si el dedo inicia en el borde izquierdo (<= 34px)
      if (t.clientX <= 34) {
        edgeStartRef.current = {
          x: t.clientX,
          y: t.clientY,
          time: performance.now(),
          active: true,
          ready: false,
          dx: 0,
        };
      }
    },
    [canGoBackInApp]
  );

  const handleEdgeTouchMove = useCallback((e: React.TouchEvent) => {
    const st = edgeStartRef.current;
    if (!st.active || e.touches.length !== 1) return;
    const t = e.touches[0];
    const dx = t.clientX - st.x;
    const dy = t.clientY - st.y;

    // Cancelar si el usuario está haciendo scroll vertical
    if (st.dx === 0 && Math.abs(dy) > Math.abs(dx) * 1.1 && Math.abs(dy) > 10) {
      st.active = false;
      return;
    }
    if (dx <= 6) return;

    const clamped = Math.min(132, dx);
    st.dx = clamped;
    const progress = Math.min(1, clamped / 76);
    const crossed = clamped >= 76;

    if (crossed && !st.ready) {
      st.ready = true;
      if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
        navigator.vibrate(10);
      }
    } else if (!crossed && st.ready) {
      st.ready = false;
    }

    const pill = edgePillRef.current;
    if (pill) {
      const tx = -48 + progress * 64;
      const scale = 0.8 + progress * 0.25;
      pill.style.transition = 'none';
      pill.style.opacity = String(Math.min(1, progress * 1.15));
      pill.style.transform = `translate3d(${tx.toFixed(1)}px, -50%, 0) scale(${scale.toFixed(3)})`;
      pill.dataset.ready = crossed ? 'true' : 'false';
    }
  }, []);

  const handleEdgeTouchEnd = useCallback(() => {
    const st = edgeStartRef.current;
    if (!st.active) return;
    st.active = false;

    const dx = st.dx;
    const elapsed = Math.max(1, performance.now() - st.time);
    const velocity = dx / elapsed;
    const shouldTrigger = dx >= 76 || (dx >= 34 && velocity >= 0.45);

    const pill = edgePillRef.current;
    if (pill) {
      pill.style.transition = 'transform 220ms cubic-bezier(0.32, 0.72, 0, 1), opacity 180ms ease-out';
      pill.style.opacity = '0';
      pill.style.transform = 'translate3d(-52px, -50%, 0) scale(0.8)';
      pill.dataset.ready = 'false';
    }

    st.dx = 0;
    st.ready = false;

    if (shouldTrigger) {
      handleInAppBack();
    }
  }, [handleInAppBack]);

  const renderEdgeBackPill = () => (
    <div
      ref={edgePillRef}
      aria-hidden="true"
      data-ready="false"
      style={{
        opacity: 0,
        transform: 'translate3d(-52px, -50%, 0) scale(0.8)',
      }}
      className="pointer-events-none fixed left-0 top-1/2 z-[140] w-11 h-11 rounded-full bg-white dark:bg-[#1E222B] text-zinc-900 dark:text-white data-[ready=true]:bg-[#1A73E8] data-[ready=true]:text-white border border-black/10 dark:border-white/15 shadow-xl flex items-center justify-center will-change-transform"
    >
      <ArrowLeft className="w-5 h-5" />
    </div>
  );

  // Sync driver status with active order automatically
  useEffect(() => {
    if (myActiveOrder && driverStatus !== 'en_ruta') {
      setDriverAvailabilityStatus({
        driverId: currentUser.id,
        driverName: currentUser.name,
        tenantId: activeTenant.id,
        avatarUrl: currentUser.avatarUrl,
        phone: currentUser.phone,
        status: 'en_ruta',
        activeOrderId: myActiveOrder.id,
      });
    } else if (!myActiveOrder && driverStatus === 'en_ruta') {
      setDriverAvailabilityStatus({
        driverId: currentUser.id,
        driverName: currentUser.name,
        tenantId: activeTenant.id,
        avatarUrl: currentUser.avatarUrl,
        phone: currentUser.phone,
        status: 'disponible',
      });
    }
  }, [
    myActiveOrder,
    driverStatus,
    currentUser.id,
    currentUser.name,
    currentUser.avatarUrl,
    currentUser.phone,
    activeTenant.id,
  ]);

  const driverMetaRef = useRef({
    driverStatus,
    driverId: currentUser.id,
    driverName: currentUser.name,
    tenantId: activeTenant.id,
    activeOrderId: myActiveOrder?.id,
    driverHeading,
  });
  driverMetaRef.current = {
    driverStatus,
    driverId: currentUser.id,
    driverName: currentUser.name,
    tenantId: activeTenant.id,
    activeOrderId: myActiveOrder?.id,
    driverHeading,
  };
  const nativeDriverStartedRef = useRef(false);

  // Native Android background GPS Foreground Service sync (solo pide permiso una vez; actualizaciones posteriores son silenciosas)
  useEffect(() => {
    if (driverStatus === 'offline') {
      nativeDriverStartedRef.current = false;
      void stopNativeDriverLocation();
      return;
    }
    const isUpdate = nativeDriverStartedRef.current;
    nativeDriverStartedRef.current = true;
    void startNativeDriverLocation({
      driverId: currentUser.id,
      driverName: currentUser.name,
      tenantId: activeTenant.id,
      status: driverStatus,
      activeOrderId: myActiveOrder?.id,
      silentUpdate: isUpdate,
    });
  }, [driverStatus, currentUser.id, currentUser.name, activeTenant.id, myActiveOrder?.id]);

  // Real-time GPS watchPosition when online (no reiniciar en cada cambio de pedido/estado para evitar re-pedir permiso en el WebView)
  const isDriverOnline = driverStatus !== 'offline';
  useEffect(() => {
    if (!isDriverOnline || typeof navigator === 'undefined' || !navigator.geolocation) {
      return;
    }

    const handleCoords = (pos: GeolocationPosition) => {
      const meta = driverMetaRef.current;
      const lat = pos.coords.latitude;
      const lng = pos.coords.longitude;
      const heading =
        typeof pos.coords.heading === 'number' && !Number.isNaN(pos.coords.heading)
          ? pos.coords.heading
          : meta.driverHeading;
      const speedKmh =
        typeof pos.coords.speed === 'number' && !Number.isNaN(pos.coords.speed)
          ? Math.round(pos.coords.speed * 3.6)
          : undefined;

      setDriverPos([lat, lng]);
      setDriverHeading(heading);

      const ping = {
        driverId: meta.driverId,
        driverName: meta.driverName,
        tenantId: meta.tenantId,
        lat,
        lng,
        heading,
        speedKmh,
        accuracyM: Math.round(pos.coords.accuracy || 0),
        status: meta.driverStatus,
        activeOrderId: meta.activeOrderId,
        timestamp: new Date().toISOString(),
      };
      recordDriverLocationPing(ping);
      void pushDriverLocationToServer(ping);
    };

    const watchId = navigator.geolocation.watchPosition(handleCoords, () => {}, {
      enableHighAccuracy: true,
      maximumAge: 5000,
      timeout: 10000,
    });

    return () => navigator.geolocation.clearWatch(watchId);
  }, [isDriverOnline]);

  // Compute in-app route whenever active order changes (solo con coordenadas GPS exactas para evitar desvíos)
  const myActiveOrderExactCoords = useMemo(
    () => extractExactOrderCoords(myActiveOrder),
    [myActiveOrder]
  );

  useEffect(() => {
    if (!myActiveOrder || !myActiveOrderExactCoords) {
      setActiveRoute(null);
      return;
    }
    const origin = driverPos || defaultBranchCenter;
    const dest = myActiveOrderExactCoords;
    let cancelled = false;
    fetchInAppRoute({
      orderId: myActiveOrder.id,
      originLat: origin[0],
      originLng: origin[1],
      destLat: dest[0],
      destLng: dest[1],
    }).then((route) => {
      if (!cancelled) setActiveRoute(route);
    });
    return () => {
      cancelled = true;
    };
  }, [myActiveOrder?.id, myActiveOrderExactCoords, defaultBranchCenter]);

  const distanceToDestMeters = useMemo(() => {
    if (!myActiveOrderExactCoords || !driverPos) return null;
    return Math.round(
      haversineDistanceMeters(
        driverPos[0],
        driverPos[1],
        myActiveOrderExactCoords[0],
        myActiveOrderExactCoords[1]
      )
    );
  }, [myActiveOrderExactCoords, driverPos]);

  const isNearDestination = distanceToDestMeters !== null && distanceToDestMeters <= 70;
  const etaMinutes = activeRoute ? Math.max(1, Math.round(activeRoute.durationSeconds / 60)) : null;

  const handleToggleStatus = (nextStatus: DriverAvailabilityStatus) => {
    if (myActiveOrder && nextStatus !== 'en_ruta') {
      openNoticeModal({
        title: 'Pedido en curso',
        message: `Tienes el pedido ${formatOrderCode(myActiveOrder.orderNumber)} en ruta. Entrega el pedido antes de cambiar tu estado.`,
        tone: 'warning',
        confirmLabel: 'Entendido',
        hideCancel: true,
      });
      return;
    }
    setDriverAvailabilityStatus({
      driverId: currentUser.id,
      driverName: currentUser.name,
      tenantId: activeTenant.id,
      avatarUrl: currentUser.avatarUrl,
      phone: currentUser.phone,
      status: nextStatus,
    });
    const labels: Record<DriverAvailabilityStatus, string> = {
      disponible: 'En línea y disponible para pedidos',
      descanso: 'Descanso iniciado · cronómetro activo',
      offline: 'Salida registrada · GPS en segundo plano pausado',
      en_ruta: 'En ruta',
    };
    dispatchToast(
      'Estado actualizado',
      labels[nextStatus],
      nextStatus === 'descanso' ? 'warning' : nextStatus === 'offline' ? 'info' : 'success'
    );
  };

  const handleTakeOrder = (order: Order) => {
    const isTakenByOther =
      order.status === 'en_ruta' &&
      Boolean(order.assignedDriverId) &&
      order.assignedDriverId !== currentUser.id;
    if (isTakenByOther) {
      dispatchToast(
        'Pedido en ruta',
        `El pedido ${formatOrderCode(order.orderNumber)} ya fue tomado por ${order.assignedDriverName || 'otro motorizado'}.`,
        'warning'
      );
      return;
    }

    const canAccept =
      order.status === 'recibido' ||
      order.status === 'en_cocina' ||
      order.status === 'en_horno' ||
      order.status === 'listo' ||
      (order.status === 'en_ruta' && !order.assignedDriverId);
    if (!canAccept) {
      return;
    }

    const startPickup = () => {
      const stageLabel =
        order.status === 'listo' || order.status === 'en_ruta' ? 'Recoger Pedido' : 'Aceptar Pedido';
      setPhotoModalState({
        isOpen: true,
        order,
        stage: 'pickup',
        title: `${stageLabel} · ${formatOrderCode(order.orderNumber)}`,
      });
    };

    if (driverStatus === 'descanso' || driverStatus === 'offline') {
      openNoticeModal({
        title: 'Activa tu turno',
        message: 'Estás en modo descanso o salida. ¿Deseas ponerte Disponible y aceptar este pedido ahora?',
        tone: 'info',
        confirmLabel: 'Sí, Aceptar Pedido',
        cancelLabel: 'Cancelar',
        onConfirm: () => {
          setDriverAvailabilityStatus({
            driverId: currentUser.id,
            driverName: currentUser.name,
            tenantId: activeTenant.id,
            status: 'en_ruta',
            activeOrderId: order.id,
          });
          startPickup();
        },
      });
      return;
    }
    startPickup();
  };

  const handleCopyCoords = useCallback(
    (coordsText: string) => {
      try {
        if (navigator.clipboard?.writeText) {
          void navigator.clipboard.writeText(coordsText);
        }
        dispatchToast('Coordenadas copiadas', coordsText, 'success');
      } catch {
        dispatchToast('Coordenadas GPS', coordsText, 'info');
      }
    },
    [dispatchToast]
  );

  const handleOpenExternalNav = (provider: 'waze' | 'google', order: Order) => {
    const exact = extractExactOrderCoords(order);
    if (exact) {
      const url =
        provider === 'waze'
          ? `https://waze.com/ul?ll=${exact[0]},${exact[1]}&navigate=yes`
          : `https://www.google.com/maps/dir/?api=1&destination=${exact[0]},${exact[1]}&travelmode=driving`;
      window.open(url, '_blank', 'noopener,noreferrer');
      return;
    }

    const addressQuery = String(order.deliveryAddress || '').trim();
    if (!addressQuery) {
      dispatchToast('Sin ubicación', 'Este pedido no tiene coordenadas GPS ni dirección registrada.', 'warning');
      return;
    }
    dispatchToast(
      'Sin GPS exacto',
      'Abriendo navegación por dirección escrita (sin coordenadas del cliente).',
      'info'
    );
    const encoded = encodeURIComponent(addressQuery);
    const url =
      provider === 'waze'
        ? `https://waze.com/ul?q=${encoded}&navigate=yes`
        : `https://www.google.com/maps/dir/?api=1&destination=${encoded}&travelmode=driving`;
    window.open(url, '_blank', 'noopener,noreferrer');
  };

  const handleSendInAppMessage = useCallback(
    async (rawText: string) => {
      if (!myActiveOrder) return;
      const text = rawText.trim();
      if (!text || isSendingChat) return;

      // Priorizar el identificador real de conversación (preserva BSUID o teléfono con código de país)
      const preferredRecipient = activeOrderConversation?.customerPhone || myActiveOrder.customerPhone;
      const cleanPhone = normalizeWhatsAppPhone(preferredRecipient);
      if (!cleanPhone) {
        dispatchToast('Sin teléfono válido', 'Este pedido no tiene un número de WhatsApp registrado.', 'warning');
        return;
      }

      setIsSendingChat(true);
      const waConfig = loadWhatsAppConfig();
      const nowIso = new Date().toISOString();
      const optimisticId = `drv_${Date.now()}`;
      const branchId = activeOrderConversation?.branchId || myActiveOrder.tenantId || activeTenant.id;
      const tail = cleanPhone.slice(-9);

      const newMsg: WhatsAppChatMessage = {
        id: optimisticId,
        sender: 'agent',
        senderName: `${currentUser.name} (Motorizado)`,
        text,
        timestamp: nowIso,
        status: 'sent',
      };

      // Persistir inmediatamente en la bandeja omnicanal del sistema
      const currentList = loadWhatsAppConversations();
      const existingIdx = currentList.findIndex(
        (c) =>
          c.channel === 'whatsapp' &&
          (normalizeWhatsAppPhone(c.customerPhone) === cleanPhone ||
            normalizeWhatsAppPhone(c.customerPhone).slice(-9) === tail)
      );
      let updatedList: WhatsAppConversation[];
      if (existingIdx >= 0) {
        updatedList = currentList.map((c, idx) =>
          idx === existingIdx
            ? {
                ...c,
                controlMode: 'human',
                lastMessageAt: nowIso,
                messages: [...c.messages, newMsg],
              }
            : c
        );
      } else {
        const createdConv: WhatsAppConversation = {
          id: `${branchId}:${cleanPhone}`,
          channel: 'whatsapp',
          customerPhone: cleanPhone,
          customerName: myActiveOrder.customerName || `+${cleanPhone}`,
          branchId,
          controlMode: 'human',
          currentNodeId: 'welcome',
          cart: [],
          unreadCount: 0,
          tags: ['Delivery'],
          lastMessageAt: nowIso,
          lastCustomerMessageAt: nowIso,
          messages: [newMsg],
        };
        updatedList = [createdConv, ...currentList];
      }
      saveWhatsAppConversations(updatedList);
      setInboxConversations(updatedList);
      setChatDraft('');

      const res = await sendAgentWhatsAppReply({
        config: waConfig,
        channel: 'whatsapp',
        branchId,
        toPhone: cleanPhone,
        text,
      });

      setIsSendingChat(false);
      const deliveredReal = Boolean(res.ok && !res.simulated);

      // Actualizar ID real (msg_…) y estado final en la bandeja
      const latest = loadWhatsAppConversations().map((c) => {
        const cNorm = normalizeWhatsAppPhone(c.customerPhone);
        if (c.channel !== 'whatsapp' || (cNorm !== cleanPhone && cNorm.slice(-9) !== tail)) {
          return c;
        }
        const mappedMessages = c.messages.map((m) =>
          m.id === optimisticId
            ? {
                ...m,
                ...(res.messageId ? { id: res.messageId } : {}),
                status: deliveredReal ? ('sent' as const) : ('failed' as const),
                ...(deliveredReal
                  ? {}
                  : {
                      errorMessage:
                        res.error ||
                        (res.simulated
                          ? 'WhatsApp API inactiva en el servidor'
                          : 'No se pudo entregar el mensaje'),
                    }),
              }
            : m
        );
        // Evitar duplicado si el evento SSE ya insertó el mismo res.messageId
        const dedupedMessages: WhatsAppChatMessage[] = [];
        const seenIds = new Set<string>();
        for (const msg of mappedMessages) {
          if (seenIds.has(msg.id)) continue;
          seenIds.add(msg.id);
          dedupedMessages.push(msg);
        }
        return {
          ...c,
          messages: dedupedMessages,
        };
      });
      saveWhatsAppConversations(latest);
      setInboxConversations(latest);

      if (deliveredReal) {
        dispatchToast(
          'Mensaje enviado al cliente',
          `Entregado vía WhatsApp a ${myActiveOrder.customerName}.`,
          'success'
        );
      } else if (res.simulated) {
        dispatchToast(
          'WhatsApp API inactiva en el servidor',
          'Verifica las credenciales de WhatsApp en Configuración para enviar mensajes reales.',
          'warning'
        );
      } else {
        dispatchToast('No se pudo enviar por WhatsApp', res.error || 'Revisa tu conexión a internet.', 'warning');
      }
    },
    [
      myActiveOrder,
      activeOrderConversation,
      isSendingChat,
      activeTenant.id,
      currentUser.name,
      dispatchToast,
    ]
  );

  const formatPaymentBadge = (method: PaymentMethod) => {
    switch (method) {
      case 'efectivo':
        return { label: 'Efectivo', icon: Banknote, cls: 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300' };
      case 'yape_plin':
        return { label: 'Yape / Plin', icon: Smartphone, cls: 'bg-purple-500/15 text-purple-700 dark:text-purple-300' };
      case 'transferencia':
        return { label: 'Transferencia', icon: CreditCard, cls: 'bg-sky-500/15 text-sky-700 dark:text-sky-300' };
      default:
        return { label: 'Tarjeta / Web', icon: CreditCard, cls: 'bg-blue-500/15 text-blue-700 dark:text-blue-300' };
    }
  };

  const currentBreakElapsedSec =
    driverStatus === 'descanso' && selfDriverState?.currentBreakStartedAt
      ? Math.max(0, Math.floor((nowMs - new Date(selfDriverState.currentBreakStartedAt).getTime()) / 1000))
      : 0;

  const branchCleanName = activeTenant.name.replace('Gastro - ', '');
  const branchLogoUrl = resolveMediaUrl(
    customization.logoLight || customization.favicon || customization.logoDark || ''
  );

  const visibleHomeOrdersBase =
    homeTab === 'activos'
      ? activeAllOrders
      : homeTab === 'listos'
        ? readyOrders
        : homeTab === 'cocina'
          ? kitchenOrders
          : myDeliveredToday;

  const trimmedSearchQuery = orderSearchQuery.trim();
  const visibleHomeOrdersRaw = useMemo(() => {
    if (!trimmedSearchQuery) return visibleHomeOrdersBase;
    const qLower = trimmedSearchQuery.toLowerCase();
    const qClean = qLower.replace(/^#+/, '').replace(/[\s-]+/g, '');
    const qDigits = trimmedSearchQuery.replace(/\D/g, '');

    return visibleHomeOrdersBase.filter((order) => {
      const idLower = String(order.id || '').toLowerCase();
      const numLower = String(order.orderNumber || '').toLowerCase();
      const numClean = numLower.replace(/^#+/, '').replace(/[\s-]+/g, '');
      const phoneDigits = String(order.customerPhone || '').replace(/\D/g, '');

      if (idLower.includes(qLower)) return true;
      if (numLower.includes(qLower)) return true;
      if (qClean && numClean.includes(qClean)) return true;
      if (qDigits && phoneDigits.includes(qDigits)) return true;
      return false;
    });
  }, [visibleHomeOrdersBase, trimmedSearchQuery]);

  const visibleHomeOrdersRouted = useMemo(
    () =>
      sortOrdersByProximityRoute(
        visibleHomeOrdersRaw,
        driverPos || defaultBranchCenter,
        Boolean(driverPos)
      ),
    [visibleHomeOrdersRaw, driverPos, defaultBranchCenter]
  );

  const inspectedRouted = useMemo(() => {
    if (!inspectedOrderId) return null;
    const found = visibleHomeOrdersRouted.find((r) => r.order.id === inspectedOrderId);
    if (found) return found;
    const fallbackOrder = dispatchOrders.find((o) => o.id === inspectedOrderId);
    if (!fallbackOrder) return null;
    return {
      order: fallbackOrder,
      exactCoords: extractExactOrderCoords(fallbackOrder),
      stopNumber: null,
      distanceBadge: null,
    };
  }, [inspectedOrderId, visibleHomeOrdersRouted, dispatchOrders]);

  // ============================================================================
  // PANTALLA 2: PEDIDOS RECOGIDOS / EN RUTA — Material Design 3 (Sin cabecera, cards colapsables, >5 pedidos)
  // ============================================================================
  if (myActiveOrder && !showPickupBoard) {
    const orderBranchName =
      tenants.find((t) => t.id === myActiveOrder.tenantId)?.name.replace('Gastro - ', '') ||
      branchCleanName;
    const recentMsgs = activeScopedMessages.slice(-40);
    const unreadClientMsgs = getScopedUnreadForOrder(myActiveOrder, activeOrderConversation);
    const lastConversationMsg = recentMsgs[recentMsgs.length - 1] || null;
    const activeStopIndex = Math.max(
      0,
      myActiveOrders.findIndex((o) => o.id === myActiveOrder.id)
    );
    const activeItemsCount = myActiveOrder.items.reduce((sum, it) => sum + (it.quantity || 1), 0);
    const firstItemSummary = myActiveOrder.items[0]
      ? `${myActiveOrder.items[0].quantity}x ${myActiveOrder.items[0].productName}`
      : 'Ver productos';
    const hasMoreThan5Stops = myActiveOrdersRouted.length > 5;
    const visibleActiveStops = showAllActiveStops
      ? myActiveOrdersRouted
      : myActiveOrdersRouted.slice(0, 5);
    const hiddenStopsCount = Math.max(0, myActiveOrdersRouted.length - 5);

    return (
      <div
        onTouchStart={handleEdgeTouchStart}
        onTouchMove={handleEdgeTouchMove}
        onTouchEnd={handleEdgeTouchEnd}
        onTouchCancel={handleEdgeTouchEnd}
        className="relative isolate w-full h-full flex flex-col overflow-hidden bg-[#F4F6FA] dark:bg-[#0F1115] select-none [-webkit-tap-highlight-color:transparent]"
      >
        {renderEdgeBackPill()}
        {/* Mapa superior a pantalla completa (sin cabecera superior) */}
        <div className="relative flex-1 min-h-[42%] w-full">
          <InAppDriverMap
            center={driverPos || defaultBranchCenter}
            driverLocation={driverPos}
            driverHeading={driverHeading}
            storeLocation={defaultBranchCenter}
            storeLabel={orderBranchName}
            storeLogoUrl={branchLogoUrl}
            activeOrder={myActiveOrder}
            availableOrders={otherActiveOrders}
            onSelectOrder={(ord) => setSelectedActiveOrderId(ord.id)}
            route={activeRoute}
            mapTheme={isDarkResolved ? 'night' : 'day'}
            bottomOffsetPx={20}
          />

          {/* Píldoras flotantes M3 superiores (respetando safe-area) */}
          <div
            className="absolute left-3 right-3 z-10 flex items-center justify-between gap-2 pointer-events-none"
            style={{ top: 'max(0.75rem, env(safe-area-inset-top, 0px))' }}
          >
            <div className="pointer-events-auto inline-flex items-center gap-2 px-3.5 py-2 rounded-full bg-white dark:bg-[#1E222B] text-zinc-900 dark:text-white border border-zinc-200 dark:border-white/10 shadow-lg text-xs font-bold min-w-0">
              <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse shrink-0" />
              <span className="whitespace-nowrap">
                {myActiveOrders.length > 1
                  ? `Parada ${activeStopIndex + 1}/${myActiveOrders.length} · ${formatOrderCode(myActiveOrder.orderNumber)}`
                  : `En Ruta · ${formatOrderCode(myActiveOrder.orderNumber)}`}
              </span>
              {(isNearDestination || etaMinutes) && (
                <span className="text-[11px] font-semibold text-zinc-600 dark:text-zinc-300 tabular-nums border-l border-zinc-200 dark:border-white/15 pl-2 whitespace-nowrap">
                  {isNearDestination
                    ? 'En zona'
                    : `${distanceToDestMeters !== null && distanceToDestMeters < 1000 ? `${distanceToDestMeters}m` : `${((distanceToDestMeters ?? activeRoute?.distanceMeters ?? 0) / 1000).toFixed(1)} km`} · ~${etaMinutes}m`}
                </span>
              )}
            </div>

            <button
              type="button"
              onClick={() => {
                setHomeTab('activos');
                setShowPickupBoard(true);
              }}
              className="pointer-events-auto inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full bg-white dark:bg-[#1E222B] text-zinc-900 dark:text-white border border-zinc-200 dark:border-white/10 shadow-lg text-xs font-bold whitespace-nowrap shrink-0 active:scale-[0.96] transition-transform cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
              <span>Recoger</span>
              {readyOrders.length > 0 && (
                <span className="min-w-[18px] h-[18px] px-1 rounded-full bg-emerald-600 text-white text-[10px] font-black inline-flex items-center justify-center">
                  {readyOrders.length}
                </span>
              )}
            </button>
          </div>
        </div>

        {/* M3 Bottom Sheet con cards colapsables */}
        <div className="relative z-20 shrink-0 max-h-[62%] flex flex-col bg-[#F8FAFD] dark:bg-[#13161C] rounded-t-[28px] -mt-5 shadow-[0_-12px_40px_rgba(0,0,0,0.18)] border-t border-black/5 dark:border-white/8 overflow-hidden">
          <div className="flex justify-center pt-2.5 pb-1.5 shrink-0">
            <div className="w-9 h-1 rounded-full bg-zinc-300 dark:bg-zinc-700" />
          </div>

          <div className="flex-1 overflow-y-auto overscroll-contain px-4 pb-[calc(1rem+env(safe-area-inset-bottom,0px))] space-y-2.5">
            {/* Selector M3 de múltiples pedidos en ruta (con opción "Ver más pedidos" cuando hay > 5) */}
            {myActiveOrdersRouted.length > 1 && (
              <div className="space-y-2">
                <div
                  className={
                    showAllActiveStops
                      ? 'grid grid-cols-2 sm:grid-cols-3 gap-2 pt-0.5'
                      : 'flex items-center gap-2 overflow-x-auto no-scrollbar pt-0.5 pb-0.5'
                  }
                >
                  {visibleActiveStops.map((routed, idx) => {
                    const ord = routed.order;
                    const isSelected = ord.id === myActiveOrder.id;
                    const ordConv = getConversationForOrder(ord);
                    const ordUnread = getScopedUnreadForOrder(ord, ordConv);
                    const distText = routed.distanceBadge || 'Sin GPS';
                    const shortName = (ord.customerName || 'Cliente').trim().split(/\s+/)[0];
                    return (
                      <button
                        key={ord.id}
                        type="button"
                        onClick={() => setSelectedActiveOrderId(ord.id)}
                        className={`carta-m3-press relative px-3 py-2 rounded-2xl text-left whitespace-nowrap shrink-0 flex items-center gap-2 cursor-pointer transition-all ${
                          isSelected
                            ? 'bg-emerald-600 text-white shadow-sm shadow-emerald-600/25'
                            : 'bg-[#E9EEF6] dark:bg-[#1E222B] text-zinc-800 dark:text-zinc-200 hover:bg-[#DFE6F2] dark:hover:bg-[#252A35]'
                        }`}
                      >
                        <span
                          className={`w-5 h-5 rounded-full text-[10px] font-black inline-flex items-center justify-center shrink-0 ${
                            isSelected
                              ? 'bg-white/25 text-white'
                              : 'bg-white dark:bg-zinc-800 text-zinc-800 dark:text-zinc-200'
                          }`}
                        >
                          {idx + 1}
                        </span>
                        <div className="min-w-0 flex-1">
                          <span className="block text-[11px] font-bold truncate">
                            {formatOrderCode(ord.orderNumber)} · {shortName}
                          </span>
                          <span
                            className={`block text-[10px] font-medium tabular-nums truncate ${
                              isSelected ? 'text-emerald-100' : 'text-zinc-500 dark:text-zinc-400'
                            }`}
                          >
                            {distText}
                          </span>
                        </div>
                        {ordUnread > 0 && (
                          <span className="min-w-[16px] h-4 px-1 rounded-full bg-rose-500 text-white text-[9px] font-black inline-flex items-center justify-center shrink-0">
                            {ordUnread}
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>

                {hasMoreThan5Stops && (
                  <button
                    type="button"
                    onClick={() => setShowAllActiveStops((v) => !v)}
                    className="carta-m3-press w-full py-2 px-3.5 rounded-full bg-[#E6EDF8] dark:bg-[#1E222B] text-zinc-800 dark:text-zinc-200 text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    {showAllActiveStops ? (
                      <>
                        <ChevronUp className="w-3.5 h-3.5 shrink-0" />
                        <span>Mostrar menos pedidos</span>
                      </>
                    ) : (
                      <>
                        <ChevronDown className="w-3.5 h-3.5 shrink-0" />
                        <span>Ver más pedidos (+{hiddenStopsCount} en ruta)</span>
                      </>
                    )}
                  </button>
                )}
              </div>
            )}

            {/* Cabecera M3 compacta del pedido activo */}
            <div className="flex items-center justify-between gap-3 px-1 pt-0.5">
              <div className="min-w-0">
                <div className="flex items-center gap-1.5 flex-wrap">
                  <span className="text-xs font-black text-emerald-700 dark:text-emerald-400 tabular-nums">
                    {formatOrderCode(myActiveOrder.orderNumber)}
                  </span>
                  <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-[#DCE8FF] dark:bg-blue-500/20 text-[#0B57D0] dark:text-blue-300">
                    {isOrderTakeaway(myActiveOrder) ? 'Para llevar' : 'Delivery'}
                  </span>
                </div>
                <h2 className="text-[17px] font-extrabold text-zinc-950 dark:text-white tracking-[-0.015em] truncate mt-0.5">
                  {myActiveOrder.customerName}
                </h2>
              </div>
              <div className="text-right shrink-0">
                <p className="text-[17px] font-black text-zinc-950 dark:text-white tabular-nums leading-tight">
                  S/ {myActiveOrder.total.toFixed(2)}
                </p>
                <span
                  className={`inline-block mt-0.5 px-2.5 py-0.5 rounded-full text-[10px] font-bold ${
                    myActiveOrder.paymentStatus === 'pagado'
                      ? 'bg-[#D7F5E5] dark:bg-emerald-500/20 text-[#0F6E3E] dark:text-emerald-300'
                      : 'bg-[#FDECC8] dark:bg-amber-500/20 text-[#92400E] dark:text-amber-300'
                  }`}
                >
                  {myActiveOrder.paymentStatus === 'pagado' ? 'Pagado' : 'Cobrar al entregar'}
                </span>
              </div>
            </div>

            {/* M3 Collapsible Card 1: Ruta & Dirección */}
            <div className="rounded-[22px] bg-[#EEF2F8] dark:bg-[#1B1F27] overflow-hidden transition-all">
              <button
                type="button"
                onClick={() => setRouteCardOpen((v) => !v)}
                className="w-full px-3.5 py-3 flex items-center justify-between gap-2.5 text-left cursor-pointer"
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <div className="w-8 h-8 rounded-full bg-rose-500/15 text-rose-600 dark:text-rose-400 flex items-center justify-center shrink-0">
                    <MapPin className="w-4 h-4" />
                  </div>
                  <div className="min-w-0">
                    <p className="text-xs font-bold text-zinc-900 dark:text-white truncate">
                      {myActiveOrder.deliveryAddress || 'Dirección de entrega'}
                    </p>
                    <p className="text-[11px] font-medium text-zinc-500 dark:text-zinc-400 truncate">
                      {orderBranchName}
                      {myActiveOrderExactCoords ? ' · GPS exacto' : ' · Sin GPS exacto'}
                    </p>
                  </div>
                </div>
                <span className="w-7 h-7 rounded-full bg-white/70 dark:bg-white/5 text-zinc-600 dark:text-zinc-300 flex items-center justify-center shrink-0">
                  {routeCardOpen ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
                </span>
              </button>

              {routeCardOpen && (
                <div className="px-3.5 pb-3.5 pt-1 space-y-2.5 border-t border-black/5 dark:border-white/6">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-1.5">
                    <div className="flex items-start gap-2 min-w-0">
                      <div className="w-6 h-6 rounded-full bg-zinc-900 dark:bg-white text-white dark:text-zinc-950 flex items-center justify-center shrink-0 mt-0.5">
                        <Store className="w-3 h-3" />
                      </div>
                      <div className="min-w-0">
                        <p className="text-[10px] font-bold uppercase tracking-wider text-zinc-400">Origen</p>
                        <p className="text-xs font-bold text-zinc-900 dark:text-zinc-100 truncate">
                          {orderBranchName}
                        </p>
                      </div>
                    </div>
                    <div className="flex items-start gap-2 min-w-0">
                      <div className="w-6 h-6 rounded-full bg-rose-500 text-white flex items-center justify-center shrink-0 mt-0.5">
                        <MapPin className="w-3 h-3" />
                      </div>
                      <div className="min-w-0">
                        <p className="text-[10px] font-bold uppercase tracking-wider text-zinc-400">Destino</p>
                        <p className="text-xs font-bold text-zinc-900 dark:text-zinc-100 leading-snug">
                          {myActiveOrder.deliveryAddress || 'Dirección de entrega'}
                        </p>
                        {myActiveOrder.deliveryReference && (
                          <p className="text-[11px] text-zinc-500 dark:text-zinc-400 mt-0.5 break-words">
                            Ref: {myActiveOrder.deliveryReference}
                          </p>
                        )}
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center justify-between gap-2 pt-1">
                    {myActiveOrderExactCoords ? (
                      <button
                        type="button"
                        onClick={() => handleCopyCoords(formatExactCoords(myActiveOrderExactCoords))}
                        className="carta-m3-press inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-white dark:bg-zinc-900 text-emerald-700 dark:text-emerald-300 text-[11px] font-mono font-bold tabular-nums cursor-pointer min-w-0 shadow-2xs"
                      >
                        <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 shrink-0" />
                        <span className="truncate">GPS: {formatExactCoords(myActiveOrderExactCoords)}</span>
                        <Copy className="w-3 h-3 shrink-0" />
                      </button>
                    ) : (
                      <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-amber-500/15 text-amber-700 dark:text-amber-300 text-[11px] font-bold">
                        <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                        Sin GPS exacto · Navegar por dirección
                      </span>
                    )}
                  </div>
                </div>
              )}
            </div>

            {/* M3 Collapsible Card 2: Productos del pedido */}
            <div className="rounded-[22px] bg-[#EEF2F8] dark:bg-[#1B1F27] overflow-hidden transition-all">
              <button
                type="button"
                onClick={() => setItemsCardOpen((v) => !v)}
                className="w-full px-3.5 py-3 flex items-center justify-between gap-2.5 text-left cursor-pointer"
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <div className="w-8 h-8 rounded-full bg-amber-500/15 text-amber-700 dark:text-amber-300 flex items-center justify-center shrink-0">
                    <ShoppingBag className="w-4 h-4" />
                  </div>
                  <div className="min-w-0">
                    <p className="text-xs font-bold text-zinc-900 dark:text-white truncate">
                      {activeItemsCount} {activeItemsCount === 1 ? 'producto' : 'productos'} en el pedido
                    </p>
                    <p className="text-[11px] font-medium text-zinc-500 dark:text-zinc-400 truncate">
                      {firstItemSummary}
                      {myActiveOrder.items.length > 1 ? ` +${myActiveOrder.items.length - 1} más` : ''}
                    </p>
                  </div>
                </div>
                <span className="w-7 h-7 rounded-full bg-white/70 dark:bg-white/5 text-zinc-600 dark:text-zinc-300 flex items-center justify-center shrink-0">
                  {itemsCardOpen ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
                </span>
              </button>

              {itemsCardOpen && (
                <div className="px-3.5 pb-3.5 pt-2 border-t border-black/5 dark:border-white/6 space-y-2">
                  {myActiveOrder.items.map((item, idx) => (
                    <div
                      key={idx}
                      className="p-2.5 rounded-2xl bg-white/80 dark:bg-zinc-900/70 text-xs text-zinc-700 dark:text-zinc-300"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="truncate">
                          <strong className="font-bold text-zinc-900 dark:text-white">{item.quantity}x</strong>{' '}
                          {item.productName}
                          {item.size?.name ? ` (${item.size.name})` : ''}
                        </span>
                      </div>
                      <OrderItemBreakdown
                        subOptions={item.subOptions}
                        extras={item.extras}
                        variant="compact"
                        showPrices={false}
                        className="mt-0.5 pl-2"
                      />
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* M3 Collapsible Card 3: Aviso rápido al cliente (1 toque) */}
            <div className="rounded-[22px] bg-[#EEF2F8] dark:bg-[#1B1F27] overflow-hidden transition-all">
              <button
                type="button"
                onClick={() => setQuickMsgCardOpen((v) => !v)}
                className="w-full px-3.5 py-2.5 flex items-center justify-between gap-2.5 text-left cursor-pointer"
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <div className="w-8 h-8 rounded-full bg-emerald-500/15 text-emerald-700 dark:text-emerald-400 flex items-center justify-center shrink-0">
                    <BellRing className="w-4 h-4" />
                  </div>
                  <div className="min-w-0">
                    <p className="text-xs font-bold text-zinc-900 dark:text-white truncate">
                      Aviso rápido al cliente (1 toque)
                    </p>
                    <p className="text-[11px] font-medium text-emerald-700 dark:text-emerald-400 truncate">
                      {lastConversationMsg
                        ? `${lastConversationMsg.sender === 'customer' ? 'Cliente: ' : 'Último: '}${lastConversationMsg.text || (lastConversationMsg.location ? '📍 Ubicación' : '📎 Adjunto')}`
                        : 'Toca para enviar estado por WhatsApp'}
                    </p>
                  </div>
                </div>
                <span className="w-7 h-7 rounded-full bg-white/70 dark:bg-white/5 text-zinc-600 dark:text-zinc-300 flex items-center justify-center shrink-0">
                  {quickMsgCardOpen ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
                </span>
              </button>

              {quickMsgCardOpen && (
                <div className="px-3.5 pb-3 pt-2 border-t border-black/5 dark:border-white/6 flex flex-wrap gap-1.5">
                  {QUICK_DRIVER_MESSAGES.map((item) => (
                    <button
                      key={item.short}
                      type="button"
                      disabled={isSendingChat}
                      onClick={() => void handleSendInAppMessage(item.full)}
                      className="min-h-[36px] px-3 py-1.5 rounded-full bg-white dark:bg-zinc-900 hover:bg-emerald-50 dark:hover:bg-emerald-950/40 text-xs font-bold text-emerald-800 dark:text-emerald-200 whitespace-nowrap shrink-0 active:scale-[0.96] transition-transform cursor-pointer disabled:opacity-50 shadow-2xs"
                    >
                      {item.short}
                    </button>
                  ))}
                </div>
              )}
            </div>

            {/* Botones M3 tonales: Chat, Llamar, Waze, Maps */}
            <div className="grid grid-cols-4 gap-2 pt-0.5">
              <button
                type="button"
                onClick={() => setChatExpanded(true)}
                className="relative min-h-[46px] inline-flex items-center justify-center gap-1.5 py-2.5 px-2 rounded-full bg-[#D7F5E5] dark:bg-emerald-500/20 text-[#0F6E3E] dark:text-emerald-300 text-xs font-bold whitespace-nowrap active:scale-[0.97] transition-transform cursor-pointer"
              >
                <MessageCircle className="w-4 h-4 shrink-0" />
                <span>Chat</span>
                {unreadClientMsgs > 0 && (
                  <span className="absolute -top-1 -right-0.5 min-w-[18px] h-[18px] px-1 rounded-full bg-rose-500 text-white text-[10px] font-black flex items-center justify-center shadow-md animate-bounce">
                    {unreadClientMsgs}
                  </span>
                )}
              </button>
              <a
                href={`tel:${myActiveOrder.customerPhone}`}
                className="min-h-[46px] inline-flex items-center justify-center gap-1.5 py-2.5 px-2 rounded-full bg-[#E6EAF2] dark:bg-[#232732] text-zinc-900 dark:text-white text-xs font-bold whitespace-nowrap active:scale-[0.97] transition-transform"
              >
                <Phone className="w-3.5 h-3.5 shrink-0" />
                <span>Llamar</span>
              </a>
              <button
                type="button"
                onClick={() => handleOpenExternalNav('waze', myActiveOrder)}
                className="min-h-[46px] inline-flex items-center justify-center gap-1.5 py-2.5 px-2 rounded-full bg-[#DFF2FE] dark:bg-sky-500/20 text-[#0369A1] dark:text-sky-300 text-xs font-bold whitespace-nowrap active:scale-[0.97] transition-transform cursor-pointer"
              >
                <ExternalLink className="w-3.5 h-3.5 shrink-0" />
                <span>Waze</span>
              </button>
              <button
                type="button"
                onClick={() => handleOpenExternalNav('google', myActiveOrder)}
                className="min-h-[46px] inline-flex items-center justify-center gap-1.5 py-2.5 px-2 rounded-full bg-[#DCE8FF] dark:bg-blue-500/20 text-[#0B57D0] dark:text-blue-300 text-xs font-bold whitespace-nowrap active:scale-[0.97] transition-transform cursor-pointer"
              >
                <Navigation className="w-3.5 h-3.5 shrink-0" />
                <span>Maps</span>
              </button>
            </div>

            {/* M3 Filled Primary CTA: Capturar Evidencia y Entregar */}
            <button
              type="button"
              onClick={() =>
                setPhotoModalState({
                  isOpen: true,
                  order: myActiveOrder,
                  stage: 'delivery',
                  title: `Confirmar Entrega · ${formatOrderCode(myActiveOrder.orderNumber)}`,
                })
              }
              className="w-full min-h-[52px] py-3.5 px-5 rounded-full bg-emerald-600 hover:bg-emerald-500 text-white text-[15px] font-bold shadow-lg shadow-emerald-600/25 flex items-center justify-center gap-2 transition-transform duration-150 active:scale-[0.97] cursor-pointer whitespace-nowrap"
            >
              <Camera className="w-4 h-4 shrink-0" />
              <span>Capturar Evidencia y Entregar</span>
            </button>
          </div>
        </div>

        {/* Chat a Pantalla Completa estilo WhatsApp renderizado en portal sobre cualquier cabecera y mapa Leaflet */}
        {chatExpanded &&
          typeof document !== 'undefined' &&
          createPortal(
            <div className="fixed inset-0 z-[1200] bg-zinc-50 dark:bg-zinc-950 flex flex-col select-none">
              {/* Cabecera única del chat */}
              <div className="shrink-0 bg-white dark:bg-zinc-900 border-b border-zinc-200 dark:border-zinc-800 px-3 pt-[calc(0.75rem+env(safe-area-inset-top,0px))] pb-3 flex items-center justify-between gap-2 shadow-sm">
                <div className="flex items-center gap-2.5 min-w-0">
                  <button
                    type="button"
                    onClick={() => setChatExpanded(false)}
                    className="w-10 h-10 rounded-2xl bg-zinc-100 dark:bg-zinc-800 text-zinc-700 dark:text-zinc-200 flex items-center justify-center shrink-0 active:scale-[0.95] cursor-pointer"
                    aria-label="Volver al mapa"
                  >
                    <ArrowLeft className="w-5 h-5" />
                  </button>
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5">
                      <h3 className="text-sm font-black text-zinc-950 dark:text-white truncate">
                        {myActiveOrder.customerName}
                      </h3>
                      <span className="px-1.5 py-0.5 rounded-md bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 text-[10px] font-bold shrink-0">
                        {formatOrderCode(myActiveOrder.orderNumber)}
                      </span>
                    </div>
                    <p className="text-[11px] text-zinc-500 dark:text-zinc-400 truncate">
                      Chat temporal de entrega · {maskCustomerPhone(myActiveOrder.customerPhone)}
                    </p>
                  </div>
                </div>

                <a
                  href={`tel:${myActiveOrder.customerPhone}`}
                  className="h-10 px-3 rounded-2xl bg-zinc-900 dark:bg-zinc-800 text-white text-xs font-bold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 active:scale-[0.96]"
                >
                  <Phone className="w-3.5 h-3.5 shrink-0" />
                  <span>Llamar</span>
                </a>
              </div>

              {/* Cuerpo de mensajes desplazable */}
              <div
                ref={chatScrollRef}
                className="flex-1 overflow-y-auto overscroll-contain px-3.5 py-4 space-y-2.5 scroll-smooth"
              >
                {recentMsgs.length > 0 ? (
                  recentMsgs.map((m) => {
                    const isClient = m.sender === 'customer';
                    const timeLabel = (() => {
                      try {
                        return new Date(m.timestamp).toLocaleTimeString('es-PE', {
                          hour: '2-digit',
                          minute: '2-digit',
                        });
                      } catch {
                        return '';
                      }
                    })();
                    return (
                      <div
                        key={m.id}
                        className={`flex ${isClient ? 'justify-start' : 'justify-end'}`}
                      >
                        <div
                          className={`max-w-[82%] px-3.5 py-2.5 rounded-2xl text-xs leading-relaxed space-y-1.5 shadow-sm ${
                            isClient
                              ? 'bg-white dark:bg-zinc-800 text-zinc-900 dark:text-zinc-100 border border-zinc-200/80 dark:border-zinc-700 rounded-tl-sm'
                              : 'bg-emerald-600 text-white rounded-tr-sm'
                          }`}
                        >
                          {!isClient && m.senderName && (
                            <p className="text-[10px] font-bold opacity-80">{m.senderName}</p>
                          )}
                          {m.mediaType === 'image' && m.mediaUrl && (
                            <button
                              type="button"
                              onClick={() =>
                                setLightboxState({
                                  isOpen: true,
                                  imageUrl: m.mediaUrl!,
                                  title: isClient ? myActiveOrder.customerName : m.senderName || 'Imagen',
                                })
                              }
                              className="block overflow-hidden rounded-xl border border-black/10"
                            >
                              <img
                                src={m.mediaUrl}
                                alt="Adjunto"
                                className="max-h-48 w-auto object-cover"
                              />
                            </button>
                          )}
                          {m.location && (
                            <a
                              href={`https://www.google.com/maps/dir/?api=1&destination=${m.location.lat},${m.location.lng}`}
                              target="_blank"
                              rel="noopener noreferrer"
                              className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl text-xs font-bold underline ${
                                isClient
                                  ? 'bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300'
                                  : 'bg-white/15 text-white'
                              }`}
                            >
                              <MapPin className="w-3.5 h-3.5 shrink-0" />
                              <span>{m.location.address || m.location.name || 'Abrir ubicación GPS'}</span>
                            </a>
                          )}
                          {m.text && <p className="break-words whitespace-pre-wrap">{m.text}</p>}
                          <div
                            className={`flex items-center justify-end gap-1 text-[10px] ${
                              isClient ? 'text-zinc-400' : 'text-emerald-100/90'
                            }`}
                          >
                            {timeLabel && <span className="tabular-nums">{timeLabel}</span>}
                            {!isClient && (
                              m.status === 'failed' ? (
                                <AlertCircle className="w-3.5 h-3.5 text-rose-200" />
                              ) : m.status === 'read' ? (
                                <CheckCheck className="w-3.5 h-3.5 text-sky-200" />
                              ) : m.status === 'delivered' ? (
                                <CheckCheck className="w-3.5 h-3.5" />
                              ) : (
                                <Check className="w-3.5 h-3.5" />
                              )
                            )}
                          </div>
                        </div>
                      </div>
                    );
                  })
                ) : (
                  <div className="h-full flex flex-col items-center justify-center text-center px-6 py-10 space-y-2">
                    <div className="w-12 h-12 rounded-2xl bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 flex items-center justify-center">
                      <MessageCircle className="w-6 h-6" />
                    </div>
                    <p className="text-sm font-bold text-zinc-800 dark:text-zinc-200">
                      Chat directo con {myActiveOrder.customerName}
                    </p>
                    <p className="text-xs text-zinc-500 dark:text-zinc-400 max-w-xs">
                      Por privacidad solo ves los mensajes de esta entrega. El chat se cierra automáticamente al entregar el pedido.
                    </p>
                  </div>
                )}
              </div>

              {/* Zona inferior fija: Atajos de 1 toque + Input grande y cómodo */}
              <div className="shrink-0 bg-white dark:bg-zinc-900 border-t border-zinc-200 dark:border-zinc-800 px-3 pt-2.5 pb-[calc(0.75rem+env(safe-area-inset-bottom,0px))] space-y-2.5">
                <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
                  {QUICK_DRIVER_MESSAGES.map((item) => (
                    <button
                      key={item.short}
                      type="button"
                      disabled={isSendingChat}
                      onClick={() => void handleSendInAppMessage(item.full)}
                      className="min-h-[36px] px-3 py-1.5 rounded-full bg-zinc-100 dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 text-xs font-semibold text-zinc-800 dark:text-zinc-100 whitespace-nowrap shrink-0 active:scale-[0.96] cursor-pointer disabled:opacity-50"
                    >
                      {item.short}
                    </button>
                  ))}
                </div>

                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    void handleSendInAppMessage(chatDraft);
                  }}
                  className="flex items-center gap-2"
                >
                  <input
                    type="text"
                    value={chatDraft}
                    onChange={(e) => setChatDraft(e.target.value)}
                    placeholder="Escribe un mensaje..."
                    className="flex-1 min-w-0 h-12 px-4 rounded-2xl bg-zinc-100 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-700 text-sm text-zinc-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-emerald-500/40"
                  />
                  <button
                    type="submit"
                    disabled={isSendingChat || !chatDraft.trim()}
                    className="h-12 px-4 rounded-2xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-45 text-white text-sm font-bold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 active:scale-[0.96] transition-transform cursor-pointer shadow-md shadow-emerald-600/25"
                  >
                    <Send className="w-4 h-4 shrink-0" />
                    <span>{isSendingChat ? '...' : 'Enviar'}</span>
                  </button>
                </form>
              </div>
            </div>,
            document.body
          )}

        {/* Modales */}
        {photoModalState.order && (
          <ProofPhotoCaptureModal
            isOpen={photoModalState.isOpen}
            title={photoModalState.title}
            orderNumber={photoModalState.order.orderNumber}
            stage={photoModalState.stage}
            customerName={photoModalState.order.customerName}
            deliveryAddress={photoModalState.order.deliveryAddress}
            onClose={() => setPhotoModalState((s) => ({ ...s, isOpen: false }))}
            onConfirm={(photoDataUrl, authorizerOrDriver) => {
              const ord = photoModalState.order!;
              const driverDisplay = authorizerOrDriver || currentUser.name;
              setChatExpanded(false);
              setChatDraft('');
              updateOrderStatus(ord.id, 'entregado', {
                deliveryProofPhoto: photoDataUrl,
                deliveryProofDriverName: driverDisplay,
                deliveredAt: new Date().toISOString(),
              });
              const remaining = myActiveOrders.filter((o) => o.id !== ord.id);
              if (remaining.length > 0) {
                const nextStop = remaining[0];
                setSelectedActiveOrderId(nextStop.id);
                setDriverAvailabilityStatus({
                  driverId: currentUser.id,
                  driverName: currentUser.name,
                  tenantId: activeTenant.id,
                  status: 'en_ruta',
                  activeOrderId: nextStop.id,
                });
                dispatchToast(
                  `¡${formatOrderCode(ord.orderNumber)} entregado!`,
                  `Siguiente parada: ${nextStop.customerName} (${formatOrderCode(nextStop.orderNumber)})`,
                  'success'
                );
              } else {
                setSelectedActiveOrderId(null);
                setDriverAvailabilityStatus({
                  driverId: currentUser.id,
                  driverName: currentUser.name,
                  tenantId: activeTenant.id,
                  status: 'disponible',
                });
                dispatchToast('¡Pedido entregado!', `${formatOrderCode(ord.orderNumber)} completado`, 'success');
              }
              setPhotoModalState((s) => ({ ...s, isOpen: false, order: null }));
            }}
          />
        )}
        {/* Lightbox para imágenes enviadas por el cliente en el chat */}
        <ImageLightboxModal
          isOpen={lightboxState.isOpen}
          imageUrl={lightboxState.imageUrl}
          title={lightboxState.title}
          subtitle={lightboxState.subtitle}
          onClose={() => setLightboxState((s) => ({ ...s, isOpen: false }))}
        />
      </div>
    );
  }

  // ============================================================================
  // PANTALLA 1: DESPACHO MOTORIZADO — Material Design 3 (Superficies tonales, Chips M3, Cards elevadas)
  // ============================================================================
  return (
    <div
      onTouchStart={handleEdgeTouchStart}
      onTouchMove={handleEdgeTouchMove}
      onTouchEnd={handleEdgeTouchEnd}
      onTouchCancel={handleEdgeTouchEnd}
      className="relative isolate w-full h-full flex flex-col overflow-y-auto overscroll-contain bg-[#F4F6FA] dark:bg-[#0F1115] select-none [-webkit-tap-highlight-color:transparent]"
    >
      {renderEdgeBackPill()}
      {/* App Bar M3 tonal */}
      <header className="shrink-0 bg-[#F8FAFD] dark:bg-[#161920] border-b border-black/5 dark:border-white/6 px-4 py-3">
        <div className="max-w-5xl mx-auto">
          {/* M3 Segmented Button Bar: Disponible / Descanso / Salida */}
          <div className="grid grid-cols-3 rounded-full overflow-hidden border border-zinc-300/80 dark:border-zinc-700/80 bg-[#EEF2F8] dark:bg-[#1E222B]">
            <button
              type="button"
              onClick={() => handleToggleStatus('disponible')}
              className={`carta-m3-press min-h-[42px] px-2.5 text-xs font-bold inline-flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer border-r border-zinc-300/70 dark:border-zinc-700/70 transition-colors ${
                driverStatus === 'disponible'
                  ? 'bg-[#D7F5E5] dark:bg-emerald-500/25 text-[#0F6E3E] dark:text-emerald-200'
                  : 'text-zinc-600 dark:text-zinc-300 hover:bg-black/5 dark:hover:bg-white/5'
              }`}
            >
              {driverStatus === 'disponible' ? (
                <Check className="w-3.5 h-3.5 shrink-0" />
              ) : (
                <Bike className="w-3.5 h-3.5 shrink-0" />
              )}
              <span>Disponible</span>
            </button>

            <button
              type="button"
              onClick={() => handleToggleStatus('descanso')}
              className={`carta-m3-press min-h-[42px] px-2.5 text-xs font-bold inline-flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer border-r border-zinc-300/70 dark:border-zinc-700/70 transition-colors ${
                driverStatus === 'descanso'
                  ? 'bg-[#FDECC8] dark:bg-amber-500/25 text-[#92400E] dark:text-amber-200'
                  : 'text-zinc-600 dark:text-zinc-300 hover:bg-black/5 dark:hover:bg-white/5'
              }`}
            >
              {driverStatus === 'descanso' ? (
                <Check className="w-3.5 h-3.5 shrink-0" />
              ) : (
                <Coffee className="w-3.5 h-3.5 shrink-0" />
              )}
              <span>Descanso</span>
            </button>

            <button
              type="button"
              onClick={() => handleToggleStatus('offline')}
              className={`carta-m3-press min-h-[42px] px-2.5 text-xs font-bold inline-flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer transition-colors ${
                driverStatus === 'offline'
                  ? 'bg-rose-500/20 text-rose-700 dark:text-rose-200'
                  : 'text-zinc-600 dark:text-zinc-300 hover:bg-black/5 dark:hover:bg-white/5'
              }`}
            >
              {driverStatus === 'offline' ? (
                <Check className="w-3.5 h-3.5 shrink-0" />
              ) : (
                <LogOut className="w-3.5 h-3.5 shrink-0" />
              )}
              <span>Salida</span>
            </button>
          </div>

          {/* Cronómetro en vivo cuando está descansando */}
          {driverStatus === 'descanso' && (
            <div className="flex items-center justify-between gap-2 px-3.5 py-2 rounded-2xl bg-amber-500/15 border border-amber-500/30 text-amber-800 dark:text-amber-200 text-xs font-bold">
              <span className="inline-flex items-center gap-2">
                <Coffee className="w-4 h-4 text-amber-600 dark:text-amber-300 shrink-0" />
                Descanso activo ·{' '}
                <span className="font-mono tabular-nums">
                  {formatDurationCompact(currentBreakElapsedSec)}
                </span>
              </span>
              <button
                type="button"
                onClick={() => handleToggleStatus('disponible')}
                className="carta-m3-press px-3 py-1 rounded-full bg-amber-400 text-zinc-950 text-[11px] font-extrabold whitespace-nowrap cursor-pointer"
              >
                Reanudar
              </button>
            </div>
          )}
        </div>
      </header>

      {/* Barra sticky de Filter Chips M3 */}
      <nav
        aria-label="Filtros de pedidos"
        className="sticky top-0 z-20 shrink-0 bg-[#F4F6FA]/95 dark:bg-[#0F1115]/95 backdrop-blur-md border-b border-black/5 dark:border-white/6 px-4 py-2.5"
      >
        <div className="max-w-5xl mx-auto flex items-center gap-2 overflow-x-auto no-scrollbar">
          {(
            [
              { id: 'activos', label: 'Todos', count: activeAllOrders.length },
              { id: 'listos', label: 'Listos', count: readyOrders.length },
              { id: 'cocina', label: 'Cocina', count: kitchenOrders.length },
              { id: 'entregados', label: 'Entregados', count: myDeliveredToday.length },
            ] as const
          ).map((t) => {
            const active = homeTab === t.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => setHomeTab(t.id)}
                className={`carta-m3-press h-9 px-3.5 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 border cursor-pointer transition-colors ${
                  active
                    ? 'bg-[#DCE8FF] dark:bg-blue-500/25 text-[#0B57D0] dark:text-blue-200 border-transparent shadow-2xs'
                    : 'bg-white dark:bg-[#191C22] text-zinc-700 dark:text-zinc-300 border-zinc-300/70 dark:border-zinc-700/70'
                }`}
              >
                {active && <Check className="w-3.5 h-3.5 shrink-0" />}
                <span>{t.label}</span>
                <span
                  className={`min-w-[20px] h-5 px-1.5 rounded-full text-[10px] font-black tabular-nums inline-flex items-center justify-center ${
                    active
                      ? 'bg-[#0B57D0]/15 dark:bg-blue-300/20 text-current'
                      : 'bg-[#EEF2F8] dark:bg-zinc-800 text-zinc-600 dark:text-zinc-300'
                  }`}
                >
                  {t.count}
                </span>
              </button>
            );
          })}

          <button
            type="button"
            onClick={() => setRouteBuilderOpen(true)}
            className="carta-m3-press h-9 px-3 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 border border-blue-500/35 bg-white dark:bg-[#191C22] text-blue-700 dark:text-blue-300 cursor-pointer transition-colors hover:bg-blue-50 dark:hover:bg-blue-500/15"
          >
            <Route className="w-3.5 h-3.5 shrink-0" />
            <span>Armar ruta</span>
            <span className="px-1.5 py-0.5 rounded-full bg-amber-500/15 border border-amber-500/35 text-amber-700 dark:text-amber-300 text-[9px] font-black uppercase leading-none">
              BETA
            </span>
          </button>
        </div>
      </nav>

      {/* Barra persistente cuando el motorizado ya lleva pedidos en ruta y entró a aceptar otro */}
      {myActiveOrders.length > 0 && (
        <div className="max-w-5xl w-full mx-auto px-4 pt-3">
          <button
            type="button"
            onClick={() => setShowPickupBoard(false)}
            className="carta-m3-press w-full px-4 py-3 rounded-[22px] bg-emerald-600 hover:bg-emerald-500 text-white shadow-md shadow-emerald-600/20 flex items-center justify-between gap-3 cursor-pointer"
          >
            <span className="flex items-center gap-2.5 min-w-0">
              <span className="w-9 h-9 rounded-full bg-white/15 flex items-center justify-center shrink-0">
                <Bike className="w-4 h-4" />
              </span>
              <span className="text-left min-w-0">
                <span className="block text-xs font-black leading-tight">
                  Llevas {myActiveOrders.length} {myActiveOrders.length === 1 ? 'pedido' : 'pedidos'} en ruta
                </span>
                <span className="block text-[11px] text-emerald-100 truncate">
                  Toca aquí para volver al mapa y entregas
                </span>
              </span>
            </span>
            <span className="px-3 py-1.5 rounded-full bg-white text-emerald-700 text-xs font-black whitespace-nowrap shrink-0">
              Ver Ruta
            </span>
          </button>
        </div>
      )}

      {/* Alerta flotante cuando un pedido pasa a 'listo' */}
      {incomingOfferOrder && (
        <div className="max-w-5xl w-full mx-auto px-4 pt-3">
          <div className="rounded-[24px] bg-zinc-950 text-white border border-emerald-500/50 shadow-lg p-4 space-y-3">
            <div className="flex items-start justify-between gap-2">
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="w-10 h-10 rounded-full bg-emerald-500 text-zinc-950 flex items-center justify-center shrink-0">
                  <BellRing className="w-5 h-5" />
                </div>
                <div className="min-w-0">
                  <p className="text-[11px] font-black uppercase tracking-wider text-emerald-400">
                    ¡Listo para recoger! · {formatOrderCode(incomingOfferOrder.orderNumber)}
                  </p>
                  <p className="text-sm font-black text-white truncate">{incomingOfferOrder.customerName}</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setIncomingOfferOrder(null)}
                className="p-1.5 rounded-full text-zinc-400 hover:bg-zinc-800 hover:text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setIncomingOfferOrder(null)}
                className="carta-m3-press px-4 min-h-[44px] rounded-full bg-zinc-800 text-zinc-200 text-xs font-bold whitespace-nowrap shrink-0 cursor-pointer"
              >
                Omitir
              </button>
              <button
                type="button"
                onClick={() => {
                  const ord = incomingOfferOrder;
                  setIncomingOfferOrder(null);
                  handleTakeOrder(ord);
                }}
                className="carta-m3-press flex-1 min-h-[44px] px-4 rounded-full bg-emerald-500 hover:bg-emerald-400 text-zinc-950 text-sm font-black whitespace-nowrap flex items-center justify-center gap-2 cursor-pointer"
              >
                <PackageCheck className="w-4 h-4" />
                Aceptar y Recoger
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Grid responsivo M3 de Tarjetas de Mapa + Coordenadas ordenadas por cercanía */}
      <main className="flex-1 px-2.5 sm:px-4 pt-3 pb-[calc(5.5rem+env(safe-area-inset-bottom,0px))] max-w-5xl w-full mx-auto">
        {visibleHomeOrdersRouted.length === 0 ? (
          <div className="py-12 px-5 rounded-[24px] bg-white dark:bg-[#181A20] border border-zinc-200/80 dark:border-zinc-800 text-center space-y-2">
            <ShoppingBag className="w-8 h-8 mx-auto text-zinc-300 dark:text-zinc-700" />
            <p className="text-sm font-bold text-zinc-700 dark:text-zinc-300">
              {trimmedSearchQuery
                ? `No se encontraron pedidos para «${trimmedSearchQuery}»`
                : homeTab === 'entregados'
                  ? 'Aún no tienes entregas completadas'
                  : 'No hay pedidos en esta sección'}
            </p>
            <p className="text-xs text-zinc-500 dark:text-zinc-400">
              {trimmedSearchQuery
                ? 'Verifica el ID de pedido o número de celular del cliente.'
                : 'Los pedidos nuevos aprobados y en cocina aparecerán aquí automáticamente.'}
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 sm:gap-4">
            {visibleHomeOrdersRouted.map((routed) => {
              const { order, exactCoords, stopNumber, distanceBadge } = routed;
              const statusMeta = getStatusLabel(order.status);
              const isReadyToPick =
                order.status === 'listo' || (order.status === 'en_ruta' && !order.assignedDriverId);
              const isInKitchen =
                order.status === 'recibido' ||
                order.status === 'en_cocina' ||
                order.status === 'en_horno';
              const isMineInRoute =
                order.status === 'en_ruta' && order.assignedDriverId === currentUser.id;
              const isOtherInRoute =
                order.status === 'en_ruta' &&
                Boolean(order.assignedDriverId) &&
                order.assignedDriverId !== currentUser.id;

              return (
                <article
                  key={order.id}
                  onClick={() => setInspectedOrderId(order.id)}
                  role="button"
                  tabIndex={0}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      setInspectedOrderId(order.id);
                    }
                  }}
                  className="carta-card-deferred overflow-hidden rounded-[24px] sm:rounded-[28px] bg-white dark:bg-[#1B1F27] border border-[#E4E7F0] dark:border-white/8 shadow-[0_1px_3px_rgba(15,23,42,0.05),0_4px_12px_rgba(15,23,42,0.04)] active:scale-[0.985] transition-transform flex flex-col min-w-0 cursor-pointer text-left"
                >
                  {/* Mapa grande con pin exacto, parada #N y estado */}
                  <OrderMiniMapPreview
                    variant="card"
                    coords={exactCoords}
                    stopNumber={stopNumber}
                    distanceBadge={distanceBadge}
                    statusLabel={statusMeta.text}
                    statusPillClass={statusMeta.pillClass}
                    onCopyCoords={handleCopyCoords}
                    onOpenGoogleMaps={() => handleOpenExternalNav('google', order)}
                    onOpenWaze={() => handleOpenExternalNav('waze', order)}
                    darkMap={isDarkResolved}
                  />

                  {/* Contenido minimalista: solo Número de Pedido y botón Aceptar */}
                  <div className="p-3 sm:p-3.5 flex items-center justify-between gap-3 min-w-0">
                    <span className="text-base sm:text-lg font-black tracking-tight text-zinc-950 dark:text-white tabular-nums truncate min-w-0">
                      {formatOrderCode(order.orderNumber)}
                    </span>

                    {/* Botón CTA M3 (tocar botón ejecuta acción directa; tocar card abre detalle) */}
                    {order.status !== 'entregado' && (
                      isReadyToPick ? (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            handleTakeOrder(order);
                          }}
                          className="carta-m3-press min-h-[42px] px-5 rounded-full bg-[#0B875B] hover:bg-emerald-600 text-white text-xs sm:text-sm font-bold flex items-center justify-center gap-1.5 shadow-sm cursor-pointer shrink-0 whitespace-nowrap"
                        >
                          <PackageCheck className="w-4 h-4 shrink-0" />
                          <span>Recoger</span>
                        </button>
                      ) : isInKitchen ? (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            handleTakeOrder(order);
                          }}
                          className="carta-m3-press min-h-[42px] px-5 rounded-full bg-[#1A73E8] hover:bg-blue-600 text-white text-xs sm:text-sm font-bold flex items-center justify-center gap-1.5 shadow-sm cursor-pointer shrink-0 whitespace-nowrap"
                        >
                          <PackageCheck className="w-4 h-4 shrink-0" />
                          <span>Aceptar</span>
                        </button>
                      ) : isMineInRoute ? (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setSelectedActiveOrderId(order.id);
                            setShowPickupBoard(false);
                          }}
                          className="carta-m3-press min-h-[42px] px-5 rounded-full bg-[#1C1B1F] dark:bg-[#E6E1E5] text-white dark:text-[#1C1B1F] text-xs sm:text-sm font-bold flex items-center justify-center gap-1.5 shadow-sm cursor-pointer shrink-0 whitespace-nowrap"
                        >
                          <Bike className="w-4 h-4 shrink-0" />
                          <span>Ver ruta</span>
                        </button>
                      ) : isOtherInRoute ? (
                        <div className="min-h-[42px] px-4 rounded-full bg-[#EEF2F8] dark:bg-zinc-800 text-zinc-500 dark:text-zinc-400 text-xs font-bold flex items-center justify-center gap-1.5 shrink-0 max-w-[160px]">
                          <Bike className="w-3.5 h-3.5 shrink-0" />
                          <span className="truncate">
                            {order.assignedDriverName || 'En ruta'}
                          </span>
                        </div>
                      ) : null
                    )}

                    {order.status === 'entregado' && order.deliveryProofPhoto && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setLightboxState({
                            isOpen: true,
                            imageUrl: order.deliveryProofPhoto!,
                            title: `Entrega ${formatOrderCode(order.orderNumber)}`,
                            subtitle: order.customerName,
                          });
                        }}
                        className="carta-m3-press min-h-[40px] px-4 rounded-full bg-[#EEF2F8] dark:bg-zinc-800 text-xs font-bold text-zinc-700 dark:text-zinc-200 cursor-pointer whitespace-nowrap shrink-0"
                      >
                        Ver evidencia
                      </button>
                    )}
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </main>

      {/* Proof Photo Capture Modal */}
      {photoModalState.order && (
        <ProofPhotoCaptureModal
          isOpen={photoModalState.isOpen}
          title={photoModalState.title}
          orderNumber={photoModalState.order.orderNumber}
          stage={photoModalState.stage}
          customerName={photoModalState.order.customerName}
          deliveryAddress={photoModalState.order.deliveryAddress}
          onClose={() => setPhotoModalState((s) => ({ ...s, isOpen: false }))}
          onConfirm={(photoDataUrl, authorizerOrDriver) => {
            const ord = photoModalState.order!;
            const driverDisplay = authorizerOrDriver || currentUser.name;
            updateOrderStatus(ord.id, 'en_ruta', {
              assignedDriverId: currentUser.id,
              assignedDriverName: currentUser.name,
              dispatchedAt: new Date().toISOString(),
              pickupProofPhoto: photoDataUrl,
              pickupProofDriverName: driverDisplay,
            });
            setDriverAvailabilityStatus({
              driverId: currentUser.id,
              driverName: currentUser.name,
              tenantId: activeTenant.id,
              status: 'en_ruta',
              activeOrderId: ord.id,
            });
            setSelectedActiveOrderId(ord.id);
            setShowPickupBoard(false);
            dispatchToast('Pedido recogido', `${formatOrderCode(ord.orderNumber)} agregado a tu ruta`, 'success');
            setPhotoModalState((s) => ({ ...s, isOpen: false, order: null }));
          }}
        />
      )}

      {/* Sheet M3 de detalle al abrir un card (con swipe abajo y swipe desde borde izquierdo para retroceder) */}
      {inspectedRouted && (() => {
        const ord = inspectedRouted.order;
        const pay = formatPaymentBadge(ord.paymentMethod);
        const statusMeta = getStatusLabel(ord.status);
        const orderBranch =
          tenants.find((t) => t.id === ord.tenantId)?.name.replace('Gastro - ', '') ||
          branchCleanName;
        const isReadyToPick =
          ord.status === 'listo' || (ord.status === 'en_ruta' && !ord.assignedDriverId);
        const isInKitchen =
          ord.status === 'recibido' || ord.status === 'en_cocina' || ord.status === 'en_horno';
        const isMineInRoute = ord.status === 'en_ruta' && ord.assignedDriverId === currentUser.id;
        const isOtherInRoute =
          ord.status === 'en_ruta' &&
          Boolean(ord.assignedDriverId) &&
          ord.assignedDriverId !== currentUser.id;

        return (
          <DriverOrderDetailSheet
            order={ord}
            exactCoords={inspectedRouted.exactCoords}
            stopNumber={inspectedRouted.stopNumber}
            distanceBadge={inspectedRouted.distanceBadge}
            orderBranch={orderBranch}
            elapsedLabel={formatElapsedCompact(ord.createdAt, nowMs)}
            statusText={statusMeta.text}
            statusPillClass={statusMeta.pillClass}
            paymentLabel={pay.label}
            paymentClass={pay.cls}
            PaymentIcon={pay.icon}
            isTakeaway={isOrderTakeaway(ord)}
            isReadyToPick={isReadyToPick}
            isInKitchen={isInKitchen}
            isMineInRoute={isMineInRoute}
            isOtherInRoute={isOtherInRoute}
            darkMap={isDarkResolved}
            onClose={() => setInspectedOrderId(null)}
            onCopyCoords={handleCopyCoords}
            onOpenGoogleMaps={() => handleOpenExternalNav('google', ord)}
            onOpenWaze={() => handleOpenExternalNav('waze', ord)}
            onTakeOrder={() => handleTakeOrder(ord)}
            onOpenRouteMap={() => {
              setSelectedActiveOrderId(ord.id);
              setShowPickupBoard(false);
            }}
            onOpenProofPhoto={
              ord.deliveryProofPhoto
                ? () =>
                    setLightboxState({
                      isOpen: true,
                      imageUrl: ord.deliveryProofPhoto!,
                      title: `Entrega ${formatOrderCode(ord.orderNumber)}`,
                      subtitle: ord.customerName,
                    })
                : undefined
            }
          />
        );
      })()}

      {/* Modal Modo Conductor: Armar Ruta multi-parada (BETA) */}
      <DriverRouteBuilderModal
        isOpen={routeBuilderOpen}
        onClose={() => setRouteBuilderOpen(false)}
        candidateOrders={activeAllOrders}
        preselectedOrderIds={myActiveOrders.map((o) => o.id)}
        driverLocation={driverPos}
        fallbackCenter={defaultBranchCenter}
        storeLocation={defaultBranchCenter}
        storeLabel={branchCleanName}
        storeLogoUrl={branchLogoUrl}
        mapTheme={isDarkResolved ? 'night' : 'day'}
        onApplyRouteOrder={(orderedIds) => {
          if (orderedIds.length > 0) {
            setSelectedActiveOrderId(orderedIds[0]);
          }
        }}
      />

      {/* Lightbox */}
      <ImageLightboxModal
        isOpen={lightboxState.isOpen}
        imageUrl={lightboxState.imageUrl}
        title={lightboxState.title}
        subtitle={lightboxState.subtitle}
        onClose={() => setLightboxState((s) => ({ ...s, isOpen: false }))}
      />
    </div>
  );
};
