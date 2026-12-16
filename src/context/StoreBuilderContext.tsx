import React, { createContext, useContext, useState, useEffect, useMemo, useRef } from 'react';
import {
  StoreTemplate,
  StoreBlock,
  StoreBlockType,
  BuilderViewport,
  SliderBlockConfig,
  CategoriesBlockConfig,
  ProductGridBlockConfig,
  SearchBarBlockConfig,
  PromoStripBlockConfig,
  TextBlockConfig,
  ParagraphBlockConfig,
  VideoBlockConfig,
  ImageBlockConfig,
  ButtonBlockConfig,
  ColumnsBlockConfig,
  SpacerBlockConfig,
  FaqBlockConfig,
  CountdownBlockConfig,
  LeadFormBlockConfig,
  StoriesBlockConfig,
  CustomPage,
  StoreHeaderTemplate,
  StoreHeaderSource,
  StoreHeaderVariant,
  StoreHeaderConfig,
  HeaderRowId,
  HeaderZoneId,
  HeaderRowConfig,
  HeaderMobileDrawerConfig,
  HeaderWidget,
  HeaderWidgetType,
  StoreFooterTemplate,
  StoreFooterSource,
  StoreFooterVariant,
  StoreFooterConfig,
  FooterBandId,
  FooterColumnId,
  FooterBandConfig,
  FooterWidget,
  FooterWidgetType,
  getOptimalContrastHex,
  toProductSlug,
} from '../types/storeBuilder';
import {
  FACTORY_HEADER_TEMPLATES,
  createDefaultHeaderWidget,
  convertPresetToHeaderTemplate,
} from '../utils/headerBuilderDefaults';
import {
  FACTORY_FOOTER_TEMPLATES,
  createDefaultFooterWidget,
  convertPresetToFooterTemplate,
} from '../utils/footerBuilderDefaults';
import { useSettings } from './SettingsContext';
import { forcePersistKeyToServer } from '../utils/diskPersistence';

const BUILDER_STORAGE_KEY = 'kh_store_builder_v2';

export function createDefaultBlock(type: StoreBlockType): StoreBlock {
  const uid = `${type}-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`;

  if (type === 'slider') {
    const block: SliderBlockConfig = {
      type: 'slider',
      id: uid,
      title: '',
      onlyMobile: false,
      onlyTablet: false,
      onlyDesktop: false,
      heightMobile: 250,
      heightTablet: 330,
      heightDesktop: 400,
      widthMobile: '100%',
      widthTablet: '100%',
      widthDesktop: '100%',
      autoplay: true,
      autoplaySpeedSec: 5,
      showArrows: true,
      showDots: true,
      borderRadiusPx: 20,
      slides: [
        {
          id: `sld-${Date.now()}-1`,
          badge: '✨ Pizzas Artesanales de Verdad',
          headline: 'Masa Madre, Borde Relleno & Hot Honey Artesanal',
          subheadline:
            'Personaliza cada ingrediente, selecciona el tamaño ideal y recibe tu pizza recién salida del horno en minutos.',
          ctaLabel: 'Pedir Pepperoni Hot Honey',
          overlayOpacity: 60,
          imageDesktop:
            'https://images.unsplash.com/photo-1628840042765-356cda07504e?auto=format&fit=crop&w=1400&q=80',
          imageTablet:
            'https://images.unsplash.com/photo-1628840042765-356cda07504e?auto=format&fit=crop&w=1000&q=80',
          imageMobile:
            'https://images.unsplash.com/photo-1628840042765-356cda07504e?auto=format&fit=crop&w=700&q=80',
          actionType: 'product',
          productId: 'prod-pepperoni-honey',
        },
        {
          id: `sld-${Date.now()}-2`,
          badge: '🔥 Súper Ahorro Familiar',
          headline: 'Combo Pareja Especial con Pan al Ajo & Bebida 1.5L',
          subheadline: 'Ideal para compartir hoy mismo con despacho express desde nuestro horno de piedra.',
          ctaLabel: 'Ver Combo Especial',
          overlayOpacity: 58,
          imageDesktop:
            'https://images.unsplash.com/photo-1513104890138-7c749659a591?auto=format&fit=crop&w=1400&q=80',
          imageTablet:
            'https://images.unsplash.com/photo-1513104890138-7c749659a591?auto=format&fit=crop&w=1000&q=80',
          imageMobile:
            'https://images.unsplash.com/photo-1513104890138-7c749659a591?auto=format&fit=crop&w=700&q=80',
          actionType: 'product',
          productId: 'prod-combo-pareja',
        },
      ],
      advanced: {
        paddingTop: 4,
        paddingBottom: 8,
        marginBottom: 8,
        animation: 'fade-in',
      },
    };
    return block;
  }

  if (type === 'categories') {
    const block: CategoriesBlockConfig = {
      type: 'categories',
      id: uid,
      title: '',
      onlyMobile: false,
      onlyTablet: false,
      onlyDesktop: false,
      style: 'pills',
      hiddenCategories: [],
      showCount: true,
      gapPx: 12,
      columnsMobile: 'auto',
      columnsTablet: 'auto',
      columnsDesktop: 'auto',
      advanced: {
        paddingTop: 4,
        paddingBottom: 4,
        marginBottom: 8,
        animation: 'none',
      },
    };
    return block;
  }

  if (type === 'product_grid') {
    const block: ProductGridBlockConfig = {
      type: 'product_grid',
      id: uid,
      title: 'Nuestro Menú Artesanal',
      onlyMobile: false,
      onlyTablet: false,
      onlyDesktop: false,
      cardStyle: 'elegante',
      columnsMobile: 1,
      columnsTablet: 2,
      columnsDesktop: 3,
      categoryFilter: 'active_sync',
      manualIds: '',
      maxInitialProducts: 10,
      enableLoadMore: true,
      horizontalCarousel: false,
      bleedImages: true,
      squareImage: false,
      imageFit: 'cover',
      quickViewButton: true,
      showPrice: true,
      showStock: false,
      showDescription: true,
      showVariants: true,
      gapPx: 20,
      advanced: {
        paddingTop: 4,
        paddingBottom: 12,
        marginBottom: 12,
        animation: 'slide-up',
      },
    };
    return block;
  }

  if (type === 'search_bar') {
    const block: SearchBarBlockConfig = {
      type: 'search_bar',
      id: uid,
      title: '',
      onlyMobile: false,
      onlyTablet: false,
      onlyDesktop: false,
      placeholder: 'Buscar por nombre, ingredientes o categoría...',
      visualStyle: 'modern',
      advanced: {
        paddingTop: 0,
        paddingBottom: 4,
        marginBottom: 4,
        animation: 'none',
      },
    };
    return block;
  }

  if (type === 'text') {
    const block: TextBlockConfig = {
      type: 'text',
      id: uid,
      onlyMobile: false,
      onlyTablet: false,
      onlyDesktop: false,
      eyebrow: 'DESTACADO',
      text: 'Título Personalizable para tu Página',
      tag: 'h2',
      fontSizeMobile: 22,
      fontSizeTablet: 28,
      fontSizeDesktop: 34,
      alignMobile: 'left',
      alignTablet: 'left',
      alignDesktop: 'left',
      maxWidthMobile: '100%',
      maxWidthTablet: '100%',
      maxWidthDesktop: '100%',
      fontWeight: 800,
      letterSpacing: 'tight',
      lineHeight: 'tight',
      textColor: '',
      bgColor: '',
      borderColor: '',
      borderWidth: 0,
      borderRadiusPx: 14,
      paddingX: 0,
      paddingY: 4,
      accentPosition: 'none',
      accentColor: '',
      advanced: {
        paddingTop: 6,
        paddingBottom: 6,
        marginBottom: 8,
        animation: 'fade-in',
      },
    };
    return block;
  }

  if (type === 'paragraph') {
    const block: ParagraphBlockConfig = {
      type: 'paragraph',
      id: uid,
      onlyMobile: false,
      onlyTablet: false,
      onlyDesktop: false,
      leadText: '',
      text: 'Escribe aquí tu contenido editorial, historia de marca, condiciones de una promoción o detalles especiales. Puedes ajustar tamaño, alineación, ancho máximo, colores y bordes para cada pantalla.',
      fontSizeMobile: 14,
      fontSizeTablet: 15,
      fontSizeDesktop: 16,
      alignMobile: 'left',
      alignTablet: 'left',
      alignDesktop: 'left',
      maxWidthMobile: '100%',
      maxWidthTablet: '100%',
      maxWidthDesktop: '85%',
      fontWeight: 400,
      lineHeight: 'relaxed',
      textColor: '',
      bgColor: '',
      borderColor: '',
      borderWidth: 0,
      borderRadiusPx: 14,
      paddingX: 0,
      paddingY: 4,
      leftBorderAccent: false,
      accentColor: '',
      advanced: {
        paddingTop: 4,
        paddingBottom: 8,
        marginBottom: 8,
        animation: 'none',
      },
    };
    return block;
  }

  if (type === 'video') {
    const block: VideoBlockConfig = {
      type: 'video',
      id: uid,
      onlyMobile: false,
      onlyTablet: false,
      onlyDesktop: false,
      title: '',
      videoUrl: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ',
      posterUrl: '',
      caption: '',
      aspectRatio: '16:9',
      autoplay: false,
      muted: false,
      loop: false,
      controls: true,
      widthMobile: '100%',
      widthTablet: '100%',
      widthDesktop: '100%',
      heightMobile: 0,
      heightTablet: 0,
      heightDesktop: 0,
      alignMobile: 'center',
      alignTablet: 'center',
      alignDesktop: 'center',
      borderRadiusPx: 18,
      borderColor: '',
      borderWidth: 0,
      shadow: 'md',
      advanced: {
        paddingTop: 6,
        paddingBottom: 10,
        marginBottom: 10,
        animation: 'fade-in',
      },
    };
    return block;
  }

  if (type === 'image') {
    const block: ImageBlockConfig = {
      type: 'image',
      id: uid,
      onlyMobile: false,
      onlyTablet: false,
      onlyDesktop: false,
      src: 'https://images.unsplash.com/photo-1513104890138-7c749659a591?auto=format&fit=crop&w=1200&q=80',
      srcTablet: '',
      srcMobile: '',
      alt: 'Imagen promocional Gastro Restaurante',
      caption: '',
      actionType: 'none',
      linkUrl: '',
      productId: '',
      openInNewTab: false,
      widthMobile: '100%',
      widthTablet: '100%',
      widthDesktop: '100%',
      heightMobile: 0,
      heightTablet: 0,
      heightDesktop: 0,
      alignMobile: 'center',
      alignTablet: 'center',
      alignDesktop: 'center',
      objectFit: 'cover',
      aspectRatio: '16:9',
      borderRadiusPx: 18,
      borderColor: '',
      borderWidth: 0,
      shadow: 'sm',
      advanced: {
        paddingTop: 6,
        paddingBottom: 10,
        marginBottom: 10,
        animation: 'fade-in',
      },
    };
    return block;
  }

  if (type === 'button') {
    const block: ButtonBlockConfig = {
      type: 'button',
      id: uid,
      onlyMobile: false,
      onlyTablet: false,
      onlyDesktop: false,
      label: 'Ordenar Ahora',
      sublabel: '',
      icon: 'arrow',
      actionType: 'url',
      linkUrl: '/',
      productId: '',
      whatsappNumber: '',
      whatsappMessage: 'Hola, quiero hacer un pedido',
      openInNewTab: false,
      alignMobile: 'full',
      alignTablet: 'left',
      alignDesktop: 'left',
      sizeMobile: 'md',
      sizeTablet: 'md',
      sizeDesktop: 'lg',
      variant: 'solid',
      bgColor: '',
      textColor: '',
      borderColor: '',
      borderRadiusPx: 14,
      fontWeight: 700,
      shadow: 'sm',
      advanced: {
        paddingTop: 6,
        paddingBottom: 8,
        marginBottom: 8,
        animation: 'none',
      },
    };
    return block;
  }

  if (type === 'columns') {
    const tId = Date.now();
    const block: ColumnsBlockConfig = {
      type: 'columns',
      id: uid,
      onlyMobile: false,
      onlyTablet: false,
      onlyDesktop: false,
      title: '',
      columnsMobile: 1,
      columnsTablet: 2,
      columnsDesktop: 2,
      gapPx: 20,
      verticalAlign: 'center',
      bgColor: '',
      borderColor: '',
      borderWidth: 0,
      borderRadiusPx: 18,
      paddingPx: 0,
      columns: [
        {
          id: `col-${tId}-1`,
          blocks: [createDefaultBlock('image')],
        },
        {
          id: `col-${tId}-2`,
          blocks: [createDefaultBlock('text'), createDefaultBlock('paragraph'), createDefaultBlock('button')],
        },
      ],
      advanced: {
        paddingTop: 8,
        paddingBottom: 8,
        marginBottom: 12,
        animation: 'fade-in',
      },
    };
    return block;
  }

  if (type === 'spacer') {
    const block: SpacerBlockConfig = {
      type: 'spacer',
      id: uid,
      onlyMobile: false,
      onlyTablet: false,
      onlyDesktop: false,
      heightMobile: 16,
      heightTablet: 24,
      heightDesktop: 32,
      showDivider: true,
      dividerColor: '',
      dividerStyle: 'solid',
      dividerThickness: 1,
      dividerWidth: '100%',
      advanced: {
        paddingTop: 0,
        paddingBottom: 0,
        marginBottom: 4,
        animation: 'none',
      },
    };
    return block;
  }

  if (type === 'faq') {
    const tId = Date.now();
    const block: FaqBlockConfig = {
      type: 'faq',
      id: uid,
      onlyMobile: false,
      onlyTablet: false,
      onlyDesktop: false,
      title: 'Preguntas Frecuentes',
      subtitle: 'Resolvemos tus dudas al instante',
      allowMultipleOpen: false,
      accentColor: '',
      borderRadiusPx: 16,
      items: [
        {
          id: `faq-${tId}-1`,
          question: '¿Cuál es el tiempo promedio de delivery?',
          answer: 'Entregamos en 30 a 40 minutos en nuestras zonas de cobertura activas.',
        },
        {
          id: `faq-${tId}-2`,
          question: '¿Qué métodos de pago aceptan?',
          answer: 'Aceptamos VISA, Mastercard, Yape, Plin y pago en efectivo contra entrega.',
        },
      ],
      advanced: {
        paddingTop: 8,
        paddingBottom: 8,
        marginBottom: 12,
        animation: 'fade-in',
      },
    };
    return block;
  }

  if (type === 'countdown') {
    const target = new Date(Date.now() + 3 * 24 * 60 * 60 * 1000);
    const block: CountdownBlockConfig = {
      type: 'countdown',
      id: uid,
      onlyMobile: false,
      onlyTablet: false,
      onlyDesktop: false,
      title: '¡Oferta por Tiempo Limitado!',
      subtitle: 'Aprovecha este beneficio antes de que termine el reloj.',
      targetDateIso: target.toISOString().slice(0, 16),
      expiredText: 'Esta promoción ha finalizado',
      ctaLabel: 'Pedir Ahora',
      ctaUrl: '/',
      bgColor: '',
      textColor: '',
      accentColor: '',
      borderRadiusPx: 20,
      alignMobile: 'center',
      alignTablet: 'center',
      alignDesktop: 'center',
      advanced: {
        paddingTop: 8,
        paddingBottom: 8,
        marginBottom: 12,
        animation: 'fade-in',
      },
    };
    return block;
  }

  if (type === 'lead_form') {
    const block: LeadFormBlockConfig = {
      type: 'lead_form',
      id: uid,
      onlyMobile: false,
      onlyTablet: false,
      onlyDesktop: false,
      title: 'Solicita Información o Catering',
      subtitle: 'Déjanos tus datos y te contactamos por WhatsApp en minutos.',
      submitLabel: 'Enviar Solicitud',
      successMessage: '¡Gracias! Recibimos tus datos correctamente y te contactaremos pronto.',
      showEmail: true,
      showMessage: true,
      bgColor: '',
      accentColor: '',
      borderRadiusPx: 20,
      advanced: {
        paddingTop: 8,
        paddingBottom: 8,
        marginBottom: 12,
        animation: 'fade-in',
      },
    };
    return block;
  }

  if (type === 'stories') {
    const block: StoriesBlockConfig = {
      type: 'stories',
      id: uid,
      onlyMobile: false,
      onlyTablet: false,
      onlyDesktop: false,
      title: 'Historias & Promos del Día',
      subtitle: 'Toca una historia para ver las novedades y promociones activas',
      visualStyle: 'instagram',
      avatarSizeMobile: 'md',
      avatarSizeTablet: 'md',
      avatarSizeDesktop: 'md',
      alignMobile: 'left',
      alignTablet: 'left',
      alignDesktop: 'left',
      showLabels: true,
      showTimestamp: true,
      showCountBadge: true,
      ringThicknessPx: 3,
      customRingColor: '',
      bgColor: '',
      textColor: '',
      borderRadiusPx: 20,
      autoplaySeconds: 5,
      stories: [
        {
          id: `${uid}-st-1`,
          name: 'Horno 430°C',
          avatarUrl:
            'https://images.unsplash.com/photo-1513104890138-7c749659a591?auto=format&fit=crop&w=400&q=80',
          badgeText: 'NUEVO',
          timestampLabel: 'Hace 15 min',
          isHighlight: false,
          slides: [
            {
              id: `${uid}-st-1-s1`,
              mediaType: 'image',
              imageUrl:
                'https://images.unsplash.com/photo-1513104890138-7c749659a591?auto=format&fit=crop&w=900&q=85',
              headline: 'Masa fermentada 48 horas',
              caption: 'Recién salida de nuestro horno de leña con bordes crujientes.',
              durationSec: 5,
              ctaLabel: 'Ver Promo',
              actionType: 'product',
              productId: 'prod-combo-pareja',
            },
            {
              id: `${uid}-st-1-s2`,
              mediaType: 'text',
              headline: '🔥 2x1 en Pizzas Clásicas',
              caption: 'Válido hoy de 6:00 PM a 9:00 PM en delivery y recojo en tienda.',
              bgGradient: 'linear-gradient(135deg, #f43f5e 0%, #f59e0b 100%)',
              durationSec: 5,
              ctaLabel: 'Pedir ahora',
              actionType: 'none',
            },
          ],
        },
        {
          id: `${uid}-st-2`,
          name: 'Combos 2x1',
          avatarUrl:
            'https://images.unsplash.com/photo-1565299624946-b28f40a0ae38?auto=format&fit=crop&w=400&q=80',
          badgeText: '2x1',
          timestampLabel: 'Hace 1 h',
          isHighlight: true,
          slides: [
            {
              id: `${uid}-st-2-s1`,
              mediaType: 'image',
              imageUrl:
                'https://images.unsplash.com/photo-1565299624946-b28f40a0ae38?auto=format&fit=crop&w=900&q=85',
              headline: 'Combo Pareja Especial',
              caption: 'Pizza grande artesanal + 2 bebidas heladas + pan al ajo.',
              durationSec: 5,
              ctaLabel: 'Ver Combo',
              actionType: 'product',
              productId: 'prod-combo-pareja',
            },
          ],
        },
        {
          id: `${uid}-st-3`,
          name: 'Delivery Express',
          avatarUrl:
            'https://images.unsplash.com/photo-1590947132387-155cc02f3212?auto=format&fit=crop&w=400&q=80',
          badgeText: '',
          timestampLabel: 'Hace 2 h',
          isHighlight: false,
          slides: [
            {
              id: `${uid}-st-3-s1`,
              mediaType: 'image',
              imageUrl:
                'https://images.unsplash.com/photo-1590947132387-155cc02f3212?auto=format&fit=crop&w=900&q=85',
              headline: 'Envío gratis desde S/ 85',
              caption: 'Llegamos en 25-35 minutos con bolsa térmica sellada.',
              durationSec: 5,
              ctaLabel: 'Escribir por WhatsApp',
              actionType: 'whatsapp',
              whatsappMessage: 'Hola, quiero consultar la cobertura de delivery gratis.',
            },
          ],
        },
        {
          id: `${uid}-st-4`,
          name: 'Postres',
          avatarUrl:
            'https://images.unsplash.com/photo-1551024601-bec78aea704b?auto=format&fit=crop&w=400&q=80',
          badgeText: 'DULCE',
          timestampLabel: 'Hoy',
          isHighlight: false,
          slides: [
            {
              id: `${uid}-st-4-s1`,
              mediaType: 'image',
              imageUrl:
                'https://images.unsplash.com/photo-1551024601-bec78aea704b?auto=format&fit=crop&w=900&q=85',
              headline: 'Tiramisú & Calzone Nutella',
              caption: 'El cierre perfecto para tu pedido nocturno.',
              durationSec: 5,
              ctaLabel: '',
              actionType: 'none',
            },
          ],
        },
        {
          id: `${uid}-st-5`,
          name: 'En Vivo',
          avatarUrl:
            'https://images.unsplash.com/photo-1574071318508-1cdbab80d002?auto=format&fit=crop&w=400&q=80',
          badgeText: 'LIVE',
          timestampLabel: 'Ahora',
          isHighlight: false,
          slides: [
            {
              id: `${uid}-st-5-s1`,
              mediaType: 'image',
              imageUrl:
                'https://images.unsplash.com/photo-1574071318508-1cdbab80d002?auto=format&fit=crop&w=900&q=85',
              headline: 'Cocina abierta toda la noche',
              caption: 'Preparando cada orden al instante con ingredientes frescos.',
              durationSec: 5,
              ctaLabel: '',
              actionType: 'none',
            },
          ],
        },
      ],
      advanced: {
        paddingTop: 8,
        paddingBottom: 8,
        marginBottom: 12,
        animation: 'fade-in',
      },
    };
    return block;
  }

  const promo: PromoStripBlockConfig = {
    type: 'promo_strip',
    id: uid,
    onlyMobile: false,
    onlyTablet: false,
    onlyDesktop: false,
    badgeText: 'HORNO DE LEÑA 430°C',
    title: '¡Delivery Gratis en pedidos mayores a S/ 85.00!',
    subtitle: 'Masa fermentada 48 horas e ingredientes importados frescos en cada porción.',
    ctaLabel: 'Aprovechar Promo',
    actionType: 'product',
    productId: 'prod-combo-pareja',
    bgTone: 'amber',
    advanced: {
      paddingTop: 4,
      paddingBottom: 4,
      marginBottom: 8,
      animation: 'fade-in',
    },
  };
  return promo;
}

