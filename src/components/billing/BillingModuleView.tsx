import React, { useEffect, useMemo, useRef, useState } from 'react';
import { M3DatePicker } from '../common/M3DatePicker';
import {
  FileCheck2,
  Search,
  Plus,
  Download,
  ExternalLink,
  Ban,
  CheckCircle2,
  AlertTriangle,
  Settings,
  X,
  Loader2,
  Receipt,
  MessageCircle,
  RefreshCw,
  DollarSign,
  ShieldCheck,
  Car,
  Calculator,
  Building2,
  Sparkles,
  Copy,
  Eye,
  Minus,
  Send,
  Trash2,
  Printer,
  ChevronDown,
  Bold,
  Italic,
  List,
} from 'lucide-react';
import { useSettings } from '../../context/SettingsContext';
import { useOrderCatalog } from '../../context/OrderCatalogContext';
import { SunatInvoiceRecord, Order } from '../../types/catalog';
import {
  emitInvoiceFacturalo,
  emitCreditNoteFacturalo,
  voidBoletaFacturalo,
  listDocumentsFacturalo,
  getFacturaloConfig,
  saveFacturaloConfig,
  lookupRucFacturalo,
  lookupDniFacturalo,
  lookupExchangeRateFacturalo,
  lookupVehiclePlateFacturalo,
  lookupVehicleSoatFacturalo,
  sendInvoiceViaWhatsApp,
  FacturaloExchangeRateResponse,
  FacturaloRucResponse,
  FacturaloDniResponse,
  FacturaloVehiclePlateResponse,
  FacturaloSoatResponse,
} from '../../utils/facturaloApi';
import {
  loadSunatInvoices,
  saveSunatInvoices,
  appendSunatInvoiceRecord,
} from '../../utils/posOperations';
import { loadWhatsAppConversations } from '../../utils/whatsappService';
import { FacturaloConfig } from '../../types/settings';
import { InvoiceDocumentTemplate } from './InvoiceDocumentTemplate';

type BillingTab = 'comprobantes' | 'herramientas';

