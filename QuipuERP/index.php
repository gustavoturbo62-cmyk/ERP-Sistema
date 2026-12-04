<?php
declare(strict_types=1);

require_once __DIR__ . '/api/bootstrap.php';

$cfg = quipuLoadConfig();
$og = $cfg['og'];
$tx = $cfg['texts'];

$scheme = (!empty($_SERVER['HTTPS']) && $_SERVER['HTTPS'] !== 'off')
    || (strtolower($_SERVER['HTTP_X_FORWARDED_PROTO'] ?? '') === 'https') ? 'https' : 'http';
$host = $_SERVER['HTTP_HOST'] ?? 'localhost';
$baseDir = rtrim(str_replace('\\', '/', dirname($_SERVER['SCRIPT_NAME'] ?? '/')), '/');
$origin = $scheme . '://' . $host . ($baseDir === '' ? '' : $baseDir);

$canonicalUrl = $og['ogUrl'] !== '' ? $og['ogUrl'] : ($origin . '/');
$ogImageRaw = $og['ogImage'] !== '' ? $og['ogImage'] : 'share.jpg';
$ogImageAbs = preg_match('#^https?://#i', $ogImageRaw)
    ? $ogImageRaw
    : ($origin . '/' . ltrim($ogImageRaw, '/'));

// Vertical landing support (?rubro=pizzerias|pollerias|restobares|dark-kitchens)
$verticals = [
    'pizzerias' => [
        'title' => 'QuipuERP para Pizzerías — POS, KDS Horno y Delivery 0% comisión',
        'accent' => 'pizzerías que escalan',
        'eyebrow' => 'QuipuERP Pizzerías · Mitades, bordes, KDS horno y SUNAT',
    ],
    'pollerias' => [
        'title' => 'QuipuERP para Pollerías — Caja rápida, KDS y Delivery propio',
        'accent' => 'pollerías de alta rotación',
        'eyebrow' => 'QuipuERP Pollerías · Combos, tickets 80 mm y SUNAT',
    ],
    'restobares' => [
        'title' => 'QuipuERP para Restobares — Mesas, Barra KDS y División de cuentas',
        'accent' => 'restobares sin cuellos de botella',
        'eyebrow' => 'QuipuERP Restobares · Salón, barra, reservas y SUNAT',
    ],
    'dark-kitchens' => [
        'title' => 'QuipuERP para Dark Kitchens — Tienda web 0%, WhatsApp Bot y Delivery',
        'accent' => 'dark kitchens multimarca',
        'eyebrow' => 'QuipuERP Dark Kitchens · Varias marcas en una sola cocina KDS',
    ],
];
$rubro = strtolower(trim((string)($_GET['rubro'] ?? '')));
$activeVertical = $verticals[$rubro] ?? null;

$renderPageTitle = $activeVertical ? $activeVertical['title'] : $og['pageTitle'];
$renderOgTitle = $activeVertical ? $activeVertical['title'] : $og['ogTitle'];
$renderOgDesc = $og['ogDescription'];
$renderHeroAccent = $activeVertical ? $activeVertical['accent'] : $tx['heroAccent'];
$renderHeroEyebrow = $activeVertical ? $activeVertical['eyebrow'] : $tx['heroEyebrow'];

$waClean = preg_replace('/[^0-9]/', '', (string)($tx['whatsappNumber'] ?? '')) ?? '';
$waHref = strlen($waClean) >= 8
    ? ('https://wa.me/' . $waClean . '?text=' . rawurlencode('Hola, quiero conocer QuipuERP y agendar una demo en vivo.'))
    : '#contacto';
$emailClean = trim((string)($tx['contactEmail'] ?? ''));

$publicClientConfig = [
    'whatsappNumber' => $tx['whatsappNumber'] ?? '',
    'contactEmail' => $emailClean,
];

