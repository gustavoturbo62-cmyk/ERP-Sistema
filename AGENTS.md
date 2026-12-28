# Reglas de Arquitectura y UI — Khalessi Pizza ERP

## 1. Prohibición Estricta de Avisos Nativos o Genéricos (`NO_NATIVE_DIALOGS`)
- **NUNCA** utilices funciones nativas del navegador como `window.alert()`, `alert()`, `window.confirm()`, `confirm()`, `window.prompt()` o `prompt()`.
- **NUNCA** renderices cuadros de aviso genéricos sin identidad visual del sistema.
- **Uso Obligatorio:**
  - Para confirmaciones, advertencias operativas, validaciones críticas o acciones destructivas, invoca siempre `openNoticeModal(...)` del `SettingsContext` (renderizado mediante `<dialog>` nativo accesible en `SystemNoticeModal.tsx` respetando el `modalStyle` configurado: `halo`, `frost`, `executive` o `minimalist`).
  - Para notificaciones de estado efímeras o alertas en segundo plano, utiliza `dispatchToast(...)` con apilamiento inteligente 3D (`ToastContainer.tsx`), evitando saturar la pantalla con filas largas de alertas.

## 2. Regla Tipográfica y de Botones en Modales (`SINGLE_LINE_MODAL_ACTIONS`)
- Todo botón de acción dentro de cualquier modal (`Cancelar`, `Seguir Editando`, `Descartar`, `Guardar y Continuar`, `Confirmar`, etc.) **DEBE** mantenerse en **una sola línea** usando `whitespace-nowrap shrink-0`.
- El contenedor del modal debe contar con ancho suficiente (`max-w-lg` o superior cuando tenga 3 acciones) para que el texto de los botones jamás se divida en dos renglones.

## 3. Persistencia y Multisucursal
- Todo cambio de configuración, RBAC, usuarios o sedes debe sincronizarse de inmediato con el almacenamiento persistente (`localStorage` / backend PostgreSQL) para que recargar el navegador (`F5`) nunca reinicie el estado a cero.
- Todas las vistas operativas deben respetar el contexto de sucursal activa (`activeTenant` o vista `consolidated`).

## 4. Estándar Obligatorio para Nuevos Temas de Tienda (`NEW_STOREFRONT_THEME_STANDARD`)
Todo nuevo tema de tienda virtual (`StoreTemplate` en `FACTORY_TEMPLATES`) que se cree para el sistema **DEBE** cumplir obligatoriamente con estos 5 requisitos diferenciadores:
1. **Header diferente y exclusivo:** Debe contar con su propia variante/diseño de cabecera (`StoreHeaderVariant` en `StorefrontThemeHeader.tsx` y su conversión editable en `headerBuilderDefaults.ts`), visual y estructuralmente distinta a los demás temas.
2. **Footer diferente y exclusivo:** Debe contar con su propia variante/diseño de pie de página (`StoreFooterVariant` en `StorefrontThemeFooter.tsx` y su conversión editable en `footerBuilderDefaults.ts`), coherente con su paleta y distinto a los demás temas.
3. **Estructura del tema diferente:** La composición, orden y ritmo de bloques del home (`blocks`) debe tener una arquitectura propia (no duplicar la misma estructura de otro tema cambiando solo colores).
4. **3 estilos nuevos y exclusivos de Categoría + 3 estilos nuevos y exclusivos de Card de Producto (scoping por tema activo):**
   - Cada nuevo tema debe introducir **3 estilos nuevos de Categorías** (`CategoryWidgetStyle`) y **3 estilos nuevos de Tarjeta de Producto** (`ProductCardStyle`).
   - Esos 3 estilos de categoría y 3 estilos de card de producto **SOLO deben mostrarse en el selector del Constructor** (`ElementorBuilderSidebar` / inspectores de widgets) **cuando ese tema esté activo** (`activeTemplate.id`), sin contaminar el catálogo de estilos de otros temas.
5. **Apartado de Información del Producto (PDP) diferente:** Cada nuevo tema debe incluir su propia variante visual y de distribución en el apartado de **Información del Producto** (`StoreProductDetailPage.tsx` — vista de detalle, galería, selección de variantes/extras y botón de compra) acorde a la identidad del tema.

## 5. Estándar Obligatorio para Desplegables y Selectores (`M3_DROPDOWN_STANDARD`)
Todo desplegable, `<select>`, selector de estado o menú de opciones nuevo o modificado en el sistema **DEBE** seguir el lenguaje visual **Material Design 3** y ser 100% responsive:
1. **Forma y superficie M3:** Usar bordes redondeados tipo pill (`rounded-full`) para selectores compactos/inline o `rounded-2xl` para campos de formulario, superficie tonal (`bg-erp-subcard` / tintada por estado semántico) y borde sutil (`border-erp-border`).
2. **Sin flecha nativa fea:** Ocultar la flecha nativa del navegador (`appearance-none`) y mostrar siempre un ícono `ChevronDown` limpio (`lucide-react`) posicionado a la derecha con `pointer-events-none`.
3. **Indicador visual y contraste:** Cuando represente estados (pedidos, pagos, roles, sucursales), incluir punto de color semántico (`w-2 h-2 rounded-full`) y fondo tonal suave (`bg-*/10` o `bg-*/12`) con contraste legible tanto en modo **claro** como **oscuro**.
4. **Foco accesible:** Estado de foco con anillo tonal de marca (`focus:outline-none focus:ring-2 focus:ring-brand-500/20`) y opciones con fondo coherente al tema activo (`bg-white dark:bg-zinc-900 text-zinc-900 dark:text-white`).
5. **Responsive y táctil:** Altura mínima táctil cómoda (`h-10` / `>= 40px`, `>= 44px` en POS/KDS/móvil), fuente `>= 16px` en dispositivos táctiles (`pointer: coarse`) para evitar auto-zoom en iOS, `whitespace-nowrap` sin desbordar el contenedor ni generar scroll horizontal. En listas largas o menús personalizados en móvil (`< 640px`), preferir panel tipo **bottom-sheet** con `border-radius: 1.5rem 1.5rem 0 0`.
