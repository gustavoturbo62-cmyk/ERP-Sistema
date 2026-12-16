import React, { useState, useEffect } from 'react';
import { useStoreBuilder } from '../../context/StoreBuilderContext';
import { useOrderCatalog } from '../../context/OrderCatalogContext';
import { useSettings } from '../../context/SettingsContext';
import { getStoreCategories } from './StorefrontWidgets';
import {
  StoreBlock,
  StoreBlockType,
  SliderBlockConfig,
  SliderSlideItem,
  CategoriesBlockConfig,
  CategoryWidgetStyle,
  ProductGridBlockConfig,
  ProductCardStyle,
  SearchBarBlockConfig,
  PromoStripBlockConfig,
  BlockAdvancedOptions,
  StoreAnimationType,
  getOptimalContrastHex,
  isBlockVisibleOnViewport,
  toggleViewportVisibility,
} from '../../types/storeBuilder';
import { ElementorBasicWidgetsInspector } from './ElementorBasicWidgetsInspector';
import { ElementorAdvancedWidgetsInspector } from './ElementorAdvancedWidgetsInspector';
import { ElementorStoriesInspector } from './ElementorStoriesInspector';
import {
  WidgetInspectorShell,
  InspectorTab,
  InspectorMode,
} from './FloatingWidgetInspectorCard';
import { ElementorHeaderBuilderPanel } from './ElementorHeaderBuilderPanel';
import { ElementorFooterBuilderPanel } from './ElementorFooterBuilderPanel';
import { HeaderFooterCustomizerPanel } from './HeaderFooterCustomizerPanel';
import { MediaGalleryModal } from '../media/MediaGalleryModal';
import {
  Bell,
  ChevronLeft,
  X,
  LayoutGrid,
  Package,
  Images,
  Search,
  Megaphone,
  Plus,
  Trash2,
  Copy,
  ArrowUp,
  ArrowDown,
  Eye,
  EyeOff,
  Hash,
  MoveHorizontal,
  Columns3,
  Smartphone,
  Tablet,
  Monitor,
  Filter,
  Paintbrush,
  Sparkles,
  RotateCcw,
  Upload,
  Layers,
  Palette,
  ChevronDown,
  ChevronRight,
  Check,
  ExternalLink,
  Type,
  AlignLeft,
  PlaySquare,
  Image as ImageIcon,
  MousePointerClick,
  Undo2,
  Redo2,
  ClipboardPaste,
  Columns,
  Minus,
  HelpCircle,
  Clock,
  Mail,
  GripVertical,
  PanelTop,
  PanelBottom,
} from 'lucide-react';

const AdvancedOptionsAccordion: React.FC<{
  value: BlockAdvancedOptions;
  onChange: (next: BlockAdvancedOptions) => void;
  extraContent?: React.ReactNode;
}> = ({ value, onChange, extraContent }) => {
  return (
    <div className="rounded-2xl border border-[#49454F]/80 bg-[#211F26] text-[#E6E0E9] overflow-hidden">
      <div className="px-3.5 py-2.5 text-[11px] font-semibold uppercase tracking-[0.06em] text-[#CAC4D0] flex items-center gap-2 bg-[#2B2930] border-b border-[#49454F]/70">
        <span>Espaciado y Animación</span>
      </div>
      <div className="p-3.5 space-y-3 bg-[#211F26]">
        {extraContent}
        <div className="grid grid-cols-3 gap-2">
          <div>
            <label className="block text-[10px] font-bold uppercase text-zinc-400 mb-1">
              Pad. Sup (px)
            </label>
            <input
              type="number"
              min={0}
              max={120}
              value={value.paddingTop}
              onChange={e =>
                onChange({ ...value, paddingTop: Math.max(0, Number(e.target.value) || 0) })
              }
              className="w-full px-2.5 py-1.5 rounded-lg bg-[#0d0f15] border border-[#282c3a] text-xs text-white focus:outline-none focus:border-rose-500"
            />
          </div>
          <div>
            <label className="block text-[10px] font-bold uppercase text-zinc-400 mb-1">
              Pad. Inf (px)
            </label>
            <input
              type="number"
              min={0}
              max={120}
              value={value.paddingBottom}
              onChange={e =>
                onChange({ ...value, paddingBottom: Math.max(0, Number(e.target.value) || 0) })
              }
              className="w-full px-2.5 py-1.5 rounded-lg bg-[#0d0f15] border border-[#282c3a] text-xs text-white focus:outline-none focus:border-rose-500"
            />
          </div>
          <div>
            <label className="block text-[10px] font-bold uppercase text-zinc-400 mb-1">
              Margen Inf
            </label>
            <input
              type="number"
              min={0}
              max={120}
              value={value.marginBottom}
              onChange={e =>
                onChange({ ...value, marginBottom: Math.max(0, Number(e.target.value) || 0) })
              }
              className="w-full px-2.5 py-1.5 rounded-lg bg-[#0d0f15] border border-[#282c3a] text-xs text-white focus:outline-none focus:border-rose-500"
            />
          </div>
        </div>

        <div>
          <label className="block text-[10px] font-bold uppercase text-zinc-400 mb-1">
            Animación de Entrada
          </label>
          <select
            value={value.animation}
            onChange={e =>
              onChange({ ...value, animation: e.target.value as StoreAnimationType })
            }
            className="w-full px-3 py-2 rounded-lg bg-[#0d0f15] border border-[#282c3a] text-xs text-white focus:outline-none focus:border-rose-500"
          >
            <option value="none">Sin Animación</option>
            <option value="fade-in">Suave (Fade In)</option>
            <option value="slide-up">Deslizar hacia arriba (Slide Up)</option>
            <option value="zoom-in">Escala Sutil (Zoom In)</option>
          </select>
        </div>
      </div>
    </div>
  );
};

interface VisualStyleOption<T extends string> {
  value: T;
  label: string;
  tag?: string;
  preview: React.ReactNode;
}

function VisualStyleGrid<T extends string>({
  label,
  value,
  options,
  onChange,
  accent = 'rose',
}: {
  label: string;
  value: T;
  options: VisualStyleOption<T>[];
  onChange: (next: T) => void;
  accent?: 'rose' | 'emerald';
}) {
  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between">
        <label className="block text-[11px] font-bold uppercase tracking-wider text-zinc-400">
          {label}
        </label>
        <span className="text-[10px] font-semibold text-zinc-500">
          {options.find(o => o.value === value)?.label || value}
        </span>
      </div>
      <div className="grid grid-cols-2 gap-2">
        {options.map(opt => {
          const active = opt.value === value;
          return (
            <button
              key={opt.value}
              type="button"
              onClick={() => onChange(opt.value)}
              className={`group relative p-2 rounded-xl border text-left transition-all flex flex-col gap-1.5 ${
                active
                  ? accent === 'emerald'
                    ? 'bg-emerald-500/12 border-emerald-500 ring-1 ring-emerald-500/40 text-white shadow-sm'
                    : 'bg-rose-500/12 border-rose-500 ring-1 ring-rose-500/40 text-white shadow-sm'
                  : 'bg-[#151822] border-[#252938] text-zinc-300 hover:border-[#373d52] hover:bg-[#191d29]'
              }`}
            >
              <div className="w-full h-11 rounded-lg bg-[#0d0f16] border border-white/5 overflow-hidden flex items-center justify-center p-1.5">
                {opt.preview}
              </div>
              <div className="flex items-center justify-between gap-1 min-w-0">
                <span className="text-[11px] font-bold leading-tight truncate">{opt.label}</span>
                {opt.tag && (
                  <span
                    className={`text-[9px] font-black px-1.5 py-0.5 rounded-md shrink-0 ${
                      active
                        ? accent === 'emerald'
                          ? 'bg-emerald-500 text-zinc-950'
                          : 'bg-rose-500 text-white'
                        : 'bg-white/5 text-zinc-400'
                    }`}
                  >
                    {opt.tag}
                  </span>
                )}
              </div>
            </button>
          );
        })}
      </div>
    </div>
  );
}

const THEME_EXCLUSIVE_CATEGORY_STYLES: Record<string, VisualStyleOption<CategoryWidgetStyle>[]> = {
  'tpl-artesanal-dark': [
    {
      value: 'brasas_ember',
      label: 'Brasa Encendida',
      tag: 'Exclusivo',
      preview: (
        <div className="grid grid-cols-3 gap-1 w-full">
          <div className="h-8 rounded-xl bg-[#17151a] border border-amber-500/70 relative flex items-center justify-center gap-1 px-1">
            <span className="w-2.5 h-2.5 rounded bg-amber-500/40" />
            <span className="h-1 w-5 rounded-full bg-white" />
            <span className="absolute inset-x-1.5 bottom-0 h-0.5 rounded-full bg-amber-400" />
          </div>
          <div className="h-8 rounded-xl bg-[#111218] border border-white/10 flex items-center justify-center px-1">
            <span className="h-1 w-6 rounded-full bg-zinc-500" />
          </div>
          <div className="h-8 rounded-xl bg-[#111218] border border-white/10 flex items-center justify-center px-1">
            <span className="h-1 w-6 rounded-full bg-zinc-500" />
          </div>
        </div>
      ),
    },
    {
      value: 'brasas_arch',
      label: 'Arco Gourmet',
      tag: 'Exclusivo',
      preview: (
        <div className="grid grid-cols-3 gap-1.5 w-full">
          <div className="h-9 rounded-t-xl rounded-b-md bg-[#16151c] border border-amber-500/80 flex flex-col items-center justify-center gap-1">
            <span className="w-3.5 h-3.5 rounded-t-lg rounded-b bg-amber-500/35 border border-amber-400/60" />
            <span className="h-1 w-5 rounded-full bg-amber-300" />
          </div>
          <div className="h-9 rounded-t-xl rounded-b-md bg-[#101117] border border-white/10 flex flex-col items-center justify-center gap-1">
            <span className="w-3.5 h-3.5 rounded-t-lg rounded-b bg-zinc-800" />
            <span className="h-1 w-5 rounded-full bg-zinc-500" />
          </div>
          <div className="h-9 rounded-t-xl rounded-b-md bg-[#101117] border border-white/10 flex flex-col items-center justify-center gap-1">
            <span className="w-3.5 h-3.5 rounded-t-lg rounded-b bg-zinc-800" />
            <span className="h-1 w-5 rounded-full bg-zinc-500" />
          </div>
        </div>
      ),
    },
    {
      value: 'brasas_obsidian',
      label: 'Obsidiana Minimal',
      tag: 'Exclusivo',
      preview: (
        <div className="grid grid-cols-2 gap-1.5 w-full">
          <div className="h-8 rounded-lg bg-[#15161e] border border-white/15 relative pl-2 pr-1.5 flex items-center justify-between">
            <span className="absolute left-0 top-1.5 bottom-1.5 w-1 rounded-r bg-amber-500" />
            <span className="h-1.5 w-8 rounded-full bg-white" />
            <span className="h-1.5 w-2 rounded-full bg-amber-400" />
          </div>
          <div className="h-8 rounded-lg bg-[#0d0e14] border border-white/10 px-2 flex items-center justify-between">
            <span className="h-1.5 w-8 rounded-full bg-zinc-500" />
            <span className="h-1.5 w-2 rounded-full bg-zinc-600" />
          </div>
        </div>
      ),
    },
  ],
  'tpl-hut-express': [
    {
      value: 'hut_ribbon',
      label: 'Cinta Express',
      tag: 'Exclusivo',
      preview: (
        <div className="flex items-center gap-1 w-full">
          <div className="flex-1 h-7 rounded-full bg-[#C8102E] flex items-center justify-center gap-1 px-1.5">
            <span className="w-2.5 h-2.5 rounded-full bg-white/30" />
            <span className="h-1.5 w-6 rounded-full bg-white" />
          </div>
          <div className="flex-1 h-7 rounded-full bg-white border border-zinc-300 flex items-center justify-center px-1.5">
            <span className="h-1.5 w-6 rounded-full bg-zinc-700" />
          </div>
        </div>
      ),
    },
    {
      value: 'hut_ticket',
      label: 'Ticket Fast-Food',
      tag: 'Exclusivo',
      preview: (
        <div className="grid grid-cols-3 gap-1 w-full">
          <div className="h-9 rounded-lg bg-white border border-[#C8102E] overflow-hidden flex flex-col items-center">
            <span className="w-full h-1.5 bg-[#C8102E]" />
            <span className="w-3 h-3 rounded bg-red-100 mt-1" />
            <span className="h-1 w-5 rounded-full bg-zinc-800 mt-1" />
          </div>
          <div className="h-9 rounded-lg bg-white border border-zinc-300 overflow-hidden flex flex-col items-center">
            <span className="w-full h-1.5 bg-zinc-200" />
            <span className="w-3 h-3 rounded bg-zinc-100 mt-1" />
            <span className="h-1 w-5 rounded-full bg-zinc-500 mt-1" />
          </div>
          <div className="h-9 rounded-lg bg-white border border-zinc-300 overflow-hidden flex flex-col items-center">
            <span className="w-full h-1.5 bg-zinc-200" />
            <span className="w-3 h-3 rounded bg-zinc-100 mt-1" />
            <span className="h-1 w-5 rounded-full bg-zinc-500 mt-1" />
          </div>
        </div>
      ),
    },
    {
      value: 'hut_circle_red',
      label: 'Medallón Rojo',
      tag: 'Exclusivo',
      preview: (
        <div className="flex items-center justify-around w-full">
          <div className="flex flex-col items-center gap-0.5">
            <span className="w-6 h-6 rounded-full border-2 border-[#C8102E] bg-white flex items-center justify-center">
              <span className="w-3.5 h-3.5 rounded-full bg-red-500/30" />
            </span>
            <span className="h-1 w-5 rounded-full bg-[#C8102E]" />
          </div>
          <div className="flex flex-col items-center gap-0.5">
            <span className="w-6 h-6 rounded-full border border-zinc-300 bg-white" />
            <span className="h-1 w-5 rounded-full bg-zinc-500" />
          </div>
          <div className="flex flex-col items-center gap-0.5">
            <span className="w-6 h-6 rounded-full border border-zinc-300 bg-white" />
            <span className="h-1 w-5 rounded-full bg-zinc-500" />
          </div>
        </div>
      ),
    },
  ],
  'tpl-atelier-botanico': [
    {
      value: 'atelier_polaroid',
      label: 'Postal Botánica',
      tag: 'Exclusivo',
      preview: (
        <div className="grid grid-cols-3 gap-1 w-full">
          <div className="h-9 rounded-lg bg-[#FFFDF8] border border-[#234B36] p-1 flex flex-col items-center justify-between">
            <span className="w-full h-4 rounded bg-[#E5DEC9]" />
            <span className="h-1 w-5 rounded-full bg-[#234B36]" />
          </div>
          <div className="h-9 rounded-lg bg-[#FFFDF8] border border-[#E5DEC9] p-1 flex flex-col items-center justify-between">
            <span className="w-full h-4 rounded bg-[#EFE9DC]" />
            <span className="h-1 w-5 rounded-full bg-zinc-500" />
          </div>
          <div className="h-9 rounded-lg bg-[#FFFDF8] border border-[#E5DEC9] p-1 flex flex-col items-center justify-between">
            <span className="w-full h-4 rounded bg-[#EFE9DC]" />
            <span className="h-1 w-5 rounded-full bg-zinc-500" />
          </div>
        </div>
      ),
    },
    {
      value: 'atelier_stamp',
      label: 'Sello Artesanal',
      tag: 'Exclusivo',
      preview: (
        <div className="flex items-center gap-1 w-full">
          <div className="flex-1 h-7 rounded-full bg-[#234B36] ring-1 ring-inset ring-white/25 flex items-center justify-center gap-1 px-1.5">
            <span className="h-1.5 w-6 rounded-full bg-[#F8F5EE]" />
            <span className="w-2 h-2 rounded-full bg-[#C85A32]" />
          </div>
          <div className="flex-1 h-7 rounded-full bg-[#EFE9DC] border border-[#DDD5C7] flex items-center justify-center px-1.5">
            <span className="h-1.5 w-6 rounded-full bg-[#1F241F]" />
          </div>
        </div>
      ),
    },
    {
      value: 'atelier_linen',
      label: 'Lino Editorial',
      tag: 'Exclusivo',
      preview: (
        <div className="flex items-center gap-2 w-full px-1">
          <div className="flex-1 pb-1 border-b-2 border-[#C85A32] flex items-center gap-1">
            <span className="w-3 h-3 rounded-full bg-[#EFE9DC]" />
            <span className="h-1.5 w-6 rounded-full bg-[#F8F5EE]" />
          </div>
          <div className="flex-1 pb-1 border-b-2 border-transparent flex items-center gap-1">
            <span className="w-3 h-3 rounded-full bg-zinc-700" />
            <span className="h-1.5 w-6 rounded-full bg-zinc-500" />
          </div>
        </div>
      ),
    },
  ],
  'tpl-costa-azul': [
    {
      value: 'costa_wave_pill',
      label: 'Ola Cobalto',
      tag: 'Exclusivo',
      preview: (
        <div className="flex items-center gap-1 w-full">
          <div className="flex-1 h-7 rounded-full bg-[#0F4C81] flex items-center justify-center gap-1 px-1.5">
            <span className="h-1.5 w-6 rounded-full bg-white" />
            <span className="w-2.5 h-2.5 rounded-full bg-[#FF6B57]" />
          </div>
          <div className="flex-1 h-7 rounded-full bg-white border border-sky-200 flex items-center justify-center px-1.5">
            <span className="h-1.5 w-6 rounded-full bg-[#0A2540]" />
          </div>
        </div>
      ),
    },
    {
      value: 'costa_tile_coral',
      label: 'Azulejo Mediterráneo',
      tag: 'Exclusivo',
      preview: (
        <div className="grid grid-cols-3 gap-1 w-full">
          <div className="h-9 rounded-lg bg-white border-2 border-[#0F4C81] relative flex flex-col items-center justify-center gap-1">
            <span className="absolute top-0.5 right-0.5 w-2 h-2 rounded-full bg-[#FF6B57]" />
            <span className="w-3.5 h-3.5 rounded bg-[#EAF3FA]" />
            <span className="h-1 w-5 rounded-full bg-[#0A2540]" />
          </div>
          <div className="h-9 rounded-lg bg-white border border-sky-200 flex flex-col items-center justify-center gap-1">
            <span className="w-3.5 h-3.5 rounded bg-[#EAF3FA]" />
            <span className="h-1 w-5 rounded-full bg-slate-400" />
          </div>
          <div className="h-9 rounded-lg bg-white border border-sky-200 flex flex-col items-center justify-center gap-1">
            <span className="w-3.5 h-3.5 rounded bg-[#EAF3FA]" />
            <span className="h-1 w-5 rounded-full bg-slate-400" />
          </div>
        </div>
      ),
    },
    {
      value: 'costa_dock_mini',
      label: 'Dock Costero',
      tag: 'Exclusivo',
      preview: (
        <div className="grid grid-cols-3 gap-1 w-full">
          <div className="h-9 rounded-lg bg-white border border-sky-300 relative flex flex-col items-center justify-center gap-0.5">
            <span className="w-3 h-3 rounded bg-[#EAF3FA]" />
            <span className="h-1 w-5 rounded-full bg-[#0F4C81]" />
            <span className="absolute inset-x-1.5 bottom-0 h-0.5 rounded-t bg-[#0F4C81]" />
          </div>
          <div className="h-9 rounded-lg bg-[#EAF3FA] flex flex-col items-center justify-center gap-0.5">
            <span className="w-3 h-3 rounded bg-white" />
            <span className="h-1 w-5 rounded-full bg-slate-500" />
          </div>
          <div className="h-9 rounded-lg bg-[#EAF3FA] flex flex-col items-center justify-center gap-0.5">
            <span className="w-3 h-3 rounded bg-white" />
            <span className="h-1 w-5 rounded-full bg-slate-500" />
          </div>
        </div>
      ),
    },
  ],
  'tpl-colmena-dorada': [
    {
      value: 'colmena_hex',
      label: 'Panal Hexagonal',
      tag: 'Exclusivo',
      preview: (
        <div className="grid grid-cols-3 gap-1 w-full">
          <div className="h-9 rounded-lg bg-[#FFFDF7] border border-[#C97A16] flex flex-col items-center justify-center gap-0.5">
            <span
              style={{ clipPath: 'polygon(50% 0%, 95% 25%, 95% 75%, 50% 100%, 5% 75%, 5% 25%)' }}
              className="w-4 h-4 bg-[#E7A834]"
            />
            <span className="h-1 w-5 rounded-full bg-[#2C1D0E]" />
          </div>
          <div className="h-9 rounded-lg bg-[#F5EBDA] border border-[#E8D8BA] flex flex-col items-center justify-center gap-0.5">
            <span
              style={{ clipPath: 'polygon(50% 0%, 95% 25%, 95% 75%, 50% 100%, 5% 75%, 5% 25%)' }}
              className="w-4 h-4 bg-[#E8D8BA]"
            />
            <span className="h-1 w-5 rounded-full bg-[#6B5439]" />
          </div>
          <div className="h-9 rounded-lg bg-[#F5EBDA] border border-[#E8D8BA] flex flex-col items-center justify-center gap-0.5">
            <span
              style={{ clipPath: 'polygon(50% 0%, 95% 25%, 95% 75%, 50% 100%, 5% 75%, 5% 25%)' }}
              className="w-4 h-4 bg-[#E8D8BA]"
            />
            <span className="h-1 w-5 rounded-full bg-[#6B5439]" />
          </div>
        </div>
      ),
    },
    {
      value: 'colmena_gota',
      label: 'Gota de Miel',
      tag: 'Exclusivo',
      preview: (
        <div className="flex items-center gap-1 w-full">
          <div className="flex-1 h-7 rounded-full bg-[#2C1D0E] flex items-center justify-center gap-1 px-1.5">
            <span className="w-2 h-2 rounded-full bg-[#E7A834]" />
            <span className="h-1.5 w-6 rounded-full bg-[#FBF7EE]" />
          </div>
          <div className="flex-1 h-7 rounded-full bg-[#F5EBDA] border border-[#E8D8BA] flex items-center justify-center px-1.5">
            <span className="h-1.5 w-6 rounded-full bg-[#2C1D0E]" />
          </div>
        </div>
      ),
    },
    {
      value: 'colmena_sello',
      label: 'Sello de Cera',
      tag: 'Exclusivo',
      preview: (
        <div className="grid grid-cols-2 gap-1.5 w-full">
          <div className="h-8 rounded-lg bg-[#FFFDF7] border-y-2 border-x border-[#C97A16] px-1.5 flex items-center gap-1">
            <span className="w-3 h-3 rounded-full bg-[#F5EBDA] border border-[#C97A16]" />
            <span className="h-1.5 w-7 rounded-full bg-[#2C1D0E]" />
          </div>
          <div className="h-8 rounded-lg bg-[#FFFDF7] border-y-2 border-x border-[#E8D8BA] px-1.5 flex items-center gap-1">
            <span className="w-3 h-3 rounded-full bg-[#F5EBDA]" />
            <span className="h-1.5 w-7 rounded-full bg-[#6B5439]" />
          </div>
        </div>
      ),
    },
  ],
  'tpl-tostaduria-noir': [
    {
      value: 'cafe_roast_tab',
      label: 'Ficha de Tueste',
      tag: 'Exclusivo',
      preview: (
        <div className="grid grid-cols-2 gap-1.5 w-full">
          <div className="h-8 rounded-lg bg-[#1F1814] border border-[#C47A44]/70 relative px-2 flex items-center justify-between">
            <span className="absolute inset-x-0 top-0 h-0.5 bg-[#C47A44]" />
            <span className="h-1.5 w-8 rounded-full bg-[#E6D5C3]" />
            <span className="h-1.5 w-2.5 rounded-full bg-[#C47A44]" />
          </div>
          <div className="h-8 rounded-lg bg-[#171210] border border-[#2E241E] px-2 flex items-center justify-between">
            <span className="h-1.5 w-8 rounded-full bg-[#7A6858]" />
            <span className="h-1.5 w-2.5 rounded-full bg-[#5A4A3E]" />
          </div>
        </div>
      ),
    },
    {
      value: 'cafe_cup_pill',
      label: 'Píldora Espresso',
      tag: 'Exclusivo',
      preview: (
        <div className="flex items-center gap-1 w-full">
          <div className="flex-1 h-7 rounded-full bg-[#E6D5C3] flex items-center justify-center gap-1 px-1.5">
            <span className="h-1.5 w-6 rounded-full bg-[#120E0C]" />
            <span className="w-2.5 h-2.5 rounded-full bg-[#C47A44]" />
          </div>
          <div className="flex-1 h-7 rounded-full bg-[#181310] border border-[#2E241E] flex items-center justify-center px-1.5">
            <span className="h-1.5 w-6 rounded-full bg-[#A89482]" />
          </div>
        </div>
      ),
    },
    {
      value: 'cafe_origin_badge',
      label: 'Sello de Origen',
      tag: 'Exclusivo',
      preview: (
        <div className="grid grid-cols-3 gap-1 w-full">
          <div className="h-9 rounded-lg bg-[#1C1613] border border-[#C47A44] flex flex-col items-center justify-center gap-0.5">
            <span className="w-4 h-4 rounded-full bg-[#120E0C] border border-[#C47A44]" />
            <span className="h-1 w-5 rounded-full bg-[#E6D5C3]" />
          </div>
          <div className="h-9 rounded-lg bg-[#14100E] border border-[#2A211C] flex flex-col items-center justify-center gap-0.5">
            <span className="w-4 h-4 rounded-full bg-[#120E0C] border border-[#2E241E]" />
            <span className="h-1 w-5 rounded-full bg-[#7A6858]" />
          </div>
          <div className="h-9 rounded-lg bg-[#14100E] border border-[#2A211C] flex flex-col items-center justify-center gap-0.5">
            <span className="w-4 h-4 rounded-full bg-[#120E0C] border border-[#2E241E]" />
            <span className="h-1 w-5 rounded-full bg-[#7A6858]" />
          </div>
        </div>
      ),
    },
  ],
};

