import { FacturaloConfig, CompanyInfo, Tenant } from '../types/settings';
import { Order, SunatInvoiceRecord } from '../types/catalog';
import { getAuthHeaders } from './diskPersistence';
import { buildWhatsAppEndpoint, loadWhatsAppConfig, normalizeWhatsAppPhone } from './whatsappService';

export const FACTURALO_STORAGE_KEY = 'kh_facturalo_api_config_v1';

export const DEFAULT_FACTURALO_CONFIG: FacturaloConfig = {
  enabled: true,
  apiUrl: 'https://api.facturalo.pe/api/v3',
  apiToken: '',
  testSecretKey: '',
  liveSecretKey: '',
  multiCompanyToken: '',
  webhookSecret: '',
  companyName: 'THE ROMA AGENCY CORPORACION S.A.C.',
  environment: 'demo',
  defaultSeriesBoleta: 'B001',
  defaultSeriesFactura: 'F001',
  defaultSeriesNotaCreditoFactura: 'FC01',
  defaultSeriesNotaCreditoBoleta: 'BC01',
  autoEmitOnPaid: false,
  autoSendWhatsApp: true,
};

/**
 * Resuelve el token activo según el entorno (sk_test_... para Demo, sk_live_... para Producción SUNAT)
 */
export function resolveFacturaloActiveToken(config: FacturaloConfig): string {
  if (config.environment === 'production') {
    return (config.liveSecretKey || config.apiToken || '').trim();
  }
  return (config.testSecretKey || config.apiToken || '').trim();
}

/**
 * Limpia el prefijo Bearer si fue ingresado por error, ya que Facturalo.pe API v3 requiere
 * enviar la llave directamente en el header: Authorization: sk_test_... / sk_live_...
 */
export function formatFacturaloAuthHeader(token: string): string {
  return token.replace(/^Bearer\s+/i, '').trim();
}

export function resolveFacturaloBaseUrl(config?: FacturaloConfig): string {
  const cfg = config || getFacturaloConfig();
  const baseUrl = (cfg.apiUrl || 'https://api.facturalo.pe/api/v3').replace(/\/+$/, '');
  return baseUrl.endsWith('/api/v3') ? baseUrl : `${baseUrl}/api/v3`;
}

export function getFacturaloConfig(): FacturaloConfig {
  if (typeof window === 'undefined') return DEFAULT_FACTURALO_CONFIG;
  try {
    const raw = localStorage.getItem(FACTURALO_STORAGE_KEY);
    if (!raw) return DEFAULT_FACTURALO_CONFIG;
    const parsed = JSON.parse(raw);
    return {
      ...DEFAULT_FACTURALO_CONFIG,
      ...parsed,
    };
  } catch {
    return DEFAULT_FACTURALO_CONFIG;
  }
}

export function saveFacturaloConfig(config: FacturaloConfig): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(FACTURALO_STORAGE_KEY, JSON.stringify(config));
  } catch {
    // ignore
  }
}

export interface FacturaloDniResponse {
  success: boolean;
  dni: string;
  fullName: string;
  nombres?: string;
  apellidoPaterno?: string;
  apellidoMaterno?: string;
  direccion?: string;
  ubigeo?: string;
  source: 'facturalo' | 'padron_demo' | 'manual';
  message: string;
}

export interface FacturaloRucResponse {
  success: boolean;
  ruc: string;
  razonSocial: string;
  nombreComercial?: string;
  estado: string;
  condicion: string;
  direccion: string;
  departamento?: string;
  provincia?: string;
  distrito?: string;
  ubigeo?: string;
  source: 'facturalo' | 'padron_demo' | 'manual';
  message: string;
}

export interface FacturaloExchangeRateResponse {
  success: boolean;
  fecha: string;
  compra: number;
  venta: number;
  origen?: string;
  source: 'facturalo' | 'referencial';
  message: string;
}

export interface FacturaloVehiclePlateResponse {
  success: boolean;
  placa: string;
  marca: string;
  modelo: string;
  serie?: string;
  color?: string;
  motor?: string;
  vin?: string;
  anio?: string;
  source: 'facturalo' | 'demo';
  message: string;
}

export interface FacturaloSoatResponse {
  success: boolean;
  placa: string;
  vigente: boolean;
  estado: string;
  aseguradora: string;
  poliza: string;
  fechaInicio: string;
  fechaFin: string;
  uso?: string;
  clase?: string;
  source: 'facturalo' | 'demo';
  message: string;
}

export interface FacturaloEmissionResult {
  success: boolean;
  serieNumero: string;
  externalId?: string;
  hash?: string;
  sunatResponse?: string;
  pdfUrl?: string;
  ticketPdfUrl?: string;
  xmlUrl?: string;
  cdrUrl?: string;
  qrCode?: string;
  errorMessage?: string;
}

export interface FacturaloVoidResult {
  success: boolean;
  estado: 'ANULADO' | 'EN_PROCESO' | 'ERROR';
  ticket?: string;
  sunatResponse?: string;
  errorMessage?: string;
}

export interface FacturaloRemoteDocument {
  id: string;
  tipoComprobante: string;
  serie: string;
  correlativo: string;
  serieNumero: string;
  fechaEmision: string;
  clienteDocumento: string;
  clienteNombre: string;
  total: number;
  estado: string;
  pdfUrl?: string;
  ticketPdfUrl?: string;
  xmlUrl?: string;
  cdrUrl?: string;
}