$jsonLd = [
    '@context' => 'https://schema.org',
    '@graph' => [
        [
            '@type' => 'Organization',
            'name' => $og['siteName'],
            'url' => $canonicalUrl,
            'logo' => $origin . '/favicon.svg',
        ],
        [
            '@type' => 'SoftwareApplication',
            'name' => $og['siteName'],
            'applicationCategory' => 'BusinessApplication',
            'operatingSystem' => 'Web, Android, iOS',
            'description' => $og['description'],
        ],
    ],
];
?><!doctype html>
<html lang="es-PE">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover, interactive-widget=resizes-content">
<title><?= quipuEsc($renderPageTitle) ?></title>
<meta name="description" content="<?= quipuEsc($og['description']) ?>">
<meta name="color-scheme" content="light dark">
<meta name="theme-color" media="(prefers-color-scheme: light)" content="#ffffff">
<meta name="theme-color" media="(prefers-color-scheme: dark)" content="#111114">
<meta name="apple-mobile-web-app-capable" content="yes">
<meta name="apple-mobile-web-app-status-bar-style" content="default">
<link rel="manifest" href="manifest.webmanifest">
<link rel="canonical" href="<?= quipuEsc($canonicalUrl) ?>">
<link rel="alternate" hreflang="es-PE" href="<?= quipuEsc($canonicalUrl) ?>">
<link rel="alternate" hreflang="es" href="<?= quipuEsc($canonicalUrl) ?>">
<meta property="og:type" content="website">
<meta property="og:site_name" content="<?= quipuEsc($og['siteName']) ?>">
<meta property="og:url" content="<?= quipuEsc($canonicalUrl) ?>">
<meta property="og:title" content="<?= quipuEsc($renderOgTitle) ?>">
<meta property="og:description" content="<?= quipuEsc($renderOgDesc) ?>">
<meta property="og:image" content="<?= quipuEsc($ogImageAbs) ?>">
<meta name="twitter:card" content="<?= quipuEsc($og['twitterCard']) ?>">
<meta name="twitter:title" content="<?= quipuEsc($renderOgTitle) ?>">
<meta name="twitter:description" content="<?= quipuEsc($renderOgDesc) ?>">
<meta name="twitter:image" content="<?= quipuEsc($ogImageAbs) ?>">
<link rel="icon" href="favicon.svg" type="image/svg+xml">
<link rel="apple-touch-icon" href="favicon.svg">
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="https://fonts.googleapis.com/css2?family=Geist+Mono:wght@400;500;600;700&family=Inter:wght@400;500;600;700&display=swap" rel="stylesheet">
<script type="application/ld+json"><?= json_encode($jsonLd, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES) ?></script>
<script>
  window.__QUIPU_CONFIG__ = <?= json_encode($publicClientConfig, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES) ?>;
  try {
    const saved = localStorage.getItem('quipuerp_theme');
    if (saved === 'dark') document.documentElement.setAttribute('data-theme', 'dark');
  } catch {}
</script>
<link rel="stylesheet" href="quipu.css?v=<?= @filemtime(__DIR__ . '/quipu.css') ?: 6 ?>">
</head>
<body>
<a class="skip-link" href="#inicio">Ir al contenido principal</a>

<!-- TOP APP BAR -->
<header class="topbar">
  <div class="wrap topbar__inner">
    <a class="brand-link" href="#inicio">
      <img src="favicon.svg" alt="" width="28" height="28">
      <span><?= quipuEsc($og['siteName']) ?></span>
      <?php if ($tx['brandTag'] !== ''): ?><span class="brand-tag"><?= quipuEsc($tx['brandTag']) ?></span><?php endif; ?>
    </a>

    <nav class="topbar__nav" aria-label="Navegación principal">
      <a class="topbar__link is-active" href="#inicio">Inicio</a>
      <a class="topbar__link" href="#modulos">Flujo</a>
      <a class="topbar__link" href="#ahorro">Ahorro</a>
      <a class="topbar__link" href="#beneficios">Beneficios</a>
      <a class="topbar__link" href="#contacto">Demo</a>
    </nav>

    <div class="topbar__actions">
      <button class="btn btn--secondary btn--icon theme-btn" type="button" id="theme-toggle" aria-label="Cambiar modo claro u oscuro" aria-pressed="false">
        <svg class="ico-moon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8Z"/></svg>
        <svg class="ico-sun" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/></svg>
      </button>
      <a class="btn btn--primary" href="<?= quipuEsc($waHref) ?>"<?= strlen($waClean) >= 8 ? ' target="_blank" rel="noopener"' : '' ?>>Agendar demo</a>
    </div>
  </div>
</header>

