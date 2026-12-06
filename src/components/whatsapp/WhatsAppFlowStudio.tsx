import React, { useMemo, useState } from 'react';
import {
  Bot,
  Code2,
  Copy,
  CornerUpLeft,
  ExternalLink,
  Eye,
  GitBranch,
  Images,
  List,
  MapPin,
  MousePointerClick,
  Phone,
  Plus,
  RotateCcw,
  ShoppingBag,
  Sparkles,
  Store,
  Trash2,
  UserRound,
  Workflow,
} from 'lucide-react';
import {
  WhatsAppCarouselCard,
  WhatsAppFlowNode,
  WhatsAppInteractionType,
} from '../../types/whatsapp';
import { Product } from '../../types/catalog';
import { Tenant } from '../../types/settings';

interface WhatsAppFlowStudioProps {
  nodes: WhatsAppFlowNode[];
  selectedNodeId: string;
  storefrontBaseUrl: string;
  brandName: string;
  primaryColor: string;
  products: Product[];
  tenants: Tenant[];
  onSelectNode: (nodeId: string) => void;
  onUpdateNode: (nodeId: string, patch: Partial<WhatsAppFlowNode>) => void;
  onAddNode: (node: WhatsAppFlowNode) => void;
  onDeleteNode: (nodeId: string) => void;
  onRestoreDefaults: () => void;
  onCopySuccess?: (label: string) => void;
}

interface MessageTypeItem {
  id: WhatsAppInteractionType;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  hint: string;
}

const MESSAGE_TYPES: MessageTypeItem[] = [
  { id: 'buttons', label: 'Botones', icon: MousePointerClick, hint: 'Hasta 3 botones de respuesta rápida' },
  { id: 'list', label: 'Lista', icon: List, hint: 'Menú desplegable de hasta 10 opciones' },
  { id: 'cta_url', label: 'CTA URL', icon: ExternalLink, hint: 'Botón que abre tu Tienda Online o enlace' },
  { id: 'flow', label: 'Flow', icon: Workflow, hint: 'Formulario o tienda nativa dentro de WhatsApp' },
  { id: 'location', label: 'Ubicación', icon: MapPin, hint: 'Enviar mapa del local o pedir GPS' },
  { id: 'contacts', label: 'Contacto', icon: UserRound, hint: 'Tarjeta vCard con teléfono y empresa' },
  { id: 'call', label: 'Llamada', icon: Phone, hint: 'Botón de llamada o permiso de voz' },
  { id: 'product', label: 'Producto', icon: ShoppingBag, hint: 'Tarjeta de 1 producto del catálogo' },
  { id: 'catalog', label: 'Catálogo', icon: Store, hint: 'Abre tu catálogo dentro de WhatsApp' },
  { id: 'carousel', label: 'Carrusel', icon: Images, hint: '2 a 10 tarjetas deslizables con foto y botón' },
];

export function buildOctuviaApiPayload(
  node: WhatsAppFlowNode,
  storefrontBaseUrl: string
): Record<string, unknown> {
  const type = node.interactionType || 'buttons';
  const body = node.messageBody || '';
  const resolveUrl = (raw?: string) =>
    String(raw || '')
      .replace(/\{\{link_tienda\}\}/gi, storefrontBaseUrl || '')
      .trim();

  if (type === 'cta_url') {
    return {
      type: 'interactive',
      interactive: {
        type: 'cta_url',
        ...(node.headerText ? { header: node.headerText } : {}),
        body: body || 'MI TIENDA',
        ...(node.footerText ? { footer: node.footerText } : {}),
        cta_url: {
          display_text: node.ctaLabel || 'Ver tienda',
          url: resolveUrl(node.ctaUrl),
        },
      },
    };
  }

  if (type === 'buttons') {
    return {
      type: 'interactive',
      interactive: {
        type: 'buttons',
        ...(node.headerText ? { header: node.headerText } : {}),
        body,
        ...(node.footerText ? { footer: node.footerText } : {}),
        buttons: (node.options || []).slice(0, 3).map((opt, idx) => ({
          id: opt.nextNodeId ? `node:${opt.nextNodeId}` : opt.id || `btn_${idx + 1}`,
          title: (opt.label || `Botón ${idx + 1}`).slice(0, 20),
        })),
      },
    };
  }

  if (type === 'list') {
    return {
      type: 'interactive',
      interactive: {
        type: 'list',
        ...(node.headerText ? { header: node.headerText } : {}),
        body,
        ...(node.footerText ? { footer: node.footerText } : {}),
        list: {
          button_text: (node.listButtonText || 'Ver opciones').slice(0, 20),
          sections: [
            {
              title: (node.listSectionTitle || 'Opciones disponibles').slice(0, 24),
              rows: (node.options || []).slice(0, 10).map((opt, idx) => ({
                id: opt.nextNodeId ? `node:${opt.nextNodeId}` : opt.id || `row_${idx + 1}`,
                title: (opt.label || `Opción ${idx + 1}`).slice(0, 24),
                ...(opt.description ? { description: opt.description.slice(0, 72) } : {}),
              })),
            },
          ],
        },
      },
    };
  }

  if (type === 'carousel') {
    return {
      type: 'interactive',
      interactive: {
        type: 'carousel',
        body: body || 'Explora nuestras opciones',
        carousel: {
          cards: (node.carouselCards || []).slice(0, 10).map((card, idx) => ({
            card_index: idx,
            header: { type: 'image', url: card.imageUrl || '' },
            ...(card.bodyText ? { body: card.bodyText.slice(0, 160) } : {}),
            cta_url: {
              display_text: (card.buttonText || 'Ver más').slice(0, 20),
              url: resolveUrl(card.url),
            },
          })),
        },
      },
    };
  }

  if (type === 'flow') {
    return {
      type: 'interactive',
      interactive: {
        type: 'flow',
        ...(node.headerText ? { header: node.headerText } : {}),
        body: body || 'Abre nuestra experiencia dentro de WhatsApp',
        ...(node.footerText ? { footer: node.footerText } : {}),
        flow: {
          flow_id: node.flowMeta?.flowId || '',
          flow_cta: (node.flowMeta?.flowCta || 'Abrir tienda').slice(0, 20),
          ...(node.flowMeta?.flowAction ? { flow_action: node.flowMeta.flowAction } : {}),
          ...(node.flowMeta?.screen ? { screen: node.flowMeta.screen } : {}),
          ...(node.flowMeta?.mode ? { mode: node.flowMeta.mode } : {}),
        },
      },
    };
  }

  if (type === 'location') {
    if (node.locationMode === 'request') {
      return {
        type: 'interactive',
        interactive: {
          type: 'location_request',
          body: body || 'Compártenos tu ubicación GPS para continuar.',
        },
      };
    }
    return {
      type: 'location',
      location: {
        latitude: Number(node.locationLat ?? -12.046374),
        longitude: Number(node.locationLng ?? -77.042793),
        name: node.locationName || 'Nuestra Sucursal',
        address: node.locationAddress || '',
      },
    };
  }

  if (type === 'contacts') {
    return {
      type: 'contacts',
      contacts: [
        {
          name: { formatted_name: node.contactCard?.name || 'Atención al Cliente' },
          ...(node.contactCard?.organization ? { org: { company: node.contactCard.organization } } : {}),
          ...(node.contactCard?.phone ? { phones: [{ phone: node.contactCard.phone, type: 'WORK' }] } : {}),
        },
      ],
    };
  }

  if (type === 'call') {
    return {
      type: 'interactive',
      interactive: {
        type: 'call_permission',
        body: body || '¿Podemos llamarte por WhatsApp para ayudarte con tu pedido?',
        ...(node.callMeta?.phoneNumber ? { phone_number: node.callMeta.phoneNumber } : {}),
      },
    };
  }

  if (type === 'product') {
    return {
      type: 'interactive',
      interactive: {
        type: 'product',
        body: body || node.productMeta?.productName || 'Mira este producto destacado',
        ...(node.footerText ? { footer: node.footerText } : {}),
        product: {
          catalog_id: node.productMeta?.catalogId || '',
          product_retailer_id: node.productMeta?.productRetailerId || '',
        },
      },
    };
  }

  if (type === 'catalog') {
    return {
      type: 'interactive',
      interactive: {
        type: 'catalog_message',
        body: body || 'Explora nuestra tienda completa sin salir de WhatsApp 🛍️',
        ...(node.footerText ? { footer: node.footerText } : {}),
        ...(node.catalogMeta?.thumbnailProductRetailerId
          ? { catalog: { thumbnail_product_retailer_id: node.catalogMeta.thumbnailProductRetailerId } }
          : {}),
      },
    };
  }

  return {
    type: 'text',
    text: { body },
  };
}