// Respaldo de RUCs de demostración válidos SUNAT Perú
const DEMO_RUC_DATABASE: Record<string, Partial<FacturaloRucResponse>> = {
  '20608945123': {
    razonSocial: 'GASTRO RESTAURANTE S.A.C.',
    nombreComercial: 'GASTRO RESTAURANTE',
    estado: 'ACTIVO',
    condicion: 'HABIDO',
    direccion: 'AV. PRIMAVERA NRO. 1024 INT. 201 - SANTIAGO DE SURCO, LIMA',
    departamento: 'LIMA',
    provincia: 'LIMA',
    distrito: 'SANTIAGO DE SURCO',
    ubigeo: '150140',
  },
  '10742146362': {
    razonSocial: 'QUISPE ROMA CESAR AUGUSTO',
    nombreComercial: 'THE ROMA AGENCY',
    estado: 'ACTIVO',
    condicion: 'HABIDO',
    direccion: 'AV. PRIMAVERA NRO. 1024 - SURCO, LIMA',
    departamento: 'LIMA',
    provincia: 'LIMA',
    distrito: 'SANTIAGO DE SURCO',
    ubigeo: '150140',
  },
  '20100070970': {
    razonSocial: 'SUPERMERCADOS PERUANOS SOCIEDAD ANONIMA',
    nombreComercial: 'PLAZA VEA / VIVANDA',
    estado: 'ACTIVO',
    condicion: 'HABIDO',
    direccion: 'CAL. MORELLI NRO. 181 INT. P-2 - SAN BORJA, LIMA',
    departamento: 'LIMA',
    provincia: 'LIMA',
    distrito: 'SAN BORJA',
    ubigeo: '150130',
  },
  '20511674404': {
    razonSocial: 'CINEPLEX S.A.',
    nombreComercial: 'CINEPLANET',
    estado: 'ACTIVO',
    condicion: 'HABIDO',
    direccion: 'AV. JOSE LARCO NRO. 663 INT. 4 - MIRAFLORES, LIMA',
    departamento: 'LIMA',
    provincia: 'LIMA',
    distrito: 'MIRAFLORES',
    ubigeo: '150122',
  },
  '20100128218': {
    razonSocial: 'SAGA FALABELLA S.A.',
    nombreComercial: 'FALABELLA',
    estado: 'ACTIVO',
    condicion: 'HABIDO',
    direccion: 'AV. PASEO DE LA REPUBLICA NRO. 3220 - SAN ISIDRO, LIMA',
    departamento: 'LIMA',
    provincia: 'LIMA',
    distrito: 'SAN ISIDRO',
    ubigeo: '150131',
  },
};

function titleCase(str: string): string {
  return str
    .trim()
    .toLowerCase()
    .replace(/(^|[\s,./-])(\p{L})/gu, (_, sep: string, char: string) => `${sep}${char.toUpperCase()}`);
}

/**
 * Calcula el RUC 10 oficial SUNAT (dígito verificador módulo 11) a partir de un DNI peruano de 8 dígitos.
 */
function computeRuc10FromDni(dni: string): string {
  const clean = dni.replace(/\D/g, '');
  if (clean.length !== 8) return '';
  const base = `10${clean}`;
  const weights = [5, 4, 3, 2, 7, 6, 5, 4, 3, 2];
  let sum = 0;
  for (let i = 0; i < 10; i++) {
    sum += Number(base[i]) * weights[i];
  }
  const rem = 11 - (sum % 11);
  const check = rem === 10 ? 0 : rem === 11 ? 1 : rem;
  return `${base}${check}`;
}

function extractAddressFromFacturaloPayload(data: any): string {
  if (!data || typeof data !== 'object') return '';
  const nestedDom = data.domicilio && typeof data.domicilio === 'object' ? data.domicilio : null;
  const src = nestedDom ? { ...nestedDom, ...data } : data;

  const isUseful = (val: unknown): string => {
    const s = String(val ?? '').trim();
    if (!s || s === '-' || s === '--' || s === '---' || s.toLowerCase() === 'null' || s.toLowerCase() === 'undefined') {
      return '';
    }
    return s;
  };

  const directCandidates = [
    src.direccion_completa,
    src.direccionCompleta,
    src.domicilio_completo,
    src.domicilio_fiscal,
    src.domicilioFiscal,
    src.direccion_fiscal,
    src.direccionFiscal,
    src.direccion_domicilio,
    src.direccion_sunat,
    src.direccion,
    typeof src.domicilio === 'string' ? src.domicilio : '',
    src.ubicacion,
    src.address,
  ];
  let rawDir = '';
  for (const c of directCandidates) {
    const clean = isUseful(c);
    if (clean) {
      rawDir = clean;
      break;
    }
  }
  if (!rawDir) {
    const tipoVia = isUseful(src.tipo_via);
    const nombreVia = isUseful(src.nombre_via || src.via_nombre || src.via);
    const numRaw = isUseful(src.numero_via || src.numero);
    // En /consulta/dni/{dni} el campo `numero` es el propio DNI (8 dígitos) o RUC (11 dígitos), NO un número de calle.
    const isDocNumber = /^\d{8}$|^\d{11}$/.test(numRaw);
    const numClean = !isDocNumber && (tipoVia || nombreVia) ? numRaw : '';
    const mzClean = isUseful(src.manzana);
    const ltClean = isUseful(src.lote);
    const intClean = isUseful(src.interior);
    const kmClean = isUseful(src.kilometro);
    const zonaTipo = isUseful(src.zona_tipo);
    const zonaCodigo = isUseful(src.zona_codigo || src.zona);

    if (tipoVia || nombreVia || mzClean || ltClean || zonaTipo || zonaCodigo) {
      const via = [
        tipoVia,
        nombreVia,
        numClean ? `Nro. ${numClean}` : '',
        mzClean ? `Mz. ${mzClean}` : '',
        ltClean ? `Lt. ${ltClean}` : '',
        intClean ? `Int. ${intClean}` : '',
        kmClean ? `Km. ${kmClean}` : '',
        zonaTipo,
        zonaCodigo,
      ]
        .filter(Boolean)
        .join(' ');
      if (via) rawDir = via;
    }
  }
  const locParts = [
    src.distrito || src.distrito_nombre,
    src.provincia || src.provincia_nombre,
    src.departamento || src.departamento_nombre,
  ]
    .map(isUseful)
    .filter(Boolean);
  const locSuffix = locParts.join(', ');
  if (rawDir && locSuffix && !rawDir.toLowerCase().includes(locParts[0].toLowerCase())) {
    return `${rawDir} - ${locSuffix}`;
  }
  return rawDir || locSuffix;
}

