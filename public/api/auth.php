<?php
/**
 * Autenticación real en servidor para personal ERP (sesión en cookie HttpOnly; Secure; SameSite=Strict).
 *
 * Rutas soportadas:
 *   GET    /api/auth.php                           -> Verifica sesión activa (cookie HttpOnly / X-ERP-Token)
 *   GET    /api/auth.php?action=check-route&path=  -> Verifica si una ruta/host coincide con el acceso ERP sin exponer la ruta configurada
 *   POST   /api/auth.php  {"pin","totpCode"?}      -> Valida credencial + 2FA TOTP (si aplica) y emite cookie HttpOnly
 *   POST   /api/auth.php  {"action":"logout"}      -> Cierra sesión y revoca cookie HttpOnly
 *   DELETE /api/auth.php                           -> Cierra sesión y revoca cookie HttpOnly
 */

require_once __DIR__ . '/config.php';
require_once __DIR__ . '/storage-lib.php';

header('Cache-Control: no-store, no-cache, must-revalidate, max-age=0');
header('X-Robots-Tag: noindex, nofollow');

$method = $_SERVER['REQUEST_METHOD'] ?? 'GET';

// --- Cierre de sesión (DELETE) ---
if ($method === 'DELETE') {
    clearErpSessionCookie();
    sendResponse(['success' => true, 'loggedOut' => true]);
}

$pdo = getDbConnection();
kvInit($pdo);
$securityConfig = khGetSecurityConfig($pdo);

// --- Consultas GET (verificación de ruta o estado de sesión) ---
if ($method === 'GET') {
    $action = isset($_GET['action']) ? trim((string)$_GET['action']) : '';

    if ($action === 'check-route') {
        $candidatePath = isset($_GET['path']) ? (string)$_GET['path'] : '/';
        $candidatePath = strtolower(trim($candidatePath));
        $candidatePath = '/' . ltrim($candidatePath, '/');
        $candidatePathNoSlash = rtrim($candidatePath, '/') ?: '/';

        $candidateHost = isset($_GET['host']) && trim((string)$_GET['host']) !== ''
            ? strtolower(trim((string)$_GET['host']))
            : strtolower(trim((string)($_SERVER['HTTP_HOST'] ?? '')));
        $candidateHost = preg_replace('/:\d+$/', '', $candidateHost) ?? $candidateHost;

        $configuredPath = $securityConfig['adminPath']; // ej. /admin o /khalessi-ops
        $configuredSubdomain = $securityConfig['adminSubdomain']; // ej. erp.tudominio.com
        $blockDefaultAdmin = (bool)$securityConfig['blockDefaultAdminPath'];
        $restrictToSubdomain = (bool)$securityConfig['restrictAdminToSubdomain'] && $configuredSubdomain !== '';

        $isAdminSubdomain = $configuredSubdomain !== '' && strcasecmp($candidateHost, $configuredSubdomain) === 0;
        $matchesConfiguredPath =
            $candidatePathNoSlash === $configuredPath ||
            strpos($candidatePathNoSlash, $configuredPath . '/') === 0;
        $matchesDefaultAdmin =
            $candidatePathNoSlash === '/admin' ||
            strpos($candidatePathNoSlash, '/admin/') === 0;

        $isAdminRoute = false;
        if ($isAdminSubdomain) {
            $isAdminRoute = true;
        } elseif (!$restrictToSubdomain) {
            if ($matchesConfiguredPath) {
                $isAdminRoute = true;
            } elseif ($matchesDefaultAdmin && !$blockDefaultAdmin) {
                $isAdminRoute = true;
            }
        }

        sendResponse([
            'success'                  => true,
            'isAdminRoute'             => $isAdminRoute,
            'isAdminSubdomain'         => $isAdminSubdomain,
            'restrictAdminToSubdomain' => $restrictToSubdomain,
            'requireAdminTotp'         => (bool)$securityConfig['requireAdminTotp'],
            'cloudflareAccessEnabled'  => (bool)$securityConfig['cloudflareAccessEnabled'],
        ]);
    }

    // Verificación de sesión actual (cookie HttpOnly o header X-ERP-Token)
    $token = requestToken();
    $payload = $token !== '' ? verifyStaffToken($token) : null;
    $viaCookie = !empty($_COOKIE[KH_SESSION_COOKIE]);
    $cfEmail = !empty($_SERVER['HTTP_CF_ACCESS_AUTHENTICATED_USER_EMAIL'])
        ? trim((string)$_SERVER['HTTP_CF_ACCESS_AUTHENTICATED_USER_EMAIL'])
        : null;

    if ($payload === null) {
        if ($viaCookie) {
            clearErpSessionCookie();
        }
        sendResponse([
            'success'               => true,
            'authenticated'         => false,
            'user'                  => null,
            'expires'               => null,
            'viaCookie'             => false,
            'cloudflareAccessEmail' => $cfEmail,
        ]);
    }

    sendResponse([
        'success'               => true,
        'authenticated'         => true,
        'user'                  => [
            'id'     => (string)($payload['uid'] ?? ''),
            'name'   => (string)($payload['name'] ?? 'Colaborador'),
            'roleId' => (string)($payload['roleId'] ?? 'role-admin'),
        ],
        'expires'               => (int)($payload['exp'] ?? 0),
        'viaCookie'             => $viaCookie,
        'cloudflareAccessEmail' => $cfEmail,
    ]);
}

