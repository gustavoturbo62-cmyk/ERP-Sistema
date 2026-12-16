import React, { useState, useEffect, useRef, useId } from 'react';
import { Order } from '../../types/catalog';
import { useHR } from '../../context/HRContext';
import { useRBAC } from '../../context/RBACContext';
import { useSettings } from '../../context/SettingsContext';
import { verifyTotpCode, getTotpRemainingSeconds } from '../../utils/totp';
import { getAuthHeaders } from '../../utils/diskPersistence';
import {
  ShieldAlert,
  KeyRound,
  Trash2,
  X,
  AlertCircle,
  Clock,
  Lock,
} from 'lucide-react';

interface OrderDeleteTotpModalProps {
  order: Order | null;
  branchName: string;
  onClose: () => void;
  onAuthorizedDelete: (order: Order, authSource: 'master' | 'personal') => void;
}

export const OrderDeleteTotpModal: React.FC<OrderDeleteTotpModalProps> = ({
  order,
  branchName,
  onClose,
  onAuthorizedDelete,
}) => {
  const { securityPolicy, getEmployeeProfile } = useHR();
  const { currentUser } = useRBAC();
  const { customization } = useSettings();

  const dialogRef = useRef<HTMLDialogElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const titleId = useId();
  const inputId = useId();
  const errorId = useId();

  const [code, setCode] = useState('');
  const [error, setError] = useState('');
  const [isVerifying, setIsVerifying] = useState(false);
  const [remainingSeconds, setRemainingSeconds] = useState(() => getTotpRemainingSeconds());
  const [shakeKey, setShakeKey] = useState(0);

  // Sync native <dialog> open/close state
  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    if (order) {
      setCode('');
      setError('');
      setIsVerifying(false);
      if (!dialog.open) {
        dialog.showModal();
      }
      requestAnimationFrame(() => {
        inputRef.current?.focus();
      });
    } else if (dialog.open) {
      dialog.close();
    }
  }, [order]);

  // Live 30s TOTP window countdown while open
  useEffect(() => {
    if (!order) return;
    setRemainingSeconds(getTotpRemainingSeconds());
    const interval = window.setInterval(() => {
      setRemainingSeconds(getTotpRemainingSeconds());
    }, 1000);
    return () => window.clearInterval(interval);
  }, [order]);

  const verifyAndDelete = async (candidate: string) => {
    if (!order || isVerifying) return;
    const clean = candidate.replace(/\D/g, '').slice(0, 6);
    if (clean.length !== 6) {
      setError('Ingresa los 6 dígitos actuales de Google Authenticator.');
      setShakeKey((k) => k + 1);
      inputRef.current?.focus();
      return;
    }

    setIsVerifying(true);
    setError('');

    try {
      let matchedSource: 'master' | 'personal' | null = null;
      let serverTimeMs: number | null = null;

      // 0. Validar primero en el servidor (hora NTP exacta del VPS + llaves canónicas de MySQL)
      try {
        const resp = await fetch('/api/auth.php', {
          method: 'POST',
          credentials: 'same-origin',
          headers: { 'Content-Type': 'application/json', ...getAuthHeaders() },
          body: JSON.stringify({ action: 'verify_totp', totpCode: clean }),
          signal: AbortSignal.timeout(6000),
        });
        if (resp.ok) {
          const data = await resp.json().catch(() => null);
          if (data && typeof data.serverTimeMs === 'number') {
            serverTimeMs = data.serverTimeMs;
          }
          if (data?.valid && (data.source === 'master' || data.source === 'personal')) {
            matchedSource = data.source;
          }
        }
      } catch {
        // Fallback local si el servidor no responde
      }

      const referenceTs = serverTimeMs ?? Date.now();

      // 1. Check Corporate Master Google Authenticator Secret (usando hora del servidor si disponible, ±60s)
      if (!matchedSource && securityPolicy.allowMasterTotpUnlock && securityPolicy.masterTotpSecret) {
        const masterResult = await verifyTotpCode(securityPolicy.masterTotpSecret, clean, 2, referenceTs);
        if (masterResult.valid) {
          matchedSource = 'master';
        }
      }

      // 2. Check Current User's Personal Google Authenticator Secret
      if (!matchedSource && securityPolicy.allowPersonalTotpUnlock && currentUser) {
        const profile = getEmployeeProfile(currentUser);
        if (profile.totpEnabled && profile.personalTotpSecret) {
          const personalResult = await verifyTotpCode(profile.personalTotpSecret, clean, 2, referenceTs);
          if (personalResult.valid) {
            matchedSource = 'personal';
          }
        }
      }

      if (!matchedSource) {
        setError(
          'Código inválido o expirado. Verifica que tu Google Authenticator esté vinculado al QR vigente en RRHH → Seguridad TOTP.'
        );
        setShakeKey((k) => k + 1);
        setIsVerifying(false);
        inputRef.current?.focus();
        inputRef.current?.select();
        return;
      }

      onAuthorizedDelete(order, matchedSource);
      onClose();
    } catch {
      setError('No se pudo validar el código de seguridad. Intenta nuevamente.');
      setIsVerifying(false);
    }
  };

  const handleCodeChange = (raw: string) => {
    const clean = raw.replace(/\D/g, '').slice(0, 6);
    setCode(clean);
    if (error) setError('');
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    void verifyAndDelete(code);
  };

  const handleNativeClose = () => {
    if (dialogRef.current) {
      dialogRef.current.returnValue = '';
    }
    onClose();
  };

  const modalStyle = customization.modalStyle || 'halo';
  const surfaceClass =
    modalStyle === 'frost'
      ? 'bg-white/95 dark:bg-zinc-900/95 backdrop-blur-xl border border-zinc-200/80 dark:border-zinc-700/80'
      : modalStyle === 'executive'
      ? 'bg-white dark:bg-zinc-950 border border-zinc-300 dark:border-zinc-800'
      : 'bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800';

  const progressPct = Math.max(0, Math.min(100, (remainingSeconds / 30) * 100));

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby={titleId}
      onClose={handleNativeClose}
      onClick={(e) => {
        if (e.target === e.currentTarget) {
          onClose();
        }
      }}
      className="backdrop:bg-zinc-950/65 backdrop:backdrop-blur-xs bg-transparent p-4 m-auto w-full max-w-lg open:animate-[fadeIn_180ms_cubic-bezier(0.23,1,0.32,1)]"
    >
      {order && (
        <div
          key={shakeKey}
          className={`rounded-2xl shadow-2xl overflow-hidden text-zinc-900 dark:text-zinc-100 ${surfaceClass}`}
        >
          {/* Top danger hairline */}
          <div className="h-1 w-full bg-rose-600" />

          {/* Header */}
          <div className="px-6 pt-5 pb-4 flex items-start justify-between gap-4 border-b border-zinc-200/80 dark:border-zinc-800">
            <div className="flex items-start gap-3 min-w-0">
              <div className="w-10 h-10 rounded-xl bg-rose-500/10 border border-rose-500/20 text-rose-600 dark:text-rose-400 flex items-center justify-center shrink-0">
                <ShieldAlert className="w-5 h-5" strokeWidth={1.75} />
              </div>
              <div className="min-w-0">
                <h3
                  id={titleId}
                  className="text-base font-semibold text-zinc-950 dark:text-white leading-snug"
                >
                  Eliminar pedido {order.orderNumber}
                </h3>
                <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5">
                  Acción permanente protegida con Google Authenticator
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Cerrar verificación"
              className="p-1.5 rounded-lg text-zinc-400 hover:text-zinc-700 dark:hover:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-800 transition-colors shrink-0"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {/* Body */}
          <form onSubmit={handleSubmit} className="px-6 py-5 space-y-5">
            {/* Order Summary Card */}
            <div className="p-3.5 rounded-xl bg-zinc-50 dark:bg-zinc-950/70 border border-zinc-200/80 dark:border-zinc-800 space-y-2 text-xs">
              <div className="flex items-center justify-between gap-3">
                <span className="text-zinc-500 dark:text-zinc-400">Cliente</span>
                <span className="font-medium text-zinc-900 dark:text-zinc-100 truncate max-w-[240px]">
                  {order.customerName}
                </span>
              </div>
              <div className="flex items-center justify-between gap-3">
                <span className="text-zinc-500 dark:text-zinc-400">Sucursal y fecha</span>
                <span className="text-zinc-700 dark:text-zinc-300 tabular-nums truncate">
                  {branchName} ·{' '}
                  {new Date(order.createdAt).toLocaleDateString('es-PE', {
                    day: '2-digit',
                    month: 'short',
                    year: 'numeric',
                  })}
                </span>
              </div>
              <div className="flex items-center justify-between gap-3 pt-1.5 border-t border-zinc-200/70 dark:border-zinc-800">
                <span className="text-zinc-500 dark:text-zinc-400">Importe del pedido</span>
                <span className="font-semibold text-sm text-zinc-950 dark:text-white tabular-nums">
                  S/ {order.total.toFixed(2)}
                </span>
              </div>
            </div>

            {/* TOTP Input */}
            <div className="space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <label
                  htmlFor={inputId}
                  className="text-xs font-medium text-zinc-700 dark:text-zinc-300 flex items-center gap-1.5"
                >
                  <KeyRound className="w-3.5 h-3.5 text-zinc-400" strokeWidth={1.75} />
                  <span>Código de Google Authenticator (6 dígitos)</span>
                </label>
                <span className="inline-flex items-center gap-1 text-[11px] font-mono tabular-nums text-zinc-500 dark:text-zinc-400 shrink-0">
                  <Clock className="w-3 h-3" />
                  <span>{remainingSeconds}s</span>
                </span>
              </div>

              <div className="relative">
                <input
                  ref={inputRef}
                  id={inputId}
                  type="text"
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  maxLength={6}
                  value={code}
                  onChange={(e) => handleCodeChange(e.target.value)}
                  aria-invalid={Boolean(error)}
                  aria-describedby={error ? errorId : undefined}
                  placeholder="000000"
                  className={`w-full h-12 px-4 rounded-xl bg-white dark:bg-zinc-950 border text-center font-mono text-xl tracking-[0.45em] tabular-nums text-zinc-950 dark:text-white placeholder:text-zinc-300 dark:placeholder:text-zinc-700 focus:outline-none transition-colors ${
                    error
                      ? 'border-rose-500 focus:border-rose-500 ring-2 ring-rose-500/15'
                      : 'border-zinc-300 dark:border-zinc-700 focus:border-zinc-900 dark:focus:border-zinc-300'
                  }`}
                />
              </div>

              {/* 30s TOTP freshness bar */}
              <div className="h-1 w-full rounded-full bg-zinc-100 dark:bg-zinc-800 overflow-hidden">
                <div
                  className={`h-full transition-[width,background-color] duration-500 ease-out ${
                    remainingSeconds <= 6 ? 'bg-amber-500' : 'bg-zinc-400 dark:bg-zinc-500'
                  }`}
                  style={{ width: `${progressPct}%` }}
                />
              </div>

              {error ? (
                <div
                  id={errorId}
                  role="alert"
                  className="flex items-start gap-2 p-2.5 rounded-xl bg-rose-500/10 border border-rose-500/20 text-xs text-rose-700 dark:text-rose-300"
                >
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{error}</span>
                </div>
              ) : (
                <p className="text-[11px] text-zinc-500 dark:text-zinc-400 flex items-center gap-1.5">
                  <Lock className="w-3 h-3 shrink-0" />
                  <span>
                    Acepta la llave maestra de supervisión o tu Google Authenticator personal.
                  </span>
                </p>
              )}
            </div>

            {/* Single-line Modal Actions */}
            <div className="pt-2 border-t border-zinc-200/80 dark:border-zinc-800 flex items-center justify-end gap-2.5">
              <button
                type="button"
                onClick={onClose}
                disabled={isVerifying}
                className="min-h-[40px] px-4 py-2 rounded-xl border border-zinc-200 dark:border-zinc-700 hover:bg-zinc-100 dark:hover:bg-zinc-800 text-xs font-medium text-zinc-700 dark:text-zinc-200 whitespace-nowrap shrink-0 transition-colors active:scale-[0.98]"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={isVerifying || code.length !== 6}
                className="min-h-[40px] px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 disabled:opacity-45 disabled:pointer-events-none text-white text-xs font-medium inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-[background-color,opacity,transform] duration-150 active:scale-[0.98]"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>{isVerifying ? 'Verificando...' : 'Confirmar eliminación'}</span>
              </button>
            </div>
          </form>
        </div>
      )}
    </dialog>
  );
};
