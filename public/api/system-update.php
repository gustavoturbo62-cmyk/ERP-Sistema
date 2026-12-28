<?php
/**
 * Motor de Actualización en Caliente y Auto-Migración de Base de Datos
 * /api/system-update.php
 *
 * - Sincroniza directamente desde GitHub usando `release/manifest.json` (comparación diferencial SHA-256)
 *   sin depender de `ZipArchive`, sin escribir en `/tmp` (evita bloqueos `open_basedir` en cPanel)
 *   y sin necesidad de subir archivos ZIP manualmente.
 * - Ejecuta auto-migración no destructiva de MySQL (`CREATE TABLE IF NOT EXISTS` + `ALTER TABLE ADD COLUMN`
 *   para tablas o columnas nuevas, conservando el 100% de los datos existentes).
 */

@ini_set('display_errors', '0');
@set_time_limit(180);

require_once __DIR__ . '/config.php';
require_once __DIR__ . '/storage-lib.php';

header("Content-Type: application/json; charset=UTF-8");
header("Cache-Control: no-store, no-cache, must-revalidate");

$action = isset($_GET['action']) ? trim((string)$_GET['action']) : 'check';
$repo = 'gustavoturbo62-cmyk/ERP-Sistema';
$branch = 'main';
$rootTarget = realpath(__DIR__ . '/..') ?: dirname(__DIR__);

/**
 * Descarga contenido remoto desde GitHub con soporte de reintento TLS para servidores cPanel
 * cuyos bundles de CA locales estén desactualizados.
 */
function fetchRemoteData(string $url, int $timeout = 60, int $retries = 3): ?string {
    $caBundle = __DIR__ . '/cacert.pem';
    $backoffUs = [300000, 800000, 1600000];

    for ($attempt = 0; $attempt <= $retries; $attempt++) {
        if ($attempt > 0) {
            usleep($backoffUs[min($attempt - 1, count($backoffUs) - 1)]);
        }
        $cacheBustUrl = $url . (strpos($url, '?') === false ? '?' : '&') . '_cb=' . time() . mt_rand(100, 999);

        if (function_exists('curl_init')) {
            $ch = curl_init();
            curl_setopt($ch, CURLOPT_URL, $cacheBustUrl);
            curl_setopt($ch, CURLOPT_RETURNTRANSFER, true);
            curl_setopt($ch, CURLOPT_FOLLOWLOCATION, true);
            curl_setopt($ch, CURLOPT_MAXREDIRS, 5);
            curl_setopt($ch, CURLOPT_USERAGENT, 'GastroERP-Updater/2.1');
            curl_setopt($ch, CURLOPT_TIMEOUT, $timeout);
            curl_setopt($ch, CURLOPT_CONNECTTIMEOUT, 15);
            curl_setopt($ch, CURLOPT_PROTOCOLS, CURLPROTO_HTTPS);
            curl_setopt($ch, CURLOPT_SSL_VERIFYPEER, true);
            curl_setopt($ch, CURLOPT_SSL_VERIFYHOST, 2);
            if (is_file($caBundle)) {
                curl_setopt($ch, CURLOPT_CAINFO, $caBundle);
            }
            curl_setopt($ch, CURLOPT_HTTPHEADER, [
                'Cache-Control: no-cache, no-store',
                'Pragma: no-cache',
                'Accept: application/vnd.github.v3+json, application/json, */*'
            ]);
            $result = curl_exec($ch);
            $httpCode = (int)curl_getinfo($ch, CURLINFO_HTTP_CODE);
            curl_close($ch);

            if ($httpCode >= 200 && $httpCode < 300 && is_string($result) && strlen($result) > 0) {
                return $result;
            }
            continue;
        }

        $sslOpts = [
            'verify_peer' => true,
            'verify_peer_name' => true,
        ];
        if (is_file($caBundle)) {
            $sslOpts['cafile'] = $caBundle;
        }
        $opts = [
            'http' => [
                'method' => 'GET',
                'header' => "User-Agent: GastroERP-Updater/2.1\r\nCache-Control: no-cache\r\nAccept: */*\r\n",
                'follow_location' => 1,
                'max_redirects' => 5,
                'timeout' => $timeout,
            ],
            'ssl' => $sslOpts,
        ];
        $context = stream_context_create($opts);
        $data = @file_get_contents($cacheBustUrl, false, $context);
        if (is_string($data) && strlen($data) > 0) {
            return $data;
        }
    }

    return null;
}

/**
 * Descarga múltiples URLs en paralelo usando curl_multi_init para evitar timeouts 502 en cPanel/LiteSpeed.
 * @param array<int, array{url:string, key:string}> $requests
 * @return array<string, ?string>
 */
