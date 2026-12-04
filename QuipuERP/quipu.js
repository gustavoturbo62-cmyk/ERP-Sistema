/**
 * QuipuERP Interactive Engine — Hero Demos (POS, KDS, Delivery, Bot),
 * Savings Calculator, Theme ViewTransition, Mobile Tab Sync, Web Share & PWA
 */

let branchMultiplier = 1;

const haptic = (ms = 10) => {
  try { if (navigator.vibrate) navigator.vibrate(ms); } catch {}
};

const fmtPen = (amount) =>
  `S/ ${new Intl.NumberFormat('es-PE', { maximumFractionDigits: 0 }).format(Math.round(amount))}`;

function initTheme() {
  const btn = document.getElementById('theme-toggle');
  if (!btn) return;
  const apply = (dark) => {
    if (dark) {
      document.documentElement.setAttribute('data-theme', 'dark');
      try { localStorage.setItem('quipuerp_theme', 'dark'); } catch {}
    } else {
      document.documentElement.removeAttribute('data-theme');
      try { localStorage.setItem('quipuerp_theme', 'light'); } catch {}
    }
    btn.setAttribute('aria-pressed', String(dark));
    btn.setAttribute('aria-label', dark ? 'Cambiar a modo claro' : 'Cambiar a modo oscuro');
  };
  btn.addEventListener('click', () => {
    haptic(8);
    const nextDark = document.documentElement.getAttribute('data-theme') !== 'dark';
    if (document.startViewTransition && !window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      document.startViewTransition(() => apply(nextDark));
    } else {
      apply(nextDark);
    }
  });
  btn.setAttribute('aria-pressed', String(document.documentElement.getAttribute('data-theme') === 'dark'));
}

