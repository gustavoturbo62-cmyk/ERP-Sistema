import React, { useEffect, useState } from 'react';
import {
  CheckCircle2,
  Clock,
  Copy,
  Download,
  FileCode2,
  FileText,
  Printer,
  ShieldCheck,
  XCircle,
  AlertTriangle,
} from 'lucide-react';
import { SunatInvoiceRecord } from '../../types/catalog';
import { loadSunatInvoices } from '../../utils/posOperations';

interface PublicInvoiceItem {
  name: string;
  quantity: number;
  unitPrice: number;
  total: number;
  notes?: string;
}

interface PublicCompanyInfo {
  appName: string;
  legalName: string;
  commercialName: string;
  ruc: string;
  address: string;
  phone: string;
  email: string;
  logoUrl: string;
  primaryColor: string;
}

interface PublicInvoiceViewProps {
  invoiceRef: string;
}

export const PublicInvoiceView: React.FC<PublicInvoiceViewProps> = ({ invoiceRef }) => {
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [invoice, setInvoice] = useState<SunatInvoiceRecord | null>(null);
  const [items, setItems] = useState<PublicInvoiceItem[]>([]);
  const [company, setCompany] = useState<PublicCompanyInfo>({
    appName: 'Pizza Khalessi',
    legalName: 'Pizza Khalessi',
    commercialName: 'Pizza Khalessi',
    ruc: '',
    address: '',
    phone: '',
    email: '',
    logoUrl: '',
    primaryColor: '#DC2626',
  });
  const [copiedUrl, setCopiedUrl] = useState(false);

  useEffect(() => {
    let cancelled = false;
    const load = async () => {
      setLoading(true);
      setError('');
      const cleanRef = decodeURIComponent(String(invoiceRef || '')).trim();
      if (!cleanRef) {
        setError('Referencia de comprobante inválida.');
        setLoading(false);
        return;
      }

      try {
        const resp = await fetch(`/api/invoice-public.php?ref=${encodeURIComponent(cleanRef)}`, {
          cache: 'no-store',
        });
        if (resp.ok) {
          const data = await resp.json().catch(() => null);
          if (!cancelled && data?.ok && data.invoice) {
            setInvoice(data.invoice as SunatInvoiceRecord);
            setItems(Array.isArray(data.items) ? data.items : []);
            if (data.company) {
              setCompany((prev) => ({ ...prev, ...data.company }));
            }
            setLoading(false);
            return;
          }
        }
      } catch {
        // Fallback a localStorage en modo local / desarrollo
      }

      const localList = loadSunatInvoices();
      const needle = cleanRef.toLowerCase();
      const localMatch = localList.find(
        (i) => i.serieNumero.toLowerCase() === needle || i.id.toLowerCase() === needle
      );
      if (!cancelled) {
        if (localMatch) {
          setInvoice(localMatch);
          try {
            const rawSettings = localStorage.getItem('gastro_erp_settings_v3');
            if (rawSettings) {
              const s = JSON.parse(rawSettings);
              const cp = s?.companyProfile || {};
              const cust = s?.customization || {};
              setCompany((prev) => ({
                ...prev,
                appName: cust.appName || cp.commercialName || prev.appName,
                legalName: cp.legalName || cp.businessName || cust.appName || prev.legalName,
                commercialName: cp.commercialName || cust.appName || prev.commercialName,
                ruc: cp.ruc || cp.taxId || '',
                address: cp.fiscalAddress || cp.address || '',
                phone: cp.phone || '',
                email: cp.email || '',
                logoUrl: cust.logoUrl || cp.logoUrl || '',
                primaryColor: cust.primaryColor || '#DC2626',
              }));
            }
          } catch {
            // noop
          }
        } else {
          setError('No se encontró el comprobante electrónico solicitado.');
        }
        setLoading(false);
      }
    };
    void load();
    return () => {
      cancelled = true;
    };
  }, [invoiceRef]);

  const handleCopyLink = async () => {
    try {
      await navigator.clipboard.writeText(window.location.href);
      setCopiedUrl(true);
      setTimeout(() => setCopiedUrl(false), 2500);
    } catch {
      // noop
    }
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-zinc-50 flex items-center justify-center p-6">
        <div className="text-center space-y-3">
          <div className="w-10 h-10 mx-auto rounded-full border-2 border-zinc-300 border-t-red-600 animate-spin" />
          <p className="text-sm font-medium text-zinc-600">Cargando comprobante electrónico…</p>
        </div>
      </div>
    );
  }

  if (error || !invoice) {
    return (
      <div className="min-h-screen bg-zinc-50 flex items-center justify-center p-6">
        <div className="max-w-md w-full bg-white rounded-2xl border border-zinc-200 shadow-sm p-8 text-center space-y-4">
          <div className="w-12 h-12 mx-auto rounded-full bg-red-50 text-red-600 flex items-center justify-center">
            <FileText className="w-6 h-6" />
          </div>
          <h1 className="text-lg font-bold text-zinc-900">Comprobante no disponible</h1>
          <p className="text-sm text-zinc-500">{error || 'El enlace no corresponde a ningún comprobante emitido.'}</p>
          <a
            href="/"
            className="inline-flex items-center justify-center px-4 py-2 rounded-xl bg-zinc-900 text-white text-sm font-semibold hover:bg-zinc-800 transition-colors"
          >
            Volver al inicio
          </a>
        </div>
      </div>
    );
  }

  const docTitle =
    invoice.documentType === '01'
      ? 'FACTURA ELECTRÓNICA'
      : invoice.documentType === '07'
        ? 'NOTA DE CRÉDITO ELECTRÓNICA'
        : 'BOLETA DE VENTA ELECTRÓNICA';

  const officialPdfUrl =
    invoice.pdfUrl && /^https?:\/\//i.test(invoice.pdfUrl) && !invoice.pdfUrl.includes('docs.facturalo.pe/demo-')
      ? invoice.pdfUrl
      : invoice.ticketPdfUrl &&
          /^https?:\/\//i.test(invoice.ticketPdfUrl) &&
          !invoice.ticketPdfUrl.includes('docs.facturalo.pe/demo-')
        ? invoice.ticketPdfUrl
        : '';

  const officialXmlUrl =
    invoice.xmlUrl && /^https?:\/\//i.test(invoice.xmlUrl) && !invoice.xmlUrl.includes('docs.facturalo.pe/demo-')
      ? invoice.xmlUrl
      : '';

  const statusMeta =
    invoice.status === 'aceptado'
      ? { label: 'Aceptado por SUNAT', cls: 'bg-emerald-50 text-emerald-700 border-emerald-200', Icon: CheckCircle2 }
      : invoice.status === 'anulado'
        ? { label: 'Anulado / Nota de Crédito', cls: 'bg-red-50 text-red-700 border-red-200', Icon: XCircle }
        : invoice.status === 'observado'
          ? { label: 'Observado', cls: 'bg-amber-50 text-amber-700 border-amber-200', Icon: AlertTriangle }
          : { label: 'Pendiente de envío SUNAT', cls: 'bg-amber-50 text-amber-700 border-amber-200', Icon: Clock };

  const StatusIcon = statusMeta.Icon;
  const formattedDate = (() => {
    try {
      return new Date(invoice.createdAt).toLocaleString('es-PE', {
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
        hour: '2-digit',
        minute: '2-digit',
      });
    } catch {
      return invoice.createdAt;
    }
  })();

  const displayItems: PublicInvoiceItem[] =
    items.length > 0
      ? items
      : [
          {
            name: invoice.orderNumber
              ? `Consumo de restaurante — Pedido #${invoice.orderNumber}`
              : 'Consumo / Servicio de restaurante',
            quantity: 1,
            unitPrice: Number(invoice.total || 0),
            total: Number(invoice.total || 0),
          },
        ];

  return (
    <div className="min-h-screen bg-zinc-100 py-6 px-3 sm:px-6 print:bg-white print:p-0">
      {/* Barra de acciones superior (oculta al imprimir) */}
      <div className="max-w-3xl mx-auto mb-4 flex flex-wrap items-center justify-between gap-2 print:hidden">
        <div className="flex items-center gap-2 text-xs font-semibold text-zinc-600">
          <ShieldCheck className="w-4 h-4 text-emerald-600" />
          <span>Comprobante Electrónico Oficial · Vista Pública</span>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => void handleCopyLink()}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white border border-zinc-200 text-zinc-700 hover:bg-zinc-50 text-xs font-semibold shadow-sm whitespace-nowrap"
          >
            {copiedUrl ? <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
            {copiedUrl ? 'Enlace copiado' : 'Copiar URL'}
          </button>
          {officialPdfUrl && (
            <a
              href={officialPdfUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white border border-zinc-200 text-zinc-700 hover:bg-zinc-50 text-xs font-semibold shadow-sm whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5" />
              PDF SUNAT
            </a>
          )}
          {officialXmlUrl && (
            <a
              href={officialXmlUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white border border-zinc-200 text-zinc-700 hover:bg-zinc-50 text-xs font-semibold shadow-sm whitespace-nowrap"
            >
              <FileCode2 className="w-3.5 h-3.5" />
              XML
            </a>
          )}
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-white text-xs font-semibold shadow-sm hover:opacity-95 whitespace-nowrap"
            style={{ backgroundColor: company.primaryColor || '#DC2626' }}
          >
            <Printer className="w-3.5 h-3.5" />
            Imprimir / Guardar PDF
          </button>
        </div>
      </div>

      {/* Documento principal */}
      <div className="max-w-3xl mx-auto bg-white rounded-2xl border border-zinc-200 shadow-sm overflow-hidden print:border-0 print:shadow-none print:rounded-none">
        {/* Encabezado emisor + recuadro SUNAT */}
        <div className="p-6 sm:p-8 border-b border-zinc-200 flex flex-col sm:flex-row items-start justify-between gap-6">
          <div className="flex items-start gap-4 min-w-0">
            {company.logoUrl && (
              <img
                src={company.logoUrl}
                alt={company.commercialName || company.appName}
                className="w-16 h-16 rounded-xl object-contain border border-zinc-200 bg-white p-1 shrink-0"
              />
            )}
            <div className="space-y-1 min-w-0">
              <h1 className="text-lg sm:text-xl font-extrabold text-zinc-900 tracking-tight">
                {company.legalName || company.commercialName || company.appName}
              </h1>
              {company.commercialName && company.commercialName !== company.legalName && (
                <p className="text-xs font-semibold text-zinc-600">{company.commercialName}</p>
              )}
              {company.address && <p className="text-xs text-zinc-500">{company.address}</p>}
              <div className="flex flex-wrap gap-x-3 gap-y-0.5 text-xs text-zinc-500">
                {company.phone && <span>Tel: {company.phone}</span>}
                {company.email && <span>{company.email}</span>}
              </div>
            </div>
          </div>

          <div className="w-full sm:w-64 shrink-0 rounded-xl border-2 border-zinc-900 p-4 text-center space-y-1">
            {company.ruc && (
              <div className="text-xs font-bold text-zinc-800 tracking-wide">R.U.C. {company.ruc}</div>
            )}
            <div
              className="text-xs font-extrabold uppercase py-1 px-2 rounded text-white"
              style={{ backgroundColor: company.primaryColor || '#DC2626' }}
            >
              {docTitle}
            </div>
            <div className="text-base font-black font-mono text-zinc-900 pt-0.5">{invoice.serieNumero}</div>
          </div>
        </div>

        {/* Datos del cliente y fecha */}
        <div className="p-6 sm:p-8 bg-zinc-50/70 border-b border-zinc-200 grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
          <div className="space-y-1.5">
            <div>
              <span className="font-semibold text-zinc-500">Cliente / Razón Social:</span>
              <p className="font-bold text-zinc-900 text-sm">{invoice.customerName || 'CLIENTES VARIOS'}</p>
            </div>
            <div>
              <span className="font-semibold text-zinc-500">
                {invoice.customerDocument?.length === 11 ? 'RUC:' : 'DNI / Documento:'}
              </span>{' '}
              <span className="font-mono font-semibold text-zinc-800">{invoice.customerDocument || '—'}</span>
            </div>
            {invoice.customerAddress && (
              <div>
                <span className="font-semibold text-zinc-500">Dirección:</span>{' '}
                <span className="text-zinc-800">{invoice.customerAddress}</span>
              </div>
            )}
          </div>
          <div className="space-y-1.5 sm:text-right">
            <div>
              <span className="font-semibold text-zinc-500">Fecha de Emisión:</span>{' '}
              <span className="font-semibold text-zinc-900">{formattedDate}</span>
            </div>
            <div>
              <span className="font-semibold text-zinc-500">Moneda:</span>{' '}
              <span className="font-semibold text-zinc-900">SOLES (PEN)</span>
            </div>
            {invoice.orderNumber && (
              <div>
                <span className="font-semibold text-zinc-500">Pedido vinculado:</span>{' '}
                <span className="font-mono font-semibold text-zinc-900">#{invoice.orderNumber}</span>
              </div>
            )}
            <div className="pt-1 flex sm:justify-end">
              <span
                className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full border text-[11px] font-bold ${statusMeta.cls}`}
              >
                <StatusIcon className="w-3.5 h-3.5" />
                {statusMeta.label}
              </span>
            </div>
          </div>
        </div>

        {/* Detalle de ítems */}
        <div className="p-6 sm:p-8">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b-2 border-zinc-200 text-[11px] font-bold uppercase tracking-wider text-zinc-500">
                  <th className="py-2 pr-3">Cant.</th>
                  <th className="py-2 px-3">Descripción</th>
                  <th className="py-2 px-3 text-right">P. Unit.</th>
                  <th className="py-2 pl-3 text-right">Importe</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-100 text-xs sm:text-sm">
                {displayItems.map((it, idx) => (
                  <tr key={idx}>
                    <td className="py-3 pr-3 font-mono font-semibold text-zinc-700 align-top">
                      {it.quantity}
                    </td>
                    <td className="py-3 px-3 text-zinc-900 font-medium">
                      <div>{it.name}</div>
                      {it.notes && <div className="text-[11px] text-zinc-500 mt-0.5">{it.notes}</div>}
                    </td>
                    <td className="py-3 px-3 text-right font-mono text-zinc-700 whitespace-nowrap align-top">
                      S/ {Number(it.unitPrice || 0).toFixed(2)}
                    </td>
                    <td className="py-3 pl-3 text-right font-mono font-bold text-zinc-900 whitespace-nowrap align-top">
                      S/ {Number(it.total || 0).toFixed(2)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* Totales */}
          <div className="mt-6 pt-5 border-t border-zinc-200 flex flex-col sm:flex-row items-start sm:items-end justify-between gap-6">
            <div className="text-[11px] text-zinc-500 space-y-1 max-w-sm">
              {invoice.hash && (
                <p className="font-mono break-all">
                  <span className="font-semibold text-zinc-700">Hash SUNAT:</span> {invoice.hash}
                </p>
              )}
              {invoice.relatedSerieNumero && (
                <p>
                  <span className="font-semibold text-zinc-700">Doc. modificado:</span> {invoice.relatedSerieNumero}
                </p>
              )}
              <p>
                Representación impresa de la {docTitle.toLowerCase()}. Puede consultar la validez de este comprobante
                en el portal oficial de SUNAT.
              </p>
            </div>

            <div className="w-full sm:w-64 space-y-2 text-xs sm:text-sm">
              <div className="flex items-center justify-between text-zinc-600">
                <span>Op. Gravada (Subtotal)</span>
                <span className="font-mono font-semibold">S/ {Number(invoice.subtotal || 0).toFixed(2)}</span>
              </div>
              <div className="flex items-center justify-between text-zinc-600">
                <span>I.G.V. (18%)</span>
                <span className="font-mono font-semibold">S/ {Number(invoice.igv || 0).toFixed(2)}</span>
              </div>
              <div className="pt-2 border-t-2 border-zinc-900 flex items-center justify-between text-base font-black text-zinc-900">
                <span>TOTAL A PAGAR</span>
                <span className="font-mono">S/ {Number(invoice.total || 0).toFixed(2)}</span>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