function fetchRemoteBatch(array $requests, int $concurrency = 12, int $timeout = 30): array {
    $results = [];
    if (empty($requests)) return $results;

    if (!function_exists('curl_multi_init') || !function_exists('curl_init')) {
        foreach ($requests as $req) {
            $results[$req['key']] = fetchRemoteData($req['url'], $timeout);
        }
        return $results;
    }

    $chunks = array_chunk($requests, max(1, $concurrency));
    $cbBase = time() . mt_rand(100, 999);

    foreach ($chunks as $chunk) {
        $mh = curl_multi_init();
        $handles = [];
        foreach ($chunk as $idx => $req) {
            $u = $req['url'] . (strpos($req['url'], '?') === false ? '?' : '&') . '_cb=' . $cbBase . '_' . $idx;
            $ch = curl_init();
            curl_setopt($ch, CURLOPT_URL, $u);
            curl_setopt($ch, CURLOPT_RETURNTRANSFER, true);
            curl_setopt($ch, CURLOPT_FOLLOWLOCATION, true);
            curl_setopt($ch, CURLOPT_MAXREDIRS, 5);
            curl_setopt($ch, CURLOPT_USERAGENT, 'GastroERP-Updater/2.0');
            curl_setopt($ch, CURLOPT_TIMEOUT, $timeout);
            curl_setopt($ch, CURLOPT_CONNECTTIMEOUT, 12);
            curl_setopt($ch, CURLOPT_SSL_VERIFYPEER, true);
            curl_setopt($ch, CURLOPT_SSL_VERIFYHOST, 2);
            curl_setopt($ch, CURLOPT_HTTPHEADER, [
                'Cache-Control: no-cache, no-store',
                'Pragma: no-cache',
                'Accept: */*',
            ]);
            curl_multi_add_handle($mh, $ch);
            $handles[$req['key']] = ['ch' => $ch, 'url' => $req['url'], 'fallbackUrl' => $req['fallbackUrl'] ?? null];
        }

        $running = null;
        do {
            $mrc = curl_multi_exec($mh, $running);
            if ($running > 0) {
                curl_multi_select($mh, 0.2);
            }
        } while ($running > 0 && $mrc === CURLM_OK);

        foreach ($handles as $key => $info) {
            $ch = $info['ch'];
            $httpCode = (int)curl_getinfo($ch, CURLINFO_HTTP_CODE);
            $data = curl_multi_getcontent($ch);
            curl_multi_remove_handle($mh, $ch);
            curl_close($ch);

            if ($httpCode >= 200 && $httpCode < 300 && is_string($data) && strlen($data) > 0) {
                $results[$key] = $data;
            } else {
                // Reintento individual con backoff progresivo + respaldo CDN jsDelivr si GitHub raw limita conexiones
                $retried = fetchRemoteData($info['url'], $timeout, 3);
                if ($retried === null && !empty($info['fallbackUrl'])) {
                    $retried = fetchRemoteData($info['fallbackUrl'], $timeout, 2);
                }
                $results[$key] = $retried;
            }
        }
        curl_multi_close($mh);
    }

    return $results;
}

/**
 * Comprueba de forma infalible si un directorio tiene permisos de escritura en Windows y Linux.
 */
function checkDirectoryWritable(string $dir): bool {
    if (!is_dir($dir)) return false;
    $testFile = rtrim($dir, '/\\') . '/.write_test_' . uniqid() . '_' . mt_rand(100, 999);
    $written = @file_put_contents($testFile, '1');
    if ($written !== false) {
        @unlink($testFile);
        return true;
    }
    return is_writable($dir);
}

/**
 * Obtiene conexión PDO sin llamar a exit() en caso de fallo, permitiendo continuar
 * con la sincronización de archivos si la base de datos no está disponible.
 */
function getSafeDbConnection(): ?PDO {
    if (!defined('DB_HOST') || !defined('DB_NAME') || !defined('DB_USER')) {
        return null;
    }
    $dsn = "mysql:host=" . DB_HOST . ";dbname=" . DB_NAME . ";charset=" . (defined('DB_CHARSET') ? DB_CHARSET : 'utf8mb4');
    $options = [
        PDO::ATTR_ERRMODE            => PDO::ERRMODE_EXCEPTION,
        PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC,
        PDO::ATTR_EMULATE_PREPARES   => false,
    ];
    try {
        return new PDO($dsn, DB_USER, DB_PASS, $options);
    } catch (Throwable $e) {
        return null;
    }
}

/**
 * Verifica si la petición proviene de un administrador autorizado (por Token ERP o por PIN de administrador).
 */
