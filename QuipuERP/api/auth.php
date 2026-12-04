<?php
declare(strict_types=1);

require_once __DIR__ . '/bootstrap.php';
quipuStartSession();

$method = $_SERVER['REQUEST_METHOD'] ?? 'GET';

if ($method === 'GET') {
    quipuApiOk([
        'authenticated' => quipuIsAdmin(),
        'username' => quipuIsAdmin() ? 'admin' : null,
        'csrfToken' => $_SESSION['csrf_token'],
    ]);
}

if ($method !== 'POST') {
    quipuApiError('METHOD_NOT_ALLOWED', 'Método no permitido.', 405);
}

$body = quipuReadJsonBody();
$action = (string)($body['action'] ?? 'login');

if ($action === 'login') {
    $username = strtolower(trim((string)($body['username'] ?? '')));
    $password = (string)($body['password'] ?? '');
    $admin = quipuLoadAdmin();

    if ($username !== 'admin' || !password_verify($password, $admin['passwordHash'])) {
        usleep(350000);
        quipuApiError('INVALID_CREDENTIALS', 'Usuario o contraseña incorrectos. Solo el usuario admin puede ingresar.', 401, 'warning');
    }

    session_regenerate_id(true);
    $_SESSION['quipu_admin'] = true;
    $_SESSION['quipu_admin_user'] = 'admin';
    $_SESSION['csrf_token'] = bin2hex(random_bytes(32));

    quipuApiOk([
        'authenticated' => true,
        'username' => 'admin',
        'csrfToken' => $_SESSION['csrf_token'],
        'message' => 'Sesión iniciada como admin.',
    ]);
}

if ($action === 'logout') {
    $_SESSION = [];
    if (ini_get('session.use_cookies')) {
        $p = session_get_cookie_params();
        setcookie(session_name(), '', time() - 42000, $p['path'], $p['domain'], $p['secure'], $p['httponly']);
    }
    session_destroy();
    quipuApiOk(['authenticated' => false, 'message' => 'Sesión cerrada.']);
}

if ($action === 'change_password') {
    quipuRequireAdmin();
    $current = (string)($body['currentPassword'] ?? '');
    $next = (string)($body['newPassword'] ?? '');
    $admin = quipuLoadAdmin();

    if (!password_verify($current, $admin['passwordHash'])) {
        quipuApiError('INVALID_PASSWORD', 'La contraseña actual no coincide.', 400, 'warning');
    }
    if (strlen($next) < 8) {
        quipuApiError('WEAK_PASSWORD', 'La nueva contraseña debe tener al menos 8 caracteres.', 400, 'warning');
    }

    $admin['passwordHash'] = password_hash($next, PASSWORD_DEFAULT);
    $admin['updatedAt'] = gmdate('c');
    if (!quipuWriteJson(QUIPU_ADMIN_FILE, $admin)) {
        quipuApiError('WRITE_FAILED', 'No se pudo guardar la nueva contraseña en data/admin.json.', 500);
    }

    quipuApiOk(['message' => 'Contraseña de admin actualizada correctamente.']);
}

quipuApiError('INVALID_ACTION', 'Acción no reconocida.', 400);
