import {
  CopilotAttachment,
  CopilotCanvasDocument,
  CopilotMessage,
  CopilotRichBlock,
  CopilotSnapshot,
  CopilotThread,
} from '../types/copilot';

const THREADS_STORAGE_KEY = 'gastro_erp_copilot_threads_v1';
let remoteCopilotAvailable: boolean | null = null;

function isUnsupportedStatus(status: number): boolean {
  return status === 404 || status === 405 || status === 501;
}

export function loadLocalCopilotThreads(): CopilotThread[] {
  try {
    const raw = localStorage.getItem(THREADS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function saveLocalCopilotThreads(threads: CopilotThread[]): void {
  try {
    localStorage.setItem(THREADS_STORAGE_KEY, JSON.stringify(threads.slice(0, 80)));
  } catch {
    // ignore quota errors
  }
}

export async function fetchRemoteCopilotThreads(userId?: string): Promise<CopilotThread[] | null> {
  if (remoteCopilotAvailable === false) return null;
  try {
    const qs = userId ? `?userId=${encodeURIComponent(userId)}` : '';
    const resp = await fetch(`/api/copilot/threads${qs}`, { credentials: 'include' });
    if (isUnsupportedStatus(resp.status)) {
      remoteCopilotAvailable = false;
      return null;
    }
    if (!resp.ok) return null;
    const data = await resp.json();
    if (data && data.ok && Array.isArray(data.threads)) {
      remoteCopilotAvailable = true;
      return data.threads;
    }
    return null;
  } catch {
    return null;
  }
}

export async function upsertRemoteCopilotThread(thread: CopilotThread): Promise<void> {
  if (remoteCopilotAvailable === false) return;
  try {
    const resp = await fetch('/api/copilot/threads', {
      method: 'POST',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ thread }),
    });
    if (isUnsupportedStatus(resp.status)) {
      remoteCopilotAvailable = false;
    }
  } catch {
    // persistencia local sigue activa como respaldo
  }
}

export async function deleteRemoteCopilotThread(threadId: string): Promise<void> {
  if (remoteCopilotAvailable === false) return;
  try {
    // Usamos POST en lugar de DELETE para evitar bloqueos 501 en proxies/Apache de cPanel
    const resp = await fetch('/api/copilot/threads/delete', {
      method: 'POST',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id: threadId }),
    });
    if (isUnsupportedStatus(resp.status)) {
      remoteCopilotAvailable = false;
    }
  } catch {
    // ignore
  }
}

export function generateCopilotId(prefix = 'cp'): string {
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
}

export function deriveThreadTitle(prompt: string): string {
  const clean = prompt.replace(/^\/\w+\s*/i, '').trim();
  if (!clean) return 'Nueva consulta';
  return clean.length > 44 ? `${clean.slice(0, 44).trim()}…` : clean;
}

