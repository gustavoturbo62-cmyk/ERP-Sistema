import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Briefcase,
  Loader2,
  MapPin,
  Search,
  Sparkles,
  Wallet,
  X,
} from 'lucide-react';
import { useHR } from '../../context/HRContext';
import { useSettings } from '../../context/SettingsContext';
import { M3Select } from '../common/M3Select';
import {
  isInitialReconcileCompleted,
  isKeyHydratedFromServer,
} from '../../utils/diskPersistence';
import {
  findJobPostingBySlugOrId,
  getJobPublicPath,
} from '../../utils/jobLinks';
import { UnifiedJobApplicationModal } from './UnifiedJobApplicationModal';

interface JobsLandingViewProps {
  jobSlugOrId?: string | null;
  onNavigate: (path: string) => void;
  onNavigateHome: () => void;
  onNavigateToAdmin: () => void;
}

export const JobsLandingView: React.FC<JobsLandingViewProps> = ({
  jobSlugOrId,
  onNavigate,
  onNavigateHome,
  onNavigateToAdmin,
}) => {
  const { jobPostings } = useHR();
  const { tenants, companyInfo, customization, isAuthenticated } = useSettings();

  const [searchQuery, setSearchQuery] = useState('');
  const [branchFilter, setBranchFilter] = useState<string>('all');
  const [departmentFilter, setDepartmentFilter] = useState<string>('all');
  const [hrHydrated, setHrHydrated] = useState<boolean>(
    () => isKeyHydratedFromServer('gastro_erp_hr_v1') || isInitialReconcileCompleted()
  );

  useEffect(() => {
    if (hrHydrated) return;
    const checkHydrated = () => {
      if (isKeyHydratedFromServer('gastro_erp_hr_v1') || isInitialReconcileCompleted()) {
        setHrHydrated(true);
      }
    };
    window.addEventListener('kh:keys-hydrated', checkHydrated);
    window.addEventListener('kh:initial-reconcile-complete', checkHydrated);
    const fallbackTimer = window.setTimeout(() => setHrHydrated(true), 2500);
    checkHydrated();
    return () => {
      window.removeEventListener('kh:keys-hydrated', checkHydrated);
      window.removeEventListener('kh:initial-reconcile-complete', checkHydrated);
      window.clearTimeout(fallbackTimer);
    };
  }, [hrHydrated]);

  const activePostings = useMemo(
    () => jobPostings.filter(p => p.isActive),
    [jobPostings]
  );

  const departments = useMemo(() => {
    const set = new Set<string>();
    activePostings.forEach(p => {
      const dept = (p.department || '').trim();
      if (dept) set.add(dept);
    });
    return Array.from(set);
  }, [activePostings]);

  const selectedSinglePosting = useMemo(() => {
    if (!jobSlugOrId) return undefined;
    return findJobPostingBySlugOrId(activePostings, jobSlugOrId);
  }, [activePostings, jobSlugOrId]);

  const filteredPostings = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return activePostings.filter(post => {
      if (
        branchFilter !== 'all' &&
        !post.branchIds.includes('all') &&
        !post.branchIds.includes(branchFilter)
      ) {
        return false;
      }
      if (
        departmentFilter !== 'all' &&
        (post.department || '').trim().toLowerCase() !== departmentFilter.toLowerCase()
      ) {
        return false;
      }
      if (!q) return true;
      return (
        post.positionTitle.toLowerCase().includes(q) ||
        post.department.toLowerCase().includes(q) ||
        post.description.toLowerCase().includes(q)
      );
    });
  }, [activePostings, branchFilter, departmentFilter, searchQuery]);

  const resolveBranchNames = (branchIds: string[]) => {
    if (!branchIds || branchIds.length === 0 || branchIds.includes('all')) {
      return ['Todas las sedes'];
    }
    const names = branchIds
      .map(id => tenants.find(t => t.id === id)?.name.replace('Gastro - ', ''))
      .filter((n): n is string => Boolean(n));
    return names.length > 0 ? names : ['Sedes disponibles'];
  };

  const primaryColor = customization.primaryColor || '#e11d48';
  const logoUrl =
    customization.storeHeaderLogo || customization.logoLight || customization.logoDark;

  return (
    <div className="min-h-screen bg-[#f5f6fa] dark:bg-[#0d0f14] text-zinc-900 dark:text-zinc-100 flex flex-col">
      {/* Material Design 3 Top App Bar */}
      <header className="sticky top-0 z-40 border-b border-zinc-200/70 dark:border-zinc-800/80 bg-white/90 dark:bg-[#13161e]/90 backdrop-blur-xl">
        <div className="max-w-5xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={onNavigateHome}
              className="flex items-center gap-2.5 text-left shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500/40 rounded-xl"
            >
              {logoUrl ? (
                <img
                  src={logoUrl}
                  alt={companyInfo.commercialName}
                  className="h-9 w-auto max-w-[150px] object-contain"
                />
              ) : (
                <span className="text-sm font-black tracking-tight">
                  {companyInfo.commercialName}
                </span>
              )}
            </button>

            <span className="hidden sm:inline-flex items-center gap-1.5 h-8 px-3.5 rounded-full text-xs font-semibold bg-emerald-500/12 text-emerald-800 dark:text-emerald-300 border border-emerald-500/20">
              <Briefcase className="w-3.5 h-3.5" />
              Bolsa de Trabajo
            </span>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {jobSlugOrId && (
              <button
                type="button"
                onClick={() => onNavigate('/trabaja')}
                className="h-10 px-4 rounded-full bg-zinc-100/90 dark:bg-zinc-800/80 hover:bg-zinc-200/80 dark:hover:bg-zinc-800 text-xs font-semibold text-zinc-800 dark:text-zinc-100 inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0"
              >
                <Briefcase className="w-3.5 h-3.5" />
                <span>Todos los Puestos</span>
              </button>
            )}

            <button
              type="button"
              onClick={onNavigateHome}
              className="h-10 px-4 rounded-full border border-zinc-200/90 dark:border-zinc-700/80 bg-white dark:bg-zinc-900/70 hover:bg-zinc-100 dark:hover:bg-zinc-800 text-xs font-semibold text-zinc-800 dark:text-zinc-100 inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>Tienda</span>
            </button>

            {isAuthenticated && (
              <button
                type="button"
                onClick={onNavigateToAdmin}
                className="hidden md:inline-flex items-center h-10 px-4 rounded-full bg-zinc-900 dark:bg-zinc-100 text-white dark:text-zinc-950 text-xs font-bold hover:opacity-90 transition-opacity whitespace-nowrap shrink-0"
              >
                Panel ERP
              </button>
            )}
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="flex-1 max-w-5xl w-full mx-auto px-4 sm:px-6 py-7 sm:py-10 space-y-6">
        {!hrHydrated && !selectedSinglePosting ? (
          <div className="rounded-[32px] bg-white dark:bg-[#161922] border border-zinc-200/80 dark:border-zinc-800/80 p-12 text-center space-y-3 max-w-lg mx-auto shadow-xs">
            <div className="h-12 w-12 rounded-2xl bg-emerald-500/12 text-emerald-600 dark:text-emerald-400 mx-auto flex items-center justify-center">
              <Loader2 className="w-6 h-6 animate-spin" />
            </div>
            <p className="text-sm font-bold text-zinc-900 dark:text-white">
              Cargando puestos disponibles...
            </p>
            <p className="text-xs text-zinc-500 dark:text-zinc-400">
              Sincronizando la bolsa de trabajo actualizada de {companyInfo.commercialName}.
            </p>
          </div>
        ) : jobSlugOrId ? (
          /* ==================== VISTA DE PUESTO INDIVIDUAL (/trabaja/:slug) — M3 ==================== */
          selectedSinglePosting ? (
            <div className="space-y-6">
              <button
                type="button"
                onClick={() => onNavigate('/trabaja')}
                className="inline-flex items-center gap-2 h-9 px-4 rounded-full bg-white dark:bg-[#161922] border border-zinc-200/80 dark:border-zinc-800 text-xs font-semibold text-zinc-700 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800/80 transition-colors shadow-2xs"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                <span>Volver a todos los puestos ({activePostings.length})</span>
              </button>

              {/* M3 Expressive Hero Card */}
              <section className="rounded-[32px] bg-white dark:bg-[#161922] border border-zinc-200/80 dark:border-zinc-800/80 shadow-xs overflow-hidden">
                <div className="p-6 sm:p-8 space-y-5">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="inline-flex items-center h-8 px-3.5 rounded-full text-xs font-bold uppercase tracking-wide bg-emerald-500/12 text-emerald-800 dark:text-emerald-300">
                      {selectedSinglePosting.department || 'Operaciones'}
                    </span>
                    <span className="inline-flex items-center h-8 px-3.5 rounded-full text-xs font-semibold bg-zinc-100 dark:bg-zinc-800/90 text-zinc-700 dark:text-zinc-300">
                      {selectedSinglePosting.modality}
                    </span>
                    {selectedSinglePosting.salaryRange && (
                      <span className="inline-flex items-center gap-1.5 h-8 px-3.5 rounded-full text-xs font-bold bg-amber-500/12 text-amber-800 dark:text-amber-300">
                        <Wallet className="w-3.5 h-3.5" />
                        {selectedSinglePosting.salaryRange}
                      </span>
                    )}
                  </div>

                  <div className="space-y-2">
                    <h1 className="text-2xl sm:text-4xl font-extrabold tracking-tight text-zinc-950 dark:text-white">
                      {selectedSinglePosting.positionTitle}
                    </h1>
                    <p className="text-sm sm:text-base text-zinc-600 dark:text-zinc-400 leading-relaxed max-w-3xl">
                      {selectedSinglePosting.description}
                    </p>
                  </div>

                  <div className="pt-1 flex flex-wrap items-center gap-2">
                    <span className="text-xs font-semibold text-zinc-500 dark:text-zinc-400 inline-flex items-center gap-1.5 mr-1">
                      <MapPin className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                      Sedes:
                    </span>
                    {resolveBranchNames(selectedSinglePosting.branchIds).map(name => (
                      <span
                        key={name}
                        className="inline-flex items-center h-8 px-3.5 rounded-full text-xs font-semibold bg-zinc-100/90 dark:bg-zinc-800/80 text-zinc-800 dark:text-zinc-200"
                      >
                        {name}
                      </span>
                    ))}
                  </div>
                </div>
              </section>

              {/* Inline M3 Application Form */}
              <UnifiedJobApplicationModal
                mode="inline"
                hidePositionSelector
                isOpen={true}
                initialPostingId={selectedSinglePosting.id}
                onClose={() => onNavigate('/trabaja')}
              />
            </div>
          ) : (
            <div className="rounded-[32px] bg-white dark:bg-[#161922] border border-zinc-200/80 dark:border-zinc-800 p-10 text-center space-y-4 max-w-lg mx-auto shadow-xs">
              <div className="h-14 w-14 rounded-2xl bg-zinc-100 dark:bg-zinc-800 mx-auto flex items-center justify-center text-zinc-400">
                <Briefcase className="w-7 h-7" />
              </div>
              <div className="space-y-1">
                <h1 className="text-lg font-extrabold text-zinc-950 dark:text-white">
                  Vacante no encontrada o cerrada
                </h1>
                <p className="text-xs sm:text-sm text-zinc-500 dark:text-zinc-400">
                  Es posible que esta convocatoria ya haya cerrado o el enlace haya cambiado.
                </p>
              </div>
              <button
                type="button"
                onClick={() => onNavigate('/trabaja')}
                style={{ backgroundColor: primaryColor }}
                className="h-11 px-6 rounded-full text-xs font-bold text-white inline-flex items-center gap-2 whitespace-nowrap shrink-0 shadow-sm hover:opacity-95 transition-opacity"
              >
                <span>Ver todos los puestos disponibles</span>
                <ArrowRight className="w-4 h-4" />
              </button>
            </div>
          )
        ) : (
          /* ==================== LANDING SPA DE TODOS LOS PUESTOS (/trabaja) — M3 ==================== */
          <>
            <section className="rounded-[32px] bg-white dark:bg-[#161922] border border-zinc-200/80 dark:border-zinc-800/80 p-6 sm:p-8 shadow-xs space-y-6">
              <div className="space-y-3 max-w-2xl">
                <span className="inline-flex items-center gap-2 h-8 px-3.5 rounded-full text-xs font-bold uppercase tracking-wider bg-emerald-500/12 text-emerald-800 dark:text-emerald-300">
                  <Sparkles className="w-3.5 h-3.5" />
                  Convocatoria Abierta · {activePostings.length}{' '}
                  {activePostings.length === 1 ? 'puesto activo' : 'puestos activos'}
                </span>
                <h1 className="text-3xl sm:text-4xl font-extrabold tracking-tight text-zinc-950 dark:text-white leading-tight">
                  ¡Trabaja con Nosotros en {companyInfo.commercialName}!
                </h1>
                <p className="text-sm sm:text-base text-zinc-600 dark:text-zinc-400 leading-relaxed">
                  Explora nuestras vacantes disponibles e ingresa al puesto de tu interés para completar tu postulación en línea.
                </p>
              </div>

              {/* M3 Search Bar + M3 Select + Department Filter Chips */}
              {activePostings.length > 0 && (
                <div className="space-y-3 pt-4 border-t border-zinc-200/70 dark:border-zinc-800/80">
                  <div className="flex flex-col sm:flex-row gap-3">
                    <div className="relative flex-1">
                      <Search className="w-4 h-4 text-zinc-500 dark:text-zinc-400 absolute left-4 top-1/2 -translate-y-1/2 pointer-events-none" />
                      <input
                        type="search"
                        value={searchQuery}
                        onChange={e => setSearchQuery(e.target.value)}
                        placeholder="Buscar por puesto, área o palabras clave..."
                        className="w-full h-12 pl-11 pr-10 rounded-full bg-zinc-100/90 dark:bg-[#11131a] border border-transparent focus:border-emerald-500/60 focus:bg-white dark:focus:bg-[#1a1d27] focus:ring-2 focus:ring-emerald-500/20 text-sm text-zinc-900 dark:text-white placeholder:text-zinc-500 focus:outline-none transition-all"
                      />
                      {searchQuery && (
                        <button
                          type="button"
                          onClick={() => setSearchQuery('')}
                          aria-label="Limpiar búsqueda"
                          className="absolute right-3.5 top-1/2 -translate-y-1/2 p-1 rounded-full text-zinc-400 hover:text-zinc-700 dark:hover:text-zinc-200"
                        >
                          <X className="w-4 h-4" />
                        </button>
                      )}
                    </div>

                    <div className="sm:w-64">
                      <M3Select
                        ariaLabel="Filtrar por sede"
                        title="Filtrar por sede"
                        value={branchFilter}
                        onChange={val => setBranchFilter(val)}
                        fullWidth
                        options={[
                          { value: 'all', label: 'Todas las sedes' },
                          ...tenants.map(t => ({
                            value: t.id,
                            label: t.name.replace('Gastro - ', ''),
                          })),
                        ]}
                        triggerClassName="w-full h-12 px-4 rounded-full bg-zinc-100/90 dark:bg-[#11131a] border border-zinc-200/80 dark:border-zinc-800 text-sm font-semibold text-zinc-800 dark:text-zinc-100 hover:border-emerald-500/40"
                      />
                    </div>
                  </div>

                  {/* M3 Department Filter Chips */}
                  {departments.length > 1 && (
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() => setDepartmentFilter('all')}
                        className={`h-8 px-3.5 rounded-full text-xs font-semibold transition-all border ${
                          departmentFilter === 'all'
                            ? 'bg-emerald-500/15 text-emerald-800 dark:text-emerald-300 border-emerald-500/35'
                            : 'bg-zinc-100/80 dark:bg-zinc-800/70 text-zinc-600 dark:text-zinc-300 border-transparent hover:bg-zinc-200/70 dark:hover:bg-zinc-800'
                        }`}
                      >
                        Todas las áreas ({activePostings.length})
                      </button>
                      {departments.map(dept => {
                        const active = departmentFilter.toLowerCase() === dept.toLowerCase();
                        return (
                          <button
                            key={dept}
                            type="button"
                            onClick={() => setDepartmentFilter(dept)}
                            className={`h-8 px-3.5 rounded-full text-xs font-semibold transition-all border ${
                              active
                                ? 'bg-emerald-500/15 text-emerald-800 dark:text-emerald-300 border-emerald-500/35'
                                : 'bg-zinc-100/80 dark:bg-zinc-800/70 text-zinc-600 dark:text-zinc-300 border-transparent hover:bg-zinc-200/70 dark:hover:bg-zinc-800'
                            }`}
                          >
                            {dept}
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}
            </section>

            {filteredPostings.length === 0 ? (
              <div className="rounded-[32px] bg-white dark:bg-[#161922] border border-zinc-200/80 dark:border-zinc-800 p-12 text-center space-y-2 shadow-xs">
                <div className="h-14 w-14 rounded-2xl bg-zinc-100 dark:bg-zinc-800 mx-auto flex items-center justify-center text-zinc-400">
                  <Briefcase className="w-7 h-7" />
                </div>
                <p className="text-sm font-bold text-zinc-900 dark:text-white pt-1">
                  {activePostings.length === 0
                    ? 'No hay convocatorias activas en este momento'
                    : 'No encontramos puestos con ese filtro'}
                </p>
                <p className="text-xs text-zinc-500 dark:text-zinc-400">
                  {activePostings.length === 0
                    ? 'Vuelve pronto para conocer nuevas oportunidades en nuestras sedes.'
                    : 'Prueba limpiando la búsqueda o eligiendo otra sede o área.'}
                </p>
              </div>
            ) : (
              <section className="grid grid-cols-1 md:grid-cols-2 gap-4 sm:gap-5">
                {filteredPostings.map(post => {
                  const branchNames = resolveBranchNames(post.branchIds);
                  return (
                    <article
                      key={post.id}
                      className="group rounded-[28px] bg-white dark:bg-[#161922] border border-zinc-200/80 dark:border-zinc-800/80 p-6 flex flex-col justify-between gap-5 hover:border-zinc-300 dark:hover:border-zinc-700 hover:shadow-md transition-all"
                    >
                      <div className="space-y-3.5">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="inline-flex items-center h-7 px-3 rounded-full text-[11px] font-bold uppercase tracking-wider bg-emerald-500/12 text-emerald-800 dark:text-emerald-300">
                            {post.department || 'Operaciones'}
                          </span>
                          <span className="inline-flex items-center h-7 px-3 rounded-full text-[11px] font-semibold bg-zinc-100 dark:bg-zinc-800/90 text-zinc-600 dark:text-zinc-300">
                            {post.modality}
                          </span>
                        </div>

                        <div>
                          <button
                            type="button"
                            onClick={() => onNavigate(getJobPublicPath(post))}
                            className="text-left focus-visible:outline-none"
                          >
                            <h2 className="text-xl font-extrabold tracking-tight text-zinc-950 dark:text-white group-hover:text-emerald-700 dark:group-hover:text-emerald-400 transition-colors">
                              {post.positionTitle}
                            </h2>
                          </button>
                          <p className="text-xs sm:text-sm text-zinc-600 dark:text-zinc-400 mt-1.5 line-clamp-2 leading-relaxed">
                            {post.description}
                          </p>
                        </div>

                        <div className="flex flex-wrap items-center gap-2 pt-1">
                          {post.salaryRange && (
                            <span className="inline-flex items-center gap-1.5 h-8 px-3 rounded-full text-xs font-bold bg-amber-500/12 text-amber-800 dark:text-amber-300">
                              <Wallet className="w-3.5 h-3.5" />
                              {post.salaryRange}
                            </span>
                          )}
                          <span className="inline-flex items-center gap-1.5 h-8 px-3 rounded-full text-xs font-medium bg-zinc-100/90 dark:bg-zinc-800/80 text-zinc-700 dark:text-zinc-300">
                            <MapPin className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                            {branchNames.join(', ')}
                          </span>
                        </div>
                      </div>

                      <div className="pt-4 border-t border-zinc-100 dark:border-zinc-800/80 flex items-center justify-end">
                        <button
                          type="button"
                          onClick={() => onNavigate(getJobPublicPath(post))}
                          style={{ backgroundColor: primaryColor }}
                          className="h-11 px-5 rounded-full text-xs font-bold text-white shadow-sm hover:opacity-95 active:scale-[0.98] transition-all inline-flex items-center gap-2 whitespace-nowrap shrink-0"
                        >
                          <span>Ver Puesto y Postular</span>
                          <ArrowRight className="w-4 h-4" />
                        </button>
                      </div>
                    </article>
                  );
                })}
              </section>
            )}
          </>
        )}
      </main>
    </div>
  );
};
