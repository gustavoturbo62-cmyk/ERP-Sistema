import React, { useEffect, useMemo, useRef, useState } from 'react';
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
  OctuviaSocialAccountSummary,
  OctuviaTemplateItem,
  OctuviaWhatsAppProfile,
  WhatsAppDeliveryLog,
  WhatsAppMetaCredentials,
  WhatsAppModuleConfig,
} from '../../types/whatsapp';
import {
  WHATSAPP_CONFIG_KEY,
  buildWhatsAppCompanyProfile,
  createDefaultWhatsAppConfig,
  createEmptyMetaCredentials,
  createOctuviaConnectLink,
  createOctuviaTemplate,
  fetchOctuviaTemplates,
  fetchOctuviaWhatsAppProfile,
  fetchWhatsAppServerState,
  getOctuviaConnectLinkStatus,
  getScheduleStatus,
  listOctuviaSocialAccounts,
  loadWhatsAppConfig,
  loadWhatsAppLogs,
  reconnectOctuviaAccount,
  reconcileOctuviaEvents,
  register360DialogWebhook,
  registerOctuviaWebhook,
  saveWhatsAppConfig,
  serializeBranchesForWhatsAppAi,
  syncOctuviaConversations,
  syncWhatsAppConfigToServer,
  testMetaConnection,
  testMetaSocialConnection,
  testOctuviaWebhook,
  updateOctuviaWhatsAppProfile,
} from '../../utils/whatsappService';
import { WhatsAppSchedulePanel } from '../whatsapp/WhatsAppSchedulePanel';
import { forcePersistKeyToServer } from '../../utils/diskPersistence';