if ($method !== 'POST') {
    sendResponse(['success' => false, 'error' => 'Método no permitido'], 405);
}

$input = json_decode(file_get_contents('php://input'), true);
if (!is_array($input)) {
    $input = [];
}

if (($input['action'] ?? '') === 'logout') {
    clearErpSessionCookie();
    sendResponse(['success' => true, 'loggedOut' => true]);
}

// --- Verificación TOTP (Google Authenticator) en servidor con reloj NTP exacto ---
if (($input['action'] ?? '') === 'verify_totp') {
    $token = requestToken();
    $sessionPayload = $token !== '' ? verifyStaffToken($token) : null;
    if ($sessionPayload === null) {
        sendResponse(['success' => false, 'valid' => false, 'error' => 'Sesión no autenticada'], 401);
    }

    $candidateTotp = isset($input['totpCode']) ? preg_replace('/\D/', '', (string)$input['totpCode']) : '';
    if (strlen($candidateTotp) !== 6) {
        sendResponse([
            'success'      => true,
            'valid'        => false,
            'source'       => null,
            'serverTimeMs' => time() * 1000,
        ]);
    }

    $uid = (string)($sessionPayload['uid'] ?? '');
    $matchedSource = null;

    $hrRaw = kvGet($pdo, 'gastro_erp_hr_v1');
    if ($hrRaw !== null) {
        $hrData = json_decode($hrRaw, true);
        if (is_array($hrData)) {
            $hrPolicy = is_array($hrData['securityPolicy'] ?? null)
                ? $hrData['securityPolicy']
                : (is_array($hrData['settings'] ?? null) ? $hrData['settings'] : []);

            $allowMaster = array_key_exists('allowMasterTotpUnlock', $hrPolicy)
                ? !empty($hrPolicy['allowMasterTotpUnlock'])
                : true;
            $masterSecret = trim((string)($hrPolicy['masterTotpSecret'] ?? ''));

            if ($allowMaster && $masterSecret !== '' && khVerifyTotpCode($masterSecret, $candidateTotp, 1)) {
                $matchedSource = 'master';
            }

            if ($matchedSource === null) {
                $allowPersonal = array_key_exists('allowPersonalTotpUnlock', $hrPolicy)
                    ? !empty($hrPolicy['allowPersonalTotpUnlock'])
                    : true;
                if ($allowPersonal) {
                    $profiles = is_array($hrData['profiles'] ?? null) ? $hrData['profiles'] : [];
                    foreach ($profiles as $prof) {
                        if (!is_array($prof)) continue;
                        if ($uid !== '' && (string)($prof['userId'] ?? '') !== $uid) continue;
                        if (!empty($prof['totpEnabled']) && !empty($prof['personalTotpSecret'])) {
                            if (khVerifyTotpCode((string)$prof['personalTotpSecret'], $candidateTotp, 1)) {
                                $matchedSource = 'personal';
                                break;
                            }
                        }
                    }
                }
            }
        }
    }

    // Anti-replay: evitar reutilizar el mismo código TOTP en la misma ventana de 30s
    if ($matchedSource !== null) {
        $replayKey = hash('sha256', 'totp_used:' . $uid . ':' . $matchedSource . ':' . $candidateTotp);
        $replayFile = getRateLimitFileForKey($replayKey);
        $now = time();
        if (is_file($replayFile)) {
            $usedAt = (int)@file_get_contents($replayFile);
            if ($usedAt > 0 && ($now - $usedAt) < 90) {
                sendResponse([
                    'success'      => true,
                    'valid'        => false,
                    'source'       => null,
                    'error'        => 'Código 2FA ya utilizado. Espera el siguiente código.',
                    'serverTimeMs' => $now * 1000,
                ]);
            }
        }
        @file_put_contents($replayFile, (string)$now, LOCK_EX);
    }

    sendResponse([
        'success'      => true,
        'valid'        => $matchedSource !== null,
        'source'       => $matchedSource,
        'serverTimeMs' => time() * 1000,
    ]);
}

