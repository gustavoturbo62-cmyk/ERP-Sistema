/**
 * Utilidades oficiales de formato SUNAT Perú:
 * - Conversión de monto a letras (SON: ... CON XX/100 SOLES)
 * - Cadena estándar QR SUNAT (R.S. N° 318-2017/SUNAT)
 */

const UNIDADES = [
  '',
  'UNO',
  'DOS',
  'TRES',
  'CUATRO',
  'CINCO',
  'SEIS',
  'SIETE',
  'OCHO',
  'NUEVE',
];

const ESPECIALES = [
  'DIEZ',
  'ONCE',
  'DOCE',
  'TRECE',
  'CATORCE',
  'QUINCE',
  'DIECISÉIS',
  'DIECISIETE',
  'DIECIOCHO',
  'DIECINUEVE',
];

const DECENAS = [
  '',
  'DIEZ',
  'VEINTE',
  'TREINTA',
  'CUARENTA',
  'CINCUENTA',
  'SESENTA',
  'SETENTA',
  'OCHENTA',
  'NOVENTA',
];

const CENTENAS = [
  '',
  'CIENTO',
  'DOSCIENTOS',
  'TRESCIENTOS',
  'CUATROCIENTOS',
  'QUINIENTOS',
  'SEISCIENTOS',
  'SETECIENTOS',
  'OCHOCIENTOS',
  'NOVECIENTOS',
];

function convertHundreds(n: number): string {
  if (n === 0) return '';
  if (n === 100) return 'CIEN';
  const c = Math.floor(n / 100);
  const rest = n % 100;
  let out = CENTENAS[c] || '';
  if (rest > 0) {
    if (out) out += ' ';
    if (rest < 10) {
      out += UNIDADES[rest];
    } else if (rest < 20) {
      out += ESPECIALES[rest - 10];
    } else if (rest < 30) {
      out += rest === 20 ? 'VEINTE' : `VEINTI${UNIDADES[rest - 20]}`;
    } else {
      const d = Math.floor(rest / 10);
      const u = rest % 10;
      out += u > 0 ? `${DECENAS[d]} Y ${UNIDADES[u]}` : DECENAS[d];
    }
  }
  return out;
}

function integerToSpanish(num: number): string {
  const n = Math.floor(Math.max(0, num));
  if (n === 0) return 'CERO';
  const millions = Math.floor(n / 1_000_000);
  const thousands = Math.floor((n % 1_000_000) / 1_000);
  const hundreds = n % 1_000;

  const parts: string[] = [];
  if (millions > 0) {
    parts.push(millions === 1 ? 'UN MILLÓN' : `${convertHundreds(millions)} MILLONES`);
  }
  if (thousands > 0) {
    if (thousands === 1) {
      parts.push('MIL');
    } else {
      let t = convertHundreds(thousands);
      if (t.endsWith('UNO')) t = `${t.slice(0, -1)}`;
      parts.push(`${t} MIL`);
    }
  }
  if (hundreds > 0) {
    parts.push(convertHundreds(hundreds));
  }
  return parts.join(' ').trim();
}

export function amountToSpanishWords(amount: number, currencyLabel = 'SOLES'): string {
  const safe = Number.isFinite(amount) ? Math.max(0, amount) : 0;
  const fixed = safe.toFixed(2);
  const [intStr, decStr] = fixed.split('.');
  const intVal = parseInt(intStr, 10) || 0;
  return `SON: ${integerToSpanish(intVal)} CON ${decStr}/100 ${currencyLabel}`;
}

export interface SunatQrParams {
  rucEmisor?: string;
  documentType: '01' | '03' | '07';
  serieNumero: string;
  igv: number;
  total: number;
  createdAt: string;
  customerDocument?: string;
  hash?: string;
}

/**
 * Genera la cadena oficial del Código QR SUNAT (R.S. N° 318-2017/SUNAT):
 * RUC_EMISOR|TIPO_DOC|SERIE|CORRELATIVO|IGV|TOTAL|FECHA_EMISION|TIPO_DOC_ADQ|NUM_DOC_ADQ|HASH|
 */
export function buildSunatQrPayload(params: SunatQrParams): string {
  const rucEmisor = String(params.rucEmisor || '00000000000').replace(/\D/g, '') || '00000000000';
  const [rawSerie = '', rawCorr = ''] = String(params.serieNumero || '').split('-');
  const serie = rawSerie.trim() || (params.documentType === '01' ? 'F001' : 'B001');
  const correlativo = rawCorr.trim() || '000000';
  const igv = Number(params.igv || 0).toFixed(2);
  const total = Number(params.total || 0).toFixed(2);

  let fecha = '';
  try {
    const d = new Date(params.createdAt);
    if (!Number.isNaN(d.getTime())) {
      const y = d.getFullYear();
      const m = String(d.getMonth() + 1).padStart(2, '0');
      const day = String(d.getDate()).padStart(2, '0');
      fecha = `${y}-${m}-${day}`;
    }
  } catch {
    // noop
  }
  if (!fecha) {
    fecha = new Date().toISOString().slice(0, 10);
  }

  const cleanDoc = String(params.customerDocument || '').replace(/\D/g, '');
  const tipoDocCliente = cleanDoc.length === 11 ? '6' : cleanDoc.length === 8 ? '1' : '0';
  const numDocCliente = cleanDoc || '00000000';
  const hash = String(params.hash || '').trim();

  return `${rucEmisor}|${params.documentType}|${serie}|${correlativo}|${igv}|${total}|${fecha}|${tipoDocCliente}|${numDocCliente}|${hash}|`;
}
