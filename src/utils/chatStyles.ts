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
];

export const WHATSAPP_PATTERN_LIGHT =
  'radial-gradient(rgba(17, 24, 39, 0.045) 1px, transparent 1px), radial-gradient(rgba(17, 24, 39, 0.03) 1px, transparent 1px)';

export const WHATSAPP_PATTERN_DARK =
  'radial-gradient(rgba(255, 255, 255, 0.045) 1px, transparent 1px), radial-gradient(rgba(255, 255, 255, 0.025) 1px, transparent 1px)';

export function resolveChatStyle(style?: ChatStyle): ChatStyle {
  if (style === 'ios' || style === 'whatsapp' || style === 'modern') {
    return style;
  }
  return 'whatsapp';
}
