import React, { useState, useEffect, Suspense } from 'react';
import { lazyWithRetry } from './utils/lazyWithRetry';
import { RBACProvider, useRBAC } from './context/RBACContext';
import { SettingsProvider, useSettings } from './context/SettingsContext';
import { OrderCatalogProvider } from './context/OrderCatalogContext';
import { StoreCustomerProvider } from './context/StoreCustomerContext';
import { BenefitsProvider } from './context/BenefitsContext';
import { InventoryProvider } from './context/InventoryContext';
import { MediaGalleryProvider } from './context/MediaGalleryContext';
import { BrandBootSplash } from './components/common/AppSurfaceSkeleton';
import { ErrorBoundary } from './components/common/ErrorBoundary';
import { clearLocalCacheKey } from './utils/diskPersistence';
import { isInboxAppMode, isNativeCapacitor } from './utils/serverUrl';
import {
  startNativeInboxRealtime,
  stopNativeInboxRealtime,
  type NativeRealtimeRoleScope,
} from './utils/inboxNativeBridge';
import {
  checkAdminRouteWithServer,
  matchesConfiguredAdminLocation,
} from './utils/adminRoute';

const loadMainLayout = () =>
  import('./components/MainLayout').then(m => ({ default: m.MainLayout }));
const loadLoginScreen = () =>
  import('./components/auth/LoginScreen').then(m => ({ default: m.LoginScreen }));
const loadStorefrontView = () =>
  import('./components/store/StorefrontView').then(m => ({ default: m.StorefrontView }));
const loadCustomPagePublicView = () =>
  import('./components/store/CustomPagePublicView').then(m => ({ default: m.CustomPagePublicView }));
const loadOrderPaymentPage = () =>
  import('./components/store/OrderPaymentPage').then(m => ({ default: m.OrderPaymentPage }));
const loadKioskSelfServiceView = () =>
  import('./components/kiosk/KioskSelfServiceView').then(m => ({ default: m.KioskSelfServiceView }));
const loadJobsLandingView = () =>
  import('./components/hr/JobsLandingView').then(m => ({ default: m.JobsLandingView }));
const loadReservationsLandingView = () =>
  import('./components/reservations/ReservationsLandingView').then(m => ({
    default: m.ReservationsLandingView,
  }));
const loadInstallerWizardView = () =>
  import('./components/install/InstallerWizardView').then(m => ({
    default: m.InstallerWizardView,
  }));
const loadHRProvider = () =>
  import('./context/HRContext').then(m => ({ default: m.HRProvider }));
const loadStoreBuilderProvider = () =>
  import('./context/StoreBuilderContext').then(m => ({ default: m.StoreBuilderProvider }));
const loadInboxAppView = () =>
  import('./components/inbox/InboxAppView').then(m => ({ default: m.InboxAppView }));
const loadWhatsAppWebviewMenu = () =>
  import('./components/store/WhatsAppWebviewMenu').then(m => ({ default: m.WhatsAppWebviewMenu }));
const loadPublicInvoiceView = () =>
  import('./components/billing/PublicInvoiceView').then(m => ({ default: m.PublicInvoiceView }));
const loadPublicOrderView = () =>
  import('./components/store/PublicOrderView').then(m => ({ default: m.PublicOrderView }));

const MainLayout = lazyWithRetry(loadMainLayout);
const LoginScreen = lazyWithRetry(loadLoginScreen);
const StorefrontView = lazyWithRetry(loadStorefrontView);
const CustomPagePublicView = lazyWithRetry(loadCustomPagePublicView);
const OrderPaymentPage = lazyWithRetry(loadOrderPaymentPage);
const KioskSelfServiceView = lazyWithRetry(loadKioskSelfServiceView);
const JobsLandingView = lazyWithRetry(loadJobsLandingView);
const ReservationsLandingView = lazyWithRetry(loadReservationsLandingView);
const InstallerWizardView = lazyWithRetry(loadInstallerWizardView);
const LazyHRProvider = lazyWithRetry(loadHRProvider);
const LazyStoreBuilderProvider = lazyWithRetry(loadStoreBuilderProvider);
const InboxAppView = lazyWithRetry(loadInboxAppView);
const WhatsAppWebviewMenu = lazyWithRetry(loadWhatsAppWebviewMenu);
const PublicInvoiceView = lazyWithRetry(loadPublicInvoiceView);
const PublicOrderView = lazyWithRetry(loadPublicOrderView);