export const ApiConnectionsTab: React.FC = () => {
  const {
    activeTenant,
    tenants,
    customization,
    companyInfo,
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
  const [isDiscoveringSocialAccounts, setIsDiscoveringSocialAccounts] = useState(false);
  const [isSyncingSocialChats, setIsSyncingSocialChats] = useState<'facebook' | 'instagram' | null>(null);
  const [octuviaFacebookAccounts, setOctuviaFacebookAccounts] = useState<OctuviaSocialAccountSummary[]>([]);
  const [octuviaInstagramAccounts, setOctuviaInstagramAccounts] = useState<OctuviaSocialAccountSummary[]>([]);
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
  // No cachear la lista de cuentas en localStorage: siempre se obtiene en vivo desde Octuvia
  // para que todos los navegadores muestren exactamente las cuentas de la API Key sincronizada.
  const [octuviaAccounts, setOctuviaAccounts] = useState<OctuviaAccountSummary[]>([]);
  useEffect(() => {
    try {
      localStorage.removeItem('kh_octuvia_accounts_v1');
    } catch {
      /* ignore */
    }
  }, []);
  const [octuviaOnboardingMode, setOctuviaOnboardingMode] = useState<'cloud_api' | 'business_app'>('cloud_api');
  const [octuviaTemplates, setOctuviaTemplates] = useState<OctuviaTemplateItem[]>([]);
  const [isLoadingTemplates, setIsLoadingTemplates] = useState(false);
  const [isCreatingTemplate, setIsCreatingTemplate] = useState(false);
  const [newTplName, setNewTplName] = useState('');
  const [newTplCategory, setNewTplCategory] = useState<'UTILITY' | 'MARKETING' | 'AUTHENTICATION'>('UTILITY');
  const [newTplLanguage, setNewTplLanguage] = useState('es');
  const [newTplBody, setNewTplBody] = useState('Hola {{1}}, tu pedido #{{2}} está listo.');
  const [isSyncingServer, setIsSyncingServer] = useState(false);
  const [showAdvancedOctuvia, setShowAdvancedOctuvia] = useState(false);
  const [showWaProfileEditor, setShowWaProfileEditor] = useState(false);
  const [waProfile, setWaProfile] = useState<OctuviaWhatsAppProfile>({
    about: '',
    description: '',
    address: '',
    email: '',
    websites: [],
    timezone: 'America/Lima',
  });
  const [isLoadingWaProfile, setIsLoadingWaProfile] = useState(false);
  const [isSavingWaProfile, setIsSavingWaProfile] = useState(false);

  useEffect(() => {
    setCredsBranchId(activeTenant.id);
  }, [activeTenant.id]);

  const refreshMergedLogs = async (serverBaseUrl?: string) => {
    const localLogs = loadWhatsAppLogs();
    const srv = await fetchWhatsAppServerState(serverBaseUrl ?? config.realtimeServerUrl).catch(() => ({
      ok: false,
      logs: [] as WhatsAppDeliveryLog[],
    }));
    const serverLogs = srv.ok && Array.isArray(srv.logs) ? srv.logs : [];
    const byId = new Map<string, WhatsAppDeliveryLog>();
    for (const item of [...serverLogs, ...localLogs]) {
      if (item && item.id && !byId.has(item.id)) {
        byId.set(item.id, item);
      }
    }
    const merged = Array.from(byId.values()).sort(
      (a, b) => Date.parse(b.timestamp || '') - Date.parse(a.timestamp || '')
    );
    setLogs(merged.slice(0, 100));
  };

  useEffect(() => {
    void refreshMergedLogs(config.realtimeServerUrl);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [config.realtimeServerUrl]);

  // Mantener sincronizado el estado local cuando otro navegador o el servidor actualiza kh_whatsapp_config_v1
  useEffect(() => {
    const syncFromStorage = () => {
      setConfig(loadWhatsAppConfig());
      setLogs(loadWhatsAppLogs());
    };
    const onStorage = (ev: StorageEvent) => {
      if (!ev.key || ev.key === WHATSAPP_CONFIG_KEY || ev.key === 'kh_whatsapp_logs_v1') {
        syncFromStorage();
      }
    };
    window.addEventListener('storage', onStorage);
    window.addEventListener('kh:initial-reconcile-complete', syncFromStorage);
    return () => {
      window.removeEventListener('storage', onStorage);
      window.removeEventListener('kh:initial-reconcile-complete', syncFromStorage);
    };
  }, []);

  const autoSyncTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (autoSyncTimerRef.current) {
        window.clearTimeout(autoSyncTimerRef.current);
      }
    };
  }, []);

  const updateConfig = (updater: (prev: WhatsAppModuleConfig) => WhatsAppModuleConfig) => {
    setConfig((prev) => {
      const next = saveWhatsAppConfig(updater(prev));
      void forcePersistKeyToServer(WHATSAPP_CONFIG_KEY, JSON.stringify(next)).catch(() => null);
      if (autoSyncTimerRef.current) {
        window.clearTimeout(autoSyncTimerRef.current);
      }
      autoSyncTimerRef.current = window.setTimeout(() => {
        void syncWhatsAppConfigToServer({
          config: next,
          products,
          brandName: customization.appName,
          companyProfile: buildWhatsAppCompanyProfile(companyInfo, customization),
          geminiConfig: {
            apiKey: geminiConfig.apiKey,
            defaultModel: geminiConfig.defaultModel,
            temperature: geminiConfig.temperature,
          },
          branches: serializeBranchesForWhatsAppAi(tenants),
          orders,
        });
      }, 900);
      return next;
    });
  };

  const currentCreds: WhatsAppMetaCredentials = useMemo(() => {
    if (config.numberMode === 'per_branch') {
      return config.branchCredentials[credsBranchId] || createEmptyMetaCredentials(config.realtimeServerUrl);
    }
    return config.centralizedCredentials;
  }, [config, credsBranchId]);

  const buildPatchedCredsConfig = (
    prev: WhatsAppModuleConfig,
    patch: Partial<WhatsAppMetaCredentials>
  ): WhatsAppModuleConfig => {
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
  };

  const updateCurrentCreds = (patch: Partial<WhatsAppMetaCredentials>) => {
    updateConfig((prev) => buildPatchedCredsConfig(prev, patch));
  };

  const syncConfigToServer = async (
    targetConfig: WhatsAppModuleConfig,
    options?: { silent?: boolean; successTitle?: string; successMessage?: string }
  ) => {
    const savedConfig = saveWhatsAppConfig(targetConfig);
    // Persistir en PHP MySQL con límite de 8s para que un corte HTTP/2 jamás bloquee la sincronización con Node.js
    await Promise.race([
      forcePersistKeyToServer(WHATSAPP_CONFIG_KEY, JSON.stringify(savedConfig)).catch(() => null),
      new Promise((resolve) => window.setTimeout(resolve, 8000)),
    ]);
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
    if (!options?.silent) {
      if (res.ok) {
        dispatchToast(
          options?.successTitle || 'Sincronizado con el servidor',
          options?.successMessage || 'El webhook ya tiene tus flujos, catálogo y número WhatsApp actualizados.',
          'success'
        );
      } else {
        dispatchToast(
          'Configuración guardada localmente',
          `No se pudo alcanzar el servidor Node.js (${res.error}). Se sincronizará cuando esté en línea.`,
          'warning'
        );
      }
    }
    return res;
  };

  const is360Provider = false;
  const isOctuviaProvider = true;
  const scheduleStatus = getScheduleStatus(config);

  useEffect(() => {
    if (currentCreds.provider !== 'octuvia') {
      const url = String(currentCreds.webhookUrl || '');
      const nextWebhook = url.endsWith('/api/whatsapp/webhook')
        ? url.replace(/\/api\/whatsapp\/webhook$/, '/api/whatsapp/octuvia-webhook')
        : url;
      updateCurrentCreds({ provider: 'octuvia', webhookUrl: nextWebhook });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentCreds.provider]);

  // Consultar en vivo los números reales de Octuvia al abrir la pestaña o al cambiar la API Key
  useEffect(() => {
    const apiKey = String(currentCreds.octuviaApiKey || '').trim();
    setOctuviaAccounts([]);
    if (!apiKey) return;

    let cancelled = false;
    const timer = window.setTimeout(() => {
      void testMetaConnection(
        {
          ...currentCreds,
          provider: 'octuvia',
          octuviaApiKey: apiKey,
        },
        config.realtimeServerUrl
      ).then((res) => {
        if (cancelled) return;
        if (res.ok && Array.isArray(res.accounts)) {
          setOctuviaAccounts(res.accounts);
        }
      });
    }, 350);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentCreds.octuviaApiKey, config.realtimeServerUrl, credsBranchId, config.numberMode]);

  const handleLoadWaProfile = async () => {
    if (!currentCreds.octuviaApiKey?.trim() || !currentCreds.octuviaAccountId?.trim()) {
      dispatchToast('Datos incompletos', 'Ingresa tu API Key y selecciona un número primero.', 'warning');
      return;
    }
    setIsLoadingWaProfile(true);
    const res = await fetchOctuviaWhatsAppProfile({
      octuviaApiKey: currentCreds.octuviaApiKey.trim(),
      accountId: currentCreds.octuviaAccountId.trim(),
      serverBaseUrl: config.realtimeServerUrl,
    });
    setIsLoadingWaProfile(false);
    if (res.ok && res.profile) {
      setWaProfile(res.profile);
      setShowWaProfileEditor(true);
      dispatchToast('Perfil cargado', 'Se obtuvo el perfil actual de WhatsApp Business desde Octuvia.', 'success');
    } else {
      dispatchToast('No se pudo cargar el perfil', res.error || 'Verifica tu conexión con Octuvia.', 'error');
    }
  };

  const handleSaveWaProfile = async () => {
    if (!currentCreds.octuviaApiKey?.trim() || !currentCreds.octuviaAccountId?.trim()) return;
    setIsSavingWaProfile(true);
    const res = await updateOctuviaWhatsAppProfile({
      octuviaApiKey: currentCreds.octuviaApiKey.trim(),
      accountId: currentCreds.octuviaAccountId.trim(),
      profile: waProfile,
      serverBaseUrl: config.realtimeServerUrl,
    });
    setIsSavingWaProfile(false);
    if (res.ok) {
      dispatchToast('Perfil actualizado', 'Tu perfil de WhatsApp Business se actualizó vía Octuvia.', 'success');
    } else {
      dispatchToast('Error al actualizar perfil', res.error || 'No se pudo guardar en Octuvia.', 'error');
    }
  };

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
        const currentExists = Boolean(
          currentCreds.octuviaAccountId &&
            res.accounts.some((acc) => acc.id === currentCreds.octuviaAccountId)
        );
        if ((!currentCreds.octuviaAccountId || !currentExists) && res.accounts.length > 0) {
          const preferred =
            res.accounts.find((acc) => String(acc.status || '').toLowerCase() === 'connected') ||
            res.accounts[0];
          const nextConfig = buildPatchedCredsConfig(config, {
            octuviaAccountId: preferred.id,
            displayPhoneNumber: preferred.phoneNumber || currentCreds.displayPhoneNumber,
          });
          setConfig(saveWhatsAppConfig(nextConfig));
          void syncConfigToServer(nextConfig, { silent: true });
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

  const effectiveSocialOctuviaApiKey = String(
    config.metaSocialChannels.octuviaApiKeyOverride ||
      currentCreds.octuviaApiKey ||
      config.centralizedCredentials.octuviaApiKey ||
      ''
  ).trim();

  const handleDiscoverOctuviaSocialAccounts = async () => {
    setIsDiscoveringSocialAccounts(true);
    const res = await listOctuviaSocialAccounts({
      octuviaApiKey: effectiveSocialOctuviaApiKey,
      serverBaseUrl: config.realtimeServerUrl,
    });
    setIsDiscoveringSocialAccounts(false);

    if (!res.ok) {
      openNoticeModal({
        title: 'No se pudieron detectar cuentas en Octuvia',
        message:
          res.error ||
          'Verifica que tu API Key de Octuvia esté configurada y tenga permisos para leer cuentas de Facebook e Instagram.',
        tone: 'danger',
        confirmLabel: 'Entendido',
        hideCancel: true,
      });
      return;
    }

    const fbList = res.facebookAccounts || [];
    const igList = res.instagramAccounts || [];
    setOctuviaFacebookAccounts(fbList);
    setOctuviaInstagramAccounts(igList);

    if (fbList.length === 0 && igList.length === 0) {
      dispatchToast(
        'Sin páginas FB/IG detectadas en Octuvia',
        'No aparecieron cuentas de Facebook ni Instagram en este workspace de Octuvia. Verifica la pestaña Cuentas en Octuvia.',
        'warning'
      );
      return;
    }

    const pickedFb =
      fbList.find((a) => a.id === config.metaSocialChannels.facebookOctuviaAccountId) ||
      fbList.find((a) => a.status === 'active') ||
      fbList[0] ||
      null;
    const pickedIg =
      igList.find((a) => a.id === config.metaSocialChannels.instagramOctuviaAccountId) ||
      igList.find((a) => a.status === 'active') ||
      igList[0] ||
      null;

    let updatedCfg = config;
    updateConfig((prev) => {
      updatedCfg = {
        ...prev,
        metaSocialChannels: {
          ...prev.metaSocialChannels,
          ...(pickedFb
            ? {
                facebookEnabled: true,
                facebookProvider: 'octuvia',
                facebookOctuviaAccountId: pickedFb.id,
                facebookPageName: pickedFb.name || prev.metaSocialChannels.facebookPageName,
                ...(pickedFb.pageId ? { facebookPageId: pickedFb.pageId } : {}),
              }
            : {}),
          ...(pickedIg
            ? {
                instagramEnabled: true,
                instagramProvider: 'octuvia',
                instagramOctuviaAccountId: pickedIg.id,
                instagramUsername: pickedIg.username || pickedIg.name || prev.metaSocialChannels.instagramUsername,
                ...(pickedIg.pageId ? { instagramAccountId: pickedIg.pageId } : {}),
              }
            : {}),
        },
      };
      return updatedCfg;
    });

    const summaryParts: string[] = [];
    if (pickedFb) summaryParts.push(`Facebook: ${pickedFb.name}`);
    if (pickedIg) summaryParts.push(`Instagram: ${pickedIg.username ? `@${pickedIg.username}` : pickedIg.name}`);
    dispatchToast(
      'Canales vinculados desde Octuvia',
      `${summaryParts.join(' · ')}. Ya puedes recibir y responder chats en las pestañas FB e IG de la Bandeja.`,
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
  };

  const handleSyncSocialChats = async (channel: 'facebook' | 'instagram') => {
    const isIg = channel === 'instagram';
    const accountId = String(
      isIg
        ? config.metaSocialChannels.instagramOctuviaAccountId
        : config.metaSocialChannels.facebookOctuviaAccountId || ''
    ).trim();
    if (!effectiveSocialOctuviaApiKey || !accountId) {
      dispatchToast(
        'Faltan credenciales de Octuvia',
        `Primero detecta o ingresa el Account ID de ${isIg ? 'Instagram' : 'Facebook'} en Octuvia.`,
        'warning'
      );
      return;
    }
    setIsSyncingSocialChats(channel);
    const res = await syncOctuviaConversations({
      octuviaApiKey: effectiveSocialOctuviaApiKey,
      accountId,
      limit: 25,
      serverBaseUrl: config.realtimeServerUrl,
    });
    setIsSyncingSocialChats(null);
    if (res.ok) {
      dispatchToast(
        `Chats de ${isIg ? 'Instagram' : 'Facebook'} sincronizados`,
        `Se importaron ${res.imported || 0} conversación(es) hacia la pestaña ${isIg ? 'IG' : 'FB'} de la Bandeja.`,
        'success'
      );
    } else {
      dispatchToast(
        'No se pudieron importar chats',
        res.error || 'Octuvia no devolvió conversaciones recientes para esta cuenta.',
        'error'
      );
    }
  };

  const handleTestSocialChannel = async (channel: 'facebook' | 'instagram') => {
    const isIg = channel === 'instagram';
    const provider = isIg
      ? config.metaSocialChannels.instagramProvider || 'octuvia'
      : config.metaSocialChannels.facebookProvider || 'octuvia';
    if (isIg) setIsTestingInstagram(true);
    else setIsTestingFacebook(true);

    const res = await testMetaSocialConnection({
      channel,
      provider,
      octuviaApiKey: effectiveSocialOctuviaApiKey,
      octuviaAccountId: isIg
        ? config.metaSocialChannels.instagramOctuviaAccountId
        : config.metaSocialChannels.facebookOctuviaAccountId,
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
              ? {
                  instagramUsername: res.username || res.name || prev.metaSocialChannels.instagramUsername,
                  ...(provider === 'octuvia' && res.id ? { instagramOctuviaAccountId: res.id } : {}),
                }
              : {
                  facebookPageName: res.name || prev.metaSocialChannels.facebookPageName,
                  ...(provider === 'octuvia' && res.id ? { facebookOctuviaAccountId: res.id } : {}),
                }),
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
      let resolvedPhone = currentCreds.displayPhoneNumber;
      // Sincronizar lista de cuentas para obtener el teléfono y estado real
      const probe = await testMetaConnection(
        { ...currentCreds, octuviaAccountId: linkedAccountId },
        config.realtimeServerUrl
      );
      if (probe.ok && Array.isArray(probe.accounts)) {
        setOctuviaAccounts(probe.accounts);
        const matched = probe.accounts.find((acc) => acc.id === linkedAccountId);
        if (matched?.phoneNumber) {
          resolvedPhone = matched.phoneNumber;
        }
      }
      const nextConfig = buildPatchedCredsConfig(config, {
        enabled: true,
        octuviaAccountId: linkedAccountId,
        ...(resolvedPhone ? { displayPhoneNumber: resolvedPhone } : {}),
      });
      setConfig(saveWhatsAppConfig(nextConfig));
      const syncRes = await syncConfigToServer(nextConfig, { silent: true });
      dispatchToast(
        '¡WhatsApp conectado vía Octuvia!',
        syncRes.ok
          ? `Número vinculado y sincronizado con el flujo (${resolvedPhone || linkedAccountId}).`
          : `Cuenta confirmada (${linkedAccountId}). Guarda y sincroniza con el servidor para activar el flujo.`,
        syncRes.ok ? 'success' : 'warning'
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
    if (!newTplName.trim() || (newTplCategory !== 'AUTHENTICATION' && !newTplBody.trim())) {
      openNoticeModal({
        title: 'Completa la plantilla',
        message:
          newTplCategory === 'AUTHENTICATION'
            ? 'Ingresa un nombre en snake_case (ej. codigo_otp_auth). Meta genera el texto oficial de Autenticación automáticamente.'
            : 'El nombre (snake_case) y el texto del cuerpo son obligatorios.',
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
    try {
      await syncConfigToServer(config);
    } finally {
      setIsSyncingServer(false);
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

        {/* Modo "Cero Charla / Solo Botón /carta" (Enrutador de intención costo $0) */}
        <div
          className={`p-4 rounded-xl border-2 transition-all space-y-3 ${
            config.orderMode === 'carta_only'
              ? 'border-amber-500 bg-amber-500/5 dark:bg-amber-500/10'
              : 'border-zinc-200 dark:border-zinc-800 bg-zinc-50/50 dark:bg-zinc-900/40'
          }`}
        >
          <div className="flex items-start justify-between gap-4">
            <div className="space-y-1">
              <div className="flex items-center gap-2 flex-wrap">
                <span className="font-bold text-sm text-zinc-900 dark:text-white">
                  Modo &quot;Cero Charla / Solo Botón /carta&quot; para Pedidos
                </span>
                <span className="text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-full bg-amber-500/15 text-amber-700 dark:text-amber-300">
                  Costo $0 IA · &lt; 200 ms
                </span>
              </div>
              <p className="text-xs text-zinc-600 dark:text-zinc-400">
                Desactiva la toma de pedidos en lenguaje natural. Ante cualquier intención de compra (&quot;quiero pedir&quot;, &quot;una pepperoni&quot;, &quot;precio&quot;, &quot;delivery&quot;), intercepta el mensaje sin gastar tokens de Gemini y responde al instante con un botón nativo <code className="font-mono text-[11px]">cta_url</code> directo a <code className="font-mono text-[11px]">/carta</code> con teléfono, chat y sede prellenados.
              </p>
            </div>
            <label className="relative inline-flex items-center cursor-pointer shrink-0 mt-0.5">
              <input
                type="checkbox"
                checked={config.orderMode === 'carta_only'}
                onChange={(e) =>
                  updateConfig((prev) => ({
                    ...prev,
                    orderMode: e.target.checked ? 'carta_only' : 'conversational',
                  }))
                }
                className="sr-only peer"
              />
              <div className="w-11 h-6 bg-zinc-300 dark:bg-zinc-700 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-amber-500" />
            </label>
          </div>

          {config.orderMode === 'carta_only' && (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3 pt-2 border-t border-amber-500/20">
              <div className="md:col-span-2">
                <label className="block text-xs font-semibold text-zinc-700 dark:text-zinc-300 mb-1">
                  Texto breve fijo enviado junto al botón /carta
                </label>
                <input
                  type="text"
                  value={
                    config.cartaOnlyMessage ??
                    '¡Hola! Arma tu pedido rápido con fotos, precios y delivery en nuestra carta interactiva 👇'
                  }
                  onChange={(e) =>
                    updateConfig((prev) => ({ ...prev, cartaOnlyMessage: e.target.value }))
                  }
                  className="w-full px-3 py-2 rounded-lg border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-zinc-700 dark:text-zinc-300 mb-1">
                  Texto del botón CTA (máx. 20 caracteres)
                </label>
                <input
                  type="text"
                  maxLength={20}
                  value={config.cartaOnlyButtonLabel ?? '🍕 Ver Carta y Pedir'}
                  onChange={(e) =>
                    updateConfig((prev) => ({
                      ...prev,
                      cartaOnlyButtonLabel: e.target.value.slice(0, 20),
                    }))
                  }
                  className="w-full px-3 py-2 rounded-lg border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-sm"
                />
              </div>
              <div className="flex items-center">
                <label className="flex items-start gap-2.5 cursor-pointer text-xs text-zinc-700 dark:text-zinc-300 pt-3 md:pt-5">
                  <input
                    type="checkbox"
                    checked={config.cartaOnlyRejectAudioOrLongText !== false}
                    onChange={(e) =>
                      updateConfig((prev) => ({
                        ...prev,
                        cartaOnlyRejectAudioOrLongText: e.target.checked,
                      }))
                    }
                    className="accent-amber-500 mt-0.5"
                  />
                  <span>
                    <strong>Rechazo amable de audios o textos largos:</strong> responde &quot;Para evitar errores en tu pedido, ármalo rápido aquí 👇&quot; + botón <code className="font-mono text-[11px]">/carta</code>.
                  </span>
                </label>
              </div>
            </div>
          )}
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
          <div className="space-y-2">
            <div>
              <label className="block text-xs font-semibold text-zinc-600 dark:text-zinc-400 mb-1">
                Pausa inteligente del bot al responder un asesor (minutos, 0 = manual)
              </label>
              <input
                type="number"
                min={0}
                max={1440}
                value={config.humanHandoffMinutes}
                onChange={(e) =>
                  updateConfig((prev) => ({
                    ...prev,
                    humanHandoffMinutes: Math.max(0, Math.min(1440, Number(e.target.value) || 0)),
                  }))
                }
                className="w-full px-3 py-2 rounded-lg border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-sm"
              />
              <p className="text-[11px] text-zinc-500 mt-1">
                Cada respuesta manual del asesor reinicia la pausa y el bot se reactiva automáticamente al pasar los minutos de inactividad.
              </p>
            </div>
            <label className="flex items-center gap-2 cursor-pointer text-xs text-zinc-700 dark:text-zinc-300">
              <input
                type="checkbox"
                checked={config.humanAutoReactivateOnClose !== false}
                onChange={(e) =>
                  updateConfig((prev) => ({
                    ...prev,
                    humanAutoReactivateOnClose: e.target.checked,
                  }))
                }
                className="accent-emerald-600"
              />
              <span>Reactivar bot automáticamente al archivar o cerrar el chat</span>
            </label>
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

        {/* Credenciales limpias de Octuvia API */}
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
                  onChange={(e) => updateCurrentCreds({ octuviaApiKey: e.target.value.trim(), provider: 'octuvia' })}
                  placeholder="octuvia_live_..."
                  className="w-full px-3 py-2 rounded-lg border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-sm font-mono"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-zinc-600 dark:text-zinc-400 mb-1">
                  Número WhatsApp conectado (Account ID)
                </label>
                {octuviaAccounts.length > 0 ? (
                  <select
                    value={currentCreds.octuviaAccountId || ''}
                    onChange={(e) => {
                      const nextId = e.target.value;
                      const acc = octuviaAccounts.find((a) => a.id === nextId);
                      const nextConfig = buildPatchedCredsConfig(config, {
                        octuviaAccountId: nextId,
                        displayPhoneNumber: acc?.phoneNumber || currentCreds.displayPhoneNumber,
                      });
                      setConfig(saveWhatsAppConfig(nextConfig));
                      if (nextId) {
                        void syncConfigToServer(nextConfig, {
                          successTitle: 'Número activo actualizado',
                          successMessage: `Flujo sincronizado con ${acc?.phoneNumber || acc?.name || nextId}.`,
                        });
                      }
                    }}
                    className="w-full px-3 py-2 rounded-lg border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-sm font-mono"
                  >
                    <option value="">Selecciona un número conectado...</option>
                    {currentCreds.octuviaAccountId &&
                      !octuviaAccounts.some((acc) => acc.id === currentCreds.octuviaAccountId) && (
                        <option value={currentCreds.octuviaAccountId}>
                          {currentCreds.displayPhoneNumber || currentCreds.octuviaAccountId} (sincronizado)
                        </option>
                      )}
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
                  Conectar o Reautorizar número (Connect Link)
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
          ) : null}
        </div>

        {/* Barra de acciones limpias */}
        <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleTestMeta}
              disabled={isTestingMeta}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-semibold text-white whitespace-nowrap shrink-0"
              style={{ backgroundColor: '#6D28D9' }}
            >
              <CheckCircle2 className="w-4 h-4" />
              {isTestingMeta ? 'Probando...' : 'Probar y Cargar Números'}
            </button>

            <button
              type="button"
              onClick={handleSyncServer}
              disabled={isSyncingServer}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-semibold border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-zinc-800 dark:text-zinc-100 whitespace-nowrap shrink-0"
            >
              <RefreshCw className={`w-4 h-4 ${isSyncingServer ? 'animate-spin' : ''}`} />
              Guardar y Sincronizar
            </button>
          </div>

          <button
            type="button"
            onClick={() => setShowAdvancedOctuvia((v) => !v)}
            className="text-xs font-semibold text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-100 underline whitespace-nowrap shrink-0"
          >
            {showAdvancedOctuvia ? 'Ocultar opciones avanzadas' : 'Webhook y opciones avanzadas'}
          </button>
        </div>

        {/* Opciones Avanzadas colapsables (Webhook Secret, URLs, Registro, Recuperar Eventos) */}
        {showAdvancedOctuvia && (
          <div className="rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50/70 dark:bg-zinc-900/50 p-4 space-y-4">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-semibold text-zinc-600 dark:text-zinc-400 mb-1">
                  Webhook Signing Secret (whsec_…)
                </label>
                <input
                  type="password"
                  value={currentCreds.octuviaWebhookSecret || ''}
                  onChange={(e) => updateCurrentCreds({ octuviaWebhookSecret: e.target.value.trim() })}
                  placeholder="Se completa al registrar webhook"
                  className="w-full px-3 py-2 rounded-lg border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-xs font-mono"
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
                  className="w-full px-3 py-2 rounded-lg border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-xs font-mono"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-zinc-600 dark:text-zinc-400 mb-1">
                  URL del Webhook HTTPS (/api/whatsapp/octuvia-webhook)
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
                  URL Servidor Node.js (Realtime)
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

            <div className="flex flex-wrap items-center gap-2 pt-1">
              <button
                type="button"
                onClick={handleRegisterOctuviaWebhook}
                disabled={isRegisteringWebhook}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold text-white whitespace-nowrap shrink-0"
                style={{ backgroundColor: customization.primaryColor }}
              >
                <ExternalLink className="w-3.5 h-3.5" />
                {isRegisteringWebhook ? 'Registrando...' : 'Registrar / Vincular Webhook'}
              </button>

              <button
                type="button"
                onClick={handleReconcileOctuviaEvents}
                disabled={isReconcilingOctuvia}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-zinc-700 dark:text-zinc-200 hover:bg-zinc-50 dark:hover:bg-zinc-800 whitespace-nowrap shrink-0"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${isReconcilingOctuvia ? 'animate-spin' : ''}`} />
                {isReconcilingOctuvia ? 'Recuperando...' : 'Recuperar Eventos Perdidos'}
              </button>

              <button
                type="button"
                onClick={handleResetDefaults}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold text-zinc-500 hover:text-zinc-800 dark:hover:text-zinc-200 whitespace-nowrap shrink-0"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                Restablecer valores
              </button>
            </div>
          </div>
        )}

        {/* Perfil de WhatsApp Business (editable directo vía Octuvia API) */}
        <div className="pt-4 mt-2 border-t border-zinc-200 dark:border-zinc-800 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h4 className="text-sm font-bold text-zinc-900 dark:text-white">
                Perfil de WhatsApp Business (vía Octuvia)
              </h4>
              <p className="text-xs text-zinc-500 dark:text-zinc-400">
                Edita el estado, descripción, dirección, correo y sitio web de tu número sin entrar a Meta Business Suite.
              </p>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleLoadWaProfile}
                disabled={isLoadingWaProfile}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold border border-violet-500/30 bg-violet-500/10 text-violet-700 dark:text-violet-300 hover:bg-violet-500/20 whitespace-nowrap shrink-0"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${isLoadingWaProfile ? 'animate-spin' : ''}`} />
                {isLoadingWaProfile ? 'Cargando...' : 'Cargar Perfil Actual'}
              </button>
              <button
                type="button"
                onClick={() => setShowWaProfileEditor((v) => !v)}
                className="px-3 py-1.5 rounded-lg text-xs font-semibold border border-zinc-200 dark:border-zinc-700 text-zinc-700 dark:text-zinc-200 whitespace-nowrap shrink-0"
              >
                {showWaProfileEditor ? 'Ocultar' : 'Editar Perfil'}
              </button>
            </div>
          </div>

          {showWaProfileEditor && (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3 p-4 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50/70 dark:bg-zinc-900/50">
              <div>
                <label className="block text-[11px] font-semibold text-zinc-600 dark:text-zinc-400 mb-1">
                  Estado / Info corta (máx. 139)
                </label>
                <input
                  type="text"
                  maxLength={139}
                  value={waProfile.about || ''}
                  onChange={(e) => setWaProfile((p) => ({ ...p, about: e.target.value }))}
                  placeholder="Ej. Atención todos los días de 12pm a 11pm"
                  className="w-full px-3 py-2 rounded-lg border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-xs"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-zinc-600 dark:text-zinc-400 mb-1">
                  Correo de contacto
                </label>
                <input
                  type="email"
                  value={waProfile.email || ''}
                  onChange={(e) => setWaProfile((p) => ({ ...p, email: e.target.value }))}
                  placeholder="pedidos@tuempresa.com"
                  className="w-full px-3 py-2 rounded-lg border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-xs"
                />
              </div>
              <div className="md:col-span-2">
                <label className="block text-[11px] font-semibold text-zinc-600 dark:text-zinc-400 mb-1">
                  Descripción comercial (máx. 512)
                </label>
                <textarea
                  rows={2}
                  maxLength={512}
                  value={waProfile.description || ''}
                  onChange={(e) => setWaProfile((p) => ({ ...p, description: e.target.value }))}
                  placeholder="Describe tu negocio, especialidad y cobertura de delivery..."
                  className="w-full px-3 py-2 rounded-lg border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-xs"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-zinc-600 dark:text-zinc-400 mb-1">
                  Dirección del local
                </label>
                <input
                  type="text"
                  value={waProfile.address || ''}
                  onChange={(e) => setWaProfile((p) => ({ ...p, address: e.target.value }))}
                  placeholder="Av. Principal 123, Lima"
                  className="w-full px-3 py-2 rounded-lg border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-xs"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-zinc-600 dark:text-zinc-400 mb-1">
                  Sitio web (HTTPS)
                </label>
                <input
                  type="url"
                  value={waProfile.websites?.[0] || ''}
                  onChange={(e) =>
                    setWaProfile((p) => ({ ...p, websites: e.target.value.trim() ? [e.target.value.trim()] : [] }))
                  }
                  placeholder="https://tu-tienda.com"
                  className="w-full px-3 py-2 rounded-lg border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-xs"
                />
              </div>
              <div className="md:col-span-2 flex justify-end">
                <button
                  type="button"
                  onClick={handleSaveWaProfile}
                  disabled={isSavingWaProfile}
                  className="inline-flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-semibold text-white bg-violet-600 hover:bg-violet-700 disabled:opacity-50 whitespace-nowrap shrink-0"
                >
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  {isSavingWaProfile ? 'Guardando en Octuvia...' : 'Guardar Perfil WhatsApp'}
                </button>
              </div>
            </div>
          )}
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

      {/* Canales Sociales Meta (Facebook Messenger & Instagram DM vía Octuvia o Meta Direct) */}
      <div className="saas-card p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h3 className="font-bold text-base text-zinc-900 dark:text-white">
              Facebook Messenger & Instagram Direct (Octuvia / Meta)
            </h3>
            <p className="text-xs text-zinc-500 dark:text-zinc-400">
              Conecta tu Página de Facebook y cuenta profesional de Instagram (vía Octuvia o Meta Graph API) para recibir y responder en las pestañas FB e IG de la Bandeja.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => void handleDiscoverOctuviaSocialAccounts()}
              disabled={isDiscoveringSocialAccounts}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-indigo-600 text-white text-xs font-semibold hover:bg-indigo-700 disabled:opacity-50 whitespace-nowrap"
            >
              <Link2 className={`w-3.5 h-3.5 ${isDiscoveringSocialAccounts ? 'animate-spin' : ''}`} />
              {isDiscoveringSocialAccounts ? 'Detectando...' : 'Detectar desde Octuvia'}
            </button>
            <button
              type="button"
              onClick={handleSyncServer}
              disabled={isSyncingServer}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-zinc-900 dark:bg-zinc-100 text-white dark:text-zinc-900 text-xs font-semibold hover:opacity-90 disabled:opacity-50 whitespace-nowrap"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${isSyncingServer ? 'animate-spin' : ''}`} />
              Sincronizar con servidor
            </button>
          </div>
        </div>

        {/* Estado de Octuvia para FB/IG */}
        {((config.metaSocialChannels.facebookProvider || 'octuvia') === 'octuvia' ||
          (config.metaSocialChannels.instagramProvider || 'octuvia') === 'octuvia') && (
          <div className="p-3.5 rounded-xl bg-indigo-50/70 dark:bg-indigo-950/25 border border-indigo-200/80 dark:border-indigo-800/60 space-y-2.5">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div className="text-[11px] font-bold text-indigo-900 dark:text-indigo-200">
                Conexión unificada vía Octuvia (mismo Webhook y API Key de WhatsApp)
              </div>
              <span className="inline-flex items-center gap-1 text-[10px] font-semibold px-2 py-0.5 rounded-full bg-white/80 dark:bg-zinc-900 text-indigo-700 dark:text-indigo-300 border border-indigo-200 dark:border-indigo-800 w-fit">
                {effectiveSocialOctuviaApiKey ? (
                  <>
                    <CheckCircle2 className="w-3 h-3 text-emerald-500" />
                    API Key Octuvia lista
                  </>
                ) : (
                  <>
                    <AlertCircle className="w-3 h-3 text-amber-500" />
                    Falta API Key Octuvia
                  </>
                )}
              </span>
            </div>
            <p className="text-[11px] text-indigo-800/80 dark:text-indigo-200/80">
              Si ya vinculaste tu página de Facebook e Instagram en Octuvia, pulsa{' '}
              <strong>Detectar desde Octuvia</strong> para importar automáticamente sus Account IDs (<code className="font-mono">acc_…</code>) y habilitarlos en la Bandeja. El webhook de Octuvia (<code className="font-mono">/api/whatsapp/octuvia-webhook</code>) recibe mensajes de WhatsApp, Facebook e Instagram al mismo tiempo.
            </p>
            <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
              <input
                type="password"
                value={config.metaSocialChannels.octuviaApiKeyOverride || ''}
                onChange={(e) =>
                  updateConfig((prev) => ({
                    ...prev,
                    metaSocialChannels: {
                      ...prev.metaSocialChannels,
                      octuviaApiKeyOverride: e.target.value.trim(),
                    },
                  }))
                }
                placeholder={
                  currentCreds.octuviaApiKey
                    ? 'Opcional: usar otra API Key de Octuvia (vacío = reutiliza la de WhatsApp)'
                    : 'Pega tu API Key de Octuvia (octuvia_live_…)'
                }
                className="flex-1 px-3 py-1.5 rounded-lg border border-indigo-200 dark:border-indigo-800 bg-white dark:bg-zinc-950 text-xs font-mono"
              />
            </div>
          </div>
        )}

        {/* Webhook compartido para Meta Direct (solo si alguno usa Meta Graph API directa) */}
        {((config.metaSocialChannels.facebookProvider || 'octuvia') === 'meta_direct' ||
          (config.metaSocialChannels.instagramProvider || 'octuvia') === 'meta_direct') && (
          <div className="p-3.5 rounded-xl bg-zinc-50 dark:bg-zinc-900/60 border border-zinc-200 dark:border-zinc-800 space-y-2">
            <div className="text-[11px] font-bold text-zinc-700 dark:text-zinc-200">
              Webhook compartido en Meta for Developers (solo modo Meta Direct)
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
        )}

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {/* Facebook Messenger */}
          {(() => {
            const fbProvider = config.metaSocialChannels.facebookProvider || 'octuvia';
            return (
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

                {/* Selector de proveedor FB */}
                <div className="grid grid-cols-2 gap-1.5 p-1 rounded-lg bg-zinc-100 dark:bg-zinc-900">
                  <button
                    type="button"
                    onClick={() =>
                      updateConfig((prev) => ({
                        ...prev,
                        metaSocialChannels: { ...prev.metaSocialChannels, facebookProvider: 'octuvia' },
                      }))
                    }
                    className={`px-2.5 py-1 rounded-md text-[11px] font-semibold transition-colors ${
                      fbProvider === 'octuvia'
                        ? 'bg-white dark:bg-zinc-800 text-[#0084FF] shadow-sm'
                        : 'text-zinc-500 hover:text-zinc-800 dark:hover:text-zinc-200'
                    }`}
                  >
                    Octuvia (Recomendado)
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      updateConfig((prev) => ({
                        ...prev,
                        metaSocialChannels: { ...prev.metaSocialChannels, facebookProvider: 'meta_direct' },
                      }))
                    }
                    className={`px-2.5 py-1 rounded-md text-[11px] font-semibold transition-colors ${
                      fbProvider === 'meta_direct'
                        ? 'bg-white dark:bg-zinc-800 text-zinc-900 dark:text-white shadow-sm'
                        : 'text-zinc-500 hover:text-zinc-800 dark:hover:text-zinc-200'
                    }`}
                  >
                    Meta Graph API directa
                  </button>
                </div>

                {fbProvider === 'octuvia' ? (
                  <div className="space-y-2.5">
                    {octuviaFacebookAccounts.length > 0 && (
                      <select
                        value={config.metaSocialChannels.facebookOctuviaAccountId || ''}
                        onChange={(e) => {
                          const chosen = octuviaFacebookAccounts.find((a) => a.id === e.target.value);
                          updateConfig((prev) => ({
                            ...prev,
                            metaSocialChannels: {
                              ...prev.metaSocialChannels,
                              facebookEnabled: true,
                              facebookOctuviaAccountId: e.target.value,
                              ...(chosen?.name ? { facebookPageName: chosen.name } : {}),
                              ...(chosen?.pageId ? { facebookPageId: chosen.pageId } : {}),
                            },
                          }));
                        }}
                        className="w-full px-3 py-2 rounded-lg border border-blue-200 dark:border-blue-800 bg-blue-50/40 dark:bg-blue-950/20 text-xs font-medium"
                      >
                        <option value="">Selecciona una página detectada…</option>
                        {octuviaFacebookAccounts.map((acc) => (
                          <option key={acc.id} value={acc.id}>
                            {acc.name} ({acc.id}) — {acc.status}
                          </option>
                        ))}
                      </select>
                    )}
                    <input
                      type="text"
                      value={config.metaSocialChannels.facebookOctuviaAccountId || ''}
                      onChange={(e) =>
                        updateConfig((prev) => ({
                          ...prev,
                          metaSocialChannels: {
                            ...prev.metaSocialChannels,
                            facebookOctuviaAccountId: e.target.value.trim(),
                          },
                        }))
                      }
                      placeholder="Octuvia Account ID de Facebook (ej. acc_...)"
                      className="w-full px-3 py-2 rounded-lg border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-xs font-mono"
                    />
                  </div>
                ) : (
                  <>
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
                  </>
                )}

                <div className="flex flex-wrap items-center justify-end gap-2">
                  {fbProvider === 'octuvia' && (
                    <button
                      type="button"
                      onClick={() => void handleSyncSocialChats('facebook')}
                      disabled={isSyncingSocialChats === 'facebook'}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-zinc-200 dark:border-zinc-700 text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-800 text-xs font-semibold disabled:opacity-50 whitespace-nowrap"
                    >
                      <RefreshCw
                        className={`w-3.5 h-3.5 ${isSyncingSocialChats === 'facebook' ? 'animate-spin' : ''}`}
                      />
                      {isSyncingSocialChats === 'facebook' ? 'Importando...' : 'Importar chats FB'}
                    </button>
                  )}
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
            );
          })()}

          {/* Instagram DM */}
          {(() => {
            const igProvider = config.metaSocialChannels.instagramProvider || 'octuvia';
            return (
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

                {/* Selector de proveedor IG */}
                <div className="grid grid-cols-2 gap-1.5 p-1 rounded-lg bg-zinc-100 dark:bg-zinc-900">
                  <button
                    type="button"
                    onClick={() =>
                      updateConfig((prev) => ({
                        ...prev,
                        metaSocialChannels: { ...prev.metaSocialChannels, instagramProvider: 'octuvia' },
                      }))
                    }
                    className={`px-2.5 py-1 rounded-md text-[11px] font-semibold transition-colors ${
                      igProvider === 'octuvia'
                        ? 'bg-white dark:bg-zinc-800 text-[#E1306C] shadow-sm'
                        : 'text-zinc-500 hover:text-zinc-800 dark:hover:text-zinc-200'
                    }`}
                  >
                    Octuvia (Recomendado)
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      updateConfig((prev) => ({
                        ...prev,
                        metaSocialChannels: { ...prev.metaSocialChannels, instagramProvider: 'meta_direct' },
                      }))
                    }
                    className={`px-2.5 py-1 rounded-md text-[11px] font-semibold transition-colors ${
                      igProvider === 'meta_direct'
                        ? 'bg-white dark:bg-zinc-800 text-zinc-900 dark:text-white shadow-sm'
                        : 'text-zinc-500 hover:text-zinc-800 dark:hover:text-zinc-200'
                    }`}
                  >
                    Meta Graph API directa
                  </button>
                </div>

                {igProvider === 'octuvia' ? (
                  <div className="space-y-2.5">
                    {octuviaInstagramAccounts.length > 0 && (
                      <select
                        value={config.metaSocialChannels.instagramOctuviaAccountId || ''}
                        onChange={(e) => {
                          const chosen = octuviaInstagramAccounts.find((a) => a.id === e.target.value);
                          updateConfig((prev) => ({
                            ...prev,
                            metaSocialChannels: {
                              ...prev.metaSocialChannels,
                              instagramEnabled: true,
                              instagramOctuviaAccountId: e.target.value,
                              ...(chosen?.username || chosen?.name
                                ? { instagramUsername: chosen.username || chosen.name }
                                : {}),
                              ...(chosen?.pageId ? { instagramAccountId: chosen.pageId } : {}),
                            },
                          }));
                        }}
                        className="w-full px-3 py-2 rounded-lg border border-pink-200 dark:border-pink-800 bg-pink-50/40 dark:bg-pink-950/20 text-xs font-medium"
                      >
                        <option value="">Selecciona una cuenta detectada…</option>
                        {octuviaInstagramAccounts.map((acc) => (
                          <option key={acc.id} value={acc.id}>
                            {acc.username ? `@${acc.username}` : acc.name} ({acc.id}) — {acc.status}
                          </option>
                        ))}
                      </select>
                    )}
                    <input
                      type="text"
                      value={config.metaSocialChannels.instagramOctuviaAccountId || ''}
                      onChange={(e) =>
                        updateConfig((prev) => ({
                          ...prev,
                          metaSocialChannels: {
                            ...prev.metaSocialChannels,
                            instagramOctuviaAccountId: e.target.value.trim(),
                          },
                        }))
                      }
                      placeholder="Octuvia Account ID de Instagram (ej. acc_...)"
                      className="w-full px-3 py-2 rounded-lg border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-xs font-mono"
                    />
                  </div>
                ) : (
                  <>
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
                  </>
                )}

                <div className="flex flex-wrap items-center justify-end gap-2">
                  {igProvider === 'octuvia' && (
                    <button
                      type="button"
                      onClick={() => void handleSyncSocialChats('instagram')}
                      disabled={isSyncingSocialChats === 'instagram'}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-zinc-200 dark:border-zinc-700 text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-800 text-xs font-semibold disabled:opacity-50 whitespace-nowrap"
                    >
                      <RefreshCw
                        className={`w-3.5 h-3.5 ${isSyncingSocialChats === 'instagram' ? 'animate-spin' : ''}`}
                      />
                      {isSyncingSocialChats === 'instagram' ? 'Importando...' : 'Importar chats IG'}
                    </button>
                  )}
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
            );
          })()}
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
            onClick={() => void refreshMergedLogs()}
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
                    <td className="py-2 pr-3 font-mono whitespace-nowrap">
                      {/^[A-Z]{2}\./i.test(String(log.toPhone || '')) ? log.toPhone : `+${log.toPhone}`}
                    </td>
                    <td className="py-2 pr-3 max-w-sm text-zinc-600 dark:text-zinc-300">
                      <div className="truncate" title={log.summary}>{log.summary}</div>
                      {log.errorMessage && (
                        <div className="text-[10px] text-rose-600 dark:text-rose-400 truncate" title={log.errorMessage}>
                          {log.errorMessage}
                        </div>
                      )}
                    </td>
                    <td className="py-2 whitespace-nowrap">
                      <span
                        className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold ${
                          log.status === 'sent'
                            ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                            : log.status === 'received'
                              ? 'bg-indigo-500/15 text-indigo-700 dark:text-indigo-300'
                              : log.status === 'simulated'
                                ? 'bg-sky-500/15 text-sky-700 dark:text-sky-300'
                                : 'bg-rose-500/15 text-rose-700 dark:text-rose-300'
                        }`}
                      >
                        {log.status === 'failed' && <AlertCircle className="w-3 h-3" />}
                        {log.status === 'sent'
                          ? 'Enviado'
                          : log.status === 'received'
                            ? 'Recibido'
                            : log.status === 'simulated'
                              ? 'Simulado'
                              : 'Error'}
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
