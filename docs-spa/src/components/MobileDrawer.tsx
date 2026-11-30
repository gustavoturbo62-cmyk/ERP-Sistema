import React, { useEffect, useRef, useCallback } from 'react';
import { X } from 'lucide-react';
import { SidebarNav } from './SidebarNav';

interface MobileDrawerProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  activeModuleId: string;
  onSelectModule: (moduleId: string) => void;
  completedCount: number;
  totalSteps: number;
  getModuleProgress: (moduleId: string) => { done: number; total: number; complete: boolean };
}

export const MobileDrawer: React.FC<MobileDrawerProps> = ({
  open,
  onOpenChange,
  activeModuleId,
  onSelectModule,
  completedCount,
  totalSteps,
  getModuleProgress,
}) => {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const scrollerRef = useRef<HTMLDivElement>(null);
  const sheetRef = useRef<HTMLElement>(null);

  const slideClose = useCallback(() => {
    const scroller = scrollerRef.current;
    if (!scroller) return;
    scroller.scrollTo({ left: scroller.offsetWidth, behavior: 'auto' });
  }, []);

  useEffect(() => {
    const dialog = dialogRef.current;
    const scroller = scrollerRef.current;
    const sheet = sheetRef.current;
    if (!dialog || !scroller || !sheet) return;

    const visibleThreshold = 1 / Math.max(window.innerWidth, 320);

    const observer = new IntersectionObserver(
      (entries) => {
        const entry = entries.at(-1);
        if (!entry) return;
        if (entry.intersectionRatio < visibleThreshold && dialog.open) {
          dialog.close();
          onOpenChange(false);
        }
      },
      { root: dialog, threshold: [visibleThreshold, 1] }
    );
    observer.observe(sheet);

    const handleScrollFallback = () => {
      const width = sheet.offsetWidth || 1;
      const ratio = Math.max(0, Math.min(1, 1 - scroller.scrollLeft / width));
      dialog.style.setProperty('--drawer-backdrop', String(ratio));
    };

    const supportsScrollTimeline =
      typeof CSS !== 'undefined' && CSS.supports('animation-timeline: scroll()');
    if (!supportsScrollTimeline) {
      scroller.addEventListener('scroll', handleScrollFallback, { passive: true });
    }

    const handleCancel = (event: Event) => {
      if (event.cancelable) {
        event.preventDefault();
        slideClose();
      }
    };

    dialog.addEventListener('cancel', handleCancel);

    return () => {
      observer.disconnect();
      if (!supportsScrollTimeline) {
        scroller.removeEventListener('scroll', handleScrollFallback);
      }
      dialog.removeEventListener('cancel', handleCancel);
    };
  }, [onOpenChange, slideClose]);

  useEffect(() => {
    const dialog = dialogRef.current;
    const scroller = scrollerRef.current;
    if (!dialog || !scroller) return;

    if (open && !dialog.open) {
      const openAnimated = async () => {
        dialog.showModal();
        if (typeof CSS === 'undefined' || !CSS.supports('scroll-initial-target', 'nearest')) {
          scroller.scrollTo({ left: scroller.offsetWidth, behavior: 'instant' });
          await new Promise<void>((resolve) =>
            requestAnimationFrame(() => requestAnimationFrame(() => resolve()))
          );
        }
        scroller.scrollTo({ left: 0, behavior: 'auto' });
      };
      void openAnimated();
    } else if (!open && dialog.open) {
      slideClose();
    }
  }, [open, slideClose]);

  const handleSelect = (moduleId: string) => {
    onSelectModule(moduleId);
    slideClose();
  };

  return (
    <dialog
      ref={dialogRef}
      id="mobile-docs-drawer"
      className="MobileDrawer"
      aria-label="Navegación de módulos"
      onClick={(e) => {
        if (sheetRef.current && !sheetRef.current.contains(e.target as Node)) {
          slideClose();
        }
      }}
    >
      <div ref={scrollerRef} className="MobileDrawer-scroller">
        <aside ref={sheetRef} className="MobileDrawer-sheet">
          <div className="MobileDrawer-header">
            <span className="BrandMark-name">Módulos del ERP</span>
            <button
              type="button"
              className="IconBtn pressable"
              aria-label="Cerrar menú"
              autoFocus
              onClick={slideClose}
            >
              <X size={18} strokeWidth={1.5} aria-hidden="true" />
            </button>
          </div>
          <div className="MobileDrawer-body">
            <SidebarNav
              activeModuleId={activeModuleId}
              onSelectModule={handleSelect}
              completedCount={completedCount}
              totalSteps={totalSteps}
              getModuleProgress={getModuleProgress}
            />
          </div>
        </aside>
      </div>
    </dialog>
  );
};
