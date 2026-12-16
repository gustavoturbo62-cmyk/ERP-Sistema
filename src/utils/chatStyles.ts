import { ChatStyle } from '../types/settings';

export interface ChatStyleOption {
  id: ChatStyle;
  name: string;
  tagline: string;
  description: string;
  badge: string;
  accentHex: string;
  highlights: string[];
}

export const CHAT_STYLE_OPTIONS: ChatStyleOption[] = [
  {
    id: 'ios',
    name: 'iOS',
    tagline: 'Estilo iMessage minimalista',
    description:
      'Burbujas azul cristalino, cabecera y barra inferior translúcidas con desenfoque y tipografía limpia sobre lienzo puro.',
    badge: 'Apple UI',
    accentHex: '#007AFF',
    highlights: ['Burbujas #007AFF', 'Barras translúcidas', 'Recibo de lectura sutil'],
  },
  {
    id: 'whatsapp',
    name: 'WhatsApp',
    tagline: 'Clásico con tapiz y doble check',
    description:
      'Fondo cálido con trama sutil, burbujas verde menta con hora integrada, doble check azul y barra de redacción familiar.',
    badge: 'Popular',
    accentHex: '#25D366',
    highlights: ['Fondo arena / oscuro WA', 'Doble check azul', 'Botón circular verde'],
  },
  {
    id: 'modern',
    name: 'Moderno SaaS',
    tagline: 'Editorial adaptable a tu marca',
    description:
      'Superficie neutra de alto contraste con burbujas salientes pintadas con el color principal de tu sistema y tarjetas limpias.',
    badge: 'Marca ERP',
    accentHex: '#6366F1',
    highlights: ['Usa tu color de marca', 'Bordes definidos', 'Compositor flotante'],
  },
  {
    id: 'telegram',
    name: 'Telegram',
    tagline: 'Aéreo, rápido y con tapiz celeste',
    description:
      'Burbujas azul cielo / menta suave con hora integrada, fondo texturizado ligero y sensación ultrarrápida para atención continua.',
    badge: 'Ultra fluido',
    accentHex: '#2AABEE',
    highlights: ['Tapiz celeste / noche TG', 'Doble check celeste', 'Burbujas suaves'],
  },
  {
    id: 'messenger',
    name: 'Messenger',
    tagline: 'Gradiente vibrante azul-violeta',
    description:
      'Lienzo limpio de alto contraste con burbujas salientes en degradado eléctrico azul a violeta y geometría tipo píldora.',
    badge: 'Gradiente',
    accentHex: '#0099FF',
    highlights: ['Gradiente azul-violeta', 'Burbujas píldora', 'Lienzo ultra limpio'],
  },
  {
    id: 'slack',
    name: 'Workspace',
    tagline: 'Estructura editorial tipo Slack / Linear',
    description:
      'Mensajes en tarjetas estructuradas con acento lateral, marcas de tiempo monoespaciadas y máxima legibilidad para soporte pro.',
    badge: 'Editorial Pro',
    accentHex: '#4A154B',
    highlights: ['Tarjetas con borde guía', 'Hora monoespaciada', 'Lectura corporativa'],
  },
];

export const WHATSAPP_PATTERN_LIGHT =
  'radial-gradient(rgba(17, 24, 39, 0.045) 1px, transparent 1px), radial-gradient(rgba(17, 24, 39, 0.03) 1px, transparent 1px)';

export const WHATSAPP_PATTERN_DARK =
  'radial-gradient(rgba(255, 255, 255, 0.045) 1px, transparent 1px), radial-gradient(rgba(255, 255, 255, 0.025) 1px, transparent 1px)';

export const TELEGRAM_PATTERN_LIGHT =
  'radial-gradient(rgba(42, 171, 238, 0.11) 1.2px, transparent 1.2px), radial-gradient(rgba(16, 185, 129, 0.07) 1.2px, transparent 1.2px)';

export const TELEGRAM_PATTERN_DARK =
  'radial-gradient(rgba(96, 165, 250, 0.08) 1.2px, transparent 1.2px), radial-gradient(rgba(42, 171, 238, 0.05) 1.2px, transparent 1.2px)';

export const MESSENGER_GRADIENT = 'linear-gradient(135deg, #0099FF 0%, #7C3AED 55%, #A033FF 100%)';

export function resolveChatStyle(style?: ChatStyle): ChatStyle {
  if (
    style === 'ios' ||
    style === 'whatsapp' ||
    style === 'modern' ||
    style === 'telegram' ||
    style === 'messenger' ||
    style === 'slack'
  ) {
    return style;
  }
  return 'whatsapp';
}

export function getChatStyleAccent(style: ChatStyle, primaryColor: string): string {
  switch (style) {
    case 'ios':
      return '#007AFF';
    case 'whatsapp':
      return '#25D366';
    case 'telegram':
      return '#2AABEE';
    case 'messenger':
      return '#0099FF';
    case 'slack':
      return '#4A154B';
    case 'modern':
    default:
      return primaryColor;
  }
}
