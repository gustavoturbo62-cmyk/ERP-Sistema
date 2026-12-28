import React, { useState, useRef, useEffect, useId } from 'react';
import { Customer, Order } from '../../types/catalog';
import { useOrderCatalog } from '../../context/OrderCatalogContext';
import { useSettings } from '../../context/SettingsContext';
import { lookupPersonByDni } from '../../utils/dniLookup';
import {
  extractTastesFromOrders,
  findBotPreferencesForCustomer,
  hydrateBotPreferencesFromServer,
} from '../../utils/orderBotEngine';
import { FilterChipBar } from '../common/DesignPrimitives';
import { M3Select } from '../common/M3Select';
import { CustomerQuickInspectorModal } from './CustomerQuickInspectorModal';
import {
  Users,
  Search,
  UserPlus,
  Edit2,
  Trash2,
  Phone,
  Mail,
  MapPin,
  Compass,
  Receipt,
  Sparkles,
  Loader2,
  Store,
  X,
  MessageCircle,
  IdCard,
  ChevronDown,
  ChevronUp,
} from 'lucide-react';

export const ClientsCRMView: React.FC = () => {
  const { customers, orders, upsertCustomer, deleteCustomer } = useOrderCatalog();
  const { activeTenant, branchScope, tenants, customization, dispatchToast, openNoticeModal } = useSettings();

  const [searchQuery, setSearchQuery] = useState('');
  const [segmentFilter, setSegmentFilter] = useState<'all' | 'active' | 'vip' | 'dni'>('all');
  const [showKpis, setShowKpis] = useState(false);
  const [prefsTick, setPrefsTick] = useState(0);
  const [inspectedCustomer, setInspectedCustomer] = useState<Customer | null>(null);

  useEffect(() => {
    void hydrateBotPreferencesFromServer().then(() => setPrefsTick(t => t + 1));
  }, []);
  const [branchFilter, setBranchFilter] = useState<string>(
    branchScope === 'consolidated' ? 'all' : activeTenant.id
  );

  // Sync default filter when global tenant switcher changes
  useEffect(() => {
    setBranchFilter(branchScope === 'consolidated' ? 'all' : activeTenant.id);
  }, [activeTenant.id, branchScope]);

  // Modal state for Create / Edit Customer
  const [isEditorOpen, setIsEditorOpen] = useState(false);
  const [editingCustomerId, setEditingCustomerId] = useState<string | undefined>(undefined);
  const [dniInput, setDniInput] = useState('');
  const [fullNameInput, setFullNameInput] = useState('');
  const [emailInput, setEmailInput] = useState('');
  const [whatsappInput, setWhatsappInput] = useState('');
  const [addressInput, setAddressInput] = useState('');
  const [referenceInput, setReferenceInput] = useState('');
  const [customerTenantId, setCustomerTenantId] = useState(activeTenant.id);
  const [isLookingUpDni, setIsLookingUpDni] = useState(false);

  // History modal
  const [historyCustomer, setHistoryCustomer] = useState<Customer | null>(null);

  const editorDialogRef = useRef<HTMLDialogElement>(null);
  const historyDialogRef = useRef<HTMLDialogElement>(null);
  const editorTitleId = useId();
  const historyTitleId = useId();

  useEffect(() => {
    const dialog = editorDialogRef.current;
    if (!dialog) return;
    if (isEditorOpen) {
      if (!dialog.open) dialog.showModal();
    } else if (dialog.open) {
      dialog.close();
    }
  }, [isEditorOpen]);

  useEffect(() => {
    const dialog = historyDialogRef.current;
    if (!dialog) return;
    if (historyCustomer) {
      if (!dialog.open) dialog.showModal();
    } else if (dialog.open) {
      dialog.close();
    }
  }, [historyCustomer]);

  const getCustomerOrders = (customer: Customer): Order[] => {
    return orders.filter(
      (o) =>
        o.customerId === customer.id ||
        (customer.dni && o.customerDni === customer.dni) ||
        (customer.whatsapp && o.customerPhone === customer.whatsapp)
    );
  };

  const getBranchName = (tenantId: string) => {
    const found = tenants.find((t) => t.id === tenantId);
    return found ? found.name.replace('Gastro - ', '') : tenantId;
  };

  const branchScopedCustomers = customers.filter((c) => {
    if (branchFilter !== 'all' && c.tenantId && c.tenantId !== branchFilter) return false;
    return true;
  });

  const filteredCustomers = branchScopedCustomers.filter((c) => {
    if (segmentFilter === 'dni' && c.dni.length !== 8) return false;
    if (segmentFilter === 'vip' && (c.loyaltyPoints || 0) <= 0) return false;
    if (segmentFilter === 'active' && getCustomerOrders(c).filter((o) => o.status !== 'cancelado').length === 0) {
      return false;
    }
    if (!searchQuery.trim()) return true;
    const q = searchQuery.toLowerCase();
    return (
      c.fullName.toLowerCase().includes(q) ||
      c.dni.includes(q) ||
      c.whatsapp.toLowerCase().includes(q) ||
      c.email.toLowerCase().includes(q) ||
      c.address.toLowerCase().includes(q)
    );
  });

  const openNewCustomerModal = () => {
    setEditingCustomerId(undefined);
    setDniInput('');
    setFullNameInput('');
    setEmailInput('');
    setWhatsappInput('');
    setAddressInput('');
    setReferenceInput('');
    setCustomerTenantId(activeTenant.id);
    setIsEditorOpen(true);
  };

  const openEditCustomerModal = (c: Customer) => {
    setEditingCustomerId(c.id);
    setDniInput(c.dni);
    setFullNameInput(c.fullName);
    setEmailInput(c.email);
    setWhatsappInput(c.whatsapp);
    setAddressInput(c.address);
    setReferenceInput(c.reference);
    setCustomerTenantId(c.tenantId || activeTenant.id);
    setIsEditorOpen(true);
  };

  const handleDniSearch = async () => {
    const clean = dniInput.replace(/\D/g, '');
    if (clean.length !== 8) {
      dispatchToast('DNI Inválido', 'Ingresa un número de DNI peruano de 8 dígitos.', 'warning');
      return;
    }
    setIsLookingUpDni(true);
    try {
      const res = await lookupPersonByDni(clean, customers);
      if (res.found) {
        setFullNameInput(res.fullName);
        if (res.email) setEmailInput(res.email);
        if (res.whatsapp) setWhatsappInput(res.whatsapp);
        if (res.address) setAddressInput(res.address);
        if (res.reference) setReferenceInput(res.reference);
        dispatchToast('DNI Encontrado', res.message || `Datos cargados: ${res.fullName}`, 'success');
      } else {
        dispatchToast('Registro Manual', res.message || 'Completa los nombres manualmente.', 'info');
      }
    } finally {
      setIsLookingUpDni(false);
    }
  };

  const handleSaveCustomer = (e: React.FormEvent) => {
    e.preventDefault();
    if (!fullNameInput.trim()) {
      dispatchToast('Nombre Requerido', 'Ingresa los nombres y apellidos del cliente.', 'warning');
      return;
    }

    upsertCustomer({
      id: editingCustomerId,
      dni: dniInput,
      fullName: fullNameInput,
      email: emailInput,
      whatsapp: whatsappInput,
      address: addressInput,
      reference: referenceInput,
      tenantId: customerTenantId,
    });
    setIsEditorOpen(false);
  };

  const handleDeleteCustomer = (customer: Customer) => {
    openNoticeModal({
      title: '¿Eliminar Cliente del CRM?',
      message: `Se eliminará la ficha de "${customer.fullName}" de la cartera de clientes junto con todo su historial de pedidos asociados.`,
      tone: 'danger',
      confirmLabel: 'Eliminar Cliente',
      cancelLabel: 'Cancelar',
      onConfirm: () => deleteCustomer(customer.id),
    });
  };

  const verifiedDniCount = filteredCustomers.filter((c) => c.dni.length === 8).length;

  return (
    <div className="w-full space-y-3 touch-surface">
      {/* Unified Sticky M3 Control Bar (sin cabecera redundante) */}
      <div className="sticky top-0 z-20 p-3 sm:p-3.5 rounded-3xl bg-white/95 dark:bg-zinc-900/95 backdrop-blur-md border border-zinc-200/80 dark:border-zinc-800 shadow-sm space-y-2.5">
        <div className="flex flex-wrap lg:flex-nowrap items-center gap-2">
          <div className="relative flex-1 min-w-[180px]">
            <Search className="w-4 h-4 absolute left-4 top-1/2 -translate-y-1/2 text-zinc-500 dark:text-zinc-400 pointer-events-none" />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Buscar DNI, nombre, WhatsApp..."
              aria-label="Buscar cliente"
              className="w-full h-11 pl-11 pr-4 rounded-full bg-zinc-100/90 dark:bg-zinc-950 border border-transparent focus:border-brand-500/60 focus:bg-white dark:focus:bg-zinc-900 focus:ring-2 focus:ring-brand-500/15 text-xs sm:text-sm text-zinc-900 dark:text-white placeholder:text-zinc-500 dark:placeholder:text-zinc-400 focus:outline-none transition-all"
            />
          </div>

          <M3Select
            ariaLabel="Filtrar por sucursal"
            title="Filtrar por sucursal"
            value={branchFilter}
            onChange={(next) => setBranchFilter(next)}
            options={[
              { value: 'all', label: 'Todas las Sedes' },
              ...tenants.map((t) => ({
                value: t.id,
                label: t.name.replace('Gastro - ', ''),
              })),
            ]}
            triggerClassName="h-11 px-4 rounded-full bg-zinc-100/90 dark:bg-zinc-800/80 border border-zinc-200/70 dark:border-zinc-700/70 text-xs font-semibold text-zinc-800 dark:text-zinc-200 hover:border-brand-500/40 shrink-0"
          />

          <button
            type="button"
            onClick={openNewCustomerModal}
            className="h-11 px-4 rounded-full text-white font-semibold text-xs flex items-center justify-center gap-1.5 shadow-xs transition-all hover:opacity-95 active:scale-[0.97] whitespace-nowrap shrink-0"
            style={{ backgroundColor: customization.primaryColor }}
          >
            <UserPlus className="w-4 h-4 shrink-0" />
            <span className="hidden sm:inline">Registrar Cliente</span>
            <span className="sm:hidden">Registrar</span>
          </button>

          <button
            type="button"
            onClick={() => setShowKpis((v) => !v)}
            className="md:hidden h-11 px-3.5 rounded-full bg-zinc-100/90 dark:bg-zinc-800/80 border border-zinc-200/70 dark:border-zinc-700/70 text-xs font-semibold text-zinc-700 dark:text-zinc-200 inline-flex items-center gap-1 whitespace-nowrap shrink-0"
          >
            <span className="tabular-nums">{filteredCustomers.length}</span>
            {showKpis ? <ChevronUp className="w-3.5 h-3.5 text-zinc-400" /> : <ChevronDown className="w-3.5 h-3.5 text-zinc-400" />}
          </button>
        </div>

        {/* Segment Filter Chips inside same sticky M3 bar */}
        <div className="pt-2 border-t border-zinc-100 dark:border-zinc-800/80">
          <FilterChipBar
            value={segmentFilter}
            onChange={setSegmentFilter}
            chips={[
              { value: 'all', label: 'Todos', count: branchScopedCustomers.length },
              {
                value: 'active',
                label: 'Con pedidos',
                tone: 'success',
                count: branchScopedCustomers.filter(
                  (c) => getCustomerOrders(c).filter((o) => o.status !== 'cancelado').length > 0
                ).length,
              },
              {
                value: 'vip',
                label: 'Con puntos',
                tone: 'warning',
                count: branchScopedCustomers.filter((c) => (c.loyaltyPoints || 0) > 0).length,
              },
              {
                value: 'dni',
                label: 'Con DNI',
                tone: 'info',
                count: branchScopedCustomers.filter((c) => c.dni.length === 8).length,
              },
            ]}
            activeTokens={
              searchQuery.trim()
                ? [
                    {
                      id: 'search',
                      label: `Búsqueda: "${searchQuery.trim()}"`,
                      onRemove: () => setSearchQuery(''),
                    },
                  ]
                : []
            }
            onClearAll={
              searchQuery.trim() || segmentFilter !== 'all'
                ? () => {
                    setSearchQuery('');
                    setSegmentFilter('all');
                  }
                : undefined
            }
          />
        </div>
      </div>

      {/* Compact KPI Strip */}
      <div className={`${showKpis ? 'grid' : 'hidden md:grid'} grid-cols-3 gap-2.5`}>
        <div className="px-4 py-3 rounded-3xl bg-white dark:bg-zinc-900 border border-zinc-200/75 dark:border-zinc-800 shadow-xs">
          <span className="text-xs font-medium text-zinc-500 dark:text-zinc-400 block">
            Total clientes
          </span>
          <span className="text-xl font-bold text-zinc-950 dark:text-white mt-0.5 block tabular-nums">
            {filteredCustomers.length}
          </span>
        </div>
        <div className="px-4 py-3 rounded-3xl bg-emerald-500/8 dark:bg-emerald-500/10 border border-emerald-500/20">
          <span className="text-xs font-medium text-emerald-700 dark:text-emerald-300 block">
            Con DNI (8d)
          </span>
          <span className="text-xl font-bold text-emerald-700 dark:text-emerald-300 mt-0.5 block tabular-nums">
            {verifiedDniCount}
          </span>
        </div>
        <div className="px-4 py-3 rounded-3xl bg-white dark:bg-zinc-900 border border-zinc-200/75 dark:border-zinc-800 shadow-xs">
          <span className="text-xs font-medium text-zinc-500 dark:text-zinc-400 block">
            Con dirección
          </span>
          <span className="text-xl font-bold text-zinc-950 dark:text-white mt-0.5 block tabular-nums">
            {filteredCustomers.filter((c) => Boolean(c.address)).length}
          </span>
        </div>
      </div>

      {/* Customer Cards Grid (Responsive Touch-Friendly) */}
      {filteredCustomers.length === 0 ? (
        <div className="p-12 text-center rounded-2xl bg-white dark:bg-zinc-900 border border-dashed border-zinc-300 dark:border-zinc-800 space-y-2">
          <Users className="w-10 h-10 text-zinc-400 mx-auto" />
          <p className="text-sm font-bold text-zinc-800 dark:text-zinc-200">
            No se encontraron clientes registrados con este filtro
          </p>
          <p className="text-xs text-zinc-500 dark:text-zinc-400">
            Todo cliente registrado en el POS (por DNI o manual) aparece aquí automáticamente.
          </p>
        </div>
      ) : (
        <div className="space-y-2.5">
          {filteredCustomers.map((customer) => {
            const custOrders = getCustomerOrders(customer);
            const totalSpent = custOrders
              .filter((o) => o.status !== 'cancelado')
              .reduce((acc, o) => acc + o.total, 0);
            const waClean = customer.whatsapp.replace(/\D/g, '');
            const waHref = waClean
              ? `https://wa.me/${waClean.startsWith('51') ? waClean : `51${waClean}`}`
              : null;
            const botPrefs = findBotPreferencesForCustomer([customer.id, customer.whatsapp]);
            const resolvedFlavors =
              botPrefs && botPrefs.favoriteFlavors.length > 0
                ? botPrefs.favoriteFlavors
                : extractTastesFromOrders(custOrders);
            void prefsTick;

            return (
              <div
                key={customer.id}
                onClick={() => setInspectedCustomer(customer)}
                className="p-3.5 sm:p-4 rounded-3xl bg-white dark:bg-zinc-900 border border-zinc-200/75 dark:border-zinc-800 hover:border-zinc-300 dark:hover:border-zinc-700 shadow-xs flex flex-col lg:flex-row lg:items-center justify-between gap-3.5 cursor-pointer transition-all"
              >
                {/* Left: Customer Identity, Contact & Address */}
                <div className="space-y-1.5 flex-1 min-w-0">
                  <div className="flex items-center gap-1.5 sm:gap-2 flex-wrap">
                    <span className="font-bold text-sm text-zinc-950 dark:text-white mr-0.5">
                      {customer.fullName}
                    </span>
                    {customer.dni ? (
                      <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-mono font-medium bg-zinc-100/90 dark:bg-zinc-800/70 text-zinc-700 dark:text-zinc-200">
                        <IdCard className="w-3 h-3 text-zinc-400" /> DNI {customer.dni}
                      </span>
                    ) : (
                      <span className="px-2.5 py-0.5 rounded-full text-[11px] font-medium bg-zinc-100/90 dark:bg-zinc-800/70 text-zinc-500 dark:text-zinc-400">
                        Registro Manual
                      </span>
                    )}
                    <span className="px-2.5 py-0.5 rounded-full text-[11px] font-medium bg-zinc-100/90 dark:bg-zinc-800/70 text-zinc-600 dark:text-zinc-300">
                      {getBranchName(customer.tenantId)}
                    </span>
                    {(customer.loyaltyPoints || 0) > 0 && (
                      <span className="px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-amber-500/12 text-amber-700 dark:text-amber-300 tabular-nums">
                        {customer.loyaltyPoints} pts
                      </span>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-zinc-600 dark:text-zinc-300">
                    {customer.whatsapp && (
                      <span className="inline-flex items-center gap-1.5">
                        <span className="inline-flex items-center gap-1 font-mono tabular-nums">
                          <Phone className="w-3 h-3 text-zinc-400 shrink-0" />
                          {customer.whatsapp}
                        </span>
                        {waHref && (
                          <a
                            href={waHref}
                            target="_blank"
                            rel="noreferrer"
                            onClick={(e) => e.stopPropagation()}
                            className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-500/12 text-emerald-700 dark:text-emerald-300 font-semibold text-[11px] hover:bg-emerald-500/20 transition-colors"
                          >
                            <MessageCircle className="w-3 h-3" /> Chat
                          </a>
                        )}
                      </span>
                    )}
                    {customer.email && (
                      <span className="inline-flex items-center gap-1 text-zinc-500 dark:text-zinc-400 truncate max-w-[240px]">
                        <Mail className="w-3 h-3 text-zinc-400 shrink-0" />
                        <span className="truncate">{customer.email}</span>
                      </span>
                    )}
                    {customer.address && (
                      <span className="inline-flex items-center gap-1 text-zinc-500 dark:text-zinc-400 min-w-0 max-w-md">
                        <MapPin className="w-3 h-3 text-zinc-400 shrink-0" />
                        <span className="truncate">{customer.address}</span>
                      </span>
                    )}
                  </div>

                  {resolvedFlavors.length > 0 && (
                    <div className="flex items-center gap-1.5 pt-0.5 flex-wrap">
                      <span className="text-[10px] font-medium text-zinc-400">Gustos:</span>
                      {resolvedFlavors.slice(0, 3).map((fl) => (
                        <span
                          key={fl}
                          className="px-2 py-0.5 rounded-full text-[10px] font-medium bg-amber-500/10 text-amber-700 dark:text-amber-300 capitalize"
                        >
                          {fl}
                        </span>
                      ))}
                    </div>
                  )}
                </div>

                {/* Right: Consumption + M3 Action Buttons */}
                <div
                  onClick={(e) => e.stopPropagation()}
                  className="flex flex-wrap sm:flex-nowrap items-center justify-between lg:justify-end gap-2.5 pt-3 lg:pt-0 border-t lg:border-t-0 border-zinc-100 dark:border-zinc-800 shrink-0"
                >
                  <div className="text-left sm:text-right mr-0.5 min-w-[96px]">
                    <span className="font-bold text-sm sm:text-base text-zinc-950 dark:text-white tabular-nums block whitespace-nowrap">
                      S/ {totalSpent.toFixed(2)}
                    </span>
                    <span className="text-[11px] text-zinc-500 dark:text-zinc-400 tabular-nums whitespace-nowrap">
                      {custOrders.length} {custOrders.length === 1 ? 'pedido' : 'pedidos'}
                    </span>
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => setHistoryCustomer(customer)}
                      className="h-10 px-3.5 rounded-full bg-zinc-100/90 dark:bg-zinc-800/80 hover:bg-brand-500/15 hover:text-brand-700 dark:hover:text-brand-300 border border-zinc-200/70 dark:border-zinc-700/70 text-zinc-700 dark:text-zinc-200 text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-all active:scale-[0.96]"
                    >
                      <Receipt className="w-3.5 h-3.5" />
                      <span>Historial ({custOrders.length})</span>
                    </button>
                    <button
                      type="button"
                      aria-label={`Editar cliente ${customer.fullName}`}
                      title="Editar cliente"
                      onClick={() => openEditCustomerModal(customer)}
                      className="h-10 w-10 rounded-full bg-zinc-100/90 dark:bg-zinc-800/80 hover:bg-zinc-200/80 dark:hover:bg-zinc-700 text-zinc-600 dark:text-zinc-300 inline-flex items-center justify-center shrink-0 transition-all active:scale-[0.96]"
                    >
                      <Edit2 className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      aria-label={`Eliminar cliente ${customer.fullName}`}
                      title="Eliminar cliente"
                      onClick={() => handleDeleteCustomer(customer)}
                      className="h-10 w-10 rounded-full bg-rose-500/10 hover:bg-rose-500/20 text-rose-600 dark:text-rose-400 inline-flex items-center justify-center shrink-0 transition-all active:scale-[0.96]"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Native <dialog> for Create / Edit Customer with DNI API */}
      <dialog
        ref={editorDialogRef}
        aria-labelledby={editorTitleId}
        onClose={(e) => {
          e.currentTarget.returnValue = '';
          setIsEditorOpen(false);
        }}
        onClick={(e) => {
          if (e.target === e.currentTarget) e.currentTarget.close('backdrop');
        }}
        className="backdrop:bg-black/70 backdrop:backdrop-blur-sm bg-transparent p-3 sm:p-4 m-auto w-full max-w-lg"
      >
        {isEditorOpen && (
          <form
            onSubmit={handleSaveCustomer}
            className="rounded-[2rem] bg-white dark:bg-zinc-900 border border-zinc-200/80 dark:border-zinc-800 text-zinc-900 dark:text-zinc-100 shadow-2xl overflow-hidden"
          >
            <div className="p-5 border-b border-zinc-200/70 dark:border-zinc-800 flex items-center justify-between gap-3">
              <div className="min-w-0">
                <h3 id={editorTitleId} className="font-bold text-base text-zinc-950 dark:text-white">
                  {editingCustomerId ? 'Editar Ficha de Cliente' : 'Registrar Nuevo Cliente'}
                </h3>
                <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5">
                  Consulta automática por API de DNI o registro manual completo
                </p>
              </div>
              <button
                type="button"
                aria-label="Cerrar ventana"
                onClick={() => setIsEditorOpen(false)}
                className="w-9 h-9 rounded-full bg-zinc-100 dark:bg-zinc-800 hover:bg-zinc-200 dark:hover:bg-zinc-700 text-zinc-500 hover:text-zinc-900 dark:hover:text-white flex items-center justify-center transition-colors shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 space-y-3.5 max-h-[75vh] overflow-y-auto">
              {/* DNI + API Lookup */}
              <div>
                <label
                  htmlFor="crm-dni-input"
                  className="block text-xs font-semibold text-zinc-700 dark:text-zinc-300 mb-1.5"
                >
                  DNI (8 dígitos — Opcional)
                </label>
                <div className="flex items-center gap-2">
                  <input
                    id="crm-dni-input"
                    type="text"
                    inputMode="numeric"
                    maxLength={8}
                    value={dniInput}
                    onChange={(e) => setDniInput(e.target.value.replace(/\D/g, ''))}
                    placeholder="Ej: 45892134"
                    className="flex-1 h-11 px-4 rounded-2xl bg-zinc-100/90 dark:bg-zinc-950 border border-transparent focus:border-brand-500/60 focus:bg-white dark:focus:bg-zinc-900 focus:ring-2 focus:ring-brand-500/15 text-sm font-mono font-semibold text-zinc-900 dark:text-white focus:outline-none transition-all"
                  />
                  <button
                    type="button"
                    disabled={isLookingUpDni}
                    onClick={handleDniSearch}
                    className="h-11 px-4 rounded-full disabled:opacity-60 text-white font-semibold text-xs flex items-center gap-1.5 whitespace-nowrap shrink-0 shadow-xs transition-all hover:opacity-95 active:scale-[0.97]"
                    style={{ backgroundColor: customization.primaryColor }}
                  >
                    {isLookingUpDni ? (
                      <Loader2 className="w-4 h-4 animate-spin" />
                    ) : (
                      <Sparkles className="w-4 h-4" />
                    )}
                    <span>Buscar DNI</span>
                  </button>
                </div>
              </div>

              <div>
                <label
                  htmlFor="crm-name-input"
                  className="block text-xs font-semibold text-zinc-700 dark:text-zinc-300 mb-1.5"
                >
                  Nombres y Apellidos *
                </label>
                <input
                  id="crm-name-input"
                  type="text"
                  autoComplete="name"
                  required
                  value={fullNameInput}
                  onChange={(e) => setFullNameInput(e.target.value)}
                  placeholder="Ej: Valeria Gómez Paredes"
                  className="w-full h-11 px-4 rounded-2xl bg-zinc-100/90 dark:bg-zinc-950 border border-transparent focus:border-brand-500/60 focus:bg-white dark:focus:bg-zinc-900 focus:ring-2 focus:ring-brand-500/15 text-sm text-zinc-900 dark:text-white focus:outline-none transition-all"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label
                    htmlFor="crm-whatsapp-input"
                    className="block text-xs font-semibold text-zinc-700 dark:text-zinc-300 mb-1.5"
                  >
                    WhatsApp / Celular
                  </label>
                  <input
                    id="crm-whatsapp-input"
                    type="tel"
                    inputMode="tel"
                    autoComplete="tel"
                    value={whatsappInput}
                    onChange={(e) => setWhatsappInput(e.target.value)}
                    placeholder="+51 987 654 321"
                    className="w-full h-11 px-4 rounded-2xl bg-zinc-100/90 dark:bg-zinc-950 border border-transparent focus:border-brand-500/60 focus:bg-white dark:focus:bg-zinc-900 focus:ring-2 focus:ring-brand-500/15 text-sm text-zinc-900 dark:text-white focus:outline-none transition-all"
                  />
                </div>

                <div>
                  <label
                    htmlFor="crm-email-input"
                    className="block text-xs font-semibold text-zinc-700 dark:text-zinc-300 mb-1.5"
                  >
                    Correo Electrónico
                  </label>
                  <input
                    id="crm-email-input"
                    type="email"
                    autoComplete="email"
                    value={emailInput}
                    onChange={(e) => setEmailInput(e.target.value)}
                    placeholder="cliente@correo.com"
                    className="w-full h-11 px-4 rounded-2xl bg-zinc-100/90 dark:bg-zinc-950 border border-transparent focus:border-brand-500/60 focus:bg-white dark:focus:bg-zinc-900 focus:ring-2 focus:ring-brand-500/15 text-sm text-zinc-900 dark:text-white focus:outline-none transition-all"
                  />
                </div>
              </div>

              <div>
                <label
                  htmlFor="crm-address-input"
                  className="block text-xs font-semibold text-zinc-700 dark:text-zinc-300 mb-1.5"
                >
                  Dirección de Entrega
                </label>
                <input
                  id="crm-address-input"
                  type="text"
                  autoComplete="address-line1"
                  value={addressInput}
                  onChange={(e) => setAddressInput(e.target.value)}
                  placeholder="Av. / Calle / Número / Urbanización"
                  className="w-full h-11 px-4 rounded-2xl bg-zinc-100/90 dark:bg-zinc-950 border border-transparent focus:border-brand-500/60 focus:bg-white dark:focus:bg-zinc-900 focus:ring-2 focus:ring-brand-500/15 text-sm text-zinc-900 dark:text-white focus:outline-none transition-all"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label
                    htmlFor="crm-ref-input"
                    className="block text-xs font-semibold text-zinc-700 dark:text-zinc-300 mb-1.5"
                  >
                    Referencia de Ubicación
                  </label>
                  <input
                    id="crm-ref-input"
                    type="text"
                    autoComplete="address-line2"
                    value={referenceInput}
                    onChange={(e) => setReferenceInput(e.target.value)}
                    placeholder="Ej: Frente al parque, portón negro"
                    className="w-full h-11 px-4 rounded-2xl bg-zinc-100/90 dark:bg-zinc-950 border border-transparent focus:border-brand-500/60 focus:bg-white dark:focus:bg-zinc-900 focus:ring-2 focus:ring-brand-500/15 text-sm text-zinc-900 dark:text-white focus:outline-none transition-all"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-zinc-700 dark:text-zinc-300 mb-1.5">
                    Sucursal Principal
                  </label>
                  <M3Select
                    variant="field"
                    fullWidth
                    ariaLabel="Sucursal Principal"
                    title="Sucursal Principal"
                    value={customerTenantId}
                    onChange={(next) => setCustomerTenantId(next)}
                    options={tenants.map((t) => ({ value: t.id, label: t.name }))}
                    triggerClassName="h-11 px-4 rounded-2xl bg-zinc-100/90 dark:bg-zinc-950 border border-transparent hover:border-brand-500/40 text-sm font-medium text-zinc-900 dark:text-white"
                  />
                </div>
              </div>
            </div>

            <div className="px-5 py-3.5 border-t border-zinc-200/70 dark:border-zinc-800 flex items-center justify-end gap-2.5 bg-zinc-50/70 dark:bg-zinc-950/60">
              <button
                type="button"
                onClick={() => setIsEditorOpen(false)}
                className="h-10 px-4 rounded-full border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-xs font-semibold text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-800 whitespace-nowrap shrink-0 transition-colors"
              >
                Cancelar
              </button>
              <button
                type="submit"
                className="h-10 px-5 rounded-full text-white text-xs font-semibold shadow-xs whitespace-nowrap shrink-0 transition-all hover:opacity-95 active:scale-[0.97]"
                style={{ backgroundColor: customization.primaryColor }}
              >
                Guardar Cliente
              </button>
            </div>
          </form>
        )}
      </dialog>

      {/* Native <dialog> for Customer Order History */}
      <dialog
        ref={historyDialogRef}
        aria-labelledby={historyTitleId}
        onClose={(e) => {
          e.currentTarget.returnValue = '';
          setHistoryCustomer(null);
        }}
        onClick={(e) => {
          if (e.target === e.currentTarget) e.currentTarget.close('backdrop');
        }}
        className="backdrop:bg-black/70 backdrop:backdrop-blur-sm bg-transparent p-3 sm:p-4 m-auto w-full max-w-lg"
      >
        {historyCustomer && (
          <div className="rounded-3xl bg-erp-card border border-erp-border text-zinc-900 dark:text-zinc-100 shadow-2xl overflow-hidden">
            <div className="p-4 border-b border-zinc-200 dark:border-zinc-800 flex items-center justify-between bg-zinc-50 dark:bg-zinc-950">
              <div>
                <h3 id={historyTitleId} className="font-black text-base text-zinc-950 dark:text-white">
                  Pedidos de {historyCustomer.fullName}
                </h3>
                <p className="text-xs text-zinc-500 dark:text-zinc-400">
                  Historial sincronizado entre POS, Cocina y Tienda Online
                </p>
              </div>
              <button
                type="button"
                aria-label="Cerrar historial"
                onClick={() => setHistoryCustomer(null)}
                className="p-2 rounded-xl text-zinc-500 hover:text-zinc-900 dark:hover:text-white"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-4 max-h-[65vh] overflow-y-auto space-y-2.5">
              {getCustomerOrders(historyCustomer).length === 0 ? (
                <p className="text-xs text-center text-zinc-500 py-8">
                  Este cliente aún no registra pedidos emitidos.
                </p>
              ) : (
                getCustomerOrders(historyCustomer).map((ord) => (
                  <div
                    key={ord.id}
                    className="p-3 rounded-2xl bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 space-y-1.5"
                  >
                    <div className="flex items-center justify-between">
                      <span className="font-black text-xs sm:text-sm text-zinc-950 dark:text-white">
                        {ord.orderNumber} · {getBranchName(ord.tenantId)}
                      </span>
                      <span className="font-black text-xs sm:text-sm text-amber-600 dark:text-amber-400">
                        S/ {ord.total.toFixed(2)}
                      </span>
                    </div>
                    <div className="text-[11px] text-zinc-500 dark:text-zinc-400 flex items-center justify-between">
                      <span>{new Date(ord.createdAt).toLocaleString()}</span>
                      <span className="uppercase font-bold">{ord.status.replace('_', ' ')}</span>
                    </div>
                    <p className="text-xs text-zinc-700 dark:text-zinc-300">
                      {ord.items.map((i) => `${i.quantity}x ${i.productName}`).join(', ')}
                    </p>
                  </div>
                ))
              )}
            </div>

            <div className="p-4 border-t border-zinc-200 dark:border-zinc-800 flex justify-end bg-zinc-50 dark:bg-zinc-950">
              <button
                type="button"
                onClick={() => setHistoryCustomer(null)}
                className="min-h-[42px] px-5 py-2 rounded-xl bg-zinc-900 dark:bg-white text-white dark:text-zinc-950 text-xs font-black whitespace-nowrap shrink-0"
              >
                Cerrar
              </button>
            </div>
          </div>
        )}
      </dialog>

      {/* Wallbox-style Quick Customer Inspector Modal */}
      <CustomerQuickInspectorModal
        customer={inspectedCustomer}
        orders={inspectedCustomer ? getCustomerOrders(inspectedCustomer) : []}
        branchName={inspectedCustomer ? getBranchName(inspectedCustomer.tenantId) : ''}
        favoriteFlavors={
          inspectedCustomer
            ? (() => {
                const bp = findBotPreferencesForCustomer([
                  inspectedCustomer.id,
                  inspectedCustomer.whatsapp,
                ]);
                return bp && bp.favoriteFlavors.length > 0
                  ? bp.favoriteFlavors
                  : extractTastesFromOrders(getCustomerOrders(inspectedCustomer));
              })()
            : []
        }
        onClose={() => setInspectedCustomer(null)}
        onEdit={(c) => openEditCustomerModal(c)}
        onViewHistory={(c) => setHistoryCustomer(c)}
        onDelete={(c) => handleDeleteCustomer(c)}
      />
    </div>
  );
};
