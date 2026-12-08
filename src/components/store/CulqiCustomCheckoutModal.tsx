import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  ClipboardPaste,
  CreditCard,
  ExternalLink,
  Eye,
  EyeOff,
  Loader2,
  Lock,
  QrCode,
  ShieldCheck,
  Smartphone,
  X,
} from 'lucide-react';
import { CulqiGatewayConfig } from '../../types/settings';
import type { CulqiCheckoutResult } from '../../utils/culqiCheckout';

export interface CulqiCustomModalProps {
  config: CulqiGatewayConfig;
  publicKey: string;
  storeTitle: string;
  amountSoles: number;
  accentColor: string;
  logoUrl?: string;
  skipBackendCharge?: boolean;
  customerEmail?: string;
  customerName?: string;
  customerPhone?: string;
  initialTab?: 'tarjeta' | 'yape';
  yapeOnly?: boolean;
  onResolve: (result: CulqiCheckoutResult) => void;
  onFallbackClassic?: (flow?: 'auto' | 'billetera_qr' | 'yape_classic') => void;
}

type PaymentTab = 'tarjeta' | 'yape';
type CardNetwork = 'visa' | 'mastercard' | 'amex' | 'diners' | 'unknown';

function detectCardNetwork(digits: string): CardNetwork {
  if (/^4/.test(digits)) return 'visa';
  if (/^(5[1-5]|2[2-7])/.test(digits)) return 'mastercard';
  if (/^3[47]/.test(digits)) return 'amex';
  if (/^3(?:0[0-5]|[68])/.test(digits)) return 'diners';
  return 'unknown';
}

function luhnCheck(num: string): boolean {
  if (num.length < 13 || num.length > 19) return false;
  let sum = 0;
  let shouldDouble = false;
  for (let i = num.length - 1; i >= 0; i -= 1) {
    let digit = parseInt(num.charAt(i), 10);
    if (Number.isNaN(digit)) return false;
    if (shouldDouble) {
      digit *= 2;
      if (digit > 9) digit -= 9;
    }
    sum += digit;
    shouldDouble = !shouldDouble;
  }
  return sum % 10 === 0;
}

function formatCardNumber(digits: string, network: CardNetwork): string {
  const clean = digits.replace(/\D/g, '').slice(0, network === 'amex' ? 15 : 16);
  if (network === 'amex') {
    const p1 = clean.slice(0, 4);
    const p2 = clean.slice(4, 10);
    const p3 = clean.slice(10, 15);
    return [p1, p2, p3].filter(Boolean).join(' ');
  }
  return clean.replace(/(.{4})/g, '$1 ').trim();
}

function extractLocalPhone9(raw?: string): string {
  const digits = (raw || '').replace(/\D/g, '');
  if (digits.length === 9 && digits.startsWith('9')) return digits;
  if (digits.length === 11 && digits.startsWith('519')) return digits.slice(2);
  return '';
}

const NETWORK_META: Record<CardNetwork, { label: string; badgeBg: string; gradient: string }> = {
  visa: {
    label: 'VISA',
    badgeBg: 'bg-blue-500/20 text-blue-200 border-blue-400/30',
    gradient: 'from-zinc-900 via-slate-900 to-blue-950',
  },
  mastercard: {
    label: 'MASTERCARD',
    badgeBg: 'bg-amber-500/20 text-amber-200 border-amber-400/30',
    gradient: 'from-zinc-900 via-neutral-900 to-rose-950',
  },
  amex: {
    label: 'AMEX',
    badgeBg: 'bg-cyan-500/20 text-cyan-200 border-cyan-400/30',
    gradient: 'from-slate-900 via-cyan-950 to-zinc-900',
  },
  diners: {
    label: 'DINERS',
    badgeBg: 'bg-indigo-500/20 text-indigo-200 border-indigo-400/30',
    gradient: 'from-zinc-900 via-indigo-950 to-slate-900',
  },
  unknown: {
    label: 'CRÉDITO / DÉBITO',
    badgeBg: 'bg-white/10 text-zinc-200 border-white/15',
    gradient: 'from-zinc-900 via-zinc-800 to-zinc-950',
  },
};

