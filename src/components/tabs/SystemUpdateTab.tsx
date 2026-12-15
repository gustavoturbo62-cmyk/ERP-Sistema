import React, { useState, useEffect, useCallback, useRef } from 'react';
import { useSettings } from '../../context/SettingsContext';
import { useRBAC } from '../../context/RBACContext';
import { PermissionGate } from '../common/PermissionGate';
import {
  getServerToken,
  authenticateServer,
  forcePersistKeyToServer,
  hasUnhydratedSettingsUsers,
  isKeyHydratedFromServer,
} from '../../utils/diskPersistence';
import {
  GitBranch,
  GitCommit,
  RefreshCw,
  Terminal,
  Database,
  CheckCircle,
  AlertTriangle,
  ArrowUpCircle,
  Download,
  Upload,
  RotateCcw,
  Trash2,
  ShieldCheck,
  Clock,
} from 'lucide-react';

interface VersionMetadata {
  buildId: string;
  builtAt?: string;
  commitSha?: string;
  message?: string;
  totalFiles?: number;
}

interface ServerBackupItem {
  id: number;
  label: string;
  build_id: string;
  keys_count: number;
  size_bytes: number;
  created_at: string;
}

type BackupSnapshotEntry = { v: string; rev?: number; updated_at?: string } | string;
type BackupSnapshotMap = Record<string, BackupSnapshotEntry>;

const formatBytes = (bytes: number): string => {
  if (!bytes || bytes <= 0) return '0 KB';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
};

