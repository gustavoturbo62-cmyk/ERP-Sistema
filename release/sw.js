const CACHE_NAME = 'gastro-pwa-v5';
const CORE_ASSETS = ['/', '/manifest.webmanifest', '/api/favicon.php'];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(CACHE_NAME)
      .then((cache) => cache.addAll(CORE_ASSETS).catch(() => undefined))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k)))
      )
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;

  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;

  // Nunca interceptar APIs, SSE ni scripts PHP dinámicos
  if (url.pathname.startsWith('/api/') || url.pathname.startsWith('/realtime/')) {
    return;
  }

  // Navegación / HTML: Network-first sin caché HTTP obsoleta, con respaldo en caché solo offline
  if (req.mode === 'navigate' || req.headers.get('accept')?.includes('text/html')) {
    event.respondWith(
      fetch(new Request(req, { cache: 'no-cache' }))
        .then((res) => {
          if (res && res.ok && (res.headers.get('content-type') || '').includes('text/html')) {
            const copy = res.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(req, copy)).catch(() => undefined);
          }
          return res;
        })
        .catch(() => caches.match(req).then((cached) => cached || caches.match('/')))
    );
    return;
  }

  // Assets estáticos con hash: Cache-first (solo cachea respuestas 200 válidas; nunca cachea 404/HTML)
  if (url.pathname.startsWith('/assets/')) {
    event.respondWith(
      caches.match(req).then((cached) => {
        if (cached) return cached;
        return fetch(req).then((res) => {
          const ct = res.headers.get('content-type') || '';
          if (res && res.ok && !ct.includes('text/html')) {
            const copy = res.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(req, copy)).catch(() => undefined);
          }
          return res;
        });
      })
    );
  }
});

// Web Push remoto (si se configura servidor VAPID)
self.addEventListener('push', (event) => {
  let payload = {
    title: 'Gastro Restaurante',
    body: 'Tienes una actualización en tu pedido.',
    url: '/',
    tag: 'gastro-order-update',
  };
  try {
    if (event.data) {
      payload = { ...payload, ...event.data.json() };
    }
  } catch {
    if (event.data) {
      payload.body = event.data.text();
    }
  }

  event.waitUntil(
    self.registration.showNotification(payload.title, {
      body: payload.body,
      icon: payload.icon || '/api/favicon.php',
      badge: payload.icon || '/api/favicon.php',
      ...(payload.image ? { image: payload.image } : {}),
      tag: payload.tag || 'gastro-marketing-push',
      data: { url: payload.url || '/' },
      renotify: true,
    })
  );
});

// Notificaciones locales disparadas desde la app (separadas por superficie: storefront vs admin)
self.addEventListener('message', (event) => {
  const data = event.data;
  if (!data || data.type !== 'SHOW_LOCAL_NOTIFICATION') return;
  const resolvedIcon = data.icon || '/api/favicon.php';
  const scope = data.scope === 'admin' ? 'admin' : 'storefront';
  const defaultUrl = scope === 'admin' ? '/admin' : '/?view=orders';
  event.waitUntil(
    self.registration.showNotification(data.title || 'Khalessi Pizza', {
      body: data.body || '',
      icon: resolvedIcon,
      badge: resolvedIcon,
      tag: data.tag || (scope === 'admin' ? 'kh-erp-notice' : 'kh-store-order-status'),
      data: { url: data.url || defaultUrl, scope },
      renotify: true,
    })
  );
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const targetScope = event.notification.data?.scope || 'storefront';
  const targetUrl = event.notification.data?.url || (targetScope === 'admin' ? '/admin' : '/');
  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clientList) => {
      const matchesScope = (clientUrl) => {
        try {
          const u = new URL(clientUrl);
          const isAdminWin =
            u.pathname.startsWith('/admin') ||
            u.pathname.startsWith('/inbox') ||
            u.pathname.startsWith('/kiosk');
          return targetScope === 'admin' ? isAdminWin : !isAdminWin;
        } catch {
          return false;
        }
      };

      const matchedClient = clientList.find((c) => 'focus' in c && matchesScope(c.url));
      if (matchedClient) {
        if (targetUrl && targetUrl !== '/' && 'navigate' in matchedClient && !matchedClient.url.includes(targetUrl)) {
          return matchedClient.navigate(targetUrl).then((navigated) => (navigated ? navigated.focus() : matchedClient.focus()));
        }
        return matchedClient.focus();
      }
      if (self.clients.openWindow) {
        return self.clients.openWindow(targetUrl);
      }
    })
  );
});