/**
 * Cliente proxy universal para Facturalo.pe API v3
 * Resuelve las restricciones de CORS del navegador en desarrollo local y producción
 */
export async function callFacturaloApi(options: {
  url: string;
  method?: 'GET' | 'POST';
  headers: Record<string, string>;
  body?: unknown;
}): Promise<{ ok: boolean; status: number; data: any }> {
  const waCfg = loadWhatsAppConfig();
  const proxyCandidates = [
    '/api/facturalo-proxy',
    buildWhatsAppEndpoint(waCfg.realtimeServerUrl, '/api/facturalo-proxy'),
    '/api/facturalo-proxy.php',
  ].filter((v, idx, arr) => Boolean(v) && arr.indexOf(v) === idx);

  for (const proxyUrl of proxyCandidates) {
    try {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 12000);
      const res = await fetch(proxyUrl, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json',
          ...getAuthHeaders(),
        },
        body: JSON.stringify({
          targetUrl: options.url,
          method: options.method || 'GET',
          headers: options.headers,
          body: options.body,
        }),
        signal: controller.signal,
      });
      clearTimeout(timeout);

      if (res.ok) {
        const json = await res.json();
        if (json && typeof json === 'object') {
          return {
            ok: Boolean(json.ok),
            status: json.status || res.status,
            data: json.data !== undefined ? json.data : json,
          };
        }
      }
    } catch {
      // Continuar al siguiente proxy o fallback
    }
  }

  // Fallback directo si no hay proxy disponible
  try {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 10000);
    const res = await fetch(options.url, {
      method: options.method || 'GET',
      headers: options.headers,
      body: options.body ? JSON.stringify(options.body) : undefined,
      signal: controller.signal,
    });
    clearTimeout(timeout);
    const data = await res.json().catch(() => ({}));
    return {
      ok: res.ok,
      status: res.status,
      data,
    };
  } catch (err: any) {
    return {
      ok: false,
      status: 0,
      data: { message: err?.message || 'Error de conexión CORS o red al contactar Facturalo.pe.' },
    };
  }
}

/**
 * Consulta de DNI vía API Facturalo.pe v3 (GET /consulta/dni/{dni})
 */
export async function lookupDniFacturalo(rawDni: string): Promise<FacturaloDniResponse> {
  const dni = rawDni.replace(/\D/g, '').slice(0, 8);
  if (dni.length !== 8) {
    return {
      success: false,
      dni,
      fullName: '',
      source: 'manual',
      message: 'Ingresa un DNI de 8 dígitos numéricos.',
    };
  }

  const config = getFacturaloConfig();
  const activeToken = resolveFacturaloActiveToken(config);
  const authHeader = formatFacturaloAuthHeader(activeToken);

  if (config.enabled && authHeader) {
    const cleanBase = resolveFacturaloBaseUrl(config);
    const targetUrl = `${cleanBase}/consulta/dni/${dni}`;

    const response = await callFacturaloApi({
      url: targetUrl,
      method: 'GET',
      headers: {
        Authorization: authHeader,
        Accept: 'application/json',
      },
    });

    if (response.ok) {
      const json = response.data;
      const data = json?.data || json;
      const nombreCompleto =
        data?.nombre_completo ||
        data?.nombreCompleto ||
        [
          data?.nombres,
          data?.apellido_paterno || data?.apellidoPaterno,
          data?.apellido_materno || data?.apellidoMaterno,
        ]
          .filter(Boolean)
          .join(' ');

      if (nombreCompleto && nombreCompleto.trim().length > 2) {
        let fullDir = extractAddressFromFacturaloPayload(data);

        // Si RENIEC no devolvió domicilio, intentar consultar el RUC 10 (persona natural en SUNAT) para recuperar dirección
        if (!fullDir) {
          const ruc10 = computeRuc10FromDni(dni);
          if (ruc10.length === 11) {
            try {
              const rucResp = await callFacturaloApi({
                url: `${cleanBase}/consulta/ruc/${ruc10}`,
                method: 'GET',
                headers: {
                  Authorization: authHeader,
                  Accept: 'application/json',
                },
              });
              if (rucResp.ok) {
                const rucData = rucResp.data?.data || rucResp.data;
                const rucDir = extractAddressFromFacturaloPayload(rucData);
                if (rucDir) fullDir = rucDir;
              }
            } catch {
              // noop
            }
          }
        }

        return {
          success: true,
          dni,
          fullName: titleCase(nombreCompleto),
          nombres: data?.nombres,
          apellidoPaterno: data?.apellido_paterno || data?.apellidoPaterno,
          apellidoMaterno: data?.apellido_materno || data?.apellidoMaterno,
          direccion: fullDir,
          ubigeo: data?.ubigeo,
          source: 'facturalo',
          message: 'DNI verificado con éxito vía API Facturalo.pe (RENIEC).',
        };
      }
    }
  }

  // Demo Fallback
  const DEMO_NAMES: Record<string, string> = {
    '74214636': 'César Augusto Quispe Roma',
    '72849103': 'César Augusto Quispe Rojas',
    '45891234': 'Rodrigo Alejandro Mendoza Salazar',
    '71234567': 'Camila Fernanda Paredes Torres',
    '46918205': 'Valeria Sofía Mendoza Luna',
    '71029384': 'Claudia Benavides Ríos',
    '45892104': 'Sebastián Alzamora Díaz',
    '98765432': 'Alonso Martín Vega Campos',
  };

  if (DEMO_NAMES[dni]) {
    return {
      success: true,
      dni,
      fullName: DEMO_NAMES[dni],
      source: 'padron_demo',
      message: 'DNI validado en padrón de demostración Facturalo.',
    };
  }

  return {
    success: false,
    dni,
    fullName: '',
    source: 'manual',
    message: 'No se encontraron datos automáticos. Puedes ingresar el nombre manualmente.',
  };
}

