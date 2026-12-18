import React, { useMemo } from 'react';
import { MapPin, ExternalLink, Navigation, CheckCircle2, AlertTriangle } from 'lucide-react';
import { WhatsAppMessageLocation } from '../../types/whatsapp';
import { DeliveryTariffConfig } from '../../types/settings';
import { calculateDynamicDeliveryFee } from '../../utils/culqiCheckout';

interface WhatsAppLocationCardProps {
  location: WhatsAppMessageLocation;
  isOutgoing?: boolean;
  branchLat?: number;
  branchLng?: number;
  branchName?: string;
  deliveryRadiusKm?: number;
  baseDeliveryFee?: number;
  deliveryTariff?: DeliveryTariffConfig;
  onUseForDelivery?: (loc: WhatsAppMessageLocation, distanceKm?: number) => void;
}

function haversineKm(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const R = 6371;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) * Math.sin(dLng / 2);
  return R * (2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a)));
}

export const WhatsAppLocationCard: React.FC<WhatsAppLocationCardProps> = ({
  location,
  isOutgoing = false,
  branchLat,
  branchLng,
  branchName,
  deliveryRadiusKm,
  baseDeliveryFee,
  deliveryTariff,
  onUseForDelivery,
}) => {
  const lat = Number(location.lat);
  const lng = Number(location.lng);
  const hasCoords = Number.isFinite(lat) && Number.isFinite(lng);

  const coverageInfo = useMemo(() => {
    if (!hasCoords || !Number.isFinite(branchLat) || !Number.isFinite(branchLng)) {
      return null;
    }
    const km = haversineKm(Number(branchLat), Number(branchLng), lat, lng);
    const maxKm = Number(deliveryRadiusKm) > 0 ? Number(deliveryRadiusKm) : 8;
    const withinCoverage = km <= maxKm;
    const baseFee = Number(baseDeliveryFee) > 0 ? Number(baseDeliveryFee) : 5;
    const computed = deliveryTariff
      ? calculateDynamicDeliveryFee({
          orderMode: 'delivery',
          distanceKm: km,
          branchMaxRadiusKm: maxKm,
          cartSubtotal: 0,
          tariff: deliveryTariff,
        })
      : null;
    const estimatedFee = computed ? computed.feeSoles : baseFee;
    return {
      km: Math.round(km * 10) / 10,
      maxKm,
      withinCoverage,
      estimatedFee,
    };
  }, [hasCoords, branchLat, branchLng, lat, lng, deliveryRadiusKm, baseDeliveryFee, deliveryTariff]);

  if (!hasCoords) return null;

  const delta = 0.0045;
  const bbox = `${(lng - delta).toFixed(5)},${(lat - delta).toFixed(5)},${(lng + delta).toFixed(5)},${(lat + delta).toFixed(5)}`;
  const osmEmbedUrl = `https://www.openstreetmap.org/export/embed.html?bbox=${encodeURIComponent(bbox)}&layer=mapnik&marker=${lat.toFixed(6)}%2C${lng.toFixed(6)}`;
  const googleMapsUrl = `https://www.google.com/maps/search/?api=1&query=${lat.toFixed(6)},${lng.toFixed(6)}`;

  return (
    <div
      className={`w-[260px] sm:w-[290px] max-w-full rounded-xl overflow-hidden border mb-1.5 ${
        isOutgoing
          ? 'border-white/20 bg-black/15 text-white'
          : 'border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-900/90 text-zinc-900 dark:text-zinc-100'
      }`}
    >
      {/* Mini Mapa Interactivo con fondo cartográfico de respaldo si OSM tarda o está bloqueado */}
      <div className="relative h-32 w-full bg-gradient-to-br from-emerald-100 via-sky-50 to-amber-50 dark:from-slate-800 dark:via-slate-900 dark:to-zinc-900 overflow-hidden">
        <div
          className="absolute inset-0 opacity-35 dark:opacity-20 pointer-events-none"
          style={{
            backgroundImage:
              'linear-gradient(to right, rgba(100,116,139,0.28) 1px, transparent 1px), linear-gradient(to bottom, rgba(100,116,139,0.28) 1px, transparent 1px)',
            backgroundSize: '20px 20px',
          }}
        />
        <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
          <div className="flex flex-col items-center gap-1 text-rose-600 dark:text-rose-400 drop-shadow-sm">
            <MapPin className="w-6 h-6 fill-rose-500/20" />
            <span className="px-2 py-0.5 rounded-full bg-white/85 dark:bg-zinc-900/85 text-[10px] font-mono text-zinc-700 dark:text-zinc-200 border border-zinc-200/80 dark:border-zinc-700">
              {lat.toFixed(4)}, {lng.toFixed(4)}
            </span>
          </div>
        </div>
        <iframe
          title={`Mapa ${location.name || 'Ubicación'}`}
          src={osmEmbedUrl}
          className="relative z-10 w-full h-full border-0 pointer-events-none bg-transparent"
          loading="lazy"
          referrerPolicy="no-referrer"
        />
        <a
          href={googleMapsUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="absolute z-20 bottom-2 right-2 inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-zinc-950/80 text-white text-[10px] font-semibold backdrop-blur-sm hover:bg-zinc-900 transition-colors"
        >
          <ExternalLink className="w-3 h-3" />
          Google Maps
        </a>
      </div>

      {/* Detalle y Cobertura */}
      <div className="p-2.5 space-y-2">
        <div className="flex items-start gap-2">
          <div
            className={`mt-0.5 p-1.5 rounded-lg shrink-0 ${
              isOutgoing
                ? 'bg-white/15 text-white'
                : 'bg-rose-500/15 text-rose-600 dark:text-rose-400'
            }`}
          >
            <MapPin className="w-3.5 h-3.5" />
          </div>
          <div className="min-w-0 flex-1">
            <div className="text-xs font-bold leading-snug truncate">
              {location.name || 'Ubicación compartida'}
            </div>
            {location.address && (
              <div className={`text-[11px] leading-snug line-clamp-2 ${isOutgoing ? 'text-white/80' : 'text-zinc-500 dark:text-zinc-400'}`}>
                {location.address}
              </div>
            )}
            <div className={`text-[10px] font-mono mt-0.5 ${isOutgoing ? 'text-white/70' : 'text-zinc-400'}`}>
              {lat.toFixed(5)}, {lng.toFixed(5)}
            </div>
          </div>
        </div>

        {/* Cálculo automático de distancia y tarifa (solo para ubicaciones entrantes) */}
        {!isOutgoing && coverageInfo && (
          <div
            className={`px-2 py-1.5 rounded-lg text-[11px] flex items-center justify-between gap-2 ${
              coverageInfo.withinCoverage
                ? 'bg-emerald-500/12 text-emerald-700 dark:text-emerald-300 border border-emerald-500/25'
                : 'bg-amber-500/15 text-amber-700 dark:text-amber-300 border border-amber-500/25'
            }`}
          >
            <span className="inline-flex items-center gap-1 font-semibold truncate">
              {coverageInfo.withinCoverage ? (
                <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
              ) : (
                <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
              )}
              {coverageInfo.km} km{branchName ? ` de ${branchName.slice(0, 14)}` : ''}
            </span>
            <span className="font-bold whitespace-nowrap shrink-0">
              {coverageInfo.withinCoverage ? `~S/ ${coverageInfo.estimatedFee.toFixed(2)}` : 'Fuera radio'}
            </span>
          </div>
        )}

        {/* Acciones de 1 clic */}
        <div className="flex items-center gap-1.5">
          <a
            href={googleMapsUrl}
            target="_blank"
            rel="noopener noreferrer"
            className={`flex-1 inline-flex items-center justify-center gap-1 py-1.5 px-2 rounded-lg text-[11px] font-semibold transition-colors whitespace-nowrap ${
              isOutgoing
                ? 'bg-white/15 hover:bg-white/25 text-white'
                : 'bg-zinc-200/80 dark:bg-zinc-800 hover:bg-zinc-300/80 dark:hover:bg-zinc-700 text-zinc-800 dark:text-zinc-100'
            }`}
          >
            <Navigation className="w-3 h-3" />
            Ver ruta
          </a>
          {!isOutgoing && onUseForDelivery && (
            <button
              type="button"
              onClick={() => onUseForDelivery(location, coverageInfo?.km)}
              className="flex-1 inline-flex items-center justify-center gap-1 py-1.5 px-2 rounded-lg text-[11px] font-semibold bg-emerald-600 hover:bg-emerald-700 text-white transition-colors whitespace-nowrap"
            >
              <MapPin className="w-3 h-3" />
              Usar Delivery
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