const THEME_EXCLUSIVE_CARD_STYLES: Record<string, VisualStyleOption<ProductCardStyle>[]> = {
  'tpl-artesanal-dark': [
    {
      value: 'brasas_gourmet',
      label: 'Brasa Gourmet',
      tag: 'Exclusivo',
      preview: (
        <div className="w-full h-12 rounded-lg bg-[#111218] border border-amber-500/50 overflow-hidden flex flex-col justify-between">
          <div className="h-6 bg-gradient-to-tr from-zinc-900 to-amber-600/30 relative">
            <span className="absolute bottom-0.5 right-1 px-1 py-0.2 rounded bg-black/80 text-[6px] text-amber-400 font-bold">S/</span>
          </div>
          <div className="px-1.5 pb-1 flex items-center justify-between gap-1">
            <span className="h-1 w-8 rounded-full bg-white/85" />
            <span className="h-2.5 w-6 rounded bg-amber-500" />
          </div>
        </div>
      ),
    },
    {
      value: 'brasas_horno',
      label: 'Horno de Leña',
      tag: 'Exclusivo',
      preview: (
        <div className="w-full h-12 rounded-lg bg-[#12131a] border border-white/15 p-1.5 flex items-center gap-1.5">
          <span className="w-8 h-8 rounded-md bg-gradient-to-br from-amber-500/30 to-zinc-900 border border-amber-500/30 shrink-0" />
          <div className="flex-1 space-y-1">
            <span className="block h-1.5 w-10 rounded-full bg-white/90" />
            <span className="block h-1 w-7 rounded-full bg-zinc-500" />
            <div className="flex items-center justify-between">
              <span className="h-1.5 w-5 rounded-full bg-amber-400" />
              <span className="w-3 h-3 rounded-full bg-amber-500" />
            </div>
          </div>
        </div>
      ),
    },
    {
      value: 'brasas_nocturna',
      label: 'Nocturna Glass',
      tag: 'Exclusivo',
      preview: (
        <div className="w-full h-12 rounded-xl bg-white/[0.06] border border-white/15 p-1 flex flex-col justify-between">
          <div className="h-5 rounded-lg bg-gradient-to-r from-zinc-800 to-amber-500/25" />
          <div className="flex items-center justify-between px-0.5">
            <span className="h-1.5 w-6 rounded-full bg-amber-400" />
            <span className="h-2.5 w-7 rounded-full bg-amber-500" />
          </div>
        </div>
      ),
    },
  ],
  'tpl-hut-express': [
    {
      value: 'hut_combo',
      label: 'Combo Express',
      tag: 'Exclusivo',
      preview: (
        <div className="w-full h-12 rounded-lg bg-white border border-zinc-200 overflow-hidden flex flex-col justify-between">
          <div className="h-5 bg-zinc-100 relative">
            <span className="absolute top-1 left-0 w-6 h-2 rounded-r-full bg-[#C8102E]" />
          </div>
          <div className="px-1.5 pb-1 space-y-1">
            <div className="flex items-center justify-between">
              <span className="h-1 w-7 rounded-full bg-zinc-800" />
              <span className="h-1.5 w-4 rounded-full bg-[#C8102E]" />
            </div>
            <span className="block h-2.5 w-full rounded bg-[#C8102E]" />
          </div>
        </div>
      ),
    },
    {
      value: 'hut_fast_row',
      label: 'Fila Fast-Food',
      tag: 'Exclusivo',
      preview: (
        <div className="w-full h-12 rounded-lg bg-white border border-zinc-200 p-1.5 flex items-center gap-1.5">
          <span className="w-8 h-8 rounded-md bg-zinc-100 border border-zinc-200 shrink-0" />
          <div className="flex-1 space-y-1">
            <span className="block h-1.5 w-9 rounded-full bg-zinc-900" />
            <span className="block h-1 w-6 rounded-full bg-zinc-400" />
            <div className="flex items-center justify-between">
              <span className="h-1.5 w-5 rounded-full bg-[#C8102E]" />
              <span className="h-2.5 w-6 rounded bg-[#C8102E]" />
            </div>
          </div>
        </div>
      ),
    },
    {
      value: 'hut_promo_card',
      label: 'Promo Carmesí',
      tag: 'Exclusivo',
      preview: (
        <div className="w-full h-12 rounded-lg bg-white border-2 border-[#C8102E]/60 overflow-hidden flex flex-col justify-between">
          <div className="h-5 bg-zinc-100 relative">
            <span className="absolute bottom-0.5 right-1 w-5 h-2 rounded-full bg-zinc-900" />
          </div>
          <div className="px-1.5 pb-1">
            <span className="block h-2.5 w-full rounded-full bg-[#C8102E]" />
          </div>
        </div>
      ),
    },
  ],
  'tpl-atelier-botanico': [
    {
      value: 'atelier_editorial',
      label: 'Vitrina Editorial',
      tag: 'Exclusivo',
      preview: (
        <div className="w-full h-12 rounded-xl bg-[#FFFDF8] border border-[#E5DEC9] p-1 flex flex-col justify-between">
          <div className="h-5 rounded-lg bg-[#EFE9DC] relative">
            <span className="absolute top-0.5 left-0.5 w-4 h-1.5 rounded-full bg-[#C85A32]" />
          </div>
          <div className="flex items-center justify-between px-0.5">
            <span className="h-1.5 w-5 rounded-full bg-[#234B36]" />
            <span className="h-2.5 w-6 rounded-full bg-[#234B36]" />
          </div>
        </div>
      ),
    },
    {
      value: 'atelier_menu_sheet',
      label: 'Carta de Bistró',
      tag: 'Exclusivo',
      preview: (
        <div className="w-full h-12 rounded-lg bg-[#FFFDF8] border border-[#DDD5C7] p-1.5 flex items-center gap-1.5">
          <span className="w-8 h-8 rounded-lg bg-[#EFE9DC] border border-[#DDD5C7] shrink-0" />
          <div className="flex-1 space-y-1">
            <span className="block h-1.5 w-9 rounded-full bg-[#1F241F]" />
            <span className="block h-1 w-6 rounded-full bg-[#8A8F86]" />
            <div className="flex items-center justify-between">
              <span className="h-1.5 w-5 rounded-full bg-[#234B36]" />
              <span className="h-2.5 w-5 rounded-full bg-[#C85A32]" />
            </div>
          </div>
        </div>
      ),
    },
    {
      value: 'atelier_terracotta',
      label: 'Tarjeta Terracota',
      tag: 'Exclusivo',
      preview: (
        <div className="w-full h-12 rounded-xl bg-[#F3EDE0] border border-[#DDD5C7] overflow-hidden flex flex-col justify-between">
          <div className="h-5 bg-[#E7DFCE] relative">
            <span className="absolute bottom-0.5 left-1 w-5 h-2 rounded-full bg-[#FFFDF8]" />
          </div>
          <div className="px-1.5 pb-1">
            <span className="block h-2.5 w-full rounded-full bg-[#234B36]" />
          </div>
        </div>
      ),
    },
  ],
  'tpl-costa-azul': [
    {
      value: 'costa_flash',
      label: 'Tarjeta Flash',
      tag: 'Exclusivo',
      preview: (
        <div className="w-full h-12 rounded-xl bg-white border border-sky-200 overflow-hidden flex flex-col justify-between">
          <div className="h-5 bg-[#EAF3FA] relative">
            <span className="absolute top-0.5 left-0.5 w-4 h-1.5 rounded-full bg-[#FF6B57]" />
          </div>
          <div className="px-1.5 pb-1 flex items-center justify-between">
            <span className="h-1.5 w-5 rounded-full bg-[#0F4C81]" />
            <span className="h-2.5 w-6 rounded-full bg-[#FF6B57]" />
          </div>
        </div>
      ),
    },
    {
      value: 'costa_quick_row',
      label: 'Fila 1-Toque',
      tag: 'Exclusivo',
      preview: (
        <div className="w-full h-12 rounded-lg bg-white border border-sky-200 p-1.5 flex items-center gap-1.5">
          <span className="w-8 h-8 rounded-lg bg-[#EAF3FA] shrink-0" />
          <div className="flex-1 space-y-1">
            <span className="block h-1.5 w-9 rounded-full bg-[#0A2540]" />
            <span className="block h-1 w-6 rounded-full bg-slate-400" />
            <div className="flex items-center justify-between">
              <span className="h-1.5 w-5 rounded-full bg-[#0F4C81]" />
              <span className="w-3 h-3 rounded-full bg-[#FF6B57]" />
            </div>
          </div>
        </div>
      ),
    },
    {
      value: 'costa_card_mar',
      label: 'Vitrina Cobalto',
      tag: 'Exclusivo',
      preview: (
        <div className="w-full h-12 rounded-lg bg-white border border-sky-200 overflow-hidden flex flex-col justify-between">
          <span className="block h-1 w-full bg-[#0F4C81]" />
          <div className="h-5 bg-[#EAF3FA] relative">
            <span className="absolute bottom-0.5 right-1 w-5 h-2 rounded-full bg-white" />
          </div>
          <div className="px-1.5 pb-1">
            <span className="block h-2.5 w-full rounded bg-[#0F4C81]" />
          </div>
        </div>
      ),
    },
  ],
  'tpl-colmena-dorada': [
    {
      value: 'colmena_tarro',
      label: 'Frasco de Cosecha',
      tag: 'Exclusivo',
      preview: (
        <div className="w-full h-12 rounded-xl bg-[#FFFDF7] border border-[#E8D8BA] overflow-hidden flex flex-col justify-between">
          <div className="h-5 bg-[#F5EBDA] relative">
            <span className="absolute top-0.5 left-0.5 w-5 h-1.5 rounded-full bg-[#E7A834]" />
          </div>
          <div className="px-1.5 pb-1 space-y-1">
            <div className="flex items-center justify-between">
              <span className="h-1 w-6 rounded-full bg-[#2C1D0E]" />
              <span className="h-1.5 w-4 rounded-full bg-[#C97A16]" />
            </div>
            <span className="block h-2.5 w-full rounded-full bg-[#2C1D0E]" />
          </div>
        </div>
      ),
    },
    {
      value: 'colmena_etiqueta',
      label: 'Etiqueta de Apiario',
      tag: 'Exclusivo',
      preview: (
        <div className="w-full h-12 rounded-lg bg-white border border-[#E8D8BA] p-1">
          <div className="w-full h-full rounded border border-dashed border-[#C97A16]/60 p-1 flex flex-col justify-between">
            <span className="h-4 w-full rounded bg-[#F5EBDA]" />
            <div className="flex items-center justify-between">
              <span className="h-1.5 w-5 rounded-full bg-[#C97A16]" />
              <span className="h-2.5 w-6 rounded-full bg-[#C97A16]" />
            </div>
          </div>
        </div>
      ),
    },
    {
      value: 'colmena_panal_row',
      label: 'Fila Mielera',
      tag: 'Exclusivo',
      preview: (
        <div className="w-full h-12 rounded-lg bg-[#FFFDF7] border border-[#E8D8BA] p-1.5 flex items-center gap-1.5">
          <span className="w-8 h-8 rounded-lg bg-[#F5EBDA] border border-[#E8D8BA] shrink-0" />
          <div className="flex-1 space-y-1">
            <span className="block h-1.5 w-9 rounded-full bg-[#2C1D0E]" />
            <span className="block h-1 w-6 rounded-full bg-[#8C7051]" />
            <div className="flex items-center justify-between">
              <span className="h-1.5 w-5 rounded-full bg-[#C97A16]" />
              <span className="w-3 h-3 rounded-full bg-[#2C1D0E]" />
            </div>
          </div>
        </div>
      ),
    },
  ],
  'tpl-tostaduria-noir': [
    {
      value: 'cafe_bolsa',
      label: 'Bolsa de Tostaduría',
      tag: 'Exclusivo',
      preview: (
        <div className="w-full h-12 rounded-lg bg-[#181310] border border-[#2E241E] overflow-hidden flex flex-col justify-between">
          <div className="h-5 bg-[#120E0C] relative">
            <span className="absolute top-0.5 left-0.5 w-5 h-1.5 rounded bg-[#C47A44]" />
          </div>
          <div className="px-1.5 pb-1 space-y-1">
            <div className="flex items-center justify-between">
              <span className="h-1 w-6 rounded-full bg-[#E6D5C3]" />
              <span className="h-1.5 w-4 rounded-full bg-[#C47A44]" />
            </div>
            <span className="block h-2.5 w-full rounded bg-[#E6D5C3]" />
          </div>
        </div>
      ),
    },
    {
      value: 'cafe_cata_card',
      label: 'Tarjeta de Cata',
      tag: 'Exclusivo',
      preview: (
        <div className="w-full h-12 rounded-lg bg-[#14100E] border border-[#2A211C] p-1 flex flex-col justify-between">
          <div className="h-5 rounded bg-[#1F1814]" />
          <div className="flex items-center justify-between px-0.5">
            <span className="h-1.5 w-5 rounded-full bg-[#E6D5C3]" />
            <span className="h-2.5 w-6 rounded-full bg-[#C47A44]" />
          </div>
        </div>
      ),
    },
    {
      value: 'cafe_barra_row',
      label: 'Fila Espresso Bar',
      tag: 'Exclusivo',
      preview: (
        <div className="w-full h-12 rounded-lg bg-[#181310] border border-[#2E241E] p-1.5 flex items-center gap-1.5">
          <span className="w-8 h-8 rounded bg-[#120E0C] border border-[#2E241E] shrink-0" />
          <div className="flex-1 space-y-1">
            <span className="block h-1.5 w-9 rounded-full bg-[#F5EDE4]" />
            <span className="block h-1 w-6 rounded-full bg-[#8C7866]" />
            <div className="flex items-center justify-between">
              <span className="h-1.5 w-5 rounded-full bg-[#E6D5C3]" />
              <span className="w-3 h-3 rounded-full bg-[#E6D5C3]" />
            </div>
          </div>
        </div>
      ),
    },
  ],
};

