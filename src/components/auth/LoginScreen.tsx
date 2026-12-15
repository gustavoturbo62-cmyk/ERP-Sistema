import React, { useState, useEffect, useRef, useId } from 'react';
import { useSettings } from '../../context/SettingsContext';
import { useHR } from '../../context/HRContext';
import { User } from '../../types/settings';
import { AttendanceEvidence } from '../../types/hr';
import { soundSynth } from '../../utils/audio';
import { getAccessibleForeground } from '../../utils/themeTokens';
import { authenticateAndHydrateServer } from '../../utils/diskPersistence';
import { isLightPerformanceMode } from '../../utils/devicePerformance';
import { ToastContainer } from '../common/ToastContainer';
import { SystemNoticeModal } from '../common/SystemNoticeModal';
import { AttendancePhotoCheckInPanel } from './AttendancePhotoCheckInPanel';
import {
  Delete,
  Eye,
  EyeOff,
  ArrowRight,
  ArrowLeft,
  ChevronLeft,
  ChevronRight,
  CheckCircle2,
  AlertCircle,
  ShieldAlert,
  KeyRound,
  Camera,
} from 'lucide-react';

const KEYPAD_NUMBERS = ['1', '2', '3', '4', '5', '6', '7', '8', '9'] as const;

type LoginPanelMode = 'login' | 'photo_checkin' | 'totp_unlock';

