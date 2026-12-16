import React, { useState, useRef, useEffect, Suspense } from 'react';
import { lazyWithRetry } from '../../utils/lazyWithRetry';
import { useSettings } from '../../context/SettingsContext';
import { useRBAC } from '../../context/RBACContext';
import { TabId } from '../../types/settings';
import { ModuleWorkspaceSkeleton } from '../common/AppSurfaceSkeleton';
import { PermissionGate } from '../common/PermissionGate';

// Lazy-loaded Settings Tabs (splits heavy Company, Tenants, Users & RBAC tabs)
const IdentityTab = lazyWithRetry(() =>
  import('../tabs/IdentityTab').then(m => ({ default: m.IdentityTab }))
);
const AppearanceTab = lazyWithRetry(() =>
  import('../tabs/AppearanceTab').then(m => ({ default: m.AppearanceTab }))
);
const StoreDesignTab = lazyWithRetry(() =>
  import('../tabs/StoreDesignTab').then(m => ({ default: m.StoreDesignTab }))
);
const CartaBuilderTab = lazyWithRetry(() =>
  import('../tabs/CartaBuilderTab').then(m => ({ default: m.CartaBuilderTab }))
);
const SeasonalThemesTab = lazyWithRetry(() =>
  import('../tabs/SeasonalThemesTab').then(m => ({ default: m.SeasonalThemesTab }))
);
const SeoTab = lazyWithRetry(() =>
  import('../tabs/SeoTab').then(m => ({ default: m.SeoTab }))
);
const DialogsTab = lazyWithRetry(() =>
  import('../tabs/DialogsTab').then(m => ({ default: m.DialogsTab }))
);
const ChatStyleTab = lazyWithRetry(() =>
  import('../tabs/ChatStyleTab').then(m => ({ default: m.ChatStyleTab }))
);
const LoginTab = lazyWithRetry(() =>
  import('../tabs/LoginTab').then(m => ({ default: m.LoginTab }))
);
const SecurityTab = lazyWithRetry(() =>
  import('../tabs/SecurityTab').then(m => ({ default: m.SecurityTab }))
);
const CompanyTab = lazyWithRetry(() =>
  import('../tabs/CompanyTab').then(m => ({ default: m.CompanyTab }))
);
const UsersTab = lazyWithRetry(() =>
  import('../tabs/UsersTab').then(m => ({ default: m.UsersTab }))
);
const RolesTab = lazyWithRetry(() =>
  import('../tabs/RolesTab').then(m => ({ default: m.RolesTab }))
);
const TenantsTab = lazyWithRetry(() =>
  import('../tabs/TenantsTab').then(m => ({ default: m.TenantsTab }))
);
const AuditHealthTab = lazyWithRetry(() =>
  import('../tabs/AuditHealthTab').then(m => ({ default: m.AuditHealthTab }))
);
const ApiConnectionsTab = lazyWithRetry(() =>
  import('../tabs/ApiConnectionsTab').then(m => ({ default: m.ApiConnectionsTab }))
);
const ConnectionsTab = lazyWithRetry(() =>
  import('../tabs/ConnectionsTab').then(m => ({ default: m.ConnectionsTab }))
);
const SystemUpdateTab = lazyWithRetry(() =>
  import('../tabs/SystemUpdateTab').then(m => ({ default: m.SystemUpdateTab }))
);

import {
  Sparkles,
  Palette,
  Bell,
  LogIn,
  Building2,
  Users,
  ShieldCheck,
  Network,
  Activity,
  Plug,
  Bot,
  Terminal,
  Search,
  Lock,
  PartyPopper,
  Globe,
  LayoutTemplate,
  MessageCircle,
  BookOpen
} from 'lucide-react';

export interface TabItem {
  id: TabId;
  label: string;
  category: 'Marca y Diseño' | 'Experiencia' | 'Empresa, Sedes y RBAC' | 'Cloud y DevOps';
  icon: React.ComponentType<{ className?: string; style?: React.CSSProperties }>;
  badge?: string;
  requiredPermission?: string;
}