export const FACTORY_TEMPLATES: StoreTemplate[] = [
  {
    id: 'tpl-artesanal-dark',
    name: 'Brasas Nocturnas (Dark)',
    tagline: 'Estilo gourmet oscuro carbón y ámbar con Header y Footer dedicados, Slider Cinema, Carrusel Destacado y Carta Elegante.',
    previewBadge: 'Predeterminada 🔥',
    themeMode: 'dark',
    footerTheme: 'dark',
    pageBgColor: '#09090d',
    headerSource: 'preset',
    headerVariant: 'brasas_nocturnas',
    footerSource: 'preset',
    footerVariant: 'brasas_nocturnas',
    pdpVariant: 'brasas_nocturnas',
    accentColor: '#f59e0b',
    buttonColor: '#f59e0b',
    buttonTextColor: '#09090b',
    autoButtonContrast: false,
    showHeaderCartButton: true,
    blocks: [
      {
        type: 'promo_strip',
        id: 'blk-dark-strip',
        onlyMobile: false,
        onlyTablet: false,
        onlyDesktop: false,
        badgeText: 'HORNO DE LEÑA 430°C',
        title: 'Delivery gratis en pedidos desde S/ 85.00 · Masa madre fermentada 48h',
        subtitle: 'Pide directo sin comisiones y acumula puntos en cada compra.',
        ctaLabel: 'Ver Combo',
        actionType: 'product',
        productId: 'prod-combo-pareja',
        bgTone: 'dark',
        visualStyle: 'compact_bar',
        advanced: { paddingTop: 0, paddingBottom: 0, marginBottom: 8, animation: 'fade-in' },
      },
      {
        type: 'slider',
        id: 'blk-dark-slider',
        title: '',
        visualStyle: 'cinema',
        onlyMobile: false,
        onlyTablet: false,
        onlyDesktop: false,
        heightMobile: 250,
        heightTablet: 340,
        heightDesktop: 400,
        widthMobile: '100%',
        widthTablet: '100%',
        widthDesktop: '100%',
        autoplay: true,
        autoplaySpeedSec: 5,
        showArrows: true,
        showDots: true,
        borderRadiusPx: 22,
        slides: [
          {
            id: 's-dark-1',
            badge: 'MASA MADRE 48H',
            headline: 'Masa Madre, Borde Relleno & Hot Honey Artesanal',
            subheadline:
              'Personaliza cada ingrediente, selecciona el tamaño ideal y recibe tu pizza recién salida del horno en minutos.',
            ctaLabel: 'Ordenar Hot Honey',
            overlayOpacity: 58,
            imageDesktop:
              'https://images.unsplash.com/photo-1628840042765-356cda07504e?auto=format&fit=crop&w=1400&q=80',
            imageTablet:
              'https://images.unsplash.com/photo-1628840042765-356cda07504e?auto=format&fit=crop&w=1000&q=80',
            imageMobile:
              'https://images.unsplash.com/photo-1628840042765-356cda07504e?auto=format&fit=crop&w=700&q=80',
            actionType: 'product',
            productId: 'prod-pepperoni-honey',
          },
          {
            id: 's-dark-2',
            badge: 'ESPECIALIDAD DE LA CASA',
            headline: 'Carnívora Especial Supreme al Horno de Leña',
            subheadline:
              'Jamón selecto, pepperoni crocante, carne sazonada, tocino ahumado y doble mozzarella fundida.',
            ctaLabel: 'Personalizar Pizza',
            overlayOpacity: 56,
            imageDesktop:
              'https://images.unsplash.com/photo-1513104890138-7c749659a591?auto=format&fit=crop&w=1400&q=80',
            imageTablet:
              'https://images.unsplash.com/photo-1513104890138-7c749659a591?auto=format&fit=crop&w=1000&q=80',
            imageMobile:
              'https://images.unsplash.com/photo-1513104890138-7c749659a591?auto=format&fit=crop&w=700&q=80',
            actionType: 'product',
            productId: 'prod-carnivora-especial',
          },
          {
            id: 's-dark-3',
            badge: 'COMBO NOCTURNO',
            headline: 'Pizza Familiar + Pan al Ajo + Gaseosa 1.5L',
            subheadline: 'La combinación favorita para tus noches de películas o reuniones en casa.',
            ctaLabel: 'Pedir Combo S/ 59.90',
            overlayOpacity: 58,
            imageDesktop:
              'https://images.unsplash.com/photo-1544982503-9f984c14501a?auto=format&fit=crop&w=1400&q=80',
            imageTablet:
              'https://images.unsplash.com/photo-1544982503-9f984c14501a?auto=format&fit=crop&w=1000&q=80',
            imageMobile:
              'https://images.unsplash.com/photo-1544982503-9f984c14501a?auto=format&fit=crop&w=700&q=80',
            actionType: 'product',
            productId: 'prod-combo-pareja',
          },
        ],
        advanced: { paddingTop: 4, paddingBottom: 6, marginBottom: 10, animation: 'fade-in' },
      },
      {
        type: 'product_grid',
        id: 'blk-dark-featured',
        title: 'Favoritas del Horno',
        onlyMobile: false,
        onlyTablet: false,
        onlyDesktop: false,
        cardStyle: 'brasas_nocturna',
        columnsMobile: 2,
        columnsTablet: 3,
        columnsDesktop: 4,
        categoryFilter: 'combos',
        manualIds: '',
        maxInitialProducts: 8,
        enableLoadMore: false,
        horizontalCarousel: true,
        bleedImages: true,
        squareImage: true,
        quickViewButton: true,
        showPrice: true,
        showStock: false,
        showDescription: false,
        showVariants: false,
        gapPx: 14,
        advanced: { paddingTop: 4, paddingBottom: 6, marginBottom: 10, animation: 'slide-up' },
      },
      {
        type: 'search_bar',
        id: 'blk-dark-search',
        title: '',
        onlyMobile: false,
        onlyTablet: false,
        onlyDesktop: false,
        placeholder: 'Buscar por nombre, ingredientes o categoría...',
        visualStyle: 'glass',
        advanced: { paddingTop: 0, paddingBottom: 0, marginBottom: 6, animation: 'none' },
      },
      {
        type: 'categories',
        id: 'blk-dark-cats',
        title: '',
        onlyMobile: false,
        onlyTablet: false,
        onlyDesktop: false,
        style: 'brasas_ember',
        hiddenCategories: [],
        showCount: true,
        gapPx: 10,
        columnsMobile: 'auto',
        columnsTablet: 'auto',
        columnsDesktop: 'auto',
        advanced: { paddingTop: 0, paddingBottom: 0, marginBottom: 8, animation: 'none' },
      },
      {
        type: 'product_grid',
        id: 'blk-dark-products',
        title: 'Carta Artesanal',
        onlyMobile: false,
        onlyTablet: false,
        onlyDesktop: false,
        cardStyle: 'brasas_gourmet',
        columnsMobile: 1,
        columnsTablet: 2,
        columnsDesktop: 3,
        categoryFilter: 'active_sync',
        manualIds: '',
        maxInitialProducts: 12,
        enableLoadMore: true,
        horizontalCarousel: false,
        bleedImages: true,
        quickViewButton: true,
        showPrice: true,
        showStock: false,
        showDescription: true,
        showVariants: true,
        gapPx: 20,
        advanced: { paddingTop: 0, paddingBottom: 12, marginBottom: 8, animation: 'slide-up' },
      },
    ],
  },
  // =========================================================================
  // 4 NUEVAS PLANTILLAS RESPONSIVE INSPIRADAS EN CADENAS FAST-FOOD & PIZZA
  // =========================================================================
  {
    id: 'tpl-hut-express',
    name: 'Hut Express (Rojo & Blanco)',
    tagline: 'Estilo fast-food rojo carmesí con barra promocional superior, carruseles horizontales, chips de categorías y footer oscuro.',
    previewBadge: 'Fast-Food',
    themeMode: 'light',
    footerTheme: 'dark',
    headerVariant: 'hut_crimson',
    footerVariant: 'hut_crimson',
    pdpVariant: 'hut_express',
    accentColor: '#C8102E',
    buttonColor: '#C8102E',
    buttonTextColor: '#ffffff',
    autoButtonContrast: false,
    showHeaderCartButton: true,
    blocks: [
      {
        type: 'promo_strip',
        id: 'blk-hut-top-strip',
        title: 'Pizza XXL: 24 porciones hechas con masa fresca diaria',
        subtitle: 'Contundente y viene con 6 sabores a elección · Aplican TyC',
        badgeText: 'EXCLUSIVO WEB',
        ctaLabel: 'Ver Promos',
        actionType: 'none',
        bgTone: 'dark',
        visualStyle: 'compact_bar',
        onlyMobile: false,
        onlyTablet: false,
        onlyDesktop: false,
        advanced: { paddingTop: 0, paddingBottom: 0, marginBottom: 8, animation: 'fade-in' },
      },
      {
        type: 'slider',
        id: 'blk-hut-hero',
        title: '',
        visualStyle: 'classic',
        onlyMobile: false,
        onlyTablet: false,
        onlyDesktop: false,
        heightMobile: 210,
        heightTablet: 300,
        heightDesktop: 360,
        widthMobile: '100%',
        widthTablet: '100%',
        widthDesktop: '100%',
        autoplay: true,
        autoplaySpeedSec: 5,
        showArrows: true,
        showDots: true,
        borderRadiusPx: 18,
        slides: [
          {
            id: 's-hut-1',
            badge: 'COMBO ESPECIAL',
            headline: 'Combo Familiar + Postre desde S/ 49.90',
            subheadline: '01 Pizza Familiar + 01 Complemento + Bebida 1.5L · ¡Compra aquí!',
            ctaLabel: '¡COMPRA AQUÍ!',
            overlayOpacity: 45,
            imageDesktop: 'https://images.unsplash.com/photo-1513104890138-7c749659a591?auto=format&fit=crop&w=1400&q=80',
            imageTablet: 'https://images.unsplash.com/photo-1513104890138-7c749659a591?auto=format&fit=crop&w=1000&q=80',
            imageMobile: 'https://images.unsplash.com/photo-1513104890138-7c749659a591?auto=format&fit=crop&w=700&q=80',
            actionType: 'none',
          },
          {
            id: 's-hut-2',
            badge: '2x1 WEB',
            headline: '2x1 en Pizzas Medianas Clásicas',
            subheadline: 'Lleva 2 pizzas recién horneadas al precio de una.',
            ctaLabel: 'Pedir 2x1',
            overlayOpacity: 50,
            imageDesktop: 'https://images.unsplash.com/photo-1628840042765-356cda07504e?auto=format&fit=crop&w=1400&q=80',
            imageTablet: 'https://images.unsplash.com/photo-1628840042765-356cda07504e?auto=format&fit=crop&w=1000&q=80',
            imageMobile: 'https://images.unsplash.com/photo-1628840042765-356cda07504e?auto=format&fit=crop&w=700&q=80',
            actionType: 'none',
          },
        ],
        advanced: { paddingTop: 4, paddingBottom: 6, marginBottom: 10, animation: 'fade-in' },
      },
      {
        type: 'product_grid',
        id: 'blk-hut-top',
        title: 'Lo más top del momento',
        onlyMobile: false,
        onlyTablet: false,
        onlyDesktop: false,
        cardStyle: 'hut_combo',
        columnsMobile: 2,
        columnsTablet: 3,
        columnsDesktop: 5,
        categoryFilter: 'combos',
        manualIds: '',
        maxInitialProducts: 10,
        enableLoadMore: false,
        horizontalCarousel: true,
        bleedImages: false,
        squareImage: true,
        quickViewButton: true,
        showPrice: true,
        showStock: false,
        showDescription: true,
        showVariants: false,
        gapPx: 14,
        advanced: { paddingTop: 6, paddingBottom: 6, marginBottom: 12, animation: 'slide-up' },
      },
      {
        type: 'categories',
        id: 'blk-hut-cats',
        title: 'Las del momento',
        onlyMobile: false,
        onlyTablet: false,
        onlyDesktop: false,
        style: 'hut_ticket',
        hiddenCategories: [],
        showCount: false,
        gapPx: 12,
        columnsMobile: 2,
        columnsTablet: 3,
        columnsDesktop: 4,
        advanced: { paddingTop: 4, paddingBottom: 8, marginBottom: 12, animation: 'fade-in' },
      },
      {
        type: 'product_grid',
        id: 'blk-hut-pide',
        title: 'Pide Ahora',
        onlyMobile: false,
        onlyTablet: false,
        onlyDesktop: false,
        cardStyle: 'hut_promo_card',
        columnsMobile: 2,
        columnsTablet: 3,
        columnsDesktop: 5,
        categoryFilter: 'pizzas',
        manualIds: '',
        maxInitialProducts: 10,
        enableLoadMore: false,
        horizontalCarousel: true,
        bleedImages: false,
        squareImage: true,
        quickViewButton: true,
        showPrice: true,
        showStock: false,
        showDescription: true,
        showVariants: false,
        gapPx: 14,
        advanced: { paddingTop: 4, paddingBottom: 6, marginBottom: 12, animation: 'fade-in' },
      },
      {
        type: 'product_grid',
        id: 'blk-hut-antojitos',
        title: 'Antojitos y Complementos',
        onlyMobile: false,
        onlyTablet: false,
        onlyDesktop: false,
        cardStyle: 'hut_fast_row',
        columnsMobile: 2,
        columnsTablet: 3,
        columnsDesktop: 5,
        categoryFilter: 'entradas',
        manualIds: '',
        maxInitialProducts: 8,
        enableLoadMore: false,
        horizontalCarousel: true,
        bleedImages: false,
        squareImage: true,
        quickViewButton: true,
        showPrice: true,
        showStock: false,
        showDescription: true,
        showVariants: false,
        gapPx: 14,
        advanced: { paddingTop: 4, paddingBottom: 12, marginBottom: 8, animation: 'fade-in' },
      },
    ],
  },
  // =========================================================================
  // ATELIER BOTÁNICO (CREMA & OLIVA) — Editorial cálido + descubrimiento
  // =========================================================================
  {
    id: 'tpl-atelier-botanico',
    name: 'Atelier Botánico (Crema & Oliva)',
    tagline:
      'Estética editorial cálida en crema marfil, verde oliva y terracota con logo centrado, vitrina de estación, carta bistró y footer botánico.',
    previewBadge: 'Editorial',
    themeMode: 'light',
    footerTheme: 'dark',
    pageBgColor: '#F8F5EE',
    headerSource: 'preset',
    headerVariant: 'atelier_botanico',
    footerSource: 'preset',
    footerVariant: 'atelier_botanico',
    pdpVariant: 'atelier_botanico',
    accentColor: '#234B36',
    buttonColor: '#234B36',
    buttonTextColor: '#F8F5EE',
    autoButtonContrast: false,
    showHeaderCartButton: true,
    blocks: [
      {
        type: 'slider',
        id: 'blk-atelier-hero',
        title: '',
        visualStyle: 'split_card',
        onlyMobile: false,
        onlyTablet: false,
        onlyDesktop: false,
        heightMobile: 260,
        heightTablet: 340,
        heightDesktop: 410,
        widthMobile: '100%',
        widthTablet: '100%',
        widthDesktop: '100%',
        autoplay: true,
        autoplaySpeedSec: 6,
        showArrows: true,
        showDots: true,
        borderRadiusPx: 24,
        slides: [
          {
            id: 's-atelier-1',
            badge: 'COCINA DE ESTACIÓN',
            headline: 'Masa Madre Viva, Tomate San Marzano & Albahaca Fresca',
            subheadline:
              'Recetas artesanales horneadas al momento con ingredientes seleccionados de origen local.',
            ctaLabel: 'Explorar la Carta',
            overlayOpacity: 36,
            imageDesktop:
              'https://images.unsplash.com/photo-1574071318508-1cdbab80d002?auto=format&fit=crop&w=1400&q=80',
            imageTablet:
              'https://images.unsplash.com/photo-1574071318508-1cdbab80d002?auto=format&fit=crop&w=1000&q=80',
            imageMobile:
              'https://images.unsplash.com/photo-1574071318508-1cdbab80d002?auto=format&fit=crop&w=700&q=80',
            actionType: 'product',
            productId: 'prod-cuatro-quesos',
          },
          {
            id: 's-atelier-2',
            badge: 'MESA ABIERTA',
            headline: 'Sabores para Compartir en Sala o en Casa',
            subheadline:
              'Reserva tu mesa o pide delivery directo con empaque térmico eco-amigable.',
            ctaLabel: 'Ver Combos de Estación',
            overlayOpacity: 40,
            imageDesktop:
              'https://images.unsplash.com/photo-1573821663912-569905455b1c?auto=format&fit=crop&w=1400&q=80',
            imageTablet:
              'https://images.unsplash.com/photo-1573821663912-569905455b1c?auto=format&fit=crop&w=1000&q=80',
            imageMobile:
              'https://images.unsplash.com/photo-1573821663912-569905455b1c?auto=format&fit=crop&w=700&q=80',
            actionType: 'product',
            productId: 'prod-combo-pareja',
          },
        ],
        advanced: { paddingTop: 6, paddingBottom: 8, marginBottom: 12, animation: 'fade-in' },
      },
      {
        type: 'categories',
        id: 'blk-atelier-cats',
        title: 'Explora por Categoría',
        onlyMobile: false,
        onlyTablet: false,
        onlyDesktop: false,
        style: 'atelier_polaroid',
        hiddenCategories: [],
        showCount: true,
        gapPx: 14,
        columnsMobile: 2,
        columnsTablet: 3,
        columnsDesktop: 5,
        advanced: { paddingTop: 4, paddingBottom: 8, marginBottom: 12, animation: 'slide-up' },
      },
      {
        type: 'product_grid',
        id: 'blk-atelier-featured',
        title: 'Selección de Estación',
        onlyMobile: false,
        onlyTablet: false,
        onlyDesktop: false,
        cardStyle: 'atelier_editorial',
        columnsMobile: 1,
        columnsTablet: 2,
        columnsDesktop: 3,
        categoryFilter: 'combos',
        manualIds: '',
        maxInitialProducts: 6,
        enableLoadMore: false,
        horizontalCarousel: false,
        bleedImages: false,
        squareImage: false,
        quickViewButton: true,
        showPrice: true,
        showStock: false,
        showDescription: true,
        showVariants: true,
        gapPx: 18,
        advanced: { paddingTop: 4, paddingBottom: 10, marginBottom: 12, animation: 'fade-in' },
      },
      {
        type: 'promo_strip',
        id: 'blk-atelier-reservas',
        onlyMobile: false,
        onlyTablet: false,
        onlyDesktop: false,
        badgeText: 'RESERVAS & EVENTOS',
        title: 'Mesa abierta, cenas privadas y pedidos corporativos',
        subtitle: 'Elige tu sede, fecha y hora exacta en segundos desde nuestra agenda en línea.',
        ctaLabel: 'Reservar Mesa',
        actionType: 'url',
        linkUrl: '/reservas',
        bgTone: 'emerald',
        visualStyle: 'split_hero',
        advanced: { paddingTop: 4, paddingBottom: 8, marginBottom: 12, animation: 'zoom-in' },
      },
      {
        type: 'search_bar',
        id: 'blk-atelier-search',
        title: '',
        onlyMobile: false,
        onlyTablet: false,
        onlyDesktop: false,
        placeholder: 'Busca por plato, ingrediente o categoría...',
        visualStyle: 'minimal',
        advanced: { paddingTop: 2, paddingBottom: 4, marginBottom: 8, animation: 'none' },
      },
      {
        type: 'product_grid',
        id: 'blk-atelier-carta',
        title: 'Nuestra Carta Completa',
        onlyMobile: false,
        onlyTablet: false,
        onlyDesktop: false,
        cardStyle: 'atelier_menu_sheet',
        columnsMobile: 1,
        columnsTablet: 2,
        columnsDesktop: 2,
        categoryFilter: 'active_sync',
        manualIds: '',
        maxInitialProducts: 12,
        enableLoadMore: true,
        horizontalCarousel: false,
        bleedImages: false,
        quickViewButton: true,
        showPrice: true,
        showStock: false,
        showDescription: true,
        showVariants: true,
        gapPx: 16,
        advanced: { paddingTop: 4, paddingBottom: 10, marginBottom: 12, animation: 'slide-up' },
      },
      {
        type: 'faq',
        id: 'blk-atelier-faq',
        title: 'Preguntas Frecuentes',
        subtitle: 'Detalles sobre nuestra masa, tiempos de entrega y reservas.',
        allowMultipleOpen: false,
        accentColor: '#234B36',
        borderRadiusPx: 18,
        onlyMobile: false,
        onlyTablet: false,
        onlyDesktop: false,
        items: [
          {
            id: 'faq-at-1',
            question: '¿Cómo elaboran la masa artesanal?',
            answer:
              'Trabajamos con fermentación lenta en frío de 48 horas e ingredientes frescos seleccionados cada mañana.',
          },
          {
            id: 'faq-at-2',
            question: '¿Cuánto demora el delivery y puedo recoger en local?',
            answer:
              'El envío express toma entre 30 y 40 minutos según tu zona; también puedes elegir recojo sin colas en tu sede más cercana.',
          },
          {
            id: 'faq-at-3',
            question: '¿Puedo reservar mesa o programar un pedido para un evento?',
            answer:
              'Sí, desde /reservas puedes agendar tu mesa o cotizar pedidos especiales para reuniones y celebraciones.',
          },
        ],
        advanced: { paddingTop: 6, paddingBottom: 14, marginBottom: 8, animation: 'fade-in' },
      },
    ],
  },
  // =========================================================================
  // COSTA AZUL (COBALTO & CORAL) — Delivery Flash / App Urbana Mediterránea
  // =========================================================================
  {
    id: 'tpl-costa-azul',
    name: 'Costa Azul (Cobalto & Coral)',
    tagline:
      'Estilo mediterráneo fresco en blanco hielo, azul cobalto y coral con contador flash, categorías app, grilla 1-toque y footer costero.',
    previewBadge: 'Flash',
    themeMode: 'light',
    footerTheme: 'light',
    pageBgColor: '#F4F8FB',
    headerSource: 'preset',
    headerVariant: 'costa_azul',
    footerSource: 'preset',
    footerVariant: 'costa_azul',
    pdpVariant: 'costa_azul',
    accentColor: '#0F4C81',
    buttonColor: '#0F4C81',
    buttonTextColor: '#ffffff',
    autoButtonContrast: false,
    showHeaderCartButton: true,
    blocks: [
      {
        type: 'countdown',
        id: 'blk-costa-countdown',
        onlyMobile: false,
        onlyTablet: false,
        onlyDesktop: false,
        title: 'Oferta Flash de Hoy — Envío Express Gratis',
        subtitle: 'Aprovecha combos y favoritos recién preparados antes de que termine el reloj.',
        targetDateIso: '2026-12-31T23:59',
        expiredText: 'Nueva oferta flash muy pronto',
        ctaLabel: 'Ver Combos Flash',
        ctaUrl: '#blk-costa-flash',
        bgColor: '#0F4C81',
        textColor: '#ffffff',
        accentColor: '#FF6B57',
        borderRadiusPx: 22,
        alignMobile: 'center',
        alignTablet: 'center',
        alignDesktop: 'center',
        advanced: { paddingTop: 4, paddingBottom: 6, marginBottom: 10, animation: 'fade-in' },
      },
      {
        type: 'categories',
        id: 'blk-costa-cats',
        title: '',
        onlyMobile: false,
        onlyTablet: false,
        onlyDesktop: false,
        style: 'costa_wave_pill',
        hiddenCategories: [],
        showCount: true,
        gapPx: 10,
        columnsMobile: 'auto',
        columnsTablet: 'auto',
        columnsDesktop: 'auto',
        advanced: { paddingTop: 0, paddingBottom: 4, marginBottom: 10, animation: 'none' },
      },
      {
        type: 'slider',
        id: 'blk-costa-hero',
        title: '',
        visualStyle: 'floating_glass',
        onlyMobile: false,
        onlyTablet: false,
        onlyDesktop: false,
        heightMobile: 230,
        heightTablet: 300,
        heightDesktop: 360,
        widthMobile: '100%',
        widthTablet: '100%',
        widthDesktop: '100%',
        autoplay: true,
        autoplaySpeedSec: 5,
        showArrows: true,
        showDots: true,
        borderRadiusPx: 24,
        slides: [
          {
            id: 's-costa-1',
            badge: 'DELIVERY FLASH',
            headline: 'Frescura del Día Directo a tu Puerta',
            subheadline: 'Pide en 1 toque, paga con Yape, Plin o tarjeta y sigue tu entrega en vivo.',
            ctaLabel: 'Pedir Ahora',
            overlayOpacity: 44,
            imageDesktop:
              'https://images.unsplash.com/photo-1513104890138-7c749659a591?auto=format&fit=crop&w=1400&q=80',
            imageTablet:
              'https://images.unsplash.com/photo-1513104890138-7c749659a591?auto=format&fit=crop&w=1000&q=80',
            imageMobile:
              'https://images.unsplash.com/photo-1513104890138-7c749659a591?auto=format&fit=crop&w=700&q=80',
            actionType: 'product',
            productId: 'prod-combo-pareja',
          },
          {
            id: 's-costa-2',
            badge: 'FAVORITOS WEB',
            headline: 'Combos para Compartir sin Comisiones',
            subheadline: 'Precios exclusivos en tienda oficial con acumulación de puntos en cada compra.',
            ctaLabel: 'Explorar Combos',
            overlayOpacity: 46,
            imageDesktop:
              'https://images.unsplash.com/photo-1628840042765-356cda07504e?auto=format&fit=crop&w=1400&q=80',
            imageTablet:
              'https://images.unsplash.com/photo-1628840042765-356cda07504e?auto=format&fit=crop&w=1000&q=80',
            imageMobile:
              'https://images.unsplash.com/photo-1628840042765-356cda07504e?auto=format&fit=crop&w=700&q=80',
            actionType: 'product',
            productId: 'prod-pepperoni-honey',
          },
        ],
        advanced: { paddingTop: 2, paddingBottom: 6, marginBottom: 12, animation: 'fade-in' },
      },
      {
        type: 'product_grid',
        id: 'blk-costa-flash',
        title: 'Combos Flash del Día',
        onlyMobile: false,
        onlyTablet: false,
        onlyDesktop: false,
        cardStyle: 'costa_flash',
        columnsMobile: 2,
        columnsTablet: 3,
        columnsDesktop: 4,
        categoryFilter: 'combos',
        manualIds: '',
        maxInitialProducts: 8,
        enableLoadMore: false,
        horizontalCarousel: true,
        bleedImages: false,
        squareImage: false,
        quickViewButton: true,
        showPrice: true,
        showStock: false,
        showDescription: true,
        showVariants: false,
        gapPx: 14,
        advanced: { paddingTop: 4, paddingBottom: 8, marginBottom: 12, animation: 'slide-up' },
      },
      {
        type: 'product_grid',
        id: 'blk-costa-quick',
        title: 'Pide en 1 Toque',
        onlyMobile: false,
        onlyTablet: false,
        onlyDesktop: false,
        cardStyle: 'costa_quick_row',
        columnsMobile: 1,
        columnsTablet: 2,
        columnsDesktop: 3,
        categoryFilter: 'active_sync',
        manualIds: '',
        maxInitialProducts: 12,
        enableLoadMore: true,
        horizontalCarousel: false,
        bleedImages: false,
        quickViewButton: true,
        showPrice: true,
        showStock: false,
        showDescription: true,
        showVariants: false,
        gapPx: 14,
        advanced: { paddingTop: 4, paddingBottom: 10, marginBottom: 12, animation: 'fade-in' },
      },
      {
        type: 'lead_form',
        id: 'blk-costa-lead',
        onlyMobile: false,
        onlyTablet: false,
        onlyDesktop: false,
        title: 'Pedidos Grupales, Oficina o Eventos por WhatsApp',
        subtitle: 'Déjanos tus datos y coordinamos tu pedido programado con tarifa preferencial en minutos.',
        submitLabel: 'Solicitar Cotización',
        successMessage: '¡Listo! Recibimos tu solicitud y te escribiremos muy pronto.',
        showEmail: true,
        showMessage: true,
        bgColor: '#ffffff',
        accentColor: '#0F4C81',
        borderRadiusPx: 24,
        advanced: { paddingTop: 6, paddingBottom: 14, marginBottom: 8, animation: 'slide-up' },
      },
    ],
  },
  // =========================================================================
  // COLMENA DORADA (MIEL & CERA) — Tienda de Miel, Polen y Apicultura Artesanal
  // =========================================================================
  {
    id: 'tpl-colmena-dorada',
    name: 'Colmena Dorada (Miel & Cera)',
    tagline:
      'Tema especializado para miel pura, polen y derivados apícolas en pergamino miel, ámbar y cera con categorías panal, frascos y certificado de pureza.',
    previewBadge: 'Miel & Apicultura',
    themeMode: 'light',
    footerTheme: 'dark',
    pageBgColor: '#FBF7EE',
    headerSource: 'preset',
    headerVariant: 'colmena_dorada',
    footerSource: 'preset',
    footerVariant: 'colmena_dorada',
    pdpVariant: 'colmena_dorada',
    accentColor: '#C97A16',
    buttonColor: '#C97A16',
    buttonTextColor: '#ffffff',
    autoButtonContrast: false,
    showHeaderCartButton: true,
    blocks: [
      {
        type: 'slider',
        id: 'blk-colmena-hero',
        title: '',
        visualStyle: 'magazine',
        onlyMobile: false,
        onlyTablet: false,
        onlyDesktop: false,
        heightMobile: 260,
        heightTablet: 350,
        heightDesktop: 420,
        widthMobile: '100%',
        widthTablet: '100%',
        widthDesktop: '100%',
        autoplay: true,
        autoplaySpeedSec: 6,
        showArrows: true,
        showDots: true,
        borderRadiusPx: 24,
        slides: [
          {
            id: 's-colmena-1',
            badge: 'COSECHA DE PRIMAVERA',
            headline: 'Miel Cruda 100% Pura Directo del Apiario',
            subheadline:
              'Sin filtrar, sin pasteurizar y sin azúcar añadida. Envasada en frasco de vidrio para preservar enzimas y aroma floral.',
            ctaLabel: 'Explorar Cosecha',
            overlayOpacity: 44,
            imageDesktop:
              'https://images.unsplash.com/photo-1587049352846-4a222e784d38?auto=format&fit=crop&w=1400&q=80',
            imageTablet:
              'https://images.unsplash.com/photo-1587049352846-4a222e784d38?auto=format&fit=crop&w=1000&q=80',
            imageMobile:
              'https://images.unsplash.com/photo-1587049352846-4a222e784d38?auto=format&fit=crop&w=700&q=80',
            actionType: 'none',
          },
          {
            id: 's-colmena-2',
            badge: 'BOTIQUÍN NATURAL',
            headline: 'Polen Multifloral, Propóleo & Jalea Real',
            subheadline:
              'Energía natural y defensas diarias en packs de regalo o presentaciones familiares.',
            ctaLabel: 'Ver Packs Apícolas',
            overlayOpacity: 46,
            imageDesktop:
              'https://images.unsplash.com/photo-1558642452-9d2a7deb7f62?auto=format&fit=crop&w=1400&q=80',
            imageTablet:
              'https://images.unsplash.com/photo-1558642452-9d2a7deb7f62?auto=format&fit=crop&w=1000&q=80',
            imageMobile:
              'https://images.unsplash.com/photo-1558642452-9d2a7deb7f62?auto=format&fit=crop&w=700&q=80',
            actionType: 'none',
          },
        ],
        advanced: { paddingTop: 6, paddingBottom: 8, marginBottom: 12, animation: 'fade-in' },
      },
      {
        type: 'categories',
        id: 'blk-colmena-cats',
        title: 'Nuestras Variedades de Colmena',
        onlyMobile: false,
        onlyTablet: false,
        onlyDesktop: false,
        style: 'colmena_hex',
        hiddenCategories: [],
        showCount: true,
        gapPx: 14,
        columnsMobile: 2,
        columnsTablet: 3,
        columnsDesktop: 5,
        advanced: { paddingTop: 4, paddingBottom: 8, marginBottom: 12, animation: 'slide-up' },
      },
      {
        type: 'product_grid',
        id: 'blk-colmena-featured',
        title: 'Cosecha Destacada del Apiario',
        onlyMobile: false,
        onlyTablet: false,
        onlyDesktop: false,
        cardStyle: 'colmena_tarro',
        columnsMobile: 2,
        columnsTablet: 3,
        columnsDesktop: 4,
        categoryFilter: 'combos',
        manualIds: '',
        maxInitialProducts: 8,
        enableLoadMore: false,
        horizontalCarousel: false,
        bleedImages: false,
        squareImage: false,
        quickViewButton: true,
        showPrice: true,
        showStock: false,
        showDescription: true,
        showVariants: true,
        gapPx: 16,
        advanced: { paddingTop: 4, paddingBottom: 10, marginBottom: 12, animation: 'fade-in' },
      },
      {
        type: 'promo_strip',
        id: 'blk-colmena-pureza',
        onlyMobile: false,
        onlyTablet: false,
        onlyDesktop: false,
        badgeText: 'GARANTÍA DE PUREZA 100%',
        title: 'Miel cruda cosechada en frío · Trazabilidad directa de apiario',
        subtitle:
          'Conserva intactos sus antioxidantes, polen natural y enzimas. Envíos protegidos en frasco de vidrio.',
        ctaLabel: 'Ver Catas y Visitas',
        actionType: 'url',
        linkUrl: '/reservas',
        bgTone: 'amber',
        visualStyle: 'glass_glow',
        advanced: { paddingTop: 4, paddingBottom: 8, marginBottom: 12, animation: 'zoom-in' },
      },
      {
        type: 'search_bar',
        id: 'blk-colmena-search',
        title: '',
        onlyMobile: false,
        onlyTablet: false,
        onlyDesktop: false,
        placeholder: 'Buscar miel de eucalipto, polen, propóleo, jalea, packs...',
        visualStyle: 'elevated_card',
        advanced: { paddingTop: 2, paddingBottom: 4, marginBottom: 8, animation: 'none' },
      },
      {
        type: 'product_grid',
        id: 'blk-colmena-catalogo',
        title: 'Frascos, Polen & Derivados',
        onlyMobile: false,
        onlyTablet: false,
        onlyDesktop: false,
        cardStyle: 'colmena_etiqueta',
        columnsMobile: 1,
        columnsTablet: 2,
        columnsDesktop: 3,
        categoryFilter: 'active_sync',
        manualIds: '',
        maxInitialProducts: 12,
        enableLoadMore: true,
        horizontalCarousel: false,
        bleedImages: false,
        quickViewButton: true,
        showPrice: true,
        showStock: false,
        showDescription: true,
        showVariants: true,
        gapPx: 18,
        advanced: { paddingTop: 4, paddingBottom: 10, marginBottom: 12, animation: 'slide-up' },
      },
      {
        type: 'faq',
        id: 'blk-colmena-faq',
        title: 'Todo sobre nuestra miel pura',
        subtitle: 'Respuestas claras sobre cristalización natural, conservación y envíos.',
        allowMultipleOpen: false,
        accentColor: '#C97A16',
        borderRadiusPx: 18,
        onlyMobile: false,
        onlyTablet: false,
        onlyDesktop: false,
        items: [
          {
            id: 'faq-col-1',
            question: '¿Por qué se cristaliza la miel pura?',
            answer:
              'La cristalización es la mejor garantía de que la miel es 100% pura y sin procesar. Si la prefieres líquida, basta colocar el frasco a baño María tibio (máx. 40°C) por unos minutos.',
          },
          {
            id: 'faq-col-2',
            question: '¿Cómo debo conservar la miel, el polen y el propóleo?',
            answer:
              'Mantén la miel bien cerrada en un lugar fresco y seco, lejos del sol directo. El polen y la jalea real se conservan mejor refrigerados para mantener intactas sus propiedades.',
          },
          {
            id: 'faq-col-3',
            question: '¿Cómo envían los frascos de vidrio para que lleguen seguros?',
            answer:
              'Cada frasco viaja con precinto de seguridad y embalaje protector reforzado para entregas locales y envíos a provincia.',
          },
        ],
        advanced: { paddingTop: 6, paddingBottom: 10, marginBottom: 12, animation: 'fade-in' },
      },
      {
        type: 'lead_form',
        id: 'blk-colmena-mayoristas',
        onlyMobile: false,
        onlyTablet: false,
        onlyDesktop: false,
        title: 'Pedidos Mayoristas, Regalos Corporativos & Souvenirs',
        subtitle:
          'Personalizamos frascos y packs de miel pura para empresas, bodas, eventos y tiendas naturales.',
        submitLabel: 'Solicitar Catálogo Mayorista',
        successMessage: '¡Gracias! Recibimos tu consulta y te enviaremos la propuesta por WhatsApp.',
        showEmail: true,
        showMessage: true,
        bgColor: '#F5EBDA',
        accentColor: '#C97A16',
        borderRadiusPx: 24,
        advanced: { paddingTop: 4, paddingBottom: 14, marginBottom: 8, animation: 'slide-up' },
      },
    ],
  },
  // =========================================================================
  // TOSTADURÍA NOIR (ESPRESSO & COBRE) — Café de Especialidad & Roastery
  // =========================================================================
  {
    id: 'tpl-tostaduria-noir',
    name: 'Tostaduría Noir (Espresso & Cobre)',
    tagline:
      'Estética oscura de tostaduría en espresso, crema latte y cobre con fichas de tueste, bolsas de origen, guía de molienda y pedidos B2B.',
    previewBadge: 'Café & Roastery',
    themeMode: 'dark',
    footerTheme: 'dark',
    pageBgColor: '#120E0C',
    headerSource: 'preset',
    headerVariant: 'tostaduria_noir',
    footerSource: 'preset',
    footerVariant: 'tostaduria_noir',
    pdpVariant: 'tostaduria_noir',
    accentColor: '#C47A44',
    buttonColor: '#E6D5C3',
    buttonTextColor: '#120E0C',
    autoButtonContrast: false,
    showHeaderCartButton: true,
    blocks: [
      {
        type: 'slider',
        id: 'blk-cafe-hero',
        title: '',
        visualStyle: 'cinema',
        onlyMobile: false,
        onlyTablet: false,
        onlyDesktop: false,
        heightMobile: 260,
        heightTablet: 350,
        heightDesktop: 420,
        widthMobile: '100%',
        widthTablet: '100%',
        widthDesktop: '100%',
        autoplay: true,
        autoplaySpeedSec: 6,
        showArrows: true,
        showDots: true,
        borderRadiusPx: 22,
        slides: [
          {
            id: 's-cafe-1',
            badge: 'ORIGEN ÚNICO · ALTURA',
            headline: 'Tueste Fresco en Pequeños Lotes cada Semana',
            subheadline:
              'Granos seleccionados de fincas de altura, perfilados para resaltar notas a cacao, caramelo y frutos rojos.',
            ctaLabel: 'Explorar Micro-lotes',
            overlayOpacity: 58,
            imageDesktop:
              'https://images.unsplash.com/photo-1495474472287-4d71bcdd2085?auto=format&fit=crop&w=1400&q=80',
            imageTablet:
              'https://images.unsplash.com/photo-1495474472287-4d71bcdd2085?auto=format&fit=crop&w=1000&q=80',
            imageMobile:
              'https://images.unsplash.com/photo-1495474472287-4d71bcdd2085?auto=format&fit=crop&w=700&q=80',
            actionType: 'none',
          },
          {
            id: 's-cafe-2',
            badge: 'MOLIENDA A MEDIDA',
            headline: 'Espresso, V60, Prensa Francesa o Grano Entero',
            subheadline:
              'Elige tu molienda exacta al instante y recibe tu bolsa con válvula desgasificadora sellada.',
            ctaLabel: 'Ver Catálogo de Café',
            overlayOpacity: 60,
            imageDesktop:
              'https://images.unsplash.com/photo-1514432324607-a09d9b4aefdd?auto=format&fit=crop&w=1400&q=80',
            imageTablet:
              'https://images.unsplash.com/photo-1514432324607-a09d9b4aefdd?auto=format&fit=crop&w=1000&q=80',
            imageMobile:
              'https://images.unsplash.com/photo-1514432324607-a09d9b4aefdd?auto=format&fit=crop&w=700&q=80',
            actionType: 'none',
          },
        ],
        advanced: { paddingTop: 6, paddingBottom: 8, marginBottom: 12, animation: 'fade-in' },
      },
      {
        type: 'categories',
        id: 'blk-cafe-cats',
        title: 'Explora por Origen & Método',
        onlyMobile: false,
        onlyTablet: false,
        onlyDesktop: false,
        style: 'cafe_roast_tab',
        hiddenCategories: [],
        showCount: true,
        gapPx: 12,
        columnsMobile: 2,
        columnsTablet: 3,
        columnsDesktop: 5,
        advanced: { paddingTop: 4, paddingBottom: 8, marginBottom: 12, animation: 'slide-up' },
      },
      {
        type: 'product_grid',
        id: 'blk-cafe-microlotes',
        title: 'Micro-lotes & Edición de Temporada',
        onlyMobile: false,
        onlyTablet: false,
        onlyDesktop: false,
        cardStyle: 'cafe_bolsa',
        columnsMobile: 2,
        columnsTablet: 3,
        columnsDesktop: 4,
        categoryFilter: 'combos',
        manualIds: '',
        maxInitialProducts: 8,
        enableLoadMore: false,
        horizontalCarousel: false,
        bleedImages: false,
        squareImage: false,
        quickViewButton: true,
        showPrice: true,
        showStock: false,
        showDescription: true,
        showVariants: true,
        gapPx: 16,
        advanced: { paddingTop: 4, paddingBottom: 10, marginBottom: 12, animation: 'fade-in' },
      },
      {
        type: 'promo_strip',
        id: 'blk-cafe-tueste',
        onlyMobile: false,
        onlyTablet: false,
        onlyDesktop: false,
        badgeText: 'TUESTE SEMANAL · LOTE FRESCO',
        title: 'Tostamos cada martes y viernes · Molienda sin costo adicional',
        subtitle:
          'Indica tu cafetera en el pedido y calibramos la granulometría exacta antes de despachar.',
        ctaLabel: 'Reservar Cata',
        actionType: 'url',
        linkUrl: '/reservas',
        bgTone: 'dark',
        visualStyle: 'ticket_coupon',
        advanced: { paddingTop: 4, paddingBottom: 8, marginBottom: 12, animation: 'zoom-in' },
      },
      {
        type: 'search_bar',
        id: 'blk-cafe-search',
        title: '',
        onlyMobile: false,
        onlyTablet: false,
        onlyDesktop: false,
        placeholder: 'Buscar origen, tueste medio, espresso, V60, cold brew...',
        visualStyle: 'neon_outline',
        advanced: { paddingTop: 2, paddingBottom: 4, marginBottom: 8, animation: 'none' },
      },
      {
        type: 'product_grid',
        id: 'blk-cafe-catalogo',
        title: 'Catálogo de Granos, Molidos & Barra',
        onlyMobile: false,
        onlyTablet: false,
        onlyDesktop: false,
        cardStyle: 'cafe_cata_card',
        columnsMobile: 1,
        columnsTablet: 2,
        columnsDesktop: 3,
        categoryFilter: 'active_sync',
        manualIds: '',
        maxInitialProducts: 12,
        enableLoadMore: true,
        horizontalCarousel: false,
        bleedImages: false,
        quickViewButton: true,
        showPrice: true,
        showStock: false,
        showDescription: true,
        showVariants: true,
        gapPx: 18,
        advanced: { paddingTop: 4, paddingBottom: 10, marginBottom: 12, animation: 'slide-up' },
      },
      {
        type: 'faq',
        id: 'blk-cafe-faq',
        title: 'Guía de Molienda, Tueste y Preparación',
        subtitle: 'Todo lo que necesitas saber para sacar la mejor taza en casa.',
        allowMultipleOpen: false,
        accentColor: '#C47A44',
        borderRadiusPx: 16,
        onlyMobile: false,
        onlyTablet: false,
        onlyDesktop: false,
        items: [
          {
            id: 'faq-cf-1',
            question: '¿Debo pedir grano entero o molido según mi método?',
            answer:
              'Si tienes molino en casa, el grano entero conserva el aroma por más tiempo. Si no, molemos al instante para espresso, moka italiana, V60/Chemex, cafetera gota a gota o prensa francesa.',
          },
          {
            id: 'faq-cf-2',
            question: '¿Qué frescura tiene cada bolsa de café?',
            answer:
              'Tostamos en pequeños lotes cada martes y viernes; cada bolsa incluye la fecha exacta de tueste y válvula desgasificadora unidireccional.',
          },
          {
            id: 'faq-cf-3',
            question: '¿Cómo conservar mejor el café en casa?',
            answer:
              'Guárdalo en su bolsa resellable original en un lugar fresco, seco y protegido de la luz. Evita refrigerarlo para que no absorba humedad ni olores.',
          },
        ],
        advanced: { paddingTop: 6, paddingBottom: 10, marginBottom: 12, animation: 'fade-in' },
      },
      {
        type: 'lead_form',
        id: 'blk-cafe-b2b',
        onlyMobile: false,
        onlyTablet: false,
        onlyDesktop: false,
        title: 'Café de Especialidad para Cafeterías, Restaurantes y Oficinas',
        subtitle:
          'Abastecimiento semanal por kilo, perfiles de tueste a medida y calibración de barra para tu negocio.',
        submitLabel: 'Solicitar Muestras B2B',
        successMessage: '¡Recibido! Nuestro maestro tostador te contactará muy pronto por WhatsApp.',
        showEmail: true,
        showMessage: true,
        bgColor: '#1B1512',
        accentColor: '#C47A44',
        borderRadiusPx: 22,
        advanced: { paddingTop: 4, paddingBottom: 14, marginBottom: 8, animation: 'slide-up' },
      },
    ],
  },
];