// --- Rate limiting estricto en login (IP + credencial) ---
$authMaxAttempts = max(3, min(20, (int)($securityConfig['loginMaxAttempts'] ?? 5)));
$authWindowSeconds = max(60, min(7200, ((int)($securityConfig['loginLockoutMinutes'] ?? 15)) * 60));

function getClientIpRaw(): string {
    $trustCf = (defined('TRUST_CLOUDFLARE_IP') && TRUST_CLOUDFLARE_IP)
        || getenv('TRUST_CLOUDFLARE_IP') === '1';
    if ($trustCf && !empty($_SERVER['HTTP_CF_CONNECTING_IP'])) {
        $cfIp = trim((string)$_SERVER['HTTP_CF_CONNECTING_IP']);
        if (filter_var($cfIp, FILTER_VALIDATE_IP)) {
            return $cfIp;
        }
    }
    return (string)($_SERVER['REMOTE_ADDR'] ?? 'unknown');
}

function getRateLimitFileForKey(string $keyHash): string {
    $dir = __DIR__ . '/.rate_limit';
    if (!is_dir($dir)) {
        @mkdir($dir, 0750, true);
    }
    if (is_dir($dir) && is_writable($dir)) {
        return $dir . '/auth_' . $keyHash . '.json';
    }
    return rtrim(sys_get_temp_dir(), '/\\') . DIRECTORY_SEPARATOR . 'kh_auth_' . $keyHash . '.json';
}

function readRecentAttempts(string $file, int $windowSeconds): array {
    if (!is_file($file)) return [];
    $raw = @file_get_contents($file);
    $data = $raw ? json_decode($raw, true) : null;
    if (!is_array($data) || !isset($data['attempts']) || !is_array($data['attempts'])) return [];
    $now = time();
    return array_values(array_filter($data['attempts'], fn($ts) => is_int($ts) && ($now - $ts) < $windowSeconds));
}

function checkRateLimitStrict(string $ipHash, string $credHash, int $maxAttempts, int $windowSeconds): void {
    $now = time();
    foreach ([$ipHash, $credHash] as $bucket) {
        if ($bucket === '') continue;
        $file = getRateLimitFileForKey($bucket);
        $attempts = readRecentAttempts($file, $windowSeconds);
        if (count($attempts) >= $maxAttempts) {
            $oldest = min($attempts);
            $retryAfter = max(1, $windowSeconds - ($now - $oldest));
            $mins = max(1, (int)ceil($retryAfter / 60));
            header('Retry-After: ' . $retryAfter);
            sendResponse([
                'success'           => false,
                'lockedOut'         => true,
                'retryAfterSeconds' => $retryAfter,
                'remainingAttempts' => 0,
                'error'             => "Demasiados intentos fallidos. Acceso bloqueado temporalmente por {$mins} min.",
            ], 429);
        }
    }
}

