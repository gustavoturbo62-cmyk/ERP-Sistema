import React, { useEffect, useState } from 'react';
import {
  CheckCircle2,
  Copy,
  Download,
  FileCode2,
  FileText,
  Printer,
  ShieldCheck,
} from 'lucide-react';
import { SunatInvoiceRecord } from '../../types/catalog';
import { loadSunatInvoices } from '../../utils/posOperations';
import {
  InvoiceDocumentTemplate,
  InvoiceTemplateCompany,
  InvoiceTemplateItem,
} from './InvoiceDocumentTemplate';

interface PublicInvoiceViewProps {
  invoiceRef: string;
}

export const PublicInvoiceView: React.FC<PublicInvoiceViewProps> = ({ invoiceRef }) => {
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [invoice, setInvoice] = useState<SunatInvoiceRecord | null>(null);
  const [items, setItems] = useState<InvoiceTemplateItem[]>([]);
  const [company, setCompany] = useState<InvoiceTemplateCompany>({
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
              const cp = s?.companyInfo || s?.companyProfile || {};
              const cust = s?.customization || {};
              const tenants = Array.isArray(s?.tenants) ? s.tenants : [];
              const matchedTenant =
                tenants.find((t: Record<string, unknown>) => t?.id === localMatch.tenantId) || tenants[0] || {};
              const tenantOps = (matchedTenant?.operations || {}) as Record<string, unknown>;
              setCompany((prev) => ({
                ...prev,
                appName: cust.appName || cp.commercialName || cp.legalName || prev.appName,
                legalName: cp.legalName || cp.businessName || cp.commercialName || cust.appName || prev.legalName,
                commercialName: cp.commercialName || cust.appName || prev.commercialName,
                ruc: cp.taxId || cp.ruc || '',
                address: cp.address || cp.fiscalAddress || String(tenantOps.address || ''),
                phone: cp.phone || String(tenantOps.phone || ''),
                email: cp.email || '',
                logoUrl:
                  cust.logoLight ||
                  cust.logoDark ||
                  cust.storeHeaderLogo ||
                  cust.favicon ||
                  cust.logoUrl ||
                  cp.logoUrl ||
                  '',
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
      <div className="min-h-screen bg-zinc-100 flex items-center justify-center p-6">
        <div className="text-center space-y-3">
          <div className="w-10 h-10 mx-auto rounded-full border-2 border-zinc-300 border-t-red-600 animate-spin" />
          <p className="text-sm font-medium text-zinc-600">Cargando comprobante electrónico…</p>
        </div>
      </div>
    );
  }

  if (error || !invoice) {
    return (
      <div className="min-h-screen bg-zinc-100 flex items-center justify-center p-6">
        <div className="max-w-md w-full bg-white rounded-3xl border border-zinc-200 shadow-sm p-8 text-center space-y-4">
          <div className="w-12 h-12 mx-auto rounded-2xl bg-red-50 text-red-600 flex items-center justify-center">
            <FileText className="w-6 h-6" />
          </div>
          <h1 className="text-lg font-black text-zinc-900">Comprobante no disponible</h1>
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

  return (
    <div className="min-h-screen bg-zinc-100 py-6 px-3 sm:px-6 print:bg-white print:p-0">
      {/* Barra de acciones superior (oculta al imprimir) */}
      <div className="max-w-3xl mx-auto mb-4 flex flex-wrap items-center justify-between gap-2 print:hidden">
        <div className="flex items-center gap-2 text-xs font-bold text-zinc-600">
          <ShieldCheck className="w-4 h-4 text-emerald-600" />
          <span>Comprobante Electrónico Oficial · Vista Pública</span>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => void handleCopyLink()}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white border border-zinc-200 text-zinc-700 hover:bg-zinc-50 text-xs font-bold shadow-sm whitespace-nowrap"
          >
            {copiedUrl ? <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
            {copiedUrl ? 'Enlace copiado' : 'Copiar URL'}
          </button>
          {officialPdfUrl && (
            <a
              href={officialPdfUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white border border-zinc-200 text-zinc-700 hover:bg-zinc-50 text-xs font-bold shadow-sm whitespace-nowrap"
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
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white border border-zinc-200 text-zinc-700 hover:bg-zinc-50 text-xs font-bold shadow-sm whitespace-nowrap"
            >
              <FileCode2 className="w-3.5 h-3.5" />
              XML
            </a>
          )}
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl text-white text-xs font-bold shadow-sm hover:opacity-95 whitespace-nowrap"
            style={{ backgroundColor: company.primaryColor || '#DC2626' }}
          >
            <Printer className="w-3.5 h-3.5" />
            Imprimir / Guardar PDF
          </button>
        </div>
      </div>

      {/* Documento rediseñado estilo ERP */}
      <div className="max-w-3xl mx-auto">
        <InvoiceDocumentTemplate
          invoice={{
            documentType: invoice.documentType,
            serieNumero: invoice.serieNumero,
            customerName: invoice.customerName,
            customerDocument: invoice.customerDocument,
            customerAddress: invoice.customerAddress,
            customerPhone: invoice.customerPhone,
            customerEmail: invoice.customerEmail,
            orderNumber: invoice.orderNumber,
            paymentMethodLabel: invoice.paymentMethodLabel,
            paymentCondition: invoice.paymentCondition,
            dueDate: invoice.dueDate,
            installments: invoice.installments,
            purchaseOrder: invoice.purchaseOrder,
            observations: invoice.observations,
            subtotal: invoice.subtotal,
            igv: invoice.igv,
            igvRate: invoice.igvRate,
            discount: invoice.discount,
            total: invoice.total,
            status: invoice.status,
            hash: invoice.hash,
            qrCode: invoice.qrCode,
            relatedSerieNumero: invoice.relatedSerieNumero,
            createdAt: invoice.issueDate || invoice.createdAt,
          }}
          items={items.length > 0 ? items : invoice.items || []}
          company={company}
        />
      </div>
    </div>
  );
};
