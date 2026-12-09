import { getAuthHeaders } from './diskPersistence';

export type WebviewMetricEventType =
  | 'page_view'
  | 'product_view'
  | 'add_to_cart'
  | 'checkout_start'
  | 'checkout_step_payment'
  | 'checkout_pay_clicked'
  | 'checkout_validation_error'
  | 'checkout_gps_blocked'
  | 'order_completed';

export interface WebviewMetricsSummary {
  totalViews: number;
  uniqueVisitors: number;
  uniqueSessions: number;
  productViews: number;
  addToCartSessions: number;
  checkoutSessions: number;
  checkoutPaymentStepSessions?: number;
  checkoutPayClicks?: number;
  checkoutValidationErrors?: number;
  checkoutGpsBlocks?: number;
  ordersCompleted: number;
  conversionRate: number;
  cartConversionRate: number;
  totalRevenue: number;
  prevTotalViews: number;
  prevUniqueVisitors: number;
  viewsDeltaPct: number;
  visitorsDeltaPct: number;
}

export interface WebviewDailyPoint {
  date: string;
  views: number;
  uniqueVisitors: number;
  orders: number;
}

export interface WebviewHourlyPoint {
  hour: number;
  views: number;
}

export interface WebviewTopProduct {
  productId: string;
  productName: string;
  views: number;
  addToCart: number;
}

export interface WebviewMetricsReport {
  dataSource: 'server' | 'local';
  days: number;
  branchId: string;
  summary: WebviewMetricsSummary;
  daily: WebviewDailyPoint[];
  hourly: WebviewHourlyPoint[];
  topProducts: WebviewTopProduct[];
  sources: Array<{ source: string; count: number }>;
  devices: { mobile: number; desktop: number };
  branches: Array<{ branchId: string; views: number; uniqueVisitors: number; orders: number }>;
}

const VISITOR_KEY = 'kh_wv_visitor_id_v1';
const SESSION_KEY = 'kh_wv_session_id_v1';
const LOCAL_EVENTS_KEY = 'kh_wv_local_events_v1';

interface LocalMetricEvent {
  eventType: WebviewMetricEventType;
  visitorId: string;
  sessionId: string;
  branchId: string;
  source: string;
  device: 'mobile' | 'desktop';
  hasPhone: boolean;
  productId: string;
  productName: string;
  orderTotal: number;
  ts: number;
}

function randomId(prefix: string): string {
  try {
    if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
      return `${prefix}_${crypto.randomUUID().replace(/-/g, '').slice(0, 16)}`;
    }
  } catch {
    // ignore
  }
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
}

function getOrCreateVisitorId(): string {
  try {
    const existing = localStorage.getItem(VISITOR_KEY);
    if (existing && existing.length >= 6) return existing;
    const next = randomId('vis');
    localStorage.setItem(VISITOR_KEY, next);
    return next;
  } catch {
    return randomId('vis');
  }
}

function getOrCreateSessionId(): string {
  try {
    const existing = sessionStorage.getItem(SESSION_KEY);
    if (existing && existing.length >= 6) return existing;
    const next = randomId('ses');
    sessionStorage.setItem(SESSION_KEY, next);
    return next;
  } catch {
    return randomId('ses');
  }
}

function detectDevice(): 'mobile' | 'desktop' {
  if (typeof window === 'undefined') return 'mobile';
  const ua = navigator.userAgent || '';
  if (/Android|iPhone|iPad|iPod|Mobile|IEMobile|Opera Mini/i.test(ua)) return 'mobile';
  return window.innerWidth <= 900 ? 'mobile' : 'desktop';
}

