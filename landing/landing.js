/**
 * GastroERP Landing — Configurador interactivo ERP + Marketing / Redes Sociales
 * - Sincroniza radios accesibles de escala ERP y modalidad de Marketing
 * - Actualiza precios en S/ (PEN), entregables y resumen para cotización / WhatsApp
 * - Implementa fallback progresivo de light-dismiss para <dialog closedby="any">
 */

const ERP_TIERS = {
  local: {
    id: 'local',
    name: 'Local único',
    price: 290,
    branches: '1 sede',
    items: [
      'POS táctil, mesas, división de cuentas y tickets térmicos',
      'Pantalla de cocina KDS y catálogo con recetas e inventario',
      'Tienda online propia sin comisiones y facturación SUNAT',
    ],
  },
  crecimiento: {
    id: 'crecimiento',
    name: 'Crecimiento',
    price: 490,
    branches: 'Hasta 3 sedes',
    items: [
      'Todo lo de Local único con precios e inventario por sucursal',
      'Bot de pedidos por WhatsApp y bandeja omnicanal',
      'Torre de delivery con geocercas, motorizados y fidelización',
    ],
  },
  cadena: {
    id: 'cadena',
    name: 'Cadena',
    price: 890,
    branches: 'Sedes ilimitadas',
    items: [
      'Todo lo de Crecimiento con consolidado financiero multisucursal',
      'Kiosco de autoservicio, reservas online y portal de RRHH',
      'Permisos RBAC por rol y app operativa Android (APK nativa)',
    ],
  },
};

const MARKETING_MODES = {
  solo_erp: {
    id: 'solo_erp',
    name: 'Solo sistema ERP',
    shortName: 'Sin marketing',
    price: 0,
    selectValue: 'solo_erp',
    summary: 'Tu equipo opera el ERP y gestiona sus propias redes sociales.',
    items: [
      'Capacitación inicial y puesta en marcha de tu carta digital',
      'Herramientas de cupones, fidelización y web push listas para usar',
    ],
  },
  redes: {
    id: 'redes',
    name: 'Con gestión de redes sociales',
    shortName: 'Con gestión de redes',
    price: 650,
    selectValue: 'redes',
    summary: 'Nuestro equipo produce y publica el contenido mensual de tu restaurante.',
    items: [
      '12 piezas mensuales (Reels, carruseles y fotografía de producto)',
      'Calendario editorial para Instagram, TikTok y Facebook',
      'Respuesta y derivación de mensajes hacia tu tienda web o WhatsApp',
    ],
  },
  marketing_total: {
    id: 'marketing_total',
    name: 'Con marketing y redes completo',
    shortName: 'Marketing + redes',
    price: 1150,
    selectValue: 'marketing_total',
    summary: 'Gestión completa de redes sociales más campañas pagadas enfocadas en pedidos.',
    items: [
      'Todo lo de gestión de redes sociales (16 piezas mensuales)',
      'Campañas en Meta Ads y Google Ads por radio de cobertura por sede',
      'Promociones, remarketing y reporte mensual ligado a ventas reales del ERP',
    ],
  },
};

const formatPEN = (amount) =>
  `S/ ${new Intl.NumberFormat('es-PE', { maximumFractionDigits: 0 }).format(amount)}`;

