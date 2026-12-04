<?php
declare(strict_types=1);

require_once __DIR__ . '/api/bootstrap.php';

$cfg = quipuLoadConfig();
$og = $cfg['og'];
$tx = $cfg['texts'];
$plans = $cfg['plans'];
$erpPlans = $plans['erp'];
$mktPlans = $plans['marketing'];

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

$publicClientConfig = [
    'whatsappNumber' => $tx['whatsappNumber'] ?? '',
    'contactEmail' => $tx['contactEmail'] ?? '',
    'plans' => $plans,
];
$fmtPen = static fn(int $n): string => 'S/ ' . number_format($n, 0, '.', ',');
?><!doctype html>
<html lang="es">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover, interactive-widget=resizes-content">
<title><?= quipuEsc($og['pageTitle']) ?></title>
<meta name="description" content="<?= quipuEsc($og['description']) ?>">
<meta name="color-scheme" content="light dark">
<meta name="theme-color" media="(prefers-color-scheme: light)" content="#ffffff">
<meta name="theme-color" media="(prefers-color-scheme: dark)" content="#111114">
<meta name="apple-mobile-web-app-capable" content="yes">
<meta name="apple-mobile-web-app-status-bar-style" content="default">
<link rel="canonical" href="<?= quipuEsc($canonicalUrl) ?>">
<meta property="og:type" content="website">
<meta property="og:site_name" content="<?= quipuEsc($og['siteName']) ?>">
<meta property="og:url" content="<?= quipuEsc($canonicalUrl) ?>">
<meta property="og:title" content="<?= quipuEsc($og['ogTitle']) ?>">
<meta property="og:description" content="<?= quipuEsc($og['ogDescription']) ?>">
<meta property="og:image" content="<?= quipuEsc($ogImageAbs) ?>">
<meta name="twitter:card" content="<?= quipuEsc($og['twitterCard']) ?>">
<meta name="twitter:title" content="<?= quipuEsc($og['ogTitle']) ?>">
<meta name="twitter:description" content="<?= quipuEsc($og['ogDescription']) ?>">
<meta name="twitter:image" content="<?= quipuEsc($ogImageAbs) ?>">
<link rel="icon" href="favicon.svg" type="image/svg+xml">
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="https://fonts.googleapis.com/css2?family=Geist+Mono:wght@400;500;600;700&family=Inter:wght@400;500;600;700&display=swap" rel="stylesheet">
<script>
  window.__QUIPU_CONFIG__ = <?= json_encode($publicClientConfig, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES) ?>;
  try {
    const saved = localStorage.getItem('quipuerp_theme');
    if (saved === 'dark') document.documentElement.setAttribute('data-theme', 'dark');
  } catch {}
</script>
<link rel="stylesheet" href="quipu.css?v=<?= @filemtime(__DIR__ . '/quipu.css') ?: 3 ?>">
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
      <a class="topbar__link" href="#marketing">Redes</a>
      <a class="topbar__link" href="#planes">Planes</a>
      <a class="topbar__link" href="#cotizar">Cotizar</a>
    </nav>

    <div class="topbar__actions">
      <button class="btn btn--secondary btn--icon theme-btn" type="button" id="theme-toggle" aria-label="Cambiar modo claro u oscuro" aria-pressed="false">
        <svg class="ico-moon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8Z"/></svg>
        <svg class="ico-sun" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/></svg>
      </button>
      <a class="btn btn--primary" href="#cotizar">Solicitar demo</a>
    </div>
  </div>
</header>

