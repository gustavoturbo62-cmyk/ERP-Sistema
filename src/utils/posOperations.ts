import {
  HeldOrder,
  Order,
  PublicReservation,
  SunatInvoiceRecord,
} from '../types/catalog';
import { FacturaloEmissionResult } from './facturaloApi';

export const HELD_ORDERS_KEY = 'kh_pos_held_orders_v1';
export const SUNAT_INVOICES_KEY = 'kh_sunat_invoices_v1';
export const PUBLIC_RESERVATIONS_KEY = 'kh_public_reservations_v1';
export const RESERVATION_SETTINGS_KEY = 'kh_reservation_settings_v1';

export interface TenantReservationConfig {
  enabled: boolean;
  allowTableReservation: boolean;
  allowScheduledOrder: boolean;
  openTime: string;
  closeTime: string;
  slotIntervalMinutes: number;
  defaultDurationMinutes: number;
  maxGuestsPerReservation: number;
  minAdvanceMinutes: number;
}

export const DEFAULT_TENANT_RESERVATION_CONFIG: TenantReservationConfig = {
  enabled: true,
  allowTableReservation: true,
  allowScheduledOrder: true,
  openTime: '12:00',
  closeTime: '23:00',
  slotIntervalMinutes: 30,
  defaultDurationMinutes: 90,
  maxGuestsPerReservation: 12,
  minAdvanceMinutes: 30,
};

function safeReadJson<T>(key: string, fallback: T): T {
  if (typeof window === 'undefined') return fallback;
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function safeWriteJson<T>(key: string, value: T): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // ignore storage quota errors
  }
}

export function loadHeldOrders(): HeldOrder[] {
  return safeReadJson<HeldOrder[]>(HELD_ORDERS_KEY, []);
}

export function saveHeldOrders(list: HeldOrder[]): void {
  safeWriteJson(HELD_ORDERS_KEY, list);
}

export function loadSunatInvoices(): SunatInvoiceRecord[] {
  return safeReadJson<SunatInvoiceRecord[]>(SUNAT_INVOICES_KEY, []);
}

export function saveSunatInvoices(list: SunatInvoiceRecord[]): void {
  safeWriteJson(SUNAT_INVOICES_KEY, list);
}

