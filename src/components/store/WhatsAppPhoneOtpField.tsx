import React, { useCallback, useEffect, useId, useRef, useState } from 'react';
import { CheckCircle2, Loader2, MessageCircle, RefreshCw, ShieldCheck } from 'lucide-react';
import {
  fetchWhatsAppOtpStatus,
  requestWhatsAppOtp,
  verifyWhatsAppOtp,
} from '../../utils/whatsappService';

export interface WhatsAppOtpFieldState {
  otpRequired: boolean;
  verified: boolean;
  verificationToken: string;
  verifiedPhone: string;
}

interface WhatsAppPhoneOtpFieldProps {
  phone: string;
  branchId?: string;
  brandName?: string;
  isLightTheme?: boolean;
  accentColor?: string;
  onStateChange: (state: WhatsAppOtpFieldState) => void;
}

function cleanPhoneDigits(raw: string): string {
  const digits = String(raw || '').replace(/\D/g, '');
  if (digits.length === 11 && digits.startsWith('519')) return digits.slice(2);
  if (digits.length === 12 && digits.startsWith('0519')) return digits.slice(3);
  return digits;
}

export const WhatsAppPhoneOtpField: React.FC<WhatsAppPhoneOtpFieldProps> = ({
  phone,
  branchId,
  brandName,
  isLightTheme = false,
  accentColor = '#10b981',
  onStateChange,
}) => {
  const otpInputId = useId();
  const otpHintId = useId();
  const otpInputRef = useRef<HTMLInputElement>(null);

  const [otpEnabled, setOtpEnabled] = useState(false);
  const [checkedStatus, setCheckedStatus] = useState(false);
  const [step, setStep] = useState<'idle' | 'sent' | 'verified'>('idle');
  const [otpCode, setOtpCode] = useState('');
  const [maskedPhone, setMaskedPhone] = useState('');
  const [verifiedPhone, setVerifiedPhone] = useState('');
  const [verificationToken, setVerificationToken] = useState('');
  const [cooldownSec, setCooldownSec] = useState(0);
  const [isSending, setIsSending] = useState(false);
  const [isVerifying, setIsVerifying] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const normalizedDigits = cleanPhoneDigits(phone);
  const isValidPhone = normalizedDigits.length >= 9;

  // Consultar al servidor si el OTP por WhatsApp está activo
  useEffect(() => {
    let cancelled = false;
    void fetchWhatsAppOtpStatus(branchId).then((res) => {
      if (cancelled) return;
      const active = Boolean(res.ok && res.enabled);
      setOtpEnabled(active);
      setCheckedStatus(true);
    });
    return () => {
      cancelled = true;
    };
  }, [branchId]);

  // Si el usuario cambia el número después de solicitar o verificar, reiniciar el estado OTP
  useEffect(() => {
    if (verifiedPhone && cleanPhoneDigits(verifiedPhone) !== normalizedDigits) {
      setStep('idle');
      setOtpCode('');
      setVerifiedPhone('');
      setVerificationToken('');
      setErrorMsg(null);
    } else if (step === 'sent' && maskedPhone && !isValidPhone) {
      setStep('idle');
      setOtpCode('');
    }
  }, [normalizedDigits, verifiedPhone, step, maskedPhone, isValidPhone]);

  // Notificar al formulario padre cada cambio de estado
  useEffect(() => {
    if (!checkedStatus) return;
    onStateChange({
      otpRequired: otpEnabled,
      verified: step === 'verified' && Boolean(verifiedPhone),
      verificationToken: step === 'verified' ? verificationToken : '',
      verifiedPhone: step === 'verified' ? verifiedPhone : '',
    });
  }, [checkedStatus, otpEnabled, step, verificationToken, verifiedPhone, onStateChange]);

  // Temporizador de reenvío
  useEffect(() => {
    if (cooldownSec <= 0) return;
    const timer = window.setInterval(() => {
      setCooldownSec((prev) => (prev <= 1 ? 0 : prev - 1));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [cooldownSec]);

  const handleRequestCode = useCallback(async () => {
    if (!isValidPhone || isSending || cooldownSec > 0) return;
    setErrorMsg(null);
    setIsSending(true);
    const res = await requestWhatsAppOtp({
      phone: normalizedDigits,
      branchId,
      brandName,
    });
    setIsSending(false);
    if (!res.ok) {
      setErrorMsg(res.error || 'No se pudo enviar el código por WhatsApp.');
      if (typeof res.retryAfterSeconds === 'number' && res.retryAfterSeconds > 0) {
        setCooldownSec(res.retryAfterSeconds);
      }
      return;
    }
    setStep('sent');
    setOtpCode('');
    setMaskedPhone(res.maskedPhone || `+51 ${normalizedDigits}`);
    setCooldownSec(res.resendAfterSeconds || 60);
    window.setTimeout(() => {
      otpInputRef.current?.focus();
    }, 60);
  }, [isValidPhone, isSending, cooldownSec, normalizedDigits, branchId, brandName]);

  const handleVerifyCode = useCallback(
    async (explicitCode?: string) => {
      const cleanCode = (explicitCode ?? otpCode).replace(/\D/g, '').slice(0, 6);
      if (cleanCode.length !== 6 || isVerifying) return;
      setErrorMsg(null);
      setIsVerifying(true);
      const res = await verifyWhatsAppOtp({
        phone: normalizedDigits,
        code: cleanCode,
      });
      setIsVerifying(false);
      if (!res.ok) {
        setErrorMsg(res.error || 'Código incorrecto o expirado.');
        return;
      }
      setStep('verified');
      setVerifiedPhone(normalizedDigits);
      setVerificationToken(res.verificationToken || '');
      setErrorMsg(null);
    },
    [otpCode, isVerifying, normalizedDigits]
  );

  const handleOtpInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const digits = e.target.value.replace(/\D/g, '').slice(0, 6);
    setOtpCode(digits);
    setErrorMsg(null);
    if (digits.length === 6) {
      void handleVerifyCode(digits);
    }
  };

  if (!checkedStatus || !otpEnabled) {
    return null;
  }

  if (step === 'verified') {
    return (
      <div
        className={`mt-2 px-3 py-2 rounded-xl border flex items-center justify-between gap-2 text-xs font-bold ${
          isLightTheme
            ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
            : 'bg-emerald-500/10 border-emerald-500/30 text-emerald-300'
        }`}
      >
        <span className="inline-flex items-center gap-1.5 min-w-0">
          <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0" />
          <span className="truncate">WhatsApp verificado ({maskedPhone || `+51 ${verifiedPhone}`})</span>
        </span>
        <ShieldCheck className="w-4 h-4 text-emerald-500 shrink-0" />
      </div>
    );
  }

  return (
    <div
      className={`mt-2 p-3 rounded-xl border space-y-2.5 ${
        isLightTheme
          ? 'bg-emerald-50/60 border-emerald-200/80 text-zinc-800'
          : 'bg-neutral-950/90 border-emerald-500/25 text-neutral-100'
      }`}
    >
      {step === 'idle' ? (
        <div className="flex items-center justify-between gap-2.5">
          <div className="min-w-0">
            <p className="text-[11px] font-bold leading-snug">
              Verifica tu WhatsApp con un código OTP
            </p>
            <p
              className={`text-[10px] leading-snug ${
                isLightTheme ? 'text-zinc-500' : 'text-neutral-400'
              }`}
            >
              Te enviaremos 6 dígitos para confirmar tu número.
            </p>
          </div>
          <button
            type="button"
            disabled={!isValidPhone || isSending}
            onClick={handleRequestCode}
            style={isValidPhone && !isSending ? { backgroundColor: accentColor } : undefined}
            className={`px-3 py-2 rounded-lg text-[11px] font-black inline-flex items-center gap-1.5 transition-all whitespace-nowrap shrink-0 ${
              isValidPhone && !isSending
                ? 'text-white shadow-sm hover:opacity-95 active:scale-[0.98]'
                : isLightTheme
                ? 'bg-zinc-200 text-zinc-400 cursor-not-allowed'
                : 'bg-neutral-800 text-neutral-500 cursor-not-allowed'
            }`}
          >
            {isSending ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <MessageCircle className="w-3.5 h-3.5" />
            )}
            <span>{isSending ? 'Enviando...' : 'Enviar código'}</span>
          </button>
        </div>
      ) : (
        <div className="space-y-2">
          <div className="flex items-center justify-between gap-2">
            <label
              htmlFor={otpInputId}
              className={`text-[11px] font-extrabold uppercase tracking-wide ${
                isLightTheme ? 'text-emerald-800' : 'text-emerald-300'
              }`}
            >
              Código OTP de WhatsApp
            </label>
            <button
              type="button"
              disabled={cooldownSec > 0 || isSending}
              onClick={handleRequestCode}
              className={`text-[11px] font-bold inline-flex items-center gap-1 whitespace-nowrap shrink-0 transition-colors ${
                cooldownSec > 0 || isSending
                  ? isLightTheme
                    ? 'text-zinc-400 cursor-not-allowed'
                    : 'text-neutral-500 cursor-not-allowed'
                  : isLightTheme
                  ? 'text-emerald-700 hover:text-emerald-900'
                  : 'text-emerald-400 hover:text-emerald-300'
              }`}
            >
              <RefreshCw className={`w-3 h-3 ${isSending ? 'animate-spin' : ''}`} />
              <span>{cooldownSec > 0 ? `Reenviar en ${cooldownSec}s` : 'Reenviar código'}</span>
            </button>
          </div>

          {/* Instrucción colocada arriba del input para evitar que el teclado móvil la oculte */}
          <p
            id={otpHintId}
            className={`text-[11px] leading-snug ${
              isLightTheme ? 'text-zinc-600' : 'text-neutral-400'
            }`}
          >
            Ingresa el código de 6 dígitos enviado por WhatsApp a{' '}
            <strong className={isLightTheme ? 'text-zinc-900' : 'text-white'}>{maskedPhone}</strong>.
          </p>

          <div className="flex items-center gap-2">
            <input
              ref={otpInputRef}
              id={otpInputId}
              name="whatsapp_otp"
              type="text"
              inputMode="numeric"
              autoComplete="one-time-code"
              pattern="\d{6}"
              maxLength={6}
              aria-describedby={otpHintId}
              value={otpCode}
              onChange={handleOtpInputChange}
              placeholder="000000"
              className={`flex-1 min-w-0 min-h-[48px] px-3 py-2 rounded-xl border text-base font-mono font-black tracking-[0.35em] text-center transition-all focus:outline-none ${
                isLightTheme
                  ? 'bg-white border-emerald-300 text-zinc-900 placeholder-zinc-300 focus:border-emerald-600'
                  : 'bg-neutral-900 border-emerald-500/40 text-white placeholder-neutral-600 focus:border-emerald-400'
              }`}
            />
            <button
              type="button"
              disabled={otpCode.length !== 6 || isVerifying}
              onClick={() => void handleVerifyCode()}
              style={otpCode.length === 6 && !isVerifying ? { backgroundColor: accentColor } : undefined}
              className={`min-h-[48px] px-4 rounded-xl text-xs font-black inline-flex items-center justify-center gap-1.5 transition-all whitespace-nowrap shrink-0 ${
                otpCode.length === 6 && !isVerifying
                  ? 'text-white shadow-sm hover:opacity-95 active:scale-[0.98]'
                  : isLightTheme
                  ? 'bg-zinc-200 text-zinc-400 cursor-not-allowed'
                  : 'bg-neutral-800 text-neutral-500 cursor-not-allowed'
              }`}
            >
              {isVerifying ? <Loader2 className="w-4 h-4 animate-spin" /> : <span>Verificar</span>}
            </button>
          </div>
        </div>
      )}

      {errorMsg && (
        <p
          role="alert"
          className={`text-[11px] font-bold ${
            isLightTheme ? 'text-rose-700' : 'text-rose-300'
          }`}
        >
          {errorMsg}
        </p>
      )}
    </div>
  );
};
