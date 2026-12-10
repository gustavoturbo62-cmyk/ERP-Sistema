import React, { useEffect, useMemo, useState } from 'react';
import QRCode from 'qrcode';
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  MapPin,
  Phone,
  ShieldCheck,
  XCircle,
} from 'lucide-react';
import { amountToSpanishWords, buildSunatQrPayload } from '../../utils/sunatFormat';

export interface InvoiceTemplateItem {
  name: string;
  quantity: number;
  unitPrice: number;
  total: number;
  notes?: string;
}

export interface InvoiceTemplateCompany {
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

export interface InvoiceTemplateData {
  documentType: '01' | '03' | '07';
  serieNumero: string;
  customerName: string;
  customerDocument: string;
  customerAddress?: string;
  customerPhone?: string;
  customerEmail?: string;
  orderNumber?: string;
  paymentMethodLabel?: string;
  paymentCondition?: 'contado' | 'credito';
  dueDate?: string;
  installments?: Array<{ number: number; amount: number; dueDate: string }>;
  purchaseOrder?: string;
  observations?: string;
  subtotal: number;
  igv: number;
  igvRate?: number;
  discount?: number;
  total: number;
  status: 'aceptado' | 'pendiente' | 'observado' | 'anulado' | 'borrador';
  hash?: string;
  qrCode?: string;
  relatedSerieNumero?: string;
  createdAt: string;
}

interface InvoiceDocumentTemplateProps {
  invoice: InvoiceTemplateData;
  items: InvoiceTemplateItem[];
  company: InvoiceTemplateCompany;
  compact?: boolean;
}

function renderInlineFormattedText(line: string): React.ReactNode[] {
  const nodes: React.ReactNode[] = [];
  const regex = /(\*\*[^*]+\*\*|\*[^*]+\*)/g;
  let lastIdx = 0;
  let match: RegExpExecArray | null;
  let keyIdx = 0;
  while ((match = regex.exec(line)) !== null) {
    if (match.index > lastIdx) {
      nodes.push(line.slice(lastIdx, match.index));
    }
    const token = match[0];
    if (token.startsWith('**') && token.endsWith('**')) {
      nodes.push(
        <strong key={`b-${keyIdx++}`} className="font-black text-zinc-950">
          {token.slice(2, -2)}
        </strong>
      );
    } else if (token.startsWith('*') && token.endsWith('*')) {
      nodes.push(
        <em key={`i-${keyIdx++}`} className="italic">
          {token.slice(1, -1)}
        </em>
      );
    }
    lastIdx = match.index + token.length;
  }
  if (lastIdx < line.length) {
    nodes.push(line.slice(lastIdx));
  }
  return nodes;
}

function renderFormattedDescription(raw: string): React.ReactNode {
  const text = String(raw || '').trim();
  if (!text) return 'Sin descripción';
  const lines = text.split(/\r?\n/);
  return (
    <div className="space-y-0.5 break-words [overflow-wrap:anywhere]">
      {lines.map((line, idx) => {
        const trimmed = line.trim();
        if (!trimmed) return <div key={idx} className="h-1" />;
        const isBullet = trimmed.startsWith('• ') || trimmed.startsWith('- ');
        const content = isBullet ? trimmed.slice(2) : line;
        return isBullet ? (
          <div key={idx} className="flex items-start gap-1.5 font-normal text-[11px] text-zinc-700 leading-snug">
            <span className="text-zinc-400 select-none shrink-0">•</span>
            <span className="min-w-0 break-words [overflow-wrap:anywhere]">{renderInlineFormattedText(content)}</span>
          </div>
        ) : (
          <div key={idx} className="leading-snug break-words [overflow-wrap:anywhere]">
            {renderInlineFormattedText(content)}
          </div>
        );
      })}
    </div>
  );
}

export const InvoiceDocumentTemplate: React.FC<InvoiceDocumentTemplateProps> = ({
  invoice,
  items,
  company,
  compact = false,
}) => {
  const accent = company.primaryColor || '#DC2626';

  const docTitle =
    invoice.documentType === '01'
      ? 'Factura Electrónica'
      : invoice.documentType === '07'
        ? 'Nota de Crédito Electrónica'
        : 'Boleta de Venta Electrónica';

  const statusMeta =
    invoice.status === 'aceptado'
      ? { label: 'Aceptado SUNAT', cls: 'bg-emerald-500/12 text-emerald-700 border-emerald-200', Icon: CheckCircle2 }
      : invoice.status === 'anulado'
        ? { label: 'Anulado', cls: 'bg-rose-500/12 text-rose-700 border-rose-200', Icon: XCircle }
        : invoice.status === 'observado'
          ? { label: 'Observado', cls: 'bg-amber-500/12 text-amber-700 border-amber-200', Icon: AlertTriangle }
          : invoice.status === 'borrador'
            ? { label: 'Vista Previa', cls: 'bg-blue-500/12 text-blue-700 border-blue-200', Icon: ShieldCheck }
            : { label: 'Pendiente SUNAT', cls: 'bg-amber-500/12 text-amber-700 border-amber-200', Icon: Clock };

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

  const displayItems: InvoiceTemplateItem[] =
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

  const pad = compact ? 'p-4 sm:p-5' : 'p-6 sm:p-8';

  const igvRate = typeof invoice.igvRate === 'number' ? invoice.igvRate : 18;
  const discountAmount = Math.max(0, Number(invoice.discount || 0));
  const amountInWords = useMemo(() => amountToSpanishWords(Number(invoice.total || 0), 'SOLES'), [invoice.total]);

  const sunatQrPayload = useMemo(
    () =>
      buildSunatQrPayload({
        rucEmisor: company.ruc,
        documentType: invoice.documentType,
        serieNumero: invoice.serieNumero,
        igv: invoice.igv,
        total: invoice.total,
        createdAt: invoice.createdAt,
        customerDocument: invoice.customerDocument,
        hash: invoice.hash,
      }),
    [
      company.ruc,
      invoice.documentType,
      invoice.serieNumero,
      invoice.igv,
      invoice.total,
      invoice.createdAt,
      invoice.customerDocument,
      invoice.hash,
    ]
  );

  const [generatedQrUrl, setGeneratedQrUrl] = useState<string>('');

  useEffect(() => {
    let cancelled = false;
    const rawQr = String(invoice.qrCode || '').trim();
    if (rawQr.startsWith('data:image/')) {
      setGeneratedQrUrl(rawQr);
      return;
    }
    QRCode.toDataURL(sunatQrPayload, {
      width: 180,
      margin: 1,
      errorCorrectionLevel: 'M',
      color: { dark: '#09090b', light: '#ffffff' },
    })
      .then((url) => {
        if (!cancelled) setGeneratedQrUrl(url);
      })
      .catch(() => {
        if (!cancelled) setGeneratedQrUrl('');
      });
    return () => {
      cancelled = true;
    };
  }, [invoice.qrCode, sunatQrPayload]);

  return (
    <div className="bg-white text-zinc-900 rounded-3xl border border-zinc-200/90 shadow-sm overflow-hidden print:border-0 print:shadow-none print:rounded-none">
      {/* Franja superior de identidad del sistema */}
      <div className="h-2 w-full" style={{ backgroundColor: accent }} />

      {/* Cabecera: Emisor (Logo Principal arriba + info abajo) + Tarjeta SUNAT estilo ERP */}
      <div className={`${pad} border-b border-zinc-100 flex flex-col sm:flex-row items-start justify-between gap-4`}>
        <div className="flex flex-col items-start gap-2.5 min-w-0 flex-1">
          {company.logoUrl ? (
            <img
              src={company.logoUrl}
              alt={company.commercialName || company.appName}
              className={`${compact ? 'h-10 max-w-[180px]' : 'h-12 sm:h-14 max-w-[240px]'} w-auto object-contain object-left shrink-0`}
            />
          ) : (
            <div
              className={`${compact ? 'w-11 h-11 text-base' : 'w-12 h-12 text-lg'} rounded-2xl text-white font-black flex items-center justify-center shrink-0`}
              style={{ backgroundColor: accent }}
            >
              {(company.commercialName || company.appName || 'PK').slice(0, 2).toUpperCase()}
            </div>
          )}
          <div className="space-y-0.5 min-w-0">
            <h1 className={`${compact ? 'text-sm' : 'text-lg'} font-black text-zinc-950 tracking-tight leading-snug`}>
              {company.legalName || company.commercialName || company.appName}
            </h1>
            {company.commercialName && company.commercialName !== company.legalName && (
              <p className="text-[11px] font-bold text-zinc-500">{company.commercialName}</p>
            )}
            {company.address && (
              <p className="text-[11px] text-zinc-500 flex items-start gap-1">
                <MapPin className="w-3 h-3 shrink-0 mt-0.5 text-zinc-400" />
                <span>{company.address}</span>
              </p>
            )}
            {(company.phone || company.email) && (
              <div className="flex flex-wrap gap-x-3 gap-y-0.5 text-[11px] text-zinc-500">
                {company.phone && (
                  <span className="inline-flex items-center gap-1">
                    <Phone className="w-3 h-3 text-zinc-400" />
                    {company.phone}
                  </span>
                )}
                {company.email && <span>{company.email}</span>}
              </div>
            )}
          </div>
        </div>

        <div
          className={`w-full ${compact ? 'sm:w-52 p-3' : 'sm:w-60 p-3.5'} shrink-0 rounded-2xl bg-zinc-50 border border-zinc-200/90 text-center space-y-1.5`}
        >
          {company.ruc && (
            <div className="text-[11px] font-extrabold text-zinc-600 tracking-wider">R.U.C. {company.ruc}</div>
          )}
          <div
            className="text-[10px] font-black uppercase tracking-wider py-1 px-2.5 rounded-xl text-white inline-block w-full"
            style={{ backgroundColor: accent }}
          >
            {docTitle}
          </div>
          <div className={`${compact ? 'text-sm' : 'text-base'} font-black font-mono text-zinc-950`}>
            {invoice.serieNumero}
          </div>
          <div className="flex justify-center pt-0.5">
            <span
              className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full border text-[10px] font-bold ${statusMeta.cls}`}
            >
              <StatusIcon className="w-3 h-3" />
              {statusMeta.label}
            </span>
          </div>
        </div>
      </div>

      {/* Tarjetas de metadatos: Cliente + Emisión */}
      <div className={`${pad} py-4 bg-zinc-50/60 border-b border-zinc-100 grid grid-cols-1 sm:grid-cols-2 gap-3`}>
        <div className="p-3 rounded-2xl bg-white border border-zinc-200/80 space-y-1">
          <div className="text-[10px] font-extrabold uppercase tracking-wider text-zinc-400">Adquiriente / Cliente</div>
          <p className={`${compact ? 'text-xs' : 'text-sm'} font-extrabold text-zinc-950 leading-snug`}>
            {invoice.customerName || 'Nombre o Razón Social'}
          </p>
          <div className="text-[11px] text-zinc-600 flex flex-wrap gap-x-2">
            <span>
              <strong className="text-zinc-500 font-semibold">
                {invoice.customerDocument?.length === 11 ? 'RUC:' : 'DNI:'}
              </strong>{' '}
              <span className="font-mono font-bold text-zinc-800">{invoice.customerDocument || '—'}</span>
            </span>
            {invoice.customerPhone && (
              <span className="font-mono text-zinc-500">· WA {invoice.customerPhone}</span>
            )}
          </div>
          {invoice.customerAddress && (
            <p className="text-[11px] text-zinc-500 leading-snug pt-0.5">{invoice.customerAddress}</p>
          )}
          {invoice.customerEmail && (
            <p className="text-[11px] text-zinc-500 leading-snug">{invoice.customerEmail}</p>
          )}
        </div>

        <div className="p-3 rounded-2xl bg-white border border-zinc-200/80 grid grid-cols-2 gap-2 content-start text-[11px]">
          <div>
            <div className="text-[10px] font-bold uppercase tracking-wider text-zinc-400">Emisión</div>
            <div className="font-bold text-zinc-900 mt-0.5">{formattedDate}</div>
          </div>
          <div>
            <div className="text-[10px] font-bold uppercase tracking-wider text-zinc-400">Moneda</div>
            <div className="font-bold text-zinc-900 mt-0.5">Soles (PEN)</div>
          </div>
          {invoice.paymentMethodLabel && (
            <div>
              <div className="text-[10px] font-bold uppercase tracking-wider text-zinc-400">Forma de Pago</div>
              <div className="font-bold text-zinc-900 mt-0.5">
                {invoice.paymentCondition === 'credito' ? 'Crédito' : 'Contado'} · {invoice.paymentMethodLabel}
              </div>
            </div>
          )}
          {invoice.dueDate && (
            <div>
              <div className="text-[10px] font-bold uppercase tracking-wider text-zinc-400">Vencimiento</div>
              <div className="font-bold text-zinc-900 mt-0.5">{invoice.dueDate}</div>
            </div>
          )}
          {invoice.purchaseOrder && (
            <div>
              <div className="text-[10px] font-bold uppercase tracking-wider text-zinc-400">Orden de Compra</div>
              <div className="font-mono font-bold text-zinc-900 mt-0.5">{invoice.purchaseOrder}</div>
            </div>
          )}
          {invoice.orderNumber && (
            <div>
              <div className="text-[10px] font-bold uppercase tracking-wider text-zinc-400">Pedido</div>
              <div className="font-mono font-bold text-zinc-900 mt-0.5">#{invoice.orderNumber}</div>
            </div>
          )}
        </div>
      </div>

      {/* Tabla de ítems */}
      <div className={pad}>
        <div className="rounded-2xl border border-zinc-200/80 overflow-hidden">
          <table className="w-full table-fixed text-left border-collapse">
            <thead>
              <tr className="bg-zinc-50 border-b border-zinc-200/80 text-[10px] font-extrabold uppercase tracking-wider text-zinc-500">
                <th className="py-2.5 pl-3 pr-1.5 w-11 sm:w-12 text-center">Cant.</th>
                <th className="py-2.5 px-2">Descripción</th>
                <th className="py-2.5 px-2 w-[74px] sm:w-24 text-right">P. Unit.</th>
                <th className="py-2.5 pl-2 pr-3 w-[78px] sm:w-24 text-right">Importe</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-100 text-xs">
              {displayItems.map((it, idx) => (
                <tr key={idx} className="hover:bg-zinc-50/50">
                  <td className="py-2.5 pl-3 pr-1.5 text-center font-mono font-bold text-zinc-700 align-top">
                    {it.quantity}
                  </td>
                  <td className="py-2.5 px-2 text-zinc-900 font-semibold align-top min-w-0 break-words [overflow-wrap:anywhere]">
                    {renderFormattedDescription(it.name)}
                    {it.notes && (
                      <div className="text-[10px] font-normal text-zinc-500 mt-0.5 break-words [overflow-wrap:anywhere]">
                        {it.notes}
                      </div>
                    )}
                  </td>
                  <td className="py-2.5 px-2 text-right font-mono text-[11px] sm:text-xs text-zinc-600 whitespace-nowrap align-top">
                    S/ {Number(it.unitPrice || 0).toFixed(2)}
                  </td>
                  <td className="py-2.5 pl-2 pr-3 text-right font-mono text-[11px] sm:text-xs font-bold text-zinc-950 whitespace-nowrap align-top">
                    S/ {Number(it.total || 0).toFixed(2)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {/* Monto en letras oficial SUNAT */}
        <div className="mt-3 px-3.5 py-2 rounded-xl bg-zinc-50 border border-zinc-200/80 text-[10px] sm:text-[11px] font-extrabold tracking-wide text-zinc-700 uppercase">
          {amountInWords}
        </div>

        {/* Cuotas de Crédito y Observaciones si aplican */}
        {((invoice.paymentCondition === 'credito' && Array.isArray(invoice.installments) && invoice.installments.length > 0) ||
          invoice.observations) && (
          <div className="mt-3 p-3 rounded-xl bg-zinc-50/80 border border-zinc-200/70 space-y-2 text-[11px] text-zinc-600">
            {invoice.paymentCondition === 'credito' &&
              Array.isArray(invoice.installments) &&
              invoice.installments.length > 0 && (
                <div>
                  <div className="text-[10px] font-extrabold uppercase tracking-wider text-zinc-500 mb-1">
                    Cronograma de Cuotas (Crédito SUNAT)
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {invoice.installments.map((c) => (
                      <span
                        key={c.number}
                        className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-white border border-zinc-200 text-[10px] font-semibold text-zinc-800"
                      >
                        <strong className="font-black">Cuota {String(c.number).padStart(3, '0')}:</strong>
                        <span className="font-mono">S/ {Number(c.amount || 0).toFixed(2)}</span>
                        <span className="text-zinc-400">·</span>
                        <span>Vence {c.dueDate}</span>
                      </span>
                    ))}
                  </div>
                </div>
              )}
            {invoice.observations && (
              <p className="leading-snug">
                <strong className="text-zinc-800">Observaciones:</strong> {invoice.observations}
              </p>
            )}
          </div>
        )}

        {/* Pie: Código QR SUNAT + Hash + Tarjeta oscura de Totales (estilo ERP) */}
        <div className="mt-5 flex flex-col sm:flex-row items-start sm:items-end justify-between gap-4">
          <div className="flex items-start gap-3 min-w-0">
            {generatedQrUrl && (
              <div className="p-1.5 rounded-2xl bg-white border border-zinc-200/90 shadow-xs shrink-0 text-center">
                <img
                  src={generatedQrUrl}
                  alt="Código QR SUNAT"
                  className={`${compact ? 'w-20 h-20' : 'w-24 h-24'} object-contain block`}
                />
                <span className="block text-[8px] font-extrabold uppercase tracking-wider text-zinc-400 mt-0.5">
                  QR SUNAT
                </span>
              </div>
            )}
            <div className="text-[10px] text-zinc-500 space-y-1 max-w-xs leading-relaxed">
              {invoice.hash && (
                <p className="font-mono break-all text-zinc-600">
                  <span className="font-bold text-zinc-800">Hash SUNAT:</span> {invoice.hash}
                </p>
              )}
              {invoice.relatedSerieNumero && (
                <p>
                  <span className="font-bold text-zinc-800">Doc. modificado:</span> {invoice.relatedSerieNumero}
                </p>
              )}
              <p>
                Representación impresa de la {docTitle.toLowerCase()}. Consulte su validez en el portal oficial de SUNAT.
              </p>
            </div>
          </div>

          <div className={`w-full ${compact ? 'sm:w-56 p-3.5' : 'sm:w-64 p-4'} rounded-2xl bg-zinc-950 text-white space-y-1.5 shrink-0`}>
            {discountAmount > 0 && (
              <div className="flex items-center justify-between text-[11px] text-amber-300">
                <span>Descuento</span>
                <span className="font-mono font-semibold">- S/ {discountAmount.toFixed(2)}</span>
              </div>
            )}
            <div className="flex items-center justify-between text-[11px] text-zinc-400">
              <span>{igvRate === 0 ? 'Op. Exonerada' : 'Op. Gravada'}</span>
              <span className="font-mono font-semibold text-zinc-200">S/ {Number(invoice.subtotal || 0).toFixed(2)}</span>
            </div>
            <div className="flex items-center justify-between text-[11px] text-zinc-400">
              <span>{igvRate === 0 ? 'I.G.V. (0%)' : `I.G.V. (${igvRate}%)`}</span>
              <span className="font-mono font-semibold text-zinc-200">S/ {Number(invoice.igv || 0).toFixed(2)}</span>
            </div>
            <div className="pt-2 border-t border-zinc-800 flex items-center justify-between">
              <span className="text-[11px] font-black uppercase tracking-wider text-zinc-300">Total</span>
              <span className={`${compact ? 'text-base' : 'text-lg'} font-black font-mono text-emerald-400`}>
                S/ {Number(invoice.total || 0).toFixed(2)}
              </span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