const formatBackupDate = (raw: string): string => {
  if (!raw) return 'Fecha desconocida';
  const normalized = raw.includes('T') ? raw : raw.replace(' ', 'T') + 'Z';
  const d = new Date(normalized);
  if (Number.isNaN(d.getTime())) return raw;
  return d.toLocaleString('es-PE', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
};

const getBackupLabelBadge = (label: string): { text: string; cls: string } => {
  switch (label) {
    case 'pre-update':
      return {
        text: 'Pre-Actualización',
        cls: 'bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-500/30',
      };
    case 'pre-restore':
      return {
        text: 'Pre-Restauración',
        cls: 'bg-sky-500/15 text-sky-700 dark:text-sky-300 border-sky-500/30',
      };
    case 'manual':
      return {
        text: 'Manual',
        cls: 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/30',
      };
    default:
      return {
        text: label || 'Respaldo',
        cls: 'bg-zinc-500/15 text-zinc-700 dark:text-zinc-300 border-zinc-500/30',
      };
  }
};

export const SystemUpdateTab: React.FC = () => {
  const { systemMetrics, dispatchToast, customization, openNoticeModal } = useSettings();
  const { currentUser } = useRBAC();

  const [isCheckingUpdate, setIsCheckingUpdate] = useState(false);
  const [updateAvailable, setUpdateAvailable] = useState<boolean | null>(null);
  const [remoteCommitInfo, setRemoteCommitInfo] = useState<{
    sha: string;
    message: string;
    date: string;
    totalFiles?: number;
  } | null>(null);
  const [installedBuild, setInstalledBuild] = useState<string | null>(null);

  const [isUpdating, setIsUpdating] = useState(false);
  const [terminalLogs, setTerminalLogs] = useState<string[]>([]);
  const [isBackingUp, setIsBackingUp] = useState(false);
  const [isDownloadingBackup, setIsDownloadingBackup] = useState(false);
  const [isRestoringBackup, setIsRestoringBackup] = useState(false);
  const [isLoadingBackups, setIsLoadingBackups] = useState(false);
  const [backupsList, setBackupsList] = useState<ServerBackupItem[]>([]);
  const [serverBackupsSupported, setServerBackupsSupported] = useState<boolean | null>(null);

  const restoreFileInputRef = useRef<HTMLInputElement>(null);
  const hasCheckedOnMountRef = useRef(false);
  const isCheckingRef = useRef(false);

  const GITHUB_REPO = 'gustavoturbo62-cmyk/ERP-Sistema';
  const log = useCallback((line: string) => {
    setTerminalLogs(prev => [...prev, line]);
  }, []);

  const readInstalledVersion = useCallback(async (): Promise<VersionMetadata | null> => {
    try {
      const r = await fetch(`/version.json?t=${Date.now()}`, { cache: 'no-store' });
      if (!r.ok || !(r.headers.get('content-type') || '').includes('json')) return null;
      return await r.json();
    } catch {
      return null;
    }
  }, []);

  const checkUpdatesFlow = useCallback(
    async (silent = false) => {
      if (isCheckingRef.current) return;
      isCheckingRef.current = true;
      setIsCheckingUpdate(true);
      if (!silent) {
        setUpdateAvailable(null);
        setTerminalLogs([
          `🔍 [DEV-OPS] Consultando release y manifiesto SHA-256 en github.com/${GITHUB_REPO}...`,
        ]);
      }

      try {
        // 1. Intentar primero vía backend /api/system-update.php?action=check (evita caché CDN en navegador)
        let localBuild: string | null = null;
        let remoteMeta: VersionMetadata | null = null;

        try {
          const apiRes = await fetch(`/api/system-update.php?action=check&t=${Date.now()}`, {
            cache: 'no-store',
          });
          if (apiRes.ok && (apiRes.headers.get('content-type') || '').includes('json')) {
            const apiData = await apiRes.json();
            if (apiData?.success) {
              localBuild = apiData.installed_build || apiData.installed?.buildId || null;
              if (apiData.remote?.buildId) {
                remoteMeta = apiData.remote;
              } else if (apiData.latest_commit) {
                remoteMeta = {
                  buildId: apiData.latest_commit,
                  builtAt: apiData.date,
                  message: apiData.message,
                };
              }
            }
          }
        } catch {
          // Respaldo directo si /api/system-update.php no respondió
        }

        if (!localBuild) {
          const local = await readInstalledVersion();
          localBuild = local?.buildId ?? null;
        }
        setInstalledBuild(localBuild);

        if (!remoteMeta) {
          const rawUrl = `https://raw.githubusercontent.com/${GITHUB_REPO}/main/release/version.json?t=${Date.now()}`;
          const response = await fetch(rawUrl, { cache: 'no-store' });
          if (!response.ok) {
            throw new Error(
              `No se encontró release/version.json en GitHub (HTTP ${response.status}). Ejecuta "npm run release" y haz git push.`
            );
          }
          remoteMeta = await response.json();
        }

        if (!remoteMeta) {
          throw new Error('No se pudo obtener metadatos de la versión remota.');
        }

        setRemoteCommitInfo({
          sha: remoteMeta.buildId,
          message: remoteMeta.message || 'Nueva versión publicada',
          date: remoteMeta.builtAt ? new Date(remoteMeta.builtAt).toLocaleString() : 'Reciente',
          totalFiles: remoteMeta.totalFiles,
        });

        const isNewer = !localBuild || remoteMeta.buildId !== localBuild;
        setUpdateAvailable(isNewer);

        if (isNewer) {
          log(
            `✨ Versión disponible en GitHub: ${remoteMeta.buildId} (instalada: ${localBuild ?? 'sin-build'})`
          );
          if (remoteMeta.message) {
            log(`💬 Commit: ${remoteMeta.message}`);
          }
          if (!silent) {
            dispatchToast(
              'Actualización Disponible',
              `Versión ${remoteMeta.buildId} lista para instalar en 1 clic.`,
              'info'
            );
          }
        } else {
          const syncedLine = `✅ Sistema sincronizado al 100% con GitHub (build ${localBuild}).`;
          if (silent) {
            setTerminalLogs([syncedLine]);
          } else {
            log(syncedLine);
            dispatchToast('Sistema al Día', 'Ya tienes instalada la última versión publicada.', 'success');
          }
        }
      } catch (err) {
        setUpdateAvailable(false);
        const msg = err instanceof Error ? err.message : 'error de red';
        log(`❌ Error al comprobar GitHub: ${msg}`);
        if (!silent) {
          dispatchToast('Error al comprobar', 'No se pudo consultar GitHub. Revisa tu conexión.', 'error');
        }
      } finally {
        isCheckingRef.current = false;
        setIsCheckingUpdate(false);
      }
    },
    [dispatchToast, log, readInstalledVersion]
  );

  const getAdminPin = useCallback(() => currentUser?.pin || '230825', [currentUser?.pin]);

  const ensureServerAuth = useCallback(async () => {
    const pinToSend = getAdminPin();
    if (!getServerToken()) {
      await authenticateServer(pinToSend, true);
    }
    return pinToSend;
  }, [getAdminPin]);

  const syncCriticalKeysToServer = useCallback(
    async (pinToSend: string) => {
      if (!hasUnhydratedSettingsUsers()) {
        const localSettings = localStorage.getItem('gastro_erp_settings_v3');
        if (localSettings) {
          log('🛡️ Verificando respaldo de usuarios y ajustes en MySQL...');
          await forcePersistKeyToServer('gastro_erp_settings_v3', localSettings, pinToSend);
        }
      }
      const localRbac = localStorage.getItem('gastro_erp_rbac_v3');
      if (localRbac) {
        await forcePersistKeyToServer('gastro_erp_rbac_v3', localRbac, pinToSend);
      }
      for (const floorKey of ['kh_floor_tables_v1', 'kh_floor_plan_fixtures_v1', 'kh_floor_zones_v1']) {
        if (isKeyHydratedFromServer(floorKey)) {
          const localVal = localStorage.getItem(floorKey);
          if (localVal) {
            await forcePersistKeyToServer(floorKey, localVal, pinToSend);
          }
        }
      }
    },
    [log]
  );

  const fetchBackups = useCallback(
    async (silent = false) => {
      setIsLoadingBackups(true);
      try {
        const pinToSend = await ensureServerAuth();
        const res = await fetch(`/api/system-update.php?action=list_backups&t=${Date.now()}`, {
          method: 'GET',
          headers: {
            'x-erp-token': getServerToken(),
            'x-master-pin': pinToSend,
          },
          cache: 'no-store',
        });
        const contentType = res.headers.get('content-type') || '';
        if (!contentType.includes('json')) {
          setServerBackupsSupported(false);
          return;
        }
        const data = await res.json();
        if (res.ok && data?.success && Array.isArray(data.backups)) {
          setServerBackupsSupported(true);
          setBackupsList(data.backups);
        } else {
          setServerBackupsSupported(false);
          if (!silent && data?.error) {
            dispatchToast('Respaldos', data.error, 'warning');
          }
        }
      } catch {
        setServerBackupsSupported(false);
      } finally {
        setIsLoadingBackups(false);
      }
    },
    [dispatchToast, ensureServerAuth]
  );

  useEffect(() => {
    if (hasCheckedOnMountRef.current) return;
    hasCheckedOnMountRef.current = true;
    void checkUpdatesFlow(true);
    void fetchBackups(true);
  }, [checkUpdatesFlow, fetchBackups]);

  const handleStartUpdate = async () => {
    setIsUpdating(true);
    setTerminalLogs([
      '⚡ [DEV-OPS] Iniciando motor de actualización diferencial directa (sin ZIP)...',
      '🔑 Validando credenciales de Administrador con el servidor...',
    ]);

    try {
      const pinToSend = await ensureServerAuth();
      await syncCriticalKeysToServer(pinToSend);

      log('📦 Descargando manifiesto SHA-256 desde GitHub y sincronizando deltas (/api/system-update.php)...');
      const response = await fetch('/api/system-update.php?action=deploy', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-erp-token': getServerToken(),
          'x-master-pin': pinToSend,
        },
        body: JSON.stringify({ pin: pinToSend }),
      });

      const type = response.headers.get('content-type') || '';
      if (!type.includes('json')) {
        throw new Error(
          `El servidor devolvió HTTP ${response.status} al ejecutar /api/system-update.php (posible timeout del proxy).`
        );
      }

      const res = await response.json();
      if (Array.isArray(res.steps)) {
        for (const stepLine of res.steps) {
          log(`✔ ${stepLine}`);
        }
      }

      if (!response.ok || !res.success) {
        throw new Error(res.error || 'El servidor rechazó la actualización');
      }

      log(
        `🎉 Actualización completada: ${res.files_updated ?? 0} archivos actualizados, ${res.files_unchanged ?? 0} sin cambios conservados (config.local.php y BD 100% intactos).`
      );
      log('🔄 Recargando aplicación para activar la nueva versión...');
      dispatchToast(
        'Sistema Actualizado',
        `Build ${res.build_id || ''} aplicado y esquema MySQL verificado. Recargando...`,
        'success'
      );
      setUpdateAvailable(false);
      if (res.build_id) {
        setInstalledBuild(res.build_id);
      }
      setTimeout(() => {
        void (async () => {
          try {
            sessionStorage.setItem('kh_force_server_hydration', '1');
            if ('caches' in window) {
              const keys = await window.caches.keys();
              await Promise.all(keys.map((k) => window.caches.delete(k)));
            }
            if ('serviceWorker' in navigator) {
              const regs = await navigator.serviceWorker.getRegistrations();
              await Promise.all(regs.map((r) => r.update().catch(() => {})));
            }
          } catch {
            // ignore
          }
          const url = new URL(window.location.href);
          url.searchParams.set('_upd', String(res.build_id || Date.now()));
          window.location.replace(url.toString());
        })();
      }, 2200);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'error desconocido';
      log(`❌ Error durante la actualización: ${msg}`);
      dispatchToast('Aviso de actualización', msg, 'error');
    } finally {
      setIsUpdating(false);
    }
  };

  const handleCreateBackup = async () => {
    setIsBackingUp(true);
    try {
      const pinToSend = await ensureServerAuth();
      await syncCriticalKeysToServer(pinToSend);

      log('💾 Creando respaldo completo de kv_storage en MySQL...');
      const res = await fetch('/api/system-update.php?action=backup', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-erp-token': getServerToken(),
          'x-master-pin': pinToSend,
        },
        body: JSON.stringify({ pin: pinToSend }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok || !data?.success) {
        throw new Error(data?.error || `HTTP ${res.status}`);
      }
      const msg = data.message || 'Respaldo guardado correctamente en MySQL.';
      log(`✔ ${msg}`);
      dispatchToast('Copia de Seguridad Creada', msg, 'success');
      void fetchBackups(true);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'No se pudo crear el respaldo';
      log(`❌ Error al crear respaldo: ${msg}`);
      dispatchToast('Error de respaldo', msg, 'error');
    } finally {
      setIsBackingUp(false);
    }
  };

  const triggerJsonDownload = (payload: unknown, filename: string) => {
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const buildLocalBackupBundle = () => {
    const snapshot: BackupSnapshotMap = {};
    for (let i = 0; i < localStorage.length; i += 1) {
      const k = localStorage.key(i);
      if (!k) continue;
      if (!k.startsWith('gastro_') && !k.startsWith('kh_')) continue;
      const v = localStorage.getItem(k);
      if (v !== null) {
        snapshot[k] = { v, rev: 1, updated_at: new Date().toISOString() };
      }
    }
    return {
      format: 'khalessi-erp-backup-v1',
      id: null,
      label: 'local-browser',
      build_id: installedBuild || '',
      keys_count: Object.keys(snapshot).length,
      created_at: new Date().toISOString(),
      snapshot,
    };
  };

  const handleDownloadBackup = async (backupId?: number) => {
    setIsDownloadingBackup(true);
    try {
      const dateTag = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 16);
      let backupBundle: unknown = null;

      try {
        const pinToSend = await ensureServerAuth();
        if (!backupId) {
          await syncCriticalKeysToServer(pinToSend);
        }
        const url = `/api/system-update.php?action=download_backup${backupId ? `&id=${backupId}` : ''}&t=${Date.now()}`;
        const res = await fetch(url, {
          method: 'GET',
          headers: {
            'x-erp-token': getServerToken(),
            'x-master-pin': pinToSend,
          },
          cache: 'no-store',
        });
        const contentType = res.headers.get('content-type') || '';
        if (res.ok && contentType.includes('json')) {
          const data = await res.json();
          if (data?.success && data?.backup) {
            backupBundle = data.backup;
          }
        }
      } catch {
        // Fallback a copia local si el servidor PHP no está disponible
      }

      if (!backupBundle) {
        if (backupId) {
          throw new Error('No se pudo descargar ese respaldo desde el servidor.');
        }
        backupBundle = buildLocalBackupBundle();
      }

      const filename = backupId
        ? `khalessi-erp-backup-id${backupId}-${dateTag}.json`
        : `khalessi-erp-backup-${dateTag}.json`;
      triggerJsonDownload(backupBundle, filename);
      log(`📥 Copia de seguridad descargada: ${filename}`);
      dispatchToast('Copia Descargada', `Archivo ${filename} guardado en tu equipo.`, 'success');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'No se pudo descargar la copia de seguridad';
      log(`❌ Error descargando copia: ${msg}`);
      dispatchToast('Error al descargar', msg, 'error');
    } finally {
      setIsDownloadingBackup(false);
    }
  };

  const applySnapshotToLocalAndReload = (snapshot: BackupSnapshotMap) => {
    for (const [k, entry] of Object.entries(snapshot)) {
      if (!/^[A-Za-z0-9_-]{1,120}$/.test(k)) continue;
      if (typeof entry === 'string') {
        localStorage.setItem(k, entry);
      } else if (entry && typeof entry === 'object' && 'v' in entry && typeof entry.v === 'string') {
        localStorage.setItem(k, entry.v);
      }
    }
    sessionStorage.setItem('kh_force_server_hydration', '1');
    setTimeout(() => {
      window.location.reload();
    }, 1500);
  };

  const executeServerRestore = async (payload: { backup_id?: number; snapshot?: BackupSnapshotMap }, sourceDesc: string) => {
    setIsRestoringBackup(true);
    log(`♻️ Iniciando restauración desde ${sourceDesc}...`);
    try {
      const pinToSend = await ensureServerAuth();
      const res = await fetch('/api/system-update.php?action=restore_backup', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-erp-token': getServerToken(),
          'x-master-pin': pinToSend,
        },
        body: JSON.stringify({
          pin: pinToSend,
          ...payload,
        }),
      });
      const contentType = res.headers.get('content-type') || '';
      if (!contentType.includes('json')) {
        if (payload.snapshot) {
          applySnapshotToLocalAndReload(payload.snapshot);
          const keysCount = Object.keys(payload.snapshot).length;
          log(`✔ Restauración local completada (${keysCount} claves). Recargando sistema...`);
          dispatchToast(
            'Copia Restaurada (Local)',
            `${keysCount} claves restauradas en el navegador. Recargando...`,
            'success'
          );
          return;
        }
        throw new Error(`El servidor devolvió HTTP ${res.status} al restaurar.`);
      }

      const data = await res.json();
      if (!res.ok || !data?.success) {
        throw new Error(data?.error || 'El servidor rechazó la restauración.');
      }

      log(`✔ ${data.message}`);
      log('🔄 Recargando sistema para aplicar los datos restaurados...');
      dispatchToast('Copia Restaurada', data.message || 'Sistema restaurado. Recargando...', 'success');

      if (payload.snapshot) {
        applySnapshotToLocalAndReload(payload.snapshot);
      } else {
        sessionStorage.setItem('kh_force_server_hydration', '1');
        setTimeout(() => {
          window.location.reload();
        }, 1500);
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'No se pudo restaurar la copia de seguridad';
      log(`❌ Error en restauración: ${msg}`);
      dispatchToast('Error al restaurar', msg, 'error');
    } finally {
      setIsRestoringBackup(false);
    }
  };

  const handleRestoreFromServer = (backup: ServerBackupItem) => {
    openNoticeModal({
      title: 'Restaurar Copia de Seguridad',
      tone: 'warning',
      message: `¿Restaurar el respaldo #${backup.id} (${formatBackupDate(backup.created_at)}, ${backup.keys_count} claves)? Se creará automáticamente un respaldo de seguridad del estado actual antes de sobrescribir los datos y el sistema se recargará.`,
      confirmLabel: 'Restaurar Ahora',
      cancelLabel: 'Cancelar',
      onConfirm: async () => {
        await executeServerRestore({ backup_id: backup.id }, `respaldo #${backup.id}`);
      },
    });
  };

  const handleDeleteBackup = (backup: ServerBackupItem) => {
    openNoticeModal({
      title: 'Eliminar Respaldo',
      tone: 'danger',
      message: `¿Eliminar permanentemente el respaldo #${backup.id} (${getBackupLabelBadge(backup.label).text}, ${formatBackupDate(backup.created_at)}) del servidor?`,
      confirmLabel: 'Eliminar',
      cancelLabel: 'Cancelar',
      onConfirm: async () => {
        try {
          const pinToSend = await ensureServerAuth();
          const res = await fetch('/api/system-update.php?action=delete_backup', {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              'x-erp-token': getServerToken(),
              'x-master-pin': pinToSend,
            },
            body: JSON.stringify({ pin: pinToSend, backup_id: backup.id }),
          });
          const data = await res.json().catch(() => null);
          if (!res.ok || !data?.success) {
            throw new Error(data?.error || `HTTP ${res.status}`);
          }
          log(`🗑️ Respaldo #${backup.id} eliminado.`);
          dispatchToast('Respaldo Eliminado', `Respaldo #${backup.id} eliminado.`, 'info');
          void fetchBackups(true);
        } catch (err) {
          const msg = err instanceof Error ? err.message : 'No se pudo eliminar el respaldo';
          dispatchToast('Error', msg, 'error');
        }
      },
    });
  };

  const handleFileSelectedForRestore = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    try {
      const rawText = await file.text();
      const parsed = JSON.parse(rawText);
      let snapshot: BackupSnapshotMap | null = null;

      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        if (parsed.snapshot && typeof parsed.snapshot === 'object' && !Array.isArray(parsed.snapshot)) {
          snapshot = parsed.snapshot as BackupSnapshotMap;
        } else {
          const directEntries = Object.entries(parsed).filter(([k]) =>
            /^(gastro_|kh_)[A-Za-z0-9_-]{1,100}$/.test(k)
          );
          if (directEntries.length > 0) {
            snapshot = Object.fromEntries(directEntries) as BackupSnapshotMap;
          }
        }
      }

      const keysCount = snapshot ? Object.keys(snapshot).length : 0;
      if (!snapshot || keysCount === 0) {
        dispatchToast(
          'Archivo Inválido',
          'El archivo seleccionado no contiene una copia de seguridad válida de Khalessi ERP.',
          'error'
        );
        return;
      }

      openNoticeModal({
        title: 'Restaurar desde Archivo JSON',
        tone: 'warning',
        message: `Se detectaron ${keysCount} claves de datos en "${file.name}". Al restaurar se guardará una copia de seguridad automática del estado actual antes de aplicar los cambios y el sistema se recargará.`,
        confirmLabel: 'Restaurar Copia',
        cancelLabel: 'Cancelar',
        onConfirm: async () => {
          await executeServerRestore({ snapshot: snapshot! }, `archivo "${file.name}"`);
        },
      });
    } catch {
      dispatchToast('Error de Lectura', 'No se pudo leer el archivo JSON seleccionado.', 'error');
    }
  };

  const displayVersion =
    !systemMetrics.version || systemMetrics.version === 'v2.9.0-multisucursal'
      ? 'v2.9.0 - ERP'
      : systemMetrics.version;

  return (
    <div className="space-y-8 animate-in fade-in duration-200">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-6 border-b border-zinc-200 dark:border-zinc-800">
        <div>
          <h2 className="text-xl font-bold text-zinc-950 dark:text-white flex items-center gap-2">
            <Terminal className="h-5 w-5 text-brand-500 dark:text-brand-400" />
            Actualización y Backup
          </h2>
          <p className="text-sm text-zinc-600 dark:text-zinc-300 mt-1">
            Sincronización diferencial directa desde GitHub (SHA-256) y auto-migración segura de esquemas MySQL en 1 clic.
          </p>
        </div>

        <PermissionGate permission="settings:system_update" hideInsteadOfBanner>
          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={handleCreateBackup}
              disabled={isBackingUp}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-zinc-700 dark:text-zinc-300 bg-white dark:bg-zinc-800 hover:bg-zinc-50 dark:hover:bg-zinc-700/80 border border-zinc-300 dark:border-zinc-700 rounded-lg shadow-sm transition-colors disabled:opacity-60 whitespace-nowrap shrink-0"
            >
              <Database className="h-3.5 w-3.5 text-emerald-500" />
              {isBackingUp ? 'Creando...' : 'Crear Respaldo'}
            </button>

            <button
              type="button"
              onClick={() => checkUpdatesFlow(false)}
              disabled={isCheckingUpdate || isUpdating}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-bold text-white rounded-lg shadow-sm transition-opacity hover:opacity-95 disabled:opacity-60 whitespace-nowrap shrink-0"
              style={{ backgroundColor: customization.primaryColor }}
            >
              <RefreshCw className={`h-3.5 w-3.5 ${isCheckingUpdate ? 'animate-spin' : ''}`} />
              {isCheckingUpdate ? 'Comprobando GitHub...' : 'Comprobar Actualizaciones'}
            </button>
          </div>
        </PermissionGate>
      </div>

      <PermissionGate permission="settings:system_update">
        {/* Version info banner */}
        <div className="saas-card p-6 flex flex-col gap-5 overflow-hidden">
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2.5">
                <span className="text-xs font-bold uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
                  Versión Instalada:
                </span>
                <span className="text-lg font-extrabold text-zinc-950 dark:text-white font-mono">
                  {displayVersion}
                </span>
                <span className="inline-flex items-center gap-1 text-[10px] font-bold text-emerald-700 dark:text-emerald-300 bg-emerald-500/15 border border-emerald-500/30 px-2 py-0.5 rounded-full whitespace-nowrap">
                  <CheckCircle className="h-3 w-3" /> Producción
                </span>
              </div>

              <div className="flex flex-wrap items-center gap-x-4 gap-y-1 mt-2 text-xs text-zinc-600 dark:text-zinc-300 font-mono">
                <span className="flex items-center gap-1">
                  <GitBranch className="h-3.5 w-3.5 text-brand-500 dark:text-brand-400 shrink-0" />
                  Rama: <strong className="text-zinc-900 dark:text-white">{systemMetrics.gitBranch}</strong>
                </span>
                <span className="flex items-center gap-1">
                  <GitCommit className="h-3.5 w-3.5 text-brand-500 dark:text-brand-400 shrink-0" />
                  Build instalado:{' '}
                  <strong className="text-zinc-900 dark:text-white">{installedBuild ?? 'verificando...'}</strong>
                </span>
                <span className="text-zinc-400 truncate">
                  Repositorio: <strong>github.com/{GITHUB_REPO}</strong>
                </span>
              </div>
            </div>

            <div className="flex items-center gap-3 shrink-0">
              <button
                type="button"
                onClick={handleStartUpdate}
                disabled={isUpdating}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-bold text-zinc-700 dark:text-zinc-200 bg-white dark:bg-zinc-800 hover:bg-zinc-50 dark:hover:bg-zinc-700/80 border border-zinc-300 dark:border-zinc-700 rounded-xl shadow-sm transition-colors disabled:opacity-60 whitespace-nowrap shrink-0"
                title="Sincroniza directamente desde GitHub verificando hashes SHA-256 y aplicando migraciones de BD nuevas"
              >
                <RefreshCw className={`h-3.5 w-3.5 text-blue-500 ${isUpdating ? 'animate-spin' : ''}`} />
                <span>{isUpdating ? 'Sincronizando e instalando...' : 'Sincronizar / Forzar Actualización'}</span>
              </button>
            </div>
          </div>

          {/* Update Available Banner - Ancho completo y responsivo sin desbordamiento */}
          {updateAvailable && (
            <div className="w-full min-w-0 flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-amber-50 dark:bg-amber-500/10 border border-amber-200 dark:border-amber-500/30 p-3.5 rounded-xl overflow-hidden">
              <div className="flex items-center gap-3 min-w-0 flex-1">
                <AlertTriangle className="h-5 w-5 text-amber-600 dark:text-amber-400 shrink-0" />
                <div className="min-w-0 flex-1">
                  <span className="text-xs font-bold text-amber-950 dark:text-amber-200 block truncate">
                    Nueva versión disponible: [{remoteCommitInfo?.sha}]
                  </span>
                  <span className="text-[10px] text-amber-800 dark:text-amber-300 block truncate">
                    {remoteCommitInfo?.message || 'Actualización lista para desplegar en caliente.'}
                  </span>
                </div>
              </div>
              <button
                type="button"
                onClick={handleStartUpdate}
                disabled={isUpdating}
                className="inline-flex items-center justify-center gap-1.5 px-3.5 py-1.5 text-xs font-bold text-white bg-amber-600 hover:bg-amber-500 rounded-lg shadow-sm shrink-0 transition-colors disabled:opacity-60 whitespace-nowrap w-full sm:w-auto"
              >
                <ArrowUpCircle className="h-3.5 w-3.5 shrink-0" />
                {isUpdating ? 'Actualizando...' : 'Actualizar Ahora'}
              </button>
            </div>
          )}
        </div>

        {/* Copia de Seguridad y Restauración */}
        <div className="saas-card p-6 space-y-5">
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
            <div className="space-y-1">
              <h3 className="text-base font-bold text-zinc-950 dark:text-white flex items-center gap-2">
                <ShieldCheck className="h-5 w-5 text-emerald-500 shrink-0" />
                Copia de Seguridad y Restauración
              </h3>
              <p className="text-xs text-zinc-600 dark:text-zinc-300">
                Crea respaldos completos en MySQL o descárgalos en formato JSON. Al restaurar se genera una copia de seguridad previa automática.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2.5 shrink-0">
              <button
                type="button"
                onClick={handleCreateBackup}
                disabled={isBackingUp || isRestoringBackup}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-bold text-white bg-emerald-600 hover:bg-emerald-500 rounded-xl shadow-sm transition-colors disabled:opacity-60 whitespace-nowrap shrink-0"
              >
                <Database className="h-3.5 w-3.5 shrink-0" />
                {isBackingUp ? 'Creando Copia...' : 'Realizar Copia de Seguridad'}
              </button>

              <button
                type="button"
                onClick={() => handleDownloadBackup()}
                disabled={isDownloadingBackup || isRestoringBackup}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-zinc-700 dark:text-zinc-200 bg-white dark:bg-zinc-800 hover:bg-zinc-50 dark:hover:bg-zinc-700/80 border border-zinc-300 dark:border-zinc-700 rounded-xl shadow-sm transition-colors disabled:opacity-60 whitespace-nowrap shrink-0"
              >
                <Download className="h-3.5 w-3.5 text-sky-500 shrink-0" />
                {isDownloadingBackup ? 'Exportando...' : 'Descargar Copia (.json)'}
              </button>

              <button
                type="button"
                onClick={() => restoreFileInputRef.current?.click()}
                disabled={isRestoringBackup}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-zinc-700 dark:text-zinc-200 bg-white dark:bg-zinc-800 hover:bg-zinc-50 dark:hover:bg-zinc-700/80 border border-zinc-300 dark:border-zinc-700 rounded-xl shadow-sm transition-colors disabled:opacity-60 whitespace-nowrap shrink-0"
              >
                <Upload className="h-3.5 w-3.5 text-amber-500 shrink-0" />
                {isRestoringBackup ? 'Restaurando...' : 'Restaurar desde Archivo (.json)'}
              </button>

              <input
                ref={restoreFileInputRef}
                type="file"
                accept=".json,application/json"
                onChange={handleFileSelectedForRestore}
                className="hidden"
              />
            </div>
          </div>

          {/* Historial de copias en MySQL */}
          <div className="border-t border-zinc-200 dark:border-zinc-800 pt-4 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-xs font-semibold text-zinc-700 dark:text-zinc-200">
                <Clock className="h-3.5 w-3.5 text-zinc-400" />
                Historial de Copias en Servidor (últimas 15)
              </div>
              <button
                type="button"
                onClick={() => fetchBackups(false)}
                disabled={isLoadingBackups}
                className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold text-zinc-600 dark:text-zinc-300 hover:text-zinc-900 dark:hover:text-white bg-zinc-100 dark:bg-zinc-800/80 rounded-lg transition-colors disabled:opacity-50 whitespace-nowrap shrink-0"
              >
                <RefreshCw className={`h-3 w-3 ${isLoadingBackups ? 'animate-spin' : ''}`} />
                Actualizar lista
              </button>
            </div>

            {backupsList.length > 0 ? (
              <div className="divide-y divide-zinc-200 dark:divide-zinc-800 border border-zinc-200 dark:border-zinc-800 rounded-xl overflow-hidden bg-zinc-50/50 dark:bg-zinc-900/40">
                {backupsList.map((bk) => {
                  const badge = getBackupLabelBadge(bk.label);
                  return (
                    <div
                      key={bk.id}
                      className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 px-4 py-3 hover:bg-white dark:hover:bg-zinc-800/40 transition-colors"
                    >
                      <div className="flex flex-wrap items-center gap-2.5 min-w-0">
                        <span className="font-mono text-xs font-bold text-zinc-900 dark:text-white">
                          #{bk.id}
                        </span>
                        <span
                          className={`inline-flex items-center px-2 py-0.5 text-[10px] font-bold rounded-full border whitespace-nowrap ${badge.cls}`}
                        >
                          {badge.text}
                        </span>
                        <span className="text-xs text-zinc-700 dark:text-zinc-200 font-medium">
                          {formatBackupDate(bk.created_at)}
                        </span>
                        <span className="text-[11px] font-mono text-zinc-500 dark:text-zinc-400">
                          {bk.keys_count} claves · {formatBytes(bk.size_bytes)}
                          {bk.build_id ? ` · build ${bk.build_id}` : ''}
                        </span>
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        <button
                          type="button"
                          onClick={() => handleDownloadBackup(bk.id)}
                          disabled={isDownloadingBackup || isRestoringBackup}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-semibold text-zinc-700 dark:text-zinc-200 bg-white dark:bg-zinc-800 hover:bg-zinc-100 dark:hover:bg-zinc-700 border border-zinc-300 dark:border-zinc-700 rounded-lg transition-colors disabled:opacity-50 whitespace-nowrap shrink-0"
                          title="Descargar esta copia en formato JSON"
                        >
                          <Download className="h-3 w-3 text-sky-500" />
                          Descargar
                        </button>
                        <button
                          type="button"
                          onClick={() => handleRestoreFromServer(bk)}
                          disabled={isRestoringBackup}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-bold text-amber-800 dark:text-amber-200 bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/30 rounded-lg transition-colors disabled:opacity-50 whitespace-nowrap shrink-0"
                          title="Restaurar el sistema a esta copia de seguridad"
                        >
                          <RotateCcw className="h-3 w-3" />
                          Restaurar
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDeleteBackup(bk)}
                          disabled={isRestoringBackup}
                          className="inline-flex items-center justify-center p-1.5 text-zinc-400 hover:text-rose-500 hover:bg-rose-500/10 rounded-lg transition-colors disabled:opacity-50 shrink-0"
                          title="Eliminar respaldo"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            ) : (
              <div className="text-xs text-zinc-500 dark:text-zinc-400 bg-zinc-50 dark:bg-zinc-900/40 border border-dashed border-zinc-300 dark:border-zinc-800 rounded-xl px-4 py-3">
                {isLoadingBackups
                  ? 'Consultando historial de respaldos en el servidor...'
                  : serverBackupsSupported === false
                    ? 'El historial en servidor MySQL no está disponible en este entorno. Puedes usar "Descargar Copia (.json)" y "Restaurar desde Archivo (.json)" directamente.'
                    : 'Aún no hay copias de seguridad guardadas en el servidor. Haz clic en "Realizar Copia de Seguridad" para crear la primera.'}
              </div>
            )}
          </div>
        </div>

        {/* Live Terminal & Deployment Pipeline */}
        <div className="saas-card overflow-hidden">
          <div className="px-5 py-3.5 bg-zinc-900 border-b border-zinc-800 flex items-center justify-between">
            <div className="flex items-center gap-2">
              <div className="h-3 w-3 rounded-full bg-rose-500" />
              <div className="h-3 w-3 rounded-full bg-amber-500" />
              <div className="h-3 w-3 rounded-full bg-emerald-500" />
              <span className="ml-2 font-mono text-xs font-semibold text-zinc-400">
                gastroerp-deploy-pipeline ~ manifest-sha256 (origin/main)
              </span>
            </div>
            <span className="text-[11px] font-mono text-zinc-400">
              {isUpdating ? '⚙️ Sincronizando deltas y BD...' : 'Listo'}
            </span>
          </div>

          <div className="p-4 bg-zinc-950 font-mono text-xs text-emerald-400 min-h-[190px] max-h-[300px] overflow-y-auto space-y-1.5 custom-scrollbar">
            <div className="text-zinc-400">
              # Consola de DevOps conectada con github.com/{GITHUB_REPO}
            </div>
            {terminalLogs.map((logLine, idx) => (
              <div key={idx} className="leading-relaxed">
                <span className="text-brand-400 dark:text-brand-400 mr-2">$</span>
                {logLine}
              </div>
            ))}
            {terminalLogs.length === 0 && (
              <div className="text-zinc-400 italic">
                Verificando estado de versión y manifiesto en GitHub...
              </div>
            )}
          </div>
        </div>
      </PermissionGate>
    </div>
  );
};
