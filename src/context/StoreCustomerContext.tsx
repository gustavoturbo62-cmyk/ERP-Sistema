import React, { createContext, useContext, useState, useEffect, useMemo, useCallback, useRef } from 'react';
import { Order, OrderStatus } from '../types/catalog';
import {
  StoreCustomerAccount,
  SavedCustomerAddress,
  SavedRecurringPayment,
  CardBrand,
} from '../types/storeCustomer';
import { useOrderCatalog } from './OrderCatalogContext';
import { applyLoyaltyPointsCap } from './BenefitsContext';
import { useSettings } from './SettingsContext';
import { soundSynth } from '../utils/audio';
import { hashPassword, isHashedPassword, verifyPassword } from '../utils/passwordHash';
import { syncGoogleWalletPointsInBackground } from '../utils/googleWallet';
import { matchesConfiguredAdminLocation } from '../utils/adminRoute';

const ACCOUNTS_KEY = 'kh_store_customer_accounts_v1';
const DELETED_ACCOUNT_IDS_KEY = 'kh_store_deleted_account_ids_v1';

function isAccountTombstoned(accountId: string | null | undefined): boolean {
  if (!accountId) return false;
  try {
    const raw = localStorage.getItem(DELETED_ACCOUNT_IDS_KEY);
    const list = raw ? JSON.parse(raw) : [];
    return Array.isArray(list) && list.includes(accountId);
  } catch {
    return false;
  }
}

function markAccountTombstoned(accountId: string | null | undefined): void {
  if (!accountId) return;
  try {
    const raw = localStorage.getItem(DELETED_ACCOUNT_IDS_KEY);
    const list = raw ? JSON.parse(raw) : [];
    const next = Array.from(new Set([...(Array.isArray(list) ? list : []), accountId])).slice(-200);
    localStorage.setItem(DELETED_ACCOUNT_IDS_KEY, JSON.stringify(next));
  } catch {
    // ignore
  }
}
const ACTIVE_ACCOUNT_ID_KEY = 'kh_store_active_customer_id_v1';
const CUSTOMER_TOKEN_KEY = 'kh_store_customer_token_v1';
const GUEST_ORDER_IDS_KEY = 'kh_store_device_order_ids_v1';

function getCustomerToken(): string {
  try {
    return localStorage.getItem(CUSTOMER_TOKEN_KEY) || '';
  } catch {
    return '';
  }
}

function setCustomerToken(token: string): void {
  try {
    if (token) localStorage.setItem(CUSTOMER_TOKEN_KEY, token);
    else localStorage.removeItem(CUSTOMER_TOKEN_KEY);
  } catch {
    // ignore
  }
}

function normalizeDigits(value: string): string {
  return value.replace(/\D/g, '').slice(-9);
}

export function normalizePeruLocalPhone(raw: string): string {
  const digits = raw.replace(/\D/g, '');
  if (digits.length === 11 && digits.startsWith('519')) {
    return digits.slice(2);
  }
  if (digits.length === 12 && digits.startsWith('0519')) {
    return digits.slice(3);
  }
  if (digits.length === 9 && digits.startsWith('9')) {
    return digits;
  }
  return raw.trim();
}

export function detectCardBrand(cardNumber: string): CardBrand {
  const clean = cardNumber.replace(/\D/g, '');
  if (/^4/.test(clean)) return 'Visa';
  if (/^(5[1-5]|2[2-7])/.test(clean)) return 'Mastercard';
  if (/^3[47]/.test(clean)) return 'Amex';
  if (/^3(?:0[0-5]|[68])/.test(clean)) return 'Diners';
  return 'Tarjeta';
}