<main>
  <!-- SECCIÓN 1: HERO VISUAL INTERACTIVO -->
  <section class="hero" id="inicio" aria-labelledby="hero-title">
    <div class="wrap hero__stack">
      <div class="hero__intro">
        <span class="eyebrow"><i></i><?= quipuEsc($renderHeroEyebrow) ?></span>
        <h1 id="hero-title"><?= quipuEsc($tx['heroTitle']) ?> <span class="accent"><?= quipuEsc($renderHeroAccent) ?></span></h1>
        <p class="hero__lead">Unifica caja táctil, cocina KDS, inventario por recetas, delivery propio, tienda web sin comisiones y gestión de redes en una sola plataforma.</p>
        <div class="hero__cta">
          <a class="btn btn--primary btn--lg" href="<?= quipuEsc($waHref) ?>"<?= strlen($waClean) >= 8 ? ' target="_blank" rel="noopener"' : '' ?>>
            Ver demo en vivo
            <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3.5 8h9M8.5 3.5 13 8l-4.5 4.5"/></svg>
          </a>
          <a class="btn btn--secondary btn--lg" href="#beneficios">Explorar beneficios</a>
        </div>
      </div>

      <!-- INTERACTIVE GRAPHIC COMMAND CENTER -->
      <div class="workspace" aria-label="Demo interactiva de QuipuERP">
        <div class="workspace__chrome">
          <div class="ws-controls">
            <span class="chrome-dots" aria-hidden="true"><i></i><i></i><i></i></span>
            <div class="mini-seg" role="group" aria-label="Simular sedes">
              <button type="button" class="is-on" data-branch-sim="1">1 sede</button>
              <button type="button" data-branch-sim="3">3 sedes</button>
            </div>
          </div>
          <div class="ws-tabs" role="tablist" aria-label="Vistas interactivas del sistema">
            <button class="ws-tab" type="button" role="tab" aria-selected="true" aria-controls="pane-pedidos" id="tab-pedidos"><span class="dot" aria-hidden="true"></span>Ventas &amp; POS</button>
            <button class="ws-tab" type="button" role="tab" aria-selected="false" aria-controls="pane-kds" id="tab-kds">Cocina KDS</button>
            <button class="ws-tab" type="button" role="tab" aria-selected="false" aria-controls="pane-delivery" id="tab-delivery">Delivery Mapa</button>
            <button class="ws-tab" type="button" role="tab" aria-selected="false" aria-controls="pane-pos" id="tab-pos">WhatsApp Bot</button>
          </div>
        </div>

        <div class="workspace__body">
          <!-- TAB 1: GRÁFICA INTERACTIVA + MÉTODOS DE PAGO + SIMULADOR POS TÁCTIL -->
          <div class="ws-pane" id="pane-pedidos" role="tabpanel" aria-labelledby="tab-pedidos">
            <div class="hero-visual-grid">
              <div class="chart-card">
                <div class="chart-head">
                  <div>
                    <span class="kpi-box__lbl">Ventas de la semana (<span id="sim-branch-label">1 sede</span>)</span>
                    <div class="kpi-box__val" id="sim-week-sales" style="margin-top:4px;">S/ 11,420</div>
                  </div>
                  <div style="text-align:right;">
                    <span class="badge badge--ok"><i></i>+18.4%</span>
                    <div style="font:500 11px/1.4 var(--font-mono);color:var(--muted);margin-top:4px;">Ticket prom. <b id="sim-avg-ticket">S/ 54</b></div>
                  </div>
                </div>
                <div class="chart-bars" id="week-chart" aria-label="Gráfica semanal interactiva">
                  <div class="chart-bar" tabindex="0" data-day="Lun" data-pen="1180"><span class="chart-tip">S/ 1,180</span><i style="--h:46%"></i><span>Lun</span></div>
                  <div class="chart-bar" tabindex="0" data-day="Mar" data-pen="1420"><span class="chart-tip">S/ 1,420</span><i style="--h:56%"></i><span>Mar</span></div>
                  <div class="chart-bar" tabindex="0" data-day="Mié" data-pen="1350"><span class="chart-tip">S/ 1,350</span><i style="--h:52%"></i><span>Mié</span></div>
                  <div class="chart-bar" tabindex="0" data-day="Jue" data-pen="1740"><span class="chart-tip">S/ 1,740</span><i style="--h:70%"></i><span>Jue</span></div>
                  <div class="chart-bar is-peak" tabindex="0" data-day="Vie" data-pen="2210"><span class="chart-tip">S/ 2,210</span><i style="--h:92%"></i><span>Vie</span></div>
                  <div class="chart-bar is-peak" tabindex="0" data-day="Sáb" data-pen="2480"><span class="chart-tip">S/ 2,480</span><i style="--h:100%"></i><span>Sáb</span></div>
                  <div class="chart-bar" tabindex="0" data-day="Dom" data-pen="1890"><span class="chart-tip">S/ 1,890</span><i style="--h:78%"></i><span>Dom</span></div>
                </div>
                <div style="display:grid;gap:6px;">
                  <div class="pay-bar" aria-hidden="true">
                    <i style="width:42%;background:#c2410c;"></i>
                    <i style="width:31%;background:#0284c7;"></i>
                    <i style="width:18%;background:#059669;"></i>
                    <i style="width:9%;background:#d97706;"></i>
                  </div>
                  <div class="pay-legend">
                    <span><b style="background:#c2410c;"></b>Yape 42%</span>
                    <span><b style="background:#0284c7;"></b>Tarjeta 31%</span>
                    <span><b style="background:#059669;"></b>Efectivo 18%</span>
                    <span><b style="background:#d97706;"></b>Plin 9%</span>
                  </div>
                </div>
              </div>

              <!-- SIMULADOR TÁCTIL POS + BOLETA SUNAT -->
              <div class="pos-sim">
                <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;">
                  <strong style="font-size:13px;">Prueba el POS táctil</strong>
                  <span class="badge badge--brand" id="pos-sunat-badge">0% comisión</span>
                </div>
                <div class="pos-items">
                  <button class="pos-chip" type="button" data-pos-add="Pizza Margarita" data-pos-pen="36">+ Margarita <strong>S/ 36</strong></button>
                  <button class="pos-chip" type="button" data-pos-add="Pepperoni" data-pos-pen="42">+ Pepperoni <strong>S/ 42</strong></button>
                  <button class="pos-chip" type="button" data-pos-add="Limonada" data-pos-pen="12">+ Limonada <strong>S/ 12</strong></button>
                </div>
                <div class="mini-row" style="min-height:38px;">
                  <span id="pos-ticket-items">1 ítem: Pizza Margarita</span>
                  <strong class="mono" id="pos-ticket-total">S/ 36</strong>
                </div>
                <div class="pos-footer">
                  <button class="btn btn--secondary btn--sm" type="button" id="pos-reset-btn">Limpiar</button>
                  <button class="btn btn--primary btn--sm" type="button" id="pos-emit-btn">Emitir boleta SUNAT</button>
                </div>
              </div>
            </div>
          </div>

          <!-- TAB 2: COCINA KDS INTERACTIVA -->
          <div class="ws-pane" id="pane-kds" role="tabpanel" aria-labelledby="tab-kds" hidden>
            <div class="kds-grid">
              <div class="kds-card" data-kds-card>
                <div class="kds-card__head"><span>Mesa 6 · #Q-418</span><span class="badge badge--brand mono" data-kds-badge>04:12</span></div>
                <div class="gfx-progress"><i data-kds-bar style="width:45%"></i></div>
                <ul class="kds-card__items"><li><b>1× Pizza Margarita</b></li><li><b>1× Pepperoni al horno</b></li></ul>
                <button class="btn btn--secondary btn--sm" type="button" data-kds-toggle>Marcar listo</button>
              </div>
              <div class="kds-card" data-kds-card>
                <div class="kds-card__head"><span>Delivery · #Q-421</span><span class="badge badge--warn mono" data-kds-badge>07:45</span></div>
                <div class="gfx-progress gfx-progress--warn"><i data-kds-bar style="width:78%"></i></div>
                <ul class="kds-card__items"><li><b>2× Cuatro Quesos</b></li><li><b>1× Pan al ajo</b></li></ul>
                <button class="btn btn--secondary btn--sm" type="button" data-kds-toggle>Marcar listo</button>
              </div>
              <div class="kds-card" data-kds-card>
                <div class="kds-card__head"><span>Kiosco 2 · #Q-422</span><span class="badge badge--ok mono" data-kds-badge>Listo</span></div>
                <div class="gfx-progress"><i data-kds-bar style="width:100%"></i></div>
                <ul class="kds-card__items"><li><b>1× Combo Almuerzo</b></li><li><b>1× Chicha 500 ml</b></li></ul>
                <button class="btn btn--secondary btn--sm" type="button" data-kds-toggle>Reabrir</button>
              </div>
            </div>
          </div>

          <!-- TAB 3: DELIVERY MAPA ANIMADO -->
          <div class="ws-pane" id="pane-delivery" role="tabpanel" aria-labelledby="tab-delivery" hidden>
            <div class="hero-visual-grid">
              <svg class="gfx-map" style="height:164px;" viewBox="0 0 360 150" fill="none" aria-label="Mapa animado de ruta delivery">
                <path d="M0 40H360M0 95H360M90 0V150M220 0V150" stroke="currentColor" stroke-opacity="0.08" stroke-width="1"/>
                <path d="M58 112 C 125 112, 130 46, 200 46 S 265 84, 304 52" stroke="#c2410c" stroke-width="3" stroke-dasharray="6 5" stroke-linecap="round"/>
                <circle cx="58" cy="112" r="8" fill="#09090b"/>
                <circle cx="304" cy="52" r="8" fill="#0284c7"/>
                <circle class="rider-dot" id="rider-dot" r="7" fill="#f97316" stroke="#ffffff" stroke-width="2.5"/>
              </svg>
              <div style="display:grid;gap:10px;align-content:center;">
                <div class="mini-row"><b>Motorizado en ruta</b><span class="badge badge--info"><i></i>11 min ETA</span></div>
                <div class="mini-row"><b>Geocerca</b><span class="mono">2.4 km · Tarifa fija</span></div>
                <div class="mini-row"><b>Respaldo entrega</b><span class="badge badge--ok">Foto + GPS</span></div>
                <button class="btn btn--secondary btn--sm" type="button" id="rider-pause-btn">Pausar ruta</button>
              </div>
            </div>
          </div>

          <!-- TAB 4: WHATSAPP BOT INTERACTIVO -->
          <div class="ws-pane" id="pane-pos" role="tabpanel" aria-labelledby="tab-pos" hidden>
            <div class="chat-visual" id="wa-sim-chat">
              <div class="chat-bubble chat-bubble--in">Hola, quiero pedir para delivery</div>
              <div class="chat-bubble chat-bubble--out">¡Hola! Soy el Bot de <?= quipuEsc($og['siteName']) ?>. Elige una opción rápida:</div>
            </div>
            <div class="pos-items" style="margin-top:4px;">
              <button class="pos-chip" type="button" data-bot-action="pizza">Pedir Pizza Margarita</button>
              <button class="pos-chip" type="button" data-bot-action="carta">Ver Carta Digital</button>
            </div>
          </div>
        </div>

        <div class="workspace__status" aria-hidden="true">
          <span><i></i>Sincronizado en tiempo real</span>
          <span>POS · KDS · SUNAT · Delivery · 0% comisión</span>
        </div>
      </div>
    </div>
  </section>

  <!-- SECCIÓN 2: FLUJO VISUAL EN 4 PASOS (CARRUSEL SNAP EN MÓVIL) -->
  <section class="sec" id="modulos" aria-labelledby="modulos-h">
    <div class="wrap">
      <div class="sec__head">
        <span class="sec__kicker"><?= quipuEsc($tx['modulesKicker']) ?></span>
        <h2 id="modulos-h"><?= quipuEsc($tx['modulesTitle']) ?></h2>
        <p><?= quipuEsc($tx['modulesSubtitle']) ?></p>
      </div>

      <div class="flow-grid">
        <article class="flow-card">
          <div class="card__top"><span class="card__step">01 · PEDIDO</span><span class="badge badge--brand">0% com.</span></div>
          <div class="gfx-box">
            <div class="gfx-pills">
              <span class="gfx-pill">Salón POS</span>
              <span class="gfx-pill">Web propia</span>
              <span class="gfx-pill"><img src="assets/icons/whatsapp.svg" alt="" width="13" height="13" loading="lazy">WhatsApp</span>
              <span class="gfx-pill">Kiosco QR</span>
            </div>
          </div>
          <h3>Todos tus canales juntos</h3>
          <p>Cada pedido entra sin digitar dos veces.</p>
        </article>

        <article class="flow-card">
          <div class="card__top"><span class="card__step">02 · COCINA</span><span class="badge badge--warn">KDS</span></div>
          <div class="gfx-box">
            <div style="display:flex;justify-content:space-between;font-size:12px;font-weight:600;"><span>Horno · #418</span><span class="mono">04:12</span></div>
            <div class="gfx-progress"><i style="width:52%"></i></div>
            <div style="display:flex;justify-content:space-between;font-size:12px;font-weight:600;margin-top:4px;"><span>Barra · #419</span><span class="mono">08:05</span></div>
            <div class="gfx-progress gfx-progress--warn"><i style="width:82%"></i></div>
          </div>
          <h3>Comandas con alertas SLA</h3>
          <p>Horno y barra coordinados al segundo.</p>
        </article>

        <article class="flow-card">
          <div class="card__top"><span class="card__step">03 · COBRO</span><span class="badge badge--ok">SUNAT</span></div>
          <div class="gfx-box" style="padding:8px;">
            <div class="gfx-receipt">
              <div class="gfx-receipt__top"><span>B001-04812</span><span style="color:#10b981;">OK</span></div>
              <div class="gfx-receipt__amt">S/ 96.00</div>
              <div class="gfx-receipt__top"><span>Ticket 80 mm</span><span>Stock -2</span></div>
            </div>
          </div>
          <h3>Boleta y stock al instante</h3>
          <p>Imprime ticket y descuenta recetas.</p>
        </article>

        <article class="flow-card">
          <div class="card__top"><span class="card__step">04 · ENTREGA</span><span class="badge badge--info">GPS</span></div>
          <div class="gfx-box" style="padding:8px;">
            <svg class="gfx-map" viewBox="0 0 220 92" fill="none" aria-hidden="true">
              <path d="M0 30H220M0 64H220M70 0V92M150 0V92" stroke="currentColor" stroke-opacity="0.09" stroke-width="1"/>
              <path d="M28 68 C 72 68, 86 24, 130 24 S 170 50, 192 28" stroke="#0284c7" stroke-width="2.5" stroke-dasharray="5 4" stroke-linecap="round"/>
              <circle cx="28" cy="68" r="6" fill="#09090b"/>
              <circle cx="192" cy="28" r="6" fill="#0284c7"/>
            </svg>
          </div>
          <h3>App para motorizados</h3>
          <p>Tarifa por zona y foto al entregar.</p>
        </article>
      </div>
    </div>
  </section>

  <!-- SECCIÓN 3: CALCULADORA DE AHORRO VS APPS + ANTES VS DESPUÉS -->
  <section class="sec sec--canvas" id="ahorro" aria-labelledby="ahorro-h">
    <div class="wrap" style="display:grid;gap:28px;">
      <div class="calc-card">
        <div style="display:grid;gap:14px;">
          <span class="sec__kicker">Impacto directo en tu margen</span>
          <h2 id="ahorro-h" style="margin:0;font:700 clamp(22px,2.6vw,32px)/1.12 var(--font-sans);letter-spacing:-0.03em;">Deja de regalar el 28% en comisiones</h2>
          <p style="margin:0;font-size:14px;color:var(--muted);">Desliza o elige tu volumen mensual para ver cuánto margen recuperas con tu tienda web y WhatsApp Bot (0% comisión).</p>

          <div class="slider-block">
            <div class="slider-head">
              <label for="calc-orders">Pedidos delivery al mes</label>
              <strong class="slider-val-pill" id="calc-orders-val">400 pedidos</strong>
            </div>
            <input class="q-range" id="calc-orders" type="range" min="100" max="2500" step="50" value="400" style="--pct:12.5%">
            <div class="slider-presets" role="group" aria-label="Volumen rápido de pedidos">
              <button class="preset-chip" type="button" data-preset-orders="200">200</button>
              <button class="preset-chip is-on" type="button" data-preset-orders="400">400</button>
              <button class="preset-chip" type="button" data-preset-orders="1000">1,000</button>
              <button class="preset-chip" type="button" data-preset-orders="2000">2,000</button>
            </div>
          </div>

          <div class="slider-block">
            <div class="slider-head">
              <label for="calc-ticket">Ticket promedio por pedido</label>
              <strong class="slider-val-pill" id="calc-ticket-val">S/ 55</strong>
            </div>
            <input class="q-range" id="calc-ticket" type="range" min="25" max="150" step="5" value="55" style="--pct:24%">
            <div class="slider-presets" role="group" aria-label="Ticket promedio rápido">
              <button class="preset-chip" type="button" data-preset-ticket="35">S/ 35</button>
              <button class="preset-chip is-on" type="button" data-preset-ticket="55">S/ 55</button>
              <button class="preset-chip" type="button" data-preset-ticket="80">S/ 80</button>
              <button class="preset-chip" type="button" data-preset-ticket="120">S/ 120</button>
            </div>
          </div>
        </div>

        <div class="calc-result" aria-live="polite">
          <span style="font-size:11px;letter-spacing:0.06em;color:var(--inv-muted);font-family:var(--font-mono);">MARGEN RECUPERADO AL MES</span>
          <strong class="calc-result__big" id="calc-monthly">S/ 6,160</strong>

          <div class="calc-bars">
            <div class="calc-bar-row">
              <div><span>Apps de terceros (28% comisión)</span><strong class="mono" style="color:#fb7185;" id="calc-apps-loss">- S/ 6,160</strong></div>
              <div class="calc-bar-track"><i style="width:100%;background:#f43f5e;"></i></div>
            </div>
            <div class="calc-bar-row">
              <div><span>Con <?= quipuEsc($og['siteName']) ?> (0% comisión)</span><strong class="mono" style="color:#34d399;">S/ 0 comisión</strong></div>
              <div class="calc-bar-track"><i style="width:6%;background:#10b981;"></i></div>
            </div>
          </div>

          <div style="display:flex;justify-content:space-between;font-size:13px;">
            <span style="color:var(--inv-muted);">Ahorro anual proyectado</span>
            <strong class="mono" id="calc-yearly" style="color:#ffffff;">S/ 73,920</strong>
          </div>
          <a class="btn btn--primary" href="#beneficios" style="width:100%;margin-top:2px;">Ver todos los beneficios</a>
        </div>
      </div>

      <!-- ANTES VS DESPUÉS -->
      <div class="compare-grid">
        <div class="compare-col">
          <span class="badge badge--warn">Antes · Operación manual</span>
          <ul class="compare-list">
            <li><svg viewBox="0 0 16 16" fill="none" stroke="#e11d48" stroke-width="2" stroke-linecap="round"><path d="m4 4 8 8M12 4l-8 8"/></svg>Comandas en papel perdidas y retrasos en hora punta</li>
            <li><svg viewBox="0 0 16 16" fill="none" stroke="#e11d48" stroke-width="2" stroke-linecap="round"><path d="m4 4 8 8M12 4l-8 8"/></svg>25% a 30% de cada pedido delivery se va en comisiones</li>
            <li><svg viewBox="0 0 16 16" fill="none" stroke="#e11d48" stroke-width="2" stroke-linecap="round"><path d="m4 4 8 8M12 4l-8 8"/></svg>Boletas SUNAT y cuadre de insumos hechos a mano en Excel</li>
          </ul>
        </div>
        <div class="compare-col compare-col--after">
          <span class="badge badge--ok">Con <?= quipuEsc($og['siteName']) ?> · Todo conectado</span>
          <ul class="compare-list">
            <li><svg viewBox="0 0 16 16" fill="none" stroke="#059669" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m3 8.5 3 3 7-7"/></svg>Cocina KDS con alertas SLA y tiempos por estación</li>
            <li><svg viewBox="0 0 16 16" fill="none" stroke="#059669" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m3 8.5 3 3 7-7"/></svg>Tienda web y WhatsApp Bot con 0% de comisión</li>
            <li><svg viewBox="0 0 16 16" fill="none" stroke="#059669" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m3 8.5 3 3 7-7"/></svg>Boleta SUNAT automática + descuento de stock por receta</li>
          </ul>
        </div>
      </div>
    </div>
  </section>

  <!-- SECCIÓN 4: BENEFICIOS DEL SISTEMA (6 TARJETAS GRÁFICAS) -->
  <section class="sec" id="beneficios" aria-labelledby="beneficios-h">
    <div class="wrap" style="display:grid;gap:32px;">
      <div class="sec__head" style="margin-bottom:0;">
        <span class="sec__kicker">Beneficios reales en tu operación</span>
        <h2 id="beneficios-h">Todo lo que ganas desde el primer turno</h2>
        <p>Control total de inventario, personal, sucursales y clientes frecuentes sin depender de hojas de cálculo ni sistemas parchados.</p>
      </div>

      <div class="funnel-grid">
        <!-- Beneficio 1: Insumos y Recetas -->
        <article class="funnel-stage">
          <div class="card__top"><span class="card__step">INVENTARIO</span><span class="badge badge--ok">Por receta</span></div>
          <div class="gfx-box" style="min-height:112px;">
            <div style="display:flex;justify-content:space-between;font-size:12px;"><span>Queso mozzarella</span><strong class="mono">84%</strong></div>
            <div class="gfx-progress"><i style="width:84%"></i></div>
            <div style="display:flex;justify-content:space-between;font-size:12px;margin-top:4px;"><span>Masa madre</span><strong class="mono" style="color:var(--warn);">22% · Bajo</strong></div>
            <div class="gfx-progress gfx-progress--warn"><i style="width:22%"></i></div>
          </div>
          <h3 style="margin:0;font-size:16px;">Control de insumos y mermas</h3>
          <p style="margin:0;font-size:13px;color:var(--muted);">Cada plato vendido descuenta gramos exactos y avisa antes de quedarte sin stock.</p>
        </article>

        <!-- Beneficio 2: Multisucursal -->
        <article class="funnel-stage">
          <div class="card__top"><span class="card__step">MULTISUCURSAL</span><span class="badge badge--brand">En vivo</span></div>
          <div class="gfx-box" style="min-height:112px;">
            <div class="mini-row"><b>Miraflores</b><span class="badge badge--ok">Abierta</span></div>
            <div class="mini-row"><b>Surco</b><span class="badge badge--ok">Abierta</span></div>
            <div class="mini-row"><b>San Borja</b><span class="badge badge--info">Delivery</span></div>
          </div>
          <h3 style="margin:0;font-size:16px;">Todas tus sedes en un panel</h3>
          <p style="margin:0;font-size:13px;color:var(--muted);">Precios, cartas, stock y reportes consolidados o separados por local.</p>
        </article>

        <!-- Beneficio 3: Fidelización -->
        <article class="funnel-stage">
          <div class="card__top"><span class="card__step">FIDELIZACIÓN</span><span class="badge badge--brand">Base propia</span></div>
          <div class="gfx-box" style="min-height:112px;">
            <div class="coupon-ticket"><span>CUPÓN VIP15</span><span>-15% WEB</span></div>
            <div class="mini-row"><b>Puntos cliente</b><span class="mono">140 pts</span></div>
          </div>
          <h3 style="margin:0;font-size:16px;">Clientes que vuelven solos</h3>
          <p style="margin:0;font-size:13px;color:var(--muted);">Cupones, puntos y notificaciones push con tu propia base de clientes.</p>
        </article>

        <!-- Beneficio 4: Kiosco y QR -->
        <article class="funnel-stage">
          <div class="card__top"><span class="card__step">AUTOSERVICIO</span><span class="badge badge--info">Sin colas</span></div>
          <div class="gfx-box" style="min-height:112px;">
            <div class="gfx-pills">
              <span class="gfx-pill">Kiosco táctil</span>
              <span class="gfx-pill">Carta QR mesa</span>
              <span class="gfx-pill">Pago Yape / Culqi</span>
            </div>
          </div>
          <h3 style="margin:0;font-size:16px;">Más pedidos en hora punta</h3>
          <p style="margin:0;font-size:13px;color:var(--muted);">Tus clientes piden y pagan desde el kiosco o su celular sin saturar la caja.</p>
        </article>

        <!-- Beneficio 5: RRHH y Permisos -->
        <article class="funnel-stage">
          <div class="card__top"><span class="card__step">EQUIPO &amp; RBAC</span><span class="badge badge--ok">Seguro</span></div>
          <div class="gfx-box" style="min-height:112px;">
            <div class="gfx-pills">
              <span class="gfx-pill">Cajero</span>
              <span class="gfx-pill">Cocina KDS</span>
              <span class="gfx-pill">Motorizado</span>
              <span class="gfx-pill">Asistencia Foto + GPS</span>
            </div>
          </div>
          <h3 style="margin:0;font-size:16px;">Roles claros y asistencia</h3>
          <p style="margin:0;font-size:13px;color:var(--muted);">Cada rol ve solo lo que necesita y registra asistencia con foto y ubicación.</p>
        </article>

        <!-- Beneficio 6: Arqueo y Marketing -->
        <article class="funnel-stage">
          <div class="card__top"><span class="card__step">CRECIMIENTO</span><span class="badge badge--ok">+38% web</span></div>
          <div class="gfx-box" style="min-height:112px;">
            <div class="gfx-pills">
              <span class="gfx-pill"><img src="assets/icons/instagram.svg" alt="" width="13" height="13" loading="lazy">Instagram</span>
              <span class="gfx-pill"><img src="assets/icons/tiktok.svg" alt="" width="13" height="13" loading="lazy">TikTok</span>
              <span class="gfx-pill"><img src="assets/icons/meta.svg" alt="" width="13" height="13" loading="lazy">Meta Ads</span>
            </div>
            <svg viewBox="0 0 220 38" fill="none" style="width:100%;height:38px;" aria-hidden="true">
              <path d="M4 32 L54 28 L104 26 L154 14 L216 4" stroke="#c2410c" stroke-width="2.5" stroke-linecap="round"/>
              <circle cx="216" cy="4" r="3.5" fill="#c2410c"/>
            </svg>
          </div>
          <h3 style="margin:0;font-size:16px;">Marketing ligado a ventas</h3>
          <p style="margin:0;font-size:13px;color:var(--muted);">Suma nuestro equipo de redes y mide cada campaña directo en tus pedidos reales.</p>
        </article>
      </div>

      <!-- HARDWARE COMPATIBLE + GARANTÍAS -->
      <div class="hw-grid" aria-label="Hardware compatible y garantías">
        <div class="hw-item">
          <span class="card__step">HARDWARE</span>
          <strong>Tablet Android / PC</strong>
          <span>Funciona en navegador o APK nativa.</span>
        </div>
        <div class="hw-item">
          <span class="card__step">IMPRESIÓN</span>
          <strong>Ticketera 80 mm</strong>
          <span>Epson, Bixolon, USB, LAN y Bluetooth.</span>
        </div>
        <div class="hw-item">
          <span class="card__step">PAGOS &amp; SUNAT</span>
          <strong>Culqi, Yape y SUNAT</strong>
          <span>Boletas y facturas en segundos.</span>
        </div>
        <div class="hw-item">
          <span class="card__step">GARANTÍA</span>
          <strong>Sin contrato forzoso</strong>
          <span>Respaldo diario y soporte en español.</span>
        </div>
      </div>
    </div>
  </section>

  <!-- SECCIÓN 5: ARRANQUE EN 24H + CONTACTO DIRECTO (SIN FORMULARIOS NI TARIFAS) -->
  <section class="sec sec--canvas" id="contacto" aria-labelledby="contacto-h">
    <div class="wrap" style="display:grid;gap:28px;">
      <div class="sec__head" style="margin-bottom:0;">
        <span class="sec__kicker">Implementación guiada</span>
        <h2 id="contacto-h">En marcha en tu restaurante en 24 horas</h2>
        <p>Nos encargamos de configurar tu carta, recetas, ticketeras y SUNAT sin detener tus ventas.</p>
      </div>

      <div class="timeline-visual">
        <div class="tl-step"><span class="tl-step__tag">01 · HOY</span><strong>Demo en vivo (25 min)</strong><span>Recorremos POS, KDS, Delivery y tienda web con ejemplos de tu rubro.</span></div>
        <div class="tl-step"><span class="tl-step__tag">02 · 24 HORAS</span><strong>Carta y SUNAT listos</strong><span>Cargamos tus productos, combos, precios por sede y comprobantes.</span></div>
        <div class="tl-step"><span class="tl-step__tag">03 · DÍA 2</span><strong>Primer turno acompañado</strong><span>Soporte directo por WhatsApp con tu equipo durante el arranque.</span></div>
      </div>

      <div class="card" style="display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:18px;">
        <div style="display:grid;gap:4px;">
          <strong style="font-size:18px;letter-spacing:-0.02em;">¿Quieres verlo funcionando con tu propia carta?</strong>
          <span style="font-size:14px;color:var(--muted);">Escríbenos directo y coordinamos una demostración personalizada de 25 minutos.</span>
        </div>
        <div style="display:flex;gap:10px;flex-wrap:wrap;">
          <a class="btn btn--primary btn--lg" href="<?= quipuEsc($waHref) ?>"<?= strlen($waClean) >= 8 ? ' target="_blank" rel="noopener"' : '' ?>>
            <img src="assets/icons/whatsapp.svg" alt="" width="18" height="18" style="filter:brightness(0) invert(1);">
            Hablar por WhatsApp
          </a>
          <?php if ($emailClean !== ''): ?>
          <a class="btn btn--secondary btn--lg" href="mailto:<?= quipuEsc($emailClean) ?>">Escribir por correo</a>
          <?php endif; ?>
          <button class="btn btn--secondary btn--lg" type="button" id="share-site-btn">Compartir</button>
        </div>
      </div>
    </div>
  </section>
