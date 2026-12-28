<?php
/**
 * Pasarela de Pago Flow Perú (developers.flow.cl — Yape One Shot, Plin QR y Tarjetas)
 * - POST /api/flow-pay.php?action=create_payment  -> Firma HMAC-SHA256 y crea orden en Flow (/payment/create).
 * - POST /api/flow-pay.php?action=verify_payment  -> Consulta estado real en Flow (/payment/getStatus) por token.
 * - POST /api/flow-pay.php?action=test_connection -> Valida apiKey + secretKey (requiere sesión admin).
 * - POST/GET /api/flow-pay.php?return=1           -> Puente urlReturn (Flow envía POST token -> verifica y redirige 302 a la SPA).
 * - POST /api/flow-pay.php?webhook=1              -> Recibe urlConfirmation oficial de Flow (POST token).
 */

require_once __DIR__ . '/config.php';
require_once __DIR__ . '/storage-lib.php';

header('Cache-Control: no-store, no-cache, must-revalidate');

$pdo = getDbConnection();
kvInit($pdo);

/**
 * Carga la configuración de Flow desde kh_settings_v1 o variables de entorno.
 */
function loadFlowConfig(PDO $pdo): array {
    $raw = kvGet($pdo, KH_SETTINGS_KEY);
    $settings = $raw ? json_decode($raw, true) : [];
    $companyInfo = is_array($settings['companyInfo'] ?? null) ? $settings['companyInfo'] : [];
    $flow = is_array($companyInfo['flowConfig'] ?? null) ? $companyInfo['flowConfig'] : [];
    $env = (($flow['environment'] ?? 'test') === 'live') ? 'live' : 'test';

    $apiKey = $env === 'live'
        ? trim((string)($flow['liveApiKey'] ?? ''))
        : trim((string)($flow['testApiKey'] ?? ''));
    if ($apiKey === '') {
        $apiKey = trim((string)($flow['apiKey'] ?? (getenv('FLOW_API_KEY') ?: '')));
    }

    $secretKey = $env === 'live'
        ? trim((string)($flow['liveSecretKey'] ?? ''))
        : trim((string)($flow['testSecretKey'] ?? ''));
    if ($secretKey === '') {
        $secretKey = trim((string)($flow['secretKey'] ?? (getenv('FLOW_SECRET_KEY') ?: '')));
    }

    $baseUrl = $env === 'live'
        ? 'https://www.flow.cl/api'
        : 'https://sandbox.flow.cl/api';

    return [
        'enabled'            => !empty($flow['enabled']),
        'environment'        => $env,
        'baseUrl'            => $baseUrl,
        'apiKey'             => $apiKey,
        'secretKey'          => $secretKey,
        'currency'           => trim((string)($flow['currency'] ?? 'PEN')) ?: 'PEN',
        'paymentMethodId'    => isset($flow['paymentMethodId']) && (int)$flow['paymentMethodId'] > 0
            ? (int)$flow['paymentMethodId']
            : 9,
        'yapeOneShotEnabled' => ($flow['yapeOneShotEnabled'] ?? true) !== false,
        'webhookUrl'         => trim((string)($flow['webhookUrl'] ?? '')),
        'webhookSecret'      => trim((string)($flow['webhookSecret'] ?? (getenv('FLOW_WEBHOOK_SECRET') ?: ''))),
        'commercialName'     => trim((string)($companyInfo['commercialName'] ?? 'Tienda')),
    ];
}

/**
 * Firma parámetros según especificación oficial de Flow (orden alfabético + clave+valor + HMAC-SHA256).
 */
function flowSignParams(array $params, string $secretKey): string {
    unset($params['s']);
    ksort($params);
    $toSign = '';
    foreach ($params as $key => $val) {
        $toSign .= $key . $val;
    }
    return hash_hmac('sha256', $toSign, $secretKey);
}

/**
 * Llamada HTTP cURL a la API REST de Flow.
 */