/**
 * Consulta de RUC SUNAT vía API Facturalo.pe v3 (GET /consulta/ruc/{ruc})
 */
export async function lookupRucFacturalo(rawRuc: string): Promise<FacturaloRucResponse> {
  const ruc = rawRuc.replace(/\D/g, '').slice(0, 11);
  if (ruc.length !== 11) {
    return {
      success: false,
      ruc,
      razonSocial: '',
      estado: '',
      condicion: '',
      direccion: '',
      source: 'manual',
      message: 'Ingresa un RUC de 11 dígitos válido.',
    };
  }

  const config = getFacturaloConfig();
  const activeToken = resolveFacturaloActiveToken(config);
  const authHeader = formatFacturaloAuthHeader(activeToken);

  if (config.enabled && authHeader) {
    const cleanBase = resolveFacturaloBaseUrl(config);
    const targetUrl = `${cleanBase}/consulta/ruc/${ruc}`;

    const response = await callFacturaloApi({
      url: targetUrl,
      method: 'GET',
      headers: {
        Authorization: authHeader,
        Accept: 'application/json',
      },
    });

    if (response.ok) {
      const json = response.data;
      const data = json?.data || json;
      const razonSocial =
        data?.razon_social ||
        data?.razonSocial ||
        data?.nombre_o_razon_social ||
        data?.denominacion ||
        '';

      if (razonSocial) {
        const fullDir = extractAddressFromFacturaloPayload(data);

        return {
          success: true,
          ruc,
          razonSocial: String(razonSocial).trim(),
          nombreComercial: data?.nombre_comercial || data?.nombreComercial || '',
          estado: data?.estado || 'ACTIVO',
          condicion: data?.condicion || 'HABIDO',
          direccion: fullDir,
          departamento: data?.departamento || '',
          provincia: data?.provincia || '',
          distrito: data?.distrito || '',
          ubigeo: data?.ubigeo || '',
          source: 'facturalo',
          message: 'RUC verificado con éxito vía API Facturalo.pe (SUNAT).',
        };
      }
    }
  }

  // Demo Fallback
  if (DEMO_RUC_DATABASE[ruc]) {
    const match = DEMO_RUC_DATABASE[ruc];
    return {
      success: true,
      ruc,
      razonSocial: match.razonSocial || '',
      nombreComercial: match.nombreComercial,
      estado: match.estado || 'ACTIVO',
      condicion: match.condicion || 'HABIDO',
      direccion: match.direccion || '',
      departamento: match.departamento,
      provincia: match.provincia,
      distrito: match.distrito,
      ubigeo: match.ubigeo,
      source: 'padron_demo',
      message: 'RUC obtenido del catálogo verificado SUNAT.',
    };
  }

  return {
    success: false,
    ruc,
    razonSocial: '',
    estado: 'ACTIVO',
    condicion: 'HABIDO',
    direccion: '',
    source: 'manual',
    message: 'RUC no encontrado automáticamente. Completa la razón social y dirección fiscal.',
  };
}

/**
 * Consulta de Tipo de Cambio SUNAT vía API Facturalo.pe v3 (GET /consulta/tipo-cambio)
 */
export async function lookupExchangeRateFacturalo(fecha?: string): Promise<FacturaloExchangeRateResponse> {
  const today = fecha || new Date().toISOString().split('T')[0];
  const config = getFacturaloConfig();
  const activeToken = resolveFacturaloActiveToken(config);
  const authHeader = formatFacturaloAuthHeader(activeToken);

  if (config.enabled && authHeader) {
    const cleanBase = resolveFacturaloBaseUrl(config);
    const query = fecha ? `?fecha=${encodeURIComponent(fecha)}` : '';
    const targetUrl = `${cleanBase}/consulta/tipo-cambio${query}`;

    const response = await callFacturaloApi({
      url: targetUrl,
      method: 'GET',
      headers: {
        Authorization: authHeader,
        Accept: 'application/json',
      },
    });

    if (response.ok) {
      const data = response.data?.data || response.data;
      const compra = Number(data?.compra ?? data?.precioCompra ?? data?.buy ?? 0);
      const venta = Number(data?.venta ?? data?.precioVenta ?? data?.sell ?? 0);
      if (compra > 0 && venta > 0) {
        return {
          success: true,
          fecha: data?.fecha || today,
          compra,
          venta,
          origen: data?.origen || 'SUNAT',
          source: 'facturalo',
          message: 'Tipo de cambio oficial SUNAT obtenido vía Facturalo.pe.',
        };
      }
    }
  }

  return {
    success: true,
    fecha: today,
    compra: 3.745,
    venta: 3.758,
    origen: 'SUNAT (Referencial)',
    source: 'referencial',
    message: authHeader
      ? 'No se pudo consultar en vivo; mostrando tipo de cambio referencial SUNAT.'
      : 'Configura tu token Facturalo.pe para consultar el tipo de cambio SUNAT en vivo.',
  };
}

/**
 * Consulta de Placa Vehicular (MTC) vía API Facturalo.pe v3 (GET /consulta/placa/{placa})
 * Ideal para registro y verificación de motos/vehículos de la flota de delivery.
 */
