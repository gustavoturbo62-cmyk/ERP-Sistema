import React, { useEffect, useMemo, useState } from 'react';
import {
  X,
  Search,
  UserCheck,
  UserPlus,
  MapPin,
  Banknote,
  Smartphone,
  CreditCard,
  Building2,
  Flame,
  CheckCircle2,
  AlertTriangle,
  Truck,
  ShoppingBag,
} from 'lucide-react';
import { Customer, PaymentMethod } from '../../types/catalog';
import { StoreCustomerAccount } from '../../types/storeCustomer';
import { DeliveryTariffConfig, Tenant } from '../../types/settings';
import { AddressPinMap } from '../store/AddressPinMap';
import { calculateHaversineKm, evaluateBranchCoverage } from '../../utils/geofence';
import { calculateDynamicDeliveryFee } from '../../utils/culqiCheckout';

type OrderPaymentStatus = 'pendiente' | 'pagado';

export interface POSOrderConfirmPayload {
  customer: Customer | null;
  isNewCustomer: boolean;
  paymentMethod: PaymentMethod;
  paymentStatus: OrderPaymentStatus;
  cashReceived: number;
  changeAmount: number;
  deliveryAddress?: string;
  deliveryReference?: string;
  deliveryCoords?: [number, number];
  deliveryDistanceKm?: number;
  deliveryFee: number;
}

interface POSOrderConfirmModalProps {
  isOpen: boolean;
  mode: 'takeaway' | 'delivery';
  subtotal: number;
  discount: number;
  itemsCount: number;
  activeTenant: Tenant;
  tariff?: DeliveryTariffConfig;
  primaryColor: string;
  initialCustomer: Customer | null;
  customers: Customer[];
  storeAccounts: StoreCustomerAccount[];
  onClose: () => void;
  onConfirm: (payload: POSOrderConfirmPayload) => void;
}

interface UnifiedCustomerOption {
  id: string;
  fullName: string;
  dni: string;
  whatsapp: string;
  email?: string;
  address: string;
  reference?: string;
  coords?: [number, number];
  source: 'crm' | 'tienda';
  rawCustomer?: Customer;
}

const PAYMENT_METHODS: Array<{
  id: PaymentMethod;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  { id: 'efectivo', label: 'Efectivo', icon: Banknote },
  { id: 'yape_plin', label: 'Yape / Plin', icon: Smartphone },
  { id: 'tarjeta', label: 'Tarjeta', icon: CreditCard },
  { id: 'transferencia', label: 'Transferencia', icon: Building2 },
];

