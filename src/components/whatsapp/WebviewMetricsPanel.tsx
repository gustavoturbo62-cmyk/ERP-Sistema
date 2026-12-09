import React, { useEffect, useMemo, useState } from 'react';
import {
  BarChart3,
  Users,
  Eye,
  ShoppingCart,
  CheckCircle2,
  RefreshCw,
  Smartphone,
  Monitor,
  Clock,
  TrendingUp,
  TrendingDown,
  Copy,
  Check,
  Store,
  Sparkles,
  Flame,
  Video,
} from 'lucide-react';
import { useSettings } from '../../context/SettingsContext';
import { fetchWebviewMetrics, WebviewMetricsReport } from '../../utils/webviewMetrics';
import { WebviewHeatmapPanel } from './WebviewHeatmapPanel';
import { WebviewRecordingsPanel } from './WebviewRecordingsPanel';

const RANGE_OPTIONS: Array<{ days: number; label: string }> = [
  { days: 1, label: 'Hoy' },
  { days: 7, label: '7 días' },
  { days: 30, label: '30 días' },
  { days: 90, label: '90 días' },
];

const SOURCE_LABELS: Record<string, string> = {
  whatsapp: 'WhatsApp',
  qr: 'Código QR',
  direct: 'Enlace Directo',
  instagram: 'Instagram',
  facebook: 'Facebook',
  tiktok: 'TikTok',
  google: 'Google',
};

