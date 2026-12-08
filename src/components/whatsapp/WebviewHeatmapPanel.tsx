import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Flame,
  Smartphone,
  Monitor,
  MousePointerClick,
  ArrowDownToLine,
  RefreshCw,
  Layers,
  Info,
} from 'lucide-react';
import { useSettings } from '../../context/SettingsContext';
import { fetchWebviewHeatmap, HeatmapPoint, HeatmapReport } from '../../utils/webviewBehavior';

interface WebviewHeatmapPanelProps {
  days: number;
  branchId: string;
}

type HeatmapViewMode = 'clicks' | 'scroll';

/** Construye una tabla de colores térmica de 256 pasos (azul -> cian -> verde -> amarillo -> rojo) */
function buildThermalPalette(): Uint8ClampedArray {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 1;
  const ctx = canvas.getContext('2d');
  if (!ctx) return new Uint8ClampedArray(256 * 4);
  const grad = ctx.createLinearGradient(0, 0, 256, 0);
  grad.addColorStop(0.0, 'rgba(0, 0, 255, 0)');
  grad.addColorStop(0.2, 'rgba(14, 165, 233, 0.72)');
  grad.addColorStop(0.45, 'rgba(34, 197, 94, 0.84)');
  grad.addColorStop(0.7, 'rgba(250, 204, 21, 0.92)');
  grad.addColorStop(0.88, 'rgba(249, 115, 22, 0.96)');
  grad.addColorStop(1.0, 'rgba(239, 68, 68, 1)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 256, 1);
  return ctx.getImageData(0, 0, 256, 1).data;
}

function drawClickHeatmap(
  canvas: HTMLCanvasElement,
  points: HeatmapPoint[],
  width: number,
  height: number,
  radius: number,
  intensity: number
) {
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  ctx.clearRect(0, 0, width, height);
  if (!points.length) return;

  const offscreen = document.createElement('canvas');
  offscreen.width = width;
  offscreen.height = height;
  const octx = offscreen.getContext('2d');
  if (!octx) return;

  const baseAlpha = Math.max(0.12, Math.min(0.65, intensity));

  for (const pt of points) {
    const x = (pt.xPct / 100) * width;
    // Si tenemos yPct y el scrollH registrado es razonable, usar yPct mantiene alineación proporcional;
    // si la página creció poco, mezclar con yPx evita desplazamientos extremos.
    const y =
      pt.yPct > 0
        ? (pt.yPct / 100) * height
        : Math.min(height, Math.max(0, pt.yPx));

    const grad = octx.createRadialGradient(x, y, 0, x, y, radius);
    grad.addColorStop(0, `rgba(0,0,0,${baseAlpha})`);
    grad.addColorStop(0.55, `rgba(0,0,0,${baseAlpha * 0.45})`);
    grad.addColorStop(1, 'rgba(0,0,0,0)');
    octx.fillStyle = grad;
    octx.beginPath();
    octx.arc(x, y, radius, 0, Math.PI * 2);
    octx.fill();
  }

  const imgData = octx.getImageData(0, 0, width, height);
  const data = imgData.data;
  const palette = buildThermalPalette();

  for (let i = 0; i < data.length; i += 4) {
    const alpha = data[i + 3];
    if (alpha === 0) continue;
    const pIdx = alpha * 4;
    data[i] = palette[pIdx];
    data[i + 1] = palette[pIdx + 1];
    data[i + 2] = palette[pIdx + 2];
    data[i + 3] = Math.min(225, Math.round(alpha * 1.15));
  }

  ctx.putImageData(imgData, 0, 0);
}

function drawScrollHeatmap(
  canvas: HTMLCanvasElement,
  scrollDepth: HeatmapReport['scrollDepth'],
  width: number,
  height: number
) {
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  ctx.clearRect(0, 0, width, height);

  const grad = ctx.createLinearGradient(0, 0, 0, height);
  const stopColor = (pct: number) => {
    if (pct >= 75) return 'rgba(239, 68, 68, 0.42)';
    if (pct >= 50) return 'rgba(249, 115, 22, 0.38)';
    if (pct >= 30) return 'rgba(250, 204, 21, 0.34)';
    if (pct >= 15) return 'rgba(34, 197, 94, 0.30)';
    return 'rgba(14, 165, 233, 0.26)';
  };

  grad.addColorStop(0, 'rgba(239, 68, 68, 0.44)');
  grad.addColorStop(0.25, stopColor(scrollDepth.reach25));
  grad.addColorStop(0.5, stopColor(scrollDepth.reach50));
  grad.addColorStop(0.75, stopColor(scrollDepth.reach75));
  grad.addColorStop(0.95, stopColor(scrollDepth.reach90));
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, width, height);

  const bands = [
    { yPct: 0.25, label: `25% de la carta · ${scrollDepth.reach25}% llega hasta aquí` },
    { yPct: 0.5, label: `50% de la carta · ${scrollDepth.reach50}% llega hasta aquí` },
    { yPct: 0.75, label: `75% de la carta · ${scrollDepth.reach75}% llega hasta aquí` },
    { yPct: 0.9, label: `90% de la carta · ${scrollDepth.reach90}% llega hasta aquí` },
  ];

  ctx.font = '600 12px system-ui, -apple-system, sans-serif';
  for (const b of bands) {
    const y = Math.round(height * b.yPct);
    ctx.strokeStyle = 'rgba(255,255,255,0.9)';
    ctx.lineWidth = 1.5;
    ctx.setLineDash([6, 4]);
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(width, y);
    ctx.stroke();
    ctx.setLineDash([]);

    const textW = ctx.measureText(b.label).width;
    const pillW = textW + 18;
    const pillH = 24;
    const pillX = Math.max(10, width - pillW - 10);
    const pillY = Math.max(6, y - pillH - 6);
    ctx.fillStyle = 'rgba(15, 23, 42, 0.86)';
    ctx.beginPath();
    ctx.roundRect(pillX, pillY, pillW, pillH, 8);
    ctx.fill();

    ctx.fillStyle = '#ffffff';
    ctx.fillText(b.label, pillX + 9, pillY + 16);
  }
}

