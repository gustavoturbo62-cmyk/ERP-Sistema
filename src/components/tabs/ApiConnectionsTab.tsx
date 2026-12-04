import React, { useEffect, useMemo, useState } from 'react';
import {
  Activity,
  AlertCircle,
  Building2,
  CheckCircle2,
  Copy,
  ExternalLink,
  Link2,
  PhoneCall,
  Plug,
  RefreshCw,
  RotateCcw,
  ShoppingBag,
  Store,
} from 'lucide-react';
import { useSettings } from '../../context/SettingsContext';
import { useOrderCatalog } from '../../context/OrderCatalogContext';
import {
  OctuviaAccountSummary,
  OctuviaConnectLinkRecord,
  OctuviaTemplateItem,
  WhatsAppDeliveryLog,
  WhatsAppMetaCredentials,
  WhatsAppModuleConfig,
} from '../../types/whatsapp';
import {
  WHATSAPP_CONFIG_KEY,
  createDefaultWhatsAppConfig,
  createEmptyMetaCredentials,
  createOctuviaConnectLink,
  createOctuviaTemplate,
  fetchOctuviaTemplates,
  getOctuviaConnectLinkStatus,
  getScheduleStatus,
  loadWhatsAppConfig,
  loadWhatsAppLogs,
  reconnectOctuviaAccount,
  reconcileOctuviaEvents,
  register360DialogWebhook,
  registerOctuviaWebhook,
  saveWhatsAppConfig,
  syncWhatsAppConfigToServer,
  testMetaConnection,
  testMetaSocialConnection,
  testOctuviaWebhook,
} from '../../utils/whatsappService';
import { WhatsAppSchedulePanel } from '../whatsapp/WhatsAppSchedulePanel';
import { forcePersistKeyToServer } from '../../utils/diskPersistence';