<main>
  <!-- SECCIÓN 1: HERO VISUAL INTERACTIVO -->
  <section class="hero" id="inicio" aria-labelledby="hero-title">
    <div class="wrap hero__stack">
      <div class="hero__intro">
        <span class="eyebrow"><i></i><?= quipuEsc($tx['heroEyebrow']) ?></span>
        <h1 id="hero-title"><?= quipuEsc($tx['heroTitle']) ?> <span class="accent"><?= quipuEsc($tx['heroAccent']) ?></span></h1>
        <p class="hero__lead"><?= quipuEsc($tx['heroLead']) ?></p>
        <div class="hero__cta">
          <a class="btn btn--primary btn--lg" href="#cotizar">
            <?= quipuEsc($tx['ctaPrimary']) ?>
            <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3.5 8h9M8.5 3.5 13 8l-4.5 4.5"/></svg>
          </a>
          <a class="btn btn--secondary btn--lg" href="#planes"><?= quipuEsc($tx['ctaSecondary']) ?></a>
        </div>
      </div>

      <!-- INTERACTIVE GRAPHIC COMMAND CENTER -->
      <div class="workspace" aria-label="Vista visual interactiva de QuipuERP">
        <div class="workspace__chrome">
          <div style="display:flex;align-items:center;gap:12px;">
            <span class="chrome-dots" aria-hidden="true"><i></i><i></i><i></i></span>
            <span class="chrome-crumb"><?= quipuEsc($og['siteName']) ?> / <b>En vivo</b></span>
          </div>
          <div class="ws-tabs" role="tablist" aria-label="Vistas del sistema">
            <button class="ws-tab" type="button" role="tab" aria-selected="true" aria-controls="pane-pedidos" id="tab-pedidos"><span class="dot" aria-hidden="true"></span>Ventas &amp; POS</button>
            <button class="ws-tab" type="button" role="tab" aria-selected="false" aria-controls="pane-kds" id="tab-kds">Cocina KDS</button>
            <button class="ws-tab" type="button" role="tab" aria-selected="false" aria-controls="pane-delivery" id="tab-delivery">Delivery Mapa</button>
            <button class="ws-tab" type="button" role="tab" aria-selected="false" aria-controls="pane-pos" id="tab-pos">WhatsApp Bot</button>
          </div>
        </div>

        <div class="workspace__body">
          <!-- TAB 1: VENTAS VISUAL (GRÁFICA DE BARRAS + KPIs) -->
          <div class="ws-pane" id="pane-pedidos" role="tabpanel" aria-labelledby="tab-pedidos">
            <div class="hero-visual-grid">
              <div class="chart-card">
                <div class="chart-head">
                  <div>
                    <span class="kpi-box__lbl">Ventas de la semana</span>
                    <div class="kpi-box__val" style="margin-top:4px;">S/ 28,450</div>
                  </div>
                  <span class="badge badge--ok"><i></i>+18.4%</span>
                </div>
                <div class="chart-bars" aria-hidden="true">
                  <div class="chart-bar"><i style="--h:46%"></i><span>Lun</span></div>
                  <div class="chart-bar"><i style="--h:58%"></i><span>Mar</span></div>
                  <div class="chart-bar"><i style="--h:52%"></i><span>Mié</span></div>
                  <div class="chart-bar"><i style="--h:70%"></i><span>Jue</span></div>
                  <div class="chart-bar is-peak"><i style="--h:92%"></i><span>Vie</span></div>
                  <div class="chart-bar is-peak"><i style="--h:100%"></i><span>Sáb</span></div>
                  <div class="chart-bar"><i style="--h:80%"></i><span>Dom</span></div>
                </div>
              </div>

              <div style="display:grid;gap:10px;">
                <div class="kpi-box" style="display:flex;align-items:center;justify-content:space-between;">
                  <div>
                    <span class="kpi-box__lbl">Tienda Online</span>
                    <div class="kpi-box__val">0%</div>
                  </div>
                  <span class="badge badge--brand">Sin comisiones</span>
                </div>
                <div class="kpi-box" style="display:flex;align-items:center;justify-content:space-between;">
                  <div>
                    <span class="kpi-box__lbl">Boletas SUNAT hoy</span>
                    <div class="kpi-box__val">82</div>
                  </div>
                  <span class="badge badge--ok"><i></i>100% OK</span>
                </div>
                <div class="kpi-box" style="display:flex;align-items:center;justify-content:space-between;">
                  <div>
                    <span class="kpi-box__lbl">Tiempo cocina KDS</span>
                    <div class="kpi-box__val">09:40</div>
                  </div>
                  <span class="badge badge--info">En meta</span>
                </div>
              </div>
            </div>
          </div>

          <!-- TAB 2: COCINA KDS VISUAL -->
          <div class="ws-pane" id="pane-kds" role="tabpanel" aria-labelledby="tab-kds" hidden>
            <div class="kds-grid">
              <div class="kds-card">
                <div class="kds-card__head"><span>Mesa 6</span><span class="badge badge--brand mono">04:12</span></div>
                <div class="gfx-progress"><i style="width:45%"></i></div>
                <ul class="kds-card__items">
                  <li><b>1× Pizza Margarita</b></li>
                  <li><b>1× Pepperoni al horno</b></li>
                </ul>
              </div>
              <div class="kds-card">
                <div class="kds-card__head"><span>Delivery #421</span><span class="badge badge--warn mono">07:45</span></div>
                <div class="gfx-progress gfx-progress--warn"><i style="width:78%"></i></div>
                <ul class="kds-card__items">
                  <li><b>2× Cuatro Quesos</b></li>
                  <li><b>1× Pan al ajo</b></li>
                </ul>
              </div>
              <div class="kds-card">
                <div class="kds-card__head"><span>Kiosco 2</span><span class="badge badge--ok mono">Listo</span></div>
                <div class="gfx-progress"><i style="width:100%"></i></div>
                <ul class="kds-card__items">
                  <li><b>1× Combo Almuerzo</b></li>
                  <li><b>1× Chicha 500 ml</b></li>
                </ul>
              </div>
            </div>
          </div>

          <!-- TAB 3: DELIVERY MAPA VISUAL -->
          <div class="ws-pane" id="pane-delivery" role="tabpanel" aria-labelledby="tab-delivery" hidden>
            <div class="hero-visual-grid">
              <svg class="gfx-map" style="height:164px;" viewBox="0 0 360 150" fill="none" aria-label="Mapa de ruta delivery">
                <path d="M0 40H360M0 95H360M90 0V150M220 0V150" stroke="currentColor" stroke-opacity="0.08" stroke-width="1"/>
                <path d="M58 112 C 125 112, 130 46, 200 46 S 265 84, 304 52" stroke="#c2410c" stroke-width="3" stroke-dasharray="6 5" stroke-linecap="round"/>
                <circle cx="58" cy="112" r="9" fill="#09090b"/>
                <circle cx="58" cy="112" r="4" fill="#f97316"/>
                <circle cx="304" cy="52" r="9" fill="#0284c7"/>
                <circle cx="304" cy="52" r="4" fill="#ffffff"/>
              </svg>
              <div style="display:grid;gap:10px;align-content:center;">
                <div class="mini-row"><b>Motorizado</b><span class="badge badge--info"><i></i>11 min ETA</span></div>
                <div class="mini-row"><b>Geocerca</b><span class="mono">2.4 km · S/ 6</span></div>
                <div class="mini-row"><b>Respaldo</b><span class="badge badge--ok">Foto + GPS</span></div>
              </div>
            </div>
          </div>

          <!-- TAB 4: WHATSAPP BOT VISUAL -->
          <div class="ws-pane" id="pane-pos" role="tabpanel" aria-labelledby="tab-pos" hidden>
            <div class="chat-visual">
              <div class="chat-bubble chat-bubble--in">Hola, quiero 1 Pizza Margarita grande para San Borja</div>
              <div class="chat-bubble chat-bubble--out">Pedido #425 (S/ 44) registrado. Paga con Yape o tarjeta aquí y entra directo a cocina.</div>
              <div class="gfx-pills">
                <span class="gfx-pill"><img src="assets/icons/whatsapp.svg" alt="">Respuesta en 8 seg</span>
                <span class="gfx-pill">Directo a KDS</span>
                <span class="gfx-pill">0% comisión</span>
              </div>
            </div>
          </div>
        </div>

        <div class="workspace__status" aria-hidden="true">
          <span><i></i>Sincronizado en tiempo real</span>
          <span>POS · KDS · SUNAT · Delivery</span>
        </div>
      </div>
    </div>
  </section>

  <!-- SECCIÓN 2: FLUJO VISUAL EN 4 PASOS -->
  <section class="sec" id="modulos" aria-labelledby="modulos-h">
    <div class="wrap">
      <div class="sec__head">
        <span class="sec__kicker"><?= quipuEsc($tx['modulesKicker']) ?></span>
        <h2 id="modulos-h"><?= quipuEsc($tx['modulesTitle']) ?></h2>
        <p><?= quipuEsc($tx['modulesSubtitle']) ?></p>
      </div>

      <div class="flow-grid">
        <article class="flow-card">
          <div class="card__top">
            <span class="card__step">01 · PEDIDO</span>
            <span class="badge badge--brand">0% com.</span>
          </div>
          <div class="gfx-box">
            <div class="gfx-pills">
              <span class="gfx-pill">Salón POS</span>
              <span class="gfx-pill">Web propia</span>
              <span class="gfx-pill"><img src="assets/icons/whatsapp.svg" alt="">WhatsApp</span>
              <span class="gfx-pill">Kiosco QR</span>
            </div>
          </div>
          <h3>Todos tus canales juntos</h3>
          <p>Cada pedido entra sin digitar dos veces.</p>
        </article>

        <article class="flow-card">
          <div class="card__top">
            <span class="card__step">02 · COCINA</span>
            <span class="badge badge--warn">KDS</span>
          </div>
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
          <div class="card__top">
            <span class="card__step">03 · COBRO</span>
            <span class="badge badge--ok">SUNAT</span>
          </div>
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
          <div class="card__top">
            <span class="card__step">04 · ENTREGA</span>
            <span class="badge badge--info">GPS</span>
          </div>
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

  <!-- SECCIÓN 3: EMBUDO VISUAL DE MARKETING Y REDES -->
  <section class="sec sec--canvas" id="marketing" aria-labelledby="marketing-h">
    <div class="wrap">
      <div class="sec__head">
        <span class="sec__kicker"><?= quipuEsc($tx['marketingKicker']) ?></span>
        <h2 id="marketing-h"><?= quipuEsc($tx['marketingTitle']) ?></h2>
        <p><?= quipuEsc($tx['marketingSubtitle']) ?></p>
      </div>

      <div class="funnel-grid">
        <article class="funnel-stage">
          <span class="card__step">PASO 1 · ATRACCIÓN</span>
          <div class="funnel-stage__num">12–16 <span style="font-size:14px;color:var(--muted);font-weight:500;">piezas / mes</span></div>
          <div class="gfx-pills">
            <span class="gfx-pill"><img src="assets/icons/instagram.svg" alt="">Instagram</span>
            <span class="gfx-pill"><img src="assets/icons/tiktok.svg" alt="">TikTok</span>
            <span class="gfx-pill"><img src="assets/icons/meta.svg" alt="">Meta Ads</span>
            <span class="gfx-pill"><img src="assets/icons/google.svg" alt="">Google</span>
          </div>
          <p style="margin:0;font-size:13px;color:var(--muted);">Reels, fotos y anuncios en radio de 3 km por sede.</p>
        </article>

        <article class="funnel-stage">
          <span class="card__step">PASO 2 · CONVERSIÓN</span>
          <div class="coupon-ticket">
            <span>CUPÓN REDES15</span>
            <span>-15% WEB</span>
          </div>
          <div class="gfx-pills">
            <span class="gfx-pill"><img src="assets/icons/whatsapp.svg" alt="">WhatsApp Bot</span>
            <span class="gfx-pill">Tienda 0%</span>
          </div>
          <p style="margin:0;font-size:13px;color:var(--muted);">El cliente pide directo sin pagar apps de terceros.</p>
        </article>

        <article class="funnel-stage">
          <span class="card__step">PASO 3 · VENTAS EN ERP</span>
          <div style="display:flex;align-items:baseline;justify-content:space-between;">
            <span class="funnel-stage__num">+38%</span>
            <span class="badge badge--ok"><i></i>Medido en caja</span>
          </div>
          <svg viewBox="0 0 240 52" fill="none" style="width:100%;height:52px;" aria-hidden="true">
            <path d="M4 44 L52 38 L96 40 L144 24 L190 18 L236 6" stroke="#c2410c" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"/>
            <circle cx="236" cy="6" r="4" fill="#c2410c"/>
          </svg>
          <p style="margin:0;font-size:13px;color:var(--muted);">Reporte mensual ligado a pedidos reales.</p>
        </article>
      </div>
    </div>
  </section>

  <!-- SECCIÓN 4: CONFIGURADOR INTERACTIVO DE PLANES (100% EDITABLE DESDE /ADMIN) -->
  <section class="sec" id="planes" aria-labelledby="planes-h">
    <div class="wrap">
      <div class="sec__head">
        <span class="sec__kicker"><?= quipuEsc($tx['plansKicker']) ?></span>
        <h2 id="planes-h"><?= quipuEsc($tx['plansTitle']) ?></h2>
        <p><?= quipuEsc($tx['plansSubtitle']) ?></p>
      </div>

      <div class="cfg-grid">
        <div style="display:grid;gap:22px;">
          <fieldset class="cfg-group">
            <legend>1. Escala del sistema <?= quipuEsc($og['siteName']) ?></legend>
            <div class="plan-grid">
              <?php foreach (['local', 'crecimiento', 'cadena'] as $tierKey): $tp = $erpPlans[$tierKey]; ?>
              <label class="plan-opt">
                <input type="radio" name="erp-tier" value="<?= quipuEsc($tierKey) ?>"<?= $tierKey === 'crecimiento' ? ' checked' : '' ?>>
                <span class="plan-opt__top">
                  <span class="plan-opt__name"><?= quipuEsc($tp['name']) ?></span>
                  <span class="plan-opt__check" aria-hidden="true"><svg viewBox="0 0 12 12" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m2.5 6.2 2.3 2.3 4.7-5"/></svg></span>
                </span>
                <span class="plan-opt__sub"><?= quipuEsc($tp['sub']) ?></span>
                <span class="plan-opt__price"><?= quipuEsc($fmtPen((int)$tp['price'])) ?> / mes</span>
              </label>
              <?php endforeach; ?>
            </div>
          </fieldset>

          <fieldset class="cfg-group">
            <legend>2. Gestión de redes y marketing (opcional)</legend>
            <div class="plan-grid">
              <?php foreach (['solo_erp', 'redes', 'marketing_total'] as $mktKey): $mp = $mktPlans[$mktKey]; $pVal = (int)$mp['price']; ?>
              <label class="plan-opt">
                <input type="radio" name="mkt-mode" value="<?= quipuEsc($mktKey) ?>"<?= $mktKey === 'redes' ? ' checked' : '' ?>>
                <span class="plan-opt__top">
                  <span class="plan-opt__name"><?= quipuEsc($mp['shortName']) ?></span>
                  <span class="plan-opt__check" aria-hidden="true"><svg viewBox="0 0 12 12" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m2.5 6.2 2.3 2.3 4.7-5"/></svg></span>
                </span>
                <span class="plan-opt__sub"><?= quipuEsc($mp['sub']) ?></span>
                <span class="plan-opt__price"><?= $pVal === 0 ? 'S/ 0 / mes' : ('+ ' . quipuEsc($fmtPen($pVal)) . ' / mes') ?></span>
              </label>
              <?php endforeach; ?>
            </div>
          </fieldset>
        </div>

        <aside class="summary-card" aria-live="polite">
          <div class="summary-total">
            <div>
              <span class="sec__kicker" style="display:block;margin-bottom:4px;">Inversión mensual</span>
              <span id="cfg-summary-note" style="font-size:13px;color:var(--muted);"></span>
            </div>
            <strong class="summary-total__num" id="cfg-total"><?= quipuEsc($fmtPen((int)$erpPlans['crecimiento']['price'] + (int)$mktPlans['redes']['price'])) ?></strong>
          </div>

          <div class="summary-lines">
            <div><span id="cfg-erp-name"></span><strong class="mono" id="cfg-erp-price"></strong></div>
            <div><span id="cfg-mkt-name"></span><strong class="mono" id="cfg-mkt-price"></strong></div>
          </div>

          <ul class="summary-list" id="cfg-deliverables"></ul>

          <div style="display:flex;gap:10px;flex-wrap:wrap;">
            <a class="btn btn--primary" href="#cotizar" style="flex:1;">Continuar con este plan</a>
            <button class="btn btn--secondary" type="button" id="open-quote-dialog">Ver resumen</button>
          </div>
        </aside>
      </div>
    </div>
  </section>

  <!-- SECCIÓN 5: FORMULARIO SIMPLE + LÍNEA DE TIEMPO VISUAL -->
  <section class="sec sec--canvas" id="cotizar" aria-labelledby="cotizar-h">
    <div class="wrap split">
      <div class="form-studio">
        <div>
          <span class="sec__kicker"><?= quipuEsc($tx['quoteKicker']) ?></span>
          <h2 id="cotizar-h" style="margin:6px 0 6px;font:700 clamp(22px,2.4vw,28px)/1.15 var(--font-sans);letter-spacing:-0.03em;"><?= quipuEsc($tx['quoteTitle']) ?></h2>
          <p style="margin:0;font-size:14px;color:var(--muted);"><?= quipuEsc($tx['quoteSubtitle']) ?></p>
        </div>

        <div class="form-banner">
          <span>Plan elegido</span>
          <strong id="quote-plan-banner"></strong>
        </div>

        <form class="q-form" id="quote-form" novalidate>
          <div class="q-row">
            <div class="q-field" id="field-name">
              <label class="q-label" for="f-name">Tu nombre</label>
              <div class="q-input-wrap">
                <svg class="q-input-ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="8" r="4"/><path d="M5 20a7 7 0 0 1 14 0"/></svg>
                <input class="q-input" id="f-name" name="nombre" type="text" autocomplete="name" enterkeyhint="next" placeholder="Camila Rojas" required>
              </div>
              <p class="q-err" id="f-name-err" hidden>Ingresa tu nombre.</p>
            </div>

            <div class="q-field" id="field-brand">
              <label class="q-label" for="f-brand">Restaurante</label>
              <div class="q-input-wrap">
                <svg class="q-input-ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 9 5 4h14l2 5M4 9v11h16V9M9 20v-6h6v6"/></svg>
                <input class="q-input" id="f-brand" name="restaurante" type="text" autocomplete="organization" enterkeyhint="next" placeholder="Pizzería La Brasa" required>
              </div>
              <p class="q-err" id="f-brand-err" hidden>Indica tu restaurante.</p>
            </div>
          </div>

          <div class="q-row">
            <div class="q-field" id="field-email">
              <label class="q-label" for="f-email">Correo</label>
              <div class="q-input-wrap">
                <svg class="q-input-ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="5" width="18" height="14" rx="2"/><path d="m3 7 9 6 9-6"/></svg>
                <input class="q-input" id="f-email" name="correo" type="email" inputmode="email" autocomplete="email" autocapitalize="none" autocorrect="off" spellcheck="false" enterkeyhint="next" placeholder="tu@restaurante.pe" required>
              </div>
              <p class="q-err" id="f-email-err" hidden>Escribe un correo válido.</p>
            </div>

            <div class="q-field" id="field-phone">
              <label class="q-label" for="f-phone">WhatsApp</label>
              <div class="q-input-wrap">
                <svg class="q-input-ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M22 16.9v3a2 2 0 0 1-2.2 2 19.8 19.8 0 0 1-8.6-3.1 19.5 19.5 0 0 1-6-6A19.8 19.8 0 0 1 2.1 4.2 2 2 0 0 1 4.1 2h3a2 2 0 0 1 2 1.7c.1 1 .4 1.9.7 2.8a2 2 0 0 1-.5 2.1L8 9.9a16 16 0 0 0 6.1 6.1l1.3-1.3a2 2 0 0 1 2.1-.5c.9.3 1.8.6 2.8.7a2 2 0 0 1 1.7 2Z"/></svg>
                <input class="q-input" id="f-phone" name="whatsapp" type="tel" inputmode="tel" autocomplete="tel" enterkeyhint="send" placeholder="999 000 000">
              </div>
            </div>
          </div>

          <div class="q-field">
            <span class="q-label">Sedes</span>
            <div class="seg-group" role="radiogroup" aria-label="Cantidad de sedes">
              <label class="seg-opt"><input type="radio" name="f-branches" value="1 sede" checked><span>1</span></label>
              <label class="seg-opt"><input type="radio" name="f-branches" value="2–3 sedes"><span>2–3</span></label>
              <label class="seg-opt"><input type="radio" name="f-branches" value="4–10 sedes"><span>4–10</span></label>
              <label class="seg-opt"><input type="radio" name="f-branches" value="10+ sedes"><span>10+</span></label>
            </div>
          </div>

          <div class="q-field">
            <span class="q-label">Modalidad</span>
            <div class="seg-group seg-group--3" role="radiogroup" aria-label="Modalidad de interés">
              <label class="seg-opt"><input type="radio" name="f-modalidad" value="solo_erp"><span>Solo ERP</span></label>
              <label class="seg-opt"><input type="radio" name="f-modalidad" value="redes" checked><span>ERP + Redes</span></label>
              <label class="seg-opt"><input type="radio" name="f-modalidad" value="marketing_total"><span>Marketing total</span></label>
            </div>
          </div>

          <button class="btn btn--primary btn--lg" type="submit" style="width:100%;">
            Solicitar cotización ahora
            <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3.5 8h9M8.5 3.5 13 8l-4.5 4.5"/></svg>
          </button>
          <p class="form-status" id="form-status" role="status"></p>
        </form>
      </div>

      <div style="display:grid;gap:18px;align-content:start;">
        <div class="timeline-visual">
          <div class="tl-step">
            <span class="tl-step__tag">HOY</span>
            <strong>Demo 25 min</strong>
            <span>Vemos tu operación en vivo.</span>
          </div>
          <div class="tl-step">
            <span class="tl-step__tag">24 HORAS</span>
            <strong>Carta + SUNAT</strong>
            <span>Cargamos tus platos y precios.</span>
          </div>
          <div class="tl-step">
            <span class="tl-step__tag">DÍA 2</span>
            <strong>Turno en vivo</strong>
            <span>Soporte directo en tu local.</span>
          </div>
        </div>

        <div class="faq-list">
          <details class="faq-item" open>
            <summary>
              ¿Puedo empezar solo con ERP y sumar redes después?
              <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m4 6 4 4 4-4"/></svg>
            </summary>
            <p>Sí. Activas o pausas redes y campañas el mes que necesites.</p>
          </details>
          <details class="faq-item">
            <summary>
              ¿Cobran comisión por pedidos web o WhatsApp?
              <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m4 6 4 4 4-4"/></svg>
            </summary>
            <p>0% de comisión. Todo lo que vendes es 100% tuyo.</p>
          </details>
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
      <a class="btn btn--primary btn--lg" href="#cotizar">Solicitar demo</a>
    </div>
    <div class="footer__bottom">
      <span>&copy; 2026 <?= quipuEsc($og['siteName']) ?>. Todos los derechos reservados.</span>
      <div class="footer__links">
        <a href="privacidad.html">Privacidad</a>
        <a href="terminos.html">Términos</a>
        <a href="propuesta-comercial.html">Propuesta comercial</a>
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
  <a class="tab-item" href="#marketing" data-tab="marketing">
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 11v2l11 4V7L3 11Z"/><path d="M14 9a3 3 0 0 1 0 6M7 14l1 5"/></svg>
    <span>Redes</span>
  </a>
  <a class="tab-item" href="#planes" data-tab="planes">
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="5" width="18" height="14" rx="2"/><path d="M3 10h18"/></svg>
    <span>Planes</span>
  </a>
  <a class="tab-item" href="#cotizar" data-tab="cotizar">
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/></svg>
    <span>Cotizar</span>
  </a>
</nav>

<!-- NATIVE ACCESSIBLE BOTTOM SHEET / MODAL DIALOG -->
<dialog id="quote-dialog" class="q-sheet" closedby="any" aria-labelledby="quote-dialog-title">
  <span class="sheet-handle" aria-hidden="true"></span>
  <h2 id="quote-dialog-title">Resumen de tu plan <?= quipuEsc($og['siteName']) ?></h2>
  <pre id="dialog-quote-text"></pre>
  <p id="copy-quote-status" role="status" style="margin:0;font-size:13px;color:var(--ok);min-height:18px;"></p>
  <form method="dialog" class="q-sheet__actions">
    <button class="btn btn--secondary" type="submit" value="close">Cerrar</button>
    <a class="btn btn--secondary" id="wa-quote-btn" href="#" target="_blank" rel="noopener" hidden>WhatsApp</a>
    <button class="btn btn--primary" type="button" id="copy-quote-btn">Copiar resumen</button>
  </form>
</dialog>

<script type="module" src="quipu.js?v=<?= @filemtime(__DIR__ . '/quipu.js') ?: 3 ?>"></script>
</body>
</html>