export async function lookupVehiclePlateFacturalo(rawPlate: string): Promise<FacturaloVehiclePlateResponse> {
  const placa = rawPlate.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 7);
  if (placa.length < 6) {
    return {
      success: false,
      placa,
      marca: '',
      modelo: '',
      source: 'demo',
      message: 'Ingresa una placa válida de 6 caracteres (ej. ABC123 o 12345A).',
    };
  }

  const config = getFacturaloConfig();
  const activeToken = resolveFacturaloActiveToken(config);
  const authHeader = formatFacturaloAuthHeader(activeToken);

  if (config.enabled && authHeader) {
    const cleanBase = resolveFacturaloBaseUrl(config);
    const targetUrl = `${cleanBase}/consulta/placa/${encodeURIComponent(placa)}`;
    const response = await callFacturaloApi({
      url: targetUrl,
      method: 'GET',
      headers: {
        Authorization: authHeader,
        Accept: 'application/json',
      },
    });

    if (response.ok) {
      const data = response.data?.data || response.data;
      if (data?.marca || data?.modelo || data?.serie) {
        return {
          success: true,
          placa,
          marca: String(data?.marca || ''),
          modelo: String(data?.modelo || ''),
          serie: data?.serie || '',
          color: data?.color || '',
          motor: data?.motor || '',
          vin: data?.vin || '',
          anio: data?.anio ? String(data.anio) : undefined,
          source: 'facturalo',
          message: 'Vehículo verificado vía API Facturalo.pe (MTC / SUNARP).',
        };
      }
    }
  }

  return {
    success: false,
    placa,
    marca: '',
    modelo: '',
    source: 'demo',
    message: authHeader
      ? 'No se encontraron datos para esa placa en Facturalo.pe.'
      : 'Configura tu token Facturalo.pe (sk_test_ / sk_live_) para consultar placas vehiculares en vivo.',
  };
}

/**
 * Consulta de vigencia SOAT por placa vía API Facturalo.pe v3 (GET /consulta/placa/{placa}/soat)
 * Ideal para validar que los repartidores de delivery circulen con SOAT vigente.
 */
export async function lookupVehicleSoatFacturalo(rawPlate: string): Promise<FacturaloSoatResponse> {
  const placa = rawPlate.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 7);
  if (placa.length < 6) {
    return {
      success: false,
      placa,
      vigente: false,
      estado: 'INVÁLIDO',
      aseguradora: '',
      poliza: '',
      fechaInicio: '',
      fechaFin: '',
      source: 'demo',
      message: 'Ingresa una placa válida de 6 caracteres.',
    };
  }

  const config = getFacturaloConfig();
  const activeToken = resolveFacturaloActiveToken(config);
  const authHeader = formatFacturaloAuthHeader(activeToken);

  if (config.enabled && authHeader) {
    const cleanBase = resolveFacturaloBaseUrl(config);
    const targetUrl = `${cleanBase}/consulta/placa/${encodeURIComponent(placa)}/soat`;
    const response = await callFacturaloApi({
      url: targetUrl,
      method: 'GET',
      headers: {
        Authorization: authHeader,
        Accept: 'application/json',
      },
    });

    if (response.ok) {
      const data = response.data?.data || response.data;
      const estadoStr = String(data?.estado || (data?.vigente ? 'VIGENTE' : 'NO VIGENTE')).toUpperCase();
      const vigente = Boolean(data?.vigente ?? estadoStr.includes('VIGENTE'));
      return {
        success: true,
        placa,
        vigente,
        estado: estadoStr,
        aseguradora: data?.aseguradora || data?.compania || 'No especificada',
        poliza: data?.poliza || data?.numeroPoliza || '-',
        fechaInicio: data?.fechaInicio || data?.fecha_inicio || '-',
        fechaFin: data?.fechaFin || data?.fecha_fin || '-',
        uso: data?.uso || '',
        clase: data?.clase || '',
        source: 'facturalo',
        message: vigente
          ? 'SOAT VIGENTE verificado vía API Facturalo.pe.'
          : 'ATENCIÓN: SOAT vencido o no vigente según APESEG / Facturalo.pe.',
      };
    }
  }

  return {
    success: false,
    placa,
    vigente: false,
    estado: 'SIN CONSULTA',
    aseguradora: '',
    poliza: '',
    fechaInicio: '',
    fechaFin: '',
    source: 'demo',
    message: authHeader
      ? 'No se encontró registro de SOAT para esa placa.'
      : 'Configura tu token Facturalo.pe para consultar la vigencia del SOAT en vivo.',
  };
}

/**
 * Resuelve la serie asignada a la sucursal o la serie por defecto
 */
export function resolveTenantSeries(tenant?: Tenant, invoiceType: 'boleta' | 'factura' = 'boleta'): string {
  const config = getFacturaloConfig();
  const isFactura = invoiceType === 'factura';
  const ops = tenant?.operations;

  if (isFactura) {
    if (ops?.billingSeriesFactura?.trim()) {
      return ops.billingSeriesFactura.trim().toUpperCase();
    }
    if (ops?.billingSeries) {
      const match = ops.billingSeries.match(/F[A-Z0-9]{3}/i);
      if (match) return match[0].toUpperCase();
    }
    return (config.defaultSeriesFactura || 'F001').toUpperCase();
  } else {
    if (ops?.billingSeriesBoleta?.trim()) {
      return ops.billingSeriesBoleta.trim().toUpperCase();
    }
    if (ops?.billingSeries) {
      const match = ops.billingSeries.match(/B[A-Z0-9]{3}/i);
      if (match) return match[0].toUpperCase();
    }
    return (config.defaultSeriesBoleta || 'B001').toUpperCase();
  }
}

/**
 * Emisión electrónica de Boleta (03) o Factura (01) vía API Facturalo.pe v3 (POST /documentos/enviar)
 */
