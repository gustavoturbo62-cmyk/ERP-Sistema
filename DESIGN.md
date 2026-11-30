---
name: Khalessi Pizza ERP Design System
version: 1.0.0
standard: awesome-design-md (9-section)
surfaces:
  - erp-backoffice (Linear + Stripe inspired)
  - pos-kds-kiosk (Uber high-contrast touch inspired)
  - storefront-digital-menu (Airbnb warm photography-forward inspired)
  - backend-api-contract (PHP MySQL + Node SSE)
---

# DESIGN.md — Khalessi Pizza ERP

> Contrato visual, interactivo y de respuestas API para **Khalessi Pizza ERP** (Web, PWA, Android Capacitor, POS, KDS, Kiosco, Storefront y Backend PHP/Node SSE). Complementa obligatoriamente a [AGENTS.md](./AGENTS.md).

---

## 1. Visual Theme & Atmosphere

Khalessi Pizza ERP combina **precisión operativa de software SaaS** con **calidez artesanal gastronómica**. Debido a que el sistema opera en tres entornos reales distintos, cada superficie adopta una atmósfera específica bajo un único motor de tokens (`src/utils/themeTokens.ts`):

- **ERP / Backoffice / Finanzas / RRHH / Facturación** (*inspiración Linear + Stripe*):
  - Densidad alta pero respirable, superficies limpias con bordes hairline (`1px`), cero gradientes decorativos y énfasis absoluto en legibilidad de cifras y tablas.
- **POS / KDS Cocina / Kiosco / Delivery** (*inspiración Uber*):
  - Alto contraste inmediato, jerarquía inequívoca (1 acción primaria dominante por pantalla), objetivos táctiles generosos (`>= 44px`), cero distracciones visuales y soporte nativo para modo `data-contrast="high|ultra"` (OLED / luz intensa).
- **Storefront / Carta Digital** (*inspiración Airbnb*):
  - Fotografía real de pizzas y combos como protagonista, tarjetas limpias con superficies cálidas o nocturnas y CTAs sólidos con contraste automático WCAG (`contrast-color` / `getAccessibleForeground`).
- **Tono de voz (UI, Notificaciones, WhatsApp Bot y Push):**
  - Directo, claro, en español operativo y sin jerga técnica expuesta al usuario final. Ejemplo: *"Pedido #1042 enviado a cocina"* en lugar de *"POST /api/orders 200 OK"*.

---

## 2. Color Palette & Roles

**Regla de oro:** Ningún componente del ERP puede hardcodear `orange-*`, `amber-*`, `zinc-*` o `slate-*` para identidad de marca o superficies base. Todo debe resolverse desde los tokens CSS/Tailwind generados por `src/utils/themeTokens.ts`.

### 2.1 Escala de Marca Dinámica (`brand-*`)
Generada automáticamente por `buildBrandScale(hex)` desde el tema activo (por defecto **Khalessi Brasa**: `#ea580c` light / `#f97316` dark):

| Token | Rol Semántico | Uso permitido |
| :--- | :--- | :--- |
| `brand-500` / `brand-600` | Acento primario | Botones primarios (`.saas-btn-primary`), tabs activos, focus rings, íconos destacados. |
| `brand-foreground` | Texto sobre acento | Calculado automáticamente (`#ffffff` o `#09090b`) para cumplir WCAG AA (≥ 4.5:1). |
| `brand-500/10` .. `brand-500/15` | Superficie activa sutil | Selección de menú, opción activa (`.saas-option-active`), badges de marca. |

### 2.2 Jerarquía de 4 Capas de Superficie (`erp-*`)

| Capa | Token Tailwind | Variable CSS | Light (Default) | Dark (Default) |
| :--- | :--- | :--- | :--- | :--- |
| 1. Marco / Shell | `bg-erp-shell` | `--erp-shell-bg` | `#f4f4f5` | `#09090b` |
| 2. Lienzo / Workspace | `bg-erp-canvas` | `--erp-canvas-bg` | `#ffffff` | `#111114` |
| 3. Tarjeta | `bg-erp-card` / `.saas-card` | `--erp-card-bg` | `#ffffff` | `#18181c` |
| 4. Sub-tarjeta / Input | `bg-erp-subcard` / `.saas-subcard` | `--erp-subcard-bg` | `#f8fafc` | `#202026` |
| 5. Elevado / Popover | `bg-erp-elevated` | `--erp-elevated-bg` | `#ffffff` | `#27272f` |

### 2.3 Bordes y Texto
- **Bordes:** `border-erp-border` (`--erp-border-subtle`) para divisores y tarjetas; `border-erp-border-strong` (`--erp-border-strong`) para inputs y controles interactivos.
- **Texto:** `text-erp-text` (`--erp-text-primary`) para títulos y datos; `text-erp-muted` (`--erp-text-muted`) para etiquetas secundarias y metadatos.