export function appendSunatInvoiceRecord(
  order: Order,
  docType: '01' | '03' | '07',
  emission: FacturaloEmissionResult,
  options?: {
    relatedSerieNumero?: string;
    voidReason?: string;
    igvRate?: number;
    discount?: number;
    paymentMethodLabel?: string;
    paymentCondition?: 'contado' | 'credito';
    issueDate?: string;
    dueDate?: string;
    installments?: Array<{ number: number; amount: number; dueDate: string }>;
    customerEmail?: string;
    purchaseOrder?: string;
    observations?: string;
  }
): SunatInvoiceRecord {
  const existing = loadSunatInvoices();
  const igvRate = typeof options?.igvRate === 'number' ? options.igvRate : 18;
  const total = Number(order.total || 0);
  const divisor = igvRate > 0 ? 1 + igvRate / 100 : 1;
  const subtotal = Number((total / divisor).toFixed(2));
  const igv = Number((total - subtotal).toFixed(2));

  const record: SunatInvoiceRecord = {
    id: `inv-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    orderId: order.id,
    orderNumber: order.orderNumber,
    tenantId: order.tenantId,
    documentType: docType,
    serieNumero:
      emission.serieNumero ||
      `${docType === '01' ? 'F001' : docType === '07' ? 'BC01' : 'B001'}-${String(
        existing.length + 1
      ).padStart(6, '0')}`,
    externalId: emission.externalId,
    hash: emission.hash,
    customerDocument:
      order.invoiceDocument || order.customerDni || (docType === '01' ? '20000000001' : '00000000'),
    customerName: order.invoiceBusinessName || order.customerName || 'CLIENTES VARIOS',
    customerAddress: order.invoiceFiscalAddress || order.deliveryAddress || '',
    customerPhone: order.customerPhone && order.customerPhone !== '-' ? order.customerPhone : undefined,
    customerEmail: options?.customerEmail?.trim() || undefined,
    subtotal,
    igv,
    igvRate,
    discount: options?.discount && options.discount > 0 ? Number(options.discount.toFixed(2)) : undefined,
    total,
    paymentMethodLabel: options?.paymentMethodLabel,
    paymentCondition: options?.paymentCondition || 'contado',
    issueDate: options?.issueDate || undefined,
    dueDate: options?.dueDate || undefined,
    installments: options?.installments && options.installments.length > 0 ? options.installments : undefined,
    purchaseOrder: options?.purchaseOrder?.trim() || undefined,
    observations: options?.observations?.trim() || undefined,
    items: Array.isArray(order.items)
      ? order.items.map((it) => ({
          name: it.productName,
          quantity: it.quantity,
          unitPrice: it.unitPrice,
          total: it.totalPrice,
        }))
      : undefined,
    status: emission.success ? 'aceptado' : 'pendiente',
    pdfUrl: emission.pdfUrl,
    ticketPdfUrl: emission.ticketPdfUrl,
    xmlUrl: emission.xmlUrl,
    cdrUrl: emission.cdrUrl,
    qrCode: emission.qrCode,
    sunatResponse: emission.sunatResponse || emission.errorMessage,
    relatedSerieNumero: options?.relatedSerieNumero,
    voidReason: options?.voidReason,
    createdAt: new Date().toISOString(),
  };

  saveSunatInvoices([record, ...existing]);
  return record;
}

export function loadPublicReservations(): PublicReservation[] {
  return safeReadJson<PublicReservation[]>(PUBLIC_RESERVATIONS_KEY, []);
}

export function savePublicReservations(list: PublicReservation[]): void {
  safeWriteJson(PUBLIC_RESERVATIONS_KEY, list);
}

export function loadAllReservationSettings(): Record<string, TenantReservationConfig> {
  return safeReadJson<Record<string, TenantReservationConfig>>(RESERVATION_SETTINGS_KEY, {});
}

export function getReservationSettingsForTenant(tenantId: string): TenantReservationConfig {
  const all = loadAllReservationSettings();
  return {
    ...DEFAULT_TENANT_RESERVATION_CONFIG,
    ...(all[tenantId] || {}),
  };
}

export function saveReservationSettingsForTenant(
  tenantId: string,
  config: TenantReservationConfig
): void {
  const all = loadAllReservationSettings();
  safeWriteJson(RESERVATION_SETTINGS_KEY, {
    ...all,
    [tenantId]: config,
  });
}

export function parseReservationDateTime(date: string, time: string): Date | null {
  if (!date || !time) return null;
  const dateParts = date.split('-').map(Number);
  const timeParts = time.split(':').map(Number);
  if (dateParts.length !== 3 || timeParts.length < 2) return null;
  const [year, month, day] = dateParts;
  const [hours, minutes] = timeParts;
  if ([year, month, day, hours, minutes].some((n) => !Number.isFinite(n))) return null;
  return new Date(year, month - 1, day, hours, minutes, 0, 0);
}

export function getMinutesUntilReservation(
  res: Pick<PublicReservation, 'date' | 'time'>,
  now: Date = new Date()
): number | null {
  const dt = parseReservationDateTime(res.date, res.time);
  if (!dt) return null;
  return Math.round((dt.getTime() - now.getTime()) / 60000);
}

export function isTableReservedForSlot(
  reservations: PublicReservation[],
  tenantId: string,
  tableId: string,
  date: string,
  time: string,
  durationMinutes = 90
): PublicReservation | null {
  const targetDt = parseReservationDateTime(date, time);
  if (!targetDt) return null;
  const windowMs = Math.max(30, durationMinutes) * 60000;

  for (const res of reservations) {
    if (res.tenantId !== tenantId) continue;
    if (res.type !== 'mesa' || res.tableId !== tableId) continue;
    if (res.status === 'cancelada' || res.status === 'no_show') continue;
    const resDt = parseReservationDateTime(res.date, res.time);
    if (!resDt) continue;
    if (Math.abs(resDt.getTime() - targetDt.getTime()) < windowMs) {
      return res;
    }
  }
  return null;
}

export interface UpcomingReservationItem {
  reservation: PublicReservation;
  minutesUntil: number;
}

export function getUpcomingReservationsForTenant(
  reservations: PublicReservation[],
  tenantId: string,
  windowMinutes = 60,
  now: Date = new Date()
): UpcomingReservationItem[] {
  const results: UpcomingReservationItem[] = [];
  for (const res of reservations) {
    if (res.tenantId !== tenantId) continue;
    if (res.status !== 'pendiente' && res.status !== 'confirmada') continue;
    const mins = getMinutesUntilReservation(res, now);
    if (mins === null) continue;
    // Include reservations from 15 minutes past start up to windowMinutes ahead
    if (mins >= -15 && mins <= windowMinutes) {
      results.push({ reservation: res, minutesUntil: mins });
    }
  }
  return results.sort((a, b) => a.minutesUntil - b.minutesUntil);
}

function normalizeSearchText(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

export function searchReservationsByQuery(
  reservations: PublicReservation[],
  tenantId: string,
  query: string
): PublicReservation[] {
  const branchList = reservations.filter((r) => r.tenantId === tenantId);
  const q = normalizeSearchText(query);
  if (!q) return branchList;
  return branchList.filter((r) => {
    const haystack = normalizeSearchText(
      [
        r.customerName,
        r.customerDni || '',
        r.customerPhone || '',
        r.code || '',
        r.tableName || '',
        r.zone || '',
      ].join(' ')
    );
    return haystack.includes(q);
  });
}
