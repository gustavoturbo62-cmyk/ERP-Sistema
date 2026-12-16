import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  GripHorizontal,
  X,
  Minus,
  Maximize2,
  PanelLeft,
  Undo2,
  Redo2,
  Eye,
  EyeOff,
  Copy,
  ClipboardPaste,
  SlidersHorizontal,
  Palette,
  Sparkles,
  ChevronLeft,
  MoveUpRight,
} from 'lucide-react';

export type InspectorTab = 'main' | 'style' | 'advanced';
export type InspectorMode = 'floating' | 'docked';

const POS_STORAGE_KEY = 'kh_builder_inspector_pos_v1';
const CARD_WIDTH = 388;

interface InspectorPosition {
  x: number;
  y: number;
}

function clampPosition(pos: InspectorPosition, cardWidth = CARD_WIDTH): InspectorPosition {
  if (typeof window === 'undefined') return pos;
  const maxX = Math.max(12, window.innerWidth - cardWidth - 12);
  const maxY = Math.max(12, window.innerHeight - 64);
  return {
    x: Math.min(Math.max(12, pos.x), maxX),
    y: Math.min(Math.max(12, pos.y), maxY),
  };
}

function loadInitialPosition(): InspectorPosition {
  if (typeof window === 'undefined') return { x: 400, y: 76 };
  try {
    const raw = localStorage.getItem(POS_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<InspectorPosition>;
      if (typeof parsed.x === 'number' && typeof parsed.y === 'number') {
        return clampPosition({ x: parsed.x, y: parsed.y });
      }
    }
  } catch {
    // ignore storage errors
  }
  return clampPosition({
    x: window.innerWidth - CARD_WIDTH - 24,
    y: 76,
  });
}

