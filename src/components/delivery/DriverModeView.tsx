import React, { useState, useEffect, useRef, useMemo, useCallback } from 'react';
import { createPortal } from 'react-dom';
import { Order, OrderStatus, PaymentMethod } from '../../types/catalog';
import { ActiveNavigationRoute, DriverAvailabilityStatus } from '../../types/delivery';
import { WhatsAppChatMessage, WhatsAppConversation } from '../../types/whatsapp';
import { useOrderCatalog } from '../../context/OrderCatalogContext';
import { useSettings } from '../../context/SettingsContext';
import { useRBAC } from '../../context/RBACContext';
import { InAppDriverMap, getOrderApproxCoords } from './InAppDriverMap';
import { ProofPhotoCaptureModal } from './ProofPhotoCaptureModal';
import { ImageLightboxModal } from '../common/ImageLightboxModal';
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
import {
  getRealtimeStatusSnapshot,
  RealtimeStatusSnapshot,
  syncStorageNow,
} from '../../utils/diskPersistence';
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
  RefreshCw,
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

function getGreetingByHour(): string {
  const h = new Date().getHours();
  if (h < 12) return 'Buenos días,';
  if (h < 19) return 'Buenas tardes,';
  return 'Buenas noches,';
}

function getInitials(name: string): string {
  return String(name || 'M')
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() || '')
    .join('');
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

  const myActiveOrders = useMemo(() => {
    const active = dispatchOrders.filter(
      (o) => o.status === 'en_ruta' && o.assignedDriverId === currentUser.id
    );
    const refOrigin = driverPos || defaultBranchCenter;
    return [...active].sort((a, b) => {
      const ca = getOrderApproxCoords(a, defaultBranchCenter);
      const cb = getOrderApproxCoords(b, defaultBranchCenter);
      const da = haversineDistanceMeters(refOrigin[0], refOrigin[1], ca[0], ca[1]);
      const db = haversineDistanceMeters(refOrigin[0], refOrigin[1], cb[0], cb[1]);
      return da - db;
    });
  }, [dispatchOrders, currentUser.id, driverPos, defaultBranchCenter]);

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
  const [activeRoute, setActiveRoute] = useState<ActiveNavigationRoute | null>(null);

  // Estado real de sincronización en tiempo real (SSE / polling) + sincronización inmediata al entrar
  const [realtimeStatus, setRealtimeStatus] = useState<RealtimeStatusSnapshot>(() =>
    getRealtimeStatusSnapshot()
  );
  const [isManualSyncing, setIsManualSyncing] = useState(false);

  useEffect(() => {
    const onRealtimeStatus = (ev: Event) => {
      const detail = (ev as CustomEvent<RealtimeStatusSnapshot>).detail;
      if (detail) setRealtimeStatus(detail);
    };
    window.addEventListener('kh:realtime-status', onRealtimeStatus);
    void syncStorageNow(false);
    return () => window.removeEventListener('kh:realtime-status', onRealtimeStatus);
  }, []);

  const handleManualSync = useCallback(async () => {
    if (isManualSyncing) return;
    setIsManualSyncing(true);
    const ok = await syncStorageNow(true);
    setIsManualSyncing(false);
    if (!ok) {
      dispatchToast('Sin conexión al servidor', 'Revisa tu señal o la configuración del servidor.', 'warning');
    }
  }, [isManualSyncing, dispatchToast]);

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
          const srvMsgMap = new Map((srv.messages || []).map((m) => [m.id, m]));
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
          const existingIds = new Set(existing.messages.map((m) => m.id));
          const newMsgs = (srv.messages || []).filter((m) => !existingIds.has(m.id));
          if (newMsgs.length === 0 && !mutated) continue;
          const mergedMsgs = [...updatedMsgs, ...newMsgs].sort(
            (a, b) => Date.parse(a.timestamp) - Date.parse(b.timestamp)
          );
          const newCustomerCount = newMsgs.filter((m) => m.sender === 'customer').length;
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

  // Compute in-app route whenever active order changes
  useEffect(() => {
    if (!myActiveOrder) {
      setActiveRoute(null);
      return;
    }
    const origin = driverPos || defaultBranchCenter;
    const dest = getOrderApproxCoords(myActiveOrder, defaultBranchCenter);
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
  }, [myActiveOrder?.id, defaultBranchCenter]);

  const distanceToDestMeters = useMemo(() => {
    if (!myActiveOrder || !driverPos) return null;
    const dest = getOrderApproxCoords(myActiveOrder, defaultBranchCenter);
    return Math.round(haversineDistanceMeters(driverPos[0], driverPos[1], dest[0], dest[1]));
  }, [myActiveOrder, driverPos, defaultBranchCenter]);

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
    const canPick =
      order.status === 'listo' || (order.status === 'en_ruta' && !order.assignedDriverId);
    if (!canPick) {
      dispatchToast(
        'Pedido en preparación',
        `El pedido ${formatOrderCode(order.orderNumber)} se habilitará para recoger cuando pase a Listo.`,
        'info'
      );
      return;
    }

    const startPickup = () => {
      setPhotoModalState({
        isOpen: true,
        order,
        stage: 'pickup',
        title: `Recoger Pedido · ${formatOrderCode(order.orderNumber)}`,
      });
    };

    if (driverStatus === 'descanso' || driverStatus === 'offline') {
      openNoticeModal({
        title: 'Activa tu turno',
        message: 'Estás en modo descanso o salida. ¿Deseas ponerte Disponible y recoger este pedido ahora?',
        tone: 'info',
        confirmLabel: 'Sí, Recoger Pedido',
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

  const handleOpenExternalNav = (provider: 'waze' | 'google', order: Order) => {
    const dest = getOrderApproxCoords(order, defaultBranchCenter);
    const url =
      provider === 'waze'
        ? `https://waze.com/ul?ll=${dest[0]},${dest[1]}&navigate=yes`
        : `https://www.google.com/maps/dir/?api=1&destination=${dest[0]},${dest[1]}`;
    window.open(url, '_blank', 'noopener,noreferrer');
  };

  const handleSendInAppMessage = useCallback(
    async (rawText: string) => {
      if (!myActiveOrder) return;
      const text = rawText.trim();
      if (!text || isSendingChat) return;

      const cleanPhone = normalizeWhatsAppPhone(myActiveOrder.customerPhone);
      if (!cleanPhone) {
        dispatchToast('Sin teléfono válido', 'Este pedido no tiene un número de WhatsApp registrado.', 'warning');
        return;
      }

      setIsSendingChat(true);
      const waConfig = loadWhatsAppConfig();
      const nowIso = new Date().toISOString();
      const optimisticId = `drv_${Date.now()}`;
      const branchId = myActiveOrder.tenantId || activeTenant.id;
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
        (c) => c.channel === 'whatsapp' && normalizeWhatsAppPhone(c.customerPhone).slice(-9) === tail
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

      // Actualizar ID real (msg_…) y estado final en la bandeja
      const latest = loadWhatsAppConversations().map((c) => {
        if (c.channel !== 'whatsapp' || normalizeWhatsAppPhone(c.customerPhone).slice(-9) !== tail) {
          return c;
        }
        return {
          ...c,
          messages: c.messages.map((m) =>
            m.id === optimisticId
              ? {
                  ...m,
                  ...(res.messageId ? { id: res.messageId } : {}),
                  status: res.ok ? ('sent' as const) : res.simulated ? ('sent' as const) : ('failed' as const),
                  ...(res.ok ? {} : res.error ? { errorMessage: res.error } : {}),
                }
              : m
          ),
        };
      });
      saveWhatsAppConversations(latest);
      setInboxConversations(latest);

      if (res.ok) {
        dispatchToast(
          res.simulated ? 'Mensaje guardado en Bandeja' : 'Mensaje enviado al cliente',
          res.simulated
            ? 'Registrado en la bandeja del sistema (modo simulación).'
            : `Enviado vía WhatsApp API a ${myActiveOrder.customerName}.`,
          'success'
        );
      } else {
        dispatchToast('No se pudo enviar por WhatsApp API', res.error || 'Revisa tu conexión.', 'warning');
      }
    },
    [myActiveOrder, isSendingChat, activeTenant.id, currentUser.name, dispatchToast]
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

  const firstName = currentUser.name.trim().split(/\s+/)[0] || 'Motorizado';
  const branchCleanName = activeTenant.name.replace('Gastro - ', '');
  const branchLogoUrl = resolveMediaUrl(
    customization.logoLight || customization.favicon || customization.logoDark || ''
  );

  const visibleHomeOrders =
    homeTab === 'activos'
      ? activeAllOrders
      : homeTab === 'listos'
        ? readyOrders
        : homeTab === 'cocina'
          ? kitchenOrders
          : myDeliveredToday;

  // ============================================================================
  // PANTALLA 2: PEDIDOS RECOGIDOS / EN RUTA (Soporta 1, 2, 3+ pedidos simultáneos)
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

    return (
      <div className="relative isolate w-full h-full flex flex-col overflow-hidden bg-zinc-100 dark:bg-zinc-950 select-none [-webkit-tap-highlight-color:transparent]">
        {/* Mapa superior con ruta hacia el pedido seleccionado y pines de las demás paradas */}
        <div className="relative flex-1 min-h-[34%] w-full">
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
            bottomOffsetPx={16}
          />

          {/* Píldora flotante superior: Estado/ETA + Botón para recoger otro pedido en simultáneo */}
          <div className="absolute top-3 left-3 right-3 z-10 flex items-center justify-between gap-2 pointer-events-none">
            <div className="pointer-events-auto inline-flex items-center gap-2 px-3 py-1.5 rounded-full bg-zinc-950/90 text-white backdrop-blur-xl border border-white/10 shadow-lg text-xs font-bold min-w-0">
              <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse shrink-0" />
              <span className="whitespace-nowrap">
                {myActiveOrders.length > 1
                  ? `Parada ${activeStopIndex + 1}/${myActiveOrders.length} · ${formatOrderCode(myActiveOrder.orderNumber)}`
                  : `En Ruta · ${formatOrderCode(myActiveOrder.orderNumber)}`}
              </span>
              {(isNearDestination || etaMinutes) && (
                <span className="text-[11px] font-semibold text-zinc-300 tabular-nums border-l border-white/15 pl-2 whitespace-nowrap">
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
              className="pointer-events-auto inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-white/95 dark:bg-zinc-900/95 text-zinc-950 dark:text-white border border-zinc-200/80 dark:border-zinc-700 shadow-lg text-xs font-bold whitespace-nowrap shrink-0 active:scale-[0.96] transition-transform cursor-pointer"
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

        {/* Panel inferior optimizado para manejo con una mano */}
        <div className="relative z-20 shrink-0 max-h-[66%] flex flex-col bg-white dark:bg-zinc-900 rounded-t-[28px] -mt-5 shadow-[0_-12px_36px_rgba(0,0,0,0.16)] border-t border-zinc-200/80 dark:border-zinc-800 overflow-hidden">
          <div className="flex justify-center pt-2.5 pb-1 shrink-0">
            <div className="w-10 h-1 rounded-full bg-zinc-300 dark:bg-zinc-700" />
          </div>

          <div className="flex-1 overflow-y-auto overscroll-contain px-4 pb-[calc(1rem+env(safe-area-inset-bottom,0px))] space-y-3">
            {/* Selector de múltiples pedidos simultáneos (1 toque para cambiar de parada) */}
            {myActiveOrders.length > 1 && (
              <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pt-0.5 pb-1">
                {myActiveOrders.map((ord, idx) => {
                  const isSelected = ord.id === myActiveOrder.id;
                  const ordConv = getConversationForOrder(ord);
                  const ordUnread = getScopedUnreadForOrder(ord, ordConv);
                  const ordCoords = getOrderApproxCoords(ord, defaultBranchCenter);
                  const refOrigin = driverPos || defaultBranchCenter;
                  const distM = Math.round(
                    haversineDistanceMeters(refOrigin[0], refOrigin[1], ordCoords[0], ordCoords[1])
                  );
                  const distText = distM < 1000 ? `${distM}m` : `${(distM / 1000).toFixed(1)}km`;
                  const shortName = (ord.customerName || 'Cliente').trim().split(/\s+/)[0];
                  return (
                    <button
                      key={ord.id}
                      type="button"
                      onClick={() => setSelectedActiveOrderId(ord.id)}
                      className={`relative px-3 py-2 rounded-2xl border text-left whitespace-nowrap shrink-0 flex items-center gap-2 transition-all active:scale-[0.97] cursor-pointer ${
                        isSelected
                          ? 'bg-zinc-950 dark:bg-white text-white dark:text-zinc-950 border-zinc-950 dark:border-white shadow-md'
                          : 'bg-zinc-100 dark:bg-zinc-800/80 text-zinc-700 dark:text-zinc-200 border-zinc-200/80 dark:border-zinc-700'
                      }`}
                    >
                      <span
                        className={`w-5 h-5 rounded-full text-[10px] font-black inline-flex items-center justify-center shrink-0 ${
                          isSelected
                            ? 'bg-emerald-500 text-zinc-950'
                            : 'bg-zinc-200 dark:bg-zinc-700 text-zinc-700 dark:text-zinc-200'
                        }`}
                      >
                        {idx + 1}
                      </span>
                      <span className="text-xs font-bold">
                        {formatOrderCode(ord.orderNumber)} · {shortName}
                      </span>
                      <span
                        className={`text-[10px] font-semibold tabular-nums ${
                          isSelected ? 'opacity-80' : 'text-zinc-500 dark:text-zinc-400'
                        }`}
                      >
                        {distText}
                      </span>
                      {ordUnread > 0 && (
                        <span className="min-w-[16px] h-4 px-1 rounded-full bg-rose-500 text-white text-[9px] font-black inline-flex items-center justify-center">
                          {ordUnread}
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            )}
            {/* Cabecera del pedido + total + pago */}
            <div className="flex items-start justify-between gap-3 pt-1">
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <span className="text-xs font-black text-emerald-600 dark:text-emerald-400 tabular-nums">
                    {formatOrderCode(myActiveOrder.orderNumber)}
                  </span>
                  <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-blue-500/12 text-blue-700 dark:text-blue-300">
                    {isOrderTakeaway(myActiveOrder) ? 'Para llevar' : 'Delivery'}
                  </span>
                </div>
                <h2 className="text-base font-black text-zinc-950 dark:text-white tracking-[-0.015em] truncate mt-0.5">
                  {myActiveOrder.customerName}
                </h2>
              </div>
              <div className="text-right shrink-0">
                <p className="text-base font-black text-zinc-950 dark:text-white tabular-nums">
                  S/ {myActiveOrder.total.toFixed(2)}
                </p>
                <span
                  className={`inline-block mt-0.5 px-2 py-0.5 rounded-full text-[10px] font-bold ${
                    myActiveOrder.paymentStatus === 'pagado'
                      ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                      : 'bg-amber-500/15 text-amber-700 dark:text-amber-300'
                  }`}
                >
                  {myActiveOrder.paymentStatus === 'pagado' ? 'Pagado' : 'Cobrar al entregar'}
                </span>
              </div>
            </div>

            {/* Origen -> Destino estilo Imagen 4 */}
            <div className="grid grid-cols-2 gap-2.5 p-3 rounded-2xl bg-zinc-50 dark:bg-zinc-950/70 border border-zinc-200/70 dark:border-zinc-800">
              <div className="flex items-start gap-2 min-w-0">
                <div className="w-7 h-7 rounded-full bg-zinc-900 dark:bg-white text-white dark:text-zinc-950 flex items-center justify-center shrink-0 mt-0.5">
                  <Store className="w-3.5 h-3.5" />
                </div>
                <div className="min-w-0">
                  <p className="text-[10px] font-bold uppercase tracking-wider text-zinc-400">Origen</p>
                  <p className="text-xs font-bold text-zinc-900 dark:text-zinc-100 truncate">
                    {orderBranchName}
                  </p>
                </div>
              </div>
              <div className="flex items-start gap-2 min-w-0">
                <div className="w-7 h-7 rounded-full bg-rose-500 text-white flex items-center justify-center shrink-0 mt-0.5">
                  <MapPin className="w-3.5 h-3.5" />
                </div>
                <div className="min-w-0">
                  <p className="text-[10px] font-bold uppercase tracking-wider text-zinc-400">Destino</p>
                  <p className="text-xs font-bold text-zinc-900 dark:text-zinc-100 leading-snug line-clamp-2">
                    {myActiveOrder.deliveryAddress || 'Dirección de entrega'}
                  </p>
                  {myActiveOrder.deliveryReference && (
                    <p className="text-[10px] text-zinc-500 dark:text-zinc-400 truncate mt-0.5">
                      Ref: {myActiveOrder.deliveryReference}
                    </p>
                  )}
                </div>
              </div>
            </div>

            {/* Resumen de productos */}
            <div className="px-3 py-2 rounded-2xl bg-zinc-50 dark:bg-zinc-950/50 border border-zinc-200/60 dark:border-zinc-800/80 space-y-1">
              {myActiveOrder.items.map((item, idx) => (
                <div
                  key={idx}
                  className="flex items-center justify-between gap-2 text-xs text-zinc-700 dark:text-zinc-300"
                >
                  <span className="truncate">
                    <strong className="font-bold text-zinc-900 dark:text-white">{item.quantity}x</strong>{' '}
                    {item.productName}
                  </span>
                </div>
              ))}
            </div>

            {/* Aviso rápido al cliente en 1 toque (sin escribir ni abrir chat) */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <p className="text-[11px] font-bold text-zinc-500 dark:text-zinc-400">
                  Aviso rápido al cliente (1 toque)
                </p>
                {lastConversationMsg && (
                  <button
                    type="button"
                    onClick={() => setChatExpanded(true)}
                    className="text-[11px] font-bold text-emerald-600 dark:text-emerald-400 truncate max-w-[55%] cursor-pointer"
                  >
                    {lastConversationMsg.sender === 'customer' ? 'Cliente: ' : 'Último: '}
                    {lastConversationMsg.text || (lastConversationMsg.location ? '📍 Ubicación' : '📎 Adjunto')}
                  </button>
                )}
              </div>
              <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
                {QUICK_DRIVER_MESSAGES.map((item) => (
                  <button
                    key={item.short}
                    type="button"
                    disabled={isSendingChat}
                    onClick={() => void handleSendInAppMessage(item.full)}
                    className="min-h-[38px] px-3 py-1.5 rounded-full bg-emerald-500/12 hover:bg-emerald-500/20 border border-emerald-500/25 text-xs font-bold text-emerald-800 dark:text-emerald-200 whitespace-nowrap shrink-0 active:scale-[0.96] transition-transform cursor-pointer disabled:opacity-50"
                  >
                    {item.short}
                  </button>
                ))}
              </div>
            </div>

            {/* Botones rápidos inferiores: Chat (con badge), Llamar, Waze, Maps */}
            <div className="grid grid-cols-4 gap-2">
              <button
                type="button"
                onClick={() => setChatExpanded(true)}
                className="relative min-h-[46px] inline-flex items-center justify-center gap-1.5 py-2.5 px-2 rounded-2xl bg-emerald-600 text-white text-xs font-bold whitespace-nowrap shadow-sm shadow-emerald-600/25 active:scale-[0.97] transition-transform cursor-pointer"
              >
                <MessageCircle className="w-4 h-4 shrink-0" />
                <span>Chat</span>
                {unreadClientMsgs > 0 && (
                  <span className="absolute -top-1.5 -right-1 min-w-[18px] h-[18px] px-1 rounded-full bg-rose-500 text-white text-[10px] font-black flex items-center justify-center shadow-md animate-bounce">
                    {unreadClientMsgs}
                  </span>
                )}
              </button>
              <a
                href={`tel:${myActiveOrder.customerPhone}`}
                className="min-h-[46px] inline-flex items-center justify-center gap-1.5 py-2.5 px-2 rounded-2xl bg-zinc-900 dark:bg-zinc-800 text-white text-xs font-bold whitespace-nowrap active:scale-[0.97] transition-transform"
              >
                <Phone className="w-3.5 h-3.5 shrink-0" />
                <span>Llamar</span>
              </a>
              <button
                type="button"
                onClick={() => handleOpenExternalNav('waze', myActiveOrder)}
                className="min-h-[46px] inline-flex items-center justify-center gap-1.5 py-2.5 px-2 rounded-2xl bg-sky-500/15 text-sky-700 dark:text-sky-300 text-xs font-bold whitespace-nowrap active:scale-[0.97] transition-transform cursor-pointer"
              >
                <ExternalLink className="w-3.5 h-3.5 shrink-0" />
                <span>Waze</span>
              </button>
              <button
                type="button"
                onClick={() => handleOpenExternalNav('google', myActiveOrder)}
                className="min-h-[46px] inline-flex items-center justify-center gap-1.5 py-2.5 px-2 rounded-2xl bg-blue-500/15 text-blue-700 dark:text-blue-300 text-xs font-bold whitespace-nowrap active:scale-[0.97] transition-transform cursor-pointer"
              >
                <Navigation className="w-3.5 h-3.5 shrink-0" />
                <span>Maps</span>
              </button>
            </div>

            {/* CTA Principal: Capturar Evidencia y Entregar */}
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
              className="w-full min-h-[52px] py-3.5 px-4 rounded-2xl bg-emerald-600 hover:bg-emerald-500 text-white text-[15px] font-bold shadow-lg shadow-emerald-600/25 flex items-center justify-center gap-2 transition-transform duration-150 active:scale-[0.97] cursor-pointer whitespace-nowrap"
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
  // PANTALLA 1: INICIO DEL MOTORIZADO (Estilo Imagen 3: Foto + Saludo + Widget Estado + Cards en tiempo real)
  // ============================================================================
  return (
    <div className="relative isolate w-full h-full flex flex-col overflow-y-auto overscroll-contain bg-zinc-100 dark:bg-zinc-950 select-none [-webkit-tap-highlight-color:transparent]">
      {/* Hero oscuro redondeado estilo Imagen 3 */}
      <div className="shrink-0 bg-zinc-950 text-white rounded-b-[28px] px-4 pt-4 pb-5 shadow-xl space-y-4">
        {/* Fila superior: Avatar + Saludo + Badge de entregas hoy */}
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            {currentUser.avatarUrl ? (
              <img
                src={currentUser.avatarUrl}
                alt={currentUser.name}
                className="w-12 h-12 rounded-full object-cover ring-2 ring-white/20 shrink-0"
              />
            ) : (
              <div className="w-12 h-12 rounded-full bg-emerald-600 text-white font-black text-base flex items-center justify-center ring-2 ring-white/20 shrink-0">
                {getInitials(currentUser.name)}
              </div>
            )}
            <div className="min-w-0">
              <p className="text-xs font-medium text-zinc-400 leading-tight">{getGreetingByHour()}</p>
              <h1 className="text-xl font-black tracking-[-0.02em] text-white truncate leading-tight">
                {firstName}
              </h1>
              <p className="text-[11px] text-zinc-400 truncate mt-0.5">{branchCleanName}</p>
            </div>
          </div>

          <div className="px-3 py-1.5 rounded-2xl bg-white/10 border border-white/10 text-right shrink-0">
            <p className="text-[10px] font-semibold text-zinc-400 uppercase tracking-wider">Hoy</p>
            <p className="text-sm font-black text-emerald-400 tabular-nums leading-tight">
              {myDeliveredToday.length} entregas
            </p>
          </div>
        </div>

        {/* Widget moderno y compacto: Disponible / Descansando / Salida */}
        <div className="grid grid-cols-3 gap-1.5 p-1.5 rounded-2xl bg-white/10 border border-white/10">
          <button
            type="button"
            onClick={() => handleToggleStatus('disponible')}
            className={`min-h-[40px] px-2 py-2 rounded-xl text-xs font-bold inline-flex items-center justify-center gap-1.5 whitespace-nowrap transition-all active:scale-[0.97] cursor-pointer ${
              driverStatus === 'disponible'
                ? 'bg-emerald-500 text-zinc-950 shadow-md shadow-emerald-500/25'
                : 'text-zinc-300 hover:bg-white/10'
            }`}
          >
            <Bike className="w-3.5 h-3.5 shrink-0" />
            <span>Disponible</span>
          </button>

          <button
            type="button"
            onClick={() => handleToggleStatus('descanso')}
            className={`min-h-[40px] px-2 py-2 rounded-xl text-xs font-bold inline-flex items-center justify-center gap-1.5 whitespace-nowrap transition-all active:scale-[0.97] cursor-pointer ${
              driverStatus === 'descanso'
                ? 'bg-amber-400 text-zinc-950 shadow-md shadow-amber-400/25'
                : 'text-zinc-300 hover:bg-white/10'
            }`}
          >
            <Coffee className="w-3.5 h-3.5 shrink-0" />
            <span>Descansando</span>
          </button>

          <button
            type="button"
            onClick={() => handleToggleStatus('offline')}
            className={`min-h-[40px] px-2 py-2 rounded-xl text-xs font-bold inline-flex items-center justify-center gap-1.5 whitespace-nowrap transition-all active:scale-[0.97] cursor-pointer ${
              driverStatus === 'offline'
                ? 'bg-rose-500 text-white shadow-md shadow-rose-500/25'
                : 'text-zinc-300 hover:bg-white/10'
            }`}
          >
            <LogOut className="w-3.5 h-3.5 shrink-0" />
            <span>Salida</span>
          </button>
        </div>

        {/* Cronómetro en vivo cuando está descansando */}
        {driverStatus === 'descanso' && (
          <div className="flex items-center justify-between gap-2 px-3.5 py-2 rounded-2xl bg-amber-500/20 border border-amber-400/30 text-amber-200 text-xs font-bold">
            <span className="inline-flex items-center gap-2">
              <Coffee className="w-4 h-4 text-amber-300" />
              Descanso activo ·{' '}
              <span className="font-mono tabular-nums text-white">
                {formatDurationCompact(currentBreakElapsedSec)}
              </span>
            </span>
            <button
              type="button"
              onClick={() => handleToggleStatus('disponible')}
              className="px-2.5 py-1 rounded-lg bg-amber-400 text-zinc-950 text-[11px] font-extrabold whitespace-nowrap active:scale-[0.97] cursor-pointer"
            >
              Reanudar
            </button>
          </div>
        )}

        {/* 2 Tarjetas rápidas de resumen estilo Imagen 3 */}
        <div className="grid grid-cols-2 gap-2.5">
          <button
            type="button"
            onClick={() => setHomeTab('listos')}
            className="p-3 rounded-2xl bg-white text-zinc-950 flex items-center gap-2.5 text-left shadow-sm active:scale-[0.98] transition-transform cursor-pointer"
          >
            <div className="w-9 h-9 rounded-xl bg-emerald-500 text-white flex items-center justify-center shrink-0">
              <PackageCheck className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <p className="text-lg font-black tabular-nums leading-none">{readyOrders.length}</p>
              <p className="text-[11px] font-semibold text-zinc-500 truncate mt-0.5">Listos ahora</p>
            </div>
          </button>

          <button
            type="button"
            onClick={() => setHomeTab('cocina')}
            className="p-3 rounded-2xl bg-white text-zinc-950 flex items-center gap-2.5 text-left shadow-sm active:scale-[0.98] transition-transform cursor-pointer"
          >
            <div className="w-9 h-9 rounded-xl bg-orange-500 text-white flex items-center justify-center shrink-0">
              <Clock className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <p className="text-lg font-black tabular-nums leading-none">{kitchenOrders.length}</p>
              <p className="text-[11px] font-semibold text-zinc-500 truncate mt-0.5">En cocina</p>
            </div>
          </button>
        </div>
      </div>

      {/* Barra persistente cuando el motorizado ya lleva pedidos en ruta y entró a recoger otro */}
      {myActiveOrders.length > 0 && (
        <div className="mx-4 mt-3">
          <button
            type="button"
            onClick={() => setShowPickupBoard(false)}
            className="w-full px-4 py-3 rounded-2xl bg-emerald-600 hover:bg-emerald-500 text-white shadow-lg shadow-emerald-600/25 flex items-center justify-between gap-3 active:scale-[0.98] transition-transform cursor-pointer"
          >
            <span className="flex items-center gap-2.5 min-w-0">
              <span className="w-8 h-8 rounded-xl bg-white/15 flex items-center justify-center shrink-0">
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
            <span className="px-2.5 py-1 rounded-xl bg-white text-emerald-700 text-xs font-black whitespace-nowrap shrink-0">
              Ver Ruta
            </span>
          </button>
        </div>
      )}

      {/* Alerta flotante cuando un pedido pasa a 'listo' */}
      {incomingOfferOrder && (
        <div className="mx-4 mt-4 rounded-3xl bg-zinc-950 text-white border border-emerald-500/50 shadow-xl p-4 space-y-3">
          <div className="flex items-start justify-between gap-2">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="w-10 h-10 rounded-2xl bg-emerald-500 text-zinc-950 flex items-center justify-center shrink-0">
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
              className="p-1.5 rounded-xl text-zinc-400 hover:bg-zinc-800 hover:text-white cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setIncomingOfferOrder(null)}
              className="px-4 min-h-[44px] rounded-2xl bg-zinc-800 text-zinc-200 text-xs font-bold whitespace-nowrap shrink-0 active:scale-[0.97] cursor-pointer"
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
              className="flex-1 min-h-[44px] px-4 rounded-2xl bg-emerald-500 hover:bg-emerald-400 text-zinc-950 text-sm font-black whitespace-nowrap flex items-center justify-center gap-2 active:scale-[0.97] cursor-pointer"
            >
              <PackageCheck className="w-4 h-4" />
              Recoger Pedido
            </button>
          </div>
        </div>
      )}

      {/* Cuerpo principal: Filtros + Cards de Delivery en tiempo real */}
      <div className="flex-1 px-4 pt-4 pb-[calc(5.5rem+env(safe-area-inset-bottom,0px))] space-y-3 max-w-2xl w-full mx-auto">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-sm font-black tracking-[-0.01em] text-zinc-900 dark:text-white">
            Pedidos de delivery
          </h2>
          <button
            type="button"
            onClick={() => void handleManualSync()}
            disabled={isManualSyncing}
            className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-semibold transition-colors cursor-pointer active:scale-[0.97] ${
              realtimeStatus.mode === 'offline'
                ? 'bg-rose-500/12 text-rose-600 dark:text-rose-400'
                : realtimeStatus.mode === 'connecting'
                  ? 'bg-amber-500/12 text-amber-600 dark:text-amber-400'
                  : 'bg-emerald-500/12 text-emerald-600 dark:text-emerald-400'
            }`}
            title="Tocar para sincronizar pedidos ahora"
          >
            <span
              className={`w-2 h-2 rounded-full ${
                realtimeStatus.mode === 'offline'
                  ? 'bg-rose-500'
                  : realtimeStatus.mode === 'connecting'
                    ? 'bg-amber-500 animate-pulse'
                    : 'bg-emerald-500 animate-pulse'
              }`}
            />
            <span>
              {isManualSyncing
                ? 'Sincronizando...'
                : realtimeStatus.mode === 'sse'
                  ? 'En vivo'
                  : realtimeStatus.mode === 'polling'
                    ? 'Sincronizado'
                    : realtimeStatus.mode === 'connecting'
                      ? 'Conectando...'
                      : 'Sin conexión'}
            </span>
            <RefreshCw className={`w-3 h-3 ${isManualSyncing ? 'animate-spin' : ''}`} />
          </button>
        </div>

        {/* Pestañas compactas */}
        <div className="flex items-center gap-1 p-1 rounded-2xl bg-zinc-200/70 dark:bg-zinc-900 border border-zinc-200/80 dark:border-zinc-800 overflow-x-auto no-scrollbar">
          {(
            [
              { id: 'activos', label: `Todos (${activeAllOrders.length})` },
              { id: 'listos', label: `Listos (${readyOrders.length})` },
              { id: 'cocina', label: `Cocina (${kitchenOrders.length})` },
              { id: 'entregados', label: `Hoy (${myDeliveredToday.length})` },
            ] as const
          ).map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setHomeTab(t.id)}
              className={`flex-1 py-2 px-2.5 rounded-xl text-xs font-bold whitespace-nowrap transition-colors cursor-pointer ${
                homeTab === t.id
                  ? 'bg-white dark:bg-zinc-800 text-zinc-950 dark:text-white shadow-sm'
                  : 'text-zinc-500 dark:text-zinc-400'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        {/* Lista de Cards estilo Imagen 3 */}
        {visibleHomeOrders.length === 0 ? (
          <div className="py-12 px-4 rounded-3xl bg-white dark:bg-zinc-900 border border-zinc-200/70 dark:border-zinc-800 text-center space-y-1.5">
            <ShoppingBag className="w-7 h-7 mx-auto text-zinc-300 dark:text-zinc-700" />
            <p className="text-xs font-semibold text-zinc-500 dark:text-zinc-400">
              {homeTab === 'entregados'
                ? 'Aún no tienes entregas completadas hoy.'
                : 'No hay pedidos en esta sección por el momento.'}
            </p>
          </div>
        ) : (
          <div className="space-y-3">
            {visibleHomeOrders.map((order) => {
              const pay = formatPaymentBadge(order.paymentMethod);
              const PayIcon = pay.icon;
              const takeaway = isOrderTakeaway(order);
              const statusMeta = getStatusLabel(order.status);
              const progressIdx = getStatusProgressIndex(order.status);
              const isReadyToPick =
                order.status === 'listo' || (order.status === 'en_ruta' && !order.assignedDriverId);
              const orderBranch =
                tenants.find((t) => t.id === order.tenantId)?.name.replace('Gastro - ', '') ||
                branchCleanName;
              const elapsedLabel = formatElapsedCompact(order.createdAt, nowMs);

              return (
                <div
                  key={order.id}
                  className="p-4 rounded-3xl bg-white dark:bg-zinc-900 border border-zinc-200/80 dark:border-zinc-800 shadow-sm space-y-3"
                >
                  {/* Fila superior: ID + Tipo + Estado + Precio */}
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span className="text-xs font-black text-zinc-950 dark:text-white tabular-nums">
                          {formatOrderCode(order.orderNumber)}
                        </span>
                        <span
                          className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                            takeaway
                              ? 'bg-violet-500/15 text-violet-700 dark:text-violet-300'
                              : 'bg-blue-500/12 text-blue-700 dark:text-blue-300'
                          }`}
                        >
                          {takeaway ? 'Para llevar' : 'Delivery'}
                        </span>
                        <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${statusMeta.pillClass}`}>
                          {statusMeta.text}
                        </span>
                      </div>
                      <h3 className="text-sm font-bold text-zinc-950 dark:text-white truncate mt-1">
                        {order.customerName}
                      </h3>
                      <p className="text-xs text-zinc-500 dark:text-zinc-400 truncate flex items-center gap-1 mt-0.5">
                        <MapPin className="w-3 h-3 text-rose-500 shrink-0" />
                        <span className="truncate">
                          {takeaway ? `Recojo en ${orderBranch}` : order.deliveryAddress || 'Sin dirección'}
                        </span>
                      </p>
                    </div>

                    <div className="text-right shrink-0">
                      <p className="text-sm font-black text-zinc-950 dark:text-white tabular-nums">
                        S/ {order.total.toFixed(2)}
                      </p>
                      <span
                        className={`inline-flex items-center gap-1 mt-1 px-2 py-0.5 rounded-full text-[10px] font-bold ${pay.cls}`}
                      >
                        <PayIcon className="w-3 h-3" />
                        {pay.label}
                      </span>
                    </div>
                  </div>

                  {/* Barra visual de progreso en tiempo real (estilo Imagen 3) */}
                  {order.status !== 'entregado' && (
                    <div className="pt-1">
                      <div className="flex items-center justify-between gap-1">
                        {(['Recibido', 'Cocina', 'Horno', 'Listo'] as const).map((stepLabel, idx) => {
                          const completed = idx < progressIdx;
                          const current = idx === progressIdx;
                          return (
                            <React.Fragment key={stepLabel}>
                              <div className="flex flex-col items-center gap-1 shrink-0">
                                <div
                                  className={`w-5 h-5 rounded-full flex items-center justify-center text-[10px] font-bold transition-colors ${
                                    completed
                                      ? 'bg-emerald-500 text-white'
                                      : current
                                        ? isReadyToPick
                                          ? 'bg-emerald-500 text-white ring-4 ring-emerald-500/20'
                                          : 'bg-orange-500 text-white ring-4 ring-orange-500/20'
                                        : 'bg-zinc-200 dark:bg-zinc-800 text-zinc-400'
                                  }`}
                                >
                                  {completed || (current && isReadyToPick) ? (
                                    <Check className="w-3 h-3" />
                                  ) : (
                                    <span className="w-1.5 h-1.5 rounded-full bg-current" />
                                  )}
                                </div>
                                <span
                                  className={`text-[10px] font-semibold ${
                                    current
                                      ? 'text-zinc-900 dark:text-white'
                                      : 'text-zinc-400 dark:text-zinc-500'
                                  }`}
                                >
                                  {stepLabel}
                                </span>
                              </div>
                              {idx < 3 && (
                                <div
                                  className={`flex-1 h-[2px] -mt-4 rounded-full ${
                                    idx < progressIdx
                                      ? 'bg-emerald-500'
                                      : 'bg-zinc-200 dark:bg-zinc-800'
                                  }`}
                                />
                              )}
                            </React.Fragment>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  {/* Pie de tarjeta: sucursal + tiempo + botón Recoger Pedido si está listo */}
                  <div className="flex items-center justify-between gap-2 pt-1 border-t border-zinc-100 dark:border-zinc-800/80 text-[11px] text-zinc-500">
                    <span className="truncate">{orderBranch}</span>
                    <span className="inline-flex items-center gap-1 font-semibold tabular-nums shrink-0">
                      <Clock className="w-3 h-3" /> {elapsedLabel}
                    </span>
                  </div>

                  {order.status !== 'entregado' && (
                    isReadyToPick ? (
                      <button
                        type="button"
                        onClick={() => handleTakeOrder(order)}
                        className="w-full min-h-[46px] py-2.5 px-4 rounded-2xl bg-emerald-600 hover:bg-emerald-500 text-white text-sm font-bold flex items-center justify-center gap-2 shadow-md shadow-emerald-600/20 active:scale-[0.97] transition-transform cursor-pointer whitespace-nowrap"
                      >
                        <PackageCheck className="w-4 h-4 shrink-0" />
                        <span>Recoger Pedido</span>
                      </button>
                    ) : order.status === 'en_ruta' && order.assignedDriverId === currentUser.id ? (
                      <button
                        type="button"
                        onClick={() => {
                          setSelectedActiveOrderId(order.id);
                          setShowPickupBoard(false);
                        }}
                        className="w-full min-h-[46px] py-2.5 px-4 rounded-2xl bg-blue-600 hover:bg-blue-500 text-white text-sm font-bold flex items-center justify-center gap-2 shadow-md shadow-blue-600/20 active:scale-[0.97] transition-transform cursor-pointer whitespace-nowrap"
                      >
                        <Bike className="w-4 h-4 shrink-0" />
                        <span>En tu ruta · Ver mapa</span>
                      </button>
                    ) : order.status === 'en_ruta' && order.assignedDriverId ? (
                      <button
                        type="button"
                        disabled
                        className="w-full min-h-[46px] py-2.5 px-4 rounded-2xl bg-zinc-200/90 dark:bg-zinc-800 text-zinc-500 dark:text-zinc-400 text-xs font-bold flex items-center justify-center gap-2 cursor-not-allowed whitespace-nowrap"
                      >
                        <Bike className="w-4 h-4 shrink-0" />
                        <span className="truncate">
                          En ruta · {order.assignedDriverName || 'Otro motorizado'}
                        </span>
                      </button>
                    ) : (
                      <button
                        type="button"
                        disabled
                        className="w-full min-h-[46px] py-2.5 px-4 rounded-2xl bg-zinc-200/90 dark:bg-zinc-800 text-zinc-500 dark:text-zinc-400 text-xs sm:text-sm font-bold flex items-center justify-center gap-2 cursor-not-allowed whitespace-nowrap"
                      >
                        <Clock className="w-4 h-4 shrink-0" />
                        <span>Recoger Pedido · Esperando listo</span>
                      </button>
                    )
                  )}

                  {order.status === 'entregado' && order.deliveryProofPhoto && (
                    <button
                      type="button"
                      onClick={() =>
                        setLightboxState({
                          isOpen: true,
                          imageUrl: order.deliveryProofPhoto!,
                          title: `Entrega ${formatOrderCode(order.orderNumber)}`,
                          subtitle: order.customerName,
                        })
                      }
                      className="w-full py-2 rounded-xl bg-zinc-100 dark:bg-zinc-800 text-xs font-bold text-zinc-700 dark:text-zinc-200 active:scale-[0.98] transition-transform cursor-pointer"
                    >
                      Ver evidencia fotográfica
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>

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
