import { useState, useCallback, useMemo } from 'react';
import { DOC_MODULES } from '../data';

const PROGRESS_KEY = 'kh-docs-completed-steps-v1';

function loadCompleted(): Set<string> {
  try {
    const raw = localStorage.getItem(PROGRESS_KEY);
    if (!raw) return new Set();
    const parsed: unknown = JSON.parse(raw);
    if (Array.isArray(parsed)) {
      return new Set(parsed.filter((item): item is string => typeof item === 'string'));
    }
  } catch {
    // ignore storage errors
  }
  return new Set();
}

export function useDocProgress() {
  const [completedSteps, setCompletedSteps] = useState<Set<string>>(() => loadCompleted());

  const toggleStep = useCallback((stepId: string) => {
    setCompletedSteps((prev) => {
      const next = new Set(prev);
      if (next.has(stepId)) {
        next.delete(stepId);
      } else {
        next.add(stepId);
      }
      try {
        localStorage.setItem(PROGRESS_KEY, JSON.stringify([...next]));
      } catch {
        // ignore storage errors
      }
      return next;
    });
  }, []);

  const totalSteps = useMemo(
    () => DOC_MODULES.reduce((acc, mod) => acc + mod.steps.length, 0),
    []
  );

  const completedCount = useMemo(() => {
    let count = 0;
    for (const mod of DOC_MODULES) {
      for (const step of mod.steps) {
        if (completedSteps.has(step.id)) count += 1;
      }
    }
    return count;
  }, [completedSteps]);

  const getModuleProgress = useCallback(
    (moduleId: string) => {
      const mod = DOC_MODULES.find((m) => m.id === moduleId);
      if (!mod) return { done: 0, total: 0, complete: false };
      const done = mod.steps.filter((s) => completedSteps.has(s.id)).length;
      return {
        done,
        total: mod.steps.length,
        complete: mod.steps.length > 0 && done === mod.steps.length,
      };
    },
    [completedSteps]
  );

  return {
    completedSteps,
    toggleStep,
    totalSteps,
    completedCount,
    getModuleProgress,
  };
}
