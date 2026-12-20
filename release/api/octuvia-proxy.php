<?php
/**
 * Respaldo PHP para validar credenciales de Octuvia API / 360dialog / Meta Cloud API
 * cuando el servidor Node.js (/realtime) no está activo o no responde JSON en cPanel.
 */
require_once __DIR__ . '/config.php';
require_once __DIR__ . '/storage-lib.php';

header('Content-Type: application/json; charset=utf-8');

if ($_SERVER['REQUEST_METHOD'] === 'OPTIONS') {
    http_response_code(204);
    exit;
}

if ($_SERVER['REQUEST_METHOD'] !== 'POST') {
    http_response_code(405);
    echo json_encode(['ok' => false, 'error' => 'Método no permitido']);
    exit;
}

$reqTok = requestToken();
$staffClaims = $reqTok !== '' ? verifyStaffToken($reqTok) : null;
if ($staffClaims === null || !in_array((string)($staffClaims['roleId'] ?? ''), ['role-admin', 'role-manager'], true)) {
    http_response_code(403);
    echo json_encode(['ok' => false, 'error' => 'Requiere sesión de administrador para probar credenciales']);
    exit;
}

$raw = file_get_contents('php://input');
$body = json_decode($raw ?: '{}', true);
if (!is_array($body)) {
    $body = [];
}

$action = isset($_GET['action']) ? trim((string)$_GET['action']) : 'test-connection';
if ($action !== 'test-connection') {
    http_response_code(400);
    echo json_encode(['ok' => false, 'error' => 'Acción no soportada']);
    exit;
}

if (!function_exists('curl_init')) {
    http_response_code(500);
    echo json_encode(['ok' => false, 'error' => 'La extensión cURL de PHP no está habilitada en el servidor.']);
    exit;
}

function proxyHttpRequest(string $url, array $headers = [], int $timeoutSec = 15): array
{
    $ch = curl_init($url);
    curl_setopt_array($ch, [
        CURLOPT_RETURNTRANSFER => true,
        CURLOPT_FOLLOWLOCATION => false,
        CURLOPT_PROTOCOLS      => CURLPROTO_HTTPS,
        CURLOPT_SSL_VERIFYPEER => true,
        CURLOPT_SSL_VERIFYHOST => 2,
        CURLOPT_TIMEOUT        => $timeoutSec,
        CURLOPT_CONNECTTIMEOUT => 10,
        CURLOPT_HTTPHEADER     => $headers,
    ]);
    $response = curl_exec($ch);
    $status = (int)curl_getinfo($ch, CURLINFO_HTTP_CODE);
    $curlErr = curl_error($ch);
    curl_close($ch);

    if ($response === false) {
        return ['ok' => false, 'status' => 0, 'error' => $curlErr ?: 'Error de red cURL', 'data' => []];
    }

    $decoded = json_decode((string)$response, true);
    return [
        'ok' => $status >= 200 && $status < 300,
        'status' => $status,
        'error' => '',
        'data' => is_array($decoded) ? $decoded : [],
    ];
}

$provider = trim((string)($body['provider'] ?? 'meta_cloud'));