function initHeroDemos() {
  const tabs = [...document.querySelectorAll('.ws-tab')];
  const panes = [...document.querySelectorAll('.ws-pane')];
  for (const tab of tabs) {
    tab.addEventListener('click', () => {
      haptic(8);
      const targetId = tab.getAttribute('aria-controls');
      tabs.forEach((t) => t.setAttribute('aria-selected', String(t === tab)));
      panes.forEach((p) => { p.hidden = p.id !== targetId; });
    });
  }

  // 1 sede vs 3 sedes switch
  const branchBtns = [...document.querySelectorAll('[data-branch-sim]')];
  const branchLbl = document.getElementById('sim-branch-label');
  const weekSalesEl = document.getElementById('sim-week-sales');
  const avgTicketEl = document.getElementById('sim-avg-ticket');
  const bars = [...document.querySelectorAll('#week-chart .chart-bar')];

  const renderChart = () => {
    if (branchLbl) branchLbl.textContent = branchMultiplier === 1 ? '1 sede' : '3 sedes';
    if (weekSalesEl) weekSalesEl.textContent = fmtPen(11420 * branchMultiplier);
    if (avgTicketEl) avgTicketEl.textContent = fmtPen(branchMultiplier === 1 ? 54 : 62);
    for (const bar of bars) {
      const pen = Number(bar.dataset.pen || 0) * branchMultiplier;
      const tip = bar.querySelector('.chart-tip');
      if (tip) tip.textContent = fmtPen(pen);
    }
  };

  for (const b of branchBtns) {
    b.addEventListener('click', () => {
      haptic(8);
      branchMultiplier = Number(b.dataset.branchSim || 1);
      branchBtns.forEach((x) => x.classList.toggle('is-on', x === b));
      renderChart();
    });
  }

  for (const bar of bars) {
    bar.addEventListener('click', () => {
      bars.forEach((x) => x.classList.toggle('is-active', x === bar));
    });
  }

  // Interactive POS Simulator
  let posCart = [{ name: 'Pizza Margarita', pen: 36 }];
  const posItemsEl = document.getElementById('pos-ticket-items');
  const posTotalEl = document.getElementById('pos-ticket-total');
  const posBadgeEl = document.getElementById('pos-sunat-badge');
  let boletaNum = 4813;

  const renderPos = () => {
    const total = posCart.reduce((acc, i) => acc + i.pen, 0);
    if (posItemsEl) {
      posItemsEl.textContent = posCart.length
        ? `${posCart.length} ítem${posCart.length > 1 ? 's' : ''}: ${posCart[posCart.length - 1].name}`
        : 'Toca un producto para agregar';
    }
    if (posTotalEl) posTotalEl.textContent = fmtPen(total);
  };

  document.querySelectorAll('[data-pos-add]').forEach((btn) => {
    btn.addEventListener('click', () => {
      haptic(8);
      posCart.push({ name: btn.dataset.posAdd, pen: Number(btn.dataset.posPen || 0) });
      if (posBadgeEl) {
        posBadgeEl.className = 'badge badge--brand';
        posBadgeEl.textContent = '0% comisión';
      }
      renderPos();
    });
  });

  document.getElementById('pos-reset-btn')?.addEventListener('click', () => {
    posCart = [];
    renderPos();
  });

  document.getElementById('pos-emit-btn')?.addEventListener('click', () => {
    if (!posCart.length) return;
    haptic(14);
    if (posBadgeEl) {
      posBadgeEl.className = 'badge badge--ok';
      posBadgeEl.textContent = `B001-0${boletaNum++} · SUNAT OK`;
    }
  });

  // Interactive KDS "Marcar listo"
  document.querySelectorAll('[data-kds-toggle]').forEach((btn) => {
    btn.addEventListener('click', () => {
      haptic(12);
      const card = btn.closest('[data-kds-card]');
      const badge = card?.querySelector('[data-kds-badge]');
      const bar = card?.querySelector('[data-kds-bar]');
      const isDone = badge?.textContent === 'Listo';
      if (isDone) {
        badge.textContent = '04:12';
        badge.className = 'badge badge--brand mono';
        if (bar) bar.style.width = '50%';
        btn.textContent = 'Marcar listo';
      } else {
        badge.textContent = 'Listo';
        badge.className = 'badge badge--ok mono';
        if (bar) bar.style.width = '100%';
        btn.textContent = 'Reabrir';
      }
    });
  });

  // Delivery Rider Pause/Resume
  const riderDot = document.getElementById('rider-dot');
  const riderBtn = document.getElementById('rider-pause-btn');
  riderBtn?.addEventListener('click', () => {
    const paused = riderDot?.classList.toggle('is-paused');
    riderBtn.textContent = paused ? 'Reanudar ruta' : 'Pausar ruta';
  });

  // Interactive WhatsApp Bot
  const waChat = document.getElementById('wa-sim-chat');
  document.querySelectorAll('[data-bot-action]').forEach((btn) => {
    btn.addEventListener('click', () => {
      haptic(8);
      if (!waChat) return;
      const action = btn.dataset.botAction;
      const q = document.createElement('div');
      q.className = 'chat-bubble chat-bubble--in';
      q.textContent = action === 'pizza' ? 'Quiero 1 Pizza Margarita grande' : 'Muéstrame la carta digital';
      const a = document.createElement('div');
      a.className = 'chat-bubble chat-bubble--out';
      a.textContent = action === 'pizza'
        ? `Pedido #Q-426 (${fmtPen(36)}) registrado. Link de pago Yape/Culqi listo y enviado a cocina KDS.`
        : 'Aquí tienes nuestra carta web 0% comisión con combos, pizzas y bebidas al instante.';
      waChat.appendChild(q);
      waChat.appendChild(a);
      while (waChat.children.length > 4) waChat.removeChild(waChat.firstChild);
    });
  });

  renderChart();
  renderPos();
}