export const WebviewHeatmapPanel: React.FC<WebviewHeatmapPanelProps> = ({ days, branchId }) => {
  const { customization } = useSettings();
  const [device, setDevice] = useState<'mobile' | 'desktop'>('mobile');
  const [mode, setMode] = useState<HeatmapViewMode>('clicks');
  const [radius, setRadius] = useState<number>(30);
  const [intensity, setIntensity] = useState<number>(0.36);
  const [report, setReport] = useState<HeatmapReport | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [iframeHeight, setIframeHeight] = useState<number>(1400);

  const iframeRef = useRef<HTMLIFrameElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  const frameWidth = device === 'mobile' ? 390 : 880;

  const previewUrl = useMemo(() => {
    const qs = new URLSearchParams({ heatmapPreview: '1' });
    if (branchId && branchId !== 'all' && branchId !== 'consolidated') {
      qs.set('branch', branchId);
    }
    return `/carta?${qs.toString()}`;
  }, [branchId]);

  const loadHeatmap = async () => {
    setLoading(true);
    const data = await fetchWebviewHeatmap(days, branchId, device);
    setReport(data);
    setLoading(false);
  };

  useEffect(() => {
    void loadHeatmap();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [days, branchId, device]);

  // Medir altura real del documento /carta dentro del iframe same-origin para alinear el mapa
  const syncIframeHeight = () => {
    try {
      const doc = iframeRef.current?.contentDocument;
      if (!doc) return;
      const h = Math.max(
        doc.documentElement?.scrollHeight || 0,
        doc.body?.scrollHeight || 0,
        900
      );
      setIframeHeight(Math.min(6000, h));
    } catch {
      // fallback si el navegador restringe el acceso
      setIframeHeight(1800);
    }
  };

  useEffect(() => {
    const timer = window.setInterval(syncIframeHeight, 1200);
    return () => window.clearInterval(timer);
  }, [previewUrl, device]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !report) return;
    if (mode === 'clicks') {
      drawClickHeatmap(canvas, report.points, frameWidth, iframeHeight, radius, intensity);
    } else {
      drawScrollHeatmap(canvas, report.scrollDepth, frameWidth, iframeHeight);
    }
  }, [report, mode, frameWidth, iframeHeight, radius, intensity]);

  return (
    <div className="space-y-4">
      {/* Toolbar */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 p-4 rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900">
        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex items-center p-1 rounded-xl bg-zinc-100 dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700">
            <button
              type="button"
              onClick={() => setMode('clicks')}
              style={mode === 'clicks' ? { backgroundColor: customization.primaryColor } : undefined}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-all whitespace-nowrap ${
                mode === 'clicks'
                  ? 'text-white shadow-sm'
                  : 'text-zinc-600 dark:text-zinc-300 hover:text-zinc-900 dark:hover:text-white'
              }`}
            >
              <MousePointerClick className="w-3.5 h-3.5" />
              Mapa de Clics / Toques
            </button>
            <button
              type="button"
              onClick={() => setMode('scroll')}
              style={mode === 'scroll' ? { backgroundColor: customization.primaryColor } : undefined}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-all whitespace-nowrap ${
                mode === 'scroll'
                  ? 'text-white shadow-sm'
                  : 'text-zinc-600 dark:text-zinc-300 hover:text-zinc-900 dark:hover:text-white'
              }`}
            >
              <ArrowDownToLine className="w-3.5 h-3.5" />
              Mapa de Scroll
            </button>
          </div>

          <div className="inline-flex items-center p-1 rounded-xl bg-zinc-100 dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700">
            <button
              type="button"
              onClick={() => setDevice('mobile')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-all whitespace-nowrap ${
                device === 'mobile'
                  ? 'bg-white dark:bg-zinc-900 text-zinc-900 dark:text-white shadow-sm'
                  : 'text-zinc-600 dark:text-zinc-300'
              }`}
            >
              <Smartphone className="w-3.5 h-3.5" />
              Móvil
            </button>
            <button
              type="button"
              onClick={() => setDevice('desktop')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-all whitespace-nowrap ${
                device === 'desktop'
                  ? 'bg-white dark:bg-zinc-900 text-zinc-900 dark:text-white shadow-sm'
                  : 'text-zinc-600 dark:text-zinc-300'
              }`}
            >
              <Monitor className="w-3.5 h-3.5" />
              Escritorio
            </button>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          {mode === 'clicks' && (
            <>
              <label className="flex items-center gap-2 text-xs text-zinc-600 dark:text-zinc-400">
                <span>Radio</span>
                <input
                  type="range"
                  min={16}
                  max={56}
                  value={radius}
                  onChange={(e) => setRadius(Number(e.target.value))}
                  className="w-20 accent-red-600"
                />
              </label>
              <label className="flex items-center gap-2 text-xs text-zinc-600 dark:text-zinc-400">
                <span>Intensidad</span>
                <input
                  type="range"
                  min={15}
                  max={65}
                  value={Math.round(intensity * 100)}
                  onChange={(e) => setIntensity(Number(e.target.value) / 100)}
                  className="w-20 accent-red-600"
                />
              </label>
            </>
          )}
          <button
            type="button"
            onClick={() => void loadHeatmap()}
            disabled={loading}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-800 text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-700 transition-colors"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            Actualizar
          </button>
        </div>
      </div>

      {/* Main Grid: Live Carta + Heatmap Overlay on Left, Insights on Right */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-4 items-start">
        <div className="xl:col-span-8 p-4 rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-950 flex flex-col items-center">
          <div className="w-full flex items-center justify-between mb-3 px-1">
            <div className="flex items-center gap-2 text-xs font-semibold text-zinc-700 dark:text-zinc-300">
              <Flame className="w-4 h-4 text-orange-500" />
              <span>
                Vista previa en vivo de <code>/carta</code> ({device === 'mobile' ? '390px móvil' : '880px escritorio'})
              </span>
            </div>
            <div className="flex items-center gap-1.5 text-[11px] text-zinc-500 dark:text-zinc-400">
              <span>Frío</span>
              <span
                className="inline-block w-20 h-2.5 rounded-full"
                style={{
                  background:
                    'linear-gradient(90deg, #0ea5e9 0%, #22c55e 35%, #facc15 65%, #f97316 85%, #ef4444 100%)',
                }}
              />
              <span>Caliente</span>
            </div>
          </div>

          {/* Scrollable Device Frame */}
          <div
            className={`relative rounded-[28px] border-4 border-zinc-800 dark:border-zinc-700 bg-white shadow-xl overflow-y-auto overflow-x-hidden ${
              device === 'mobile' ? 'max-h-[720px]' : 'max-h-[680px] w-full'
            }`}
            style={{ width: device === 'mobile' ? `${frameWidth + 8}px` : '100%', maxWidth: `${frameWidth + 8}px` }}
          >
            <div
              className="relative mx-auto"
              style={{ width: `${frameWidth}px`, height: `${iframeHeight}px` }}
            >
              <iframe
                ref={iframeRef}
                title="Vista previa Mapa de Calor Carta"
                src={previewUrl}
                onLoad={() => {
                  syncIframeHeight();
                  window.setTimeout(syncIframeHeight, 900);
                }}
                scrolling="no"
                className="block w-full h-full border-0 pointer-events-none select-none"
                style={{ width: `${frameWidth}px`, height: `${iframeHeight}px` }}
              />
              <canvas
                ref={canvasRef}
                className="absolute inset-0 pointer-events-none"
                style={{ width: `${frameWidth}px`, height: `${iframeHeight}px` }}
              />
            </div>
          </div>

          {report && report.totalClicks === 0 && mode === 'clicks' && (
            <div className="mt-3 flex items-center gap-2 text-xs text-amber-700 dark:text-amber-400 bg-amber-500/10 px-3 py-2 rounded-xl">
              <Info className="w-4 h-4 shrink-0" />
              <span>
                Aún no hay clics registrados en {device === 'mobile' ? 'móvil' : 'escritorio'} para este período. Abre{' '}
                <code>/carta</code> y navega por la carta para generar los primeros puntos de calor.
              </span>
            </div>
          )}
        </div>

        {/* Side Insights */}
        <div className="xl:col-span-4 space-y-4">
          {/* Quick stats */}
          <div className="grid grid-cols-2 gap-3">
            <div className="p-4 rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900">
              <span className="text-[11px] font-semibold text-zinc-500 dark:text-zinc-400">
                Toques / Clics
              </span>
              <p className="text-2xl font-black text-zinc-900 dark:text-zinc-100 mt-1">
                {report ? report.totalClicks.toLocaleString() : '—'}
              </p>
              <span className="text-[11px] text-zinc-500">
                {device === 'mobile' ? 'En celulares' : 'En escritorio'}
              </span>
            </div>
            <div className="p-4 rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900">
              <span className="text-[11px] font-semibold text-zinc-500 dark:text-zinc-400">
                Scroll promedio
              </span>
              <p className="text-2xl font-black text-zinc-900 dark:text-zinc-100 mt-1">
                {report ? `${report.scrollDepth.avgMaxScroll}%` : '—'}
              </p>
              <span className="text-[11px] text-zinc-500">
                {report ? `${report.scrollDepth.totalSessions} sesiones` : 'Cargando...'}
              </span>
            </div>
          </div>

          {/* Scroll Depth Breakdown */}
          <div className="p-4 rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 space-y-3">
            <h4 className="text-sm font-bold text-zinc-900 dark:text-zinc-100 flex items-center gap-2">
              <ArrowDownToLine className="w-4 h-4" style={{ color: customization.primaryColor }} />
              Profundidad de Scroll
            </h4>
            {[
              { label: 'Llegaron al 25% de la carta', pct: report?.scrollDepth.reach25 || 0, color: '#ef4444' },
              { label: 'Llegaron al 50% (mitad)', pct: report?.scrollDepth.reach50 || 0, color: '#f97316' },
              { label: 'Llegaron al 75%', pct: report?.scrollDepth.reach75 || 0, color: '#eab308' },
              { label: 'Llegaron al final (90%+)', pct: report?.scrollDepth.reach90 || 0, color: '#10b981' },
            ].map((row) => (
              <div key={row.label} className="space-y-1">
                <div className="flex items-center justify-between text-xs">
                  <span className="text-zinc-600 dark:text-zinc-300">{row.label}</span>
                  <span className="font-bold text-zinc-900 dark:text-zinc-100">{row.pct}%</span>
                </div>
                <div className="h-2 rounded-full bg-zinc-100 dark:bg-zinc-800 overflow-hidden">
                  <div
                    className="h-full rounded-full transition-all duration-500"
                    style={{ width: `${Math.max(row.pct > 0 ? 4 : 0, row.pct)}%`, backgroundColor: row.color }}
                  />
                </div>
              </div>
            ))}
          </div>

          {/* Top Clicked Zones */}
          <div className="p-4 rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 space-y-3">
            <h4 className="text-sm font-bold text-zinc-900 dark:text-zinc-100 flex items-center gap-2">
              <Layers className="w-4 h-4" style={{ color: customization.primaryColor }} />
              Zonas y Botones más Tocados
            </h4>
            {report && report.topElements.length > 0 ? (
              <div className="space-y-2">
                {report.topElements.slice(0, 8).map((el, idx) => (
                  <div
                    key={`${el.label}-${idx}`}
                    className="flex items-center justify-between gap-2 text-xs py-1.5 border-b border-zinc-100 dark:border-zinc-800 last:border-b-0"
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <span className="w-5 h-5 rounded-md bg-zinc-100 dark:bg-zinc-800 text-zinc-600 dark:text-zinc-300 font-bold flex items-center justify-center shrink-0 text-[10px]">
                        {idx + 1}
                      </span>
                      <span className="font-medium text-zinc-800 dark:text-zinc-200 truncate" title={el.label}>
                        {el.label}
                      </span>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0 text-[11px]">
                      <span className="font-bold text-zinc-900 dark:text-zinc-100">{el.count}</span>
                      <span className="text-zinc-400">({el.pct}%)</span>
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <p className="text-xs text-zinc-500 dark:text-zinc-400 py-3">
                Sin zonas tocadas registradas aún.
              </p>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
