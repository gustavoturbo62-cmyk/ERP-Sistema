/**
 * Exportador directo de sesiones grabadas (rrweb) a archivo de video (.mp4 / .webm)
 * sin requerir permisos de compartir pantalla (getDisplayMedia).
 *
 * Renderiza el DOM del iframe del reproductor rrweb frame a frame sobre un <canvas>
 * mediante SVG <foreignObject> + MediaRecorder.
 */

export interface SessionVideoExportOptions {
  mountEl: HTMLElement;
  viewportW: number;
  viewportH: number;
  sessionId: string;
  primaryColor?: string;
  onFrameRendered?: () => void;
  onFinished: (filename: string, sizeBytes: number) => void;
  onError: (message: string) => void;
}

export interface SessionVideoExportController {
  finishAndSave: () => void;
  cancel: () => void;
}

const TRANSPARENT_PIXEL =
  'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7';

function sanitizeXmlText(xml: string): string {
  // Eliminar caracteres de control inválidos en XML 1.0
  // eslint-disable-next-line no-control-regex
  return xml.replace(/[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]/g, '');
}

async function fetchCssText(href: string): Promise<string> {
  try {
    const res = await fetch(href, { credentials: 'same-origin' });
    if (!res.ok) return '';
    return await res.text();
  } catch {
    return '';
  }
}

async function collectIframeStyles(iframeDoc: Document): Promise<string> {
  const parts: string[] = [];

  // 1. Leer reglas de styleSheets accesibles directamente
  const sheetList = Array.from(iframeDoc.styleSheets || []);
  for (const sheet of sheetList) {
    try {
      const rules = sheet.cssRules;
      if (rules && rules.length > 0) {
        let css = '';
        for (let i = 0; i < rules.length; i++) {
          css += `${rules[i].cssText}\n`;
        }
        parts.push(css);
        continue;
      }
    } catch {
      // Hoja cross-origin o bloqueada, intentar fetch si tiene href
    }
    if (sheet.href) {
      const fetched = await fetchCssText(sheet.href);
      if (fetched) parts.push(fetched);
    }
  }

  // 2. Asegurar cualquier <style> inline adicional
  if (parts.length === 0) {
    iframeDoc.querySelectorAll('style').forEach((styleEl) => {
      if (styleEl.textContent) parts.push(styleEl.textContent);
    });
  }

  return parts.join('\n');
}

async function imageUrlToDataUrl(url: string): Promise<string> {
  if (!url || url.startsWith('data:')) return url || TRANSPARENT_PIXEL;
  try {
    const res = await fetch(url, { mode: 'cors', credentials: 'same-origin' });
    if (!res.ok) return TRANSPARENT_PIXEL;
    const blob = await res.blob();
    return await new Promise<string>((resolve) => {
      const reader = new FileReader();
      reader.onloadend = () =>
        resolve(typeof reader.result === 'string' ? reader.result : TRANSPARENT_PIXEL);
      reader.onerror = () => resolve(TRANSPARENT_PIXEL);
      reader.readAsDataURL(blob);
    });
  } catch {
    return TRANSPARENT_PIXEL;
  }
}

async function preloadVisibleImages(
  iframeDoc: Document,
  cache: Map<string, string>
): Promise<void> {
  const imgs = Array.from(iframeDoc.querySelectorAll('img'));
  const uniqueUrls = new Set<string>();
  for (const img of imgs) {
    const src = img.currentSrc || img.getAttribute('src') || '';
    if (src && !src.startsWith('data:') && !cache.has(src)) {
      uniqueUrls.add(src);
    }
  }
  await Promise.all(
    Array.from(uniqueUrls).map(async (url) => {
      cache.set(url, TRANSPARENT_PIXEL);
      const dataUrl = await imageUrlToDataUrl(url);
      cache.set(url, dataUrl);
    })
  );
}