export const WebviewMetricsPanel: React.FC = () => {
  const { activeTenant, tenants, branchScope, customization, dispatchToast } = useSettings();
  const [activeSubTab, setActiveSubTab] = useState<'overview' | 'heatmap' | 'recordings'>('overview');
  const [days, setDays] = useState<number>(7);
  const [report, setReport] = useState<WebviewMetricsReport | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [copiedLink, setCopiedLink] = useState<boolean>(false);

  const effectiveBranchId = branchScope === 'consolidated' ? 'all' : activeTenant.id;

  const loadMetrics = async (targetDays = days, targetBranch = effectiveBranchId) => {
    setLoading(true);
    const data = await fetchWebviewMetrics(targetDays, targetBranch);
    setReport(data);
    setLoading(false);
  };

  useEffect(() => {
    void loadMetrics(days, effectiveBranchId);
  }, [days, effectiveBranchId]);

  const branchNameById = useMemo(() => {
    const map = new Map<string, string>();
    for (const t of tenants) {
      map.set(t.id, t.name.replace(/^Gastro\s*-\s*/i, ''));
    }
    return map;
  }, [tenants]);

  const shareUrl = useMemo(() => {
    if (typeof window === 'undefined') return '/carta';
    const base = `${window.location.origin}/carta`;
    return branchScope === 'branch' && activeTenant?.id
      ? `${base}?branch=${encodeURIComponent(activeTenant.id)}&source=whatsapp`
      : `${base}?source=whatsapp`;
  }, [branchScope, activeTenant?.id]);

  const handleCopyLink = async () => {
    try {
      await navigator.clipboard.writeText(shareUrl);
      setCopiedLink(true);
      dispatchToast('Enlace Copiado', 'Enlace medible de la Carta WebView copiado.', 'success');
      setTimeout(() => setCopiedLink(false), 2000);
    } catch {
      dispatchToast('No se pudo copiar', shareUrl, 'warning');
    }
  };

  const summary = report?.summary;
  const maxDailyViews = Math.max(1, ...(report?.daily.map((d) => d.views) || [1]));
  const maxHourlyViews = Math.max(1, ...(report?.hourly.map((h) => h.views) || [1]));
  const peakHourEntry = useMemo(() => {
    if (!report?.hourly.length) return null;
    return report.hourly.reduce((best, cur) => (cur.views > best.views ? cur : best), report.hourly[0]);
  }, [report?.hourly]);

  const totalDeviceViews = (report?.devices.mobile || 0) + (report?.devices.desktop || 0);
  const mobilePct =
    totalDeviceViews > 0 ? Math.round(((report?.devices.mobile || 0) / totalDeviceViews) * 100) : 0;
  const desktopPct = totalDeviceViews > 0 ? 100 - mobilePct : 0;

  const funnelSteps = useMemo(() => {
    if (!summary) return [];
    const base = Math.max(1, summary.uniqueSessions || summary.totalViews);
    return [
      {
        label: 'Entraron a la Carta',
        value: summary.uniqueSessions || summary.totalViews,
        pct: summary.totalViews > 0 ? 100 : 0,
        color: customization.primaryColor,
      },
      {
        label: 'Vieron detalle de productos',
        value: summary.productViews,
        pct: Math.min(100, Math.round((summary.productViews / base) * 100)),
        color: '#0ea5e9',
      },
      {
        label: 'Agregaron al carrito',
        value: summary.addToCartSessions,
        pct: Math.min(100, Math.round((summary.addToCartSessions / base) * 100)),
        color: '#f59e0b',
      },
      {
        label: 'Abrieron checkout',
        value: summary.checkoutSessions,
        pct: Math.min(100, Math.round((summary.checkoutSessions / base) * 100)),
        color: '#8b5cf6',
      },
      {
        label: 'Completaron pedido',
        value: summary.ordersCompleted,
        pct: Math.min(100, Math.round((summary.ordersCompleted / base) * 100)),
        color: '#10b981',
      },
    ];
  }, [summary, customization.primaryColor]);

  return (
    <div className="space-y-5">
      {/* Top Controls Bar */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 p-4 rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900">
        <div>
          <div className="flex items-center gap-2 flex-wrap">
            <BarChart3 className="w-5 h-5 shrink-0" style={{ color: customization.primaryColor }} />
            <h3 className="text-base font-bold text-zinc-900 dark:text-zinc-100">
              Métricas de Carta WebView (/carta)
            </h3>
            <span className="text-[11px] font-semibold px-2 py-0.5 rounded-full bg-zinc-100 dark:bg-zinc-800 text-zinc-600 dark:text-zinc-300">
              {branchScope === 'consolidated'
                ? 'Todas las sedes'
                : activeTenant.name.replace(/^Gastro\s*-\s*/i, '')}
            </span>
            {report && (
              <span
                className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${
                  report.dataSource === 'server'
                    ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400'
                    : 'bg-amber-500/15 text-amber-600 dark:text-amber-400'
                }`}
              >
                {report.dataSource === 'server' ? 'MySQL en vivo' : 'Modo local'}
              </span>
            )}
          </div>
          <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5">
            Visitas únicas, embudo de conversión, horas pico y productos más vistos en tu carta de WhatsApp.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex items-center p-1 rounded-xl bg-zinc-100 dark:bg-zinc-800/80 border border-zinc-200 dark:border-zinc-700">
            {RANGE_OPTIONS.map((opt) => {
              const active = days === opt.days;
              return (
                <button
                  key={opt.days}
                  type="button"
                  onClick={() => setDays(opt.days)}
                  style={active ? { backgroundColor: customization.primaryColor } : undefined}
                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-all whitespace-nowrap ${
                    active
                      ? 'text-white shadow-sm'
                      : 'text-zinc-600 dark:text-zinc-300 hover:text-zinc-900 dark:hover:text-white'
                  }`}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>

          <button
            type="button"
            onClick={() => void handleCopyLink()}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-800 text-zinc-800 dark:text-zinc-100 hover:bg-zinc-100 dark:hover:bg-zinc-700 transition-colors whitespace-nowrap"
          >
            {copiedLink ? <Check className="w-3.5 h-3.5 text-emerald-500" /> : <Copy className="w-3.5 h-3.5" />}
            Copiar link /carta
          </button>

          <button
            type="button"
            onClick={() => void loadMetrics(days, effectiveBranchId)}
            disabled={loading}
            className="inline-flex items-center justify-center p-2 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-800 text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-700 transition-colors"
            title="Actualizar métricas"
          >
            <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
          </button>
        </div>
      </div>

      {/* Sub-navigation: Resumen | Mapa de Calor | Grabaciones */}
      <div className="flex flex-wrap items-center gap-2">
        {[
          { id: 'overview' as const, label: 'Resumen y Embudo', icon: BarChart3 },
          { id: 'heatmap' as const, label: 'Mapa de Calor', icon: Flame },
          { id: 'recordings' as const, label: 'Grabaciones de Pantalla', icon: Video },
        ].map((tab) => {
          const Icon = tab.icon;
          const active = activeSubTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveSubTab(tab.id)}
              style={active ? { backgroundColor: customization.primaryColor } : undefined}
              className={`inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-bold transition-all whitespace-nowrap border ${
                active
                  ? 'text-white border-transparent shadow-sm'
                  : 'bg-white dark:bg-zinc-900 border-zinc-200 dark:border-zinc-800 text-zinc-700 dark:text-zinc-300 hover:bg-zinc-50 dark:hover:bg-zinc-800'
              }`}
            >
              <Icon className="w-4 h-4 shrink-0" />
              {tab.label}
            </button>
          );
        })}
      </div>

      {activeSubTab === 'heatmap' && (
        <WebviewHeatmapPanel days={days} branchId={effectiveBranchId} />
      )}

      {activeSubTab === 'recordings' && (
        <WebviewRecordingsPanel
          days={days}
          branchId={effectiveBranchId}
          branchNameById={branchNameById}
        />
      )}

      {activeSubTab === 'overview' && (
        <>
          {/* KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="p-4 rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-zinc-500 dark:text-zinc-400">
              Personas únicas
            </span>
            <div className="p-2 rounded-xl bg-sky-500/10 text-sky-600 dark:text-sky-400">
              <Users className="w-4 h-4" />
            </div>
          </div>
          <p className="text-2xl font-black text-zinc-900 dark:text-zinc-100 mt-2">
            {summary ? summary.uniqueVisitors.toLocaleString() : '—'}
          </p>
          {summary && (
            <div className="flex items-center gap-1 mt-1 text-xs">
              {summary.visitorsDeltaPct >= 0 ? (
                <TrendingUp className="w-3.5 h-3.5 text-emerald-500" />
              ) : (
                <TrendingDown className="w-3.5 h-3.5 text-rose-500" />
              )}
              <span
                className={
                  summary.visitorsDeltaPct >= 0
                    ? 'font-semibold text-emerald-600 dark:text-emerald-400'
                    : 'font-semibold text-rose-600 dark:text-rose-400'
                }
              >
                {summary.visitorsDeltaPct >= 0 ? '+' : ''}
                {summary.visitorsDeltaPct}%
              </span>
              <span className="text-zinc-500 dark:text-zinc-400">vs período anterior</span>
            </div>
          )}
        </div>

        <div className="p-4 rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-zinc-500 dark:text-zinc-400">
              Visitas totales
            </span>
            <div className="p-2 rounded-xl bg-amber-500/10 text-amber-600 dark:text-amber-400">
              <Eye className="w-4 h-4" />
            </div>
          </div>
          <p className="text-2xl font-black text-zinc-900 dark:text-zinc-100 mt-2">
            {summary ? summary.totalViews.toLocaleString() : '—'}
          </p>
          {summary && (
            <div className="flex items-center gap-1 mt-1 text-xs">
              {summary.viewsDeltaPct >= 0 ? (
                <TrendingUp className="w-3.5 h-3.5 text-emerald-500" />
              ) : (
                <TrendingDown className="w-3.5 h-3.5 text-rose-500" />
              )}
              <span
                className={
                  summary.viewsDeltaPct >= 0
                    ? 'font-semibold text-emerald-600 dark:text-emerald-400'
                    : 'font-semibold text-rose-600 dark:text-rose-400'
                }
              >
                {summary.viewsDeltaPct >= 0 ? '+' : ''}
                {summary.viewsDeltaPct}%
              </span>
              <span className="text-zinc-500 dark:text-zinc-400">
                · {summary.uniqueSessions} sesiones
              </span>
            </div>
          )}
        </div>

        <div className="p-4 rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-zinc-500 dark:text-zinc-400">
              Conversión a pedido
            </span>
            <div className="p-2 rounded-xl bg-emerald-500/10 text-emerald-600 dark:text-emerald-400">
              <CheckCircle2 className="w-4 h-4" />
            </div>
          </div>
          <p className="text-2xl font-black text-zinc-900 dark:text-zinc-100 mt-2">
            {summary ? `${summary.conversionRate}%` : '—'}
          </p>
          <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-1">
            {summary ? `${summary.cartConversionRate}% agregó al carrito` : 'Cargando...'}
          </p>
        </div>

        <div className="p-4 rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-zinc-500 dark:text-zinc-400">
              Pedidos WebView
            </span>
            <div className="p-2 rounded-xl bg-violet-500/10 text-violet-600 dark:text-violet-400">
              <ShoppingCart className="w-4 h-4" />
            </div>
          </div>
          <p className="text-2xl font-black text-zinc-900 dark:text-zinc-100 mt-2">
            {summary ? summary.ordersCompleted.toLocaleString() : '—'}
          </p>
          <p className="text-xs font-semibold text-emerald-600 dark:text-emerald-400 mt-1">
            S/ {summary ? summary.totalRevenue.toFixed(2) : '0.00'} facturados
          </p>
        </div>
      </div>

      {/* Funnel + Daily Chart */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        <div className="lg:col-span-5 p-5 rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 space-y-3.5">
          <h4 className="text-sm font-bold text-zinc-900 dark:text-zinc-100 flex items-center gap-2">
            <Sparkles className="w-4 h-4" style={{ color: customization.primaryColor }} />
            Embudo de Conversión
          </h4>
          <div className="space-y-3">
            {funnelSteps.map((step) => (
              <div key={step.label} className="space-y-1">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-medium text-zinc-700 dark:text-zinc-300">{step.label}</span>
                  <span className="font-bold text-zinc-900 dark:text-zinc-100">
                    {step.value.toLocaleString()}{' '}
                    <span className="text-zinc-400 font-normal">({step.pct}%)</span>
                  </span>
                </div>
                <div className="h-2.5 w-full rounded-full bg-zinc-100 dark:bg-zinc-800 overflow-hidden">
                  <div
                    className="h-full rounded-full transition-all duration-500"
                    style={{ width: `${Math.max(step.value > 0 ? 4 : 0, step.pct)}%`, backgroundColor: step.color }}
                  />
                </div>
              </div>
            ))}
          </div>

          {summary && (
            <div className="pt-3 border-t border-zinc-100 dark:border-zinc-800 space-y-2">
              <p className="text-[11px] font-bold uppercase tracking-wider text-zinc-400">
                Diagnóstico en Checkout
              </p>
              <div className="grid grid-cols-2 gap-2">
                <div className="px-2.5 py-2 rounded-xl bg-zinc-50 dark:bg-zinc-800/60 border border-zinc-200/70 dark:border-zinc-700/60 flex items-center justify-between text-xs">
                  <span className="text-zinc-500 dark:text-zinc-400 truncate">Paso 2 (Pago)</span>
                  <span className="font-black text-zinc-900 dark:text-white tabular-nums">
                    {(summary.checkoutPaymentStepSessions ?? 0).toLocaleString()}
                  </span>
                </div>
                <div className="px-2.5 py-2 rounded-xl bg-zinc-50 dark:bg-zinc-800/60 border border-zinc-200/70 dark:border-zinc-700/60 flex items-center justify-between text-xs">
                  <span className="text-zinc-500 dark:text-zinc-400 truncate">Clics Confirmar</span>
                  <span className="font-black text-zinc-900 dark:text-white tabular-nums">
                    {(summary.checkoutPayClicks ?? 0).toLocaleString()}
                  </span>
                </div>
                <div className="px-2.5 py-2 rounded-xl bg-rose-500/5 border border-rose-500/20 flex items-center justify-between text-xs">
                  <span className="text-rose-700 dark:text-rose-300 truncate">Errores validación</span>
                  <span className="font-black text-rose-700 dark:text-rose-300 tabular-nums">
                    {(summary.checkoutValidationErrors ?? 0).toLocaleString()}
                  </span>
                </div>
                <div className="px-2.5 py-2 rounded-xl bg-amber-500/5 border border-amber-500/20 flex items-center justify-between text-xs">
                  <span className="text-amber-700 dark:text-amber-300 truncate">Alertas GPS</span>
                  <span className="font-black text-amber-700 dark:text-amber-300 tabular-nums">
                    {(summary.checkoutGpsBlocks ?? 0).toLocaleString()}
                  </span>
                </div>
              </div>
            </div>
          )}
        </div>

        <div className="lg:col-span-7 p-5 rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 flex flex-col justify-between gap-4">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h4 className="text-sm font-bold text-zinc-900 dark:text-zinc-100">
                Visitas por día
              </h4>
              <p className="text-xs text-zinc-500 dark:text-zinc-400">
                Evolución diaria de ingresos a la carta webview
              </p>
            </div>
            {peakHourEntry && peakHourEntry.views > 0 && (
              <span className="inline-flex items-center gap-1.5 text-xs font-semibold px-2.5 py-1 rounded-full bg-amber-500/10 text-amber-600 dark:text-amber-400">
                <Clock className="w-3.5 h-3.5" />
                Hora pico: {String(peakHourEntry.hour).padStart(2, '0')}:00 ({peakHourEntry.views})
              </span>
            )}
          </div>

          <div className="flex items-end gap-1.5 h-36 pt-2">
            {(report?.daily || []).slice(-14).map((pt) => {
              const pct = Math.round((pt.views / maxDailyViews) * 100);
              const shortLabel = pt.date.slice(5);
              return (
                <div key={pt.date} className="flex-1 flex flex-col items-center gap-1.5 min-w-0">
                  <span className="text-[10px] font-bold text-zinc-500 dark:text-zinc-400">
                    {pt.views > 0 ? pt.views : ''}
                  </span>
                  <div className="w-full flex-1 flex items-end">
                    <div
                      title={`${pt.date}: ${pt.views} visitas · ${pt.uniqueVisitors} únicas · ${pt.orders} pedidos`}
                      style={{
                        height: `${Math.max(pt.views > 0 ? 10 : 3, pct)}%`,
                        backgroundColor: pt.views > 0 ? customization.primaryColor : undefined,
                      }}
                      className={`w-full rounded-t-lg transition-all ${
                        pt.views === 0 ? 'bg-zinc-100 dark:bg-zinc-800' : ''
                      }`}
                    />
                  </div>
                  <span className="text-[10px] text-zinc-500 dark:text-zinc-400 truncate w-full text-center">
                    {shortLabel}
                  </span>
                </div>
              );
            })}
          </div>

          {/* 24h Peak Strip */}
          <div className="pt-3 border-t border-zinc-100 dark:border-zinc-800">
            <div className="flex items-center justify-between text-[11px] text-zinc-500 dark:text-zinc-400 mb-1.5">
              <span className="font-semibold">Distribución por hora (00h – 23h)</span>
              <span>Ideal para programar campañas de WhatsApp</span>
            </div>
            <div className="grid grid-cols-12 sm:grid-cols-24 gap-1 items-end h-10">
              {(report?.hourly || []).map((h) => {
                const hPct = Math.round((h.views / maxHourlyViews) * 100);
                return (
                  <div
                    key={h.hour}
                    title={`${String(h.hour).padStart(2, '0')}:00 — ${h.views} visitas`}
                    className="h-full flex items-end"
                  >
                    <div
                      style={{
                        height: `${Math.max(h.views > 0 ? 18 : 8, hPct)}%`,
                        backgroundColor: h.views > 0 ? customization.primaryColor : undefined,
                        opacity: h.views > 0 ? 0.35 + (hPct / 100) * 0.65 : 1,
                      }}
                      className={`w-full rounded-sm ${
                        h.views === 0 ? 'bg-zinc-100 dark:bg-zinc-800' : ''
                      }`}
                    />
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      </div>

      {/* Bottom Row: Top Products + Sources/Devices + Branches */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        {/* Top Products */}
        <div className="p-5 rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 space-y-3">
          <h4 className="text-sm font-bold text-zinc-900 dark:text-zinc-100">
            Productos más vistos / agregados
          </h4>
          {report && report.topProducts.length > 0 ? (
            <div className="space-y-2.5">
              {report.topProducts.slice(0, 6).map((p, idx) => (
                <div
                  key={p.productId}
                  className="flex items-center justify-between gap-2 text-xs py-1.5 border-b border-zinc-100 dark:border-zinc-800 last:border-b-0"
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <span className="w-5 h-5 rounded-md bg-zinc-100 dark:bg-zinc-800 text-zinc-600 dark:text-zinc-300 font-bold flex items-center justify-center shrink-0 text-[10px]">
                      {idx + 1}
                    </span>
                    <span className="font-medium text-zinc-800 dark:text-zinc-200 truncate">
                      {p.productName}
                    </span>
                  </div>
                  <div className="flex items-center gap-2 shrink-0 text-[11px]">
                    <span className="text-zinc-500 dark:text-zinc-400">{p.views} vistas</span>
                    <span className="font-bold text-emerald-600 dark:text-emerald-400">
                      +{p.addToCart}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <p className="text-xs text-zinc-500 dark:text-zinc-400 py-4">
              Aún no hay interacciones de productos en este período.
            </p>
          )}
        </div>

        {/* Sources & Devices */}
        <div className="p-5 rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 space-y-4">
          <div>
            <h4 className="text-sm font-bold text-zinc-900 dark:text-zinc-100 mb-2.5">
              Dispositivos
            </h4>
            <div className="grid grid-cols-2 gap-2.5">
              <div className="p-3 rounded-xl bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800">
                <div className="flex items-center gap-1.5 text-xs text-zinc-500 dark:text-zinc-400">
                  <Smartphone className="w-3.5 h-3.5" />
                  Móvil
                </div>
                <p className="text-lg font-black text-zinc-900 dark:text-zinc-100 mt-1">
                  {mobilePct}%
                </p>
                <p className="text-[11px] text-zinc-500">{report?.devices.mobile || 0} visitas</p>
              </div>
              <div className="p-3 rounded-xl bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800">
                <div className="flex items-center gap-1.5 text-xs text-zinc-500 dark:text-zinc-400">
                  <Monitor className="w-3.5 h-3.5" />
                  Escritorio
                </div>
                <p className="text-lg font-black text-zinc-900 dark:text-zinc-100 mt-1">
                  {desktopPct}%
                </p>
                <p className="text-[11px] text-zinc-500">{report?.devices.desktop || 0} visitas</p>
              </div>
            </div>
          </div>

          <div>
            <h4 className="text-sm font-bold text-zinc-900 dark:text-zinc-100 mb-2">
              Origen del tráfico
            </h4>
            {report && report.sources.length > 0 ? (
              <div className="space-y-1.5">
                {report.sources.map((s) => (
                  <div key={s.source} className="flex items-center justify-between text-xs">
                    <span className="text-zinc-700 dark:text-zinc-300 font-medium">
                      {SOURCE_LABELS[s.source] || s.source}
                    </span>
                    <span className="font-bold text-zinc-900 dark:text-zinc-100">{s.count}</span>
                  </div>
                ))}
              </div>
            ) : (
              <p className="text-xs text-zinc-500 dark:text-zinc-400">Sin visitas registradas.</p>
            )}
          </div>
        </div>

        {/* Breakdown by Branch */}
        <div className="p-5 rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 space-y-3">
          <h4 className="text-sm font-bold text-zinc-900 dark:text-zinc-100 flex items-center gap-2">
            <Store className="w-4 h-4" style={{ color: customization.primaryColor }} />
            Visitas por Sucursal
          </h4>
          {report && report.branches.length > 0 ? (
            <div className="space-y-2.5">
              {report.branches.map((b) => (
                <div
                  key={b.branchId || 'general'}
                  className="flex items-center justify-between gap-2 text-xs py-1.5 border-b border-zinc-100 dark:border-zinc-800 last:border-b-0"
                >
                  <span className="font-semibold text-zinc-800 dark:text-zinc-200 truncate">
                    {branchNameById.get(b.branchId) || b.branchId || 'General'}
                  </span>
                  <div className="flex items-center gap-2.5 shrink-0 text-[11px]">
                    <span className="text-zinc-500 dark:text-zinc-400">
                      {b.uniqueVisitors} únicas
                    </span>
                    <span className="font-bold text-zinc-900 dark:text-zinc-100">
                      {b.views} visitas
                    </span>
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <p className="text-xs text-zinc-500 dark:text-zinc-400 py-4">
              Abre <code>/carta</code> desde un celular o pestaña nueva para registrar la primera visita.
            </p>
          )}
        </div>
      </div>
        </>
      )}
    </div>
  );
};