export const InspectorTabsBar: React.FC<{
  activeTab: InspectorTab;
  onChangeTab: (tab: InspectorTab) => void;
}> = ({ activeTab, onChangeTab }) => {
  const tabs: { id: InspectorTab; label: string; icon: React.ReactNode }[] = [
    { id: 'main', label: 'Principal', icon: <SlidersHorizontal className="w-3.5 h-3.5" /> },
    { id: 'style', label: 'Estilo', icon: <Palette className="w-3.5 h-3.5" /> },
    { id: 'advanced', label: 'Avanzado', icon: <Sparkles className="w-3.5 h-3.5" /> },
  ];

  return (
    <div className="px-3.5 py-2.5 bg-[#1D1B20] border-b border-[#49454F]/70">
      <div
        role="tablist"
        aria-label="Secciones del inspector de widget"
        className="grid grid-cols-3 gap-1 p-1 rounded-full bg-[#2B2930] border border-[#49454F]"
      >
        {tabs.map(tab => {
          const isActive = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={isActive}
              onClick={() => onChangeTab(tab.id)}
              className={`py-2 px-2.5 rounded-full text-[11px] font-semibold tracking-wide flex items-center justify-center gap-1.5 transition-all whitespace-nowrap ${
                isActive
                  ? 'bg-[#7B2840] text-[#FFD9DF] shadow-sm'
                  : 'text-[#CAC4D0] hover:text-[#E6E0E9] hover:bg-[#36343B]'
              }`}
            >
              {tab.icon}
              <span>{tab.label}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
};

export interface WidgetInspectorShellProps {
  mode: InspectorMode;
  onToggleMode: () => void;
  title: string;
  icon: React.ReactNode;
  activeTab: InspectorTab;
  onChangeTab: (tab: InspectorTab) => void;
  onClose: () => void;
  canUndo: boolean;
  canRedo: boolean;
  onUndo: () => void;
  onRedo: () => void;
  isHidden: boolean;
  onToggleVisibility: () => void;
  onCopyStyles: () => void;
  hasCopiedStyle: boolean;
  onPasteStyles: () => void;
  children: React.ReactNode;
}

export const WidgetInspectorShell: React.FC<WidgetInspectorShellProps> = ({
  mode,
  onToggleMode,
  title,
  icon,
  activeTab,
  onChangeTab,
  onClose,
  canUndo,
  canRedo,
  onUndo,
  onRedo,
  isHidden,
  onToggleVisibility,
  onCopyStyles,
  hasCopiedStyle,
  onPasteStyles,
  children,
}) => {
  const [position, setPosition] = useState<InspectorPosition>(loadInitialPosition);
  const [isMinimized, setIsMinimized] = useState(false);
  const [isDragging, setIsDragging] = useState(false);
  const dragOffsetRef = useRef<{ dx: number; dy: number }>({ dx: 0, dy: 0 });
  const cardRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (mode !== 'floating') return;
    const handleResize = () => {
      const width = cardRef.current?.offsetWidth || CARD_WIDTH;
      setPosition(prev => clampPosition(prev, width));
    };
    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, [mode]);

  useEffect(() => {
    if (mode !== 'floating') return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      if (document.querySelector('dialog[open]')) return;
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT')
      ) {
        target.blur();
        return;
      }
      onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [mode, onClose]);

  const handleHeaderPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (mode !== 'floating') return;
    if ((e.target as HTMLElement).closest('button')) return;
    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    dragOffsetRef.current = {
      dx: e.clientX - position.x,
      dy: e.clientY - position.y,
    };
    setIsDragging(true);
  };

  const handleHeaderPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!isDragging || mode !== 'floating') return;
    const width = cardRef.current?.offsetWidth || CARD_WIDTH;
    const next = clampPosition(
      {
        x: e.clientX - dragOffsetRef.current.dx,
        y: e.clientY - dragOffsetRef.current.dy,
      },
      width
    );
    setPosition(next);
  };

  const handleHeaderPointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!isDragging) return;
    try {
      e.currentTarget.releasePointerCapture(e.pointerId);
    } catch {
      // ignore if already released
    }
    setIsDragging(false);
    try {
      localStorage.setItem(POS_STORAGE_KEY, JSON.stringify(position));
    } catch {
      // ignore storage errors
    }
  };

  const quickToolbar = (
    <div className="flex items-center justify-between gap-2 px-3.5 py-2 border-b border-[#49454F]/60 bg-[#211F26]">
      <div className="flex items-center gap-0.5">
        <button
          type="button"
          disabled={!canUndo}
          onClick={onUndo}
          title="Deshacer (Ctrl+Z)"
          className="bm3-icon-btn"
        >
          <Undo2 className="w-3.5 h-3.5" />
        </button>
        <button
          type="button"
          disabled={!canRedo}
          onClick={onRedo}
          title="Rehacer (Ctrl+Y)"
          className="bm3-icon-btn"
        >
          <Redo2 className="w-3.5 h-3.5" />
        </button>
      </div>

      <div className="flex items-center gap-1.5">
        <button
          type="button"
          onClick={onToggleVisibility}
          title={isHidden ? 'Mostrar bloque' : 'Ocultar bloque temporalmente'}
          className={`h-8 px-3 rounded-full text-[11px] font-semibold flex items-center gap-1.5 border transition-colors ${
            isHidden
              ? 'bg-[#4E3B16] border-[#E0B64C]/50 text-[#FFE08C]'
              : 'bg-[#2B2930] border-[#49454F] text-[#E6E0E9] hover:bg-[#36343B]'
          }`}
        >
          {isHidden ? <Eye className="w-3.5 h-3.5" /> : <EyeOff className="w-3.5 h-3.5" />}
          <span>{isHidden ? 'Mostrar' : 'Ocultar'}</span>
        </button>

        <button
          type="button"
          onClick={onCopyStyles}
          title="Copiar estilos del bloque"
          className="bm3-icon-btn bg-[#2B2930] border border-[#49454F]"
        >
          <Copy className="w-3.5 h-3.5" />
        </button>

        {hasCopiedStyle && (
          <button
            type="button"
            onClick={onPasteStyles}
            title="Pegar estilos copiados"
            className="h-8 px-3 rounded-full bg-[#1F4F3C] hover:bg-[#27634C] border border-[#A6F2D1]/30 text-[#C2FBE1] text-[11px] font-semibold flex items-center gap-1.5 transition-colors"
          >
            <ClipboardPaste className="w-3.5 h-3.5" />
            <span>Pegar</span>
          </button>
        )}
      </div>
    </div>
  );

  // ==================== DOCKED MODE (M3 SIDEBAR) ====================
  if (mode === 'docked') {
    return (
      <aside className="builder-m3-scope bm3-sidebar w-full lg:w-[368px] xl:w-[388px] shrink-0 flex flex-col h-full select-none">
        <div className="px-3.5 py-3 border-b border-[#49454F]/70 bg-[#211F26] flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5 min-w-0">
            <button
              type="button"
              onClick={onClose}
              title="Volver a Capas y Widgets"
              className="bm3-icon-btn bg-[#2B2930] border border-[#49454F] shrink-0"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <div className="min-w-0">
              <span className="block text-[10px] font-semibold uppercase tracking-[0.08em] text-[#FFB2BE] leading-none mb-1">
                Inspector de Widget
              </span>
              <div className="flex items-center gap-1.5">
                {icon}
                <h3 className="text-sm font-bold text-[#E6E0E9] truncate">{title}</h3>
              </div>
            </div>
          </div>

          <div className="flex items-center gap-1 shrink-0">
            <button
              type="button"
              onClick={onToggleMode}
              title="Desacoplar a tarjeta flotante movible"
              className="bm3-icon-btn bg-[#2B2930] border border-[#49454F]"
            >
              <MoveUpRight className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={onClose}
              title="Cerrar configuración de bloque"
              className="bm3-icon-btn"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {quickToolbar}
        <InspectorTabsBar activeTab={activeTab} onChangeTab={onChangeTab} />

        <div className="flex-1 overflow-y-auto p-4 space-y-5 bg-[#1D1B20] custom-scrollbar">
          {children}
        </div>
      </aside>
    );
  }

  // ==================== FLOATING DRAGGABLE CARD MODE (100% OPAQUE M3) ====================
  const floatingCard = (
    <div
      ref={cardRef}
      onClick={e => e.stopPropagation()}
      onMouseDown={e => e.stopPropagation()}
      style={{
        left: `${position.x}px`,
        top: `${position.y}px`,
        width: `${CARD_WIDTH}px`,
        backgroundColor: '#1D1B20',
      }}
      className={`builder-m3-scope bm3-floating-sheet fixed z-[85] max-w-[calc(100vw-24px)] flex flex-col select-none ${
        isDragging ? 'is-dragging' : ''
      }`}
    >
      {/* M3 Draggable Top App Bar */}
      <div
        onPointerDown={handleHeaderPointerDown}
        onPointerMove={handleHeaderPointerMove}
        onPointerUp={handleHeaderPointerUp}
        onPointerCancel={handleHeaderPointerUp}
        className={`px-4 py-3 bg-[#2B2930] border-b border-[#49454F]/70 flex items-center justify-between gap-2 touch-none ${
          isDragging ? 'cursor-grabbing' : 'cursor-grab'
        }`}
      >
        <div className="flex items-center gap-2.5 min-w-0">
          <GripHorizontal className="w-4 h-4 text-[#938F99] shrink-0" />
          <div className="min-w-0">
            <span className="block text-[10px] font-semibold uppercase tracking-[0.08em] text-[#FFB2BE] leading-none mb-0.5">
              Widget · Flotante
            </span>
            <div className="flex items-center gap-1.5">
              {icon}
              <h3 className="text-sm font-bold text-[#E6E0E9] truncate">{title}</h3>
            </div>
          </div>
        </div>

        <div className="flex items-center gap-0.5 shrink-0">
          <button
            type="button"
            onClick={onToggleMode}
            title="Acoplar al panel lateral"
            className="bm3-icon-btn"
          >
            <PanelLeft className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() => setIsMinimized(v => !v)}
            title={isMinimized ? 'Expandir tarjeta' : 'Minimizar tarjeta'}
            className="bm3-icon-btn"
          >
            {isMinimized ? <Maximize2 className="w-3.5 h-3.5" /> : <Minus className="w-4 h-4" />}
          </button>
          <button
            type="button"
            onClick={onClose}
            title="Cerrar configuración (Esc)"
            className="bm3-icon-btn"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>

      {!isMinimized && (
        <>
          {quickToolbar}
          <InspectorTabsBar activeTab={activeTab} onChangeTab={onChangeTab} />
          <div
            style={{ backgroundColor: '#1D1B20' }}
            className="max-h-[min(68vh,560px)] overflow-y-auto p-4 space-y-5 custom-scrollbar"
          >
            {children}
          </div>
        </>
      )}
    </div>
  );

  if (typeof document === 'undefined') return null;
  return createPortal(floatingCard, document.body);
};