function initConfigurator() {
  const tierInputs = [...document.querySelectorAll('input[name="erp-tier"]')];
  const mktInputs = [...document.querySelectorAll('input[name="mkt-mode"]')];
  if (!tierInputs.length || !mktInputs.length) return;

  const totalEl = document.getElementById('cfg-total');
  const erpRowName = document.getElementById('cfg-erp-name');
  const erpRowPrice = document.getElementById('cfg-erp-price');
  const mktRowName = document.getElementById('cfg-mkt-name');
  const mktRowPrice = document.getElementById('cfg-mkt-price');
  const listEl = document.getElementById('cfg-deliverables');
  const badgeEl = document.getElementById('cfg-summary-note');
  const formSelect = document.getElementById('f-modalidad');
  const formPlanInput = document.getElementById('f-plan-hidden');
  const formBanner = document.getElementById('quote-plan-banner');

  // Dialog elements
  const dialog = document.getElementById('quote-dialog');
  const openDialogBtn = document.getElementById('open-quote-dialog');
  const dialogMessage = document.getElementById('dialog-quote-text');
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

  const buildPlainSummary = ({ tier, mkt }) => {
    const total = tier.price + mkt.price;
    return [
      'Hola, quiero cotizar GastroERP con esta configuración:',
      `• Sistema ERP: ${tier.name} (${tier.branches}) — ${formatPEN(tier.price)}/mes`,
      `• Marketing y redes: ${mkt.name} — ${mkt.price === 0 ? 'No incluido' : `${formatPEN(mkt.price)}/mes`}`,
      `• Inversión mensual referencial: ${formatPEN(total)}/mes`,
    ].join('\n');
  };

  const render = () => {
    const state = getState();
    const total = state.tier.price + state.mkt.price;

    if (totalEl) totalEl.textContent = formatPEN(total);
    if (erpRowName) erpRowName.textContent = `ERP ${state.tier.name} (${state.tier.branches})`;
    if (erpRowPrice) erpRowPrice.textContent = formatPEN(state.tier.price);
    if (mktRowName) mktRowName.textContent = state.mkt.name;
    if (mktRowPrice) {
      mktRowPrice.textContent = state.mkt.price === 0 ? 'S/ 0' : `+ ${formatPEN(state.mkt.price)}`;
    }
    if (badgeEl) badgeEl.textContent = state.mkt.summary;

    if (listEl) {
      listEl.innerHTML = '';
      const combined = [...state.tier.items, ...state.mkt.items];
      for (const line of combined) {
        const li = document.createElement('li');
        li.textContent = line;
        listEl.appendChild(li);
      }
    }

    if (formSelect && formSelect.value !== state.mkt.selectValue) {
      formSelect.value = state.mkt.selectValue;
    }
    if (formPlanInput) {
      formPlanInput.value = `${state.tier.name} | ${state.mkt.name} | ${formatPEN(total)}/mes`;
    }
    if (formBanner) {
      formBanner.textContent = `${state.tier.name} · ${state.mkt.shortName} · ${formatPEN(total)} / mes`;
    }
    if (dialogMessage) {
      dialogMessage.textContent = buildPlainSummary(state);
    }
  };

  for (const input of [...tierInputs, ...mktInputs]) {
    input.addEventListener('change', render);
  }

  if (formSelect) {
    formSelect.addEventListener('change', () => {
      const target = mktInputs.find((i) => i.value === formSelect.value);
      if (target && !target.checked) {
        target.checked = true;
        render();
      }
    });
  }

  // Native <dialog> open + progressive light-dismiss fallback
  if (dialog && openDialogBtn) {
    openDialogBtn.addEventListener('click', () => {
      render();
      if (copyStatus) copyStatus.textContent = '';
      dialog.showModal();
    });

    dialog.addEventListener('close', () => {
      dialog.returnValue = '';
    });

    if (!('closedBy' in HTMLDialogElement.prototype)) {
      const outside = (e) => {
        const r = dialog.getBoundingClientRect();
        return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom;
      };
      let pressedOutside = false;
      dialog.addEventListener('pointerdown', (e) => {
        pressedOutside = outside(e);
      });
      dialog.addEventListener('pointerup', (e) => {
        if (pressedOutside && outside(e)) dialog.close();
      });
    }
  }

  if (copyBtn && dialogMessage) {
    copyBtn.addEventListener('click', async () => {
      try {
        await navigator.clipboard.writeText(dialogMessage.textContent || '');
        if (copyStatus) copyStatus.textContent = 'Resumen copiado al portapapeles.';
      } catch {
        if (copyStatus) copyStatus.textContent = 'Selecciona y copia el texto del recuadro.';
      }
    });
  }

  render();
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', initConfigurator, { once: true });
} else {
  initConfigurator();
}