function buildClonedXhtml(
  iframeDoc: Document,
  cachedCss: string,
  imageCache: Map<string, string>,
  vw: number,
  vh: number
): string {
  const origRoot = iframeDoc.documentElement;
  const cloneRoot = origRoot.cloneNode(true) as HTMLElement;
  cloneRoot.setAttribute('xmlns', 'http://www.w3.org/1999/xhtml');

  // Preservar scroll principal del documento (se lee antes del loop para compensar elementos fixed)
  const win = iframeDoc.defaultView;
  const docScrollX =
    win?.scrollX || iframeDoc.documentElement.scrollLeft || iframeDoc.body?.scrollLeft || 0;
  const docScrollY =
    win?.scrollY || iframeDoc.documentElement.scrollTop || iframeDoc.body?.scrollTop || 0;
  const fixedAncestors = new WeakSet<Element>();

  // Sincronizar estado vivo de inputs, scroll y URLs de imágenes
  const origEls = origRoot.querySelectorAll('*');
  const cloneEls = cloneRoot.querySelectorAll('*');
  const len = Math.min(origEls.length, cloneEls.length);

  for (let i = 0; i < len; i++) {
    const orig = origEls[i] as HTMLElement;
    const clone = cloneEls[i] as HTMLElement;
    const tag = orig.tagName;

    if (tag === 'INPUT') {
      const inp = orig as HTMLInputElement;
      if (inp.type === 'checkbox' || inp.type === 'radio') {
        if (inp.checked) clone.setAttribute('checked', 'checked');
        else clone.removeAttribute('checked');
      } else {
        clone.setAttribute('value', inp.value || '');
      }
    } else if (tag === 'TEXTAREA') {
      clone.textContent = (orig as HTMLTextAreaElement).value || '';
    } else if (tag === 'SELECT') {
      const sel = orig as HTMLSelectElement;
      const cloneOpts = clone.querySelectorAll('option');
      Array.from(sel.options).forEach((opt, idx) => {
        if (cloneOpts[idx]) {
          if (opt.selected) cloneOpts[idx].setAttribute('selected', 'selected');
          else cloneOpts[idx].removeAttribute('selected');
        }
      });
    } else if (tag === 'IMG') {
      const img = orig as HTMLImageElement;
      const src = img.currentSrc || img.getAttribute('src') || '';
      clone.removeAttribute('srcset');
      clone.removeAttribute('loading');
      if (src.startsWith('data:')) {
        clone.setAttribute('src', src);
      } else if (src) {
        const cached = imageCache.get(src);
        if (cached) {
          clone.setAttribute('src', cached);
        } else {
          // Disparar precarga en segundo plano para los siguientes frames
          imageCache.set(src, TRANSPARENT_PIXEL);
          void imageUrlToDataUrl(src).then((dataUrl) => {
            imageCache.set(src, dataUrl);
          });
          clone.setAttribute('src', TRANSPARENT_PIXEL);
        }
      }
    }

    // Preservar scroll de contenedores internos (ej. modal de carrito, listas con overflow)
    if (
      tag !== 'HTML' &&
      tag !== 'BODY' &&
      (orig.scrollTop > 0 || orig.scrollLeft > 0)
    ) {
      const st = orig.scrollTop;
      const sl = orig.scrollLeft;
      clone.style.overflow = 'hidden';
      const children = Array.from(clone.children) as HTMLElement[];
      for (const ch of children) {
        const prevTransform = ch.style.transform || '';
        ch.style.transform = `translate(${-sl}px, ${-st}px) ${prevTransform}`.trim();
      }
    }

    // Compensar elementos position:fixed cuando body se desplaza con transform por scroll
    if (
      (docScrollX > 0 || docScrollY > 0) &&
      tag !== 'HTML' &&
      tag !== 'BODY' &&
      win
    ) {
      let hasFixedAncestor = false;
      let parent = orig.parentElement;
      while (parent) {
        if (fixedAncestors.has(parent)) {
          hasFixedAncestor = true;
          break;
        }
        parent = parent.parentElement;
      }
      if (!hasFixedAncestor) {
        const computedPos = win.getComputedStyle(orig).position;
        if (computedPos === 'fixed') {
          fixedAncestors.add(orig);
          const prevTransform = clone.style.transform || '';
          clone.style.transform = `translate(${docScrollX}px, ${docScrollY}px) ${prevTransform}`.trim();
        }
      }
    }
  }

  // Limpiar nodos que no son válidos o pueden bloquear la rasterización SVG
  cloneRoot
    .querySelectorAll('script, noscript, link[rel="stylesheet"], iframe, video, audio')
    .forEach((el) => el.remove());

  let head = cloneRoot.querySelector('head');
  if (!head) {
    head = iframeDoc.createElement('head');
    cloneRoot.insertBefore(head, cloneRoot.firstChild);
  }
  // Eliminar <style> duplicados si ya recolectamos todo el CSS
  if (cachedCss) {
    head.querySelectorAll('style').forEach((s) => s.remove());
    const styleNode = iframeDoc.createElement('style');
    styleNode.textContent = cachedCss;
    head.appendChild(styleNode);
  }
  // Evitar que animaciones CSS se reinicien en t=0 (opacity:0) o que content-visibility:auto oculte tarjetas en el snapshot SVG
  const snapshotFixStyle = iframeDoc.createElement('style');
  snapshotFixStyle.textContent =
    '*, *::before, *::after { animation: none !important; transition: none !important; content-visibility: visible !important; }';
  head.appendChild(snapshotFixStyle);

  const cloneBody = cloneRoot.querySelector('body') as HTMLElement | null;
  if (cloneBody) {
    cloneBody.style.margin = cloneBody.style.margin || '0';
    if (docScrollX > 0 || docScrollY > 0) {
      const prevTransform = cloneBody.style.transform || '';
      cloneBody.style.transform = `translate(${-docScrollX}px, ${-docScrollY}px) ${prevTransform}`.trim();
    }
  }

  cloneRoot.style.width = `${vw}px`;
  cloneRoot.style.height = `${vh}px`;
  cloneRoot.style.overflow = 'hidden';

  const serialized = sanitizeXmlText(new XMLSerializer().serializeToString(cloneRoot));
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${vw}" height="${vh}" viewBox="0 0 ${vw} ${vh}"><foreignObject width="100%" height="100%">${serialized}</foreignObject></svg>`;
}