function initSavingsCalculator() {
  const ordersSlider = document.getElementById('calc-orders');
  const ticketSlider = document.getElementById('calc-ticket');
  const ordersVal = document.getElementById('calc-orders-val');
  const ticketVal = document.getElementById('calc-ticket-val');
  const monthlyEl = document.getElementById('calc-monthly');
  const appsLossEl = document.getElementById('calc-apps-loss');
  const yearlyEl = document.getElementById('calc-yearly');
  const orderPresets = [...document.querySelectorAll('[data-preset-orders]')];
  const ticketPresets = [...document.querySelectorAll('[data-preset-ticket]')];
  if (!ordersSlider || !ticketSlider) return;

  const setTrackFill = (slider) => {
    const min = Number(slider.min || 0);
    const max = Number(slider.max || 100);
    const val = Number(slider.value || min);
    const pct = ((val - min) / Math.max(1, max - min)) * 100;
    slider.style.setProperty('--pct', `${pct.toFixed(1)}%`);
  };

  const render = (tick = false) => {
    setTrackFill(ordersSlider);
    setTrackFill(ticketSlider);
    const orders = Number(ordersSlider.value || 400);
    const ticketPen = Number(ticketSlider.value || 55);
    const monthlySavings = Math.round(orders * ticketPen * 0.28);

    if (ordersVal) ordersVal.textContent = `${orders.toLocaleString('es-PE')} pedidos`;
    if (ticketVal) ticketVal.textContent = fmtPen(ticketPen);
    if (monthlyEl) {
      monthlyEl.textContent = fmtPen(monthlySavings);
      if (tick) {
        monthlyEl.classList.remove('is-tick');
        void monthlyEl.offsetWidth;
        monthlyEl.classList.add('is-tick');
      }
    }
    if (appsLossEl) appsLossEl.textContent = `- ${fmtPen(monthlySavings)}`;
    if (yearlyEl) yearlyEl.textContent = fmtPen(monthlySavings * 12);

    orderPresets.forEach((b) => b.classList.toggle('is-on', Number(b.dataset.presetOrders) === orders));
    ticketPresets.forEach((b) => b.classList.toggle('is-on', Number(b.dataset.presetTicket) === ticketPen));
  };

  ordersSlider.addEventListener('input', () => render(false));
  ticketSlider.addEventListener('input', () => render(false));

  for (const b of orderPresets) {
    b.addEventListener('click', () => {
      haptic(8);
      ordersSlider.value = b.dataset.presetOrders;
      render(true);
    });
  }
  for (const b of ticketPresets) {
    b.addEventListener('click', () => {
      haptic(8);
      ticketSlider.value = b.dataset.presetTicket;
      render(true);
    });
  }

  render(false);
}

function initNavigation() {
  const sectionIds = ['inicio', 'modulos', 'ahorro', 'beneficios', 'contacto'];
  const sections = sectionIds.map((id) => document.getElementById(id)).filter(Boolean);
  const topLinks = [...document.querySelectorAll('.topbar__link')];
  const tabItems = [...document.querySelectorAll('.mobile-tabbar .tab-item')];
  if (!sections.length) return;

  let raf = 0;
  const update = () => {
    raf = 0;
    const pivot = window.innerHeight * 0.35;
    let activeId = sections[0].id;
    for (const sec of sections) {
      if (sec.getBoundingClientRect().top <= pivot) activeId = sec.id;
    }
    for (const link of topLinks) {
      const on = link.getAttribute('href') === `#${activeId}`;
      link.classList.toggle('is-active', on);
      if (on) link.setAttribute('aria-current', 'location');
      else link.removeAttribute('aria-current');
    }
    for (const item of tabItems) {
      const on = item.dataset.tab === activeId;
      item.classList.toggle('is-active', on);
      if (on) item.setAttribute('aria-current', 'location');
      else item.removeAttribute('aria-current');
    }
  };

  for (const item of tabItems) {
    item.addEventListener('click', () => haptic(8));
  }
  window.addEventListener('scroll', () => {
    if (!raf) raf = requestAnimationFrame(update);
  }, { passive: true });
  update();
}

function initShare() {
  const btn = document.getElementById('share-site-btn');
  if (!btn) return;
  btn.addEventListener('click', async () => {
    haptic(10);
    const url = window.location.origin + window.location.pathname;
    if (navigator.share) {
      try {
        await navigator.share({
          title: document.title,
          text: 'Mira QuipuERP: POS, cocina KDS, SUNAT y tienda online 0% comisión para restaurantes.',
          url,
        });
        return;
      } catch {}
    }
    try {
      await navigator.clipboard.writeText(url);
      btn.textContent = 'Enlace copiado';
      setTimeout(() => { btn.textContent = 'Compartir'; }, 2200);
    } catch {}
  });
}

function registerPwa() {
  if ('serviceWorker' in navigator && location.protocol === 'https:') {
    navigator.serviceWorker.register('/sw.js').catch(() => {});
  }
}

function boot() {
  initTheme();
  initHeroDemos();
  initSavingsCalculator();
  initNavigation();
  initShare();
  registerPwa();
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', boot, { once: true });
} else {
  boot();
}
