import { getAuthHeaders } from './diskPersistence';

export interface HeatmapPoint {
  xPct: number;
  yPct: number;
  yPx: number;
  viewportW: number;
  viewportH: number;
  scrollH: number;
  elementLabel: string;
  elementTag: string;
}

export interface HeatmapTopElement {
  label: string;
  tag: string;
  count: number;
  pct: number;
}

export interface HeatmapScrollDepth {
  totalSessions: number;
  avgMaxScroll: number;
  reach25: number;
  reach50: number;
  reach75: number;
  reach90: number;
}

export interface HeatmapReport {
  dataSource: 'server' | 'local';
  days: number;
  branchId: string;
  device: string;
  totalClicks: number;
  points: HeatmapPoint[];
  topElements: HeatmapTopElement[];
  scrollDepth: HeatmapScrollDepth;
}

export interface SessionRecordingMeta {
  sessionId: string;
  visitorId: string;
  branchId: string;
  source: string;
  device: 'mobile' | 'desktop';
  viewportW: number;
  viewportH: number;
  startedAt: string;
  updatedAt: string;
  durationMs: number;
  eventsCount: number;
  clicksCount: number;
  maxScrollPct: number;
  addedToCart: boolean;
  completedOrder: boolean;
}

export interface SessionRecordingDetail {
  dataSource: 'server' | 'local';
  recording: SessionRecordingMeta;
  events: unknown[];
}

const VISITOR_KEY = 'kh_wv_visitor_id_v1';
const SESSION_KEY = 'kh_wv_session_id_v1';
const LOCAL_HEATMAP_KEY = 'kh_wv_local_heatmap_v1';
const LOCAL_RECORDINGS_KEY = 'kh_wv_local_recordings_v1';
const RRWEB_SAMPLE_KEY = 'kh_wv_rrweb_sampled_v1';
// Grabar 20% de sesiones en producción reduce 80% el tráfico MySQL MEDIUMTEXT y el consumo de CPU móvil
const RRWEB_PRODUCTION_SAMPLE_RATE = 0.2;

function isLocalDevHost(): boolean {
  if (typeof window === 'undefined') return false;
  const host = window.location.hostname || '';
  return host === 'localhost' || host === '127.0.0.1' || host === '::1';
}

function isConstrainedMobileDevice(): boolean {
  if (typeof navigator === 'undefined') return false;
  try {
    const nav = navigator as Navigator & {
      deviceMemory?: number;
      connection?: { saveData?: boolean; effectiveType?: string };
    };
    if (nav.connection?.saveData) return true;
    if (
      nav.connection?.effectiveType &&
      ['slow-2g', '2g', '3g'].includes(nav.connection.effectiveType)
    ) {
      return true;
    }
    if (typeof nav.deviceMemory === 'number' && nav.deviceMemory <= 4) return true;
    if (typeof nav.hardwareConcurrency === 'number' && nav.hardwareConcurrency <= 4) return true;
  } catch {
    // ignore
  }
  return false;
}

function shouldRecordRrwebSession(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    const params = new URLSearchParams(window.location.search);
    if (params.get('record') === '1') return true;
    if (params.get('record') === '0') return false;
    // En móviles gama baja/media o ahorro de datos, omitir rrweb para mantener 60fps constantes
    if (isConstrainedMobileDevice()) return false;
    if (isLocalDevHost()) return true;
    const cached = sessionStorage.getItem(RRWEB_SAMPLE_KEY);
    if (cached === '1') return true;
    if (cached === '0') return false;
    const sampled = Math.random() < RRWEB_PRODUCTION_SAMPLE_RATE;
    sessionStorage.setItem(RRWEB_SAMPLE_KEY, sampled ? '1' : '0');
    return sampled;
  } catch {
    return false;
  }
}

interface LocalHeatmapEntry extends HeatmapPoint {
  sessionId: string;
  visitorId: string;
  branchId: string;
  device: 'mobile' | 'desktop';
  kind: 'click' | 'scroll';
  ts: number;
}

