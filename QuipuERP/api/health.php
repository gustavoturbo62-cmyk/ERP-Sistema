<?php
declare(strict_types=1);

require_once __DIR__ . '/bootstrap.php';
quipuStartSession();

if (!quipuIsAdmin()) {
    quipuApiError('UNAUTHORIZED', 'Solo el usuario admin puede consultar la salud del servidor.', 401, 'warning');
}

quipuEnsureDirs();
$isHttps = (!empty($_SERVER['HTTPS']) && $_SERVER['HTTPS'] !== 'off')
    || (strtolower($_SERVER['HTTP_X_FORWARDED_PROTO'] ?? '') === 'https');

quipuApiOk([
    'health' => [
        'phpVersion' => PHP_VERSION,
        'https' => $isHttps,
        'gdAvailable' => function_exists('imagecreatetruecolor'),
        'dataWritable' => is_writable(QUIPU_DATA_DIR),
        'uploadsWritable' => is_writable(QUIPU_UPLOADS_DIR),
        'configSizeBytes' => is_file(QUIPU_CONFIG_FILE) ? (int)filesize(QUIPU_CONFIG_FILE) : 0,
        'serverTime' => gmdate('Y-m-d H:i:s') . ' UTC',
    ],
]);