interface PersistedBuilderState {
  activeTemplateId: string;
  templates: StoreTemplate[];
  customPages?: CustomPage[];
  headerTemplates?: StoreHeaderTemplate[];
  globalHeaderId?: string | null;
  footerTemplates?: StoreFooterTemplate[];
  globalFooterId?: string | null;
}

interface StoreBuilderContextType {
  templates: StoreTemplate[];
  activeTemplateId: string;
  activeTemplate: StoreTemplate;
  selectTemplate: (templateId: string) => void;
  updateActiveTemplateMeta: (
    partial: Partial<
      Pick<
        StoreTemplate,
        | 'name'
        | 'themeMode'
        | 'footerTheme'
        | 'pageBgColor'
        | 'contrastLevel'
        | 'headerSource'
        | 'customHeaderId'
        | 'footerSource'
        | 'customFooterId'
        | 'headerVariant'
        | 'footerVariant'
        | 'headerConfig'
        | 'footerConfig'
        | 'accentColor'
        | 'buttonColor'
        | 'buttonTextColor'
        | 'autoButtonContrast'
        | 'showHeaderCartButton'
      >
    >
  ) => void;
  resetActiveTemplateToFactory: () => void;

  // Header Builder Library (Global + Per-Theme/Page Override)
  headerTemplates: StoreHeaderTemplate[];
  globalHeaderId: string | null;
  setGlobalHeaderId: (headerId: string | null) => void;
  activeEditingHeaderId: string | null;
  setActiveEditingHeaderId: (headerId: string | null) => void;
  activeEditingHeader: StoreHeaderTemplate | null;
  selectedHeaderWidgetId: string | null;
  setSelectedHeaderWidgetId: (widgetId: string | null) => void;
  selectedHeaderRow: HeaderRowId;
  setSelectedHeaderRow: (row: HeaderRowId) => void;
  selectedHeaderZone: HeaderZoneId;
  setSelectedHeaderZone: (zone: HeaderZoneId) => void;
  createHeaderTemplate: (input?: {
    name?: string;
    starterId?: string;
    assignAsGlobal?: boolean;
  }) => StoreHeaderTemplate;
  convertPresetHeaderToEditable: (
    variant: StoreHeaderVariant,
    config?: StoreHeaderConfig,
    name?: string,
    assignToActiveTemplate?: boolean
  ) => StoreHeaderTemplate;
  duplicateHeaderTemplate: (headerId: string) => StoreHeaderTemplate | null;
  deleteHeaderTemplate: (headerId: string) => void;
  updateHeaderTemplateMeta: (
    headerId: string,
    partial: Partial<Pick<StoreHeaderTemplate, 'name' | 'description'>>
  ) => void;
  updateHeaderRow: (rowId: HeaderRowId, partial: Partial<Omit<HeaderRowConfig, 'zones'>>) => void;
  updateHeaderMobileDrawer: (partial: Partial<HeaderMobileDrawerConfig>) => void;
  addHeaderWidget: (type: HeaderWidgetType, rowId?: HeaderRowId, zoneId?: HeaderZoneId) => HeaderWidget | null;
  updateHeaderWidget: (widgetId: string, updater: (prev: HeaderWidget) => HeaderWidget) => void;
  moveHeaderWidget: (widgetId: string, direction: -1 | 1) => void;
  moveHeaderWidgetToZone: (widgetId: string, targetRow: HeaderRowId, targetZone: HeaderZoneId) => void;
  duplicateHeaderWidget: (widgetId: string) => void;
  removeHeaderWidget: (widgetId: string) => void;
  toggleHeaderWidgetVisibility: (widgetId: string) => void;
  resolveEffectiveHeader: (
    source?: StoreHeaderSource,
    customHeaderId?: string
  ) => StoreHeaderTemplate | null;
  openActiveThemeHeaderEditor: () => void;

