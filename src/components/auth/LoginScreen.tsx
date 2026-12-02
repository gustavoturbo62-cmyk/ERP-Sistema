import React, { useState, useEffect, useRef, useId } from 'react';
import { useSettings } from '../../context/SettingsContext';
import { useHR } from '../../context/HRContext';
import { User } from '../../types/settings';
import { AttendanceEventType } from '../../types/hr';
import { soundSynth } from '../../utils/audio';
import { getAccessibleForeground } from '../../utils/themeTokens';
import {
  authenticateAndHydrateServer,
  authenticateServer,
  getServerToken,
  hasUnhydratedSettingsUsers,
} from '../../utils/diskPersistence';
import { ToastContainer } from '../common/ToastContainer';
import { SystemNoticeModal } from '../common/SystemNoticeModal';
import {
  Delete,
  Eye,
  EyeOff,
  ArrowRight,
  ArrowLeft,
  Store,
  Sun,
  Moon,
  ChevronLeft,
  ChevronRight,
  Fingerprint,
  CheckCircle2,
  AlertCircle,
  ShieldAlert,
  KeyRound,
  Clock,
} from 'lucide-react';

const KEYPAD_NUMBERS = ['1', '2', '3', '4', '5', '6', '7', '8', '9'] as const;

type LoginPanelMode = 'login' | 'totp_unlock' | 'attendance_kiosk';

const EVENT_OPTIONS: Array<{ id: AttendanceEventType; label: string }> = [
  { id: 'check_in', label: 'Entrada' },
  { id: 'break_start', label: 'Refrigerio' },
  { id: 'break_end', label: 'Retorno' },
  { id: 'check_out', label: 'Salida' },
];