### 2.4 Colores Semánticos (Exclusivos para Estado Operativo)
- **Éxito / Pagado / Listo:** `emerald-500` / `emerald-600`
- **Advertencia / En preparación / Stock bajo:** `amber-500` / `amber-600`
- **Peligro / Anulado / SLA vencido KDS:** `rose-500` / `red-600`
- **Información / Delivery en ruta:** `sky-500` / `blue-600`

---

## 3. Typography Rules

- **Familia principal:** `var(--erp-font-sans)` (`Inter` por defecto; configurable por preset: `Space Grotesk`, `Geist`, `Plus Jakarta Sans`, `DM Sans`).
- **Carga de fuentes:** Cargar únicamente `Inter` en preload inicial y cargar bajo demanda la fuente del preset activo para proteger el LCP en tablets POS y móvil.
- **Números tabulares obligatorios:** Todo monto (`S/`), cantidad de inventario, porcentaje, KPI, hora y cronómetro KDS **DEBE** llevar `tabular-nums`.
- **Escala tipográfica:**

| Nivel | Clases recomendadas | Uso |
| :--- | :--- | :--- |
| Page Title (`h1`) | `text-xl sm:text-2xl font-bold tracking-tight text-erp-text` | Cabecera de módulo (`PageHeader`). |
| Section Title (`h2`) | `text-base sm:text-lg font-semibold tracking-tight text-erp-text` | Títulos de bloques y modales. |
| Card / KPI Value | `text-2xl sm:text-3xl font-bold tracking-tight tabular-nums text-erp-text` | Métricas principales (`KpiCard`). |
| Body / Tabla | `text-sm font-normal text-erp-text` | Contenido general y celdas. |
| Label / Meta | `text-xs font-medium text-erp-muted` | Subtítulos, timestamps, descripciones. |
| Micro Badge | `text-[11px] font-semibold tracking-wide` | Estados (`StatusBadge`); evitar abuso de `uppercase` largo. |

---

## 4. Component Stylings

Todos los módulos nuevos o refactorizados deben consumir los primitivos en `src/components/common/DesignPrimitives.tsx` y las utilidades `.saas-*` de `src/index.css`:

- **Botones:**
  - Primario: `.saas-btn-primary` (fondo sólido `brand-500`, texto `brand-foreground`, `active:scale-[0.97]`, sin gradientes).
  - Secundario: `.saas-btn-secondary` (superficie `erp-subcard`, borde `erp-border-strong`).
  - Acciones en modales: siempre `whitespace-nowrap shrink-0` (regla `SINGLE_LINE_MODAL_ACTIONS` de `AGENTS.md`).
- **Tarjetas:** `.saas-card` (radio `var(--erp-radius-card)`, borde `1px`). Sub-bloques con `.saas-subcard` (`var(--erp-radius-subcard)`).
- **Inputs y Filtros:** `.saas-input` con `focus:border-brand-500 focus:ring-2 focus:ring-brand-500/20`. En dispositivos táctiles (`pointer: coarse`), mínimo `16px` para evitar auto-zoom en iOS.
- **Tablas:** Envueltas en `.erp-table-wrapper` con `table.erp-stack-table` y atributos `data-label` en cada `<td>` para apilar en tarjetas en `< 640px` sin scroll horizontal.
- **Avisos y Feedback:**
  - Confirmaciones / alertas críticas → `openNoticeModal(...)` (`SystemNoticeModal.tsx`).
  - Estados efímeros → `dispatchToast(...)` (`ToastContainer.tsx`).
  - Prohibido `alert()`, `confirm()`, `prompt()`.
- **Primitivos compartidos (`src/components/common/DesignPrimitives.tsx`):**
  - `PageHeader`: título, subtítulo, badge opcional de sucursal/conteo y slot de acciones alineadas.
  - `KpiCard`: métrica con `tabular-nums`, delta/tendencia opcional e ícono en tono semántico.
  - `StatusBadge`: chip compacto con punto indicador y tonos `neutral | brand | success | warning | danger | info`.
  - `EmptyState`: icono, título claro, descripción breve y acción primaria opcional.
  - `FilterBar`: contenedor unificado para buscador, chips de filtro y controles de vista.

---

## 5. Layout Principles

- **Rejilla base:** Múltiplos de `4px` (`gap-3`, `gap-4`, `p-4`, `p-5`, `p-6`).
- **Densidad por superficie:**
  - **Backoffice / Tablas:** Espaciado compacto (`p-4`, `gap-4`), ancho máximo fluido dentro del `erp-canvas`.
  - **POS / KDS:** Grillas de tarjetas claras con separación `gap-3`, altura mínima táctil `44px` en botones de cobro, comanda y cambio de estado.
  - **Modales:** `max-w-lg` mínimo cuando hay 3 botones; en móvil (`< 640px`) se transforman automáticamente en bottom-sheet (`border-radius: 1.5rem 1.5rem 0 0`).

---

## 6. Depth & Elevation