function recordFailedAttemptStrict(string $ipHash, string $credHash, int $maxAttempts, int $windowSeconds): int {
    $now = time();
    $maxCount = 0;
    foreach ([$ipHash, $credHash] as $bucket) {
        if ($bucket === '') continue;
        $file = getRateLimitFileForKey($bucket);
        $attempts = readRecentAttempts($file, $windowSeconds);
        $attempts[] = $now;
        @file_put_contents($file, json_encode(['attempts' => $attempts]), LOCK_EX);
        if (count($attempts) > $maxCount) {
            $maxCount = count($attempts);
        }
    }
    return max(0, $maxAttempts - $maxCount);
}

function clearRateLimitStrict(string $ipHash, string $credHash): void {
    foreach ([$ipHash, $credHash] as $bucket) {
        if ($bucket === '') continue;
        $file = getRateLimitFileForKey($bucket);
        if (is_file($file)) {
            @unlink($file);
        }
    }
}

$pin = isset($input['pin']) ? preg_replace('/\D/', '', (string)$input['pin']) : '';
$totpCode = isset($input['totpCode']) ? preg_replace('/\D/', '', (string)$input['totpCode']) : '';

$ipKeyHash = hash('sha256', 'ip:' . getClientIpRaw());
$credKeyHash = $pin !== '' ? hash('sha256', 'cred:' . getClientIpRaw() . ':' . substr($pin, 0, 8)) : '';

checkRateLimitStrict($ipKeyHash, $credKeyHash, $authMaxAttempts, $authWindowSeconds);

function failAuthStrict(string $ipHash, string $credHash, int $maxAttempts, int $windowSeconds, string $message = 'Credencial no autorizada', array $extra = []): void {
    $remaining = recordFailedAttemptStrict($ipHash, $credHash, $maxAttempts, $windowSeconds);
    usleep(220000); // 220ms contra fuerza bruta
    sendResponse(array_merge([
        'success'           => false,
        'error'             => $message,
        'remainingAttempts' => $remaining,
    ], $extra), 401);
}

if (!in_array(strlen($pin), [4, 6, 8], true)) {
    failAuthStrict($ipKeyHash, $credKeyHash, $authMaxAttempts, $authWindowSeconds);
}

$settingsRaw = kvGet($pdo, KH_SETTINGS_KEY);
$matched = null;

if ($settingsRaw !== null) {
    $settings = json_decode($settingsRaw, true);
    $users = is_array($settings) && isset($settings['users']) && is_array($settings['users']) ? $settings['users'] : [];
    foreach ($users as $u) {
        if (isset($u['pin']) && hash_equals(preg_replace('/\D/', '', (string)$u['pin']), $pin)) {
            $matched = $u;
            break;
        }
    }
}

// Respaldo: buscar en tabla relacional `users` de MySQL si existe
if ($matched === null) {
    try {
        $st = $pdo->prepare("SELECT id, name, role, pin, is_active FROM users WHERE pin = :pin LIMIT 1");
        $st->execute([':pin' => $pin]);
        $dbUser = $st->fetch();
        if ($dbUser && (!isset($dbUser['is_active']) || (int)$dbUser['is_active'] === 1)) {
            $roleMap = [
                'superadmin' => 'role-admin',
                'admin'      => 'role-admin',
                'gerente'    => 'role-manager',
                'cajero'     => 'role-cashier',
                'cocina'     => 'role-kitchen',
                'repartidor' => 'role-delivery',
            ];
            $rKey = strtolower((string)($dbUser['role'] ?? 'admin'));
            $matched = [
                'id'     => (string)$dbUser['id'],
                'name'   => (string)$dbUser['name'],
                'roleId' => $roleMap[$rKey] ?? 'role-admin',
                'status' => 'active',
            ];
        }
    } catch (Throwable $e) {
        // Ignorar si la tabla relacional aún no fue creada
    }
}

// Rescate maestro: ADMIN_BOOTSTRAP_PIN definido en config.local.php
if ($matched === null) {
    if (defined('ADMIN_BOOTSTRAP_PIN') && ADMIN_BOOTSTRAP_PIN !== '' && hash_equals((string)ADMIN_BOOTSTRAP_PIN, $pin)) {
        $matched = [
            'id'     => 'bootstrap',
            'name'   => 'Super Administrador',
            'roleId' => 'role-admin',
            'status' => 'active',
        ];
    }
}

