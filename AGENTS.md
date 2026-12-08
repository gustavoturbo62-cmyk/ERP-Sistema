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