if ($provider === 'octuvia') {
    $cleanKey = trim((string)($body['octuviaApiKey'] ?? ''));
    $octuviaAccountId = trim((string)($body['octuviaAccountId'] ?? ''));

    if ($cleanKey === '') {
        http_response_code(400);
        echo json_encode(['ok' => false, 'error' => 'La API Key de Octuvia (octuvia_live_…) es obligatoria']);
        exit;
    }

    $res = proxyHttpRequest('https://api.octuvia.com/v1/accounts?platform=whatsapp', [
        'Authorization: Bearer ' . $cleanKey,
        'Accept: application/json',
    ]);

    if (!$res['ok']) {
        $data = $res['data'];
        $msg = $data['error']['message']
            ?? $data['message']
            ?? ($res['error'] !== '' ? $res['error'] : ('Octuvia HTTP ' . $res['status']));
        http_response_code(400);
        echo json_encode(['ok' => false, 'error' => $msg]);
        exit;
    }

    $rawList = isset($res['data']['data']) && is_array($res['data']['data']) ? $res['data']['data'] : [];
    $accounts = [];
    $selected = null;

    foreach ($rawList as $acc) {
        if (!is_array($acc)) continue;
        $wa = isset($acc['whatsapp']) && is_array($acc['whatsapp']) ? $acc['whatsapp'] : [];
        $item = [
            'id' => (string)($acc['id'] ?? ''),
            'name' => (string)($acc['name'] ?? ($wa['phone_number'] ?? ($acc['id'] ?? ''))),
            'platform' => (string)($acc['platform'] ?? 'whatsapp'),
            'status' => (string)($acc['status'] ?? 'active'),
            'phoneNumber' => (string)($wa['phone_number'] ?? ''),
            'wabaId' => (string)($wa['waba_id'] ?? ''),
            'phoneNumberId' => (string)($wa['phone_number_id'] ?? ''),
            'qualityRating' => (string)($wa['quality_rating'] ?? ''),
        ];
        $accounts[] = $item;
        if ($octuviaAccountId !== '' && $item['id'] === $octuviaAccountId) {
            $selected = $item;
        }
    }

    if ($selected === null && count($accounts) > 0) {
        $selected = $accounts[0];
    }

    echo json_encode([
        'ok' => true,
        'verifiedName' => $selected ? $selected['name'] : 'Workspace Octuvia conectado',
        'displayPhoneNumber' => ($selected && $selected['phoneNumber'] !== '')
            ? $selected['phoneNumber']
            : (count($accounts) . ' número(s) en workspace'),
        'qualityRating' => $selected['qualityRating'] ?? '',
        'accounts' => $accounts,
    ]);
    exit;
}

if ($provider === '360dialog') {
    $d360Key = trim((string)($body['d360ApiKey'] ?? ''));
    $phoneNumberId = trim((string)($body['phoneNumberId'] ?? ''));
    if ($d360Key === '') {
        http_response_code(400);
        echo json_encode(['ok' => false, 'error' => 'D360-API-KEY es obligatoria para 360dialog']);
        exit;
    }

    $res = proxyHttpRequest('https://waba-v2.360dialog.io/v1/configs/webhook', [
        'D360-API-KEY: ' . $d360Key,
        'Accept: application/json',
    ]);

    if (!$res['ok']) {
        $data = $res['data'];
        $msg = $data['meta']['developer_message']
            ?? $data['error']['message']
            ?? ($res['error'] !== '' ? $res['error'] : ('Error HTTP ' . $res['status']));
        http_response_code(400);
        echo json_encode(['ok' => false, 'error' => $msg]);
        exit;
    }

    echo json_encode([
        'ok' => true,
        'verifiedName' => '360dialog Cloud API',
        'displayPhoneNumber' => $phoneNumberId !== '' ? $phoneNumberId : 'Canal 360dialog activo',
        'webhookUrl' => (string)($res['data']['url'] ?? ''),
    ]);
    exit;
}

$phoneNumberId = trim((string)($body['phoneNumberId'] ?? ''));
$accessToken = trim((string)($body['accessToken'] ?? ''));
$apiVersion = trim((string)($body['apiVersion'] ?? 'v25.0'));
if ($apiVersion === '') $apiVersion = 'v25.0';

if ($phoneNumberId === '' || $accessToken === '') {
    http_response_code(400);
    echo json_encode(['ok' => false, 'error' => 'Phone Number ID y Access Token son obligatorios']);
    exit;
}

$url = 'https://graph.facebook.com/' . rawurlencode($apiVersion) . '/' . rawurlencode($phoneNumberId) . '?fields=display_phone_number,verified_name,quality_rating';
$res = proxyHttpRequest($url, [
    'Authorization: Bearer ' . $accessToken,
    'Accept: application/json',
]);

if (!$res['ok']) {
    $data = $res['data'];
    $msg = $data['error']['message']
        ?? ($res['error'] !== '' ? $res['error'] : ('Error HTTP ' . $res['status']));
    http_response_code(400);
    echo json_encode(['ok' => false, 'error' => $msg]);
    exit;
}

$data = $res['data'];
echo json_encode([
    'ok' => true,
    'verifiedName' => (string)($data['verified_name'] ?? 'WhatsApp Business'),
    'displayPhoneNumber' => (string)($data['display_phone_number'] ?? $phoneNumberId),
    'qualityRating' => (string)($data['quality_rating'] ?? ''),
]);
