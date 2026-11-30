import React from 'react';
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  Check,
  CheckCircle2,
  Info,
  Lightbulb,
} from 'lucide-react';
import type { DocModule } from '../types/docs';
import { DOC_MODULES, DOC_SECTIONS, ONBOARDING_PHASES, getAdjacentModules } from '../data';
import { DocIcon } from './DocIcon';

interface ModuleArticleProps {
  module: DocModule;
  completedSteps: Set<string>;
  onToggleStep: (stepId: string) => void;
  onSelectModule: (moduleId: string) => void;
  getModuleProgress: (moduleId: string) => { done: number; total: number; complete: boolean };
}

export const ModuleArticle: React.FC<ModuleArticleProps> = ({
  module,
  completedSteps,
  onToggleStep,
  onSelectModule,
  getModuleProgress,
}) => {
  const section = DOC_SECTIONS.find((s) => s.id === module.sectionId);
  const { prev, next } = getAdjacentModules(module.id);

  return (
    <article className="DocsArticle">
      <div className="ArticleCrumb">
        <DocIcon name={module.icon} size={16} />
        <span>{section?.title}</span>
      </div>

      <h1 className="ArticleTitle">{module.title}</h1>
      <p className="ArticleSummary">{module.summary}</p>

      <div className="MetaGrid" aria-label="Ficha técnica del módulo">
        <div>
          <div className="MetaCell-label">Ruta en el ERP</div>
          <div className="MetaCell-code">{module.route}</div>
        </div>
        <div>
          <div className="MetaCell-label">Permisos RBAC</div>
          <div className="MetaCell-code">{module.permissions.join(', ')}</div>
        </div>
        <div>
          <div className="MetaCell-label">Dirigido a · Tiempo estimado</div>
          <div className="MetaCell-value tabular">
            {module.audience} · {module.estimatedMinutes} min
          </div>
        </div>
      </div>

      {module.prerequisites && module.prerequisites.length > 0 && (
        <div className="PrereqBar">
          <span>Requisitos previos:</span>
          {module.prerequisites.map((pre) => (
            <button
              key={pre.moduleId}
              type="button"
              className="PrereqLink pressable"
              onClick={() => onSelectModule(pre.moduleId)}
            >
              <span>{pre.label}</span>
              <ArrowRight size={13} strokeWidth={1.5} aria-hidden="true" />
            </button>
          ))}
        </div>
      )}

      {module.id === 'guia-inicio' && (
        <section aria-labelledby="roadmap-heading">
          <h2 id="roadmap-heading" className="SectionHeading">
            Ruta completa por fases
          </h2>
          <div className="RoadmapGrid">
            {ONBOARDING_PHASES.map((phase) => (
              <div key={phase.phase} className="PhaseCard">
                <div className="PhaseCard-top">
                  <span className="PhaseCard-tag tabular">{phase.phase}</span>
                </div>
                <h3 className="PhaseCard-title">{phase.title}</h3>
                <p className="PhaseCard-desc">{phase.description}</p>
                <div className="PhaseCard-links">
                  {phase.moduleIds.map((modId) => {
                    const target = DOC_MODULES.find((m) => m.id === modId);
                    if (!target) return null;
                    const prog = getModuleProgress(modId);
                    return (
                      <button
                        key={modId}
                        type="button"
                        className="PhaseModBtn pressable"
                        onClick={() => onSelectModule(modId)}
                      >
                        <span>{target.shortTitle}</span>
                        <span className="NavItem-meta tabular">
                          {prog.complete ? 'Listo' : `${prog.done}/${prog.total}`}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      <section aria-labelledby="steps-heading">
        <h2 id="steps-heading" className="SectionHeading">
          Pasos de creación y configuración
        </h2>

        <div className="StepsList">
          {module.steps.map((step, index) => {
            const isDone = completedSteps.has(step.id);
            const num = String(index + 1).padStart(2, '0');
            return (
              <section
                key={step.id}
                id={step.id}
                className="StepCard"
                data-completed={isDone}
                aria-labelledby={`${step.id}-title`}
              >
                <div className="StepCard-header">
                  <div className="StepCard-titleGroup">
                    <span className="StepNum tabular" aria-hidden="true">
                      {isDone ? <Check size={15} strokeWidth={2} /> : num}
                    </span>
                    <div>
                      <h3 id={`${step.id}-title`} className="StepCard-title">
                        {step.title}
                      </h3>
                      <span className="StepCard-path">{step.menuPath}</span>
                    </div>
                  </div>
                  <button
                    type="button"
                    className="StepToggleBtn pressable"
                    aria-pressed={isDone}
                    onClick={() => onToggleStep(step.id)}
                  >
                    <Check size={14} strokeWidth={1.75} aria-hidden="true" />
                    <span>{isDone ? 'Completado' : 'Marcar listo'}</span>
                  </button>
                </div>

                <p className="StepCard-summary">{step.summary}</p>

                <ul className="StepDetails">
                  {step.details.map((detail, idx) => (
                    <li key={idx}>{detail}</li>
                  ))}
                </ul>

                {step.fields && step.fields.length > 0 && (
                  <div className="TableWrap">
                    <table className="FieldTable">
                      <thead>
                        <tr>
                          <th scope="col">Campo</th>
                          <th scope="col">Para qué sirve</th>
                          <th scope="col">Ejemplo</th>
                          <th scope="col">Estado</th>
                        </tr>
                      </thead>
                      <tbody>
                        {step.fields.map((row) => (
                          <tr key={row.field}>
                            <td className="FieldTable-name">{row.field}</td>
                            <td>{row.description}</td>
                            <td className="FieldTable-example">{row.example}</td>
                            <td>
                              <span className="ReqText" data-req={row.required}>
                                {row.required ? 'Obligatorio' : 'Opcional'}
                              </span>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}

                {step.callout && (
                  <div className="Callout" data-tone={step.callout.tone}>
                    <span className="Callout-icon" aria-hidden="true">
                      {step.callout.tone === 'important' ? (
                        <AlertCircle size={18} strokeWidth={1.5} />
                      ) : step.callout.tone === 'tip' ? (
                        <Lightbulb size={18} strokeWidth={1.5} />
                      ) : (
                        <Info size={18} strokeWidth={1.5} />
                      )}
                    </span>
                    <div>
                      <div className="Callout-title">{step.callout.title}</div>
                      <p className="Callout-body">{step.callout.body}</p>
                    </div>
                  </div>
                )}
              </section>
            );
          })}
        </div>
      </section>

      <section id="verificacion" aria-labelledby="verify-heading">
        <h2 id="verify-heading" className="SectionHeading">
          Verificación antes de operar
        </h2>
        <ul className="VerifyList">
          {module.verificationChecklist.map((item, idx) => (
            <li key={idx} className="VerifyItem">
              <CheckCircle2 size={16} strokeWidth={1.5} className="VerifyItem-icon" aria-hidden="true" />
              <span>{item}</span>
            </li>
          ))}
        </ul>
      </section>

      {module.faqs.length > 0 && (
        <section id="preguntas-frecuentes" className="FaqAccordion" aria-labelledby="faq-heading">
          <h2 id="faq-heading" className="SectionHeading">
            Preguntas frecuentes
          </h2>
          {module.faqs.map((faq) => (
            <details key={faq.question}>
              <summary>{faq.question}</summary>
              <p className="FaqAnswer">{faq.answer}</p>
            </details>
          ))}
        </section>
      )}

      <nav className="Pager" aria-label="Navegación entre módulos">
        {prev ? (
          <button
            type="button"
            className="PagerBtn pressable"
            onClick={() => onSelectModule(prev.id)}
          >
            <span className="PagerBtn-dir">
              <ArrowLeft size={14} strokeWidth={1.5} aria-hidden="true" />
              Anterior
            </span>
            <span className="PagerBtn-title">{prev.shortTitle}</span>
          </button>
        ) : (
          <div />
        )}

        {next && (
          <button
            type="button"
            className="PagerBtn PagerBtn--next pressable"
            onClick={() => onSelectModule(next.id)}
          >
            <span className="PagerBtn-dir">
              Siguiente
              <ArrowRight size={14} strokeWidth={1.5} aria-hidden="true" />
            </span>
            <span className="PagerBtn-title">{next.shortTitle}</span>
          </button>
        )}
      </nav>
    </article>
  );
};