export const POSOrderConfirmModal: React.FC<POSOrderConfirmModalProps> = ({
  isOpen,
  mode,
  subtotal,
  discount,
  itemsCount,
  activeTenant,
  tariff,
  primaryColor,
  initialCustomer,
  customers,
  storeAccounts,
  onClose,
  onConfirm,
}) => {
  const isDelivery = mode === 'delivery';
  const branchLat = activeTenant.operations?.latitude ?? -11.93605;
  const branchLng = activeTenant.operations?.longitude ?? -77.05432;

  const [customerMode, setCustomerMode] = useState<'registered' | 'new'>(
    initialCustomer ? 'registered' : 'registered'
  );
  const [searchQuery, setSearchQuery] = useState('');
  const [pickedCustomer, setPickedCustomer] = useState<UnifiedCustomerOption | null>(null);

  // Nuevo cliente
  const [newName, setNewName] = useState('');
  const [newPhone, setNewPhone] = useState('');
  const [newDni, setNewDni] = useState('');

  // Delivery mapa + dirección + tarifa
  const [pinLat, setPinLat] = useState<number>(branchLat);
  const [pinLng, setPinLng] = useState<number>(branchLng);
  const [address, setAddress] = useState('');
  const [reference, setReference] = useState('');
  const [manualFeeOverride, setManualFeeOverride] = useState<string>('');
  const [isGeocoding, setIsGeocoding] = useState(false);

  // Pago
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>(isDelivery ? 'yape_plin' : 'efectivo');
  const [paymentStatus, setPaymentStatus] = useState<OrderPaymentStatus>(isDelivery ? 'pendiente' : 'pagado');
  const [cashTendered, setCashTendered] = useState<string>('');

  // Reiniciar estado cuando se abre el modal
  useEffect(() => {
    if (!isOpen) return;
    setSearchQuery('');
    setManualFeeOverride('');
    setPaymentMethod(isDelivery ? 'yape_plin' : 'efectivo');
    setPaymentStatus(isDelivery ? 'pendiente' : 'pagado');
    setCashTendered('');

    if (initialCustomer) {
      setCustomerMode('registered');
      setPickedCustomer({
        id: initialCustomer.id,
        fullName: initialCustomer.fullName,
        dni: initialCustomer.dni || '',
        whatsapp: initialCustomer.whatsapp || '',
        email: initialCustomer.email,
        address: initialCustomer.address || '',
        reference: initialCustomer.reference || '',
        coords:
          typeof initialCustomer.longitude === 'number' && typeof initialCustomer.latitude === 'number'
            ? [initialCustomer.longitude, initialCustomer.latitude]
            : undefined,
        source: 'crm',
        rawCustomer: initialCustomer,
      });
      setAddress(initialCustomer.address || '');
      setReference(initialCustomer.reference || '');
      if (typeof initialCustomer.longitude === 'number' && typeof initialCustomer.latitude === 'number') {
        setPinLng(initialCustomer.longitude);
        setPinLat(initialCustomer.latitude);
      } else {
        setPinLat(branchLat);
        setPinLng(branchLng);
      }
    } else {
      setCustomerMode('registered');
      setPickedCustomer(null);
      setNewName('');
      setNewPhone('');
      setNewDni('');
      setAddress('');
      setReference('');
      setPinLat(branchLat);
      setPinLng(branchLng);
    }
  }, [isOpen, isDelivery, initialCustomer, branchLat, branchLng]);

  // Unificar clientes del CRM + clientes registrados en la tienda online
  const unifiedCustomers = useMemo<UnifiedCustomerOption[]>(() => {
    const map = new Map<string, UnifiedCustomerOption>();

    for (const c of customers) {
      const key = (c.dni || c.whatsapp || c.id).replace(/\D/g, '') || c.id;
      map.set(key, {
        id: c.id,
        fullName: c.fullName || 'Cliente',
        dni: c.dni || '',
        whatsapp: c.whatsapp || '',
        email: c.email,
        address: c.address || '',
        reference: c.reference || '',
        coords:
          typeof c.longitude === 'number' && typeof c.latitude === 'number'
            ? [c.longitude, c.latitude]
            : undefined,
        source: 'crm',
        rawCustomer: c,
      });
    }

    for (const acc of storeAccounts) {
      const key = (acc.dni || acc.phone || acc.id).replace(/\D/g, '') || acc.id;
      const defaultAddr =
        acc.addresses?.find((a) => a.isDefault) || acc.addresses?.[0];
      if (!map.has(key)) {
        map.set(key, {
          id: acc.id,
          fullName: acc.fullName || 'Cliente Tienda',
          dni: acc.dni || '',
          whatsapp: acc.phone || '',
          email: acc.email,
          address: defaultAddr
            ? [defaultAddr.streetAddress, defaultAddr.district].filter(Boolean).join(', ')
            : '',
          reference: defaultAddr?.reference || '',
          coords:
            defaultAddr && typeof defaultAddr.lng === 'number' && typeof defaultAddr.lat === 'number'
              ? [defaultAddr.lng, defaultAddr.lat]
              : undefined,
          source: 'tienda',
        });
      }
    }

    return Array.from(map.values());
  }, [customers, storeAccounts]);

  const filteredCustomers = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return unifiedCustomers.slice(0, 8);
    const digits = q.replace(/\D/g, '');
    return unifiedCustomers
      .filter((c) => {
        if (c.fullName.toLowerCase().includes(q)) return true;
        if (digits && c.dni.replace(/\D/g, '').includes(digits)) return true;
        if (digits && c.whatsapp.replace(/\D/g, '').includes(digits)) return true;
        if (c.address.toLowerCase().includes(q)) return true;
        return false;
      })
      .slice(0, 10);
  }, [unifiedCustomers, searchQuery]);

  // Cálculo de distancia y tarifa de delivery de la sucursal
  const distanceKm = useMemo(() => {
    if (!isDelivery) return 0;
    return calculateHaversineKm(branchLat, branchLng, pinLat, pinLng);
  }, [isDelivery, branchLat, branchLng, pinLat, pinLng]);

  const coverage = useMemo(() => {
    if (!isDelivery) return null;
    return evaluateBranchCoverage([pinLng, pinLat], activeTenant);
  }, [isDelivery, pinLng, pinLat, activeTenant]);

  const tariffResult = useMemo(() => {
    if (!isDelivery) return { feeSoles: 0, isFree: true, label: 'Sin envío' };
    return calculateDynamicDeliveryFee({
      orderMode: 'delivery',
      distanceKm,
      branchMaxRadiusKm: activeTenant.operations?.deliveryRadiusKm || 8,
      cartSubtotal: subtotal,
      tariff,
    });
  }, [isDelivery, distanceKm, activeTenant, subtotal, tariff]);

  const deliveryFee = useMemo(() => {
    if (!isDelivery) return 0;
    if (manualFeeOverride.trim() !== '' && Number.isFinite(Number(manualFeeOverride))) {
      return Math.max(0, Number(manualFeeOverride));
    }
    return tariffResult.feeSoles;
  }, [isDelivery, manualFeeOverride, tariffResult.feeSoles]);

  const total = Math.max(0, subtotal + deliveryFee - discount);
  const numericCash = Number(cashTendered) || 0;
  const effectiveCashReceived =
    paymentMethod === 'efectivo' && numericCash > 0 ? numericCash : total;
  const changeAmount =
    paymentMethod === 'efectivo' && effectiveCashReceived > total
      ? effectiveCashReceived - total
      : 0;

  if (!isOpen) return null;

  const handlePinChange = async (lat: number, lng: number) => {
    setPinLat(lat);
    setPinLng(lng);
    setManualFeeOverride('');
    setIsGeocoding(true);
    try {
      const resp = await fetch(
        `https://nominatim.openstreetmap.org/reverse?format=json&lat=${lat}&lon=${lng}&zoom=18&addressdetails=1`
      );
      if (resp.ok) {
        const data = await resp.json();
        if (data?.display_name) {
          const shortAddr = String(data.display_name).split(',').slice(0, 3).join(', ').trim();
          if (shortAddr) setAddress(shortAddr);
        }
      }
    } catch {
      // Silencioso: el cajero puede escribir la dirección manualmente
    } finally {
      setIsGeocoding(false);
    }
  };

  const handleSelectRegistered = (opt: UnifiedCustomerOption) => {
    setPickedCustomer(opt);
    if (isDelivery) {
      if (opt.address) setAddress(opt.address);
      if (opt.reference) setReference(opt.reference);
      if (opt.coords) {
        setPinLng(opt.coords[0]);
        setPinLat(opt.coords[1]);
        setManualFeeOverride('');
      }
    }
  };

  const canSubmit = (() => {
    if (isDelivery) {
      if (!address.trim()) return false;
      if (customerMode === 'new' && !newName.trim()) return false;
    }
    if (!isDelivery && paymentMethod === 'efectivo' && cashTendered.trim() !== '' && numericCash < total) {
      return false;
    }
    return true;
  })();

  const handleConfirm = (e: React.FormEvent) => {
    e.preventDefault();
    if (!canSubmit) return;

    let finalCustomer: Customer | null = null;
    const isNew = customerMode === 'new' && Boolean(newName.trim());

    const nowIso = new Date().toISOString();
    if (customerMode === 'registered' && pickedCustomer) {
      finalCustomer = pickedCustomer.rawCustomer
        ? {
            ...pickedCustomer.rawCustomer,
            updatedAt: nowIso,
            ...(isDelivery
              ? {
                  address: address.trim() || pickedCustomer.rawCustomer.address,
                  reference: reference.trim() || pickedCustomer.rawCustomer.reference,
                  latitude: pinLat,
                  longitude: pinLng,
                  distanceKm,
                }
              : {}),
          }
        : {
            id: pickedCustomer.id,
            fullName: pickedCustomer.fullName,
            dni: pickedCustomer.dni,
            whatsapp: pickedCustomer.whatsapp,
            email: pickedCustomer.email || '',
            address: isDelivery ? address.trim() : pickedCustomer.address || 'Mostrador',
            reference: isDelivery ? reference.trim() : pickedCustomer.reference || '',
            latitude: isDelivery ? pinLat : pickedCustomer.coords?.[1],
            longitude: isDelivery ? pinLng : pickedCustomer.coords?.[0],
            distanceKm: isDelivery ? distanceKm : undefined,
            loyaltyPoints: 0,
            tenantId: activeTenant.id,
            createdAt: nowIso,
            updatedAt: nowIso,
          };
    } else if (isNew) {
      finalCustomer = {
        id: `cust_${Date.now().toString(36)}`,
        fullName: newName.trim(),
        dni: newDni.replace(/\D/g, '').slice(0, 11),
        whatsapp: newPhone.trim(),
        email: '',
        address: isDelivery ? address.trim() : 'Mostrador',
        reference: isDelivery ? reference.trim() : '',
        latitude: isDelivery ? pinLat : undefined,
        longitude: isDelivery ? pinLng : undefined,
        distanceKm: isDelivery ? distanceKm : undefined,
        loyaltyPoints: 0,
        tenantId: activeTenant.id,
        createdAt: nowIso,
        updatedAt: nowIso,
      };
    }

    onConfirm({
      customer: finalCustomer,
      isNewCustomer: isNew,
      paymentMethod,
      paymentStatus: isDelivery ? paymentStatus : 'pagado',
      cashReceived: effectiveCashReceived,
      changeAmount,
      deliveryAddress: isDelivery ? address.trim() : undefined,
      deliveryReference: isDelivery ? reference.trim() : undefined,
      deliveryCoords: isDelivery ? [pinLng, pinLat] : undefined,
      deliveryDistanceKm: isDelivery ? distanceKm : undefined,
      deliveryFee,
    });
  };

  return (
    <div
      onClick={onClose}
      className="pos-m3-scope fixed inset-0 z-50 bg-black/55 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className={`m3-dialog-surface w-full ${isDelivery ? 'max-w-4xl' : 'max-w-xl'} max-h-[92dvh] rounded-b-none sm:rounded-[28px] flex flex-col overflow-hidden`}
      >
        <div className="w-10 h-1 rounded-full bg-[var(--m3-outline-variant)] mx-auto mt-2.5 sm:hidden shrink-0" />
        {/* Header */}
        <div className="px-5 sm:px-6 py-4 border-b border-[var(--m3-outline-variant)] flex items-center justify-between gap-3 m3-surface-low shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <span
              className="w-10 h-10 rounded-full flex items-center justify-center text-white shrink-0 shadow-[var(--m3-elev-1)]"
              style={{ backgroundColor: primaryColor }}
            >
              {isDelivery ? <Truck className="w-4 h-4" /> : <ShoppingBag className="w-4 h-4" />}
            </span>
            <div className="min-w-0">
              <h2 className="text-sm sm:text-base font-bold text-[var(--m3-on-surface)] truncate">
                {isDelivery ? 'Destino Delivery y Comandar' : 'Pagar y Comandar — Para Llevar'}
              </h2>
              <p className="text-[11px] text-[var(--m3-on-surface-variant)] truncate">
                {activeTenant.name} · {itemsCount} {itemsCount === 1 ? 'ítem' : 'ítems'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-xl text-zinc-400 hover:text-zinc-700 dark:hover:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-800"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleConfirm} className="flex-1 overflow-y-auto p-5 space-y-4">
          <div className={`grid grid-cols-1 ${isDelivery ? 'lg:grid-cols-12 gap-5' : 'gap-4'}`}>
            {/* COLUMNA MAPA INTERACTIVO Y TARIFARIO (Solo Delivery) */}
            {isDelivery && (
              <div className="lg:col-span-6 space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-extrabold uppercase tracking-wider text-zinc-700 dark:text-zinc-200 flex items-center gap-1.5">
                    <MapPin className="w-3.5 h-3.5 text-rose-500" />
                    Ubicación de entrega en mapa
                  </span>
                  {isGeocoding && (
                    <span className="text-[10px] font-semibold text-zinc-400">Buscando dirección...</span>
                  )}
                </div>

                <AddressPinMap
                  lat={pinLat}
                  lng={pinLng}
                  accentColor={primaryColor}
                  onPinChange={handlePinChange}
                />

                {/* Badge dinámico de distancia y tarifario de sucursal */}
                <div
                  className={`p-3 rounded-xl border text-xs flex items-center justify-between gap-2 ${
                    coverage && !coverage.covered
                      ? 'border-amber-300 dark:border-amber-700 bg-amber-50 dark:bg-amber-950/40 text-amber-800 dark:text-amber-200'
                      : 'border-emerald-200 dark:border-emerald-800 bg-emerald-50/70 dark:bg-emerald-950/30 text-emerald-800 dark:text-emerald-200'
                  }`}
                >
                  <div className="flex items-center gap-2 min-w-0">
                    {coverage && !coverage.covered ? (
                      <AlertTriangle className="w-4 h-4 shrink-0 text-amber-600" />
                    ) : (
                      <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-600" />
                    )}
                    <div className="min-w-0">
                      <div className="font-bold">
                        Distancia: {distanceKm.toFixed(2)} km · Tarifa sucursal: S/ {tariffResult.feeSoles.toFixed(2)}
                      </div>
                      <div className="text-[10px] opacity-80">
                        {coverage && !coverage.covered
                          ? `Fuera del radio habitual (${coverage.maxRadiusKm} km) — puedes ajustar la tarifa manualmente`
                          : 'Calculado automáticamente según el tarifario de la sucursal'}
                      </div>
                    </div>
                  </div>
                  <div className="shrink-0 w-20">
                    <input
                      type="number"
                      step="0.5"
                      min="0"
                      value={manualFeeOverride !== '' ? manualFeeOverride : deliveryFee}
                      onChange={(e) => setManualFeeOverride(e.target.value)}
                      title="Ajustar costo de delivery (S/)"
                      className="w-full px-2 py-1 rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-xs font-mono font-bold text-right text-zinc-900 dark:text-white"
                    />
                  </div>
                </div>

                <div className="space-y-2">
                  <div>
                    <label className="block text-[11px] font-bold text-zinc-600 dark:text-zinc-400 mb-1">
                      Dirección exacta<span className="text-rose-500">*</span>
                    </label>
                    <input
                      type="text"
                      required
                      value={address}
                      onChange={(e) => setAddress(e.target.value)}
                      placeholder="Av. / Jr. / Mz. Lt. y Distrito"
                      className="w-full px-3 py-2 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-950 text-xs"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-bold text-zinc-600 dark:text-zinc-400 mb-1">
                      Referencia (opcional)
                    </label>
                    <input
                      type="text"
                      value={reference}
                      onChange={(e) => setReference(e.target.value)}
                      placeholder="Frente al parque, portón negro, piso 2..."
                      className="w-full px-3 py-2 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-950 text-xs"
                    />
                  </div>
                </div>
              </div>
            )}

            {/* COLUMNA CLIENTE (REGISTRADO / NUEVO) + MÉTODO DE PAGO */}
            <div className={isDelivery ? 'lg:col-span-6 space-y-4' : 'space-y-4'}>
              {/* Selector Cliente Registrado vs Nuevo */}
              <div className="space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-extrabold uppercase tracking-wider text-zinc-700 dark:text-zinc-200">
                    Asignar Cliente {!isDelivery && <span className="font-normal text-zinc-400 normal-case">(opcional)</span>}
                  </span>
                  <div className="inline-flex p-0.5 rounded-lg bg-zinc-100 dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700">
                    <button
                      type="button"
                      onClick={() => setCustomerMode('registered')}
                      className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-[11px] font-bold transition-all ${
                        customerMode === 'registered'
                          ? 'bg-white dark:bg-zinc-900 text-zinc-900 dark:text-white shadow-2xs'
                          : 'text-zinc-500'
                      }`}
                    >
                      <UserCheck className="w-3 h-3" />
                      Registrado
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setCustomerMode('new');
                        setPickedCustomer(null);
                      }}
                      className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-[11px] font-bold transition-all ${
                        customerMode === 'new'
                          ? 'bg-white dark:bg-zinc-900 text-zinc-900 dark:text-white shadow-2xs'
                          : 'text-zinc-500'
                      }`}
                    >
                      <UserPlus className="w-3 h-3" />
                      Nuevo
                    </button>
                  </div>
                </div>

                {customerMode === 'registered' ? (
                  <div className="space-y-2">
                    <div className="relative">
                      <Search className="w-3.5 h-3.5 text-zinc-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                      <input
                        type="text"
                        value={searchQuery}
                        onChange={(e) => setSearchQuery(e.target.value)}
                        placeholder="Buscar cliente por DNI, nombre o celular..."
                        className="w-full pl-9 pr-3 py-2 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-950 text-xs"
                      />
                    </div>

                    {pickedCustomer ? (
                      <div className="p-2.5 rounded-xl border border-emerald-400 dark:border-emerald-700 bg-emerald-50/70 dark:bg-emerald-950/30 flex items-center justify-between gap-2">
                        <div className="min-w-0">
                          <div className="text-xs font-bold text-zinc-900 dark:text-white truncate">
                            {pickedCustomer.fullName}
                          </div>
                          <div className="text-[11px] text-zinc-500 font-mono truncate">
                            {[
                              pickedCustomer.dni ? `DNI ${pickedCustomer.dni}` : '',
                              pickedCustomer.whatsapp || '',
                            ]
                              .filter(Boolean)
                              .join(' · ')}
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => setPickedCustomer(null)}
                          className="text-[11px] font-bold text-rose-500 hover:underline shrink-0"
                        >
                          Cambiar
                        </button>
                      </div>
                    ) : (
                      <div className="max-h-32 overflow-y-auto rounded-xl border border-zinc-200 dark:border-zinc-800 divide-y divide-zinc-100 dark:divide-zinc-800">
                        {filteredCustomers.length === 0 ? (
                          <div className="p-3 text-center text-[11px] text-zinc-400">
                            Sin coincidencias — cambia a <strong>Nuevo</strong> para registrarlo.
                          </div>
                        ) : (
                          filteredCustomers.map((c) => (
                            <button
                              key={`${c.source}-${c.id}`}
                              type="button"
                              onClick={() => handleSelectRegistered(c)}
                              className="w-full px-3 py-2 text-left hover:bg-zinc-50 dark:hover:bg-zinc-800/70 flex items-center justify-between gap-2 transition-colors"
                            >
                              <div className="min-w-0">
                                <div className="text-xs font-bold text-zinc-800 dark:text-zinc-100 truncate">
                                  {c.fullName}
                                </div>
                                <div className="text-[10px] text-zinc-500 font-mono truncate">
                                  {[c.dni ? `DNI ${c.dni}` : '', c.whatsapp].filter(Boolean).join(' · ')}
                                </div>
                              </div>
                              <span className="text-[9px] font-bold uppercase px-1.5 py-0.5 rounded bg-zinc-100 dark:bg-zinc-800 text-zinc-500 shrink-0">
                                {c.source === 'tienda' ? 'Tienda' : 'POS'}
                              </span>
                            </button>
                          ))
                        )}
                      </div>
                    )}
                  </div>
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    <input
                      type="text"
                      value={newName}
                      onChange={(e) => setNewName(e.target.value)}
                      placeholder={isDelivery ? 'Nombre completo*' : 'Nombre del cliente'}
                      className="sm:col-span-2 px-3 py-2 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-950 text-xs"
                    />
                    <input
                      type="text"
                      value={newPhone}
                      onChange={(e) => setNewPhone(e.target.value)}
                      placeholder="Celular / WhatsApp"
                      className="px-3 py-2 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-950 text-xs font-mono"
                    />
                    <input
                      type="text"
                      maxLength={11}
                      value={newDni}
                      onChange={(e) => setNewDni(e.target.value.replace(/\D/g, ''))}
                      placeholder="DNI / RUC (opcional)"
                      className="px-3 py-2 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-950 text-xs font-mono"
                    />
                  </div>
                )}
              </div>

              {/* Método de Pago */}
              <div className="space-y-2.5 pt-2 border-t border-zinc-100 dark:border-zinc-800">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-extrabold uppercase tracking-wider text-zinc-700 dark:text-zinc-200">
                    Método de Pago
                  </span>
                  {isDelivery && (
                    <div className="inline-flex p-0.5 rounded-lg bg-zinc-100 dark:bg-zinc-800 text-[10px] font-bold">
                      <button
                        type="button"
                        onClick={() => setPaymentStatus('pagado')}
                        className={`px-2 py-0.5 rounded-md ${
                          paymentStatus === 'pagado'
                            ? 'bg-emerald-600 text-white'
                            : 'text-zinc-500'
                        }`}
                      >
                        Pagado
                      </button>
                      <button
                        type="button"
                        onClick={() => setPaymentStatus('pendiente')}
                        className={`px-2 py-0.5 rounded-md ${
                          paymentStatus === 'pendiente'
                            ? 'bg-amber-500 text-white'
                            : 'text-zinc-500'
                        }`}
                      >
                        Contra entrega
                      </button>
                    </div>
                  )}
                </div>

                <div className="grid grid-cols-2 gap-2">
                  {PAYMENT_METHODS.map((pm) => {
                    const Icon = pm.icon;
                    const active = paymentMethod === pm.id;
                    return (
                      <button
                        key={pm.id}
                        type="button"
                        onClick={() => {
                          setPaymentMethod(pm.id);
                          if (isDelivery) {
                            setPaymentStatus(pm.id === 'efectivo' ? 'pendiente' : 'pagado');
                          }
                        }}
                        className={`flex items-center justify-center gap-2 py-2.5 px-3 rounded-xl border text-xs font-bold transition-all cursor-pointer ${
                          active
                            ? 'border-emerald-500 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 ring-1 ring-emerald-500/30'
                            : 'border-zinc-200 dark:border-zinc-700 text-zinc-700 dark:text-zinc-300 hover:bg-zinc-50 dark:hover:bg-zinc-800'
                        }`}
                      >
                        <Icon className="w-4 h-4 shrink-0" />
                        <span>{pm.label}</span>
                      </button>
                    );
                  })}
                </div>

                {/* Calculadora rápida de vuelto si es Efectivo */}
                {paymentMethod === 'efectivo' && (!isDelivery || paymentStatus === 'pagado') && (
                  <div className="p-3 rounded-xl bg-zinc-50 dark:bg-zinc-800/60 border border-zinc-200/80 dark:border-zinc-700 space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <label className="text-[11px] font-bold text-zinc-600 dark:text-zinc-300">
                        ¿Con cuánto paga? (S/)
                      </label>
                      <input
                        type="number"
                        step="0.1"
                        min="0"
                        value={cashTendered}
                        onChange={(e) => setCashTendered(e.target.value)}
                        placeholder={total.toFixed(2)}
                        className="w-28 px-2.5 py-1 rounded-lg border border-zinc-300 dark:border-zinc-600 bg-white dark:bg-zinc-900 text-xs font-mono font-bold text-right"
                      />
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {[total, 20, 50, 100, 200]
                        .filter((v, idx, arr) => v >= total && arr.indexOf(v) === idx)
                        .slice(0, 5)
                        .map((bill) => (
                          <button
                            key={bill}
                            type="button"
                            onClick={() => setCashTendered(bill.toFixed(2))}
                            className="px-2 py-1 rounded-lg bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-700 text-[10px] font-mono font-bold text-zinc-700 dark:text-zinc-200 hover:border-emerald-500"
                          >
                            {bill === total ? 'Exacto' : `S/ ${bill}`}
                          </button>
                        ))}
                    </div>
                    {changeAmount > 0 && (
                      <div className="text-xs font-extrabold text-emerald-600 dark:text-emerald-400 flex justify-between pt-1 border-t border-zinc-200 dark:border-zinc-700">
                        <span>Vuelto a entregar:</span>
                        <span className="font-mono">S/ {changeAmount.toFixed(2)}</span>
                      </div>
                    )}
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* Footer con Totales y Botones M3 en 1 sola línea */}
          <div className="pt-4 border-t border-[var(--m3-outline-variant)] flex flex-wrap items-center justify-between gap-3">
            <div className="text-xs space-y-0.5">
              <div className="text-[var(--m3-on-surface-variant)]">
                Subtotal: S/ {subtotal.toFixed(2)}
                {isDelivery && ` · Delivery: S/ ${deliveryFee.toFixed(2)}`}
                {discount > 0 && ` · Desc: -S/ ${discount.toFixed(2)}`}
              </div>
              <div className="text-base font-extrabold font-mono tabular-nums text-[var(--m3-on-surface)]">
                Total: S/ {total.toFixed(2)}
              </div>
            </div>

            <div className="flex items-center gap-2.5">
              <button
                type="button"
                onClick={onClose}
                className="m3-btn-outlined min-h-[44px] px-5 py-2 text-xs whitespace-nowrap shrink-0 cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={!canSubmit}
                className="inline-flex items-center justify-center gap-2 min-h-[44px] px-6 py-2 rounded-full text-xs font-extrabold text-white disabled:opacity-45 whitespace-nowrap shrink-0 cursor-pointer shadow-[var(--m3-elev-1)] active:scale-[0.98] transition-all"
                style={{ backgroundColor: primaryColor }}
              >
                <Flame className="w-4 h-4 shrink-0" />
                <span>{isDelivery ? 'Comandar Delivery' : 'Pagar y Comandar'}</span>
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
};
