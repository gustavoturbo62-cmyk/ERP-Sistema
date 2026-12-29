import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useSettings } from '../../context/SettingsContext';
import {
  CHAT_STYLE_OPTIONS,
  MESSENGER_GRADIENT,
  TELEGRAM_PATTERN_DARK,
  TELEGRAM_PATTERN_LIGHT,
  WHATSAPP_PATTERN_DARK,
  WHATSAPP_PATTERN_LIGHT,
  resolveChatStyle,
} from '../../utils/chatStyles';
import {
  fetchWhatsAppServerState,
  loadInboxQuickReplies,
  loadWhatsAppConfig,
  markOctuviaConversationRead,
  resolveActiveCredentials,
  resolveOctuviaStoredMedia,
  sendAgentWhatsAppReply,
  sendOctuviaMessagePin,
  sendOctuviaMessageReaction,
  sendOctuviaTypingIndicator,
  setWhatsAppControlMode,
  syncOctuviaConversations,
} from '../../utils/whatsappService';
import { resolveMediaUrl } from '../../utils/serverUrl';
import {
  WhatsAppCarouselCard,
  WhatsAppAiMeta,
  WhatsAppConversation,
  WhatsAppFlowSession,
  WhatsAppInteractionType,
  WhatsAppInteractiveButton,
} from '../../types/whatsapp';
import {
  MediaLocationData,
  StandaloneAudioCard,
  StandaloneDocumentCard,
  StandaloneImageCard,
  StandaloneLocationCard,
  StandaloneStickerCard,
  StandaloneVideoPlayerCard,
  StickerPayload,
} from './MessageMediaCards';
import { MessageEmojiStickerPicker } from './MessageEmojiStickerPicker';
import {
  AttachmentAction,
  MessageAttachmentMenu,
  MessageCameraModal,
  MessageLocationModal,
  MessageQuickRepliesPopover,
} from './MessageAttachmentMenu';
import { MessageM3Composer } from './MessageM3Composer';
import { MessageCrmPanel } from './MessageCrmPanel';
import {
  MessagesContextMenu,
  MessageContextMenuItem,
} from './MessagesContextMenu';
import {
  Archive,
  ArchiveRestore,
  ArrowLeft,
  AlertCircle,
  Bot,
  Check,
  CheckCheck,
  CheckSquare,
  Copy,
  Download,
  ExternalLink,
  Forward,
  Hand,
  Inbox,
  List as ListIcon,
  Mail,
  MailOpen,
  PanelRight,
  Pin,
  PinOff,
  Plus,
  RefreshCw,
  Reply,
  Search,
  SmilePlus,
  Trash2,
  UserCheck,
  X,
} from 'lucide-react';

type MessageChannel = 'whatsapp' | 'facebook' | 'instagram';
type MessageChannelFilter = 'all' | MessageChannel;
type MessageListScope = 'active' | 'unread' | 'unassigned' | 'archived';

interface ReplySnippet {
  id: string;
  senderName: string;
  text: string;
}

interface TestChatMessage {
  id: string;
  sender: 'customer' | 'agent';
  text?: string;
  timestamp: string;
  mediaType?: 'image' | 'video' | 'audio' | 'document' | 'location' | 'sticker';
  mediaUrl?: string;
  mediaFilename?: string;
  fileSizeLabel?: string;
  durationSec?: number;
  location?: MediaLocationData;
  sticker?: StickerPayload;
  reactions?: string[];
  isPinned?: boolean;
  replyTo?: ReplySnippet;
  interactiveType?: WhatsAppInteractionType;
  headerText?: string;
  footerText?: string;
  listButtonText?: string;
  buttons?: WhatsAppInteractiveButton[];
  ctaLabel?: string;
  ctaUrl?: string;
  carouselCards?: WhatsAppCarouselCard[];
  templateName?: string;
  status?: 'sent' | 'delivered' | 'read' | 'failed' | 'received' | 'simulated' | string;
  errorMessage?: string;
}

interface TestConversation {
  id: string;
  octuviaConversationId?: string;
  channel: MessageChannel;
  contactName: string;
  contactPhone: string;
  contactSubtitle: string;
  unreadCount: number;
  isArchived: boolean;
  isAssigned: boolean;
  isPinned?: boolean;
  assignedAgentId?: string;
  assignedAgentName?: string;
  tags?: string[];
  botEnabled?: boolean;
  aiMeta?: WhatsAppAiMeta | null;
  flowSession?: WhatsAppFlowSession | null;
  lastHandoffSummary?: string;
  messages: TestChatMessage[];
}

const CHANNEL_META: Record<
  MessageChannel,
  { label: string; short: string; color: string; bg: string }
> = {
  whatsapp: {
    label: 'WhatsApp',
    short: 'WA',
    color: '#25D366',
    bg: 'rgba(37, 211, 102, 0.14)',
  },
  facebook: {
    label: 'Facebook',
    short: 'FB',
    color: '#0084FF',
    bg: 'rgba(0, 132, 255, 0.14)',
  },
  instagram: {
    label: 'Instagram',
    short: 'IG',
    color: '#E1306C',
    bg: 'rgba(225, 48, 108, 0.14)',
  },
};

const QUICK_REACTIONS = ['👍', '❤️', '😂', '😮', '😢', '🙏'];
const STORAGE_KEY = 'kh_messages_test_chats_v2';

function buildInitialTestConversations(): TestConversation[] {
  return [];
}

function loadInitialConversations(): TestConversation[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        return (parsed as TestConversation[]).filter(
          (c) => c && typeof c.id === 'string' && !c.id.startsWith('msg-test-')
        );
      }
    }
  } catch {
    // ignore
  }
  return buildInitialTestConversations();
}

function getInitials(name: string): string {
  const parts = name
    .replace(/[^a-zA-ZÀ-ÿ0-9 ]/g, '')
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (parts.length === 0) return 'CH';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
}

function formatTime(iso: string): string {
  try {
    return new Date(iso).toLocaleTimeString([], {
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return '';
  }
}

function formatFileSize(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return 'Documento';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () =>
      typeof reader.result === 'string' ? resolve(reader.result) : reject(new Error('No se pudo leer el archivo'));
    reader.onerror = () => reject(new Error('Error leyendo el archivo'));
    reader.readAsDataURL(blob);
  });
}

function getMessagePreviewText(msg?: TestChatMessage): string {
  if (!msg) return 'Sin mensajes';
  if (msg.mediaType === 'audio') return '🎤 Nota de voz';
  if (msg.mediaType === 'document') return `📄 ${msg.mediaFilename || 'Documento'}`;
  if (msg.mediaType === 'video') return '🎬 Video';
  if (msg.mediaType === 'location') return `📍 ${msg.location?.name || 'Ubicación'}`;
  if (msg.mediaType === 'sticker') return `${msg.sticker?.emoji || '✨'} Sticker`;
  if (msg.mediaType === 'image') return '🖼️ Imagen';
  return msg.text || 'Mensaje';
}

export interface MessagesModuleViewProps {
  onMobilePaneChange?: (pane: 'list' | 'chat') => void;
}