export const SETTINGS_TABS: TabItem[] = [
  { id: 'identity', label: 'Identidad y Marca', category: 'Marca y Diseño', icon: Sparkles, requiredPermission: 'settings:manage' },
  { id: 'appearance', label: 'Design System', category: 'Marca y Diseño', icon: Palette, requiredPermission: 'settings:manage' },
  { id: 'store-design', label: 'Diseño de Tienda', category: 'Marca y Diseño', icon: LayoutTemplate, badge: 'Plantillas', requiredPermission: 'settings:manage' },
  { id: 'carta-builder', label: 'Constructor de Carta', category: 'Marca y Diseño', icon: BookOpen, badge: '3 Estilos', requiredPermission: 'settings:manage' },
  { id: 'seasonal-themes', label: 'Temáticas & Campañas', category: 'Marca y Diseño', icon: PartyPopper, badge: 'Nuevo', requiredPermission: 'settings:manage' },
  { id: 'seo', label: 'SEO', category: 'Marca y Diseño', icon: Globe, badge: 'IA + OG', requiredPermission: 'settings:manage' },
  { id: 'dialogs', label: 'Toasts 3D y Modales', category: 'Experiencia', icon: Bell, requiredPermission: 'settings:manage' },
  { id: 'chat-style', label: 'Estilo de chat', category: 'Experiencia', icon: MessageCircle, badge: '6 Estilos', requiredPermission: 'settings:manage' },
  { id: 'login', label: 'Pantalla de Login', category: 'Experiencia', icon: LogIn, requiredPermission: 'settings:manage' },
  { id: 'security', label: 'Seguridad y Acceso', category: 'Empresa, Sedes y RBAC', icon: Lock, badge: '2FA', requiredPermission: 'settings:manage' },
  { id: 'company', label: 'Datos Fiscales y QR', category: 'Empresa, Sedes y RBAC', icon: Building2, requiredPermission: 'settings:manage' },
  { id: 'users', label: 'Usuarios y PIN POS', category: 'Empresa, Sedes y RBAC', icon: Users, requiredPermission: 'settings:users' },
  { id: 'roles', label: 'Matriz RBAC', category: 'Empresa, Sedes y RBAC', icon: ShieldCheck, badge: '23 Mód', requiredPermission: 'settings:roles' },
  { id: 'tenants', label: 'Sucursales y Locales', category: 'Empresa, Sedes y RBAC', icon: Network, requiredPermission: 'settings:manage' },
  { id: 'audit', label: 'Auditoría y Salud', category: 'Empresa, Sedes y RBAC', icon: Activity, badge: 'Live', requiredPermission: 'settings:view' },
  { id: 'api-connections', label: 'Conexiones API', category: 'Cloud y DevOps', icon: Plug, badge: 'Meta', requiredPermission: 'settings:manage' },
  { id: 'connections', label: 'Google Gemini AI', category: 'Cloud y DevOps', icon: Bot, badge: 'IA', requiredPermission: 'settings:manage' },
  { id: 'system-update', label: 'Actualización y Backup', category: 'Cloud y DevOps', icon: Terminal, badge: 'v2.9', requiredPermission: 'settings:system_update' },
];

const CATEGORIES: TabItem['category'][] = [
  'Marca y Diseño',
  'Experiencia',
  'Empresa, Sedes y RBAC',
  'Cloud y DevOps',
];

