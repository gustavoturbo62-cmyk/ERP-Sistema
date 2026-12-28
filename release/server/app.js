/**
 * GastroERP - Servidor Real-Time SSE para cPanel
 * Diseñado para alta concurrencia (20+ sucursales y miles de pantallas)
 * Cero dependencias externas.
 */

const http = require('http');
const url = require('url');
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const { handleWhatsAppRoute, handleFacturaloWebhookEvent } = require('./whatsappEngine');
const { handleCopilotRoute } = require('./copilotRoutes');

// Carga configuración generada por el instalador (server/config.json) si existe
try {
  const localCfgPath = path.join(__dirname, 'config.json');
  if (fs.existsSync(localCfgPath)) {
    const localCfg = JSON.parse(fs.readFileSync(localCfgPath, 'utf8'));
    if (localCfg && typeof localCfg === 'object') {
      for (const [k, v] of Object.entries(localCfg)) {
        if (v !== undefined && v !== null && v !== '' && !process.env[k]) {
          process.env[k] = String(v);
        }
      }
    }
  }
} catch (err) {
  console.warn('[GastroERP Realtime Node.js] No se pudo leer server/config.json:', err.message);
}

const PORT = process.env.PORT || 3000;
const MAX_CLIENTS = Number.parseInt(process.env.ERP_MAX_SSE_CLIENTS || '2000', 10);
const MAX_CLIENTS_PER_IP = Number.parseInt(process.env.ERP_MAX_SSE_PER_IP || '80', 10);
const RATE_LIMIT_WINDOW_MS = 60_000;
const RATE_LIMIT_MAX_REQ = Number.parseInt(process.env.ERP_RATE_LIMIT_PER_MIN || '400', 10);
const MAX_BODY_BYTES = 5 * 1024 * 1024;
const RAW_ALLOWED_ORIGIN = String(process.env.CORS_ALLOWED_ORIGIN || '').trim();
const ALLOWED_ORIGINS = RAW_ALLOWED_ORIGIN
  ? RAW_ALLOWED_ORIGIN.split(',').map(s => s.trim()).filter(Boolean)
  : [];
const clients = new Map(); // clientId -> { res, branchId, ip, connectedAt }
const ipRateWindows = new Map(); // ip -> { count, resetAt }
const driverFleetMap = new Map(); // driverId -> { driverId, driverName, tenantId, lat, lng, heading, speedKmh, accuracyM, batteryPct, status, activeOrderId, timestamp }
const driverTrailsMap = new Map(); // driverId -> Array<{ lat, lng, speedKmh, heading, status, orderId, timestamp }>

const TRUST_PROXY = String(process.env.TRUST_PROXY || '').trim() === '1';
const DRIVER_TRAIL_TTL_MS = 24 * 60 * 60 * 1000;
const MAX_TRACKED_DRIVERS = 500;

function getClientIp(req) {
  if (TRUST_PROXY) {
    const fwd = req.headers['x-forwarded-for'];
    if (typeof fwd === 'string' && fwd.trim()) {
      return fwd.split(',')[0].trim().slice(0, 64);
    }
  }
  return String(req.socket?.remoteAddress || 'unknown').slice(0, 64);
}

function isLocalIp(ip) {
  return ip === '127.0.0.1' || ip === '::1' || ip === '::ffff:127.0.0.1';
}

function isRateLimited(ip) {
  if (isLocalIp(ip)) return false;
  const now = Date.now();
  const entry = ipRateWindows.get(ip);
  if (!entry || now >= entry.resetAt) {
    ipRateWindows.set(ip, { count: 1, resetAt: now + RATE_LIMIT_WINDOW_MS });
    return false;
  }
  entry.count += 1;
  return entry.count > RATE_LIMIT_MAX_REQ;
}

function countClientsForIp(ip) {
  let count = 0;
  for (const client of clients.values()) {
    if (client.ip === ip) count += 1;
  }
  return count;
}

const NATIVE_CAPACITOR_ORIGINS = new Set([
  'https://localhost',
  'http://localhost',
  'capacitor://localhost',
  'ionic://localhost',
]);

function resolveAllowedCorsOrigin(req) {
  const reqOrigin = typeof req.headers.origin === 'string' ? req.headers.origin.trim() : '';
  if (ALLOWED_ORIGINS.includes('*')) {
    return '*';
  }
  if (reqOrigin && NATIVE_CAPACITOR_ORIGINS.has(reqOrigin)) {
    return reqOrigin;
  }
  if (ALLOWED_ORIGINS.length > 0) {
    return reqOrigin && ALLOWED_ORIGINS.includes(reqOrigin) ? reqOrigin : '';
  }
  // Sin CORS_ALLOWED_ORIGIN explícito: permitir únicamente mismo origen (host == origin host)
  if (reqOrigin && req.headers.host) {
    try {
      const originHost = new URL(reqOrigin).host;
      if (originHost === req.headers.host) {
        return reqOrigin;
      }
    } catch {
      return '';
    }
  }
  return '';
}

function applySecurityHeaders(res) {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('Content-Security-Policy', "default-src 'none'; frame-ancestors 'none'");
}

function safeTokenEquals(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string' || a.length === 0 || b.length === 0) {
    return false;
  }
  const bufA = Buffer.from(a, 'utf8');
  const bufB = Buffer.from(b, 'utf8');
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

