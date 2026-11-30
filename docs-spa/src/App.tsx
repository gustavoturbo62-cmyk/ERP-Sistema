import { useEffect, useMemo, useState, useCallback } from 'react';
import { Menu, Moon, Pizza, Search, Sun } from 'lucide-react';
import { getModuleById } from './data';
import { useColorScheme } from './hooks/useColorScheme';
import { useDocProgress } from './hooks/useDocProgress';
import { SidebarNav } from './components/SidebarNav';
import { MobileDrawer } from './components/MobileDrawer';
import { SearchDialog } from './components/SearchDialog';
import { ModuleArticle } from './components/ModuleArticle';

function parseHash(): { moduleId: string; stepId?: string } {
  const raw = window.location.hash.replace(/^#\/?/, '');
  if (!raw) return { moduleId: 'guia-inicio' };
  const [modPart, stepPart] = raw.split('#');
  return {
    moduleId: modPart || 'guia-inicio',
    stepId: stepPart || undefined,
  };
}

export function App() {
  const [activeModuleId, setActiveModuleId] = useState<string>(() => parseHash().moduleId);
  const [activeAnchor, setActiveAnchor] = useState<string>('');
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);

  const { resolved: colorScheme, toggleScheme } = useColorScheme();
  const { completedSteps, toggleStep, totalSteps, completedCount, getModuleProgress } =
    useDocProgress();

  const currentModule = useMemo(() => getModuleById(activeModuleId), [activeModuleId]);

  const tocItems = useMemo(
    () => [
      ...currentModule.steps.map((s, idx) => ({
        id: s.id,
        label: `${String(idx + 1).padStart(2, '0')} · ${s.title}`,
      })),
      { id: 'verificacion', label: 'Verificación' },
      ...(currentModule.faqs.length > 0
        ? [{ id: 'preguntas-frecuentes', label: 'Preguntas frecuentes' }]
        : []),
    ],
    [currentModule]
  );

  const navigateTo = useCallback((moduleId: string, stepId?: string) => {
    const nextHash = stepId ? `#/${moduleId}#${stepId}` : `#/${moduleId}`;
    if (window.location.hash !== nextHash) {
      window.history.pushState({}, '', nextHash);
    }
    setActiveModuleId(moduleId);

    if (stepId) {
      requestAnimationFrame(() => {
        document.getElementById(stepId)?.scrollIntoView({ behavior: 'auto', block: 'start' });
      });
    } else {
      window.scrollTo({ top: 0, behavior: 'auto' });
    }
  }, []);

  useEffect(() => {
    const onHashChange = () => {
      const parsed = parseHash();
      setActiveModuleId(parsed.moduleId);
      if (parsed.stepId) {
        requestAnimationFrame(() => {
          document.getElementById(parsed.stepId!)?.scrollIntoView({ behavior: 'auto' });
        });
      }
    };
    window.addEventListener('hashchange', onHashChange);
    return () => window.removeEventListener('hashchange', onHashChange);
  }, []);

  // Global Cmd+K / Ctrl+K shortcut (instant open, no animation)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setSearchOpen((prev) => !prev);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  // Scroll-spy for right TOC
  useEffect(() => {
    const ids = tocItems.map((item) => item.id);
    if (ids.length === 0) return;
    setActiveAnchor(ids[0]);

    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) {
            setActiveAnchor(entry.target.id);
            break;
          }
        }
      },
      { rootMargin: '-84px 0px -65% 0px', threshold: 0 }
    );

    for (const id of ids) {
      const el = document.getElementById(id);
      if (el) observer.observe(el);
    }

    return () => observer.disconnect();
  }, [tocItems]);

  return (
    <div className="DocsShell">
      <header className="TopBar">
        <div className="TopBar-inner">
          <div className="TopBar-left">
            <button
              type="button"
              className="TopBar-menuBtn pressable"
              aria-label="Abrir menú de módulos"
              aria-expanded={drawerOpen}
              aria-controls="mobile-docs-drawer"
              onClick={() => setDrawerOpen(true)}
            >
              <Menu size={18} strokeWidth={1.5} aria-hidden="true" />
            </button>

            <button
              type="button"
              className="BrandMark pressable"
              onClick={() => navigateTo('guia-inicio')}
            >
              <span className="BrandMark-glyph" aria-hidden="true">
                <Pizza size={16} strokeWidth={1.75} />
              </span>
              <span className="BrandMark-text">
                <span className="BrandMark-name">Khalessi Pizza ERP</span>
                <span className="BrandMark-sub">Manual de usuario</span>
              </span>
            </button>
          </div>

          <div className="TopBar-actions">
            <button
              type="button"
              className="SearchTrigger pressable"
              onClick={() => setSearchOpen(true)}
              aria-label="Buscar en la documentación"
            >
              <span className="SearchTrigger-left">
                <Search size={15} strokeWidth={1.5} aria-hidden="true" />
                <span className="SearchTrigger-label">Buscar</span>
              </span>
              <span className="Keycap">Ctrl K</span>
            </button>

            <button
              type="button"
              className="IconBtn pressable"
              onClick={toggleScheme}
              aria-label={
                colorScheme === 'dark' ? 'Cambiar a tema claro' : 'Cambiar a tema oscuro'
              }
              title={colorScheme === 'dark' ? 'Tema claro' : 'Tema oscuro'}
            >
              {colorScheme === 'dark' ? (
                <Sun size={17} strokeWidth={1.5} aria-hidden="true" />
              ) : (
                <Moon size={17} strokeWidth={1.5} aria-hidden="true" />
              )}
            </button>
          </div>
        </div>
      </header>

      <div className="DocsBody">
        <aside className="DesktopSidebar">
          <SidebarNav
            activeModuleId={currentModule.id}
            onSelectModule={(id) => navigateTo(id)}
            completedCount={completedCount}
            totalSteps={totalSteps}
            getModuleProgress={getModuleProgress}
          />
        </aside>

        <main className="DocsMain">
          <ModuleArticle
            module={currentModule}
            completedSteps={completedSteps}
            onToggleStep={toggleStep}
            onSelectModule={(id) => navigateTo(id)}
            getModuleProgress={getModuleProgress}
          />
        </main>

        <aside className="DocsToc" aria-label="En esta página">
          <h2 className="TocTitle">En esta página</h2>
          <ul className="TocList">
            {tocItems.map((item) => (
              <li key={item.id}>
                <a
                  href={`#/${currentModule.id}#${item.id}`}
                  className="TocLink"
                  data-active={activeAnchor === item.id}
                  onClick={(e) => {
                    e.preventDefault();
                    document.getElementById(item.id)?.scrollIntoView({ behavior: 'smooth' });
                    setActiveAnchor(item.id);
                  }}
                >
                  {item.label}
                </a>
              </li>
            ))}
          </ul>
        </aside>
      </div>

      <MobileDrawer
        open={drawerOpen}
        onOpenChange={setDrawerOpen}
        activeModuleId={currentModule.id}
        onSelectModule={(id) => navigateTo(id)}
        completedCount={completedCount}
        totalSteps={totalSteps}
        getModuleProgress={getModuleProgress}
      />

      <SearchDialog
        open={searchOpen}
        onClose={() => setSearchOpen(false)}
        onNavigate={navigateTo}
      />
    </div>
  );
}
