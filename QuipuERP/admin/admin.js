/**
 * QuipuERP Admin Panel Controller (admin-only auth, Open Graph + live preview, texts & password)
 */

let csrfToken = '';
let toastTimer = 0;

function showToast(msg, isErr = false) {
  const el = document.getElementById('toast');
  if (!el) return;
  el.textContent = msg;
  el.classList.toggle('is-err', isErr);
  el.classList.add('is-show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove('is-show'), 3400);
}

async function apiFetch(url, options = {}) {
  const headers = { ...(options.headers || {}) };
  if (csrfToken) headers['X-CSRF-Token'] = csrfToken;
  const res = await fetch(url, { credentials: 'same-origin', ...options, headers });
  const data = await res.json().catch(() => ({ ok: false, message: 'Respuesta inválida del servidor.' }));
  if (!res.ok || !data.ok) {
    throw new Error(data.message || 'Error en la solicitud.');
  }
  return data;
}

function updateOgPreview() {
  const title = document.getElementById('og-ogTitle')?.value || document.getElementById('og-pageTitle')?.value || 'QuipuERP';
  const desc = document.getElementById('og-ogDescription')?.value || document.getElementById('og-description')?.value || '';
  const urlVal = document.getElementById('og-ogUrl')?.value || window.location.origin;
  const imgVal = document.getElementById('og-ogImage')?.value || 'share.jpg';

  const prevTitle = document.getElementById('prev-title');
  const prevDesc = document.getElementById('prev-desc');
  const prevDomain = document.getElementById('prev-domain');
  const prevImg = document.getElementById('prev-img');

  if (prevTitle) prevTitle.textContent = title;
  if (prevDesc) prevDesc.textContent = desc;
  if (prevDomain) {
    try {
      prevDomain.textContent = new URL(urlVal).hostname.toUpperCase();
    } catch {
      prevDomain.textContent = 'QUIPUERP.COM';
    }
  }
  if (prevImg) {
    prevImg.src = /^https?:\/\//i.test(imgVal) ? imgVal : `../${imgVal.replace(/^\/+/, '')}`;
  }

  const cTitle = document.getElementById('cnt-ogTitle');
  const cDesc = document.getElementById('cnt-ogDescription');
  const rawTitle = document.getElementById('og-ogTitle')?.value || '';
  const rawDesc = document.getElementById('og-ogDescription')?.value || '';
  if (cTitle) {
    cTitle.textContent = `${rawTitle.length} / 60`;
    cTitle.classList.toggle('is-over', rawTitle.length > 60);
  }
  if (cDesc) {
    cDesc.textContent = `${rawDesc.length} / 155`;
    cDesc.classList.toggle('is-over', rawDesc.length > 155);
  }
}

function renderPlanEditors(plans) {
  const erpWrap = document.getElementById('erp-plans-editor');
  const mktWrap = document.getElementById('mkt-plans-editor');
  const erp = plans?.erp || {};
  const mkt = plans?.marketing || {};

  if (erpWrap) {
    erpWrap.innerHTML = '';
    const labels = { local: 'Plan 1 · Local único', crecimiento: 'Plan 2 · Crecimiento', cadena: 'Plan 3 · Cadena' };
    for (const key of ['local', 'crecimiento', 'cadena']) {
      const p = erp[key] || {};
      const box = document.createElement('div');
      box.style.cssText = 'padding:14px;border-radius:12px;background:var(--subcard);border:1px solid var(--border);display:grid;gap:10px;';
      box.innerHTML = `
        <strong style="font-size:13px;color:var(--brand);font-family:var(--font-mono);">${labels[key]}</strong>
        <div class="adm-row-2">
          <div class="q-field">
            <label class="q-label">Nombre</label>
            <input class="adm-input" data-plan-group="erp" data-plan-key="${key}" data-plan-field="name" type="text">
          </div>
          <div class="q-field">
            <label class="q-label">Precio mensual (S/)</label>
            <input class="adm-input mono" data-plan-group="erp" data-plan-key="${key}" data-plan-field="price" type="number" min="0" step="1">
          </div>
        </div>
        <div class="adm-row-2">
          <div class="q-field">
            <label class="q-label">Alcance (ej. Hasta 3 sedes)</label>
            <input class="adm-input" data-plan-group="erp" data-plan-key="${key}" data-plan-field="branches" type="text">
          </div>
          <div class="q-field">
            <label class="q-label">Subtítulo tarjeta</label>
            <input class="adm-input" data-plan-group="erp" data-plan-key="${key}" data-plan-field="sub" type="text">
          </div>
        </div>
        <div class="q-field">
          <label class="q-label">Entregables incluidos (uno por línea)</label>
          <textarea class="adm-textarea" data-plan-group="erp" data-plan-key="${key}" data-plan-field="items"></textarea>
        </div>`;
      erpWrap.appendChild(box);
      box.querySelector('[data-plan-field="name"]').value = p.name ?? '';
      box.querySelector('[data-plan-field="price"]').value = p.price ?? 0;
      box.querySelector('[data-plan-field="branches"]').value = p.branches ?? '';
      box.querySelector('[data-plan-field="sub"]').value = p.sub ?? '';
      box.querySelector('[data-plan-field="items"]').value = Array.isArray(p.items) ? p.items.join('\n') : '';
    }
  }

  if (mktWrap) {
    mktWrap.innerHTML = '';
    const labels = { solo_erp: 'Opción 1 · Solo ERP', redes: 'Opción 2 · Gestión de redes', marketing_total: 'Opción 3 · Marketing total' };
    for (const key of ['solo_erp', 'redes', 'marketing_total']) {
      const p = mkt[key] || {};
      const box = document.createElement('div');
      box.style.cssText = 'padding:14px;border-radius:12px;background:var(--subcard);border:1px solid var(--border);display:grid;gap:10px;';
      box.innerHTML = `
        <strong style="font-size:13px;color:var(--brand);font-family:var(--font-mono);">${labels[key]}</strong>
        <div class="adm-row-2">
          <div class="q-field">
            <label class="q-label">Nombre completo</label>
            <input class="adm-input" data-plan-group="marketing" data-plan-key="${key}" data-plan-field="name" type="text">
          </div>
          <div class="q-field">
            <label class="q-label">Precio adicional (S/)</label>
            <input class="adm-input mono" data-plan-group="marketing" data-plan-key="${key}" data-plan-field="price" type="number" min="0" step="1">
          </div>
        </div>
        <div class="adm-row-2">
          <div class="q-field">
            <label class="q-label">Etiqueta corta</label>
            <input class="adm-input" data-plan-group="marketing" data-plan-key="${key}" data-plan-field="shortName" type="text">
          </div>
          <div class="q-field">
            <label class="q-label">Subtítulo tarjeta</label>
            <input class="adm-input" data-plan-group="marketing" data-plan-key="${key}" data-plan-field="sub" type="text">
          </div>
        </div>
        <div class="q-field">
          <label class="q-label">Resumen en cotizador</label>
          <input class="adm-input" data-plan-group="marketing" data-plan-key="${key}" data-plan-field="summary" type="text">
        </div>
        <div class="q-field">
          <label class="q-label">Entregables incluidos (uno por línea)</label>
          <textarea class="adm-textarea" data-plan-group="marketing" data-plan-key="${key}" data-plan-field="items"></textarea>
        </div>`;
      mktWrap.appendChild(box);
      box.querySelector('[data-plan-field="name"]').value = p.name ?? '';
      box.querySelector('[data-plan-field="price"]').value = p.price ?? 0;
      box.querySelector('[data-plan-field="shortName"]').value = p.shortName ?? '';
      box.querySelector('[data-plan-field="sub"]').value = p.sub ?? '';
      box.querySelector('[data-plan-field="summary"]').value = p.summary ?? '';
      box.querySelector('[data-plan-field="items"]').value = Array.isArray(p.items) ? p.items.join('\n') : '';
    }
  }
}

function populateConfig(cfg) {
  const og = cfg?.og || {};
  const texts = cfg?.texts || {};
  document.querySelectorAll('[data-og]').forEach((el) => {
    const key = el.dataset.og;
    if (key in og) el.value = og[key] ?? '';
  });
  document.querySelectorAll('[data-tx]').forEach((el) => {
    const key = el.dataset.tx;
    if (key in texts) el.value = texts[key] ?? '';
  });
  renderPlanEditors(cfg?.plans);
  updateOgPreview();
}

function collectConfig() {
  const og = {};
  const texts = {};
  const plans = { erp: {}, marketing: {} };
  document.querySelectorAll('[data-og]').forEach((el) => {
    og[el.dataset.og] = el.value;
  });
  document.querySelectorAll('[data-tx]').forEach((el) => {
    texts[el.dataset.tx] = el.value;
  });
  document.querySelectorAll('[data-plan-group]').forEach((el) => {
    const group = el.dataset.planGroup;
    const key = el.dataset.planKey;
    const field = el.dataset.planField;
    if (!plans[group][key]) plans[group][key] = {};
    if (field === 'price') {
      plans[group][key][field] = Math.max(0, parseInt(el.value, 10) || 0);
    } else if (field === 'items') {
      plans[group][key][field] = el.value.split(/\r?\n/).map((s) => s.trim()).filter(Boolean);
    } else {
      plans[group][key][field] = el.value;
    }
  });
  return { og, texts, plans };
}

function setAuthState(authenticated) {
  const loginView = document.getElementById('login-view');
  const appView = document.getElementById('app-view');
  if (loginView) loginView.hidden = authenticated;
  if (appView) appView.hidden = !authenticated;
}

async function loadHealth() {
  const grid = document.getElementById('health-grid');
  if (!grid) return;
  try {
    const res = await apiFetch('../api/health.php');
    const h = res.health || {};
    grid.innerHTML = `
      <div class="health-item"><span>PHP en cPanel</span><strong>${h.phpVersion || '-'}</strong></div>
      <div class="health-item"><span>HTTPS activo</span><strong>${h.https ? 'Sí (Seguro)' : 'HTTP local'}</strong></div>
      <div class="health-item"><span>Permisos data/</span><strong>${h.dataWritable ? 'Escritura OK' : 'Revisar 755'}</strong></div>
      <div class="health-item"><span>Permisos uploads/</span><strong>${h.uploadsWritable ? 'Escritura OK' : 'Revisar 755'}</strong></div>
      <div class="health-item"><span>GD 1200×630 auto</span><strong>${h.gdAvailable ? 'Disponible' : 'Sin GD'}</strong></div>
      <div class="health-item"><span>Peso config JSON</span><strong>${Math.round((h.configSizeBytes || 0) / 1024 * 10) / 10} KB</strong></div>
    `;
  } catch (err) {
    grid.innerHTML = `<div class="health-item"><span>Error</span><strong>${err.message}</strong></div>`;
  }
}

async function loadConfig() {
  const app = document.getElementById('app-view');
  app?.classList.add('is-loading');
  try {
    const data = await apiFetch('../api/config.php');
    populateConfig(data.config);
    loadHealth();
  } finally {
    app?.classList.remove('is-loading');
  }
}

function initTabs() {
  const tabs = [...document.querySelectorAll('.adm-tab')];
  const panels = [...document.querySelectorAll('.adm-panel')];
  for (const tab of tabs) {
    tab.addEventListener('click', () => {
      const target = tab.getAttribute('aria-controls');
      tabs.forEach((t) => t.setAttribute('aria-selected', String(t === tab)));
      panels.forEach((p) => { p.hidden = p.id !== target; });
    });
  }
}

function initTheme() {
  const btn = document.getElementById('theme-toggle');
  if (!btn) return;
  btn.addEventListener('click', () => {
    const dark = document.documentElement.getAttribute('data-theme') === 'dark';
    if (dark) {
      document.documentElement.removeAttribute('data-theme');
      try { localStorage.setItem('quipuerp_theme', 'light'); } catch {}
    } else {
      document.documentElement.setAttribute('data-theme', 'dark');
      try { localStorage.setItem('quipuerp_theme', 'dark'); } catch {}
    }
  });
}

async function boot() {
  initTabs();
  initTheme();

  document.querySelectorAll('[data-og]').forEach((el) => {
    el.addEventListener('input', updateOgPreview);
  });

  // Check current session
  try {
    const session = await apiFetch('../api/auth.php');
    csrfToken = session.csrfToken || '';
    if (session.authenticated) {
      setAuthState(true);
      await loadConfig();
    } else {
      setAuthState(false);
    }
  } catch (err) {
    setAuthState(false);
    showToast(err.message || 'No se pudo conectar con api/auth.php (requiere servidor PHP en cPanel).', true);
  }

  // Login
  const loginForm = document.getElementById('login-form');
  const loginErr = document.getElementById('login-err');
  loginForm?.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (loginErr) loginErr.hidden = true;
    const username = document.getElementById('l-user').value.trim();
    const password = document.getElementById('l-pass').value;
    try {
      const res = await apiFetch('../api/auth.php', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'login', username, password }),
      });
      csrfToken = res.csrfToken || '';
      setAuthState(true);
      await loadConfig();
      showToast('Sesión iniciada como admin.');
    } catch (err) {
      if (loginErr) {
        loginErr.textContent = err.message;
        loginErr.hidden = false;
      }
    }
  });

  // Logout
  document.getElementById('logout-btn')?.addEventListener('click', async () => {
    try {
      await apiFetch('../api/auth.php', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'logout' }),
      });
    } catch {}
    setAuthState(false);
    document.getElementById('l-pass').value = '';
    showToast('Sesión cerrada.');
  });

  // Save Open Graph + Texts
  document.getElementById('save-all-btn')?.addEventListener('click', async () => {
    try {
      const payload = collectConfig();
      const res = await apiFetch('../api/config.php', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      populateConfig(res.config);
      showToast(res.message || 'Cambios guardados.');
    } catch (err) {
      showToast(err.message, true);
    }
  });

  // Upload Open Graph Image
  document.getElementById('og-file-input')?.addEventListener('change', async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const fd = new FormData();
    fd.append('image', file);
    try {
      const res = await apiFetch('../api/upload-og.php', { method: 'POST', body: fd });
      const ogImgInput = document.getElementById('og-ogImage');
      if (ogImgInput && res.ogImage) ogImgInput.value = res.ogImage;
      updateOgPreview();
      showToast(res.message || 'Imagen Open Graph subida.');
    } catch (err) {
      showToast(err.message, true);
    } finally {
      e.target.value = '';
    }
  });

  document.getElementById('refresh-health-btn')?.addEventListener('click', loadHealth);

  // Change Admin Password
  document.getElementById('pass-form')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const currentPassword = document.getElementById('p-current').value;
    const newPassword = document.getElementById('p-next').value;
    try {
      const res = await apiFetch('../api/auth.php', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'change_password', currentPassword, newPassword }),
      });
      e.target.reset();
      showToast(res.message || 'Contraseña actualizada.');
    } catch (err) {
      showToast(err.message, true);
    }
  });
}

boot();
