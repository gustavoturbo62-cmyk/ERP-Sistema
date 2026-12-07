import type { ModalStyle } from './settings';

export type KioskMediaMode = 'slider' | 'video' | 'catalog';

export type KioskSlideType = 'image' | 'video';

export type KioskThemeMode = 'system' | 'light' | 'dark';

export type KioskCardDensity = 'compact' | 'comfortable' | 'large';

export type KioskSliderTransition = 'fade' | 'slide';

export interface KioskMediaSlide {
  id: string;
  type: KioskSlideType;
  url: string;
  posterUrl?: string;
  badge?: string;
  title?: string;
  subtitle?: string;
  enabled: boolean;
}

export interface KioskBuilderConfig {
  // 1. Pantalla de Inicio (Attract & Media)
  mediaMode: KioskMediaMode;
  slides: KioskMediaSlide[];
  sliderIntervalSec: number;
  sliderTransition: KioskSliderTransition;
  showSliderIndicators: boolean;
  showSliderArrows: boolean;
  overlayOpacity: number; // 0 - 85
  muteVideos: boolean;

  // Textos de bienvenida y modos de consumo
  eyebrowText: string;
  headlineText: string;
  promptText: string;
  enableSalonMode: boolean;
  salonLabel: string;
  salonSubtitle: string;
  enableTakeawayMode: boolean;
  takeawayLabel: string;
  takeawaySubtitle: string;

  // 2. Estilo del Sistema y Modales
  themeMode: KioskThemeMode;
  useSystemBrandColor: boolean;
  customAccentColor: string;
  modalStyleOverride: 'system' | ModalStyle;
  cardDensity: KioskCardDensity;
  totemColumns: 1 | 2;
  roundedStyle: 'sharp' | 'balanced' | 'pill';

  // 3. Catálogo, Checkout y UX
  catalogTitle: string;
  showSearchBar: boolean;
  showProductDescriptions: boolean;
  showProductBadges: boolean;
  showUpsellInCheckout: boolean;
  enableOrderBot: boolean;
  allowInvoiceSelection: boolean;
  inactivityLimitSec: number;
  ticketResetSec: number;
}

export interface KioskConfigStore {
  version: 1;
  global: KioskBuilderConfig;
  byTenant: Record<string, KioskBuilderConfig>;
  updatedAt: string;
}

export const KIOSK_PRESET_VIDEOS: { label: string; url: string; posterUrl: string }[] = [
  {
    label: 'Pizza al horno de leña',
    url: 'https://assets.mixkit.co/videos/preview/mixkit-chef-putting-pizza-in-the-oven-43250-large.mp4',
    posterUrl: 'https://images.unsplash.com/photo-1628840042765-356cda07504e?auto=format&fit=crop&w=1000&q=80',
  },
  {
    label: 'Queso derretido sobre masa',
    url: 'https://assets.mixkit.co/videos/preview/mixkit-putting-cheese-on-a-pizza-dough-43254-large.mp4',
    posterUrl: 'https://images.unsplash.com/photo-1513104890138-7c749659a591?auto=format&fit=crop&w=1000&q=80',
  },
  {
    label: 'Pizza recién salida del horno',
    url: 'https://assets.mixkit.co/videos/preview/mixkit-fresh-pizza-out-of-the-oven-43251-large.mp4',
    posterUrl: 'https://images.unsplash.com/photo-1565299624946-b28f40a0ae38?auto=format&fit=crop&w=1000&q=80',
  },
];

export const DEFAULT_KIOSK_SLIDES: KioskMediaSlide[] = [
  {
    id: 'slide-video-1',
    type: 'video',
    url: KIOSK_PRESET_VIDEOS[0].url,
    posterUrl: KIOSK_PRESET_VIDEOS[0].posterUrl,
    badge: 'RECIÉN HORNEADA',
    title: 'Pizzas artesanales en minutos',
    subtitle: 'Masa fresca fermentada y queso 100% mozzarella',
    enabled: true,
  },
  {
    id: 'slide-img-2',
    type: 'image',
    url: 'https://images.unsplash.com/photo-1513104890138-7c749659a591?auto=format&fit=crop&w=1080&q=85',
    badge: 'PROMO DEL DÍA',
    title: 'Combina 2 sabores en Mitad y Mitad',
    subtitle: 'Arma tu pizza favorita sin hacer fila',
    enabled: true,
  },
  {
    id: 'slide-img-3',
    type: 'image',
    url: 'https://images.unsplash.com/photo-1565299624946-b28f40a0ae38?auto=format&fit=crop&w=1080&q=85',
    badge: 'PAGO RÁPIDO',
    title: 'Paga con Tarjeta o Yape QR',
    subtitle: 'Tu pedido entra directo al horno al confirmar',
    enabled: true,
  },
];

export const DEFAULT_KIOSK_BUILDER_CONFIG: KioskBuilderConfig = {
  mediaMode: 'slider',
  slides: DEFAULT_KIOSK_SLIDES,
  sliderIntervalSec: 6,
  sliderTransition: 'fade',
  showSliderIndicators: true,
  showSliderArrows: false,
  overlayOpacity: 55,
  muteVideos: true,

  eyebrowText: 'AUTOSERVICIO EXPRESS',
  headlineText: '',
  promptText: 'Toca una opción para empezar tu pedido',
  enableSalonMode: true,
  salonLabel: 'COMER AQUÍ',
  salonSubtitle: 'En bandeja para salón',
  enableTakeawayMode: true,
  takeawayLabel: 'PARA LLEVAR',
  takeawaySubtitle: 'Empaque térmico sellado',

  themeMode: 'system',
  useSystemBrandColor: true,
  customAccentColor: '#ea580c',
  modalStyleOverride: 'system',
  cardDensity: 'comfortable',
  totemColumns: 2,
  roundedStyle: 'balanced',

  catalogTitle: 'Arma tu pedido',
  showSearchBar: true,
  showProductDescriptions: true,
  showProductBadges: true,
  showUpsellInCheckout: true,
  enableOrderBot: false,
  allowInvoiceSelection: true,
  inactivityLimitSec: 120,
  ticketResetSec: 20,
};