function loadAccounts(): StoreCustomerAccount[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = localStorage.getItem(ACCOUNTS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function loadActiveCustomerId(): string | null {
  if (typeof window === 'undefined') return null;
  try {
    return localStorage.getItem(ACTIVE_ACCOUNT_ID_KEY) || null;
  } catch {
    return null;
  }
}

function loadGuestOrderIds(): string[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = localStorage.getItem(GUEST_ORDER_IDS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((x): x is string => typeof x === 'string') : [];
  } catch {
    return [];
  }
}

const OWN_ORDERS_SNAPSHOT_KEY = 'kh_store_device_orders_v1';

function loadOwnSnapshots(): Order[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = localStorage.getItem(OWN_ORDERS_SNAPSHOT_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? (parsed as Order[]) : [];
  } catch {
    return [];
  }
}

interface RegisterPayload {
  fullName: string;
  email: string;
  phone: string;
  dni?: string;
  password: string;
  otpVerificationToken?: string;
  phoneVerified?: boolean;
}

interface UpdateProfilePayload {
  fullName: string;
  email: string;
  phone: string;
  dni: string;
}

interface StoreCustomerContextType {
  currentCustomer: StoreCustomerAccount | null;
  allCustomerAccounts: StoreCustomerAccount[];
  customerOrders: Order[];
  activeCustomerOrdersCount: number;
  registerCustomer: (data: RegisterPayload) => Promise<{ ok: boolean; error?: string }>;
  loginCustomer: (identifier: string, password: string) => Promise<{ ok: boolean; error?: string }>;
  logoutCustomer: () => void;
  updateCustomerProfile: (data: UpdateProfilePayload) => { ok: boolean; error?: string };
  addCustomerAddress: (addr: Omit<SavedCustomerAddress, 'id'>) => SavedCustomerAddress;
  removeCustomerAddress: (addressId: string) => void;
  setDefaultCustomerAddress: (addressId: string) => void;
  addRecurringPayment: (pm: Omit<SavedRecurringPayment, 'id'>) => SavedRecurringPayment;
  removeRecurringPayment: (paymentId: string) => void;
  setDefaultRecurringPayment: (paymentId: string) => void;
  recordStoreOrder: (orderId: string) => void;
  awardCustomerPoints: (pointsDelta: number, reason: string, orderNumber?: string) => void;
  redeemCustomerPoints: (pointsCost: number, rewardTitle: string, orderNumber?: string) => boolean;
  adjustAccountPointsById: (accountId: string, delta: number, reason: string) => void;
}

const StoreCustomerContext = createContext<StoreCustomerContextType | undefined>(undefined);

export const StoreCustomerProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { orders, customers, upsertCustomer } = useOrderCatalog();
  const { activeTenant, dispatchToast, openNoticeModal } = useSettings();

  const [accounts, setAccounts] = useState<StoreCustomerAccount[]>(loadAccounts);
  const accountsRef = useRef<StoreCustomerAccount[]>(accounts);
  useEffect(() => {
    accountsRef.current = accounts;
  }, [accounts]);
  const [activeCustomerId, setActiveCustomerId] = useState<string | null>(loadActiveCustomerId);
  const [guestOrderIds, setGuestOrderIds] = useState<string[]>(loadGuestOrderIds);

  useEffect(() => {
    try {
      localStorage.setItem(ACCOUNTS_KEY, JSON.stringify(accounts));
    } catch {
      // noop
    }
  }, [accounts]);

  // Escuchar cuentas creadas automáticamente por el Bot de WhatsApp (SSE o sync)
  useEffect(() => {
    const onBotCustomerCreated = (ev: Event) => {
      const raw = (ev as CustomEvent<Partial<StoreCustomerAccount>>).detail;
      if (!raw || !raw.id || !raw.fullName) return;
      const nowIso = new Date().toISOString();
      const incomingPhone = normalizeDigits(raw.phone || '');
      const normalizedAccount: StoreCustomerAccount = {
        id: raw.id,
        fullName: raw.fullName,
        dni: raw.dni || '',
        phone: raw.phone || incomingPhone,
        phoneVerified: raw.phoneVerified ?? true,
        phoneVerifiedAt: raw.phoneVerifiedAt || nowIso,
        email: raw.email || '',
        password: raw.password || String(Math.floor(100000 + Math.random() * 900000)),
        addresses: Array.isArray(raw.addresses) ? raw.addresses : [],
        paymentMethods: Array.isArray(raw.paymentMethods) ? raw.paymentMethods : [],
        orderIds: Array.isArray(raw.orderIds) ? raw.orderIds : [],
        points: Number(raw.points || 0),
        pointsHistory: Array.isArray(raw.pointsHistory) ? raw.pointsHistory : [],
        createdAt: raw.createdAt || nowIso,
        updatedAt: raw.updatedAt || nowIso,
      };

      let wasNew = false;
      setAccounts((prev) => {
        const idx = prev.findIndex(
          (a) =>
            a.id === normalizedAccount.id ||
            (incomingPhone && normalizeDigits(a.phone) === incomingPhone)
        );
        if (idx !== -1) {
          const next = [...prev];
          next[idx] = {
            ...next[idx],
            fullName: normalizedAccount.fullName || next[idx].fullName,
            dni: normalizedAccount.dni || next[idx].dni,
            email: normalizedAccount.email || next[idx].email,
            phoneVerified: true,
            addresses:
              normalizedAccount.addresses.length > 0 && (next[idx].addresses || []).length === 0
                ? normalizedAccount.addresses
                : next[idx].addresses || [],
            updatedAt: nowIso,
          };
          return next;
        }
        wasNew = true;
        return [normalizedAccount, ...prev];
      });

      const primaryAddr = normalizedAccount.addresses[0];
      upsertCustomer({
        fullName: normalizedAccount.fullName,
        dni: normalizedAccount.dni,
        whatsapp: normalizedAccount.phone,
        email: normalizedAccount.email,
        address: primaryAddr?.streetAddress || '',
        reference: primaryAddr?.reference || 'Registrado automáticamente desde Bot WhatsApp',
        tenantId: activeTenant.id,
      });

      if (wasNew) {
        dispatchToast(
          'Nueva Cuenta Cliente (Bot)',
          `${normalizedAccount.fullName} (${normalizedAccount.phone}) se registró automáticamente desde WhatsApp.`,
          'success',
          { scope: 'admin' }
        );
      }
    };

    window.addEventListener('kh-sse-whatsapp-customer-created', onBotCustomerCreated);
    return () => window.removeEventListener('kh-sse-whatsapp-customer-created', onBotCustomerCreated);
  }, [activeTenant.id, upsertCustomer, dispatchToast]);

  useEffect(() => {
    try {
      if (activeCustomerId) {
        localStorage.setItem(ACTIVE_ACCOUNT_ID_KEY, activeCustomerId);
      } else {
        localStorage.removeItem(ACTIVE_ACCOUNT_ID_KEY);
      }
    } catch {
      // ignore
    }
  }, [activeCustomerId]);

  useEffect(() => {
    try {
      localStorage.setItem(GUEST_ORDER_IDS_KEY, JSON.stringify(guestOrderIds));
    } catch {
      // ignore
    }
  }, [guestOrderIds]);

  const currentCustomer = useMemo(
    () => accounts.find(a => a.id === activeCustomerId) || null,
    [accounts, activeCustomerId]
  );

  // Hidratar perfil del cliente autenticado desde /api/customer-auth.php (sin exponer otras cuentas)
  const lastServerAccountJsonRef = useRef<string>('');
  useEffect(() => {
    const token = getCustomerToken();
    if (!token) return;
    let cancelled = false;
    void (async () => {
      try {
        const res = await fetch('/api/customer-auth.php', {
          cache: 'no-store',
          headers: { 'X-Customer-Token': token },
        });
        if (cancelled) return;
        if (!(res.headers.get('content-type') || '').includes('json')) return;
        const body = await res.json().catch(() => null);
        if (cancelled || !body) return;
        if (body.deleted) {
          markAccountTombstoned(activeCustomerId);
          setCustomerToken('');
          setAccounts(prev => prev.filter(a => a.id !== activeCustomerId));
          setActiveCustomerId(null);
          return;
        }
        if (res.status === 401) {
          setCustomerToken('');
          return;
        }
        if (res.ok && body.ok && body.account && typeof body.account.id === 'string') {
          const srvAcc = body.account as StoreCustomerAccount;
          lastServerAccountJsonRef.current = JSON.stringify(srvAcc);
          setAccounts(prev => {
            const idx = prev.findIndex(a => a.id === srvAcc.id);
            if (idx === -1) return [srvAcc, ...prev];
            const next = [...prev];
            next[idx] = srvAcc;
            return next;
          });
          setActiveCustomerId(srvAcc.id);
        }
      } catch {
        // Fallback silencioso en modo local/offline
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  // Sincronizar cambios del perfil del cliente autenticado hacia /api/customer-auth.php
  useEffect(() => {
    if (!currentCustomer) return;
    const token = getCustomerToken();
    if (!token) return;
    const serialized = JSON.stringify(currentCustomer);
    if (serialized === lastServerAccountJsonRef.current) return;

    const timer = window.setTimeout(() => {
      lastServerAccountJsonRef.current = serialized;
      void fetch('/api/customer-auth.php', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Customer-Token': token,
        },
        body: JSON.stringify({
          action: 'sync_profile',
          account: currentCustomer,
          tenantId: activeTenant.id,
        }),
      })
        .then(async res => {
          if (!(res.headers.get('content-type') || '').includes('json')) return;
          const body = await res.json().catch(() => null);
          if (body?.deleted) {
            markAccountTombstoned(currentCustomer.id);
            setCustomerToken('');
            setAccounts(prev => prev.filter(a => a.id !== currentCustomer.id));
            setActiveCustomerId(null);
            return;
          }
          if (res.ok && body?.ok && body.account && typeof body.account.id === 'string') {
            lastServerAccountJsonRef.current = JSON.stringify(body.account);
          }
        })
        .catch(() => {
          // Fallback offline
        });
    }, 350);

    return () => window.clearTimeout(timer);
  }, [currentCustomer, activeTenant.id]);

  // Rastrear qué ID de cuenta ya vimos realmente presente en `accounts` para evitar falsos "Usuario Eliminado"
  // durante el registro o al sincronizar entre pestañas (Tienda vs Panel ERP).
  const seenActiveAccountIdRef = useRef<string | null>(null);

  // Si el administrador eliminó la cuenta activa, cerrar la sesión al instante y notificar solo en la tienda
  useEffect(() => {
    if (!activeCustomerId) {
      seenActiveAccountIdRef.current = null;
      return;
    }
    const stillExists = accounts.some(a => a.id === activeCustomerId);
    if (stillExists) {
      seenActiveAccountIdRef.current = activeCustomerId;
      return;
    }

    // Si nunca vimos esta cuenta en `accounts` (ej. recién creada en otra pestaña o hidratación en curso), no cerrar sesión
    if (seenActiveAccountIdRef.current !== activeCustomerId) {
      return;
    }

    // Solo es una baja real si el administrador la eliminó explícitamente (tombstone) o el servidor lo confirmó.
    // Una simple sobrescritura de la lista compartida (sync ERP / servidor) NO debe cerrar la sesión.
    if (!isAccountTombstoned(activeCustomerId)) {
      return;
    }

    // No mostrar el modal de sesión de cliente eliminada dentro del panel administrativo ERP
    const isAdminRoute =
      typeof window !== 'undefined' &&
      /^\/(quipu|admin)(\/|$)/i.test(window.location.pathname || '');
    if (isAdminRoute) {
      seenActiveAccountIdRef.current = null;
      setActiveCustomerId(null);
      return;
    }

    seenActiveAccountIdRef.current = null;
    setActiveCustomerId(null);
    dispatchToast(
      'Usuario Eliminado',
      'Tu cuenta fue eliminada por un administrador y se cerró la sesión.',
      'error'
    );
    openNoticeModal({
      title: 'Usuario Eliminado',
      message: 'Tu cuenta fue eliminada por un administrador. Tu sesión se ha cerrado automáticamente.',
      tone: 'danger',
      confirmLabel: 'Entendido',
    });
  }, [accounts, activeCustomerId, dispatchToast, openNoticeModal]);

  const syncAccountToErpCrm = useCallback(
    (acc: StoreCustomerAccount): string => {
      const defaultAddr = acc.addresses.find(a => a.isDefault) || acc.addresses[0];
      const synced = upsertCustomer(
        {
          id: acc.crmCustomerId,
          dni: acc.dni || '',
          fullName: acc.fullName,
          email: acc.email,
          whatsapp: acc.phone,
          address: defaultAddr?.streetAddress || '',
          reference: defaultAddr?.reference || '',
          loyaltyPoints: acc.points || 0,
          tenantId: activeTenant.id,
        },
        true
      );
      return synced.id;
    },
    [activeTenant.id, upsertCustomer]
  );

  // Sincronización segura de puntos entre cuentas de Tienda Virtual y CRM/MySQL (sin depurar cuentas por falta de CRM público)
  const hasSyncedAccountsRef = useRef(false);
  useEffect(() => {
    if (accounts.length === 0) return;

    let changed = false;
    const nextAccounts = accounts.map(acc => {
      const emailClean = (acc.email || '').trim().toLowerCase();
      const phoneDigits = normalizeDigits(acc.phone || '');
      const dniClean = (acc.dni || '').replace(/\D/g, '');

      const crmMatch = customers.find(
        c =>
          (acc.crmCustomerId && c.id === acc.crmCustomerId) ||
          (emailClean && c.email?.trim().toLowerCase() === emailClean) ||
          (phoneDigits.length >= 7 && normalizeDigits(c.whatsapp || '') === phoneDigits) ||
          (dniClean.length >= 8 && c.dni === dniClean)
      );

      if (crmMatch && typeof crmMatch.loyaltyPoints === 'number') {
        const crmTime = new Date(crmMatch.updatedAt || 0).getTime();
        const accTime = new Date(acc.updatedAt || 0).getTime();
        if (crmTime > accTime && crmMatch.loyaltyPoints !== acc.points) {
          changed = true;
          return {
            ...acc,
            crmCustomerId: crmMatch.id,
            points: crmMatch.loyaltyPoints,
            updatedAt: crmMatch.updatedAt,
          };
        }
      }

      // Nunca eliminar cuentas locales por ausencia en `customers`: en dispositivos públicos
      // (Apple/Android sin sesión ERP) `kh_customers_crm_v1` no se expone públicamente.
      // La baja oficial se gestiona exclusivamente desde `deleteCustomer()` en ERP y `/api/customer-auth.php`.
      if (!hasSyncedAccountsRef.current && !acc.crmCustomerId && !crmMatch && !getCustomerToken()) {
        syncAccountToErpCrm(acc);
      } else if (
        !hasSyncedAccountsRef.current &&
        crmMatch &&
        new Date(acc.updatedAt || 0).getTime() > new Date(crmMatch.updatedAt || 0).getTime()
      ) {
        syncAccountToErpCrm(acc);
      }

      return acc;
    });

    hasSyncedAccountsRef.current = true;
    if (changed) {
      setAccounts(nextAccounts);
    }
  }, [accounts, customers, syncAccountToErpCrm]);

  const registerCustomer = useCallback(
    async (data: RegisterPayload): Promise<{ ok: boolean; error?: string }> => {
      const emailClean = data.email.trim().toLowerCase();
      const phoneClean = normalizePeruLocalPhone(data.phone);
      const phoneDigits = normalizeDigits(phoneClean);

      if (!data.fullName.trim() || !emailClean || !phoneClean || !data.password) {
        return { ok: false, error: 'Completa todos los campos obligatorios.' };
      }

      // Intentar registro autenticado en servidor (/api/customer-auth.php) sin exponer otras cuentas
      try {
        const res = await fetch('/api/customer-auth.php', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            action: 'register',
            fullName: data.fullName.trim(),
            email: emailClean,
            phone: phoneClean,
            dni: (data.dni || '').trim(),
            password: data.password,
            tenantId: activeTenant.id,
            ...(data.otpVerificationToken ? { otpVerificationToken: data.otpVerificationToken } : {}),
          }),
        });
        if ((res.headers.get('content-type') || '').includes('json')) {
          const body = await res.json().catch(() => null);
          if (!res.ok || !body?.ok) {
            return {
              ok: false,
              error: body?.error || 'No se pudo crear la cuenta. Verifica tus datos.',
            };
          }
          if (body.account) {
            const srvAcc = body.account as StoreCustomerAccount;
            if (typeof body.token === 'string' && body.token) {
              setCustomerToken(body.token);
            }
            lastServerAccountJsonRef.current = JSON.stringify(srvAcc);
            seenActiveAccountIdRef.current = srvAcc.id;
            setAccounts(prev => {
              const next = [srvAcc, ...prev.filter(a => a.id !== srvAcc.id)];
              try {
                localStorage.setItem(ACCOUNTS_KEY, JSON.stringify(next));
              } catch {
                // ignore quota
              }
              return next;
            });
            setActiveCustomerId(srvAcc.id);
            setGuestOrderIds([]);
            dispatchToast(
              '¡Bienvenido a Gastro!',
              `Tu cuenta de cliente ha sido creada, ${srvAcc.fullName.split(' ')[0]}.`,
              'success'
            );
            return { ok: true };
          }
        }
      } catch {
        // Fallback local si no hay backend PHP (ej. Vite dev local)
      }

      const duplicate = accounts.find(
        a =>
          a.email.toLowerCase() === emailClean ||
          (phoneDigits.length >= 7 && normalizeDigits(a.phone) === phoneDigits)
      );

      if (duplicate) {
        return {
          ok: false,
          error: 'Ya existe una cuenta registrada con ese correo o número celular.',
        };
      }

      const now = new Date().toISOString();
      let awardOnRegister = true;
      let welcomeAmount = 1;
      try {
        const rawBenefits = localStorage.getItem('kh_erp_benefits_v1');
        if (rawBenefits) {
          const parsedB = JSON.parse(rawBenefits);
          if (parsedB.pointsConfig) {
            if (typeof parsedB.pointsConfig.awardPointOnRegister === 'boolean') {
              awardOnRegister = parsedB.pointsConfig.awardPointOnRegister;
            }
            if (typeof parsedB.pointsConfig.welcomePointsAmount === 'number' && parsedB.pointsConfig.welcomePointsAmount > 0) {
              welcomeAmount = Math.round(parsedB.pointsConfig.welcomePointsAmount);
            }
          }
        }
      } catch {
        // ignore
      }

      const initialPoints = awardOnRegister ? welcomeAmount : 0;
      const initialHistory = awardOnRegister
        ? [
            {
              id: `pt-init-${Date.now()}`,
              date: now,
              delta: welcomeAmount,
              reason: 'Bono de Bienvenida Club Gastro',
            },
          ]
        : [];

      const hashedPassword = await hashPassword(data.password);

      const newAccount: StoreCustomerAccount = {
        id: `cust-acc-${Date.now()}`,
        fullName: data.fullName.trim(),
        dni: (data.dni || '').trim(),
        phone: phoneClean,
        phoneVerified: Boolean(data.phoneVerified || data.otpVerificationToken),
        phoneVerifiedAt: data.phoneVerified || data.otpVerificationToken ? now : undefined,
        email: emailClean,
        password: hashedPassword,
        addresses: [],
        paymentMethods: [],
        orderIds: [],
        points: initialPoints,
        pointsHistory: initialHistory,
        createdAt: now,
        updatedAt: now,
      };

      const crmId = syncAccountToErpCrm(newAccount);
      newAccount.crmCustomerId = crmId;

      seenActiveAccountIdRef.current = newAccount.id;
      setAccounts(prev => {
        const next = [newAccount, ...prev];
        try {
          localStorage.setItem(ACCOUNTS_KEY, JSON.stringify(next));
        } catch {
          // ignore quota
        }
        return next;
      });
      setActiveCustomerId(newAccount.id);
      setGuestOrderIds([]);
      dispatchToast(
        '¡Bienvenido a Gastro!',
        `Tu cuenta de cliente ha sido creada, ${newAccount.fullName.split(' ')[0]}.`,
        'success'
      );
      return { ok: true };
    },
    [accounts, activeTenant.id, dispatchToast, syncAccountToErpCrm]
  );

  const loginCustomer = useCallback(
    async (identifier: string, password: string): Promise<{ ok: boolean; error?: string }> => {
      const cleanId = identifier.trim().toLowerCase();
      const idDigits = normalizeDigits(cleanId);

      // Intentar login seguro en servidor (/api/customer-auth.php)
      try {
        const res = await fetch('/api/customer-auth.php', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            action: 'login',
            identifier: cleanId,
            password,
          }),
        });
        if ((res.headers.get('content-type') || '').includes('json')) {
          const body = await res.json().catch(() => null);
          if (!res.ok || !body?.ok) {
            return {
              ok: false,
              error: body?.error || 'Correo/celular o contraseña incorrectos. Verifica tus datos.',
            };
          }
          if (body.account) {
            const srvAcc = body.account as StoreCustomerAccount;
            if (typeof body.token === 'string' && body.token) {
              setCustomerToken(body.token);
            }
            lastServerAccountJsonRef.current = JSON.stringify(srvAcc);
            seenActiveAccountIdRef.current = srvAcc.id;
            setAccounts(prev => {
              const next = [srvAcc, ...prev.filter(a => a.id !== srvAcc.id)];
              try {
                localStorage.setItem(ACCOUNTS_KEY, JSON.stringify(next));
              } catch {
                // ignore quota
              }
              return next;
            });
            setActiveCustomerId(srvAcc.id);
            dispatchToast(
              'Sesión Iniciada',
              `Hola de nuevo, ${srvAcc.fullName.split(' ')[0]}.`,
              'success'
            );
            return { ok: true };
          }
        }
      } catch {
        // Fallback local si no hay backend PHP
      }

      const candidate = accounts.find(a => {
        const emailMatch = a.email.toLowerCase() === cleanId;
        const phoneMatch = idDigits.length >= 7 && normalizeDigits(a.phone) === idDigits;
        return emailMatch || phoneMatch;
      });

      const validPassword = candidate ? await verifyPassword(password, candidate.password) : false;

      if (!candidate || !validPassword) {
        return {
          ok: false,
          error: 'Correo/celular o contraseña incorrectos. Verifica tus datos.',
        };
      }

      const needsHashUpgrade = !isHashedPassword(candidate.password);
      const upgradedHash = needsHashUpgrade ? await hashPassword(password) : null;

      // Upgrade legacy plaintext hash if needed
      if (upgradedHash) {
        setAccounts(prev =>
          prev.map(a =>
            a.id === candidate.id
              ? {
                  ...a,
                  password: upgradedHash,
                }
              : a
          )
        );
      }

      setActiveCustomerId(candidate.id);
      dispatchToast(
        'Sesión Iniciada',
        `Hola de nuevo, ${candidate.fullName.split(' ')[0]}.`,
        'success'
      );
      return { ok: true };
    },
    [accounts, dispatchToast]
  );

  const logoutCustomer = useCallback(() => {
    setCustomerToken('');
    setActiveCustomerId(null);
    dispatchToast('Sesión Cerrada', 'Has cerrado sesión en tu perfil de cliente.', 'info');
  }, [dispatchToast]);

  const updateCustomerProfile = useCallback(
    (data: UpdateProfilePayload): { ok: boolean; error?: string } => {
      if (!currentCustomer) return { ok: false, error: 'No hay sesión activa.' };
      const emailClean = data.email.trim().toLowerCase();
      const phoneClean = normalizePeruLocalPhone(data.phone);
      if (!data.fullName.trim() || !emailClean || !phoneClean) {
        return { ok: false, error: 'Nombre, correo y celular son obligatorios.' };
      }

      const updated: StoreCustomerAccount = {
        ...currentCustomer,
        fullName: data.fullName.trim(),
        email: emailClean,
        phone: phoneClean,
        dni: data.dni.trim(),
        updatedAt: new Date().toISOString(),
      };
      updated.crmCustomerId = syncAccountToErpCrm(updated);

      setAccounts(prev => prev.map(a => (a.id === updated.id ? updated : a)));
      dispatchToast('Datos Actualizados', 'Tu perfil se guardó correctamente.', 'success');
      return { ok: true };
    },
    [currentCustomer, dispatchToast, syncAccountToErpCrm]
  );

  const addCustomerAddress = useCallback(
    (addr: Omit<SavedCustomerAddress, 'id'>): SavedCustomerAddress => {
      const created: SavedCustomerAddress = {
        ...addr,
        id: `addr-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      };

      if (currentCustomer) {
        let updatedAcc: StoreCustomerAccount | null = null;
        setAccounts(prev =>
          prev.map(a => {
            if (a.id !== currentCustomer.id) return a;
            const shouldBeDefault = created.isDefault || a.addresses.length === 0;
            const nextList = [
              { ...created, isDefault: shouldBeDefault },
              ...a.addresses.map(existing =>
                shouldBeDefault ? { ...existing, isDefault: false } : existing
              ),
            ];
            const nextAcc = {
              ...a,
              addresses: nextList,
              updatedAt: new Date().toISOString(),
            };
            updatedAcc = nextAcc;
            return nextAcc;
          })
        );
        if (updatedAcc) {
          syncAccountToErpCrm(updatedAcc);
        }
        dispatchToast('Dirección Guardada', 'Se añadió a tus direcciones frecuentes.', 'success');
      }
      return created;
    },
    [currentCustomer, dispatchToast, syncAccountToErpCrm]
  );

  const removeCustomerAddress = useCallback(
    (addressId: string) => {
      if (!currentCustomer) return;
      setAccounts(prev =>
        prev.map(a => {
          if (a.id !== currentCustomer.id) return a;
          const filtered = a.addresses.filter(x => x.id !== addressId);
          if (filtered.length > 0 && !filtered.some(x => x.isDefault)) {
            filtered[0] = { ...filtered[0], isDefault: true };
          }
          return { ...a, addresses: filtered, updatedAt: new Date().toISOString() };
        })
      );
      dispatchToast('Dirección Eliminada', 'Se quitó la dirección de tu perfil.', 'info');
    },
    [currentCustomer, dispatchToast]
  );

  const setDefaultCustomerAddress = useCallback(
    (addressId: string) => {
      if (!currentCustomer) return;
      let updatedAcc: StoreCustomerAccount | null = null;
      setAccounts(prev =>
        prev.map(a => {
          if (a.id !== currentCustomer.id) return a;
          const nextAddresses = a.addresses.map(x => ({
            ...x,
            isDefault: x.id === addressId,
          }));
          const nextAcc = {
            ...a,
            addresses: nextAddresses,
            updatedAt: new Date().toISOString(),
          };
          updatedAcc = nextAcc;
          return nextAcc;
        })
      );
      if (updatedAcc) {
        syncAccountToErpCrm(updatedAcc);
      }
    },
    [currentCustomer, syncAccountToErpCrm]
  );

  const addRecurringPayment = useCallback(
    (pm: Omit<SavedRecurringPayment, 'id'>): SavedRecurringPayment => {
      const created: SavedRecurringPayment = {
        ...pm,
        id: `pm-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      };

      if (currentCustomer) {
        setAccounts(prev =>
          prev.map(a => {
            if (a.id !== currentCustomer.id) return a;
            const shouldBeDefault = created.isDefault || a.paymentMethods.length === 0;
            const nextMethods = [
              { ...created, isDefault: shouldBeDefault },
              ...a.paymentMethods.map(existing =>
                shouldBeDefault ? { ...existing, isDefault: false } : existing
              ),
            ];
            return {
              ...a,
              paymentMethods: nextMethods,
              updatedAt: new Date().toISOString(),
            };
          })
        );
        dispatchToast(
          'Método Recurrente Guardado',
          `${created.alias} quedó listo para tus próximos pedidos.`,
          'success'
        );
      }

      return created;
    },
    [currentCustomer, dispatchToast]
  );

  const removeRecurringPayment = useCallback(
    (paymentId: string) => {
      if (!currentCustomer) return;
      setAccounts(prev =>
        prev.map(a => {
          if (a.id !== currentCustomer.id) return a;
          const filtered = a.paymentMethods.filter(x => x.id !== paymentId);
          if (filtered.length > 0 && !filtered.some(x => x.isDefault)) {
            filtered[0] = { ...filtered[0], isDefault: true };
          }
          return { ...a, paymentMethods: filtered, updatedAt: new Date().toISOString() };
        })
      );
      dispatchToast('Método Eliminado', 'Se retiró el método de pago recurrente.', 'info');
    },
    [currentCustomer, dispatchToast]
  );

  const setDefaultRecurringPayment = useCallback(
    (paymentId: string) => {
      if (!currentCustomer) return;
      setAccounts(prev =>
        prev.map(a => {
          if (a.id !== currentCustomer.id) return a;
          return {
            ...a,
            paymentMethods: a.paymentMethods.map(x => ({
              ...x,
              isDefault: x.id === paymentId,
            })),
            updatedAt: new Date().toISOString(),
          };
        })
      );
    },
    [currentCustomer]
  );

  const recordStoreOrder = useCallback(
    (orderId: string) => {
      if (activeCustomerId) {
        const current = accountsRef.current.find(a => a.id === activeCustomerId);
        if (current && !current.orderIds.includes(orderId)) {
          const updated: StoreCustomerAccount = {
            ...current,
            orderIds: [orderId, ...current.orderIds],
            updatedAt: new Date().toISOString(),
          };
          const nextAccounts = accountsRef.current.map(a =>
            a.id === activeCustomerId ? updated : a
          );
          accountsRef.current = nextAccounts;
          setAccounts(nextAccounts);
        }
        return;
      }
      setGuestOrderIds(prev => (prev.includes(orderId) ? prev : [orderId, ...prev]));
    },
    [activeCustomerId]
  );

  const awardCustomerPoints = useCallback(
    (pointsDelta: number, reason: string, orderNumber?: string) => {
      if (!activeCustomerId || pointsDelta <= 0) return;
      const latest = accountsRef.current.find(a => a.id === activeCustomerId);
      if (!latest) return;
      const now = new Date().toISOString();
      const nextPoints = applyLoyaltyPointsCap(latest.points || 0, pointsDelta);
      const updated: StoreCustomerAccount = {
        ...latest,
        points: nextPoints,
        pointsHistory: [
          {
            id: `pt-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
            date: now,
            delta: pointsDelta,
            reason,
            orderNumber,
          },
          ...(latest.pointsHistory || []),
        ],
        updatedAt: now,
      };
      const nextAccounts = accountsRef.current.map(a => (a.id === activeCustomerId ? updated : a));
      accountsRef.current = nextAccounts;
      setAccounts(nextAccounts);
      syncAccountToErpCrm(updated);
      syncGoogleWalletPointsInBackground({ customerId: updated.id, points: nextPoints });
    },
    [activeCustomerId, syncAccountToErpCrm]
  );

  const redeemCustomerPoints = useCallback(
    (pointsCost: number, rewardTitle: string, orderNumber?: string): boolean => {
      if (!activeCustomerId || pointsCost <= 0) return false;
      const latest = accountsRef.current.find(a => a.id === activeCustomerId);
      if (!latest || (latest.points || 0) < pointsCost) return false;
      const now = new Date().toISOString();
      const nextPoints = Math.max(0, (latest.points || 0) - pointsCost);
      const updated: StoreCustomerAccount = {
        ...latest,
        points: nextPoints,
        pointsHistory: [
          {
            id: `pt-red-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
            date: now,
            delta: -pointsCost,
            reason: `Canje Premio: ${rewardTitle}`,
            orderNumber,
          },
          ...(latest.pointsHistory || []),
        ],
        updatedAt: now,
      };
      const nextAccounts = accountsRef.current.map(a => (a.id === activeCustomerId ? updated : a));
      accountsRef.current = nextAccounts;
      setAccounts(nextAccounts);
      syncAccountToErpCrm(updated);
      syncGoogleWalletPointsInBackground({ customerId: updated.id, points: nextPoints });
      return true;
    },
    [activeCustomerId, syncAccountToErpCrm]
  );

  const adjustAccountPointsById = useCallback(
    (accountId: string, delta: number, reason: string) => {
      if (delta === 0) return;
      const target = accountsRef.current.find(a => a.id === accountId);
      if (!target) return;
      const now = new Date().toISOString();
      const nextPoints = applyLoyaltyPointsCap(target.points || 0, delta);
      const updated: StoreCustomerAccount = {
        ...target,
        points: nextPoints,
        pointsHistory: [
          {
            id: `pt-adm-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
            date: now,
            delta,
            reason,
          },
          ...(target.pointsHistory || []),
        ],
        updatedAt: now,
      };
      const nextAccounts = accountsRef.current.map(a => (a.id === accountId ? updated : a));
      accountsRef.current = nextAccounts;
      setAccounts(nextAccounts);
      syncAccountToErpCrm(updated);
      syncGoogleWalletPointsInBackground({ customerId: updated.id, points: nextPoints });
    },
    [syncAccountToErpCrm]
  );

  // Live Real-Time Customer Orders matched from OrderCatalogContext.orders
  const liveCustomerOrders = useMemo(() => {
    if (currentCustomer) {
      const custPhoneDigits = normalizeDigits(currentCustomer.phone);
      const custEmail = currentCustomer.email.trim().toLowerCase();
      const idSet = new Set(currentCustomer.orderIds);

      return orders.filter(o => {
        if (idSet.has(o.id)) return true;
        if (currentCustomer.crmCustomerId && o.customerId === currentCustomer.crmCustomerId) {
          return true;
        }
        if (custEmail && o.customerEmail && o.customerEmail.trim().toLowerCase() === custEmail) {
          return true;
        }
        if (
          custPhoneDigits.length >= 7 &&
          o.customerPhone &&
          normalizeDigits(o.customerPhone) === custPhoneDigits
        ) {
          return true;
        }
        return false;
      });
    }

    const guestSet = new Set(guestOrderIds);
    return orders.filter(o => guestSet.has(o.id));
  }, [currentCustomer, guestOrderIds, orders]);

  // Respaldo local por dispositivo: si el servidor tarda o la lista compartida se reemplaza,
  // el pedido del cliente (con o sin cuenta) NUNCA desaparece de "Mis pedidos".
  const [ownSnapshots, setOwnSnapshots] = useState<Order[]>(loadOwnSnapshots);

  // Cross-tab sync for customer profile & orders
  useEffect(() => {
    const onStorage = (e: StorageEvent) => {
      if (e.key === ACCOUNTS_KEY) {
        setAccounts(prev => {
          const loaded = loadAccounts();
          const activeId = loadActiveCustomerId();
          // Preservar la cuenta activa si la lista entrante (sync de otra pestaña/servidor) no la trae
          // y no fue dada de baja explícitamente por un administrador.
          if (activeId && !loaded.some(a => a.id === activeId) && !isAccountTombstoned(activeId)) {
            const keep = prev.find(a => a.id === activeId);
            if (keep) return [keep, ...loaded];
          }
          return loaded;
        });
      }
      if (e.key === ACTIVE_ACCOUNT_ID_KEY) setActiveCustomerId(loadActiveCustomerId());
      if (e.key === GUEST_ORDER_IDS_KEY) setGuestOrderIds(loadGuestOrderIds());
      if (e.key === OWN_ORDERS_SNAPSHOT_KEY) setOwnSnapshots(loadOwnSnapshots());
    };
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, []);

  useEffect(() => {
    if (liveCustomerOrders.length === 0) return;
    setOwnSnapshots(prev => {
      const byId = new Map(prev.map(o => [o.id, o]));
      let changed = false;
      for (const o of liveCustomerOrders) {
        const old = byId.get(o.id);
        if (!old || old.status !== o.status || old.updatedAt !== o.updatedAt) {
          byId.set(o.id, o);
          changed = true;
        }
      }
      if (!changed) return prev;
      const next = Array.from(byId.values())
        .sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)))
        .slice(0, 30);
      try {
        localStorage.setItem(OWN_ORDERS_SNAPSHOT_KEY, JSON.stringify(next));
      } catch {
        // ignore quota
      }
      return next;
    });
  }, [liveCustomerOrders]);

  const customerOrders = useMemo(() => {
    const liveIds = new Set(liveCustomerOrders.map(o => o.id));
    const ownIds = currentCustomer
      ? new Set<string>(currentCustomer.orderIds)
      : new Set<string>(guestOrderIds);
    const missing = ownSnapshots.filter(o => ownIds.has(o.id) && !liveIds.has(o.id));
    if (missing.length === 0) return liveCustomerOrders;
    return [...liveCustomerOrders, ...missing].sort((a, b) =>
      String(b.createdAt).localeCompare(String(a.createdAt))
    );
  }, [liveCustomerOrders, ownSnapshots, guestOrderIds, currentCustomer]);

  const activeCustomerOrdersCount = useMemo(
    () =>
      customerOrders.filter(
        o =>
          o.status === 'recibido' ||
          o.status === 'en_cocina' ||
          o.status === 'en_horno' ||
          o.status === 'listo' ||
          o.status === 'en_ruta'
      ).length,
    [customerOrders]
  );

  // Real-time live toast & audio alert for the Storefront Customer whenever Kitchen / Delivery updates their order status
  const prevOrderStatusesRef = useRef<Map<string, OrderStatus> | null>(null);
  useEffect(() => {
    const nextMap = new Map<string, OrderStatus>();
    customerOrders.forEach(o => nextMap.set(o.id, o.status));

    const prevMap = prevOrderStatusesRef.current;
    prevOrderStatusesRef.current = nextMap;
    if (!prevMap) return;

    const isStorefront =
      typeof window !== 'undefined' && !matchesConfiguredAdminLocation();
    if (!isStorefront) return;

    const statusCopy: Record<
      OrderStatus,
      { title: string; message: string; tone: 'info' | 'success' | 'warning' | 'error' }
    > = {
      recibido: {
        title: 'Pedido Recibido',
        message: 'Tu orden ya está en cola de preparación.',
        tone: 'info',
      },
      en_cocina: {
        title: 'Preparando tu Masa 👨‍🍳',
        message: 'Nuestro maestro pizzero está armando tu pedido ahora mismo.',
        tone: 'info',
      },
      en_horno: {
        title: '¡Al Horno a la Leña! 🔥',
        message: 'Tu pizza acaba de entrar al horno de piedra a 430 °C.',
        tone: 'info',
      },
      listo: {
        title: '¡Tu Pedido está Listo! ✅',
        message: 'Empacado caliente y listo para entrega o recojo en tienda.',
        tone: 'success',
      },
      en_ruta: {
        title: 'Motorizado en Camino 🛵',
        message: 'Tu pedido salió de tienda rumbo a tu ubicación.',
        tone: 'success',
      },
      entregado: {
        title: '¡Pedido Entregado! 🍕🎉',
        message: 'Gracias por pedir en Gastro Restaurante. ¡Buen provecho!',
        tone: 'success',
      },
      cancelado: {
        title: 'Pedido Anulado',
        message: 'El estado de tu orden cambió a cancelado.',
        tone: 'error',
      },
    };

    customerOrders.forEach(order => {
      const prevStatus = prevMap.get(order.id);
      if (prevStatus && prevStatus !== order.status) {
        const meta = statusCopy[order.status];
        soundSynth.play('modern');
        dispatchToast(
          `${order.orderNumber} · ${meta.title}`,
          order.status === 'en_ruta' && order.assignedDriverName
            ? `Motorizado asignado: ${order.assignedDriverName}. ${meta.message}`
            : meta.message,
          meta.tone,
          { scope: 'storefront' }
        );
      }
    });
  }, [customerOrders, dispatchToast]);

  return (
    <StoreCustomerContext.Provider
      value={{
        currentCustomer,
        allCustomerAccounts: accounts,
        customerOrders,
        activeCustomerOrdersCount,
        registerCustomer,
        loginCustomer,
        logoutCustomer,
        updateCustomerProfile,
        addCustomerAddress,
        removeCustomerAddress,
        setDefaultCustomerAddress,
        addRecurringPayment,
        removeRecurringPayment,
        setDefaultRecurringPayment,
        recordStoreOrder,
        awardCustomerPoints,
        redeemCustomerPoints,
        adjustAccountPointsById,
      }}
    >
      {children}
    </StoreCustomerContext.Provider>
  );
};

export const useStoreCustomer = () => {
  const ctx = useContext(StoreCustomerContext);
  if (!ctx) {
    throw new Error('useStoreCustomer must be used within a StoreCustomerProvider');
  }
  return ctx;
};