</main>

<!-- FOOTER -->
<footer class="footer">
  <div class="wrap">
    <div class="footer__top">
      <div>
        <h2><?= quipuEsc($tx['footerTitle']) ?></h2>
        <p><?= quipuEsc($tx['footerSubtitle']) ?></p>
      </div>
      <div style="display:flex;align-items:center;gap:12px;flex-wrap:wrap;">
        <span class="uptime-pill"><i></i>99.9% uptime · Nube activa</span>
        <a class="btn btn--primary btn--lg" href="<?= quipuEsc($waHref) ?>"<?= strlen($waClean) >= 8 ? ' target="_blank" rel="noopener"' : '' ?>>Agendar demo</a>
      </div>
    </div>
    <div class="footer__bottom">
      <span>&copy; 2026 <?= quipuEsc($og['siteName']) ?>. Todos los derechos reservados.</span>
      <div class="footer__links">
        <a href="pizzerias">Pizzerías</a>
        <a href="pollerias">Pollerías</a>
        <a href="restobares">Restobares</a>
        <a href="privacidad.html">Privacidad</a>
        <a href="terminos.html">Términos</a>
        <a href="admin/">Admin</a>
      </div>
    </div>
  </div>
</footer>

<!-- NATIVE MOBILE BOTTOM TAB BAR (< 768px) -->
<nav class="mobile-tabbar" aria-label="Navegación móvil">
  <a class="tab-item is-active" href="#inicio" data-tab="inicio">
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m3 10.5 9-7.5 9 7.5"/><path d="M5 9.5V20h14V9.5"/></svg>
    <span>Inicio</span>
  </a>
  <a class="tab-item" href="#modulos" data-tab="modulos">
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/><rect x="14" y="14" width="7" height="7" rx="1.5"/></svg>
    <span>Flujo</span>
  </a>
  <a class="tab-item" href="#ahorro" data-tab="ahorro">
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 17l6-6 4 4 8-8"/><path d="M17 7h4v4"/></svg>
    <span>Ahorro</span>
  </a>
  <a class="tab-item" href="#beneficios" data-tab="beneficios">
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m12 3 2.8 5.7 6.2.9-4.5 4.4 1.1 6.2L12 17.3 6.4 20.2l1.1-6.2L3 9.6l6.2-.9Z"/></svg>
    <span>Beneficios</span>
  </a>
  <a class="tab-item" href="#contacto" data-tab="contacto">
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/></svg>
    <span>Demo</span>
  </a>
</nav>

<script type="module" src="quipu.js?v=<?= @filemtime(__DIR__ . '/quipu.js') ?: 6 ?>"></script>
</body>
</html>
