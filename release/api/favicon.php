<?php
/**
 * Sirve dinámicamente el Favicon oficial de la marca guardado en Configuración > Identidad.
 * GET /api/favicon.php
 */

@ini_set('display_errors', '0');

$fallbackAccent = '#f97316';
$fallbackSvg = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64" rx="16" fill="#120e0c"/><circle cx="32" cy="32" r="18" fill="none" stroke="' . $fallbackAccent . '" stroke-width="4"/></svg>';

if (file_exists(__DIR__ . '/config.local.php')) {
    require_once __DIR__ . '/config.local.php';
}
foreach (['DB_HOST', 'DB_USER', 'DB_PASS', 'DB_NAME', 'DB_CHARSET'] as $envKey) {
    if (!defined($envKey)) {
        $val = getenv($envKey);
        if ($val !== false && $val !== '') {
            define($envKey, $val);
        }
    }
}
defined('DB_HOST') || define('DB_HOST', 'localhost');
defined('DB_CHARSET') || define('DB_CHARSET', 'utf8mb4');

header('Access-Control-Allow-Origin: *');
header('Cache-Control: public, max-age=3600, stale-while-revalidate=86400');

// Caché en disco temporal (10 min) para evitar abrir conexión PDO y leer gastro_erp_settings_v3 en cada visita
$dbKey = defined('DB_NAME') ? (string)DB_NAME : 'default';
$cacheFile = rtrim(sys_get_temp_dir(), '/\\') . DIRECTORY_SEPARATOR . 'kh_favicon_cache_' . md5($dbKey) . '.json';
$icon = null;
if (@is_file($cacheFile) && (time() - (int)@filemtime($cacheFile)) < 600) {
    $cached = json_decode((string)@file_get_contents($cacheFile), true);
    if (is_array($cached) && array_key_exists('icon', $cached)) {
        $icon = (string)$cached['icon'];
    }
}

try {
    if ($icon === null) {
        if (!defined('DB_USER') || !defined('DB_PASS') || !defined('DB_NAME') || DB_USER === '' || DB_NAME === '') {
            throw new RuntimeException('Missing DB config');
        }
        $dsn = 'mysql:host=' . DB_HOST . ';dbname=' . DB_NAME . ';charset=' . DB_CHARSET;
        $pdo = new PDO($dsn, DB_USER, DB_PASS, [
            PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION,
            PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC,
        ]);

        $st = $pdo->prepare("SELECT v FROM kv_storage WHERE k = 'gastro_erp_settings_v3' LIMIT 1");
        $st->execute();
        $raw = $st->fetchColumn();

        $icon = '';
        if ($raw !== false && is_string($raw)) {
            $settings = json_decode($raw, true);
            $cust = is_array($settings) && isset($settings['customization']) && is_array($settings['customization'])
                ? $settings['customization']
                : [];

            foreach (['favicon', 'storeHeaderLogo', 'logoDark', 'logoLight'] as $field) {
                if (!empty($cust[$field]) && is_string($cust[$field])) {
                    $icon = trim($cust[$field]);
                    break;
                }
            }
        }
        @file_put_contents($cacheFile, json_encode(['icon' => $icon]));
    }

    if ($icon !== '') {
        if (preg_match('/^data:(image\/[a-zA-Z0-9.+-]+)(?:;charset=[^;,]+)?;base64,(.+)$/s', $icon, $matches)) {
            $mime = $matches[1];
            $binary = base64_decode($matches[2], true);
            if ($binary !== false && strlen($binary) > 0) {
                header('Content-Type: ' . $mime);
                header('Content-Length: ' . strlen($binary));
                echo $binary;
                exit();
            }
        } elseif (preg_match('/^data:(image\/[a-zA-Z0-9.+-]+)(?:;charset=[^;,]+)?,(.+)$/s', $icon, $matches)) {
            $mime = $matches[1];
            $rawBody = rawurldecode($matches[2]);
            if ($rawBody !== '') {
                header('Content-Type: ' . $mime);
                header('Content-Length: ' . strlen($rawBody));
                echo $rawBody;
                exit();
            }
        } elseif (preg_match('/^(https?:\/\/|\/)/i', $icon)) {
            header('Location: ' . $icon, true, 302);
            exit();
        }
    }
} catch (Throwable $e) {
    // Fallback limpio a SVG
}

header('Content-Type: image/svg+xml; charset=UTF-8');
echo $fallbackSvg;