export const MessagesModuleView: React.FC<MessagesModuleViewProps> = ({
  onMobilePaneChange,
}) => {
  const {
    customization,
    activeTenant,
    isDarkResolved,
    dispatchToast,
    users,
    openNoticeModal,
  } = useSettings();

  const [conversations, setConversations] = useState<TestConversation[]>(loadInitialConversations);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [channelFilter, setChannelFilter] = useState<MessageChannelFilter>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [listScope, setListScope] = useState<MessageListScope>('active');
  const [draft, setDraft] = useState('');
  const [isRefreshing, setIsRefreshing] = useState(false);

  // Interactive chat features
  const [replyingTo, setReplyingTo] = useState<ReplySnippet | null>(null);
  const [reactionPickerMsgId, setReactionPickerMsgId] = useState<string | null>(null);
  const [emojiPickerOpen, setEmojiPickerOpen] = useState(false);
  const [attachMenuOpen, setAttachMenuOpen] = useState(false);
  const [quickRepliesOpen, setQuickRepliesOpen] = useState(false);
  const [locationModalOpen, setLocationModalOpen] = useState(false);
  const [cameraModalOpen, setCameraModalOpen] = useState(false);
  const [lightboxImageUrl, setLightboxImageUrl] = useState<string | null>(null);
  const [previewDoc, setPreviewDoc] = useState<{ url: string; filename: string } | null>(null);
  const [crmPanelOpen, setCrmPanelOpen] = useState(false);

  // Context menus, selection mode & forward modal
  const [chatContextMenu, setChatContextMenu] = useState<{
    x: number;
    y: number;
    convId: string;
  } | null>(null);
  const [msgContextMenu, setMsgContextMenu] = useState<{
    x: number;
    y: number;
    msg: TestChatMessage;
  } | null>(null);
  const [selectionMode, setSelectionMode] = useState(false);
  const [selectedMessageIds, setSelectedMessageIds] = useState<string[]>([]);
  const [forwardModalState, setForwardModalState] = useState<{
    messages: TestChatMessage[];
    targetIds: string[];
    search: string;
  } | null>(null);

  const activeAgents = useMemo(
    () => users.filter((u) => u.status === 'active'),
    [users]
  );

  // New chat modal
  const [newChatOpen, setNewChatOpen] = useState(false);
  const [newChatName, setNewChatName] = useState('');
  const [newChatChannel, setNewChatChannel] = useState<MessageChannel>('whatsapp');
  const [newChatMessage, setNewChatMessage] = useState('');

  // File input refs
  const imageInputRef = useRef<HTMLInputElement | null>(null);
  const videoInputRef = useRef<HTMLInputElement | null>(null);
  const docInputRef = useRef<HTMLInputElement | null>(null);
  const messagesEndRef = useRef<HTMLDivElement | null>(null);
  const msgDomRefs = useRef<Record<string, HTMLDivElement | null>>({});
  const lastTypingSentAtRef = useRef<number>(0);
  const resolvingMediaIdsRef = useRef<Set<string>>(new Set());
  const selectedIdRef = useRef<string | null>(selectedId);
  const isRefreshingRef = useRef<boolean>(false);
  selectedIdRef.current = selectedId;

  const quickReplies = useMemo(() => loadInboxQuickReplies(), []);
  const activeChatStyle = resolveChatStyle(customization.chatStyle);
  const activeStyleMeta =
    CHAT_STYLE_OPTIONS.find((item) => item.id === activeChatStyle) ?? CHAT_STYLE_OPTIONS[0];

  const activeConversation = useMemo(
    () => conversations.find((c) => c.id === selectedId) ?? null,
    [conversations, selectedId]
  );

  const pinnedMessage = useMemo(
    () => activeConversation?.messages.find((m) => m.isPinned) ?? null,
    [activeConversation]
  );

  // Persist locally & sync unread badge in sidebar
  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(conversations));
    } catch {
      // ignore quota
    }
    const totalUnread = conversations
      .filter((c) => !c.isArchived)
      .reduce((acc, c) => acc + (Number(c.unreadCount) || 0), 0);
    window.dispatchEvent(
      new CustomEvent('kh-messages-unread-changed', { detail: { count: totalUnread } })
    );
  }, [conversations]);

  // Mobile pane sync
  useEffect(() => {
    onMobilePaneChange?.(activeConversation ? 'chat' : 'list');
  }, [activeConversation, onMobilePaneChange]);

  // Esc key closes modals / popovers / active chat
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      if (forwardModalState) {
        setForwardModalState(null);
      } else if (chatContextMenu || msgContextMenu) {
        setChatContextMenu(null);
        setMsgContextMenu(null);
      } else if (selectionMode) {
        setSelectionMode(false);
        setSelectedMessageIds([]);
      } else if (previewDoc) {
        setPreviewDoc(null);
      } else if (lightboxImageUrl) {
        setLightboxImageUrl(null);
      } else if (cameraModalOpen) {
        setCameraModalOpen(false);
      } else if (locationModalOpen) {
        setLocationModalOpen(false);
      } else if (newChatOpen) {
        setNewChatOpen(false);
      } else if (reactionPickerMsgId) {
        setReactionPickerMsgId(null);
      } else if (emojiPickerOpen || attachMenuOpen || quickRepliesOpen) {
        setEmojiPickerOpen(false);
        setAttachMenuOpen(false);
        setQuickRepliesOpen(false);
      } else if (replyingTo) {
        setReplyingTo(null);
      } else if (crmPanelOpen) {
        setCrmPanelOpen(false);
      } else if (selectedId) {
        setSelectedId(null);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [
    selectedId,
    newChatOpen,
    cameraModalOpen,
    locationModalOpen,
    lightboxImageUrl,
    previewDoc,
    reactionPickerMsgId,
    emojiPickerOpen,
    attachMenuOpen,
    quickRepliesOpen,
    replyingTo,
    crmPanelOpen,
    forwardModalState,
    chatContextMenu,
    msgContextMenu,
    selectionMode,
  ]);

  // Resolver automáticamente multimedia almacenada en Octuvia Storage (videos, audios, docs, imágenes)
  const triggerResolveOctuviaMedia = async (convId: string, msg: TestChatMessage) => {
    if (!msg.mediaType || msg.mediaType === 'location' || msg.mediaType === 'sticker') return;
    if (!msg.id.startsWith('msg_') && !(msg.mediaUrl && /api\.octuvia\.com/i.test(msg.mediaUrl))) {
      return;
    }
    if (resolvingMediaIdsRef.current.has(msg.id)) return;
    resolvingMediaIdsRef.current.add(msg.id);

    try {
      const waConfig = loadWhatsAppConfig();
      const res = await resolveOctuviaStoredMedia({
        config: waConfig,
        branchId: activeTenant.id,
        convId,
        msgId: msg.id,
        mediaType: msg.mediaType,
        mediaFilename: msg.mediaFilename,
      });
      if (res.ok && res.mediaUrl) {
        setConversations((prev) =>
          prev.map((c) =>
            c.id === convId
              ? {
                  ...c,
                  messages: c.messages.map((m) =>
                    m.id === msg.id ? { ...m, mediaUrl: res.mediaUrl } : m
                  ),
                }
              : c
          )
        );
      }
    } finally {
      window.setTimeout(() => {
        resolvingMediaIdsRef.current.delete(msg.id);
      }, 10000);
    }
  };

  useEffect(() => {
    if (!activeConversation) return;
    for (const msg of activeConversation.messages) {
      if (
        msg.mediaType &&
        msg.mediaType !== 'location' &&
        msg.mediaType !== 'sticker' &&
        (!msg.mediaUrl || /api\.octuvia\.com/i.test(msg.mediaUrl)) &&
        msg.id.startsWith('msg_')
      ) {
        void triggerResolveOctuviaMedia(activeConversation.id, msg);
      }
    }
  }, [activeConversation?.id, activeConversation?.messages.length]);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [activeConversation?.id, activeConversation?.messages.length]);

  const channelCounts = useMemo(() => {
    const activeOnly = conversations.filter((c) => !c.isArchived);
    return {
      all: activeOnly.length,
      whatsapp: activeOnly.filter((c) => c.channel === 'whatsapp').length,
      facebook: activeOnly.filter((c) => c.channel === 'facebook').length,
      instagram: activeOnly.filter((c) => c.channel === 'instagram').length,
    };
  }, [conversations]);

  const visibleConversations = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return conversations.filter((conv) => {
      if (listScope === 'archived') {
        if (!conv.isArchived) return false;
      } else {
        if (conv.isArchived) return false;
        if (listScope === 'unread' && conv.unreadCount <= 0) return false;
        if (listScope === 'unassigned' && conv.isAssigned) return false;
      }

      if (channelFilter !== 'all' && conv.channel !== channelFilter) return false;

      if (q) {
        const inName = conv.contactName.toLowerCase().includes(q);
        const inPhone = conv.contactPhone.toLowerCase().includes(q);
        const inSub = conv.contactSubtitle.toLowerCase().includes(q);
        const inMsgs = conv.messages.some(
          (m) =>
            (m.text || '').toLowerCase().includes(q) ||
            (m.mediaFilename || '').toLowerCase().includes(q)
        );
        if (!inName && !inPhone && !inSub && !inMsgs) return false;
      }

      return true;
    }).sort((a, b) => {
      const pinDiff = (b.isPinned ? 1 : 0) - (a.isPinned ? 1 : 0);
      if (pinDiff !== 0) return pinDiff;
      const aLast = a.messages[a.messages.length - 1]?.timestamp;
      const bLast = b.messages[b.messages.length - 1]?.timestamp;
      return Date.parse(bLast || '0') - Date.parse(aLast || '0');
    });
  }, [conversations, channelFilter, searchQuery, listScope]);

  const handleSelectConversation = (id: string) => {
    const target = conversations.find((c) => c.id === id);
    setSelectedId(id);
    setReplyingTo(null);
    setReactionPickerMsgId(null);
    setEmojiPickerOpen(false);
    setAttachMenuOpen(false);
    setQuickRepliesOpen(false);
    setSelectionMode(false);
    setSelectedMessageIds([]);
    setChatContextMenu(null);
    setMsgContextMenu(null);
    setConversations((prev) =>
      prev.map((c) => (c.id === id ? { ...c, unreadCount: 0 } : c))
    );

    // Marcar conversación como leída en Octuvia API
    if (target) {
      const waConfig = loadWhatsAppConfig();
      void markOctuviaConversationRead({
        config: waConfig,
        branchId: activeTenant.id,
        conversationId: target.id,
        octuviaConversationId: target.octuviaConversationId,
        toPhone: target.contactPhone,
        channel: target.channel,
      });
    }
  };

  const mapServerConversation = (srv: WhatsAppConversation): TestConversation => {
    const ch: MessageChannel =
      srv.channel === 'facebook' || srv.channel === 'instagram' ? srv.channel : 'whatsapp';
    const rawPhone = String(srv.customerPhone || srv.id || '').trim();
    const rawName = String(srv.customerName || '').trim();
    const displayPhoneOrUser =
      ch === 'instagram' && rawPhone && !rawPhone.startsWith('@') && !/^\+?\d+$/.test(rawPhone)
        ? `@${rawPhone}`
        : rawPhone;
    const contactName = rawName || displayPhoneOrUser || 'Contacto';
    return {
      id: srv.id,
      octuviaConversationId: srv.octuviaConversationId,
      channel: ch,
      contactName,
      contactPhone: displayPhoneOrUser || srv.id,
      contactSubtitle: `${displayPhoneOrUser || ''} · ${CHANNEL_META[ch].label}`.replace(/^ · /, ''),
      unreadCount: srv.unreadCount || 0,
      isArchived: Boolean(srv.isArchived),
      isAssigned: Boolean(srv.assignedUserId),
      tags: srv.tags || [],
      botEnabled: srv.controlMode !== 'human',
      aiMeta: srv.aiMeta || null,
      flowSession: srv.flowSession || null,
      lastHandoffSummary: srv.lastHandoffSummary,
      messages: (srv.messages || []).map((m) => ({
        id: m.id,
        sender: m.sender === 'customer' ? 'customer' : 'agent',
        text: m.text,
        timestamp: m.timestamp,
        mediaType: m.location
          ? 'location'
          : m.mediaType === 'image' ||
            m.mediaType === 'video' ||
            m.mediaType === 'audio' ||
            m.mediaType === 'document'
          ? m.mediaType
          : undefined,
        mediaUrl: m.mediaUrl,
        mediaFilename: m.mediaFilename,
        location: m.location
          ? {
              latitude: m.location.lat,
              longitude: m.location.lng,
              name: m.location.name,
              address: m.location.address,
            }
          : undefined,
        reactions: m.reactions,
        interactiveType: m.interactiveType,
        headerText: m.headerText,
        footerText: m.footerText,
        listButtonText: m.listButtonText,
        buttons: m.buttons,
        ctaLabel: m.ctaLabel,
        ctaUrl: m.ctaUrl,
        carouselCards: m.carouselCards,
        templateName: m.templateName,
        status: m.status,
        errorMessage: m.errorMessage,
      })),
    };
  };

  // Sincronización inicial con Octuvia (1 sola vez) + polling ligero de estado cada 15s + tiempo real (SSE)
  useEffect(() => {
    void handleRefresh({ silent: true, syncOctuvia: true });

    const intervalId = window.setInterval(() => {
      if (document.visibilityState === 'visible') {
        void handleRefresh({ silent: true, syncOctuvia: false });
      }
    }, 15000);

    const onSseMessage = (e: Event) => {
      const detail = (e as CustomEvent)?.detail as WhatsAppConversation | undefined;
      if (!detail || !detail.id) return;
      const incoming = mapServerConversation(detail);
      setConversations((prev) => {
        const idx = prev.findIndex(
          (c) =>
            c.id === incoming.id ||
            (incoming.octuviaConversationId &&
              c.octuviaConversationId === incoming.octuviaConversationId)
        );
        if (idx === -1) {
          const lastIn = incoming.messages[incoming.messages.length - 1];
          return [
            {
              ...incoming,
              unreadCount:
                lastIn?.sender === 'customer'
                  ? Math.max(1, incoming.unreadCount || 0)
                  : incoming.unreadCount || 0,
            },
            ...prev,
          ];
        }
        const existing = prev[idx];
        const isCurrentlyOpen = selectedIdRef.current === existing.id;
        const lastIncomingMsg = incoming.messages[incoming.messages.length - 1];
        const lastExistingMsg = existing.messages[existing.messages.length - 1];
        const isNewCustomerMsg =
          Boolean(lastIncomingMsg) &&
          lastIncomingMsg.sender === 'customer' &&
          (incoming.messages.length > existing.messages.length ||
            lastIncomingMsg.id !== lastExistingMsg?.id);
        const nextUnread = isCurrentlyOpen
          ? 0
          : Math.max(
              incoming.unreadCount || 0,
              isNewCustomerMsg ? (existing.unreadCount || 0) + 1 : existing.unreadCount || 0
            );
        const merged: TestConversation = {
          ...incoming,
          isPinned: existing.isPinned,
          isArchived: existing.isArchived,
          assignedAgentId: existing.assignedAgentId,
          assignedAgentName: existing.assignedAgentName,
          isAssigned: existing.isAssigned || incoming.isAssigned,
          unreadCount: nextUnread,
        };
        const next = [...prev];
        next[idx] = merged;
        return next;
      });
    };

    const onUpdated = () => {
      void handleRefresh({ silent: true, syncOctuvia: false });
    };

    window.addEventListener('kh-sse-whatsapp-message', onSseMessage);
    window.addEventListener('kh-whatsapp-conversations-updated', onUpdated);
    return () => {
      window.clearInterval(intervalId);
      window.removeEventListener('kh-sse-whatsapp-message', onSseMessage);
      window.removeEventListener('kh-whatsapp-conversations-updated', onUpdated);
    };
  }, [activeTenant.id]);

  const handleRefresh = async (opts?: { silent?: boolean; syncOctuvia?: boolean }) => {
    const silent = Boolean(opts?.silent);
    const shouldSyncOctuvia = opts?.syncOctuvia !== undefined ? opts.syncOctuvia : !silent;
    if (isRefreshingRef.current) {
      return;
    }
    isRefreshingRef.current = true;
    if (!silent) setIsRefreshing(true);
    try {
      const waConfig = loadWhatsAppConfig();
      const creds = resolveActiveCredentials(waConfig, activeTenant.id);
      const octuviaApiKey = String(
        creds.octuviaApiKey ||
          waConfig.metaSocialChannels?.octuviaApiKeyOverride ||
          waConfig.centralizedCredentials?.octuviaApiKey ||
          ''
      ).trim();

      const syncRes =
        shouldSyncOctuvia && octuviaApiKey
          ? await syncOctuviaConversations({
              octuviaApiKey,
              accountId: creds.octuviaAccountId,
              serverBaseUrl: waConfig.realtimeServerUrl,
            })
          : shouldSyncOctuvia
          ? { ok: false, error: 'Configura tu API Key de Octuvia para sincronizar chats en vivo.' }
          : { ok: false, conversations: undefined, error: undefined };

      const serverState =
        !shouldSyncOctuvia || !syncRes.ok
          ? await fetchWhatsAppServerState(waConfig.realtimeServerUrl)
          : null;

      const mergeConversations = (rawList: WhatsAppConversation[]) => {
        const mapped = rawList.map(mapServerConversation);
        setConversations((prev) => {
          const prevById = new Map<string, TestConversation>();
          for (const p of prev) prevById.set(p.id, p);

          const mergedSynced = mapped.map((item) => {
            const old = prevById.get(item.id);
            if (!old) return item;
            const isOpen = selectedIdRef.current === item.id;
            const lastNew = item.messages[item.messages.length - 1];
            const lastOld = old.messages[old.messages.length - 1];
            const hasNewInbound =
              Boolean(lastNew) &&
              lastNew.sender === 'customer' &&
              (item.messages.length > old.messages.length || lastNew.id !== lastOld?.id);
            return {
              ...item,
              isPinned: old.isPinned,
              isArchived: old.isArchived,
              assignedAgentId: old.assignedAgentId,
              assignedAgentName: old.assignedAgentName,
              isAssigned: old.isAssigned || item.isAssigned,
              unreadCount: isOpen
                ? 0
                : Math.max(
                    item.unreadCount || 0,
                    hasNewInbound ? (old.unreadCount || 0) + 1 : old.unreadCount || 0
                  ),
            };
          });

          const mergedIds = new Set(mergedSynced.map((m) => m.id));
          const preservedLocalOrSocial = prev.filter(
            (p) =>
              !mergedIds.has(p.id) &&
              (p.id.startsWith('msg-test-') ||
                p.id.startsWith('local-') ||
                p.channel === 'facebook' ||
                p.channel === 'instagram')
          );
          return [...mergedSynced, ...preservedLocalOrSocial];
        });
        return mapped.length;
      };

      if (syncRes.ok && Array.isArray(syncRes.conversations)) {
        const count = mergeConversations(syncRes.conversations);
        if (!silent) {
          dispatchToast(
            'Octuvia sincronizado',
            count > 0
              ? `${count} conversación(es) actualizadas desde Octuvia.`
              : 'No hay conversaciones aún en esta cuenta de Octuvia.',
            count > 0 ? 'success' : 'info'
          );
        }
      } else if (Array.isArray(serverState?.conversations) && serverState.conversations.length > 0) {
        const count = mergeConversations(serverState.conversations);
        if (!silent) {
          dispatchToast(
            'Octuvia sincronizado',
            `${count} conversación(es) cargadas del servidor.`,
            'success'
          );
        }
      } else if (syncRes.ok) {
        if (!silent) {
          dispatchToast('Octuvia sincronizado', 'No hay conversaciones nuevas por importar.', 'info');
        }
      } else if (!silent && shouldSyncOctuvia) {
        dispatchToast(
          'Octuvia en modo local',
          syncRes.error || 'Configura tu API Key de Octuvia para sincronizar chats en vivo.',
          'info'
        );
      }
    } catch {
      if (!silent) {
        dispatchToast('Sincronización completada', 'Chats locales actualizados.', 'info');
      }
    } finally {
      isRefreshingRef.current = false;
      if (!silent) setIsRefreshing(false);
    }
  };

  const handleDraftChange = (val: string) => {
    setDraft(val);
    if (!activeConversation || !val.trim()) return;
    const now = Date.now();
    if (now - lastTypingSentAtRef.current < 4000) return;
    lastTypingSentAtRef.current = now;
    const waConfig = loadWhatsAppConfig();
    void sendOctuviaTypingIndicator({
      config: waConfig,
      branchId: activeTenant.id,
      conversationId: activeConversation.id,
      octuviaConversationId: activeConversation.octuviaConversationId,
      toPhone: activeConversation.contactPhone,
      channel: activeConversation.channel,
    });
  };

  const appendOutgoingMessage = async (
    payload: Omit<TestChatMessage, 'id' | 'sender' | 'timestamp'>,
    octuviaParams?: {
      text: string;
      mediaType?: 'image' | 'video' | 'audio' | 'document';
      mediaUrl?: string;
      mediaFilename?: string;
      location?: MediaLocationData;
      ctaLabel?: string;
      ctaUrl?: string;
    }
  ) => {
    if (!activeConversation) return;
    const localId = `msg-out-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    const replySnapshot = replyingTo ? { ...replyingTo } : undefined;

    const newMsg: TestChatMessage = {
      id: localId,
      sender: 'agent',
      timestamp: new Date().toISOString(),
      ...payload,
      ...(replySnapshot ? { replyTo: replySnapshot } : {}),
    };

    setConversations((prev) =>
      prev.map((c) =>
        c.id === activeConversation.id
          ? { ...c, messages: [...c.messages, newMsg] }
          : c
      )
    );
    setReplyingTo(null);

    // Sincronizar con Octuvia API (responder con replyToMessageId / media / ubicación)
    try {
      const waConfig = loadWhatsAppConfig();
      const res = await sendAgentWhatsAppReply({
        config: waConfig,
        channel: activeConversation.channel,
        branchId: activeTenant.id,
        toPhone: activeConversation.contactPhone,
        text: octuviaParams?.text ?? payload.text ?? '',
        mediaType: octuviaParams?.mediaType,
        mediaUrl: octuviaParams?.mediaUrl,
        mediaFilename: octuviaParams?.mediaFilename,
        location: octuviaParams?.location
          ? {
              lat: octuviaParams.location.latitude,
              lng: octuviaParams.location.longitude,
              name: octuviaParams.location.name,
              address: octuviaParams.location.address,
            }
          : undefined,
        replyToMessageId: replySnapshot?.id,
        ...(octuviaParams?.ctaUrl
          ? { ctaUrl: octuviaParams.ctaUrl, ctaLabel: octuviaParams.ctaLabel || 'Abrir Carta' }
          : {}),
      });

      if (res.ok && (res.messageId || res.mediaUrl)) {
        // Actualizar ID y URL persistida en Octuvia Storage
        setConversations((prev) =>
          prev.map((c) =>
            c.id === activeConversation.id
              ? {
                  ...c,
                  messages: c.messages.map((m) =>
                    m.id === localId
                      ? {
                          ...m,
                          ...(res.messageId ? { id: res.messageId } : {}),
                          ...(res.mediaUrl ? { mediaUrl: res.mediaUrl } : {}),
                        }
                      : m
                  ),
                }
              : c
          )
        );
      }
    } catch {
      // Mantiene el mensaje localmente en modo prueba
    }
  };

  const handleSendText = () => {
    const text = draft.trim();
    if (!text || !activeConversation) return;
    setDraft('');
    void appendOutgoingMessage({ text }, { text });
  };

  const handleSendAudio = async (audioUrl: string, durationSec: number) => {
    if (!activeConversation) return;
    let uploadUrl = audioUrl;
    if (audioUrl.startsWith('blob:')) {
      try {
        const blob = await fetch(audioUrl).then((r) => r.blob());
        uploadUrl = await blobToDataUrl(blob);
      } catch {
        uploadUrl = audioUrl;
      }
    }
    void appendOutgoingMessage(
      {
        mediaType: 'audio',
        mediaUrl: audioUrl,
        durationSec,
      },
      {
        text: '',
        mediaType: 'audio',
        mediaUrl: uploadUrl,
        mediaFilename: `nota-voz-${Date.now()}.webm`,
      }
    );
  };

  const handleToggleReaction = async (msg: TestChatMessage, emoji: string) => {
    if (!activeConversation) return;
    const current = msg.reactions || [];
    const alreadyHas = current.includes(emoji);
    const nextReactions = alreadyHas
      ? current.filter((r) => r !== emoji)
      : [...current, emoji];

    setReactionPickerMsgId(null);
    setConversations((prev) =>
      prev.map((c) =>
        c.id === activeConversation.id
          ? {
              ...c,
              messages: c.messages.map((m) =>
                m.id === msg.id ? { ...m, reactions: nextReactions } : m
              ),
            }
          : c
      )
    );

    // Llamar a la API de Octuvia para reacciones
    try {
      const waConfig = loadWhatsAppConfig();
      const res = await sendOctuviaMessageReaction({
        config: waConfig,
        branchId: activeTenant.id,
        messageId: msg.id,
        emoji,
        remove: alreadyHas,
      });
      if (res.ok && !res.simulated) {
        dispatchToast(
          alreadyHas ? 'Reacción eliminada' : `Reacción ${emoji} enviada`,
          'Sincronizado vía API de Octuvia.',
          'success'
        );
      }
    } catch {
      // fallback local silencioso
    }
  };

  const handleTogglePin = async (msg: TestChatMessage) => {
    if (!activeConversation) return;
    const nextPinned = !msg.isPinned;

    setConversations((prev) =>
      prev.map((c) =>
        c.id === activeConversation.id
          ? {
              ...c,
              messages: c.messages.map((m) => ({
                ...m,
                isPinned: m.id === msg.id ? nextPinned : false,
              })),
            }
          : c
      )
    );

    // Llamar a la API de Octuvia para fijar/desfijar
    try {
      const waConfig = loadWhatsAppConfig();
      const res = await sendOctuviaMessagePin({
        config: waConfig,
        branchId: activeTenant.id,
        messageId: msg.id,
        pinned: nextPinned,
      });
      dispatchToast(
        nextPinned ? 'Mensaje fijado' : 'Mensaje desfijado',
        res.ok && !res.simulated
          ? 'Sincronizado vía API de Octuvia.'
          : 'Actualizado en la conversación.',
        'info'
      );
    } catch {
      dispatchToast(
        nextPinned ? 'Mensaje fijado' : 'Mensaje desfijado',
        'Actualizado en la conversación.',
        'info'
      );
    }
  };

  const handleStartReply = (msg: TestChatMessage) => {
    if (!activeConversation) return;
    setReplyingTo({
      id: msg.id,
      senderName: msg.sender === 'agent' ? 'Tú' : activeConversation.contactName,
      text: getMessagePreviewText(msg),
    });
  };

  // --- Acciones de menú contextual en lista de chats ---
  const handleToggleChatUnread = (conv: TestConversation) => {
    const markUnread = conv.unreadCount === 0;
    setConversations((prev) =>
      prev.map((c) =>
        c.id === conv.id ? { ...c, unreadCount: markUnread ? 1 : 0 } : c
      )
    );
    dispatchToast(
      markUnread ? 'Marcado como no leído' : 'Marcado como leído',
      conv.contactName,
      'info'
    );
  };

  const handleAssignChat = (
    conv: TestConversation,
    agent: { id: string; name: string } | null
  ) => {
    setConversations((prev) =>
      prev.map((c) =>
        c.id === conv.id
          ? {
              ...c,
              isAssigned: Boolean(agent),
              assignedAgentId: agent?.id,
              assignedAgentName: agent?.name,
            }
          : c
      )
    );
    dispatchToast(
      agent ? `Asignado a ${agent.name}` : 'Chat sin asignar',
      conv.contactName,
      'success'
    );
  };

  const handleToggleArchiveChat = (conv: TestConversation) => {
    const nextArchived = !conv.isArchived;
    setConversations((prev) =>
      prev.map((c) => (c.id === conv.id ? { ...c, isArchived: nextArchived } : c))
    );
    if (selectedId === conv.id && nextArchived && listScope !== 'archived') {
      setSelectedId(null);
    }
    dispatchToast(
      nextArchived ? 'Chat archivado' : 'Chat desarchivado',
      conv.contactName,
      'info'
    );
  };

  const handleTogglePinChat = (conv: TestConversation) => {
    const nextPinned = !conv.isPinned;
    setConversations((prev) =>
      prev.map((c) => (c.id === conv.id ? { ...c, isPinned: nextPinned } : c))
    );
    dispatchToast(
      nextPinned ? 'Chat fijado' : 'Chat desfijado',
      conv.contactName,
      'info'
    );
  };

  const handleDeleteChat = (conv: TestConversation) => {
    openNoticeModal({
      title: 'Eliminar conversación',
      message: `¿Seguro que deseas eliminar el chat con ${conv.contactName}? Esta acción no se puede deshacer.`,
      tone: 'danger',
      confirmLabel: 'Eliminar',
      cancelLabel: 'Cancelar',
      onConfirm: () => {
        setConversations((prev) => prev.filter((c) => c.id !== conv.id));
        if (selectedId === conv.id) {
          setSelectedId(null);
        }
        dispatchToast('Conversación eliminada', conv.contactName, 'info');
      },
    });
  };

  // --- Acciones de menú contextual en burbujas de mensaje ---
  const handleCopyMessages = async (msgs: TestChatMessage[]) => {
    if (msgs.length === 0) return;
    const content = msgs
      .map((m) => {
        if (m.text && m.text.trim()) return m.text.trim();
        if (m.mediaType === 'location' && m.location) {
          return `${m.location.name || 'Ubicación'} (${m.location.latitude}, ${m.location.longitude})`;
        }
        return getMessagePreviewText(m);
      })
      .join('\n');

    try {
      await navigator.clipboard.writeText(content);
    } catch {
      const textarea = document.createElement('textarea');
      textarea.value = content;
      textarea.style.position = 'fixed';
      textarea.style.opacity = '0';
      document.body.appendChild(textarea);
      textarea.select();
      document.execCommand('copy');
      document.body.removeChild(textarea);
    }
    dispatchToast(
      msgs.length > 1 ? `${msgs.length} mensajes copiados` : 'Mensaje copiado',
      'Listo en el portapapeles.',
      'success'
    );
  };

  const handleSaveMessageAs = (msg: TestChatMessage) => {
    const link = document.createElement('a');
    if (msg.mediaUrl) {
      const url = resolveMediaUrl(msg.mediaUrl);
      const extMap: Record<string, string> = {
        image: 'jpg',
        video: 'mp4',
        audio: 'webm',
        document: 'pdf',
      };
      const ext = extMap[msg.mediaType || ''] || 'bin';
      link.href = url;
      link.download = msg.mediaFilename || `archivo-${msg.id}.${ext}`;
      link.target = '_blank';
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      dispatchToast('Descarga iniciada', link.download, 'success');
      return;
    }

    const senderLabel =
      msg.sender === 'agent' ? 'Agente' : activeConversation?.contactName || 'Cliente';
    const body =
      msg.text ||
      (msg.location
        ? `${msg.location.name || 'Ubicación'}: ${msg.location.address || ''} (${msg.location.latitude}, ${msg.location.longitude})`
        : getMessagePreviewText(msg));
    const fileText = `[${formatTime(msg.timestamp)}] ${senderLabel}:\n${body}\n`;
    const blob = new Blob([fileText], { type: 'text/plain;charset=utf-8' });
    const blobUrl = URL.createObjectURL(blob);
    link.href = blobUrl;
    link.download = `mensaje-${msg.id}.txt`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    window.setTimeout(() => URL.revokeObjectURL(blobUrl), 1500);
    dispatchToast('Mensaje guardado', `mensaje-${msg.id}.txt`, 'success');
  };

  const handleDeleteMessages = (msgs: TestChatMessage[]) => {
    if (!activeConversation || msgs.length === 0) return;
    const idsToDelete = new Set(msgs.map((m) => m.id));
    openNoticeModal({
      title: msgs.length > 1 ? `Eliminar ${msgs.length} mensajes` : 'Eliminar mensaje',
      message:
        msgs.length > 1
          ? `¿Deseas eliminar los ${msgs.length} mensajes seleccionados de esta conversación?`
          : '¿Deseas eliminar este mensaje de la conversación?',
      tone: 'danger',
      confirmLabel: 'Eliminar',
      cancelLabel: 'Cancelar',
      onConfirm: () => {
        setConversations((prev) =>
          prev.map((c) =>
            c.id === activeConversation.id
              ? { ...c, messages: c.messages.filter((m) => !idsToDelete.has(m.id)) }
              : c
          )
        );
        setSelectionMode(false);
        setSelectedMessageIds([]);
        dispatchToast(
          msgs.length > 1 ? 'Mensajes eliminados' : 'Mensaje eliminado',
          'Actualizado en la conversación.',
          'info'
        );
      },
    });
  };

  const handleStartSelection = (msg: TestChatMessage) => {
    setSelectionMode(true);
    setSelectedMessageIds([msg.id]);
  };

  const handleToggleSelectMessage = (msgId: string) => {
    setSelectedMessageIds((prev) =>
      prev.includes(msgId) ? prev.filter((id) => id !== msgId) : [...prev, msgId]
    );
  };

  const handleOpenForwardModal = (msgs: TestChatMessage[]) => {
    if (msgs.length === 0) return;
    setForwardModalState({ messages: msgs, targetIds: [], search: '' });
  };

  const handleConfirmForward = () => {
    if (!forwardModalState || forwardModalState.targetIds.length === 0) return;
    const { messages: msgsToForward, targetIds } = forwardModalState;
    const nowIso = new Date().toISOString();

    setConversations((prev) =>
      prev.map((c) => {
        if (!targetIds.includes(c.id)) return c;
        const copies: TestChatMessage[] = msgsToForward.map((m, idx) => ({
          ...m,
          id: `fwd-${Date.now()}-${idx}-${Math.random().toString(36).slice(2, 6)}`,
          sender: 'agent',
          timestamp: nowIso,
          reactions: undefined,
          isPinned: false,
          replyTo: undefined,
        }));
        return {
          ...c,
          messages: [...c.messages, ...copies],
        };
      })
    );

    dispatchToast(
      msgsToForward.length > 1 ? 'Mensajes reenviados' : 'Mensaje reenviado',
      `Enviado a ${targetIds.length} ${targetIds.length === 1 ? 'chat' : 'chats'}.`,
      'success'
    );
    setForwardModalState(null);
    setSelectionMode(false);
    setSelectedMessageIds([]);
  };

  const handleAttachmentAction = (action: AttachmentAction) => {
    if (action === 'image') {
      imageInputRef.current?.click();
    } else if (action === 'video') {
      videoInputRef.current?.click();
    } else if (action === 'document') {
      docInputRef.current?.click();
    } else if (action === 'location') {
      setLocationModalOpen(true);
    } else if (action === 'camera') {
      setCameraModalOpen(true);
    } else if (action === 'quick_reply') {
      setQuickRepliesOpen(true);
    }
  };

  const handleFileSelected = async (
    e: React.ChangeEvent<HTMLInputElement>,
    kind: 'image' | 'video' | 'document'
  ) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    const objectUrl = URL.createObjectURL(file);
    let uploadDataUrl = objectUrl;
    try {
      uploadDataUrl = await blobToDataUrl(file);
    } catch {
      uploadDataUrl = objectUrl;
    }

    if (kind === 'image') {
      void appendOutgoingMessage(
        {
          mediaType: 'image',
          mediaUrl: objectUrl,
          mediaFilename: file.name,
          text: file.name,
        },
        { text: '', mediaType: 'image', mediaUrl: uploadDataUrl, mediaFilename: file.name }
      );
    } else if (kind === 'video') {
      void appendOutgoingMessage(
        {
          mediaType: 'video',
          mediaUrl: objectUrl,
          mediaFilename: file.name,
          text: file.name,
        },
        { text: '', mediaType: 'video', mediaUrl: uploadDataUrl, mediaFilename: file.name }
      );
    } else {
      void appendOutgoingMessage(
        {
          mediaType: 'document',
          mediaUrl: objectUrl,
          mediaFilename: file.name,
          fileSizeLabel: formatFileSize(file.size),
        },
        { text: '', mediaType: 'document', mediaUrl: uploadDataUrl, mediaFilename: file.name }
      );
    }
  };

  const handleSendSticker = (sticker: StickerPayload) => {
    void appendOutgoingMessage(
      {
        mediaType: 'sticker',
        sticker,
      },
      { text: `${sticker.emoji} ${sticker.label}` }
    );
  };

  const handleSendLocation = (location: MediaLocationData) => {
    void appendOutgoingMessage(
      {
        mediaType: 'location',
        location,
      },
      { text: location.name || 'Ubicación', location }
    );
  };

  const handleCameraCapture = (dataUrl: string, caption?: string) => {
    void appendOutgoingMessage(
      {
        mediaType: 'image',
        mediaUrl: dataUrl,
        text: caption || 'Foto tomada con cámara',
      },
      { text: caption || '', mediaType: 'image', mediaUrl: dataUrl, mediaFilename: 'camara.jpg' }
    );
  };

  const handleUpdateConversationTags = (nextTags: string[]) => {
    if (!activeConversation) return;
    setConversations((prev) =>
      prev.map((c) => (c.id === activeConversation.id ? { ...c, tags: nextTags } : c))
    );
  };

  const handleToggleConversationBot = (enabled: boolean) => {
    if (!activeConversation) return;
    setConversations((prev) =>
      prev.map((c) => (c.id === activeConversation.id ? { ...c, botEnabled: enabled } : c))
    );
    if (enabled) {
      setEmojiPickerOpen(false);
      setAttachMenuOpen(false);
      setQuickRepliesOpen(false);
    }
    const waConfig = loadWhatsAppConfig();
    void setWhatsAppControlMode({
      conversationId: activeConversation.id,
      customerPhone: activeConversation.contactPhone,
      mode: enabled ? 'bot' : 'human',
      serverBaseUrl: waConfig.realtimeServerUrl,
    });
    dispatchToast(
      enabled ? 'Bot activado' : 'Has tomado el control',
      enabled
        ? 'El bot volvió a atender este chat automáticamente.'
        : 'El bot se detuvo. Ya puedes escribir y enviar mensajes.',
      enabled ? 'info' : 'success'
    );
  };

  const handleCreateNewChat = (e: React.FormEvent) => {
    e.preventDefault();
    const name = newChatName.trim();
    if (!name) return;

    const chMeta = CHANNEL_META[newChatChannel];
    const firstText =
      newChatMessage.trim() || `Hola, iniciando chat de prueba en ${chMeta.label}.`;
    const newConv: TestConversation = {
      id: `msg-test-${newChatChannel}-${Date.now()}`,
      channel: newChatChannel,
      contactName: name,
      contactPhone: `${newChatChannel}_${Date.now()}`,
      contactSubtitle: `${chMeta.label} · Chat de prueba`,
      unreadCount: 0,
      isArchived: false,
      isAssigned: true,
      messages: [
        {
          id: `m-${Date.now()}`,
          sender: 'customer',
          text: firstText,
          timestamp: new Date().toISOString(),
        },
      ],
    };

    setConversations((prev) => [newConv, ...prev]);
    setSelectedId(newConv.id);
    setNewChatName('');
    setNewChatMessage('');
    setNewChatOpen(false);
    dispatchToast('Chat de prueba creado', `${name} (${chMeta.label})`, 'success');
  };

  const scrollToMessage = (msgId: string) => {
    const el = msgDomRefs.current[msgId];
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
  };

  const rightPaneBgStyle: React.CSSProperties | undefined =
    activeChatStyle === 'whatsapp'
      ? {
          backgroundColor: isDarkResolved ? '#0B141A' : '#EFEAE2',
          backgroundImage: isDarkResolved ? WHATSAPP_PATTERN_DARK : WHATSAPP_PATTERN_LIGHT,
          backgroundSize: '24px 24px',
          backgroundPosition: '0 0, 12px 12px',
        }
      : activeChatStyle === 'telegram'
      ? {
          backgroundColor: isDarkResolved ? '#0E1621' : '#E7EFF6',
          backgroundImage: isDarkResolved ? TELEGRAM_PATTERN_DARK : TELEGRAM_PATTERN_LIGHT,
          backgroundSize: '26px 26px',
          backgroundPosition: '0 0, 13px 13px',
        }
      : undefined;

  const rightPaneBgClass =
    activeChatStyle === 'ios'
      ? 'bg-white dark:bg-black'
      : activeChatStyle === 'messenger'
      ? 'bg-white dark:bg-[#0F1014]'
      : activeChatStyle === 'slack'
      ? 'bg-[#FAFAFB] dark:bg-[#141519]'
      : activeChatStyle === 'modern'
      ? 'bg-slate-50 dark:bg-zinc-950'
      : '';

  const renderInteractiveHeader = (msg: TestChatMessage) => {
    if (!msg.headerText && !msg.templateName) return null;
    return (
      <div className="mb-1 text-[11px] font-bold opacity-90 tracking-tight">
        {msg.headerText || `Plantilla: ${msg.templateName}`}
      </div>
    );
  };

  const renderInteractiveFooterAndActions = (msg: TestChatMessage, isOut: boolean) => {
    const hasButtons = Array.isArray(msg.buttons) && msg.buttons.length > 0;
    const hasCta = Boolean(msg.ctaUrl || msg.ctaLabel);
    const hasCarousel = Array.isArray(msg.carouselCards) && msg.carouselCards.length > 0;
    if (!msg.footerText && !hasButtons && !hasCta && !hasCarousel) return null;

    const isList = msg.interactiveType === 'list';

    return (
      <div className="mt-1.5 space-y-1.5">
        {msg.footerText && (
          <p className="text-[10px] opacity-75 leading-snug">{msg.footerText}</p>
        )}

        {hasCta && msg.ctaUrl && (
          <a
            href={msg.ctaUrl}
            target="_blank"
            rel="noopener noreferrer"
            onClick={(e) => e.stopPropagation()}
            className={`mt-1 flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-xl text-[11px] font-semibold border transition-colors ${
              isOut && activeChatStyle !== 'whatsapp' && activeChatStyle !== 'telegram' && activeChatStyle !== 'slack'
                ? 'bg-white/15 border-white/30 text-white hover:bg-white/25'
                : 'bg-sky-500/10 border-sky-500/25 text-sky-600 dark:text-sky-400 hover:bg-sky-500/20'
            }`}
          >
            <ExternalLink className="w-3 h-3 shrink-0" />
            <span className="truncate">{msg.ctaLabel || 'Abrir enlace'}</span>
          </a>
        )}

        {isList && hasButtons && (
          <div
            className={`mt-1.5 rounded-xl border overflow-hidden ${
              isOut && activeChatStyle !== 'whatsapp' && activeChatStyle !== 'telegram' && activeChatStyle !== 'slack'
                ? 'border-white/25 bg-black/15'
                : 'border-zinc-200/80 dark:border-zinc-700/80 bg-black/[0.03] dark:bg-white/[0.04]'
            }`}
          >
            <div className="px-2.5 py-1.5 flex items-center gap-1.5 text-[11px] font-bold border-b border-current/10">
              <ListIcon className="w-3.5 h-3.5 shrink-0 opacity-80" />
              <span>{msg.listButtonText || 'Ver opciones'}</span>
            </div>
            <div className="divide-y divide-current/10 max-h-48 overflow-y-auto">
              {msg.buttons!.map((btn, idx) => (
                <div key={btn.id || idx} className="px-2.5 py-1.5 text-[11px]">
                  <p className="font-semibold leading-tight">
                    {btn.label || (btn as { title?: string }).title || btn.id}
                  </p>
                  {btn.description && (
                    <p className="text-[10px] opacity-75 leading-tight mt-0.5">
                      {btn.description}
                    </p>
                  )}
                </div>
              ))}
            </div>
          </div>
        )}

        {!isList && hasButtons && (
          <div className="mt-1.5 flex flex-wrap gap-1">
            {msg.buttons!.map((btn, idx) => (
              <span
                key={btn.id || idx}
                className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-xl text-[11px] font-semibold border ${
                  isOut && activeChatStyle !== 'whatsapp' && activeChatStyle !== 'telegram' && activeChatStyle !== 'slack'
                    ? 'bg-white/15 border-white/30 text-white'
                    : 'bg-zinc-100/90 dark:bg-zinc-800/90 border-zinc-200 dark:border-zinc-700 text-sky-600 dark:text-sky-400'
                }`}
              >
                <Reply className="w-3 h-3 shrink-0 opacity-75" />
                <span>{btn.label || (btn as { title?: string }).title || btn.id}</span>
              </span>
            ))}
          </div>
        )}

        {hasCarousel && (
          <div className="mt-1.5 flex gap-2 overflow-x-auto pb-1 max-w-full">
            {msg.carouselCards!.map((card, idx) => (
              <a
                key={card.id || idx}
                href={card.url}
                target="_blank"
                rel="noopener noreferrer"
                onClick={(e) => e.stopPropagation()}
                className="w-40 shrink-0 rounded-xl border border-zinc-200/80 dark:border-zinc-700/80 bg-white/90 dark:bg-zinc-900/90 text-zinc-900 dark:text-white overflow-hidden shadow-xs"
              >
                {card.imageUrl && (
                  <img
                    src={resolveMediaUrl(card.imageUrl)}
                    alt={card.buttonText}
                    className="w-full h-24 object-cover"
                  />
                )}
                <div className="p-2 space-y-1">
                  {card.bodyText && (
                    <p className="text-[10px] text-zinc-600 dark:text-zinc-300 line-clamp-2">
                      {card.bodyText}
                    </p>
                  )}
                  <span className="inline-flex items-center gap-1 text-[10px] font-bold text-sky-600 dark:text-sky-400">
                    <ExternalLink className="w-2.5 h-2.5" />
                    {card.buttonText}
                  </span>
                </div>
              </a>
            ))}
          </div>
        )}
      </div>
    );
  };

  return (
    <div className="w-full h-full">
      {/* Hidden file inputs */}
      <input
        ref={imageInputRef}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={(e) => handleFileSelected(e, 'image')}
      />
      <input
        ref={videoInputRef}
        type="file"
        accept="video/*"
        className="hidden"
        onChange={(e) => handleFileSelected(e, 'video')}
      />
      <input
        ref={docInputRef}
        type="file"
        accept=".pdf,.doc,.docx,.xls,.xlsx,.ppt,.pptx,.txt,.zip,.rar,.csv"
        className="hidden"
        onChange={(e) => handleFileSelected(e, 'document')}
      />

      {/* Workspace Mensajes Full-Height */}
      <div className="relative saas-card !p-0 !rounded-none lg:!rounded-2xl !border-0 lg:!border overflow-hidden grid grid-cols-1 lg:grid-cols-12 h-full bg-white dark:bg-zinc-950">
        {/* COLUMNA IZQUIERDA: FILTROS + LISTA */}
        <div
          className={`${
            activeConversation ? 'hidden lg:flex' : 'flex'
          } lg:col-span-4 xl:col-span-3 lg:border-r border-zinc-200/80 dark:border-zinc-800/80 flex-col min-h-0 h-full bg-white dark:bg-zinc-950`}
        >
          {/* Cabecera translúcida de la lista */}
          <div className="shrink-0 px-3 pt-3 pb-2.5 space-y-2.5 bg-white/85 dark:bg-zinc-950/85 backdrop-blur-xl border-b border-zinc-200/70 dark:border-zinc-800/70">
            {/* Segmented Control de Canales (Solo PC; en móvil baja como cápsula flotante) */}
            <div className="hidden lg:grid grid-cols-4 gap-1 p-1 rounded-xl bg-zinc-100 dark:bg-zinc-900 border border-zinc-200/60 dark:border-zinc-800">
              {(
                [
                  { id: 'all', label: 'Todos', count: channelCounts.all, color: customization.primaryColor },
                  { id: 'whatsapp', label: 'WA', count: channelCounts.whatsapp, color: '#25D366' },
                  { id: 'facebook', label: 'FB', count: channelCounts.facebook, color: '#0084FF' },
                  { id: 'instagram', label: 'IG', count: channelCounts.instagram, color: '#E1306C' },
                ] as const
              ).map((ch) => {
                const active = channelFilter === ch.id;
                return (
                  <button
                    key={ch.id}
                    type="button"
                    onClick={() => setChannelFilter(ch.id)}
                    className={`py-1.5 px-1 rounded-lg text-[11px] font-semibold transition-all active:scale-[0.97] flex items-center justify-center gap-1 ${
                      active
                        ? 'bg-white dark:bg-zinc-800 text-zinc-950 dark:text-white shadow-sm'
                        : 'text-zinc-500 dark:text-zinc-400 hover:text-zinc-800 dark:hover:text-zinc-200'
                    }`}
                  >
                    <span
                      className="w-1.5 h-1.5 rounded-full shrink-0"
                      style={{ backgroundColor: ch.color, opacity: active ? 1 : 0.45 }}
                    />
                    <span>{ch.label}</span>
                    <span className="text-[10px] tabular-nums opacity-65">{ch.count}</span>
                  </button>
                );
              })}
            </div>

            {/* Buscador estilo Spotlight + Refrescar + Botón Nuevo */}
            <div className="flex items-center gap-2">
              <div className="relative flex-1 min-w-0">
                <Search className="w-3.5 h-3.5 text-zinc-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Buscar conversación..."
                  className="w-full pl-8 pr-3 py-2 rounded-xl bg-zinc-100/90 dark:bg-zinc-900 text-base sm:text-xs text-zinc-900 dark:text-white placeholder:text-zinc-400 border border-transparent focus:border-zinc-300 dark:focus:border-zinc-700 focus:bg-white dark:focus:bg-zinc-900 focus:outline-none transition-colors"
                />
              </div>

              <button
                type="button"
                onClick={() => void handleRefresh()}
                disabled={isRefreshing}
                className="inline-flex items-center justify-center h-9 w-9 rounded-xl bg-zinc-100 dark:bg-zinc-900 text-violet-600 dark:text-violet-400 hover:bg-violet-500/15 border border-zinc-200/70 dark:border-zinc-800 active:scale-[0.96] transition-colors shrink-0 disabled:opacity-50"
                title="Sincronizar conversaciones con Octuvia API"
                aria-label="Sincronizar con Octuvia"
              >
                <RefreshCw className={`w-4 h-4 ${isRefreshing ? 'animate-spin' : ''}`} />
              </button>

              <button
                type="button"
                onClick={() => setNewChatOpen(true)}
                className="inline-flex items-center justify-center gap-1.5 h-9 px-3.5 rounded-xl text-xs font-semibold text-white active:scale-[0.96] transition-transform duration-100 ease-out whitespace-nowrap shrink-0 shadow-sm"
                style={{ backgroundColor: customization.primaryColor }}
                title="Nueva conversación de prueba"
              >
                <Plus className="w-4 h-4 shrink-0" />
                <span>Nuevo</span>
              </button>
            </div>

            {/* Filtro de estado estético (Segmented Pill Strip) */}
            <div className="flex items-center gap-1 p-1 rounded-2xl bg-zinc-100/90 dark:bg-zinc-900/90 border border-zinc-200/70 dark:border-zinc-800/80 overflow-x-auto no-scrollbar">
              {(
                [
                  { id: 'active', label: 'Activos' },
                  { id: 'unread', label: 'Sin leer' },
                  { id: 'unassigned', label: 'Sin asignar' },
                  { id: 'archived', label: 'Archivados' },
                ] as const
              ).map((sc) => {
                const isSelectedScope = listScope === sc.id;
                return (
                  <button
                    key={sc.id}
                    type="button"
                    onClick={() => setListScope(sc.id)}
                    className={`flex-1 min-w-fit px-2 py-1.5 rounded-xl text-[11px] font-semibold transition-all duration-100 ease-out active:scale-[0.97] inline-flex items-center justify-center gap-1 whitespace-nowrap ${
                      isSelectedScope
                        ? 'bg-white dark:bg-zinc-800 text-zinc-950 dark:text-white shadow-sm ring-1 ring-zinc-900/5 dark:ring-white/10'
                        : 'text-zinc-500 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-200'
                    }`}
                  >
                    <span>{sc.label}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Lista de Conversaciones */}
          <div className="flex-1 overflow-y-auto overscroll-contain pb-[calc(5rem+env(safe-area-inset-bottom,0px))] lg:pb-0 divide-y divide-zinc-100 dark:divide-zinc-900">
            {visibleConversations.length === 0 ? (
              <div className="p-8 text-center text-xs text-zinc-400">
                No hay conversaciones con estos filtros.
              </div>
            ) : (
              visibleConversations.map((conv) => {
                const isSelected = activeConversation?.id === conv.id;
                const hasUnread = conv.unreadCount > 0;
                const chMeta = CHANNEL_META[conv.channel];
                const lastMsg = conv.messages[conv.messages.length - 1];
                const timeLabel = lastMsg ? formatTime(lastMsg.timestamp) : '';

                return (
                  <button
                    key={conv.id}
                    type="button"
                    onClick={() => handleSelectConversation(conv.id)}
                    onContextMenu={(e) => {
                      e.preventDefault();
                      setMsgContextMenu(null);
                      setChatContextMenu({
                        x: e.clientX,
                        y: e.clientY,
                        convId: conv.id,
                      });
                    }}
                    className={`relative w-full text-left px-3.5 py-3 transition-all active:scale-[0.99] flex items-center gap-3 ${
                      isSelected
                        ? 'bg-emerald-500/[0.09] dark:bg-emerald-500/15'
                        : hasUnread
                        ? 'bg-emerald-500/[0.05] dark:bg-emerald-500/[0.08] hover:bg-emerald-500/[0.09]'
                        : 'hover:bg-zinc-50 dark:hover:bg-zinc-900/70'
                    }`}
                  >
                    {hasUnread && !isSelected && (
                      <span
                        className="absolute left-0 top-2 bottom-2 w-[3px] rounded-r-full"
                        style={{ backgroundColor: chMeta.color }}
                      />
                    )}
                    {/* Avatar circular con badge de canal */}
                    <div className="relative shrink-0">
                      <div
                        className="w-11 h-11 rounded-full flex items-center justify-center text-xs font-bold tracking-tight"
                        style={{
                          backgroundColor: chMeta.bg,
                          color: chMeta.color,
                        }}
                      >
                        {getInitials(conv.contactName)}
                      </div>
                      {hasUnread && (
                        <span
                          className="absolute -top-0.5 -left-0.5 w-3 h-3 rounded-full ring-2 ring-white dark:ring-zinc-950 animate-pulse"
                          style={{ backgroundColor: chMeta.color }}
                          title="Mensaje nuevo sin leer"
                        />
                      )}
                      <span
                        className="absolute -bottom-0.5 -right-0.5 px-1 py-[1px] rounded-full text-[8px] font-extrabold text-white ring-2 ring-white dark:ring-zinc-950 leading-none"
                        style={{ backgroundColor: chMeta.color }}
                      >
                        {chMeta.short}
                      </span>
                    </div>

                    {/* Contenido */}
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-semibold text-[13px] tracking-[-0.01em] text-zinc-950 dark:text-white truncate flex items-center gap-1.5 min-w-0">
                          <span className="truncate">{conv.contactName}</span>
                          {conv.contactPhone && conv.contactPhone !== conv.contactName && (
                            <span className="text-[10px] font-medium text-zinc-400 dark:text-zinc-500 truncate max-w-[110px]">
                              {conv.contactPhone}
                            </span>
                          )}
                          {conv.assignedAgentName && (
                            <span className="px-1.5 py-0.5 rounded-md bg-zinc-100 dark:bg-zinc-800 text-[9px] font-semibold text-zinc-600 dark:text-zinc-300 shrink-0 truncate max-w-[82px]">
                              {conv.assignedAgentName.split(' ')[0]}
                            </span>
                          )}
                          <span
                            className={`inline-flex items-center gap-0.5 px-1.5 py-[1px] rounded-md text-[9px] font-bold shrink-0 ${
                              conv.botEnabled !== false
                                ? 'bg-emerald-500/12 text-emerald-700 dark:text-emerald-300'
                                : 'bg-zinc-200/80 dark:bg-zinc-800 text-zinc-500 dark:text-zinc-400'
                            }`}
                            title={conv.botEnabled !== false ? 'Bot activo en este chat' : 'Bot pausado en este chat'}
                          >
                            <Bot className="w-2.5 h-2.5 shrink-0" />
                            <span>{conv.botEnabled !== false ? 'Bot' : 'Pausado'}</span>
                          </span>
                        </span>
                        <span
                          className={`text-[11px] tabular-nums shrink-0 inline-flex items-center gap-1 ${
                            hasUnread ? 'font-bold text-emerald-600 dark:text-emerald-400' : 'text-zinc-400'
                          }`}
                        >
                          {conv.isPinned && (
                            <Pin className="w-3 h-3 text-amber-500 shrink-0" />
                          )}
                          {timeLabel}
                        </span>
                      </div>

                      <div className="flex items-center justify-between gap-2 mt-0.5">
                        <p
                          className={`text-xs truncate leading-snug ${
                            hasUnread
                              ? 'font-semibold text-zinc-900 dark:text-zinc-100'
                              : 'text-zinc-500 dark:text-zinc-400'
                          }`}
                        >
                          {getMessagePreviewText(lastMsg)}
                        </p>
                        {hasUnread && (
                          <span className="inline-flex items-center gap-1 shrink-0">
                            <span
                              className="px-1.5 py-[1px] rounded-full text-[9px] font-extrabold uppercase tracking-wide text-white shadow-xs"
                              style={{ backgroundColor: chMeta.color }}
                            >
                              Nuevo · {conv.unreadCount}
                            </span>
                          </span>
                        )}
                      </div>
                    </div>
                  </button>
                );
              })
            )}
          </div>
        </div>

        {/* COLUMNA DERECHA: ÁREA DE CONVERSACIÓN */}
        <div
          className={`${
            activeConversation ? 'flex' : 'hidden lg:flex'
          } ${
            crmPanelOpen && activeConversation
              ? 'lg:col-span-5 xl:col-span-6'
              : 'lg:col-span-8 xl:col-span-9'
          } flex-col min-h-0 h-full transition-colors relative ${rightPaneBgClass}`}
          style={rightPaneBgStyle}
        >
          {activeConversation ? (
            <>
              {/* Cabecera del Chat */}
              <div
                className={`shrink-0 px-4 py-3 flex items-center justify-between gap-3 border-b ${
                  activeChatStyle === 'ios'
                    ? 'bg-zinc-50/85 dark:bg-zinc-950/85 backdrop-blur-xl border-zinc-200/70 dark:border-zinc-800/80'
                    : activeChatStyle === 'whatsapp'
                    ? 'bg-[#F0F2F5] dark:bg-[#202C33] border-zinc-200/80 dark:border-zinc-800'
                    : activeChatStyle === 'telegram'
                    ? 'bg-white/95 dark:bg-[#17212B] border-sky-100 dark:border-[#22303F]'
                    : activeChatStyle === 'messenger'
                    ? 'bg-white dark:bg-[#14151A] border-zinc-100 dark:border-zinc-800/90 shadow-[0_1px_4px_rgba(0,0,0,0.03)]'
                    : activeChatStyle === 'slack'
                    ? 'bg-white dark:bg-[#18191F] border-zinc-200 dark:border-zinc-800'
                    : 'bg-white dark:bg-zinc-900 border-zinc-200/80 dark:border-zinc-800'
                }`}
              >
                <div className="flex items-center gap-3 min-w-0">
                  <button
                    type="button"
                    onClick={() => setSelectedId(null)}
                    className="lg:hidden p-1.5 -ml-1 rounded-lg text-zinc-600 dark:text-zinc-300 hover:bg-zinc-200/60 dark:hover:bg-zinc-800"
                    aria-label="Volver a la lista"
                  >
                    <ArrowLeft className="w-5 h-5" />
                  </button>

                  <div className="relative shrink-0">
                    <div
                      className={`w-10 h-10 flex items-center justify-center text-xs font-bold ${
                        activeChatStyle === 'modern' || activeChatStyle === 'slack'
                          ? 'rounded-xl'
                          : 'rounded-full'
                      }`}
                      style={{
                        backgroundColor: CHANNEL_META[activeConversation.channel].bg,
                        color: CHANNEL_META[activeConversation.channel].color,
                      }}
                    >
                      {getInitials(activeConversation.contactName)}
                    </div>
                    <span
                      className="absolute -bottom-0.5 -right-0.5 px-1 py-[1px] rounded-full text-[8px] font-extrabold text-white ring-2 ring-white dark:ring-zinc-950 leading-none"
                      style={{
                        backgroundColor: CHANNEL_META[activeConversation.channel].color,
                      }}
                    >
                      {CHANNEL_META[activeConversation.channel].short}
                    </span>
                  </div>

                  <div className="min-w-0">
                    <h3 className="text-sm font-semibold text-zinc-950 dark:text-white truncate leading-tight">
                      {activeConversation.contactName}
                    </h3>
                    <p className="text-[11px] text-zinc-500 dark:text-zinc-400 truncate">
                      {activeConversation.contactSubtitle}
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  {/* Botón de Estado del Bot */}
                  {(() => {
                    const isBotActive = activeConversation.botEnabled !== false;
                    return (
                      <button
                        type="button"
                        onClick={() => handleToggleConversationBot(!isBotActive)}
                        className={`inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 rounded-xl text-xs font-semibold border transition-all active:scale-[0.97] whitespace-nowrap shrink-0 ${
                          isBotActive
                            ? 'bg-emerald-500/12 border-emerald-500/30 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-500/20'
                            : 'bg-zinc-100 dark:bg-zinc-800/90 border-zinc-200/80 dark:border-zinc-700 text-zinc-600 dark:text-zinc-300 hover:bg-zinc-200/70 dark:hover:bg-zinc-800'
                        }`}
                        title={
                          isBotActive
                            ? 'Bot activado · Clic para detener y tomar el control'
                            : 'Bot detenido · Clic para reactivar el bot'
                        }
                        aria-label={isBotActive ? 'Bot activado' : 'Bot detenido'}
                      >
                        <span
                          className={`w-2 h-2 rounded-full shrink-0 ${
                            isBotActive ? 'bg-emerald-500 animate-pulse' : 'bg-zinc-400'
                          }`}
                        />
                        <Bot className="w-3.5 h-3.5 shrink-0" />
                        <span className="hidden sm:inline">
                          {isBotActive ? 'Bot activo' : 'Bot pausado'}
                        </span>
                      </button>
                    );
                  })()}

                  <button
                    type="button"
                    onClick={() => setCrmPanelOpen((o) => !o)}
                    className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold border transition-all active:scale-[0.97] whitespace-nowrap shrink-0 ${
                      crmPanelOpen
                        ? 'text-white border-transparent shadow-xs'
                        : 'bg-white/90 dark:bg-zinc-800/90 border-zinc-200/80 dark:border-zinc-700 text-zinc-800 dark:text-zinc-100 hover:bg-white dark:hover:bg-zinc-800'
                    }`}
                    style={
                      crmPanelOpen ? { backgroundColor: customization.primaryColor } : undefined
                    }
                    title="Abrir panel CRM (Pedidos, Etiquetas/Notas y BOT)"
                    aria-label="Abrir panel CRM"
                  >
                    <PanelRight className="w-4 h-4 shrink-0" />
                    <span>CRM</span>
                  </button>
                </div>
              </div>

              {/* Barra de Mensaje Fijado */}
              {pinnedMessage && (
                <div className="shrink-0 px-4 py-2 bg-white/90 dark:bg-zinc-900/90 backdrop-blur-md border-b border-zinc-200/80 dark:border-zinc-800 flex items-center justify-between gap-3">
                  <button
                    type="button"
                    onClick={() => scrollToMessage(pinnedMessage.id)}
                    className="flex items-center gap-2.5 min-w-0 text-left flex-1 group"
                  >
                    <span
                      className="w-7 h-7 rounded-lg flex items-center justify-center shrink-0"
                      style={{
                        backgroundColor: `${customization.primaryColor}18`,
                        color: customization.primaryColor,
                      }}
                    >
                      <Pin className="w-3.5 h-3.5" />
                    </span>
                    <div className="min-w-0">
                      <p className="text-[10px] font-bold uppercase tracking-wider text-zinc-400">
                        Mensaje fijado
                      </p>
                      <p className="text-xs font-medium text-zinc-800 dark:text-zinc-200 truncate group-hover:underline">
                        {getMessagePreviewText(pinnedMessage)}
                      </p>
                    </div>
                  </button>

                  <button
                    type="button"
                    onClick={() => void handleTogglePin(pinnedMessage)}
                    className="p-1.5 rounded-lg text-zinc-400 hover:text-rose-500 hover:bg-zinc-100 dark:hover:bg-zinc-800 transition-colors shrink-0"
                    title="Desfijar mensaje"
                    aria-label="Desfijar mensaje"
                  >
                    <PinOff className="w-3.5 h-3.5" />
                  </button>
                </div>
              )}

              {/* Lista de Mensajes */}
              <div className="flex-1 overflow-y-auto overflow-x-hidden overscroll-contain px-3 sm:px-6 py-4 sm:py-5 space-y-3.5">
                {activeConversation.messages.map((msg) => {
                  const isOut = msg.sender === 'agent';
                  const time = formatTime(msg.timestamp);
                  const isStandaloneCard = Boolean(msg.mediaType);
                  const isMsgSelected = selectedMessageIds.includes(msg.id);

                  return (
                    <div
                      key={msg.id}
                      ref={(el) => {
                        msgDomRefs.current[msg.id] = el;
                      }}
                      onClick={() => {
                        if (selectionMode) handleToggleSelectMessage(msg.id);
                      }}
                      className={`group/msg w-full flex flex-col transition-colors ${
                        isOut ? 'items-end' : 'items-start'
                      } ${
                        selectionMode
                          ? `cursor-pointer rounded-2xl px-2 py-1 ${
                              isMsgSelected
                                ? 'bg-emerald-500/10 dark:bg-emerald-500/15'
                                : 'hover:bg-black/[0.03] dark:hover:bg-white/[0.03]'
                            }`
                          : ''
                      }`}
                    >
                      <div
                        className={`relative flex flex-col sm:flex-row sm:items-center gap-1 sm:gap-1.5 max-w-[85%] sm:max-w-[76%] min-w-0 ${
                          isOut ? 'items-end sm:flex-row-reverse' : 'items-start sm:flex-row'
                        }`}
                      >
                        {selectionMode && (
                          <span
                            className={`w-5 h-5 rounded-full border flex items-center justify-center shrink-0 transition-colors ${
                              isMsgSelected
                                ? 'bg-emerald-500 border-emerald-500 text-white'
                                : 'border-zinc-300 dark:border-zinc-600 bg-white/80 dark:bg-zinc-900/80'
                            }`}
                          >
                            {isMsgSelected && <Check className="w-3 h-3" />}
                          </span>
                        )}

                        {/* Contenido del Mensaje */}
                        <div
                          onContextMenu={(e) => {
                            e.preventDefault();
                            e.stopPropagation();
                            setChatContextMenu(null);
                            setMsgContextMenu({
                              x: e.clientX,
                              y: e.clientY,
                              msg,
                            });
                          }}
                          className="relative max-w-full min-w-0"
                        >
                          {/* Quoted Reply (si responde a otro mensaje en card standalone) */}
                          {isStandaloneCard && msg.replyTo && (
                            <button
                              type="button"
                              onClick={() => scrollToMessage(msg.replyTo!.id)}
                              className="mb-1.5 block w-full max-w-full overflow-hidden text-left px-3 py-1.5 rounded-xl bg-white/85 dark:bg-zinc-900/85 border-l-3 border-zinc-400 dark:border-zinc-500 shadow-xs text-[11px]"
                            >
                              <p className="font-bold text-zinc-800 dark:text-zinc-200 truncate">
                                {msg.replyTo.senderName}
                              </p>
                              <p className="text-zinc-500 dark:text-zinc-400 truncate">
                                {msg.replyTo.text}
                              </p>
                            </button>
                          )}

                          {/* 1. Audio Card (sin burbuja) */}
                          {msg.mediaType === 'audio' ? (
                            <StandaloneAudioCard
                              audioUrl={msg.mediaUrl ? resolveMediaUrl(msg.mediaUrl) : undefined}
                              durationSec={msg.durationSec}
                              isOut={isOut}
                              timeLabel={time}
                              chatStyle={activeChatStyle}
                              primaryColor={customization.primaryColor}
                              onMediaError={() =>
                                void triggerResolveOctuviaMedia(activeConversation.id, msg)
                              }
                            />
                          ) : msg.mediaType === 'document' ? (
                            /* 2. Document Card (sin mostrar la URL) */
                            <StandaloneDocumentCard
                              filename={msg.mediaFilename || 'Documento.pdf'}
                              fileSizeLabel={msg.fileSizeLabel}
                              fileUrl={msg.mediaUrl ? resolveMediaUrl(msg.mediaUrl) : undefined}
                              isOut={isOut}
                              timeLabel={time}
                              onPreview={(url, filename) => setPreviewDoc({ url, filename })}
                            />
                          ) : msg.mediaType === 'video' ? (
                            /* 3. Video Card con reproductor propio */
                            <StandaloneVideoPlayerCard
                              videoUrl={msg.mediaUrl ? resolveMediaUrl(msg.mediaUrl) : undefined}
                              caption={msg.text}
                              durationSec={msg.durationSec}
                              isOut={isOut}
                              timeLabel={time}
                              chatStyle={activeChatStyle}
                              primaryColor={customization.primaryColor}
                              onMediaError={() =>
                                void triggerResolveOctuviaMedia(activeConversation.id, msg)
                              }
                            />
                          ) : msg.mediaType === 'location' && msg.location ? (
                            /* 4. Location Card moderno (sin burbuja) */
                            <StandaloneLocationCard
                              location={msg.location}
                              isOut={isOut}
                              timeLabel={time}
                              chatStyle={activeChatStyle}
                              primaryColor={customization.primaryColor}
                            />
                          ) : msg.mediaType === 'sticker' && msg.sticker ? (
                            /* 5. Sticker Card (sin burbuja) */
                            <StandaloneStickerCard
                              sticker={msg.sticker}
                              isOut={isOut}
                              timeLabel={time}
                            />
                          ) : msg.mediaType === 'image' && msg.mediaUrl ? (
                            /* 6. Image Card (sin burbuja) */
                            <StandaloneImageCard
                              imageUrl={resolveMediaUrl(msg.mediaUrl)}
                              caption={msg.text}
                              isOut={isOut}
                              timeLabel={time}
                              onPreview={(url) => setLightboxImageUrl(url)}
                              onMediaError={() =>
                                void triggerResolveOctuviaMedia(activeConversation.id, msg)
                              }
                            />
                          ) : activeChatStyle === 'ios' ? (
                            /* Burbuja de Texto estilo iOS */
                            <div className={`flex flex-col max-w-full min-w-0 ${isOut ? 'items-end' : 'items-start'}`}>
                              <div
                                className={`max-w-full overflow-hidden px-3.5 py-2 text-[13px] leading-relaxed ${
                                  isOut
                                    ? 'rounded-[20px] rounded-br-[6px] bg-[#007AFF] text-white'
                                    : 'rounded-[20px] rounded-bl-[6px] bg-[#E9E9EB] dark:bg-[#262629] text-zinc-900 dark:text-zinc-100'
                                }`}
                              >
                                {msg.replyTo && (
                                  <button
                                    type="button"
                                    onClick={() => scrollToMessage(msg.replyTo!.id)}
                                    className={`mb-1.5 block w-full max-w-full overflow-hidden text-left px-2.5 py-1 rounded-xl border-l-2 text-[11px] ${
                                      isOut
                                        ? 'bg-white/15 border-white/80 text-white/95'
                                        : 'bg-black/5 dark:bg-white/10 border-zinc-400 text-zinc-700 dark:text-zinc-200'
                                    }`}
                                  >
                                    <p className="font-bold truncate">{msg.replyTo.senderName}</p>
                                    <p className="opacity-85 truncate">{msg.replyTo.text}</p>
                                  </button>
                                )}
                                {renderInteractiveHeader(msg)}
                                <span className="whitespace-pre-wrap break-words">{msg.text}</span>
                                {renderInteractiveFooterAndActions(msg, isOut)}
                              </div>
                              <span className="text-[10px] text-zinc-400 mt-0.5 px-1.5 inline-flex items-center gap-1">
                                {msg.isPinned && <Pin className="w-2.5 h-2.5 text-amber-500" />}
                                {isOut ? `Entregado · ${time}` : time}
                              </span>
                            </div>
                          ) : activeChatStyle === 'whatsapp' ? (
                            /* Burbuja de Texto estilo WhatsApp */
                            <div
                              className={`max-w-full overflow-hidden px-3 py-2 text-[13px] leading-relaxed shadow-xs ${
                                isOut
                                  ? 'rounded-xl rounded-tr-xs bg-[#D9FDD3] dark:bg-[#005C4B] text-zinc-900 dark:text-zinc-100'
                                  : 'rounded-xl rounded-tl-xs bg-white dark:bg-[#202C33] text-zinc-900 dark:text-zinc-100'
                              }`}
                            >
                              {msg.replyTo && (
                                <button
                                  type="button"
                                  onClick={() => scrollToMessage(msg.replyTo!.id)}
                                  className="mb-1.5 block w-full max-w-full overflow-hidden text-left px-2.5 py-1 rounded-lg bg-black/5 dark:bg-black/25 border-l-3 border-emerald-500 text-[11px]"
                                >
                                  <p className="font-bold text-emerald-700 dark:text-emerald-400 truncate">
                                    {msg.replyTo.senderName}
                                  </p>
                                  <p className="text-zinc-600 dark:text-zinc-300 truncate">
                                    {msg.replyTo.text}
                                  </p>
                                </button>
                              )}
                              {renderInteractiveHeader(msg)}
                              <span className="whitespace-pre-wrap break-words">{msg.text}</span>
                              {renderInteractiveFooterAndActions(msg, isOut)}
                              <span className="inline-flex items-center gap-0.5 text-[10px] text-zinc-500 dark:text-zinc-300/80 ml-2 align-bottom">
                                {msg.isPinned && <Pin className="w-2.5 h-2.5 text-amber-500 mr-0.5" />}
                                {time}
                                {isOut &&
                                  (msg.status === 'failed' ? (
                                    <span
                                      title={msg.errorMessage || 'No entregado por WhatsApp'}
                                      className="inline-flex items-center gap-0.5 text-rose-600 dark:text-rose-400 font-bold ml-0.5"
                                    >
                                      <AlertCircle className="w-3.5 h-3.5" />
                                      <span>No entregado</span>
                                    </span>
                                  ) : msg.status === 'read' ? (
                                    <CheckCheck className="w-3.5 h-3.5 text-[#53BDEB]" />
                                  ) : msg.status === 'delivered' ? (
                                    <CheckCheck className="w-3.5 h-3.5 text-zinc-400" />
                                  ) : (
                                    <Check className="w-3.5 h-3.5 text-zinc-400" />
                                  ))}
                              </span>
                              {isOut && msg.status === 'failed' && msg.errorMessage && (
                                <p className="mt-1 text-[10px] text-rose-600 dark:text-rose-400 font-semibold leading-tight">
                                  ⚠ {msg.errorMessage}
                                </p>
                              )}
                            </div>
                          ) : activeChatStyle === 'telegram' ? (
                            /* Burbuja de Texto estilo Telegram */
                            <div
                              className={`max-w-full overflow-hidden px-3.5 py-2 text-[13px] leading-relaxed shadow-xs ${
                                isOut
                                  ? 'rounded-2xl rounded-br-[4px] bg-[#EFFDDE] dark:bg-[#2B5278] text-zinc-900 dark:text-white border border-emerald-200/70 dark:border-[#376898]'
                                  : 'rounded-2xl rounded-bl-[4px] bg-white dark:bg-[#182533] text-zinc-900 dark:text-zinc-100 border border-sky-100/90 dark:border-[#243447]'
                              }`}
                            >
                              {msg.replyTo && (
                                <button
                                  type="button"
                                  onClick={() => scrollToMessage(msg.replyTo!.id)}
                                  className="mb-1.5 block w-full max-w-full overflow-hidden text-left px-2.5 py-1 rounded-lg bg-[#2AABEE]/10 dark:bg-[#2AABEE]/18 border-l-3 border-[#2AABEE] text-[11px]"
                                >
                                  <p className="font-bold text-[#1D8AC6] dark:text-[#64C4F7] truncate">
                                    {msg.replyTo.senderName}
                                  </p>
                                  <p className="text-zinc-600 dark:text-zinc-300 truncate">
                                    {msg.replyTo.text}
                                  </p>
                                </button>
                              )}
                              {renderInteractiveHeader(msg)}
                              <span className="whitespace-pre-wrap break-words">{msg.text}</span>
                              {renderInteractiveFooterAndActions(msg, isOut)}
                              <span className="inline-flex items-center gap-0.5 text-[10px] text-emerald-700/70 dark:text-sky-200/80 ml-2 align-bottom">
                                {msg.isPinned && <Pin className="w-2.5 h-2.5 text-amber-500 mr-0.5" />}
                                {time}
                                {isOut &&
                                  (msg.status === 'failed' ? (
                                    <span
                                      title={msg.errorMessage || 'No entregado por WhatsApp'}
                                      className="inline-flex items-center gap-0.5 text-rose-600 dark:text-rose-400 font-bold ml-0.5"
                                    >
                                      <AlertCircle className="w-3.5 h-3.5" />
                                      <span>No entregado</span>
                                    </span>
                                  ) : msg.status === 'read' ? (
                                    <CheckCheck className="w-3.5 h-3.5 text-[#2AABEE] dark:text-[#64C4F7]" />
                                  ) : msg.status === 'delivered' ? (
                                    <CheckCheck className="w-3.5 h-3.5 text-zinc-400" />
                                  ) : (
                                    <Check className="w-3.5 h-3.5 text-zinc-400" />
                                  ))}
                              </span>
                              {isOut && msg.status === 'failed' && msg.errorMessage && (
                                <p className="mt-1 text-[10px] text-rose-600 dark:text-rose-400 font-semibold leading-tight">
                                  ⚠ {msg.errorMessage}
                                </p>
                              )}
                            </div>
                          ) : activeChatStyle === 'messenger' ? (
                            /* Burbuja de Texto estilo Messenger */
                            <div className={`flex flex-col max-w-full min-w-0 ${isOut ? 'items-end' : 'items-start'}`}>
                              <div
                                className={`max-w-full overflow-hidden px-4 py-2 text-[13px] leading-relaxed ${
                                  isOut
                                    ? 'rounded-[22px] rounded-br-[6px] text-white shadow-sm'
                                    : 'rounded-[22px] rounded-bl-[6px] bg-[#F0F0F0] dark:bg-[#2A2B30] text-zinc-900 dark:text-zinc-100'
                                }`}
                                style={isOut ? { background: MESSENGER_GRADIENT } : undefined}
                              >
                                {msg.replyTo && (
                                  <button
                                    type="button"
                                    onClick={() => scrollToMessage(msg.replyTo!.id)}
                                    className={`mb-1.5 block w-full max-w-full overflow-hidden text-left px-2.5 py-1 rounded-xl border-l-2 text-[11px] ${
                                      isOut
                                        ? 'bg-white/15 border-white/80 text-white'
                                        : 'bg-black/5 dark:bg-white/10 border-[#0099FF] text-zinc-700 dark:text-zinc-200'
                                    }`}
                                  >
                                    <p className="font-bold truncate">{msg.replyTo.senderName}</p>
                                    <p className="opacity-85 truncate">{msg.replyTo.text}</p>
                                  </button>
                                )}
                                {renderInteractiveHeader(msg)}
                                <span className="whitespace-pre-wrap break-words">{msg.text}</span>
                                {renderInteractiveFooterAndActions(msg, isOut)}
                              </div>
                              <span className="text-[10px] text-zinc-400 mt-0.5 px-1.5 inline-flex items-center gap-1">
                                {msg.isPinned && <Pin className="w-2.5 h-2.5 text-amber-500" />}
                                {time}
                              </span>
                            </div>
                          ) : activeChatStyle === 'slack' ? (
                            /* Burbuja de Texto estilo Workspace / Slack */
                            <div className={`flex flex-col max-w-full min-w-0 ${isOut ? 'items-end' : 'items-start'}`}>
                              <div
                                className={`max-w-full overflow-hidden px-3.5 py-2.5 text-[13px] leading-relaxed rounded-xl border shadow-2xs ${
                                  isOut
                                    ? 'bg-[#FBF7FC] dark:bg-[#241A29] border-[#4A154B]/20 dark:border-[#9E4FA1]/35 border-l-4 border-l-[#4A154B] dark:border-l-[#C084FC] text-zinc-900 dark:text-zinc-100'
                                    : 'bg-white dark:bg-[#1B1D24] border-zinc-200 dark:border-zinc-800 border-l-4 border-l-zinc-300 dark:border-l-zinc-600 text-zinc-900 dark:text-zinc-100'
                                }`}
                              >
                                <div className="flex items-center justify-between gap-3 mb-1">
                                  <span className="text-[11px] font-bold text-zinc-800 dark:text-zinc-200 truncate">
                                    {isOut ? 'Agente' : activeConversation.contactName}
                                  </span>
                                  <span className="font-mono text-[10px] text-zinc-400 shrink-0 inline-flex items-center gap-1">
                                    {msg.isPinned && <Pin className="w-2.5 h-2.5 text-amber-500" />}
                                    {time}
                                  </span>
                                </div>
                                {msg.replyTo && (
                                  <button
                                    type="button"
                                    onClick={() => scrollToMessage(msg.replyTo!.id)}
                                    className="mb-1.5 block w-full max-w-full overflow-hidden text-left px-2.5 py-1 rounded-lg bg-zinc-100 dark:bg-zinc-800/80 border-l-2 border-[#4A154B] dark:border-[#C084FC] text-[11px]"
                                  >
                                    <p className="font-bold truncate">{msg.replyTo.senderName}</p>
                                    <p className="opacity-80 truncate">{msg.replyTo.text}</p>
                                  </button>
                                )}
                                {renderInteractiveHeader(msg)}
                                <span className="whitespace-pre-wrap break-words">{msg.text}</span>
                                {renderInteractiveFooterAndActions(msg, isOut)}
                              </div>
                            </div>
                          ) : (
                            /* Burbuja de Texto estilo Moderno SaaS */
                            <div className={`flex flex-col max-w-full min-w-0 ${isOut ? 'items-end' : 'items-start'}`}>
                              <div
                                className={`max-w-full overflow-hidden px-3.5 py-2 text-[13px] leading-relaxed ${
                                  isOut
                                    ? 'rounded-2xl rounded-br-sm text-white shadow-xs'
                                    : 'rounded-2xl rounded-bl-sm bg-white dark:bg-zinc-900 border border-zinc-200/90 dark:border-zinc-800 text-zinc-900 dark:text-zinc-100'
                                }`}
                                style={isOut ? { backgroundColor: customization.primaryColor } : undefined}
                              >
                                {msg.replyTo && (
                                  <button
                                    type="button"
                                    onClick={() => scrollToMessage(msg.replyTo!.id)}
                                    className={`mb-1.5 block w-full max-w-full overflow-hidden text-left px-2.5 py-1 rounded-lg border-l-2 text-[11px] ${
                                      isOut
                                        ? 'bg-white/15 border-white/80 text-white'
                                        : 'bg-zinc-100 dark:bg-zinc-800 border-zinc-400 text-zinc-700 dark:text-zinc-300'
                                    }`}
                                  >
                                    <p className="font-bold truncate">{msg.replyTo.senderName}</p>
                                    <p className="opacity-85 truncate">{msg.replyTo.text}</p>
                                  </button>
                                )}
                                {renderInteractiveHeader(msg)}
                                <span className="whitespace-pre-wrap break-words">{msg.text}</span>
                                {renderInteractiveFooterAndActions(msg, isOut)}
                              </div>
                              <span className="text-[10px] text-zinc-400 mt-0.5 px-1 inline-flex items-center gap-1">
                                {msg.isPinned && <Pin className="w-2.5 h-2.5 text-amber-500" />}
                                {time}
                              </span>
                            </div>
                          )}

                          {/* Badge Fijado en Cards sin burbuja */}
                          {isStandaloneCard && msg.isPinned && (
                            <span className="absolute -top-2 -right-2 w-5 h-5 rounded-full bg-amber-500 text-white flex items-center justify-center shadow-sm">
                              <Pin className="w-2.5 h-2.5" />
                            </span>
                          )}
                        </div>

                        {/* Barra de Acciones Flotante: Responder, Fijar, Reaccionar */}
                        <div className="relative opacity-100 sm:opacity-0 sm:group-hover/msg:opacity-100 transition-opacity flex items-center gap-0.5 px-1 py-0.5 rounded-full bg-white/95 dark:bg-zinc-900/95 border border-zinc-200/80 dark:border-zinc-700/80 shadow-sm shrink-0">
                          <button
                            type="button"
                            onClick={() =>
                              setReactionPickerMsgId((prev) => (prev === msg.id ? null : msg.id))
                            }
                            className="p-1.5 rounded-full text-zinc-500 hover:text-amber-500 hover:bg-zinc-100 dark:hover:bg-zinc-800 transition-colors"
                            title="Reaccionar (Octuvia API)"
                            aria-label="Reaccionar al mensaje"
                          >
                            <SmilePlus className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleStartReply(msg)}
                            className="p-1.5 rounded-full text-zinc-500 hover:text-sky-500 hover:bg-zinc-100 dark:hover:bg-zinc-800 transition-colors"
                            title="Responder mensaje (Octuvia API)"
                            aria-label="Responder mensaje"
                          >
                            <Reply className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => void handleTogglePin(msg)}
                            className={`p-1.5 rounded-full transition-colors ${
                              msg.isPinned
                                ? 'text-amber-500 bg-amber-500/10'
                                : 'text-zinc-500 hover:text-amber-500 hover:bg-zinc-100 dark:hover:bg-zinc-800'
                            }`}
                            title={msg.isPinned ? 'Desfijar mensaje' : 'Fijar mensaje (Octuvia API)'}
                            aria-label={msg.isPinned ? 'Desfijar mensaje' : 'Fijar mensaje'}
                          >
                            <Pin className="w-3.5 h-3.5" />
                          </button>

                          {/* Selector rápido de reacciones */}
                          {reactionPickerMsgId === msg.id && (
                            <div
                              className={`absolute bottom-full mb-1.5 z-30 flex items-center gap-0.5 px-2 py-1 rounded-full bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-700 shadow-xl ${
                                isOut ? 'right-0' : 'left-0'
                              }`}
                            >
                              {QUICK_REACTIONS.map((emoji) => (
                                <button
                                  key={emoji}
                                  type="button"
                                  onClick={() => void handleToggleReaction(msg, emoji)}
                                  className="w-7 h-7 rounded-full hover:bg-zinc-100 dark:hover:bg-zinc-800 flex items-center justify-center text-base transition-transform hover:scale-125"
                                >
                                  {emoji}
                                </button>
                              ))}
                            </div>
                          )}
                        </div>
                      </div>

                      {/* Pills de Reacciones Activas */}
                      {msg.reactions && msg.reactions.length > 0 && (
                        <div className="flex flex-wrap items-center gap-1 mt-1 px-1">
                          {msg.reactions.map((emoji) => (
                            <button
                              key={emoji}
                              type="button"
                              onClick={() => void handleToggleReaction(msg, emoji)}
                              className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-white dark:bg-zinc-900 border border-zinc-200/90 dark:border-zinc-700/90 shadow-xs text-xs hover:scale-105 transition-transform"
                              title="Toca para quitar reacción"
                            >
                              <span>{emoji}</span>
                            </button>
                          ))}
                        </div>
                      )}
                    </div>
                  );
                })}
                <div ref={messagesEndRef} />
              </div>

              {/* Barra de Selección Múltiple */}
              {selectionMode && (
                <div className="shrink-0 px-4 py-2.5 bg-white/95 dark:bg-zinc-900/95 backdrop-blur-xl border-t border-zinc-200/80 dark:border-zinc-800 flex items-center justify-between gap-2 flex-wrap">
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setSelectionMode(false);
                        setSelectedMessageIds([]);
                      }}
                      className="p-1.5 rounded-lg text-zinc-500 hover:text-zinc-900 dark:hover:text-white hover:bg-zinc-100 dark:hover:bg-zinc-800 transition-colors"
                      aria-label="Cancelar selección"
                    >
                      <X className="w-4 h-4" />
                    </button>
                    <span className="text-xs font-bold text-zinc-900 dark:text-white">
                      {selectedMessageIds.length}{' '}
                      {selectedMessageIds.length === 1 ? 'seleccionado' : 'seleccionados'}
                    </span>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      disabled={selectedMessageIds.length === 0}
                      onClick={() => {
                        const chosen = activeConversation.messages.filter((m) =>
                          selectedMessageIds.includes(m.id)
                        );
                        void handleCopyMessages(chosen);
                      }}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold bg-zinc-100 dark:bg-zinc-800 text-zinc-800 dark:text-zinc-100 hover:bg-zinc-200 dark:hover:bg-zinc-700 disabled:opacity-40 whitespace-nowrap shrink-0"
                    >
                      <Copy className="w-3.5 h-3.5" />
                      <span>Copiar</span>
                    </button>
                    <button
                      type="button"
                      disabled={selectedMessageIds.length === 0}
                      onClick={() => {
                        const chosen = activeConversation.messages.filter((m) =>
                          selectedMessageIds.includes(m.id)
                        );
                        handleOpenForwardModal(chosen);
                      }}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold bg-zinc-100 dark:bg-zinc-800 text-zinc-800 dark:text-zinc-100 hover:bg-zinc-200 dark:hover:bg-zinc-700 disabled:opacity-40 whitespace-nowrap shrink-0"
                    >
                      <Forward className="w-3.5 h-3.5" />
                      <span>Reenviar</span>
                    </button>
                    <button
                      type="button"
                      disabled={selectedMessageIds.length === 0}
                      onClick={() => {
                        const chosen = activeConversation.messages.filter((m) =>
                          selectedMessageIds.includes(m.id)
                        );
                        handleDeleteMessages(chosen);
                      }}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold bg-rose-500/10 text-rose-600 dark:text-rose-400 hover:bg-rose-500/20 disabled:opacity-40 whitespace-nowrap shrink-0"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      <span>Eliminar</span>
                    </button>
                  </div>
                </div>
              )}

              {/* Barra de Respuesta Activa (Reply) */}
              {replyingTo && (
                <div className="shrink-0 px-4 py-2 bg-white/95 dark:bg-zinc-900/95 border-t border-zinc-200/80 dark:border-zinc-800 flex items-center justify-between gap-3">
                  <div className="flex items-center gap-2.5 min-w-0 flex-1 border-l-3 pl-2.5" style={{ borderColor: customization.primaryColor }}>
                    <div className="min-w-0">
                      <p className="text-[11px] font-bold text-zinc-900 dark:text-white truncate">
                        Respondiendo a {replyingTo.senderName}
                      </p>
                      <p className="text-xs text-zinc-500 dark:text-zinc-400 truncate">
                        {replyingTo.text}
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setReplyingTo(null)}
                    className="p-1 rounded-lg text-zinc-400 hover:text-zinc-700 dark:hover:text-zinc-200 shrink-0"
                    aria-label="Cancelar respuesta"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              )}

              {/* Compositor de Mensajes + Popovers (o Barra Bloqueada si el Bot está activo) */}
              <div className="relative shrink-0">
                {activeConversation.botEnabled !== false ? (
                  <div className="px-3 sm:px-4 pt-2 pb-[calc(0.75rem+env(safe-area-inset-bottom,0px))] sm:py-3">
                    <div className="w-full flex items-center justify-between gap-3 px-3.5 py-2 rounded-[28px] bg-white/95 dark:bg-zinc-900/95 border border-emerald-500/35 shadow-[0_2px_14px_rgba(16,185,129,0.12)]">
                      <div className="flex items-center gap-2.5 min-w-0">
                        <span className="w-8 h-8 rounded-full bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 flex items-center justify-center shrink-0">
                          <Bot className="w-4 h-4" />
                        </span>
                        <div className="min-w-0">
                          <p className="text-xs font-bold text-zinc-900 dark:text-white truncate flex items-center gap-1.5">
                            <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse shrink-0" />
                            <span className="truncate">Bot activo en este chat</span>
                          </p>
                          <p className="text-[11px] text-zinc-500 dark:text-zinc-400 truncate">
                            Toma el control para detener el bot y escribir.
                          </p>
                        </div>
                      </div>

                      <button
                        type="button"
                        onClick={() => handleToggleConversationBot(false)}
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full text-xs font-semibold text-white shadow-sm hover:opacity-95 active:scale-95 transition-all whitespace-nowrap shrink-0"
                        style={{ backgroundColor: customization.primaryColor }}
                      >
                        <Hand className="w-3.5 h-3.5 shrink-0" />
                        <span>Tomar el control</span>
                      </button>
                    </div>
                  </div>
                ) : (
                  <>
                    {emojiPickerOpen && (
                      <MessageEmojiStickerPicker
                        onSelectEmoji={(emoji) => setDraft((prev) => `${prev}${emoji}`)}
                        onSelectSticker={handleSendSticker}
                        onClose={() => setEmojiPickerOpen(false)}
                        primaryColor={customization.primaryColor}
                      />
                    )}

                    {attachMenuOpen && (
                      <MessageAttachmentMenu
                        onSelect={handleAttachmentAction}
                        onClose={() => setAttachMenuOpen(false)}
                      />
                    )}

                    {quickRepliesOpen && (
                      <MessageQuickRepliesPopover
                        items={quickReplies}
                        onSelect={(body) => setDraft(body)}
                        onClose={() => setQuickRepliesOpen(false)}
                      />
                    )}

                    <MessageM3Composer
                      draft={draft}
                      onDraftChange={handleDraftChange}
                      onSendText={handleSendText}
                      onSendAudio={handleSendAudio}
                      placeholder={`Mensaje para ${activeConversation.contactName}...`}
                      chatStyle={activeChatStyle}
                      primaryColor={customization.primaryColor}
                      emojiPickerOpen={emojiPickerOpen}
                      attachMenuOpen={attachMenuOpen}
                      onToggleEmojiPicker={() => {
                        setEmojiPickerOpen((o) => !o);
                        setAttachMenuOpen(false);
                        setQuickRepliesOpen(false);
                      }}
                      onToggleAttachMenu={() => {
                        setAttachMenuOpen((o) => !o);
                        setEmojiPickerOpen(false);
                        setQuickRepliesOpen(false);
                      }}
                      onNotify={(title, message, type) => dispatchToast(title, message, type)}
                    />
                  </>
                )}
              </div>
            </>
          ) : (
            <div className="flex-1 flex flex-col items-center justify-center p-8 text-center">
              <div className="w-16 h-16 rounded-3xl bg-white dark:bg-zinc-900 border border-zinc-200/80 dark:border-zinc-800 shadow-sm flex items-center justify-center mb-4">
                <Inbox className="w-7 h-7 text-zinc-400 dark:text-zinc-500" />
              </div>
              <h2 className="text-base font-semibold tracking-[-0.015em] text-zinc-900 dark:text-white">
                Ninguna conversación abierta
              </h2>
              <p className="text-xs text-zinc-500 dark:text-zinc-400 max-w-xs mt-1.5 leading-relaxed">
                Selecciona un chat de la izquierda solo cuando quieras leerlo o responder.
              </p>

              <div className="flex flex-wrap items-center justify-center gap-2 mt-5">
                <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-[11px] font-semibold bg-white/80 dark:bg-zinc-900/80 border border-zinc-200/70 dark:border-zinc-800 text-zinc-700 dark:text-zinc-200">
                  <span
                    className="w-1.5 h-1.5 rounded-full"
                    style={{
                      backgroundColor:
                        activeChatStyle === 'modern'
                          ? customization.primaryColor
                          : activeStyleMeta.accentHex,
                    }}
                  />
                  Estilo activo: {activeStyleMeta.name}
                </span>
              </div>

              <p className="text-[11px] text-zinc-400 mt-6">
                Atajo rápido: pulsa{' '}
                <kbd className="px-1.5 py-0.5 rounded-md bg-zinc-200/80 dark:bg-zinc-800 font-mono text-[10px] text-zinc-700 dark:text-zinc-300">
                  Esc
                </kbd>{' '}
                en cualquier momento para cerrar un chat abierto.
              </p>
            </div>
          )}
        </div>

        {/* PANEL CRM LATERAL (3 PESTAÑAS: PEDIDOS, ETIQUETAS/NOTAS, BOT) */}
        {crmPanelOpen && activeConversation && (
          <>
            <div
              onClick={() => setCrmPanelOpen(false)}
              className="lg:hidden fixed inset-0 bg-black/45 backdrop-blur-xs z-30"
            />
            <div className="fixed lg:static inset-y-0 right-0 w-[90vw] max-w-[380px] lg:w-auto lg:max-w-none lg:col-span-3 z-40 shadow-2xl lg:shadow-none min-h-0 h-full">
              <MessageCrmPanel
                conversation={activeConversation}
                onClose={() => setCrmPanelOpen(false)}
                onUpdateTags={handleUpdateConversationTags}
                onToggleBotEnabled={handleToggleConversationBot}
                onSendChatMessage={(text) => {
                  if (activeConversation.botEnabled !== false) {
                    handleToggleConversationBot(false);
                  }
                  void appendOutgoingMessage({ text }, { text });
                }}
                onSendCtaMessage={(text, ctaLabel, ctaUrl) => {
                  if (activeConversation.botEnabled !== false) {
                    handleToggleConversationBot(false);
                  }
                  void appendOutgoingMessage(
                    { text, interactiveType: 'cta_url', ctaLabel, ctaUrl },
                    { text, ctaLabel, ctaUrl }
                  );
                }}
                onInsertSuggestedReply={(text) => {
                  if (activeConversation.botEnabled !== false) {
                    handleToggleConversationBot(false);
                  }
                  setDraft(text);
                  if (typeof window !== 'undefined' && window.innerWidth < 1024) {
                    setCrmPanelOpen(false);
                  }
                }}
              />
            </div>
          </>
        )}
      </div>

      {/* CÁPSULA FLOTANTE INFERIOR DE CANALES (Solo Responsive Móvil en Lista de Mensajes) */}
      {!activeConversation && (
        <div
          role="tablist"
          aria-label="Canales de mensajería"
          className="lg:hidden fixed bottom-[calc(0.875rem+env(safe-area-inset-bottom,0px))] left-1/2 -translate-x-1/2 z-30 w-[calc(100%-2rem)] max-w-sm p-1.5 rounded-full bg-white/92 dark:bg-zinc-900/92 backdrop-blur-xl border border-zinc-200/80 dark:border-zinc-700/80 shadow-[0_8px_30px_rgba(0,0,0,0.14)] grid grid-cols-4 gap-1"
        >
          {(
            [
              { id: 'all', label: 'Todos', count: channelCounts.all, color: customization.primaryColor },
              { id: 'whatsapp', label: 'WA', count: channelCounts.whatsapp, color: '#25D366' },
              { id: 'facebook', label: 'FB', count: channelCounts.facebook, color: '#0084FF' },
              { id: 'instagram', label: 'IG', count: channelCounts.instagram, color: '#E1306C' },
            ] as const
          ).map((ch) => {
            const active = channelFilter === ch.id;
            return (
              <button
                key={ch.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setChannelFilter(ch.id)}
                className={`py-2 px-1.5 rounded-full text-[11px] font-semibold transition-all active:scale-[0.96] flex items-center justify-center gap-1 whitespace-nowrap ${
                  active
                    ? 'bg-zinc-950 dark:bg-white text-white dark:text-zinc-950 shadow-sm'
                    : 'text-zinc-600 dark:text-zinc-300 hover:bg-zinc-100/80 dark:hover:bg-zinc-800/80'
                }`}
              >
                <span
                  className="w-1.5 h-1.5 rounded-full shrink-0"
                  style={{ backgroundColor: ch.color }}
                />
                <span>{ch.label}</span>
                <span className="text-[10px] tabular-nums opacity-75">{ch.count}</span>
              </button>
            );
          })}
        </div>
      )}

      {/* Modal Enviar Ubicación */}
      {locationModalOpen && (
        <MessageLocationModal
          primaryColor={customization.primaryColor}
          onSend={handleSendLocation}
          onClose={() => setLocationModalOpen(false)}
        />
      )}

      {/* Modal Tomar Foto con Cámara */}
      {cameraModalOpen && (
        <MessageCameraModal
          primaryColor={customization.primaryColor}
          onCapture={handleCameraCapture}
          onClose={() => setCameraModalOpen(false)}
        />
      )}

      {/* Modal Visor de Documento (Octuvia Storage, sin mostrar URL) */}
      {previewDoc && (
        <div
          className="fixed inset-0 z-50 bg-black/75 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => setPreviewDoc(null)}
        >
          <div
            className="w-full max-w-3xl h-[82vh] rounded-2xl bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 shadow-2xl overflow-hidden flex flex-col"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-4 py-3 border-b border-zinc-200 dark:border-zinc-800 flex items-center justify-between gap-3">
              <h3 className="text-xs font-bold text-zinc-950 dark:text-white truncate">
                {previewDoc.filename}
              </h3>
              <button
                type="button"
                onClick={() => setPreviewDoc(null)}
                className="p-1.5 rounded-lg text-zinc-400 hover:text-zinc-900 dark:hover:text-white hover:bg-zinc-100 dark:hover:bg-zinc-800 shrink-0"
                aria-label="Cerrar visor"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <iframe
              src={previewDoc.url}
              title={previewDoc.filename}
              className="flex-1 w-full bg-zinc-100 dark:bg-zinc-950"
            />
          </div>
        </div>
      )}

      {/* Lightbox Imagen */}
      {lightboxImageUrl && (
        <div
          className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => setLightboxImageUrl(null)}
        >
          <button
            type="button"
            onClick={() => setLightboxImageUrl(null)}
            className="absolute top-4 right-4 p-2 rounded-full bg-white/15 text-white hover:bg-white/25"
            aria-label="Cerrar vista previa"
          >
            <X className="w-5 h-5" />
          </button>
          <img
            src={lightboxImageUrl}
            alt="Vista ampliada"
            className="max-w-full max-h-[85vh] rounded-2xl shadow-2xl object-contain"
            onClick={(e) => e.stopPropagation()}
          />
        </div>
      )}

      {/* Modal Nuevo Chat de Prueba */}
      {newChatOpen && (
        <div
          className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => setNewChatOpen(false)}
        >
          <div
            className="w-full max-w-lg rounded-2xl bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 shadow-2xl overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-5 py-4 border-b border-zinc-200 dark:border-zinc-800 flex items-center justify-between">
              <h3 className="text-sm font-bold text-zinc-950 dark:text-white">
                Nuevo chat de prueba
              </h3>
              <button
                type="button"
                onClick={() => setNewChatOpen(false)}
                className="p-1 rounded-lg text-zinc-400 hover:text-zinc-700 dark:hover:text-zinc-200"
                aria-label="Cerrar modal"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleCreateNewChat} className="p-5 space-y-4">
              <div>
                <label className="block text-xs font-semibold text-zinc-700 dark:text-zinc-300 mb-1.5">
                  Canal
                </label>
                <div className="grid grid-cols-3 gap-2">
                  {(['whatsapp', 'facebook', 'instagram'] as const).map((ch) => {
                    const meta = CHANNEL_META[ch];
                    const selected = newChatChannel === ch;
                    return (
                      <button
                        key={ch}
                        type="button"
                        onClick={() => setNewChatChannel(ch)}
                        className={`py-2 px-3 rounded-xl text-xs font-semibold border transition-all flex items-center justify-center gap-1.5 whitespace-nowrap ${
                          selected
                            ? 'bg-zinc-900 dark:bg-white text-white dark:text-zinc-900 border-transparent shadow-xs'
                            : 'bg-zinc-50 dark:bg-zinc-800/70 text-zinc-600 dark:text-zinc-300 border-zinc-200 dark:border-zinc-700'
                        }`}
                      >
                        <span
                          className="w-2 h-2 rounded-full shrink-0"
                          style={{ backgroundColor: meta.color }}
                        />
                        <span>{meta.label}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-zinc-700 dark:text-zinc-300 mb-1.5">
                  Nombre del contacto
                </label>
                <input
                  type="text"
                  required
                  value={newChatName}
                  onChange={(e) => setNewChatName(e.target.value)}
                  placeholder="Ej: Diego Salazar"
                  className="w-full px-3.5 py-2 rounded-xl bg-zinc-100/90 dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 text-xs text-zinc-900 dark:text-white focus:outline-none focus:border-zinc-400"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-zinc-700 dark:text-zinc-300 mb-1.5">
                  Primer mensaje (opcional)
                </label>
                <input
                  type="text"
                  value={newChatMessage}
                  onChange={(e) => setNewChatMessage(e.target.value)}
                  placeholder="Hola, quiero hacer una consulta..."
                  className="w-full px-3.5 py-2 rounded-xl bg-zinc-100/90 dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 text-xs text-zinc-900 dark:text-white focus:outline-none focus:border-zinc-400"
                />
              </div>

              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setNewChatOpen(false)}
                  className="px-4 py-2 rounded-xl text-xs font-semibold bg-zinc-100 dark:bg-zinc-800 text-zinc-700 dark:text-zinc-200 hover:bg-zinc-200/80 dark:hover:bg-zinc-700 transition-colors whitespace-nowrap shrink-0"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 rounded-xl text-xs font-semibold text-white shadow-sm hover:opacity-95 transition-opacity whitespace-nowrap shrink-0"
                  style={{ backgroundColor: customization.primaryColor }}
                >
                  Crear Chat
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Menú Contextual de Chat (Lista Izquierda) */}
      {chatContextMenu && (() => {
        const targetConv = conversations.find((c) => c.id === chatContextMenu.convId);
        if (!targetConv) return null;
        const agentSubItems = [
          ...(targetConv.isAssigned
            ? [
                {
                  id: 'unassign',
                  label: 'Sin asignar',
                  dotColor: '#a1a1aa',
                  active: !targetConv.assignedAgentId,
                  onSelect: () => handleAssignChat(targetConv, null),
                },
              ]
            : []),
          ...activeAgents.map((agent) => ({
            id: agent.id,
            label: agent.name,
            subtitle: agent.roleName,
            initials: getInitials(agent.name),
            dotColor: customization.primaryColor,
            active: targetConv.assignedAgentId === agent.id,
            onSelect: () => handleAssignChat(targetConv, { id: agent.id, name: agent.name }),
          })),
        ];

        const chatItems: MessageContextMenuItem[] = [
          {
            id: 'pin-chat',
            label: targetConv.isPinned ? 'Desfijar chat' : 'Fijar chat',
            icon: targetConv.isPinned ? (
              <PinOff className="w-3.5 h-3.5" />
            ) : (
              <Pin className="w-3.5 h-3.5" />
            ),
            onSelect: () => handleTogglePinChat(targetConv),
          },
          {
            id: 'toggle-unread',
            label: targetConv.unreadCount > 0 ? 'Marcar como leído' : 'Marcar como no leído',
            icon:
              targetConv.unreadCount > 0 ? (
                <MailOpen className="w-3.5 h-3.5" />
              ) : (
                <Mail className="w-3.5 h-3.5" />
              ),
            onSelect: () => handleToggleChatUnread(targetConv),
          },
          {
            id: 'assign-agent',
            label: 'Asignar',
            icon: <UserCheck className="w-3.5 h-3.5" />,
            subItems: agentSubItems,
          },
          {
            id: 'archive-chat',
            label: targetConv.isArchived ? 'Desarchivar' : 'Archivar',
            icon: targetConv.isArchived ? (
              <ArchiveRestore className="w-3.5 h-3.5" />
            ) : (
              <Archive className="w-3.5 h-3.5" />
            ),
            onSelect: () => handleToggleArchiveChat(targetConv),
          },
          {
            id: 'delete-chat',
            label: 'Eliminar',
            icon: <Trash2 className="w-3.5 h-3.5" />,
            dividerBefore: true,
            danger: true,
            onSelect: () => handleDeleteChat(targetConv),
          },
        ];

        return (
          <MessagesContextMenu
            x={chatContextMenu.x}
            y={chatContextMenu.y}
            items={chatItems}
            onClose={() => setChatContextMenu(null)}
          />
        );
      })()}

      {/* Menú Contextual de Burbuja de Mensaje */}
      {msgContextMenu && (() => {
        const targetMsg = msgContextMenu.msg;
        const bubbleItems: MessageContextMenuItem[] = [
          {
            id: 'reply',
            label: 'Responder',
            icon: <Reply className="w-3.5 h-3.5" />,
            onSelect: () => handleStartReply(targetMsg),
          },
          {
            id: 'copy',
            label: 'Copiar',
            icon: <Copy className="w-3.5 h-3.5" />,
            onSelect: () => void handleCopyMessages([targetMsg]),
          },
          {
            id: 'forward',
            label: 'Reenviar',
            icon: <Forward className="w-3.5 h-3.5" />,
            onSelect: () => handleOpenForwardModal([targetMsg]),
          },
          {
            id: 'pin',
            label: targetMsg.isPinned ? 'Desfijar' : 'Fijar',
            icon: targetMsg.isPinned ? (
              <PinOff className="w-3.5 h-3.5" />
            ) : (
              <Pin className="w-3.5 h-3.5" />
            ),
            onSelect: () => void handleTogglePin(targetMsg),
          },
          {
            id: 'select',
            label: 'Seleccionar',
            icon: <CheckSquare className="w-3.5 h-3.5" />,
            onSelect: () => handleStartSelection(targetMsg),
          },
          {
            id: 'save-as',
            label: 'Guardar como',
            icon: <Download className="w-3.5 h-3.5" />,
            onSelect: () => handleSaveMessageAs(targetMsg),
          },
          {
            id: 'delete',
            label: 'Eliminar',
            icon: <Trash2 className="w-3.5 h-3.5" />,
            dividerBefore: true,
            danger: true,
            onSelect: () => handleDeleteMessages([targetMsg]),
          },
        ];

        return (
          <MessagesContextMenu
            x={msgContextMenu.x}
            y={msgContextMenu.y}
            items={bubbleItems}
            quickReactions={QUICK_REACTIONS}
            activeReactions={targetMsg.reactions || []}
            onQuickReaction={(emoji) => void handleToggleReaction(targetMsg, emoji)}
            onClose={() => setMsgContextMenu(null)}
          />
        );
      })()}

      {/* Modal Reenviar Mensaje(s) */}
      {forwardModalState && (
        <div
          className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => setForwardModalState(null)}
        >
          <div
            className="w-full max-w-lg rounded-2xl bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 shadow-2xl overflow-hidden flex flex-col max-h-[80vh]"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-5 py-4 border-b border-zinc-200 dark:border-zinc-800 flex items-center justify-between gap-3">
              <div>
                <h3 className="text-sm font-bold text-zinc-950 dark:text-white">
                  Reenviar {forwardModalState.messages.length > 1 ? `${forwardModalState.messages.length} mensajes` : 'mensaje'}
                </h3>
                <p className="text-[11px] text-zinc-500 dark:text-zinc-400">
                  Selecciona uno o más chats destino.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setForwardModalState(null)}
                className="p-1 rounded-lg text-zinc-400 hover:text-zinc-700 dark:hover:text-zinc-200"
                aria-label="Cerrar modal de reenvío"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="px-5 pt-3 pb-2">
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-zinc-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={forwardModalState.search}
                  onChange={(e) =>
                    setForwardModalState((prev) =>
                      prev ? { ...prev, search: e.target.value } : null
                    )
                  }
                  placeholder="Buscar contacto..."
                  className="w-full pl-8 pr-3 py-2 rounded-xl bg-zinc-100/90 dark:bg-zinc-800 text-xs text-zinc-900 dark:text-white placeholder:text-zinc-400 focus:outline-none"
                />
              </div>
            </div>

            <div className="flex-1 overflow-y-auto px-3 py-1 divide-y divide-zinc-100 dark:divide-zinc-800/70">
              {conversations
                .filter((c) => {
                  const q = forwardModalState.search.trim().toLowerCase();
                  if (!q) return true;
                  return (
                    c.contactName.toLowerCase().includes(q) ||
                    c.contactSubtitle.toLowerCase().includes(q)
                  );
                })
                .map((c) => {
                  const chMeta = CHANNEL_META[c.channel];
                  const isChosen = forwardModalState.targetIds.includes(c.id);
                  return (
                    <button
                      key={c.id}
                      type="button"
                      onClick={() =>
                        setForwardModalState((prev) => {
                          if (!prev) return null;
                          const exists = prev.targetIds.includes(c.id);
                          return {
                            ...prev,
                            targetIds: exists
                              ? prev.targetIds.filter((id) => id !== c.id)
                              : [...prev.targetIds, c.id],
                          };
                        })
                      }
                      className="w-full px-2.5 py-2.5 flex items-center justify-between gap-3 text-left rounded-xl hover:bg-zinc-50 dark:hover:bg-zinc-800/60 transition-colors"
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <div
                          className="w-9 h-9 rounded-full flex items-center justify-center text-xs font-bold shrink-0"
                          style={{ backgroundColor: chMeta.bg, color: chMeta.color }}
                        >
                          {getInitials(c.contactName)}
                        </div>
                        <div className="min-w-0">
                          <p className="text-xs font-semibold text-zinc-900 dark:text-white truncate">
                            {c.contactName}
                          </p>
                          <p className="text-[10px] text-zinc-500 truncate">
                            {c.contactSubtitle}
                          </p>
                        </div>
                      </div>
                      <span
                        className={`w-5 h-5 rounded-full border flex items-center justify-center shrink-0 ${
                          isChosen
                            ? 'bg-emerald-500 border-emerald-500 text-white'
                            : 'border-zinc-300 dark:border-zinc-600'
                        }`}
                      >
                        {isChosen && <Check className="w-3 h-3" />}
                      </span>
                    </button>
                  );
                })}
            </div>

            <div className="px-5 py-3.5 border-t border-zinc-200 dark:border-zinc-800 flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setForwardModalState(null)}
                className="px-4 py-2 rounded-xl text-xs font-semibold bg-zinc-100 dark:bg-zinc-800 text-zinc-700 dark:text-zinc-200 hover:bg-zinc-200/80 dark:hover:bg-zinc-700 transition-colors whitespace-nowrap shrink-0"
              >
                Cancelar
              </button>
              <button
                type="button"
                disabled={forwardModalState.targetIds.length === 0}
                onClick={handleConfirmForward}
                className="px-4 py-2 rounded-xl text-xs font-semibold text-white shadow-sm hover:opacity-95 disabled:opacity-40 transition-opacity whitespace-nowrap shrink-0"
                style={{ backgroundColor: customization.primaryColor }}
              >
                Reenviar ({forwardModalState.targetIds.length})
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