export function buildLocalFallbackResponse(
  prompt: string,
  snapshot: CopilotSnapshot
): { content: string; blocks: CopilotRichBlock[]; canvas?: CopilotCanvasDocument } {
  const lower = prompt.toLowerCase();
  const currency = snapshot.currency || 'S/';
  const validOrders = snapshot.orders.filter((o) => {
    const st = String(o.status || '').toLowerCase();
    return st !== 'cancelado' && st !== 'cancelled' && st !== 'anulado';
  });
  const totalRevenue = validOrders.reduce((s, o) => s + (Number(o.total) || 0), 0);
  const avgTicket = validOrders.length > 0 ? totalRevenue / validOrders.length : 0;

  if (lower.startsWith('/stock') || /stock|insumo|inventario|agot|compra/.test(lower)) {
    const lowItems = snapshot.inventory.filter((it) => it.stock <= Math.max(it.minStock, 0));
    const critical = lowItems.filter((it) => it.stock <= 0 || it.stock <= it.minStock * 0.5);
    return {
      content: `Revisé **${snapshot.inventory.length} insumos** en **${snapshot.branchName}**.\n\nHay **${critical.length} crítico(s)** y **${lowItems.length} en nivel bajo**. Te preparé el detalle para que decidas la reposición.`,
      blocks: [
        {
          type: 'kpi_grid',
          items: [
            { label: 'Monitoreados', value: String(snapshot.inventory.length), tone: 'neutral' },
            { label: 'Críticos', value: String(critical.length), tone: critical.length > 0 ? 'danger' : 'success' },
            { label: 'Bajo mínimo', value: String(lowItems.length), tone: lowItems.length > 0 ? 'warning' : 'success' },
            { label: 'Alcance', value: snapshot.branchName, tone: 'info' },
          ],
        },
        ...(lowItems.length > 0
          ? [
              {
                type: 'table' as const,
                title: 'Insumos bajo mínimo',
                columns: ['Insumo', 'Stock', 'Mínimo', 'Sugerido OC'],
                rows: lowItems.slice(0, 8).map((it) => [
                  it.name,
                  `${it.stock} ${it.unit}`,
                  `${it.minStock} ${it.unit}`,
                  `${Math.max(0, Math.ceil(it.minStock * 2 - it.stock))} ${it.unit}`,
                ]),
              },
              {
                type: 'proposal_card' as const,
                id: generateCopilotId('prop-oc'),
                title: 'Generar borrador de Orden de Compra',
                description: `Preparar reposición sugerida para ${lowItems.length} insumo(s) en ${snapshot.branchName}.`,
                actionType: 'create_purchase_draft' as const,
                impactLabel: 'Inventario',
              },
            ]
          : []),
      ],
      canvas: {
        id: generateCopilotId('canvas-stock'),
        title: `Plan de Reposición — ${snapshot.branchName}`,
        type: 'report',
        content: [
          `# Plan de Reposición — ${snapshot.branchName}`,
          `- **Insumos monitoreados:** ${snapshot.inventory.length}`,
          `- **Críticos:** ${critical.length}`,
          `- **Bajo mínimo:** ${lowItems.length}`,
        ].join('\n'),
        tableData:
          lowItems.length > 0
            ? {
                columns: ['Insumo', 'Stock', 'Mínimo', 'Sugerido'],
                rows: lowItems.map((it) => [
                  it.name,
                  `${it.stock} ${it.unit}`,
                  `${it.minStock} ${it.unit}`,
                  `${Math.max(0, Math.ceil(it.minStock * 2 - it.stock))} ${it.unit}`,
                ]),
              }
            : undefined,
      },
    };
  }

  if (lower.startsWith('/pronostico') || /pron[oó]st|proyecc|demanda|turno/.test(lower)) {
    const dayLabels = ['Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb', 'Dom'];
    const baseDaily = Math.max(1, Math.round(validOrders.length / 7));
    const weights = [0.85, 0.9, 1.0, 1.1, 1.45, 1.65, 1.25];
    const points = dayLabels.map((dayLabel, idx) => {
      const projectedOrders = Math.max(1, Math.round(baseDaily * weights[idx]));
      return {
        dayIndex: (idx + 1) % 7,
        dayLabel,
        projectedOrders,
        projectedRevenue: Math.round(projectedOrders * (avgTicket || 45)),
        historicalSamples: validOrders.length,
      };
    });
    const totalProjOrders = points.reduce((s, p) => s + p.projectedOrders, 0);
    const totalProjRev = points.reduce((s, p) => s + p.projectedRevenue, 0);

    return {
      content: `Proyección referencial para los próximos **7 días** en **${snapshot.branchName}**: **${totalProjOrders} pedidos** y **${currency} ${totalProjRev.toFixed(2)}**.\n\n> *Para máxima precisión, conecta el servidor Node.js con la API Key de Gemini y acumula 4+ semanas de historial.*`,
      blocks: [
        {
          type: 'kpi_grid',
          items: [
            { label: 'Pedidos proy. (7d)', value: String(totalProjOrders), tone: 'brand' },
            { label: 'Venta proy. (7d)', value: `${currency} ${totalProjRev.toFixed(2)}`, tone: 'success' },
            { label: 'Ticket ref.', value: `${currency} ${(avgTicket || 45).toFixed(2)}`, tone: 'neutral' },
            { label: 'Confianza', value: validOrders.length >= 20 ? 'Media' : 'Baja', tone: 'warning' },
          ],
        },
        {
          type: 'forecast_chart',
          title: 'Pronóstico de pedidos — Próximos 7 días',
          subtitle: validOrders.length >= 20 ? 'Basado en historial reciente' : 'Estimación inicial (pocas muestras)',
          currency,
          points,
        },
      ],
      canvas: {
        id: generateCopilotId('canvas-forecast'),
        title: `Pronóstico 7 días — ${snapshot.branchName}`,
        type: 'forecast',
        content: [
          `# Pronóstico 7 días — ${snapshot.branchName}`,
          `- **Pedidos proyectados:** ${totalProjOrders}`,
          `- **Venta proyectada:** ${currency} ${totalProjRev.toFixed(2)}`,
        ].join('\n'),
        tableData: {
          columns: ['Día', 'Pedidos Proy.', 'Venta Proy.'],
          rows: points.map((p) => [p.dayLabel, String(p.projectedOrders), `${currency} ${p.projectedRevenue.toFixed(2)}`]),
        },
      },
    };
  }

  if (lower.startsWith('/flujo') || /flujo|cuello|botella|cocina|horno|demora|retraso|sla|whatsapp|abandono/.test(lower)) {
    const activeOrders = validOrders.filter((o) => {
      const st = String(o.status || '').toLowerCase();
      return st && st !== 'entregado';
    });
    const nowMs = Date.now();
    const delayedCount = activeOrders.filter((o) => {
      const ms = o.createdAt ? Date.parse(o.createdAt) : 0;
      return ms > 0 && (nowMs - ms) / 60000 > 25;
    }).length;
    const avgRevenue = avgTicket > 0 ? `${currency} ${avgTicket.toFixed(2)}` : `${currency} 0.00`;

    return {
      content: `Revisé el flujo operativo en **${snapshot.branchName}**: hay **${activeOrders.length} pedido(s) en curso** y **${delayedCount} con más de 25 min**.\n\nRecomendación inmediata: revisa los pedidos pendientes en Cocina/Delivery y valida si los nodos de respuesta rápida de **Agente & Flujos IA** tienen atajos claros para menú y estado de pedido.`,
      blocks: [
        {
          type: 'kpi_grid',
          items: [
            { label: 'Pedidos válidos', value: String(validOrders.length), tone: 'neutral' },
            { label: 'En curso ahora', value: String(activeOrders.length), tone: 'info' },
            { label: 'Demorados (>25m)', value: String(delayedCount), tone: delayedCount > 0 ? 'danger' : 'success' },
            { label: 'Ticket promedio', value: avgRevenue, tone: 'brand' },
          ],
        },
        {
          type: 'proposal_card',
          id: generateCopilotId('prop-flow'),
          title: 'Revisar flujos de respuesta en Agente IA',
          description: 'Auditar pasos del bot de WhatsApp para acortar el camino entre consulta de menú y confirmación de pedido.',
          actionType: 'review_agent_flows',
          impactLabel: 'Impacto Alto',
        },
      ],
      canvas: {
        id: generateCopilotId('canvas-flow'),
        title: `Auditoría de Flujos — ${snapshot.branchName}`,
        type: 'flow_proposal',
        content: [
          `# Auditoría de Flujos — ${snapshot.branchName}`,
          `- **Pedidos válidos analizados:** ${validOrders.length}`,
          `- **Pedidos en curso:** ${activeOrders.length}`,
          `- **Pedidos demorados (>25 min):** ${delayedCount}`,
          '',
          '## Siguientes pasos recomendados',
          '- Revisar comandas activas con mayor espera en Cocina KDS y Delivery.',
          '- Simplificar mensajes del bot de WhatsApp hacia el botón de carta/pedido.',
        ].join('\n'),
      },
    };
  }

  return {
    content: `Resumen operativo rápido de **${snapshot.branchName}**: **${currency} ${totalRevenue.toFixed(2)}** en **${validOrders.length} pedidos válidos** (ticket promedio **${currency} ${avgTicket.toFixed(2)}**).\n\n> *Mostrando análisis local instantáneo. Cuando el servidor /api/copilot/chat esté activo con tu API Key de Gemini, recibirás streaming conversacional completo.*`,
    blocks: [
      {
        type: 'kpi_grid',
        items: [
          { label: 'Ventas', value: `${currency} ${totalRevenue.toFixed(2)}`, tone: 'brand' },
          { label: 'Pedidos válidos', value: String(validOrders.length), tone: 'neutral' },
          { label: 'Ticket promedio', value: `${currency} ${avgTicket.toFixed(2)}`, tone: 'success' },
          { label: 'Insumos totales', value: String(snapshot.inventory.length), tone: 'info' },
        ],
      },
    ],
    canvas: {
      id: generateCopilotId('canvas-report'),
      title: `Reporte Ejecutivo — ${snapshot.branchName}`,
      type: 'report',
      content: [
        `# Reporte Ejecutivo — ${snapshot.branchName}`,
        `- **Ventas totales:** ${currency} ${totalRevenue.toFixed(2)}`,
        `- **Pedidos válidos:** ${validOrders.length}`,
        `- **Ticket promedio:** ${currency} ${avgTicket.toFixed(2)}`,
        `- **Insumos monitoreados:** ${snapshot.inventory.length}`,
      ].join('\n'),
    },
  };
}

