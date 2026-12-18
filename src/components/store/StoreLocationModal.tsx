import React, { useState, useEffect, useMemo, useRef } from 'react';
import { Tenant, DeliveryTariffConfig } from '../../types/settings';
import { LeafletStoreMap } from './LeafletStoreMap';
import { calculateDynamicDeliveryFee } from '../../utils/culqiCheckout';
import { findBestBranchForPoint } from '../../utils/geofence';
import {
  AddressSuggestion,
  createSearchSessionToken,
  resolveAddressSuggestion,
  reverseGeocodeCoords,
  searchAddressSuggestions,
} from '../../utils/addressSearchService';
import {
  X,
  Store,
  Search,
  Crosshair,
  Navigation,
  Clock,
  CheckCircle2,
  MapPin,
  Compass,
  AlertCircle,
  Crown,
  Loader2,
} from 'lucide-react';

interface StoreLocationModalProps {
  isOpen: boolean;
  onClose: () => void;
  tenants: Tenant[];
  activeTenantId: string;
  onSelectTenant: (
    tenantId: string,
    deliveryType: 'delivery' | 'pickup',
    address?: string,
    coords?: [number, number],
    distanceKm?: number
  ) => void;
  currentDeliveryType?: 'delivery' | 'pickup';
  accentColor?: string;
  isLightTheme?: boolean;
  storeFavicon?: string;
  cartSubtotal?: number;
  companyTariff?: DeliveryTariffConfig;
  initialCustomerCoords?: [number, number] | null;
}

const DEFAULT_CUSTOMER_COORDS: [number, number] = [-77.045, -11.948];