function createEmptyCarouselCards(storefrontBaseUrl: string): WhatsAppCarouselCard[] {
  return [
    {
      id: `card_${Date.now()}_1`,
      imageUrl: '',
      bodyText: '',
      buttonText: 'Ver tienda',
      url: storefrontBaseUrl || 'https://example.com',
    },
    {
      id: `card_${Date.now()}_2`,
      imageUrl: '',
      bodyText: '',
      buttonText: 'Pedir ahora',
      url: storefrontBaseUrl || 'https://example.com',
    },
  ];
}

export const WhatsAppFlowStudio: React.FC<WhatsAppFlowStudioProps> = ({
  nodes,
  selectedNodeId,
  storefrontBaseUrl,
  brandName,
  primaryColor,
  products,
  tenants,
  onSelectNode,
  onUpdateNode,
  onAddNode,
  onDeleteNode,
  onRestoreDefaults,
  onCopySuccess,
}) => {
  const [previewTab, setPreviewTab] = useState<'preview' | 'api'>('preview');

  const selectedNode = useMemo(
    () => nodes.find((n) => n.id === selectedNodeId) || nodes[0] || null,
    [nodes, selectedNodeId]
  );

  const activeType: WhatsAppInteractionType = selectedNode?.interactionType || 'buttons';

  const apiPayload = useMemo(
    () => (selectedNode ? buildOctuviaApiPayload(selectedNode, storefrontBaseUrl) : {}),
    [selectedNode, storefrontBaseUrl]
  );
  const apiJsonString = useMemo(() => JSON.stringify(apiPayload, null, 2), [apiPayload]);

  const handleQuickCreate = (kind: 'cta_store' | 'carousel' | 'catalog' | 'buttons' | 'location') => {
    const uid = `step_${Date.now().toString(36)}`;
    const basePos = { x: 120 + (nodes.length % 3) * 320, y: 80 + Math.floor(nodes.length / 3) * 220 };

    if (kind === 'cta_store') {
      onAddNode({
        id: uid,
        title: 'Mi Tienda (Botón URL)',
        type: 'cta_url',
        enabled: true,
        triggerKeywords: ['tienda', 'carta', 'comprar'],
        messageBody: 'MI TIENDA',
        interactionType: 'cta_url',
        ctaLabel: 'Ver tienda',
        ctaUrl: storefrontBaseUrl || '',
        options: [],
        position: basePos,
      });
      return;
    }

    if (kind === 'catalog') {
      onAddNode({
        id: uid,
        title: 'Tienda dentro de WhatsApp',
        type: 'order_catalog',
        enabled: true,
        triggerKeywords: ['catalogo', 'catálogo', 'whatsapp tienda'],
        messageBody: `Explora los productos de *${brandName}* directamente dentro de WhatsApp y arma tu carrito 🛍️`,
        footerText: 'Toca el botón para ver el catálogo',
        interactionType: 'catalog',
        catalogMeta: { catalogTitle: `Catálogo ${brandName}` },
        options: [],
        position: basePos,
      });
      return;
    }

    if (kind === 'carousel') {
      const sampleCards: WhatsAppCarouselCard[] =
        products.slice(0, 3).length >= 2
          ? products.slice(0, 3).map((p, idx) => ({
              id: `card_${Date.now()}_${idx}`,
              imageUrl: p.imageUrl || '',
              bodyText: `${p.name} — S/ ${(p.hasSizes && p.sizes[0] ? p.sizes[0].price : p.basePrice).toFixed(2)}`,
              buttonText: 'Pedir ahora',
              url: storefrontBaseUrl || 'https://example.com',
            }))
          : createEmptyCarouselCards(storefrontBaseUrl);

      onAddNode({
        id: uid,
        title: 'Carrusel de Productos',
        type: 'custom',
        enabled: true,
        triggerKeywords: ['promos', 'destacados', 'combos'],
        messageBody: 'Desliza y elige tu favorito 👇',
        interactionType: 'carousel',
        carouselCards: sampleCards,
        options: [],
        position: basePos,
      });
      return;
    }

    if (kind === 'location') {
      const firstBranch = tenants[0];
      onAddNode({
        id: uid,
        title: 'Ubicación de Sucursal',
        type: 'send_location',
        enabled: true,
        triggerKeywords: ['ubicacion', 'direccion', 'mapa'],
        messageBody: 'Aquí nos encuentras 📍',
        interactionType: 'location',
        locationMode: 'send',
        locationLat: firstBranch?.operations?.latitude ?? -12.046374,
        locationLng: firstBranch?.operations?.longitude ?? -77.042793,
        locationName: firstBranch?.name || brandName,
        locationAddress: firstBranch?.operations?.address || '',
        options: [],
        position: basePos,
      });
      return;
    }

    onAddNode({
      id: uid,
      title: `Paso ${nodes.length + 1}`,
      type: 'custom',
      enabled: true,
      triggerKeywords: [],
      messageBody: '¿Cómo te podemos ayudar hoy?',
      interactionType: 'buttons',
      options: [
        { id: `opt_${Date.now()}_1`, label: 'Ver tienda', nextNodeId: 'store_link' },
        { id: `opt_${Date.now()}_2`, label: 'Hablar con asesor', nextNodeId: 'handoff' },
      ],
      position: basePos,
    });
  };

  const handleSelectMessageType = (nextType: WhatsAppInteractionType) => {
    if (!selectedNode) return;
    const patch: Partial<WhatsAppFlowNode> = { interactionType: nextType };
    if (nextType === 'cta_url') {
      if (!selectedNode.ctaLabel) patch.ctaLabel = 'Ver tienda';
      if (selectedNode.ctaUrl === undefined) patch.ctaUrl = storefrontBaseUrl || '';
      if (!selectedNode.messageBody) patch.messageBody = 'MI TIENDA';
    } else if (nextType === 'carousel') {
      if (!selectedNode.carouselCards || selectedNode.carouselCards.length < 2) {
        patch.carouselCards = createEmptyCarouselCards(storefrontBaseUrl);
      }
    } else if (nextType === 'list') {
      if (!selectedNode.listButtonText) patch.listButtonText = 'Ver opciones';
      if (!selectedNode.listSectionTitle) patch.listSectionTitle = 'Opciones disponibles';
    } else if (nextType === 'flow') {
      if (!selectedNode.flowMeta) {
        patch.flowMeta = { flowId: '', flowCta: 'Abrir tienda', flowAction: 'navigate', mode: 'published' };
      }
    } else if (nextType === 'location') {
      if (!selectedNode.locationMode) patch.locationMode = 'send';
    } else if (nextType === 'contacts') {
      if (!selectedNode.contactCard) {
        patch.contactCard = { name: brandName || 'Atención al Cliente', phone: '', organization: brandName };
      }
    } else if (nextType === 'call') {
      if (!selectedNode.callMeta) {
        patch.callMeta = { displayText: 'Llamar ahora', phoneNumber: '' };
      }
    } else if (nextType === 'product') {
      if (!selectedNode.productMeta) {
        patch.productMeta = { catalogId: '', productRetailerId: '' };
      }
    } else if (nextType === 'catalog') {
      if (!selectedNode.catalogMeta) {
        patch.catalogMeta = { catalogTitle: `Catálogo ${brandName}` };
      }
    }
    onUpdateNode(selectedNode.id, patch);
  };

  const handleAutoFillCarouselFromProducts = () => {
    if (!selectedNode) return;
    const withImages = products.filter((p) => p.isAvailable).slice(0, 6);
    if (withImages.length < 2) return;
    const cards: WhatsAppCarouselCard[] = withImages.map((p, idx) => ({
      id: `card_prod_${p.id}_${idx}`,
      imageUrl: p.imageUrl || '',
      bodyText: `${p.name} — S/ ${(p.hasSizes && p.sizes[0] ? p.sizes[0].price : p.basePrice).toFixed(2)}`.slice(0, 160),
      buttonText: 'Pedir ahora',
      url: storefrontBaseUrl || '',
    }));
    onUpdateNode(selectedNode.id, { carouselCards: cards });
  };

  const handleCopyJson = () => {
    void navigator.clipboard?.writeText(apiJsonString);
    onCopySuccess?.('JSON copiado al portapapeles');
  };

  return (
    <div className="grid grid-cols-1 xl:grid-cols-12 gap-4 items-start">
      {/* COLUMNA 1: PASOS DEL FLUJO (Navegador fácil) */}
      <div className="xl:col-span-3 rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 shadow-xs overflow-hidden flex flex-col">
        <div className="p-3.5 border-b border-zinc-100 dark:border-zinc-800 space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <GitBranch className="w-4 h-4 shrink-0" style={{ color: primaryColor }} />
              <h3 className="text-xs font-extrabold uppercase tracking-wider text-zinc-800 dark:text-zinc-100 truncate">
                Pasos ({nodes.length})
              </h3>
            </div>
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={onRestoreDefaults}
                title="Restaurar plantilla recomendada"
                className="p-1.5 rounded-lg border border-zinc-200 dark:border-zinc-700 text-zinc-500 hover:text-zinc-800 dark:hover:text-zinc-100 hover:bg-zinc-100 dark:hover:bg-zinc-800 transition-colors"
              >
                <RotateCcw className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => handleQuickCreate('buttons')}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-[11px] font-bold text-white shadow-xs whitespace-nowrap shrink-0"
                style={{ backgroundColor: primaryColor }}
              >
                <Plus className="w-3.5 h-3.5" />
                Nuevo
              </button>
            </div>
          </div>

          {/* Atajos de 1 clic para armar flujos súper rápido */}
          <div className="flex flex-wrap gap-1.5">
            <button
              type="button"
              onClick={() => handleQuickCreate('cta_store')}
              className="px-2 py-1 rounded-lg text-[10px] font-semibold bg-indigo-50 dark:bg-indigo-950/50 text-indigo-700 dark:text-indigo-300 border border-indigo-200/80 dark:border-indigo-800/60 hover:bg-indigo-100 dark:hover:bg-indigo-900/60 transition-colors"
            >
              + Botón Mi Tienda
            </button>
            <button
              type="button"
              onClick={() => handleQuickCreate('catalog')}
              className="px-2 py-1 rounded-lg text-[10px] font-semibold bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 border border-emerald-200/80 dark:border-emerald-800/60 hover:bg-emerald-100 dark:hover:bg-emerald-900/60 transition-colors"
            >
              + Tienda en WhatsApp
            </button>
            <button
              type="button"
              onClick={() => handleQuickCreate('carousel')}
              className="px-2 py-1 rounded-lg text-[10px] font-semibold bg-violet-50 dark:bg-violet-950/50 text-violet-700 dark:text-violet-300 border border-violet-200/80 dark:border-violet-800/60 hover:bg-violet-100 dark:hover:bg-violet-900/60 transition-colors"
            >
              + Carrusel
            </button>
          </div>
        </div>

        <div className="p-2 space-y-1.5 max-h-[650px] overflow-y-auto">
          {nodes.map((node, index) => {
            const isSelected = selectedNode?.id === node.id;
            const typeMeta = MESSAGE_TYPES.find((m) => m.id === (node.interactionType || 'buttons'));
            const TypeIcon = typeMeta?.icon || Bot;

            return (
              <div
                key={node.id}
                onClick={() => onSelectNode(node.id)}
                className={`group rounded-xl p-2.5 border cursor-pointer transition-all ${
                  isSelected
                    ? 'border-indigo-500 bg-indigo-50/70 dark:bg-indigo-950/40 shadow-xs'
                    : 'border-zinc-200/80 dark:border-zinc-800 hover:border-zinc-300 dark:hover:border-zinc-700 bg-white dark:bg-zinc-900/70'
                } ${!node.enabled ? 'opacity-55' : ''}`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <span
                      className={`w-6 h-6 rounded-lg flex items-center justify-center shrink-0 text-[11px] font-bold ${
                        isSelected
                          ? 'bg-indigo-600 text-white'
                          : 'bg-zinc-100 dark:bg-zinc-800 text-zinc-600 dark:text-zinc-300'
                      }`}
                    >
                      {index + 1}
                    </span>
                    <div className="min-w-0">
                      <div className="text-xs font-bold text-zinc-900 dark:text-white truncate">
                        {node.title}
                      </div>
                      <div className="flex items-center gap-1.5 mt-0.5">
                        <TypeIcon className="w-3 h-3 text-indigo-500 shrink-0" />
                        <span className="text-[10px] font-semibold text-zinc-500 dark:text-zinc-400">
                          {typeMeta?.label || 'Texto'}
                        </span>
                        {node.options.length > 0 && (
                          <span className="text-[10px] text-zinc-400">· {node.options.length} opc.</span>
                        )}
                      </div>
                    </div>
                  </div>

                  {node.id !== 'welcome' && (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onDeleteNode(node.id);
                      }}
                      title="Eliminar paso"
                      className="opacity-0 group-hover:opacity-100 p-1 rounded-md text-zinc-400 hover:text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-950/40 transition-all"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>

                {node.triggerKeywords.length > 0 && (
                  <div className="mt-1.5 flex flex-wrap gap-1">
                    {node.triggerKeywords.slice(0, 3).map((kw) => (
                      <span
                        key={kw}
                        className="text-[9px] px-1.5 py-0.5 rounded bg-zinc-100 dark:bg-zinc-800 text-zinc-500 dark:text-zinc-400 font-medium"
                      >
                        {kw}
                      </span>
                    ))}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>

      {/* COLUMNA 2: EDITOR INTERACTIVO ESTILO ESTUDIO (10 tipos) */}
      {selectedNode && (
        <div className="xl:col-span-5 rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 shadow-xs p-4 space-y-4">
          {/* Título del paso + Estado + Palabras clave */}
          <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5 pb-3 border-b border-zinc-100 dark:border-zinc-800">
            <div className="sm:col-span-6">
              <label className="block text-[11px] font-bold text-zinc-600 dark:text-zinc-400 mb-1">
                Nombre del paso
              </label>
              <input
                type="text"
                value={selectedNode.title}
                onChange={(e) => onUpdateNode(selectedNode.id, { title: e.target.value })}
                className="w-full px-3 py-1.5 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-zinc-50/70 dark:bg-zinc-800/70 text-xs font-semibold text-zinc-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-indigo-500/40"
              />
            </div>
            <div className="sm:col-span-4">
              <label className="block text-[11px] font-bold text-zinc-600 dark:text-zinc-400 mb-1">
                Palabras clave (coma)
              </label>
              <input
                type="text"
                value={selectedNode.triggerKeywords.join(', ')}
                onChange={(e) =>
                  onUpdateNode(selectedNode.id, {
                    triggerKeywords: e.target.value
                      .split(',')
                      .map((s) => s.trim())
                      .filter(Boolean),
                  })
                }
                placeholder="hola, tienda, menu"
                className="w-full px-3 py-1.5 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-zinc-50/70 dark:bg-zinc-800/70 text-xs text-zinc-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-indigo-500/40"
              />
            </div>
            <div className="sm:col-span-2 flex flex-col justify-end">
              <label className="inline-flex items-center justify-center gap-1.5 h-[34px] px-2 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-zinc-50/70 dark:bg-zinc-800/70 cursor-pointer">
                <input
                  type="checkbox"
                  checked={selectedNode.enabled}
                  onChange={(e) => onUpdateNode(selectedNode.id, { enabled: e.target.checked })}
                  className="rounded text-indigo-600 focus:ring-indigo-500"
                />
                <span className="text-[11px] font-bold text-zinc-700 dark:text-zinc-200">Activo</span>
              </label>
            </div>
          </div>

          {/* Selector de los 10 Tipos de Mensaje (2 filas x 5 botones) */}
          <div className="grid grid-cols-2 sm:grid-cols-5 gap-1.5">
            {MESSAGE_TYPES.map((item) => {
              const Icon = item.icon;
              const isActive = activeType === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  title={item.hint}
                  onClick={() => handleSelectMessageType(item.id)}
                  className={`flex items-center justify-center gap-1.5 px-2.5 py-2 rounded-xl text-[11px] font-semibold border transition-all whitespace-nowrap ${
                    isActive
                      ? 'border-indigo-500 bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-200 shadow-xs ring-1 ring-indigo-500/40'
                      : 'border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-zinc-700 dark:text-zinc-300 hover:bg-zinc-50 dark:hover:bg-zinc-800'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5 shrink-0" />
                  <span className="truncate">{item.label}</span>
                </button>
              );
            })}
          </div>

          {/* Mensaje principal (común excepto contacto puro / ubicación envío) */}
          {activeType !== 'contacts' && !(activeType === 'location' && selectedNode.locationMode !== 'request') && (
            <div>
              <div className="flex items-center justify-between mb-1">
                <label className="text-xs font-bold text-zinc-700 dark:text-zinc-200">
                  Mensaje<span className="text-rose-500">*</span>{' '}
                  <span className="font-normal text-zinc-400">(max 1024)</span>
                </label>
                <span className="text-[10px] font-mono text-zinc-400">
                  {(selectedNode.messageBody || '').length}/1024
                </span>
              </div>
              <textarea
                rows={3}
                maxLength={1024}
                value={selectedNode.messageBody}
                onChange={(e) => onUpdateNode(selectedNode.id, { messageBody: e.target.value })}
                placeholder={
                  activeType === 'carousel'
                    ? 'Texto sobre el carrusel'
                    : activeType === 'cta_url'
                      ? 'MI TIENDA'
                      : 'Escribe el mensaje que verá el cliente...'
                }
                className="w-full px-3 py-2 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-800/60 text-xs text-zinc-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-indigo-500/40 resize-y"
              />
            </div>
          )}

          {/* FORMULARIO ESPECÍFICO: BOTONES */}
          {activeType === 'buttons' && (
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-zinc-700 dark:text-zinc-200">
                  Botones de respuesta (1–3)
                </span>
                {selectedNode.options.length < 3 && (
                  <button
                    type="button"
                    onClick={() =>
                      onUpdateNode(selectedNode.id, {
                        options: [
                          ...selectedNode.options,
                          {
                            id: `opt_${Date.now()}`,
                            label: `Opción ${selectedNode.options.length + 1}`,
                            nextNodeId: nodes[0]?.id || 'welcome',
                          },
                        ],
                      })
                    }
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-semibold bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300 hover:bg-indigo-100"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    Agregar botón
                  </button>
                )}
              </div>

              <div className="space-y-2">
                {selectedNode.options.slice(0, 3).map((opt, idx) => (
                  <div
                    key={opt.id}
                    className="p-3 rounded-xl border border-zinc-200 dark:border-zinc-700/80 bg-zinc-50/50 dark:bg-zinc-800/40 space-y-2"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[11px] font-bold text-zinc-600 dark:text-zinc-300">
                        Botón {idx + 1}
                      </span>
                      <div className="flex items-center gap-2">
                        <span className="text-[10px] font-mono text-zinc-400">
                          {opt.label.length}/20
                        </span>
                        <button
                          type="button"
                          onClick={() =>
                            onUpdateNode(selectedNode.id, {
                              options: selectedNode.options.filter((o) => o.id !== opt.id),
                            })
                          }
                          className="text-zinc-400 hover:text-rose-500"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      <input
                        type="text"
                        maxLength={20}
                        value={opt.label}
                        onChange={(e) =>
                          onUpdateNode(selectedNode.id, {
                            options: selectedNode.options.map((o) =>
                              o.id === opt.id ? { ...o, label: e.target.value } : o
                            ),
                          })
                        }
                        placeholder="Texto del botón (max 20)"
                        className="px-2.5 py-1.5 rounded-lg border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-xs text-zinc-900 dark:text-white"
                      />
                      <select
                        value={opt.nextNodeId}
                        onChange={(e) =>
                          onUpdateNode(selectedNode.id, {
                            options: selectedNode.options.map((o) =>
                              o.id === opt.id ? { ...o, nextNodeId: e.target.value } : o
                            ),
                          })
                        }
                        className="px-2.5 py-1.5 rounded-lg border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-xs text-zinc-700 dark:text-zinc-200"
                      >
                        <option value="">— Ir al paso —</option>
                        {nodes.map((target) => (
                          <option key={target.id} value={target.id}>
                            → {target.title}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* FORMULARIO ESPECÍFICO: LISTA */}
          {activeType === 'list' && (
            <div className="space-y-3">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <div>
                  <label className="block text-[11px] font-bold text-zinc-600 dark:text-zinc-400 mb-1">
                    Texto del botón de lista (max 20)
                  </label>
                  <input
                    type="text"
                    maxLength={20}
                    value={selectedNode.listButtonText || 'Ver opciones'}
                    onChange={(e) => onUpdateNode(selectedNode.id, { listButtonText: e.target.value })}
                    className="w-full px-3 py-1.5 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-800 text-xs"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-zinc-600 dark:text-zinc-400 mb-1">
                    Título de sección (max 24)
                  </label>
                  <input
                    type="text"
                    maxLength={24}
                    value={selectedNode.listSectionTitle || 'Opciones disponibles'}
                    onChange={(e) => onUpdateNode(selectedNode.id, { listSectionTitle: e.target.value })}
                    className="w-full px-3 py-1.5 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-800 text-xs"
                  />
                </div>
              </div>

              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-zinc-700 dark:text-zinc-200">
                  Opciones de lista (1–10)
                </span>
                {selectedNode.options.length < 10 && (
                  <button
                    type="button"
                    onClick={() =>
                      onUpdateNode(selectedNode.id, {
                        options: [
                          ...selectedNode.options,
                          {
                            id: `row_${Date.now()}`,
                            label: `Opción ${selectedNode.options.length + 1}`,
                            description: '',
                            nextNodeId: nodes[0]?.id || 'welcome',
                          },
                        ],
                      })
                    }
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-semibold bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    Agregar fila
                  </button>
                )}
              </div>

              <div className="space-y-2 max-h-[260px] overflow-y-auto pr-1">
                {selectedNode.options.slice(0, 10).map((opt) => (
                  <div
                    key={opt.id}
                    className="p-2.5 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-zinc-50/50 dark:bg-zinc-800/40 space-y-2"
                  >
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      <input
                        type="text"
                        maxLength={24}
                        value={opt.label}
                        onChange={(e) =>
                          onUpdateNode(selectedNode.id, {
                            options: selectedNode.options.map((o) =>
                              o.id === opt.id ? { ...o, label: e.target.value } : o
                            ),
                          })
                        }
                        placeholder="Título (max 24)"
                        className="px-2.5 py-1.5 rounded-lg border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-xs"
                      />
                      <div className="flex items-center gap-1.5">
                        <select
                          value={opt.nextNodeId}
                          onChange={(e) =>
                            onUpdateNode(selectedNode.id, {
                              options: selectedNode.options.map((o) =>
                                o.id === opt.id ? { ...o, nextNodeId: e.target.value } : o
                              ),
                            })
                          }
                          className="flex-1 px-2 py-1.5 rounded-lg border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-xs"
                        >
                          <option value="">— Ir al paso —</option>
                          {nodes.map((t) => (
                            <option key={t.id} value={t.id}>
                              → {t.title}
                            </option>
                          ))}
                        </select>
                        <button
                          type="button"
                          onClick={() =>
                            onUpdateNode(selectedNode.id, {
                              options: selectedNode.options.filter((o) => o.id !== opt.id),
                            })
                          }
                          className="p-1 text-zinc-400 hover:text-rose-500"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                    <input
                      type="text"
                      maxLength={72}
                      value={opt.description || ''}
                      onChange={(e) =>
                        onUpdateNode(selectedNode.id, {
                          options: selectedNode.options.map((o) =>
                            o.id === opt.id ? { ...o, description: e.target.value } : o
                          ),
                        })
                      }
                      placeholder="Descripción opcional (max 72)"
                      className="w-full px-2.5 py-1 rounded-lg border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-[11px]"
                    />
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* FORMULARIO ESPECÍFICO: CTA URL */}
          {activeType === 'cta_url' && (
            <div className="space-y-3">
              <div className="p-3 rounded-xl border border-indigo-200 dark:border-indigo-800/70 bg-indigo-50/70 dark:bg-indigo-950/40 flex flex-wrap items-center justify-between gap-2">
                <div className="text-[11px] text-indigo-800 dark:text-indigo-200">
                  <strong>Atajo Mi Tienda:</strong> Abre tu tienda online con el botón nativo{' '}
                  <code className="px-1 py-0.5 rounded bg-white/80 dark:bg-zinc-900 text-[10px]">cta_url</code>{' '}
                  (en WhatsApp móvil abre en el navegador interno sin salir de la app).
                </div>
                <button
                  type="button"
                  onClick={() =>
                    onUpdateNode(selectedNode.id, {
                      messageBody: 'MI TIENDA',
                      ctaLabel: 'Ver tienda',
                      ctaUrl: storefrontBaseUrl || '',
                    })
                  }
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-[11px] font-bold bg-indigo-600 text-white hover:bg-indigo-700 whitespace-nowrap shrink-0"
                >
                  <Sparkles className="w-3 h-3" />
                  Rellenar Mi Tienda
                </button>
              </div>

              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="text-xs font-bold text-zinc-700 dark:text-zinc-200">
                    Texto del botón<span className="text-rose-500">*</span>{' '}
                    <span className="font-normal text-zinc-400">(max 20)</span>
                  </label>
                  <span className="text-[10px] font-mono text-zinc-400">
                    {(selectedNode.ctaLabel || '').length}/20
                  </span>
                </div>
                <input
                  type="text"
                  maxLength={20}
                  value={selectedNode.ctaLabel || ''}
                  onChange={(e) => onUpdateNode(selectedNode.id, { ctaLabel: e.target.value })}
                  placeholder="Ver tienda"
                  className="w-full px-3 py-2 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-800/60 text-xs"
                />
              </div>

              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="text-xs font-bold text-zinc-700 dark:text-zinc-200">
                    URL<span className="text-rose-500">*</span>{' '}
                    <span className="font-normal text-zinc-400">(max 2048)</span>
                  </label>
                  <span className="text-[10px] font-mono text-zinc-400">
                    {(selectedNode.ctaUrl || '').length}/2048
                  </span>
                </div>
                <input
                  type="url"
                  maxLength={2048}
                  value={selectedNode.ctaUrl || ''}
                  onChange={(e) => onUpdateNode(selectedNode.id, { ctaUrl: e.target.value })}
                  placeholder={storefrontBaseUrl || 'https://tu-tienda.com'}
                  className="w-full px-3 py-2 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-800/60 text-xs font-mono"
                />
              </div>
            </div>
          )}

          {/* FORMULARIO ESPECÍFICO: FLOW (WhatsApp Flows nativo) */}
          {activeType === 'flow' && (
            <div className="space-y-3">
              <div className="p-2.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800/60 text-[11px] text-emerald-800 dark:text-emerald-200">
                <strong>WhatsApp Flows nativo:</strong> Permite abrir formularios o pantallas de pedido{' '}
                <strong>100% dentro de WhatsApp</strong> usando el Flow ID publicado en Meta / Octuvia.
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <div>
                  <label className="block text-[11px] font-bold text-zinc-600 dark:text-zinc-400 mb-1">
                    Flow ID*
                  </label>
                  <input
                    type="text"
                    value={selectedNode.flowMeta?.flowId || ''}
                    onChange={(e) =>
                      onUpdateNode(selectedNode.id, {
                        flowMeta: {
                          flowCta: selectedNode.flowMeta?.flowCta || 'Abrir tienda',
                          ...selectedNode.flowMeta,
                          flowId: e.target.value,
                        },
                      })
                    }
                    placeholder="Ej. 123456789012345"
                    className="w-full px-3 py-1.5 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-800 text-xs font-mono"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-zinc-600 dark:text-zinc-400 mb-1">
                    Texto del botón CTA* (max 20)
                  </label>
                  <input
                    type="text"
                    maxLength={20}
                    value={selectedNode.flowMeta?.flowCta || ''}
                    onChange={(e) =>
                      onUpdateNode(selectedNode.id, {
                        flowMeta: {
                          flowId: selectedNode.flowMeta?.flowId || '',
                          ...selectedNode.flowMeta,
                          flowCta: e.target.value,
                        },
                      })
                    }
                    placeholder="Abrir tienda"
                    className="w-full px-3 py-1.5 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-800 text-xs"
                  />
                </div>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <div>
                  <label className="block text-[11px] font-bold text-zinc-600 dark:text-zinc-400 mb-1">
                    Pantalla inicial (opcional)
                  </label>
                  <input
                    type="text"
                    value={selectedNode.flowMeta?.screen || ''}
                    onChange={(e) =>
                      onUpdateNode(selectedNode.id, {
                        flowMeta: {
                          flowId: selectedNode.flowMeta?.flowId || '',
                          flowCta: selectedNode.flowMeta?.flowCta || 'Abrir',
                          ...selectedNode.flowMeta,
                          screen: e.target.value,
                        },
                      })
                    }
                    placeholder="STORE_HOME"
                    className="w-full px-3 py-1.5 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-800 text-xs font-mono"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-zinc-600 dark:text-zinc-400 mb-1">
                    Modo
                  </label>
                  <select
                    value={selectedNode.flowMeta?.mode || 'published'}
                    onChange={(e) =>
                      onUpdateNode(selectedNode.id, {
                        flowMeta: {
                          flowId: selectedNode.flowMeta?.flowId || '',
                          flowCta: selectedNode.flowMeta?.flowCta || 'Abrir',
                          ...selectedNode.flowMeta,
                          mode: e.target.value as 'published' | 'draft',
                        },
                      })
                    }
                    className="w-full px-3 py-1.5 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-800 text-xs"
                  >
                    <option value="published">Publicado (published)</option>
                    <option value="draft">Borrador (draft)</option>
                  </select>
                </div>
              </div>
            </div>
          )}

          {/* FORMULARIO ESPECÍFICO: UBICACIÓN */}
          {activeType === 'location' && (
            <div className="space-y-3">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => onUpdateNode(selectedNode.id, { locationMode: 'send' })}
                  className={`flex-1 py-1.5 px-3 rounded-xl text-xs font-bold border ${
                    selectedNode.locationMode !== 'request'
                      ? 'border-indigo-500 bg-indigo-50 dark:bg-indigo-950/50 text-indigo-700 dark:text-indigo-200'
                      : 'border-zinc-200 dark:border-zinc-700 text-zinc-600 dark:text-zinc-300'
                  }`}
                >
                  Enviar mapa de sucursal
                </button>
                <button
                  type="button"
                  onClick={() => onUpdateNode(selectedNode.id, { locationMode: 'request' })}
                  className={`flex-1 py-1.5 px-3 rounded-xl text-xs font-bold border ${
                    selectedNode.locationMode === 'request'
                      ? 'border-indigo-500 bg-indigo-50 dark:bg-indigo-950/50 text-indigo-700 dark:text-indigo-200'
                      : 'border-zinc-200 dark:border-zinc-700 text-zinc-600 dark:text-zinc-300'
                  }`}
                >
                  Pedir GPS al cliente
                </button>
              </div>

              {selectedNode.locationMode !== 'request' && (
                <div className="space-y-2.5">
                  {tenants.length > 0 && (
                    <select
                      value=""
                      onChange={(e) => {
                        const t = tenants.find((item) => item.id === e.target.value);
                        if (!t) return;
                        onUpdateNode(selectedNode.id, {
                          locationName: t.name,
                          locationAddress: t.operations?.address || '',
                          locationLat: t.operations?.latitude ?? -12.046374,
                          locationLng: t.operations?.longitude ?? -77.042793,
                        });
                      }}
                      className="w-full px-3 py-1.5 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-800 text-xs"
                    >
                      <option value="">Auto-rellenar desde sucursal del ERP...</option>
                      {tenants.map((t) => (
                        <option key={t.id} value={t.id}>
                          📍 {t.name}
                        </option>
                      ))}
                    </select>
                  )}
                  <div className="grid grid-cols-2 gap-2">
                    <input
                      type="number"
                      step="any"
                      value={selectedNode.locationLat ?? ''}
                      onChange={(e) => onUpdateNode(selectedNode.id, { locationLat: Number(e.target.value) })}
                      placeholder="Latitud (-12.046)"
                      className="px-3 py-1.5 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-800 text-xs font-mono"
                    />
                    <input
                      type="number"
                      step="any"
                      value={selectedNode.locationLng ?? ''}
                      onChange={(e) => onUpdateNode(selectedNode.id, { locationLng: Number(e.target.value) })}
                      placeholder="Longitud (-77.042)"
                      className="px-3 py-1.5 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-800 text-xs font-mono"
                    />
                  </div>
                  <input
                    type="text"
                    value={selectedNode.locationName || ''}
                    onChange={(e) => onUpdateNode(selectedNode.id, { locationName: e.target.value })}
                    placeholder="Nombre del lugar"
                    className="w-full px-3 py-1.5 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-800 text-xs"
                  />
                  <input
                    type="text"
                    value={selectedNode.locationAddress || ''}
                    onChange={(e) => onUpdateNode(selectedNode.id, { locationAddress: e.target.value })}
                    placeholder="Dirección completa"
                    className="w-full px-3 py-1.5 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-800 text-xs"
                  />
                </div>
              )}
            </div>
          )}

          {/* FORMULARIO ESPECÍFICO: CONTACTO */}
          {activeType === 'contacts' && (
            <div className="space-y-2.5">
              <input
                type="text"
                value={selectedNode.contactCard?.name || ''}
                onChange={(e) =>
                  onUpdateNode(selectedNode.id, {
                    contactCard: { ...selectedNode.contactCard, name: e.target.value },
                  })
                }
                placeholder="Nombre completo del contacto*"
                className="w-full px-3 py-2 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-800 text-xs"
              />
              <input
                type="text"
                value={selectedNode.contactCard?.phone || ''}
                onChange={(e) =>
                  onUpdateNode(selectedNode.id, {
                    contactCard: {
                      name: selectedNode.contactCard?.name || '',
                      ...selectedNode.contactCard,
                      phone: e.target.value,
                    },
                  })
                }
                placeholder="Teléfono (+51 999 888 777)*"
                className="w-full px-3 py-2 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-800 text-xs font-mono"
              />
              <input
                type="text"
                value={selectedNode.contactCard?.organization || ''}
                onChange={(e) =>
                  onUpdateNode(selectedNode.id, {
                    contactCard: {
                      name: selectedNode.contactCard?.name || '',
                      ...selectedNode.contactCard,
                      organization: e.target.value,
                    },
                  })
                }
                placeholder="Empresa / Sucursal (opcional)"
                className="w-full px-3 py-2 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-800 text-xs"
              />
            </div>
          )}

          {/* FORMULARIO ESPECÍFICO: LLAMADA */}
          {activeType === 'call' && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <div>
                <label className="block text-[11px] font-bold text-zinc-600 dark:text-zinc-400 mb-1">
                  Texto del botón (max 20)
                </label>
                <input
                  type="text"
                  maxLength={20}
                  value={selectedNode.callMeta?.displayText || 'Llamar ahora'}
                  onChange={(e) =>
                    onUpdateNode(selectedNode.id, {
                      callMeta: { ...selectedNode.callMeta, displayText: e.target.value },
                    })
                  }
                  className="w-full px-3 py-1.5 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-800 text-xs"
                />
              </div>
              <div>
                <label className="block text-[11px] font-bold text-zinc-600 dark:text-zinc-400 mb-1">
                  Número de teléfono
                </label>
                <input
                  type="text"
                  value={selectedNode.callMeta?.phoneNumber || ''}
                  onChange={(e) =>
                    onUpdateNode(selectedNode.id, {
                      callMeta: {
                        displayText: selectedNode.callMeta?.displayText || 'Llamar ahora',
                        ...selectedNode.callMeta,
                        phoneNumber: e.target.value,
                      },
                    })
                  }
                  placeholder="+51999888777"
                  className="w-full px-3 py-1.5 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-800 text-xs font-mono"
                />
              </div>
            </div>
          )}

          {/* FORMULARIO ESPECÍFICO: PRODUCTO */}
          {activeType === 'product' && (
            <div className="space-y-2.5">
              {products.length > 0 && (
                <select
                  value=""
                  onChange={(e) => {
                    const p = products.find((item) => item.id === e.target.value);
                    if (!p) return;
                    onUpdateNode(selectedNode.id, {
                      productMeta: {
                        catalogId: selectedNode.productMeta?.catalogId || '',
                        productRetailerId: p.id,
                        productName: p.name,
                        productPrice: p.hasSizes && p.sizes[0] ? p.sizes[0].price : p.basePrice,
                        productImageUrl: p.imageUrl,
                      },
                    });
                  }}
                  className="w-full px-3 py-1.5 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-800 text-xs"
                >
                  <option value="">Seleccionar producto del ERP...</option>
                  {products.slice(0, 40).map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name} — S/ {(p.hasSizes && p.sizes[0] ? p.sizes[0].price : p.basePrice).toFixed(2)}
                    </option>
                  ))}
                </select>
              )}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <input
                  type="text"
                  value={selectedNode.productMeta?.catalogId || ''}
                  onChange={(e) =>
                    onUpdateNode(selectedNode.id, {
                      productMeta: {
                        productRetailerId: selectedNode.productMeta?.productRetailerId || '',
                        ...selectedNode.productMeta,
                        catalogId: e.target.value,
                      },
                    })
                  }
                  placeholder="Catalog ID (Meta Commerce)"
                  className="px-3 py-1.5 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-800 text-xs font-mono"
                />
                <input
                  type="text"
                  value={selectedNode.productMeta?.productRetailerId || ''}
                  onChange={(e) =>
                    onUpdateNode(selectedNode.id, {
                      productMeta: {
                        catalogId: selectedNode.productMeta?.catalogId || '',
                        ...selectedNode.productMeta,
                        productRetailerId: e.target.value,
                      },
                    })
                  }
                  placeholder="Product Retailer ID / SKU*"
                  className="px-3 py-1.5 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-800 text-xs font-mono"
                />
              </div>
            </div>
          )}

          {/* FORMULARIO ESPECÍFICO: CATÁLOGO (Tienda dentro de WhatsApp) */}
          {activeType === 'catalog' && (
            <div className="space-y-3">
              <div className="p-3 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800/60 text-[11px] text-emerald-800 dark:text-emerald-200">
                <strong>Tienda nativa dentro de WhatsApp:</strong> Envía el mensaje{' '}
                <code className="px-1 py-0.5 rounded bg-white/80 dark:bg-zinc-900">catalog_message</code>{' '}
                para que el cliente vea tus productos y arme su carrito <strong>sin salir de WhatsApp</strong>{' '}
                (requiere Catálogo vinculado en tu cuenta WhatsApp Business / Meta Commerce).
              </div>
              <div>
                <label className="block text-[11px] font-bold text-zinc-600 dark:text-zinc-400 mb-1">
                  SKU de producto portada (opcional)
                </label>
                <input
                  type="text"
                  value={selectedNode.catalogMeta?.thumbnailProductRetailerId || ''}
                  onChange={(e) =>
                    onUpdateNode(selectedNode.id, {
                      catalogMeta: {
                        ...selectedNode.catalogMeta,
                        thumbnailProductRetailerId: e.target.value,
                      },
                    })
                  }
                  placeholder="Ej. PIZZA-FAM-01"
                  className="w-full px-3 py-1.5 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-800 text-xs font-mono"
                />
              </div>
              <div>
                <label className="block text-[11px] font-bold text-zinc-600 dark:text-zinc-400 mb-1">
                  Pie de mensaje opcional (max 60)
                </label>
                <input
                  type="text"
                  maxLength={60}
                  value={selectedNode.footerText || ''}
                  onChange={(e) => onUpdateNode(selectedNode.id, { footerText: e.target.value })}
                  placeholder="Toca Ver catálogo para ordenar"
                  className="w-full px-3 py-1.5 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-800 text-xs"
                />
              </div>
            </div>
          )}

          {/* FORMULARIO ESPECÍFICO: CARRUSEL (Exactamente como la Imagen 1) */}
          {activeType === 'carousel' && (
            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-bold text-zinc-700 dark:text-zinc-200">
                  Tarjetas (2–10, cada una con imagen y botón)
                </span>
                <div className="flex items-center gap-1.5">
                  {products.length >= 2 && (
                    <button
                      type="button"
                      onClick={handleAutoFillCarouselFromProducts}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-semibold bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800 hover:bg-emerald-100"
                    >
                      <Sparkles className="w-3 h-3" />
                      Usar productos
                    </button>
                  )}
                  {(selectedNode.carouselCards?.length || 0) < 10 && (
                    <button
                      type="button"
                      onClick={() =>
                        onUpdateNode(selectedNode.id, {
                          carouselCards: [
                            ...(selectedNode.carouselCards || []),
                            {
                              id: `card_${Date.now()}`,
                              imageUrl: '',
                              bodyText: '',
                              buttonText: 'Ver tienda',
                              url: storefrontBaseUrl || '',
                            },
                          ],
                        })
                      }
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-semibold bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      Tarjeta
                    </button>
                  )}
                </div>
              </div>

              <div className="space-y-3 max-h-[380px] overflow-y-auto pr-1">
                {(selectedNode.carouselCards || []).map((card, idx) => (
                  <div
                    key={card.id}
                    className="p-3.5 rounded-xl border border-zinc-200 dark:border-zinc-700/80 bg-zinc-50/40 dark:bg-zinc-800/30 space-y-2.5"
                  >
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-extrabold text-zinc-800 dark:text-zinc-100">
                        Tarjeta {idx + 1}
                      </span>
                      {(selectedNode.carouselCards?.length || 0) > 2 && (
                        <button
                          type="button"
                          onClick={() =>
                            onUpdateNode(selectedNode.id, {
                              carouselCards: (selectedNode.carouselCards || []).filter((c) => c.id !== card.id),
                            })
                          }
                          className="p-1 rounded-md text-zinc-400 hover:text-rose-500"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>

                    <div>
                      <div className="flex items-center justify-between mb-1">
                        <label className="text-[11px] font-bold text-zinc-600 dark:text-zinc-300">
                          URL de imagen<span className="text-rose-500">*</span>{' '}
                          <span className="font-normal text-zinc-400">(max 2048)</span>
                        </label>
                        <span className="text-[10px] font-mono text-zinc-400">
                          {card.imageUrl.length}/2048
                        </span>
                      </div>
                      <input
                        type="url"
                        maxLength={2048}
                        value={card.imageUrl}
                        onChange={(e) =>
                          onUpdateNode(selectedNode.id, {
                            carouselCards: (selectedNode.carouselCards || []).map((c) =>
                              c.id === card.id ? { ...c, imageUrl: e.target.value } : c
                            ),
                          })
                        }
                        placeholder="https://.../card-1.jpg"
                        className="w-full px-3 py-1.5 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-xs"
                      />
                    </div>

                    <div>
                      <div className="flex items-center justify-between mb-1">
                        <label className="text-[11px] font-bold text-zinc-600 dark:text-zinc-300">
                          Texto de la tarjeta (opcional){' '}
                          <span className="font-normal text-zinc-400">(max 160)</span>
                        </label>
                        <span className="text-[10px] font-mono text-zinc-400">
                          {(card.bodyText || '').length}/160
                        </span>
                      </div>
                      <textarea
                        rows={2}
                        maxLength={160}
                        value={card.bodyText || ''}
                        onChange={(e) =>
                          onUpdateNode(selectedNode.id, {
                            carouselCards: (selectedNode.carouselCards || []).map((c) =>
                              c.id === card.id ? { ...c, bodyText: e.target.value } : c
                            ),
                          })
                        }
                        placeholder="Texto de la tarjeta"
                        className="w-full px-3 py-1.5 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-xs resize-none"
                      />
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      <div>
                        <div className="flex items-center justify-between mb-1">
                          <label className="text-[11px] font-bold text-zinc-600 dark:text-zinc-300">
                            Texto del botón<span className="text-rose-500">*</span>
                          </label>
                          <span className="text-[10px] font-mono text-zinc-400">
                            {card.buttonText.length}/20
                          </span>
                        </div>
                        <input
                          type="text"
                          maxLength={20}
                          value={card.buttonText}
                          onChange={(e) =>
                            onUpdateNode(selectedNode.id, {
                              carouselCards: (selectedNode.carouselCards || []).map((c) =>
                                c.id === card.id ? { ...c, buttonText: e.target.value } : c
                              ),
                            })
                          }
                          placeholder="Ver tienda"
                          className="w-full px-3 py-1.5 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-xs"
                        />
                      </div>
                      <div>
                        <div className="flex items-center justify-between mb-1">
                          <label className="text-[11px] font-bold text-zinc-600 dark:text-zinc-300">
                            URL<span className="text-rose-500">*</span>
                          </label>
                          <span className="text-[10px] font-mono text-zinc-400">
                            {card.url.length}/2048
                          </span>
                        </div>
                        <input
                          type="url"
                          maxLength={2048}
                          value={card.url}
                          onChange={(e) =>
                            onUpdateNode(selectedNode.id, {
                              carouselCards: (selectedNode.carouselCards || []).map((c) =>
                                c.id === card.id ? { ...c, url: e.target.value } : c
                              ),
                            })
                          }
                          placeholder="https://example.com"
                          className="w-full px-3 py-1.5 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-xs font-mono"
                        />
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* COLUMNA 3: VISTA PREVIA EN VIVO | </> API (Exactamente como la Imagen 1) */}
      {selectedNode && (
        <div className="xl:col-span-4 rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 shadow-xs overflow-hidden flex flex-col">
          {/* Switch Vista previa / </> API */}
          <div className="p-2 border-b border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900/90 grid grid-cols-2 gap-1">
            <button
              type="button"
              onClick={() => setPreviewTab('preview')}
              className={`inline-flex items-center justify-center gap-1.5 py-1.5 rounded-xl text-xs font-bold transition-all ${
                previewTab === 'preview'
                  ? 'bg-white dark:bg-zinc-800 text-zinc-900 dark:text-white shadow-xs'
                  : 'text-zinc-500 hover:text-zinc-800 dark:hover:text-zinc-200'
              }`}
            >
              <Eye className="w-3.5 h-3.5" />
              Vista previa
            </button>
            <button
              type="button"
              onClick={() => setPreviewTab('api')}
              className={`inline-flex items-center justify-center gap-1.5 py-1.5 rounded-xl text-xs font-bold transition-all ${
                previewTab === 'api'
                  ? 'bg-white dark:bg-zinc-800 text-zinc-900 dark:text-white shadow-xs'
                  : 'text-zinc-500 hover:text-zinc-800 dark:hover:text-zinc-200'
              }`}
            >
              <Code2 className="w-3.5 h-3.5" />
              API
            </button>
          </div>

          {previewTab === 'preview' ? (
            <div className="flex flex-col min-h-[540px]">
              {/* Barra verde WhatsApp */}
              <div className="px-4 py-3 bg-[#075E54] text-white flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <div className="w-7 h-7 rounded-full bg-white/15 flex items-center justify-center text-xs font-bold">
                    {brandName.slice(0, 2).toUpperCase() || 'WA'}
                  </div>
                  <div>
                    <div className="text-xs font-bold leading-tight">Vista previa</div>
                    <div className="text-[10px] text-emerald-100/80">{brandName || 'WhatsApp Business'}</div>
                  </div>
                </div>
                <span className="text-[10px] px-2 py-0.5 rounded-full bg-white/15 font-semibold">
                  {MESSAGE_TYPES.find((m) => m.id === activeType)?.label || 'Texto'}
                </span>
              </div>

              {/* Fondo clásico WhatsApp */}
              <div
                className="flex-1 p-4 flex flex-col justify-end gap-2.5 overflow-x-hidden"
                style={{
                  backgroundColor: '#E5DDD5',
                  backgroundImage:
                    'radial-gradient(rgba(0,0,0,0.045) 1px, transparent 0), radial-gradient(rgba(0,0,0,0.03) 1px, transparent 0)',
                  backgroundSize: '20px 20px',
                  backgroundPosition: '0 0, 10px 10px',
                }}
              >
                {/* Burbuja principal */}
                <div className="ml-auto w-full max-w-[300px] space-y-1.5">
                  <div className="rounded-2xl rounded-tr-sm bg-[#DCF8C6] text-zinc-900 px-3.5 py-2.5 shadow-sm text-xs leading-relaxed">
                    {selectedNode.headerText && (
                      <div className="font-extrabold text-zinc-900 mb-1">{selectedNode.headerText}</div>
                    )}

                    {activeType === 'location' && selectedNode.locationMode !== 'request' ? (
                      <div className="space-y-1">
                        <div className="h-24 rounded-xl bg-emerald-100 border border-emerald-200 flex items-center justify-center text-emerald-700">
                          <MapPin className="w-7 h-7" />
                        </div>
                        <div className="font-bold">{selectedNode.locationName || 'Ubicación de sucursal'}</div>
                        <div className="text-[11px] text-zinc-600">{selectedNode.locationAddress || 'Mapa GPS'}</div>
                      </div>
                    ) : activeType === 'contacts' ? (
                      <div className="flex items-center gap-2.5 py-1">
                        <div className="w-9 h-9 rounded-full bg-emerald-600 text-white flex items-center justify-center font-bold">
                          <UserRound className="w-4 h-4" />
                        </div>
                        <div className="min-w-0">
                          <div className="font-bold truncate">{selectedNode.contactCard?.name || 'Contacto'}</div>
                          <div className="text-[11px] text-zinc-600 truncate">
                            {selectedNode.contactCard?.phone || '+51 999 888 777'}
                          </div>
                        </div>
                      </div>
                    ) : activeType === 'product' ? (
                      <div className="space-y-1.5">
                        <div className="h-24 rounded-xl bg-white/80 border border-emerald-200/70 overflow-hidden flex items-center justify-center">
                          {selectedNode.productMeta?.productImageUrl ? (
                            <img
                              src={selectedNode.productMeta.productImageUrl}
                              alt=""
                              className="w-full h-full object-cover"
                            />
                          ) : (
                            <ShoppingBag className="w-7 h-7 text-zinc-400" />
                          )}
                        </div>
                        <div className="font-bold">
                          {selectedNode.productMeta?.productName || selectedNode.messageBody || 'Producto destacado'}
                        </div>
                        {selectedNode.productMeta?.productPrice !== undefined && (
                          <div className="text-[11px] font-bold text-emerald-800">
                            S/ {Number(selectedNode.productMeta.productPrice).toFixed(2)}
                          </div>
                        )}
                      </div>
                    ) : (
                      <div className="whitespace-pre-wrap break-words">
                        {selectedNode.messageBody ||
                          (activeType === 'cta_url'
                            ? 'MI TIENDA'
                            : activeType === 'carousel'
                              ? 'Texto sobre el carrusel'
                              : 'Escribe tu mensaje...')}
                      </div>
                    )}

                    {selectedNode.footerText && (
                      <div className="mt-1 text-[10px] text-zinc-500">{selectedNode.footerText}</div>
                    )}
                    <div className="mt-1 text-right text-[10px] text-zinc-500">09:30 a. m. ✓✓</div>
                  </div>

                  {/* Botones apilados debajo de la burbuja (estilo WhatsApp / Imagen 2) */}
                  {activeType === 'buttons' && selectedNode.options.length > 0 && (
                    <div className="space-y-1.5">
                      {selectedNode.options.slice(0, 3).map((opt) => (
                        <div
                          key={opt.id}
                          className="w-full py-2 px-3 rounded-xl bg-white shadow-xs border border-zinc-200/80 flex items-center justify-center gap-2 text-xs font-bold text-indigo-600"
                        >
                          <CornerUpLeft className="w-3.5 h-3.5 shrink-0" />
                          <span className="truncate">{opt.label || 'Botón'}</span>
                        </div>
                      ))}
                    </div>
                  )}

                  {activeType === 'list' && (
                    <div className="w-full py-2 px-3 rounded-xl bg-white shadow-xs border border-zinc-200/80 flex items-center justify-center gap-2 text-xs font-bold text-indigo-600">
                      <List className="w-3.5 h-3.5" />
                      <span>{selectedNode.listButtonText || 'Ver opciones'}</span>
                    </div>
                  )}

                  {activeType === 'cta_url' && (
                    <div className="w-full py-2 px-3 rounded-xl bg-white shadow-xs border border-zinc-200/80 flex items-center justify-center gap-2 text-xs font-bold text-indigo-600">
                      <ExternalLink className="w-3.5 h-3.5" />
                      <span>{selectedNode.ctaLabel || 'Ver tienda'}</span>
                    </div>
                  )}

                  {activeType === 'flow' && (
                    <div className="w-full py-2 px-3 rounded-xl bg-white shadow-xs border border-zinc-200/80 flex items-center justify-center gap-2 text-xs font-bold text-indigo-600">
                      <Workflow className="w-3.5 h-3.5" />
                      <span>{selectedNode.flowMeta?.flowCta || 'Abrir tienda'}</span>
                    </div>
                  )}

                  {activeType === 'catalog' && (
                    <div className="w-full py-2 px-3 rounded-xl bg-white shadow-xs border border-zinc-200/80 flex items-center justify-center gap-2 text-xs font-bold text-indigo-600">
                      <Store className="w-3.5 h-3.5" />
                      <span>Ver catálogo</span>
                    </div>
                  )}

                  {activeType === 'product' && (
                    <div className="w-full py-2 px-3 rounded-xl bg-white shadow-xs border border-zinc-200/80 flex items-center justify-center gap-2 text-xs font-bold text-indigo-600">
                      <ShoppingBag className="w-3.5 h-3.5" />
                      <span>Ver producto</span>
                    </div>
                  )}

                  {activeType === 'call' && (
                    <div className="w-full py-2 px-3 rounded-xl bg-white shadow-xs border border-zinc-200/80 flex items-center justify-center gap-2 text-xs font-bold text-indigo-600">
                      <Phone className="w-3.5 h-3.5" />
                      <span>{selectedNode.callMeta?.displayText || 'Llamar ahora'}</span>
                    </div>
                  )}

                  {activeType === 'location' && selectedNode.locationMode === 'request' && (
                    <div className="w-full py-2 px-3 rounded-xl bg-white shadow-xs border border-zinc-200/80 flex items-center justify-center gap-2 text-xs font-bold text-indigo-600">
                      <MapPin className="w-3.5 h-3.5" />
                      <span>Enviar ubicación</span>
                    </div>
                  )}
                </div>

                {/* Carrusel deslizable horizontal (exactamente como Imagen 1) */}
                {activeType === 'carousel' && (
                  <div className="flex gap-2.5 overflow-x-auto pb-2 pt-1">
                    {(selectedNode.carouselCards?.length
                      ? selectedNode.carouselCards
                      : createEmptyCarouselCards(storefrontBaseUrl)
                    ).map((card, idx) => (
                      <div
                        key={card.id}
                        className="w-[180px] shrink-0 rounded-2xl bg-white shadow-sm overflow-hidden border border-zinc-200/80 flex flex-col"
                      >
                        <div className="h-24 bg-zinc-200 flex items-center justify-center text-zinc-500 text-xs font-semibold overflow-hidden">
                          {card.imageUrl ? (
                            <img src={card.imageUrl} alt="" className="w-full h-full object-cover" />
                          ) : (
                            <span>Card {idx + 1}</span>
                          )}
                        </div>
                        <div className="p-2.5 text-[11px] text-zinc-700 min-h-[42px] line-clamp-2">
                          {card.bodyText || '...'}
                        </div>
                        <div className="border-t border-zinc-100 py-2 px-2.5 flex items-center justify-center gap-1 text-[11px] font-bold text-sky-600">
                          <ExternalLink className="w-3 h-3 shrink-0" />
                          <span className="truncate">{card.buttonText || '—'}</span>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          ) : (
            <div className="flex flex-col min-h-[540px] bg-zinc-950 text-zinc-100">
              <div className="px-4 py-2.5 border-b border-zinc-800 flex items-center justify-between">
                <span className="text-[11px] font-mono text-zinc-400">
                  POST /v1/messages (Octuvia / Meta)
                </span>
                <button
                  type="button"
                  onClick={handleCopyJson}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[11px] font-semibold bg-zinc-800 hover:bg-zinc-700 text-zinc-100 transition-colors"
                >
                  <Copy className="w-3.5 h-3.5" />
                  Copiar JSON
                </button>
              </div>
              <pre className="flex-1 p-4 text-[11px] font-mono leading-relaxed text-emerald-300 overflow-auto">
                {apiJsonString}
              </pre>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
