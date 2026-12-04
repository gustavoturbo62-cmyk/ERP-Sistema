/**
 * QuipuERP Landing — Interactive Hero Workspace, Theme Toggle, Native Tab Sync & Modern Quote Studio
 */

const DEFAULT_ERP_TIERS = {
  local: {
    id: 'local',
    name: 'Local único',
    price: 290,
    branches: '1 sede',
    branchRadio: '1 sede',
    items: [
      'POS táctil, mesas, división de cuentas y ticketera 80 mm',
      'Cocina KDS con alertas SLA e inventario por receta',
      'Tienda online 0% comisión y facturación electrónica SUNAT',
    ],
  },
  crecimiento: {
    id: 'crecimiento',
    name: 'Crecimiento',
    price: 490,
    branches: 'Hasta 3 sedes',
    branchRadio: '2–3 sedes',
    items: [
      'Todo lo de Local único con catálogo y precios por sede',
      'WhatsApp Bot de pedidos y bandeja omnicanal',
      'Delivery con geocercas, app de motorizados y fidelización',
    ],
  },
  cadena: {
    id: 'cadena',
    name: 'Cadena',
    price: 890,
    branches: 'Sedes ilimitadas',
    branchRadio: '4–10 sedes',
    items: [
      'Todo lo de Crecimiento con consolidado financiero multisucursal',
      'Kiosco de autoservicio, reservas online y portal RRHH',
      'Permisos RBAC por rol y app operativa Android (APK)',
    ],
  },
};

const DEFAULT_MARKETING_MODES = {
  solo_erp: {
    id: 'solo_erp',
    name: 'Solo sistema QuipuERP',
    shortName: 'Solo ERP',
    price: 0,
    summary: 'Tu equipo opera QuipuERP y gestiona sus propias redes.',
    items: ['Capacitación inicial y carga completa de tu carta digital'],
  },
  redes: {
    id: 'redes',
    name: 'Con gestión de redes sociales',
    shortName: 'ERP + Redes',
    price: 650,
    summary: 'ERP + contenido mensual para Instagram, TikTok y Facebook.',
    items: [
      '12 piezas mensuales (Reels, fotos y calendario editorial)',
      'Derivación directa de mensajes a tu tienda web o WhatsApp Bot',
    ],
  },
  marketing_total: {
    id: 'marketing_total',
    name: 'Con marketing y redes completo',
    shortName: 'Marketing total',
    price: 1150,
    summary: 'Contenido mensual más pauta geolocalizada enfocada en pedidos.',
    items: [
      '16 piezas mensuales + campañas Meta Ads y Google Ads por sede',
      'Reporte mensual de ventas reales atribuidas en QuipuERP',
    ],
  },
};

function mergePlans(defaults, incoming) {
  const out = {};
  for (const key of Object.keys(defaults)) {
    const src = incoming?.[key] || {};
    const parsedPrice = src.price !== undefined && src.price !== null && src.price !== '' ? Number(src.price) : NaN;
    out[key] = {
      ...defaults[key],
      ...src,
      price: Number.isFinite(parsedPrice) ? parsedPrice : defaults[key].price,
      items: Array.isArray(src.items) && src.items.length ? src.items : defaults[key].items,
    };
  }
  return out;
}

const ERP_TIERS = mergePlans(DEFAULT_ERP_TIERS, window.__QUIPU_CONFIG__?.plans?.erp);
const MARKETING_MODES = mergePlans(DEFAULT_MARKETING_MODES, window.__QUIPU_CONFIG__?.plans?.marketing);

const formatPEN = (n) => `S/ ${new Intl.NumberFormat('es-PE', { maximumFractionDigits: 0 }).format(n)}`;

function initTheme() {
  const btn = document.getElementById('theme-toggle');
  if (!btn) return;
  const sync = () => {
    const dark = document.documentElement.getAttribute('data-theme') === 'dark';
    btn.setAttribute('aria-pressed', String(dark));
    btn.setAttribute('aria-label', dark ? 'Cambiar a modo claro' : 'Cambiar a modo oscuro');
    document.querySelectorAll('meta[name="theme-color"]').forEach((m) => {
      if (!m.media) m.setAttribute('content', dark ? '#111114' : '#ffffff');
    });
  };
  btn.addEventListener('click', () => {
    const dark = document.documentElement.getAttribute('data-theme') === 'dark';
    if (dark) {
      document.documentElement.removeAttribute('data-theme');
      try { localStorage.setItem('quipuerp_theme', 'light'); } catch {}
    } else {
      document.documentElement.setAttribute('data-theme', 'dark');
      try { localStorage.setItem('quipuerp_theme', 'dark'); } catch {}
    }
    sync();
  });
  sync();
}

