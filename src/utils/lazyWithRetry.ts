import React, { ComponentType, LazyExoticComponent, lazy } from 'react';

const CHUNK_RELOAD_STORAGE_KEY = 'kh_chunk_reload_ts_v1';
const CHUNK_RELOAD_COOLDOWN_MS = 20_000;

export function isChunkLoadError(error: unknown): boolean {
  if (!error) return false;
  const message =
    typeof error === 'string'
      ? error
      : error instanceof Error
        ? `${error.name} ${error.message}`
        : String(error);

  return /Failed to fetch dynamically imported module|Importing a module script failed|error loading dynamically imported module|ChunkLoadError|Loading chunk [\w-]+ failed|Loading CSS chunk [\w-]+ failed/i.test(
    message
  );
}

async function clearRuntimeCaches(): Promise<void> {
  if (typeof window === 'undefined') return;
  try {
    if ('caches' in window) {
      const keys = await window.caches.keys();
      await Promise.all(keys.map((key) => window.caches.delete(key)));
    }
  } catch {
    // Ignore CacheStorage errors (e.g. private browsing)
  }

  try {
    if ('serviceWorker' in navigator) {
      const regs = await navigator.serviceWorker.getRegistrations();
      await Promise.all(regs.map((reg) => reg.update().catch(() => undefined)));
    }
  } catch {
    // Ignore ServiceWorker update errors
  }
}

export async function forceCleanReload(): Promise<void> {
  if (typeof window === 'undefined') return;
  await clearRuntimeCaches();
  try {
    sessionStorage.setItem('kh_force_server_hydration', '1');
  } catch {
    // Ignore sessionStorage restrictions
  }
  window.location.reload();
}

/**
 * Intenta recuperar automáticamente un chunk obsoleto tras un nuevo despliegue.
 * Aplica un cooldown de 20s en sessionStorage para evitar bucles infinitos si no hay red.
 * Devuelve true si disparó la recarga limpia.
 */
export async function recoverFromChunkError(reason = 'dynamic-import'): Promise<boolean> {
  if (typeof window === 'undefined') return false;

  const now = Date.now();
  try {
    const lastTs = Number(sessionStorage.getItem(CHUNK_RELOAD_STORAGE_KEY) || '0');
    if (Number.isFinite(lastTs) && now - lastTs < CHUNK_RELOAD_COOLDOWN_MS) {
      return false;
    }
    sessionStorage.setItem(CHUNK_RELOAD_STORAGE_KEY, String(now));
  } catch {
    // If sessionStorage is unavailable, avoid risking an infinite reload loop
    return false;
  }

  console.warn(`[GastroERP] Chunk desactualizado detectado (${reason}). Recargando versión vigente...`);
  await forceCleanReload();
  return true;
}

/**
 * Envuelve React.lazy con reintento corto ante microcortes de red y recarga limpia
 * automática cuando un despliegue reciente reemplazó los hashes JS en /assets/.
 */
export function lazyWithRetry<T extends ComponentType<any>>(
  importer: () => Promise<{ default: T }>
): LazyExoticComponent<T> {
  return lazy(async () => {
    try {
      return await importer();
    } catch (firstError) {
      if (!isChunkLoadError(firstError)) {
        throw firstError;
      }

      // 1er reintento tras microcorte de red antes de recargar toda la app
      await new Promise((resolve) => setTimeout(resolve, 350));
      try {
        return await importer();
      } catch (secondError) {
        if (isChunkLoadError(secondError)) {
          const reloaded = await recoverFromChunkError('lazyWithRetry');
          if (reloaded) {
            // Mantener Suspense mientras el navegador recarga para no parpadear ErrorBoundary
            return new Promise<{ default: T }>(() => {});
          }
        }
        throw secondError;
      }
    }
  });
}

let chunkRecoveryInstalled = false;

/**
 * Instala listeners globales para errores de precarga de Vite (vite:preloadError)
 * y rechazos de imports dinámicos fuera de React.lazy.
 */
export function installChunkErrorRecovery(): void {
  if (typeof window === 'undefined' || chunkRecoveryInstalled) return;
  chunkRecoveryInstalled = true;

  window.addEventListener('vite:preloadError', (event) => {
    event.preventDefault();
    void recoverFromChunkError('vite:preloadError');
  });

  window.addEventListener('unhandledrejection', (event) => {
    if (isChunkLoadError(event.reason)) {
      event.preventDefault();
      void recoverFromChunkError('unhandledrejection');
    }
  });
}
