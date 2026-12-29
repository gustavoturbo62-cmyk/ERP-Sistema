import {
  CartaBuilderConfig,
  CartaCategoryStyle,
  CartaNoticePopupConfig,
  CartaNoticePopupContentType,
  CartaNoticePopupStyle,
  CartaStyleId,
} from '../types/settings';
import { ProductCategoryItem } from '../types/catalog';

export interface CartaStylePresetOption {
  id: CartaStyleId;
  name: string;
  tagline: string;
  description: string;
  badge: string;
  accentHex: string;
  sectionNotes: {
    welcome: string;
    card: string;
    detail: string;
    checkout: string;
  };
  highlights: string[];
}

export interface CartaCategoryStyleOption {
  id: CartaCategoryStyle;
  name: string;
  description: string;
  badge: string;
}

export const CARTA_STYLE_PRESETS: CartaStylePresetOption[] = [
  {
    id: 'expressive',
    name: 'Material Expressive',
    tagline: 'App nativa suave con cápsulas M3',
    description:
      'Diseño tipo app móvil con tarjetas redondeadas, fondos neutros elevados, botones pill y navegación fluida.',
    badge: 'Clásico M3',
    accentHex: '#F97316',
    sectionNotes: {
      welcome: 'Cabecera limpia sobre superficie suave, modal de bienvenida redondeado y buscador pill.',
      card: 'Card con marco de imagen interior, bordes de 24px y botón pill de ancho completo.',
      detail: 'Hoja deslizante sobre imagen hero con controles flotantes circulares y stepper pill.',
      checkout: 'Comanda espaciosa en tarjetas suaves con resumen fijo y CTA redondeado.',
    },
    highlights: ['Cápsulas M3', 'Bordes 24px', 'App nativa'],
  },
  {
    id: 'editorial',
    name: 'Editorial Gourmet',
    tagline: 'Boutique minimalista de alto contraste',
    description:
      'Estética gastronómica de autor con líneas limpias, marcos definidos, tipografía marcada y botones rectangulares premium.',
    badge: 'Bistró',
    accentHex: '#18181B',
    sectionNotes: {
      welcome: 'Cabecera editorial con borde superior de acento, buscador recto y modal minimalista de alto contraste.',
      card: 'Card arquitectónica con foto a sangre, bordes finos de 12px y botón rectangular sobrio.',
      detail: 'Vista de detalle con cabecera estructurada, hoja plana de esquinas nítidas y barra inferior enmarcada.',
      checkout: 'Checkout limpio tipo factura boutique con separadores definidos y CTA rectangular.',
    },
    highlights: ['Alto contraste', 'Bordes nítidos', 'Estilo boutique'],
  },
  {
    id: 'vivid',
    name: 'Delivery Pop',
    tagline: 'Vibrante, rápido y enfocado en conversión',
    description:
      'Cabecera con banda de color de marca, tarjetas dinámicas con badges destacados y flujo de compra ultradirecto.',
    badge: 'Conversión',
    accentHex: '#EA580C',
    sectionNotes: {
      welcome: 'Cabecera teñida con el color de tu marca, buscador flotante elevado y bienvenida visual de alto impacto.',
      card: 'Card con foto protagonista, precio en pastilla resaltada y CTA vibrante de acceso inmediato.',
      detail: 'Detalle con acento de marca en cabecera, badges llamativos y botón de orden de alto contraste.',
      checkout: 'Cabecera de checkout con color de marca, resumen destacado y botón de confirmación prominente.',
    },
    highlights: ['Cabecera de marca', 'Badges vibrantes', 'Alta conversión'],
  },
];

export const CARTA_CATEGORY_STYLES: CartaCategoryStyleOption[] = [
  {
    id: 'chips-photo',
    name: 'Cápsulas con foto',
    description: 'Píldoras táctiles con miniatura circular del primer producto de cada categoría.',
    badge: 'Por defecto',
  },
  {
    id: 'underline',
    name: 'Pestañas con línea',
    description: 'Tabs minimalistas tipo editorial con indicador inferior activo de color de marca.',
    badge: 'Minimal',
  },
  {
    id: 'cards-mini',
    name: 'Tarjetas cuadradas',
    description: 'Mini tarjetas visuales con foto arriba y etiqueta centrada debajo.',
    badge: 'Visual',
  },
  {
    id: 'pills-solid',
    name: 'Píldoras compactas',
    description: 'Etiquetas rápidas sin imagen para mostrar más categorías a la vez en pantalla.',
    badge: 'Compacto',
  },
];

export interface CartaNoticePopupStyleOption {
  id: CartaNoticePopupStyle;
  name: string;
  description: string;
  badge: string;
}

export const CARTA_NOTICE_POPUP_STYLES: CartaNoticePopupStyleOption[] = [
  {
    id: 'modern',
    name: 'Moderno M3',
    description: 'Tarjeta redondeada con ícono tonal suave y botón pill de marca.',
    badge: 'Por defecto',
  },
  {
    id: 'editorial',
    name: 'Editorial Boutique',
    description: 'Marco nítido de alto contraste con línea de acento superior.',
    badge: 'Sobrio',
  },
  {
    id: 'vibrant',
    name: 'Impacto Marca',
    description: 'Cabecera sólida del color de tu marca y botón llamativo.',
    badge: 'Promo',
  },
  {
    id: 'glass',
    name: 'Cristal Translúcido',
    description: 'Efecto frost glass con desenfoque sutil y bordes luminosos.',
    badge: 'Elegante',
  },
  {
    id: 'banner-bottom',
    name: 'Hoja Inferior',
    description: 'Aviso flotante tipo app móvil que aparece en la parte inferior.',
    badge: 'Móvil',
  },
  {
    id: 'minimal',
    name: 'Minimalista Limpio',
    description: 'Diseño plano, amplio aire y lectura directa sin distracciones.',
    badge: 'Simple',
  },
];

