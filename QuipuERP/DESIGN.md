---
name: QuipuERP Design System
standard: awesome-design-md (VoltAgent 9-section)
inspiration: Vercel + Linear + Stripe (adapted to Khalessi Brasa)
---

# DESIGN.md — QuipuERP

## 1. Visual Theme & Atmosphere
Ingeniería precisa estilo **Vercel + Linear** con calidez gastronómica **Brasa** (`#c2410c` light / `#f97316` dark). Cero degradados decorativos morados; jerarquía por contraste de capas, bordes hairline `1px` y luz especular superior sutil (`inset 0 1px 0`).

## 2. Color Palette & Roles
- **Light:** Shell `#f4f4f5`, Canvas `#ffffff`, Card `#ffffff`, Subcard `#f8fafc`, Ink `#09090b`, Muted `#52525b`, Brand `#c2410c` (WCAG AA 5.18:1 con blanco).
- **Dark:** Shell `#09090b`, Canvas `#111114`, Card `#18181c`, Subcard `#202026`, Ink `#fafafa`, Muted `#a1a1aa`, Brand `#f97316` (contraste 7.0:1 con `#09090b`).
- **Semánticos:** Éxito `#059669/#10b981`, Alerta `#d97706/#f59e0b`, Peligro `#e11d48/#f43f5e`, Info `#0284c7/#38bdf8`.

## 3. Typography Rules
- **Display & UI:** `Inter` (`-0.04em` en H1, `-0.03em` en H2).
- **Datos & Cifras:** `Geist Mono` + `font-variant-numeric: tabular-nums` obligatorio en montos, contadores, tiempos KDS y KPIs.

## 4. Component Stylings
- **Sliders modernos (`.q-range`):** pista custom con relleno dinámico `--pct`, thumb circular `22px` con borde de marca `2px`, anillo de foco y chips de acceso rápido.
- **Botones:** sólidos sin gradientes (`.btn--primary`) y hairline (`.btn--secondary`), feedback `:active { transform: scale(0.97) }`.
- **Tarjetas:** bordes `1px`, brillo especular superior sutil, hover estrictamente encapsulado en `@media (hover: hover) and (pointer: fine)`.

## 5. Layout Principles
- Rejilla base múltiplo de `4px`, ancho máximo `1200px`, bloques gráficos primero (80% visual / 20% texto).

## 6. Depth & Elevation
- Luz: `shadow-sm` + `inset 0 1px 0 rgba(255,255,255,0.7)`.
- Oscuro: flat + hairline `1px` + `inset 0 1px 0 rgba(255,255,255,0.06)`, sin sombras pesadas.

## 7. Do's and Don'ts
- **Do:** usar `tabular-nums`, `env(safe-area-inset-*)`, `touch-action: manipulation`, `prefers-reduced-motion`.
- **Don't:** cero `alert()/confirm()/prompt()`, cero degradados morados/IA, cero `:hover` sin `@media (hover: hover)`.

## 8. Responsive Behavior
- `< 768px`: experiencia app nativa PWA con Bottom Tab Bar fija, carrusel `scroll-snap` horizontal y targets `>= 44px`.

## 9. Backend & Admin Contract
- PHP 7.4/8.x sin BD (`data/site-config.json`), SSR Open Graph en `index.php`, `/admin/` solo para `admin` con rate limit, CSRF y salud de servidor.