const CATEGORY_STYLE_OPTIONS: VisualStyleOption<CategoryWidgetStyle>[] = [
  {
    value: 'bento_soft',
    label: 'Bento Suave',
    tag: 'App',
    preview: (
      <div className="grid grid-cols-3 gap-1.5 w-full">
        <div className="h-8 rounded-xl bg-rose-500/20 border border-rose-500/70 flex flex-col items-center justify-center gap-0.5 px-1">
          <span className="w-3 h-3 rounded-md bg-rose-500" />
          <span className="h-1 w-6 rounded-full bg-white/90" />
        </div>
        <div className="h-8 rounded-xl bg-zinc-800/80 border border-zinc-700/70 flex flex-col items-center justify-center gap-0.5 px-1">
          <span className="w-3 h-3 rounded-md bg-zinc-700" />
          <span className="h-1 w-5 rounded-full bg-zinc-500" />
        </div>
        <div className="h-8 rounded-xl bg-zinc-800/80 border border-zinc-700/70 flex flex-col items-center justify-center gap-0.5 px-1">
          <span className="w-3 h-3 rounded-md bg-zinc-700" />
          <span className="h-1 w-5 rounded-full bg-zinc-500" />
        </div>
      </div>
    ),
  },
  {
    value: 'editorial_photo',
    label: 'Vitrina Foto',
    tag: 'Visual',
    preview: (
      <div className="grid grid-cols-2 gap-1.5 w-full">
        <div className="h-8 rounded-xl bg-gradient-to-tr from-rose-950 via-rose-700/60 to-amber-500/50 border border-rose-400/70 p-1 flex flex-col justify-end">
          <span className="h-1.5 w-8 rounded-full bg-white" />
        </div>
        <div className="h-8 rounded-xl bg-gradient-to-tr from-zinc-900 via-zinc-800 to-zinc-700 border border-zinc-700/70 p-1 flex flex-col justify-end">
          <span className="h-1.5 w-7 rounded-full bg-zinc-400" />
        </div>
      </div>
    ),
  },
  {
    value: 'float_avatar',
    label: 'Medallón Pro',
    tag: 'App',
    preview: (
      <div className="flex items-center justify-center gap-2.5 w-full">
        <div className="flex flex-col items-center gap-1">
          <span className="w-5 h-5 rounded-full ring-2 ring-rose-500 ring-offset-1 ring-offset-[#12141c] bg-rose-500/30" />
          <span className="h-1 w-5 rounded-full bg-white/90" />
        </div>
        <div className="flex flex-col items-center gap-1">
          <span className="w-5 h-5 rounded-full ring-1 ring-zinc-700 bg-zinc-800" />
          <span className="h-1 w-4 rounded-full bg-zinc-500" />
        </div>
        <div className="flex flex-col items-center gap-1">
          <span className="w-5 h-5 rounded-full ring-1 ring-zinc-700 bg-zinc-800" />
          <span className="h-1 w-4 rounded-full bg-zinc-500" />
        </div>
      </div>
    ),
  },
  {
    value: 'neon_pill',
    label: 'Cápsula Neo',
    tag: 'Moderna',
    preview: (
      <div className="flex items-center justify-center gap-1.5 w-full">
        <span className="h-5 px-2 rounded-full bg-rose-500 flex items-center gap-1">
          <span className="w-2 h-2 rounded-full bg-white" />
          <span className="h-1 w-5 rounded-full bg-white/90" />
        </span>
        <span className="h-5 px-2 rounded-full bg-zinc-800/90 border border-zinc-700 flex items-center gap-1">
          <span className="w-2 h-2 rounded-full bg-zinc-500" />
          <span className="h-1 w-4 rounded-full bg-zinc-400" />
        </span>
      </div>
    ),
  },
  {
    value: 'underline_tab',
    label: 'Línea Editorial',
    tag: 'Clean',
    preview: (
      <div className="grid grid-cols-3 gap-1.5 w-full items-end pb-0.5">
        <div className="flex flex-col items-center gap-1">
          <span className="h-1.5 w-7 rounded-full bg-white" />
          <span className="h-0.5 w-full rounded-full bg-rose-500" />
        </div>
        <div className="flex flex-col items-center gap-1">
          <span className="h-1.5 w-6 rounded-full bg-zinc-500" />
          <span className="h-0.5 w-full rounded-full bg-zinc-800" />
        </div>
        <div className="flex flex-col items-center gap-1">
          <span className="h-1.5 w-6 rounded-full bg-zinc-500" />
          <span className="h-0.5 w-full rounded-full bg-zinc-800" />
        </div>
      </div>
    ),
  },
  {
    value: 'accent_rail',
    label: 'Barra Acento',
    tag: 'Ecom',
    preview: (
      <div className="grid grid-cols-2 gap-1.5 w-full">
        <div className="h-7 rounded-lg bg-zinc-800 border border-zinc-700 overflow-hidden flex items-center">
          <span className="w-1 h-full bg-rose-500 shrink-0" />
          <div className="flex items-center gap-1 px-1.5 flex-1">
            <span className="w-2.5 h-2.5 rounded bg-rose-500/30 shrink-0" />
            <span className="h-1.5 flex-1 rounded bg-white/85" />
          </div>
        </div>
        <div className="h-7 rounded-lg bg-zinc-900 border border-zinc-800 overflow-hidden flex items-center">
          <span className="w-1 h-full bg-zinc-700 shrink-0" />
          <div className="flex items-center gap-1 px-1.5 flex-1">
            <span className="w-2.5 h-2.5 rounded bg-zinc-800 shrink-0" />
            <span className="h-1.5 flex-1 rounded bg-zinc-600" />
          </div>
        </div>
      </div>
    ),
  },
  {
    value: 'frosted_glass',
    label: 'Cristal Frosted',
    tag: 'Glass',
    preview: (
      <div className="grid grid-cols-2 gap-1.5 w-full">
        <div className="h-7 rounded-xl bg-white/15 border border-white/30 backdrop-blur-md flex items-center justify-center gap-1 px-1.5 shadow-inner">
          <span className="w-2.5 h-2.5 rounded-full bg-rose-400" />
          <span className="h-1.5 w-7 rounded-full bg-white" />
        </div>
        <div className="h-7 rounded-xl bg-white/5 border border-white/10 flex items-center justify-center gap-1 px-1.5">
          <span className="w-2.5 h-2.5 rounded-full bg-zinc-600" />
          <span className="h-1.5 w-6 rounded-full bg-zinc-500" />
        </div>
      </div>
    ),
  },
  {
    value: 'solid_duo',
    label: 'Bloque Dúo',
    tag: 'Bold',
    preview: (
      <div className="grid grid-cols-2 gap-1.5 w-full">
        <div className="h-7 rounded-xl bg-rose-500 flex items-center gap-1.5 px-1.5 shadow-sm">
          <span className="w-3.5 h-3.5 rounded-lg bg-black/20 shrink-0" />
          <span className="h-1.5 flex-1 rounded-full bg-white" />
        </div>
        <div className="h-7 rounded-xl bg-zinc-800/90 border border-zinc-700/70 flex items-center gap-1.5 px-1.5">
          <span className="w-3.5 h-3.5 rounded-lg bg-zinc-700 shrink-0" />
          <span className="h-1.5 flex-1 rounded-full bg-zinc-500" />
        </div>
      </div>
    ),
  },
];

const PRODUCT_CARD_STYLE_OPTIONS: VisualStyleOption<ProductCardStyle>[] = [
  {
    value: 'app_delivery',
    label: 'App Delivery',
    tag: 'App',
    preview: (
      <div className="w-12 h-8 rounded-lg bg-zinc-800 border border-zinc-700 p-0.5 flex flex-col justify-between relative">
        <div className="h-4 rounded bg-zinc-700" />
        <span className="w-2.5 h-2.5 rounded-full bg-rose-500 absolute right-1 top-3" />
        <div className="h-1.5 w-7 rounded bg-zinc-400" />
      </div>
    ),
  },
  {
    value: 'ecom_retail',
    label: 'Retail Pro',
    tag: 'Ecom',
    preview: (
      <div className="w-12 h-8 rounded-lg bg-zinc-800 border border-zinc-700 p-0.5 flex flex-col justify-between">
        <div className="h-4 rounded bg-zinc-700" />
        <div className="h-2 rounded bg-rose-500" />
      </div>
    ),
  },
  {
    value: 'ecom_glass',
    label: 'Glass Cristal',
    tag: 'Ecom',
    preview: (
      <div className="w-12 h-8 rounded-lg bg-white/10 border border-white/25 p-0.5 flex flex-col justify-between">
        <div className="h-4 rounded bg-zinc-700/80 relative">
          <span className="w-4 h-1.5 rounded bg-black/70 absolute bottom-0.5 left-0.5" />
        </div>
        <div className="h-1.5 w-full rounded bg-white/30" />
      </div>
    ),
  },
  {
    value: 'app_split',
    label: 'Split App',
    tag: 'App',
    preview: (
      <div className="w-full h-7 rounded-lg bg-zinc-800 border border-zinc-700 p-1 flex items-center gap-1.5">
        <div className="w-5 h-5 rounded bg-zinc-700 shrink-0" />
        <div className="flex-1 space-y-1">
          <div className="h-1.5 w-10 rounded bg-zinc-300" />
          <div className="h-1 w-6 rounded bg-rose-500" />
        </div>
      </div>
    ),
  },
  {
    value: 'elegante',
    label: 'Elegante',
    preview: (
      <div className="w-12 h-8 rounded-lg bg-zinc-800 border border-zinc-700 p-0.5 flex flex-col justify-between">
        <div className="h-4 rounded bg-zinc-700" />
        <div className="flex justify-between items-center">
          <span className="h-1.5 w-4 rounded bg-amber-400" />
          <span className="w-3 h-2 rounded bg-rose-500" />
        </div>
      </div>
    ),
  },
  {
    value: 'clasica',
    label: 'Clásica',
    preview: (
      <div className="w-12 h-8 rounded-lg bg-zinc-800 border border-zinc-700 border-t-2 border-t-rose-500 p-0.5 flex flex-col justify-between">
        <div className="h-3.5 rounded bg-zinc-700" />
        <div className="h-1.5 w-8 rounded bg-zinc-400" />
      </div>
    ),
  },
  {
    value: 'compacta',
    label: 'Compacta',
    preview: (
      <div className="w-full h-7 rounded-lg bg-zinc-800 border border-zinc-700 p-1 flex items-center justify-between gap-1">
        <div className="w-5 h-5 rounded bg-zinc-700" />
        <div className="h-1.5 flex-1 rounded bg-zinc-400" />
        <div className="w-3 h-3 rounded bg-rose-500" />
      </div>
    ),
  },
  {
    value: 'minimalista',
    label: 'Minimalista',
    preview: (
      <div className="w-12 h-8 rounded-lg border border-zinc-700 p-0.5 flex flex-col justify-between">
        <div className="h-4 rounded bg-zinc-800" />
        <div className="h-1.5 w-6 rounded bg-zinc-500" />
      </div>
    ),
  },
  {
    value: 'inmersiva',
    label: 'Póster Full',
    preview: (
      <div className="w-12 h-8 rounded-lg bg-gradient-to-t from-black to-zinc-700 border border-zinc-700 p-1 flex items-end">
        <div className="h-1.5 w-8 rounded bg-white/90" />
      </div>
    ),
  },
  {
    value: 'vitrina',
    label: 'Vitrina',
    preview: (
      <div className="w-12 h-8 rounded-lg bg-zinc-900 border border-zinc-700 p-0.5 flex flex-col justify-end relative">
        <div className="w-6 h-6 rounded-full bg-zinc-700 mx-auto -mt-2 border border-zinc-600" />
        <div className="h-1.5 w-7 rounded bg-zinc-400 mx-auto" />
      </div>
    ),
  },
  {
    value: 'bento',
    label: 'Bento Grid',
    preview: (
      <div className="grid grid-cols-2 gap-1 w-full h-7">
        <div className="rounded bg-zinc-800 border border-zinc-700" />
        <div className="rounded bg-rose-500/20 border border-rose-500/50" />
      </div>
    ),
  },
  {
    value: 'galeria',
    label: 'Editorial',
    preview: (
      <div className="w-12 h-8 rounded-lg bg-zinc-800 border border-zinc-700 p-1 flex flex-col items-center justify-center gap-0.5">
        <div className="w-7 h-4 rounded bg-zinc-700" />
        <div className="w-6 h-1 rounded bg-zinc-300" />
      </div>
    ),
  },
  {
    value: 'lista_menu',
    label: 'Trattoria',
    preview: (
      <div className="w-full h-7 rounded-lg border border-zinc-700 p-1 flex flex-col justify-center gap-1">
        <div className="flex justify-between">
          <span className="h-1.5 w-10 rounded bg-zinc-300" />
          <span className="h-1.5 w-4 rounded bg-amber-400" />
        </div>
        <div className="h-1 w-14 rounded bg-zinc-600" />
      </div>
    ),
  },
  {
    value: 'neon_promo',
    label: 'Neón Promo',
    preview: (
      <div className="w-12 h-8 rounded-lg bg-zinc-950 border-2 border-rose-500 p-0.5 flex flex-col justify-between shadow-[0_0_8px_rgba(244,63,94,0.45)]">
        <div className="h-4 rounded bg-zinc-800" />
        <div className="h-1.5 w-7 rounded bg-rose-400" />
      </div>
    ),
  },
];

const SLIDER_STYLE_OPTIONS: VisualStyleOption<NonNullable<SliderBlockConfig['visualStyle']>>[] = [
  {
    value: 'classic',
    label: 'Clásico Lateral',
    preview: (
      <div className="w-full h-7 rounded bg-gradient-to-r from-black/80 via-zinc-700 to-zinc-600 p-1 flex items-center">
        <span className="h-1.5 w-8 rounded bg-white/90" />
      </div>
    ),
  },
  {
    value: 'cinema',
    label: 'Cinema Centro',
    preview: (
      <div className="w-full h-7 rounded bg-zinc-800 p-1 flex items-center justify-center">
        <span className="h-1.5 w-10 rounded bg-white/90" />
      </div>
    ),
  },
  {
    value: 'floating_glass',
    label: 'Cristal Flotante',
    tag: 'Modern',
    preview: (
      <div className="w-full h-7 rounded bg-zinc-700 p-1 flex items-center justify-center">
        <span className="h-4 w-14 rounded bg-white/20 backdrop-blur border border-white/30" />
      </div>
    ),
  },
  {
    value: 'split_card',
    label: 'Split Foto',
    preview: (
      <div className="w-full h-7 rounded bg-zinc-800 grid grid-cols-2 gap-1 p-0.5">
        <span className="rounded bg-zinc-900" />
        <span className="rounded bg-rose-500/40" />
      </div>
    ),
  },
  {
    value: 'magazine',
    label: 'Editorial',
    preview: (
      <div className="w-full h-7 rounded bg-zinc-800 p-1 flex flex-col justify-between">
        <span className="h-1 w-5 rounded bg-amber-400" />
        <span className="h-1.5 w-11 rounded bg-white/90" />
      </div>
    ),
  },
];

const SEARCH_STYLE_OPTIONS: VisualStyleOption<SearchBarBlockConfig['visualStyle']>[] = [
  {
    value: 'modern',
    label: 'Caja Moderna',
    preview: <div className="w-full h-5 rounded-lg bg-zinc-800 border border-zinc-600" />,
  },
  {
    value: 'pill',
    label: 'Cápsula Pill',
    tag: 'App',
    preview: <div className="w-full h-5 rounded-full bg-zinc-800 border border-zinc-600" />,
  },
  {
    value: 'minimal',
    label: 'Línea Minimal',
    preview: <div className="w-full h-5 border-b-2 border-zinc-400" />,
  },
  {
    value: 'glass',
    label: 'Glass Cristal',
    preview: <div className="w-full h-5 rounded-xl bg-white/15 border border-white/25" />,
  },
  {
    value: 'hero_banner',
    label: 'Banner Hero',
    preview: (
      <div className="w-full h-6 rounded-lg bg-rose-500/20 border border-rose-500/40 p-1 flex items-center">
        <div className="w-full h-3 rounded bg-zinc-900" />
      </div>
    ),
  },
  {
    value: 'elevated_card',
    label: 'Elevada',
    preview: <div className="w-full h-5 rounded-xl bg-zinc-700 shadow-md" />,
  },
  {
    value: 'neon_outline',
    label: 'Borde Neón',
    preview: <div className="w-full h-5 rounded-xl bg-zinc-950 border-2 border-rose-500" />,
  },
];

const PROMO_STYLE_OPTIONS: VisualStyleOption<NonNullable<PromoStripBlockConfig['visualStyle']>>[] = [
  {
    value: 'banner',
    label: 'Banner Clásico',
    preview: <div className="w-full h-5 rounded-lg bg-amber-500/30 border border-amber-500/60" />,
  },
  {
    value: 'ticket_coupon',
    label: 'Cupón Ticket',
    tag: 'Promo',
    preview: <div className="w-full h-5 rounded-lg bg-zinc-800 border-2 border-dashed border-amber-400" />,
  },
  {
    value: 'glass_glow',
    label: 'Glass Glow',
    preview: <div className="w-full h-5 rounded-lg bg-white/10 border border-white/25 shadow-[0_0_8px_rgba(244,63,94,0.4)]" />,
  },
  {
    value: 'split_hero',
    label: 'Franja Amplia',
    preview: <div className="w-full h-6 rounded-lg bg-gradient-to-r from-rose-500/40 to-amber-500/40" />,
  },
  {
    value: 'compact_bar',
    label: 'Barra Compacta',
    preview: <div className="w-full h-3.5 rounded-full bg-zinc-800 border border-zinc-600" />,
  },
];

const ModernSwitchRow: React.FC<{
  label: string;
  checked: boolean;
  onChange: (next: boolean) => void;
}> = ({ label, checked, onChange }) => (
  <button
    type="button"
    role="switch"
    aria-checked={checked}
    onClick={() => onChange(!checked)}
    className="w-full flex items-center justify-between gap-3 px-3.5 py-2.5 rounded-xl border border-[#232736] bg-[#151822] hover:border-[#343a4f] transition-colors text-left"
  >
    <span className="text-xs font-semibold text-zinc-100">{label}</span>
    <span
      className={`w-9 h-5 rounded-full p-0.5 transition-colors flex items-center shrink-0 ${
        checked ? 'bg-rose-500 justify-end' : 'bg-zinc-700 justify-start'
      }`}
    >
      <span className="w-4 h-4 rounded-full bg-white shadow-sm" />
    </span>
  </button>
);

const DeviceVisibilityChecks: React.FC<{
  onlyMobile: boolean;
  onlyTablet: boolean;
  onlyDesktop: boolean;
  isHidden?: boolean;
  onChangeHidden?: (hidden: boolean) => void;
  onChange: (partial: {
    onlyMobile?: boolean;
    onlyTablet?: boolean;
    onlyDesktop?: boolean;
  }) => void;
}> = ({ onlyMobile, onlyTablet, onlyDesktop, isHidden = false, onChangeHidden, onChange }) => {
  const visState = { onlyMobile, onlyTablet, onlyDesktop };
  const showMobile = !isHidden && isBlockVisibleOnViewport(visState, 'mobile');
  const showTablet = !isHidden && isBlockVisibleOnViewport(visState, 'tablet');
  const showDesktop = !isHidden && isBlockVisibleOnViewport(visState, 'desktop');
  const allVisible = showMobile && showTablet && showDesktop;

  const items = [
    { vp: 'mobile' as const, label: 'Móvil', visible: showMobile, Icon: Smartphone },
    { vp: 'tablet' as const, label: 'Tablet', visible: showTablet, Icon: Tablet },
    { vp: 'desktop' as const, label: 'PC', visible: showDesktop, Icon: Monitor },
  ];

  const handleToggle = (vp: 'mobile' | 'tablet' | 'desktop') => {
    if (isHidden) {
      onChangeHidden?.(false);
      onChange({
        onlyMobile: vp === 'mobile',
        onlyTablet: vp === 'tablet',
        onlyDesktop: vp === 'desktop',
      });
      return;
    }
    const { next, allHidden } = toggleViewportVisibility(visState, vp);
    if (allHidden) {
      if (onChangeHidden) {
        onChangeHidden(true);
        onChange(next);
      }
      return;
    }
    onChange(next);
  };

  return (
    <div className="space-y-1.5">
      <div className="flex items-center justify-between gap-2">
        <span className="text-[11px] font-bold uppercase tracking-wider text-zinc-300">
          Mostrar / Ocultar en Dispositivos
        </span>
        {!allVisible ? (
          <button
            type="button"
            onClick={() => {
              onChangeHidden?.(false);
              onChange({ onlyMobile: false, onlyTablet: false, onlyDesktop: false });
            }}
            className="text-[10px] font-bold text-rose-400 hover:text-rose-300 transition-colors"
          >
            Mostrar en todos
          </button>
        ) : (
          <span className="text-[10px] text-emerald-400 font-semibold">Visible en todos</span>
        )}
      </div>
      <div className="grid grid-cols-3 gap-1.5 p-1 rounded-xl bg-[#0d0f16] border border-[#232736]">
        {items.map(({ vp, label, visible, Icon }) => (
          <button
            key={vp}
            type="button"
            onClick={() => handleToggle(vp)}
            title={visible ? `Ocultar en ${label}` : `Mostrar en ${label}`}
            className={`py-1.5 px-2 rounded-lg text-[11px] font-bold flex flex-col items-center justify-center gap-0.5 transition-all border ${
              visible
                ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-300 shadow-xs'
                : 'bg-[#151824] border-transparent text-zinc-500 hover:text-zinc-300 hover:bg-white/5 line-through decoration-rose-400/70'
            }`}
          >
            <span className="flex items-center gap-1">
              <Icon className="w-3.5 h-3.5 shrink-0" />
              <span>{label}</span>
            </span>
            <span className="text-[9px] font-semibold flex items-center gap-0.5 no-underline">
              {visible ? (
                <>
                  <Eye className="w-2.5 h-2.5" /> Visible
                </>
              ) : (
                <>
                  <EyeOff className="w-2.5 h-2.5 text-rose-400" /> Oculto
                </>
              )}
            </span>
          </button>
        ))}
      </div>
    </div>
  );
};