/**
 * Dispara en paralelo la descarga del chunk JS correspondiente a la ruta inicial
 * para eliminar la cascada secuencial (main.js -> hidratación API -> chunk de ruta).
 */
export function preloadInitialRouteChunk(): void {
  if (typeof window === 'undefined') return;
  const path = window.location.pathname || '/';
  const hash = window.location.hash || '';

  if (isInboxAppMode()) {
    void loadHRProvider();
    void loadInboxAppView();
    return;
  }

  if (path.startsWith('/install') || hash.startsWith('#install')) {
    void loadInstallerWizardView();
    return;
  }

  if (path.startsWith('/kiosco') || hash.startsWith('#kiosco')) {
    void loadKioskSelfServiceView();
    return;
  }

  if (path.startsWith('/pagar/') || (typeof window !== 'undefined' && new URLSearchParams(window.location.search).get('payOrder'))) {
    void loadOrderPaymentPage();
    return;
  }

  if (path.startsWith('/carta') || path.startsWith('/wa-menu')) {
    void loadWhatsAppWebviewMenu();
    return;
  }

  if (path.startsWith('/p/')) {
    void loadStoreBuilderProvider();
    void loadCustomPagePublicView();
    return;
  }

  if (path.startsWith('/reservas') || hash.startsWith('#reservas')) {
    void loadReservationsLandingView();
    return;
  }

  if (path.startsWith('/inbox-app') || hash.startsWith('#inbox-app')) {
    void loadHRProvider();
    void loadInboxAppView();
    return;
  }

  if (path.startsWith('/trabaja')) {
    void loadHRProvider();
    void loadJobsLandingView();
    return;
  }

  if (matchesConfiguredAdminLocation(path, hash)) {
    void loadHRProvider();
    const isAuth = localStorage.getItem('gastro_erp_auth_v1') === 'authenticated';
    if (isAuth) {
      void loadMainLayout();
    } else {
      void loadLoginScreen();
    }
    return;
  }

  void loadStoreBuilderProvider();
  void loadStorefrontView();
}

interface AppGateProps {
  onNavigateToStore: () => void;
  onNavigateToKiosk: () => void;
}

const AppGate: React.FC<AppGateProps> = ({ onNavigateToStore, onNavigateToKiosk }) => {
  const { isAuthenticated } = useSettings();
  const { currentUser, resolvedDefaultModule, hasPermission } = useRBAC();

  // Antes de iniciar sesión, NO montar los 6 providers pesados (Catálogo, Inventario, Galería, CRM, Beneficios, Tienda).
  // Esto reduce drásticamente el tiempo de carga inicial en PCs Celeron.
  if (!isAuthenticated) {
    return (
      <LazyHRProvider>
        <LoginScreen onNavigateToStore={onNavigateToStore} />
      </LazyHRProvider>
    );
  }

  // Solo cargar StoreBuilderProvider (3,700 líneas de temas web) si el usuario puede editar Diseño Tienda o Páginas.
  // Usuarios de Cocina (KDS), Caja (POS) o Delivery jamás descargan ni montan el constructor de tienda.
  const needsStoreBuilder =
    currentUser.roleId === 'role-admin' ||
    hasPermission('settings:manage') ||
    hasPermission('store:manage') ||
    hasPermission('settings:appearance');

  // Solo montar StoreCustomerProvider y BenefitsProvider si el rol usa POS, Pedidos, CRM, Beneficios, Marketing, Inbox o Tienda.
  // Terminales dedicadas de Cocina (KDS), Motorizados (Delivery) o Almacén (Inventario) ahorran RAM y parsing JSON al entrar.
  const needsCustomerAndBenefits =
    needsStoreBuilder ||
    resolvedDefaultModule === 'pos' ||
    currentUser.roleId === 'role-cashier' ||
    hasPermission('pos:view') ||
    hasPermission('tables:view') ||
    hasPermission('pos:access') ||
    hasPermission('orders:view') ||
    hasPermission('crm:view') ||
    hasPermission('benefits:view') ||
    hasPermission('marketing:view') ||
    hasPermission('inbox:view');

  const mainShell = (
    <MainLayout
      onNavigateToStore={onNavigateToStore}
      onNavigateToKiosk={onNavigateToKiosk}
    />
  );

  const shellWithStoreBuilder = needsStoreBuilder ? (
    <LazyStoreBuilderProvider>{mainShell}</LazyStoreBuilderProvider>
  ) : (
    mainShell
  );

  const shellWithHR = <LazyHRProvider>{shellWithStoreBuilder}</LazyHRProvider>;

  const shellWithCommercial = needsCustomerAndBenefits ? (
    <StoreCustomerProvider>
      <BenefitsProvider>{shellWithHR}</BenefitsProvider>
    </StoreCustomerProvider>
  ) : (
    shellWithHR
  );

  return (
    <OrderCatalogProvider>
      <InventoryProvider>
        <MediaGalleryProvider>{shellWithCommercial}</MediaGalleryProvider>
      </InventoryProvider>
    </OrderCatalogProvider>
  );
};