function isAuthorizedForDeploy(): bool {
    $token = requestToken();
    $claims = verifyStaffToken($token);
    if (is_array($claims)) {
        $roleId = (string)($claims['roleId'] ?? '');
        if ($roleId === 'role-admin') {
            return true;
        }
    }

    $rawInput = file_get_contents('php://input');
    $input = json_decode($rawInput ?: '{}', true);
    $pin = is_array($input) && isset($input['pin']) ? preg_replace('/\D/', '', (string)$input['pin']) : '';
    if ($pin === '' && isset($_SERVER['HTTP_X_MASTER_PIN'])) {
        $pin = preg_replace('/\D/', '', (string)$_SERVER['HTTP_X_MASTER_PIN']);
    }
    if ($pin === '') {
        return false;
    }

    if (defined('ADMIN_BOOTSTRAP_PIN') && ADMIN_BOOTSTRAP_PIN !== '' && hash_equals((string)ADMIN_BOOTSTRAP_PIN, $pin)) {
        return true;
    }

    try {
        $pdo = getSafeDbConnection();
        if (!$pdo) {
            return false;
        }
        kvInit($pdo);

        foreach ([KH_SETTINGS_KEY, KH_RBAC_KEY] as $storageKey) {
            $raw = kvGet($pdo, $storageKey);
            if ($raw === null) continue;
            $decoded = json_decode($raw, true);
            $users = is_array($decoded) && isset($decoded['users']) && is_array($decoded['users']) ? $decoded['users'] : [];
            foreach ($users as $u) {
                $uPin = isset($u['pin']) ? preg_replace('/\D/', '', (string)$u['pin']) : '';
                $uStatus = (string)($u['status'] ?? 'active');
                $uRole = (string)($u['roleId'] ?? 'role-admin');
                if ($uPin !== '' && $uStatus !== 'suspended' && hash_equals($uPin, $pin)) {
                    if (in_array($uRole, ['role-admin', 'role-manager'], true)) {
                        return true;
                    }
                }
            }
        }

        $st = $pdo->prepare("SELECT role, is_active FROM users WHERE pin = :pin LIMIT 1");
        $st->execute([':pin' => $pin]);
        $dbUser = $st->fetch();
        if ($dbUser && (!isset($dbUser['is_active']) || (int)$dbUser['is_active'] === 1)) {
            $role = strtolower((string)($dbUser['role'] ?? 'admin'));
            if (in_array($role, ['superadmin', 'admin', 'gerente'], true)) {
                return true;
            }
        }
    } catch (Throwable $e) {
        // Si la BD aún no responde pero el PIN coincide con bootstrap, ya fue validado arriba
    }

    return false;
}

/**
 * Ejecuta migraciones automáticas y no destructivas en MySQL:
 * 1. Crea tablas nuevas (`CREATE TABLE IF NOT EXISTS`) definidas en `database.sql` y `kv_storage`.
 * 2. Detecta columnas nuevas en las definiciones de tablas y ejecuta `ALTER TABLE ... ADD COLUMN`
 *    automáticamente sin borrar ni modificar ningún registro existente.
 */
