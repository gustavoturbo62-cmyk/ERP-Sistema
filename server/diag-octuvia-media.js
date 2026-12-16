#!/usr/bin/env node
/**
 * Diagnóstico de multimedia Octuvia (imágenes, audios, videos, documentos).
 * Uso en el VPS:  node /var/www/khalessi-erp/server/diag-octuvia-media.js
 * No modifica nada: solo lee el estado y consulta la API de Octuvia.
 */
const fs = require('fs');
const path = require('path');

const API = 'https://api.octuvia.com/v1';
const SERVER_DIR = __dirname;
const STATE_FILE = path.join(SERVER_DIR, 'whatsapp_state.json');
const MEDIA_DIR = path.join(SERVER_DIR, 'whatsapp_media');
const ENGINE_FILE = path.join(SERVER_DIR, 'whatsappEngine.js');

const short = (v, n = 600) => {
  const s = typeof v === 'string' ? v : JSON.stringify(v);
  return s && s.length > n ? `${s.slice(0, n)}…` : s;
};
const mask = (k) => (k ? `${k.slice(0, 6)}…${k.slice(-4)}` : '(vacía)');

async function call(url, key) {
  try {
    const r = await fetch(url, { headers: { Authorization: `Bearer ${key}` } });
    const ct = r.headers.get('content-type') || '';
    const body = ct.includes('json') ? await r.json().catch(() => ({})) : `<binario ${ct}>`;
    return { status: r.status, body };
  } catch (e) {
    return { status: 'ERR', body: e.message };
  }
}