interface LocalRecordingEntry {
  meta: SessionRecordingMeta;
  events: unknown[];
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

function getVisitorId(): string {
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

function getSessionId(): string {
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
    if (hasPhone || window.location.pathname.startsWith('/wa-menu')) return 'whatsapp';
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

export function isWebviewPreviewMode(): boolean {
  if (typeof window === 'undefined') return true;
  try {
    const params = new URLSearchParams(window.location.search);
    if (params.get('heatmapPreview') === '1' || params.get('preview') === '1') {
      return true;
    }
    if (window.self !== window.top) {
      return true;
    }
  } catch {
    return true;
  }
  return false;
}

function extractElementInfo(target: EventTarget | null): { label: string; tag: string } {
  if (!(target instanceof Element)) return { label: '', tag: '' };

  const interactiveMatch =
    target.closest('[data-track-label]') ||
    target.closest('button, a, [role="button"], input, select, textarea, article');
  const interactive = interactiveMatch || target;

  const tag = (interactive.tagName || '').toLowerCase().slice(0, 24);
  const explicit =
    interactive.getAttribute('data-track-label') ||
    interactive.getAttribute('aria-label') ||
    interactive.getAttribute('title') ||
    interactive.getAttribute('placeholder');

  if (explicit && explicit.trim()) {
    return { label: explicit.trim().replace(/\s+/g, ' ').slice(0, 80), tag };
  }

  // Evitar contaminar el ranking de "Zonas más tocadas" con toques en contenedores <div>/fondos sin interacción
  if (!interactiveMatch && ['div', 'section', 'main', 'body', 'html', 'span', 'header'].includes(tag)) {
    return { label: '', tag };
  }

  const text = (interactive.textContent || '').replace(/\s+/g, ' ').trim();
  if (text) {
    return { label: text.slice(0, 70), tag };
  }

  const imgAlt = interactive.querySelector('img')?.getAttribute('alt');
  if (imgAlt && imgAlt.trim()) {
    return { label: imgAlt.trim().slice(0, 70), tag };
  }

  return { label: interactiveMatch && tag ? `<${tag}>` : '', tag };
}

function saveLocalHeatmapPoints(entries: LocalHeatmapEntry[]): void {
  if (!entries.length) return;
  try {
    const raw = localStorage.getItem(LOCAL_HEATMAP_KEY);
    const prev: LocalHeatmapEntry[] = raw ? JSON.parse(raw) : [];
    const safe = Array.isArray(prev) ? prev : [];
    const merged = [...safe, ...entries];
    const trimmed = merged.length > 600 ? merged.slice(-600) : merged;
    localStorage.setItem(LOCAL_HEATMAP_KEY, JSON.stringify(trimmed));
  } catch {
    // ignore quota
  }
}

function saveLocalRecordingChunk(meta: SessionRecordingMeta, newEvents: unknown[]): void {
  try {
    const raw = localStorage.getItem(LOCAL_RECORDINGS_KEY);
    const prev: LocalRecordingEntry[] = raw ? JSON.parse(raw) : [];
    const list = Array.isArray(prev) ? prev : [];
    const idx = list.findIndex((r) => r.meta.sessionId === meta.sessionId);
    if (idx >= 0) {
      const existing = list[idx];
      const combined = [...existing.events, ...newEvents].slice(0, 1500);
      list[idx] = {
        meta: {
          ...existing.meta,
          ...meta,
          eventsCount: combined.length,
        },
        events: combined,
        ts: Date.now(),
      };
    } else {
      list.unshift({
        meta: { ...meta, eventsCount: newEvents.length },
        events: newEvents.slice(0, 1500),
        ts: Date.now(),
      });
    }
    const trimmed = list.slice(0, 4);
    localStorage.setItem(LOCAL_RECORDINGS_KEY, JSON.stringify(trimmed));
  } catch {
    // ignore quota if DOM snapshot is large in localStorage
  }
}

function postBehavior(action: 'heatmap' | 'record', payload: Record<string, unknown>, useBeacon = false): void {
  const url = `/api/webview-behavior.php?action=${action}`;
  const body = JSON.stringify(payload);
  if (useBeacon && body.length < 60000) {
    try {
      if (typeof navigator !== 'undefined' && typeof navigator.sendBeacon === 'function') {
        const blob = new Blob([body], { type: 'application/json' });
        if (navigator.sendBeacon(url, blob)) return;
      }
    } catch {
      // fallback to fetch
    }
  }
  try {
    void fetch(url, {
      method: 'POST',
      keepalive: body.length < 60000,
      headers: { 'Content-Type': 'application/json' },
      body,
    }).catch(() => {
      // silencioso
    });
  } catch {
    // noop
  }
}

export interface BehaviorCaptureController {
  stop: () => void;
  setBranchId: (branchId: string) => void;
  markAddedToCart: () => void;
  markCompletedOrder: () => void;
}

/**
 * Inicia la captura de Mapa de Calor (clics/scroll) y Grabación de Sesión (rrweb)
 * de forma silenciosa y no bloqueante en /carta.
 */
export function startWebviewBehaviorCapture(options: {
  branchId: string;
  hasPhone?: boolean;
}): BehaviorCaptureController {
  const noopController: BehaviorCaptureController = {
    stop: () => {},
    setBranchId: () => {},
    markAddedToCart: () => {},
    markCompletedOrder: () => {},
  };

  if (typeof window === 'undefined' || isWebviewPreviewMode()) {
    return noopController;
  }

  let currentBranchId = String(options.branchId || '').trim();
  const hasPhone = Boolean(options.hasPhone);
  const visitorId = getVisitorId();
  const sessionId = getSessionId();
  const device = detectDevice();
  const source = detectSource(hasPhone);
  const startedAtMs = Date.now();
  const startedAtIso = new Date(startedAtMs).toISOString().slice(0, 19).replace('T', ' ');

  let stopped = false;
  let clicksCount = 0;
  let maxScrollPct = 0;
  let addedToCart = false;
  let completedOrder = false;
  let chunkIndex = 0;
  const MAX_CHUNKS = 20; // Límite seguro de chunks por sesión para evitar saturar MySQL en hora pico
  const localDevFallback = isLocalDevHost();
  const rrwebEnabledForSession = shouldRecordRrwebSession();

  const heatmapQueue: Array<HeatmapPoint & { kind: 'click' | 'scroll' }> = [];
  const recordedScrollMilestones = new Set<number>();
  let rrwebEventsBuffer: unknown[] = [];
  let rrwebStopFn: (() => void) | null = null;

  const computeScrollPct = (): number => {
    const doc = document.documentElement;
    const scrollH = Math.max(doc.scrollHeight, window.innerHeight);
    const reached = window.scrollY + window.innerHeight;
    return Math.min(100, Math.max(0, Math.round((reached / Math.max(1, scrollH)) * 100)));
  };

  const recordScrollMilestoneIfNeeded = () => {
    const pct = computeScrollPct();
    if (pct > maxScrollPct) {
      maxScrollPct = pct;
    }
    const milestones = [25, 50, 75, 90, 100];
    for (const m of milestones) {
      if (pct >= m && !recordedScrollMilestones.has(m)) {
        recordedScrollMilestones.add(m);
        const doc = document.documentElement;
        heatmapQueue.push({
          kind: 'scroll',
          xPct: 50,
          yPct: m,
          yPx: Math.round(window.scrollY + window.innerHeight),
          viewportW: window.innerWidth,
          viewportH: window.innerHeight,
          scrollH: Math.max(doc.scrollHeight, window.innerHeight),
          elementLabel: `Scroll ${m}%`,
          elementTag: 'window',
        });
      }
    }
  };

  // Registrar profundidad inicial (por si el usuario nunca hace scroll)
  window.setTimeout(() => {
    if (!stopped) recordScrollMilestoneIfNeeded();
  }, 800);

  const onPointerDown = (e: PointerEvent) => {
    if (stopped) return;
    if (e.button && e.button !== 0) return;
    clicksCount += 1;
    const vw = Math.max(1, window.innerWidth);
    const vh = Math.max(1, window.innerHeight);
    const scrollH = Math.max(document.documentElement.scrollHeight, vh);
    const xPct = Number(Math.min(100, Math.max(0, (e.clientX / vw) * 100)).toFixed(2));
    const yPx = Math.max(0, Math.round(e.clientY + window.scrollY));
    const yPct = Number(Math.min(100, Math.max(0, (yPx / Math.max(1, scrollH)) * 100)).toFixed(2));
    const { label, tag } = extractElementInfo(e.target);

    heatmapQueue.push({
      kind: 'click',
      xPct,
      yPct,
      yPx,
      viewportW: vw,
      viewportH: vh,
      scrollH,
      elementLabel: label,
      elementTag: tag,
    });
  };

  let scrollThrottleTimer: number | null = null;
  const onScroll = () => {
    if (stopped || scrollThrottleTimer !== null) return;
    scrollThrottleTimer = window.setTimeout(() => {
      scrollThrottleTimer = null;
      recordScrollMilestoneIfNeeded();
    }, 350);
  };

  const flushHeatmap = (useBeacon = false) => {
    if (!heatmapQueue.length) return;
    const batch = heatmapQueue.splice(0, 60);
    if (localDevFallback) {
      const ts = Date.now();
      saveLocalHeatmapPoints(
        batch.map((pt) => ({
          ...pt,
          sessionId,
          visitorId,
          branchId: currentBranchId,
          device,
          ts,
        }))
      );
    }
    postBehavior(
      'heatmap',
      {
        sessionId,
        visitorId,
        branchId: currentBranchId,
        device,
        points: batch,
      },
      useBeacon
    );
  };

  const flushRecording = (useBeacon = false) => {
    if (!rrwebEnabledForSession || !rrwebEventsBuffer.length || chunkIndex >= MAX_CHUNKS) return;
    const eventsToSend = rrwebEventsBuffer;
    rrwebEventsBuffer = [];
    const currentChunk = chunkIndex;
    chunkIndex += 1;
    const durationMs = Math.max(0, Date.now() - startedAtMs);

    if (localDevFallback) {
      const nowIso = new Date().toISOString().slice(0, 19).replace('T', ' ');
      const meta: SessionRecordingMeta = {
        sessionId,
        visitorId,
        branchId: currentBranchId,
        source,
        device,
        viewportW: window.innerWidth,
        viewportH: window.innerHeight,
        startedAt: startedAtIso,
        updatedAt: nowIso,
        durationMs,
        eventsCount: eventsToSend.length,
        clicksCount,
        maxScrollPct,
        addedToCart,
        completedOrder,
      };
      saveLocalRecordingChunk(meta, eventsToSend);
    }

    postBehavior(
      'record',
      {
        sessionId,
        visitorId,
        branchId: currentBranchId,
        source,
        device,
        viewportW: window.innerWidth,
        viewportH: window.innerHeight,
        chunkIndex: currentChunk,
        durationMs,
        clicksCount,
        maxScrollPct,
        addedToCart,
        completedOrder,
        events: eventsToSend,
      },
      useBeacon
    );
  };

  const onVisibilityOrHide = () => {
    if (document.visibilityState === 'hidden') {
      flushHeatmap(true);
      flushRecording(true);
    }
  };

  const onPageHide = () => {
    flushHeatmap(true);
    flushRecording(true);
  };

  window.addEventListener('pointerdown', onPointerDown, { passive: true, capture: true });
  window.addEventListener('scroll', onScroll, { passive: true });
  document.addEventListener('visibilitychange', onVisibilityOrHide);
  window.addEventListener('pagehide', onPageHide);

  const heatmapTimer = window.setInterval(() => {
    if (document.visibilityState === 'visible') flushHeatmap(false);
  }, 12000);
  const recordTimer = rrwebEnabledForSession
    ? window.setInterval(() => {
        if (document.visibilityState === 'visible') flushRecording(false);
      }, 15000)
    : null;

  // Lazy-load rrweb solo en sesiones muestreadas (20%) y diferido en idle para no competir con LCP ni CPU móvil
  let rrwebIdleTimer: number | null = null;
  const startDeferredRrweb = () => {
    if (stopped) return;
    void import('rrweb')
      .then((rrwebMod) => {
        if (stopped || typeof rrwebMod.record !== 'function') return;
        const stopRec = rrwebMod.record({
          emit(event) {
            if (stopped || chunkIndex >= MAX_CHUNKS) return;
            rrwebEventsBuffer.push(event);
            if (rrwebEventsBuffer.length >= 120) {
              flushRecording(false);
            }
          },
          maskInputOptions: {
            password: true,
            email: true,
            tel: true,
          },
          sampling: {
            mousemove: 200,
            mouseInteraction: true,
            scroll: 300,
            input: 'last',
          },
          slimDOMOptions: {
            script: true,
            comment: true,
            headFavicon: true,
            headWhitespace: true,
            headMetaSocial: true,
            headMetaRobots: true,
            headMetaHttpEquiv: true,
          },
          recordCanvas: false,
          collectFonts: false,
          inlineImages: false,
        });
        if (typeof stopRec === 'function') {
          rrwebStopFn = stopRec;
        }
      })
      .catch(() => {
        // silencioso si rrweb no puede inicializarse
      });
  };

  if (rrwebEnabledForSession) {
    const winWithIdle = window as Window & {
      requestIdleCallback?: (cb: () => void, opts?: { timeout: number }) => number;
    };
    if (typeof winWithIdle.requestIdleCallback === 'function') {
      rrwebIdleTimer = window.setTimeout(() => {
        rrwebIdleTimer = null;
        winWithIdle.requestIdleCallback?.(startDeferredRrweb, { timeout: 3000 });
      }, 2200);
    } else {
      rrwebIdleTimer = window.setTimeout(() => {
        rrwebIdleTimer = null;
        startDeferredRrweb();
      }, 2500);
    }
  }

  return {
    setBranchId: (bId: string) => {
      currentBranchId = String(bId || '').trim();
    },
    markAddedToCart: () => {
      addedToCart = true;
    },
    markCompletedOrder: () => {
      completedOrder = true;
      flushHeatmap(false);
      flushRecording(false);
    },
    stop: () => {
      if (stopped) return;
      stopped = true;
      window.clearInterval(heatmapTimer);
      if (recordTimer !== null) window.clearInterval(recordTimer);
      if (scrollThrottleTimer !== null) window.clearTimeout(scrollThrottleTimer);
      if (rrwebIdleTimer !== null) window.clearTimeout(rrwebIdleTimer);
      window.removeEventListener('pointerdown', onPointerDown, true);
      window.removeEventListener('scroll', onScroll);
      document.removeEventListener('visibilitychange', onVisibilityOrHide);
      window.removeEventListener('pagehide', onPageHide);
      try {
        rrwebStopFn?.();
      } catch {
        // ignore
      }
      flushHeatmap(true);
      flushRecording(true);
    },
  };
}

// =========================================================================
// Consultas para el Panel de Métricas (con fallback local automático)
// =========================================================================

function buildLocalHeatmapFallback(
  days: number,
  branchId: string,
  device: string
): HeatmapReport {
  let entries: LocalHeatmapEntry[] = [];
  try {
    const raw = localStorage.getItem(LOCAL_HEATMAP_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    entries = Array.isArray(parsed) ? parsed : [];
  } catch {
    entries = [];
  }

  const startOfToday = new Date();
  startOfToday.setHours(0, 0, 0, 0);
  const sinceMs = startOfToday.getTime() - (days - 1) * 86400 * 1000;
  const filterBranch = branchId !== '' && branchId !== 'all' && branchId !== 'consolidated';
  const filterDevice = device === 'mobile' || device === 'desktop';

  const filtered = entries.filter(
    (e) =>
      e.ts >= sinceMs &&
      (!filterBranch || e.branchId === branchId) &&
      (!filterDevice || e.device === device)
  );

  const clickEntries = filtered.filter((e) => e.kind === 'click');
  const points: HeatmapPoint[] = clickEntries.map((e) => ({
    xPct: e.xPct,
    yPct: e.yPct,
    yPx: e.yPx,
    viewportW: e.viewportW,
    viewportH: e.viewportH,
    scrollH: e.scrollH,
    elementLabel: e.elementLabel,
    elementTag: e.elementTag,
  }));

  const labelMap = new Map<string, { tag: string; count: number }>();
  for (const p of points) {
    if (!p.elementLabel) continue;
    const prev = labelMap.get(p.elementLabel) || { tag: p.elementTag, count: 0 };
    prev.count += 1;
    labelMap.set(p.elementLabel, prev);
  }
  const totalClicks = points.length;
  const topElements: HeatmapTopElement[] = Array.from(labelMap.entries())
    .map(([label, v]) => ({
      label,
      tag: v.tag,
      count: v.count,
      pct: totalClicks > 0 ? Number(((v.count / totalClicks) * 100).toFixed(1)) : 0,
    }))
    .sort((a, b) => b.count - a.count)
    .slice(0, 12);

  const scrollBySession = new Map<string, number>();
  for (const e of filtered.filter((x) => x.kind === 'scroll')) {
    const prev = scrollBySession.get(e.sessionId) || 0;
    if (e.yPct > prev) scrollBySession.set(e.sessionId, e.yPct);
  }
  const vals = Array.from(scrollBySession.values());
  const totalSessions = vals.length;
  const avgMaxScroll =
    totalSessions > 0 ? Number((vals.reduce((a, b) => a + b, 0) / totalSessions).toFixed(1)) : 0;
  const pctReach = (min: number) =>
    totalSessions > 0 ? Number(((vals.filter((v) => v >= min).length / totalSessions) * 100).toFixed(1)) : 0;

  return {
    dataSource: 'local',
    days,
    branchId: filterBranch ? branchId : 'all',
    device,
    totalClicks,
    points,
    topElements,
    scrollDepth: {
      totalSessions,
      avgMaxScroll,
      reach25: pctReach(25),
      reach50: pctReach(50),
      reach75: pctReach(75),
      reach90: pctReach(90),
    },
  };
}

export async function fetchWebviewHeatmap(
  days = 7,
  branchId = 'all',
  device: 'all' | 'mobile' | 'desktop' = 'mobile'
): Promise<HeatmapReport> {
  const safeDays = Math.max(1, Math.min(90, days));
  const qs = new URLSearchParams({
    action: 'heatmap',
    days: String(safeDays),
    branchId: branchId || 'all',
    device,
  });
  try {
    const res = await fetch(`/api/webview-behavior.php?${qs.toString()}`, {
      method: 'GET',
      cache: 'no-store',
      credentials: 'include',
      headers: getAuthHeaders(),
    });
    if (res.ok && (res.headers.get('content-type') || '').includes('json')) {
      const body = await res.json();
      if (body && body.success === true) {
        return {
          dataSource: 'server',
          days: body.days ?? safeDays,
          branchId: body.branchId ?? branchId,
          device: body.device ?? device,
          totalClicks: Number(body.totalClicks || 0),
          points: Array.isArray(body.points) ? body.points : [],
          topElements: Array.isArray(body.topElements) ? body.topElements : [],
          scrollDepth: body.scrollDepth || {
            totalSessions: 0,
            avgMaxScroll: 0,
            reach25: 0,
            reach50: 0,
            reach75: 0,
            reach90: 0,
          },
        };
      }
    }
  } catch {
    // fallback local
  }
  return buildLocalHeatmapFallback(safeDays, branchId, device);
}

function readLocalRecordings(): LocalRecordingEntry[] {
  try {
    const raw = localStorage.getItem(LOCAL_RECORDINGS_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export async function fetchWebviewRecordings(
  days = 7,
  branchId = 'all',
  device: 'all' | 'mobile' | 'desktop' = 'all'
): Promise<{ dataSource: 'server' | 'local'; recordings: SessionRecordingMeta[] }> {
  const safeDays = Math.max(1, Math.min(90, days));
  const qs = new URLSearchParams({
    action: 'recordings',
    days: String(safeDays),
    branchId: branchId || 'all',
    device,
  });
  try {
    const res = await fetch(`/api/webview-behavior.php?${qs.toString()}`, {
      method: 'GET',
      cache: 'no-store',
      credentials: 'include',
      headers: getAuthHeaders(),
    });
    if (res.ok && (res.headers.get('content-type') || '').includes('json')) {
      const body = await res.json();
      if (body && body.success === true && Array.isArray(body.recordings)) {
        return { dataSource: 'server', recordings: body.recordings };
      }
    }
  } catch {
    // fallback local
  }

  const filterBranch = branchId !== '' && branchId !== 'all' && branchId !== 'consolidated';
  const filterDevice = device === 'mobile' || device === 'desktop';
  const local = readLocalRecordings()
    .map((r) => r.meta)
    .filter(
      (m) =>
        (!filterBranch || m.branchId === branchId) &&
        (!filterDevice || m.device === device)
    );
  return { dataSource: 'local', recordings: local };
}

export async function fetchWebviewRecordingDetail(
  sessionId: string
): Promise<SessionRecordingDetail | null> {
  const qs = new URLSearchParams({ action: 'recording', sessionId });
  try {
    const res = await fetch(`/api/webview-behavior.php?${qs.toString()}`, {
      method: 'GET',
      cache: 'no-store',
      credentials: 'include',
      headers: getAuthHeaders(),
    });
    if (res.ok && (res.headers.get('content-type') || '').includes('json')) {
      const body = await res.json();
      if (body && body.success === true && body.recording) {
        return {
          dataSource: 'server',
          recording: body.recording,
          events: Array.isArray(body.events) ? body.events : [],
        };
      }
    }
  } catch {
    // fallback local
  }

  const localMatch = readLocalRecordings().find((r) => r.meta.sessionId === sessionId);
  if (!localMatch) return null;
  return {
    dataSource: 'local',
    recording: localMatch.meta,
    events: localMatch.events,
  };
}

export async function deleteWebviewRecording(sessionId: string): Promise<boolean> {
  const qs = new URLSearchParams({ action: 'recording', sessionId });
  let serverOk = false;
  try {
    const res = await fetch(`/api/webview-behavior.php?${qs.toString()}`, {
      method: 'DELETE',
      credentials: 'include',
      headers: getAuthHeaders(),
    });
    if (res.ok) serverOk = true;
  } catch {
    // ignore
  }
  try {
    const local = readLocalRecordings().filter((r) => r.meta.sessionId !== sessionId);
    localStorage.setItem(LOCAL_RECORDINGS_KEY, JSON.stringify(local));
    return true;
  } catch {
    return serverOk;
  }
}
