/**
 * Khalessi Pizza ERP — Rutas HTTP + SSE para el Copiloto IA (/api/copilot/*)
 * Cero dependencias externas. Compatible con Node.js 18+ en cPanel / VPS.
 */

const fs = require('fs');
const path = require('path');
const {
  buildDeterministicAnalysis,
  detectCopilotIntent,
} = require('./copilotEngine');
const { streamGeminiRest } = require('./whatsappAiAgent');

const DATA_DIR = path.join(__dirname, '..', 'data', 'storage');
const THREADS_FILE = path.join(DATA_DIR, 'copilot_threads_v1.json');
const WHATSAPP_STATE_FILE = path.join(DATA_DIR, 'whatsapp_state.json');

function ensureDataDir() {
  try {
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true });
    }
  } catch {
    // ignore
  }
}

function readThreadsStore() {
  try {
    if (fs.existsSync(THREADS_FILE)) {
      const parsed = JSON.parse(fs.readFileSync(THREADS_FILE, 'utf8'));
      if (Array.isArray(parsed)) return parsed;
    }
  } catch (err) {
    console.warn('[Copilot] Error leyendo threads:', err.message);
  }
  return [];
}

function writeThreadsStore(threads) {
  try {
    ensureDataDir();
    fs.writeFileSync(THREADS_FILE, JSON.stringify(threads.slice(0, 120), null, 2), 'utf8');
  } catch (err) {
    console.warn('[Copilot] Error guardando threads:', err.message);
  }
}

function resolveGeminiCredentials() {
  let apiKey = String(process.env.GEMINI_API_KEY || '').trim();
  let model = String(process.env.GEMINI_COPILOT_MODEL || '').trim() || 'gemini-3.5-flash-lite';
  if (!apiKey) {
    try {
      const candidates = [
        WHATSAPP_STATE_FILE,
        path.join(__dirname, 'whatsapp_state.json'),
      ];
      for (const filePath of candidates) {
        if (fs.existsSync(filePath)) {
          const parsed = JSON.parse(fs.readFileSync(filePath, 'utf8'));
          const cfg = parsed && parsed.geminiConfig;
          if (cfg && cfg.apiKey) {
            apiKey = String(cfg.apiKey).trim();
            if (!process.env.GEMINI_COPILOT_MODEL && cfg.defaultModel) {
              model = String(cfg.defaultModel).trim();
            }
            break;
          }
        }
      }
    } catch {
      // ignore
    }
  }
  return { apiKey, model };
}

function readJsonBody(req, maxBytes = 5 * 1024 * 1024) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let total = 0;
    req.on('data', (chunk) => {
      total += chunk.length;
      if (total > maxBytes) {
        reject(new Error('Payload demasiado grande'));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      try {
        const raw = Buffer.concat(chunks).toString('utf8');
        resolve(raw ? JSON.parse(raw) : {});
      } catch (err) {
        reject(new Error('JSON inválido: ' + err.message));
      }
    });
    req.on('error', reject);
  });
}

function sendJson(res, status, payload) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' });
  res.end(JSON.stringify(payload));
}

function writeSse(res, event, data) {
  res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
}

function buildSystemInstruction(branchLabel, currency, metrics) {
  return [
    'Eres el Copiloto IA ejecutivo de Khalessi Pizza ERP.',
    'Responde siempre en español claro, directo, práctico y orientado a la acción para dueños, gerentes y equipo operativo.',
    'Usa formato Markdown limpio (negritas, listas cortas, subtítulos breves cuando ayude).',
    'REGLA CRÍTICA: Nunca inventes cifras. Basa cada número únicamente en el contexto JSON exacto proporcionado abajo.',
    `Alcance actual: ${branchLabel}. Moneda: ${currency}.`,
    'Si el usuario pide una promoción o mejora de flujo, ofrece recomendaciones concretas y aplicables en una pizzería.',
    'Al final, sugiere 1 o 2 pasos concretos que el usuario pueda ejecutar ahora mismo en el ERP.',
    '',
    '=== MÉTRICAS EXACTAS CALCULADAS POR EL BACKEND ===',
    JSON.stringify(metrics),
  ].join('\n');
}