(async () => {
  console.log('=== DIAGNÓSTICO MULTIMEDIA OCTUVIA ===');
  const engineSrc = fs.existsSync(ENGINE_FILE) ? fs.readFileSync(ENGINE_FILE, 'utf8') : '';
  console.log('Versión motor con recuperación nueva:', engineSrc.includes('debugProbe') ? 'SÍ' : 'NO (falta actualizar)');
  console.log('Carpeta whatsapp_media:', fs.existsSync(MEDIA_DIR) ? `${fs.readdirSync(MEDIA_DIR).length} archivos` : 'NO EXISTE');

  if (!fs.existsSync(STATE_FILE)) {
    console.log('No se encontró', STATE_FILE);
    return;
  }
  const state = JSON.parse(fs.readFileSync(STATE_FILE, 'utf8'));
  const cfg = state.config || {};
  const keys = new Set();
  if (cfg.centralizedCredentials?.octuviaApiKey) keys.add(String(cfg.centralizedCredentials.octuviaApiKey).trim());
  for (const c of Object.values(cfg.branchCredentials || {})) {
    if (c?.octuviaApiKey) keys.add(String(c.octuviaApiKey).trim());
  }
  if (cfg.metaSocialChannels?.octuviaApiKeyOverride) keys.add(String(cfg.metaSocialChannels.octuviaApiKeyOverride).trim());
  const keyList = [...keys].filter(Boolean);
  console.log('API Keys Octuvia encontradas:', keyList.map(mask).join(', ') || 'NINGUNA');
  if (keyList.length === 0) return;

  const candidates = [];
  for (const conv of Object.values(state.conversations || {})) {
    for (const m of conv?.messages || []) {
      if (!m?.mediaType || m.mediaType === 'location') continue;
      const localName = m.mediaUrl ? decodeURIComponent(String(m.mediaUrl).split('/').pop().split('?')[0]) : '';
      const existsLocal = localName && fs.existsSync(path.join(MEDIA_DIR, localName));
      if (!existsLocal) candidates.push({ conv, m, localName });
    }
  }
  candidates.sort((a, b) => Date.parse(b.m.timestamp || 0) - Date.parse(a.m.timestamp || 0));
  const sample = candidates.slice(0, 3);
  console.log(`Mensajes multimedia sin archivo local: ${candidates.length} (revisando los ${sample.length} más recientes)\n`);

  for (const { conv, m, localName } of sample) {
    console.log('------------------------------------------------------------');
    console.log('Chat:', conv.customerName || conv.customerPhone, '| cuenta:', conv.octuviaAccountId || '-', '| convOctuvia:', conv.octuviaConversationId || '-');
    console.log('Mensaje:', m.id, '| tipo:', m.mediaType, '| fecha:', m.timestamp);
    console.log('mediaId guardado:', m.mediaId || '(ninguno)', '| mediaUrl guardada:', m.mediaUrl || '(ninguna)', '| archivo esperado:', localName || '-');
    const key = keyList[0];

    if (String(m.id).startsWith('msg_')) {
      const r = await call(`${API}/messages/${encodeURIComponent(m.id)}`, key);
      console.log(`GET /messages/${m.id} ->`, r.status, short(r.body));
    }
    if (m.mediaId) {
      const r = await call(`${API}/media/${encodeURIComponent(m.mediaId)}`, key);
      console.log(`GET /media/${m.mediaId} ->`, r.status, short(r.body));
    }
    if (conv.octuviaConversationId) {
      const r = await call(`${API}/conversations/${encodeURIComponent(conv.octuviaConversationId)}/messages?limit=25`, key);
      const list = Array.isArray(r.body?.data) ? r.body.data : [];
      const hit = list.find((x) => String(x?.id) === String(m.id));
      console.log(`GET /conversations/.../messages -> ${r.status} | encontrado en hilo: ${hit ? 'SÍ' : 'NO'}`);
      if (hit) console.log('Contenido del mensaje en Octuvia:', short(hit, 900));
      else if (r.status !== 200) console.log('Respuesta:', short(r.body));
    }
  }
  console.log('\n=== MENSAJES GUARDADOS COMO TEXTO [image]/[video]/[audio]/[document]/Imagen ===');
  const placeholderRe = /^\s*(\[(image|video|audio|document|sticker|file|voice|ptt)\]|imagen|video|audio|documento)\s*$/i;
  const flagged = [];
  for (const conv of Object.values(state.conversations || {})) {
    for (const m of conv?.messages || []) {
      if (m && placeholderRe.test(String(m.text || ''))) flagged.push({ conv, m });
    }
  }
  flagged.sort((a, b) => Date.parse(b.m.timestamp || 0) - Date.parse(a.m.timestamp || 0));
  console.log(`Encontrados: ${flagged.length} (mostrando los 3 más recientes)`);
  const seenConvs = new Set();
  for (const { conv, m } of flagged.slice(0, 3)) {
    console.log('------------------------------------------------------------');
    console.log('Chat:', conv.customerName || conv.customerPhone, '| convKey:', conv.id, '| cuenta:', conv.octuviaAccountId || '-', '| convOctuvia:', conv.octuviaConversationId || '-');
    console.log('Guardado en servidor:', short(m, 500));
    const key = keyList[0];
    if (String(m.id).startsWith('msg_')) {
      const r = await call(`${API}/messages/${encodeURIComponent(m.id)}`, key);
      console.log(`GET /messages/${m.id} ->`, r.status, short(r.body, 900));
    }
    if (conv.octuviaConversationId && !seenConvs.has(conv.octuviaConversationId)) {
      seenConvs.add(conv.octuviaConversationId);
      const r = await call(`${API}/conversations/${encodeURIComponent(conv.octuviaConversationId)}/messages?limit=25`, key);
      const list = Array.isArray(r.body?.data) ? r.body.data : [];
      const hit = list.find((x) => String(x?.id) === String(m.id));
      const anyImage = list.find((x) => /image|video|audio|document|sticker/i.test(String(x?.type || '')));
      console.log(`GET /conversations/.../messages -> ${r.status} | mismo id en hilo: ${hit ? 'SÍ' : 'NO'}`);
      if (hit) console.log('Mensaje en Octuvia (mismo id):', short(hit, 1200));
      if (anyImage && anyImage !== hit) console.log('Ejemplo de multimedia en Octuvia:', short(anyImage, 1200));
      if (!hit && !anyImage && r.status !== 200) console.log('Respuesta:', short(r.body));
    }
  }

  console.log('\n=== FIN: copia todo este texto y envíalo ===');
})();
