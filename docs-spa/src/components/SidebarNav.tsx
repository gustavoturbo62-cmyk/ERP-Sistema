import React from 'react';
import { Check } from 'lucide-react';
import { DOC_MODULES, DOC_SECTIONS } from '../data';
import { DocIcon } from './DocIcon';

interface SidebarNavProps {
  activeModuleId: string;
  onSelectModule: (moduleId: string) => void;
  completedCount: number;
  totalSteps: number;
  getModuleProgress: (moduleId: string) => { done: number; total: number; complete: boolean };
}

export const SidebarNav: React.FC<SidebarNavProps> = ({
  activeModuleId,
  onSelectModule,
  completedCount,
  totalSteps,
  getModuleProgress,
}) => {
  const ratio = totalSteps > 0 ? completedCount / totalSteps : 0;

  return (
    <nav aria-label="Módulos del ERP">
      <div className="ProgressBox">
        <div className="ProgressBox-row">
          <span className="ProgressBox-label">Avance de configuración</span>
          <span className="ProgressBox-count tabular">
            {completedCount}/{totalSteps}
          </span>
        </div>
        <div
          className="ProgressBar"
          role="progressbar"
          aria-valuenow={completedCount}
          aria-valuemin={0}
          aria-valuemax={totalSteps}
          aria-label="Pasos de configuración completados"
        >
          <div
            className="ProgressBar-fill"
            style={{ transform: `scaleX(${ratio})` }}
          />
        </div>
      </div>

      {DOC_SECTIONS.map((section) => {
        const items = DOC_MODULES.filter((m) => m.sectionId === section.id);
        return (
          <div key={section.id} className="NavSection">
            <h2 className="NavSection-title">{section.title}</h2>
            <ul className="NavList">
              {items.map((mod) => {
                const isActive = mod.id === activeModuleId;
                const progress = getModuleProgress(mod.id);
                return (
                  <li key={mod.id}>
                    <button
                      type="button"
                      className="NavItem pressable"
                      aria-current={isActive ? 'page' : undefined}
                      onClick={() => onSelectModule(mod.id)}
                    >
                      <span className="NavItem-icon">
                        <DocIcon name={mod.icon} size={16} />
                      </span>
                      <span className="NavItem-label">{mod.shortTitle}</span>
                      {progress.complete ? (
                        <span className="NavItem-doneDot" aria-label="Completado">
                          <Check size={14} strokeWidth={2} aria-hidden="true" />
                        </span>
                      ) : progress.done > 0 ? (
                        <span className="NavItem-meta tabular">
                          {progress.done}/{progress.total}
                        </span>
                      ) : null}
                    </button>
                  </li>
                );
              })}
            </ul>
          </div>
        );
      })}
    </nav>
  );
};