export const LoginScreen: React.FC<{ onNavigateToStore?: () => void }> = () => {
  const {
    customization,
    isDarkResolved,
    companyInfo,
    tenants,
    activeTenant,
    users,
    verifyLoginCredentials,
    completeAuthenticatedSession,
    logAuditEvent,
    dispatchToast,
  } = useSettings();

  const {
    shouldGateLoginByAttendance,
    hasActiveAttendanceToday,
    verifyGoogleAuthenticatorUnlock,
    clockAttendance,
  } = useHR();

  const [panelMode, setPanelMode] = useState<LoginPanelMode>('login');
  const [code, setCode] = useState('');
  const [showDigits, setShowDigits] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [shakeNonce, setShakeNonce] = useState(0);
  const [isMobileOrTouch, setIsMobileOrTouch] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    return window.matchMedia('(max-width: 1023px), (pointer: coarse)').matches;
  });

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const mq = window.matchMedia('(max-width: 1023px), (pointer: coarse)');
    const handleChange = () => setIsMobileOrTouch(mq.matches);
    handleChange();
    mq.addEventListener('change', handleChange);
    return () => mq.removeEventListener('change', handleChange);
  }, []);

  const triggerErrorShake = () => setShakeNonce((n) => n + 1);

  // Automatic Attendance Verification & TOTP (2FA / Fallback) State
  const [pendingUser, setPendingUser] = useState<User | null>(null);
  const [pendingPin, setPendingPin] = useState<string>('');
  const [totpReason, setTotpReason] = useState<'attendance_unlock' | 'server_2fa'>('attendance_unlock');
  const [totpCode, setTotpCode] = useState('');
  const [totpError, setTotpError] = useState('');

  // Right Carousel State
  const [activeSlideIdx, setActiveSlideIdx] = useState(0);
  const [isCarouselPaused, setIsCarouselPaused] = useState(false);

  const inputRef = useRef<HTMLInputElement>(null);
  const totpInputRef = useRef<HTMLInputElement>(null);

  const codeInputId = useId();
  const helperTextId = useId();
  const errorTextId = useId();
  const totpInputId = useId();
  const totpHintId = useId();
  const totpErrorId = useId();

  const slides = customization.loginConfig.slides;
  const loginBrandIcon =
    customization.favicon ||
    (isDarkResolved
      ? customization.logoDark || customization.logoLight
      : customization.logoLight || customization.logoDark);
  const actionColor = customization.loginConfig.buttonColor || customization.primaryColor;
  const actionForeground = getAccessibleForeground(actionColor);
  const appInitial = (customization.appName || 'K').trim().slice(0, 1).toUpperCase();
  const branchCountLabel =
    tenants.length === 1 ? '1 sede activa' : `${tenants.length} sedes activas`;

  // Keep active input focused on desktop only (never open virtual keyboard on mobile/touch)
  useEffect(() => {
    if (isMobileOrTouch) return;
    if (panelMode === 'totp_unlock') {
      totpInputRef.current?.focus();
    } else if (panelMode === 'login') {
      inputRef.current?.focus();
    }
  }, [panelMode, isMobileOrTouch]);

  // Precargar en paralelo MainLayout + el chunk del apartado asignado en cuanto /api/auth.php valida el PIN
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const handleAuthResolved = (ev: Event) => {
      const detail = (ev as CustomEvent<{ scope?: string | null; defaultModule?: string }>).detail || {};
      void import('../MainLayout');
      const scope = detail.scope || '';
      if (scope === 'kds') {
        void import('../kitchen/KitchenKDSView');
      } else if (scope === 'pos') {
        void import('../pos/POSView');
      } else if (scope === 'delivery') {
        void import('../delivery/DeliveryView');
      } else if (scope === 'inbox') {
        void import('../inbox/OmnichannelInboxView');
      } else if (scope === 'inventory') {
        void import('../inventory/InventoryModuleView');
      } else {
        void import('../dashboard/DashboardView');
      }
    };
    window.addEventListener('kh:auth-user-resolved', handleAuthResolved);
    return () => window.removeEventListener('kh:auth-user-resolved', handleAuthResolved);
  }, []);

  // Auto-advance editorial carousel (desactivado en Modo Equipo Ligero o reduced-motion)
  useEffect(() => {
    if (slides.length <= 1 || isCarouselPaused) return;
    if (isLightPerformanceMode()) return;
    const prefersReduced =
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (prefersReduced) return;

    const timer = window.setInterval(() => {
      setActiveSlideIdx((prev) => (prev + 1) % slides.length);
    }, 6500);
    return () => window.clearInterval(timer);
  }, [slides.length, isCarouselPaused]);

  const resolveHydratedUser = (
    cleanPin: string,
    serverUser?: { id: string; name: string; roleId: string }
  ): User | undefined => {
    try {
      const raw = localStorage.getItem('gastro_erp_settings_v3');
      const parsed = raw ? JSON.parse(raw) : null;
      const hydratedUsers: User[] = Array.isArray(parsed?.users) ? parsed.users : [];
      let found = hydratedUsers.find((u) => String(u.pin || '').replace(/\D/g, '') === cleanPin);
      if (!found && serverUser?.id) {
        found = hydratedUsers.find((u) => u.id === serverUser.id);
      }
      if (!found && serverUser) {
        found = {
          id: serverUser.id || 'bootstrap',
          name: serverUser.name || 'Super Administrador',
          email: 'admin@gastroerp.com',
          phone: '',
          avatarUrl: '',
          roleId: serverUser.roleId || 'role-admin',
          roleName: 'Super Administrador',
          status: 'active',
          pin: cleanPin,
          branchIds: ['all'],
          createdAt: new Date().toISOString().slice(0, 10),
          lastLogin: 'En línea ahora',
        };
      }
      return found;
    } catch {
      return undefined;
    }
  };

  const proceedAfterServerVerified = (matchedUser: User, extraNote?: string) => {
    if (matchedUser.status === 'suspended') {
      setIsSubmitting(false);
      setErrorMsg(`La cuenta de ${matchedUser.name} se encuentra suspendida.`);
      triggerErrorShake();
      inputRef.current?.focus();
      return;
    }

    // Automatic attendance detection: if not clocked in today, launch mandatory photo + gesture + GPS verification
    const gateCheck = shouldGateLoginByAttendance(matchedUser);

    if (gateCheck.gated) {
      setIsSubmitting(false);
      setPendingUser(matchedUser);
      setTotpReason('attendance_unlock');
      setTotpCode('');
      setTotpError('');
      setPanelMode('photo_checkin');

      logAuditEvent(
        'auth',
        'info',
        'Verificación Automática de Asistencia Solicitada',
        `${matchedUser.name} ingresó sin marcación previa hoy. Se inició verificación con cámara, seña y GPS.`,
        { name: matchedUser.name, role: matchedUser.roleName }
      );
      return;
    }

    const baseNote = hasActiveAttendanceToday(matchedUser.id)
      ? 'Asistencia Diaria Verificada'
      : undefined;
    const combinedNote = [extraNote, baseNote].filter(Boolean).join(' · ') || undefined;
    completeAuthenticatedSession(matchedUser, combinedNote);
  };

  const attemptLogin = async (candidateCode: string) => {
    if (isSubmitting) return;
    const clean = candidateCode.replace(/\D/g, '');
    if (clean.length !== 4 && clean.length !== 6 && clean.length !== 8) {
      setErrorMsg('Ingresa 8 dígitos (DNI / C.E.) o un PIN autorizado de 4 o 6 dígitos.');
      triggerErrorShake();
      inputRef.current?.focus();
      return;
    }

    setIsSubmitting(true);

    // 1. Validación real en servidor primero (cookie HttpOnly + rate limit estricto + 2FA TOTP admin)
    const serverAuth = await authenticateAndHydrateServer(clean);

    if (serverAuth.lockedOut) {
      setIsSubmitting(false);
      setErrorMsg(
        serverAuth.error ||
          'Demasiados intentos fallidos. Acceso bloqueado temporalmente por seguridad.'
      );
      triggerErrorShake();
      inputRef.current?.focus();
      return;
    }

    if (serverAuth.requiresTotp) {
      const candidateUser =
        resolveHydratedUser(clean, serverAuth.user) ||
        users.find((u) => u.pin === clean) || {
          id: serverAuth.user?.id || 'admin',
          name: serverAuth.user?.name || 'Administrador',
          email: '',
          phone: '',
          avatarUrl: '',
          roleId: serverAuth.user?.roleId || 'role-admin',
          roleName: 'Administrador',
          status: 'active',
          pin: clean,
          branchIds: ['all'],
          createdAt: new Date().toISOString().slice(0, 10),
          lastLogin: '',
        };
      setIsSubmitting(false);
      setPendingUser(candidateUser);
      setPendingPin(clean);
      setTotpReason('server_2fa');
      setTotpCode('');
      setTotpError('');
      setPanelMode('totp_unlock');
      return;
    }

    let matchedUser: User | undefined;
    if (serverAuth.ok) {
      matchedUser = resolveHydratedUser(clean, serverAuth.user);
    } else if (!serverAuth.reachable) {
      // Modo offline / desarrollo local sin PHP: respaldo local controlado
      const credResult = verifyLoginCredentials(clean);
      if (credResult.ok && credResult.user) {
        matchedUser = credResult.user;
      } else {
        setIsSubmitting(false);
        setErrorMsg(credResult.error || 'Credencial inválida. Verifica tu documento o PIN.');
        triggerErrorShake();
        inputRef.current?.focus();
        return;
      }
    } else {
      // Servidor accesible pero rechazó la credencial: jamás saltar a localStorage
      setIsSubmitting(false);
      const remainingHint =
        typeof serverAuth.remainingAttempts === 'number' && serverAuth.remainingAttempts <= 2
          ? ` (Te quedan ${serverAuth.remainingAttempts} ${
              serverAuth.remainingAttempts === 1 ? 'intento' : 'intentos'
            })`
          : '';
      setErrorMsg(
        `${serverAuth.error || 'Credencial inválida. Verifica tu documento o PIN.'}${remainingHint}`
      );
      triggerErrorShake();
      inputRef.current?.focus();
      return;
    }

    if (!matchedUser) {
      setIsSubmitting(false);
      setErrorMsg('No se pudo cargar el perfil del colaborador autenticado.');
      triggerErrorShake();
      inputRef.current?.focus();
      return;
    }

    proceedAfterServerVerified(
      matchedUser,
      serverAuth.viaCookie ? 'Sesión HttpOnly Verificada' : undefined
    );
  };

  const handlePhotoCheckInComplete = (result: { branchId: string; evidence: AttendanceEvidence }) => {
    if (!pendingUser) return;
    const clockRes = clockAttendance({
      codeOrUserId: pendingUser.id,
      eventType: 'check_in',
      method: 'photo_gps',
      branchId: result.branchId,
      evidence: result.evidence,
    });

    if (!clockRes.ok) {
      dispatchToast('No se pudo registrar asistencia', clockRes.message, 'error');
      return;
    }

    const authNote =
      result.evidence.gpsStatus === 'in_range'
        ? `Asistencia Verificada · ${result.evidence.detectedBranchName || 'Local'}`
        : `Asistencia con Foto · Alerta GPS`;

    completeAuthenticatedSession(pendingUser, authNote);
  };

  const attemptTotpUnlock = async (candidateTotp: string) => {
    if (!pendingUser || isSubmitting) return;
    const clean = candidateTotp.replace(/\D/g, '');
    if (clean.length !== 6) {
      setTotpError('Ingresa el código vigente de 6 dígitos de Google Authenticator.');
      totpInputRef.current?.focus();
      return;
    }

    setIsSubmitting(true);

    if (totpReason === 'server_2fa') {
      const serverAuth = await authenticateAndHydrateServer(pendingPin || pendingUser.pin, clean);
      setIsSubmitting(false);

      if (serverAuth.lockedOut) {
        setTotpError(serverAuth.error || 'Demasiados intentos fallidos. Acceso bloqueado.');
        triggerErrorShake();
        return;
      }

      if (!serverAuth.ok) {
        setTotpError(serverAuth.error || 'Código 2FA (Google Authenticator) inválido o expirado.');
        triggerErrorShake();
        totpInputRef.current?.focus();
        return;
      }

      const hydrated = resolveHydratedUser(pendingPin || pendingUser.pin, serverAuth.user) || pendingUser;
      proceedAfterServerVerified(hydrated, '2FA Google Authenticator Verificado en Servidor');
      return;
    }

    const verification = await verifyGoogleAuthenticatorUnlock(pendingUser, clean);
    setIsSubmitting(false);

    if (!verification.ok) {
      setTotpError(verification.error || 'Código de Google Authenticator inválido.');
      triggerErrorShake();
      totpInputRef.current?.focus();
      return;
    }

    completeAuthenticatedSession(
      pendingUser,
      verification.matchedSource === 'master'
        ? 'Desbloqueado con Google Authenticator (Supervisión)'
        : 'Desbloqueado con Google Authenticator Personal'
    );
  };

  const updateCodeValue = (nextRaw: string) => {
    const clean = nextRaw.replace(/\D/g, '').slice(0, 8);
    setCode(clean);
    if (errorMsg) setErrorMsg('');

    if (panelMode === 'login' && clean.length === 8) {
      const exactEightMatch = users.find((u) => u.pin === clean && u.status === 'active');
      if (exactEightMatch) {
        void attemptLogin(clean);
      }
    }
  };

  const updateTotpValue = (nextRaw: string) => {
    const clean = nextRaw.replace(/\D/g, '').slice(0, 6);
    setTotpCode(clean);
    if (totpError) setTotpError('');

    if (clean.length === 6) {
      void attemptTotpUnlock(clean);
    }
  };

  const handleDigitPress = (digit: string) => {
    if (isSubmitting) return;
    if (panelMode === 'totp_unlock') {
      if (totpCode.length >= 6) return;
      soundSynth.playKeyTick(customization.toastAudioTheme, false);
      updateTotpValue(totpCode + digit);
      return;
    }

    if (code.length >= 8) return;
    soundSynth.playKeyTick(customization.toastAudioTheme, false);
    updateCodeValue(code + digit);
  };

  const handleBackspace = () => {
    if (isSubmitting) return;
    if (panelMode === 'totp_unlock') {
      if (!totpCode.length) return;
      soundSynth.playKeyTick(customization.toastAudioTheme, true);
      setTotpCode((prev) => prev.slice(0, -1));
      if (totpError) setTotpError('');
      return;
    }

    if (!code.length) return;
    soundSynth.playKeyTick(customization.toastAudioTheme, true);
    setCode((prev) => prev.slice(0, -1));
    if (errorMsg) setErrorMsg('');
  };

  const handleClear = () => {
    if (isSubmitting) return;
    if (panelMode === 'totp_unlock') {
      if (!totpCode.length) return;
      soundSynth.playKeyTick(customization.toastAudioTheme, true);
      setTotpCode('');
      if (totpError) setTotpError('');
      return;
    }

    if (!code.length) return;
    soundSynth.playKeyTick(customization.toastAudioTheme, true);
    setCode('');
    if (errorMsg) setErrorMsg('');
  };

  const handlePrimarySubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (panelMode === 'totp_unlock') {
      void attemptTotpUnlock(totpCode);
    } else {
      void attemptLogin(code);
    }
  };

  const resetToStandardLogin = () => {
    setPanelMode('login');
    setPendingUser(null);
    setCode('');
    setTotpCode('');
    setErrorMsg('');
    setTotpError('');
  };

  const isCenteredMode = customization.loginConfig.layout === 'centered';
  const isCodeReady = code.length === 4 || code.length === 6 || code.length === 8;

  return (
    <div
      className="min-h-dvh w-full flex flex-col lg:flex-row bg-zinc-50 dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100 antialiased relative overflow-x-hidden"
      style={{ fontFamily: customization.fontFamily }}
    >
      {/* Optional Centered Mode Subtle Ambient Backdrop */}
      {isCenteredMode && slides[activeSlideIdx] && (
        <div className="hidden lg:block fixed inset-0 pointer-events-none overflow-hidden">
          <img
            src={slides[activeSlideIdx].imageUrl}
            alt=""
            fetchPriority="high"
            className="w-full h-full object-cover opacity-15 dark:opacity-20 blur-2xl scale-105"
          />
          <div className="absolute inset-0 bg-gradient-to-b from-zinc-50/80 via-zinc-50/70 to-zinc-50/90 dark:from-zinc-950/80 dark:via-zinc-950/75 dark:to-zinc-950/95" />
        </div>
      )}

      {/* LEFT COLUMN (OR CENTERED CARD): MINIMALIST AUTH WORKSPACE */}
      <section
        aria-label="Acceso al sistema"
        className={`relative z-10 flex flex-col justify-between w-full min-h-dvh px-5 py-5 sm:px-8 sm:py-7 erp-mobile-safe-top erp-mobile-safe-bottom ${
          isCenteredMode
            ? 'lg:min-h-0 lg:my-auto lg:mx-auto lg:max-w-[448px] lg:rounded-3xl lg:border lg:border-zinc-200/80 dark:lg:border-zinc-800 bg-white dark:bg-zinc-900 lg:shadow-xl'
            : 'lg:w-[46%] lg:max-w-[560px] lg:min-w-[440px] shrink-0 bg-white dark:bg-zinc-950'
        }`}
      >
        {/* Minimal Top Header — Brand Only */}
        <header className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            {loginBrandIcon ? (
              <img
                src={loginBrandIcon}
                alt={customization.appName}
                className="h-8 w-8 rounded-lg object-contain p-0.5 bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 shrink-0"
              />
            ) : (
              <div
                className="h-8 w-8 rounded-lg flex items-center justify-center font-semibold text-xs shrink-0"
                style={{
                  backgroundColor: customization.primaryColor,
                  color: getAccessibleForeground(customization.primaryColor),
                }}
              >
                {appInitial}
              </div>
            )}
            <span className="text-sm font-semibold tracking-tight text-zinc-950 dark:text-white truncate">
              {customization.appName}
            </span>
          </div>
        </header>

        {/* Centered Focused Form Column */}
        <div
          key={panelMode}
          className="w-full max-w-[368px] mx-auto my-auto py-6 sm:py-8 space-y-6 kh-panel-enter"
        >
          {panelMode === 'photo_checkin' && pendingUser ? (
            /* ============================================================
               AUTOMATIC STEP: MANDATORY PHOTO + LIGHTING + GESTURE + GPS
               ============================================================ */
            <AttendancePhotoCheckInPanel
              user={pendingUser}
              tenants={tenants}
              activeTenant={activeTenant}
              actionColor={actionColor}
              onCancel={resetToStandardLogin}
              onFallbackTotp={() => {
                setTotpCode('');
                setTotpError('');
                setPanelMode('totp_unlock');
              }}
              onComplete={handlePhotoCheckInComplete}
            />
          ) : panelMode === 'totp_unlock' && pendingUser ? (
            /* ============================================================
               SUPERVISOR FALLBACK: GOOGLE AUTHENTICATOR UNLOCK
               ============================================================ */
            <>
              <div className="space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-medium bg-amber-500/10 text-amber-700 dark:text-amber-300 border border-amber-500/20">
                    <ShieldAlert className="h-3.5 w-3.5 shrink-0" strokeWidth={1.75} />
                    <span>Autorización 2FA</span>
                  </span>

                  <button
                    type="button"
                    onClick={resetToStandardLogin}
                    className="inline-flex items-center gap-1 text-xs font-medium text-zinc-500 hover:text-zinc-900 dark:hover:text-white transition-colors whitespace-nowrap shrink-0"
                  >
                    <ArrowLeft className="h-3.5 w-3.5" />
                    <span>Cambiar usuario</span>
                  </button>
                </div>

                {/* User Identity Card */}
                <div className="p-3 rounded-xl bg-zinc-50 dark:bg-zinc-900 border border-zinc-200/80 dark:border-zinc-800 flex items-center gap-3">
                  {pendingUser.avatarUrl ? (
                    <img
                      src={pendingUser.avatarUrl}
                      alt={pendingUser.name}
                      className="h-10 w-10 rounded-full object-cover border border-zinc-200 dark:border-zinc-700 shrink-0"
                    />
                  ) : (
                    <div
                      className="h-10 w-10 rounded-full flex items-center justify-center font-semibold text-xs shrink-0"
                      style={{
                        backgroundColor: customization.primaryColor,
                        color: getAccessibleForeground(customization.primaryColor),
                      }}
                    >
                      {(pendingUser.name || 'U').trim().slice(0, 2).toUpperCase()}
                    </div>
                  )}
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-medium text-zinc-950 dark:text-white truncate">
                      {pendingUser.name}
                    </p>
                    <p className="text-xs text-zinc-500 dark:text-zinc-400 truncate">
                      {pendingUser.roleName} · Sin marcación hoy
                    </p>
                  </div>
                </div>
              </div>

              <form method="POST" onSubmit={handlePrimarySubmit} noValidate className="space-y-4">
                <div className="space-y-2">
                  <label
                    htmlFor={totpInputId}
                    className="text-xs font-medium text-zinc-700 dark:text-zinc-300 flex items-center gap-1.5"
                  >
                    <KeyRound className="h-3.5 w-3.5 text-zinc-400" strokeWidth={1.75} />
                    <span>Código de Google Authenticator</span>
                  </label>
                  <p id={totpHintId} className="text-xs text-zinc-500 dark:text-zinc-400">
                    Ingresa los 6 dígitos temporales para autorizar el ingreso sin foto
                  </p>

                  <div key={`totp-shake-${shakeNonce}`} className={totpError ? 'kh-login-shake' : ''}>
                    <input
                      ref={totpInputRef}
                      type="text"
                      id={totpInputId}
                      name="totp"
                      inputMode={isMobileOrTouch ? 'none' : 'numeric'}
                      readOnly={isMobileOrTouch}
                      tabIndex={isMobileOrTouch ? -1 : 0}
                      autoComplete="off"
                      autoCorrect="off"
                      autoCapitalize="none"
                      spellCheck={false}
                      pattern="\d{6}"
                      maxLength={6}
                      required
                      placeholder="000000"
                      value={totpCode}
                      aria-invalid={Boolean(totpError)}
                      aria-describedby={totpError ? `${totpHintId} ${totpErrorId}` : totpHintId}
                      onFocus={(e) => {
                        if (isMobileOrTouch) e.currentTarget.blur();
                      }}
                      onPaste={(e) => e.preventDefault()}
                      onDrop={(e) => e.preventDefault()}
                      onContextMenu={(e) => e.preventDefault()}
                      onChange={(e) => updateTotpValue(e.target.value)}
                      className={`w-full h-12 px-4 rounded-xl bg-zinc-50 dark:bg-zinc-900 border text-center font-mono text-2xl font-medium tracking-[0.4em] tabular-nums text-zinc-950 dark:text-white placeholder:text-zinc-300 dark:placeholder:text-zinc-700 focus:outline-none transition-colors ${
                        isMobileOrTouch ? 'select-none caret-transparent cursor-default' : ''
                      } ${
                        totpError
                          ? 'border-rose-500 ring-2 ring-rose-500/15'
                          : 'border-zinc-200 dark:border-zinc-800 focus:border-zinc-900 dark:focus:border-zinc-300'
                      }`}
                    />
                  </div>

                  <div role="status" aria-live="polite" className="min-h-[18px]">
                    {totpError && (
                      <p
                        id={totpErrorId}
                        className="text-xs text-rose-600 dark:text-rose-400 flex items-center gap-1.5"
                      >
                        <AlertCircle className="h-3.5 w-3.5 shrink-0" />
                        <span>{totpError}</span>
                      </p>
                    )}
                  </div>
                </div>

                {/* Minimalist Tactile Keypad — Full-width large square keys on mobile */}
                <div
                  role="group"
                  aria-label="Teclado numérico para Google Authenticator"
                  className="grid grid-cols-3 gap-2.5 sm:gap-2 w-full select-none"
                >
                  {KEYPAD_NUMBERS.map((num) => (
                    <button
                      key={num}
                      type="button"
                      onClick={() => handleDigitPress(num)}
                      className="aspect-[1.15/1] sm:aspect-auto sm:h-12 rounded-2xl sm:rounded-xl bg-zinc-50 dark:bg-zinc-900/90 border border-zinc-200/75 dark:border-zinc-800 hover:bg-zinc-100 dark:hover:bg-zinc-800 active:scale-[0.95] touch-manipulation transition-[transform,background-color] duration-100 flex items-center justify-center text-2xl sm:text-lg font-medium tabular-nums text-zinc-900 dark:text-zinc-100"
                    >
                      {num}
                    </button>
                  ))}
                  <button
                    type="button"
                    onClick={handleClear}
                    className="aspect-[1.15/1] sm:aspect-auto sm:h-12 rounded-2xl sm:rounded-xl hover:bg-zinc-100 dark:hover:bg-zinc-900 active:scale-[0.95] touch-manipulation transition-[transform,background-color] duration-100 flex items-center justify-center text-xs font-medium text-zinc-500 dark:text-zinc-400"
                  >
                    Limpiar
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDigitPress('0')}
                    className="aspect-[1.15/1] sm:aspect-auto sm:h-12 rounded-2xl sm:rounded-xl bg-zinc-50 dark:bg-zinc-900/90 border border-zinc-200/75 dark:border-zinc-800 hover:bg-zinc-100 dark:hover:bg-zinc-800 active:scale-[0.95] touch-manipulation transition-[transform,background-color] duration-100 flex items-center justify-center text-2xl sm:text-lg font-medium tabular-nums text-zinc-900 dark:text-zinc-100"
                  >
                    0
                  </button>
                  <button
                    type="button"
                    onClick={handleBackspace}
                    aria-label="Borrar último dígito"
                    className="aspect-[1.15/1] sm:aspect-auto sm:h-12 rounded-2xl sm:rounded-xl hover:bg-zinc-100 dark:hover:bg-zinc-900 active:scale-[0.95] touch-manipulation transition-[transform,background-color] duration-100 flex items-center justify-center text-zinc-500 hover:text-zinc-900 dark:hover:text-white"
                  >
                    <Delete className="h-5 w-5 sm:h-4 sm:w-4" strokeWidth={1.75} />
                  </button>
                </div>

                <div className="grid grid-cols-2 gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => setPanelMode('photo_checkin')}
                    className="h-11 px-3 rounded-xl border border-zinc-200 dark:border-zinc-700 hover:bg-zinc-100 dark:hover:bg-zinc-800 text-xs font-medium text-zinc-700 dark:text-zinc-200 flex items-center justify-center gap-1.5 whitespace-nowrap shrink-0 active:scale-[0.98] transition-colors"
                  >
                    <Camera className="h-4 w-4 text-zinc-500 shrink-0" strokeWidth={1.75} />
                    <span>Usar cámara</span>
                  </button>

                  <button
                    type="submit"
                    disabled={isSubmitting}
                    className="h-11 px-3 rounded-xl text-xs font-medium flex items-center justify-center gap-1.5 hover:opacity-95 active:scale-[0.98] transition-[transform,opacity] duration-150 disabled:opacity-50 whitespace-nowrap shrink-0"
                    style={{ backgroundColor: actionColor, color: actionForeground }}
                  >
                    <span>{isSubmitting ? 'Validando...' : 'Desbloquear'}</span>
                    <ArrowRight className="h-3.5 w-3.5 shrink-0" />
                  </button>
                </div>
              </form>
            </>
          ) : (
            /* ============================================================
               PRIMARY SCREEN: ULTRA-CLEAN DNI / PIN LOGIN
               ============================================================ */
            <>
              <div className="space-y-1">
                <h1 className="text-2xl font-semibold tracking-[-0.025em] text-zinc-950 dark:text-white leading-tight">
                  Iniciar sesión
                </h1>
                <p id={helperTextId} className="text-sm text-zinc-500 dark:text-zinc-400">
                  Ingresa tu DNI de 8 dígitos o PIN de acceso
                </p>
              </div>

              <form onSubmit={handlePrimarySubmit} noValidate className="space-y-4">
                {/* Clean Single-Surface Credential Field */}
                <div className="space-y-2">
                  <div className="flex items-center justify-between text-xs">
                    <label
                      htmlFor={codeInputId}
                      className="font-medium text-zinc-700 dark:text-zinc-300"
                    >
                      Documento o PIN
                    </label>
                    <span className="font-mono text-[11px] tabular-nums text-zinc-400">
                      {code.length}/8
                    </span>
                  </div>

                  <div
                    key={`code-shake-${shakeNonce}`}
                    className={`relative flex items-center rounded-xl bg-zinc-50 dark:bg-zinc-900 border transition-[border-color,box-shadow] duration-150 ${
                      errorMsg
                        ? 'border-rose-500 ring-2 ring-rose-500/15 kh-login-shake'
                        : 'border-zinc-200 dark:border-zinc-800 focus-within:border-zinc-900 dark:focus-within:border-zinc-300 focus-within:bg-white dark:focus-within:bg-zinc-900'
                    }`}
                  >
                    <input
                      ref={inputRef}
                      id={codeInputId}
                      name="accessCode"
                      type={showDigits ? 'text' : 'password'}
                      inputMode={isMobileOrTouch ? 'none' : 'numeric'}
                      readOnly={isMobileOrTouch}
                      tabIndex={isMobileOrTouch ? -1 : 0}
                      autoComplete="off"
                      autoCorrect="off"
                      autoCapitalize="none"
                      spellCheck={false}
                      enterKeyHint="done"
                      maxLength={8}
                      required
                      value={code}
                      placeholder="••••••••"
                      aria-invalid={Boolean(errorMsg)}
                      aria-describedby={errorMsg ? `${helperTextId} ${errorTextId}` : helperTextId}
                      onFocus={(e) => {
                        if (isMobileOrTouch) e.currentTarget.blur();
                      }}
                      onPaste={(e) => e.preventDefault()}
                      onDrop={(e) => e.preventDefault()}
                      onContextMenu={(e) => e.preventDefault()}
                      onChange={(e) => updateCodeValue(e.target.value)}
                      className={`w-full h-12 pl-4 pr-11 bg-transparent font-mono text-xl font-medium tracking-[0.32em] tabular-nums text-zinc-950 dark:text-white placeholder:text-zinc-300 dark:placeholder:text-zinc-700 focus:outline-none ${
                        isMobileOrTouch ? 'select-none caret-transparent cursor-default' : ''
                      }`}
                    />

                    <button
                      type="button"
                      aria-pressed={showDigits}
                      aria-label={showDigits ? 'Ocultar dígitos' : 'Mostrar dígitos'}
                      onClick={() => setShowDigits((prev) => !prev)}
                      className="absolute right-2 h-8 w-8 rounded-lg flex items-center justify-center text-zinc-400 hover:text-zinc-700 dark:hover:text-zinc-200 hover:bg-zinc-200/50 dark:hover:bg-zinc-800 transition-colors"
                    >
                      {showDigits ? (
                        <EyeOff className="h-4 w-4" strokeWidth={1.75} />
                      ) : (
                        <Eye className="h-4 w-4" strokeWidth={1.75} />
                      )}
                    </button>
                  </div>

                  {/* Subtle progress indicator */}
                  <div className="flex items-center gap-1 pt-0.5" aria-hidden="true">
                    {Array.from({ length: 8 }).map((_, idx) => {
                      const filled = idx < code.length;
                      return (
                        <span
                          key={idx}
                          className={`h-1 flex-1 rounded-full transition-colors duration-150 ${
                            filled
                              ? isCodeReady
                                ? 'bg-emerald-500'
                                : 'bg-zinc-900 dark:bg-zinc-200'
                              : 'bg-zinc-200/80 dark:bg-zinc-800'
                          }`}
                        />
                      );
                    })}
                  </div>

                  {/* Accessible feedback line */}
                  <div role="status" aria-live="polite" className="min-h-[18px]">
                    {errorMsg ? (
                      <p
                        id={errorTextId}
                        className="text-xs text-rose-600 dark:text-rose-400 flex items-center gap-1.5"
                      >
                        <AlertCircle className="h-3.5 w-3.5 shrink-0" />
                        <span>{errorMsg}</span>
                      </p>
                    ) : isCodeReady ? (
                      <p className="text-xs text-emerald-600 dark:text-emerald-400 flex items-center gap-1.5 tabular-nums">
                        <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
                        <span>Código de {code.length} dígitos listo</span>
                      </p>
                    ) : null}
                  </div>
                </div>

                {/* Minimalist Tactile Numeric Keypad — Full-width large square keys on mobile */}
                <div
                  role="group"
                  aria-label="Teclado numérico táctil"
                  className="grid grid-cols-3 gap-2.5 sm:gap-2 w-full select-none"
                >
                  {KEYPAD_NUMBERS.map((num) => (
                    <button
                      key={num}
                      type="button"
                      onClick={() => handleDigitPress(num)}
                      className="aspect-[1.15/1] sm:aspect-auto sm:h-[52px] rounded-2xl sm:rounded-xl bg-zinc-50 dark:bg-zinc-900/90 border border-zinc-200/75 dark:border-zinc-800 hover:bg-zinc-100 dark:hover:bg-zinc-800 hover:border-zinc-300 dark:hover:border-zinc-700 active:scale-[0.95] touch-manipulation transition-[transform,background-color,border-color] duration-100 flex items-center justify-center text-2xl sm:text-lg font-medium tabular-nums text-zinc-900 dark:text-zinc-100"
                    >
                      {num}
                    </button>
                  ))}

                  <button
                    type="button"
                    onClick={handleClear}
                    aria-label="Borrar todos los dígitos"
                    className="aspect-[1.15/1] sm:aspect-auto sm:h-[52px] rounded-2xl sm:rounded-xl hover:bg-zinc-100 dark:hover:bg-zinc-900 active:scale-[0.95] touch-manipulation transition-[transform,background-color] duration-100 flex items-center justify-center text-xs font-medium text-zinc-500 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-200"
                  >
                    Limpiar
                  </button>

                  <button
                    type="button"
                    onClick={() => handleDigitPress('0')}
                    className="aspect-[1.15/1] sm:aspect-auto sm:h-[52px] rounded-2xl sm:rounded-xl bg-zinc-50 dark:bg-zinc-900/90 border border-zinc-200/75 dark:border-zinc-800 hover:bg-zinc-100 dark:hover:bg-zinc-800 hover:border-zinc-300 dark:hover:border-zinc-700 active:scale-[0.95] touch-manipulation transition-[transform,background-color,border-color] duration-100 flex items-center justify-center text-2xl sm:text-lg font-medium tabular-nums text-zinc-900 dark:text-zinc-100"
                  >
                    0
                  </button>

                  <button
                    type="button"
                    onClick={handleBackspace}
                    aria-label="Borrar último dígito"
                    className="aspect-[1.15/1] sm:aspect-auto sm:h-[52px] rounded-2xl sm:rounded-xl hover:bg-zinc-100 dark:hover:bg-zinc-900 active:scale-[0.95] touch-manipulation transition-[transform,background-color] duration-100 flex items-center justify-center text-zinc-500 hover:text-zinc-900 dark:hover:text-white"
                  >
                    <Delete className="h-5 w-5 sm:h-4 sm:w-4" strokeWidth={1.75} />
                  </button>
                </div>

                <button
                  type="submit"
                  disabled={isSubmitting}
                  className="w-full h-11 sm:h-12 px-5 rounded-xl text-sm font-medium flex items-center justify-center gap-2 hover:opacity-95 active:scale-[0.98] touch-manipulation transition-[transform,opacity] duration-150 disabled:opacity-55 whitespace-nowrap"
                  style={{ backgroundColor: actionColor, color: actionForeground }}
                >
                  <span>{isSubmitting ? 'Verificando acceso...' : 'Continuar'}</span>
                  <ArrowRight className="h-4 w-4 shrink-0" strokeWidth={1.75} />
                </button>
              </form>
            </>
          )}
        </div>

        {/* Bottom spacer for optical vertical centering */}
        <div className="h-2" aria-hidden="true" />
      </section>

      {/* RIGHT COLUMN: FRAMED EDITORIAL PHOTOGRAPHY STAGE (Desktop lg+) */}
      {!isCenteredMode && (
        <aside
          aria-label="Presentación corporativa"
          onMouseEnter={() => setIsCarouselPaused(true)}
          onMouseLeave={() => setIsCarouselPaused(false)}
          onFocus={() => setIsCarouselPaused(true)}
          onBlur={() => setIsCarouselPaused(false)}
          className="hidden lg:flex flex-1 min-h-dvh p-3 xl:p-4 bg-white dark:bg-zinc-950 select-none"
        >
          <div className="relative w-full h-full rounded-[24px] overflow-hidden bg-zinc-950 flex flex-col justify-between">
            {slides.length > 0 ? (
              slides.map((slide, idx) => {
                const isCurrent = idx === activeSlideIdx;
                return (
                  <div
                    key={slide.id}
                    aria-hidden={!isCurrent}
                    className={`absolute inset-0 transition-opacity duration-700 ease-out ${
                      isCurrent ? 'opacity-100 z-10' : 'opacity-0 z-0 pointer-events-none'
                    }`}
                  >
                    <img
                      src={slide.imageUrl}
                      alt={slide.title}
                      fetchPriority={idx === 0 ? 'high' : 'low'}
                      loading={idx === 0 ? undefined : 'lazy'}
                      className="w-full h-full object-cover"
                    />
                    <div className="absolute inset-0 bg-gradient-to-t from-black/85 via-black/25 to-black/15" />
                  </div>
                );
              })
            ) : (
              <div className="absolute inset-0 bg-zinc-900" />
            )}

            {/* Top Minimal Status Pill */}
            <div className="relative z-20 p-7 xl:p-9 flex items-center justify-between">
              <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-full bg-black/35 backdrop-blur-md border border-white/15 text-xs font-medium text-white/95 max-w-sm">
                <span className="h-1.5 w-1.5 rounded-full bg-emerald-400 shrink-0" />
                <span className="truncate">
                  {companyInfo.legalName || customization.appName} · {branchCountLabel}
                </span>
              </div>
            </div>

            {/* Bottom Editorial Copy */}
            <div className="relative z-20 p-7 xl:p-10 space-y-6">
              {slides[activeSlideIdx] ? (
                <div key={slides[activeSlideIdx].id} className="max-w-lg space-y-2.5 kh-panel-enter">
                  <p className="text-xs font-medium text-white/75">
                    {customization.slogan || 'Operación gastronómica en tiempo real'}
                  </p>
                  <h2 className="text-3xl xl:text-[36px] font-semibold tracking-[-0.025em] text-white leading-[1.12]">
                    {slides[activeSlideIdx].title}
                  </h2>
                  <p className="text-sm xl:text-[15px] text-white/80 leading-relaxed">
                    {slides[activeSlideIdx].subtitle}
                  </p>
                </div>
              ) : (
                <div className="max-w-lg space-y-2">
                  <h2 className="text-3xl font-semibold tracking-[-0.025em] text-white">
                    {customization.appName}
                  </h2>
                  <p className="text-sm text-white/75">
                    {customization.slogan || 'Operación gastronómica multisucursal en tiempo real'}
                  </p>
                </div>
              )}

              {slides.length > 1 && (
                <div className="flex items-center justify-between gap-6 pt-2 border-t border-white/15">
                  <div className="flex items-center gap-2 flex-1 max-w-[180px]">
                    {slides.map((s, idx) => {
                      const active = idx === activeSlideIdx;
                      return (
                        <button
                          key={s.id}
                          type="button"
                          onClick={() => setActiveSlideIdx(idx)}
                          aria-label={`Diapositiva ${idx + 1}: ${s.title}`}
                          aria-current={active ? 'true' : undefined}
                          className="py-2 flex-1 focus-visible:outline focus-visible:outline-2 focus-visible:outline-white rounded"
                        >
                          <span
                            className={`block h-1 rounded-full transition-[background-color,opacity] duration-200 ${
                              active ? 'bg-white opacity-100' : 'bg-white/30 hover:bg-white/55'
                            }`}
                          />
                        </button>
                      );
                    })}
                  </div>

                  <div className="flex items-center gap-2">
                    <span className="text-xs font-mono tabular-nums text-white/70 mr-1">
                      {String(activeSlideIdx + 1).padStart(2, '0')} /{' '}
                      {String(slides.length).padStart(2, '0')}
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        setActiveSlideIdx((prev) => (prev - 1 + slides.length) % slides.length)
                      }
                      aria-label="Diapositiva anterior"
                      className="h-8 w-8 rounded-full bg-white/10 hover:bg-white/20 border border-white/15 backdrop-blur-md flex items-center justify-center text-white active:scale-[0.95] transition-[transform,background-color] duration-150"
                    >
                      <ChevronLeft className="h-4 w-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setActiveSlideIdx((prev) => (prev + 1) % slides.length)}
                      aria-label="Siguiente diapositiva"
                      className="h-8 w-8 rounded-full bg-white/10 hover:bg-white/20 border border-white/15 backdrop-blur-md flex items-center justify-center text-white active:scale-[0.95] transition-[transform,background-color] duration-150"
                    >
                      <ChevronRight className="h-4 w-4" />
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>
        </aside>
      )}

      {/* Global Overlays so Toasts and Custom Modals render on Login too */}
      <ToastContainer scope="admin" />
      <SystemNoticeModal />
    </div>
  );
};