export const StoreLocationModal: React.FC<StoreLocationModalProps> = ({
  isOpen,
  onClose,
  tenants,
  activeTenantId,
  onSelectTenant,
  currentDeliveryType = 'delivery',
  accentColor = '#e11d48',
  storeFavicon,
  cartSubtotal = 0,
  companyTariff,
  initialCustomerCoords = null,
}) => {
  const [deliveryType, setDeliveryType] = useState<'delivery' | 'pickup'>(currentDeliveryType);
  const [selectedTenantId, setSelectedTenantId] = useState<string>(activeTenantId);
  const [searchQuery, setSearchQuery] = useState('');
  const [addressQuery, setAddressQuery] = useState('');
  const [addressSuggestions, setAddressSuggestions] = useState<AddressSuggestion[]>([]);
  const [isSearchingAddress, setIsSearchingAddress] = useState(false);
  const searchAbortRef = useRef<AbortController | null>(null);
  const sessionTokenRef = useRef<string>(createSearchSessionToken());
  const skipNextSearchRef = useRef(false);
  const [hasLocationInput, setHasLocationInput] = useState<boolean>(Boolean(initialCustomerCoords));
  const [showMobilePickupMap, setShowMobilePickupMap] = useState(false);
  const [outOfCoverageNotice, setOutOfCoverageNotice] = useState<string | null>(null);
  const [customerCoords, setCustomerCoords] = useState<[number, number]>(
    initialCustomerCoords || DEFAULT_CUSTOMER_COORDS
  );
  const [customerAddress, setCustomerAddress] = useState<string>('');
  const [isLocating, setIsLocating] = useState(false);
  const [routeInfo, setRouteInfo] = useState<{ durationMin: number; distanceKm: number }>({
    durationMin: 11,
    distanceKm: 3.8,
  });
  const [routeGeometry, setRouteGeometry] = useState<[number, number][] | null>(null);

  useEffect(() => {
    if (isOpen) {
      setOutOfCoverageNotice(null);
      setShowMobilePickupMap(false);
      setAddressSuggestions([]);
      setHasLocationInput(Boolean(initialCustomerCoords));
      if (initialCustomerCoords) {
        setCustomerCoords(initialCustomerCoords);
      }
    }
  }, [isOpen, initialCustomerCoords]);

  // Autocompletado en vivo estilo Google Maps (desde 2 caracteres)
  useEffect(() => {
    if (!isOpen || deliveryType !== 'delivery') return;
    if (skipNextSearchRef.current) {
      skipNextSearchRef.current = false;
      return;
    }
    const q = addressQuery.trim();
    if (q.length < 2) {
      searchAbortRef.current?.abort();
      setAddressSuggestions([]);
      setIsSearchingAddress(false);
      return;
    }
    const timer = window.setTimeout(async () => {
      searchAbortRef.current?.abort();
      const ctrl = new AbortController();
      searchAbortRef.current = ctrl;
      setIsSearchingAddress(true);
      try {
        const res = await searchAddressSuggestions(q, {
          nearLat: customerCoords[1],
          nearLng: customerCoords[0],
          limit: 6,
          signal: ctrl.signal,
          sessionToken: sessionTokenRef.current,
        });
        if (!ctrl.signal.aborted) {
          setAddressSuggestions(res);
        }
      } finally {
        if (!ctrl.signal.aborted) {
          setIsSearchingAddress(false);
        }
      }
    }, 240);
    return () => window.clearTimeout(timer);
  }, [isOpen, deliveryType, addressQuery, customerCoords]);

  useEffect(() => {
    if (activeTenantId) {
      setSelectedTenantId(activeTenantId);
    }
  }, [activeTenantId]);

  useEffect(() => {
    setDeliveryType(currentDeliveryType);
  }, [currentDeliveryType]);

  const modeEligibleTenants = useMemo(() => {
    if (deliveryType === 'pickup') {
      return tenants.filter(t => t.operations?.shippingScope !== 'national');
    }
    return tenants;
  }, [tenants, deliveryType]);

  useEffect(() => {
    if (deliveryType !== 'pickup') return;
    if (modeEligibleTenants.length === 0) return;
    if (!modeEligibleTenants.some(t => t.id === selectedTenantId)) {
      setSelectedTenantId(modeEligibleTenants[0].id);
    }
  }, [deliveryType, modeEligibleTenants, selectedTenantId]);

  const coverageMatch = useMemo(
    () => findBestBranchForPoint(customerCoords, tenants),
    [customerCoords, tenants]
  );

  // Ordenar tiendas elegibles por distancia a la ubicación ofrecida
  const sortedTenants = useMemo(() => {
    const base = [...modeEligibleTenants];
    base.sort((a, b) => {
      const da = coverageMatch.evaluations.get(a.id)?.distanceKm ?? Number.MAX_SAFE_INTEGER;
      const db = coverageMatch.evaluations.get(b.id)?.distanceKm ?? Number.MAX_SAFE_INTEGER;
      return da - db;
    });
    return base;
  }, [modeEligibleTenants, coverageMatch]);

  const nearestPickupTenant = useMemo(() => {
    const pickupEligible = tenants.filter(t => t.operations?.shippingScope !== 'national');
    if (pickupEligible.length === 0) return tenants[0] || null;
    const sorted = [...pickupEligible].sort((a, b) => {
      const da = coverageMatch.evaluations.get(a.id)?.distanceKm ?? Number.MAX_SAFE_INTEGER;
      const db = coverageMatch.evaluations.get(b.id)?.distanceKm ?? Number.MAX_SAFE_INTEGER;
      return da - db;
    });
    return sorted[0] || null;
  }, [tenants, coverageMatch]);

  const activeTenant = useMemo(() => {
    return (
      modeEligibleTenants.find(t => t.id === selectedTenantId) ||
      modeEligibleTenants[0] ||
      tenants[0]
    );
  }, [modeEligibleTenants, tenants, selectedTenantId]);

  const filteredTenants = useMemo(() => {
    if (!searchQuery.trim()) return sortedTenants;
    const q = searchQuery.toLowerCase();
    return sortedTenants.filter(
      t =>
        t.name.toLowerCase().includes(q) ||
        (t.operations?.address && t.operations.address.toLowerCase().includes(q))
    );
  }, [sortedTenants, searchQuery]);

  // Calcular ruta referencial
  const calculateRoute = async (
    storeLng: number,
    storeLat: number,
    userLng: number,
    userLat: number,
    isCancelled: () => boolean = () => false
  ) => {
    const R = 6371;
    const dLat = ((userLat - storeLat) * Math.PI) / 180;
    const dLon = ((userLng - storeLng) * Math.PI) / 180;
    const a =
      Math.sin(dLat / 2) * Math.sin(dLat / 2) +
      Math.cos((storeLat * Math.PI) / 180) *
        Math.cos((userLat * Math.PI) / 180) *
        Math.sin(dLon / 2) *
        Math.sin(dLon / 2);
    const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
    const straightKm = R * c;
    const drivingKm = Math.max(0.5, parseFloat((straightKm * 1.35).toFixed(1)));
    const drivingMin = Math.round(drivingKm * 2.8 + 3);

    setRouteInfo({ durationMin: drivingMin, distanceKm: drivingKm });
    setRouteGeometry(null);

    try {
      const ctrl = new AbortController();
      const timer = window.setTimeout(() => ctrl.abort(), 5000);
      const res = await fetch(
        `https://router.project-osrm.org/route/v1/driving/${storeLng},${storeLat};${userLng},${userLat}?overview=full&geometries=geojson`,
        { signal: ctrl.signal }
      );
      window.clearTimeout(timer);
      if (!res.ok || isCancelled()) return;
      const data = await res.json();
      const r = data?.routes?.[0];
      if (r && !isCancelled()) {
        setRouteInfo({
          durationMin: Math.max(5, Math.round(r.duration / 60)),
          distanceKm: parseFloat((r.distance / 1000).toFixed(1)),
        });
        setRouteGeometry(r.geometry?.coordinates || null);
      }
    } catch {
      // mantener estimación Haversine
    }
  };

  useEffect(() => {
    if (!isOpen || !activeTenant || !hasLocationInput) return;
    const storeLat = activeTenant.operations?.latitude || -11.93605;
    const storeLng = activeTenant.operations?.longitude || -77.05432;
    let cancelled = false;
    void calculateRoute(storeLng, storeLat, customerCoords[0], customerCoords[1], () => cancelled);
    return () => {
      cancelled = true;
    };
  }, [isOpen, selectedTenantId, customerCoords, activeTenant, hasLocationInput]);

  const selectedCoverage = coverageMatch.evaluations.get(selectedTenantId);
  const isPickupUnavailable = deliveryType === 'pickup' && modeEligibleTenants.length === 0;
  const isDeliveryBlocked =
    isPickupUnavailable || (deliveryType === 'delivery' && !(selectedCoverage?.covered ?? false));

  const unifiedDistanceKm = selectedCoverage?.distanceKm ?? null;

  const selectedDeliveryCalc = useMemo(
    () =>
      calculateDynamicDeliveryFee({
        orderMode: deliveryType,
        distanceKm: unifiedDistanceKm,
        branchMaxRadiusKm: activeTenant?.operations?.deliveryRadiusKm || 6,
        cartSubtotal,
        tariff: activeTenant?.operations?.deliveryTariff || companyTariff,
        hasDelivery: activeTenant?.operations?.hasDelivery,
        shippingScope: activeTenant?.operations?.shippingScope,
      }),
    [
      activeTenant?.operations?.deliveryRadiusKm,
      activeTenant?.operations?.deliveryTariff,
      activeTenant?.operations?.hasDelivery,
      activeTenant?.operations?.shippingScope,
      cartSubtotal,
      companyTariff,
      deliveryType,
      unifiedDistanceKm,
    ]
  );

  // Redirección automática a Recojo en tienda si la ubicación ofrecida no tiene cobertura
  useEffect(() => {
    if (!isOpen || !hasLocationInput || deliveryType !== 'delivery') return;
    if (coverageMatch.anyCovered) {
      if (coverageMatch.matchedTenant && coverageMatch.matchedTenant.id !== selectedTenantId) {
        setSelectedTenantId(coverageMatch.matchedTenant.id);
      }
      return;
    }

    setDeliveryType('pickup');
    if (nearestPickupTenant) {
      setSelectedTenantId(nearestPickupTenant.id);
      const dist = coverageMatch.evaluations.get(nearestPickupTenant.id)?.distanceKm;
      setOutOfCoverageNotice(
        `Tu ubicación está fuera de nuestra zona de delivery. Marcamos la tienda más cercana: ${nearestPickupTenant.name.replace(
          'Gastro - ',
          ''
        )}${typeof dist === 'number' ? ` (${dist.toFixed(1)} km)` : ''}.`
      );
    } else {
      setOutOfCoverageNotice('Tu ubicación está fuera de nuestra zona de delivery. Elige una tienda para recojo.');
    }
  }, [isOpen, hasLocationInput, deliveryType, coverageMatch, nearestPickupTenant, selectedTenantId]);

  const applyCustomerCoords = (coords: [number, number], addressLabel: string) => {
    setCustomerCoords(coords);
    setCustomerAddress(addressLabel);
    setHasLocationInput(true);
    setOutOfCoverageNotice(null);
    const match = findBestBranchForPoint(coords, tenants);
    if (match.matchedTenant) {
      setSelectedTenantId(match.matchedTenant.id);
    }
  };

  const handleCustomerMove = (coords: [number, number]) => {
    applyCustomerCoords(coords, 'Buscando dirección...');
    void reverseGeocodeCoords(coords[1], coords[0]).then(res => {
      if (res?.address) {
        setCustomerAddress(res.address);
        skipNextSearchRef.current = true;
        setAddressQuery(res.address);
      } else {
        setCustomerAddress('Ubicación marcada en el mapa');
      }
    });
  };

  const handleSelectAddressSuggestion = async (item: AddressSuggestion) => {
    setIsSearchingAddress(true);
    try {
      const resolved = await resolveAddressSuggestion(item);
      sessionTokenRef.current = createSearchSessionToken();
      if (resolved) {
        const newCoords: [number, number] = [resolved.lng, resolved.lat];
        applyCustomerCoords(newCoords, resolved.fullAddress);
        skipNextSearchRef.current = true;
        setAddressQuery(resolved.fullAddress);
        setAddressSuggestions([]);
      }
    } finally {
      setIsSearchingAddress(false);
    }
  };

  const handleGetMyLocation = () => {
    if (!navigator.geolocation) {
      setOutOfCoverageNotice('Tu navegador no soporta geolocalización. Busca tu dirección arriba.');
      return;
    }

    setIsLocating(true);
    setOutOfCoverageNotice(null);
    navigator.geolocation.getCurrentPosition(
      pos => {
        setIsLocating(false);
        const newCoords: [number, number] = [pos.coords.longitude, pos.coords.latitude];
        applyCustomerCoords(newCoords, 'Ubicando tu dirección...');
        void reverseGeocodeCoords(pos.coords.latitude, pos.coords.longitude).then(res => {
          if (res?.address) {
            setCustomerAddress(res.address);
            skipNextSearchRef.current = true;
            setAddressQuery(res.address);
            setAddressSuggestions([]);
          } else {
            setCustomerAddress('Tu ubicación actual');
          }
        });
      },
      () => {
        setIsLocating(false);
        setOutOfCoverageNotice('No pudimos acceder a tu GPS. Busca tu dirección en el buscador.');
      },
      { timeout: 8000, enableHighAccuracy: true }
    );
  };

  const handleConfirmStore = () => {
    if (isDeliveryBlocked || !activeTenant) return;
    onSelectTenant(
      selectedTenantId,
      deliveryType,
      customerAddress || addressQuery || activeTenant.operations?.address,
      hasLocationInput ? customerCoords : undefined,
      unifiedDistanceKm ?? routeInfo.distanceKm
    );
    onClose();
  };

  if (!isOpen) return null;

  const showDesktopMap = deliveryType === 'pickup' || (deliveryType === 'delivery' && hasLocationInput && !isDeliveryBlocked);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Dirección de entrega"
      className="fixed inset-0 z-[100] flex items-stretch sm:items-center justify-center p-0 sm:p-5 bg-white sm:bg-black/45 sm:backdrop-blur-xs animate-in fade-in duration-200"
    >
      <div
        className={`relative w-full ${
          showDesktopMap ? 'max-w-4xl' : 'max-w-lg'
        } bg-white text-zinc-900 h-[100dvh] sm:h-[min(680px,90vh)] sm:rounded-3xl sm:shadow-2xl sm:border sm:border-zinc-200 overflow-hidden flex flex-col transition-all duration-200`}
      >
        {/* Header limpio */}
        <div className="px-5 pt-[max(1rem,env(safe-area-inset-top,0px))] pb-3 flex items-center justify-between gap-3 shrink-0 bg-white">
          <div className="w-8 shrink-0" />
          <h2 className="text-[15px] sm:text-base font-bold text-zinc-900 tracking-tight text-center truncate">
            Dirección de entrega
          </h2>
          <button
            type="button"
            aria-label="Cerrar modal de tiendas"
            onClick={onClose}
            className="w-8 h-8 rounded-full text-rose-500 hover:bg-zinc-100 flex items-center justify-center shrink-0 transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Switcher Pill: Delivery | Recojo en tienda */}
        <div className="px-5 pb-3 shrink-0 bg-white">
          <div className="max-w-md mx-auto p-1 rounded-full bg-zinc-100 border border-zinc-200/80 grid grid-cols-2 gap-1">
            <button
              type="button"
              onClick={() => {
                setOutOfCoverageNotice(null);
                setDeliveryType('delivery');
                if (hasLocationInput && !coverageMatch.anyCovered) {
                  setHasLocationInput(false);
                  setAddressQuery('');
                }
              }}
              className={`py-2 px-3 rounded-full text-xs font-bold transition-all whitespace-nowrap ${
                deliveryType === 'delivery'
                  ? 'bg-zinc-950 text-white shadow-xs'
                  : 'text-zinc-600 hover:text-zinc-900'
              }`}
            >
              Delivery
            </button>
            <button
              type="button"
              onClick={() => {
                setDeliveryType('pickup');
                if (nearestPickupTenant) {
                  setSelectedTenantId(nearestPickupTenant.id);
                }
              }}
              className={`py-2 px-3 rounded-full text-xs font-bold transition-all whitespace-nowrap ${
                deliveryType === 'pickup'
                  ? 'bg-zinc-950 text-white shadow-xs'
                  : 'text-zinc-600 hover:text-zinc-900'
              }`}
            >
              Recojo en tienda
            </button>
          </div>
        </div>

        {/* Cuerpo Principal */}
        {deliveryType === 'delivery' ? (
          <div className="flex-1 min-h-0 flex flex-col lg:flex-row overflow-hidden bg-white">
            {/* Columna Buscador + Botón Usar mi ubicación */}
            <div
              className={`flex flex-col bg-white ${
                showDesktopMap ? 'w-full lg:w-[44%] lg:border-r lg:border-zinc-100' : 'w-full flex-1'
              }`}
            >
              <div className="px-5 pb-2 space-y-2 shrink-0">
                <div className="relative flex items-center rounded-xl border-2 border-blue-500/80 bg-white focus-within:border-blue-600 transition-colors">
                  <Search className="w-4 h-4 text-zinc-400 absolute left-3 pointer-events-none" />
                  <input
                    type="text"
                    enterKeyHint="search"
                    value={addressQuery}
                    onChange={e => {
                      setOutOfCoverageNotice(null);
                      setAddressQuery(e.target.value);
                    }}
                    placeholder="Buscar por calle o distrito"
                    autoComplete="off"
                    className="w-full h-11 pl-9 pr-9 bg-transparent text-[15px] sm:text-sm font-medium text-zinc-900 placeholder:text-zinc-400 outline-none"
                  />
                  {isSearchingAddress ? (
                    <Loader2 className="w-4 h-4 text-blue-600 animate-spin absolute right-3" />
                  ) : addressQuery ? (
                    <button
                      type="button"
                      onClick={() => {
                        setAddressQuery('');
                        setAddressSuggestions([]);
                      }}
                      aria-label="Limpiar búsqueda"
                      className="p-1 rounded-full text-zinc-400 hover:text-zinc-700 absolute right-2"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  ) : null}
                </div>

                <button
                  type="button"
                  onClick={handleGetMyLocation}
                  disabled={isLocating}
                  className="w-full py-2 flex items-center justify-center gap-2 text-xs font-bold text-zinc-900 hover:bg-zinc-50 rounded-xl transition-colors disabled:opacity-60"
                >
                  {isLocating ? (
                    <Loader2 className="w-4 h-4 animate-spin text-zinc-700" />
                  ) : (
                    <Crosshair className="w-4 h-4 text-zinc-800" />
                  )}
                  <span>{isLocating ? 'Ubicando tu dirección...' : 'Usar mi ubicación'}</span>
                </button>
              </div>

              {addressSuggestions.length > 0 ? (
                <div className="flex-1 overflow-y-auto px-5 pb-5 bg-white">
                  <div className="rounded-2xl border border-zinc-200/90 shadow-xs divide-y divide-zinc-100 overflow-hidden bg-white">
                    {addressSuggestions.map(item => (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => void handleSelectAddressSuggestion(item)}
                        className="w-full min-h-[48px] px-3.5 py-2.5 text-left flex items-center gap-3 hover:bg-zinc-50 transition-colors"
                      >
                        <MapPin className="w-4 h-4 text-zinc-500 shrink-0" />
                        <p className="min-w-0 flex-1 text-[13px] truncate">
                          <span className="font-semibold text-zinc-900">{item.title}</span>
                          {item.subtitle && (
                            <span className="text-zinc-500 font-normal"> {item.subtitle}</span>
                          )}
                        </p>
                        {typeof item.distanceKm === 'number' && Number.isFinite(item.distanceKm) && (
                          <span className="text-[11px] font-medium text-zinc-400 tabular-nums whitespace-nowrap shrink-0">
                            {item.distanceKm < 1
                              ? `${Math.round(item.distanceKm * 1000)} m`
                              : `${item.distanceKm.toFixed(1)} km`}
                          </span>
                        )}
                      </button>
                    ))}
                  </div>
                  {addressSuggestions[0]?.provider === 'google' && (
                    <div className="py-2.5 text-center text-[10px] font-semibold text-zinc-400">
                      Resultados de Google Maps
                    </div>
                  )}
                </div>
              ) : !hasLocationInput ? (
                <div className="flex-1 flex flex-col items-center justify-center px-8 pb-12 text-center bg-white">
                  <div className="w-12 h-12 rounded-2xl bg-zinc-50 border border-zinc-100 flex items-center justify-center text-zinc-400 mb-3">
                    <Search className="w-5 h-5" />
                  </div>
                  <p className="text-sm font-medium text-zinc-500 max-w-[240px] leading-snug">
                    Aquí listaremos los resultados de tu búsqueda.
                  </p>
                  {outOfCoverageNotice && (
                    <p className="text-xs text-amber-700 bg-amber-50 border border-amber-200 rounded-xl px-3 py-2 mt-4">
                      {outOfCoverageNotice}
                    </p>
                  )}
                </div>
              ) : (
                <>
                  {/* Mapa en móvil cuando ya tiene ubicación */}
                  <div className="lg:hidden relative flex-1 min-h-[220px] w-full bg-zinc-100 border-y border-zinc-200">
                    <LeafletStoreMap
                      tenants={modeEligibleTenants}
                      selectedTenantId={selectedTenantId}
                      onSelectTenant={setSelectedTenantId}
                      customerCoords={customerCoords}
                      onCustomerMove={handleCustomerMove}
                      routeGeometry={routeGeometry}
                      accentColor={accentColor}
                      activeMobileTab="map"
                    />
                  </div>

                  {/* Resumen de tienda asignada en desktop */}
                  {activeTenant && !isDeliveryBlocked && (
                    <div className="hidden lg:flex flex-1 flex-col justify-between p-5">
                      <div className="p-4 rounded-2xl border border-emerald-200 bg-emerald-50/60 space-y-1.5">
                        <div className="flex items-center gap-2 text-xs font-black text-emerald-800">
                          <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                          <span>Sede asignada: {activeTenant.name.replace('Gastro - ', '')}</span>
                        </div>
                        <p className="text-[11px] text-emerald-700">
                          {activeTenant.operations?.address || 'Lima, Perú'}
                        </p>
                        <p className="text-[11px] font-bold text-emerald-900">
                          Tiempo estimado: {routeInfo.durationMin} min · Distancia:{' '}
                          {(unifiedDistanceKm ?? routeInfo.distanceKm).toFixed(1)} km
                        </p>
                      </div>
                    </div>
                  )}

                  {/* Botón único de una sola línea cuando está dentro de cobertura */}
                  {!isDeliveryBlocked && (
                    <div className="px-5 py-3.5 pb-[max(1rem,env(safe-area-inset-bottom,0px))] border-t border-zinc-100 bg-white shrink-0">
                      <button
                        type="button"
                        onClick={handleConfirmStore}
                        style={{ backgroundColor: accentColor }}
                        className="w-full h-12 px-4 rounded-full text-white text-[11px] sm:text-sm font-black inline-flex items-center justify-center gap-1.5 shadow-md whitespace-nowrap overflow-hidden hover:opacity-95 active:scale-[0.99] transition-all"
                      >
                        <CheckCircle2 className="w-4 h-4 shrink-0" />
                        <span className="truncate">
                          Dentro de cobertura · {(unifiedDistanceKm ?? routeInfo.distanceKm).toFixed(1)} km · Delivery{' '}
                          {selectedDeliveryCalc.feeSoles === 0
                            ? 'Gratis'
                            : `S/ ${selectedDeliveryCalc.feeSoles.toFixed(2)}`}
                        </span>
                      </button>
                    </div>
                  )}
                </>
              )}
            </div>

            {/* Columna derecha Google Maps en Desktop cuando hay ubicación */}
            {showDesktopMap && (
              <div className="hidden lg:flex flex-1 relative bg-zinc-100">
                <LeafletStoreMap
                  tenants={modeEligibleTenants}
                  selectedTenantId={selectedTenantId}
                  onSelectTenant={setSelectedTenantId}
                  customerCoords={customerCoords}
                  onCustomerMove={handleCustomerMove}
                  routeGeometry={routeGeometry}
                  accentColor={accentColor}
                  activeMobileTab="map"
                />
              </div>
            )}
          </div>
        ) : (
          /* Pestaña Recojo en tienda */
          <div className="flex-1 min-h-0 flex flex-col lg:flex-row overflow-hidden bg-white">
            <div className="w-full lg:w-[46%] flex flex-col min-h-0 lg:border-r lg:border-zinc-100 bg-white">
              <div className="px-5 pb-2 space-y-2 shrink-0">
                {outOfCoverageNotice && (
                  <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 text-xs font-semibold flex items-start gap-2">
                    <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-amber-600" />
                    <span>{outOfCoverageNotice}</span>
                  </div>
                )}

                <div className="flex items-center gap-2">
                  <div className="relative flex-1">
                    <Search className="w-4 h-4 absolute left-3 top-3 text-zinc-400" />
                    <input
                      type="text"
                      placeholder="Buscar tienda por nombre o distrito..."
                      value={searchQuery}
                      onChange={e => setSearchQuery(e.target.value)}
                      className="w-full h-10 pl-9 pr-3 text-xs rounded-xl border border-zinc-200 bg-zinc-50 text-zinc-900 outline-none focus:border-zinc-400"
                    />
                  </div>
                  <button
                    type="button"
                    onClick={handleGetMyLocation}
                    disabled={isLocating}
                    className="h-10 px-3 rounded-xl border border-zinc-200 bg-white hover:bg-zinc-50 text-xs font-bold text-zinc-800 flex items-center gap-1.5 whitespace-nowrap shrink-0"
                  >
                    {isLocating ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Crosshair className="w-3.5 h-3.5 text-rose-500" />
                    )}
                    <span>{isLocating ? 'Ubicando...' : 'Cercana'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowMobilePickupMap(v => !v)}
                    className="lg:hidden h-10 px-3 rounded-xl border border-zinc-200 bg-white text-xs font-bold text-zinc-800 flex items-center gap-1 shrink-0"
                  >
                    <Compass className="w-3.5 h-3.5" />
                    <span>{showMobilePickupMap ? 'Lista' : 'Mapa'}</span>
                  </button>
                </div>
              </div>

              {showMobilePickupMap ? (
                <div className="lg:hidden relative flex-1 min-h-[260px] w-full bg-zinc-100 border-y border-zinc-200">
                  <LeafletStoreMap
                    tenants={modeEligibleTenants}
                    selectedTenantId={selectedTenantId}
                    onSelectTenant={setSelectedTenantId}
                    customerCoords={customerCoords}
                    onCustomerMove={handleCustomerMove}
                    routeGeometry={routeGeometry}
                    accentColor={accentColor}
                    activeMobileTab="map"
                  />
                </div>
              ) : (
                <div className="flex-1 overflow-y-auto px-5 py-2 space-y-2">
                  {filteredTenants.map((tenant, idx) => {
                    const isSelected = tenant.id === selectedTenantId;
                    const name = tenant.name.replace('Gastro - ', '');
                    const address = tenant.operations?.address || 'Lima, Perú';
                    const isMain = tenant.id === 'tenant-belaunde' || tenant.id === 'tenant-1';
                    const cov = coverageMatch.evaluations.get(tenant.id);
                    const isNearest = idx === 0 && (hasLocationInput || Boolean(nearestPickupTenant?.id === tenant.id));

                    return (
                      <button
                        key={tenant.id}
                        type="button"
                        onClick={() => setSelectedTenantId(tenant.id)}
                        className={`w-full p-3.5 rounded-2xl border-2 text-left transition-all flex items-start gap-3 ${
                          isSelected
                            ? 'border-zinc-950 bg-zinc-50 shadow-xs'
                            : 'border-zinc-200 bg-white hover:border-zinc-300'
                        }`}
                      >
                        <div className="w-10 h-10 rounded-xl border border-zinc-200 bg-zinc-100 overflow-hidden flex items-center justify-center shrink-0">
                          {tenant.operations?.imageUrl ? (
                            <img
                              src={tenant.operations.imageUrl}
                              alt={name}
                              className="w-full h-full object-cover"
                            />
                          ) : storeFavicon ? (
                            <img src={storeFavicon} alt={name} className="w-full h-full object-cover p-1" />
                          ) : (
                            <Store className="w-5 h-5 text-zinc-500" />
                          )}
                        </div>

                        <div className="flex-1 min-w-0">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <span className="text-xs font-black text-zinc-900 truncate">{name}</span>
                            {isNearest && (
                              <span className="px-2 py-0.5 rounded-full bg-emerald-600 text-white text-[9px] font-black uppercase">
                                Más cercana
                              </span>
                            )}
                            {isMain && !isNearest && (
                              <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-blue-50 text-blue-700 border border-blue-200 text-[9px] font-bold">
                                <Crown className="w-2.5 h-2.5" />
                                Principal
                              </span>
                            )}
                          </div>
                          <p className="text-[11px] text-zinc-500 truncate mt-0.5 flex items-center gap-1">
                            <MapPin className="w-3 h-3 shrink-0" />
                            <span className="truncate">{address}</span>
                          </p>
                          <div className="flex items-center gap-2 mt-1.5 text-[10px] font-bold text-zinc-600">
                            <span className="flex items-center gap-1">
                              <Clock className="w-3 h-3" />
                              20 - 30 min
                            </span>
                            {cov && (
                              <span className="px-1.5 py-0.5 rounded bg-zinc-100 text-zinc-800 tabular-nums">
                                {cov.distanceKm.toFixed(1)} km
                              </span>
                            )}
                            <span className="text-emerald-700">Retiro Gratis</span>
                          </div>
                        </div>

                        <div className="shrink-0 pt-1">
                          {isSelected ? (
                            <CheckCircle2 className="w-5 h-5 text-zinc-950" />
                          ) : (
                            <div className="w-5 h-5 rounded-full border-2 border-zinc-300" />
                          )}
                        </div>
                      </button>
                    );
                  })}
                </div>
              )}

              {/* Footer single-line CTA */}
              <div className="px-5 py-3.5 pb-[max(1rem,env(safe-area-inset-bottom,0px))] border-t border-zinc-100 bg-white flex items-center gap-2 shrink-0">
                {activeTenant && (
                  <a
                    href={`https://www.google.com/maps/dir/?api=1&destination=${
                      activeTenant.operations?.latitude || -11.93605
                    },${activeTenant.operations?.longitude || -77.05432}`}
                    target="_blank"
                    rel="noreferrer"
                    aria-label="Cómo llegar"
                    className="h-12 px-3.5 rounded-full border border-zinc-200 text-zinc-700 hover:bg-zinc-50 text-xs font-bold inline-flex items-center justify-center gap-1.5 whitespace-nowrap shrink-0"
                  >
                    <Navigation className="w-4 h-4" />
                    <span className="hidden sm:inline">Ir</span>
                  </a>
                )}
                <button
                  type="button"
                  disabled={isPickupUnavailable || !activeTenant}
                  onClick={handleConfirmStore}
                  style={{ backgroundColor: accentColor }}
                  className="flex-1 h-12 px-4 rounded-full text-white text-[11px] sm:text-sm font-black inline-flex items-center justify-center gap-1.5 shadow-md whitespace-nowrap overflow-hidden disabled:opacity-40"
                >
                  <Store className="w-4 h-4 shrink-0" />
                  <span className="truncate">
                    Recoger en {activeTenant?.name.replace('Gastro - ', '') || 'Local'}
                    {unifiedDistanceKm !== null ? ` · ${unifiedDistanceKm.toFixed(1)} km` : ''} · Gratis
                  </span>
                </button>
              </div>
            </div>

            {/* Mapa Google Maps en Desktop para Recojo */}
            <div className="hidden lg:flex flex-1 relative bg-zinc-100">
              <LeafletStoreMap
                tenants={modeEligibleTenants}
                selectedTenantId={selectedTenantId}
                onSelectTenant={setSelectedTenantId}
                customerCoords={customerCoords}
                onCustomerMove={handleCustomerMove}
                routeGeometry={routeGeometry}
                accentColor={accentColor}
                activeMobileTab="map"
              />
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