export const LoginScreen: React.FC<{ onNavigateToStore?: () => void }> = ({ onNavigateToStore }) => {
  const {
    customization,
    updateCustomization,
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
    securityPolicy,
  } = useHR();

  const [panelMode, setPanelMode] = useState<LoginPanelMode>('login');
  const [code, setCode] = useState('');
  const [showDigits, setShowDigits] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [successMsg, setSuccessMsg] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [shakeNonce, setShakeNonce] = useState(0);

  const triggerErrorShake = () => setShakeNonce((n) => n + 1);

  // Attendance Gate & Google Authenticator Unlock State
  const [pendingUser, setPendingUser] = useState<User | null>(null);
  const [totpCode, setTotpCode] = useState('');
  const [totpError, setTotpError] = useState('');

  // Store Biometric / Attendance Kiosk State
  const [kioskEvent, setKioskEvent] = useState<AttendanceEventType>('check_in');
  const [kioskBranchId, setKioskBranchId] = useState<string>(activeTenant.id);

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
  const activeLogo = isDarkResolved
    ? customization.logoDark || customization.logoLight
    : customization.logoLight || customization.logoDark;
  const actionColor = customization.loginConfig.buttonColor || customization.primaryColor;
  const actionForeground = getAccessibleForeground(actionColor);
  const appInitial = (customization.appName || 'K').trim().slice(0, 1).toUpperCase();
  const branchCountLabel =
    tenants.length === 1 ? '1 sucursal' : `${tenants.length} sucursales`;
  const taxIdClean = String(companyInfo.taxId || '').trim();

  // Keep active input focused on desktop mount / mode switch
  useEffect(() => {
    if (typeof window !== 'undefined' && window.matchMedia('(pointer: fine)').matches) {
      if (panelMode === 'totp_unlock') {
        totpInputRef.current?.focus();
      } else {
        inputRef.current?.focus();
      }
    }
  }, [panelMode]);

  // Auto-advance full-width right carousel
  useEffect(() => {
    if (slides.length <= 1 || isCarouselPaused) return;
    const prefersReduced =
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (prefersReduced) return;

    const timer = window.setInterval(() => {
      setActiveSlideIdx(prev => (prev + 1) % slides.length);
    }, 6500);
    return () => window.clearInterval(timer);
  }, [slides.length, isCarouselPaused]);

  const attemptLogin = async (candidateCode: string) => {
    if (isSubmitting) return;
    const clean = candidateCode.replace(/\D/g, '');
    if (clean.length !== 4 && clean.length !== 6 && clean.length !== 8) {
      setErrorMsg('Ingresa 8 dígitos (DNI / C.E.), o un código autorizado de 6 o 4 dígitos.');
      triggerErrorShake();
      inputRef.current?.focus();
      return;
    }

    setIsSubmitting(true);
    let matchedUser: User | undefined;
    const needsServerHydration = hasUnhydratedSettingsUsers() || !getServerToken();
    const credResult = verifyLoginCredentials(clean);

    // En modo incógnito / dispositivo nuevo (o sin token/usuarios reales hidratados),
    // autenticar e hidratar primero desde MySQL para obtener el perfil real (foto, nombre, PIN, rol).
    if (needsServerHydration || !credResult.ok || !credResult.user) {
      const serverAuth = await authenticateAndHydrateServer(clean);
      if (serverAuth.ok) {
        try {
          const raw = localStorage.getItem('gastro_erp_settings_v3');
          const parsed = raw ? JSON.parse(raw) : null;
          const hydratedUsers: User[] = Array.isArray(parsed?.users) ? parsed.users : [];
          matchedUser = hydratedUsers.find(u => String(u.pin || '').replace(/\D/g, '') === clean);
          if (!matchedUser && serverAuth.user?.id) {
            matchedUser = hydratedUsers.find(u => u.id === serverAuth.user?.id);
          }
          if (!matchedUser && serverAuth.user) {
            matchedUser = {
              id: serverAuth.user.id || 'bootstrap',
              name: serverAuth.user.name || 'Super Administrador',
              email: 'admin@gastroerp.com',
              phone: '',
              avatarUrl: '',
              roleId: serverAuth.user.roleId || 'role-admin',
              roleName: 'Super Administrador',
              status: 'active',
              pin: clean,
              branchIds: ['all'],
              createdAt: new Date().toISOString().slice(0, 10),
              lastLogin: 'En línea ahora',
            };
          }
        } catch {
          // ignore parse error
        }
      } else if (credResult.ok && credResult.user) {
        // Fallback offline / desarrollo local sin backend PHP
        matchedUser = credResult.user;
      }
    } else {
      matchedUser = credResult.user;
    }

    if (!matchedUser) {
      setIsSubmitting(false);
      setErrorMsg(credResult.error || 'Credencial inválida.');
      triggerErrorShake();
      inputRef.current?.focus();
      return;
    }

    // Validación local correcta con usuarios ya hidratados: asegurar token vigente en el servidor.
    if (!needsServerHydration && credResult.ok && credResult.user && !getServerToken()) {
      const serverOk = await authenticateServer(clean, true);
      if (!serverOk) {
        dispatchToast(
          'Usuario sin sincronizar',
          'Este PIN no está registrado en el servidor: tus cambios solo se guardarán en este equipo. Pide a otro administrador que edite o vuelva a crear tu usuario.',
          'warning'
        );
      }
    }

    if (matchedUser.status === 'suspended') {
      setIsSubmitting(false);
      setErrorMsg(`La cuenta de ${matchedUser.name} se encuentra temporalmente suspendida.`);
      triggerErrorShake();
      inputRef.current?.focus();
      return;
    }

    const gateCheck = shouldGateLoginByAttendance(matchedUser);

    if (gateCheck.gated) {
      setIsSubmitting(false);
      setPendingUser(matchedUser);
      setTotpCode('');
      setTotpError('');
      setPanelMode('totp_unlock');

      if (
        matchedUser.branchIds &&
        !matchedUser.branchIds.includes('all') &&
        matchedUser.branchIds[0]
      ) {
        setKioskBranchId(matchedUser.branchIds[0]);
      }

      logAuditEvent(
        'auth',
        'warning',
        'Acceso Retenido: Sin Asistencia Registrada',
        `${matchedUser.name} intentó iniciar sesión sin marcación biométrica ni de asistencia hoy. Se solicitó desbloqueo por Google Authenticator.`,
        { name: matchedUser.name, role: matchedUser.roleName }
      );
      return;
    }

    completeAuthenticatedSession(
      matchedUser,
      hasActiveAttendanceToday(matchedUser.id) ? 'Asistencia Diaria Verificada' : undefined
    );
  };

  const attemptKioskClock = (candidateCode: string, method: 'dni_pin' | 'biometric') => {
    const clean = candidateCode.replace(/\D/g, '');
    if (clean.length !== 4 && clean.length !== 6 && clean.length !== 8) {
      setErrorMsg('Ingresa tu DNI (8 dígitos) o código asignado (6 o 4 dígitos) para marcar.');
      inputRef.current?.focus();
      return;
    }

    const res = clockAttendance({
      codeOrUserId: clean,
      eventType: kioskEvent,
      method,
      branchId: kioskBranchId,
    });

    if (!res.ok) {
      setSuccessMsg('');
      setErrorMsg(res.message);
      triggerErrorShake();
      return;
    }

    setErrorMsg('');
    setSuccessMsg(res.message);
    setCode('');

    // If user came from Attendance Gate and just clocked in, let them proceed right into Login
    if (pendingUser && pendingUser.pin === clean && kioskEvent === 'check_in') {
      completeAuthenticatedSession(
        pendingUser,
        method === 'biometric' ? 'Entrada Biométrica Registrada' : 'Entrada en Reloj Registrada'
      );
    }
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
    if (successMsg) setSuccessMsg('');

    if (panelMode === 'login' && clean.length === 8) {
      const exactEightMatch = users.find(u => u.pin === clean && u.status === 'active');
      if (exactEightMatch) {
        attemptLogin(clean);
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
      setTotpCode(prev => prev.slice(0, -1));
      if (totpError) setTotpError('');
      return;
    }

    if (!code.length) return;
    soundSynth.playKeyTick(customization.toastAudioTheme, true);
    setCode(prev => prev.slice(0, -1));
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
    } else if (panelMode === 'attendance_kiosk') {
      attemptKioskClock(code, 'dni_pin');
    } else {
      attemptLogin(code);
    }
  };

  const resetToStandardLogin = () => {
    setPanelMode('login');
    setPendingUser(null);
    setCode('');
    setTotpCode('');
    setErrorMsg('');
    setTotpError('');
    setSuccessMsg('');
  };

  const isCenteredMode = customization.loginConfig.layout === 'centered';

  return (
    <div
      className="min-h-dvh w-full flex flex-col lg:flex-row erp-shell-surface text-erp-text antialiased selection:bg-brand-500 selection:text-brand-foreground relative overflow-x-hidden"
      style={{ fontFamily: customization.fontFamily }}
    >
      {/* Optional Centered Mode Ambient Background (Desktop only) */}
      {isCenteredMode && slides[activeSlideIdx] && (
        <div className="hidden lg:block fixed inset-0 pointer-events-none overflow-hidden">
          <img
            src={slides[activeSlideIdx].imageUrl}
            alt=""
            fetchPriority="high"
            className="w-full h-full object-cover opacity-20 dark:opacity-25 blur-xl scale-105"
          />
          <div className="absolute inset-0 bg-gradient-to-t from-black/60 via-transparent to-black/40" />
        </div>
      )}

      {/* LEFT COLUMN (OR CENTERED PANEL): TACTILE NUMERIC ACCESS + ATTENDANCE / TOTP GATE */}
      <section
        aria-label="Acceso numérico y validación de asistencia"
        className={`relative z-10 flex flex-col justify-between w-full min-h-dvh px-5 py-5 sm:px-8 sm:py-7 erp-mobile-safe-top erp-mobile-safe-bottom ${
          isCenteredMode
            ? 'lg:min-h-0 lg:my-auto lg:mx-auto lg:max-w-[480px] lg:rounded-3xl lg:border lg:border-erp-border lg:shadow-xl dark:lg:shadow-none erp-canvas-surface'
            : 'lg:w-[468px] xl:w-[504px] 2xl:w-[532px] shrink-0 erp-canvas-surface lg:border-r lg:border-erp-border'
        } ${
          customization.loginConfig.glassmorphism && isCenteredMode
            ? 'lg:backdrop-blur-2xl lg:bg-white/92 dark:lg:bg-[#111114]/92'
            : ''
        }`}
      >
        {/* Top Brand, Store Attendance Kiosk Toggle & Theme Bar */}
        <header className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            {activeLogo ? (
              <img
                src={activeLogo}
                alt={customization.appName}
                className="h-9 w-9 rounded-xl object-cover border border-erp-border shrink-0"
              />
            ) : (
              <div
                className="h-9 w-9 rounded-xl flex items-center justify-center font-semibold text-sm shrink-0"
                style={{
                  backgroundColor: customization.primaryColor,
                  color: getAccessibleForeground(customization.primaryColor),
                }}
              >
                {appInitial}
              </div>
            )}
            <div className="min-w-0">
              <span className="text-sm font-semibold tracking-tight text-erp-text truncate block leading-snug">
                {customization.appName}
              </span>
              <span className="text-xs text-erp-muted flex items-center gap-1.5 min-w-0 tabular-nums">
                <Store className="h-3.5 w-3.5 shrink-0 text-erp-muted" />
                <span className="truncate">
                  {branchCountLabel}
                  {taxIdClean ? ` · RUC ${taxIdClean}` : ''}
                </span>
              </span>
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => {
                if (panelMode === 'attendance_kiosk') {
                  resetToStandardLogin();
                } else {
                  setPanelMode('attendance_kiosk');
                  setErrorMsg('');
                  setSuccessMsg('');
                }
              }}
              aria-pressed={panelMode === 'attendance_kiosk'}
              title="Abrir reloj biométrico y marcador de asistencia"
              className={`h-9 px-3 rounded-xl text-xs font-medium flex items-center gap-1.5 touch-manipulation transition-[transform,background-color,border-color,color] duration-150 ease-[cubic-bezier(0.23,1,0.32,1)] active:scale-[0.97] whitespace-nowrap shrink-0 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 ${
                panelMode === 'attendance_kiosk'
                  ? 'saas-option-active'
                  : 'saas-subcard text-erp-text hover:border-erp-border-strong'
              }`}
            >
              <Clock className="h-3.5 w-3.5 shrink-0 text-erp-muted" />
              <span className="hidden sm:inline">
                {panelMode === 'attendance_kiosk' ? 'Acceso' : 'Asistencia'}
              </span>
            </button>

            <button
              type="button"
              onClick={() =>
                updateCustomization({ themePreference: isDarkResolved ? 'light' : 'dark' })
              }
              aria-label={isDarkResolved ? 'Cambiar a modo claro' : 'Cambiar a modo oscuro'}
              className="h-9 w-9 rounded-xl saas-subcard flex items-center justify-center text-erp-muted hover:text-erp-text hover:border-erp-border-strong touch-manipulation active:scale-[0.96] transition-[transform,background-color,border-color,color] duration-150 ease-[cubic-bezier(0.23,1,0.32,1)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 shrink-0"
            >
              {isDarkResolved ? (
                <Sun className="h-4 w-4" />
              ) : (
                <Moon className="h-4 w-4" />
              )}
            </button>

            {onNavigateToStore && (
              <button
                type="button"
                onClick={onNavigateToStore}
                title="Volver a la tienda virtual de clientes"
                className="h-9 px-3 rounded-xl saas-subcard text-xs font-medium flex items-center gap-1.5 text-erp-muted hover:text-erp-text hover:border-erp-border-strong touch-manipulation active:scale-[0.97] transition-[transform,background-color,border-color,color] duration-150 ease-[cubic-bezier(0.23,1,0.32,1)] whitespace-nowrap shrink-0 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2"
              >
                <ArrowLeft className="h-3.5 w-3.5 shrink-0" />
                <span className="hidden sm:inline">Tienda</span>
              </button>
            )}
          </div>
        </header>

        {/* Main Keypad Container */}
        <div
          key={panelMode}
          className="w-full max-w-[408px] mx-auto my-auto py-6 sm:py-8 space-y-5 kh-panel-enter"
        >
          {panelMode === 'totp_unlock' && pendingUser ? (
            /* ============================================================
               MODE 2: ATTENDANCE GATE + GOOGLE AUTHENTICATOR UNLOCK
               ============================================================ */
            <>
              <div className="space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-medium bg-amber-500/12 text-amber-700 dark:text-amber-300 border border-amber-500/25">
                    <ShieldAlert className="h-3.5 w-3.5 shrink-0" />
                    Asistencia sin registrar
                  </span>

                  <button
                    type="button"
                    onClick={resetToStandardLogin}
                    className="inline-flex items-center gap-1 text-xs font-medium text-erp-muted hover:text-erp-text transition-colors whitespace-nowrap shrink-0"
                  >
                    <ArrowLeft className="h-3.5 w-3.5" />
                    Cambiar usuario
                  </button>
                </div>

                {/* Collaborator Identity Summary */}
                <div className="p-3 rounded-2xl saas-subcard flex items-center gap-3">
                  {pendingUser.avatarUrl ? (
                    <img
                      src={pendingUser.avatarUrl}
                      alt={pendingUser.name}
                      className="h-11 w-11 rounded-full object-cover ring-1 ring-erp-border-strong shrink-0"
                    />
                  ) : (
                    <div
                      className="h-11 w-11 rounded-full flex items-center justify-center font-semibold text-sm shrink-0"
                      style={{
                        backgroundColor: customization.primaryColor,
                        color: getAccessibleForeground(customization.primaryColor),
                      }}
                    >
                      {(pendingUser.name || 'U').trim().slice(0, 2).toUpperCase()}
                    </div>
                  )}
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-semibold text-erp-text truncate">
                      {pendingUser.name}
                    </p>
                    <p className="text-xs text-erp-muted truncate">
                      {pendingUser.roleName} · Sin marcación hoy
                    </p>
                  </div>
                </div>
              </div>

              <form method="POST" onSubmit={handlePrimarySubmit} noValidate className="space-y-4">
                <div className="space-y-2">
                  <label
                    htmlFor={totpInputId}
                    className="text-xs font-medium text-erp-text flex items-center gap-1.5"
                  >
                    <KeyRound className="h-3.5 w-3.5 text-erp-muted" />
                    Código de Google Authenticator
                  </label>

                  <p id={totpHintId} className="text-xs text-erp-muted leading-relaxed">
                    Ingresa los 6 dígitos temporales para autorizar el ingreso sin marcación previa
                  </p>

                  <div key={`totp-shake-${shakeNonce}`} className={totpError ? 'kh-login-shake' : ''}>
                    <input
                      ref={totpInputRef}
                      type="text"
                      id={totpInputId}
                      name="totp"
                      inputMode="numeric"
                      autoComplete="one-time-code"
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
                      onChange={e => updateTotpValue(e.target.value)}
                      className={`w-full min-h-[54px] px-4 py-2.5 rounded-2xl text-center font-mono text-2xl font-semibold tracking-[0.34em] tabular-nums saas-input ${
                        totpError
                          ? 'border-rose-500 dark:border-rose-500 ring-2 ring-rose-500/20'
                          : ''
                      }`}
                    />
                  </div>

                  <div role="status" aria-live="polite" className="min-h-[20px]">
                    {totpError ? (
                      <p
                        id={totpErrorId}
                        className="text-xs font-medium text-rose-600 dark:text-rose-400 flex items-center gap-1.5"
                      >
                        <AlertCircle className="h-3.5 w-3.5 shrink-0" />
                        <span>{totpError}</span>
                      </p>
                    ) : null}
                  </div>
                </div>

                {/* Tactile Numeric Keypad */}
                <div
                  role="group"
                  aria-label="Teclado numérico para Google Authenticator"
                  className="grid grid-cols-3 gap-2 select-none"
                >
                  {KEYPAD_NUMBERS.map(num => (
                    <button
                      key={num}
                      type="button"
                      onClick={() => handleDigitPress(num)}
                      className="min-h-[52px] sm:min-h-[56px] rounded-xl saas-card hover:bg-erp-subcard hover:border-erp-border-strong active:scale-[0.96] touch-manipulation transition-[transform,background-color,border-color] duration-100 ease-[cubic-bezier(0.23,1,0.32,1)] flex items-center justify-center text-xl font-semibold tabular-nums text-erp-text shadow-xs dark:shadow-none focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2"
                    >
                      {num}
                    </button>
                  ))}
                  <button
                    type="button"
                    onClick={handleClear}
                    className="min-h-[52px] sm:min-h-[56px] rounded-xl saas-subcard hover:bg-rose-500/10 hover:text-rose-600 dark:hover:text-rose-400 active:scale-[0.96] touch-manipulation transition-[transform,background-color,border-color,color] duration-100 ease-[cubic-bezier(0.23,1,0.32,1)] flex items-center justify-center text-xs font-medium text-erp-muted focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2"
                  >
                    Limpiar
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDigitPress('0')}
                    className="min-h-[52px] sm:min-h-[56px] rounded-xl saas-card hover:bg-erp-subcard hover:border-erp-border-strong active:scale-[0.96] touch-manipulation transition-[transform,background-color,border-color] duration-100 ease-[cubic-bezier(0.23,1,0.32,1)] flex items-center justify-center text-xl font-semibold tabular-nums text-erp-text shadow-xs dark:shadow-none focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2"
                  >
                    0
                  </button>
                  <button
                    type="button"
                    onClick={handleBackspace}
                    aria-label="Borrar último dígito"
                    className="min-h-[52px] sm:min-h-[56px] rounded-xl saas-subcard hover:bg-erp-card hover:border-erp-border-strong active:scale-[0.96] touch-manipulation transition-[transform,background-color,border-color,color] duration-100 ease-[cubic-bezier(0.23,1,0.32,1)] flex items-center justify-center text-erp-muted hover:text-erp-text focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2"
                  >
                    <Delete className="h-5 w-5" />
                  </button>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-1">
                  <button
                    type="button"
                    onClick={() => {
                      setCode(pendingUser.pin);
                      setKioskEvent('check_in');
                      setPanelMode('attendance_kiosk');
                    }}
                    className="min-h-[48px] px-4 rounded-xl text-xs font-semibold saas-btn-secondary flex items-center justify-center gap-1.5 whitespace-nowrap shrink-0 touch-manipulation active:scale-[0.97] transition-[transform,background-color,border-color] duration-150"
                  >
                    <Fingerprint className="h-4 w-4 shrink-0 text-erp-muted" />
                    Marcar asistencia
                  </button>

                  <button
                    type="submit"
                    disabled={isSubmitting}
                    className="min-h-[48px] px-4 rounded-xl text-xs sm:text-sm font-semibold shadow-sm dark:shadow-none flex items-center justify-center gap-1.5 hover:brightness-95 active:scale-[0.97] touch-manipulation transition-[transform,filter,opacity] duration-150 ease-[cubic-bezier(0.23,1,0.32,1)] disabled:opacity-60 whitespace-nowrap shrink-0"
                    style={{ backgroundColor: actionColor, color: actionForeground }}
                  >
                    <KeyRound className="h-4 w-4 shrink-0" />
                    <span>{isSubmitting ? 'Validando...' : 'Desbloquear acceso'}</span>
                  </button>
                </div>
              </form>
            </>
          ) : (
            /* ============================================================
               MODE 1 (STANDARD LOGIN) & MODE 3 (STORE ATTENDANCE KIOSK)
               ============================================================ */
            <>
              <div className="space-y-1.5">
                {panelMode === 'attendance_kiosk' && (
                  <p className="text-xs font-medium text-erp-muted flex items-center gap-1.5">
                    <Fingerprint className="h-3.5 w-3.5 shrink-0" style={{ color: customization.primaryColor }} />
                    <span className="truncate">{securityPolicy.biometricDeviceName}</span>
                  </p>
                )}
                <h1 className="text-2xl font-semibold tracking-[-0.02em] text-erp-text leading-tight">
                  {panelMode === 'attendance_kiosk'
                    ? 'Reloj de asistencia'
                    : 'Ingresa tu documento o PIN'}
                </h1>
                <p id={helperTextId} className="text-sm text-erp-muted leading-relaxed">
                  {panelMode === 'attendance_kiosk'
                    ? 'Marca con tu DNI de 8 dígitos o huella biométrica antes de iniciar turno'
                    : 'DNI o C.E. de 8 dígitos, o código de 6 o 4 dígitos'}
                </p>
              </div>

              {panelMode === 'attendance_kiosk' && (
                <div className="p-3 rounded-2xl saas-subcard space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-medium text-erp-muted">
                      Sede de marcación
                    </span>
                    <select
                      aria-label="Seleccionar sucursal de marcación"
                      value={kioskBranchId}
                      onChange={e => setKioskBranchId(e.target.value)}
                      className="text-xs font-semibold bg-transparent text-erp-text focus:outline-none cursor-pointer max-w-[200px] truncate"
                    >
                      {tenants.map(t => (
                        <option
                          key={t.id}
                          value={t.id}
                          className="bg-white dark:bg-zinc-900 text-zinc-900 dark:text-zinc-100"
                        >
                          {t.name.replace('Gastro - ', '')}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="grid grid-cols-4 gap-1.5">
                    {EVENT_OPTIONS.map(opt => (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => setKioskEvent(opt.id)}
                        className={`px-2 py-2 rounded-xl text-xs font-medium touch-manipulation active:scale-[0.97] transition-[transform,background-color,border-color,color] duration-150 whitespace-nowrap ${
                          kioskEvent === opt.id ? 'saas-option-active' : 'saas-option'
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              <form onSubmit={handlePrimarySubmit} noValidate className="space-y-4">
                <div className="space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 min-w-0">
                      <label
                        htmlFor={codeInputId}
                        className="text-xs font-medium text-erp-text"
                      >
                        Credencial numérica
                      </label>
                      <span className="text-xs font-mono tabular-nums text-erp-muted">
                        {code.length}/8
                      </span>
                    </div>

                    <button
                      type="button"
                      aria-pressed={showDigits}
                      onClick={() => setShowDigits(prev => !prev)}
                      className="inline-flex items-center gap-1.5 px-2 py-1 rounded-lg text-xs font-medium text-erp-muted hover:text-erp-text hover:bg-erp-subcard touch-manipulation transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2"
                    >
                      {showDigits ? (
                        <>
                          <EyeOff className="h-3.5 w-3.5" /> Ocultar
                        </>
                      ) : (
                        <>
                          <Eye className="h-3.5 w-3.5" /> Mostrar
                        </>
                      )}
                    </button>
                  </div>

                  {/* Interactive Slot Container bound to a single real <input> */}
                  <div
                    key={`code-shake-${shakeNonce}`}
                    onClick={() => inputRef.current?.focus()}
                    className={`relative p-3 rounded-2xl saas-subcard cursor-text transition-[border-color,box-shadow] duration-150 ${
                      errorMsg
                        ? 'border-rose-500 dark:border-rose-500 ring-2 ring-rose-500/20 kh-login-shake'
                        : 'focus-within:border-brand-500 dark:focus-within:border-brand-400 focus-within:ring-2 focus-within:ring-brand-500/20'
                    }`}
                  >
                    <input
                      ref={inputRef}
                      id={codeInputId}
                      name="accessCode"
                      type={showDigits ? 'text' : 'password'}
                      inputMode="numeric"
                      autoComplete="one-time-code"
                      autoCorrect="off"
                      autoCapitalize="none"
                      spellCheck={false}
                      enterKeyHint="done"
                      maxLength={8}
                      required
                      value={code}
                      aria-invalid={Boolean(errorMsg)}
                      aria-describedby={errorMsg ? `${helperTextId} ${errorTextId}` : helperTextId}
                      onChange={e => updateCodeValue(e.target.value)}
                      className="sr-only"
                    />

                    {/* 8 Visual Digit Boxes — Nested radius (16px outer - 12px pad -> 10px inner) */}
                    <div aria-hidden="true" className="grid grid-cols-8 gap-1.5">
                      {Array.from({ length: 8 }).map((_, idx) => {
                        const char = code[idx];
                        const isFilled = Boolean(char);
                        const isCurrentCursor = idx === code.length;
                        const milestoneLabel =
                          idx === 3 ? '4d' : idx === 5 ? '6d' : idx === 7 ? 'DNI' : null;
                        const isMilestoneReached =
                          (idx === 3 && code.length === 4) ||
                          (idx === 5 && code.length === 6) ||
                          (idx === 7 && code.length === 8);

                        return (
                          <div key={idx} className="flex flex-col items-center gap-1">
                            <div
                              className={`w-full h-11 sm:h-12 rounded-[10px] flex items-center justify-center font-mono text-lg font-semibold tabular-nums border transition-[background-color,border-color,box-shadow] duration-150 ${
                                isFilled
                                  ? 'bg-erp-card border-erp-border-strong text-erp-text shadow-xs dark:shadow-none'
                                  : isCurrentCursor
                                  ? 'bg-erp-card/85 border-brand-500 dark:border-brand-400 ring-2 ring-brand-500/15'
                                  : 'bg-transparent border-erp-border text-erp-muted'
                              }`}
                              style={
                                isFilled
                                  ? { borderColor: customization.primaryColor }
                                  : undefined
                              }
                            >
                              {isFilled ? (
                                <span
                                  key={`${idx}-${char}-${showDigits ? 'v' : 'm'}`}
                                  className="kh-digit-pop leading-none"
                                >
                                  {showDigits ? char : '•'}
                                </span>
                              ) : (
                                ''
                              )}
                            </div>
                            <span
                              className={`text-[10px] font-mono tabular-nums font-medium leading-none ${
                                isMilestoneReached
                                  ? 'text-emerald-600 dark:text-emerald-400'
                                  : 'text-erp-muted/75'
                              }`}
                            >
                              {milestoneLabel || '\u00A0'}
                            </span>
                          </div>
                        );
                      })}
                    </div>
                  </div>

                  {/* Dynamic Accessible Status / Validation Message */}
                  <div role="status" aria-live="polite" className="min-h-[20px]">
                    {errorMsg ? (
                      <p
                        id={errorTextId}
                        className="text-xs font-medium text-rose-600 dark:text-rose-400 flex items-center gap-1.5"
                      >
                        <AlertCircle className="h-3.5 w-3.5 shrink-0" />
                        <span>{errorMsg}</span>
                      </p>
                    ) : successMsg ? (
                      <p className="text-xs font-medium text-emerald-600 dark:text-emerald-400 flex items-center gap-1.5">
                        <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
                        <span>{successMsg}</span>
                      </p>
                    ) : code.length === 4 || code.length === 6 || code.length === 8 ? (
                      <p className="text-xs font-medium text-emerald-600 dark:text-emerald-400 flex items-center gap-1.5 tabular-nums">
                        <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
                        <span>
                          Código de {code.length} dígitos listo para confirmar
                        </span>
                      </p>
                    ) : null}
                  </div>
                </div>

                {/* TACTILE POS NUMERIC KEYPAD */}
                <div
                  role="group"
                  aria-label="Teclado numérico táctil"
                  className="grid grid-cols-3 gap-2 select-none"
                >
                  {KEYPAD_NUMBERS.map(num => (
                    <button
                      key={num}
                      type="button"
                      onClick={() => handleDigitPress(num)}
                      className="min-h-[52px] sm:min-h-[56px] rounded-xl saas-card hover:bg-erp-subcard hover:border-erp-border-strong active:scale-[0.96] touch-manipulation transition-[transform,background-color,border-color] duration-100 ease-[cubic-bezier(0.23,1,0.32,1)] flex items-center justify-center text-xl font-semibold tabular-nums text-erp-text shadow-xs dark:shadow-none focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2"
                    >
                      {num}
                    </button>
                  ))}

                  <button
                    type="button"
                    onClick={handleClear}
                    aria-label="Borrar todos los dígitos"
                    className="min-h-[52px] sm:min-h-[56px] rounded-xl saas-subcard hover:bg-rose-500/10 hover:text-rose-600 dark:hover:text-rose-400 hover:border-rose-500/30 active:scale-[0.96] touch-manipulation transition-[transform,background-color,border-color,color] duration-100 ease-[cubic-bezier(0.23,1,0.32,1)] flex items-center justify-center text-xs font-medium text-erp-muted focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2"
                  >
                    Limpiar
                  </button>

                  <button
                    type="button"
                    onClick={() => handleDigitPress('0')}
                    className="min-h-[52px] sm:min-h-[56px] rounded-xl saas-card hover:bg-erp-subcard hover:border-erp-border-strong active:scale-[0.96] touch-manipulation transition-[transform,background-color,border-color] duration-100 ease-[cubic-bezier(0.23,1,0.32,1)] flex items-center justify-center text-xl font-semibold tabular-nums text-erp-text shadow-xs dark:shadow-none focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2"
                  >
                    0
                  </button>

                  <button
                    type="button"
                    onClick={handleBackspace}
                    aria-label="Borrar último dígito"
                    className="min-h-[52px] sm:min-h-[56px] rounded-xl saas-subcard hover:bg-erp-card hover:border-erp-border-strong active:scale-[0.96] touch-manipulation transition-[transform,background-color,border-color,color] duration-100 ease-[cubic-bezier(0.23,1,0.32,1)] flex items-center justify-center text-erp-muted hover:text-erp-text focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2"
                  >
                    <Delete className="h-5 w-5" />
                  </button>
                </div>

                {/* Primary Submit Action(s) */}
                {panelMode === 'attendance_kiosk' ? (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-1">
                    <button
                      type="button"
                      onClick={() => attemptKioskClock(code, 'biometric')}
                      className="min-h-[50px] px-4 rounded-xl text-xs sm:text-sm font-semibold saas-btn-secondary flex items-center justify-center gap-2 whitespace-nowrap shrink-0 touch-manipulation active:scale-[0.97] transition-[transform,background-color,border-color] duration-150"
                    >
                      <Fingerprint className="h-4 w-4 shrink-0 text-erp-muted" />
                      <span>Huella biométrica</span>
                    </button>

                    <button
                      type="submit"
                      className="min-h-[50px] px-4 rounded-xl text-xs sm:text-sm font-semibold shadow-sm dark:shadow-none flex items-center justify-center gap-2 hover:brightness-95 active:scale-[0.97] touch-manipulation transition-[transform,filter] duration-150 ease-[cubic-bezier(0.23,1,0.32,1)] whitespace-nowrap shrink-0"
                      style={{ backgroundColor: actionColor, color: actionForeground }}
                    >
                      <span>Marcar con código</span>
                      <ArrowRight className="h-4 w-4 shrink-0" />
                    </button>
                  </div>
                ) : (
                  <button
                    type="submit"
                    disabled={isSubmitting}
                    className="w-full min-h-[50px] sm:min-h-[52px] px-5 rounded-xl text-sm font-semibold shadow-sm dark:shadow-none flex items-center justify-center gap-2 hover:brightness-95 active:scale-[0.97] touch-manipulation transition-[transform,filter,opacity] duration-150 ease-[cubic-bezier(0.23,1,0.32,1)] disabled:opacity-60 whitespace-nowrap focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2"
                    style={{ backgroundColor: actionColor, color: actionForeground }}
                  >
                    <span>{isSubmitting ? 'Verificando credencial...' : 'Iniciar turno en ERP'}</span>
                    <ArrowRight className="h-4 w-4 shrink-0" />
                  </button>
                )}
              </form>
            </>
          )}
        </div>

        <footer className="flex items-center justify-between text-[11px] text-erp-muted pt-2">
          <span className="truncate">Teclado físico y táctil habilitado</span>
          <span className="font-mono tabular-nums shrink-0">Enter ↵</span>
        </footer>
      </section>

      {/* RIGHT COLUMN: EDITORIAL PHOTOGRAPHY STAGE (Desktop lg+ Only) */}
      {!isCenteredMode && (
        <aside
          aria-label="Galería corporativa de sucursales y cocina"
          onMouseEnter={() => setIsCarouselPaused(true)}
          onMouseLeave={() => setIsCarouselPaused(false)}
          onFocus={() => setIsCarouselPaused(true)}
          onBlur={() => setIsCarouselPaused(false)}
          className="hidden lg:flex flex-1 min-h-dvh relative overflow-hidden bg-zinc-950 select-none"
        >
          {slides.length > 0 ? (
            slides.map((slide, idx) => {
              const isCurrent = idx === activeSlideIdx;
              return (
                <div
                  key={slide.id}
                  aria-hidden={!isCurrent}
                  className={`absolute inset-0 transition-opacity duration-500 ease-[cubic-bezier(0.23,1,0.32,1)] ${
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
                  {/* Balanced multi-stop scrim so photography breathes while text stays crisp */}
                  <div className="absolute inset-0 bg-gradient-to-t from-black/85 via-black/25 to-black/30" />
                  <div className="absolute inset-0 bg-gradient-to-r from-black/35 via-transparent to-transparent" />
                </div>
              );
            })
          ) : (
            <div className="absolute inset-0 bg-zinc-950" />
          )}

          <div className="relative z-20 w-full flex flex-col justify-between p-8 xl:p-12 text-white">
            {/* Quiet translucent top telemetry bar — overflow-safe for many or long branch names */}
            <div className="flex items-center justify-between gap-4 min-w-0">
              <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-black/50 backdrop-blur-xl border border-white/15 text-xs font-medium text-white/95 kh-login-glass min-w-0 max-w-[46%]">
                <span className="h-2 w-2 rounded-full bg-emerald-400 shrink-0" />
                <span className="truncate">
                  Red multisucursal · {companyInfo.legalName || customization.appName}
                </span>
              </div>

              <div className="flex items-center gap-1.5 min-w-0">
                {tenants.slice(0, 3).map(t => (
                  <span
                    key={t.id}
                    className="px-2.5 py-1.5 rounded-full bg-black/45 backdrop-blur-xl border border-white/12 text-[11px] font-medium text-white/90 kh-login-glass max-w-[168px] truncate"
                    title={`${t.operations?.branchCode || 'SUC'} · ${t.name.replace('Gastro - ', '')}`}
                  >
                    <span className="font-mono text-white/70 mr-1">
                      {t.operations?.branchCode || 'SUC'}
                    </span>
                    {t.name.replace('Gastro - ', '')}
                  </span>
                ))}
                {tenants.length > 3 && (
                  <span className="px-2.5 py-1.5 rounded-full bg-black/45 backdrop-blur-xl border border-white/12 text-[11px] font-mono tabular-nums text-white/85 kh-login-glass shrink-0">
                    +{tenants.length - 3}
                  </span>
                )}
              </div>
            </div>

            {/* Bottom Editorial Material Card */}
            {slides[activeSlideIdx] ? (
              <div className="max-w-xl space-y-5">
                <div
                  key={slides[activeSlideIdx].id}
                  className={`space-y-3 kh-panel-enter ${
                    customization.loginConfig.glassmorphism
                      ? 'p-7 rounded-2xl bg-black/50 backdrop-blur-2xl border border-white/15 border-t-white/25 shadow-2xl kh-login-glass'
                      : ''
                  }`}
                >
                  <div className="flex items-center gap-2.5">
                    <span
                      className="inline-block h-2 w-2 rounded-full shrink-0"
                      style={{ backgroundColor: customization.primaryColor }}
                    />
                    <span className="text-xs font-medium text-white/85 tracking-normal">
                      {customization.slogan || 'Operación gastronómica en tiempo real'}
                    </span>
                  </div>
                  <h2 className="text-3xl xl:text-[34px] font-semibold tracking-[-0.025em] text-white leading-[1.12]">
                    {slides[activeSlideIdx].title}
                  </h2>
                  <p className="text-sm xl:text-[15px] text-white/80 leading-relaxed">
                    {slides[activeSlideIdx].subtitle}
                  </p>
                </div>

                {slides.length > 1 && (
                  <div className="flex items-center justify-between gap-6">
                    <div className="flex items-center gap-2 flex-1 max-w-[240px]">
                      {slides.map((s, idx) => {
                        const active = idx === activeSlideIdx;
                        return (
                          <button
                            key={s.id}
                            type="button"
                            onClick={() => setActiveSlideIdx(idx)}
                            aria-label={`Ir a diapositiva ${idx + 1}: ${s.title}`}
                            aria-current={active ? 'true' : undefined}
                            className="group py-2 flex-1 focus-visible:outline focus-visible:outline-2 focus-visible:outline-white rounded"
                          >
                            <span
                              className={`block h-1 rounded-full transition-[background-color,opacity] duration-200 ${
                                active ? 'opacity-100' : 'bg-white/30 group-hover:bg-white/60'
                              }`}
                              style={active ? { backgroundColor: customization.primaryColor } : undefined}
                            />
                          </button>
                        );
                      })}
                    </div>

                    <div className="flex items-center gap-2.5">
                      <span className="text-xs font-mono tabular-nums text-white/75">
                        {String(activeSlideIdx + 1).padStart(2, '0')} / {String(slides.length).padStart(2, '0')}
                      </span>
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() =>
                            setActiveSlideIdx(prev => (prev - 1 + slides.length) % slides.length)
                          }
                          aria-label="Diapositiva anterior"
                          className="h-9 w-9 rounded-full bg-black/50 hover:bg-black/70 border border-white/18 backdrop-blur-xl kh-login-glass flex items-center justify-center text-white active:scale-[0.95] touch-manipulation transition-[transform,background-color] duration-150 ease-[cubic-bezier(0.23,1,0.32,1)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-white"
                        >
                          <ChevronLeft className="h-4 w-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setActiveSlideIdx(prev => (prev + 1) % slides.length)}
                          aria-label="Siguiente diapositiva"
                          className="h-9 w-9 rounded-full bg-black/50 hover:bg-black/70 border border-white/18 backdrop-blur-xl kh-login-glass flex items-center justify-center text-white active:scale-[0.95] touch-manipulation transition-[transform,background-color] duration-150 ease-[cubic-bezier(0.23,1,0.32,1)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-white"
                        >
                          <ChevronRight className="h-4 w-4" />
                        </button>
                      </div>
                    </div>
                  </div>
                )}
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
          </div>
        </aside>
      )}

      {/* Global Overlays so Toasts and Custom Modals render on Login too */}
      <ToastContainer scope="admin" />
      <SystemNoticeModal />
    </div>
  );
};