/**
 * Puerta de entrada unificada para la APK nativa / ruta /inbox-app:
 * - Si no hay sesión, muestra InboxAppView (que incluye conexión de servidor y login).
 * - Si el usuario autenticado tiene defaultModule === 'inbox', abre InboxAppView.
 * - Para cualquier otro rol (Motorizado -> delivery, Caja -> pos, Cocina -> kds, Admin -> dashboard),
 *   abre MainLayout directamente en su apartado asignado.
 */
const NativeAppGate: React.FC<AppGateProps> = ({ onNavigateToStore, onNavigateToKiosk }) => {
  const { isAuthenticated, customization, companyInfo, activeTenant } = useSettings();
  const { currentUser, resolvedDefaultModule, hasPermission } = useRBAC();
  const openInboxOnly = !isAuthenticated || resolvedDefaultModule === 'inbox';

  // Iniciar el servicio nativo de notificaciones en tiempo real para TODOS los roles de la APK
  // (Superadmin, Motorizado, POS, Cocina KDS, Bandeja) con el favicon del dominio registrado.
  useEffect(() => {
    if (!isNativeCapacitor()) return;
    if (!isAuthenticated || !currentUser?.id) {
      void stopNativeInboxRealtime();
      return;
    }

    let roleScope: NativeRealtimeRoleScope = 'all';
    const roleIdLower = String(currentUser.roleId || '').toLowerCase();
    const roleNameLower = String(currentUser.roleName || '').toLowerCase();
    if (
      roleIdLower === 'role-admin' ||
      roleNameLower.includes('super') ||
      roleNameLower.includes('admin') ||
      hasPermission('settings:roles')
    ) {
      roleScope = 'superadmin';
    } else if (resolvedDefaultModule === 'delivery') {
      roleScope = 'delivery';
    } else if (resolvedDefaultModule === 'kds') {
      roleScope = 'kds';
    } else if (resolvedDefaultModule === 'pos') {
      roleScope = 'pos';
    } else if (resolvedDefaultModule === 'inbox') {
      roleScope = 'inbox';
    }

    const brandFavicon =
      customization.favicon ||
      customization.logoDark ||
      customization.logoLight ||
      '';

    void startNativeInboxRealtime({
      roleScope,
      userId: currentUser.id,
      branchId: activeTenant?.id || 'all',
      brandName: companyInfo?.commercialName || companyInfo?.legalName || 'Khalessi ERP',
      faviconUrl: brandFavicon,
    });
  }, [
    isAuthenticated,
    currentUser?.id,
    currentUser?.roleId,
    currentUser?.roleName,
    resolvedDefaultModule,
    activeTenant?.id,
    companyInfo?.commercialName,
    companyInfo?.legalName,
    customization.favicon,
    customization.logoDark,
    customization.logoLight,
    hasPermission,
  ]);

  return (
    <LazyHRProvider>
      {openInboxOnly ? (
        <InboxAppView />
      ) : (
        <MainLayout
          onNavigateToStore={onNavigateToStore}
          onNavigateToKiosk={onNavigateToKiosk}
        />
      )}
    </LazyHRProvider>
  );
};