  // Footer Builder Library (Global + Per-Theme/Page Override)
  footerTemplates: StoreFooterTemplate[];
  globalFooterId: string | null;
  setGlobalFooterId: (footerId: string | null) => void;
  activeEditingFooterId: string | null;
  setActiveEditingFooterId: (footerId: string | null) => void;
  activeEditingFooter: StoreFooterTemplate | null;
  selectedFooterWidgetId: string | null;
  setSelectedFooterWidgetId: (widgetId: string | null) => void;
  selectedFooterBand: FooterBandId;
  setSelectedFooterBand: (band: FooterBandId) => void;
  selectedFooterColumn: FooterColumnId;
  setSelectedFooterColumn: (col: FooterColumnId) => void;
  createFooterTemplate: (input?: {
    name?: string;
    starterId?: string;
    assignAsGlobal?: boolean;
  }) => StoreFooterTemplate;
  convertPresetFooterToEditable: (
    variant: StoreFooterVariant,
    config?: StoreFooterConfig,
    name?: string,
    assignToActiveTemplate?: boolean
  ) => StoreFooterTemplate;
  duplicateFooterTemplate: (footerId: string) => StoreFooterTemplate | null;
  deleteFooterTemplate: (footerId: string) => void;
  updateFooterTemplateMeta: (
    footerId: string,
    partial: Partial<Pick<StoreFooterTemplate, 'name' | 'description'>>
  ) => void;
  updateFooterBand: (bandId: FooterBandId, partial: Partial<Omit<FooterBandConfig, 'columns'>>) => void;
  addFooterWidget: (
    type: FooterWidgetType,
    bandId?: FooterBandId,
    colId?: FooterColumnId
  ) => FooterWidget | null;
  updateFooterWidget: (widgetId: string, updater: (prev: FooterWidget) => FooterWidget) => void;
  moveFooterWidget: (widgetId: string, direction: -1 | 1) => void;
  moveFooterWidgetToSlot: (
    widgetId: string,
    targetBand: FooterBandId,
    targetCol: FooterColumnId
  ) => void;
  duplicateFooterWidget: (widgetId: string) => void;
  removeFooterWidget: (widgetId: string) => void;
  toggleFooterWidgetVisibility: (widgetId: string) => void;
  resolveEffectiveFooter: (
    source?: StoreFooterSource,
    customFooterId?: string
  ) => StoreFooterTemplate | null;
  openActiveThemeFooterEditor: () => void;
  applyHeaderToActiveTemplate: (headerId: string) => void;
  applyFooterToActiveTemplate: (footerId: string) => void;
  saveBuilderNow: () => Promise<{ ok: boolean; syncedToServer: boolean; reason?: string }>;