export const DEFAULT_CARTA_NOTICE_POPUP: CartaNoticePopupConfig = {
  enabled: false,
  style: 'modern',
  contentType: 'both',
  title: 'Aviso importante',
  message: 'Hoy atendemos con delivery normal hasta las 11:00 pm. ¡Aprovecha nuestras promos!',
  imageUrl: '',
  ctaLabel: 'Entendido',
  ctaUrl: '',
  showOncePerSession: true,
};

export const DEFAULT_CARTA_CONFIG: CartaBuilderConfig = {
  preset: 'expressive',
  welcomeStyle: 'expressive',
  productCardStyle: 'expressive',
  productDetailStyle: 'expressive',
  checkoutStyle: 'expressive',
  categoryStyle: 'chips-photo',
  categoryOrder: [],
  showAllCategoryTab: true,
  noticePopup: DEFAULT_CARTA_NOTICE_POPUP,
};

function resolveNoticePopupStyle(value?: string): CartaNoticePopupStyle {
  if (
    value === 'modern' ||
    value === 'editorial' ||
    value === 'vibrant' ||
    value === 'glass' ||
    value === 'banner-bottom' ||
    value === 'minimal'
  ) {
    return value;
  }
  return 'modern';
}

function resolveNoticePopupContentType(value?: string): CartaNoticePopupContentType {
  if (value === 'text' || value === 'image' || value === 'both') {
    return value;
  }
  return 'both';
}

export function resolveCartaNoticePopup(
  raw?: Partial<CartaNoticePopupConfig> | null
): CartaNoticePopupConfig {
  return {
    enabled: Boolean(raw?.enabled),
    style: resolveNoticePopupStyle(raw?.style),
    contentType: resolveNoticePopupContentType(raw?.contentType),
    title: typeof raw?.title === 'string' ? raw.title : DEFAULT_CARTA_NOTICE_POPUP.title,
    message: typeof raw?.message === 'string' ? raw.message : DEFAULT_CARTA_NOTICE_POPUP.message,
    imageUrl: typeof raw?.imageUrl === 'string' ? raw.imageUrl : '',
    ctaLabel:
      typeof raw?.ctaLabel === 'string' && raw.ctaLabel.trim().length > 0
        ? raw.ctaLabel
        : DEFAULT_CARTA_NOTICE_POPUP.ctaLabel,
    ctaUrl: typeof raw?.ctaUrl === 'string' ? raw.ctaUrl : '',
    showOncePerSession: raw?.showOncePerSession !== false,
  };
}

function resolveSingleStyle(value?: string): CartaStyleId {
  if (value === 'expressive' || value === 'editorial' || value === 'vivid') {
    return value;
  }
  return 'expressive';
}

function resolveCategoryStyle(value?: string): CartaCategoryStyle {
  if (
    value === 'chips-photo' ||
    value === 'underline' ||
    value === 'cards-mini' ||
    value === 'pills-solid'
  ) {
    return value;
  }
  return 'chips-photo';
}

export function resolveCartaConfig(
  raw?: Partial<CartaBuilderConfig> | null
): CartaBuilderConfig {
  const preset = resolveSingleStyle(raw?.preset);
  return {
    preset,
    welcomeStyle: resolveSingleStyle(raw?.welcomeStyle ?? preset),
    productCardStyle: resolveSingleStyle(raw?.productCardStyle ?? preset),
    productDetailStyle: resolveSingleStyle(raw?.productDetailStyle ?? preset),
    checkoutStyle: resolveSingleStyle(raw?.checkoutStyle ?? preset),
    categoryStyle: resolveCategoryStyle(raw?.categoryStyle),
    categoryOrder: Array.isArray(raw?.categoryOrder)
      ? raw!.categoryOrder.filter((id): id is string => typeof id === 'string' && id.trim().length > 0)
      : [],
    showAllCategoryTab: raw?.showAllCategoryTab !== false,
    noticePopup: resolveCartaNoticePopup(raw?.noticePopup),
  };
}

export function sortCategoriesByCartaOrder<T extends { id: string }>(
  categories: T[],
  order: string[]
): T[] {
  if (!order || order.length === 0) return categories;
  const rank = new Map<string, number>();
  order.forEach((id, index) => {
    rank.set(id, index);
  });
  return [...categories].sort((a, b) => {
    const ra = rank.has(a.id) ? rank.get(a.id)! : Number.MAX_SAFE_INTEGER;
    const rb = rank.has(b.id) ? rank.get(b.id)! : Number.MAX_SAFE_INTEGER;
    if (ra !== rb) return ra - rb;
    return 0;
  });
}

export function loadStoredProductCategories(): ProductCategoryItem[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = localStorage.getItem('kh_product_categories_v1');
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed)) {
      return parsed.filter(
        (item): item is ProductCategoryItem =>
          Boolean(item && typeof item === 'object' && typeof item.id === 'string')
      );
    }
  } catch {
    // ignore storage errors
  }
  return [];
}

export function hasCustomCategoryIconDesign(cat?: Partial<ProductCategoryItem> | null): boolean {
  if (!cat) return false;
  if (cat.iconType === 'svg' && Boolean(cat.iconSvg?.trim())) return true;
  if (cat.iconType === 'image' && Boolean(cat.iconImageUrl?.trim())) return true;
  if (cat.iconType === 'emoji' && Boolean(cat.icon?.trim())) return true;
  if (!cat.iconType && Boolean(cat.icon?.trim())) return true;
  return false;
}