export const SettingsView: React.FC = () => {
  const { activeTab, tryChangeTab, customization } = useSettings();
  const { hasPermission } = useRBAC();
  const [searchTerm, setSearchTerm] = useState('');
  const mobileTabsRef = useRef<HTMLDivElement>(null);

  const filteredTabs = SETTINGS_TABS.filter(t =>
    t.label.toLowerCase().includes(searchTerm.toLowerCase()) ||
    t.category.toLowerCase().includes(searchTerm.toLowerCase())
  );

  // Auto-center active pill on mobile when tab changes
  useEffect(() => {
    const container = mobileTabsRef.current;
    if (!container) return;
    const activeBtn = container.querySelector<HTMLButtonElement>(`[data-tab-id="${activeTab}"]`);
    if (activeBtn) {
      activeBtn.scrollIntoView({ behavior: 'smooth', inline: 'center', block: 'nearest' });
    }
  }, [activeTab]);

  const renderActiveTabContent = () => {
    switch (activeTab) {
      case 'identity': return <IdentityTab />;
      case 'appearance': return <AppearanceTab />;
      case 'store-design': return <StoreDesignTab />;
      case 'carta-builder': return <CartaBuilderTab />;
      case 'seasonal-themes': return <SeasonalThemesTab />;
      case 'seo': return <SeoTab />;
      case 'dialogs': return <DialogsTab />;
      case 'chat-style': return <ChatStyleTab />;
      case 'login': return <LoginTab />;
      case 'security': return <SecurityTab />;
      case 'company': return <CompanyTab />;
      case 'users': return <UsersTab />;
      case 'roles': return <RolesTab />;
      case 'tenants': return <TenantsTab />;
      case 'audit': return <AuditHealthTab />;
      case 'api-connections': return <ApiConnectionsTab />;
      case 'connections': return <ConnectionsTab />;
      case 'system-update': return <SystemUpdateTab />;
      default: return <IdentityTab />;
    }
  };

  return (
    <div className="w-full flex flex-col lg:flex-row gap-4 lg:gap-10 items-start animate-in fade-in duration-200">
      {/* Modern SaaS Settings Rail (Clean, Grouped, No Heavy Boxes) */}
      <aside className="w-full lg:w-56 xl:w-60 shrink-0 lg:sticky lg:top-0 space-y-3 lg:space-y-5 min-w-0">
        <h1 className="hidden lg:block text-lg font-semibold tracking-tight text-zinc-950 dark:text-white">
          Configuración
        </h1>

        {/* Mobile Direct Categorized Selector (1-tap jump to any of the 15 tabs) */}
        <div className="lg:hidden space-y-2.5">
          <div className="flex items-center gap-2">
            <select
              aria-label="Seleccionar sección de configuración"
              value={activeTab}
              onChange={(e) => tryChangeTab(e.target.value as TabId)}
              className="flex-1 h-10 px-3 rounded-xl bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 text-xs font-semibold text-zinc-900 dark:text-white focus:outline-none focus:border-zinc-400"
            >
              {CATEGORIES.map((category) => (
                <optgroup key={category} label={category}>
                  {SETTINGS_TABS.filter((t) => t.category === category).map((tab) => (
                    <option key={tab.id} value={tab.id}>
                      {tab.label}
                    </option>
                  ))}
                </optgroup>
              ))}
            </select>
          </div>

          {/* Mobile Horizontal Pill Scroller (touch swipe + mouse wheel horizontal scroll) */}
          <div
            ref={mobileTabsRef}
            onWheel={(e) => {
              if (Math.abs(e.deltaY) > Math.abs(e.deltaX)) {
                e.currentTarget.scrollLeft += e.deltaY;
              }
            }}
            className="erp-pill-tabs pb-1 -mx-1 px-1"
          >
            {filteredTabs.map(tab => {
              const Icon = tab.icon;
              const isActive = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  data-tab-id={tab.id}
                  type="button"
                  onClick={() => tryChangeTab(tab.id)}
                  className={`inline-flex items-center gap-1.5 h-9 px-3 rounded-xl text-xs font-medium whitespace-nowrap shrink-0 transition-colors active:scale-[0.97] ${
                    isActive
                      ? 'bg-zinc-900 dark:bg-zinc-100 text-white dark:text-zinc-900 font-semibold shadow-xs'
                      : 'bg-zinc-100 dark:bg-zinc-800 text-zinc-600 dark:text-zinc-300'
                  }`}
                >
                  <Icon className="h-3.5 w-3.5 shrink-0" />
                  <span>{tab.label}</span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Desktop Filter Input */}
        <div className="hidden lg:block relative">
          <Search className="absolute left-2.5 top-2 h-3.5 w-3.5 text-zinc-400 pointer-events-none" />
          <input
            type="text"
            placeholder="Buscar ajuste..."
            value={searchTerm}
            onChange={e => setSearchTerm(e.target.value)}
            className="w-full pl-8 pr-3 py-1.5 text-xs rounded-lg saas-input"
          />
        </div>

        {/* Desktop Categorized SaaS Nav */}
        <nav className="hidden lg:block space-y-5">
          {CATEGORIES.map(category => {
            const groupTabs = filteredTabs.filter(t => t.category === category);
            if (groupTabs.length === 0) return null;

            return (
              <div key={category} className="space-y-0.5">
                <span className="px-2.5 text-[10px] font-semibold uppercase tracking-wider text-zinc-500 dark:text-zinc-400 block mb-1.5">
                  {category}
                </span>

                {groupTabs.map(tab => {
                  const Icon = tab.icon;
                  const isActive = activeTab === tab.id;
                  const isPermitted = !tab.requiredPermission || hasPermission(tab.requiredPermission);

                  return (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => tryChangeTab(tab.id)}
                      className={`relative w-full flex items-center justify-between gap-2 px-2.5 py-2 rounded-lg text-[13px] transition-colors ${
                        isActive
                          ? 'bg-zinc-100 dark:bg-[#1e1e24] text-zinc-950 dark:text-white font-semibold ring-1 ring-zinc-200/80 dark:ring-zinc-700/80'
                          : 'text-zinc-600 dark:text-zinc-300 hover:text-zinc-950 dark:hover:text-white hover:bg-zinc-100/70 dark:hover:bg-zinc-800/60 font-medium'
                      }`}
                    >
                      {isActive && (
                        <span
                          className="absolute left-0 top-1.5 bottom-1.5 w-0.5 rounded-full"
                          style={{ backgroundColor: customization.primaryColor }}
                        />
                      )}

                      <div className="flex items-center gap-2.5 min-w-0">
                        <Icon
                          className={`h-4 w-4 shrink-0 ${isActive ? '' : 'text-zinc-400 dark:text-zinc-400'}`}
                          style={isActive ? { color: customization.primaryColor } : undefined}
                        />
                        <span className="truncate">{tab.label}</span>
                      </div>

                      <div className="flex items-center gap-1.5 shrink-0">
                        {!isPermitted && (
                          <span title="Restringido por rol RBAC">
                            <Lock className="h-3 w-3 text-amber-500" />
                          </span>
                        )}
                        {tab.badge && (
                          <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-zinc-200/70 dark:bg-zinc-800 text-zinc-600 dark:text-zinc-300">
                            {tab.badge}
                          </span>
                        )}
                      </div>
                    </button>
                  );
                })}
              </div>
            );
          })}
        </nav>
      </aside>

      {/* Active Tab Content Area */}
      <div className="flex-1 w-full min-w-0">
        <Suspense fallback={<ModuleWorkspaceSkeleton compact />}>
          {(() => {
            const activeTabMeta = SETTINGS_TABS.find(t => t.id === activeTab);
            if (activeTabMeta?.requiredPermission) {
              return (
                <PermissionGate permission={activeTabMeta.requiredPermission}>
                  {renderActiveTabContent()}
                </PermissionGate>
              );
            }
            return renderActiveTabContent();
          })()}
        </Suspense>
      </div>
    </div>
  );
};