function ensureDatabaseSchema(string $rootTarget): array {
    $stats = [
        'connected' => false,
        'tables_verified' => 0,
        'columns_added' => 0,
        'details' => [],
    ];

    try {
        $pdo = getSafeDbConnection();
        if (!$pdo) {
            $stats['details'][] = 'Aviso BD: Conexión MySQL no disponible en este momento. Archivos sincronizados con éxito.';
            return $stats;
        }
        $stats['connected'] = true;
        kvInit($pdo);
        $stats['tables_verified']++;

        $sqlFile = $rootTarget . '/database.sql';
        if (!file_exists($sqlFile)) {
            return $stats;
        }

        $sqlContent = (string)file_get_contents($sqlFile);
        if ($sqlContent === '') {
            return $stats;
        }

        // Extraer todos los bloques CREATE TABLE IF NOT EXISTS `tabla` ( ... ) ENGINE=...;
        $pattern = '/CREATE\s+TABLE\s+IF\s+NOT\s+EXISTS\s+`?([a-zA-Z0-9_]+)`?\s*\((.*?)\)\s*ENGINE=[^;]+;/is';
        if (preg_match_all($pattern, $sqlContent, $matches, PREG_SET_ORDER)) {
            foreach ($matches as $m) {
                $fullCreateSql = $m[0];
                $tableName = $m[1];
                $bodyLinesRaw = $m[2];

                // 1. Asegurar que la tabla exista (no toca datos si ya existe)
                $pdo->exec($fullCreateSql);
                $stats['tables_verified']++;

                // 2. Consultar columnas actuales de la tabla en MySQL
                $colStmt = $pdo->prepare("
                    SELECT COLUMN_NAME
                    FROM INFORMATION_SCHEMA.COLUMNS
                    WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = :tname
                ");
                $colStmt->execute([':tname' => $tableName]);
                $existingCols = array_map('strtolower', $colStmt->fetchAll(PDO::FETCH_COLUMN) ?: []);
                $existingSet = array_flip($existingCols);

                // 3. Revisar cada línea de columna del CREATE TABLE para detectar columnas nuevas
                $lines = preg_split('/\r\n|\r|\n/', $bodyLinesRaw) ?: [];
                foreach ($lines as $line) {
                    $trimmed = trim($line);
                    $trimmed = rtrim($trimmed, ',');
                    if ($trimmed === '') continue;

                    // Ignorar PRIMARY KEY, UNIQUE KEY, KEY, CONSTRAINT, INDEX
                    if (preg_match('/^(PRIMARY\s+KEY|UNIQUE\s+KEY|KEY|INDEX|CONSTRAINT|FOREIGN\s+KEY)\b/i', $trimmed)) {
                        continue;
                    }

                    if (preg_match('/^`([a-zA-Z0-9_]+)`\s+(.+)$/i', $trimmed, $colMatch)) {
                        $colName = $colMatch[1];
                        $colDef = $colMatch[2];
                        if (!isset($existingSet[strtolower($colName)])) {
                            try {
                                $pdo->exec("ALTER TABLE `{$tableName}` ADD COLUMN `{$colName}` {$colDef}");
                                $stats['columns_added']++;
                                $stats['details'][] = "Columna nueva creada: {$tableName}.{$colName}";
                            } catch (Throwable $colErr) {
                                // Ignorar si ya existe o restricción específica
                            }
                        }
                    }
                }
            }
        }
    } catch (Throwable $e) {
        $stats['details'][] = 'Aviso BD: ' . $e->getMessage();
    }

    return $stats;
}

function recursiveDeleteDir(string $dir): void {
    if (!file_exists($dir)) return;
    $items = @scandir($dir);
    if (!is_array($items)) return;
    foreach ($items as $item) {
        if ($item === '.' || $item === '..') continue;
        $full = $dir . '/' . $item;
        if (is_dir($full)) {
            recursiveDeleteDir($full);
        } else {
            @unlink($full);
        }
    }
    @rmdir($dir);
}

function readLocalVersion(string $rootTarget): ?array {
    $vFile = $rootTarget . '/version.json';
    if (!file_exists($vFile)) return null;
    $raw = @file_get_contents($vFile);
    if (!is_string($raw) || $raw === '') return null;
    $parsed = json_decode($raw, true);
    return is_array($parsed) ? $parsed : null;
}

switch ($action) {
    case 'check':
        $installed = readLocalVersion($rootTarget);
        $rawVersionUrl = "https://raw.githubusercontent.com/$repo/$branch/release/version.json";
        $remoteVersionRaw = fetchRemoteData($rawVersionUrl, 15);
        $remoteVersion = $remoteVersionRaw ? json_decode($remoteVersionRaw, true) : null;

        // También consultar último commit de GitHub como respaldo informativo
        $commitUrl = "https://api.github.com/repos/$repo/commits/$branch";
        $commitRaw = fetchRemoteData($commitUrl, 15);
        $commitData = $commitRaw ? json_decode($commitRaw, true) : null;

        if (!is_array($remoteVersion) && (!is_array($commitData) || !isset($commitData['sha']))) {
            sendResponse([
                'success' => false,
                'error' => 'No se pudo consultar GitHub desde el servidor.'
            ], 502);
        }

        $latestBuildId = is_array($remoteVersion) && isset($remoteVersion['buildId'])
            ? (string)$remoteVersion['buildId']
            : substr((string)($commitData['sha'] ?? ''), 0, 7);

        $latestMessage = is_array($remoteVersion) && !empty($remoteVersion['message'])
            ? (string)$remoteVersion['message']
            : explode("\n", (string)($commitData['commit']['message'] ?? 'Actualización disponible'))[0];

        $latestDate = is_array($remoteVersion) && !empty($remoteVersion['builtAt'])
            ? (string)$remoteVersion['builtAt']
            : (string)($commitData['commit']['author']['date'] ?? date('c'));

        $installedBuildId = is_array($installed) && isset($installed['buildId']) ? (string)$installed['buildId'] : null;
        if ($installedBuildId === null) {
            $updateAvailable = true;
        } elseif (ctype_digit($installedBuildId) && ctype_digit($latestBuildId) && strlen($installedBuildId) === 14 && strlen($latestBuildId) === 14) {
            $updateAvailable = $latestBuildId > $installedBuildId;
        } else {
            $updateAvailable = $installedBuildId !== $latestBuildId;
        }

        sendResponse([
            'success' => true,
            'installed_build' => $installedBuildId,
            'installed' => $installed,
            'remote' => $remoteVersion,
            'latest_commit' => $latestBuildId,
            'full_sha' => (string)($commitData['sha'] ?? $latestBuildId),
            'message' => $latestMessage,
            'date' => $latestDate,
            'update_available' => $updateAvailable,
            'capabilities' => [
                'curl' => function_exists('curl_init'),
                'writable' => is_writable($rootTarget),
                'mode' => 'manifest-sha256-direct',
            ],
        ]);
        break;

    case 'backup':
        if ($_SERVER['REQUEST_METHOD'] !== 'POST') {
            sendResponse(['success' => false, 'error' => 'Método POST requerido'], 405);
        }
        if (!isAuthorizedForDeploy()) {
            sendResponse([
                'success' => false,
                'error' => 'Autorización denegada: inicia sesión como Administrador o verifica tu PIN maestro.'
            ], 403);
        }
        try {
            $pdo = getSafeDbConnection();
            if (!$pdo) {
                sendResponse(['success' => false, 'error' => 'Conexión MySQL no disponible para crear respaldo.'], 503);
            }
            $installed = readLocalVersion($rootTarget);
            $installedBuildId = is_array($installed) && isset($installed['buildId']) ? (string)$installed['buildId'] : '';
            $backup = kvCreateBackup($pdo, 'manual', $installedBuildId);
            sendResponse([
                'success' => true,
                'backup' => $backup,
                'message' => "Respaldo #{$backup['id']} guardado en MySQL ({$backup['keys_count']} claves protegidas).",
            ]);
        } catch (Throwable $e) {
            sendResponse(['success' => false, 'error' => 'Error creando respaldo: ' . $e->getMessage()], 500);
        }
        break;

    case 'list_backups':
        if (!isAuthorizedForDeploy()) {
            sendResponse([
                'success' => false,
                'error' => 'Autorización denegada: inicia sesión como Administrador o verifica tu PIN maestro.'
            ], 403);
        }
        try {
            $pdo = getSafeDbConnection();
            if (!$pdo) {
                sendResponse(['success' => false, 'error' => 'Conexión MySQL no disponible.'], 503);
            }
            $backups = kvListBackups($pdo, 15);
            sendResponse([
                'success' => true,
                'backups' => $backups,
            ]);
        } catch (Throwable $e) {
            sendResponse(['success' => false, 'error' => 'Error listando respaldos: ' . $e->getMessage()], 500);
        }
        break;

    case 'download_backup':
        if (!isAuthorizedForDeploy()) {
            sendResponse([
                'success' => false,
                'error' => 'Autorización denegada: inicia sesión como Administrador o verifica tu PIN maestro.'
            ], 403);
        }
        try {
            $pdo = getSafeDbConnection();
            if (!$pdo) {
                sendResponse(['success' => false, 'error' => 'Conexión MySQL no disponible.'], 503);
            }
            $backupId = isset($_GET['id']) ? (int)$_GET['id'] : 0;
            if ($backupId > 0) {
                $found = kvGetBackupById($pdo, $backupId);
                if (!$found) {
                    sendResponse(['success' => false, 'error' => 'Respaldo no encontrado.'], 404);
                }
                sendResponse([
                    'success' => true,
                    'backup' => [
                        'format'     => 'khalessi-erp-backup-v1',
                        'id'         => $found['id'],
                        'label'      => $found['label'],
                        'build_id'   => $found['build_id'],
                        'keys_count' => $found['keys_count'],
                        'created_at' => $found['created_at'],
                        'snapshot'   => $found['snapshot'],
                    ],
                ]);
            } else {
                $installed = readLocalVersion($rootTarget);
                $installedBuildId = is_array($installed) && isset($installed['buildId']) ? (string)$installed['buildId'] : '';
                $snapshot = kvExportLiveSnapshot($pdo);
                sendResponse([
                    'success' => true,
                    'backup' => [
                        'format'     => 'khalessi-erp-backup-v1',
                        'id'         => null,
                        'label'      => 'export-live',
                        'build_id'   => $installedBuildId,
                        'keys_count' => count($snapshot),
                        'created_at' => gmdate('c'),
                        'snapshot'   => $snapshot,
                    ],
                ]);
            }
        } catch (Throwable $e) {
            sendResponse(['success' => false, 'error' => 'Error descargando respaldo: ' . $e->getMessage()], 500);
        }
        break;

    case 'restore_backup':
        if ($_SERVER['REQUEST_METHOD'] !== 'POST') {
            sendResponse(['success' => false, 'error' => 'Método POST requerido'], 405);
        }
        if (!isAuthorizedForDeploy()) {
            sendResponse([
                'success' => false,
                'error' => 'Autorización denegada: inicia sesión como Administrador o verifica tu PIN maestro.'
            ], 403);
        }
        try {
            $pdo = getSafeDbConnection();
            if (!$pdo) {
                sendResponse(['success' => false, 'error' => 'Conexión MySQL no disponible para restaurar respaldo.'], 503);
            }
            $rawBody = file_get_contents('php://input');
            $body = json_decode($rawBody ?: '{}', true);
            if (!is_array($body)) {
                sendResponse(['success' => false, 'error' => 'Cuerpo JSON inválido.'], 400);
            }

            $installed = readLocalVersion($rootTarget);
            $installedBuildId = is_array($installed) && isset($installed['buildId']) ? (string)$installed['buildId'] : '';

            $snapshotToRestore = null;
            $sourceLabel = '';
            $backupId = isset($body['backup_id']) ? (int)$body['backup_id'] : 0;

            if ($backupId > 0) {
                $found = kvGetBackupById($pdo, $backupId);
                if (!$found || empty($found['snapshot'])) {
                    sendResponse(['success' => false, 'error' => 'El respaldo seleccionado no existe o está vacío.'], 404);
                }
                $snapshotToRestore = $found['snapshot'];
                $sourceLabel = "respaldo #{$backupId} ({$found['label']})";
            } elseif (isset($body['snapshot']) && is_array($body['snapshot'])) {
                $snapshotToRestore = $body['snapshot'];
                $sourceLabel = 'archivo JSON subido';
            } else {
                sendResponse(['success' => false, 'error' => 'Debes indicar backup_id o enviar snapshot válido.'], 400);
            }

            $result = kvRestoreBackupSnapshot($pdo, $snapshotToRestore, $installedBuildId);
            $safetyId = $result['safety_backup']['id'] ?? '';
            sendResponse([
                'success'       => true,
                'restored_keys' => $result['restored_keys'],
                'safety_backup' => $result['safety_backup'],
                'message'       => "Restauración completada desde {$sourceLabel}: {$result['restored_keys']} claves restauradas (respaldo previo #{$safetyId} guardado).",
            ]);
        } catch (Throwable $e) {
            sendResponse(['success' => false, 'error' => 'Error al restaurar respaldo: ' . $e->getMessage()], 500);
        }
        break;

    case 'delete_backup':
        if ($_SERVER['REQUEST_METHOD'] !== 'POST') {
            sendResponse(['success' => false, 'error' => 'Método POST requerido'], 405);
        }
        if (!isAuthorizedForDeploy()) {
            sendResponse([
                'success' => false,
                'error' => 'Autorización denegada: inicia sesión como Administrador o verifica tu PIN maestro.'
            ], 403);
        }
        try {
            $pdo = getSafeDbConnection();
            if (!$pdo) {
                sendResponse(['success' => false, 'error' => 'Conexión MySQL no disponible.'], 503);
            }
            $rawBody = file_get_contents('php://input');
            $body = json_decode($rawBody ?: '{}', true);
            $backupId = is_array($body) && isset($body['backup_id']) ? (int)$body['backup_id'] : 0;
            if ($backupId <= 0) {
                sendResponse(['success' => false, 'error' => 'ID de respaldo inválido.'], 400);
            }
            $deleted = kvDeleteBackup($pdo, $backupId);
            sendResponse([
                'success' => $deleted,
                'message' => $deleted ? "Respaldo #{$backupId} eliminado." : 'Respaldo no encontrado.',
            ], $deleted ? 200 : 404);
        } catch (Throwable $e) {
            sendResponse(['success' => false, 'error' => 'Error eliminando respaldo: ' . $e->getMessage()], 500);
        }
        break;

    case 'deploy':
        if ($_SERVER['REQUEST_METHOD'] !== 'POST') {
            sendResponse(['success' => false, 'error' => 'Método POST requerido'], 405);
        }

        if (!isAuthorizedForDeploy()) {
            sendResponse([
                'success' => false,
                'error' => 'Autorización denegada: inicia sesión como Administrador o verifica tu PIN maestro.'
            ], 403);
        }

        if (!checkDirectoryWritable($rootTarget)) {
            sendResponse([
                'success' => false,
                'error' => 'El directorio raíz del ERP (' . $rootTarget . ') no tiene permisos de escritura.'
            ], 500);
        }

        $steps = [];
        $stageDir = null;

        try {
            // Intentar descargar release/manifest.json desde raw.githubusercontent.com con cache-buster;
            // si GitHub aún no lo propaga por CDN, respaldar vía GitHub REST API contents.
            $manifestUrl = "https://raw.githubusercontent.com/$repo/$branch/release/manifest.json";
            $manifestRaw = fetchRemoteData($manifestUrl, 30);
            $manifest = $manifestRaw ? json_decode($manifestRaw, true) : null;

            if (!is_array($manifest) || !isset($manifest['files']) || !is_array($manifest['files'])) {
                $apiManifestUrl = "https://api.github.com/repos/$repo/contents/release/manifest.json?ref=$branch";
                $apiRaw = fetchRemoteData($apiManifestUrl, 30);
                if ($apiRaw) {
                    $apiJson = json_decode($apiRaw, true);
                    if (is_array($apiJson) && isset($apiJson['content']) && is_string($apiJson['content'])) {
                        $decodedContent = base64_decode(str_replace(["\r", "\n", ' '], '', $apiJson['content']));
                        $manifest = $decodedContent ? json_decode($decodedContent, true) : null;
                    }
                }
            }

            if (!is_array($manifest) || !isset($manifest['files']) || !is_array($manifest['files'])) {
                sendResponse([
                    'success' => false,
                    'error' => 'No se encontró release/manifest.json en GitHub. Ejecuta "npm run release" y sube los cambios a main.'
                ], 500);
            }

            $targetBuildId = (string)($manifest['buildId'] ?? 'latest');
            $manifestFiles = $manifest['files'];
            $steps[] = "Manifiesto remoto verificado: build {$targetBuildId} (" . count($manifestFiles) . " archivos indexados).";

            // 0. Crear respaldo automático de seguridad de kv_storage antes de aplicar la actualización
            try {
                $backupPdo = getSafeDbConnection();
                if ($backupPdo) {
                    $preBackup = kvCreateBackup($backupPdo, 'pre-update', $targetBuildId);
                    $steps[] = "Respaldo automático pre-actualización #{$preBackup['id']} creado en MySQL ({$preBackup['keys_count']} claves protegidas).";
                }
            } catch (Throwable $backupErr) {
                $steps[] = "Aviso respaldo pre-update: " . $backupErr->getMessage();
            }

            // 1. Determinar qué archivos cambiaron comparando SHA-256 local vs remoto
            $toDownload = [];
            $unchangedCount = 0;
            $validAssetNames = [];

            foreach ($manifestFiles as $entry) {
                if (!is_array($entry) || empty($entry['path']) || empty($entry['sha256'])) continue;
                $relPath = ltrim(str_replace('\\', '/', (string)$entry['path']), '/');

                // Seguridad: impedir path traversal y proteger secretos, tokens, datos locales y uploads/
                if (
                    strpos($relPath, '..') !== false ||
                    $relPath === 'api/config.local.php' ||
                    $relPath === 'api/.token_secret.php' ||
                    $relPath === 'api/install.lock' ||
                    strpos($relPath, 'api/.rate_limit/') === 0 ||
                    strpos($relPath, 'api/storage/') === 0 ||
                    strpos($relPath, 'uploads/') === 0 ||
                    $relPath === 'server/config.json' ||
                    $relPath === 'server/.env' ||
                    $relPath === 'server/whatsapp_state.json' ||
                    strpos($relPath, 'server/whatsapp_media/') === 0
                ) {
                    continue;
                }

                if (strpos($relPath, 'assets/') === 0) {
                    $validAssetNames[basename($relPath)] = true;
                }

                $localFile = $rootTarget . '/' . $relPath;
                if (file_exists($localFile) && is_file($localFile)) {
                    $localHash = @hash_file('sha256', $localFile);
                    if ($localHash !== false && hash_equals(strtolower((string)$entry['sha256']), strtolower($localHash))) {
                        $unchangedCount++;
                        continue;
                    }
                }

                $toDownload[] = [
                    'path' => $relPath,
                    'sha256' => strtolower((string)$entry['sha256']),
                    'size' => (int)($entry['size'] ?? 0),
                ];
            }

            $steps[] = "Comparación SHA-256 completada: " . count($toDownload) . " archivos por actualizar, {$unchangedCount} idénticos omitidos.";

            // 2. Directorio de staging DENTRO del proyecto (evita bloqueos de open_basedir en /tmp)
            $stageDir = $rootTarget . '/.kh_update_stage_' . time() . '_' . mt_rand(100, 999);
            if (!is_dir($stageDir) && !@mkdir($stageDir, 0755, true)) {
                sendResponse([
                    'success' => false,
                    'error' => 'No se pudo crear el directorio temporal de staging en ' . $stageDir
                ], 500);
            }

            // 3. Descargar archivos nuevos/modificados en paralelo y verificar integridad SHA-256
            $rawBase = "https://raw.githubusercontent.com/$repo/$branch/release/";
            $cdnBase = "https://cdn.jsdelivr.net/gh/$repo@$branch/release/";
            $deferredEntries = []; // index.html se aplica al final para transición atómica
            $updatedCount = 0;

            $batchRequests = [];
            foreach ($toDownload as $item) {
                $relPath = $item['path'];
                $encodedPath = implode('/', array_map('rawurlencode', explode('/', $relPath)));
                $batchRequests[] = [
                    'key' => $relPath,
                    'url' => $rawBase . $encodedPath,
                    'fallbackUrl' => $cdnBase . $encodedPath,
                ];
            }

            $downloadedMap = fetchRemoteBatch($batchRequests, 5, 45);

            foreach ($toDownload as $item) {
                $relPath = $item['path'];
                $data = $downloadedMap[$relPath] ?? null;
                if ($data === null) {
                    if ($stageDir) recursiveDeleteDir($stageDir);
                    sendResponse([
                        'success' => false,
                        'error' => "Error al descargar el archivo '{$relPath}' desde GitHub.",
                        'steps' => $steps,
                    ], 502);
                }

                $downloadedHash = strtolower(hash('sha256', $data));
                if (!hash_equals($item['sha256'], $downloadedHash)) {
                    if ($stageDir) recursiveDeleteDir($stageDir);
                    sendResponse([
                        'success' => false,
                        'error' => "Fallo de verificación SHA-256 en '{$relPath}' (descarga corrupta o caché intermedia).",
                        'steps' => $steps,
                    ], 502);
                }

                $stageFile = $stageDir . '/' . $relPath;
                $stageParent = dirname($stageFile);
                if (!is_dir($stageParent)) {
                    @mkdir($stageParent, 0755, true);
                }
                if (@file_put_contents($stageFile, $data) === false) {
                    if ($stageDir) recursiveDeleteDir($stageDir);
                    sendResponse([
                        'success' => false,
                        'error' => "No se pudo escribir en staging: {$relPath}",
                        'steps' => $steps,
                    ], 500);
                }
            }

            // 4. Promover archivos desde staging al directorio raíz de forma atómica (assets y API primero, index.html al final)
            $failedCopies = [];
            $promoteFile = static function (string $srcFile, string $dstFile): bool {
                $dstParent = dirname($dstFile);
                if (!is_dir($dstParent)) {
                    @mkdir($dstParent, 0755, true);
                }
                // Escritura atómica vía archivo temporal + rename para no dejar archivos .php/.js a medio escribir
                $tmpDst = $dstFile . '.kh_new_' . mt_rand(1000, 9999);
                if (@copy($srcFile, $tmpDst)) {
                    if (@rename($tmpDst, $dstFile)) {
                        @touch($dstFile);
                        if (substr($dstFile, -4) === '.php' && function_exists('opcache_invalidate')) {
                            @opcache_invalidate($dstFile, true);
                        }
                        return true;
                    }
                    @unlink($tmpDst);
                }
                if (@copy($srcFile, $dstFile)) {
                    @touch($dstFile);
                    if (substr($dstFile, -4) === '.php' && function_exists('opcache_invalidate')) {
                        @opcache_invalidate($dstFile, true);
                    }
                    return true;
                }
                return false;
            };

            foreach ($toDownload as $item) {
                $relPath = $item['path'];
                if ($relPath === 'index.html') {
                    $deferredEntries[] = $relPath;
                    continue;
                }
                $srcFile = $stageDir . '/' . $relPath;
                $dstFile = $rootTarget . '/' . $relPath;
                if ($promoteFile($srcFile, $dstFile)) {
                    $updatedCount++;
                } else {
                    $failedCopies[] = $relPath;
                }
            }

            foreach ($deferredEntries as $relPath) {
                $srcFile = $stageDir . '/' . $relPath;
                $dstFile = $rootTarget . '/' . $relPath;
                if ($promoteFile($srcFile, $dstFile)) {
                    $updatedCount++;
                } else {
                    $failedCopies[] = $relPath;
                }
            }

            if (!empty($failedCopies)) {
                if ($stageDir) {
                    recursiveDeleteDir($stageDir);
                }
                sendResponse([
                    'success' => false,
                    'error' => 'No se pudieron reemplazar ' . count($failedCopies) . ' archivo(s) por permisos o bloqueo: ' . implode(', ', array_slice($failedCopies, 0, 5)),
                    'failed_files' => $failedCopies,
                    'steps' => $steps,
                ], 500);
            }

            // Actualizar manifest.json y version.json locales al final
            if (!empty($manifestRaw)) {
                @file_put_contents($rootTarget . '/manifest.json', $manifestRaw);
            }
            $versionUrl = "https://raw.githubusercontent.com/$repo/$branch/release/version.json";
            $remoteVersionRaw = fetchRemoteData($versionUrl, 15);
            if ($remoteVersionRaw) {
                @file_put_contents($rootTarget . '/version.json', $remoteVersionRaw);
                $updatedCount++;
            }

            if ($stageDir) {
                recursiveDeleteDir($stageDir);
            }

            // 5. Limpiar chunks antiguos de /assets que ya no forman parte del build actual
            $cleanedAssets = 0;
            $assetsDir = $rootTarget . '/assets';
            if (is_dir($assetsDir) && !empty($validAssetNames)) {
                $existingAssets = @scandir($assetsDir);
                if (is_array($existingAssets)) {
                    foreach ($existingAssets as $assetFile) {
                        if ($assetFile === '.' || $assetFile === '..') continue;
                        if (!isset($validAssetNames[$assetFile])) {
                            $fullAssetPath = $assetsDir . '/' . $assetFile;
                            if (is_file($fullAssetPath) && @unlink($fullAssetPath)) {
                                $cleanedAssets++;
                            }
                        }
                    }
                }
            }
            if ($cleanedAssets > 0) {
                $steps[] = "Limpieza de caché: {$cleanedAssets} chunks antiguos eliminados de /assets.";
            }

            // 6. Limpiar OPcache de PHP para que los archivos .php actualizados surtan efecto inmediato
            if (function_exists('opcache_reset')) {
                @opcache_reset();
            }

            // 6b. Reiniciar automáticamente el servidor Node.js (Phusion Passenger en cPanel) si se actualizó /server
            $serverTmpDir = $rootTarget . '/server/tmp';
            if (is_dir($rootTarget . '/server')) {
                if (!is_dir($serverTmpDir)) {
                    @mkdir($serverTmpDir, 0755, true);
                }
                if (@file_put_contents($serverTmpDir . '/restart.txt', "restart " . gmdate('c') . "\n") !== false) {
                    @touch($serverTmpDir . '/restart.txt');
                    $steps[] = 'Servidor Node.js (WhatsApp / SSE) reiniciado automáticamente (server/tmp/restart.txt).';
                }
            }

            // 7. Ejecutar auto-migración no destructiva de Base de Datos MySQL
            $dbStats = ensureDatabaseSchema($rootTarget);
            if ($dbStats['connected']) {
                $steps[] = "Base de datos verificada: {$dbStats['tables_verified']} tablas comprobadas, {$dbStats['columns_added']} columnas nuevas creadas (datos 100% intactos).";
                foreach ($dbStats['details'] as $detail) {
                    $steps[] = "  ↳ {$detail}";
                }
            }

            sendResponse([
                'success' => true,
                'message' => '¡Actualización en caliente aplicada directamente desde GitHub!',
                'build_id' => $targetBuildId,
                'files_updated' => $updatedCount,
                'files_unchanged' => $unchangedCount,
                'files_cleaned' => $cleanedAssets,
                'db_migration' => $dbStats,
                'steps' => $steps,
            ]);
        } catch (Throwable $e) {
            if ($stageDir) {
                recursiveDeleteDir($stageDir);
            }
            sendResponse([
                'success' => false,
                'error' => 'Error durante la actualización: ' . $e->getMessage(),
                'steps' => $steps,
            ], 500);
        }
        break;

    default:
        sendResponse(['success' => false, 'error' => 'Acción no válida'], 400);
        break;
}