let cachedPhpTokenSecret = null;
function resolvePhpTokenSecret() {
  if (process.env.TOKEN_SECRET && String(process.env.TOKEN_SECRET).trim()) {
    return String(process.env.TOKEN_SECRET).trim();
  }
  if (cachedPhpTokenSecret !== null) return cachedPhpTokenSecret;
  const candidates = [
    path.join(__dirname, '..', 'public', 'api', '.token_secret.php'),
    path.join(__dirname, '..', 'api', '.token_secret.php'),
  ];
  for (const file of candidates) {
    try {
      if (fs.existsSync(file)) {
        const content = fs.readFileSync(file, 'utf8');
        const m = content.match(/return\s+['"]([A-Za-z0-9_=-]{32,})['"]\s*;/);
        if (m && m[1]) {
          cachedPhpTokenSecret = m[1];
          return cachedPhpTokenSecret;
        }
      }
    } catch {
      // ignore unreadable candidate
    }
  }
  cachedPhpTokenSecret = '';
  return '';
}

function extractCookieValue(req, cookieName) {
  const rawCookie = typeof req.headers.cookie === 'string' ? req.headers.cookie : '';
  if (!rawCookie) return '';
  const parts = rawCookie.split(';');
  for (const part of parts) {
    const eqIdx = part.indexOf('=');
    if (eqIdx === -1) continue;
    const key = part.slice(0, eqIdx).trim();
    if (key === cookieName) {
      try {
        return decodeURIComponent(part.slice(eqIdx + 1).trim());
      } catch {
        return part.slice(eqIdx + 1).trim();
      }
    }
  }
  return '';
}

function verifyErpStaffToken(req) {
  const cookieToken = extractCookieValue(req, 'kh_erp_session');
  const providedToken = String(
    cookieToken || req.headers['x-erp-token'] || req.headers['authorization'] || ''
  )
    .replace(/^Bearer\s+/i, '')
    .trim();
  if (!providedToken) return false;

  const sharedSecret = String(process.env.ERP_REALTIME_SECRET || '').trim();
  if (sharedSecret && safeTokenEquals(providedToken, sharedSecret)) {
    return true;
  }

  const secret = resolvePhpTokenSecret();
  if (!secret || !providedToken.includes('.')) return false;
  const dotIdx = providedToken.indexOf('.');
  const payloadB64 = providedToken.slice(0, dotIdx);
  const sigB64 = providedToken.slice(dotIdx + 1);
  if (!payloadB64 || !sigB64) return false;

  const expectedSig = crypto
    .createHmac('sha256', secret)
    .update(payloadB64)
    .digest('base64')
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/g, '');
  if (!safeTokenEquals(sigB64, expectedSig)) return false;

  try {
    const padded = payloadB64.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - (payloadB64.length % 4)) % 4);
    const decoded = JSON.parse(Buffer.from(padded, 'base64').toString('utf8'));
    if (!decoded || typeof decoded.exp !== 'number' || decoded.exp * 1000 < Date.now()) {
      return false;
    }
    if (decoded.typ !== 'staff' || decoded.role === 'customer' || !String(decoded.roleId || '').trim()) {
      return false;
    }
    return true;
  } catch {
    return false;
  }
}

// Heartbeat cada 15 segundos y limpieza de ventanas de rate limit expiradas
const heartbeatTimer = setInterval(() => {
  const now = Date.now();
  for (const [ip, entry] of ipRateWindows.entries()) {
    if (now >= entry.resetAt) {
      ipRateWindows.delete(ip);
    }
  }
  for (const [driverId, ping] of driverFleetMap.entries()) {
    const ts = Date.parse(ping?.timestamp || '');
    if (!Number.isFinite(ts) || now - ts > DRIVER_TRAIL_TTL_MS) {
      driverFleetMap.delete(driverId);
      driverTrailsMap.delete(driverId);
    }
  }
  const pingData = `: ping ${now}\n\n`;
  for (const [clientId, client] of clients.entries()) {
    try {
      client.res.write(pingData);
    } catch  {
      clients.delete(clientId);
    }
  }
}, 15000);
heartbeatTimer.unref();

