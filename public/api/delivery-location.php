<?php
/**
 * Endpoint de Telemetría GPS en Vivo de Motorizados
 * POST /api/delivery-location.php (y rewrite /api/delivery/location) -> Registra ping GPS en kh_driver_fleet_v1
 * GET  /api/delivery-location.php -> Retorna instantánea actual de flota (requiere token ERP)
 */

require_once __DIR__ . '/config.php';
require_once __DIR__ . '/storage-lib.php';

$method = $_SERVER['REQUEST_METHOD'] ?? 'GET';
if ($method === 'OPTIONS') {
    http_response_code(204);
    exit;
}

$token = requestToken();
$admin = $token !== '' ? verifyStaffToken($token) : null;
if ($admin === null) {
    sendResponse(['success' => false, 'error' => 'No autorizado'], 401);
}

$pdo = getDbConnection();
kvInit($pdo);

const DRIVER_FLEET_KV_KEY = 'kh_driver_fleet_v1';

if ($method === 'GET') {
    $raw = kvGet($pdo, DRIVER_FLEET_KV_KEY);
    $snap = $raw ? json_decode($raw, true) : null;
    if (!is_array($snap)) {
        $snap = ['drivers' => (object)[], 'breaks' => [], 'trails' => (object)[]];
    }
    sendResponse(['success' => true, 'data' => $snap]);
}

if ($method !== 'POST') {
    sendResponse(['success' => false, 'error' => 'Método no permitido'], 405);
}

$input = json_decode(file_get_contents('php://input'), true);
if (!is_array($input)) {
    sendResponse(['success' => false, 'error' => 'Cuerpo JSON inválido'], 400);
}

$driverId = isset($input['driverId']) ? substr(trim((string)$input['driverId']), 0, 64) : '';
$driverName = isset($input['driverName']) ? substr(trim((string)$input['driverName']), 0, 120) : 'Motorizado';
$tenantId = isset($input['tenantId']) ? substr(trim((string)$input['tenantId']), 0, 64) : 'tenant-1';
$lat = isset($input['lat']) && is_numeric($input['lat']) ? (float)$input['lat'] : null;
$lng = isset($input['lng']) && is_numeric($input['lng']) ? (float)$input['lng'] : null;

if ($driverId === '' || $lat === null || $lng === null || abs($lat) > 90 || abs($lng) > 180) {
    sendResponse(['success' => false, 'error' => 'Datos de ubicación inválidos'], 400);
}

$lat = round($lat, 6);
$lng = round($lng, 6);
$heading = isset($input['heading']) && is_numeric($input['heading']) ? round((float)$input['heading'], 1) : null;
$speedKmh = isset($input['speedKmh']) && is_numeric($input['speedKmh']) ? max(0, round((float)$input['speedKmh'], 1)) : null;
$accuracyM = isset($input['accuracyM']) && is_numeric($input['accuracyM']) ? max(0, (int)round((float)$input['accuracyM'])) : null;
$status = isset($input['status']) && in_array($input['status'], ['disponible', 'en_ruta', 'descanso', 'offline'], true)
    ? (string)$input['status']
    : 'disponible';
$activeOrderId = isset($input['activeOrderId']) && is_string($input['activeOrderId']) && trim($input['activeOrderId']) !== ''
    ? substr(trim($input['activeOrderId']), 0, 64)
    : null;
$timestamp = isset($input['timestamp']) && is_string($input['timestamp']) && trim($input['timestamp']) !== ''
    ? substr(trim($input['timestamp']), 0, 40)
    : gmdate('c');

try {
    $raw = kvGet($pdo, DRIVER_FLEET_KV_KEY);
    $snap = $raw ? json_decode($raw, true) : [];
    if (!is_array($snap)) $snap = [];
    $drivers = isset($snap['drivers']) && is_array($snap['drivers']) ? $snap['drivers'] : [];
    $breaks = isset($snap['breaks']) && is_array($snap['breaks']) ? $snap['breaks'] : [];
    $trails = isset($snap['trails']) && is_array($snap['trails']) ? $snap['trails'] : [];

    $prev = isset($drivers[$driverId]) && is_array($drivers[$driverId]) ? $drivers[$driverId] : [];
    $lastLocation = [
        'lat'       => $lat,
        'lng'       => $lng,
        'timestamp' => $timestamp,
    ];
    if ($heading !== null) $lastLocation['heading'] = $heading;
    if ($speedKmh !== null) $lastLocation['speedKmh'] = $speedKmh;
    if ($accuracyM !== null) $lastLocation['accuracyM'] = $accuracyM;

    $drivers[$driverId] = array_merge($prev, [
        'driverId'              => $driverId,
        'driverName'            => $driverName !== '' ? $driverName : ($prev['driverName'] ?? 'Motorizado'),
        'tenantId'              => $tenantId,
        'status'                => $status,
        'activeOrderId'         => $activeOrderId,
        'lastLocation'          => $lastLocation,
        'shiftStartedAt'        => $prev['shiftStartedAt'] ?? $timestamp,
        'totalBreakSecondsToday'=> (int)($prev['totalBreakSecondsToday'] ?? 0),
        'updatedAt'             => $timestamp,
    ]);

    $dateKey = substr($timestamp, 0, 10);
    if (!preg_match('/^\d{4}-\d{2}-\d{2}$/', $dateKey)) {
        $dateKey = gmdate('Y-m-d');
    }
    $trailKey = $driverId . '::' . $dateKey;
    $trail = isset($trails[$trailKey]) && is_array($trails[$trailKey]) ? $trails[$trailKey] : [];
    $lastPt = !empty($trail) ? $trail[count($trail) - 1] : null;
    $movedEnough = true;
    if (is_array($lastPt) && isset($lastPt['lat'], $lastPt['lng'])) {
        $dLat = abs((float)$lastPt['lat'] - $lat);
        $dLng = abs((float)$lastPt['lng'] - $lng);
        $movedEnough = ($dLat >= 0.00008 || $dLng >= 0.00008);
    }
    if ($movedEnough) {
        $pt = ['lat' => $lat, 'lng' => $lng, 'timestamp' => $timestamp];
        if ($speedKmh !== null) $pt['speedKmh'] = $speedKmh;
        if ($activeOrderId !== null) $pt['orderId'] = $activeOrderId;
        $trail[] = $pt;
        if (count($trail) > 400) {
            $trail = array_slice($trail, -400);
        }
        $trails[$trailKey] = $trail;
    }

    // Conservar solo los últimos 14 trails para evitar crecimiento ilimitado
    if (count($trails) > 30) {
        $trails = array_slice($trails, -30, null, true);
    }

    $nextSnap = [
        'drivers' => $drivers,
        'breaks'  => array_slice($breaks, -300),
        'trails'  => $trails,
    ];

    $newRev = kvSet($pdo, DRIVER_FLEET_KV_KEY, json_encode($nextSnap, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES));

    sendResponse([
        'success'   => true,
        'driverId'  => $driverId,
        'updatedAt' => $timestamp,
        'rev'       => $newRev,
    ]);
} catch (Throwable $e) {
    error_log('[GastroERP delivery-location.php] ' . $e->getMessage());
    sendResponse(['success' => false, 'error' => 'Error guardando ubicación'], 500);
}