function drawMouseOverlay(
  mountEl: HTMLElement,
  ctx: CanvasRenderingContext2D,
  vw: number,
  vh: number,
  canvasW: number,
  canvasH: number,
  primaryColor: string
): void {
  const scaleX = canvasW / vw;
  const scaleY = canvasH / vh;

  // 1. Dibujar rastro del mouse de rrweb si existe
  const tailCanvas = mountEl.querySelector('canvas.replayer-mouse-tail') as HTMLCanvasElement | null;
  if (tailCanvas && tailCanvas.width > 0 && tailCanvas.height > 0) {
    try {
      ctx.drawImage(tailCanvas, 0, 0, canvasW, canvasH);
    } catch {
      // ignore
    }
  }

  // 2. Dibujar puntero/toque de rrweb
  const mouseEl = mountEl.querySelector('.replayer-mouse') as HTMLElement | null;
  if (!mouseEl) return;

  const style = window.getComputedStyle(mouseEl);
  if (style.display === 'none' || style.visibility === 'hidden' || style.opacity === '0') {
    return;
  }

  let x = parseFloat(mouseEl.style.left || '0') || 0;
  let y = parseFloat(mouseEl.style.top || '0') || 0;

  if (x === 0 && y === 0 && style.transform && style.transform !== 'none') {
    const match = style.transform.match(/matrix\(([^)]+)\)/);
    if (match) {
      const nums = match[1].split(',').map((n) => parseFloat(n.trim()));
      if (nums.length >= 6) {
        x = nums[4] || 0;
        y = nums[5] || 0;
      }
    }
  }

  if (x <= 0 && y <= 0) return;

  const cx = x * scaleX;
  const cy = y * scaleY;
  const isActive = mouseEl.classList.contains('active');

  ctx.save();
  if (isActive) {
    ctx.beginPath();
    ctx.arc(cx, cy, 16 * scaleX, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(220, 38, 38, 0.25)';
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.strokeStyle = primaryColor;
    ctx.stroke();
  }

  ctx.beginPath();
  ctx.arc(cx, cy, 6 * scaleX, 0, Math.PI * 2);
  ctx.fillStyle = primaryColor;
  ctx.fill();
  ctx.lineWidth = 2;
  ctx.strokeStyle = '#ffffff';
  ctx.stroke();
  ctx.restore();
}