export interface StreamCopilotCallbacks {
  onStatus?: (label: string) => void;
  onDelta?: (text: string) => void;
  onBlock?: (block: CopilotRichBlock) => void;
  onCanvas?: (canvas: CopilotCanvasDocument) => void;
  onDone?: (meta: { usedGemini: boolean }) => void;
  onError?: (message: string) => void;
}

export async function streamCopilotChat(params: {
  prompt: string;
  history: CopilotMessage[];
  snapshot: CopilotSnapshot;
  branchId: string;
  attachments?: CopilotAttachment[];
  signal?: AbortSignal;
  callbacks: StreamCopilotCallbacks;
}): Promise<void> {
  const { prompt, history, snapshot, branchId, attachments = [], signal, callbacks } = params;
  const timeoutCtrl = new AbortController();
  const timeoutId = window.setTimeout(() => timeoutCtrl.abort(), 18000);
  const onOuterAbort = () => timeoutCtrl.abort();
  signal?.addEventListener('abort', onOuterAbort, { once: true });

  let emittedAnyContent = false;
  let emittedDone = false;
  const finishDone = (usedGemini: boolean) => {
    if (emittedDone) return;
    emittedDone = true;
    callbacks.onDone?.({ usedGemini });
  };

  try {
    const resp = await fetch('/api/copilot/chat', {
      method: 'POST',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json', Accept: 'text/event-stream' },
      signal: timeoutCtrl.signal,
      body: JSON.stringify({
        prompt,
        branchId,
        snapshot,
        history: history.slice(-10).map((m) => ({ role: m.role, content: m.content })),
        attachments: attachments
          .filter((a) => a.base64)
          .map((a) => ({ mimeType: a.mimeType, base64: a.base64 })),
      }),
    });

    const contentType = (resp.headers.get('content-type') || '').toLowerCase();
    if (!resp.ok || !resp.body || !contentType.includes('text/event-stream')) {
      throw new Error(`No SSE (${resp.status} ${contentType || 'unknown'})`);
    }

    const reader = resp.body.getReader();
    const decoder = new TextDecoder('utf-8');
    let buffer = '';

    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });

      const chunks = buffer.split('\n\n');
      buffer = chunks.pop() || '';

      for (const rawEvent of chunks) {
        const lines = rawEvent.split(/\r?\n/);
        let eventName = 'message';
        let dataLine = '';
        for (const line of lines) {
          if (line.startsWith('event:')) eventName = line.slice(6).trim();
          else if (line.startsWith('data:')) dataLine += line.slice(5).trim();
        }
        if (!dataLine) continue;
        try {
          const payload = JSON.parse(dataLine);
          if (eventName === 'status' && callbacks.onStatus) {
            callbacks.onStatus(payload.label || 'Analizando...');
          } else if (eventName === 'delta' && callbacks.onDelta) {
            emittedAnyContent = true;
            callbacks.onDelta(payload.text || '');
          } else if (eventName === 'block' && callbacks.onBlock) {
            emittedAnyContent = true;
            callbacks.onBlock(payload as CopilotRichBlock);
          } else if (eventName === 'canvas' && callbacks.onCanvas) {
            emittedAnyContent = true;
            callbacks.onCanvas(payload as CopilotCanvasDocument);
          } else if (eventName === 'done') {
            finishDone(Boolean(payload.usedGemini));
          } else if (eventName === 'error' && callbacks.onError) {
            emittedDone = true;
            callbacks.onError(payload.message || 'Error en Copiloto IA');
          }
        } catch {
          // ignore malformed SSE chunk
        }
      }
    }

    if (!emittedDone && !emittedAnyContent) {
      throw new Error('Respuesta SSE vacía');
    }
    finishDone(false);
  } catch (err) {
    if (signal?.aborted) {
      finishDone(false);
      return;
    }
    // Fallback local automático si el backend SSE no responde o devuelve HTML en lugar de SSE
    callbacks.onStatus?.('Generando análisis local...');
    const fallback = buildLocalFallbackResponse(prompt, snapshot);
    for (const block of fallback.blocks) {
      callbacks.onBlock?.(block);
    }
    const parts = fallback.content.match(/.{1,42}(\s|$)/g) || [fallback.content];
    for (const p of parts) {
      callbacks.onDelta?.(p);
    }
    if (fallback.canvas) {
      callbacks.onCanvas?.(fallback.canvas);
    }
    finishDone(false);
  } finally {
    window.clearTimeout(timeoutId);
    signal?.removeEventListener('abort', onOuterAbort);
  }
}
