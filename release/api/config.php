<?php
/**
 * Conexión Centralizada a MySQL mediante PDO
 * GastroERP - Backend API para cPanel
 */

// Cabeceras de seguridad HTTP para toda la API PHP
header('X-Content-Type-Options: nosniff');
header('X-Frame-Options: DENY');
header('Referrer-Policy: strict-origin-when-cross-origin');
if (!empty($_SERVER['HTTPS']) && $_SERVER['HTTPS'] !== 'off') {
    header('Strict-Transport-Security: max-age=31536000; includeSubDomains');
}

// CORS restrictivo: usa CORS_ALLOWED_ORIGIN (lista separada por comas), orígenes nativos Capacitor APK o mismo origen
$rawAllowedOrigin = trim((string)(getenv('CORS_ALLOWED_ORIGIN') ?: ''));
$requestOrigin = isset($_SERVER['HTTP_ORIGIN']) ? trim((string)$_SERVER['HTTP_ORIGIN']) : '';
$resolvedCorsOrigin = '';

$nativeCapacitorOrigins = [
    'https://localhost',
    'http://localhost',
    'capacitor://localhost',
    'ionic://localhost',
];

if ($rawAllowedOrigin !== '') {
    $allowedList = array_values(array_filter(array_map('trim', explode(',', $rawAllowedOrigin))));
    if (in_array('*', $allowedList, true)) {
        $resolvedCorsOrigin = '*';
    } elseif ($requestOrigin !== '' && (in_array($requestOrigin, $allowedList, true) || in_array($requestOrigin, $nativeCapacitorOrigins, true))) {
        $resolvedCorsOrigin = $requestOrigin;
    }
} elseif ($requestOrigin !== '' && in_array($requestOrigin, $nativeCapacitorOrigins, true)) {
    $resolvedCorsOrigin = $requestOrigin;
} elseif ($requestOrigin !== '' && !empty($_SERVER['HTTP_HOST'])) {
    $originHost = parse_url($requestOrigin, PHP_URL_HOST);
    $originPort = parse_url($requestOrigin, PHP_URL_PORT);
    $originHostPort = $originHost ? ($originPort ? "{$originHost}:{$originPort}" : $originHost) : '';
    $serverHost = (string)$_SERVER['HTTP_HOST'];
    if ($originHostPort !== '' && strcasecmp($originHostPort, $serverHost) === 0) {
        $resolvedCorsOrigin = $requestOrigin;
    }
}

if ($resolvedCorsOrigin !== '') {
    header("Access-Control-Allow-Origin: " . $resolvedCorsOrigin);
    if ($resolvedCorsOrigin !== '*') {
        header('Vary: Origin');
        header('Access-Control-Allow-Credentials: true');
    }
    header("Access-Control-Allow-Methods: GET, POST, PUT, DELETE, OPTIONS");
    header("Access-Control-Allow-Headers: Content-Type, Authorization, X-Requested-With, X-ERP-Token, X-Customer-Token, X-Client-Id");
    header("Access-Control-Expose-Headers: X-Content-Hash, Retry-After");
}
header("Content-Type: application/json; charset=UTF-8");

// Manejo de preflight OPTIONS en navegadores modernos
if ($_SERVER['REQUEST_METHOD'] === 'OPTIONS') {
    http_response_code(200);
    exit();
}

// Las credenciales reales viven en config.local.php (no versionado) o variables de entorno
if (file_exists(__DIR__ . '/config.local.php')) {
    require_once __DIR__ . '/config.local.php';
}

foreach (['DB_HOST', 'DB_USER', 'DB_PASS', 'DB_NAME', 'DB_CHARSET', 'ADMIN_BOOTSTRAP_PIN', 'TOKEN_SECRET', 'ERP_REALTIME_SECRET'] as $envKey) {
    if (!defined($envKey)) {
        $val = getenv($envKey);
        if ($val !== false && $val !== '') {
            define($envKey, $val);
        }
    }
}

defined('DB_HOST') || define('DB_HOST', 'localhost');
defined('DB_CHARSET') || define('DB_CHARSET', 'utf8mb4');

function getDbConnection() {
    static $pdo = null;
    if ($pdo === null) {
        if (!defined('DB_USER') || !defined('DB_PASS') || !defined('DB_NAME') || DB_USER === '' || DB_NAME === '') {
            http_response_code(500);
            echo json_encode([
                'success' => false,
                'error'   => 'Configuración de base de datos incompleta en el servidor (config.local.php).'
            ], JSON_UNESCAPED_UNICODE);
            exit();
        }
        $dsn = "mysql:host=" . DB_HOST . ";dbname=" . DB_NAME . ";charset=" . DB_CHARSET;
        $options = [
            PDO::ATTR_ERRMODE            => PDO::ERRMODE_EXCEPTION,
            PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC,
            PDO::ATTR_EMULATE_PREPARES   => false,
        ];
        try {
            $pdo = new PDO($dsn, DB_USER, DB_PASS, $options);
        } catch (PDOException $e) {
            error_log('[GastroERP DB] Connection error: ' . $e->getMessage());
            http_response_code(500);
            echo json_encode([
                'success' => false,
                'error'   => 'Error de conexión a la base de datos MySQL en el servidor'
            ], JSON_UNESCAPED_UNICODE);
            exit();
        }
    }
    return $pdo;
}

function sendResponse($data, $statusCode = 200) {
    http_response_code($statusCode);
    echo json_encode($data, JSON_UNESCAPED_UNICODE);
    exit();
}