export function App() {
  const [currentPath, setCurrentPath] = useState<string>(() => {
    if (typeof window !== 'undefined') {
      return window.location.pathname;
    }
    return '/';
  });

  useEffect(() => {
    const handlePopState = () => {
      setCurrentPath(window.location.pathname);
    };

    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, []);

  const navigate = (path: string) => {
    if (typeof window !== 'undefined') {
      window.history.pushState({}, '', path);
      setCurrentPath(path);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  };

  const isInboxRoute =
    isInboxAppMode() ||
    currentPath.startsWith('/inbox-app') ||
    (typeof window !== 'undefined' && window.location.hash.startsWith('#inbox-app'));

  const isInstallRoute =
    currentPath.startsWith('/install') ||
    (typeof window !== 'undefined' && window.location.hash.startsWith('#install'));

  const localAdminMatch = matchesConfiguredAdminLocation(
    currentPath,
    typeof window !== 'undefined' ? window.location.hash : '',
    typeof window !== 'undefined' ? window.location.hostname : ''
  );

  const [serverAdminRouteOverride, setServerAdminRouteOverride] = useState<boolean | null>(null);

  useEffect(() => {
    if (typeof window === 'undefined' || isInstallRoute || isInboxRoute) return;
    let cancelled = false;
    void checkAdminRouteWithServer(currentPath, window.location.hostname).then((res) => {
      if (cancelled || !res.checked) return;
      setServerAdminRouteOverride(res.isAdminRoute);
    });
    return () => {
      cancelled = true;
    };
  }, [currentPath, isInstallRoute, isInboxRoute]);

  const isAdminRoute =
    serverAdminRouteOverride !== null ? serverAdminRouteOverride : localAdminMatch;

  // Bloquear indexación de buscadores cuando se accede al panel ERP (sea /admin o ruta personalizada)
  useEffect(() => {
    if (typeof document === 'undefined' || !isAdminRoute) return;
    let meta = document.querySelector<HTMLMetaElement>('meta[name="robots"]');
    const prevContent = meta?.getAttribute('content') || null;
    if (!meta) {
      meta = document.createElement('meta');
      meta.name = 'robots';
      document.head.appendChild(meta);
    }
    meta.setAttribute('content', 'noindex, nofollow');
    return () => {
      if (!meta) return;
      if (prevContent !== null) {
        meta.setAttribute('content', prevContent);
      } else {
        meta.remove();
      }
    };
  }, [isAdminRoute]);

  const isKioskRoute =
    currentPath.startsWith('/kiosco') ||
    (typeof window !== 'undefined' && window.location.hash.startsWith('#kiosco'));

  useEffect(() => {
    if (isInstallRoute || typeof window === 'undefined') return;
    // En producción ya instalada, evitar golpear /api/install.php en cada visita de clientes en /carta o tienda
    try {
      const p = window.location.pathname || '/';
      if (
        p.startsWith('/carta') ||
        p.startsWith('/wa-menu') ||
        p.startsWith('/comprobante') ||
        p.startsWith('/pedido') ||
        sessionStorage.getItem('kh_install_status_ok') === '1' ||
        Boolean(localStorage.getItem('gastro_erp_settings_v3'))
      ) {
        return;
      }
    } catch {
      // ignore storage restrictions
    }
    let cancelled = false;
    fetch('/api/install.php?action=status', { cache: 'no-store' })
      .then(async (res) => {
        if (!res.ok) return null;
        const ct = res.headers.get('content-type') || '';
        if (!ct.includes('application/json')) return null;
        return res.json();
      })
      .then((data) => {
        if (!cancelled && data?.success) {
          if (data.hasConfig === false && data.locked === false) {
            window.history.replaceState({}, '', '/install');
            setCurrentPath('/install');
          } else {
            try {
              sessionStorage.setItem('kh_install_status_ok', '1');
            } catch {
              // ignore
            }
          }
        }
      })
      .catch(() => {
        // Silencioso en desarrollo local sin PHP
      });
    return () => {
      cancelled = true;
    };
  }, [isInstallRoute]);

  const publicInvoiceMatch = currentPath.match(/^\/comprobante\/([^/]+)\/?$/);
  const publicInvoiceRef = publicInvoiceMatch ? decodeURIComponent(publicInvoiceMatch[1]) : null;

  const publicOrderMatch = currentPath.match(/^\/pedido\/([^/]+)\/?$/);
  const publicOrderRef = publicOrderMatch ? decodeURIComponent(publicOrderMatch[1]) : null;

  const payOrderMatch = currentPath.match(/^\/pagar\/([^/]+)\/?$/);
  const payOrderId =
    (payOrderMatch ? decodeURIComponent(payOrderMatch[1]) : null) ||
    (typeof window !== 'undefined' ? new URLSearchParams(window.location.search).get('payOrder') : null);

  const isWebviewMenuRoute =
    currentPath === '/carta' ||
    currentPath.startsWith('/carta/') ||
    currentPath === '/wa-menu' ||
    currentPath.startsWith('/wa-menu/');
  const webviewMenuSearch =
    typeof window !== 'undefined' ? new URLSearchParams(window.location.search) : null;
  const webviewBranchId =
    webviewMenuSearch?.get('branch') || webviewMenuSearch?.get('sucursal') || null;
  const webviewTableId =
    webviewMenuSearch?.get('mesa') || webviewMenuSearch?.get('table') || null;
  const webviewPhone =
    webviewMenuSearch?.get('phone') || webviewMenuSearch?.get('wa_phone') || null;
  const webviewName =
    webviewMenuSearch?.get('wa_name') || webviewMenuSearch?.get('name') || null;
  const webviewChatId =
    webviewMenuSearch?.get('wa_chat_id') || webviewMenuSearch?.get('chat_id') || null;
  const webviewAddress =
    webviewMenuSearch?.get('address') || webviewMenuSearch?.get('wa_address') || null;
  const webviewMode = webviewMenuSearch?.get('mode') || null;

  const customPageSlugMatch = currentPath.match(/^\/p\/([^/]+)\/?$/);
  const customPageSlug = customPageSlugMatch ? decodeURIComponent(customPageSlugMatch[1]) : null;

  const jobsRouteMatch = currentPath.match(/^\/trabaja(?:\/([^/]+))?\/?$/);
  const isJobsRoute = Boolean(jobsRouteMatch);
  const jobsSlugOrId = jobsRouteMatch?.[1] ? decodeURIComponent(jobsRouteMatch[1]) : null;

  const reservationsRouteMatch = currentPath.match(/^\/reservas(?:\/([^/]+))?\/?$/);
  const isReservationsRoute = Boolean(reservationsRouteMatch);
  const reservationTenantSlug = reservationsRouteMatch?.[1]
    ? decodeURIComponent(reservationsRouteMatch[1])
    : null;

  if (publicInvoiceRef) {
    return (
      <ErrorBoundary>
        <Suspense fallback={<BrandBootSplash pathname={currentPath} />}>
          <PublicInvoiceView invoiceRef={publicInvoiceRef} />
        </Suspense>
      </ErrorBoundary>
    );
  }

  if (publicOrderRef) {
    return (
      <ErrorBoundary>
        <Suspense fallback={<BrandBootSplash pathname={currentPath} />}>
          <PublicOrderView orderNumber={publicOrderRef} />
        </Suspense>
      </ErrorBoundary>
    );
  }

  if (isInstallRoute) {
    return (
      <ErrorBoundary>
        <Suspense fallback={<BrandBootSplash pathname={currentPath} />}>
          <InstallerWizardView
            onNavigateToStore={() => {
              clearLocalCacheKey('gastro_erp_settings_v3');
              clearLocalCacheKey('gastro_erp_checkpoint_v3');
              clearLocalCacheKey('kh_store_builder_v2');
              window.location.assign('/');
            }}
            onNavigateToAdmin={() => {
              clearLocalCacheKey('gastro_erp_settings_v3');
              clearLocalCacheKey('gastro_erp_checkpoint_v3');
              clearLocalCacheKey('kh_store_builder_v2');
              window.location.assign('/admin');
            }}
          />
        </Suspense>
      </ErrorBoundary>
    );
  }

  if (isAdminRoute) {
    return (
      <ErrorBoundary>
        <RBACProvider>
          <SettingsProvider>
            <Suspense fallback={<BrandBootSplash pathname={currentPath} />}>
              <AppGate
                onNavigateToStore={() => navigate('/')}
                onNavigateToKiosk={() => navigate('/kiosco')}
              />
            </Suspense>
          </SettingsProvider>
        </RBACProvider>
      </ErrorBoundary>
    );
  }

  if (isWebviewMenuRoute) {
    return (
      <ErrorBoundary>
        <RBACProvider>
          <SettingsProvider>
            <OrderCatalogProvider>
              <StoreCustomerProvider>
                <BenefitsProvider>
                  <Suspense fallback={<BrandBootSplash pathname={currentPath} />}>
                    <WhatsAppWebviewMenu
                      initialBranchId={webviewBranchId}
                      initialTableId={webviewTableId}
                      initialPhone={webviewPhone}
                      initialName={webviewName}
                      initialChatId={webviewChatId}
                      initialAddress={webviewAddress}
                      initialMode={webviewMode}
                    />
                  </Suspense>
                </BenefitsProvider>
              </StoreCustomerProvider>
            </OrderCatalogProvider>
          </SettingsProvider>
        </RBACProvider>
      </ErrorBoundary>
    );
  }

  return (
    <ErrorBoundary>
      <RBACProvider>
        <SettingsProvider>
          <OrderCatalogProvider>
            <InventoryProvider>
              <MediaGalleryProvider>
                <StoreCustomerProvider>
                  <BenefitsProvider>
                    <Suspense fallback={<BrandBootSplash pathname={currentPath} />}>
                      {isInboxRoute ? (
                        <NativeAppGate
                          onNavigateToStore={() => navigate('/')}
                          onNavigateToKiosk={() => navigate('/kiosco')}
                        />
                      ) : isKioskRoute ? (
                        <KioskSelfServiceView
                          embeddedInAdmin={false}
                          onExitToAdmin={() => navigate('/admin')}
                        />
                      ) : isReservationsRoute ? (
                        <ReservationsLandingView
                          tenantSlugOrId={reservationTenantSlug}
                          onNavigateHome={() => navigate('/')}
                        />
                      ) : isJobsRoute ? (
                        <LazyHRProvider>
                          <JobsLandingView
                            jobSlugOrId={jobsSlugOrId}
                            onNavigate={navigate}
                            onNavigateHome={() => navigate('/')}
                            onNavigateToAdmin={() => navigate('/admin')}
                          />
                        </LazyHRProvider>
                      ) : payOrderId ? (
                        <OrderPaymentPage
                          orderId={payOrderId}
                          onNavigateHome={() => navigate('/')}
                        />
                      ) : isWebviewMenuRoute ? (
                        <WhatsAppWebviewMenu
                          initialBranchId={webviewBranchId}
                          initialTableId={webviewTableId}
                          initialPhone={webviewPhone}
                          initialName={webviewName}
                          initialChatId={webviewChatId}
                          initialAddress={webviewAddress}
                          initialMode={webviewMode}
                        />
                      ) : customPageSlug ? (
                        <LazyStoreBuilderProvider>
                          <CustomPagePublicView
                            slug={customPageSlug}
                            onNavigateHome={() => navigate('/')}
                            onNavigateToAdmin={() => navigate('/admin')}
                          />
                        </LazyStoreBuilderProvider>
                      ) : (
                        <LazyStoreBuilderProvider>
                          <StorefrontView onNavigateToAdmin={() => navigate('/admin')} />
                        </LazyStoreBuilderProvider>
                      )}
                    </Suspense>
                  </BenefitsProvider>
                </StoreCustomerProvider>
              </MediaGalleryProvider>
            </InventoryProvider>
          </OrderCatalogProvider>
        </SettingsProvider>
      </RBACProvider>
    </ErrorBoundary>
  );
}

export default App;