function flowApiRequest(string $method, string $baseUrl, string $endpoint, array $params, string $secretKey): array {
    if (!function_exists('curl_init')) {
        return ['httpCode' => 500, 'data' => ['message' => 'Extensión cURL no disponible en PHP']];
    }
    $params['s'] = flowSignParams($params, $secretKey);
    $url = rtrim($baseUrl, '/') . '/' . ltrim($endpoint, '/');

    $ch = curl_init();
    if (strtoupper($method) === 'GET') {
        $url .= '?' . http_build_query($params);
        curl_setopt_array($ch, [
            CURLOPT_URL            => $url,
            CURLOPT_RETURNTRANSFER => true,
            CURLOPT_TIMEOUT        => 20,
            CURLOPT_CONNECTTIMEOUT => 10,
        ]);
    } else {
        curl_setopt_array($ch, [
            CURLOPT_URL            => $url,
            CURLOPT_POST           => true,
            CURLOPT_POSTFIELDS     => http_build_query($params),
            CURLOPT_HTTPHEADER     => ['Content-Type: application/x-www-form-urlencoded'],
            CURLOPT_RETURNTRANSFER => true,
            CURLOPT_TIMEOUT        => 20,
            CURLOPT_CONNECTTIMEOUT => 10,
        ]);
    }

    $resp = curl_exec($ch);
    $httpCode = (int)curl_getinfo($ch, CURLINFO_HTTP_CODE);
    $curlErr = curl_error($ch);
    curl_close($ch);

    if ($resp === false) {
        return ['httpCode' => 0, 'data' => ['message' => 'Error de red con Flow: ' . $curlErr]];
    }
    $decoded = json_decode($resp, true);
    return [
        'httpCode' => $httpCode,
        'data'     => is_array($decoded) ? $decoded : ['raw' => $resp],
    ];
}

function notifyFlowRealtimeBus(string $key, string $type = 'new_order'): void {
    $secret = defined('ERP_REALTIME_SECRET')
        ? (string)ERP_REALTIME_SECRET
        : (string)(getenv('ERP_REALTIME_SECRET') ?: '');
    $targets = [
        'http://127.0.0.1:3000/broadcast',
        'http://127.0.0.1:3000/realtime/broadcast',
        'http://127.0.0.1:3001/broadcast',
    ];
    if (!empty($_SERVER['HTTP_HOST'])) {
        $scheme = (!empty($_SERVER['HTTPS']) && $_SERVER['HTTPS'] !== 'off') ? 'https' : 'http';
        $targets[] = $scheme . '://' . $_SERVER['HTTP_HOST'] . '/realtime/broadcast';
    }

    $body = json_encode([
        'key'       => $key,
        'action'    => 'set',
        'large'     => true,
        'eventHint' => $type,
        'type'      => $type,
        'ts'        => round(microtime(true) * 1000),
    ], JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);

    $curlHeaders = ['Content-Type: application/json'];
    if ($secret !== '') {
        $curlHeaders[] = 'X-ERP-Token: ' . $secret;
    }

    foreach ($targets as $url) {
        if (!function_exists('curl_init')) break;
        $isLoopback = (strpos($url, 'http://127.0.0.1') === 0 || strpos($url, 'http://localhost') === 0);
        $ch = curl_init($url);
        curl_setopt_array($ch, [
            CURLOPT_POST              => true,
            CURLOPT_POSTFIELDS        => $body,
            CURLOPT_HTTPHEADER        => $curlHeaders,
            CURLOPT_RETURNTRANSFER    => true,
            CURLOPT_CONNECTTIMEOUT_MS => 600,
            CURLOPT_TIMEOUT_MS        => 900,
            CURLOPT_SSL_VERIFYPEER    => !$isLoopback,
            CURLOPT_SSL_VERIFYHOST    => $isLoopback ? 0 : 2,
        ]);
        $resp = @curl_exec($ch);
        $code = (int)curl_getinfo($ch, CURLINFO_HTTP_CODE);
        curl_close($ch);
        if ($resp !== false && $code >= 200 && $code < 300) {
            break;
        }
    }
}