export async function emitInvoiceFacturalo(params: {
  order: Order;
  invoiceType: 'boleta' | 'factura';
  tenant: Tenant;
  companyInfo: CompanyInfo;
  customSeries?: string;
}): Promise<FacturaloEmissionResult> {
  const config = getFacturaloConfig();
  const isFactura = params.invoiceType === 'factura';

  const defaultSeries = resolveTenantSeries(params.tenant, params.invoiceType);
  const series = (params.customSeries || defaultSeries).toUpperCase();
  const correlative = Math.floor(1000 + Math.random() * 9000);
  const serieNumero = `${series}-${correlative}`;

  const activeToken = resolveFacturaloActiveToken(config);
  const authHeader = formatFacturaloAuthHeader(activeToken);

  // Si no hay token configurado: entorno Demo/Sandbox local
  if (!authHeader) {
    const mockHash = `HASH-${Math.random().toString(36).substring(2, 10).toUpperCase()}`;
    return {
      success: true,
      serieNumero,
      externalId: `facturalo-demo-${Date.now()}`,
      hash: mockHash,
      sunatResponse: 'Comprobante simulado en modo Sandbox local (configura tu token sk_test_ o sk_live_ de Facturalo.pe).',
      pdfUrl: `https://docs.facturalo.pe/demo-preview?doc=${serieNumero}`,
      ticketPdfUrl: `https://docs.facturalo.pe/demo-ticket?doc=${serieNumero}`,
      xmlUrl: `https://docs.facturalo.pe/demo-xml?doc=${serieNumero}`,
      cdrUrl: `https://docs.facturalo.pe/demo-cdr?doc=${serieNumero}`,
      qrCode: `https://api.qrserver.com/v1/create-qr-code/?size=200x200&data=SUNAT|${series}|${correlative}|${params.order.total.toFixed(2)}`,
    };
  }

  try {
    const cleanBase = resolveFacturaloBaseUrl(config);
    const endpoint = `${cleanBase}/documentos/enviar`;

    const nowLocal = new Date();
    const localDateStr = `${nowLocal.getFullYear()}-${String(nowLocal.getMonth() + 1).padStart(2, '0')}-${String(nowLocal.getDate()).padStart(2, '0')}`;

    const rawLines: Array<{
      codigo: string;
      descripcion: string;
      cantidad: number;
      grossTotal: number;
    }> = params.order.items.map((item) => ({
      codigo: item.productId || 'ITEM',
      descripcion: item.productName,
      cantidad: Math.max(1, item.quantity),
      grossTotal: Math.max(0, Number((item.unitPrice * item.quantity).toFixed(2))),
    }));

    const deliveryFee = Math.max(0, Number((params.order.deliveryFee || 0).toFixed(2)));
    if (deliveryFee > 0) {
      rawLines.push({
        codigo: 'SERV-DELIVERY',
        descripcion: 'Servicio de Delivery',
        cantidad: 1,
        grossTotal: deliveryFee,
      });
    }

    const totalVenta = Math.max(0, Number(params.order.total.toFixed(2)));
    const grossSum = rawLines.reduce((acc, l) => acc + l.grossTotal, 0);
    const scale = grossSum > 0 ? totalVenta / grossSum : 1;

    let allocatedVenta = 0;
    const itemsV3 = rawLines.map((line, idx) => {
      const isLast = idx === rawLines.length - 1;
      const lineTotal = isLast
        ? Math.max(0, Number((totalVenta - allocatedVenta).toFixed(2)))
        : Math.max(0, Number((line.grossTotal * scale).toFixed(2)));
      allocatedVenta = Number((allocatedVenta + lineTotal).toFixed(2));
      const precioUnitario = Number((lineTotal / line.cantidad).toFixed(2));

      return {
        unidadMedida: 'NIU',
        codigo: line.codigo,
        descripcion: line.descripcion,
        cantidad: line.cantidad,
        precioUnitario,
        tipoIgv: '10',
      };
    });

    const rawDocNum = (params.order.invoiceDocument || params.order.customerDni || '').replace(/\D/g, '');
    const tipoDocumentoCliente = isFactura ? '6' : rawDocNum.length === 8 ? '1' : '0';
    const numeroDocumentoCliente = isFactura
      ? rawDocNum || '20000000001'
      : rawDocNum.length === 8
      ? rawDocNum
      : '00000000';

    // Payload oficial Facturalo.pe API v3 (https://docs.facturalo.pe)
    const payloadV3 = {
      documento: {
        sunatTransaccion: '0101',
        tipoComprobante: isFactura ? '01' : '03',
        serie: series,
        correlativo: String(correlative),
        fechaEmision: localDateStr,
        moneda: params.companyInfo?.currency === 'USD' ? 'USD' : 'PEN',
        formaPago: 'CONTADO',
        cliente: {
          tipoDocumento: tipoDocumentoCliente,
          numeroDocumento: numeroDocumentoCliente,
          denominacion:
            params.order.invoiceBusinessName || params.order.customerName || 'CLIENTES VARIOS',
          direccion: params.order.invoiceFiscalAddress || params.order.deliveryAddress || '-',
          ...(params.order.customerEmail ? { email: params.order.customerEmail } : {}),
        },
        items: itemsV3,
      },
    };

    const idempotencyKey = `kh-${params.order.id || Date.now()}-${series}-${correlative}`;

    const response = await callFacturaloApi({
      url: endpoint,
      method: 'POST',
      headers: {
        Authorization: authHeader,
        'Content-Type': 'application/json',
        Accept: 'application/json',
        'Idempotency-Key': idempotencyKey,
      },
      body: payloadV3,
    });

    if (response.ok) {
      const root = response.data || {};
      const data = root?.data || root;
      const docInfo = data?.documento || data;
      const resolvedSerie = docInfo?.serie || series;
      const resolvedCorr = docInfo?.correlativo || correlative;
      const resolvedSerieNum =
        docInfo?.numeroCompleto ||
        docInfo?.serieNumero ||
        `${resolvedSerie}-${resolvedCorr}`;

      return {
        success: true,
        serieNumero: resolvedSerieNum,
        externalId: data?.id || data?.external_id || docInfo?.id,
        hash: data?.hash || docInfo?.hash || data?.codigoHash,
        sunatResponse:
          data?.sunat?.descripcion ||
          data?.sunat_response ||
          data?.mensaje ||
          data?.estado ||
          'ACEPTADA por SUNAT',
        pdfUrl:
          data?.links?.pdf ||
          data?.archivos?.pdf ||
          data?.pdfUrl ||
          data?.pdf_url,
        ticketPdfUrl:
          data?.links?.ticket ||
          data?.archivos?.ticket ||
          data?.ticketUrl ||
          data?.links?.pdf,
        xmlUrl: data?.links?.xml || data?.archivos?.xml || data?.xmlUrl || data?.xml_url,
        cdrUrl: data?.links?.cdr || data?.archivos?.cdr || data?.cdrUrl || data?.cdr_url,
        qrCode: data?.qr || data?.qrCode,
      };
    } else {
      const err = response.data;
      return {
        success: false,
        serieNumero,
        errorMessage:
          err?.error?.message ||
          err?.message ||
          err?.mensaje ||
          `Error ${response.status} al emitir en Facturalo.pe v3.`,
      };
    }
  } catch (err: any) {
    return {
      success: false,
      serieNumero,
      errorMessage: err?.message || 'Error de conexión con Facturalo.pe v3.',
    };
  }
}