export const ElementorBuilderSidebar: React.FC = () => {
  const {
    templates,
    activeTemplate,
    activeEditingPageId,
    selectTemplate,
    updateActiveTemplateMeta,
    resetActiveTemplateToFactory,
    previewViewport,
    setPreviewViewport,
    selectedBlockId,
    setSelectedBlockId,
    setIsBuilderOpen,
    addBlock,
    updateBlock,
    moveBlock,
    reorderBlock,
    duplicateBlock,
    removeBlock,
    toggleBlockVisibility,
    canUndo,
    canRedo,
    undo,
    redo,
    copiedStyleType,
    copyBlockStyles,
    pasteBlockStyles,
    activeEditingHeaderId,
    setActiveEditingHeaderId,
    openActiveThemeHeaderEditor,
    activeEditingFooterId,
    setActiveEditingFooterId,
    openActiveThemeFooterEditor,
  } = useStoreBuilder();

  const { products } = useOrderCatalog();
  const dynamicCategories = getStoreCategories().filter((c) => c.id !== 'todos');
  const { openNoticeModal, dispatchToast, customization, updateCustomization } = useSettings();

  const [rootTab, setRootTab] = useState<'widgets' | 'templates'>('widgets');
  const [inspectorTab, setInspectorTab] = useState<InspectorTab>('main');
  const [inspectorMode, setInspectorMode] = useState<InspectorMode>(() => {
    try {
      const saved = localStorage.getItem('kh_builder_inspector_mode_v1');
      if (saved === 'docked' || saved === 'floating') return saved;
    } catch {
      // ignore storage errors
    }
    return 'floating';
  });
  const [expandedSlideId, setExpandedSlideId] = useState<string | null>(null);
  const [showProductIdsHelper, setShowProductIdsHelper] = useState(false);
  const [dragLayerIdx, setDragLayerIdx] = useState<number | null>(null);
  const [sliderMediaTarget, setSliderMediaTarget] = useState<{
    blockId: string;
    slideId: string;
    field: 'imageDesktop' | 'imageTablet' | 'imageMobile';
  } | null>(null);

  const selectedBlock = activeTemplate.blocks.find(b => b.id === selectedBlockId) || null;

  useEffect(() => {
    setInspectorTab('main');
  }, [selectedBlockId]);

  const toggleInspectorMode = () => {
    setInspectorMode(prev => {
      const next: InspectorMode = prev === 'floating' ? 'docked' : 'floating';
      try {
        localStorage.setItem('kh_builder_inspector_mode_v1', next);
      } catch {
        // ignore storage errors
      }
      return next;
    });
  };

  const handleImageFileUpload = (
    e: React.ChangeEvent<HTMLInputElement>,
    onLoaded: (dataUrl: string) => void
  ) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 2.5 * 1024 * 1024) {
      dispatchToast(
        'Imagen muy pesada',
        'Elige una imagen menor a 2.5 MB o pega una URL optimizada.',
        'warning'
      );
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        onLoaded(reader.result);
        dispatchToast('Imagen Cargada', 'La imagen se actualizó en la vista seleccionada.', 'success');
      }
    };
    reader.readAsDataURL(file);
    e.target.value = '';
  };

  const confirmDeleteBlock = (block: StoreBlock) => {
    openNoticeModal({
      title: '¿Eliminar este bloque de la plantilla?',
      message:
        'Esta sección desaparecerá de la tienda virtual actual. Puedes volver a agregar widgets cuando quieras.',
      tone: 'danger',
      confirmLabel: 'Sí, Eliminar Bloque',
      cancelLabel: 'Cancelar',
      onConfirm: () => {
        removeBlock(block.id);
        dispatchToast('Bloque Eliminado', 'El widget fue retirado del lienzo.', 'info');
      },
    });
  };

  const confirmResetTemplate = () => {
    openNoticeModal({
      title: '¿Restaurar plantilla de fábrica?',
      message: `Todos los bloques y estilos de "${activeTemplate.name}" volverán a su configuración predeterminada.`,
      tone: 'warning',
      confirmLabel: 'Restaurar Diseño',
      cancelLabel: 'Cancelar',
      onConfirm: () => resetActiveTemplateToFactory(),
    });
  };

  const getBlockMeta = (type: StoreBlockType) => {
    switch (type) {
      case 'slider':
        return {
          label: 'Slider Principal',
          icon: <Images className="w-4 h-4 text-amber-400" />,
        };
      case 'categories':
        return {
          label: 'Categorías',
          icon: <LayoutGrid className="w-4 h-4 text-emerald-400" />,
        };
      case 'product_grid':
        return {
          label: 'Parrilla de Productos',
          icon: <Package className="w-4 h-4 text-blue-400" />,
        };
      case 'search_bar':
        return {
          label: 'Barra de Búsqueda',
          icon: <Search className="w-4 h-4 text-purple-400" />,
        };
      case 'promo_strip':
        return {
          label: 'Cinta Promocional',
          icon: <Megaphone className="w-4 h-4 text-rose-400" />,
        };
      case 'text':
        return {
          label: 'Texto / Título',
          icon: <Type className="w-4 h-4 text-cyan-400" />,
        };
      case 'paragraph':
        return {
          label: 'Párrafo',
          icon: <AlignLeft className="w-4 h-4 text-indigo-400" />,
        };
      case 'video':
        return {
          label: 'Video',
          icon: <PlaySquare className="w-4 h-4 text-red-400" />,
        };
      case 'image':
        return {
          label: 'Imagen',
          icon: <ImageIcon className="w-4 h-4 text-teal-400" />,
        };
      case 'button':
        return {
          label: 'Botón',
          icon: <MousePointerClick className="w-4 h-4 text-orange-400" />,
        };
      case 'columns':
        return {
          label: 'Columnas',
          icon: <Columns className="w-4 h-4 text-sky-400" />,
        };
      case 'spacer':
        return {
          label: 'Espaciador / Divisor',
          icon: <Minus className="w-4 h-4 text-zinc-400" />,
        };
      case 'faq':
        return {
          label: 'Preguntas Frecuentes',
          icon: <HelpCircle className="w-4 h-4 text-violet-400" />,
        };
      case 'countdown':
        return {
          label: 'Contador Regresivo',
          icon: <Clock className="w-4 h-4 text-amber-400" />,
        };
      case 'lead_form':
        return {
          label: 'Formulario / Leads',
          icon: <Mail className="w-4 h-4 text-emerald-400" />,
        };
      case 'stories':
        return {
          label: 'Historias / Estados',
          icon: <Sparkles className="w-4 h-4 text-pink-400" />,
        };
    }
  };

  /* ==========================================================================
     MODO CONSTRUCTOR DE CABECERAS (HEADER BUILDER)
     ========================================================================== */
  if (activeEditingHeaderId) {
    return (
      <aside className="builder-m3-scope bm3-sidebar w-full lg:w-[368px] xl:w-[388px] shrink-0 flex flex-col h-full select-none">
        <div className="px-4 py-3 border-b border-[#49454F]/70 flex items-center justify-between gap-2 bg-[#211F26]">
          <div className="flex items-center gap-2.5 min-w-0">
            <button
              type="button"
              onClick={() => setActiveEditingHeaderId(null)}
              title="Volver al cuerpo de la página"
              className="bm3-icon-btn bg-[#2B2930] border border-[#49454F] shrink-0"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <div className="min-w-0">
              <span className="block text-[10px] font-semibold uppercase tracking-[0.08em] text-[#FFB2BE] leading-none mb-0.5">
                Header Builder
              </span>
              <h3 className="text-xs font-bold text-[#E6E0E9] truncate">Constructor de Cabeceras</h3>
            </div>
          </div>

          <div className="flex items-center gap-0.5 shrink-0">
            <button
              type="button"
              disabled={!canUndo}
              onClick={undo}
              title="Deshacer (Ctrl+Z)"
              className="bm3-icon-btn"
            >
              <Undo2 className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              disabled={!canRedo}
              onClick={redo}
              title="Rehacer (Ctrl+Y)"
              className="bm3-icon-btn"
            >
              <Redo2 className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => {
                setActiveEditingHeaderId(null);
                setIsBuilderOpen(false);
              }}
              title="Salir del Constructor"
              className="bm3-icon-btn"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto bg-[#141218] custom-scrollbar">
          <ElementorHeaderBuilderPanel />
        </div>
      </aside>
    );
  }

  /* ==========================================================================
     MODO CONSTRUCTOR DE FOOTERS (FOOTER BUILDER)
     ========================================================================== */
  if (activeEditingFooterId) {
    return (
      <aside className="builder-m3-scope bm3-sidebar w-full lg:w-[368px] xl:w-[388px] shrink-0 flex flex-col h-full select-none">
        <div className="px-4 py-3 border-b border-[#49454F]/70 flex items-center justify-between gap-2 bg-[#211F26]">
          <div className="flex items-center gap-2.5 min-w-0">
            <button
              type="button"
              onClick={() => setActiveEditingFooterId(null)}
              title="Volver al cuerpo de la página"
              className="bm3-icon-btn bg-[#2B2930] border border-[#49454F] shrink-0"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <div className="min-w-0">
              <span className="block text-[10px] font-semibold uppercase tracking-[0.08em] text-[#FFB2BE] leading-none mb-0.5">
                Footer Builder
              </span>
              <h3 className="text-xs font-bold text-[#E6E0E9] truncate">Constructor de Footers</h3>
            </div>
          </div>

          <div className="flex items-center gap-0.5 shrink-0">
            <button
              type="button"
              disabled={!canUndo}
              onClick={undo}
              title="Deshacer (Ctrl+Z)"
              className="bm3-icon-btn"
            >
              <Undo2 className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              disabled={!canRedo}
              onClick={redo}
              title="Rehacer (Ctrl+Y)"
              className="bm3-icon-btn"
            >
              <Redo2 className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => {
                setActiveEditingFooterId(null);
                setIsBuilderOpen(false);
              }}
              title="Salir del Constructor"
              className="bm3-icon-btn"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto bg-[#141218] custom-scrollbar">
          <ElementorFooterBuilderPanel />
        </div>
      </aside>
    );
  }

  /* ==========================================================================
     INSPECTOR DE BLOQUE SELECCIONADO (Flotante movible o Acoplado con 3 pestañas)
     ========================================================================== */
  const selectedBlockInspectorNode = selectedBlock
    ? (() => {
        const meta = getBlockMeta(selectedBlock.type);
        const isHidden = Boolean(selectedBlock.advanced.isHidden);

        return (
          <WidgetInspectorShell
            mode={inspectorMode}
            onToggleMode={toggleInspectorMode}
            title={meta.label}
            icon={meta.icon}
            activeTab={inspectorTab}
            onChangeTab={setInspectorTab}
            onClose={() => setSelectedBlockId(null)}
            canUndo={canUndo}
            canRedo={canRedo}
            onUndo={undo}
            onRedo={redo}
            isHidden={isHidden}
            onToggleVisibility={() => toggleBlockVisibility(selectedBlock.id)}
            onCopyStyles={() => copyBlockStyles(selectedBlock)}
            hasCopiedStyle={Boolean(copiedStyleType)}
            onPasteStyles={() => pasteBlockStyles(selectedBlock.id)}
          >
          {/* ==================== 1. INSPECTOR: CATEGORÍAS (Imagen 2) ==================== */}
          {selectedBlock.type === 'categories' && (() => {
            const blk = selectedBlock as CategoriesBlockConfig;
            const patch = (partial: Partial<CategoriesBlockConfig>) =>
              updateBlock(blk.id, prev => ({ ...(prev as CategoriesBlockConfig), ...partial }));

            const toggleHiddenCategory = (catId: string, multiKey: boolean) => {
              const current = blk.hiddenCategories || [];
              if (multiKey) {
                const exists = current.includes(catId);
                patch({
                  hiddenCategories: exists
                    ? current.filter(id => id !== catId)
                    : [...current, catId],
                });
              } else {
                const exists = current.includes(catId);
                patch({
                  hiddenCategories: exists
                    ? current.filter(id => id !== catId)
                    : [...current, catId],
                });
              }
            };

            return (
              <>
                {inspectorTab === 'main' && (
                  <>
                    {/* TÍTULO DEL BLOQUE */}
                    <div className="space-y-1.5">
                      <label className="block text-[11px] font-bold uppercase tracking-wider text-zinc-400">
                        TÍTULO DEL BLOQUE (OPCIONAL)
                      </label>
                      <input
                        type="text"
                        value={blk.title || ''}
                        onChange={e => patch({ title: e.target.value })}
                        placeholder="Ej: Especiales de la Semana"
                        className="w-full px-3.5 py-2.5 rounded-xl bg-[#161821] border border-[#262938] text-xs sm:text-sm text-white placeholder-zinc-500 focus:outline-none focus:border-emerald-500"
                      />
                    </div>

                    <hr className="border-[#232634]" />

                    {/* OCULTAR CATEGORÍAS */}
                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between">
                        <label className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-zinc-400">
                          <EyeOff className="w-3.5 h-3.5 text-zinc-400" />
                          <span>OCULTAR CATEGORÍAS</span>
                        </label>
                        {blk.hiddenCategories.length > 0 && (
                          <button
                            type="button"
                            onClick={() => patch({ hiddenCategories: [] })}
                            className="text-[10px] font-bold text-emerald-400 hover:underline"
                          >
                            Mostrar todas ({blk.hiddenCategories.length} ocultas)
                          </button>
                        )}
                      </div>

                      <div
                        role="listbox"
                        aria-label="Ocultar categorías"
                        aria-multiselectable="true"
                        className="rounded-xl bg-[#161821] border border-[#2c3144] max-h-36 overflow-y-auto divide-y divide-[#202330]"
                      >
                        {getStoreCategories().map(cat => {
                          const isHidden = blk.hiddenCategories.includes(cat.id);
                          return (
                            <button
                              key={cat.id}
                              type="button"
                              role="option"
                              aria-selected={isHidden}
                              onClick={e => toggleHiddenCategory(cat.id, e.ctrlKey || e.metaKey)}
                              className={`w-full px-3 py-2 text-left text-xs font-medium flex items-center justify-between transition-colors ${
                                isHidden
                                  ? 'bg-rose-500/20 text-rose-200 font-bold'
                                  : 'text-zinc-200 hover:bg-[#1e2230]'
                              }`}
                            >
                              <span>{cat.label}</span>
                              {isHidden && (
                                <span className="text-[10px] px-1.5 py-0.5 rounded bg-rose-500/30 text-rose-200">
                                  Oculta
                                </span>
                              )}
                            </button>
                          );
                        })}
                      </div>
                      <p className="text-[11px] text-zinc-500">
                        Ctrl+Click o clic directo para seleccionar varias
                      </p>
                    </div>

                    <hr className="border-[#232634]" />

                    {/* MOSTRAR CONTADOR */}
                    <div className="flex items-center justify-between px-3 py-2.5 rounded-xl bg-[#151822] border border-[#232736]">
                      <span className="flex items-center gap-2 text-[11px] font-bold uppercase tracking-wider text-zinc-300">
                        <Hash className="w-3.5 h-3.5 text-emerald-400" />
                        <span>Mostrar contador</span>
                      </span>
                      <button
                        type="button"
                        role="switch"
                        aria-checked={blk.showCount}
                        onClick={() => patch({ showCount: !blk.showCount })}
                        className={`w-10 h-5.5 rounded-full p-0.5 transition-colors flex items-center ${
                          blk.showCount ? 'bg-emerald-500 justify-end' : 'bg-zinc-700 justify-start'
                        }`}
                      >
                        <span className="w-4.5 h-4.5 rounded-full bg-white shadow-sm" />
                      </button>
                    </div>
                  </>
                )}

                {inspectorTab === 'style' && (
                  <>
                    {/* ESTILO VISUAL (SIN DESPLEGABLE) — Incluye 3 estilos exclusivos del tema activo */}
                    <VisualStyleGrid
                      label="ESTILO DE CATEGORÍAS"
                      value={blk.style}
                      options={[
                        ...(THEME_EXCLUSIVE_CATEGORY_STYLES[activeTemplate.id] || []),
                        ...CATEGORY_STYLE_OPTIONS,
                      ]}
                      accent="emerald"
                      onChange={next => patch({ style: next })}
                    />

                    <hr className="border-[#232634]" />

                    {/* ESPACIADO */}
                    <div className="space-y-2">
                      <label className="flex items-center gap-2 text-[11px] font-bold uppercase tracking-wider text-zinc-300">
                        <MoveHorizontal className="w-3.5 h-3.5 text-zinc-400" />
                        <span>ESPACIADO ({blk.gapPx}PX)</span>
                      </label>
                      <input
                        type="range"
                        min={4}
                        max={36}
                        step={2}
                        value={blk.gapPx}
                        onChange={e => patch({ gapPx: Number(e.target.value) })}
                        className="w-full accent-blue-500 cursor-pointer"
                      />
                    </div>

                    <hr className="border-[#232634]" />

                    {/* COLUMNAS POR DISPOSITIVO */}
                    <div className="space-y-2.5">
                      <label className="flex items-center gap-2 text-[11px] font-bold uppercase tracking-wider text-zinc-400">
                        <Columns3 className="w-3.5 h-3.5 text-zinc-400" />
                        <span>COLUMNAS POR DISPOSITIVO</span>
                      </label>

                      <div className="grid grid-cols-3 gap-2">
                        <div>
                          <span className="flex items-center justify-center gap-1 text-[10px] font-bold uppercase text-zinc-400 mb-1">
                            <Smartphone className="w-3 h-3" /> MÓVIL
                          </span>
                          <select
                            value={String(blk.columnsMobile)}
                            onChange={e =>
                              patch({
                                columnsMobile:
                                  e.target.value === 'auto'
                                    ? 'auto'
                                    : (Number(e.target.value) as 1 | 2 | 3 | 4),
                              })
                            }
                            className="w-full px-2.5 py-2 rounded-xl bg-[#161821] border border-[#262938] text-xs font-semibold text-white focus:outline-none focus:border-emerald-500"
                          >
                            <option value="auto">Auto</option>
                            <option value="1">1</option>
                            <option value="2">2</option>
                            <option value="3">3</option>
                            <option value="4">4</option>
                          </select>
                        </div>

                        <div>
                          <span className="flex items-center justify-center gap-1 text-[10px] font-bold uppercase text-zinc-400 mb-1">
                            <Tablet className="w-3 h-3" /> TABLET
                          </span>
                          <select
                            value={String(blk.columnsTablet)}
                            onChange={e =>
                              patch({
                                columnsTablet:
                                  e.target.value === 'auto'
                                    ? 'auto'
                                    : (Number(e.target.value) as 1 | 2 | 3 | 4 | 5 | 6),
                              })
                            }
                            className="w-full px-2.5 py-2 rounded-xl bg-[#161821] border border-[#262938] text-xs font-semibold text-white focus:outline-none focus:border-emerald-500"
                          >
                            <option value="auto">Auto</option>
                            <option value="1">1</option>
                            <option value="2">2</option>
                            <option value="3">3</option>
                            <option value="4">4</option>
                            <option value="5">5</option>
                            <option value="6">6</option>
                          </select>
                        </div>

                        <div>
                          <span className="flex items-center justify-center gap-1 text-[10px] font-bold uppercase text-zinc-400 mb-1">
                            <Monitor className="w-3 h-3" /> PC
                          </span>
                          <select
                            value={String(blk.columnsDesktop)}
                            onChange={e =>
                              patch({
                                columnsDesktop:
                                  e.target.value === 'auto'
                                    ? 'auto'
                                    : (Number(e.target.value) as 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8),
                              })
                            }
                            className="w-full px-2.5 py-2 rounded-xl bg-[#161821] border border-[#262938] text-xs font-semibold text-white focus:outline-none focus:border-emerald-500"
                          >
                            <option value="auto">Auto</option>
                            <option value="1">1</option>
                            <option value="2">2</option>
                            <option value="3">3</option>
                            <option value="4">4</option>
                            <option value="5">5</option>
                            <option value="6">6</option>
                            <option value="7">7</option>
                            <option value="8">8</option>
                          </select>
                        </div>
                      </div>
                    </div>
                  </>
                )}

                {inspectorTab === 'advanced' && (
                  <>
                    {/* VISIBILIDAD POR DISPOSITIVO */}
                    <DeviceVisibilityChecks
                      onlyMobile={blk.onlyMobile}
                      onlyTablet={blk.onlyTablet}
                      onlyDesktop={blk.onlyDesktop}
                      onChange={patch}
                    />

                    {/* OPCIONES AVANZADAS */}
                    <AdvancedOptionsAccordion
                      value={blk.advanced}
                      onChange={advanced => patch({ advanced })}
                    />
                  </>
                )}
              </>
            );
          })()}

          {/* ==================== 2. INSPECTOR: PARRILLA DE PRODUCTOS (Imagen 3) ==================== */}
          {selectedBlock.type === 'product_grid' && (() => {
            const blk = selectedBlock as ProductGridBlockConfig;
            const patch = (partial: Partial<ProductGridBlockConfig>) =>
              updateBlock(blk.id, prev => ({ ...(prev as ProductGridBlockConfig), ...partial }));

            const toggleManualNumber = (numBased1: number) => {
              const tokens = blk.manualIds
                .split(',')
                .map(s => s.trim())
                .filter(Boolean);
              const str = String(numBased1);
              const next = tokens.includes(str)
                ? tokens.filter(t => t !== str)
                : [...tokens, str];
              patch({ manualIds: next.join(', ') });
            };

            return (
              <>
                {inspectorTab === 'main' && (
                  <>
                    {/* TÍTULO DEL BLOQUE */}
                    <div className="space-y-1.5">
                      <label className="block text-[11px] font-bold uppercase tracking-wider text-zinc-400">
                        TÍTULO DEL BLOQUE (OPCIONAL)
                      </label>
                      <input
                        type="text"
                        value={blk.title || ''}
                        onChange={e => patch({ title: e.target.value })}
                        placeholder="Ej: Nuestras Promociones"
                        className="w-full px-3.5 py-2.5 rounded-xl bg-[#161821] border border-[#262938] text-xs sm:text-sm text-white placeholder-zinc-500 focus:outline-none focus:border-rose-500"
                      />
                    </div>

                    <hr className="border-[#232634]" />

                    {/* FILTROS Y PAGINACIÓN */}
                    <div className="space-y-3">
                      <div className="flex items-center gap-2 text-[11px] font-bold uppercase tracking-wider text-zinc-400">
                        <Filter className="w-3.5 h-3.5" />
                        <span>FILTROS Y PAGINACIÓN</span>
                      </div>

                      <div className="space-y-1.5">
                        <label className="block text-[10px] font-bold uppercase tracking-wider text-zinc-400">
                          CATEGORÍA ESPECÍFICA
                        </label>
                        <select
                          value={blk.categoryFilter}
                          onChange={e =>
                            patch({
                              categoryFilter: e.target.value as ProductGridBlockConfig['categoryFilter'],
                            })
                          }
                          className="w-full px-3.5 py-2.5 rounded-xl bg-[#161821] border border-[#262938] text-xs sm:text-sm font-semibold text-white focus:outline-none focus:border-rose-500"
                        >
                          <option value="active_sync">
                            Sincronizada con Categoría Elegida
                          </option>
                          <option value="all">Todas las Categorías</option>
                          {dynamicCategories.map((c) => (
                            <option key={c.id} value={c.id}>
                              {c.label}
                            </option>
                          ))}
                        </select>
                      </div>

                      <div className="space-y-1.5">
                        <div className="flex items-center justify-between">
                          <label className="block text-[10px] font-bold uppercase tracking-wider text-zinc-400">
                            IDS MANUALES (SEPARADOS POR COMA)
                          </label>
                          <button
                            type="button"
                            onClick={() => setShowProductIdsHelper(v => !v)}
                            className="text-[10px] font-bold text-amber-400 hover:underline"
                          >
                            {showProductIdsHelper ? 'Ocultar lista' : 'Elegir IDs'}
                          </button>
                        </div>
                        <input
                          type="text"
                          autoCorrect="off"
                          value={blk.manualIds}
                          onChange={e => patch({ manualIds: e.target.value })}
                          placeholder="Ej: 1, 4, 12"
                          className="w-full px-3.5 py-2.5 rounded-xl bg-[#161821] border border-[#262938] text-xs sm:text-sm text-white placeholder-zinc-500 focus:outline-none focus:border-rose-500"
                        />
                        {showProductIdsHelper && (
                          <div className="p-2.5 rounded-xl bg-[#141620] border border-[#282c3e] max-h-36 overflow-y-auto space-y-1">
                            {products.map((p, i) => {
                              const num = i + 1;
                              const selected = blk.manualIds
                                .split(',')
                                .map(s => s.trim())
                                .includes(String(num));
                              return (
                                <button
                                  key={p.id}
                                  type="button"
                                  onClick={() => toggleManualNumber(num)}
                                  className={`w-full px-2 py-1 rounded-lg text-left text-[11px] flex items-center justify-between ${
                                    selected
                                      ? 'bg-rose-500/20 text-rose-200 font-bold'
                                      : 'text-zinc-300 hover:bg-[#1e2230]'
                                  }`}
                                >
                                  <span className="truncate">
                                    #{num} — {p.name}
                                  </span>
                                  {selected && <Check className="w-3.5 h-3.5 text-rose-400 shrink-0" />}
                                </button>
                              );
                            })}
                          </div>
                        )}
                      </div>

                      <div className="space-y-1.5">
                        <label className="block text-[10px] font-bold uppercase tracking-wider text-zinc-400">
                          MÁXIMO DE PRODUCTOS INICIALES
                        </label>
                        <input
                          type="number"
                          min={1}
                          max={60}
                          value={blk.maxInitialProducts}
                          onChange={e =>
                            patch({ maxInitialProducts: Math.max(1, Number(e.target.value) || 1) })
                          }
                          className="w-full px-3.5 py-2.5 rounded-xl bg-[#161821] border border-[#262938] text-xs sm:text-sm font-semibold text-white focus:outline-none focus:border-rose-500"
                        />
                      </div>

                      <ModernSwitchRow
                        label='Habilitar botón "Cargar Más"'
                        checked={blk.enableLoadMore}
                        onChange={next => patch({ enableLoadMore: next })}
                      />
                    </div>
                  </>
                )}

                {inspectorTab === 'style' && (
                  <>
                    {/* ESTILO DE TARJETA (SIN DESPLEGABLE) — Incluye 3 estilos exclusivos del tema activo */}
                    <VisualStyleGrid
                      label="ESTILO DE TARJETA"
                      value={blk.cardStyle}
                      options={[
                        ...(THEME_EXCLUSIVE_CARD_STYLES[activeTemplate.id] || []),
                        ...PRODUCT_CARD_STYLE_OPTIONS,
                      ]}
                      accent="rose"
                      onChange={next => patch({ cardStyle: next })}
                    />

                    <hr className="border-[#232634]" />

                    {/* COLUMNAS POR DISPOSITIVO */}
                    <div className="space-y-2.5">
                      <label className="flex items-center gap-2 text-[11px] font-bold uppercase tracking-wider text-zinc-400">
                        <Columns3 className="w-3.5 h-3.5 text-zinc-400" />
                        <span>COLUMNAS POR DISPOSITIVO</span>
                      </label>

                      <div className="grid grid-cols-3 gap-2">
                        <div>
                          <span className="flex items-center justify-center gap-1 text-[10px] font-bold uppercase text-zinc-400 mb-1">
                            <Smartphone className="w-3 h-3" /> MÓVIL
                          </span>
                          <select
                            value={blk.columnsMobile}
                            onChange={e =>
                              patch({ columnsMobile: Number(e.target.value) as 1 | 2 | 3 | 4 })
                            }
                            className="w-full px-2.5 py-2 rounded-xl bg-[#161821] border border-[#262938] text-xs font-semibold text-white focus:outline-none focus:border-rose-500"
                          >
                            <option value={1}>1</option>
                            <option value={2}>2</option>
                            <option value={3}>3</option>
                            <option value={4}>4</option>
                          </select>
                        </div>

                        <div>
                          <span className="flex items-center justify-center gap-1 text-[10px] font-bold uppercase text-zinc-400 mb-1">
                            <Tablet className="w-3 h-3" /> TABLET
                          </span>
                          <select
                            value={blk.columnsTablet}
                            onChange={e =>
                              patch({
                                columnsTablet: Number(e.target.value) as 1 | 2 | 3 | 4 | 5 | 6,
                              })
                            }
                            className="w-full px-2.5 py-2 rounded-xl bg-[#161821] border border-[#262938] text-xs font-semibold text-white focus:outline-none focus:border-rose-500"
                          >
                            <option value={1}>1</option>
                            <option value={2}>2</option>
                            <option value={3}>3</option>
                            <option value={4}>4</option>
                            <option value={5}>5</option>
                            <option value={6}>6</option>
                          </select>
                        </div>

                        <div>
                          <span className="flex items-center justify-center gap-1 text-[10px] font-bold uppercase text-zinc-400 mb-1">
                            <Monitor className="w-3 h-3" /> PC
                          </span>
                          <select
                            value={blk.columnsDesktop}
                            onChange={e =>
                              patch({
                                columnsDesktop: Number(e.target.value) as
                                  | 1
                                  | 2
                                  | 3
                                  | 4
                                  | 5
                                  | 6
                                  | 7
                                  | 8,
                              })
                            }
                            className="w-full px-2.5 py-2 rounded-xl bg-[#161821] border border-[#262938] text-xs font-semibold text-white focus:outline-none focus:border-rose-500"
                          >
                            <option value={1}>1</option>
                            <option value={2}>2</option>
                            <option value={3}>3</option>
                            <option value={4}>4</option>
                            <option value={5}>5</option>
                            <option value={6}>6</option>
                            <option value={7}>7</option>
                            <option value={8}>8</option>
                          </select>
                        </div>
                      </div>
                    </div>

                    <hr className="border-[#232634]" />

                    {/* OPCIONES DE DISEÑO */}
                    <div className="space-y-2">
                      <div className="flex items-center gap-2 text-[11px] font-bold uppercase tracking-wider text-zinc-400 mb-2">
                        <Paintbrush className="w-3.5 h-3.5" />
                        <span>OPCIONES DE DISEÑO</span>
                      </div>

                      {(
                        [
                          ['horizontalCarousel', 'Modo Carrusel Horizontal'],
                          ['squareImage', 'Imagen cuadrado completo (1:1)'],
                          ['bleedImages', 'Imágenes "Bleed" (Sin bordes internos)'],
                          ['quickViewButton', 'Botón "Vista Rápida" (Ojo)'],
                          ['showPrice', 'Mostrar precio'],
                          ['showStock', 'Mostrar stock'],
                          ['showDescription', 'Mostrar descripción'],
                          ['showVariants', 'Mostrar características (Variantes)'],
                        ] as const
                      ).map(([key, label]) => (
                        <ModernSwitchRow
                          key={key}
                          label={label}
                          checked={Boolean(blk[key])}
                          onChange={next => patch({ [key]: next })}
                        />
                      ))}

                      {blk.squareImage && (
                        <div className="p-3 rounded-xl border border-[#252836] bg-[#14161f] space-y-2 mt-1">
                          <label className="block text-[10px] font-bold uppercase tracking-wider text-zinc-400">
                            Ajuste de Imagen Cuadrada
                          </label>
                          <div className="grid grid-cols-2 gap-1.5">
                            <button
                              type="button"
                              onClick={() => patch({ imageFit: 'cover' })}
                              className={`px-2.5 py-1.5 rounded-lg text-xs font-semibold border transition-all whitespace-nowrap shrink-0 ${
                                (blk.imageFit || 'cover') === 'cover'
                                  ? 'bg-rose-500/20 border-rose-500 text-white font-bold shadow-xs'
                                  : 'bg-[#0e1017] border-[#252836] text-zinc-400 hover:text-zinc-200'
                              }`}
                            >
                              Cubrir (Cover)
                            </button>
                            <button
                              type="button"
                              onClick={() => patch({ imageFit: 'contain' })}
                              className={`px-2.5 py-1.5 rounded-lg text-xs font-semibold border transition-all whitespace-nowrap shrink-0 ${
                                blk.imageFit === 'contain'
                                  ? 'bg-rose-500/20 border-rose-500 text-white font-bold shadow-xs'
                                  : 'bg-[#0e1017] border-[#252836] text-zinc-400 hover:text-zinc-200'
                              }`}
                            >
                              Contener (Contain)
                            </button>
                          </div>
                          <p className="text-[11px] text-zinc-400 leading-tight">
                            {blk.imageFit === 'contain'
                              ? 'Muestra la imagen 100% entera sin ningún recorte.'
                              : 'Llena uniformemente todo el marco cuadrado 1:1.'}
                          </p>
                        </div>
                      )}
                    </div>

                    <hr className="border-[#232634]" />

                    <div>
                      <label className="block text-[10px] font-bold uppercase text-zinc-400 mb-1">
                        Espaciado entre Tarjetas ({blk.gapPx}px)
                      </label>
                      <input
                        type="range"
                        min={8}
                        max={36}
                        step={2}
                        value={blk.gapPx}
                        onChange={e => patch({ gapPx: Number(e.target.value) })}
                        className="w-full accent-rose-500 cursor-pointer"
                      />
                    </div>
                  </>
                )}

                {inspectorTab === 'advanced' && (
                  <>
                    {/* VISIBILIDAD POR DISPOSITIVO */}
                    <DeviceVisibilityChecks
                      onlyMobile={blk.onlyMobile}
                      onlyTablet={blk.onlyTablet}
                      onlyDesktop={blk.onlyDesktop}
                      onChange={patch}
                    />

                    {/* OPCIONES AVANZADAS */}
                    <AdvancedOptionsAccordion
                      value={blk.advanced}
                      onChange={advanced => patch({ advanced })}
                    />
                  </>
                )}
              </>
            );
          })()}

          {/* ==================== 3. INSPECTOR: SLIDER PRINCIPAL ==================== */}
          {selectedBlock.type === 'slider' && (() => {
            const blk = selectedBlock as SliderBlockConfig;
            const patch = (partial: Partial<SliderBlockConfig>) =>
              updateBlock(blk.id, prev => ({ ...(prev as SliderBlockConfig), ...partial }));

            const updateSlide = (slideId: string, partial: Partial<SliderSlideItem>) => {
              patch({
                slides: blk.slides.map(s => (s.id === slideId ? { ...s, ...partial } : s)),
              });
            };

            const addNewSlide = () => {
              const newSlide: SliderSlideItem = {
                id: `sld-${Date.now()}`,
                badge: '🍕 Nueva Promoción',
                headline: 'Título de la Diapositiva',
                subheadline: 'Describe tu promoción o especialidad al horno de leña.',
                ctaLabel: 'Pedir Ahora',
                overlayOpacity: 58,
                imageDesktop:
                  'https://images.unsplash.com/photo-1513104890138-7c749659a591?auto=format&fit=crop&w=1400&q=80',
                imageTablet:
                  'https://images.unsplash.com/photo-1513104890138-7c749659a591?auto=format&fit=crop&w=1000&q=80',
                imageMobile:
                  'https://images.unsplash.com/photo-1513104890138-7c749659a591?auto=format&fit=crop&w=700&q=80',
                actionType: 'product',
                productId: products[0]?.id || '',
              };
              patch({ slides: [...blk.slides, newSlide] });
              setExpandedSlideId(newSlide.id);
            };

            const removeSlide = (slideId: string) => {
              if (blk.slides.length <= 1) {
                dispatchToast(
                  'Mínimo 1 Slide',
                  'El slider requiere al menos una diapositiva activa.',
                  'warning'
                );
                return;
              }
              patch({ slides: blk.slides.filter(s => s.id !== slideId) });
            };

            const moveSlide = (idx: number, dir: -1 | 1) => {
              const target = idx + dir;
              if (target < 0 || target >= blk.slides.length) return;
              const copy = [...blk.slides];
              const [moved] = copy.splice(idx, 1);
              copy.splice(target, 0, moved);
              patch({ slides: copy });
            };

            return (
              <>
                {inspectorTab === 'main' && (
                  <>
                    {/* TÍTULO DEL BLOQUE */}
                    <div className="space-y-1.5">
                      <label className="block text-[11px] font-bold uppercase tracking-wider text-zinc-400">
                        TÍTULO DEL BLOQUE (OPCIONAL)
                      </label>
                      <input
                        type="text"
                        value={blk.title || ''}
                        onChange={e => patch({ title: e.target.value })}
                        placeholder="Ej: Destacados del Horno"
                        className="w-full px-3.5 py-2.5 rounded-xl bg-[#161821] border border-[#262938] text-xs sm:text-sm text-white placeholder-zinc-500 focus:outline-none focus:border-amber-500"
                      />
                    </div>

                    <hr className="border-[#232634]" />

                    {/* CONTROLES DE NAVEGACIÓN Y AUTOPLAY */}
                    <div className="space-y-2">
                      <span className="block text-[11px] font-bold uppercase tracking-wider text-zinc-400">
                        REPRODUCCIÓN Y NAVEGACIÓN
                      </span>

                      <label className="flex items-center justify-between gap-3 px-3.5 py-2.5 rounded-xl border border-[#252836] bg-[#161821] hover:border-[#34384b] cursor-pointer">
                        <span className="text-xs font-semibold text-zinc-100">Activar Autoplay</span>
                        <input
                          type="checkbox"
                          checked={blk.autoplay}
                          onChange={e => patch({ autoplay: e.target.checked })}
                          className="w-4 h-4 rounded accent-amber-500 cursor-pointer"
                        />
                      </label>

                      {blk.autoplay && (
                        <div className="flex items-center justify-between px-3.5 py-2 rounded-xl bg-[#141620] border border-[#242838]">
                          <span className="text-[11px] text-zinc-400 font-semibold">
                            Intervalo Autoplay (segundos)
                          </span>
                          <input
                            type="number"
                            min={2}
                            max={20}
                            value={blk.autoplaySpeedSec}
                            onChange={e =>
                              patch({ autoplaySpeedSec: Math.max(2, Number(e.target.value) || 5) })
                            }
                            className="w-16 px-2 py-1 rounded-lg bg-[#0d0f15] border border-[#2c3144] text-xs font-bold text-center text-white"
                          />
                        </div>
                      )}

                      <label className="flex items-center justify-between gap-3 px-3.5 py-2.5 rounded-xl border border-[#252836] bg-[#161821] hover:border-[#34384b] cursor-pointer">
                        <span className="text-xs font-semibold text-zinc-100">
                          Mostrar flechas laterales
                        </span>
                        <input
                          type="checkbox"
                          checked={blk.showArrows}
                          onChange={e => patch({ showArrows: e.target.checked })}
                          className="w-4 h-4 rounded accent-amber-500 cursor-pointer"
                        />
                      </label>

                      <label className="flex items-center justify-between gap-3 px-3.5 py-2.5 rounded-xl border border-[#252836] bg-[#161821] hover:border-[#34384b] cursor-pointer">
                        <span className="text-xs font-semibold text-zinc-100">
                          Mostrar puntos (paginación)
                        </span>
                        <input
                          type="checkbox"
                          checked={blk.showDots}
                          onChange={e => patch({ showDots: e.target.checked })}
                          className="w-4 h-4 rounded accent-amber-500 cursor-pointer"
                        />
                      </label>
                    </div>

                    <hr className="border-[#232634]" />

                    {/* GESTOR DE SLIDES */}
                    <div className="space-y-2.5">
                      <div className="flex items-center justify-between">
                        <span className="text-[11px] font-bold uppercase tracking-wider text-zinc-400">
                          DIAPOSITIVAS ({blk.slides.length})
                        </span>
                        <button
                          type="button"
                          onClick={addNewSlide}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-amber-500 hover:bg-amber-400 text-neutral-950 font-black text-[11px] transition-colors whitespace-nowrap shrink-0"
                    >
                      <Plus className="w-3.5 h-3.5" /> Agregar Slide
                    </button>
                  </div>

                  <div className="space-y-2">
                    {blk.slides.map((slide, sIdx) => {
                      const isOpen =
                        expandedSlideId === slide.id ||
                        (expandedSlideId === null && sIdx === 0);

                      return (
                        <div
                          key={slide.id}
                          className="rounded-xl border border-[#272b3a] bg-[#151822] overflow-hidden"
                        >
                          <div className="px-3 py-2.5 flex items-center justify-between gap-2 bg-[#181c28]">
                            <button
                              type="button"
                              onClick={() =>
                                setExpandedSlideId(isOpen ? '__closed__' : slide.id)
                              }
                              className="flex items-center gap-2 text-left min-w-0 flex-1"
                            >
                              <img
                                src={slide.imageDesktop}
                                alt=""
                                className="w-8 h-8 rounded-md object-cover border border-white/10 shrink-0"
                              />
                              <div className="min-w-0">
                                <span className="block text-[10px] font-bold text-amber-400 uppercase">
                                  Slide #{sIdx + 1}
                                </span>
                                <span className="block text-xs font-bold text-white truncate">
                                  {slide.headline || 'Sin título'}
                                </span>
                              </div>
                            </button>

                            <div className="flex items-center gap-1 shrink-0">
                              <button
                                type="button"
                                onClick={() => moveSlide(sIdx, -1)}
                                disabled={sIdx === 0}
                                title="Subir slide"
                                className="p-1 rounded text-zinc-400 hover:text-white disabled:opacity-30"
                              >
                                <ArrowUp className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => moveSlide(sIdx, 1)}
                                disabled={sIdx === blk.slides.length - 1}
                                title="Bajar slide"
                                className="p-1 rounded text-zinc-400 hover:text-white disabled:opacity-30"
                              >
                                <ArrowDown className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => removeSlide(slide.id)}
                                title="Eliminar slide"
                                className="p-1 rounded text-zinc-400 hover:text-rose-400"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                              <ChevronDown
                                className={`w-4 h-4 text-zinc-400 transition-transform ${
                                  isOpen ? 'rotate-180' : ''
                                }`}
                              />
                            </div>
                          </div>

                          {isOpen && (
                            <div className="p-3 space-y-3 border-t border-[#252938] bg-[#11131b]">
                              <div>
                                <label className="block text-[10px] font-bold uppercase text-zinc-400 mb-1">
                                  Etiqueta / Badge Superior
                                </label>
                                <input
                                  type="text"
                                  value={slide.badge || ''}
                                  onChange={e =>
                                    updateSlide(slide.id, { badge: e.target.value })
                                  }
                                  placeholder="Ej: ✨ Promo Artesanal"
                                  className="w-full px-2.5 py-1.5 rounded-lg bg-[#181b26] border border-[#2a2e3f] text-xs text-white"
                                />
                              </div>

                              <div>
                                <label className="block text-[10px] font-bold uppercase text-zinc-400 mb-1">
                                  Título Principal
                                </label>
                                <input
                                  type="text"
                                  value={slide.headline}
                                  onChange={e =>
                                    updateSlide(slide.id, { headline: e.target.value })
                                  }
                                  className="w-full px-2.5 py-1.5 rounded-lg bg-[#181b26] border border-[#2a2e3f] text-xs text-white"
                                />
                              </div>

                              <div>
                                <label className="block text-[10px] font-bold uppercase text-zinc-400 mb-1">
                                  Subtítulo
                                </label>
                                <textarea
                                  rows={2}
                                  value={slide.subheadline || ''}
                                  onChange={e =>
                                    updateSlide(slide.id, { subheadline: e.target.value })
                                  }
                                  className="w-full px-2.5 py-1.5 rounded-lg bg-[#181b26] border border-[#2a2e3f] text-xs text-white resize-none"
                                />
                              </div>

                              {/* IMÁGENES INDEPENDIENTES EN LAS 3 VISTAS */}
                              <div className="space-y-2 pt-1 border-t border-[#222636]">
                                <span className="block text-[10px] font-black uppercase tracking-wider text-amber-400">
                                  Imágenes por Dispositivo (3 Vistas)
                                </span>

                                {(
                                  [
                                    ['imageDesktop', '🖥️ Imagen PC (Desktop)'],
                                    ['imageTablet', '📟 Imagen Tablet'],
                                    ['imageMobile', '📱 Imagen Celular (Móvil)'],
                                  ] as const
                                ).map(([imgField, imgLabel]) => (
                                  <div key={imgField} className="space-y-1">
                                    <div className="flex items-center justify-between">
                                      <label className="text-[10px] font-bold text-zinc-300">
                                        {imgLabel}
                                      </label>
                                      <div className="flex items-center gap-2.5">
                                        <button
                                          type="button"
                                          onClick={() =>
                                            setSliderMediaTarget({
                                              blockId: blk.id,
                                              slideId: slide.id,
                                              field: imgField,
                                            })
                                          }
                                          className="inline-flex items-center gap-1 text-[10px] font-bold text-rose-400 hover:text-rose-300"
                                        >
                                          <ImageIcon className="w-3 h-3" />
                                          <span>Galería</span>
                                        </button>
                                        <label className="inline-flex items-center gap-1 text-[10px] font-bold text-amber-400 hover:text-amber-300 cursor-pointer">
                                          <Upload className="w-3 h-3" />
                                          <span>Subir archivo</span>
                                          <input
                                            type="file"
                                            accept="image/*"
                                            className="hidden"
                                            onChange={e =>
                                              handleImageFileUpload(e, dataUrl =>
                                                updateSlide(slide.id, { [imgField]: dataUrl })
                                              )
                                            }
                                          />
                                        </label>
                                      </div>
                                    </div>
                                    <input
                                      type="url"
                                      autoCorrect="off"
                                      value={slide[imgField]}
                                      onChange={e =>
                                        updateSlide(slide.id, { [imgField]: e.target.value })
                                      }
                                      placeholder="https://..."
                                      className="w-full px-2.5 py-1.5 rounded-lg bg-[#181b26] border border-[#2a2e3f] text-[11px] text-zinc-200"
                                    />
                                  </div>
                                ))}
                              </div>

                              {/* ACCIÓN: ENLACE O ELEGIR PRODUCTO DEL SISTEMA */}
                              <div className="space-y-2 pt-2 border-t border-[#222636]">
                                <span className="block text-[10px] font-black uppercase tracking-wider text-emerald-400">
                                  Destino / Acción del Slide
                                </span>

                                <select
                                  value={slide.actionType}
                                  onChange={e =>
                                    updateSlide(slide.id, {
                                      actionType: e.target.value as SliderSlideItem['actionType'],
                                    })
                                  }
                                  className="w-full px-2.5 py-2 rounded-lg bg-[#181b26] border border-[#2a2e3f] text-xs font-semibold text-white"
                                >
                                  <option value="none">Solo Informativo (Sin enlace)</option>
                                  <option value="product">
                                    🍕 Elegir Producto del Sistema (Abre Personalizador)
                                  </option>
                                  <option value="url">🔗 Enlace URL Externo o Interno</option>
                                </select>

                                {slide.actionType === 'product' && (
                                  <div>
                                    <label className="block text-[10px] font-bold uppercase text-zinc-400 mb-1">
                                      Producto del Catálogo
                                    </label>
                                    <select
                                      value={slide.productId || ''}
                                      onChange={e =>
                                        updateSlide(slide.id, { productId: e.target.value })
                                      }
                                      className="w-full px-2.5 py-2 rounded-lg bg-[#181b26] border border-emerald-500/40 text-xs font-semibold text-white"
                                    >
                                      <option value="">-- Seleccionar producto --</option>
                                      {products.map(prod => (
                                        <option key={prod.id} value={prod.id}>
                                          {prod.name} (S/ {prod.basePrice.toFixed(2)})
                                        </option>
                                      ))}
                                    </select>
                                  </div>
                                )}

                                {slide.actionType === 'url' && (
                                  <div>
                                    <label className="block text-[10px] font-bold uppercase text-zinc-400 mb-1">
                                      Enlace URL
                                    </label>
                                    <div className="relative">
                                      <ExternalLink className="w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 text-zinc-500" />
                                      <input
                                        type="url"
                                        autoCorrect="off"
                                        value={slide.linkUrl || ''}
                                        onChange={e =>
                                          updateSlide(slide.id, { linkUrl: e.target.value })
                                        }
                                        placeholder="https://wa.me/51999888777 o #carta"
                                        className="w-full pl-8 pr-2.5 py-1.5 rounded-lg bg-[#181b26] border border-[#2a2e3f] text-xs text-white"
                                      />
                                    </div>
                                  </div>
                                )}

                                {slide.actionType !== 'none' && (
                                  <div>
                                    <label className="block text-[10px] font-bold uppercase text-zinc-400 mb-1">
                                      Texto del Botón CTA (opcional)
                                    </label>
                                    <input
                                      type="text"
                                      value={slide.ctaLabel || ''}
                                      onChange={e =>
                                        updateSlide(slide.id, { ctaLabel: e.target.value })
                                      }
                                      placeholder="Déjalo vacío o usa el switch para solo imagen clickeable"
                                      className="w-full px-2.5 py-1.5 rounded-lg bg-[#181b26] border border-[#2a2e3f] text-xs text-white"
                                    />
                                  </div>
                                )}

                                <div className="pt-1 space-y-1.5">
                                  <label className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg bg-[#181b26] border border-[#2a2e3f] cursor-pointer">
                                    <span className="text-[11px] font-semibold text-zinc-200">
                                      Ocultar textos sobre la imagen
                                    </span>
                                    <input
                                      type="checkbox"
                                      checked={Boolean(slide.hideTexts)}
                                      onChange={e =>
                                        updateSlide(slide.id, { hideTexts: e.target.checked })
                                      }
                                      className="rounded accent-amber-500"
                                    />
                                  </label>
                                  <label className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg bg-[#181b26] border border-[#2a2e3f] cursor-pointer">
                                    <span className="text-[11px] font-semibold text-zinc-200">
                                      Ocultar botón CTA (clic directo en la imagen)
                                    </span>
                                    <input
                                      type="checkbox"
                                      checked={Boolean(slide.hideButton)}
                                      onChange={e =>
                                        updateSlide(slide.id, { hideButton: e.target.checked })
                                      }
                                      className="rounded accent-amber-500"
                                    />
                                  </label>
                                </div>
                              </div>
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>
                  </>
                )}

                {inspectorTab === 'style' && (
                  <>
                    {/* ESTILO VISUAL Y COLUMNAS DEL SLIDER */}
                    <div className="space-y-3">
                      <VisualStyleGrid
                        label="ESTILO VISUAL DEL SLIDER"
                        value={blk.visualStyle || 'classic'}
                        options={SLIDER_STYLE_OPTIONS}
                        accent="rose"
                        onChange={next => patch({ visualStyle: next })}
                      />

                      <div className="space-y-1.5">
                        <label className="flex items-center gap-2 text-[11px] font-bold uppercase tracking-wider text-zinc-400">
                          <Columns3 className="w-3.5 h-3.5 text-amber-400" />
                          <span>SLIDES VISIBLES POR DISPOSITIVO</span>
                        </label>
                        <div className="grid grid-cols-3 gap-2">
                          <div>
                            <span className="flex items-center justify-center gap-1 text-[10px] font-bold uppercase text-zinc-400 mb-1">
                              <Smartphone className="w-3 h-3" /> MÓVIL
                            </span>
                            <select
                              value={blk.columnsMobile ?? 1}
                              onChange={e =>
                                patch({ columnsMobile: Number(e.target.value) as 1 | 2 })
                              }
                              className="w-full px-2.5 py-2 rounded-xl bg-[#161821] border border-[#262938] text-xs font-semibold text-white focus:outline-none focus:border-amber-500"
                            >
                              <option value={1}>1</option>
                              <option value={2}>2</option>
                            </select>
                          </div>
                          <div>
                            <span className="flex items-center justify-center gap-1 text-[10px] font-bold uppercase text-zinc-400 mb-1">
                              <Tablet className="w-3 h-3" /> TABLET
                            </span>
                            <select
                              value={blk.columnsTablet ?? 1}
                              onChange={e =>
                                patch({ columnsTablet: Number(e.target.value) as 1 | 2 | 3 })
                              }
                              className="w-full px-2.5 py-2 rounded-xl bg-[#161821] border border-[#262938] text-xs font-semibold text-white focus:outline-none focus:border-amber-500"
                            >
                              <option value={1}>1</option>
                              <option value={2}>2</option>
                              <option value={3}>3</option>
                            </select>
                          </div>
                          <div>
                            <span className="flex items-center justify-center gap-1 text-[10px] font-bold uppercase text-zinc-400 mb-1">
                              <Monitor className="w-3 h-3" /> PC
                            </span>
                            <select
                              value={blk.columnsDesktop ?? 1}
                              onChange={e =>
                                patch({ columnsDesktop: Number(e.target.value) as 1 | 2 | 3 | 4 })
                              }
                              className="w-full px-2.5 py-2 rounded-xl bg-[#161821] border border-[#262938] text-xs font-semibold text-white focus:outline-none focus:border-amber-500"
                            >
                              <option value={1}>1</option>
                              <option value={2}>2</option>
                              <option value={3}>3</option>
                              <option value={4}>4</option>
                            </select>
                          </div>
                        </div>
                      </div>
                    </div>

                    <hr className="border-[#232634]" />

                    {/* ALTURA Y ANCHO EN LAS 3 VISTAS */}
                    <div className="space-y-3">
                      <label className="flex items-center gap-2 text-[11px] font-bold uppercase tracking-wider text-zinc-400">
                        <Columns3 className="w-3.5 h-3.5 text-amber-400" />
                        <span>ALTURA Y ANCHO POR VISTA</span>
                      </label>

                      <div>
                        <span className="block text-[10px] font-bold uppercase text-zinc-500 mb-1.5">
                          ALTURA DEL SLIDER (PX)
                        </span>
                        <div className="grid grid-cols-3 gap-2">
                          <div>
                            <span className="flex items-center justify-center gap-1 text-[10px] font-bold text-zinc-400 mb-1">
                              <Smartphone className="w-3 h-3" /> Móvil
                            </span>
                            <input
                              type="number"
                              min={160}
                              max={700}
                              step={10}
                              value={blk.heightMobile}
                              onChange={e =>
                                patch({ heightMobile: Math.max(140, Number(e.target.value) || 240) })
                              }
                              className="w-full px-2.5 py-2 rounded-xl bg-[#161821] border border-[#262938] text-xs font-semibold text-white text-center focus:outline-none focus:border-amber-500"
                            />
                          </div>
                          <div>
                            <span className="flex items-center justify-center gap-1 text-[10px] font-bold text-zinc-400 mb-1">
                              <Tablet className="w-3 h-3" /> Tablet
                            </span>
                            <input
                              type="number"
                              min={180}
                              max={800}
                              step={10}
                              value={blk.heightTablet}
                              onChange={e =>
                                patch({ heightTablet: Math.max(160, Number(e.target.value) || 320) })
                              }
                              className="w-full px-2.5 py-2 rounded-xl bg-[#161821] border border-[#262938] text-xs font-semibold text-white text-center focus:outline-none focus:border-amber-500"
                            />
                          </div>
                          <div>
                            <span className="flex items-center justify-center gap-1 text-[10px] font-bold text-zinc-400 mb-1">
                              <Monitor className="w-3 h-3" /> PC
                            </span>
                            <input
                              type="number"
                              min={200}
                              max={900}
                              step={10}
                              value={blk.heightDesktop}
                              onChange={e =>
                                patch({ heightDesktop: Math.max(180, Number(e.target.value) || 400) })
                              }
                              className="w-full px-2.5 py-2 rounded-xl bg-[#161821] border border-[#262938] text-xs font-semibold text-white text-center focus:outline-none focus:border-amber-500"
                            />
                          </div>
                        </div>
                      </div>

                      <div>
                        <span className="block text-[10px] font-bold uppercase text-zinc-500 mb-1.5">
                          ANCHO DEL SLIDER EN CADA VISTA
                        </span>
                        <div className="grid grid-cols-3 gap-2">
                          {(
                            [
                              ['widthMobile', 'Móvil'],
                              ['widthTablet', 'Tablet'],
                              ['widthDesktop', 'PC'],
                            ] as const
                          ).map(([field, label]) => (
                            <div key={field}>
                              <span className="block text-center text-[10px] font-bold text-zinc-400 mb-1">
                                {label}
                              </span>
                              <select
                                value={blk[field]}
                                onChange={e => patch({ [field]: e.target.value })}
                                className="w-full px-2 py-2 rounded-xl bg-[#161821] border border-[#262938] text-xs font-semibold text-white focus:outline-none focus:border-amber-500"
                              >
                                <option value="100%">100%</option>
                                <option value="96%">96%</option>
                                <option value="92%">92%</option>
                                <option value="85%">85%</option>
                                <option value="75%">75%</option>
                              </select>
                            </div>
                          ))}
                        </div>
                      </div>
                    </div>

                    <hr className="border-[#232634]" />

                    <div>
                      <label className="block text-[10px] font-bold uppercase text-zinc-400 mb-1">
                        Redondeo de Bordes ({blk.borderRadiusPx}px)
                      </label>
                      <input
                        type="range"
                        min={0}
                        max={36}
                        step={2}
                        value={blk.borderRadiusPx}
                        onChange={e => patch({ borderRadiusPx: Number(e.target.value) })}
                        className="w-full accent-amber-500 cursor-pointer"
                      />
                    </div>
                  </>
                )}

                {inspectorTab === 'advanced' && (
                  <>
                    {/* VISIBILIDAD POR DISPOSITIVO (Celular / Tablet / PC) */}
                    <DeviceVisibilityChecks
                      onlyMobile={blk.onlyMobile}
                      onlyTablet={blk.onlyTablet}
                      onlyDesktop={blk.onlyDesktop}
                      onChange={patch}
                    />

                    {/* OPCIONES AVANZADAS */}
                    <AdvancedOptionsAccordion
                      value={blk.advanced}
                      onChange={advanced => patch({ advanced })}
                    />
                  </>
                )}
              </>
            );
          })()}

          {/* ==================== 4. INSPECTOR: BARRA DE BÚSQUEDA ==================== */}
          {selectedBlock.type === 'search_bar' && (() => {
            const blk = selectedBlock as SearchBarBlockConfig;
            const patch = (partial: Partial<SearchBarBlockConfig>) =>
              updateBlock(blk.id, prev => ({ ...(prev as SearchBarBlockConfig), ...partial }));

            return (
              <>
                {inspectorTab === 'main' && (
                  <>
                    <div className="space-y-1.5">
                      <label className="block text-[11px] font-bold uppercase tracking-wider text-zinc-400">
                        TÍTULO DEL BLOQUE (OPCIONAL)
                      </label>
                      <input
                        type="text"
                        value={blk.title || ''}
                        onChange={e => patch({ title: e.target.value })}
                        placeholder="Ej: ¿Qué deseas ordenar hoy?"
                        className="w-full px-3.5 py-2.5 rounded-xl bg-[#161821] border border-[#262938] text-xs sm:text-sm text-white"
                      />
                    </div>

                    <div className="space-y-1.5">
                      <label className="block text-[11px] font-bold uppercase tracking-wider text-zinc-400">
                        TEXTO PLACEHOLDER
                      </label>
                      <input
                        type="text"
                        value={blk.placeholder}
                        onChange={e => patch({ placeholder: e.target.value })}
                        className="w-full px-3.5 py-2.5 rounded-xl bg-[#161821] border border-[#262938] text-xs sm:text-sm text-white"
                      />
                    </div>
                  </>
                )}

                {inspectorTab === 'style' && (
                  <>
                    <VisualStyleGrid
                      label="ESTILO VISUAL DEL BUSCADOR"
                      value={blk.visualStyle}
                      options={SEARCH_STYLE_OPTIONS}
                      accent="rose"
                      onChange={next => patch({ visualStyle: next })}
                    />

                    <div className="space-y-2">
                      <label className="flex items-center gap-2 text-[11px] font-bold uppercase tracking-wider text-zinc-400">
                        <Columns3 className="w-3.5 h-3.5 text-zinc-400" />
                        <span>COLUMNAS POR DISPOSITIVO</span>
                      </label>
                      <div className="grid grid-cols-3 gap-2">
                        <div>
                          <span className="flex items-center justify-center gap-1 text-[10px] font-bold uppercase text-zinc-400 mb-1">
                            <Smartphone className="w-3 h-3" /> MÓVIL
                          </span>
                          <select
                            value={blk.columnsMobile ?? 1}
                            onChange={e => patch({ columnsMobile: Number(e.target.value) as 1 | 2 })}
                            className="w-full px-2.5 py-2 rounded-xl bg-[#161821] border border-[#262938] text-xs font-semibold text-white"
                          >
                            <option value={1}>1</option>
                            <option value={2}>2</option>
                          </select>
                        </div>
                        <div>
                          <span className="flex items-center justify-center gap-1 text-[10px] font-bold uppercase text-zinc-400 mb-1">
                            <Tablet className="w-3 h-3" /> TABLET
                          </span>
                          <select
                            value={blk.columnsTablet ?? 1}
                            onChange={e => patch({ columnsTablet: Number(e.target.value) as 1 | 2 })}
                            className="w-full px-2.5 py-2 rounded-xl bg-[#161821] border border-[#262938] text-xs font-semibold text-white"
                          >
                            <option value={1}>1</option>
                            <option value={2}>2</option>
                          </select>
                        </div>
                        <div>
                          <span className="flex items-center justify-center gap-1 text-[10px] font-bold uppercase text-zinc-400 mb-1">
                            <Monitor className="w-3 h-3" /> PC
                          </span>
                          <select
                            value={blk.columnsDesktop ?? 1}
                            onChange={e =>
                              patch({ columnsDesktop: Number(e.target.value) as 1 | 2 | 3 })
                            }
                            className="w-full px-2.5 py-2 rounded-xl bg-[#161821] border border-[#262938] text-xs font-semibold text-white"
                          >
                            <option value={1}>1</option>
                            <option value={2}>2</option>
                            <option value={3}>3</option>
                          </select>
                        </div>
                      </div>
                    </div>
                  </>
                )}

                {inspectorTab === 'advanced' && (
                  <>
                    <DeviceVisibilityChecks
                      onlyMobile={blk.onlyMobile}
                      onlyTablet={blk.onlyTablet}
                      onlyDesktop={blk.onlyDesktop}
                      onChange={patch}
                    />

                    <AdvancedOptionsAccordion
                      value={blk.advanced}
                      onChange={advanced => patch({ advanced })}
                    />
                  </>
                )}
              </>
            );
          })()}

          {/* ==================== 5. INSPECTOR: CINTA PROMOCIONAL ==================== */}
          {selectedBlock.type === 'promo_strip' && (() => {
            const blk = selectedBlock as PromoStripBlockConfig;
            const patch = (partial: Partial<PromoStripBlockConfig>) =>
              updateBlock(blk.id, prev => ({ ...(prev as PromoStripBlockConfig), ...partial }));

            return (
              <>
                {inspectorTab === 'main' && (
                  <>
                    <div className="space-y-1.5">
                      <label className="block text-[11px] font-bold uppercase tracking-wider text-zinc-400">
                        ETIQUETA CORTA (BADGE)
                      </label>
                      <input
                        type="text"
                        value={blk.badgeText || ''}
                        onChange={e => patch({ badgeText: e.target.value })}
                        className="w-full px-3.5 py-2 rounded-xl bg-[#161821] border border-[#262938] text-xs text-white"
                      />
                    </div>

                    <div className="space-y-1.5">
                      <label className="block text-[11px] font-bold uppercase tracking-wider text-zinc-400">
                        TÍTULO PRINCIPAL
                      </label>
                      <input
                        type="text"
                        value={blk.title}
                        onChange={e => patch({ title: e.target.value })}
                        className="w-full px-3.5 py-2 rounded-xl bg-[#161821] border border-[#262938] text-xs text-white"
                      />
                    </div>

                    <div className="space-y-1.5">
                      <label className="block text-[11px] font-bold uppercase tracking-wider text-zinc-400">
                        SUBTÍTULO
                      </label>
                      <input
                        type="text"
                        value={blk.subtitle}
                        onChange={e => patch({ subtitle: e.target.value })}
                        className="w-full px-3.5 py-2 rounded-xl bg-[#161821] border border-[#262938] text-xs text-white"
                      />
                    </div>

                    <hr className="border-[#232634]" />

                    <div className="space-y-2">
                      <label className="block text-[11px] font-bold uppercase tracking-wider text-zinc-400">
                        ACCIÓN DEL BOTÓN
                      </label>
                      <select
                        value={blk.actionType}
                        onChange={e =>
                          patch({
                            actionType: e.target.value as PromoStripBlockConfig['actionType'],
                          })
                        }
                        className="w-full px-3.5 py-2.5 rounded-xl bg-[#161821] border border-[#262938] text-xs font-semibold text-white"
                      >
                        <option value="none">Sin botón</option>
                        <option value="product">Elegir Producto del Sistema</option>
                        <option value="url">Enlace URL</option>
                      </select>

                      {blk.actionType === 'product' && (
                        <select
                          value={blk.productId || ''}
                          onChange={e => patch({ productId: e.target.value })}
                          className="w-full px-3.5 py-2 rounded-xl bg-[#161821] border border-[#262938] text-xs text-white"
                        >
                          {products.map(p => (
                            <option key={p.id} value={p.id}>
                              {p.name}
                            </option>
                          ))}
                        </select>
                      )}

                      {blk.actionType === 'url' && (
                        <input
                          type="url"
                          autoCorrect="off"
                          value={blk.linkUrl || ''}
                          onChange={e => patch({ linkUrl: e.target.value })}
                          placeholder="https://..."
                          className="w-full px-3.5 py-2 rounded-xl bg-[#161821] border border-[#262938] text-xs text-white"
                        />
                      )}

                      {blk.actionType !== 'none' && (
                        <input
                          type="text"
                          value={blk.ctaLabel || ''}
                          onChange={e => patch({ ctaLabel: e.target.value })}
                          placeholder="Texto del botón (Ej: Ver Promo)"
                          className="w-full px-3.5 py-2 rounded-xl bg-[#161821] border border-[#262938] text-xs text-white"
                        />
                      )}
                    </div>
                  </>
                )}

                {inspectorTab === 'style' && (
                  <>
                    <VisualStyleGrid
                      label="ESTILO VISUAL DE FRANJA"
                      value={blk.visualStyle || 'banner'}
                      options={PROMO_STYLE_OPTIONS}
                      accent="rose"
                      onChange={next => patch({ visualStyle: next })}
                    />

                    <div className="space-y-1.5">
                      <label className="block text-[11px] font-bold uppercase tracking-wider text-zinc-400">
                        TONO DE COLOR
                      </label>
                      <select
                        value={blk.bgTone}
                        onChange={e =>
                          patch({ bgTone: e.target.value as PromoStripBlockConfig['bgTone'] })
                        }
                        className="w-full px-3.5 py-2.5 rounded-xl bg-[#161821] border border-[#262938] text-xs font-semibold text-white"
                      >
                        <option value="amber">Ámbar Fuego</option>
                        <option value="crimson">Rojo Napolitano</option>
                        <option value="emerald">Esmeralda Fresco</option>
                        <option value="dark">Carbón Dorado</option>
                        <option value="royal">Azul Real Intenso</option>
                        <option value="sunset">Degradado Sunset</option>
                        <option value="gold">Oro Premium</option>
                      </select>
                    </div>

                    <div className="space-y-2">
                      <label className="flex items-center gap-2 text-[11px] font-bold uppercase tracking-wider text-zinc-400">
                        <Columns3 className="w-3.5 h-3.5 text-zinc-400" />
                        <span>COLUMNAS POR DISPOSITIVO</span>
                      </label>
                      <div className="grid grid-cols-3 gap-2">
                        <div>
                          <span className="flex items-center justify-center gap-1 text-[10px] font-bold uppercase text-zinc-400 mb-1">
                            <Smartphone className="w-3 h-3" /> MÓVIL
                          </span>
                          <select
                            value={blk.columnsMobile ?? 1}
                            onChange={e => patch({ columnsMobile: Number(e.target.value) as 1 | 2 })}
                            className="w-full px-2.5 py-2 rounded-xl bg-[#161821] border border-[#262938] text-xs font-semibold text-white"
                          >
                            <option value={1}>1</option>
                            <option value={2}>2</option>
                          </select>
                        </div>
                        <div>
                          <span className="flex items-center justify-center gap-1 text-[10px] font-bold uppercase text-zinc-400 mb-1">
                            <Tablet className="w-3 h-3" /> TABLET
                          </span>
                          <select
                            value={blk.columnsTablet ?? 1}
                            onChange={e =>
                              patch({ columnsTablet: Number(e.target.value) as 1 | 2 | 3 })
                            }
                            className="w-full px-2.5 py-2 rounded-xl bg-[#161821] border border-[#262938] text-xs font-semibold text-white"
                          >
                            <option value={1}>1</option>
                            <option value={2}>2</option>
                            <option value={3}>3</option>
                          </select>
                        </div>
                        <div>
                          <span className="flex items-center justify-center gap-1 text-[10px] font-bold uppercase text-zinc-400 mb-1">
                            <Monitor className="w-3 h-3" /> PC
                          </span>
                          <select
                            value={blk.columnsDesktop ?? 1}
                            onChange={e =>
                              patch({ columnsDesktop: Number(e.target.value) as 1 | 2 | 3 | 4 })
                            }
                            className="w-full px-2.5 py-2 rounded-xl bg-[#161821] border border-[#262938] text-xs font-semibold text-white"
                          >
                            <option value={1}>1</option>
                            <option value={2}>2</option>
                            <option value={3}>3</option>
                            <option value={4}>4</option>
                          </select>
                        </div>
                      </div>
                    </div>
                  </>
                )}

                {inspectorTab === 'advanced' && (
                  <>
                    <DeviceVisibilityChecks
                      onlyMobile={blk.onlyMobile}
                      onlyTablet={blk.onlyTablet}
                      onlyDesktop={blk.onlyDesktop}
                      onChange={patch}
                    />

                    <AdvancedOptionsAccordion
                      value={blk.advanced}
                      onChange={advanced => patch({ advanced })}
                    />
                  </>
                )}
              </>
            );
          })()}

          {(selectedBlock.type === 'text' ||
            selectedBlock.type === 'paragraph' ||
            selectedBlock.type === 'video' ||
            selectedBlock.type === 'image' ||
            selectedBlock.type === 'button') && (
            <ElementorBasicWidgetsInspector
              block={selectedBlock}
              activeTab={inspectorTab}
              viewport={previewViewport}
              onChangeViewport={setPreviewViewport}
              products={products}
              onPatch={partial =>
                updateBlock(selectedBlock.id, prev => ({ ...prev, ...partial } as StoreBlock))
              }
              renderAdvanced={(value, onChange) => (
                <>
                  <DeviceVisibilityChecks
                    onlyMobile={selectedBlock.onlyMobile}
                    onlyTablet={selectedBlock.onlyTablet}
                    onlyDesktop={selectedBlock.onlyDesktop}
                    onChange={partial =>
                      updateBlock(selectedBlock.id, prev => ({ ...prev, ...partial } as StoreBlock))
                    }
                  />
                  <AdvancedOptionsAccordion value={value} onChange={onChange} />
                </>
              )}
            />
          )}

          {(selectedBlock.type === 'columns' ||
            selectedBlock.type === 'spacer' ||
            selectedBlock.type === 'faq' ||
            selectedBlock.type === 'countdown' ||
            selectedBlock.type === 'lead_form') && (
            <ElementorAdvancedWidgetsInspector
              block={selectedBlock}
              activeTab={inspectorTab}
              viewport={previewViewport}
              onChangeViewport={setPreviewViewport}
              onPatch={partial =>
                updateBlock(selectedBlock.id, prev => ({ ...prev, ...partial } as StoreBlock))
              }
              renderAdvanced={(value, onChange) => (
                <>
                  <DeviceVisibilityChecks
                    onlyMobile={selectedBlock.onlyMobile}
                    onlyTablet={selectedBlock.onlyTablet}
                    onlyDesktop={selectedBlock.onlyDesktop}
                    isHidden={Boolean(selectedBlock.advanced.isHidden)}
                    onChangeHidden={hidden =>
                      updateBlock(selectedBlock.id, prev => ({
                        ...prev,
                        advanced: { ...prev.advanced, isHidden: hidden },
                      }))
                    }
                    onChange={partial =>
                      updateBlock(selectedBlock.id, prev => ({ ...prev, ...partial } as StoreBlock))
                    }
                  />
                  <AdvancedOptionsAccordion value={value} onChange={onChange} />
                </>
              )}
            />
          )}

          {selectedBlock.type === 'stories' && (
            <ElementorStoriesInspector
              block={selectedBlock}
              activeTab={inspectorTab}
              viewport={previewViewport}
              onChangeViewport={setPreviewViewport}
              products={products}
              onPatch={partial =>
                updateBlock(selectedBlock.id, prev => ({ ...prev, ...partial } as StoreBlock))
              }
              renderDeviceVisibility={() => (
                <DeviceVisibilityChecks
                  onlyMobile={selectedBlock.onlyMobile}
                  onlyTablet={selectedBlock.onlyTablet}
                  onlyDesktop={selectedBlock.onlyDesktop}
                  isHidden={Boolean(selectedBlock.advanced.isHidden)}
                  onChangeHidden={hidden =>
                    updateBlock(selectedBlock.id, prev => ({
                      ...prev,
                      advanced: { ...prev.advanced, isHidden: hidden },
                    }))
                  }
                  onChange={partial =>
                    updateBlock(selectedBlock.id, prev => ({ ...prev, ...partial } as StoreBlock))
                  }
                />
              )}
              renderAdvanced={(value, onChange) => (
                <>
                  <DeviceVisibilityChecks
                    onlyMobile={selectedBlock.onlyMobile}
                    onlyTablet={selectedBlock.onlyTablet}
                    onlyDesktop={selectedBlock.onlyDesktop}
                    isHidden={Boolean(selectedBlock.advanced.isHidden)}
                    onChangeHidden={hidden =>
                      updateBlock(selectedBlock.id, prev => ({
                        ...prev,
                        advanced: { ...prev.advanced, isHidden: hidden },
                      }))
                    }
                    onChange={partial =>
                      updateBlock(selectedBlock.id, prev => ({ ...prev, ...partial } as StoreBlock))
                    }
                  />
                  <AdvancedOptionsAccordion value={value} onChange={onChange} />
                </>
              )}
            />
          )}

          <MediaGalleryModal
            isOpen={sliderMediaTarget !== null}
            onClose={() => setSliderMediaTarget(null)}
            onSelect={url => {
              if (sliderMediaTarget) {
                updateBlock(sliderMediaTarget.blockId, prev => {
                  if (prev.type !== 'slider') return prev;
                  return {
                    ...prev,
                    slides: prev.slides.map(s =>
                      s.id === sliderMediaTarget.slideId
                        ? { ...s, [sliderMediaTarget.field]: url }
                        : s
                    ),
                  };
                });
              }
              setSliderMediaTarget(null);
            }}
          />

          {/* Bottom Delete Action (visible en pestaña Avanzado) */}
          {inspectorTab === 'advanced' && (
            <div className="pt-3 border-t border-[#232634]">
              <button
                type="button"
                onClick={() => confirmDeleteBlock(selectedBlock)}
                className="w-full py-2.5 px-3 rounded-xl border border-rose-500/30 bg-rose-500/10 hover:bg-rose-500/20 text-rose-400 text-xs font-bold flex items-center justify-center gap-2 transition-colors whitespace-nowrap shrink-0"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Eliminar este Widget</span>
              </button>
            </div>
          )}
          </WidgetInspectorShell>
        );
      })()
    : null;

  if (selectedBlockInspectorNode && inspectorMode === 'docked') {
    return selectedBlockInspectorNode;
  }

  /* ==========================================================================
     PANEL RAÍZ DEL CONSTRUCTOR (CAPAS / WIDGETS Y PLANTILLAS)
     ========================================================================== */
  return (
    <>
    <aside className="builder-m3-scope bm3-sidebar w-full lg:w-[368px] xl:w-[388px] shrink-0 flex flex-col h-full select-none">
      {/* Builder Brand Header (M3 Top App Bar) */}
      <div className="px-4 py-3.5 border-b border-[#49454F]/70 flex items-center justify-between bg-[#211F26]">
        <div className="flex items-center gap-3">
          <div className="w-9 h-9 rounded-2xl bg-[#7B2840] text-[#FFD9DF] flex items-center justify-center shadow-sm">
            <Sparkles className="w-4 h-4" />
          </div>
          <div>
            <h2 className="text-xs font-bold tracking-wide text-[#E6E0E9]">
              Constructor Tienda
            </h2>
            <p className="text-[11px] text-[#CAC4D0] truncate max-w-[190px]">
              {activeTemplate.name}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-0.5">
          <button
            type="button"
            disabled={!canUndo}
            onClick={undo}
            title="Deshacer (Ctrl+Z)"
            className="bm3-icon-btn"
          >
            <Undo2 className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            disabled={!canRedo}
            onClick={redo}
            title="Rehacer (Ctrl+Y)"
            className="bm3-icon-btn"
          >
            <Redo2 className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => setIsBuilderOpen(false)}
            title="Salir del Constructor"
            className="bm3-icon-btn"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Mode Switcher Tabs (M3 Navigation Pill Bar) */}
      <div className="p-2.5 bg-[#1D1B20] border-b border-[#49454F]/70">
        <div className="grid grid-cols-4 gap-1 p-1 rounded-full bg-[#2B2930] border border-[#49454F]">
          <button
            type="button"
            onClick={() => setRootTab('widgets')}
            className={`py-2 px-1.5 rounded-full text-[11px] font-semibold flex items-center justify-center gap-1 transition-all whitespace-nowrap ${
              rootTab === 'widgets'
                ? 'bg-[#7B2840] text-[#FFD9DF] shadow-sm'
                : 'text-[#CAC4D0] hover:text-[#E6E0E9] hover:bg-[#36343B]'
            }`}
          >
            <Layers className="w-3.5 h-3.5 shrink-0" />
            <span>Cuerpo</span>
          </button>

          <button
            type="button"
            onClick={() => openActiveThemeHeaderEditor()}
            className="py-2 px-1.5 rounded-full text-[11px] font-semibold flex items-center justify-center gap-1 transition-all whitespace-nowrap text-[#CAC4D0] hover:text-[#E6E0E9] hover:bg-[#36343B]"
          >
            <PanelTop className="w-3.5 h-3.5 shrink-0" />
            <span>Header</span>
          </button>

          <button
            type="button"
            onClick={() => openActiveThemeFooterEditor()}
            className="py-2 px-1.5 rounded-full text-[11px] font-semibold flex items-center justify-center gap-1 transition-all whitespace-nowrap text-[#CAC4D0] hover:text-[#E6E0E9] hover:bg-[#36343B]"
          >
            <PanelBottom className="w-3.5 h-3.5 shrink-0" />
            <span>Footer</span>
          </button>

          <button
            type="button"
            onClick={() => setRootTab('templates')}
            className={`py-2 px-1.5 rounded-full text-[11px] font-semibold flex items-center justify-center gap-1 transition-all whitespace-nowrap ${
              rootTab === 'templates'
                ? 'bg-[#7B2840] text-[#FFD9DF] shadow-sm'
                : 'text-[#CAC4D0] hover:text-[#E6E0E9] hover:bg-[#36343B]'
            }`}
          >
            <Palette className="w-3.5 h-3.5 shrink-0" />
            <span>Themes</span>
          </button>
        </div>
      </div>

      {/* Body */}
      <div className="flex-1 overflow-y-auto p-4 space-y-5 custom-scrollbar">
        {rootTab === 'widgets' ? (
          <>
            {/* Active Blocks Stack */}
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-bold uppercase tracking-wider text-zinc-400">
                  ESTRUCTURA DE LA PÁGINA
                </span>
                <span className="text-[10px] text-zinc-500">Clic para editar</span>
              </div>

              {activeTemplate.blocks.length === 0 ? (
                <div className="p-6 rounded-xl border border-dashed border-[#2b2f42] text-center text-xs text-zinc-500">
                  Esta plantilla aún no tiene bloques. Agrega un widget abajo para empezar.
                </div>
              ) : (
                <div className="space-y-2">
                  {activeTemplate.blocks.map((blk, idx) => {
                    const meta = getBlockMeta(blk.type);
                    const subInfo =
                      blk.type === 'slider'
                        ? `${blk.slides.length} slides • ${blk.heightDesktop}px`
                        : blk.type === 'categories'
                        ? `Estilo: ${blk.style}`
                        : blk.type === 'product_grid'
                        ? `${blk.cardStyle} • ${blk.columnsDesktop} cols PC`
                        : blk.type === 'text'
                        ? blk.text || 'Título'
                        : blk.type === 'paragraph'
                        ? blk.text || 'Párrafo'
                        : blk.type === 'video'
                        ? blk.aspectRatio
                        : blk.type === 'image'
                        ? blk.alt || 'Imagen'
                        : blk.type === 'button'
                        ? blk.label || 'Botón'
                        : blk.type === 'columns'
                        ? `${blk.columns.length} columnas`
                        : blk.type === 'spacer'
                        ? `${blk.heightDesktop}px${blk.showDivider ? ' + Línea' : ''}`
                        : blk.type === 'faq'
                        ? `${blk.items.length} preguntas`
                        : blk.type === 'countdown'
                        ? blk.title || 'Contador'
                        : blk.type === 'lead_form'
                        ? blk.title || 'Formulario'
                        : blk.type === 'stories'
                        ? `${blk.visualStyle === 'whatsapp' ? 'WhatsApp' : blk.visualStyle === 'telegram' ? 'Telegram' : 'Instagram'} • ${blk.stories.length} historias`
                        : ('title' in blk && blk.title) || 'Activo';

                    const isHidden = Boolean(blk.advanced.isHidden);

                    return (
                      <div
                        key={blk.id}
                        draggable
                        onDragStart={() => setDragLayerIdx(idx)}
                        onDragOver={e => e.preventDefault()}
                        onDrop={() => {
                          if (dragLayerIdx !== null && dragLayerIdx !== idx) {
                            reorderBlock(dragLayerIdx, idx);
                          }
                          setDragLayerIdx(null);
                        }}
                        onDragEnd={() => setDragLayerIdx(null)}
                        className={`group rounded-2xl border p-2.5 flex items-center justify-between gap-1.5 transition-all ${
                          dragLayerIdx === idx
                            ? 'border-[#FFB2BE] bg-[#2B2930] opacity-60'
                            : selectedBlockId === blk.id
                            ? 'border-[#FFB2BE] bg-[#3E2430] shadow-sm'
                            : 'border-[#49454F]/70 bg-[#211F26] hover:bg-[#2B2930] hover:border-[#938F99]'
                        } ${isHidden ? 'opacity-50' : ''}`}
                      >
                        <div className="flex items-center gap-1.5 min-w-0 flex-1">
                          <span
                            title="Arrastrar para reordenar"
                            className="cursor-grab active:cursor-grabbing text-zinc-600 hover:text-zinc-300 shrink-0"
                          >
                            <GripVertical className="w-3.5 h-3.5" />
                          </span>
                          <button
                            type="button"
                            onClick={() => setSelectedBlockId(blk.id)}
                            className="flex items-center gap-2 text-left min-w-0 flex-1"
                          >
                            <div className="w-7 h-7 rounded-lg bg-[#1f2333] border border-[#2d3246] flex items-center justify-center shrink-0">
                              {meta.icon}
                            </div>
                            <div className="min-w-0">
                              <span className="block text-xs font-bold text-white truncate">
                                {'title' in blk && blk.title ? blk.title : meta.label}
                              </span>
                              <span className="block text-[10px] text-zinc-400 truncate">
                                {isHidden ? 'Oculto • ' : ''}
                                {subInfo}
                              </span>
                            </div>
                          </button>
                        </div>

                        <div className="flex items-center gap-0.5 shrink-0">
                          <button
                            type="button"
                            onClick={() => toggleBlockVisibility(blk.id)}
                            title={isHidden ? 'Mostrar bloque' : 'Ocultar bloque'}
                            className={`p-1 rounded-lg hover:bg-[#232738] ${
                              isHidden ? 'text-amber-400' : 'text-zinc-500 hover:text-white'
                            }`}
                          >
                            {isHidden ? (
                              <Eye className="w-3.5 h-3.5" />
                            ) : (
                              <EyeOff className="w-3.5 h-3.5" />
                            )}
                          </button>
                          <button
                            type="button"
                            disabled={idx === 0}
                            onClick={() => moveBlock(blk.id, -1)}
                            title="Subir bloque"
                            className="p-1 rounded-lg text-zinc-400 hover:text-white hover:bg-[#232738] disabled:opacity-25"
                          >
                            <ArrowUp className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            disabled={idx === activeTemplate.blocks.length - 1}
                            onClick={() => moveBlock(blk.id, 1)}
                            title="Bajar bloque"
                            className="p-1 rounded-lg text-zinc-400 hover:text-white hover:bg-[#232738] disabled:opacity-25"
                          >
                            <ArrowDown className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => duplicateBlock(blk.id)}
                            title="Duplicar bloque"
                            className="p-1 rounded-lg text-zinc-400 hover:text-amber-400 hover:bg-[#232738]"
                          >
                            <Copy className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => confirmDeleteBlock(blk)}
                            title="Eliminar bloque"
                            className="p-1 rounded-lg text-zinc-400 hover:text-rose-400 hover:bg-[#232738]"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            <hr className="border-[#232634]" />

            {/* Add New Widget Palette */}
            <div className="space-y-2.5">
              <span className="block text-[11px] font-bold uppercase tracking-wider text-zinc-400">
                + AGREGAR WIDGET AL LIENZO
              </span>

              <div className="grid grid-cols-2 gap-2">
                {(
                  [
                    ['columns', 'Columnas', '2, 3 o 4 columnas', 'border-sky-500/30'],
                    ['text', 'Texto / Título', 'H1-H4, color, 3 vistas', 'border-cyan-500/30'],
                    ['paragraph', 'Párrafo', 'Editorial, alineación, cita', 'border-indigo-500/30'],
                    ['image', 'Imagen', 'Galería, 3 vistas, acción', 'border-teal-500/30'],
                    ['video', 'Video', 'YouTube, Vimeo o MP4', 'border-red-500/30'],
                    ['button', 'Botón', 'CTA, WhatsApp, enlace', 'border-orange-500/30'],
                    ['spacer', 'Espaciador', 'Aire + línea divisoria', 'border-zinc-500/30'],
                    ['faq', 'Acordeón FAQ', 'Preguntas frecuentes', 'border-violet-500/30'],
                    ['countdown', 'Contador', 'Reloj oferta limitada', 'border-amber-500/30'],
                    ['lead_form', 'Formulario', 'Captura leads al CRM', 'border-emerald-500/30'],
                    ['stories', 'Historias / Estados', 'Instagram, WhatsApp, Telegram', 'border-pink-500/30'],
                    ['slider', 'Slider Hero', '3 vistas + Enlace/Prod.', 'border-amber-500/30'],
                    ['categories', 'Categorías', 'Pills, Cards, Círculos', 'border-emerald-500/30'],
                    ['product_grid', 'Productos', 'Parrilla o Carrusel', 'border-blue-500/30'],
                    ['search_bar', 'Buscador', 'Filtro instantáneo', 'border-purple-500/30'],
                    ['promo_strip', 'Cinta Promo', 'Banner CTA directo', 'border-rose-500/30'],
                  ] as const
                ).map(([type, title, desc]) => {
                  const meta = getBlockMeta(type);
                  return (
                    <button
                      key={type}
                      type="button"
                      onClick={() => {
                        addBlock(type);
                        dispatchToast(
                          'Widget Agregado',
                          `Se añadió "${title}" a la plantilla activa.`,
                          'success'
                        );
                      }}
                      className={`p-3 rounded-2xl bg-[#211F26] hover:bg-[#2B2930] border border-[#49454F]/70 hover:border-[#FFB2BE]/60 text-left transition-all flex flex-col gap-1.5 group`}
                    >
                      <div className="flex items-center justify-between">
                        {meta.icon}
                        <Plus className="w-3.5 h-3.5 text-zinc-500 group-hover:text-white" />
                      </div>
                      <div>
                        <span className="block text-xs font-bold text-white">{title}</span>
                        <span className="block text-[10px] text-zinc-400 leading-tight">
                          {desc}
                        </span>
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          </>
        ) : (
          /* ==================== PESTAÑA DE PLANTILLAS Y ESTILO GLOBAL ==================== */
          <div className="space-y-5">
            {!activeEditingPageId && (
              <div className="p-3.5 rounded-2xl border border-[#262938] bg-[#161822] space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-zinc-400">
                    PLANTILLA ACTIVA
                  </span>
                  <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-amber-500 text-neutral-950">
                    Activa ✓
                  </span>
                </div>
                <div className="flex items-center gap-2">
                  <span
                    className="w-2.5 h-2.5 rounded-full shrink-0"
                    style={{ backgroundColor: activeTemplate.accentColor }}
                  />
                  <span className="text-xs font-black text-white truncate">
                    {activeTemplate.name}
                  </span>
                </div>
                <p className="text-[11px] text-zinc-400 leading-relaxed">
                  Las plantillas ({templates.length} disponibles) ahora se gestionan desde{' '}
                  <strong className="text-amber-400">Configuración → Diseño de Tienda</strong>.
                </p>
              </div>
            )}

            {!activeEditingPageId && <hr className="border-[#232634]" />}

            {/* Global Colors & Theme of Active Template */}
            <div className="space-y-3">
              <span className="block text-[11px] font-bold uppercase tracking-wider text-zinc-400">
                {activeEditingPageId ? 'APARIENCIA DE LA PÁGINA' : 'APARIENCIA DE LA PLANTILLA ACTIVA'}
              </span>

              <div>
                <label className="block text-[10px] font-bold uppercase text-zinc-400 mb-1">
                  Modo de Fondo de Tienda
                </label>
                <select
                  value={activeTemplate.themeMode}
                  onChange={e =>
                    updateActiveTemplateMeta({
                      themeMode: e.target.value as 'dark' | 'light',
                    })
                  }
                  className="w-full px-3 py-2 rounded-xl bg-[#161821] border border-[#262938] text-xs font-semibold text-white"
                >
                  <option value="dark">Oscuro Gourmet (Dark)</option>
                  <option value="light">Claro Editorial (Light)</option>
                </select>
              </div>

              <div>
                <label className="block text-[10px] font-bold uppercase text-zinc-400 mb-1">
                  Estilo del Footer Fiscal
                </label>
                <select
                  value={activeTemplate.footerTheme}
                  onChange={e =>
                    updateActiveTemplateMeta({
                      footerTheme: e.target.value as 'light' | 'dark',
                    })
                  }
                  className="w-full px-3 py-2 rounded-xl bg-[#161821] border border-[#262938] text-xs font-semibold text-white"
                >
                  <option value="light">Blanco Corporativo (Imagen 4)</option>
                  <option value="dark">Oscuro Nocturno</option>
                </select>
              </div>

              <div>
                <label className="block text-[10px] font-bold uppercase text-zinc-400 mb-1.5">
                  Color Sólido de Acento / Destacados
                </label>
                <div className="flex items-center gap-2">
                  {['#f59e0b', '#e11d48', '#ea580c', '#10b981', '#eab308', '#2563eb'].map(hex => (
                    <button
                      key={hex}
                      type="button"
                      onClick={() => updateActiveTemplateMeta({ accentColor: hex })}
                      style={{ backgroundColor: hex }}
                      className={`w-7 h-7 rounded-full border-2 transition-transform ${
                        activeTemplate.accentColor === hex
                          ? 'border-white scale-110'
                          : 'border-transparent opacity-80 hover:opacity-100'
                      }`}
                    />
                  ))}
                  <input
                    type="color"
                    value={activeTemplate.accentColor}
                    onChange={e => updateActiveTemplateMeta({ accentColor: e.target.value })}
                    className="w-8 h-8 rounded cursor-pointer bg-transparent border-0"
                  />
                </div>
              </div>

              {/* SOLID BUTTON COLOR & CONTRAST TEXT COLOR */}
              <div className="p-3.5 rounded-2xl border border-[#262a3b] bg-[#151823] space-y-3">
                <span className="block text-[10px] font-black uppercase tracking-wider text-amber-400">
                  Botones Sólidos & Contraste (Sin Degradados)
                </span>

                {/* 1. Button Solid Background */}
                <div>
                  <label className="block text-[10px] font-bold uppercase text-zinc-400 mb-1.5">
                    Color de Fondo de Botones
                  </label>
                  <div className="flex items-center gap-2">
                    {['#f59e0b', '#e11d48', '#ea580c', '#16a34a', '#18181b', '#ffffff'].map(hex => {
                      const currentBtn = activeTemplate.buttonColor || activeTemplate.accentColor;
                      return (
                        <button
                          key={hex}
                          type="button"
                          onClick={() => {
                            const nextPatch: Parameters<typeof updateActiveTemplateMeta>[0] = {
                              buttonColor: hex,
                            };
                            if (activeTemplate.autoButtonContrast) {
                              nextPatch.buttonTextColor = getOptimalContrastHex(hex);
                            }
                            updateActiveTemplateMeta(nextPatch);
                          }}
                          style={{ backgroundColor: hex }}
                          className={`w-6 h-6 rounded-full border-2 transition-transform ${
                            currentBtn === hex
                              ? 'border-amber-400 scale-110'
                              : 'border-zinc-700 opacity-85 hover:opacity-100'
                          }`}
                        />
                      );
                    })}
                    <input
                      type="color"
                      value={activeTemplate.buttonColor || activeTemplate.accentColor}
                      onChange={e => {
                        const hex = e.target.value;
                        const nextPatch: Parameters<typeof updateActiveTemplateMeta>[0] = {
                          buttonColor: hex,
                        };
                        if (activeTemplate.autoButtonContrast) {
                          nextPatch.buttonTextColor = getOptimalContrastHex(hex);
                        }
                        updateActiveTemplateMeta(nextPatch);
                      }}
                      className="w-8 h-8 rounded cursor-pointer bg-transparent border-0"
                    />
                  </div>
                </div>

                {/* 2. Button Contrast Foreground Color */}
                <div>
                  <div className="flex items-center justify-between mb-1.5">
                    <label className="block text-[10px] font-bold uppercase text-zinc-400">
                      Color de Contraste (Texto / Íconos)
                    </label>
                    <button
                      type="button"
                      onClick={() => {
                        const bg = activeTemplate.buttonColor || activeTemplate.accentColor;
                        const autoHex = getOptimalContrastHex(bg);
                        updateActiveTemplateMeta({
                          buttonTextColor: autoHex,
                          autoButtonContrast: !activeTemplate.autoButtonContrast,
                        });
                      }}
                      className={`text-[10px] font-bold px-2 py-0.5 rounded-md border transition-colors ${
                        activeTemplate.autoButtonContrast
                          ? 'bg-emerald-500/20 border-emerald-500/40 text-emerald-300'
                          : 'bg-[#1e2231] border-[#2e344b] text-zinc-300 hover:text-white'
                      }`}
                    >
                      {activeTemplate.autoButtonContrast ? 'Auto WCAG ✓' : 'Calcular Auto'}
                    </button>
                  </div>

                  <div className="flex items-center gap-2">
                    {['#09090b', '#ffffff', '#fef3c7', '#fee2e2', '#dcfce7'].map(fg => {
                      const currentFg = activeTemplate.buttonTextColor || '#09090b';
                      return (
                        <button
                          key={fg}
                          type="button"
                          onClick={() =>
                            updateActiveTemplateMeta({
                              buttonTextColor: fg,
                              autoButtonContrast: false,
                            })
                          }
                          style={{ backgroundColor: fg }}
                          className={`w-6 h-6 rounded-full border-2 transition-transform ${
                            currentFg === fg && !activeTemplate.autoButtonContrast
                              ? 'border-rose-500 scale-110'
                              : 'border-zinc-600 opacity-85 hover:opacity-100'
                          }`}
                        />
                      );
                    })}
                    <input
                      type="color"
                      value={activeTemplate.buttonTextColor || '#09090b'}
                      onChange={e =>
                        updateActiveTemplateMeta({
                          buttonTextColor: e.target.value,
                          autoButtonContrast: false,
                        })
                      }
                      className="w-8 h-8 rounded cursor-pointer bg-transparent border-0"
                    />
                  </div>
                </div>

                {/* Live Solid Button Contrast Preview */}
                <div
                  style={
                    {
                      '--store-btn-bg': activeTemplate.buttonColor || activeTemplate.accentColor,
                      '--store-btn-fg':
                        activeTemplate.buttonTextColor ||
                        getOptimalContrastHex(
                          activeTemplate.buttonColor || activeTemplate.accentColor
                        ),
                    } as React.CSSProperties
                  }
                  className="pt-1"
                >
                  <div
                    data-auto-contrast={activeTemplate.autoButtonContrast ? 'true' : 'false'}
                    className="store-btn-solid w-full py-2.5 px-4 rounded-xl text-xs font-black text-center shadow-sm"
                  >
                    Vista Previa del Botón • S/ 29.90
                  </div>
                </div>
              </div>

              {/* Header Cart Button Visibility Switcher */}
              <div className="p-3.5 rounded-2xl border border-[#262a3b] bg-[#151823] flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <span className="block text-[11px] font-bold text-white">
                    Botón de Carrito en Cabecera
                  </span>
                  <span className="block text-[10px] text-zinc-400 leading-snug">
                    Muestra u oculta el botón con el total y cantidad en la barra superior
                  </span>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={activeTemplate.showHeaderCartButton !== false}
                  aria-label="Mostrar botón de carrito en cabecera"
                  onClick={() =>
                    updateActiveTemplateMeta({
                      showHeaderCartButton: activeTemplate.showHeaderCartButton === false,
                    })
                  }
                  className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out ${
                    activeTemplate.showHeaderCartButton !== false ? 'bg-emerald-500' : 'bg-zinc-700'
                  }`}
                >
                  <span
                    className={`pointer-events-none inline-block h-5 w-5 transform rounded-full bg-white shadow ring-0 transition duration-200 ease-in-out ${
                      activeTemplate.showHeaderCartButton !== false ? 'translate-x-5' : 'translate-x-0'
                    }`}
                  />
                </button>
              </div>

              {/* Header & Footer Theme Customizer */}
              {!activeEditingPageId && (
                <HeaderFooterCustomizerPanel
                  template={activeTemplate}
                  surface="builder"
                  onUpdateMeta={updateActiveTemplateMeta}
                />
              )}

              {/* Toast Position Selector (Live Config for Alerts / Notifications) */}
              <div className="p-3.5 rounded-2xl border border-[#262a3b] bg-[#151823] space-y-2.5">
                <div className="flex items-center justify-between">
                  <span className="text-[10px] font-black uppercase tracking-wider text-rose-400 flex items-center gap-1.5">
                    <Bell className="w-3.5 h-3.5" /> Posición de Alertas
                  </span>
                  <span className="text-[9px] text-zinc-400 font-medium">No tapa el navbar</span>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  {[
                    { id: 'top-center', label: 'Arriba Centro' },
                    { id: 'top-right', label: 'Arriba Derecha' },
                    { id: 'bottom-center', label: 'Abajo Centro' },
                    { id: 'bottom-right', label: 'Abajo Derecha' },
                  ].map(pos => {
                    const isSelected = customization.toastPosition === pos.id;
                    return (
                      <button
                        key={pos.id}
                        type="button"
                        onClick={() => {
                          updateCustomization({ toastPosition: pos.id as any });
                          dispatchToast(
                            'Ubicación ajustada',
                            `Notificaciones ahora en ${pos.label.toLowerCase()}.`,
                            'info'
                          );
                        }}
                        className={`py-2 px-2.5 rounded-xl text-left text-[11px] font-semibold border transition-all ${
                          isSelected
                            ? 'bg-rose-500/20 border-rose-500 text-white'
                            : 'bg-[#181b26] border-[#292d3f] text-zinc-400 hover:text-white'
                        }`}
                      >
                        {pos.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              <button
                type="button"
                onClick={confirmResetTemplate}
                className="w-full py-2.5 px-3 rounded-xl border border-[#2c3144] bg-[#161822] hover:bg-[#1e2230] text-zinc-300 text-xs font-bold flex items-center justify-center gap-2 transition-colors whitespace-nowrap shrink-0"
              >
                <RotateCcw className="w-3.5 h-3.5 text-amber-400" />
                <span>Restaurar Plantilla Original</span>
              </button>
            </div>
          </div>
        )}
      </div>
    </aside>
    {inspectorMode === 'floating' && selectedBlockInspectorNode}
    </>
  );
};