  // Custom Pages (Páginas module + Short URLs + Open Graph)
  customPages: CustomPage[];
  activeEditingPageId: string | null;
  setActiveEditingPageId: (pageId: string | null) => void;
  activeEditingPage: CustomPage | null;
  createCustomPage: (input: {
    title: string;
    slug?: string;
    themeMode?: 'dark' | 'light';
    starter?: 'blank' | 'promo' | 'story';
  }) => CustomPage;
  updateCustomPage: (pageId: string, partial: Partial<CustomPage>) => void;
  deleteCustomPage: (pageId: string) => void;
  duplicateCustomPage: (pageId: string) => CustomPage | null;
  generateUniqueSlug: (rawTitleOrSlug: string, excludePageId?: string) => string;

  // Builder UI Mode
  isBuilderOpen: boolean;
  setIsBuilderOpen: (open: boolean) => void;
  previewViewport: BuilderViewport;
  setPreviewViewport: (vp: BuilderViewport) => void;
  selectedBlockId: string | null;
  setSelectedBlockId: (id: string | null) => void;

  // Block CRUD on activeTemplate (or activeEditingPage when editing a custom page)
  addBlock: (type: StoreBlockType, afterBlockId?: string) => StoreBlock;
  updateBlock: (blockId: string, updater: (prev: StoreBlock) => StoreBlock) => void;
  moveBlock: (blockId: string, direction: -1 | 1) => void;
  reorderBlock: (fromIndex: number, toIndex: number) => void;
  duplicateBlock: (blockId: string) => void;
  removeBlock: (blockId: string) => void;
  toggleBlockVisibility: (blockId: string) => void;

  // Undo / Redo & Style Clipboard
  canUndo: boolean;
  canRedo: boolean;
  undo: () => void;
  redo: () => void;
  copiedStyleType: StoreBlockType | null;
  copyBlockStyles: (block: StoreBlock) => void;
  pasteBlockStyles: (blockId: string) => void;

  // Page Analytics
  trackPageView: (slug: string) => void;
  trackPageCtaClick: (slug: string) => void;
}

const StoreBuilderContext = createContext<StoreBuilderContextType | undefined>(undefined);

function loadPersistedBuilder(): PersistedBuilderState | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = localStorage.getItem(BUILDER_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed.templates) || parsed.templates.length === 0) return null;
    const REMOVED_TEMPLATE_IDS = new Set([
      'tpl-express-promos',
      'tpl-gourmet-editorial',
      'tpl-napolitana-light',
      'tpl-papa-fresh',
      'tpl-flame-cream',
      'tpl-bembos-electric',
    ]);
    const filteredTemplates = parsed.templates.filter(
      (t: StoreTemplate) => !REMOVED_TEMPLATE_IDS.has(t.id)
    );
    const hydratedSaved: StoreTemplate[] = filteredTemplates.map((t: StoreTemplate) => {
      const factoryMatch = FACTORY_TEMPLATES.find((ft) => ft.id === t.id);
      const btnBg = t.buttonColor || t.accentColor || '#f59e0b';
      const shouldUpgradeBrasasFooter =
        t.id === 'tpl-artesanal-dark' &&
        (!t.footerVariant || t.footerVariant === 'default') &&
        t.footerTheme === 'light' &&
        !t.footerConfig &&
        (!t.footerSource || t.footerSource === 'preset');
      const shouldUpgradeBrasasHeader =
        t.id === 'tpl-artesanal-dark' &&
        (!t.headerVariant || t.headerVariant === 'default') &&
        !t.headerConfig &&
        (!t.headerSource || t.headerSource === 'preset');
      const isLegacyBrasasBlockList =
        t.id === 'tpl-artesanal-dark' &&
        Array.isArray(t.blocks) &&
        t.blocks.length === 4 &&
        t.blocks[0]?.id === 'blk-dark-slider' &&
        t.blocks[1]?.id === 'blk-dark-search' &&
        t.blocks[2]?.id === 'blk-dark-cats' &&
        t.blocks[3]?.id === 'blk-dark-products';
      return {
        ...t,
        pageBgColor:
          t.id === 'tpl-artesanal-dark' && !t.pageBgColor
            ? factoryMatch?.pageBgColor || '#09090d'
            : t.pageBgColor,
        headerVariant: shouldUpgradeBrasasHeader
          ? 'brasas_nocturnas'
          : t.headerVariant || factoryMatch?.headerVariant || 'default',
        footerTheme: shouldUpgradeBrasasFooter ? 'dark' : t.footerTheme,
        footerVariant: shouldUpgradeBrasasFooter
          ? 'brasas_nocturnas'
          : t.footerVariant || factoryMatch?.footerVariant || 'default',
        pdpVariant: t.pdpVariant || factoryMatch?.pdpVariant || 'default',
        blocks:
          isLegacyBrasasBlockList && factoryMatch
            ? structuredClone(factoryMatch.blocks)
            : t.blocks,
        buttonColor: btnBg,
        buttonTextColor: t.buttonTextColor || getOptimalContrastHex(btnBg),
        autoButtonContrast: Boolean(t.autoButtonContrast),
      };
    });
    const existingIds = new Set(hydratedSaved.map((t) => t.id));
    const missingFactory = FACTORY_TEMPLATES.filter((ft) => !existingIds.has(ft.id)).map((ft) =>
      structuredClone(ft)
    );
    const savedHeaders: StoreHeaderTemplate[] = Array.isArray(parsed.headerTemplates) && parsed.headerTemplates.length > 0
      ? parsed.headerTemplates
      : structuredClone(FACTORY_HEADER_TEMPLATES);
    const existingHeaderIds = new Set(savedHeaders.map((h) => h.id));
    const missingFactoryHeaders = FACTORY_HEADER_TEMPLATES.filter((fh) => !existingHeaderIds.has(fh.id)).map((fh) =>
      structuredClone(fh)
    );
    const mergedHeaders = [...savedHeaders, ...missingFactoryHeaders];
    const resolvedGlobalHeaderId =
      typeof parsed.globalHeaderId === 'string' && mergedHeaders.some((h) => h.id === parsed.globalHeaderId)
        ? parsed.globalHeaderId
        : mergedHeaders[0]?.id || null;

    const savedFooters: StoreFooterTemplate[] =
      Array.isArray(parsed.footerTemplates) && parsed.footerTemplates.length > 0
        ? parsed.footerTemplates
        : structuredClone(FACTORY_FOOTER_TEMPLATES);
    const existingFooterIds = new Set(savedFooters.map((f) => f.id));
    const missingFactoryFooters = FACTORY_FOOTER_TEMPLATES.filter((ff) => !existingFooterIds.has(ff.id)).map((ff) =>
      structuredClone(ff)
    );
    const mergedFooters = [...savedFooters, ...missingFactoryFooters];
    const resolvedGlobalFooterId =
      typeof parsed.globalFooterId === 'string' && mergedFooters.some((f) => f.id === parsed.globalFooterId)
        ? parsed.globalFooterId
        : mergedFooters[0]?.id || null;

    const mergedTemplates = [...hydratedSaved, ...missingFactory];
    const resolvedActiveTemplateId =
      typeof parsed.activeTemplateId === 'string' &&
      mergedTemplates.some((t) => t.id === parsed.activeTemplateId)
        ? parsed.activeTemplateId
        : mergedTemplates[0]?.id || FACTORY_TEMPLATES[0].id;

    return {
      activeTemplateId: resolvedActiveTemplateId,
      templates: mergedTemplates,
      customPages: Array.isArray(parsed.customPages) ? parsed.customPages : [],
      headerTemplates: mergedHeaders,
      globalHeaderId: resolvedGlobalHeaderId,
      footerTemplates: mergedFooters,
      globalFooterId: resolvedGlobalFooterId,
    };
  } catch {
    return null;
  }
}