function detectSource(hasPhone: boolean): string {
  if (typeof window === 'undefined') return hasPhone ? 'whatsapp' : 'direct';
  try {
    const params = new URLSearchParams(window.location.search);
    const explicit =
      params.get('utm_source') || params.get('source') || params.get('src') || params.get('canal');
    if (explicit && explicit.trim()) {
      return explicit.trim().toLowerCase().replace(/[^a-z0-9_-]/g, '').slice(0, 40) || 'direct';
    }
    if (hasPhone || window.location.pathname.startsWith('/wa-menu')) {
      return 'whatsapp';
    }
    const ref = (document.referrer || '').toLowerCase();
    if (ref.includes('whatsapp') || ref.includes('wa.me')) return 'whatsapp';
    if (ref.includes('instagram')) return 'instagram';
    if (ref.includes('facebook') || ref.includes('fb.')) return 'facebook';
    if (ref.includes('tiktok')) return 'tiktok';
    if (ref.includes('google')) return 'google';
  } catch {
    // ignore
  }
  return 'direct';
}

function appendLocalEvent(ev: LocalMetricEvent): void {
  try {
    const raw = localStorage.getItem(LOCAL_EVENTS_KEY);
    const list: LocalMetricEvent[] = raw ? JSON.parse(raw) : [];
    const safeList = Array.isArray(list) ? list : [];
    // Deduplicar page_view en 30 min para la misma sesión
    if (ev.eventType === 'page_view') {
      const thirtyMinAgo = ev.ts - 30 * 60 * 1000;
      if (
        safeList.some(
          (x) => x.sessionId === ev.sessionId && x.eventType === 'page_view' && x.ts >= thirtyMinAgo
        )
      ) {
        return;
      }
    }
    safeList.push(ev);
    const trimmed = safeList.length > 800 ? safeList.slice(-800) : safeList;
    localStorage.setItem(LOCAL_EVENTS_KEY, JSON.stringify(trimmed));
  } catch {
    // ignore storage quota
  }
}

export function trackWebviewEvent(input: {
  eventType: WebviewMetricEventType;
  branchId?: string;
  hasPhone?: boolean;
  productId?: string;
  productName?: string;
  orderTotal?: number;
}): void {
  if (typeof window === 'undefined') return;
  try {
    const sp = new URLSearchParams(window.location.search);
    if (sp.get('heatmapPreview') === '1' || sp.get('preview') === '1' || window.self !== window.top) {
      return;
    }
  } catch {
    return;
  }
  const hasPhone = Boolean(input.hasPhone);
  const payload = {
    eventType: input.eventType,
    visitorId: getOrCreateVisitorId(),
    sessionId: getOrCreateSessionId(),
    branchId: String(input.branchId || '').trim(),
    source: detectSource(hasPhone),
    device: detectDevice(),
    hasPhone,
    productId: String(input.productId || '').trim(),
    productName: String(input.productName || '').trim(),
    orderTotal: Number.isFinite(input.orderTotal) ? Number(input.orderTotal) : 0,
  };

  appendLocalEvent({ ...payload, ts: Date.now() });

  const body = JSON.stringify(payload);
  try {
    if (typeof navigator !== 'undefined' && typeof navigator.sendBeacon === 'function') {
      const blob = new Blob([body], { type: 'application/json' });
      const sent = navigator.sendBeacon('/api/webview-metrics.php', blob);
      if (sent) return;
    }
  } catch {
    // fallback to fetch keepalive
  }

  try {
    void fetch('/api/webview-metrics.php', {
      method: 'POST',
      keepalive: true,
      headers: { 'Content-Type': 'application/json' },
      body,
    }).catch(() => {
      // silencioso: jamás interrumpir la experiencia del cliente
    });
  } catch {
    // noop
  }
}