- **Flat + Hairline first (estilo Linear):** En modo oscuro (`dark`), la jerarquía se construye por **contraste de superficie** (`shell → canvas → card → subcard`) y **bordes `1px`**, sin `shadow-*` pesadas (`dark:shadow-none`).
- **En modo claro (`light`):** Solo `shadow-sm` en `.saas-card` y `shadow-lg` en popovers/modales flotantes.
- **`backdrop-blur` restringido:** Permitido únicamente en backdrops de `<dialog>`, drawers y barras flotantes superiores/inferiores. Prohibido en tarjetas repetidas, filas de tabla o botones de catálogo (protege FPS en tablets Android y KDS).

---

## 7. Do's and Don'ts

### Do's
- Usa `brand-*` y `erp-*` para todo color de marca, superficie, borde y texto.
- Usa `tabular-nums` en cualquier número que cambie o se compare en columnas.
- Respeta `prefers-reduced-motion` y `data-contrast="high|ultra"`.
- Mantén el contexto de sucursal activa (`activeTenant` / `consolidated`) visible en cabeceras operativas.

### Don'ts
- **NO** hardcodees `bg-orange-*`, `text-amber-*` o `bg-zinc-*` para identidad o superficies base del ERP.
- **NO** uses `bg-gradient-to-*` en botones, tarjetas o encabezados del ERP (botones siempre sólidos).
- **NO** uses `animate-pulse` o `animate-bounce` de forma decorativa; resérvalos solo para skeletons de carga y alertas KDS de SLA vencido.
- **NO** uses `window.alert`, `window.confirm` ni `window.prompt`.
- **NO** agregues nuevas tablas con `overflow-x-auto` sin `.erp-table-wrapper` + `data-label`.

---

## 8. Responsive Behavior

| Breakpoint | Comportamiento |
| :--- | :--- |
| `< 640px` (Móvil / App Capacitor) | Modales como bottom-sheet (`92dvh`), tablas `.erp-stack-table` apiladas en cards, targets táctiles `>= 44px`, safe-areas (`.erp-mobile-safe-top/bottom`). |
| `640px – 1023px` (Tablet POS / KDS) | Sidebar colapsable, KPIs en 2 columnas, controles POS en grilla táctil cómoda. |
| `>= 1024px` (Desktop ERP / Monitor KDS) | Sidebar persistente, KPIs en 4 columnas, vistas divididas (lista + detalle / POS catálogo + ticket). |

---

## 9. Backend Contract & Agent Prompt Guide

### 9.1 Contrato Backend (`public/api/*.php` + `server/app.js`)
Para que el backend respete el mismo sistema de diseño que el frontend:

1. **Fuente única de tokens de marca (`khBrandThemeTokens` en `public/api/storage-lib.php`):**
   - Lee `gastro_erp_settings_v3` desde `kv_storage` y devuelve tokens normalizados (`brandName`, `accentColorLight`, `accentColorDark`, `lightBgColor`, `darkBgColor`, `contrastLevel`, `borderRadius`, `fontFamily`, `favicon`, `logo`).
   - Alimenta a `public/api/favicon.php`, `public/api/theme-tokens.php`, etiquetas OpenGraph (`store-og.php`, `product-og.php`, `page-og.php`) y pases de Google Wallet (`google-wallet.php`).
2. **Validación al guardar (`khSanitizeSettingsJson` en `public/api/storage-lib.php`):**
   - Antes de persistir `gastro_erp_settings_v3` en `public/api/storage.php`, valida códigos hex (`#RRGGBB`), enums (`themePreference`, `contrastLevel`, `borderRadius`, `systemScale`) y evita que un payload corrupto rompa el tema de las sucursales por SSE.
3. **Formato estándar de respuestas API (`khApiResponse` / `khApiError`):**
   ```json
   {
     "ok": false,
     "code": "VALIDATION_ERROR",
     "message": "Mensaje claro y accionable para mostrar en Toast o SystemNoticeModal.",
     "severity": "warning",
     "fieldErrors": { "email": "Ingresa un correo válido." },
     "retryable": false
   }
   ```
   - `severity` mapea directo a `ToastContainer` (`info | warning | error | success`) o `openNoticeModal`.

### 9.2 Agent Prompt Guide (Referencia rápida para agentes)
> Al crear o pulir cualquier pantalla de Khalessi Pizza ERP:
> 1. Lee `DESIGN.md` y `AGENTS.md` antes de escribir JSX o PHP.
> 2. Usa `PageHeader`, `KpiCard`, `StatusBadge`, `EmptyState`, `FilterBar` de `src/components/common/DesignPrimitives.tsx`.
> 3. Usa `brand-*` y `erp-*` / `.saas-*` en lugar de colores Tailwind fijos; agrega `tabular-nums` a cifras.
> 4. Cero diálogos nativos, cero gradientes en botones ERP, cero `backdrop-blur` en cards repetidas, cero `animate-pulse` decorativo.
> 5. En endpoints PHP, valida tokens de configuración con `khSanitizeSettingsJson` y responde errores estructurados con `khApiError`.