if ($matched === null || (isset($matched['status']) && $matched['status'] === 'suspended')) {
    failAuthStrict($ipKeyHash, $credKeyHash, $authMaxAttempts, $authWindowSeconds);
}

$uid = (string)($matched['id'] ?? 'bootstrap');
$uname = (string)($matched['name'] ?? 'Colaborador');
$roleId = (string)($matched['roleId'] ?? 'role-admin');

// --- Verificación 2FA (TOTP) obligatoria en servidor para roles administrativos ---
function isAdministrativeRole(PDO $pdo, string $roleId): bool {
    $lower = strtolower($roleId);
    if (in_array($lower, ['role-admin', 'role-superadmin', 'admin', 'superadmin', 'role-owner'], true)) {
        return true;
    }
    try {
        $rbacRaw = kvGet($pdo, KH_RBAC_KEY);
        if ($rbacRaw !== null) {
            $roles = json_decode($rbacRaw, true);
            if (is_array($roles)) {
                foreach ($roles as $r) {
                    if (is_array($r) && (string)($r['id'] ?? '') === $roleId) {
                        $perms = is_array($r['permissions'] ?? null) ? $r['permissions'] : [];
                        if (in_array('settings:manage', $perms, true) || in_array('settings:roles', $perms, true)) {
                            return true;
                        }
                    }
                }
            }
        }
    } catch (Throwable $e) {
        // ignore
    }
    return false;
}

if (!empty($securityConfig['requireAdminTotp']) && isAdministrativeRole($pdo, $roleId)) {
    $validSecrets = [];
    $hrRaw = kvGet($pdo, 'gastro_erp_hr_v1');
    if ($hrRaw !== null) {
        $hrData = json_decode($hrRaw, true);
        if (is_array($hrData)) {
            $profiles = is_array($hrData['profiles'] ?? null) ? $hrData['profiles'] : [];
            foreach ($profiles as $prof) {
                if (is_array($prof) && (string)($prof['userId'] ?? '') === $uid) {
                    if (!empty($prof['totpEnabled']) && !empty($prof['personalTotpSecret'])) {
                        $validSecrets[] = (string)$prof['personalTotpSecret'];
                    }
                    break;
                }
            }
            $hrSettings = is_array($hrData['securityPolicy'] ?? null)
                ? $hrData['securityPolicy']
                : (is_array($hrData['settings'] ?? null) ? $hrData['settings'] : []);
            if (!empty($hrSettings['allowMasterTotpUnlock']) && !empty($hrSettings['masterTotpSecret'])) {
                $validSecrets[] = (string)$hrSettings['masterTotpSecret'];
            }
        }
    }

    // Solo exigir TOTP si existe al menos una llave TOTP configurada en servidor (evita bloqueo total en bootstrap inicial)
    if (count($validSecrets) > 0) {
        if ($totpCode === '') {
            sendResponse([
                'success'      => false,
                'requiresTotp' => true,
                'message'      => 'Se requiere verificación 2FA (Google Authenticator) para roles administrativos.',
                'user'         => [
                    'id'     => $uid,
                    'name'   => $uname,
                    'roleId' => $roleId,
                ],
            ], 200);
        }

        $totpValid = false;
        foreach ($validSecrets as $sec) {
            if (khVerifyTotpCode($sec, $totpCode, 1)) {
                $totpValid = true;
                break;
            }
        }

        if (!$totpValid) {
            failAuthStrict(
                $ipKeyHash,
                $credKeyHash,
                $authMaxAttempts,
                $authWindowSeconds,
                'Código 2FA (Google Authenticator) inválido o expirado.',
                ['requiresTotp' => true]
            );
        }
    }
}

clearRateLimitStrict($ipKeyHash, $credKeyHash);

$t = createToken($uid, $uname, $roleId);
setErpSessionCookie($t['token'], $t['expires']);

sendResponse([
    'success'   => true,
    'token'     => $t['token'],
    'expires'   => $t['expires'],
    'viaCookie' => true,
    'user'      => [
        'id'     => $uid,
        'name'   => $uname,
        'roleId' => $roleId,
    ],
]);