function formatLocalDate(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function buildLocalFallbackReport(days: number, branchId: string): WebviewMetricsReport {
  let events: LocalMetricEvent[] = [];
  try {
    const raw = localStorage.getItem(LOCAL_EVENTS_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    events = Array.isArray(parsed) ? parsed : [];
  } catch {
    events = [];
  }

  const filterBranch = branchId !== '' && branchId !== 'all' && branchId !== 'consolidated';
  const startOfToday = new Date();
  startOfToday.setHours(0, 0, 0, 0);
  const sinceMs = startOfToday.getTime() - (days - 1) * 86400 * 1000;
  const prevStartMs = sinceMs - days * 86400 * 1000;

  const inPeriodAllBranches = events.filter((e) => e.ts >= sinceMs);
  const inPeriod = filterBranch
    ? inPeriodAllBranches.filter((e) => e.branchId === branchId)
    : inPeriodAllBranches;
  const inPrev = events.filter(
    (e) =>
      e.ts >= prevStartMs &&
      e.ts < sinceMs &&
      (!filterBranch || e.branchId === branchId)
  );

  const pageViews = inPeriod.filter((e) => e.eventType === 'page_view');
  const uniqueVisitors = new Set(pageViews.map((e) => e.visitorId)).size;
  const uniqueSessions = new Set(pageViews.map((e) => e.sessionId)).size;
  const productViews = inPeriod.filter((e) => e.eventType === 'product_view').length;
  const addToCartSessions = new Set(
    inPeriod.filter((e) => e.eventType === 'add_to_cart').map((e) => e.sessionId)
  ).size;
  const checkoutSessions = new Set(
    inPeriod.filter((e) => e.eventType === 'checkout_start').map((e) => e.sessionId)
  ).size;
  const checkoutPaymentStepSessions = new Set(
    inPeriod.filter((e) => e.eventType === 'checkout_step_payment').map((e) => e.sessionId)
  ).size;
  const checkoutPayClicks = inPeriod.filter((e) => e.eventType === 'checkout_pay_clicked').length;
  const checkoutValidationErrors = inPeriod.filter(
    (e) => e.eventType === 'checkout_validation_error'
  ).length;
  const checkoutGpsBlocks = inPeriod.filter((e) => e.eventType === 'checkout_gps_blocked').length;
  const completed = inPeriod.filter((e) => e.eventType === 'order_completed');
  const ordersCompleted = completed.length;
  const totalRevenue = Number(
    completed.reduce((acc, e) => acc + (Number(e.orderTotal) || 0), 0).toFixed(2)
  );

  const prevViews = inPrev.filter((e) => e.eventType === 'page_view').length;
  const prevVisitors = new Set(
    inPrev.filter((e) => e.eventType === 'page_view').map((e) => e.visitorId)
  ).size;

  const totalViews = pageViews.length;
  const denom = Math.max(1, uniqueSessions || totalViews);
  const conversionRate = totalViews > 0 ? Number(((ordersCompleted / denom) * 100).toFixed(1)) : 0;
  const cartConversionRate =
    totalViews > 0 ? Number(((addToCartSessions / denom) * 100).toFixed(1)) : 0;
  const viewsDeltaPct =
    prevViews > 0 ? Number((((totalViews - prevViews) / prevViews) * 100).toFixed(1)) : totalViews > 0 ? 100 : 0;
  const visitorsDeltaPct =
    prevVisitors > 0
      ? Number((((uniqueVisitors - prevVisitors) / prevVisitors) * 100).toFixed(1))
      : uniqueVisitors > 0
        ? 100
        : 0;

  const dailyMap = new Map<string, { views: number; visitors: Set<string>; orders: number }>();
  for (let i = days - 1; i >= 0; i--) {
    const d = new Date(startOfToday.getTime() - i * 86400 * 1000);
    dailyMap.set(formatLocalDate(d), { views: 0, visitors: new Set(), orders: 0 });
  }
  for (const e of inPeriod) {
    const key = formatLocalDate(new Date(e.ts));
    const bucket = dailyMap.get(key);
    if (!bucket) continue;
    if (e.eventType === 'page_view') {
      bucket.views += 1;
      bucket.visitors.add(e.visitorId);
    } else if (e.eventType === 'order_completed') {
      bucket.orders += 1;
    }
  }
  const daily: WebviewDailyPoint[] = Array.from(dailyMap.entries()).map(([date, b]) => ({
    date,
    views: b.views,
    uniqueVisitors: b.visitors.size,
    orders: b.orders,
  }));

  const hourCounts = new Array<number>(24).fill(0);
  for (const e of pageViews) {
    const hr = new Date(e.ts).getHours();
    hourCounts[hr] += 1;
  }
  const hourly: WebviewHourlyPoint[] = hourCounts.map((views, hour) => ({ hour, views }));

  const prodMap = new Map<string, WebviewTopProduct>();
  for (const e of inPeriod) {
    if (!e.productId) continue;
    const cur = prodMap.get(e.productId) || {
      productId: e.productId,
      productName: e.productName || e.productId,
      views: 0,
      addToCart: 0,
    };
    if (e.eventType === 'product_view') cur.views += 1;
    if (e.eventType === 'add_to_cart') cur.addToCart += 1;
    prodMap.set(e.productId, cur);
  }
  const topProducts = Array.from(prodMap.values())
    .sort((a, b) => b.addToCart * 2 + b.views - (a.addToCart * 2 + a.views))
    .slice(0, 10);

  const srcMap = new Map<string, number>();
  const devices = { mobile: 0, desktop: 0 };
  for (const e of pageViews) {
    srcMap.set(e.source || 'direct', (srcMap.get(e.source || 'direct') || 0) + 1);
    devices[e.device === 'desktop' ? 'desktop' : 'mobile'] += 1;
  }
  const sources = Array.from(srcMap.entries())
    .map(([source, count]) => ({ source, count }))
    .sort((a, b) => b.count - a.count);

  const branchMap = new Map<string, { views: number; visitors: Set<string>; orders: number }>();
  for (const e of inPeriodAllBranches) {
    const bKey = e.branchId || 'general';
    const cur = branchMap.get(bKey) || { views: 0, visitors: new Set(), orders: 0 };
    if (e.eventType === 'page_view') {
      cur.views += 1;
      cur.visitors.add(e.visitorId);
    } else if (e.eventType === 'order_completed') {
      cur.orders += 1;
    }
    branchMap.set(bKey, cur);
  }
  const branches = Array.from(branchMap.entries())
    .map(([bId, v]) => ({
      branchId: bId,
      views: v.views,
      uniqueVisitors: v.visitors.size,
      orders: v.orders,
    }))
    .sort((a, b) => b.views - a.views);

  return {
    dataSource: 'local',
    days,
    branchId: filterBranch ? branchId : 'all',
    summary: {
      totalViews,
      uniqueVisitors,
      uniqueSessions,
      productViews,
      addToCartSessions,
      checkoutSessions,
      checkoutPaymentStepSessions,
      checkoutPayClicks,
      checkoutValidationErrors,
      checkoutGpsBlocks,
      ordersCompleted,
      conversionRate,
      cartConversionRate,
      totalRevenue,
      prevTotalViews: prevViews,
      prevUniqueVisitors: prevVisitors,
      viewsDeltaPct,
      visitorsDeltaPct,
    },
    daily,
    hourly,
    topProducts,
    sources,
    devices,
    branches,
  };
}

export async function fetchWebviewMetrics(
  days = 7,
  branchId = 'all'
): Promise<WebviewMetricsReport> {
  const safeDays = Math.max(1, Math.min(90, days));
  const qs = new URLSearchParams({
    days: String(safeDays),
    branchId: branchId || 'all',
  });
  try {
    const res = await fetch(`/api/webview-metrics.php?${qs.toString()}`, {
      method: 'GET',
      cache: 'no-store',
      credentials: 'include',
      headers: getAuthHeaders(),
    });
    if (res.ok && (res.headers.get('content-type') || '').includes('json')) {
      const body = await res.json();
      if (body && body.success === true && body.summary) {
        return {
          dataSource: 'server',
          days: body.days ?? safeDays,
          branchId: body.branchId ?? branchId,
          summary: body.summary,
          daily: Array.isArray(body.daily) ? body.daily : [],
          hourly: Array.isArray(body.hourly) ? body.hourly : [],
          topProducts: Array.isArray(body.topProducts) ? body.topProducts : [],
          sources: Array.isArray(body.sources) ? body.sources : [],
          devices: body.devices || { mobile: 0, desktop: 0 },
          branches: Array.isArray(body.branches) ? body.branches : [],
        };
      }
    }
  } catch {
    // fallback a eventos locales en modo desarrollo sin PHP
  }
  return buildLocalFallbackReport(safeDays, branchId);
}
