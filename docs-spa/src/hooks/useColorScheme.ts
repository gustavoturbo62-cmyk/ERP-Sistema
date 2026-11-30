import { useEffect, useState, useCallback } from 'react';

const STORAGE_KEY = 'kh-docs-color-scheme';
type SchemeValue = 'light' | 'dark';

function getSystemScheme(): SchemeValue {
  if (typeof window === 'undefined') return 'light';
  return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
}

function readStoredScheme(): SchemeValue | null {
  try {
    const val = localStorage.getItem(STORAGE_KEY);
    return val === 'light' || val === 'dark' ? val : null;
  } catch {
    return null;
  }
}

function applyMetaScheme(stored: SchemeValue | null) {
  const meta = document.querySelector<HTMLMetaElement>('meta[name="color-scheme"]');
  if (meta) {
    meta.content = stored ?? 'light dark';
  }
}

export function useColorScheme() {
  const [stored, setStored] = useState<SchemeValue | null>(() => readStoredScheme());
  const [system, setSystem] = useState<SchemeValue>(() => getSystemScheme());

  const resolved: SchemeValue = stored ?? system;

  useEffect(() => {
    applyMetaScheme(stored);
  }, [stored]);

  useEffect(() => {
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const onMediaChange = (e: MediaQueryListEvent) => {
      setSystem(e.matches ? 'dark' : 'light');
    };
    const onStorage = (e: StorageEvent) => {
      if (e.key === STORAGE_KEY) {
        const next = e.newValue === 'light' || e.newValue === 'dark' ? e.newValue : null;
        setStored(next);
        applyMetaScheme(next);
      }
    };

    mq.addEventListener('change', onMediaChange);
    window.addEventListener('storage', onStorage);
    return () => {
      mq.removeEventListener('change', onMediaChange);
      window.removeEventListener('storage', onStorage);
    };
  }, []);

  const toggleScheme = useCallback(() => {
    const currentRendered: SchemeValue = stored ?? getSystemScheme();
    const target: SchemeValue = currentRendered === 'dark' ? 'light' : 'dark';
    const currentSystem = getSystemScheme();

    if (target === currentSystem) {
      try {
        localStorage.removeItem(STORAGE_KEY);
      } catch {
        // ignore storage restrictions
      }
      setStored(null);
      applyMetaScheme(null);
    } else {
      try {
        localStorage.setItem(STORAGE_KEY, target);
      } catch {
        // ignore storage restrictions
      }
      setStored(target);
      applyMetaScheme(target);
    }
  }, [stored]);

  return { resolved, isOverridden: stored !== null, toggleScheme };
}
