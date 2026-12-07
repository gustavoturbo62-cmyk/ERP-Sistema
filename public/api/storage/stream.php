<?php
/**
 * Endpoint de Server-Sent Events (SSE) para Apache / cPanel
 * /api/storage/stream
 */

$requestOrigin = isset($_SERVER['HTTP_ORIGIN']) ? trim((string)$_SERVER['HTTP_ORIGIN']) : '';
$nativeCapacitorOrigins = [
    'https://localhost',
    'http://localhost',
    'capacitor://localhost',
    'ionic://localhost',
];
if ($requestOrigin !== '' && in_array($requestOrigin, $nativeCapacitorOrigins, true)) {
    header('Access-Control-Allow-Origin: ' . $requestOrigin);
    header('Vary: Origin');
}

header('Content-Type: text/event-stream; charset=UTF-8');
header('Cache-Control: no-cache, no-transform');
header('Connection: keep-alive');
header('X-Accel-Buffering: no'); // Nginx / LiteSpeed reverse-proxy

// Enviar frame inicial de bienvenida para confirmar MIME text/event-stream
echo ": ping\n\n";
echo "data: " . json_encode(['action' => 'connected', 'mode' => 'php_fallback', 'timestamp' => time()]) . "\n\n";

if (ob_get_level() > 0) {
    ob_flush();
}
flush();
exit();
