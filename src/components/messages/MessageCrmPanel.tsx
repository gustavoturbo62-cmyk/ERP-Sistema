import React, { useEffect, useMemo, useState } from 'react';
import { useSettings } from '../../context/SettingsContext';
import { useOrderCatalog } from '../../context/OrderCatalogContext';
import { useBenefits } from '../../context/BenefitsContext';
import { LoyaltyCardView } from '../benefits/LoyaltyCardView';
import { InboxOrderBuilderModal } from '../inbox/InboxOrderBuilderModal';
import { useRBAC } from '../../context/RBACContext';
import { Order, OrderStatus } from '../../types/catalog';
import { InboxNoteItem, InboxTagItem, WhatsAppAiMeta, WhatsAppFlowSession } from '../../types/whatsapp';
import { getAuthHeaders } from '../../utils/diskPersistence';
import {
  buildWhatsAppEndpoint,
  createDefaultAiAgentConfig,
  loadInboxNotes,
  loadInboxTags,
  loadWhatsAppConfig,
  saveInboxNotes,
  saveInboxTags,
  saveWhatsAppConfig,
} from '../../utils/whatsappService';
import {
  Bot,
  Brain,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  CreditCard,
  Crown,
  Gift,
  MapPin,
  Minus,
  Package,
  Plus,
  Receipt,
  Send,
  ShoppingBag,
  Sparkles,
  StickyNote,
  Tag,
  Trash2,
  UserCheck,
  UserPlus,
  UtensilsCrossed,
  X,
} from 'lucide-react';

export interface CrmConversationSummary {
  id: string;
  channel: 'whatsapp' | 'facebook' | 'instagram';
  contactName: string;
  contactPhone: string;
  contactSubtitle: string;
  tags?: string[];
  botEnabled?: boolean;
  aiMeta?: WhatsAppAiMeta | null;
  flowSession?: WhatsAppFlowSession | null;
  lastHandoffSummary?: string;
  messages: Array<{
    id: string;
    sender: 'customer' | 'agent';
    text?: string;
    timestamp: string;
    mediaType?: 'image' | 'video' | 'audio' | 'document' | 'location' | 'sticker';
    mediaFilename?: string;
    location?: {
      latitude: number;
      longitude: number;
      name?: string;
      address?: string;
    };
  }>;
}

interface MessageCrmPanelProps {
  conversation: CrmConversationSummary;
  onClose: () => void;
  onUpdateTags: (nextTags: string[]) => void;
  onToggleBotEnabled: (enabled: boolean) => void;
  onInsertSuggestedReply: (text: string) => void;
  onSendChatMessage?: (text: string) => void;
  /** Envía un botón nativo cta_url (se abre dentro de WhatsApp, sin enlaces sueltos). */
  onSendCtaMessage?: (text: string, ctaLabel: string, ctaUrl: string) => void;
}

type CrmTabId = 'orders' | 'tags_notes' | 'bot';

const ORDER_STATUS_OPTIONS: Array<{ value: OrderStatus; label: string; color: string }> = [
  { value: 'recibido', label: 'Recibido', color: '#3B82F6' },
  { value: 'en_cocina', label: 'En cocina', color: '#F59E0B' },
  { value: 'en_horno', label: 'En horno', color: '#F97316' },
  { value: 'listo', label: 'Listo', color: '#10B981' },
  { value: 'en_ruta', label: 'En ruta', color: '#8B5CF6' },
  { value: 'entregado', label: 'Entregado', color: '#059669' },
  { value: 'cancelado', label: 'Cancelado', color: '#EF4444' },
];

const TAG_PALETTE = ['#6366F1', '#10B981', '#F59E0B', '#EF4444', '#EC4899', '#0EA5E9', '#8B5CF6'];

function normalizeDigits(raw?: string): string {
  return String(raw || '').replace(/\D+/g, '');
}

function analyzeConversationForBot(
  conv: CrmConversationSummary,
  linkedOrdersCount: number,
  totalSpent: number,
  isRegistered: boolean
) {
  const customerMsgs = conv.messages.filter((m) => m.sender === 'customer');
  const fullText = customerMsgs.map((m) => m.text || '').join(' ').toLowerCase();

  let intent = 'Consulta general';
  let confidence = 74;
  if (/pizza|familiar|mediana|pedir|pedido|borde|combo|ordenar/.test(fullText)) {
    intent = 'Intención de pedido / compra';
    confidence = 94;
  } else if (/promo|2x1|descuento|carta|pdf|precio|cuanto/.test(fullText)) {
    intent = 'Consulta de promociones y carta';
    confidence = 91;
  } else if (/envio|delivery|miraflores|direccion|llegar|ubicacion/.test(fullText)) {
    intent = 'Consulta de delivery y cobertura';
    confidence = 89;
  }

  const entities: Array<{ label: string; value: string }> = [];
  if (/pepperoni/.test(fullText)) entities.push({ label: 'Producto', value: 'Pizza Pepperoni' });
  if (/americana/.test(fullText)) entities.push({ label: 'Producto', value: 'Pizza Americana' });
  if (/masa madre/.test(fullText)) entities.push({ label: 'Preferencia', value: 'Masa madre' });
  if (/borde de queso/.test(fullText)) entities.push({ label: 'Extra', value: 'Borde de queso' });
  if (/2x1|promo/.test(fullText)) entities.push({ label: 'Interés', value: 'Promociones / 2x1' });

  const locMsg = conv.messages.find((m) => m.mediaType === 'location' && m.location);
  if (locMsg?.location) {
    entities.push({
      label: 'Ubicación GPS',
      value: locMsg.location.address || locMsg.location.name || `${locMsg.location.latitude}, ${locMsg.location.longitude}`,
    });
  }
  const hasAudio = conv.messages.some((m) => m.mediaType === 'audio');
  if (hasAudio) entities.push({ label: 'Audio', value: 'Nota de voz recibida' });
  const hasDoc = conv.messages.some((m) => m.mediaType === 'document');
  if (hasDoc) entities.push({ label: 'Documento', value: 'Archivo compartido en chat' });
  const timeMatch = fullText.match(/\b(\d{1,2}:\d{2}\s*(?:am|pm)?)\b/i);
  if (timeMatch) entities.push({ label: 'Hora solicitada', value: timeMatch[1] });

  const suggestedReply =
    intent === 'Intención de pedido / compra'
      ? `¡Perfecto ${conv.contactName.split(' ')[0]}! Confirmamos tu pedido${
          locMsg?.location ? ` con envío a ${locMsg.location.name || 'tu ubicación'}` : ''
        }. ¿Deseas pagar con Yape/Plin, tarjeta o efectivo?`
      : intent === 'Consulta de promociones y carta'
      ? `¡Hola ${conv.contactName.split(' ')[0]}! Nuestras promociones están vigentes hoy para salón, recojo y delivery. ¿Te gustaría reservar o confirmar tu pedido ahora?`
      : `¡Hola ${conv.contactName.split(' ')[0]}! Sí contamos con cobertura activa en tu zona (25-30 min). Dime qué te gustaría ordenar y lo procesamos al instante.`;

  return {
    intent,
    confidence,
    entities,
    suggestedReply,
    crmSignals: [
      isRegistered ? 'Cliente registrado en CRM' : 'Cliente nuevo (sin ficha CRM)',
      `${linkedOrdersCount} pedido(s) previos · S/ ${totalSpent.toFixed(2)}`,
      conv.tags && conv.tags.length > 0
        ? `Etiquetas: ${conv.tags.join(', ')}`
        : 'Sin etiquetas asignadas',
    ],
  };
}