export async function startDirectSessionVideoExport(
  options: SessionVideoExportOptions
): Promise<SessionVideoExportController> {
  const {
    mountEl,
    viewportW,
    viewportH,
    sessionId,
    primaryColor = '#dc2626',
    onFrameRendered,
    onFinished,
    onError,
  } = options;

  const iframe = mountEl.querySelector('iframe') as HTMLIFrameElement | null;
  const iframeDoc = iframe?.contentDocument;
  if (!iframe || !iframeDoc || !iframeDoc.documentElement) {
    throw new Error('No se encontró el reproductor de sesión listo para exportar.');
  }

  if (typeof MediaRecorder === 'undefined') {
    throw new Error('Tu navegador no soporta la grabación de video (MediaRecorder).');
  }

  const vw = Math.max(280, Math.round(viewportW || 390));
  const vh = Math.max(400, Math.round(viewportH || 780));

  // Limitar resolución máxima en escritorio para mantener buena fluidez, siempre dimensiones pares (H.264)
  const maxDim = 960;
  const downScale = Math.min(1, maxDim / Math.max(vw, vh));
  const rawW = Math.round(vw * downScale);
  const rawH = Math.round(vh * downScale);
  const canvasW = rawW % 2 === 0 ? rawW : rawW - 1;
  const canvasH = rawH % 2 === 0 ? rawH : rawH - 1;

  const canvas = document.createElement('canvas');
  canvas.width = canvasW;
  canvas.height = canvasH;
  const ctx = canvas.getContext('2d', { alpha: false });
  if (!ctx || typeof canvas.captureStream !== 'function') {
    throw new Error('Tu navegador no soporta exportación directa desde canvas.');
  }

  // Fondo inicial blanco
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, canvasW, canvasH);

  // Precargar CSS e imágenes antes de iniciar la grabación
  const cachedCss = await collectIframeStyles(iframeDoc);
  const imageCache = new Map<string, string>();
  await preloadVisibleImages(iframeDoc, imageCache);

  const mimeCandidates = [
    { mime: 'video/mp4;codecs=avc1.42E01E', ext: 'mp4' },
    { mime: 'video/mp4', ext: 'mp4' },
    { mime: 'video/webm;codecs=vp9', ext: 'webm' },
    { mime: 'video/webm;codecs=vp8', ext: 'webm' },
    { mime: 'video/webm', ext: 'webm' },
  ];
  const chosen =
    mimeCandidates.find((c) => MediaRecorder.isTypeSupported(c.mime)) || {
      mime: '',
      ext: 'webm',
    };

  const stream = canvas.captureStream(24);
  const recorder = new MediaRecorder(
    stream,
    chosen.mime ? { mimeType: chosen.mime, videoBitsPerSecond: 3_500_000 } : undefined
  );

  const chunks: Blob[] = [];
  let running = true;
  let aborted = false;
  let rendering = false;
  let frameTimer: number | null = null;
  const sessionShort = sessionId.slice(-8);

  recorder.ondataavailable = (ev) => {
    if (ev.data && ev.data.size > 0) {
      chunks.push(ev.data);
    }
  };

  recorder.onerror = () => {
    running = false;
    if (frameTimer !== null) window.clearTimeout(frameTimer);
    onError('Ocurrió un error al codificar el archivo de video.');
  };

  recorder.onstop = () => {
    running = false;
    if (frameTimer !== null) {
      window.clearTimeout(frameTimer);
      frameTimer = null;
    }
    stream.getTracks().forEach((t) => {
      try {
        t.stop();
      } catch {
        // ignore
      }
    });

    if (aborted) return;

    const blob = new Blob(chunks, { type: chosen.mime || 'video/webm' });
    if (blob.size === 0) {
      onError('El video generado resultó vacío. Inténtalo nuevamente.');
      return;
    }

    const filename = `sesion-${sessionShort}.${chosen.ext}`;
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 5000);

    onFinished(filename, blob.size);
  };

  const renderSingleFrame = async (): Promise<void> => {
    if (!running || rendering) return;
    const currentIframe = mountEl.querySelector('iframe') as HTMLIFrameElement | null;
    const currentDoc = currentIframe?.contentDocument;
    if (!currentDoc || !currentDoc.documentElement) return;

    rendering = true;
    try {
      const svgStr = buildClonedXhtml(currentDoc, cachedCss, imageCache, vw, vh);
      const dataUrl = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svgStr)}`;

      await new Promise<void>((resolve) => {
        const img = new Image();
        img.onload = () => {
          ctx.fillStyle = '#ffffff';
          ctx.fillRect(0, 0, canvasW, canvasH);
          ctx.drawImage(img, 0, 0, canvasW, canvasH);
          drawMouseOverlay(mountEl, ctx, vw, vh, canvasW, canvasH, primaryColor);
          onFrameRendered?.();
          resolve();
        };
        img.onerror = () => resolve();
        img.src = dataUrl;
      });
    } catch {
      // ignorar fallo puntual de un frame y continuar
    } finally {
      rendering = false;
    }
  };

  const scheduleNextFrame = () => {
    if (!running) return;
    frameTimer = window.setTimeout(async () => {
      await renderSingleFrame();
      if (running) {
        scheduleNextFrame();
      }
    }, 55); // ~18 fps estables
  };

  // Renderizar primer frame inmediatamente antes de arrancar MediaRecorder
  await renderSingleFrame();
  recorder.start(250);
  scheduleNextFrame();

  return {
    finishAndSave: () => {
      if (!running) return;
      running = false;
      if (frameTimer !== null) {
        window.clearTimeout(frameTimer);
        frameTimer = null;
      }
      if (recorder.state !== 'inactive') {
        try {
          recorder.stop();
        } catch {
          // ignore
        }
      }
    },
    cancel: () => {
      aborted = true;
      running = false;
      if (frameTimer !== null) {
        window.clearTimeout(frameTimer);
        frameTimer = null;
      }
      if (recorder.state !== 'inactive') {
        try {
          recorder.stop();
        } catch {
          // ignore
        }
      } else {
        stream.getTracks().forEach((t) => {
          try {
            t.stop();
          } catch {
            // ignore
          }
        });
      }
    },
  };
}