/**
 * Emisión de Nota de Crédito Electrónica (07) vía API Facturalo.pe v3 (POST /documentos/enviar)
 */
export async function emitCreditNoteFacturalo(params: {
  originalInvoice: SunatInvoiceRecord;
  motivo: string;
  tipoNotaCredito?: string; // '01' Anulación de la operación
}): Promise<FacturaloEmissionResult> {
  const config = getFacturaloConfig();
  const isOriginalFactura = params.originalInvoice.documentType === '01';
  const ncSeries = (
    isOriginalFactura
      ? config.defaultSeriesNotaCreditoFactura || 'FC01'
      : config.defaultSeriesNotaCreditoBoleta || 'BC01'
  ).toUpperCase();
  const correlative = Math.floor(1 + Math.random() * 9000);
  const serieNumero = `${ncSeries}-${String(correlative).padStart(6, '0')}`;

  const activeToken = resolveFacturaloActiveToken(config);
  const authHeader = formatFacturaloAuthHeader(activeToken);

  if (!authHeader) {
    return {
      success: true,
      serieNumero,
      externalId: `nc-demo-${Date.now()}`,
      sunatResponse: 'Nota de Crédito simulada en modo Demo/Sandbox.',
      pdfUrl: `https://docs.facturalo.pe/demo-preview?doc=${serieNumero}`,
    };
  }

  const [origSerie, origCorr] = String(params.originalInvoice.serieNumero || '').split('-');
  const nowLocal = new Date();
  const localDateStr = `${nowLocal.getFullYear()}-${String(nowLocal.getMonth() + 1).padStart(2, '0')}-${String(nowLocal.getDate()).padStart(2, '0')}`;

  const cleanBase = resolveFacturaloBaseUrl(config);
  const payload = {
    documento: {
      sunatTransaccion: '0101',
      tipoComprobante: '07',
      serie: ncSeries,
      correlativo: String(correlative),
      fechaEmision: localDateStr,
      moneda: 'PEN',
      documentoAfectado: {
        tipoComprobante: params.originalInvoice.documentType,
        serie: origSerie || (isOriginalFactura ? 'F001' : 'B001'),
        correlativo: String(Number(origCorr || 1)),
      },
      tipoNotaCredito: params.tipoNotaCredito || '01',
      motivoNota: params.motivo || 'Anulación de la operación',
      cliente: {
        tipoDocumento: isOriginalFactura ? '6' : '1',
        numeroDocumento: params.originalInvoice.customerDocument || '00000000',
        denominacion: params.originalInvoice.customerName || 'CLIENTES VARIOS',
        direccion: params.originalInvoice.customerAddress || '-',
      },
      items: [
        {
          unidadMedida: 'NIU',
          codigo: 'ANULACION',
          descripcion: `Anulación de comprobante ${params.originalInvoice.serieNumero}`,
          cantidad: 1,
          precioUnitario: Number(params.originalInvoice.total.toFixed(2)),
          tipoIgv: '10',
        },
      ],
    },
  };

  const response = await callFacturaloApi({
    url: `${cleanBase}/documentos/enviar`,
    method: 'POST',
    headers: {
      Authorization: authHeader,
      'Content-Type': 'application/json',
      Accept: 'application/json',
      'Idempotency-Key': `nc-${params.originalInvoice.id}-${Date.now()}`,
    },
    body: payload,
  });

  if (response.ok) {
    const data = response.data?.data || response.data || {};
    return {
      success: true,
      serieNumero: data?.numeroCompleto || serieNumero,
      externalId: data?.id || data?.external_id,
      hash: data?.hash,
      sunatResponse: data?.sunat?.descripcion || data?.estado || 'Nota de Crédito ACEPTADA por SUNAT',
      pdfUrl: data?.links?.pdf || data?.archivos?.pdf,
      ticketPdfUrl: data?.links?.ticket || data?.links?.pdf,
      xmlUrl: data?.links?.xml || data?.archivos?.xml,
      cdrUrl: data?.links?.cdr || data?.archivos?.cdr,
    };
  }

  return {
    success: false,
    serieNumero,
    errorMessage:
      response.data?.error?.message ||
      response.data?.message ||
      `Error ${response.status} al emitir Nota de Crédito en Facturalo.pe.`,
  };
}

/**
 * Anulación de Boleta (Resumen Diario RC) vía API Facturalo.pe v3 (POST /documentos/anular)
 */
export async function voidBoletaFacturalo(params: {
  invoice: SunatInvoiceRecord;
  motivo: string;
}): Promise<FacturaloVoidResult> {
  const config = getFacturaloConfig();
  const activeToken = resolveFacturaloActiveToken(config);
  const authHeader = formatFacturaloAuthHeader(activeToken);

  if (!authHeader) {
    return {
      success: true,
      estado: 'ANULADO',
      sunatResponse: 'Boleta anulada en modo Demo/Sandbox (Resumen Diario simulado).',
    };
  }

  const [serie, correlativo] = String(params.invoice.serieNumero || '').split('-');
  const cleanBase = resolveFacturaloBaseUrl(config);

  const response = await callFacturaloApi({
    url: `${cleanBase}/documentos/anular`,
    method: 'POST',
    headers: {
      Authorization: authHeader,
      'Content-Type': 'application/json',
      Accept: 'application/json',
    },
    body: {
      tipoComprobante: params.invoice.documentType || '03',
      serie: serie || 'B001',
      correlativo: String(Number(correlativo || 1)),
      motivo: params.motivo || 'Anulación de operación',
    },
  });

  if (response.ok) {
    const data = response.data?.data || response.data || {};
    const estado = String(data?.estado || 'ANULADO').toUpperCase();
    return {
      success: true,
      estado: estado.includes('PROCESO') ? 'EN_PROCESO' : 'ANULADO',
      ticket: data?.ticket,
      sunatResponse: data?.mensaje || data?.sunat?.descripcion || 'Baja registrada en SUNAT.',
    };
  }

  return {
    success: false,
    estado: 'ERROR',
    errorMessage:
      response.data?.error?.message ||
      response.data?.message ||
      `Error ${response.status} al anular comprobante en Facturalo.pe.`,
  };
}