export const BillingModuleView: React.FC = () => {
  const { activeTenant, branchScope, companyInfo, customization, dispatchToast, openNoticeModal } = useSettings();
  const { products, orders } = useOrderCatalog();

  const [activeTab, setActiveTab] = useState<BillingTab>('comprobantes');
  const [invoices, setInvoices] = useState<SunatInvoiceRecord[]>(() => loadSunatInvoices());
  const [searchQuery, setSearchQuery] = useState('');
  const [typeFilter, setTypeFilter] = useState<'all' | '01' | '03' | '07'>('all');
  const [statusFilter, setStatusFilter] = useState<'all' | SunatInvoiceRecord['status']>('all');
  const [isSyncingCloud, setIsSyncingCloud] = useState(false);

  // Emisión Manual Modal (interactivo con ítems, catálogo y auto-consulta)
  const [isManualModalOpen, setIsManualModalOpen] = useState(false);
  const [manualType, setManualType] = useState<'boleta' | 'factura'>('factura');
  const [manualDoc, setManualDoc] = useState('');
  const [manualName, setManualName] = useState('');
  const [manualAddress, setManualAddress] = useState('');
  const [manualPhone, setManualPhone] = useState('');
  const [phoneInputMode, setPhoneInputMode] = useState<'manual' | 'inbox'>('manual');
  const [inboxContactSearch, setInboxContactSearch] = useState('');
  const [mobileModalTab, setMobileModalTab] = useState<'form' | 'preview'>('form');
  const [manualPaymentMethod, setManualPaymentMethod] = useState<'efectivo' | 'yape_plin' | 'tarjeta' | 'transferencia'>('yape_plin');
  const [manualLookupBadge, setManualLookupBadge] = useState('');
  const [manualItems, setManualItems] = useState<
    Array<{ id: string; productId?: string; description: string; quantity: number; unitPrice: string }>
  >([{ id: 'row-1', description: 'Consumo de alimentos y bebidas', quantity: 1, unitPrice: '' }]);
  const [catalogSearch, setCatalogSearch] = useState('');
  const [manualSendWhatsApp, setManualSendWhatsApp] = useState(true);
  const [manualIgvRate, setManualIgvRate] = useState<18 | 10 | 0>(18);
  const [manualDiscount, setManualDiscount] = useState('');
  const [manualPaymentCondition, setManualPaymentCondition] = useState<'contado' | 'credito'>('contado');
  const [manualCreditDays, setManualCreditDays] = useState<number>(15);
  const [manualCreditInstallments, setManualCreditInstallments] = useState<number>(1);
  const [manualCustomerEmail, setManualCustomerEmail] = useState('');
  const [manualPurchaseOrder, setManualPurchaseOrder] = useState('');
  const [manualObservations, setManualObservations] = useState('');
  const [manualIssueDate, setManualIssueDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [manualDueDate, setManualDueDate] = useState('');
  const [showCommercialOptions, setShowCommercialOptions] = useState(false);
  const [lastEmittedInvoice, setLastEmittedInvoice] = useState<SunatInvoiceRecord | null>(null);
  const [isLookingUp, setIsLookingUp] = useState(false);
  const [isEmitting, setIsEmitting] = useState(false);
  const itemTextareaRefs = useRef<Record<string, HTMLTextAreaElement | null>>({});

  const applyItemDescriptionFormat = (rowId: string, format: 'bold' | 'italic' | 'bullet' | 'upper') => {
    const el = itemTextareaRefs.current[rowId];
    setManualItems((prev) =>
      prev.map((r) => {
        if (r.id !== rowId) return r;
        const val = r.description || '';
        const start = el ? el.selectionStart ?? val.length : val.length;
        const end = el ? el.selectionEnd ?? val.length : val.length;
        const selected = val.slice(start, end);

        let next = val;
        if (format === 'bold') {
          const inner = selected || 'texto en negrita';
          next = `${val.slice(0, start)}**${inner}**${val.slice(end)}`;
        } else if (format === 'italic') {
          const inner = selected || 'texto en cursiva';
          next = `${val.slice(0, start)}*${inner}*${val.slice(end)}`;
        } else if (format === 'bullet') {
          const prefix = start > 0 && val[start - 1] !== '\n' ? '\n• ' : '• ';
          next = `${val.slice(0, start)}${prefix}${selected}${val.slice(end)}`;
        } else if (format === 'upper') {
          if (selected) {
            const toggled = selected === selected.toUpperCase() ? selected.toLowerCase() : selected.toUpperCase();
            next = `${val.slice(0, start)}${toggled}${val.slice(end)}`;
          } else {
            next = val === val.toUpperCase() ? val.toLowerCase() : val.toUpperCase();
          }
        }
        return { ...r, description: next };
      })
    );
    window.setTimeout(() => el?.focus(), 0);
  };

  const manualGrossNum = useMemo(() => {
    return manualItems.reduce((acc, row) => {
      const price = Number(row.unitPrice);
      const qty = Math.max(1, Number(row.quantity) || 1);
      return acc + (Number.isFinite(price) && price > 0 ? price * qty : 0);
    }, 0);
  }, [manualItems]);

  const manualDiscountNum = useMemo(() => {
    const d = Number(manualDiscount);
    if (!Number.isFinite(d) || d <= 0) return 0;
    return Math.min(manualGrossNum, Number(d.toFixed(2)));
  }, [manualDiscount, manualGrossNum]);

  const manualTotalNum = useMemo(
    () => Number(Math.max(0, manualGrossNum - manualDiscountNum).toFixed(2)),
    [manualGrossNum, manualDiscountNum]
  );

  const manualSubtotalNum = useMemo(() => {
    const divisor = manualIgvRate > 0 ? 1 + manualIgvRate / 100 : 1;
    return Number((manualTotalNum / divisor).toFixed(2));
  }, [manualTotalNum, manualIgvRate]);

  const manualIgvNum = useMemo(
    () => Number((manualTotalNum - manualSubtotalNum).toFixed(2)),
    [manualTotalNum, manualSubtotalNum]
  );

  const computedInstallments = useMemo(() => {
    if (manualPaymentCondition !== 'credito' || manualTotalNum <= 0) return [];
    const count = Math.max(1, Math.min(6, manualCreditInstallments));
    const baseDate = new Date(`${manualIssueDate || new Date().toISOString().slice(0, 10)}T12:00:00`);
    const perCuota = Number((manualTotalNum / count).toFixed(2));
    return Array.from({ length: count }, (_, idx) => {
      const d = new Date(baseDate.getTime());
      d.setDate(d.getDate() + Math.round((manualCreditDays / count) * (idx + 1)));
      const amount =
        idx === count - 1
          ? Number((manualTotalNum - perCuota * (count - 1)).toFixed(2))
          : perCuota;
      return {
        number: idx + 1,
        amount,
        dueDate: d.toISOString().slice(0, 10),
      };
    });
  }, [manualPaymentCondition, manualTotalNum, manualCreditInstallments, manualCreditDays, manualIssueDate]);

  const effectiveDueDate = useMemo(() => {
    if (manualDueDate) return manualDueDate;
    if (manualPaymentCondition === 'credito' && computedInstallments.length > 0) {
      return computedInstallments[computedInstallments.length - 1].dueDate;
    }
    return '';
  }, [manualDueDate, manualPaymentCondition, computedInstallments]);

  const resetManualModalForm = () => {
    setLastEmittedInvoice(null);
    setManualDoc('');
    setManualName('');
    setManualAddress('');
    setManualPhone('');
    setManualCustomerEmail('');
    setManualPurchaseOrder('');
    setManualObservations('');
    setManualDiscount('');
    setManualPaymentCondition('contado');
    setManualDueDate('');
    setManualLookupBadge('');
    setCatalogSearch('');
    setManualItems([{ id: `row-${Date.now()}`, description: 'Consumo de alimentos y bebidas', quantity: 1, unitPrice: '' }]);
  };

  const filteredQuickProducts = useMemo(() => {
    const q = catalogSearch.trim().toLowerCase();
    const list = products.filter((p) => p.isAvailable !== false);
    if (!q) return list.slice(0, 6);
    return list.filter((p) => p.name.toLowerCase().includes(q)).slice(0, 8);
  }, [products, catalogSearch]);

  const inboxContacts = useMemo(() => {
    if (!isManualModalOpen) return [];
    const convs = loadWhatsAppConversations();
    const q = inboxContactSearch.trim().toLowerCase();
    return convs
      .filter((c) => {
        if ((c.channel || 'whatsapp') !== 'whatsapp') return false;
        const phone = String(c.customerPhone || '').replace(/\D/g, '');
        if (phone.length < 7) return false;
        if (!q) return true;
        return (
          String(c.customerName || '').toLowerCase().includes(q) ||
          phone.includes(q.replace(/\D/g, '') || q)
        );
      })
      .slice(0, 12);
  }, [isManualModalOpen, inboxContactSearch]);

  const previewCompanyInfo = useMemo(
    () => ({
      appName: customization?.appName || companyInfo.commercialName || 'Pizza Khalessi',
      legalName: companyInfo.legalName || companyInfo.commercialName || customization?.appName || 'Pizza Khalessi',
      commercialName: companyInfo.commercialName || customization?.appName || 'Pizza Khalessi',
      ruc: companyInfo.taxId || '',
      address: companyInfo.address || activeTenant.operations?.address || '',
      phone: companyInfo.phone || '',
      email: companyInfo.email || '',
      logoUrl: customization?.logoLight || customization?.storeHeaderLogo || '',
      primaryColor: customization?.primaryColor || '#DC2626',
    }),
    [customization, companyInfo, activeTenant]
  );

  const handleAddCatalogProductToInvoice = (prod: { id: string; name: string; price: number }) => {
    setManualItems((prev) => {
      const existingIdx = prev.findIndex((r) => r.productId === prod.id);
      if (existingIdx >= 0) {
        return prev.map((r, i) => (i === existingIdx ? { ...r, quantity: r.quantity + 1 } : r));
      }
      // Si la única fila actual es la por defecto vacía, reemplazarla
      if (
        prev.length === 1 &&
        !prev[0].productId &&
        (!prev[0].unitPrice || Number(prev[0].unitPrice) <= 0)
      ) {
        return [
          {
            id: `row-${Date.now()}`,
            productId: prod.id,
            description: prod.name,
            quantity: 1,
            unitPrice: String(prod.price),
          },
        ];
      }
      return [
        ...prev,
        {
          id: `row-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
          productId: prod.id,
          description: prod.name,
          quantity: 1,
          unitPrice: String(prod.price),
        },
      ];
    });
  };

  // Modal Envío WhatsApp
  const [waModalInvoice, setWaModalInvoice] = useState<SunatInvoiceRecord | null>(null);
  const [waTargetPhone, setWaTargetPhone] = useState('');
  const [isSendingWa, setIsSendingWa] = useState(false);

  // Config Modal
  const [isConfigOpen, setIsConfigOpen] = useState(false);
  const [factConfig, setFactConfig] = useState<FacturaloConfig>(() => getFacturaloConfig());

  // =========================================================================
  // HERRAMIENTAS FACTURALO.PE (SUNAT & FLOTA DELIVERY)
  // =========================================================================
  const [tcDate, setTcDate] = useState(() => new Date().toISOString().split('T')[0]);
  const [tcResult, setTcResult] = useState<FacturaloExchangeRateResponse | null>(null);
  const [isLoadingTc, setIsLoadingTc] = useState(false);
  const [usdAmount, setUsdAmount] = useState('100');

  const [toolDocType, setToolDocType] = useState<'ruc' | 'dni'>('ruc');
  const [toolDocValue, setToolDocValue] = useState('');
  const [toolRucResult, setToolRucResult] = useState<FacturaloRucResponse | null>(null);
  const [toolDniResult, setToolDniResult] = useState<FacturaloDniResponse | null>(null);
  const [isLoadingToolDoc, setIsLoadingToolDoc] = useState(false);

  const [plateInput, setPlateInput] = useState('');
  const [plateResult, setPlateResult] = useState<FacturaloVehiclePlateResponse | null>(null);
  const [soatResult, setSoatResult] = useState<FacturaloSoatResponse | null>(null);
  const [isLoadingFleet, setIsLoadingFleet] = useState(false);

  const [calcMode, setCalcMode] = useState<'from_total' | 'from_base'>('from_total');
  const [calcAmount, setCalcAmount] = useState('118');
  const [calcDetraccionPct, setCalcDetraccionPct] = useState<number>(0);

  // Cargar tipo de cambio automáticamente al entrar a Herramientas
  useEffect(() => {
    if (activeTab === 'herramientas' && !tcResult) {
      void handleLookupExchangeRate();
    }
  }, [activeTab]);

  // Escuchar comprobantes emitidos desde WhatsApp IA o Webhooks de Facturalo.pe
  useEffect(() => {
    const onInvoiceAdded = () => {
      setInvoices(loadSunatInvoices());
    };
    window.addEventListener('storage', onInvoiceAdded);
    return () => window.removeEventListener('storage', onInvoiceAdded);
  }, []);

  const scopedInvoices = useMemo(() => {
    return invoices.filter((inv) => {
      if (branchScope !== 'consolidated' && inv.tenantId !== activeTenant.id) return false;
      if (typeFilter !== 'all' && inv.documentType !== typeFilter) return false;
      if (statusFilter !== 'all' && inv.status !== statusFilter) return false;
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        const hay = `${inv.serieNumero} ${inv.customerDocument} ${inv.customerName} ${inv.orderNumber || ''} ${inv.customerPhone || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [invoices, branchScope, activeTenant.id, typeFilter, statusFilter, searchQuery]);

  const metrics = useMemo(() => {
    const active = scopedInvoices.filter((i) => i.status !== 'anulado' && i.documentType !== '07');
    const totalBilled = active.reduce((s, i) => s + i.total, 0);
    const totalIgv = active.reduce((s, i) => s + i.igv, 0);
    const facturasCount = active.filter((i) => i.documentType === '01').length;
    const boletasCount = active.filter((i) => i.documentType === '03').length;
    const waSentCount = scopedInvoices.filter((i) => Boolean(i.whatsappSentAt)).length;
    return { totalBilled, totalIgv, facturasCount, boletasCount, waSentCount };
  }, [scopedInvoices]);

  const igvCalc = useMemo(() => {
    const val = Math.max(0, Number(calcAmount) || 0);
    const base = calcMode === 'from_total' ? val / 1.18 : val;
    const total = calcMode === 'from_total' ? val : val * 1.18;
    const igv = total - base;
    const detraccion = total * (calcDetraccionPct / 100);
    const netoPagar = total - detraccion;
    return { base, igv, total, detraccion, netoPagar };
  }, [calcAmount, calcMode, calcDetraccionPct]);

  const webhookEndpointUrl = useMemo(() => {
    if (typeof window === 'undefined') return 'https://tu-dominio.com/api/facturalo/webhook';
    return `${window.location.origin}/api/facturalo/webhook`;
  }, []);

  const normalizePersonName = (raw?: string) =>
    String(raw || '')
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()
      .replace(/\s+/g, ' ')
      .trim();

  const namesRoughlyMatch = (a?: string, b?: string) => {
    const na = normalizePersonName(a);
    const nb = normalizePersonName(b);
    if (!na || !nb || na.length < 4 || nb.length < 4) return false;
    if (na === nb || na.includes(nb) || nb.includes(na)) return true;
    const tokensA = na.split(' ').filter((t) => t.length >= 3);
    const tokensB = nb.split(' ').filter((t) => t.length >= 3);
    if (tokensA.length < 2 || tokensB.length < 2) return false;
    const common = tokensA.filter((t) => tokensB.includes(t));
    return common.length >= 2;
  };

  const findSavedClientByDoc = (cleanDoc: string, fullNameHint?: string, phoneHint?: string) => {
    const cleanPhone9 = String(phoneHint || '').replace(/\D/g, '').slice(-9);
    const matchesPhone = (p?: string) => {
      const p9 = String(p || '').replace(/\D/g, '').slice(-9);
      return Boolean(cleanPhone9 && p9 && p9 === cleanPhone9);
    };

    type ClientCandidate = {
      priority: number; // 1 = exact doc, 2 = exact phone, 3 = fuzzy name
      name: string;
      address: string;
      phone: string;
    };

    const candidates: ClientCandidate[] = [];
    const pushIfMatched = (
      docRaw: unknown,
      phoneRaw: unknown,
      nameRaw: unknown,
      addrRaw: unknown
    ) => {
      const d = String(docRaw || '').replace(/\D/g, '');
      const p = String(phoneRaw || '').replace(/\D/g, '');
      const n = String(nameRaw || '').trim();
      const a = String(addrRaw || '').trim();
      let priority = 0;
      if (cleanDoc && d && d === cleanDoc) priority = 1;
      else if (matchesPhone(p)) priority = 2;
      else if (fullNameHint && namesRoughlyMatch(n, fullNameHint)) priority = 3;
      if (priority > 0) {
        candidates.push({ priority, name: n, address: a, phone: p });
      }
    };

    // 1. Facturas / Boletas previas
    for (const i of invoices) {
      pushIfMatched(i.customerDocument, i.customerPhone, i.customerName, i.customerAddress);
    }

    // 2. CRM Clientes
    try {
      const rawCrm = localStorage.getItem('kh_customers_crm_v1');
      if (rawCrm) {
        const list = JSON.parse(rawCrm);
        if (Array.isArray(list)) {
          for (const c of list as Array<Record<string, unknown>>) {
            pushIfMatched(
              c?.dni || c?.document || c?.ruc,
              c?.phone || c?.whatsapp,
              c?.name || c?.fullName,
              c?.address || c?.fiscalAddress
            );
          }
        }
      }
    } catch {
      // noop
    }

    // 3. Cuentas de Tienda Virtual
    try {
      const rawAccs = localStorage.getItem('kh_store_customer_accounts_v1');
      if (rawAccs) {
        const accList = JSON.parse(rawAccs);
        if (Array.isArray(accList)) {
          for (const acc of accList as Array<Record<string, unknown>>) {
            const savedAddrs = Array.isArray(acc.addresses) ? acc.addresses : [];
            const firstAddr = savedAddrs.find((x: Record<string, unknown>) => String(x?.address || '').trim());
            pushIfMatched(
              acc?.dni || acc?.document,
              acc?.phone || acc?.whatsapp,
              acc?.name || acc?.fullName,
              firstAddr?.address || acc?.address
            );
          }
        }
      }
    } catch {
      // noop
    }

    // 4. Pedidos recientes (delivery / fiscal)
    for (const o of orders) {
      pushIfMatched(
        o.invoiceDocument || o.customerDni,
        o.customerPhone,
        o.invoiceBusinessName || o.customerName,
        o.invoiceFiscalAddress || o.deliveryAddress
      );
    }

    // 5. Bandeja WhatsApp
    for (const c of inboxContacts) {
      const addr = (Array.isArray(c.savedAddresses) && c.savedAddresses[0]?.address) || '';
      pushIfMatched('', c.customerPhone, c.customerName, addr);
    }

    // Ordenar por prioridad exacta primero (documento exacto > teléfono exacto > nombre)
    candidates.sort((a, b) => a.priority - b.priority);

    const bestName = candidates.find((c) => c.name)?.name || '';
    const bestAddress = candidates.find((c) => c.address)?.address || '';
    const bestPhone = candidates.find((c) => c.phone.length >= 7)?.phone || '';

    return {
      name: bestName,
      address: bestAddress,
      phone: bestPhone,
    };
  };

  const handleLookupManualDoc = async (docOverride?: string, typeOverride?: 'boleta' | 'factura') => {
    const targetType = typeOverride || manualType;
    const clean = (docOverride ?? manualDoc).replace(/\D/g, '');
    setIsLookingUp(true);
    setManualLookupBadge('');
    try {
      const saved = findSavedClientByDoc(clean, undefined, manualPhone);
      if (targetType === 'factura') {
        if (clean.length !== 11) {
          dispatchToast('RUC Inválido', 'Ingresa 11 dígitos para consultar RUC.', 'warning');
          return;
        }
        const res = await lookupRucFacturalo(clean);
        if (res.success) {
          const resolvedName = res.razonSocial || saved.name;
          const savedByName = findSavedClientByDoc(clean, resolvedName, manualPhone);
          const resolvedDir = res.direccion || saved.address || savedByName.address;
          const resolvedPhone = saved.phone || savedByName.phone;
          setManualName(resolvedName);
          if (resolvedDir) setManualAddress(resolvedDir);
          if (!manualPhone && resolvedPhone) setManualPhone(resolvedPhone);
          setManualLookupBadge(`${res.estado || 'ACTIVO'} · ${res.condicion || 'HABIDO'}`);
          dispatchToast(
            'RUC Validado',
            `${resolvedName}${resolvedDir ? ` — ${resolvedDir}` : ''}`,
            'success'
          );
        } else if (saved.name) {
          setManualName(saved.name);
          if (saved.address) setManualAddress(saved.address);
          if (!manualPhone && saved.phone) setManualPhone(saved.phone);
          setManualLookupBadge('Historial local');
          dispatchToast('Cliente recuperado del historial', saved.name, 'info');
        } else {
          dispatchToast('Sin Resultados', res.message, 'warning');
        }
      } else {
        if (clean.length !== 8) {
          dispatchToast('DNI Inválido', 'Ingresa 8 dígitos para consultar DNI.', 'warning');
          return;
        }
        const res = await lookupDniFacturalo(clean);
        if (res.success) {
          const resolvedName = res.fullName || saved.name;
          const savedByName = findSavedClientByDoc(clean, resolvedName, manualPhone);
          const resolvedDir = res.direccion || saved.address || savedByName.address;
          const resolvedPhone = saved.phone || savedByName.phone;
          setManualName(resolvedName);
          if (resolvedDir) setManualAddress(resolvedDir);
          if (!manualPhone && resolvedPhone) setManualPhone(resolvedPhone);
          setManualLookupBadge(res.source === 'facturalo' ? 'RENIEC verificado' : 'Padrón verificado');
          dispatchToast(
            'DNI Validado',
            `${resolvedName}${resolvedDir ? ` — ${resolvedDir}` : ''}`,
            'success'
          );
        } else if (saved.name) {
          setManualName(saved.name);
          if (saved.address) setManualAddress(saved.address);
          if (!manualPhone && saved.phone) setManualPhone(saved.phone);
          setManualLookupBadge('Historial local');
          dispatchToast('Cliente recuperado del historial', saved.name, 'info');
        } else {
          dispatchToast('Sin Resultados', res.message, 'warning');
        }
      }
    } finally {
      setIsLookingUp(false);
    }
  };

  const handleEmitManual = async () => {
    const validItems = manualItems
      .map((row) => ({
        ...row,
        qty: Math.max(1, Number(row.quantity) || 1),
        price: Number(row.unitPrice),
      }))
      .filter((row) => row.description.trim() && Number.isFinite(row.price) && row.price > 0);

    const grossNum = validItems.reduce((sum, r) => sum + r.price * r.qty, 0);
    const discNum = Math.min(grossNum, Math.max(0, Number(manualDiscount) || 0));
    const totalNum = Number(Math.max(0, grossNum - discNum).toFixed(2));
    if (!manualDoc.trim() || !manualName.trim() || validItems.length === 0 || totalNum <= 0) {
      dispatchToast(
        'Datos Incompletos',
        'Completa documento, razón social/nombre y al menos un ítem con precio mayor a 0.',
        'warning'
      );
      return;
    }

    setIsEmitting(true);
    try {
      const cleanPhone = manualPhone.replace(/\D/g, '');
      const divisor = manualIgvRate > 0 ? 1 + manualIgvRate / 100 : 1;
      const calcSubtotal = Number((totalNum / divisor).toFixed(2));
      const paymentLabel =
        manualPaymentMethod === 'yape_plin'
          ? 'Yape / Plin'
          : manualPaymentMethod === 'efectivo'
            ? 'Efectivo'
            : manualPaymentMethod === 'tarjeta'
              ? 'Tarjeta'
              : 'Transferencia';
      const issueIso = manualIssueDate
        ? `${manualIssueDate}T${new Date().toISOString().slice(11)}`
        : new Date().toISOString();

      const syntheticOrder: Order = {
        id: `ord-manual-${Date.now()}`,
        orderNumber: `FAC-${Date.now().toString().slice(-5)}`,
        channel: 'pos-takeaway',
        tenantId: activeTenant.id,
        customerName: manualName.trim(),
        customerPhone: cleanPhone || '-',
        customerDni: manualDoc.trim(),
        invoiceType: manualType === 'factura' ? 'factura_ruc' : 'boleta_dni',
        invoiceDocument: manualDoc.trim(),
        invoiceBusinessName: manualName.trim(),
        invoiceFiscalAddress: manualAddress.trim(),
        paymentMethod: manualPaymentMethod,
        paymentStatus: manualPaymentCondition === 'credito' ? 'pendiente' : 'pagado',
        items: validItems.map((row, idx) => ({
          itemId: `item-${Date.now()}-${idx}`,
          productId: row.productId || `manual-concept-${idx}`,
          productName: row.description.trim(),
          productImage: '',
          subOptions: [],
          extras: [],
          unitPrice: row.price,
          quantity: row.qty,
          totalPrice: Number((row.price * row.qty).toFixed(2)),
        })),
        subtotal: calcSubtotal,
        deliveryFee: 0,
        discount: Number(discNum.toFixed(2)),
        total: totalNum,
        status: 'entregado',
        createdAt: issueIso,
        estimatedMinutes: 0,
      };

      const emission = await emitInvoiceFacturalo({
        order: syntheticOrder,
        invoiceType: manualType,
        tenant: activeTenant,
        companyInfo,
      });

      const created = appendSunatInvoiceRecord(
        syntheticOrder,
        manualType === 'factura' ? '01' : '03',
        emission,
        {
          igvRate: manualIgvRate,
          discount: discNum,
          paymentMethodLabel: paymentLabel,
          paymentCondition: manualPaymentCondition,
          issueDate: issueIso,
          dueDate: effectiveDueDate || undefined,
          installments: computedInstallments,
          customerEmail: manualCustomerEmail.trim() || undefined,
          purchaseOrder: manualPurchaseOrder.trim() || undefined,
          observations: manualObservations.trim() || undefined,
        }
      );

      let finalRecord = created;
      // Envío automático por WhatsApp si se ingresó celular y está activado
      if (manualSendWhatsApp && cleanPhone.length >= 9 && emission.success) {
        const waRes = await sendInvoiceViaWhatsApp({
          phone: cleanPhone,
          invoice: created,
          branchId: activeTenant.id,
          brandName: customization?.appName || companyInfo.commercialName,
        });
        if (waRes.ok) {
          const sentAt = new Date().toISOString();
          finalRecord = { ...created, whatsappSentAt: sentAt };
          const all = loadSunatInvoices().map((i) =>
            i.id === created.id ? { ...i, whatsappSentAt: sentAt } : i
          );
          saveSunatInvoices(all);
          dispatchToast(
            'Comprobante Emitido y Enviado',
            `${created.serieNumero} emitido y enviado por WhatsApp al ${cleanPhone}.`,
            'success'
          );
        } else {
          dispatchToast(
            'Emitido (WhatsApp Pendiente)',
            `${created.serieNumero} emitido. No se pudo enviar por WhatsApp: ${waRes.error}`,
            'warning'
          );
        }
      } else {
        dispatchToast(
          emission.success ? 'Comprobante Emitido' : 'Error SUNAT',
          emission.success
            ? `${created.serieNumero} registrado (${created.status.toUpperCase()}).`
            : emission.errorMessage || 'Error al emitir comprobante.',
          emission.success ? 'success' : 'error'
        );
      }

      setInvoices(loadSunatInvoices());
      if (emission.success) {
        setLastEmittedInvoice(finalRecord);
        setMobileModalTab('preview');
      } else {
        setIsManualModalOpen(false);
        resetManualModalForm();
      }
    } finally {
      setIsEmitting(false);
    }
  };

  const getPublicInvoiceUrl = (inv: SunatInvoiceRecord) => {
    const ref = encodeURIComponent(inv.serieNumero || inv.id);
    return `${window.location.origin}/comprobante/${ref}`;
  };

  const handleCopyPublicInvoiceUrl = async (inv: SunatInvoiceRecord) => {
    const url = getPublicInvoiceUrl(inv);
    try {
      await navigator.clipboard.writeText(url);
      dispatchToast('Enlace público copiado', `${inv.serieNumero}: ${url}`, 'success');
    } catch {
      dispatchToast('Enlace público', url, 'info');
    }
  };

  const handleOpenWhatsAppModal = (inv: SunatInvoiceRecord) => {
    setWaModalInvoice(inv);
    setWaTargetPhone(inv.customerPhone || '');
  };

  const handleSendWhatsAppInvoice = async () => {
    if (!waModalInvoice) return;
    setIsSendingWa(true);
    try {
      const res = await sendInvoiceViaWhatsApp({
        phone: waTargetPhone,
        invoice: waModalInvoice,
        branchId: waModalInvoice.tenantId || activeTenant.id,
        brandName: customization?.appName || companyInfo.commercialName,
      });
      if (res.ok) {
        const updated = invoices.map((i) =>
          i.id === waModalInvoice.id
            ? { ...i, customerPhone: waTargetPhone.replace(/\D/g, ''), whatsappSentAt: new Date().toISOString() }
            : i
        );
        saveSunatInvoices(updated);
        setInvoices(updated);
        setWaModalInvoice(null);
        dispatchToast(
          'Enviado por WhatsApp',
          `Comprobante ${waModalInvoice.serieNumero} enviado (${res.mode === 'pdf_and_text' ? 'PDF + Resumen' : 'Resumen + Enlace'}).`,
          'success'
        );
      } else {
        dispatchToast('Error WhatsApp', res.error || 'No se pudo enviar el comprobante.', 'error');
      }
    } finally {
      setIsSendingWa(false);
    }
  };

  const handleIssueCreditNote = (inv: SunatInvoiceRecord) => {
    openNoticeModal({
      title: `Emitir Nota de Crédito para ${inv.serieNumero}`,
      message: `Se enviará una Nota de Crédito Electrónica (07) vía Facturalo.pe API v3 por S/ ${inv.total.toFixed(2)} a nombre de ${inv.customerName} y el comprobante pasará a estado Anulado.`,
      tone: 'danger',
      confirmLabel: 'Emitir Nota de Crédito',
      cancelLabel: 'Cancelar',
      onConfirm: async () => {
        const ncRes = await emitCreditNoteFacturalo({
          originalInvoice: inv,
          motivo: 'Anulación de la operación',
          tipoNotaCredito: '01',
        });

        if (!ncRes.success) {
          dispatchToast('Error Nota de Crédito', ncRes.errorMessage || 'SUNAT rechazó la Nota de Crédito.', 'error');
          return;
        }

        const updated = invoices.map((item) =>
          item.id === inv.id ? { ...item, status: 'anulado' as const } : item
        );
        const creditNote: SunatInvoiceRecord = {
          id: `nc-${Date.now()}`,
          orderId: inv.orderId,
          orderNumber: inv.orderNumber,
          tenantId: inv.tenantId,
          documentType: '07',
          serieNumero: ncRes.serieNumero,
          externalId: ncRes.externalId,
          hash: ncRes.hash,
          customerDocument: inv.customerDocument,
          customerName: inv.customerName,
          customerAddress: inv.customerAddress,
          customerPhone: inv.customerPhone,
          subtotal: inv.subtotal,
          igv: inv.igv,
          total: inv.total,
          status: 'aceptado',
          pdfUrl: ncRes.pdfUrl,
          ticketPdfUrl: ncRes.ticketPdfUrl,
          xmlUrl: ncRes.xmlUrl,
          cdrUrl: ncRes.cdrUrl,
          sunatResponse: ncRes.sunatResponse,
          relatedSerieNumero: inv.serieNumero,
          voidReason: 'Anulación de operación / Nota de Crédito',
          createdAt: new Date().toISOString(),
        };
        const nextList = [creditNote, ...updated];
        saveSunatInvoices(nextList);
        setInvoices(nextList);
        dispatchToast('Nota de Crédito Emitida', `${creditNote.serieNumero} vinculada a ${inv.serieNumero}.`, 'success');
      },
    });
  };

  const handleVoidBoleta = (inv: SunatInvoiceRecord) => {
    openNoticeModal({
      title: `Anular Boleta ${inv.serieNumero} (Resumen Diario)`,
      message: `Se enviará la comunicación de baja (POST /documentos/anular) a SUNAT vía Facturalo.pe para anular la boleta ${inv.serieNumero} por S/ ${inv.total.toFixed(2)}.`,
      tone: 'danger',
      confirmLabel: 'Anular en SUNAT',
      cancelLabel: 'Cancelar',
      onConfirm: async () => {
        const voidRes = await voidBoletaFacturalo({
          invoice: inv,
          motivo: 'Anulación de operación solicitada desde ERP',
        });
        if (!voidRes.success) {
          dispatchToast('Error al Anular', voidRes.errorMessage || 'No se pudo procesar la baja.', 'error');
          return;
        }
        const updated = invoices.map((item) =>
          item.id === inv.id
            ? {
                ...item,
                status: 'anulado' as const,
                voidReason: voidRes.sunatResponse || 'Anulada vía Resumen Diario',
              }
            : item
        );
        saveSunatInvoices(updated);
        setInvoices(updated);
        dispatchToast(
          'Boleta Anulada',
          `${inv.serieNumero} marcada como ${voidRes.estado}. ${voidRes.sunatResponse || ''}`,
          'info'
        );
      },
    });
  };

  const handleSyncCloudDocuments = async () => {
    setIsSyncingCloud(true);
    try {
      const res = await listDocumentsFacturalo({ limite: 50 });
      if (!res.ok) {
        dispatchToast('Sincronización Facturalo.pe', res.message || 'No se pudieron obtener documentos.', 'warning');
        return;
      }
      const existingMap = new Map(invoices.map((i) => [i.serieNumero, i]));
      let added = 0;
      for (const doc of res.documents) {
        if (!existingMap.has(doc.serieNumero)) {
          const total = doc.total;
          const subtotal = Number((total / 1.18).toFixed(2));
          const igv = Number((total - subtotal).toFixed(2));
          const normalizedStatus: SunatInvoiceRecord['status'] = doc.estado.toUpperCase().includes('ANUL')
            ? 'anulado'
            : doc.estado.toUpperCase().includes('ACEPT')
            ? 'aceptado'
            : 'pendiente';
          existingMap.set(doc.serieNumero, {
            id: `cloud-${doc.id}`,
            tenantId: activeTenant.id,
            documentType: doc.tipoComprobante === '01' ? '01' : doc.tipoComprobante === '07' ? '07' : '03',
            serieNumero: doc.serieNumero,
            externalId: doc.id,
            customerDocument: doc.clienteDocumento,
            customerName: doc.clienteNombre,
            subtotal,
            igv,
            total,
            status: normalizedStatus,
            pdfUrl: doc.pdfUrl,
            ticketPdfUrl: doc.ticketPdfUrl,
            xmlUrl: doc.xmlUrl,
            cdrUrl: doc.cdrUrl,
            createdAt: `${doc.fechaEmision}T12:00:00.000Z`,
          });
          added++;
        }
      }
      const merged = Array.from(existingMap.values()).sort(
        (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
      );
      saveSunatInvoices(merged);
      setInvoices(merged);
      dispatchToast(
        'Sincronización Completa',
        `${res.documents.length} documentos revisados en Facturalo.pe (${added} nuevos importados).`,
        'success'
      );
    } finally {
      setIsSyncingCloud(false);
    }
  };

  const handleLookupExchangeRate = async (customDate?: string) => {
    setIsLoadingTc(true);
    try {
      const res = await lookupExchangeRateFacturalo(customDate || tcDate);
      setTcResult(res);
    } finally {
      setIsLoadingTc(false);
    }
  };

  const handleToolDocSearch = async () => {
    setIsLoadingToolDoc(true);
    setToolRucResult(null);
    setToolDniResult(null);
    try {
      if (toolDocType === 'ruc') {
        const res = await lookupRucFacturalo(toolDocValue);
        setToolRucResult(res);
        if (!res.success) dispatchToast('Consulta RUC', res.message, 'warning');
      } else {
        const res = await lookupDniFacturalo(toolDocValue);
        setToolDniResult(res);
        if (!res.success) dispatchToast('Consulta DNI', res.message, 'warning');
      }
    } finally {
      setIsLoadingToolDoc(false);
    }
  };

  const handleFleetPlateAndSoat = async () => {
    if (!plateInput.trim()) {
      dispatchToast('Placa Requerida', 'Ingresa una placa vehicular (ej. ABC123).', 'warning');
      return;
    }
    setIsLoadingFleet(true);
    setPlateResult(null);
    setSoatResult(null);
    try {
      const [pRes, sRes] = await Promise.all([
        lookupVehiclePlateFacturalo(plateInput),
        lookupVehicleSoatFacturalo(plateInput),
      ]);
      setPlateResult(pRes);
      setSoatResult(sRes);
      if (!pRes.success && !sRes.success) {
        dispatchToast('Consulta Vehicular', pRes.message, 'warning');
      }
    } finally {
      setIsLoadingFleet(false);
    }
  };

  const handleExportCsv = () => {
    const header = 'Fecha,Tipo,SerieNumero,Documento,Cliente,Telefono,Subtotal,IGV,Total,Estado,WhatsAppEnviado\n';
    const rows = scopedInvoices
      .map((i) =>
        [
          i.createdAt.split('T')[0],
          i.documentType === '01' ? 'FACTURA' : i.documentType === '07' ? 'NOTA CREDITO' : 'BOLETA',
          i.serieNumero,
          i.customerDocument,
          `"${i.customerName.replace(/"/g, '""')}"`,
          i.customerPhone || '',
          i.subtotal.toFixed(2),
          i.igv.toFixed(2),
          i.total.toFixed(2),
          i.status.toUpperCase(),
          i.whatsappSentAt ? 'SI' : 'NO',
        ].join(',')
      )
      .join('\n');

    const blob = new Blob([header + rows], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `registro-ventas-${activeTenant.id}-${new Date().toISOString().split('T')[0]}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    dispatchToast('Exportación Lista', 'Registro de ventas descargado en formato CSV.', 'success');
  };

  return (
    <div className="w-full max-w-[1500px] mx-auto space-y-5">
      {/* Header */}
      <div className="p-4 sm:p-5 rounded-3xl bg-erp-card border border-erp-border flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="w-11 h-11 rounded-2xl bg-brand-500/10 border border-brand-500/25 text-brand-600 dark:text-brand-400 flex items-center justify-center shrink-0">
            <FileCheck2 className="w-5 h-5" />
          </div>
          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <h2 className="text-lg font-black text-zinc-950 dark:text-white">
                Facturación Electrónica SUNAT · Facturalo.pe v3
              </h2>
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-500/15 text-emerald-700 dark:text-emerald-300">
                <MessageCircle className="w-3 h-3" /> Integrado con WhatsApp IA
              </span>
            </div>
            <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5">
              {branchScope === 'consolidated'
                ? 'Vista consolidada de todas las sucursales'
                : `Sucursal activa: ${activeTenant.name}`}
              {' · '}Entorno: <strong>{factConfig.environment === 'production' ? 'Producción SUNAT' : 'Demo / Sandbox'}</strong>
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          <button
            type="button"
            onClick={() => void handleSyncCloudDocuments()}
            disabled={isSyncingCloud}
            className="saas-btn-secondary px-3 py-2 text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap shrink-0"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isSyncingCloud ? 'animate-spin' : ''}`} />
            <span>Sincronizar Nube</span>
          </button>
          <button
            type="button"
            onClick={() => setIsConfigOpen(true)}
            className="saas-btn-secondary px-3 py-2 text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap shrink-0"
          >
            <Settings className="w-3.5 h-3.5" />
            <span>API v3 & Series</span>
          </button>
          <button
            type="button"
            onClick={handleExportCsv}
            className="saas-btn-secondary px-3 py-2 text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap shrink-0"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Exportar CSV</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setManualSendWhatsApp(factConfig.autoSendWhatsApp !== false);
              setIsManualModalOpen(true);
            }}
            className="saas-btn-primary px-4 py-2 text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap shrink-0"
          >
            <Plus className="w-4 h-4" />
            <span>Emitir Comprobante</span>
          </button>
        </div>
      </div>

      {/* Navigation Tabs */}
      <div className="flex items-center gap-2 border-b border-erp-border pb-2">
        <button
          type="button"
          onClick={() => setActiveTab('comprobantes')}
          className={`px-4 py-2 rounded-xl text-xs font-bold flex items-center gap-2 transition ${
            activeTab === 'comprobantes'
              ? 'saas-option-active'
              : 'text-zinc-500 hover:text-zinc-900 dark:hover:text-white'
          }`}
        >
          <Receipt className="w-3.5 h-3.5" />
          <span>Comprobantes SUNAT ({scopedInvoices.length})</span>
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('herramientas')}
          className={`px-4 py-2 rounded-xl text-xs font-bold flex items-center gap-2 transition ${
            activeTab === 'herramientas'
              ? 'saas-option-active'
              : 'text-zinc-500 hover:text-zinc-900 dark:hover:text-white'
          }`}
        >
          <Sparkles className="w-3.5 h-3.5" />
          <span>Herramientas SUNAT & Flota (RUC · TC · Placa · SOAT · IGV)</span>
        </button>
      </div>

      {activeTab === 'comprobantes' ? (
        <>
          {/* KPI Cards */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <div className="p-4 rounded-2xl bg-erp-card border border-erp-border">
              <span className="text-[11px] font-bold text-zinc-500 dark:text-zinc-400">Total Facturado</span>
              <p className="text-xl font-black text-zinc-950 dark:text-white mt-1">
                S/ {metrics.totalBilled.toFixed(2)}
              </p>
            </div>
            <div className="p-4 rounded-2xl bg-erp-card border border-erp-border">
              <span className="text-[11px] font-bold text-zinc-500 dark:text-zinc-400">IGV (18%)</span>
              <p className="text-xl font-black text-amber-600 dark:text-amber-400 mt-1">
                S/ {metrics.totalIgv.toFixed(2)}
              </p>
            </div>
            <div className="p-4 rounded-2xl bg-erp-card border border-erp-border">
              <span className="text-[11px] font-bold text-zinc-500 dark:text-zinc-400">Boletas / Facturas</span>
              <p className="text-xl font-black text-zinc-950 dark:text-white mt-1">
                {metrics.boletasCount} / {metrics.facturasCount}
              </p>
            </div>
            <div className="p-4 rounded-2xl bg-erp-card border border-erp-border">
              <span className="text-[11px] font-bold text-zinc-500 dark:text-zinc-400">Enviados por WhatsApp</span>
              <p className="text-xl font-black text-emerald-600 dark:text-emerald-400 mt-1 flex items-center gap-1.5">
                <MessageCircle className="w-4 h-4" />
                {metrics.waSentCount}
              </p>
            </div>
          </div>

          {/* Filters + Table */}
          <div className="p-4 sm:p-5 rounded-3xl bg-erp-card border border-erp-border space-y-4">
            <div className="flex flex-col md:flex-row gap-3 justify-between">
              <div className="relative flex-1 max-w-md">
                <Search className="w-4 h-4 text-zinc-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Buscar por serie, RUC, DNI, teléfono o cliente..."
                  className="w-full pl-9 pr-3 py-2 rounded-xl bg-erp-subcard border border-erp-border text-xs text-zinc-900 dark:text-white"
                />
              </div>

              <div className="flex items-center gap-2 flex-wrap">
                <select
                  value={typeFilter}
                  onChange={(e) => setTypeFilter(e.target.value as 'all' | '01' | '03' | '07')}
                  className="px-3 py-2 rounded-xl bg-erp-subcard border border-erp-border text-xs font-bold text-zinc-700 dark:text-zinc-300"
                >
                  <option value="all">Todos los tipos</option>
                  <option value="03">Boletas (03)</option>
                  <option value="01">Facturas (01)</option>
                  <option value="07">Notas de Crédito (07)</option>
                </select>
                <select
                  value={statusFilter}
                  onChange={(e) => setStatusFilter(e.target.value as 'all' | SunatInvoiceRecord['status'])}
                  className="px-3 py-2 rounded-xl bg-erp-subcard border border-erp-border text-xs font-bold text-zinc-700 dark:text-zinc-300"
                >
                  <option value="all">Todos los estados</option>
                  <option value="aceptado">Aceptados</option>
                  <option value="pendiente">Pendientes</option>
                  <option value="anulado">Anulados</option>
                </select>
              </div>
            </div>

            {scopedInvoices.length === 0 ? (
              <div className="py-14 text-center border border-dashed border-zinc-200 dark:border-zinc-800 rounded-2xl">
                <Receipt className="w-8 h-8 text-zinc-400 mx-auto mb-2 opacity-50" />
                <p className="text-sm font-bold text-zinc-600 dark:text-zinc-400">
                  No hay comprobantes registrados aún
                </p>
                <p className="text-xs text-zinc-400 mt-1">
                  Emite Boletas o Facturas desde el POS, desde WhatsApp IA o usando "Emitir Comprobante".
                </p>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="border-b border-zinc-200 dark:border-zinc-800 text-[11px] uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
                      <th className="py-2.5 px-3">Serie / Número</th>
                      <th className="py-2.5 px-3">Tipo</th>
                      <th className="py-2.5 px-3">Cliente / RUC-DNI</th>
                      <th className="py-2.5 px-3">Total</th>
                      <th className="py-2.5 px-3">Estado SUNAT</th>
                      <th className="py-2.5 px-3 text-right">Acciones</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-erp-border/80">
                    {scopedInvoices.map((inv) => (
                      <tr key={inv.id} className="hover:bg-zinc-50/80 dark:hover:bg-zinc-800/30">
                        <td className="py-3 px-3 font-black text-zinc-900 dark:text-white">
                          {inv.serieNumero}
                          {inv.relatedSerieNumero && (
                            <span className="block text-[10px] font-normal text-zinc-400">
                              Ref: {inv.relatedSerieNumero}
                            </span>
                          )}
                          {inv.whatsappSentAt && (
                            <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-emerald-600 dark:text-emerald-400 mt-0.5">
                              <MessageCircle className="w-2.5 h-2.5" /> Enviado WA
                            </span>
                          )}
                        </td>
                        <td className="py-3 px-3">
                          <span className="px-2 py-0.5 rounded-md text-[10px] font-bold bg-zinc-100 dark:bg-zinc-800 text-zinc-700 dark:text-zinc-300">
                            {inv.documentType === '01'
                              ? 'Factura'
                              : inv.documentType === '07'
                              ? 'Nota Crédito'
                              : 'Boleta'}
                          </span>
                        </td>
                        <td className="py-3 px-3">
                          <p className="font-bold text-zinc-900 dark:text-white truncate max-w-[240px]">
                            {inv.customerName}
                          </p>
                          <p className="text-[10px] text-zinc-500">
                            {inv.customerDocument}
                            {inv.customerPhone ? ` · 📱 ${inv.customerPhone}` : ''}
                          </p>
                        </td>
                        <td className="py-3 px-3 font-black text-zinc-900 dark:text-white">
                          S/ {inv.total.toFixed(2)}
                        </td>
                        <td className="py-3 px-3">
                          {inv.status === 'aceptado' ? (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-500/15 text-emerald-700 dark:text-emerald-300">
                              <CheckCircle2 className="w-3 h-3" /> Aceptado
                            </span>
                          ) : inv.status === 'anulado' ? (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-rose-500/15 text-rose-700 dark:text-rose-300">
                              <Ban className="w-3 h-3" /> Anulado
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-500/15 text-amber-700 dark:text-amber-300">
                              <AlertTriangle className="w-3 h-3" /> {inv.status}
                            </span>
                          )}
                        </td>
                        <td className="py-3 px-3 text-right">
                          <div className="inline-flex items-center gap-1.5 flex-wrap justify-end">
                            <a
                              href={getPublicInvoiceUrl(inv)}
                              target="_blank"
                              rel="noreferrer"
                              title="Abrir vista pública del comprobante"
                              className="px-2.5 py-1 rounded-lg border border-blue-500/35 bg-blue-500/10 text-blue-700 dark:text-blue-300 text-[11px] font-bold hover:bg-blue-500/20 inline-flex items-center gap-1 whitespace-nowrap shrink-0"
                            >
                              <Eye className="w-3 h-3" /> Ver
                            </a>
                            <button
                              type="button"
                              onClick={() => void handleCopyPublicInvoiceUrl(inv)}
                              title="Copiar enlace público del comprobante"
                              className="px-2.5 py-1 rounded-lg border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-zinc-700 dark:text-zinc-200 text-[11px] font-bold hover:border-zinc-400 dark:hover:border-zinc-500 inline-flex items-center gap-1 whitespace-nowrap shrink-0"
                            >
                              <Copy className="w-3 h-3" /> Copiar URL
                            </button>
                            <button
                              type="button"
                              onClick={() => handleOpenWhatsAppModal(inv)}
                              className="px-2.5 py-1 rounded-lg border border-emerald-500/35 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 text-[11px] font-bold hover:bg-emerald-500/20 inline-flex items-center gap-1 whitespace-nowrap shrink-0"
                            >
                              <MessageCircle className="w-3 h-3" /> WhatsApp
                            </button>
                            {inv.pdfUrl && (
                              <a
                                href={inv.pdfUrl}
                                target="_blank"
                                rel="noreferrer"
                                className="px-2.5 py-1 rounded-lg border border-zinc-200 dark:border-zinc-700 text-[11px] font-bold text-zinc-700 dark:text-zinc-300 hover:border-amber-500 inline-flex items-center gap-1 whitespace-nowrap shrink-0"
                              >
                                <ExternalLink className="w-3 h-3" /> PDF
                              </a>
                            )}
                            {inv.xmlUrl && (
                              <a
                                href={inv.xmlUrl}
                                target="_blank"
                                rel="noreferrer"
                                className="px-2 py-1 rounded-lg border border-zinc-200 dark:border-zinc-700 text-[10px] font-bold text-zinc-500 hover:text-zinc-900 dark:hover:text-white whitespace-nowrap shrink-0"
                              >
                                XML
                              </a>
                            )}
                            {inv.documentType === '03' && inv.status !== 'anulado' && (
                              <button
                                type="button"
                                onClick={() => handleVoidBoleta(inv)}
                                className="px-2.5 py-1 rounded-lg border border-amber-500/35 text-amber-700 dark:text-amber-400 text-[11px] font-bold hover:bg-amber-500/10 whitespace-nowrap shrink-0"
                              >
                                Anular
                              </button>
                            )}
                            {inv.documentType !== '07' && inv.status !== 'anulado' && (
                              <button
                                type="button"
                                onClick={() => handleIssueCreditNote(inv)}
                                className="px-2.5 py-1 rounded-lg border border-rose-500/30 text-rose-600 dark:text-rose-400 text-[11px] font-bold hover:bg-rose-500/10 whitespace-nowrap shrink-0"
                              >
                                Nota Crédito
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </>
      ) : (
        /* TAB: HERRAMIENTAS SUNAT & FLOTA (Facturalo.pe v3) */
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {/* 1. Tipo de Cambio SUNAT */}
          <div className="p-5 rounded-3xl bg-erp-card border border-erp-border space-y-4">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 flex items-center justify-center">
                  <DollarSign className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="text-sm font-black text-zinc-950 dark:text-white">Tipo de Cambio SUNAT</h3>
                  <p className="text-[11px] text-zinc-500">GET /consulta/tipo-cambio · Compra y venta oficial</p>
                </div>
              </div>
              <div className="flex items-center gap-1.5">
                <M3DatePicker
                  value={tcDate}
                  onChange={(val) => setTcDate(val)}
                  variant="compact"
                  ariaLabel="Fecha tipo de cambio"
                  className="inline-flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-xl bg-erp-subcard border border-erp-border text-xs text-erp-text hover:border-erp-border-strong whitespace-nowrap"
                />
                <button
                  type="button"
                  onClick={() => void handleLookupExchangeRate(tcDate)}
                  disabled={isLoadingTc}
                  className="saas-btn-primary px-3 py-1.5 text-xs font-semibold whitespace-nowrap shrink-0"
                >
                  {isLoadingTc ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : 'Consultar'}
                </button>
              </div>
            </div>

            {tcResult && (
              <div className="space-y-3">
                <div className="grid grid-cols-2 gap-3">
                  <div className="p-3.5 rounded-2xl bg-erp-subcard border border-erp-border">
                    <span className="text-[10px] font-bold uppercase text-zinc-500">Compra SUNAT</span>
                    <p className="text-2xl font-black text-zinc-950 dark:text-white mt-0.5">
                      S/ {tcResult.compra.toFixed(3)}
                    </p>
                  </div>
                  <div className="p-3.5 rounded-2xl bg-erp-subcard border border-erp-border">
                    <span className="text-[10px] font-bold uppercase text-zinc-500">Venta SUNAT</span>
                    <p className="text-2xl font-black text-emerald-600 dark:text-emerald-400 mt-0.5">
                      S/ {tcResult.venta.toFixed(3)}
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-2 p-3 rounded-2xl bg-erp-subcard border border-erp-border text-xs">
                  <span className="font-bold text-zinc-500 shrink-0">USD $</span>
                  <input
                    type="number"
                    min="0"
                    value={usdAmount}
                    onChange={(e) => setUsdAmount(e.target.value)}
                    className="w-24 px-2 py-1 rounded-lg bg-erp-card border border-erp-border font-bold"
                  />
                  <span className="text-zinc-400">=</span>
                  <span className="font-black text-zinc-950 dark:text-white">
                    S/ {((Number(usdAmount) || 0) * tcResult.venta).toFixed(2)}
                  </span>
                  <span className="text-[10px] text-zinc-400 ml-auto">{tcResult.origen}</span>
                </div>
                <p className="text-[11px] text-zinc-500">{tcResult.message}</p>
              </div>
            )}
          </div>

          {/* 2. Consulta RUC / DNI */}
          <div className="p-5 rounded-3xl bg-erp-card border border-erp-border space-y-4">
            <div className="flex items-center gap-2.5">
              <div className="w-9 h-9 rounded-xl bg-blue-500/15 text-blue-600 dark:text-blue-400 flex items-center justify-center">
                <Building2 className="w-4 h-4" />
              </div>
              <div>
                <h3 className="text-sm font-black text-zinc-950 dark:text-white">Consulta RUC / DNI en Vivo</h3>
                <p className="text-[11px] text-zinc-500">SUNAT & RENIEC · Razón social, estado y domicilio fiscal</p>
              </div>
            </div>

            <div className="flex gap-2">
              <select
                value={toolDocType}
                onChange={(e) => {
                  setToolDocType(e.target.value as 'ruc' | 'dni');
                  setToolDocValue('');
                }}
                className="px-3 py-2 rounded-xl bg-erp-subcard border border-erp-border text-xs font-bold"
              >
                <option value="ruc">RUC (11)</option>
                <option value="dni">DNI (8)</option>
              </select>
              <input
                type="text"
                maxLength={toolDocType === 'ruc' ? 11 : 8}
                value={toolDocValue}
                onChange={(e) => setToolDocValue(e.target.value.replace(/\D/g, ''))}
                placeholder={toolDocType === 'ruc' ? 'Ej. 20100070970' : 'Ej. 74214636'}
                className="flex-1 px-3 py-2 rounded-xl bg-erp-subcard border border-erp-border text-xs"
              />
              <button
                type="button"
                onClick={() => void handleToolDocSearch()}
                disabled={isLoadingToolDoc}
                className="saas-btn-primary px-4 py-2 text-xs font-semibold whitespace-nowrap shrink-0"
              >
                {isLoadingToolDoc ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : 'Validar'}
              </button>
            </div>

            {toolRucResult && toolRucResult.success && (
              <div className="p-3.5 rounded-2xl bg-erp-subcard border border-erp-border text-xs space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <p className="font-black text-zinc-950 dark:text-white">{toolRucResult.razonSocial}</p>
                  <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-500/15 text-emerald-700 dark:text-emerald-300">
                    {toolRucResult.estado} · {toolRucResult.condicion}
                  </span>
                </div>
                <p className="text-zinc-500">Dirección: {toolRucResult.direccion || '-'}</p>
                {toolRucResult.ubigeo && <p className="text-[11px] text-zinc-400">Ubigeo: {toolRucResult.ubigeo}</p>}
              </div>
            )}

            {toolDniResult && toolDniResult.success && (
              <div className="p-3.5 rounded-2xl bg-erp-subcard border border-erp-border text-xs space-y-1">
                <p className="font-black text-zinc-950 dark:text-white">{toolDniResult.fullName}</p>
                <p className="text-zinc-500">DNI: {toolDniResult.dni} · Fuente: {toolDniResult.source}</p>
              </div>
            )}
          </div>

          {/* 3. Consulta Placa & SOAT (Flota Delivery) */}
          <div className="p-5 rounded-3xl bg-erp-card border border-erp-border space-y-4">
            <div className="flex items-center gap-2.5">
              <div className="w-9 h-9 rounded-xl bg-amber-500/15 text-amber-600 dark:text-amber-400 flex items-center justify-center">
                <Car className="w-4 h-4" />
              </div>
              <div>
                <h3 className="text-sm font-black text-zinc-950 dark:text-white">Verificador de Flota Delivery (Placa & SOAT)</h3>
                <p className="text-[11px] text-zinc-500">Valida marca, modelo y vigencia SOAT de tus motorizados</p>
              </div>
            </div>

            <div className="flex gap-2">
              <input
                type="text"
                maxLength={7}
                value={plateInput}
                onChange={(e) => setPlateInput(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ''))}
                placeholder="Placa (ej. ABC123 o 12345A)"
                className="flex-1 px-3 py-2 rounded-xl bg-erp-subcard border border-erp-border text-xs font-bold uppercase"
              />
              <button
                type="button"
                onClick={() => void handleFleetPlateAndSoat()}
                disabled={isLoadingFleet}
                className="saas-btn-primary px-4 py-2 text-xs font-semibold whitespace-nowrap shrink-0 flex items-center gap-1.5"
              >
                {isLoadingFleet ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <ShieldCheck className="w-3.5 h-3.5" />}
                <span>Verificar SOAT</span>
              </button>
            </div>

            {(plateResult || soatResult) && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                {plateResult && (
                  <div className="p-3.5 rounded-2xl bg-erp-subcard border border-erp-border space-y-1">
                    <span className="text-[10px] font-bold uppercase text-zinc-500">Datos del Vehículo</span>
                    {plateResult.success ? (
                      <>
                        <p className="font-black text-zinc-950 dark:text-white">
                          {plateResult.marca} {plateResult.modelo}
                        </p>
                        <p className="text-zinc-500">Color: {plateResult.color || '-'} · Serie: {plateResult.serie || '-'}</p>
                      </>
                    ) : (
                      <p className="text-zinc-500">{plateResult.message}</p>
                    )}
                  </div>
                )}
                {soatResult && (
                  <div className="p-3.5 rounded-2xl bg-erp-subcard border border-erp-border space-y-1">
                    <span className="text-[10px] font-bold uppercase text-zinc-500">Estado SOAT</span>
                    {soatResult.success ? (
                      <>
                        <span
                          className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold ${
                            soatResult.vigente
                              ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                              : 'bg-rose-500/15 text-rose-700 dark:text-rose-300'
                          }`}
                        >
                          {soatResult.estado}
                        </span>
                        <p className="font-bold text-zinc-900 dark:text-white">{soatResult.aseguradora}</p>
                        <p className="text-[11px] text-zinc-500">
                          Vigencia: {soatResult.fechaInicio} al {soatResult.fechaFin}
                        </p>
                      </>
                    ) : (
                      <p className="text-zinc-500">{soatResult.message}</p>
                    )}
                  </div>
                )}
              </div>
            )}
          </div>

          {/* 4. Calculadora de IGV y Detracción */}
          <div className="p-5 rounded-3xl bg-erp-card border border-erp-border space-y-4">
            <div className="flex items-center gap-2.5">
              <div className="w-9 h-9 rounded-xl bg-violet-500/15 text-violet-600 dark:text-violet-400 flex items-center justify-center">
                <Calculator className="w-4 h-4" />
              </div>
              <div>
                <h3 className="text-sm font-black text-zinc-950 dark:text-white">Calculadora de IGV (18%) y Detracción</h3>
                <p className="text-[11px] text-zinc-500">Desglose exacto SUNAT para facturas y cotizaciones</p>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <select
                value={calcMode}
                onChange={(e) => setCalcMode(e.target.value as 'from_total' | 'from_base')}
                className="px-3 py-2 rounded-xl bg-erp-subcard border border-erp-border text-xs font-bold"
              >
                <option value="from_total">Monto incluye IGV</option>
                <option value="from_base">Monto es Base (sin IGV)</option>
              </select>
              <select
                value={calcDetraccionPct}
                onChange={(e) => setCalcDetraccionPct(Number(e.target.value))}
                className="px-3 py-2 rounded-xl bg-erp-subcard border border-erp-border text-xs font-bold"
              >
                <option value={0}>Sin Detracción (0%)</option>
                <option value={4}>Detracción 4%</option>
                <option value={10}>Detracción 10%</option>
                <option value={12}>Detracción 12% (Servicios)</option>
              </select>
            </div>

            <input
              type="number"
              min="0"
              step="0.01"
              value={calcAmount}
              onChange={(e) => setCalcAmount(e.target.value)}
              placeholder="Importe en Soles (S/)"
              className="w-full px-3 py-2 rounded-xl bg-erp-subcard border border-erp-border text-sm font-black text-zinc-950 dark:text-white"
            />

            <div className="grid grid-cols-3 gap-2 text-center">
              <div className="p-2.5 rounded-2xl bg-erp-subcard border border-erp-border">
                <span className="text-[10px] font-bold text-zinc-500 block">Base Imponible</span>
                <span className="text-sm font-black text-zinc-950 dark:text-white">S/ {igvCalc.base.toFixed(2)}</span>
              </div>
              <div className="p-2.5 rounded-2xl bg-erp-subcard border border-erp-border">
                <span className="text-[10px] font-bold text-zinc-500 block">IGV (18%)</span>
                <span className="text-sm font-black text-amber-600 dark:text-amber-400">S/ {igvCalc.igv.toFixed(2)}</span>
              </div>
              <div className="p-2.5 rounded-2xl bg-erp-subcard border border-erp-border">
                <span className="text-[10px] font-bold text-zinc-500 block">Total Factura</span>
                <span className="text-sm font-black text-emerald-600 dark:text-emerald-400">S/ {igvCalc.total.toFixed(2)}</span>
              </div>
            </div>
            {calcDetraccionPct > 0 && (
              <div className="flex items-center justify-between px-3 py-2 rounded-xl bg-amber-500/10 border border-amber-500/25 text-xs">
                <span className="font-bold text-amber-800 dark:text-amber-300">
                  Detracción ({calcDetraccionPct}%): S/ {igvCalc.detraccion.toFixed(2)}
                </span>
                <span className="font-black text-zinc-950 dark:text-white">
                  Neto a cobrar: S/ {igvCalc.netoPagar.toFixed(2)}
                </span>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Modal: Emisión Manual */}
      {isManualModalOpen && (
        <div
          className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-2 sm:p-3 lg:p-5"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-[96vw] xl:max-w-[1440px] max-h-[95dvh] sm:max-h-[93vh] overflow-hidden rounded-2xl sm:rounded-3xl bg-erp-card border border-erp-border shadow-2xl flex flex-col">
            {/* Header del modal (apilado limpio en móvil) */}
            <div className="px-4 sm:px-6 py-3.5 sm:py-4 border-b border-erp-border space-y-2.5 shrink-0">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0 flex-1">
                  <h3 className="text-sm sm:text-base font-black text-zinc-950 dark:text-white flex items-center gap-2 leading-tight">
                    <Receipt className="w-4 h-4 text-red-500 shrink-0" />
                    <span className="truncate">Emitir Comprobante SUNAT</span>
                  </h3>
                  <p className="text-[11px] text-zinc-500 dark:text-zinc-400 mt-0.5 leading-snug">
                    Consulta RUC/DNI, contactos de Bandeja y vista previa en vivo.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setIsManualModalOpen(false)}
                  className="p-1.5 rounded-xl text-zinc-400 hover:bg-zinc-100 dark:hover:bg-zinc-800 shrink-0"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <div className="grid grid-cols-2 gap-1 lg:hidden p-1 rounded-xl bg-zinc-100 dark:bg-zinc-900 border border-erp-border">
                <button
                  type="button"
                  onClick={() => setMobileModalTab('form')}
                  className={`py-1.5 rounded-lg text-xs font-bold whitespace-nowrap transition-colors ${
                    mobileModalTab === 'form'
                      ? 'bg-white dark:bg-zinc-800 text-zinc-900 dark:text-white shadow-sm'
                      : 'text-zinc-500'
                  }`}
                >
                  Formulario
                </button>
                <button
                  type="button"
                  onClick={() => setMobileModalTab('preview')}
                  className={`py-1.5 rounded-lg text-xs font-bold whitespace-nowrap transition-colors ${
                    mobileModalTab === 'preview'
                      ? 'bg-white dark:bg-zinc-800 text-zinc-900 dark:text-white shadow-sm'
                      : 'text-zinc-500'
                  }`}
                >
                  Vista previa
                </button>
              </div>
            </div>

            {/* Cuerpo 2 columnas: Formulario (izq) + Vista Previa en Vivo (der) */}
            <div className="flex-1 overflow-y-auto grid grid-cols-1 lg:grid-cols-12 divide-y lg:divide-y-0 lg:divide-x divide-erp-border">
              {/* Columna Izquierda: Formulario */}
              <div className={`lg:col-span-7 p-3.5 sm:p-5 space-y-3.5 sm:space-y-4 ${mobileModalTab === 'preview' ? 'hidden lg:block' : ''}`}>
                <div className="grid grid-cols-2 gap-2">
                  {(['factura', 'boleta'] as const).map((t) => (
                    <button
                      key={t}
                      type="button"
                      onClick={() => {
                        setManualType(t);
                        setManualLookupBadge('');
                      }}
                      className={`py-2.5 rounded-xl border text-xs font-black uppercase transition-colors ${
                        manualType === t
                          ? 'saas-option-active font-bold'
                          : 'saas-option font-semibold text-erp-muted'
                      }`}
                    >
                      {t === 'factura' ? 'Factura (RUC 11)' : 'Boleta (DNI 8)'}
                    </button>
                  ))}
                </div>

                {/* Bloque 1: Datos del Cliente */}
                <div className="p-3.5 rounded-2xl bg-zinc-50/80 dark:bg-zinc-900/50 border border-erp-border space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] font-bold uppercase tracking-wider text-zinc-500">
                      1. Datos del Cliente
                    </span>
                    {manualLookupBadge && (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 text-[10px] font-bold">
                        <CheckCircle2 className="w-3 h-3" />
                        {manualLookupBadge}
                      </span>
                    )}
                  </div>

                  <div className="flex gap-2">
                    <input
                      type="text"
                      maxLength={manualType === 'factura' ? 11 : 8}
                      value={manualDoc}
                      onChange={(e) => {
                        const digits = e.target.value.replace(/\D/g, '');
                        setManualDoc(digits);
                        const targetLen = manualType === 'factura' ? 11 : 8;
                        if (digits.length === targetLen && !isLookingUp) {
                          void handleLookupManualDoc(digits, manualType);
                        }
                      }}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          void handleLookupManualDoc();
                        }
                      }}
                      placeholder={
                        manualType === 'factura'
                          ? 'RUC (11 dígitos) — consulta automática'
                          : 'DNI (8 dígitos) — consulta automática'
                      }
                      className="flex-1 px-3 py-2 rounded-xl bg-white dark:bg-zinc-950 border border-erp-border text-xs font-mono text-zinc-900 dark:text-white"
                    />
                    <button
                      type="button"
                      onClick={() => void handleLookupManualDoc()}
                      disabled={isLookingUp}
                      className="saas-btn-primary px-3.5 py-2 text-xs font-semibold whitespace-nowrap shrink-0 flex items-center gap-1.5"
                    >
                      {isLookingUp ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Search className="w-3.5 h-3.5" />}
                      <span>{isLookingUp ? 'Consultando…' : 'Consultar'}</span>
                    </button>
                  </div>

                  <input
                    type="text"
                    value={manualName}
                    onChange={(e) => setManualName(e.target.value)}
                    placeholder={manualType === 'factura' ? 'Razón Social *' : 'Nombre completo *'}
                    className="w-full px-3 py-2 rounded-xl bg-white dark:bg-zinc-950 border border-erp-border text-xs font-semibold text-zinc-900 dark:text-white"
                  />

                  <input
                    type="text"
                    value={manualAddress}
                    onChange={(e) => setManualAddress(e.target.value)}
                    placeholder="Dirección fiscal / domicilio (se autocompleta si figura en SUNAT/CRM)"
                    className="w-full px-3 py-2 rounded-xl bg-white dark:bg-zinc-950 border border-erp-border text-xs text-zinc-900 dark:text-white"
                  />

                  {/* WhatsApp: 2 opciones — Agregar número o Buscar contacto en Bandeja */}
                  <div className="pt-1 space-y-2">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1.5">
                      <span className="text-[10px] font-bold uppercase tracking-wider text-zinc-500 flex items-center gap-1 whitespace-nowrap">
                        <MessageCircle className="w-3 h-3 text-emerald-500 shrink-0" />
                        WhatsApp del Cliente
                      </span>
                      <div className="grid grid-cols-2 sm:inline-flex p-0.5 rounded-lg bg-zinc-200/70 dark:bg-zinc-800">
                        <button
                          type="button"
                          onClick={() => setPhoneInputMode('manual')}
                          className={`px-2.5 py-1 sm:py-0.5 rounded-md text-[11px] sm:text-[10px] font-bold transition-colors whitespace-nowrap ${
                            phoneInputMode === 'manual'
                              ? 'bg-white dark:bg-zinc-950 text-zinc-900 dark:text-white shadow-sm'
                              : 'text-zinc-500 hover:text-zinc-800 dark:hover:text-zinc-200'
                          }`}
                        >
                          Agregar número
                        </button>
                        <button
                          type="button"
                          onClick={() => setPhoneInputMode('inbox')}
                          className={`px-2.5 py-1 sm:py-0.5 rounded-md text-[11px] sm:text-[10px] font-bold transition-colors whitespace-nowrap ${
                            phoneInputMode === 'inbox'
                              ? 'bg-white dark:bg-zinc-950 text-emerald-600 dark:text-emerald-400 shadow-sm'
                              : 'text-zinc-500 hover:text-zinc-800 dark:hover:text-zinc-200'
                          }`}
                        >
                          Buscar en Bandeja
                        </button>
                      </div>
                    </div>

                    {phoneInputMode === 'manual' ? (
                      <input
                        type="text"
                        value={manualPhone}
                        onChange={(e) => setManualPhone(e.target.value.replace(/\D/g, '').slice(0, 12))}
                        placeholder="WhatsApp cliente (ej. 999888777)"
                        className="w-full px-3 py-2 rounded-xl bg-white dark:bg-zinc-950 border border-erp-border text-xs font-mono text-zinc-900 dark:text-white"
                      />
                    ) : (
                      <div className="space-y-1.5">
                        <div className="relative">
                          <Search className="w-3.5 h-3.5 text-zinc-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                          <input
                            type="text"
                            value={inboxContactSearch}
                            onChange={(e) => setInboxContactSearch(e.target.value)}
                            placeholder="Buscar contacto en tu Bandeja por nombre o teléfono…"
                            className="w-full pl-8 pr-3 py-2 rounded-xl bg-white dark:bg-zinc-950 border border-emerald-500/40 text-xs text-zinc-900 dark:text-white"
                          />
                        </div>
                        <div className="max-h-36 overflow-y-auto rounded-xl border border-erp-border bg-white dark:bg-zinc-950 divide-y divide-erp-border">
                          {inboxContacts.length === 0 ? (
                            <div className="p-3 text-[11px] text-zinc-400 text-center">
                              No se encontraron contactos en la Bandeja con ese filtro.
                            </div>
                          ) : (
                            inboxContacts.map((conv) => {
                              const convPhone = String(conv.customerPhone || '').replace(/\D/g, '');
                              const directConvAddr =
                                (Array.isArray(conv.savedAddresses) && conv.savedAddresses[0]?.address) || '';
                              const resolvedSaved = !directConvAddr
                                ? findSavedClientByDoc('', conv.customerName, convPhone)
                                : null;
                              const convAddr = directConvAddr || resolvedSaved?.address || '';
                              const isSelected = manualPhone && convPhone.endsWith(manualPhone.slice(-9));
                              return (
                                <button
                                  key={conv.id}
                                  type="button"
                                  onClick={() => {
                                    setManualPhone(convPhone);
                                    if (!manualName.trim() && conv.customerName && !/^\+?\d+$/.test(conv.customerName)) {
                                      setManualName(conv.customerName);
                                    }
                                    if (convAddr) {
                                      setManualAddress(convAddr);
                                    }
                                    setPhoneInputMode('manual');
                                    dispatchToast(
                                      'Contacto seleccionado',
                                      `${conv.customerName} (${convPhone})${convAddr ? ` — ${convAddr}` : ''}`,
                                      'success'
                                    );
                                  }}
                                  className={`w-full px-3 py-2 text-left flex items-center justify-between gap-2 hover:bg-emerald-500/10 transition-colors ${
                                    isSelected ? 'bg-emerald-500/10' : ''
                                  }`}
                                >
                                  <div className="min-w-0">
                                    <div className="text-xs font-bold text-zinc-900 dark:text-white truncate">
                                      {conv.customerName || `+${convPhone}`}
                                    </div>
                                    <div className="text-[10px] text-zinc-500 truncate">
                                      <span className="font-mono">+{convPhone}</span>
                                      {convAddr ? ` · ${convAddr}` : ''}
                                    </div>
                                  </div>
                                  <span className="text-[10px] font-bold text-emerald-600 dark:text-emerald-400 shrink-0">
                                    Seleccionar
                                  </span>
                                </button>
                              );
                            })
                          )}
                        </div>
                      </div>
                    )}
                  </div>
                </div>

                {/* Bloque 2: Detalle del Comprobante (edición fácil) */}
                <div className="p-3.5 rounded-2xl bg-zinc-50/80 dark:bg-zinc-900/50 border border-erp-border space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-[11px] font-bold uppercase tracking-wider text-zinc-500">
                      2. Detalle del Comprobante ({manualItems.length})
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        setManualItems((prev) => [
                          ...prev,
                          {
                            id: `row-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
                            description: '',
                            quantity: 1,
                            unitPrice: '',
                          },
                        ])
                      }
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-erp-border bg-white dark:bg-zinc-950 text-[11px] font-bold text-zinc-700 dark:text-zinc-200 hover:border-red-500 whitespace-nowrap shrink-0"
                    >
                      <Plus className="w-3 h-3" /> Agregar ítem
                    </button>
                  </div>

                  {/* Acceso rápido a productos de la carta */}
                  {products.length > 0 && (
                    <div className="space-y-1.5">
                      <div className="relative">
                        <Search className="w-3.5 h-3.5 text-zinc-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                        <input
                          type="text"
                          value={catalogSearch}
                          onChange={(e) => setCatalogSearch(e.target.value)}
                          placeholder="Agregar rápido desde tu carta (busca pizza, combo, bebida…)"
                          className="w-full pl-8 pr-3 py-1.5 rounded-lg bg-white dark:bg-zinc-950 border border-erp-border text-[11px] text-zinc-900 dark:text-white"
                        />
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                        {filteredQuickProducts.map((p) => {
                          const prodPrice = Number(p.basePrice || p.sizes?.[0]?.price || 0);
                          return (
                            <button
                              key={p.id}
                              type="button"
                              onClick={() => handleAddCatalogProductToInvoice({ id: p.id, name: p.name, price: prodPrice })}
                              className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-white dark:bg-zinc-950 border border-erp-border hover:border-red-500 text-[11px] font-medium text-zinc-800 dark:text-zinc-200 transition-colors"
                            >
                              <Plus className="w-3 h-3 text-red-500 shrink-0" />
                              <span className="truncate max-w-[140px]">{p.name}</span>
                              <span className="font-mono font-bold text-zinc-500">S/{prodPrice.toFixed(2)}</span>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  {/* Encabezado de columnas de ítems */}
                  <div className="hidden sm:grid grid-cols-12 gap-2 px-2 text-[10px] font-bold uppercase tracking-wider text-zinc-400">
                    <div className="col-span-5">Descripción</div>
                    <div className="col-span-3 text-center">Cantidad</div>
                    <div className="col-span-2">P. Unit (S/)</div>
                    <div className="col-span-2 text-right">Importe</div>
                  </div>

                  {/* Filas editables con cantidad editable directamente */}
                  <div className="space-y-2">
                    {manualItems.map((row) => {
                      const rowTotal = (Number(row.unitPrice) || 0) * Math.max(1, row.quantity);
                      return (
                        <div
                          key={row.id}
                          className="grid grid-cols-12 gap-2 items-start bg-white dark:bg-zinc-950 p-2.5 rounded-xl border border-erp-border"
                        >
                          <div className="col-span-12 sm:col-span-5">
                            <div className="rounded-xl bg-white dark:bg-zinc-950 border border-erp-border focus-within:border-zinc-400 dark:focus-within:border-zinc-600 focus-within:ring-2 focus-within:ring-zinc-900/5 dark:focus-within:ring-white/10 transition-all overflow-hidden">
                              <div className="flex items-center justify-between px-2 py-1 bg-zinc-50/80 dark:bg-zinc-900/60 border-b border-erp-border/70">
                                <div className="flex items-center gap-0.5">
                                  <button
                                    type="button"
                                    title="Negrita (**texto**)"
                                    onClick={() => applyItemDescriptionFormat(row.id, 'bold')}
                                    className="p-1 rounded-md text-zinc-500 hover:text-zinc-900 dark:hover:text-white hover:bg-zinc-200/70 dark:hover:bg-zinc-800 transition-colors"
                                  >
                                    <Bold className="w-3 h-3" />
                                  </button>
                                  <button
                                    type="button"
                                    title="Cursiva (*texto*)"
                                    onClick={() => applyItemDescriptionFormat(row.id, 'italic')}
                                    className="p-1 rounded-md text-zinc-500 hover:text-zinc-900 dark:hover:text-white hover:bg-zinc-200/70 dark:hover:bg-zinc-800 transition-colors"
                                  >
                                    <Italic className="w-3 h-3" />
                                  </button>
                                  <button
                                    type="button"
                                    title="Agregar viñeta"
                                    onClick={() => applyItemDescriptionFormat(row.id, 'bullet')}
                                    className="p-1 rounded-md text-zinc-500 hover:text-zinc-900 dark:hover:text-white hover:bg-zinc-200/70 dark:hover:bg-zinc-800 transition-colors"
                                  >
                                    <List className="w-3 h-3" />
                                  </button>
                                  <span className="w-px h-3 bg-erp-border mx-0.5" />
                                  <button
                                    type="button"
                                    title="Alternar MAYÚSCULAS / minúsculas"
                                    onClick={() => applyItemDescriptionFormat(row.id, 'upper')}
                                    className="px-1.5 py-0.5 rounded-md text-[10px] font-bold text-zinc-500 hover:text-zinc-900 dark:hover:text-white hover:bg-zinc-200/70 dark:hover:bg-zinc-800 transition-colors"
                                  >
                                    Aa
                                  </button>
                                </div>
                                <span className="text-[9px] font-medium text-zinc-400 select-none">Enter = nueva línea</span>
                              </div>
                              <textarea
                                ref={(el) => {
                                  itemTextareaRefs.current[row.id] = el;
                                }}
                                rows={2}
                                value={row.description}
                                onChange={(e) => {
                                  const nextVal = e.target.value;
                                  e.target.style.height = 'auto';
                                  e.target.style.height = `${Math.min(140, Math.max(46, e.target.scrollHeight))}px`;
                                  setManualItems((prev) =>
                                    prev.map((r) => (r.id === row.id ? { ...r, description: nextVal } : r))
                                  );
                                }}
                                placeholder="Descripción del producto o servicio…"
                                className="w-full px-2.5 py-2 bg-transparent border-0 outline-none focus:outline-none focus:ring-0 text-xs font-medium text-zinc-900 dark:text-white placeholder:text-zinc-400 resize-none leading-relaxed"
                              />
                            </div>
                          </div>
                          <div className="col-span-5 sm:col-span-3 flex items-center justify-center gap-1">
                            <button
                              type="button"
                              onClick={() =>
                                setManualItems((prev) =>
                                  prev.map((r) =>
                                    r.id === row.id ? { ...r, quantity: Math.max(1, r.quantity - 1) } : r
                                  )
                                )
                              }
                              className="p-1.5 rounded-lg border border-erp-border text-zinc-500 hover:text-zinc-900 dark:hover:text-white shrink-0"
                            >
                              <Minus className="w-3 h-3" />
                            </button>
                            <input
                              type="number"
                              min="1"
                              step="1"
                              value={row.quantity}
                              onChange={(e) => {
                                const val = Math.max(1, parseInt(e.target.value, 10) || 1);
                                setManualItems((prev) =>
                                  prev.map((r) => (r.id === row.id ? { ...r, quantity: val } : r))
                                );
                              }}
                              className="w-12 text-center py-1 rounded-lg bg-erp-subcard border border-erp-border text-xs font-mono font-bold text-zinc-900 dark:text-white"
                            />
                            <button
                              type="button"
                              onClick={() =>
                                setManualItems((prev) =>
                                  prev.map((r) =>
                                    r.id === row.id ? { ...r, quantity: r.quantity + 1 } : r
                                  )
                                )
                              }
                              className="p-1.5 rounded-lg border border-erp-border text-zinc-500 hover:text-zinc-900 dark:hover:text-white shrink-0"
                            >
                              <Plus className="w-3 h-3" />
                            </button>
                          </div>
                          <div className="col-span-4 sm:col-span-2">
                            <input
                              type="number"
                              min="0"
                              step="0.1"
                              value={row.unitPrice}
                              onChange={(e) =>
                                setManualItems((prev) =>
                                  prev.map((r) => (r.id === row.id ? { ...r, unitPrice: e.target.value } : r))
                                )
                              }
                              placeholder="0.00"
                              className="w-full px-2 py-1.5 rounded-lg bg-erp-subcard border border-erp-border text-xs font-mono font-bold text-zinc-900 dark:text-white text-right"
                            />
                          </div>
                          <div className="col-span-3 sm:col-span-2 flex items-center justify-end gap-1">
                            <span className="text-xs font-mono font-black text-zinc-900 dark:text-white whitespace-nowrap">
                              S/{rowTotal.toFixed(2)}
                            </span>
                            {manualItems.length > 1 && (
                              <button
                                type="button"
                                onClick={() => setManualItems((prev) => prev.filter((r) => r.id !== row.id))}
                                title="Quitar ítem"
                                className="p-1 rounded-lg text-zinc-400 hover:text-red-500 hover:bg-red-500/10 shrink-0"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>

                {/* IGV (18% / 10% MYPE / Exonerado) + Descuento global */}
                <div className="p-3.5 rounded-2xl bg-zinc-50/80 dark:bg-zinc-900/50 border border-erp-border grid grid-cols-1 sm:grid-cols-12 gap-2.5 items-center">
                  <div className="sm:col-span-7 space-y-1">
                    <span className="text-[10px] font-bold uppercase tracking-wider text-zinc-500 block">
                      Régimen IGV
                    </span>
                    <div className="grid grid-cols-3 gap-1">
                      {(
                        [
                          { rate: 18 as const, label: 'IGV 18%' },
                          { rate: 10 as const, label: 'MYPE 10%' },
                          { rate: 0 as const, label: 'Exon. 0%' },
                        ]
                      ).map((opt) => (
                        <button
                          key={opt.rate}
                          type="button"
                          onClick={() => setManualIgvRate(opt.rate)}
                          className={`py-1.5 px-2 rounded-lg border text-[11px] font-bold transition-colors whitespace-nowrap ${
                            manualIgvRate === opt.rate
                              ? 'saas-option-active'
                              : 'bg-white dark:bg-zinc-950 border-erp-border text-zinc-600 dark:text-zinc-300'
                          }`}
                        >
                          {opt.label}
                        </button>
                      ))}
                    </div>
                  </div>
                  <div className="sm:col-span-5 space-y-1">
                    <span className="text-[10px] font-bold uppercase tracking-wider text-zinc-500 block">
                      Descuento Global (S/)
                    </span>
                    <input
                      type="number"
                      min="0"
                      step="0.5"
                      value={manualDiscount}
                      onChange={(e) => setManualDiscount(e.target.value)}
                      placeholder="0.00"
                      className="w-full px-3 py-1.5 rounded-lg bg-white dark:bg-zinc-950 border border-erp-border text-xs font-mono font-bold text-zinc-900 dark:text-white text-right"
                    />
                  </div>
                </div>

                {/* Método de pago, Condición (Contado/Crédito) y envío WhatsApp */}
                <div className="p-3.5 rounded-2xl bg-zinc-50/80 dark:bg-zinc-900/50 border border-erp-border space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-[11px] font-bold uppercase tracking-wider text-zinc-500">
                      3. Método de Pago y Condición SUNAT
                    </span>
                    <div className="inline-flex p-0.5 rounded-lg bg-zinc-200/70 dark:bg-zinc-800">
                      <button
                        type="button"
                        onClick={() => setManualPaymentCondition('contado')}
                        className={`px-2.5 py-0.5 rounded-md text-[10px] font-bold transition-colors whitespace-nowrap ${
                          manualPaymentCondition === 'contado'
                            ? 'bg-white dark:bg-zinc-950 text-zinc-900 dark:text-white shadow-sm'
                            : 'text-zinc-500'
                        }`}
                      >
                        Contado
                      </button>
                      <button
                        type="button"
                        onClick={() => setManualPaymentCondition('credito')}
                        className={`px-2.5 py-0.5 rounded-md text-[10px] font-bold transition-colors whitespace-nowrap ${
                          manualPaymentCondition === 'credito'
                            ? 'bg-white dark:bg-zinc-950 text-amber-600 dark:text-amber-400 shadow-sm'
                            : 'text-zinc-500'
                        }`}
                      >
                        Crédito (Cuotas)
                      </button>
                    </div>
                  </div>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
                    {(
                      [
                        { id: 'yape_plin', label: 'Yape / Plin' },
                        { id: 'efectivo', label: 'Efectivo' },
                        { id: 'tarjeta', label: 'Tarjeta' },
                        { id: 'transferencia', label: 'Transferencia' },
                      ] as const
                    ).map((pm) => (
                      <button
                        key={pm.id}
                        type="button"
                        onClick={() => setManualPaymentMethod(pm.id)}
                        className={`px-2.5 py-1.5 rounded-lg border text-[11px] font-bold transition-colors whitespace-nowrap ${
                          manualPaymentMethod === pm.id
                            ? 'saas-option-active'
                            : 'bg-white dark:bg-zinc-950 border-erp-border text-zinc-600 dark:text-zinc-300'
                        }`}
                      >
                        {pm.label}
                      </button>
                    ))}
                  </div>

                  {manualPaymentCondition === 'credito' && (
                    <div className="p-2.5 rounded-xl bg-amber-500/8 border border-amber-500/25 grid grid-cols-2 gap-2 text-xs">
                      <div>
                        <label className="text-[10px] font-bold uppercase text-amber-700 dark:text-amber-300 block mb-1">
                          Plazo (días)
                        </label>
                        <div className="flex gap-1">
                          {[7, 15, 30].map((d) => (
                            <button
                              key={d}
                              type="button"
                              onClick={() => setManualCreditDays(d)}
                              className={`flex-1 py-1 rounded-md border text-[11px] font-bold whitespace-nowrap ${
                                manualCreditDays === d
                                  ? 'bg-amber-500 text-white border-amber-500'
                                  : 'bg-white dark:bg-zinc-950 border-erp-border text-zinc-700 dark:text-zinc-300'
                              }`}
                            >
                              {d}d
                            </button>
                          ))}
                        </div>
                      </div>
                      <div>
                        <label className="text-[10px] font-bold uppercase text-amber-700 dark:text-amber-300 block mb-1">
                          N° de Cuotas
                        </label>
                        <div className="flex gap-1">
                          {[1, 2, 3].map((c) => (
                            <button
                              key={c}
                              type="button"
                              onClick={() => setManualCreditInstallments(c)}
                              className={`flex-1 py-1 rounded-md border text-[11px] font-bold whitespace-nowrap ${
                                manualCreditInstallments === c
                                  ? 'bg-amber-500 text-white border-amber-500'
                                  : 'bg-white dark:bg-zinc-950 border-erp-border text-zinc-700 dark:text-zinc-300'
                              }`}
                            >
                              {c}
                            </button>
                          ))}
                        </div>
                      </div>
                    </div>
                  )}

                  {/* Opciones comerciales colapsables (Correo, O/C, Fechas, Observaciones) */}
                  <div className="pt-1 border-t border-erp-border/60">
                    <button
                      type="button"
                      onClick={() => setShowCommercialOptions((v) => !v)}
                      className="w-full flex items-center justify-between text-[11px] font-bold text-zinc-600 dark:text-zinc-300 hover:text-zinc-900 dark:hover:text-white py-1"
                    >
                      <span>Opciones comerciales (Correo, O/C, Fechas, Observaciones)</span>
                      <ChevronDown
                        className={`w-3.5 h-3.5 transition-transform ${showCommercialOptions ? 'rotate-180' : ''}`}
                      />
                    </button>
                    {showCommercialOptions && (
                      <div className="pt-2 space-y-2">
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                          <input
                            type="email"
                            value={manualCustomerEmail}
                            onChange={(e) => setManualCustomerEmail(e.target.value)}
                            placeholder="Correo electrónico del cliente"
                            className="w-full px-3 py-1.5 rounded-xl bg-white dark:bg-zinc-950 border border-erp-border text-xs text-zinc-900 dark:text-white"
                          />
                          <input
                            type="text"
                            value={manualPurchaseOrder}
                            onChange={(e) => setManualPurchaseOrder(e.target.value)}
                            placeholder="N° Orden de Compra (O/C)"
                            className="w-full px-3 py-1.5 rounded-xl bg-white dark:bg-zinc-950 border border-erp-border text-xs font-mono text-zinc-900 dark:text-white"
                          />
                        </div>
                        <div className="grid grid-cols-2 gap-2">
                          <div>
                            <label className="text-[10px] font-bold text-zinc-500 block mb-0.5">Fecha emisión</label>
                            <M3DatePicker
                              value={manualIssueDate}
                              onChange={(val) => setManualIssueDate(val)}
                              variant="compact"
                              ariaLabel="Fecha emisión"
                              className="w-full inline-flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-xl bg-white dark:bg-zinc-950 border border-erp-border text-xs text-zinc-900 dark:text-white"
                            />
                          </div>
                          <div>
                            <label className="text-[10px] font-bold text-zinc-500 block mb-0.5">Fecha vencimiento</label>
                            <M3DatePicker
                              value={effectiveDueDate}
                              onChange={(val) => setManualDueDate(val)}
                              variant="compact"
                              ariaLabel="Fecha vencimiento"
                              className="w-full inline-flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-xl bg-white dark:bg-zinc-950 border border-erp-border text-xs text-zinc-900 dark:text-white"
                            />
                          </div>
                        </div>
                        <input
                          type="text"
                          value={manualObservations}
                          onChange={(e) => setManualObservations(e.target.value)}
                          placeholder="Observaciones o referencia (ej. Evento corporativo, entrega en oficina)"
                          className="w-full px-3 py-1.5 rounded-xl bg-white dark:bg-zinc-950 border border-erp-border text-xs text-zinc-900 dark:text-white"
                        />
                      </div>
                    )}
                  </div>

                  <label className="flex items-center gap-2 pt-0.5 text-xs text-zinc-700 dark:text-zinc-300 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={manualSendWhatsApp}
                      onChange={(e) => setManualSendWhatsApp(e.target.checked)}
                      className="rounded border-zinc-300"
                    />
                    <MessageCircle className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
                    <span>Enviar automáticamente por WhatsApp al emitir</span>
                  </label>
                </div>
              </div>

              {/* Columna Derecha: Vista Previa en Tiempo Real o Comprobante Emitido con QR SUNAT */}
              <div
                className={`lg:col-span-5 p-3.5 sm:p-5 bg-zinc-100/80 dark:bg-zinc-950/60 space-y-3 ${
                  mobileModalTab === 'form' ? 'hidden lg:block' : ''
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] font-extrabold uppercase tracking-wider text-zinc-500 flex items-center gap-1.5">
                    {lastEmittedInvoice ? (
                      <>
                        <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500" />
                        Comprobante emitido ({lastEmittedInvoice.serieNumero})
                      </>
                    ) : (
                      <>
                        <Eye className="w-3.5 h-3.5 text-red-500" />
                        Vista previa en tiempo real
                      </>
                    )}
                  </span>
                  <span className="text-[10px] font-semibold text-zinc-400">QR SUNAT integrado</span>
                </div>

                {lastEmittedInvoice && (
                  <div className="p-3 rounded-2xl bg-emerald-500/10 border border-emerald-500/30 flex flex-wrap items-center justify-between gap-2">
                    <div className="text-xs font-bold text-emerald-800 dark:text-emerald-300">
                      ¡{lastEmittedInvoice.serieNumero} emitido con éxito!
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5">
                      <a
                        href={getPublicInvoiceUrl(lastEmittedInvoice)}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="px-2.5 py-1.5 rounded-lg bg-zinc-900 text-white text-[11px] font-bold inline-flex items-center gap-1 whitespace-nowrap shrink-0 hover:opacity-90"
                      >
                        <Printer className="w-3 h-3" />
                        <span>Imprimir / PDF</span>
                      </a>
                      <button
                        type="button"
                        onClick={() => {
                          void navigator.clipboard.writeText(getPublicInvoiceUrl(lastEmittedInvoice));
                          dispatchToast('Enlace copiado', getPublicInvoiceUrl(lastEmittedInvoice), 'success');
                        }}
                        className="px-2.5 py-1.5 rounded-lg bg-white dark:bg-zinc-900 border border-erp-border text-[11px] font-bold text-zinc-800 dark:text-zinc-200 inline-flex items-center gap-1 whitespace-nowrap shrink-0"
                      >
                        <Copy className="w-3 h-3" />
                        <span>Copiar enlace</span>
                      </button>
                    </div>
                  </div>
                )}

                <InvoiceDocumentTemplate
                  compact
                  invoice={
                    lastEmittedInvoice
                      ? {
                          documentType: lastEmittedInvoice.documentType,
                          serieNumero: lastEmittedInvoice.serieNumero,
                          customerName: lastEmittedInvoice.customerName,
                          customerDocument: lastEmittedInvoice.customerDocument,
                          customerAddress: lastEmittedInvoice.customerAddress,
                          customerPhone: lastEmittedInvoice.customerPhone,
                          customerEmail: lastEmittedInvoice.customerEmail,
                          orderNumber: lastEmittedInvoice.orderNumber,
                          paymentMethodLabel: lastEmittedInvoice.paymentMethodLabel,
                          paymentCondition: lastEmittedInvoice.paymentCondition,
                          dueDate: lastEmittedInvoice.dueDate,
                          installments: lastEmittedInvoice.installments,
                          purchaseOrder: lastEmittedInvoice.purchaseOrder,
                          observations: lastEmittedInvoice.observations,
                          subtotal: lastEmittedInvoice.subtotal,
                          igv: lastEmittedInvoice.igv,
                          igvRate: lastEmittedInvoice.igvRate,
                          discount: lastEmittedInvoice.discount,
                          total: lastEmittedInvoice.total,
                          status: lastEmittedInvoice.status,
                          hash: lastEmittedInvoice.hash,
                          qrCode: lastEmittedInvoice.qrCode,
                          createdAt: lastEmittedInvoice.issueDate || lastEmittedInvoice.createdAt,
                        }
                      : {
                          documentType: manualType === 'factura' ? '01' : '03',
                          serieNumero: manualType === 'factura' ? 'F001-PREVIA' : 'B001-PREVIA',
                          customerName: manualName.trim() || 'Nombre o Razón Social',
                          customerDocument: manualDoc.trim() || (manualType === 'factura' ? '20000000000' : '00000000'),
                          customerAddress: manualAddress.trim(),
                          customerPhone: manualPhone.trim(),
                          customerEmail: manualCustomerEmail.trim(),
                          paymentMethodLabel:
                            manualPaymentMethod === 'yape_plin'
                              ? 'Yape / Plin'
                              : manualPaymentMethod === 'efectivo'
                                ? 'Efectivo'
                                : manualPaymentMethod === 'tarjeta'
                                  ? 'Tarjeta'
                                  : 'Transferencia',
                          paymentCondition: manualPaymentCondition,
                          dueDate: effectiveDueDate || undefined,
                          installments: computedInstallments,
                          purchaseOrder: manualPurchaseOrder.trim() || undefined,
                          observations: manualObservations.trim() || undefined,
                          subtotal: manualSubtotalNum,
                          igv: manualIgvNum,
                          igvRate: manualIgvRate,
                          discount: manualDiscountNum,
                          total: manualTotalNum,
                          status: 'borrador',
                          createdAt: manualIssueDate
                            ? `${manualIssueDate}T${new Date().toISOString().slice(11)}`
                            : new Date().toISOString(),
                        }
                  }
                  items={
                    lastEmittedInvoice?.items && lastEmittedInvoice.items.length > 0
                      ? lastEmittedInvoice.items
                      : manualItems.map((row) => {
                          const price = Number(row.unitPrice) || 0;
                          const qty = Math.max(1, Number(row.quantity) || 1);
                          return {
                            name: row.description.trim() || 'Producto / Servicio',
                            quantity: qty,
                            unitPrice: price,
                            total: Number((price * qty).toFixed(2)),
                          };
                        })
                  }
                  company={previewCompanyInfo}
                />
              </div>
            </div>

            {/* Footer fijo con acciones en una sola línea (responsive móvil) */}
            <div className="px-4 sm:px-6 py-3 sm:py-3.5 border-t border-erp-border bg-erp-card flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 sm:gap-3 shrink-0">
              <div className="flex items-center justify-between sm:justify-start gap-3 sm:gap-4 text-[11px] sm:text-xs">
                <span className="text-zinc-500 whitespace-nowrap">
                  Sub: <strong className="font-mono text-zinc-900 dark:text-white">S/ {manualSubtotalNum.toFixed(2)}</strong>
                </span>
                <span className="text-zinc-500 whitespace-nowrap">
                  IGV ({manualIgvRate}%): <strong className="font-mono text-zinc-900 dark:text-white">S/ {manualIgvNum.toFixed(2)}</strong>
                </span>
                <span className="text-zinc-900 dark:text-white font-black text-xs sm:text-sm whitespace-nowrap">
                  Total: <span className="font-mono text-emerald-600 dark:text-emerald-400">S/ {manualTotalNum.toFixed(2)}</span>
                </span>
              </div>
              <div className="grid grid-cols-2 sm:flex items-center gap-2 w-full sm:w-auto">
                {lastEmittedInvoice ? (
                  <>
                    <button
                      type="button"
                      onClick={() => resetManualModalForm()}
                      className="saas-btn-secondary px-4 py-2 text-xs font-semibold whitespace-nowrap shrink-0 text-center justify-center"
                    >
                      Emitir otro
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setIsManualModalOpen(false);
                        resetManualModalForm();
                      }}
                      className="saas-btn-primary px-5 py-2 text-xs font-semibold whitespace-nowrap shrink-0 text-center justify-center"
                    >
                      Finalizar
                    </button>
                  </>
                ) : (
                  <>
                    <button
                      type="button"
                      onClick={() => setIsManualModalOpen(false)}
                      className="saas-btn-secondary px-4 py-2 text-xs font-semibold whitespace-nowrap shrink-0 text-center justify-center"
                    >
                      Cancelar
                    </button>
                    <button
                      type="button"
                      disabled={isEmitting || manualTotalNum <= 0}
                      onClick={() => void handleEmitManual()}
                      className="saas-btn-primary px-5 py-2 text-xs font-semibold whitespace-nowrap shrink-0 flex items-center justify-center gap-1.5 disabled:opacity-50"
                    >
                      {isEmitting && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                      <span>Emitir a SUNAT</span>
                    </button>
                  </>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Modal: Enviar Comprobante por WhatsApp */}
      {waModalInvoice && (
        <div
          className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-lg rounded-3xl bg-erp-card border border-erp-border p-5 shadow-2xl space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-black text-zinc-950 dark:text-white flex items-center gap-2">
                <MessageCircle className="w-4 h-4 text-emerald-500" />
                Enviar {waModalInvoice.serieNumero} por WhatsApp
              </h3>
              <button
                type="button"
                onClick={() => setWaModalInvoice(null)}
                className="p-1.5 rounded-xl text-zinc-400 hover:bg-zinc-100 dark:hover:bg-zinc-800"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-3 rounded-2xl bg-erp-subcard border border-erp-border text-xs space-y-1">
              <p className="font-bold text-zinc-900 dark:text-white">{waModalInvoice.customerName}</p>
              <p className="text-zinc-500">
                Doc: {waModalInvoice.customerDocument} · Total: <strong>S/ {waModalInvoice.total.toFixed(2)}</strong>
              </p>
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-bold text-zinc-600 dark:text-zinc-400 block">
                Número de WhatsApp del cliente (Perú 9 dígitos o código de país)
              </label>
              <input
                type="text"
                value={waTargetPhone}
                onChange={(e) => setWaTargetPhone(e.target.value.replace(/\D/g, '').slice(0, 15))}
                placeholder="Ej. 999888777 o 51999888777"
                className="w-full px-3 py-2.5 rounded-xl bg-erp-subcard border border-erp-border text-sm font-bold text-zinc-900 dark:text-white"
              />
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setWaModalInvoice(null)}
                className="saas-btn-secondary px-4 py-2 text-xs font-semibold whitespace-nowrap shrink-0"
              >
                Cancelar
              </button>
              <button
                type="button"
                disabled={isSendingWa || waTargetPhone.replace(/\D/g, '').length < 9}
                onClick={() => void handleSendWhatsAppInvoice()}
                className="saas-btn-primary px-4 py-2 text-xs font-semibold whitespace-nowrap shrink-0 flex items-center gap-1.5"
              >
                {isSendingWa ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Send className="w-3.5 h-3.5" />}
                <span>Enviar PDF por WhatsApp</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal: Config Series & API v3 */}
      {isConfigOpen && (
        <div
          className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-lg rounded-3xl bg-erp-card border border-erp-border p-5 shadow-2xl space-y-4 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-black text-zinc-950 dark:text-white">
                Configuración Facturalo.pe API v3 & WhatsApp
              </h3>
              <button
                type="button"
                onClick={() => setIsConfigOpen(false)}
                className="p-1.5 rounded-xl text-zinc-400 hover:bg-zinc-100 dark:hover:bg-zinc-800"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-3 text-xs">
              <div>
                <label className="font-bold text-zinc-600 dark:text-zinc-400 block mb-1">Entorno</label>
                <select
                  value={factConfig.environment}
                  onChange={(e) =>
                    setFactConfig((prev) => ({
                      ...prev,
                      environment: e.target.value as 'demo' | 'production',
                    }))
                  }
                  className="w-full px-3 py-2 rounded-xl bg-erp-subcard border border-erp-border font-bold"
                >
                  <option value="demo">Demo / Sandbox (sk_test_...)</option>
                  <option value="production">Producción SUNAT (sk_live_...)</option>
                </select>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="font-bold text-zinc-600 dark:text-zinc-400 block mb-1">Serie Boleta</label>
                  <input
                    type="text"
                    value={factConfig.defaultSeriesBoleta || 'B001'}
                    onChange={(e) =>
                      setFactConfig((prev) => ({ ...prev, defaultSeriesBoleta: e.target.value.toUpperCase() }))
                    }
                    className="w-full px-3 py-2 rounded-xl bg-erp-subcard border border-erp-border font-bold"
                  />
                </div>
                <div>
                  <label className="font-bold text-zinc-600 dark:text-zinc-400 block mb-1">Serie Factura</label>
                  <input
                    type="text"
                    value={factConfig.defaultSeriesFactura || 'F001'}
                    onChange={(e) =>
                      setFactConfig((prev) => ({ ...prev, defaultSeriesFactura: e.target.value.toUpperCase() }))
                    }
                    className="w-full px-3 py-2 rounded-xl bg-erp-subcard border border-erp-border font-bold"
                  />
                </div>
                <div>
                  <label className="font-bold text-zinc-600 dark:text-zinc-400 block mb-1">Serie NC Boleta</label>
                  <input
                    type="text"
                    value={factConfig.defaultSeriesNotaCreditoBoleta || 'BC01'}
                    onChange={(e) =>
                      setFactConfig((prev) => ({
                        ...prev,
                        defaultSeriesNotaCreditoBoleta: e.target.value.toUpperCase(),
                      }))
                    }
                    className="w-full px-3 py-2 rounded-xl bg-erp-subcard border border-erp-border font-bold"
                  />
                </div>
                <div>
                  <label className="font-bold text-zinc-600 dark:text-zinc-400 block mb-1">Serie NC Factura</label>
                  <input
                    type="text"
                    value={factConfig.defaultSeriesNotaCreditoFactura || 'FC01'}
                    onChange={(e) =>
                      setFactConfig((prev) => ({
                        ...prev,
                        defaultSeriesNotaCreditoFactura: e.target.value.toUpperCase(),
                      }))
                    }
                    className="w-full px-3 py-2 rounded-xl bg-erp-subcard border border-erp-border font-bold"
                  />
                </div>
              </div>

              <div>
                <label className="font-bold text-zinc-600 dark:text-zinc-400 block mb-1">
                  Token API ({factConfig.environment === 'production' ? 'Live sk_live_...' : 'Test sk_test_...'})
                </label>
                <input
                  type="password"
                  value={
                    factConfig.environment === 'production'
                      ? factConfig.liveSecretKey || ''
                      : factConfig.testSecretKey || ''
                  }
                  onChange={(e) => {
                    const val = e.target.value;
                    setFactConfig((prev) =>
                      prev.environment === 'production'
                        ? { ...prev, liveSecretKey: val }
                        : { ...prev, testSecretKey: val }
                    );
                  }}
                  placeholder="sk_test_... / sk_live_..."
                  className="w-full px-3 py-2 rounded-xl bg-erp-subcard border border-erp-border"
                />
              </div>

              <div className="p-3 rounded-2xl bg-erp-subcard border border-erp-border space-y-2">
                <label className="font-bold text-zinc-700 dark:text-zinc-300 block">
                  Webhook de Estados SUNAT (opcional)
                </label>
                <div className="flex items-center gap-1.5">
                  <input
                    type="text"
                    readOnly
                    value={webhookEndpointUrl}
                    className="flex-1 px-2.5 py-1.5 rounded-lg bg-erp-card border border-erp-border text-[11px] font-mono"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      void navigator.clipboard?.writeText(webhookEndpointUrl);
                      dispatchToast('URL Copiada', 'Pega esta URL en Webhooks de tu panel Facturalo.pe.', 'info');
                    }}
                    className="saas-btn-secondary px-2.5 py-1.5 text-[11px] font-bold whitespace-nowrap shrink-0 flex items-center gap-1"
                  >
                    <Copy className="w-3 h-3" /> Copiar
                  </button>
                </div>
                <input
                  type="password"
                  value={factConfig.webhookSecret || ''}
                  onChange={(e) => setFactConfig((prev) => ({ ...prev, webhookSecret: e.target.value }))}
                  placeholder="Webhook Secret (X-Facturalo-Firma HMAC-SHA256)"
                  className="w-full px-3 py-1.5 rounded-lg bg-erp-card border border-erp-border text-xs"
                />
              </div>

              <label className="flex items-center gap-2 p-3 rounded-2xl bg-emerald-500/10 border border-emerald-500/25 cursor-pointer">
                <input
                  type="checkbox"
                  checked={factConfig.autoSendWhatsApp !== false}
                  onChange={(e) => setFactConfig((prev) => ({ ...prev, autoSendWhatsApp: e.target.checked }))}
                  className="rounded border-emerald-400"
                />
                <span className="text-xs font-bold text-emerald-800 dark:text-emerald-300">
                  Activar envío automático de comprobantes PDF por WhatsApp (y habilitar emisión en el Agente IA)
                </span>
              </label>
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setIsConfigOpen(false)}
                className="saas-btn-secondary px-4 py-2 text-xs font-semibold whitespace-nowrap shrink-0"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={() => {
                  saveFacturaloConfig(factConfig);
                  setIsConfigOpen(false);
                  dispatchToast(
                    'Configuración Guardada',
                    'Credenciales Facturalo.pe v3 guardadas. Sincroniza el módulo WhatsApp para que el Agente IA use las nuevas llaves.',
                    'success'
                  );
                }}
                className="saas-btn-primary px-4 py-2 text-xs font-semibold whitespace-nowrap shrink-0"
              >
                Guardar Cambios
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