async function handleCopilotRoute(req, res, parsedUrl, apiPathname, maxBodyBytes) {
  // 1. GET /api/copilot/threads
  if (req.method === 'GET' && apiPathname === '/api/copilot/threads') {
    const userId = String(parsedUrl.searchParams.get('userId') || '').trim();
    const all = readThreadsStore();
    const filtered = userId
      ? all.filter((t) => !t.userId || String(t.userId) === userId)
      : all;
    return sendJson(res, 200, { ok: true, threads: filtered });
  }

  // 2. POST /api/copilot/threads (upsert)
  if (req.method === 'POST' && apiPathname === '/api/copilot/threads') {
    const body = await readJsonBody(req, maxBodyBytes);
    const thread = body && body.thread;
    if (!thread || !thread.id) {
      return sendJson(res, 400, { ok: false, error: 'thread.id requerido' });
    }
    const all = readThreadsStore();
    const idx = all.findIndex((t) => t.id === thread.id);
    const nextThread = { ...thread, updatedAt: new Date().toISOString() };
    if (idx >= 0) all[idx] = nextThread;
    else all.unshift(nextThread);
    all.sort((a, b) => Date.parse(b.updatedAt || 0) - Date.parse(a.updatedAt || 0));
    writeThreadsStore(all);
    return sendJson(res, 200, { ok: true, thread: nextThread });
  }

  // 3. POST /api/copilot/threads/delete o DELETE /api/copilot/threads/:id
  if (req.method === 'POST' && apiPathname === '/api/copilot/threads/delete') {
    const body = await readJsonBody(req, maxBodyBytes);
    const id = String((body && body.id) || '').trim();
    if (!id) return sendJson(res, 400, { ok: false, error: 'ID inválido' });
    const all = readThreadsStore();
    const next = all.filter((t) => t.id !== id);
    writeThreadsStore(next);
    return sendJson(res, 200, { ok: true, deletedId: id });
  }
  if (req.method === 'DELETE' && apiPathname.startsWith('/api/copilot/threads/')) {
    const id = decodeURIComponent(apiPathname.slice('/api/copilot/threads/'.length)).trim();
    if (!id) return sendJson(res, 400, { ok: false, error: 'ID inválido' });
    const all = readThreadsStore();
    const next = all.filter((t) => t.id !== id);
    writeThreadsStore(next);
    return sendJson(res, 200, { ok: true, deletedId: id });
  }

  // 4. POST /api/copilot/snapshot (cálculo determinístico sin tokens)
  if (req.method === 'POST' && apiPathname === '/api/copilot/snapshot') {
    const body = await readJsonBody(req, maxBodyBytes);
    const snapshot = body.snapshot || {};
    const intent = body.intent || 'reporte';
    const analysis = buildDeterministicAnalysis(snapshot, intent, {
      branchId: body.branchId || snapshot.branchId || 'consolidated',
      days: body.days || 7,
    });
    return sendJson(res, 200, { ok: true, analysis });
  }

  // 5. POST /api/copilot/chat (SSE Streaming + Gemini + bloques determinísticos)
  if (req.method === 'POST' && apiPathname === '/api/copilot/chat') {
    const body = await readJsonBody(req, maxBodyBytes);
    const prompt = String(body.prompt || '').trim();
    const history = Array.isArray(body.history) ? body.history.slice(-12) : [];
    const attachments = Array.isArray(body.attachments) ? body.attachments.slice(0, 3) : [];
    const snapshot = body.snapshot || {};
    const branchId = body.branchId || snapshot.branchId || 'consolidated';
    const branchLabel =
      branchId === 'consolidated' || branchId === 'all'
        ? 'Consolidado (todas las sedes)'
        : snapshot.branchName || `Sede ${branchId}`;
    const currency = snapshot.currency || 'S/';

    if (!prompt && attachments.length === 0) {
      return sendJson(res, 400, { ok: false, error: 'Escribe un mensaje o adjunta una imagen.' });
    }

    res.writeHead(200, {
      'Content-Type': 'text/event-stream; charset=utf-8',
      'Cache-Control': 'no-cache, no-transform',
      Connection: 'keep-alive',
      'X-Accel-Buffering': 'no',
    });

    const controller = new AbortController();
    req.on('close', () => {
      if (!res.writableEnded) controller.abort();
    });

    const intent = detectCopilotIntent(prompt);
    const statusLabels = {
      reporte: `Analizando ventas y pedidos de ${branchLabel}...`,
      stock: `Revisando stock, consumo diario y cobertura en ${branchLabel}...`,
      pronostico: `Calculando pronóstico de demanda (7 días) para ${branchLabel}...`,
      flujo: `Auditando tiempos de cocina, delivery y flujos en ${branchLabel}...`,
      promo: `Analizando productos y oportunidades de campaña en ${branchLabel}...`,
    };

    try {
      writeSse(res, 'status', { label: statusLabels[intent] || 'Analizando datos del ERP...' });

      const analysis = buildDeterministicAnalysis(snapshot, intent, {
        branchId,
        days: body.days || 7,
      });

      // Enviar bloques exactos primero para que el usuario vea KPIs/tablas al instante
      for (const block of analysis.blocks) {
        writeSse(res, 'block', block);
      }

      const { apiKey, model } = resolveGeminiCredentials();
      const contents = history
        .filter((m) => m && (m.role === 'user' || m.role === 'assistant') && m.content)
        .map((m) => ({
          role: m.role === 'assistant' ? 'model' : 'user',
          parts: [{ text: String(m.content).slice(0, 4000) }],
        }));

      const userParts = [];
      if (prompt) {
        userParts.push({ text: prompt });
      } else {
        userParts.push({ text: 'Analiza la imagen adjunta en el contexto del ERP gastronómico y sugiere acciones concretas.' });
      }
      for (const att of attachments) {
        if (att && att.base64 && att.mimeType) {
          userParts.push({
            inlineData: {
              mimeType: String(att.mimeType),
              data: String(att.base64).replace(/^data:[^;]+;base64,/, ''),
            },
          });
        }
      }
      contents.push({ role: 'user', parts: userParts });

      let usedGemini = false;
      if (apiKey && typeof streamGeminiRest === 'function') {
        writeSse(res, 'status', { label: 'Redactando análisis con Gemini...' });
        try {
          const result = await streamGeminiRest({
            apiKey,
            model,
            systemInstruction: buildSystemInstruction(branchLabel, currency, analysis.metrics),
            contents,
            temperature: 0.3,
            maxOutputTokens: 1200,
            signal: controller.signal,
            onDelta: (deltaText) => {
              if (deltaText && !res.writableEnded) {
                writeSse(res, 'delta', { text: deltaText });
              }
            },
          });
          if (result && result.text) {
            usedGemini = true;
          }
        } catch (aiErr) {
          console.warn('[Copilot] Fallback determinístico por error en Gemini:', aiErr.message);
        }
      }

      if (!usedGemini && !res.writableEnded) {
        // Fallback inmediato con respuesta exacta determinística (si no hay API key o Gemini falla)
        const notice = apiKey
          ? ''
          : '\n\n> *Modo analítico local activo (configura tu API Key de Gemini en Ajustes → WhatsApp / IA para respuestas conversacionales extendidas).*';
        const fullText = analysis.fallbackMarkdown + notice;
        const chunks = fullText.match(/.{1,48}(\s|$)/g) || [fullText];
        for (const chunk of chunks) {
          writeSse(res, 'delta', { text: chunk });
        }
      }

      if (analysis.canvas && !res.writableEnded) {
        writeSse(res, 'canvas', analysis.canvas);
      }
      if (!res.writableEnded) {
        writeSse(res, 'done', { intent, usedGemini });
        res.end();
      }
    } catch (err) {
      if (!res.writableEnded) {
        writeSse(res, 'error', { message: err?.message || 'Error interno del Copiloto IA' });
        res.end();
      }
    }
    return;
  }

  return sendJson(res, 404, { ok: false, error: 'Ruta de Copiloto no encontrada' });
}

module.exports = { handleCopilotRoute };