export const StoreBuilderProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { dispatchToast } = useSettings();
  const saved = useMemo(() => loadPersistedBuilder(), []);

  const [templates, setTemplates] = useState<StoreTemplate[]>(
    () => saved?.templates || structuredClone(FACTORY_TEMPLATES)
  );
  const [activeTemplateId, setActiveTemplateId] = useState<string>(
    () => saved?.activeTemplateId || FACTORY_TEMPLATES[0].id
  );
  const [customPages, setCustomPages] = useState<CustomPage[]>(() => saved?.customPages || []);
  const [activeEditingPageId, setActiveEditingPageId] = useState<string | null>(null);

  const [headerTemplates, setHeaderTemplates] = useState<StoreHeaderTemplate[]>(
    () => saved?.headerTemplates || structuredClone(FACTORY_HEADER_TEMPLATES)
  );
  const [globalHeaderId, setGlobalHeaderIdState] = useState<string | null>(
    () => saved?.globalHeaderId ?? FACTORY_HEADER_TEMPLATES[0]?.id ?? null
  );
  const [activeEditingHeaderId, setActiveEditingHeaderIdState] = useState<string | null>(null);
  const [selectedHeaderWidgetId, setSelectedHeaderWidgetId] = useState<string | null>(null);
  const [selectedHeaderRow, setSelectedHeaderRow] = useState<HeaderRowId>('main');
  const [selectedHeaderZone, setSelectedHeaderZone] = useState<HeaderZoneId>('left');

  const [footerTemplates, setFooterTemplates] = useState<StoreFooterTemplate[]>(
    () => saved?.footerTemplates || structuredClone(FACTORY_FOOTER_TEMPLATES)
  );
  const [globalFooterId, setGlobalFooterIdState] = useState<string | null>(
    () => saved?.globalFooterId ?? FACTORY_FOOTER_TEMPLATES[0]?.id ?? null
  );
  const [activeEditingFooterId, setActiveEditingFooterIdState] = useState<string | null>(null);
  const [selectedFooterWidgetId, setSelectedFooterWidgetId] = useState<string | null>(null);
  const [selectedFooterBand, setSelectedFooterBand] = useState<FooterBandId>('main');
  const [selectedFooterColumn, setSelectedFooterColumn] = useState<FooterColumnId>('col1');

  const [isBuilderOpen, setIsBuilderOpen] = useState(false);
  const [previewViewport, setPreviewViewport] = useState<BuilderViewport>('desktop');
  const [selectedBlockId, setSelectedBlockId] = useState<string | null>(null);

  // Undo / Redo history stacks
  type HistorySnapshot = {
    templates: StoreTemplate[];
    customPages: CustomPage[];
    headerTemplates: StoreHeaderTemplate[];
    footerTemplates: StoreFooterTemplate[];
  };
  const [historyPast, setHistoryPast] = useState<HistorySnapshot[]>([]);
  const [historyFuture, setHistoryFuture] = useState<HistorySnapshot[]>([]);
  const [copiedStyles, setCopiedStyles] = useState<{
    sourceType: StoreBlockType;
    payload: Record<string, unknown>;
  } | null>(null);

  const pushHistorySnapshot = () => {
    setHistoryPast(prev => [
      ...prev.slice(-29),
      {
        templates: structuredClone(templates),
        customPages: structuredClone(customPages),
        headerTemplates: structuredClone(headerTemplates),
        footerTemplates: structuredClone(footerTemplates),
      },
    ]);
    setHistoryFuture([]);
  };

  const undo = () => {
    if (historyPast.length === 0) return;
    const previous = historyPast[historyPast.length - 1];
    setHistoryFuture(prev => [
      {
        templates: structuredClone(templates),
        customPages: structuredClone(customPages),
        headerTemplates: structuredClone(headerTemplates),
        footerTemplates: structuredClone(footerTemplates),
      },
      ...prev.slice(0, 29),
    ]);
    setHistoryPast(prev => prev.slice(0, -1));
    setTemplates(previous.templates);
    setCustomPages(previous.customPages);
    setHeaderTemplates(previous.headerTemplates);
    setFooterTemplates(previous.footerTemplates);
    dispatchToast('Deshecho', 'Se revirtió el último cambio en el editor.', 'info');
  };

  const redo = () => {
    if (historyFuture.length === 0) return;
    const next = historyFuture[0];
    setHistoryPast(prev => [
      ...prev.slice(-29),
      {
        templates: structuredClone(templates),
        customPages: structuredClone(customPages),
        headerTemplates: structuredClone(headerTemplates),
        footerTemplates: structuredClone(footerTemplates),
      },
      ...prev.slice(0, 0),
    ]);
    setHistoryFuture(prev => prev.slice(1));
    setTemplates(next.templates);
    setCustomPages(next.customPages);
    setHeaderTemplates(next.headerTemplates);
    setFooterTemplates(next.footerTemplates);
    dispatchToast('Rehecho', 'Se reaplicó el cambio revertido.', 'info');
  };

  // Keyboard shortcuts: Ctrl+Z / Cmd+Z (Undo) & Ctrl+Y / Cmd+Shift+Z (Redo)
  useEffect(() => {
    if (!isBuilderOpen && !activeEditingPageId) return;
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable)
      ) {
        return;
      }
      const mod = e.ctrlKey || e.metaKey;
      if (!mod) return;
      if (e.key.toLowerCase() === 'z' && !e.shiftKey) {
        if (historyPast.length > 0) {
          e.preventDefault();
          undo();
        }
      } else if (e.key.toLowerCase() === 'y' || (e.key.toLowerCase() === 'z' && e.shiftKey)) {
        if (historyFuture.length > 0) {
          e.preventDefault();
          redo();
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  });

  const storeTemplate = useMemo(
    () => templates.find(t => t.id === activeTemplateId) || templates[0],
    [templates, activeTemplateId]
  );

  const activeEditingPage = useMemo(
    () => (activeEditingPageId ? customPages.find(p => p.id === activeEditingPageId) || null : null),
    [customPages, activeEditingPageId]
  );

  // When editing a custom page in the Páginas module, expose a StoreTemplate-compatible view
  // so ElementorBuilderSidebar works identically on both Storefront & Custom Pages.
  const activeTemplate: StoreTemplate = useMemo(() => {
    if (activeEditingPage) {
      return {
        id: activeEditingPage.id,
        name: activeEditingPage.title,
        tagline: `/p/${activeEditingPage.slug}`,
        previewBadge: activeEditingPage.status === 'published' ? 'Publicada' : 'Borrador',
        themeMode: activeEditingPage.themeMode,
        footerTheme: activeEditingPage.footerTheme,
        accentColor: activeEditingPage.accentColor,
        buttonColor: activeEditingPage.buttonColor || activeEditingPage.accentColor,
        buttonTextColor:
          activeEditingPage.buttonTextColor ||
          getOptimalContrastHex(activeEditingPage.buttonColor || activeEditingPage.accentColor),
        autoButtonContrast: Boolean(activeEditingPage.autoButtonContrast),
        showHeaderCartButton: activeEditingPage.showHeaderCartButton,
        headerSource: activeEditingPage.headerSource || 'global',
        customHeaderId: activeEditingPage.customHeaderId,
        footerSource: activeEditingPage.footerSource || 'global',
        customFooterId: activeEditingPage.customFooterId,
        blocks: activeEditingPage.blocks,
      };
    }
    return storeTemplate;
  }, [activeEditingPage, storeTemplate]);

  const activeEditingHeader = useMemo(
    () =>
      activeEditingHeaderId
        ? headerTemplates.find(h => h.id === activeEditingHeaderId) || null
        : null,
    [headerTemplates, activeEditingHeaderId]
  );

  const setActiveEditingHeaderId = (headerId: string | null) => {
    setActiveEditingHeaderIdState(headerId);
    setSelectedHeaderWidgetId(null);
    if (headerId) {
      setActiveEditingFooterIdState(null);
      setSelectedFooterWidgetId(null);
      setSelectedBlockId(null);
    }
  };

  const ensureHeaderBoundToActiveTemplate = (headerId: string, force = false) => {
    const useGlobal = headerId === globalHeaderId;
    if (activeEditingPageId) {
      setCustomPages(prev =>
        prev.map(p => {
          if (p.id !== activeEditingPageId) return p;
          const isUnbound = !p.headerSource || p.headerSource === 'preset';
          if (!force && !isUnbound) return p;
          return {
            ...p,
            headerSource: useGlobal ? 'global' : 'custom',
            customHeaderId: useGlobal ? undefined : headerId,
            updatedAt: new Date().toISOString(),
          };
        })
      );
      return;
    }
    setTemplates(prev =>
      prev.map(t => {
        if (t.id !== activeTemplateId) return t;
        const isUnbound = !t.headerSource || t.headerSource === 'preset';
        if (!force && !isUnbound) return t;
        return {
          ...t,
          headerSource: useGlobal ? 'global' : 'custom',
          customHeaderId: useGlobal ? undefined : headerId,
        };
      })
    );
  };

  const applyHeaderToActiveTemplate = (headerId: string) => {
    ensureHeaderBoundToActiveTemplate(headerId, true);
    const target = headerTemplates.find(h => h.id === headerId);
    dispatchToast(
      'Cabecera Aplicada en Tienda',
      target
        ? `"${target.name}" ya está activa y visible en el front-end de la tienda.`
        : 'Cabecera aplicada a la tienda.',
      'success'
    );
  };

  const setGlobalHeaderId = (headerId: string | null) => {
    setGlobalHeaderIdState(headerId);
    if (headerId) {
      setTemplates(prev =>
        prev.map(t =>
          t.id === activeTemplateId && (!t.headerSource || t.headerSource === 'preset')
            ? { ...t, headerSource: 'global', customHeaderId: undefined }
            : t
        )
      );
    }
    const target = headerTemplates.find(h => h.id === headerId);
    dispatchToast(
      'Cabecera Global Actualizada',
      target
        ? `"${target.name}" ahora es la cabecera global por defecto.`
        : 'Se desactivó la cabecera global por defecto.',
      'success'
    );
  };

  const resolveEffectiveHeader = (
    source?: StoreHeaderSource,
    customHeaderId?: string
  ): StoreHeaderTemplate | null => {
    if (source === 'custom' && customHeaderId) {
      return (
        headerTemplates.find(h => h.id === customHeaderId) ||
        (globalHeaderId ? headerTemplates.find(h => h.id === globalHeaderId) || null : null)
      );
    }
    if (source === 'global') {
      if (!globalHeaderId) return headerTemplates[0] || null;
      return headerTemplates.find(h => h.id === globalHeaderId) || headerTemplates[0] || null;
    }
    return null;
  };

  const mutateEditingHeader = (
    mutator: (header: StoreHeaderTemplate) => StoreHeaderTemplate
  ) => {
    if (!activeEditingHeaderId) return;
    pushHistorySnapshot();
    const now = new Date().toISOString();
    setHeaderTemplates(prev =>
      prev.map(h =>
        h.id === activeEditingHeaderId ? { ...mutator(h), updatedAt: now } : h
      )
    );
    ensureHeaderBoundToActiveTemplate(activeEditingHeaderId, false);
  };

  const createHeaderTemplate: StoreBuilderContextType['createHeaderTemplate'] = (input) => {
    const now = new Date().toISOString();
    const starter =
      (input?.starterId && headerTemplates.find(h => h.id === input.starterId)) ||
      FACTORY_HEADER_TEMPLATES[0];
    const cloned = structuredClone(starter);
    cloned.id = `hdr-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
    cloned.name = input?.name?.trim() || `Nueva Cabecera ${headerTemplates.length + 1}`;
    cloned.createdAt = now;
    cloned.updatedAt = now;
    setHeaderTemplates(prev => [cloned, ...prev]);
    if (input?.assignAsGlobal) {
      setGlobalHeaderIdState(cloned.id);
    }
    dispatchToast('Cabecera Creada', `"${cloned.name}" lista para editar.`, 'success');
    return cloned;
  };

  const convertPresetHeaderToEditable: StoreBuilderContextType['convertPresetHeaderToEditable'] = (
    variant,
    config,
    name,
    assignToActiveTemplate = true
  ) => {
    const created = convertPresetToHeaderTemplate(variant, config, name);
    setHeaderTemplates(prev => [created, ...prev]);
    if (assignToActiveTemplate) {
      updateActiveTemplateMeta({
        headerSource: 'custom',
        customHeaderId: created.id,
      });
    }
    setActiveEditingHeaderId(created.id);
    dispatchToast(
      'Cabecera Convertida',
      `Se creó "${created.name}" en el constructor visual.`,
      'success'
    );
    return created;
  };

  const openActiveThemeHeaderEditor = () => {
    const effective = resolveEffectiveHeader(
      activeTemplate.headerSource,
      activeTemplate.customHeaderId
    );
    if (effective) {
      setActiveEditingHeaderId(effective.id);
      return;
    }
    // Tema en modo preset nativo: abrir/crear su cabecera editable con la paleta exacta del tema
    const themeDraftId = `hdr-theme-${activeTemplate.id}`;
    const existingDraft = headerTemplates.find(h => h.id === themeDraftId);
    if (existingDraft) {
      setActiveEditingHeaderId(existingDraft.id);
      return;
    }
    const variant: StoreHeaderVariant = activeTemplate.headerVariant || 'default';
    const created = convertPresetToHeaderTemplate(
      variant,
      activeTemplate.headerConfig,
      `${activeTemplate.name} · Cabecera`,
      themeDraftId
    );
    setHeaderTemplates(prev => [created, ...prev]);
    setActiveEditingHeaderId(created.id);
  };

  const duplicateHeaderTemplate = (headerId: string): StoreHeaderTemplate | null => {
    const source = headerTemplates.find(h => h.id === headerId);
    if (!source) return null;
    const now = new Date().toISOString();
    const cloned = structuredClone(source);
    cloned.id = `hdr-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
    cloned.name = `${source.name} (Copia)`;
    cloned.createdAt = now;
    cloned.updatedAt = now;
    setHeaderTemplates(prev => [cloned, ...prev]);
    dispatchToast('Cabecera Duplicada', `Se creó "${cloned.name}".`, 'info');
    return cloned;
  };

  const deleteHeaderTemplate = (headerId: string) => {
    setHeaderTemplates(prev => {
      const next = prev.filter(h => h.id !== headerId);
      if (globalHeaderId === headerId) {
        setGlobalHeaderIdState(next[0]?.id || null);
      }
      return next;
    });
    if (activeEditingHeaderId === headerId) {
      setActiveEditingHeaderId(null);
    }
    setTemplates(prev =>
      prev.map(t =>
        t.customHeaderId === headerId
          ? { ...t, headerSource: 'preset', customHeaderId: undefined }
          : t
      )
    );
    dispatchToast('Cabecera Eliminada', 'La cabecera fue eliminada de la biblioteca.', 'info');
  };

  const updateHeaderTemplateMeta: StoreBuilderContextType['updateHeaderTemplateMeta'] = (
    headerId,
    partial
  ) => {
    const now = new Date().toISOString();
    setHeaderTemplates(prev =>
      prev.map(h => (h.id === headerId ? { ...h, ...partial, updatedAt: now } : h))
    );
  };

  const updateHeaderRow: StoreBuilderContextType['updateHeaderRow'] = (rowId, partial) => {
    mutateEditingHeader(h => ({
      ...h,
      rows: {
        ...h.rows,
        [rowId]: {
          ...h.rows[rowId],
          ...partial,
        },
      },
    }));
  };

  const updateHeaderMobileDrawer: StoreBuilderContextType['updateHeaderMobileDrawer'] = (
    partial
  ) => {
    mutateEditingHeader(h => ({
      ...h,
      mobileDrawer: {
        ...h.mobileDrawer,
        ...partial,
      },
    }));
  };

  const addHeaderWidget: StoreBuilderContextType['addHeaderWidget'] = (
    type,
    rowId = selectedHeaderRow,
    zoneId = selectedHeaderZone
  ) => {
    if (!activeEditingHeaderId) return null;
    const created = createDefaultHeaderWidget(type);
    mutateEditingHeader(h => {
      const row = h.rows[rowId];
      return {
        ...h,
        rows: {
          ...h.rows,
          [rowId]: {
            ...row,
            enabled: true,
            zones: {
              ...row.zones,
              [zoneId]: [...row.zones[zoneId], created],
            },
          },
        },
      };
    });
    setSelectedHeaderRow(rowId);
    setSelectedHeaderZone(zoneId);
    setSelectedHeaderWidgetId(created.id);
    return created;
  };

  const updateHeaderWidget: StoreBuilderContextType['updateHeaderWidget'] = (
    widgetId,
    updater
  ) => {
    mutateEditingHeader(h => {
      const rows = { ...h.rows };
      (['top', 'main', 'sub'] as HeaderRowId[]).forEach(rId => {
        const row = rows[rId];
        let changed = false;
        const nextZones = { ...row.zones };
        (['left', 'center', 'right'] as HeaderZoneId[]).forEach(zId => {
          const list = row.zones[zId];
          if (list.some(w => w.id === widgetId)) {
            changed = true;
            nextZones[zId] = list.map(w => (w.id === widgetId ? updater(w) : w));
          }
        });
        if (changed) {
          rows[rId] = { ...row, zones: nextZones };
        }
      });
      return { ...h, rows };
    });
  };

  const moveHeaderWidget: StoreBuilderContextType['moveHeaderWidget'] = (widgetId, direction) => {
    mutateEditingHeader(h => {
      const rows = { ...h.rows };
      (['top', 'main', 'sub'] as HeaderRowId[]).forEach(rId => {
        const row = rows[rId];
        (['left', 'center', 'right'] as HeaderZoneId[]).forEach(zId => {
          const list = row.zones[zId];
          const idx = list.findIndex(w => w.id === widgetId);
          if (idx >= 0) {
            const nextIdx = idx + direction;
            if (nextIdx >= 0 && nextIdx < list.length) {
              const copy = [...list];
              const [moved] = copy.splice(idx, 1);
              copy.splice(nextIdx, 0, moved);
              rows[rId] = {
                ...row,
                zones: { ...row.zones, [zId]: copy },
              };
            }
          }
        });
      });
      return { ...h, rows };
    });
  };

  const moveHeaderWidgetToZone: StoreBuilderContextType['moveHeaderWidgetToZone'] = (
    widgetId,
    targetRow,
    targetZone
  ) => {
    mutateEditingHeader(h => {
      let extracted: HeaderWidget | null = null;
      const rows = structuredClone(h.rows);
      (['top', 'main', 'sub'] as HeaderRowId[]).forEach(rId => {
        (['left', 'center', 'right'] as HeaderZoneId[]).forEach(zId => {
          const idx = rows[rId].zones[zId].findIndex(w => w.id === widgetId);
          if (idx >= 0) {
            const [item] = rows[rId].zones[zId].splice(idx, 1);
            extracted = item;
          }
        });
      });
      if (!extracted) return h;
      rows[targetRow].enabled = true;
      rows[targetRow].zones[targetZone].push(extracted);
      return { ...h, rows };
    });
    setSelectedHeaderRow(targetRow);
    setSelectedHeaderZone(targetZone);
  };

  const duplicateHeaderWidget: StoreBuilderContextType['duplicateHeaderWidget'] = (widgetId) => {
    let newId: string | null = null;
    mutateEditingHeader(h => {
      const rows = structuredClone(h.rows);
      (['top', 'main', 'sub'] as HeaderRowId[]).forEach(rId => {
        (['left', 'center', 'right'] as HeaderZoneId[]).forEach(zId => {
          const idx = rows[rId].zones[zId].findIndex(w => w.id === widgetId);
          if (idx >= 0) {
            const cloned = structuredClone(rows[rId].zones[zId][idx]);
            cloned.id = `${cloned.type}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 5)}`;
            newId = cloned.id;
            rows[rId].zones[zId].splice(idx + 1, 0, cloned);
          }
        });
      });
      return { ...h, rows };
    });
    if (newId) setSelectedHeaderWidgetId(newId);
    dispatchToast('Widget Duplicado', 'Se creó una copia exacta en la misma zona.', 'info');
  };

  const removeHeaderWidget: StoreBuilderContextType['removeHeaderWidget'] = (widgetId) => {
    mutateEditingHeader(h => {
      const rows = structuredClone(h.rows);
      (['top', 'main', 'sub'] as HeaderRowId[]).forEach(rId => {
        (['left', 'center', 'right'] as HeaderZoneId[]).forEach(zId => {
          rows[rId].zones[zId] = rows[rId].zones[zId].filter(w => w.id !== widgetId);
        });
      });
      return { ...h, rows };
    });
    if (selectedHeaderWidgetId === widgetId) {
      setSelectedHeaderWidgetId(null);
    }
  };

  const toggleHeaderWidgetVisibility: StoreBuilderContextType['toggleHeaderWidgetVisibility'] = (
    widgetId
  ) => {
    updateHeaderWidget(widgetId, w => ({ ...w, isHidden: !w.isHidden }));
  };

  // =========================================================================
  // FOOTER BUILDER ACTIONS
  // =========================================================================
  const activeEditingFooter = useMemo(
    () =>
      activeEditingFooterId
        ? footerTemplates.find(f => f.id === activeEditingFooterId) || null
        : null,
    [footerTemplates, activeEditingFooterId]
  );

  const setActiveEditingFooterId = (footerId: string | null) => {
    setActiveEditingFooterIdState(footerId);
    setSelectedFooterWidgetId(null);
    if (footerId) {
      setActiveEditingHeaderIdState(null);
      setSelectedHeaderWidgetId(null);
      setSelectedBlockId(null);
    }
  };

  const ensureFooterBoundToActiveTemplate = (footerId: string, force = false) => {
    const useGlobal = footerId === globalFooterId;
    if (activeEditingPageId) {
      setCustomPages(prev =>
        prev.map(p => {
          if (p.id !== activeEditingPageId) return p;
          const isUnbound = !p.footerSource || p.footerSource === 'preset';
          if (!force && !isUnbound) return p;
          return {
            ...p,
            footerSource: useGlobal ? 'global' : 'custom',
            customFooterId: useGlobal ? undefined : footerId,
            updatedAt: new Date().toISOString(),
          };
        })
      );
      return;
    }
    setTemplates(prev =>
      prev.map(t => {
        if (t.id !== activeTemplateId) return t;
        const isUnbound = !t.footerSource || t.footerSource === 'preset';
        if (!force && !isUnbound) return t;
        return {
          ...t,
          footerSource: useGlobal ? 'global' : 'custom',
          customFooterId: useGlobal ? undefined : footerId,
        };
      })
    );
  };

  const applyFooterToActiveTemplate = (footerId: string) => {
    ensureFooterBoundToActiveTemplate(footerId, true);
    const target = footerTemplates.find(f => f.id === footerId);
    dispatchToast(
      'Footer Aplicado en Tienda',
      target
        ? `"${target.name}" ya está activo y visible en el front-end de la tienda.`
        : 'Footer aplicado a la tienda.',
      'success'
    );
  };

  const setGlobalFooterId = (footerId: string | null) => {
    setGlobalFooterIdState(footerId);
    if (footerId) {
      setTemplates(prev =>
        prev.map(t =>
          t.id === activeTemplateId && (!t.footerSource || t.footerSource === 'preset')
            ? { ...t, footerSource: 'global', customFooterId: undefined }
            : t
        )
      );
    }
    const target = footerTemplates.find(f => f.id === footerId);
    dispatchToast(
      'Footer Global Actualizado',
      target
        ? `"${target.name}" ahora es el footer global por defecto.`
        : 'Se desactivó el footer global por defecto.',
      'success'
    );
  };

  const resolveEffectiveFooter = (
    source?: StoreFooterSource,
    customFooterId?: string
  ): StoreFooterTemplate | null => {
    if (source === 'custom' && customFooterId) {
      return (
        footerTemplates.find(f => f.id === customFooterId) ||
        (globalFooterId ? footerTemplates.find(f => f.id === globalFooterId) || null : null)
      );
    }
    if (source === 'global') {
      if (!globalFooterId) return footerTemplates[0] || null;
      return footerTemplates.find(f => f.id === globalFooterId) || footerTemplates[0] || null;
    }
    return null;
  };

  const mutateEditingFooter = (
    mutator: (footer: StoreFooterTemplate) => StoreFooterTemplate
  ) => {
    if (!activeEditingFooterId) return;
    pushHistorySnapshot();
    const now = new Date().toISOString();
    setFooterTemplates(prev =>
      prev.map(f =>
        f.id === activeEditingFooterId ? { ...mutator(f), updatedAt: now } : f
      )
    );
    ensureFooterBoundToActiveTemplate(activeEditingFooterId, false);
  };

  const createFooterTemplate: StoreBuilderContextType['createFooterTemplate'] = (input) => {
    const now = new Date().toISOString();
    const starter =
      (input?.starterId && footerTemplates.find(f => f.id === input.starterId)) ||
      FACTORY_FOOTER_TEMPLATES[0];
    const cloned = structuredClone(starter);
    cloned.id = `ftr-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
    cloned.name = input?.name?.trim() || `Nuevo Footer ${footerTemplates.length + 1}`;
    cloned.createdAt = now;
    cloned.updatedAt = now;
    setFooterTemplates(prev => [cloned, ...prev]);
    if (input?.assignAsGlobal) {
      setGlobalFooterIdState(cloned.id);
    }
    dispatchToast('Footer Creado', `"${cloned.name}" listo para editar.`, 'success');
    return cloned;
  };

  const convertPresetFooterToEditable: StoreBuilderContextType['convertPresetFooterToEditable'] = (
    variant,
    config,
    name,
    assignToActiveTemplate = true
  ) => {
    const created = convertPresetToFooterTemplate(variant, config, name);
    setFooterTemplates(prev => [created, ...prev]);
    if (assignToActiveTemplate) {
      updateActiveTemplateMeta({
        footerSource: 'custom',
        customFooterId: created.id,
      });
    }
    setActiveEditingFooterId(created.id);
    dispatchToast(
      'Footer Convertido',
      `Se creó "${created.name}" en el constructor visual.`,
      'success'
    );
    return created;
  };

  const openActiveThemeFooterEditor = () => {
    const effective = resolveEffectiveFooter(
      activeTemplate.footerSource,
      activeTemplate.customFooterId
    );
    if (effective) {
      setActiveEditingFooterId(effective.id);
      return;
    }
    // Tema en modo preset nativo: abrir/crear su footer editable con la paleta exacta del tema
    const themeDraftId = `ftr-theme-${activeTemplate.id}`;
    const existingDraft = footerTemplates.find(f => f.id === themeDraftId);
    if (existingDraft) {
      setActiveEditingFooterId(existingDraft.id);
      return;
    }
    const variant: StoreFooterVariant = activeTemplate.footerVariant || 'default';
    const created = convertPresetToFooterTemplate(
      variant,
      activeTemplate.footerConfig,
      `${activeTemplate.name} · Footer`,
      themeDraftId
    );
    setFooterTemplates(prev => [created, ...prev]);
    setActiveEditingFooterId(created.id);
  };

  const duplicateFooterTemplate = (footerId: string): StoreFooterTemplate | null => {
    const source = footerTemplates.find(f => f.id === footerId);
    if (!source) return null;
    const now = new Date().toISOString();
    const cloned = structuredClone(source);
    cloned.id = `ftr-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
    cloned.name = `${source.name} (Copia)`;
    cloned.createdAt = now;
    cloned.updatedAt = now;
    setFooterTemplates(prev => [cloned, ...prev]);
    dispatchToast('Footer Duplicado', `Se creó "${cloned.name}".`, 'info');
    return cloned;
  };

  const deleteFooterTemplate = (footerId: string) => {
    setFooterTemplates(prev => {
      const next = prev.filter(f => f.id !== footerId);
      if (globalFooterId === footerId) {
        setGlobalFooterIdState(next[0]?.id || null);
      }
      return next;
    });
    if (activeEditingFooterId === footerId) {
      setActiveEditingFooterId(null);
    }
    setTemplates(prev =>
      prev.map(t =>
        t.customFooterId === footerId
          ? { ...t, footerSource: 'preset', customFooterId: undefined }
          : t
      )
    );
    dispatchToast('Footer Eliminado', 'El footer fue eliminado de la biblioteca.', 'info');
  };

  const updateFooterTemplateMeta: StoreBuilderContextType['updateFooterTemplateMeta'] = (
    footerId,
    partial
  ) => {
    const now = new Date().toISOString();
    setFooterTemplates(prev =>
      prev.map(f => (f.id === footerId ? { ...f, ...partial, updatedAt: now } : f))
    );
  };

  const updateFooterBand: StoreBuilderContextType['updateFooterBand'] = (bandId, partial) => {
    mutateEditingFooter(f => ({
      ...f,
      bands: {
        ...f.bands,
        [bandId]: {
          ...f.bands[bandId],
          ...partial,
        },
      },
    }));
  };

  const addFooterWidget: StoreBuilderContextType['addFooterWidget'] = (
    type,
    bandId = selectedFooterBand,
    colId = selectedFooterColumn
  ) => {
    if (!activeEditingFooterId) return null;
    const created = createDefaultFooterWidget(type);
    mutateEditingFooter(f => {
      const band = f.bands[bandId];
      return {
        ...f,
        bands: {
          ...f.bands,
          [bandId]: {
            ...band,
            enabled: true,
            columns: {
              ...band.columns,
              [colId]: [...band.columns[colId], created],
            },
          },
        },
      };
    });
    setSelectedFooterBand(bandId);
    setSelectedFooterColumn(colId);
    setSelectedFooterWidgetId(created.id);
    return created;
  };

  const updateFooterWidget: StoreBuilderContextType['updateFooterWidget'] = (widgetId, updater) => {
    mutateEditingFooter(f => {
      const bands = { ...f.bands };
      (['ribbon', 'main', 'bottom'] as FooterBandId[]).forEach(bId => {
        const band = bands[bId];
        let changed = false;
        const nextCols = { ...band.columns };
        (['col1', 'col2', 'col3', 'col4'] as FooterColumnId[]).forEach(cId => {
          const list = band.columns[cId];
          if (list.some(w => w.id === widgetId)) {
            changed = true;
            nextCols[cId] = list.map(w => (w.id === widgetId ? updater(w) : w));
          }
        });
        if (changed) {
          bands[bId] = { ...band, columns: nextCols };
        }
      });
      return { ...f, bands };
    });
  };

  const moveFooterWidget: StoreBuilderContextType['moveFooterWidget'] = (widgetId, direction) => {
    mutateEditingFooter(f => {
      const bands = { ...f.bands };
      (['ribbon', 'main', 'bottom'] as FooterBandId[]).forEach(bId => {
        const band = bands[bId];
        (['col1', 'col2', 'col3', 'col4'] as FooterColumnId[]).forEach(cId => {
          const list = band.columns[cId];
          const idx = list.findIndex(w => w.id === widgetId);
          if (idx >= 0) {
            const nextIdx = idx + direction;
            if (nextIdx >= 0 && nextIdx < list.length) {
              const copy = [...list];
              const [moved] = copy.splice(idx, 1);
              copy.splice(nextIdx, 0, moved);
              bands[bId] = {
                ...band,
                columns: { ...band.columns, [cId]: copy },
              };
            }
          }
        });
      });
      return { ...f, bands };
    });
  };

  const moveFooterWidgetToSlot: StoreBuilderContextType['moveFooterWidgetToSlot'] = (
    widgetId,
    targetBand,
    targetCol
  ) => {
    mutateEditingFooter(f => {
      let extracted: FooterWidget | null = null;
      const bands = structuredClone(f.bands);
      (['ribbon', 'main', 'bottom'] as FooterBandId[]).forEach(bId => {
        (['col1', 'col2', 'col3', 'col4'] as FooterColumnId[]).forEach(cId => {
          const idx = bands[bId].columns[cId].findIndex(w => w.id === widgetId);
          if (idx >= 0) {
            const [item] = bands[bId].columns[cId].splice(idx, 1);
            extracted = item;
          }
        });
      });
      if (!extracted) return f;
      bands[targetBand].enabled = true;
      bands[targetBand].columns[targetCol].push(extracted);
      return { ...f, bands };
    });
    setSelectedFooterBand(targetBand);
    setSelectedFooterColumn(targetCol);
  };

  const duplicateFooterWidget: StoreBuilderContextType['duplicateFooterWidget'] = (widgetId) => {
    let newId: string | null = null;
    mutateEditingFooter(f => {
      const bands = structuredClone(f.bands);
      (['ribbon', 'main', 'bottom'] as FooterBandId[]).forEach(bId => {
        (['col1', 'col2', 'col3', 'col4'] as FooterColumnId[]).forEach(cId => {
          const idx = bands[bId].columns[cId].findIndex(w => w.id === widgetId);
          if (idx >= 0) {
            const cloned = structuredClone(bands[bId].columns[cId][idx]);
            cloned.id = `${cloned.type}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 5)}`;
            newId = cloned.id;
            bands[bId].columns[cId].splice(idx + 1, 0, cloned);
          }
        });
      });
      return { ...f, bands };
    });
    if (newId) setSelectedFooterWidgetId(newId);
    dispatchToast('Widget Duplicado', 'Se creó una copia exacta en la misma columna.', 'info');
  };

  const removeFooterWidget: StoreBuilderContextType['removeFooterWidget'] = (widgetId) => {
    mutateEditingFooter(f => {
      const bands = structuredClone(f.bands);
      (['ribbon', 'main', 'bottom'] as FooterBandId[]).forEach(bId => {
        (['col1', 'col2', 'col3', 'col4'] as FooterColumnId[]).forEach(cId => {
          bands[bId].columns[cId] = bands[bId].columns[cId].filter(w => w.id !== widgetId);
        });
      });
      return { ...f, bands };
    });
    if (selectedFooterWidgetId === widgetId) {
      setSelectedFooterWidgetId(null);
    }
  };

  const toggleFooterWidgetVisibility: StoreBuilderContextType['toggleFooterWidgetVisibility'] = (
    widgetId
  ) => {
    updateFooterWidget(widgetId, w => ({ ...w, isHidden: !w.isHidden }));
  };

  const lastPersistedJsonRef = useRef<string | null>(null);
  const lastLocalWriteAtRef = useRef<number>(0);
  const latestStateRef = useRef<PersistedBuilderState>({
    activeTemplateId,
    templates,
    customPages,
    headerTemplates,
    globalHeaderId,
    footerTemplates,
    globalFooterId,
  });
  latestStateRef.current = {
    activeTemplateId,
    templates,
    customPages,
    headerTemplates,
    globalHeaderId,
    footerTemplates,
    globalFooterId,
  };

  const saveBuilderNow = async (): Promise<{
    ok: boolean;
    syncedToServer: boolean;
    reason?: string;
  }> => {
    try {
      const serialized = JSON.stringify(latestStateRef.current);
      lastPersistedJsonRef.current = serialized;
      lastLocalWriteAtRef.current = Date.now();
      return await forcePersistKeyToServer(BUILDER_STORAGE_KEY, serialized);
    } catch {
      return { ok: false, syncedToServer: false, reason: 'serialize_error' };
    }
  };

  const hasMountedBuilderPersistRef = useRef(false);

  // Persist immediately on any change (sin disparar escrituras en el montaje inicial ni rebotar eventos remotos)
  useEffect(() => {
    try {
      const snapshot: PersistedBuilderState = {
        activeTemplateId,
        templates,
        customPages,
        headerTemplates,
        globalHeaderId,
        footerTemplates,
        globalFooterId,
      };
      const serialized = JSON.stringify(snapshot);
      if (!hasMountedBuilderPersistRef.current) {
        hasMountedBuilderPersistRef.current = true;
        lastPersistedJsonRef.current = serialized;
        return;
      }
      if (lastPersistedJsonRef.current === serialized) return;
      lastPersistedJsonRef.current = serialized;
      lastLocalWriteAtRef.current = Date.now();
      localStorage.setItem(BUILDER_STORAGE_KEY, serialized);
    } catch {
      // Ignore quota errors
    }
  }, [
    activeTemplateId,
    templates,
    customPages,
    headerTemplates,
    globalHeaderId,
    footerTemplates,
    globalFooterId,
  ]);

  // Live sync across devices when admin updates storefront design, active template, or pages
  useEffect(() => {
    const handleStorage = (e: StorageEvent) => {
      if (e.key !== BUILDER_STORAGE_KEY || isBuilderOpen) return;
      if (e.newValue && e.newValue === lastPersistedJsonRef.current) return;
      if (Date.now() - lastLocalWriteAtRef.current < 1500) return;
      const fresh = loadPersistedBuilder();
      if (!fresh) return;
      const nextSnapshot: PersistedBuilderState = {
        activeTemplateId: fresh.activeTemplateId,
        templates: fresh.templates,
        customPages: Array.isArray(fresh.customPages) ? fresh.customPages : customPages,
        headerTemplates: Array.isArray(fresh.headerTemplates) ? fresh.headerTemplates : headerTemplates,
        globalHeaderId: fresh.globalHeaderId !== undefined ? fresh.globalHeaderId : globalHeaderId,
        footerTemplates: Array.isArray(fresh.footerTemplates) ? fresh.footerTemplates : footerTemplates,
        globalFooterId: fresh.globalFooterId !== undefined ? fresh.globalFooterId : globalFooterId,
      };
      lastPersistedJsonRef.current = JSON.stringify(nextSnapshot);
      setTemplates(fresh.templates);
      setActiveTemplateId(fresh.activeTemplateId);
      if (Array.isArray(fresh.customPages)) {
        setCustomPages(fresh.customPages);
      }
      if (Array.isArray(fresh.headerTemplates)) {
        setHeaderTemplates(fresh.headerTemplates);
      }
      if (fresh.globalHeaderId !== undefined) {
        setGlobalHeaderIdState(fresh.globalHeaderId);
      }
      if (Array.isArray(fresh.footerTemplates)) {
        setFooterTemplates(fresh.footerTemplates);
      }
      if (fresh.globalFooterId !== undefined) {
        setGlobalFooterIdState(fresh.globalFooterId);
      }
    };
    window.addEventListener('storage', handleStorage);
    return () => window.removeEventListener('storage', handleStorage);
  }, [isBuilderOpen]);

  const generateUniqueSlug = (rawTitleOrSlug: string, excludePageId?: string): string => {
    const base = toProductSlug(rawTitleOrSlug, 'pagina') || 'pagina';
    const existing = new Set(
      customPages.filter(p => p.id !== excludePageId).map(p => p.slug.toLowerCase())
    );
    if (!existing.has(base)) return base;
    let counter = 2;
    while (existing.has(`${base}-${counter}`)) {
      counter++;
    }
    return `${base}-${counter}`;
  };

  const createCustomPage: StoreBuilderContextType['createCustomPage'] = ({
    title,
    slug,
    themeMode = 'light',
    starter = 'promo',
  }) => {
    const now = new Date().toISOString();
    const id = `page-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    const cleanTitle = title.trim() || 'Nueva Página';
    const finalSlug = generateUniqueSlug(slug?.trim() || cleanTitle);

    let initialBlocks: StoreBlock[] = [];
    if (starter === 'promo') {
      initialBlocks = [
        createDefaultBlock('text'),
        createDefaultBlock('paragraph'),
        createDefaultBlock('image'),
        createDefaultBlock('button'),
      ];
    } else if (starter === 'story') {
      initialBlocks = [
        createDefaultBlock('image'),
        createDefaultBlock('text'),
        createDefaultBlock('paragraph'),
        createDefaultBlock('video'),
      ];
    }

    const created: CustomPage = {
      id,
      title: cleanTitle,
      slug: finalSlug,
      status: 'published',
      themeMode,
      footerTheme: themeMode,
      accentColor: storeTemplate.accentColor || '#e11d48',
      buttonColor: storeTemplate.buttonColor || storeTemplate.accentColor || '#e11d48',
      buttonTextColor: storeTemplate.buttonTextColor || '#ffffff',
      autoButtonContrast: Boolean(storeTemplate.autoButtonContrast),
      showStoreHeader: true,
      showStoreFooter: true,
      headerSource: 'global',
      footerSource: 'global',
      blocks: initialBlocks,
      seo: {
        ogTitle: cleanTitle,
        ogDescription: `Descubre ${cleanTitle} en nuestra tienda oficial.`,
        ogImage: '',
        ogType: 'website',
      },
      createdAt: now,
      updatedAt: now,
    };

    setCustomPages(prev => [created, ...prev]);
    dispatchToast('Página Creada', `URL corta lista: /p/${finalSlug}`, 'success');
    return created;
  };

  const updateCustomPage = (pageId: string, partial: Partial<CustomPage>) => {
    setCustomPages(prev =>
      prev.map(p =>
        p.id === pageId
          ? {
              ...p,
              ...partial,
              updatedAt: new Date().toISOString(),
            }
          : p
      )
    );
  };

  const deleteCustomPage = (pageId: string) => {
    setCustomPages(prev => prev.filter(p => p.id !== pageId));
    if (activeEditingPageId === pageId) {
      setActiveEditingPageId(null);
      setSelectedBlockId(null);
    }
    dispatchToast('Página Eliminada', 'La página fue eliminada del sistema.', 'info');
  };

  const duplicateCustomPage = (pageId: string): CustomPage | null => {
    const source = customPages.find(p => p.id === pageId);
    if (!source) return null;
    const now = new Date().toISOString();
    const cloned = structuredClone(source);
    cloned.id = `page-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    cloned.title = `${source.title} (Copia)`;
    cloned.slug = generateUniqueSlug(`${source.slug}-copia`);
    cloned.status = 'draft';
    cloned.createdAt = now;
    cloned.updatedAt = now;
    setCustomPages(prev => [cloned, ...prev]);
    dispatchToast('Página Duplicada', `Se creó el borrador /p/${cloned.slug}.`, 'info');
    return cloned;
  };

  const selectTemplate = (templateId: string) => {
    const target = templates.find(t => t.id === templateId);
    if (!target) return;
    setActiveEditingPageId(null);
    setActiveEditingHeaderIdState(null);
    setActiveEditingFooterIdState(null);
    setActiveTemplateId(templateId);
    setSelectedBlockId(null);
    dispatchToast(
      'Plantilla Aplicada',
      `Ahora estás usando "${target.name}". Todos sus bloques son 100% editables.`,
      'success'
    );
  };

  const updateActiveTemplateMeta = (
    partial: Partial<
      Pick<
        StoreTemplate,
        | 'name'
        | 'themeMode'
        | 'footerTheme'
        | 'pageBgColor'
        | 'contrastLevel'
        | 'headerSource'
        | 'customHeaderId'
        | 'footerSource'
        | 'customFooterId'
        | 'headerVariant'
        | 'footerVariant'
        | 'headerConfig'
        | 'footerConfig'
        | 'accentColor'
        | 'buttonColor'
        | 'buttonTextColor'
        | 'autoButtonContrast'
        | 'showHeaderCartButton'
      >
    >
  ) => {
    if (activeEditingPageId) {
      setCustomPages(prev =>
        prev.map(p => {
          if (p.id !== activeEditingPageId) return p;
          const { name, ...rest } = partial;
          return {
            ...p,
            ...rest,
            ...(name !== undefined ? { title: name } : {}),
            updatedAt: new Date().toISOString(),
          };
        })
      );
      return;
    }
    setTemplates(prev =>
      prev.map(t => (t.id === activeTemplateId ? { ...t, ...partial } : t))
    );
  };

  const resetActiveTemplateToFactory = () => {
    if (activeEditingPageId) {
      setCustomPages(prev =>
        prev.map(p =>
          p.id === activeEditingPageId
            ? { ...p, blocks: [], updatedAt: new Date().toISOString() }
            : p
        )
      );
      setSelectedBlockId(null);
      dispatchToast('Lienzo Limpiado', 'Se vaciaron los bloques de la página actual.', 'info');
      return;
    }
    const factory = FACTORY_TEMPLATES.find(f => f.id === storeTemplate.id) || FACTORY_TEMPLATES[0];
    const cloned = structuredClone(factory);
    setTemplates(prev =>
      prev.map(t => (t.id === storeTemplate.id ? { ...cloned, id: storeTemplate.id } : t))
    );
    setSelectedBlockId(null);
    dispatchToast(
      'Plantilla Restaurada',
      `Se restableció el diseño original de "${factory.name}".`,
      'info'
    );
  };

  const mutateActiveBlocks = (mutator: (blocks: StoreBlock[]) => StoreBlock[]) => {
    pushHistorySnapshot();
    if (activeEditingPageId) {
      setCustomPages(prev =>
        prev.map(p =>
          p.id === activeEditingPageId
            ? { ...p, blocks: mutator(p.blocks), updatedAt: new Date().toISOString() }
            : p
        )
      );
      return;
    }
    setTemplates(prev =>
      prev.map(t => (t.id === storeTemplate.id ? { ...t, blocks: mutator(t.blocks) } : t))
    );
  };

  const addBlock = (type: StoreBlockType, afterBlockId?: string): StoreBlock => {
    const created = createDefaultBlock(type);
    mutateActiveBlocks(blocks => {
      if (!afterBlockId) return [...blocks, created];
      if (afterBlockId === '__TOP__') return [created, ...blocks];
      const idx = blocks.findIndex(b => b.id === afterBlockId);
      if (idx < 0) return [...blocks, created];
      const copy = [...blocks];
      copy.splice(idx + 1, 0, created);
      return copy;
    });
    setSelectedBlockId(created.id);
    return created;
  };

  const updateBlock = (blockId: string, updater: (prev: StoreBlock) => StoreBlock) => {
    mutateActiveBlocks(blocks => blocks.map(b => (b.id === blockId ? updater(b) : b)));
  };

  const moveBlock = (blockId: string, direction: -1 | 1) => {
    mutateActiveBlocks(blocks => {
      const idx = blocks.findIndex(b => b.id === blockId);
      const nextIdx = idx + direction;
      if (idx < 0 || nextIdx < 0 || nextIdx >= blocks.length) return blocks;
      const copy = [...blocks];
      const [moved] = copy.splice(idx, 1);
      copy.splice(nextIdx, 0, moved);
      return copy;
    });
  };

  const reorderBlock = (fromIndex: number, toIndex: number) => {
    if (fromIndex === toIndex || fromIndex < 0 || toIndex < 0) return;
    mutateActiveBlocks(blocks => {
      if (fromIndex >= blocks.length || toIndex >= blocks.length) return blocks;
      const copy = [...blocks];
      const [moved] = copy.splice(fromIndex, 1);
      copy.splice(toIndex, 0, moved);
      return copy;
    });
  };

  const duplicateBlock = (blockId: string) => {
    let newId: string | null = null;
    mutateActiveBlocks(blocks => {
      const idx = blocks.findIndex(b => b.id === blockId);
      if (idx < 0) return blocks;
      const cloned = structuredClone(blocks[idx]);
      cloned.id = `${cloned.type}-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`;
      newId = cloned.id;
      const copy = [...blocks];
      copy.splice(idx + 1, 0, cloned);
      return copy;
    });
    if (newId) setSelectedBlockId(newId);
    dispatchToast('Widget Duplicado', 'Se creó una copia exacta debajo del bloque original.', 'info');
  };

  const removeBlock = (blockId: string) => {
    mutateActiveBlocks(blocks => blocks.filter(b => b.id !== blockId));
    if (selectedBlockId === blockId) {
      setSelectedBlockId(null);
    }
  };

  const toggleBlockVisibility = (blockId: string) => {
    mutateActiveBlocks(blocks =>
      blocks.map(b =>
        b.id === blockId
          ? ({
              ...b,
              advanced: { ...b.advanced, isHidden: !b.advanced.isHidden },
            } as StoreBlock)
          : b
      )
    );
  };

  const STYLE_KEYS = [
    'bgColor',
    'textColor',
    'borderColor',
    'borderWidth',
    'borderRadiusPx',
    'accentColor',
    'accentPosition',
    'leftBorderAccent',
    'paddingX',
    'paddingY',
    'paddingPx',
    'shadow',
    'variant',
    'fontWeight',
    'letterSpacing',
    'lineHeight',
    'objectFit',
    'aspectRatio',
    'cardStyle',
    'style',
    'visualStyle',
    'bgTone',
    'advanced',
  ];

  const copyBlockStyles = (block: StoreBlock) => {
    const payload: Record<string, unknown> = {};
    const rec = block as unknown as Record<string, unknown>;
    for (const k of STYLE_KEYS) {
      if (rec[k] !== undefined) {
        payload[k] = structuredClone(rec[k]);
      }
    }
    setCopiedStyles({ sourceType: block.type, payload });
    dispatchToast('Estilos Copiados', 'Ahora puedes pegarlos en otro widget del lienzo.', 'success');
  };

  const pasteBlockStyles = (blockId: string) => {
    if (!copiedStyles) return;
    mutateActiveBlocks(blocks =>
      blocks.map(b => {
        if (b.id !== blockId) return b;
        const next = { ...(b as unknown as Record<string, unknown>) };
        if (b.type === copiedStyles.sourceType) {
          for (const [k, v] of Object.entries(copiedStyles.payload)) {
            next[k] = structuredClone(v);
          }
        } else {
          // Cross-type: apply shared visual tokens safely
          const sharedKeys = [
            'bgColor',
            'textColor',
            'borderColor',
            'borderWidth',
            'borderRadiusPx',
            'accentColor',
            'shadow',
            'advanced',
          ];
          for (const k of sharedKeys) {
            if (copiedStyles.payload[k] !== undefined && k in next) {
              next[k] = structuredClone(copiedStyles.payload[k]);
            }
          }
        }
        return next as unknown as StoreBlock;
      })
    );
    dispatchToast('Estilos Pegados', 'Se aplicaron los estilos copiados al bloque.', 'success');
  };

  const trackPageView = (slug: string) => {
    setCustomPages(prev =>
      prev.map(p => {
        if (p.slug.toLowerCase() !== slug.toLowerCase()) return p;
        const current = p.analytics || { views: 0, ctaClicks: 0 };
        return {
          ...p,
          analytics: {
            ...current,
            views: current.views + 1,
            lastVisitedAt: new Date().toISOString(),
          },
        };
      })
    );
  };

  const trackPageCtaClick = (slug: string) => {
    setCustomPages(prev =>
      prev.map(p => {
        if (p.slug.toLowerCase() !== slug.toLowerCase()) return p;
        const current = p.analytics || { views: 0, ctaClicks: 0 };
        return {
          ...p,
          analytics: {
            ...current,
            ctaClicks: current.ctaClicks + 1,
          },
        };
      })
    );
  };

  return (
    <StoreBuilderContext.Provider
      value={{
        templates,
        activeTemplateId: activeTemplate.id,
        activeTemplate,
        selectTemplate,
        updateActiveTemplateMeta,
        resetActiveTemplateToFactory,
        headerTemplates,
        globalHeaderId,
        setGlobalHeaderId,
        activeEditingHeaderId,
        setActiveEditingHeaderId,
        activeEditingHeader,
        selectedHeaderWidgetId,
        setSelectedHeaderWidgetId,
        selectedHeaderRow,
        setSelectedHeaderRow,
        selectedHeaderZone,
        setSelectedHeaderZone,
        createHeaderTemplate,
        convertPresetHeaderToEditable,
        duplicateHeaderTemplate,
        deleteHeaderTemplate,
        updateHeaderTemplateMeta,
        updateHeaderRow,
        updateHeaderMobileDrawer,
        addHeaderWidget,
        updateHeaderWidget,
        moveHeaderWidget,
        moveHeaderWidgetToZone,
        duplicateHeaderWidget,
        removeHeaderWidget,
        toggleHeaderWidgetVisibility,
        resolveEffectiveHeader,
        openActiveThemeHeaderEditor,
        footerTemplates,
        globalFooterId,
        setGlobalFooterId,
        activeEditingFooterId,
        setActiveEditingFooterId,
        activeEditingFooter,
        selectedFooterWidgetId,
        setSelectedFooterWidgetId,
        selectedFooterBand,
        setSelectedFooterBand,
        selectedFooterColumn,
        setSelectedFooterColumn,
        createFooterTemplate,
        convertPresetFooterToEditable,
        duplicateFooterTemplate,
        deleteFooterTemplate,
        updateFooterTemplateMeta,
        updateFooterBand,
        addFooterWidget,
        updateFooterWidget,
        moveFooterWidget,
        moveFooterWidgetToSlot,
        duplicateFooterWidget,
        removeFooterWidget,
        toggleFooterWidgetVisibility,
        resolveEffectiveFooter,
        openActiveThemeFooterEditor,
        applyHeaderToActiveTemplate,
        applyFooterToActiveTemplate,
        saveBuilderNow,
        customPages,
        activeEditingPageId,
        setActiveEditingPageId,
        activeEditingPage,
        createCustomPage,
        updateCustomPage,
        deleteCustomPage,
        duplicateCustomPage,
        generateUniqueSlug,
        isBuilderOpen,
        setIsBuilderOpen,
        previewViewport,
        setPreviewViewport,
        selectedBlockId,
        setSelectedBlockId,
        addBlock,
        updateBlock,
        moveBlock,
        reorderBlock,
        duplicateBlock,
        removeBlock,
        toggleBlockVisibility,
        canUndo: historyPast.length > 0,
        canRedo: historyFuture.length > 0,
        undo,
        redo,
        copiedStyleType: copiedStyles?.sourceType || null,
        copyBlockStyles,
        pasteBlockStyles,
        trackPageView,
        trackPageCtaClick,
      }}
    >
      {children}
    </StoreBuilderContext.Provider>
  );
};

export const useStoreBuilder = () => {
  const ctx = useContext(StoreBuilderContext);
  if (!ctx) {
    throw new Error('useStoreBuilder must be used within a StoreBuilderProvider');
  }
  return ctx;
};
