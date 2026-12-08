import React, { useState, useEffect } from 'react';
import {
  ShieldCheck,
  Lock,
  Globe,
  KeyRound,
  Cloud,
  AlertTriangle,
  Copy,
  Check,
  RefreshCw,
  Save,
  ExternalLink,
  Smartphone,
} from 'lucide-react';
import { useSettings } from '../../context/SettingsContext';
import { SecurityAccessConfig } from '../../types/settings';
import {
  DEFAULT_SECURITY_CONFIG,
  cacheAdminRouteConfig,
  normalizeAdminPath,
  normalizeSubdomainHost,
} from '../../utils/adminRoute';
import {
  checkServerSession,
  forcePersistKeyToServer,
  ServerSessionCheckResult,
} from '../../utils/diskPersistence';

export const SecurityTab: React.FC = () => {
  const {
    customization,
    updateCustomization,
    dispatchToast,
    openNoticeModal,
    logAuditEvent,
  } = useSettings();

  const persisted: SecurityAccessConfig = {
    ...DEFAULT_SECURITY_CONFIG,
    ...(customization.securityConfig || {}),
  };

  const [form, setForm] = useState<SecurityAccessConfig>(persisted);
  const [sessionStatus, setSessionStatus] = useState<ServerSessionCheckResult | null>(null);
  const [checkingSession, setCheckingSession] = useState(false);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    setForm({
      ...DEFAULT_SECURITY_CONFIG,
      ...(customization.securityConfig || {}),
    });
  }, [customization.securityConfig]);

  const refreshServerStatus = async () => {
    setCheckingSession(true);
    const res = await checkServerSession();
    setSessionStatus(res);
    setCheckingSession(false);
  };

  useEffect(() => {
    void refreshServerStatus();
  }, []);

  const normalizedPath = normalizeAdminPath(form.adminPath);
  const normalizedSubdomain = normalizeSubdomainHost(form.adminSubdomain);

  const currentOrigin =
    typeof window !== 'undefined' ? window.location.origin : 'https://tudominio.com';
  const currentProtocol =
    typeof window !== 'undefined' ? window.location.protocol : 'https:';

  const effectiveAdminUrl = normalizedSubdomain
    ? `${currentProtocol}//${normalizedSubdomain}/`
    : `${currentOrigin}${normalizedPath}`;

  const copyText = async (key: string, value: string) => {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedKey(key);
      dispatchToast('Copiado', 'URL copiada al portapapeles.', 'success');
      setTimeout(() => setCopiedKey(null), 2000);
    } catch {
      dispatchToast('No se pudo copiar', 'Copia manualmente el texto seleccionado.', 'warning');
    }
  };

  const commitSecurityConfig = async () => {
    const cleanConfig: SecurityAccessConfig = {
      adminPath: normalizeAdminPath(form.adminPath),
      blockDefaultAdminPath:
        Boolean(form.blockDefaultAdminPath) && normalizeAdminPath(form.adminPath) !== '/admin',
      adminSubdomain: normalizeSubdomainHost(form.adminSubdomain),
      restrictAdminToSubdomain:
        Boolean(form.restrictAdminToSubdomain) && Boolean(normalizeSubdomainHost(form.adminSubdomain)),
      requireAdminTotp: Boolean(form.requireAdminTotp),
      loginMaxAttempts: Math.max(3, Math.min(20, Number(form.loginMaxAttempts) || 5)),
      loginLockoutMinutes: Math.max(1, Math.min(120, Number(form.loginLockoutMinutes) || 15)),
      cloudflareAccessEnabled: Boolean(form.cloudflareAccessEnabled),
      cloudflareAccessTeamDomain: normalizeSubdomainHost(form.cloudflareAccessTeamDomain),
    };

    setSaving(true);
    setForm(cleanConfig);
    cacheAdminRouteConfig(cleanConfig);
    updateCustomization({ securityConfig: cleanConfig });

    // Forzar sincronización inmediata con el servidor PHP para que auth.php aplique las reglas al instante
    setTimeout(() => {
      const latestRaw = localStorage.getItem('gastro_erp_settings_v3');
      if (latestRaw) {
        void forcePersistKeyToServer('gastro_erp_settings_v3', latestRaw);
      }
    }, 150);

    logAuditEvent(
      'system',
      'warning',
      'Política de Seguridad y Acceso ERP Actualizada',
      `Ruta: ${cleanConfig.adminPath}${
        cleanConfig.adminSubdomain ? ` · Subdominio: ${cleanConfig.adminSubdomain}` : ''
      } · 2FA Admin: ${cleanConfig.requireAdminTotp ? 'Obligatorio' : 'Opcional'} · Rate Limit: ${
        cleanConfig.loginMaxAttempts
      } intentos / ${cleanConfig.loginLockoutMinutes} min.`
    );

    dispatchToast(
      'Seguridad Actualizada',
      `Acceso ERP configurado en ${cleanConfig.adminSubdomain || cleanConfig.adminPath}.`,
      'success'
    );
    setSaving(false);
  };

  const handleSave = () => {
    const targetPath = normalizeAdminPath(form.adminPath);
    const targetSubdomain = normalizeSubdomainHost(form.adminSubdomain);
    const willBlockDefault = Boolean(form.blockDefaultAdminPath) && targetPath !== '/admin';
    const willRestrictSubdomain = Boolean(form.restrictAdminToSubdomain) && Boolean(targetSubdomain);

    if (willBlockDefault || willRestrictSubdomain) {
      openNoticeModal({
        title: 'Confirmar cambio de acceso al ERP',
        message: willRestrictSubdomain
          ? `Al guardar, el panel solo responderá en https://${targetSubdomain}/ y dejará de abrirse desde el dominio de la tienda. Asegúrate de que el DNS del subdominio ya apunte a este servidor.`
          : `Al guardar, la ruta /admin dejará de mostrar el login y el panel solo abrirá en ${targetPath}. Guarda esta URL en tus favoritos antes de continuar.`,
        tone: 'warning',
        confirmLabel: 'Guardar y Aplicar',
        cancelLabel: 'Revisar',
        onConfirm: () => {
          void commitSecurityConfig();
        },
      });
      return;
    }

    void commitSecurityConfig();
  };

  const hasChanges = JSON.stringify(form) !== JSON.stringify(persisted);

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-zinc-200 dark:border-zinc-800">
        <div>
          <h2 className="text-xl font-bold text-zinc-900 dark:text-zinc-100 flex items-center gap-2.5">
            <ShieldCheck className="w-6 h-6 shrink-0" style={{ color: customization.primaryColor }} />
            Seguridad, Sesión y Acceso Backend
          </h2>
          <p className="text-sm text-zinc-600 dark:text-zinc-400 mt-1">
            Controla la sesión HttpOnly en servidor, 2FA obligatorio para administradores, bloqueo contra fuerza bruta, subdominio dedicado y ruta personalizada.
          </p>
        </div>
        <button
          type="button"
          onClick={handleSave}
          disabled={saving}
          style={{ backgroundColor: customization.primaryColor }}
          className={`inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl font-semibold text-sm text-white hover:opacity-95 transition-all shadow-sm whitespace-nowrap shrink-0 ${
            saving ? 'opacity-60 cursor-wait' : ''
          }`}
        >
          <Save className="w-4 h-4" />
          {saving ? 'Guardando...' : hasChanges ? 'Guardar Cambios' : 'Guardar Seguridad'}
        </button>
      </div>

      {/* Live Server Auth Status Banner */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div className="p-4 rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50/80 dark:bg-zinc-900/60 flex items-start gap-3">
          <div className="p-2.5 rounded-xl bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 shrink-0">
            <Lock className="w-5 h-5" />
          </div>
          <div className="min-w-0 flex-1">
            <div className="flex items-center justify-between gap-2">
              <p className="text-xs font-bold uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
                Sesión Servidor
              </p>
              <button
                type="button"
                onClick={() => void refreshServerStatus()}
                className="text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-100 transition-colors"
                title="Verificar estado en servidor"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${checkingSession ? 'animate-spin' : ''}`} />
              </button>
            </div>
            <p className="text-sm font-bold text-zinc-900 dark:text-zinc-100 mt-0.5">
              {sessionStatus?.reachable
                ? sessionStatus.viaCookie
                  ? 'Cookie HttpOnly Activa'
                  : sessionStatus.authenticated
                    ? 'Token ERP Verificado'
                    : 'Sin Sesión en Servidor'
                : 'Modo Local / Sin PHP'}
            </p>
            <p className="text-xs text-zinc-600 dark:text-zinc-400 mt-0.5">
              HttpOnly · Secure · SameSite=Strict
            </p>
          </div>
        </div>

        <div className="p-4 rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50/80 dark:bg-zinc-900/60 flex items-start gap-3">
          <div className="p-2.5 rounded-xl bg-amber-500/15 text-amber-600 dark:text-amber-400 shrink-0">
            <KeyRound className="w-5 h-5" />
          </div>
          <div className="min-w-0 flex-1">
            <p className="text-xs font-bold uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
              2FA (TOTP) y Rate Limit
            </p>
            <p className="text-sm font-bold text-zinc-900 dark:text-zinc-100 mt-0.5">
              {form.requireAdminTotp ? '2FA Admin Obligatorio' : '2FA Admin Opcional'}
            </p>
            <p className="text-xs text-zinc-600 dark:text-zinc-400 mt-0.5">
              Bloqueo tras {form.loginMaxAttempts} fallos ({form.loginLockoutMinutes} min)
            </p>
          </div>
        </div>

        <div className="p-4 rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50/80 dark:bg-zinc-900/60 flex items-start gap-3">
          <div className="p-2.5 rounded-xl bg-sky-500/15 text-sky-600 dark:text-sky-400 shrink-0">
            <Cloud className="w-5 h-5" />
          </div>
          <div className="min-w-0 flex-1">
            <p className="text-xs font-bold uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
              Cloudflare Zero Trust
            </p>
            <p className="text-sm font-bold text-zinc-900 dark:text-zinc-100 mt-0.5 truncate">
              {sessionStatus?.cloudflareAccessEmail
                ? sessionStatus.cloudflareAccessEmail
                : form.cloudflareAccessEnabled
                  ? 'Configurado (esperando proxy)'
                  : 'No habilitado'}
            </p>
            <p className="text-xs text-zinc-600 dark:text-zinc-400 mt-0.5">
              Protección perimetral previa al login
            </p>
          </div>
        </div>
      </div>

      {/* 1. Ruta Personalizada del Backend */}
      <section className="p-5 rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900/70 space-y-4">
        <div className="flex items-start justify-between gap-4">
          <div>
            <h3 className="text-base font-bold text-zinc-900 dark:text-zinc-100 flex items-center gap-2">
              <Globe className="w-4 h-4 shrink-0" style={{ color: customization.primaryColor }} />
              Ruta de Acceso al Panel Backend (Configurable)
            </h3>
            <p className="text-xs text-zinc-600 dark:text-zinc-400 mt-1">
              Oculta <code>/admin</code> detrás de una ruta personalizada para reducir ruido de bots. El servidor nunca expone esta ruta en las APIs públicas.
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-semibold text-zinc-700 dark:text-zinc-300 mb-1.5">
              Ruta de acceso personalizada
            </label>
            <input
              type="text"
              value={form.adminPath}
              onChange={(e) => setForm((prev) => ({ ...prev, adminPath: e.target.value }))}
              placeholder="/panel-khalessi"
              className="w-full px-3.5 py-2.5 rounded-xl bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 text-sm font-mono text-zinc-900 dark:text-zinc-100 focus:outline-none focus:ring-2 focus:ring-zinc-400/40"
            />
            <p className="text-[11px] text-zinc-500 dark:text-zinc-400 mt-1">
              Ruta normalizada: <code className="font-semibold text-zinc-900 dark:text-zinc-100">{normalizedPath}</code> (no usar /api, /producto, /p, /trabaja).
            </p>
          </div>

          <div>
            <label className="block text-xs font-semibold text-zinc-700 dark:text-zinc-300 mb-1.5">
              URL efectiva de acceso al ERP
            </label>
            <div className="flex items-center gap-2">
              <input
                type="text"
                readOnly
                value={effectiveAdminUrl}
                className="flex-1 px-3.5 py-2.5 rounded-xl bg-zinc-100/80 dark:bg-zinc-950/60 border border-zinc-200 dark:border-zinc-800 text-sm font-mono text-zinc-900 dark:text-zinc-100"
              />
              <button
                type="button"
                onClick={() => void copyText('admin-url', effectiveAdminUrl)}
                className="px-3 py-2.5 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900 hover:bg-zinc-100 dark:hover:bg-zinc-800 text-zinc-800 dark:text-zinc-100 transition-colors"
                title="Copiar URL"
              >
                {copiedKey === 'admin-url' ? (
                  <Check className="w-4 h-4 text-emerald-500" />
                ) : (
                  <Copy className="w-4 h-4" />
                )}
              </button>
            </div>
            <p className="text-[11px] text-zinc-500 dark:text-zinc-400 mt-1">
              Guarda este enlace en los navegadores autorizados de tus locales.
            </p>
          </div>
        </div>

        <label className="flex items-start gap-3 p-3.5 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50/70 dark:bg-zinc-950/40 cursor-pointer">
          <input
            type="checkbox"
            checked={form.blockDefaultAdminPath && normalizedPath !== '/admin'}
            disabled={normalizedPath === '/admin'}
            onChange={(e) =>
              setForm((prev) => ({ ...prev, blockDefaultAdminPath: e.target.checked }))
            }
            style={{ accentColor: customization.primaryColor }}
            className="mt-0.5 h-4 w-4 rounded"
          />
          <div>
            <span className="text-sm font-semibold text-zinc-900 dark:text-zinc-100 block">
              Desactivar la ruta <code>/admin</code> por defecto
            </span>
            <span className="text-xs text-zinc-600 dark:text-zinc-400 block mt-0.5">
              {normalizedPath === '/admin'
                ? 'Primero cambia la ruta personalizada arriba (ej. /panel-ops) para poder desactivar /admin.'
                : `Quienes entren a /admin verán la tienda pública en lugar del login ERP. Solo ${normalizedPath} abrirá el panel.`}
            </span>
          </div>
        </label>
      </section>

      {/* 2. Autenticación en Servidor, 2FA (TOTP) y Rate Limit Estricto */}
      <section className="p-5 rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900/70 space-y-4">
        <div>
          <h3 className="text-base font-bold text-zinc-900 dark:text-zinc-100 flex items-center gap-2">
            <Smartphone className="w-4 h-4 shrink-0" style={{ color: customization.primaryColor }} />
            Autenticación en Servidor, 2FA (TOTP) y Fuerza Bruta
          </h3>
          <p className="text-xs text-zinc-600 dark:text-zinc-400 mt-1">
            Toda sesión ERP se valida en <code>/api/auth.php</code> y se emite como cookie <code>HttpOnly; Secure; SameSite=Strict</code> inaccesible desde JavaScript.
          </p>
        </div>

        <label className="flex items-start gap-3 p-3.5 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50/70 dark:bg-zinc-950/40 cursor-pointer">
          <input
            type="checkbox"
            checked={form.requireAdminTotp}
            onChange={(e) =>
              setForm((prev) => ({ ...prev, requireAdminTotp: e.target.checked }))
            }
            style={{ accentColor: customization.primaryColor }}
            className="mt-0.5 h-4 w-4 rounded"
          />
          <div>
            <span className="text-sm font-semibold text-zinc-900 dark:text-zinc-100 block">
              Exigir 2FA (Google Authenticator / TOTP) en servidor para roles administrativos
            </span>
            <span className="text-xs text-zinc-600 dark:text-zinc-400 block mt-0.5">
              El backend no emitirá la cookie de sesión a administradores hasta validar el código de 6 dígitos (RFC 6238) configurado en RRHH / Seguridad TOTP.
            </span>
          </div>
        </label>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-semibold text-zinc-700 dark:text-zinc-300 mb-1.5">
              Máximo de intentos fallidos de login (por IP / PIN)
            </label>
            <input
              type="number"
              min={3}
              max={20}
              value={form.loginMaxAttempts}
              onChange={(e) =>
                setForm((prev) => ({
                  ...prev,
                  loginMaxAttempts: Math.max(3, Math.min(20, Number(e.target.value) || 5)),
                }))
              }
              className="w-full px-3.5 py-2.5 rounded-xl bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 text-sm text-zinc-900 dark:text-zinc-100"
            />
            <p className="text-[11px] text-zinc-500 dark:text-zinc-400 mt-1">
              Recomendado: 5 intentos. Independiente del límite general de 120 req/min.
            </p>
          </div>

          <div>
            <label className="block text-xs font-semibold text-zinc-700 dark:text-zinc-300 mb-1.5">
              Tiempo de bloqueo temporal (minutos)
            </label>
            <input
              type="number"
              min={1}
              max={120}
              value={form.loginLockoutMinutes}
              onChange={(e) =>
                setForm((prev) => ({
                  ...prev,
                  loginLockoutMinutes: Math.max(1, Math.min(120, Number(e.target.value) || 15)),
                }))
              }
              className="w-full px-3.5 py-2.5 rounded-xl bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 text-sm text-zinc-900 dark:text-zinc-100"
            />
            <p className="text-[11px] text-zinc-500 dark:text-zinc-400 mt-1">
              Recomendado: 15 minutos con respuesta HTTP 429 y Retry-After.
            </p>
          </div>
        </div>
      </section>

      {/* 3. Aislamiento por Subdominio y Cloudflare Access Zero Trust */}
      <section className="p-5 rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900/70 space-y-4">
        <div>
          <h3 className="text-base font-bold text-zinc-900 dark:text-zinc-100 flex items-center gap-2">
            <Cloud className="w-4 h-4 shrink-0" style={{ color: customization.primaryColor }} />
            Aislamiento de Acceso: Subdominio Dedicado y Cloudflare Access
          </h3>
          <p className="text-xs text-zinc-600 dark:text-zinc-400 mt-1">
            Separa el panel operativo de la tienda pública o agrega una capa Zero Trust antes de que cargue la pantalla de login.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-semibold text-zinc-700 dark:text-zinc-300 mb-1.5">
              Subdominio dedicado del ERP (opcional)
            </label>
            <input
              type="text"
              value={form.adminSubdomain}
              onChange={(e) => setForm((prev) => ({ ...prev, adminSubdomain: e.target.value }))}
              placeholder="erp.tudominio.com"
              className="w-full px-3.5 py-2.5 rounded-xl bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 text-sm font-mono text-zinc-900 dark:text-zinc-100"
            />
            <p className="text-[11px] text-zinc-500 dark:text-zinc-400 mt-1">
              Apunta el registro DNS / cPanel del subdominio a la misma carpeta <code>public_html</code>.
            </p>
          </div>

          <div>
            <label className="block text-xs font-semibold text-zinc-700 dark:text-zinc-300 mb-1.5">
              Dominio de equipo Cloudflare Access (opcional)
            </label>
            <input
              type="text"
              value={form.cloudflareAccessTeamDomain}
              onChange={(e) =>
                setForm((prev) => ({ ...prev, cloudflareAccessTeamDomain: e.target.value }))
              }
              placeholder="miempresa.cloudflareaccess.com"
              className="w-full px-3.5 py-2.5 rounded-xl bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 text-sm font-mono text-zinc-900 dark:text-zinc-100"
            />
            <p className="text-[11px] text-zinc-500 dark:text-zinc-400 mt-1">
              Gratis hasta 50 usuarios en Cloudflare Zero Trust (verificación por Google o Email OTP).
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          <label className="flex items-start gap-3 p-3.5 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50/70 dark:bg-zinc-950/40 cursor-pointer">
            <input
              type="checkbox"
              checked={form.restrictAdminToSubdomain && Boolean(normalizedSubdomain)}
              disabled={!normalizedSubdomain}
              onChange={(e) =>
                setForm((prev) => ({ ...prev, restrictAdminToSubdomain: e.target.checked }))
              }
              style={{ accentColor: customization.primaryColor }}
              className="mt-0.5 h-4 w-4 rounded"
            />
            <div>
              <span className="text-sm font-semibold text-zinc-900 dark:text-zinc-100 block">
                Restringir ERP solo al subdominio
              </span>
              <span className="text-xs text-zinc-600 dark:text-zinc-400 block mt-0.5">
                Bloquea el acceso al login desde el dominio principal de la tienda virtual.
              </span>
            </div>
          </label>

          <label className="flex items-start gap-3 p-3.5 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50/70 dark:bg-zinc-950/40 cursor-pointer">
            <input
              type="checkbox"
              checked={form.cloudflareAccessEnabled}
              onChange={(e) =>
                setForm((prev) => ({ ...prev, cloudflareAccessEnabled: e.target.checked }))
              }
              style={{ accentColor: customization.primaryColor }}
              className="mt-0.5 h-4 w-4 rounded"
            />
            <div>
              <span className="text-sm font-semibold text-zinc-900 dark:text-zinc-100 block">
                Marcar protección Cloudflare Access activa
              </span>
              <span className="text-xs text-zinc-600 dark:text-zinc-400 block mt-0.5">
                Muestra el correo autenticado por <code>CF-Access-Authenticated-User-Email</code> en el panel.
              </span>
            </div>
          </label>
        </div>

        <div className="p-4 rounded-xl border border-amber-500/30 bg-amber-500/5 text-xs text-zinc-700 dark:text-zinc-300 space-y-2">
          <div className="flex items-center gap-2 font-bold text-amber-600 dark:text-amber-400">
            <AlertTriangle className="w-4 h-4 shrink-0" />
            Cómo activar Cloudflare Access (Zero Trust) en 3 pasos:
          </div>
          <ol className="list-decimal list-inside space-y-1">
            <li>
              Entra a{' '}
              <a
                href="https://one.dash.cloudflare.com/"
                target="_blank"
                rel="noopener noreferrer"
                style={{ color: customization.primaryColor }}
                className="underline font-semibold inline-flex items-center gap-1"
              >
                Cloudflare Zero Trust <ExternalLink className="w-3 h-3" />
              </a>{' '}
              → <strong>Access → Applications → Add an application (Self-hosted)</strong>.
            </li>
            <li>
              Protege el destino:{' '}
              <code className="px-1.5 py-0.5 rounded bg-zinc-100 dark:bg-zinc-800 font-semibold text-zinc-900 dark:text-zinc-100">
                {normalizedSubdomain ? `${normalizedSubdomain}/*` : `${effectiveAdminUrl.replace(/^https?:\/\//, '')}*`}
              </code>
            </li>
            <li>
              Crea una política <strong>Allow</strong> con los correos de tu equipo (Google Workspace / OTP por email). Así nadie podrá siquiera cargar el login sin autenticarse primero en Cloudflare.
            </li>
          </ol>
        </div>
      </section>

      {/* Footer Save Bar */}
      <div className="flex items-center justify-between gap-4 pt-2 border-t border-zinc-200 dark:border-zinc-800">
        <p className="text-xs text-zinc-500 dark:text-zinc-400">
          {hasChanges
            ? 'Tienes cambios pendientes por guardar y sincronizar con el servidor.'
            : 'Configuración sincronizada con los ajustes actuales.'}
        </p>
        <button
          type="button"
          onClick={handleSave}
          disabled={saving}
          style={{ backgroundColor: customization.primaryColor }}
          className={`inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl font-semibold text-sm text-white hover:opacity-95 transition-all shadow-sm whitespace-nowrap shrink-0 ${
            saving ? 'opacity-60 cursor-wait' : ''
          }`}
        >
          <Save className="w-4 h-4" />
          {saving ? 'Guardando...' : 'Guardar Cambios'}
        </button>
      </div>
    </div>
  );
};