/**
 * Listar documentos emitidos desde Facturalo.pe v3 (GET /empresas/documentos)
 */
export async function listDocumentsFacturalo(filters?: {
  fechaInicio?: string;
  fechaFin?: string;
  tipo?: '01' | '03' | '07';
  limite?: number;
}): Promise<{ ok: boolean; documents: FacturaloRemoteDocument[]; message?: string }> {
  const config = getFacturaloConfig();
  const activeToken = resolveFacturaloActiveToken(config);
  const authHeader = formatFacturaloAuthHeader(activeToken);

  if (!authHeader) {
    return {
      ok: false,
      documents: [],
      message: 'Configura tu token Facturalo.pe para sincronizar documentos desde la nube.',
    };
  }

  const cleanBase = resolveFacturaloBaseUrl(config);
  const qs = new URLSearchParams();
  if (filters?.fechaInicio) qs.set('fecha_inicio', filters.fechaInicio);
  if (filters?.fechaFin) qs.set('fecha_fin', filters.fechaFin);
  if (filters?.tipo) qs.set('tipo', filters.tipo);
  if (filters?.limite) qs.set('limite', String(filters.limite));

  const targetUrl = `${cleanBase}/empresas/documentos${qs.toString() ? `?${qs.toString()}` : ''}`;
  const response = await callFacturaloApi({
    url: targetUrl,
    method: 'GET',
    headers: {
      Authorization: authHeader,
      Accept: 'application/json',
    },
  });

  if (!response.ok) {
    return {
      ok: false,
      documents: [],
      message: response.data?.message || `Error HTTP ${response.status}`,
    };
  }

  const rawList = Array.isArray(response.data?.data)
    ? response.data.data
    : Array.isArray(response.data?.documentos)
    ? response.data.documentos
    : Array.isArray(response.data)
    ? response.data
    : [];

  const documents: FacturaloRemoteDocument[] = rawList.map((d: any) => ({
    id: String(d.id || d.uuid || `${d.serie}-${d.correlativo}`),
    tipoComprobante: String(d.tipoComprobante || d.tipo_comprobante || '03'),
    serie: String(d.serie || ''),
    correlativo: String(d.correlativo || ''),
    serieNumero: d.numeroCompleto || `${d.serie || ''}-${d.correlativo || ''}`,
    fechaEmision: d.fechaEmision || d.fecha_emision || new Date().toISOString().split('T')[0],
    clienteDocumento: d.cliente?.numeroDocumento || d.clienteDocumento || '-',
    clienteNombre: d.cliente?.denominacion || d.clienteNombre || 'CLIENTES VARIOS',
    total: Number(d.total || d.montoTotal || 0),
    estado: String(d.estado || 'ACEPTADA'),
    pdfUrl: d.links?.pdf || d.pdfUrl,
    ticketPdfUrl: d.links?.ticket || d.ticketUrl,
    xmlUrl: d.links?.xml || d.xmlUrl,
    cdrUrl: d.links?.cdr || d.cdrUrl,
  }));

  return { ok: true, documents };
}

/**
 * Envía un comprobante electrónico (resumen + PDF adjunto) al WhatsApp del cliente
 * usando la API de WhatsApp configurada en el ERP (Meta Cloud / 360dialog / Octuvia).
 */
export async function sendInvoiceViaWhatsApp(params: {
  phone: string;
  invoice: SunatInvoiceRecord;
  branchId?: string;
  brandName?: string;
}): Promise<{ ok: boolean; mode?: 'pdf_and_text' | 'text_only'; error?: string }> {
  const normalizedPhone = normalizeWhatsAppPhone(params.phone);
  if (!normalizedPhone) {
    return { ok: false, error: 'Ingresa un número de WhatsApp válido (ej. 999888777 o 51999888777).' };
  }

  const waCfg = loadWhatsAppConfig();
  const endpoint = buildWhatsAppEndpoint(waCfg.realtimeServerUrl, '/api/whatsapp/send-invoice');

  try {
    const resp = await fetch(endpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
        ...getAuthHeaders(),
      },
      signal: AbortSignal.timeout(15000),
      body: JSON.stringify({
        phone: normalizedPhone,
        branchId: params.branchId || params.invoice.tenantId,
        brandName: params.brandName || '',
        invoice: {
          serieNumero: params.invoice.serieNumero,
          documentType: params.invoice.documentType,
          customerName: params.invoice.customerName,
          customerDocument: params.invoice.customerDocument,
          subtotal: params.invoice.subtotal,
          igv: params.invoice.igv,
          total: params.invoice.total,
          orderNumber: params.invoice.orderNumber,
          pdfUrl: params.invoice.pdfUrl,
          ticketPdfUrl: params.invoice.ticketPdfUrl,
          xmlUrl: params.invoice.xmlUrl,
          cdrUrl: params.invoice.cdrUrl,
        },
      }),
    });
    const data = await resp.json().catch(() => ({}));
    if (!resp.ok || !data?.ok) {
      return { ok: false, error: data?.error || `Error HTTP ${resp.status} enviando comprobante por WhatsApp.` };
    }
    return { ok: true, mode: data.mode || 'pdf_and_text' };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'No se pudo conectar con el servidor de WhatsApp.',
    };
  }
}