export const MessageCrmPanel: React.FC<MessageCrmPanelProps> = ({
  conversation,
  onClose,
  onUpdateTags,
  onToggleBotEnabled,
  onInsertSuggestedReply,
  onSendChatMessage,
  onSendCtaMessage,
}) => {
  const { customization, activeTenant, dispatchToast } = useSettings();
  const { products, customers, orders, createOrder, upsertCustomer, adjustCustomerPoints, updateOrderStatus, markOrderPaid } = useOrderCatalog();
  const { pointsConfig, rewards } = useBenefits();
  const { currentUser } = useRBAC();

  const [activeTab, setActiveTab] = useState<CrmTabId>('orders');
  const [orderBuilderOpen, setOrderBuilderOpen] = useState(false);

  /** URL de la Carta Webview igual que la Bandeja anterior: /carta?branch=...&phone=... */
  const buildCartaWebviewUrl = () => {
    const waCfg = loadWhatsAppConfig();
    const base = String(
      waCfg.storefrontBaseUrl || (typeof window !== 'undefined' ? window.location.origin : '')
    ).replace(/\/+$/, '');
    return `${base}/carta?branch=${encodeURIComponent(activeTenant.id)}&phone=${encodeURIComponent(
      conversation.contactPhone || ''
    )}`;
  };

  // --- TAB 1: PEDIDOS & REGISTRO CLIENTE ---
  const matchedCustomer = useMemo(() => {
    const convDigits = normalizeDigits(conversation.contactPhone);
    const convName = conversation.contactName.trim().toLowerCase();
    return (
      customers.find((c) => {
        const cDigits = normalizeDigits(c.whatsapp);
        if (convDigits.length >= 7 && cDigits.length >= 7 && (cDigits.endsWith(convDigits.slice(-9)) || convDigits.endsWith(cDigits.slice(-9)))) {
          return true;
        }
        return c.fullName.trim().toLowerCase() === convName;
      }) || null
    );
  }, [customers, conversation.contactPhone, conversation.contactName]);

  const [showRegisterForm, setShowRegisterForm] = useState(false);
  const [formFullName, setFormFullName] = useState(conversation.contactName);
  const [formPhone, setFormPhone] = useState(conversation.contactPhone);
  const [formDni, setFormDni] = useState('');
  const [formEmail, setFormEmail] = useState('');
  const [formAddress, setFormAddress] = useState('');
  const [formReference, setFormReference] = useState('');
  const [expandedOrderId, setExpandedOrderId] = useState<string | null>(null);

  // Pedidos locales de demo en caso no existan pedidos reales aún para el chat de prueba
  const [localDemoOrders, setLocalDemoOrders] = useState<Record<string, Order[]>>({});

  const linkedErpOrders = useMemo(() => {
    const convDigits = normalizeDigits(conversation.contactPhone);
    const convName = conversation.contactName.trim().toLowerCase();
    return orders.filter((o) => {
      if (matchedCustomer && o.customerId && o.customerId === matchedCustomer.id) return true;
      const oDigits = normalizeDigits(o.customerPhone);
      if (convDigits.length >= 7 && oDigits.length >= 7 && (oDigits.endsWith(convDigits.slice(-9)) || convDigits.endsWith(oDigits.slice(-9)))) {
        return true;
      }
      return o.customerName.trim().toLowerCase() === convName;
    });
  }, [orders, matchedCustomer, conversation.contactPhone, conversation.contactName]);

  const displayedOrders = useMemo(() => {
    const extras = localDemoOrders[conversation.id] || [];
    return [...extras, ...linkedErpOrders];
  }, [localDemoOrders, conversation.id, linkedErpOrders]);

  // --- WIDGET TARJETA DE FIDELIZACIÓN EN PANEL CRM (saldo centralizado del servidor) ---
  const loyaltyPhone9 = useMemo(() => {
    const candidates = [
      matchedCustomer?.whatsapp,
      displayedOrders.find((o) => o.customerPhone)?.customerPhone,
      conversation.channel === 'whatsapp' ? conversation.contactPhone : '',
    ];
    for (const raw of candidates) {
      const d = normalizeDigits(raw);
      if (d.length >= 9) return d.slice(-9);
    }
    return '';
  }, [matchedCustomer?.whatsapp, displayedOrders, conversation.channel, conversation.contactPhone]);

  const [crmServerPoints, setCrmServerPoints] = useState<number | null>(null);
  const [crmLoyaltyExpanded, setCrmLoyaltyExpanded] = useState(false);
  const [isAdjustingPoints, setIsAdjustingPoints] = useState(false);

  useEffect(() => {
    setCrmServerPoints(null);
    if (!loyaltyPhone9) return;
    let cancelled = false;
    const loadPoints = async () => {
      try {
        const waCfg = loadWhatsAppConfig();
        const url = buildWhatsAppEndpoint(
          waCfg.realtimeServerUrl,
          `/api/whatsapp/webview-customer?phone=${encodeURIComponent(loyaltyPhone9)}`
        );
        const resp = await fetch(url, { cache: 'no-store' });
        if (!resp.ok || cancelled) return;
        const data = await resp.json().catch(() => null);
        if (cancelled || !data?.ok) return;
        setCrmServerPoints(Math.max(0, Number(data.customer?.points ?? 0)));
      } catch {
        // fallback al saldo local del CRM
      }
    };
    void loadPoints();
    return () => {
      cancelled = true;
    };
  }, [loyaltyPhone9, conversation.id]);

  const crmLoyaltyPoints =
    crmServerPoints !== null ? crmServerPoints : Math.max(0, Number(matchedCustomer?.loyaltyPoints || 0));
  const crmLoyaltyGoal = Math.max(1, Number(pointsConfig?.stampsPerCardGoal || 8));
  const crmLoyaltyEnabled = Boolean(pointsConfig?.enabled && pointsConfig?.status !== 'paused');
  const crmRedeemableCount = useMemo(
    () => (rewards || []).filter((r) => r.isActive !== false && crmLoyaltyPoints >= r.pointsCost).length,
    [rewards, crmLoyaltyPoints]
  );

  const handleCrmAdjustPoints = async (delta: number) => {
    if (!loyaltyPhone9 || isAdjustingPoints) {
      if (!loyaltyPhone9) {
        dispatchToast(
          'Falta número de WhatsApp',
          'Registra primero el teléfono/WhatsApp del cliente en el CRM para acreditar sellos.',
          'warning'
        );
      }
      return;
    }
    setIsAdjustingPoints(true);
    try {
      const waCfg = loadWhatsAppConfig();
      const endpoint = buildWhatsAppEndpoint(waCfg.realtimeServerUrl, '/api/whatsapp/loyalty/adjust');
      const resp = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...getAuthHeaders() },
        body: JSON.stringify({
          phone: loyaltyPhone9,
          delta,
          customerName: matchedCustomer?.fullName || conversation.contactName,
        }),
      });
      const data = await resp.json().catch(() => null);
      if (resp.ok && data?.ok && typeof data.points === 'number') {
        setCrmServerPoints(data.points);
        if (matchedCustomer?.id) {
          adjustCustomerPoints(matchedCustomer.id, delta);
        }
        dispatchToast(
          delta > 0 ? 'Sello acreditado' : 'Sello descontado',
          `Nuevo saldo para ${loyaltyPhone9}: ${data.points}/${crmLoyaltyGoal} sellos.`,
          'success'
        );
      } else {
        dispatchToast(
          'No se pudo actualizar',
          data?.error || 'Verifica la conexión con el servidor en tiempo real.',
          'error'
        );
      }
    } catch {
      dispatchToast('Error de red', 'No se pudo conectar al servidor para ajustar sellos.', 'error');
    } finally {
      setIsAdjustingPoints(false);
    }
  };

  const orderStats = useMemo(() => {
    const valid = displayedOrders.filter((o) => o.status !== 'cancelado');
    const totalSpent = valid.reduce((sum, o) => sum + (Number(o.total) || 0), 0);
    const pendingPay = valid.filter((o) => o.paymentStatus === 'pendiente').length;
    return {
      count: valid.length,
      totalSpent,
      pendingPay,
      avgTicket: valid.length > 0 ? totalSpent / valid.length : 0,
    };
  }, [displayedOrders]);

  const openCustomerForm = () => {
    setFormFullName(matchedCustomer?.fullName || conversation.contactName);
    setFormPhone(matchedCustomer?.whatsapp || conversation.contactPhone);
    setFormDni(matchedCustomer?.dni || '');
    setFormEmail(matchedCustomer?.email || '');
    setFormAddress(matchedCustomer?.address || '');
    setFormReference(matchedCustomer?.reference || '');
    setShowRegisterForm(true);
  };

  const handleSaveCustomer = (e: React.FormEvent) => {
    e.preventDefault();
    if (!formFullName.trim()) return;
    upsertCustomer({
      id: matchedCustomer?.id,
      fullName: formFullName.trim(),
      whatsapp: formPhone.trim() || conversation.contactPhone,
      dni: formDni.trim(),
      email: formEmail.trim(),
      address: formAddress.trim(),
      reference: formReference.trim(),
      tenantId: activeTenant.id,
      loyaltyPoints: matchedCustomer?.loyaltyPoints ?? 0,
    });
    setShowRegisterForm(false);
    dispatchToast(
      matchedCustomer ? 'Cliente actualizado' : 'Cliente registrado en CRM',
      `${formFullName.trim()} vinculado a esta conversación.`,
      'success'
    );
  };

  const handleCreateDemoLinkedOrder = () => {
    const id = `demo-ord-${Date.now()}`;
    const num = `#MSG-${Math.floor(1000 + Math.random() * 9000)}`;
    const demo: Order = {
      id,
      orderNumber: num,
      channel: 'online',
      tenantId: activeTenant.id,
      customerId: matchedCustomer?.id,
      customerName: matchedCustomer?.fullName || conversation.contactName,
      customerPhone: matchedCustomer?.whatsapp || conversation.contactPhone,
      deliveryAddress: matchedCustomer?.address || 'Av. José Larco 450, Miraflores',
      paymentMethod: 'yape_plin',
      paymentStatus: 'pendiente',
      items: [
        {
          itemId: `item-${Date.now()}-1`,
          productId: 'p-1',
          productName: 'Pizza Familiar Mitad Pepperoni / Americana',
          productImage: '',
          quantity: 1,
          unitPrice: 54.9,
          totalPrice: 54.9,
          subOptions: [],
          extras: [],
        },
        {
          itemId: `item-${Date.now()}-2`,
          productId: 'p-2',
          productName: 'Gaseosa 1.5L',
          productImage: '',
          quantity: 1,
          unitPrice: 10.0,
          totalPrice: 10.0,
          subOptions: [],
          extras: [],
        },
      ],
      subtotal: 64.9,
      deliveryFee: 5.0,
      discount: 0,
      total: 69.9,
      status: 'recibido',
      createdAt: new Date().toISOString(),
      estimatedMinutes: 25,
    };
    setLocalDemoOrders((prev) => ({
      ...prev,
      [conversation.id]: [demo, ...(prev[conversation.id] || [])],
    }));
    dispatchToast('Pedido vinculado', `${num} agregado al historial del chat.`, 'success');
  };

  const handleOrderMarkPaid = (order: Order) => {
    if (order.id.startsWith('demo-ord-')) {
      setLocalDemoOrders((prev) => ({
        ...prev,
        [conversation.id]: (prev[conversation.id] || []).map((o) =>
          o.id === order.id ? { ...o, paymentStatus: 'pagado' } : o
        ),
      }));
    } else {
      markOrderPaid(order.id);
    }
    dispatchToast('Pedido marcado como pagado', `${order.orderNumber} actualizado.`, 'success');
  };

  const handleOrderStatusChange = (order: Order, nextStatus: OrderStatus) => {
    if (order.id.startsWith('demo-ord-')) {
      setLocalDemoOrders((prev) => ({
        ...prev,
        [conversation.id]: (prev[conversation.id] || []).map((o) =>
          o.id === order.id ? { ...o, status: nextStatus } : o
        ),
      }));
    } else {
      updateOrderStatus(order.id, nextStatus);
    }
    const label = ORDER_STATUS_OPTIONS.find((s) => s.value === nextStatus)?.label || nextStatus;
    dispatchToast('Estado actualizado', `${order.orderNumber} → ${label}`, 'info');
  };

  // --- TAB 2: ETIQUETAS Y NOTAS ---
  const [globalTags, setGlobalTags] = useState<InboxTagItem[]>(() => loadInboxTags());
  const [newTagName, setNewTagName] = useState('');
  const [newTagColor, setNewTagColor] = useState(TAG_PALETTE[0]);

  const [allNotes, setAllNotes] = useState<InboxNoteItem[]>(() => loadInboxNotes());
  const [noteDraft, setNoteDraft] = useState('');

  const convTags = conversation.tags || [];
  const convNotes = useMemo(
    () => allNotes.filter((n) => n.conversationId === conversation.id),
    [allNotes, conversation.id]
  );

  const handleToggleTag = (tagName: string) => {
    const exists = convTags.includes(tagName);
    const next = exists ? convTags.filter((t) => t !== tagName) : [...convTags, tagName];
    onUpdateTags(next);
  };

  const handleCreateTag = (e: React.FormEvent) => {
    e.preventDefault();
    const clean = newTagName.trim();
    if (!clean) return;
    if (!globalTags.some((t) => t.name.toLowerCase() === clean.toLowerCase())) {
      const nextTags: InboxTagItem[] = [
        ...globalTags,
        { id: `tag_${Date.now()}`, name: clean, color: newTagColor },
      ];
      setGlobalTags(nextTags);
      saveInboxTags(nextTags);
    }
    if (!convTags.includes(clean)) {
      onUpdateTags([...convTags, clean]);
    }
    setNewTagName('');
  };

  const handleAddNote = (e: React.FormEvent) => {
    e.preventDefault();
    const text = noteDraft.trim();
    if (!text) return;
    const item: InboxNoteItem = {
      id: `note_${Date.now()}`,
      conversationId: conversation.id,
      authorName: currentUser?.name || 'Asesor',
      content: text,
      color: '#F59E0B',
      createdAt: new Date().toISOString(),
    };
    const next = [item, ...allNotes];
    setAllNotes(next);
    saveInboxNotes(next);
    setNoteDraft('');
  };

  const handleDeleteNote = (noteId: string) => {
    const next = allNotes.filter((n) => n.id !== noteId);
    setAllNotes(next);
    saveInboxNotes(next);
  };

  // --- TAB 3: BOT (CONOCIMIENTO EN TIEMPO REAL) ---
  const [waConfig, setWaConfig] = useState(() => loadWhatsAppConfig());
  const [knowledgeInput, setKnowledgeInput] = useState('');

  const botAnalysis = useMemo(
    () =>
      analyzeConversationForBot(
        conversation,
        orderStats.count,
        orderStats.totalSpent,
        Boolean(matchedCustomer)
      ),
    [conversation, orderStats.count, orderStats.totalSpent, matchedCustomer]
  );

  const botActive = conversation.botEnabled !== false;

  const handleSaveBotKnowledge = (e: React.FormEvent) => {
    e.preventDefault();
    const rule = knowledgeInput.trim();
    if (!rule) return;
    const baseAi = waConfig.aiAgent ?? createDefaultAiAgentConfig();
    const currentText = baseAi.customInstructions || '';
    const nextKnowledge = currentText ? `${currentText}\n• ${rule}` : `• ${rule}`;
    const updated = saveWhatsAppConfig({
      ...waConfig,
      aiAgent: {
        ...baseAi,
        customInstructions: nextKnowledge,
      },
    });
    setWaConfig(updated);
    setKnowledgeInput('');
    dispatchToast(
      'Conocimiento del BOT actualizado',
      'La nueva regla se aplicará a futuras respuestas automáticas.',
      'success'
    );
  };

  return (
    <div className="flex flex-col h-full min-h-0 bg-white dark:bg-zinc-950 border-l border-zinc-200/80 dark:border-zinc-800/80">
      {/* Cabecera del Panel CRM */}
      <div className="shrink-0 px-3.5 py-3 border-b border-zinc-200/80 dark:border-zinc-800 flex items-center justify-between gap-2">
        <div className="min-w-0">
          <h3 className="text-xs font-bold uppercase tracking-wider text-zinc-900 dark:text-white truncate">
            Panel CRM
          </h3>
          <p className="text-[11px] text-zinc-500 dark:text-zinc-400 truncate">
            {conversation.contactName}
          </p>
        </div>
        <button
          type="button"
          onClick={onClose}
          className="p-1.5 rounded-lg text-zinc-400 hover:text-zinc-900 dark:hover:text-white hover:bg-zinc-100 dark:hover:bg-zinc-800 transition-colors shrink-0"
          aria-label="Cerrar panel CRM"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {/* 3 Pestañas: Pedidos | Etiquetas y Notas | BOT */}
      <div className="shrink-0 p-2 border-b border-zinc-200/70 dark:border-zinc-800/80 bg-zinc-50/70 dark:bg-zinc-900/50">
        <div className="grid grid-cols-3 gap-1 p-1 rounded-xl bg-zinc-200/65 dark:bg-zinc-800/80">
          {(
            [
              { id: 'orders', label: 'Pedidos', icon: ShoppingBag },
              { id: 'tags_notes', label: 'Etiquetas', icon: Tag },
              { id: 'bot', label: 'BOT', icon: Bot },
            ] as const
          ).map((t) => {
            const Icon = t.icon;
            const active = activeTab === t.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => setActiveTab(t.id)}
                className={`py-1.5 px-2 rounded-lg text-[11px] font-semibold flex items-center justify-center gap-1.5 transition-all whitespace-nowrap ${
                  active
                    ? 'bg-white dark:bg-zinc-900 text-zinc-950 dark:text-white shadow-xs'
                    : 'text-zinc-500 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-200'
                }`}
              >
                <Icon className="w-3.5 h-3.5 shrink-0" />
                <span>{t.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Contenido de cada pestaña */}
      <div className="flex-1 overflow-y-auto overscroll-contain p-3.5 space-y-4">
        {/* ============================================================
         * PESTAÑA 1: PEDIDOS Y REGISTRO DEL CLIENTE
         * ============================================================ */}
        {activeTab === 'orders' && (
          <>
            {/* Ficha / Registro de Cliente */}
            <div className="rounded-2xl border border-zinc-200/85 dark:border-zinc-800 bg-zinc-50/70 dark:bg-zinc-900/60 p-3.5 space-y-3">
              <div className="flex items-start justify-between gap-2">
                <div className="flex items-center gap-2.5 min-w-0">
                  <div
                    className="w-9 h-9 rounded-xl flex items-center justify-center text-white shrink-0"
                    style={{ backgroundColor: matchedCustomer ? '#10B981' : customization.primaryColor }}
                  >
                    {matchedCustomer ? (
                      <UserCheck className="w-4 h-4" />
                    ) : (
                      <UserPlus className="w-4 h-4" />
                    )}
                  </div>
                  <div className="min-w-0">
                    <p className="text-xs font-bold text-zinc-950 dark:text-white truncate">
                      {matchedCustomer ? matchedCustomer.fullName : conversation.contactName}
                    </p>
                    <p className="text-[11px] text-zinc-500 dark:text-zinc-400 truncate">
                      {matchedCustomer ? 'Cliente registrado en CRM' : 'Aún no registrado en CRM'}
                    </p>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => (showRegisterForm ? setShowRegisterForm(false) : openCustomerForm())}
                  className="px-2.5 py-1 rounded-lg text-[11px] font-semibold bg-white dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-700 whitespace-nowrap shrink-0"
                >
                  {showRegisterForm ? 'Cerrar' : matchedCustomer ? 'Editar' : 'Registrar'}
                </button>
              </div>

              {matchedCustomer && !showRegisterForm && (
                <div className="text-[11px] text-zinc-600 dark:text-zinc-300 space-y-1 pt-2 border-t border-zinc-200/70 dark:border-zinc-800">
                  {matchedCustomer.whatsapp && <p>Tel: {matchedCustomer.whatsapp}</p>}
                  {matchedCustomer.dni && <p>DNI/RUC: {matchedCustomer.dni}</p>}
                  {matchedCustomer.address && (
                    <p className="flex items-start gap-1">
                      <MapPin className="w-3 h-3 mt-0.5 shrink-0 text-zinc-400" />
                      <span>{matchedCustomer.address}</span>
                    </p>
                  )}
                </div>
              )}

              {showRegisterForm && (
                <form onSubmit={handleSaveCustomer} className="space-y-2.5 pt-2 border-t border-zinc-200/70 dark:border-zinc-800">
                  <input
                    type="text"
                    required
                    value={formFullName}
                    onChange={(e) => setFormFullName(e.target.value)}
                    placeholder="Nombre completo *"
                    className="w-full px-3 py-1.5 rounded-xl bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-700 text-xs text-zinc-900 dark:text-white focus:outline-none"
                  />
                  <div className="grid grid-cols-2 gap-2">
                    <input
                      type="text"
                      value={formPhone}
                      onChange={(e) => setFormPhone(e.target.value)}
                      placeholder="Teléfono / WA"
                      className="w-full px-3 py-1.5 rounded-xl bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-700 text-xs text-zinc-900 dark:text-white focus:outline-none"
                    />
                    <input
                      type="text"
                      value={formDni}
                      onChange={(e) => setFormDni(e.target.value)}
                      placeholder="DNI / RUC"
                      className="w-full px-3 py-1.5 rounded-xl bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-700 text-xs text-zinc-900 dark:text-white focus:outline-none"
                    />
                  </div>
                  <input
                    type="email"
                    value={formEmail}
                    onChange={(e) => setFormEmail(e.target.value)}
                    placeholder="Correo electrónico"
                    className="w-full px-3 py-1.5 rounded-xl bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-700 text-xs text-zinc-900 dark:text-white focus:outline-none"
                  />
                  <input
                    type="text"
                    value={formAddress}
                    onChange={(e) => setFormAddress(e.target.value)}
                    placeholder="Dirección de entrega"
                    className="w-full px-3 py-1.5 rounded-xl bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-700 text-xs text-zinc-900 dark:text-white focus:outline-none"
                  />
                  <input
                    type="text"
                    value={formReference}
                    onChange={(e) => setFormReference(e.target.value)}
                    placeholder="Referencia (opcional)"
                    className="w-full px-3 py-1.5 rounded-xl bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-700 text-xs text-zinc-900 dark:text-white focus:outline-none"
                  />
                  <button
                    type="submit"
                    className="w-full py-2 rounded-xl text-xs font-semibold text-white shadow-xs hover:opacity-95 whitespace-nowrap"
                    style={{ backgroundColor: customization.primaryColor }}
                  >
                    {matchedCustomer ? 'Guardar Cambios' : 'Registrar Cliente'}
                  </button>
                </form>
              )}
            </div>

            {/* Cards KPI: Cuánto gastó + Cuántos pedidos hizo */}
            <div className="grid grid-cols-2 gap-2.5">
              <div className="rounded-2xl border border-zinc-200/85 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-3 shadow-xs">
                <p className="text-[10px] font-semibold uppercase tracking-wider text-zinc-400">
                  Total gastado
                </p>
                <p className="text-lg font-extrabold text-zinc-950 dark:text-white tabular-nums mt-1">
                  S/ {orderStats.totalSpent.toFixed(2)}
                </p>
                <p className="text-[10px] text-zinc-500 dark:text-zinc-400 mt-0.5 tabular-nums">
                  Ticket prom: S/ {orderStats.avgTicket.toFixed(2)}
                </p>
              </div>

              <div className="rounded-2xl border border-zinc-200/85 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-3 shadow-xs">
                <p className="text-[10px] font-semibold uppercase tracking-wider text-zinc-400">
                  Pedidos hechos
                </p>
                <p className="text-lg font-extrabold text-zinc-950 dark:text-white tabular-nums mt-1">
                  {orderStats.count}
                </p>
                <p className="text-[10px] text-zinc-500 dark:text-zinc-400 mt-0.5">
                  {orderStats.pendingPay > 0
                    ? `${orderStats.pendingPay} por cobrar`
                    : 'Todo al día'}
                </p>
              </div>
            </div>

            {/* Widget Compacto: Tarjeta de Fidelización (saldo centralizado por WhatsApp) */}
            {crmLoyaltyEnabled && (
              <div className="rounded-2xl border border-amber-500/25 bg-white dark:bg-zinc-900 p-3 shadow-xs space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <div
                      style={{ backgroundColor: pointsConfig.cardAccentColor || '#f59e0b' }}
                      className="w-7 h-7 rounded-lg text-zinc-950 flex items-center justify-center shrink-0"
                    >
                      {crmLoyaltyPoints >= crmLoyaltyGoal ? (
                        <Gift className="w-3.5 h-3.5" />
                      ) : (
                        <Crown className="w-3.5 h-3.5" />
                      )}
                    </div>
                    <div className="min-w-0">
                      <p className="text-[11px] font-bold text-zinc-900 dark:text-white truncate">
                        {pointsConfig.cardTitle || 'Tarjeta de Fidelización'}
                      </p>
                      <p className="text-[10px] text-zinc-500 dark:text-zinc-400 truncate">
                        {loyaltyPhone9 ? `WA: ${loyaltyPhone9}` : 'Sin WhatsApp vinculado'}
                      </p>
                    </div>
                  </div>
                  <span
                    className={`px-2 py-0.5 rounded-full text-[11px] font-black tabular-nums whitespace-nowrap shrink-0 ${
                      crmLoyaltyPoints >= crmLoyaltyGoal
                        ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                        : 'bg-amber-500/15 text-amber-700 dark:text-amber-300'
                    }`}
                  >
                    {crmLoyaltyPoints}/{crmLoyaltyGoal}
                  </span>
                </div>

                {/* Barra de progreso de sellos */}
                <div className="h-1.5 rounded-full bg-zinc-100 dark:bg-zinc-800 overflow-hidden">
                  <div
                    className={`h-full rounded-full transition-all ${
                      crmLoyaltyPoints >= crmLoyaltyGoal ? 'bg-emerald-500' : 'bg-amber-500'
                    }`}
                    style={{
                      width: `${Math.min(100, Math.round((crmLoyaltyPoints / crmLoyaltyGoal) * 100))}%`,
                    }}
                  />
                </div>

                {/* Acciones rápidas: ver tarjeta visual, ajustar +1/-1 sello, avisar al cliente */}
                <div className="flex items-center justify-between gap-1.5 pt-0.5">
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      disabled={isAdjustingPoints || !loyaltyPhone9 || crmLoyaltyPoints <= 0}
                      onClick={() => void handleCrmAdjustPoints(-1)}
                      title="Quitar 1 sello"
                      className="h-7 w-7 rounded-lg border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-800 text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-700 flex items-center justify-center disabled:opacity-40 shrink-0"
                    >
                      <Minus className="w-3 h-3" />
                    </button>
                    <button
                      type="button"
                      disabled={isAdjustingPoints || !loyaltyPhone9}
                      onClick={() => void handleCrmAdjustPoints(1)}
                      title="Sumar 1 sello manual"
                      className="h-7 px-2 rounded-lg border border-amber-500/30 bg-amber-500/12 text-amber-700 dark:text-amber-300 hover:bg-amber-500/20 text-[10px] font-bold inline-flex items-center gap-1 disabled:opacity-40 whitespace-nowrap shrink-0"
                    >
                      <Plus className="w-3 h-3" />
                      <span>1 sello</span>
                    </button>
                  </div>

                  <div className="flex items-center gap-1">
                    {onInsertSuggestedReply && loyaltyPhone9 && (
                      <button
                        type="button"
                        onClick={() => {
                          const remaining = Math.max(0, crmLoyaltyGoal - crmLoyaltyPoints);
                          const msg =
                            crmLoyaltyPoints >= crmLoyaltyGoal
                              ? `🎉 ¡Felicidades! Ya completaste tu *${pointsConfig.cardTitle || 'Tarjeta de Fidelización'}* (${crmLoyaltyPoints}/${crmLoyaltyGoal} sellos). Puedes canjear tu premio directamente en tu próximo pedido desde nuestra carta.`
                              : `⭐ Llevas *${crmLoyaltyPoints} de ${crmLoyaltyGoal} sellos* en tu *${pointsConfig.cardTitle || 'Tarjeta de Fidelización'}*. ¡Solo te ${remaining === 1 ? 'falta 1 sello' : `faltan ${remaining} sellos`} para canjear tu premio!`;
                          onInsertSuggestedReply(msg);
                        }}
                        className="h-7 px-2 rounded-lg border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-800 text-zinc-700 dark:text-zinc-200 hover:bg-zinc-50 text-[10px] font-semibold whitespace-nowrap shrink-0"
                      >
                        Informar
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => setCrmLoyaltyExpanded((v) => !v)}
                      className="h-7 px-2 rounded-lg bg-zinc-900 dark:bg-white text-white dark:text-zinc-950 text-[10px] font-bold whitespace-nowrap shrink-0"
                    >
                      {crmLoyaltyExpanded ? 'Ocultar' : 'Ver tarjeta'}
                    </button>
                  </div>
                </div>

                {crmLoyaltyExpanded && (
                  <div className="pt-1.5 border-t border-zinc-100 dark:border-zinc-800">
                    <LoyaltyCardView
                      config={pointsConfig}
                      points={crmLoyaltyPoints}
                      rewardsCount={crmRedeemableCount}
                    />
                  </div>
                )}
              </div>
            )}

            {/* Pedidos Vinculados */}
            <div className="space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-bold text-zinc-900 dark:text-white flex items-center gap-1.5">
                  <Package className="w-3.5 h-3.5 text-zinc-400" />
                  Pedidos ({displayedOrders.length})
                </span>
                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => {
                      // Igual que la Bandeja anterior: botón nativo cta_url a /carta con sede y teléfono
                      const cartaUrl = buildCartaWebviewUrl();
                      if (onSendCtaMessage) {
                        onSendCtaMessage(
                          '📋 *Carta Express Interactiva*\nElige tus productos, tamaños y extras fácil desde tu celular tocando el botón de abajo 👇',
                          'Abrir Carta',
                          cartaUrl
                        );
                      } else if (onSendChatMessage) {
                        onSendChatMessage(`¡Hola! Puedes ver nuestra carta completa y hacer tu pedido aquí: ${cartaUrl}`);
                      } else {
                        onInsertSuggestedReply(`¡Hola! Puedes ver nuestra carta completa y hacer tu pedido aquí: ${cartaUrl}`);
                      }
                    }}
                    className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[10px] font-semibold bg-amber-500/12 text-amber-700 dark:text-amber-300 hover:bg-amber-500/20 whitespace-nowrap shrink-0"
                    title="Enviar botón Carta Webview (se abre dentro de WhatsApp)"
                  >
                    <UtensilsCrossed className="w-3 h-3" />
                    <span>Carta Webview</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setOrderBuilderOpen(true)}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[10px] font-semibold text-white shadow-xs hover:opacity-95 whitespace-nowrap shrink-0"
                    style={{ backgroundColor: customization.primaryColor }}
                    title="Crear pedido real y guardarlo en el módulo de Pedidos"
                  >
                    <Plus className="w-3 h-3" />
                    <span>Nuevo Pedido</span>
                  </button>
                </div>
              </div>

              {displayedOrders.length === 0 ? (
                <div className="rounded-2xl border border-dashed border-zinc-200 dark:border-zinc-800 p-5 text-center space-y-2">
                  <Receipt className="w-6 h-6 text-zinc-300 dark:text-zinc-600 mx-auto" />
                  <p className="text-xs text-zinc-500 dark:text-zinc-400">
                    Sin pedidos vinculados a este contacto todavía.
                  </p>
                </div>
              ) : (
                displayedOrders.map((order) => {
                  const isExpanded = expandedOrderId === order.id;
                  const statusMeta =
                    ORDER_STATUS_OPTIONS.find((s) => s.value === order.status) ||
                    ORDER_STATUS_OPTIONS[0];
                  const isPaid = order.paymentStatus === 'pagado';

                  return (
                    <div
                      key={order.id}
                      className="rounded-2xl border border-zinc-200/85 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-3 shadow-xs space-y-2.5"
                    >
                      {/* Cabecera del Pedido */}
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5">
                            <span className="text-xs font-bold text-zinc-950 dark:text-white">
                              {order.orderNumber}
                            </span>
                            <span
                              className={`px-1.5 py-0.5 rounded-full text-[9px] font-bold uppercase ${
                                isPaid
                                  ? 'bg-emerald-500/12 text-emerald-700 dark:text-emerald-400'
                                  : 'bg-amber-500/15 text-amber-700 dark:text-amber-400'
                              }`}
                            >
                              {isPaid ? 'Pagado' : 'Pendiente'}
                            </span>
                          </div>
                          <p className="text-[10px] text-zinc-400 mt-0.5 flex items-center gap-1">
                            <Clock className="w-3 h-3" />
                            {new Date(order.createdAt).toLocaleString([], {
                              day: '2-digit',
                              month: 'short',
                              hour: '2-digit',
                              minute: '2-digit',
                            })}
                          </p>
                        </div>

                        <span className="text-sm font-extrabold text-zinc-950 dark:text-white tabular-nums shrink-0">
                          S/ {Number(order.total || 0).toFixed(2)}
                        </span>
                      </div>

                      {/* Selector de Estado + Acciones */}
                      <div className="flex items-center gap-1.5">
                        <select
                          aria-label={`Estado del pedido ${order.orderNumber}`}
                          value={order.status}
                          onChange={(e) =>
                            handleOrderStatusChange(order, e.target.value as OrderStatus)
                          }
                          className="flex-1 min-w-0 px-2.5 py-1.5 rounded-xl bg-zinc-100 dark:bg-zinc-800 border border-zinc-200/70 dark:border-zinc-700 text-[11px] font-semibold text-zinc-800 dark:text-zinc-100 focus:outline-none"
                          style={{ borderLeftWidth: 3, borderLeftColor: statusMeta.color }}
                        >
                          {ORDER_STATUS_OPTIONS.map((st) => (
                            <option key={st.value} value={st.value}>
                              {st.label}
                            </option>
                          ))}
                        </select>

                        {!isPaid && (
                          <button
                            type="button"
                            onClick={() => handleOrderMarkPaid(order)}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-emerald-500 text-white text-[11px] font-semibold hover:bg-emerald-600 transition-colors whitespace-nowrap shrink-0"
                            title="Marcar pedido como pagado"
                          >
                            <CreditCard className="w-3 h-3" />
                            <span>Pagado</span>
                          </button>
                        )}

                        <button
                          type="button"
                          onClick={() =>
                            setExpandedOrderId((prev) => (prev === order.id ? null : order.id))
                          }
                          className="p-1.5 rounded-xl bg-zinc-100 dark:bg-zinc-800 text-zinc-600 dark:text-zinc-300 hover:bg-zinc-200 dark:hover:bg-zinc-700 shrink-0"
                          title="Ver detalle del pedido"
                          aria-label="Ver detalle del pedido"
                        >
                          {isExpanded ? (
                            <ChevronUp className="w-3.5 h-3.5" />
                          ) : (
                            <ChevronDown className="w-3.5 h-3.5" />
                          )}
                        </button>
                      </div>

                      {/* Detalle Expandible */}
                      {isExpanded && (
                        <div className="pt-2 border-t border-zinc-100 dark:border-zinc-800 space-y-1.5 text-[11px]">
                          {order.items.map((it) => (
                            <div
                              key={it.itemId}
                              className="flex items-start justify-between gap-2 text-zinc-700 dark:text-zinc-300"
                            >
                              <span className="min-w-0">
                                <strong>{it.quantity}×</strong> {it.productName}
                                {it.extras && it.extras.length > 0 && (
                                  <span className="block text-[10px] text-zinc-400">
                                    + {it.extras.map((ex) => ex.name).join(', ')}
                                  </span>
                                )}
                              </span>
                              <span className="tabular-nums font-semibold shrink-0">
                                S/ {Number(it.totalPrice || 0).toFixed(2)}
                              </span>
                            </div>
                          ))}
                          {order.deliveryAddress && (
                            <p className="text-[10px] text-zinc-400 pt-1 flex items-center gap-1">
                              <MapPin className="w-3 h-3 shrink-0" />
                              <span className="truncate">{order.deliveryAddress}</span>
                            </p>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })
              )}
            </div>
          </>
        )}

        {/* ============================================================
         * PESTAÑA 2: ETIQUETAS Y NOTAS
         * ============================================================ */}
        {activeTab === 'tags_notes' && (
          <>
            {/* Etiquetas */}
            <div className="space-y-2.5">
              <span className="text-xs font-bold text-zinc-900 dark:text-white flex items-center gap-1.5">
                <Tag className="w-3.5 h-3.5 text-zinc-400" />
                Etiquetas del chat
              </span>

              <div className="flex flex-wrap gap-1.5">
                {globalTags.map((tag) => {
                  const selected = convTags.includes(tag.name);
                  return (
                    <button
                      key={tag.id}
                      type="button"
                      onClick={() => handleToggleTag(tag.name)}
                      className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-semibold border transition-all ${
                        selected
                          ? 'text-white border-transparent shadow-xs'
                          : 'bg-zinc-50 dark:bg-zinc-900 text-zinc-700 dark:text-zinc-300 border-zinc-200 dark:border-zinc-700'
                      }`}
                      style={selected ? { backgroundColor: tag.color } : undefined}
                    >
                      <span
                        className="w-1.5 h-1.5 rounded-full"
                        style={{ backgroundColor: selected ? '#fff' : tag.color }}
                      />
                      <span>{tag.name}</span>
                      {selected && <Check className="w-3 h-3" />}
                    </button>
                  );
                })}
              </div>

              <form onSubmit={handleCreateTag} className="flex items-center gap-1.5 pt-1">
                <input
                  type="text"
                  value={newTagName}
                  onChange={(e) => setNewTagName(e.target.value)}
                  placeholder="Nueva etiqueta..."
                  className="flex-1 min-w-0 px-3 py-1.5 rounded-xl bg-zinc-100 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 text-xs text-zinc-900 dark:text-white focus:outline-none"
                />
                <div className="flex items-center gap-1 shrink-0">
                  {TAG_PALETTE.slice(0, 4).map((c) => (
                    <button
                      key={c}
                      type="button"
                      onClick={() => setNewTagColor(c)}
                      className={`w-4 h-4 rounded-full transition-transform ${
                        newTagColor === c ? 'scale-125 ring-2 ring-zinc-400' : ''
                      }`}
                      style={{ backgroundColor: c }}
                      aria-label={`Color ${c}`}
                    />
                  ))}
                </div>
                <button
                  type="submit"
                  className="p-1.5 rounded-xl text-white shrink-0"
                  style={{ backgroundColor: customization.primaryColor }}
                  aria-label="Crear etiqueta"
                >
                  <Plus className="w-4 h-4" />
                </button>
              </form>
            </div>

            {/* Notas Internas */}
            <div className="space-y-2.5 pt-3 border-t border-zinc-200/70 dark:border-zinc-800">
              <span className="text-xs font-bold text-zinc-900 dark:text-white flex items-center gap-1.5">
                <StickyNote className="w-3.5 h-3.5 text-amber-500" />
                Notas internas ({convNotes.length})
              </span>

              <form onSubmit={handleAddNote} className="space-y-2">
                <textarea
                  rows={2}
                  value={noteDraft}
                  onChange={(e) => setNoteDraft(e.target.value)}
                  placeholder="Escribe una nota interna visible solo para tu equipo..."
                  className="w-full px-3 py-2 rounded-xl bg-zinc-100 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 text-xs text-zinc-900 dark:text-white focus:outline-none resize-none"
                />
                <button
                  type="submit"
                  className="w-full py-1.5 rounded-xl text-xs font-semibold text-white hover:opacity-95 whitespace-nowrap"
                  style={{ backgroundColor: customization.primaryColor }}
                >
                  Guardar Nota
                </button>
              </form>

              <div className="space-y-2">
                {convNotes.length === 0 ? (
                  <p className="text-[11px] text-zinc-400 text-center py-3">
                    Aún no hay notas internas en este chat.
                  </p>
                ) : (
                  convNotes.map((note) => (
                    <div
                      key={note.id}
                      className="rounded-xl bg-amber-50/80 dark:bg-amber-950/25 border border-amber-200/70 dark:border-amber-900/50 p-2.5 space-y-1"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[10px] font-bold text-amber-800 dark:text-amber-300">
                          {note.authorName}
                        </span>
                        <div className="flex items-center gap-1.5">
                          <span className="text-[10px] text-amber-700/70 dark:text-amber-400/70">
                            {new Date(note.createdAt).toLocaleTimeString([], {
                              hour: '2-digit',
                              minute: '2-digit',
                            })}
                          </span>
                          <button
                            type="button"
                            onClick={() => handleDeleteNote(note.id)}
                            className="text-amber-700/60 hover:text-rose-500"
                            aria-label="Eliminar nota"
                          >
                            <Trash2 className="w-3 h-3" />
                          </button>
                        </div>
                      </div>
                      <p className="text-xs text-zinc-800 dark:text-zinc-200 leading-snug">
                        {note.content}
                      </p>
                    </div>
                  ))
                )}
              </div>
            </div>
          </>
        )}

        {/* ============================================================
         * PESTAÑA 3: BOT (CONOCIMIENTO EN TIEMPO REAL DEL CHAT)
         * ============================================================ */}
        {activeTab === 'bot' && (
          <>
            {/* Estado del Bot */}
            <div className="rounded-2xl border border-zinc-200/85 dark:border-zinc-800 bg-zinc-50/70 dark:bg-zinc-900/60 p-3 flex items-center justify-between gap-2">
              <div className="flex items-center gap-2.5 min-w-0">
                <span
                  className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${
                    botActive
                      ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400'
                      : 'bg-zinc-200 dark:bg-zinc-800 text-zinc-500'
                  }`}
                >
                  <Bot className="w-5 h-5" />
                </span>
                <div className="min-w-0">
                  <p className="text-xs font-bold text-zinc-950 dark:text-white">
                    {botActive ? 'BOT Activo en tiempo real' : 'BOT Pausado'}
                  </p>
                  <p className="text-[10px] text-zinc-500 dark:text-zinc-400 truncate">
                    Analizando {conversation.messages.length} mensajes del chat
                  </p>
                </div>
              </div>

              <button
                type="button"
                role="switch"
                aria-checked={botActive}
                onClick={() => onToggleBotEnabled(!botActive)}
                className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors ${
                  botActive ? 'bg-emerald-500' : 'bg-zinc-300 dark:bg-zinc-700'
                }`}
              >
                <span
                  className={`inline-block h-5 w-5 transform rounded-full bg-white shadow-sm transition ${
                    botActive ? 'translate-x-5' : 'translate-x-0'
                  }`}
                />
              </button>
            </div>

            {/* Qué sabe el BOT de este chat en tiempo real */}
            <div className="rounded-2xl border border-zinc-200/85 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-3.5 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-bold text-zinc-950 dark:text-white flex items-center gap-1.5">
                  <Brain className="w-4 h-4 text-violet-500" />
                  Memoria en tiempo real
                </span>
                <span className="px-2 py-0.5 rounded-full bg-violet-500/12 text-violet-600 dark:text-violet-400 text-[10px] font-bold">
                  {conversation.aiMeta?.confidence ?? botAnalysis.confidence}% confianza
                </span>
              </div>

              {conversation.aiMeta?.specialistLabel && (
                <div className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-xl bg-brand-500/10 border border-brand-500/20">
                  <span className="text-[11px] font-semibold text-brand-700 dark:text-brand-300 truncate">
                    {conversation.aiMeta.specialistLabel}
                  </span>
                  {typeof conversation.aiMeta.toolsCount === 'number' && (
                    <span className="text-[10px] font-bold text-brand-600 dark:text-brand-400 whitespace-nowrap">
                      {conversation.aiMeta.toolsCount} tools
                    </span>
                  )}
                </div>
              )}

              {conversation.flowSession && (
                <div className="px-2.5 py-1.5 rounded-xl bg-emerald-500/10 border border-emerald-500/20">
                  <p className="text-[10px] font-semibold uppercase tracking-wider text-emerald-600 dark:text-emerald-400">
                    Flujo activo
                  </p>
                  <p className="text-[11px] font-medium text-zinc-800 dark:text-zinc-100 truncate">
                    {conversation.flowSession.flowName || conversation.flowSession.flowId}
                    {conversation.flowSession.stepTitle ? ` · ${conversation.flowSession.stepTitle}` : ''}
                  </p>
                </div>
              )}

              {conversation.lastHandoffSummary && (
                <div className="px-2.5 py-2 rounded-xl bg-amber-500/10 border border-amber-500/20">
                  <p className="text-[10px] font-semibold uppercase tracking-wider text-amber-700 dark:text-amber-400 mb-0.5">
                    Resumen de derivación
                  </p>
                  <p className="text-[11px] leading-snug text-zinc-700 dark:text-zinc-200 whitespace-pre-line">
                    {conversation.lastHandoffSummary}
                  </p>
                </div>
              )}

              <div>
                <p className="text-[10px] font-semibold uppercase tracking-wider text-zinc-400">
                  Intención detectada
                </p>
                <p className="text-xs font-bold text-zinc-900 dark:text-white mt-0.5">
                  {conversation.aiMeta?.detectedIntent || botAnalysis.intent}
                </p>
              </div>

              {/* Entidades detectadas */}
              <div className="space-y-1.5">
                <p className="text-[10px] font-semibold uppercase tracking-wider text-zinc-400">
                  Datos extraídos del chat
                </p>
                {botAnalysis.entities.length === 0 ? (
                  <p className="text-[11px] text-zinc-400">
                    Sin entidades detectadas aún en este chat.
                  </p>
                ) : (
                  <div className="flex flex-wrap gap-1.5">
                    {botAnalysis.entities.map((ent, i) => (
                      <span
                        key={`${ent.label}-${i}`}
                        className="px-2 py-1 rounded-lg bg-zinc-100 dark:bg-zinc-800 text-[11px] text-zinc-700 dark:text-zinc-200"
                      >
                        <strong className="text-zinc-500 dark:text-zinc-400">{ent.label}:</strong>{' '}
                        {ent.value}
                      </span>
                    ))}
                  </div>
                )}
              </div>

              {/* Señales CRM que conoce el Bot */}
              <div className="space-y-1 pt-2 border-t border-zinc-100 dark:border-zinc-800">
                <p className="text-[10px] font-semibold uppercase tracking-wider text-zinc-400">
                  Contexto CRM conocido
                </p>
                {botAnalysis.crmSignals.map((sig, i) => (
                  <p
                    key={i}
                    className="text-[11px] text-zinc-600 dark:text-zinc-300 flex items-center gap-1.5"
                  >
                    <CheckCircle2 className="w-3 h-3 text-emerald-500 shrink-0" />
                    <span>{sig}</span>
                  </p>
                ))}
              </div>
            </div>

            {/* Respuesta Sugerida */}
            <div className="rounded-2xl border border-violet-200/80 dark:border-violet-900/50 bg-violet-50/60 dark:bg-violet-950/20 p-3.5 space-y-2.5">
              <span className="text-xs font-bold text-violet-900 dark:text-violet-200 flex items-center gap-1.5">
                <Sparkles className="w-3.5 h-3.5 text-violet-500" />
                Respuesta sugerida por el BOT
              </span>
              <p className="text-xs text-zinc-700 dark:text-zinc-200 leading-relaxed">
                {botAnalysis.suggestedReply}
              </p>
              <button
                type="button"
                onClick={() => onInsertSuggestedReply(botAnalysis.suggestedReply)}
                className="w-full py-2 px-3 rounded-xl text-xs font-semibold text-white flex items-center justify-center gap-1.5 hover:opacity-95 whitespace-nowrap"
                style={{ backgroundColor: customization.primaryColor }}
              >
                <Send className="w-3.5 h-3.5" />
                <span>Usar respuesta en el chat</span>
              </button>
            </div>

            {/* Mejorar Conocimiento del Bot */}
            <form
              onSubmit={handleSaveBotKnowledge}
              className="rounded-2xl border border-zinc-200/85 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-3.5 space-y-2"
            >
              <label className="block text-xs font-bold text-zinc-900 dark:text-white">
                Mejorar conocimiento del BOT
              </label>
              <p className="text-[11px] text-zinc-500 dark:text-zinc-400">
                Agrega una regla o dato que el bot deba recordar para dar mejores respuestas.
              </p>
              <textarea
                rows={2}
                value={knowledgeInput}
                onChange={(e) => setKnowledgeInput(e.target.value)}
                placeholder="Ej: Los martes tenemos 2x1 en pizzas familiares solo para recojo..."
                className="w-full px-3 py-2 rounded-xl bg-zinc-100 dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 text-xs text-zinc-900 dark:text-white focus:outline-none resize-none"
              />
              <button
                type="submit"
                className="w-full py-2 rounded-xl text-xs font-semibold bg-zinc-900 dark:bg-white text-white dark:text-zinc-900 hover:opacity-90 whitespace-nowrap"
              >
                Guardar en Conocimiento del BOT
              </button>
            </form>
          </>
        )}
      </div>

      {/* Modal Constructor de Pedidos Reales (guarda directo en Pedidos + KDS + Seguimiento) */}
      <InboxOrderBuilderModal
        isOpen={orderBuilderOpen}
        onClose={() => setOrderBuilderOpen(false)}
        customerName={matchedCustomer?.fullName || conversation.contactName}
        customerPhone={matchedCustomer?.whatsapp || conversation.contactPhone}
        initialAddress={matchedCustomer?.address || ''}
        products={products}
        tenantId={activeTenant.id}
        storefrontUrl={typeof window !== 'undefined' ? `${window.location.origin}/carta` : '/carta'}
        primaryColor={customization.primaryColor}
        onCreateOrder={createOrder}
        onOrderCreatedInChat={(ord, sendLink) => {
          dispatchToast(
            'Pedido guardado en Pedidos',
            `${ord.orderNumber} · Total S/ ${Number(ord.total || 0).toFixed(2)}`,
            'success'
          );
          if (sendLink && (onSendCtaMessage || onSendChatMessage)) {
            const itemsSummary = ord.items
              .map((it) => `• ${it.quantity}x ${it.productName}`)
              .join('\n');
            const summaryText = `✅ *Pedido ${ord.orderNumber} registrado*\n${itemsSummary}\nTotal: S/ ${Number(ord.total || 0).toFixed(2)}`;
            if (onSendCtaMessage) {
              onSendCtaMessage(summaryText, 'Ver Carta', buildCartaWebviewUrl());
            } else if (onSendChatMessage) {
              onSendChatMessage(summaryText);
            }
          }
        }}
      />
    </div>
  );
};