export const CulqiCustomCheckoutModal: React.FC<CulqiCustomModalProps> = ({
  config,
  publicKey,
  storeTitle,
  amountSoles,
  accentColor,
  logoUrl,
  skipBackendCharge,
  customerEmail,
  customerName,
  customerPhone,
  initialTab,
  yapeOnly,
  onResolve,
  onFallbackClassic,
}) => {
  const yapeEnabled = config.yapeEnabled !== false;
  const [activeTab, setActiveTab] = useState<PaymentTab>(() =>
    yapeOnly || (initialTab === 'yape' && yapeEnabled) ? 'yape' : 'tarjeta'
  );
  const [isProcessing, setIsProcessing] = useState(false);
  const [processingLabel, setProcessingLabel] = useState('Procesando tu pago...');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [logoFailed, setLogoFailed] = useState(false);

  // Campos de Tarjeta
  const [cardDigits, setCardDigits] = useState('');
  const [expiry, setExpiry] = useState('');
  const [cvv, setCvv] = useState('');
  const [showCvv, setShowCvv] = useState(false);
  const [email, setEmail] = useState((customerEmail || '').trim());

  // Campos de Yape
  const [yapePhone, setYapePhone] = useState(() => extractLocalPhone9(customerPhone));
  const [otpDigits, setOtpDigits] = useState<string[]>(['', '', '', '', '', '']);
  const [pasteHint, setPasteHint] = useState<string | null>(null);
  const otpRefs = useRef<Array<HTMLInputElement | null>>([]);
  const cardInputRef = useRef<HTMLInputElement | null>(null);
  const yapePhoneInputRef = useRef<HTMLInputElement | null>(null);
  const autoSubmittedOtpRef = useRef<string>('');

  const amountCents = Math.max(100, Math.round(amountSoles * 100));
  const amountFormatted = amountSoles.toFixed(2);
  const network = useMemo(() => detectCardNetwork(cardDigits), [cardDigits]);
  const networkInfo = NETWORK_META[network];
  const expectedCvvLen = network === 'amex' ? 4 : 3;

  const canSwitchToWalletQr =
    Boolean(onFallbackClassic) && amountSoles >= 6 && Boolean(config.billeteraEnabled);
  const showClassicMultipayLink =
    Boolean(onFallbackClassic) &&
    amountSoles >= 6 &&
    (Boolean(config.multipayEnabled) || Boolean(config.billeteraEnabled));

  // Bloquear scroll del body y soportar tecla Escape
  useEffect(() => {
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !isProcessing) {
        onResolve({ ok: false, errorMessage: 'Ventana de pago cerrada por el usuario.' });
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [isProcessing, onResolve]);

  useEffect(() => {
    if (activeTab === 'tarjeta') {
      setTimeout(() => cardInputRef.current?.focus(), 60);
    } else if (activeTab === 'yape') {
      setTimeout(() => {
        if (yapePhone.replace(/\D/g, '').length === 9) {
          otpRefs.current[0]?.focus();
        } else {
          yapePhoneInputRef.current?.focus();
        }
      }, 60);
    }
  }, [activeTab]);

  const handleClose = () => {
    if (isProcessing) return;
    onResolve({ ok: false, errorMessage: 'Ventana de pago cerrada por el usuario.' });
  };

  const handleExpiryChange = (raw: string) => {
    const digits = raw.replace(/\D/g, '').slice(0, 4);
    if (digits.length >= 3) {
      setExpiry(`${digits.slice(0, 2)}/${digits.slice(2)}`);
    } else {
      setExpiry(digits);
    }
  };

  const handleOtpChange = (index: number, raw: string) => {
    const clean = raw.replace(/\D/g, '');
    if (!clean) {
      setOtpDigits(prev => {
        const next = [...prev];
        next[index] = '';
        return next;
      });
      return;
    }
    // Soporte para pegar los 6 dígitos completos de golpe
    if (clean.length > 1) {
      const sliced = clean.slice(0, 6).split('');
      setOtpDigits(prev => {
        const next = [...prev];
        for (let i = 0; i < 6; i += 1) {
          next[i] = sliced[i] || '';
        }
        return next;
      });
      const focusIdx = Math.min(5, clean.length);
      otpRefs.current[focusIdx]?.focus();
      return;
    }

    setOtpDigits(prev => {
      const next = [...prev];
      next[index] = clean[0];
      return next;
    });
    if (index < 5) {
      otpRefs.current[index + 1]?.focus();
    }
  };

  const handleOtpKeyDown = (index: number, e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Backspace' && !otpDigits[index] && index > 0) {
      otpRefs.current[index - 1]?.focus();
    } else if (e.key === 'ArrowLeft' && index > 0) {
      otpRefs.current[index - 1]?.focus();
    } else if (e.key === 'ArrowRight' && index < 5) {
      otpRefs.current[index + 1]?.focus();
    }
  };

  const executeChargeOnBackend = async (
    tokenId: string,
    tokenEmail: string,
    methodUsed: 'tarjeta' | 'yape'
  ): Promise<CulqiCheckoutResult> => {
    if (skipBackendCharge) {
      return {
        ok: true,
        referenceId: tokenId,
        methodUsed,
        alreadyCharged: false,
      };
    }

    setProcessingLabel(
      methodUsed === 'yape'
        ? 'Confirmando tu pago con Yape...'
        : 'Confirmando el cargo con tu banco...'
    );

    const chargeEndpoint = config.backendChargeEndpoint?.trim() || '/api/culqi-pay.php';
    const resp = await fetch(chargeEndpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        mode: 'direct',
        tokenId,
        token: tokenId,
        amountCents,
        amount: amountCents,
        currency_code: 'PEN',
        email: tokenEmail || 'cliente@pizzakhalessi.com',
        description: storeTitle,
        customerName: customerName || '',
        customerPhone: customerPhone || yapePhone || '',
      }),
    });

    const ct = resp.headers.get('content-type') || '';
    const data = ct.includes('application/json') ? await resp.json() : null;
    if (!resp.ok || !data?.ok) {
      throw new Error(
        data?.error ||
          'El banco o Culqi rechazó la operación. Verifica tus datos o intenta con otro medio.'
      );
    }

    return {
      ok: true,
      referenceId: data.chargeId || data.reference || tokenId,
      methodUsed,
      alreadyCharged: true,
    };
  };

  const handleSubmitCard = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);

    const cleanCard = cardDigits.replace(/\D/g, '');
    if (!luhnCheck(cleanCard)) {
      setErrorMsg('Número de tarjeta inválido. Verifica los dígitos ingresados.');
      return;
    }

    const expParts = expiry.split('/');
    const expMonth = (expParts[0] || '').padStart(2, '0');
    const expYearShort = expParts[1] || '';
    const monthNum = parseInt(expMonth, 10);
    const fullYear = expYearShort.length === 2 ? `20${expYearShort}` : expYearShort;
    const yearNum = parseInt(fullYear, 10);
    const now = new Date();
    const curYear = now.getFullYear();
    const curMonth = now.getMonth() + 1;

    if (
      Number.isNaN(monthNum) ||
      monthNum < 1 ||
      monthNum > 12 ||
      Number.isNaN(yearNum) ||
      fullYear.length !== 4 ||
      yearNum < curYear ||
      (yearNum === curYear && monthNum < curMonth)
    ) {
      setErrorMsg('Fecha de vencimiento inválida o tarjeta expirada (usa MM/AA).');
      return;
    }

    const cleanCvv = cvv.replace(/\D/g, '');
    if (cleanCvv.length < expectedCvvLen) {
      setErrorMsg(`Ingresa el código CVV de ${expectedCvvLen} dígitos.`);
      return;
    }

    const cleanEmail = email.trim();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      setErrorMsg('Ingresa un correo electrónico válido para recibir tu comprobante.');
      return;
    }

    setIsProcessing(true);
    setProcessingLabel('Validando tarjeta de forma segura...');

    try {
      const tokenResp = await fetch('https://secure.culqi.com/v2/tokens', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${publicKey}`,
        },
        body: JSON.stringify({
          card_number: cleanCard,
          cvv: cleanCvv,
          expiration_month: expMonth,
          expiration_year: fullYear,
          email: cleanEmail,
        }),
      });
      const tokenData = await tokenResp.json();
      if (!tokenResp.ok || !tokenData?.id) {
        throw new Error(
          tokenData?.user_message ||
            tokenData?.merchant_message ||
            'No se pudo validar la tarjeta en Culqi.'
        );
      }

      const result = await executeChargeOnBackend(tokenData.id, cleanEmail, 'tarjeta');
      onResolve(result);
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Ocurrió un error al procesar tu pago con tarjeta.'
      );
      setIsProcessing(false);
    }
  };

  const handlePasteOtpFromClipboard = async () => {
    if (isProcessing) return;
    setErrorMsg(null);
    setPasteHint(null);
    try {
      if (!navigator.clipboard?.readText) {
        setPasteHint('Mantén presionada la primera casilla para pegar tu código.');
        otpRefs.current[0]?.focus();
        return;
      }
      const clipText = await navigator.clipboard.readText();
      const digits = (clipText || '').replace(/\D/g, '').slice(0, 6);
      if (digits.length !== 6) {
        setPasteHint('No encontramos un código de 6 dígitos en tu portapapeles.');
        otpRefs.current[0]?.focus();
        return;
      }
      const next = digits.split('');
      setOtpDigits(next);
      otpRefs.current[5]?.focus();
    } catch {
      setPasteHint('Toca la primera casilla y pega el código de 6 dígitos.');
      otpRefs.current[0]?.focus();
    }
  };

  const executeYapeCharge = async (overrideOtp?: string) => {
    if (isProcessing) return;
    setErrorMsg(null);
    setPasteHint(null);

    const cleanPhone = yapePhone.replace(/\D/g, '');
    if (cleanPhone.length !== 9 || !cleanPhone.startsWith('9')) {
      setErrorMsg('Ingresa un número de celular Yape válido de 9 dígitos (empieza con 9).');
      return;
    }

    const otp = (overrideOtp ?? otpDigits.join('')).replace(/\D/g, '');
    if (otp.length !== 6) {
      setErrorMsg('Ingresa los 6 dígitos del código de aprobación generado en tu app Yape.');
      return;
    }

    const cleanEmail = email.trim();
    if (cleanEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      setErrorMsg('El correo ingresado no tiene un formato válido.');
      return;
    }

    autoSubmittedOtpRef.current = `${cleanPhone}:${otp}`;
    setIsProcessing(true);
    setProcessingLabel('Validando y confirmando tu Yape...');

    try {
      const chargeEndpoint = config.backendChargeEndpoint?.trim() || '/api/culqi-pay.php';
      const resp = await fetch(chargeEndpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          mode: 'yape_charge',
          otp,
          number_phone: cleanPhone,
          amountCents,
          email: cleanEmail || 'cliente@pizzakhalessi.com',
          description: storeTitle,
          customerName: customerName || '',
          tokenOnly: Boolean(skipBackendCharge),
        }),
      });
      const ct = resp.headers.get('content-type') || '';
      const data = ct.includes('application/json') ? await resp.json() : null;
      if (!resp.ok || !data?.ok) {
        throw new Error(
          data?.error ||
            'Código de aprobación Yape inválido o expirado. Genera uno nuevo en tu app Yape.'
        );
      }

      if (skipBackendCharge) {
        onResolve({
          ok: true,
          referenceId: data.tokenId,
          methodUsed: 'yape',
          alreadyCharged: false,
        });
        return;
      }

      onResolve({
        ok: true,
        referenceId: data.chargeId || data.reference,
        methodUsed: 'yape',
        alreadyCharged: true,
      });
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'No se pudo completar el pago con Yape.'
      );
      setIsProcessing(false);
    }
  };

  const handleSubmitYape = async (e: React.FormEvent) => {
    e.preventDefault();
    await executeYapeCharge();
  };

  // Auto-enviar en 1 paso cuando el usuario completa/pega los 6 dígitos y su celular ya es válido
  useEffect(() => {
    if (activeTab !== 'yape' || isProcessing) return;
    const cleanPhone = yapePhone.replace(/\D/g, '');
    const otp = otpDigits.join('');
    if (cleanPhone.length === 9 && cleanPhone.startsWith('9') && otp.length === 6) {
      const sig = `${cleanPhone}:${otp}`;
      if (autoSubmittedOtpRef.current !== sig) {
        const timer = window.setTimeout(() => {
          void executeYapeCharge(otp);
        }, 180);
        return () => window.clearTimeout(timer);
      }
    }
  }, [activeTab, yapePhone, otpDigits, isProcessing]);

  const displayCardPreview = useMemo(() => {
    const formatted = formatCardNumber(cardDigits, network);
    if (!formatted) return '••••  ••••  ••••  ••••';
    return formatted;
  }, [cardDigits, network]);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`Pasarela de pago segura — ${storeTitle}`}
      className="fixed inset-0 z-[2147483640] flex items-end sm:items-center justify-center p-0 sm:p-4 bg-zinc-950/75 backdrop-blur-md animate-in fade-in duration-150"
      onClick={e => {
        if (e.target === e.currentTarget) handleClose();
      }}
    >
      <div className="relative w-full sm:max-w-[440px] max-h-[94dvh] overflow-y-auto rounded-t-3xl sm:rounded-3xl bg-white dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100 border border-zinc-200/80 dark:border-zinc-800 shadow-2xl">
        {/* Cabecera de marca */}
        <div className="sticky top-0 z-10 px-5 pt-5 pb-4 bg-white/95 dark:bg-zinc-950/95 backdrop-blur-sm border-b border-zinc-100 dark:border-zinc-800/80">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              {logoUrl && !logoFailed ? (
                <div className="h-10 w-10 rounded-xl bg-zinc-100 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 flex items-center justify-center p-1.5 shrink-0 overflow-hidden">
                  <img
                    src={logoUrl}
                    alt={storeTitle}
                    onError={() => setLogoFailed(true)}
                    className="h-full w-full object-contain"
                  />
                </div>
              ) : (
                <div
                  className="h-10 w-10 rounded-xl flex items-center justify-center text-white font-black text-sm shrink-0 shadow-sm"
                  style={{ backgroundColor: accentColor || '#e11d48' }}
                >
                  {(storeTitle || 'PK').slice(0, 2).toUpperCase()}
                </div>
              )}
              <div className="min-w-0">
                <div className="text-sm font-black tracking-tight truncate">{storeTitle}</div>
                <div className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-600 dark:text-emerald-400">
                  <ShieldCheck className="w-3.5 h-3.5 shrink-0" />
                  <span>Checkout Seguro SSL</span>
                </div>
              </div>
            </div>

            <div className="flex items-center gap-2.5 shrink-0">
              <div className="text-right">
                <div className="text-[10px] font-bold uppercase tracking-wider text-zinc-400">
                  Total
                </div>
                <div className="text-base font-black tabular-nums text-zinc-900 dark:text-white">
                  S/ {amountFormatted}
                </div>
              </div>
              <button
                type="button"
                onClick={handleClose}
                disabled={isProcessing}
                aria-label="Cerrar pasarela"
                className="h-8 w-8 rounded-full flex items-center justify-center text-zinc-500 hover:text-zinc-900 dark:hover:text-white hover:bg-zinc-100 dark:hover:bg-zinc-800 transition-colors disabled:opacity-40"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>

          {/* Selector de método: Tarjeta / Yape */}
          {yapeEnabled && !yapeOnly && (
            <div className="grid grid-cols-2 gap-1.5 p-1 mt-4 rounded-2xl bg-zinc-100 dark:bg-zinc-900 border border-zinc-200/70 dark:border-zinc-800">
              <button
                type="button"
                disabled={isProcessing}
                onClick={() => {
                  setActiveTab('tarjeta');
                  setErrorMsg(null);
                }}
                className={`flex items-center justify-center gap-2 py-2.5 px-3 rounded-xl text-xs font-extrabold transition-all whitespace-nowrap shrink-0 ${
                  activeTab === 'tarjeta'
                    ? 'bg-white dark:bg-zinc-800 text-zinc-900 dark:text-white shadow-sm'
                    : 'text-zinc-500 dark:text-zinc-400 hover:text-zinc-800 dark:hover:text-zinc-200'
                }`}
              >
                <CreditCard className="w-4 h-4 shrink-0" />
                <span>Tarjeta</span>
              </button>
              <button
                type="button"
                disabled={isProcessing}
                onClick={() => {
                  setActiveTab('yape');
                  setErrorMsg(null);
                }}
                className={`flex items-center justify-center gap-2 py-2.5 px-3 rounded-xl text-xs font-extrabold transition-all whitespace-nowrap shrink-0 ${
                  activeTab === 'yape'
                    ? 'bg-[#742384] text-white shadow-sm'
                    : 'text-zinc-500 dark:text-zinc-400 hover:text-[#742384] dark:hover:text-purple-300'
                }`}
              >
                <Smartphone className="w-4 h-4 shrink-0" />
                <span>Yape</span>
              </button>
            </div>
          )}
        </div>

        {/* Cuerpo del modal */}
        <div className="p-5 space-y-4">
          {/* Alerta de error inline */}
          {errorMsg && (
            <div className="flex items-start gap-2.5 p-3.5 rounded-2xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800/70 text-rose-700 dark:text-rose-200 text-xs font-semibold leading-relaxed">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-rose-600 dark:text-rose-400" />
              <span>{errorMsg}</span>
            </div>
          )}

          {activeTab === 'tarjeta' ? (
            <form onSubmit={handleSubmitCard} className="space-y-4">
              {/* Vista previa compacta de tarjeta */}
              <div
                className={`relative overflow-hidden rounded-2xl p-4 text-white bg-gradient-to-br ${networkInfo.gradient} shadow-md border border-white/10`}
              >
                <div className="flex items-center justify-between mb-5">
                  <div className="w-8 h-6 rounded-md bg-gradient-to-br from-amber-200 to-amber-500/80 opacity-90" />
                  <span
                    className={`px-2.5 py-0.5 rounded-full text-[10px] font-black tracking-wider border ${networkInfo.badgeBg}`}
                  >
                    {networkInfo.label}
                  </span>
                </div>
                <div className="font-mono text-base sm:text-lg tracking-[0.16em] font-semibold text-white/95 mb-3">
                  {displayCardPreview}
                </div>
                <div className="flex items-center justify-between text-[11px] text-white/70">
                  <span className="truncate max-w-[65%] uppercase font-semibold">
                    {customerName || 'TITULAR DE LA TARJETA'}
                  </span>
                  <span className="font-mono font-bold text-white/90">
                    {expiry || 'MM/AA'}
                  </span>
                </div>
              </div>

              {/* Número de tarjeta */}
              <div className="space-y-1.5">
                <label className="block text-xs font-bold text-zinc-700 dark:text-zinc-300">
                  Número de tarjeta
                </label>
                <div className="relative">
                  <input
                    ref={cardInputRef}
                    type="text"
                    inputMode="numeric"
                    autoComplete="cc-number"
                    disabled={isProcessing}
                    value={formatCardNumber(cardDigits, network)}
                    onChange={e => setCardDigits(e.target.value.replace(/\D/g, '').slice(0, 16))}
                    placeholder="4557 8800 1234 5678"
                    className="w-full pl-10 pr-4 py-3 rounded-xl text-sm font-mono bg-zinc-50 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 focus:outline-none focus:ring-2 focus:ring-zinc-900 dark:focus:ring-zinc-100 transition-all"
                    required
                  />
                  <CreditCard className="w-4 h-4 text-zinc-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                </div>
              </div>

              {/* Vencimiento + CVV */}
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <label className="block text-xs font-bold text-zinc-700 dark:text-zinc-300">
                    Vencimiento
                  </label>
                  <input
                    type="text"
                    inputMode="numeric"
                    autoComplete="cc-exp"
                    disabled={isProcessing}
                    value={expiry}
                    onChange={e => handleExpiryChange(e.target.value)}
                    placeholder="MM/AA"
                    maxLength={5}
                    className="w-full px-3.5 py-3 rounded-xl text-sm font-mono bg-zinc-50 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 focus:outline-none focus:ring-2 focus:ring-zinc-900 dark:focus:ring-zinc-100 transition-all"
                    required
                  />
                </div>
                <div className="space-y-1.5">
                  <label className="block text-xs font-bold text-zinc-700 dark:text-zinc-300">
                    CVV ({expectedCvvLen} dígitos)
                  </label>
                  <div className="relative">
                    <input
                      type={showCvv ? 'text' : 'password'}
                      inputMode="numeric"
                      autoComplete="cc-csc"
                      disabled={isProcessing}
                      value={cvv}
                      onChange={e => setCvv(e.target.value.replace(/\D/g, '').slice(0, expectedCvvLen))}
                      placeholder={expectedCvvLen === 4 ? '1234' : '123'}
                      maxLength={expectedCvvLen}
                      className="w-full pl-3.5 pr-10 py-3 rounded-xl text-sm font-mono bg-zinc-50 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 focus:outline-none focus:ring-2 focus:ring-zinc-900 dark:focus:ring-zinc-100 transition-all"
                      required
                    />
                    <button
                      type="button"
                      tabIndex={-1}
                      onClick={() => setShowCvv(v => !v)}
                      className="absolute right-3 top-1/2 -translate-y-1/2 text-zinc-400 hover:text-zinc-700 dark:hover:text-zinc-200"
                    >
                      {showCvv ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                </div>
              </div>

              {/* Correo electrónico */}
              <div className="space-y-1.5">
                <label className="block text-xs font-bold text-zinc-700 dark:text-zinc-300">
                  Correo electrónico (para tu comprobante)
                </label>
                <input
                  type="email"
                  autoComplete="email"
                  disabled={isProcessing}
                  value={email}
                  onChange={e => setEmail(e.target.value)}
                  placeholder="tucorreo@ejemplo.com"
                  className="w-full px-3.5 py-3 rounded-xl text-sm bg-zinc-50 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 focus:outline-none focus:ring-2 focus:ring-zinc-900 dark:focus:ring-zinc-100 transition-all"
                  required
                />
              </div>

              {/* Botón de pago */}
              <button
                type="submit"
                disabled={isProcessing}
                style={{ backgroundColor: accentColor || '#e11d48' }}
                className="w-full py-3.5 px-5 rounded-2xl text-white font-black text-sm shadow-lg hover:brightness-110 active:scale-[0.99] transition-all flex items-center justify-center gap-2 disabled:opacity-75 whitespace-nowrap shrink-0"
              >
                {isProcessing ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin shrink-0" />
                    <span>{processingLabel}</span>
                  </>
                ) : (
                  <>
                    <Lock className="w-4 h-4 shrink-0" />
                    <span>Pagar S/ {amountFormatted}</span>
                  </>
                )}
              </button>
            </form>
          ) : (
            <form onSubmit={handleSubmitYape} className="space-y-4">
              {/* Tarjeta guía Yape */}
              <div className="rounded-2xl p-4 bg-[#742384]/10 dark:bg-[#742384]/25 border border-[#742384]/25 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span className="inline-flex items-center justify-center px-2.5 py-1 rounded-lg bg-[#742384] text-white text-xs font-black tracking-tight">
                      Yape
                    </span>
                    <span className="text-xs font-extrabold text-[#742384] dark:text-purple-200">
                      Aprueba con tu código de 6 dígitos
                    </span>
                  </div>
                  <a
                    href="https://app.yape.com.pe"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 text-[11px] font-bold text-[#742384] dark:text-purple-300 hover:underline whitespace-nowrap shrink-0"
                  >
                    <span>Abrir Yape</span>
                    <ExternalLink className="w-3 h-3" />
                  </a>
                </div>
                <ol className="text-[11px] text-zinc-700 dark:text-zinc-300 space-y-1 list-decimal list-inside leading-relaxed">
                  <li>
                    Abre tu app <strong>Yape</strong> y entra a <strong>Aprobar compras</strong>.
                  </li>
                  <li>Copia el código de 6 dígitos (vigente por 2 minutos) y pégalo aquí.</li>
                </ol>
              </div>

              {/* Número de celular Yape */}
              <div className="space-y-1.5">
                <label className="block text-xs font-bold text-zinc-700 dark:text-zinc-300">
                  Celular afiliado a Yape
                </label>
                <div className="flex items-center rounded-xl bg-zinc-50 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 focus-within:ring-2 focus-within:ring-[#742384] overflow-hidden">
                  <span className="px-3.5 py-3 text-sm font-bold text-zinc-500 border-r border-zinc-200 dark:border-zinc-800 bg-zinc-100/70 dark:bg-zinc-800/60 select-none">
                    +51
                  </span>
                  <input
                    ref={yapePhoneInputRef}
                    type="tel"
                    inputMode="numeric"
                    disabled={isProcessing}
                    value={yapePhone}
                    onChange={e => setYapePhone(e.target.value.replace(/\D/g, '').slice(0, 9))}
                    placeholder="999 888 777"
                    maxLength={9}
                    className="flex-1 px-3.5 py-3 text-sm font-mono bg-transparent focus:outline-none"
                    required
                  />
                </div>
              </div>

              {/* 6 casillas del código de aprobación */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <label className="block text-xs font-bold text-zinc-700 dark:text-zinc-300">
                    Código de aprobación Yape
                  </label>
                  <button
                    type="button"
                    disabled={isProcessing}
                    onClick={handlePasteOtpFromClipboard}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-bold bg-[#742384]/10 text-[#742384] dark:text-purple-300 hover:bg-[#742384]/20 transition-colors whitespace-nowrap shrink-0"
                  >
                    <ClipboardPaste className="w-3 h-3 shrink-0" />
                    <span>Pegar código</span>
                  </button>
                </div>
                <div className="grid grid-cols-6 gap-2">
                  {otpDigits.map((digit, idx) => (
                    <input
                      key={idx}
                      ref={el => {
                        otpRefs.current[idx] = el;
                      }}
                      type="text"
                      inputMode="numeric"
                      autoComplete={idx === 0 ? 'one-time-code' : 'off'}
                      disabled={isProcessing}
                      value={digit}
                      onChange={e => handleOtpChange(idx, e.target.value)}
                      onKeyDown={e => handleOtpKeyDown(idx, e)}
                      aria-label={`Dígito ${idx + 1} del código Yape`}
                      className="h-12 w-full text-center text-lg font-black font-mono rounded-xl bg-zinc-50 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 focus:outline-none focus:ring-2 focus:ring-[#742384] transition-all"
                    />
                  ))}
                </div>
                {pasteHint && (
                  <p className="text-[11px] text-zinc-500 dark:text-zinc-400">{pasteHint}</p>
                )}
                <p className="text-[11px] text-zinc-500 dark:text-zinc-400">
                  Al completar el 6.º dígito confirmaremos tu Yape automáticamente.
                </p>
              </div>

              {/* Correo opcional para comprobante */}
              <div className="space-y-1.5">
                <label className="block text-xs font-bold text-zinc-700 dark:text-zinc-300">
                  Correo para tu comprobante
                </label>
                <input
                  type="email"
                  autoComplete="email"
                  disabled={isProcessing}
                  value={email}
                  onChange={e => setEmail(e.target.value)}
                  placeholder="tucorreo@ejemplo.com"
                  className="w-full px-3.5 py-3 rounded-xl text-sm bg-zinc-50 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 focus:outline-none focus:ring-2 focus:ring-[#742384] transition-all"
                />
              </div>

              {/* Botón Yapear */}
              <button
                type="submit"
                disabled={isProcessing}
                className="w-full py-3.5 px-5 rounded-2xl bg-[#742384] hover:bg-[#5e1b6c] text-white font-black text-sm shadow-lg active:scale-[0.99] transition-all flex items-center justify-center gap-2 disabled:opacity-75 whitespace-nowrap shrink-0"
              >
                {isProcessing ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin shrink-0" />
                    <span>{processingLabel}</span>
                  </>
                ) : (
                  <>
                    <CheckCircle2 className="w-4 h-4 shrink-0" />
                    <span>Yapear S/ {amountFormatted}</span>
                  </>
                )}
              </button>
            </form>
          )}

          {/* Pie de seguridad + accesos rápidos a QR / Checkout clásico */}
          <div className="pt-2 border-t border-zinc-100 dark:border-zinc-800/80 space-y-2 text-center">
            <div className="flex items-center justify-center gap-1.5 text-[11px] text-zinc-500 dark:text-zinc-400">
              <Lock className="w-3 h-3 text-emerald-500 shrink-0" />
              <span>Pago cifrado de extremo a extremo vía <strong>Culqi · PCI-DSS</strong></span>
            </div>
            {!isProcessing && (canSwitchToWalletQr || onFallbackClassic) && (
              <div className="flex flex-wrap items-center justify-center gap-3 pt-0.5">
                {canSwitchToWalletQr && (
                  <button
                    type="button"
                    onClick={() => onFallbackClassic?.('billetera_qr')}
                    className="inline-flex items-center gap-1.5 text-[11px] font-bold text-[#742384] dark:text-purple-300 hover:underline underline-offset-2 transition-colors whitespace-nowrap shrink-0"
                  >
                    <QrCode className="w-3.5 h-3.5 shrink-0" />
                    <span>Pagar con Plin / QR Interoperable</span>
                  </button>
                )}
                {onFallbackClassic && (
                  <button
                    type="button"
                    onClick={() => onFallbackClassic(showClassicMultipayLink ? 'auto' : 'yape_classic')}
                    className="text-[11px] font-bold text-zinc-500 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-white underline underline-offset-2 transition-colors whitespace-nowrap shrink-0"
                  >
                    {activeTab === 'yape'
                      ? 'Usar ventana clásica de Culqi'
                      : '¿Prefieres PagoEfectivo, Banca Móvil o Agentes?'}
                  </button>
                )}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