export const ApiConnectionsTab: React.FC = () => {
  const {
    activeTenant,
    tenants,
    customization,
    geminiConfig,
    dispatchToast,
    openNoticeModal,
  } = useSettings();
  const { products, orders } = useOrderCatalog();

  const [config, setConfig] = useState<WhatsAppModuleConfig>(() => loadWhatsAppConfig());
  const [logs, setLogs] = useState<WhatsAppDeliveryLog[]>(() => loadWhatsAppLogs());
  const [credsBranchId, setCredsBranchId] = useState<string>(activeTenant.id);
  const [isTestingMeta, setIsTestingMeta] = useState(false);
  const [isTestingFacebook, setIsTestingFacebook] = useState(false);
  const [isTestingInstagram, setIsTestingInstagram] = useState(false);
  const [isRegisteringWebhook, setIsRegisteringWebhook] = useState(false);
  const [isTestingOctuviaWebhook, setIsTestingOctuviaWebhook] = useState(false);
  const [isReconnectingOctuvia, setIsReconnectingOctuvia] = useState(false);
  const [isReconcilingOctuvia, setIsReconcilingOctuvia] = useState(false);
  const [isCreatingConnectLink, setIsCreatingConnectLink] = useState(false);
  const [isCheckingConnectLink, setIsCheckingConnectLink] = useState(false);
  const [activeConnectLink, setActiveConnectLink] = useState<OctuviaConnectLinkRecord | null>(() => {
    try {
      const raw = localStorage.getItem('kh_octuvia_active_connect_link_v1');
      return raw ? (JSON.parse(raw) as OctuviaConnectLinkRecord) : null;
    } catch {
      return null;
    }
  });
  const [octuviaAccounts, setOctuviaAccountsState] = useState<OctuviaAccountSummary[]>(() => {
    try {
      const raw = localStorage.getItem('kh_octuvia_accounts_v1');
      return raw ? (JSON.parse(raw) as OctuviaAccountSummary[]) : [];
    } catch {
      return [];
    }
  });
  const setOctuviaAccounts = (accounts: OctuviaAccountSummary[]) => {
    setOctuviaAccountsState(accounts);
    try {
      localStorage.setItem('kh_octuvia_accounts_v1', JSON.stringify(accounts));
    } catch {
      /* ignore */
    }
  };
  const [octuviaOnboardingMode, setOctuviaOnboardingMode] = useState<'cloud_api' | 'business_app'>('cloud_api');
  const [octuviaTemplates, setOctuviaTemplates] = useState<OctuviaTemplateItem[]>([]);
  const [isLoadingTemplates, setIsLoadingTemplates] = useState(false);
  const [isCreatingTemplate, setIsCreatingTemplate] = useState(false);
  const [newTplName, setNewTplName] = useState('');
  const [newTplCategory, setNewTplCategory] = useState<'UTILITY' | 'MARKETING' | 'AUTHENTICATION'>('UTILITY');
  const [newTplLanguage, setNewTplLanguage] = useState('es');
  const [newTplBody, setNewTplBody] = useState('Hola {{1}}, tu pedido #{{2}} está listo.');
  const [isSyncingServer, setIsSyncingServer] = useState(false);

  useEffect(() => {
    setCredsBranchId(activeTenant.id);
  }, [activeTenant.id]);

  const updateConfig = (updater: (prev: WhatsAppModuleConfig) => WhatsAppModuleConfig) => {
    setConfig((prev) => saveWhatsAppConfig(updater(prev)));
  };

  const currentCreds: WhatsAppMetaCredentials = useMemo(() => {
    if (config.numberMode === 'per_branch') {
      return config.branchCredentials[credsBranchId] || createEmptyMetaCredentials(config.realtimeServerUrl);
    }
    return config.centralizedCredentials;
  }, [config, credsBranchId]);

  const updateCurrentCreds = (patch: Partial<WhatsAppMetaCredentials>) => {
    updateConfig((prev) => {
      if (prev.numberMode === 'per_branch') {
        const existing = prev.branchCredentials[credsBranchId] || createEmptyMetaCredentials(prev.realtimeServerUrl);
        return {
          ...prev,
          branchCredentials: {
            ...prev.branchCredentials,
            [credsBranchId]: { ...existing, ...patch },
          },
        };
      }
      return {
        ...prev,
        centralizedCredentials: {
          ...prev.centralizedCredentials,
          ...patch,
        },
      };
    });
  };

  const is360Provider = currentCreds.provider === '360dialog';
  const isOctuviaProvider = currentCreds.provider === 'octuvia';
  const scheduleStatus = getScheduleStatus(config);

  const handleSelectProvider = (nextProvider: 'meta_cloud' | '360dialog' | 'octuvia') => {
    const patch: Partial<WhatsAppMetaCredentials> = { provider: nextProvider };
    const url = String(currentCreds.webhookUrl || '');
    if (nextProvider === 'octuvia' && url.endsWith('/api/whatsapp/webhook')) {
      patch.webhookUrl = url.replace(/\/api\/whatsapp\/webhook$/, '/api/whatsapp/octuvia-webhook');
    } else if (nextProvider !== 'octuvia' && url.endsWith('/api/whatsapp/octuvia-webhook')) {
      patch.webhookUrl = url.replace(/\/api\/whatsapp\/octuvia-webhook$/, '/api/whatsapp/webhook');
    }
    updateCurrentCreds(patch);
  };

  const handleTestMeta = async () => {
    setIsTestingMeta(true);
    const res = await testMetaConnection(currentCreds, config.realtimeServerUrl);
    setIsTestingMeta(false);
    if (res.ok) {
      if (isOctuviaProvider && Array.isArray(res.accounts)) {
        setOctuviaAccounts(res.accounts);
        if (!currentCreds.octuviaAccountId && res.accounts.length > 0) {
          updateCurrentCreds({
            octuviaAccountId: res.accounts[0].id,
            displayPhoneNumber: res.accounts[0].phoneNumber || currentCreds.displayPhoneNumber,
          });
        }
      }
      dispatchToast(
        isOctuviaProvider
          ? 'Conexión exitosa con Octuvia API'
          : is360Provider
            ? 'Conexión exitosa con 360dialog'
            : 'Conexión exitosa con Meta Cloud API',
        isOctuviaProvider
          ? `${res.verifiedName || 'Workspace validado'} · ${res.accounts?.length ?? 0} número(s) WhatsApp encontrados.`
          : is360Provider
            ? `Canal validado${res.webhookUrl ? ` · Webhook actual: ${res.webhookUrl}` : ' · Listo para registrar webhook.'}`
            : `Cuenta verificada: ${res.verifiedName || 'WhatsApp Business'} (${res.displayPhoneNumber || currentCreds.phoneNumberId})`,
        'success'
      );
    } else {
      openNoticeModal({
        title: isOctuviaProvider
          ? 'No se pudo validar con Octuvia API'
          : is360Provider
            ? 'No se pudo validar con 360dialog'
            : 'No se pudo validar con Meta Graph API',
        message:
          res.error ||
          (isOctuviaProvider
            ? 'Verifica tu API Key (octuvia_live_…) y que tu servidor Node.js esté activo.'
            : is360Provider
              ? 'Verifica tu D360-API-KEY y que tu servidor Node.js esté activo.'
              : 'Verifica tu Phone Number ID, Access Token y que tu servidor Node.js esté activo.'),
        tone: 'danger',
        confirmLabel: 'Entendido',
        hideCancel: true,
      });
    }
  };

  const handleTestSocialChannel = async (channel: 'facebook' | 'instagram') => {
    const isIg = channel === 'instagram';
    if (isIg) setIsTestingInstagram(true);
    else setIsTestingFacebook(true);

    const res = await testMetaSocialConnection({
      channel,
      pageId: config.metaSocialChannels.facebookPageId,
      accountId: config.metaSocialChannels.instagramAccountId,
      accessToken: isIg
        ? config.metaSocialChannels.instagramAccessToken
        : config.metaSocialChannels.facebookAccessToken,
      apiVersion: currentCreds.apiVersion || 'v21.0',
      serverBaseUrl: config.realtimeServerUrl,
    });

    if (isIg) setIsTestingInstagram(false);
    else setIsTestingFacebook(false);

    if (res.ok) {
      let updatedCfg = config;
      updateConfig((prev) => {
        updatedCfg = {
          ...prev,
          metaSocialChannels: {
            ...prev.metaSocialChannels,
            ...(isIg
              ? { instagramUsername: res.username || res.name || prev.metaSocialChannels.instagramUsername }
              : { facebookPageName: res.name || prev.metaSocialChannels.facebookPageName }),
          },
        };
        return updatedCfg;
      });
      dispatchToast(
        isIg ? 'Instagram Direct conectado' : 'Facebook Messenger conectado',
        isIg
          ? `Cuenta verificada: ${res.username ? `@${res.username}` : res.name || res.id}`
          : `Página verificada: ${res.name || res.id}${res.category ? ` (${res.category})` : ''}`,
        'success'
      );
      void syncWhatsAppConfigToServer({
        config: updatedCfg,
        products,
        brandName: customization.appName,
        geminiConfig: {
          apiKey: geminiConfig.apiKey,
          defaultModel: geminiConfig.defaultModel,
          temperature: geminiConfig.temperature,
        },
        branches: tenants.map((t) => ({
          id: t.id,
          name: t.name,
          address: t.operations?.address,
          lat: t.operations?.latitude,
          lng: t.operations?.longitude,
          deliveryRadiusKm: t.operations?.deliveryRadiusKm,
          deliveryFee: t.operations?.deliveryTariff?.baseFallbackFeeSoles ?? 0,
        })),
        orders,
      });
    } else {
      openNoticeModal({
        title: isIg ? 'No se pudo validar Instagram Direct' : 'No se pudo validar Facebook Messenger',
        message:
          res.error ||
          (isIg
            ? 'Verifica el Instagram Business Account ID, el Access Token (permisos instagram_basic e instagram_manage_messages) y que el servidor Node.js esté activo.'
            : 'Verifica el Facebook Page ID, el Page Access Token (permiso pages_messaging) y que el servidor Node.js esté activo.'),
        tone: 'danger',
        confirmLabel: 'Entendido',
        hideCancel: true,
      });
    }
  };

  const handleRegister360Webhook = async () => {
    setIsRegisteringWebhook(true);
    const res = await register360DialogWebhook(currentCreds, config.realtimeServerUrl);
    setIsRegisteringWebhook(false);
    if (res.ok) {
      dispatchToast(
        'Webhook registrado en 360dialog',
        `360dialog enviará mensajes entrantes a: ${res.webhookUrl}`,
        'success'
      );
    } else {
      openNoticeModal({
        title: 'No se pudo registrar el Webhook en 360dialog',
        message: res.error || 'Verifica tu D360-API-KEY y que la URL del Webhook sea HTTPS pública.',
        tone: 'danger',
        confirmLabel: 'Entendido',
        hideCancel: true,
      });
    }
  };

  const handleRegisterOctuviaWebhook = async () => {
    setIsRegisteringWebhook(true);
    const branchKey = config.numberMode === 'per_branch' ? credsBranchId : '';
    const res = await registerOctuviaWebhook(currentCreds, config.realtimeServerUrl, branchKey);
    setIsRegisteringWebhook(false);
    if (res.ok) {
      updateCurrentCreds({
        ...(res.endpointId ? { octuviaWebhookEndpointId: res.endpointId } : {}),
        ...(res.signingSecret ? { octuviaWebhookSecret: res.signingSecret } : {}),
      });
      dispatchToast(
        res.updated ? 'Webhook actualizado en Octuvia' : 'Webhook registrado en Octuvia',
        res.signingSecret
          ? `Signing Secret guardado y sincronizado automáticamente en el servidor (${res.signingSecret.slice(0, 12)}…).`
          : `Octuvia enviará eventos a: ${res.webhookUrl}`,
        'success'
      );
    } else {
      openNoticeModal({
        title: 'No se pudo registrar el Webhook en Octuvia',
        message: res.error || 'Verifica tu API Key de Octuvia y que la URL del Webhook sea HTTPS pública.',
        tone: 'danger',
        confirmLabel: 'Entendido',
        hideCancel: true,
      });
    }
  };

  const handleTestOctuviaWebhook = async () => {
    if (!currentCreds.octuviaApiKey?.trim() || !currentCreds.octuviaWebhookEndpointId?.trim()) {
      openNoticeModal({
        title: 'Webhook aún no registrado',
        message: 'Registra primero tu Webhook en Octuvia para obtener su Endpoint ID (we_…) antes de probarlo.',
        tone: 'warning',
        confirmLabel: 'Entendido',
        hideCancel: true,
      });
      return;
    }
    setIsTestingOctuviaWebhook(true);
    const res = await testOctuviaWebhook({
      octuviaApiKey: currentCreds.octuviaApiKey.trim(),
      endpointId: currentCreds.octuviaWebhookEndpointId.trim(),
      serverBaseUrl: config.realtimeServerUrl,
    });
    setIsTestingOctuviaWebhook(false);
    if (res.ok) {
      dispatchToast(
        'Evento webhook.test enviado',
        'Octuvia disparó un webhook firmado de prueba hacia tu servidor. Revisa el registro de actividad.',
        'success'
      );
    } else {
      openNoticeModal({
        title: 'Falló la prueba del Webhook',
        message: res.error || 'Verifica que tu servidor HTTPS sea accesible públicamente y el secreto coincida.',
        tone: 'danger',
        confirmLabel: 'Entendido',
        hideCancel: true,
      });
    }
  };

  const handleReconnectOctuviaAccount = async () => {
    if (!currentCreds.octuviaApiKey?.trim() || !currentCreds.octuviaAccountId?.trim()) {
      openNoticeModal({
        title: 'Datos de Octuvia incompletos',
        message: 'Ingresa tu API Key y Account ID (acc_…) para reconectar el número.',
        tone: 'warning',
        confirmLabel: 'Entendido',
        hideCancel: true,
      });
      return;
    }
    setIsReconnectingOctuvia(true);
    const res = await reconnectOctuviaAccount({
      octuviaApiKey: currentCreds.octuviaApiKey.trim(),
      accountId: currentCreds.octuviaAccountId.trim(),
      serverBaseUrl: config.realtimeServerUrl,
    });
    setIsReconnectingOctuvia(false);
    if (res.ok) {
      dispatchToast(
        'Número reconectado en Octuvia',
        'Se refrescó el token, registro y suscripción de webhooks del número sin cambiar tu Account ID.',
        'success'
      );
    } else {
      openNoticeModal({
        title: 'No se pudo reconectar el número',
        message: res.error || 'Si Meta revocó permisos, genera un Connect Link para reautorizar.',
        tone: 'danger',
        confirmLabel: 'Entendido',
        hideCancel: true,
      });
    }
  };

  const handleReconcileOctuviaEvents = async () => {
    if (!currentCreds.octuviaApiKey?.trim()) {
      openNoticeModal({
        title: 'API Key de Octuvia requerida',
        message: 'Ingresa tu API Key (octuvia_live_…) para consultar y recuperar eventos pendientes.',
        tone: 'warning',
        confirmLabel: 'Entendido',
        hideCancel: true,
      });
      return;
    }
    setIsReconcilingOctuvia(true);
    const res = await reconcileOctuviaEvents({
      octuviaApiKey: currentCreds.octuviaApiKey.trim(),
      accountId: currentCreds.octuviaAccountId?.trim() || '',
      limit: 50,
      serverBaseUrl: config.realtimeServerUrl,
    });
    setIsReconcilingOctuvia(false);
    if (res.ok) {
      dispatchToast(
        'Reconciliación completada',
        `Revisados: ${res.fetched || 0} · Recuperados: ${res.processed || 0} · Ya procesados: ${res.skipped || 0}.`,
        'success'
      );
    } else {
      openNoticeModal({
        title: 'No se pudieron recuperar eventos',
        message: res.error || 'Verifica tu API Key de Octuvia y la conexión del servidor Node.js.',
        tone: 'danger',
        confirmLabel: 'Entendido',
        hideCancel: true,
      });
    }
  };

  const persistActiveConnectLink = (next: OctuviaConnectLinkRecord | null) => {
    setActiveConnectLink(next);
    try {
      if (next) {
        localStorage.setItem('kh_octuvia_active_connect_link_v1', JSON.stringify(next));
      } else {
        localStorage.removeItem('kh_octuvia_active_connect_link_v1');
      }
    } catch {
      // ignore storage errors
    }
  };

  const resolvePublicHttpsLogoUrl = (): string | undefined => {
    const rawLogo =
      customization.storeHeaderLogo ||
      customization.logoLight ||
      customization.favicon ||
      '';
    const trimmed = rawLogo.trim();
    if (!trimmed || trimmed.startsWith('data:')) return undefined;
    if (/^https:\/\//i.test(trimmed)) return trimmed;
    if (trimmed.startsWith('/') && typeof window !== 'undefined' && /^https:\/\//i.test(window.location.origin)) {
      return `${window.location.origin}${trimmed}`;
    }
    return undefined;
  };

  const handleCheckOctuviaConnectLinkStatus = async (
    targetId?: string,
    options?: { silent?: boolean }
  ) => {
    const linkId = (targetId || activeConnectLink?.id || '').trim();
    if (!linkId || !currentCreds.octuviaApiKey?.trim()) return;
    if (!options?.silent) setIsCheckingConnectLink(true);
    const res = await getOctuviaConnectLinkStatus({
      octuviaApiKey: currentCreds.octuviaApiKey.trim(),
      connectLinkId: linkId,
      serverBaseUrl: config.realtimeServerUrl,
    });
    if (!options?.silent) setIsCheckingConnectLink(false);

    if (!res.ok) {
      if (!options?.silent) {
        dispatchToast(
          'No se pudo consultar el Connect Link',
          res.error || 'Verifica tu API Key de Octuvia y conexión con el servidor.',
          'error'
        );
      }
      return;
    }

    const updatedRecord: OctuviaConnectLinkRecord = {
      id: res.id || linkId,
      url: res.url || activeConnectLink?.url || '',
      status: res.status || 'pending',
      onboarding: res.onboarding || activeConnectLink?.onboarding || octuviaOnboardingMode,
      reference: res.reference || activeConnectLink?.reference,
      accountId: res.accountId ?? null,
      errorCode: res.errorCode ?? null,
      expiresAt: res.expiresAt || activeConnectLink?.expiresAt,
      completedAt: res.completedAt ?? null,
    };
    persistActiveConnectLink(updatedRecord);

    if (updatedRecord.status === 'completed' && updatedRecord.accountId) {
      const linkedAccountId = updatedRecord.accountId;
      updateCurrentCreds({ octuviaAccountId: linkedAccountId });
      // Sincronizar lista de cuentas para obtener el teléfono y estado real
      const probe = await testMetaConnection(
        { ...currentCreds, octuviaAccountId: linkedAccountId },
        config.realtimeServerUrl
      );
      if (probe.ok && Array.isArray(probe.accounts)) {
        setOctuviaAccounts(probe.accounts);
        const matched = probe.accounts.find((acc) => acc.id === linkedAccountId);
        if (matched?.phoneNumber) {
          updateCurrentCreds({
            octuviaAccountId: linkedAccountId,
            displayPhoneNumber: matched.phoneNumber,
          });
        }
      }
      dispatchToast(
        '¡WhatsApp conectado vía Octuvia!',
        `Cuenta confirmada (${linkedAccountId}). Ya está vinculada y lista para operar.`,
        'success'
      );
    } else if (updatedRecord.status === 'cancelled' && !options?.silent) {
      dispatchToast(
        'Conexión cancelada',
        'El usuario canceló el asistente de Meta. Puedes generar un nuevo Connect Link.',
        'warning'
      );
    } else if (updatedRecord.status === 'failed') {
      dispatchToast(
        'Falló la vinculación en Octuvia',
        `Código de error: ${updatedRecord.errorCode || 'desconocido'}. Genera un nuevo enlace para reintentar.`,
        'error'
      );
    } else if (updatedRecord.status === 'expired' && !options?.silent) {
      dispatchToast(
        'Connect Link expirado',
        'El enlace venció sin completarse. Crea uno nuevo para conectar el número.',
        'warning'
      );
    }
  };

  // Detectar retorno desde Octuvia Embedded Signup (?connect_link_id=cl_...) y confirmar contra la API real
  useEffect(() => {
    if (typeof window === 'undefined' || !isOctuviaProvider || !currentCreds.octuviaApiKey?.trim()) {
      return;
    }
    const params = new URLSearchParams(window.location.search);
    const returnedLinkId = params.get('connect_link_id')?.trim();
    if (!returnedLinkId) return;

    // Limpiar query params de la URL para evitar re-ejecución al recargar
    params.delete('status');
    params.delete('connect_link_id');
    params.delete('account_id');
    params.delete('reference');
    params.delete('error_code');
    const cleanQuery = params.toString();
    const cleanUrl = `${window.location.pathname}${cleanQuery ? `?${cleanQuery}` : ''}${window.location.hash}`;
    window.history.replaceState({}, '', cleanUrl);

    void handleCheckOctuviaConnectLinkStatus(returnedLinkId, { silent: false });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOctuviaProvider, currentCreds.octuviaApiKey]);

  // Auto-polling cada 5s mientras exista un Connect Link en estado pending
  useEffect(() => {
    if (
      !isOctuviaProvider ||
      !currentCreds.octuviaApiKey?.trim() ||
      !activeConnectLink?.id ||
      activeConnectLink.status !== 'pending'
    ) {
      return;
    }
    const intervalId = window.setInterval(() => {
      void handleCheckOctuviaConnectLinkStatus(activeConnectLink.id, { silent: true });
    }, 5000);
    return () => window.clearInterval(intervalId);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOctuviaProvider, currentCreds.octuviaApiKey, activeConnectLink?.id, activeConnectLink?.status]);

  const handleCreateOctuviaConnectLink = async (reconnectExistingAccount = false) => {
    if (!currentCreds.octuviaApiKey?.trim()) {
      openNoticeModal({
        title: 'API Key de Octuvia requerida',
        message: 'Ingresa primero tu API Key (octuvia_live_…) antes de generar un Connect Link.',
        tone: 'warning',
        confirmLabel: 'Entendido',
        hideCancel: true,
      });
      return;
    }
    setIsCreatingConnectLink(true);
    const currentHref =
      typeof window !== 'undefined'
        ? `${window.location.origin}${window.location.pathname}`
        : '';
    const returnUrl = /^https:\/\//i.test(currentHref) ? currentHref : undefined;
    const logoUrl = resolvePublicHttpsLogoUrl();
    const res = await createOctuviaConnectLink({
      octuviaApiKey: currentCreds.octuviaApiKey.trim(),
      ...(returnUrl ? { returnUrl } : {}),
      onboarding: octuviaOnboardingMode,
      reference: config.numberMode === 'per_branch' ? credsBranchId : 'central',
      ...(reconnectExistingAccount && currentCreds.octuviaAccountId?.trim()
        ? { accountId: currentCreds.octuviaAccountId.trim() }
        : {}),
      expiresInSeconds: 86400,
      locale: 'es',
      brandName: customization.appName,
      ...(logoUrl ? { logoUrl } : {}),
      primaryColor: customization.primaryColor,
      serverBaseUrl: config.realtimeServerUrl,
    });
    setIsCreatingConnectLink(false);
    if (res.ok && res.url && res.id) {
      persistActiveConnectLink({
        id: res.id,
        url: res.url,
        status: res.status || 'pending',
        onboarding: res.onboarding || octuviaOnboardingMode,
        reference: res.reference,
        accountId: res.accountId ?? null,
        expiresAt: res.expiresAt,
      });
      window.open(res.url, '_blank', 'noopener,noreferrer');
      dispatchToast(
        'Connect Link de Octuvia creado',
        'Se abrió el asistente de conexión. Confirmaremos el estado automáticamente apenas finalices.',
        'success'
      );
    } else {
      openNoticeModal({
        title: 'No se pudo crear el Connect Link',
        message:
          res.code === 'RETURN_URL_NOT_ALLOWED'
            ? 'Tu dominio HTTPS no está autorizado en Octuvia. Agrégalo en Octuvia → Configuración → Dominios de return_url.'
            : res.error ||
              'Asegúrate de registrar el dominio de tu ERP en Octuvia → Configuración → Dominios de return_url.',
        tone: 'danger',
        confirmLabel: 'Entendido',
        hideCancel: true,
      });
    }
  };

  const handleLoadOctuviaTemplates = async () => {
    if (!currentCreds.octuviaApiKey?.trim() || !currentCreds.octuviaAccountId?.trim()) {
      openNoticeModal({
        title: 'Datos de Octuvia incompletos',
        message: 'Ingresa tu API Key y selecciona un Account ID (acc_…) antes de sincronizar plantillas.',
        tone: 'warning',
        confirmLabel: 'Entendido',
        hideCancel: true,
      });
      return;
    }
    setIsLoadingTemplates(true);
    const res = await fetchOctuviaTemplates({
      octuviaApiKey: currentCreds.octuviaApiKey.trim(),
      accountId: currentCreds.octuviaAccountId.trim(),
      serverBaseUrl: config.realtimeServerUrl,
    });
    setIsLoadingTemplates(false);
    if (res.ok) {
      setOctuviaTemplates(res.templates);
      dispatchToast(
        'Plantillas sincronizadas',
        `Se cargaron ${res.templates.length} plantilla(s) WABA desde Octuvia.`,
        'success'
      );
    } else {
      openNoticeModal({
        title: 'No se pudieron cargar las plantillas',
        message: res.error || 'Verifica tu API Key y Account ID de Octuvia.',
        tone: 'danger',
        confirmLabel: 'Entendido',
        hideCancel: true,
      });
    }
  };

  const handleCreateOctuviaTemplate = async () => {
    if (!currentCreds.octuviaApiKey?.trim() || !currentCreds.octuviaAccountId?.trim()) {
      openNoticeModal({
        title: 'Datos de Octuvia incompletos',
        message: 'Ingresa tu API Key y selecciona un Account ID (acc_…) antes de crear una plantilla.',
        tone: 'warning',
        confirmLabel: 'Entendido',
        hideCancel: true,
      });
      return;
    }
    if (!newTplName.trim() || !newTplBody.trim()) {
      openNoticeModal({
        title: 'Completa la plantilla',
        message: 'El nombre (snake_case) y el texto del cuerpo son obligatorios.',
        tone: 'warning',
        confirmLabel: 'Entendido',
        hideCancel: true,
      });
      return;
    }
    setIsCreatingTemplate(true);
    const res = await createOctuviaTemplate({
      octuviaApiKey: currentCreds.octuviaApiKey.trim(),
      accountId: currentCreds.octuviaAccountId.trim(),
      name: newTplName.trim(),
      category: newTplCategory,
      language: newTplLanguage,
      bodyText: newTplBody.trim(),
      serverBaseUrl: config.realtimeServerUrl,
    });
    setIsCreatingTemplate(false);
    if (res.ok && res.template) {
      setOctuviaTemplates((prev) => [res.template!, ...prev]);
      setNewTplName('');
      dispatchToast(
        'Plantilla enviada a revisión',
        `"${res.template.name}" quedó en estado ${res.template.status}. Meta la aprobará en breve.`,
        'success'
      );
    } else {
      openNoticeModal({
        title: 'No se pudo crear la plantilla',
        message: res.error || 'Revisa que el nombre sea único en ese idioma y formato snake_case.',
        tone: 'danger',
        confirmLabel: 'Entendido',
        hideCancel: true,
      });
    }
  };

  const handleSyncServer = async () => {
    setIsSyncingServer(true);
    const savedConfig = saveWhatsAppConfig(config);
    await forcePersistKeyToServer(WHATSAPP_CONFIG_KEY, JSON.stringify(savedConfig));
    const res = await syncWhatsAppConfigToServer({
      config: savedConfig,
      products,
      brandName: customization.appName,
      geminiConfig: {
        apiKey: geminiConfig.apiKey,
        defaultModel: geminiConfig.defaultModel,
        temperature: geminiConfig.temperature,
      },
      branches: tenants.map((t) => ({
        id: t.id,
        name: t.name,
        address: t.operations?.address,
        lat: t.operations?.latitude,
        lng: t.operations?.longitude,
        deliveryRadiusKm: t.operations?.deliveryRadiusKm,
        deliveryFee: t.operations?.deliveryTariff?.baseFallbackFeeSoles ?? 0,
        polygon: Array.isArray(t.operations?.coveragePolygon)
          ? t.operations.coveragePolygon.map(([lng, lat]) => ({ lat, lng }))
          : undefined,
      })),
      orders,
    });
    setIsSyncingServer(false);
    if (res.ok) {
      dispatchToast(
        'Sincronizado con el servidor',
        'El webhook de Meta ya tiene tus flujos, catálogo y credenciales actualizadas.',
        'success'
      );
    } else {
      dispatchToast(
        'Configuración guardada localmente',
        `No se pudo alcanzar el servidor Node.js (${res.error}). Se sincronizará cuando esté en línea.`,
        'warning'
      );
    }
  };

  const handleCopyText = (val: string, label: string) => {
    navigator.clipboard?.writeText(val).then(
      () => dispatchToast('Copiado', `${label} copiado al portapapeles.`, 'success'),
      () => dispatchToast('No se pudo copiar', 'Copia el valor manualmente.', 'warning')
    );
  };

  const handleResetDefaults = () => {
    openNoticeModal({
      title: '¿Restablecer configuración de Conexiones API?',
      message: 'Se restaurarán los valores iniciales de conexión, horarios y canales Meta. Tus credenciales actuales serán reemplazadas.',
      tone: 'warning',
      confirmLabel: 'Restablecer',
      cancelLabel: 'Cancelar',
      onConfirm: () => {
        const defaults = createDefaultWhatsAppConfig();
        updateConfig(() => defaults);
        dispatchToast('Configuración reiniciada', 'Se cargaron valores iniciales por defecto.', 'info');
      },
    });
  };

  return (
    <div className="space-y-6 animate-in fade-in duration-300">
      {/* Cabecera de pestaña */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-2">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-xl font-bold tracking-tight text-zinc-950 dark:text-white flex items-center gap-2">
              <Plug className="w-5 h-5" style={{ color: customization.primaryColor }} />
              Conexiones API
            </h2>
            <span className="text-[11px] font-semibold px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-700 dark:text-emerald-300">
              {isOctuviaProvider
                ? 'Octuvia API'
                : is360Provider
                  ? '360dialog Oficial'
                  : 'Meta Cloud API'}
            </span>
            <span
              className={`text-[11px] font-semibold px-2 py-0.5 rounded-full ${
                !scheduleStatus.isBotEnabled
                  ? 'bg-zinc-200 dark:bg-zinc-800 text-zinc-600 dark:text-zinc-400'
                  : scheduleStatus.isWithinSchedule
                    ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                    : 'bg-amber-500/15 text-amber-700 dark:text-amber-300'
              }`}
            >
              {scheduleStatus.badgeLabel}
            </span>
          </div>
          <p className="text-sm text-zinc-500 dark:text-zinc-400 mt-0.5">
            Configura Meta WhatsApp Cloud API, 360dialog, Octuvia API, Facebook Messenger, Instagram DM, horarios del bot y registro de envíos.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleTestMeta}
            disabled={isTestingMeta}
            className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg text-xs font-semibold border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-zinc-800 dark:text-zinc-100 hover:bg-zinc-50 dark:hover:bg-zinc-800 transition-colors whitespace-nowrap shrink-0"
          >
            <CheckCircle2 className="w-4 h-4 text-emerald-500" />
            {isTestingMeta ? 'Probando...' : 'Probar Conexión'}
          </button>
          <button
            type="button"
            onClick={handleSyncServer}
            disabled={isSyncingServer}
            className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg text-xs font-semibold text-white transition-colors whitespace-nowrap shrink-0"
            style={{ backgroundColor: customization.primaryColor }}
          >
            <RefreshCw className={`w-4 h-4 ${isSyncingServer ? 'animate-spin' : ''}`} />
            {isSyncingServer ? 'Sincronizando...' : 'Guardar y Sincronizar'}
          </button>
        </div>
      </div>

      {/* Modo de Atención y Ventas del Chatbot */}
      <div className="saas-card p-5 space-y-4">
        <div>
          <h3 className="text-base font-bold text-zinc-900 dark:text-white">
            Modo de Atención, Horario (24/7 o 24/6) y Ventas del Chatbot
          </h3>
          <p className="text-xs text-zinc-500 dark:text-zinc-400">
            Define los días y horarios en que el bot responde automáticamente y cómo cerrará los pedidos.
          </p>
        </div>

        <WhatsAppSchedulePanel
          config={config}
          onUpdateConfig={updateConfig}
          primaryColor={customization.primaryColor}
        />

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <button
            type="button"
            onClick={() => updateConfig((prev) => ({ ...prev, salesMode: 'in_chat_order' }))}
            className={`p-4 rounded-xl border-2 text-left transition-all ${
              config.salesMode === 'in_chat_order'
                ? 'border-emerald-500 bg-emerald-500/10'
                : 'border-zinc-200 dark:border-zinc-800 hover:border-zinc-300'
            }`}
          >
            <div className="flex items-center gap-2.5 font-bold text-zinc-900 dark:text-white">
              <ShoppingBag className="w-5 h-5 text-emerald-600" />
              Pedido Completo dentro de WhatsApp
            </div>
            <p className="text-xs text-zinc-600 dark:text-zinc-400 mt-1.5">
              El bot muestra tu catálogo interactivo en lista, arma el carrito del cliente, pide la dirección y registra el pedido automáticamente en Cocina KDS y Pedidos.
            </p>
          </button>

          <button
            type="button"
            onClick={() => updateConfig((prev) => ({ ...prev, salesMode: 'storefront_link' }))}
            className={`p-4 rounded-xl border-2 text-left transition-all ${
              config.salesMode === 'storefront_link'
                ? 'border-emerald-500 bg-emerald-500/10'
                : 'border-zinc-200 dark:border-zinc-800 hover:border-zinc-300'
            }`}
          >
            <div className="flex items-center gap-2.5 font-bold text-zinc-900 dark:text-white">
              <ExternalLink className="w-5 h-5 text-emerald-600" />
              Asistente + Link a Tienda Online para Pagar
            </div>
            <p className="text-xs text-zinc-600 dark:text-zinc-400 mt-1.5">
              El bot responde dudas, horarios, menú y seguimiento de pedidos, y envía el enlace directo a tu tienda online para elegir toppings y pagar con tarjeta o Yape/Plin.
            </p>
          </button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-1">
          <div>
            <label className="block text-xs font-semibold text-zinc-600 dark:text-zinc-400 mb-1">
              URL de tu Tienda Online (variable {'{{link_tienda}}'})
            </label>
            <input
              type="url"
              value={config.storefrontBaseUrl}
              onChange={(e) => updateConfig((prev) => ({ ...prev, storefrontBaseUrl: e.target.value }))}
              className="w-full px-3 py-2 rounded-lg border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-zinc-600 dark:text-zinc-400 mb-1">
              Pausa automática del bot al responder un asesor (minutos)
            </label>
            <input
              type="number"
              min={5}
              max={240}
              value={config.humanHandoffMinutes}
              onChange={(e) =>
                updateConfig((prev) => ({
                  ...prev,
                  humanHandoffMinutes: Math.max(5, Number(e.target.value) || 30),
                }))
              }
              className="w-full px-3 py-2 rounded-lg border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-sm"
            />
          </div>
        </div>
      </div>

      {/* Arquitectura de números */}
      <div className="saas-card p-5 space-y-4">
        <h3 className="text-base font-bold text-zinc-900 dark:text-white">
          Arquitectura de Números WhatsApp Business
        </h3>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <button
            type="button"
            onClick={() => updateConfig((prev) => ({ ...prev, numberMode: 'centralized' }))}
            className={`p-4 rounded-xl border-2 text-left transition-all ${
              config.numberMode === 'centralized'
                ? 'border-emerald-500 bg-emerald-500/10'
                : 'border-zinc-200 dark:border-zinc-800'
            }`}
          >
            <div className="flex items-center gap-2 font-bold text-zinc-900 dark:text-white">
              <Building2 className="w-5 h-5 text-emerald-600" />
              Un solo número para todas las sucursales
            </div>
            <p className="text-xs text-zinc-600 dark:text-zinc-400 mt-1">
              Ideal para call center o marca centralizada. El chatbot pregunta al cliente la sucursal más cercana antes de tomar el pedido.
            </p>
          </button>

          <button
            type="button"
            onClick={() => updateConfig((prev) => ({ ...prev, numberMode: 'per_branch' }))}
            className={`p-4 rounded-xl border-2 text-left transition-all ${
              config.numberMode === 'per_branch'
                ? 'border-emerald-500 bg-emerald-500/10'
                : 'border-zinc-200 dark:border-zinc-800'
            }`}
          >
            <div className="flex items-center gap-2 font-bold text-zinc-900 dark:text-white">
              <Store className="w-5 h-5 text-emerald-600" />
              Un número dedicado por sucursal
            </div>
            <p className="text-xs text-zinc-600 dark:text-zinc-400 mt-1">
              Cada sede tiene su propio Phone Number ID y Token de Meta. El webhook identifica la sede automáticamente por el número receptor.
            </p>
          </button>
        </div>
      </div>

      {/* Credenciales oficiales de Meta / 360dialog */}
      <div className="saas-card p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <PhoneCall className="w-5 h-5 text-emerald-600" />
            <div>
              <h3 className="font-bold text-zinc-900 dark:text-white">
                {isOctuviaProvider
                  ? 'Credenciales Octuvia API (api.octuvia.com/v1)'
                  : is360Provider
                    ? 'Credenciales 360dialog Cloud API (waba-v2.360dialog.io)'
                    : 'Credenciales WhatsApp Cloud API (Meta for Developers)'}
              </h3>
              <p className="text-xs text-zinc-500">
                {config.numberMode === 'centralized'
                  ? 'Configuración global compartida por todas las sucursales.'
                  : 'Editando credenciales exclusivas de la sede seleccionada.'}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-3">
            {config.numberMode === 'per_branch' && (
              <select
                value={credsBranchId}
                onChange={(e) => setCredsBranchId(e.target.value)}
                className="px-3 py-1.5 rounded-lg border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-xs font-semibold"
              >
                {tenants.map((t) => (
                  <option key={t.id} value={t.id}>
                    Sucursal: {t.name}
                  </option>
                ))}
              </select>
            )}

            <label className="inline-flex items-center gap-2 text-xs font-bold cursor-pointer">
              <input
                type="checkbox"
                checked={currentCreds.enabled}
                onChange={(e) => updateCurrentCreds({ enabled: e.target.checked })}
                className="w-4 h-4 accent-emerald-600"
              />
              Envío Real Activo
            </label>
          </div>
        </div>

        {/* Selector de proveedor oficial */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <button
            type="button"
            onClick={() => handleSelectProvider('meta_cloud')}
            className={`p-3 rounded-xl border-2 text-left transition-all ${
              !is360Provider && !isOctuviaProvider
                ? 'border-emerald-500 bg-emerald-500/10'
                : 'border-zinc-200 dark:border-zinc-800 hover:border-zinc-300'
            }`}
          >
            <div className="text-xs font-bold text-zinc-900 dark:text-white">
              Meta WhatsApp Cloud API (Directa)
            </div>
            <p className="text-[11px] text-zinc-500 dark:text-zinc-400 mt-0.5">
              Conexión directa a Meta Graph API sin mensualidad de intermediario.
            </p>
          </button>

          <button
            type="button"
            onClick={() => handleSelectProvider('360dialog')}
            className={`p-3 rounded-xl border-2 text-left transition-all ${
              is360Provider
                ? 'border-emerald-500 bg-emerald-500/10'
                : 'border-zinc-200 dark:border-zinc-800 hover:border-zinc-300'
            }`}
          >
            <div className="text-xs font-bold text-zinc-900 dark:text-white">
              360dialog Cloud API (BSP Oficial)
            </div>
            <p className="text-[11px] text-zinc-500 dark:text-zinc-400 mt-0.5">
              Solo requiere tu D360-API-KEY; soporta registro automático de webhook.
            </p>
          </button>

          <button
            type="button"
            onClick={() => handleSelectProvider('octuvia')}
            className={`p-3 rounded-xl border-2 text-left transition-all ${
              isOctuviaProvider
                ? 'border-violet-500 bg-violet-500/10'
                : 'border-zinc-200 dark:border-zinc-800 hover:border-zinc-300'
            }`}
          >
            <div className="text-xs font-bold text-zinc-900 dark:text-white">
              Octuvia API (Omnicanal + Coexistencia)
            </div>
            <p className="text-[11px] text-zinc-500 dark:text-zinc-400 mt-0.5">
              Una API key para todas tus sedes, Connect Link y coexistencia con app móvil.
            </p>
          </button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {isOctuviaProvider ? (
            <>
              <div className="md:col-span-2">
                <label className="block text-xs font-semibold text-zinc-600 dark:text-zinc-400 mb-1">
                  Octuvia API Key (Bearer octuvia_live_…)
                </label>
                <input
                  type="password"
                  value={currentCreds.octuviaApiKey || ''}
                  onChange={(e) => updateCurrentCreds({ octuviaApiKey: e.target.value.trim() })}
                  placeholder="octuvia_live_..."
                  className="w-full px-3 py-2 rounded-lg border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-sm font-mono"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-zinc-600 dark:text-zinc-400 mb-1">
                  Account ID del número WhatsApp (acc_…)
                </label>
                {octuviaAccounts.length > 0 ? (
                  <select
                    value={currentCreds.octuviaAccountId || ''}
                    onChange={(e) => {
                      const acc = octuviaAccounts.find((a) => a.id === e.target.value);
                      updateCurrentCreds({
                        octuviaAccountId: e.target.value,
                        displayPhoneNumber: acc?.phoneNumber || currentCreds.displayPhoneNumber,
                      });
                    }}
                    className="w-full px-3 py-2 rounded-lg border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-sm font-mono"
                  >
                    <option value="">Selecciona un número conectado...</option>
                    {octuviaAccounts.map((acc) => (
                      <option key={acc.id} value={acc.id}>
                        {acc.name} ({acc.phoneNumber || acc.id}) — {acc.status}
                      </option>
                    ))}
                  </select>
                ) : (
                  <input
                    type="text"
                    value={currentCreds.octuviaAccountId || ''}
                    onChange={(e) => updateCurrentCreds({ octuviaAccountId: e.target.value.trim() })}
                    placeholder="Ej. acc_01J8Z3K4M5N6P7Q8R9S0T1U2V3"
                    className="w-full px-3 py-2 rounded-lg border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-sm font-mono"
                  />
                )}
              </div>

              <div>
                <label className="block text-xs font-semibold text-zinc-600 dark:text-zinc-400 mb-1">
                  Número visible (referencia interna)
                </label>
                <input
                  type="text"
                  value={currentCreds.displayPhoneNumber}
                  onChange={(e) => updateCurrentCreds({ displayPhoneNumber: e.target.value.trim() })}
                  placeholder="Ej. +51 999 888 777"
                  className="w-full px-3 py-2 rounded-lg border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-sm font-mono"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-zinc-600 dark:text-zinc-400 mb-1">
                  Webhook Signing Secret (whsec_… — valida X-Octuvia-Signature)
                </label>
                <input
                  type="password"
                  value={currentCreds.octuviaWebhookSecret || ''}
                  onChange={(e) => updateCurrentCreds({ octuviaWebhookSecret: e.target.value.trim() })}
                  placeholder="Se completa automáticamente al registrar webhook"
                  className="w-full px-3 py-2 rounded-lg border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-sm font-mono"
                />
              </div>

              <div className="md:col-span-2">
                <label className="block text-xs font-semibold text-zinc-600 dark:text-zinc-400 mb-1">
                  Modo de conexión para nuevos números (Connect Link)
                </label>
                <div className="flex flex-wrap items-center gap-2">
                  <select
                    value={octuviaOnboardingMode}
                    onChange={(e) => setOctuviaOnboardingMode(e.target.value as 'cloud_api' | 'business_app')}
                    className="flex-1 min-w-[220px] px-3 py-2 rounded-lg border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-xs font-semibold"
                  >
                    <option value="cloud_api">Solo Cloud API (Recomendado)</option>
                    <option value="business_app">Coexistencia con WhatsApp Business App (QR)</option>
                  </select>
                  <button
                    type="button"
                    onClick={() => void handleCreateOctuviaConnectLink(false)}
                    disabled={isCreatingConnectLink}
                    className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-semibold text-white bg-violet-600 hover:bg-violet-700 transition-colors whitespace-nowrap shrink-0"
                  >
                    <Link2 className="w-3.5 h-3.5" />
                    {isCreatingConnectLink ? 'Creando...' : 'Conectar número'}
                  </button>
                  {currentCreds.octuviaAccountId && (
                    <button
                      type="button"
                      onClick={() => void handleCreateOctuviaConnectLink(true)}
                      disabled={isCreatingConnectLink}
                      title="Generar Connect Link para reautorizar la cuenta actual (account_id)"
                      className="inline-flex items-center gap-1.5 px-2.5 py-2 rounded-lg text-xs font-semibold border border-violet-500/40 text-violet-600 dark:text-violet-300 hover:bg-violet-500/10 transition-colors whitespace-nowrap shrink-0"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                      Reautorizar
                    </button>
                  )}
                </div>

                {activeConnectLink && (
                  <div className="mt-2.5 rounded-xl border border-violet-500/30 bg-violet-500/5 p-3 space-y-2">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2 min-w-0">
                        <span
                          className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider ${
                            activeConnectLink.status === 'completed'
                              ? 'bg-emerald-500/20 text-emerald-700 dark:text-emerald-300'
                              : activeConnectLink.status === 'pending'
                                ? 'bg-amber-500/20 text-amber-700 dark:text-amber-300'
                                : 'bg-rose-500/20 text-rose-700 dark:text-rose-300'
                          }`}
                        >
                          {activeConnectLink.status === 'pending'
                            ? 'Pendiente · Monitoreando'
                            : activeConnectLink.status === 'completed'
                              ? 'Conectado'
                              : activeConnectLink.status === 'cancelled'
                                ? 'Cancelado'
                                : activeConnectLink.status === 'expired'
                                  ? 'Expirado'
                                  : 'Fallido'}
                        </span>
                        <span className="text-[11px] font-mono text-zinc-500 dark:text-zinc-400 truncate">
                          {activeConnectLink.id}
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={() => persistActiveConnectLink(null)}
                        className="text-[11px] text-zinc-500 hover:text-zinc-800 dark:hover:text-zinc-200 underline whitespace-nowrap shrink-0"
                      >
                        Ocultar
                      </button>
                    </div>

                    {activeConnectLink.accountId && (
                      <div className="text-[11px] text-emerald-700 dark:text-emerald-300 font-mono">
                        Account ID confirmado: <strong>{activeConnectLink.accountId}</strong>
                      </div>
                    )}
                    {activeConnectLink.errorCode && (
                      <div className="text-[11px] text-rose-600 dark:text-rose-400 font-mono">
                        Error: {activeConnectLink.errorCode}
                      </div>
                    )}

                    <div className="flex flex-wrap items-center gap-2 pt-0.5">
                      {activeConnectLink.url && activeConnectLink.status === 'pending' && (
                        <>
                          <a
                            href={activeConnectLink.url}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-[11px] font-semibold bg-violet-600 text-white hover:bg-violet-700 whitespace-nowrap shrink-0"
                          >
                            <ExternalLink className="w-3 h-3" />
                            Abrir enlace
                          </a>
                          <button
                            type="button"
                            onClick={() => {
                              void navigator.clipboard.writeText(activeConnectLink.url);
                              dispatchToast(
                                'Enlace copiado',
                                'Comparte este Connect Link para completar Embedded Signup de Meta.',
                                'success'
                              );
                            }}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-[11px] font-semibold border border-zinc-300 dark:border-zinc-700 text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-800 whitespace-nowrap shrink-0"
                          >
                            <Copy className="w-3 h-3" />
                            Copiar enlace
                          </button>
                        </>
                      )}
                      <button
                        type="button"
                        disabled={isCheckingConnectLink}
                        onClick={() => void handleCheckOctuviaConnectLinkStatus(activeConnectLink.id)}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-[11px] font-semibold border border-zinc-300 dark:border-zinc-700 text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-800 disabled:opacity-50 whitespace-nowrap shrink-0"
                      >
                        <RefreshCw className={`w-3 h-3 ${isCheckingConnectLink ? 'animate-spin' : ''}`} />
                        {isCheckingConnectLink ? 'Consultando...' : 'Verificar estado'}
                      </button>
                    </div>
                  </div>
                )}
              </div>
            </>
          ) : is360Provider ? (
            <>
              <div className="md:col-span-2">
                <label className="block text-xs font-semibold text-zinc-600 dark:text-zinc-400 mb-1">
                  D360-API-KEY (generada en 360dialog Hub)
                </label>
                <input
                  type="password"
                  value={currentCreds.d360ApiKey || ''}
                  onChange={(e) => updateCurrentCreds({ d360ApiKey: e.target.value.trim() })}
                  placeholder="Pega aquí tu API Key de 360dialog..."
                  className="w-full px-3 py-2 rounded-lg border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-sm font-mono"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-zinc-600 dark:text-zinc-400 mb-1">
                  Phone Number ID (opcional en número único; útil por sucursal)
                </label>
                <input
                  type="text"
                  value={currentCreds.phoneNumberId}
                  onChange={(e) => updateCurrentCreds({ phoneNumberId: e.target.value.trim() })}
                  placeholder="Ej. 108456789012345"
                  className="w-full px-3 py-2 rounded-lg border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-sm font-mono"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-zinc-600 dark:text-zinc-400 mb-1">
                  Número visible (referencia interna)
                </label>
                <input
                  type="text"
                  value={currentCreds.displayPhoneNumber}
                  onChange={(e) => updateCurrentCreds({ displayPhoneNumber: e.target.value.trim() })}
                  placeholder="Ej. +51 999 888 777"
                  className="w-full px-3 py-2 rounded-lg border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-sm font-mono"
                />
              </div>
            </>
          ) : (
            <>
              <div>
                <label className="block text-xs font-semibold text-zinc-600 dark:text-zinc-400 mb-1">
                  Phone Number ID (Meta)
                </label>
                <input
                  type="text"
                  value={currentCreds.phoneNumberId}
                  onChange={(e) => updateCurrentCreds({ phoneNumberId: e.target.value.trim() })}
                  placeholder="Ej. 108456789012345"
                  className="w-full px-3 py-2 rounded-lg border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-sm font-mono"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-zinc-600 dark:text-zinc-400 mb-1">
                  WhatsApp Business Account ID (WABA ID)
                </label>
                <input
                  type="text"
                  value={currentCreds.wabaId}
                  onChange={(e) => updateCurrentCreds({ wabaId: e.target.value.trim() })}
                  placeholder="Ej. 109876543210987"
                  className="w-full px-3 py-2 rounded-lg border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-sm font-mono"
                />
              </div>

              <div className="md:col-span-2">
                <label className="block text-xs font-semibold text-zinc-600 dark:text-zinc-400 mb-1">
                  Permanent Access Token (System User Token)
                </label>
                <input
                  type="password"
                  value={currentCreds.accessToken}
                  onChange={(e) => updateCurrentCreds({ accessToken: e.target.value.trim() })}
                  placeholder="EAAG..."
                  className="w-full px-3 py-2 rounded-lg border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-sm font-mono"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-zinc-600 dark:text-zinc-400 mb-1">
                  Webhook Verify Token (pegar en Meta)
                </label>
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={currentCreds.verifyToken}
                    onChange={(e) => updateCurrentCreds({ verifyToken: e.target.value.trim() })}
                    className="flex-1 px-3 py-2 rounded-lg border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-sm font-mono"
                  />
                  <button
                    type="button"
                    onClick={() => handleCopyText(currentCreds.verifyToken, 'Verify Token')}
                    className="px-3 py-2 rounded-lg border border-zinc-200 dark:border-zinc-700 hover:bg-zinc-100 dark:hover:bg-zinc-800"
                    title="Copiar Verify Token"
                  >
                    <Copy className="w-4 h-4" />
                  </button>
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-zinc-600 dark:text-zinc-400 mb-1">
                  App Secret (opcional — valida firma X-Hub-Signature-256)
                </label>
                <input
                  type="password"
                  value={currentCreds.appSecret}
                  onChange={(e) => updateCurrentCreds({ appSecret: e.target.value.trim() })}
                  placeholder="Opcional pero recomendado en producción"
                  className="w-full px-3 py-2 rounded-lg border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-sm font-mono"
                />
              </div>
            </>
          )}

          <div>
            <label className="block text-xs font-semibold text-zinc-600 dark:text-zinc-400 mb-1">
              {isOctuviaProvider
                ? 'URL del Webhook HTTPS (se registra en Octuvia → /api/whatsapp/octuvia-webhook)'
                : is360Provider
                  ? 'URL del Webhook HTTPS (se registra en 360dialog)'
                  : 'URL del Webhook (configurar en Meta → WhatsApp → Configuration)'}
            </label>
            <div className="flex gap-2">
              <input
                type="url"
                value={currentCreds.webhookUrl}
                onChange={(e) => updateCurrentCreds({ webhookUrl: e.target.value.trim() })}
                className="flex-1 px-3 py-2 rounded-lg border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-xs font-mono"
              />
              <button
                type="button"
                onClick={() => handleCopyText(currentCreds.webhookUrl, 'URL Webhook')}
                className="px-3 py-2 rounded-lg border border-zinc-200 dark:border-zinc-700 hover:bg-zinc-100 dark:hover:bg-zinc-800"
                title="Copiar URL Webhook"
              >
                <Copy className="w-4 h-4" />
              </button>
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-zinc-600 dark:text-zinc-400 mb-1">
              URL Servidor Node.js (Realtime / Webhook)
            </label>
            <input
              type="url"
              value={config.realtimeServerUrl}
              onChange={(e) => updateConfig((prev) => ({ ...prev, realtimeServerUrl: e.target.value.trim() }))}
              placeholder="https://tu-dominio.com/realtime"
              className="w-full px-3 py-2 rounded-lg border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-xs font-mono"
            />
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 pt-2">
          <button
            type="button"
            onClick={handleTestMeta}
            disabled={isTestingMeta}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-semibold text-white whitespace-nowrap shrink-0"
            style={{ backgroundColor: isOctuviaProvider ? '#6D28D9' : '#25D366' }}
          >
            <CheckCircle2 className="w-4 h-4" />
            {isTestingMeta
              ? isOctuviaProvider
                ? 'Probando Octuvia...'
                : is360Provider
                  ? 'Probando 360dialog...'
                  : 'Probando con Meta...'
              : isOctuviaProvider
                ? 'Probar Conexión y Cargar Números'
                : is360Provider
                  ? 'Probar Conexión 360dialog'
                  : 'Probar Conexión con Meta'}
          </button>

          {isOctuviaProvider && (
            <>
              <button
                type="button"
                onClick={handleRegisterOctuviaWebhook}
                disabled={isRegisteringWebhook}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-semibold text-white whitespace-nowrap shrink-0"
                style={{ backgroundColor: customization.primaryColor }}
              >
                <ExternalLink className="w-4 h-4" />
                {isRegisteringWebhook ? 'Registrando...' : 'Registrar Webhook en Octuvia'}
              </button>

              {Boolean(currentCreds.octuviaWebhookEndpointId?.trim()) && (
                <button
                  type="button"
                  onClick={handleTestOctuviaWebhook}
                  disabled={isTestingOctuviaWebhook}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-semibold border border-violet-300 dark:border-violet-700 bg-violet-50 dark:bg-violet-950/40 text-violet-700 dark:text-violet-300 hover:bg-violet-100 dark:hover:bg-violet-900/50 transition-colors whitespace-nowrap shrink-0"
                >
                  <Activity className={`w-3.5 h-3.5 ${isTestingOctuviaWebhook ? 'animate-pulse' : ''}`} />
                  {isTestingOctuviaWebhook ? 'Probando...' : 'Probar Webhook'}
                </button>
              )}

              {Boolean(currentCreds.octuviaAccountId?.trim()) && (
                <button
                  type="button"
                  onClick={handleReconnectOctuviaAccount}
                  disabled={isReconnectingOctuvia}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-semibold border border-amber-300 dark:border-amber-700 bg-amber-50 dark:bg-amber-950/40 text-amber-700 dark:text-amber-300 hover:bg-amber-100 dark:hover:bg-amber-900/50 transition-colors whitespace-nowrap shrink-0"
                >
                  <Plug className="w-3.5 h-3.5" />
                  {isReconnectingOctuvia ? 'Reconectando...' : 'Reconectar Número'}
                </button>
              )}

              <button
                type="button"
                onClick={handleReconcileOctuviaEvents}
                disabled={isReconcilingOctuvia}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-semibold border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-zinc-700 dark:text-zinc-200 hover:bg-zinc-50 dark:hover:bg-zinc-800 transition-colors whitespace-nowrap shrink-0"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${isReconcilingOctuvia ? 'animate-spin' : ''}`} />
                {isReconcilingOctuvia ? 'Recuperando...' : 'Recuperar Eventos'}
              </button>
            </>
          )}

          {is360Provider && (
            <button
              type="button"
              onClick={handleRegister360Webhook}
              disabled={isRegisteringWebhook}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-semibold text-white whitespace-nowrap shrink-0"
              style={{ backgroundColor: customization.primaryColor }}
            >
              <ExternalLink className="w-4 h-4" />
              {isRegisteringWebhook ? 'Registrando...' : 'Registrar Webhook en 360dialog'}
            </button>
          )}

          <button
            type="button"
            onClick={handleSyncServer}
            disabled={isSyncingServer}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-semibold border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-zinc-800 dark:text-zinc-100 whitespace-nowrap shrink-0"
          >
            <RefreshCw className={`w-4 h-4 ${isSyncingServer ? 'animate-spin' : ''}`} />
            Guardar y Sincronizar con Servidor
          </button>

          <button
            type="button"
            onClick={handleResetDefaults}
            className="inline-flex items-center gap-2 px-3 py-2 rounded-lg text-xs font-semibold text-zinc-500 hover:text-zinc-800 dark:hover:text-zinc-200 whitespace-nowrap shrink-0"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            Restablecer valores
          </button>
        </div>

        {/* Gestor de Plantillas WABA de Octuvia */}
        {isOctuviaProvider && (
          <div className="pt-4 mt-2 border-t border-zinc-200 dark:border-zinc-800 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h4 className="text-sm font-bold text-zinc-900 dark:text-white">
                  Plantillas WhatsApp (WABA vía Octuvia)
                </h4>
                <p className="text-xs text-zinc-500 dark:text-zinc-400">
                  Sincroniza plantillas aprobadas o envía nuevas plantillas a revisión de Meta directamente desde el ERP.
                </p>
              </div>
              <button
                type="button"
                onClick={handleLoadOctuviaTemplates}
                disabled={isLoadingTemplates}
                className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg text-xs font-semibold border border-violet-500/30 bg-violet-500/10 text-violet-700 dark:text-violet-300 hover:bg-violet-500/20 transition-colors whitespace-nowrap shrink-0"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${isLoadingTemplates ? 'animate-spin' : ''}`} />
                {isLoadingTemplates ? 'Sincronizando...' : 'Sincronizar Plantillas'}
              </button>
            </div>

            {octuviaTemplates.length > 0 && (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5 max-h-56 overflow-y-auto pr-1">
                {octuviaTemplates.map((tpl) => (
                  <div
                    key={tpl.id || `${tpl.name}_${tpl.language}`}
                    className="p-3 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50/70 dark:bg-zinc-900/50 space-y-1"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-bold font-mono text-zinc-900 dark:text-white truncate">
                        {tpl.name}
                      </span>
                      <span
                        className={`text-[10px] font-bold px-2 py-0.5 rounded-full whitespace-nowrap shrink-0 ${
                          tpl.status === 'APPROVED'
                            ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                            : tpl.status === 'REJECTED'
                              ? 'bg-rose-500/15 text-rose-700 dark:text-rose-300'
                              : 'bg-amber-500/15 text-amber-700 dark:text-amber-300'
                        }`}
                      >
                        {tpl.status}
                      </span>
                    </div>
                    <div className="text-[11px] text-zinc-500 dark:text-zinc-400">
                      {tpl.category} · {tpl.language}
                    </div>
                    {tpl.bodyText && (
                      <p className="text-xs text-zinc-700 dark:text-zinc-300 line-clamp-2">{tpl.bodyText}</p>
                    )}
                  </div>
                ))}
              </div>
            )}

            <div className="p-3.5 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50/50 dark:bg-zinc-900/40 space-y-3">
              <div className="text-xs font-bold text-zinc-800 dark:text-zinc-200">
                Crear nueva plantilla (envía a revisión de Meta)
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                <input
                  type="text"
                  value={newTplName}
                  onChange={(e) => setNewTplName(e.target.value)}
                  placeholder="nombre_en_snake_case"
                  className="px-3 py-2 rounded-lg border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-xs font-mono"
                />
                <select
                  value={newTplCategory}
                  onChange={(e) => setNewTplCategory(e.target.value as 'UTILITY' | 'MARKETING' | 'AUTHENTICATION')}
                  className="px-3 py-2 rounded-lg border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-xs font-semibold"
                >
                  <option value="UTILITY">UTILITY (Pedidos / Avisos)</option>
                  <option value="MARKETING">MARKETING (Promos)</option>
                  <option value="AUTHENTICATION">AUTHENTICATION (OTP)</option>
                </select>
                <select
                  value={newTplLanguage}
                  onChange={(e) => setNewTplLanguage(e.target.value)}
                  className="px-3 py-2 rounded-lg border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-xs font-semibold"
                >
                  <option value="es">Español (es)</option>
                  <option value="es_PE">Español Perú (es_PE)</option>
                  <option value="en_US">Inglés (en_US)</option>
                </select>
              </div>
              <div className="flex flex-col sm:flex-row gap-2">
                <input
                  type="text"
                  value={newTplBody}
                  onChange={(e) => setNewTplBody(e.target.value)}
                  placeholder="Ej. Hola {{1}}, tu pedido #{{2}} ya salió con el repartidor."
                  className="flex-1 px-3 py-2 rounded-lg border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-xs"
                />
                <button
                  type="button"
                  onClick={handleCreateOctuviaTemplate}
                  disabled={isCreatingTemplate}
                  className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-lg text-xs font-semibold text-white bg-violet-600 hover:bg-violet-700 transition-colors whitespace-nowrap shrink-0"
                >
                  {isCreatingTemplate ? 'Enviando...' : 'Enviar plantilla a revisión'}
                </button>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Canales Sociales Meta (Facebook Messenger & Instagram DM) */}
      <div className="saas-card p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h3 className="font-bold text-base text-zinc-900 dark:text-white">
              Facebook Messenger & Instagram DM (Meta Graph API)
            </h3>
            <p className="text-xs text-zinc-500 dark:text-zinc-400">
              Conecta tu Página de Facebook y cuenta profesional de Instagram para recibir y responder mensajes en tiempo real desde la Bandeja Omnicanal.
            </p>
          </div>
          <button
            type="button"
            onClick={handleSyncServer}
            disabled={isSyncingServer}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-zinc-900 dark:bg-zinc-100 text-white dark:text-zinc-900 text-xs font-semibold hover:opacity-90 disabled:opacity-50 whitespace-nowrap shrink-0"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isSyncingServer ? 'animate-spin' : ''}`} />
            Sincronizar con servidor
          </button>
        </div>

        {/* Webhook compartido para Messenger e Instagram */}
        <div className="p-3.5 rounded-xl bg-zinc-50 dark:bg-zinc-900/60 border border-zinc-200 dark:border-zinc-800 space-y-2">
          <div className="text-[11px] font-bold text-zinc-700 dark:text-zinc-200">
            Webhook compartido en Meta for Developers (Messenger e Instagram)
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
            <div className="flex items-center gap-1.5 bg-white dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 rounded-lg px-2.5 py-1.5">
              <span className="text-[10px] font-semibold text-zinc-500 shrink-0">Callback URL:</span>
              <code className="text-[11px] font-mono text-zinc-800 dark:text-zinc-200 truncate flex-1">
                {currentCreds.webhookUrl}
              </code>
              <button
                type="button"
                onClick={() => handleCopyText(currentCreds.webhookUrl, 'Webhook URL')}
                className="p-1 rounded hover:bg-zinc-100 dark:hover:bg-zinc-800 text-zinc-500"
                title="Copiar Webhook URL"
              >
                <Copy className="w-3.5 h-3.5" />
              </button>
            </div>
            <div className="flex items-center gap-1.5 bg-white dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 rounded-lg px-2.5 py-1.5">
              <span className="text-[10px] font-semibold text-zinc-500 shrink-0">Verify Token:</span>
              <code className="text-[11px] font-mono text-zinc-800 dark:text-zinc-200 truncate flex-1">
                {currentCreds.verifyToken}
              </code>
              <button
                type="button"
                onClick={() => handleCopyText(currentCreds.verifyToken, 'Verify Token')}
                className="p-1 rounded hover:bg-zinc-100 dark:hover:bg-zinc-800 text-zinc-500"
                title="Copiar Verify Token"
              >
                <Copy className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
          <p className="text-[11px] text-zinc-500 dark:text-zinc-400">
            Suscribe los campos <code className="font-mono text-zinc-700 dark:text-zinc-300">messages</code>,{' '}
            <code className="font-mono text-zinc-700 dark:text-zinc-300">messaging_postbacks</code> y{' '}
            <code className="font-mono text-zinc-700 dark:text-zinc-300">message_reads</code> en los productos Messenger e Instagram de tu App de Meta.
          </p>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {/* Facebook Messenger */}
          <div className="p-4 rounded-xl border border-zinc-200 dark:border-zinc-800 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <span className="font-bold text-sm text-[#0084FF]">Facebook Messenger</span>
                {config.metaSocialChannels.facebookPageName && (
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-blue-50 dark:bg-blue-950/50 text-[10px] font-semibold text-[#0084FF] truncate">
                    <CheckCircle2 className="w-3 h-3 shrink-0" />
                    {config.metaSocialChannels.facebookPageName}
                  </span>
                )}
              </div>
              <label className="inline-flex items-center gap-1.5 text-xs font-semibold cursor-pointer shrink-0">
                <input
                  type="checkbox"
                  checked={config.metaSocialChannels.facebookEnabled}
                  onChange={(e) =>
                    updateConfig((prev) => ({
                      ...prev,
                      metaSocialChannels: {
                        ...prev.metaSocialChannels,
                        facebookEnabled: e.target.checked,
                      },
                    }))
                  }
                  className="accent-[#0084FF]"
                />
                Activo
              </label>
            </div>
            <input
              type="text"
              value={config.metaSocialChannels.facebookPageId}
              onChange={(e) =>
                updateConfig((prev) => ({
                  ...prev,
                  metaSocialChannels: {
                    ...prev.metaSocialChannels,
                    facebookPageId: e.target.value.trim(),
                  },
                }))
              }
              placeholder="Facebook Page ID"
              className="w-full px-3 py-2 rounded-lg border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-xs font-mono"
            />
            <input
              type="password"
              value={config.metaSocialChannels.facebookAccessToken}
              onChange={(e) =>
                updateConfig((prev) => ({
                  ...prev,
                  metaSocialChannels: {
                    ...prev.metaSocialChannels,
                    facebookAccessToken: e.target.value.trim(),
                  },
                }))
              }
              placeholder="Page Access Token (Meta)"
              className="w-full px-3 py-2 rounded-lg border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-xs font-mono"
            />
            <div className="flex items-center justify-end">
              <button
                type="button"
                onClick={() => void handleTestSocialChannel('facebook')}
                disabled={isTestingFacebook}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[#0084FF]/40 text-[#0084FF] hover:bg-[#0084FF]/10 text-xs font-semibold disabled:opacity-50 whitespace-nowrap"
              >
                <Plug className={`w-3.5 h-3.5 ${isTestingFacebook ? 'animate-pulse' : ''}`} />
                {isTestingFacebook ? 'Verificando...' : 'Probar Messenger'}
              </button>
            </div>
          </div>

          {/* Instagram DM */}
          <div className="p-4 rounded-xl border border-zinc-200 dark:border-zinc-800 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <span className="font-bold text-sm text-[#E1306C]">Instagram Direct (DM)</span>
                {config.metaSocialChannels.instagramUsername && (
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-pink-50 dark:bg-pink-950/50 text-[10px] font-semibold text-[#E1306C] truncate">
                    <CheckCircle2 className="w-3 h-3 shrink-0" />
                    @{config.metaSocialChannels.instagramUsername.replace(/^@/, '')}
                  </span>
                )}
              </div>
              <label className="inline-flex items-center gap-1.5 text-xs font-semibold cursor-pointer shrink-0">
                <input
                  type="checkbox"
                  checked={config.metaSocialChannels.instagramEnabled}
                  onChange={(e) =>
                    updateConfig((prev) => ({
                      ...prev,
                      metaSocialChannels: {
                        ...prev.metaSocialChannels,
                        instagramEnabled: e.target.checked,
                      },
                    }))
                  }
                  className="accent-[#E1306C]"
                />
                Activo
              </label>
            </div>
            <input
              type="text"
              value={config.metaSocialChannels.instagramAccountId}
              onChange={(e) =>
                updateConfig((prev) => ({
                  ...prev,
                  metaSocialChannels: {
                    ...prev.metaSocialChannels,
                    instagramAccountId: e.target.value.trim(),
                  },
                }))
              }
              placeholder="Instagram Business Account ID"
              className="w-full px-3 py-2 rounded-lg border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-xs font-mono"
            />
            <input
              type="password"
              value={config.metaSocialChannels.instagramAccessToken}
              onChange={(e) =>
                updateConfig((prev) => ({
                  ...prev,
                  metaSocialChannels: {
                    ...prev.metaSocialChannels,
                    instagramAccessToken: e.target.value.trim(),
                  },
                }))
              }
              placeholder="Instagram Access Token (Meta)"
              className="w-full px-3 py-2 rounded-lg border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-xs font-mono"
            />
            <div className="flex items-center justify-end">
              <button
                type="button"
                onClick={() => void handleTestSocialChannel('instagram')}
                disabled={isTestingInstagram}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[#E1306C]/40 text-[#E1306C] hover:bg-[#E1306C]/10 text-xs font-semibold disabled:opacity-50 whitespace-nowrap"
              >
                <Plug className={`w-3.5 h-3.5 ${isTestingInstagram ? 'animate-pulse' : ''}`} />
                {isTestingInstagram ? 'Verificando...' : 'Probar Instagram'}
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* Registro de Envíos y Seguimiento (Logs) */}
      <div className="saas-card p-5 space-y-3">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Activity className="w-4 h-4 text-emerald-600" />
            <h3 className="font-bold text-sm text-zinc-900 dark:text-white">
              Registro de Envíos y Seguimiento ({logs.length})
            </h3>
          </div>
          <button
            type="button"
            onClick={() => setLogs(loadWhatsAppLogs())}
            className="text-xs font-semibold text-emerald-600 hover:underline"
          >
            Actualizar
          </button>
        </div>

        {logs.length === 0 ? (
          <p className="text-xs text-zinc-500 py-6 text-center">
            Aún no hay envíos registrados. Cambia el estado de un pedido o prueba el chatbot en la Bandeja para ver la actividad aquí.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead>
                <tr className="border-b border-zinc-200 dark:border-zinc-800 text-left text-zinc-500">
                  <th className="py-2 pr-3">Fecha</th>
                  <th className="py-2 pr-3">Tipo</th>
                  <th className="py-2 pr-3">Destino</th>
                  <th className="py-2 pr-3">Resumen</th>
                  <th className="py-2">Estado</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-100 dark:divide-zinc-800/70">
                {logs.slice(0, 25).map((log) => (
                  <tr key={log.id}>
                    <td className="py-2 pr-3 font-mono text-[11px] text-zinc-500 whitespace-nowrap">
                      {new Date(log.timestamp).toLocaleTimeString()}
                    </td>
                    <td className="py-2 pr-3 whitespace-nowrap font-semibold">
                      {log.channelType === 'order_status'
                        ? `Seguimiento ${log.orderNumber || ''}`
                        : log.channelType === 'agent_reply'
                          ? 'Asesor'
                          : 'Chatbot'}
                    </td>
                    <td className="py-2 pr-3 font-mono whitespace-nowrap">+{log.toPhone}</td>
                    <td className="py-2 pr-3 max-w-xs truncate text-zinc-600 dark:text-zinc-300">
                      {log.summary}
                    </td>
                    <td className="py-2 whitespace-nowrap">
                      <span
                        className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold ${
                          log.status === 'sent'
                            ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                            : log.status === 'simulated'
                              ? 'bg-sky-500/15 text-sky-700 dark:text-sky-300'
                              : 'bg-rose-500/15 text-rose-700 dark:text-rose-300'
                        }`}
                      >
                        {log.status === 'failed' && <AlertCircle className="w-3 h-3" />}
                        {log.status === 'sent' ? 'Enviado' : log.status === 'simulated' ? 'Simulado' : 'Error'}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
};