function notifyFlowWhatsAppOrderPaid(PDO $pdo, array $order, string $ref, string $mediaLabel = 'Flow'): void {
    $phone = preg_replace('/\D+/', '', (string)($order['customerPhone'] ?? ''));
    $orderNum = (string)($order['orderNumber'] ?? '#KH');
    $total = number_format((float)($order['total'] ?? 0), 2, '.', '');
    $confirmText = "✅ *¡Pedido recibido y pago confirmado!*\n"
        . "Recibimos tu pago de *S/ {$total}* vía *{$mediaLabel}* para el pedido *{$orderNum}* (Ref: `{$ref}`).\n"
        . "Tu pedido acaba de pasar automáticamente a *Cocina* 🍕🔥. Te avisaremos por aquí apenas salga listo.";

    if ($phone !== '') {
        $convRaw = kvGet($pdo, 'kh_whatsapp_conversations_v1');
        $convs = $convRaw ? json_decode($convRaw, true) : null;
        if (is_array($convs)) {
            $updated = false;
            $nowIso = gmdate('c');
            foreach ($convs as &$c) {
                $cPhone = preg_replace('/\D+/', '', (string)($c['customerPhone'] ?? ''));
                $linked = (string)($c['linkedOrderNumber'] ?? '');
                if (($cPhone !== '' && substr($cPhone, -9) === substr($phone, -9)) || ($linked !== '' && $linked === $orderNum)) {
                    if (!isset($c['messages']) || !is_array($c['messages'])) $c['messages'] = [];
                    $c['messages'][] = [
                        'id'         => 'wa_flow_' . uniqid(),
                        'sender'     => 'bot',
                        'senderName' => 'Pasarela Flow',
                        'type'       => 'text',
                        'text'       => $confirmText,
                        'timestamp'  => $nowIso,
                        'status'     => 'read',
                    ];
                    $c['lastMessageAt'] = $nowIso;
                    $c['lastMessagePreview'] = "✅ Pago Flow confirmado ({$orderNum})";
                    $updated = true;
                    break;
                }
            }
            unset($c);
            if ($updated) {
                kvSet($pdo, 'kh_whatsapp_conversations_v1', json_encode($convs, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES));
                notifyFlowRealtimeBus('kh_whatsapp_conversations_v1', 'wa_message');
            }
        }
    }

    if ($phone === '' || !function_exists('curl_init')) return;
    if (strlen($phone) === 9 && $phone[0] === '9') {
        $phone = '51' . $phone;
    }

    $waRaw = kvGet($pdo, 'kh_whatsapp_config_v1');
    $waCfg = $waRaw ? json_decode($waRaw, true) : null;
    if (!is_array($waCfg)) return;
    $creds = $waCfg['credentials'] ?? [];

    $octuviaKey = trim((string)($creds['octuviaApiKey'] ?? ''));
    $octuviaAccountId = trim((string)($creds['octuviaAccountId'] ?? ''));
    if ($octuviaKey !== '' && $octuviaAccountId !== '') {
        $octBody = json_encode([
            'account_id' => $octuviaAccountId,
            'to'         => '+' . ltrim($phone, '+'),
            'type'       => 'text',
            'text'       => ['body' => $confirmText],
        ], JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
        $ch = curl_init('https://api.octuvia.com/v1/messages');
        curl_setopt_array($ch, [
            CURLOPT_POST           => true,
            CURLOPT_RETURNTRANSFER => true,
            CURLOPT_TIMEOUT        => 8,
            CURLOPT_HTTPHEADER     => [
                'Content-Type: application/json',
                'Authorization: Bearer ' . $octuviaKey,
            ],
            CURLOPT_POSTFIELDS     => $octBody,
        ]);
        @curl_exec($ch);
        curl_close($ch);
        return;
    }

    $phoneNumberId = trim((string)($creds['phoneNumberId'] ?? ''));
    $accessToken = trim((string)($creds['accessToken'] ?? ''));
    $apiVersion = trim((string)($creds['apiVersion'] ?? 'v21.0')) ?: 'v21.0';
    if ($phoneNumberId === '' || $accessToken === '') return;

    $url = "https://graph.facebook.com/{$apiVersion}/{$phoneNumberId}/messages";
    $waBody = json_encode([
        'messaging_product' => 'whatsapp',
        'recipient_type'    => 'individual',
        'to'                => $phone,
        'type'              => 'text',
        'text'              => ['preview_url' => false, 'body' => $confirmText],
    ], JSON_UNESCAPED_UNICODE);

    $ch = curl_init($url);
    curl_setopt_array($ch, [
        CURLOPT_POST           => true,
        CURLOPT_RETURNTRANSFER => true,
        CURLOPT_TIMEOUT        => 5,
        CURLOPT_HTTPHEADER     => [
            'Content-Type: application/json',
            'Authorization: Bearer ' . $accessToken,
        ],
        CURLOPT_POSTFIELDS     => $waBody,
    ]);
    @curl_exec($ch);
    curl_close($ch);
}

function markFlowOrderPaidInStorage(PDO $pdo, string $orderId, string $orderNumber, string $ref, float $amountSoles = 0.0, string $mediaLabel = 'Flow'): ?array {
    if ($amountSoles > 0) {
        khRecordVerifiedPayment($pdo, $ref, (int)round($amountSoles * 100));
    }

    $mutation = kvMutateAtomic($pdo, 'kh_orders_list', function (?string $raw) use ($orderId, $orderNumber, $ref, $amountSoles) {
        $orders = $raw ? json_decode($raw, true) : null;
        if (!is_array($orders)) {
            return ['save' => false, 'value' => null, 'result' => null];
        }

        // Impedir reutilización de la misma referencia Flow en otro pedido distinto
        foreach ($orders as $existing) {
            if (!is_array($existing)) continue;
            if ($ref !== '' && (string)($existing['flowReference'] ?? '') === $ref) {
                $sameId = ($orderId !== '' && (string)($existing['id'] ?? '') === $orderId);
                $sameNum = ($orderNumber !== '' && (string)($existing['orderNumber'] ?? '') === $orderNumber);
                if ($sameId || $sameNum) {
                    return ['save' => false, 'value' => null, 'result' => $existing];
                }
                return ['save' => false, 'value' => null, 'result' => null];
            }
        }

        $found = null;
        $nowIso = gmdate('c');
        foreach ($orders as &$ord) {
            if (!is_array($ord)) continue;
            $matchId = ($orderId !== '' && (string)($ord['id'] ?? '') === $orderId);
            $matchNum = ($orderNumber !== '' && (string)($ord['orderNumber'] ?? '') === $orderNumber);
            if ($matchId || $matchNum) {
                if (($ord['paymentStatus'] ?? '') === 'pagado') {
                    return ['save' => false, 'value' => null, 'result' => $ord];
                }
                $expectedTotal = (float)($ord['total'] ?? 0);
                if ($amountSoles > 0 && $expectedTotal > 0 && ($amountSoles + 0.01) < $expectedTotal) {
                    return ['save' => false, 'value' => null, 'result' => null];
                }
                $ord['paymentStatus'] = 'pagado';
                $ord['paymentMethod'] = 'flow';
                $ord['flowReference'] = $ref;
                $ord['paidAt'] = $nowIso;
                $ord['updatedAt'] = $nowIso;
                if (($ord['status'] ?? '') === 'pendiente' || empty($ord['status'])) {
                    $ord['status'] = 'recibido';
                }
                $found = $ord;
                break;
            }
        }
        unset($ord);

        if ($found === null) {
            return ['save' => false, 'value' => null, 'result' => null];
        }
        return [
            'save'   => true,
            'value'  => json_encode($orders, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES),
            'result' => $found,
        ];
    });

    $found = $mutation['result'];
    if (!is_array($found)) return null;
    if (!$mutation['saved']) return $found;

    try {
        $stmt = $pdo->prepare("UPDATE orders SET payment_status = 'pagado', payment_method = 'flow', updated_at = NOW() WHERE id = :id OR order_number = :num");
        $stmt->execute([':id' => (string)($found['id'] ?? $orderId), ':num' => (string)($found['orderNumber'] ?? $orderNumber)]);
    } catch (\Throwable $e) {
        // tabla SQL opcional
    }
    notifyFlowRealtimeBus('kh_orders_list', 'new_order');
    notifyFlowWhatsAppOrderPaid($pdo, $found, $ref, $mediaLabel);
    return $found;
}

function appendFlowQueryParams(string $baseUrl, array $params): string {
    $sep = strpos($baseUrl, '?') !== false ? '&' : '?';
    return $baseUrl . $sep . http_build_query($params);
}

$flowCfg = loadFlowConfig($pdo);

// =========================================================================
// MODO 1: PUENTE urlReturn DE FLOW (POST token -> verifica y redirige 302 a la SPA)
// =========================================================================
function isAllowedFlowReturnUrl(string $candidate): bool {
    if (!preg_match('#^https?://#i', $candidate)) return false;
    $host = strtolower((string)(parse_url($candidate, PHP_URL_HOST) ?? ''));
    if ($host === '') return false;
    $serverHost = strtolower((string)preg_replace('/:\d+$/', '', (string)($_SERVER['HTTP_HOST'] ?? '')));
    if ($serverHost !== '' && hash_equals($serverHost, $host)) return true;
    $allowedEnv = trim((string)(getenv('CORS_ALLOWED_ORIGIN') ?: ''));
    if ($allowedEnv !== '') {
        foreach (array_filter(array_map('trim', explode(',', $allowedEnv))) as $origin) {
            $oHost = strtolower((string)(parse_url($origin, PHP_URL_HOST) ?? ''));
            if ($oHost !== '' && hash_equals($oHost, $host)) return true;
        }
    }
    return false;
}

if (isset($_GET['return']) && $_GET['return'] === '1') {
    $token = trim((string)($_POST['token'] ?? $_GET['token'] ?? ''));
    $orderIdParam = trim((string)($_GET['order'] ?? ''));
    $destB64 = trim((string)($_GET['dest'] ?? ''));

    $scheme = (!empty($_SERVER['HTTPS']) && $_SERVER['HTTPS'] !== 'off') ? 'https' : 'http';
    $defaultOrigin = !empty($_SERVER['HTTP_HOST']) ? ($scheme . '://' . $_SERVER['HTTP_HOST'] . '/') : '/';

    $destUrl = $defaultOrigin;
    if ($orderIdParam !== '') {
        $savedDest = kvGet($pdo, 'kh_flow_dest_' . substr(preg_replace('/[^A-Za-z0-9_-]/', '', $orderIdParam), 0, 48));
        if (is_string($savedDest) && isAllowedFlowReturnUrl($savedDest)) {
            $destUrl = $savedDest;
        }
    }
    if ($destUrl === $defaultOrigin && $destB64 !== '') {
        $decodedDest = base64_decode(strtr($destB64, '-_', '+/'), true);
        if (is_string($decodedDest) && isAllowedFlowReturnUrl($decodedDest)) {
            $destUrl = $decodedDest;
        }
    }

    $flowStatusStr = 'pending';
    $flowRef = '';
    $resolvedOrderId = $orderIdParam;

    if ($token !== '' && $flowCfg['apiKey'] !== '' && $flowCfg['secretKey'] !== '') {
        $resp = flowApiRequest('GET', $flowCfg['baseUrl'], 'payment/getStatus', [
            'apiKey' => $flowCfg['apiKey'],
            'token'  => $token,
        ], $flowCfg['secretKey']);
        $st = $resp['data'];
        if ($resp['httpCode'] >= 200 && $resp['httpCode'] < 300 && is_array($st)) {
            $statusCode = (int)($st['status'] ?? 0);
            $flowOrder = (string)($st['flowOrder'] ?? $token);
            $commerceOrder = trim((string)($st['commerceOrder'] ?? ''));
            $amount = (float)($st['amount'] ?? 0);
            $media = trim((string)($st['paymentData']['media'] ?? 'Flow'));
            $flowRef = 'FLOW-' . $flowOrder;
            if ($resolvedOrderId === '') {
                $resolvedOrderId = $commerceOrder;
            }
            if ($statusCode === 2) {
                $flowStatusStr = 'paid';
                markFlowOrderPaidInStorage($pdo, $resolvedOrderId, $commerceOrder, $flowRef, $amount, $media ?: 'Flow');
            } elseif ($statusCode === 3 || $statusCode === 4) {
                $flowStatusStr = 'rejected';
            } else {
                $flowStatusStr = 'pending';
            }
        }
    }

    $redirectTarget = appendFlowQueryParams($destUrl, [
        'flow_return' => '1',
        'flow_status' => $flowStatusStr,
        'flow_token'  => $token,
        'flow_order'  => $resolvedOrderId,
        'flow_ref'    => $flowRef,
    ]);

    header('Location: ' . $redirectTarget, true, 302);
    exit;
}

// =========================================================================
// MODO 2: WEBHOOK OFICIAL urlConfirmation DE FLOW (?webhook=1)
// =========================================================================
if (isset($_GET['webhook']) && $_GET['webhook'] === '1') {
    if ($flowCfg['webhookSecret'] !== '') {
        $provided = trim((string)($_GET['secret'] ?? $_SERVER['HTTP_X_WEBHOOK_SECRET'] ?? ''));
        if ($provided === '' || !hash_equals($flowCfg['webhookSecret'], $provided)) {
            sendResponse(['ok' => false, 'error' => 'Secreto de webhook inválido'], 401);
        }
    }

    $token = trim((string)($_POST['token'] ?? $_GET['token'] ?? ''));
    if ($token === '') {
        $rawBody = file_get_contents('php://input');
        parse_str((string)$rawBody, $parsedForm);
        $token = trim((string)($parsedForm['token'] ?? ''));
    }
    if ($token === '') {
        sendResponse(['ok' => false, 'error' => 'Falta token de Flow'], 400);
    }
    if ($flowCfg['apiKey'] === '' || $flowCfg['secretKey'] === '') {
        sendResponse(['ok' => false, 'error' => 'Credenciales Flow no configuradas'], 500);
    }

    $resp = flowApiRequest('GET', $flowCfg['baseUrl'], 'payment/getStatus', [
        'apiKey' => $flowCfg['apiKey'],
        'token'  => $token,
    ], $flowCfg['secretKey']);
    $st = $resp['data'];
    if ($resp['httpCode'] < 200 || $resp['httpCode'] >= 300 || !is_array($st)) {
        sendResponse(['ok' => false, 'error' => 'No se pudo consultar el pago en Flow'], 502);
    }

    $statusCode = (int)($st['status'] ?? 0);
    if ($statusCode !== 2) {
        sendResponse(['ok' => true, 'status' => $statusCode, 'matched' => false]);
    }

    $flowOrder = (string)($st['flowOrder'] ?? $token);
    $commerceOrder = trim((string)($st['commerceOrder'] ?? ''));
    $amount = (float)($st['amount'] ?? 0);
    $media = trim((string)($st['paymentData']['media'] ?? 'Flow'));
    $optional = is_array($st['optional'] ?? null) ? $st['optional'] : [];
    $orderId = trim((string)($optional['orderId'] ?? $commerceOrder));
    $ref = 'FLOW-' . $flowOrder;

    $updated = markFlowOrderPaidInStorage($pdo, $orderId, $commerceOrder, $ref, $amount, $media ?: 'Flow');
    sendResponse([
        'ok'      => true,
        'status'  => $statusCode,
        'matched' => $updated !== null,
        'orderId' => $updated['id'] ?? $orderId,
    ]);
}

if (($_SERVER['REQUEST_METHOD'] ?? 'GET') !== 'POST') {
    sendResponse(['ok' => false, 'error' => 'Método no permitido'], 405);
}

$rawBody = file_get_contents('php://input');
$payload = json_decode((string)$rawBody, true);
if (!is_array($payload)) {
    sendResponse(['ok' => false, 'error' => 'JSON inválido'], 400);
}

$action = (string)($_GET['action'] ?? $payload['action'] ?? 'create_payment');

// =========================================================================
// MODO 3: PROBAR CONEXIÓN FLOW (?action=test_connection)
// =========================================================================
if ($action === 'test_connection') {
    $reqTok = requestToken();
    $staff = $reqTok !== '' ? verifyStaffToken($reqTok) : null;
    if ($staff === null || ($staff['roleId'] ?? '') !== 'role-admin') {
        sendResponse(['ok' => false, 'error' => 'Sesión de administrador requerida'], 403);
    }
    $apiKey = trim((string)($payload['apiKey'] ?? $flowCfg['apiKey']));
    $secretKey = trim((string)($payload['secretKey'] ?? $flowCfg['secretKey']));
    $env = (($payload['environment'] ?? $flowCfg['environment']) === 'live') ? 'live' : 'test';
    $baseUrl = $env === 'live' ? 'https://www.flow.cl/api' : 'https://sandbox.flow.cl/api';

    if ($apiKey === '' || $secretKey === '') {
        sendResponse(['ok' => false, 'error' => 'Ingresa API Key y Secret Key de Flow para probar la conexión.'], 400);
    }

    $resp = flowApiRequest('GET', $baseUrl, 'payment/getStatusByCommerceId', [
        'apiKey'        => $apiKey,
        'commerceId'    => 'PING-TEST-' . time(),
    ], $secretKey);

    // En Flow: si apiKey y firma son válidas pero la orden de prueba no existe, devuelve code 108/105 ("not found")
    // Si las llaves son inválidas devuelve 401 / code 101 / "Invalid apiKey" o "signature".
    $msg = (string)($resp['data']['message'] ?? '');
    $code = (int)($resp['data']['code'] ?? 0);
    $isAuthError = $resp['httpCode'] === 401 || $resp['httpCode'] === 403
        || stripos($msg, 'apikey') !== false
        || stripos($msg, 'signature') !== false
        || stripos($msg, 'firma') !== false
        || $code === 101;

    if ($resp['httpCode'] === 0 || $isAuthError) {
        sendResponse([
            'ok'    => false,
            'error' => $msg !== '' ? $msg : 'Credenciales (API Key o Secret Key) inválidas en Flow.',
        ], 400);
    }

    sendResponse([
        'ok'          => true,
        'environment' => $env,
        'message'     => "Conexión autenticada con Flow ({$env})",
    ]);
}

// =========================================================================
// MODO 4: VERIFICAR PAGO POR TOKEN (?action=verify_payment)
// =========================================================================
if ($action === 'verify_payment') {
    $token = trim((string)($payload['token'] ?? ''));
    $orderId = trim((string)($payload['orderId'] ?? ''));
    if ($token === '') {
        sendResponse(['ok' => false, 'error' => 'Falta token de Flow'], 400);
    }
    if ($flowCfg['apiKey'] === '' || $flowCfg['secretKey'] === '') {
        sendResponse(['ok' => false, 'error' => 'Credenciales Flow no configuradas'], 500);
    }

    $resp = flowApiRequest('GET', $flowCfg['baseUrl'], 'payment/getStatus', [
        'apiKey' => $flowCfg['apiKey'],
        'token'  => $token,
    ], $flowCfg['secretKey']);
    $st = $resp['data'];
    if ($resp['httpCode'] < 200 || $resp['httpCode'] >= 300 || !is_array($st)) {
        sendResponse(['ok' => false, 'error' => (string)($st['message'] ?? 'No se pudo verificar el pago en Flow')], 400);
    }

    $statusCode = (int)($st['status'] ?? 0);
    $flowOrder = (string)($st['flowOrder'] ?? $token);
    $commerceOrder = trim((string)($st['commerceOrder'] ?? ''));
    $amount = (float)($st['amount'] ?? 0);
    $media = trim((string)($st['paymentData']['media'] ?? 'Flow'));
    $ref = 'FLOW-' . $flowOrder;
    $resolvedOrderId = $orderId !== '' ? $orderId : $commerceOrder;

    $updatedOrder = null;
    if ($statusCode === 2) {
        $updatedOrder = markFlowOrderPaidInStorage($pdo, $resolvedOrderId, $commerceOrder, $ref, $amount, $media ?: 'Flow');
    }

    sendResponse([
        'ok'        => $statusCode === 2,
        'status'    => $statusCode === 2 ? 'paid' : ($statusCode === 1 ? 'pending' : 'rejected'),
        'flowOrder' => $flowOrder,
        'reference' => $ref,
        'media'     => $media,
        'orderId'   => $updatedOrder['id'] ?? $resolvedOrderId,
        'order'     => $updatedOrder,
    ]);
}

// =========================================================================
// MODO 5: CREAR PAGO EN FLOW (?action=create_payment)
// =========================================================================
if ($flowCfg['apiKey'] === '' || $flowCfg['secretKey'] === '') {
    sendResponse([
        'ok'    => false,
        'error' => 'Configura tu API Key y Secret Key de Flow en Configuración → Empresa → Pagos.',
    ], 400);
}

$orderId = trim((string)($payload['orderId'] ?? ''));
$orderNumber = trim((string)($payload['orderNumber'] ?? ('PED-' . time())));
$totalSoles = round((float)($payload['total'] ?? 0), 2);
if ($orderId !== '' || $orderNumber !== '') {
    $ordersRaw = kvGet($pdo, 'kh_orders_list');
    $ordersArr = $ordersRaw ? json_decode($ordersRaw, true) : null;
    if (is_array($ordersArr)) {
        foreach ($ordersArr as $existingOrd) {
            if (!is_array($existingOrd)) continue;
            $matchId = ($orderId !== '' && (string)($existingOrd['id'] ?? '') === $orderId);
            $matchNum = ($orderNumber !== '' && (string)($existingOrd['orderNumber'] ?? '') === $orderNumber);
            if ($matchId || $matchNum) {
                $serverTotal = round((float)($existingOrd['total'] ?? 0), 2);
                if ($serverTotal > 0) {
                    $totalSoles = $serverTotal;
                }
                break;
            }
        }
    }
}
if ($totalSoles <= 0) {
    sendResponse(['ok' => false, 'error' => 'El monto total debe ser mayor a S/ 0.00'], 400);
}

$payerEmail = trim((string)($payload['customerEmail'] ?? ''));
if ($payerEmail === '' || !filter_var($payerEmail, FILTER_VALIDATE_EMAIL)) {
    $payerEmail = 'cliente@pizzakhalessi.com';
}

$scheme = (!empty($_SERVER['HTTPS']) && $_SERVER['HTTPS'] !== 'off') ? 'https' : 'http';
$defaultOrigin = !empty($_SERVER['HTTP_HOST']) ? ($scheme . '://' . $_SERVER['HTTP_HOST']) : '';
$backUrlBase = trim((string)($payload['backUrlBase'] ?? ($defaultOrigin . '/')));

$commerceOrder = $orderId !== '' ? substr($orderId, 0, 45) : substr($orderNumber, 0, 45);
$safeDestKey = 'kh_flow_dest_' . substr(preg_replace('/[^A-Za-z0-9_-]/', '', $commerceOrder), 0, 48);
if ($backUrlBase !== '' && isAllowedFlowReturnUrl($backUrlBase)) {
    kvSet($pdo, $safeDestKey, $backUrlBase);
}

// URL corta (< 120 chars) para evitar rechazo de longitud máxima en Flow
$urlReturn = rtrim($defaultOrigin, '/') . '/api/flow-pay.php?return=1&order=' . rawurlencode($commerceOrder);

$urlConfirmation = $flowCfg['webhookUrl'] !== ''
    ? $flowCfg['webhookUrl']
    : (rtrim($defaultOrigin, '/') . '/api/flow-pay.php?webhook=1');
if ($flowCfg['webhookSecret'] !== '' && stripos($urlConfirmation, 'secret=') === false) {
    $urlConfirmation = appendFlowQueryParams($urlConfirmation, ['secret' => $flowCfg['webhookSecret']]);
}

// Subject en ASCII limpio para firma HMAC-SHA256 100% determinista
$cleanBrand = preg_replace('/[^\x20-\x7E]/', '', (string)$flowCfg['commercialName']);
$cleanOrderNum = preg_replace('/[^\x20-\x7E]/', '', (string)$orderNumber);
$subject = substr(trim("Pedido {$cleanOrderNum} - {$cleanBrand}"), 0, 200);
if ($subject === '' || $subject === 'Pedido  -') {
    $subject = 'Pedido Online';
}

$amountStr = (abs($totalSoles - round($totalSoles)) < 0.001)
    ? (string)(int)round($totalSoles)
    : number_format($totalSoles, 2, '.', '');

$flowParams = [
    'apiKey'          => $flowCfg['apiKey'],
    'commerceOrder'   => $commerceOrder,
    'subject'         => $subject,
    'currency'        => $flowCfg['currency'],
    'amount'          => $amountStr,
    'email'           => $payerEmail,
    'urlConfirmation' => $urlConfirmation,
    'urlReturn'       => $urlReturn,
];
if ((int)$flowCfg['paymentMethodId'] > 0 && (int)$flowCfg['paymentMethodId'] !== 9) {
    $flowParams['paymentMethod'] = (string)(int)$flowCfg['paymentMethodId'];
}

$resp = flowApiRequest('POST', $flowCfg['baseUrl'], 'payment/create', $flowParams, $flowCfg['secretKey']);
$data = $resp['data'];

if ($resp['httpCode'] < 200 || $resp['httpCode'] >= 300 || empty($data['url']) || empty($data['token'])) {
    $rawSnippet = isset($data['raw']) ? substr(trim(strip_tags((string)$data['raw'])), 0, 180) : '';
    $apiMsg = trim((string)($data['message'] ?? $rawSnippet));
    $apiCode = isset($data['code']) ? " (código {$data['code']})" : '';
    $httpTag = "HTTP {$resp['httpCode']}";
    $errMsg = $apiMsg !== ''
        ? "Flow [{$httpTag}{$apiCode}]: {$apiMsg}"
        : "Flow rechazó la orden [{$httpTag}{$apiCode}]. Verifica entorno (Sandbox/Producción), API Key, Secret Key y moneda PEN.";
    sendResponse([
        'ok'          => false,
        'error'       => $errMsg,
        'code'        => $data['code'] ?? null,
        'httpCode'    => $resp['httpCode'],
        'environment' => $flowCfg['environment'],
    ], 400);
}

$checkoutUrl = rtrim((string)$data['url'], '?') . '?token=' . rawurlencode((string)$data['token']);

sendResponse([
    'ok'          => true,
    'token'       => (string)$data['token'],
    'flowOrder'   => (string)($data['flowOrder'] ?? ''),
    'checkoutUrl' => $checkoutUrl,
    'environment' => $flowCfg['environment'],
]);