function initWorkspaceTabs() {
  const tabs = [...document.querySelectorAll('.ws-tab')];
  const panes = [...document.querySelectorAll('.ws-pane')];
  if (!tabs.length) return;

  const activate = (tab) => {
    const targetId = tab.getAttribute('aria-controls');
    for (const t of tabs) {
      const on = t === tab;
      t.setAttribute('aria-selected', String(on));
    }
    for (const p of panes) {
      p.hidden = p.id !== targetId;
    }
  };

  for (const tab of tabs) {
    tab.addEventListener('click', () => activate(tab));
  }
}

function initActiveNavigation() {
  const sectionIds = ['inicio', 'modulos', 'marketing', 'planes', 'cotizar'];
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
      const r = sec.getBoundingClientRect();
      if (r.top <= pivot) activeId = sec.id;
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

  window.addEventListener('scroll', () => {
    if (!raf) raf = requestAnimationFrame(update);
  }, { passive: true });
  update();
}

function initConfiguratorAndForm() {
  const tierInputs = [...document.querySelectorAll('input[name="erp-tier"]')];
  const mktInputs = [...document.querySelectorAll('input[name="mkt-mode"]')];
  const formMktInputs = [...document.querySelectorAll('input[name="f-modalidad"]')];
  const formBranchInputs = [...document.querySelectorAll('input[name="f-branches"]')];

  const totalEl = document.getElementById('cfg-total');
  const erpNameEl = document.getElementById('cfg-erp-name');
  const erpPriceEl = document.getElementById('cfg-erp-price');
  const mktNameEl = document.getElementById('cfg-mkt-name');
  const mktPriceEl = document.getElementById('cfg-mkt-price');
  const noteEl = document.getElementById('cfg-summary-note');
  const listEl = document.getElementById('cfg-deliverables');
  const bannerEl = document.getElementById('quote-plan-banner');

  const dialog = document.getElementById('quote-dialog');
  const openDialogBtn = document.getElementById('open-quote-dialog');
  const dialogText = document.getElementById('dialog-quote-text');
  const copyBtn = document.getElementById('copy-quote-btn');
  const copyStatus = document.getElementById('copy-quote-status');

  const getState = () => {
    const tierId = tierInputs.find((i) => i.checked)?.value || 'crecimiento';
    const mktId = mktInputs.find((i) => i.checked)?.value || 'redes';
    return {
      tier: ERP_TIERS[tierId] || ERP_TIERS.crecimiento,
      mkt: MARKETING_MODES[mktId] || MARKETING_MODES.redes,
    };
  };

  const buildSummary = ({ tier, mkt }, extra = null) => {
    const total = tier.price + mkt.price;
    const lines = [
      'Hola, quiero cotizar QuipuERP con esta configuración:',
      `• Plan ERP: ${tier.name} (${tier.branches}) — ${formatPEN(tier.price)}/mes`,
      `• Marketing: ${mkt.name} — ${mkt.price === 0 ? 'No incluido' : `${formatPEN(mkt.price)}/mes`}`,
      `• Inversión mensual estimada: ${formatPEN(total)}/mes`,
    ];
    if (extra) {
      lines.push('');
      if (extra.name) lines.push(`Contacto: ${extra.name}`);
      if (extra.brand) lines.push(`Restaurante: ${extra.brand}`);
      if (extra.email) lines.push(`Correo: ${extra.email}`);
      if (extra.phone) lines.push(`WhatsApp: ${extra.phone}`);
      if (extra.branches) lines.push(`Sedes: ${extra.branches}`);
    }
    return lines.join('\n');
  };

  const render = (syncForm = true, animatePrice = false) => {
    const state = getState();
    const total = state.tier.price + state.mkt.price;

    if (totalEl) {
      totalEl.textContent = formatPEN(total);
      if (animatePrice) {
        totalEl.classList.remove('is-tick');
        void totalEl.offsetWidth;
        totalEl.classList.add('is-tick');
      }
    }
    if (erpNameEl) erpNameEl.textContent = `QuipuERP ${state.tier.name} (${state.tier.branches})`;
    if (erpPriceEl) erpPriceEl.textContent = formatPEN(state.tier.price);
    if (mktNameEl) mktNameEl.textContent = state.mkt.name;
    if (mktPriceEl) mktPriceEl.textContent = state.mkt.price === 0 ? 'S/ 0' : `+ ${formatPEN(state.mkt.price)}`;
    if (noteEl) noteEl.textContent = state.mkt.summary;
    if (bannerEl) bannerEl.textContent = `${state.tier.name} · ${state.mkt.shortName} · ${formatPEN(total)} / mes`;

    if (listEl) {
      listEl.innerHTML = '';
      for (const line of [...state.tier.items, ...state.mkt.items]) {
        const li = document.createElement('li');
        li.textContent = line;
        listEl.appendChild(li);
      }
    }

    if (syncForm) {
      const mktRadio = formMktInputs.find((i) => i.value === state.mkt.id);
      if (mktRadio) mktRadio.checked = true;
      const brRadio = formBranchInputs.find((i) => i.value === state.tier.branchRadio);
      if (brRadio) brRadio.checked = true;
    }

    if (dialogText) dialogText.textContent = buildSummary(state);
  };

  for (const input of [...tierInputs, ...mktInputs]) {
    input.addEventListener('change', () => render(true, true));
  }
  for (const input of formMktInputs) {
    input.addEventListener('change', () => {
      const target = mktInputs.find((i) => i.value === input.value);
      if (target) {
        target.checked = true;
        render(false, true);
      }
    });
  }

  // Native <dialog> modal / mobile bottom-sheet
  const waBtn = document.getElementById('wa-quote-btn');
  const openSummaryDialog = (extra = null) => {
    if (!dialog) return;
    const text = buildSummary(getState(), extra);
    if (dialogText) dialogText.textContent = text;
    if (copyStatus) copyStatus.textContent = '';
    const waNum = (window.__QUIPU_CONFIG__?.whatsappNumber || '').replace(/[^0-9]/g, '');
    if (waBtn) {
      if (waNum.length >= 8) {
        waBtn.href = `https://wa.me/${waNum}?text=${encodeURIComponent(text)}`;
        waBtn.hidden = false;
      } else {
        waBtn.hidden = true;
      }
    }
    dialog.showModal();
  };

  if (openDialogBtn && dialog) {
    openDialogBtn.addEventListener('click', () => openSummaryDialog());
    if (!('closedBy' in HTMLDialogElement.prototype)) {
      dialog.addEventListener('click', (e) => {
        const r = dialog.getBoundingClientRect();
        if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) {
          dialog.close();
        }
      });
    }
  }

  if (copyBtn && dialogText) {
    copyBtn.addEventListener('click', async () => {
      try {
        await navigator.clipboard.writeText(dialogText.textContent || '');
        if (copyStatus) copyStatus.textContent = 'Resumen copiado al portapapeles.';
      } catch {
        if (copyStatus) copyStatus.textContent = 'Selecciona y copia el texto del recuadro.';
      }
    });
  }

  // Modern Quote Form Validation + Instant Sheet Confirmation
  const form = document.getElementById('quote-form');
  const statusEl = document.getElementById('form-status');
  if (form) {
    const fName = document.getElementById('f-name');
    const fBrand = document.getElementById('f-brand');
    const fEmail = document.getElementById('f-email');
    const fPhone = document.getElementById('f-phone');

    const validateField = (input, fieldId, errId, check) => {
      const field = document.getElementById(fieldId);
      const err = document.getElementById(errId);
      const ok = check(input.value.trim());
      if (field) field.classList.toggle('is-invalid', !ok);
      if (err) err.hidden = ok;
      return ok;
    };

    fName?.addEventListener('input', () => validateField(fName, 'field-name', 'f-name-err', (v) => v.length >= 2));
    fBrand?.addEventListener('input', () => validateField(fBrand, 'field-brand', 'f-brand-err', (v) => v.length >= 2));
    fEmail?.addEventListener('input', () => validateField(fEmail, 'field-email', 'f-email-err', (v) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v)));

    form.addEventListener('submit', (e) => {
      e.preventDefault();
      const ok1 = validateField(fName, 'field-name', 'f-name-err', (v) => v.length >= 2);
      const ok2 = validateField(fBrand, 'field-brand', 'f-brand-err', (v) => v.length >= 2);
      const ok3 = validateField(fEmail, 'field-email', 'f-email-err', (v) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v));
      if (!ok1 || !ok2 || !ok3) {
        if (statusEl) statusEl.textContent = '';
        const firstBad = form.querySelector('.is-invalid input');
        firstBad?.focus();
        return;
      }

      const branches = formBranchInputs.find((i) => i.checked)?.value || '1 sede';
      if (statusEl) {
        statusEl.textContent = 'Solicitud lista. Puedes copiar el resumen o enviarlo directo a nuestro equipo.';
      }
      openSummaryDialog({
        name: fName.value.trim(),
        brand: fBrand.value.trim(),
        email: fEmail.value.trim(),
        phone: fPhone?.value.trim() || '',
        branches,
      });
    });
  }

  render(true);
}

function boot() {
  initTheme();
  initWorkspaceTabs();
  initActiveNavigation();
  initConfiguratorAndForm();
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', boot, { once: true });
} else {
  boot();
}