const server = http.createServer((req, res) => {
  const parsedUrl = url.parse(req.url || '/', true);
  const pathname = (parsedUrl.pathname || '/').toLowerCase().replace(/\/+$/, '') || '/';
  const apiPathname = pathname.startsWith('/realtime/api/')
    ? pathname.slice('/realtime'.length)
    : pathname;
  const clientIp = getClientIp(req);

  // Cabeceras de seguridad y CORS restrictivo
  applySecurityHeaders(res);
  const corsOrigin = resolveAllowedCorsOrigin(req);
  if (corsOrigin) {
    res.setHeader('Access-Control-Allow-Origin', corsOrigin);
    if (corsOrigin !== '*') {
      res.setHeader('Vary', 'Origin');
      res.setHeader('Access-Control-Allow-Credentials', 'true');
    }
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization, X-Client-Id, X-ERP-Token');
  }

  if (req.method === 'OPTIONS') {
    res.writeHead(204);
    res.end();
    return;
  }

  const isBroadcastRoute = (pathname === '/broadcast' || pathname === '/realtime/broadcast') && req.method === 'POST';
  if (!isBroadcastRoute && isRateLimited(clientIp)) {
    res.writeHead(429, { 'Content-Type': 'application/json', 'Retry-After': '60' });
    res.end(JSON.stringify({ success: false, error: 'Too many requests' }));
    return;
  }

  // 1. CANAL SSE STREAMING (rutas exactas)
  if ((pathname === '/stream' || pathname === '/realtime/stream') && req.method === 'GET') {
    const streamTokenSecret = String(
      process.env.ERP_STREAM_TOKEN ||
      (process.env.ERP_SSE_REQUIRE_TOKEN === 'true' ? process.env.ERP_REALTIME_SECRET || '' : '')
    ).trim();
    if (streamTokenSecret) {
      const providedStreamToken = String(
        parsedUrl.query.token || req.headers['x-erp-token'] || req.headers['authorization'] || ''
      )
        .replace(/^Bearer\s+/i, '')
        .trim();
      if (!safeTokenEquals(providedStreamToken, streamTokenSecret)) {
        res.writeHead(401, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ success: false, error: 'Unauthorized SSE stream' }));
        return;
      }
    }

    if (clients.size >= MAX_CLIENTS || countClientsForIp(clientIp) >= MAX_CLIENTS_PER_IP) {
      res.writeHead(503, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ success: false, error: 'Too many active SSE connections' }));
      return;
    }

    const rawClientId = String(parsedUrl.query.clientId || '').replace(/[^A-Za-z0-9_-]/g, '').slice(0, 64);
    const clientId = rawClientId || `cli_${Date.now()}_${crypto.randomBytes(4).toString('hex')}`;
    const branchId = String(parsedUrl.query.branchId || 'all').replace(/[^A-Za-z0-9_-]/g, '').slice(0, 64) || 'all';

    // Cerrar conexión anterior si el mismo clientId se reconecta
    const existingClient = clients.get(clientId);
    if (existingClient) {
      try {
        existingClient.res.end();
      } catch {
        // ignore
      }
      clients.delete(clientId);
    }

    try {
      req.socket?.setTimeout?.(0);
      req.socket?.setKeepAlive?.(true, 15000);
    } catch {
      // ignore
    }

    // No enviar 'Connection: keep-alive' (prohibido en HTTP/2 RFC 7540 y provoca ERR_HTTP2_PROTOCOL_ERROR)
    res.writeHead(200, {
      'Content-Type': 'text/event-stream; charset=utf-8',
      'Cache-Control': 'no-cache, no-transform',
      'X-Accel-Buffering': 'no', // Vital para evitar buffering en Nginx/LiteSpeed cPanel
    });
    if (typeof res.flushHeaders === 'function') {
      res.flushHeaders();
    }

    // Enviar frame de conexión
    res.write(`data: ${JSON.stringify({ action: 'connected', clientId, connectedAt: new Date().toISOString() })}\n\n`);

    clients.set(clientId, { res, branchId, ip: clientIp, connectedAt: Date.now() });

    const cleanup = () => {
      const current = clients.get(clientId);
      if (current && current.res === res) {
        clients.delete(clientId);
      }
    };
    req.on('close', cleanup);
    req.on('error', cleanup);
    res.on('error', cleanup);
    return;
  }

  // 2. BROADCAST DE EVENTOS (rutas exactas, secreto obligatorio)
  if ((pathname === '/broadcast' || pathname === '/realtime/broadcast') && req.method === 'POST') {
    const sharedSecret = String(process.env.ERP_REALTIME_SECRET || '').trim();
    if (!sharedSecret) {
      res.writeHead(503, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ success: false, error: 'Realtime broadcast secret not configured' }));
      return;
    }

    const providedToken = String(req.headers['x-erp-token'] || req.headers['authorization'] || '')
      .replace(/^Bearer\s+/i, '')
      .trim();
    if (!safeTokenEquals(providedToken, sharedSecret)) {
      res.writeHead(401, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ success: false, error: 'Unauthorized realtime broadcast' }));
      return;
    }

    const chunks = [];
    let totalBytes = 0;
    let aborted = false;

    req.on('data', chunk => {
      if (aborted) return;
      totalBytes += chunk.length;
      if (totalBytes > MAX_BODY_BYTES) {
        aborted = true;
        res.writeHead(413, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ success: false, error: 'Payload Too Large (max 5MB)' }));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });

    req.on('end', () => {
      if (aborted) return;
      try {
        const body = Buffer.concat(chunks).toString('utf8');
        const payload = JSON.parse(body || '{}');
        if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
          res.writeHead(400, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ success: false, error: 'Invalid payload object' }));
          return;
        }

        const rawMessage = `data: ${JSON.stringify(payload)}\n\n`;
        const senderId = payload.senderId;
        const targetBranch = payload.branchId;

        let delivered = 0;
        for (const [clientId, client] of clients.entries()) {
          if (senderId && clientId === senderId) continue;
          if (targetBranch && targetBranch !== 'all' && client.branchId !== 'all' && client.branchId !== targetBranch) {
            continue;
          }
          try {
            client.res.write(rawMessage);
            delivered++;
          } catch  {
            clients.delete(clientId);
          }
        }

        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ success: true, delivered, totalClients: clients.size }));
      } catch  {
        res.writeHead(400, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ success: false, error: 'Invalid JSON' }));
      }
    });
    return;
  }

  // 2B. CULQI TOKENIZATION: Guardar tarjeta (Customer + Card)
  if (apiPathname === '/api/culqi/save-card' && req.method === 'POST') {
    const chunks = [];
    let bodyBytes = 0;
    let aborted = false;

    req.on('data', chunk => {
      bodyBytes += chunk.length;
      if (bodyBytes > MAX_BODY_BYTES) {
        aborted = true;
        res.writeHead(413, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ ok: false, error: 'Payload too large' }));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });

    req.on('end', async () => {
      if (aborted) return;
      try {
        const payload = JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}');
        const secretKey = String(process.env.CULQI_SECRET_KEY || '').trim();
        if (!secretKey) {
          res.writeHead(200, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ ok: false, reason: 'missing_secret_key' }));
          return;
        }

        const {
          email,
          firstName = 'Cliente',
          lastName = 'Gastro',
          phoneNumber = '999999999',
          address = 'Lima, Peru',
          addressCity = 'Lima',
          countryCode = 'PE',
          tokenId,
          existingCustomerId,
        } = payload;

        if (!email || !tokenId) {
          res.writeHead(400, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ ok: false, error: 'email y tokenId son requeridos' }));
          return;
        }

        let customerId = existingCustomerId || '';
        if (!customerId) {
          const custResp = await fetch('https://api.culqi.com/v2/customers', {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${secretKey}`,
            },
            body: JSON.stringify({
              first_name: String(firstName).slice(0, 50),
              last_name: String(lastName).slice(0, 50),
              email: String(email).trim(),
              address: String(address).slice(0, 100),
              address_city: String(addressCity).slice(0, 30),
              country_code: countryCode,
              phone_number: String(phoneNumber).replace(/\D/g, '').slice(-9) || '999999999',
            }),
          });
          const custData = await custResp.json();
          if (!custResp.ok || !custData?.id) {
            res.writeHead(400, { 'Content-Type': 'application/json' });
            res.end(JSON.stringify({ ok: false, error: custData?.user_message || custData?.merchant_message || 'Error al crear cliente en Culqi' }));
            return;
          }
          customerId = custData.id;
        }

        const cardResp = await fetch('https://api.culqi.com/v2/cards', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${secretKey}`,
          },
          body: JSON.stringify({
            customer_id: customerId,
            token_id: tokenId,
          }),
        });
        const cardData = await cardResp.json();
        if (!cardResp.ok || !cardData?.id) {
          res.writeHead(400, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ ok: false, error: cardData?.user_message || cardData?.merchant_message || 'Error al guardar tarjeta en Culqi' }));
          return;
        }

        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(
          JSON.stringify({
            ok: true,
            mode: 'live_culqi',
            customerId,
            cardId: cardData.id,
            brand: cardData?.source?.iin?.card_brand || undefined,
            last4: cardData?.source?.last_four || undefined,
          })
        );
      } catch (err) {
        res.writeHead(500, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ ok: false, error: err?.message || 'Error interno en Culqi save-card' }));
      }
    });
    return;
  }

  // 2C. CULQI ONE-CLICK CHARGE: Cobrar con tarjeta guardada (crd_...)
  if (apiPathname === '/api/culqi/charge-saved' && req.method === 'POST') {
    const chunks = [];
    let bodyBytes = 0;
    let aborted = false;

    req.on('data', chunk => {
      bodyBytes += chunk.length;
      if (bodyBytes > MAX_BODY_BYTES) {
        aborted = true;
        res.writeHead(413, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ ok: false, error: 'Payload too large' }));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });

    req.on('end', async () => {
      if (aborted) return;
      try {
        const payload = JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}');
        const secretKey = String(process.env.CULQI_SECRET_KEY || '').trim();
        if (!secretKey) {
          res.writeHead(200, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ ok: false, reason: 'missing_secret_key' }));
          return;
        }

        const { amountCents, currencyCode = 'PEN', email, sourceId, description = 'Pedido Gastro Restaurante' } = payload;
        if (!amountCents || !email || !sourceId) {
          res.writeHead(400, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ ok: false, error: 'amountCents, email y sourceId son requeridos' }));
          return;
        }

        const chargeResp = await fetch('https://api.culqi.com/v2/charges', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${secretKey}`,
          },
          body: JSON.stringify({
            amount: Number(amountCents),
            currency_code: currencyCode,
            email: String(email).trim(),
            source_id: String(sourceId).trim(),
            description: String(description).slice(0, 80),
          }),
        });
        const chargeData = await chargeResp.json();
        if (!chargeResp.ok || !chargeData?.id) {
          res.writeHead(400, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ ok: false, error: chargeData?.user_message || chargeData?.merchant_message || 'Cargo rechazado por Culqi' }));
          return;
        }

        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(
          JSON.stringify({
            ok: true,
            chargeId: chargeData.id,
            referenceCode: chargeData.reference_code || chargeData.id,
          })
        );
      } catch (err) {
        res.writeHead(500, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ ok: false, error: err?.message || 'Error interno en Culqi charge-saved' }));
      }
    });
    return;
  }

  // 2C-MP. MERCADO PAGO CHECKOUT PRO + YAPE DIRECTO (Crear preferencia, cobrar Yape, verificar pago y probar conexión)
  if (
    (apiPathname === '/api/mercadopago/create-preference' ||
      apiPathname === '/api/mercadopago/charge-yape' ||
      apiPathname === '/api/mercadopago/verify-payment' ||
      apiPathname === '/api/mercadopago/test-connection') &&
    req.method === 'POST'
  ) {
    const chunks = [];
    let bodyBytes = 0;
    let aborted = false;

    req.on('data', chunk => {
      bodyBytes += chunk.length;
      if (bodyBytes > MAX_BODY_BYTES) {
        aborted = true;
        res.writeHead(413, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ ok: false, error: 'Payload demasiado grande' }));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });

    req.on('end', async () => {
      if (aborted) return;
      try {
        const payload = JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}');
        const accessToken = String(payload.accessToken || process.env.MERCADOPAGO_ACCESS_TOKEN || '').trim();
        if (!accessToken) {
          res.writeHead(400, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ ok: false, error: 'Access Token de Mercado Pago no configurado.' }));
          return;
        }

        if (apiPathname === '/api/mercadopago/test-connection') {
          const meResp = await fetch('https://api.mercadopago.com/users/me', {
            headers: { Authorization: `Bearer ${accessToken}` },
          });
          const meData = await meResp.json();
          if (!meResp.ok) {
            res.writeHead(400, { 'Content-Type': 'application/json' });
            res.end(JSON.stringify({ ok: false, error: meData?.message || 'Credenciales inválidas en Mercado Pago' }));
            return;
          }
          res.writeHead(200, { 'Content-Type': 'application/json' });
          res.end(
            JSON.stringify({
              ok: true,
              userId: meData.id,
              nickname: meData.nickname || '',
              email: meData.email || '',
              siteId: meData.site_id || '',
              yapeSupported: String(meData.site_id || '').toUpperCase() === 'MPE',
            })
          );
          return;
        }

        if (apiPathname === '/api/mercadopago/charge-yape') {
          const token = String(payload.token || '').trim();
          const amount = Math.round(Number(payload.amount || payload.transaction_amount || 0) * 100) / 100;
          const email = String(payload.email || payload.customerEmail || '').trim() || 'cliente@pizzakhalessi.com';
          if (!token || !Number.isFinite(amount) || amount <= 0) {
            res.writeHead(400, { 'Content-Type': 'application/json' });
            res.end(JSON.stringify({ ok: false, error: 'Token de Yape o monto inválido.' }));
            return;
          }
          const payResp = await fetch('https://api.mercadopago.com/v1/payments', {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${accessToken}`,
              'X-Idempotency-Key': `mp-yape-${token.slice(0, 16)}-${Date.now()}`,
            },
            body: JSON.stringify({
              transaction_amount: amount,
              token,
              description: String(payload.description || 'Pedido Tienda').slice(0, 250),
              installments: 1,
              payment_method_id: 'yape',
              ...(payload.orderId || payload.orderNumber
                ? { external_reference: String(payload.orderId || payload.orderNumber) }
                : {}),
              payer: { email },
            }),
          });
          const payData = await payResp.json();
          if (!payResp.ok || String(payData?.status || '').toLowerCase() !== 'approved') {
            const causeMsg = payData?.cause?.[0]?.description || payData?.message || `Pago Yape rechazado (${payData?.status_detail || 'error'})`;
            res.writeHead(400, { 'Content-Type': 'application/json' });
            res.end(JSON.stringify({ ok: false, status: payData?.status, statusDetail: payData?.status_detail, error: causeMsg }));
            return;
          }
          res.writeHead(200, { 'Content-Type': 'application/json' });
          res.end(
            JSON.stringify({
              ok: true,
              status: 'approved',
              statusDetail: payData.status_detail || '',
              paymentId: String(payData.id || ''),
              reference: `MP-YAPE-${payData.id}`,
              paymentMethodId: 'yape',
            })
          );
          return;
        }

        if (apiPathname === '/api/mercadopago/verify-payment') {
          const paymentId = String(payload.paymentId || '').trim();
          if (!paymentId) {
            res.writeHead(400, { 'Content-Type': 'application/json' });
            res.end(JSON.stringify({ ok: false, error: 'Falta paymentId' }));
            return;
          }
          const payResp = await fetch(`https://api.mercadopago.com/v1/payments/${encodeURIComponent(paymentId)}`, {
            headers: { Authorization: `Bearer ${accessToken}` },
          });
          const payData = await payResp.json();
          if (!payResp.ok) {
            res.writeHead(400, { 'Content-Type': 'application/json' });
            res.end(JSON.stringify({ ok: false, error: payData?.message || 'Error consultando pago en Mercado Pago' }));
            return;
          }
          const status = String(payData.status || '').toLowerCase();
          res.writeHead(200, { 'Content-Type': 'application/json' });
          res.end(
            JSON.stringify({
              ok: status === 'approved',
              status,
              statusDetail: payData.status_detail || '',
              paymentId: String(payData.id || paymentId),
              reference: `MP-${payData.id || paymentId}`,
              paymentMethodId: payData.payment_method_id || '',
              externalRef: payData.external_reference || '',
              orderId: payload.orderId || payData?.metadata?.order_id || payData.external_reference || '',
            })
          );
          return;
        }

        // create-preference
        const orderId = String(payload.orderId || '').trim();
        const orderNumber = String(payload.orderNumber || `PED-${Date.now()}`).trim();
        const totalSoles = Math.round(Number(payload.total || 0) * 100) / 100;
        if (!Number.isFinite(totalSoles) || totalSoles <= 0) {
          res.writeHead(400, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ ok: false, error: 'El monto total debe ser mayor a S/ 0.00' }));
          return;
        }

        const backUrlBase = String(payload.backUrlBase || 'http://localhost:5173/').trim();
        const buildBackUrl = (mpStatus) => {
          const u = new URL(backUrlBase);
          u.searchParams.set('mp_return', '1');
          u.searchParams.set('mp_status', mpStatus);
          u.searchParams.set('mp_order', orderId || orderNumber);
          return u.toString();
        };

        const successUrl = buildBackUrl('approved');
        const failureUrl = buildBackUrl('failure');
        const pendingUrl = buildBackUrl('pending');
        const isPublicHttps = /^https:\/\//i.test(successUrl) && !/localhost|127\.0\.0\.1/i.test(successUrl);

        const prefBody = {
          items: [
            {
              title: `Pedido ${orderNumber}`.slice(0, 250),
              quantity: 1,
              unit_price: totalSoles,
              currency_id: 'PEN',
            },
          ],
          external_reference: orderId || orderNumber,
          back_urls: { success: successUrl, failure: failureUrl, pending: pendingUrl },
          binary_mode: payload.binaryMode !== false,
          metadata: { order_id: orderId, order_number: orderNumber, tenant_id: String(payload.tenantId || '') },
        };
        if (payload.customerName || payload.customerEmail) {
          prefBody.payer = {
            ...(payload.customerName ? { name: String(payload.customerName) } : {}),
            ...(payload.customerEmail ? { email: String(payload.customerEmail) } : {}),
          };
        }
        if (payload.autoReturn !== false && isPublicHttps) {
          prefBody.auto_return = 'approved';
        }
        if (payload.webhookUrl && /^https:\/\//i.test(payload.webhookUrl) && !/localhost|127\.0\.0\.1/i.test(payload.webhookUrl)) {
          prefBody.notification_url = String(payload.webhookUrl);
        }

        const prefResp = await fetch('https://api.mercadopago.com/checkout/preferences', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${accessToken}`,
          },
          body: JSON.stringify(prefBody),
        });
        const prefData = await prefResp.json();
        if (!prefResp.ok || !prefData?.id) {
          res.writeHead(400, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ ok: false, error: prefData?.message || 'Error al crear preferencia en Mercado Pago' }));
          return;
        }

        const env = payload.environment === 'live' ? 'live' : 'test';
        const checkoutUrl = env === 'test' && prefData.sandbox_init_point ? prefData.sandbox_init_point : prefData.init_point;
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(
          JSON.stringify({
            ok: true,
            preferenceId: String(prefData.id),
            initPoint: prefData.init_point || '',
            sandboxInitPoint: prefData.sandbox_init_point || '',
            checkoutUrl: checkoutUrl || '',
            environment: env,
          })
        );
      } catch (err) {
        res.writeHead(500, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ ok: false, error: err?.message || 'Error interno en Mercado Pago' }));
      }
    });
    return;
  }

  // 2C-FLOW. FLOW PERÚ (Yape One Shot, Plin QR y Tarjetas)
  if (
    (apiPathname === '/api/flow/create-payment' ||
      apiPathname === '/api/flow/verify-payment' ||
      apiPathname === '/api/flow/test-connection') &&
    req.method === 'POST'
  ) {
    const chunks = [];
    let bodyBytes = 0;
    let aborted = false;

    req.on('data', chunk => {
      bodyBytes += chunk.length;
      if (bodyBytes > MAX_BODY_BYTES) {
        aborted = true;
        res.writeHead(413, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ ok: false, error: 'Payload demasiado grande' }));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });

    req.on('end', async () => {
      if (aborted) return;
      try {
        const payload = JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}');
        const apiKey = String(payload.apiKey || process.env.FLOW_API_KEY || '').trim();
        const secretKey = String(payload.secretKey || process.env.FLOW_SECRET_KEY || '').trim();
        const env = payload.environment === 'live' ? 'live' : 'test';
        const baseUrl = env === 'live' ? 'https://www.flow.cl/api' : 'https://sandbox.flow.cl/api';

        if (!apiKey || !secretKey) {
          res.writeHead(400, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ ok: false, error: 'Configura API Key y Secret Key de Flow.' }));
          return;
        }

        const signFlow = (params) => {
          const keys = Object.keys(params).filter((k) => k !== 's').sort();
          const toSign = keys.map((k) => `${k}${params[k]}`).join('');
          return crypto.createHmac('sha256', secretKey).update(toSign).digest('hex');
        };

        if (apiPathname === '/api/flow/test-connection') {
          const p = { apiKey, commerceId: `PING-TEST-${Date.now()}` };
          p.s = signFlow(p);
          const qs = new URLSearchParams(p).toString();
          const r = await fetch(`${baseUrl}/payment/getStatusByCommerceId?${qs}`);
          const d = await r.json().catch(() => ({}));
          const msg = String(d?.message || '');
          const isAuthErr = r.status === 401 || r.status === 403 || /apikey|signature|firma/i.test(msg) || Number(d?.code) === 101;
          if (isAuthErr) {
            res.writeHead(400, { 'Content-Type': 'application/json' });
            res.end(JSON.stringify({ ok: false, error: msg || 'Credenciales Flow inválidas' }));
            return;
          }
          res.writeHead(200, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ ok: true, environment: env, message: `Conexión autenticada con Flow (${env})` }));
          return;
        }

        if (apiPathname === '/api/flow/verify-payment') {
          const token = String(payload.token || '').trim();
          if (!token) {
            res.writeHead(400, { 'Content-Type': 'application/json' });
            res.end(JSON.stringify({ ok: false, error: 'Falta token de Flow' }));
            return;
          }
          const p = { apiKey, token };
          p.s = signFlow(p);
          const r = await fetch(`${baseUrl}/payment/getStatus?${new URLSearchParams(p).toString()}`);
          const d = await r.json().catch(() => ({}));
          if (!r.ok) {
            res.writeHead(400, { 'Content-Type': 'application/json' });
            res.end(JSON.stringify({ ok: false, error: d?.message || 'Error consultando pago en Flow' }));
            return;
          }
          const stCode = Number(d?.status || 0);
          res.writeHead(200, { 'Content-Type': 'application/json' });
          res.end(
            JSON.stringify({
              ok: stCode === 2,
              status: stCode === 2 ? 'paid' : stCode === 1 ? 'pending' : 'rejected',
              flowOrder: String(d?.flowOrder || token),
              reference: `FLOW-${d?.flowOrder || token}`,
              media: d?.paymentData?.media || 'Flow',
              orderId: payload.orderId || d?.commerceOrder || '',
            })
          );
          return;
        }

        // create-payment
        const orderId = String(payload.orderId || '').trim();
        const orderNumber = String(payload.orderNumber || `PED-${Date.now()}`).trim();
        const total = Math.round(Number(payload.total || 0) * 100) / 100;
        if (!Number.isFinite(total) || total <= 0) {
          res.writeHead(400, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ ok: false, error: 'El monto debe ser mayor a S/ 0.00' }));
          return;
        }
        const backUrlBase = String(payload.backUrlBase || 'http://localhost:5173/').trim();
        const flowParams = {
          apiKey,
          commerceOrder: (orderId || orderNumber).slice(0, 45),
          subject: `Pedido ${orderNumber}`.slice(0, 250),
          currency: String(payload.currency || 'PEN'),
          amount: total.toFixed(2),
          email: String(payload.customerEmail || '').trim() || 'cliente@pizzakhalessi.com',
          paymentMethod: String(payload.paymentMethodId || 9),
          urlConfirmation: String(payload.webhookUrl || backUrlBase),
          urlReturn: backUrlBase,
        };
        flowParams.s = signFlow(flowParams);

        const r = await fetch(`${baseUrl}/payment/create`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
          body: new URLSearchParams(flowParams).toString(),
        });
        const d = await r.json().catch(() => ({}));
        if (!r.ok || !d?.url || !d?.token) {
          res.writeHead(400, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ ok: false, error: d?.message || 'Flow rechazó la creación del pago' }));
          return;
        }
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(
          JSON.stringify({
            ok: true,
            token: String(d.token),
            flowOrder: String(d.flowOrder || ''),
            checkoutUrl: `${String(d.url).replace(/\?+$/, '')}?token=${encodeURIComponent(String(d.token))}`,
            environment: env,
          })
        );
      } catch (err) {
        res.writeHead(500, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ ok: false, error: err?.message || 'Error interno en Flow' }));
      }
    });
    return;
  }

  // 2C-bis. FACTURALO.PE API v3 PROXY (Producción sin CORS) & WEBHOOK SUNAT
  if (apiPathname === '/api/facturalo-proxy' && req.method === 'POST') {
    if (!verifyErpStaffToken(req)) {
      res.writeHead(401, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ ok: false, error: 'Unauthorized: ERP staff token required' }));
      return;
    }
    let bodyRaw = '';
    req.on('data', (chunk) => {
      bodyRaw += chunk.toString();
      if (bodyRaw.length > MAX_BODY_BYTES) req.destroy();
    });
    req.on('end', async () => {
      try {
        const parsed = JSON.parse(bodyRaw || '{}');
        const targetUrl = String(parsed.targetUrl || '');
        const method = String(parsed.method || 'GET').toUpperCase();
        const headers = parsed.headers && typeof parsed.headers === 'object' ? parsed.headers : {};
        const reqBody = parsed.body;

        let parsedTarget;
        try {
          parsedTarget = new URL(targetUrl);
        } catch {
          res.writeHead(400, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ ok: false, status: 400, data: { message: 'URL destino inválida.' } }));
          return;
        }

        const allowedSuffixes = ['facturalo.pe', 'apisperu.com', 'apis.net.pe', 'sunat.gob.pe'];
        const host = parsedTarget.hostname.toLowerCase();
        const isAllowed = allowedSuffixes.some((s) => host === s || host.endsWith(`.${s}`));
        if (parsedTarget.protocol !== 'https:' || !isAllowed) {
          res.writeHead(403, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ ok: false, status: 403, data: { message: 'Host destino no permitido.' } }));
          return;
        }

        const upstreamResp = await fetch(targetUrl, {
          method,
          headers,
          body: reqBody !== undefined && method !== 'GET' ? JSON.stringify(reqBody) : undefined,
          signal: AbortSignal.timeout(15000),
        });
        const text = await upstreamResp.text();
        let data;
        try {
          data = JSON.parse(text);
        } catch {
          data = { raw: text };
        }
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ ok: upstreamResp.ok, status: upstreamResp.status, data }));
      } catch (err) {
        res.writeHead(502, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ ok: false, status: 502, data: { message: err?.message || 'Error en proxy Facturalo.pe' } }));
      }
    });
    return;
  }

  if (apiPathname === '/api/facturalo/webhook' && req.method === 'POST') {
    let bodyRaw = '';
    req.on('data', (chunk) => {
      bodyRaw += chunk.toString();
      if (bodyRaw.length > MAX_BODY_BYTES) req.destroy();
    });
    req.on('end', async () => {
      try {
        const signatureHeader = String(req.headers['x-facturalo-firma'] || '');
        const payload = JSON.parse(bodyRaw || '{}');
        const broadcastSseEvent = (ssePayload) => {
          const rawMessage = `data: ${JSON.stringify(ssePayload)}\n\n`;
          for (const [clientId, client] of clients.entries()) {
            try {
              client.res.write(rawMessage);
            } catch {
              clients.delete(clientId);
            }
          }
        };
        const result = await handleFacturaloWebhookEvent(bodyRaw, payload, signatureHeader, broadcastSseEvent);
        res.writeHead(result.status || 200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify(result.body || { ok: true }));
      } catch (err) {
        res.writeHead(400, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ ok: false, error: err?.message || 'Invalid Facturalo webhook payload' }));
      }
    });
    return;
  }

  // 2D. WHATSAPP CLOUD API (Meta / 360dialog / Octuvia Webhooks, Chatbot Engine, OTP & Tracking)
  if (apiPathname.startsWith('/api/whatsapp/')) {
    const isMediaGetRoute =
      req.method === 'GET' &&
      (apiPathname.startsWith('/api/whatsapp/octuvia-media/') ||
        apiPathname.startsWith('/api/whatsapp/media/'));
    if (isMediaGetRoute) {
      // Permitir reproducción/visualización en <img>, <audio>, <video> sin bloqueo de CSP ni X-Frame-Options
      res.removeHeader('Content-Security-Policy');
      res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin');
    }
    const isPublicRoute =
      apiPathname === '/api/whatsapp/webhook' ||
      apiPathname === '/api/whatsapp/octuvia-webhook' ||
      isMediaGetRoute ||
      (req.method === 'GET' && apiPathname === '/api/whatsapp/webview-customer') ||
      (req.method === 'POST' && apiPathname === '/api/whatsapp/webview-comanda') ||
      (req.method === 'GET' && apiPathname === '/api/whatsapp/otp/status') ||
      (req.method === 'POST' && apiPathname === '/api/whatsapp/otp/request') ||
      (req.method === 'POST' && apiPathname === '/api/whatsapp/otp/verify');
    if (!isPublicRoute && !verifyErpStaffToken(req)) {
      res.writeHead(401, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ ok: false, error: 'Unauthorized: ERP staff token required' }));
      return;
    }
    const broadcastSseEvent = (payload) => {
      const rawMessage = `data: ${JSON.stringify(payload)}\n\n`;
      const targetBranch = payload.branchId;
      for (const [clientId, client] of clients.entries()) {
        if (targetBranch && targetBranch !== 'all' && client.branchId !== 'all' && client.branchId !== targetBranch) {
          continue;
        }
        try {
          client.res.write(rawMessage);
        } catch {
          clients.delete(clientId);
        }
      }
    };
    Promise.resolve(
      handleWhatsAppRoute(req, res, parsedUrl, apiPathname, MAX_BODY_BYTES, broadcastSseEvent, {
        resolveTokenSecret: resolvePhpTokenSecret,
        clientIp,
      })
    ).catch((err) => {
      if (!res.headersSent) {
        res.writeHead(500, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ ok: false, error: err?.message || 'WhatsApp route error' }));
      }
    });
    return;
  }

  // 2D-B. COPILOTO IA (Streaming SSE, Reportes, Pronósticos, Flujos & Hilos Persistentes)
  if (apiPathname.startsWith('/api/copilot/')) {
    if (!verifyErpStaffToken(req)) {
      res.writeHead(401, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ ok: false, error: 'Unauthorized: ERP staff token required' }));
      return;
    }
    Promise.resolve(handleCopilotRoute(req, res, parsedUrl, apiPathname, MAX_BODY_BYTES)).catch((err) => {
      if (!res.headersSent) {
        res.writeHead(500, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ ok: false, error: err?.message || 'Copilot route error' }));
      }
    });
    return;
  }

  // 2E. DELIVERY REAL-TIME GPS TRACKING & FLEET
  if (apiPathname === '/api/delivery/location' && req.method === 'POST') {
    if (!verifyErpStaffToken(req)) {
      res.writeHead(401, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ ok: false, error: 'Unauthorized: ERP staff token required' }));
      return;
    }
    const chunks = [];
    let totalBytes = 0;
    let abortedTooLarge = false;
    req.on('data', chunk => {
      if (abortedTooLarge) return;
      totalBytes += chunk.length;
      if (totalBytes > MAX_BODY_BYTES) {
        abortedTooLarge = true;
        if (!res.headersSent) {
          res.writeHead(413, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ ok: false, error: 'Payload too large' }));
        }
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      if (abortedTooLarge) return;
      const rawBody = Buffer.concat(chunks).toString('utf8');
      try {
        const data = JSON.parse(rawBody || '{}');
        if (!data.driverId) {
          res.writeHead(400, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ ok: false, error: 'driverId required' }));
          return;
        }
        const nowIso = data.timestamp || new Date().toISOString();
        const ping = {
          driverId: String(data.driverId),
          driverName: String(data.driverName || 'Motorizado'),
          tenantId: String(data.tenantId || 'tenant-1'),
          lat: Number(data.lat),
          lng: Number(data.lng),
          heading: data.heading !== undefined ? Number(data.heading) : undefined,
          speedKmh: data.speedKmh !== undefined ? Number(data.speedKmh) : undefined,
          accuracyM: data.accuracyM !== undefined ? Number(data.accuracyM) : undefined,
          batteryPct: data.batteryPct !== undefined ? Number(data.batteryPct) : undefined,
          status: String(data.status || 'disponible'),
          activeOrderId: data.activeOrderId ? String(data.activeOrderId) : undefined,
          timestamp: nowIso,
        };
        if (!driverFleetMap.has(ping.driverId) && driverFleetMap.size >= MAX_TRACKED_DRIVERS) {
          const oldestKey = driverFleetMap.keys().next().value;
          if (oldestKey) {
            driverFleetMap.delete(oldestKey);
            driverTrailsMap.delete(oldestKey);
          }
        }
        driverFleetMap.set(ping.driverId, ping);
        if (Number.isFinite(ping.lat) && Number.isFinite(ping.lng)) {
          const prevTrail = driverTrailsMap.get(ping.driverId) || [];
          const nextTrail = [
            ...prevTrail.slice(-499),
            {
              lat: ping.lat,
              lng: ping.lng,
              speedKmh: ping.speedKmh,
              heading: ping.heading,
              status: ping.status,
              orderId: ping.activeOrderId,
              timestamp: nowIso,
            },
          ];
          driverTrailsMap.set(ping.driverId, nextTrail);
        }

        const ssePayload = `data: ${JSON.stringify({
          type: 'driver_location_update',
          branchId: ping.tenantId,
          ping,
        })}\n\n`;
        for (const [clientId, client] of clients.entries()) {
          if (client.branchId !== 'all' && ping.tenantId !== 'all' && client.branchId !== ping.tenantId) {
            continue;
          }
          try {
            client.res.write(ssePayload);
          } catch {
            clients.delete(clientId);
          }
        }

        res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
        res.end(JSON.stringify({ ok: true, ping }));
      } catch (err) {
        res.writeHead(400, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ ok: false, error: err?.message || 'Invalid JSON' }));
      }
    });
    return;
  }

  if (apiPathname === '/api/delivery/fleet' && req.method === 'GET') {
    if (!verifyErpStaffToken(req)) {
      res.writeHead(401, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ ok: false, error: 'Unauthorized: ERP staff token required' }));
      return;
    }
    const branchFilter = parsedUrl.query?.branchId || 'all';
    const driverFilter = parsedUrl.query?.driverId || '';
    const drivers = [];
    for (const d of driverFleetMap.values()) {
      if (branchFilter !== 'all' && d.tenantId !== branchFilter && d.tenantId !== 'all') continue;
      if (driverFilter && d.driverId !== driverFilter) continue;
      drivers.push(d);
    }
    const trails = {};
    if (driverFilter) {
      trails[driverFilter] = driverTrailsMap.get(driverFilter) || [];
    } else {
      for (const d of drivers) {
        trails[d.driverId] = driverTrailsMap.get(d.driverId) || [];
      }
    }
    res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
    res.end(JSON.stringify({ ok: true, drivers, trails, timestamp: new Date().toISOString() }));
    return;
  }

  // 3. ESTADO Y HEALTH CHECK: Cualquier otra consulta GET
  res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
  res.end(
    JSON.stringify(
      {
        status: 'online',
        service: 'GastroERP Realtime Engine (Node.js)',
        connectedClients: clients.size,
        uptimeSeconds: Math.floor(process.uptime()),
        memoryUsageMb: (process.memoryUsage().rss / 1024 / 1024).toFixed(2),
        pathRequested: pathname,
        timestamp: new Date().toISOString(),
      },
      null,
      2
    )
  );
});

server.on('error', err => {
  console.error('[GastroERP Realtime Node.js] Server error:', err);
});

process.on('uncaughtException', err => {
  console.error('[GastroERP Realtime Node.js] Uncaught exception:', err);
  try {
    server.close(() => process.exit(1));
  } catch {
    process.exit(1);
  }
  setTimeout(() => process.exit(1), 2000).unref();
});

process.on('unhandledRejection', reason => {
  console.error('[GastroERP Realtime Node.js] Unhandled rejection:', reason);
});

server.listen(PORT, () => {
  console.log(`[GastroERP Realtime Node.js] Escuchando en puerto ${PORT}`);
});
